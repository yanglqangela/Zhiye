"use strict";
// End-to-end over loopback only. The desktop HTTP server is the real child
// process. A second ephemeral port binds the actual edge handler to in-memory
// D1 and R2 adapters. No installed library or external account is used.
const test=require("node:test"),assert=require("node:assert/strict");
const http=require("node:http"),path=require("node:path"),fs=require("node:fs");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const {setTimeout:delay}=require("node:timers/promises");
const {randomUUID}=require("node:crypto");
const {createHost}=require("./support/hosting.cjs");
const {handle}=require("../hosting/service.mjs");

async function start(t) {
  const env=createHost(),requests=[],credentials=new Set();
  let gate,child;
  const edge=http.createServer(async(req,res)=>{
    try {
      const chunks=[];
      for await (const piece of req) chunks.push(piece);
      const body=Buffer.concat(chunks);
      const op=req.url.split("/").pop();
      const request=new Request(cloud+req.url,{method:req.method,headers:req.headers,body});
      if(req.headers.authorization) credentials.add(req.headers.authorization.slice("Bearer ".length));
      requests.push({op,body:JSON.parse(body.toString()),cookies:!!req.headers.cookie});
      const result=await handle(request,env,op==="issue"?"test-only-creator":null);
      if(op==="connect" && gate) {
        gate.enter.resolve();
        await gate.resume.promise;
      }
      res.writeHead(result.status,Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch {res.writeHead(500);res.end()}
  });
  t.after(async()=>{
    gate?.resume.resolve();
    if(child && child.exitCode===null && child.signalCode===null) {
      const exit=once(child,"exit");child.kill();await exit;
    }
    await new Promise(resolve=>edge.close(resolve));
    env.close();
  });
  edge.listen(0,"127.0.0.1");
  await once(edge,"listening");
  const cloud="http://127.0.0.1:"+edge.address().port;
  const free=http.createServer().listen(0,"127.0.0.1");
  await once(free,"listening");const port=free.address().port;
  await new Promise(resolve=>free.close(resolve));
  const app="http://127.0.0.1:"+port;
  child=spawn(process.execPath,[path.resolve(__dirname,"../src/server.cjs")],{
    windowsHide:true,env:{...process.env,ATELIER_DB:":memory:",ATELIER_PORT:String(port),
      ATELIER_NO_BROWSER:"1",ATELIER_SHARE_ORIGIN:cloud},
  });
  await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("桌面测试服务启动失败")})]);
  function browser(origin) {
    const jar=new Map();
    return async function request(route,body,status=200,from=origin) {
      const headers={origin:from,"content-type":"application/json",cookie:[...jar.values()].join("; ")};
      const r=await fetch(origin+"/"+route,{method:body?"POST":"GET",headers,
        body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(8000)});
      for(const cookie of r.headers.getSetCookie()) {
        const pair=cookie.split(";")[0],name=pair.split("=")[0];
        if(pair.endsWith("=")) jar.delete(name); else jar.set(name,pair);
      }
      const raw=await r.text();
      if(origin===app) for(const credential of credentials)
        assert.ok(!raw.includes(credential),"桌面 HTTP 响应不应带管理凭据");
      const result=JSON.parse(raw);
      assert.equal(r.status,status,route+": "+r.status+" "+(result.error||""));
      assert.match(r.headers.get("cache-control"),/no-store/);
      return result;
    };
  }
  const desktop=browser(app),visitor=browser(cloud);
  const guest=(op,data={},status)=>visitor("api/v1/"+op,data,status);
  const issue=async()=> (await guest("issue")).code;
  return {cloud,desktop,requests,guest,issue,
    holdConnect:()=>gate={enter:Promise.withResolvers(),resume:Promise.withResolvers()}};
}

const credentials={login:"studio-user",password:"private-sign-in-456"};
const profile={name:"作者艺名",bio:"仅在本机可见的说明",skills:"已公开但没勾选的技能",publicFields:["name","skills"],
  sites:["https://portfolio.example.org","https://hidden.example.org"],publicSites:["https://portfolio.example.org"]};
const work=title=>({title,category:"摄影",description:"摄影说明",year:"2026",live:true,
  url:"",images:[],notes:[],privateUrl:"https://private.example.org/"});

