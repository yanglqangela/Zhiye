"use strict";
const D=require("../src/discovery.cjs"),R=require("../src/relations.cjs");
const label={solves:"解决",replaces:"取代",topic:"同一议题",none:"无"};
const rows=[];
for(const [data,truth] of [["中文盲测输入","中文盲测评判依据"],["异文泛化输入","异文泛化评判"]]){
 const {existing,incoming}=require("../tests/fixtures/synthetic/"+data+".json"),idx=D.index(existing),cases=require("../tests/fixtures/synthetic/"+truth+".json").cases;
 for(const [i,n] of incoming.entries()){
  const jobs=R.plan(idx,n,existing),expected=cases[i].expected;
  for(const id of new Set([...expected.map(e=>e.target),...jobs.map(j=>j.right.id)])){
   const gold=expected.find(e=>e.target===id)?.relation||"无";
   const job=jobs.find(j=>j.right.id===id),old=existing.find(e=>e.id===id);
   const v=job?R.verdict(job,n,old):null;
   rows.push({id:n.id,target:id,gold,pred:label[v?.relation||"none"],reason:v?.reason||"未送判",left:v?.left,right:v?.right});
  }
 }
}
const metrics={};
for(const k of ["解决","取代","同一议题"]){
 const expected=rows.filter(x=>x.gold===k),pred=rows.filter(x=>x.pred===k),tp=pred.filter(x=>x.gold===k).length;
 metrics[k]={expected:expected.length,judged:expected.filter(x=>x.left).length,predicted:pred.length,correct:tp,precision:tp/pred.length,recall:tp/expected.length};
}
console.log(JSON.stringify({metrics,rows},null,2));
