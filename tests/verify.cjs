"use strict";
// Read-only replay. Update baselines manually after reviewing any discrepancy.
const {spawnSync}=require("node:child_process"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const sha=b=>require("node:crypto").createHash("sha256").update(b).digest("hex");
const base=path.resolve(__dirname,"../releases/B10");
const manifest=fs.readFileSync(path.join(base,"manifest/Atelier-SHA256.txt"));
assert.equal(sha(manifest),"8ceaac2354ef91389807207d49ab2dc583d67f88d6ef81ed06e9955db240dc74");
for(const entry of manifest.toString("utf8").trim().split(/\r?\n/)){
 const [,digest,rel]=entry.match(/^([a-f0-9]{64})  (.+)$/);
 assert.equal(sha(fs.readFileSync(path.join(base,rel))),digest,rel);
}
function run(args) {
 const p=spawnSync(process.execPath,args,{cwd:__dirname,encoding:"utf8",windowsHide:true,timeout:180000});
 if(p.error)throw p.error;
 if(p.status!==0){console.error(p.stdout,p.stderr);process.exit(p.status||1)}
 return p.stdout;
}
console.log("B10 · frozen application files verified");
console.log(run(["--test","guard.cjs","pairs.cjs","evidence.cjs","service.cjs","local.cjs","privacy-local.cjs","semantic.cjs","planets.cjs","trial-page.cjs"]).trim());
for(const name of ["regression","independent","final-check"]){
 const current=JSON.parse(run([name+".cjs"]));
 const frozen=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../reports",name+".json"),"utf8"));
 assert.deepEqual(current,frozen,name+" differs from the approved test snapshot");
 console.log(name+" · passed, reproduced "+sha(JSON.stringify(current)).slice(0,12));
}
