# Releasing focusVC

## Publish a new version

1. Edit `focusVC.js` directly in the repository root.
2. Bump `// @version MAJOR.MINOR.PATCH` at the top of that file.
3. Run `./package.ps1` in PowerShell. It synchronizes the runtime version and pinned DLL hash, runs the plugin tests and generates the release files in `build/release/`.
4. Commit your changes and push to `main`. GitHub Actions tests and publishes the release automatically, including installation instructions and commits since the previous release. It never writes a commit back to the repository.

Wait for **Build and release focusVC** to finish before installing the new version through the root URL:

```text
https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js
```

For automatic updates, use the Sunbird repository `Aztilux/FocusVC`. Sunbird reads `external.json` from the latest published release.

## Version numbers

- PATCH (`0.3.6` to `0.3.7`): fixes and small internal improvements.
- MINOR (`0.3.6` to `0.4.0`): new compatible features.
- MAJOR (`0.3.6` to `1.0.0`): a major milestone or breaking change.

Only bump once per new release, not once per edit or commit. Keep released JS and DLL files immutable. Documentation-only changes can be pushed without bumping the version.

## Changing the native engine

The compiled Windows x64 DLL lives in `native/focusVC.dll`. Its SHA-256 is pinned in the root JS; `native/source.sha256` fingerprints its native source inputs. Normal JS changes do not require recompiling it.

When you change `native/voice.c`, `native/kernel32.def` or `native/winmm.def`:

1. Bump `@version` in `focusVC.js`.
2. Run `./build.ps1 -UpdateNative` (pass `-LLVM <directory>` if clang and lld are not on PATH). It compiles and tests the DLL, updates the repository DLL and source fingerprint, then updates the JS and packages the release.
3. Commit the native source, DLL, fingerprint and root JS together, and push to `main`.

Running `./build.ps1` without `-UpdateNative` compiles and tests the native source but does not replace the versioned DLL. This avoids changing the release hash just because a different compiler was used.

## What GitHub Actions does

- Build and test on pushes to `main`, pull requests and manual runs. Verify the root JS, committed DLL, source fingerprint and generated manifest without modifying source files.
- Publish on `main` only. If the version already exists with the same plugin files and native source, skip it; otherwise require a new version. Reject versions older than the latest release.
- Publish the exact root JS and committed DLL, with four release assets:

| File | Purpose |
| --- | --- |
| `focusVC.js` | Plugin file to import into Sunbird. |
| `focusVC.dll` | Native audio engine. |
| `external.json` | Sunbird repository index with the version and JS SHA-256. |
| `focusVC-<version>-Windows-x64.zip` | Manual installation package, with JS, hash-named DLL and README. |

The development guide is not included in the manual ZIP. GitHub's automatic source archives still contain the repository itself.

The `build/` directory is ignored by Git; do not commit generated packages from it. The release workflow never modifies `main` or overwrites old release assets.

## Preview the release notes

After packaging, run:

```powershell
node scripts/release-notes.js build/release v0.3.5 (git rev-parse HEAD)
```

Replace the previous tag as needed. This prints the notes and links to the commits without publishing anything. Only committed changes are included.
