# focusVC

Hear one person more clearly in a Discord voice channel. Open their profile from the voice list to lower everyone else to 20% of their usual volume. Close the profile to restore your mix.

For [Sunbird](https://sunbird.tools/) on Windows x64, with Discord Phoenix 2.0.101652.

## Install

You need [Sunbird](https://sunbird.tools/) installed first. Choose one installation method:

**A. Add as a plugin repository (recommended for updates).** Open **Settings → Sunbird**, add a plugin repository and enter:

```text
Aztilux/FocusVC
```

Sunbird reads the latest release's `external.json`, verifies the JS digest and offers updates when a new release is available.

**B. Install from a URL.** In **Settings → Sunbird**, select **Install Plugin from URL** and paste:

```text
https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js
```

**C. Install from a file.** Download `focusVC.js` from the [latest release](https://github.com/Aztilux/FocusVC/releases/latest), then use **Install Plugin from File** in **Settings → Sunbird**.

Enable **focusVC** after installation. Review the native code prompt before approving it; the DLL runs with the same permissions as Discord.

On first use, Sunbird downloads the matching DLL from [GitHub Releases](https://github.com/Aztilux/FocusVC/releases), verifies its SHA-256 and caches it. You only need to install the JS.

## Usage

Click a name or avatar in the voice channel. Green headphones mark the person in focus. Profiles opened from DMs or the server member list leave your audio alone.

- **Other voices** sets how much of each person's volume you hear. Set it to 0% to hear only the selected person.
- **Play a sound** toggles the rising cue when focus starts and the descending cue when it ends.
- **Ctrl + Alt + F** restores your mix without closing the profile.

If you hear no change, join a call and select **Check audio** in the plugin settings. If the engine is still waiting, rejoin with focusVC enabled.

## Build

Run `./build.ps1` on Windows x64 with LLVM, Node.js and PowerShell. The build runs the tests and writes the release files to `build/release/`. Edit `src/focusVC.js` for development; the root `focusVC.js` is the released installation file.

For a new release, change `@version` in `src/focusVC.js` and push to `main`. GitHub Actions publishes the files and automatically updates the root installation script. Never overwrite an existing release. See [the release guide](RELEASING.md) for the full process.
