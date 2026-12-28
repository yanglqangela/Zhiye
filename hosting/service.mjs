// Shared edge handler. The hosting adapter supplies D1/R2 and (only for the
// creator console) a server-verified account identity. No app DB is mounted.
import {timingSafeEqual} from "node:crypto";
import {Buffer} from "node:buffer";
const day=86400000, maxBody=16*1024*1024;
const word=/^[\w-]{24}$/, proof=/^[\w-]{43}$/, uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const encoder=new TextEncoder();
const safeHeaders={
  "Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow, noarchive",
  "Cross-Origin-Resource-Policy":"same-origin","X-Frame-Options":"DENY",
};
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{...safeHeaders,...headers}});
const opaque=(bytes=32)=>Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
const digest=async value=>Buffer.from(await crypto.subtle.digest("SHA-256",encoder.encode(value))).toString("base64url");
const equal=(a,b)=>typeof a==="string" && typeof b==="string" && a.length===b.length &&
  Buffer.byteLength(a)===Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function verifier(password,salt=opaque(16)){
  const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:encoder.encode(salt),iterations:100000},key,256);
  return salt+"."+Buffer.from(bits).toString("base64url");
}
class Fault extends Error {
  constructor(code,message){super(message);this.status=code}
}
function must(ok,code=400,message="请核对提交的内容。"){
  if(!ok)throw new Fault(code,message);
}
const gone="这条分享已结束，请联系创作者获取新的链接。";
const invalid="链接无效或已撤回，请向创作者确认。";
const object=x=>x && typeof x==="object" && !Array.isArray(x);
const checkId=id=>typeof id==="string" && word.test(id);
const size=x=>Buffer.byteLength(x,"utf8");
const statusOf=(row,now)=>row.revoked?"revoked":row.expires&&row.expires<=now?"expired":"live";
const summary=(row,now)=>({slug:row.slug,version:row.version,createdAt:row.created,updatedAt:row.updated,
  expiresAt:row.expires,protected:!!row.verifier,status:statusOf(row,now),latestRequestId:row.request});
