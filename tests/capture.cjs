"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {once}=require("node:events");

// Exercise the actual editor handlers and write/readback protocol against a
// separate in-memory library. Each test gets a fresh device cookie.
let origin,server;
test.before(async()=>{
  const probe=require("node:net").createServer().listen(0,"127.0.0.1");
  await once(probe,"listening");
  const {port}=probe.address();
  await new Promise(done=>probe.close(done));
  origin="http://127.0.0.1:"+port;
  server=require("node:child_process").spawn(process.execPath,[path.resolve(__dirname,"../src/server.cjs")],{
    windowsHide:true,env:{...process.env,ATELIER_DB:":memory:",ATELIER_PORT:String(port)}
  });
  await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>{throw Error("测试服务未启动")})]);
});
test.after(async()=>{
  if(server&&server.exitCode===null&&server.signalCode===null){
    server.kill();await once(server,"exit");
  }
});

async function writer(){
  let cookie="",fields={};
  const document={addEventListener(){}},timers=new Set();
  const ui=vm.createContext({
    db:null,window:{addEventListener(){}},box:{open:false},location:{pathname:"/studio"},history:{replaceState(){}},
    crypto:require("node:crypto"),document,URL,access:{locked:false,bind(){}},FolioAppearance:{choices:{},set(){}},
    btn:()=>"",brainRecord(){},confirm:()=>true,all:()=>[],
    $:selector=>fields[selector]||null,
    setTimeout(fn,ms){const timer={fn,ms};timers.add(timer);return timer},
    clearTimeout:timer=>timers.delete(timer),
    async api(endpoint,data){
      const body=data&&ui.db?{...data,generation:ui.db.generation}:data;
      const response=await fetch(origin+"/"+endpoint,{
        headers:{origin,cookie,"content-type":"application/json"},
        method:body?"POST":"GET",body:body&&JSON.stringify(body)
      });
      if(response.headers.has("set-cookie"))cookie=response.headers.get("set-cookie").split(";")[0];
      const value=await response.json();
      if(!response.ok)throw Object.assign(Error(value.error),{status:response.status});
      return value;
    }
  });
  assert.equal((await ui.api("session")).id,null);
  for(const file of ["icons.js","space.js","capture.js"])
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../public",file),"utf8"),ui,{filename:file});
  ui.run=code=>vm.runInContext(code,ui);
  ui.fire=async ms=>{
    for(const timer of [...timers])if(timer.ms===ms&&timers.delete(timer))await timer.fn();
  };
  ui.draw=()=>{
    for(const field of Object.values(fields))field.isConnected=false;
    fields={".recordgrid section":{insertAdjacentHTML(){}}};
    for(const id of ["quick","tags","fileTitle","docSource","toggleSource","folderChoice","quickPick","quickFile","quickPreview","focusWriting","charCount"]){
      fields["#"+id]={
        id,isConnected:true,scrollTop:0,replaceChildren(){},focus(){document.activeElement=this},
        setAttribute(name,value){this[name]=value},scrollIntoView(){},
        setSelectionRange(start,end,direction){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction}
      };
    }
    fields["#quick"].value=ui.run("recordText");
    ui.bindCapture();
  };
  ui.type=text=>{
    const field=ui.$("#quick");field.focus();field.value=text;field.oninput();
  };
  ui.loadDocument();ui.draw();
  return ui;
}

test("专注开关复用正文与选区，切换不写盘，弹框和输入法优先处理退出",async()=>{
  const ui=await writer(),quick=ui.$("#quick"),toggle=ui.$("#focusWriting");
  toggle.onclick();
  assert.equal(toggle["aria-pressed"],"true");
  assert.equal(ui.run("writing.seq"),0);
  assert.equal((await ui.api("session")).id,null);
  ui.type("长文 选区");
  assert.equal(ui.$("#charCount").textContent,"4 字");
  quick.setSelectionRange(1,3,"backward");
  ui.box.open=true;toggle.onclick();ui.box.open=false;
  assert.equal(toggle["aria-pressed"],"true");
  quick.oncompositionstart();toggle.onclick();quick.oncompositionend();
  assert.equal(toggle["aria-pressed"],"true");
  toggle.onclick();
  assert.equal(toggle["aria-pressed"],"false");
  assert.equal(ui.$("#quick"),quick);
  assert.equal(quick.value,"长文 选区");
  assert.deepEqual([quick.selectionStart,quick.selectionEnd,quick.selectionDirection],[1,3,"backward"]);
});

