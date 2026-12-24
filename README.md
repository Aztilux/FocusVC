# focusVC

Hear one person more clearly in a Discord voice channel. Open their profile from the voice list to lower everyone else to 20% of their usual volume. Close the profile to restore your mix.

For [Sunbird](https://sunbird.tools/) on Windows x64, with Discord Phoenix 2.0.101652.

## Install

In **Settings → Sunbird → Plugins**, choose **Install Plugin from URL** and paste this link.

```text
https://raw.githubusercontent.com/Aztilux/FocusVC/main/publish/focusVC.js
```

Click **Install Plugin**, then enable **focusVC**. Review the native code prompt before approving it. The DLL runs with the same permissions as Discord.

On first use, Sunbird downloads the matching DLL from [GitHub Releases](https://github.com/Aztilux/FocusVC/releases), verifies its SHA-256 and caches it. You only need to install the JS.

For repository updates, add `Aztilux/FocusVC` under **Plugin Repositories** instead. Choose one installation method.

## Usage

Click a name or avatar in the voice channel. Green headphones mark the person in focus. Profiles opened from DMs or the server member list leave your audio alone.

- **Other voices** sets how much of each person's volume you hear. Set it to 0% to hear only the selected person.
- **Play a sound** toggles the cues when focus starts and ends.
- **Ctrl + Alt + F** restores your mix without closing the profile.

If you hear no change, join a call and select **Check audio** in the plugin settings. If the engine is still waiting, rejoin with focusVC enabled.

## Build

Run `./build.ps1` on Windows x64 with LLVM, Node.js and PowerShell. The build runs the tests and writes the release files to `build/release/`. The root `focusVC.js` is the source template.

For a new release, bump `@version` in the template and push to `main`. Once GitHub Actions publishes the release, copy its exact `focusVC.js` asset into `publish/` and commit it. The DLL digest must match the published build.
