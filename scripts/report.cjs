"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const before=require("../reports/missed-before.json"),after=require("../reports/missed-after.json");
const {metrics,rows}=require("../reports/development.json");
const explanation={
 J002:"传闻｜“据说”触发非事实过滤，同句里的实际反例也被跳过。",
 J006:"证据拆开｜含开会的日报切日提议被隔离，剩下的项目名和“零点”在不同片段。",
 J022:"旁事误拦｜摊位分配的“报名先后”被当成私人报名，旧端为空。",
 J025:"证据拆开｜作品名与第 12 条复查结果分开，单独匹配不足。",
 J035:"词面不足｜“小章节的入口”与“二级目录”表达不同，只能弱匹配项目与层级。",
 J075:"旁事误拦｜与 J022 共用旧记录，报名排序被滤掉，抽签新规没有可比对象。",
 J078:"词面不足｜“风铃”不足以对应摘录卡和原文回链。",
 J079:"隐私｜收件人及联系电话触发隐私拦截，缺少可核对的旧片段。",
 J083:"撤回｜可见闰日的说法被撤回，后面的实际故障也没有独立入选。",
 J084:"隐私｜旧记录里邮箱一词被过滤，音频发布方式随之丢失。",
 J086:"范围冲突｜Android 和安卓版未统一，误判为不同终端。",
 J104:"证据拆开｜旧端项目名和“进行中”被拆开，无法同时印证建议针对的对象。",
 J113:"更正｜开头独立的更正说明导致后续完整字幕复核也被排除。",
 J131:"范围冲突｜安卓和 Android 未统一，“回到第一张”无法配对。",
 J134:"旁事误拦｜“下班前按项目逐个写”属于固定工作流，原先被当作私人日程。",
 J135:"候选竞争｜字幕修复与入会码提议粘在一起。5 种组合合格，同一片段被 H072 占用，H077 被竞争过滤。",
 J157:"词面不足｜日语引号内的两个完整词没作索引锚点，无法把听写结果对回旧记录。",
 J159:"范围冲突｜手机版与安卓被硬拆为两个平台，剩余短句的锚点又不足。",
 J169:"旁事误拦｜应用名“备忘录”命中私人备忘过滤，旧端为空。",
 J171:"旁事误拦｜晚餐席位规则被当作个人晚餐安排。",
 J203:"旁事误拦｜摄影报名表的必填与选填被过滤。拆开下一件设备试听后，两件事可分别选段。",
 J204:"更正｜文件占用的复现位于更正之后，失去前文对象。",
 J211:"隐私｜邮箱被隔离，剩余的试改频率无法独立证明是同一件事。",
 J214:"撤回｜操作中的“撤回”误当撤销说法。修正后只有项目名与平台重合，仍不足以建立请求。",
 J227:"隐私｜发货联系人和联系电话被拦，不能借用同篇图片缓存的证据。",
 J230:"隐私｜同一邮箱触发过滤，确认信的次数与报名动作分离。",
 J257:"范围冲突｜Android 与安卓异写，前一句桌面相册也干扰范围判断。",
 J261:"例句｜“例句”触发示例过滤，罗马字与日语原词也不直接重合。",
 J272:"旁事隔离｜“顺便”后的切日信息被去掉，剩下的对账话题不足以匹配。",
 J279:"假设｜包含“如果”的建议被整句跳过，试做数量缺少明确对象。",
 J287:"撤回｜把桌面测试错当手机的说法被撤回，后续手机反证也失去可用选段。",
 J298:"办公隔离｜开会提议被过滤，剩下“没决议”缺少切日对象。",
 W003:"范围冲突｜Android 与安卓版不一致，离线阅读进度未配对。",
 W004:"更正｜质检勘误撤掉旧说法，实际裂纹观察未保留对象。",
 W007:"词面不足｜只有项目名和 Windows 平台，专机与构建流程的异写未对齐。",
 W014:"更正｜重放条数被纠正，后面的库内数量无法独立定位原对象。",
 W017:"症状误判｜印刷“空白样”误映射到白屏，与“两次重印”的重复标签冲突。",
 W036:"更正｜勘误说明上行是测试计划，真实刷新结果也被跳过。",
 W039:"例句｜课堂练习册被视为教学示范。修正旧端后，新端的课堂草案与考勤仍受过滤。",
 W041:"例句｜课堂练习册误当教学示范，出勤旧办法缺失。",
 W051:"例句｜与 W041 共用旧端，取代纸质统计的扫码方案没有可比的旧依据。"
};
const key=x=>x.id+"/"+x.target;
const prior=new Set(before.map(key)),lost=after.filter(x=>!prior.has(key(x)));
assert.equal(before.length,41);assert.equal(prior.size,41);assert.equal(lost.length,0);
assert.equal(Object.keys(explanation).length,41);
const remaining=new Set(after.map(key)),predictions=new Map(rows.map(x=>[key(x),x]));
const count=pred=>before.filter(x=>pred(x,predictions.get(key(x)))).length;
const none=count(x=>!x.examined.qualified),first=count(x=>x.rank===1),second=count(x=>x.rank===2);
const local=count((x,y)=>y.left),correct=count((x,y)=>y.gold===y.pred);
let lines=["# 41 条预期关系为何没有进入判断","",
 "固定组 32 条、异文组 9 条。"+first+" 条排第一，"+second+" 条排第二。"+none+" 条找不到合格的双端选段，另 1 条在候选竞争时被挤掉。扩大检索条数无法直接解决这批漏送。","",
 "## 修正后的结果","",
 "- 原请求生成流程从 222/263 恢复到 "+(263-after.length)+"/263。新增 "+(before.length-after.length)+" 条，未丢掉原有目标，仍有 "+after.length+" 条未送判。该数字只统计构造请求，测试没有调用付费服务。",
 "- 本机规则可以在通过隐私检查的连续分句中另选证据。这 41 条里有 "+local+" 条进入本机判断，其中 "+correct+" 条分类正确。下面的“无”表示选出了片段但判断无关，“未入选”表示没有片段。",
 "- 两种流程均未降低禁发要求。原始诊断来自自动回放，原因栏是结合原文、候选窗口和决策路径所作的人工归因，一条可能受多个条件影响。","",
 "| 新 → 旧 | 预期 | 原排名 | 原因与剩余限制 | 现可构造请求 | 本机分类 |","|---|---|---:|---|---|---|"];
for(const x of before){
 const p=predictions.get(key(x));assert(explanation[x.id]&&p);
 lines.push("| "+x.id+" → "+x.target+" | "+x.relation+" | "+x.rank+" | "+explanation[x.id]+" | "+(remaining.has(key(x))?"否":"是")+" | "+(p.left?p.pred:"未入选")+" |");
}
lines.push("","## 全部开发样本的本机回放","","360 篇新增笔记共标注 263 个目标。下表对所有候选按目标和类别一起计分，漏送也计入召回率。该组用于开发，独立盲测另列。","","| 分类 | 正确 / 预测 | 正确 / 预期 | 精确率 | 召回率 |","|---|---:|---:|---:|---:|");
for(const [k,v] of Object.entries(metrics))lines.push("| "+k+" | "+v.correct+" / "+v.predicted+" | "+v.correct+" / "+v.expected+" | "+(v.precision*100).toFixed(1)+"% | "+(v.recall*100).toFixed(1)+"% |");
lines.push("","[初始诊断](missed-before.json) · [修正后诊断](missed-after.json) · [本机逐对结果](development.json) · [第二轮独立报告](../tests/blind/next/报告.md)","");
fs.writeFileSync(path.resolve(__dirname,"../reports/漏送诊断.md"),lines.join("\n"));
