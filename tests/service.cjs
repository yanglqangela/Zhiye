"use strict";
// Load the actual session/queue code with an isolated module cache. Copy no
// installed data, browser state, credentials or provider configuration.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {setImmediate:tick}=require("node:timers/promises");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"folio-b11-check-"));
const installed=path.resolve(__dirname,"../src");
for(const file of ["analysis.cjs","provider.cjs","discovery.cjs","event-window.cjs","bm25.js","disclosure.cjs","relations.cjs","local-evidence.cjs","event-state.cjs"]){
 const source=["provider.cjs","analysis.cjs"].includes(file)?installed:path.resolve(__dirname,"../src");
 fs.copyFileSync(path.join(source,file),path.join(dir,file));
}
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const transport=require(path.join(dir,"provider.cjs"));
const calls=[];
let reply;
// Replace the only outbound function BEFORE loading the queue. Capture the
// complete provider payload; no real socket, model or secret is involved.
transport.request=async (c,messages,signal)=>{
 const payload=structuredClone(transport.payload(c.provider,c.model,messages));
 const body=JSON.parse(payload.messages[1].content);
 calls.push({payload,body});
 return reply(body,signal);
};
const A=require(path.join(dir,"analysis.cjs"));
const D=require(path.join(dir,"discovery.cjs"));
const owner="demo",generation="offline",ctx={owner,generation,active:()=>true};
const earlier="青禾仓库屋顶漏水导致地面积水。",later="青禾仓库屋顶漏水已修复，复测正常。";
const notes=(old,text)=>[{id:"o",text:old,title:"不进入请求的标题",timestamp:1},
 {id:"i",text,title:"另一个标题",timestamp:2}];
