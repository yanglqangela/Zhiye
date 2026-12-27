"use strict";
// Local inference only. Both neighbors and their common reference have
// already passed the privacy ledger. All coordinates refer to original text.
const D=require("./discovery.cjs"),E=require("./event-window.cjs"),net=require("./encoder.cjs");
const logit=x=>Math.max(-4,Math.min(4,Math.log((x+.0001)/(1.0001-x))));
const adjacent=(n,a,b)=>a&&b&&a.block===b.block&&a.end<=b.start&&b.end-a.start<=220&&
 /^\s*$/.test(n.text.slice(a.end,b.start))&&!E.independent(a.text,b.text)&&
 D.safe(n.text.slice(a.start,b.end));
function features(a,b,ref,join,first,second){
 const cos=net.cosine(a.vec,b.vec),x=net.cosine(a.vec,ref.vec),y=net.cosine(b.vec,ref.vec);
 const shorter=Math.min(a.text.length,b.text.length);
 return [logit(join)/3,logit(Math.max(first,second))/3,(cos-.45)*8,
  (Math.min(x,y)-.5)*8,(Math.max(x,y)-.7)*8,
  Math.log(shorter/10),Math.log((a.text.length+b.text.length)/30),
  Number(D.overlap(a.text,b.text).length>0),Number(D.overlap(a.text,ref.text).length>0&&D.overlap(b.text,ref.text).length>0)];
}
async function describe(requests,valid=()=>true){
 if(!requests.length)return [];
 const ids=new Map(),edges=new Map();
 for(const {a,b} of requests){
  for(const s of [a.text,b.text])if(!ids.has(s))ids.set(s,ids.size);
  const key=ids.get(a.text)+":"+ids.get(b.text);
  if(!edges.has(key))edges.set(key,{index:edges.size,pair:[a.text,b.text]});
 }
 const rows=[...edges.values()].map(e=>e.pair);
 if(!valid())throw Error("权限已变化");
 const join=await net.continuity(rows);
 const roles=await net.roles([...ids.keys()].map(s=>["后续实际进展",s]));
 if(!valid())throw Error("权限已变化");
 return requests.map(({a,b,ref})=>{
  const i=ids.get(a.text),j=ids.get(b.text);
  return features(a,b,ref,join[edges.get(i+":"+j).index],roles[i][0],roles[j][0]);
 });
}
// scripts/train-passages.cjs produces these parameters, in feature order.
const weights=[0.8699214534961242,2.261245352098673,-1.3949886051964429,-0.32386557750331846,2.0693589703649224,-0.15644019562206546,0.8210313596651347,0.5704371534553093,0.03711971737524302,1.2673185685423376];
const predict=x=>1/(1+Math.exp(-x.reduce((s,v,i)=>s+v*weights[i+1],weights[0])));
// A nearby sentence may be plausible on its own but beside the point
// for this particular reference. Ask the reference-conditioned head as
// well. The separator never becomes part of the original evidence.
async function assess(requests,valid=()=>true){
 const base=(await describe(requests,valid)).map(predict);
 const inputs=requests.map(({a,b,ref})=>["参照："+ref.text,a.text+"｜"+b.text]);
 if(!valid())throw Error("权限已变化");
 const context=await net.entail(inputs);
 if(!valid())throw Error("权限已变化");
 return base.map((p,i)=>{
  const q=context[i].continuation;
  // Do not allow a highly confident continuity prior to override an
  // explicit contradiction from the conditioned reading.
  const boundary=context[i].boundary;
  // A second local check keeps a high vote in one run from drowning
  // out an unrelated sentence in the other. Require corroboration
  // for appending a sentence without its own anchor.
  const {a,b,ref}=requests[i];
  const anchored=t=>D.overlap(t.text,ref.text).length||D.overlap(a.text,b.text).length;
  const supported=anchored(a)&&anchored(b);
  const doubtful=Math.min(...boundary)<.15||!supported&&p<.6&&q<.96;
  const score=doubtful?0:1/(1+Math.exp(-(.52*logit(p)+.66*logit(q))));
  return {prior:p,conditional:q,score};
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
module.exports={adjacent,describe,assess,extend};
