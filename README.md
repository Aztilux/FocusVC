# focusVC for Sunbird

Open someone's profile from the voice list to hear them over the rest of the call. Close the profile to restore everyone's volume. Only your local mix changes.

**Experimental · Windows x64 · Discord Phoenix 2.0.101652 · Sunbird native ABI v1**

## Install with updates

Paste this repository into Sunbird's plugin repository settings.

```text
https://github.com/Aztilux/FocusVC
```

Sunbird reads the latest GitHub Release's `external.json`. The plugin and DLL are pinned to that release.

1. If you have a manual installation, close Phoenix and move `plugins/focusVC.js` outside the plugins folder as a backup. Restart Phoenix.
2. Add the URL above as a repository, then install **focusVC** from that repository. Enable it before joining a call.
3. Review the native code permission. The DLL runs with the client's privileges. Only enable it if you trust the publisher.
4. Keep automatic updates enabled in Sunbird. On startup, Sunbird checks the repository for newer versions. You may need to approve native code again after an update.

The index pins the script's SHA-256 digest. The script pins the DLL's digest. If either download fails verification just after an update, wait for GitHub's cache to refresh and try again.

## Use focusVC

Click a participant's name or avatar in the call. Green headphones should appear beside their name. Opening a profile from a DM or the server member list should leave audio unchanged.

| Control | Effect |
| --- | --- |
| Other voices (%) | Defaults to 20% of each person's own volume. Choose 0% to hear only the selected person. |
| Play a sound when focus starts or ends | Toggle both cues. |
| Restore volumes | End focus without closing the profile. The shortcut is **Ctrl + Alt + F** with Discord in the foreground. |
| Check audio | Show engine status and anonymous event counts. |

Discord's sliders keep showing the original levels. If you adjust one during focus, the new value is restored when focus ends. Disconnecting the selected participant or disabling the plugin also restores volume.

## Troubleshooting

Test in a casual call with two other people. Open and close a profile from the call, then open the same person's profile from a DM. Choose **Check audio**.

- If the engine is waiting or **Voices** stays at zero, rejoin with focusVC enabled. Adjusting a participant's volume can also register them.
- If **Profiles** increases but **Voice clicks** and **Voice cards** stay at zero, the voice interaction was missed. If audio stays reduced after closing the profile, check **Closes** and press **Ctrl + Alt + F**.
- Report the counters, Phoenix version, icon and sound behavior. Leave out personal identifiers. Incompatible builds are rejected. Keep those checks enabled.

## Manual installation and removal

Download the Windows x64 ZIP from [Releases](https://github.com/Aztilux/FocusVC/releases/latest). Close Phoenix and copy its `native` and `plugins` folders into `%LOCALAPPDATA%\DiscordPhoenix\sunbird`. Keep the long DLL filename. Manual copies do not register an update source.

To uninstall, disable focusVC, close Phoenix and remove `plugins/focusVC.js`. Its cached library is `native/<sha256>.dll`, where the digest comes from the script. Leave other libraries intact.

## Development

On Windows x64 with Node.js, PowerShell and LLVM, run `./build.ps1 -LLVM 'C:\Program Files\LLVM\bin'`. This builds the DLL, runs the native and JavaScript tests and creates the four release files in `build/release`. The root script is a template. Install only the generated script.

Push to `main` to build and publish a new version. Increment `@version` in `focusVC.js` before releasing changes. Existing releases are never overwritten.
