// Run via build.ps1 or node test.js [path to Discord.exe].
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const path = require("node:path");
const dist = path.join(__dirname, "build", "release");
const js = fs.readFileSync(path.join(dist, "focusVC.js"), "utf8");
const version = js.match(/^\/\/ @version (.+)$/m)[1];
const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(dist,"focusVC.dll"))).digest("hex");
assert(js.includes(hash));
assert(!/showFloatingPanel|addMenuAction|addAccountButton|phoenix\.fetch|https?:\/\/127\.|require\(|oauth2|discord-ipc|SET_USER_VOICE_SETTINGS/i.test(js));

async function simulate(script = js, expectedVersion = version, expectedHash = hash) {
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
        assert.equal(url,"https://github.com/Aztilux/FocusVC/releases/download/v"+expectedVersion+"/focusVC.dll");
        assert.equal(digest,expectedHash);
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
    sleep() { return new Promise(resolve=>{ resume=resolve; }); },
    onAccountSwitch(fn) { reset=fn; },
    onUnload(fn) { unload=fn; }
  };
  vm.runInNewContext(script,{phoenix});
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
  assert.deepEqual(updates,[a,a,a,a,b]);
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
const direct = fs.readFileSync(path.join(__dirname,"publish","focusVC.js"),"utf8");
const directVersion = direct.match(/^\/\/ @version (\d+\.\d+\.\d+)$/m)[1];
const directHash = direct.match(/const sha256 = "([a-f0-9]{64})";/)[1];
assert.match(direct, /^\/\/ @permissions native$/m);
assert(!direct.includes("__DLL_HASH__") && !direct.includes("__VERSION__"));
assert(fs.readFileSync("README.md","utf8").includes("https://raw.githubusercontent.com/Aztilux/FocusVC/main/publish/focusVC.js"));
Promise.all([simulate(),simulate(direct,directVersion,directHash)]).then(()=>{
  console.log("OK: build and direct install request their matching native library");
  const file=process.argv[2] || path.join(process.env.USERPROFILE||".","AppData/Local/DiscordPhoenix/app/Discord.exe");
  if(fs.existsSync(file)) {
    checkImage(file,"desktop",1928212024,535044096);
    checkImage(path.join(path.dirname(file),"discord_media_core.dll"),"media",3930042318,87318528);
  } else if(process.argv[2]) throw Error("Discord executable not found");
  else console.log("Skipped image check: no local Phoenix build");
}).catch(e=>{ console.error(e); process.exitCode=1; });
const [entry] = JSON.parse(fs.readFileSync(path.join(dist,"external.json"),"utf8"));
assert.equal(entry.name, "focusVC");
assert.equal(entry.url, "https://github.com/Aztilux/FocusVC/releases/download/v"+version+"/focusVC.js");
assert.equal(entry.sha256, crypto.createHash("sha256").update(js).digest("hex"));
for (const key of ["version","description","platform"]) {
  assert.equal(entry[key], js.split("// @" + key + " ")[1].split("\n")[0].trim());
}
