"use strict";
const bindings=require("./bindings.cjs");
const crypto=require("node:crypto");
const model=require("./model.cjs");
const validate=require("./check.cjs");
function conflict(msg){throw Object.assign(Error(msg),{status:409})}
function split(s){
  const formal=s.notes.q.filter(q=>q.done);
  const drafts=s.answerDrafts||[];
  // A1 kept unfinished questions inline. Keep them accessible without indexing them.
  const pending=new Map([...s.notes.q.filter(q=>!q.done),...drafts].map(q=>[q.id,q]));
  const working=[...pending.values(),...formal.filter(q=>!pending.has(q.id))];
  return {formal,working};
}
function linksFor(s,n){
  if(!n)return [];
  const key="n"+n.id;
  const ids=new Set([...s.notes.m.map(x=>"n"+x.id),...s.notes.q.filter(x=>x.done).map(x=>"q"+x.id),...s.works.map(x=>"w"+x.id)]);
  return [...new Set([...s.works.filter(w=>w.notes.includes(n.id)).map(w=>"w"+w.id),
    ...(s.relations||[]).filter(pair=>pair.includes(key)).map(pair=>pair.find(x=>x!==key)).filter(id=>ids.has(id))])].sort();
}
function base(s,n,links){
  if(!n)return "";
  const input=[n,links||linksFor(s,n)];
  const epoch=s.noteEpochs?.["n"+n.id];
  if(epoch)input.push(epoch);
  return crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
function versions(s){
  const index=new Map(s.notes.m.map(n=>["n"+n.id,new Set()]));
  for(const w of s.works)for(const id of w.notes)index.get("n"+id)?.add("w"+w.id);
  for(const [a,b] of s.relations||[]){index.get(a)?.add(b);index.get(b)?.add(a)}
  return Object.fromEntries(s.notes.m.map(n=>[n.id,base(s,n,[...index.get("n"+n.id)].sort())]));
}
function project(s,working){
  const {formal,working:items}=split(s);
  const {answerDrafts,noteEpochs,receipts,folderKeys,documents,insights,...view}=s;
  view.cited=[...new Set([...formal,...items].flatMap(q=>q.links.filter(l=>q.answer.includes("【"+l.n+"】")).map(l=>l.id)))];
  view.targets=bindings.targets(s);
  view.linkGenerations=Object.fromEntries(Object.keys(view.targets).map(id=>[id,s.noteEpochs?.[id]||""]));
  view.folderKeys=bindings.keys(s);
  view.commits=documents||{};
  view.notes={...s.notes,q:working?items:formal};
  if(working){view.published=formal;view.notes.folders=bindings.directories(s)}
  const graph=model.graph(s);
  graph.edges.push(...require("./analysis.cjs").activeEdges(s));
  return {...view,bases:versions(s),analysisExcluded:insights?.excluded||[],graph};
}
const {signature}=bindings;
function reconcile(s,next,replace,folderChange,complete){
  const {formal,working}=split(s);
  const old=new Map(s.notes.m.map(m=>[m.id,m]));
  const byId=new Map(next.m.map(m=>[m.id,m]));
  const gone=new Set();
  const oldBases=versions(s);
  for(const [id,n] of old){
    const m=byId.get(id);
    if(!m || replace&&signature(m)!==signature(n))gone.add("n"+id);
  }
  // Distinguish an imported object from its predecessor, even with a recycled id.
  for(const m of next.m)if(!old.has(m.id)||gone.has("n"+m.id)){
    s.noteEpochs||={};s.noteEpochs["n"+m.id]=crypto.randomUUID();
  }
  const previous=new Map(formal.map(q=>[q.id,q]));
  const revised=new Map(working.map(q=>[q.id,q]));
  const rename=bindings.moveFolders(s,next,folderChange,replace);
  const live=[],pending=[];
  for(const q of next.q){
    const prior=previous.get(q.id);
    const w=revised.get(q.id);
    const finishing=bindings.publication(prior,q,w,gone,byId,replace?null:complete);
    // A draft's renewed version must not leak into a cancellation or a
    // compatibility import of the earlier, still published answer.
    const basis=q.done&&prior&&!finishing?prior:w;
    const copy=bindings.citations(q,basis,old,byId,!replace);
    if(q.done)live.push(copy);
    else{
      pending.push(copy);
      // An incoming work in progress must not discard a published answer.
      if(prior){
        if(prior.links.some(l=>!byId.has(l.id)&&prior.answer.includes("【"+l.n+"】")))conflict("已完成回答仍引用该资料。请先完成新的回答。");
        live.push(bindings.citations({...prior,links:prior.links.filter(l=>byId.has(l.id))},prior,old,byId));
      }
    }
  }
  if(replace){
    // Ordinary JSON omits drafts. Preserve existing revisions without allowing
    // them to point to a replacement object. Detach incompatible revisions.
    for(const q of working.filter(q=>!q.done)){
      const earlier=previous.get(q.id),newer=live.find(v=>v.id===q.id);
      const same=earlier&&newer&&earlier.answer===newer.answer&&earlier.title===newer.title;
      const links=q.links.filter(l=>byId.has(l.id)&&!gone.has("n"+l.id));
      const detach=(!same&&newer)||byId.has(q.id)||pending.some(x=>x.id===q.id);
      pending.push(bindings.citations({...q,id:detach?crypto.randomUUID():q.id,links,title:(detach?"原修订稿 · ":"")+q.title},q,old,byId));
    }
    for(const q of formal){
      const target=live.find(v=>v.id===q.id);
      if(!target||target.title!==q.title||target.answer!==q.answer)gone.add("q"+q.id);
    }
  }
  for(const q of live)if(!previous.has(q.id)||gone.has("q"+q.id)){
    s.noteEpochs||={};s.noteEpochs["q"+q.id]=crypto.randomUUID();
  }
  s.notes={v:1,folders:next.folders,m:next.m,q:live};
  s.answerDrafts=pending;
  for(const w of s.works)w.notes=w.notes.filter(id=>byId.has(id)&&!gone.has("n"+id));
  const valid=new Set(model.graph(s).nodes.filter(n=>n.type!=="topic").map(n=>n.id));
  const remains=id=>valid.has(id)&&!gone.has(id);
  s.relations=(s.relations||[]).filter(([a,b])=>remains(a)&&remains(b));
  for(const d of s.drafts||[]){
    const priorLinks=d.links||[],priorFolder=d.folder;
    const oldNote=old.get(d.note),newNote=byId.get(d.note);
    d.links=priorLinks.filter(remains);
    const lost=d.links.length!==priorLinks.length;
    if(lost){
      d.linksChanged=true;
      if(d.proof)for(const id of priorLinks)if(!remains(id))delete d.proof[id];
    }
    // Removing a draft-only destination cancels the move. The formal
    // record's current folder still owns the document, if it survives.
    if(rename.has(d.folder))d.folder=rename.get(d.folder)||
      (newNote&&!gone.has("n"+d.note)?newNote.folder:"");
    if(oldNote&&newNote&&priorFolder===oldNote.folder&&newNote.folder!==oldNote.folder)d.folder=newNote.folder;
    const previousBase=d.base,was=d.note;
    if(d.note&&gone.has("n"+d.note)){
      d.note=null;d.base="";d.detached=true;if(s.documents)delete s.documents[d.id];
    }else if(d.note&&d.base===oldBases[d.note]&&bindings.sameExceptFolder(oldNote,newNote)){
      // Only align a draft which matched the pre-change original. A concurrent
      // body edit must still hit the original optimistic-concurrency barrier.
      d.base=base(s,newNote);
    }
    if(lost||priorFolder!==d.folder||was!==d.note||previousBase!==d.base){
      d.lineage||=d.requestId;d.requestId=crypto.randomUUID();
    }
  }
  try{validate(s.notes);validate({...s.notes,q:split(s).working})}catch{conflict("恢复会破坏既有引用或草稿，已停止。")}
}
module.exports={base,versions,linksFor,project,reconcile,split};
