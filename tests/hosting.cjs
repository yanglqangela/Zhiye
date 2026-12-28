"use strict";
// The desktop publisher, cloud handler, D1 SQL and R2 image ranges run together.
// No HTTP socket, deployed service, system account or private workspace is used.
const test=require("node:test"),assert=require("node:assert/strict");
const {randomUUID,randomBytes}=require("node:crypto");
const {setTimeout:delay}=require("node:timers/promises");
const fs=require("node:fs"),path=require("node:path");
const {handle}=require("../hosting/service.mjs");
const {createHost}=require("./support/hosting.cjs");
const {openDatabase}=require("../src/maintenance.cjs");
const {createShares}=require("../src/shares.cjs");

const origin="https://gallery.example.org",base=origin+"/api/v1/",day=86400000;
const id=()=>randomBytes(18).toString("base64url");
const jpg=n=>fs.readFileSync(path.resolve(__dirname,"../public/"+n+".jpg"));
const cover=jpg(0),portrait=jpg(1);
const owner="console-author-a",other="console-author-b";
const material=()=>({
  slug:id(),requestId:randomUUID(),version:0,days:7,images:{},
  gallery:{name:"艺名",title:"影像集",sites:[],works:[
    {id:id(),title:"街角",category:"摄影",description:"光影",images:[],sections:[]},
  ]},
});
const modify=(a,version,overrides={})=>({...a,version,requestId:randomUUID(),days:undefined,...overrides});

function cloud(t) {
  const env=createHost(),now=Date.now();
  t.after(env.close);
  async function post(op,payload={},options={}) {
    const {identity,token,cookie,at=now,status=200,from=origin,type="application/json"}=options;
    const headers={"content-type":type};
    if(from) headers.origin=from;
    if(token) headers.authorization="Bearer "+token;
    if(cookie) headers.cookie=cookie;
    const request=new Request(base+op,{method:"POST",headers,body:JSON.stringify(payload)});
    const response=await handle(request,env,identity,at);
    const data=await response.json();
    assert.ok([status].flat().includes(response.status),op+" "+response.status+" "+(data.error||""));
    assert.match(response.headers.get("cache-control"),/no-store/);
    if(response.status!==200) assert.ok(data.error);
    return {data,headers:response.headers,status:response.status};
  }
  async function issue(identity=owner) {
    const {data}=await post("issue",{},{identity});
    assert.match(data.code,/^XS-[\w-]{32}$/);
    assert.equal(data.until,now+300000);
    return data.code;
  }
  async function connect(identity=owner) {
    const code=await issue(identity);
    const {data}=await post("connect",{code},{from:null});
    assert.match(data.token,/^[\w-]{43}$/);
    return data.token;
  }
  async function image(slug,key,version,cookie,status,at=now) {
    const request=new Request(base+"media?s="+slug+"&i="+key+"&v="+version,{headers:cookie?{cookie}:{}});
    const result=await handle(request,env,null,at);
    assert.equal(result.status,status);
    assert.match(result.headers.get("cache-control"),/no-store/);
    if(status===200) {
      assert.equal(result.headers.get("content-type"),"image/jpeg");
      const data=Buffer.from(await result.arrayBuffer());
      assert.equal(Number(result.headers.get("content-length")),data.length);
      return data;
    }
  }
  return {env,now,post,issue,connect,image};
}

