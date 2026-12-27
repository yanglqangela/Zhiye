// Quick capture is available before login and in the author's own studio.
// Public exhibitions and the example space never mount a writable editor.
let composingNote=false, captureBusy=false, capturePhoto=null, recentSave="";
const writeIcon = path => '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
const photoIcon=writeIcon("M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M17 8a1 1 0 1 0 0 .1");
const privateIcon=writeIcon("M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3");
const warnDevice="当前空间靠本机 Cookie 识别。清除前请设置本机口令，以后可以用口令重新打开。";
function recordPicture(n){
  return n?.image?'<img class="privateNoteImage" src="'+h(img(db,n.image,true))+'" loading="lazy" alt="记录配图">':"";
}
function photoField(id){
  return '<input id="'+id+'File" type="file" accept="image/jpeg,image/png,image/webp" hidden>'+
    '<button type="button" id="'+id+'Pick" class="photoPick">'+photoIcon+'图片</button>';
}
function attach(field,photo,onChange,message){
  const input=$("#"+field+"File"),preview=$("#"+field+"Preview"),pick=$("#"+field+"Pick");
  const show=()=>{
    preview.replaceChildren();
    if(!photo){preview.hidden=true;return}
    preview.hidden=false;
    const image=document.createElement("img");
    image.src=photo.url;image.alt="记录配图预览";
    const remove=document.createElement("button");
    remove.type="button";remove.textContent="移除图片";
    remove.onclick=()=>{
      if(photo.file)URL.revokeObjectURL(photo.url);
      photo=null;onChange(null);input.value="";show();
    };
    preview.append(image,remove);
  };
  function choose(file){
    if(!file)return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8388608){
      message("请选一张不超过 8 MB 的 JPG、PNG 或 WebP 图片。");input.value="";return;
    }
    if(photo?.file)URL.revokeObjectURL(photo.url);
    photo={file,url:URL.createObjectURL(file)};
    onChange(photo);message("");show();
  }
  input.onchange=()=>choose(input.files[0]);
  pick.onclick=()=>input.click();
  const area=$("#"+field);
  area.onpaste=e=>{
    const f=e.clipboardData?.files?.[0];if(f?.type.startsWith("image/")){e.preventDefault();choose(f)}
  };
  show();
}
const splitTags=t=>[...new Set(t.split(/[#，,、\s]+/).filter(Boolean))];
const readPhoto=photo=>!photo?.file?Promise.resolve(""):new Promise((ok,fail)=>{
  const reader=new FileReader();
  reader.onload=()=>ok(reader.result.split(",")[1]);
  reader.onerror=()=>fail(Error("图片未能读取，请重新选择。"));
  reader.readAsDataURL(photo.file);
});
let switchChain=Promise.resolve(), writing=null, draftTimer=0, pendingWrite=null, switching=false, fileQuery="", fileSection="all", folderFilter="", folderFilterKey;
const heading=n=>n?.title||n?.text?.split("\n")[0]?.trim().slice(0,34)||n?.source||"无标题记录";
function documentLinks(note){
  if(!note||!db)return [];
  const key="n"+note.id;
  return [...new Set(db.graph.edges.filter(e=>e.editable&&(e.source===key||e.target===key)).map(e=>e.source===key?e.target:e.source))];
}
function loadDocument(doc,draft=false){
  clearTimeout(draftTimer);composingNote=false;
  if(capturePhoto?.file)URL.revokeObjectURL(capturePhoto.url);
  capturePhoto=null;
  const n=doc||{};
  recordText=n.text||"";tagText=(n.tags||[]).join(" ");
  chosen=draft?[...n.links]:documentLinks(doc);
  const note=draft?n.note:n.id;
  writing={noAnalysis:!!((draft&&n.noAnalysis)||db?.analysisExcluded?.includes(note)),copy:!!(draft&&n.copy),original:db?.targets?.["n"+note],originalLinks:documentLinks(note?{id:note}:null),
    proof:{...db?.targets,...(draft?n.proof:{})},generations:{...db?.linkGenerations},folderKey:directoryKey(db,n.folder),lineage:draft?n.lineage||n.requestId:null,
    id:draft?n.id:crypto.randomUUID(),note:draft?n.note:n.id||null,title:n.title||"",source:n.source||"",folder:n.folder||"",image:n.image||"",
    base:draft?n.base:(db?.bases?.[n.id]||""),draftRev:draft?n.requestId:null,seq:0,saved:0,attempt:null,error:false,status:draft?(n.detached?"原记录已移除，已保留为独立草稿":n.linksChanged?"已恢复草稿，失效关联已移除":"已恢复本机草稿"):n.id?"已保存":"",savedAt:n.updated};
  if(draft){
    refreshSelection(writing,db);
    if(writing.linksChanged)writing.status+=" · 已移除失效关联";
  }
}
function ensureDocument(){
  if(!writing)loadDocument(db?.drafts?.[0],!!db?.drafts?.length);
}
function draftState(){
  const e=writing;if(!e)return;
  const hint=$("#saveHint");
  if(hint){
    hint.classList.toggle("failed",!!e.error);
    hint.textContent=e.status;
    if(e.error)hint.insertAdjacentHTML("beforeend",btn("retry","重试")+(e.retryStatus===409||e.uncertain?btn("rescue","另存新文件"):""));
  }
  for(const x of all('[data-action=discardFile]'))x.hidden=!e.draftRev&&e.seq===e.saved;
  const exportBtn=$('[data-action=markdown]');if(exportBtn)exportBtn.hidden=!e.note&&!e.draftRev&&!e.seq;
  const count=$("#fileCount");if(count)count.textContent="草稿 "+(db?.drafts?.length||0);
  const actions=$("#afterSave");
  if(actions)actions.hidden=!!(e.draftRev||e.seq!==e.saved||captureBusy||e.error);
  const countButton=$(".captureActions [data-action=pick]");
  if(countButton&&e.linksChanged)countButton.innerHTML=icon(8)+"手动引用"+(chosen.length?" · "+chosen.length:"");
  const links=$("#linkPreview");
  if(links)links.textContent=chosen.map(id=>nodeFor(id)?.title).filter(Boolean).join(" · ");
}
function fileFolders(){
  return [...new Set([...(db?.notes.folders||[]),...(db?.drafts||[]).map(d=>d.folder),writing?.folder].filter(Boolean))];
}
// Bind the key to each rendered option, just like a link in the picker.
// The display name may be reused by a different folder during an async write.
function directoryKey(state,name){
  const keys=state?.folderKeys;
  return name&&keys&&Object.hasOwn(keys,name)?keys[name]:undefined;
}
function folderName(state,key){
  return key?Object.entries(state?.folderKeys||{}).find(([,v])=>v===key)?.[0]||"":"";
}
function folderOptions(filter=false){
  const selected=filter?folderFilter:writing.folder;
  return fileFolders().filter(t=>!filter||directoryKey(db,t)).map(t=>
    '<option value="'+h(t)+'" data-key="'+h(directoryKey(db,t)||"")+'"'+(selected===t?' selected':'')+'>'+h(t)+'</option>').join('');
}
function editorFolders(){
  return '<option value="">未分类</option>'+folderOptions()+
    '<option value="__new_folder_action__">＋ 新建文件夹</option>';
}
// The displayed folder is a projection, never proof that the author moved a
// file. A pending selection survives readback only while its identity exists.
// A create is one document's intent at its first submitted revision.
function selectFolder(e,name,key,create=false){
  e.folder=name;e.folderKey=key;e.folderMoved=false;e.folderWarning="";
  e.folderIntent=create?{mode:"create",document:e.id,name}:{mode:"move",key};
}
function currentFolder(e,state){
  const draft=state.drafts?.find(d=>d.id===e.id);
  const id=e.note||state.commits?.[e.id]?.note;
  const source=draft||state.notes.m.find(n=>n.id===id);
  return source?.folder??"";
}
function reconcileFolders(e,state,fork=false){
  if(folderFilterKey){
    folderFilter=folderName(state,folderFilterKey);
    if(!folderFilter)folderFilterKey=undefined;
  }
  const intent=e.folderIntent;
  let name=currentFolder(e,state);
  if(intent?.mode==="create"){
    if(!fork&&intent.document===e.id&&(intent.rev===undefined||intent.rev===state.rev)&&
        !directoryKey(state,intent.name))return;
    // A retry or a rescue cannot issue an old create against a new snapshot.
    e.folderIntent=null;
    e.folderWarning="未重复新建目录。";
  }else if(intent?.mode==="move"){
    const destination=folderName(state,intent.key);
    if(destination||!intent.key)name=destination; // explicit 未分类 is valid
    else{
      e.folderIntent=null;
      e.folderWarning="所选目录已失效。";
    }
  }
  const key=directoryKey(state,name);
  if(name!==e.folder||key!==e.folderKey)e.folderMoved=true;
  e.folder=name;e.folderKey=key;
  if(fork)e.folderIntent=key?{mode:"move",key}:null;
}
function syncFolderControl(e){
  const field=$("#folderChoice");
  if(!field||writing!==e)return;
  if(field.value!==e.folder||field.selectedOptions[0]?.dataset.key!==(e.folderKey||"")&&e.folder)
    field.innerHTML=editorFolders();
  // An old option keeps its key even if a namesake appears. On activation
  // show the change and ask for a fresh selection from the updated list.
  for(const opt of field.options){
    if(!opt.dataset.key)continue;
    const current=folderName(db,opt.dataset.key);
    if(current!==opt.value)opt.textContent=opt.value+(current?"（改名为 "+current+"）":"（已移除）");
  }
}
const writingPrompts=[
  ["一个想法","刚刚有什么想法，值得以后再想一想？"],
  ["一个问题","今天卡在哪里？下次想先试什么？"],
  ["一点进展","这次做了什么改变？结果和预期一样吗？"]
];
function followButton(id,targets=db.targets) {
  // Carry the revision that accompanied the visible excerpt, even across autosaves.
  return targets?.[id]?btn("followNote","引用并新写","",JSON.stringify([id,targets[id]])):"";
}
function captureMarkup(first){
  ensureDocument();
  const starter=!db?.notes.m.length&&!recordText&&!writing.source&&!writing.draftRev;
  return '<div class="docbar">'+(first?"":btn("newFile","＋ 新建记录","newFile"))+
    (first?'<span>标题和标签可以留空</span>':btn("files",'我的文件 <small id="fileCount">草稿 0</small>','fileDrawer'))+
    (writing.note?'<span class="editingLabel">正在编辑原记录</span>':writing.draftRev?'<span class="editingLabel">继续写草稿</span>':"")+
    '<span class="privacy">'+privateIcon+'私密</span></div>'+
    '<div class="capture"><div class="captureHead"><input id="fileTitle" aria-label="记录名称" placeholder="无标题记录" maxlength="120" value="'+h(writing.title)+'">'+
    '<select id="folderChoice" aria-label="移动到文件夹">'+editorFolders()+'</select></div>'+
    (starter?'<div class="starters" aria-label="写作提示">'+writingPrompts.map(([label],i)=>
      '<button type="button" data-prompt="'+i+'" aria-pressed="false">'+label+'</button>').join("")+'</div>':"")+
    '<textarea id="quick" aria-label="记下此刻的想法" placeholder="记下此刻的想法，只填正文即可…" maxlength="30000">'+h(recordText)+'</textarea>'+
    '<div class="attachment" id="quickPreview" hidden></div>'+
    '<input id="tags" aria-label="可选标签" placeholder="# 添加标签，空格或逗号分隔" value="'+h(tagText)+'">'+
    '<input id="docSource" aria-label="来源" maxlength="30000" placeholder="书名、出处或 https://…" value="'+h(writing.source)+'"'+(writing.source?'':' hidden')+'>'+
    '<div id="linkPreview"></div><div class="flex"><div class="captureActions">'+photoField('quick')+'<button type="button" id="toggleSource" aria-controls="docSource" aria-expanded="'+!!writing.source+'">来源</button>'+
    (!first?btn("pick",icon(8)+'手动引用'+(chosen.length?" · "+chosen.length:"")):"")+
    '</div><div class="writeActions">'+btn("saveDraft","存草稿")+btn("record",(writing.note?'保存修改':'保存记录')+' <kbd>Ctrl ↵</kbd>',"black")+'</div></div></div>'+
    '<div class="saveStrip"><span id="saveHint" tabindex="-1" role="status" aria-live="polite"></span>'+
    btn("markdown","导出 Markdown")+btn("discardFile",writing.note?"取消修改":"丢弃草稿")+'</div>'+
    (writing.note?'<div id="afterSave" hidden>'+btn("newFile","＋ 写下一条")+
      followButton("n"+writing.note)+btn("locate","在图谱中查看 ↗","","n"+writing.note)+
      (db.local&&db.notes.m.length===1?'<small>设置口令后，清除 Cookie 也能找回空间。'+btn("bind","设置本机口令")+'</small>':"")+'</div>':"")+brainStrip(first);
}
function showFiles(list){
  const drafts=db?.drafts||[],notes=db?.notes.m||[],keyword=fileQuery.trim().toLowerCase();
  const rows=[...drafts.map(n=>[n,true]),...notes.map(n=>[n,false])].filter(([n,d])=>
    (fileSection==="all"||(fileSection==="draft")===d)&&(!folderFilter||(folderFilter==="-"?!n.folder:n.folder===folderFilter))&&
    matchesNote(n,keyword));
  rows.sort(([a],[b])=>newestFirst(a,b));
  showBatch(list,rows,([n,d])=>
    btn(d?"loadDraft":"loadFile",'<strong>'+h(heading(n).slice(0,120))+'</strong>'+(n.title&&n.text?'<span class="fileExcerpt">'+h(n.text.trim().slice(0,45))+'</span>':'')+'<small>'+(d?(n.copy?'草稿 · 副本':'草稿'):'已保存')+'　'+h(n.folder||"未分类")+' · '+h(n.updated||n.timestamp?new Date(n.updated||n.timestamp).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}):"时间未知")+'</small>',
      "docRow"+((d?n.id===writing.id:n.id===writing.note&&!writing.draftRev)?" current":""),n.id),
    '<p class="nothing">'+(keyword||folderFilter||fileSection!=="all"?"这里暂无匹配的文件。":"还没有文件。输入后自动存为本机草稿。")+'</p>',25);
}
function fileShelf(modal){
  return '<div class="fileShelf" id="'+(modal?'drawerShelf':'mainShelf')+'">'+(modal?'':'<div class="flex"><h2>我的文件</h2><small>草稿 '+(db?.drafts?.length||0)+'</small></div>')+
    '<div class="fileFilters"><input class="fileQuery" type="search" aria-label="搜索文件" placeholder="搜索文件或正文" value="'+h(fileQuery)+'">'+
    '<select class="folderFilter" aria-label="按文件夹筛选"><option value="">全部文件夹</option><option value="-"'+(folderFilter==='-'?' selected':'')+'>未分类</option>'+
    folderOptions(true)+
    '</select></div><div class="fileTabs">'+[["all","全部"],["draft","草稿"],["done","已保存"]].map(([id,label])=>btn("fileSection",label,fileSection===id?"selected":"",id)).join("")+
    (db?'<a href="/materials#manage-folders" class="foldersGo">管理文件夹 ↗</a>':"")+'</div><div class="fileList"'+(modal?'':' id="fileList"')+'></div></div>';
}
function bindShelf(){
  for(const host of all(".fileShelf")){
    const refresh=()=>showFiles(host.querySelector(".fileList"));
    refresh();
    host.querySelector(".fileQuery").oninput=e=>{fileQuery=e.target.value;refresh()};
    host.querySelector(".folderFilter").onchange=e=>{
      const field=e.target;
      folderFilterKey=field.selectedOptions[0]?.dataset.key||undefined;
      folderFilter=folderFilterKey?folderName(db,folderFilterKey):field.value;
      if(!folderFilter&&folderFilterKey){
        folderFilterKey=undefined;field.value="";
        host.querySelector(".fileList").textContent="原文件夹已移除，请重新筛选。";return;
      }
      refresh();
    };
  }
}
function firstRecord(){
  root.className="writeStart";
  root.innerHTML='<header>'+mark+'<nav><a href="/showcase">作品展厅</a>'+btn("login","打开已有空间","existingLogin")+btn("register","新建本机空间","join")+'</nav></header>'+
    '<div class="startGrid"><section><div class="writeTitle"><h1>开始记录</h1><small>本机私密空间</small></div>'+
    captureMarkup(true)+'<p class="deviceHint">停笔自动存草稿。保存后可以引用它写下一条，在图谱里看到两条记录的联系。</p>'+
    '<p class="deviceHint">首次保存会创建本机空间。清除 Cookie 前请设置本机口令，以便重新打开。</p></section>'+
    '<aside class="startAside"><a href="/explore#graph" class="exploreLink"><small>只读示例　/　知识图谱</small><strong>看看记录怎样串成项目 ↗</strong>'+
    '<span>从一份选型笔记出发，探索「拾页」背后的技术决策。</span></a>'+
    '<a class="exhibitionLink" href="/showcase"><img src="/0.jpg" alt="画廊示例，海岸边的建筑与红衣人"><span>浏览示例作品展 ↗</span></a>'+
    '<button type="button" data-action="directory">本机展厅索引 ↗</button></aside></div>';
  bindCapture();
}
function markChange(){
  const e=writing;e.seq++;e.attempt=null;e.error=false;
  clearTimeout(draftTimer);
  e.status="有未保存的修改";draftState();
  if(!composingNote)draftTimer=setTimeout(()=>persist("draft"),800);
}
async function manualDraft(){
  const editor=writing;
  if(!editor||composingNote)return;
  if(editor.seq===editor.saved&&!editor.draftRev){editor.status="输入新内容后即可存草稿。";draftState()}
  else await persist("draft");
  if(!access.locked&&editor===writing)(editor.error?$("#saveHint"):$("#quick"))?.focus();
}
function bindCapture(){
  const quick=$("#quick"),tags=$("#tags"),name=$("#fileTitle"),folder=$("#folderChoice");
  const source=$("#docSource"),toggle=$("#toggleSource");
  for(const input of [quick,name,tags,source]){
    input.oncompositionstart=()=>{composingNote=true;clearTimeout(draftTimer)};
    input.oncompositionend=()=>{composingNote=false;clearTimeout(draftTimer);draftTimer=setTimeout(()=>persist("draft"),800)};
  }
  toggle.onclick=()=>{source.hidden=!source.hidden;toggle.setAttribute("aria-expanded",String(!source.hidden));if(!source.hidden)source.focus()};
  source.oninput=()=>{writing.source=source.value;markChange()};
  // Prompts are hints only. Selecting one must not create a space or a draft.
  for(const button of all(".starters button"))button.onclick=()=>{
    if(writing!==editor||quick.value)return;
    const selected=button.getAttribute("aria-pressed")==="true";
    for(const item of all(".starters button"))item.setAttribute("aria-pressed",String(!selected&&item===button));
    quick.placeholder=selected?"记下此刻的想法，只填正文即可…":writingPrompts[button.dataset.prompt][1];
    quick.focus();
  };
  quick.oninput=()=>{
    recordText=quick.value;
    const starters=$(".starters");if(starters)starters.hidden=!!quick.value;
    markChange();
  };
  tags.oninput=()=>{tagText=tags.value;markChange()};
  name.oninput=()=>{writing.title=name.value;markChange()};
  const editor=writing;
  folder.onchange=()=>{
    if(!folder.isConnected||editor!==writing)return;
    if(folder.value==="__new_folder_action__"){
      folder.value=writing.folder;
      form("新建文件夹",field("文件夹名称","name","",80,"text","required"),"移动到这里",async a=>{
        const f=a.name.trim();
        if(!f||["-","__new_folder_action__"].includes(f))throw Error("请换一个文件夹名称");
        if(editor!==writing)throw Error("文件已切换，请重新选择。");
        if(directoryKey(db,f))throw Error("同名文件夹已存在，请从列表选择。");
        selectFolder(writing,f,undefined,true);markChange();redrawEditor();
      });
    }else{
      const key=folder.selectedOptions[0]?.dataset.key||undefined;
      const name=folderName(db,key);
      if(folder.value&&!name){
        folder.innerHTML=editorFolders();
        writing.status="原文件夹已移除，仍在「"+(writing.folder||"未分类")+"」。请重选。";
        draftState();return;
      }
      selectFolder(writing,name,key);
      writing.folderMoved=name!==folder.value;
      if(writing.folderMoved)folder.innerHTML=editorFolders();
      markChange();
    }
  };
  attach("quick",capturePhoto||(writing.image?{url:img(db,writing.image,true)}:null),x=>{
    capturePhoto=x;writing.image="";markChange()
  },s=>{if(s)$("#saveHint").textContent=s});
  quick.onkeydown=tags.onkeydown=name.onkeydown=source.onkeydown=e=>{
    if(composingNote||e.isComposing||e.keyCode===229||e.repeat)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!e.isComposing){e.preventDefault();manualDraft();return}
    if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!e.isComposing){
      e.preventDefault();saveCapture();
    }
  };
  if(db?.local){
    const side=$(".recordgrid section");
    side.insertAdjacentHTML("beforeend",'<div class="protectNote"><strong>本机私密空间</strong><p>'+warnDevice+'</p>'+btn("bind","设置本机口令 ↗")+'</div>');
  }
  bindShelf();draftState();brainRecord();
}
function failureText(e){
  return e instanceof TypeError?"暂时无法连接本机服务，请恢复后重试。":e.message;
}
function redrawEditor(){
  const field=document.activeElement, id=field?.id,caret=field?.selectionStart,end=field?.selectionEnd;
  if(!db){firstRecord();return}
  draw();
  if(["quick","fileTitle","tags","docSource"].includes(id)){
    const el=$("#"+id);el?.focus({preventScroll:true});el?.setSelectionRange(caret,end);
  }
}
function markSaved(e,kind,note){
  e.error=false;e.attempt=null;e.uncertain=null;
  if(kind==="record"){
    recentSave=note;e.note=note;e.draftRev=null;e.status="✓ 已保存为私密记录";
    searchText=historyDay="";fileSection="all";fileQuery="";folderFilter="";folderFilterKey=undefined;
  }else e.status="✓ 草稿已保存 · "+new Date().toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"});
  if(e.linksChanged)e.status+=" · 已移除失效关联，请按需重新选择";
  if(e.folderWarning)e.status=(kind==="record"?"已保存。":"草稿已存。")+e.folderWarning+"当前在「"+(e.folder||"未分类")+"」。"+(e.linksChanged?"失效关联已移除。":"");
  else if(e.folderMoved)e.status+=" · 目录已更新为"+(e.folder||"未分类");
}
function refreshSelection(e,fresh,fork=false){
  const valid=id=>fresh.targets?.[id]&&fresh.targets[id]===e.proof?.[id];
  const kept=chosen.filter(valid);
  if(kept.length!==chosen.length){
    // An established hand link is still meaningful after an ordinary edit.
    // A deleted/replaced endpoint has no such edge in the saved graph.
    const key=e.note&&"n"+e.note;
    const retained=chosen.filter(id=>!valid(id)&&e.generations[id]===fresh.linkGenerations[id]&&e.originalLinks.includes(id)&&fresh.graph.edges.some(x=>x.editable&&[x.source,x.target].includes(key)&&[x.source,x.target].includes(id)));
    for(const id of retained)e.proof[id]=fresh.targets[id];
    e.linksChanged||=kept.length+retained.length<chosen.length;
    chosen=[...kept,...retained];
    if(e.linksChanged&&e.status&&!e.status.includes("失效关联"))e.status+=" · 已移除失效关联";
  }
  reconcileFolders(e,fresh,fork);
}
function syncDocument(e,state){
  e.original=state.targets?.["n"+e.note];
  e.originalLinks=documentLinks(e.note?{id:e.note}:null);
  // Proofs belong to what the author saw in the picker. Never re-issue
  // them from a newer readback, including while edits are queued.
  reconcileFolders(e,state);
}
async function persist(kind){
  clearTimeout(draftTimer);
  if(sandbox||!writing)return true;
  if(access.locked)return false;
  const ticket=access.epoch;
  const e=writing;
  if(pendingWrite){
    const ok=await pendingWrite;
    if(!ok||e!==writing)return false;
    return persist(kind);
  }
  if(kind==="draft"&&e.seq===e.saved)return true;
  if(kind==="record"&&e.note&&e.seq===e.saved&&!e.draftRev){e.status="✓ 已保存";draftState();return true}
  if(kind!=="discard"&&!recordText.trim()&&!e.source.trim()&&!(kind==="draft"&&(e.title.trim()||capturePhoto||e.image))){
    if(kind==="draft"&&!e.draftRev&&!e.note){e.status="写下内容后自动存稿";draftState();return true}
    e.status="请先写下内容。";draftState();return false
  }
  const original=db?.notes.m.find(m=>m.id===e.note);
  if(kind==="record"&&e.note&&(original?.text!==recordText.trim()||original?.source!==e.source.trim()||original?.title!==(e.title.trim()||undefined)||capturePhoto||!!original?.image!==!!e.image)&&
    db.cited?.includes(e.note)&&!confirm("已有回答或修订稿引用这条记录。修改后旧引用会标为已改变，核对前不再作为依据。继续吗？"))return false;
  const seq=e.seq,first=!db,photo=capturePhoto,intent=e.folderIntent;
  if(intent?.mode==="create")intent.rev??=db?.rev??0;
  const folderAction=intent?.mode==="create"
    ?{mode:"create",document:intent.document,rev:intent.rev}
    :{mode:intent?"move":"keep"};
  const attempt=e.attempt?.kind===kind&&e.attempt.seq===seq?e.attempt.requestId:crypto.randomUUID();
  e.attempt={kind,seq,requestId:attempt};
  const body={begin:first,base:e.base,id:db?.id,rev:db?.rev,requestId:attempt,document:e.id,note:e.note,draftRev:e.draftRev,
    noAnalysis:e.noAnalysis,copy:e.copy,title:e.title,text:recordText,source:e.source,tags:splitTags(tagText),folder:e.folder,folderKey:e.folderKey,folderAction,createFolder:folderAction.mode==="create",links:[...chosen],targets:Object.fromEntries(chosen.map(id=>[id,e.proof[id]])),keepImage:e.image,removeImage:!photo&&!e.image};
  captureBusy=true;e.status="保存中…";e.error=false;draftState();
  const formButtons=all(kind==="draft"?'[data-action=saveDraft]':'.writeActions button');
  formButtons.forEach(x=>x.disabled=true);
  pendingWrite=(async()=>{
    try{
      body.image=await readPhoto(photo);
      if(e!==writing||access.locked||ticket!==access.epoch)throw Error("会话已变更，请验证后重试。");
      const result=await api(kind,body);
      const current=await api("mine");
      if(e!==writing||access.locked||ticket!==access.epoch)throw Error("会话已变更，请验证后重试。");
      if(current.id!==result.id){access.shield();throw Error("当前空间已切换，未写入其他账号。")}
      const target=kind==="draft"?current.drafts?.find(n=>n.id===e.id):current.notes.m.find(n=>n.id===result.note);
      const expectedVersion=kind==="draft"?target?.requestId:current.bases?.[result.note];
      // Only consume the intent in THIS request. Changes made while the
      // request was in flight must still be checked against the new snapshot.
      if(intent&&intent===e.folderIntent&&result.requestId===attempt)e.folderIntent=null;
      refreshSelection(e,current);
      if(kind==="draft"&&result.requestId===attempt&&target?.lineage===attempt&&target.note===e.note){
        // Our draft was migrated by the server after the write, e.g. a
        // folder disappeared. Retry only through that exact draft lineage.
        e.lineage=attempt;
      }
      if(result.requestId!==attempt||current.rev<result.rev||
        (kind!=="discard"&&(!target||target.requestId!==attempt||expectedVersion!==result.version||
          result.folderKey!==directoryKey(current,target.folder)||
          kind==="draft"&&target.base!==e.base))){
        throw Object.assign(Error("保存后原稿又有变化，未将其他窗口内容当作本次结果。"),{status:409});
      }
      if(kind==="record")e.base=result.version;
      access.bind(current);
      db=current;me=current.id;localMode=!!current.local;
      if(first)history.replaceState(null,"","/studio#records");
      if(kind==="discard")return true;
      if(kind==="draft")e.draftRev=e.lineage=target.requestId;
      if(capturePhoto===photo){
        if(photo?.file)URL.revokeObjectURL(photo.url);
        capturePhoto=null;
        if(e.image===body.keepImage)e.image=target.image||"";
      }
      e.saved=seq;
      markSaved(e,kind,result.note);syncDocument(e,db);
      if(e.seq!==seq&&!composingNote){e.status=e.linksChanged?"已移除失效关联，其他修改待保存":"有未保存的修改";clearTimeout(draftTimer);draftTimer=setTimeout(()=>persist("draft"),600)}
      if(first||kind==="record"){setTheme(db.theme);redrawEditor()}
      else if(page==="records"&&$("#mainShelf")){
        syncFolderControl(e);
        // Preserve a search in progress while an unrelated autosave completes.
        const shelf=$("#mainShelf");
        const field=shelf.querySelector(".fileQuery");
        const caret=document.activeElement===field?[field.selectionStart,field.selectionEnd]:null;
        shelf.outerHTML=fileShelf(false);bindShelf();
        if(caret){
          const next=$("#mainShelf .fileQuery");
          next.focus({preventScroll:true});next.setSelectionRange(...caret);
        }
      }
      return true;
    }catch(err){
      if(writing!==e)return false;
      if(kind!=="discard"&&(!err.status||err.status>=500||err.status===401))e.uncertain={kind,requestId:attempt,intent};
      e.error=true;e.retryStatus=err.status;
      const label=(e.title.trim()||recordText.trim().split("\n")[0]||"未命名").slice(0,30);
      const state=e.draftRev&&e.saved===e.seq&&err.status!==409?"上次草稿已存，正式保存尚未确认。":"未能确认保存，本次输入仅留此页，请勿刷新。";
      e.status="《"+label+"》"+(e.uncertain?"尚未确认保存结果，输入已保留。可先查我的文件，再重试或另存。":state+failureText(err));
      if(err.status===401&&db)access.shield();
      return false;
    }finally{
      captureBusy=false;pendingWrite=null;formButtons.forEach(x=>x.disabled=false);draftState();
    }
  })();
  return pendingWrite;
}
async function retryCapture(){
  const e=writing, kind=e.attempt?.kind||"draft";
  if(e.retryStatus===409){
    try{
      const fresh=await api("mine");
      if(e!==writing||access.locked)return;
      if(db?fresh.id!==db.id:!fresh.local)throw Error("请先核对原空间。");
      const stored=fresh.drafts?.find(x=>x.id===e.id);
      const receipt=fresh.commits?.[e.id];
      const ack=e.uncertain?.requestId;
      if(ack&&e.uncertain.kind==="record"&&receipt?.requestId===ack&&
          fresh.notes.m.some(n=>n.id===receipt.note&&n.requestId===ack)&&fresh.bases[receipt.note]===receipt.version){
        e.note=receipt.note;e.base=receipt.version;e.draftRev=e.lineage=null;
      }else if(ack&&stored?.requestId===ack&&stored.note===e.note&&stored.base===e.base){
        e.draftRev=e.lineage=stored.requestId;
      }else{
        const matching=(!stored&&!e.draftRev)||(stored&&stored.note===e.note&&
          (stored.requestId===e.draftRev||stored.lineage&&stored.lineage===e.lineage));
        let safe=!e.note||fresh.bases[e.note]===e.base;
        if(e.note&&!safe&&fresh.targets["n"+e.note]===e.original){
          const key="n"+e.note;
          const current=fresh.graph.edges.filter(x=>x.editable&&[x.source,x.target].includes(key)).map(x=>x.source===key?x.target:x.source);
          const retained=e.originalLinks.filter(x=>fresh.targets[x]===e.proof[x]);
          safe=JSON.stringify(current.sort())===JSON.stringify(retained.sort());
        }
        if(!matching||!safe||(!e.note&&receipt)||(e.note&&stored&&stored.base!==fresh.bases[e.note])){
          refreshSelection(e,fresh);
          e.status="《"+(e.title||"未命名").slice(0,30)+"》另一窗口已修改原稿。本次输入仅在此页，请勿刷新，可另存新文件。"+(e.linksChanged?"已移除失效关联。":"");db=fresh;redrawEditor();return;
        }
        if(stored)e.draftRev=stored.requestId;
        if(e.note)e.base=fresh.bases[e.note];
      }
      if(ack&&e.folderIntent&&e.uncertain.intent===e.folderIntent&&
          (stored?.requestId===ack||stored?.lineage===ack||receipt?.requestId===ack))e.folderIntent=null;
      refreshSelection(e,fresh);
      if(!db){me=fresh.id;localMode=true;access.bind(fresh);history.replaceState(null,"","/studio#records")}
      db=fresh;e.attempt=null;e.uncertain=null;
      redrawEditor();
    }catch(err){e.status=failureText(err);draftState();return}
  }
  return persist(kind);
}
async function saveCapture(){
  const editor=writing;
  if($("#quick")&&editor?.attempt?.kind!=="discard"){
    await persist("record");
    if(!access.locked&&editor===writing&&editor.error)$("#saveHint")?.focus();
  }
}
function changeFile(action,id){
  const task=switchChain.then(()=>switchDocument(action,id));
  switchChain=task.catch(()=>false);
  return task;
}
async function switchDocument(action,id){
  if(sandbox)return;
  switching=true;
  try{
    do {
      if(!await persist("draft"))return;
    }while(writing && writing.seq!==writing.saved && (recordText.trim()||writing.source.trim()||writing.title.trim()||writing.image||capturePhoto));
    const doc=action==="loadDraft"?db?.drafts?.find(d=>d.id===id):action==="loadFile"?db?.notes.m.find(m=>m.id===id):null;
    let follow;
    if(action==="followNote"){
      const [key,proof]=JSON.parse(id);
      if(!proof||db?.targets?.[key]!==proof||!key.startsWith("n")||!db.notes.m.some(n=>"n"+n.id===key))
        throw Error("原记录已变化，请重新打开后再引用。");
      // A new manual edge changes the source's edit base. Keep its existing
      // revision draft editable until the author has decided what to save.
      if(db.drafts?.some(d=>d.note===key.slice(1)))throw Error("这条记录还有修改草稿，请先保存修改，再引用原记录。");
      follow=key;
    }else if(action!=="newFile"&&!doc)throw Error("找不到这份记录。");
    const related=action==="loadFile"?db.drafts?.find(d=>d.note===id):null;
    loadDocument(related||doc,!!related||action==="loadDraft");
    if(follow){
      chosen=[follow];
      writing.noAnalysis=!!db.analysisExcluded?.includes(follow.slice(1));
      writing.status="已引用原记录，保存后将在图谱中相连。"+(writing.noAnalysis?"新记录也不交给模型。":"");
    }
    if(!doc&&folderFilterKey&&folderName(db,folderFilterKey)){
      selectFolder(writing,folderName(db,folderFilterKey),folderFilterKey);
    }
    box.close();
    const editor=writing;
    const focusEditor=()=>{
      if(!access.locked&&editor===writing){
        window.scrollTo(0,0);$("#quick")?.focus({preventScroll:true});
      }
    };
    if(db&&location.hash!=="#records")window.addEventListener("hashchange",focusEditor,{once:true});
    if(!db)firstRecord();else route("records");
    focusEditor();
  }finally{switching=false}
}
function editRecord(id){return changeFile("loadFile",id.slice(1))}
async function discardFile(){
  if(switching||!writing||!confirm("丢弃这份草稿？上次正式保存的记录会保留。"))return;
  clearTimeout(draftTimer);
  if(pendingWrite&&!await pendingWrite)return;
  if(writing.draftRev&&!(await persist("discard")))return;
  const n=db?.notes.m.find(m=>m.id===writing.note);
  loadDocument(n);redrawEditor();
}
async function rescueFile(){
  if(!writing||captureBusy||!confirm("将本页输入另存为新文件？原记录及草稿保留。不会重建目录或复制失效关联。"))return;
  const editor=writing,latest=await api("mine");
  if(editor!==writing||access.locked)return;
  if(db?latest.id!==db.id:!latest.local)throw Error("无法确认原空间。请先保留当前输入。");
  if(!db){me=latest.id;localMode=true;access.bind(latest);history.replaceState(null,"","/studio#records")}
  refreshSelection(writing,latest,true);db=latest;
  writing={...writing,copy:true,id:crypto.randomUUID(),base:"",draftRev:null,lineage:null,uncertain:null,note:null,seq:1,saved:0,error:false,attempt:null};syncDocument(writing,db);
  redrawEditor();await persist("draft");
}
async function exportRecord(){
  const ticket=access.epoch;access.requireActive(ticket);
  const e=writing,title=e.title||heading({text:recordText});
  let body="# "+title+"\n\n"+recordText+"\n";
  if(tagText.trim())body+="\n"+splitTags(tagText).map(t=>"#"+t).join(" ")+"\n";
  if(e.source)body+="\n来源　"+e.source+"\n";
  let file=capturePhoto?.file;
  if(!file&&e.image){
    const response=await fetch(img(db,e.image,true));
    if(!response.ok)throw Error("配图未能读取，请检查登录与服务状态后再导出。");
    file=await response.blob();
  }
  if(file)body+="\n![记录配图](data:"+file.type+";base64,"+await readPhoto({file})+")\n";
  access.requireActive(ticket);
  if(writing!==e)throw Error("已切换文件，未导出。");
  const a=document.createElement("a");a.download=title.replace(/[\\/:*?"<>|]/g,"-").slice(0,70)+".md";
  a.href=URL.createObjectURL(new Blob([body],{type:"text/markdown;charset=utf-8"}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function bindPersonal(){
  if(!db?.local||sandbox)return;
  form("设置本机口令",'<p>保留当前空间的记录、图片和草稿。设置后即可在这台电脑的其他浏览器登录，作品仍需手动展出。</p>'+
    field("新登录名","login","",40,"text","required")+
    field("密码 · 至少 8 位","password","",128,"password",'required minlength="8"'),
    "保存并继续",async a=>{await send("bind",a);localMode=false;await studio();notice("已设置本机口令，原记录已保留");});
}
function uncommitted(){
  return !!writing && !sandbox && (captureBusy || (writing.saved!==writing.seq && (writing.draftRev||writing.note||recordText.trim()||writing.title.trim()||writing.source.trim()||capturePhoto)));
}
document.addEventListener("click",async event=>{
  const a=event.target.closest("a[href]");
  if(!a || a.target || a.origin!==location.origin || event.defaultPrevented || event.ctrlKey || event.metaKey || !uncommitted())return;
  event.preventDefault();
  if(await persist("draft") && !uncommitted())location.href=a.href;
});
window.addEventListener("beforeunload",e=>{if(uncommitted()){e.preventDefault();e.returnValue=true}});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&uncommitted()&&!captureBusy&&!writing.error)persist("draft")});
