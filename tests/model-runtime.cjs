"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const dir=path.resolve(__dirname,"../models");
const expected=["encoder.onnx","entailment.onnx","judgment.onnx"];
test("三模型按需加载，排除篇目不触发推断，撤权和本地网络边界有效",async t=>{
 const net=require("node:net"),http=require("node:http"),https=require("node:https");
 const manifest=require("../models/artifacts.json");
 assert.deepEqual(Object.keys(manifest).sort(),[...expected,"vocab.txt"]);
 const loaded=[],read=fs.readFileSync;
 t.mock.method(fs,"readFileSync",function(file,...args){
  if(typeof file==="string"&&file.endsWith(".onnx")){
   assert.equal(path.dirname(file),dir);
   loaded.push(path.basename(file));
  }
  return read.call(this,file,...args);
 });
 let outbound=0;
 const blocked=()=>{outbound++;throw Error("Local inference attempted network I/O")};
 t.mock.method(globalThis,"fetch",blocked);
 t.mock.method(net.Socket.prototype,"connect",blocked);
 for(const api of [http,https]){
  t.mock.method(api,"request",blocked);
  t.mock.method(api,"get",blocked);
 }
 const S=require("../src/semantic.cjs");
 const old={id:"o",text:"展馆投影仪每次放到十分钟就自动关机，至少要能放满一小时。"};
 const now={id:"n",text:"展馆的投影仪换了散热器。连续放完一场九十分钟的电影。"};
 const cache=new Map();
 const skip=await S.index([{...old,denied:true},{...old,sample:true},{...old,tags:["私密草稿"]}],{cache});
 assert.deepEqual((await skip(now)).edges,[]);
 assert.equal(cache.size,0);assert.deepEqual(loaded,[]);
 let active=true;
 const find=await S.index([old],{cache,valid:()=>active});
 assert.deepEqual(loaded,["encoder.onnx"]);
 for(let i=0;i<2;i++){
  const {top3}=await find(now);
  assert.deepEqual(top3,["o"]);
  assert.deepEqual([...loaded].sort(),expected);
 }
 active=false;
 await assert.rejects(find(now),/权限已变化/);
 assert.equal(outbound,0);
});

test("旁事隔离发生在建索引和模型输入前，诊断不保留完整笔记",async t=>{
 const S=require("../src/semantic.cjs"),D=require("../src/discovery.cjs");
 const encoder=require("../src/encoder.cjs"),bm=require("../src/bm25.js");
 const {createHash}=require("node:crypto");
 const markers=["赤陶汀兰","风铃梅雨","冷杉湖畔","沙丘竹帘"];
 const check=s=>{
  const compact=s.normalize("NFKC").replace(/[\p{Cf}\s]/gu,"");
  for(const marker of markers)assert(!compact.includes(marker),"隔离段落进入了处理流程");
 };
 const calls=new Set();
 for(const key of ["embed","judge","entail"]){
  const original=encoder[key];
  t.mock.method(encoder,key,function(rows,...args){
   for(const s of key==="embed"?rows.map(p=>p.text):rows.flat())check(s);
   if(rows.length)calls.add(key);
   return original(rows,...args);
  });
 }
 const index=bm.buildIndex,search=bm.search;
 t.mock.method(bm,"buildIndex",(rows,...args)=>{
  for(const p of rows)check(p.text);
  return index(rows,...args);
 });
 t.mock.method(bm,"search",(idx,q,...args)=>{check(q);return search(idx,q,...args)});
 const prior="展馆投影仪每次放到十分钟就自动关机，至少要能放满一小时。";
 const current="展馆的投影仪换了散热器。连续放完一场九十分钟的电影。";
 const old={id:"a",text:"盒子放在赤陶汀兰。\r\n\r\n"+prior+"\n另记，借条落款风铃梅雨。"};
 const now={id:"b",text:"代\u200b号叫冷杉湖畔。\n"+current+"\n\n相册印着沙丘竹帘。"};
 const cache=new Map();
 for(const item of [old,now]){
  const pieces=S.pieces(item);
  assert(pieces.length);
  for(const p of pieces){
   check(p.text);
   assert.equal(item.text.slice(p.start,p.end),p.text);
  }
 }
 const local=await S.index([old],{cache});
 const out=await local(now,undefined,true);
 assert.deepEqual(out.top3,[old.id]);
 assert.deepEqual(calls,new Set(["embed","judge","entail"]));
 assert.deepEqual(out.results[0].o,{id:"a"});
 check(JSON.stringify(out));
 assert(!("vec" in out.results[0].a));
 check(JSON.stringify(D.plan(D.index([old]),now).requests));
 for(const item of [old,now])for(const s of item.text.split(/\r?\n/u)){
  if(markers.some(m=>s.includes(m)))assert(!cache.has(createHash("sha256").update(s).digest("hex")));
 }
 const start=now.text.indexOf("沙丘");
 assert.deepEqual((await local(now,[start])).top3,[]);
});

