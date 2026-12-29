// Rendered in the private /working client. Keep its validation, publication
// and stale-citation protocol shared with the materials editor.
const FolioQuestions=(()=>{
 const {icon:I,command:C,side}=FolioStudio
 let query='',picker=false,open='',previous='',top=0,remember=0
 const folded=new Set()
 const ui=(key,text,css='',id='')=>'<button type="button" class="'+css+'" data-ui="'+key+'" data-value="'+h(id)+'">'+text+'</button>'
 const act=(key,text,css='',id='',title='')=>'<button type="button" data-a="'+key+'" data-id="'+h(id)+'" class="'+css+'"'+(title?' title="'+h(title)+'" aria-label="'+h(title)+'"':'')+'>'+text+'</button>'
 const textFor=n=>n.title||n.text?.slice(0,45)||n.source||'未命名记录'
 function list(){
  const needle=query.trim().toLowerCase()
  const shown=db.q.filter(q=>!needle||[q.title,q.answer].some(x=>x.toLowerCase().includes(needle)))
  const target=$('.questionList')
  target.innerHTML=[false,true].map(done=>{
   const group=shown.filter(q=>q.done===done)
   if(!group.length)return ''
   const closed=folded.has(done)
   return '<div class="questionSet"><button type="button" class="qGroup" data-ui="group" data-value="'+Number(done)+'" aria-expanded="'+!closed+'">'+
    I('chevron-right')+(done?'已完成':'进行中')+'<span>'+group.length+'</span></button>'+
    (closed?'':'<div class="stitches">'+group.map(q=>{
     const at=needle?q.title.toLowerCase().indexOf(needle):-1
     const title=at<0?h(q.title):h(q.title.slice(0,at))+'<mark>'+h(q.title.slice(at,at+needle.length))+'</mark>'+h(q.title.slice(at+needle.length))
     return '<button type="button" class="qItem'+(current===q.id?' current':'')+'" data-ui="openQuestion" data-value="'+h(q.id)+'"'+(current===q.id?' aria-current="page"':'')+
      ' title="'+h(q.title)+' · '+q.links.length+' 条资料"><span class="threadPin">'+(done?I('check'):'')+'</span><span class="qShort">'+title+'</span>'+
      (q.links.length?'<span class="qTotal">'+q.links.length+'</span>':'')+'</button>'
    }).join('')+'</div>')+'</div>'
  }).join('')||'<div class="noResult">'+(needle?'没有匹配的问题':'还没有问题')+'</div>'
 }
 function sidebar(){
  return side('我的问题','<div class="railNav askNav"><div class="askTabs" role="group" aria-label="助手栏目"><button data-ui="navigate" data-id="agent">问记录</button>'+
   '<button class="chosen" data-ui="findQuestion" aria-current="page">我的问题</button></div></div>'+
   '<div class="quick"><label class="lookup">'+I('search')+'<input id="questionSearch" type="search" maxlength="160" value="'+h(query)+'" placeholder="搜索问题" aria-label="搜索问题或回答"><kbd>Ctrl K</kbd></label>'+
   act('newq',I('square-pen'),'iconBtn new','','新建问题')+'</div><div class="questionList"></div><a class="manage" href="/materials">'+I('file-stack')+'素材与分类</a>')
 }
 function sourceRow(q,l){
  const m=M(l.id),tracing=open===m.id,label=textFor(m)
  const pic=m.image?'<img alt="" loading="lazy" src="/private/'+encodeURIComponent(owner.id)+'/'+encodeURIComponent(m.image)+'">':I('file-text')
  return '<div class="sourceRow'+(tracing?' tracing':'')+(l.stale?' changed':'')+'">'+
   '<button class="sourceName" data-ui="trace" data-value="'+h(m.id)+'" aria-expanded="'+tracing+'">'+pic+'<span><b><em>'+l.n+'</em>'+h(label)+'</b>'+
   '<span class="'+(tracing?'full':'cut')+'">'+(l.stale?'原引用已改变 · 这里显示当前版　':'')+h(m.text||m.source)+'</span></span></button>'+
   (!q.done&&!l.stale?act('cite','引用','cite',m.id,'在光标处引用资料 '+l.n):'')+
   act('options',I('ellipsis'),'iconBtn',m.id,'资料操作')+'</div>'+
   (tracing||l.stale?'<div class="sourceDetail">'+act(l.stale?'currentSource':'detail','查看原文 '+I('arrow-up-right'),'inkBtn',m.id)+
    (!q.done?'<select data-stance="'+h(m.id)+'" aria-label="资料 '+l.n+' 的立场">'+stances.map((title,i)=>'<option value="'+i+'"'+(i===l.s?' selected':'')+'>'+h(title)+'</option>').join('')+'</select>'+
    (l.stale?act('renew','核对并改引当前版','inkBtn',m.id):''):'')+'</div>':'')
 }
 function answer(q){
  const prior=find(owner.published,q.id)
  return '<div class="pane qPane"><div class="qTitle"><h1>'+h(q.title)+'</h1>'+act('editq',I('pencil'),'iconBtn','','编辑问题')+
   (q.done?act('export',I('file-down'),'iconBtn','','导出 Markdown'):'')+'</div>'+
   '<div class="answer">'+(q.done?'<p class="readAnswer">'+h(q.answer).replace(/【(\d+)】/g,(_,n)=>citeMark(q.links.find(l=>String(l.n)===n)))+'</p>':
    '<div class="inkLayer"><textarea id="answer" aria-label="我的判断" placeholder="先写下你的想法，点击下方的「引用」插入出处。">'+h(q.answer)+'</textarea></div>')+
    '<div class="answerBottom"><span class="referenceCount" aria-live="polite"><span class="qStatus" data-finished="'+q.done+'">'+(q.done?'已完成':prior?'修订中':'草稿')+'</span>'+
    '<span id="count"></span></span><div class="row">'+(q.done?act('reopen',I('square-pen')+'重新修订','soft'):
      (prior?act('cancelRevision','取消修订','neutral'):act('draft','保存草稿','neutral'))+act('done','完成回答','save'))+
    '</div></div></div><div id="refs"></div>'+priorAnswer(q).replace('class="previous" open','class="previous prior"')+
    (!q.done||q.links.length?'<div class="subhead"><h2>参考资料</h2><div class="row">'+(!q.done?act('add',I('square-pen')+'新记录','mutedBtn')+
      ui('picker',picker?I('x')+'收起':I('plus')+'添加资料','inkBtn'):'')+'</div></div>':'')+
    (picker&&!q.done?'<div class="pickInline"><label>'+I('search')+'<input type="search" aria-label="查找已保存的记录" placeholder="查找已保存的记录"></label><div id="choices"></div>'+act('pick','批量选择','inkBtn')+'</div>':'')+
    '<div id="evidenceList">'+q.links.map(l=>sourceRow(q,l)).join('')+'</div></div>'
 }
 function choices(){
  const term=$('.pickInline input').value.trim().toLowerCase(),linked=new Set(Q().links.map(l=>l.id))
  const notes=db.m.filter(m=>!linked.has(m.id)&&[m.title,m.text,m.folder,m.source,...m.tags].some(t=>t?.toLowerCase().includes(term)))
  $('#choices').innerHTML=notes.slice(0,20).map(n=>ui('useRecord',I('file-text')+'<span class="cut">'+h(textFor(n))+'</span>'+I('plus'),'',n.id)).join('')||'<p>没有匹配的可用记录。</p>'
 }
 function refsView(){
  const q=Q(),numbers=[...new Set(refs(q.answer))]
  const count=Array.from(q.answer.replace(/【\d+】|\s/g,'')).length
  $('#count').textContent=(dirty?'未保存 · ':'')+count+' 字'+(numbers.length?' · 引用 '+numbers.length:'')
  $('#refs').innerHTML=numbers.map(n=>{
   const l=q.links.find(x=>String(x.n)===n)
   if(!l)return '<strong class="warn">【'+h(n)+'】找不到出处，请修正</strong>'
   return l.stale?refbtn(l):ui('trace','['+n+'] '+h(textFor(M(l.id)).slice(0,22)),'quickRef',l.id)
  }).join('')
  if($('#answer')){
   const input=$('#answer')
   remember=input.selectionEnd
   const view=$('.reviewScroll'),offset=view.scrollTop
   input.style.height="auto"
   input.style.height=Math.min(480,input.scrollHeight+2)+'px'
   view.scrollTop=offset
  }
 }
 function theme(name){
  if(dirty&&!save(db))return
  const reply=request('/theme',{id:owner.id,rev:owner.rev,theme:name})
  owner.rev=reply.rev;owner.theme=name;FolioAppearance.set(name,true)
 }
 function handle(key,el){
  const id=el.dataset.value
  if(key==='findQuestion'){findInput();return}
  if(key==='group'){
   const done=!!+id
   if(folded.has(done))folded.delete(done);else folded.add(done)
   list();$('.qGroup[data-value="'+id+'"]')?.focus({preventScroll:true});return
  }
  if(key==='openQuestion'){
   if(dirty&&!save(db))return
   if(FolioStudio.compact())FolioStudio.setSide(false)
   go('work',id);history.replaceState(null,'',location.pathname+'#'+encodeURIComponent(id));return
  }
  if(!Q())return
  if(key==='picker'){picker=!picker;render();return}
  if(key==='useRecord'){
   if(!M(id)||Q().done||Q().links.some(l=>l.id===id))return
   picker=false;open=id;commit(d=>link(find(d.q,current),id),'已添加资料');return
  }
  if(key==='trace'){
   open=open===id&&el.classList.contains('sourceName')?'':id
   $('#evidenceList').innerHTML=Q().links.map(l=>sourceRow(Q(),l)).join('')
   const row=$$('.sourceName').find(x=>x.dataset.value===id)
   row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'})
  }
 }
 function findInput(){
  FolioStudio.setSide(true)
  const input=$('#questionSearch')
  input?.focus();input?.select()
 }
 function renderPage(){
  if(!Q())current=db.q.find(q=>!q.done)?.id||db.q[0]?.id
  const q=Q(),change=previous!==current
  const offset=change?0:$('.reviewScroll')?.scrollTop||0
  if(change){previous=current;picker=false;open='';remember=q?.answer.length||0;folded.delete(!!q?.done)}
  if(q)view='work'
  rail.replaceChildren();collections.replaceChildren();topbar.replaceChildren();collections.hidden=true
  desk.className='shell reviewShell'
  desk.innerHTML=sidebar()+'<section class="column">'+FolioStudio.header('questions',owner,false,true)+
    '<div id="screen" class="reviewScroll questions">'+(q?answer(q):'<div class="pane qPane"><div class="noResult">'+I('file-question')+
      '<h1>写下一个问题</h1><p>选几条记录作为参考，写下自己的判断。</p>'+act('newq',I('plus')+'新建问题','save')+'</div></div>')+'</div></section>'
  FolioStudio.setup('questions',{handle,theme,navigate:page=>{if(!dirty||save(db))location.href='/studio#'+page}})
  const search=$('#questionSearch'),items=$('.questionList')
  search.oninput=()=>{query=search.value;folded.clear();list()}
  search.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)items.querySelector('.qItem')?.click()}
  list();items.scrollTop=top;items.onscroll=()=>{top=items.scrollTop}
  if(change)items.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})
  if(!q)return
  const field=$('#answer')
  if(field){
   field.value=q.answer
   field.setSelectionRange(remember,remember)
   field.oninput=()=>{q.answer=field.value;q.sample=false;if(!dirty)save(db);refsView()}
   field.onselect=field.onkeyup=field.onclick=()=>{remember=field.selectionEnd}
  }
  refsView();$('.reviewScroll').scrollTop=offset
  if($('.pickInline input')){const f=$('.pickInline input');f.oninput=choices;choices();f.focus()}
 }
 document.addEventListener('keydown',e=>{
  if(e.isComposing||!document.body.classList.contains('questionMode')||modal.open||access.locked)return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();findInput()}
 })
 return {render:renderPage,findInput,refsView}
})()
