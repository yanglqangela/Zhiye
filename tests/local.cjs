"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {once}=require("node:events");
const R=require("../src/relations.cjs");
const old="青禾仓库屋顶漏水导致地面积水。",fix="青禾仓库屋顶漏水已修复，复测正常。";
const prior="松桥书屋借书一直使用纸质借阅卡。",rule="松桥书屋借书已改用电子借阅码，纸质借阅卡正式停用。";
test("按对象、完成范围和最终状态复核关联",()=>{
 for(const [before,after,want] of [
  ["露台两只花盆都有裂口，浇水漏水。","露台两只花盆，一个补好了，一个还在往外渗。","topic"],
  ["小型气泵工作时会漏气。","维修师傅说小型气泵修好了，可我试了一下，管口又漏气了。","topic"],
  ["旧书页边缘发黄。","白色衬衫边缘发黄的问题解决了，洗后复查正常。","none"],
  ["演出厅过去每天使用纸质座位表。","演出厅现在直接在屏幕上选座，纸质座位表已取消。","replaces"],
  ["地下室水管渗水，墙上都湿了。","地下室水管换好，昨晚检查没有再渗水。","solves"]
 ])assert.equal(R.compare(before,after).relation,want,after);
});
test("本机判定要求同一对象、已观察到的结果和时间顺序",()=>{
 assert.equal(R.compare(old,fix).relation,"solves");
 for(const n of ["青禾仓库屋顶漏水已登记。","青禾仓库屋顶漏水计划下月修复，预计复测正常。",fix+"第二天又漏水了。",fix+"但只有部分恢复。","青禾仓库屋顶漏水已处理，复测仍然漏水。"])
  assert.notEqual(R.compare(old,n).relation,"solves",n);
 assert.notEqual(R.compare("2026年8月"+old,"2026年7月"+fix).relation,"solves");
 assert.notEqual(R.compare(old,"青禾仓库门锁已修复，复测正常。").relation,"solves");
});
test("旧规则退出、新规执行，保留和计划不能取代",()=>{
 assert.equal(R.compare(prior,rule).relation,"replaces");
 for(const n of ["松桥书屋借书启用电子借阅码，纸质借阅卡仍可使用。",rule+"但旧卡仍然有效。","松桥书屋计划改用电子借阅码，纸质借阅卡预计停用。"])
  assert.notEqual(R.compare(prior,n).relation,"replaces",n);
});
test("本机语义判断仅返回真实连续原句，拒绝禁发原文",()=>{
 const n=fix+"顺便提醒自己买菜。",v=R.compare(old,n);
 assert.equal(v.left,fix);assert.equal(v.right,old);
 for(const text of ["仅限本人。"+fix,"不要外发。"+fix]){
  const r=R.compare(old,text);assert.equal(r.left+r.right,"");assert.equal(r.relation,"none");
 }
});
function localSandbox(t) {
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"folio-local-"));
 const file=path.join(tmp,"test.sqlite"),children=[];
 t.after(async()=>{
  for(const child of children){
   if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,"exit")}
  }
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 });
 async function start(){
  const server=require("node:net").createServer().listen(0,"127.0.0.1");
  await once(server,"listening");const port=server.address().port;server.close();
  const child=require("node:child_process").spawn(process.execPath,[path.resolve(__dirname,"../src/server.cjs")],{
   windowsHide:true,env:{...process.env,ATELIER_PORT:String(port),ATELIER_DB:file}});
  children.push(child);
  await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("服务未启动")})]);
  return "http://127.0.0.1:"+port;
 }
 return {file,start};
}

