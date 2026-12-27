// Private controls. The server owns credentials, task state and all evidence.
let brainTimer,brainSheet,brainSerial=0;
const brainSend=(op,fields={})=>send("brain",{op,...fields});
const brainFor=(s,id)=>s.edges.filter(e=>e.left.id===id||e.right.id===id);
const brainTitle=id=>db.notes.m.find(n=>n.id===id)?.title||nodeFor("n"+id)?.title||"原记录";
function brainStrip(first){
 if(first)return '<small class="localOnly">仅保存在本机</small>';
 return '<div id="brainLine"><span role="status" aria-live="polite">正在核对本库设置…</span></div>';
}
function brainSync(s){
 if(!s.edges||s.revision!==db.rev)return;
 const existing=db.graph.edges.filter(e=>e.kind!=="inferred");
 const changed=db.graph.edges.filter(e=>e.kind==="inferred").map(e=>e.id).join()!==s.edges.map(e=>e.id).join();
 db.graph.edges=existing.concat(s.edges);
 db.analysisExcluded=s.excluded;
 if(changed&&page==="graph"&&graph)draw();
}
async function brainRecord(){
 const el=$("#brainLine"),e=writing;
 if(!db||sandbox||!el||!e)return;
 clearTimeout(brainTimer);
 try{
  const s=await brainSend(e.note?"detail":"state",{note:e.note,brief:true});
  if(!el.isConnected||e!==writing||access.locked||e.note&&s.note!==e.note)return;
  brainSync(s);
  const count=brainFor(s,e.note).length,excluded=s.excluded.includes(e.note)||e.noAnalysis;
  const state=s.restricted?"标题或正文已禁发 · 仅本机查看":excluded?"本篇不交给模型":s.busy?(s.localAuto?"正在本机核对语义":s.progress?.pending?"本批已发送 "+s.progress.sent+" 对 · 等待回复":"已保存 · 正在核对片段"):s.review?"本机初筛 · API 复核已开启":s.auto?"外部自动关联已开启":s.localAuto?"本机自动关联已开启":s.paused?"自动关联已暂停":s.configured?"仅本地检索 · 未开启自动关联":"仅本地检索 · 未配置模型";
  const action=count?"推断 "+count+" · 核对":s.auto&&s.result?.retry?"查看与重试":"关联与隐私";
  const html='<span role="status" aria-live="polite">'+h(state)+'</span>'+
    btn("brainDetail",action)+(s.auto?btn("brainPause","暂停本库"):"")+
    (s.auto&&!s.busy&&s.result&&(s.result.retry||s.result.batch?.sent||s.sensitive||/不足|无法|未发现|跳过|未发送|中断|上限/.test(s.result.text))?'<small>'+h(s.result.text)+'</small>':"");
  if(el.dataset.markup!==html){
   const focus=el.contains(document.activeElement)?document.activeElement.dataset.action:"";
   el.innerHTML=html;el.dataset.markup=html;
   if(focus)(el.querySelector('[data-action="'+focus+'"]')||$("#saveHint"))?.focus({preventScroll:true});
  }
  if(s.busy||s.auto)brainTimer=setTimeout(()=>{if(el.isConnected&&!document.hidden)brainRecord()},s.busy?1200:8500);
 }catch{
  if(el.isConnected&&!access.locked)el.innerHTML='<span>暂时无法核对本库设置</span>'+btn("brainRefresh","重查");
 }
}
function brainMap(el){
 const bar=el.querySelector(".fg-tools");
 if(!bar)return;
 const b=document.createElement("button");
 b.className="mapPrivacy";b.type="button";b.textContent="AI";
 b.setAttribute("aria-label","AI 推断与授权");b.title="AI 推断与授权";
 bar.append(b);
 b.onclick=()=>brainAction(b.dataset.pause?"brainPause":"brainSettings").catch(report);
 const refresh=async()=>{
  if(!b.isConnected||access.locked)return;
  try{
   const s=await brainSend("state");
   if(!b.isConnected)return;
   brainSync(s);
   if(!b.isConnected)return;
   b.dataset.pause=s.auto?"yes":"";
   b.textContent=s.auto?"暂停 AI":"AI";
   b.title=s.auto?"暂停本库自动关联":"AI 推断与授权";b.setAttribute("aria-label",b.title);
  }catch{b.textContent="设置"}
  if(b.isConnected)brainTimer=setTimeout(refresh,6500);
 };
 refresh();
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&document.querySelector("#brainLine"))brainRecord()});
function brainOpen(title,content,s){
 const serial=++brainSerial;
 const home=brainSheet?.home||{el:document.activeElement,page,epoch:access.epoch,
   top:document.querySelector(".fg-scroll")?.scrollTop||0};
 brainSheet={s,serial,home};
 popup(title,'<section class="brainSheet">'+content+'</section>');
 const panel=box.querySelector('.brainSheet');
 const head=box.querySelector("h2");head.tabIndex=-1;head.focus({preventScroll:true});
 box.addEventListener("close",function done(){
  const key=panel.querySelector("#apiSecret");if(key)key.value="";
  if(brainSheet?.serial===serial){
   if(brainSheet.question&&!brainSheet.finished&&!access.locked)brainSend("cancel",{grant:s.grant,token:brainSheet.question.token}).catch(()=>{});
   brainSheet=null;
   requestAnimationFrame(()=>{
    if(access.locked||home.epoch!==access.epoch||home.page!==page||brainSerial!==serial||box.open)return;
    const pane=document.querySelector(".fg-scroll");
    if(pane)pane.scrollTop=home.top;
    const target=home.el?.isConnected&&home.el!==document.body&&home.el.getClientRects().length?
     home.el:document.querySelector('.fg-head strong,.mapPrivacy,#brainLine [data-action=brainDetail],#quick,#question,[data-action=brainSettings]');
    (target||document.querySelector(".rail .active"))?.focus({preventScroll:true});
   });
  }
 },{once:true});
}
function brainMode(s){
 return s.review?"本机初筛 · API 复核":s.auto?"外部自动关联":s.localAuto?"本机自动关联":s.paused?"自动关联已暂停":"自动关联未开启";
}
async function brainProfileStatus(){
 const line=$("#profileModelState");
 if(!line||sandbox||access.locked)return;
 const epoch=access.epoch;
 try{
  const s=await brainSend("state");
  if(line.isConnected&&access.verify(epoch))line.textContent=brainMode(s)+" · "+
    (s.configured?s.providers[s.provider].name+" / "+s.model:"未配置 API");
 }catch{if(line.isConnected)line.textContent="打开设置查看本库状态"}
}
function brainSettings(s){
 brainOpen("自动关联",'<p class="brainFlag">'+h(brainMode(s))+'</p>'+
  '<section class="brainOption"><h3>只在本机处理</h3>'+
  '<p>正式笔记保存后，先用本机小模型找相关原句。证据有歧义时才加载深度推断模型，空闲 90 秒后释放。无需 API，原文和向量留在本机。</p>'+
  (s.auto?btn("brainPause","暂停外部自动关联"):btn("brainLocal",s.localAuto?"关闭本机自动关联":"开启本机自动关联","black"))+'</section>'+
  '<section class="brainOption"><h3>大模型 API</h3><p>'+
  (s.configured?h(s.providers[s.provider].name)+" · "+h(s.model):"连接 OpenAI、DeepSeek 或阿里云百炼。")+
  ' 可选用 API 复核疑难关联，也可仅在助手中逐次预览提问。</p>'+
  btn("brainApi",s.configured?"管理 API 与授权 →":"配置大模型 API →")+'</section>'+
  '<small>私密草稿和排除的记录不参与。推断可能有误，可从图谱查看原句或撤销。关闭自动关联不会删除已有推断。</small>',s);
}
function brainApi(s){
 const dest=s.providers[s.provider],configured=s.configured;
 const setup='<p>选择服务商，填入支持 JSON 的聊天模型 ID 和 API Key。保存配置不会发送笔记，也不会开启自动关联。</p>'+
  '<label>服务商<select id="apiProvider">'+Object.entries(s.providers).map(([v,p])=>'<option value="'+h(v)+'">'+h(p.name)+'</option>').join("")+'</select></label>'+
  '<small id="apiHost"></small><label>模型 ID<input id="apiModel" maxlength="80" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="填入服务商提供的模型 ID"></label>'+
  '<label>API Key<input id="apiSecret" type="password" autocomplete="off" maxlength="400" spellcheck="false" placeholder="粘贴密钥，仅保留在本次会话"></label>'+
  '<div class="brainRow">'+btn("brainConfigure","保存本次配置","black")+btn("brainSettings","自动关联设置")+'</div>';
 const controls=configured?'<section class="brainOption"><h3>'+h(dest.name)+' · '+h(s.model)+'</h3><small>'+h(dest.url)+'</small>'+
  '<div class="brainRow">'+btn("brainTest","测试连接")+btn("brainChange","更换配置")+btn("brainForget","撤权并清除密钥")+'</div>'+
  '<small id="apiTestResult" role="status">测试只发送固定短句，可能计费。</small></section>'+
  '<section class="brainOption"><h3>本机初筛 · API 复核</h3><p>保存后先在本机判断。明确的关联直接写入图谱，只将难以判断且通过隐私检查的原句交给 '+h(dest.name)+'。如果初筛不可用，停止处理。</p>'+
  (s.auto?btn("brainPause","暂停本库自动关联","black")+(s.review?"":"<small>当前使用外部自动关联。暂停后可以切换。</small>"):
   btn("brainReview",s.localAuto?"切换到 API 复核":"开启 API 复核","black"))+
  '</section><p>外部服务可能计费或留存片段。每次正式保存最多 3 对，每端最多 220 字，密钥、标题、图片、草稿和排除篇目不作为分析内容发送。可在记录或图谱暂停。</p>'+
  '<details><summary>其他方式与用量限制</summary><p>不使用本机语义模型时，可仅靠本地关键词选段，让 API 判断所有合格候选。此模式可能增加用量。</p>'+
  (!s.auto&&!s.localAuto?btn("brainAllow","仅用 API 判断候选"):'<small>切换前请先关闭当前自动关联。</small>')+
  '<p>全库每分钟最多 24 次请求，含提问和测试。失败后仅手动重试，同一版本对最多实发 3 次。敏感记录请整篇排除，已经发出的片段无法撤回。</p></details>'+
  '<p>在「助手」中可逐次预览提问及原句，提问授权与自动关联分开。</p>'+btn("brainSettings","返回自动关联设置"):"";
 brainOpen("大模型 API",'<p class="brainFlag">'+h(brainMode(s))+'</p>'+(configured?controls:setup)+
  '<p class="brainKeyHint">密钥仅在本机服务内存中保留，退出、重启或 12 小时后失效。</p>',s);
 if(!configured){
  const provider=$("#apiProvider");
  const update=()=>{
   $("#apiHost").textContent=s.providers[provider.value].url+(provider.value==="qwen"?" · 北京地域":"");
   $("#apiModel").value="";$("#apiModel").placeholder="填写可用的非思考聊天模型 ID";$("#apiSecret").value="";
  };
  provider.onchange=update;update();
 }
}
function brainQuotes(e,current){
 const proof=p=>e.support?.[p===e.left?0:1];
 const source=p=>{
  const n=db.notes.m.find(n=>n.id===p.id);
  const label=n?.title||"未命名记录";
  const date=p.time||(n?.timestamp?new Date(n.timestamp).toLocaleDateString("zh-CN"):"原句未注明时间");
  return '<section class="brainQuote"><div class="evidenceHead">'+(current===p.id?'<span class="currentNote">当前篇</span>':'')+
   '<b title="'+h(label)+'">'+h(label)+'</b><small>'+h(date)+'</small></div>'+
   '<blockquote>'+h(proof(p)?.quote||p.text)+'</blockquote>'+
   '<div class="brainRow">'+btn("original","查看原文 ↗","","evidence:"+e.id+":"+(p===e.left?"left":"right"))+btn("locate","图谱定位","","n"+p.id)+'</div></section>';
 };
 const refs="n"+e.left.id===e.source?[e.left,e.right]:[e.right,e.left];
 const maker=({local:"本机",openai:"OpenAI",qwen:"百炼",deepseek:"DeepSeek"})[e.origin?.provider];
 const provenance=maker&&e.origin.model?"生成时 · "+maker+" / "+e.origin.model:"生成来源未记录";
 return '<article class="brainEvidence"><div class="evidenceHead"><b>'+h(e.label.replace(/^AI 推断 · /,""))+' · 待核对</b>'+btn("brainUndo","撤销推断","",e.id)+'</div>'+
  '<p>'+h(e.reason)+'</p>'+refs.map(source).join("")+
  '<small class="generated">'+h(provenance)+'</small>'+
  '<details><summary>核对详情</summary><small>生成于 '+h(new Date(e.created).toLocaleString("zh-CN"))+' · '+h(e.object)+' / '+h(e.issue)+'</small>'+
  refs.map(p=>{
    const k=proof(p),pos=k?.start??p.start;
    return '<p><small>'+h(brainTitle(p.id))+' · 第 '+(pos+1)+'–'+(pos+(k?.quote||p.text).length)+' 位 · 版本 '+h(p.version.slice(0,10))+
      (k?.state?'<br>'+h([k.object,k.issue,k.scope,k.state,k.exit].filter(Boolean).join(" / ")):"")+'</small></p>';
  }).join("")+
  '<small>推断只供回查，不作为助手事实。撤销不影响原文和手动引用。</small></details></article>';
}
function brainWhich(id){
 const n=db.notes.m.find(n=>n.id===id);
 if(!n)throw Error("原记录已变化，请刷新后核对。");
 return "《"+(n.title||"未命名记录")+"》 · "+(n.folder||"未分类")+"\n"+n.text.slice(0,45)+(n.text.length>45?"…":"");
}

