"use strict";
// Read-only audit of already scored predictions. Do not run inference, edit
// answers, rescore, or emit note text. The original denominators stay fixed.
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
const hash=b=>require("node:crypto").createHash("sha256").update(b).digest("hex");
const root=path.resolve(__dirname,"..");
function inspect(name,base){
 const dir=path.join(root,"tests","blind",name);
 const read=f=>fs.readFileSync(path.join(dir,f));
 const json=f=>JSON.parse(read(f).toString("utf8").replace(/^\uFEFF/,""));
 const freeze=require(path.join(root,"reports","blind-"+name+"-freeze.json"));
 const score=json(".sealed/scored.json");
 assert.equal(hash(read("seal.json")),freeze.seal);
 assert.equal(hash(read("predictions.json")),freeze.predictions);
 assert.equal(score.predictionsSHA256,freeze.predictions);
 for(const [f,h] of Object.entries(json("seal.json")))assert.equal(hash(read(f)),h);
 for(const [f,h] of Object.entries(freeze.engine)){
  const file=path.join(base,f);
  const actual=fs.existsSync(file)?file:path.join(root,f);
  assert.equal(hash(fs.readFileSync(actual)),h,f);
 }
 const {pieces}=require(path.join(base,"src/semantic.cjs"));
 const {history,queries}=json("input.json"),{answers,noise}=json(".sealed/truth.json");
 const notes=new Map([...history,...queries].map(n=>[n.id,n]));
 const predictions=new Map(json("predictions.json").map(p=>[p.id,p]));
 function availability(id){
  const note=notes.get(id);
  const main=noise[id].reduce((s,x)=>s.replace(x,""),note.text).trim();
  const parts=pieces(note).map(p=>p.text);
  if(parts.includes(main))return 2;
  return parts.some(s=>main.includes(s))?1:0;
 }
 const result={};
 for(const {id,target,relation} of answers){
  const {top3,edges}=predictions.get(id);
  const key=!target?(edges.length?"falsePositive":"noMatch"):
   edges.some(e=>e.target===target&&e.relation===relation)?"correct":
   !top3.includes(target)?"notRetrieved":!edges.length?"abstained":
   edges.some(e=>e.target===target)?"wrongRelation":"wrongTarget";
  const row=result[key]??={count:0};
  row.count++;
  if(!target)continue;
  const status=["missingMain","fragmentsOnly","wholeAvailable"][Math.min(availability(id),availability(target))];
  row[status]=(row[status]||0)+1;
  const labels=row.relations??={};
  labels[relation]=(labels[relation]||0)+1;
 }
 assert.equal(result.correct.count,score.stats.all.hits);
 return {freeze:freeze.predictions,metrics:score.stats.all,result};
}
console.log(JSON.stringify({
 description:"沿用两次封存结果。只检查去除标注旁事后的主文能否作为单个连续选段供模型选择。两端取较差情况，不能单独据此断定漏判原因。",
 holdout:inspect("holdout",path.join(root,"archive/holdout-assessment")),
 judgment:inspect("judgment",path.join(root,"archive/judgment-assessment"))
},null,2));
