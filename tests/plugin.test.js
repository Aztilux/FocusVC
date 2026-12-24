const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const root = path.join(__dirname, "..");
const js = fs.readFileSync(path.join(root, "focusVC.js"), "utf8");
const version = js.match(/^\/\/ @version (\S+)$/m)[1];
const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(root, "native/focusVC.dll"))).digest("hex");
const A = "111111111111111111", B = "222222222222222222";
const tick = () => new Promise(resolve => setImmediate(resolve));

// Execute the actual plugin. Only the Sunbird host/native boundary is faked;
// all focus transitions, commands, notifications and callbacks are real JS.
function launch(t, {percent = 20, sound = true, native = true, loadError, load, legacy = false, optionalUI = true, source = js} = {}) {
  const h = {
    options: {percent, sound}, selected: "", status: 1, commands: [], loads: [],
    updates: [], toasts: [], notices: [], dismissals: 0, sleeps: [], polls: [],
    response: undefined
  };
  const phoenix = {
    settings: {define(schema) { h.settings = schema; return h.options; }},
    ui: {toast(message) { h.toasts.push(message); }},
    sleep(ms) {
      h.sleeps.push(ms);
      return new Promise(resolve => h.polls.push(resolve));
    },
    onAccountSwitch(fn) { h.reset = fn; },
    onUnload(fn) { h.unload = fn; }
  };
  if (!legacy) phoenix.ui.notify = notice => {
    h.notices.push(notice);
    return () => { h.dismissals++; };
  };
  if (optionalUI) {
    phoenix.ui.addMemberDecoration = d => {
      h.decoration = d;
      return {update(...args) { h.updates.push(args); }};
    };
    phoenix.ui.addShortcut = s => { h.shortcut = s; };
  }
  if (native) phoenix.native = {
    async load(url, digest) {
      h.loads.push({url, digest});
      if (loadError) throw Error(loadError);
      return load ? load() : 0; // 0 is a valid native handle.
    },
    call(handle, symbol, command) {
      h.commands.push({handle, symbol, command});
      if (h.response) return h.response(command);
      if (command === "-" || command === "!") h.selected = "";
      return h.selected + "," + h.status + ",3,7,2,4,1";
    }
  };
  vm.runInNewContext(source, {phoenix}, {filename: "focusVC.js"});
  h.ready = tick;
  h.step = async (id = h.selected) => {
    h.selected = id;
    assert.equal(h.polls.length, 1, "Exactly one pending poll");
    h.polls.shift()();
    await tick();
  };
  h.stop = async () => {
    if (h.stopped) return;
    h.stopped = true;
    h.unload();
    for (const resolve of h.polls.splice(0)) resolve();
    await tick();
  };
  h.calls = () => h.commands.map(c => c.command);
  t.after(h.stop);
  return h;
}

test("initialization loads the versioned DLL with its real digest and configures volume", async t => {
  const h = launch(t, {percent: 35});
  await h.ready();
  assert.deepEqual(h.loads, [{url: "https://github.com/Aztilux/FocusVC/releases/download/v" + version + "/focusVC.dll", digest: hash}]);
  assert.deepEqual(h.commands, [{handle: 0, symbol: "focus", command: "35"}, {handle: 0, symbol: "focus", command: "?"}]);
  assert.deepEqual(h.sleeps, [20]);
  assert.equal(h.settings.percent.min, 0);
  assert.equal(h.settings.percent.max, 90);
  assert.equal(h.settings.percent.default, 20);
  assert.equal(h.settings.sound.default, true);
  assert.equal(h.decoration.render({userId: A}), null);
  assert.equal(h.decoration.render({userId: B}), null);
  assert.equal(h.shortcut.key, "f");
  assert.equal(h.shortcut.ctrl, true);
  assert.equal(h.shortcut.alt, true);
  assert.deepEqual(h.toasts, []);
});

test("focus transitions refresh the voice UI and play one cue per change, not per poll", async t => {
  const h = launch(t);
  await h.ready();
  await h.step(A);
  await h.step(A);
  await h.step(B);
  await h.step("");
  await h.step("");
  assert.deepEqual(h.calls(), ["20", "?", "?", "s", "?", "?", "s", "?", "e", "?"]);
  assert.deepEqual(h.updates, [[], [], []]);
  assert.equal(h.decoration.render({userId: B}), null);
  assert.deepEqual(h.toasts, []);
});

test("sound toggle suppresses both cues; slider forwards rounded, zero and max values", async t => {
  const h = launch(t, {sound: false});
  await h.ready();
  await h.step(A);
  h.settings.percent.onChange(44.6);
  h.settings.percent.onChange(0);
  h.settings.percent.onChange(90);
  await h.step("");
  assert.deepEqual(h.calls(), ["20", "?", "?", "45", "0", "90", "?"]);
  assert.deepEqual(h.updates, [[], []]);
  h.options.sound = true;
  await h.step(A);
  await h.step("");
  assert.deepEqual(h.calls().slice(-4), ["?", "s", "?", "e"]);
});

