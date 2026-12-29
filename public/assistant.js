// Local retrieval is always the default. The external provider requires
// a one-use selection of vetted evidence in the existing consent dialog.
const FolioAssistant=(()=>{
 const {icon:I,command:C,side}=FolioStudio
 const types=['全部资料','记录','作品','已完成回答']
 let current=null,detail=null,expanded=false,generating=false
 const action=(key,caption,css='',id='')=>'<button type="button" class="'+css+'" data-ui="'+key+'" data-value="'+h(id)+'">'+caption+'</button>'
 const range=()=>scope?.focus?4:scope?.category||0
 function sidebar(){
  const recent=db.notes.q.slice().sort(newestFirst).slice(0,6)
  const list=chat.length?chat.map((turn,i)=>action('turn','<span class="cut">'+h(turn.text)+'</span>',turn===current?'selectedAsk':'',i)).reverse().join(''):
    recent.map(q=>sandbox?btn('original','<span class="cut">'+h(q.title)+'</span>','','q'+q.id):
     '<a class="cut" href="/questions#'+encodeURIComponent(q.id)+'">'+h(q.title)+'</a>').join('')
  return side('助手','<div class="railNav askNav"><div class="askTabs" role="group" aria-label="助手栏目">'+
   action('newAsk','问记录','chosen')+(sandbox?'':'<a href="/questions">我的问题</a>')+'</div>'+
   (list?'<div class="sessionTitle">'+(chat.length?'本次提问'+C('newAsk','新提问','message-square-plus'):'最近的问题')+'</div><div class="sessionList">'+list+'</div>':'')+'</div>'+
   (sandbox?'':'<div class="railNav extraNav">'+btn('preferences',I('settings-2')+'助手设置')+btn('brainApi',I('key-round')+'大模型 API')+'</div>'))
 }
 function result(m){
  const id=chat.indexOf(m)
  const rows=m.sources.slice(0,expanded?m.sources.length:3).map((x,i)=>{
   const open=detail===i,label=({n:'记录',w:'作品',q:'回答'})[x.id[0]]||'资料'
   return '<div class="evidenceRow">'+action('excerptToggle','<span class="ordinal">'+(i+1)+'</span><strong class="cut">'+h(x.label)+'</strong><span>'+label+'</span>'+I('chevron-down'),'excerptTitle',i).replace('data-ui=', 'aria-expanded="'+open+'" data-ui=')+
    '<p class="'+(open?'':'brief')+'">'+h(x.excerpt)+'</p>'+
    (open?btn("source",I('file-text')+'核对原文'+I('arrow-up-right'),'backToNote',sourceId(x)):'')+'</div>'
  }).join('')
  const status=m.remoteAnswer?h(m.mode):m.sources.length?'本机找到 '+m.sources.length+' 条资料':'没有找到相关资料'
  const ready=!!m.sources.length
  return '<div class="askResult"><div class="resultLine"><span>'+I('messages-square')+'问问我的记录</span>'+action('newAsk',I('message-square-plus')+'新提问','inkBtn')+'</div>'+
    '<h1>'+h(m.text)+'</h1><div class="resultCount">'+I('search')+status+'<span>'+h([m.period,m.mentioned||m.topic].filter(Boolean).join(' · '))+'</span></div>'+
    (m.remoteAnswer?'<p class="remoteResult">'+h(m.remoteAnswer)+'</p><small>模型回答，请对照所选原句核实。</small>':'')+
    (m.unknown?'<p class="quiet">'+Number(m.unknown)+' 项缺少日期，未纳入统计。</p>':'')+
    (!ready?'<p class="emptyAnswer">'+(m.mode?.includes('未发送')?h(m.mode):'试试其他关键词，或调整检索范围。')+'</p>':
     '<div class="evidence">'+rows+'</div>'+
     (m.sources.length>3?action('expandEvidence',(expanded?'收起':'查看全部 '+m.sources.length+' 条来源')+I('chevron-down'),'seeAll'):'')+
     '<div class="replyTools">'+action('arrange',I('square-pen')+'整理成草稿','soft')+
      (!sandbox&&!m.remoteAnswer?action('questionPreview',I('sparkles')+'预览模型提问','soft'):'')+'</div>'+
     (generating?'<div class="subBox"><label>摘编草稿<textarea id="agentDraft" rows="6" aria-label="摘编草稿" maxlength="26000">'+h(m.draft)+'</textarea></label>'+
       '<div class="row">'+action('cancelArrange','收起','neutral')+(sandbox?'':action('keepDraft',I('bookmark-plus')+'另存为私密草稿','save',id))+'</div></div>':''))+'</div>'
 }
 function mount(el){
  if(!chat.includes(current))current=null
  const intro='<div class="askStart"><div class="askSign" aria-hidden="true"><img alt="" src="/xiansuo.svg" width="54" height="54"></div>'+
   '<h1>想找回哪段记录？</h1><p>从记录、作品和已完成的回答中查找，点开出处就能核对原文。</p></div>'
  const kind=range(),options=kind===4?['全部资料','记录','作品','已完成回答','图谱选区']:types
  const examples=kind===4?['回顾范围内的全部内容']:kind===3?['回顾全部已完成回答']:kind===2?['有哪些作品？']:kind===1?['回顾全部记录']:assistantStarters()
  const prompts=examples.map((title,i)=>action('idea',I(['calendar-days','book-open','layers'][i%3])+h(title)+I('arrow-up-right'),'',title)).join('')
  el.innerHTML='<div class="pane assistantPage'+(current?' answering':'')+'">'+(current?result(current):intro)+
   (kind===4?'<div class="graphContext">'+I('network')+'<span class="cut">'+h(scope.title)+' · '+scope.ids.length+' 项'+(scope.from||scope.to?'　'+dateLabel(scope.from)+' — '+dateLabel(scope.to):'')+'</span>'+btn('clearScope','清除范围','inkBtn')+'</div>':'')+
   '<div class="askField compose"><textarea id="question" aria-label="向记录提问" placeholder="'+(current?'继续追问，或输入新问题…':'问问我的记录…')+'" maxlength="500">'+h(agentText)+'</textarea>'+
   '<div class="composeBottom"><label class="scope">'+I('layers')+'<span>'+options[kind]+'</span>'+I('chevron-down')+'<select aria-label="检索范围">'+
    options.map((t,i)=>'<option value="'+i+'"'+(i===kind?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
   (sandbox?'':btn('brainPreview',I('sparkles')+'预览模型提问','remoteAsk'))+
   '<button title="本机查找 · Enter" aria-label="本机查找" class="sendAsk" data-action="ask">'+I('arrow-up')+'</button></div></div>'+
   (!sandbox&&db.agent?.model?'<label class="modelCheck"><input type="checkbox" id="model"> 摘编时调用本机 Ollama</label>':'')+
   (!current&&prompts?'<div class="ideaList"><strong>试试这样问</strong>'+prompts+'</div>':'')+
   '<div class="askPrivacy">'+I('shield-check')+(sandbox?'仅检索本机示例资料':'默认在本机查找。外发前可逐句核对并授权。')+'</div></div>'
  const input=$('#question')
  input.oninput=()=>{agentText=input.value}
  input.onkeydown=e=>{
   if(e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229)return
   e.preventDefault();runAgent(agentText).catch(report)
  }
  el.querySelector('.scope select').onchange=e=>{
   const i=Number(e.target.value),records=[db.notes.m,db.works,db.notes.q][i-1]
   scope=i?{category:i,title:types[i],ids:records.filter(x=>i!==3||x.done).map(x=>'nwq'[i-1]+x.id)}:null
   lastIds=[];draw();$('#question').focus()
  }
  const draft=$('#agentDraft')
  if(draft)draft.oninput=()=>{current.draft=draft.value}
 }
 function choose(m){
  current=m;detail=null;expanded=false;generating=!!m?.draft
  lastIds=m?.sources.map(x=>x.id)||[]
  if(page==='agent')draw()
 }
 function latest(){choose(chat.at(-1))}
 async function handle(key,el){
  const id=el.dataset.value,i=Number(id)
  switch(key){
   case 'newAsk':agentText='';choose(null);$('#question').focus();break
   case 'turn':
    if(!chat[i])return
    scope=chat[i].range||null
    choose(chat[i]);break
   case 'excerptToggle':
    detail=detail===i?null:i
    for(const [j,row] of all('.evidenceRow').entries()){
     const open=detail===j
     row.firstElementChild.setAttribute('aria-expanded',String(open));row.querySelector('p').classList.toggle('brief',!open)
     row.querySelector('.backToNote')?.remove()
     if(open)row.insertAdjacentHTML('beforeend',btn("source",I('file-text')+'核对原文'+I('arrow-up-right'),'backToNote',sourceId(current.sources[j])))
    }
    break
   case 'expandEvidence':expanded=!expanded;mount($('#screen'));break
   case 'arrange':
    current.draft||=current.sources.slice(0,12).map((x,j)=>(x.excerpt||x.label)+' ['+(j+1)+']').join('\n\n')
    generating=true;mount($('#screen'));$('#agentDraft').focus();break
   case 'cancelArrange':generating=false;mount($('#screen'));break
   case 'questionPreview':
    if(current.range!==(scope||null))throw Error('检索范围已变化，请重新检索后再预览。')
    agentText=current.text;$('#question').value=agentText;await brainAction('brainPreview');break
   case 'idea':await runAgent(id);break
   case 'keepDraft':{
    const m=chat[i],text=m?.draft?.trim()
    if(sandbox||!text||m!==current)return
    if(text.length>26000)throw Error('请将摘编控制在 26000 字以内。')
    const prior=writing
    await changeFile('newFile')
    if(prior===writing||access.locked||writing.seq||writing.note)return
    writing.title=m.text.slice(0,120);writing.noAnalysis=true
    recordText=text+'\n\n来源\n'+m.sources.slice(0,12).map((x,j)=>'['+(j+1)+'] '+x.label.slice(0,100)).join('\n')
    markChange();if(page==='records')redrawEditor()
    if(await persist('draft')){generating=false;notice('已存为私密草稿，本篇不交给模型')}
    break
   }
  }
  if(FolioStudio.compact()&&(key==='newAsk'||key==='turn'))FolioStudio.setSide(false)
 }
 return {handle,sidebar,mount,latest}
})()
