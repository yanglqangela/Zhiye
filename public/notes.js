"use strict";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const rail = $("#rail"),
  desk = $("#desk"),
  topbar = $("#top"),
  modal = $("#modal"),
  toast = $("#toast");
const paths = {
  star: "M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z",
  more: "M4 12h1m6 0h1m6 0h1",
  plus: "M12 5v14M5 12h14",
  search: "M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  question: "M4 4h16v13H9l-5 4Z M10 9a2 2 0 1 1 3 1.7L12 12m0 2h.01",
  notes: "M4 5h4v15H4zM10 5h4v15h-4zM16 6l3-1 3 14-3 1z",
  inbox: "M3 13l4-9h10l4 9v7H3z M3 13h5l2 3h4l2-3h5",
  data: "M3 5h18v5H3zM5 10v10h14V10m-9 4h4",
  edit: "M4 16 16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4",
  export: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  link: "M10 14l4-4m-6 1-3 3a4 4 0 0 0 6 6l4-4m1-3 3-3a4 4 0 0 0-6-6l-4 4",
  pen: "M4 20l3-11 8-4 5 5-4 8-12 3 6-7m0-2a1 1 0 1 0 2 2 1 1 0 1 0-2-2M15 5l3-3 5 5-3 3",
  stack: "M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  check: "M4 12l5 5L20 6",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "M6 6l12 12M18 6 6 18",
  quote: "M4 13V7h6v6q0 4-5 5m-1-5h6m4 0V7h6v6q0 4-5 5m-1-5h6",
  file: "M5 3h10l4 4v14H5zM9 11h6m-6 4h5",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
};
function i(k) {
  return k
    ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
        paths[k] +
        '"/></svg>'
    : "";
}
function h(v) {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
function b(a, t, k = "", cls = "", id = "", label = t) {
  return (
    '<button type="button" class="' +
    cls +
    '" data-a="' +
    a +
    '" data-id="' +
    h(id) +
    '" aria-label="' +
    h(label) +
    '" title="' +
    h(label) +
    '">' +
    i(k) +
    h(t) +
    "</button>"
  );
}
const key = "wenjian.local.v1",
  uid = () => crypto.randomUUID(),
  stances = ["待核实", "支持", "反例", "补充"];
const find = (list, id) => list.find((x) => x.id === id),
  refs = (t) => [...t.matchAll(/【([0-9]+)】/g)].map((x) => x[1]);
function validate(d) {
  const fail = () => {
      throw Error("格式或关联不正确");
    },
    str = (s) => typeof s === "string",
    non = (s) => str(s) && s.trim(),
    num = (n) => Number.isSafeInteger(n) && n > 0 && n < 1e12;
  if (d?.v !== 1 || !Array.isArray(d.q) || !Array.isArray(d.m)) fail();
  if (d.folders === undefined) d.folders = [];
  if (
    !Array.isArray(d.folders) ||
    !d.folders.every(non) ||
    new Set(d.folders).size !== d.folders.length
  )
    fail();
  for (const m of d.m) {
    if (m.folder === undefined) m.folder = "";
    if (m.fav === undefined) m.fav = false;
    if (
      (m.folder !== "" && !d.folders.includes(m.folder)) ||
      typeof m.fav !== "boolean"
    )
      fail();
  }
  const ids = new Set();
  for (const x of [...d.m, ...d.q]) {
    if (
      !str(x.id) ||
      !/^[a-z0-9-]{1,60}$/.test(x.id) ||
      ids.has(x.id) ||
      typeof x.sample !== "boolean"
    )
      fail();
    ids.add(x.id);
  }
  for (const m of d.m)
    if (
      !str(m.text) ||
      !str(m.source) ||
      !(non(m.text) || non(m.source)) ||
      !Array.isArray(m.tags) ||
      !m.tags.every(non)
    )
      fail();
  const mids = new Set(d.m.map((m) => m.id));
  for (const q of d.q) {
    if (
      !non(q.title) ||
      !str(q.answer) ||
      typeof q.done !== "boolean" ||
      !num(q.next) ||
      !Array.isArray(q.links)
    )
      fail();
    const ns = new Set(),
      ms = new Set();
    for (const l of q.links) {
      if (
        !mids.has(l.id) ||
        ms.has(l.id) ||
        !num(l.n) ||
        l.n >= q.next ||
        ns.has(l.n) ||
        !Number.isInteger(l.s) ||
        !stances[l.s]
      )
        fail();
      ms.add(l.id);
      ns.add(l.n);
    }
    if (
      q.done &&
      (!non(q.answer) ||
        refs(q.answer).some((n) => !ns.has(+n) || String(+n) !== n))
    )
      fail();
  }
  return d;
}
let folder = "",
  mode = "all";
let db,
  raw,
  blocked = false,
  dirty = false,
  view = "work",
  current,
  term = "",
  tag = "",
  timer;
function request(path, data) {
  if(access.id)access.requireActive();
  if(data)data.generation=access.generation;
  const r = new XMLHttpRequest();
  r.open(data ? "POST" : "GET", path, false);
  if (data) r.setRequestHeader("Content-Type", "application/json");
  r.send(data ? JSON.stringify(data) : null);
  if(r.status===401||r.status===403)access.shield();
  if(r.status!==200)throw Error(JSON.parse(r.responseText).error||"保存失败");
  return JSON.parse(r.responseText);
}
const owner=request("/working");
access.bind(owner);
db = validate(owner.notes);
FolioAppearance.set(owner.theme);
raw = JSON.stringify(db);
const questionEntry=location.pathname==="/questions";
view = questionEntry?"questions":"notes";
function backlinks(m) {
  return owner.works
    .filter((w) => w.notes.includes(m.id))
    .map(
      (w) =>
        '<a class="back" href="/studio#w' +
        w.id +
        '">作品 · ' +
        h(w.title) +
        " ↗</a>",
    )
    .join("");
}
function status() {
  let el = $("#status");
  if (el)
    el.textContent = blocked
      ? "本地数据读取失败"
      : dirty
        ? "修改仅在此页，请勿刷新"
        : "仅本人可见";
}
function say(t) {
  clearTimeout(timer);
  toast.textContent = t;
  toast.classList.add("show");
  timer = setTimeout(() => toast.classList.remove("show"), 3200);
}
function save(d,replace=false,folderChange,complete) {
  try {
    if (blocked) throw Error();
    const s = JSON.stringify(d);
    const result=request("/knowledge", {replace,folderChange,complete,
      id: owner.id,
      rev: owner.rev,
      notes: d,
    });
    owner.rev=result.rev;owner.published=result.published;
    if(replace)d.q=result.working;
    else for(const q of d.q)q.links=find(result.working,q.id)?.links||q.links;
    raw = s;
    db = d;
    dirty = false;
    status();
    return true;
  } catch (e) {
    if (d === db) dirty = true;
    if(access.locked)return false;
    if(e.message&&e.message!=="保存失败"){if(modal.open)error(e.message);else say(e.message);return false}
    status();
    alert(
      "无法保存。请检查本机服务和其他窗口，在恢复前请保留本页，未完成修改不在正式备份里。",
    );
    return false;
  }
}
function commit(fn, msg = "已保存",folderChange,complete) {
  let d = structuredClone(db);
  fn(d);
  if (!save(d,false,folderChange,complete)) return false;
  modal.close();
  render();
  say(msg);
  return true;
}
const Q = () => find(db.q, current),
  M = (id) => find(db.m, id),
  related = (id) => db.q.filter((q) => find(q.links, id)),
  inbox = () => db.m.filter((m) => !related(m.id).length);
const names = {
  questions: "历史问题与引用",
  notes: "素材与分类",
  inbox: "收件箱",
  search: "搜索结果",
  work: "问题与引用",
};
function render() {
  if (view === "work" && !Q()) view = "notes";
  const questions=view==="work"||view==="questions"||(view==="search"&&questionEntry);
  document.title=questions?"线索 · 助手 · 问题与引用":"线索 · 记录 · 素材与分类";
  rail.innerHTML =
    '<a class="brand" href="/studio#records"><img class="appMark" src="/xiansuo.svg" alt="" width="28" height="28">线索</a>'+
    '<nav class="primaryNav">'+[["records","记录"],["works","作品"],["graph","图谱"],["agent","助手"]]
    .map(([k,t])=>'<a href="/studio#'+k+'" '+(k===(questions?"agent":"records")?'aria-current="page"':'')+'>'+t+'</a>').join("")+
    '</nav><nav class="secondaryNav">'+
    (questions?b("questions","历史问题"):b("notes","全部素材")+b("inbox","收件箱")+b("data","备份与恢复"))+
    '</nav><small id="status"></small>';
  topbar.innerHTML =
    b("menu", "", "menu", "mobile", "", "导航") +
    '<div class="search">' +
    i("search") +
    '<input type="text" inputmode="search" id="query" aria-label="搜索" placeholder="搜索问题、资料和回答" value="' +
    h(term) +
    '">' +
    (term || tag
      ? b("clear", "", "close", "", "", "清空搜索")
      : "<kbd>/</kbd>") +
    "</div>" +
    
    (questions
      ? b("newq", "新建问题", "plus", "primary")
      : b("capture", "随手记", "plus", "primary"));
  status();
  body();
}
function go(v, id) {
  toast.classList.remove("show");
  folder = "";
  mode = "all";
  view = v;
  if (id) current = id;
  tag = term = "";
  modal.close();
  document.body.classList.remove("menu");
  render();
  window.scrollTo(0, 0);
}
function badge(x) {
  return x.sample ? '<small class="sample">示例</small>' : "";
}
function tags(m) {
  return m.tags.map((t) => b("tag", "# " + t, "", "tag", t)).join("");
}
function url(s) {
  try {
    return /^https?:\/\//i.test(s) ? new URL(s).href : null;
  } catch {
    return null;
  }
}
function source(m) {
  let s = m.source || "个人笔记";
  return (
    '<span class="source">' +
    i(url(s) ? "link" : "file") +
    (url(s)
      ? '<a rel="noopener noreferrer" target="_blank" href="' +
        h(url(s)) +
        '">' +
        h(s) +
        "</a>"
      : h(s)) +
    "</span>"
  );
}
function favorite(m) {
  return b(
    "fav",
    "",
    "star",
    m.fav ? "gold" : "sub",
    m.id,
    m.fav ? "取消收藏" : "收藏",
  );
}
function library() {
  return (
    '<div class="library">' +
    b("mode", "全部", "", mode === "all" ? "active" : "", "all") +
    b("mode", "收藏", "star", mode === "fav" ? "active" : "", "fav") +
    b(
      "mode",
      "已完成回答",
      "check",
      mode === "answers" ? "active" : "",
      "answers",
    ) +
    '<span class="grow"></span><select id="folder" aria-label="按文件夹筛选"><option value="">全部文件夹</option>' +
    db.folders
      .map(
        (t) =>
          "<option " +
          (folder === t ? "selected" : "") +
          ">" +
          h(t) +
          "</option>",
      )
      .join("") +
    "</select>" +
    b("folders", "", "more", "", "", "管理文件夹") +
    "</div>"
  );
}
function folders() {
  dialog(
    "管理文件夹",
    '<label>新文件夹<input id="newfolder" autofocus required></label>' +
      db.folders
        .map(
          (t) =>
            '<div class="line"><span class="grow">' +
            h(t) +
            "</span>" +
            b("rename", "", "edit", "", t, "重命名") +
            b("removefolder", "移除", "", "danger", t) +
            "</div>",
        )
        .join(""),
    "创建文件夹",
    () => {
      let name = $("#newfolder").value.trim();
      if (!name || db.folders.includes(name))
        return error("请填写不重复的文件夹名。");
      commit((d) => d.folders.push(name), "文件夹已创建");
    },
  );
}
function card(m, l) {
  return (
    '<article><div class="line">' +
    (!l
      ? '<small class="type">' +
        i(url(m.source) ? "link" : m.source ? "quote" : "file") +
        (url(m.source) ? "链接" : m.source ? "摘录" : "笔记") +
        "</small>"
      : "") +
    (l
      ? '<span class="num">[' +
        l.n +
        ']</span><select aria-label="资料 ' +
        l.n +
        ' 的立场" class="s' +
        l.s +
        '" data-stance="' +
        m.id +
        '">' +
        stances
          .map(
            (t, j) =>
              "<option " +
              (l.s === j ? "selected" : "") +
              ' value="' +
              j +
              '">' +
              t +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    badge(m) +
    (l?.stale?'<small class="staleSource">原引用已变化 · 仅显示当前版</small>':"")+
    '<span class="grow"></span>' +
    (l ? "" : favorite(m)) +
    (l
      ? b("options", "", "more", "sub", m.id, "更多操作")
      : b("editm", "", "edit", "sub", m.id, "编辑资料")) +
    "</div>" +
    '<button class="excerpt" data-a="detail" data-id="' +
    m.id +
    '">' +
    h([m.title,m.text || m.source].filter(Boolean).join(" · ")) +
    "</button><div>" +
    source(m) +
    '</div><div class="line bottom"><div class="grow">' +
    (m.folder ? '<small class="folder">' + h(m.folder) + "</small>" : "") +
    tags(m) +
    "</div>" +
    (l
      ? !Q().done
        ? b("cite", "引用", "quote", "cite", m.id)
        : ""
      : b("detail", related(m.id).length + " 个问题", "link", "sub", m.id)) +
    "</div></article>"
  );
}
function body() {
  if (blocked) {
    desk.innerHTML =
      "<h2>无法读取本地数据</h2><p>原始记录已保留。请检查浏览器的本地存储权限，或导出原始数据。</p>" +
      b("raw", "导出原始数据", "export", "outline");
    return;
  }
  if (view === "work") return work();
  let s = term.trim().toLowerCase(),
    matches = (t) => t.toLowerCase().includes(s);
  let ms = db.m.filter(
    (m) =>
      (!folder || m.folder === folder) &&
      (mode !== "fav" || m.fav) &&
      (!tag || m.tags.includes(tag)) &&
      matches([m.title,m.text, m.source, ...m.tags].join(" ")) &&
      (view !== "inbox" || !related(m.id).length),
  );
  let qs = (view==="search"||mode==="answers"?owner.published:db.q).filter(
    (q) =>
      (mode !== "answers" || q.done) &&
      (!folder || q.links.some((l) => M(l.id).folder === folder)) &&
      (!tag || q.links.some((l) => M(l.id).tags.includes(tag))) &&
      (matches(q.title) || matches(q.answer)),
  );
  const alltags = [...new Set(db.m.flatMap((m) => m.tags))];
  desk.innerHTML =
    '<div class="line"><h1 class="grow">' +
    names[view] +
    "</h1>" +
    (view !== "questions" && view !== "search"
      ? b("capture", "随手记", "plus", "primary quick")
      : "") +
    "</div>" +
    (["notes", "search"].includes(view) ? library() : "") +
    (view === "inbox" ? "<p>尚未关联问题的资料会留在这里。</p>" : "") +
    '<div class="filters">' +
    alltags
      .map((t) => b("tag", "# " + t, "", t === tag ? "active" : "tag", t))
      .join("") +
    (tag ? b("clear", "清空筛选", "close") : "") +
    "</div>" +
    (mode === "answers" ||
    view === "questions" ||
    (view === "search" && mode === "all")
      ? "<h3>问题与回答 · " +
        qs.length +
        "</h3>" +
        qs
          .map(
            (q) =>
              '<button data-a="open" data-id="' +
              q.id +
              '" class="row"><strong>' +
              h(q.title) +
              "</strong>" +
              badge(q) +
              "<small>" +
              q.links.length +
              " 条资料 · " +
              (q.done ? "已完成" : find(owner.published,q.id)?"修订稿":"草稿") +
              "</small>" +
              i("arrow") +
              "</button>",
          )
          .join("") +
        (!qs.length
          ? empty(
              view === "search"
                ? "没有匹配的问题或回答。"
                : mode === "answers"
                  ? "完成回答后，就能在这里找到。"
                  : "新建一个你想弄明白的问题。",
            )
          : "")
      : "") +
    (view !== "questions" && mode !== "answers"
      ? "<h3>资料 · " +
        ms.length +
        '　<small>最近更新</small></h3><div class="grid">' +
        ms.map((m) => card(m)).join("") +
        "</div>" +
        (!ms.length
          ? view === "notes" && !db.m.length
            ? '<div class="empty"><h2>从第一条资料开始</h2><p>记下一句话、一段摘录或一个网址，稍后再整理。</p>' +
              b("capture", "随手记", "plus", "primary") +
              "</div>"
            : empty("这里还没有匹配的资料。")
          : "")
      : "");
}
const empty = (t) => '<p class="empty">' + t + "</p>";
function citeMark(l){
  if(!l||!M(l.id))return "出处已失效";
  return b(l.stale?"currentSource":"detail","【"+l.n+"】"+(l.stale?"出处已改变 · 查看当前版":""),"","inline",l.id);
}
function refbtn(l) {
  if(l.stale)return b("currentSource","【"+l.n+"】出处已改变 · 查看当前版","","ref",l.id)+
    (Q().done?"":b("renew","核对并改引当前版","","sub",l.id));
  let m = M(l.id);
  return b(
    "detail",
    "【" + l.n + "】" + (m.source || m.text).slice(0, 38),
    "",
    "ref",
    m.id,
  );
}
function references() {
  const q = Q(),
    numbers = [...new Set(refs(q.answer))];
  $("#refs").innerHTML = numbers.length
    ? "<small>引用出处</small>" +
      numbers
        .map((n) => {
          const l = q.links.find((x) => String(x.n) === n);
          return l
            ? refbtn(l)
            : '<strong class="warn">【' + n + "】找不到出处，请修正</strong>";
        })
        .join("")
    : "<small>点击资料上的「引用」，在光标处插入出处。</small>";
  $("#count").textContent = q.answer.trim().length + " 字";
}
function priorAnswer(q){
  const saved=find(owner.published,q.id);
  if(q.done||!saved)return "";
  const text=h(saved.answer).replace(/【(\d+)】/g,(_,n)=>{
    const l=saved.links.find(x=>x.n===Number(n));
    return citeMark(l);
  });
  const summary=saved.links.some(l=>l.stale&&used(saved,l.id))?"上次正式回答 · 有出处需要核对":"上次正式回答 · 修订期间仍生效";
  return '<details class="previous" open><summary>'+summary+'</summary><p>'+text+'</p></details>';
}
function work() {
  let q = Q();
  desk.innerHTML =
    '<div class="line meta">' +
    i("question") +
    " 问题与引用 " +
    badge(q) +
    '<span class="grow"></span>' +
    b("jump", q.done ? "看判断" : "写判断", "pen", "jump") +
    (q.done?b("export","导出 Markdown","export","sub"):"") +
    '</div><div class="title"><h1>' +
    h(q.title) +
    "</h1>" +
    b("editq", "", "edit", "sub", "", "编辑问题") +
    "</div>" +
    '<div class="workspace"><section><div class="line section"><h2>' +
    i("stack") +
    "对照资料 <small>" +
    q.links.length +
    '</small></h2><span class="grow"></span>' +
    b("pick", "从记录选", "link", "sub") +
    b("add", "记录", "plus", "outline") +
    "</div>" +
    (q.links.map((l) => card(M(l.id), l)).join("") ||
      empty("记录一段摘录，或从记录中选择。每条资料都可以标注立场。")) +
    "</section>" +
    '<section><div class="line section"><h2>' +
    i("pen") +
    '我的判断</h2><span class="state">' +
    (q.done ? "已完成" : "草稿") +
    '</span><span class="grow"></span><small id="count"></small></div><div class="paper">' +
    (q.done
      ? '<div class="read">' +
        h(q.answer).replace(/【(\d+)】/g, (_, n) => citeMark(q.links.find(l=>l.n==n))) +
        "</div>"
      : '<textarea id="answer" aria-label="我的判断" placeholder="你现在怎么看？写下自己的判断，再用资料说明理由。">' +
        h(q.answer) +
        "</textarea>") +
    '<div id="refs"></div><div class="actions">' +
    (q.done
      ? b("reopen", "重新修订", "edit", "primary")
      : b("draft", "保存草稿", "", "outline") +
        (find(owner.published,q.id)?b("cancelRevision","取消修订"):"")+
        b("done", "完成回答", "check", "primary")) +
    "</div></div>"+priorAnswer(q)+"</section></div>";
  references();
  if ($("#answer")) {
    $("#answer").value = q.answer;
    $("#answer").setSelectionRange(q.answer.length, q.answer.length);
    $("#answer").oninput = (e) => {
      q.answer = e.target.value;
      q.sample = false;
      if (!dirty) save(db);
      references();
      $(".meta .sample")?.remove();
    };
  }
}
function dialog(title, content, ok, fn, extra = "") {
  const restoreFocus=document.activeElement;
  if(!modal.open)modal.onclose=()=>{if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true})};
  modal.innerHTML =
    '<form><div class="line"><h2 class="grow">' +
    title +
    "</h2>" +
    b("close", "", "close", "", "", "关闭") +
    "</div>" +
    content +
    '<p role="alert" id="error"></p>' +
    (ok
      ? '<div class="actions">' +
        extra +
        '<span class="grow"></span>' +
        b("close", "取消") +
        '<button class="primary">' +
        ok +
        "</button></div>"
      : "") +
    "</form>";
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    fn?.();
  };
  modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector("[autofocus]")?.focus();
}
function error(t) {
  $("#error").textContent = t;
  $("#error").scrollIntoView({ block: "nearest" });
}
function question(q) {
  dialog(
    q ? "编辑问题" : "新建问题",
    '<label>我想弄明白什么？<textarea id="title" autofocus required rows="3" placeholder="例如，每天读多久才能记住更多？">' +
      h(q?.title || "") +
      "</textarea></label>",
    "保存问题",
    () => {
      let title = $("#title").value.trim();
      if (!title) return error("请填写问题");
      let id = q?.id || uid();
      if (
        commit((d) => {
          if (q) Object.assign(find(d.q, id), { title, sample: false });
          else
            d.q.unshift({
              id,
              title,
              sample: false,
              links: [],
              answer: "",
              done: false,
              next: 1,
            });
        })
      )
        go("work", id);
    },
    q ? b("deleteq", "删除问题", "", "danger", q.id) : "",
  );
}
function link(q, id) {
  while (refs(q.answer).includes(String(q.next))) q.next++;
  q.links.push({ id, n: q.next++, s: 0 });
  q.sample = false;
}
function used(q, id) {
  const l = find(q.links, id);
  return l && refs(q.answer).includes(String(l.n));
}
function note(m, preset) {
  dialog(
    m ? "编辑资料" : "随手记",
    '<label>笔记或摘录<textarea autofocus id="text" rows="5" placeholder="写下灵感、原文，或直接粘贴网址">' +
      h(m?.text || "") +
      '</textarea></label><label>来源（选填）<input id="source" placeholder="书名、作者或 https://…" value="' +
      h(m?.source || "") +
      '"></label><label>标签（选填）<input id="tags" placeholder="用空格或逗号分隔" value="' +
      h(m?.tags.join(" ") || "") +
      '"></label><label>文件夹<select id="category"><option value="">未分类</option>' +
      db.folders
        .map(
          (t) =>
            "<option " +
            ((m ? m.folder : folder) === t ? "selected" : "") +
            ">" +
            h(t) +
            "</option>",
        )
        .join("") +
      "</select></label><fieldset><legend>关联问题 · 不选则放入收件箱</legend>" +
      db.q
        .map(
          (q) =>
            '<label class="choice"><input type="checkbox" value="' +
            q.id +
            '" ' +
            (preset === q.id || (m && find(q.links, m.id)) ? "checked" : "") +
            ">" +
            h(q.title) +
            "</label>",
        )
        .join("") +
      "</fieldset>",
    "保存资料",
    () => {
      let text = $("#text").value.trim(),
        source = $("#source").value.trim(),
        tags = [
          ...new Set(
            $("#tags")
              .value.split(/[，,\s]+/)
              .filter(Boolean),
          ),
        ],
        id = m?.id || uid();
      if (!text && !source) return error("请填写笔记或来源。");
      if (!source && url(text) && !/[\s]/.test(text)) source = text;
      if (/^[a-z][\w+.-]*:/i.test(source) && !url(source))
        return error("网址仅支持有效的 HTTP 或 HTTPS 链接。");
      let qs = $$("dialog input:checked").map((x) => x.value);
      if (related(id).some((q) => !qs.includes(q.id) && used(q, id)))
        return error("还有回答引用这条资料。请先在回答中去掉对应的【编号】。");
      if (
        m &&
        (text !== m.text || source !== m.source) &&
        [...db.q,...owner.published].some((q) => used(q, id)) &&
        !confirm("已有回答或修订稿引用此资料。修改后旧引用会标为已改变，核对前不再作为依据。继续吗？")
      )
        return;
      commit(
        (d) => {
          let item = {
            ...(m?.image ? { image: m.image } : {}), ...(m?.title ? {title:m.title}:{}), updated:Date.now(),
            id,
            text,
            source,
            tags,
            sample: false,
            timestamp: m ? m.timestamp || 0 : Date.now(),
            fav: m?.fav || false,
            folder: $("#category").value,
          };
          d.m = d.m.filter((x) => x.id !== id);
          d.m.unshift(item);
          for (const q of d.q) {
            let l = find(q.links, id);
            if (qs.includes(q.id) && !l) link(q, id);
            if (!qs.includes(q.id) && l) {
              q.links = q.links.filter((x) => x.id !== id);
              q.sample = false;
            }
          }
        },
        qs.length ? "已保存并关联" : "已放入收件箱",
      );
    },
    m ? b("deletem", "删除资料", "", "danger", m.id) : "",
  );
}
function detail(m,changed=false) {
  dialog(
    changed?"当前版资料":"资料原文",
    (changed?'<p class="staleSource">原引用依据已改变。下方仅为当前版，请勿作为当时的依据。</p>':"")+badge(m) +
      '<p class="original">' +
      h(m.text) +
      "</p>" +
      (m.image ? '<img class="attachmentOriginal" alt="记录配图" src="/private/'+h(owner.id)+'/'+h(m.image)+'">' : "") +
      source(m) +
      "<p>" +
      tags(m) +
      "</p>" +
      backlinks(m) +
      "<h3>关联问题</h3>" +
      (related(m.id)
        .map((q) => b("open", q.title, "question", "back", q.id))
        .join("") || "收件箱 · 尚未关联") +
      '<div class="actions">' +
      favorite(m) +
      b("editm", "编辑资料", "edit", "outline", m.id) +
      "</div>",
  );
}
function pick() {
  const list = db.m.filter((m) => !find(Q().links, m.id));
  dialog(
    "从记录选择",
    list.length
      ? '<input id="filter" autofocus aria-label="查找资料" placeholder="搜索笔记、来源或标签">' +
          list
            .map(
              (m) =>
                '<label class="choice"><input type="checkbox" value="' +
                m.id +
                '"><span>' +
                h(m.text) +
                "<br><small>" +
                h(m.source + " " + m.tags.join(" ")) +
                "</small></span></label>",
            )
            .join("")
      : empty("没有其他资料可选。") + b("add", "记录新资料", "plus", "outline"),
    list.length ? "关联所选" : "",
    () => {
      let ids = $$("dialog input:checked").map((e) => e.value);
      if (!ids.length) return error("请先选择资料。");
      commit(
        (d) => ids.forEach((id) => link(find(d.q, current), id)),
        "已关联",
      );
    },
  );
  if (list.length)
    $("#filter").oninput = (e) =>
      $$(".choice").forEach(
        (x) =>
          (x.hidden = !x.textContent
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
}
function download(name, text, type) {
  if(!access.verify())return;
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function markdown() {
  if(!Q()?.done||!access.verify())return;
  const q = Q(),
    esc = (s) =>
      s.replace(/([\\`*_{}[\]()<>#+.!|~-])/g, "\\$1").replaceAll("\n", "  \n");
  if (refs(q.answer).some((n) => !q.links.some((l) => String(l.n) === n)))
    return alert("请先修正找不到出处的引用。");
  let text =
    "# " +
    esc(q.title) +
    "\n\n" +
    esc(q.answer).replace(/【(\d+)】/g, "[^$1]") +
    "\n\n## 资料与来源\n\n";
  for (const l of q.links) {
    const m = M(l.id);
    if(l.stale){
      text+=(used(q,l.id)?"[^"+l.n+"]: ":"- 【"+l.n+"】")+"出处已改变，当前版不作为原引文。\n\n";
      continue;
    }
    text +=
      (used(q, l.id) ? "[^" + l.n + "]: " : "- 【" + l.n + "】") +
      stances[l.s] +
      " · " +
      (url(m.source)
        ? "<" + url(m.source) + ">"
        : esc(m.source || "个人笔记")) +
      " — " +
      esc(m.text).replaceAll("\n", "\n    ") +
      "\n\n";
  }
  download(
    "线索-" +
      q.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "").slice(0, 40) +
      ".md",
    text,
    "text/markdown",
  );
}
function data() {
  dialog(
    "数据与备份",
    "<p>备份当前空间的正式记录、素材、问题与引用。文件草稿、未完成回答、修订稿、作品和作品关联不在 JSON 里。含草稿与附件的完整灾备请使用本机整站快照。请定期导出备份，妥善保管明文文件。</p><p>" +
      owner.published.length +
      " 个已完成问题 · " +
      db.m.length +
      " 条资料</p>" +
      b("backup", "导出 JSON 备份", "export", "primary") +
      '<p>JSON 保存文字及本机配图引用。要连同图片迁移，请使用整站快照。</p><label>从 JSON 恢复（确认后替换当前内容）<input type="file" id="import" accept=".json,application/json"></label><p>仅移除未修改的示例。个人问题关联的示例资料将保留为普通资料。</p>' +
      b("clean", "移除示例", "", "danger"),
  );
  $("#import").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    let d;
    try {
      d = validate(JSON.parse(await f.text()));
    } catch {
      return error("备份文件无效，原数据未改变。");
    }
    if (!modal.open || !e.target.isConnected) return;
    if (
      confirm(
        "恢复 " +
          d.q.length +
          " 个问题和 " +
          d.m.length +
          " 条资料？将替换正式记录与回答，清理失效关联，保留本空间未完成稿。请确认已有备份。",
      ) &&
      save(d,true)
    ) {
      go(d.q.length ? "work" : "notes", d.q[0]?.id);
      say("恢复成功");
    }
  };
}
function action(a, id) {
  const q = Q(),
    m = M(id);
  switch (a) {
    case "mode":
      mode = id;
      body();
      break;
    case "fav":
      commit(
        (d) => Object.assign(find(d.m, id), { fav: !m.fav, sample: false }),
        m.fav ? "已取消收藏" : "已收藏",
      );
      break;
    case "folders":
      folders();
      break;
    case "rename":
    case "removefolder": {
      let name = "";
      if (a === "rename") {
        name = prompt("新的文件夹名", id)?.trim();
        if (!name || name === id) return;
        if (db.folders.includes(name)) return error("该文件夹名已存在。");
      } else if (!confirm("移除文件夹？文件夹里的资料都将保留。")) return;
      if (folder === id) folder = name;
      commit((d) => {
        d.folders = d.folders.filter((t) => t !== id);
        if (name) d.folders.push(name);
        for (const x of d.m) if (x.folder === id) x.folder = name;
      },name?"已同步移动文件与草稿":"文件与草稿已移到未分类",{from:id,to:name});
      break;
    }
    case "jump":
      $("#answer")?.focus();
      $(".paper").scrollIntoView({ block: "start" });
      break;
    case "options":
      dialog(
        "资料操作",
        b("detail", "查看原文", "file", "back", id) +
          b("editm", "编辑资料", "edit", "back", id) +
          b("fav", m.fav ? "取消收藏" : "收藏", "star", "back", id) +
          b("unlink", "解除关联", "link", "back danger", id),
      );
      break;
    case "menu":
      document.body.classList.toggle("menu");
      break;
    case "close":
      modal.close();
      break;
    case "open":
      go("work", id);
      break;
    case "questions":
    case "notes":
    case "inbox":
      go(a);
      break;
    case "newq":
      question();
      break;
    case "editq":
      question(q);
      break;
    case "capture":
      note();
      break;
    case "add":
      note(null, current);
      break;
    case "editm":
      note(m);
      break;
    case "currentSource":detail(m,true);break;
    case "renew":
      if(!q.done&&confirm("已核对当前原文，确认将这份修订稿改引当前版？原正式回答在提交前不会更改。"))
        commit(d=>{find(find(d.q,current).links,id).renew=true},"已改引当前版");
      break;
    case "detail":
      detail(m);
      break;
    case "pick":
      pick();
      break;
    case "tag":
      modal.close();
      if (view === "work" || view === "inbox") mode = "all";
      tag = tag === id ? "" : id;
      view = "search";
      render();
      window.scrollTo(0, 0);
      break;
    case "clear":
      go(questionEntry?"questions":"notes");
      $("#query").focus();
      break;
    case "deleteq":
      if (confirm("删除问题和回答？所有资料将保留。"))
        commit((d) => (d.q = d.q.filter((x) => x.id !== id)), "问题已删除");
      break;
    case "deletem":
      if (related(id).some((x) => used(x, id))||owner.published.some(x=>used(x,id)))
        return error("资料正被引用，请先从相关回答中移除引用。");
      if (
        confirm("删除这条资料及其与 " + related(id).length + " 个问题的关联？")
      )
        commit((d) => {
          d.m = d.m.filter((x) => x.id !== id);
          d.q.forEach((x) => (x.links = x.links.filter((l) => l.id !== id)));
        }, "已删除");
      break;
    case "unlink":
      if (used(q, id))
        return alert(
          "请先在回答中移除引用【" + find(q.links, id).n + "】，再解除关联。",
        );
      if (confirm("解除关联？原文仍保留在记录。"))
        commit((d) => {
          let x = find(d.q, current);
          x.links = x.links.filter((l) => l.id !== id);
          x.sample = false;
        }, "已解除关联");
      break;
    case "cite": {
      let t = $("#answer");
      t.setRangeText(
        "【" + find(q.links, id).n + "】",
        t.selectionEnd,
        t.selectionEnd,
        "end",
      );
      t.dispatchEvent(new Event("input"));
      t.focus();
      t.scrollIntoView({ block: "nearest" });
      break;
    }
    case "cancelRevision": {
      const kept=find(owner.published,current);
      if(kept&&confirm("放弃本次修订并恢复上次正式回答及其引用？"))commit(d=>{d.q[d.q.findIndex(x=>x.id===current)]=structuredClone(kept)},"已恢复正式回答");
      break;
    }
    case "draft":
      if (save(db)) say("草稿已保存");
      break;
    case "done":
    case "reopen":
      if(a==="done"&&q.links.some(l=>l.stale&&used(q,l.id)))return say("请先核对已改变的出处，或移除对应编号。");
      if (a === "done" && (!q.answer.trim()  || $("#refs .warn")))
        return say("请写下判断并检查引用。");
      commit(
        (d) =>
          Object.assign(find(d.q, current), {
            done: a === "done",
            sample: false,
          }),
        a === "done" ? "回答已完成" : "可继续修订",undefined,a==="done"?current:undefined,
      );
      break;
    case "export":
      markdown();
      break;
    case "data":
      data();
      break;
    case "backup":
    case "raw": {
      if(!access.verify())break;
      let packet;
      try{packet=request("/mine");if(packet.id!==owner.id||packet.generation!==access.generation)throw Error()}catch{access.shield();break}
      download(
        "线索备份-" + Date.now() + ".json",
        JSON.stringify(packet.notes, null, 2),
        "application/json",
      );
      break;
    }
    case "clean":
      if (![...db.m, ...db.q].some((x) => x.sample)) return say("已经没有示例");
      if (confirm("确认移除未修改的示例？你的内容和引用将保留。"))
        commit((d) => {
          d.q = d.q.filter((x) => !x.sample);
          d.m = d.m.filter(
            (x) => !x.sample || d.q.some((y) => find(y.links, x.id)),
          );
          d.m.forEach((x) => (x.sample = false));
        }, "示例已清理");
      break;
  }
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-a]");
  if (
    document.body.classList.contains("menu") &&
    !rail.contains(e.target) &&
    !modal.open
  ) {
    document.body.classList.remove("menu");
    return;
  }
  if (btn) {
    if (btn.dataset.a !== "menu") document.body.classList.remove("menu");
    action(btn.dataset.a, btn.dataset.id);
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "folder") {
    folder = e.target.value;
    body();
  }
  if (e.target.dataset.stance) {
    const q = Q();
    find(q.links, e.target.dataset.stance).s = +e.target.value;
    q.sample = false;
    e.target.className = "s" + e.target.value;
    $(".meta .sample")?.remove();
    save(db);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "query") {
    term = e.target.value;
    mode = "all";
    view = "search";
    body();
    window.scrollTo(0, 0);
    if ($(".search kbd"))
      $(".search kbd").outerHTML = b("clear", "", "close", "", "", "清空搜索");
  }
});
document.addEventListener("keydown", (e) => {
  if (access.locked||modal.open || e.isComposing) return;
  if (e.key === "Escape") document.body.classList.remove("menu");
  if (e.key === "/" && !e.target.matches("input,textarea,select")) {
    e.preventDefault();
    $("#query").focus();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === "s" && $("#answer")) {
    e.preventDefault();
    action("draft");
  }
});
render();

window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=true}});
window.onpageshow = (e) => {
  if(e.persisted)access.verify();
};
function openLinkedItem(){
  if(modal.open)modal.close();
  if(location.hash==="#manage-folders"&&location.pathname==="/materials")folders();
  else if(location.hash==="#backup"&&location.pathname==="/materials")data();
else if (M(location.hash.slice(1))) detail(M(location.hash.slice(1)));
else if (find(db.q, location.hash.slice(1))) go("work", location.hash.slice(1));
else if(location.hash)say("原对象已移除，未打开其他记录。");
}
openLinkedItem();
window.addEventListener("hashchange",openLinkedItem);
