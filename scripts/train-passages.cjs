"use strict";
// Fit a regularized boundary classifier only on previously released
// synthetic annotations. Run from the project root. Prints weights to stdout.
const N=require("../src/encoder.cjs"),S=require("../src/semantic.cjs"),P=require("../src/passages.cjs");
const D=require("../src/discovery.cjs");
const logit=x=>Math.max(-4,Math.min(4,Math.log((x+.0001)/(1.0001-x))));
const dot=(w,x)=>x.reduce((v,t,i)=>v+t*w[i],0);
const prob=z=>1/(1+Math.exp(-z));
function fit(data){
 const w=Array(data[0].x.length).fill(0);
 for(let t=0;t<1400;t++){
  const grad=w.map((v,i)=>i?v:0);
  for(const {x,y} of data){
   const error=prob(dot(w,x))-y;
   x.forEach((v,i)=>grad[i]+=error*v);
  }
  w.forEach((v,i)=>w[i]-=.15*grad[i]/data.length);
 }
 return w;
}
(async()=>{
 const requests=[];
 for(const f of ["semantic","holdout","judgment"]){
  const dir="../tests/blind/"+f+"/";
  const {history,queries}=require(dir+"input.json"),{answers,noise}=require(dir+".sealed/truth.json");
  const notes=new Map([...history,...queries].map(n=>[n.id,{n,p:S.pieces(n).filter(p=>!p.joint)}]));
  await N.embed([...notes.values()].flatMap(e=>e.p));
  for(const [i,row] of answers.entries()){
   if(!row.target)continue;
   const fresh=notes.get(row.id),old=notes.get(row.target);
   for(const [{n,p},peer] of [[fresh,old],[old,fresh]]){
    for(let j=1;j<p.length;j++){
     const a=p[j-1],b=p[j];
     if(!P.adjacent(n,a,b)||!peer.p.length)continue;
     const rank=c=>Math.max(N.cosine(a.vec,c.vec),N.cosine(b.vec,c.vec));
     const ref=peer.p.slice().sort((x,y)=>rank(y)-rank(x))[0];
     const y=Number(!noise[n.id].some(v=>[a,b].some(t=>v.includes(t.text)||t.text.includes(v))));
     requests.push({a,b,ref,y,hold:f==="judgment"&&i%4===0});
    }
   }
  }
 }
 const samples=[];
 for(let i=0;i<requests.length;i+=80){
  const part=requests.slice(i,i+80);
  // Fit the retained NLI boundary and retrieval features on past
  // synthetic cases only. This script never changes production weights.
  const votes=await P.assess(part);
  part.forEach(({a,b,ref,y,hold},j)=>{
   const anchor=D.overlap(a.text,b.text).length||
    (D.overlap(a.text,ref.text).length&&D.overlap(b.text,ref.text).length);
   const common=Math.min(N.cosine(a.vec,ref.vec),N.cosine(b.vec,ref.vec));
   samples.push({y,hold,x:[1,logit(votes[j].conditional),common-.5,N.cosine(a.vec,b.vec)-.5,Number(!anchor)]});
  });
 }
 const w=fit(samples.filter(r=>!r.hold));
 for(const hold of [false,true]){
  for(const t of [.5,.65,.75,.85,.90]){
   const m=[[0,0],[0,0]];
   for(const {x,y,hold:h} of samples)if(hold===h)m[y][Number(prob(dot(w,x))>=t)]++;
   console.error(hold?"validation":"training",t,m);
  }
 }
 console.log(JSON.stringify(w));
})().catch(e=>{console.error(e);process.exitCode=1});