function brainDetail(s){
 const e=writing,edges=brainFor(s,e.note),excluded=s.excluded.includes(e.note);
 const related=(s.matching||[]).filter(id=>!edges.some(x=>x.left.id===id||x.right.id===id));
 const local=related.length?'<hr><h3>本地相似 · 未连线</h3>'+related.map(id=>btn("original",h(brainTitle(id))+" ↗","localMatch","n"+id)).join(""):"";
 const summary=s.restricted?"标题或正文标明禁发，本篇只留在本机，不交给模型。":excluded?"本篇已排除，不交给外部或本机模型。":s.busy?"已保存，正在核对必要片段。":s.localAuto?s.result?.text||"保存新内容后自动在本机核对语义。":s.paused?"外部自动关联已暂停，不会自动补发。":s.result?.text||(!s.auto?"未授权自动分析，保存时不会发送。":"正式保存后，有相关资料时自动分析。");
 const bound=edges.find(edge=>edge.support?.length===2);
 const quote=bound?.support[bound.left.id===s.note?0:1];
 const canRun=s.note&&s.formal&&s.auto&&!excluded&&!s.busy;
 brainOpen(edges.length?"这两篇为什么有关":"关联与隐私",edges.map(x=>brainQuotes(x,e.note)).join("")+
  '<div class="brainControl"><small>'+h(s.review?"本机初筛 · API 复核 · 查看不发送":s.auto?"本库已开启外部自动关联 · 查看不发送":s.localAuto?"已开启本机自动关联":"本机检索 · 查看不发送")+'</small>'+
  (!edges.length||s.result?.batch?.unsent||s.result?.retry||s.busy||s.sensitive?'<p>'+h(summary)+'</p>':"")+
  (s.sensitive&&!summary.includes("敏感")?'<small>已跳过疑似敏感内容。自动识别有限，敏感记录请整篇排除。</small>':"")+
  '<div class="brainRow">'+btn("brainSettings","自动关联设置")+(!s.auto&&s.note&&s.formal&&!excluded&&!s.busy?btn("brainRunLocal","本机分析本篇"):"")+(s.auto?btn("brainPause","暂停本库"):"")+
  (s.note?btn("brainExclude",(excluded?"允许当前篇":"排除当前篇")+"《"+h(brainTitle(s.note).slice(0,20))+"》"):"")+'</div>'+
  (quote&&!excluded?'<small class="currentProof">当前篇 · '+h(quote.quote.slice(0,38))+(quote.quote.length>38?"…":"")+'</small>':"")+
  (!e.note?'<label class="brainCheck"><input type="checkbox" id="privateOnly"'+(e.noAnalysis?' checked':'')+'> 本篇不交给模型</label>':"")+
  (canRun?(s.result?.retry?btn("brainRetry","仅重试原范围","black"):"")+
   '<details><summary>另行分析正式版</summary><p>重新筛选本篇完整正文与同库可用记录，最多发送三对原句，可能另外收费。不会恢复已撤销的同版推断。</p>'+btn("brainAnalyze","核对范围与费用")+'</details>':"")+
   '</div>'+local,s);
 if($("#privateOnly"))$("#privateOnly").onchange=ev=>{
  if(e!==writing)return;
  e.noAnalysis=ev.target.checked;markChange();brainRecord();
 };
}

