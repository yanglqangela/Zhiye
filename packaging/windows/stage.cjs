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
async function icon() {
  const sharp = require(path.join(deps,"sharp"));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
    '<defs><linearGradient id="sky" x2=".84" y2="1"><stop stop-color="#246979"/><stop offset="1" stop-color="#0c293f"/></linearGradient></defs>' +
    '<rect x="6" y="6" width="244" height="244" rx="58" fill="url(#sky)"/>' +
    '<path fill="#8cd7c8" d="M46 72Q83 68 119 99V205Q91 182 46 183Z"/>' +
    '<path fill="#fcf7e6" d="M137 112Q172 85 210 88V184Q171 180 137 205Z"/>' +
    '<path fill="#ffd482" d="M137 26C144 61 147 64 180 70C149 77 143 81 137 112C130 81 125 77 93 70C125 64 130 59 137 26Z"/></svg>');
  const sizes=[16,24,32,48,64,128,256];
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  const chunks=[header];let offset=header.length;
  for(const [i,n] of sizes.entries()){
    const img=await sharp(svg).resize(n).png().toBuffer(),p=6+16*i;
    header[p]=header[p+1]=n&255;
    header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);
    header.writeUInt32LE(img.length,p+8);header.writeUInt32LE(offset,p+12);
    chunks.push(img);offset+=img.length;
  }
  fs.writeFileSync(path.join(work,"Zhiye.ico"),Buffer.concat(chunks));
}

async function build() {
  // Only tracked application files, verified artifacts and Windows dependencies.
  const tracked=execFileSync("git",["ls-files","-z","--","src","public","launcher.cjs"],{cwd:root,encoding:"utf8"});
  for(const file of tracked.split("\0").filter(Boolean)){
    assert(!/(?:^|\/)\.|(?:\.sqlite|\.log|\.db|\.env|\.pem|\.key|\.bak|\.onnx)$/i.test(file),file);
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
  await icon();

  const csc=path.join(process.env.WINDIR,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
  execFileSync(csc,["/nologo","/codepage:65001","/target:winexe","/platform:x64","/optimize+",
    "/reference:System.Windows.Forms.dll","/reference:System.Drawing.dll",
    "/win32icon:"+path.join(work,"Zhiye.ico"),"/out:"+path.join(stage,"Zhiye.exe"),path.join(__dirname,"Zhiye.cs")],
    {stdio:"inherit",windowsHide:true});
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
