"use strict";
// No real network, credentials, media or application database are used.
const test=require("node:test"), assert=require("node:assert/strict");
const {setImmediate:tick}=require("node:timers/promises");
const {randomUUID}=require("node:crypto");
const {openDatabase}=require("../src/maintenance.cjs");
const {createShares}=require("../src/shares.cjs");

const origin="https://share.example.org";
const code="XS-"+"b".repeat(32), token="t".repeat(43), secret="private-access-123";
const site="https://gallery.example.org/";
const work=id=>({id,title:"作品 "+id,description:"作品说明",url:site,live:true,category:"摄影",
  images:[],notes:["私有引用"],privateUrl:"https://private.example.org",likes:123});
const options={title:"摄影选集",workIds:["photo","book"],fields:["name","avatar"],sites:[site],auto:false,days:7};
const response=(body,status=200)=>Response.json(body,{status});
async function fixture(t) {
  const db=await openDatabase(":memory:");
  const state={
    name:"艺名",avatar:"author-photo",bio:"未选中简介",skills:"未公开技能",banner:"note-123",
    publicFields:["name","avatar","bio"],publicSites:[site],sites:[site,"https://secret.example.org/"],
    notes:{m:[{text:"私人笔记"}]},drafts:[{text:"私密草稿"}],
    works:[{...work("photo"),cover:"img-1",images:["img-1","note-12"]},work("book"),work("other"),{...work("hidden"),live:false}],
    theme:"classic",
  };
  for(const owner of ["alice","bob","device"]) {
    db.prepare("INSERT INTO users(id,login,rev,state,kind) VALUES(?,?,1,?,?)")
      .run(owner,owner,JSON.stringify(state),owner==="device"?"device":"account");
  }
  for(const [id,owner] of [["img-1","alice"],["author-photo","alice"],["img-2","bob"],["note-12","alice"]])
    db.prepare("INSERT INTO media VALUES(?,?,?)").run(id,owner,Buffer.from("jpeg-"+id));
  const read=owner=>{
    const row=db.prepare("SELECT state,rev FROM users WHERE id=?").get(owner);
    return row && {rev:row.rev,state:JSON.parse(row.state)};
  };
  const remote=new Map(),calls=[];
  let offline=false,afterCommit=false,pause=null;
  async function fetch(url,init) {
    const op=url.slice(origin.length+"/api/v1/".length);
    const body=JSON.parse(init.body);
    calls.push({op,url,init,body});
    if(offline) throw Error("timeout "+token);
    if(op==="connect") return response({token:body.code===code?token:"z".repeat(43)});
    const old=remote.get(body.slug);
    if(op==="stats") return old?response(old):response({error:"not found"},404);
    if(pause) { const wait=pause; pause=null; await wait }
    if(old?.latestRequestId===body.requestId) return response(old);
    if(body.version!==(old?.version||0)) return response({error:token},409);
    const now=Date.now();
    const meta={slug:body.slug,version:body.version+1,status:op==="publish"?"live":"revoked",
      visitors:3,views:7,works:body.gallery?{[body.gallery.works[0].id]:4}:old?.works||{},
      expiresAt:body.days===undefined?old?.expiresAt||0:body.days?now+body.days*86400000:0,
      protected:body.password===undefined?old?.protected||false:!!body.password,
      latestRequestId:body.requestId,createdAt:old?.createdAt||now,updatedAt:now};
    remote.set(body.slug,meta);
    if(afterCommit) {afterCommit=false;throw Error(token)}
    return response(meta);
  }
  // Deliberately over-broad fixture to verify the independent cloud allowlist.
  const setup=()=>createShares({db,origin,read,fetch,project:(s,id)=>({...s,id})});
  let service=setup();
  t.after(()=>{service.close();db.close()});
  const call=(op,data={},owner="alice",active=()=>true)=>service.handle({op,...data},{owner,active});
  const connect=(owner="alice")=>call("connect",{code:owner==="alice"?code:"c".repeat(32)},owner);
  const create=(overrides={})=>call("create",{...options,...overrides});
  const list=async()=> (await call("list")).links;
  const change=(mutate,rollback=false)=>{
    db.exec("BEGIN IMMEDIATE");
    try {
      const {state}=read("alice");mutate(state);
      db.prepare("UPDATE users SET state=?,rev=rev+1 WHERE id='alice'").run(JSON.stringify(state));
      service.changed("alice");
      db.exec(rollback?"ROLLBACK":"COMMIT");
    } catch(error) {db.exec("ROLLBACK");throw error}
  };
  return {db,read,call,connect,create,list,change,calls,remote,
    pause:wait=>{pause=wait},offline:on=>{offline=on},lostReply:()=>{afterCommit=true},
    restart:()=>{service.close();service=setup()}};
}