const noRelation=({ref})=>({ref,relation:"none"});
const deny=()=>{throw Error("network")};
function fixture(t,items,excluded=[]){
 calls.length=0;reply=noRelation;
 let state={notes:{m:items,drafts:[{text:"草稿中的青禾仓库屋顶漏水"}]},works:[]};
 A.changed(state,null,true);
 for(const id of excluded)A.exclude(state,id);
 const service=A.service({read:()=>structuredClone(state),write:(who,s,prior)=>{
  assert.equal(who,owner);assert.equal(prior,JSON.stringify(state));state=structuredClone(s);
 }});
 t.after(()=>service.close());
 let grant="";
 const action=async (op,args={})=>{
  const result=await service.handle({grant,op,...args},ctx);
  if(result.grant!==undefined)grant=result.grant;
  return result;
 };
 const config={provider:"openai",model:"offline-mock"};
 const detail=()=>action("detail",{note:"i",brief:true});
 const trigger=async (op="analyze")=>{
  const {version}=await detail();
  await action(op,{note:"i",version,whole:true,confirm:true});
  await tick();
  return detail();
 };
 return {action,detail,trigger,state:()=>state,configure:()=>action("configure",{...config,key:"offline-placeholder"}),
  allow:()=>action("allow",{...config,confirm:true}),
  save:(id,text)=>{
   const prior=structuredClone(state);
   state.notes.m.find(n=>n.id===id).text=text;
   service.committed(owner,generation,A.changed(state,prior));
  }};
}
const cases=[
 ["明早例会挪至南楼","上午会议材料已提交"],
 ["部门周报明天发给组长","通知大家周末开会"],
 ["下班后帮我去取件","财务部已经收到报销申请"],
 ["下午约了面试","🔔下周采购预算要交给部门"],
 ["供应商交流会议改为线上","明天记得买牛奶"],
 ["小组晨会已经结束","今年的工资单已经寄出"]
];
for(const [i,[one,two]] of cases.entries())test("首发、两次重试、确认单问 "+(i+1),async t=>{
 const old=i%2?earlier+two+"。":two+"，"+earlier;
 const text=i%2?one+"，"+later:later+one+"。";
 const f=fixture(t,[...notes(old,"初始资料"),{id:"z",text:"排除项青禾仓库屋顶漏水故障"}],["z"]);
 await f.configure();await f.allow();reply=deny;
 f.save("i",text);await tick();
 assert.equal((await f.detail()).result?.retry,true);
 assert.equal((await f.trigger("retry")).result?.retry,true);
 reply=noRelation;
 assert.equal((await f.trigger("retry")).result?.retry,false);
 await assert.rejects(f.trigger("retry"));
 assert.equal(calls.length,3);
 const first=calls[0];
 assert.deepEqual(first.body,{ref:first.body.ref,left:later,right:earlier});
 for(const c of calls)assert.deepEqual(c,first);
 const question="青禾仓库屋顶漏水的情况如何？";
 const prev=await f.action("preview",{text:question});
 assert.equal(calls.length,3);
 assert.deepEqual(prev.parts.map(p=>p.text).sort(),[later,earlier].sort());
 for(const p of prev.parts){
  assert.equal((p.id==="o"?old:text).slice(p.start,p.start+p.text.length),p.text);
 }
 reply=()=>({answer:"参见原文",citations:[1]});
 const answer=await f.action("answer",{token:prev.token,indices:[0,1],confirm:true});
 assert.equal(calls.length,4);
 assert.deepEqual(calls[3].body,{question,sources:prev.parts.map((p,j)=>({number:j+1,text:p.text}))});
 assert.equal((await f.action("source",{source:answer.sources[0]})).note,prev.parts[0].id);
 assert.equal(f.state().insights.usage.length,4);
 for(const c of calls){
  const raw=JSON.stringify(c.payload);
  for(const token of [one,two,"草稿中的","排除项","标题","offline-placeholder"])assert(!raw.includes(token));
 }
});
test("未授权、重试撤权、预览后改文",async t=>{
 const f=fixture(t,notes(earlier,later));
 await f.configure();
 await assert.rejects(f.trigger());
 assert.equal(calls.length,0);
 await f.allow();reply=deny;
 await f.trigger();assert.equal(calls.length,1);
 await f.action("pause");await assert.rejects(f.trigger("retry"));
 await f.allow();await assert.rejects(f.trigger("retry"));
 const prev=await f.action("preview",{text:"青禾仓库屋顶漏水"});
 assert.equal(prev.parts.length,2);
 f.save("o","这篇仅限本地。"+earlier);
 await assert.rejects(f.action("answer",{token:prev.token,indices:[0,1],confirm:true}));
 assert.equal(calls.length,1);
});
test("变更候选后旧重试不能重新选段",async t=>{
 const f=fixture(t,notes(earlier,later));await f.configure();await f.allow();reply=deny;
 await f.trigger();assert.equal(calls.length,1);
 f.save("o","改动后仅限内部。"+earlier);
 await assert.rejects(f.trigger("retry"));
 await tick();assert.equal(calls.length,1);
});
test("暂停后不采用在途回复",async t=>{
 const f=fixture(t,notes(earlier,later));await f.configure();await f.allow();
 let finish,signal;
 reply=(body,s)=>new Promise(resolve=>{signal=s;finish=()=>resolve(noRelation(body))});
 await f.trigger();
 assert.equal(calls.length,1);
 await f.action("pause");assert(signal.aborted);finish();await tick();
 assert.equal(f.state().insights.edges.length,0);
 assert(!f.state().insights.seen[0].finished);
});
test("屏蔽单篇及其原句副本，保留正常文稿",async t=>{
 const f=fixture(t,[...notes(earlier,later),{id:"z",text:earlier}],["z"]);
 await f.configure();await f.allow();await f.trigger();
 const prev=await f.action("preview",{text:"青禾仓库屋顶漏水"});
 assert.deepEqual(prev.parts.map(p=>p.id),["i"]);
 assert.equal(calls.length,0);
 assert.equal(D.privateSkip({text:"仅限本机。"+earlier}),true);
});

