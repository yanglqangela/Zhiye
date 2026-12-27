"use strict";
// Local inference only. Both neighbors and their common reference have
// already passed the privacy ledger. All coordinates refer to original text.
const D=require("./discovery.cjs"),E=require("./event-window.cjs"),net=require("./encoder.cjs");
const state=require("./event-state.cjs");
const logit=x=>Math.max(-4,Math.min(4,Math.log((x+.0001)/(1.0001-x))));
const adjacent=(n,a,b)=>a&&b&&a.block===b.block&&a.end<=b.start&&b.end-a.start<=220&&
 /^\s*$/.test(n.text.slice(a.end,b.start))&&!E.independent(a.text,b.text)&&
 D.safe(n.text.slice(a.start,b.end));
// Use the two reference-conditioned boundary heads, not sentence
// adjacency alone. A neighboring sentence must agree with both readings.
async function assess(requests,valid=()=>true){
 if(!requests.length)return [];
 if(!valid())throw Error("权限已变化");
 const inputs=requests.map(({a,b,ref})=>["参照："+ref.text,a.text+"｜"+b.text]);
 const context=await net.entail(inputs);
 if(!valid())throw Error("权限已变化");
 return requests.map(({a,b,ref},i)=>{
  const {continuation:q,boundary}=context[i];
  const similarity=net.cosine(a.vec,b.vec);
  const first=net.cosine(a.vec,ref.vec),second=net.cosine(b.vec,ref.vec);
  const common=Math.min(first,second),strongest=Math.max(first,second);
  const supported=D.overlap(a.text,b.text).length||
   (D.overlap(a.text,ref.text).length&&D.overlap(b.text,ref.text).length);
  // Without shared anchors, keep a margin against incidental neighbors.
  const support=.82*logit(q)+1.35*(common-.5)+.65*(similarity-.5);
  const weak=Math.min(...boundary);
  let score=weak<.15?0:1/(1+Math.exp(-(support-(supported?0:.9))));
  // A result and the action that led to it need not share a literal
  // subject. Use both boundary readings and the *weaker* reference match.
  // A confident continuation can supply a missing handover or observation.
  if(weak>=.45&&q>=.78&&common>=.4&&similarity>=.36&&strongest-common<.30)
    score=Math.max(score,q);
  if(weak>=.25&&q>=.55&&common>=.52&&similarity>=.44&&
    (state.transition(a.text+b.text,ref.text)||common>=.60))
    score=Math.max(score,.76);
  return {conditional:q,score};
 });
}
async function extend(pool,n,byNote,cache,valid){
 const requests=[],sources=[];
 for(const c of pool){
  for(const key of ["a","b"]){
   const doc=key==="a"?n:c.o,parts=byNote.get(doc.id),p=c[key];
   const i=parts.indexOf(p),ref=c[key==="a"?"b":"a"];
   const links=new Map();
   if(i<0)continue;
   // Only ever walk out from the retrieved anchor. A missing or blocked
   // neighbor cannot be jumped over, even when a later statement matches.
   for(const dir of [-1,1]){
    for(let k=i;Math.abs(k-i)<2;k+=dir){
     const j=Math.min(k,k+dir),a=parts[j],b=parts[j+1];
     if(!adjacent(doc,a,b))break;
     links.set(j,requests.length);
     requests.push({a,b,ref});
    }
   }
   if(links.size)sources.push({c,key,doc,parts,i,links});
  }
 }
 if(!requests.length)return;
 const votes=await assess(requests,valid);
 const added=[];
 for(const {c,key,doc,parts,i,links} of sources){
  let start=i,end=i;
  const step=j=>votes[links.get(j)]?.score||0;
  while(end-start<2){
   const before=step(start-1),after=step(end);
   if(Math.max(before,after)<.75)break;
   const lo=before>after?start-1:start,hi=before>after?end:end+1;
   const text=doc.text.slice(parts[lo].start,parts[hi].end);
   if(text.length>220||!D.safe(text)||E.personal(text))break;
   start=lo;end=hi;
  }
  if(start===end)continue;
  const from=parts[start].start,to=parts[end].end;
  const window={...parts[start],start:from,end:to,text:doc.text.slice(from,to),
    joint:true,salience:1,vec:undefined};
  c[key]=window;added.push(window);
 }
 await net.embed(added,cache,valid);
 for(const c of pool)if(c.a.joint||c.b.joint){
  const sim=net.cosine(c.a.vec,c.b.vec);
  c.mix+=sim-c.sim;c.sim=sim;
 }
}
module.exports={adjacent,assess,extend};
