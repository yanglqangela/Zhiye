"use strict";
// Single-use inference. No label reader. The evaluator holds the key.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const sha=bytes=>require("node:crypto").createHash("sha256").update(bytes).digest("hex");
const root=path.resolve(__dirname,".."),spot=f=>path.join(root,"tests","blind","next",f);
const read=f=>fs.readFileSync(f);
const origin="http://127.0.0.1:4493";
const hashes=()=>Object.fromEntries(["scripts/blind.cjs","public/relations.js",...fs.readdirSync(path.join(root,"src")).sort().map(f=>"src/"+f)].map(f=>[f,sha(read(path.join(root,f)))]));
async function run(){
 const engine=hashes(),start=new Date().toISOString();
 const entries=read(spot("input.json"));
 const input=sha(entries);
 assert.equal(input,"6d8b8bdfc47ace07ba48c518e6fcb883c7147278b1da4bbd7c62e99ee7eadb3f");
 const results=[],ids=new Set();
 const cases=JSON.parse(entries.toString("utf8").replace(/^\uFEFF/,""));
 assert.equal(cases.length,60);
 for(const {id,old,text} of cases){
  assert(!ids.has(id));ids.add(id);
  const res=await fetch(origin+"/compare",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({old,text})});
  assert.equal(res.status,200);
  const {relation,left,right}=await res.json();
  assert(["solves","replaces","topic","none"].includes(relation));
  assert(text.includes(left)&&old.includes(right));
  results.push({id,relation,left,right});
 }
 assert.deepEqual(engine,hashes());
 const json=JSON.stringify(results,null,2)+"\n";
 const record={engine,input,truth:"530fe17b41442f9916ef05bf1c98a9ac69a6062faddb0a80f1ef4a6cf233d0c1",manifest:"f4399565ad6a19c8dc37b7f6c972fcfbf2b291a29e58a600c2b9f5cd6f8e2a01",predictions:sha(json),origin,start,end:new Date().toISOString(),size:results.length};
 fs.writeFileSync(spot("predictions.json"),json,{flag:"wx"});
 fs.writeFileSync(path.join(root,"reports","blind-next-freeze.json"),JSON.stringify(record,null,2)+"\n",{flag:"wx"});
 console.log(results.length,record.predictions);
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
