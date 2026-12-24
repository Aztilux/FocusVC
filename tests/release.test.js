const {test} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {verifyRelease, verifyScript, versionOf, compareVersions, nativeSourceHash, verifyNativeSource} = require("../verify-release");
const {renderReleaseNotes} = require("../scripts/release-notes");

const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "focusVC.js"), "utf8");
const dll = fs.readFileSync(path.join(root, "native/focusVC.dll"));
const version = script.match(/^\/\/ @version (\S+)$/m)[1];
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const hash = digest(dll);
const installUrl = "https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js";

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "focusvc-test-"));
  const entry = {
    name: "focusVC",
    version,
    description: script.match(/^\/\/ @description (.+)$/m)[1].trim(),
    platform: "windows-x86_64",
    warning: "Requires native code. Test build.",
    url: `https://github.com/Aztilux/FocusVC/releases/download/v${version}/focusVC.js`,
    sha256: digest(script)
  };
  const put = (file, contents) => fs.writeFileSync(path.join(dir, file), contents);
  const manifest = entries => put("external.json", JSON.stringify(entries));
  put("focusVC.js", script);
  put("focusVC.dll", dll);
  manifest([entry]);
  // Each test owns a unique directory. Do not remove anything recursively.
  t.after(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  return {dir, put, manifest, entry};
}

test("the release verifier accepts the real script, DLL and matching metadata", t => {
  const f = fixture(t);
  assert.deepEqual(verifyRelease(f.dir), {version, hash, script});
  assert.equal(verifyScript(script).hash, hash);
  verifyNativeSource(root);
});

for (const [a, b, expected] of [
  ["0.3.10", "0.3.9", 1],
  ["0.3.5", "0.3.5", 0],
  ["0.3.5", "0.4.0", -1],
  ["1.0.0", "0.99.99", 1],
  ["9007199254740993.0.0", "9007199254740992.0.0", 1]
]) {
  test(`version comparison: ${a} vs ${b}`, () => assert.equal(compareVersions(a, b), expected));
}
for (const invalid of ["0.03.5", "1.2", "v1.2.3", "1.2.3-beta", "-1.0.0"]) {
  test("invalid version: " + invalid, () => {
    assert.throws(() => compareVersions(invalid, "1.0.0"));
    assert.throws(() => versionOf("// @version " + invalid), /Invalid release version/);
  });
}

for (const [name, change, error] of [
  ["missing version", s => s.replace(/^\/\/ @version .+$/m, ""), /one @version/],
  ["duplicate version", s => s + "\n// @version 1.0.0\n", /one @version/],
  ["runtime version mismatch", s => s.replace(`const version = "${version}";`, 'const version = "999.999.999";'), /Runtime version/],
  ["placeholder digest", s => s.replace(hash, "__DLL_HASH__"), /pinned DLL hash/],
  ["malformed digest", s => s.replace(hash, "not-a-hash"), /pinned DLL hash/],
  ["missing native permission", s => s.replace("// @permissions native", ""), /@permissions native/],
  ["wrong DLL URL", s => s.replace("/focusVC.dll", "/wrong.dll"), /Wrong native URL/]
]) {
  test("script verifier rejects " + name, () => assert.throws(() => verifyScript(change(script)), error));
}

test("modified DLL fails its pinned SHA-256 check", t => {
  const f = fixture(t);
  const altered = Buffer.from(dll);
  altered[altered.length - 1] ^= 1;
  f.put("focusVC.dll", altered);
  assert.throws(() => verifyRelease(f.dir), /DLL digest mismatch/);
});

test("modified JS fails its manifest SHA-256 check", t => {
  const f = fixture(t);
  f.put("focusVC.js", script + "\n// modified after packaging\n");
  assert.throws(() => verifyRelease(f.dir), /JS digest mismatch/);
});

