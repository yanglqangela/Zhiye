"use strict";
// The standalone trial and the workspace share one template. Keep trial input
// only in this document and never pass it through the note editor or storage.
const mountRelations=(()=>{
 let owner,lab;
 return async function mount(target,id){
  if(owner!==id){owner=id;lab=null}
  if(lab){target.replaceChildren(lab);return}
  target.textContent="正在打开自动关联…";
  try{
   const response=await fetch("/relations",{credentials:"omit"});
   if(!response.ok)throw Error();
   const template=new DOMParser().parseFromString(await response.text(),"text/html").querySelector(".relationLab");
   if(!template)throw Error();
   if(!target.isConnected||owner!==id)return;
   const element=document.importNode(template,true);
   target.replaceChildren(element);
   bindComparison(element);
   lab=element;
  }catch{
   if(!target.isConnected)return;
   const retry=document.createElement("button");
   retry.textContent="关联工具加载失败，点击重试";
   retry.onclick=()=>mount(target,id);
   target.replaceChildren(retry);
  }
 };
})();
if(document.getElementById("reading"))bindComparison(document);
function bindComparison(host){
 const $=id=>host===document?document.getElementById(id):host.querySelector("#"+id);
 const old=$("old"),text=$("text");
 const leak="青禾仓库屋顶漏水导致地面积水。",fix="青禾仓库屋顶漏水已修复，复测正常。";
 const borrow="松桥书屋借书一直使用纸质借阅卡。";
 const pairs=[[leak,fix],[leak,fix+"第二天又漏水了。"],
  [borrow,"松桥书屋借书已改用电子借阅码，纸质借阅卡正式停用。"],
  [borrow,"松桥书屋借书已启用电子借阅码，纸质借阅卡仍可使用。"],
  ["房门的锁芯卡住了，怎么也打不开。","入户门换好锁，钥匙一拧就开。"]];
 const buttons=[...host.querySelectorAll(".examples button")];
 let sequence=0,busy=false;
 const submit=host.querySelector(".run");
 function setBusy(value){
  busy=value;
  submit.disabled=value;
  $("reading").setAttribute?.("aria-busy",String(value));
 }
 function show(label,reason="",kind="",left="",right=""){
  $("label").textContent=label;
  $("reason").textContent=reason;
  $("reading").dataset.kind=kind;
  const direction={topic:"新记录 ↔ 旧记录",solves:"新记录 → 旧记录",replaces:"新记录 → 旧记录"}[kind];
  $("direction").textContent=direction||"";
  $("direction").hidden=!direction;
  $("right").textContent=right;$("left").textContent=left;
  $("quotes").hidden=!(left&&right);
 }
 function refresh(){
  ++sequence;setBusy(false);
  $("oc").textContent=old.value.length+" / 1200";
  $("nc").textContent=text.value.length+" / 1200";
  buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(pairs[i][0]===old.value&&pairs[i][1]===text.value)));
  show("等待判断","修改后点击「判断关联」，或按 Ctrl + Enter。");
 }
 async function run(automatic=false){
  if(busy)return;
  const id=++sequence;
  if(!old.value.trim()||!text.value.trim())return show("还缺少内容","请填写两篇记录。");
  setBusy(true);show("正在核对…");
  try{
   if(typeof ZhiyeModels!=="undefined"){
    const ready=await ZhiyeModels.ensure(automatic);
    if(id!==sequence)return;
    if(host.isConnected===false)return refresh();
    if(!ready)return show("首次使用需要本机模型","点击「判断关联」选择下载。写笔记和看图谱无需模型。");
   }
   const result=await fetch("/compare",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({old:old.value,text:text.value})});
   if(result.status===503){if(id===sequence)show("本机模型不可用","请检查本地模型文件。内容没有外发。");return}
   if(!result.ok)throw Error();
   const v=await result.json();
   if(id===sequence)show(v.label,v.reason,v.relation,v.left,v.right);
  }catch{if(id===sequence)show("暂时无法判断","请检查本机织页是否正在运行。")}
  finally{if(id===sequence)setBusy(false)}
 }
 function example(i,automatic=false){[old.value,text.value]=pairs[i];refresh();return run(automatic)}
 buttons.forEach((b,i)=>b.onclick=()=>example(i));
 $("clear").onclick=()=>{old.value=text.value="";refresh();old.focus()};
 $("swap").onclick=()=>{[old.value,text.value]=[text.value,old.value];refresh();if(old.value.trim()&&text.value.trim())return run()};
 const form=host.querySelector("form");
 form.oninput=refresh;
 form.onsubmit=e=>{e.preventDefault();run()};
 form.onkeydown=e=>{if(!e.isComposing&&e.ctrlKey&&e.key==="Enter"){e.preventDefault();run()}};
 example(0,true);
}
