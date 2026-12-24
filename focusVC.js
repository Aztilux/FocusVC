// @description Open a profile from the voice list to lower other voices. Close it to restore their volume.
// @version 0.3.6
// @author Aztilux
// @platform windows-x86_64
// @permissions native
"use strict";

(() => {
  const p = phoenix, ui = p.ui;
  const version = "0.3.6";
  const sha256 = "7e973d6ce4b436d8ed52aa2c8ad925f66db391653b7f4267022dd8149ad7a2e2";
  let library, closed = false, active = "", problem = "Starting the audio engine.";
  let nativeDenied = false, dismissWarning;
  const options = p.settings.define({
    percent: {
      type: "slider", title: "Other voices (%)", default: 20, min: 0, max: 90, step: 5,
      description: "Percentage of each person’s usual volume while focused. Set to 0 to hear only the selected person.",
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
  function showProblem() {
    if (closed) return;
    if (nativeDenied && typeof ui.notify === "function") {
      dismissWarning?.();
      dismissWarning = ui.notify({title: "Native code required", body: problem, durationMs: 0});
    } else notify(problem);
  }
  function permissionProblem() {
    nativeDenied = true;
    problem = "focusVC is inactive. Allow native code for focusVC in Sunbird to enable voice focus.";
    showProblem();
  }
  function call(command) { return p.native.call(library, "focus", command); }
  function sync(command) {
    const raw = call(command);
    if (typeof raw !== "string" || !/^\d*,[0135],\d+,\d+,\d+,\d+,\d+$/.test(raw)) throw Error("Invalid audio engine response");
    const [id, status, count, profiles, closes, clicks, cards] = raw.split(",");
    if (status === "3" || status === "5") throw Error("init returned " + status);
    if (active !== id) {
      const old = active;
      active = id;
      // An unchanged empty per-user decoration may not invalidate any view.
      // Force one refresh per transition; the native marker is already set.
      decoration?.update?.();
      if (id) {
        if (options.sound) call("s");
      } else if (old && options.sound) call("e");
    }
    return {status, count, profiles, closes, clicks, cards};
  }
  function restore() {
    if (library !== undefined) sync("-");
  }
  function check() {
    if (library === undefined) return showProblem();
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
    dismissWarning?.();
    if (library !== undefined) {
      try { call("-"); } catch { /* Native shutdown also restores volume levels. */ }
    }
  });

  async function init() {
    if (typeof p.native?.load !== "function" || typeof p.native?.call !== "function") return permissionProblem();
    try {
      // Sunbird checks the DLL against the pinned digest before loading it.
      const id = await p.native.load("https://github.com/Aztilux/FocusVC/releases/download/v" + version + "/focusVC.dll", sha256);
      if (closed) return;
      library = id;
      sync(String(Math.round(options.percent)));
      while (!closed) {
        sync("?");
        await p.sleep(20);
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
      if (/user hasn't allowed this library yet|waiting for the user to allow native code/i.test(reason)) return permissionProblem();
      problem = /init returned [123]/.test(reason) ? "Unsupported Phoenix or audio engine version."
        : /init returned 4/.test(reason) ? "Sunbird could not enable profile tracking and the voice indicator."
        : /init returned 5/.test(reason) ? "Sunbird could not enable volume control."
        : "Check the focusVC " + version + " DLL and native code permission.";
      showProblem();
    }
  }
  init();
})();
