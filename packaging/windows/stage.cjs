"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {createHash} = require("node:crypto");
const assert = require("node:assert/strict");
const [work, stage] = process.argv.slice(2);
const root = path.resolve(__dirname,"../..");
const deps = path.join(work, "dependencies", "node_modules");
const sha = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
assert.equal(process.arch, "x64");
assert.equal(process.platform, "win32");
assert.equal(process.versions.node.split(".")[0], "24");
const files = new Set(), dirs = new Set();
function add(source, relative) {
  assert(!/[\r\n"$:]/.test(relative) && !relative.split(/[\\/]/).includes(".."));
  assert(fs.lstatSync(source).isFile(), source);
  const target = path.join(stage,relative);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
}
function dependency(name, pattern) {
  const base=path.join(deps,name);
  for (const f of fs.readdirSync(base,{recursive:true})) {
    const source=path.join(base,f);
    const relative=f.replaceAll("\\","/");
    if(fs.lstatSync(source).isDirectory() || !pattern.test(relative) || /\.(?:d\.ts|map)$/.test(relative)) continue;
    add(source,"node_modules/"+name+"/"+relative);
  }
}
async function build() {
  const read=file=>fs.readFileSync(path.join(root,file),"utf8");
  const version=read("packaging/windows/setup.nsi").match(/^!define VERSION "(\d+\.\d+\.\d+)"/m)?.[1];
  assert(version,"Missing Windows release version");
  assert(read("packaging/windows/Xiansuo.cs").includes('AssemblyVersion("'+version+'.0")'),"Desktop version mismatch");
  assert(read("packaging/windows/desktop.manifest").includes('assemblyIdentity version="'+version+'.0"'),"Manifest version mismatch");
  for(const name of ["Lite","Offline"]){
    assert(read("README.md").includes("/releases/download/v"+version+"/Xiansuo-"+name+"-"+version+"-x64.exe"),
      "README download does not match the "+name+" installer");
  }
  // Only tracked application files, verified artifacts and Windows dependencies.
  const tracked=execFileSync("git",["ls-files","-z","--","src","public","launcher.cjs"],{cwd:root,encoding:"utf8"});
  for(const file of tracked.split("\0").filter(Boolean)){
    assert(!/(?:^|\/)\.|(?:\.sqlite|\.log|\.db|\.env|\.pem|\.key|\.bak|\.onnx)$/i.test(file),file);
    // Legacy renderer fixtures are only used by source regression tests.
    if(file==="public/planets.js" || file==="public/vendor/3d-force-graph.min.js")continue;
    add(path.join(root,file),file);
  }
  const models=require("../../models/artifacts.json");
  assert.deepEqual(Object.keys(models).sort(),["encoder.onnx","entailment.onnx","judgment.onnx","vocab.txt"]);
  for(const [file,hash] of Object.entries(models)){
    const source=path.join(root,"models",file);
    assert.equal(sha(source),hash,file);
    add(source,"models/"+file);
  }
  add(path.join(root,"models/artifacts.json"),"models/artifacts.json");
  add(process.execPath,"runtime/node.exe");
  add(path.join(path.dirname(process.execPath),"LICENSE"),"licenses/Node-LICENSE.txt");
  for(const f of ["FlagEmbedding-LICENSE.txt","Apache-2.0.txt","kb-agent-LICENSE.txt"])
    add(path.join(root,"docs",f),"licenses/"+f);
  add(path.join(work,"ort-LICENSE"),"licenses/ONNX-Runtime-LICENSE.txt");
  add(path.join(work,"ort-ThirdPartyNotices.txt"),"licenses/ONNX-Runtime-ThirdPartyNotices.txt");
  add(path.join(root,"models/README.md"),"licenses/models.md");
  add(path.join(root,"docs/素材与代码说明.md"),"licenses/credits.md");
  add(path.join(__dirname,"native-check.cjs"),"native-check.cjs");
  dependency("onnxruntime-node",/^(package\.json|dist\/|bin\/napi-v6\/win32\/x64\/)/);
  dependency("onnxruntime-common",/^(package\.json|dist\/cjs\/)/);
  for(const name of ["sharp","@img/colour","@img/sharp-win32-x64","detect-libc","semver"])
    dependency(name,/^(?!src\/|install\/|test\/|\.|.*\.md$)/);
  await require("./desktop.cjs").compile({work,stage,deps,source:false});
  execFileSync(path.join(stage,"runtime/node.exe"),["native-check.cjs"],{cwd:stage,windowsHide:true,stdio:"inherit"});
  // Delete only files owned by the installer. Never recursively delete the install root.
  let bytes=0;
  for(const f of fs.readdirSync(stage,{recursive:true})){
    assert(!/["$\n\r]/.test(f));
    const info=fs.lstatSync(path.join(stage,f));
    if(info.isDirectory()) dirs.add(f);
    else { files.add(f); bytes+=info.size; }
  }
  const remove=[
    ...[...files].map(f=>'Delete "$INSTDIR\\app\\'+f+'"'),
    ...[...dirs].sort((a,b)=>b.length-a.length).map(f=>'RMDir "$INSTDIR\\app\\'+f+'"'),
    'RMDir "$INSTDIR\\app"'
  ];
  fs.writeFileSync(path.join(work,"remove.nsh"),"\ufeff"+remove.join("\r\n")+"\r\n");
  const weights=Object.keys(models).filter(n=>n.endsWith(".onnx"))
    .reduce((sum,n)=>sum+fs.statSync(path.join(stage,"models",n)).size,0);
  fs.writeFileSync(path.join(work,"size.nsh"),
    "!ifdef LITE\r\n!define APP_KB "+Math.ceil((bytes-weights)/1024)+"\r\n!else\r\n!define APP_KB "+Math.ceil(bytes/1024)+"\r\n!endif\r\n");
  console.log(files.size+" files, "+bytes+" bytes");
}
build().catch(e=>{ console.error(e);process.exitCode=1; });
