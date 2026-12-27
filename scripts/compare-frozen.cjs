"use strict";
// Compare the archived, pre-change engine on an already evaluated set.
// Neither the benchmark nor the installed on-device engine may be modified.
const path=require("node:path"),fs=require("node:fs"),os=require("node:os");
const {execFileSync}=require("node:child_process"),assert=require("node:assert/strict");
const sha=data=>require("node:crypto").createHash("sha256").update(data).digest("hex");
const root=path.resolve(__dirname,"..");
const read=f=>fs.readFileSync(path.join(root,f));
const json=f=>JSON.parse(read(f).toString("utf8").replace(/^\uFEFF/,""));
const test=process.argv[2];
assert(["context","paired","identity"].includes(test));
const folder="tests/blind/"+test+"/",archive="archive/understanding-assessment/";
const before=json("reports/blind-understanding-freeze.json"),after=json("reports/blind-"+test+"-freeze.json");
const score=json(folder+".sealed/scored.json");
assert.equal(score.predictionsSHA256,after.predictions);
assert.equal(sha(read(folder+"predictions.json")),after.predictions);
assert.equal(sha(read(folder+"input.json")),after.input);
assert.equal(sha(read(folder+"seal.json")),after.seal);
const target="reports/"+test+"-comparison.json";
assert(!fs.existsSync(path.join(root,target)),"对照结果已保存");
const work=fs.mkdtempSync(path.join(os.tmpdir(),"zhiye-frozen-"));
const place=(name,data,hash)=>{
 assert.equal(sha(data),hash,name);
 const file=path.resolve(work,name);
 assert(file.startsWith(work+path.sep));
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,data,{flag:"wx"});
};
function run(...args){
 return execFileSync(process.execPath,args,{cwd:work,encoding:"utf8",timeout:480000,windowsHide:true,
   env:{...process.env,NODE_PATH:path.join(root,"node_modules")}});
}
try{
 fs.mkdirSync(path.join(work,"reports"));
 for(const [file,digest] of Object.entries(before.engine)){
  const local=fs.existsSync(path.join(root,archive+file));
  assert(local||file.startsWith("models/"));
  place(file,read(local?archive+file:file),digest);
 }
 place(folder+"seal.json",read(folder+"seal.json"),after.seal);
 place(folder+"input.json",read(folder+"input.json"),after.input);
 run("scripts/assess-semantic.cjs",after.seal,after.input,test);
 for(const file of [".sealed/truth.json",".sealed/score.cjs",".sealed/protocol.md"])
   place(folder+file,read(folder+file),json(folder+"seal.json")[file]);
 const stats=JSON.parse(run(folder+".sealed/score.cjs"));
 const reference=JSON.parse(fs.readFileSync(path.join(work,folder+".sealed/scored.json"),"utf8"));
 const classify=edges=>new Set(edges.filter(e=>e.hit).map(e=>e.id));
 const old=classify(reference.edges),now=classify(score.edges);
 const summarize=(s,edges)=>({hits:s.all.hits,expected:s.all.expected,outputs:s.all.predicted,
   inTop3:s.all.inTop3,unmatched:s.noMatch,byClass:s.byClass,incidental:edges.filter(e=>e.ls.dirty||e.rs.dirty).length});
 const report={test,seal:after.seal,input:after.input,baseline:"understanding",engineSources:Object.keys(before.engine).length,
   referenceSHA256:reference.predictionsSHA256,productionSHA256:after.predictions,
   original:summarize(stats,reference.edges),current:summarize(score.stats,score.edges),
   gained:[...now].filter(k=>!old.has(k)).length,lost:[...old].filter(k=>!now.has(k)).length};
 assert.equal(now.size,score.stats.all.hits);assert.equal(old.size,stats.all.hits);
 fs.writeFileSync(path.join(root,target),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 console.log(stats.all,score.stats.all,report.gained,report.lost);
}finally{
 fs.rmSync(work,{recursive:true,force:true,maxRetries:3});
}
