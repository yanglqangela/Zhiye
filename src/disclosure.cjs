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
  return finance.test(t)||personal.test(t)||credential.test(t)||/(?:\d[-.·]*){11}/u.test(t)||
    /[\u202a-\u202e\u2066-\u2069]/u.test(text);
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
module.exports={compact,denied,heading,sensitive,office,entangled};
