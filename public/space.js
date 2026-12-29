const sandbox = location.pathname === "/explore",
  themes = Object.keys(FolioAppearance.choices),
  names3 = ["记录", "作品", "图谱", "助手"],
  pages = ["records", "works", "graph", "agent"];
let page = "records",
  graph,
  graphState,
  graphContext,
  graphResume,
  focusNext,
  scope,
  lastIds = [],
  chat = [],
  scratch = "",
  recordText = "",
  tagText = "",
  chosen = [],
  currentSource = [],
  searchText = "",
  historyDay = "",
  demoTheme=sandbox?FolioAppearance.preview:undefined,
  agentText = "";
const projectLabels = {
  role: "本人职责与贡献",
  team: "团队",
  stack: "技术栈",
  problem: "背景与问题",
  plan: "方案与选型",
  challenge: "难点与解决方式",
  result: "成果与衡量",verification:"验证方式与适用边界",
  code: "代码片段",
};
function setTheme(t) {
  FolioAppearance.set(t);
}
function chips(s) {
  return (
    '<div class="chips">' +
    String(s || "")
      .split(/[,，、;；]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => "<span>" + h(t) + "</span>")
      .join("") +
    "</div>"
  );
}
function poster(w) {
  return (
    '<span class="poster"><small>' +
    h(w.category || "项目") +
    "　/　" +
    h(w.year || "PROJECT") +
    "</small><b>" +
    h(w.title) +
    "</b><span>" +
    h(w.description) +
    "</span>" +
    chips(w.stack || w.role) +
    "<em>" +
    h(w.result) +
    "</em></span>"
  );
}
function extra(w) {
  return (
    [
      ...Object.entries(projectLabels).map(([k, title]) => ({
        title,
        body: w[k],
        code: k === "code",
      })),
      ...(w.sections || []),
    ]
      .filter((t) => t.body)
      .map(
        (t) =>
          "<h3>" +
          h(t.title) +
          "</h3>" +
          (t.code
            ? "<pre>" + h(t.body) + "</pre>"
            : "<p>" + h(t.body) + "</p>"),
      )
      .join("") +
    [
      ["proofUrl",w.proofLabel||"公开验证材料"],["url","访问作品"],["repo", "代码仓库"],
      ["demoUrl", "在线演示"],
      ["docs", "项目文档"],
    ]
      .filter(([k]) => /^https?:[/][/]/i.test(w[k]) && URL.canParse(w[k]))
      .map(
        ([k, t]) =>
          '<a href="' +
          h(w[k]) +
          '" rel="noopener noreferrer" target="_blank">' +
          h(t) +
          " ↗　</a>",
      )
      .join("")
  );
}
function reaction(stat, target) {
  return stat
    ? btn(
        "react",
        (target
          ? stat.active
            ? "已赞"
            : "点赞"
          : stat.active
            ? "已关注"
            : "关注") +
          " " +
          stat.count,
        "react",
        target,
      )
    : "";
}
function sectionForm(t = {}) {
  return (
    '<div class="custom">' +
    field("章节名", "subheading", t.title, 80) +
    area("正文", "body", t.body, 6000) +
    btn("raise", "上移") +
    btn("drop", "移除") +
    "</div>"
  );
}
function projectFields(w) {
  return (
    (w.cover
      ? '<label><input name="noCover" type="checkbox"> 改为文字封面</label>'
      : "") +
    "<details open><summary>项目介绍 · 按需填写</summary>" +
    field("本人职责与贡献", "role", w.role, 6000) +
    field("技术栈 · 逗号分隔", "stack", w.stack, 300) +
    "</details><details><summary>方案、成果与代码</summary>" +
    field("团队", "team", w.team) +
    Object.keys(projectLabels)
      .slice(3)
      .map((k) => area(projectLabels[k], k, w[k], 6000))
      .join("") +
    '<small>项目不便公开时，只写脱敏后的过程与验证结论。以下链接均会公开，可留空。</small>'+
    field("证明入口名称，例如「复现步骤」","proofLabel",w.proofLabel,48)+
    field("公开证明链接","proofUrl",w.proofUrl,1000,"url")+
    [
      ["repo", "仓库"],
      ["demoUrl", "演示"],
      ["docs", "文档"],
    ]
      .map(([k, t]) => field(t + "链接", k, w[k], 1000, "url"))
      .join("") +
    '</details><details><summary>自定义章节</summary><div id="customs">' +
    (w.sections || []).map(sectionForm).join("") +
    "</div>" +
    btn("section", "＋ 添加章节") +
    "</details>"
  );
}
function approve(w) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "wide";
    document.body.append(dlg);
    dlg.innerHTML =
      '<div class="flex"><strong>访客预览</strong><button>返回编辑</button></div><article><small>' +
      h([w.category, w.year].join(" · ")) +
      "</small><h1>" +
      h(w.title) +
      "</h1><p>" +
      h(w.description) +
      "</p>" +
      extra(w) +
      [w.cover, ...w.images]
        .filter(Boolean)
        .map((x) => '<img src="' + img(db, x, true) + '">')
        .join("") +

      '</article><p>以上内容会公开，关联笔记保持私密。撤展请到「作品」点「撤下」。</p>'+
      (db.recovered?"":'<fieldset><legend>验证本机恢复方式</legend><p>请确认已保存登录名和密码。清除 Cookie 后凭这组口令重新登录，才能管理或撤下作品。</p>'+
      field("本机登录名","login","",128)+field("密码","password","",128,"password")+'<p role="alert"></p></fieldset>')+
      '<button class="black">确认展出</button>';
    dlg.querySelector("button").onclick = () => dlg.close();
    dlg.querySelector(".black").onclick=async e=>{
      const submit=e.currentTarget;
      if(!db.recovered){
        submit.disabled=true;
        try{
          await send("verify",{login:dlg.querySelector("[name=login]").value,password:dlg.querySelector("[name=password]").value});
          db.recovered=true;
        }catch(err){dlg.querySelector("[role=alert]").textContent=err.message;return}
        finally{submit.disabled=false}
      }
      if(dlg.open)dlg.close("ok");
    };
    dlg.onclose = () => {
      resolve(dlg.returnValue === "ok");
      dlg.remove();
    };
    dlg.showModal();
  });
}
const nodeFor = (id) => db.graph.nodes.find((n) => n.id === id);
function relatedNodes(id) {
  return [
    ...new Set(
      db.graph.edges.flatMap((e) =>
        e.source === id ? [e.target] : e.target === id ? [e.source] : [],
      ),
    ),
  ];
}
function streak() {
  const day = (d) => [d.getFullYear(), d.getMonth(), d.getDate()].join("-"),
    days = new Set(
      db.notes.m
        .filter((n) => n.timestamp)
        .map((n) => day(new Date(n.timestamp))),
    ),
    date = new Date();
  let count = 0;
  if (!days.has(day(date))) date.setDate(date.getDate() - 1);
  while (days.has(day(date))) {
    count++;
    date.setDate(date.getDate() - 1);
  }
  return count;
}
function stats(){
 return '<div class="stats">'+[[db.notes.m.length,"记录",0],[db.works.length,"作品",1],[streak(),"连续记录",5]].map(([n,t,i])=>'<div class="metric">'+icon(i)+'<span>'+t+'</span><b>'+n+(i===5?'<small> 天</small>':'')+'</b></div>').join('')+'</div>'
}
function avatar() {
  return db.avatar
    ? '<img class="wf-avatar" src="' + img(db, db.avatar, true) + '">'
    : '<span class="initial">' + h((db.name || "我").slice(0, 1)) + "</span>";
}
function icon(i) {
  return zIcon(["notebook-pen","gallery-horizontal-end","network","user-round","messages-square",
    "calendar-check","search","bot","link"][i],21);
}
function route(v) {
  if (location.hash !== "#" + v) location.hash = v;
  else draw();
}
async function studio() {
  const value = await api(sandbox ? "sandbox" : "mine");
  if (!sandbox && value.id !== me) return access.shield();
  if(!sandbox)access.bind(value);
  if(!sandbox&&writing)refreshSelection(writing,value);
  db = value;
  if(!sandbox&&writing?.note&&!writing.draftRev&&writing.saved===writing.seq){
    const latest=db.notes.m.find(n=>n.id===writing.note);
    loadDocument(latest);
  }
  setTheme(demoTheme || db.theme);
  draw();
}
function draw() {
  all(".notice").forEach(n=>n.remove());clearTimeout(brainTimer);
  if (!db) return;
  if (graph) {
    graphState = graph.getState();
    graph.destroy();
    graph = null;
  }
  const dest = location.hash.slice(1);
  page = pages.includes(dest) || dest==="profile" ? dest : "records";
  document.title="线索 · "+(page==="profile"?"个人中心":page==="graph"?"知识星图":names3[pages.indexOf(page)]);
  root.className = "workspace";
  root.innerHTML =
    '<aside class="rail"><a class="wordmark" href="/">'+brandLabel()+'</a><div role="navigation" aria-label="工作区">' +
    pages
      .map((v, i) =>
        btn("nav", icon(i===3?4:i) + names3[i], page === v ? "active" : "", v),
      )
      .join("") +
    '</div><div class="foot">' +
    btn("account", avatar() + "<span>" + h(db.name || "个人中心") + "</span>",page==="profile"?"active":"") +
    '</div></aside><section class="desk"><div class="toolbar">' +
    btn("search",icon(6)+'<span>搜索记录、作品和主题</span><kbd>/</kbd>',"globalSearch")+
    "<div>" +(sandbox?'<span class="demoState">只读示例</span><a class="black startWriting" href="/studio#records">开始记录</a>':db.local?btn('bind',zIcon("key-round",16)+'设置本机口令','secureLocal'):'')+
    btn("themes", '<span class="themeDisc" aria-hidden="true"></span>外观',"pickTheme") +
    btn("account",avatar()+'<span class="visuallyHidden">个人中心</span>') +
    '</div></div><div id="screen"></div></section>';
  const target = $("#screen");
  target.className = page;
  if (page === "records") records(target);
  if (page === "works") works(target);
  if (page === "profile") {profilePage(target);if(!sandbox)brainProfileStatus()}
  if (page === "graph") mount(target);
  if (page === "agent") agentPage(target);
  root.querySelector(".rail .active")?.setAttribute("aria-current","page");
  $(".globalSearch").setAttribute("aria-label","搜索记录、作品和主题");
  $(".globalSearch").setAttribute("aria-keyshortcuts","/");
  if(sandbox)syncPreviewLinks();
  if (dest.startsWith("w") && nodeFor(dest)) openOriginal(dest);
}
window.addEventListener("hashchange", () => {
  box.close();
  draw();
  window.scrollTo(0, 0);
});
// Only carry the visual preview into public demo pages.
function syncPreviewLinks(){
 if(!sandbox||!demoTheme)return;
 for(const a of root.querySelectorAll('a[href^="/showcase"],a[href="/u/demo"]')){
  const url=new URL(a.href);url.pathname="/showcase";url.searchParams.set("theme",demoTheme);a.href=url.href;
 }
}
function dateLabel(t) {
  return t
    ? new Date(t).toLocaleDateString("zh-CN", {year:new Date(t).getFullYear()===new Date().getFullYear()?undefined:"numeric", month:"long", day:"numeric"})
    : "日期未知";
}
// Creation dates use the writer's local calendar, including DST and year boundaries.
function calendarDay(value) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = x => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate());
}
function weeklyReview(notes, now) {
  const today = calendarDay(now), counts = new Map();
  let previous = "";
  for (const note of notes) {
    const key = calendarDay(note.timestamp);
    if (!key || key > today) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
    if (key < today && key > previous) previous = key;
  }
  const days = Array.from({length:7}, (_,i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate()+i-6, 12);
    const key = calendarDay(date);
    return {key, label:i===6?"今天":"周"+"日一二三四五六"[date.getDay()], count:counts.get(key)||0};
  });
  return {days,previous,active:days.filter(d=>d.count).length};
}
function weekMarkup(now) {
  if (!db.notes.m.length) return "";
  const {days,previous,active} = weeklyReview(db.notes.m, now);
  const total=days.reduce((sum,d)=>sum+d.count,0);
  return '<section class="weekReview" aria-label="近七天记录">'+
    '<div class="weekSummary"><strong>近 7 天</strong><span>记录了 '+active+' 天 · 共 '+total+' 条</span></div>'+
    '<div class="weekDays">'+days.map(d=>
      '<button type="button" data-day="'+d.key+'" aria-label="'+d.key+' 新建 '+d.count+' 条" aria-pressed="'+(historyDay===d.key)+'"'+
      (d.count?'':' disabled')+'><span>'+d.label+'</span><b>'+(d.count||'·')+'</b></button>').join("")+
    '</div>'+(previous?'<button type="button" class="revisit" data-day="'+previous+'">回看上次 '+zIcon("arrow-right",14)+'</button>':'')+'</section>';
}

