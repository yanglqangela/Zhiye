"use strict";
// Local event ledger. Only a contiguous span (start, text) may cross the
// provider boundary. Roles, other events and the privacy decisions stay here.
const norm=s=>s.normalize("NFKC").toLowerCase().replace(/[\s\u200b-\u200f\ufeff]/gu,"");
const intersects=(a,b)=>a.some(v=>b.includes(v));
const disjoint=(a,b)=>a.length&&b.length&&!intersects(a,b);
const topicBreak=/^(?:另有|另一(?:件|项|个|处)|此外|另记|顺便|其他(?:事项|项目|团队|站点)|题外|附带|另给|同时另|换个话题)/;
const health=/体检|诊断|复诊|病历|血糖|血压|血脂|心率|脉搏|心电|血常规|化验|过敏|健康(?:报告|检查|档案)|视力(?:检查|复查)|就医|就诊|住院|随访|病情|处方|医嘱|预约(?:医院|医生|挂号)|挂号费/;
const personalCheck=/^(.{1,18}?)(?:的)?(?:复查|复测|检测|检查|体检|化验)(?:的)?(?:结果|报告|单据|指标|结论)/;
function personal(s){
 const t=norm(s),prefix=t.match(personalCheck)?.[1];
 if(prefix&&!health.test(t)&&!prefix.includes("的")&&/(?:后|完|前|时|次|遍|轮|再)$/.test(prefix)&&/(?:测试|检验|执行|操作|验收|更新|调整|改动|多次|连续|运行|系统)/.test(prefix))return false;
 return health.test(t)||!!(prefix&&!/本次|连续|实地|质量|现场|复核|样本|完成|通过|再次|调整后|修复后|运行|验收|测试|系统|项目|环境|版本|性能|方案|设备|数据|本周|今日/.test(prefix));
}
function fieldUse(s){
 // A UI field is not contact information. Do not waive checks on a value.
 return s.replace(/(?:联系人|收件人|邮箱|手机号|联系方式)(?:字段|输入框|按钮|栏位)(?=(?:(?:的)?(?:内容|文字|数据|值|状态|宽度|位置)?(?:在[^，,。；:：=]{1,8}[时后]|都|还是|依旧|仍然|会被|已被|未被|又|还|能|不|可|已|被|会){0,4}(?:丢失|清空|还在|保留|恢复|清除|重置|消失|空白|失效|隐藏|变空|重复|打不开|无法保存|正常|未变|错位|被覆盖)(?:了)?)?(?:[，。；,;！\n]|$))/gu,"字段")
  .replace(/(?:收件人|联系人)(?=(?:和|跟|与|同)(?:之前|原来|此前|先前).{0,5}(?:相同|一致|一样))/gu,"字段")
  .replace(/(?:重置|清掉|丢失|清空|抹掉|擦除|保留|删除|清除|恢复|丢了)(?:了)?联系人(?:备注|字段|输入框|按钮)(?=[。，；,;！\n]|$)/gu,"字段");
}
const temporal=/^(?:今天|之后|随后|接着|当日|后来|当天|次日|翌日|隔天|第.{1,3}天|当晚|但是|但|不过|同一|结果|实际上|再度|再次|现在|如今|现场|复查|复测|实测|测得|测试|抽查|核对|验收|经查|重新|连续|重试|修复后|再试|换一次|换成|更新后|现已|这次|从此|目前|最终)/;
const subjectAction=/^(?:先|并|已|经|把|将|改|换|接入|重新|修|处理|调整|开启|合并|补|优化|加|移除|统一|切换|撤|启用|停用|重开|结果|重查|验证|确认|检查|逐项|逐一|每|以后|再次|先后|相同|同一|重新|导致|只|仍|造成|过去|发现|前述|原来|当时|从|对照|换了|更换|尝试|部署)/;
const work=/重排|重装|重置|打名|改造|改动|调换|修补|修正|修复|补丁|更新|升级|调整|替换|变更|改造|实施|切换|改用|更换|处理|重新|修好|重试|验收|重做|修缮|优化|部署|维护|恢复|修理|疏通|改成|发布|试印|填补/;
const check=/复测|复验|复查|复核|实测|测得|核对|抽查|验证|复现|重开|再打开|重查|重试|验收|测试|试了|现场|连续|检查|再试|实际|实地|核实|重新|再扫|重新扫描|各试/;
const result=/正常|合格|通过|未再|再没|不再|没有再|无误|完全|依然|已能|完整|保持|稳定|相符|达标|都能|每个|每位|逐一|仅有|只[出打生成]|各有|顺利|分别|顺畅|各自|清晰|留住|仍能|成功|实测|可用|复原/;
const reported=/(?:登记|报备|入库|报修|建单|记录在案|接报|接单|接收|提单|提报|立案|上报|交办|申请|备案|转交|排期|受理|记录完毕|评估|待处理|调查中|已提交)(?:了|完毕|完成|过|入库)?[。；;！]?$/;
const returns=/(?:卷土重来|死灰复燃|如前|如故|旧病|复现了|又犯|复发|再次发生|反复出现|再现|和之前一样)|(?:又|再度|仍然|依旧|还是|重复|重新|再次|仍在|仍旧|重现|依然).{0,10}(?:滴[水雨]|渗[水漏]|漏[雨水]|积水|犯了|失效|清空|丢失|消失|被清|归零|不见|漏记|漏掉|失败|卡住|报错|异常|断开|中断|故障|回到原状)/;
const notAgain=/未再|再未|没再|不再|再没|再无|无复发|没有再|从未再|再也没有|未见复发/;
const continued=/(?:并行|并用|并存|两者皆可|同时使用|双轨|照旧受理|保留(?:原|旧)|(?:尚|仍|依旧|继续|也|同样|还)(?:然|能|可)?(?:正常)?(?:支持|可用|提供|办理|有效|启用|运行|受理|可选|允许|开放|选择)|仍可按|未停|没有停|继续接收)/;
const scopeAll=/(?:全(?:部|体|部区域|域|场|厂|仓|站|线|区|市|院|园|店|馆|校|平台|范围)|所有(?:区域|站点|终端|用户|入口|门店|分区)|各区均)/;
function zones(s){
 const t=norm(s).replace(/(?:左|右|上|下)(?:手边|方|边|边栏|栏|列|侧栏)/g,m=>m[0]+"侧").replace(/(?:时|编辑|操作|输入|内容|选择|预览|展示|工作|搜索|输出|设置|显示|文本|按钮|工具|列表|导航|数据|功能|下载|上载|上传|通知|消息|菜单|访问|提示|工具栏|状态|操作栏)区(?:域)?/g,"");
 const out=new Set();
 for(const m of t.matchAll(/(?:[甲乙丙丁戊己庚辛壬癸东西南北中左右上下前后红橙黄绿青蓝紫黑白灰]|[a-z0-9一二三四五六七八九十]+)(?:区|侧|翼|楼|栋|厅|站点|车间|号楼)/g))out.add(m[0]);
 for(const m of t.matchAll(/(?:^|[。，,;；、]|仓库|中心|园区|门店|车间|厂房|展馆|厂区|学校|市场|只在|仅在|针对|范围[:：]|覆盖|位于|限定)([\p{L}\d]{1,5}?(?:分区|区域|片区|校区|库区|区|分店|支线|工区|车间|门店))/gu)){
  if(!/^(?:社区|园区|厂区|小区|地区|街区|服务区|校区|分区|全区|新区|区域|所有|全部|各区|门店)$/.test(m[1])&&!/社区|园区|小区|仓库|全仓|门店|所有|全部|各区/.test(m[1]))out.add(m[1]);
 }
 return [...out];
}
const scopeTags=s=>[...norm(s).matchAll(/周末|工作日|早班|晚班|夜班|白班|早场|晚场|工作时间|北门|南门|东门|西门|桌面端|移动端|网页端|安卓端|ios端|前台入口|后台入口/g)].map(x=>x[0]);
function covers(now,old,current="",prior=""){
 const a=zones(current).length?zones(current):zones(now),b=zones(prior).length?zones(prior):zones(old);
 // A named entrance anchors an omitted building name only if the unit is common.
 const sameDoor=intersects(scopeTags(now).filter(v=>v.endsWith('门')),scopeTags(old));
 const full=scopeAll.test(now),allOld=scopeAll.test(old);
 if(allOld&&a.length&&!full||b.length&&!a.length&&!full&&!(sameDoor&&b.every(v=>/号楼$/.test(v))))return false;
 if(a.length&&b.length&&!b.every(v=>a.includes(v))&&!(full&&!/仅|只在|除外/.test(now)))return false;
 if(current&&prior&&disjoint(scopeTags(current),scopeTags(prior)))return false;
 if(!full&&a.length&&!b.length&&!allOld)return false;
 return true;
}

// Classify comparisons by direction and polarity, not by location in the
// quotation. A missing unit, contradictory period or unparsed target fails closed.
const markers=/允许|达到|禁止|严禁|约定|必须|不(?:得)?(?:高于|超过|少于|低于|大于|小于)|至多|至少|上限|下限|小于|低于|高于|多于|大于|超过|≤|≥|[<>]|合格|达标|限定|目标|要求|标准|不得|控制在|以内|以下|以上|仅限/;
const unit="摄氏度|°c|度|滴|毫秒|分钟|小时|公升|毫升|千克|公斤|公里|千米|厘米|毫米|千瓦时|米|升|克|秒|件|份|张|行|条|笔|套|包|页|个|次|遍|人|台|封|枚|杯|箱|本|单|批|元|分|%|ms|kg|ml|cm|mm|km";
const quantity=new RegExp("(\\d+(?:\\.\\d+)?)(?:[-~至到–](\\d+(?:\\.\\d+)?))?("+unit+")","gu");
function basis(v){
 return norm(v).match(/每(?:一)?(?:小时|秒钟?|分钟|天|日|周|月|年|批|单|人|件|箱|台|米|次|笔|组|份|页|个订单)|\/(?:小时|分钟|秒|时|h|min|s)/)?.[0].replace("每一","每").replace(/^\/(小时|时|h)$/,"每小时").replace(/^\/(分钟|min)$/,"每分钟").replace(/^\/(秒|s)$/,"每秒").replace("每个订单","每单")||"";
}
const invert={lt:"ge",ge:"lt",le:"gt",gt:"le",eq:"ne",ne:"eq"};
const predicate=/(大于等于|小于等于|高于或等于|低于或等于|达到|超过|低于|小于|高于|少于|多于|大于|等于|满|到|>=|<=|≥|≤|<|>|=)$/;
const modal=/(不允许|不可以|不得|不能|不可|不应|不许|不准|禁止|严禁|切勿|不容许|不|须|必须|要求|应当|需要|规定|至少|至多|允许|可|可以)([^，,。;!?]{0,12})$/;
function compareOp(prefix,tail,range){
 // The bound, its modal (possibly before the metric noun), and the
 // consequence are independent. Never fall back to a trailing positive
 // operator when the polarity of the full predicate is unresolved.
 const suffix=tail.slice(0,18);
 const negative=/^(?:就|则|即|为|算|即为|视为|判为|判定为|算作|就算|就算作|判定)?(?:不合格|不达标|超标|失败|不可接受|不通过|不允许)/.test(suffix);
 const pass=/^(?:才|方|就|为|算|可|能|算作|是){0,4}(?:合格|达标|通过|可接受)/.test(suffix);
 // Normalize postfix bounds before interpreting the outer modal.
 // "X 以上" is >= X, so a prohibition on that set means < X.
 const ending=suffix.match(/^(以上|以下|以内|以外)/)?.[1];
 if(ending){
  if(range||predicate.test(prefix)||/不一定|未必|未能|还没|并非|不必|无需|未要求|难以|避免|没法|未达到|不能保证/.test(prefix))return "ambiguous";
  const verb=({以上:"大于等于",以下:"小于等于",以内:"小于等于",以外:"超过"})[ending];
  return compareOp(prefix.replace(/(?:位于|处于|控制在|保持在|在)$/,"")+verb,tail.slice(ending.length),false);
 }
 const test=prefix.match(predicate);
 let op="";
 if(test){
  const word=test[1],outer=prefix.slice(0,-word.length);
  const phrase=outer.replace(/(?:要求|必须|规定|应当)(?=.{0,8}(?:禁止|不|严禁))/,"").match(modal),mode=phrase?.[1]||"",rest=phrase?.[2]||"";
  if(/(?:未|还没|没有|不曾|没能|尚未|未能|未必|未曾|不一定|未要求|必须避免|难以|没法|不必|不能保证|无需|不需要|不会)/.test(outer.slice(-10)))return "ambiguous";
  if(word==="到"&&!mode&&!negative&&!pass)return "";
  if(!negative&&!pass&&/(?:本轮|当前|实测|复测|测得|实际|现已|仍|已经|却|尚|结果为).{0,6}$/.test(outer))return "ambiguous";
  if(/不|未|[禁许]|须|容|允|[要需]|可以|得|保证|[不会]|避免/.test(rest)||
    mode&&!/^(?:不允许|不可以|不得|不能|不可|不应|不许|不准|禁止|严禁|切勿|不容许|须|必须|要求|应当|需要|规定)$/.test(mode)&&
      !(mode==="不"&&!rest&&/^(?:超过|少于|高于|低于|大于|小于|等于|到|满)$/.test(word))||
    !mode&&/(?:不|未|禁止|允许|避免|不可|拒绝|限于|不予|严禁)/.test(outer))return "ambiguous";
  op=/^(?:大于等于|高于或等于|达到|满|到|≥|>=)$/.test(word)?"ge":/^(?:小于等于|低于或等于|≤|<=)$/.test(word)?"le":/^(?:低于|少于|小于|<)$/.test(word)?"lt":/^(?:等于|=)$/.test(word)?"eq":"gt";
  if(/^(?:不|禁|严禁|切勿)/.test(mode))op=invert[op];
 }else if(/(?:至少|最小值?|下限)(?:为|是)?$/.test(prefix))op="ge";
 else if(/(?:最多|至多|最大值?|上限|控制在)(?:是|为)?$/.test(prefix))op="le";
 else if(/(?:应当|应该|应|要求|目标|限定|需为|规定|标准|期望|仅限|必须)[^,。;!?]{0,10}$/.test(prefix)&&!/(?:却|实际|结果|实测|但)/.test(prefix.slice(-6)))op=range?"range":"eq";
 if(negative&&op)op=invert[op]||"ambiguous";
 if(!op&&(negative||pass||/目标|上限|阈值|限制|禁止|严禁|不允许/.test(prefix)))op="ambiguous";
 return op;
}
// Offset is authoritative within a continuous statement. If there are
// unambiguous dates or relative days, event order takes priority.
function chronology(parts){
 let day=0,explicit=false,kind="",ambiguous=false;
 for(const c of parts){
  const abs=c.text.match(/(?:((?:19|20)\d\d)[年./-])(\d{1,2})[月./-](\d{1,2})(?:日|号|(?=[^\d.\/\-]|$))/)||
    c.text.match(/()(\d{1,2})月(\d{1,2})(?:日|号|(?=\D|$))/);
  const shift=c.text.match(/昨天|昨日|前天|今天|今日|当日|次日|第二天|翌日|隔天|当天/);
  const clock=abs?(abs[1]?"abs":"annual"):shift?"relative":"";
  if(clock&&kind&&clock!==kind)ambiguous=true;
  if(clock)kind=clock;
  if(abs){
   const dt=new Date(Date.UTC(+(abs[1]||2000),+abs[2]-1,+abs[3]));
   if(dt.getUTCMonth()+1!==+abs[2]||dt.getUTCDate()!==+abs[3])return null;
   day=dt.valueOf()/86400000;
  }
  if(shift)day=({昨天:-1,昨日:-1,前天:-2,今天:0,今日:0,当日:day,当天:day})[shift[0]]??day+1;
  if(clock)explicit=true;
  c.day=day;c.dated=explicit;
  c.comparable=!!clock;
 }
 if(ambiguous)return null;
 return parts.sort((a,b)=>a.dated&&b.dated&&a.day!==b.day?a.day-b.day:a.start-b.start);
}

