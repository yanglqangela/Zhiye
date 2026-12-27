"use strict";
// A local IPC endpoint per real database path. No PID files, port probing or
// process termination. Distinct copies have distinct endpoints and lifetimes.
const fs=require("node:fs"), net=require("node:net"), crypto=require("node:crypto")
const path=fs.realpathSync(__dirname)
const hash=crypto.createHash("sha256").update(process.platform==="win32"?path.toLowerCase():path).digest("hex")
const endpoint=process.platform==="win32"?"\\\\.\\pipe\\wenjian-"+hash:path+"/.wenjian.sock"
function claim(close){
  return new Promise((resolve,reject)=>{
    const control=net.createServer(client=>{
      client.on("error",()=>{});client.setTimeout(2000,()=>client.destroy())
      client.once("data",msg=>{
        if(msg.toString()!=="stop "+hash)return client.destroy()
        client.end("closed",close)
      })
    })
    control.once("error",()=>reject(Error("此文件夹已有实例，或无法取得本机独占控制权。请检查原窗口。")))
    control.listen(endpoint,()=>resolve(control))
  })
}
function openScreen(url){
  console.log("READY "+url)
  if(process.env.ATELIER_NO_BROWSER==="1")return
  const fallback=()=>console.error("请在浏览器中手动打开 "+url)
  // Only call the system URL handler for our validated, already listening loopback address.
  const child=require("node:child_process").spawn("rundll32.exe",["url.dll,FileProtocolHandler",url],
    {windowsHide:true,stdio:"ignore",detached:true})
  child.on("error",fallback);child.on("exit",n=>{if(n)fallback()});child.unref()
}
if(require.main===module){
  const client=net.connect(endpoint,()=>client.write("stop "+hash))
  client.setTimeout(2500,()=>client.destroy(Error("没有响应")))
  client.on("error",()=>{console.error("本目录没有可停止的运行实例。");process.exitCode=1})
  client.once("data",d=>{if(d.toString()==="closed")console.log("本目录织页已收到停止请求。")})
}
module.exports={claim,openScreen}
