// Portfolio and author settings have separate navigation and permissions.
// Uncommitted fields and object URLs never leave this private page.
const FolioAccount=(()=>{
 const {icon:I,command:C,side}=FolioStudio
 const tabs=[['个人资料','user-round'],['个人链接','link2'],['展厅可见范围','eye'],['AI 与数据','settings-2']]
 const categories=[['全部作品','layers'],['展出中','gallery-horizontal-end'],['私密草稿','lock-keyhole']]
 const action=(key,caption,css='',id='')=>'<button type="button" class="'+css+'" data-ui="'+key+'" data-value="'+h(id)+'">'+caption+'</button>'
 const photo=(url,alt='')=>'<img loading="lazy" src="'+h(url)+'" alt="'+h(alt)+'">'
 const source=id=>id?img(db,id,true):''
 const portrait=url=>'<span class="profilePic">'+(url?photo(url,'头像'):I('user-round'))+'</span>'
 const live=()=>db.works.filter(w=>w.live).sort((a,b)=>+!!b.featured-+!!a.featured)
 let tab=0,filter=0,guest=false,p=null,dirty=false,busy=false,section=''
 function initial(){
  return {owner:db.id,name:db.name||'',bio:db.bio||'',skills:(db.skills||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean),
   avatar:source(db.avatar),banner:source(db.banner),pending:{},removed:new Set(),fields:new Set(sandbox?Object.keys(profileFields):visibleFields()),
   links:(db.sites||[]).map(url=>({url,shared:sandbox||db.publicSites?.includes(url)}))}
 }
 function reset(){
  for(const key of ['avatar','banner'])if(p?.pending[key])URL.revokeObjectURL(p[key])
  p=null;dirty=false;guest=false
 }
 function leave(next){
  if(section!==next){guest=false;section=next}
  if(next!=='profile'){if(p&&!dirty&&!busy)reset();tab=0}
  if(p&&p.owner!==db.id)reset()
 }
 function canLeave(next){
  if(next==='profile')return true
  if(busy){notice('正在保存个人资料');return false}
  if(dirty&&!confirm('个人资料尚未保存，放弃本次修改并离开？'))return false
  reset();return true
 }
 window.addEventListener('beforeunload',event=>{if(dirty||busy){event.preventDefault();event.returnValue=''}})
 function sidebar(page){
  const work=page==='works'
  if(sandbox&&!work)return side('示例主页','<div class="railHeading">只读示例</div><div class="railNav">'+btn('nav',I('layers')+'浏览作品','','works')+'</div>')
  const selected=work?filter:tab
  const counts=[db.works.length,live().length,db.works.length-live().length]
  const list=(work?categories:tabs).map(([title,sign],i)=>
    action(work?'category':'settingsTab',I(sign)+title+(work?'<small>'+counts[i]+'</small>':''),i===selected?'chosen':'',i)
     .replace('data-ui=',(i===selected?'aria-current="page" ':'')+'data-ui=')).join('')
  const more=work?'<div class="railNav extraNav">'+(sandbox?'':(counts[1]?btn('curate',I('star')+'编排代表作')+btn('share',I('share-2')+'分享作品展'):'')+
    (db.local?btn('bind',I('key-round')+'设置本机口令'):btn('manageShares',I('globe')+'管理分享')))+
    '<a href="/showcase">'+I('gallery-horizontal-end')+'本机展厅'+I('arrow-up-right')+'</a></div>':''
  return side(work?'作品分类':'个人中心','<div class="railHeading">'+(work?'我的作品':'个人中心')+'</div><div class="railNav">'+list+'</div>'+more)
 }
 const cover=w=>'<span class="piece">'+(w.cover?photo(source(w.cover),w.title):'<span class="lettermark">'+I('gallery-horizontal-end',25)+h(w.category||'作品')+'</span>')+'</span>'
 function piece(w,visitor=false){
  const button=(a,label,css='',id=w.id)=>btn(a,label,css,id)
  const more='<div class="anchor">'+C('menu','作品操作','ellipsis')+'<div class="pop alignEnd fileActions" hidden>'+
   button('original',I('link')+'关联与详情 · '+relatedNodes("w"+w.id).length,'','w'+w.id)+button('locate',I('network')+'在图谱中查看','','w'+w.id)+
   (sandbox?'':(w.live?button('share',I('share-2')+'分享作品','shareOne'):'')+
    (db.local?button('bind',I('key-round')+'设置口令后展出'):button('toggle',I(w.live?'eye-off':'eye')+(w.live?'撤下作品':'展出作品')))+
    button('more',I('settings-2')+'排序与删除'))+'</div></div>'
  return '<div class="pieceRow" id="w'+h(w.id)+'">'+button('preview',cover(w),'viewWork').replace('data-action','aria-label="预览 '+h(w.title)+'" data-action')+
   '<div class="workMeta">'+button('preview',h(w.title),'cut')+
   (visitor?'':'<div class="row">'+(sandbox?'':button('edit',I('pencil')+'编辑','mutedBtn'))+more+'</div>')+'</div>'+
   '<div class="workType">'+(visitor?'':'<span class="'+(w.live?'showing':'')+'">'+I(w.live?'globe':'lock-keyhole',15)+(w.live?'展出中':'私密草稿')+'</span>')+
   (w.featured?'<span>'+I('star')+'精选</span>':'')+'<span class="cut">'+h(w.category||'作品')+'</span></div></div>'
 }
 function portfolio(){
  const items=db.works.filter(w=>!filter||!!w.live===(filter===1))
  return '<div class="pane worksPane"><div class="paneTitle"><h1>'+categories[filter][0]+'</h1><div class="row">'+
   (sandbox?'<a class="demoExhibit soft" href="https://xiansuo-gallery.quainthippo6.chatgpt.site/s/demo" target="_blank" rel="noopener noreferrer">体验在线作品展 '+I('arrow-up-right')+'</a>':
    action('guest',I('eye')+'访客预览','soft')+btn('new',I('plus')+'添加作品','save'))+'</div></div>'+
   (items.length?'<div class="projects">'+items.map(w=>piece(w)).join('')+'</div>':
    '<div class="noResult">'+I(filter===1?'eye':'gallery-horizontal-end')+(filter?'这里暂时没有作品':'从标题和封面开始，整理第一件作品。')+
    (filter?action('category','查看全部作品','','0'):'')+'</div>')+'</div>'
 }
 function isSet(key){return key==='skills'?p.skills.length>0:!!p[key]?.trim()}
 function about(){
  const file=key=>'<input type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="选择'+profileFields[key]+'" id="upload-'+key+'">'
  return '<div class="coverArea"><div class="coverPhoto">'+(p.banner?photo(p.banner,'当前封面'):I('image'))+'<div class="coverActions">'+
   action('picture',I('camera')+(p.banner?'更换封面':'添加封面'),'','banner')+(p.banner?C('clearPicture','移除封面','trash2','banner'):'')+'</div></div>'+
   file('banner')+file('avatar')+'<div class="portraitRow">'+action('picture',portrait(p.avatar)+'<span class="camera">'+I('camera')+'</span>','portraitBtn','avatar').replace('data-ui=', 'aria-label="更换头像" data-ui=')+
   action('picture',p.avatar?'更换头像':'添加头像','inkBtn','avatar')+(p.avatar?action('clearPicture','移除','mutedBtn','avatar'):'')+
   '<span class="imageLimit">JPG、PNG 或 WebP，单张不超过 8 MB</span></div></div>'+
   '<div class="inputs"><label>昵称<input aria-label="昵称" name="name" maxlength="50" placeholder="输入昵称" value="'+h(p.name)+'"></label>'+
   '<label>简介<div class="bio"><textarea aria-label="简介" name="bio" rows="2" maxlength="300" placeholder="简单介绍一下自己">'+h(p.bio)+'</textarea><small>'+p.bio.length+' / 300</small></div></label>'+
   '<div><label for="newSkill">技能</label><div class="skills skillBox">'+skills()+'<input id="newSkill" maxlength="200" placeholder="输入后按回车"></div></div></div>'
 }
 const skills=()=>p.skills.map((s,i)=>'<span>'+h(s)+C('dropSkill','移除技能 '+s,'x',i)+'</span>').join('')
 function links(){
  return '<div class="linkPane"><p>最多添加 5 条链接。新增或修改网址后，默认仅自己可见。</p>'+p.links.map((l,i)=>
   '<div class="webLink"><label>'+I('link2')+'<input type="url" aria-label="个人链接 '+(i+1)+'" placeholder="https://" maxlength="500" value="'+h(l.url)+'"></label>'+
    action('shareURL',I(l.shared?'eye':'lock-keyhole')+(l.shared?'展厅可见':'仅自己'),'exposure'+(l.shared?' on':''),i)
     .replace('data-ui=',(usableSite(l.url.trim())?'':'disabled ')+'aria-pressed="'+!!l.shared+'" data-ui=')+C("dropURL","移除链接","trash2",i)+'</div>').join('')+
   (p.links.length<5?action('addURL',I('plus')+'添加链接','newLink'):'')+'</div>'
 }
 function visibility(){
  return '<div class="privacyPane"><p>选择访客能看见的个人资料。没有作品展出时，个人资料也会隐藏。</p>'+
   Object.entries(profileFields).map(([key,label])=>{
    const exists=isSet(key),visible=exists&&p.fields.has(key)
    const body=!exists?'未填写':key==='avatar'?portrait(p.avatar):key==='banner'?'<img class="coverMini" alt="封面" src="'+h(p.banner)+'">':h(key==='skills'?p.skills.join('、'):p[key])
    return '<div class="privacyRow"><b>'+label+'</b><span class="cut">'+body+'</span>'+
     '<button type="button" class="switch" role="switch" aria-checked="'+visible+'" aria-label="展厅显示'+label+'" data-ui="expose" data-value="'+key+'" '+(exists?'':'disabled')+'><span></span></button></div>'
   }).join('')+action('settingsTab','设置个人链接的可见范围'+I('chevron-right'),'inkBtn',1)+'</div>'
 }
 function summary(){
  const items=[...p.fields].filter(isSet).map(k=>profileFields[k]),publicCount=p.links.filter(l=>l.shared).length
  if(publicCount)items.push(publicCount+' 条链接')
  return !live().length?'当前没有展出作品':items.length?'展厅显示'+items.join('、'):'资料仅自己可见'
 }
 function settings(){
  const row=(label,tip,buttons)=>'<div class="setting"><div><h2>'+label+'</h2><p>'+tip+'</p></div><div class="row">'+buttons+'</div></div>'
  return '<div class="preferencesGroup">'+row("AI 与隐私",'<span id="profileModelState">默认在本机处理，外发需单独授权</span>',btn('brainSettings','自动关联','neutral')+btn('brainApi','大模型 API','soft'))+
   row('外观与数据','备份正式记录和问题。',btn('themes','切换外观','neutral')+'<a class="soft" href="/materials#backup">备份与恢复 '+I('arrow-up-right')+'</a>')+
   row('本机空间',db.local?'设置口令后，可以在本机重新登录。':'登录信息仅在本机使用',db.local?btn('bind','设置本机口令','soft'):btn('logout','退出登录','soft'))+'</div>'
 }
 function author(){
  return '<div class="pane profileEditor"><div class="paneTitle"><h1>'+tabs[tab][0]+'</h1>'+
   (tab===3?'':action('guest',I('eye')+'访客预览','soft'))+'</div>'+[about,links,visibility,settings][tab]()+
   (tab!==3||dirty?'<div class="commit">'+action('settingsTab',I('shield-check')+'<span class="cut">'+h(summary())+'</span>'+I('chevron-right'),'summary',2)+
    '<div class="row">'+action('resetAuthor','取消','neutral')+action('saveAuthor',busy?'保存中…':'保存资料','save')+'</div></div>':'')+'</div>'
 }
 function visit(work){
  const person=work?initial():p,items=live()
  const visible=k=>!!items.length&&person.fields.has(k)&&person[k]
  const links=items.length?person.links.filter(l=>l.shared&&usableSite(l.url.trim())):[]
  return '<div class="pane guest"><div class="paneTitle"><h1>'+(sandbox?'示例主页':'访客预览')+'</h1>'+
   (sandbox?'<a class="soft" href="/showcase?back=profile">本机展厅 '+I('arrow-up-right')+'</a>':action('exitGuest',I('arrow-left')+'返回','soft'))+'</div>'+
   (visible('banner')?'<img class="publicCover" src="'+h(person.banner)+'" alt="封面">':'')+
   '<div class="displayName">'+(visible('avatar')?portrait(person.avatar):'')+'<div><h2>'+h(visible('name')||'作品展')+'</h2>'+
   (visible('bio')?'<p>'+h(person.bio)+'</p>':'')+
   (visible('skills')?'<div class="skills">'+person.skills.map(s=>'<span>'+h(s)+'</span>').join('')+'</div>':'')+
   links.map(l=>'<a target="_blank" rel="noopener noreferrer" href="'+h(l.url.trim())+'">'+h(l.url.trim())+' ↗</a>').join('')+'</div></div>'+
   (items.length?'<div class="projects">'+items.map(w=>piece(w,true).replace('class="viewWork"','class="viewWork centerPiece"')).join('')+'</div>':'<div class="noResult">还没有展出作品，个人资料已隐藏。</div>')+'</div>'
 }
 function mount(el,section){
  if(section==='works'){el.innerHTML=guest?visit(true):portfolio();return}
  p||=initial()
  el.innerHTML=guest||sandbox?visit(false):author()
  if(guest||sandbox)return
  if(busy)el.querySelector('.pane').inert=true
  function touch(){
   dirty=true
   const line=el.querySelector('.summary .cut')
   if(line)line.textContent=summary()
  }
  for(const input of el.querySelectorAll('.inputs [name]'))input.oninput=()=>{
   p[input.name]=input.value;touch()
   if(input.name==='bio')el.querySelector('.bio small').textContent=input.value.length+' / 300'
  }
  const skill=el.querySelector('#newSkill')
  if(skill){
   skill.oninput=touch
   skill.onkeydown=e=>{if(!e.isComposing&&['Enter',',','，'].includes(e.key)){e.preventDefault();skill.blur();skill.focus()}}
   skill.onblur=()=>{
    if(!skill.isConnected||!skill.value.trim())return
    const next=[...new Set([...p.skills,...skill.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)])]
    if(next.join(',').length>200){notice('技能合计最多 200 字');return}
    p.skills=next;skill.value='';touch()
    for(const span of el.querySelectorAll('.skillBox>span'))span.remove()
    skill.insertAdjacentHTML('beforebegin',skills())
   }
  }
  for(const [i,input] of [...el.querySelectorAll('.webLink input')].entries())input.oninput=()=>{
   const item=p.links[i],button=input.closest('.webLink').querySelector('.exposure')
   item.url=input.value;item.shared=false;touch()
   button.innerHTML=I('lock-keyhole')+'仅自己'
   button.classList.remove('on');button.setAttribute('aria-pressed','false');button.disabled=!usableSite(input.value.trim())
  }
  for(const key of ['avatar','banner']){
   const input=el.querySelector('#upload-'+key)
   if(input)input.onchange=()=>{
    const f=input.files[0]
    if(!f)return
    if(f.size>8388608||!['image/jpeg','image/png','image/webp'].includes(f.type)){notice('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片');input.value='';return}
    changePicture(key,f)
   }
  }
 }
 function changePicture(key,file){
  if(p.pending[key])URL.revokeObjectURL(p[key])
  if(file){p.pending[key]=file;p.removed.delete(key);p[key]=URL.createObjectURL(file)}
  else{delete p.pending[key];p[key]='';p.fields.delete(key);p.removed.add(key)}
  dirty=true;draw()
 }
 async function save(){
  if($('#newSkill')?.value.trim())throw Error('请先确认技能，总长度最多 200 字。')
  const links=p.links.filter(l=>l.url.trim())
  if(links.some(l=>!usableSite(l.url.trim()))){tab=1;draw();throw Error('个人链接应为外部 HTTP 或 HTTPS 地址，不能包含登录信息。')}
  if(new Set(links.map(l=>l.url.trim())).size!==links.length){tab=1;draw();throw Error('请先移除重复的个人链接。')}
  const current=p
  busy=true
  const pane=$('#screen .pane')
  pane.inert=true
  try{
   const data={name:p.name,bio:p.bio,skills:p.skills.join(','),sites:links.map(l=>l.url.trim()),
    publicSites:links.filter(l=>l.shared).map(l=>l.url.trim()),publicFields:[...p.fields].filter(isSet)}
   for(const key of ['avatar','banner'])data[key]=p.pending[key]?await upload(p.pending[key]):p.removed.has(key)?'':db[key]||''
   if(access.locked||p!==current||current.owner!==db.id)return
   await update('profile',data)
   reset();notice('个人资料已保存')
  }finally{
   busy=false;pane.inert=false
   if(!access.locked&&page==='profile')draw()
  }
 }
 async function handle(key,el){
  const id=el.dataset.value,i=Number(id)
  if(busy)return
  if(key==='category'){filter=i;guest=false;draw();return}
  if(sandbox)return
  if(key==='guest'||key==='exitGuest'){guest=key==='guest';draw();return}
  if(page!=='profile'||!p)return
  switch(key){
   case 'settingsTab':tab=i;guest=false;draw();break
   case 'picture':$('#upload-'+id)?.click();break
   case 'clearPicture':changePicture(id);break
   case 'dropSkill':p.skills.splice(i,1);dirty=true;draw();$('#newSkill')?.focus();break
   case 'addURL':if(p.links.length<5){p.links.push({url:'',shared:false});draw();all('.webLink input').at(-1)?.focus()}break
   case 'dropURL':p.links.splice(i,1);dirty=true;draw();break
   case 'shareURL':if(usableSite(p.links[i].url.trim())){p.links[i].shared=!p.links[i].shared;dirty=true;draw();all('.webLink .exposure')[i].focus()}break
   case 'expose':if(p.fields.has(id))p.fields.delete(id);else p.fields.add(id);dirty=true;draw();$('.switch[data-value="'+id+'"]')?.focus();break
   case 'resetAuthor':reset();draw();notice('已还原上次保存的资料');break
   case 'saveAuthor':await save();break
  }
 }
 return {sidebar,handle,mount,leave,canLeave,get pending(){return dirty||busy}}
})()
