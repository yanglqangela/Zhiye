"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const source=fs.readFileSync(path.resolve(__dirname,"../public/appearance.js"),"utf8");
test("线索的桌面图标在所有尺寸保留圆角、银色回环和蓝点",async t=>{
 const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"xiansuo-icon-"));
 const file=path.join(tmp,"Xiansuo.ico");
 t.after(()=>{if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(tmp)});
 await require("../packaging/windows/icon.cjs")(tmp,path.resolve(__dirname,"../node_modules"));
 const bytes=fs.readFileSync(file);
 const sizes=[16,20,24,28,32,36,40,48,60,64,72,80,96,128,256];
 assert.equal(bytes.readUInt16LE(2),1);
 assert.equal(bytes.readUInt16LE(4),sizes.length);
 let offset=6+16*sizes.length;
 for(const [i,n] of sizes.entries()){
  const p=6+16*i;
  assert.equal(bytes[p]||256,n);
  assert.equal(bytes[p+1]||256,n);
  assert.equal(bytes.readUInt32LE(p+12),offset);
  const end=offset+bytes.readUInt32LE(p+8);
  const {data,info}=await require("sharp")(bytes.subarray(offset,end)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height,data[3]],[n,n,0]);
  let dot=false,loop=false;
  for(let j=0;j<data.length;j+=4){
   if(data[j+3]<180)continue;
   if(data[j+2]-data[j]>50 && (j/4)%n>n*.79)dot=true;
   if(data[j]>200 && data[j+1]>200 && data[j+2]>200)loop=true;
  }
  assert(dot&&loop,"missing mark at "+n+" px");
  offset=end;
 }
 assert.equal(offset,bytes.length);
});
function offlineExport(chosen, versions=[chosen,chosen]){
 const read=f=>fs.readFileSync(path.join(__dirname,"../public",f),"utf8");
 const requests=[],checks=[];
 let output,filename;
 class Reader{
  async readAsDataURL(blob){
   this.result="data:"+blob.type+";base64,"+Buffer.from(await blob.arrayBuffer()).toString("base64");
   this.onload();
  }
 }
 const ctx=vm.createContext({
  document:{querySelector:()=>null,addEventListener(){},createElement:()=>({click(){filename=this.download}})},
  window:{},access:{epoch:0,requireActive(){}},setInterval(){},setTimeout(){},crypto:require("node:crypto"),
  URL:class extends URL{static createObjectURL(blob){output=blob;return "blob:test"}},Blob,FileReader:Reader,
  FolioAppearance:render("/studio","","azure").appearance,
  fetch:async url=>{
   if(url==="/session")return new Promise(()=>{});
   requests.push(url);
   if(url.startsWith("/public/"))return {ok:true,blob:async()=>new Blob(["image"],{type:"image/jpeg"})};
   assert.match(url,/^\/(xiansuo\.svg|exhibition\.(css|js))$/);
   return {ok:true,text:async()=>read(url.slice(1))};
  },
  chosen,revalidate:async path=>{
   assert.equal(path,"gallery/"+chosen.id);
   checks.push(path);
   return versions[checks.length-1];
  }
 });
 vm.runInContext(read("main.js"),ctx);
 return {checks,requests,downloaded:()=>!!output,run:async()=>{
  await vm.runInContext("db={id:chosen.id};api=revalidate;exportFile(chosen)",ctx);
  assert.equal(filename,"作品展.html");
  return output.text();
 }};
}
test("离线作品展自带展览组件、线索标识与标签页图标，不回连本机",async()=>{
 const g={id:"gallery-test",name:"",works:[{id:"text-work",title:"我的作品"}],theme:"azure"};
 const download=offlineExport(g),html=await download.run();
 assert.equal(download.checks.length,2);
 assert.match(html,/<title>线索 · 作品展<\/title>/);
 assert.match(html,/default-src 'none'/);
 assert.doesNotMatch(html,/织页|(?:src|href)="\/|SIL OPEN FONT LICENSE|gallery-test|text-work/);
 const logo=html.match(/href="(data:image\/svg\+xml;charset=utf-8,[^"]+)"/)[1];
 assert.equal(decodeURIComponent(logo.split(",")[1]),fs.readFileSync(path.join(__dirname,"../public/xiansuo.svg"),"utf8"));
 const scripts=Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),m=>m[1]);
 assert.equal(scripts.length,2);
 const component=fs.readFileSync(path.join(__dirname,"../public/exhibition.js"),"utf8");
 assert.ok(scripts[1].startsWith(component));
 new vm.Script(scripts[1]);
 let mounted;
 vm.runInNewContext(scripts[1].slice(component.length),{
  document:{getElementById:()=>({textContent:scripts[0]}),querySelector:selector=>selector==="main"?"root":{href:logo}},
  window:{XiansuoExhibition:{mount:(el,model,options)=>{mounted={el,model,options}}}}
 });
 assert.equal(mounted.el,"root");
 assert.equal(mounted.model.works[0].title,"我的作品");
 assert.equal(mounted.options.logo,logo);
});
test("只导出已勾选的公开字段和图片，移除本机标识，特殊字符不会结束脚本",async()=>{
 const hostile='</title></script><script>bad()</script><!-- & "特殊"';
 const item={id:"original-work-id",title:hostile,code:hostile,images:["shared-media"],cover:"shared-media",
  sections:[{title:"公开段落",body:"说明",internal:"SHOULD_NOT_APPEAR"}],
  likes:{count:42,active:true},privateUrl:"SHOULD_NOT_APPEAR"};
 const g={id:"local-account-id",theme:"classic",name:"作者",bio:"SHOULD_NOT_APPEAR",avatar:"hidden-avatar",
  banner:"hidden-banner",skills:"SHOULD_NOT_APPEAR",sites:["https://example.org/a","https://unselected.example/"],
  works:[item,{id:"hidden-work",title:"SHOULD_NOT_APPEAR",cover:"unselected-image"}]};
 const selection={...g,title:hostile,bio:"",avatar:"",banner:"",skills:"",sites:g.sites.slice(0,1),works:[item]};
 const changed={...g,bio:"已修改",works:[{...item,likes:{count:43,active:false}}]};
 const download=offlineExport(selection,[g,changed]),html=await download.run();
 assert.equal(download.checks.length,2);
 assert.deepEqual(download.requests.filter(r=>r.startsWith("/public/")),["/public/local-account-id/shared-media"]);
 assert.doesNotMatch(html,/SHOULD_NOT_APPEAR|hidden-avatar|hidden-banner|original-work-id|local-account-id|shared-media|unselected|hidden-work|"likes"|<script>bad/);
 assert.equal((html.match(/<\/script>/gi)||[]).length,2);
 assert.match(html,/SIL OPEN FONT LICENSE/);
 const data=JSON.parse(html.match(/id="exhibition-data">([^<]*)<\/script>/)[1]);
 assert.equal(data.gallery.title,hostile);
 assert.equal(data.gallery.works[0].code,hostile);
 assert.deepEqual(data.gallery.works[0].sections,[{title:"公开段落",body:"说明"}]);
 assert.deepEqual(data.gallery.sites,["https://example.org/a"]);
 assert.equal(data.images.length,1);
 assert.equal(data.images[data.gallery.works[0].cover],"data:image/jpeg;base64,aW1hZ2U=");
});
test("下载前阻止越权选择、重复作品、撤展及制作中发生的资料变更",async()=>{
 const work={id:"text-work",title:"示例",description:"原文"};
 const g={id:"gallery-test",theme:"azure",name:"作者",sites:["https://example.org"],works:[work]};
 for(const versions of [
  [{...g,id:"other"}],[{...g,sites:[]}],[{...g,name:""}],[{...g,works:[]}],
  [g,{...g,works:[]}],[g,{...g,theme:"iris"}],[g,{...g,works:[{...work,description:"改写"}]}]
 ]){
  const download=offlineExport(g,versions);
  await assert.rejects(download.run(),/重新预览/);
  assert.equal(download.downloaded(),false);
  if(versions.length===1)assert.equal(download.requests.length,0);
 }
 for(const works of [[],[work,work],[{...work,id:"other"}]]){
  const download=offlineExport({...g,works},[g]);
  await assert.rejects(download.run(),/重新预览/);
  assert.equal(download.downloaded(),false);
 }
});
function render(pathname,search,pref){
 const faces=[],writes=[];
 const document={documentElement:{dataset:{}},fonts:{add:f=>faces.push(f)},addEventListener(){}};
 class FontFace{
  constructor(name,bytes,options){
   assert.equal(name,"ZhiyePixel");
   assert.equal(Buffer.from(bytes.slice(0,4)).toString(),"wOF2");
   this.range=options.unicodeRange;
  }
  async load(){return this}
 }
 const window={location:{pathname,search},FontFace};
 const localStorage={getItem:()=>pref,setItem:(k,v)=>writes.push([k,v])};
 vm.runInNewContext(source,{window,document,localStorage,URLSearchParams,FontFace,atob});
 return {theme:()=>document.documentElement.dataset.theme,appearance:window.FolioAppearance,writes,faces};
}
test("像素晴野沿用 classic 设置，使用本地字体，切换时不重复加载",async()=>{
 const {theme,appearance,writes,faces}=render("/studio","","classic");
 assert.equal(appearance.choices.azure,"素白");
 assert.equal(theme(),"classic");
 assert.equal(appearance.choices.classic,"像素晴野");
 appearance.set("iris");
 appearance.set("classic");
 await new Promise(r=>setImmediate(r));
 assert.equal(faces.length,2);
 assert.deepEqual(writes,[]);
 appearance.set("classic",true);
 assert.deepEqual(writes,[["folio.appearance","classic"]]);
});
test("直达预览只在示例生效，保留已有偏好",()=>{
 for(const p of ["/showcase","/explore"]){
  const {theme,appearance,writes}=render(p,"?theme=classic","iris");
  assert.equal(theme(),"classic");
  assert.equal(appearance.preference(),"iris");
  assert.deepEqual(writes,[]);
 }
 for(const p of ["/studio","/relations","/u/another","/materials","/questions","/notes"]){
  assert.equal(render(p,"?theme=classic","iris").theme(),"iris");
 }
 assert.equal(render("/explore","?theme=invalid",null).theme(),"azure");
});
test("离线展厅仅在像素主题附带字体与许可",()=>{
 const {appearance}=render("/showcase","","azure");
 const css=appearance.exportFont("classic");
 assert.match(css,/SIL OPEN FONT LICENSE/);
 assert.equal((css.match(/url\(data:font\/woff2;base64,/g)||[]).length,2);
 assert.doesNotMatch(css,/<\/style|url\(https?:/i);
 for(const t of ["azure","iris","graphite",undefined])assert.equal(appearance.exportFont(t),"");
});

test("像素风景和图标图集可离线解码，标题与按钮的前景对比度达到 4.5",async()=>{
 const css=fs.readFileSync(path.resolve(__dirname,"../public/folio-themes.css"),"utf8");
 const classic=css.slice(css.indexOf('html[data-theme="classic"]'),css.indexOf('html[data-theme="iris"]'));
 const images=Array.from(classic.matchAll(/url\("data:image\/png;base64,([^"]+)"\)/g));
 assert.equal(images.length,2);
 const sharp=require("sharp");
 const sizes=await Promise.all(images.map(async match=>{
  const {info}=await sharp(Buffer.from(match[1],"base64")).raw().toBuffer({resolveWithObject:true});
  return [info.width,info.height];
 }));
 assert.deepEqual(sizes,[[432,58],[144,16]]);
 function light(name){
  const hex=classic.match(new RegExp("--"+name+": *(#[a-f0-9]{6})[;}]","i"))[1];
  const rgb=hex.slice(1).match(/../g).map(channel=>{
   const s=parseInt(channel,16)/255;
   return s<=.04045?s/12.92:Math.pow((s+.055)/1.055,2.4);
  });
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]+.05;
 }
 for(const [p,q] of [["wf-bg","wf-text"],["wf-surface","wf-muted"],["wf-on-accent","wf-accent-fill"],["pixel-yellow","pixel-ink"]]){
  assert.ok(light(p)/light(q)>=4.5,p+" / "+q);
 }
});

test("落日海岸和深空观测只在公开示例接受预览参数",()=>{
 for(const [t,label] of [["iris","落日海岸"],["graphite","深空观测"]]){
  for(const p of ["/explore","/showcase"]){
   const {theme,appearance,writes}=render(p,"?theme="+t,"classic");
   assert.equal(theme(),t);
   assert.equal(appearance.choices[t],label);
   assert.equal(appearance.preference(),"classic");
   assert.deepEqual(writes,[]);
  }
  for(const p of ["/studio","/relations","/u/another","/materials","/notes","/questions"]){
   assert.equal(render(p,"?theme="+t,"azure").theme(),"azure");
  }
 }
 assert.equal(render("/explore","?theme=constructor","classic").theme(),"classic");
});
test("两套插画完整、可离线解码，展厅仅嵌入对应插画",async()=>{
 const sharp=require("sharp"),css=fs.readFileSync(path.resolve(__dirname,"../public/folio-themes.css"),"utf8");
 const art=css=>Array.from(css.matchAll(/--plate:url\("data:image\/webp;base64,([^"]+)"\)/g));
 const {appearance}=render("/showcase","","azure");
 const all=art(css);
 assert.equal(all.length,2);assert.notEqual(all[0][1],all[1][1]);
 for(const [i,t] of ["iris","graphite"].entries()){
  const embedded=art(appearance.galleryStyles(css,t));
  assert.equal(embedded.length,1);assert.equal(embedded[0][1],all[i][1]);
  const {info}=await sharp(Buffer.from(embedded[0][1],"base64")).raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width/info.height,3);assert.ok(info.width>=1000);
 }
 for(const t of ["classic","azure",undefined])assert.equal(art(appearance.galleryStyles(css,t)).length,0);
});
test("明暗主题的正文、次要文字、链接和主按钮均有足够对比度",()=>{
 const css=fs.readFileSync(path.resolve(__dirname,"../public/folio-themes.css"),"utf8");
 const luminance=color=>{
  const rgb=color.slice(1).match(/../g).map(s=>parseInt(s,16)/255)
   .map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]+.05;
 };
 for(const t of ["azure","iris","graphite"]){ 
  const block=css.split('html[data-theme="'+t+'"] {')[1].split('}')[0];
  const palette=Object.fromEntries(Array.from(block.matchAll(/--wf-([\w-]+):([^;]+)/g),m=>[m[1],(m[2].match(/#[a-f0-9]{6}/gi)||[]).map(luminance)]));
  for(const fg of ["text","muted","accent","on-accent"]){
   for(const bg of fg==="on-accent"?["accent-fill"]:["bg","surface"]){
    assert(palette[bg].length&&palette[fg].length);
    for(const l of palette[bg]){
     const ratio=l/palette[fg][0];
     assert(Math.max(ratio,1/ratio)>=4.5,t+" "+fg+" / "+bg);
    }
   }
  }
 }
});