async function brainAction(a,id){
 if(!db||sandbox||access.locked)return;
 const ticket=access.epoch,editor=writing,entry=brainSheet,s=entry?.s;
 const grant=s?.grant,serial=brainSerial,place=page;
 const live=()=>access.verify(ticket)&&serial===brainSerial&&place===page&&editor===writing;
 const action=async(op,data={})=>{
  const res=await brainSend(op,{grant,...data});
  if(!live())return;
  brainSync(res);return res;
 };
 if(a==="brainRefresh")return brainRecord();
 if(a==="brainLocal"||a==="brainRunLocal"){
  const run=a==="brainRunLocal";
  if ((run || !s.localAuto) && typeof ZhiyeModels!=="undefined") {
    if (!await ZhiyeModels.ensure() || !live()) return;
  }
  const updated=run?await action("localRun",{note:s.note,version:s.version,confirm:true}):await action("localMode",{enabled:!s.localAuto,confirm:true});
  if(!updated)return;
  box.close();if(page==="records")brainRecord();if(page==="profile")brainProfileStatus();
  notice(run?updated.summary:(updated.localAuto?"已开启本机自动关联":"已关闭本机自动关联"));return;
 }
 if(a==="brainChange"){
  if(!confirm("更换将立即停止本库当前授权并清除旧密钥。已发送的片段无法收回。继续吗？"))return;
  const cleared=await action("forget");if(cleared){brainApi(cleared);if(page==="profile")brainProfileStatus();if(page==="records")brainRecord()}
  return;
 }
 if(a==="brainApi"||a==="brainSettings"||a==="brainEvidence"||a==="brainDetail"||a==="brainPreview"){
  const view=await action(a==="brainDetail"&&editor?.note?"detail":"state",{note:editor?.note});
  if(!view)return;
  if(a==="brainApi")return brainApi(view);
  if(a==="brainSettings")return brainSettings(view);
  if(a==="brainDetail")return brainDetail(view);
  if(a==="brainEvidence"){
   if(view.revision!==db.rev)throw Error("原文版本有变化，请刷新后查看。");
   const edge=view.edges.find(e=>e.id===id);
   if(!edge)throw Error("推断依据已变化，请重新打开。");
   return brainOpen("这两篇为什么有关",brainQuotes(edge)+(view.auto?btn("brainPause","暂停本库"):""),view);
  }
  if(!view.configured)return brainApi(view);
  const input=agentText.trim();
  if(!input){$("#question").focus();notice("请先写下要问的问题");return}
  const question=await action("preview",{grant:view.grant,text:input,scope});
  if(!question||agentText.trim()!==input)return;
  brainOpen("仅授权本次提问",'<p>'+h(view.providers[view.provider].name)+' · '+h(view.model)+' 可能按用量计费并留存片段。本次也计入本库每 60 秒 24 次的上限。只发送下方问题和勾选的原句，无法收回。不会更改自动关联设置。</p>'+(question.incomplete?'<small>已跳过更正或含义不完整的片段，请回看原文。</small>':"")+(question.skipped?'<small>已跳过疑似敏感内容，发送前请再核对。</small>':"")+
   '<h3>'+h(input)+'</h3>'+
   (question.parts.map((p,i)=>'<label class="brainCheck"><input type="checkbox" checked value="'+i+'"><span>'+h(p.text)+'</span></label>').join("")||'<p>没有适合发送的原句，请换个问题或用本地检索。</p>')+
   '<div class="brainRow">'+(question.parts.length?btn("brainAnswer","确认本次发送","black"):"")+btn("close","取消")+'</div>',view);
  brainSheet.question=question;brainSheet.scope=scope;
  return;
 }
 if(a==="brainAnswer"){
  const q=entry.question,button=$('[data-action=brainAnswer]');
  if(!button||button.disabled)return;
  const indices=all(".brainSheet input:checked").map(x=>Number(x.value));
  if(!indices.length)throw Error("请选择原句，或取消本次提问。");
  button.disabled=true;button.textContent="等待回复…";
  all(".brainSheet input").forEach(x=>x.disabled=true);
  let res;
  try{res=await action("answer",{token:q.token,indices,confirm:true})}
  catch(err){if(box.open&&brainSheet===entry){button.textContent="已停止，请重开预览";throw err}return}
  if(!res||brainSheet!==entry||!box.open||scope!==entry.scope||res.grant!==grant)return;
  const check=await action("state");
  if(!check||check.grant!==grant||check.revision!==db.rev||brainSheet!==entry||!box.open||scope!==entry.scope)return;
  const sources=res.sources.map(x=>({id:"n"+x.id,label:brainTitle(x.id),excerpt:x.text,proof:x}));
  entry.finished=true;box.close();
  chat.push({text:q.text,mode:"模型答复 · "+s.providers[s.provider].name+" / "+s.model,remoteAnswer:res.answer,total:sources.length,sources});
  agentText="";agentPage($("#screen"));return;
 }
 let result;
 if(a==="brainTest"){
  const button=$('[data-action="brainTest"]'),info=$("#apiTestResult");
  if(!button||button.disabled||!info)return;
  button.disabled=true;info.textContent="正在验证连接…";
  try{
   const checked=await action("testConnection",{confirm:true});
   if(checked&&info.isConnected)info.textContent="连接正常 · 已收到有效 JSON 回复。";
  }catch(err){if(info.isConnected)info.textContent=err.message}
  finally{button.disabled=false}
  return;
 }
 if(a==="brainConfigure"){
  const secret=$("#apiSecret"),key=secret.value.trim();
  if(!$("#apiModel").value.trim()||!key)throw Error("请填写模型 ID 和 API Key。");
  secret.value="";
  result=await action("configure",{provider:$("#apiProvider").value,model:$("#apiModel").value.trim(),key});
 }else if(a==="brainAllow"||a==="brainReview"){
  const review=a==="brainReview";
  if(!confirm((review?"本机初筛后，仅发送需要复核的原句。":"仅用关键词初筛，所有合格候选都可能外发。")+
   (s.localAuto?"当前本机自动关联将关闭，暂停复核后不会自动恢复。":"")+
   "\n\n接收方为 "+s.providers[s.provider].name+" / "+s.model+"。每次正式保存最多发送 3 对原句，每端最多 220 字。服务商可能计费并留存片段，发送后无法撤回。请排除私密记录。确认开启？"))return;
  if(review&&typeof ZhiyeModels!=="undefined"&&(!await ZhiyeModels.ensure()||!live()||!box.open||brainSheet!==entry))return;
  result=await action("allow",{confirm:true,mode:review?"review":"external",switchLocal:s.localAuto,provider:s.provider,model:s.model});
 }else if(a==="brainPause"){
  const now=await action("state");if(!now)return;
  if(!now.auto)return brainSettings(now);
  result=await action("pause",{grant:now.grant});
 }else if(a==="brainForget")result=await action("forget");
 else if(a==="brainExclude"){
  const exclude=!s.excluded.includes(s.note);
  if(!confirm(brainWhich(s.note)+"\n\n"+(exclude?"排除此篇并移除相关推断？已发送的片段无法收回。":"允许此篇参与后续分析和提问？不会补发旧任务。")))return;
  result=await action("exclude",{note:s.note,version:s.version,permission:s.permission,exclude});
  if(result&&editor.note===s.note)editor.noAnalysis=exclude;
  }else if(a==="brainRetry"||a==="brainAnalyze"){
  const whole=a==="brainAnalyze";
  const explain=whole?"重新筛选本篇全文，最多发送三对原句。不会恢复已撤销的同版推断。":s.result?.local?(s.result.batch?.sent?"上批部分请求已发送，可能产生费用。":"上批在本机被拦截。")+"只发送原范围内未完成的片段。":"只重试原范围未完成的片段，不重新检索。上次可能已计费。";
  if(!confirm(explain+"接收方为 "+s.providers[s.provider].name+" / "+s.model+"，可能另行收费并保留片段，无法收回。继续吗？"))return;
  result=await action(whole?"analyze":"retry",{note:s.note,version:s.version,confirm:true,whole});
 }else if(a==="brainUndo"){
  if(!confirm("撤销这条推断？两个来源版本不变时，不会重新建立。"))return;
  result=await action("undo",{edge:id});
 }
 if(!result)return;
 if(page==="profile")brainProfileStatus();
 if(["brainConfigure","brainAllow","brainReview","brainForget"].includes(a))brainApi(result);
 else{
  box.close();notice(a==="brainPause"?"已暂停本库，已发片段无法收回":a==="brainUndo"?"已撤销推断，保留原文":(a==="brainRetry"||a==="brainAnalyze")?"已请求分析，请查看本篇状态":"参与范围已更新");
 }
 if(page==="records")brainRecord();
 if(page==="graph"&&a==="brainPause")draw();
}

