const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  sharp = require("sharp"),
  { openDatabase } = require("./maintenance.cjs"),
  { promisify } = require("node:util");
const { resolve, join } = require("node:path");
const assets = resolve(__dirname, "../public");
// Only application resources get cache validators. Documents, HTML and every
// API response (including /public and /private media) always use no-store.
const staticFiles = new Set([
  "models.js", "models.css", "appearance.js", "finish.css", "main.js",
  "capture.js", "capture.css", "guard.js", "brain.js", "brain.css", "connection.js", "connection.css",
  "space.js", "space.css", "folio-themes.css", "folio-graph.js",
  "scene.js", "miniature-view.js", "miniatures.js", "materials.js", "landscape.js", "vendor/three.core.js",
  "graph-controls.css", "studio.css", "studio.js", "library.js", "account.js", "questions.js", "assistant.js",
  "folio-graph.css", "main.css", "galleryNavigation.js", "helper.js", "helper.css",
  "notes.js", "notes.css", "base.css", "0.jpg", "1.jpg", "2.jpg", "3.jpg",
  "workspace.css", "icons.js", "paper.webp", "xiansuo.svg",
  "sharing.js", "sharing.css", "vendor/qrcode.js", "exhibition.js", "exhibition.css",
]);
const types = {
  css: "text/css; charset=utf-8",
  js: "application/javascript; charset=utf-8",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};