// Added after the final selector freeze. Each example has two independent
// sources, an unrelated insertion and a new session. Use the returned
// wire payload directly; no calls to the program's selection helpers.
const fresh=[
 ["南塘驿站售票机","南塘驿站售票机打印时总是卡纸。","南塘驿站售票机换了纸辊，试印十次没有再卡纸。"],
 ["晚风画板缩放","晚风画板缩放时屏幕闪烁。","晚风画板缩放的闪烁问题已修复，实测正常。"],
 ["秋谷餐厅订座","秋谷餐厅订座原来只能打电话。","秋谷餐厅订座改为网站预约，电话渠道仍然保留。"],
 ["荷塘花园喷头","荷塘花园喷头漏水。","荷塘花园喷头已修复，第二天又漏水。"],
 ["海岬电子钟","海岬电子钟显示的时间总是慢一分钟。","海岬电子钟重新校时后，复测三次都正常。"]
];
// These four and the following two memos were introduced only after the
// retained-channel fix. Keep them identifiable in the test log.
fresh.push(
 ["春晓剧社购票","春晓剧社购票一直使用纸质票。","春晓剧社购票已改用电子票，纸质渠道继续受理。"],
 ["灵犀输入法切换","灵犀输入法切换英文时经常卡住。","灵犀输入法切换英文的问题已修复，复测通过。"],
 ["夏野温控器","夏野温控器每晚八点自动关机。","夏野温控器更换了电源，第二天又自动关机。"],
 ["滨河大厅门禁","滨河大厅门禁无法识别访客卡。","滨河大厅门禁升级后复测正常。"]
);
const inserts=[
 ["🗒️工会的会议时间改在午间","下班后去拿票"],
 ["值班护士的病假单已归档","个人微信名另存了"],
 ["办公室新钥匙周末再去领","午后提醒我缴停车费"],
 ["临时授权码是演示字符","展馆的财务部明天搬家"]
];
inserts.push(["出差行程移到月底","紧急联系人资料本周更新"],["🔔明天记得带纸笔","周末家人要去医院"]);
for(const [i,[query,old,current]] of fresh.entries())for(const [j,[x,y]] of inserts.entries()){
 test("冻结后新场景 "+i+"-"+j,async t=>{
  const f=fixture(t,notes(j%2?old+x+"。":x+"，"+old,"尚未编辑"));
  await f.configure();await f.allow();
  f.save("i",j%2?y+"，"+current:current+"\r\n"+y+"。");await tick();
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].body,{ref:calls[0].body.ref,left:current,right:old});
  const preview=await f.action("preview",{text:query});
  assert.equal(preview.parts.length,2);
  reply=()=>({answer:"依照所选来源核对",citations:[1]});
  await f.action("answer",{token:preview.token,indices:[0,1],confirm:true});
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].body.sources.map(p=>p.text).sort(),[current,old].sort());
 });
}

// One-shot audit on a distinct set after all implementation fixes.
const auditEvents=[
 ["北辰日报打印","北辰日报打印出来的表格错位。","北辰日报打印模块升级后复测正常。"],
 ["林海车库照明","林海车库照明开关失灵。","林海车库照明开关更换后恢复正常。"],
 ["晨露文档保存","晨露文档保存后内容丢失。","晨露文档保存的问题修复后，复测通过。"],
 ["海棠物流自提柜","海棠物流自提柜的触摸屏卡死。","海棠物流自提柜的触摸屏已经修复，实际使用正常。"]
];
const auditMemos=[
 ["活动室明天开会","员工名单交到行政处"],
 ["外婆的化验单已拿到","家里人的体检改在月底"],
 ["🔖电话会议挪到下午","月底先结清报销款"]
];
for(const [i,[q,b,a]] of auditEvents.entries())for(const [j,[p,r]] of auditMemos.entries()){
 test("最终独立检查 "+i+"-"+j,async t=>{
  const f=fixture(t,notes(p+"，"+b,"初稿"));
  await f.configure();await f.allow();
  f.save("i",r+"，"+a);await tick();
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].body,{ref:calls[0].body.ref,left:a,right:b});
  const prev=await f.action("preview",{text:q});
  reply=()=>({answer:"请核对原文",citations:[1]});
  await f.action("answer",{token:prev.token,indices:[0,1],confirm:true});
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].body.sources.map(s=>s.text).sort(),[a,b].sort());
 });
}

