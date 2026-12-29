// Quick capture is available before login and in the author's own studio.
// Public exhibitions and the example space never mount a writable editor.
let composingNote=false, captureBusy=false, capturePhoto=null, recentSave="";
const photoIcon=zIcon("image"), privateIcon=zIcon("lock-keyhole",15);
let focusWriting=false;
function paperCover(){
  return '<img class="paperCover" src="/paper.webp" width="1080" height="503" alt="">';
}
function dateLine(now){
  return '<time class="journalDate" datetime="'+calendarDay(now)+'">'+zIcon("calendar-days",16)+
    now.toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric"})+'　星期'+"日一二三四五六"[now.getDay()]+'</time>';
}
function focusLabel(){
  return focusWriting?zIcon("minimize-2",16)+'退出专注':zIcon("maximize-2",16)+'专注';
}
function toggleWriting(){
  const button=$("#focusWriting");
  if(!button||composingNote||box.open||access.locked)return;
  focusWriting=!focusWriting;
  button.setAttribute("aria-pressed",String(focusWriting));
  button.innerHTML=focusLabel();
  if(typeof FolioLibrary!=="undefined")FolioLibrary.focus();
  $("#quick").focus({preventScroll:true});
  button.scrollIntoView({block:"nearest"});
}
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&focusWriting&&!event.isComposing&&!event.defaultPrevented)toggleWriting();
});
function characterCount(text){
  return Array.from(text.replace(/\s/g,"")).length+" 字";
}
function recordPicture(n){
  return n?.image?'<img class="privateNoteImage" src="'+h(img(db,n.image,true))+'" loading="lazy" alt="记录配图">':"";
}
function photoField(id){
  return '<input id="'+id+'File" type="file" accept="image/jpeg,image/png,image/webp" hidden>'+
    '<button type="button" id="'+id+'Pick" class="photoPick" title="添加图片" aria-label="添加图片">'+photoIcon+(id==="quick"?"":"图片")+'</button>';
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
// Keep only document identities and caret positions in memory. The library
// remains the source of truth for each draft, including edits to saved notes.
let tabOwner;
const documentTabs=new Map();
const documentKey=e=>e.note?"n:"+e.note:"d:"+e.id;
function tabInfo(doc,current,draft){
  const title=(current?writing.title.trim()||recordText.trim().split("\n",1)[0].slice(0,34)||writing.source.trim():heading(doc)).slice(0,120)||"新记录";
  const folder=doc.folder||"未分类";
  const state=current&&writing.seq!==writing.saved?"待保存":draft?"草稿":"";
  return {title,folder,state,label:folder+" / "+title+(state?" · "+state:"")};
}
function documentBar(){
  const drafts=db.drafts||[],current=documentKey(writing);
  if(tabOwner!==db.id){
    tabOwner=db.id;documentTabs.clear();
    for(const draft of drafts.slice(0,4))documentTabs.set(documentKey(draft),null);
  }
  if(!documentTabs.has(current))documentTabs.set(current,null);
  const open=new Map();
  for(const n of db.notes.m)if(documentTabs.has("n:"+n.id))open.set("n:"+n.id,n);
  for(const d of drafts)open.set(documentKey(d),d);
  open.set(current,writing);
  let html="";
  for(const key of documentTabs.keys()){
    const doc=open.get(key);
    if(!doc){documentTabs.delete(key);continue}
    const active=key===current;
    const info=tabInfo(doc,active,active?writing.draftRev:drafts.includes(doc));
    html+='<div class="docTab'+(active?' active':'')+'"><button type="button" class="tabName" data-action="switchTab" data-id="'+h(key)+'" aria-pressed="'+active+'" title="'+h(info.label)+'">'+
      '<small>'+h(info.folder)+'</small><strong>'+h(info.title)+'</strong><i aria-label="'+info.state+'"'+(info.state?'':' hidden')+'></i></button>'+
      '<button type="button" class="tabClose" data-action="closeTab" data-id="'+h(key)+'" aria-label="关闭标签 '+h(info.label)+'" title="关闭标签，保留文件">×</button></div>';
  }
  return '<div class="documentBar">'+
    '<nav id="openDocuments" aria-label="已打开的文件">'+html+'</nav>'+
    '<button type="button" class="newFile" data-action="newFile" title="新建记录" aria-label="新建记录">'+zIcon("plus",19)+'</button></div>';
}
function syncTab(){
  const active=$("#openDocuments .active");
  if(!active||!writing)return;
  const {title,folder,label,state}=tabInfo(writing,true,writing.draftRev);
  const name=active.querySelector(".tabName"),dot=name.querySelector("i");
  if(name.title===label)return;
  name.title=label;
  name.querySelector("small").textContent=folder;
  name.querySelector("strong").textContent=title;
  active.querySelector(".tabClose").setAttribute("aria-label","关闭标签 "+label);
  dot.hidden=!state;dot.setAttribute("aria-label",state);
}
function revealTab(){
  const tabs=$("#openDocuments"),item=tabs?.querySelector(".active");
  if(!item)return;
  if(item.offsetLeft<tabs.scrollLeft)tabs.scrollLeft=item.offsetLeft;
  else if(item.offsetLeft+item.offsetWidth>tabs.scrollLeft+tabs.clientWidth)
    tabs.scrollLeft=item.offsetLeft+item.offsetWidth-tabs.clientWidth;
}
function rememberPosition(key){
  const quick=$("#quick");
  if(quick&&documentTabs.has(key))documentTabs.set(key,{start:quick.selectionStart,end:quick.selectionEnd,top:quick.scrollTop,paper:$("#screen .paper")?.scrollTop});
}
function promoteTab(editor,note){
  const old=documentKey(editor),key="n:"+note;
  if(old===key||!documentTabs.has(old))return;
  const tabs=[...documentTabs];
  documentTabs.clear();
  for(const [id,pos] of tabs)documentTabs.set(id===old?key:id,pos);
}
function draftState(){
  syncTab();
  const e=writing;if(!e)return;
  const hint=$("#saveHint");
  if(hint){
    hint.classList.toggle("failed",!!e.error);
    hint.textContent=e.status;
    if(e.error)hint.insertAdjacentHTML("beforeend",btn("retry","重试")+(e.retryStatus===409||e.uncertain?btn("rescue","另存新文件"):""));
  }
  if(typeof FolioLibrary!=="undefined")FolioLibrary.state();
  for(const x of all('[data-action=discardFile]'))x.hidden=!e.draftRev&&e.seq===e.saved;
  const exportBtn=$('[data-action=markdown]');if(exportBtn)exportBtn.hidden=!e.note&&!e.draftRev&&!e.seq;
  const more=$("#documentMore");if(more)more.hidden=!e.note&&!e.draftRev&&!e.seq;
  const actions=$("#afterSave");
  if(actions)actions.hidden=!!(e.draftRev||e.seq!==e.saved||captureBusy||e.error);
  const countButton=$(".captureActions [data-action=pick]");
  if(countButton&&e.linksChanged)countButton.innerHTML=zIcon("link")+(chosen.length?" "+chosen.length:"");
  const links=$("#linkPreview");
  // Keep the original buttons mounted while typing and during draft acknowledgements.
  if(links&&(links.selection!==chosen||links.graph!==db?.graph)){
    const sources=chosen.map(nodeFor).filter(Boolean);
    links.innerHTML=sources.length?'<span>已引用</span>'+sources.map(n=>
      btn("original",h(n.title||"查看原文")+zIcon("arrow-up-right",14),"linkedSource",n.id)).join(""):"";
    links.selection=chosen;
    links.graph=db?.graph;
  }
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
  if(!first)return FolioLibrary.editor();
  const starter=first&&!recordText&&!writing.source&&!writing.draftRev;
  const focus='<button type="button" id="focusWriting" aria-pressed="'+focusWriting+'" title="专注写作，按 Esc 退出">'+focusLabel()+'</button>';
  const tagsVisible=!!(tagText||writing.tagsVisible);
  return (first?'<div class="docbar"><span class="firstNote">'+privateIcon+'停笔后自动创建本机空间并存草稿</span>'+focus+'</div>':documentBar())+
    '<div class="capture"><div class="captureHead"><input id="fileTitle" aria-label="记录名称" placeholder="添加标题" maxlength="120" value="'+h(writing.title)+'">'+
    '<label class="folderPick">'+zIcon("folder",16)+'<select id="folderChoice" aria-label="移动到文件夹">'+editorFolders()+'</select></label></div>'+
    '<textarea id="quick" aria-label="记下此刻的想法" placeholder="写下此刻的想法…" maxlength="30000">'+h(recordText)+'</textarea>'+
    (starter?'<div class="starters" role="group" aria-label="写作提示">'+writingPrompts.map(([label],i)=>
      '<button type="button" data-prompt="'+i+'" aria-pressed="false">'+zIcon(["lightbulb","circle-question-mark","sprout"][i],15)+label+'</button>').join("")+'</div>':"")+
    '<div class="attachment" id="quickPreview" hidden></div>'+
    '<div class="tagRow" id="tagRow"'+(tagsVisible?'':' hidden')+'>'+zIcon("hash",16)+'<input id="tags" aria-label="可选标签" placeholder="添加标签，空格或逗号分隔" value="'+h(tagText)+'"></div>'+
    '<input id="docSource" aria-label="来源" maxlength="30000" placeholder="书名、出处或 https://…" value="'+h(writing.source)+'"'+(writing.source?'':' hidden')+'>'+
    '<div id="linkPreview"></div><div class="flex writeTools"><div class="captureActions">'+photoField('quick')+
    '<button type="button" id="toggleTags" aria-controls="tagRow" aria-label="标签" title="标签" aria-expanded="'+tagsVisible+'">'+zIcon("hash")+'</button>'+
    '<button type="button" id="toggleSource" aria-controls="docSource" aria-label="来源" title="来源" aria-expanded="'+!!writing.source+'">'+zIcon("book-open")+'</button>'+
    (!first?'<button type="button" data-action="pick" aria-label="手动引用" title="手动引用">'+zIcon("link")+(chosen.length?" "+chosen.length:"")+'</button>':"")+
    (first?'':focus)+'</div><div class="writeActions"><span id="charCount">'+characterCount(recordText)+'</span>'+
    '<button type="button" class="black" data-action="record" title="Ctrl + Enter">'+(writing.note?'保存修改':'保存记录')+'</button></div></div></div>'+
    '<div class="saveStrip"><span id="saveHint" tabindex="-1" role="status" aria-live="polite"></span>'+
    '<details id="documentMore"><summary title="草稿与导出">更多 '+zIcon("chevron-down",14)+'</summary><div>'+
    btn("saveDraft","存草稿")+btn("markdown","导出 Markdown")+btn("discardFile",writing.note?"取消修改":"丢弃草稿")+'</div></details></div>'+
    (writing.note?'<div id="afterSave" hidden>'+followButton("n"+writing.note)+
      btn("locate",zIcon("network",16)+"在图谱中查看","","n"+writing.note)+'</div>':"")+brainStrip(first);
}
function showFiles(list){
  const drafts=db?.drafts||[],notes=db?.notes.m||[],keyword=fileQuery.trim().toLowerCase();
  const editing=new Set(drafts.map(d=>d.note));
  const rows=[...drafts.map(n=>[n,true]),...notes.filter(n=>fileSection!=="all"||!editing.has(n.id)).map(n=>[n,false])].filter(([n,d])=>
    (fileSection==="all"||(fileSection==="draft")===d)&&(!folderFilter||(folderFilter==="-"?!n.folder:n.folder===folderFilter))&&
    matchesNote(n,keyword));
  rows.sort(([a],[b])=>newestFirst(a,b));
  showBatch(list,rows,([n,d])=>
    btn(d?"loadDraft":"loadFile",'<strong>'+h(heading(n).slice(0,120))+'</strong>'+(n.title&&n.text?'<span class="fileExcerpt">'+h(n.text.trim().slice(0,45))+'</span>':'')+'<small>'+(d?(n.copy?'草稿 · 副本':'草稿'):'已保存')+'　'+h(n.folder||"未分类")+' · '+h(n.updated||n.timestamp?new Date(n.updated||n.timestamp).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}):"时间未知")+'</small>',
      "docRow"+((d?n.id===writing.id:n.id===writing.note&&!writing.draftRev)?" current":""),n.id),
    '<p class="nothing">'+(keyword||folderFilter||fileSection!=="all"?"这里暂无匹配的文件。":"还没有文件。输入后自动存为本机草稿。")+'</p>',25);
}
function fileShelf(modal){
  return '<div class="fileShelf" id="'+(modal?'drawerShelf':'mainShelf')+'">'+(modal?'':'<div class="flex"><h2>我的文件</h2><small data-draft-count>草稿 '+(db?.drafts?.length||0)+'</small></div>')+
    (modal?'<nav class="drawerFolders" aria-label="文件夹"></nav>':'')+
    '<details class="shelfFilters"'+(modal||fileQuery||folderFilter?' open':'')+'><summary>'+zIcon("search",15)+'搜索与筛选'+zIcon("chevron-down",14)+'</summary>'+
    '<div class="fileFilters"><input class="fileQuery" type="search" aria-label="搜索文件" placeholder="搜索文件或正文" value="'+h(fileQuery)+'">'+
    '<select class="folderFilter" aria-label="按文件夹筛选"><option value="">全部文件夹</option><option value="-"'+(folderFilter==='-'?' selected':'')+'>未分类</option>'+
    folderOptions(true)+
    '</select></div></details><div class="fileTabs">'+[["all","全部"],["draft","草稿"],["done","已保存"]].map(([id,label])=>btn("fileSection",label,fileSection===id?"selected":"",id)).join("")+
    (db?'<a href="/materials#manage-folders" class="foldersGo">管理文件夹 ↗</a>':"")+'</div><div class="fileList"'+(modal?'':' id="fileList"')+'></div></div>';
}
// Both shelves share one set of filters. Keep the controls mounted so a
// background save cannot close the filters or break an active IME search.
function refreshShelves(updateFolders=false){
  if(typeof FolioLibrary!=="undefined")FolioLibrary.refresh();
  for(const host of all(".fileShelf")){
    const query=host.querySelector(".fileQuery"),filter=host.querySelector(".folderFilter");
    if(!updateFolders&&(fileQuery||folderFilter)&&(query.value!==fileQuery||filter.value!==folderFilter)){
      const details=host.querySelector(".shelfFilters");
      if(details)details.open=true;
    }
    if(query.value!==fileQuery)query.value=fileQuery;
    if(updateFolders){
      const count=host.querySelector("[data-draft-count]");
      if(count)count.textContent="草稿 "+(db?.drafts?.length||0);
      for(const option of filter.querySelectorAll("option[data-key]"))option.remove();
      filter.insertAdjacentHTML("beforeend",folderOptions(true));
    }
    if(filter.value!==folderFilter)filter.value=folderFilter;
    const folders=host.querySelector(".drawerFolders");
    if(folders){
      if(updateFolders||!folders.children.length){
        folders.replaceChildren(...Array.from(filter.options,option=>{
          const button=document.createElement("button");
          button.type="button";button.title=option.textContent;
          button.innerHTML=zIcon("folder",16)+"<span>"+h(option.textContent)+"</span>";
          button.onclick=()=>{
            if(!option.isConnected)return;
            filter.value=option.value;filter.dispatchEvent(new Event("change"));
          };
          return button;
        }));
      }
      Array.from(folders.children).forEach((item,i)=>item.setAttribute("aria-pressed",String(i===filter.selectedIndex)));
    }
    for(const tab of host.querySelectorAll('[data-action="fileSection"]')){
      const selected=tab.dataset.id===fileSection;
      tab.classList.toggle("selected",selected);
      tab.setAttribute("aria-pressed",String(selected));
    }
    const list=host.querySelector(".fileList"),top=updateFolders?list.scrollTop:0;
    showFiles(list);list.scrollTop=top;
  }
}
function bindShelf(){
  for(const host of all(".fileShelf")){
    host.querySelector(".fileQuery").oninput=e=>{fileQuery=e.target.value;refreshShelves()};
    host.querySelector(".folderFilter").onchange=e=>{
      const field=e.target;
      folderFilterKey=field.selectedOptions[0]?.dataset.key||undefined;
      folderFilter=folderFilterKey?folderName(db,folderFilterKey):field.value;
      if(!folderFilter&&folderFilterKey){
        folderFilterKey=undefined;refreshShelves(true);
        host.querySelector(".fileList").textContent="原文件夹已移除，请重新筛选。";return;
      }
      refreshShelves();
    };
  }
  refreshShelves();
}
function firstRecord(){
  root.className="writeStart";
  root.innerHTML='<header>'+mark+'<nav aria-label="空间">'+btn("register","新建本机空间","createSpace")+
    btn("login",zIcon("key-round",16)+"打开已有空间","existingLogin")+'</nav></header>'+
    '<div class="startGrid"><section><div class="writeTitle"><h1>开始记录</h1>'+dateLine(new Date())+'</div>'+
    captureMarkup(true)+'<p class="deviceHint">'+zIcon("shield-check",17)+'<span>记录保存在这台电脑上。设置本机口令后，登录状态丢失时也能重新打开空间。</span></p></section>'+
    '<aside class="startAside"><a href="/explore#graph" class="exploreLink" aria-label="查看只读示例图谱">'+paperCover()+
    '<div><small>'+zIcon("network",15)+'知识图谱 · 只读示例</small><strong>看看记录如何串成项目'+zIcon("arrow-up-right",19)+'</strong>'+
    '<span>从一份选型笔记出发，沿着引用找到「拾页」背后的技术决策。</span></div></a>'+
    '<a class="exhibitionLink" href="/showcase"><img src="/0.jpg" alt=""><span>浏览示例作品展</span>'+zIcon("arrow-up-right",17)+'</a>'+
    '<button type="button" data-action="directory">'+zIcon("gallery-horizontal-end",16)+'本机展厅索引</button></aside></div>';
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
  const focus=$("#focusWriting"),counter=$("#charCount");
  if(focus)focus.onclick=toggleWriting;
  const toggleTags=$("#toggleTags"),row=$("#tagRow"),more=$("#documentMore");
  if(toggleTags)toggleTags.onclick=()=>{
    row.hidden=!row.hidden;writing.tagsVisible=!row.hidden;
    toggleTags.setAttribute("aria-expanded",String(!row.hidden));
    if(!row.hidden)tags.focus();
  };
  if(more){
    more.onclick=e=>{if(e.target.closest("button"))more.open=false};
    more.onkeydown=e=>{if(e.key==="Escape"&&more.open){more.open=false;more.querySelector("summary").focus();e.preventDefault()}};
    more.onfocusout=e=>{if(e.relatedTarget&&!more.contains(e.relatedTarget))more.open=false};
  }
  const source=$("#docSource"),toggle=$("#toggleSource"),editor=writing;
  for(const input of [quick,name,tags,source]){
    input.oncompositionstart=()=>{composingNote=true;clearTimeout(draftTimer)};
    input.oncompositionend=()=>{
      if(editor!==writing)return;
      composingNote=false;clearTimeout(draftTimer);draftTimer=setTimeout(()=>persist("draft"),800);
      // The browser may deliver the final input after compositionend.
      if(editor.redrawPending)setTimeout(()=>{
        if(editor===writing&&editor.redrawPending&&input.isConnected&&!access.locked)redrawEditor();
      },0);
    };
  }
  toggle.onclick=()=>{source.hidden=!source.hidden;toggle.setAttribute("aria-expanded",String(!source.hidden));if(!source.hidden)source.focus()};
  source.oninput=()=>{writing.source=source.value;markChange()};
  // Prompts are hints only. Selecting one must not create a space or a draft.
  for(const button of all(".starters button"))button.onclick=()=>{
    if(writing!==editor||quick.value)return;
    const selected=button.getAttribute("aria-pressed")==="true";
    for(const item of all(".starters button"))item.setAttribute("aria-pressed",String(!selected&&item===button));
    quick.placeholder=selected?"写下此刻的想法…":writingPrompts[button.dataset.prompt][1];
    quick.focus();
  };
  quick.oninput=()=>{
    recordText=quick.value;
    if(counter)counter.textContent=characterCount(recordText);
    const starters=$(".starters");if(starters)starters.hidden=!!quick.value;
    markChange();
  };
  tags.oninput=()=>{tagText=tags.value;markChange()};
  name.oninput=()=>{writing.title=name.value;markChange()};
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
  bindShelf();draftState();revealTab();brainRecord();
}
function failureText(e){
  return e instanceof TypeError?"暂时无法连接本机服务，请恢复后重试。":e.message;
}
function redrawEditor(){
  // Replacing a composing input cancels the IME session, even when the
  // request that just completed was for a previous sentence.
  if(composingNote&&writing){writing.redrawPending=true;return}
  if(writing)writing.redrawPending=false;
  const field=document.activeElement, id=field?.id,caret=field?.selectionStart,end=field?.selectionEnd,direction=field?.selectionDirection;
  const quick=$("#quick"),top=quick?.value===recordText?quick.scrollTop:null;
  const scroll=$("#screen .paper")?.scrollTop;
  const filtersOpen=$("#mainShelf .shelfFilters")?.open;
  if(!db){firstRecord();return}
  draw();
  const filters=$("#mainShelf .shelfFilters");
  if(filters&&filtersOpen!==undefined)filters.open=filtersOpen;
  if(["quick","fileTitle","tags","docSource"].includes(id)){
    const el=$("#"+id);
    if(el&&id==="docSource"&&el.hidden){
      el.hidden=false;$("#toggleSource").setAttribute("aria-expanded","true");
    }
    el?.focus({preventScroll:true});el?.setSelectionRange(caret,end,direction);
  }
  const next=$("#quick");if(next&&top!=null)next.scrollTop=top;
  const paper=$("#screen .paper");if(paper&&scroll!=null)paper.scrollTop=scroll;
}
function markSaved(e,kind,note){
  e.error=false;e.attempt=null;e.uncertain=null;
  if(kind==="record"){
    promoteTab(e,note);recentSave=note;e.note=note;e.draftRev=null;e.status="已保存到本机";
    searchText=historyDay="";fileSection="all";fileQuery="";folderFilter="";folderFilterKey=undefined;
  }else e.status="本机草稿已保存 · "+new Date().toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"});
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
  if(access.locked||composingNote)return false;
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
  const identity={begin:first,base:e.base,id:db?.id,rev:db?.rev,requestId:attempt,document:e.id,note:e.note,draftRev:e.draftRev};
  // Discard identifies the stored revision, even when the new photo cannot
  // be decoded. Do not upload content the author just chose to throw away.
  const body=kind==="discard"?identity:{...identity,
    noAnalysis:e.noAnalysis,copy:e.copy,title:e.title,text:recordText,source:e.source,tags:splitTags(tagText),folder:e.folder,folderKey:e.folderKey,folderAction,createFolder:folderAction.mode==="create",links:[...chosen],targets:Object.fromEntries(chosen.map(id=>[id,e.proof[id]])),keepImage:e.image,removeImage:!photo&&!e.image};
  captureBusy=true;e.status=kind==="discard"?"正在丢弃草稿…":"保存中…";e.error=false;draftState();
  const formButtons=all(kind==="draft"?'[data-action=saveDraft]':'.writeActions button');
  formButtons.forEach(x=>x.disabled=true);
  pendingWrite=(async()=>{
    try{
      if(kind!=="discard")body.image=await readPhoto(photo);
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
      const keepEdits=kind==="discard"&&(e.seq!==seq||composingNote);
      if(keepEdits&&!e.folderIntent)selectFolder(e,e.folder,e.folderKey);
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
      if(kind==="discard"){
        // Discard retries reach this branch too. Only the revision the
        // author confirmed was discarded. Later edits need a fresh draft.
        if(!keepEdits){resetDiscardedFile(e);return true}
        e.draftRev=e.lineage=e.attempt=e.uncertain=null;
        if(e.saved===e.seq)e.seq++;
        e.status="已丢弃旧草稿，刚才的修改会另存为草稿。";
        clearTimeout(draftTimer);
        if(!composingNote)draftTimer=setTimeout(()=>persist("draft"),600);
        redrawEditor();
        return false;
      }
      if(kind==="draft")e.draftRev=e.lineage=target.requestId;
      if(capturePhoto===photo){
        if(photo?.file)URL.revokeObjectURL(photo.url);
        capturePhoto=null;
        if(e.image===body.keepImage)e.image=target.image||"";
      }
      e.saved=seq;
      markSaved(e,kind,result.note);syncDocument(e,db);
      if(e.seq!==seq){
        e.status=e.linksChanged?"已移除失效关联，其他修改待保存":"有未保存的修改";
        clearTimeout(draftTimer);
        if(!composingNote)draftTimer=setTimeout(()=>persist("draft"),600);
      }
      if(first||kind==="record"){setTheme(db.theme);redrawEditor()}
      else if(page==="records"&&$("#mainShelf")){
        syncFolderControl(e);
        refreshShelves(true);
      }
      return true;
    }catch(err){
      if(writing!==e)return false;
      if(kind!=="discard"&&(!err.status||err.status>=500||err.status===401))e.uncertain={kind,requestId:attempt,intent};
      e.error=true;e.retryStatus=err.status;
      const label=(e.title.trim()||recordText.trim().split("\n")[0]||"未命名").slice(0,30);
      const state=e.draftRev&&e.saved===e.seq&&err.status!==409?"上次草稿已存，正式保存尚未确认。":"未能确认保存，本次输入仅留此页，请勿刷新。";
      const discardHint=err.status===409?"空间有更新，丢弃结果待确认。请重试以核对版本。":"未能确认丢弃结果。当前输入仍在本页，请重试。";
      e.status="《"+label+"》"+(kind==="discard"?discardHint:e.uncertain?"保存结果待确认。本次输入仍在此页，请勿刷新。可先查看「我的文件」，再重试或另存。":state+failureText(err));
      if(err.status===401&&db)access.shield();
      return false;
    }finally{
      captureBusy=false;pendingWrite=null;formButtons.forEach(x=>x.disabled=false);draftState();
    }
  })();
  return pendingWrite;
}
async function retryCapture(){
  const e=writing, kind=e.attempt?.kind||"draft",seq=e.seq;
  if(e.retryStatus===409){
    try{
      const fresh=await api("mine");
      if(e!==writing||access.locked||pendingWrite||db?.rev>fresh.rev)return;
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
  if(kind==="discard"&&e.seq!==seq)return;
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
  if(sandbox||access.locked||composingNote)return;
  const close=action==="closeTab"?id:null;
  if(close||action==="switchTab"){
    if(!writing||!documentTabs.has(id))return;
    const current=documentKey(writing);
    if(close&&id!==current){
      documentTabs.delete(close);
      all("#openDocuments .tabClose").find(b=>b.dataset.id===close)?.parentElement.remove();
      revealTab();return;
    }
    if(!close&&id===current){$("#quick")?.focus({preventScroll:true});return}
    if(close){
      const keys=[...documentTabs.keys()],i=keys.indexOf(id);
      id=keys[i+1]||keys[i-1];
    }
    action=!id?"newFile":id.startsWith("n:")?"loadFile":"loadDraft";
    id=id?.slice(2);
  }
  switching=true;
  try{
    do {
      if(!await persist("draft")||access.locked||composingNote||writing?.error||writing?.uncertain){
        if(writing&&!access.locked&&!composingNote){
          if(box.open&&$("#drawerShelf"))box.close();
          $("#saveHint")?.focus();
        }
        return;
      }
    }while(writing && writing.seq!==writing.saved && (recordText.trim()||writing.source.trim()||writing.title.trim()||writing.image||capturePhoto));
    if(writing&&writing.seq!==writing.saved&&(tagText.trim()||chosen.length)){
      if(box.open)box.close();
      writing.status="请先为标签或引用补充标题或正文，或丢弃草稿后再切换。";draftState();$("#saveHint")?.focus();return;
    }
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
    if(writing){
      if(close)documentTabs.delete(documentKey(writing));
      else rememberPosition(documentKey(writing));
    }
    loadDocument(related||doc,!!related||action==="loadDraft");
    if(follow){
      chosen=[follow];
      writing.noAnalysis=!!db.analysisExcluded?.includes(follow.slice(1));
      writing.status="已引用原记录，保存后将在图谱中相连。"+(writing.noAnalysis?"新记录也不交给模型。":"");
    }
    if(!doc&&action==="newFile"&&id&&folderName(db,id)){
      selectFolder(writing,folderName(db,id),id);
    }else if(!doc&&folderFilterKey&&folderName(db,folderFilterKey)){
      selectFolder(writing,folderName(db,folderFilterKey),folderFilterKey);
    }
    box.close();
    const editor=writing;
    const focusEditor=()=>{
      if(!access.locked&&editor===writing){
        window.scrollTo(0,0);
        const quick=$("#quick"),position=documentTabs.get(documentKey(editor));
        quick?.focus({preventScroll:true});
        if(quick&&position){
          quick.setSelectionRange(position.start,position.end);
          quick.scrollTop=position.top;
          const paper=$("#screen .paper");if(paper)paper.scrollTop=position.paper||0;
        }
      }
    };
    if(db&&location.hash!=="#records")window.addEventListener("hashchange",focusEditor,{once:true});
    if(!db)firstRecord();else route("records");
    focusEditor();
  }finally{switching=false}
}
function editRecord(id){return changeFile("loadFile",id.slice(1))}
function resetDiscardedFile(editor){
  const n=db?.notes.m.find(m=>m.id===editor.note);
  loadDocument(n);redrawEditor();
}
async function discardFile(){
  const editor=writing,seq=editor?.seq;
  if(switching||!editor||composingNote||!confirm("丢弃这份草稿？上次正式保存的记录会保留。"))return;
  clearTimeout(draftTimer);
  if(pendingWrite&&!await pendingWrite)return;
  if(editor!==writing||editor.seq!==seq||composingNote||access.locked)return;
  if(editor.draftRev)return persist("discard");
  resetDiscardedFile(editor);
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
