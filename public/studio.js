// Studio chrome is shared with the private questions view. This file never
// fetches notes. Only explicit UI choices are kept between local sessions.
const FolioStudio=(()=>{
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const icon=(name,size=17,cl='')=>zIcon(name,size).replace('class="zIcon"','class="zIcon '+cl+'"')
 const command=(type,title,sign,value='',extra='')=>'<button type="button" data-ui="'+type+'" data-value="'+escape(value)+'" class="iconBtn '+extra+'" aria-label="'+escape(title)+'" title="'+escape(title)+'">'+icon(sign)+'</button>'
 const compact=()=>matchMedia('(max-width:719px)').matches
 const folded=new Map()
 let current,options
 function identity(){
  return '<div class="studioIdentity"><a class="wordmark" href="/studio#records"><img class="appMark" src="/xiansuo.svg" width="28" height="28" alt="">线索</a>'+command('hideSide','收起侧栏','panel-left-close')+'</div>'
 }
 function themeControl(){
  const choice=document.documentElement.dataset.theme
  return '<div class="themePicker anchor"><button type="button" class="themeToggle" title="切换外观" aria-label="切换外观" aria-expanded="false" data-ui="palette">'+icon("palette")+'<span>'+escape(FolioAppearance.choices[choice])+'</span>'+icon("chevron-down",14)+'</button>'+
   '<div class="pop alignEnd themeList" aria-label="外观" hidden>'+Object.entries(FolioAppearance.choices).map(([id,label])=>
    '<button class="choice '+id+'" data-ui="chooseTheme" data-value="'+id+'" aria-pressed="'+(id===choice)+'"><span class="themeThumb '+id+'">'+(id==='azure'?icon('sun'):'')+'</span>'+label+(id===choice?icon('check'):'')+'</button>').join('')+'</div></div>'
 }
 function header(page,owner,readonly=false,onQuestions=false){
  const active=page==='questions'?'agent':page
  const nav=[['records','记录'],['works','作品'],['graph','图谱'],['agent','助手']].map(([key,label])=>{
    const attr=(key===active?' class="primaryTab" aria-current="page"':'')+' data-id="'+key+'"'
    return onQuestions?'<button type="button" data-ui="navigate"'+attr+'>'+label+'</button>':'<button type="button" data-action="nav"'+attr+'>'+label+'</button>'
  }).join('')
  const home=page==='graph'?'<button class="wordmark mapLogo" data-action="nav" data-id="records"><img src="/xiansuo.svg" class="appMark" width="28" height="28" alt="">线索</button>':command('showSide','展开侧栏','panel-left-open','','showSide')
  const photo=owner?.avatar?'<img src="'+escape(onQuestions?'/private/'+encodeURIComponent(owner.id)+'/'+encodeURIComponent(owner.avatar):img(owner,owner.avatar,true))+'" alt="">':icon('user-round')
  const privateInfo=readonly?'<span class="private">只读示例</span><a class="toStudio" href="/studio#records">开始记录</a>':page==='works'||page==='profile'?'':'<span class="private">'+icon("lock-keyhole",15)+'仅自己可见</span>'
  return '<header class="studioTop">'+home+'<nav class="topPages" aria-label="主导航">'+nav+'</nav><div class="right">'+privateInfo+
    (page==='graph'||onQuestions?'':command('globalSearch','搜索记录、作品和主题','search','','universal'))+
    themeControl()+'<button class="accountBtn'+(page==='profile'?' picked':'')+'" type="button" '+(onQuestions?'data-ui="navigate" data-id="profile"':'data-action="account"')+' aria-label="个人中心" title="个人中心"><span class="profilePic">'+photo+'</span></button></div></header>'
 }
 function closeMenus(except,restore=false){
  for(const menu of document.querySelectorAll('.shell .pop:not([hidden])')){
   if(menu===except)continue
   menu.hidden=true
   const trigger=menu.previousElementSibling
   trigger?.setAttribute('aria-expanded','false')
   if(restore)trigger?.focus({preventScroll:true})
  }
 }
 function toggle(trigger){
  const menu=trigger.nextElementSibling
  if(!menu)return
  closeMenus(menu)
  menu.hidden=!menu.hidden
  trigger.setAttribute('aria-expanded',String(!menu.hidden))
  if(!menu.hidden&&document.documentElement.dataset.input==='keys')menu.querySelector('button:not(:disabled),input')?.focus()
 }
 function setSide(visible,remember=true){
  const shell=document.querySelector('.shell')
  if(!shell||!shell.querySelector('aside'))return
  if(remember)folded.set(current+':'+compact(),!visible)
  shell.classList.toggle('hiddenSide',!visible)
  shell.querySelector('.showSide')?.setAttribute('aria-expanded',String(visible))
  if(!visible&&shell.querySelector('aside')?.contains(document.activeElement))shell.querySelector('.showSide')?.focus()
 }
 function setup(page,handlers={}){
  current=page;options=handlers
  if(page!=='graph')setSide(!(folded.get(page+':'+compact())??compact()),false)
 }
 function refreshThemes(){
  const anchor=document.querySelector('.shell .themePicker')
  if(!anchor)return
  const focus=anchor.contains(document.activeElement)
  anchor.outerHTML=themeControl()
  if(focus)document.querySelector('.shell .themeToggle')?.focus({preventScroll:true})
 }
 function side(label,content){
  return '<aside id="sideBar" aria-label="'+escape(label)+'">'+identity()+content+'</aside>'
 }
 const onError=err=>typeof report==='function'?report(err):typeof say==='function'?say(err.message||'操作未完成'):console.error(err)
 document.addEventListener('pointerdown',e=>{
  document.documentElement.dataset.input='pointer'
  if(!e.target.closest('.anchor,.pop'))closeMenus()
  if(compact()&&e.target.closest('.shell .column')&&!e.target.closest('header,.showSide'))setSide(false)
 },true)
 document.addEventListener('focusin',e=>{
  if(!e.target.closest('.anchor,.pop')&&!e.target.closest('dialog'))closeMenus()
 })
 document.addEventListener('keydown',e=>{
  document.documentElement.dataset.input='keys'
  if(e.isComposing||document.querySelector('dialog[open]'))return
  const menu=document.querySelector('.shell .pop:not([hidden])')
  if(menu&&e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenus(null,true);return}
  if(menu&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&!e.target.matches('input,textarea')){
   const controls=[...menu.querySelectorAll('button:not(:disabled):not([hidden])')]
   if(!controls.length)return
   e.preventDefault()
   const i=controls.indexOf(document.activeElement),step=e.key==='ArrowDown'?1:-1
   controls[e.key==='Home'?0:e.key==='End'?controls.length-1:(i+step+controls.length)%controls.length]?.focus()
  }
  if(!menu&&e.key==='Escape'&&compact()&&document.querySelector('.shell:not(.hiddenSide) aside')){setSide(false)}
 },true)
 document.addEventListener('click',e=>{
  const el=e.target.closest('.shell [data-ui]')
  if(e.target.closest('.shell .pop [data-action]'))closeMenus()
  if(!el||el.disabled||document.documentElement.hasAttribute('data-private-lock'))return
  const kind=el.dataset.ui
  if(kind!=='palette'&&kind!=='menu'&&el.closest('.pop'))closeMenus()
  switch(kind){
   case 'showSide':setSide(true);break
   case 'hideSide':setSide(false);break
   case 'menu':case 'palette':toggle(el);break
   case 'chooseTheme':{
    const name=el.dataset.value
    if(!Object.hasOwn(FolioAppearance.choices,name))return
    Promise.resolve(options?.theme?options.theme(name):spaceAction('theme',name)).then(refreshThemes).catch(onError)
    break
   }
   case 'navigate':if(options?.navigate)options.navigate(el.dataset.id);else location.href='/studio#'+el.dataset.id;break
   case 'globalSearch':openFinder();break
   default:Promise.resolve().then(()=>options?.handle?.(kind,el)).catch(onError)
  }
 })
 matchMedia('(max-width:719px)').addEventListener('change',()=>{if(current&&current!=='graph')setup(current,options)})
 return {identity,side,header,icon,command,setup,setSide,compact,refreshThemes,closeMenus,toggle}
})()
