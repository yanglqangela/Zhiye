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
 const host=file("packaging/windows/Zhiye.cs");
 assert.equal(host.match(/new Window\(/g)?.length,1);
 assert.match(host,/core\.NewWindowRequested[^]+?e\.Handled=true;[^]+?core\.Navigate\(uri\)/);
});