test("创作者登录、同源、单次授权码、设备与账号的所有权隔离",async t=>{
  const {post,connect,issue,now,env}=cloud(t);
  const health=await handle(new Request(base+"health"),env);
  assert.deepEqual(await health.json(),{service:"xiansuo",version:1});
  await post("issue",{},{status:401});
  await post("issue",{},{identity:owner,from:null,status:403});
  await post("issue",{},{identity:owner,from:"https://other.example.org",status:403});
  await post("issue",{},{identity:owner,type:"text/plain",status:415});
  await post("issue",{text:"a".repeat(17000)},{identity:owner,status:413});
  const stale=await issue(),fresh=await issue();
  await post("connect",{code:stale},{status:400});
  await post("connect",{code:fresh},{status:400,at:now+300000});
  const code=await issue();
  const {data:{token}}=await post("connect",{code});
  await post("connect",{code},{status:400});
  const sameAccount=await connect(owner),outsider=await connect(other);
  const item=material();
  await post("publish",item,{status:401});
  await post("publish",item,{token});
  for(const credential of [sameAccount,outsider]) {
    assert.deepEqual((await post("refresh",{slugs:[item.slug]},{token:credential})).data.links,[]);
    await post("publish",modify(item,1),{token:credential,status:404});
    await post("stats",{slug:item.slug},{token:credential,status:404});
    await post("revoke",modify(item,1),{token:credential,status:404});
  }
  assert.equal((await post("overview",{},{identity:owner})).data.links.length,1);
  assert.deepEqual((await post("overview",{},{identity:other})).data.links,[]);
  const target={slug:item.slug,version:1,requestId:randomUUID()};
  await post("withdraw",target,{identity:other,status:404});
  const withdrawn=await post("withdraw",target,{identity:owner});
  assert.equal(withdrawn.data.status,"revoked");
  assert.deepEqual((await post("refresh",{slugs:[item.slug]},{token})).data.links,[withdrawn.data]);
  await post("open",{slug:item.slug},{status:410});
  await post("publish",modify(item,2),{token,status:409});
  const devices=await env.DB.prepare("SELECT * FROM xs_devices").all();
  assert.ok(!JSON.stringify(devices).includes(token));
});

test("首次发布超时后撤回，迟到的数据不能让网址重新生效",async t=>{
  const {post,connect}=cloud(t);
  const token=await connect(),item=material();
  const action={slug:item.slug,version:0,requestId:randomUUID()};
  const {data}=await post("revoke",action,{token});
  assert.equal(data.status,"revoked");
  assert.deepEqual((await post("revoke",action,{token})).data,data);
  await post("publish",item,{token,status:409});
  await post("open",{slug:item.slug},{status:410});
  assert.deepEqual((await post("overview",{},{identity:owner})).data.links,[]);
});

test("确认重放、前后顺序、过期及统计的状态码",async t=>{
  const {post,connect,now}=cloud(t);
  const token=await connect();
  const a=material(),{slug}=a;
  const first=await post("publish",a,{token});
  assert.equal(first.data.expiresAt,now+7*day);
  assert.equal(first.data.latestRequestId,a.requestId);
  assert.equal(first.data.version,1);
  assert.deepEqual((await post("publish",a,{token})).data,first.data);
  await post("publish",modify(a,0),{token,status:409});
  await post("publish",modify(a,1,{days:30}),{token,status:400});
  const candidate=modify(a,1);
  const more=await post("publish",candidate,{token,at:now+day});
  assert.equal(more.data.version,2);
  assert.equal(more.data.expiresAt,first.data.expiresAt);
  await post("revoke",{slug,version:1,requestId:randomUUID()},{token,status:409});
  await post("view",{slug,version:1,viewer:randomUUID(),visit:randomUUID()},{status:409});
  await post("work",{slug,version:2,work:id()},{status:404});
  const viewer=randomUUID(),visit=randomUUID(),secondVisit=randomUUID();
  // Two tabs may acknowledge the same page in A, B, A order. Storing
  // just the most recent visit for this browser would double-count A.
  for(const entry of [[viewer,visit],[viewer,visit],[viewer,secondVisit],[viewer,visit]])
    await post("view",{slug,version:2,viewer:entry[0],visit:entry[1]});
  const midway=(await post("stats",{slug},{token})).data;
  assert.deepEqual([midway.visitors,midway.views],[1,2]);
  await post("view",{slug,version:2,viewer:randomUUID(),visit:randomUUID()});
  const work=a.gallery.works[0].id;
  await post("work",{slug,version:2,work});
  const {data:counts}=await post("stats",{slug},{token});
  assert.equal(counts.visitors,2);assert.equal(counts.views,3);
  assert.deepEqual(counts.works,{[work]:1});
  const at=first.data.expiresAt;
  for(const op of ["check","open","view","work"]) await post(op,{slug},{at,status:410});
  const ended=await post("stats",{slug},{token,at});
  assert.equal(ended.data.status,"expired");
  assert.equal(ended.data.views,3);
  await post("publish",modify(a,2),{token,at,status:409});
});

