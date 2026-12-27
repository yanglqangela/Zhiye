"use strict";
// The only network input is the name of a pinned binary, never a note, cookie,
// API key, URL or path supplied by a browser. Merely checking status is offline.
const fs=require("node:fs"), path=require("node:path"), https=require("node:https");
const {createHash}=require("node:crypto");
const {setTimeout:delay}=require("node:timers/promises");
const {pipeline}=require("node:stream/promises");
const {Transform}=require("node:stream");
const base="https://github.com/yanglqangela/Zhiye/releases/download/models-v2/";
const hosts=new Set(["github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"]);
const sizes={"encoder.onnx":24010842,"judgment.onnx":23935465,"entailment.onnx":167343840};

function approved(url){
  return url.protocol==="https:" && !url.username && !url.password && !url.port && hosts.has(url.hostname);
}

async function request(file,offset,signal){
  if(!Object.hasOwn(sizes,file)) throw Error("asset");
  let url=new URL(file,base);
  for(let i=0;i<5;i++){
    if(!approved(url))throw Error("unexpected host");
    const headers={"User-Agent":"Zhiye-Models","Accept-Encoding":"identity"};
    if(offset)headers.Range="bytes="+offset+"-";
    const response=await new Promise((resolve,reject)=>{
      const agent=new https.Agent({proxyEnv:process.env,keepAlive:false});
      const req=https.get(url,{headers,signal,agent},resolve);
      req.on("error",reject);
      req.setTimeout(30000,()=>req.destroy(Error("timeout")));
    });
    if(![301,302,303,307,308].includes(response.statusCode))return response;
    response.destroy();
    url=new URL(response.headers.location,url);
  }
  throw Error("redirect limit");
}
function info(file){
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat&&(!stat.isFile()||stat.nlink!==1)) throw Error("unsafe target");
  return stat;
}
async function digest(file){
  const sha=createHash("sha256");
  for await(const chunk of fs.createReadStream(file))sha.update(chunk);
  return sha.digest("hex");
}
function create({dir,assets,open=request,retryMs=800}){
  const total=assets.reduce((n,a)=>n+a.size,0);
  let phase="idle", active="", error="", task,controller,check;
  const verified=new Map();
  const file=a=>path.join(dir,a.name);
  const partial=a=>file(a)+".part";
  function inspect(){
    if(fs.lstatSync(dir).isSymbolicLink())throw Error("unsafe directory");
    let bytes=0;
    for(const a of assets){
      const s=info(file(a));
      if(s && s.size===a.size && verified.get(a.name)===s.mtimeMs)bytes+=a.size;
      else {
        verified.delete(a.name);
        const part=info(partial(a));
        if(part && part.size<=a.size)bytes+=part.size;
      }
    }
    return {bytes,total,active,error,phase};
  }
  async function scan(){
    inspect();
    for(const a of assets){
      if(verified.has(a.name))continue;
      const s=info(file(a));
      if(s&&s.size===a.size && await digest(file(a))===a.hash)verified.set(a.name,s.mtimeMs);
    }
    phase=verified.size===assets.length?"ready":"idle";
  }
  async function one(a,signal){
    const target=partial(a);
    let offset=info(target)?.size||0;
    if(offset>a.size){fs.unlinkSync(target);offset=0}
    if(offset<a.size){
      const response=await open(a.name,offset,signal);
      const range=response.headers["content-range"];
      if(response.statusCode===200)offset=0;
      else if(response.statusCode!==206||range!=="bytes "+offset+"-"+(a.size-1)+"/"+a.size){
        response.destroy();throw Error("unexpected range");
      }
      const length=response.headers["content-length"];
      if(length!==undefined && Number(length)!==a.size-offset){
        response.destroy();throw Error("length");
      }
      let received=offset;
      const limit=new Transform({transform(chunk,enc,cb){
        received+=chunk.length;
        if(received>a.size)return cb(Error("too large"));
        cb(null,chunk);
      }});
      await pipeline(response,limit,fs.createWriteStream(target,{flags:offset?"a":"w"}),{signal});
      if(received!==a.size)throw Error("interrupted");
    }
    signal.throwIfAborted();
    if(await digest(target)!==a.hash){
      fs.unlinkSync(target);throw Error("checksum");
    }
    signal.throwIfAborted();
    info(file(a));
    fs.renameSync(target,file(a));
    verified.set(a.name,info(file(a)).mtimeMs);
  }
  async function download(signal){
    for(const a of assets){
      if(verified.has(a.name))continue;
      active=a.name;
      for(let round=0;;round++){
        signal.throwIfAborted();
        try{await one(a,signal);break}
        catch(e){
          if(round>=2 || ["EACCES","EPERM","ENOSPC"].includes(e.code))throw e;
          await delay(retryMs*(round+1),undefined,{signal});
        }
      }
    }
    phase="ready";
  }
  function pause(){controller?.abort()}
  async function action(op){
    if(!["status","download","pause"].includes(op))throw Error("action");
    if(task&&op==="pause"){pause();await task}
    if(!task){
      inspect();
      if(!check || (phase==="ready"&&verified.size!==assets.length))check=scan();
      await check;
    }
    if(op==="download"&&!task&&phase!=="ready"){
      error="";phase="downloading";controller=new AbortController();
      const {signal}=controller;
      task=download(signal).catch(e=>{
        phase=signal.aborted?"paused":"failed";
        if(!signal.aborted)error=e.code==="ENOSPC"?"磁盘空间不足，请清理后继续。":
          e.message==="checksum"?"文件校验未通过，重试将重新获取该文件。":"下载未完成，请检查网络和可用空间后继续。";
      }).finally(()=>{active="";task=null;controller=null});
    }
    return inspect();
  }
  return {action,pause};
}
function installed(){
  const dir=path.resolve(__dirname,"../models");
  const lite=path.join(dir,"lite");
  if(!fs.existsSync(lite)) return {action:async()=>({phase:"ready"}),pause(){}};
  const hashes=require("../models/artifacts.json");
  return create({dir,assets:Object.entries(sizes).map(([name,size])=>({name,size,hash:hashes[name]}))});
}
module.exports={installed,create,approved};
