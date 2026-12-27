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
const probability=s=>{
 const largest=Math.max(...s),raw=s.map(x=>Math.exp(x-largest)),sum=raw.reduce((a,b)=>a+b);
 return raw.map(x=>x/sum);
};
const log=p=>Math.log(.012+p);
// Retain only the bi-encoder, the multi-task passage judge and the
// reference-conditioned NLI model. No proxy predictions for removed heads.
async function rerank(pool){
 const judgments=await net.judge(pool.map(({a,b})=>[b.text,a.text]));
 for(const [i,c] of pool.entries()){
  c.judge=judgments[i];
  c.words=D.overlap(c.a.text,c.b.text);
  c.score=c.mix+.28*c.judge.match+Math.min(c.words.length,5)*.009;
 }
}
function categorize(c){
 const {judge,nli}=c;
 // The two tasks share a backbone. Normalize their weights as one
 // judgement, then combine with the independent NLI readings.
 const primary=probability(judge.global.map((v,k)=>.6*log(v)+.4*log(judge.detail[k])));
 const type=probability(primary.map((p,i)=>.23*log(p)+.74*log(nli.effect[i])+.31*log(nli.previous[i])));
 c.primary=primary;c.type=type;
 c.kind=classes[1+type.indexOf(Math.max(...type))];
}
function pieces(n,starts){
 if(!n||D.restrictedNote(n)||n.sample||n.tags?.includes("私密草稿"))return [];
 // A redacted qualification can invalidate every earlier success claim.
 if(n.text.split(/[。！？!?;；\r\n]/u).some(p=>privacy.entangled(p)))return [];
 // An attributed example can contain a fully formed result. Treat the
 // quotation and its context as one item, even across punctuation.
 if(/(?:示例|范例|样例|样句|例文|仿写|照抄|摘抄|引用|引语|复述|台词|剧本里|练习|(?:判断|模拟|测试|填空|选择|阅读|练习|改错|造句|听力)题|出题|题干|试题|演示用|朗读|跟读|照读|照念|试音|试读|念(?:了|出|一遍|两遍|三遍)|录音测试|录音样本|模拟(?:场景|案例|演练)|假想|编造|杜撰|训练材料|演示文稿|虚构(?!值)|教学用|并非实情|没有实际发生)/.test(n.text)&&
    /[“”「」『』"：:]|示例|范例|样句|练习用|编造|杜撰/.test(n.text))return [];
 const parts=L.chunks(n,D.semanticUnits(n)).filter(p=>p.text.length>=3&&D.safe(p.text)&&!E.personal(p.text)&&
   !/^(?:顺带一提|说个题外话|换个话题|插一句|另说一句|另外一件事|无关紧要|顺便说|还有一件事|再记一笔|说点别的|顺手一记|别的事|补记[:：])/.test(p.text));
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
const nearKey=text=>canonical(text).replace(/^(?:补充一下|简单记一下|说起来|我想起来了|对了|顺便|顺手|另外|补充|补记|还有|还有个事|还有件事|再说|题外|说个事|想起来了|记一下)/,"");
const eligible=(a,b)=>a.id!==b.id&&nearKey(a.text)!==nearKey(b.text);
// The small models screen a single save. A match score is not proof of
// resolution. Require a unique event, agreement on the relation and two
// independently verifiable, intact statements for a local shortcut.
function screen(pool,n,byNote,external,debug){
 const ordered=[...pool].sort(desc("score"));
 const lead=ordered[0];
 if(!lead)return {top3:[],edges:[],results:[],review:[]};
 const plausible=ordered.filter(c=>c.sim>=.54||c.judge.match>=.32||
   c.words.length>=2||c.words.some(w=>/^\d{3,}$/.test(w)));
 const {a,b,o,judge}=lead;
 const whole=byNote.get(n.id).length===1&&byNote.get(o.id).length===1&&
   a.text===n.text.trim()&&b.text===o.text.trim();
 const clear=whole&&lead.sim>=.74&&judge.match>=.84&&
   (!ordered[1]||lead.score-ordered[1].score>.12)&&anchors(a.text,b.text)>=2;
 let verdict,edge;
 if(clear&&compatible(a.text,b.text)){
  const job=D.pair(n,o,a,b),local=R.verdict(job,n,o);
  const k=classes.indexOf(local.relation)-1;
  if(k>=0&&judge.global[k]>=.87&&judge.detail[k]>=.80&&
    (k!==0||R.uncertain.test(a.text)||E.continuedUse(a.text))&&
    !differentScope(n,a,b.text)&&!differentScope(o,b,a.text)){
   const accepted=R.edgeFrom(job,local,"织页 · 本机轻量核对");
   if(accepted&&D.recordedPair(accepted,n,o)){verdict=local;edge=accepted}
  }
 }
 // A second sentence can contain the result even if the anchor is weak.
 const context=byNote.get(n.id).length>1||ordered.some(c=>byNote.get(c.o.id).length>1);
 if(!external&&!edge&&(plausible.length||context))return null;
 // These offsets identify potential evidence only. The provider path
 // independently applies its more restrictive disclosure rules.
 const review=external&&!edge?plausible.filter(c=>compatible(c.a.text,c.b.text)&&
   (c.words.length||c.sim>=.66&&c.judge.match>.65)&&
   Math.min(c.a.salience,c.b.salience)>=.52).slice(0,3).map(c=>({
    id:c.o.id,left:[c.a.start,c.a.end],right:[c.b.start,c.b.end]
   })):[];
 const selected=ordered.slice(0,edge?1:3);
 const results=selected.map(c=>{
  const decision=verdict||{relation:"none",left:"",right:"",
   reason:review.length?"需要进一步核对原句。":"本机初筛未发现有依据的关联。"};
  if(!debug)return decision;
  return {a:excerpt(c.a),b:excerpt(c.b),o:{id:c.o.id},sim:c.sim,judge:c.judge,
   type:c.judge.global,kind:decision.relation,words:c.words,verdict:decision,stage:"light"};
 });
 return {top3:selected.map(c=>c.o.id),edges:edge?[edge]:[],results,review,stage:"light"};
}
function compatible(l,r){
 return D.sameScope(l,r)&&!R.areaMismatch(l,r)&&!opposed(l,r)&&
   !conflictingCodes(l,r)&&!distinctSubjects(l,r)&&!disclaimed(l,r)&&!disclaimed(r,l)&&
   !nameCollision(l,r)&&!conflictingNames(l,r)&&!state.symptomOnly(l,r);
}
async function index(history,{cache=new Map(),valid=()=>true,externalReview=false}={}){
 const historyParts=new Map(history.map(n=>[n.id,pieces(n)]));
 // Recurring isolated boilerplate in otherwise different records is a
 // poor identity anchor. It may still qualify an adjacent passage.
 const frequency=new Map();
 for(const parts of historyParts.values()){
  for(const key of new Set(parts.map(p=>nearKey(p.text))))
   frequency.set(key,(frequency.get(key)||0)+1);
 }
 const boilerplate=p=>p.text.length<=24&&frequency.get(nearKey(p.text))>=2;
 const chunks=[...historyParts.values()].flatMap(parts=>parts.filter(p=>parts.length===1||!boilerplate(p)));
 const docs=new Map(history.map(n=>[n.id,n]));
 const lex=bm.buildIndex(chunks);
 await net.embed([...historyParts.values()].flat(),cache,valid);
 async function search(n,starts,debug=false){
  const current=pieces(n);
  const left=current.filter(p=>(current.length===1||!boilerplate(p))&&(!starts||starts.some(a=>a>=p.start&&a<p.end)));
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
  await rerank(pool);
  if(!valid())throw Error("权限已变化");
  const light=screen(pool,n,byNote,externalReview,debug);
  if(light)return light;
  await passages.extend(pool,n,byNote,cache,valid);
  if(!valid())throw Error("权限已变化");
  if(pool.some(c=>c.a.joint||c.b.joint))await rerank(pool);
  pool.sort(desc("score"));
  // Do not fill three slots at all costs. Reject ungrounded matches
  // before the more expensive identity check. A different passage of
  // the same new note can still have its own well-supported target.
  const top=pool.filter((c,i)=>!i||c.sim>=.52&&(c.judge.match>=.07||c.sim>=.70)&&
   !(Math.min(c.a.text.length,c.b.text.length)<7&&c.words.length<2&&c.judge.match<.72)).slice(0,3);
  const edges=[],results=[];
  if(!valid())throw Error("权限已变化");
  const pairsToCheck=top.map(({a,b})=>[b.text,a.text]);
  // After weak matches are pruned, a solitary directional reading can
  // overstate identity. Compare both orders together so both readings
  // share the quantization range, without adding unrelated candidates.
  const symmetric=top.length===1&&pool.length>1;
  if(symmetric)pairsToCheck.push([top[0].a.text,top[0].b.text]);
  const entailments=await net.entail(pairsToCheck);
  if(symmetric){
   const {match,identity}=entailments[1];
   top[0].reverse={match,identity};
  }
  if(!valid())throw Error("权限已变化");
  for(const [i,c] of top.entries()){
   c.nli=entailments[i];
   categorize(c);
  }
  // Identity is symmetric, the direction of a resolution is not. Only use
  // the reversed reading for object identity, never for the relation type.
  // Restrict the extra pass to a leading candidate with independent support.
  const leader=top[0];
  const close=top.filter(c=>leader.score-c.score<.05&&c.sim>=.60&&c.nli.match>=.4&&
    c.nli.identity>=.18&&Math.min(c.a.text.length,c.b.text.length)>=6);
  const reverseChecks=close.filter(c=>!c.reverse&&(c.nli.identity<.92||c.judge.match<.65));
  if(reverseChecks.length){
   const readings=await net.entail(reverseChecks.map(c=>[c.a.text,c.b.text]));
   if(!valid())throw Error("权限已变化");
   for(const [i,c] of reverseChecks.entries()){
    const {match,identity}=readings[i];
    c.reverse={match,identity};
   }
  }
  await checkEventFocus(close,cache,valid);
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
   const review=await net.judge(pairs);
   if(!valid())throw Error("权限已变化");
   for(const [i,{c}] of checks.entries()){
    const q=read[i].effect[0];
    // Both judgement heads must support the final observation. Pool in
    // log space so that one enthusiastic reader cannot erase a denial.
    const {global,detail}=review[i];
    const pending=Math.pow(global[0]*detail[0],.3)*Math.pow(q,.4);
    // A free-standing aside at the end is not a counter-observation.
    // Preserve explicit failures even when the isolated tail lacks a subject.
    const last=checks[i].last;
    const extra=read[i].match<.20&&!D.overlap(last,c.b.text).length&&
      /^(?:顺带|还(?:多|添|抽|长|顺便|帮)|另外|接着|随后)/.test(last)&&
      !state.failed(last)&&!D.adverse(last)&&!/(?:但|卡|仍|没|未|其他|另一|无法|不能)/.test(last);
    c.unfinished=pending>.63&&!extra;
    c.lastObservation=read[i];
   }
  }
  for(const c of top){
   const {a,b,o}=c;
   const job=D.pair(n,o,a,b);
   const verdict=decide(c,n,o,job,top[0].score-c.score,c.score-(pool[1]?.score??0));
   // Diagnostics need source coordinates, never the whole history record
   // (including its withheld paragraphs) or reusable embeddings.
   if(debug)results.push({...c,o:{id:o.id},a:excerpt(a),b:excerpt(b),verdict});
   else results.push(verdict);
   const edge=R.edgeFrom(job,verdict,model);
   if(edge&&D.recordedPair(edge,n,o))edges.push(edge);
  }
  return {top3:top.map(c=>c.o.id),edges,results};
 }
 return search;
}
function excerpt({id,start,end,text,block,salience,joint}){
 return {id,start,end,text,block,salience,joint};
}
// A shared opening can be a place/person/project instead of the event.
// Compare the residual statements independently. Never quote the residual,
// use it as positive evidence, or compare across an excluded boundary.
async function checkEventFocus(pool,cache,valid){
 const pending=[];
 const body=s=>s.normalize("NFKC").toLowerCase().replace(/^[\s\p{P}]+/gu,"").replace(/[\s\p{P}]+$/gu,"");
 for(const c of pool){
  const l=body(c.a.text),r=body(c.b.text);
  let common=0;
  while(common<l.length&&l[common]===r[common])common++;
  if(common<2||common>=Math.min(l.length,r.length)-3)continue;
  const rest=s=>s.slice(common).replace(/^[的在把给又也\s,，:：]+/u,"");
  const x=rest(l),y=rest(r);
  if(x.length<4||y.length<4||!D.safe(x)||!D.safe(y))continue;
  // Compare semantics without allowing a high retrieval score for a
  // proper name to hide two different predicates.
  pending.push({c,x:{text:x},y:{text:y},single:!/[。;；!,，?]/.test(l),
    shortPrior:!/[。;；!,，?]/.test(r)});
 }
 if(!pending.length)return;
 const rows=pending.flatMap(({x,y})=>[x,y]);
 await net.embed(rows,cache,valid);
 if(!valid())throw Error("权限已变化");
 const readings=await net.judge(pending.map(({x,y})=>[y.text,x.text]));
 if(!valid())throw Error("权限已变化");
 for(const [i,{c,x,y,single,shortPrior}] of pending.entries()){
  c.focus={sim:net.cosine(x.vec,y.vec),match:readings[i].match,
    shared:anchors(x.text,y.text),single,shortPrior};
 }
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
// Compare ordinal and named identities by role, apart from mutable counts.
function distinctSubjects(a,b){
 const ids=text=>{
  const out=new Map(),t=D.compareText(text);
  const add=(key,value)=>{
   if(!out.has(key))out.set(key,new Set());
   out.get(key).add(value);
  };
  for(const [_,id,noun] of t.matchAll(/(?:第)?([a-z]|\d{1,5}|[甲乙丙丁一二三四五六七八九十]+)(?:号|座)?(楼|栋|厅|食堂|餐厅|宿舍|站台|校区|车间|机房|展厅|车库|机柜|窗口|车道|库区|教室|号线|号机|分店|场馆|柜台|仓库|单元|病区|厂区)/gu))
   add(noun,D.compareText(id+"个"));
  for(const [_,title] of t.matchAll(/《([^》]{2,40})》/gu))add("title",title);
  for(const [_,modifier,noun] of t.matchAll(/([东南西北]|[红绿蓝黄黑白青紫橙灰粉]色?)(?:边|侧|面的|区的|的)?([一-鿿]{2})/gu))
   add("modifier:"+noun,modifier[0]);
  return out;
 };
 const left=ids(a),right=ids(b);
 return [...left].some(([key,set])=>right.has(key)&&![...set].some(v=>right.get(key).has(v)));
}
function disclaimed(a,b){
 // Including the other subject after an explicit exclusion increases
 // vector similarity. A negated reference cannot establish identity.
 return a.split(/[，,。；;!?！？]/u).some(s=>
   /(?:(?<!是)不是|并非|不属|不涉及|不包括|不算|不含|无关|没关系|别(?:跟|和|算|混)|不相干|不要混|两回事|另一(?:个|处|家|台|座|栋)|隔壁|相邻)/.test(s)&&
   (D.overlap(s,b).length>0||/隔壁|相邻|另(?:一家|一处|一座)/.test(s))&&
   !/(?:不是|并非).{0,6}(?:故障|问题|原因|没|不|坏|错|出在)/.test(s));
}
function conflictingNames(l,r){
 // Compare the name at the same slot immediately before a shared
 // category. Do not interpret deictics or actions as proper names.
 const stem=t=>t.replace(/^(?:听说|刚才|昨天|最近|今天|上次|现在|我在|我去|去过|我们|我家|我把|我给|到了|去|给|在|从|把)/u,"");
 const a=stem(l),b=stem(r);
 const name=t=>/^[一-鿿]{2}$/u.test(t)&&!/[我的那这同老新旧因让从给换已修了试又到要每先开原后前把个一上在下]/.test(t);
 return name(a.slice(0,2))&&name(b.slice(0,2))&&a.slice(0,2)!==b.slice(0,2)&&
   a.slice(2,4)===b.slice(2,4)&&/^[一-鿿]{2}$/.test(a.slice(2,4))&&
   !a.includes(b.slice(0,2))&&!b.includes(a.slice(0,2));
}
// Detect near-identical entity names before interpreting a nearly identical
// failure report. Different modifiers of the same role are not aliases.
function nameCollision(a,b){
 const lead=s=>s.normalize("NFKC").replace(/^(?:(?:我|我们)?(?:昨天|今天|今天早上|上周|刚才|这次|之前|刚刚|以前|刚)?(?:去了|在|把|给|帮|从|替|到|去|对)?[「“《]?)/u,"");
 const l=lead(a),r=lead(b);
 // A common place before two named organizations does not make their
 // equipment interchangeable. A short form of the same name is allowed.
 const organization=s=>s.match(/^([一-鿿]{2,6}?)(剧团|社团|乐团|协会|俱乐部|公司|合作社|学校|中心|书院|车队|球队|舞团|乐队|社|团)(?!区|会|群|保|交|圆|体|结|购)/u);
 const xOrg=organization(l),yOrg=organization(r);
 if(xOrg&&yOrg&&xOrg[1]!==yOrg[1]&&xOrg[1].slice(0,2)===yOrg[1].slice(0,2)&&
    !l.includes(yOrg[0])&&!r.includes(xOrg[0]))return true;
 let prefix=0;
 while(prefix<l.length&&l[prefix]===r[prefix])prefix++;
 if(prefix>3||![l,r].every(t=>/^[一-鿿]$/u.test(t[prefix]||"")))return false;
 const modifiers=/了|我|你|的|把|用|给|去|换|在|地|有|看|说|要|做|才|会|得|已|开|那|这|上|下|老|旧|新|养|等|们|还|又|正|前|后|今|昨|只|过|来|着|试|刚|想|改|需|借/;
 if(modifiers.test(l[prefix]+r[prefix]))return false;
 const x=l.slice(prefix+1),y=r.slice(prefix+1);
 let rest=0;
 while(rest<x.length&&x[rest]===y[rest]&&/^[一-鿿]$/u.test(x[rest]))rest++;
 if(rest<2||prefix+rest<3)return false;
 const shared=x.slice(0,rest);
 if(/^(?:时候|一直|已经|开始|今天|最近|每次|重新|原来|还是)/.test(shared))return false;
 return /(?:站|社|馆|场|店|部|院|厅|队|组|厂|坊|所|园|楼|班|区|号|室|校|团|台|街|村|城|路|巷|铺|行|局|仓|库|营|桥|港|码头|大厦|书屋|协会|学校|小学|中心|公司|基地|公寓|酒店|餐厅|剧场|平台)/.test(shared);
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
// The next sentence can narrow applicability without being safe to append.
// It may disqualify a match, but cannot supply a missing identity or result.
function differentScope(note,p,other){
 const next=note.text.slice(p.end,p.end+120).split(/[。;；！？!?\r\n]/u)[0];
 if(!/(?:不(?:通用|适用于|互认|共用)|仅(?:限于|适用于|针对)|只(?:适用|对.{1,10}生效)|与.{1,10}无关)/.test(next))return false;
 return !D.overlap(next,other).length;
}
function decide(c,n,o,job,gap,margin){
 const {a,b,sim,kind,type,words,judge}=c,l=a.text,r=b.text;
 const show=(relation,reason)=>({relation,label:D.labels[relation]||"未建立关联",left:l,right:r,reason,model});
 const none=msg=>({...show("none",msg),left:"",right:""}),topic=msg=>show("topic",msg);
 if(Math.min(a.salience,b.salience)<.52||c.judge.match<.35&&(Math.min(l.length,r.length)<9||!words.length))
  return none("弱证据可能只是附带内容，未显示片段。");
 // For scope comparison only, discard the verb leading into a venue
 // and normalize location synonyms. Evidence always uses source offsets.
 const scope=t=>t.replace(/^(?:我|他|她)?[\p{Script=Han}]{0,2}?(?:现在|以前|平时)?去(?=[\p{Script=Han}]{2,5}中心)/u,"").replace(/楼顶/g,"屋顶");
 if(!D.sameScope(l,r)||R.areaMismatch(scope(l),scope(r))||state.symptomOnly(l,r)||opposed(l,r)||
   differentScope(n,a,r)||differentScope(o,b,l))
  return none("两段所说的对象或场景不同。");
 const independent=anchors(l,r),confidence=Math.max(...type),k=type.indexOf(confidence);
 const clearLead=gap===0&&margin>.08&&judge.match>.55&&Math.min(l.length,r.length)>=10;
 const reciprocal=clearLead&&c.reverse&&c.reverse.identity>.70&&c.reverse.match>.78&&
   sim>.67&&c.nli.match>.55&&independent>=1&&confidence>.83&&c.primary[k]>.60;
 // No lexical override for a contradictory identity reading.
 if(conflictingCodes(l,r)||distinctSubjects(l,r)||disclaimed(l,r)||disclaimed(r,l)||nameCollision(l,r)||
   (c.nli.identity<.95&&conflictingNames(l,r))||(!reciprocal&&c.nli.identity<.35)||c.nli.match<.28)
   return none("事项或编号不一致，相似的描述不足以建立关联。");
 if((kind!=="topic"||c.nli.effect[0]<.6)&&(missingEvidence(n,a,false)||missingEvidence(o,b,true)))
   return none("证明交接或完成所需的内容已隔离，不能仅凭残句连线。");
 const prior=R.verdict(job,n,o);
 const supported=prior.relation==="solves"||prior.relation==="replaces";
 const ticket=words.length>=2&&words.some(w=>/^\d{3,}$/.test(w));
 // Require both an absolute match and an independent signal. A large
 // margin alone can occur when every other record is irrelevant.
 const alignedReading=clearLead&&c.reverse&&c.nli.identity>=.63&&c.nli.match>.70&&
   judge.match>.80&&independent>=2&&confidence>.90&&c.primary[k]>.8&&
   (c.reverse.match>.50||c.nli.match>.9);
 if(!reciprocal&&!alignedReading&&c.nli.identity<.72&&(independent<2||sim<.70||c.nli.match<.8))
   return none("现有线索还不足以确认是同一对象。");
 if(kind==="topic"&&judge.match<.50&&(sim<.7&&c.primary[0]<.9||!independent)&&!supported&&!ticket)
   return none("虽有相同线索，事项复核未能确认是在跟进同一件事。");
 if(!ticket&&!supported&&kind==="topic"&&
    (words.length<=1&&independent<2&&sim<.70&&c.nli.identity<.92||
     Math.min(l.length,r.length)<8&&independent<2||
     Math.max(l.length,r.length)<17&&independent<2&&judge.match<.8))
   return none("孤立短句不足以证明事项相同。");
 // A small lead or a second choice is weak evidence when the object
 // check disagrees. Do not convert a score for the relation into a match.
 if(!ticket&&((gap>0&&sim<.72&&(!supported||judge.match<.5))||
    (margin<.05&&c.nli.identity<.90&&!supported)||
    (sim<.78&&c.nli.identity<.60&&c.primary[k]<.70&&!supported)))
   return none("候选的对象仍然有歧义，无法确认目标。");
 if(kind==="topic"&&!ticket&&!supported&&sim<.73&&
    (c.nli.identity<.65||c.nli.match<.78||judge.match<.5&&c.nli.identity<.96||c.primary[0]<.08)&&
    !R.uncertain.test(l)&&!E.continuedUse(l))
   return none("两种判读对是否在跟进同一事项存在分歧。");
 if(c.focus&&!ticket){
  const {single,shortPrior,sim:residual,match,shared}=c.focus;
  const unsupported=match<.4&&residual<.62||residual<.49||sim-residual>.22;
  const continuation=/仍|依然|还没|照旧|没变|复现|复发|商量|讨论|待定|继续|照常|没能|再次|复测|复查|仍旧|打算|试行|试用/.test(l);
  // When the name is gone, a strong *semantic* match between the
  // remaining predicates can confirm a paraphrase without a literal anchor.
  const paraphrased=gap===0&&margin>.12&&match>.87&&residual>.65&&
    c.nli.identity>.93&&c.nli.match>.93&&judge.match>.90&&confidence>.80;
  if(!paraphrased&&((kind==="topic"&&single&&!continuation&&
        (shortPrior||!shared||match<.60||residual<.62))||
    (!shared&&single&&unsupported)||
    (!shared&&shortPrior&&c.nli.identity<.99&&!supported&&
       (residual<.65||match<.72||sim-residual>.1))||
    (!shared&&unsupported&&judge.match<.75&&!supported)||
    (kind==="topic"&&single&&match<.45&&residual<.60&&!continuation)||
    (shared<=1&&unsupported&&match<.35&&c.primary[k]<.5&&!supported)))
   return none("去掉共同的背景后，无法确认是在跟进同一事项。");
 }
 if(c.reverse&&kind!=="topic"&&!ticket&&c.nli.identity<.9&&
    (c.reverse.identity<.18&&c.reverse.match<.25&&independent<2||
      c.nli.identity<.60&&c.reverse.identity<.35&&c.reverse.match<.5||
      !/[，,。;；!?！？].+/.test(l)&&c.reverse.identity<.65))
   return none("对调记录复核后，对象仍有歧义。");
 if(gap>0&&c.nli.identity<.97&&!ticket&&independent<3)
   return none("有更匹配的记录，缺乏独立证据支持第二个目标。");
 const paraphrase=gap===0&&margin>.07&&sim>=.545&&judge.match>.76&&
  c.nli.match>.74&&confidence>.7&&Math.min(l.length,r.length)>=7&&
  (!words.length||independent>1||sim>=.7||c.nli.identity>.85&&judge.match>.91);
 const corroborated=independent>=2&&sim>=.63&&
   (judge.match>.72||independent>=3||judge.match>.28&&c.nli.match>.65);
 const aligned=corroborated||judge.match>.70&&sim>=.70||judge.match>.45&&sim>=.755;
 const verified=(ticket&&prior.relation!=="none"||supported&&sim>=.68)&&words.length>=2;
 // A long paraphrase can be rejected by lexical reranking even when
 // its meaning and the result are unambiguous to both inference heads.
 const matched=gap===0&&sim>=.60&&(sim>=.67||judge.match>.68||independent>=2)&&Math.min(l.length,r.length)>=10&&
   Math.min(c.nli.prior,c.nli.current)>.91&&Math.min(c.nli.effect[k],c.nli.previous[k])>.76;
 const semantic=c.nli.match>=.72&&sim>=.575&&
   (words.length>=2||judge.match>.5||sim>.66)&&
   (c.nli.identity>.8||independent>=2||sim>.685||judge.match>.78);
 if(!independent&&!words.length&&sim<.67&&(judge.match<.75||c.nli.match<.92)&&!verified)
   return none("没有共同对象，语义与事项复核未形成一致判断。");
 if(independent<2&&sim<.69&&c.nli.current<.8&&!verified&&!reciprocal)return none("两段可能只是提及同类事物。");
 if(gap>.045&&!verified||!semantic&&!paraphrase&&!aligned&&!verified&&!matched&&!reciprocal&&!alignedReading||c.nli.match<.5&&!verified)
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
 // If the text itself contains the earlier question and an answer, only
 // the remaining claim is uncertain. Never drop an explicit later reversal.
 const verifiedChange=kind!=="topic"&&confidence>.86&&c.nli.match>.86;
 // "又修了漏水的管子" describes another intervention. Only normalize
 // the modifier of an action, leaving every subsequent observation intact.
 const evidence=verifiedChange?l.replace(/又(?=(?:换|修|补|处理)(?:了|好).{1,6}的)/g,""):l;
 const reason=state.contra(evidence,n.text.slice(a.end,a.end+160));
 const tested=verifiedChange&&kind==="solves"&&c.primary[1]>.55&&
   /(?:实测|测试|试了|试过|连试).{0,6}(?:[两三四五六七八九十0-9]+[轮次遍趟回]|正常|通过)/.test(l);
 if(reason&&!(tested&&reason.startsWith("同一事项")&&!D.adverse(evidence)))return topic(reason);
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
 // A completed pilot is history when both semantic readings agree on
 // replacement and the text separately confirms adoption after the pilot.
 if(verifiedChange&&kind==="replaces"&&state.exit.test(l))
  claim=claim.replace(/试(?:行|点)(?:过|结束)?后(?=.{0,6}正式)/g,"");
 if(a.joint&&verifiedChange&&/[?？].{5,}[。！!]$/.test(claim))claim=claim.replace(/[?？]/g,"");
 if(now&&old&&now[1]<old[0]||futureWork||R.uncertain.test(claim)||/破例|仅此一次|就这一次|只此一回/.test(l)||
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
     !/新|本次|这次|刚刚|现在/.test(s)&&!D.adverse(s.replace(/作废/g,"")))):D.adverse(evidence);
 const reference=r.replace(/楼顶/g,"屋顶");
 // Preservation of content after a save/restart is the requested result
 // for a loss bug. It does not imply continued use of a former process.
 const retainedData=verifiedChange&&kind==="solves"&&/(?:清空|消失|丢|重置|不见|没了|保不住|覆盖|不保存)/.test(r)&&
    /(?:保留|还在|仍在|没丢|保持)/.test(l)&&!/(?:原办法|旧版|原流程|旧系统|两种|并用|依然使用)/.test(l);
 if(adverse||D.incompatibleResult(l,reference,{},{},verifiedChange?kind:undefined)||(!retainedData&&E.continuedUse(l))||residual||partialPeriod||
    (parallel&&kind!=="solves"))
  return topic("记录还有未完成的部分，或原来的做法还在继续。");
 if(c.unfinished&&!supported){
   if(c.nli.effect[0]>.20||c.primary[0]>.25||c.judge.match<.70||c.lastObservation.match>.6)
    return topic("最后一处观察未能证实原目标全部达成。");
   return none("整体判断与最后一处观察有分歧。");
 }
 if(verified&&prior.relation==="topic")return {...prior,model};
 // Distinguish documenting a symptom from changing it. The last action
 // must also read as a continuation, not a result, in the entailment model.
 if(kind==="solves"&&c.lastObservation?.effect[0]>.8&&c.lastObservation.previous[0]>.7&&
    /拍(?:了|下)|录(?:了|下)|截(?:了|图)|留(?:了|下)|记(?:了|下)/.test(l)&&
    /照片|视频|近照|截图|放大图|发给|给.{1,10}看/.test(l)&&!supported)
   return topic("新记录补充了问题的线索，还不能确认问题已经解决。");
 if(supported&&(prior.relation===kind||verified&&kind==="topic"&&
     (ticket||/复测|验证|重试|测试|每次|验收|实测|抽查/.test(l))))return {...prior,model};
 if(confirmed&&c.judge.global[1]>.85&&independent>=2&&
    !/未能|不知道|没能|未解决|不清|还没|稍后|下次|再查|等候|尚无|拒绝|无法/.test(l)&&
    (kind==="solves"||c.judge.detail[1]>.3&&/能|确实|查到|查明/.test(l)))
  return show("solves","旧记录里的疑问已有具体答复，请核对答复是否完整。");
 if(kind==="topic"&&confidence<.82&&c.primary[0]<.1&&!/(?:仍然|依然|依旧|还没|尚未|另一|剩余)/.test(l))return none("两次复核对是否完成仍有分歧。");
 const consistent=gap===0&&margin>.12&&sim>.7&&judge.match>.8&&c.nli.match>.92&&c.nli.identity>.9;
 if(kind==="topic"&&(confidence>.68||matched||consistent&&c.primary[0]>.85))
   return topic("两段谈到同一事项，尚不能确认实际结果。");
 if(!E.covers(l,r)&&confidence<.66)return none("尚未核对实际覆盖范围。");
 // A high pooled score must not override a direct rejection by the
 // NLI model and independently trained whole-pair judgement.
 if(!supported&&c.primary[k]<.15&&c.primary[0]>.80&&confidence<.93)
   return none("整段判读仍指向跟进，缺少足够证据支持状态改变。");
 if(c.nli.effect[k]<.33&&c.judge.global[k]<.40)return none("结果与进度的复核存在分歧。");
 const consensusType=c.primary.indexOf(Math.max(...c.primary))===k;
 const agreement=matched||consistent&&c.primary[k]>.8||consensusType&&c.nli.current>.95&&c.judge.match>.74&&c.nli.effect[k]>.70||
   c.nli.effect[k]>.94&&c.nli.previous[k]>.5&&c.judge.match>.85&&independent>=2;
 // Type probabilities are conditional on matching. Discount strong claims
 // when the independent judge doubts the match AND favors no change.
 const reliability=1-(1-judge.match)*c.primary[0];
 if(kind==="topic"||confidence*reliability<.64||confidence<(agreement ? .64 : consensusType ? .73 : .8))
   return none("还不能确认变化的类型。");
 return show(kind,kind==="solves"?"新记录提供了旧问题的结果，请核对两处原句。":"新做法可能已接替原做法，请核对两处原句。");
}
async function compare(old,text){
 const search=await index([{id:"old",text:old}]);
 const {results}=await search({id:"new",text});
 if(results[0]?.relation==="none")return {...results[0],left:"",right:""};
 return results[0]||{relation:"none",label:"未建立关联",left:"",right:"",reason:"未找到两端都可用的安全原句。",model};
}
module.exports={index,compare,pieces,model};
