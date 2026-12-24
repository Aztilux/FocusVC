// Run via build.ps1/package.ps1 or node test.js [path to Discord.exe].
// Fast, artifact-independent tests: node --test tests/plugin.test.js tests/release.test.js
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {verifyRelease, verifyNativeSource} = require("./verify-release.js");

require("./tests/plugin.test.js");
require("./tests/release.test.js");

const args = process.argv.slice(2);
const dist = args[0] === "--release-dir" ? path.resolve(args.splice(0, 2)[1]) : path.join(__dirname, "build", "release");

test("generated release matches the repository JS and pinned DLL byte for byte", () => {
  const {script} = verifyRelease(dist);
  assert(fs.readFileSync(path.join(__dirname,"focusVC.js")).equals(fs.readFileSync(path.join(dist,"focusVC.js"))), "Release JS must exactly match root JS");
  assert(fs.readFileSync(path.join(__dirname,"native/focusVC.dll")).equals(fs.readFileSync(path.join(dist,"focusVC.dll"))), "Release DLL must exactly match repository DLL");
  verifyNativeSource();
  // Keep the existing policy guard separate from the behavioral tests.
  assert(!/showFloatingPanel|addMenuAction|addAccountButton|phoenix\.fetch|https?:\/\/127\.|require\(|oauth2|discord-ipc|SET_USER_VOICE_SETTINGS/i.test(script));
});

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
    const specs=fs.readFileSync(path.join(__dirname,"native/voice.c"),"utf8").split("Site "+name+"[] = {")[1].split("};")[0];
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

const file = args[0] || path.join(process.env.USERPROFILE || ".", "AppData/Local/DiscordPhoenix/app/Discord.exe");
test("optional Phoenix executable and media DLL signatures", {skip: !args[0] && !fs.existsSync(file) ? "No local Phoenix build" : false}, () => {
  assert(fs.existsSync(file), "Discord executable not found");
  checkImage(file, "desktop", 1928212024, 535044096);
  checkImage(path.join(path.dirname(file), "discord_media_core.dll"), "media", 3930042318, 87318528);
});