const newestFirst = (a,b) => (b.updated||b.timestamp||0)-(a.updated||a.timestamp||0);
function matchesNote(n, query) {
  return !query || [n.title,n.folder,...n.tags,n.source,n.text].some(v=>v?.toLowerCase().includes(query));
}
// Render only the visible batch. Later matches stay searchable without mounting
// every excerpt, image, or file row on each keystroke.
function showBatch(host, rows, render, empty, size=20) {
  let offset = 0;
  host.innerHTML = rows.length ? "" : empty;
  function append() {
    const chunk = rows.slice(offset,offset+size);
    const start = host.children.length;
    offset += chunk.length;
    host.insertAdjacentHTML("beforeend",chunk.map(render).join(""));
    if (start) {
      const row=host.children[start];
      (row.matches("button")?row:row.querySelector("button"))?.focus({preventScroll:true});
    }
    if (offset>=rows.length) return;
    const more = document.createElement("button");
    more.type="button"; more.className="loadMore";
    more.textContent="显示更多 · 还有 "+(rows.length-offset)+" 条";
    more.onclick=()=>{more.remove();append()};
    host.append(more);
  }
  if(rows.length) append();
}
function notePreview(n, query) {
  const content = query && n.source?.toLowerCase().includes(query) && !n.text?.toLowerCase().includes(query) ? n.source : n.text || n.source || "";
  const at = query ? content.toLowerCase().indexOf(query) : -1;
  const start = Math.max(0,at-48);
  const end = start+240;
  return (start?"…":"")+content.slice(start,end)+(end<content.length?"…":"");
}
function bindHistory() {
  const sorted = db.notes.m.slice().sort(newestFirst), targets = db.targets;
  const search = $("#historySearch"), day = $("#historyDay"), host = $("#past");
  const filters=$("#historyFilters"), toggle=$("#filterHistory");
  function revealFilters(show) {
    filters.hidden=!show;
    toggle.setAttribute("aria-expanded",String(show));
  }
  revealFilters(!!(historyDay||searchText));
  toggle.onclick=()=>{
    revealFilters(filters.hidden);
    if(!filters.hidden)search.focus();
  };
  function past() {
    const query = searchText.trim().toLowerCase();
    const rows = sorted.filter(n=>(!historyDay||calendarDay(n.timestamp)===historyDay)&&matchesNote(n,query));
    $("#historyCount").textContent = (historyDay?"当天新建":query?"找到":"最近记录")+" · "+rows.length;
    $("#resetHistory").hidden = !(searchText||historyDay);
    toggle.querySelector("span").textContent=searchText||historyDay?"已筛选":"筛选";
    for(const b of all(".weekDays [data-day]")) b.setAttribute("aria-pressed",String(b.dataset.day===historyDay));
    showBatch(host, rows, n=>
      '<div class="history"><div class="flex historyTop"><small>' +
      (n.id===recentSave?'<span class="savedFlag">✓ 已保存</span>':'')+
      (historyDay?"创建于 "+dateLabel(n.timestamp):dateLabel(n.updated||n.timestamp))+
      '</small>' + (sandbox?'':'<div class="entryActions">'+btn("editNote","编辑","","n"+n.id)+
        followButton("n"+n.id,targets)+'</div>')+'</div>'+
      (n.image?btn("original",recordPicture(n),"historyImage","n"+n.id):"")+
      btn("original",(n.title?"<strong>"+h(n.title)+"</strong>":"")+h(notePreview(n,query)),"excerpt","n"+n.id)+
      '<div class="flex">'+chips(n.tags.join(","))+btn("locate","图谱 ↗","","n"+n.id)+"</div></div>",
      '<p class="nothing">'+(query||historyDay?"没有匹配的记录。试试换一天或清除筛选。":"写下第一条想法，保存后就能在这里找到。")+'</p>');
  }
  search.oninput=e=>{searchText=e.target.value;past()};
  day.onchange=()=>{historyDay=day.value;past()};
  $("#resetHistory").onclick=()=>{searchText=search.value=historyDay=day.value="";past();search.focus()};
  const bar=$(".weekReview");
  if(bar)bar.onclick=e=>{
    const key=e.target.closest("[data-day]")?.dataset.day;
    if(!key)return;
    searchText=search.value="";
    historyDay=day.value=historyDay===key&&!e.target.closest(".revisit")?"":key;
    revealFilters(!!historyDay);
    past();
    $("#historyCount").focus({preventScroll:true});
    $("#historyCount").scrollIntoView({block:"start"});
  };
  past();
}

