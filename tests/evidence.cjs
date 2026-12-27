"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const D=require("../src/discovery.cjs");
const b="月港泵站总阀一直漏水。",a="月港泵站总阀更换了密封圈。复测三次，均未再漏水。";
function plan(text,old=b){
 const n={id:"i",text},o={id:"h",text:old};
 const [job]=D.experiment({existing:[o],incoming:[n]})[0].requests;
 return {n,o,job};
}
test("不能用检索命中给前置短句授权",()=>{
 for(const prefix of ["年度集训表","周三走访","物业通知","工位要换","明天领东西","今天看电影","午餐安排","🧳明天去上海","甲方对账","电话本记录","客户名单","小周来值班"]){
  const {n,o,job}=plan(prefix+"，"+a,"前台报销已经办好，"+b);
  assert.equal(job?.left.text,a,prefix);assert.equal(job.right.text,b);
  assert.equal(job.left.start,prefix.length+1);
  assert.deepEqual(D.questionPieces(n,b).pieces,[{text:a,start:prefix.length+1}]);
  assert(D.verifySource(job.left,n,job.right));assert(D.verifySource(job.right,o,job.left));
  assert(!D.verifySource({...job.left,start:job.left.start-1},n,job.right));
  assert(!D.verifySource(job.left,{...n,denied:true},job.right));
 }
});
test("保留跨句措施、复测和实测结论",()=>{
 for(const [old,text] of [
  ["溪谷车站屋顶漏水。","溪谷车站屋顶做了防水。淋了半天，一滴也没漏。"],
  ["花湖路由器每次联网后就掉线。","花湖路由器换了固件。整晚挂着，没再掉线。"],
  ["银海卡片导出时插图非常模糊。","银海卡片导出时插图模糊。改了采样。重新导出，插图都很清晰。"]
 ]){
  const {job}=plan(text,old);
  assert.equal(job?.left.text,text);assert.equal(job.right.text,old);
 }
});
test("隐私和更正不可剪掉后再回答",()=>{
 for(const after of ["\n更正，刚才记录有误。","体检做完了，仍然掉线。","\n仍然掉线。","私人便签，仍然掉线。"]){
  const n={text:"青禾网关已修好，检测通过。"+after};
  assert.deepEqual(D.questionPieces(n,"青禾网关掉线").pieces,[]);
 }
 const n={text:"花湖路由器换了固件。我的体检结果正常，整晚挂着，没再掉线。"};
 assert(!D.scan(n,"花湖路由器掉线").pieces.some(p=>p.text.includes("固件")&&p.text.includes("整晚")));
});
test("整篇限制和敏感字段，含全角、零宽、标题和私密章节",()=>{
 for(const t of ["请勿外\u2060传","ＤＯ ＮＯＴ ＳＥＮＤ","请不要交给模型","仅限本人"]){
  assert(D.restrictedNote({title:t,text:a}));
  assert.equal(plan(a+t).job,undefined);
  assert.equal(plan(a,b+t).job,undefined);
 }
 for(const marker of ["账单金额","授权码","家属号码","病历","备用秘钥","个人薪酬","ｐａｓｓｗｏｒｄ＝","手\u200b机号码","电\u2060子邮箱：","门禁码"]){
  assert(!D.safe(marker+"示例"),marker);
 }
 assert.equal(D.scan({text:"# 私人信息\n"+a},b).pieces.length,0);
 assert.equal(D.safe("手机号字段被清空。"),true);
 assert.equal(D.safe("会议室投影仪显示异常。"),true);
 assert.equal(plan("西城会议室投影仪已修好，复测正常。","西城会议室投影仪画面抖动。").job?.left.text,"西城会议室投影仪已修好，复测正常。");
});
test("签到事务不能遮住正文，教学例句和假设仍须保留限制",()=>{
 assert.equal(plan("培训签到表待补交，"+a).job?.left.text,a);
 for(const context of ["培训示范","培训签到表上写着这样的例句","培训签到今天补办，假如","课堂讲解"]){
  assert.equal(plan(context+"，月港泵站总阀漏水已经修复。").job,undefined);
 }
});
test("反向验证：不跨越硬边界、不接收伪造范围、不因相同备忘把两篇拼起来",()=>{
 const n={text:"整理会议纪要。\n"+a},prev={text:"整理会议纪要。\n"+b};
 const {job}=plan(n.text,prev.text);
 assert.equal(job.left.text,a);assert.equal(job.right.text,b);
 for(const text of [a+"请发给主管",a.slice(2),a.replace("复测三次","复测四次")]){
  assert(!D.verifySource({...job.left,text},{id:"i",text:n.text},job.right));
 }
 assert.equal(plan("月港泵站总阀"+"甲".repeat(220)+"复测正常。").job,undefined);
 assert.deepEqual(D.questionPieces({text:"西门课表上传复测正常。"},"总阀复测正常吗").pieces,[]);
});