test("桌面 HTTP 分享要求账号、口令、原会话和版本，发布后自动同步与隐私撤回", {timeout:20000},async t=>{
  const {cloud,desktop,requests,guest,issue}=await start(t);
  await desktop("shares",{op:"list"},401);
  await desktop("session");
  const first=await desktop("record",{begin:true,text:"不能发往云端的私人笔记"});
  const device=await desktop("session");
  assert.equal(device.local,true);
  await desktop("shares",{...device,op:"list"},403);
  await desktop("bind",{...device,...credentials,rev:first.rev});
  const session=await desktop("session");
  const {id,generation}=session;
  assert.equal(id,first.id);
  assert.equal(session.local,false);
  let rev=(await desktop("mine")).rev;
  const shares=(op,options={},status)=>desktop("shares",{op,id,generation,rev,...options},status);
  const save=async(route,data)=>{
    const saved=await desktop(route,{id,generation,rev,...data});
    assert.equal(saved.rev,rev+1);
    rev=saved.rev;
  };
  const code=await issue();
  await shares("connect",{code},403);
  await desktop("verify",{id,generation,...credentials});
  await desktop("shares",{op:"list",id},403);
  await desktop("shares",{op:"list",id,generation},403,"https://unrelated.example.org");
  await shares("connect",{code,generation:"outdated"},401);
  await shares("connect",{code,id:randomUUID()},403);
  await shares("connect",{code,rev:rev-1},409);
  assert.deepEqual(requests.map(r=>r.op),["issue"]);
  assert.deepEqual(await shares("connect",{code}),{connected:true,origin:cloud,links:[]});
  const image=fs.readFileSync(path.resolve(__dirname,"../public/0.jpg"),"base64");
  const {mid}=await desktop("upload",{id,generation,image});
  await save("profile",profile);
  await save("work",{...work("第一件"),cover:mid,notes:[first.note]});
  await save("work",work("第二件"));
  await save("work",{...work("私密草稿"),live:false});
  const mine=await desktop("mine");
  const [one,two,draft]=mine.works.map(w=>w.id);
  const data={title:"分享选集",requestId:randomUUID(),workIds:[one,two],fields:["name"],
    sites:profile.publicSites,days:7,auto:true};
  await shares("create",{...data,workIds:[draft]},400);
  await shares("create",{...data,fields:["bio"]},400);
  await shares("create",{...data,sites:[profile.sites[1]]},400);
  await shares("create",{...data,rev:rev-1},409);
  assert.equal(requests.length,2);
  const {slug,links}=await shares("create",data);
  assert.equal(links[0].status,"live");
  assert.equal(links[0].url,cloud+"/s/"+slug);
  assert.equal((await shares("create",data)).slug,slug);
  assert.equal(requests.filter(r=>r.op==="publish").length,1);
  const entry=requests.find(r=>r.op==="publish");
  assert.equal(entry.cookies,false);
  const outgoing=JSON.stringify(entry.body.gallery);
  for(const hidden of [id,generation,first.note,one,two,draft,mid,credentials.password,profile.bio,profile.skills,
    "私密草稿","私人笔记","private.example.org","hidden.example.org"])
    assert.ok(!outgoing.includes(hidden),"上传应只包含获准展出的内容");
  const page=await guest("open",{slug});
  assert.equal(page.gallery.name,profile.name);
  assert.deepEqual(page.gallery.works.map(w=>w.title),["第一件","第二件"]);
  assert.equal(page.gallery.works[0].cover.length,24);
  await guest("view",{slug,version:1,visit:randomUUID(),viewer:randomUUID()});
  await guest("work",{slug,version:1,work:page.gallery.works[0].id});
  assert.deepEqual(await shares("stats",{slug}),{visitors:1,views:1,works:{[one]:1,[two]:0}});
  assert.equal((await desktop("mine")).rev,rev);
  await desktop("working");
  await desktop("gallery/"+id);
  await shares("update",{...data,slug,version:0},409);
  await shares("update",{...data,slug,version:1,rev:rev-1},409);
  async function confirmed(version,status="live") {
    for(let i=0;i<120;i++) {
      const [link]=(await shares("list")).links;
      if(link.error) assert.fail(link.error);
      if(link.version===version && link.status===status) return link;
      await delay(10);
    }
    assert.fail("未收到云端分享的预期版本");
  }
  await save("work",{...work("第一件修订"),wid:one,cover:mid,notes:[first.note]});
  await confirmed(2);
  await save("work",work("新增展品不自动入选"));
  await save("profile",{...profile,publicFields:["bio"],publicSites:[]});
  const restricted=await confirmed(3);
  assert.deepEqual(restricted.fields,[]);
  assert.deepEqual(restricted.sites,[]);
  const next=await guest("open",{slug});
  assert.deepEqual(next.gallery.works.map(w=>w.title),["第一件修订","第二件"]);
  assert.equal(next.gallery.name,"");
  assert.equal(next.gallery.bio,"");
  await save("toggle",{wid:one});
  assert.deepEqual((await confirmed(4)).workIds,[two]);
  await save("toggle",{wid:one});
  await save("delete",{wid:two});
  await confirmed(5,"revoked");
  await guest("open",{slug},410);
  const sends=requests.filter(r=>["publish","revoke"].includes(r.op));
  assert.deepEqual(sends.map(r=>r.op),["publish","publish","publish","publish","revoke"]);
  assert.ok(sends.every(r=>!r.cookies));
  await desktop("logout",{id,generation});
  await shares("list",{},401);
  await desktop("login",credentials);
  const again=await desktop("session");
  assert.notEqual(again.generation,generation);
  await shares("list",{},401);
  const restored=await desktop("shares",{op:"list",...again});
  assert.equal(restored.links[0].status,"revoked");
});

test("授权交换途中退出登录，迟到的连接结果不得绑定本机账号",{timeout:15000},async t=>{
  const {desktop,holdConnect,issue}=await start(t);
  await desktop("register",credentials);
  const {id,generation}=await desktop("session");
  await desktop("verify",{id,generation,...credentials});
  const code=await issue(),gate=holdConnect();
  const pending=desktop("shares",{id,generation,op:"connect",rev:0,code},401);
  await Promise.race([gate.enter.promise,pending.then(()=>assert.fail("授权交换提前结束"))]);
  await desktop("logout",{id,generation});
  gate.resume.resolve();
  await pending;
  await desktop("login",credentials);
  const next=await desktop("session");
  const result=await desktop("shares",{...next,op:"list"});
  assert.equal(result.connected,false);
  assert.deepEqual(result.links,[]);
});