test("静态资源按版本重验证，页面、接口和私密图片禁止缓存",async t=>{
 const base=await localSandbox(t).start();
 for(const [file,type] of [["brain.js","application/javascript"],["connection.js","application/javascript"],
   ["connection.css","text/css"],["main.css","text/css"],["0.jpg","image/jpeg"],["vendor/three.core.js","application/javascript"],
   ["icons.js","application/javascript"],["workspace.css","text/css"],["paper.webp","image/webp"],["xiansuo.svg","image/svg+xml"]]){
  const first=await fetch(base+"/"+file);
  assert.equal(first.status,200);
  assert.equal(first.headers.get("cache-control"),"private, no-cache");
  assert.equal(first.headers.get("content-type").split(";")[0],type);
  const tag=first.headers.get("etag");
  assert.ok(tag);
  assert.deepEqual(Buffer.from(await first.arrayBuffer()),fs.readFileSync(path.join(__dirname,"../public",file)));
  const repeat=await fetch(base+"/"+file+"?retry=1",{headers:{"if-none-match":'"previous", '+tag}});
  assert.equal(repeat.status,304);
  assert.equal(repeat.headers.get("etag"),tag);
  assert.equal((await repeat.arrayBuffer()).byteLength,0);
  const stale=await fetch(base+"/"+file,{headers:{"if-none-match":'"previous"'}});
  assert.equal(stale.status,200);
  await stale.arrayBuffer();
 }
 const favicon=await fetch(base+"/favicon.ico");
 assert.equal(favicon.headers.get("content-type"),"image/svg+xml");
 assert.equal(await favicon.text(),fs.readFileSync(path.join(__dirname,"../public/xiansuo.svg"),"utf8"));
 const session=await fetch(base+"/session");
 const cookie=session.headers.get("set-cookie").split(";")[0];
 const image=fs.readFileSync(path.join(__dirname,"../public/0.jpg"),"base64");
 const saved=await fetch(base+"/record",{method:"POST",headers:{cookie,origin:base,"content-type":"application/json"},body:JSON.stringify({begin:true,text:"配图",image})});
 assert.equal(saved.status,200);
 const mine=await (await fetch(base+"/mine",{headers:{cookie}})).json();
 const media="/private/"+mine.id+"/"+mine.notes.m[0].image;
 for(const route of ["/studio","/notes","/session","/mine","/working",media]){
  const response=await fetch(base+route,{headers:{cookie,"if-none-match":"*"}});
  assert.equal(response.status,200,route);
  assert.equal(response.headers.get("cache-control"),"no-store",route);
  assert.equal(response.headers.get("etag"),null,route);
  await response.arrayBuffer();
 }
 assert.equal((await fetch(base+media)).status,403);
 assert.equal((await fetch(base+"/notes",{redirect:"manual"})).status,302);
 assert.equal((await fetch(base+"/vendor/LICENSE")).status,404);
});

test("同库双实例并发保存只能成功一次，保留先提交的内容并可按新版本重试",async t=>{
 const sandbox=localSandbox(t);
 const a=await sandbox.start(),b=await sandbox.start();
 const device=(await fetch(a+"/session")).headers.get("set-cookie").split(";")[0].split("=")[1];
 async function post(origin,route,data){
  const cookie="folio_device_"+new URL(origin).port+"="+device;
  const res=await fetch(origin+route,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(data)});
  return {status:res.status,...await res.json()};
 }
 const {id,rev}=await post(a,"/record",{begin:true,text:"起始笔记"});
 assert.equal(rev,1);
 const save=version=>post(a,"/record",{id,rev:version,text:"新增笔记"});
 const style=version=>post(b,"/theme",{id,rev:version,theme:"iris"});
 const db=new (require("node:sqlite").DatabaseSync)(sandbox.file);
 try{
  // Both processes can read rev 1 while this third connection holds the
  // write lock. The result must also hold if one service starts late.
  db.exec("BEGIN IMMEDIATE");
  const requests=Promise.all([save(rev),style(rev)]);
  await new Promise(resolve=>setTimeout(resolve,400));
  db.exec("COMMIT");
  const [note,theme]=await requests;
  assert.deepEqual([note.status,theme.status].sort(),[200,409]);
  const read=()=>db.prepare("SELECT rev,state FROM users WHERE id=?").get(id);
  const row=read(),state=JSON.parse(row.state);
  assert.equal(row.rev,2);
  assert.equal(state.notes.m.length,note.status===200?2:1);
  assert.equal(state.theme,theme.status===200?"iris":undefined);
  const retry=await (note.status===409?save:style)(row.rev);
  assert.equal(retry.status,200);
  assert.equal(retry.rev,3);
  const final=JSON.parse(read().state);
  assert.equal(final.theme,"iris");
  assert.deepEqual(final.notes.m.map(n=>n.text),["新增笔记","起始笔记"]);
  const bind=version=>post(a,"/bind",{id,rev:version,login:"local-example",password:"test-only-123"});
  assert.equal((await bind(row.rev)).status,409);
  assert.equal((await bind(retry.rev)).status,200);
  assert.equal(read().rev,4);
  assert.deepEqual(JSON.parse(read().state),final);
 }finally{db.close()}
});

