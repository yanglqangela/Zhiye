"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const dir=path.resolve(__dirname,"../models");
const expected=["encoder.onnx","entailment.onnx","judgment.onnx"];
test("三模型按需加载，排除篇目不触发推断，撤权和本地网络边界有效",async t=>{
 const net=require("node:net"),http=require("node:http"),https=require("node:https");
 const manifest=require("../models/artifacts.json");
 assert.deepEqual(Object.keys(manifest).sort(),[...expected,"vocab.txt"]);
 const loaded=[],read=fs.readFileSync;
 t.mock.method(fs,"readFileSync",function(file,...args){
  if(typeof file==="string"&&file.endsWith(".onnx")){
   assert.equal(path.dirname(file),dir);
   loaded.push(path.basename(file));
  }
  return read.call(this,file,...args);
 });
 let outbound=0;
 const blocked=()=>{outbound++;throw Error("Local inference attempted network I/O")};
 t.mock.method(globalThis,"fetch",blocked);
 t.mock.method(net.Socket.prototype,"connect",blocked);
 for(const api of [http,https]){
  t.mock.method(api,"request",blocked);
  t.mock.method(api,"get",blocked);
 }
 const S=require("../src/semantic.cjs");
 const old={id:"o",text:"展馆投影仪每次放到十分钟就自动关机，至少要能放满一小时。"};
 const now={id:"n",text:"展馆的投影仪换了散热器。连续放完一场九十分钟的电影。"};
 const cache=new Map();
 const skip=await S.index([{...old,denied:true},{...old,sample:true},{...old,tags:["私密草稿"]}],{cache});
 assert.deepEqual((await skip(now)).edges,[]);
 assert.equal(cache.size,0);assert.deepEqual(loaded,[]);
 let active=true;
 const find=await S.index([old],{cache,valid:()=>active});
 assert.deepEqual(loaded,["encoder.onnx"]);
 for(let i=0;i<2;i++){
  const {top3}=await find(now);
  assert.deepEqual(top3,["o"]);
  assert.deepEqual([...loaded].sort(),expected);
 }
 active=false;
 await assert.rejects(find(now),/权限已变化/);
 assert.equal(outbound,0);
});