test("仅授权本机账号可操作，多账号隔离，密钥和原始身份不进入分享页",async t=>{
  const f=await fixture(t),before=f.read("alice");
  await assert.rejects(f.connect("device"),{status:403});
  await assert.rejects(f.call("list",{},"alice",()=>false),{status:401});
  await assert.rejects(f.create(),{status:403});
  await assert.rejects(f.call("connect",{code:"short"}),{status:400});
  assert.equal(f.calls.length,0);
  await f.connect();
  for(const args of [{workIds:["hidden"]},{workIds:["missing"]},{workIds:[]},{fields:["skills"]},
    {sites:["https://secret.example.org/"]},{password:"short"},{days:5},{rev:0}]) {
    await assert.rejects(f.create(args),error=>[400,409].includes(error.status));
  }
  assert.equal(f.calls.length,1);
  const result=await f.create({password:secret});
  assert.equal(result.links[0].status,"live");
  const link=result.links[0];
  assert.match(link.slug,/^[\w-]{24}$/);
  assert.equal(link.url,origin+"/s/"+link.slug);
  assert.equal(link.version,1);
  assert.equal(link.protected,true);
  const {url,body,init}=f.calls.at(-1);
  assert.equal(url,origin+"/api/v1/publish");
  assert.equal(init.headers.Authorization,"Bearer "+token);
  assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.equal(body.version,0);assert.equal(body.days,7);
  assert.equal(body.password,secret);
  assert.deepEqual(Object.keys(body.gallery).sort(),["title","name","bio","skills","avatar","banner","theme","sites","works"].sort());
  assert.equal(body.gallery.works.length,2);
  assert.equal(body.gallery.name,"艺名");
  assert.equal(body.gallery.bio,"");
  assert.deepEqual(body.gallery.sites,[site]);
  assert.equal(body.gallery.works[0].images[0],body.gallery.works[0].cover);
  assert.equal(Object.keys(body.images).length,2);
  assert.ok(body.images[body.gallery.avatar]);
  assert.match(body.gallery.works[0].id,/^[\w-]{24}$/);
  assert.doesNotMatch(JSON.stringify(body),/alice|私密|私人|私有|未公开|未选中|privateUrl|likes|note-12|author-photo|img-1|secret\.example|private\.example/);
  assert.ok(!JSON.stringify(result).includes(secret) && !JSON.stringify(result).includes(token));
  assert.ok(!JSON.stringify(f.db.prepare("SELECT * FROM share_links").all()).includes(secret));
  assert.deepEqual(f.read("alice"),before);
  const stats=await f.call("stats",{slug:link.slug});
  assert.deepEqual(stats,{visitors:3,views:7,works:{photo:4,book:0}});
  await f.connect("bob");
  assert.deepEqual((await f.call("list",{},"bob")).links,[]);
  for(const op of ["update","revoke","retry","stats"])
    await assert.rejects(f.call(op,{slug:link.slug,version:1},"bob"),{status:404});
  await assert.rejects(f.call("disconnect"),{status:409});
});

test("同一创建请求幂等，多个链接独立映射，修改不重置有效期或访问密码",async t=>{
  const f=await fixture(t);await f.connect();
  const requestId=randomUUID();
  const [a,b]=await Promise.all([f.create({requestId,password:secret}),f.create({requestId,password:secret})]);
  assert.equal(a.slug,b.slug);
  assert.equal((await f.list()).length,1);
  const original=f.calls.at(-1).body;
  const second=await f.create({workIds:["photo"]});
  assert.notEqual(a.slug,second.slug);
  assert.equal(second.links.length,2);
  assert.notEqual(f.calls.at(-1).body.gallery.works[0].id,original.gallery.works[0].id);
  const expiredAt=a.links[0].expiresAt;
  const args={...options,slug:a.slug,version:1,title:"修订",days:undefined};
  const update=await f.call("update",args);
  const updated=update.links.find(l=>l.slug===a.slug);
  assert.equal(updated.version,2);
  assert.equal(updated.expiresAt,expiredAt);
  assert.equal(updated.protected,true);
  const revised=f.calls.at(-1).body;
  assert.ok(!("password" in revised) && !("days" in revised));
  assert.equal(revised.gallery.works[0].id,original.gallery.works[0].id);
  await assert.rejects(f.call("update",args),{status:409});
  const gone=await f.call("revoke",{slug:a.slug,version:2});
  assert.equal(gone.links.find(link=>link.slug===a.slug).status,"revoked");
  assert.equal(gone.links.find(link=>link.slug===second.slug).status,"live");
});

