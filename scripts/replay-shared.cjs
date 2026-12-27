"use strict";
// Repeat evaluation on released development cases in a scratch directory.
// Neither independent predictions nor seals may be modified here.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process"),S=require("../src/semantic.cjs");
const name=process.argv[2]||"semantic";
if(!["semantic","holdout","judgment","understanding","context","paired"].includes(name))throw Error("只允许回放已经公开的开发集");
const src=path.resolve(__dirname,"../tests/blind",name);
async function run(){
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"zhiye-replay-"));
 try{
  fs.mkdirSync(path.join(scratch,".sealed"));
  for(const file of ["seal.json","input.json",".sealed/truth.json",".sealed/score.cjs",".sealed/protocol.md"])
   fs.copyFileSync(path.join(src,file),path.join(scratch,file));
  const score=path.join(scratch,".sealed/score.cjs");
  const {history,queries}=require(path.join(scratch,"input.json"));
  const search=await S.index(history),rows=[];
  for(const n of queries){
   const {top3,edges}=await search(n);
   rows.push({id:n.id,top3,edges:edges.map(e=>({target:e.right.id,relation:e.relation,left:e.left.text,right:e.right.text,
     starts:[e.left.start,e.right.start]}))});
  }
  fs.writeFileSync(path.join(scratch,"predictions.json"),JSON.stringify(rows.map(row=>({...row,edges:row.edges.map(({starts,...e})=>e)}))));
  const stats=JSON.parse(execFileSync(process.execPath,[score],{encoding:"utf8",windowsHide:true}));
  const {edges}=JSON.parse(fs.readFileSync(path.join(scratch,".sealed/scored.json"),"utf8"));
  stats.incidental=edges.filter(e=>e.ls.dirty===true||e.rs.dirty===true).length;
  const changes={};
  const {answers}=require(path.join(src,".sealed/truth.json"));
  const previous=new Map(require(path.join(src,"predictions.json")).map(x=>[x.id,x]));
  const current=new Map(rows.map(x=>[x.id,x]));
  function label(a,{top3,edges}){
   if(!a.target)return edges.length?"falseLink":"none";
   if(edges.some(e=>e.target===a.target&&e.relation===a.relation))return "correct";
   if(!top3.includes(a.target))return "outside";
   if(!edges.length)return "abstained";
   return edges.some(e=>e.target===a.target)?"wrongType":"wrongTarget";
  }
  for(const a of answers){
   const from=label(a,previous.get(a.id)),to=label(a,current.get(a.id));
   (changes[from]??={})[to]=(changes[from]?.[to]||0)+1;
  }
  const cases={};
  if(["understanding","context","paired"].includes(name)){
   const reviewed=require(path.join(src,".sealed/review.json")).decisions;
   for(const a of answers){
    if(!["abstained","falseLink","wrongType"].includes(label(a,previous.get(a.id)))&&!reviewed.some(e=>!e.support&&e.key===a.id+"/0"))continue;
    const item=current.get(a.id),edge=item.edges.find(e=>e.target===a.target);
    cases[a.id]={status:label(a,item),relation:edge?.relation};
    if(edge){
     const [l,r]=edge.starts;
     cases[a.id].current=[l,l+edge.left.length];
     cases[a.id].old=[r,r+edge.right.length];
    }
   }
  }
  console.log(JSON.stringify({name,type:"开发回放，曾参与训练",stats,changes,cases},null,2));
 }finally{fs.rmSync(scratch,{recursive:true,force:true,maxRetries:3})}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