for(const kind of ["draft","record"])test("中文输入期间收到"+(kind==="draft"?"首份草稿":"正式记录")+"回执，确认选词后仍保留尾文与阅读位置",async()=>{
  const ui=await writer(),quick=ui.$("#quick");
  ui.type("前文");
  const save=ui.persist(kind);
  quick.oncompositionstart();ui.type("前文wei");
  assert.equal(await save,true);
  assert.equal(ui.$("#quick"),quick);
  assert.equal(await ui.persist("draft"),false);
  assert.equal(ui.db.rev,1);
  quick.oncompositionend();
  ui.type("前文尾句");
  quick.setSelectionRange(2,4,"backward");quick.scrollTop=128;
  await ui.fire(0);
  const field=ui.$("#quick");
  assert.notEqual(field,quick);
  assert.equal(field.value,"前文尾句");
  assert.deepEqual([field.selectionStart,field.selectionEnd,field.selectionDirection,field.scrollTop],[2,4,"backward",128]);
  await ui.fire(800);
  const {notes,drafts}=await ui.api("mine");
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].text,"前文尾句");
  assert.equal(drafts[0].note,kind==="record"?notes.m[0].id:null);
  if(kind==="record")assert.equal(notes.m[0].text,"前文");
});

test("等候上一次自动存稿时继续输入，取消尚未发出的丢弃请求",async()=>{
  const ui=await writer();
  ui.type("第一句");
  const save=ui.persist("draft"),discard=ui.discardFile();
  ui.type("第一句，继续写");
  assert.equal(await save,true);await discard;
  assert.equal((await ui.api("mine")).drafts[0].text,"第一句");
  await ui.fire(600);
  assert.equal((await ui.api("mine")).drafts[0].text,"第一句，继续写");
});

test("丢弃请求发出后继续输入，新稿不引用已删除的草稿版本，保留原目录",async()=>{
  const ui=await writer();
  ui.type("第一次记录");
  ui.run('selectFolder(writing,"读书",undefined,true)');
  assert.equal(await ui.persist("draft"),true);
  const discard=ui.discardFile();
  ui.type("第一次记录，补充内容");
  await discard;
  assert.equal(ui.run("writing.draftRev"),null);
  assert.equal((await ui.api("mine")).drafts.length,0);
  await ui.fire(600);
  const {drafts}=await ui.api("mine");
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].folder,"读书");
  assert.equal(drafts[0].text,"第一次记录，补充内容");
});

test("丢弃修订稿已落库但回执丢失，重试恢复正式记录，允许继续修订",async()=>{
  const ui=await writer();
  ui.type("原文");assert.equal(await ui.persist("record"),true);
  ui.type("改动");assert.equal(await ui.persist("draft"),true);
  const request=ui.api;
  ui.api=async(path,body)=>{
    const out=await request(path,body);
    if(path==="discard")throw Error("模拟回执中断");
    return out;
  };
  await ui.discardFile();
  assert.equal(ui.run("writing.error"),true);
  assert.match(ui.run("writing.status"),/未能确认丢弃结果/);
  ui.api=request;
  assert.equal(await ui.retryCapture(),true);
  assert.equal(ui.run("writing.draftRev"),null);
  assert.equal(ui.$("#quick").value,"原文");
  ui.type("重新修订");assert.equal(await ui.persist("draft"),true);
  const {notes,drafts}=await ui.api("mine");
  assert.equal(drafts[0].text,"重新修订");
  assert.equal(drafts[0].note,notes.m[0].id);
});

test("丢弃草稿只发送版本信息，不读取刚选的无效图片",async()=>{
  const ui=await writer();
  ui.type("已写入");assert.equal(await ui.persist("draft"),true);
  ui.run('capturePhoto={file:{},url:"blob:invalid"};markChange()');
  const request=ui.api;
  let payload;
  ui.api=(path,body)=>{
    if(path==="discard")payload=body;
    return request(path,body);
  };
  await ui.discardFile();
  assert.ok(payload.draftRev);
  assert.equal(payload.image,undefined);
  assert.equal(payload.text,undefined);
  assert.equal((await ui.api("mine")).drafts.length,0);
});

test("丢弃遇到版本冲突，重试核对期间继续输入时保留新稿",async()=>{
  const ui=await writer();
  ui.type("试写");assert.equal(await ui.persist("draft"),true);
  await ui.api("theme",{id:ui.db.id,rev:ui.db.rev,theme:"iris"});
  await ui.discardFile();
  assert.equal(ui.run("writing.retryStatus"),409);
  assert.match(ui.run("writing.status"),/丢弃结果待确认/);
  const retry=ui.retryCapture();
  ui.type("试写，继续补充");
  await retry;
  await ui.fire(800);
  assert.equal((await ui.api("mine")).drafts[0].text,"试写，继续补充");
});

