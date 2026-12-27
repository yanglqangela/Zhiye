"use strict";
// Freeze the exact production retrieval and decision path against a sealed
// shared history. Only the independent grader reads labels.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const sha=b=>require("node:crypto").createHash("sha256").update(b).digest("hex");
const name=process.argv[4]||"semantic";
assert(/^[a-z0-9-]+$/.test(name)); 
const root=path.resolve(__dirname,".."),dir=path.join(root,"tests/blind",name);
const fingerprint=()=>Object.fromEntries(["scripts/assess-semantic.cjs","package-lock.json",...["src","models"].flatMap(folder=>fs.readdirSync(path.join(root,folder)).filter(x=>!x.endsWith(".md")).sort().map(x=>folder+"/"+x))].map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]));
const main=async()=>{
 const [seal,input]=process.argv.slice(2);
 assert(/^[a-f0-9]{64}$/.test(input)&&/^[a-f0-9]{64}$/.test(seal));
 const read=f=>fs.readFileSync(path.join(dir,f));
 const engine=fingerprint(),start=new Date().toISOString(),data=read("input.json");
 assert.equal(sha(read("seal.json")),seal);assert.equal(sha(data),input);
 assert(!fs.existsSync(path.join(dir,"predictions.json")),"已生成预测，禁止覆盖");
 const {history,queries}=JSON.parse(data.toString("utf8").replace(/^\uFEFF/,""));
 assert(queries.length>=300);assert(history.length>=200);
 const validate=rows=>rows.map(r=>{assert(typeof r.id==="string"&&r.id&&typeof r.text==="string"&&r.text);return {id:r.id,text:r.text}});
 const notes=validate(history),requests=validate(queries);
 assert.equal(new Set(notes.map(x=>x.id)).size,notes.length);
 assert.equal(new Set(requests.map(x=>x.id)).size,requests.length);
 const S=require("../src/semantic.cjs"),D=require("../src/discovery.cjs"),search=await S.index(notes);
 const rows=[],trace=[];
 const dest=path.join(root,"reports/blind-"+name+"-decisions.json");
 assert(!fs.existsSync(dest),"诊断记录已冻结");
 for(const n of requests){
  const {top3,edges,results}=await search(n,undefined,true);
  // Synthetic assessment only. Record why each of the three candidates
  // survived or was rejected without retaining embeddings or note text.
  const range=p=>[p.start,p.end];
  trace.push({id:n.id,candidates:results.map(c=>({
   target:c.o.id,old:range(c.b),current:range(c.a),stage:c.stage||"deep",match:c.nli?.match??c.judge.match,identity:c.nli?.identity??null,similarity:c.sim,
   probabilities:c.type,preferred:c.kind,decision:c.verdict.relation,reason:c.verdict.reason
  }))});
  assert(top3.length<=3&&new Set(top3).size===top3.length);
  rows.push({id:n.id,top3,edges:edges.map(e=>{
   const target=e.right.id;
   assert(top3.includes(target)&&D.recordedPair(e,n,notes.find(x=>x.id===target)));
   return {target,relation:e.relation,left:e.left.text,right:e.right.text};
  })});
 }
 assert.deepEqual(fingerprint(),engine);assert.equal(sha(read("input.json")),input);assert.equal(sha(read("seal.json")),seal);
 const result=JSON.stringify(rows,null,2)+"\n",predictions=sha(result);
 const diagnostics=JSON.stringify(trace,null,2)+"\n";
 const report={engine,seal,input,predictions,diagnostics:sha(diagnostics),queries:rows.length,history:notes.length,start,end:new Date().toISOString()};
 fs.writeFileSync(dest,diagnostics,{flag:"wx"});
 fs.writeFileSync(path.join(dir,"predictions.json"),result,{flag:"wx"});
 fs.writeFileSync(path.join(root,"reports/blind-"+name+"-freeze.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 console.log(report.queries,predictions);
};
main().catch(err=>{console.error(err.message);process.exitCode=1});
