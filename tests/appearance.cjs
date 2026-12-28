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
test("离线作品展自带线索标识和标签页图标，不回连本机",async()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,"../public",f),"utf8");
 const g={id:"gallery-test",name:"",works:[],skills:[],theme:"azure"};
 let output;
 const ctx=vm.createContext({
  document:{querySelector:()=>null,addEventListener(){},createElement:()=>({click(){}})},
  window:{},access:{epoch:0,requireActive(){}},setInterval(){},setTimeout(){},
  URL:{createObjectURL:blob=>{output=blob;return "blob:test"}},Blob,
  FolioAppearance:render("/studio","","azure").appearance,chips:()=>"",
  fetch:async url=>{
   if(url==="/session")return new Promise(()=>{});
   assert.match(url,/^\/(xiansuo\.svg|[a-z-]+\.css)$/);
   return {ok:true,text:async()=>read(url.slice(1))};
  },g
 });
 vm.runInContext(read("main.js"),ctx);
 await vm.runInContext("db=g;api=async()=>({...g});exportFile(g)",ctx);
 const html=await output.text();
 assert.match(html,/<title>线索 · 作品展<\/title>/);
 assert.doesNotMatch(html,/织页|(?:src|href)="\/xiansuo\.svg"/);
 const images=Array.from(html.matchAll(/(?:href|src)="data:image\/svg\+xml;charset=utf-8,([^"]+)"/g));
 assert.equal(images.length,2);
 for(const image of images)assert.equal(decodeURIComponent(image[1]),read("xiansuo.svg"));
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
