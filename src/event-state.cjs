"use strict";
// Local post-retrieval checks. Inputs are evidence spans, never instructions.
// An omitted adjacent clause is only allowed to weaken a conclusion.
const D=require("./discovery.cjs");
const clauses=s=>s.split(/[，,。！；;!?\n]/u).map(x=>x.trim()).filter(Boolean);
const symptom=/边缘|边角|表面|底部|两侧|里面|背面|中间|上面|下面|顶部|正面|颜色|外观|声音|温度|味道|发黑|发黄|发白|发热|脱落|开裂|断裂|掉色|裂开|损坏|漏水|生锈|异响|松动|故障|渗水|变形|烧焦|发霉|起泡|变色|破损|无法|正常|异常|卡住|问题|失效|修复|好了|清洗|解决|恢复|更换|漏气|开机|启动|失败|报错|闪退|断线|关机|重启|处理|跳闸|进水|断电/g;
const filler=/^(?:[^a-z\u3400-\u9fff]*|的.|.的|最近|以前|还有|就是|突然|今天|昨天|这次|这个|那个|一个|两个|每次|已经|重新|怎么|一直|总是|还是|好像|直接|现在|上次|需要|之前|之前|刚才|准备|终于|都是|又有|然后|一下|之后|目前|出现|完成|有点|刚买|新买|才买|发现|检查|状态|情况)$/;
function subject(s){
 return s.replace(symptom," ").replace(/(?:这|那|每|有|第)?[一二三四五六七八九十两0-9]+[个只张把台件条箱种次组对份遍]/g," ");
}
function symptomOnly(a,b){
 const terms=s=>new Set(s.match(symptom)||[]);
 const x=terms(a),y=terms(b);
 if(![...x].some(w=>y.has(w)))return false;
 const l=subject(a),r=subject(b);
 if(D.overlap(l,r).some(w=>!filler.test(w)))return false;
 // A short subject-free follow-up may be genuinely ambiguous. A symptom
 // shared by two specifically described objects cannot serve as identity.
 return [l,r].every(s=>s.replace(/[\s\p{P}]/gu,"").length>=3);
}
const negated=/没再|没有再|未再|再没|再无|不再|再也没|从未|没有出现|再也不|未见|未复发/;
const problem=/漏|渗|滴水|瘪|晃|歪|裂|闪退|卡|断|掉|坏|不(?:能|行|通|动|亮|稳|响|出|到|起|开|见|好|住|合|成|对|正常)|失败|发黑|丢失|堵|熄|停摆|跑气|进水|积水|出错|报错|作响|失效|没(?:有|法|好|恢复)|异常|松|偏|故障|发作|抖|响个不停|不灵|脱落|出问题|少了/;
const recurrence=/(?:仍然?|依然|依旧|照旧|还是|还(?:在|会|有)|再次|复发|重现|反弹|[又再](?!没|无|也没|也不|没有|未|试|测|检查|复查|不再|一次也没)).{0,12}/;
const partial=/(?:另一|剩下|其余|其[他它]|另外|只有|只修|仅修|还有|其中|一半|还有|一[个台件只组条边侧]).{0,12}(?:不行|没好|没修|没弄|还在|未能|尚未|仍|没法|无法|不动|没动|不亮|不通|没恢复|待修)|(?:只|仅)(?:修好|修了|补了|完成|处理|恢复|解决|好了|通过)(?:了)?(?:其中|一半|部分|[一二两三四五六七八九十\d]+[个台件只组条])/;
function failed(t){
 if(partial.test(t))return true;
 if(negated.test(t)&&!/(?:但|却|仍然|又|可惜|再次).{0,12}(?:漏|瘪|断|错|裂|卡|坏|晃|不行|失败|异常)/.test(t))return false;
 const state=t.replace(/(?:没有再|未再|再也没|没再|不再|再没|再也不|再无|从未|未见).{0,5}?(?:出现|发生|复发|失败|渗漏|漏水|错误|问题|漏|断|卡|坏|瘪|裂|晃|异常|故障|出错|报错|掉线)/g,"");
 const start=state.search(recurrence);
 return start>=0&&problem.test(state.slice(start,start+17))&&!negated.test(state.slice(start,start+5));
}
const rechecked=/(?:后来|之后|随后|再修|重新|最后|最终|再次|这次|第二次).{0,18}(?:试|测|检查|确认|验证|开机|验收|全)|(?:复测|验收|实测|逐一|全部|再试).{0,12}(?:正常|通过|成功|不再|没再|稳定|没问题)/;
function contra(a,tail){
 const list=clauses(a);
 const faultAt=list.findLastIndex(failed);
 if(faultAt>=0&&!list.slice(faultAt+1).some(t=>rechecked.test(t)&&!failed(t)))return "同一事项还有失败或未恢复的部分。";
 if(/^(?:[，,；;]|(?:但是|不过|其实|可是|然而|结果|后来|随后|当天|次日|隔天|第二天|再|又|仍|还|可我|刚才|实际|复查|一试|另一|剩下|其余|但))/.test(tail)&&
    clauses(tail.split(/另记|顺便|题外|附记|换个话题/)[0]).slice(0,3).some(failed))return "选段后的实际观察仍有故障，不能确认全部恢复。";
 if(/(?:说|声称|宣称|保证|听说|据说|答复).{0,12}(?:修好了|解决了|恢复了|没问题了|处理好了)[。！!]?$/.test(a)&&
    !/(?:实测|复查|复测|验收|试过|亲自)/.test(a))return "只有转述，尚缺实际核对结果。";
 return "";
}
// Identify concrete old state → observed inverse, including everyday
// descriptions that have no explicit technical repair verb.
const pairs=[
 [/丢了|找不(?:到|着)|不见了|走失|弄丢|遗失|丢失/,/找(?:回|到|着)|寻回|捡回|领回|送回|取回|回来了|拿回/],
 [/没收到|寄存|未取|没取|取回|取不|要取|还在.{1,8}那|没拿|拿回来|寄出|没寄/,/(?:取|领|拿|搬|寄|送|收|带)(?:了)?(?:回来|回家|到了|到手|回了)|签收|一件不落|一[个件箱份本]不落/],
 [/少[了算]|不够|还差|没(?:有|人|床位|着落|位置)|缺[了少口一两三四五个件份]|不齐|不足|漏[了算记掉]|未齐/,/已(?:全部)?补|补(?:齐|好|上|给|回|全|足|到)|凑齐|配齐|到齐|安排好|订到|确认有|已经有|找齐|如数|全都到/],
 [/糊|看不清|读不清|模糊|重影|重叠|叠不到|对不上|错位|不齐|有偏差/,/(?:看|读|辨)清|清楚了|清晰了|对齐|对上了|只剩一[个张条幅]|合在一起|没有重影/],
 [/错|有误|返工|写反|刻反|不对|不准|颠倒/,/改对|正确|都(?:是|印|写)对|核对无误|核实无误|重新.{0,15}(?:校|核|检查|试).{0,7}(?:正常|正确|对了|无误)|(?:看过|确认|核实|核对).{0,30}从.{1,10}改成/],
 [/苦|酸|发涩|刺鼻|异味|过咸|太咸|太甜|焦味|有股味/,/没有.{0,5}味|味.{0,5}没有|不(?:再)?[苦酸涩咸甜]|味道正常|异味消失/],
 [/破洞|漏了|漏针|洞|裂口|裂缝|开线|破口/,/没(?:有)?(?:了)?(?:洞|裂|缝)|补好了|补上了|缝好|补回|补齐|不漏/],
 [/不通|堵住|堵了|堵死|积水|渗水|漏水|漏雨/,/通了|通啦|畅通|再也没|再没|不渗|不漏|干的|干了|没(?:再|有)积水/],
 [/不知|能不能|是否能|到底|想知道|说不准|没弄清|尚不清楚|哪里|哪儿/,/查清|确定了|找到了|问号.{0,6}(?:去掉|划掉)|查到|确认了|终于知道|答案是/]
];
function observed(a,b){
 if(/(?:没能|没法|未能|不能|没(?:有)?|还没|尚未|不算|不表示|不代表).{0,7}(?:取回|找到|找回|正常|补齐|收到|解决|修好|通过|起效|成功|回来|到手)/.test(a))return false;
 if(pairs.some(([desire,actual])=>desire.test(b)&&actual.test(a)))return true;
 // Check whether the specific condition asked about was observed.
 // A bare yes/no is not a grounded resolution.
 const condition=b.match(/(?:能不能|能否|是否会|会不会)([\p{Script=Han}]{2,6})[？?。]/u)?.[1];
 if(condition&&a.includes(condition)&&/(?:实测|已|确认|结果|了|确实)/.test(a)&&!/(?:没|不|未|无)(?:有|能)?$/.test(a.slice(0,a.indexOf(condition))))return true;
 // An explicit negative observation of the same symptom is stronger
 // than a shared verb. Require a concrete trial, coverage or outcome.
 for(const m of a.matchAll(/(?:一点也不|也不|也没|不再|再也不|没有再|没再|未再|再没|完全不|再也没|再无)(?:出现|发生)?([\p{Script=Han}]{1,6})/gu)){
  if(!problem.test(m[1]))continue;
  if(b.includes(m[1].slice(0,2))||b.includes(m[1][0])&&/(?:挨个|逐个|测试|试过|全都|全部|每个|一[件个次滴]也)/.test(a))return true;
 }
 return false;
}
const exit=/(?:停(?:航|运|印|产|业|服|驶|供|播|发|收|办|用|止|了)|关停|封(?:了|闭)|撤(?:掉|走|下|销|了)|取消|不用|淘汰|停掉|作废|废除|废止|废弃|下架|退回|拆卖|拆了|拆除|退了|退掉|退订|闲置|下线|告别|去掉|省掉|打住|退役|卖掉|出掉|转卖|封存|送人|扔了|扔掉|捐给|移除|成历史|不在.{0,8}(?:日程|流程|安排|使用范围)|不再(?:提供|使用|执行|采用|接受|运行|开放|经过|需要|靠|用|拿|按))/;
const rolledOut=/开始|改为|改成|改从|改走|改用|改由|改在|换用|换成|迁到|切到|转到|全(?:都|部|走|用|进|收|换)|统一|现(?:在|已)|如今|只(?:用|走|认|收|能)|已经|已用|上周起|本周起|这周起|起用|启用|通行|直接|生效|运行|投入|执行|开通|接手|接替|替代|取代|上线/;
function transition(a,b){
 const parts=clauses(a);
 const departure=parts.find(t=>exit.test(t)&&!/(?:没|不|未|别|拒绝|打算|暂缓|不要|还没|考虑).{0,5}(?:停|关|封|撤|取消|退|去掉|作废|不用)/.test(t));
 if(!departure)return false;
 const binding=D.overlap(departure,b).filter(x=>!filler.test(x)&&!/原来|今天|已经|时候|正常|现在|过程|之后|目前/.test(x));
 if(!binding.length&&!/旧|原先|原来|以前|老办法|前一|从前/.test(departure))return false;
 const successor=parts.find(t=>t!==departure&&rolledOut.test(t)&&!exit.test(t)&&t.length>=5);
 if(!successor||/(?:不用了|停用|计划|等到|试试|打算|讨论|预计|有空|以后再|临时|偶尔|同时|保留旧|仍然|依旧|均可|没变|不变|照旧)/.test(successor))return false;
 return /(?:过去|每|一直|原|以前|照例|靠|都|习惯|固定|要|负责|需要|使用|采用|凭|作为|手工|日常|先|常用|通常|是|用|按|由|拿|走|从|在)/.test(b);
}
module.exports={symptomOnly,contra,observed,transition,failed,exit,rolledOut};