for (const [name, change] of [
  ["wrong name", e => [{...e, name: "wrong"}]],
  ["wrong version", e => [{...e, version: "999.999.999"}]],
  ["wrong URL", e => [{...e, url: "https://example.invalid/plugin.js"}]],
  ["wrong platform", e => [{...e, platform: "linux-x86_64"}]],
  ["wrong description", e => [{...e, description: "Different description"}]],
  ["wrong hash", e => [{...e, sha256: "0".repeat(64)}]],
  ["empty index", () => []],
  ["multiple entries", e => [e, e]],
  ["not an array", e => e]
]) {
  test("release verifier rejects " + name, t => {
    const f = fixture(t);
    f.manifest(change(f.entry));
    assert.throws(() => verifyRelease(f.dir), assert.AssertionError);
  });
}

test("release CLI rejects a mismatched root installation copy and repository DLL", t => {
  const f = fixture(t);
  const cli = path.join(root, "verify-release.js");
  const run = (...args) => spawnSync(process.execPath, [cli, f.dir, ...args], {encoding: "utf8"});
  const valid = run(path.join(root, "focusVC.js"), path.join(root, "native/focusVC.dll"));
  assert.equal(valid.status, 0, valid.stderr);
  f.put("other.js", script + "\n// different\n");
  const badJS = run(path.join(f.dir, "other.js"));
  assert.equal(badJS.status, 1);
  assert.match(badJS.stderr, /Root install script must match/);
  f.put("other.dll", Buffer.from("not the DLL"));
  const badDLL = run(path.join(root, "focusVC.js"), path.join(f.dir, "other.dll"));
  assert.equal(badDLL.status, 1);
  assert.match(badDLL.stderr, /Repository DLL must match/);
});

test("native source fingerprint is line-ending independent and rejects stale source", t => {
  const f = fixture(t);
  const native = path.join(f.dir, "native");
  fs.mkdirSync(native);
  const names = ["voice.c", "kernel32.def", "winmm.def", "source.sha256"];
  try {
    for (const name of names) {
      const contents = fs.readFileSync(path.join(root, "native", name), "utf8").replace(/\r?\n/g, "\r\n");
      fs.writeFileSync(path.join(native, name), contents);
    }
    assert.equal(nativeSourceHash(f.dir), nativeSourceHash(root));
    verifyNativeSource(f.dir);
    fs.appendFileSync(path.join(native, "voice.c"), "\n// stale\n");
    assert.throws(() => verifyNativeSource(f.dir), /Native source has changed/);
  } finally {
    for (const name of names) if (fs.existsSync(path.join(native, name))) fs.unlinkSync(path.join(native, name));
    fs.rmdirSync(native);
  }
});

const noteOptions = {
  version: "0.3.7",
  previousTag: "v0.3.6",
  warning: "Requires native code. Test build.",
  commits: [
    {sha: "a".repeat(40), author: "Developer", subject: "Fix [voice] indicator"},
    {sha: "b".repeat(40), author: "github-actions[bot]", subject: "Update root installation script to v0.3.6"},
    {sha: "c".repeat(40), author: "Developer", subject: "Update root installation script to v0.3.6"}
  ]
};
test("release notes provide correct version links, escape commit text and exclude only sync bot commits", () => {
  const notes = renderReleaseNotes(noteOptions);
  assert.ok(notes.includes(installUrl));
  assert.ok(notes.includes("/releases/download/v0.3.7/focusVC.js"));
  assert.ok(notes.includes("/compare/v0.3.6...v0.3.7"));
  assert.ok(notes.includes("/commit/" + "a".repeat(40)));
  assert.ok(notes.includes("Fix \\[voice\\] indicator"));
  assert.ok(!notes.includes("b".repeat(40)));
  assert.ok(notes.includes("c".repeat(40)));
  assert.ok(notes.includes("Import only the JS"));
  assert.ok(notes.includes("Requires native code. Test build.") && !/vibe.coded/i.test(notes));
});

test("release notes handle an empty commit list", () => {
  assert.match(renderReleaseNotes({...noteOptions, commits: []}), /No non-automated commits/);
});

test("release notes reject reused or older versions and malformed commit hashes", () => {
  assert.throws(() => renderReleaseNotes({...noteOptions, version: "0.3.6"}), /must follow/);
  assert.throws(() => renderReleaseNotes({...noteOptions, version: "0.3.5"}), /must follow/);
  assert.throws(() => renderReleaseNotes({...noteOptions, commits: [{sha: "invalid", author: "Dev", subject: "Test"}]}), assert.AssertionError);
});
