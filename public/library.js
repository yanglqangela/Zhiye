// The folder tree is a view of committed notes and revision drafts. Opening
// any row still goes through the same serialized, proof-checked draft switch.
const FolioLibrary=(()=>{
 const {icon:I,command:C,side}=FolioStudio
 const tones=['blue','orange','green','purple'],labels=['所有记录','收藏','草稿','已保存']
 let query='',filter=0,managed=false,edit=null,scroll=0,selected='',preview='',observer,busy=false
 const closed=new Set(),pages=new Map()
 const tone=name=>!name?'gray':tones[Math.max(0,fileFolders().indexOf(name))%tones.length]
 const value=v=>' data-value="'+h(v||'')+'"'
 const named=(action,label,id='',css='')=>'<button type="button" class="'+css+'" data-ui="'+action+'"'+value(id)+'>'+label+'</button>'
 const openFolder=(key,caption)=>C('create',caption,'plus',key)
 function readRows(){
  const result=[],draftFor=new Map(),saved=new Map(db.notes.m.map(n=>[n.id,n]))
  for(const draft of db.drafts||[]){
   if(draft.note)draftFor.set(draft.note,true)
   result.push({doc:draft,key:documentKey(draft),draft:true,star:saved.get(draft.note)?.fav})
  }
  for(const note of db.notes.m)if(!draftFor.has(note.id))result.push({doc:note,key:'n:'+note.id,star:note.fav})
  if(!sandbox&&writing){
   const key=documentKey(writing),i=result.findIndex(n=>n.key===key)
   const source=result[i]?.doc||{}
   const doc={...source,...writing,text:recordText,tags:splitTags(tagText),updated:source.updated||source.timestamp||Date.now()}
   const item={key,doc,star:saved.get(writing.note)?.fav,draft:!!writing.draftRev||writing.seq!==writing.saved||!writing.note}
   if(i<0)result.unshift(item);else result[i]=item
  }
  return result.sort((a,b)=>newestFirst(a.doc,b.doc))
 }
 function sidebar(){
  if(!sandbox)ensureDocument()
  else if(!preview)preview=db.notes.m.slice().sort(newestFirst)[0]?.id
  const key=sandbox?'n:'+preview:documentKey(writing)
  if(key!==selected){
   selected=key
   const folder=sandbox?db.notes.m.find(n=>n.id===preview)?.folder:writing.folder
   closed.delete(directoryKey(db,folder)||'')
  }
  return side('记录与文件夹','<div class="quick"><label class="lookup">'+I("search")+
   '<input id="librarySearch" type="search" aria-label="搜索标题或正文" placeholder="搜索记录" aria-keyshortcuts="Control+k" maxlength="120" value="'+h(query)+'"><kbd>Ctrl K</kbd></label>'+
   (sandbox?'':C('createHere','在当前文件夹新建记录','square-pen','','new'))+'</div>'+
   '<div class="sideLabel"><div class="anchor"><button class="filter" data-ui="menu" aria-expanded="false"><span id="folderFilterLabel">'+labels[filter]+'</span>'+I('chevron-down')+'</button>'+
     '<div class="pop" hidden>'+labels.map((t,i)=>sandbox&&i===2?'':named('fileFilter',t+'<i></i>',String(i))).join('')+'</div></div>'+
     '<div class="row">'+(sandbox?'':C('addDirectory','新建文件夹','folder-plus'))+C('foldTree','全部收起','chevrons-down-up')+'</div></div>'+
    '<div id="mainShelf" class="tree"></div><div class="libraryFoot">'+
     (sandbox?named('history',I('history')+'回顾记录','','manage'):named('manage',I('sliders-horizontal')+'管理文件夹','','manage')+
      C('history','回顾记录','history')+'<a href="/materials" title="素材与分类" aria-label="素材与分类" class="iconBtn">'+I("file-stack")+'</a>')+'</div>')
 }
 function editBox(){
  return '<div class="folderEdit"><input aria-label="文件夹名称" id="directoryName" placeholder="文件夹名称" maxlength="80" value="'+h(edit.name)+'">'+
   C("applyFolder","确认","check")+C("cancelFolder","取消","x")+'</div>'
 }
 function name(doc){
  const title=heading(doc).slice(0,115),term=query.trim().toLowerCase()
  if(!term)return h(title)
  let str=title,at=title.toLowerCase().indexOf(term)
  if(at<0&&doc.text){const i=doc.text.toLowerCase().indexOf(term);if(i>=0){at=Math.min(i,7);str=doc.text.slice(i-at,i+65)}}
  if(at<0)return h(title)
  return h(str.slice(0,at))+'<mark>'+h(str.slice(at,at+term.length))+'</mark>'+h(str.slice(at+term.length))
 }
 function row({key,doc,draft,star}){
  return '<button type="button" data-ui="openNote"'+value(key)+' title="'+h(heading(doc).slice(0,140))+'" class="doc"'+(key===selected?' aria-current="page"':'')+'>'+
   I("file-text")+'<span class="cut">'+name(doc)+'</span>'+(star?I('star',15,'fav'):'')+(draft?'<small>'+(doc.copy?'副本':'草稿')+'</small>':'')+'</button>'
 }
 function refresh(reveal=false){
  const host=$('#mainShelf.tree')
  if(!host||!db||access.locked)return
  const term=query.trim().toLowerCase(),grouped=new Map(),names=[...fileFolders(),""]
  for(const item of readRows()){
   const {doc,star,draft}=item
   if((filter===1&&!star)||(filter===2&&!draft)||(filter===3&&draft)||
     !matchesNote(doc,term))continue
   const group=doc.folder||''
   if(!grouped.has(group))grouped.set(group,[])
   grouped.get(group).push(item)
   if(!names.includes(group))names.push(group)
  }
  const filtering=!!(filter||term)
  const visible=names.filter(f=>!filtering||grouped.has(f))
  const current=host.scrollTop
  if(edit&&$('#directoryName'))edit.name=$('#directoryName').value
  let tree=edit&&edit.add?editBox():''
  const primary=directoryKey(db,writing?.folder)||''
  const expanded=visible.some(f=>!closed.has(directoryKey(db,f)||''))
  const fold=$('[data-ui=foldTree]')
  fold.innerHTML=I(expanded?'chevrons-down-up':'chevrons-up-down')
  fold.title=expanded?'全部收起':'全部展开'
  fold.setAttribute('aria-label',fold.title)
  fold.dataset.fold=expanded?'yes':''
  for(const folder of visible){
   const key=directoryKey(db,folder)||'',title=folder||'未分类',files=grouped.get(folder)||[],open=!closed.has(key)
   const pending=!!folder&&!key,editing=!edit?.add&&edit?.key===key
   const limit=pages.get(key)||48,at=reveal?files.findIndex(n=>n.key===selected):-1
   const count=at>=limit?at+1:limit
   if(count>limit)pages.set(key,count)
   const disabled=pending||sandbox
   tree+='<section class="group '+tone(folder)+'">'+(editing&&!edit.remove?editBox():
    '<div class="folderRow"><button class="folder'+(key===primary?' here':'')+'" data-ui="toggleFolder"'+value(key)+' aria-expanded="'+open+'" title="'+h(title)+'">'+
     I('chevron-right',14,'arrow'+(open?' expanded':''))+I(open?'folder-open':'folder',17,'folderIcon')+'<span class="cut">'+h(title)+'</span></button>'+
    (managed&&key?'<div class="row">'+C('renameFolder','重命名 '+title,'pencil',key)+C('removeFolder','移除 '+title,'trash2',key)+'</div>':
     '<div class="folderEnd'+(open?' expanded':'')+(disabled?' static':'')+'"><span>'+files.length+'</span>'+(disabled?'':openFolder(key,'在「'+title+'」新建记录'))+'</div>')+'</div>')+
    (editing&&edit.remove?'<div class="confirm">文件将保留在「未分类」。<div>'+named("cancelFolder","取消")+named("applyFolder","移除文件夹")+'</div></div>':'')+
    (open?'<div class="children">'+files.slice(0,count).map(row).join('')+(files.length>count?named('loadMore','再显示 '+Math.min(48,files.length-count)+' 条',key,'emptyNew'):
     files.length||disabled?'':named('create',I('plus')+'新建第一条记录',key,'emptyNew'))+'</div>':'')+'</section>'
  }
  host.innerHTML=tree||'<div class="noResult">'+I('search')+'没有匹配的记录'+named('fileFilter','清除筛选','0')+'</div>'
  $('#folderFilterLabel').textContent=labels[filter]
  for(const el of all('[data-ui=fileFilter] i'))el.innerHTML=Number(el.parentElement.dataset.value)===filter?I("check"):''
  const manager=$('[data-ui=manage]')
  if(manager){
   manager.classList.toggle('managing',managed)
   manager.innerHTML=managed?I('check')+'完成整理':I('sliders-horizontal')+'管理文件夹'
  }
  host.scrollTop=host.dataset.ready?current:scroll
  host.dataset.ready='1'
  if(reveal)host.querySelector('.doc[aria-current]')?.scrollIntoView({block:'nearest'})
  if(edit&&$('#directoryName')){
   const field=$('#directoryName')
   field.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();field.parentElement.querySelector('[data-ui='+(e.key==='Enter'?'applyFolder':'cancelFolder')+']').click()}}
  }
 }
 function readOnly(){
  const n=db.notes.m.find(n=>n.id===preview)
  if(!n)return '<div class="noResult">还没有记录</div>'
  return '<div class="docBar"><span class="location '+tone(n.folder)+'">'+I('folder-open',17,'folderIcon')+h(n.folder||'未分类')+'</span>'+
   btn('locate',I('network')+'在图谱中查看','location','n'+n.id)+'</div><div class="paper"><article><h1 class="title">'+h(heading(n))+'</h1>'+
   '<div class="meta"><span class="date">'+I('calendar-days')+dateLabel(n.timestamp)+'</span>'+n.tags.map(t=>'<span># '+h(t)+'</span>').join('')+'</div>'+
   (n.image?'<figure>'+recordPicture(n)+'</figure>':'')+'<p class="text">'+h(n.text)+'</p>'+
   (n.source?'<p class="meta">来源　'+h(n.source)+'</p>':'')+btn('original','查看关联 '+I('arrow-up-right'),'soft','n'+n.id)+'</article></div>'
 }
 function editor(){
  // Keep only the caret for previously visited files. No second copy of the note.
  if(tabOwner!==db.id){tabOwner=db.id;documentTabs.clear()}
  documentTabs.set(documentKey(writing),documentTabs.get(documentKey(writing))||null)
  const n=db.notes.m.find(n=>n.id===writing.note),fav=n?.fav
  const date=new Date(n?.timestamp||writing.savedAt||Date.now()).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'short'})
  const focus=focusWriting?'退出专注':'专注写作'
  const action=(id,title,aria,control,open=false)=>'<button type="button" class="iconBtn" id="'+id+'" title="'+title+'" aria-label="'+title+'" aria-controls="'+control+'" aria-expanded="'+open+'">'+I(aria)+'</button>'
  return '<div class="docBar"><div class="row"><label class="location '+tone(writing.folder)+'" title="移动到其他文件夹">'+
    I('folder-open',17,'folderIcon')+'<span class="cut" id="currentFolder">'+h(writing.folder||'未分类')+'</span>'+I('chevron-down',14)+
    '<select id="folderChoice" aria-label="移动到文件夹">'+editorFolders()+'</select></label></div>'+
   '<div class="row"><span class="status" role="status">'+I('check-check')+'<span id="saveHint" tabindex="-1"></span></span><i class="vLine"></i>'+
    (n?C('favorite',fav?'取消收藏':'收藏','star',n.id,fav?'starred':''):'')+
    '<button type="button" id="focusWriting" class="iconBtn" title="'+focus+'" aria-label="'+focus+'" aria-pressed="'+focusWriting+'">'+I(focusWriting?'minimize-2':'maximize-2')+'</button>'+
    '<div class="anchor">'+C('menu','更多操作','ellipsis','','moreTrigger')+'<div class="pop alignEnd fileActions" hidden>'+
    named('createHere',I('file-plus2')+'在此文件夹新建')+btn('saveDraft',I('file-text')+'存草稿')+
    btn('markdown',I('file-down')+'导出 Markdown')+
    (n?'<div id="afterSave" hidden>'+followButton('n'+n.id).replace('引用并新写',I('link2')+'引用并新写')+btn('locate',I('network')+'在图谱中查看','','n'+n.id)+'</div>':'')+
    btn('discardFile',I('trash2')+(n?'取消修改':'丢弃草稿'),'warning')+'</div></div></div></div>'+
    '<div class="paper"><article><input class="title" id="fileTitle" aria-label="记录标题" placeholder="添加标题" maxlength="120" value="'+h(writing.title)+'">'+
    '<div class="meta"><span class="date">'+I('calendar-days')+date+'</span><i class="vLine"></i><button id="inlineTags" type="button" class="tagList" aria-label="编辑标签"></button></div>'+
    '<div class="lineField" id="tagRow"'+(writing.tagsVisible?'':' hidden')+'>'+I('hash')+'<input id="tags" aria-label="可选标签" placeholder="多个标签用空格或逗号分隔" value="'+h(tagText)+'">'+C('closeTags','完成','check')+'</div>'+
    '<div class="lineField sourceLine">'+I('book-open')+'<input id="docSource" aria-label="来源" maxlength="30000" placeholder="书名、出处或网址" value="'+h(writing.source)+'"'+(writing.source?'':' hidden')+'>'+C('removeSource','移除来源','x')+'</div>'+
    '<div id="linkPreview"></div><figure id="quickPreview" class="attachment" hidden></figure>'+
    '<textarea class="text" id="quick" aria-label="记录正文" placeholder="写下此刻的想法…" maxlength="30000" spellcheck="false">'+h(recordText)+'</textarea></article></div>'+
    '<footer><div class="tools"><button class="excerpt" data-ui="excerpt" type="button" hidden title="将选段摘到同一文件夹，保留原记录">'+I('quote')+'摘为新记录</button>'+
     '<div class="row toolsLeft captureActions">'+photoField('quick').replace('class="photoPick"','class="iconBtn"')+
     action('toggleTags','标签','hash','tagRow',!!writing.tagsVisible)+action('toggleSource','来源','book-open','docSource',!!writing.source)+
     '<button type="button" class="iconBtn" data-action="pick" title="手动引用" aria-label="手动引用">'+I('link2')+(chosen.length?' '+chosen.length:'')+'</button></div>'+
     '<div class="row"><span class="count" id="charCount">'+characterCount(recordText)+'</span>'+
     btn('record',n?'保存修改':'保存记录','save').replace('data-action','title="Ctrl + Enter" data-action')+'</div></div>'+brainStrip(false)+'</footer>'
 }
 function state(){
  if(!writing||!$('#screen.records .docBar #saveHint'))return
  const saved=!!writing.note&&!writing.error&&!writing.draftRev&&writing.seq===writing.saved
  const status=$('.docBar .status'),save=$('.tools .save'),hint=$('#saveHint')
  status.dataset.state=writing.error?'error':captureBusy||writing.seq!==writing.saved?'busy':'done'
  status.firstElementChild.style.display=!hint.textContent||writing.error?'none':''
  hint.title=writing.status||''
  if(!writing.error&&!writing.folderMoved&&!writing.folderWarning&&!writing.linksChanged&&!writing.uncertain&&
   /^(本机草稿已保存|已保存到本机|✓ 已保存)/.test(writing.status))hint.textContent=saved?'已保存':'草稿已暂存'
  save.innerHTML=saved?I('check')+'已保存':writing.note?'保存修改':'保存记录'
  save.classList.toggle('saved',saved)
  $('#currentFolder').textContent=writing.folder||'未分类'
  $('#currentFolder').parentElement.className='location '+tone(writing.folder)
  const tags=splitTags(tagText).map(t=>'<span># '+h(t)+'</span>').join('')
  $('#inlineTags').innerHTML=tags||'<span>添加标签</span>'
 }
 function focus(){
  const el=$('#screen.records #focusWriting')
  if(!el)return
  root.classList.toggle('focus',focusWriting)
  el.innerHTML=I(focusWriting?'minimize-2':'maximize-2')
  el.title=focusWriting?'退出专注':'专注写作'
  el.setAttribute('aria-label',el.title)
 }
 function selectedText(){
  const t=$('#quick')
  return t?t.value.slice(t.selectionStart,t.selectionEnd).trim():''
 }
 function bind(){
  const host=$('#mainShelf'),search=$('#librarySearch')
  host.onscroll=()=>{scroll=host.scrollTop}
  search.oninput=()=>{query=search.value;edit=null;managed=false;closed.clear();scroll=host.scrollTop=0;refresh()}
  search.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)host.querySelector('.doc')?.click()}
  refresh(true)
  if(sandbox)return
  const el=$('#quick'),paper=$('.paper'),clip=$('.tools .excerpt'),tools=$('.tools')
  const resize=()=>{
   if(!el.isConnected)return
   const top=paper.scrollTop
   el.style.height='1px';el.style.height=el.scrollHeight+4+'px'
   paper.scrollTop=top
  }
  observer=new ResizeObserver(resize);observer.observe(paper)
  resize()
  const select=()=>{
   const text=selectedText()
   clip.hidden=!text
   tools.classList.toggle('clipping',!!text)
   $('#charCount').textContent=text?'选中 '+characterCount(text):characterCount(el.value)
  }
  clip.onmousedown=e=>e.preventDefault()
  el.onselect=el.onkeyup=el.onclick=select
  el.onblur=e=>{if(e.relatedTarget!==clip){clip.hidden=true;tools.classList.remove('clipping');$('#charCount').textContent=characterCount(el.value)}}
  el.addEventListener('input',()=>{resize();select()})
  $('#fileTitle').addEventListener('keydown',e=>{if(!e.isComposing&&e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();el.focus()}})
  $('#inlineTags').onclick=()=>$('#toggleTags').click()
  for(const input of [$('#tags'),$('#docSource')])input.addEventListener('keydown',e=>{
   if(!e.isComposing&&e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();if(input.id==='tags')$('#toggleTags').click();el.focus()}
  })
  $('#folderChoice').addEventListener('change',()=>{closed.delete(directoryKey(db,writing.folder)||'');refresh(true)})
  $('#fileTitle').addEventListener('input',()=>{
   const title=$('.tree .doc[aria-current] .cut')
   if(title)title.textContent=heading({...writing,text:recordText})
  })
  focus();state()
 }
 function mount(el){
  el.innerHTML=sandbox?readOnly():captureMarkup(false)
  if(!sandbox)bindCapture()
  bind()
 }
 function history(){
  const now=new Date()
  popup('回顾记录','<div class="recap">'+weekMarkup(now)+'<div class="flex historyHeading"><h2 id="historyCount" tabindex="-1"></h2><button type="button" id="filterHistory">'+I('sliders-horizontal')+'<span>筛选</span></button></div>'+
   '<div class="historyFilters" id="historyFilters" hidden><input type="search" id="historySearch" aria-label="搜索记录" placeholder="正文、标题或标签" value="'+h(searchText)+'">'+
   '<input type="date" id="historyDay" aria-label="按创建日期筛选" value="'+h(historyDay)+'"><button type="button" id="resetHistory" hidden>清除筛选</button></div><div id="past"></div></div>')
  bindHistory()
 }
 async function organize(favorite){
  if(sandbox||busy||composingNote||switching||access.locked)return
  const pending=edit,editor=writing
  if(!favorite&&!pending)return
  const name=pending?.remove?'':$('#directoryName')?.value.trim()
  if(!favorite&&!pending.remove&&(!name||['-','__new_folder_action__'].includes(name)))throw Error('请输入有效的文件夹名称。')
  busy=true
  try{
   if(!await persist('draft')||access.locked||writing!==editor||composingNote)return
   const seq=editor.seq,rev=db.rev
   // Use the working answers (including unpublished revisions). Never write
   // back the smaller published snapshot from the studio.
   const current=await api("working")
   if(db.rev!==rev||current.rev!==rev||current.id!==db.id||editor!==writing||editor.seq!==seq||page!=='records'||composingNote)throw Error('文件已变化，请重新操作。')
   const notes=current.notes
   let folderChange
   if(favorite){
    const note=notes.m.find(n=>n.id===favorite)
    if(!note||editor.note!==favorite)throw Error('记录已变更。')
    note.fav=!note.fav;note.sample=false
   }else{
    const old=folderName(current,pending.key)
    if(!pending.add&&(!old||old!==pending.original))throw Error('原文件夹已变更，请重新选择。')
    if(old===name){edit=null;refresh();return}
    if(name&&notes.folders.includes(name))throw Error('同名文件夹已存在。')
    if(old){
     folderChange={from:old,to:name}
     const i=notes.folders.indexOf(old)
     if(i<0)throw Error('原文件夹已移除。')
     if(name)notes.folders[i]=name;else notes.folders.splice(i,1)
     for(const n of notes.m)if(n.folder===old)n.folder=name
    }else notes.folders.push(name)
   }
   const result=await send("knowledge",{notes,replace:false,folderChange})
   if(access.locked||db.id!==current.id)return
   edit=null
   const fresh=await api('mine')
   if(fresh.id!==db.id||fresh.rev<result.rev||fresh.rev<db.rev)return
   db=fresh
   if(writing===editor){
    refreshSelection(editor,db)
    if(folderChange&&editor.folder===folderChange.from&&!editor.folderIntent){
     editor.folder=name;editor.folderKey=directoryKey(db,name)
    }
    if(!editor.draftRev&&editor.note&&editor.seq===seq&&!editor.error)editor.base=db.bases[editor.note]
    if(page==='records'&&!composingNote&&editor.seq===seq){
     const top=$('.paper')?.scrollTop
     redrawEditor()
     if(top&&$('.paper'))$('.paper').scrollTop=top
    }else if(page==='records'){syncFolderControl(editor);refresh()}
   }
   if(page==='records'&&name&&!favorite){
    const key=directoryKey(db,name)
    closed.delete(key);refresh()
    all('.folder').find(b=>b.dataset.value===key)?.scrollIntoView({block:'nearest'})
   }
   notice(favorite?(notes.m.find(n=>n.id===favorite).fav?'已收藏':'已取消收藏'):!name?'文件已移到未分类':pending.add?'已创建文件夹':'文件夹已重命名')
  }finally{busy=false}
 }
 async function create(key,clip=''){
  if(sandbox||busy||!writing)return
  const editor=writing,seq=editor.seq
  // The reference must point at the exact, unmodified source. Excerpts of
  // a revision draft stay private and cannot quietly publish a manual edge.
  const target=editor.note?'n'+editor.note:null
  const follow=clip&&target&&!editor.draftRev&&editor.saved===seq&&editor.original
  const exclude=clip&&(editor.noAnalysis||db.analysisExcluded?.includes(editor.note))
  if(filter||query){query='';filter=0}
  await changeFile(follow?'followNote':'newFile',follow?JSON.stringify([target,editor.original]):key)
  if(access.locked||editor===writing||writing.note||writing.seq||page!=='records')return
  if(key&&folderName(db,key))selectFolder(writing,folderName(db,key),key)
  closed.delete(key)
  if(clip){
   writing.noAnalysis=!!exclude
   recordText=clip;markChange()
  }
  redrawEditor();$('#quick')?.focus()
  if(FolioStudio.compact())FolioStudio.setSide(false)
  if(clip)notice(follow?'已摘录并引用原记录':'已摘为独立草稿')
 }
 function filters(n){
  filter=n;managed=false;edit=null;closed.clear()
  if(!n){query='';$('#librarySearch').value=''}
  refresh(true)
 }
 async function handle(action,el){
  const key=el.dataset.value||''
  if(busy)return
  switch(action){
   case 'history':history();break
   case 'openNote':
    if(sandbox){preview=key.slice(2);draw()}
    else if(writing&&key===documentKey(writing))$('#quick')?.focus()
    else await changeFile(key.startsWith('n:')?'loadFile':'loadDraft',key.slice(2))
    if(FolioStudio.compact())FolioStudio.setSide(false)
    break
   case 'toggleFolder':if(closed.has(key))closed.delete(key);else closed.add(key);refresh();break
   case 'foldTree':
    closed.clear()
    if(el.dataset.fold){closed.add('');for(const name of fileFolders())closed.add(directoryKey(db,name))}
    refresh();break
   case 'loadMore':pages.set(key,(pages.get(key)||48)+48);refresh();break
   case 'fileFilter':filters(Number(key));break
   case 'manage':{const start=!managed;filters(0);managed=start;refresh();break}
   case 'addDirectory':case 'renameFolder':case 'removeFolder':{
    if(sandbox)return
    if(!key)filters(0)
    const original=folderName(db,key)
    if(key&&!original)return
    edit={key,original,name:original,add:!key,remove:action==='removeFolder'}
    refresh()
    const input=$('#directoryName')
    if(input){input.focus();input.select()}else $('.confirm button')?.focus()
    break
   }
   case 'applyFolder':await organize();break
   case 'favorite':await organize(key);break
   case 'cancelFolder':edit=null;refresh();break
   case 'createHere':case 'create':case 'excerpt':
    await create(action==='create'?key:directoryKey(db,writing.folder)||'',action==='excerpt'?selectedText():'');break
   case 'closeTags':$('#inlineTags').click();$('#quick').focus();break
   case 'removeSource':{
    const source=$('#docSource')
    source.value='';source.oninput();$('#toggleSource').click();$('#quick').focus();break
   }
  }
 }
 function cleanup(){observer?.disconnect();observer=null}
 document.addEventListener('keydown',e=>{
  if(e.isComposing||box.open||access.locked||!db||page!=='records'||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='k')return
  e.preventDefault()
  if(focusWriting)toggleWriting()
  FolioStudio.setSide(true);$('#librarySearch')?.focus();$('#librarySearch')?.select()
 })
 return {sidebar,editor,mount,refresh,handle,focus,state,cleanup}
})()