function openFinder() {
  popup("搜索所有内容",
    '<input type="search" id="global" aria-label="全局搜索" placeholder="记录、标签、作品、回答或技术栈"><div id="found"></div>');
  const field=$("#global"), found=$("#found");
  const nodes=new Map(db.graph.nodes.map(n=>[n.id,n]));
  const notes=new Map(db.notes.m.map(n=>["n"+n.id,n]));
  const works=new Map(db.works.map(w=>["w"+w.id,w]));
  for(const x of db.notes.q) {
    const id="q"+x.id;
    if(x.done&&!nodes.has(id))nodes.set(id,{id,title:x.title,summary:x.answer});
  }
  const items=[...nodes.values()];
  const recent=items.filter(n=>notes.has(n.id)||works.has(n.id))
    .sort((a,b)=>newestFirst(notes.get(a.id)||works.get(a.id),notes.get(b.id)||works.get(b.id))).slice(0,5);
  const render=n=>{
    const type=notes.has(n.id)?"记录":works.has(n.id)?"作品":n.type==="topic"?"主题":"回答";
    const note=notes.get(n.id);
    return btn("source",'<small>'+type+'</small>'+h(n.title)+(note&&field.value.trim()?'<span>'+
      h(notePreview(note,field.value.trim().toLowerCase()).slice(0,105))+'</span>':""),"source",n.id);
  };
  function update(){
    const q=field.value.trim().toLowerCase();
    // Only search fields meant for reading. Never index request ids, tokens or internal flags.
    const matches=q?items.filter(n=>{
      if(notes.has(n.id))return matchesNote(notes.get(n.id),q);
      const work=works.get(n.id);
      return [n.title,n.summary,work?.category,work?.year].some(v=>String(v||"").toLowerCase().includes(q));
    }):recent;
    showBatch(found,matches,render,q?"<p>没有匹配结果</p>":"<p>保存记录后就能在这里搜索。</p>");
  }
  field.oninput=update;
  field.onkeydown=e=>{
    if(e.key==="Enter"&&!e.isComposing&&field.value.trim()){
      e.preventDefault();found.querySelector(".source")?.click();
    }
  };
  update();field.focus();
}

