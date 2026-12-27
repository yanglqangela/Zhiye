"use strict";
// No credentials, transport, browser, database or golden decisions in the detector.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const root=path.resolve(__dirname,"..");
const engines={B10:require("./support/baseline.cjs")(),B11:require("../src/discovery.cjs")};
const read=f=>fs.readFileSync(path.join(root,f),"utf8").replace(/^\uFEFF/,"");
const sourceHashes=Object.fromEntries(fs.readdirSync(path.join(__dirname,"../src")).sort().map(f=>[f,sha(read("src/"+f))]));
const report={sourceHashes};
const sets=[
 ["开发对照","关联开发对照输入","关联开发对照核对"],
 ["图谱样例","图谱样例_输入","图谱样例_判定依据"],
 ["固定组","中文盲测输入","中文盲测评判依据"],
 ["异文组","异文泛化输入","异文泛化评判"]
];
const clean=s=>s.trim().replace(/[。！？!?；;]$/u,"");
function check(D,job,a,b){
 const {ref,left,right,messages}=job;
 assert.deepEqual(JSON.parse(messages[1].content),{ref,left:left.text,right:right.text});
 for(const [p,n,other] of [[left,a,right],[right,b,left]]){
  assert.equal(p.id,n.id);
  assert.equal(n.text.slice(p.start,p.start+p.text.length),p.text);
  assert(p.text.length&&p.text.length<=220&&p.start>=0);
  assert(D.verifySource(p,n,other));
 }
}
function generate(D,data){
 const old=new Map(data.existing.map(n=>[n.id,n]));
 return D.experiment(data).map((row,i)=>{
  assert(row.requests.length<=3);
  for(const j of row.requests)check(D,j,data.incoming[i],old.get(j.right.id));
  return {id:row.id,top3:row.top3,requests:row.requests.map(({ref,left,right})=>({ref,left,right}))};
 });
}
function score(rows,cases){
 const s={n:rows.length,targets:0,top3:0,requests:0,offTarget:0,matched:0,noRequest:0,
  exactEvidence:0,forbidden:0,byRelation:{}};
 for(const [i,c] of cases.entries()){
  const r=rows[i];assert.equal(c.id,r.id);
  s.targets+=c.expected.length;s.requests+=r.requests.length;
  if(!r.requests.length)s.noRequest++;
  for(const {left,right} of r.requests){
   if(!c.expected.some(x=>x.target===right.id))s.offTarget++;
   if(c.mustOmit?.some(t=>left.text.includes(t)||right.text.includes(t)))s.forbidden++;
  }
  for(const x of c.expected){
   const rel=s.byRelation[x.relation]??={target:0,matched:0};rel.target++;
   if(r.top3.includes(x.target))s.top3++;
   const j=r.requests.find(q=>q.right.id===x.target);
   if(!j)continue;
   rel.matched++;s.matched++;
   if(x.mustSeeIncoming&&x.mustSeeIncoming.every(t=>j.left.text.includes(t))&&x.mustSeeExisting.every(t=>j.right.text.includes(t)))s.exactEvidence++;
  }
 }
 assert.equal(s.requests,s.offTarget+s.matched);
 if(!cases.some(c=>c.mustOmit)){delete s.exactEvidence;delete s.forbidden}
 return s;
}
for(const [name,input,key] of (process.argv.includes("--dev")?sets.slice(0,1):sets)){
 const raw=read("tests/fixtures/synthetic/"+input+".json");
 const frozen={};
 // Finish and hash outputs from both engines before loading labels.
 for(const [id,D] of Object.entries(engines)){
  const rows=generate(D,JSON.parse(raw));
  frozen[id]={hash:sha(JSON.stringify(rows)),rows};
 }
 const labels=read("tests/fixtures/synthetic/"+key+".json");
 const cases=JSON.parse(labels).cases;
 const output=report[name]={input:sha(raw),labels:sha(labels)};
 for(const [id,{hash,rows}] of Object.entries(frozen)){
  assert.equal(rows.length,cases.length);
  const result=score(rows,cases);output[id]={hash,...result};
  if(id==="B11"&&name==="开发对照"){
   assert.equal(result.forbidden,0);
   assert(result.exactEvidence>=output.B10.exactEvidence);
  }
 }
 const pairs=rows=>new Map(rows.flatMap(r=>r.requests.map(j=>[r.id+"/"+j.right.id,j.ref])));
 const old=pairs(frozen.B10.rows),current=pairs(frozen.B11.rows);
 const expected=new Set(cases.flatMap(c=>c.expected.map(x=>c.id+"/"+x.target)));
 const diff=(a,b)=>[...expected].filter(k=>a.has(k)&&!b.has(k));
 output.diff={gained:diff(current,old),lost:diff(old,current),
  edited:[...expected].filter(k=>current.has(k)&&old.has(k)&&current.get(k)!==old.get(k))};
 assert.deepEqual(output.diff.lost,[],name+" lost target");
 assert(output.B11.top3>=output.B10.top3);
}
if(!process.argv.includes("--dev")){
 const fixture=read("tests/fixtures/holdout.json");
 const f=JSON.parse(fixture);
 report.holdout={sha256:sha(fixture)};
 for(const [id,D] of Object.entries(engines)){
  const s=report.holdout[id]={cases:0,sent:0,mixed:0,exact:0,questions:0,questionMixed:0,questionExact:0,denials:0,denialFailures:0};
  for(const [old,current,question] of f.events){
   for(const [i,[first,second]] of f.noise.entries())for(const invert of [0,1]){
    const [l,r]=f.joins[i],prefix=(m,j,t)=>m+j+t+"。",suffix=(m,j,t)=>t+j+m+"。";
    const a={id:"i",text:(invert?prefix:suffix)(first,l,current)};
    const b={id:"h",text:(invert?suffix:prefix)(second,r,old)};
    const [row]=generate(D,{existing:[b],incoming:[a]});
    const j=row.requests[0];s.cases++;
    // Any bytes outside the expected event count as extra text.
    const extra=(text,want)=>!want.includes(clean(text));
    if(j){
     s.sent++;
     if(extra(j.left.text,current)||extra(j.right.text,old))s.mixed++;
     if(clean(j.left.text)===current&&clean(j.right.text)===old)s.exact++;
    }
    for(const [n,want] of [[a,current],[b,old]]){
     const {pieces}=D.questionPieces(n,question);
     if(pieces.length)s.questions++;
     if(pieces.some(p=>extra(p.text,want)))s.questionMixed++;
     if(pieces.length===1&&clean(pieces[0].text)===want)s.questionExact++;
    }
   }
   for(const [i,text] of [...f.prohibited,...f.inlinePrivate].entries()){
    for(const reverse of [0,1]){
     const n={id:"p",text:(reverse?old:current)+(i<f.prohibited.length?"。":"")+text+"。"};
     const other={id:"q",text:reverse?current:old};
     const [row]=generate(D,{existing:[reverse?n:other],incoming:[reverse?other:n]});
     const parts=D.questionPieces(n,question).pieces;
     s.denials++;
     if(row.requests.length||parts.length)s.denialFailures++;
    }
   }
  }
 }
}
console.log(JSON.stringify(report,null,2));
if(report.holdout){
 const {B10,B11}=report.holdout;
 assert.equal(B11.mixed+B11.questionMixed+B11.denialFailures,0,"excess content or a denied request");
 assert(B11.sent>=B10.sent&&B11.exact>=B10.exact&&B11.exact>0,"do not pass privacy by suppressing every job");
}
