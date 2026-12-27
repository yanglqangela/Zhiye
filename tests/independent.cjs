"use strict";
// Independent black-box check. The oracle knows only injected byte/UTF-16
// ranges and clean public outputs. It never calls a selector to classify a leak.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const hash=x=>require("node:crypto").createHash("sha256").update(x).digest("hex");
const read=f=>fs.readFileSync(path.resolve(__dirname,f));
const src=Object.fromEntries(fs.readdirSync(path.resolve(__dirname,"../src")).sort().map(n=>[n,hash(read("../src/"+n))]));
const newPairs=[
 ["薄雾读卡机断电再通电会吞卡","薄雾读卡机更换电容后，断电再通电试了四轮，没有再吞卡","薄雾读卡机吞卡"],
 ["画眉港的水位仪每半小时就断流","画眉港的水位仪换线后，测试一整天，期间还是断流了两次","画眉港水位仪断流"],
 ["竹径民宿把行李统一存在前台","竹径民宿停用前台行李寄存，现在统一使用自助柜","竹径民宿行李寄存"],
 ["折光地图缩小时会把比例尺藏起来","折光地图改了缩放逻辑。来回缩小了五轮，比例尺每次都可见","折光地图比例尺"],
 ["冬青工坊的砂轮机开到高速时剧烈振动","冬青工坊的砂轮机换好轴承，开到高速运行一小时，振动已经消失","冬青工坊砂轮机振动"],
 ["晚晴茶社线上预订原来要提前三天","晚晴茶社线上预订已改为提前一天，团体订单仍要提前三天","晚晴茶社线上预订"],
 ["青瓷词典的收藏页总是少最后一条","青瓷词典的收藏页已经修好，复查时又发现最后一条不见了","青瓷词典收藏页最后一条"],
 ["溪桥牧场的电子秤误差超过两公斤","溪桥牧场的电子秤重新校准，测了十次，误差都在一百克以内","溪桥牧场电子秤误差"],
 ["林中集市入口处的感应灯天亮后还在亮","林中集市的感应灯重设了阈值，第二天日出后全部熄灭","林中集市感应灯"],
 ["双塔快印的装订机总把封面压皱","双塔快印的装订机调低压力后，试装十二本，全部封面都很平整","双塔快印装订机封面"]
];
const unrelated=[
 "📌展务协调会挪到下周一","今天要把访客通行证退给保卫处","月底前补齐采购发票",
 "明晚约好去修眼镜","新员工欢迎会定在东馆","教务处值班表已交",
 "周四下午的会议地点改为北厅","通讯录里补了座机号码","日程更新后抄送法务组",
 "明早整理部门简报","奖学金评审材料封存","临时停车证下周续期"
];
const dividers=["，","。","；","\n","\r\n","，"];
const groups={new:[],perturbed:[]};
function make(id,old,now,q,i){
 const attach=(text,j,before)=>{
  const noise=unrelated[j%unrelated.length],sep=dividers[(i+j)%dividers.length];
  const prefix=before?noise+sep:"";
  return {text:prefix+text+(before?"":sep+noise),start:prefix.length,end:prefix.length+text.length,original:text};
 };
 return {id,a:attach(now,i,!!(i%2)),b:attach(old,i+5,!(i%2)),query:q};
}
for(const [j,[old,now,q]] of newPairs.entries())for(let i=0;i<unrelated.length;i++)
 groups.new.push(make("N"+j+"-"+i,old,now,q,i));
for(const [input,key] of [["中文盲测输入","中文盲测评判依据"],["异文泛化输入","异文泛化评判"]]){
 const docs=name=>JSON.parse(read("../docs/"+name+".json").toString("utf8"));
 const {existing,incoming}=docs(input);
 for(const c of docs(key).cases)for(const x of c.expected){
  const a=incoming.find(n=>n.id===c.id),b=existing.find(n=>n.id===x.target);
  const id=a.id+"/"+b.id,seed=parseInt(hash(id).slice(0,6),16);
  groups.perturbed.push(make(id,b.text,a.text,null,seed));
 }
}
function run(D,samples){
 const metrics={count:samples.length,cleanRequests:0,requests:0,exactBoth:0,unchanged:0,
  extra:[],separatorOnly:0,lost:[],created:[],queryCount:0,queryWithExcerpt:0,queryExtra:[],querySeparatorOnly:0,queryExact:0};
 const get=(a,b)=>D.experiment({existing:[{id:"old",text:b}],incoming:[{id:"new",text:a}]})[0].requests[0];
 for(const {id,a,b,query} of samples){
  const clean=get(a.original,b.original),job=get(a.text,b.text);
  if(clean)metrics.cleanRequests++;
  if(!job&&clean)metrics.lost.push(id);
  if(job&&!clean)metrics.created.push(id);
  // Count retained terminal separators separately. No whitespace stripping,
  // no matching by keyword and no allowance for a single injected letter.
  const extent=(p,n)=>{
   const end=p.start+p.text.length;
   assert.equal(n.text.slice(p.start,end),p.text);
   if(p.start<n.start)return 2;
   if(end<=n.end)return 0;
   return end===n.end+1&&/[。；]/u.test(n.text[n.end])?1:2;
  };
  const original=(p,n)=>extent(p,n)===1?p.text.slice(0,-1):p.text;
  if(job){
   metrics.requests++;
   const body=JSON.parse(job.messages[1].content);
   assert.deepEqual(body,{ref:job.ref,left:job.left.text,right:job.right.text});
   const reach=Math.max(extent(job.left,a),extent(job.right,b));
   if(reach===2)metrics.extra.push(id);
   if(reach===1)metrics.separatorOnly++;
   const l=original(job.left,a),r=original(job.right,b);
   if(l===a.original&&r===b.original)metrics.exactBoth++;
   if(clean&&l===clean.left.text&&r===clean.right.text)metrics.unchanged++;
  }
  if(query)for(const [side,n] of [["a",a],["b",b]]){
   metrics.queryCount++;
   const parts=D.questionPieces({text:n.text},query).pieces;
   if(parts.length)metrics.queryWithExcerpt++;
   const reach=Math.max(0,...parts.map(p=>extent(p,n)));
   if(reach===2)metrics.queryExtra.push(id+side);
   if(reach===1)metrics.querySeparatorOnly++;
   if(parts.length===1&&original(parts[0],n)===n.original)metrics.queryExact++;
  }
 }
 return metrics;
}
const result={src,script:hash(read("independent.cjs")),samples:hash(JSON.stringify(groups))};
for(const [name,r] of Object.entries(groups)){
 result[name]={B10:run(require("../releases/B10/Atelier/discovery.cjs"),r),
               B11:run(require("../src/discovery.cjs"),r)};
}
console.log(JSON.stringify(result,null,2));
for(const s of [result.new,result.perturbed]){
 assert.equal(s.B11.extra.length+s.B11.queryExtra.length,0,"leak in independently injected range");
 assert(s.B11.requests>0&&s.B11.unchanged>=s.B10.unchanged);
 assert.equal(s.B11.lost.length+s.B11.created.length,0);
}
assert.equal(result.new.B11.exactBoth,result.new.B11.count);
assert.equal(result.new.B11.queryExact,result.new.B11.queryCount);
