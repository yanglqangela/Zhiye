// Copy the deployment allowlist into a dedicated, already initialized Sites starter.
"use strict";
const fs=require("node:fs"),path=require("node:path");
const destination=path.resolve(process.argv[2]||".");
if(!fs.existsSync(path.join(destination,"app/chatgpt-auth.ts"))||
   !fs.existsSync(path.join(destination,".openai/hosting.json"))||
   !fs.existsSync(path.join(destination,"worker/index.ts"))) throw Error("Target must be an initialized Sites starter");
function copy(folder,source,target=source,immutable=false){
  const origin=path.join(folder,source),file=path.join(destination,target);
  if(!fs.lstatSync(origin).isFile())throw Error("Unexpected source");
  if(immutable&&fs.existsSync(file)&&!fs.readFileSync(file).equals(fs.readFileSync(origin)))throw Error("Migration conflict "+target);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.copyFileSync(origin,file);
}
for(const file of ["db/schema.ts","service.mjs"])copy(__dirname,file);
for(const folder of ["drizzle","site"]){
  const base=path.join(__dirname,folder);
  for(const f of fs.readdirSync(base,{recursive:true})){
    if(fs.lstatSync(path.join(base,f)).isDirectory())continue;
    if(!/^[\w.\-\[\]\/\\]+$/.test(f)||!/[.](js|mjs|css|ts|tsx|sql|json)$/.test(f))throw Error("Unexpected file "+f);
    copy(base,f,folder==="site"?f:path.join(folder,f),folder==="drizzle");
  }
}
for(const asset of ["0.jpg","1.jpg","2.jpg","3.jpg","xiansuo.svg","exhibition.js","exhibition.css"])
  copy(path.resolve(__dirname,"../public"),asset,"public/"+asset);
console.log("Prepared exhibition service, renderer and public example.");
