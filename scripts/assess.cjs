"use strict";
// Run against the live loopback trial without consulting the sealed labels.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const sha=b=>require("node:crypto").createHash("sha256").update(b).digest("hex");
const [name,manifest,size]=process.argv.slice(2);
assert(/^[a-z0-9-]+$/.test(name)&&/^[a-f0-9]{64}$/.test(manifest)&&Number.isInteger(+size)&&+size>0);
const root=path.resolve(__dirname,".."),dir=path.join(root,"tests","blind",name);
const read=f=>fs.readFileSync(path.join(dir,f)),origin="http://127.0.0.1:4493";
const hashFiles=()=>Object.fromEntries(["scripts/assess.cjs","public/relations.js",...fs.readdirSync(path.join(root,"src")).sort().map(f=>"src/"+f)].map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]));
async function main(){
 const engine=hashFiles(),start=new Date().toISOString();
 const listing=read("seal.json");assert.equal(sha(listing),manifest);
 const sealed=JSON.parse(listing),bytes=read("input.json"),input=sha(bytes);
 assert.equal(sealed["input.json"],input);
 const cases=JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""));
 assert.equal(cases.length,+size);const results=[],ids=new Set();
 for(const {id,text,old} of cases){
  assert(!ids.has(id));ids.add(id);
  const res=await fetch(origin+"/compare",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({old,text})});
  assert.equal(res.status,200);
  const {relation,left,right}=await res.json();
  assert(["solves","replaces","topic","none"].includes(relation));
  assert(text.includes(left)&&old.includes(right)&&!!left===!!right);
  results.push({id,relation,left,right});
 }
 assert.deepEqual(engine,hashFiles());
 const json=JSON.stringify(results,null,2)+"\n";
 const report={engine,input,truth:sealed[".sealed/truth.json"],manifest,predictions:sha(json),origin,start,end:new Date().toISOString(),size:results.length};
 fs.writeFileSync(path.join(dir,"predictions.json"),json,{flag:"wx"});
 fs.writeFileSync(path.join(root,"reports","blind-"+name+"-freeze.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 console.log(report.size,report.predictions);
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