test("密码保护原文和分段图片，换版令旧访问凭据失效，撤回清理媒体",async t=>{
  const {post,connect,env,image}=cloud(t);
  const token=await connect();
  const item=material(),{slug}=item;
  const avatar=id(),coverId=id(),password="demo-pass-123";
  Object.assign(item.gallery,{avatar,private:"隐藏",notes:["私人笔记"]});
  Object.assign(item.gallery.works[0],{cover:coverId,privateUrl:"私密链接",notes:["引用"],images:[coverId]});
  item.images={[avatar]:portrait.toString("base64"),[coverId]:cover.toString("base64")};
  item.password=password;
  const created=await post("publish",item,{token});
  assert.equal(created.data.protected,true);
  assert.equal(env.BUCKET.size,1);
  await post("check",{slug},{status:401});
  const blocked=await post("open",{slug},{status:401});
  assert.equal(blocked.data.locked,true);
  assert.ok(!blocked.data.gallery);
  await image(slug,coverId,1,null,404);
  await post("open",{slug,password:"incorrect"},{status:403});
  const unlocked=await post("open",{slug,password});
  const grant=unlocked.headers.get("set-cookie");
  for(const flag of ["HttpOnly","Secure","SameSite=Strict","Path=/api/v1"]) assert.ok(grant.includes(flag));
  const cookie=grant.split(";")[0];
  assert.doesNotMatch(JSON.stringify(unlocked.data),/私密|私人|隐藏|引用|grant|verifier|token|password/);
  assert.deepEqual((await post("check",{slug},{cookie})).data,{version:1});
  assert.deepEqual(await image(slug,avatar,1,cookie,200),portrait);
  assert.deepEqual(await image(slug,coverId,1,cookie,200),cover);
  await image(slug,id(),1,cookie,404);
  const next=modify(item,1,{password:undefined});
  await post("publish",next,{token});
  assert.equal(env.BUCKET.size,1);
  await post("open",{slug},{cookie,status:401});
  await image(slug,coverId,2,cookie,404);
  const second=await post("open",{slug,password});
  const fresh=second.headers.get("set-cookie").split(";")[0];
  await image(slug,coverId,1,fresh,404);
  assert.deepEqual(await image(slug,coverId,2,fresh,200),cover);
  const remove={slug,requestId:randomUUID(),version:2};
  const end=await post("revoke",remove,{token});
  assert.equal(end.data.status,"revoked");
  assert.deepEqual((await post("revoke",remove,{token})).data,end.data);
  assert.equal(env.BUCKET.size,0);
  await post("check",{slug},{cookie:fresh,status:410});
  await image(slug,avatar,2,fresh,410);
  const saved=await env.DB.prepare("SELECT content,grant,object,verifier FROM xs_links WHERE slug=?").bind(slug).first();
  assert.deepEqual(saved,{content:"{}",grant:"",object:"",verifier:""});
});

test("拒绝不公开的地址、无引用或格式不符的图片与超量作品",async t=>{
  const {post,connect,env}=cloud(t);
  const token=await connect();
  for(const change of [
    a=>{a.gallery.works[0].url="http://127.0.0.1:4493/private"},
    a=>{a.gallery.sites=["https://name:secret@portfolio.example.org/"]},
    a=>{a.images[id()]=cover.toString("base64")},
    a=>{const key=id();a.gallery.avatar=key;a.images[key]="bad-image"},
    a=>{a.gallery.works.push({...a.gallery.works[0]})},
    a=>{a.gallery.works=Array.from({length:41},()=>({...a.gallery.works[0],id:id()}))},
  ]) {
    const a=material();change(a);
    await post("publish",a,{token,status:400});
  }
  assert.equal(env.BUCKET.size,0);
  assert.equal((await env.DB.prepare("SELECT count(*) AS n FROM xs_links").first()).n,0);
});

