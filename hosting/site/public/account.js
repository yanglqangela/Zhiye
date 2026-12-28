(function(){
  "use strict";
  const $=selector=>document.querySelector(selector);
  const getCode=$("#issue"),box=$("#token"),code=$("#code"),result=$("#result"),notice=$("#notice");
  let timer;
  async function post(action,data={}){
    const response=await fetch("/api/v1/"+action,{method:"POST",headers:{"Content-Type":"application/json"},
      credentials:"same-origin",redirect:"error",body:JSON.stringify(data),signal:globalThis.AbortSignal?.timeout?.(18000)});
    const value=await response.json();
    if(!response.ok)throw Error(value.error||"操作未完成。");
    return value;
  }
  getCode.onclick=async()=>{
    clearTimeout(timer);code.value="";box.hidden=true;
    getCode.disabled=true;result.textContent="正在申请授权码…";
    try{
      const data=await post("issue");
      code.value=data.code;
      box.hidden=false;
      result.textContent="";
      $("#life").textContent="5 分钟内有效，仅可使用一次。重新获取将使上一个授权码失效。";
      getCode.textContent="重新获取";getCode.className="secondary";
      timer=setTimeout(()=>{box.hidden=true;code.value="";result.textContent="授权码已过期。如未完成连接，请重新获取。"},300000);
    }catch(e){result.textContent=e.message||"无法连接服务器，请稍后再试。"}
    finally{getCode.disabled=false}
  };
  $("#copy").onclick=async()=>{
    try{await navigator.clipboard.writeText(code.value);result.textContent="已复制。回到线索桌面版，粘贴到「授权码」输入框。"}
    catch{code.select();result.textContent="已选中授权码，请手动复制。"}
  };
  async function list(){
    try{
      const {links}=await post("overview");
      const parent=$("#published");
      parent.replaceChildren();
      notice.textContent=links.length?"":"目前没有有效的在线分享。";
      for(const item of links){
        const row=document.createElement("div"),link=document.createElement("a"),meta=document.createElement("small"),btn=document.createElement("button");
        row.className="published";
        link.href="/s/"+item.slug;link.target="_blank";link.rel="noreferrer";link.textContent=item.title;
        meta.textContent=item.total+" 件作品 · "+(item.protected?"已设密码":"持链接可访问")+" · "+
          (item.expiresAt?new Date(item.expiresAt).toLocaleDateString("zh-CN")+" 到期":"长期有效");
        btn.type="button";btn.className="secondary";btn.textContent="撤回";
        btn.onclick=async()=>{
          if(!confirm("撤回「"+item.title+"」？这条链接和二维码将立即失效，其他分享不受影响。"))return;
          btn.disabled=true;
          try{await post("withdraw",{slug:item.slug,version:item.version,requestId:crypto.randomUUID()});await list()}
          catch(e){notice.textContent="未能确认撤回。"+e.message;btn.disabled=false}
        };
        row.append(link,meta,btn);parent.append(row);
      }
    }catch{notice.textContent="分享列表暂时不可用，请刷新重试。"}
  }
  list();
})();
