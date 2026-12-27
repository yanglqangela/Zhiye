// A tab never adopts another author's credentials. The private DOM stays in
// memory while locked so unsubmitted edits survive a failed identity check.
const access=(()=>{
  let identity=null,serial=0,lock=false,mask=null,focus,mutating=false;
  const channel=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("folio-session-v2"):null;
  const notify=()=>channel?.postMessage("changing");
  function bind(value){
    if(!value?.id||!value.generation)return;
    if(identity&&identity.id!==value.id){shield();throw Error("空间已变更")}
    identity={id:value.id,generation:value.generation};
  }
  function shield(message){
    if(!identity||lock)return;
    lock=true;serial++;focus=document.activeElement;
    if(!mask){
      mask=document.createElement("dialog");mask.id="privateShield";mask.setAttribute("aria-labelledby","gateTitle");
      mask.innerHTML='<h2 id="gateTitle">私密空间已锁定</h2><p id="gateMessage"></p>'+
        '<p>未提交的输入仍在本页，请勿刷新。恢复连接后重新验证，或用原账号解锁。本页不会把旧输入写给其他人。</p>'+
        '<button type="button" id="verifyOwner" class="black">重新验证</button>'+
        '<button type="button" id="openCurrentSpace">切换到当前空间</button>'+
        '<details><summary>登录原账号</summary><form><label>本机登录名<input name="login" autocomplete="username" required></label>'+
        '<label>密码<input type="password" name="password" autocomplete="current-password" required></label>'+
        '<button class="black">验证并继续</button></form></details><p role="alert"></p>';
      mask.oncancel=e=>e.preventDefault();
      mask.querySelector("#verifyOwner").onclick=()=>restore();
      mask.querySelector("#openCurrentSpace").onclick=()=>{
        if(confirm("切换空间会丢弃本页尚未保存的输入。确定切换？"))location.replace("/studio?switch#records");
      };
      mask.querySelector("form").onsubmit=async e=>{
        e.preventDefault();const f=e.target,button=f.querySelector("button");
        if(button.disabled)return;button.disabled=true;
        try{
          const active=await session();
          if(active.id&&active.id!==identity.id)throw Error("当前浏览器已登录其他空间，请先在该空间退出。");
          if(!active.id){
            notify();
            const result=await fetch("/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...Object.fromEntries(new FormData(f)),expected:identity.id})});
            if(!result.ok)throw Error((await result.json()).error);
          }
          await restore();
        }catch(e){warn(e.message)}finally{f.reset();button.disabled=false}
      };
      document.body.append(mask);
    }
    mask.querySelector("#gateMessage").textContent=message||"会话可能已切换或到期，暂时无法确认当前身份。";
    document.documentElement.setAttribute("data-private-lock","");
    if(!mask.open)mask.showModal();
  }
  function warn(text){mask.querySelector("[role=alert]").textContent=text}
  async function session(){return (await fetch("/session",{cache:"no-store"})).json()}
  async function restore(){
    try{
      const now=await session();
      if(now.id!==identity.id)throw Error("未验证到原空间。请登录原账号后继续。");
      identity={id:now.id,generation:now.generation};
      if(!probe())throw Error("会话已改变，请重新验证。");
      serial++;lock=false;warn("");mask.querySelector("form").reset();mask.close();
      document.documentElement.removeAttribute("data-private-lock");focus?.focus?.({preventScroll:true});
    }catch(e){warn(e instanceof TypeError?"本机服务尚不可达，请恢复连接后重试。":e.message)}
  }
  function probe(){
    try{
      const r=new XMLHttpRequest();r.open("POST","/access",false);
      r.setRequestHeader("Content-Type","application/json");r.send(JSON.stringify(identity));
      return r.status===200&&JSON.parse(r.responseText).generation===identity.generation;
    }catch{return false}
  }
  function verify(ticket=serial){
    if(!identity)return true;
    if(lock||ticket!==serial)return false;
    if(probe())return true;
    shield();return false;
  }
  function requireActive(ticket=serial){
    if(!verify(ticket))throw Object.assign(Error("无法确认原空间身份，操作已中止。"),{status:401});
  }
  if(channel)channel.onmessage=()=>shield("其他页面正在切换登录。请验证原空间后继续。");
  function permission(e){
    if(!identity||mask?.contains(e.target))return;
    if(lock||(!mutating&&!verify())){e.stopImmediatePropagation();e.preventDefault()}
  }
  document.addEventListener("click",e=>{
    if(e.target.closest?.("a,button,[data-action],[data-a],[data-helper],input[type=submit]"))permission(e)
  },true);
  document.addEventListener("submit",permission,true);
  window.addEventListener("offline",()=>shield("与本机服务的连接已断开。"));
  window.addEventListener("focus",()=>{if(!mutating&&identity&&!lock)verify()});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!mutating&&identity&&!lock)verify()});
  setInterval(async()=>{
    if(lock||!identity||mutating||document.hidden)return;
    const ticket=serial,owner=identity;
    try{
      const r=await session();
      if(!mutating&&identity===owner&&ticket===serial&&(r.id!==owner.id||r.generation!==owner.generation))shield();
    }catch{if(!mutating&&identity===owner&&ticket===serial)shield("暂时无法连接本机服务。")}
  },1200);
  return {bind,shield,verify,requireActive,notify,
    changing(v){mutating=v;if(v)notify()},
    get locked(){return lock},get generation(){return identity?.generation},get epoch(){return serial},get id(){return identity?.id}};
})();
