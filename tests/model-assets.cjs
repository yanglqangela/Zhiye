"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),vm=require("node:vm");
const {createHash}=require("node:crypto");
const {PassThrough,Readable}=require("node:stream");
const {setTimeout:wait}=require("node:timers/promises");
const {create,approved}=require("../src/model-assets.cjs");
const data=Buffer.from("test model"),asset={
  name:"model.onnx",size:data.length,hash:createHash("sha256").update(data).digest("hex")
};
function fixture(t,open){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"zhiye-asset-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  return {dir,target:path.join(dir,asset.name),...create({dir,open,assets:[asset],retryMs:0})};
}
const response=(body=data,statusCode=200,headers={})=>Object.assign(Readable.from([body]),{statusCode,headers});
async function poll(m,condition=s=>s.phase!=="downloading"){
  for(let i=0;i<200;i++){
    const s=await m.action("status");
    if(condition(s))return s;
    await wait(5);
  }
  assert.fail("model operation timeout");
}
test("启动、查询、取消均不访问网络，完整模型无需重复获取",async t=>{
  let calls=0;
  const m=fixture(t,async()=>{calls++;return response()});
  fs.writeFileSync(m.target,data);
  for(const op of ["status","pause","download"])assert.equal((await m.action(op)).phase,"ready");
  await assert.rejects(m.action("https://example.com"));
  assert.equal(calls,0);
});
test("暂停后只请求剩余部分，跨重启继续，多次点击只发起一次下载",async t=>{
  const calls=[];
  const m=fixture(t,async(name,offset,signal)=>{
    calls.push({name,offset});
    const stream=Object.assign(new PassThrough(),{statusCode:200,headers:{}});
    stream.write(data.subarray(0,3));
    return stream;
  });
  await Promise.all([m.action("download"),m.action("download")]);
  await poll(m,s=>s.bytes===3);
  assert.equal((await m.action("pause")).phase,"paused");
  assert(!fs.existsSync(m.target));
  const next=create({dir:m.dir,assets:[asset],open:async(name,offset)=>{
    calls.push({name,offset});
    return response(data.subarray(offset),206,{"content-range":"bytes 3-9/10"});
  }});
  await next.action("download");
  assert.equal((await poll(next)).phase,"ready");
  assert.deepEqual(calls,[{name:asset.name,offset:0},{name:asset.name,offset:3}]);
  assert.deepEqual(fs.readFileSync(m.target),data);
  assert(!fs.existsSync(m.target+".part"));
});
test("不支持续传的服务器返回全量时覆盖分片，损坏旧权重得到修复",async t=>{
  const m=fixture(t,async()=>response());
  fs.writeFileSync(m.target,Buffer.alloc(data.length));
  fs.writeFileSync(m.target+".part","bad");
  assert.equal((await m.action("status")).phase,"idle");
  await m.action("download");assert.equal((await poll(m)).phase,"ready");
  assert.deepEqual(fs.readFileSync(m.target),data);
});
test("错误指纹、错误范围和超长内容不会安装，错误信息不带 URL",async t=>{
  for(const bad of [()=>response(Buffer.alloc(data.length)),()=>response(data,206,{"content-range":"bytes 6-9/10"}),()=>response(Buffer.alloc(100)),()=>{throw Error("https://example.org/private")}]) {
    const m=fixture(t,bad);
    await m.action("download");const s=await poll(m);
    assert.equal(s.phase,"failed");assert(!fs.existsSync(m.target));assert(!s.error.includes("example"));
  }
});
test("模型仅接受指定 GitHub HTTPS 主机，拒绝外部地址和带凭据的重定向",()=>{
  for(const addr of ["https://github.com/","https://release-assets.githubusercontent.com/a"])assert(approved(new URL(addr)));
  for(const addr of ["http://github.com/a","https://github.com.bad.test/","https://bob@github.com/","https://localhost/","https://github.com:8080/"])assert(!approved(new URL(addr)));
});
test("静默探测模型时只检查状态，请求中没有笔记正文",async()=>{
  const requests=[];
  const context={fetch:async(url,args)=>{requests.push([url,JSON.parse(args.body)]);return {ok:true,json:async()=>({phase:"idle"})}}};
  const result=await vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,"../public/models.js"),"utf8")+"\nXiansuoModels.ensure(true)",context);
  assert.equal(result,false);assert.deepEqual(requests,[["/model-assets",{action:"status"}]]);
});