test("同版本并发只接受一次提交，过期图片不可读取并在清理时删除",async t=>{
  const {post,connect,env,image,now}=cloud(t);
  const token=await connect(),a=material(),{slug}=a,key=id();
  a.gallery.avatar=key;a.images={[key]:portrait.toString("base64")};
  await post("publish",a,{token});
  const candidates=["版本 A","版本 B"].map(title=>modify(a,1,{gallery:{...a.gallery,title}}));
  const results=await Promise.all(candidates.map(data=>post("publish",data,{token,status:[200,409]})));
  assert.deepEqual(results.map(v=>v.status).sort(),[200,409]);
  const winner=candidates[results.findIndex(v=>v.status===200)];
  const {data:opened}=await post("open",{slug});
  assert.equal(opened.gallery.title,winner.gallery.title);
  assert.equal(opened.version,2);
  assert.deepEqual(await image(slug,key,2,null,200),portrait);
  const at=now+7*day;
  await image(slug,key,2,null,410,at);
  await post("open",{slug},{at,status:410});
  assert.equal(env.BUCKET.size,0);
});

test("已停用设备无法访问管理操作，创作者仍可从控制台撤回",async t=>{
  const {post,connect,env}=cloud(t);
  const token=await connect(),a=material(),{slug}=a;
  await post("publish",a,{token});
  await env.DB.prepare("UPDATE xs_devices SET disabled=1").run();
  const action={slug,requestId:randomUUID(),version:1};
  await post("stats",{slug},{token,status:401});
  await post("publish",modify(a,1),{token,status:401});
  await post("revoke",action,{token,status:401});
  await post("withdraw",action,{identity:owner});
  await post("open",{slug},{status:410});
});

