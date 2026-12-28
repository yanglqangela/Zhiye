"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {execFileSync,spawn}=require("node:child_process");
const root=path.resolve(__dirname,"../..");
const version="1.0.4402.50";
const pin="ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b";
const run=(exe,args)=>execFileSync(exe,args,{windowsHide:true,stdio:"inherit"});
async function compile({work,stage,deps,source}){
  if(process.arch!=="x64"||process.platform!=="win32"||process.versions.node.split(".")[0]!=="24")
    throw Error("请使用 Windows x64 和 Node.js 24 x64。");
  fs.mkdirSync(work,{recursive:true});
  fs.mkdirSync(stage,{recursive:true});
  const system=path.join(process.env.WINDIR,"System32");
  const sdk=path.join(work,"sdk.nupkg");
  const valid=()=>fs.existsSync(sdk)&&crypto.createHash("sha256").update(fs.readFileSync(sdk)).digest("hex")===pin;
  if(!valid()){
    run(path.join(system,"curl.exe"),["-q","-fsSL","--proto","=https","--retry","2","--max-time","120",
      "-o",sdk,"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/"+version+"/microsoft.web.webview2."+version+".nupkg"]);
  }
  if(!valid())throw Error("WebView2 SDK 校验失败，未使用此文件。");
  const bindings=["Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll"];
  const sources=[...bindings.map(n=>"lib/net462/"+n),"runtimes/win-x64/native/WebView2Loader.dll","LICENSE.txt","NOTICE.txt"];
  run(path.join(system,"tar.exe"),["-xf",sdk,"-C",work,...sources]);
  fs.mkdirSync(path.join(stage,"licenses"),{recursive:true});
  for(const f of sources){
    const name=f.endsWith(".txt")?"licenses/WebView2-"+f:path.basename(f);
    fs.copyFileSync(path.join(work,f),path.join(stage,name));
  }
  await require("./icon.cjs")(work,deps);
  const csc=path.join(process.env.WINDIR,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
  run(csc,["/nologo","/codepage:65001","/target:winexe","/platform:x64","/optimize+",
    "/reference:System.Windows.Forms.dll","/reference:System.Drawing.dll",
    ...bindings.map(f=>"/reference:"+path.join(stage,f)),
    "/win32icon:"+path.join(work,"Xiansuo.ico"),"/win32manifest:"+path.join(__dirname,"desktop.manifest"),
    ...(source?["/define:SOURCE_TREE"]:[]),"/out:"+path.join(stage,"Xiansuo.exe"),path.join(__dirname,"Xiansuo.cs")]);
  if(source)fs.writeFileSync(path.join(stage,"node.path"),process.execPath,"utf8");
}
module.exports={compile};
if(require.main===module)(async()=>{
  const stage=path.join(root,".cache","desktop"),work=path.join(root,".cache","desktop-build");
  const exe=path.join(stage,"Xiansuo.exe");
  if(!fs.existsSync(exe)&&process.argv.includes("--stop")){
    run(process.execPath,[path.join(root,"launcher.cjs"),"stop"]);
    return;
  }
  if(!fs.existsSync(exe)||process.argv.includes("--build")){
    await compile({work,stage,deps:path.join(root,"node_modules"),source:true});
  }
  if(!process.argv.includes("--build")){
    const child=spawn(exe,process.argv.includes("--stop")?["--stop"]:[],{cwd:root,detached:true,stdio:"ignore"});
    child.on("error",e=>{console.error(e.message);process.exitCode=1});
    if(process.argv.includes("--stop"))child.on("exit",code=>{process.exitCode=code||0});
    else child.unref();
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