async function serveStatic(req, res, file) {
  const full = join(assets, file);
  const { ino, size, mtimeNs, ctimeNs } = await fs.promises.stat(full, { bigint: true });
  // Include file identity and both timestamps so replacing a same-size asset
  // during an update also invalidates a WebView's cached copy.
  const key = crypto.createHash("sha256")
    .update([file, ino, size, mtimeNs, ctimeNs].join("/")).digest("base64url");
  const tag = '"' + key + '"';
  const matches = req.headers["if-none-match"]?.split(",")
    .some(value => value.trim() === "*" || value.trim().replace(/^W\//, "") === tag);
  const bytes = matches ? null : await fs.promises.readFile(full);
  res.setHeader("Cache-Control", "private, no-cache");
  res.setHeader("ETag", "W/" + tag);
  if (matches) res.statusCode = 304;
  else res.setHeader("Content-Type", types[file.split(".").pop()]);
  res.end(bytes);
}
const port = Number(process.env.ATELIER_PORT || 4493),
  host = "127.0.0.1:" + port,
  origin = "http://" + host;
async function start(){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error("请指定有效的本机端口。");
  let db,control,handle,insight,shares,stopping=false;
  const models=require("./model-assets.cjs").installed();
  const idle=new Set();
  let requests=0,closed=false;
  const finish=()=>{
    if(closed&&!requests){control?.close();db?.close()}
  };
  const server=http.createServer(async(req,res)=>{
    const socket=req.socket;
    idle.delete(socket);
    if(!handle||stopping){res.writeHead(503,{Connection:"close"});return res.end()}
    requests++;
    try{await handle(req,res)}finally{
      requests--;
      if(stopping&&!socket.destroyed)socket.end();
      finish();
    }
  });
  // Browser preconnects have no HTTP request yet. server.close() may otherwise
  // wait for them indefinitely. Never destroy an in-flight save.
  server.on("connection",socket=>{
    idle.add(socket);socket.once("close",()=>idle.delete(socket));
    if(stopping)socket.destroy();
  });
  function shutdown(){
    if(stopping)return;
    stopping=true;models.pause();insight?.close();shares?.close();
    server.close(()=>{closed=true;finish()});
    for(const socket of idle)socket.destroy();
  }
  // Reserve the port before opening this copy's database. An occupied port
  // must never trigger either a migration or a browser navigation.
  await new Promise((resolve,reject)=>{
    server.once("error",e=>reject(Error(origin+" 无法监听。"+(e.code==="EADDRINUSE"?"端口已占用，请换一个 ATELIER_PORT。":e.message))));
    server.listen(port,"127.0.0.1",resolve);
  });
  try{
    if(!process.env.ATELIER_DB)control=await require("./control.cjs").claim(shutdown);
    db=await openDatabase(process.env.ATELIER_DB || require("node:path").resolve(__dirname,"../data/studio.sqlite"));
  }catch(e){shutdown();throw e}
  if(stopping){db.close();return}
  process.once("SIGINT",shutdown);
const model = require("./model.cjs"), documents=require("./documents.cjs"), bindings=require("./bindings.cjs");
function social(g, me) {
  let rows = db
    .prepare("SELECT actor,target FROM social WHERE author=?")
    .all(g.id);
  const stat = (target) => ({
    count: rows.filter((r) => r.target === target).length,
    active: rows.some((r) => r.target === target && r.actor === me),
  });
  return {
    ...g,
    follow: stat(""),
    works: g.works.map((w) => ({ ...w, likes: stat(w.id) })),
  };
}
const sessions = new Map(),
  key = () => crypto.randomBytes(24).toString("hex"),
  get = (id) => db.prepare("SELECT id,rev,state FROM users WHERE id=?").get(id),
  uid = () => crypto.randomUUID();
const hash = (p, s) =>
  promisify(crypto.scrypt)(p, s, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  });
function check(ok, msg = "请求无效", status = 400) {
  if (!ok) throw Object.assign(new Error(msg), { status });
}
// A second service can write between our initial read and SQLite acquiring
// its write lock. Derived associations update state without bumping rev.
function saveState(row, data) {
  const result = db.prepare("UPDATE users SET state=?, rev=rev+1 WHERE id=? AND rev=? AND state=?")
    .run(JSON.stringify(data), row.id, row.rev, row.state);
  check(result.changes === 1, "其他窗口已更新资料，本次未覆盖。请核对后重试。", 409);
}
const clean = (v, n) => {
  check(typeof v === "string" && v.length <= n, "文本过长或格式有误");
  return v.trim();
};
const ids = (w) => [w.cover, ...w.images];
const publicKeys=["name","avatar","bio","skills","banner"];
// Legacy exhibition consent covers the work only. Profile fields require an explicit grant.
function disclosed(s,k,own=false){
  return (own||s.works.some(w=>w.live))&&Array.isArray(s.publicFields)&&s.publicFields.includes(k);
}
const publicText=x=>typeof x==="string"?x:"";
const mediaId=x=>typeof x==="string"&&!x.startsWith("note-")&&/^[a-z0-9-]{1,80}$/i.test(x)?x:"";
const displayed=row=>row&&JSON.parse(row.state).works.some(w=>w.live);
const pub = (s, id, own=false) => ({
  id,
  name: disclosed(s,"name",own) ? publicText(s.name) : "",
  bio: disclosed(s,"bio",own) ? publicText(s.bio) : "",
  avatar: disclosed(s,"avatar",own) ? (id==="demo"?s.avatar:mediaId(s.avatar)) : "",
  theme:["azure","classic","iris","graphite"].includes(s.theme)?s.theme:"azure",
  skills: disclosed(s,"skills",own) ? publicText(s.skills) : "",
  banner: disclosed(s,"banner",own) ? (id==="demo"?s.banner:mediaId(s.banner)) : "",
  sites: own||s.works.some(w=>w.live) ? (s.sites||[]).filter(x=>typeof x==="string"&&s.publicSites?.includes(x)).map(model.publicLink).filter(Boolean) : [],
  works: s.works
    .filter((w) => w.live)
    .map((w) => ({
      id: publicText(w.id),
      title: publicText(w.title),
      description: publicText(w.description),
      year: publicText(w.year),
      category: publicText(w.category),
      url: model.publicLink(publicText(w.url)),
      cover: id==="demo"?w.cover:mediaId(w.cover),
      images: (w.images||[]).map(mediaId).filter(Boolean),
      featured: w.featured===true,
      ...model.details(w),
    }))
    .sort((a, b) => +b.featured - +a.featured),
});
// A browser capability opens exactly one private workspace. Only its hash
// is stored, in a namespace beyond the 40-character login limit.
const loginCookie = "atelier_"+port;
const localCookie = "folio_device_" + port;
const deviceLogin = key => "local:" + crypto.createHash("sha256").update(key).digest("hex");
const personal = id => !!id && !!db.prepare("SELECT 1 FROM users WHERE id=? AND kind='device'").get(id);
const setDevice = (res, value) => res.setHeader("Set-Cookie",localCookie+"="+value+"; HttpOnly; SameSite=Strict; Path=/; Max-Age="+(value?31536000:0));
const sessionCookie = (id,recovered=false) => {
  const token=key();
  sessions.set(token,{id,recovered,generation:uid(),expires:Date.now()+43200000});
  return loginCookie+"="+token+"; HttpOnly; SameSite=Strict; Path=/";
};
async function jpeg(image) {
  check(typeof image==="string" && image.length<=11184812,"单张图片请控制在 8 MB 内");
  const data=Buffer.from(image,"base64");
  check(data.length<=8388608,"单张图片请控制在 8 MB 内");
  try {
    const src=sharp(data,{limitInputPixels:40000000});
    check(["jpeg","png","webp"].includes((await src.metadata()).format));
    return await src.rotate().resize(2200,2200,{fit:"inside",withoutEnlargement:true}).flatten({background:"#fff"}).jpeg({quality:90}).toBuffer();
  } catch { check(false,"请选择有效的 JPG、PNG 或 WebP 图片，最高 4000 万像素"); }
}
const blank = () => ({
  name: "",
  bio: "",
  avatar: "",
  publicFields: [],
  works: [],
  notes: { v: 1, q: [], m: [], folders: [] },
});
const demo = model.demo({
  publicFields:publicKeys,
  id: "demo",
  name: "林 川",
  bio: "沿着海岸行走，记录建筑如何切分光线与远方。",
  works: ["海的取景框", "赤土之上", "回旋的光", "浮屿"].map((title, j) => ({
    id: "w" + j,
    title,
    category: ["建筑影像", "建筑影像", "空间研究", "风景影像"][j],
    year: j < 2 ? "2026" : "2025",
    description: [
      "当屋顶压低，海面变成一条狭长的蓝线。红衣人停下的那一刻，建筑有了尺度。",
      "顺着弧墙向上走，天空逐渐从细线展开成一整片蓝。",
      "从楼梯下方仰望，一天的时间被投影在同一段曲面上。",
      "在海雾最浓的时候，岛屿看起来像是从水面升起的。",
    ][j],
    cover: j + ".jpg",
    images: [],
    featured: !j,
  })),
});
const validate = require("./check.cjs");
// The destination is a deployment setting, never a URL supplied by a workspace,
// a web request, a shared file or an imported note.
shares=require("./shares.cjs").createShares({
  db, origin:process.env.ATELIER_SHARE_ORIGIN||"https://xiansuo-gallery.quainthippo6.chatgpt.site",
  read(id){
    const r=get(id);
    return r && {state:JSON.parse(r.state),rev:r.rev};
  },
  project:(state,id)=>pub(state,id)
});
const brain=require("./analysis.cjs");
insight=brain.service({
  read:id=>JSON.parse(get(id).state),
  write:(id,s,prior)=>check(db.prepare("UPDATE users SET state=? WHERE id=? AND state=?").run(JSON.stringify(s),id,prior).changes===1,"资料已变化，未采纳迟到的回复。",409)
});
let pending = 0;
handle=async (req, res) => {
    const send = (x, type = "application/json") => {
      res.setHeader(
        "Content-Type",
        type + (type === "image/jpeg" ? "" : "; charset=utf-8"),
      );
      res.end(type === "application/json" ? JSON.stringify(x) : x);
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      check(req.headers.host === host, "仅限本机", 403);
      const path = req.url.split("?")[0];
      if (req.method === "GET" && path.startsWith("/") && staticFiles.has(path.slice(1))) {
        await serveStatic(req, res, path.slice(1));
        return;
      }
      const cookie = (req.headers.cookie || "").match(
          new RegExp("(?:^|; *)"+loginCookie+"=([a-f0-9]+)"),
        )?.[1],
        sess = sessions.get(cookie),
        device=(req.headers.cookie||"").split(/;\s*/).find(c=>c.startsWith(localCookie+"="))?.slice(localCookie.length+1),
        capability=/^[a-f0-9]{48}$/.test(device||"")?deviceLogin(device):null,
        localOwner=()=>capability&&db.prepare("SELECT id FROM users WHERE kind='device' AND login=?").get(capability)?.id,
        me = sess?.expires > Date.now() ? sess.id : localOwner() || null,
        local = personal(me);
      const generation=local?crypto.createHash("sha256").update("local-gen:"+capability).digest("hex"):sess?.generation||"";
      const active=()=>local?localOwner()===me:!!me&&sessions.get(cookie)===sess&&sess.expires>Date.now();
      const auth = () => check(me&&active(), "请重新验证当前空间", 401);
      if (req.method === "GET") {
        if (path === "/favicon.ico") return await serveStatic(req, res, "xiansuo.svg");
        if (path === "/session") {
          if(!me && !capability)setDevice(res,key());
          return send({id:me,local,generation});
        }
        if (path === "/sandbox")
          return send({ ...demo, graph: model.graph(demo) });
        if (path === "/mine"||path==="/working") {
          auth();
          let r = get(me);
          return send({
            id: me,
            rev: r.rev,
            ...documents.project(JSON.parse(r.state),path==="/working"),
            local,generation,recovered:!!sess?.recovered,
          });
        }
        if(path==="/profile-preview"){
          auth();
          const row=get(me),s=JSON.parse(row.state);
          check(!displayed(row),"展出状态已变化，请刷新个人中心。",409);
          // Select fields through the same allowlist, using private media paths in the UI.
          return send(pub(s,me,true));
        }
        if (path === "/authors")
          return send(
            db
              .prepare("SELECT id,state FROM users WHERE kind='account'")
              .all()
              .map((r) => pub(JSON.parse(r.state), r.id))
              .filter((x) => x.works.length)
              .map((x) => ({
                name: x.name,
                id: x.id,
                cover: x.works[0].cover,
              })),
          );
        if (path.startsWith("/gallery/")) {
          let id = path.slice(9);
          if (id === "demo") return send(pub(demo, "demo"));
          let r = get(id);
          check(displayed(r)&&!personal(id), "展厅不存在", 404);
          return send(social(pub(JSON.parse(r.state), id), me));
        }
        if (/^\/(public|private)\//.test(path)) {
          let [, scope, id, mid] = path.split("/"),
            r = get(id);
          check(r, "不可用", 404);
          let s = JSON.parse(r.state);
          if (scope === "private") check(me === id, "仅作者可见", 403);
          else
            check(
              !personal(id) && !mid?.startsWith("note-") && mid &&
                ((mid === s.avatar && disclosed(s,"avatar")) ||
                  (mid === s.banner && disclosed(s,"banner")) ||
                  s.works.some((w) => w.live && ids(w).includes(mid))),
              "作品已撤下",
              404,
            );
          let img = db
            .prepare("SELECT data FROM media WHERE id=? AND owner=?")
            .get(mid, id);
          check(img, "图片不存在", 404);
          return send(img.data, "image/jpeg");
        }
        let file;
        if (["/notes","/questions","/materials"].includes(path)) {
          if(!me){res.writeHead(302,{Location:"/studio?return="+encodeURIComponent(path)});return res.end()}
          file = "notes.html";
        } else if (
          path === "/" || path === "/index.html" || path === "/showcase" ||
          path === "/studio" ||
          path === "/explore" ||
          /^\/u\/[\w-]+$/.test(path)
        )
          file = "home.html";
        else
          check(false, "不存在", 404);
        return send(await fs.promises.readFile(join(assets, file)), "text/html");
      }
      check(
        req.method === "POST" &&
          req.headers.origin === origin &&
          req.headers["content-type"] === "application/json",
        "请求来源无效",
        403,
      );
      let parts = [],
        len = 0;
      for await (let c of req) {
        len += c.length;
        check(len < 15000000, "请求超限");
        parts.push(c);
      }
      const a = JSON.parse(Buffer.concat(parts).toString());
      if(path==="/model-assets"){
        check(a && Object.keys(a).length===1 && ["status","download","pause"].includes(a.action),"无效的模型操作");
        return send(await models.action(a.action));
      }
      if(path==="/access"){auth();check(me===a.id&&(!a.generation||a.generation===generation),"空间或会话已切换",403);return send({id:me,generation})}
      if (path === "/login" || path === "/register" || path === "/bind" || path==="/verify") {
        if(path==="/verify"){auth();check(!local&&a.id===me&&generation===a.generation,"请先设置本机登录方式",403)}
        if(path==="/bind")check(local&&me===a.id,"请先进入自己的本机空间",403);
        else check(!local,"请先为本机空间设置登录方式，避免遗失记录。",409);
        const login = clean(a.login,128).toLowerCase();
        // Legacy expanded names may still authenticate. Never issue another
        // expanded identity, and never accept device credentials as a login.
        if(path==="/register"||path==="/bind")check(login.length<=40,"登录名转换为小写后不能超过 40 个字符。原空间不变。");
        check(
          login &&
            typeof a.password === "string" &&
            a.password.length >= 8 &&
            a.password.length <= 128,
          "请填写账号，密码需 8 至 128 位",
        );
        let r = db.prepare("SELECT * FROM users WHERE kind='account' AND login=?").get(login),
          salt = r?.salt || key();
        check(pending < 3, "请稍后再试");
        pending++;
        let pass;
        try {
          pass = await hash(a.password, salt);
        } finally {
          pending--;
        }
        if(path==="/bind"){
          check(!r,"此登录名已存在，请换一个。原记录仍在本机空间。");
          check(Number.isSafeInteger(a.rev), "本机资料已变化，请刷新后重试", 409);
          const bound = db.prepare("UPDATE users SET login=?, salt=?, password=?, kind='account', rev=rev+1 WHERE id=? AND kind='device' AND login=? AND rev=?")
            .run(login, salt, pass, me, capability, a.rev);
          check(bound.changes === 1, "本机资料已变化，请刷新后重试", 409);
          insight.invalidate(me,generation);
          res.setHeader("Set-Cookie",[sessionCookie(me),localCookie+"=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"]);
          return send({});
        }
        if (path === "/register") {
          check(!r, "账号已存在");
          r = { id: uid() };
          db.prepare("INSERT INTO users(id,login,salt,password,rev,state) VALUES(?,?,?,?,0,?)").run(
            r.id,
            login,
            salt,
            pass,
            JSON.stringify(blank()),
          );
        } else
          check(
            r && crypto.timingSafeEqual(pass, r.password),
            "账号或密码不正确",
            401,
          );
        if(path==="/verify"){auth();check(r.id===me,"请使用自己的本机凭据",403);sess.recovered=true;return send({verified:true})}
        if(a.expected)check(r.id===a.expected,"请登录打开本页时的原账号",403);
        if(me)insight.invalidate(me,generation);
        sessions.delete(cookie);
        res.setHeader("Set-Cookie",sessionCookie(r.id,path==="/login"));
        return send({id:r.id});
      }
      if(a.generation!==undefined)check(me&&active()&&generation===a.generation,"空间或会话已改变",401);
      if (path === "/sandbox-ask")
        return send(
          await require("./assistant.cjs")(demo, { ...a, model: false }, true),
        );
      if (path === "/visitor") {
        const rec = get(a.author),
          g =
            a.author === "demo"
              ? pub(demo, "demo")
              : displayed(rec) && !personal(a.author) && pub(JSON.parse(rec.state), a.author);
        check(g, "展厅不存在", 404);
        const reply=await require("./assistant.cjs")(g,a,false);
        if(a.author!=="demo")check(get(a.author)?.rev===rec.rev,"展厅已更新，请重新打开",409);
        return send(reply);
      }
      // Author-private document drafts are separate from the canonical notes.
      if(["/record","/record-edit","/draft","/discard"].includes(path)){
        const draft=path==="/draft",discard=path==="/discard",first=a.begin===true&&!discard;
        const attempt=a.requestId||uid();
        check(typeof attempt==="string"&&/^[a-f0-9-]{32,36}$/.test(attempt),"保存标识无效");
        if(first)check(capability&&(!me||local)&&!a.id,"请启用本机 Cookie，或登录后保存。",403);
        else {auth();check(a.id===me,"当前账号已切换，请重新打开记录页",403)}
        const image=a.image?await jpeg(a.image):null;
        if(!first)auth();
        const author=(first?localOwner():me)||uid();
        const row=get(author),data=row?JSON.parse(row.state):blank();
        data.drafts ||= [];
        const current=data.drafts.find(d=>d.id===a.document);
        const original=a.note?data.notes.m.find(n=>n.id===a.note):null;
        const ack=data.receipts?.find(v=>v.requestId===attempt);
        const fingerprint=crypto.createHash("sha256").update(JSON.stringify([path,a.document,a.note,a.draftRev,a.base,a.title,a.text,a.tags,a.folder,a.folderKey,a.source,a.links,a.targets,a.keepImage,a.removeImage,a.image,...(a.createFolder===true?["createFolder"]:[]),...(a.folderAction?[a.folderAction]:[]),...(a.noAnalysis?["noAnalysis"]:[]),...(a.copy?["copy"]:[])])).digest("hex");
        if(ack){
          check(ack.fingerprint===fingerprint,"重试的内容不同，请保留本页输入。",409);
          const target=draft?current:data.notes.m.find(n=>n.id===ack.note);
          check(discard?!current:target?.requestId===attempt&&ack.version===(draft?target.requestId:documents.base(data,target)),"保存后原稿又有更新，请另存本页内容。",409);
          return send({id:author,note:ack.note,requestId:attempt,version:ack.version,rev:ack.rev,folderKey:ack.folderKey,duplicate:true});
        }
        if(first)check(!row,"另一个窗口已开始记录，请重新打开本机空间。",409);
        else check(row&&row.rev===a.rev,"其他窗口有更新。输入已保留，重试前请确认。",409);
        const id=a.document||uid();
        check(typeof id==="string"&&/^[a-f0-9-]{36}$/.test(id),"文档标识无效");
        const committed=data.documents?.[id];
        if(committed&&(!a.note||committed.note!==a.note))
          check(false,"该文件已正式保存，请重试以核对首份记录。",409);
        if(current||a.draftRev)check(current&&current.requestId===a.draftRev&&current.note===(a.note||null),"这份草稿已在其他窗口修改，请保留当前输入后再重新打开。",409);
        if(a.note&&!discard)check(original,"原记录已删除，不能直接覆盖。",409);
        const linksFor=n=>documents.linksFor(data,n);
        const base=documents.base(data,original);
        if(!discard&&original){
          check(a.base===base&&(!current||current.base===base),"打开时的原稿或关联已经变化，不能覆盖。可另存新文件。",409);
          check(!data.drafts.some(d=>d.note===original.id&&d.id!==id),"另一窗口已有草稿，请保留当前输入。",409);
        }
        let stored,folderKey;
        if(discard){
          check(current,"找不到草稿。");
          data.drafts=data.drafts.filter(d=>d.id!==id);
        }else{
          const text=clean(a.text,30000),title=clean(a.title??original?.title??"",120);
          // The editor distinguishes following the stored document from
          // moving it. Legacy explicit keyed moves/creates remain supported.
          const action=a.folderAction;
          if(action!==undefined){
            check(["keep","move","create"].includes(action?.mode)&&
              (action.mode==="create")===(a.createFolder===true),"请重新选择文件夹。",409);
            if(action.mode==="create")check(action.document===id&&action.rev===(row?.rev||0),
              "这次新建目录的请求已失效，请重新新建。",409);
            if(action.mode==="move")check(typeof a.folder==="string","请重新选择文件夹。",409);
          }
          const inherit=action?.mode==="keep"||(!action&&a.folder===undefined&&a.createFolder!==true);
          const folder=inherit?(current?.folder??original?.folder??""):clean(a.folder??"",80);
          const source=clean(a.source??current?.source??original?.source??"",30000);
          if(!draft && source!==original?.source && /^[a-z][\w+.-]*:/i.test(source))check(/^https?:\/\//i.test(source)&&URL.canParse(source),"来源链接请使用 http 或 https");
          const tags=[...new Set((a.tags||[]).map(t=>clean(t,60)).filter(Boolean))];
          const links=[...new Set(a.links??linksFor(original))];
          check(tags.length<=100,"最多添加 100 个标签");
          check(links.every(x=>typeof x==="string"&&x.length<=62),"关联格式无效");
          if(a.links)bindings.verifyTargets(data,links,a.targets);
          const selectedKey=inherit?(folder?bindings.keys(data)[folder]:undefined):a.folderKey;
          folderKey=bindings.folderFor(data,folder,selectedKey,a.createFolder===true);
          const attachment=image?"note-"+uid():a.removeImage?"":a.keepImage??current?.image??original?.image??"";
          if(attachment&&!image)check(typeof attachment==="string"&&/^note-[a-f0-9-]{36}$/.test(attachment)&&db.prepare("SELECT 1 FROM media WHERE owner=? AND id=?").get(author,attachment),"图片不存在或没有访问权限");
          check(draft?text||title||attachment||source:text||source,"请先写下内容");
          const content={title,text,source,tags,folder,image:attachment,updated:Date.now(),requestId:attempt};
          if(draft){
            check(!original||!data.drafts.some(d=>d.note===original.id&&d.id!==id),"该记录已有草稿，请打开现有草稿。",409);
            const versions=a.links?a.targets:bindings.targets(data);
            const proof=Object.fromEntries(links.map(x=>[x,versions[x]]));
            data.drafts=[{...content,noAnalysis:a.noAnalysis===true,copy:a.copy===true,id,note:a.note||null,links,proof,base:current?.base??base},...data.drafts.filter(d=>d.id!==id)];
          }else{
            if(current)check(current.base===base,"原记录或关联已变化。请先导出保留草稿，并重新打开原记录。",409);
            const oldLinks=linksFor(original);
            const note=original||{id:uid(),source:"",fav:false,timestamp:Date.now()};
            const before=original?{...original}:null;
            Object.assign(note,content,{sample:false});
            if(!attachment)delete note.image;
            if(!title)delete note.title;
            if(!original)data.notes.m.unshift(note);
            bindings.sourceEdited(data,before,note);
            const valid=new Set(model.graph(data).nodes.filter(n=>n.type!=="topic").map(n=>n.id));
            for(const rid of links)check(valid.has(rid)&&rid!=="n"+note.id,"关联对象已变化，请重新选择。");
            for(const rid of oldLinks)if(!links.includes(rid))model.connect(data,"n"+note.id,rid,true);
            for(const rid of links)if(!oldLinks.includes(rid))model.connect(data,"n"+note.id,rid);
            data.drafts=data.drafts.filter(d=>d.id!==id);
            stored=note.id;
            if(a.noAnalysis===true)brain.exclude(data,stored);
          }

        }
        const next=(row?.rev||0)+1;
        const version=discard?"":draft?attempt:documents.base(data,data.notes.m.find(n=>n.id===stored));
        if(stored)(data.documents||={})[id]={note:stored,requestId:attempt,version};
        data.receipts=[{requestId:attempt,version,folderKey,note:stored,rev:next,fingerprint},...(data.receipts||[]).slice(0,127)];
        const delta=stored?brain.changed(data,row?JSON.parse(row.state):null):null;
        db.exec("BEGIN IMMEDIATE");
        try{
          if(!row){
            const created = db.prepare("INSERT INTO users(id,login,salt,password,rev,state,kind) VALUES(?,?,?,?,?,?,'device') ON CONFLICT(login) DO NOTHING")
              .run(author,capability,key(),crypto.randomBytes(64),next,JSON.stringify(data));
            check(created.changes === 1, "另一个窗口已开始记录，请重新打开本机空间。", 409);
          }else saveState(row, data);
          if(image&&!discard){
            const target=draft?data.drafts[0]:data.notes.m.find(n=>n.id===stored);
            db.prepare("INSERT INTO media VALUES(?,?,?)").run(target.image,author,image);
          }
          db.exec("COMMIT");
        }catch(e){db.exec("ROLLBACK");throw e}
        if(delta)insight.committed(author,generation,delta);
        return send({id:author,note:stored,rev:next,requestId:attempt,version,folderKey});
      }
      auth();
      if (path === "/logout") {
        check(!local,"请设置登录名和密码，确保退出后可以找回记录。");
        if(me)insight.invalidate(me,generation);
        sessions.delete(cookie);
        res.setHeader(
          "Set-Cookie",
          loginCookie+"=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/",
        );
        return send({});
      }
      check(a.id === me, "当前账号已切换，请刷新", 403);
      if(path==="/shares"){
        check(!local && a.generation===generation,"请设置并验证本机口令后再分享。",403);
        if(["connect","create","update"].includes(a.op)){
          check(sess?.recovered,"请先在本机验证登录名和口令。",403);
          check(get(me)?.rev===a.rev,"作品或资料有更新，请刷新后再试。",409);
        }
        const value=await shares.handle(a,{owner:me,active});
        auth();
        return send(value);
      }
      if(path==="/brain"){
        check(a.generation===generation,"当前会话已变化",403);
        const versioned=["localMode","localRun","detail","preview","answer","retry","analyze","exclude","allow"].includes(a.op);
        if(versioned)check(a.rev===get(me)?.rev,"其他窗口已修改资料，请刷新后重新核对。",409);
        if(a.op==="localRun" || (a.op==="localMode"&&a.enabled) || (a.op==="allow"&&a.mode==="review")){
          check((await models.action("status")).phase==="ready","请先下载本机语义模型。",409);
          auth();
        }
        const result=await insight.handle(a,{owner:me,generation,active});
        if(versioned)check(a.rev===get(me)?.rev,"资料已更新，请重新核对。",409);
        auth();return send({...result,revision:get(me).rev});
      }
      if (path === "/react") {
        const r = get(a.author);
        check(!local && !personal(a.author) && displayed(r) && a.author !== me, "请选择其他作者");
        const target = clean(a.target, 64);
        check(
          !target ||
            JSON.parse(r.state).works.some((w) => w.live && w.id === target),
          "作品已撤下",
        );
        db.prepare(
          a.active
            ? "INSERT OR IGNORE INTO social VALUES(?,?,?)"
            : "DELETE FROM social WHERE actor=? AND author=? AND target=?",
        ).run(me, a.author, target);
        return send({});
      }
      if (path === "/upload") {
        const img=await jpeg(a.image);auth();
        let mid = uid();
        db.prepare("INSERT INTO media VALUES(?,?,?)").run(mid, me, img);
        return send({ mid });
      }
      let delta;
      const r = get(me),
        s = JSON.parse(r.state);
      check(a.rev === r.rev, "其他窗口已更改，请刷新后重试", 409);
      const media = (id) => {
        check(
          typeof id === "string" && !id.startsWith("note-") &&
            db
              .prepare("SELECT 1 FROM media WHERE owner=? AND id=?")
              .get(me, id),
          "图片无效",
        );
        return id;
      };
      if (path === "/ask"){
        const verify=()=>{
          auth();const current=get(me);
          check(current?.rev===r.rev&&JSON.parse(current.state).insights?.policyEpoch===s.insights?.policyEpoch,
            "资料或模型授权已变化，请重新检索",409);
        };
        const reply=await require("./assistant.cjs")(s,a,true,verify);
        verify();
        return send({...reply,policyEpoch:s.insights?.policyEpoch||""});
      }
      if (path === "/theme") {
        check(["azure", "classic", "iris", "graphite"].includes(a.theme));
        s.theme = a.theme;
      } else if (path === "/relation") {
        if(!a.remove||a.targets)bindings.verifyTargets(s,[a.x,a.y],a.targets);
        model.connect(s, a.x, a.y, a.remove === true);
      } else if (path === "/settings") {
        s.agent = {
          name: clean(a.name, 30),
          preference: clean(a.preference, 180),
          model: clean(a.model, 80),
        };
      } else if (path === "/clip") {
        let text = clean(a.text, 15000);
        check(text);
        s.notes.m.unshift({
          id: uid(),
          text,
          timestamp: Date.now(),
          source: "助手摘编",
          tags: ["私密草稿"],
          sample: false,
          fav: false,
          folder: "",
        });
      } else if(path==="/curate"){
        const ids=a.order,featured=a.featured,live=s.works.filter(w=>w.live);
        check(Array.isArray(ids)&&Array.isArray(featured)&&ids.length===live.length&&
          new Set(ids).size===ids.length&&ids.every(id=>live.some(w=>w.id===id))&&
          featured.every(id=>ids.includes(id)),"展出作品有变，请刷新后再编排",409);
        let i=0;
        const index=new Map(live.map(w=>[w.id,w]));
        s.works=s.works.map(w=>w.live?index.get(ids[i++]):w);
        for(const w of live)w.featured=featured.includes(w.id);
      } else if (path === "/profile") {
        if(a.publicFields!==undefined){
          check(Array.isArray(a.publicFields)&&a.publicFields.every(k=>publicKeys.includes(k)),"公开字段无效");
          s.publicFields=[...new Set(a.publicFields)];
        }
        if(a.sites!==undefined){
          check(Array.isArray(a.sites)&&a.sites.length<=5,"最多填写 5 个个人链接");
          s.sites=[...new Set(a.sites.map(x=>clean(x,500)).filter(Boolean))];
          for(const url of s.sites)check(model.publicLink(url),"个人链接应为外部 HTTP 或 HTTPS 地址，不能包含登录信息。");
          check(a.publicSites===undefined||Array.isArray(a.publicSites),"需逐条选择公开链接");
          s.publicSites=s.sites.filter(url=>a.publicSites?.includes(url));
        }
        s.skills = clean(a.skills || "", 200);
        s.banner = a.banner ? media(a.banner) : "";
        s.name = clean(a.name, 50);
        s.bio = clean(a.bio, 300);
        s.avatar = a.avatar ? media(a.avatar) : "";
      } else if (path === "/knowledge") {
        try {
          validate(a.notes);
        } catch {
          check(false, "知识库格式有误");
        }
        for (const n of [...a.notes.m, ...a.notes.q])
          n.timestamp = model.when(n.timestamp);
        for(const note of a.notes.m){
          if(note.title!==undefined)note.title=clean(note.title,120);
          if(note.updated!==undefined)note.updated=model.when(note.updated);
          if(note.image)check(typeof note.image==="string" && /^note-[a-f0-9-]{36}$/.test(note.image) &&
            db.prepare("SELECT 1 FROM media WHERE owner=? AND id=?").get(me,note.image),
            "备份引用的私密图片不在当前空间，未覆盖原资料。请使用整站快照。");
        }
        // Older import clients did not identify replacement explicitly. Treat
        // changing the contents behind an existing id as replacement in that case.
        const oldEntries=new Map(s.notes.m.map(n=>[n.id,n]));
        const unmarked=a.replace===undefined&&a.notes.m.some(n=>{
          const prior=oldEntries.get(n.id);
          return prior&&(n.text!==prior.text||n.source!==prior.source||n.image!==prior.image);
        });
        documents.reconcile(s,a.notes,a.replace===true||unmarked,a.folderChange,a.complete);
        // Legacy/import payloads must not schedule a bulk backfill. Only a
        // single explicit non-replacement save can initiate analysis here.
        delta=brain.changed(s,JSON.parse(r.state),a.replace!==false,a.replace===true||unmarked);
        if(delta.diff.length>1)delta.diff=[];
      } else {
        const j = s.works.findIndex((w) => w.id === a.wid),
          w = s.works[j];
        if (path !== "/work" || a.wid) check(w, "找不到作品", 404);
        if(local)check(path!=="/toggle" && !(path==="/work"&&a.live===true),"本机空间仅保存草稿，请设置登录方式后再展出。",403);
        if((path==="/toggle"&&!w.live)||(path==="/work"&&a.live===true))check(sess?.recovered,"展出前请先验证本机登录名和密码",403);
        if (path === "/work") {
          let item = {
            id: w?.id || uid(),
            title: clean(a.title, 120),
            description: clean(a.description, 6000),
            category: clean(a.category, 40),
            year: clean(a.year, 12),
            url: clean(a.url, 1000),
            cover: a.cover ? media(a.cover) : "",
            timestamp: w ? model.when(w.timestamp) : Date.now(),
            images: a.images.map(media),
            featured: a.featured === true,
            live: a.live === true,
            notes: a.notes.filter((n) => s.notes.m.some((m) => m.id === n)),
          };
          check(
            item.title && item.images.length <= 8,
            "标题必填，详情图最多 8 张",
          );
          item.privateUrl=clean(a.privateUrl??w?.privateUrl??"",2000);
          check(!item.privateUrl||(/^https?:[/][/]/i.test(item.privateUrl)&&URL.canParse(item.privateUrl)),"私密链接需使用 HTTP 或 HTTPS");
          for (let k of model.fields)
            item[k] = clean(a[k] || "", k === "stack" ? 300 : k==="proofLabel"?48:6000);
          for (let k of ["url", "repo", "docs", "demoUrl","proofUrl"])
            check(
              !item[k] || model.publicLink(item[k]),
              "公开链接请使用不含凭据的外部 HTTP 或 HTTPS 地址，内部地址请放到私密链接。",
            );
          item.sections = (a.sections || [])
            .map((t) => ({
              title: clean(t.title, 80),
              body: clean(t.body, 6000),
            }))
            .filter((t) => t.body);
          item.notes = [...new Set(item.notes)];
          if (w) s.works[j] = item;
          else s.works.push(item);
        } else if (path === "/delete") s.works.splice(j, 1);
        else if (path === "/toggle") w.live = !w.live;
        else if (path === "/move") {
          let k = j + (a.up ? -1 : 1);
          check(s.works[k]);
          [s.works[j], s.works[k]] = [s.works[k], w];
        } else check(false);
      }
      if (s.relations) {
        const valid = new Set(model.graph(s).nodes.map((n) => n.id));
        s.relations = s.relations.filter((p) => p.every((id) => valid.has(id)));
      }
      if(["/relation","/work","/delete"].includes(path))delta=brain.changed(s,JSON.parse(r.state),true);
      // A change in what the author allows to be shared and the resulting
      // delivery queue entry must commit together, even without a connection.
      if(["/work","/toggle","/delete","/move","/curate","/profile","/theme"].includes(path)){
        db.exec("BEGIN IMMEDIATE");
        try{
          saveState(r,s);
          shares.changed(me);
          db.exec("COMMIT");
        }catch(e){ db.exec("ROLLBACK");throw e }
      }else saveState(r, s);
      if(delta)insight.committed(me,generation,delta);
      send({ rev: r.rev + 1,...(path==="/knowledge"?{published:s.notes.q,working:documents.split(s).working}:{}) });
    } catch (e) {
      res.statusCode = e.status || 400;
      send({ error: e.status ? e.message : "保存失败，请检查输入或本机存储" });
    }
  };
  console.log(origin+"  |  Ctrl+C to stop");
  if(process.argv.includes("--launch"))require("./control.cjs").openScreen(origin+"/studio#records");
}
start().catch(e=>{console.error('启动中止。',e.message);process.exitCode=1});
