import {modelFor} from './miniatures.js'
import {header,meshV,meshF,trailV,trailF,auraV,auraF} from './materials.js'
import {landscapeV,landscapeF} from './landscape.js'

const paints=[
 {mode:0,card:'#ffffff',accent:'#2446be',tones:[0x3062ed,0x5b99ec,0x6065c9,0x279399,0x5982e1,0x4c66b4,0xefa94f],lines:[0x567cde,0x7548b9,0x06815d,0xcc5a1a]},
 {mode:1,card:'#fffef3',accent:'#145747',tones:[0x419044,0x79bf4c,0x48a367,0x517e3b,0x9cad41,0x228561,0xffac32],lines:[0x2c7982,0x8746ae,0x1a8348,0xc1462e]},
 {mode:2,card:'#fff9ec',accent:'#064848',tones:[0x5398a8,0x1e827d,0xdd7444,0x558e97,0xe17440,0xfac669,0xf47835],lines:[0x024c62,0x84485a,0x02734c,0xa33e27]},
 {mode:3,card:'#102538',accent:'#a7efff',tones:[0x4f8fff,0x3aefe9,0x9c79fa,0x5bb9ff,0x9780fd,0x52d3b9,0xffac4d],lines:[0x6cadff,0xd39cfc,0x66ffbe,0xffb54c]}
]
const themes={azure:paints[0],classic:paints[1],iris:paints[2],graphite:paints[3]}
const rgb=h=>[(h>>16&255)/255,(h>>8&255)/255,(h&255)/255]
for(const p of paints){p.tones=p.tones.map(rgb);p.lines=p.lines.map(rgb)}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
function seed(id){
 let n=8191
 for(const t of String(id))n=Math.imul(n^t.charCodeAt(0),0x01000193)
 return ((n^n>>>17)>>>0)/4294967296
}
// Construct a fixed quadratic cable for the whole lifetime of a layout.
// In the entry view, keep the apex perpendicular to the chord. Otherwise
// the depth of two close neighbours can turn a short link into a hairpin.
const sy=Math.sin(.345),cy=Math.cos(.345)
function referencePoint(p){
 const height=p.y*cy-p.z*sy,depth=800-p.y*sy-p.z*cy
 const scale=800/Math.max(80,depth)
 return {x:p.x*scale,y:height*scale,d:depth,r:scale*p.radius}
}
export function bowBetween(a,b,t,mode,field=null){
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
 const span=Math.hypot(dx,dy,dz)||1
 const phase=t*6.2831853
 if(!field){
  // Free layouts with hundreds of nodes use a bounded 3D normal.
  const u=dx/span,v=dy/span,w=dz/span
  const x=.56*Math.cos(phase),y=mode===1?-.7:.66*Math.sin(phase+.53)
  const z=(t>.5?1:-1)*(.57+.55*Math.abs(Math.cos(phase)))
  const along=x*u+y*v+z*w,size=Math.min(73,span*.142)
  return {x:(x-u*along)*size,y:(y-v*along)*size,z:(z-w*along)*size}
 }
 const p=field.get(a),q=field.get(b)
 const du=q.x-p.x,dv=q.y-p.y,chord=Math.hypot(du,dv)||1
 const u=-dv/chord,v=du/chord
 const depth=(p.d+q.d)*.5
 const cx=(p.x*p.d+q.x*q.d)/(2*depth),cy0=(p.y*p.d+q.y*q.d)/(2*depth)
 const gap=Math.max(0,chord-(p.r+q.r)*.82)
 const amplitude=Math.min(chord*.212,9+gap*.205,67)*(.75+.25*Math.abs(Math.sin(phase)))
 const forward=(t>.5?1:-1)*Math.min(span*.29,chord*.41,104)*(.67+.33*Math.abs(Math.cos(phase)))
 const side=mode===1&&Math.abs(v)>.32?-Math.sign(v):mode===2&&Math.abs(v)>.58?Math.sign(v):t>.48?1:-1
 // Prefer the theme's natural bow but avoid unrelated models in projection.
 // This bounded scoring pass runs only on small layouts, never per frame.
 let best=0,least=Infinity
 for(const k of [side,-side,side*.4,-side*.4]){
  const lift=k*amplitude
  let penalty=(k===side?0:k===-side?.14:.36)
  for(const r of field.values()){
   if(r===p||r===q)continue
   const along=((r.x-p.x)*du+(r.y-p.y)*dv)/(chord*chord)
   if(along<.01||along>.99)continue
   const distance=Math.abs((r.x-p.x)*u+(r.y-p.y)*v-lift*4*along*(1-along))
   const clearance=r.r*1.18+7
   if(distance<clearance)penalty+=4*(1-distance/clearance)
  }
  if(penalty<least){least=penalty;best=lift}
  if(!penalty)break
 }
 const w=(depth-forward)/800
 const x=u*best*w-cx*forward/800,y=v*best*w-cy0*forward/800
 return {x,y:cy*y+sy*forward,z:cy*forward-sy*y}
}
const keys=['passKind','mode','clock','screen','look','view','projection','distance0','density','movement','segments']
export function miniatureView(canvas,total){
 const gl=canvas.getContext('webgl2',{alpha:false,depth:true,stencil:false,antialias:total<=85,powerPreference:'low-power',preserveDrawingBuffer:false})
 if(!gl)throw Error('WebGL2 unavailable')
 let theme=null,width=1,height=1,clock=0,movement=1,edgeCount=0,instanceCount=0,disposed=false
 const programs=[],objects=new Map(),rows=Array.from({length:9},()=>[])
 const limit=Math.max(total,1),recordSize=12
 const instances=new Float32Array(limit*recordSize)
 let links=new Float32Array(0)
 const instanceBuffer=gl.createBuffer(),lineBuffer=gl.createBuffer()
 gl.bindBuffer(gl.ARRAY_BUFFER,instanceBuffer)
 gl.bufferData(gl.ARRAY_BUFFER,instances.byteLength,gl.DYNAMIC_DRAW)
 function program(v,f){
  const pr=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,'out vec4 fragColor;\n'+f]]){
   const sh=gl.createShader(type)
   gl.shaderSource(sh,header+source);gl.compileShader(sh)
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){
    const err=gl.getShaderInfoLog(sh);gl.deleteShader(sh);gl.deleteProgram(pr);throw Error(err)
   }
   gl.attachShader(pr,sh);gl.deleteShader(sh)
  }
  gl.linkProgram(pr)
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){
   const err=gl.getProgramInfoLog(pr);gl.deleteProgram(pr);throw Error(err)
  }
  programs.push(pr)
  return {pr,u:Object.fromEntries(keys.map(k=>[k,gl.getUniformLocation(pr,k)]))}
 }
 function attrs(at,size,type,norm,stride,offset,div=0){
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at,size,type,norm,stride,offset)
  gl.vertexAttribDivisor(at,div)
 }
 function bindInstances(first){
  gl.bindBuffer(gl.ARRAY_BUFFER,instanceBuffer)
  for(let i=0;i<3;i++)attrs(2+i,4,gl.FLOAT,false,48,first*48+i*16,1)
 }
 function acquire(k){
  if(objects.has(k))return objects.get(k)
  const {vertices,indices}=modelFor(theme.mode,k)
  const verts=gl.createBuffer(),tris=gl.createBuffer(),vao=gl.createVertexArray()
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,verts)
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
  attrs(0,4,gl.SHORT,false,12,0);attrs(1,4,gl.UNSIGNED_BYTE,true,12,8)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,tris)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  const record={vao,verts,tris,first:-1,count:0,indices:indices.length,bytes:vertices.byteLength+indices.byteLength}
  objects.set(k,record)
  return record
 }
 function release(k){
  const p=objects.get(k)
  gl.deleteVertexArray(p.vao);gl.deleteBuffer(p.verts);gl.deleteBuffer(p.tris);objects.delete(k)
 }
 const auraArray=gl.createVertexArray(),lineArray=gl.createVertexArray()
 gl.bindVertexArray(auraArray);bindInstances(0)
 gl.bindVertexArray(lineArray);gl.bindBuffer(gl.ARRAY_BUFFER,lineBuffer)
 for(let i=0;i<4;i++)attrs(i,4,gl.FLOAT,false,64,i*16,1)
 gl.bindVertexArray(null)
 let sky,body,trail,aura
 try{
  sky=program(landscapeV,landscapeF);body=program(meshV,meshF)
  trail=program(trailV,trailF);aura=program(auraV,auraF)
 }catch(e){dispose();throw e}
 function setTheme(name){
  const p=Object.hasOwn(themes,name)?themes[name]:themes.azure
  if(theme!==p){
   for(const k of objects.keys())release(k)
   theme=p
  }
  return theme
 }
 function size(w,h){
  width=w;height=h
  // Cap both DPI and the absolute number of pixels on 4K displays.
  const cap=total>350?1280000:total>90?1580000:2050000
  const ratio=Math.min(devicePixelRatio||1,1.6,Math.sqrt(cap/(w*h)))
  const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio))
  if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y;gl.viewport(0,0,x,y)}
 }
 const refMap=new Map()
 function update(items,lines,lead,edge,pixels){
  for(const list of rows)list.length=0
  refMap.clear()
  const mode=theme.mode,sparse=items.length<85
  let heroes=0
  for(const item of items){
   const ref=item.ref,s=item.seed??=seed(item.id),px=pixels(item)
   const hub=ref.type==='topic',work=ref.type==='work',focus=lead===ref
   const role=hub?2:work?1:0
   const lit=!lead||focus||lead.near.has(ref)
   const suffix=/^t\d+$/.test(ref.id)?Number(ref.id.slice(1)):NaN
   let k=hub?(ref.motif??(Number.isInteger(suffix)?suffix%4:ref.i%4)):work?4:5+ref.i%3
   const fine=focus||(hub&&heroes++<(items.length>155?3:10)&&px>13)||(sparse&&px>14)||(px>31&&items.length<351)
   if(!fine)k=8
   item.kind=k
   item.strength=lit?1:mode===3?.29:.42;item.highlight=focus?1:0
   const tint=hub?[1,0,2,5][k%4]:work?6:(ref.i+Math.floor(s*3))%6
   item.tone=theme.tones[tint]
   item.yaw=mode===1?.49+(s-.5)*.61:mode===2?.25+(s-.5)*.78:mode===0?(role===0?-.27:.35)+(s-.5)*.58:(s-.5)*.9
   item.role=role
   rows[k].push(item);refMap.set(ref,item)
  }
  let count=0
  for(let k=0;k<rows.length;k++){
   const list=rows[k]
   if(!list.length){if(objects.has(k))release(k);continue}
   const obj=acquire(k)
   if(obj.first!==count){
    gl.bindVertexArray(obj.vao);bindInstances(count);gl.bindVertexArray(null)
    obj.first=count
   }
   obj.count=list.length
   for(const d of list){
    const i=count*12
    instances[i]=d.x;instances[i+1]=d.y;instances[i+2]=d.z;instances[i+3]=d.radius
    instances[i+4]=d.seed;instances[i+5]=d.strength;instances[i+6]=d.yaw;instances[i+7]=d.role
    instances.set(d.tone,i+8);instances[i+11]=d.highlight
    count++
   }
  }
  instanceCount=count
  gl.bindBuffer(gl.ARRAY_BUFFER,instanceBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,instances,0,count*12)
  if(lines.length*16>links.length){
   links=new Float32Array(lines.length*16)
   gl.bindBuffer(gl.ARRAY_BUFFER,lineBuffer);gl.bufferData(gl.ARRAY_BUFFER,links.byteLength,gl.DYNAMIC_DRAW)
  }
  edgeCount=0
  const framed=items.length<=52&&items.length>0&&items.every(n=>n.ref.anchor)
  let field
  for(const line of lines){
   let a=refMap.get(line.a),b=refMap.get(line.b)
   if(!a||!b)continue
   const edges=line.a.near.get(line.b),rel=edges.find(e=>e===edge)||edges.find(e=>e.role.target)||edges[0]
   if(edge&&!edges.includes(edge))continue
   if(rel.role.target===line.a.id)[a,b]=[b,a]
   const selected=lead===line.a||lead===line.b
   const i=edgeCount*16
   links[i]=a.x;links[i+1]=a.y;links[i+2]=a.z;links[i+3]=selected?1:0
   links[i+4]=b.x;links[i+5]=b.y;links[i+6]=b.z;links[i+7]=line.seed??=seed(a.id<b.id?a.id+'/'+b.id:b.id+'/'+a.id)
   // Keep the curve stable when the direction, selected node or camera changes.
   const first=a.id<b.id?a:b,last=a===first?b:a
   const old=line.history
   if(!old||old.mode!==mode||old.ax!==first.x||old.ay!==first.y||old.az!==first.z||
      old.bx!==last.x||old.by!==last.y||old.bz!==last.z){
    if(framed&&!field)field=new Map(items.map(p=>[p,referencePoint(p)]))
    line.bow=bowBetween(first,last,line.seed,mode,field)
    line.history={mode,ax:first.x,ay:first.y,az:first.z,bx:last.x,by:last.y,bz:last.z}
   }
   const arc=line.bow
   links[i+12]=arc.x;links[i+13]=arc.y;links[i+14]=arc.z;links[i+15]=rel.role.target?1:0
   links.set(theme.lines[rel.relation==='solves'?2:rel.relation==='replaces'?3:rel.role.ai?1:0],i+8)
   links[i+11]=selected?1:lead?.15:items.length>150?.34:lines.length>35?.78:.94
   edgeCount++
  }
  if(edgeCount){
   gl.bindBuffer(gl.ARRAY_BUFFER,lineBuffer)
   gl.bufferSubData(gl.ARRAY_BUFFER,0,links,0,edgeCount*16)
  }
 }
 const projection=new Float32Array(16),viewMatrix=new Float32Array(16)
 function draw(camera,depth){
  if(disposed||!theme||!instanceCount)return
  projection.set(camera.projectionMatrix.elements);viewMatrix.set(camera.matrixWorldInverse.elements)
  const detail=edgeCount<110&&instanceCount<160
  const segments=detail?36:edgeCount>240?9:14
  function use({pr,u}){
   gl.useProgram(pr)
   gl.uniform1i(u.mode,theme.mode)
   gl.uniform1f(u.clock,clock)
   gl.uniform2f(u.screen,width,height)
   gl.uniform2f(u.look,viewMatrix[2],viewMatrix[6])
   gl.uniformMatrix4fv(u.view,false,viewMatrix)
   gl.uniformMatrix4fv(u.projection,false,projection)
   gl.uniform1f(u.distance0,depth||800);gl.uniform1f(u.movement,movement)
   gl.uniform1f(u.segments,segments)
   gl.uniform1f(u.density,clamp((edgeCount-18)/55,0,1))
  }
  gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(true)
  gl.clear(gl.DEPTH_BUFFER_BIT)
  gl.bindVertexArray(null)
  use(sky);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,theme.mode===3?gl.ONE:gl.ONE_MINUS_SRC_ALPHA)
  if(total<=100){
   use(aura);gl.bindVertexArray(auraArray)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,instanceCount)
  }
  gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST)
  use(body)
  for(const o of objects.values()){
   gl.bindVertexArray(o.vao)
   gl.drawElementsInstanced(gl.TRIANGLES,o.indices,gl.UNSIGNED_SHORT,0,o.count)
  }
  if(edgeCount){
   gl.enable(gl.BLEND)
   gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
   use(trail);gl.bindVertexArray(lineArray)
   const pass=(which,n)=>{gl.uniform1i(trail.u.passKind,which);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,n,edgeCount)}
   if(detail){
    gl.depthMask(true)
    // Resolve depth for the full tube before blending. A transparent back
    // face or a cable drawn earlier cannot shine through a nearer one.
    gl.colorMask(false,false,false,false)
    pass(0,2*7*segments)
    gl.colorMask(true,true,true,true)
    gl.depthFunc(gl.LEQUAL)
    pass(0,2*7*segments)
    gl.depthFunc(gl.LESS)
    pass(2,2*9*5)
    if(theme.mode===3)gl.blendFunc(gl.SRC_ALPHA,gl.ONE)
    gl.depthMask(false)
    pass(1,2*(segments+1))
   }else{
    gl.depthMask(false)
    pass(3,2*(segments+1))
   }
  }
  gl.bindVertexArray(null)
 }
 function dispose(){
  if(disposed)return
  disposed=true
  gl.bindVertexArray(null);gl.useProgram(null)
  for(const k of objects.keys())release(k)
  for(const pr of programs)gl.deleteProgram(pr)
  gl.deleteVertexArray(lineArray);gl.deleteVertexArray(auraArray)
  gl.deleteBuffer(instanceBuffer);gl.deleteBuffer(lineBuffer)
  refMap.clear();for(const list of rows)list.length=0
  if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext()
 }
 return {setTheme,update,size,draw,dispose,time:t=>clock=t,motion:on=>movement=on?1:0}
}
