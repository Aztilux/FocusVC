// Verify the exact files Sunbird will download. Never rewrite a versioned
// release to fix a mismatch.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
function versionOf(script) {
  const declarations = [...script.matchAll(/^\/\/ @version (.+)\r?$/gm)];
  assert.equal(declarations.length, 1, "Expected one @version declaration");
  const version = declarations[0][1].trim();
  assert.match(version, versionPattern, "Invalid release version");
  return version;
}
function compareVersions(a, b) {
  assert.match(a, versionPattern);
  assert.match(b, versionPattern);
  const left = a.split(".").map(BigInt), right = b.split(".").map(BigInt);
  for (let i=0; i<3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
}
// Text inputs to the versioned native engine. Normalize checkout line endings
// so the fingerprint is independent of Git's Windows checkout settings.
function nativeSourceHash(root = __dirname) {
  const hash = crypto.createHash("sha256");
  for (const file of ["native/voice.c", "native/kernel32.def", "native/winmm.def"]) {
    hash.update(file + "\0");
    hash.update(fs.readFileSync(path.join(root,file),"utf8").replace(/\r\n/g,"\n"));
    hash.update("\0");
  }
  return hash.digest("hex");
}
function verifyNativeSource(root = __dirname) {
  assert.equal(fs.readFileSync(path.join(root,"native","source.sha256"),"utf8").trim(),nativeSourceHash(root),"Native source has changed: run build.ps1 -UpdateNative and commit the DLL and source fingerprint");
}
function verifyScript(script) {
  const version = versionOf(script);
  const hashes = [...script.matchAll(/const sha256 = "([a-f0-9]{64})";/g)];
  assert.equal(hashes.length, 1, "Expected one pinned DLL hash");
  assert.match(script, /^\/\/ @permissions native\r?$/m);
  assert(!/__DLL_HASH__|__VERSION__/.test(script), "Unexpanded release template");
  const base = "https://github.com/Aztilux/FocusVC/releases/download/v";
  // The already-published 0.3.4 JS has a literal URL. New builds use the
  // runtime version constant for both the URL and diagnostics.
  if (script.includes('const version = "')) {
    assert(script.includes(`const version = "${version}";`), "Runtime version differs from metadata");
    assert(script.includes(`p.native.load("${base}" + version + "/focusVC.dll", sha256)`), "Wrong native URL");
  } else {
    assert(script.includes(`p.native.load("${base}${version}/focusVC.dll", sha256)`), "Wrong native URL");
  }
  return {version, hash: hashes[0][1]};
}
function verifyRelease(directory) {
  const bytes = fs.readFileSync(path.join(directory, "focusVC.js"));
  const script = bytes.toString("utf8");
  const {version, hash} = verifyScript(script);
  assert.equal(digest(fs.readFileSync(path.join(directory, "focusVC.dll"))), hash, "DLL digest mismatch");
  const entries = JSON.parse(fs.readFileSync(path.join(directory, "external.json"), "utf8"));
  assert(Array.isArray(entries) && entries.length === 1, "Expected one plugin in external.json");
  const [entry] = entries;
  assert.equal(entry.name, "focusVC");
  assert.equal(entry.version, version);
  assert.equal(entry.url, `https://github.com/Aztilux/FocusVC/releases/download/v${version}/focusVC.js`);
  assert.equal(entry.sha256, digest(bytes), "JS digest mismatch");
  for (const key of ["description", "platform"]) {
    assert.equal(entry[key], script.match(new RegExp(`^// @${key} (.+)$`, "m"))[1].trim());
  }
  return {version, hash, script};
}
if (require.main === module) {
  const [directory, installCopy, nativeCopy] = process.argv.slice(2);
  if (directory === "--native-source-hash") {
    console.log(nativeSourceHash());
    process.exit(0);
  }
  if (directory === "--verify-native-source") {
    verifyNativeSource();
    console.log("OK: native source fingerprint");
    process.exit(0);
  }
  const release = verifyRelease(directory || path.join(__dirname, "build", "release"));
  if (installCopy) assert(fs.readFileSync(installCopy).equals(fs.readFileSync(path.join(directory,"focusVC.js"))), "Root install script must match the released JS byte for byte");
  if (nativeCopy) assert(fs.readFileSync(nativeCopy).equals(fs.readFileSync(path.join(directory,"focusVC.dll"))), "Repository DLL must match the released DLL byte for byte");
  console.log(`OK: focusVC ${release.version}, release metadata and both SHA-256 digests verified`);
}
module.exports = {verifyRelease, verifyScript, versionOf, compareVersions, nativeSourceHash, verifyNativeSource};