test("临时库 HTTP 保存、连线、原文、排除、撤销与防止重建",{timeout:15000},async t=>{
 const base=await localSandbox(t).start();
 let cookie="";
 async function req(p,body){
  const r=await fetch(base+p,{method:body?"POST":"GET",headers:{origin:base,cookie,"content-type":"application/json"},body:body&&JSON.stringify(body)});
  if(r.headers.get("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
  const v=await r.json();assert.equal(r.status,200,JSON.stringify(v).slice(0,160));return v;
 }
 for(const p of ["/studio","/brain.js","/explore"])assert.equal((await fetch(base+p)).status,200,p);
 for(const p of ["/relations","/relations.html","/relations.css","/relations.js"])assert.equal((await fetch(base+p)).status,404,p);
 const hiddenTool=await fetch(base+"/compare",{method:"POST",headers:{origin:base,"content-type":"application/json"},body:JSON.stringify({old,text:fix})});
 assert.ok(!hiddenTool.ok);
 assert.equal((await require("../src/semantic.cjs").compare(old,fix)).relation,"solves");
 assert.equal((await req("/session")).id,null);
 const first=await req("/record",{text:old,begin:true});
 const {id,generation}=await req("/session");let rev=first.rev;
 const action=(op,args={})=>req("/brain",{op,id,generation,rev,...args});
 assert.equal((await action("state")).localAuto,false);
 await action("localMode",{enabled:true,confirm:true});
 const second=await req("/record",{id,generation,rev,text:fix});rev=second.rev;
 let s=await action("detail",{note:second.note});
 for(let i=0;s.busy&&i<90;i++){
  await new Promise(ok=>setTimeout(ok,60));
  s=await action("detail",{note:second.note});
 }
 assert.equal(s.busy,false);
 assert.equal(s.edges.length,1);const [edge]=s.edges;
 assert.equal(edge.source,"n"+second.note);assert.equal(edge.target,"n"+first.note);
 assert.equal(edge.relation,"solves");assert.equal(edge.origin.provider,"local");
 assert.equal(edge.left.text,fix);assert.equal(edge.right.text,old);
 assert.ok((await req("/working")).graph.edges.some(e=>e.id===edge.id));
 await action("undo",{edge:edge.id});
 const recheck=await action("localRun",{note:second.note,version:s.version,confirm:true});
 assert.equal(recheck.edges.length,0);
 rev=(await req("/record",{id,generation,rev,text:prior})).rev;
 const last=await req("/record",{id,generation,rev,text:rule,noAnalysis:true});rev=last.rev;
 const hidden=await action("state");
 assert.ok(hidden.excluded.includes(last.note));assert.equal(hidden.edges.length,0);
 await action("localMode",{enabled:false,confirm:true});
 assert.equal((await req("/sandbox")).theme,"azure");
 for(const theme of ["classic","iris","graphite","azure"]){
  const change=await req("/theme",{id,generation,rev,theme});rev=change.rev;
  assert.equal((await req("/working")).theme,theme);
 }
});
