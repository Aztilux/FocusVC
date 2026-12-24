// Generate release notes from the verified package and the actual Git history.
// Usage: node scripts/release-notes.js <release-dir> <previous-tag> <target-sha>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {verifyRelease, compareVersions} = require("../verify-release.js");

const repo = "Aztilux/FocusVC";
const github = `https://github.com/${repo}`;
const installUrl = `https://raw.githubusercontent.com/${repo}/main/focusVC.js`;
const gitHash = /^[a-f0-9]{40}$/i;

function readCommits(previousTag, target) {
  assert(previousTag.startsWith("v"), "Expected a previous release tag");
  compareVersions(previousTag.slice(1), previousTag.slice(1));
  assert.match(target, gitHash, "Expected a full target commit SHA");
  const result = execFileSync("git", ["log", "--format=%H%x00%an%x00%s", `${previousTag}..${target}`], {
    cwd: path.join(__dirname, ".."), encoding: "utf8", maxBuffer: 16 * 1024 * 1024
  });
  return result.split(/\r?\n/).filter(Boolean).map(line => {
    const [sha, author, subject] = line.split("\0");
    assert.match(sha, gitHash);
    return {sha, author, subject};
  });
}

function markdown(text) {
  return String(text).replace(/\s+/g, " ").trim().replace(/[\\`*_{}\[\]()<>~]/g, "\\$&");
}

function renderReleaseNotes({version, previousTag, warning, commits}) {
  assert(previousTag.startsWith("v"));
  assert(compareVersions(version, previousTag.slice(1)) > 0, "New release must follow the previous version");
  const tag = `v${version}`;
  const assets = `${github}/releases/download/${tag}`;
  // The generated root-only sync commit is release machinery, not a change
  // to the plugin. Keep all other commits, including direct pushes to main.
  const changes = commits.filter(commit => !(commit.author === "github-actions[bot]" && /^Update root installation script to v\d+\.\d+\.\d+$/.test(commit.subject)));
  const log = changes.map(({sha, subject}) => {
    assert.match(sha, gitHash);
    return `- [${sha.slice(0, 7)}](${github}/commit/${sha}) ${markdown(subject || "(no commit message)")}`;
  }).join("\n") || "No non-automated commits in this range.";

  return [
    "## Install / update",
    "",
    "> [!IMPORTANT]",
    `> ${markdown(warning)} Windows x64 only. This is a vibe-coded, experimental plugin that loads native code inside Discord. Use at your own risk; only approve native code permission if you trust it.`,
    "",
    "Choose one method in **Settings → Sunbird**:",
    "",
    "**A. Plugin repository (recommended for updates).** Add this repository:",
    "```text",
    repo,
    "```",
    "",
    "**B. Install Plugin from URL.** Paste the direct installation link:",
    "```text",
    installUrl,
    "```",
    "The root installation script updates automatically after this release is published. If you need this exact version, use method C.",
    "",
    `**C. Install Plugin from File.** [Download focusVC.js](${assets}/focusVC.js) from this release and select it in Sunbird.`,
    "",
    "Enable **focusVC** after installing. **Import only the JS:** Sunbird downloads and verifies the matching DLL after native code permission is granted.",
    "",
    "### Release assets",
    "",
    "| File | Purpose |",
    "| --- | --- |",
    "| `focusVC.js` | Plugin file to import into Sunbird |",
    "| `focusVC.dll` | Native audio engine; downloaded automatically |",
    "| `external.json` | Sunbird repository index; not a plugin file |",
    `| \`focusVC-${version}-Windows-x64.zip\` | Manual installation package containing both JS and DLL |`,
    "",
    `## Changes since ${previousTag}`,
    "",
    log,
    "",
    `**Full changelog:** [${previousTag}...${tag}](${github}/compare/${previousTag}...${tag})`,
    ""
  ].join("\n");
}

if (require.main === module) {
  const [directory, previousTag, target] = process.argv.slice(2);
  assert(directory && previousTag && target, "Usage: release-notes.js <release-dir> <previous-tag> <target-sha>");
  const {version} = verifyRelease(directory);
  const [entry] = JSON.parse(fs.readFileSync(path.join(directory, "external.json"), "utf8"));
  assert(typeof entry.warning === "string" && entry.warning.trim(), "Missing compatibility warning");
  process.stdout.write(renderReleaseNotes({version, previousTag, warning: entry.warning, commits: readCommits(previousTag, target)}));
}

module.exports = {readCommits, renderReleaseNotes};
