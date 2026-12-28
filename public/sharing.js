// The author can inspect a gallery before choosing to send it. No preview
// requests the hosted service. Only the local server handles device credentials.
const XiansuoSharing=(()=>{
  "use strict";
  const fields={name:"昵称",avatar:"头像",bio:"简介",skills:"技能",banner:"封面图"};
  const states={live:"分享中",expired:"已到期",revoked:"已撤回",pending:"等待同步",revoking:"待撤回",failed:"需要处理"};
  const icon=(name,n=18)=>zIcon(name,n);
  const date=n=>n?new Date(n).toLocaleString("zh-CN",{year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}):"";
  const deadline=l=>!l.version?"有效期待确认":l.expiresAt?date(l.expiresAt)+" 到期":"长期有效";
  const call=(op,data={})=>send("shares",{op,...data});
  const ongoing=l=>!["expired","revoked"].includes(l.status);
  const needsAction=l=>["failed","revoking","pending"].includes(l.status);
  const workTitle=id=>db.works.find(w=>w.id===id)?.title||"已撤下的作品";
  const label=l=>l.title||workTitle(l.workIds[0])||"作品展";
  const controls=(key,title,cls="",symbol="",arg="",disabled=false)=>'<button type="button" data-sp="'+key+'" data-value="'+h(arg)+'" class="sh-btn '+cls+'"'+(disabled?' disabled':'')+'>'+(symbol?icon(symbol):"")+h(title)+'</button>';
  const say=(text,cl="")=>'<p class="sh-tip '+cl+'">'+h(text)+'</p>';
  const link=(url,title)=>'<a href="'+h(url)+'" target="_blank" rel="noreferrer noopener" class="sh-btn sh-link">'+h(title)+icon("external-link",16)+'</a>';
  const tags=l=>'<span class="sh-state sh-'+l.status+'">'+states[l.status]+'</span>';
  function qr(canvas,url){
    const code=qrcode(0,"M");code.addData(url,"Byte");code.make();
    const n=code.getModuleCount(),unit=12;
    canvas.width=canvas.height=(n+8)*unit;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#101721";
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))
      ctx.fillRect((x+4)*unit,(y+4)*unit,unit,unit);
  }
  async function confirmChange(path,data){
    if(db.local||!db.works.some(w=>w.live))return true;
    const work=db.works.find(w=>w.id===data.wid);
    const details=path==="work"&&work?.live;
    if(!details&&!(path==="profile" || work?.live&&["delete","toggle"].includes(path)))return true;
    const {links}=await call("list");
    const affected=links.filter(l=>ongoing(l)&&l.status!=="revoking"&&(path==="profile"?
      l.fields.some(f=>!data.publicFields?.includes(f)||db[f]!==data[f]) || l.sites.some(s=>!data.publicSites?.includes(s)):
      l.workIds.includes(work.id)));
    if(!affected.length)return true;
    if(path==="profile" || details&&data.live){
      const count=affected.filter(l=>l.auto).length;
      const explain=count?"其中 "+count+" 条启用了自动同步。":"未开启自动同步的链接会保留原文，删除的图片和取消公开的资料会移除。";
      return confirm("这次修改涉及 "+affected.length+" 条在线分享。"+explain+"\n已下载的文件不会变化。继续保存吗？");
    }
    const ending=affected.filter(l=>l.workIds.length===1).length;
    return confirm("这件作品将从 "+affected.length+" 条在线分享中移除。"+(ending?ending+" 条仅包含它的链接会自动撤回。":"其他作品仍可查看。")+
      "\n如果网络中断，访客仍可能看到旧内容。请在「管理分享」里确认结果。");
  }
  let flash=0;
  function checkPending(){
    const ticket=++flash,owner=db?.id;
    setTimeout(async()=>{
      if(ticket!==flash || access.locked || db?.id!==owner || db?.local || sandbox)return;
      try{
        const {links}=await call("list");
        if(ticket!==flash||db?.id!==owner)return;
        const pending=links.filter(needsAction);
        if(pending.length)notice("有 "+pending.length+" 条分享尚未同步，访客可能仍能看到旧内容。请查看「管理分享」。");
      }catch{}
    },1800);
  }
  let shown=null;
  async function open(action="share",only=""){
    if(!db||sandbox||db.local||shown?.open)return;
    const serial=access.epoch,owner=db.id,revision=db.rev;
    const panel=document.createElement("dialog");
    const launcher=document.activeElement;
    panel.id="sharePanel";panel.setAttribute("aria-labelledby","sh-heading");
    document.body.append(panel);shown=panel;
    const valid=()=>panel.open && access.epoch===serial && !access.locked && owner===db?.id;
    let state=null,latest=null,draft=null,mode="online",edit=null,picked=null,clean=null,locked=false,view="";
    const q=s=>panel.querySelector(s),qa=s=>Array.from(panel.querySelectorAll(s));
    let phone=false;
    const source=()=>latest?.works||[];
    const checked=name=>qa('input[name="'+name+'"]:checked').map(el=>el.value);
    const showClose=()=>'<button class="sh-close" aria-label="关闭" data-sp="close" type="button">'+icon("x",20)+'</button>';
    const current=slug=>state.links.find(l=>l.slug===slug);
    function message(text,ok=false){
      const out=q("#sh-note");
      if(!out)return;
      out.className=ok?"sh-good":"sh-error";out.textContent=text;
      if(text&&!ok)out.focus({preventScroll:true});
    }
    function screen(name,title,content,footer="",aux=""){
      if(!valid())return;
      clean?.(); clean=null;view=name;
      panel.dataset.screen=name;
      panel.innerHTML='<div class="sh-shell"><div class="sh-header"><h2 tabindex="-1" id="sh-heading">'+h(title)+'</h2><div>'+aux+showClose()+'</div></div>'+
        '<div class="sh-body">'+content+'</div><div id="sh-note" tabindex="-1" aria-live="polite" role="status"></div>'+
        (footer?'<div class="sh-footer">'+footer+'</div>':"")+'</div>';
      q("#sh-heading").focus({preventScroll:true});
    }
    function finish(){
      clean?.();clean=null;draft=null;picked=null;latest=null;edit=null;state=null;
      panel.replaceChildren();panel.remove();if(shown===panel)shown=null;
      if(launcher?.isConnected && !access.locked)launcher.focus({preventScroll:true});
    }
    panel.addEventListener("cancel",event=>{if(locked)event.preventDefault()});
    panel.addEventListener("close",finish,{once:true});
    panel.showModal();
    async function refresh(){
      state=await call("list");
      if(owner!==db?.id || access.locked)throw Error("空间已切换，请重新打开。");
    }
    async function compose(id="",old=null){
      if(!(db.works||[]).some(w=>w.live))return manage();
      latest=await api("gallery/"+owner);
      if(!valid())return;
      if(latest.id!==owner || db.rev!==revision)throw Error("作品已更新，请重新打开分享。");
      edit=old;mode="online";
      const workIds=old?old.workIds.filter(key=>source().some(w=>w.id===key)):id?[id]:source().length===1?[source()[0].id]:[];
      const allowed=Object.keys(fields).filter(key=>latest[key]);
      draft={workIds,requestId:crypto.randomUUID(),title:old?.title||"",auto:old?.auto||false,
        fields:allowed.filter(k=>old?old.fields.includes(k):["name","avatar"].includes(k)),
        sites:old?old.sites.filter(x=>latest.sites.includes(x)):[],
        days:old?"keep":"7",protection:old?.reenterPassword?"set":old?.protected?"keep":"none",password:""};
      displayForm();
    }
    function read(){
      if(view!=="compose")return;
      draft.title=q("#sh-title").value.trim();
      draft.workIds=checked("works");draft.fields=checked("fields");draft.sites=checked("sites");
      if(mode==="online"){
        draft.days=checked("days")[0]||draft.days;
        draft.auto=q("#sh-auto").checked;
        draft.protection=checked("protection")[0]||"none";
        draft.password=draft.protection==="set"?q("#sh-password").value:"";
      }
    }
    const switches=(name,values,value)=>'<div class="sh-segments">'+values.map(([k,v])=>'<label><input type="radio" name="'+name+'" value="'+k+'"'+(k===value?" checked":"")+'><span>'+v+'</span></label>').join("")+'</div>';
    function displayForm(){
      const options=Object.entries(fields).filter(([k])=>latest[k]);
      const chooser='<section class="sh-select"><div class="sh-row"><h3>选择作品 <span id="sh-count"></span></h3>'+
        controls("all","全选","sh-inline")+'</div>'+
        (source().length>6?'<input type="search" id="sh-filter" placeholder="搜索展出作品" aria-label="搜索展出作品">':"")+
        '<div class="sh-works">'+source().map(w=>'<label class="sh-work" data-key="'+h(w.title.toLowerCase())+'">'+
          '<input type="checkbox" name="works" value="'+h(w.id)+'"'+(draft.workIds.includes(w.id)?" checked":"")+'>'+
          (w.cover?'<img alt="" loading="lazy" src="'+h(img(latest,w.cover))+'">':'<span class="sh-icon">'+icon("book-open",21)+'</span>')+
          '<span><b>'+h(w.title)+'</b><small>'+h([w.category,w.year].filter(Boolean).join(" · ")||"图文作品")+'</small></span></label>').join("")+
          '<p class="sh-tip" id="sh-no-match" hidden>没有匹配的作品</p></div>'+
        '<div class="sh-profile"><h3>随展显示的资料</h3>'+
          (!options.length&&!latest.sites.length?say("没有可公开的个人资料，访客将只看到作品。可在个人中心调整。"):
          '<div class="sh-checks">'+options.map(([key,value])=>'<label><input type="checkbox" name="fields" value="'+key+'"'+(draft.fields.includes(key)?" checked":"")+'>'+value+'</label>').join("")+
          latest.sites.map(url=>'<label class="sh-url"><input type="checkbox" name="sites" value="'+h(url)+'"'+(draft.sites.includes(url)?" checked":"")+'>'+h(url)+'</label>').join("")+'</div>')+
        '</div></section>';
      const forever= !edit || !edit.expiresAt;
      const spans=[...(edit?[["keep","不变"]]:[]),...([7,30].filter(n=>forever||Date.now()+n*86400000<edit.expiresAt).map(n=>[String(n),n+" 天"])),...(!edit?[["0","长期"]]:[])];
      const online='<div class="sh-block"><h3>有效期</h3>'+switches("days",spans,draft.days)+
        (edit?say("当前"+deadline(edit)+"，延长时间需新建链接。"):"")+'</div>'+
        '<div class="sh-block"><h3>访问权限</h3>'+switches("protection",[...(edit?.protected&&!edit.reenterPassword?[["keep","保留密码"]]:[]),["none","持链接可看"],["set",edit?.reenterPassword?"重新输入密码":edit?.protected?"更换密码":"设置密码"]],draft.protection)+
        '<div class="sh-pass"'+(draft.protection==="set"?"":" hidden")+'><input id="sh-password" type="password" autocomplete="new-password" aria-label="访问密码" minlength="6" maxlength="64" placeholder="6 至 64 位，建议使用独立密码">'+
        '<button type="button" aria-label="显示密码" data-sp="peek">'+icon("eye")+'</button></div></div>'+
        '<div class="sh-checkrow"><label><input id="sh-auto" type="checkbox"'+(draft.auto?" checked":"")+'>自动同步已选作品的修改</label>'+
        say("撤展会同步移除。新作品需要单独勾选。")+'</div>';
      const optionsPanel='<section class="sh-options"><label for="sh-title">展览名称 <small>可选，访客可见</small></label>'+
        '<input type="text" id="sh-title" placeholder="例如，建筑影像选集" value="'+h(draft.title)+'" maxlength="60">'+
        (edit?"":'<div class="sh-method">'+controls("online","在线链接",mode==="online"?"sh-active":"","globe")+controls("offline","离线文件",mode==="offline"?"sh-active":"","file-down")+'</div>')+
        (mode==="online"?online:'<div class="sh-plain">'+icon("file-down",32)+'<h3>独立的网页文件</h3>'+say("图片和文字保存在一个 HTML 文件里。对方用电脑浏览器打开即可，断网也能看。")+say("文件不上传、不统计浏览。转发后的副本无法更新、加密或撤回。")+'</div>')+'</section>';
      screen("compose",edit?"更新分享":"分享作品展",'<div class="sh-columns">'+chooser+optionsPanel+'</div>',
        '<span class="sh-safety">'+icon("shield-check",17)+'私密笔记和草稿不会分享</span>'+controls("preview","访客预览","sh-primary","eye"),
        controls("manage","管理分享","sh-inline"));
      if(q("#sh-password"))q("#sh-password").value=draft.password;
      sync();
    }
    function sync(){
      const count=checked("works").length;
      q("#sh-count").textContent=count+" / "+source().length;
      const matches=qa(".sh-work:not([hidden]) input");
      const reset=matches.every(x=>x.checked);
      const btn=q('[data-sp="all"]');
      btn.textContent=(reset?"取消全选":"全选")+(q("#sh-filter")?.value?"匹配项":"");
      btn.disabled=!matches.length;
      q("#sh-no-match").hidden=!!matches.length;
      q('[data-sp="preview"]').disabled=!count;
      if(mode==="online")q(".sh-pass").hidden=checked("protection")[0]!=="set";
    }
    panel.addEventListener("change",()=>{
      if(view==="compose"){read();sync();message("")}
    });
    panel.addEventListener("input",event=>{
      if(event.target.id==="sh-filter"){
        const value=event.target.value.toLowerCase().trim();
        for(const row of qa(".sh-work"))row.hidden=!row.dataset.key.includes(value);
        sync();
      }
    });

    function scope(){
      return {id:latest.id,theme:latest.theme,title:draft.title,
        ...Object.fromEntries(Object.keys(fields).map(k=>[k,draft.fields.includes(k)?latest[k]||"":""])),
        sites:draft.sites,works:source().filter(w=>draft.workIds.includes(w.id))};
    }
    const passwordMode=()=>draft.protection==="set"||draft.protection==="keep";
    async function preview(){
      read();
      if(!draft.workIds.length)throw Error("请至少选择一件作品。");
      if(mode==="online"&&draft.workIds.length>40)throw Error("一条链接最多可分享 40 件作品，离线文件不受此限制。");
      if(mode==="online"&&draft.protection==="set"&&(draft.password.length<6||draft.password.length>64||!draft.password.trim())){
        q("#sh-password").focus();throw Error("访问密码需为 6 至 64 位，不能全是空格。");
      }
      const expected=scope();
      const fresh=await api("gallery/"+owner);
      if(!valid())return;
      guardRevision();
      const selection=checkedExhibition(fresh,expected);
      const online=mode==="online";
      const action=!online?"下载独立 HTML":!db.recovered?"验证本机身份":!state.connected?"连接发布服务":edit?"更新原链接":"发布链接";
      const length=draft.days==="keep"?deadline(edit):draft.days==="0"?"长期有效":draft.days+" 天";
      const summary=selection.works.length+" 件作品 · "+(online?length+" · "+(passwordMode()?"需要密码":"持链接可看"):"离线文件");
      const info=online?(!state.connected?"首次需要连接，确认发布后才会上传至 ":"预览中的内容将上传至 ")+new URL(state.origin).hostname+"。"+
        (draft.auto?"已开启自动同步。":"更新作品后可手动同步。"):"独立 HTML 文件仅保存到本机，发出后无法远程撤回。";
      screen("preview","访客预览",'<iframe title="作品展预览" id="sh-frame"></iframe>',
        '<div class="sh-preview-note"><b>'+h(summary)+'</b><small>'+h(info)+'</small></div><div class="sh-actions">'+
        controls("back","返回修改")+controls("proceed",action,"sh-primary",online?"share-2":"file-down","",true)+'</div>',
        '<div class="sh-sizes" role="group" aria-label="预览宽度">'+controls("desktop","电脑")+controls("phone","手机")+'</div>');
      resizePreview(phone);
      const frame=q("#sh-frame");
      frame.addEventListener("load",()=>{
        if(!valid()||!frame.isConnected)return;
        try{
          const doc=frame.contentDocument;
          clean=window.XiansuoExhibition.mount(doc.body,selection,{
            image:id=>location.origin+img(latest,id),logo:location.origin+brandIcon
          });
          q('[data-sp="proceed"]').disabled=false;
        }catch{message("未能加载预览。请返回修改后重试。")}
      },{once:true});
      frame.srcdoc='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<link rel="stylesheet" href="/exhibition.css"><style>body{margin:0}body:has(dialog[open]){overflow:hidden}</style><body></body></html>';
    }
    function resizePreview(small){
      phone=small;
      q("#sh-frame").classList.toggle("sh-phone",phone);
      q('[data-sp="phone"]').setAttribute("aria-pressed",String(phone));
      q('[data-sp="desktop"]').setAttribute("aria-pressed",String(!phone));
    }
    function connection(){
      const base=state.origin;
      screen("connect","连接发布服务",'<div class="sh-entry">'+
        '<div class="sh-emblem">'+icon("cloud",30)+'</div><h3>首次发布，先连接这台电脑</h3>'+
        say("用 ChatGPT 登录创作者中心，获取一次性授权码。连接后可在本机管理分享，收件人无需登录。")+
        link(base+"/connect","打开创作者中心")+
        '<label for="sh-code">授权码</label><input id="sh-code" type="password" autocomplete="off" spellcheck="false" maxlength="75" placeholder="粘贴 5 分钟内有效的授权码">'+
        say("授权码只用一次。请勿输入本机口令或 ChatGPT 密码。连接不会发布作品。")+'</div>',
        controls("back","返回修改")+controls("connect","连接并返回预览","sh-primary","link"));
      q("#sh-code").focus();
    }
    function verifyLocal(){
      screen("verify","验证本机身份",'<div class="sh-entry"><h3>确认你能找回这个空间</h3>'+
        say("首次展出后如需再次验证，请输入本机登录名和口令。这些信息只在本机核对。")+
        '<label for="sh-login">本机登录名</label><input id="sh-login" autocomplete="username">'+
        '<label for="sh-local">本机口令</label><input id="sh-local" type="password" autocomplete="current-password"></div>',
        controls("back","返回修改")+controls("verify","验证","sh-primary","shield-check"));
    }
    async function proceed(){
      if(mode==="offline"){
        await exportFile(scope());
        if(valid())message("下载已开始。将「作品展.html」发给朋友，用浏览器打开即可。",true);
        return;
      }
      if(!db.recovered)return verifyLocal();
      if(!state.connected)return connection();
      if(edit?.protected&&draft.protection==="none"&&!confirm("取消访问密码后，所有拿到原链接的人都能查看。确认取消密码并更新吗？"))return;
      guardRevision();
      checkedExhibition(await api("gallery/"+owner),scope());
      if(!valid())return;
      const data={title:draft.title,workIds:draft.workIds,fields:draft.fields,sites:draft.sites,auto:draft.auto,
        ...(edit?{slug:edit.slug,version:edit.version}:{requestId:draft.requestId})};
      if(draft.days!=="keep")data.days=Number(draft.days);
      if(draft.protection!=="keep")data.password=draft.password;
      const answer=await call(edit?"update":"create",data);
      if(!valid())return;
      state=answer;
      const item=current(answer.slug);
      const success=item.status==="live";
      const secret=success&&data.password?data.password:"";
      draft.password="";
      if(!success)return manage();
      showLink(item,secret,edit?"分享已更新":"链接已生成");
    }
    function guardRevision(){
      if(owner!==db?.id||revision!==db.rev)throw Error("作品或资料已更新，请重新打开分享。");
    }
    function showLink(item,newPassword="",heading="分享链接"){
      picked=item;
      const safeUrl=h(item.url);
      screen("published",heading,'<div class="sh-published"><div class="sh-summary"><div class="sh-tagline">'+tags(item)+
        '<small>'+h(deadline(item))+'</small></div><h3>'+h(label(item))+'</h3>'+
        say(item.workIds.length+" 件作品 · "+(item.protected?"需要访问密码":"持链接可看")+" · "+(item.auto?"自动同步":"手动更新"))+
        '<div class="sh-copyline"><input aria-label="访客网址" id="sh-link" readonly value="'+safeUrl+'">'+
        controls("copy","复制链接","sh-primary","copy")+'</div>'+
        (newPassword?'<div class="sh-copyline"><input id="sh-new-secret" type="password" aria-label="新访问密码" readonly value="'+h(newPassword)+'" autocomplete="off">'+
          controls("copyPassword","复制密码","","key-round")+'</div>'+
          say("请单独发送访问密码。关闭后不再显示，可在「更新分享」中更换。"):
          say(item.protected?"二维码与链接均不含密码。忘记密码时请更新分享。":"对方可以转发链接。请只发给你信任的人。"))+
        link(item.url,"在浏览器中打开")+'</div><div class="sh-qr"><canvas aria-label="访客链接二维码"></canvas>'+
          controls("saveQR","保存二维码","sh-inline","image-down")+'</div></div>',
        controls("manage","管理分享")+controls("close","完成","sh-primary","check"));
      qr(q("canvas"),item.url);
    }
    async function copy(selector){
      const field=q(selector);
      try{await navigator.clipboard.writeText(field.value);message(selector==="#sh-link"?"已复制访客链接。":"已复制访问密码，请单独发送。",true)}
      catch{field.focus();field.select();message("请按 Ctrl + C 复制选中的内容。",true)}
    }
    function saveQR(){
      const a=document.createElement("a");
      a.download="作品展二维码-"+picked.slug.slice(-6)+".png";
      a.href=q("canvas").toDataURL("image/png");a.click();
      message("二维码图片已开始下载，仅包含访客网址。",true);
    }

    function linkRow(item){
      const id=item.slug,pending=needsAction(item);
      const actions=[
        item.status==="live"&&controls("show","链接和二维码","sh-main","qr-code",id),
        item.version>0&&controls("stats","统计","","chart-no-axes-column",id),
        pending&&!item.reenterPassword&&controls("retry","重试","","refresh-cw",id),
        ["failed","live"].includes(item.status)&&controls("edit","更新分享","","pencil",id),
        !ongoing(item)&&db.works.some(w=>w.live)&&controls("duplicate","重新创建","","plus",id),
        ongoing(item)&&item.status!=="revoking"&&controls("revoke","撤回","sh-danger","link-2-off",id)
      ].filter(Boolean).join("");
      return '<article class="sh-card"><div class="sh-row"><h3>'+h(label(item))+'</h3>'+tags(item)+'</div>'+
        '<small>'+h(item.workIds.length+" 件作品 · "+deadline(item)+" · "+(item.protected?"需要密码":"持链接可看")+" · "+(item.auto?"自动同步":"手动更新"))+'</small>'+
        '<div class="sh-stamp">创建于 '+h(date(item.createdAt))+'　·　'+h(id.slice(-6))+'</div>'+
        (pending?say((item.error||"请求正在等待确认。")+(item.version>0?" 访客仍可能看到旧内容。":" 请在确认生效后再发给对方。"),"sh-warning"):
          item.changed&&item.status==="live"?say("本机内容有改动，点击「更新分享」重新预览后同步。","sh-warning"):"")+
        '<div class="sh-actions">'+actions+'</div></article>';
    }
    function manage(){
      const items=state.links;
      const any=db.works.some(w=>w.live);
      const active=items.filter(ongoing),ended=items.filter(x=>!ongoing(x));
      screen("manage","管理分享",'<div class="sh-manage">'+
        (active.length?'<div class="sh-meta">在线及待处理 · '+active.length+'</div>'+active.map(linkRow).join(""):'<div class="sh-empty">'+
          icon("link",30)+'<h3>还没有有效的分享链接</h3>'+say(any?"为不同的朋友或客户选择不同的作品，分别设置密码和有效期。":"先在「作品」里展出一件作品，即可创建分享。")+'</div>')+
        (ended.length?'<details class="sh-archive"><summary>已结束 · '+ended.length+'</summary>'+ended.map(linkRow).join("")+'</details>':"")+
        (state.connected?'<div class="sh-row sh-account">'+link(state.origin+"/connect","创作者中心")+
          (!active.length?controls("disconnect","断开本机连接","sh-inline"):"")+'</div>':"")+'</div>',
        '<small>离线文件不计入此列表</small>'+(any?controls("new","新建分享","sh-primary","plus"):controls("works","管理作品","sh-primary")),
        controls("sync","刷新","sh-inline","refresh-cw"));
    }
    function stats(item,data){
      const many=n=>Number.isSafeInteger(n)?n.toLocaleString("zh-CN"):"—";
      const counts=Object.entries(data.works).sort((a,b)=>b[1]-a[1]);
      const total=counts.reduce((n,row)=>n+row[1],0);
      screen("stats","访问统计",'<div class="sh-stats"><div class="sh-row"><h3>'+h(label(item))+'</h3>'+tags(item)+'</div>'+
        '<div class="sh-numbers">'+[[data.visitors,"访客数"],[data.views,"浏览次数"],[total,"作品打开次数"]].map(([n,title])=>'<div><strong>'+many(n)+'</strong><small>'+title+'</small></div>').join("")+'</div>'+
        '<h3>作品详情</h3>'+counts.map(([key,n])=>'<div class="sh-itemCount"><span>'+h(workTitle(key))+'</span><b>'+many(n)+'</b></div>').join("")+
        (!counts.length?say("没有可统计的作品。"):"")+
        say("统计仅针对这条链接。访客数按浏览器估算，刷新会增加浏览次数。预览、密码页和离线文件不计入。")+
        '</div>',controls("manage","返回列表")+controls("stats","刷新统计","sh-primary","refresh-cw",item.slug));
    }
    function revoke(item){
      picked=item;
      screen("revoke","撤回这条分享",'<div class="sh-entry"><div class="sh-emblem sh-warning">'+icon("link-2-off",28)+'</div><h3>'+h(label(item))+'</h3>'+
        say("确认后，原网址和二维码将停止提供内容。已打开的页面会在下次检查时关闭。")+
        say("其他分享及本机作品不受影响，已下载的文件和截图无法收回。")+'</div>',
        controls("manage","保留链接")+controls("confirmRevoke","确认撤回","sh-destructive"));
    }
    async function act(key,arg){
      switch(key){
        case "close":panel.close();return;
        case "desktop":case "phone":resizePreview(key==="phone");return;
        case "all":{
          const inputs=qa(".sh-work:not([hidden]) input");
          const select=!inputs.every(el=>el.checked);
          inputs.forEach(el=>el.checked=select);read();sync();return;
        }
        case "online":case "offline":
          if(mode!==key){read();mode=key;displayForm();q('[data-sp="'+key+'"]')?.focus()}return;
        case "peek":{
          const input=q("#sh-password");
          const show=input.type==="password";
          input.type=show?"text":"password";
          const button=q('[data-sp="peek"]');
          button.setAttribute("aria-label",show?"隐藏密码":"显示密码");
          button.innerHTML=icon(show?"eye-off":"eye");return;
        }
        case "back":displayForm();return;
        case "preview":return preview();
        case "proceed":return proceed();
        case "verify":
          await send("verify",{login:q("#sh-login").value,password:q("#sh-local").value});
          if(valid()){db.recovered=true;if(state.connected)await preview();else connection()}return;
        case "connect":
          state=await call("connect",{code:q("#sh-code").value.trim()});
          if(valid())await preview();return;
        case "sync":
          state=await call(state.connected?"refresh":"list");
          if(valid()){manage();message("已刷新分享状态。",true)}return;
        case "manage":
          await refresh();if(valid())manage();return;
        case "works":panel.close();route("works");return;
        case "new":return compose();
        case "show":showLink(current(arg));return;
        case "copy":return copy("#sh-link");
        case "copyPassword":return copy("#sh-new-secret");
        case "saveQR":saveQR();return;
        case "stats":{
          const data=await call("stats",{slug:arg});
          await refresh();if(valid())stats(current(arg),data);return;
        }
        case "retry":{
          const link=current(arg);
          state=await call("retry",{slug:arg,version:link.version});
          if(valid()){const fresh=current(arg);if(fresh.status==="live")showLink(fresh);else manage()}return;
        }
        case "edit":return compose("",current(arg));
        case "duplicate":{
          const original=current(arg);
          await compose();
          if(!valid()||view!=="compose")return;
          draft.title=original.title;
          draft.workIds=original.workIds.filter(id=>source().some(w=>w.id===id));
          draft.fields=original.fields.filter(k=>!!latest[k]);draft.sites=original.sites.filter(site=>latest.sites.includes(site));
          if(original.protected)draft.protection="set";
          displayForm();return;
        }
        case "revoke":revoke(current(arg));return;
        case "confirmRevoke":{
          const target=picked;
          state=await call("revoke",{slug:target.slug,version:target.version});
          if(valid()){manage();if(current(target.slug)?.status==="revoked")message("已撤回这条链接。",true)}return;
        }
        case "disconnect":
          if(!confirm("断开本机发布连接？下次发布需要重新获取授权码。"))return;
          state=await call("disconnect");if(valid())manage();return;
      }
    }
    async function busy(task,button){
      if(locked||!valid())return;
      locked=true;panel.setAttribute("aria-busy","true");
      const old=button?.innerHTML;
      if(button)button.disabled=true;
      const loading=setTimeout(()=>{
        if(button?.isConnected)button.textContent="请稍候…";
        if(valid())message("正在处理，请稍候。",true);
      },500);
      try{
        message("");access.requireActive(serial);await task();
      }catch(e){
        if(valid())message(e.message||"操作未完成，请重试。");
      }finally{
        clearTimeout(loading);locked=false;panel.removeAttribute("aria-busy");
        if(button?.isConnected){button.disabled=false;if(old)button.innerHTML=old}
        if(view==="compose"&&valid())sync();
        if(q("#sh-note")?.textContent==="正在处理，请稍候。")message("");
      }
    }
    panel.addEventListener("click",e=>{
      const button=e.target.closest("[data-sp]");if(!button||locked)return;
      if(button.dataset.sp==="peek"){act("peek");return}
      busy(()=>act(button.dataset.sp,button.dataset.value),button);
    });
    // Keep the checked scope fixed while the matching preview is loading.
    for(const type of ["click","beforeinput","keydown"])panel.addEventListener(type,e=>{
      if(locked&&e.target.matches("input"))e.preventDefault();
    },true);
    panel.addEventListener("keydown",e=>{
      if(e.key==="Enter" && ["sh-code","sh-local"].includes(e.target.id)){
        e.preventDefault();q(".sh-footer .sh-primary")?.click();
      }
    });
    screen("loading","分享作品展",'<div class="sh-entry">正在读取作品…</div>');
    await busy(async()=>{
      await refresh();
      if(!valid())return;
      if(action==="manageShares")manage();else await compose(only);
    });
  }
  return {open,confirmChange,checkPending};
})();