test("桌面连接真实云端处理器，发图、访客计数、自动更新、收紧公开范围及离线对账",async t=>{
  const {post,issue,image,env}=cloud(t);
  const db=await openDatabase(":memory:");
  const localID="local-creator";
  const work=label=>({id:randomUUID(),title:label,live:true,images:[],notes:["私有引用"],privateUrl:"私密地址",sections:[]});
  const state={name:"作者",bio:"作者简介",publicFields:["name","bio"],avatar:"",theme:"iris",
    works:[{...work("第一件"),cover:"jpg-a"},work("第二件"),work("不分享的展品")],sites:[],publicSites:[],
    drafts:[{title:"草稿"}],notes:{m:[{text:"笔记正文"}],q:[]}};
  const workIds=state.works.slice(0,2).map(w=>w.id);
  const insert=db.prepare("INSERT INTO users(id,login,rev,kind,state) VALUES(?,?,1,'account',?)");
  insert.run(localID,"studio",JSON.stringify(state));
  db.prepare("INSERT INTO media VALUES(?,?,?)").run("jpg-a",localID,cover);
  const read=id=>{
    const row=db.prepare("SELECT state,rev FROM users WHERE id=?").get(id);
    return row && {rev:row.rev,state:JSON.parse(row.state)};
  };
  let loseReceipt=true;
  const calls=[];
  const desktop=createShares({db,origin,read,project:s=>s,
    fetch:async(url,init)=>{
      assert.ok(url.startsWith(base));
      calls.push(url.slice(base.length));
      const result=await handle(new Request(url,init),env);
      if(loseReceipt && url===base+"publish" && result.ok) {
        loseReceipt=false;
        throw Error("本次响应中断");
      }
      return result;
    }});
  t.after(()=>{desktop.close();db.close()});
  const send=(op,data={})=>desktop.handle({op,...data},{owner:localID,active:()=>true});
  function edit(mutate) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const {state}=read(localID);
      mutate(state);
      db.prepare("UPDATE users SET state=?,rev=rev+1 WHERE id=?").run(JSON.stringify(state),localID);
      desktop.changed(localID);
      db.exec("COMMIT");
    } catch(error) {db.exec("ROLLBACK");throw error}
  }
  async function confirmed(version,status) {
    for(let n=0;n<200;n++) {
      const [record]=(await send("list")).links;
      if(record.version===version && record.status===status) return record;
      if(record.error) assert.fail(record.error);
      await delay(5);
    }
    assert.fail("未等到版本 "+version+" 的 "+status+" 回执");
  }
  const startup=await send("connect",{code:await issue()});
  assert.equal(startup.connected,true);
  const password="sample-123";
  const created=await send("create",{title:"影像档案",requestId:randomUUID(),rev:1,days:7,password,workIds,
    fields:["name"],sites:[],auto:true});
  const {slug}=created;
  assert.equal(created.links[0].status,"failed");
  const ack=await send("retry",{slug,version:0});
  assert.equal(ack.links[0].status,"live");
  assert.equal(ack.links[0].protected,true);
  assert.deepEqual(calls,["connect","publish","stats"]);
  assert.equal((await post("overview",{},{identity:owner})).data.links[0].total,2);
  await post("open",{slug},{status:401});
  const shown=await post("open",{slug,password});
  const cookie=shown.headers.get("set-cookie").split(";")[0];
  const gallery=shown.data.gallery;
  assert.equal(gallery.name,"作者");
  assert.equal(gallery.bio,"");
  assert.deepEqual(gallery.works.map(w=>w.title),["第一件","第二件"]);
  assert.doesNotMatch(JSON.stringify(gallery),/草稿|私有|私密|笔记|不分享|local-creator|jpg-a/);
  assert.ok(!workIds.some(id=>JSON.stringify(gallery).includes(id)));
  assert.deepEqual(await image(slug,gallery.works[0].cover,1,cookie,200),cover);
  await post("view",{slug,version:1,viewer:randomUUID(),visit:randomUUID()},{cookie});
  await post("work",{slug,version:1,work:gallery.works[0].id},{cookie});
  const stats=await send("stats",{slug});
  assert.deepEqual(stats,{visitors:1,views:1,works:{[workIds[0]]:1,[workIds[1]]:0}});
  edit(s=>{s.works[0].title="第一件修订";s.works.push(work("未勾选的新作品"));s.publicFields.push("skills")});
  const revised=await confirmed(2,"live");
  assert.equal(revised.expiresAt,ack.links[0].expiresAt);
  await post("check",{slug},{cookie,status:401});
  const updated=await post("open",{slug,password});
  assert.deepEqual(updated.data.gallery.works.map(w=>w.title),["第一件修订","第二件"]);
  assert.equal(updated.data.gallery.works[0].id,gallery.works[0].id);
  assert.deepEqual(await send("stats",{slug}),stats);
  edit(s=>{s.publicFields=[];s.works[0].live=false});
  const narrowed=await confirmed(3,"live");
  assert.deepEqual(narrowed.workIds,[workIds[1]]);
  assert.deepEqual(narrowed.fields,[]);
  const reduced=await post("open",{slug,password});
  assert.equal(reduced.data.gallery.name,"");
  assert.deepEqual(reduced.data.gallery.works.map(w=>w.title),["第二件"]);
  assert.equal(env.BUCKET.size,0);
  edit(s=>{s.works[1].live=false});
  await confirmed(4,"revoked");
  await post("open",{slug,password},{status:410});
  assert.deepEqual((await post("overview",{},{identity:owner})).data.links,[]);
  const end=await send("stats",{slug});
  assert.equal(end.visitors,1);
  assert.equal(end.views,1);
  edit(s=>{s.works[1].live=true});
  const next=await send("create",{workIds:[workIds[1]],days:7});
  const otherSlug=next.slug;
  await post("withdraw",{slug:otherSlug,version:1,requestId:randomUUID()},{identity:owner});
  assert.equal((await send("list")).links[0].status,"live");
  assert.equal((await send("refresh")).links[0].status,"revoked");
  assert.equal((await send("disconnect")).connected,false);
});