function records(el) {
  const now=new Date(),hr=now.getHours();
  const entryDate=now.toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric",weekday:"long"});
  el.innerHTML =
    (sandbox?'<h1 data-date="'+h(entryDate)+'"><span>' +
    (hr < 6 ? "夜深了" : hr < 12 ? "早上好" : hr < 18 ? "下午好" : "晚上好") +
    "，" +
    h(db.name || "创作者") +
    "</span></h1>"+stats():'<h1 class="recordHeading">记录</h1>') +
    '<div class="recordgrid"><div>' +
    (sandbox
      ? '<div class="demoIntro"><strong>这里是只读示例</strong><p>进入自己的空间就能直接写，示例不会放进你的记录。</p><a class="black" href="/studio#records">开始记录 ↗</a></div>'
      : captureMarkup(false)) +
    '<div class="flex historyHeading"><h2 id="historyCount" aria-live="polite" tabindex="-1">最近记录</h2>' +
    '<div class="subLinks"><button type="button" id="filterHistory" aria-controls="historyFilters">'+zIcon("sliders-horizontal",15)+'<span>筛选</span></button>'+
    (sandbox ? "" : '<a href="/materials">素材与分类</a><a href="/materials#backup">备份</a>') +
    '</div></div><div class="historyFilters" id="historyFilters" hidden><input type="search" id="historySearch" aria-label="搜索记录" placeholder="搜索正文、标题或标签" value="'+h(searchText)+'">'+
    '<input type="date" id="historyDay" aria-label="按创建日期筛选" value="'+h(historyDay)+'">'+
    '<button type="button" id="resetHistory" hidden>清除筛选</button></div><div id="past"></div></div><section class="library">'+
    (sandbox?"":'<div class="dayBook">'+paperCover()+dateLine(now)+weekMarkup(now)+'</div>'+fileShelf(false))+
    '<div class="flex"><h2>近期作品</h2>' +
    btn("nav", "全部 →", "", "works") +
    "</div>" +
    (db.works
      .slice()
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, 3)
      .map((w) =>
        btn(
          "original",
          (w.cover ? '<img src="' + img(db, w.cover, true) + '">' : "") +
            "<small>" +
            h(w.category || "作品") +
            "</small><strong>" +
            h(w.title) +
            "</strong><span>" +
            h(w.description.slice(0, 65)) +
            "</span>",
          "recent",
          "w" + w.id,
        ),
      )
      .join("") || btn("new", "＋ 添加第一件作品", "recent")) +
    "</section></div>";
  bindHistory();
  if (sandbox) return;
  bindCapture();
}
function works(el) {
  const first=!sandbox&&!db.works.length;
  el.innerHTML =
    '<div class="flex"><h1>我的作品</h1>' +
    (sandbox ? '<a class="demoExhibit" href="https://xiansuo-gallery.quainthippo6.chatgpt.site/s/demo" target="_blank" rel="noopener noreferrer">体验在线作品展 ↗</a>' : '<div class="collectionActions">'+
      (db.works.some(w=>w.live)?btn("share", zIcon("share-2",17)+" 分享作品展","shareCollection"):"")+
      (first?"":btn("new", zIcon("plus",16)+" 添加作品", "black"))+
      "</div>") +
    '</div><p class="hint">'+(sandbox?"这里是示例作品，可以查看项目和背后的记录。":db.local?"这里的作品仅自己可见。设置本机口令后，可以选择要展出的作品。":db.works.some(w=>w.live)?"展出后可在本机展厅浏览。只有发布链接，朋友才能在线查看。":"添加作品后可以先存为私密草稿，再决定是否展出。")+'</p><div class="subLinks workLinks">'+
    btn("account",sandbox?"示例主页":"个人中心")+(sandbox?'<a href="/u/demo">预览本机主页 ↗</a>':btn("profile","编辑个人资料")+(db.works.some(w=>w.live)?'<a href="/u/'+db.id+'?back=works">预览本机主页</a>':btn("emptyGallery","私览主页")))+
    (sandbox||db.local?"":btn("manageShares","管理分享"))+(first?"":'<a href="/showcase">浏览本机展厅 ↗</a>')+'</div>' +
    db.works
      .map(
        (w) =>
          '<div class="row" id="w' +
          w.id +
          '">' +
          (w.cover ? '<img src="' + img(db, w.cover, true) + '">' : "") +
          '<div class="name"><small>' +
          '<span class="workState'+(w.live?' live':'')+'">'+(w.live?'展出中':'私密草稿')+'</span>' +
          (w.featured ? "<span>精选</span>" : "") +
          h(w.category) +
          "</small><h2>" +
          h(w.title) +
          "</h2><p>" +
          h(w.description.slice(0, 100)) +
          "</p>" +
          chips(w.stack) +
          btn(
            "original",
            "关联与详情 · " + relatedNodes("w" + w.id).length,
            "",
            "w" + w.id,
          ) +
          "　" +
          btn("locate", "图谱", "", "w" + w.id) +
          "</div><div>" +
          btn("preview", "预览", "", w.id) +
          (sandbox
            ? ""
            : (w.live?btn("share", zIcon("share-2",15)+" 分享", "shareOne", w.id):"")+btn("edit", "编辑", "", w.id) +
              (db.local ? btn("bind","设置登录后展出") : btn("toggle", w.live ? "撤下" : "展出", "", w.id)) +
              btn("more", "•••", "", w.id)) +
          "</div></div>",
      )
      .join("") +
    (first
      ? '<section class="workStart"><div><h2>整理第一件作品</h2><p>从标题和简介开始，选几条记录，留住创作过程。</p>'+
        btn("new",zIcon("plus",17)+" 添加作品","black")+
        '</div><a href="/showcase"><img alt="" src="/0.jpg"><span>浏览示例作品展 '+zIcon("arrow-up-right",16)+'</span></a></section>'
      : "");
}
function profilePage(el) {
  const works=db.works.filter(w=>w.live).sort((a,b)=>+b.featured-+a.featured);
  const publicLabels=visibleFields().filter(k=>db[k]?.length).map(k=>profileFields[k]);
  if(db.publicSites?.length)publicLabels.push(db.publicSites.length+" 条个人链接");
  const visit=sandbox?'<a href="/showcase?back=profile">预览展厅</a>':works.length?'<a href="/u/'+h(db.id)+'?back=profile">预览本机主页</a>':btn("emptyGallery","私览主页");
  const section=(title,description,controls)=>'<div class="centerRow"><div><h3>'+title+'</h3><small>'+description+'</small></div><div class="tools">'+controls+'</div></div>';
  el.innerHTML='<div class="centerHeader"><h1>'+(sandbox?'示例主页':'个人中心')+'</h1>'+
    (sandbox?visit:btn("profile","编辑个人资料","black"))+'</div>'+
    '<section class="identity">'+(db.banner?'<img class="profileCover" alt="" src="'+img(db,db.banner,true)+'">':'')+
    '<div class="byline">'+avatar()+'<div><h2>'+h(db.name||"未设置昵称")+'</h2><p>'+h(db.bio||"写下你的创作方向，或为主页挑选一张封面。")+'</p>'+chips(db.skills||"")+
    ((db.sites||[]).length?'<nav class="publicSites">'+db.sites.map(u=>'<a target="_blank" rel="noopener noreferrer" href="'+h(u)+'">'+h(u)+' ↗</a>').join("")+'</nav>':'')+
    '</div></div></section>'+
    (sandbox?"":stats()+'<div class="settingsGroup">'+
       section("展示与隐私",db.local?"本机空间尚未开通展厅":!db.publicFields?"旧版资料和个人链接已转为私密，请重新选择可公开的字段。":!works.length?"没有展出作品，个人资料暂停公开。":publicLabels.length?"已公开："+publicLabels.join("、"):"个人资料均为私密，仅展示已展出作品",btn("profile","管理可见范围")+visit)+
       section("代表作",works.length+" 件展出 · "+works.filter(w=>w.featured).length+" 件精选。取消精选仍公开。",works.length?btn("nav","管理与撤展","","works")+btn("curate","编排代表作")+btn("share","分享作品展","black"):btn("nav","管理作品","","works"))+
       (db.local?"":section("在线分享","查看访客统计，更新作品，或撤回已发出的链接。",btn("manageShares","管理分享")))+
       section("AI 与隐私",'<span id="profileModelState">默认在本机处理，外发需单独授权</span>',btn("brainSettings","自动关联")+btn("brainApi","大模型 API","black"))+
       section("外观与数据",FolioAppearance.choices[document.documentElement.dataset.theme]+" · 正式记录和问题可备份",btn("themes","切换外观")+'<a href="/materials#backup">备份与恢复 ↗</a>')+
       section("账号",db.local?"仅凭本浏览器 Cookie 访问，请在清除前设置登录。":"登录信息仅在本机使用",db.local?btn("bind","设置本机口令"):btn("logout","退出登录"))+
       '</div>')+
    (works.length?'<div class="centerWorks"><h2>展出作品 <small>'+works.length+'</small></h2>'+
      works.map(w=>btn("preview",(w.cover?'<img loading="lazy" alt="" src="'+img(db,w.cover,true)+'">':'<i>'+icon(1)+'</i>')+'<span>'+h(w.title)+'</span><small>'+(w.featured?"精选 · ":"")+h(w.category)+'</small><b aria-hidden="true">›</b>',"centerPiece",w.id)).join("")+'</div>':"");
}
function curate(){
  const live=db.works.filter(w=>w.live);
  const order=live.slice().sort((a,b)=>+b.featured-+a.featured);
  const featured=new Set(live.filter(w=>w.featured).map(w=>w.id));
  form("编排代表作",'<p>精选只改变排序。取消精选仍会公开，隐藏作品请到「作品」点「撤下」。</p><div id="curateRows"></div>'+btn("close","取消"),"保存编排",async()=>{
    await update("curate",{order:order.map(w=>w.id),featured:[...featured]});notice("展厅顺序已更新");
  });
  function show(focus){
    $("#curateRows").innerHTML=order.map((w,i)=>{
      const inGroup=j=>order[j];
      return '<div class="arrangeWork"><label><input type="checkbox" data-idx="'+i+'" '+(featured.has(w.id)?"checked":"")+'> '+h(w.title)+'</label>'+
       [-1,1].map(step=>'<button type="button" data-step="'+step+'" data-idx="'+i+'" '+(inGroup(i+step)?"":"disabled")+'>'+(step<0?"上移":"下移")+'</button>').join("")+'</div>';
    }).join("");
    if(focus)$("#curateRows input[data-idx='"+order.indexOf(focus)+"']").focus();
  }
  $("#curateRows").onchange=e=>{
    const w=order[Number(e.target.dataset.idx)];
    if(e.target.checked)featured.add(w.id);else featured.delete(w.id);
  };
  $("#curateRows").onclick=e=>{
    if(!e.target.dataset.step)return;
    const i=Number(e.target.dataset.idx),j=i+Number(e.target.dataset.step),w=order[i];
    [order[i],order[j]]=[order[j],order[i]];show(w)
  };
  show();
}
function mount(el) {
  if (!window.FolioGraph) {
    el.textContent = "图谱组件尚未载入，请刷新。";
    return;
  }
  const count=db.graph.nodes.length,owner=db.id;
  const same=graphContext?.owner===owner&&graphContext?.epoch===access.epoch;
  if(graphContext&&(!same||graphState?.selected&&!db.graph.nodes.some(n=>n.id===graphState.selected))){
    graphState=null;graphResume=null;
  }
  const hint=same&&graphState?.camera&&(graphState.camera.manual||graphState.selected)&&!graphState.list&&graphState.mode!=="flat"&&
    count-graphContext.count>=12&&count>=graphContext.count*1.6;
  graphContext={owner,epoch:access.epoch,count};
  graph = window.FolioGraph.mount(el, {
    ...db.graph,
    state: graphState,
    onState: (v) => (graphState = v),
    onOpen: openOriginal,
    onRecord: () => {
      route("records");
      setTimeout(() => $("#quick")?.focus(), 100);
    },
    onLink: sandbox ? null : (id) => pick(id),
    onUnlink: sandbox ? null : (id) => unlink(id),
    onEvidence:sandbox?null:id=>brainAction("brainEvidence",id).catch(report),
    onAsk: (id, r) => askScope(id, r),
  });
  if(!sandbox)brainMap(el);
  if(hint&&!focusNext){
    const fit=el.querySelector('[data-action="fit"]');
    if(fit){
      const tip=document.createElement("button");
      tip.type="button";tip.dataset.mapGrowth="";tip.textContent="节点增至 "+count+" 个 · 点全景查看";
      tip.setAttribute("aria-label",tip.textContent);
      const clear=()=>{tip.remove();fit.removeEventListener("click",clear)};
      tip.onclick=()=>{clear();fit.focus({preventScroll:true});fit.click()};
      fit.addEventListener("click",clear,{once:true});
      fit.closest(".wf-graph").append(tip);setTimeout(()=>{if(!tip.matches(":focus"))clear();else tip.onblur=clear},6800);
    }
  }
  if (focusNext) {
    graph.focus(focusNext);
    focusNext = null;graphResume=null;
  } else if(graphResume){
    const resume=graphResume;graphResume=null;
    requestAnimationFrame(()=>{
      if(!el.isConnected||access.locked||access.epoch!==resume.epoch||page!=="graph"||box.open)return;
      const pane=el.querySelector(".fg-scroll");
      const same=graph?.getState().selected===resume.id;
      if(same&&pane)pane.scrollTop=resume.top;
      const origin=same&&el.querySelector(".fg-detail [data-action=ask]");
      const visible=n=>n?.getClientRects().length;
      (visible(origin)?origin:[...el.querySelectorAll(".fg-head strong,.fg-list button,form input")].find(visible))?.focus({preventScroll:true});
    });
  }
}
function askScope(id, r) {
  if(page==="graph")graphResume={id,top:document.querySelector(".fg-scroll")?.scrollTop||0,epoch:access.epoch};
  // Never expand the assistant scope via a model inference.
  const allowed=new Set([id]);
  const direct=db.graph.edges.filter(e=>e.kind!=="inferred");
  for(let i=0;i<2;i++){
    const prev=new Set(allowed);
    for(const e of direct){if(prev.has(e.source))allowed.add(e.target);if(prev.has(e.target))allowed.add(e.source)}
  }
  r={...r,ids:r.ids.filter(x=>allowed.has(x))};
  scope = {
    ...r,
    ids: [...new Set([...r.ids, ...(id.startsWith("t") ? [] : [id])])],
    title: nodeFor(id)?.title,
    focus: id,
  };
  lastIds = [];
  chat = [];
  box.close();
  route("agent");
}
function hTitle(id,t){return db.notes.m.find(m=>"n"+m.id===id)?.title || dateLabel(t)}
function openOriginal(id) {
  if(!sandbox&&!access.verify())return;
  const n = nodeFor(id);
  if (!n) return;
  if (n.type === "topic") {
    focusNext = id;
    box.close();
    route("graph");
    return;
  }
  let w = db.works.find((w) => "w" + w.id === id),
    links = db.graph.edges.filter((e) => e.source === id || e.target === id);
  popup(
    w ? "作品详情" : "记录原文",
    "<article><h2>" +
      h(
        w
          ? w.title
          : n.type === "note" && id[0] === "n"
            ? hTitle(id,n.timestamp)
            : n.title,
      ) +
      "</h2><p>" +
      h(w ? w.description : n.summary) +
      "</p>" +
      (id.startsWith("n")?recordPicture(db.notes.m.find(m=>"n"+m.id===id)):"")+
      (w
        ? extra(w) +
          [w.cover, ...w.images]
            .filter(Boolean)
            .map((x) => '<img src="' + img(db, x, true) + '">')
            .join("")
        : "") +
      '</article><div class="tools">' +
      btn("locate", "图谱定位", "", id) +
      btn("scope", "问助手", "", id) +
      (sandbox
        ? ""
        : btn("connect", "手动引用", "", id) +
          (w
            ? btn("edit", "编辑作品", "", w.id)
            : (id.startsWith("n") ? btn("editNote","编辑记录","",id)+followButton(id):"")+'<a href="/'+(id.startsWith("n")?"materials":"questions")+'#' + id.slice(1) + '">'+(id.startsWith("n")?"素材详情":"问题与引用")+' ↗</a>')) +
      "</div><h3>关联内容 · " +
      relatedNodes(id).length +
      "</h3>" +
      links
        .map((e) => {
          const other = e.target === id ? e.source : e.target;
          return (
            '<div class="linkrow">' +
            btn("original", h(nodeFor(other)?.title), "", other) +
            "<small>" +
            (e.kind==="inferred"?btn("brainEvidence",h(e.label)+" · 核对原文","",e.id):h(e.label)) +
            "</small>" +
            (e.editable && !sandbox
              ? btn("unlink", "解除", "", encodeURIComponent(e.id))
              : "") +
            "</div>"
          );
        })
        .join(""),
  );
}
function pick(id = "") {
  if (sandbox) return alert("这是独立的只读示例。点「开始记录」进入自己的空间。");
  const selected = id ? [] : chosen;
  popup(
    id ? "手动引用" : "手动引用 · 可选",
    '<input data-find placeholder="搜索标题或内容">' +
      (db.graph.nodes
        .filter(
          (n) =>
            n.type !== "topic" &&
            n.id !== id &&
            (id||n.id!=="n"+writing?.note)&&
            (!id||!db.graph.edges.some(e=>e.editable&&[e.source,e.target].includes(id)&&[e.source,e.target].includes(n.id))),
        )
        .map(
          (n) =>
            '<label><input type="checkbox" value="' +
            n.id +
            '" ' +
            (selected.includes(n.id) ? "checked" : "") +
            "> " +
            (n.type === "work" ? "作品" : "记录") +
            " · " +
            h(n.title) +
            "<small> " +
            h(n.summary.slice(0, 75)) +
            "</small></label>",
        )
        .join("") || "<p>暂无可选内容。</p>") +
      btn("choose", "确认关联", "black", id),
  );
  // The dialog may outlive a readback. Confirm only what was shown.
  $("#box [data-action=choose]").selection={owner:db.id,editor:writing,proof:{...db.targets},generations:{...db.linkGenerations}};
}
async function unlink(id) {
  if (sandbox) return alert("演示空间只读。");
  const l = db.graph.edges.find((e) => e.id === id && e.editable);
  if (l && confirm("解除关联？两条原文都会保留。")) {
    try {
      await update("relation", { x: l.source, y: l.target, remove: true, targets:db.targets });
      box.close();
    } catch (e) {
      report(e);
    }
  }
}
document.addEventListener("input", (e) => {
  if (e.target.matches("[data-find]"))
    for (const l of e.target.parentNode.querySelectorAll("label"))
      l.hidden = !l.textContent
        .toLowerCase()
        .includes(e.target.value.toLowerCase());
});

