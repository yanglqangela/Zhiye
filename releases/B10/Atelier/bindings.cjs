"use strict";
const {createHash,randomUUID}=require('node:crypto');
const digest=parts=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const signature=n=>JSON.stringify([n.text,n.source,n.image||"",n.title||""]);
const snapshot=n=>digest(signature(n));
const conflict=message=>{throw Object.assign(Error(message),{status:409})};

// Link identity outlives cosmetic changes. A replacement must rotate the epoch,
// even if the same id is later imported with the exact same visible text.
function targets(s){
  const rows=[];
  for(const n of s.notes.m)rows.push(["n"+n.id,[signature(n),n.tags,n.fav]]);
  for(const w of s.works)rows.push(["w"+w.id,[w.title,w.description,w.category,w.year,w.stack]]);
  for(const q of s.notes.q)if(q.done)rows.push(["q"+q.id,[q.title,q.answer]]);
  return Object.fromEntries(rows.map(([id,value])=>[id,digest([id,s.noteEpochs?.[id]||"",value])]));
}
function verifyTargets(s,links,proof){
  if(!links.length)return;
  const now=targets(s);
  for(const id of links)if(!now[id]||proof?.[id]!==now[id])
    conflict("关联对象已变化，请重试以移除失效关联。正文仍在本页。");
}

function directories(s){return [...new Set([...s.notes.folders,...(s.drafts||[]).map(d=>d.folder).filter(Boolean)])]}
function keys(s){
  return Object.fromEntries(directories(s).map(n=>[n,s.folderKeys?.find(x=>x.name===n)?.key||digest(["legacy-folder",n])]));
}
function moveFolders(s,next,change,replace){
  const prev=keys(s),removed=directories(s).filter(f=>!next.folders.includes(f)),added=next.folders.filter(f=>!Object.hasOwn(prev,f));
  const rename=new Map();
  for(const from of removed){
    const dest=change?.from===from?change.to:!replace&&removed.length===1&&added.length===1?added[0]:"";
    if(dest&&!added.includes(dest))conflict("文件夹目标有变化，请刷新后再试。");
    rename.set(from,dest||"");
  }
  s.folderKeys=next.folders.map(name=>{
    const from=[...rename].find(([,v])=>v===name)?.[0];
    return {name,key:(Object.hasOwn(prev,name)&&prev[name])||(from&&prev[from])||randomUUID()};
  });
  return rename;
}
// A label is not an identity. Only an explicit create may allocate a key.
// A stale selection must never resurrect a folder or follow its namesake.
function folderFor(s,name,key,create){
  if(!name){
    if(key||create)conflict("文件夹选择不完整，请重新选择。");
    return;
  }
  const known=keys(s);
  if(create){
    if(key||Object.hasOwn(known,name))conflict("同名文件夹已经存在，未自动移入。请重试后重新选择。");
    const assigned=randomUUID();
    s.notes.folders.push(name);
    (s.folderKeys||=[]).push({name,key:assigned});
    return assigned;
  }
  if(!key||!Object.hasOwn(known,name)||known[name]!==key)
    conflict("目录已变化或缺少原标识，请重试并重新选择。正文已保留。");
  return key;
}
function sameExceptFolder(a,b){
  return !!(a&&b)&&signature(a)===signature(b)&&a.fav===b.fav&&JSON.stringify(a.tags)===JSON.stringify(b.tags)&&a.timestamp===b.timestamp;
}

// Keep the number -> source binding, not a private copy of any source text.
// A working answer and its last submitted version may have different bindings.
// Incoming "replace" is an import hint, never evidence of a user's decision
// to change a published citation. Only a matching, saved revision can do so.
function publication(prior,incoming,working,gone,byId,complete){
  if(!prior||!incoming.done)return false;
  const completing=complete===prior.id&&working&&!working.done;
  const revisionMatches=completing&&working.answer===incoming.answer&&working.title===incoming.title&&
    working.links.length===incoming.links.length&&working.links.every(l=>
      incoming.links.some(x=>x.n===l.n&&x.id===l.id&&x.s===l.s));
  if(completing&&!revisionMatches)conflict("修订稿已变化，请先存稿并核对引用，再完成回答。");
  const cited=new Map(incoming.links.filter(l=>incoming.answer.includes("【"+l.n+"】")).map(l=>[l.n,l]));
  for(const l of prior.links){
    if(!prior.answer.includes("【"+l.n+"】")||!cited.has(l.n))continue;
    const next=cited.get(l.n);
    if(gone.has("n"+l.id)||next.id!==l.id&&!revisionMatches)
      conflict("已完成回答的引用【"+l.n+"】不能直接改换出处。原资料未覆盖，请重新修订、核对出处后再完成回答。");
  }
  if(revisionMatches)for(const l of working.links){
    if(cited.has(l.n)&&(gone.has("n"+l.id)||l.stale||l.stamp&&l.stamp!==snapshot(byId.get(l.id))))
      conflict("引用【"+l.n+"】的出处已改变，请核对当前版后再完成回答。");
  }
  return !!revisionMatches;
}
function citations(q,prior,old,byId,renew=false){
  if(!q)return q;
  return {...q,links:q.links.map(l=>{
    const n=byId.get(l.id),before=old.get(l.id);
    const other=prior?.links.find(t=>t.id===l.id&&t.n===l.n);
    const stamp=renew&&l.renew===true&&!q.done?snapshot(n):
      other?.stamp||(other&&before?snapshot(before):typeof l.stamp==="string"&&/^[a-f0-9]{64}$/.test(l.stamp)?l.stamp:snapshot(n));
    return {id:l.id,n:l.n,s:l.s,stamp,...(stamp!==snapshot(n)?{stale:true}:{})};
  })};
}
function sourceEdited(s,older,newer){
  if(!older||signature(older)===signature(newer))return;
  for(const q of [...s.notes.q,...(s.answerDrafts||[])])for(const l of q.links){
    if(l.id!==newer.id)continue;
    l.stamp||=snapshot(older);
    if(l.stamp===snapshot(newer))delete l.stale;else l.stale=true;
  }
}
module.exports={directories,signature,targets,verifyTargets,keys,moveFolders,folderFor,sameExceptFolder,publication,citations,sourceEdited};
