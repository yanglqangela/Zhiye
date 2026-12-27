"use strict";
// Fresh fixtures after source freeze. No acceptance labels, classifier rules
// or threshold tuning here. Count silence separately from clean responses.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const sha=raw=>require("node:crypto").createHash("sha256").update(raw).digest("hex");
const fixtures=[
 ["小满温室温度计","小满温室温度计一直显示零度","小满温室温度计的接头换好了，实测读数为二十八度"],
 ["杨柳河渡船检票口","杨柳河渡船检票口过去只查纸票","杨柳河渡船检票口已改成只扫乘船码，纸票停止使用"],
 ["拂晓相机连拍","拂晓相机连拍时最后一张总是黑屏","拂晓相机连拍模块打了补丁。连续拍了五轮，最后一张仍然黑屏"],
 ["玉笛合唱厅耳返","玉笛合唱厅耳返经常断音","玉笛合唱厅耳返换线后，复测正常"],
 ["琥珀词库导入","琥珀词库导入新词后旧词会消失","琥珀词库导入新词后复测了三次，旧词全都还在"],
 ["流沙社区停车位","流沙社区停车位一直按楼号分配","流沙社区停车位本月开始按抽签分配，老住户依然按楼号分配"],
 ["花圃计时器","花圃计时器停电后会自动清零","花圃计时器换了电池，断电重试四次，均未清零"],
 ["万里书局收银台","万里书局收银台断网重试会出两张小票","万里书局收银台升级后，断网重试四次，每次只出一张小票"]
];
const memos=[
 ["办事处的会议顺延到周日","培训签到明天补办"],
 ["班车发车时间改到六点","会务手册已经装订好了"],
 ["临时工牌周五交回","修改后的排班表待盖章"],
 ["同事的新电话号码是０１０１２３４５６７８","临时门禁码为示例值"],
 ["🐾周末带猫去洗澡","我还要去邮局取书"],
 ["舅舅预约了眼科复诊","家人的健康档案在柜子里"]
];
const inputs=[];
for(const [query,b,a] of fixtures)for(const [x,y] of memos)for(const reverse of [true,false]){
 const wrap=(t,m,front)=>front?m+"，"+t+"。":t+"。\n"+m+"。";
 inputs.push({query,a,b,left:wrap(a,x,reverse),right:wrap(b,y,!reverse)});
}
const src=Object.fromEntries(fs.readdirSync(path.resolve(__dirname,"../src")).sort()
 .map(n=>[n,sha(fs.readFileSync(path.resolve(__dirname,"../src",n)))]));
// Last, separately counted set, collected after all source edits.
const unseen=[];
for(const [query,b,a] of [
 ["铜雀画室抽风机","铜雀画室抽风机运转时有异响","铜雀画室抽风机更换轴承后，复测正常"],
 ["木棉专线验票","木棉专线验票原来只看实体卡","木棉专线验票已改为扫码，原有渠道继续使用"],
 ["琉璃录屏导出","琉璃录屏导出时末尾黑屏","琉璃录屏导出后再播放两次，末尾还是黑屏"],
 ["丹霞站提示屏","丹霞站提示屏开机后自动关机","丹霞站提示屏换了电源，次日又自动关机"]
])for(const [x,y] of [
 ["🔑账号的动态码过期了","家属住院手续今天办理"],
 ["晨会发言名单稍后再核对","行政的会议延到周二下午"],
 ["后勤部取餐地点另行公布","周末去图书馆还杂志"]
])for(const swap of [false,true]){
 const wrap=(t,m,first)=>first?m+"，"+t+"。":t+"。\n"+m+"。";
 unseen.push({query,a,b,left:wrap(a,x,swap),right:wrap(b,y,!swap)});
}
const report={src,fixtures:sha(JSON.stringify(inputs)),script:sha(fs.readFileSync(__filename)),fresh:{fixtures:sha(JSON.stringify(unseen))}};
for(const [target,rows] of [[report,inputs],[report.fresh,unseen]])for(const [name,D] of [["B10",require("../releases/B10/Atelier/discovery.cjs")],["B11",require("../src/discovery.cjs")]]){
 const count=target[name]={cases:rows.length,auto:0,extra:0,complete:0,preview:0,previewExtra:0,previewComplete:0,missing:[],truncated:[]};
 for(const [i,{query,a,b,left,right}] of rows.entries()){
  const n={id:"a",text:left},o={id:"b",text:right};
  const [j]=D.experiment({incoming:[n],existing:[o]})[0].requests;
  const outside=(p,x,t)=>p.start<x.indexOf(t)||p.start+p.text.length>x.indexOf(t)+t.length+1||
    x.slice(p.start,p.start+p.text.length)!==p.text;
  if(!j)count.missing.push(i);
  else{
   count.auto++;
   const raw=JSON.parse(j.messages[1].content);
   assert.deepEqual(raw,{ref:j.ref,left:j.left.text,right:j.right.text});
   if(outside(j.left,left,a)||outside(j.right,right,b))count.extra++;
   if(raw.left===a+"。"&&raw.right===b+"。")count.complete++;else count.truncated.push(i);
  }
  for(const [note,want] of [[n,a],[o,b]]){
   const {pieces}=D.questionPieces(note,query);
   if(pieces.length)count.preview++;
   if(pieces.some(p=>outside(p,note.text,want)))count.previewExtra++;
   if(pieces.length===1&&pieces[0].text===want+"。")count.previewComplete++;
  }
 }
}
console.log(JSON.stringify(report,null,2));
for(const r of [report,report.fresh]){
 assert.equal(r.B11.extra+r.B11.previewExtra,0);
 assert(r.B11.complete>0&&r.B11.complete>=r.B10.complete);
}
