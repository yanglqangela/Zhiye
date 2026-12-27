"use strict";

// Normalization is for classification only. Never translate normalized offsets
// back to the document; the planner slices the original UTF-16 string.
const compact = text => text.normalize("NFKC").toLowerCase()
  .replace(/[\s\p{Cf}\u034f\ufe00-\ufe0f]/gu,"");
const directive = /(?:只|仅)(?:可|供|限|允许)?(?:内部|自己|本人|本地|本机|私下)|不对外|不得出库|勿传|不外传|非公开|内部(?:专用|资料)|机密|严格保密|禁止出境|拒绝授权|禁止.{0,8}处理|noexternaluse|confidential|internaluseonly/;
const finance = /工资(?:单|条|卡)?|薪酬|月薪|年薪|奖金|收入明细|税单|银行卡|信用卡|卡号|开户行|银行账号|账单金额/;
const personal = /社保号|医保(?:号|卡)|护照号|证件号|家庭住址|收货地址|住院|门诊|药量|服药|病假单|病例|病史|化验单|就诊人|诊疗记录|健康档案|私人|私事|身份证|联系手机|手机号[:=]/;
const credential = /支付码|取件码|开门码|门禁码|验证码|动态码|密钥|秘钥|密码|口令|(?:访问|认证|登录|私有|会话|刷新|授权|身份|安全|临时)令牌|令牌(?:为|是|[:=]|[a-z\d])|助记词|私钥|凭证值|授权码|(?:token|cookie|secret|password|passwd|pwd|authorization|apikey|accesskey|sessionid)[:=]|(?:sk|pk|ghp|xoxb)[_-][\w-]{6,}|[a-z\d+/=_-]{32,}/i;
const privateSection = /^(?:#{1,6})?(?:个人(?:资料|备忘|信息|日程)|私人(?:信息|资料|备注|备忘)?|私密(?:信息|备忘)?|隐私(?:信息|备忘)?|敏感信息|内部备忘|凭据|密钥|密码|通讯录|紧急联系人|private|confidential)[:：]?$/;

// Dates and task nouns are weak signals alone. Keep product features, UI
// failures and habitual workflows distinct from personal scheduling.
const schedule = /(?<!点|打|展|断|切|重|离|移|分|拨|松)开会(?!提|讨论|研究|决定)|例会|晨会|周会|早会|月会|碰头会|班会|会议(?!室|系统|软件|功能|页面|按钮|客户端|平台|设备|音频|视频|链接|记录功能)|会务|会前|会后|参会|议程|会场通知|会址|发言稿/;
const meetingFeature = /(?:会议|例会)(?:的|当前|本来|原来|默认)?(?:自动纪要|录音|转写|识别|导出|字幕|转录|翻译|发言人|音轨|录制|主持人|领读人|投票规则)/;
const calendarAction = /(?:会|聚餐|培训|活动|答辩|签到|班车|日程|约谈|聚会|讲座|晚宴|拜访|复盘)(?:的?(?:时间|地点|日期|场地|安排))?(?:已经|临时|确定|改|已|要|暂|刚)?(?:挪到|提前到|推迟|延期|改期|改到|移到|定在|安排在|换到|取消|延后|改在)|(?:抄送|密送|转交|代交|代领|转告|转呈|上交|通知一下)|(?:名单|通知书|申请表|发票|排班表|值班表|资料|材料|通行证|证明|报表|合同)(?:已|需要|待|请|务必|还要)?(?:封存|归档|签字|盖章|补交|补齐|交回|退回|报送|递交|上报|签收|寄回)/;
const reschedule = /(?:会期|会议|例会|日程|碰头|开会).{0,8}(?:挪到|移到|改到|改期)|开会时间|取消会议|会议取消|参会名单|重新安排|会议安排|会议通知|会议纪要|下次会议|会议材料|通知大家/;
const admin = /交接清单|出差(?!时|期间)|请假|报销|团建|聚餐|面试|放假|休假|考勤|人事部|财务部|培训签到|员工名单|人员名单|部门.{0,8}(?:预算|汇报|总结|通知|材料)|提醒我|记得|别忘|帮我|通知(?:大家|全体|各|同事|领导|客户|部门)|要交|需提交|(?:提交|整理|发送|补交|提交了).{0,8}(?:周报|月报|季报|总结|简报|材料|名单|表格|清单|预算|报告|计划)|(?:收到|取|寄|拿|去领).{0,5}(?:包裹|快递|邮件)|看房|接娃|接送|买菜|下班|缴房租|家长会/;
const errand = /^(?:今天|明天|后天|下周|本周|周[一二三四五六日末]|星期.|早上|中午|下午|晚上|今晚|明早|明晚|下班后|我|请|记得|给|替|帮|麻烦|待办|备忘|提醒|[小老阿]\p{Script=Han}).{0,12}(?:要去|得去|去[买接领取送办]|帮忙|请人|约了|要交|要发|要买|交到|要通知|要带|改约|改到|改期|挪到|安排在|签字|签收|补签|打电话)/u;
function office(text) {
  const t=compact(text).replace(/^(?:\p{S}|\p{P})+/gu,"");
  // A named UI control is not an appointment. Scope the exception to that
  // token so an actual appointment elsewhere in the clause still blocks it.
  const event=t.replace(/(?:面试|考勤|请假|报销|出差|会议)(?:列|按钮|页签|输入框|菜单|字段|模块|图标)/g,"控件")
    .replace(/下班前(?=按.{1,8}(?:逐个|逐项|汇总|填报))/g,"截止前")
    .replace(/议程(?=.{0,8}\d+(?:分钟|小时|秒)(?:为|一|每|为限))/g,"时长规则");
  if(admin.test(event)||errand.test(event)||reschedule.test(event)||calendarAction.test(event))return true;
  if(schedule.test(event)&&!meetingFeature.test(event))return true;
  return /交给|发给|转给|寄给|带给/.test(t)&&
    !/一直|一律|每次|每周|每天|最近.{0,4}(?:场|次|轮)都|(?:改为|改成|调整为|调整到)每(?:隔|日|天|周|月|年)/.test(t);
}
function sensitive(text) {
  const t=compact(text);
  return privateClause(t)||privateIdentifier(t)||finance.test(t)||personal.test(t)||credential.test(t)||/(?:\d[-.·]*){11}/u.test(t)||
    /[\u202a-\u202e\u2066-\u2069]/u.test(text);
}
// The suffix of an account number is identifying even when it is much
// shorter than a phone number. Never forward a visible prefix or suffix of
// a credential. Check both orders and allow spaced/obfuscated short codes.
const account=/(?:储蓄卡|借记卡|贷记卡|银行卡|社保卡|医保卡|工资卡|信用卡|存折|金融卡|卡密|卡号|开户|银行账号|支付账号|证件号|身份证|护照|会员卡号|手机号|电话号码|紧急电话|尾号|末[四几\d]+位|后[四几\d]+位)/;
const access=/(?:临时|备用|应急|通行|柜门|柜子|储物|取件|提货|取货|开箱|开锁|解锁|进门|入户|门锁|门禁|保管|保险箱|保险柜|签收|核验|验证|安全|支付|授权|取款|登录|登陆|车库|取车|邮柜|提取|取包|寄物|寄存|提柜|开柜|提件).{0,8}(?:密码|口令|口号|密语|暗语|字串|密文|识别词|凭据|密匙|钥匙|令牌|验证码|数字|号码|编码|码|pin)/;
// Work with the normalized field. Long numbers may be local phone
// numbers, OTPs or receipt ids even when a heading is completely absent.
// Delimited calendar dates still carry evidence about order of events.
function opaqueValue(t){
 const v=t.replace(/(?:19|20)\d{2}[-/.](?:1[0-2]|0?[1-9])[-/.](?:[12]\d|3[01]|0?[1-9])(?!\d)/gu,"日期");
 if(/(?:\p{Nd}[-.·_]?){6}/u.test(v))return true;
 return /(?:号|码|登记|回执|收据|凭条|证件|卡片|预约|单据|领取|快递|寄件|挂号|取件|柜子|寄存|面单|物流|提货|签收|通行|联络|口令|账务|门禁|住址|家中|家用|家庭|个人|备用|应急|临时|私用|入场|票根|签名|款项|清单|发票|办理|报到|地址|住院|挂失|保管|取货|账页|账号|病历|报销|工牌|学生证|电话|手机|备忘)/.test(v)&&
  /[\p{Nd}][\p{L}\p{Nd}_-]{0,3}(?:\p{Nd}[-_]?){3}/u.test(v);
}
function privateIdentifier(t){
 if(opaqueValue(t))return true;
 // A spoken value can be the only surviving clause after a comma. By
 // itself it has no subject, so it cannot safely support a relationship.
 if(/^(?:[\p{N}零〇○幺一二两三四五六七八九洞][\p{P}\p{S}]*){3,}$/u.test(t))return true;
 // Personal receipts and physical labels can carry a mixed identifier
 // without a "number" heading. Ordinary order numbers remain eligible.
 if(/(?:凭据|凭条|回执|收条|存根|账本|收据|房租|押金|房贷|还款|缴款|扣费清单|汇款|寄钱|钥匙|门卡|行李标签|卡上|卡面|证件)/.test(t)&&
    /(?:\p{N}[\p{P}\p{S}]*){3}/u.test(t))return true;
 // Describing a field's format is safe only when no value follows.
 t=t.replace(/(?:提货|取货)码(?:是|为|取)订单(?:号)?(?:后|末)[一二三四五六七八九\d]位(?=$|[。!?;,])/g,"字段格式");
 if(/(?:卡|证件|护照|联络|联系人|电话|手机|账号|账户|证号|银行|收款|支付|个人).{0,9}(?:尾号|末尾|末位|尾数|(?:末|后)[一二三四五六七八九\d]{1,2}位)/.test(t))return true;
 if(!account.test(t)&&!access.test(t)&&!/(?:保险箱|保险柜|密码箱|保管柜|密封袋|pin码|开箱码|开柜码|应急码|提货码|核销码|核验码|解锁码)/.test(t))return false;
 return /(?:[\p{N}零〇○幺一二两三四五六七八九洞][\p{P}\p{S}]*){3}|[a-z][a-z0-9_-]{3,}/u.test(t)||
  /(?:暗语|密语|识别词|卡密|pin码|开箱码|开柜码|应急码|提货码|核销码|核验码|解锁码)|(?:密码|号码|尾号|口令|数字|编码|码)(?:是|为|叫|[:=])/.test(t);
}
// Withholding just the final clause can turn an incomplete trial into an
// assertion of success. Do not salvage its lead-in if a sensitive field is
// embedded in an observation, limitation, recurrence or change of rule.
const contact = /邮箱(?!字段|输入框|按钮|栏位)|手机号(?:码|为|是|[:=]|\d)|电话(?:号码|为|是|[:=]|\d)|[\da-z._-]{1,96}@|1[3-9]\d{9}/;
const dependent = /^(?:第|每|仅|只|仍|又|都|均|实际|但是|但|可惜|不过|更正|还有|上句|修订|结果|后来|次日|隔天|第二天|并非|不再|没再|没有再|重试|重新|再试|最后|目前|现在|还在|仍旧|复测|实测|原来|同时|之后)|(?:修复|已修|失败|仍然|仍按|仍用|沿用|重复|丢失|无法|不再|只有|改用|退回|达标|验收|通过|[次轮遍]都|开始|出现|解决|取消|漏水|仍有)/;
function entangled(sentence) {
  for(const fragment of sentence.split(/[，,]/u)){
    const t=compact(fragment);
    const first=Math.min(...[finance,personal,credential,contact].map(re=>t.search(re)).filter(i=>i>=0));
    if(first>0&&Number.isFinite(first)&&dependent.test(t.slice(0,first)))return true;
  }
  return false;
}
function denied(text) {return directive.test(compact(text))}
function heading(text) {return privateSection.test(compact(text))}
// An aside or a private field may have a value *after* a comma. Dropping
// only the field name would turn that value into a new retrieval anchor.
const privateField=/(?:暗语|暗记|验证词|代称|小名|化名|私信|日记.{0,5}(?:另存|取名|命名|改名)|存款清单|账册|存折|病历|挂号条|出院资料|联络簿|取件凭条|钥匙寄存|备用卡|门牌号|柜号|备用钥匙|代号(?:是|叫|为|[:=]))/;
// Classify the *whole field*, including natural-language values with no
// digits or colon. Split before checking so an adjacent public clause can
// still be retrieved, even if it is shorter than the private annotation.
const privateRecord=/(?:账簿|私账|存单|理财|借款|借据|欠条|欠款|借条|还款|房贷|保单|保险单|病历|病案|诊断书|处方|药盒|药袋|药罐|药瓶|药方|用药|吃药|配药|药单|复诊|体检单|就诊|挂号单|密保|解锁码|提取码|取物码|备用钥匙|家用账|私房钱)/;
const protectedRecord=/(?:医疗|医保|就医|就诊|病假|病休|转诊|转院|看诊|诊疗|诊断|病情|病因|病人|药费|拿药|领药|取药|购药|慢性病|复诊|复查单|检查单|检验单|化验|体检|过敏|疫苗|挂号|门诊|保健档案|健康记录|预约单|诊号|候诊|诊室号|医疗预约|药名|药量|药水|药片|胶囊|药物|药品|药房.{0,6}(?:单|票|记录)|看病|看牙|住院|出院|家庭收支|账页|记账凭证|记账页|页.{0,8}(?:记账|账款|开支|电费|水费|房租|菜钱|家用|买药|伙食|家庭支出)|家计|家账|家中账|家里的?账|家里.{0,5}(?:收支|开销)|记账本|账本|账单(?!字体|字段|页面|模板|列表|按钮|导出|打印)|账目|收支簿|银行流水|还贷|欠费单|存折|支出明细|报销单|(?:门锁|门禁|解锁|钥匙|保险柜|保险箱|开门|门卡|应急|备用|保管|取回|取物|寄存).{0,10}(?:恢复(?:用|词|卡|纸|凭|短|线索|码|字|串|密|提示)|凭据|凭条|提示(?:词|语|是|为)|应急|备用|短语|词语|口信|编码|记号|纸条|底卡|纸卡|卡片|密文)|(?:找回|重置|恢复|验证|解锁|救急|应急|开锁|核对身份)(?:用的|的)?(?:卡片|卡|短语|凭证|凭据|提示|词|码|密语|纸条|字符串))/;
const sensitiveSubject=/(?:存款|存钱|缴款|对账|账目|账务|账单|账本|转账|贷款|流水|余额|收支|花销|开销|支出|账页|汇款|医药|看病|医院|病房|药品|药物|诊所|回诊|收据|门锁|门禁|钥匙|寄存|取件|卡片|卡号|银行卡|储物柜|保管|保险箱|保险柜|门卡|信封|家庭|亲属|亲友|个人|家中|家里|家人|家用)/;
const namedValue=/(?:代号|别名|小名|绰号|称呼|落款|签名|标记|标识|记号|暗号|暗记|标注|备注|提示|验证词|编号|识别词|标签|字样|备忘|写(?:上|着|的|了|为|成|作)|记(?:着|的|下|成|为|作)|填(?:上|着|的|了|为|成)|另存|贴(?:着|纸|了)|藏在|放在|收在|存放|存着|叫作|名字|取名|命名|[：:=])/;
function hasPrivateValue(s){
 const i=s.search(sensitiveSubject);
 return i>=0&&namedValue.test(s.slice(i));
}
function privateClause(text){
 return compact(text).split(/[,。;!?]/u).some(s=>privateRecord.test(s)||protectedRecord.test(s)||
   hasPrivateValue(s)||
   /(?:个人|家用|家庭|私人|家中|私藏|私下|备用).{0,6}(?:卡片|卡号|手账|账|清单|票据|密码|信物|凭据|凭条|药|病|卡|诊|信封|钥匙|收据)/.test(s)||
   /(?:私密|内部|私用|自用|备用|保管|核验|通行|身份|开门|取物|取件|取货|领取|寄存|保险|联络|接头|门禁)(?:用的|的)?(?:提示|短语|短句|名字|称呼|代称|识别|备注|代号|暗语|口号|数字|标记|编号|代码|词|码(?:为|是|[:=]|[a-z\d]))/.test(s));
}
function asideSentence(text){
 const s=compact(text).replace(/^[\p{P}\p{S}]+/gu,"");
 return /^(?:另记|附记|题外|顺手记|随手记|顺便记|个人备忘|私下|另附|提醒自己)/.test(s)||
   privateField.test(s)||/(?:暗号|口令|密码|密钥|验证码(?![为是:=]?\d)|身份证|私密|隐私|私人备注|紧急联系人|别.{0,12}共享)/.test(s);
}
// A one-line side note often has no recognizable sensitive words. Compare
// detached paragraphs *before* punctuation splitting or any model call.
// Keep independent substantive events and short, anchored follow-ups.
function detached(lines,overlap){
 const withheld=new Set();
 if(lines.length<2)return withheld;
 // A ledger entry or the location of a financial record can be longer
 // than the event it accompanies. Recognize both value-first and field-
 // first annotations before choosing the reference paragraph.
 const rows=[];
 for(const line of lines){
  const raw=compact(line[0]);
  const ledger=/(?:记账|入账|收支|收款|记款|开支|开销|花销|支出|家用|零钱|零用|零花|储蓄|存钱|借钱|欠钱|还钱|存款|账|(?<!手)帐|房租|租金|费单|票据|缴费|水费|电费|燃气费|生活费|伙食费|菜钱|饭钱|药钱|医疗费|垫付|还贷|报销|保险金|工资|利息|借贷|流水单|汇款|转账|汇入|余额|押金)/.test(raw);
  const annotation=/(?:页|册|簿|本子|手帐|台账|本里|夹着|背面|封底|封面|那一栏|栏里|那一格|记[了着在下得作的]|(?:卡|单|凭条)上|写[在着了下]|另存|存放|贴在|夹在|留存|贴纸|标签|备注|标识)/.test(raw);
  // Only a standalone entry can be removed wholesale. It still participates
  // in the length comparison so blocking it cannot promote a different aside.
  if(!/[,。;!?].+/u.test(raw)&&((ledger&&annotation)||
    /(?:本子|本上|簿|册|本里|手账|手帐|封皮|夹层|笔记本|纸本|簿子|册子|收据|活页|夹子|备忘录).{0,18}(?:页|栏).{0,6}(?:记|写|贴|填|录|存)/.test(raw)))
   withheld.add(line.index);
  const text=line[0].split(/[，,。;；!?！？]/u)
    .filter(s=>!asideSentence(s)&&!sensitive(s)&&!heading(s)).join("");
  rows.push({start:line.index,text,size:compact(text).replace(/[\p{P}\p{S}]/gu,"").length});
 }
 if(rows.length<2)return withheld;
 const main=rows.reduce((a,b)=>b.size>a.size?b:a);
 for(const row of rows){
  if(row.size>20||row.size*1.25>main.size||main.size<16||row===main)continue;
  if(/(?:复测|复验|验收|更正|勘误|复发|回滚|未解决|仍未|尚未|失败|报错|故障|修复|停用|恢复正常|取消|作废|补齐|退回|失效|依旧|还没|仍然|没能)/.test(row.text))continue;
  if(!overlap(row.text,main.text).length)withheld.add(row.start);
 }
 return withheld;
}
// Preserve the offsets on either side of a parenthetical field and
// emit a real barrier. No joining the two halves for model or provider.
// If the removed text could change the claim, withhold the entire line.
function* inlineNotes(line){
 const raw=line[0],intervals=[];
 const annotation=/（[^（）\n]+）|\([^()\n]+\)|【[^【】\n]+】|\[[^[\]\n]+\]|［[^［］\n]+］|——[^—\n]+——|—[^—\n]+—/gu;
 for(const m of raw.matchAll(annotation)){
  const t=compact(m[0].replace(/^[（(【\[［—]+|[）)】\]］—]+$/gu,""));
  if(!sensitive(t)&&!asideSentence(t)&&!office(t)&&
     !/^(?:顺带|对了|提醒|此外|顺手|顺便|别忘|记一下|另外|插一句|题外话)/u.test(t))continue;
  if(dependent.test(t)||/未|不|没|仍|只|部分|而非|尚|暂|例外|除外|除了|更正|重新|却|取消|失败|退回|待定/.test(t)){
   yield null;return;
  }
  intervals.push([m.index,m.index+m[0].length]);
 }
 let start=0;
 for(const [a,b] of intervals){
  if(a>start)yield {0:raw.slice(start,a),index:line.index+start};
  yield null;
  start=b;
 }
 if(start<raw.length)yield {0:raw.slice(start),index:line.index+start};
}
module.exports={compact,denied,heading,sensitive,office,entangled,asideSentence,detached,inlineNotes};
