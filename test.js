// Run via build.ps1 or node test.js [path to Discord.exe].
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {verifyRelease, verifyScript, versionOf, compareVersions, verifyNativeSource} = require("./verify-release.js");
const {renderReleaseNotes} = require("./scripts/release-notes.js");
const args = process.argv.slice(2);
const dist = args[0] === "--release-dir" ? path.resolve(args.splice(0,2)[1]) : path.join(__dirname, "build", "release");
const {script: js, version, hash} = verifyRelease(dist);
const rootBytes = fs.readFileSync(path.join(__dirname,"focusVC.js"));
assert.equal(versionOf(rootBytes.toString("utf8")), version);
assert(rootBytes.equals(fs.readFileSync(path.join(dist,"focusVC.js"))),"Release JS must exactly match root JS");
assert(fs.readFileSync(path.join(__dirname,"native","focusVC.dll")).equals(fs.readFileSync(path.join(dist,"focusVC.dll"))),"Release DLL must exactly match repository DLL");
verifyNativeSource();
assert.equal(compareVersions("0.3.10", "0.3.9"), 1);
assert.equal(compareVersions("0.3.5", "0.3.5"), 0);
assert.equal(compareVersions("0.3.5", "0.4.0"), -1);
assert.throws(()=>compareVersions("0.03.5", "0.3.4"));
assert.throws(()=>verifyScript(js.replace(hash,"__DLL_HASH__")));
assert.throws(()=>verifyScript(js.replace(`const version = "${version}";`, 'const version = "999.999.999";')));
assert.throws(()=>verifyScript(js.replace(hash,"not-a-hash")));
assert(!/showFloatingPanel|addMenuAction|addAccountButton|phoenix\.fetch|https?:\/\/127\.|require\(|oauth2|discord-ipc|SET_USER_VOICE_SETTINGS/i.test(js));

async function simulate() {
  let loads = 0;
  let selected = "", registration, shortcut, settings, resume, unload, reset, volume;
  const updates=[], toasts=[], sounds=[];
  const opts={percent:20,sound:true};
  const phoenix = {
    settings:{define(schema) { settings=schema; return opts; }},
    ui:{
      addMemberDecoration(d) { registration=d; return {update(id) {updates.push(id);}}; },
      addShortcut(s) { shortcut=s; }, toast(msg) { toasts.push(msg); }
    },
    native:{
      async load(url,digest) {
        loads++;
        assert.equal(url,"https://github.com/Aztilux/FocusVC/releases/download/v"+version+"/focusVC.dll");
        assert.equal(digest,hash);
        return 0;
      },
      call(id,name,cmd) {
        assert.equal(id,0);
        assert.equal(name,"focus");
        if (cmd==="-" || cmd==="!") selected="";
        else if (cmd==="s") sounds.push(selected);
        else if (cmd==="e") sounds.push("end");
        else if (cmd!=="?") volume=Number(cmd);
        return selected+",1,3,7,2,4,1";
      }
    },
    sleep(ms) {
      assert.equal(ms, 20);
      return new Promise(resolve=>{ resume=resolve; });
    },
    onAccountSwitch(fn) { reset=fn; },
    onUnload(fn) { unload=fn; }
  };
  vm.runInNewContext(js,{phoenix});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick();
  assert.equal(loads,1);
  assert.equal(volume,20);
  assert.deepEqual(Object.values(settings).map(s=>s.title),["Other voices (%)","Play a sound when focus starts or ends","Restore volumes (Ctrl + Alt + F)","Check audio"]);
  assert(shortcut.key==="f" && shortcut.ctrl && shortcut.alt);
  const a="111111111111111111", b="222222222222222222";
  selected=a; resume(); await tick();
  assert.equal(registration.render({userId:a}),null);
  assert.equal(registration.render({userId:b}),null);
  resume(); await tick();
  assert.deepEqual(sounds,[a]);
  selected=""; resume(); await tick();
  assert.equal(registration.render({userId:a}),null);
  assert.deepEqual(sounds,[a,"end"]);
  selected=a; resume(); await tick();
  selected=b; resume(); await tick();
  assert.deepEqual(sounds,[a,"end",a,b]);
  assert.deepEqual(updates,[undefined,undefined,undefined,undefined]);
  shortcut.run();
  assert.equal(selected,"");
  assert.deepEqual(sounds,[a,"end",a,b,"end"]);
  opts.sound=false;
  selected=a; resume(); await tick();
  assert.deepEqual(sounds,[a,"end",a,b,"end"]);
  settings.percent.onChange(45);
  assert.equal(volume,45);
  assert.equal(toasts.length,0);
  settings.check.onPress();
  assert(toasts[0].includes("Voices 3") && toasts[0].includes("Profiles 7") && toasts[0].includes("Closes 2") && toasts[0].includes("Voice clicks 4") && toasts[0].includes("Voice cards 1") && !toasts[0].includes(a));
  reset();
  assert.equal(selected,"");
  selected=b; resume(); await tick();
  unload(); resume(); await tick();
  assert.equal(selected,"");
  console.log("OK: no panel, focus, cue deduplication, mute, restore, diagnostics and unload");
}
async function simulateProblem({native, sticky, legacy = false}) {
  let settings, unload, dismissals = 0;
  const toasts=[], notices=[];
  const phoenix = {
    settings:{define(schema) { settings=schema; return {percent:20,sound:true}; }},
    ui:{toast(message) { toasts.push(message); }},
    native,
    onUnload(fn) { unload=fn; }
  };
  if (!legacy) phoenix.ui.notify = notice => {
    notices.push(notice);
    return () => { dismissals++; };
  };
  vm.runInNewContext(js,{phoenix});
  await new Promise(resolve=>setImmediate(resolve));
  if (sticky && !legacy) {
    assert.equal(toasts.length,0);
    assert.equal(notices.length,1);
    assert.equal(notices[0].durationMs,0);
    assert.match(notices[0].body,/Allow native code/);
    settings.check.onPress();
    assert.equal(notices.length,2);
    assert.equal(dismissals,1,"Check audio replaces the previous warning");
    unload();
    assert.equal(dismissals,2,"Unload dismisses the warning");
  } else {
    assert.equal(notices.length,0);
    assert.equal(toasts.length,1);
    assert.match(toasts[0],sticky ? /Allow native code/ : new RegExp(version.replaceAll(".","\\.")));
    unload();
  }
}
function checkImage(file,kind,stamp,size) {
  const image=fs.readFileSync(file);
  const u32=n=>image.readUInt32LE(n);
  const pe=u32(60);
  assert.equal(u32(pe+8),stamp);
  assert.equal(u32(pe+80),size);
  function offset(rva) {
    const start=pe+24+image.readUInt16LE(pe+20);
    for(let i=0;i<image.readUInt16LE(pe+6);++i) {
      const row=start+i*40, diff=rva-u32(row+12);
      if(diff>=0 && diff<u32(row+16)) return u32(row+20)+diff;
    }
    throw Error("Invalid section");
  }
  function verifySites(name,count) {
    const specs=fs.readFileSync("native/voice.c","utf8").split("Site "+name+"[] = {")[1].split("};")[0];
    const sites=Array.from(specs.matchAll(/\{(0x[a-f0-9]+), (\d+), (0x[a-f0-9]+)\}/g),m=>m.slice(1).map(Number));
    assert.equal(sites.length,count);
    for (const [rva,n,expected] of sites) {
    let h=2166136261;
    const pos=offset(rva);
    for(const b of image.subarray(pos,pos+n)) h=Math.imul(h^b,16777619)>>>0;
      assert.equal(h,expected,"signature "+rva.toString(16));
    }
    return sites;
  }
  const sites=verifySites(kind,kind==="media" ? 4 : 12);
  if(kind==="media") {
    const base=Number(image.readBigUInt64LE(pe+48));
    const vt=i=>Number(image.readBigUInt64LE(offset(0x343d2f8)+8*i));
    assert.equal(vt(1),0x288);
    assert.equal(vt(2),8);
    [0,24,20,18].forEach((index,i)=>assert.equal(vt(index)-base,sites[i][0]));
  } else {
    const ui=verifySites("graphics",10);
    const icon=offset(ui[9][0]);
    assert.equal(image.subarray(icon,icon+20).toString(),"icons/Headphones.svg");
    const thunk=offset(ui[7][0]);
    assert.equal(image[thunk],0xe9);
    assert.equal(ui[7][0]+5+image.readInt32LE(thunk+1),ui[8][0]);
    const base=Number(image.readBigUInt64LE(pe+48));
    const vt=i=>Number(image.readBigUInt64LE(offset(0x131bbc78)+8*i));
    assert.equal(vt(0)-base,sites[4][0]);
    assert.equal(vt(1),0x2740);
    assert.equal(vt(2),8);
    const caller=sites[2][0];
    for(const [delta,k] of [[0x235,1],[0x142,3]]) {
      const pc=caller+delta;
      assert.equal(image[offset(pc)-5],0xe8);
      assert.equal(pc+image.readInt32LE(offset(pc)-4),sites[k][0]);
    }
    assert.equal(u32(offset(sites[0][0]+0xc4)),0x22e8);
    for (const [pc,k] of [[0x59fb9ed,6],[0x5da1fc3,8]]) {
      assert.equal(image[offset(pc)-5],0xe8);
      assert.equal(pc+image.readInt32LE(offset(pc)-4),sites[k][0]);
    }
    const clickVt=i=>Number(image.readBigUInt64LE(offset(0x136df9c0)+8*i));
    assert.equal(clickVt(3)-base,sites[10][0]);
    assert.equal(clickVt(4)-base,sites[9][0]);
    assert.equal(clickVt(5)-base,sites[9][0]);
  }
  console.log("OK: verified "+path.basename(file)+" signatures and "+(kind==="media"?"voice interface":"profile and name call sites"));
}
const installUrl = "https://raw.githubusercontent.com/Aztilux/FocusVC/main/focusVC.js";
assert(fs.readFileSync("README.md","utf8").includes(installUrl));
assert(fs.readFileSync("RELEASING.md","utf8").includes(installUrl));
const fixtureHash = "a".repeat(40), botHash = "b".repeat(40);
const notes = renderReleaseNotes({version:"0.3.5",previousTag:"v0.3.4",warning:"Requires native code. Test build.",commits:[
  {sha:fixtureHash,author:"Developer",subject:"Fix [voice] indicator"},
  {sha:botHash,author:"github-actions[bot]",subject:"Update root installation script to v0.3.4"}
]});
assert(notes.includes(installUrl));
assert(notes.includes("/releases/download/v0.3.5/focusVC.js"));
assert(notes.includes("/compare/v0.3.4...v0.3.5"));
assert(notes.includes(`/commit/${fixtureHash}`) && notes.includes("Fix \\[voice\\] indicator"));
assert(!notes.includes(botHash));
assert(notes.includes("Import only the JS") && notes.includes("vibe-coded"));
assert.throws(()=>renderReleaseNotes({version:"0.3.4",previousTag:"v0.3.4",warning:"",commits:[]}));
const rejection = message => ({load: async()=>{ throw Error(message); }, call(){ assert.fail("No library loaded"); }});
Promise.all([
  simulate(),
  simulateProblem({sticky:true}),
  simulateProblem({native:rejection("the user hasn't allowed this library yet"),sticky:true}),
  simulateProblem({native:rejection("waiting for the user to allow native code"),sticky:true}),
  simulateProblem({native:rejection("download failed"),sticky:false}),
  simulateProblem({sticky:true,legacy:true})
]).then(()=>{
  console.log("OK: persistent native permission warning, error fallback and versioned install");
  const file=args[0] || path.join(process.env.USERPROFILE||".","AppData/Local/DiscordPhoenix/app/Discord.exe");
  if(fs.existsSync(file)) {
    checkImage(file,"desktop",1928212024,535044096);
    checkImage(path.join(path.dirname(file),"discord_media_core.dll"),"media",3930042318,87318528);
  } else if(args[0]) throw Error("Discord executable not found");
  else console.log("Skipped image check: no local Phoenix build");
}).catch(e=>{ console.error(e); process.exitCode=1; });