test("侧栏和文件抽屉共用搜索与筛选，存稿后同步更新且保持搜索输入",async()=>{
  const ui=await writer();
  ui.type("原文");assert.equal(await ui.persist("record"),true);
  ui.type("新增内容");assert.equal(await ui.persist("draft"),true);
  const shelves=[false,true].map(open=>{
    const parts={
      ".shelfFilters":{open},".fileQuery":{value:""},".fileList":{},"[data-draft-count]":{},
      ".folderFilter":{value:"",selectedOptions:[{dataset:{}}],querySelectorAll:()=>[],insertAdjacentHTML(){}}
    };
    return {querySelector:key=>parts[key],querySelectorAll:()=>[]};
  });
  ui.all=selector=>selector===".fileShelf"?shelves:[];
  ui.showBatch=(host,rows)=>host.rows=rows;
  ui.bindShelf();
  const [main,drawer]=shelves,field=drawer.querySelector(".fileQuery");
  field.value="新增";field.oninput({target:field});
  assert.equal(main.querySelector(".fileQuery").value,"新增");
  assert.equal(main.querySelector(".shelfFilters").open,true);
  const filter=main.querySelector(".folderFilter");
  filter.value="-";filter.onchange({target:filter});
  assert.equal(drawer.querySelector(".folderFilter").value,"-");
  main.querySelector(".shelfFilters").open=false;
  ui.type("文字改动");assert.equal(await ui.persist("draft"),true);
  ui.refreshShelves(true);
  assert.equal(main.querySelector(".shelfFilters").open,false);
  assert.equal(drawer.querySelector(".fileQuery"),field);
  assert.equal(field.value,"新增");
  for(const host of shelves){
    assert.equal(host.querySelector(".fileList").rows.length,0);
    assert.equal(host.querySelector("[data-draft-count]").textContent,"草稿 1");
  }
});

async function tabWriter(){
  const ui=await writer();
  ui.location.hash="#records";ui.window.scrollTo=()=>{};ui.box.close=()=>{ui.box.open=false};
  ui.h=s=>String(s).replaceAll("<","&lt;");
  const render=ui.draw;
  ui.draw=()=>{if(ui.db)ui.bar=ui.documentBar();render()};
  ui.current=()=>ui.run("documentKey(writing)");
  ui.keys=()=>Array.from(ui.run("[...documentTabs.keys()]"));
  return ui;
}
test("同名记录跨文件夹切换，草稿、选区和滚动位置分开，关闭标签不会删除文档",async()=>{
  const ui=await tabWriter();
  ui.run('selectFolder(writing,"学习",undefined,true);writing.title="进度"');
  ui.type("学习笔记");assert.equal(await ui.persist("record"),true);
  const one=ui.current();
  ui.type("学习笔记，尚未发布");
  const q=ui.$("#quick");q.setSelectionRange(2,4);q.scrollTop=37;
  await ui.changeFile("newFile");
  ui.run('selectFolder(writing,"项目",undefined,true);writing.title="进度"');
  ui.type("项目日志");const two=ui.current();
  await ui.changeFile("switchTab",one);
  assert.deepEqual(ui.keys(),[one,two]);
  assert.match(ui.bar,/学习/);assert.match(ui.bar,/项目/);
  assert.equal(ui.run("writing.folder"),"学习");
  assert.equal(ui.$("#quick").value,"学习笔记，尚未发布");
  assert.equal(ui.$("#quick").selectionStart,2);assert.equal(ui.$("#quick").selectionEnd,4);
  assert.equal(ui.$("#quick").scrollTop,37);
  await ui.changeFile("switchTab",two);
  assert.equal(ui.run("writing.folder"),"项目");
  assert.equal(ui.$("#quick").value,"项目日志");
  assert.equal(await ui.persist("record"),true);
  const promoted=ui.current();
  assert.match(promoted,/^n:/);assert.deepEqual(ui.keys(),[one,promoted]);
  ui.type("项目二稿");
  await ui.changeFile("closeTab",promoted);
  assert.equal(ui.current(),one);assert.deepEqual(ui.keys(),[one]);
  const library=await ui.api("mine");
  assert.equal(library.notes.m.length,2);
  assert.equal(library.drafts.length,2);
  await ui.changeFile("loadFile",promoted.slice(2));
  assert.equal(ui.$("#quick").value,"项目二稿");
  await ui.changeFile("closeTab",one);assert.deepEqual(ui.keys(),[promoted]);
  assert.equal((await ui.api("mine")).drafts.length,2);
});
test("草稿写入失败或中文输入未完成时，关闭标签和切换都保留当前输入",async()=>{
  const ui=await tabWriter();
  ui.type("第一篇");await ui.persist("draft");const a=ui.current();
  await ui.changeFile("newFile");ui.type("未保存");const b=ui.current();
  const q=ui.$("#quick");q.oncompositionstart();
  await ui.changeFile("switchTab",a);
  assert.equal(ui.current(),b);q.oncompositionend();
  const api=ui.api;
  ui.api=async()=>{throw Error("断开连接")};
  await ui.changeFile("closeTab",b);await ui.changeFile("switchTab",a);
  assert.equal(ui.current(),b);assert.equal(ui.run("recordText"),"未保存");
  assert.deepEqual(ui.keys(),[a,b]);assert.equal(ui.run("writing.error"),true);
  ui.api=api;await ui.retryCapture();
  await ui.changeFile("switchTab",a);assert.equal(ui.current(),a);
  assert.equal((await ui.api("mine")).drafts.length,2);
});

