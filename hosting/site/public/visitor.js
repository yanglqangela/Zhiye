(function(){
  "use strict";
  const root=document.querySelector("#wall"),slug=location.pathname.split("/")[2];
  const sample=slug==="demo";
  let dispose,serial=0,version=0,watch=0,expiry=0;
  function uuid(){
    if(crypto.randomUUID)return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=bytes[6]&15|64;
    bytes[8]=bytes[8]&63|128;
    return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?"-":"")+n.toString(16).padStart(2,"0")).join("");
  }
  const visit=uuid();
  // Per-exhibition, browser-local random identifier. No analytics SDK, remote
  // trackers or cross-creator identifiers are used. Disabled storage is fine.
  function visitor(){
    const key="xs.viewer."+slug;
    let value=uuid();
    try{
      const previous=localStorage.getItem(key);
      if(previous&&/^[\da-f-]{36}$/i.test(previous))value=previous;
      else localStorage.setItem(key,value);
    }catch{}
    return value;
  }
  async function post(action,body={}){
    const r=await fetch("/api/v1/"+action,{
      method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,slug}),
      signal:globalThis.AbortSignal?.timeout?.(18000)
    });
    const data=await r.json();
    if(!r.ok)throw Object.assign(new Error(data.error||"页面暂时无法打开。"),{status:r.status});
    return data;
  }
  function node(tag,caption,cls){
    const el=document.createElement(tag);
    if(caption)el.textContent=caption;
    if(cls)el.className=cls;
    return el;
  }
  function release(){
    clearTimeout(watch);clearTimeout(expiry);
    if(dispose)dispose();
    dispose=null;version=0;root.replaceChildren();
    document.title="作品展 · 线索";
  }
  function gate(error){
    release();
    const locked=error.status===401 || error.status===403;
    const gone=[404,410].includes(error.status);
    const title=locked?"请输入访问密码":gone?"作品展已关闭":"暂时无法打开";
    const description=locked?"这份邀请有密码保护。请使用创作者发给你的访问密码。":
     gone?"链接可能已到期、被撤回或不完整。请联系创作者获取新链接。":"请检查网络连接，稍后再试。";
    const box=node("div","","entry"),card=node("section","","credential"),icon=node("img");
    icon.src="/xiansuo.svg";icon.alt="";icon.width=42;icon.height=42;
    const headline=node("h1",title);
    headline.tabIndex=-1;
    card.append(icon,headline,node("p",description));
    if(locked){
      const form=node("form"),field=node("input"),label=node("label","访问密码");
      label.htmlFor="pass";
      field.id="pass";field.type="password";field.maxLength=64;field.required=true;field.autocomplete="current-password";
      const button=node("button","进入作品展","primary");
      const warning=node("p","","alert");warning.setAttribute("role","alert");
      form.append(label,field,warning,button);
      form.onsubmit=async e=>{
        e.preventDefault();if(button.disabled)return;
        const password=field.value;
        button.disabled=true;button.textContent="正在验证…";warning.textContent="";
        try {await load(password)}
        catch(e){
          warning.textContent=[401,403,429].includes(e.status)?e.message:"验证未完成，请稍后再试。";
          field.select();field.focus();
        }finally{button.disabled=false;button.textContent="进入作品展"}
      };
      card.append(form);
    }else if(!gone){
      const btn=node("button","重新打开","primary");
      btn.onclick=()=>{btn.disabled=true;load()};card.append(btn);
    }
    box.append(card);root.append(box);headline.focus({preventScroll:true});
  }
  function schedule(at){
    clearTimeout(expiry);
    if(!at)return;
    const ms=at-Date.now();
    expiry=setTimeout(()=>{if(ms>2147400000)schedule(at);else refresh(true)},Math.max(1200,Math.min(ms+250,2147400000)));
  }
  let checking=false;
  async function refresh(onDeadline=false){
    if(!version||sample||checking||(!onDeadline&&document.hidden))return;
    const stamp=serial;
    checking=true;
    try{
      const data=await post("check");
      if(stamp===serial&&data.version!==version)await load();
    }catch(e){
      if(stamp===serial&&([401,403,404,410].includes(e.status)||onDeadline))gate(e);
    }finally{
      checking=false;
      if(version&&stamp===serial)arm();
    }
  }
  function arm(){clearTimeout(watch);watch=setTimeout(refresh,30000)}
  function display(data){
    release();
    version=data.version;
    const g=data.gallery;
    document.title=(g.title||g.name||"作品展")+" · 线索";
    const image=sample? id=>"/"+id : id=>"/api/v1/media?s="+encodeURIComponent(slug)+"&v="+version+"&i="+encodeURIComponent(id);
    const track=(op,extra={})=>{if(!sample)post(op,{version,...extra}).catch(()=>{})};
    dispose=window.XiansuoExhibition.mount(root,g,{image,logo:"/xiansuo.svg",backNavigation:true,onOpen:work=>track("work",{work})});
    if(sample)return;
    const record=()=>{
      if(document.visibilityState!=="visible"||!version)return;
      document.removeEventListener("visibilitychange",record);
      track("view",{viewer:visitor(),visit});
    };
    if(document.hidden)document.addEventListener("visibilitychange",record);
    else record();
    schedule(data.expiresAt);arm();
  }
  async function load(password){
    const ticket=++serial;
    try{
      const data=sample?await (await fetch("/example.json")).json():await post("open",password?{password}:{});
      if(ticket===serial)display(data);
    }catch(e){
      if(ticket!==serial)return;
      if(password&&![404,410].includes(e.status))throw e;
      gate(e);
    }
  }
  addEventListener("pageshow",e=>{if(e.persisted&&!sample){release();load()}});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
  addEventListener("online",()=>refresh());
  load();
})();
