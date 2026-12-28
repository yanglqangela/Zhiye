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
test("原对比样本通过语义模型直接回归，包括方向、原句和反例",async()=>{
 const leak="青禾仓库屋顶漏水导致地面积水。",fix="青禾仓库屋顶漏水已修复，复测正常。";
 const borrow="松桥书屋借书一直使用纸质借阅卡。",stop="松桥书屋借书已改用电子借阅码，纸质借阅卡正式停用。";
 for(const [prior,after,expected] of [
  [leak,fix,"solves"],[leak,fix+"第二天又漏水了。","topic"],
  [borrow,stop,"replaces"],[stop,borrow,"topic"],
  [borrow,"松桥书屋借书已启用电子借阅码，纸质借阅卡仍可使用。","topic"],
  ["房门的锁芯卡住了，怎么也打不开。","入户门换好锁，钥匙一拧就开。","solves"]
 ]){
  const result=await compare(prior,after);
  assert.equal(result.relation,expected);
  assert(result.left&&after.includes(result.left));
  assert(result.right&&prior.includes(result.right));
 }
});
test("验收示例区分重试计划、复测结果和其他事件",async()=>{
 const old="订单 581 断网重试后打了两张小票";
 for(const [n,r] of [["准备试试给 581 固定重试流水号","topic"],["固定流水号后，断网重试订单 581，复测三次每次只出一张","solves"],["收银台改了字号","none"]]){
  assert.equal((await compare(old,n)).relation,r);
 }
});

