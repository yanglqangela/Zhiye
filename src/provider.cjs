"use strict";
// The only external transport. No configurable proxy, arbitrary host, redirect,
// tool, file upload, retry, environment key or provider error passthrough.
const https=require("node:https");
const providers=Object.freeze({
 openai:{name:"OpenAI",url:"https://api.openai.com/v1/chat/completions"},
 deepseek:{name:"DeepSeek",url:"https://api.deepseek.com/chat/completions"},
 qwen:{name:"阿里云百炼",url:"https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"}
});
function payload(provider,model,messages){
 const data={model,messages,stream:false,response_format:{type:"json_object"}};
 if(provider==="openai")return {...data,max_completion_tokens:4096};
 if(provider==="deepseek")return {...data,max_tokens:4096,thinking:{type:"disabled"}};
 if(provider==="qwen")return {...data,max_tokens:3072,enable_thinking:false};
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
function request({provider,model,key},messages,signal){
 const dest=providers[provider];
 if(!Object.hasOwn(providers,provider)||signal.aborted)return Promise.reject(Error("cancelled"));
 if(!supported(provider,model))return Promise.reject(Error("model"));
 const body=JSON.stringify(payload(provider,model,messages));
 if(Buffer.byteLength(body)>12000)return Promise.reject(Error("large"));
 return new Promise((resolve,reject)=>{
  const r=https.request(dest.url,{method:"POST",signal,agent:false,headers:{
    Authorization:"Bearer "+key,"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)
  }},res=>{
   if(res.statusCode!==200){res.destroy();reject(Error(res.statusCode===429?"limited":res.statusCode===400?"model":"provider"));return}
   let size=0;const parts=[];
   res.on("data",c=>{
    if((size+=c.length)>32768){res.destroy();reject(Error("invalid"));return}
    parts.push(c);
   });
   res.on("error",()=>reject(Error("network")));
   res.on("aborted",()=>reject(Error("invalid")));
   res.on("end",()=>{
    try{
     if(res.complete===false)throw Error();
     resolve(decode(JSON.parse(Buffer.concat(parts).toString()),key));
    }catch{reject(Error("invalid"))}
   });
  });
  r.on("error",()=>reject(Error("network")));r.end(body);
 });
}
module.exports={providers,request,supported,payload,decode};

