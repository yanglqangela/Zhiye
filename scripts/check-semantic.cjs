"use strict";
// Fixed development material only. No access to personal records or new exams.
const S=require("../src/semantic.cjs"),fs=require("node:fs");
async function check(name,history,rows){
 const search=await S.index(history);
 let hits=0,positive=0,correct=0,linked=0,wrong=0,empty=0,actual=0,success=0,found=0;
 let errors=[];
 for(const {n,expected} of rows){
  const out=await search(n,undefined,true);
  const targets=new Map(expected.map(e=>[e.id,e.kind]));
  positive+=expected.length;hits+=expected.filter(x=>out.top3.includes(x.id)).length;
  linked+=out.edges.length;
  if(!expected.length){empty++;if(out.edges.length)wrong++}
  actual+=expected.filter(x=>x.kind!=="topic").length;
  for(const edge of out.edges){
   const ok=targets.get(edge.right.id)===edge.relation;
   correct+=Number(ok);
   if(edge.relation!=="topic"){found++;success+=Number(ok)}
  }
  for(const c of out.results){
   const wanted=targets.get(c.o.id)||"none";
   if(c.verdict.relation===wanted)continue;
   errors.push([wanted,c.verdict.relation,c.kind,c.sim.toFixed(2),c.type.map(x=>x.toFixed(2)).join(","),c.words.length,c.a.text,c.b.text,c.verdict.reason]);
  }
 }
 console.log(name,{positive,hits,linked,correct,empty,wrong,actual,found,success});
 if(process.argv.includes("--details"))for(const e of errors)console.log(e.join(" "));
}
(async()=>{
 const x=require("../tests/blind/fresh/.sealed/truth.json");
 await check("第三轮转开发回放",x.map(t=>({id:"o"+t.id,text:t.old})),x.map(t=>({n:{id:t.id,text:t.text},expected:t.truth==="none"?[]:[{id:"o"+t.id,kind:t.truth}]})));
 if(process.argv.includes("--quick"))return;
 for(const [data,gold] of [["中文盲测输入","中文盲测评判依据"],["异文泛化输入","异文泛化评判"]]){
  const {existing,incoming}=require("../tests/fixtures/synthetic/"+data+".json"),{cases}=require("../tests/fixtures/synthetic/"+gold+".json");
  await check(data,existing,cases.map(c=>({n:incoming.find(n=>n.id===c.id),expected:c.expected.map(e=>({id:e.target,kind:({"解决":"solves","取代":"replaces","同一议题":"topic"})[e.relation]}))})));
 }
})().catch(e=>{console.error(e);process.exitCode=1});