test("手动分享撤展、取消公开时只裁剪已确认快照，恢复权限不自动恢复，撤完即撤回",async t=>{
  const f=await fixture(t);await f.connect();await f.create();
  f.change(s=>{s.works[0].title="未同步改名";s.works[3].live=true;s.name="未确认的新姓名"});
  await tick();
  assert.equal(f.calls.length,2);
  assert.equal((await f.list())[0].changed,true);
  f.change(s=>{s.works[1].live=false;s.publicFields=["name"];s.publicSites=[]});
  await tick();
  const body=f.calls.at(-1).body;
  assert.equal(body.gallery.works.length,1);
  assert.equal(body.gallery.works[0].title,"作品 photo");
  assert.equal(body.gallery.name,"艺名");
  assert.equal(body.gallery.avatar,"");
  assert.deepEqual(body.gallery.sites,[]);
  f.change(s=>{s.works[1].live=true;s.publicFields.push("avatar");s.publicSites.push(site)});
  await tick();
  assert.equal(f.calls.length,3);
  f.change(s=>{s.works.shift()});
  await tick();
  assert.equal(f.calls.at(-1).op,"revoke");
  assert.equal((await f.list())[0].status,"revoked");
});

test("自动同步不扩大选中范围，私密保存和回滚不触发上传，在途撤回优先保留",async t=>{
  const f=await fixture(t);await f.connect();await f.create({auto:true});
  f.change(s=>{s.notes.m.push({text:"私人更新"});s.works[3].live=true;s.publicFields.push("skills")});
  f.change(s=>{s.works[0].title="已回滚"},true);
  await tick();
  assert.equal(f.calls.length,2);
  const gate=Promise.withResolvers();
  f.pause(gate.promise);
  f.change(s=>{s.works[0].title="自动同步";s.works.push(work("new"))});
  await tick();
  const gallery=f.calls.at(-1).body.gallery;
  assert.equal(gallery.works[0].title,"自动同步");
  assert.equal(gallery.works.length,2);
  assert.equal(gallery.skills,"");
  f.change(s=>{s.works=[]});
  await tick();
  gate.resolve();await tick();await tick();
  assert.equal(f.calls.at(-1).op,"revoke");
  assert.equal(f.calls.at(-1).body.version,2);
  assert.equal((await f.list())[0].status,"revoked");
});

test("离线撤回持久化，服务重建后重试；已提交但回复丢失时按 UUID 对账",async t=>{
  const f=await fixture(t);await f.connect();f.lostReply();
  const created=await f.create({password:secret});
  assert.equal(created.links[0].status,"failed");
  const retried=await f.call("retry",{slug:created.slug,version:0});
  assert.equal(retried.links[0].status,"live");
  assert.equal(retried.links[0].protected,true);
  assert.equal(f.calls.filter(v=>v.op==="publish").length,1);
  f.offline(true);
  f.change(s=>{s.works=[]});
  await tick();
  const [offline]=await f.list();
  assert.equal(offline.status,"revoking");
  assert.ok(offline.error && !offline.error.includes(token));
  f.offline(false);f.restart();await tick();await tick();
  assert.equal((await f.list())[0].status,"revoked");
  assert.equal(f.remote.get(created.slug).status,"revoked");
});

test("离线带密码新建不能无密码重发，重输后才允许发布",async t=>{
  const f=await fixture(t);await f.connect();f.offline(true);
  const created=await f.create({password:secret});
  assert.equal(created.links[0].status,"failed");
  assert.ok(!JSON.stringify(f.db.prepare("SELECT * FROM share_links").all()).includes(secret));
  f.offline(false);f.restart();await tick();await tick();
  const [pending]=await f.list();
  assert.equal(pending.status,"failed");
  assert.match(pending.error,/密码/);
  assert.equal(f.remote.size,0);
  const fixed=await f.call("update",{...options,slug:created.slug,version:0,password:secret});
  assert.equal(fixed.links[0].status,"live");
  assert.ok(f.calls.filter(c=>c.op==="publish").every(c=>c.body.password===secret));
});

