"use strict";
// Private, on-device retrieval. The external provider uses its own narrower
// D.plan contract and cannot receive the vectors or broadened local passages.
const D=require("./discovery.cjs"),R=require("./relations.cjs"),E=require("./event-window.cjs");
const state=require("./event-state.cjs"),L=require("./local-evidence.cjs"),bm=require("./bm25.js");
const net=require("./encoder.cjs"),privacy=require("./disclosure.cjs");
const canonical=s=>D.canonical(s).replace(/[\s\p{P}]/gu,"");
const classes=["none","topic","solves","replaces"];
const model="织页 · 跨句证据与语义复核";
const passages=require("./passages.cjs");
const unique=rows=>[...new Set(rows)];
// The event head is trained on both positives and closely related distractors.
// The conditional heads only see ground-truth pairs when learning a type.
// Do not turn an abstention on identity into a weak topical link.
const probability=s=>{
 const largest=Math.max(...s),raw=s.map(x=>Math.exp(x-largest)),sum=raw.reduce((a,b)=>a+b);
 return raw.map(x=>x/sum);
};
const log=p=>Math.log(.012+p);
async function rerank(pool){
 const older=unique(pool.map(x=>x.b.text)),newer=unique(pool.map(x=>x.a.text));
 const pairs=pool.map(({a,b})=>[b.text,a.text]);
 const judgments=await net.judge(pairs);
 const base=await net.classify(pairs);
 const roles=await net.roles([...pairs,...older.map(x=>["原先的问题或做法",x]),...newer.map(x=>["后续实际进展",x]),
   ...older.map(x=>["后续实际进展",x])]);
 for(const [i,c] of pool.entries()){
  const context=base[i],pair=roles[i],judge=judgments[i];
  const previous=roles[pool.length+older.indexOf(c.b.text)];
  const next=roles[pool.length+older.length+newer.indexOf(c.a.text)];
  const offTopic=roles[pool.length+older.length+newer.length+older.indexOf(c.b.text)][0];
  c.incidental=Math.max(offTopic,next[0]);
  c.judge=judge;
  c.event=pair;c.before=previous;c.after=next;c.context=context;
  c.words=D.overlap(c.a.text,c.b.text);
  c.score=c.mix+.21*judge.match-.07*pair[0]-.09*c.incidental+Math.min(c.words.length,5)*.009;
 }
}
// This second opinion is trained from the original BGE checkpoint, without
// identity negatives. It cannot promote a candidate into the top three.
function categorize(c,outcome){
 const {before,after,context,event,judge}=c;
 const prior=log(before[2])-log(before[3]);
 const primary=probability(outcome.map((v,k)=>
   .55*log(v)+.21*log(judge.global[k])+.15*log(judge.detail[k])+
   .06*log(event[k+1])+.04*log(context[k+1])+.06*log(after[k+1])+
   (k===1 ? .055*prior : k===2 ? -.055*prior : 0)));
 // Pool three separately trained readings of the same passage. The
 // most recent branch learned paired outcomes and partial progress.
 const type=probability(primary.map((p,i)=>.23*log(p)+.74*log(c.nli.effect[i])+.31*log(c.nli.previous[i])));
 c.primary=primary;c.outcome=outcome;c.type=type;
 c.p=[1-judge.match,...type.map(v=>v*judge.match)];
 c.kind=classes[1+type.indexOf(Math.max(...type))];
}
function pieces(n,starts){
 if(!n||D.restrictedNote(n)||n.sample||n.tags?.includes("私密草稿"))return [];
 // A redacted qualification can invalidate every earlier success claim.
 if(n.text.split(/[。！？!?;；\r\n]/u).some(p=>privacy.entangled(p)))return [];
 const parts=L.chunks(n,D.semanticUnits(n)).filter(p=>p.text.length>=3&&D.safe(p.text)&&!E.personal(p.text));
 const result=parts.filter(p=>!starts||starts.some(a=>a>=p.start&&a<p.end))
   .map(p=>({...p,id:n.id,label:""}));
 // Score the relative length of each candidate inside its own paragraph.
 // A short reminder cannot outvote the substantive entry by matching
 // another reminder in a large library.
 const longest=new Map();
 for(const row of parts)longest.set(row.block,Math.max(longest.get(row.block)||0,row.text.length));
 for(const row of result){
  const size=longest.get(row.block)||0;
  row.salience=row.joint||size<14?1:Math.min(1,row.text.length/size);
 }
 return result;
}
const desc=k=>(a,b)=>b[k]-a[k];
const eligible=(a,b)=>a.id!==b.id&&canonical(a.text)!==canonical(b.text);
async function index(history,{cache=new Map(),valid=()=>true}={}){
 const historyParts=new Map(history.map(n=>[n.id,pieces(n)]));
 const chunks=[...historyParts.values()].flat();
 const docs=new Map(history.map(n=>[n.id,n]));
 const lex=bm.buildIndex(chunks);
 await net.embed(chunks,cache,valid);
 async function search(n,starts,debug=false){
  const current=pieces(n);
  const left=starts?current.filter(p=>starts.some(a=>a>=p.start&&a<p.end)):current;
  if(!left.length||!chunks.length)return {top3:[],edges:[],results:[]};
  await net.embed(current,cache,valid);
  const pairs=new Map(),copies=new Set();
  for(const a of left){
   const sparse=new Map(bm.search(lex,a.text,30).map(({chunk,score},i)=>[chunk,{rank:i,score}]));
   const dense=chunks.map(b=>({b,sim:net.cosine(a.vec,b.vec)})).sort(desc("sim"));
   for(let k=0;k<dense.length;k++){
    const {b,sim}=dense[k],s=sparse.get(b);
    if(!s&&k>=14||copies.has(b.id)||!eligible(a,b))continue;
    const o=docs.get(b.id);
    if(canonical(n.text)===canonical(o.text)){copies.add(b.id);pairs.delete(b.id);continue}
    // Reciprocal-rank fusion plus absolute cosine: a first-place result
    // in a sparse library is not itself evidence of a relationship.
    const mix=sim+.6/(10+k)+(s?.score?1.02/(10+s.rank):0)
      -.13*(2-a.salience-b.salience);
    const prev=pairs.get(b.id);
    if(!prev||mix>prev.mix)pairs.set(b.id,{a,b,sim,mix,o});
   }
  }
  const pool=[...pairs.values()].sort(desc("mix")).slice(0,7);
  if(!valid())throw Error("权限已变化");
  const byNote=new Map([[n.id,current]]);
  for(const c of pool)byNote.set(c.o.id,historyParts.get(c.o.id));
  await passages.extend(pool,n,byNote,cache,valid);
  if(!valid())throw Error("权限已变化");
  await rerank(pool);
  pool.sort(desc("score"));
  const top=pool.slice(0,3),edges=[],results=[];
  if(!valid())throw Error("权限已变化");
  const pairsToCheck=top.map(({a,b})=>[b.text,a.text]);
  const effects=await net.outcome(pairsToCheck);
  if(!valid())throw Error("权限已变化");
  const entailments=await net.entail(pairsToCheck);
  if(!valid())throw Error("权限已变化");
  for(const [i,c] of top.entries()){
   c.nli=entailments[i];
   categorize(c,effects[i]);
  }
  // A full sentence can overemphasize its opening success. Read the
  // final observation against the original goal in isolation as well.
  // It can only veto a completion, never create an edge or add text.
  const checks=[];
  for(const c of top){
   if(c.kind!=="solves"||c.nli.match<.65||c.sim<.58)continue;
   const parts=c.a.text.split(/[，,。；;！？!?\n]/u).map(t=>t.trim()).filter(Boolean);
   if(parts.length>1&&parts.at(-1).length>=4)checks.push({c,last:parts.at(-1)});
  }
  if(checks.length){
   const pairs=checks.map(({c,last})=>[c.b.text,last]);
   const read=await net.entail(pairs);
   if(!valid())throw Error("权限已变化");
   const review=await net.outcome(pairs);
   if(!valid())throw Error("权限已变化");
   for(const [i,{c}] of checks.entries()){
    const q=read[i].effect[0];
    c.unfinished=review[i][0]>.84&&(q>.65||q>.30&&c.nli.effect[0]>.25);
   }
  }
  for(const c of top){
   const {a,b,o}=c;
   const job=D.pair(n,o,a,b);
   const verdict=decide(c,n,o,job,top[0].score-c.score,c.score-(pool[1]?.score??0));
   if(debug)results.push({...c,verdict});
   else results.push(verdict);
   const edge=R.edgeFrom(job,verdict,model);
   if(edge&&D.recordedPair(edge,n,o))edges.push(edge);
  }
  return {top3:top.map(c=>c.o.id),edges,results};
 }
 return search;
}
// A shared place, person or action is weak support. Check for a contradictory
// modifier on the same noun before counting any overlapping anchors.
const sides=[["东","西"],["南","北"],["左","右"],["前","后"],["上","下"]];
function opposed(a,b){
 for(const [x,y] of sides){
  for(const [p,q] of [[x,y],[y,x]]){
   for(const m of a.matchAll(new RegExp(p+"(城店|校区|分店|[卧厅楼栋院座馆侧翼区排门柜窗桥岸站校场厂库])","g"))){
    const other=q+m[1];
    if(b.includes(other)&&!b.includes(m[0])&&!a.includes(other))return true;
   }
  }
 }
 return false;
}
// Overlapping bigrams are not independent votes. Count disjoint shared
// spans on both sides, so a single venue or amount cannot win by length.
function anchors(a,b){
 const clean=t=>t.normalize("NFKC").toLowerCase()
   .replace(/[\s\p{P}的了着过有是在又就也只我你他她给让和把都还这那时到才会好下上得去来]/gu," ");
 const x=clean(a),y=clean(b),candidates=[];
 for(let i=0;i<x.length-1;i++){
  if(x[i]===" "||x[i+1]===" ")continue;
  for(let j=y.indexOf(x.slice(i,i+2));j>=0;j=y.indexOf(x.slice(i,i+2),j+1)){
   if(i&&j&&x[i-1]===y[j-1]&&x[i-1]!==" ")continue;
   let n=2;
   while(i+n<x.length&&x[i+n]!==" "&&x[i+n]===y[j+n])n++;
   candidates.push({i,j,n});
  }
 }
 const selected=[];
 for(const c of candidates.sort(desc("n"))){
  if(selected.some(d=>c.i<d.i+d.n&&d.i<c.i+c.n||c.j<d.j+d.n&&d.j<c.j+c.n||
    x.slice(c.i,c.i+c.n)===x.slice(d.i,d.i+d.n)))continue;
  selected.push(c);
  if(selected.length>=3)break;
 }
 return selected.length;
}
// Treat alphanumeric object codes as identifiers. Numbers alone can
// legitimately change (counts, prices, units, dates) and are not IDs.
function conflictingCodes(l,r){
 const codes=s=>new Set([...s.normalize("NFKC").toLowerCase().matchAll(
  /(?<![a-z\d])([a-z]{1,6})[- ]?(\d{1,8})(?![a-z\d])/g
 )].map(m=>m[1]+m[2]));
 const a=codes(l),b=codes(r);
 return a.size&&b.size&&![...a].some(v=>b.has(v));
}
// Do not fill gaps left by withheld recipient or handover clauses.
// Inspect only the local omission, never pass it to a model.
function missingEvidence(note,p,previous){
 const start=note.text.slice(0,p.start).split(/[。！？!?;；\r\n]/u).at(-1).trim();
 const end=/[。！？!?;；]$/.test(p.text)?"":note.text.slice(p.end).split(/[。！？!?;；\r\n]/u)[0];
 const clips=[start,end].filter(t=>t&&(!D.safe(t)||privacy.office(t)));
 return clips.some(t=>/收件人|收货人|联系人|接手|接替|转交|移交|退下|撤掉|撤下|停用|退出/.test(t)||
  (!previous&&/交给|交由|接任/.test(t)&&(state.exit.test(p.text)||/退出|不再/.test(p.text))));
}
function decide(c,n,o,job,gap,margin){
 const {a,b,sim,kind,type,words,judge}=c,l=a.text,r=b.text;
 const show=(relation,reason)=>({relation,label:D.labels[relation]||"未建立关联",left:l,right:r,reason,model});
 const none=msg=>({...show("none",msg),left:"",right:""}),topic=msg=>show("topic",msg);
 if(Math.min(a.salience,b.salience)<.52||c.incidental>.65&&(Math.min(l.length,r.length)<9||!words.length))
  return none("弱证据可能只是附带内容，未显示片段。");
 // For scope comparison only, discard the verb leading into a venue
 // and normalize location synonyms. Evidence always uses source offsets.
 const scope=t=>t.replace(/^(?:我|他|她)?[\p{Script=Han}]{0,2}?(?:现在|以前|平时)?去(?=[\p{Script=Han}]{2,5}中心)/u,"").replace(/楼顶/g,"屋顶");
 if(!D.sameScope(l,r)||R.areaMismatch(scope(l),scope(r))||state.symptomOnly(l,r)||opposed(l,r))
  return none("两段所说的对象或场景不同。");
 // No lexical override for a contradictory identity reading.
 if(conflictingCodes(l,r)||c.nli.identity<.35||c.nli.match<.28)
   return none("事项或编号不一致，相似的描述不足以建立关联。");
 if((kind!=="topic"||c.nli.effect[0]<.6)&&(missingEvidence(n,a,false)||missingEvidence(o,b,true)))
   return none("证明交接或完成所需的内容已隔离，不能仅凭残句连线。");
 const prior=R.verdict(job,n,o);
 const supported=prior.relation==="solves"||prior.relation==="replaces";
 const ticket=words.length>=2&&words.some(w=>/^\d{3,}$/.test(w));
 const confidence=Math.max(...type);
 // Require both an absolute match and an independent signal. A large
 // margin alone can occur when every other record is irrelevant.
 const independent=anchors(l,r);
 if(c.nli.identity<.72&&(independent<2||sim<.70||c.nli.match<.8))
   return none("现有线索还不足以确认是同一对象。");
 const paraphrase=gap===0&&margin>.07&&sim>=.545&&judge.match>.76&&
  c.event[0]<.26&&confidence>.7&&c.incidental<.4&&Math.min(l.length,r.length)>=7&&
  (!words.length||independent>1||sim>=.7||c.context[0]<.15&&judge.match>.91);
 const corroborated=independent>=2&&c.incidental<.4&&sim>=.63&&
   (judge.match>.72||independent>=3||judge.match>.28&&c.event[0]<.65);
 // Complement dense retrieval for paraphrases with just one short
 // lexical anchor. Both event models must agree independently.
 const consensus=gap===0&&margin>.07&&sim>=.62&&judge.match>.75&&c.event[0]<.15&&
   confidence>.82&&c.incidental<.35&&Math.min(l.length,r.length)>=9;
 const aligned=consensus||corroborated||judge.match>.70&&sim>=.70||judge.match>.45&&sim>=.755;
 const verified=(ticket&&prior.relation!=="none"||supported&&sim>=.68)&&words.length>=2;
 // A long paraphrase can be rejected by lexical reranking even when
 // its meaning and the result are unambiguous to both inference heads.
 const k=type.indexOf(confidence);
 const matched=gap===0&&sim>=.60&&(sim>=.67||judge.match>.68||independent>=2)&&c.incidental<.38&&Math.min(l.length,r.length)>=10&&
   Math.min(c.nli.prior,c.nli.current)>.91&&Math.min(c.nli.effect[k],c.nli.previous[k])>.76;
 const semantic=c.nli.match>=.72&&sim>=.575&&c.incidental<.85&&
   (words.length>=2||judge.match>.5||sim>.66)&&
   (c.event[0]<.8||independent>=2||sim>.685||judge.match>.78);
 if(!independent&&!words.length&&sim<.67&&(judge.match<.75||c.nli.match<.92)&&!verified)
   return none("没有共同对象，语义与事项复核未形成一致判断。");
 if(independent<2&&sim<.69&&c.nli.current<.8&&!verified)return none("两段可能只是提及同类事物。");
 if(gap>.045&&!verified||!semantic&&!paraphrase&&!aligned&&!verified&&!matched||c.nli.match<.5&&!verified)
  return none("尚无足够证据证明两段说的是同一件事。");
 // A newly withheld qualification in the same sentence can reverse any
 // apparent result. Never infer completion from the remaining fragment.
 function incomplete(note,p){
  const before=note.text.slice(0,p.start).split(/[。！？!?；;\r\n]/u).at(-1).trim();
  const after=/[。！？!?；;]$/.test(p.text)?"":note.text.slice(p.end).split(/[。！？!?；;\r\n]/u)[0].trim();
  return [before,after].some(t=>t&&!D.safe(t)&&
    (state.failed(t)||R.objection(t)||E.continuedUse(t)||/尚未|照旧|依然|仍然|没能|没到|没进|有误|更正/.test(t)));
 }
 if(incomplete(n,a)||incomplete(o,b))return none("涉及敏感内容，证据不完整。");
 // When the subject of a proposition was withheld, an apparent
 // replacement may be just a residual predicate ("changed from ... to ...").
 // Never reintroduce that subject, even for purely local inference.
 const withheldLead=(note,p)=>{
  const prefix=note.text.slice(0,p.start).split(/[。！？!?；;\r\n]/u).at(-1).trim();
  return !!prefix&&!D.safe(prefix);
 };
 const cutLeft=withheldLead(n,a),cutRight=withheldLead(o,b);
 const explicitSubject=independent>=2||words.length>=4&&independent>0;
 if(cutLeft&&cutRight||(cutLeft||cutRight)&&!explicitSubject)
   return none("敏感字段已隐藏，余下原句不足以独立说明关联对象。");
 // An omitted middle clause can contain the only successor or
 // delivery. Do not infer it from the retirement of the earlier option.
 if(kind!=="topic"&&!/[。！？!?；;]$/.test(l)){
  const end=n.text.slice(a.end).search(/[。！？!?；;\r\n]/u);
  const limit=end<0?n.text.length:a.end+end;
  const next=D.semanticUnits(n).find(s=>s.start>=a.end&&s.start<limit);
  if(next&&next.block!==a.block)return none("关键上下文已隔离，无法从连续原文核对结果。");
 }
 const old=D.interval(r),now=D.interval(l);
 // Inverting a known replacement exposes the old practice, not another
 // transition. Require evidence in this direction before asserting a result.
 if(prior.relation==="topic"&&state.exit.test(r)&&!state.exit.test(l)&&
    c.nli.match>.8&&c.primary[0]>c.primary[1]&&c.primary[0]>.5&&independent>=2)
   return topic("旧记录已写明变化，新记录没有提供反向变化的依据。");
 const reason=state.contra(l,n.text.slice(a.end,a.end+160));
 // If the text itself contains the earlier question and an answer, only
 // the remaining claim is uncertain. Never drop an explicit later reversal.
 const verifiedChange=kind!=="topic"&&confidence>.86&&c.nli.match>.86;
 const tested=verifiedChange&&kind==="solves"&&c.primary[1]>.55&&
   /(?:实测|测试|试了|试过|连试).{0,6}(?:[两三四五六七八九十0-9]+[轮次遍趟回]|正常|通过)/.test(l);
 if(reason&&!(tested&&reason.startsWith("同一事项")&&!D.adverse(l)))return topic(reason);
 const continuation=n.text.slice(a.end,a.end+160).split(/[。！？!?；;\r\n]/u)[0];
 if(!/[。！？!?；;]$/.test(l)&&/^[，,]/.test(continuation)&&
    /(?:没|未|尚|只|但是|不过|仍|还得|不行|无法|失败)/.test(continuation))
  return topic("同一句还有未核实的后续内容，无法确认全部完成。");
 const requestedAnswer=/[?？]|能否|有没有|不知|打听|想知道|问问|到底|查清/.test(r);
 const confirmed=requestedAnswer&&/确认|查到|问到|答复|回复|回信|确实|问过|查清|查明|答应了/.test(l);
 const appointment=/约(?:我|你|好|在|到)?(?:明天|后天|周[一二三四五六日天]|下周).{0,5}(?:送|拿|去|过来|上门|来修)/.test(l)&&
   !/约|定下|敲定|确认时间/.test(r);
 const futureWork=appointment||/(?:明天|下周|下个?月|周[一二三四五六日天]|改天)(?:到时|才|再|会|来|去|帮|开始).{0,6}(?:修|送|处理|补|装|查|改|测)/.test(l);
 const authorization=verifiedChange&&kind==="solves"&&/人选|找个|找位|找人|约到|确定|定下|能否|能不能/.test(r);
 let claim=confirmed||authorization?l.replace(/答应了?/g,""):l;
 if(a.joint&&verifiedChange&&/[?？].{5,}[。！!]$/.test(claim))claim=claim.replace(/[?？]/g,"");
 if(now&&old&&now[1]<old[0]||futureWork||R.uncertain.test(claim)||
    E.adjacent(n,job.left,D.overlap,"current",D.compareText)||E.adjacent(o,job.right,D.overlap,"prior",D.compareText))
  return topic("记录包含计划、时间冲突或未完成的条件。");
 // A partial result is still a topical link, even if the pair classifier
 // is very confident about the successful part.
 const residual=/(?:照旧(?:为空|空白|出错|无效)|没(?:有)?(?:抢到|订到|办成|装成|拿到|补到|收到|修好)|(?:还|仍|依旧).{0,6}(?:不行|没动|没变|没好|卡住)|(?:没变|照旧|未变)[。！!，,；;]?$)/.test(l);
 const parallel=/(?:还|仍|继续|照)(?:得|要|然|在|常)?(?:按|用|收|登记|写|记)(?!不)|同时保留|两边都|一起用|一块用|并行/.test(l);
 // Check whether the positive observation actually concerns the period
 // named in the goal, rather than a contrasting period in another clause.
 const periods=[/白天|日间|白昼/,/夜间|夜里|晚间|晚上|天黑|夜晚/];
 const observations=l.split(/[，,。；;！]/u);
 const observed=/清楚|清晰|正常|达标|通过|成功|能用|能看清|可用|没有问题/;
 const partialPeriod=kind!=="replaces"&&periods.some((p,i)=>p.test(r)&&!periods[1-i].test(r)&&
   observations.some(s=>periods[1-i].test(s)&&observed.test(s))&&
   observations.some(s=>p.test(s))&&!observations.some(s=>p.test(s)&&observed.test(s)));
 const jointConclusion=verifiedChange&&c.primary[k]>.78&&Math.min(c.nli.effect[k],c.nli.previous[k])>.86;
 // When a change is corroborated, test what is being withdrawn.
 // Retiring the old rule is positive evidence of adoption. Revocation
 // of a new rule is still a contradiction.
 const adverse=jointConclusion&&kind==="replaces"?
   observations.some(s=>D.adverse(s)&&!(s.includes("作废")&&anchors(s,r)>0&&
     !/新|本次|这次|刚刚|现在/.test(s)&&!D.adverse(s.replace(/作废/g,"")))):D.adverse(l);
 if(adverse||D.incompatibleResult(l,r.replace(/楼顶/g,"屋顶"),{},{},jointConclusion?kind:undefined)||E.continuedUse(l)||residual||partialPeriod||
    (parallel&&kind!=="solves"))
  return topic("记录还有未完成的部分，或原来的做法还在继续。");
 if(c.unfinished&&!supported){
   if(c.nli.effect[0]>.20||c.primary[0]>.25||c.judge.match<.70)
    return topic("最后一处观察未能证实原目标全部达成。");
   return none("整体判断与最后一处观察有分歧。");
 }
 if(verified&&prior.relation==="topic")return {...prior,model};
 if(supported&&(prior.relation===kind||verified&&kind==="topic"&&
     (ticket||/复测|验证|重试|测试|每次|验收|实测|抽查/.test(l))))return {...prior,model};
 if(confirmed&&c.before[2]>.85&&independent>=2&&
    !/未能|不知道|没能|未解决|不清|还没|稍后|下次|再查|等候|尚无|拒绝|无法/.test(l)&&
    (kind==="solves"||c.outcome[1]>.3&&/能|确实|查到|查明/.test(l)))
  return show("solves","旧记录里的疑问已有具体答复，请核对答复是否完整。");
 if(kind==="topic"&&confidence<.82&&c.primary[0]<.1)return none("两次复核对是否完成仍有分歧。");
 if(kind==="topic"&&(confidence>.68||matched))return topic("两段谈到同一事项，尚不能确认实际结果。");
 if(!E.covers(l,r)&&confidence<.66)return none("尚未核对实际覆盖范围。");
 // A high pooled score must not override a direct rejection by the
 // progress model and the separately trained outcome classifier.
 if(c.nli.effect[k]<.33&&c.outcome[k]<.40)return none("结果与进度的复核存在分歧。");
 const consensusType=c.primary.indexOf(Math.max(...c.primary))===k;
 const agreement=matched||consensusType&&c.nli.current>.95&&c.judge.match>.74&&c.nli.effect[k]>.70||
   c.nli.effect[k]>.94&&c.nli.previous[k]>.5&&c.judge.match>.85&&independent>=2;
 if(kind==="topic"||confidence<(agreement ? .64 : consensusType ? .73 : .8))return none("还不能确认变化的类型。");
 return show(kind,kind==="solves"?"新记录提供了旧问题的结果，请核对两处原句。":"新做法可能已接替原做法，请核对两处原句。");
}
async function compare(old,text){
 const search=await index([{id:"old",text:old}]);
 const {results}=await search({id:"new",text});
 if(results[0]?.relation==="none")return {...results[0],left:"",right:""};
 return results[0]||{relation:"none",label:"未建立关联",left:"",right:"",reason:"未找到两端都可用的安全原句。",model};
}
module.exports={index,compare,pieces,model};
