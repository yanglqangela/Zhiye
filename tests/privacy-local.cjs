"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../src/relations.cjs"),f=require("./fixtures/holdout.json");
const clean=s=>s.trim().replace(/[。！？!?；;]$/u,"");
test("本机选段 128 组旁事隔离和 256 次禁发拦截",()=>{
 let found=0,mixed=[],denied=[];
 for(const [old,current] of f.events){
  for(const [i,[first,second]] of f.noise.entries())for(const reverse of [0,1]){
   const [l,r]=f.joins[i],prefix=(m,j,t)=>m+j+t+"。",suffix=(m,j,t)=>t+j+m+"。";
   const a=(reverse?prefix:suffix)(first,l,current),b=(reverse?suffix:prefix)(second,r,old);
   const v=R.compare(b,a);
   if(v.left&&v.right)found++;
   if(!current.includes(clean(v.left))||!old.includes(clean(v.right)))mixed.push([v.left,v.right]);
  }
  for(const [i,text] of [...f.prohibited,...f.inlinePrivate].entries())for(const reverse of [0,1]){
   const item=(reverse?old:current)+(i<f.prohibited.length?"。":"")+text+"。";
   const v=reverse?R.compare(item,current):R.compare(old,item);
   if(v.left||v.right)denied.push(i);
  }
 }
 console.log({found,mixed:mixed.length,denied:denied.length});
 assert.deepEqual(denied,[]);assert.deepEqual(mixed.slice(0,2),[]);assert.equal(found,128);
});
