const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  root = $("main"),
  box = $("#box"),
  h = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
const btn = (a, t, cl = "", id = "") =>
  '<button type="button" class="' +
  cl +
  '" data-action="' +
  a +
  '" data-id="' +
  h(id) +
  '">' +
  t +
  "</button>";
const brandIcon = "/xiansuo.svg";
function brandLabel(src = brandIcon) {
  return '<img class="appMark" alt="" width="28" height="28" src="' + h(src) + '">线索';
}
const mark = '<a class="brand" href="/">' + brandLabel() + '</a>';
let me, db, gallery, localMode=false;
async function api(path,data){
  const changing=["login","register","logout","bind"].includes(path);
  const serial=access.epoch,owner=access.id;
  if(owner&&access.locked)throw Error("请先验证原空间");
  if(changing)access.changing(true);
  try{
    const out=await transport(path,data&&owner?{...data,generation:access.generation}:data);
    if(changing&&path==="bind"){
      const next=await transport("session");
      if(next.id!==owner){access.shield();throw Error("需重新验证")}
      access.bind(next);
    }else if(owner&&!changing)access.requireActive(serial);
    return out;
  }catch(e){
    if(owner&&!changing&&(e.status===401||e.status===403||e instanceof TypeError))access.verify(serial);
    throw e;
  }finally{if(changing)access.changing(false)}
}
async function transport(path,data){
  let r = await fetch(
    "/" + path,
    data
      ? {
          method: "POST",redirect:"error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  let v = await r.json();
  if (!r.ok) throw Object.assign(Error(v.error),{status:r.status});
  return v;
}
const send = (path, data) => api(path, { ...data, id: db.id, rev: db.rev });
function popup(title, html) {
  box.className = "";
  box.innerHTML =
    '<div class="flex"><h2>' +
    title +
    "</h2>" +
    btn("close", "关闭 ×") +
    "</div>" +
    html +
    '<p role="alert"></p>';
  box.showModal();
  box.scrollTop = 0;
}
function report(e) {
  if(access.locked)return;
  if (box.open && $("[role=alert]")) $("[role=alert]").textContent = e.message;
  else alert(e.message);
}
const img = (g, x, priv = false) =>
  g.id === "demo"
    ? "/" + x
    : "/" + (priv ? "private" : "public") + "/" + g.id + "/" + x;
const singleTextWork=g=>g.works.length===1&&!g.works[0].cover;
function plate(g, src, social = false) {
  const photo = (id, alt) => '<img src="' + src(id) + '" alt="' + h(alt) + '">';
  return (
    (g.banner ? '<img class="banner" src="' + src(g.banner) + '">' : "") +
    '<section class="intro"><div>' +
    (g.avatar
      ? photo(g.avatar, "头像")
      : '<span class="monogram">' +
        h((g.name || "未").slice(0, 1)) +
        "</span>") +
    "<h1>" +
    h(g.name || "未署名") +
    "</h1></div><p>" +
    h(g.bio) +
    "</p></section>" +
    chips(g.skills) +
    ((g.sites||[]).length?'<nav class="publicSites">'+g.sites.map(url=>'<a target="_blank" rel="noopener noreferrer" href="'+h(url)+'">'+h(url.replace(/^https?:\/\//i,""))+' ↗</a>').join("")+'</nav>':"") +
    (social ? reaction(g.follow, "") : "") +
    '<div class="works">' +
    g.works
      .map(
        (w, n) =>
          '<figure><button class="piece" data-piece="' +
          n +
          '">' +
          (w.cover ? photo(w.cover, w.title) : poster(w)) +
          '<span class="caption"><strong>' +
          (w.cover ? h(w.title) : "项目详情 ↗") +
          "</strong><small>" +
          (w.cover?h([w.category, w.year].filter(Boolean).join("　/　")):"") +
          '</small></span></button><template><article><div class="flex"><small>' +
          h([w.category, w.year].filter(Boolean).join("　/　")) +
          "</small><button data-back>返回展厅　×</button></div><h1>" +
          h(w.title) +
          "</h1><p>" +
          h(w.description) +
          "</p>" +
          extra(w) +
          [w.cover, ...w.images]
            .filter(Boolean)
            .map((x) => photo(x, w.title))
            .join("") +
          "</article></template>" +
          (social ? reaction(w.likes, w.id) : "") +
          "</figure>",
      )
      .join("") +
    "</div>" +
    (!g.works.length ? '<p class="empty">这里还没有展出的作品。</p>' : "") +
    '<dialog id="detail"></dialog>'
  );
}
function browse() {
  document.addEventListener("click", (e) => {
    const piece = e.target.closest("[data-piece]"),
      dlg =
        piece?.closest(".works")?.parentElement.querySelector("#detail") ||
        e.target.closest("dialog") ||
        document.querySelector("#detail");
    if (piece) {
      dlg.replaceChildren(piece.nextElementSibling.content.cloneNode(true));
      dlg.showModal();
      dlg.scrollTop = 0;
    }
    if (e.target.closest("[data-back]")) dlg.close();
    if (e.target.matches("article img")) e.target.classList.toggle("zoom");
  });
}
browse();
// Compare only the chosen public material. Reactions, unselected works and
// fields never become part of an export, even if the server grows new fields.
function checkedExhibition(latest, chosen) {
  const changed = () => { throw Error("展出内容或公开范围已变化，请重新预览。") };
  if (!latest?.id || latest.id !== chosen?.id || latest.theme !== chosen.theme ||
      !["azure","iris","graphite","classic"].includes(latest.theme) ||
      !Array.isArray(chosen.works) || !chosen.works.length || !Array.isArray(latest.works)) changed();
  const snapshot = {id:latest.id, theme:latest.theme, title:typeof chosen.title==="string" ? chosen.title.trim() : ""};
  for (const field of ["name","bio","skills","avatar","banner"]) {
    const value = chosen[field] ?? "";
    if (typeof value !== "string" || (value && value !== latest[field])) changed();
    snapshot[field] = value;
  }
  const sites = chosen.sites ?? [];
  if (!Array.isArray(sites) || !sites.every(url => typeof url==="string" && latest.sites?.includes(url))) changed();
  snapshot.sites = [...new Set(sites)];
  function project(work) {
    if (!work?.id || typeof work.id !== "string") changed();
    const result = {id:work.id, featured:work.featured===true};
    for (const key of ["title","description","year","category","cover","role","team","stack","problem","plan",
        "challenge","result","verification","code","proofLabel","proofUrl","url","repo","demoUrl","docs"]) {
      if (typeof work[key] === "string" && work[key]) result[key] = work[key];
    }
    result.images = (work.images || []).filter(id => typeof id==="string" && id);
    result.sections = (work.sections || []).filter(s => typeof s?.title==="string" && typeof s.body==="string")
      .map(({title,body}) => ({title,body}));
    return result;
  }
  const selected = chosen.works.map(project), ids = new Set(selected.map(w => w.id));
  snapshot.works = latest.works.filter(w => ids.has(w.id)).map(project);
  if (ids.size !== selected.length || JSON.stringify(snapshot.works) !== JSON.stringify(selected)) changed();
  return snapshot;
}
async function exportFile(g) {
  const serial = access.epoch;
  access.requireActive(serial);
  const path = "gallery/" + db.id;
  const chosen = checkedExhibition(await api(path), g);
  const images = [], aliases = new Map();
  for (const id of [chosen.avatar, chosen.banner, ...chosen.works.flatMap(w => [w.cover, ...w.images])]) {
    if (!id || aliases.has(id)) continue;
    if (!/^[a-z0-9-]{1,80}$/i.test(id) || id.startsWith("note-")) throw Error("图片不可用，请重新预览。");
    const response = await fetch(img(chosen, id), {cache:"no-store", redirect:"error"});
    if (!response.ok) throw Error("图片已撤下，请重新预览。");
    const blob = await response.blob();
    if (blob.type !== "image/jpeg") throw Error("图片格式异常，请重新预览。");
    const data = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("图片读取失败，请重新导出。"));
      reader.readAsDataURL(blob);
    });
    aliases.set(id, String(images.length));
    images.push(data);
  }
  const [icon, css, script] = await Promise.all([brandIcon, "/exhibition.css", "/exhibition.js"].map(async url => {
    const response = await fetch(url, {redirect:"error"});
    if (!response.ok) throw Error("展览组件读取失败，请重新打开线索后导出。");
    return response.text();
  }));
  const font = FolioAppearance.exportFont(chosen.theme);
  if (!icon || !css || !script || /<\/style/i.test(css + font) || /<\/script/i.test(script))
    throw Error("展览组件不完整，请重新打开线索后导出。");
  const logo = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(icon);
  const {id, works, ...profile} = chosen;
  const data = {
    gallery:{
      ...profile, avatar:aliases.get(chosen.avatar), banner:aliases.get(chosen.banner),
      works:works.map(({id, featured, ...work}, i) => ({
        ...work, id:String(i), cover:aliases.get(work.cover), images:work.images.map(x => aliases.get(x))
      }))
    },
    images
  };
  // Untrusted strings stay inside inert JSON, with HTML delimiters escaped.
  const json = JSON.stringify(data).replaceAll("<","\\u003c").replaceAll(">","\\u003e").replaceAll("&","\\u0026");
  const nonce = crypto.randomUUID().replaceAll("-","");
  const html = '<!doctype html><html lang="zh-CN" data-theme="' + h(chosen.theme) + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; ' +
    'img-src data:; font-src data:; style-src \'nonce-' + nonce + '\'; script-src \'nonce-' + nonce + '\'">' +
    '<title>' + h(chosen.title || (chosen.name || "线索") + " · 作品展") + '</title>' +
    '<link rel="icon" href="' + h(logo) + '"><style nonce="' + nonce + '">body{margin:0}body:has(dialog[open]){overflow:hidden}' +
    '.xs-exhibition{min-height:100dvh}\n' + css + '\n' + font + '</style></head><body><main></main>' +
    '<script nonce="' + nonce + '" type="application/json" id="exhibition-data">' + json + '</script>' +
    '<script nonce="' + nonce + '">' + script + '\n;{const data=JSON.parse(document.getElementById("exhibition-data").textContent);' +
    'window.XiansuoExhibition.mount(document.querySelector("main"),data.gallery,' +
    '{image:id=>data.images[id],logo:document.querySelector("link[rel=icon]").href});}</script></body></html>';
  // The author may have changed visibility while large images were being read.
  checkedExhibition(await api(path), chosen);
  access.requireActive(serial);
  const a = document.createElement("a");
  a.download = "作品展.html";
  a.href = URL.createObjectURL(new Blob([html], {type:"text/html;charset=utf-8"}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function catalogue(g) {
  const categories = Array.from(
    new Set(
      g.works.flatMap((project) =>
        project.category ? [project.category] : [],
      ),
    ),
  );
  const params = new URLSearchParams(location.search),
    category = params.get("category") || "",
    filter = categories.includes(category) ? category : "";
  const projects = filter
    ? g.works.filter((project) => project.category === filter)
    : g.works;
  const strip =
    '<div class="filters">' +
    (categories.length > 1
      ? '<select aria-label="分类筛选" id="category"><option value="">全部作品</option>' +
        categories
          .map(
            (c) =>
              "<option " +
              (filter === c ? "selected" : "") +
              ">" +
              h(c) +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    "<button data-helper>问问作者的助手 ↗</button></div>";
  return plate(
    { ...g, works: projects },
    (x) => img(g, x),
    me && !localMode && me !== g.id && g.id !== "demo",
  ).replace('<div class="works">', () => strip + '<div class="works">');
}
document.addEventListener("change", (e) => {
  if (e.target.id === "category") {
    const query=new URLSearchParams();
    if(e.target.value)query.set("category",e.target.value);
    if(FolioAppearance.preview)query.set("theme",FolioAppearance.preview);
    history.replaceState(
      null,
      "",
      location.pathname + (query.toString() ? "?" + query : ""),
    );
    visit();
  }
});
document.addEventListener("click", (e) => {
  let b = e.target.closest("main [data-piece]");
  if (!b || !gallery || db) return;
  const category = $("#category")?.value || "",
    w = gallery.works.filter((x) => !category || x.category === category)[
      +b.dataset.piece
    ];
  const url = galleryPath(w.id, category);
  history.replaceState(
    null,
    "",
    location.pathname + url.slice(url.indexOf("?")) + (FolioAppearance.preview ? "&theme="+FolioAppearance.preview : ""),
  );
  $("#detail").onclose = () => b.focus({ preventScroll: true });
});
async function visit() {
  root.classList.remove("single-text-work");
  const home = location.pathname === "/showcase",
    id = home ? "demo" : location.pathname.split("/").pop();
  try{gallery=await api("gallery/"+id)}
  catch(e){
    if(e.status!==404)throw e;
    gallery=null;
    root.innerHTML='<header>'+mark+'</header><p class="empty">暂无公开作品，或作者已撤展。</p><a href="/">返回首页</a>';return;
  }
  setTheme(home && FolioAppearance.preview || gallery.theme);
  root.classList.toggle("single-text-work",singleTextWork(gallery));
  root.innerHTML =
    "<header>" +
    mark +
    "<nav>" +
    (home ? '<a href="/explore'+(FolioAppearance.preview?'?theme='+FolioAppearance.preview:'')+
      (new URLSearchParams(location.search).get("back")==="profile"?'#profile">返回示例主页</a>':'#graph">体验图谱</a>') : (me===id?'<span>访客视角</span><a href="/studio#'+(new URLSearchParams(location.search).get("back")==="works"?"works":"profile")+'">返回创作空间</a>':"")) +
    btn("directory", "展厅索引") +
    (home?'<a class="black" href="/studio#records">开始记录</a>':me===id?"":'<a href="/">首页 ↗</a>') +
    "</nav></header>" +
    catalogue(gallery) +
    "<footer>" +
    (id === "demo" ? "示例展厅　 /　 AI 生成影像" : "本机展厅") +
    "</footer>";
  const restored = new URLSearchParams(location.search).get("project");
  if (restored) {
    let category = $("#category")?.value,
      index = gallery.works
        .filter((w) => !category || category === w.category)
        .findIndex((w) => w.id === restored);
    all("main .piece")[index]?.focus();
  }
}
const field = (label, key, val = "", max = 120, type = "text", extra = "") =>
  "<label>" +
  label +
  '<input name="' +
  key +
  '" type="' +
  type +
  '" maxlength="' +
  max +
  '" value="' +
  h(val) +
  '" ' +
  extra +
  "></label>";
const area = (label, key, val, max) =>
  "<label>" +
  label +
  '<textarea name="' +
  key +
  '" maxlength="' +
  max +
  '">' +
  h(val) +
  "</textarea></label>";
function form(title, body, submit, fn) {
  popup(
    title,
    "<form>" + body + '<button class="black">' + submit + "</button></form>",
  );
  $("#box form").onsubmit = async (e) => {
    e.preventDefault();
    let f = e.target,
      button = f.querySelector("button.black");
    if (button.disabled) return;
    const viaKey=!!document.activeElement?.matches(":focus-visible");
    button.disabled = true;
    try {
      await fn(Object.fromEntries(new FormData(f)), e.submitter,viaKey);
      if (f.isConnected) box.close();
    } catch (e) {
      report(e);
    } finally {
      button.disabled = false;
    }
  };
}
function legacyTarget(){
  const dest=new URLSearchParams(location.search).get("return");
  if(!["/notes","/materials","/questions"].includes(dest))return "";
  return dest+(/^#[a-z0-9-]{1,60}$/.test(location.hash)?location.hash:"");
}
function auth(reg) {
  form(
    reg ? "新建本机空间" : "打开已有空间",
    field("登录名 · 仅本人可见", "login", "", reg?40:128, "text", "required") +
      field(
        "密码 · 至少 8 位",
        "password",
        "",
        128,
        "password",
        'required minlength="8"',
      ) +
      btn(reg ? "login" : "register", reg ? "打开已有空间" : "新建本机空间"),
    reg ? "新建本机空间" : "本机登录",
    async (a) => {
      await api(reg ? "register" : "login", a);
      if(legacyTarget())return location.replace(legacyTarget());
      history.replaceState(null,"","/studio#records");location.reload();
    },
  );
}
const file = (label, key, multiple = false) =>
  "<label>" +
  label +
  '<input name="' +
  key +
  '" type="file" accept="image/jpeg,image/png,image/webp" ' +
  (multiple ? "multiple" : "") +
  "></label>";
async function upload(f) {
  if (!f || !f.name) return "";
  if (f.size > 8388608) throw Error("每张图片请控制在 8 MB 内");
  let image = await new Promise((resolve, reject) => {
    let fr = new FileReader();
    fr.onload = () => resolve(fr.result.split(",")[1]);
    fr.onerror = reject;
    fr.readAsDataURL(f);
  });
  return (await send("upload", { image })).mid;
}
async function update(path, data) {
  const sharing=typeof XiansuoSharing==="object" && db && !db.local && ["toggle","delete","work","curate","move","profile"].includes(path);
  if(sharing && !(await XiansuoSharing.confirmChange(path,data)))throw Error("已取消，内容没有改动。");
  await send(path, data);
  await studio();
  if(sharing)XiansuoSharing.checkPending();
}
const profileFields={name:"昵称",avatar:"头像",bio:"简介",skills:"技能",banner:"封面"};
const visibleFields=()=>Array.isArray(db.publicFields)?db.publicFields.filter(k=>profileFields[k]):[];
function siteInput(url="",approved=false){
  return '<div class="siteRow"><input type="url" aria-label="个人链接" name="site" maxlength="500" placeholder="https://…" value="'+h(url)+'"><label><input type="checkbox" name="sitePublic" '+(approved?"checked":"")+'> 公开</label><button type="button" class="deleteURL" aria-label="移除链接">移除</button></div>';
}
function usableSite(value) {
  if(!/^https?:\/\//i.test(value)||!URL.canParse(value))return "";
  const url=new URL(value),host=url.hostname.replace(/\.$/,"");
  if(url.username||url.password||!host.includes(".")||/(^|\.)(localhost|internal|local|lan)$/.test(host)||
    /^(0|127|10|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7]))\./.test(host))return "";
  return value
}
function profile() {
  const from=document.activeElement,origin=location.hash,inSettings=!!from?.closest?.(".settingsGroup");
  const current=visibleFields();
  const checkboxes=Object.keys(profileFields).map(k=>'<label><input type="checkbox" name="publicFields" value="'+k+'" '+(current.includes(k)?"checked":"")+'> '+profileFields[k]+'</label>').join("");
  const picture=(key,label,clear)=>'<div class="photoSetting">'+
    (db[key]?'<img alt="当前'+label+'" src="'+h(img(db,db[key],true))+'">':"")+
    '<div>'+file((db[key]?"更换":"上传")+label,key)+
    (db[key]?'<label><input type="checkbox" name="'+clear+'"> 移除'+label+'</label>':"")+'</div></div>';
  form("编辑个人资料",
    '<div class="personalForm"><div class="bioFields">'+field("昵称","name",db.name,50)+
    area("简介","bio",db.bio,300)+field("技能 · 逗号分隔","skills",db.skills,200)+
    '<div class="siteEditor"><strong>个人链接</strong><small> 新增或修改后默认私密</small><div id="siteRows">'+
    ((db.sites||[]).map(url=>siteInput(url,db.publicSites?.includes(url))).join("")||siteInput())+
    '</div><button id="addURL" type="button">＋ 添加链接</button></div></div>'+
    '<div class="profileMedia">'+picture("avatar","头像","clear")+picture("banner","封面","noBanner")+
    '<small>JPG、PNG 或 WebP，每张不超过 8 MB。</small>'+
    '<h3>允许在展厅展示</h3><div class="fieldChoices">'+checkboxes+
    '</div><small>访客和离线展厅只能看到勾选的资料。'+(db.local?'设置本机口令后才会开通展厅。':'')+'</small></div></div>'+
    btn("close","取消","cancelProfile"),
    "保存资料",async (a,submit,viaKey)=>{
      const rxTarget=viaKey?document.activeElement:null;
      const approved=new FormData($("#box form")).getAll("publicFields");
      await update("profile",{
        name:a.name,bio:a.bio,skills:a.skills,
        sites:all(".siteRow input[name=site]").map(x=>x.value.trim()).filter(Boolean),
        publicSites:all(".siteRow").filter(x=>x.querySelector("[name=sitePublic]").checked).map(x=>x.querySelector("[name=site]").value.trim()).filter(Boolean),
        publicFields:approved,
        banner:(await upload(a.banner))||(a.noBanner?"":db.banner),
        avatar:(await upload(a.avatar))||(a.clear?"":db.avatar)
      });
      notice("个人资料已保存");
      if(rxTarget&&(rxTarget===document.activeElement||document.activeElement===document.body)&&origin===location.hash&&box.open){
        const next=inSettings?"#screen .settingsGroup [data-action=profile]":"#screen [data-action=profile]";
        box.close();
        if(!access.locked&&document.activeElement===document.body)$(next)?.focus({preventScroll:true});
      }
    });
  box.classList.add("profileEditor");
  const siteCount=()=>$("#addURL").hidden=all(".siteRow").length>=5;
  const clearLinkWarning=()=>{
    const alert=$("#box [role=alert]");
    if(alert?.textContent.startsWith("个人链接应为")&&all(".siteRow input[name=site]").every(x=>!x.value.trim()||usableSite(x.value.trim())))alert.textContent="";
  };
  $("#siteRows").oninput=e=>{if(e.target.name==="site"){e.target.closest(".siteRow").querySelector("[name=sitePublic]").checked=false;clearLinkWarning()}};
  $("#siteRows").onclick=e=>{if(e.target.matches(".deleteURL")){e.target.closest(".siteRow").remove();siteCount();clearLinkWarning()}};
  $("#addURL").onclick=()=>{if(all(".siteRow").length>=5)return;$("#siteRows").insertAdjacentHTML("beforeend",siteInput());siteCount();all(".siteRow [name=site]").at(-1).focus()};
  siteCount();
  for(const [key,clear] of [["avatar","clear"],["banner","noBanner"]]){
    const input=box.querySelector('input[name="'+key+'"]'),remove=box.querySelector('input[name="'+clear+'"]');
    input.onchange=()=>{if(remove&&input.files.length)remove.checked=false};
    if(remove)remove.onchange=()=>{if(remove.checked)input.value=""};
  }
}
function editor(w = {}) {
  form(
    w.id ? "编辑作品" : "添加作品",
    field("标题", "title", w.title, 120, "text", "required") +
      file(
        w.cover ? "替换封面" : "封面可选 · 留空自动排版，单张 ≤ 8 MB",
        "cover",
      ) +
      area("作品介绍", "description", w.description, 6000) +
      '<div class="pair">' +
      field(
        "分类",
        "category",
        w.category || "技术项目",
        40,
        "text",
        'list="kinds"',
      ) +
      '<datalist id="kinds"><option>技术项目</option><option>产品案例</option><option>设计</option><option>摄影</option><option>研究</option><option>文章</option><option>其他</option></datalist>' +
      field("年份", "year", w.year, 12) +
      '</div><label><input type="checkbox" name="featured" ' +
      (w.featured ? "checked" : "") +
      "> 精选置顶</label>" +
      projectFields(w) +
      "<details " +
      (w.images?.length ? "open" : "") +
      "><summary>详情图片和外链</summary>" +
      (w.images || [])
        .map(
          (x) =>
            '<label><input type="checkbox" name="keep" value="' +
            x +
            '" checked> 保留 <img class="mini" src="' +
            img(db, x, true) +
            '"></label>',
        )
        .join("") +
      file("追加详情图 · 共 8 张以内", "images", true) +
      field("公开作品外链", "url", w.url, 1000, "url") +
      field("私密链接 · 仅本人可见，不会出现在访客页和导出中","privateUrl",w.privateUrl,2000,"url") +
      "</details><details><summary>关联创作笔记 · 仅自己可见</summary><input data-find placeholder=搜索记录>" +
      (db.notes.m
        .map(
          (m) =>
            '<label><input type="checkbox" name="notes" value="' +
            m.id +
            '" ' +
            (w.notes?.includes(m.id) ? "checked" : "") +
            "> " +
            h((m.text || m.source).slice(0, 100)) +
            "</label>",
        )
        .join("") || "<p>先在记录页写下笔记，再回来关联。</p>") +
      (db.local?'</details><small>本机空间的作品只保存为私密草稿，可关联记录。设置本机口令后才能展出。</small>':
        '</details><button name="draft">保存草稿'+ (w.live?"并撤下":"")+"</button>"),
    db.local?"保存私密草稿":w.live ? "更新展出" : "预览并展出",
    async (a, button,viaKey) => {
      const fd = new FormData($("#box form")),
        images = fd.getAll("keep"),
        files = fd.getAll("images").filter((f) => f.name);
      if (images.length + files.length > 8) throw Error("详情图最多 8 张");
      const cover = (await upload(a.cover)) || (a.noCover ? "" : w.cover || "");
      const sections = all(".custom").map((el) => ({
        title: el.querySelector("input").value,
        body: el.querySelector("textarea").value,
      }));
      for (const f of files) images.push(await upload(f));
      const payload = {
        sections,
        ...a,
        wid: w.id,
        cover,
        images,
        featured: !!a.featured,
        notes: fd.getAll("notes"),
        live: !db.local && button.name !== "draft",
      };
      if (payload.live && !(await approve(payload))){
        if(box.open&&button.isConnected&&!access.locked&&document.activeElement===document.body){
          button.disabled=false;button.focus({preventScroll:true});
        }
        throw Error("未展出，仍可继续编辑");
      }
      await update("work", payload);
    },
  );
}
async function act(a, id) {
  const w = db?.works.find((w) => w.id === id);
  if (await spaceAction(a, id)) return;
  switch (a) {
    case "close":
      box.close();
      break;
    case "register":
    case "login":
      if(writing && !db && writing.seq && !await persist("draft"))break;
      if(db?.local){
        if(a==="register")bindPersonal();
        else popup("先保留刚写的草稿","<p>草稿已存入新的本机空间。请先为它设置口令，以便切换后还能找回。之后可在个人中心退出并打开已有空间。</p>"+
          btn("bind","设置本机口令","black")+btn("close","继续写作"));
        break;
      }
      auth(a === "register");
      break;
    case "directory":
      popup(
        "本机展厅",
        '<a class="author" href="/showcase">林川 · 示例</a>' +
          (await api("authors"))
            .map(
              (x) =>
                '<a class="author" href="/u/' +
                x.id +
                '">' +
                (x.cover
                  ? '<img class="mini" src="' + img(x, x.cover) + '">'
                  : "") +
                h(x.name || "未署名") +
                "</a>",
            )
            .join(""),
      );
      break;
    case "account":
      popup("我的账号", btn("logout", "退出并切换账号"));
      break;
    case "logout":
      await api("logout", {});
      location.replace("/");
      break;
    case "profile":
      profile();
      break;
    case "new":
    case "edit":
      editor(w);
      break;
    case "toggle":
      if (w.live || (await approve(w))) await update("toggle", { wid: id });
      break;
    case "preview":
      popup(
        "作品预览",
        "<article><h1>" +
          h(w.title) +
          "</h1><p>" +
          h(w.description) +
          "</p>" +
          extra(w) +
          [w.cover, ...w.images]
            .filter(Boolean)
            .map((x) => '<img src="' + img(db, x, true) + '">')
            .join("") +
          "</article>",
      );
      box.className = w.cover?"wide":"wide text-work-preview";
      break;
    case "links":
      popup(
        "创作笔记",
        db.notes.m
          .filter((m) => w.notes.includes(m.id))
          .map(
            (m) =>
              '<a class="author" href="/materials#' +
              m.id +
              '">' +
              h(m.text || m.source) +
              "</a>",
          )
          .join("") + btn("edit", "编辑作品关联", "", id),
      );
      break;
    case "more":
      popup(
        "调整作品",
        (w !== db.works[0] ? btn("up", "上移", "", id) : "") +
          (w !== db.works.at(-1) ? btn("down", "下移", "", id) : "") +
          btn("delete", "删除作品", "red", id),
      );
      break;
    case "up":
    case "down":
      await update("move", { wid: id, up: a === "up" });
      box.close();
      break;
    case "delete":
      if (confirm("永久删除这件作品？笔记会保留。")) {
        await update("delete", { wid: id });
        box.close();
      }
      break;
    case "share":
    case "manageShares":
      await XiansuoSharing.open(a,id);
      break;
  }
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-action]");
  if (b && !e.composedPath().some((n) => n.classList?.contains("wf-graph")))
    act(b.dataset.action, b.dataset.id).catch(report);
});
setInterval(async () => {
  try {
    if (
      location.pathname.startsWith("/u/") &&
      gallery &&
      JSON.stringify(await api("gallery/" + gallery.id)) !==
        JSON.stringify(gallery)
    )
      location.reload();
  } catch (e) { if(e.status===404&&gallery)location.reload() }
}, 2500);
window.onpageshow = (e) => {
  if(e.persisted){if(access.id)access.verify();else location.reload()}
};
(async () => {
  const session=await api("session");
  me=session.id;localMode=session.local;
  if (location.pathname === "/explore") return studio();
  if (["/","/studio","/index.html"].includes(location.pathname)) {
    document.title="线索 · 记录";
    if(!me){firstRecord();if(legacyTarget())auth(false);return}
    access.bind(session);
    if(legacyTarget())return location.replace(legacyTarget());
    if(location.pathname!=="/studio")history.replaceState(null,"","/studio#records");
    await studio();
  } else await visit();
})().catch((e) => {
  if (access.locked) return;
  const offline=e instanceof TypeError;
  root.className="startupIssue";
  root.innerHTML='<section><h1>'+(offline?"暂时连不上本机服务":"页面未能打开")+
    '</h1><p>'+(offline?"请确认线索仍在运行，再重新连接。":h(e.message))+
    '</p><button type="button" class="black">重新尝试</button></section>';
  root.querySelector("button").onclick=()=>location.reload();
});
