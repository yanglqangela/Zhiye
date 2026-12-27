"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const path=require("node:path"),vm=require("node:vm");
const {compare}=require("../src/semantic.cjs");
test("默认素白，保留有效的手动选择，忽略无效主题",()=>{
 let pref=null;
 const ctx={window:{},document:{documentElement:{dataset:{}},addEventListener(){}},
  localStorage:{getItem:()=>pref,setItem:(key,x)=>{assert.equal(key,"folio.appearance");pref=x}}};
 const init=()=>{
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,"../public/appearance.js"),"utf8"),ctx);
  return ctx.document.documentElement.dataset.theme;
 };
 assert.equal(init(),"azure");
 ctx.window.FolioAppearance.set("graphite",true);
 assert.equal(init(),"graphite");
 pref="unknown";
 assert.equal(init(),"azure");
});
test("试用页脚本支持替换示例、交换、清空和忽略过期结果",async()=>{
 const source=f=>fs.readFileSync(path.resolve(__dirname,"../public",f),"utf8");
 const html=source("relations.html");
 const fields=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],{value:"",dataset:{},focus(){}}]));
 const buttons=Array.from({length:5},()=>({setAttribute(){}})),form={};
 let hold=false,release;
 const fetch=async (url,options)=>{
  assert.equal(url,"/compare");const {old,text}=JSON.parse(options.body);
  if(hold)await new Promise(ok=>release=ok);
  return {ok:true,json:async()=>compare(old,text)};
 };
 const document={getElementById:id=>fields[id],querySelector:()=>form,querySelectorAll:()=>buttons};
 vm.runInNewContext(source("relations.js"),{document,fetch});
 await buttons[0].onclick();
 assert.equal(fields.reading.dataset.kind,"solves");
 assert.equal(fields.direction.textContent,"新记录 → 旧记录");
 for(const [i,rel] of [[4,"solves"],[1,"topic"],[3,"topic"],[2,"replaces"]]){
  await buttons[i].onclick();assert.equal(fields.reading.dataset.kind,rel);
  assert.equal(fields.quotes.hidden,false);assert(fields.text.value.includes(fields.left.textContent));
 }
 const prior=fields.old.value;await fields.swap.onclick();
 assert.equal(fields.text.value,prior);assert.equal(fields.reading.dataset.kind,"topic");
 hold=true;const delayed=buttons[1].onclick();fields.clear.onclick();release();await delayed;
 assert.equal(fields.text.value+fields.old.value,"");
 assert.equal(fields.left.textContent+fields.right.textContent,"");
 assert.equal(fields.quotes.hidden,true);assert.equal(fields.label.textContent,"等待判断");
});
test("验收示例区分重试计划、复测结果和其他事件",async()=>{
 const old="订单 581 断网重试后打了两张小票";
 for(const [n,r] of [["准备试试给 581 固定重试流水号","topic"],["固定流水号后，断网重试订单 581，复测三次每次只出一张","solves"],["收银台改了字号","none"]]){
  assert.equal((await compare(old,n)).relation,r);
 }
});
