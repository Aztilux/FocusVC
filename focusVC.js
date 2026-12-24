// @description Open a profile from the voice list to lower other voices. Close it to restore their volume.
// @version 0.3.4
// @author Aztilux
// @platform windows-x86_64
// @permissions native
"use strict";

(() => {
  const p = phoenix, ui = p.ui;
  const sha256 = "87a4fa551a8b04e5562c8d18ac5f6fe5a9b31e6addb05cdd69bcc44539e068a8";
  let library, closed = false, active = "", problem = "Starting the audio engine.";
  const options = p.settings.define({
    percent: {
      type: "slider", title: "Other voices (%)", default: 20, min: 0, max: 90, step: 5,
      description: "Percentage of each person's usual volume while focused. Set to 0 to hear only the selected person.",
      onChange(value) { if (library !== undefined) sync(String(Math.round(value))); }
    },
    sound: { type: "switch", title: "Play a sound when focus starts or ends", default: true },
    restore: { type: "button", title: "Restore volumes (Ctrl + Alt + F)", onPress: restore },
    check: { type: "button", title: "Check audio", onPress: check }
  });

  // Sunbird's update also invalidates the member/profile views. Register
  // an empty decoration solely for that redraw; the SVG is drawn natively
  // in the voice row and must never appear in the profile.
  const decoration = ui.addMemberDecoration?.({render() { return null; }});
  function notify(message) { if (!closed) ui.toast("focusVC | " + message); }
  function call(command) { return p.native.call(library, "focus", command); }
  function sync(command) {
    const raw = call(command);
    if (typeof raw !== "string" || !/^\d*,[0135],\d+,\d+,\d+,\d+,\d+$/.test(raw)) throw Error("Invalid audio engine response");
    const [id, status, count, profiles, closes, clicks, cards] = raw.split(",");
    if (status === "3" || status === "5") throw Error("init returned " + status);
    if (active !== id) {
      const old = active;
      active = id;
      if (old) decoration?.update?.(old);
      if (id) {
        decoration?.update?.(id);
        if (options.sound) call("s");
      } else if (old && options.sound) call("e");
    }
    return {status, count, profiles, closes, clicks, cards};
  }
  function restore() {
    if (library !== undefined) sync("-");
  }
  function check() {
    if (library === undefined) return notify(problem);
    const {status, count, profiles, closes, clicks, cards} = sync("?");
    notify((status === "0" ? "Waiting for the audio engine" : "Audio engine ready") +
      " | Voices " + count + " | Voice clicks " + clicks + " | Voice cards " + cards +
      " | Profiles " + profiles + " | Closes " + closes + (active ? " | Focus active" : ""));
  }
  ui.addShortcut?.({ key: "f", ctrl: true, alt: true, run: restore });
  p.onAccountSwitch?.(() => {
    if (library === undefined) return;
    sync("!");
    sync(String(Math.round(options.percent)));
  });
  p.onUnload(() => {
    closed = true;
    if (library !== undefined) {
      try { call("-"); } catch { /* Native shutdown also restores volume levels. */ }
    }
  });

  async function init() {
    if (!p.native) {
      problem = "Allow native code for focusVC in Sunbird.";
      return notify(problem);
    }
    try {
      // Sunbird checks the DLL against the pinned digest before loading it.
      const id = await p.native.load("https://github.com/Aztilux/FocusVC/releases/download/v0.3.4/focusVC.dll", sha256);
      if (closed) return;
      library = id;
      sync(String(Math.round(options.percent)));
      while (!closed) {
        sync("?");
        await p.sleep(75);
      }
    } catch (e) {
      if (closed) return;
      if (library !== undefined) {
        try { call("-"); } catch {}
        library = undefined;
      }
      active = "";
      decoration?.update?.();
      const reason = String(e);
      problem = /init returned [123]/.test(reason) ? "Unsupported Phoenix or audio engine version."
        : /init returned 4/.test(reason) ? "Sunbird could not enable profile tracking and the voice indicator."
        : /init returned 5/.test(reason) ? "Sunbird could not enable volume control."
        : "Check the focusVC 0.3.4 DLL and native code permission.";
      notify(problem);
    }
  }
  init();
})();