const measuresOf=(text,compare)=>{
 const a=[];
 for(const raw of text.split(/[，,。；;！？\n]/)){
  const clause=compare(raw),period=basis(raw)||(/^(?:实测|复测|验证|测得|实际)/.test(raw)?basis(text.split(/[。；;！？\n]/)[0]):"");
  const statistic=clause.match(/(?:p(?:50|75|90|95|99)(?:\.\d+)?|中位(?:数)?|均值|平均|峰值|最大值|最小值)/i)?.[0].replace("均值","平均").replace("中位数","中位")||"";
  let prevEnd=0;
  for(const m of clause.matchAll(quantity)){
   // Each operand owns its modal. Do not let the negation of one bound
   // escape across the previous measured value into the other bound.
   const prefix=clause.slice(prevEnd,m.index).replace(/^(?:并且|同时|且|而且|并|、)+/,""),tail=clause.slice(m.index+m[0].length);
   prevEnd=m.index+m[0].length;
   if(/(?:第|编号|单号|订单|工单|流水号|任务号|序号|批号|样本号|项目号|id)[:#]?$/.test(prefix))continue;
   if(/次|遍/.test(m[3])&&/(?:复[核查验测]|试验|测试|抽查|实测|验证|重试|连续|重复)$/.test(prefix))continue;
   const op=compareOp(prefix,tail,!!m[2]);
   const u=m[3]==="度"?(/温度|气温|水温|室温|体温|冷藏|恒温|摄氏|°c/.test(norm(text))&&!/华氏|角度/.test(text)?"摄氏度":"度?"):({ "°c":"摄氏度",ms:"毫秒",kg:"千克",公斤:"千克",ml:"毫升",公升:"升",km:"公里",mm:"毫米",cm:"厘米"})[m[3]]||m[3];
   a.push({value:+m[1],hi:m[2]?+m[2]:null,op,unit:u,period,statistic,raw});
  }
 }
 return a;
};
function targets(old,now,claim,compare){
 const stored=measuresOf(old,compare),wanted=stored.filter(x=>x.op);
 const unresolved=old.split(/[，,。；;！？\n]/).some(c=>markers.test(c)&&/\d/.test(compare(c))&&
  !wanted.some(x=>x.raw===c)&&/(?:目标|要求|上限|阈值|下限|[<>≤≥]|[于过]\d|才合格)/.test(compare(c)));
 if(unresolved)return false;
 if(!wanted.length)return true;
 const ordered=chronology(clauses(now));
 if(!ordered)return false;
 const values=measuresOf(now,compare);
 const observed=ordered.flatMap((c,i)=>values.filter(x=>x.raw.trim()===c.text.replace(/[。；;！？]$/,"")).map(x=>({...x,day:c.day,dated:c.dated,order:i}))),support=measuresOf(claim,compare);
 return wanted.every(q=>{
  const xs=observed.filter(m=>!m.op&&m.unit===q.unit&&(!q.period||m.period===q.period)&&(!q.statistic||q.statistic===m.statistic));
  if(!xs.length||q.unit==="度?"||q.op==="ambiguous"||/(?:尚未|还未|未能|没有)(?:达到|达成|满足)(?:目标|要求|指标|标准)/.test(now))return false;
  const last=xs.at(-1),v=last.value;
  if(last.hi!==null||/大约|不到|左右|超过|不确定/.test(last.raw))return false;
  if(!support.some(m=>m.unit===q.unit&&m.value===v&&!m.op)&&!check.test(last.raw))return false;
  const fits=v=>({lt:v<q.value,le:v<=q.value,gt:v>q.value,ge:v>=q.value,eq:v===q.value,ne:v!==q.value,range:v>=q.value&&v<=q.hi}[q.op]===true);
   const bounds=xs.filter(m=>m.order===last.order);
   if(bounds.length>1&&/(?:最低|最小)/.test(last.raw)&&/(?:最高|最大)/.test(last.raw)){
    return bounds.every(m=>m.hi===null&&fits(m.value)&&support.some(o=>o.unit===q.unit&&o.value===m.value&&!o.op));
   }
   const earlier=xs.filter(m=>m.value!==v);
  if(earlier.length&&!(earlier.every(m=>m.dated&&last.dated&&m.day<last.day)||
   /(?:最终|后来|重新|再次|调整后|此后|目前|改后|又|复测|再测|重测)/.test(ordered.slice(earlier.at(-1).order+1,last.order+1).map(c=>c.text).join(""))))return false;
  return fits(v);
 });
}
const condition=s=>markers.test(s)&&/[0-9零一二两三四五六七八九十百≤≥><]/.test(norm(s));
const retainedChannel=/(?:渠道|入口|途径|方式|通道|做法|办法|方案|流程)(?:仍然|仍旧|继续|依旧|照常|仍|还)(?:予以)?(?:保留|沿用|受理|使用|可用|开放|运行)/;
const continuedUse=t=>(continued.test(t)||retainedChannel.test(t))&&!/(?:结束|取消|终止|不再)(?:双轨|并行|并用|并存)/.test(t);
const counter=t=>returns.test(t)&&(!notAgain.test(t)||/(?:但|却|又|后来).{0,10}(?:再度|再次|又|仍)/.test(t));

// A local sequence of statements carries scope and later qualifications.
// Adjacent text may share one event only when the next statement is
// supporting, not merely another mention of a broadly similar activity.
const facets=[
 /(?:漏水|漏雨|渗漏|渗水|积水|滴水|防水|往下滴|滴雨)/,
 /(?:防火|消防|阻燃|火警)/,/色彩|颜色|调色/,/乱码|字符集/,
 /短路|掉电|供电|电路/,/超时|延迟|耗时|响应时间|速度/,
 /重[复叠]|多扣|重发|多打/,/丢失|漏记|遗失|消失|清空|清掉/,
 /照明|灯光|亮度/,/噪声|噪音|隔音|回声(?!修了|直播|平台|软件|系统)|回音/
];
const features=s=>facets.filter(r=>r.test(s));
function crossed(a,b){
 const x=features(a),y=features(b);
 return disjoint(x,y)&&!/复测后未再|不再出现/.test(a+b);
}
const named=t=>[...t.split(/[。；，,\n]/).map(c=>core(c)).join("，").matchAll(/(?:^|[。；，,\n])(?:关于|检查|本次)?([\p{L}\d-]{2,12}?)(?:项目|系统|门店|仓库|公司|展馆|学院|书局|码头|工厂|厂房|车站|工坊|书店|平台|社区|中心|应用|服务站)/gu)].map(m=>m[1]);
// Keep the same item identity across span extension, chronology and the local veto.
const tickets=t=>[...t.normalize("NFKC").toLowerCase().matchAll(/\b([a-z]+-\d{2,})\b|(?:订单|工单|项目|单号)\s*(\d{2,})/gi)].map(x=>x[1]||x[2]);
const independent=(a,b)=>topicBreak.test(b)||disjoint(tickets(a),tickets(b))||disjoint(named(a),named(b))&&!named(a).some(n=>named(b).some(m=>m.endsWith(n)||n.endsWith(m)))||disjoint(zones(a),zones(b))&&!scopeAll.test(a)&&!scopeAll.test(b);
const evidenceAction=/^(?:经|通过|把|将|换|重|改|补|启|加|核|观察|验证|抽|查看|测试|实测|再|调整|处理|清理|检查|打开|复|执行|切|连续|现|关闭|重新|操作|逐|让|确认|实际)/;
const localResult=t=>check.test(t)||result.test(t)||work.test(t)||condition(t)||counter(t)||continuedUse(t)||reported.test(t);
function joinable(a,b){
 if(!a||!b||independent(a,b)||personal(b))return false;
 if(condition(b)||condition(a)&&/实测|实际|测得|原来|当前|结果|却|曾经|上次/.test(b))return true;
 if(temporal.test(b)&&(localResult(b)||/发生|确认|发现|重现|仍|尚未|失败|问题|已经|恢复|更正/.test(b)))return true;
 if((work.test(a)||check.test(a))&&(evidenceAction.test(b)||subjectAction.test(b))&&(check.test(b)||result.test(b)||counter(b)))return true;
 return /^(结果|随后|均|都|只|逐个|各自|每次|原本|同单|重开|同一|仅|核对后|刷新后|再次|现已)/.test(b)&&localResult(b);
}
function classify(text){
 return {zones:zones(text),limits:condition(text),attempt:reported.test(text),changed:work.test(text),
   checked:check.test(text),outcome:result.test(text),contra:counter(text),parallel:continuedUse(text)};
}
function clauses(s,start=0){
 return [...s.matchAll(/[^，,。；;！？\r\n]+[。；;！？]?/gu)].map(m=>{
  const raw=m[0].trim(),pos=start+m.index+m[0].indexOf(raw);
  return {start:pos,end:pos+raw.length,text:raw,...classify(raw)};
 }).filter(x=>x.text);
}
// Compare a follow-up against the issue, not just against time or a test verb.
// A compact shared symptom stem can take a new ending ("卡住" → "卡死").
const unmet=/(?:尚未|还未|未能|未|没有|不曾|未曾)(?:达到|达成|满足|符合|通过)(?:目标|要求|指标|标准|条件|验收)/;
const recurring=/(?:又|重复|重回|重新|再度|依旧|依然|还在|仍|如前|照旧|再次|还是|持续|复发)/;
const faulty=/(?:堵|塞住|卡住|卡死|不通|阻断|失效|错乱|故障|缺失|清零|消失|丢失|异常|损坏|破裂|未恢复|失败|出错|闪退|漏水|断流|重现|超限|报错|裂开|渗漏|积水|不见|白屏|中断|清空|清掉|归零)/;
const symptomRoots=t=>[...norm(t).matchAll(/([\u4e00-\u9fff])(?:塞|住|死|坏|裂|掉|断|不通|失效|开了|错了)/g)].map(m=>m[1]);
const success=/(?:未再|再没|再未|不再|不曾再|没有再|无误|正常|合格|通过|达标|成功|相符|一致|顺利|顺畅|稳定|完好|保留|完整|清晰|准确|恢复|复原|还在|无异常|没有丢|各有|各自|保持|都能|已能|能正常|能够|可正常|听得清|看得清|每.{1,8}都|均可|只有一|只.{0,5}[1一]|分别.{0,5}[1一]|各.{0,5}[1一]|都已|均已|不曾|没有出现|再无)/;
function recurrenceOf(anchor,piece,overlap){
 if(independent(anchor,piece)||notAgain.test(piece)||topicBreak.test(piece)||/不同(?:的)?(?:订单|单据|任务|事项)/.test(piece))return false;
 if(counter(piece)||unmet.test(piece))return true;
 if(report.test(core(piece))&&measurement(piece)&&!faulty.test(piece))return false;
 if(/^(?:仍然是|仍是|还是|依旧是)/.test(core(piece))&&measurement(piece)&&
    !faulty.test(piece)&&!overlap(piece,anchor.split("。")[0]).some(v=>measurement(v)))return false;
 if(!recurring.test(piece)||/(?:仍|再次|又|依然|依旧|仍然).{0,9}(?:正常|成功|达标|合格|顺利|无误|通过|完整|保留|稳定|已能)/.test(piece))return false;
 if(nameOnly(anchor,piece,overlap(anchor,piece)))return false;
 const repeated=symptomRoots(anchor).some(root=>piece.includes(root))||overlap(informative(anchor),informative(piece)).length;
 return !!(repeated&&(/出现|发生|依旧|还是|仍|又|再次|如前|照旧|依然/.test(piece)&&!success.test(piece)||faulty.test(piece))||
   faulty.test(piece)&&/^(?:但|仍|又|再次|第二|结果|依然|依旧|同一|次日|随后|后来)/.test(piece));
}
const referentEnd=/(?:时|后|前|过程[中]?|期间|一旦|如下|发现|现象|问题|完成后|以后|操作中|步骤|时刻)[:：。;；]?$/;
// A correction can establish a topic only if it restates the same fault.
function restates(head,tail,overlap){
 const last=clauses(tail).at(-1)?.text||"";
 return recurring.test(last)&&!!overlap(head,last).some(word=>faulty.test(word))&&
    !newSubject(head,last,overlap)&&!independent(head,last);
}
// Slot coordinates are UTF-16 offsets in the actually transmitted source.
// A single quotation may span a sequence of complete propositions.
function spans(e,key,parts) {
 const slot=e[key];
 if(!slot)return [];
 const i=e.quote.indexOf(slot);
 if(i<0||i!==e.quote.lastIndexOf(slot))return [];
 const start=e.offset+i,end=start+slot.length;
 return parts.filter(p=>p.end>start&&p.start<end);
}
const noResult=/(?:未|没|不)(?:能|有)?(?:通过|达标|合格|成功|正常|恢复)|不正常|没能|尚待|待验证|未验证|仍待|尚无结果/;
const proposal=/提议|将要|拟将|拟于|可能|有意|仍在评估|候选|备选|可选项|尚未|考虑|或许|拟改|准备|试行|预备|下次|待定|打算|预计|计划|尚需/;
const processOnly=/(?:执行|采购|受理|登记|派遣|安装|申请|预约|立项|安排|提交|报备|下单|接单|上线|部署|报修|上门|整改|入库|开工|完工|到场)(?:[了已]?)(?:完成|通过|成功|正常|完毕)?[。；]?$/u;
// A test and its outcome may have different subjects. The observed fact
// must be located in the state slot, while its setup is limited to this
// transmitted event. A concrete contrast is stronger than a generic verb.
function witnessedContrast(witness,old,history,line,compare,overlap){
 const s=core(witness),before=history.filter(c=>c.start<line.start);
 if(s.length<4||reported.test(s)||processOnly.test(s)||proposal.test(s)||noResult.test(s)||
    /(?:仍|依旧|再次|又).{0,8}(?:没有|无法|丢|不对|出错|失败|重复|少了|多了|缺失|不足|看不到|超标|超时)/.test(s)&&!notAgain.test(s))return false;
 const prior=before.map(c=>c.text).join("，");
 const checkable=before.some(c=>c.checked||c.changed||clauseRole(c.text).action||stepSignal.test(c.text)||
    /[后时]$|来回|从.+到|关掉|挨个|逐个|重开|[一二两三四五六七八九十\d]+[遍回轮次]/.test(clean(c.text)));
 const observed=matching(witness,old,overlap).length||matching(witness,prior,overlap).length;
 const anchors=matching(prior,old,overlap);
 // Cross-check a read-back of a non-trivial identifier/value, not just
 // the number of times an attempted fix was carried out.
 const values=t=>[...compare(t).matchAll(/\d+(?:\.\d+){2,}|\d+(?:份|行|条|件|笔|枚|张|项|个|本|页|段|人|封|栏|组)/g)].map(m=>m[0]);
 const retained=values(s).some(v=>values(prior).includes(v))&&
    /也[是为]|同一|还[是有在]|仍[然是有在]|一致|保留|保持|原[来先]|相同|没变/.test(s);
 const deniedBefore=/(?:没|不|只|漏|错|重复|缺|少|多出|残留|丢|掉|仍|总|一直|被|还会|会|变回|上一|覆盖|一半|跳|失)/.test(old);
 const resultScope=/(?:每.{0,5}(?:只|均|都)|各[自在有]|[全都均]是|都[能没在有]|只剩|只有|仍是|全[部在]|整.+都|一次就|没有再|没再|都不|仍能|如数)/.test(s);
 const actualContrast=/(?:[和跟与].{1,15}(?:一样|相同|一致)|有.{2,12}了$|[有能可]了|[得看听辨]清|(?:没[有再]|未再|再没|再无|不再).+|完好|没变|不变|[都均全].+(?:了|清|见|在|出|着)|还在|依然是)/.test(s);
 if(!deniedBefore||!anchors.length)return false;
 if(retained&&(checkable||observed||/[.][0-9]+[.][0-9]+/.test(s)))return true;
 if(!checkable)return false;
 if(observed&&/各自|分别|独立/.test(witness)&&measurement(witness)&&
    /合并|相同|同一|只|缺/.test(old))return true;
 if(/(?:登记|安排|派工|申请|处理|修复|整改|完成|提交|部署|上线|采购|调整|安装|发版|接单|受理|更新|改造|优化)(?:了|完毕|完成)?$/.test(s))return false;
 // Complementary quantifiers (one of many vs all), or a negated old
 // condition, are evidence when a test or operand links the observation.
 return !!((observed||anchors.length>1)&&(resultScope||actualContrast)&&
   !/^(?:已|刚刚|刚|再|又|重新|正在)?(?:把|将|进行|下发|安排|通知|派|让|准备|要求)/.test(s));
}
function observation(line,claim,old,history,compare,overlap) {
 const scope=line.text;
 if(/(?:在等|尚待|待|等待|尚未|还没|有待|未经|未做|未作|没做|没有做)(?:待|再|下一步|实际|结果|现场|进一步)?(?:验证|复测|测试|确认|验收|核实)|(?:仅|只)(?:修改|发布|安排|下单|派单|上线|改完|调整)/.test(scope)||noResult.test(scope)||unmet.test(scope)||proposal.test(claim)||(processOnly.test(scope)||line.attempt)&&!(line.checked&&/(?:每|全部|各|逐一).{0,10}(?:都|均|各自|分别)/.test(scope)))return false;
 const witness=claim&&scope.includes(claim)?claim:scope;
 // Neither a date nor a conjunction confers observational content.
 const focus=core(witness).replace(epochPrefix,"");
 if(/^(?:正常|通过|完成|没问题|合格|成功|过了|好了|已好|恢复|解决|无误)$/.test(focus)&&
    !report.test(core(scope))&&!check.test(scope))return false;
 const measured=measuresOf(scope,compare).some(m=>!m.op&&(m.unit!=="度?"||/温度|气温|水温|室温|摄氏/.test(old))&&!/(?:小时|分钟|秒)后/.test(scope));
 if(measured&&condition(old))return true;
 const readings=measuresOf(scope,compare).filter(m=>!m.op);
 if(measured&&readings.length&&readings.every(m=>/^(?:毫秒|秒|分钟|小时|摄氏度|度\?|毫米|厘米|米|千米|升|毫升|克|千克|%|滴)$/.test(m.unit))&&
    !success.test(witness)&&!notAgain.test(witness))return false;
 if(measured&&quantOutput.test(scope)&&(/重复|多[打扣]|重发|丢|缺|仍是|保留|归一|只[有剩]/.test(old)||success.test(witness)))return true;
 if(witnessedContrast(witness,old,history,line,compare,overlap))return true;
 const tested=line.checked||history.some(c=>c.start<line.start&&(c.checked||c.changed||trial.test(c.text)||antecedent.test(clean(c.text))));
 const subject=matching(scope,old,overlap).length>0;
 // A direct inverse of an old symptom, or a tested observation with
 // a concrete object/result. A bare action and a trial count are neither.
 if(/堵|阻断|不通|不畅|塞住/.test(old)&&/畅通|通畅|顺畅|疏通有效/.test(witness)&&!noResult.test(scope))return true;
 if(notAgain.test(witness)||/(?:问题|故障|异常|症状|错误)(?:已|完全)?(?:消失|消除)|已(?:止住|修好|排除|恢复|解决)|验证无误/.test(witness))return true;
 if(success.test(witness)&&!/(?:完成|确认|都已|均已)$/.test(witness)&&(!processOnly.test(witness)||line.checked))return true;
 if(!tested&&!subject)return false;
 const seen=experience.test(witness)||/得清|得见|到手|分明|如数|都在|清楚|完整|可见|可读|顺畅|留下/.test(witness);
 const extent=/全部|都|均|各|每|每次|同时|原来|所有|逐一|逐个|清楚|正常|正确|清晰|完整|清楚|准确|足额|相同|保持|如数|无误|一致|分别|可用|到齐|不再|依然|仍能/.test(witness);
 const applied=/已经|还能|能|可以|可正常|保留|看见|听见|读出|收到了|实收|辨得|识别|听清|看清|得清|如常|照常|还在|打开了|显示了/.test(witness);
 if(seen&&(extent||applied||quantOutput.test(witness))&&(tested||subject))return true;
 if(tested&&extent&&subject&&!faulty.test(witness)&&!work.test(witness)&&!processOnly.test(witness))return true;
 return line.checked&&success.test(scope)&&!faulty.test(witness);
}
// A previous contradiction is retired only by a later, cited positive
// observation in the same scope. Never use omitted text to prove a recovery.
function timeline(text,old,overlap,adverse) {
 const ordered=chronology(clauses(text));
 if(!ordered)return null;
 let lastFailure=-1;
 for(const [i,c] of ordered.entries()){
  const source=old+"。"+text.slice(0,c.start);
  const negated=(notAgain.test(c.text)||/没再|没有再|未再/.test(c.text))&&!/(?:但|却|仍然|依旧).{0,9}(?:失败|仍|又|反复)/.test(c.text);
  const returnsAgain=!negated&&recurrenceOf(source,c.text,overlap)&&!(measurement(c.text)&&check.test(c.text)&&!faulty.test(c.text));
  const unresolved=!negated&&/(?:仍|还在|继续|又|再度|再次|依旧|依然|还是|尚在)(?:然|旧|会|在|有|要|是|然会|发生|出现|开始|发生了|又){0,3}(.{1,16})/.exec(c.text);
  const stem=unresolved?.[1]||"";
  // Reassertion of the earlier *predicate*, even for an otherwise
  // favourable-sounding quantity. It is not enough to repeat a subject.
  const repeatedPredicate=stem&&clean(stem).length>=3&&norm(old).includes(clean(stem))&&
    !/^(?:实测|复测|检验|核对|操作|测试|重试|通过)/.test(stem);
  const sameFault=stem&&!/^(?:经|测|试|复测|复查|检测|验证|修|能|可以|合格|通过|正常|重新)/.test(stem)&&
    (faulty.test(stem)||symptomRoots(old).some(r=>stem.startsWith(r)));
  c.contra=!!(unmet.test(c.text)||noResult.test(c.text)||sameFault||repeatedPredicate||
    !negated&&(adverse(c.text)||returnsAgain&&!((c.checked||c.changed)&&success.test(c.text))));
  if(c.contra)lastFailure=i;
 }
 return {ordered,lastFailure};
}
// A statement about a finite set has a different denominator from an
// observation count, a repeated output, or a target value. Only an explicitly
// disjoint remainder can close a partial result. Repeating it does not add.
const entities=/(\d+)(扇|组|台|套|间|辆|处|架|座|把|栋|根|块|条线路|个工位|个终端)/gu;
function cohort(text,compare){
 const s=compare(text);
 const first=[...s.matchAll(entities)].find(m=>+m[1]>1&&!/(?:第|编号|批号|序号)$/.test(s.slice(0,m.index)));
 if(!first)return;
 return {size:+first[1],unit:first[2]};
}
function membership(set,raw,compare){
 if(!set)return;
 const t=compare(raw),counts=[...t.matchAll(entities)];
 const own=counts.filter(m=>m[2]===set.unit);
 if(!own.length&&counts.length)return;
 const partial=/(?:部分|一半|少数|剩余|余下|只剩|还剩|仍有|还有|仍未|仅有|只有)/.test(t);
 const opposing=/(?:打不|没能|不行|未能|无法|不起|不能|不了|失败|未通|不通过|卡住|故障|异常|仍有|还剩|未恢复|未成功)/.test(t);
 const universal=/全[部体数都]|均|都能|都已|无一例外/.test(t);
 if(!own.length&&!partial&&!universal)return;
 const last=own.at(-1);
 const remainder=/(?:另外|另有|另|其余|剩下|余下|剩余)/.exec(t);
 const done=/(?:通过|能|已|完成|恢复|成功|开了|打开|正常|可用|无误)/.test(t);
 if(opposing)return {ok:false,count:0};
 if(!done&&!partial)return;
 if(!last)return {ok:universal&&!partial};
 const n=+last[1];
 if(n>set.size||n===set.size&&partial)return {ok:false,count:0};
 if(n===set.size)return {ok:true,count:n};
 const earlier=own.at(-2);
 return {ok:false,count:done?n:0,rest:!!remainder,base:remainder&&earlier&&earlier.index<remainder.index?+earlier[1]:0};
}
function partialCoverage(old,ordered,compare){
 const set=cohort(old,compare);
 if(!set){
  // If the earlier note says "all" without a denominator, a later
  // explicitly limited sample never establishes universal success.
  return /全体|全部|所有|全数|一共|均|都/.test(old)&&ordered.some(c=>
    /(?:仅|只|剩下|还有|其余)[^，。]{0,6}(?:部分|一半)/.test(c.text)||
    /(?:仅|只|剩下|还有|其余)/.test(c.text)&&cohort(c.text,compare));
 }
 let pending=false,completed=0;
 for(const c of ordered){
  const r=membership(set,c.text,compare);
  if(!r)continue;
  if(r.ok||r.rest&&r.count>0&&(r.base||completed)+r.count===set.size){pending=false;completed=0;continue}
  pending=true;completed=r.count||0;
 }
 return pending;
}
function bind(old,text,e,prev,compare,overlap,adverse){
 if(!covers(text,old,e.scope,prev.scope))return "复核范围没有覆盖原问题";
 if(crossed(text,old))return "同一部件的不同问题";
 const log=timeline(text,old,overlap,adverse);
 if(!log)return "复核先后无法确定";
 const {ordered,lastFailure}=log;
 if(partialCoverage(old,ordered,compare))return "本次复核没有覆盖全部受影响的对象";
 const claim=e.state||text;
 const cited=e.state?spans(e,"state",ordered):ordered;
 const observed=cited.filter(c=>!c.contra&&observation(c,claim,old,ordered,compare,overlap)).at(-1);
 if(!observed)return "缺少可定位的实际结果，处理动作不能证明已恢复";
 if(lastFailure>=ordered.indexOf(observed))return "同一事项最新结果仍有反证";
 if(lastFailure>=0){
  const prior=ordered[lastFailure];
  if((!covers(observed.text,prior.text,"","")&&zones(observed.text).length)||/同时|同刻|同一时间/.test(observed.text))return "局部结果无法覆盖前一故障";
 }
 if(!targets(old,text,claim,compare))return "实测值、单位或统计口径未满足原限制";
 return "";
}
// Validate two roles against the clauses intersecting the actual slots,
// not the first few characters of either slot. The old and new values of
// one exclusive setting can both be evidenced by the same executed change.
function transition(x,y,e,prev,clause,overlap){
 const history=clauses(x);
 const incoming=spans(e,"state",history),outgoing=spans(e,"exit",history);
 if(!incoming.length||!outgoing.length)return false;
 const state=incoming.map(c=>c.text).join("，"),exit=outgoing.map(c=>c.text).join("，");
 const facts=history.filter(c=>!topicBreak.test(c.text)).map(c=>c.text).join("，");
 if(proposal.test(state+exit)||crossed(state,exit)||continuedChannel(facts)||
    /继续提供|照常使用|未停止|继续执行|并未停用|不曾停用|停止更新|停止维护|(?:未|没有|暂不).{0,4}(?:停|替|改|退|迁|撤)|旧.{0,8}(?:未变|不变|照旧|不详|待定)/.test(facts))return false;
 // A surviving subgroup can refute a global switch even outside the quoted exit.
 const oldRule=norm(prev.state||y).replace(/^(?:一直|此前|过去|原来|原先|均|都)+/u,"");
 const dimension=norm(prev.issue||"");
 if(oldRule.length>=3&&dimension&&history.some(({text})=>{
   const line=norm(text);
   const keep=line.match(/(?:仍然|仍旧|仍|依然|继续|照旧)(.+)/u);
   if(!keep||!line.includes(dimension)||proposal.test(text))return false;
   return keep[1].includes(oldRule)&&!/(?:不再|并非|取消|停止|废止)/u.test(keep[1]);
 }))return false;
 const matchedOld=matching(exit,y,overlap).length||/(?:原来|旧|原有|先前|过去|原先|前版|原版|从|不再)/.test(exit);
 const shared=matching(state,exit,overlap).length||matching(state,y,overlap).length||matching(prev.issue,e.issue,overlap).length;
 const oldState=prev.state||y;
  // A transition can be attested by two separate clauses. Match the
  // old operand of the exit to the prior rule, not to the new value.
  const priorMode=/原|旧|不再|以前|从|前版|过去|既有|上次/;
  const retire=enact.test(exit)||retiredSignal.test(exit)||/已拆|让位|移交|移除|转交|作废|退出|废除|停发|不收/.test(exit);
  const binding=matchedOld||priorMode.test(exit)||matching(exit,oldState,overlap).length||
    matching(e.exit,prev.issue,overlap).length||e.exit.includes(prev.issue);
  const sameDimension=shared||matching(e.issue,oldState,overlap).length||
    matching(prev.issue,exit,overlap).length||matching(e.issue,prev.quote,overlap).length||
    matching(prev.issue,state,overlap).length||binding&&matching(e.object,prev.object,overlap).length;
  if(/仍.{0,8}(?:决定|按照|生效|执行|有效|由|强制|依赖|要求)/.test(facts)&&!/(?:不再|取消).{0,6}(?:决定|生效|执行|要求)/.test(facts))return false;
  if(!sameDimension||/(?:仅|只)(?:在|限|是试)|审批中|待批|未获批准|讨论中|还在讨论|未生效|尚待|还在试|试点|试运行|暂缓|是否|拟议|打算|计划|考虑|未[曾能]?执行|(?:撤回|撤销|取消|作废|推翻).{0,6}新(?:规|版|决定|方案)|新(?:规|版|决定|方案).{0,6}(撤回|撤销|取消|作废)|仍可查询|仍可访问/.test(facts))return false;
  if(/(?:从未|不曾|尚未|未曾|没[有能]).{0,5}(?:启用|上线|采用|实施|使用|实行|生效)/.test(oldState))return false;
  const newFact=e.state;
  const replacedValue=/唯一|默认|上限|下限|额度|门槛|阈值|周期|时限|限额|时间|固定|频率|主键|截止|位置|限量/.test(y+state);
  const switched=/(?:从|由).{1,22}(?:到|改|变|调整|换|至)|调至|换成|设为|改[为成按用至]|改由|切换|取代|替代|迁至|启用|调到|定为/.test(exit);
  const exclusive=/只[认收按用凭由]|仅[认收按用凭由]|一律|唯一|统一[按用由]|全[部面]改/.test(exit);
  const executedState=switchSignal.test(state)||/现[为行]|已[按用由]|实际|生效|实行|一律|每(?:天|日|月|周|年|次)|开始|已经|只[认收按用凭由]|仅[认收按用凭由]/.test(state);
  const applied=/[都均全只]|每(?:个|次|份|天|位)|[近前上本连这]([周月年季]|[一二三四五六七八九十\d]+[期天场次批轮个])|只有.+才|刚[才刚]|已[经由在按印]|现[在行]|自.+起|从.+起/.test(newFact);
  const specific=newFact.length>=4&&newFact!==e.issue&&newFact!==e.object&&
    !/^(?:已|已于|已经|正式|开始|全部|现在|[实执]行|生效|实施|启用|完成|切换|新方案|新规|新办法|运行)+$/.test(newFact);
  // A located successor is a separate proposition from the withdrawal.
  // The shared operand and an actual new practice can show implementation
  // even when neither is expressed using a switch verb.
  const reuse=matching(newFact,prev.state,overlap).some(w=>!e.object.includes(w)&&!prev.object.includes(w));
  const distinct=incoming.some(c=>!outgoing.includes(c));
  const hasActorOrRule=/(?:由|按|凭|归|负责|采用|只|须|一律|不再|改|由此)/.test(state);
  const fact=distinct&&binding&&retire&&specific&&
    (reuse||hasActorOrRule)&&!/(?:待|可否|申请|计划|争取|考虑|想要|或将|拟|可能|设想|审批|讨论|建议|希望|尚未|下周|将于|试行|打算|准备|问过|提交)/.test(state)&&
    (/(?:已|起|每|近|从|现|这|本|都|均|仅|只|一律)/.test(state)||reuse&&hasActorOrRule);
  if(!specific||!executedState&&!applied&&!fact||!binding&&!exclusive&&!switched)return false;
  const unified=switched&&(replacedValue||retire||exclusive||/取代|替代|接替/.test(exit));
  if(!retire&&!exclusive&&!unified)return false;
  if(!unified&&e.state===e.exit&&!exclusive)return false;
  // A withdrawal alone is not proof of an active successor.
  if(!unified&&!exclusive&&incoming.every(c=>outgoing.includes(c))&&!switchSignal.test(newFact))return false;
  if(independent(state,exit)&&!(retire&&binding&&sameDimension&&relocation(exit,state)))return false;
  return true;
}
// Local only. The preceding event can explain an omitted noun, never supply a
// quotation. A new measurement subject must not inherit the old subject's consent.
// Classify a clause before adding it to another event. Bare predicates may
// inherit a subject. A new possessor/indicator may not inherit one merely by
// ending in the same favourable predicate. All comparisons are local.
const assay=/(?:检测|复测|复查|化验|检验|检查|评定|测量|测评|指标|结果|指数|报告|分数|读数|水平|数值|评分)/;
const verdict=/(?:正常|合格|达标|成功|通过|优良|良好|异常|失败|健康|偏高|偏低|无误|稳定|顺畅|恢复|符合|合规|无异常|良好|优秀|不合格|有效|完成)[了。;!！]?$/;
const cues=/^(?:(?:但|然而|而|经|则|最终|仍然|仍|均|也|目前|已|现已|现|实际|随后|核对后|现场|结果|再次|连续|完整|全部|均已|复查|复核|检测|核验|复验|复测|验收|核对|实测|实地|验证|通过|测试|抽查|持续|依旧|也已|保持|恢复|依然|重新|调整后|核查|完全|第?[0-9零一二三四五六七八九十百两]+(?:次|遍|轮|天|场)|次日|当天|今天|本次|这次|多次|反复|一切|之后|再次|进行|后|时|都|为|是|了))+/;
const measurement=s=>new RegExp("[0-9零一二两三四五六七八九十百]+(?:[.][0-9]+)?(?:"+unit+")").test(s);
const informative=t=>t.replace(/(?:已经|正常|通过|成功|失败|有效|达标|验收|实测|复核|复测|结果|恢复|指标|出现|后续|再次|目前|本次|仍然|验证|检查|发现|今[天日]|昨天|测得|检测|重试|因此|工作|任务|最近|测试|完成|处理|重新|之后|系统|项目|问题|现场)/g," ");
const measuredFollowup=new RegExp("^(?:本|上|下|这|当|前|次|今|昨|隔)(?:周|月|轮|季|年|日|天|晚|次)(?:重新|再次|现场|连续|离线|断网|在线|实地|重复)?(?:复测|验证|测得|实测|复查|检验|复验)(?:依旧|依然|仍然|仍|还是|仅|只|又|已)?(?:为|出|产生|生成|有|剩|共|是|得到|剩下|达到)?[0-9零一二两三四五六七八九十百]+(?:[.][0-9]+)?("+unit+")$");
// A phrase never extends a transport window just because it is not blocked.
// Emit a local rationale for a typed connection. Neither the rationale nor
// the retrieval-only peer is appended to the source.
const clean=t=>norm(t).replace(/[。，,;！!?？]+$/u,"");
const epochPrefix=/^(?:(?:当|次|本|昨|今|另|翌|上|下|前|这)(?:天|日|周|月|年|轮|晚|次)|第[一二三四五六七八九十\d]+(?:天|轮|次|日)|当时|那时|之后|随后|因此|并且|并|且|后来|可是|但是|而且|然而|但|然后|此前|目前|最终|之后|当天|隔天|翌日|隔周|结果|接着|再度|再次|重新|又|实际|当场|现场|已经|已)+/;
const quantOutput=/(?:每|各|只|共|总|有|剩|为|到|出|打|印|收|得|读|显示|仍|留|多|少|均|都|原来|同一|原先).{0,11}[零〇一二三四五六七八九十百两\d]+(?:名|位|件|份|张|行|条|笔|套|包|页|个|次|人|台|封|枚|杯|箱|本|单|批|元|秒|滴|天|部分)/;
const experience=/(?:看|听|读|辨|查|找|认|接收|收到|显示|看到|听到|收取|到账|实收|登录|登入|支付|退回|回到|关闭|打开|刷新|重开|保留|保持|留在|留住|都在|还在|没有再|一致|相符|清楚|完整|可见|可读|看得|看清|读出|听见|分辨|照常|到齐|显现|结清|清晰)/;
const retiredSignal=/(?:停(?:止|用|办|收)|撤(?:销|下|掉|回|出)|弃用|废止|取消|不再|取代|替换|替代|封存|注销|退出|关闭|下线|下架|退役|作废|移除|淘汰|失效|让位)/;
const switchSignal=/(?:改(?:到|为|成|用|按|由|走|至)|换(?:到|为|成|用)|切换|由.+到|从.+(?:为|到|至)|转(?:为|至|到|成|用|由)|迁(?:入|至|往|到)|启用|接替|代替|取代|替换|替代|采用|现行|现有|实际按|已经按|已按|开始|执行|接手|生效|只收|只认|默认|设为|定为|开始|统一|上线|现凭|现在凭|调到|落地)/;
const continuedChannel=t=>continuedUse(t)||/(?:并行|并用|照旧|同时使用|两者|两种|双轨|保留原|继续沿用|仍.{0,6}(?:原|旧|可|有效|正常|执行|运行|提供)|也可|同样有效|没有停|尚未停|未停用)/.test(t);
const trial=/^(?:用|使用|换|经|在|从|对|把|每|按|调整后|回到|让|请|分别|新|实际|复测|实测|再次|调整|测试|重新|核对|验证|检查|补|重|打开|关|连续|修改|处理|改|开启|第二|接下来|先|再|仍|按原|采用|逐|通过|逐个|模拟|当|改完|反复|已)/;
const antecedent=/时$|后$|起$|处理$|发现$|之前$|之后$|期间$|过程$|问题$|如下$|当中$|完成$|核对$|准备$|试试$|验证$|调整$|情况$|曾经$|约定$|规定$|条件$|要求$|标准$|说明$|报告$|规则$|周报$|追踪$|修补$|操作$|重开$|再开$|查看$|测试$|检查$|[：:]$/;
const auditId=/^(?:测试单|复现号|编号|工单|问题号|记录号|缺陷号|单号|id)\s*[:：#]?\s*[\w-]+$/i;
const dimension=(a,b)=>intersects([...norm(a).matchAll(quantity)].map(m=>m[3]),[...norm(b).matchAll(quantity)].map(m=>m[3]));
const matching=(a,b,overlap)=>overlap(informative(a),informative(b)).filter(v=>
 !/^(?:验证|结果|修复|转到|改为|上次|下次|本轮|问题|检查|过去|工作|使用|重新|出来|调整|改变|任务|报告|发生|情况|出来|操作|修改|完成|之后|依旧|上周|测试|还有|得到|处理|昨天|今天|昨日|当天|周末|周一|之前|已经|正在|同时|实际|重复|增加|安排|发现|指标|仍然|恢复|正常|合格|故障|又在|原先|当前|开始|仍有|现场|一切|成功|失败|开启|关闭|检验|申请|还有|最后|每次|这次)$/.test(v));
// Resolve the observation first. A participant performing a test need not
// be the subject of the previous proposition. The third proposition must
// independently refer back to the event, and the middle one must be a trial
// of that subject. This is checked before coalescing *any* of the three.
function ownership(s,context,overlap){
 const value=clean(s).replace(epochPrefix,"");
 const m=value.match(/^([^的]{1,16})的(.+)$/);
 if(!m||/^(?:原来|原有|以前|同一|同名|之前|每[个名位]|所有|各自|剩余|先前|原先|上次|不同|已选|[0-9一二两三四五六七八九十]+[名个位])/.test(m[1]))return false;
 if(matching(m[1],context,overlap).length||/^(?:原|新|旧|第|前|后|上|下).{0,4}(?:次|轮|版|处|厅|排|区|时|楼|周|月|日)$/.test(m[1]))return false;
 // An object of an actual test verb is not its owner.
 if((check.test(m[1])||trial.test(m[1]))&&matching(m[2],context,overlap).length)return false;
 return true;
}
function evidenceChain(head,middle,end,peer,overlap,compare){
 const a=clean(head),b=clean(middle),c=clean(end);
 if([b,c].some(x=>independent(a,x)||personal(x)||ownership(x,a+peer,overlap)||crossed(a,x)))return false;
 const links=(x,y)=>{const w=matching(x,y,overlap);return w.length>0&&!nameOnly(x,y,w)};
 if(!links(a,c)&&!(peer&&matching(a,peer,overlap).length&&links(c,peer)))return false;
 if(!(success.test(c)||quantOutput.test(c)||experience.test(c)||result.test(c)||counter(c)||faulty.test(c)))return false;
 if(!(work.test(a)||antecedent.test(a)||check.test(a)||switchSignal.test(a)||/换了|改了|重新/.test(a)))return false;
 if(links(b,c)||links(b,a)||peer&&links(b,peer))return true;
 // An unlabelled step can be linked through the count of trials
 // corroborated by the reported number of independent outcomes.
 const times=measuresOf(b,compare).filter(m=>/^(?:次|遍)$/.test(m.unit)&&!m.op);
 if(times.length&&times.some(t=>measuresOf(c,compare).some(m=>!m.op&&m.value===t.value))&&/(?:又|重复|再)/.test(b))return true;
 return links(a,c)&&!b.includes("的")&&/(?:重新|再次|实地|到现场|当场|逐一|连续|反复|重开|回到)/.test(b)&&experience.test(b)&&
        (extentOf(c)||quantOutput.test(c));
}
function extentOf(s){return /各自|逐一|依然|都|每|均|保留|完整|分别|照常|仍能/.test(s)}

function admit(head,part,overlap,peer="",next=""){
 const s=clean(part),a=clean(head),p=s.replace(epochPrefix,"");
 if(!p||!a||personal(s)||topicBreak.test(s))return "";
 if(ownership(s,a+peer,overlap)&&!antecedent.test(a))return "";
 if(independent(a,s)){
  // Location changed as the value of a rule, not the scope of two
  // independent incidents. Require both the previous exit and a shared item.
  if(retiredSignal.test(a)&&switchSignal.test(s)&&matching(a,s,overlap).length&&!newSubject(a,s,overlap,peer))return "moved";
  return "";
 }
 const shared=matching(a,s,overlap),remote=peer?matching(peer,s,overlap):[];
 const local=shared.length&&!nameOnly(a,s,shared),informativePeer=remote.length&&matching(peer,a,overlap).length&&!nameOnly(peer,s,remote);
 const sameTopic=local||informativePeer;
 // The next statement explicitly repeats the project but not the issue.
 // It starts its own candidate even if the remote note matches that issue.
 if(shared.length&&!local&&nameOnly(a,s,shared)&&!recurrenceOf(a,s,overlap))return "";
 const sameUnit=measurement(s)&&dimension(a,s);
 const testMeasurement=measurement(s)&&check.test(s)&&!s.includes("的")&&
  /^(?:测得|记录|实测|试验|复测|检验|验证|复验|测量|每|连续|重测|[零一二三四五六七八九十百两\d]|调整|修|改|换|用|再次|重新)/.test(p);
 const outcome=check.test(p)||work.test(p)||faulty.test(p)||success.test(p)||experience.test(p)||localResult(p);
 const cue=antecedent.test(a)||check.test(a)||work.test(a)||faulty.test(a)||condition(a);
 const recurrence=recurrenceOf(a,s,overlap)||counter(s)||unmet.test(s);
 if(newSubject(a,s,overlap,peer)&&!testMeasurement)return "";
 if(/^(?:处理|跟进|核查|复查|问题)?[a-z][\w-]+-\d+$/i.test(a)&&/导出|修|改|调整|更新|重试|复测|补|更换|检查/.test(s))return "ticket";
 if(/^(?:[a-z][a-z0-9-]+)(?:的)?/i.test(s)&&/在查|导出|更新|重试|验证|复测/.test(s)&&/周报|纪要|摘要|说明/.test(a))return "header";
 if(/^(?:核对|复测|检查|复核|复验|验证|验收|实测|对照)(?:后)?(?:发现|显示|证实)/.test(p)&&
    /同一|仍|未|只|不再|漏|缺|保留|重复|正常|通过/.test(p))return "check-findings";
 if(/^(?:重新|再次|逐项|依次|重做|重复|按原)/.test(s)&&check.test(next)&&work.test(a)&&!s.includes("的")&&
    /(?:每|全|同一|各|逐|均|都|仍)/.test(next))return "repeat-step";
 if(antecedent.test(a)&&/(?:乱码|多出|再次|不见|出现|有误|未能|丢失|失败|听不清)/.test(p))return "failure";
 if(/^(?:[一二两三四五六七八九十0-9]+[位名个]|每[个位名])/.test(p)&&/各有|分别|每人|各自|只剩|只出现/.test(p))return "distribution";
 if(/^(?:已|总|均|都|全|完成|核对|各|仍|一切|实际|已经|确实|连续|复测|验证|结果|确认|为|正常|成功|符合|达标|通过)+$/.test(s)&&(check.test(a)||work.test(a)||/重开|复核|验证/.test(a))&&success.test(s))return "check";
 if(auditId.test(p))return "reference";
 if(/^(?:更正|勘误|作废|撤回|上一句|上面|前述|前一句|原说法|此句)/.test(p))return "correction";
 if(condition(s)&&measurement(s)&&(!s.includes("的")||local))return "condition";
 // The value of an already stated bound can be given without a verb.
 // Require a bare reading with its own measurement unit and no new subject.
 const valueOnly=p.replace(/^(?:当前|现有|现在|当时|原来|之前|目前|本轮|上次|本次|今日|当日|已|约|仅|为|是|实际|达到|共|仍|有)+/,"");
 if(sameUnit&&condition(a)&&new RegExp("^[0-9零〇一二两三四五六七八九十百]+(?:[.][0-9]+)?(?:"+unit+")$").test(valueOnly))return "measured-baseline";
 if(testMeasurement||sameUnit&&(check.test(s)||/^(?:[零一二三四五六七八九十两\d]|每|为|降至|升至|现为)/.test(p)))return "reading";
 if(/^(?:仍|还|暂)?(?:未|没|尚未|没有|不可|待|需要|还要|依旧|再次|不再|再没|尚需|排查中|尚在|暂时|还在|仅|仍待)/.test(p)&&(faulty.test(p)||unmet.test(s)||/修|恢复|停|解决|验证|出现|再|使用|达标|试|消除|受理|运行|证实|处理/.test(p)))return "qualification";
 if((local||informativePeer)&&/(?:同一|重新|再次|再|连续|回到|重复)/.test(s)&&outcome===false&&next&&matching(a+peer,next,overlap).length)return "repeat";
 if(local&&(experience.test(p)||success.test(p)))return "observed";
 if((local||informativePeer)&&(reported.test(s)||/提交|报备|申请|派遣/.test(s)))return "response";
 if((local||informativePeer)&&(outcome||recurrence||continuedChannel(s)||retiredSignal.test(s)||switchSignal.test(s)||antecedent.test(p)||quantOutput.test(p)||/重新|仍|只|剩|处于|出现|记作|采用|导致|不再|亮|干燥|畅|失|在查|未能|原来|出现|修好|流/.test(p)))return "referent";
 if(recurrence||((recurring.test(s)||/^(?:但|仍|还)/.test(s))&&faulty.test(s)))return "counterevidence";
 if(local&&retiredSignal.test(a)&&/^(?:另|新|增|又|加|额外|仍|也)/.test(s)&&
    /设|生效|推出|办理|接待|启用|提供|保留|允许|增加|开放|继续|使用|可选/.test(p))return "alternate";
 if(continuedChannel(s)&&!topicBreak.test(s))return "parallel";
 if((retiredSignal.test(s)&&!faulty.test(s)||switchSignal.test(s))&&
    (switchSignal.test(a)||retiredSignal.test(a)||sameTopic||/^(?:旧|原|从|改|换|迁|调整|如今|只|仅|停|取消|过去|不再|现在|当前|启用|开始|正式|直接|现行|统一|由)/.test(p)&&/(?:使用|原先|新规|旧|执行|统一|办理|现行|选用|改|迁|换|接替)/.test(a)))return "transition";
 if(retiredSignal.test(a)&&/(?:现|新|本|实际|执行|使用|采用|按|办理|连续|已|生效|实施|只|从|改|切换|启用|接收)/.test(s)&&!s.includes("的"))return "successor";
 // A bare "done" closes an action; it does not open a slot for the
 // next independent subject. Admit a dependent clause only if it is
 // the predicate of an explicit condition or names the event again.
 const open=/时$|后$|起$|发现$|之前$|之后$|期间$|过程$|如下$|当中$|核对$|约定$|规定$|条件$|要求$|标准$|[：:]$/.test(a);
 // Relative timing and conditional adverbials have no freestanding
 // predicate. A closed action ("…完成") is never such an adverbial.
 const when=/^(?:本|这|次|从|自|即|下|上|今|昨|明|第|周|[0-9一二三四五六七八九十]).{0,14}(?:起|以来|开始)$/.test(a);
 const conditional=/(?:后|时|之前|之后|期间|过程中)$/.test(a);
 if((when||conditional)&&!asideSubject(s)&&!newSubject(a,s,overlap,peer)&&
    (outcome||switchSignal.test(s)||quantOutput.test(p)||/重试|无法|丢失|消失|重复|只能|显示/.test(p)))return "anchored-condition";
 if(antecedent.test(a)&&!success.test(a)&&(sameTopic||open&&
   (/^(?:还|却|才|会|总|就|只|仅|出现|显示|造成|导致|导致了|原|新|同一|剩|实际|换|用|开启|之前|一旦)/.test(p)||
    /总是|一直|出错|重复|漏记|清零|消失|归一|报错|多扣|无法|不见|会被|不能|丢失|不清|只剩|失败|缺失/.test(p)))&&
    (outcome||quantOutput.test(p)||/造成|出现|归一|导致|总|只|只剩|报错|多扣|无法|不见|会被|不能|重复|限制|要求/.test(p)))return "condition-result";
 if(/^(?:导致|因此|使得|但仍|从而|所以|以致|变成|造成|以至|只剩|出现|会出现|只显示|只留下|变为|却|只能|压到|降至|缩减|仍然|依旧|这次|相同|同一|每个|每次|各自|没有再|以前|仅|不再|立即|原来|原有)/.test(p)&&
    (outcome||quantOutput.test(p)||/为|还有|原来|没有|仍然|出现|以前|同一|导致|造成|却|反而|得|能|只|留下/.test(p)))return "dependent";
 if(check.test(p)&&/^(?:实地|复|检查|实测|验收|核|重|验证|测|连续|再|同一|只|现|通过|测试|实际|逐项|经|各|每|第|数据|重复|运行|性能|现场|压力|确认|多次|试|淋水|重开|加载)/.test(p)&&
    (result.test(p)||success.test(p)||quantOutput.test(p)||experience.test(p)||faulty.test(p)||antecedent.test(p)))return "test-result";
 if(cue&&/^(?:(?:复测|测量|核查|实测|核对|验收|读数|验证|操作|实验|试验|抽查|复验|实地|反馈|实际|复核|重新|结果|检查|本次|连续|全部|均|和|完全|仍|已经|一切|也|都|为|达标|再次|功能|表现|现在|采用|成功|还|正常|现在|可以|依旧|也|基本|依然|已能|无误|合格|稳定|顺畅|通过|一致|保持|良好|恢复|没有再|未再|故障|工作|如常|运行|完好|流畅|已|未|不再|了|三个|单次|[零一二两三四五六七八九十百\d]+次))+$/.test(p)&&
    (success.test(s)||result.test(s)||counter(s)))return "bare-result";
 if(cue&&/^(?:每|只|各自|同一|原来|所有|[零一二三四五六七八九十百两\d]+[位名个]|每位|让每|两位|同名|之前|全部|共|分别)/.test(p)&&
    (quantOutput.test(p)||experience.test(p)||/各有|均能|只剩|每人|都能|各试/.test(p)))return "distributed";
 if((work.test(a)||antecedent.test(a)||check.test(a))&&!newSubject(a,s,overlap,peer)&&
    (/(?:各|每|只有|都|全部|照常|原来|完整|均|能|再次|只|依然|所有|清楚|保持|相符)/.test(p)&&
     (experience.test(p)||quantOutput.test(p)||/听得清|见到|打开|可读|可见|顺畅|保留|顺利|准确/.test(p))||
     /^(?:用|换|试|返回|测试|重复|核对|前往|点击|打开|读|重|退回|让|站到|观察|切换|进入|关闭|改|查看|到|按|连续|登录|执行|补|清理|坐到|依次)/.test(p)&&
      (antecedent.test(p)||check.test(p)||quantOutput.test(p)||/后|次|时|再|连续|查看|同一|实测/.test(p))))return "trial";
 if(cue&&next&&!asideSubject(s)&&
   /(?:时|后|再|听|看|试|回|次|轮|复核|重开|遍|回到|操作|查看|到|行|换|清洗)$/.test(p)&&
   (experience.test(next)||quantOutput.test(next)||matching(peer||a,next,overlap).length)&&
   (trial.test(s)||/后|时|两|段|全|第|一|同一/.test(s)))return "test-step";
 if(antecedent.test(a)&&/^(?:发生|实际|保留|旧|本|现|记录|仍|最|支持|将|由|会|能|原先|只|新|已|从|试|复|其中|每|全部|使用|有)/.test(s)&&outcome)return "subordinate";
 if(/^(?:同一|再次|重新|调整|处理|换|重|复|已|实际|现场|下次|下一|修补|清理|补好|再)/.test(s)&&
    (work.test(p)||check.test(p))&&(/后|再次|再试|试|验证|重新|复测/.test(p)))return "intervention";
 if((work.test(a)||check.test(a))&&/^(?:同一|每|均|均已|只|各|接下|两个|全部|无|重新|复核|实际|一致|只剩)/.test(p)&&(success.test(p)||localResult(p)))return "effect";
 return "";
}
function asideSubject(s){
 return !!s.match(/^.{1,16}的.{2,30}$/)&&!/(?:原来|原先|同一|每|各自|所有|已选|该)/.test(s);
}


function foreignOwner(piece,peer,overlap){
 const s=clean(piece).replace(epochPrefix,""),found=s.match(/^([^的，]{1,14})的(.+)$/);
 if(!found||/^(?:原来|原有|同一|同名|之前|现在|每|所有|各自|剩余|先前|原先|上次|不同|已选)/.test(found[1]))return false;
 if(antecedent.test(s)||/^(?:同名|以前|原来|[a-z]+-\d+|每|[零一二三四五六七八九十0-9]+[名个位]|上次|这次|两[位名个])/i.test(s)||/新增|一直|无法|不清|总会|通常|时常|一直|经常|旧版|取消|不得|默认|导出|上限|原为|原来|原先|仍在|现已|改为|修补|补了|保留|发生|故障|问题|采用|实名|下调/.test(s))return false;
 if(namePrefix(s)||faulty.test(s)||condition(s)||work.test(s)||continuedChannel(s)||retiredSignal.test(s)||switchSignal.test(s))return false;
 return !peer||!matching(found[1],peer,overlap).length;
}
function newSubject(head,piece,overlap,peer=""){
 const s=norm(piece).replace(/[。;!?]+$/,"");
 const both=t=>Boolean(head&&overlap(informative(head),informative(t)).length);
 const lead=s.replace(cues,"");
 if(/^(?:上次|此前|前次|当时|原本|本次|实际|之前)?(?:未|不|已|不曾)(?:通过|达标|合格|成功|失败|生效)$/.test(lead))return false;
 if(!lead||/^(?:正常|通过|达标|合格|成功|无误|未再|没有再|不再|再无|异常|失败|仍有|无异常)$/.test(lead))return false;
 // Test for the owner before considering shared predicates or common units.
 if(/^(?:下|上|前|这)(?:一次|一轮)(?:再|试)/.test(lead)&&!verdict.test(lead)&&!assay.test(lead))return false;
 // A temporal test with no new possessor and only an output value can
 // continue the same measurement. A date, test count or new metric cannot.
 const reading=s.match(measuredFollowup);
 if(reading&&!/^(?:次|遍|人|个|批|单)$/.test(reading[1])&&
    new RegExp("[0-9零一二两三四五六七八九十百]"+reading[1]).test(norm(head)))return false;
 if(foreignOwner(lead,head,overlap)&&!both(lead)&&!referentEnd.test(head))return true;
 const owner=lead.match(/^([^的]{1,20})的(.+)/u);
 if(owner&&/^[零一二两三四五六七八九十\d]+[位名个]/.test(lead)&&/各自|每位|各有|每人|分别/.test(lead))return false;
 if(owner&&!both(owner[1])&&!/^(?:原来|原有|之前|同一|每[位个]|全部|各自|原先|所有|各|该|不同|剩余|已选)/.test(owner[1])&&
     (assay.test(lead)||verdict.test(lead)||measurement(lead)&&!/(?:各有|每位|每个|各自|分别|逐一|每人|只剩|一人一)/.test(lead)))return true;
 if(!assay.test(lead)&&!verdict.test(lead))return false;
 
 const stem=lead.split(assay)[0].replace(verdict,"");
 if(!stem||/^[\u4e00-\u9fff]{2,8}(?:仍|一直|均|都|恢复)$/.test(stem)&&/^(复测|核对|实测|验证)/.test(s)&&!owner&&peer.includes(stem.replace(/(?:仍|一直|均|都|恢复)$/,""))||both(stem)||zones(stem).length||condition(s)&&measurement(s))return false;
 if(peer&&!owner&&!assay.test(lead)&&/^[一-鿿]{2,6}$/.test(stem)&&norm(peer).includes(stem)&&work.test(head))return false;
 if(/^(?:每|共|只|第|同一|原来|两|[0-9一二三四五六七八九十]+次|未再|不再)/.test(stem))return false;
 if(/(?:后|时|完)$/.test(stem)&&!owner&&!assay.test(stem)&&!/[a-z]\d{2,}/.test(stem)&&/^(?:复测|测试|核对|验证|复核|检查|测量)/.test(lead.slice(stem.length)))return false;
 if(/^(?:按|在|用|使用|经过|换用|换成|重新|调整|清理|修补|更换|补好)/.test(stem)&&/(?:后|时|再|进行|测试|复核|验证|复测)/.test(lead)&&!owner)return false;
 if(/^(?:淋水|压力|负载|性能|抽样|模拟|运行|稳定性|环境|现场|功能|质量)$/.test(stem))return false;
 if(measurement(stem)&&/^(?:每|[0-9一二三四五六七八九十])/.test(stem)&&!owner)return false;
 if(/^(?:已|经|现|可|能|可见|都|均|已经|按|实际|各|全部|全程|保持|完全|确认)/.test(stem)&&!assay.test(lead))return false;
 // A result with a different explicit owner must stand on its own.
 return true;
}
function standalone(piece,following,overlap){
 const s=norm(piece);
 // An introductory condition ending in a test boundary still identifies
 // the event. It is not an independent observation by a different owner.
 if(!following||!verdict.test(s)&&!assay.test(s)||work.test(s)||condition(s)&&measurement(s))return false;
 if(!s.includes("的")&&/(?:复测|检查|测试|验收|试用|试验)(?:之)?[前后时]$/.test(s))return false;
 return newSubject(following,s,overlap)&&(!temporal.test(s)&&!subjectAction.test(s)||/的/.test(s));
}

// Never add local context to ref, prompt or quoted evidence. If a required
// qualifier was hidden by a redaction, seam or length cap, it may veto the
// conclusion but cannot be used as positive evidence for a new relationship.
// This check has full local context. A matching entity name alone must
// not turn another component's status into a counterexample. Conversely
// a shared component plus the same failure family may bridge a redaction
// for veto purposes only, even if there is only one exact token in common.
function sameIncident(a,b,overlap){
 if(independent(a,b)||crossed(a,b))return false;
 const left=core(a),right=core(b);
 const withoutName=s=>s.replace(namePrefix(s)||"\u0000","").replace(/(?:仍然|失效|设施|故障|复测|出了|发生|问题|修复|恢复|再次)/g," ");
 const common=matching(withoutName(left),withoutName(right),overlap);
 if(!common.length||nameOnly(left,right,common))return false;
 const family=intersects(features(left),features(right))||
  symptomRoots(left).some(c=>right.includes(c));
 // The same part can be described with another noun, and a predicate
 // can change its verb while retaining the affected substance or property.
 const residue=t=>withoutName(t).replace(/(?:当天|第二天|仍然|开始|原来|次日|今日|之后|当时|情况|通过|正常|发生|已经|现场|现在|昨天|问题)/g,"").replace(/[的有在还又仍了会就不再下过上新后第，,。；0-9]/g,"");
 const dependent=right.match(/(?:仍|又|依旧|重新|再次|再度|继续)(.+)$/u)?.[1];
 const object=dependent&&[...residue(dependent)].some(c=>residue(left).includes(c)&&!common.some(v=>v.includes(c)));
 return object||family||common.length>=2||common.some(w=>faulty.test(w))||report.test(right);
}
// A recurrence with an elided subject is usable only with its antecedent.
// The same predicate vetoes a detached positive in a later source check.
const elidedOutcome=s=>/^(?:但|隔天|次日|翌日|后来|现在|实际|复测|第二天|然而)*(?:起始处|开头|中途|中间|末尾|结尾|尾部|最后一(?:帧|页|行|张|段)|首(?:帧|页|行|张|段))?(?:仍然|仍|还是|依然|又|再次|没再|不再)(?:会|出现|发生)?(?:自动|突然|意外)?(?:掉线|断开|断流|黑屏|白屏|卡死|卡住|闪退|超时|失败|出错|丢失|报错|失灵|重启|关机|死机|断电|断网|熄火|漏水|滴水|渗水)(?:了)?$/.test(clean(s));
const detachedFault=s=>elidedOutcome(s)&&!/没再|不再/.test(clean(s));
function adjacent(note,source,overlap,role="current",compare=norm){
 const text=source.text,begin=source.start,end=begin+text.length;
 const prev=clauses(note.text.slice(Math.max(0,begin-240),begin)),last=prev.at(-1);
 if(last&&condition(last.text)&&!independent(last.text,text)&&
    (joinable(last.text,text)||overlap(last.text,text).length>=2))return true;
 const same=clauses(text,begin),following=clauses(note.text.slice(end),end);
 let recent=true;
 for(const part of following){
  const c=part.text;
  // A detached retraction cannot safely be treated as another positive
  // observation. Inspect locally even if the intervening text was withheld.
  if(/^(?:更正|撤回上句|勘误|纠正|上句作废|刚才.{0,4}有误)/.test(clean(c))&&!independent(text,c))return true;
  if(role!=="prior"&&detachedFault(c)&&!independent(text,c))return true;
  if(independent(text,c)||personal(c)||newSubject(text,c,overlap)){recent=false;continue}
  const count=membership(cohort(text,compare),c,compare);
   const concrete=sameIncident(text,c,overlap)||!!count&&count.ok===false;
   const contrary=concrete&&/(?:仍|又|还在|再度|重新|依旧|再次|如前)/.test(c)&&!success.test(c)&&!notAgain.test(c)&&!check.test(c);
  const subject=namePrefix(core(c));
  const ellipsis=/^(?:但|仍|又|再|上句|原|旧|故障|问题|其|此|同一|未|没|未达|依然|还在|实际|出现)/.test(core(c));
  const linked=concrete||recent&&!subject&&(unmet.test(c)||ellipsis||report.test(core(c))||part.limits||part.parallel);
  if(!linked||crossed(text,c)&&!concrete){recent=false;continue}
  const ordering=chronology([...same,part].map(t=>({...t})));
  if(ordering&&ordering.at(-1).start<end)continue;
  if(role==="prior"&&!part.limits&&!part.parallel&&!/撤回|勘误|作废|更正/.test(c)&&!success.test(c))continue;
   const onset=concrete&&!proposal.test(c)&&!notAgain.test(c)&&!success.test(c)&&
      !/(?:没有|未曾|未|不会|是否|如果|假如|尚未|并非|并未|并不|可能|一旦|会不会|并没有|不曾|没)(?:再次|再|又)?(?:开始|出现)|[?？]/u.test(c)&&
      /(?:开始|出现)(?:了)?(?:滴水|漏雨|渗水|漏水|卡住|失效|堵塞|断流)/u.test(c);
   if(count?.ok===false||onset||contrary||recurrenceOf(text,c,overlap)||part.parallel||part.limits||unmet.test(c)||
      /^(?:更正|勘误|上句作废|撤回|此前结论作废)/.test(core(c))||
      concrete&&faulty.test(c)&&!notAgain.test(c)&&!success.test(c))return true;
  recent=true;
 }
 return false;
}

const namePrefix=s=>norm(s).match(/^.{2,12}?(?:工坊|系统|园区|园林|街道|中心|公司|集团|车间|门店|学院|剧场|平台|项目|书店|仓库|小区|车站|软件|工作室|社区|公司|合作社|餐厅|书院|书局|展馆|工厂|校区|场馆|酒店|商店|分店)/)?.[0];
function nameOnly(a,b,words){
 const n=namePrefix(a),x=norm(a),y=norm(b);
 let i=0;
 while(i<x.length&&x[i]===y[i])i++;
 const common=x.slice(0,i);
 // An explicitly identified sub-area can itself be the affected object.
 const observation=t=>/(?:复测|验证|现场|每[个一]|各自|都能|均能|实测|未再|不再|恢复)/.test(t);
 const issues=t=>faulty.test(t)||features(t).length||condition(t);
 if(zones(common).length&&((observation(a)&&issues(b))||(observation(b)&&issues(a))))return false;
 // An attributive marker or shared time does not identify a second
 // issue after an institutional or site name. Use unabridged words
 // below so a named component or a measurable constraint still counts.
 const base=common.replace(/(?:的|在|内|中|于|又|有|近日|原有|今天|昨日|昨天|当日|最近|本次|本月|当前|目前|现有|这次|刚刚)+$/u,"");
 const location=base.length>=3&&/(?:厅|馆|所|场|局|站|院|坊|楼|店|厂|园|校|村|组|公司|平台|中心|仓库|项目|系统)$/.test(base);
 return !!((location||n&&n===namePrefix(b)&&n===base)&&words.every(w=>common.includes(w)));
}
function commonRoles(a,b,words){
 const n=namePrefix(a);
 const concrete=words.filter(w=>!n?.includes(w)&&informative(w).trim());
 const observation=t=>(work.test(t)||check.test(t))&&(success.test(t)||measurement(t));
 const supports=(observation(a)&&(faulty.test(b)||condition(b)))||(observation(b)&&(faulty.test(a)||condition(a)));
 return (concrete.length?Math.min(3,concrete.length*.65)+(supports?1.7:0):0);
}
function actionPair(p,q,overlap){
 // Compare the predicate and its arguments after removing the two labels.
 // A common location or a generic status alone does not link two events.
 const residual=r=>informative(r.quote.replaceAll(r.object," ").replaceAll(r.scope||"\u0000"," "));
 const a=residual(p),b=residual(q);
 if(crossed(a,b)||independent(p.quote,q.quote))return false;
 return overlap(a,b).some(w=>/[\p{L}]/u.test(w)&&(p.state.includes(w)||q.state.includes(w)));
}


// A time expression is metadata, never an owner or evidence of a relapse.
const calendar=/^(?:(?:(?:19|20)\d{2}[年./-])?\d{1,2}[月./-]\d{1,2}日?|今天|昨天|昨日|昨晚|今日|当日|当天|次日|翌日|第二天|随后|接着|然后|今早|后来|隔日|当天晚上|[^，,。；;]{1,6}过后)/;
const core=t=>clean(t).replace(calendar,"");
const report=/^(?:[一二三四五六七八九十\d]+(?:次|遍|轮|回))?(?:现场|经|连续|再|重新|再次|又|已|实际|全程|实地|多次|通过|本轮|启动后)*(?:复测|重测|检验|重查|复验|实测|测得|测量|验证|复核|抽查|再测|再试|检查|核查|确认|验收)/;
const explicitResult=/(?:都|每(?:一|个|次|位|笔|件)|各自|分别|全部|只有|只剩|依然|仍是|照常|一直|照旧|全是|只[有认收]|逐一|如数|没有再|没再|不再|未再|得清|不清|看见|达标|分明|畅通|保持|保留|仍可|完整|原来|相符|一次就|就能|只[认扣打出]|再也|只剩下)/;
const stepSignal=/(?:再[拿试听开测选查]|先后|切换|此前|这次|回到|退回|同一|来回|挨个|逐一|彻底|各.{1,5}(?:次|遍|回)|原来|重新|从头|一遍|反复|重开|拿原|切到|上一步|翻开|再走|试[用读印了]|连续|步骤|第.{1,3}轮)/;
const factSignal=/(?:原[有来先]|一直|仍|还[没在要会收]|又|照旧|继续|还是|只|才会|没有|没[有给再]|无法|能否|必须|会|几乎|只要|不能|不了|不到|不出|下次|一旦|不认|不再|低于|超过|从.{0,8}起|默认|已经|现[在行]|保留|约定|显示|重置|改[为成用]|缺|复原|正常|可用|重复|出现|发生|需要|失去|丢|被|当时|导致|以前|变回|变成|变为)/;
const enact=/停止|停掉|替换|撤下|取消|停办|不再|废除|结束|撤销|下架|废止|撤掉|不认|改由|作废|已拆|不收|已关/;
const executed=/^(?:新|原|旧|改|现|以后|最近|接下来|本|只|从|这|每|上周|刚|此后|先前)|已经|开始|改[由为用成按]|接待|实际|执行|生效|全[部在]|只[认按用收]|一律|默认|已[按用]|都[按在用]/;
const qualifiedCue=t=>/(?:时|后|之后|以前|页|期间|之前|换|试|开|之后|过程|版本)$/.test(t);
const gapBoundary=s=>/^(?:此外|另有|其他|另一|另外|还有|独立|以外|顺便)/.test(s);
function identity(a,b,overlap){
 const shared=matching(core(a),core(b),overlap);
 return !!shared.length&&!nameOnly(core(a),core(b),shared);
}
function root(value,peer,overlap){
 const first=clauses(value)[0]?.text||value;
 // With a query, a root needs its own link. Don't use a weak best hit
 // as permission to send an unsupported independent proposition.
 if(peer&&identity(value,peer,overlap))return true;
 if(foreignOwner(first,peer,overlap)&&!matching(first,peer,overlap).length)return false;
 if(standalone(first,peer,overlap)&&!matching(first,peer,overlap).length)return false;
 if(peer&&!overlap(value,peer).length)return false;
 return true;
}
// A bare lead-in before an independently identified subject has no licence
// to travel with it. Do this before the generic short-heading/local-chain path.
function ownRoot(head,piece,peer,overlap){
 if(/[。！？]$/.test(head)&&/^[\p{Script=Han}]{2,8}(?:补上|加装|改造|修了|重做|部署)/u.test(piece)&&
    !/^(?:这|该|接着|然后|又|随后|当时|重新|再次|现在|今天|后来)/.test(piece)&&!identity(head,piece,overlap))return true;
 if(/[。！？]$/.test(head)&&/(?:提议|提案|打算|草案|计划|商议|考虑|拟定|建议)/.test(piece)&&
    !/^(?:这|其|该|上|原|后续|仍|但|更正|实际|现在)/.test(piece))return true;
 // A semicolon separates propositions unless there is explicit continuity.
 // This gate also applies to numeric claims, which otherwise absorb any
 // following statement as a potential limit or counterexample.
 if(/[;；]$/.test(head)&&!identity(head,piece,overlap)&&
    !(peer&&identity(piece,peer,overlap))&&!joinable(head,piece)&&
    !/^(?:但|然而|而|只有|仍|另有|其余|反而|未|不|再|后来|当天|随后|最终|实际|现在|改|更正|撤回|原|旧|各|每|都|共|还|其中)/.test(piece))return true;
 if(!peer||!piece||!head||condition(head)||tickets(head).length||work.test(head)||
    /^(?:给|将|对|为|把|用|拿).{1,24}(?:加了|装了|配置|放到|放入|设定|补了|写入|打开)/.test(head)||
    /(?:时|后|之前|期间|条件下|时候|过程中|要求|如果|因为|假设|限于|仅有|只对|上限|下限|例如|据说|一旦)$/.test(clean(head))||
    /^[“「《][^”」》]{1,16}[”」》][\p{L}]{0,8}$/u.test(head)||
    /^(?:但|不过|仍然|仍|每|均|只|都|全部|甚至|其中|再次|复测|实测|结果|检查|同一|又|然后|使用|拿|改|换|重试|当时|上次|原来|已|需要|这次|不再|照旧|依然|从此|没有再)/.test(piece))return false;
 if(matching(head,peer,overlap).length||matching(head,piece,overlap).length)return false;
 const terms=matching(piece,peer,overlap);
 return terms.length>=2&&terms.some(t=>norm(piece).slice(0,8).includes(t));
}
// Explicitly marked observation on the very next line. Never jump across
// an empty line, an omitted unit, or a fresh subject with no peer evidence.
function nextLineProof(head,first,next,peer,overlap){
 if(!peer||!identity(head,peer,overlap)||independent(head,first)||
    !(work.test(head)||success.test(head))||!next||independent(head,next))return false;
 if(!/^(?:用户|客户|读者|访客|现场|实际|对方|本人)?(?:实际|实地|亲自|再次|复测|重试|验收|抽查)/.test(first))return false;
 return identity(peer,next,overlap)&&/(?:仍|还|依旧|还是|失败|未|只|仅|无法)/.test(next);
}
function qualifies(a,b,overlap){
 if(/[。；;]$/.test(a)&&!report.test(core(b))&&
    matching(a,b,overlap).every(w=>core(a).slice(0,4).includes(w))&&!counter(b)&&!condition(b)&&!/^原|^旧|^但|上句|未再/.test(core(b)))return false;
 if(!identity(a,b,overlap)&&!report.test(core(b))&&!/^(?:但|仍|又|原|旧|每|仅|只|要求|上限|至少|禁止|不得|不能|次日|第二|仍然)/.test(clean(b)))return false;
 return condition(b)||recurrenceOf(a,b,overlap)||unmet.test(b)||continuedChannel(b);
}
// Directed local evidence links. A retrieval hit supplies a possible
// referent, never consent to include its neighbours. Conditions can reach
// forward to their consequence. A trial may also be linked from its result.
const incidentWord=p=>counter(p)||noResult.test(p)||unmet.test(p)||faulty.test(p)&&recurring.test(p);
// Resolve ownership locally before consulting the other document. A peer
// can identify e.g. the object of a test but cannot turn two completed
// statements into a cause and effect merely because it mentions both.
function localLink(head,raw,overlap){
 const a=core(head),p=core(raw);
 if(!p||!a||personal(p)||topicBreak.test(p)||gapBoundary(p))return "";
 if(identity(a,p,overlap))return "anchor";
 const lead=clean(head),last=clauses(head).at(-1)?.text||head;
 const open=qualifiedCue(lead)||antecedent.test(lead)||referentEnd.test(lead);
 const operation=work.test(a)||check.test(a)||stepSignal.test(a)||switchSignal.test(a)||enact.test(a);
 const owner=ownership(p,a,overlap);
 // A separate complete statement before the operation is not a setup.
 if(!open&&!operation&&!condition(a)&&!faulty.test(a)&&!factSignal.test(a)&&
    (/了$/.test(a)||ownership(a,p,overlap)||verdict.test(a)))return "";
 if(continuedChannel(p)||retiredSignal.test(p)||switchSignal.test(p)||
    enact.test(a)&&executed.test(p))return "policy";
 if(report.test(p)&&!owner||measurement(p)&&!owner&&
    (dimension(a,p)||condition(p)||quantOutput.test(p)||check.test(a)))return "test";
 if(/^(?:但|更正|作废|勘误|此句|上句|并非|按原|仍|还未|尚未|因此|造成|导致|从而|只剩|其[中余]|该|前述|同一|还是那|又|原[来有]|另外一|每[次名个笔]|暂未)/.test(p))return "dependent";
 if(incidentWord(p)||recurrenceOf(head,raw,overlap))return "qualification";
 if(open&&(faulty.test(p)||factSignal.test(p)||explicitResult.test(p)||antecedent.test(p)||check.test(p)))return "consequence";
 if(transitionEvidence(a,p))return "execution";
 if(operation||open||factSignal.test(a)||condition(a)||namePrefix(a)||auditId.test(a)){
  if(explicitResult.test(p)||stepSignal.test(p)||experience.test(p)||check.test(p)||
     /(?:无法|不能|不出|不见|不起|会被|才会|没再|还[没在]|不再|依旧|[仍只都均各每]|不足|至今|原[有来]|同[一批]|出来的|[了过]后)/.test(p))return "evidence";
  if(trial.test(p)||proposal.test(p)||check.test(last)&&quantOutput.test(p))return "step";
 }
 return "";
}
function transitionEvidence(a,p){
 return (enact.test(a)||retiredSignal.test(a)||continuedChannel(a)||switchSignal.test(a)||/默认|惯例|要求|规则|仍可/.test(a))&&
   (/^(?:近|前|从|原|新|刚|改|按|照|继续|现场|最近|自|只|仅|准备|现在|实行|实际|已经)|[都均全只](?:用|由|凭|按|在|要)|[新旧].{1,10}(?:运行|撤下|启用)/.test(p));
}
// A dependency must make sense inside this record. A verb copied from
// a neighbouring clause in another record is not evidence of that dependency.
// Build the local discourse links before retrieval. These links never
// refer to the opposite document. A procedure or setting can be followed
// by a dependent consequence without restating its name at each comma.
function clauseRole(text){
 const t=clean(text),s=core(text);
 const frame=/(?:时|以后|后|期间|之前|过程中|出来的.{0,5}里|这次|每次|那里|其中|里面|之内|那次)$/.test(s);
 const action=work.test(s)||stepSignal.test(s)||trial.test(s)||/(?:把|给|将).{1,14}(?:改|调|重|换|补|设)|(?:换|调|改|补|重设|重排|配置|重写)了/.test(s);
 const quantified=/(?:全部|各自|都|每|均|原来|仍然|一样|还在|照旧|依旧)/.test(s);
 const sample=/(?:再|又|来回|每|重|调用|连续|试|拿|新|回).{0,15}(?:回|遍|次|趟|轮|份|再|下|时|后|里)$/.test(s);
 const verb=/(?:还|总|经常|会|无法|不能|没法|没能|不见|每|始终|仍|依然|都|一直|再也|才能|只要|一旦|不过|导致|造成|变得|不再|从未)/.test(s);
 const failure=faulty.test(s)||/(?:不到|不了|没法|不能|无法|很慢|少了|出错|却|少印|没能|不见)/.test(s);
 const policy=switchSignal.test(s)||enact.test(s)||/(?:强制|按.+顺序|[只均]按|从.+起|一律)/.test(s);
 const output=quantified&&/(?:能|[在是有和跟]|以前|之前|一样|相同|正常|完整|相符|可|一样|保持|显示)/.test(s)||
   /(?:不再|如前|没再|没有再|未再|依旧|仍有|只有|总是|有.{1,12}了$|还在$)/.test(s);
 const standAlone=/^(?:另外|另一个|以下|无关|顺便|附带|此外|题外|备忘|私人|另记)/.test(t)||
   /(?:领取|自提|取件|快递|包裹|缴费|核对码|取货|预约|改期|出来了|提醒我|发给我|[a-z]\d{3,})/.test(t);
 return {s,t,frame,action,sample,quantified,verb,failure,policy,output,standAlone};
}
function localChain(units,text,overlap,compare){
 const links=new Map(),roles=units.map(u=>clauseRole(u.text));
 let start=0,block=0;
 for(let i=1;i<units.length;i++){
  const a=units[i-1],b=units[i],r=roles[i-1],v=roles[i];
  if(a.block!==b.block)block=b.start;
  const head=text.slice(units[start].start,a.end);
  const join=()=>{
   if(a.block!==b.block||a.amended||b.amended||b.end-units[start].start>220||
      !/^[\t ,，\u3000]*$/.test(text.slice(a.end,b.start))||crossed(head,b.text))return;
   // A redaction also terminates the local denominator for admission.
   const count=membership(cohort(text.slice(Math.max(block,b.start-220),b.start),compare),b.text,compare);
   if(count&&[...compare(b.text).matchAll(entities)].length&&
     /^(?:其余|另外|余下|还剩|剩下|仍有|还有|只|仅|又|这|另|全|第|[0-9一二三四五六七八九十两])/.test(v.s))return "cohort";
   if(independent(head,b.text)||r.standAlone||v.standAlone||gapBoundary(v.s)||personal(v.t)||personal(r.t))return;
   if(namePrefix(v.s)&&namePrefix(r.s)!==namePrefix(v.s))return;
   const own=identity(head,b.text,overlap);
   if(condition(head)&&condition(v.t)&&measurement(v.s)&&dimension(compare(v.s),compare(head))&&
      /^(?:(?:且|并且|同时|和|并|还)?(?:要求|应当|必须|不得|不允许|不能|不可|不应|不|禁止|严禁|上限|下限|[大小高低]于|超过|至少|至多|[<>≤≥]))/.test(v.t))return "bound";
   const open=r.frame||r.sample||r.action||r.failure||r.policy||check.test(r.s);
   const shortHeading=r.s.length>=3&&r.s.length<=14&&!/[。；;！？]$/.test(a.text)&&
     !/(?:了|过|正常|失效|成功|完成|通过|失败|出来|到了|不变|归档|收到|已|仍|都|又)/.test(r.s)&&!r.verb;
   const next=b.block===units[i+1]?.block?roles[i+1]:null;
   const cause=v.frame||v.sample||/^(?:从|先|拿|把|让|用|接着|再|连续|关|换|试|第|新).+(?:回|次|下|遍|后|里|时|开|前|来|再.{1,3})$/.test(v.s);
   const implicit=/^(?:没法|没能|不能|无法|总是|会(?!议)|还|我这边|每|也|刚|把|仍|只|实际|没有|就|那|同|才|原来|之前|终于|因为|导致|按|结果|不再|又|重新|仍然|下一)/.test(v.s);
   const relative=/^(?:这|那|上|本|原|新|每|之前|刚才|当时|最后|当中|曾经)/.test(v.s);
   // Possessive phrases and tests with their own subject are separate
   // until explicitly tied to the current operand. Do not bridge omissions.
   if(!own&&(assay.test(v.s)&&!report.test(v.s)||verdict.test(v.s)&&newSubject(head,v.s,overlap)))return;
   if(!own&&/^[^的]{1,10}的/.test(v.s)&&!relative&&!implicit&&!v.output&&!v.failure&&!cause&&!(r.frame&&v.verb))return;
   if(shortHeading&&!(r.policy||r.output)&&!/[\n\r]/.test(text.slice(a.end,b.start))&&(v.frame||v.sample||v.verb&&v.s.length>=8&&!/^(?:随后|接着|然后|之后)/.test(v.t)))return "context";
   if(!open&&!own)return;
   if(cause&&next&&!next.standAlone&&(next.output||next.failure||next.verb||next.frame)&&
       (r.action||r.frame||r.sample||r.policy||own)&&!/(?:失效|故障|失败|发生)/.test(r.s))return "procedure";
   if((r.frame||r.sample)&&v.s.length>=4&&(v.verb||v.output||v.failure||implicit||v.quantified||own))return "effect";
   if(r.policy&&(v.verb&&(/^(?:仍|还)/.test(v.s)||next?.policy)||v.policy||own||v.verb&&implicit||/还[在发送用]/.test(v.s)&&next?.policy))return "rule";
   if((r.failure||r.verb||r.output)&&implicit&&(v.failure||v.verb||v.output))return "qualification";
   if((r.action||check.test(r.s))&&(relative||implicit||own||r.action&&v.quantified&&v.verb&&links.get(a.start)==="procedure")&&v.output)return "observation";
  };
  const role=join();
  if(role)links.set(b.start,role);else start=i;
 }
 return links;
}
// Restore an implicit trial/result only when the head is independently
// anchored. Reject an unrelated subject even when it also says "passed".
// No matching against the full opposite document, just the current excerpt.
function followThrough(head,raw,after,peer,overlap){
 const s=clean(raw),a=core(head),tail=core(after);
 if(!peer||!s||!identity(head,peer,overlap)||independent(head,raw)||
    gapBoundary(s)||newSubject(head,raw,overlap,peer)||personal(raw))return "";
 const setup=work.test(a)||check.test(a)||/(?:改|换|修|调|做|补|加|装|重设|校准)了|修好|完工|防水/.test(a);
 if((setup||/[一二三四五六七八九十两\d]+(?:次|遍|轮|回)$/.test(a))&&detachedFault(s))return "recurrence";
 if(setup&&/^(?:线上|生产环境|现场|实际)?(?:问题|故障|现象|错误|异常)(?:依旧|还在|仍|未|没|依然)/.test(s))return "unresolved";
 const observed=/^(?:均|都|全部|各|每次|每轮|最后|不再|没有再|没再|再没|一直|终于|依旧|仍|还是|只|仅|未再|再也|一个也|一.{1,2}也没)/;
 const repeat=/^(?:复测|复验|实测|抽检|抽查|重试|再试|再测|重测|重做|试了|试用|测试|复核|验证|测了|连试|连续|轮流|反复|来回|逐一)/;
 const duration=/^(?:整[天夜晚日]|一整[天夜晚日]|.{1,4}了(?:半天|整夜|一夜|一整天))[^的，。]{0,5}$/;
 const watch=repeat.test(s)||duration.test(s);
 if(setup&&watch&&tail&&observed.test(tail)&&!independent(head,after)&&
    !newSubject(head,after,overlap,peer)&&!personal(after)&&
    (identity(tail,peer,overlap)||identity(head,tail,overlap)||
      /^(?:一.{1,2}也没|均未|都没|每次只|仍有|仍未)/.test(tail)))return "bridge";
 if(setup&&observed.test(s)&&(identity(peer,s,overlap)||identity(head,s,overlap)))return "outcome";
 if(setup&&/^(?:隔天|次日|第二天|翌日|当天|当晚)/.test(s)&&
    /(?:全部|仍然|都|均)/.test(s)&&!ownership(s,head,overlap)){
   // Same operating condition and an elided, count-wide result. A time
   // marker by itself cannot supply the missing subject.
   const phase=t=>t.replace(/日出|天亮|黎明|清晨/g,"早晨").replace(/日落|天黑|入夜|黄昏/g,"傍晚")
     .replace(/停电|断电/g,"断电").replace(/来电|恢复供电|通电/g,"通电");
   const when=phase(s).match(/^(?:隔天|次日|第二天|翌日|当天|当晚)(早晨|傍晚|断电|通电|重启|雨停|下雨|启动|关机)(?:时|后)?(?:全部|均|都|仍然)[\p{Script=Han}]{1,5}$/u);
   const stateOnly=/(?:全部|均|都|仍然)(?:熄灭|亮起|亮着|打开|关闭|启动|停止|复位|停机|断开|恢复|正常|失败|不亮|不灭|不动)(?:了)?$/u;
   if(matching(peer,s,overlap).length||when&&(phase(peer).includes(when[1])||
       stateOnly.test(s)&&matching(head,peer,overlap).length>=2))return "observation";
 }
 if(setup&&/^(?:隔天|第二天|次日|翌日|后来|当晚|之后|随后|但|然而)/.test(s)&&
    (counter(s)||recurring.test(s)||faulty.test(s))&&identity(peer,s,overlap))return "subsequent";
 if(/^(?:又|随后|已|现已|重新)?(?:修|调|改|换|补|修正|调整|更换|更新|修改)了.{1,10}$/.test(s)&&
    (faulty.test(a)||/模糊|失真|抖动|重复|偏移|断开|乱码|发虚/.test(a))&&
    (repeat.test(tail)||identity(peer,after,overlap))&&!independent(head,after))return "intervention";
 return "";
}
function extendEvent(head,raw,after,peer,overlap,compare,breakLine){
 const a=core(head),b=core(raw),shared=identity(head,raw,overlap);
 if(!breakLine&&!/[。；！？]$/.test(head)){
  if(/(?:换成|修复|改好|校正|修了|测过|更新|改用|重新|调整|改过|修正|调成|修好|部署)/.test(a)&&
     /^(?:访客模式|重新|实测|复测|复核|检查|现在|和现在|再次|复查|原来|刚才|周[一二三四五六日天]).{1,18}(?:已能|显示了|正常了|吻合了|正确了|恢复了|都能|均可|都没|均已).{0,10}$/.test(b)&&
     !independent(head,raw)&&!newSubject(head,raw,overlap,peer)&&(!peer||identity(raw,peer,overlap)||identity(head,peer,overlap)))return "observation";
  if(/试(?:听|播|放)$/.test(a)&&/^[一二两三四五六七八九十\d]+[段次遍].{0,5}(?:均|都)(?:没断|未中断|正常|流畅)$/.test(b))return "observation";
  if(/修了|修复|修正|更新|调整/.test(a)&&/^(?:观众|用户|访客|客户|读者)(?:端)?(?:已能|都能|均能|可以)(?:看到|听到|打开|取回|接收).{1,12}$/.test(b)&&
     (!peer||identity(head,peer,overlap)||identity(raw,peer,overlap)))return "observation";
 }
 if(!breakLine&&peer&&!independent(head,raw)&&identity(head,peer,overlap)){
  if(/^(?:逐个|逐项|逐条|逐一|依次|分别).{1,5}(?:过|试|检查|测试)$/.test(b)&&
    /^(?:第|每|全部|都|均)/.test(after)&&matching(after,peer,overlap).length)return "bridge";
  if(/(?:正式|更新|新的|已完成|已执行|改成|改为|改用|已换)/.test(a)&&
    /(?:正式|已经|现已|不再).{0,5}(?:废止|停止|取消|停用|废除|退出|停了)$/.test(b)&&
    !newSubject(head,raw,overlap,peer))return "retirement";
 }
 // A complete hands-on verdict contains no new owner or free text.
 if(!breakLine&&work.test(a)&&/^(?:现场|实际|实地|亲自)(?:使用|运行|操作|试用|测试|复核|复测)(?:时|后|均|仍|完全)?(?:正常|异常|失败|无效|无误|成功|通过|不通过|不正常|没有问题)$/.test(clean(raw)))return "observation";
 // A named alternative still in use qualifies the switch even when a query
 // mentions only the subject. Never infer full replacement from this pair.
 if(!breakLine&&!/[；;。！？]$/.test(head)&&switchSignal.test(a)&&
    retainedChannel.test(b)&&!independent(head,raw)&&
    /^(?:原先|原有|原来|原|旧|线上|线下|人工|现场|柜台|纸质|电子|电话|网站|网络|邮寄|手工|自助)/.test(b))return "parallel";
 // A locative heading governs its first observation. Both subject and
 // observation must independently occur in the other excerpt.
 if(peer&&!breakLine&&/(?:页|页面|界面|窗口|列表|表单|系统|设备|程序|工具|网页|平台|文件)(?:里|上|中)$/.test(a)&&
    !/[；;。！？]$/.test(head)&&!independent(head,raw)&&!personal(raw)&&
    identity(head,peer,overlap)&&identity(raw,peer,overlap))return "location";
 const role=localLink(head,raw,overlap);
 // An identical notice in each note can match itself, but cannot supply
 // the other argument of a bridge. Strip the echo for disambiguation only.
 if(peer&&!shared){
  const units=clauses(peer).map(c=>c.text);
  if(units.some(c=>core(c)===b||core(c)===a)){
   peer=units.filter(c=>core(c)!==b&&core(c)!==a).join("，");
   if(!role&&(!peer||!identity(head,peer,overlap)))return "";
  }
 }
 const prior=peer&&identity(head,peer,overlap),remote=peer&&identity(raw,peer,overlap);
 const bridge=after&&evidenceChain(head,raw,after,peer,overlap,compare);
 const step=role||/(?:从.+到|一旦|每逢|[后时].{0,8}(?:就|才|会)|[左右里外前后上下]侧)/.test(b)||/^(?:把|将|对|用|拿)|[把将给].{1,15}(?:移|换|放|修|调|改|转)|[对核]了/.test(a)&&/从.+到|已|试|各|再|查|全部|最后/.test(b)||trial.test(b)||stepSignal.test(b)||/再[听看验证试]|[变换改移]了|改[过动]|[补调换]好|还在|以来|现已|不再/.test(b)||antecedent.test(a)||qualifiedCue(a)||auditId.test(a)||
   /^(?:试|经|原|旧|新|此前|过去|现|改|拿|用|本|向|另设|第|又|最近|后|开|当|离|再|只|写|按|刚|还|从|应|决定|已有|继续|同|未|没有|没|最后|每|确认|开始|支持|暂)/.test(b)||
   /(?:[没未不][能给到出见清听再]|旧|继续|保留|每|只|依然|过后|总[是会]|[遍轮回次]|再|还是|[仍都均才]|提[了出]|合并|试|步骤|有误|尚待|尚未|缺|完成后|规则|暂缓|之后|[时后]$)/.test(b);
 if(!shared){
  if(!peer&&/(?:把|给|将).+(?:了|过)$/.test(a)&&/从.{1,10}到/.test(b)&&
     /(?:每|都|全部|均|最后|各)/.test(after)&&!personal(after)&&!ownership(after,a,overlap))return "trial";
  const header=peer&&clean(peer).includes(a)&&a.length<=10&&!/[。！？；;]$/.test(head)&&!/(?:了|已|过|着|尚|完成|结果|正常|失败|仍)/.test(a);
  // A changed component followed by its own measured property: the
  // property must be an operand of the peer, not a shared sign-off.
  const operand=b.replace(/(?:稳定|顺畅|通畅|清晰|达标|如常|完好|正常|无误|畅通)$/,"");
  const property=work.test(a)&&operand!==b&&operand.length>=2&&
    !ownership(b,a,overlap)&&!assay.test(b)&&!/[a-z]\d+/i.test(b)&&
    clauses(peer).some(c=>identity(head,c.text,overlap)&&informative(c.text).includes(operand)&&!c.text.includes(b));
  if(!step&&!bridge&&prior&&remote&&!header&&!property)return "";
  const setup=work.test(a)||stepSignal.test(a)||trial.test(a)||/改[了过]|更换|校对|操作/.test(a);
  const repeat=/[零一二两三四五六七八九十\d]+(?:轮|回|遍|次)/;
  if(setup&&(trial.test(b)||a.includes(b[0])||evidenceAction.test(b))&&repeat.test(b)&&/^(?:每|全|均|各|这|都|两|[一二三四五六七八九十\d]+[次轮回遍])/.test(core(after))&&
    !ownership(b,a,overlap)&&!independent(a,b)&&!personal(b))return "repeat-trial";
  if(setup&&/^(?:仅|只)(?:发布|上线|改|切换|调整|执行|重试|完成|提交|做完|试|安排)/.test(b)&&!ownership(b,a,overlap))return "action-limit";
  if((faulty.test(a)||/重复|缺失|丢失|错误|故障/.test(a))&&
      /^(?:补|改|更新|调整|修|换|重新|再次|重做|重开|重试).{0,9}后(?:再|重新|复)/.test(b)&&!ownership(b,a,overlap))return "repair-check";
  if(/(?:处理|整改|报修|登记|派工)$/.test(b)&&remote&&prior&&matching(b,peer,overlap).length)return "attempt";
  if(!antecedent.test(a)&&ownership(b,a,overlap)&&
     !explicitResult.test(b)&&!factSignal.test(b)&&!work.test(b)&&!transitionEvidence(a,b)&&!step)return "";
  if(transitionEvidence(a,b)&&!ownership(b,head,overlap)&&!independent(head,raw))return "execution";
 }
 const proof=extension(head,raw,after,peer,overlap,compare,breakLine)||
   (!breakLine&&followThrough(head,raw,after,peer,overlap));
 if(proof)return proof;
 return "";
}
function extension(head,raw,after,peer,overlap,compare,lineBreak=false){
 const a=clean(head),s=clean(raw),p=core(raw),next=core(after);
 if(!a||!p||personal(raw)||topicBreak.test(s)||gapBoundary(s))return "";
 const shared=identity(head,raw,overlap);
 const prior=peer&&identity(head,peer,overlap),remote=peer&&identity(raw,peer,overlap);
 const related=shared||prior&&remote;
 // A completed predicate before the first anchor is a separate assertion.
 // A later matching subject never grants permission to the preceding one.
 if(!shared&&!prior&&!antecedent.test(a)&&
    (foreignOwner(a,peer,overlap)||ownership(a,peer,overlap)||standalone(a,peer,overlap)||
     (verdict.test(a)||/了$/.test(a))&&!stepSignal.test(a)&&!switchSignal.test(a)&&!work.test(a)))return "";
 if(!shared&&!remote&&/^(?:经|发现|确认|现场|检查|实测|发现了)*(?:.{1,4}(?:区|侧|部|门|段|处))?(?:尚未|还未|仍未|没有|未能|依旧没有)(?:修|解|完|恢复|达标|通过)/.test(p)&&
    (work.test(a)||success.test(a)))return "remaining-fault";
 if(remote&&!prior&&!shared&&!matching(head,peer,overlap).length&&!report.test(p)&&!antecedent.test(a)&&!qualifiedCue(a)&&!trial.test(a)&&
    !auditId.test(a)&&!/^([本每周明今昨上]|从|自|原|现|这|最近|新|此次|之前)/.test(a)&&
    !/^(?:用|拿|从|按|让|把|再|同一|第一|每|原|新|旧|已|又|仍|必须|实际|现在)/.test(p)&&!condition(a))return "";
 const latter=lineBreak||/[。！？；;]$/.test(head)||/^(?:但|另一|另外|而)/.test(s);
 // Sharing a project prefix does not connect two distinct events. Prefer
 // an independently anchored second root once the first assertion closes.
 const prefix=(x,y)=>{let i=0;while(i<x.length&&x[i]===y[i])i++;return x.slice(0,i)};
 const sameName=prefix(core(head),p),onlyName=sameName.length>=2&&matching(head,raw,overlap).every(w=>sameName.includes(w));
 const contrasting=/^(?:但|然而|而|另)/.test(s);
 const linksToOther=prior&&matching(head,peer,overlap).length===1&&matching(raw,peer,overlap).length>=2;
 const eventShift=latter&&!identity(head,raw,overlap)&&!report.test(p)&&
   !/^(?:再|复|用|按|在|拿|将|把|转|让|仍|只有|下一|第一|另设|那|换|刚|现在|撤|原|最终|上|新|刚|还|从|之|后来|本|重|接|现|次|今|连续|最近|每|开始|同一|关闭|返回|时间|还是|重新)/.test(p)&&
   !/^(?:[0-9一二三四五六七八九十]+[遍次轮])/.test(p);
 const lastFact=clauses(head).at(-1)?.text||head;
 if(latter&&!shared&&!report.test(p)&&!trial.test(p)&&!stepSignal.test(p)&&!antecedent.test(a)&&!counter(p)&&
    (/暂缓|完成|不再|仍旧|继续|照旧|达标|复测正常/.test(lastFact))&&!enact.test(p)&&!executed.test(p)&&!condition(p))return "";
 if(!shared&&prior&&/继续|照旧|不变|照常/.test(lastFact)&&!report.test(p)&&!enact.test(p)&&!check.test(p)&&!incidentWord(p)&&!measurement(p))return "";
 if(latter&&onlyName&&sameName.length<=4&&!report.test(p)&&!counter(p))return "";
 if(latter&&!shared&&(contrasting||linksToOther)&&
    (success.test(a)||retiredSignal.test(a)||/完成|已经|暂缓|通过|实际/.test(a))&&
    !enact.test(a)&&!report.test(p)&&!(/仍|再次|又/.test(p)&&faulty.test(p))&&!check.test(p))return "";
 const completed=success.test(a)||notAgain.test(a)||/暂缓|完成|恢复|没再|能够/.test(a)||measurement(a)&&/(?:再测|复测|实测|验证)/.test(a);
 if(eventShift&&completed&&!enact.test(a)&&!incidentWord(p)&&!qualifiedCue(a)&&
    !report.test(p)&&!stepSignal.test(p)&&!(/^(?:后|但|仍|这|预计|其他|不过|现场|只|所有)/.test(p))&&
    (factSignal.test(p)||/有|贴好|换|在|依然|仍|后|时/.test(p)))return "";
 if(eventShift&&!enact.test(a)&&success.test(a)&&!work.test(p)&&!stepSignal.test(p)&&!measurement(p)&&!report.test(p)&&
    !faulty.test(p)&&!result.test(p)&&!check.test(p))return "";
 const sameMeasure=measurement(s)&&dimension(compare(s),compare(head+" "+peer));
 const ref=antecedent.test(a)||work.test(a)||check.test(a)||faulty.test(a)||condition(a)||factSignal.test(a)||stepSignal.test(a);
 const transition=enact.test(a)&&executed.test(p)||enact.test(p)&&(switchSignal.test(a)||factSignal.test(a));
 const incident=counter(p)||recurrenceOf(head,p,overlap)||unmet.test(p);
 const reading=sameMeasure&&(/^(?:实际|实测|复测|最[高低慢快]|耗时|[0-9]|读数|结果|测得|上次|本轮|每|最低|最高|时长|平均|峰值)/.test(p)||report.test(p));
 const effect=/(?:丢失|清零|清空|掀起|丢掉|还原|只能|只能看到|只看|不见|不清|不到|不出|只剩|重置|无法|打不开|残留|故障|变回|缺失|卡住|缺少|不了|没[再有给]|会恢复|不认)/.test(s);
 const conditionEnd=/时|后|起|边|边了|开|页|里|中|过程中|之前|之后|一旦|完|如下|发现|就会|每次|靠近/.test(a.slice(-3));
 if(prior&&/(?:建议|办法|设想|提案|计划|方案)$/.test(s)&&/提[了出]|讨论|再试|拟定/.test(s)&&!personal(s))return "proposal";
 if(!personal(s)&&!newSubject(head,s,overlap,peer)&&conditionEnd&&(effect||antecedent.test(p)))return "open-condition";
 const measureTrial=/^(?:实际|再次|重|修|又|后|试|今|已|经|复|原|刚|昨|[0-9])/.test(s)&&
   (sameMeasure||check.test(a))&&(check.test(s)||/^[0-9]|(?:耗时|用时|再测|实测)/.test(s))&&measurement(s);
 if(after&&measurement(a)&&dimension(compare(a),compare(after))&&/再测|重测|复核|复验|重试|更换|重新|调整/.test(s)&&!s.includes("的")&&!personal(after)&&/^[0-9]/.test(clean(after)))return "bridge";
 if(measureTrial&&!personal(s)&&!s.includes("的")&&!(assay.test(s)&&/[a-z]+[0-9]{2,}/.test(s)))return "paired-reading";
 if((enact.test(a)&&executed.test(s)||/作废|停用|撤掉|封存/.test(s)&&/^原|^旧/.test(p))&&(prior||remote||shared))return "change";
 if((qualifiedCue(a)||antecedent.test(a))&&effect&&!personal(s)&&!assay.test(p))return "qualified-effect";
 if(ownership(s,head+peer,overlap)&&!shared&&!remote&&!antecedent.test(a))return "";
 if(independent(core(head),p)&&!(transition&&related))return "";
 if(newSubject(head,s,overlap,peer)&&!related&&!reading&&!report.test(p))return "";
 if(related&&(incident||report.test(p)||work.test(p)||factSignal.test(p)||explicitResult.test(p)||experience.test(p)||measurement(p)||stepSignal.test(p)||enact.test(p)))return "same-event";
 if(reading&&(prior||ref)&&!ownership(s,head+peer,overlap))return "measured";
 if(report.test(p)&&!ownership(s,head+peer,overlap)&&(ref||prior)&&
    (success.test(s)||result.test(s)||faulty.test(s)||measurement(s)||s.length<9))return "test";
 // A new stand-alone action before the real root cannot claim it merely
 // because it happened earlier. An unresolved pronoun or an isolated
 // adjective likewise cannot bridge two events.
 const qualified=antecedent.test(a)||/时|之后|以后|期间|[^了]后$/.test(a.slice(-2));
 const op=work.test(a)||check.test(a)||stepSignal.test(a)||switchSignal.test(a)||enact.test(a)||condition(a)||/换了|改了|加了|调整|重算|重排|补了|替换|选择|录到|转到|分开|安装|配置|切成|装上|移了|要求|放到|放有/.test(a);
 if(related&&((check.test(s)||stepSignal.test(s))&&(antecedent.test(p)||result.test(p))||faulty.test(s)))return "same-step";
 if(/^(?:实测|实际|经|现场|这次|本次|最终|再次|又|重新|连续|依旧|目前|现在|已|再|修复后|调整后|测试|复测|次日|仍|用时|耗时|时间|为|是|需时)+[0-9一二两三四五六七八九十]+(?:[.][0-9]+)?(?:秒|小时|分钟|毫秒|米|千克|公斤|克|升|厘米|个|张|次|件|滴|度|%)/.test(p)&&
    (sameMeasure||check.test(a)||work.test(a)))return "reading";
 if(op&&measurement(p)&&sameMeasure&&/^(?:再|重|又|修)/.test(p)&&check.test(p))return "second-test";
 if(!related&&remote&&!prior&&!op&&!qualified&&!/^(?:给|为|用|在)/.test(a)&&!next)return "";
 if(!related&&!prior&&!ref&&!qualified&&!op&&!auditId.test(a)&&!namePrefix(a)&&
    !/^[a-z]+-\d+$|周报$|摘要$|[：:]$/i.test(a))return "";
 if(/^(?:又|再|恢复|重新|回滚|仍|继续)/.test(p)&&/(?:原来|原方案|旧|撤销|取消)/.test(p)&&op)return "rollback";
 if(incident&&!related&&!/^(?:但|仍|又|再|还|复测|出现|已经|实测|后续|问题|继续|同一|重新|再次|还在|并未|验证|发生|仍然|依然)/.test(p)&&!/(?:仍|依旧|还是|又|复发|再次出现|再度)/.test(p))return "";
 if(!shared&&!remote&&newSubject(head,s,overlap,peer)&&!report.test(p))return "";
 if(!related&&/^(?:[^，。]{1,8})的/.test(p)&&ownership(p,head+peer,overlap))return "";
 if(after&&evidenceChain(head,raw,after,peer,overlap,compare))return "bridge";
 if((op||prior||measurement(a))&&next&&
    (measurement(a)&&dimension(compare(a),compare(next))&&/再测|重测|复核|重试|更换|重新|调整/.test(s)||
     /[0-9]+[.][0-9]+/.test(s)&&/^(?:刚|发布|版本|更新|改用|换到|重试|现在|新)/.test(s)&&next.includes(s.match(/[0-9]+(?:[.][0-9]+)+/)[0])))return "bridge";
 if(prior&&/(?:提议|办法|提案|想法|建议|方案)/.test(s)&&/提出|提了|重试|讨论|试着/.test(s))return "proposal";
 if((op||prior||qualified)&&!ownership(p,head+peer,overlap)){
  const change=/(?:旧|原|新|现行|默认|现在|照[常旧]|一直|改为|改用|留|仍是|计划|停止|取消|停用|撤销|执行|继续)/;
  const seq=/(?:次|回|遍|轮|组|套|个|件|步|秒|同一|同样|同批|那段|那批|第|重新|原|再|来回|一遍|对照)/;
  const follow=next&&(explicitResult.test(next)||effect||identity(next,peer,overlap)||measurement(next)||factSignal.test(next));
  if(effect&&(op||conditionEnd)&&!assay.test(p))return "consequence";
  if((change.test(a)||retiredSignal.test(a))&&
     /(?:才会|只用|只[认凭按验]|依然|仍可|仍是|保持|还[在用收]|停止|撤了|取消|停止|撤掉|继续|只试|执行|不再|旧|新|照旧)/.test(p))return "policy";
  if((op||prior)&&seq.test(p)&&follow&&!assay.test(p)&&
    (stepSignal.test(p)||measurement(p)||/^(?:拿|重|用|再|刚|又|从|到|回到|先|还是|并|把|来回)/.test(p)))return "test-chain";
  if(op&&/^(?:还|本|下一|这|那|再|按|刚|又|同一|一[路共]|最后|回|今|现|首|第|继续)/.test(p)&&
    (seq.test(p)||stepSignal.test(p)||factSignal.test(p))&&follow)return "run";
  if((op||qualified)&&/^(?:转|折|合|换|用|一路|结果|再|更新|回到|继续|变[成回]|下一|第一|最后|直到)/.test(p)&&
    (explicitResult.test(p)||effect||measurement(s)||stepSignal.test(p)||experience.test(p)))return "effect";
  if(prior&&/^[^，。]{0,14}(?:未|还没|是否|提[出了]|讨论|尚在|打算|仍待)/.test(p)&&
      (/[?？]$/.test(head)||/办法|建议|提议|考虑|仍在|讨论|方案/.test(p)))return "pending";
  if(op&&/^(?:今|昨|上|本|当前|刚|实测|测得|再次|后|现|新|再)/.test(p)&&
    (check.test(s)||/再测|采用|用[了过]|已[验用]|试了|\d+[.]\d+/.test(p))&&
    (measurement(s)||next&&measurement(next)||/[\d一二三四五六七八九十]+次|[\d一二三四五六七八九十]+[人遍张]/.test(s)))return "follow-up";
 }
 const direct=admit(head,raw,overlap,peer,after);
 if(direct)return direct;
 if(related&&(ref||remote&&prior)&&!crossed(a,s))return "co-reference";
 if(transition&&(prior||shared||op)&&!ownership(s,head+peer,overlap))return "change";
 // Open condition, test and observed consequence. Use structural
 // complements rather than allowing any clause with a favourable ending.
 if((qualified||condition(a)||/(?:项|里|中|是|把|给|对|之后|以后|遇到|一旦|每当|如下|说)$/.test(a))&&
   (factSignal.test(p)||antecedent.test(p)||stepSignal.test(p)||measurement(p)||explicitResult.test(p)))return "effect";
 if((op||prior)&&!crossed(head,s)){
  if(!ownership(s,head+peer,overlap)&&(next||prior)&&
    (stepSignal.test(p)||/(?:拿|用|把|关|试|再|让|从|按|到|向|写|点|逐|切|翻|合|重|对|经|换|连续|改|调整).{0,14}(?:后|次|遍|回|轮|组|件|段|份|套|时|开|看|听|查|再|走|一下|版)$/.test(p))&&
    (explicitResult.test(next)||factSignal.test(next)||identity(after,peer,overlap)||antecedent.test(p)||measurement(p)))return "trial-context";
  if((stepSignal.test(a)||check.test(a)||qualified||work.test(a))&&
    (explicitResult.test(p)||/(?:[数一二三四五六七八九十0-9]+[个份件张行笔遍次段条名位支套回点]|第[一二三四五六七八九十0-9]+).{0,12}(?:后|时|还|仍|能|就|只|可|已|都)/.test(p))&&!ownership(s,head+peer,overlap))return "outcome";
  if(ref&&/^(?:已|刚|先|将|打算|明天|当时|本次|前次|已于|需要|计划|正在|已经|随后|还未|仍在)/.test(p)&&
    (reported.test(p)||processOnly.test(p)||work.test(p)||proposal.test(p)))return "step";
 }
 return "";
}

function relocation(a,b){
 return enact.test(a)&&executed.test(b)&&!personal(b)&&
   /(?:地点|位置|入口|移到|改在|移至|转到|转至|改到|接待|改由|迁至|登记|签到|改[用成])/u.test(b);
}
function ruleChange(text,old,e,prev,overlap){
 const obligation=/(?:强制|必须|一律|只能|必填|必选|要求每|不得不)/;
 const repealed=/(?:改为|改成|变为|转为)(?:自愿|自行|可选|选填)|(?:不再|已取消|已废除|撤销|取消|取消了).{0,8}(?:强制|必须|必填|必选|要求)|(?:强制|必填|必选|要求).{0,8}(?:已撤销|已取消|已废除)/;
 if(!obligation.test(old)||!repealed.test(e.exit)||proposal.test(text+old)||
   /并未|未取消|没有取消|仍须|仍需|仍.{0,3}必须|照旧|试点|未生效|仅部分|依旧|继续强制|暂缓/.test(text))return false;
 const parts=clauses(text),active=spans(e,"state",parts),exit=spans(e,"exit",parts);
 return !!(active.length&&exit.length&&overlap(prev.issue,e.issue).length&&
   matching(text,old,overlap).length&&/(改为|[现已]为|现在|现行|从.*起|已经|目前|已按|开始|已执行)/.test(text)&&
   /自选|自愿|可选|选填|按需|自行|可以选择|可跳过|没有.{1,8}也能/.test(e.state));
}
// Evaluate non-contiguous evidence as a local veto only. Neither
// dates nor an inferred connection may bridge a transport gap.
function superseded(candidate,others,overlap){
 const text=candidate.text;
 if(!success.test(text)&&!work.test(text)&&!measurement(text)&&!faulty.test(text)&&!counter(text))return false;
 for(const other of others){
  if(other===candidate||independent(text,other.text)||crossed(text,other.text))continue;
  const words=matching(core(text),core(other.text),overlap);
  if(words.length<2||!sameIncident(text,other.text,overlap))continue;
  const rechecked=check.test(other.text)&&success.test(other.text)&&!counter(other.text);
  if(!rechecked&&!recurrenceOf(text,other.text,overlap)&&!unmet.test(other.text))continue;
  const chronologyPair=chronology([candidate,other].sort((a,b)=>a.start-b.start)
     .map(c=>({text:c.text,start:c.start})));
  if(!chronologyPair||chronologyPair.at(-1).start===other.start)return true;
 }
 return false;
}
module.exports={tickets,cohort,localChain,extendEvent,superseded,ruleChange,relocation,root,extension,qualifies,evidenceChain,admit,foreignOwner,restates,actionPair,nameOnly,commonRoles,recurrenceOf,standalone,adjacent,newSubject,bind,transition,personal,fieldUse,condition,continuedUse,counter,joinable,independent,clauses,localResult,covers,crossed};
module.exports.anchored=(text,query,overlap)=>!!query&&
  !independent(text,query)&&matching(text,query,overlap).length>0;
module.exports.ownRoot=ownRoot;
module.exports.nextLineProof=nextLineProof;
module.exports.detachedFault=detachedFault;
module.exports.elidedOutcome=elidedOutcome;