async function libraryWriter(){
  const ui=await tabWriter();
  ui.brainStrip=()=>"";
  ui.FolioStudio={icon:ui.run('zIcon'),command:()=>"",side:(_,x)=>x,compact:()=>false};
  ui.send=(endpoint,body)=>ui.api(endpoint,{...body,id:ui.db.id,rev:ui.db.rev});
  ui.run("notice=()=>{}");
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../public/library.js"),"utf8"),ui);
  ui.library=ui.run("FolioLibrary");
  ui.choose=(name,value="")=>ui.library.handle(name,{dataset:{value}});
  return ui;
}

test("文件树直接切换，跨目录选段先存原稿并继承禁用模型的选择",async()=>{
  const ui=await libraryWriter();
  ui.run('selectFolder(writing,"独立目录",undefined,true);writing.title="原稿";writing.noAnalysis=true');
  ui.type("前言。测试选段。后记。");
  assert.ok(await ui.persist("record"));
  const id=ui.run("writing.note"),key=ui.db.folderKeys["独立目录"];
  const markup=ui.library.editor();
  assert.doesNotMatch(markup,/切换文件|switchFiles/);
  assert.match(ui.library.sidebar(),/mainShelf/);
  ui.$("#quick").setSelectionRange(3,8);
  await ui.choose("excerpt");
  assert.equal(ui.run("recordText"),"测试选段。");
  assert.equal(ui.run("writing.noAnalysis"),true);
  assert.equal(ui.run("writing.folderKey"),key);
  assert.deepEqual([...ui.run("chosen")],["n"+id]);
  await ui.choose("openNote","n:"+id);
  assert.equal(ui.run("recordText"),"前言。测试选段。后记。");
  const draft=ui.db.drafts.find(d=>d.text==="测试选段。");
  assert.ok(draft.noAnalysis);
  assert.equal(draft.folder,"独立目录");
  assert.equal(ui.db.notes.m.length,1);
  ui.type("没有正式保存的修订。");
  ui.$("#quick").setSelectionRange(0,4);
  await ui.choose("excerpt");
  assert.equal(ui.run("recordText"),"没有正式");
  assert.equal(ui.run("chosen.length"),0);
  assert.ok(ui.run("writing.noAnalysis"));
  assert.equal(ui.db.notes.m[0].text,"前言。测试选段。后记。");
});
test("文件树的收藏与目录管理保留修订稿和待完成回答，失败时不切换",async()=>{
  const ui=await libraryWriter();
  ui.run('selectFolder(writing,"研究",undefined,true);writing.title="周记"');
  ui.type("已存记录");assert.ok(await ui.persist("record"));
  const id=ui.run("writing.note"),key=ui.db.folderKeys["研究"];
  const {notes}=await ui.api("working");
  notes.q.push({id:"prompt",title:"本周收获",sample:false,done:false,next:1,links:[],answer:"只在草稿中"});
  await ui.send("knowledge",{notes,replace:false});
  ui.db=await ui.api("mine");
  ui.type("新修订");await ui.choose("favorite",id);
  assert.equal(ui.db.notes.m[0].fav,true);
  assert.equal(ui.db.drafts[0].text,"新修订");
  const original=ui.$;
  ui.$=selector=>selector==="#directoryName"?{value:"归档",focus(){},select(){}}:original(selector);
  await ui.choose("renameFolder",key);await ui.choose("applyFolder");
  assert.equal(ui.db.notes.m[0].folder,"归档");
  assert.equal(ui.run("writing.folder"),"归档");
  assert.equal(ui.db.drafts[0].folder,"归档");
  await ui.choose("removeFolder",key);await ui.choose("applyFolder");
  assert.equal(ui.db.notes.m[0].folder,"");
  assert.equal(ui.db.drafts[0].folder,"");
  assert.equal((await ui.api("working")).notes.q[0].answer,"只在草稿中");
  ui.type("网络故障时的新内容");
  const api=ui.api;ui.api=(name,...rest)=>name==="draft"?Promise.reject(Error("offline")):api(name,...rest);
  await ui.choose("createHere");
  assert.equal(ui.run("recordText"),"网络故障时的新内容");
});
