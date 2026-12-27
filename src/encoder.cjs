"use strict";
// No model hub or token service at runtime. Only pinned, local artifacts.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,"../models");
const hash=s=>createHash("sha256").update(s).digest("hex");
function bytes(file){
 const b=fs.readFileSync(path.join(root,file));
 if(hash(b)!==require("../models/artifacts.json")[file])throw Error("语义模型校验失败");
 return b;
}
function prob(values){
 const max=Math.max(...values),v=values.map(x=>Math.exp(x-max)),sum=v.reduce((a,b)=>a+b,0);
 return v.map(x=>x/sum);
}
let ready;
async function load(){
 const ort=require("onnxruntime-node");
 const vocab=new Map(bytes("vocab.txt").toString("utf8").split(/\r?\n/).map((s,i)=>[s,i]));
 const options={executionProviders:["cpu"],intraOpNumThreads:3,interOpNumThreads:1,logSeverityLevel:4};
 const encoder=await ort.InferenceSession.create(bytes("encoder.onnx"),options);
 const classifier=await ort.InferenceSession.create(bytes("relation.onnx"),options);
 const roles=await ort.InferenceSession.create(bytes("roles.onnx"),options);
 const context=await ort.InferenceSession.create(bytes("context.onnx"),options);
 const outcome=await ort.InferenceSession.create(bytes("outcome.onnx"),options);
 const judgment=await ort.InferenceSession.create(bytes("judgment.onnx"),options);
 const extra=new Map();
 // Load the two optional stages on first use. No network or unverified files.
 function stage(name){
  if(!extra.has(name)){
   const pending=ort.InferenceSession.create(bytes(name+".onnx"),options);
   extra.set(name,pending);
   pending.catch(()=>extra.delete(name));
  }
  return extra.get(name);
 }
 // BERT BasicTokenizer and longest-first WordPiece for Chinese BGE.
 function tokenize(s){
  const ids=[];
  const norm=s.replace(/\p{Cf}/gu,"");
  for(const [word] of norm.matchAll(/[\p{Script=Han}\p{P}!-/:-@\[-\x60{-~]|[^\p{Script=Han}\p{P}\s\p{Cc}!-/:-@\[-\x60{-~]+/gu)){
   if(vocab.has(word)){ids.push(vocab.get(word));continue}
   const start=ids.length;
   for(let i=0;i<word.length;){
    let j=Math.min(i+100,word.length),id;
    for(;j>i;j--){
     id=vocab.get((i?"##":"")+word.slice(i,j));
     if(id!==undefined)break;
    }
    if(j===i){ids.length=start;ids.push(100);break}
    ids.push(id);i=j;
   }
  }
  return ids;
 }
 async function infer(inputs,pair){
  const rows=inputs.map(([a,b])=>{
   const x=tokenize(a),y=pair?tokenize(b):[];
   const seq=[101,...x,102];
   if(pair)seq.push(...y,102);
   return {seq,split:x.length+2};
  });
  const width=Math.max(...rows.map(x=>x.seq.length)),n=inputs.length;
  if(width>512)throw Error("片段过长");
  const arrays=[0,1,2].map(()=>new BigInt64Array(n*width));
  rows.forEach(({seq,split},i)=>seq.forEach((id,j)=>{
   const k=i*width+j;arrays[0][k]=BigInt(id);arrays[1][k]=1n;if(j>=split)arrays[2][k]=1n;
  }));
  const feeds=Object.fromEntries(["input_ids","attention_mask","token_type_ids"].map((k,i)=>[k,new ort.Tensor("int64",arrays[i],[n,width])]));
  const session=pair==="continuity"||pair==="entailment"?await stage(pair):
    pair==="outcome"?outcome:pair==="judge"?judgment:pair==="roles"?roles:pair?classifier:encoder;
  const result=(await session.run(feeds))[session.outputNames[0]];
  const other=pair===true?(await context.run(feeds)).logits:null;
  const out=rows.map((_,i)=>{
   if(pair==="continuity")return prob(Array.from(result.data.subarray(i*2,i*2+2)))[1];
   if(pair==="entailment"){
    if(result.dims[1]!==21)throw Error("本机语义模型版本不匹配");
    const identity=prob(Array.from(result.data.subarray(i*21,i*21+2)))[1];
    const z=Array.from(result.data.subarray(i*21+2,i*21+21));
    const binary=(i)=>z[i+1]-z[i],p=x=>prob([0,x])[1];
    const prior=.65*binary(7)+.35*binary(14);
    const older=prob(z.slice(9,12)),initial=prob(z.slice(16,19));
    return {identity,match:p(.62*binary(0)+.38*prior),current:p(binary(0)),prior:p(prior),
      effect:prob(z.slice(2,5)),previous:older.map((x,j)=>.65*x+.35*initial[j]),
      continuation:p(.65*binary(5)+.35*binary(12)),boundary:[p(binary(5)),p(binary(12))]};
   }
   if(pair==="outcome")return prob(Array.from(result.data.subarray(i*3,i*3+3)));
   if(pair==="judge"){
    const scores=Array.from(result.data.subarray(i*8,i*8+8));
    return {match:prob(scores.slice(0,2))[1],global:prob(scores.slice(2,5)),detail:prob(scores.slice(5))};
   }
   if(pair){
    // Logarithmic pooling across general and hard-negative training runs.
    const logits=result.data.slice(i*4,i*4+4).map((x,j)=>other ? .5*(x+other.data[i*4+j]) : x),max=Math.max(...logits);
    const exp=Array.from(logits,x=>Math.exp(x-max)),sum=exp.reduce((a,b)=>a+b,0);
    return exp.map(x=>x/sum);
   }
   const start=i*width*512,v=result.data.slice(start,start+512);
   const len=Math.hypot(...v)||1;
   for(let j=0;j<v.length;j++)v[j]/=len;
   return v;
  });
  other?.dispose();result.dispose();
  for(const t of Object.values(feeds))t.dispose();
  return out;
 }
 return infer;
}
async function batch(rows,pair){
 if(!rows.length)return [];
 const infer=await(ready??=load().catch(e=>{ready=null;throw e}));
 const out=[];
 for(let i=0;i<rows.length;i+=12)out.push(...await infer(rows.slice(i,i+12),pair));
 return out;
}
function cosine(a,b){
 let dot=0;
 for(let i=0;i<a.length;i++)dot+=a[i]*b[i];
 return dot;
}
// Optional ephemeral cache: one per workspace. Only hashes and vectors, never text.
async function embed(rows,cache=new Map(),valid=()=>true){
 const missing=new Map(),needed=new Map();
 for(const p of rows){
  const key=hash(p.text);
  p.vec=cache.get(key);
  if(!p.vec){
   missing.set(key,p.text);
   if(!needed.has(key))needed.set(key,[]);
   needed.get(key).push(p);
  }
 }
 const entries=[...missing];
 for(let i=0;i<entries.length;i+=12){
  if(!valid())throw Error("权限已变化");
  const slice=entries.slice(i,i+12),vs=await batch(slice.map(([,s])=>[s]),false);
  if(!valid())throw Error("权限已变化");
  slice.forEach(([key],j)=>{
   if(cache.size>=12000)cache.delete(cache.keys().next().value);
   cache.set(key,vs[j]);for(const p of needed.get(key))p.vec=vs[j];
  });
 }
}
module.exports={cosine,embed,continuity:pairs=>batch(pairs,"continuity"),entail:pairs=>batch(pairs,"entailment"),outcome:pairs=>batch(pairs,"outcome"),judge:pairs=>batch(pairs,"judge"),classify:pairs=>batch(pairs,true),roles:pairs=>batch(pairs,"roles")};
