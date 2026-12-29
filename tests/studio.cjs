"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=name=>fs.readFileSync(path.resolve(__dirname,"../public",name),"utf8");

test("图谱按需加载并使用有纵深的实体连线，短边的投影不折返",async()=>{
  const {bowBetween}=await import("../public/miniature-view.js");
  const header=read("home.html"),graph=read("folio-graph.js");
  assert.doesNotMatch(header,/three\.core|scene\.js|miniature-view\.js|3d-force-graph/);
  assert.match(graph,/import\('\.\/scene.js'\)/);
  assert.doesNotMatch(graph,/暂停动效|播放动效|恢复动效/);
  assert.match(graph,/筛选/);assert.match(graph,/列表/);
  const s=Math.sin(.345),c=Math.cos(.345);
  const point=(x,y,d)=>({x:x*d/800,y:y*d/800*c+(800-d)*s,z:(800-d)*c-y*d/800*s});
  for(const mode of [0,1,2,3])for(const seed of [.01,.3,.56,.88]){
    const a=point(178,91,520),b=point(256,91,1099);
    const field=new Map([[a,{x:178,y:91,d:520,r:20}],[b,{x:256,y:91,d:1099,r:18}]]);
    const bow=bowBetween(a,b,seed,mode,field);
    assert.deepEqual(bowBetween(a,b,seed,mode,field),bow);
    assert.ok(Math.abs(bow.y*s+bow.z*c)>8,"missing depth");
    let last=-Infinity;
    for(let j=0;j<=20;j++){
      const t=j/20,p=k=>a[k]*(1-t)+b[k]*t+4*t*(1-t)*bow[k];
      const x=800*p("x")/(800-p("z")*c-p("y")*s);
      assert.ok(x>last);last=x;
    }
  }
});

test("三个资料范围只召回对应类型，进行中的回答不进入助手",async()=>{
 const ask=require("../src/assistant.cjs");
 const state={name:"作者",bio:"",works:[{id:"a",title:"展品",notes:[],description:"作品说明",category:"",stack:"",sections:[]}],
  notes:{m:[{id:"x",title:"原文",text:"内容",tags:[]}],q:[
   {id:"t",title:"完成",answer:"完成答复",links:[],done:true},
   {id:"s",title:"私密修订",answer:"修订内容",links:[],done:false}]}};
 const ids=["nx","wa","qt","qs"];
 for(const [i,q] of ["回顾全部记录","回顾全部作品","回顾全部已完成回答"].entries()){
  const result=await ask(state,{text:q,scope:{ids,category:i+1}},true);
  assert.deepEqual(result.sources.map(x=>x.id),[ids[i]]);
  assert.doesNotMatch(JSON.stringify(result),/私密修订|修订内容/);
 }
});

test("作品页只管理作品，个人资料与展示权限限于个人中心",()=>{
 const ctx=vm.createContext({FolioStudio:{icon:()=>"",command:()=>"",side:(_,body)=>body},
   db:{id:"demo",works:[{id:"1",title:"样例",category:"设计",live:false}]},page:"works",
   h:String,sandbox:false,window:{addEventListener(){}},img:()=>"",relatedNodes:()=>[],
   btn:(action,caption)=>'<button data-action="'+action+'">'+caption+'</button>'});
 vm.runInContext(read("account.js"),ctx);
 const module=vm.runInContext("FolioAccount",ctx),host={};
 module.mount(host,"works");
 const html=module.sidebar("works")+host.innerHTML;
 assert.doesNotMatch(html,/编辑个人资料|data-action="profile"|data-ui="settingsTab"/);
 assert.match(html,/全部作品/);
 assert.match(html,/私密草稿/);
});

test("生产版入口脚本均能解析，主题与文件树不依赖外部网络",()=>{
 const files=new Set();
 for(const page of ["home.html","notes.html"]){
  for(const match of read(page).matchAll(/<script[^>]*src="\/?([^"]+)"/g)){
   assert.doesNotMatch(match[1],/^https?:/);
   files.add(match[1]);new vm.Script(read(match[1]),{filename:match[1]});
  }
 }
 for(const f of ["studio","assistant","account","library","questions"])assert.ok(files.has(f+".js"));
 assert.doesNotMatch(read("studio.css"),/@import|url\(https?:/);
});

test("作品页访客预览只显示展出作品和授权字段，返回时恢复管理界面",async()=>{
 const ctx=vm.createContext({
  FolioStudio:{icon:()=>"",command:()=>"",side:(_,body)=>body},
  db:{id:"owner",name:"不展示的姓名",bio:"不展示的简介",sites:[],works:[
   {id:"1",title:"公开测试作品",live:true},{id:"2",title:"私密测试作品",live:false}
  ]},page:"works",h:String,sandbox:false,visibleFields:()=>[],
  window:{addEventListener(){}},img:()=>"",relatedNodes:()=>[],
  btn:(action,caption)=>'<button data-action="'+action+'">'+caption+'</button>'
 });
 vm.runInContext(read("account.js"),ctx);
 const account=vm.runInContext("FolioAccount",ctx),host={};
 ctx.draw=()=>{account.leave(ctx.page);account.mount(host,ctx.page)};
 ctx.draw();
 await account.handle("guest",{dataset:{}});
 assert.match(host.innerHTML,/访客预览/);
 assert.match(host.innerHTML,/公开测试作品/);
 assert.doesNotMatch(host.innerHTML,/不展示的姓名|不展示的简介|私密测试作品|data-action="edit"/);
 await account.handle("exitGuest",{dataset:{}});
 assert.match(host.innerHTML,/私密测试作品/);
 assert.match(host.innerHTML,/data-action="edit"/);
});