test("他端抢先修改不能作为本次成功回执，须重新确认后更新，版本冲突仍能撤回",async t=>{
  const f=await fixture(t);await f.connect();
  const {slug}=await f.create({auto:true});
  const other=f.remote.get(slug);
  other.version++;
  other.latestRequestId=randomUUID();
  const stale=await f.call("update",{...options,slug,version:1});
  const [failed]=stale.links;
  assert.equal(failed.status,"failed");
  assert.equal(failed.version,2);
  assert.match(failed.error,/版本/);
  assert.ok(!failed.error.includes(token));
  await assert.rejects(f.call("retry",{slug,version:2}),{status:409});
  const next=await f.call("update",{...options,slug,version:2});
  assert.equal(next.links[0].status,"live");
  assert.equal(next.links[0].version,3);
  f.remote.get(slug).version++;
  f.remote.get(slug).latestRequestId=randomUUID();
  const revoked=await f.call("revoke",{slug,version:3});
  assert.equal(revoked.links[0].status,"revoked");
  assert.equal(f.remote.get(slug).version,5);
});

test("重新输入密码时先查上一笔结果，不能误删本次密码",async t=>{
  const f=await fixture(t);await f.connect();f.offline(true);
  const {slug}=await f.create({password:secret});
  f.offline(false);
  const fixed=await f.call("update",{...options,slug,version:0,password:"re-entered-123"});
  assert.equal(fixed.links[0].status,"live");
  assert.equal(f.calls.at(-1).body.password,"re-entered-123");
  const removed=await f.call("update",{...options,slug,version:1,password:""});
  assert.equal(removed.links[0].protected,false);
  assert.equal(f.calls.at(-1).body.password,"");
});

test("未送达的密码更新不能阻止撤回上次仍在展出的作品",async t=>{
  const f=await fixture(t);await f.connect();
  const {slug}=await f.create();
  f.offline(true);
  const pending=await f.call("update",{...options,workIds:["book"],slug,version:1,password:secret});
  assert.equal(pending.links[0].status,"failed");
  f.offline(false);
  f.change(s=>{s.works[0].live=false});
  await tick();await tick();
  assert.equal((await f.list())[0].status,"revoked");
  assert.equal(f.remote.get(slug).status,"revoked");
});

test("过期后不自动重新发布，允许撤回并断开连接",async t=>{
  const f=await fixture(t);await f.connect();
  const {slug}=await f.create({auto:true});
  f.remote.get(slug).status="expired";
  await f.call("stats",{slug});
  assert.equal((await f.list())[0].status,"expired");
  const sent=f.calls.length;
  f.change(s=>{s.works[0].title="过期后修改"});
  await tick();
  assert.equal(f.calls.length,sent);
  await assert.rejects(f.call("update",{...options,slug,version:1}),{status:409});
  await f.call("revoke",{slug,version:1});
  assert.equal((await f.call("disconnect")).connected,false);
});

test("未授权图片、超量图片不外发，交换凭据时会话失效不落库",async t=>{
  const f=await fixture(t);
  let active=true;
  const connecting=f.call("connect",{code},"alice",()=>active);
  active=false;
  await assert.rejects(connecting,{status:401});
  assert.equal((await f.call("list")).connected,false);
  await f.connect();
  f.change(s=>{s.works[0].cover="img-2"});
  const denied=await f.create();
  assert.equal(denied.links[0].status,"failed");
  assert.match(denied.links[0].error,/图片/);
  f.change(s=>{
    const ids=Array.from({length:65},(_,i)=>"img000-"+i);
    for(const id of ids) f.db.prepare("INSERT INTO media VALUES(?,?,?)").run(id,"alice",Buffer.from("jpeg"));
    s.works[0].images=ids;
    s.works[0].cover="";
  });
  const large=await f.create();
  assert.equal(large.links[0].status,"failed");
  assert.match(large.links[0].error,/64/);
  assert.ok(f.calls.every(c=>c.op==="connect"));
});
