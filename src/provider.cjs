"use strict";
// Only server-constructed HTTPS requests leave this process. The key never
// becomes part of a URL and a response cannot redirect a request.
const https=require("node:https"),dns=require("node:dns"),net=require("node:net");
const providers=Object.freeze({
 openai:{name:"OpenAI",url:"https://api.openai.com/v1/chat/completions"},
 deepseek:{name:"DeepSeek",url:"https://api.deepseek.com/chat/completions"},
 qwen:{name:"阿里云百炼",url:"https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"},
 siliconflow:{name:"硅基流动",url:"https://api.siliconflow.cn/v1/chat/completions"},
 openrouter:{name:"OpenRouter",url:"https://openrouter.ai/api/v1/chat/completions"},
 custom:{name:"自定义",url:""}
});
function destination(provider,baseURL){
 if(typeof provider!=="string"||!Object.hasOwn(providers,provider))throw Error("address");
 if(provider!=="custom")return providers[provider];
 if(typeof baseURL!=="string"||baseURL.length>350||!/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:\/[a-z0-9._~-]+)*\/?$/i.test(baseURL)||
    /\/\.{1,2}(?:\/|$)/.test(baseURL)||/\/(?:sk[-_]|ghp_|xoxb-)/i.test(baseURL))throw Error("address");
 let u;
 try{u=new URL(baseURL)}catch{throw Error("address")}
 const host=u.hostname;
 if(net.isIP(host)||!host.includes(".")||host.length>253||
    !host.split(".").every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))||
    /\.(?:localhost|local|internal|lan|home|arpa|onion|test|invalid)$/.test(host))throw Error("address");
 const path=(u.pathname.replace(/\/$/,"")||"/v1").replace(/\/(?:chat\/completions|models)$/,"");
 const root=u.origin+path;
 return {name:u.host,url:root+"/chat/completions",baseURL:root};
}
const excluded=new net.BlockList();
for(const cidr of ["0.0.0.0/8","10.0.0.0/8","100.64.0.0/10","127.0.0.0/8","169.254.0.0/16","172.16.0.0/12",
 "192.0.0.0/24","192.0.2.0/24","192.88.99.0/24","192.168.0.0/16","198.18.0.0/15","198.51.100.0/24",
 "203.0.113.0/24","224.0.0.0/3","2001::/23","2001:db8::/32","2002::/16","3fff::/20"]){
 const [ip,bits]=cidr.split("/");
 excluded.addSubnet(ip,+bits,net.isIPv6(ip)?"ipv6":"ipv4");
}
function publicIP(ip){
 return net.isIPv4(ip)?!excluded.check(ip,"ipv4"):
  net.isIPv6(ip)&&/^[23][\da-f]{3}:/i.test(ip)&&!excluded.check(ip,"ipv6");
}
// Validate all answers, then connect using these exact addresses. Keep the
// hostname for TLS verification. Do not perform a second DNS lookup.
function publicLookup(host,options,callback){
 dns.lookup(host,{all:true},(err,rows)=>{
  if(err||!rows?.length)return callback(Error("network"));
  if(rows.some(r=>!publicIP(r.address)))return callback(Error("address"));
  if(options.all)return callback(null,rows);
  const row=rows.find(r=>!options.family||options.family===r.family);
  if(!row)return callback(Error("network"));
  callback(null,row.address,row.family);
 });
}
function validModel(id,key){
 return typeof id==="string"&&/^[a-zA-Z0-9._:@/+-]{1,140}$/.test(id)&&!id.includes("://")&&
   !/(?:^|\/)(sk[-_]|pk[-_]|ghp_|xoxb-)/i.test(id)&&!id.toLowerCase().includes(key.toLowerCase());
}
function payload(provider,model,messages){
 const data={model,messages,stream:false,response_format:{type:"json_object"}};
 if(provider==="openai")return {...data,max_completion_tokens:4096};
 if(provider==="deepseek")return {...data,max_tokens:4096,thinking:{type:"disabled"}};
 if(provider==="qwen")return {...data,max_tokens:3072,enable_thinking:false};
 if(["custom","siliconflow","openrouter"].includes(provider))return {...data,max_tokens:4096};
 throw Error("provider");
}
function supported(provider,model){
 return !((provider==="qwen"&&/thinking|qwq|qvq/i.test(model))||
  (provider==="deepseek"&&/reasoner|thinking/i.test(model)));
}
function filtered(value){
 if(!value||typeof value!=="object")return false;
 return value.filtered===true||value.blocked===true||Object.values(value).some(filtered);
}
function decode(envelope,key){
 const choices=envelope?.choices,choice=choices?.[0],m=choice?.message;
 if(!Array.isArray(choices)||choices.length!==1||choice?.index!==0||choice.finish_reason!=="stop"||
    envelope.error||envelope.incomplete_details||choice.error||choice.refusal||choice.tool_calls||choice.function_call||
    filtered(choice.content_filter_results)||filtered(envelope.prompt_filter_results)||filtered(m?.content_filter_results)||
    m?.role!=="assistant"||m.refusal!=null&&m.refusal!==""||m.tool_calls!=null||m.function_call!=null||
    m.audio!=null||m.error||typeof m.content!=="string"||!m.content.trim()||m.content.includes(key))throw Error("invalid");
 const parsed=JSON.parse(m.content);
 if(!parsed||Array.isArray(parsed)||typeof parsed!=="object"||JSON.stringify(parsed).includes(key))throw Error("invalid");
 return parsed;
}
function exchange(config,body,signal){
 const {provider,key}=config,listing=body===null;
 const dest=destination(provider,config.url);
 const url=listing?dest.url.replace(/\/chat\/completions$/,"/models"):dest.url;
 const headers={Authorization:"Bearer "+key,Accept:"application/json"};
 if(!listing){
  if(Buffer.byteLength(body)>12000)throw Error("large");
  headers["Content-Type"]="application/json";headers["Content-Length"]=Buffer.byteLength(body);
 }
 return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(Error("cancelled"));
  const r=https.request(url,{method:listing?"GET":"POST",signal,agent:false,headers,
    ...(provider==="custom"?{lookup:publicLookup}:{})},res=>{
   if(res.statusCode!==200){
    res.destroy();
    const code=res.statusCode;
    reject(Error(code===429?"limited":code===401||code===403?"auth":code===400?"model":
     listing&&[404,405,501].includes(code)?"unsupported":"provider"));return;
   }
   let size=0;const parts=[];
   res.on("data",c=>{
    if((size+=c.length)>(listing?2097152:32768)){reject(Error("invalid"));res.destroy();return}
    parts.push(c);
   });
   res.on("error",()=>reject(Error("network")));
   res.on("aborted",()=>reject(Error("invalid")));
   res.on("end",()=>{
    try{
     if(res.complete===false)throw Error();
     resolve(JSON.parse(Buffer.concat(parts).toString()));
    }catch{reject(Error("invalid"))}
   });
  });
  r.on("error",err=>reject(Error(err.message==="address"?"address":"network")));
  if(listing)r.end();else r.end(body);
 });
}
async function request(c,messages,signal){
 if(!supported(c.provider,c.model))throw Error("model");
 const key=c.key;
 const envelope=await exchange(c,JSON.stringify(payload(c.provider,c.model,messages)),signal);
 try{return decode(envelope,key)}catch{throw Error("invalid")}
}
async function listModels(c,signal){
 const result=await exchange(c,null,signal);
 const rows=Array.isArray(result)?result:result?.data??result?.models;
 if(!Array.isArray(rows)||result?.error)throw Error("unsupported");
 const ids=new Set();
 for(const row of rows){
  const id=typeof row==="string"?row:row?.id??row?.name;
  if(!validModel(id,c.key)||!supported(c.provider,id))continue;
  const modes=row?.architecture?.output_modalities;
  if(Array.isArray(modes)&&!modes.includes("text"))continue;
  if(/(?:^|[/:_.-])(?:embeddings?|rerank(?:er)?|whisper|tts|moderation|dall-e|transcribe|realtime)(?:$|[/:_.-])/i.test(id))continue;
  ids.add(id);
  if(ids.size===3000)break;
 }
 return [...ids].sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
}
module.exports={providers,request,supported,payload,decode,destination,validModel,listModels,publicIP};
