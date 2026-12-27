const fields = [
  "role",
  "team",
  "stack",
  "problem",
  "plan",
  "challenge",
  "result",
  "verification",
  "proofLabel",
  "proofUrl",
  "code",
  "repo",
  "docs",
  "demoUrl",
];
function publicLink(value) {
  if(!/^https?:\/\//i.test(value)||!URL.canParse(value))return "";
  const url=new URL(value),host=url.hostname.replace(/\.$/,"");
  if(url.username||url.password||!host.includes(".")||/(^|\.)(localhost|internal|local|lan)$/.test(host)||
    /^(0|127|10|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7]))\./.test(host))return "";
  return value
}
function details(w){
  const out=Object.fromEntries(fields.map(k=>[k,typeof w[k]==="string"?w[k]:""]))
  out.sections=Array.isArray(w.sections)?w.sections.filter(t=>typeof t?.title==="string"&&typeof t.body==="string").map(({title,body})=>({title,body})):[]
  for(const k of ["repo","docs","demoUrl","proofUrl"])out[k]=publicLink(out[k])
  if(!out.proofUrl)out.proofLabel=""
  return out
}
const when = (x) =>
  Number.isSafeInteger(x) && x > 0 && x < 8640000000000000 ? x : 0;
function graph(s) {
  const nodes = [],
    edges = [],
    seen = new Set(),
    topics = new Map();
  function edge(source, target, kind, label, editable = false) {
    const id = JSON.stringify([source, target, kind]);
    if (!seen.has(id)) {
      seen.add(id);
      edges.push({ id, source, target, kind, label, editable });
    }
  }
  function topic(id, name, kind) {
    if (!name?.trim()) return;
    const key = name.trim().normalize("NFKC").toLowerCase();
    if (!topics.has(key)) {
      const t = {
        id: "t" + key,
        type: "topic",
        title: name.trim(),
        summary: "共同主题",
        timestamp: 0,
      };
      topics.set(key, t);
      nodes.push(t);
    }
    edge(
      id,
      topics.get(key).id,
      kind,
      (kind === "tag" ? "标签 · " : "专题 · ") + name,
    );
  }
  for (const n of s.notes.m) {
    let id = "n" + n.id;
    nodes.push({
      id,
      type: "note",
      title: n.title || (n.sample&&n.source?n.source:n.text || n.source).slice(0, 40),
      summary: n.sample && n.source ? n.text : [n.source, n.text].join(" ").trim(),
      timestamp: when(n.timestamp),
    });
    n.tags.forEach((t) => topic(id, t, "tag"));
    topic(id, n.folder, "topic");
  }
  for (const w of s.works) {
    let id = "w" + w.id;
    nodes.push({
      id,
      type: "work",
      title: w.title,
      summary: [w.description, w.stack, w.role, w.result, w.plan, w.problem, w.challenge,
        w.verification, w.proofLabel, w.proofUrl, w.team, w.code, w.repo, w.demoUrl, w.docs,
        ...(w.sections || []).map(s=>s.title+" "+s.body)]
        .filter(Boolean)
        .join(" · "),
      timestamp: when(w.timestamp),
    });
    for (const n of w.notes)
      edge(id, "n" + n, "work-note", "作品的创作记录", true);
    for (const t of (w.stack || "").split(/[,，、;；\s]+/)) topic(id, t, "tag");
    topic(id, w.category, "topic");
  }
  for (const q of s.notes.q) {
    if(q.done!==true)continue;
    const links = q.links.filter((l) => !l.stale && q.answer.includes("【" + l.n + "】"));
    const outdated=q.links.some(l=>l.stale&&q.answer.includes("【"+l.n+"】"));
    if (links.length||outdated) {
      nodes.push({
        id: "q" + q.id,
        type: "note",
        title: q.title,
        summary: outdated?"回答中有出处已改变，请回原文核对。":q.answer,
        timestamp: when(q.timestamp),
      });
      for (const l of links)
        edge("q" + q.id, "n" + l.id, "reference", "回答引用【" + l.n + "】");
    }
  }
  const valid = new Set(
    nodes.filter((n) => n.type !== "topic").map((n) => n.id),
  );
  for (const [x, y] of s.relations || [])
    if (valid.has(x) && valid.has(y)) edge(x, y, "manual", "手动关联", true);
  return { nodes, edges };
}
function connect(s, x, y, remove = false) {
  const g = graph(s);
  if (
    x === y ||
    ![x, y].every((id) =>
      g.nodes.some((n) => n.type !== "topic" && n.id === id),
    )
  )
    {if(remove){s.relations=(s.relations||[]).filter(p=>!(p.includes(x)&&p.includes(y)));return}throw Error()}
  if (x[0] === "n" && y[0] === "w") [x, y] = [y, x];
  if (x[0] === "w" && y[0] === "n") {
    let w = s.works.find((w) => w.id === x.slice(1));
    w.notes = w.notes.filter((n) => n !== y.slice(1));
    if (!remove) w.notes.push(y.slice(1));
  } else {
    const pair = [x, y].sort();
    s.relations = (s.relations || []).filter(
      (p) => p[0] !== pair[0] || p[1] !== pair[1],
    );
    if (!remove) s.relations.push(pair);
  }
}
function demo(base) {
  const now = new Date(),
    last = (i) =>
      new Date(now.getFullYear(), now.getMonth() - 1, i + 1, 10).getTime();
const examples=[
    ["单机存储的取舍","我选 SQLite，是因为笔记和索引可以装在同一份文件中。离线使用时，不必另开数据库服务。","SQLite 架构选型"],
    ["事务边界与一致性","一条记录和它的关联需要一起提交。试着在第二步中断写入，回滚后不应留下半条关系。","SQLite 架构选型"],
    ["检索前先划定范围","先按作者和目录缩小范围，再给剩余片段排序，能避免在搜索结果中混入无关资料。","SQLite 本地搜索"],
    ["命中片段的上下文","只展示文件名很难判断命中原因。高亮第一次出现的词，前后各留一小段原文。","SQLite 本地搜索 交互设计"],
    ["索引重建策略","把路径、更新时间和正文索引分开维护。仅移动文件时更新路径即可。","SQLite 本地搜索"],
    ["多窗口编辑的冲突","保存时带上读取时的版本号。若另一个窗口已经提交，就保留输入并提示重新确认。","SQLite 接口设计"],
    ["列表查询的负担","列表只查询标题和图片标识。用户打开详情后，再读取完整图片。","SQLite 接口设计"],
    ["从快照验证恢复","在另一份文件中恢复，再比对记录、引用和图片。备份完成并不代表已经验证可恢复。","SQLite 架构选型"],
    ["FTS5 最小复现","建立三条样例索引，用 offline 作完整词查询。两条匹配，另一条只有 online 的文本不应出现。","SQLite 本地搜索"],
    ["日期未知的旧资料","导入时保留未知日期，不把今天当成几年前的创作时间。","SQLite 接口设计"],
    ["搜索结果的返回位置","从详情回到列表时，恢复此前的主题、筛选条件与键盘焦点。","SQLite 交互设计"],
    ["资料卡的阅读顺序","先给出原标题和匹配的那一句，来源路径可以后置。这样更容易判断是否要继续看。","交互设计 本地搜索"],
    ["检索接口的分页","先计算符合条件的记录总数，分页只限制当次展示的内容。","接口设计 本地搜索"],
    ["接口失败后的重试","写入失败时保留正文，只针对这次提交给出重试入口。","接口设计 交互设计"],
    ["单机与协作的界线","先拆分离线写作与共享阅读两种场景，再决定哪些模块需要持久化会话。","架构选型 接口设计"],
    ["海岸的水平线","等红衣人走进光里，檐口和海平面之间就有了可以辨认的尺度。","空间影像"],
    ["弧墙与斜阳","靠近墙面时几乎看不到台阶的转折，后退到阴影里才找到那条完整的弧线。","空间影像"],
    ["灰阶里的光口","旋转楼梯的暗部不必全部提亮。保留阴影，反而能看见光线沿扶手移动。","空间影像"],
    ["薄雾中的分层","用远景的山脊对齐海面，等帆船与岛屿之间留出一段空白。","风景影像"],
    ["站台的第一次停顿","旅客在岔路口停下时，视线里先出现的是广告牌，方向标识被立柱挡住。","田野调研"],
    ["换乘路径的观察点","在站台、楼梯口和换乘通道分别拍摄视线高度的照片，比只看平面图更容易发现遮挡。","田野调研 空间影像"],
    ["把观察变成界面","导视与搜索都有同一个问题：人在转向之前，需要知道接下来的位置和返回路径。","田野调研 交互设计"],
    ["先听原话，再做归类","访谈记录里先保留受访者自己的说法。把我的判断单列，避免后来误把解释当作原话。","田野调研"],
    ["搜索空态的下一步","找不到资料时，让人看清当前筛选，再给出清除条件的入口。","本地搜索 交互设计"],
    ["离线原型的范围","第一版只处理文本与本地图片。多人实时编辑涉及另一套冲突处理方式，先留在范围外。","架构选型"],
    ["图片说明的留白","照片下方只保留作品名和年份，把长说明留给打开详情的人。","空间影像 交互设计"]
  ];
  const recent=i=>new Date(now.getFullYear(),now.getMonth(),now.getDate()-i,9).getTime()
  const notes=examples.map(([source,text,tags],i)=>({
    id:"s"+i,text,source,tags:tags.split(" "),folder:"",sample:true,fav:false,
    timestamp:i<9?last(i):i<11?new Date(now.getFullYear(),now.getMonth(),1,0,i).getTime():i>=20?recent(25-i):new Date(now.getFullYear(),now.getMonth()-2,i+1,10).getTime()
  }));
  const tech = {
    title:"拾页 · 离线资料索引",id:"index",category:"技术项目",year:"2026",
    description:"从散落的研究笔记里找回原文，断网也能按关键词定位文件。",
    role:"设计索引结构、检索流程与验收用例",stack:"SQLite, FTS5",team:"独立原型 · 演示案例",
    problem:"文件名往往只有日期。想找一次离线评审的决定，要逐份打开笔记。",
    plan:"把相对路径和正文写入 SQLite 的 FTS5 虚拟表。只索引正文，命中后返回路径，原文件留在本地。",
    challenge:"路径中也可能含有检索词。将 path 设为 UNINDEXED，避免把文件名误算成正文命中。",
    result:"三条样本中命中两条，排除了仅文件名含关键词的样本。",
    verification:"在启用 FTS5 的空白 SQLite 数据库中运行下方 SQL，结果应依次为 a.md、b.md。此例只验证英文整词匹配，不衡量中文分词效果或大规模性能。",
    code:"CREATE VIRTUAL TABLE pages USING fts5(path UNINDEXED, body);\nINSERT INTO pages VALUES ('a.md','offline review'),\n  ('b.md','offline notes'), ('offline.md','online review');\nSELECT path FROM pages WHERE pages MATCH 'offline' ORDER BY path;",
    proofLabel:"SQLite FTS5 技术说明",proofUrl:"https://www.sqlite.org/fts5.html",
    cover:"",images:[],notes:["s0","s2","s4","s8","s11"],timestamp:recent(0)
  };
  const other = {
    id:"field",category:"研究",title:"候车时刻 · 导视研究",description:"从第一次到站的旅客视角，梳理换乘中的信息断点。",
    role:"用户研究",sections:[{title:"研究路径",body:"沿站台、楼梯和换乘通道记录停顿位置，并对照站内指示牌的可见范围。"}],
    result:"形成站内观察清单和导视原型。",year:"2025",cover:"",images:[],notes:["s19","s20","s21","s22"],timestamp:recent(2)
  };
  const works=[tech,base.works[0],other,base.works[1],base.works[2],base.works[3]].map((w,i)=>({
    notes:[[],["s15","s20"],[],["s16"],["s17"],["s18"]][i],live:true,timestamp:recent(i),...w
  }));
  return {
    ...base,name:"林川 · 示例",bio:"用代码整理信息，用影像观察空间。这里收录我的工具原型与田野练习。",
    skills:"开发, 视觉研究, 建筑影像",theme:"classic",banner:"3.jpg",works,notes:{v:1,q:[],m:notes,folders:[]},rev:0,
  };
}

module.exports = { details, fields, graph, connect, when, demo, publicLink };