test("滤去弱候选后，同批复核唯一目标的两个方向，结果方向保持从新到旧",async t=>{
 const S=require("../src/semantic.cjs"),net=require("../src/encoder.cjs");
 const original=net.entail,reads=[];
 t.mock.method(net,"entail",async rows=>{
  reads.push(rows);
  return original(rows);
 });
 const prior={id:"prior",text:"修订器导出每次都会漏掉末页。"};
 const now={id:"now",text:"修订器的导出功能修复了。试了五次，末页都能正常显示。"};
 const search=await S.index([prior,
  {id:"x",text:"花园里的金盏花在周三早上开了。"},
  {id:"y",text:"路边的那家饭店多了两道新菜。"}]);
 const {top3,edges}=await search(now);
 assert.deepEqual(top3,[prior.id]);
 assert.equal(edges.length,1);
 const [edge]=edges;
 assert.equal(edge.relation,"solves");
 assert.equal(edge.left.id,now.id);
 assert.equal(edge.right.id,prior.id);
 assert.equal(edge.direction,"left_to_right");
 const pairs=reads.find(rows=>rows.some(([a,b])=>a===edge.right.text&&b===edge.left.text));
 assert.deepEqual(pairs,[[edge.right.text,edge.left.text],[edge.left.text,edge.right.text]]);
});

