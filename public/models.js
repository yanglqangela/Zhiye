"use strict";
// Only a local control message is sent here. Downloading requires a separate click.
const XiansuoModels=(()=>{
  let pending;
  async function call(action){
    const response=await fetch("/model-assets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action})});
    if(!response.ok)throw Error("无法读取本机模型状态");
    return response.json();
  }
  const size=n=>(n/1000000).toFixed(1)+" MB";
  function promptForDownload(initial){
    return new Promise(resolve=>{
      const dialog=document.createElement("dialog");
      dialog.id="modelInstaller";
      dialog.setAttribute("aria-labelledby","modelTitle");
      dialog.innerHTML='<div class="mi-heading"><span>线索 · 本机自动关联</span><strong>3 个模型</strong></div>'+
        '<h2 id="modelTitle">给笔记装上本机语义模型</h2>'+
        '<p>从 GitHub 下载一次，之后可以离线使用。下载时只请求模型文件，不会上传笔记。开启 API 复核后，疑难片段会按授权交给服务商。</p>'+
        '<div class="mi-meter"><div><b></b><span></span></div><progress aria-label="模型下载进度"></progress></div>'+
        '<p class="mi-info" role="status"></p>'+
        '<div class="mi-actions"><button type="button" data-cancel>暂不下载</button><button type="button" data-start>下载模型</button></div>';
      const $=s=>dialog.querySelector(s);
      const start=$("[data-start]"),back=$("[data-cancel]"),info=$(".mi-info"),meter=$("progress");
      let timer,done=false,serial=0,state=initial;
      function finish(ok){
        if(done)return;
        done=true;clearTimeout(timer);dialog.close();dialog.remove();resolve(ok);
      }
      function draw(s){
        if(done)return;
        state=s;
        if(s.phase==="ready")return finish(true);
        const busy=s.phase==="downloading";
        meter.max=s.total;meter.value=s.bytes;
        $(".mi-meter b").textContent=busy?"正在下载 · "+Math.floor(100*s.bytes/s.total)+"%":
          s.phase==="failed"?"下载中断":s.bytes?"可继续下载":"本次下载";
        $(".mi-meter span").textContent=size(s.bytes)+" / "+size(s.total);
        info.textContent=s.error||(busy?"关闭此窗口后，下载会继续。可随时暂停。":"暂不下载也可以写笔记、搜索和查看星图。");
        start.disabled=false;
        start.textContent=busy?"暂停下载":s.bytes?"继续下载":s.phase==="failed"?"重试":"下载模型";
        back.textContent=busy?"后台下载":"稍后再说";
        if(busy)timer=setTimeout(()=>update("status"),550);
      }
      async function update(op){
        clearTimeout(timer);
        const ticket=++serial;
        if(op!=="status")start.disabled=true;
        try{
          const next=await call(op);
          if(!done&&ticket===serial)draw(next);
        }catch{
          if(done||ticket!==serial)return;
          start.disabled=false;start.textContent="重新检查";
          info.textContent="未能连接本机服务，请确认线索仍在运行。";
          state={phase:"unknown"};
        }
      }
      start.onclick=()=>update(state.phase==="downloading"?"pause":state.phase==="unknown"?"status":"download");
      back.onclick=()=>finish(false);
      dialog.oncancel=e=>{e.preventDefault();finish(false)};
      document.body.append(dialog);dialog.showModal();draw(initial);
    });
  }
  async function ensure(automatic=false){
    const s=await call("status");
    if(s.phase==="ready")return true;
    if(automatic)return false;
    if(!pending)pending=promptForDownload(s).finally(()=>{pending=undefined});
    return pending;
  }
  return {ensure};
})();
