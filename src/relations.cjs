"use strict";
// The library, the trial page and evaluation all use this same offline path.
// Only a verified pair can support a claim. Adjacent text can veto it.
const D=require("./discovery.cjs"), E=require("./event-window.cjs");
const local=require("./local-evidence.cjs"),state=require("./event-state.cjs");
const plan=(idx,n,history,changed)=>local.plan(idx,n,history,changed,aligned);
const uncertain=/想改|想换|希望|等到|等下周|预计|拟将|下周将|还在商量|还在商议|下月才|等通知|还没启用|没有实施|未涉及|没涉及|未覆盖|仅测试|尚未测试|不在本次|没有测|未测试|还没去|还没定|要等|答应|应该|估计|不知道|好像|或许|可能|试试看|说不定|拟议|想把|打算|准备|计划|草案|拟(?:于|用|在|将|改)|准备|打算|建议|考虑|试点|试行|暂定|预计|是否|征求意见|未定|留到下周|下周再|有望|也许|据说|听说|待定|假设|如果|要不要|尚未|有待|提议|提案|未决定|讨论中|还没决定|尚在讨论|等待排期|待(?:验证|复测|确认|验收|修复|处理|解决)|没(?:有)?(?:验收|复测|验证)|还没测|未经验证|未实测|[?？]/;
const incomplete=/临时|还得|不确定|仅仅|好了一点|大半|剩下.{0,6}(?:没|未)|还有.{0,8}(?:没|未)|要等|暂时|时不时|还是.{0,6}(?:要|失败|不|没|会|得)|这次先|不行|没好|差一点|结果.{0,12}又|回滚|恢复原(?:状|来|先|有|方案)|恢复旧|撤销决定|撤回新|更正|勘误|又(?:出现|坏|犯|断|出错|漏|报错)|复发了|仍然回|仍然要|仍然得|照样|仍(?:然|旧)?(?:跟|和|像|需|有|会|要|需|在|是|没|不|报|漏|错|卡|断|掉|出|失败)|还(?:会|有|要|没|需|在(?:漏|报错|掉|重|出错|排查))|依然|依旧|照样|时好时坏|偶尔|偶发|部分|一半|仅限|只在|仅在|其余|其他.{0,8}(?:未|没|仍)|不稳定|不成功|未通过|没有解决|有所(?:减少|改善)|减少了|缓解|好转|暂时(?:恢复|正常)|未解决|不达标|继续观察/;
const retained=/一起用|照例|还得|都行|仍按|仍用|也留|还留|随便选|轮流|都可以|先用|暂时|备用|继续在|并行|并用|并存|双轨|任选|二选一|同时支持|也可以|亦可|保留|都能用|沿用|照旧|照常|仍可|还可|依旧|继续(?:用|受理|接收|开放|有效|执行|使用|提供|接受|办理|通用)|仍然|还在用|未(?:停|撤|取消|废|关闭)|没(?:有)?(?:停|撤|取消|废|关闭)|不(?:会|予)?(?:废止|取消|停用)|例外|除外|备用|备选|过渡期|暂行|试用|可选其一/;
const exit=/取缔|拆了|撤走|拆走|已撤|丢掉|丢了|闲置|退役|停了|舍弃|放弃|退订|退租|停租|退掉|注销|退还|送人|退出使用|送走|退回(?:了|厂家|去)|从.{0,10}(?:删掉|移除)|淘汰|扔掉|已停|不用了|不再.{0,6}(?:了|用|发|办)|失效了|告别|省掉|已撤|拆掉|收进.{0,6}柜|退了|撤了|废止|作废|取消|撤掉|撤了|移除|停做|停建|下架|弃用|停止(?:使用|执行|办理|开放|受理|接收|供应|发放|运行|接单|维护|提供|采用|发售|登记|配送|服务|支持|生效)?|下线|停用|停发|停办|停收|停了|停掉|撤销|撤下|撤除|废除|终止|废弃|关闭|封存|退役|退出|取代|淘汰|替代|不再(?:用|收|接|提供|受理|接受|作为|适用|执行|发行|发放|允许|支持|开放|使用|需要|要求|采纳|采用|有效|办理|保留|认可|计入|认可|根据|决定|打开|读|存|靠|按|沿用|生效|走|印|发|算|看|设|给|凭|打印|登记|以)/;
const switchTo=/统一改|换了|改走|改在|换到|都改|全换|只留|只剩|只看|只发|只认|取而代之|搬到|只发|全用|都用|现在|全靠|全记|用满|专门|开用|换上|切成|换成|调到|移到|迁到|迁进|都能直接|一律|只通过|只提供|正式执行|只走|只剩|开始用|已经连续|已经改|刚签|都换|改(?:成|为|用|到|由|按|走|从|作|发|在)|转为|转到|换(?:成|为|用)|缩为|挪到|替换|切到|切换(?:到|为|至)|启用|上线|生效|实施|开始执行|开始使用|取代|替代|统一(?:用|由|按|从|在|走)|一律|只(?:认|用|能|收|按|凭|接受|受理|限|允许|看|开放|在)|唯一|全面采用|正式采用|现(?:在)?(?:已|用|将|由|给|按|行)|即日|今后|从今|本(?:月|周|期)起|今天起|今日起|统一以|开始(?:用|按|对|所有|不再)|已(?:正式按|把|从|用|走|完成)|改版|换装|已彻底|第一次按|这次.{1,8}采用|起按|完成.{1,6}[，,。]|所有.{1,10}都|新(?:版|制|规|法|流程|方案)|已(?:按|换|改|转|全面|经开始)|完成切换/;
const policy=/原来|原先|此前|以前|一直|一律|统一|通常|过去|原本|每[天周月年次日人]|采取|采用|实行|沿用|使用|只能|只认|只收|默认|固定|规定|办法|规则|流程|标准|要求|必须|需要|须|负责|由.{1,12}(?:管|办|处理|审核)|上限|下限|限额|计算|为准|凭|登记|办理|提交|填写|申请|发放|领取|打印|收费|入场|方式|必填|选填|按.{1,12}(?:排|算|计|分)|[用按在由以].{2,18}/;
const fault=/错|障|重复|两[张次条行份]|乱码|屏|断|异常|卡|漏|丢|慢|失败|无法|延迟|超时|超标|超出|多打|积水|缺|渗|坏|生锈|返潮|脱落|没权限|没着落|没到账|没到手|没接|没收到|没找|少了|少个|不够|发不|撕掉|断了|还没人|未能|迟迟|待办|待交|没办|不便|没了|欠|还没|降不到|对不上|损|失|不足|堵|受阻|不(?:能|到|了|开|见|出|上|进|动|通|对|全|清|准|齐|响|亮|够|可|正常|符|一致|稳|起|下来|住|着|来|去|显示)|没(?:有|了|法|能)|闪退|崩|停在|跳到|回到|消失|清空|归零|只剩|偏|掉|挤|还要|需要再|重影|发黑|模糊|破|裂|松动|反了|颠倒|虚高|混在|一片|空白|多出|少[了记显示]|少一|打不开|落下|跑到|遮住|挡住|难以|缝|导致|总是|经常|反复|总会|老是|每次.{0,12}会|翻倍|压住|较慢|发出异响|噪音|异响|关不上|开不了|挡|太淡|盖住|相反|错位|露出|挂起|不同步|看不|听不|不够|重号|问号|偏移|退回|变成同一|误|总把|只显示|比.{1,8}多|把.{1,14}(?:归到|标成|分到|当成|算进)|会把|会被|多次|看不到/;
const change=/修|调|换|改|重[装置做算写启排放建新]|补|加[了装固上]|清理|检修|维修|更新|处理|升级|加固|校[准正回]|纠正|堵住|疏通|解决|恢复|更换|替换|部署|重试|整改|清洗|维护|装好|装了|安装|排除|紧固|拧紧|清除|打磨|重新|优化|合并|拆分|去掉|挪走|校回|重结|混成|重排|重建|切到/;
const checked=/测|验|核对|抽查|重试|重开|再试|再跑|亲自|实地|逐个|逐一|实操|走查|检查|连续|实际|回访|重放|回放|现场|并排看|实走|手动|开机后|重启|试听|重复操作|观察|复查|[一二两三四五六七八九十\d]+[轮次遍天笔场]/;
const result=/不再|未再|没再|再也没|再没|再无|无误|正常|合格|通过|达标|成功|相符|吻合|一样了|一致|顺利|通畅|畅通|顺畅|稳定|完好|完整|清晰|准确|复原|还在|都(?:能|可|有|没|在|对|已|恢复|收|到|亮|只|正确|能用)|均(?:能|可|有|没|在|已|恢复|收|到|亮|只)|已(?:经)?(?:能|可|正常|看|显示|听|打开)|听得清|看得清|无异常|没(?:有)?(?:再|丢|出|漏|断|掉|错|问题)|各有|各自|只.{0,6}[1一]|全部|每.{1,12}(?:都|均|只|一)|正确|到齐|如数|如常|清楚|显示了|出现了|看到了|回来了|读出|已消失|已消除|一次也没|零故障|故障消失|恢复(?:使用|运行|了|供|通|原状)|可用|不漏|无[渗漏错]|干燥|清零|归零|保持|保留.{0,3}下来|留住|一样|都与|无重叠|全能|全记|全进|读得清|恢复供|听得见|平稳|畅通|不漏|没有再|不再|只出|均未|均无|没有出现|一切正常|如期|按时|全程无|再没有|全程没|可以正常|均为|均在|都在|均已|没出现|全都|全部通过|均通过|都通过|复测合格|无一|没有发现|能被|能连续|也能|看得到|露出来|能看到|没有.{1,6}了|恢复到|不见了|都回到|消失了/;
const negated=/未再|再未|再没|再也没有|没有再|没再|不再|无复发|未见复发/;
// Independent slots in informal notes: the earlier need, the outcome,
// and the observation that discharges it. A promise cannot fill the latter.
const need=/催了|犯愁|头疼|急需|迟迟|没法|不够用|卡着|卡在|打算找|搞不定|一直等|快到期|还没|没有|没(?:有|着落|人|法|权限|到账|法用)|找不到|没找到|待(?:办|交|确认|补)|缺|少了|落下|忘了|得把|需要|想要|想给|打算|不便|赶不上|过不去|去不了|没法|不够|不让|未能|还差|想找|等着|未到|没收|不同步|晚.{0,3}拍|打不开|总会|总是|不能|太(?:亮|暗|大|小|高|低)|看不清|读不清|听不清|出不了|对不上|坏了|找不着|卡在|少了|不亮|得找|损坏|不够|掉了|卡住|不见|赶不及|不动|断了/;
const finished=/(?:通|亮|响|好|修好|解决|办成|搞定|做好|订好|定好|约好|凑齐|补上|填好|达成|拿到|找回|赶上|有|恢复|落定|到齐|补齐|补全|处理好|完工|装好|装上|凑够|清掉|完成|修完|补完|交齐|收到|修复|恢复|处理完|齐全|到手|对上|接通|办妥|批下|通过|接上|确认|办完|消失|入账|退回|到账|拿回|收到|取到|交上|找到|看清|听清|恢复使用|修好|交付|结清|付清|结了|敲定|匹配|还清|关上|打开|取回|借到|领到|安好|结束|买到|下完|换好|办好|赶到|修成|补交|齐|补办|拆除|消停|生效|卸下|抢救回来|排除)(?:了|啦|咯|喽|！)|(?:已经|终于|总算|顺利|成功|已|全部|确认|都|均|刚刚|刚|全额).{0,10}(?:通过|办完|做完|到账|入账|交付|到手|找回|找到了|装好|解决|恢复正常|补齐|下载完|收到|能用|完成|落实|退回|收到|确认|看清|能看|能听|能打|能开|不漏|合上|可用|修复完毕|成功|拿到|坐上|找齐|干净|正常|开机|取回|订到|办妥|接到|返还|消除|对上|正常了)|(?:预订|订|约|租|买|借|拿|取|收|找|抢|接|请|领|叫|聘|换|赶|办|补|凑|排|报|签|缴|送|约)到(?:了|手)|(?:再也|一次也|一.{1,3}也|一点也|完全)(?:没有|没|不)|(?:已经|再看|现在|摸着|还是|全程|一直)(?:是)?(?:干的|稳的|亮的|干干净净|完好|清楚|清晰|畅通|正常|可用)|(?:可以|能够|能|终于)(?:看清|看见|读到|听清|听见|打开|关上|登录|上网|启动|下载|上传|访问|正常|用了)/;
const unresolved=/只是|暂时|还没|只好|没能|没法|没到|没成功|没解决|不成功|再试试|又出|仍有|大半|就能|一度|以为|希望|只修|只剩|仍然|半数|仅有|没找到|未能|没好|还差|继续等|没通过|未完成|并未|并没有|未解决|只是暂时|预计|尚未|有望|部分|还得|好了一点|有人说|可能|似乎|打算|不知道|好了吧|快好了|没了？|以为|否认|下周再/;
function achieved(a,b){
 if(!(fault.test(b)||need.test(b))||!finished.test(a)||unresolved.test(a)||E.counter(a))return false;
 if(/仅|至少|不得|达标|上限|下限|必须.{0,8}[0-9]/.test(b)&&E.condition(b))return false;
 if(/(?:报修|申请|提单|预约|工单|维修单|订单|登记|材料|配件|零件|方案|提交|通知|审批|安排|准备|排期|承诺|计划|答应|估计|派人|等人|要求).{0,6}(?:好了|到了|完成|收到|有了|通过|交了|确认)/.test(a)&&!/(?:申请|到货|审批|约到|预约|缺少|还缺|还没到|没收到|未收到|没交)/.test(b))return false;
 if(/(?:坏|渗|漏|阻|堵|失效|不通|卡住|故障|积水|异常|坏了|断了|破|损|裂)/.test(b)&&
    /^(?!.*(?:能用|已好|正常|通了|恢复|无误|没再|修好了|不再|好啦|解决|验收|干的|试过|测试|复测|都能)).*(?:修好|更换|换好|装好|交付|收到|完成|买到|订到|找到|拿到|拿回)了[。！]?$/.test(a))return false;
 return true;
}
function aligned(a,b){
 const commonQuote=[...a.matchAll(/[“「‘]([^”」’]{1,14})[”」’]/gu)].some(m=>b.includes(m[0]));
 const words=D.overlap(a,b).filter(w=>!/^(?:的.|.的|已从|现在|改成|多次|改用|通过|以上|新的|第.|以后|之前|一张|二张|在第|空缺|补上|了一|所有|正式|到了|周.|更新|规则|有了|刚才|一直|的那|流程|执行|那笔|默认|只有|导出|pdf|安卓|ios|windows|macos|成功|确认|已在|重新|不再|出现|完成|结果|设置|之后|这个|还是|已经|仍然|需要|使用|上次|一次|方案|同一|目前)$/.test(w));
 if(E.tickets(a).some(t=>E.tickets(b).includes(t)))return true;
 if(commonQuote&&words.length&&state.observed(a,b))return true;
 if(words.some(w=>w.length>=2&&/水槽|电灯|地漏|天窗|路由|雨棚|水池|水管|门禁|雨伞|门铃|车锁|门锁|抽屉|电梯|窗帘|漏水|插座|暖气|屏幕|电池|喷头|电源|开关|轮胎|灯泡|读卡|名额|回单/.test(w))&&
    (need.test(b)||fault.test(b))&&(finished.test(a)||unresolved.test(a)))return true;
 if(words.length>=2&&((need.test(b)||fault.test(b))&&(finished.test(a)||unresolved.test(a)))&&
    words.some(x=>words.some(y=>y!==x&&a.includes(x+y.slice(1))&&b.includes(x+y.slice(1)))))return true;
 const disjoint=words.some(x=>words.some(y=>x!==y&&!x.includes(y)&&!y.includes(x)&&!x.endsWith(y[0])&&!y.endsWith(x[0])));
 if(disjoint||words.some(x=>x.length>=4))return true;
 const common=words.some(x=>a.startsWith(x)&&b.startsWith(x));
 return common&&words.length>=2||words.length>=3||words.some(x=>/屋顶|水管|故障码|阀门|门锁|打印机|报警器|水泵|门禁/.test(x))&&fault.test(b)&&change.test(a);
}
function areaMismatch(a,b){
 const ids=s=>[...D.canonical(s).matchAll(/(?:^|[\s「【《，。；])([a-z]{1,8}[-_]?\d{1,6}|[一二三四五六七八九十0-9]+号|甲|乙|丙|丁|东|南|西|北)(?:门|区|馆|站|校|店|楼|厂|库|桥|线|机|路|仓|场|组|厅|车|台|室|班)/g)].map(m=>m[0].trim().slice(-2));
 const x=ids(a),y=ids(b);
 const parts=s=>[...s.matchAll(/屋顶|门锁|信箱|门铃|天窗|水龙头|电源|水管|地漏|车灯|门禁|空调|车窗|门窗|门框|门把手|电梯|插座|抽屉|车锁|屋面|马桶|窗帘/g)].map(m=>m[0].replace("屋面","屋顶"));
 const p=parts(a),q=parts(b);
 if(p.length&&q.length&&!p.some(t=>q.includes(t)))return true;
 const names=s=>[...s.matchAll(/(?:^|[，,。；])(?:检查|复测|调整|修复|更换|更新)?([\p{Script=Han}a-zA-Z0-9]{2,6}?)(?:仓库|书店|中心|公司|书屋|门店|分店|园区|小学|工厂|酒店|餐厅|医院|车站|系统|展馆)/gu)].map(m=>m[1]);
 const l=names(a),r=names(b);
 if(l.length&&r.length&&!l.some(i=>r.some(j=>i.endsWith(j)||j.endsWith(i))))return true;
 const variants=s=>[...s.toLowerCase().matchAll(/([a-z0-9甲乙丙丁])\s*(?:款|型|版|线|组|店|栋|号机)/gu)].map(m=>m[1]);
 const u=variants(a),v=variants(b);
 if(u.length&&v.length&&!u.some(k=>v.includes(k)))return true;
 return x.length&&y.length&&!x.some(v=>y.includes(v))||!D.sameScope(a,b)||E.crossed(a,b);
}
function objection(s){
 const t=s.replace(/(?:未再|再未|再没|再也没有|没有再|没再|不再|无|未见)(?:有|发生|出现)?(?:复发|问题|故障|异常|失败|报错|中断|漏水|复现)/g,"");
 return incomplete.test(t)||E.counter(t)||D.adverse(t);
}
function replacement(a,b){
 // An explicit exit plus a working successor, or an executed exclusive
 // transition with the original value grounded in the earlier text.
 if(retained.test(a)||E.continuedUse(a)||!switchTo.test(a)||uncertain.test(b.replace(/.{2}计划的/g,"")))return false;
 const from=a.match(/(?:由|从|原先的?|原来的?)([^，,。；]{1,18}?)(?:改(?:成|为|用|由|到)|换(?:成|为)|切换(?:到|至)|切到|挪到|搬到|迁到|调到|转为)/);
 const oldValue=from&&(b.includes(from[1])||D.overlap(b,from[1]).length>0);
 const exclusive=/(?:一律|统一|全面|只(?:认|接受|收|能|允许|用|走|凭|按|受理)|唯一|全部改|强制|必须|默认改)/.test(a);
 const retired=exit.test(a);
 if(!retired&&!oldValue&&!/(?:统一|一律|全面|唯一|全都|只(?:能|用|认|走|收|允许|接受|受理))/.test(a))return false;
 if(!retired&&!oldValue&&!/(?:现在|改|今天|本周|开始|启用|以后|今后|已经|现已|正式|生效|从|以后|现行|新规|新制|即日起)/.test(a))return false;
 if(retired&&!oldValue&&fault.test(b)&&!/(?:原本|过去|以前|原来|一直|采用|固定|默认|每次|一律|必须|原先|规则|习惯|以往)/.test(b)&&
    !D.overlap(a.split(/[，,。；;\n]/).find(v=>exit.test(v))||"",b).length)return false;
 // Reject a competing change from the same organization when the old
 // method and the actual exit do not share an object or a policy dimension.
 if(retired&&!oldValue){
  const clause=a.split(/[，,。；;\n]/).find(v=>exit.test(v))||"";
  const words=D.overlap(a,b);
  if(!oldValue&&words.length<=2&&!D.overlap(clause,b).length&&!/旧|原先|原来/.test(clause))return false;
  let prefix=0;while(prefix<a.length&&a[prefix]===b[prefix])prefix++;
  const detail=words.filter(w=>!a.slice(0,prefix).includes(w)&&!/(?:^的|的$|改成|已从|时候|现在|之后|以前|原来|开始|第一)/.test(w));
  if(prefix>=3&&detail.length<=1&&!D.overlap(clause,b).length&&!/原|旧|之前|老|一律|唯一/.test(clause)&&!exclusive)return false;
  if(/故障|无法|覆盖|失效|失败|异常|报错|问题|损坏|漏水|进不去|不显示/.test(b)&&!D.overlap(clause,b).length&&!/旧|原来|老/.test(clause))return false;
 }
 if(retired&&!/(?:了|全|正式|今天|刚|只|从|现在|已|正式|开始|启用|新规|下线|本周|今天|停止|从|原|旧|全|不再|统一|今后|替代|取代)/.test(a)&&!oldValue)return false;
 if(!retired&&!oldValue&&!exclusive)return false;
 if(/(?:会|就|总).{0,6}(?:覆盖|报错|失效|丢失|清空|闪退|漏掉|崩溃|卡住|错误|坏掉|掉线)/.test(b)&&!oldValue)return false;
 if(fault.test(b)&&!policy.test(b)&&!oldValue&&!/(旧|原有|原来|老).{0,14}(?:停用|废止|取消|退役)/.test(a))return false;
 if(!retired&&!oldValue&&(!policy.test(b)||fault.test(b)))return false;
 return true;
}
function verdict(job,n,o){
 const a=job.left.text,b=job.right.text;
 const make=(relation,reason)=>({relation,label:D.labels[relation]||"未建立关联",reason,left:a,right:b});
 const topic=message=>make("topic",message);
 if(!local.verify(job.left,n,job.right)||!local.verify(job.right,o,job.left))return empty("原文或证据范围已变化。");
 if(!aligned(a,b)||areaMismatch(a,b)||state.symptomOnly(a,b))return make("none","两段的对象、位置或故障不同。");
 const now=D.interval(a),before=D.interval(b);
 if(now&&before&&now[1]<before[0])return topic("新记录描述的是更早的事件，不能用来确认后续变化。");
 if(!E.covers(a.replace(/办公区/g,"办公场所"),b.replace(/办公区/g,"办公场所")))return topic("核对范围未覆盖旧记录。");
 if(uncertain.test(a))return topic("新记录仍含计划、疑问或未经验证的说法。");
 const contrary=state.contra(a,n.text.slice(job.left.start+a.length,job.left.start+a.length+160));
 if(contrary)return topic(contrary);
 if(objection(a))return topic("有反复、部分成功或尚未完成的迹象。");
 if(E.adjacent(n,job.left,D.overlap,"current",D.compareText)||E.adjacent(o,job.right,D.overlap,"prior",D.compareText))
  return topic("相邻原文还有条件或反证，需要一起核对。");
 const tail=n.text.slice(job.left.start+a.length).split(/另记|顺便|题外|另外|附记/)[0].slice(0,160);
 const linked=/^[，,。；\s]*(?:但|不过|而|却|当天|次日|第.天|后来|又|随后|实际|仍|还|只是|目前|另外|然而|旧|原|有|依然|仅|除|照旧|尚|暂|此外|未|其余|现场|部分|并行)/.test(tail)||D.overlap(tail,b).length>=2;
 if(tail&&linked&&(objection(tail)||retained.test(tail)||uncertain.test(tail)))return topic("选段之后还有未决条件、旧方式或相反结果。");
 const trial=checked.test(a),observed=result.test(a)||E.condition(b)&&/\d+/.test(a);
 const problem=(fault.test(b)||E.condition(b)&&/不达标|不足|超过|低于|高于|没达到|实际|超标|未达/.test(b))&&!(negated.test(b)&&!objection(b))&&!/(?:已|已经)(?:解决|正常|修复|恢复)|验收通过|复测正常/.test(b);
 if(/海报|口号|宣传文案|写着|转述|文案说|示例|样例/.test(a)&&!change.test(a))return topic("引用或宣传文字不能替代实测。");
 const parallel=a.replace(/保留节目|轮流(?:让|由|安排|负责|选|挑)/g,"");
 const replace=replacement(a,b)||!retained.test(parallel)&&!E.continuedUse(parallel)&&
  !uncertain.test(b)&&!/(?:错误|无法|异常|报错|失效|故障|失败|丢失|漏水|没能|打不开|不会|卡住)/.test(b)&&state.transition(a,b);
 if(!replace&&state.observed(a,b)&&!/(?:没有|未|无法|不能)(?:确认|确定|验证)|可能是|没达到/.test(a)&&
    !/(?:已恢复|已解决|已修好|复测通过|已经正常|已通过)/.test(b)){
  const check=E.bind(b,a,{},{},D.compareText,D.overlap,D.adverse);
  if((!check||check.startsWith("缺少可定位")&&!E.condition(b))&&!D.incompatibleResult(a,b,{},{}))
   return make("solves","新记录中的实际结果对应旧记录里尚未完成的事项。");
 }
 if(!replace&&(problem||need.test(b))&&achieved(a,b)){
  const check=E.bind(b,a,{}, {},D.compareText,D.overlap,D.adverse);
  if(!check||check.startsWith("缺少可定位"))return make("solves","新记录给出了同一问题的明确结果，或确认旧记录中缺少的事项已落实。");
 }
 if(replace&&!(trial&&problem&&observed&&!/废止|停用|作废|下线|退出|取代|取消/.test(a)))
   return make("replaces","同一事项已有新做法，原做法已退出或被明确改成新的唯一做法。");
 if(problem&&observed&&(trial||change.test(a)||negated.test(a))&&
    !/(?:不再|停止)(?:读|存|开放|提供|使用|受理|登记|办理|发放|接收|处理|执行|运行|营业|支持|作为|接受)/.test(a)){
  const caution=E.bind(b,a,{}, {},D.compareText,D.overlap,D.adverse);
  const explicit=/吻合|一样了|正确|显示了|出现了|已(?:经)?(?:能|可|看到|看不到)|没(?:有)?再|都没|读出|都在|恢复了|保留下来|能被|全记|全进|无重叠|能连续|一样|露出来|清楚|得清|没再|看得到|各自|消失了|全能/.test(a);
  if(caution&&!(caution.startsWith("缺少可定位")&&explicit&&(change.test(a)||trial)&&!E.condition(b)))return topic(caution+"。");
  if(!D.incompatibleResult(a,b,{},{}))return make("solves","旧记录有具体问题，新记录给出了处理后或复查时的实际结果。");
 }
 if(retained.test(a)||E.continuedUse(a))return topic("旧方式可能仍可用，无法确认已完全取代。");
 return topic("对象或事项有交集，缺少对应的恢复结果或旧做法退出的依据。");
}
function empty(reason){return {relation:"none",label:"未建立关联",reason,left:"",right:""}}
function compare(old,text){
 const o={id:"old",text:old},n={id:"new",text};
 const job=plan(D.index([o]),n,[o])[0];
 if(!job)return empty(D.privateSkip(o)||D.privateSkip(n)?"已跳过疑似敏感内容，剩余证据不足。":"没有找到能相互印证的安全原句。");
 return verdict(job,n,o);
}
function infer(job,n,o){
 return edgeFrom(job,verdict(job,n,o),"本机规则");
}
function edgeFrom(job,v,model){
 if(v.relation==="none")return;
 const common=D.overlap(job.left.text,job.right.text);
 return {id:"ai-"+job.ref,key:D.pairKey(job.left,job.right),source:"n"+job.left.id,target:"n"+job.right.id,
   kind:"inferred",editable:false,direction:v.relation==="topic"?"both":"left_to_right",
   relation:v.relation,label:"本机推断 · "+v.label,reason:v.reason,
   object:common[0]||"原文",issue:common.slice(1,4).join(" · ")||"共同事项",
   left:{...job.left,time:""},right:{...job.right,time:""},
   support:[job.left,job.right].map(p=>({start:p.start,quote:p.text})),
   created:Date.now(),origin:{provider:"local",model}};
}
module.exports={plan,compare,verdict,infer,edgeFrom,areaMismatch,uncertain,objection,retained};
