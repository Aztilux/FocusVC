# focusVC

A [Sunbird](https://sunbird.tools/) plugin that helps you hear one person clearly in a Discord voice call. Open their profile from the voice list to turn everyone else down, then close it to get your usual volume mix back.

> [!WARNING]
> This is a vibe-coded, AI-assisted project. It is experimental and may contain bugs or crash Discord. **Use at your own risk.** focusVC requires native code permission, which lets its DLL run inside Discord with the same privileges as the client. Review the source and only grant permission if you trust it. Automated tests and SHA-256 checks are not a security audit.

## Features

- Focus on a participant by clicking their profile from the voice list; profiles opened from DMs or the server member list do not activate focus.
- Reduce other participants to a configurable percentage of their usual volume (20% by default).
- Restore individual volumes when focus ends.
- Green headphones show who is currently focused.
- Optional, distinct sounds for entering and leaving focus.
- Restore volumes at any time with `Ctrl + Alt + F`.

## Compatibility

| Platform | Supported |
| --- | --- |
| Windows x64 | Discord Phoenix **2.0.101652**, with Sunbird |
| macOS, Linux, mobile | Not supported |

focusVC uses native hooks tied to this Phoenix build. A Discord update may make it incompatible until the plugin is updated.

## Install

You need [Sunbird](https://sunbird.tools/) installed first. Pick one of these methods:

**A. Add as a plugin repository (recommended for updates).**

In Discord, open **Settings → Sunbird**, add a plugin repository and enter:

```text
Aztilux/FocusVC
```

Sunbird reads the latest release's `external.json`, verifies the plugin download and offers updates as new versions are published.

**B. Install from a URL.**

In **Settings → Sunbird**, select **Install Plugin from URL** and paste:

```text
https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js
```

**C. Install from a file.**

Download `focusVC.js` from the [latest release](https://github.com/Aztilux/FocusVC/releases/latest). In **Settings → Sunbird**, install a plugin from a file and select the downloaded JS.

After installing, enable **focusVC** and review the native code permission prompt. You only need to import the JS; Sunbird downloads the matching `focusVC.dll`, checks its SHA-256 and caches it automatically. If native permission is denied, focusVC stays inactive.

If installing from the root URL immediately after a new version is pushed, wait for the release workflow to finish so its matching DLL is available.

## Usage

1. Join a voice call.
2. Click the name or avatar of the person you want to hear. The green headphones indicate who is in focus.
3. Close their profile to restore your usual mix.

### Settings

| Setting | What it does |
| --- | --- |
| Other voices (%) | Percentage of each other participant's original volume, from 0% to 90%. Use 0% to hear only the selected person. |
| Play a sound | Toggle the start and end audio cues. |
| Restore volumes | End focus immediately, without closing the profile. Shortcut: `Ctrl + Alt + F`. |
| Check audio | Show the native engine status and diagnostic counts. |

## Troubleshooting

- **Native code required:** review and approve focusVC's native code permission in Sunbird if you trust the plugin.
- **No change in volume:** use **Check audio** while in a call. If the engine is waiting or existing participants were not detected, rejoin with focusVC enabled.
- **Unsupported version:** check that you are using the Phoenix build listed above. Do not disable the compatibility checks.

If the problem persists, [open an issue](https://github.com/Aztilux/FocusVC/issues) with your Sunbird and Phoenix versions, the circumstances of the bug and the **Check audio** output. Do not include your token or other private information.

## Building from source

The root `focusVC.js` is the plugin's source and installation script. The matching compiled DLL is checked into `native/focusVC.dll`.

To package the plugin, install Node.js and run the following from PowerShell:

```powershell
./package.ps1
```

To compile and test the native engine, you'll also need Windows x64 and LLVM (clang and lld):

```powershell
./build.ps1
```

The build compiles and tests the native engine, then packages the committed DLL and root JS in `build/release/`. To replace the committed DLL after making native changes, bump the version in `focusVC.js` and run `./build.ps1 -UpdateNative`.

See [RELEASING.md](RELEASING.md) for versioning and the release workflow.

focusVC is an independent plugin and is not affiliated with Discord or Sunbird.