const store=(db,sql,...values)=>db.prepare(sql).bind(...values);
const single=(db,sql,...values)=>store(db,sql,...values).first();
const run=(db,sql,...values)=>store(db,sql,...values).run();
const query=async(db,sql,...values)=>(await store(db,sql,...values).all()).results;
function paragraph(raw,max=6000){
  if(raw==null)return "";
  must(typeof raw==="string" && raw.length<=max);
  return raw.trim();
}
function external(raw){
  const value=paragraph(raw,2048);
  if(!value)return "";
  let u;
  try{ u=new URL(value) }catch{throw new Fault(400,"请检查作品链接。")}
  const host=u.hostname.replace(/\.$/,"");
  must(["http:","https:"].includes(u.protocol) && host.includes(".") && !u.username && !u.password &&
    !/(^|\.)(localhost|internal|local|lan)$/.test(host) &&
    !/^(0|127|10|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7]))\./.test(host),400,"请使用可公开访问的作品链接。");
  return value;
}
// Project a second time, even for requests sent by a modified desktop client.
// The store is never a general-purpose HTML, SVG or arbitrary file host.
function bundle(a){
  const g=a.gallery,images=a.images;
  must(object(g)&&object(images)&&Array.isArray(g.works)&&g.works.length>0&&g.works.length<=40);
  const refs=new Set(),works=new Set();
  const picture=x=>{
    if(!x)return "";
    must(checkId(x)&&Object.hasOwn(images,x));
    refs.add(x);return x;
  };
  must(Array.isArray(g.sites)&&g.sites.length<=5);
  const gallery={
    title:paragraph(g.title,60),name:paragraph(g.name,50),bio:paragraph(g.bio,300),
    skills:paragraph(g.skills,200),banner:picture(g.banner),avatar:picture(g.avatar),
    sites:g.sites.map(external).filter(Boolean),
    theme:["azure","graphite","iris","classic"].includes(g.theme)?g.theme:"azure",
    works:g.works.map(w=>{
      must(object(w)&&checkId(w.id)&&!works.has(w.id));
      works.add(w.id);
      const title=paragraph(w.title,120);
      must(title&&Array.isArray(w.images)&&w.images.length<=8&&Array.isArray(w.sections)&&w.sections.length<=80);
      const item={id:w.id,title,category:paragraph(w.category,40),year:paragraph(w.year,12),
        featured:w.featured===true,cover:picture(w.cover),images:w.images.map(picture).filter(Boolean),
        sections:w.sections.map(t=>({title:paragraph(t?.title,80),body:paragraph(t?.body)})).filter(t=>t.body)};
      for(const k of ["description","role","team","stack","problem","plan","challenge","result","verification","proofLabel","code"])
        item[k]=paragraph(w[k]);
      for(const k of ["url","repo","docs","demoUrl","proofUrl"])item[k]=external(w[k]);
      return item;
    })
  };
  must(refs.size<=64&&refs.size===Object.keys(images).length);
  const index=Object.create(null),parts=[];
  let bytes=0;
  for(const key of refs){
    const raw=images[key];
    must(typeof raw==="string"&&raw.startsWith("/9j/")&&raw.length<=11184812);
    const data=Buffer.from(raw,"base64");
    must(data.length>=20&&data.length<=8388608&&data.at(-2)===255&&data.at(-1)===217,400,"请检查分享中的图片。");
    index[key]={offset:bytes,length:data.length};
    parts.push(data);bytes+=data.length;
  }
  const content=JSON.stringify({gallery,index});
  must(size(content)<=512*1024,413,"这次展出的文字太多，请减少一些作品。");
  return {content,bytes,buffer:bytes?Buffer.concat(parts):null};
}
async function body(request,max){
  must(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()==="application/json",415);
  must(Number(request.headers.get("content-length")||0)<=max,413,"文件太大，请减少作品或图片。");
  const reader=request.body?.getReader();must(reader);
  const parts=[];let bytes=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    bytes+=value.length;
    if(bytes>max){await reader.cancel();throw new Fault(413,"文件太大，请减少作品或图片。")}
    parts.push(value);
  }
  let data;
  try{data=JSON.parse(Buffer.concat(parts).toString("utf8"))}catch{throw new Fault(400,"未能读取请求。")}
  must(object(data));return data;
}
async function limit(db,key,now,n,windowMs){
  const end=Math.floor(now/windowMs)*windowMs+windowMs;
  const tag=await digest(key+":"+end);
  const row=await single(db,"INSERT INTO xs_limits(tag,until,hits) VALUES(?,?,1) ON CONFLICT(tag) DO UPDATE SET hits=hits+1 RETURNING hits",tag,end);
  must(row?.hits<=n,429,"操作太频繁，请稍后再试。");
}
async function publisher(db,req){
  const token=/^Bearer ([\w-]{43})$/.exec(req.headers.get("authorization")||"")?.[1];
  must(token,401,"请连接发布服务。");
  const device=await digest(token);
  const account=await single(db,"SELECT owner FROM xs_devices WHERE digest=? AND disabled=0",device);
  must(account,401,"连接已失效。");
  return {owner:account.owner,device};
}
async function find(db,slug){
  must(checkId(slug),404,invalid);
  return single(db,"SELECT * FROM xs_links WHERE slug=?",slug);
}
const authorize=(record,identity)=>{
  must(record&&record.owner===identity.owner&&(!identity.device||record.device===identity.device),404,invalid);
};
function proofOfVersion(a){
  must(checkId(a.slug)&&Number.isSafeInteger(a.version)&&a.version>=0&&typeof a.requestId==="string"&&uuid.test(a.requestId));
}
// All storage objects are private, versioned and immutable. Queue an orphan
// before uploading it. The final D1 compare-and-set is the publication point.
async function purge(db,bucket,now){
  await db.batch([
    store(db,"DELETE FROM xs_pairing WHERE digest IN (SELECT digest FROM xs_pairing WHERE until<=? LIMIT 40)",now),
    store(db,"DELETE FROM xs_limits WHERE tag IN (SELECT tag FROM xs_limits WHERE until<=? LIMIT 100)",now),
    store(db,"INSERT OR IGNORE INTO xs_purge(object,`after`) SELECT object,? FROM (SELECT object FROM xs_links WHERE expires>0 AND expires<=? AND content<>'{}' ORDER BY expires,slug LIMIT 8) WHERE object<>''",now,now),
    store(db,"UPDATE xs_links SET object='', bytes=0, content='{}', grant='', verifier='' WHERE slug IN (SELECT slug FROM xs_links WHERE expires>0 AND expires<=? AND content<>'{}' ORDER BY expires,slug LIMIT 8)",now),
  ]);
  const removals=await query(db,"SELECT object FROM xs_purge WHERE `after`<=? LIMIT 10",now);
  for(const {object} of removals){
    if(!await single(db,"SELECT slug FROM xs_links WHERE object=? AND revoked=0",object))await bucket.delete(object);
    await run(db,"DELETE FROM xs_purge WHERE object=?",object);
  }
}
async function retire(db,bucket,old,a,now){
  if(old.revoked)return summary(old,now);
  must(old.version===a.version,409,"分享内容已更新，请刷新。");
  const ops=[store(db,"UPDATE xs_links SET version=version+1, request=?, updated=?, revoked=1, content='{}', grant='', verifier='', object='', bytes=0 WHERE slug=? AND version=? AND revoked=0",a.requestId,now,old.slug,a.version)];
  if(old.object)ops.push(store(db,"INSERT OR IGNORE INTO xs_purge(object,`after`) SELECT ?,? WHERE EXISTS (SELECT 1 FROM xs_links WHERE slug=? AND revoked=1)",old.object,now,old.slug));
  await db.batch(ops);
  const fresh=await find(db,a.slug);
  must(fresh.revoked,409,"版本已变化，请重新确认撤回。");
  await purge(db,bucket,now).catch(()=>{});
  return summary(fresh,now);
}
async function publish(db,bucket,old,a,who,now){
  if(old){
    authorize(old,who);
    must(statusOf(old,now)==="live",409,"已结束的分享无法重新发布。");
    if(old.request===a.requestId)return summary(old,now);
  }
  must((old?.version||0)===a.version,409,"版本已变化，请重新确认。");
  must(a.days===undefined||[0,7,30].includes(a.days));
  const days=a.days??7;
  const expires=old && a.days===undefined ? old.expires : days ? now+days*day : 0;
  // Extending a deadline requires a fresh URL. Routine sync never renews it.
  if(old?.expires)must(expires&&expires<=old.expires,400,"更新不能延长分享期限，请创建新链接。");
  let pass=old?.verifier||"";
  if(a.password!==undefined){
    must(typeof a.password==="string"&&(!a.password||(a.password.length>=6&&a.password.length<=64&&a.password.trim().length>=1)),400,"访问密码需为 6 至 64 位。");
    pass=a.password?await verifier(a.password):"";
  }
  const {content,bytes,buffer}=bundle(a);
  const object=bytes?"albums/"+a.slug+"/"+opaque(18):"";
  if(object){
    await run(db,"INSERT INTO xs_purge(object,`after`) VALUES(?,?)",object,now+3600000);
    await bucket.put(object,buffer,{httpMetadata:{contentType:"application/octet-stream"}});
  }
  const next=[a.version+1,a.requestId,now,expires,pass,opaque(),object,bytes,content];
  const ops=[];
  const quota="(SELECT COUNT(*) FROM xs_links WHERE owner=? AND revoked=0 AND (expires=0 OR expires>?)) < 60 AND "+
    "(SELECT IFNULL(SUM(bytes),0) FROM xs_links WHERE owner=? AND slug<>? AND revoked=0 AND (expires=0 OR expires>?)) + ? <= 268435456";
  const binds=[who.owner,now,who.owner,a.slug,now,bytes];
  if(old){
    ops.push(store(db,"UPDATE xs_links SET version=?, request=?, updated=?, expires=?, verifier=?, grant=?, object=?, bytes=?, content=? WHERE slug=? AND version=? AND revoked=0 AND (expires=0 OR expires>?) AND "+quota.replace("< 60","<= 60"),...next,a.slug,a.version,now,...binds));
  }else{
    ops.push(store(db,"INSERT OR IGNORE INTO xs_links(slug,owner,device,created,revoked,version,request,updated,expires,verifier,grant,object,bytes,content) SELECT ?,?,?,?,0,?,?,?,?,?,?,?,?,? WHERE "+quota,a.slug,who.owner,who.device,now,...next,...binds));
  }
  if(object)ops.push(store(db,"DELETE FROM xs_purge WHERE object=? AND EXISTS(SELECT 1 FROM xs_links WHERE object=? AND slug=?)",object,object,a.slug));
  if(old?.object)ops.push(store(db,"INSERT OR IGNORE INTO xs_purge(object,`after`) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM xs_links WHERE slug=? AND object=?)",old.object,now,a.slug,old.object));
  await db.batch(ops);
  const actual=await find(db,a.slug);
  if(!actual || (old && actual.version===a.version))throw new Fault(413,"作品数量或总空间已达上限，请撤回不再使用的分享。");
  authorize(actual,who);
  must(actual.request===a.requestId,409,"作品已更新，请刷新。");
  await purge(db,bucket,now).catch(()=>{});
  return summary(actual,now);
}
async function stats(db,row,now){
  const result=await single(db,"SELECT COUNT(DISTINCT viewer) AS visitors, COUNT(*) AS views FROM xs_visitors WHERE slug=?",row.slug);
  const records=await query(db,"SELECT work,count FROM xs_opens WHERE slug=?",row.slug);
  return {...summary(row,now),...result,works:Object.fromEntries(records.map(x=>[x.work,x.count]))};
}
async function authorConsole(db,bucket,op,identity,a,now){
  must(identity,401,"请先登录创作者账号。");
  const owner=await digest("site:"+identity);
  if(op==="issue"){
    await limit(db,"pair:"+owner,now,20,3600000);
    const code="XS-"+opaque(24);
    const until=now+5*60000;
    await db.batch([
      store(db,"DELETE FROM xs_pairing WHERE owner=?",owner),
      store(db,"INSERT INTO xs_pairing VALUES(?,?,?)",await digest(code),owner,until)
    ]);
    return {code,until};
  }
  if(op==="overview"){
    const rows=await query(db,"SELECT slug,version,updated,expires,revoked,verifier,created, json_extract(content,'$.gallery.title') AS title,json_array_length(content,'$.gallery.works') AS total FROM xs_links WHERE owner=? AND revoked=0 AND (expires=0 OR expires>?) ORDER BY updated DESC LIMIT 60",owner,now);
    return {links:rows.map(row=>({...summary(row,now),title:row.title||"作品展",total:row.total}))};
  }
  proofOfVersion(a);
  const row=await find(db,a.slug);
  authorize(row,{owner});
  return retire(db,bucket,row,a,now);
}
async function exchange(db,a,net,now){
  await limit(db,"exchange:"+net,now,16,60000);
  must(typeof a.code==="string"&&/^XS-[\w-]{32}$/.test(a.code),400,"授权码无效。");
  const entry=await single(db,"DELETE FROM xs_pairing WHERE digest=? AND until>? RETURNING owner",await digest(a.code),now);
  must(entry,400,"授权码无效或已过期，请重新获取。");
  const token=opaque();
  await run(db,"INSERT INTO xs_devices(digest,owner,created) VALUES(?,?,?)",await digest(token),entry.owner,now);
  return {token};
}
function access(request,row){
  if(!row.verifier)return true;
  const prefix="xs_"+row.slug+"=";
  const grant=(request.headers.get("cookie")||"").split(/;\s*/).find(x=>x.startsWith(prefix))?.slice(prefix.length);
  return proof.test(grant||"")&&equal(row.grant,grant);
}
function current(row,now){
  must(row,404,invalid);
  must(statusOf(row,now)==="live",410,gone);
}
async function readImage(req,db,bucket,url,now){
  const slug=url.searchParams.get("s"),id=url.searchParams.get("i");
  must(checkId(id),404,invalid);
  const row=await find(db,slug);
  current(row,now);
  must(String(row.version)===url.searchParams.get("v")&&access(req,row),404,invalid);
  const index=JSON.parse(row.content).index;
  must(Object.hasOwn(index,id)&&row.object,404,invalid);
  const file=await bucket.get(row.object,{range:index[id]});
  must(file,404,invalid);
  return new Response(file.body,{headers:{...safeHeaders,"Content-Type":"image/jpeg","Content-Length":String(index[id].length),"Content-Security-Policy":"default-src 'none'; sandbox"}});
}
async function guest(req,db,bucket,op,a,net,now){
  must(checkId(a.slug),404,invalid);
  const short=op==="check";
  const row=short?await single(db,"SELECT slug,expires,version,verifier,grant,revoked FROM xs_links WHERE slug=?",a.slug):await find(db,a.slug);
  if(row&&statusOf(row,now)==="expired"&&!short)await purge(db,bucket,now).catch(()=>{});
  current(row,now);
  const headers={};
  if(!access(req,row)){
    if(op!=="open"||!a.password)return json({locked:true,error:"这个作品展需要访问密码。"},401);
    must(typeof a.password==="string" && a.password.length<=64);
    await limit(db,"unlock:"+row.slug+":"+net,now,10,5*60000);
    const expected=await verifier(a.password,row.verifier.split(".")[0]);
    must(equal(expected,row.verifier),403,"密码不正确，请核对后重试。");
    const secure=new URL(req.url).protocol==="https:"?"; Secure":"";
    headers["Set-Cookie"]="xs_"+row.slug+"="+row.grant+"; Path=/api/v1; Max-Age=7200; HttpOnly; SameSite=Strict"+secure;
  }
  if(short)return json({version:row.version});
  const {gallery}=JSON.parse(row.content);
  if(op==="open")return json({gallery,version:row.version,expiresAt:row.expires},200,headers);
  // Counts are recorded separately, after a visible page has actually rendered.
  must(row.version===a.version,409,"作品展已更新，请刷新。");
  if(op==="view"){
    must(typeof a.viewer==="string"&&uuid.test(a.viewer)&&typeof a.visit==="string"&&uuid.test(a.visit));
    const viewer=await digest(row.slug+":"+a.viewer);
    await limit(db,"view:"+row.slug+":"+net,now,180,60000);
    await run(db,"INSERT OR IGNORE INTO xs_visitors(slug,viewer,visit) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM xs_links WHERE slug=? AND version=? AND revoked=0)",row.slug,viewer,a.visit,row.slug,row.version);
  }else{
    must(checkId(a.work)&&gallery.works.some(w=>w.id===a.work),404,invalid);
    await limit(db,"work:"+row.slug+":"+net,now,300,60000);
    await run(db,"INSERT INTO xs_opens(slug,work,count) SELECT ?,?,1 WHERE EXISTS (SELECT 1 FROM xs_links WHERE slug=? AND version=? AND revoked=0) ON CONFLICT(slug,work) DO UPDATE SET count=count+1",row.slug,a.work,row.slug,row.version);
  }
  return json({ok:true});
}
export async function handle(req,env,identity=null,now=Date.now()){
  try{
    const db=env.DB,bucket=env.BUCKET,url=new URL(req.url);
    const op=url.pathname.match(/^\/api\/v1\/([a-z]+)\/?$/)?.[1];
    if(op==="health"&&req.method==="GET"){
      must(db&&bucket,503,"服务尚未就绪。");
      await single(db,"SELECT version FROM xs_links LIMIT 1");
      return json({service:"xiansuo",version:1});
    }
    if(op==="media"&&req.method==="GET")return await readImage(req,db,bucket,url,now);
    must(req.method==="POST"&&op,405,"请求方式无效。");
    const from=req.headers.get("origin"),client=from===url.origin;
    must(!from||client,403,"来源不匹配。");
    const network=req.headers.get("cf-connecting-ip")||"shared";
    const net=await digest("short:"+Math.floor(now/day)+":"+network);
    if(["issue","overview","withdraw"].includes(op)){
      must(client,403,"请从创作者页面操作。");
      return json(await authorConsole(db,bucket,op,identity,await body(req,16384),now));
    }
    if(op==="connect")return json(await exchange(db,await body(req,1024),net,now));
    if(["publish","revoke","stats","refresh"].includes(op)){
      const who=await publisher(db,req);
      const a=await body(req,op==="publish"?maxBody:2048);
      if(op==="refresh"){
        must(Array.isArray(a.slugs)&&a.slugs.length<=60&&a.slugs.every(checkId));
        const rows=await query(db,"SELECT slug,version,request,created,updated,expires,revoked,verifier FROM xs_links WHERE owner=? AND device=? AND slug IN (SELECT value FROM json_each(?))",who.owner,who.device,JSON.stringify(a.slugs));
        return json({links:rows.map(row=>summary(row,now))});
      }
      if(op==="publish")await limit(db,"send:"+who.owner,now,120,60000);
      if(op!=="stats")proofOfVersion(a);
      // A timed-out first upload can still finish after a status check.
      // Reserve its URL as revoked before acknowledging cancellation.
      if(op==="revoke"&&!a.version){
        await limit(db,"cancel:"+who.owner,now,120,60000);
        await run(db,"INSERT OR IGNORE INTO xs_links(slug,owner,device,version,request,created,updated,expires,revoked,verifier,grant,object,bytes,content) VALUES(?,?,?,1,?,?,?,0,1,'','','',0,'{}')",a.slug,who.owner,who.device,a.requestId,now,now);
      }
      const row=await find(db,a.slug);
      if(op==="publish")return json(await publish(db,bucket,row,a,who,now));
      authorize(row,who);
      return json(op==="stats"?await stats(db,row,now):await retire(db,bucket,row,a,now));
    }
    must(["open","view","check","work"].includes(op),404,invalid);
    return await guest(req,db,bucket,op,await body(req,4096),net,now);
  }catch(e){
    if(e instanceof Fault)return json({error:e.message},e.status);
    // Never log request bodies, credentials, visitor addresses or snapshot data.
    return json({error:"分享服务暂时没有响应，请稍后再试。"},503);
  }
}