test("both restore controls end focus and account switch resets the engine before applying settings", async t => {
  const h = launch(t, {percent: 30});
  await h.ready();
  await h.step(A);
  h.shortcut.run();
  assert.equal(h.selected, "");
  assert.deepEqual(h.calls().slice(-2), ["-", "e"]);
  await h.step(B);
  h.settings.restore.onPress();
  assert.deepEqual(h.calls().slice(-2), ["-", "e"]);
  await h.step(A);
  h.options.percent = 40;
  h.reset();
  assert.deepEqual(h.calls().slice(-3), ["!", "e", "40"]);
  assert.equal(h.selected, "");
});

test("diagnostics distinguish waiting and ready, expose counts but no user ID", async t => {
  const h = launch(t);
  h.status = 0;
  await h.ready();
  h.settings.check.onPress();
  assert.match(h.toasts[0], /Waiting for the audio engine/);
  h.status = 1;
  await h.step(A);
  h.settings.check.onPress();
  assert.match(h.toasts[1], /Audio engine ready/);
  for (const term of ["Voices 3", "Profiles 7", "Closes 2", "Voice clicks 4", "Voice cards 1", "Focus active"]) {
    assert.ok(h.toasts[1].includes(term), term);
  }
  assert.ok(!h.toasts[1].includes(A));
});

test("unload clears focus without a cue or further polling", async t => {
  const h = launch(t);
  await h.ready();
  await h.step(A);
  const before = h.calls();
  await h.stop();
  assert.deepEqual(h.calls(), [...before, "-"]);
  assert.equal(h.selected, "");
  assert.equal(h.polls.length, 0);
  assert.deepEqual(h.toasts, []);
});

test("unloading during native download does not initialize or poll after it resolves", async t => {
  let resolve;
  const h = launch(t, {load: () => new Promise(r => { resolve = r; })});
  await h.stop();
  resolve(0);
  await tick();
  assert.equal(h.loads.length, 1);
  assert.deepEqual(h.commands, []);
  assert.deepEqual(h.sleeps, []);
  assert.deepEqual(h.toasts, []);
});

test("old host without optional decoration or shortcut still supports focus", async t => {
  const h = launch(t, {optionalUI: false});
  await h.ready();
  await h.step(A);
  h.settings.restore.onPress();
  assert.deepEqual(h.calls().slice(-4), ["?", "s", "-", "e"]);
  assert.deepEqual(h.toasts, []);
});

for (const [name, options] of [
  ["native API missing", {native: false}],
  ["permission denied", {loadError: "the user hasn't allowed this library yet"}],
  ["permission pending", {loadError: "waiting for the user to allow native code"}]
]) {
  test(name + ": persistent warning is replaced on check and dismissed on unload", async t => {
    const h = launch(t, options);
    await h.ready();
    assert.equal(h.notices.length, 1);
    assert.equal(h.notices[0].durationMs, 0);
    assert.match(h.notices[0].body, /Allow native code/);
    h.settings.percent.onChange(60);
    h.settings.restore.onPress();
    h.reset();
    assert.deepEqual(h.commands, []);
    assert.deepEqual(h.sleeps, []);
    h.settings.check.onPress();
    assert.equal(h.notices.length, 2);
    assert.equal(h.dismissals, 1);
    await h.stop();
    assert.equal(h.dismissals, 2);
    assert.deepEqual(h.toasts, []);
  });
}

test("permission warning falls back to a toast on a legacy host", async t => {
  const h = launch(t, {native: false, legacy: true});
  await h.ready();
  assert.equal(h.toasts.length, 1);
  assert.match(h.toasts[0], /Allow native code/);
  assert.deepEqual(h.commands, []);
});

for (const [reason, expected] of [
  ["download failed", /Check the focusVC .* DLL/],
  ["init returned 2", /Unsupported Phoenix or audio engine version/],
  ["init returned 4", /could not enable profile tracking/],
  ["init returned 5", /could not enable volume control/]
]) {
  test("load error: " + reason, async t => {
    const h = launch(t, {loadError: reason});
    await h.ready();
    assert.equal(h.toasts.length, 1);
    assert.match(h.toasts[0], expected);
    assert.deepEqual(h.commands, []);
    assert.deepEqual(h.sleeps, []);
  });
}

for (const [name, response, expected] of [
  ["malformed reply", () => "not a valid reply", /Check the focusVC .* DLL/],
  ["non-string reply", () => null, /Check the focusVC .* DLL/],
  ["native exception", () => { throw Error("native failed"); }, /Check the focusVC .* DLL/],
  ["unsupported media", () => ",3,0,0,0,0,0", /Unsupported Phoenix or audio engine version/],
  ["failed volume hook", () => ",5,0,0,0,0,0", /could not enable volume control/]
]) {
  test(name + " during active focus: restore, refresh, stop polling and report", async t => {
    const h = launch(t);
    await h.ready();
    await h.step(A);
    h.response = command => {
      if (command === "-") {
        h.selected = "";
        return ",1,3,7,2,4,1";
      }
      return response();
    };
    await h.step();
    assert.equal(h.selected, "");
    assert.deepEqual(h.calls().slice(-2), ["?", "-"]);
    assert.deepEqual(h.updates, [[], []]);
    assert.equal(h.polls.length, 0);
    assert.equal(h.toasts.length, 1);
    assert.match(h.toasts[0], expected);
    h.settings.check.onPress();
    assert.equal(h.toasts.length, 2);
    assert.match(h.toasts[1], expected);
    const commands = h.calls();
    h.settings.restore.onPress();
    await h.stop();
    assert.deepEqual(h.calls(), commands);
  });
}