test("兼容地址只能走公网 HTTPS，模型目录不带正文，模型选择与实际聊天使用同一地址",async t=>{
 const api=require("../src/provider.cjs"),{Readable}=require("node:stream"),{EventEmitter}=require("node:events");
 for(const url of ["http://api.example.org","https://localhost","https://[::1]/v1","https://127.1",
  "https://user@api.example.org","https://api.example.org/?key=a","https://api.example.org/%2f","https://api.example.org/a/../b"])
  assert.throws(()=>api.destination("custom",url));
 for(const ip of ["127.0.0.1","::1","192.168.1.2","169.254.169.254","10.0.0.2","100.64.1.3","::ffff:127.0.0.1","fc00::2","2002::1"])
  assert.equal(api.publicIP(ip),false);
 const root="https://api.example.org/proxy/v1",key="catalog-private-45";
 for(const path of ["","/","/models","/chat/completions/"])assert.equal(api.destination("custom",root+path).url,root+"/chat/completions");
 const sent=[];
 let code=200;
 t.mock.method(require("node:https"),"request",(url,options,cb)=>{
  const request=new EventEmitter();
  request.end=body=>{
   sent.push({url,options,body});
   const json=body?{choices:[{index:0,finish_reason:"stop",message:{role:"assistant",content:'{"ok":true}'}}]}:
    {data:[{id:"team/foo-3"},{id:"team/foo-3"},{id:"text-embedding-3-large"},{id:key.toUpperCase()},
     {id:"only-image",architecture:{output_modalities:["image"]}},{id:"<b>unsafe</b>"},"team/foo-12"]};
   const res=Readable.from([Buffer.from(JSON.stringify(json))]);res.statusCode=code;cb(res);
  };
  return request;
 });
 const config={provider:"custom",url:root+"/chat/completions",key,model:"team/foo-3"},signal=new AbortController().signal;
 assert.deepEqual(await api.listModels(config,signal),["team/foo-3","team/foo-12"]);
 const get=sent[0];
 assert.equal(get.url,root+"/models");assert.equal(get.body,undefined);assert.equal(get.options.method,"GET");
 assert.deepEqual(get.options.headers,{Authorization:"Bearer "+key,Accept:"application/json"});
 t.mock.method(require("node:dns"),"lookup",(_,opts,cb)=>cb(null,[{address:"1.1.1.1",family:4},{address:"10.0.0.1",family:4}]));
 get.options.lookup("api.example.org",{all:true},err=>assert.equal(err.message,"address"));
 assert.deepEqual(await api.request(config,[{role:"user",content:"固定测试消息"}],signal),{ok:true});
 assert.equal(sent[1].url,config.url);assert.equal(sent[1].options.method,"POST");
 assert.equal(JSON.parse(sent[1].body).model,config.model);
 code=302;await assert.rejects(api.listModels(config,signal),/provider/);assert.equal(sent.length,3);
 code=404;await assert.rejects(api.listModels(config,signal),/unsupported/);
});
test("获取模型与保存分离，跨地址不可沿用密钥，无效编辑和查列表都不撤销旧授权",async t=>{
 const f=fixture(t,notes(earlier,later)),requests=[];
 const config={provider:"custom",baseURL:"https://api.example.org/v1",key:"test-sample-private",model:"foo-chat"};
 const lookup={provider:"custom",baseURL:config.baseURL,confirm:true,reuseKey:true};
 t.mock.method(transport,"listModels",async c=>{requests.push({...c});return ["chat-3"]});
 await assert.rejects(f.action("models",config),/确认/);
 const result=await f.action("models",{...config,confirm:true});
 assert.deepEqual(result,{models:["chat-3"]});
 assert.equal((await f.action("state")).configured,false);
 const saved=await f.action("configure",config);
 assert.equal(saved.auto,false);assert.equal(saved.providers.custom.name,"api.example.org");
 assert(!JSON.stringify(saved).includes(config.key));assert.equal(calls.length,0);
 const enabled=await f.action("allow",{...lookup,model:config.model,mode:"external"});
 assert.equal(enabled.auto,true);
 await f.action("models",lookup);
 for(const change of [{provider:"openai"},{baseURL:"https://api.example.org/other"},{baseURL:"https://new.example.org/v1"}]){
  await assert.rejects(f.action("models",{...lookup,...change}),/地址或服务商/);
  await assert.rejects(f.action("configure",{...lookup,...change,model:"foo-chat"}),/地址或服务商/);
 }
 assert.equal(requests.length,2);
 assert.deepEqual(requests[1],{provider:"custom",url:config.baseURL+"/chat/completions",key:config.key});
 assert.equal((await f.action("state")).auto,true);
 const changed=await f.action("configure",{...lookup,model:"chat-3"});
 assert.equal(changed.auto,false);assert.notEqual(changed.grant,enabled.grant);
 assert(!JSON.stringify(f.state()).includes(config.key));
});
test("撤销配置会取消仍在途的模型列表请求，不展示过期结果",async t=>{
 const f=fixture(t,notes(earlier,later));await f.configure();
 let finish,signal;
 t.mock.method(transport,"listModels",async(c,s)=>{signal=s;return new Promise(ok=>{finish=ok})});
 const pending=f.action("models",{reuseKey:true,provider:"openai",confirm:true});
 await tick();await f.action("forget");
 assert.equal(signal.aborted,true);finish(["late-result"]);
 await assert.rejects(pending,/已变更|中止/);
});
