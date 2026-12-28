"use strict";

// Management credentials and the delivery queue never enter users.state.
// A link remembers its own public snapshot so narrowing a manual share never
// publishes unrelated edits. Only an explicit update can expand its scope.
const {randomBytes, randomUUID, createHmac} = require("node:crypto");
const {publicLink, details} = require("./model.cjs");
const profileKeys = ["name","avatar","bio","skills","banner"];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const bytesLimit = 16 * 1024 * 1024;
const text = value => typeof value === "string" ? value : "";
const media = id => /^[a-z0-9-]{1,80}$/i.test(text(id)) && !/^note-/i.test(id) ? id : "";
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const failure = (message,status=400) => Object.assign(new Error(message), {status});
function check(ok,message,status) { if(!ok) throw failure(message,status) }
const conflict = "分享已更新，请刷新列表后重试。";
const unavailable = "未能连接分享服务，请检查网络后重试。";
const passwordRequired = "请编辑分享并重新输入访问密码，未自动发送。";
const remoteChanged = "云端版本已变化，请重新核对分享内容。";
const expired = link => !!link.expired || (link.expiresAt>0 && link.expiresAt<=Date.now());
const scopeOf = ({workIds,fields,sites}) => ({workIds,fields,sites});
const publicId = (link,kind,id) => createHmac("sha256",link.salt)
  .update(kind+"/"+id).digest("base64url").slice(0,24);

function selection(values,available,limit) {
  check(Array.isArray(values) && values.length<=limit &&
    values.every(v=>typeof v==="string" && available.includes(v)) &&
    new Set(values).size===values.length, "仅能分享已展出的作品和已允许公开的资料。");
  return values.slice();
}

function snapshot(link,view) {
  const gallery={title:link.title};
  for(const key of profileKeys) {
    const field=link.fields.includes(key)?view[key]:"";
    gallery[key]=key==="banner" || key==="avatar" ? media(field) : text(field);
  }
  gallery.theme=["azure","classic","iris","graphite"].includes(view.theme)?view.theme:"azure";
  gallery.sites=link.sites.slice();
  gallery.works=view.works.filter(w=>link.workIds.includes(w.id)).map(w=>({
    id:w.id, title:text(w.title), category:text(w.category), year:text(w.year),
    description:text(w.description), url:publicLink(text(w.url)), featured:w.featured===true,
    cover:media(w.cover), images:(w.images||[]).map(media).filter(Boolean), ...details(w),
  }));
  return gallery;
}

// In manual mode remove withdrawn content immediately, but never substitute
// new images, new links or other unconfirmed edits while performing a removal.
function narrow(saved,current) {
  const result=structuredClone(saved);
  for(const key of profileKeys) {
    if(!current[key] || (["avatar","banner"].includes(key) && current[key]!==saved[key])) result[key]="";
  }
  result.sites=current.sites;
  const visible=new Map(current.works.map(w=>[w.id,w]));
  result.works=result.works.filter(w=>visible.has(w.id));
  for(const work of result.works) {
    const next=visible.get(work.id);
    for(const key of Object.keys(work)) {
      if(typeof work[key]==="string" && !next[key]) work[key]="";
    }
    for(const key of ["cover","url","repo","docs","demoUrl","proofUrl"]) {
      if(next[key]!==work[key]) work[key]="";
    }
    if(!work.proofUrl) work.proofLabel="";
    work.images=work.images.filter(id=>next.images.includes(id));
    if(next.sections.length<work.sections.length)
      work.sections=work.sections.filter(s=>next.sections.some(other=>same(s,other)));
  }
  return result;
}