function sourceId(x){
  if(!x.proof&&!x.revision)return x.id;
  const at=chat.findIndex(c=>c.sources.includes(x));
  return "verified:"+at+":"+chat[at].sources.indexOf(x);
}
function sourceRows(sources, start = 0) {
  return sources
    .map((x, i) =>
      btn(
        "source",
        "<small>" +
          String(i + start + 1).padStart(2, "0") +
          "　" +
          (x.id[0] === "w" ? "作品" : "资料") +
          "</small><strong>" +
          h(x.label) +
          "</strong><span>" +
          h(x.excerpt) +
          "</span>",
        "source",
          sourceId(x),
      ),
    )
    .join("");
}
function replyText(m) {
  if(m.remoteAnswer)return '<div class="replyIcon">'+icon(7)+'</div><small>'+h(m.mode)+' · 引用只标明所用原文，回答内容仍需核实</small><p>'+h(m.remoteAnswer)+'</p>'+sourceRows(m.sources);
  const count = m.sources.every(x=>x.id.startsWith("n"))?" 条记录":m.sources.every(x=>x.id.startsWith("w"))?" 件作品":" 项资料";
  const title = [m.period, m.mentioned || m.topic, m.total ? m.total+count : "没有找到可用依据"].filter(Boolean).join(" · ");
  const evidence = m.sources.slice(0,2).map((x,i)=>{
    const line=(i===0 && /为什么|为何/.test(m.text) ? x.excerpt.trim() :
      x.excerpt.trim().split(/(?<=[。！？])/)[0]) || x.label;
    return "<p>"+h(line)+btn("source","["+(i+1)+"]","source citation",sourceId(x))+"</p>";
  }).join("");
  return '<div class="replyIcon">'+icon(7)+'</div><small>'+h(m.mode)+'</small><h3>'+h(title)+'</h3>'+
    (m.total ? evidence : '<p>可更换关键词或调整时间范围，再查一次。</p>')+
    (m.unknown ? "<small>"+m.unknown+" 项缺少日期，未纳入本次统计。</small>" : "")+
    (m.total ? '<details class="inlineSources"><summary>查看全部 '+m.total+' 条来源</summary>'+sourceRows(m.sources)+'</details>' : "");
}
function assistantStarters(now=new Date()) {
  if(chat.at(-1)?.sources.length)return ["用这些材料整理一段项目介绍","继续查看刚才的出处"];
  if(scope)return scope.focus?.startsWith("w")
    ? ["哪些笔记支撑了这个项目？","回顾范围内的全部内容"]
    : ["回顾范围内的全部内容"];
  const prompts=[];
  const month=delta=>new Date(now.getFullYear(),now.getMonth()+delta,1).getTime();
  const [previous,current,next]=[-1,0,1].map(month);
  const has=(start,end)=>db.notes.m.some(n=>n.timestamp>=start&&n.timestamp<end);
  if(sandbox&&db.graph.nodes.some(n=>n.type==="topic"&&n.title==="SQLite"))prompts.push("上个月我为什么选择 SQLite？");
  if(has(current,next))prompts.push("本月我记录了什么？");
  if(has(previous,current))prompts.push("我上个月学过什么？");
  if(db.works.length)prompts.push("有哪些作品？");
  return prompts;
}
function agentPage(el) {
  const last = chat.at(-1), prompts=assistantStarters();
  const suggestions=prompts.map(t=>btn("prompt",h(t))).join("");
  const welcome=!db.notes.m.length&&!db.works.length&&!db.notes.q.length
    ? "<h2>从第一条记录开始</h2><p>保存后，就能在这里按关键词找回原文。</p>"+btn("nav","去记录 "+zIcon("arrow-right",16),"","records")
    : "<h2>想找回哪段记录？</h2><p>输入关键词，或在图谱里选一条记录，查看相关原文。</p>"+
      (suggestions?'<div class="askExamples">'+suggestions+'</div>':"");
  el.innerHTML =
    '<div class="conversation"><div class="flex"><h1>问问我的记录</h1>' +
    (sandbox ? "" : btn("preferences", h(db.agent?.name || "助手设置"))) +
    '</div><div class="subLinks agentLinks"><small>本地检索与摘编</small>' +
    (sandbox?"":'<a href="/questions">历史问题与引用'+(db.notes.q.length?' · '+db.notes.q.length:'')+' ↗</a>')+'</div>' +
    (scope
      ? '<div class="tools">' +
        btn("nav", "← 返回图谱", "", "graph") +
        "<small>" +
        h(scope.title) +
        " · " +
        scope.ids.length +
        " 项 " +
        (scope.from || scope.to
          ? dateLabel(scope.from) + " — " + dateLabel(scope.to)
          : "") +
        "</small>" +
        btn("clearScope", "清除范围") +
        "</div>"
      : "") +
    '<div id="thread">' +
    chat
      .map(
        (m, i) =>
          '<div class="bubble">' +
          h(m.text) +
          '</div><div class="answer">' + replyText(m) +
          (m.draft
            ? '<label>项目介绍草稿 · 最多摘录 12 条<textarea class="draft" data-turn="' +
              i +
              '">' +
              h(m.draft) +
              "</textarea></label>" +
              btn("discard", "取消", "", i) +
              (sandbox ? "" : btn("clip", "另存为私密笔记", "black", i))
            : "") +
          "</div>",
      )
      .join("") +
    (!chat.length
      ? '<div class="welcome">'+zIcon("messages-square",32)+welcome+'</div>'
      : "") +
    '</div><div class="compose"><div class="tools">' +
    (sandbox?"":btn("brainPreview","预览并问模型 ↗","brainAsk"))+(chat.length?suggestions:"") +
    '</div><div class="flex"><textarea id="question" aria-label="查找记录与项目" placeholder="输入问题或关键词…" maxlength="500">' +
    h(agentText) +
    "</textarea>" +
    btn("ask", "本地查找", "black") +
    "</div>" +
    (db.agent?.model
      ? '<label><input type="checkbox" id="model"> 摘编时调用本机 Ollama</label>'
      : "") +
    '</div></div><div class="sources"><h2>引用来源</h2>' +
    (last?.sources.length
      ? sourceRows(last.sources.slice(0,2))+(last.total>2?'<details><summary>其余 '+(last.total-2)+' 条来源</summary>'+sourceRows(last.sources.slice(2),2)+'</details>':'')
      : "<p>检索后，在这里打开原文。</p>") +
    "</div>";
  $("#question").oninput = (e) => (agentText = e.target.value);
  $("#question").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $("[data-action=ask]").click();
    }
  };
  for (const t of all(".draft"))
    t.oninput = () => (chat[+t.dataset.turn].draft = t.value);
  if (chat.length) {
    const b = all(".bubble").at(-1);
    $("#thread").scrollTop +=
      b.getBoundingClientRect().top -
      $("#thread").getBoundingClientRect().top -
      8;
  }
}
async function runAgent(text) {
  const button = $("[data-action=ask]");
  const ticket=access.epoch;
  const origin=document.activeElement,keyboard=origin?.matches(":focus-visible")&&origin.closest(".compose");
  if (!text.trim() || button.disabled) return;
  button.disabled = true;
  button.textContent = "查找中";
  try {
    const body = {
        text,
        scope,
        focus: scope?.focus,
        last: lastIds,
        model: !!$("#model")?.checked,
      },
      m = await (sandbox ? api("sandbox-ask", body) : send("ask", body));
    if (body.scope !== scope||!sandbox&&!access.verify(ticket)) return;
    const previous = chat.at(-1);
    if(!m.period && previous?.period && /刚才|这些|继续|上面/.test(text) && m.sources.every(x=>lastIds.includes(x.id)))m.period=previous.period;
    if(!sandbox){
      if(body.model){
       const check=await brainSend("state");
       if(!access.verify(ticket)||scope!==body.scope||check.policyEpoch!==m.policyEpoch||check.revision!==db.rev)throw Error("资料或授权已变化，请重新检索。");
      }
      for(const x of m.sources)x.revision=db.rev;
    }
    chat.push({ text, topic:scope?.title, ...m });
    lastIds = m.sources.map((x) => x.id);
    agentText = "";
    if (page === "agent"){
      const handback=keyboard&&!box.open&&(document.activeElement===origin||origin.disabled&&document.activeElement===document.body);
      agentPage($("#screen"));
      if(handback)$("#question")?.focus({preventScroll:true});
    }
  } finally {
    button.disabled = false;
    button.textContent = "本地查找";
  }
}
function notice(t) {
  let n = document.createElement("div");
  n.className = "notice";
  n.setAttribute("role", "status");
  n.textContent = t;
  document.body.append(n);
  setTimeout(() => n.remove(), 2000);
}
async function spaceAction(a, id) {
  if(a.startsWith("brain")){await brainAction(a,id);return true}
  switch (a) {
    case "nav":
      if(!sandbox&&page==="records"&&!await persist("draft"))break;
      route(id);
      break;
    case "curate":if(!sandbox)curate();break;
    case "account":
      if(!sandbox&&!await persist("draft"))break;
      box.close();route("profile");
      break;
    case "themes": {
      const initial = document.documentElement.dataset.theme;
      popup(
        "外观预览",
        themes
          .map((t, i) =>
            btn(
              "theme",
              '<span class="paletteDot" aria-hidden="true"></span>'+FolioAppearance.choices[t] +
                (t === initial ? "　✓" : ""),
              "swatch " + t,
              t,
            ),
          )
          .join("") + (sandbox?"<small>选择后仅在示例中预览，不会改变个人外观。</small>":"<small>悬停或聚焦预览，点选保存。</small>"),
      );
      for (const b of all(".swatch")) {
        b.onmouseenter = b.onfocus = () => setTheme(b.dataset.id);
      }
      box.onclose = () => {
        setTheme(demoTheme || db.theme);
        box.onclose = null;
      };
      break;
    }
    case "theme":
      if (!sandbox && !await persist("draft"))break;
      if (sandbox) {
        if(!themes.includes(id))break;
        demoTheme=id;
        const url=new URL(location.href);
        url.searchParams.set("theme",id);
        history.replaceState(history.state,"",url);
        syncPreviewLinks();
      }
      else {
        db.rev = (await send("theme", { theme: id })).rev;
        db.theme = id;
      }
      FolioAppearance.set(id,!sandbox);
      box.close();
      break;
    case "search":
      openFinder();
      break;
    case "react": {
      let stat = id
        ? gallery.works.find((w) => w.id === id).likes
        : gallery.follow;
      await api("react", {
        id: me,
        author: gallery.id,
        target: id,
        active: !stat.active,
      });
      await visit();
      break;
    }
    case "raise":
    case "drop":
    case "prompt":
      break;
    case "section":
      $("#customs").insertAdjacentHTML("beforeend", sectionForm());
      break;
    case "closeTab":case "switchTab":case "newFile":case "loadDraft":case "loadFile":await changeFile(a,id);break;
    case "files":popup("切换文件",fileShelf(true));bindShelf();$("#drawerShelf .fileQuery")?.focus();break;
    case "fileSection":
      fileSection=id;
      refreshShelves();(box.open?box:root).querySelector(".fileTabs .selected")?.focus({preventScroll:true});break;
    case "emptyGallery": {
      const g=await api("profile-preview");
      if(g.id!==db.id||g.works.length||access.locked)throw Error("展出状态已变，请刷新后再预览。");
      popup("主页预览",'<section class="ownerGallery"><p>仅自己预览，当前没有公开作品</p>'+plate(g,id=>img(g,id,true))+
        '<div class="tools">'+btn("close","返回编辑","black")+'</div></section>');
      box.className="privatePreview";break;
    }
    case "retry":await retryCapture();if(!access.locked)(writing?.error?$("#saveHint"):$("#quick"))?.focus();break;
    case "rescue":await rescueFile();break;
    case "discardFile":await discardFile();break;
    case "markdown":await exportRecord();break;
    case "saveDraft":await manualDraft();break;
    case "record":await saveCapture();break;
    case "editNote":await editRecord(id);break;
    case "bind":if(await persist("draft"))bindPersonal();break;
    case "followNote":await changeFile("followNote",id);break;
    case "pick":
      pick();
      break;
    case "choose": {
      const selection=$("#box [data-action=choose]")?.selection;
      if(!selection||selection.owner!==db.id||!id&&selection.editor!==writing)throw Error("文件已切换，请重新选择关联。");
      let list = all("#box input:checked").map((x) => x.value);
      if (!id) {
        chosen=list;writing.proof=selection.proof;writing.generations=selection.generations;
        markChange();refreshSelection(writing,db);
        box.close();
        draw();
      } else {
        for (const x of list)
          db.rev = (await send("relation", { x, y: id, targets:selection.proof })).rev;
        box.close();
        await studio();
      }
      break;
    }
    case "source":
    case "original":
      if(!sandbox&&id.startsWith("evidence:")){
          const [,edge,side]=id.split(":"),sheet=brainSheet;
          const source=sheet?.s?.edges?.find(x=>x.id===edge)?.[side];
          if(!source)throw Error("来源已失效，请重新核对。");
          const valid=await brainSend("source",{edge,source});
          if(sheet!==brainSheet)break;
          if(valid.revision!==db.rev)throw Error("资料已更新，请刷新并重新核对原文。");
          id="n"+valid.note;
        }
      if(!sandbox&&id.startsWith("verified:")){
          const [,row,index]=id.split(":"),x=chat[row]?.sources[index];
          if(!x)throw Error("来源已失效，请重新检索。");
          const valid=await brainSend(x.proof?"source":"state",x.proof?{source:x.proof}:{});
          if(valid.revision!==db.rev||x.revision&&x.revision!==db.rev)throw Error("资料已更新，请刷新并重新核对原文。");
          id=x.id;
        }
        if(!sandbox&&page==="records"&&!await persist("draft"))break;
      if (id === "bio") popup("简介", h(db.bio));
      else if (id[0] === "q" && !nodeFor(id))
        location.href = "/questions#" + id.slice(1);
      else openOriginal(id);
      break;
    case "locate":
      if(!sandbox&&page==="records"&&!await persist("draft"))break;
      focusNext = id;
      box.close();
      route("graph");
      break;
    case "connect":
      pick(id);
      break;
    case "unlink":
      await unlink(decodeURIComponent(id));
      break;
    case "scope":
      askScope(id, {
        ids: [id, ...relatedNodes(id).filter((x) => !x.startsWith("t"))],
      });
      break;
    case "clearScope":
      scope = null;
      lastIds = [];
      chat = [];
      draw();
      break;
    case "ask":
      await runAgent(agentText);
      break;
    case "discard":
      chat[id].draft = "";
      draw();
      break;
    case "clip":
      if (confirm("仅新增私密笔记，不会改写或展出项目。继续吗？")) {
        let m = chat[id];
        await send("clip", {
          text:
            m.draft +
            "\n\n来源\n" +
            m.sources
              .slice(0, 12)
              .map((x, i) => "[" + (i + 1) + "] " + x.label.slice(0, 100))
              .join("\n"),
        });
        m.draft = "";
        await studio();
        notice("已另存私密笔记");
      }
      break;
    case "preferences":
      form(
        "助手设置",
        field("称呼", "name", db.agent?.name, 30) +
          area("创作偏好", "preference", db.agent?.preference, 180) +
          field("可选本机 Ollama 模型", "model", db.agent?.model, 80),
        "保存",
        (a) => update("settings", a),
      );
      break;
    default:
      return false;
  }
  return true;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  if (b.dataset.action === "prompt") runAgent(b.textContent).catch(report);
  if (b.dataset.action === "drop") b.closest(".custom").remove();
  if (b.dataset.action === "raise") {
    let row = b.closest(".custom");
    if (row.previousElementSibling) row.previousElementSibling.before(row);
  }
});

document.addEventListener("keydown",e=>{if(db&&e.key==="/"&&!e.isComposing&&!e.target.matches("input,textarea,select")&&!document.querySelector("dialog[open]")){e.preventDefault();spaceAction("search")}})