test("正式界面没有手动对比工具或入口，保留保存时的自动关联",()=>{
 const folder=path.resolve(__dirname,"../public");
 assert.deepEqual(fs.readdirSync(folder).filter(f=>f.startsWith("relations.")),[]);
 for(const file of ["home.html","space.js","brain.js","capture.js","main.js","appearance.js"]){
  const text=fs.readFileSync(path.join(folder,file),"utf8");
  assert.doesNotMatch(text,/[/#]relations|试试自动关联|试一组文字|两篇记录，有什么关联/);
 }
 assert.match(fs.readFileSync(path.join(folder,"brain.js"),"utf8"),/开启本机自动关联/);
});

test("站内入口留在主窗口，切换页面前保护草稿",()=>{
 const file=name=>fs.readFileSync(path.resolve(__dirname,"..",name),"utf8");
 const workspace=file("public/space.js");
 assert.match(workspace,/pages = \["records", "works", "graph", "agent"\]/);
 assert.doesNotMatch(workspace,/href="\/(?:relations|u\/)[^>]*target="_blank"/);
 assert.doesNotMatch(file("public/helper.js"),/window\.open\(/);
 assert.match(workspace,/case "nav":[^:]+persist\("draft"\)[^:]+route\(id\)/);
 const host=file("packaging/windows/Xiansuo.cs");
 assert.equal(host.match(/new Window\(/g)?.length,1);
 assert.match(host,/core\.NewWindowRequested[^]+?e\.Handled=true;[^]+?core\.Navigate\(uri\)/);
});

function studioContext(pathname="/studio"){
 const ctx=vm.createContext({
  FolioAppearance:{choices:{}},location:{pathname,hash:"#records"},
  document:{addEventListener(){},createElement(){return {}}},
  window:{addEventListener(){},scrollTo(){}},clearTimeout,crypto:require("node:crypto"),
  box:{close(){}},access:{locked:false},$:()=>null,all:()=>[],
  db:{id:"own",notes:{m:[],q:[],folders:[]},works:[],graph:{nodes:[],edges:[]},drafts:[],targets:{}}
 });
 for(const file of ["icons.js","space.js","capture.js"])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../public",file),"utf8"),ctx,{filename:file});
 ctx.run=code=>vm.runInContext(code,ctx);
 ctx.run("draw=()=>{}");
 return ctx;
}

test("回看按本机创建日跨年、去重，跳过未来日期，能找回七天前的上一次记录",()=>{
 const ui=studioContext(),now=new Date(2026,0,2,0,1);
 const notes=[new Date(2025,11,31,23,59),new Date(2026,0,2,0,0),now,new Date(2026,0,3)].map(d=>({timestamp:d.getTime()}));
 const review=ui.weeklyReview([...notes,{updated:+now}],now);
 assert.equal(review.active,2);
 assert.equal(review.previous,"2025-12-31");
 assert.equal(review.days.at(-1).count,2);
 assert.equal(review.days[0].key,"2025-12-27");
 assert.equal(ui.weeklyReview([{timestamp:+new Date(2024,1,29)}],now).previous,"2024-02-29");
 assert.equal(ui.weekMarkup(now),"");
});

test("记录分批展示，全量查找标题、标签与长文尾部，跳过内部字段",()=>{
 const ui=studioContext(),rows=Array.from({length:1000},(_,id)=>({id,tags:["学习"],title:"PAGE "+id,text:"日记",requestId:"not-indexed"}));
 rows.at(-1).text="长文".repeat(13000)+"远处的钟声";
 const q=rows.filter(n=>ui.matchesNote(n,"钟声"));
 assert.equal(q.length,1);
 assert(ui.matchesNote(q[0],"page 999"));assert(ui.matchesNote(q[0],"学习"));
 assert(!ui.matchesNote(q[0],"not-indexed"));
 const excerpt=ui.notePreview(q[0],"钟声");
 assert(excerpt.includes("钟声")&&excerpt.length<250);
 let rendered=0,more;
 const host={children:[],insertAdjacentHTML(){},append(b){more=b;b.remove=()=>{more=null}}};
 ui.showBatch(host,rows,()=>{rendered++;return "x"},"");
 assert.equal(rendered,20);
 while(more)more.onclick();
 assert.equal(rendered,1000);
});

test("引用新写先存当前草稿，只建立手动引用并继承排除，失效版本或原稿冲突不切换",async()=>{
 const ui=studioContext(),ref=JSON.stringify(["n42","v1"]);
 ui.db.notes.m.push({id:"42",text:"原文不复制",tags:["保密"]});
 ui.db.targets.n42="v1";ui.db.analysisExcluded=["42"];
 ui.run('loadDocument();recordText="未提交的想法";persist=async()=>false');
 await ui.changeFile("followNote",ref);
 assert.equal(ui.run("recordText"),"未提交的想法");
 ui.run('persist=async kind=>{savedKind=kind;return true}');
 await assert.rejects(ui.changeFile("followNote",JSON.stringify(["n42","old"])),/已变化/);
 ui.db.drafts.push({note:"42"});
 await assert.rejects(ui.changeFile("followNote",ref),/修改草稿/);
 assert.equal(ui.run("recordText"),"未提交的想法");
 ui.db.drafts=[];
 await ui.changeFile("followNote",ref);
 assert.equal(ui.savedKind,"draft");
 assert.equal(ui.run("recordText+tagText+writing.title+writing.source"),"");
 assert.equal(ui.run("writing.note"),null);
 assert.equal(ui.run("writing.noAnalysis"),true);
 assert.equal(ui.run("chosen.join()"),"n42");
 assert.equal(ui.run('writing.proof.n42'),"v1");
 assert.equal(ui.db.notes.m[0].text,"原文不复制");
});

test("示例不允许引用新写，空库助手不推荐不存在的内容",async()=>{
 const ui=studioContext("/explore");
 await ui.changeFile("followNote","invalid");
 assert.equal(ui.run("writing"),null);
 const live=studioContext(),now=new Date(2026,0,5);
 assert.equal(live.assistantStarters(now).length,0);
 live.db.notes.m.push({timestamp:+now});
 assert.deepEqual([...live.assistantStarters(now)],["本月我记录了什么？"]);
 live.db.notes.m.push({timestamp:+new Date(2025,11,31)});
 assert.equal(live.assistantStarters(now).length,2);
});

test("七天汇总只计窗口内新建的正式记录，保留更早日期的回看入口",()=>{
 const ui=studioContext(),now=new Date(2026,11,28,12);
 ui.db.notes.m=[28,28,25,20].map(day=>({timestamp:+new Date(2026,11,day),updated:+now}));
 ui.db.drafts.push({timestamp:+now});
 assert.match(ui.weekMarkup(now),/记录了 2 天 · 共 3 条/);
 ui.db.notes.m=ui.db.notes.m.slice(-1);
 const html=ui.weekMarkup(now);
 assert.match(html,/记录了 0 天 · 共 0 条/);
 assert.match(html,/class="revisit" data-day="2026-12-20"/);
});

test("写作计数忽略空格与换行，扩展汉字计一次",()=>{
 assert.equal(studioContext().characterCount(" 一  二\n𠮷\t"),"3 字");
});
