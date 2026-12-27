"use strict";
const fs=require("node:fs"),path=require("node:path"),root=path.resolve(__dirname,"..");
const baseline=process.argv.includes("--baseline");
const dir=baseline?"tests/fixtures/prior":"src";
const file=path.join(root,dir,"discovery.cjs");
const mod={exports:{}};
const src=fs.readFileSync(file,"utf8");
new Function("require","module",src+"\nmodule.exports.debug={eligible,overlap,corroborates,copiedEvidence,conflict,ledger,E,assess,enclose,scanLocal};")(require("node:module").createRequire(file),mod);
const D=mod.exports,H=D.debug;
const results=[];
for(const [input,label] of [["中文盲测输入","中文盲测评判依据"],["异文泛化输入","异文泛化评判"]]){
 const read=f=>JSON.parse(fs.readFileSync(path.join(root,"tests/fixtures/synthetic",f+".json"),"utf8"));
 const {existing,incoming}=read(input),idx=D.index(existing);
 const rows=incoming.map(n=>D.plan(idx,n));
 const cases=read(label).cases;
 for(const [i,c] of cases.entries())for(const {target,relation} of c.expected){
  const r=rows[i],n=incoming[i],o=existing.find(e=>e.id===target);
  const j=r.requests.find(q=>q.right.id===target);
  if(j)continue;
  const examined=r.considered.find(z=>z.id===target);
  const describe=(x,y)=>D.scan(x,y.text).pieces.map(q=>q.text);
  const l=describe(n,o),h=describe(o,n);
  const pairings=[];
  for(const a of l)for(const b of h){
    const words=H.overlap(a,b);
    const reason=H.conflict(a,b)?"conflict":H.E.nameOnly(a,b,words)?"nameOnly":H.copiedEvidence(a,b)?"copy":!H.eligible(a,b,words,false)?"weak":"mutual";
    pairings.push({a,b,words,reason});
  }
  const record={id:n.id,target,relation,rank:r.ranking.findIndex(p=>p.id===target)+1,examined,left:n.text,right:o.text,l,h,pairings,requestIds:r.requests.map(j=>j.right.id)};
  results.push(record);
 }
}
console.log(JSON.stringify(results,null,2));