test("API 复核独立授权，明确关联不外发，疑难项只发送合格原句",async t=>{
 const A=require("../src/analysis.cjs"),transport=require("../src/provider.cjs");
 const net=require("../src/encoder.cjs"),S=require("../src/semantic.cjs");
 const delay=require("node:timers/promises").setTimeout;
 const ctx={owner:"test",generation:"new",active:()=>true};
 let state={notes:{m:[]},works:[]},grant="",heavy=0;
 const calls=[];
 const service=A.service({read:()=>structuredClone(state),write:(_,s)=>{state=structuredClone(s)}});
 t.after(()=>service.close());
 t.mock.method(net,"entail",async()=>{heavy++;throw Error("unexpected deep inference")});
 t.mock.method(transport,"request",async(c,messages)=>{
  calls.push(structuredClone(messages));
  if(messages[1].content==="测试连接")return {ok:true};
  const {ref}=JSON.parse(messages[1].content);
  return {ref,relation:"none"};
 });
 const action=async(op,args={})=>{
  const s=await service.handle({op,grant,...args},ctx);
  grant=s.grant;
  return s;
 };
 const config={provider:"deepseek",model:"mock-chat"},key="synthetic-test-secret";
 const allow=()=>action("allow",{...config,confirm:true,mode:"review"});
 const replace=(old,text)=>{
  state.notes.m=[{id:"o",text:old},{id:"n",text}];
  A.changed(state,null,true);
 };
 const run=async()=>{
  const detail=await action("detail",{note:"n",brief:true});
  await action("analyze",{note:"n",version:detail.version,whole:true,confirm:true});
  for(let i=0;i<200;i++){
   const now=await action("detail",{note:"n",brief:true});
   if(!now.busy)return now;
   await delay(10);
  }
  assert.fail("分析未结束");
 };
 replace("松桥书屋借书一直使用纸质借阅卡。","松桥书屋借书已改用电子借阅码，纸质借阅卡正式停用。");
 const setup=await action("configure",{...config,key});
 assert.equal(setup.auto,false);assert.equal(calls.length,0);
 assert(!JSON.stringify(setup).includes(key));
 await assert.rejects(run());
 await assert.rejects(action("testConnection"));
 assert.equal((await action("testConnection",{confirm:true})).auto,false);
 assert.equal(calls.length,1);
 assert(!JSON.stringify(calls).includes("书屋"));
 await action("localMode",{confirm:true,enabled:true});
 await assert.rejects(allow());
 const allowed=await action("allow",{...config,confirm:true,mode:"review",switchLocal:true});
 assert(allowed.review&&allowed.auto&&!allowed.localAuto);
 const easy=await run();
 assert.equal(easy.edges.length,1);assert.equal(easy.edges[0].origin.provider,"local");
 assert.equal(calls.length,1);
 replace("青禾仓库屋顶漏水导致地面积水。","每周五下午画水彩画。");
 await run();assert.equal(calls.length,1);
 const current="青禾仓库屋顶漏水已修复，复测正常。";
 replace("青禾仓库屋顶漏水导致地面积水。",current+"\n\n家用账户口令875014。");
 const res=await run();
 assert.equal(calls.length,2);assert.equal(res.result.batch.sent,1);
 const sent=JSON.parse(calls[1][1].content);
 assert.equal(sent.left,current);assert.equal(sent.right,state.notes.m[0].text);
 assert(!JSON.stringify(calls).includes("875014"));
 assert(!JSON.stringify(state).includes(key));assert.equal(heavy,0);
 const real=S.index;
 const broken=t.mock.method(S,"index",async()=>{throw Error("missing local model")});
 replace("青禾仓库屋顶漏水导致地面积水。",current+"已检查。");
 const unavailable=await run();
 assert.match(unavailable.result.text,/初筛不可用/);assert.equal(calls.length,2);
 broken.mock.restore();
 let start,finish;
 const entered=new Promise(resolve=>{start=resolve}),gate=new Promise(resolve=>{finish=resolve});
 t.mock.method(S,"index",async (...args)=>{start();await gate;return real(...args)});
 const pending=run();
 await entered;
 await action("pause");finish();await pending;
 await delay(25);assert.equal(calls.length,2);
 assert.equal((await action("forget")).configured,false);
});
test("深度推断空闲 90 秒释放，连续使用会重置倒计时",async t=>{
 const net=require("../src/encoder.cjs");
 const {InferenceSession}=require("onnxruntime-node");
 const release=t.mock.method(InferenceSession.prototype,"release");
 const timers=[],set=global.setTimeout,clear=global.clearTimeout;
 t.mock.method(global,"setTimeout",(fn,ms,...args)=>{
  if(ms!==90000)return set(fn,ms,...args);
  const timer={fn,unref(){}};timers.push(timer);return timer;
 });
 t.mock.method(global,"clearTimeout",timer=>{
  if(timers.includes(timer))timer.cancelled=true;
  else clear(timer);
 });
 const pairs=[["书架的背板开裂了。","书架已经换上新背板。"]];
 await net.entail(pairs);await net.entail(pairs);
 assert.equal(timers.length,2);assert(timers[0].cancelled);
 timers[1].fn();await Promise.resolve();
 assert.equal(release.mock.callCount(),1);
 assert.equal((await net.entail(pairs)).length,1);
 timers[2].fn();await Promise.resolve();
});
