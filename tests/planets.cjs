"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const T=require("../public/vendor/three.core.js"),{createSky}=require("../public/planets.js");
function build(n){
 const scene=new T.Scene(),sky=createSky(scene,n);
 const items=Array.from({length:n},(_,i)=>({id:"item"+i,x:40*i,y:Math.sin(i)*100,z:Math.cos(i)*100,radius:9,core:i%3===0,ref:{id:"item"+i,type:i%2?"work":"topic",near:new Map()}}));
 const get=k=>scene.getObjectByName(k),count=k=>get(k).geometry.instanceCount;
 return {scene,sky,items,get,count};
}
test("星图密度控制云层、星环和远处节点，移除时释放几何与材质",()=>{
 for(const [n,budget] of [[10,3],[45,2],[1200,0]]){
  const {scene,sky,items,get,count}=build(n);
  sky.update(items,[],null,null,()=>50);
  assert.equal(count("地表"),n);assert.equal(count("云层"),budget);assert.ok(count("星环")<=5);
  assert.equal(scene.children[0].children.length,7);
  const lead=items[1].ref;
  sky.update(items,[],lead,null,()=>7);
  assert.equal(count("云层"),1);assert.equal(count("星环"),1);assert.equal(count("大气"),1);
  assert.equal(get("地表").geometry.attributes.style.getW(0),0);
  assert.equal(get("地表").geometry.attributes.style.getW(1),1);
  sky.time(1.5);assert.equal(get("云层").material.uniforms.clock.value,1.5);
  let released=0;
  scene.children[0].children.forEach(m=>{for(const v of [m.geometry,m.material])v.addEventListener("dispose",()=>released++)});
  sky.dispose();assert.equal(released,14);assert.equal(scene.children.length,0);
 }
});
test("关联光束依据语义方向而非布局顺序，使用世界坐标和深度遮挡",()=>{
 const {sky,items,get,count}=build(3);
 const a=items[0].ref,b=items[1].ref,rel={role:{target:a.id},relation:"solves"};
 a.near.set(b,[rel]);b.near.set(a,[rel]);
 sky.update(items,[{a,b}],b,rel);
 const beam=get("关联光束");
 assert.equal(count("关联光束"),1);assert.equal(beam.material.depthTest,true);
 assert.equal(beam.geometry.attributes.head.getX(0),0);
 assert.equal(beam.geometry.attributes.tail.getX(0),40);
 assert.notEqual(beam.geometry.attributes.head.getZ(0),beam.geometry.attributes.tail.getZ(0));
 assert.equal(get("地表").material.depthWrite,true);
 sky.update(items,[],null,null);assert.equal(count("关联光束"),0);sky.dispose();
});

test("四套主题实时换材质和光束，复用原来的场景和节点，保留焦点与语义方向",()=>{
 const {sky,items,get,scene,count}=build(48);
 const a=items[0].ref,b=items[1].ref;
 const rel={role:{target:b.id},relation:"replaces"};
 a.near.set(b,[rel]);b.near.set(a,[rel]);
 const layers=scene.children[0].children.map(m=>[m,m.geometry,m.material]);
 const positions=[],surfaces=new Set(),beams=new Set(),backgrounds=new Set();
 sky.time(12);
 for(const [i,name] of ["azure","classic","iris","graphite"].entries()){
  const theme=sky.setTheme(name);
  sky.update(items,[{a,b}],a,rel);
  for(const [m,geo,mat] of layers){
   assert.equal(get(m.name),m);
   assert.equal(m.geometry,geo);assert.equal(m.material,mat);
   assert.equal(mat.uniforms.edition.value,i);assert.equal(mat.uniforms.clock.value,12);
  }
  const surface=get("地表").geometry.attributes,beam=get("关联光束").geometry.attributes;
  backgrounds.add(theme.bg);surfaces.add(surface.tint.array.join());beams.add(beam.tone.array.slice(0,3).join());
  positions.push(surface.centerSize.array.slice());
  assert.equal(count("地表"),48);assert.equal(count("关联光束"),1);
  assert.equal(surface.style.getY(0),1);assert.ok(surface.style.getY(5)<1);
  assert.equal(beam.fade.getX(0),1);assert.equal(beam.head.getX(0),items[1].x);
  assert.equal(get("天幕").material.depthWrite,false);assert.equal(get("天幕").material.depthTest,false);
  assert.equal(get("关联光束").material.blending,i%2?T.AdditiveBlending:T.NormalBlending);
 }
 assert.equal(backgrounds.size,4);assert.equal(surfaces.size,4);assert.equal(beams.size,4);
 for(const p of positions)assert.deepEqual(p,positions[0]);
 const white=sky.setTheme("azure");
 assert.equal(sky.setTheme("missing"),white);assert.equal(sky.setTheme("__proto__"),white);
 sky.dispose();
});
