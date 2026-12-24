# Releasing focusVC

## The version number

The only version to edit is `// @version MAJOR.MINOR.PATCH` at the top of `src/focusVC.js`. The root `focusVC.js` is generated from the latest published release; do not edit it manually.

- PATCH (`0.3.5` → `0.3.6`): fixes and small internal improvements.
- MINOR (`0.3.5` → `0.4.0`): new compatible features.
- MAJOR (`0.3.5` → `1.0.0`): a major milestone or breaking change.

You can make as many local changes as you want before releasing. If the version has not yet been published, there is no need to change it again. Once a GitHub release exists, keep its tag and assets immutable; any changed build inputs need a new version. Documentation-only changes do not need a bump.

## What the build generates

`build.ps1` compiles the native DLL, runs its tests and invokes `package.ps1`. The package script reads the source version, calculates the DLL's SHA-256, and substitutes `__VERSION__` and `__DLL_HASH__` in the JS template. It then writes the following to `build/release/`:

| File | Purpose |
| --- | --- |
| `focusVC.js` | Installable JS with its versioned DLL URL and pinned digest. |
| `focusVC.dll` | Native audio engine. |
| `external.json` | Sunbird repository index with the version, JS download URL and JS digest. |
| `focusVC-<version>-Windows-x64.zip` | Manual installation package containing the JS and DLL named for its digest, in their respective folders. |

`verify-release.js` verifies the version, URLs, manifest and both digests. The build directory is ignored by Git; do not commit generated release files from it. GitHub Actions publishes those files as release assets.

For another local build of the same version (for example, if the previous ZIP is open), run `./build.ps1 -OutputDirectory build/release-local`. This changes only the output folder, not the version or release URLs.

## Publish a release from VS Code

1. Make your changes and run `./build.ps1` (pass `-LLVM <directory>` if clang and lld are not on PATH). Check the generated package locally.
2. Set `@version` in `src/focusVC.js` if necessary, and build again. Commit the source changes and push to `main`.
3. Open the **Actions** tab on GitHub and wait until **Build and release focusVC** succeeds. Check **Releases** for the new tag, for example `v0.3.5`, and its four assets. Actions also commits the exact released JS to the root, so both the Raw GitHub URL and the repository index serve the new release. Pull the bot's commit before making more changes. No second manual commit or push is needed.

## What GitHub Actions does

- Pull requests: verify the root JS against its published release, compile, test, verify the release files, and upload an artifact; do not publish.
- Pushes to `main` and manual runs on `main`: run those checks, then verify the release artifact again. Publish a new, higher version with a Git tag and the four assets. If its release already exists with the same build inputs, skip creation. If build inputs differ, fail and ask for a version bump rather than silently ignoring changes or overwriting files.
- For each new release, `scripts/release-notes.js` generates installation instructions, describes the assets, and lists commits between the previous published tag and the release target. Commit hashes link to GitHub and the full comparison is included. Only the automated root installation-script sync commits are omitted. Asset display labels identify the JS to import; asset file names and download URLs stay unchanged.
- After publication, download and verify the actual released files, then use a bot commit to replace the root `focusVC.js`. The bot needs write access to `main`; if branch protection blocks the push, the release is still valid, but the root URL is not updated until the workflow is rerun with appropriate permissions.
- Publishing is serialized to avoid two releases being created concurrently. A source version older than the latest release is rejected.

The installation URL is `https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js`. That file always contains the last successfully synchronized published script, including its exact DLL digest and release URL. Sunbird's repository installation reads `releases/latest/download/external.json` and does not depend on the synchronization commit. The old `publish/` URL is no longer maintained.

## Previewing the next release notes

After building, run the generator with the previous published tag and the commit you want to release. For example, from PowerShell:

```powershell
node scripts/release-notes.js build/release v0.3.4 (git rev-parse HEAD)
```

This prints the notes without creating or changing any release. The target must already be a commit to appear in the changelog.
