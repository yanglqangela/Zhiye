"use strict";
// Only the offline engine can use this view. Never enqueue it at a provider.
// A unit in the privacy ledger may not be skipped, reordered, or synthesized.
const D=require("./discovery.cjs"), E=require("./event-window.cjs");
const state=require("./event-state.cjs");
const aside=/^(?:另外|顺手|顺便|另记|对了|附记|还有件事|题外|另外一件事|再记|说起来|顺带|另一个|插一句)/;
const stop=/^(?:的.|.的|现在|已经|一直|目前|东西|上次|这里|起来|有点|还是|刚才|这次|终于|一样|之后|昨天|明天|下周|以前|以后|这样|了一|有了|到了|今天|上周|我们|回来|一个|全部|最近|开始|需要|那个|可以|好像|继续|看到|公司|顺便|完成|每次|大家|平时|同一|目前|结果|直接|就是|只要|采用|改成|改用|只有|使用|目前|准备|正式|解决|正常|出现|都在|都能|原来|新买)$/;
const pivot=/^(?:现在|原[有来先本]|以前|之前|旧|老|从此|如今|刚|后来|随后|今天起|自此|再试|复测|重新|更换|实际|结果|到手|上次|这次|再看|这回|检查|试了|确认|但|不过|而且|同一|刚刚|我(?:刚|又|再|试|看|去|下载|打开|查过|跑了|拿到))/;
const evidence=/已|终于|原来|复测|实测|不再|没再|检查|确认|改用|改为|替换|全部|一律|再也|正式|只用|停用|仍然|还是|又|依旧|部分|退回|验收|都|完了|好了|交了|有了|到了|上了|对了|清了|齐了|出来了|通了|通啦|还没|仍有/;
const key=s=>D.canonical(s).replace(/[\s\p{P}]/gu,"");
function chunks(note,units=D.localUnits(note)){
 const rows=[];
 for(const u of units){
  const last=rows.at(-1);
  if(!aside.test(u.text)&&last&&last.block===u.block&&!/[。！？!?；;]$/.test(last.text)&&
     /^[，, \t]*$/.test(note.text.slice(last.end,u.start))&&u.end-last.start<=220&&
     !E.independent(last.text,u.text)&&!E.personal(u.text)&&D.safe(note.text.slice(last.start,u.end))){
    last.end=u.end;last.text=note.text.slice(last.start,u.end);
  }else if(!aside.test(u.text))rows.push({...u});
 }
 return rows;
}
const tokens=(a,b)=>D.overlap(a,b).filter(x=>!stop.test(x));
function windows(n,peer,rows){
 const out=[];
 for(const [i,row] of rows.entries()){
  if(row.text.length<3||!D.safe(row.text))continue;
  out.push(row);
  const after=rows[i+1];
  if(!after||row.block!==after.block||after.end-row.start>220||!/^\s*$/.test(n.text.slice(row.end,after.start))||
    E.independent(row.text,after.text)||E.personal(after.text))continue;
  const x=tokens(row.text,peer),y=tokens(after.text,peer);
  const leads=/^(?:(?:终于|已经|刚刚|总算|全部)?(?:解决了|找到了|搞定了|办好了|补齐了|修好了|完成了|恢复了|收到了|拿到了|办完了|通过了|通了))[啦啊！。!]*$/.test(row.text);
  if((x.length&&y.length&&(evidence.test(after.text)||evidence.test(row.text)||state.exit.test(after.text)&&state.rolledOut.test(row.text)))||
     (x.length&&(pivot.test(after.text)||/^(?:实际|实测|可我|可一|没想到|结果|可是|哪知|第二天|谁知|不到|过了|几个小时)/.test(after.text))&&
      (evidence.test(after.text)||state.failed(after.text)))||leads&&y.length){
    const text=n.text.slice(row.start,after.end);
    if(D.safe(text))out.push({...row,text,end:after.end,joined:true});
  }
 }
 return out;
}
function choose(n,o,current,changed,aligned){
 // A withheld clause may be a correction or even a negative observation.
 // Never let a second pass recover or enlarge such an excerpt.
 if(D.privateSkip(n)||D.privateSkip(o)||[n,o].some(t=>/勘误|撤回.{0,4}结论|上句作废|更正一下|前述有误/.test(t.text)))return current;
 const l=chunks(n),r=chunks(o);if(!l.length||!r.length)return current;
 const candidates=(rows,doc,other)=>windows(doc,other.text,rows)
  .map(p=>({p,weight:tokens(p.text,other.text).length}))
  .filter(x=>x.weight).sort((a,b)=>b.weight-a.weight).slice(0,8).map(x=>x.p);
 const left=candidates(l,n,o),right=candidates(r,o,n);
 let best=current,high=0;
 const assess=(a,b,base)=>{
  if(changed&&!changed.some(i=>a.start<=i&&i<a.start+a.text.length))return;
  if(key(a.text)===key(b.text)||!D.sameScope(a.text,b.text)||!aligned(a.text,b.text))return;
  const words=tokens(a.text,b.text);
  if(!words.length)return;
  // Compare the surviving windows by both identity and state evidence.
  // Give explicit limits and reversals precedence over a shorter success.
  const contradiction=state.failed(a.text);
  const linkedOutcome=state.observed(a.text,b.text);
  const score=words.length*3+Number(contradiction)*4+Number(linkedOutcome)*2+
   Number(state.transition(a.text,b.text))*2+Number(evidence.test(a.text))+Number(base)*.05+
   Number(/[，,]/.test(a.text)&&evidence.test(a.text))+Number(/[，,]/.test(b.text))*.5+
   Number(a.joined===true)*.6+Number(/也没|省掉|撤了|已停|退掉|再没|已退|不再|退回|停用|废止|已关|搬走|换掉|拆了|失效|不用了|关闭|撤下|全换|取代|退订|退了|作废|取下|取消|退役|下线|全撤|封存|拆除|告别/.test(a.text))*1.2-(a.text.length+b.text.length)*.003;
  if(score>high){high=score;best=base?current:D.pair(n,o,a,b)}
 };
 if(current)assess(current.left,current.right,true);
 for(const a of left)for(const b of right)assess(a,b,false);
 return best;
}
function plan(idx,n,history,changed,aligned){
 const p=D.plan(idx,n,changed),jobs=[];
 const ids=p.requests.length?p.requests.map(j=>j.right.id):p.top3;
 for(const id of ids){
  const o=history.find(o=>o.id===id);
  if(!o||o.id===n.id||key(o.text)===key(n.text))continue;
  const j=choose(n,o,p.requests.find(j=>j.right.id===id),changed,aligned);
  if(j)jobs.push(j);
  if(jobs.length===3)break;
 }
 return jobs;
}
function verify(s,n,peer){
 if(!n||n.id!==s.id||D.version(n)!==s.version||n.text.slice(s.start,s.start+s.text.length)!==s.text||!D.safe(s.text))return false;
 return D.verifySource(s,n,peer)||windows(n,peer.text,chunks(n)).some(p=>p.start===s.start&&p.text===s.text);
}
module.exports={plan,verify,chunks};
