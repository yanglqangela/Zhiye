"use strict";
// Setup fields live only in this dialog. The local service owns the connection.
// No local storage, vendor favicons, remote scripts or keys in generated markup.
function brainApi(s,edit=false){
 const connected=s.configured&&!edit, dest=s.providers[s.provider];
 const icon=(n,size=16)=>zIcon(n,size);
 const badge=id=>'<span aria-hidden="true" class="vendorIcon v-'+id+'">'+
   ({openai:"AI",deepseek:"D",qwen:"千",siliconflow:"S",openrouter:"R"})[id]+'</span>';
 const mark=id=>id==="custom"?'<span class="vendorIcon">'+icon("globe",18)+'</span>':badge(id);
 const keyHint='<span class="apiLifetime">'+icon("lock-keyhole",14)+'密钥仅存本机内存，退出、重启或 12 小时后失效</span>';
 const active=s.provider||"openai";
 const panel=connected?(
  '<div class="apiIdentity">'+mark(s.provider)+'<div><h3>'+h(dest.name)+'</h3><span>'+h(s.model)+'</span></div>'+
  '<span id="connectionStatus" class="apiStatus" data-ready="'+!!s.tested+'">'+(s.tested?'已验证':'未测试')+'</span></div>'+
  '<div class="apiAddress">'+icon("globe",15)+h(dest.url)+'</div>'+
  '<div class="apiTools">'+btn("brainTest",icon("refresh-cw")+"测试连接","apiOutline")+btn("brainChange",icon("pencil")+"编辑配置","apiOutline")+
   btn("brainForget","清除密钥","apiRemove")+'</div><small id="apiTestResult" role="status">测试只发送固定短句，可能计费。</small>'+
  '<section class="apiUsage"><div class="apiBetween"><h3>自动关联</h3><span>'+h(brainMode(s))+'</span></div>'+
  '<p>'+(s.auto&&!s.review?'使用关键词在本机选段，由 API 判断合格候选。':'先在本机判断，仅将需要复核且通过隐私检查的原句交给 '+h(dest.name)+'。')+'</p>'+
  '<small>每次保存最多 3 对原句，每端最多 220 字。服务商可能计费并保留片段。</small>'+
  '<div class="apiTools">'+(s.auto?btn("brainPause","暂停自动关联","apiOutline"):btn("brainReview",s.localAuto?"切换到 API 复核":"开启 API 复核","black"))+
  btn("brainSettings","关联设置"+icon("chevron-right",14))+'</div></section>'+
  '<details class="apiLimits"><summary>其他方式与用量限制</summary><p>助手提问单独预览授权。标题、图片、草稿和排除篇目不参与外发。已经发送的原句无法收回。</p>'+
  '<p>每分钟最多 24 次模型调用，含提问与测试。同一版本对最多发送 3 次，失败后需手动重试。</p>'+
  (!s.auto&&!s.localAuto?'<p>也可以只用关键词初筛，由 API 判断全部合格候选，用量可能更高。</p>'+btn("brainAllow","仅用 API 判断候选","apiOutline"):'<p>若要仅由 API 判断候选，请先暂停或关闭当前自动关联。</p>')+
  '</details><footer>'+keyHint+'</footer>'
 ):(
  '<div class="apiSetup"><div class="apiVendors" role="group" aria-label="服务商"><small>选择服务商</small>'+
  Object.entries(s.providers).map(([id,p])=>'<button type="button" data-vendor="'+h(id)+'" aria-pressed="'+(active===id)+'">'+mark(id)+
    '<span>'+(id==="custom"?'自定义':h(p.name))+'</span>'+icon("check",14)+'</button>').join("")+
  '</div><div class="apiFields"><div id="apiTarget"><h3></h3><small id="apiHost"></small></div>'+
  '<div id="customHost" hidden><label for="apiBase">接口地址 <small>Base URL</small></label>'+
  '<input id="apiBase" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://api.example.com/v1" maxlength="350">'+
  '<small>支持 OpenAI 兼容的公网 HTTPS 接口。</small></div>'+
  '<label for="apiSecret">API Key</label><div class="apiInput">'+icon("key-round",17)+
  '<input id="apiSecret" type="password" autocomplete="off" autocapitalize="off" maxlength="400" spellcheck="false" placeholder="粘贴服务商密钥">'+
  '<button type="button" id="keyReveal" aria-label="显示密钥" aria-pressed="false">'+icon("eye")+'</button></div>'+
  '<div class="apiBetween modelLabel"><label for="apiModel">聊天模型</label>'+
  '<button type="button" id="getModels">'+icon("refresh-cw",14)+'获取模型</button></div>'+
  '<div class="apiInput">'+icon("search")+'<input id="apiModel" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="apiList" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="140" placeholder="选择或手动输入模型 ID">'+
  '<button type="button" id="expandModels" aria-label="展开模型列表">'+icon("chevron-down")+'</button></div>'+
  '<div id="apiList" role="listbox" aria-label="模型列表" hidden></div><small id="catalogState" role="status"></small>'+
  '<label class="autoCatalog"><input id="autoModels" type="checkbox">自动获取模型</label>'+
  '<small id="apiScope"></small></div></div>'+
  '<footer>'+keyHint+'<div>'+(edit?btn("brainCancelChange","取消","apiOutline"):btn("brainSettings","关联设置"))+
  btn("brainConfigure",edit?"保存修改":"保存配置","black")+'</div></footer>'
 );
 brainOpen("大模型 API",panel,s);
 box.className="apiPanel "+(connected?"connectionView":"connectionEdit");
 const header=box.querySelector(":scope > .flex");
 header.querySelector("h2").insertAdjacentHTML("afterbegin",icon("bot",21));
 const close=header.querySelector("button");
 close.innerHTML=icon("x",19);close.setAttribute("aria-label","关闭");
 const sheet=brainSheet;
 sheet.connection=true;
 if(connected)return;
 const key=$("#apiSecret"),base=$("#apiBase"),model=$("#apiModel"),list=$("#apiList"),status=$("#catalogState");
 const reveal=$("#keyReveal"),refresh=$("#getModels"),auto=$("#autoModels");
 const hint=$("#apiScope"),alert=box.querySelector('[role="alert"]');
 let provider=active,models=[],serial=0,highlight=-1,busy=false,timer;
 const current=()=>box.open&&sheet===brainSheet&&model.isConnected&&!access.locked;
 const reuse=()=>edit&&s.provider===provider&&!key.value&&(provider!=="custom"||base.value.trim()===savedBase());
 function savedBase(){
  return s.provider==="custom"?(new URL(dest.baseURL).pathname==="/"?dest.url:dest.baseURL):"";
 }
 function fields(){
  return {provider,...(provider==="custom"?{baseURL:base.value.trim()}:{}),
   ...(reuse()?{reuseKey:true}:{key:key.value.trim()})};
 }
 function hideList(){
  highlight=-1;list.hidden=true;model.setAttribute("aria-expanded","false");
  model.removeAttribute("aria-activedescendant");
 }
 function invalidate(){
  serial++;clearTimeout(timer);models=[];hideList();list.replaceChildren();status.textContent="";
  refresh.disabled=busy;refresh.removeAttribute("aria-busy");alert.textContent="";
 }
 function selectVendor(id,initial=false){
  if(!initial&&(id===provider||busy))return;
  invalidate();provider=id;
  for(const v of all("#box [data-vendor]"))v.setAttribute("aria-pressed",String(v.dataset.vendor===id));
  key.value="";mask(true);model.value=initial&&edit?s.model:"";
  base.value=id==="custom"?savedBase():"";
  $("#customHost").hidden=id!=="custom";
  $("#apiTarget").hidden=id==="custom";
  $("#apiTarget h3").textContent=s.providers[id].name;
  $("#apiHost").textContent=id==="custom"?"":s.providers[id].url.replace(/\/chat\/completions$/,"")+(id==="qwen"?" · 北京":"");
  auto.checked=id!=="custom";
  explain();
 }
 function explain(){
  key.placeholder=reuse()?"留空沿用当前密钥":"粘贴服务商密钥";
  hint.textContent=(auto.checked?"粘贴或填完密钥后，":"点击获取时，")+"仅向所选接口发送密钥，不含笔记。"+
    (s.auto?"修改配置会暂停原授权。":"保存不会开启自动关联。");
 }
 function mask(hidden){
  key.type=hidden?"password":"text";
  reveal.innerHTML=icon(hidden?"eye":"eye-off");
  reveal.setAttribute("aria-label",hidden?"显示密钥":"隐藏密钥");
  reveal.setAttribute("aria-pressed",String(!hidden));
 }
 function showChoices(allItems=false){
  if(!models.length)return hideList();
  const q=allItems?"":model.value.trim().toLowerCase();
  const matches=models.filter(id=>id.toLowerCase().includes(q));
  if(!matches.length){hideList();status.textContent="没有匹配项，仍可使用手填的模型 ID。";return}
  status.textContent=matches.length+" 个候选 · 请选择支持 JSON 的聊天模型";
  list.innerHTML=matches.map((id,i)=>'<button type="button" role="option" tabindex="-1" id="apiChoice'+i+'" aria-selected="'+(model.value===id)+'">'+h(id)+'</button>').join("");
  list.hidden=false;list.scrollTop=0;highlight=-1;model.setAttribute("aria-expanded","true");
  model.removeAttribute("aria-activedescendant");
 }
 function selectOption(option){
  model.value=option.textContent;hideList();model.focus();status.textContent="已选择 · 可在保存后测试连接";
 }
 async function fetchModels(automatic=false){
  clearTimeout(timer);
  if(!current()||refresh.disabled||busy)return;
  const args=fields();
  if(provider==="custom"&&!args.baseURL){if(!automatic){base.focus();status.textContent="请先填写接口地址。"}return}
  if(!args.reuseKey&&!/^[\x21-\x7e]{8,400}$/.test(args.key)){
   if(!automatic){key.focus();status.textContent="请先填写有效的 API Key。"}return;
  }
  const request=++serial;
  refresh.disabled=true;refresh.setAttribute("aria-busy","true");status.textContent="正在获取模型…";
  hideList();models=[];
  try{
   const res=await brainSend("models",{...args,grant:s.grant,confirm:true});
   if(!current()||request!==serial)return;
   models=res.models;
   if(!models.length){status.textContent="未发现聊天模型，请手动填写模型 ID。";return}
   if(!model.value&&models.length===1)model.value=models[0];
   status.textContent="获取到 "+models.length+" 个候选 · 请选择支持 JSON 的聊天模型";
   if(!automatic||document.activeElement===model||document.activeElement===key)showChoices(!model.value||models.includes(model.value));
  }catch(e){if(current()&&request===serial)status.textContent=e.message}
  finally{if(current()&&request===serial){refresh.disabled=false;refresh.removeAttribute("aria-busy")}}
 }
 function schedule(){
  if(!auto.checked||reuse()||models.length||refresh.disabled)return;
  clearTimeout(timer);timer=setTimeout(()=>fetchModels(true),350);
 }
 for(const b of all("#box [data-vendor]"))b.onclick=()=>selectVendor(b.dataset.vendor);
 key.oninput=e=>{invalidate();explain();if(e.inputType==="insertFromPaste")schedule()};
 key.onchange=schedule;
 reveal.onclick=()=>mask(key.type!=="password");
 base.oninput=()=>{invalidate();key.value="";mask(true);model.value="";auto.checked=false;explain()};
 auto.onchange=()=>{clearTimeout(timer);explain();if(auto.checked)schedule()};
 refresh.onclick=()=>fetchModels();
 model.oninput=()=>{alert.textContent="";showChoices()};
 model.onclick=()=>showChoices(models.includes(model.value));
 $("#expandModels").onclick=()=>{
  if(!list.hidden)return hideList();
  model.focus();if(models.length)showChoices(true);else fetchModels();
 };
 model.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==="Escape"&&!list.hidden){e.preventDefault();e.stopPropagation();hideList();return}
  if(e.key==="Enter"&&!list.hidden&&highlight>=0){e.preventDefault();selectOption(list.children[highlight]);return}
  if(!["ArrowDown","ArrowUp"].includes(e.key)||!models.length)return;
  e.preventDefault();if(list.hidden)showChoices(true);
  const size=list.children.length;
  if(!size)return;
  highlight=highlight===-1?(e.key==="ArrowDown"?0:size-1):(highlight+(e.key==="ArrowDown"?1:-1)+size)%size;
  const chosen=list.children[highlight];
  list.querySelector('[aria-selected=true]')?.setAttribute("aria-selected","false");chosen.setAttribute("aria-selected","true");
  model.setAttribute("aria-activedescendant",chosen.id);chosen.scrollIntoView({block:"nearest"});
 };
 list.onmousedown=e=>e.preventDefault();
 list.onclick=e=>{const opt=e.target.closest('[role=option]');if(opt)selectOption(opt)};
 box.querySelector(".brainSheet").addEventListener("focusin",e=>{if(!e.target.closest(".apiInput:has(#apiModel),#apiList,#getModels"))hideList()});
 sheet.dispose=()=>{invalidate();key.value="";mask(true)};
 sheet.save=async action=>{
  if(busy||!current())return;
  const config={...fields(),model:model.value.trim()};
  const missing=provider==="custom"&&!config.baseURL?base:!config.reuseKey&&!config.key?key:!config.model?model:null;
  if(missing){missing.focus();alert.textContent=missing===base?"请输入接口地址。":missing===key?"请输入 API Key。":"请选择或输入模型 ID。";return}
  if(s.auto&&(!config.reuseKey||config.model!==s.model)&&!confirm("保存后将停止当前 API 自动关联。新配置需要重新授权。继续吗？"))return;
  invalidate();busy=true;
  const controls=all(".apiSetup input,.apiSetup button,.apiPanel footer button");controls.forEach(b=>b.disabled=true);
  try{
   const updated=await action("configure",config);
   if(updated&&current()){key.value="";return updated}
  }catch(e){if(current())alert.textContent=e.message}
  finally{if(current()){busy=false;controls.forEach(b=>b.disabled=false)}}
 };
 selectVendor(active,true);
}
