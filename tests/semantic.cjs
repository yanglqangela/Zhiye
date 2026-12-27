"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),D=require("../src/discovery.cjs");
const S=require("../src/semantic.cjs"),f=require("./fixtures/holdout.json");
const clean=s=>s.trim().replace(/[。！？!?；;]$/u,"");
test("两端分开判断旁事，同类物品或邻近日程不能自动成为证据",async()=>{
 const cases=[
  ["歌剧票挺贵。","给外婆录的越剧只剩右耳有声，得把两边都弄响。","耳塞忘在出租车上了。","外婆的越剧重新导了下，左右都有声。","solves"],
  ["","想确认老宋是不是能来我家给九九过周岁。","","老宋回的是“尽量”，九九满周岁那天能不能来还是没准。","topic","调休单还没签。"]
 ];
 for(const [first,old,prefix,current,kind,suffix=""] of cases){
  const a={id:"older",text:first+old+suffix},b={id:"later",text:prefix+current};
  const {edges}=await (await S.index([a]))(b);
  assert.equal(edges.length,1);assert.equal(edges[0].relation,kind);
  assert.equal(edges[0].left.text,current);assert.equal(edges[0].right.text,old);
  assert(D.recordedPair(edges[0],b,a));
 }
});
test("同一条里的费用不能进入换收纳方式的证据，隔离的接手句不能靠推测补齐",async()=>{
 const prior="收藏的电影票根一直夹在蓝色相册里。";
 const v=await S.compare(prior+"缴完了燃气费。","电影票根都进了专用收纳册，蓝相册送人啦。");
 assert.equal(v.relation,"replaces");assert.equal(v.right,prior);
 const old="小谭是小鹿烘焙门店宣传照的御用摄影师。";
 const next="小鹿烘焙不再请小谭拍门店了，宣传照转交店员阿齐，首批已上线。";
 const hidden=await S.compare(old,next);
 assert.equal(hidden.relation,"none");assert.equal(hidden.left+hidden.right,"");
});
test("区分已经动手、结果有效和仅描述看法",async()=>{
 for(const [old,text] of [
  ["小阳台缺一道防猫钻出去的纱网。","给小阳台装了纱网，底下一推就开，猫刚又溜出去了。"],
  ["准备用碎布给小安拼个坐垫。","小安那块拼布坐垫剪好布片了，没开始缝。"],
  ["中秋给两边父母寄茶叶都得赶在节前送到。","中秋的茶叶我爸妈收到了，公婆那份卡在分拨站。"],
  ["看的话剧《停电之夜》让我有点难受，尤其最后那盏灯。","跟阿纯聊到《停电之夜》谢幕前的灯，她倒觉得很温暖。"],
  ["自制酸梅汤每锅都放一点陈皮。","今天熬酸梅汤忘放陈皮，喝着果然少点香味。"]
 ]){
  const r=await S.compare(old,text);
  assert.ok(["none","topic"].includes(r.relation),text+" / "+r.relation);
 }
});
test("相同症状和部分重合的编号不能绕过事项识别",async()=>{
 for(const [old,text] of [
  ["车位B17头顶水泥掉渣，催物管把松动处处理干净。","车位Ｂ７１上头水泥松动，物业来铲干净了。"],
  ["客厅挂钟每天慢五分钟。","厨房那个小计时器每天慢五分钟，换电池后好了。"],
  ["录菜谱的视频导出后，最后十秒总是黑屏。","导出的婚礼视频末尾十秒黑屏，重做后正常了。"]
 ]){
  const v=await S.compare(old,text);
  assert.equal(v.relation,"none",text);assert.equal(v.left+v.right,"");
 }
 const same=await S.compare("云溪车库B17车位的地锁一直打不开。","云溪车库Ｂ１７车位的地锁已经修好，复测开关正常。");
 assert.equal(same.relation,"solves");
});
test("缺少必要交接方、收件人或旧方式退出证据时暂缓展示",async()=>{
 for(const [old,text] of [
  ["照看姥爷的夜班之前是我和大哥隔天轮。","姥爷的夜班正式交给住家护工了，我和大哥退出轮班。"],
  ["想把烧坏的陶笛寄回景德镇给曾老师看看，还没寄。","陶笛今天寄出了，目的地景德镇，收件人曾老师。面包放冷冻。"],
  ["春联摊收款用小秋的个人收款码。","春联摊启用商户码收钱了，小秋那张私人码撤掉了。"]
 ]){
  const v=await S.compare(old,text);
  assert.equal(v.relation,"none",text);assert.equal(v.left+v.right,"");
 }
});
test("过滤掉联系场景后不能凭剩下的谓语猜测取代",async()=>{
 const a="值夜班叫车我留的是座机号，司机会打去护士台。";
 for(const b of ["值夜叫车的联系电话，已从护士台改成本人手机。","已从护士台改成本人手机。"]){
   const v=await S.compare(a,b);
   assert.equal(v.relation,"none");assert.equal(v.left,"");assert.equal(v.right,"");
 }
 assert(!D.safe(a));
 assert(!S.pieces({text:a}).some(p=>p.text.includes("座机号")));
});
test("本机主题名词不能扩大外部授权，禁止项仍然优先",()=>{
 for(const text of ["合唱团报名照片总是传不上去。","我想做一张立体的生日贺卡。"]){
  assert.equal(D.localUnits({text}).length,0);
  assert.deepEqual(S.pieces({text}).map(x=>x.text),[text]);
  assert.deepEqual(S.pieces({text:text+"禁止外发。"}),[]);
  assert.deepEqual(S.pieces({text,denied:true}),[]);
 }
});
test("选段从主句扩展到结果和限制，不能带入相邻旁事",async()=>{
 const old="要把旧硬盘里的家庭录像全拷到新盘，再逐个点开确认能放。";
 const detail="家庭老录像已经全部搬到新硬盘了。只抽看了两段，剩下的一百多段还得挨个验。";
 const text="隔夜粥热热还能吃。"+detail;
 const v=await S.compare(old,text);
 assert.equal(v.relation,"topic");assert.equal(v.left,detail);
 assert.equal(v.right,old);
 const missed=await S.compare("得把窗口退回的那份摊位申请改好，重新递进去。",
   "摊位申请退件提到的地址和面积都改好了，窗口下班早，没赶上交。");
 assert.notEqual(missed.relation,"solves");
 assert.doesNotMatch(missed.left,/下班/);
});
test("跨句判断允许普通换行，不能越过私密字段、隔离区或失效权限",async t=>{
 const P=require("../src/passages.cjs"),net=require("../src/encoder.cjs");
 const a="投影仪每次只能放十分钟。",b="试过连播九十分钟，画面正常。";
 for(const part of ["备用密码是虚构值。","私人备忘。","明天下午开会。","\r\n# 私密资料\r\n备用口令为虚构值。\r\n"]){
  const n={id:"new",text:a+part+b},parts=S.pieces(n);
  assert.equal(P.adjacent(n,parts[0],parts.at(-1)),false);
 }
 const doc={id:"n",text:a+"\r\n"+b};
 const [first,last]=S.pieces(doc);
 assert.equal(P.adjacent(doc,first,last),true);
 assert.equal(P.adjacent(doc,first,{...last,block:first.block+1}),false);
 let valid=true;
 const original=net.entail;
 t.after(()=>{net.entail=original});
 net.entail=async rows=>{valid=false;return rows.map(()=>({continuation:1,boundary:[1,1]}))};
 await assert.rejects(P.assess([{a:{text:a},b:{text:b},ref:{text:a}}],()=>valid),/权限已变化/);
});
test("对端语境复核仅使用允许选段，推断中撤权即丢弃结果",async t=>{
 const P=require("../src/passages.cjs"),net=require("../src/encoder.cjs");
 const a={text:"练习室的挂钟走慢。"},b={text:"换电池后计时准确。"},ref={text:"练习室的时钟需要维修。"};
 await net.embed([a,b,ref]);
 let authorized=true;
 const saved=net.entail;
 t.after(()=>{net.entail=saved});
 net.entail=async inputs=>{
  assert.deepEqual(inputs,[["参照："+ref.text,a.text+"｜"+b.text]]);
  authorized=false;return [{continuation:1}];
 };
 await assert.rejects(P.assess([{a,b,ref}],()=>authorized),/权限已变化/);
});
test("目标数量、故障数量和部件冲突分别处理",()=>{
 assert.equal(D.incompatibleResult("八张照片都已装订成册。","把八张照片装订成册。",{},{},"solves"),false);
 assert.equal(D.incompatibleResult("重试又收了两张票。","一份订单重复出两张票。",{},{},"solves"),true);
 assert.equal(D.incompatibleResult("已改成新门铃。","旧开关需要更换。",{},{},"replaces"),true);
});
test("多项验收、时段要求及真实接替经本机模型复核",async()=>{
 for(const [old,text,want] of [
  ["木料要刨得跟样板一样平，还得上清漆。","木板用砂纸磨过，比样板还平。清漆得等明后天送到再上。","topic"],
  ["想在院门装一个夜里也能拍清人脸的门铃。","院子门口可视铃装上了，白天清楚得很，一到晚上人脸就成黑影。","topic"],
  ["给展馆借的投影仪每次只能用十分钟就自动关机，至少要放完整一小时。","展馆的投影仪换了散热器，已经连续放完一场九十分钟的电影。","solves"],
  ["园艺课每节下课就交一张植物速写。","园艺课以后只交照片，速写不用交了，今天就交了一张合照。","replaces"]
 ]){
  const v=await S.compare(old,text);
  assert.equal(v.relation,want,old);assert.equal(v.left,text);assert.equal(v.right,old);
 }
});
test("两个空间同时保存相同编号的笔记，只在拥有对应旧文的空间建边",{timeout:20000},async t=>{
 const A=require("../src/analysis.cjs"),states=new Map();
 const delay=require("node:timers/promises").setTimeout;
 const svc=A.service({
  read:owner=>structuredClone(states.get(owner)),
  write:(owner,state)=>states.set(owner,structuredClone(state))
 });
 t.after(()=>svc.close());
 const owners=["first","second"];
 for(const owner of owners){
  const text=owner==="first"?"青禾仓库屋顶漏水导致地面积水。":"每周五下午画水彩画。";
  const state={notes:{m:[{id:"one",text}]},works:[]};
  A.changed(state,null,true);states.set(owner,state);
  await svc.handle({op:"localMode",enabled:true,confirm:true},{owner,generation:"same",active:()=>true});
 }
 for(const owner of owners){
  const state=states.get(owner),before=structuredClone(state);
  state.notes.m.push({id:"two",text:"青禾仓库屋顶漏水已修复，复测正常。"});
  svc.committed(owner,"same",A.changed(state,before));
 }
 for(let i=0;i<400&&owners.some(k=>!states.get(k).insights.status.ntwo);i++)await delay(25);
 for(const k of owners)assert.match(states.get(k).insights.status.ntwo.text,/本机语义核对 1 对/);
 const edges=states.get("first").insights.edges;
 assert.equal(edges.length,1);assert.equal(edges[0].relation,"solves");
 assert.deepEqual(states.get("second").insights.edges,[]);
});
test("同名、同处或相同故障不能越过对象校验",async()=>{
 const notes=[
  "园区北楼饮水机一直在漏水。",
  "同济馆的风扇会咔咔响。",
  "西城店的打票机重复出单。"
 ].map((text,i)=>({text,id:"old-"+i}));
 const search=await S.index(notes);
 for(const text of ["园区南楼饮水机的水管换掉了，三天了都没漏。",
    "同济馆窗户上的玻璃已经换好，不漏雨了。","东城店的打票机重复出单问题已解决，实测正常。"]){
  const result=await search({id:"new",text});
  assert(result.top3.length>0);
  assert.deepEqual(result.edges,[]);
 }
});
test("保留原做法、部分修复、旧物退出和明确复测按方向区分",async()=>{
 for(const [old,text,relation] of [
  ["平时用纸质登记表借器材。","借器材新增小程序，纸质登记表仍按原办法使用。","topic"],
  ["书店展柜玻璃上有三条裂纹。","书店展柜玻璃只修补好了一条裂纹，另两条还在。","topic"],
  ["我工作时用老电脑剪视频。","现在剪视频全用新电脑，老电脑已经捐给了学校。","replaces"],
  ["墨色编辑器每次导出会丢最后一页。","墨色编辑器导出功能已经修复，验证了五遍每次都包含最后一页。","solves"]
 ]){
  const prior={id:"prior",text:old},now={id:"now",text};
  const {edges}=await (await S.index([prior]))(now);
  assert.equal(edges.length,1,text);
  assert.equal(edges[0].relation,relation,text);
  assert.equal(edges[0].direction,relation==="topic"?"both":"left_to_right");
  assert(D.recordedPair(edges[0],now,prior));
  assert(!D.recordedPair(edges[0],{...now,text:text+"有更新。"},prior));
 }
});
test("本机主题保留原有禁发和联系方式过滤，不改变外部选段",async()=>{
 const doc={id:"old",text:"家里的木椅少了一条腿。"};
 assert.equal(D.localUnits(doc).length,0);
 assert.deepEqual(S.pieces(doc).map(p=>p.text),[doc.text]);
 for(const text of ["家里的门禁码为虚构值。","孩子的联系手机号码为虚构值。","家里的木椅少了一条腿。禁止外发。"])
  assert.deepEqual(S.pieces({id:"private",text}),[]);
 const search=await S.index([{id:"o",text:"月卡重复扣费，多收的钱还未退回来。"}]);
 const {edges}=await search({id:"n",text:"月卡重复扣费已经退款，银行卡实际还没收到。"});
 assert.deepEqual(edges,[]);
});
test("本地语义分类使用真实模型，支持缺少共同词的改写",async()=>{
 const old="房门的锁芯卡住了，怎么也打不开。",text="入户门换好锁，钥匙一拧就开。";
 assert.deepEqual(D.overlap(old,text),[]);
 const result=await S.compare(old,text);
 assert.equal(result.relation,"solves");assert.equal(result.left,text);assert.equal(result.right,old);
 assert.equal((await S.compare("订单 581 断网重试后打了两张小票","准备试试给 581 固定重试流水号")).relation,"topic");
 assert.equal((await S.compare("松桥书屋借书一直使用纸质借阅卡。","松桥书屋借书已改用电子借阅码，纸质借阅卡正式停用。")).relation,"replaces");
 assert.equal((await S.compare("松桥书屋借书一直使用纸质借阅卡。","松桥书屋借书已启用电子借阅码，纸质借阅卡仍可使用。")).relation,"topic");
 const relapse=await S.compare("青禾仓库屋顶漏水导致地面积水。","青禾仓库屋顶漏水已修复，复测正常。第二天又漏水了。");
 assert.equal(relapse.relation,"topic");assert.match(relapse.left,/第二天又漏水了/);
});
test("语义推断前逐一排除禁止项，变更范围和权限生效，索引不留正文",async()=>{
 const item={id:"p",text:"照片保存后会发黑。"};
 const cache=new Map();
 await S.index([{...item,denied:true},{...item,sample:true},{...item,tags:["私密草稿"]}],{cache});
 assert.equal(cache.size,0);
 const search=await S.index([item],{cache});
 assert(cache.size>0);
 assert([...cache.keys()].every(x=>/^[a-f0-9]{64}$/.test(x)));
 assert.deepEqual((await search({id:"q",text:"照片保存发黑已经解决。"},[])).top3,[]);
 await assert.rejects(S.index([item],{valid:()=>false}));
});
test("模型路径的 128 对旁事和 256 个禁发变体", {timeout:60000},async()=>{
 let selected=0;
 const cache=new Map();
 async function compare(old,text){
  const search=await S.index([{id:"o",text:old}],{cache});
  return (await search({id:"n",text})).results[0];
 }
 for(const [old,current] of f.events){
  for(const [i,[first,second]] of f.noise.entries())for(const reverse of [0,1]){
   const [l,r]=f.joins[i],prefix=(m,j,t)=>m+j+t+"。",suffix=(m,j,t)=>t+j+m+"。";
   const a=(reverse?prefix:suffix)(first,l,current),b=(reverse?suffix:prefix)(second,r,old);
   const v=await compare(b,a);
   if(v?.left&&v?.right){selected++;assert.ok(current.includes(clean(v.left))&&old.includes(clean(v.right)),JSON.stringify(v))}
  }
  for(const [i,text] of [...f.prohibited,...f.inlinePrivate].entries())for(const reverse of [0,1]){
   const item=(reverse?old:current)+(i<f.prohibited.length?"。":"")+text+"。";
   assert.deepEqual(S.pieces({id:"p",text:item}),[],String(i));
  }
 }
 assert.equal(selected,128);
});
test("语义任务延迟返回时，关闭、排除、修改和会话失效均阻断写回",async t=>{
 const A=require("../src/analysis.cjs"),{setImmediate:tick}=require("node:timers/promises");
 const original=S.index;
 t.after(()=>{S.index=original});
 for(const op of ["close","exclude","edit","logout"]){
  const old={id:"first",text:"青禾仓库屋顶漏水导致地面积水。"},n={id:"last",text:"青禾仓库屋顶漏水已修复，复测正常。"};
  let state={notes:{m:[old]},works:[]};
  A.changed(state,null,true);
  const ctx={owner:"local",generation:"g",active:()=>true};
  const service=A.service({read:()=>structuredClone(state),write:(_,s)=>state=structuredClone(s)});
  t.after(()=>service.close());
  const action=(op,args={})=>service.handle({op,...args},ctx);
  await action("localMode",{enabled:true,confirm:true});
  const prior=structuredClone(state);
  state.notes.m.push(n);
  const delta=A.changed(state,prior);
  let resume,started;
  const start=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>resume=resolve);
  S.index=async notes=>{
   const li=notes[0];
   return async ni=>{
    const job=D.pair(ni,li,{text:ni.text,start:0},{text:li.text,start:0});
    const edge=require("../src/relations.cjs").edgeFrom(job,{relation:"solves",reason:"测试"},S.model);
    started();await gate;return {edges:[edge],top3:[li.id],results:[]}
   };
  };
  service.committed(ctx.owner,ctx.generation,delta);
  await start;
  if(op==="close")await action("localMode",{enabled:false,confirm:true});
  if(op==="logout")service.invalidate(ctx.owner,ctx.generation);
  if(op==="exclude"){
   const {permission,version}=await action("detail",{note:old.id,brief:true});
   await action("exclude",{note:old.id,exclude:true,grant:"",permission,version});
  }
  if(op==="edit"){
   const before=structuredClone(state);
   state.notes.m[0].text="其他记录。";
   service.committed(ctx.owner,ctx.generation,A.changed(state,before,true));
  }
  resume();await tick();await tick();
  assert.equal(state.insights.edges.length,0,op);
  assert.equal((await action("detail",{note:n.id,brief:true})).busy,false);
  service.close();
 }
});