function createShares({db,origin,project,read,fetch=globalThis.fetch}) {
  const destination=new URL(origin);
  check(destination.origin===origin && (destination.protocol==="https:" ||
    (destination.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(destination.hostname))),
    "分享服务地址无效。");
  db.exec(`
    CREATE TABLE IF NOT EXISTS share_accounts (
      origin TEXT NOT NULL, owner TEXT NOT NULL, token TEXT NOT NULL,
      PRIMARY KEY(origin,owner)
    );
    CREATE TABLE IF NOT EXISTS share_links (
      origin TEXT NOT NULL, owner TEXT NOT NULL, slug TEXT NOT NULL,
      creation TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(origin,owner,slug), UNIQUE(origin,owner,creation)
    );
  `);
  const account=owner=>db.prepare("SELECT token FROM share_accounts WHERE origin=? AND owner=?").get(origin,owner)?.token;
  const get=(owner,slug)=>{
    const row=db.prepare("SELECT data FROM share_links WHERE origin=? AND owner=? AND slug=?").get(origin,owner,slug);
    return row && JSON.parse(row.data);
  };
  const links=owner=>db.prepare("SELECT data FROM share_links WHERE origin=? AND owner=? ORDER BY rowid DESC")
    .all(origin,owner).map(row=>JSON.parse(row.data));
  const put=(owner,link)=>db.prepare(`INSERT INTO share_links VALUES(?,?,?,?,?)
    ON CONFLICT(origin,owner,slug) DO UPDATE SET data=excluded.data`)
    .run(origin,owner,link.slug,link.creation,JSON.stringify(link));
  const controllers=new Set(), workers=new Map(), secrets=new Map(), connecting=new Set();
  let closed=false;
  function requireAccount(owner) {
    check(db.prepare("SELECT kind FROM users WHERE id=?").get(owner)?.kind==="account",
      "请先设置本机口令并登录。",403);
  }
  function transaction(work) {
    if(db.isTransaction) return work();
    db.exec("BEGIN IMMEDIATE");
    try { const result=work(); db.exec("COMMIT"); return result }
    catch(error) { db.exec("ROLLBACK"); throw error }
  }
  function source(owner) {
    requireAccount(owner);
    const row=read(owner);
    check(row,"请先设置本机口令并登录。",403);
    const view=project(row.state,owner);
    const live=new Set(row.state.works.filter(w=>w.live===true).map(w=>w.id));
    const fields=profileKeys.filter(k=>Array.isArray(row.state.publicFields) && row.state.publicFields.includes(k));
    const sites=(view.sites||[]).filter(site=>Array.isArray(row.state.publicSites) &&
      row.state.publicSites.includes(site) && publicLink(text(site)));
    const works=view.works.filter(w=>live.has(w.id));
    return {rev:row.rev,view:{...view,works},fields,sites,ids:works.map(w=>w.id)};
  }
  function present(link) {
    const {slug,title,workIds,fields,sites,auto:sync,expiresAt,createdAt,updatedAt,version,changed}=link;
    const status=link.revoked?"revoked":link.task?.op==="revoke"?"revoking":
      expired(link)?"expired":link.error?"failed":link.task?"pending":"live";
    return {slug,url:origin+"/s/"+slug,title,workIds,fields,sites,auto:sync,
      protected:link.task?.password==="set" || link.protected,expiresAt,createdAt,updatedAt,
      ...(link.task?.password==="set"&&link.error?{reenterPassword:true}:{}),
      version,changed:!!changed,status,...(link.error?{error:link.error}:{})};
  }
  function list(owner,slug) {
    return {connected:!!account(owner),origin,links:links(owner).map(present),...(slug?{slug}:{})};
  }
  function requireLink(owner,slug) {
    check(typeof slug==="string" && /^[\w-]{24}$/.test(slug),"分享不存在。",404);
    const link=get(owner,slug);
    check(link,"分享不存在。",404);
    return link;
  }

  async function request(op,payload,token) {
    const body=JSON.stringify(payload);
    check(Buffer.byteLength(body)<=bytesLimit,"分享内容超过 16 MB，请减少作品或配图。",413);
    check(!closed,"服务已关闭。",503);
    const controller=new AbortController();
    controllers.add(controller);
    try {
      const response=await fetch(origin+"/api/v1/"+op,{
        method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
        headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]),body,
      });
      if(!response.ok) {
        await response.body?.cancel?.();
        const messages={
          400:"分享内容或授权码无效，请重新核对。",
          401:"发布凭据无效，请重新连接分享服务。",
          403:"没有权限管理该分享。",404:"云端分享不存在。",
          409:remoteChanged,413:"分享内容超过限制，请减少作品或配图。",
          429:"请求过于频繁，请稍后重试。",
        };
        return {failed:response.status,message:messages[response.status]||unavailable};
      }
      return {value:await response.json()};
    } catch {
      // Never reflect service bodies, fetch exceptions, credentials or passwords.
      return {failed:503,message:unavailable};
    } finally { controllers.delete(controller) }
  }

  function pack(owner,link) {
    const task=link.task;
    const payload={slug:link.slug,version:link.version,requestId:task.id};
    if(task.op==="revoke") return payload;
    if(task.days!==undefined && (!link.expiresAt || (task.days && Date.now()+task.days*86400000<link.expiresAt)))
      payload.days=task.days;
    if(task.password==="set") {
      check(secrets.has(task.id),passwordRequired,409);
      payload.password=secrets.get(task.id);
    } else if(task.password==="clear") payload.password="";
    const images=Object.create(null);
    let total=0;
    function image(id) {
      if(!id) return "";
      const key=publicId(link,"image",id);
      if(images[key]) return key;
      check(media(id) && Object.keys(images).length<64,"最多分享 64 张公开图片。",413);
      const row=db.prepare("SELECT data FROM media WHERE owner=? AND id=?").get(owner,id);
      check(row?.data?.length,"分享图片缺失，请重新选择。");
      total+=4*Math.ceil(row.data.length/3);
      check(total<=bytesLimit,"分享图片超过 16 MB，请减少配图。",413);
      images[key]=Buffer.from(row.data).toString("base64");
      return key;
    }
    const gallery=structuredClone(link.gallery);
    gallery.avatar=image(gallery.avatar);
    gallery.banner=image(gallery.banner);
    for(const w of gallery.works) {
      w.id=publicId(link,"work",w.id);
      w.cover=image(w.cover);
      w.images=w.images.map(image);
    }
    return {...payload,gallery,images};
  }

  function enqueue(link,op,options={}) {
    link.task={op,id:randomUUID(),...options};
    delete link.error;
    delete link.retryAt;
    link.attempts=0;
    link.changed=false;
  }
  function markRevoked(link) {
    link.revoked=true;
    link.auto=false;
    link.changed=false;
    delete link.gallery;
    delete link.confirmed;
    delete link.task;
    delete link.issued;
    delete link.error;
    delete link.retryAt;
  }
  function reconcile(owner,link,current) {
    if(link.revoked || link.task?.op==="revoke") return;
    if(expired(link)) return;
    const scope={
      workIds:link.workIds.filter(id=>current.ids.includes(id)),
      fields:link.fields.filter(k=>current.fields.includes(k)),
      sites:link.sites.filter(url=>current.sites.includes(url)),
    };
    const reduced=Object.keys(scope).some(key=>scope[key].length!==link[key].length);
    // A previously submitted scope may still be live while the next one is
    // offline. Do not wait for a lost password to remove a withdrawn work.
    const lost=prior=>prior && (prior.workIds.some(id=>!current.ids.includes(id)) ||
      prior.fields.some(k=>!current.fields.includes(k)) || prior.sites.some(url=>!current.sites.includes(url)));
    const unsafe=lost(link.confirmed) || lost(link.issued?.scope);
    Object.assign(link,scope);
    if(!link.workIds.length || (unsafe && link.task?.password==="set" && !secrets.has(link.task.id))) {
      enqueue(link,"revoke");
    } else {
      const desired=snapshot(link,current.view);
      const next=link.auto ? desired : narrow(link.gallery,desired);
      const needsWrite=reduced || !same(link.gallery,next);
      if(!link.version && !link.issued && link.retryAt===0) {
        // A local validation failure is not consent to silently try a new
        // first publication when the author later removes an image.
        link.gallery=next;
        link.changed=!same(next,desired);
        put(owner,link);
        return;
      }
      if(needsWrite) {
        const pending=link.task;
        const id=pending?.id;
        // A protected publication is never retried as an unprotected one.
        // If its password was lost and access must shrink, withdraw instead.
        if(pending?.password==="set" && !secrets.has(id)) {
          if(!reduced && same(narrow(link.gallery,desired),link.gallery)) return;
          enqueue(link,"revoke");
        } else {
          link.gallery=next;
          enqueue(link,"publish",{days:pending?.days,password:pending?.password});
          if(secrets.has(id)) secrets.set(link.task.id,secrets.get(id));
        }
      }
      const changed=!same(next,desired);
      if(!needsWrite && link.changed===changed) return;
      link.changed=changed;
    }
    put(owner,link);
  }
  function changed(owner) {
    if(closed || !account(owner)) return;
    const scheduled=[];
    transaction(()=>{
      const rows=links(owner).filter(link=>!link.revoked && link.task?.op!=="revoke");
      if(!rows.length) return;
      const current=source(owner);
      for(const link of rows) {
        const previous=link.task?.id;
        reconcile(owner,link,current);
        if(link.task && previous!==link.task.id) scheduled.push(link.slug);
      }
    });
    // The caller may still be inside its save transaction. Read the durable
    // queue again after commit. A rolled-back change must not trigger a send.
    if(scheduled.length) queueMicrotask(()=>{
      if(!closed) for(const slug of scheduled) schedule(owner,slug);
    });
  }

  const validMeta=(value,slug)=>value?.slug===slug && Number.isSafeInteger(value.version) &&
    value.version>0 && ["live","revoked","expired"].includes(value.status) &&
    typeof value.protected==="boolean" && ["createdAt","updatedAt","expiresAt"].every(key=>
      Number.isSafeInteger(value[key]) && value[key]>=0);
  function ack(link,meta,id) {
    if(meta.version<link.version) return;
    const {version,createdAt,updatedAt,expiresAt}=meta;
    Object.assign(link,{version,createdAt,updatedAt,expiresAt,protected:meta.protected,expired:meta.status==="expired"});
    if(meta.status==="revoked") return markRevoked(link);
    if(link.issued?.id===id) {
      link.confirmed=link.issued.scope;
      delete link.issued;
    }
    if(link.task?.id===id) {
      delete link.task;
      delete link.error;
      delete link.retryAt;
    }
  }
  function recordError(owner,slug,id,message,retry) {
    if(closed) return;
    transaction(()=>{
      const link=get(owner,slug);
      if(link?.task?.id!==id) return;
      link.error=message;
      link.attempts=(link.attempts||0)+1;
      link.retryAt=retry ? Date.now()+Math.min(900000,15000*2**Math.min(link.attempts,6)) : 0;
      put(owner,link);
    });
  }
  // A network timeout may occur after the remote commit. An exact request ID,
  // not merely a higher version, is required before accepting the receipt.
  async function inspect(owner,slug,token,forDelivery=false) {
    const result=await request("stats",{slug},token);
    check(!closed,"服务已关闭。",503);
    const meta=result.value;
    if(result.failed===404 && forDelivery) {
      transaction(()=>{
        const link=requireLink(owner,slug);
        check(!link.version,remoteChanged,409);
        link.submitted=true;
        delete link.issued;
        put(owner,link);
      });
      return;
    }
    check(!result.failed,result.message,result.failed);
    check(validMeta(meta,slug),"未能确认云端状态。",502);
    applyReceipt(owner,slug,meta,forDelivery);
    return meta;
  }
  function applyReceipt(owner,slug,meta,forDelivery=false) {
    transaction(()=>{
      const link=requireLink(owner,slug);
      if(link.revoked) return;
      check(meta.version>=link.version,remoteChanged,409);
      const ours=!!meta.latestRequestId &&
        (link.issued?.id===meta.latestRequestId || link.task?.id===meta.latestRequestId);
      const conflict=!ours && meta.version>link.version && meta.status!=="revoked";
      ack(link,meta,ours?meta.latestRequestId:null);
      if(conflict) {
        delete link.issued;
        if(link.task?.op!=="revoke") {
          link.error=remoteChanged;
          link.auto=false;
          link.changed=true;
          link.retryAt=0;
        }
      } else if(forDelivery && !ours && link.issued?.version===meta.version) {
        delete link.issued;
      }
      put(owner,link);
    });
  }

  async function deliver(owner,slug) {
    while(!closed) {
      const link=get(owner,slug);
      const token=account(owner);
      if(!link?.task || !token || link.revoked || link.retryAt===0 || link.retryAt>Date.now()) return;
      const {id,op}=link.task;
      if(op==="publish" && expired(link)) return;
      let keepPassword=false;
      try {
        if(link.issued) {
          await inspect(owner,slug,token,true);
          const next=!closed && get(owner,slug);
          keepPassword=next?.task?.id===id && !next.issued && next.retryAt!==0 && !expired(next);
          continue;
        }
        if(op==="revoke" && !link.version && !link.submitted) {
          transaction(()=>{
            const current=requireLink(owner,slug);
            if(current.task?.id===id && !current.issued && !current.version) {
              markRevoked(current);
              put(owner,current);
            }
          });
          continue;
        }
        const payload=pack(owner,link);
        const ready=transaction(()=>{
          const current=requireLink(owner,slug);
          if(current.task?.id!==id || current.version!==link.version || current.issued) return false;
          if(!link.version) current.submitted=true;
          current.issued={id,version:link.version,scope:scopeOf(link)};
          put(owner,current);
          return true;
        });
        if(!ready) continue;
        const result=await request(op,payload,token);
        if(closed) return;
        if(result.failed===409) {
          await inspect(owner,slug,token,true);
          const next=!closed && get(owner,slug);
          if(next?.task?.id===id && !(op==="revoke" && next.version>link.version))
            recordError(owner,slug,id,remoteChanged,op==="revoke");
          continue;
        }
        check(!result.failed,result.message,result.failed);
        const meta=result.value;
        check(validMeta(meta,slug) && meta.version===link.version+1 &&
          meta.status===(op==="publish"?"live":"revoked") &&
          (link.task.password!=="set" || meta.protected),"未能确认云端更新。",502);
        transaction(()=>{
          const current=requireLink(owner,slug);
          if(current.issued?.id!==id) return;
          ack(current,meta,id);
          put(owner,current);
        });
      } catch(error) {
        if(closed) return;
        const retry=!error.status || error.status===429 || error.status>=500;
        recordError(owner,slug,id,error.status?error.message:unavailable,retry);
      } finally { if(!keepPassword) secrets.delete(id) }
    }
  }
  function schedule(owner,slug) {
    const key=owner+"/"+slug;
    if(!workers.has(key)) {
      const job=deliver(owner,slug).catch(()=>{
        // Do not let a background network or disk failure undo a local save.
        // Pending work is durable and checked again on the next sweep.
      }).finally(()=>workers.delete(key));
      workers.set(key,job);
    }
    return workers.get(key);
  }
  function sweep(starting=false) {
    if(closed) return;
    for(const {owner} of db.prepare("SELECT owner FROM share_accounts WHERE origin=?").all(origin)) {
      try {
        requireAccount(owner);
        if(starting) changed(owner);
        for(const link of links(owner)) {
          if(link.task && link.retryAt!==0 && (starting || !link.retryAt || link.retryAt<=Date.now())) {
            if(starting && link.retryAt) {
              transaction(()=>{
                const current=get(owner,link.slug);
                if(current?.task?.id===link.task.id) { delete current.retryAt;put(owner,current) }
              });
            }
            schedule(owner,link.slug);
          }
        }
      } catch { /* Skip inaccessible libraries. No data is sent from them. */ }
    }
  }
  const timer=setInterval(sweep,30000);
  timer.unref();
  queueMicrotask(()=>sweep(true));

  function edit(owner,a,current,link) {
    const creating=!link;
    if(creating) {
      const now=Date.now();
      link={slug:randomBytes(18).toString("base64url"),salt:randomBytes(32).toString("base64url"),
        creation:a.requestId||randomUUID(),version:0,protected:false,expiresAt:0,createdAt:now,updatedAt:now};
    }
    check(typeof (a.title??"")==="string" && (a.title||"").length<=60,"展名请控制在 60 字内。");
    check(a.auto===undefined || typeof a.auto==="boolean","请选择同步方式。");
    const workIds=selection(a.workIds,current.ids,40);
    check(workIds.length,"请选择至少一件已展出的作品。");
    const fields=selection(a.fields||[],current.fields,profileKeys.length);
    const sites=selection(a.sites||[],current.sites,5);
    const options={};
    if(creating || a.days!==undefined) {
      const days=a.days??0;
      check([0,7,30].includes(days),"请选择有效期限。");
      // A routine edit must not reset a limited link's lifetime.
      if(!link.expiresAt || (days && Date.now()+days*86400000<link.expiresAt)) options.days=days;
    } else if(link.task?.days!==undefined) options.days=link.task.days;
    if(a.password!==undefined) {
      check(typeof a.password==="string" && (!a.password || (a.password.trim() && a.password.length>=6 && a.password.length<=64)),
        "访问密码需为 6 至 64 位。");
      if(a.password) options.password="set";
      else if(!creating) options.password="clear";
    } else check(link.task?.password!=="set",passwordRequired,409);
    Object.assign(link,{title:(a.title||"").trim(),workIds,fields,sites,auto:a.auto===true});
    link.gallery=snapshot(link,current.view);
    enqueue(link,"publish",options);
    if(options.password==="set") secrets.set(link.task.id,a.password);
    put(owner,link);
    return link;
  }

  async function handle(a,{owner,active}) {
    const auth=()=>check(!closed && owner && active(),"会话已变化，请重新登录。",401);
    auth();
    check(a && typeof a.op==="string","请选择分享操作。");
    requireAccount(owner);
    const op=a.op;
    if(op==="list") return list(owner);
    if(op==="connect") {
      const code=text(a.code).trim();
      check(/^(?:XS-)?[A-Za-z0-9_-]{22,64}$/.test(code),"请粘贴网站生成的有效授权码。");
      check(!connecting.has(owner),"正在连接，请稍候。",409);
      check(!account(owner),"此账号已连接分享服务。",409);
      connecting.add(owner);
      try {
        const result=await request("connect",{code});
        auth();
        check(!result.failed,result.message,result.failed);
        const token=result.value?.token;
        check(typeof token==="string" && /^[\w-]{43}$/.test(token),"未收到有效发布凭据。",502);
        const written=db.prepare("INSERT OR IGNORE INTO share_accounts VALUES(?,?,?)").run(origin,owner,token);
        check(written.changes===1,"此账号已连接分享服务。",409);
        return list(owner);
      } finally { connecting.delete(owner) }
    }
    const token=account(owner);
    check(token,"请先连接分享服务。",403);
    if(op==="refresh") {
      const ids=links(owner).filter(l=>!l.revoked && !expired(l) && (l.version||l.issued)).map(l=>l.slug);
      while(ids.length) {
        const slugs=ids.splice(0,60);
        const result=await request("refresh",{slugs},token);
        auth();
        check(!result.failed,result.message,result.failed);
        const records=result.value?.links;
        check(Array.isArray(records) && records.length<=slugs.length && records.every(m=>
          slugs.includes(m?.slug) && validMeta(m,m.slug)),"未能确认云端状态。",502);
        for(const meta of records) applyReceipt(owner,meta.slug,meta);
      }
      return list(owner);
    }
    if(op==="stats") {
      const link=requireLink(owner,a.slug);
      const meta=await inspect(owner,link.slug,token);
      auth();
      const count=value=>Number.isSafeInteger(value) && value>=0 ? value : 0;
      const works=Object.fromEntries(link.workIds.map(id=>[id,count(meta.works?.[publicId(link,"work",id)])]));
      return {visitors:count(meta.visitors),views:count(meta.views),works};
    }
    check(["create","update","revoke","retry","disconnect"].includes(op),"不支持的分享操作。");
    const slug=transaction(()=>{
      if(op==="disconnect") {
        check(links(owner).every(link=>link.revoked || expired(link)),"请先撤回此账号的所有分享。",409);
        db.prepare("DELETE FROM share_accounts WHERE origin=? AND owner=?").run(origin,owner);
        return;
      }
      if(op==="create" && a.requestId!==undefined) {
        check(typeof a.requestId==="string" && uuid.test(a.requestId),"创建标识无效。");
        const prior=db.prepare("SELECT slug FROM share_links WHERE origin=? AND owner=? AND creation=?")
          .get(origin,owner,a.requestId);
        if(prior) return prior.slug;
      }
      check(account(owner)===token,"发布凭据已变化，请刷新后重试。",409);
      // A note typed in another window must never prevent an urgent revoke.
      // Only a new publication needs to match the visible gallery revision.
      const fresh=(op==="create" || op==="update") ? source(owner) : null;
      if(fresh && a.rev!==undefined) check(a.rev===fresh.rev,"作品或资料已更新，请刷新后再试。",409);
      if(op==="create") return edit(owner,a,fresh).slug;
      const link=requireLink(owner,a.slug);
      if(op==="revoke" && link.revoked) return link.slug;
      check(!link.revoked && a.version===link.version,conflict,409);
      if(op==="revoke") {
        if(link.task?.op!=="revoke") enqueue(link,"revoke");
      } else if(op==="retry") {
        check(link.task,"没有待重试的操作。",409);
        check(link.error!==remoteChanged || link.task.op==="revoke",remoteChanged,409);
        delete link.error;
        delete link.retryAt;
      } else {
        check(link.task?.op!=="revoke" && (!link.task || link.error),conflict,409);
        check(!expired(link),"分享已过期，请重新创建。",409);
        return edit(owner,a,fresh,link).slug;
      }
      put(owner,link);
      return link.slug;
    });
    if(slug) await schedule(owner,slug);
    auth();
    return list(owner,slug);
  }
  function close() {
    closed=true;
    clearInterval(timer);
    for(const controller of controllers) controller.abort();
    secrets.clear();
  }
  return {handle,changed,close};
}

module.exports={createShares};
