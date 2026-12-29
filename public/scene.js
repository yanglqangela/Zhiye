import {PerspectiveCamera,Vector3} from './vendor/three.core.js'
import {miniatureView} from './miniature-view.js'
// Keep the review's graph API and projection modes. The interactive scene owns
// one low-power WebGL context and a small, recycled set of DOM labels.
;(() => {
  const clamp=(x,l,r)=>Math.max(l,Math.min(r,x))
  const xyz=v=>({x:v.x,y:v.y,z:v.z})
  const tau=Math.PI*2
  // Use degree-ranked topics as spatial anchors. Position bridges between memberships,
  // then settle nearby objects with a bounded 3-axis spring/repulsion pass.
  function arrange(full){
    const ranked=[...full].sort((a,b)=>b.near.size-a.near.size||a.i-b.i)
    const cores=ranked.filter(n=>n.type==='topic'&&n.near.size>=3).slice(0,full.length>150?30:9)
    if(!cores.length&&ranked.length)cores.push(...ranked.slice(0,1))
    const anchors=new Map(),coords=new Map(),serial=new Map()
    const scale=clamp(Math.sqrt(full.length/60),1,3)
    const narrowClusters=i=>cores.length<=9?1:.7+.37*Math.sin(i*1.68+1.3)
    cores.forEach((hub,i)=>{
      // Fibonacci points on a volume, staggered between near and far hemispheres.
      const angle=i*2.399963+2.35
      const extent=i?1:.42
      const width=(i?218:160)*scale*(narrowClusters(i))
      const z=scale*(i?Math.cos(angle*1.62+1.4)*159:88)
      const x=width*Math.cos(angle)*extent, y=130*scale*Math.sin(angle)*extent
      anchors.set(hub,{x:.862*x-.158*y+.482*z,y:.956*y+.292*z,z:-.505*x-.252*y+.812*z})
    })
    let lone=0
    for(const v of ranked){
      let anchor=anchors.get(v)
      if(!anchor){
        const available=[...v.near.keys()].filter(x=>anchors.has(x))
        if(!available.length){
          const via=[...v.near.keys()].find(x=>coords.has(x))
          if(via)available.push(via)
        }
        const pivot=available.length?available.reduce((a,b)=>a.near.size<b.near.size?a:b):null
        const count=pivot?(serial.get(pivot)||0):lone++
        serial.set(pivot,count+1)
        const a=count*2.39996+(pivot?.i||0)*.72
        const d=(pivot?63+10*Math.sqrt(count):120+21*Math.sqrt(count))*Math.sqrt(scale)
        const off={x:Math.cos(a)*d,y:Math.sin(a)*d,z:Math.sin(2.08*count+v.i)*d*1.45}
        anchor={...off}
        if(available.length){
          for(const k of ['x','y','z']){
            // A very broad shared tag should not collapse all smaller clusters.
            const weight=t=>full.length>150?1/Math.pow(1+t.near.size,.8):1
            const values=available.map(t=>(anchors.get(t)||coords.get(t))[k]*weight(t))
            anchor[k]=values.reduce((a,b)=>a+b,0)/available.reduce((sum,t)=>sum+weight(t),0)+off[k]*(values.length>1?.68:1)
          }
        }
      }
      coords.set(v,{...anchor,anchor,core:anchors.has(v),v})
    }
    const pts=[...coords.values()]
    for(let step=0;step<(pts.length>1200?6:pts.length>500?12:28);step++){
      const grid=new Map()
      for(const p of pts){
        let x=Math.floor(p.x/65),y=Math.floor(p.y/65),z=Math.floor(p.z/65)
        const id=(x,y,z)=>x*1048576+y*1024+z
        for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
          const others=grid.get(id(i,j,k));if(!others)continue
          for(const q of others){
            const dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z,d=Math.hypot(dx,dy,dz)||.1
            const force=.19*Math.max(0,(p.core||q.core?62:49)-d)/d
            p.x+=dx*force;p.y+=dy*force;p.z+=dz*force
            q.x-=dx*force;q.y-=dy*force;q.z-=dz*force
          }
        }
        const key=id(x,y,z);if(!grid.has(key))grid.set(key,[]);grid.get(key).push(p)
      }
      for(const p of pts){
        for(const neighbor of p.v.near.keys()){
          const q=coords.get(neighbor),f=(p.core?.018:pts.length>150?.015:.046)/Math.max(1,p.v.near.size)
          p.x+=(q.x-p.x)*f;p.y+=(q.y-p.y)*f;p.z+=(q.z-p.z)*f
        }
        for(const k of ['x','y','z'])p[k]+=(p.anchor[k]-p[k])*(p.core?.5:.13)
      }
    }
    return new Map(pts.map(p=>[p.v.id,{...xyz(p),core:p.core}]))
  }
  function mount(host,full,callbacks){
    const composed=full.length>0&&full.every(n=>n.anchor)
    const camera=new PerspectiveCamera(47,1,.5,40000)
    const target=new Vector3()
    const events=new AbortController(),signal=events.signal
    const wrapper=document.createElement('div'),labels=document.createElement('div'),tip=document.createElement('div')
    const canvas=document.createElement('canvas'),callouts=document.createElement('div')
    wrapper.className='fg-space';labels.className='fg-labels';tip.className='fg-tip';tip.hidden=true
    callouts.className='fg-callouts'
    canvas.tabIndex=0;canvas.setAttribute('aria-label','三维关系图，拖动旋转，滚轮缩放，Home 回到全景')
    wrapper.append(canvas);host.replaceChildren(wrapper,callouts,labels,tip)
    const root=host.closest('.wf-graph')
    let sky,position,view,items=[],lines=[],frame,active,selection,degree,keys='',sampled=false
    let camState,manual=false,scaleDepth=0,ready=false,disposed=false,paused=false
    let theme={},projected=[],raf=0,af=0,spin=0,stamp=0,rest=0,nextTick=0,elapsed=0,detailTimer=0
    let lastTick=0,hover=null,tipTimer=0,overlayNext=true,baseEye=null,parallax=0
    const visible=()=>ready&&!disposed&&!document.hidden&&!host.hidden&&!!host.clientWidth&&!!host.clientHeight
    const offsets=[0,0],plevel=[0,0]
    const watch=new MutationObserver(()=>{if(visible()){setHover(null);refreshTheme();size(true);paint()}})
    const resize=new ResizeObserver(()=>{if(visible()){size();sky.draw(camera,scaleDepth);annotate()}})
    function refreshTheme(){
      const profile=sky.setTheme(document.documentElement.dataset.theme)
      if(theme!==profile){theme=profile;host.dataset.scene=theme.mode;overlayNext=true}
    }
    function stopSpin(){if(spin){cancelAnimationFrame(spin);spin=0;callbacks.rotation(false)}}
    function pause(){
      clearTimeout(nextTick);nextTick=0
      cancelAnimationFrame(raf);raf=0
      cancelAnimationFrame(parallax);parallax=0
    }
    function frameDraw(now){
      raf=0
      if(!visible()||!items.length)return
      const age=now-rest
      if(!paused&&lastTick>0)elapsed+=Math.max(0,Math.min(now-lastTick,115))*.001
      lastTick=now;sky.time(elapsed)
      sky.draw(camera,scaleDepth)
      if(overlayNext){
        overlayNext=false;annotate();callbacks.camera(getCamera())
      }
      if(!paused&&!spin&&!af&&!parallax){
        const delay=age>20000?(items.length>240?200:100):items.length>240?84:items.length>85?57:32
        clearTimeout(nextTick)
        nextTick=setTimeout(()=>{nextTick=0;requestFrame()},delay)
      }
    }
    function requestFrame(){if(!raf&&visible())raf=requestAnimationFrame(frameDraw)}
    function wake(){
      if(!visible())return
      rest=performance.now()
      clearTimeout(nextTick);nextTick=0;requestFrame()
    }
    function setMotion(flag){
      paused=flag
      if(paused){stopSpin();cancelAnimationFrame(parallax);parallax=0}
      if(ready){sky.motion(!paused);lastTick=0;wake()}
    }
    function getCamera(){
      return camState?{distance:scaleDepth,manual,eye:xyz(camera.position),target:xyz(target),mode:camState.mode||'free'}:null
    }
    const eyeCheck=new Vector3()
    function changed(){
      if(!visible())return
      camera.lookAt(target);camera.updateMatrixWorld()
      overlayNext=true
      clearTimeout(detailTimer)
      detailTimer=setTimeout(()=>{if(visible()){redraw();wake()}},142)
      wake()
    }
    function apply(eye,aimPoint){
      camera.position.copy(eye);target.copy(aimPoint)
      for(const p of items){
        const delta=eyeCheck.copy(camera.position).sub(p),rad=p.radius*1.54+3
        if(delta.lengthSq()>=rad*rad)continue
        if(delta.lengthSq()<.01)delta.set(0,0,1)
        camera.position.copy(delta.setLength(rad).add(p))
      }
      changed()
    }
    function move(to,animate=false){
      if(!to||!ready)return
      manual=!to.distance||!!to.manual
      cancelAnimationFrame(af);af=0;cancelAnimationFrame(parallax);parallax=0;stopSpin()
      baseEye=null;offsets.fill(0);plevel.fill(0)
      setHover(null)
      const from=getCamera()
      if(to.distance)radii(to.distance)
      camState=to
      if(!animate||paused||!from){apply(to.eye,to.target);redraw();return}
      let begin=performance.now()
      const step=now=>{
        if(!visible()){af=0;return}
        const t=clamp((now-begin)/560,0,1),f=t*t*(3-2*t)
        const lerp=(a,b)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f})
        apply(lerp(from.eye,to.eye),lerp(from.target,to.target))
        if(t<1)af=requestAnimationFrame(step);else{af=0;redraw();wake()}
      }
      af=requestAnimationFrame(step)
    }
    function clearArea(){
      const b=host.getBoundingClientRect(),w=host.clientWidth,h=host.clientHeight
      let top=0,right=w,bottom=h
      for(const el of root.querySelectorAll('.fg-tools,.fg-summary,.fg-camera,.fg-detail')){
        const r=el.getBoundingClientRect()
        if(!r.width||!r.height||r.bottom<=b.top||r.top>=b.bottom||r.left>=b.right||r.right<=b.left)continue
        if(el.matches('.fg-detail')&&r.width<w*.7)right=Math.min(right,r.left-b.left)
        else if(el.matches('.fg-tools,.fg-summary'))top=Math.max(top,r.bottom-b.top)
        else bottom=Math.min(bottom,r.top-b.top)
      }
      if(bottom-top<95){top=34;bottom=h-35}
      return {w,h,top,right,bottom}
    }
    function radii(distance){
      scaleDepth=distance
      const {w,h}=frame
      const phone=w<560,f=h/(2*Math.tan(camera.fov*Math.PI/360))
      const base=clamp(Math.min(w/1130,h/678),.59,1.4)
      const density=items.length>390?.26:items.length>150?.39:items.length>74?.53:items.length>39?.7:1
      for(const p of items){
        const role=p.ref.type
        const nominal=role==='topic'?83:role==='work'?53:37+(p.ref.i%3)*3
        const diameter=p.ref===active?(phone?78:119):items.length===1?100:density*nominal*base
        p.radius=diameter*distance/(2*f)
      }
    }
    // A wide and a compact composition share the same objects and world depths.
    function compose(){
      if(!composed)return
      const {w,h,top,bottom}=frame,height=bottom-top
      const narrow=w<height*1.08
      const f=h/(2*Math.tan(camera.fov*Math.PI/360)),tilt=.345
      const sy=Math.sin(tilt),cy=Math.cos(tilt)
      const a=Math.max(48,w*.5-clamp(w*.082,48,118)),b=Math.max(42,height*.5-clamp(h*.102,44,106))
      for(const n of full){
        const [u,v,z]=n.anchor
        const depth=(1-z)*800
        const x=(narrow?v:u)*a*depth/f
        const y=(narrow?-u:v)*b*depth/f
        const p={x,y:y*cy+800*z*sy,z:800*z*cy-y*sy,core:n.type==='topic'}
        position.set(n.id,p)
      }
      for(const d of items)Object.assign(d,position.get(d.id))
    }
    function aim(mode='free',node=null,zoom=1,orbit=null){
      const vec=(x,y,z)=>camera.position.clone().set(x,y,z)
      const galleryView=composed&&items.length>=6&&!node&&mode==='free'&&!view.isolatedEdge&&!orbit
      if(galleryView)return {eye:{x:0,y:800*Math.sin(.345),z:800*Math.cos(.345)},target:{x:0,y:0,z:0},distance:800,mode}
      const dir=orbit||(mode==='side'?vec(1,.075,.05):mode==='top'?vec(.04,1,.06):host.clientWidth<560?vec(-.32,.37,.95):vec(.64,.72,.80))
      dir.normalize()
      const {w,h,top,right,bottom}=frame,edge=view.isolatedEdge
      if(items.length===1){
        const t=items[0]
        return {eye:xyz(dir.multiplyScalar(520).add(t)),target:xyz(t),mode,distance:520}
      }
      const pair=edge?items.filter(p=>p.ref===edge.a||p.ref===edge.b):[]
      const group=pair.length===2?pair:node?[node,...items.filter(d=>node.ref.near.has(d.ref)).sort((a,b)=>vec(a.x,a.y,a.z).distanceTo(node)-vec(b.x,b.y,b.z).distanceTo(node)).slice(0,5)]:items
      const center=group.reduce((v,n)=>v.add(n),vec(0,0,0)).divideScalar(group.length)
      if(node&&!edge)center.lerp(node,.62)
      const f=h/(2*Math.tan(camera.fov*Math.PI/360))
      const narrow=w<560
      const spanX=Math.max(24,right/2-(narrow?46:78)),spanY=Math.max(24,(bottom-top)/2-(narrow?29:50))
      // Turn an end-on pair into a readable chord without changing either endpoint.
      if(pair.length===2&&mode==='free'){
        const axis=vec(0,0,0).subVectors(pair[1],pair[0]).normalize()
        if(Math.abs(dir.dot(axis))>.32){
          const along=dir.dot(axis)
          dir.addScaledVector(axis,-along)
          if(dir.lengthSq()<.01)dir.crossVectors(axis,Math.abs(axis.y)>.9?vec(1,0,0):vec(0,1,0))
          dir.normalize().addScaledVector(axis,along*.16).normalize()
        }
      }
      // Choose a less occluded view on entry or focus. Never move the data
      // or override an orbit, an explicit projection or a restored camera.
      if(mode==='free'&&!edge&&(!orbit||node)&&group.length>1){
        const sample=group.slice(0,100),up=vec(0,1,0),initial=dir.clone()
        let best=Infinity
        const viewpoints=node?9:36
        for(let k=0;k<viewpoints;k++){
          const v=initial.clone()
          if(k){
            const y=node?initial.y:Math.sin(k*1.72)*.82
            const a=Math.atan2(initial.x,initial.z)+(node?(k%2?1:-1)*k*.23:k*2.399963)
            const r=Math.sqrt(Math.max(0,1-y*y));v.set(Math.sin(a)*r,y,Math.cos(a)*r)
          }
          const u=up.clone().cross(v).normalize(),t=v.clone().cross(u)
          const points=sample.map(p=>{
            const rel=vec(p.x,p.y,p.z).sub(center)
            return {x:u.dot(rel),y:t.dot(rel),z:v.dot(rel),r:p===node?60:p.core?49:p.ref.type==='work'?33:23}
          })
          const dist=Math.max(110,...points.map(p=>Math.max(p.z+Math.max(Math.abs(p.x)*f/spanX,Math.abs(p.y)*f/spanY),
            Math.hypot(p.x,p.y,p.z)*Math.max(1.95,.80*Math.hypot(1,f/Math.min(spanX,spanY))))))
          for(const p of points){
            const ratio=f/(dist-p.z)
            p.x*=ratio;p.y*=ratio;p.r*=dist/(dist-p.z)
          }
          let loss=node?k*.015:0
          let width=0,height=0
          for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
            const a=points[i],b=points[j],dx=a.x-b.x,dy=a.y-b.y
            const overlap=a.r+b.r-Math.hypot(dx,dy)
            if(overlap>0)loss+=(overlap/(a.r+b.r)+.25)*(node&&j===0&&a.z>b.z?12:1)
            width=Math.max(width,Math.abs(dx));height=Math.max(height,Math.abs(dy))
          }
          if(!node)loss-=2.6*width*height/(4*spanX*spanY)
          if(loss<best){best=loss;dir.copy(v)}
        }
      }
      const horizontal=vec(0,1,0).cross(dir).normalize(),vertical=dir.clone().cross(horizontal)
      let d=110
      for(const p of group){
        const v=vec(p.x,p.y,p.z).sub(center)
        d=Math.max(d,v.dot(dir)+Math.max(Math.abs(v.dot(horizontal))*f/spanX,Math.abs(v.dot(vertical))*f/spanY),
          v.length()*(pair.length===2?2.45:Math.max(1.95,.80*Math.hypot(1,f/Math.min(spanX,spanY)))))
      }
      d=clamp(d/zoom,110,8500)
      return {eye:xyz(dir.multiplyScalar(d).add(center)),target:xyz(center),mode,distance:d}
    }
    function focus(){
      move(aim('free',items.find(d=>d.ref===active),1,camera.position.clone().sub(target)),true)
    }
    function zoom(factor){
      if(!ready)return
      const v=camera.position.clone().sub(target)
      v.setLength(clamp(v.length()*factor,55,7000))
      move({target:xyz(target),eye:xyz(v.add(target)),mode:camState?.mode||'free'},true)
    }
    function size(keep=false){
      if(!visible())return
      const prev=frame
      frame=clearArea()
      const {w,h,right,top,bottom}=frame
      sky.size(w,h)
      camera.setViewOffset(w,h,(w-right)/2,(h-top-bottom)/2,w,h)
      camera.updateProjectionMatrix()
      const resized=!prev||prev.w!==w||prev.h!==h
      if(resized&&composed&&(!prev||(!manual&&!active)))compose()
      if(!keep&&prev&&camState&&!manual&&items.length&&(resized||Math.abs(prev.right-right)>1||Math.abs(prev.bottom-bottom)>1)){
        const direction=camState.mode==='free'&&!active?null:camera.position.clone().sub(target)
        move(aim(camState.mode,items.find(x=>x.ref===active),1,direction))
      }else{if(scaleDepth)radii(scaleDepth);changed()}
      redraw()
    }
    const depthVector=new Vector3()
    function redraw(){
      if(!visible()||!items.length||!theme.tones)return
      const direction=camera.getWorldDirection(new Vector3())
      const f=host.clientHeight/Math.tan(camera.fov*Math.PI/360)
      sky.update(items,lines,hover||active,view.isolatedEdge,d=>{
        const z=direction.dot(depthVector.copy(d).sub(camera.position))
        return z>0?f*d.radius/z:0
      })
    }
    function paint(){
      if(!visible())return
      refreshTheme();redraw();overlayNext=true;wake()
    }
    function setHover(n){
      if(n===hover)return
      clearTimeout(tipTimer)
      hover=n;tip.hidden=true;host.dataset.hover=n?.id||''
      if(n){
        tipTimer=setTimeout(()=>{
          if(hover!==n||!visible()||frame.w<580||root.classList.contains('fg-filtering'))return
          const strong=document.createElement('strong'),small=document.createElement('small'),p=document.createElement('p')
          strong.textContent=n.title
          small.textContent=({work:'作品',note:'记录',topic:'主题'})[n.type]+' · '+(degree.get(n)||0)+' 个关联'
          p.textContent=(n.type==='topic'?[...n.near.keys()].filter(m=>degree.has(m)).slice(0,2).map(m=>m.title).join('  ·  '):n.summary||'').slice(0,70)
          tip.replaceChildren(small,strong,p);tip.hidden=false
          // Choose a quiet space near the pointer, without covering the subject or a tool.
          const pt=projected.find(p=>p.d.ref===n)
          if(!pt){tip.hidden=true;return}
          const {w,h,top,bottom,right}=frame
          const tw=tip.offsetWidth,th=tip.offsetHeight
          let best=null,score=Infinity
          for(const u of [pt.x+pt.r+26,pt.x-pt.r-tw-26,right-tw-27,24])for(const v of [pt.y-.45*th,pt.y+49,pt.y-th-52,top+4,bottom-th-12]){
            const x=clamp(u,12,Math.max(12,right-tw-12)),y=clamp(v,top+4,Math.max(top+4,bottom-th-6))
            let cost=.25*Math.hypot(x+tw/2-pt.x,y+th/2-pt.y)
            for(const obj of projected)if(obj.x+obj.r>x&&obj.x-obj.r<x+tw&&obj.y+obj.r>y&&obj.y-obj.r<y+th)
              cost+=obj===pt?90000:obj.d.core?1260:145
            if(cost<score){best={x,y};score=cost}
          }
          if(best&&score<4000){tip.style.left=best.x+'px';tip.style.top=best.y+'px'}
          else tip.hidden=true
        },380)
      }
      if(sampled)updateLinks(hover||active)
      paint()
    }
    const measure={font:'',ctx:null}
    // Project the same 3D arcs as the renderer when the camera changes. A
    // reused buffer bounds the work even for very large personal libraries.
    let wireBounds=new Float32Array(0)
    function textWidth(text){
      if(!measure.ctx){
        measure.ctx=document.createElement('canvas').getContext('2d')
        measure.font='600 13px '+getComputedStyle(host).fontFamily
        measure.ctx.font=measure.font
      }
      return Math.ceil(measure.ctx.measureText(text).width)
    }
    function annotate(){
      const {w,h}=frame
      const dir=camera.getWorldDirection(new Vector3()),f=h/(2*Math.tan(camera.fov*Math.PI/360))
      const tmp=new Vector3()
      projected=[]
      for(const d of items){
        const depth=dir.dot(tmp.copy(d).sub(camera.position))
        if(depth<=.5)continue
        const ndc=tmp.copy(d).project(camera)
        const x=(ndc.x+1)*w/2,y=(1-ndc.y)*h/2
        if(x<0||x>w||y<0||y>h)continue
        projected.push({d,x,y,depth,r:f*d.radius/depth})
      }
      const front=projected.slice().sort((a,b)=>a.depth-b.depth)
      const cells=new Map()
      for(const p of front){
        const cell=Math.floor(p.x/48)+':'+Math.floor(p.y/48)
        p.covered=!!cells.get(cell)?.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<q.r*.94)
        for(let x=Math.floor(Math.max(0,p.x-p.r)/48);x<=Math.floor(Math.min(w,p.x+p.r)/48);x++)
          for(let y=Math.floor(Math.max(0,p.y-p.r)/48);y<=Math.floor(Math.min(h,p.y+p.r)/48);y++){
            const k=x+':'+y
            if(!cells.has(k))cells.set(k,[])
            cells.get(k).push(p)
          }
      }
      const lead=hover||active,chosen=view.isolatedEdge,byNode=new Map(front.map(p=>[p.d.ref,p]))
      const rect=host.getBoundingClientRect(),boxes=[],used=new Set(),tips=[]
      for(const el of root.querySelectorAll('.fg-tools,.fg-switch,.fg-camera,.fg-zoom,.fg-detail,.fg-summary,.fg-suggestions,.fg-filter,.mapPrivacy')){
        const b=el.getBoundingClientRect()
        if(b.width&&b.height)boxes.push([b.left-rect.left,b.top-rect.top,b.right-rect.left,b.bottom-rect.top])
      }
      const obstacles=boxes.slice()
      const hiddenByUI=p=>obstacles.some(([l,t,r,b])=>p.x>l&&p.x<r&&p.y>t&&p.y<b)
      const free=(x,y,a,b)=>x-a>4&&x+a<w-4&&y-b>5&&y+b<h-4&&
        !boxes.some(([l,t,r,u])=>x+a+4>l&&x-a-4<r&&y+b+4>t&&y-b-4<u)&&
        !front.some(p=>!p.covered&&Math.hypot(Math.max(0,Math.abs(x-p.x)-a),Math.max(0,Math.abs(y-p.y)-b))<p.r*(p.d.core?(y<p.y?1.43:1.04):.96)+3)
      const slot=(x,y,width)=>{
        if(!free(x,y,width/2,12))return
        boxes.push([x-width/2,y-12,x+width/2,y+12]);return {x,y}
      }
      const steps=lines.length<100?12:6
      if(wireBounds.length<lines.length*steps*4)wireBounds=new Float32Array(lines.length*steps*4)
      let end=0
      for(const line of lines){
        if(lead&&line.a!==lead&&line.b!==lead)continue
        if(chosen&&!line.a.near.get(line.b).includes(chosen))continue
        const a=byNode.get(line.a),b=byNode.get(line.b),o=line.bow
        if(!a||!b||!o)continue
        let x=a.x,y=a.y
        for(let i=1;i<=steps;i++){
          const t=i/steps,j=4*t*(1-t)
          tmp.lerpVectors(a.d,b.d,t).addScaledVector(o,j).project(camera)
          const u=(tmp.x+1)*w/2,v=(1-tmp.y)*h/2
          wireBounds[end++]=Math.min(x,u);wireBounds[end++]=Math.max(x,u)
          wireBounds[end++]=Math.min(y,v);wireBounds[end++]=Math.max(y,v)
          x=u;y=v
        }
      }
      const overWire=(x,y,r)=>{
        for(let i=0;i<end;i+=4)
          if(wireBounds[i+2]<y+11&&wireBounds[i+3]>y-11&&wireBounds[i]<x+r&&wireBounds[i+1]>x-r)return true
        return false
      }
      const dense=items.length>=45,small=w<535
      // Only one relation caption and a bounded number of directed arrows at a time.
      callouts.replaceChildren()
      let captioned=false
      if(lead){
        for(const l of lines){
          if(l.a!==lead&&l.b!==lead)continue
          const a=byNode.get(l.a),b=byNode.get(l.b),relations=l.a.near.get(l.b)
          const rel=chosen?relations.find(e=>e===chosen):relations.find(e=>e.role.target)||relations[0]
          if(!rel||!a||!b||a.covered||b.covered)continue
          const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)
          const gap=len-b.r-a.r
          if(gap<42)continue
          const {target,name}=rel.role
          // The same quadratic curve feeds the GPU and the projected arrowheads.
          const onCurve=t=>{
            const p=a.d,bp=b.d,j=4*t*(1-t),o=l.bow
            if(!o)return {x:a.x+t*dx,y:a.y+t*dy}
            const v=tmp.set(p.x+(bp.x-p.x)*t+o.x*j,p.y+(bp.y-p.y)*t+o.y*j,p.z+(bp.z-p.z)*t+o.z*j).project(camera)
            return {x:(v.x+1)*w/2,y:(1-v.y)*h/2}
          }
          if(target&&tips.length<9){
            const end=target===l.b.id?b:a,sign=end===b?1:-1
            let lo=0,hi=.76
            for(let j=0;j<7;j++){
              const k=(lo+hi)*.5,s=onCurve(end===b?1-k:k)
              if(Math.hypot(s.x-end.x,s.y-end.y)>end.r+8)hi=k;else lo=k
            }
            const t=end===b?1-hi:hi,{x,y}=onCurve(t),back=onCurve(t-sign*.025)
            const arrow=document.createElement('i')
            arrow.style.transform='translate('+x+'px,'+y+'px) rotate('+Math.atan2(y-back.y,x-back.x)+'rad)'
            callouts.append(arrow);tips.push([target,x,y]);boxes.push([x-7,y-7,x+7,y+7])
          }
          if(captioned||!chosen&&!target&&!active||gap<74)continue
          const width=textWidth(name)+18
          const {x,y}=onCurve((a.r+gap*.5)/len)
          const spot=slot(x,y,width)||slot(x,y-23,width)||slot(x,y+23,width)
          if(spot){
            const tag=document.createElement('span');tag.textContent=name
            tag.style.transform='translate('+Math.round(spot.x)+'px,'+Math.round(spot.y)+'px) translate(-50%,-50%)'
            callouts.append(tag);captioned=true
          }
        }
      }
      host.dataset.arrowTips=JSON.stringify(tips)
      function shortName(n){
        const title=n.title?.trim()||'未命名'
        if(title.length<=15)return title
        const parts=title.split(/[，。；：、！？,.!?;\s]+/u).filter(Boolean)
        const object=[...n.near.values()].flat().find(e=>e.kind==='inferred'&&e.object&&title.includes(e.object))?.object
        const tail=parts.at(-1)
        if(object&&tail&&!tail.includes(object)&&tail.length<=13)return object+' · '+tail
        if(parts.length>1&&parts[0].length+tail.length<=18)return parts[0]+' · '+tail
        const words=[...new Intl.Segmenter('zh',{granularity:'word'}).segment(title)].map(v=>v.segment)
        return words.length>5?words.slice(0,2).join('')+'…'+words.slice(-3).join(''):title
      }
      const endpoint=n=>chosen&&(chosen.a===n||chosen.b===n)
      const priority=p=>p.d.ref===lead?5:endpoint(p.d.ref)?4:p.d.ref===hover?3:lead?.near.has(p.d.ref)?2:p.d.core?1:0
      const sorted=front.filter(p=>!p.covered&&!hiddenByUI(p)).sort((a,b)=>priority(b)-priority(a)||a.d.ref.i-b.d.ref.i)

      for(const {x,y,r,d} of sorted){
        const near=lead?.near.has(d.ref)
        if(lead&&d.ref!==lead&&d.ref!==hover){
          if(chosen&&!endpoint(d.ref))continue
          if(small&&(!near||used.size>=3))continue
          if(dense&&!near&&(!d.core||used.size>=6))continue
        }
        if(used.size>=clamp(Math.floor(w*h/(composed?38800:49000)),6,24))break
        const ref=d.ref,short=d.shortName??=shortName(ref),width=textWidth(short)+18
        let spot,backup
        for(const [cx,cy] of [[x,y+r*(d.core?1.06:1)+18],[x,y-r*(d.core?1.44:1.03)-19],[x+width/2+r+8,y],[x-width/2-r-8,y],[x,y+r+42],[x,y-r-45]]){
          const u=clamp(cx,width/2+6,w-width/2-6)
          if(overWire(u,cy,width/2-6)){
            if(!backup&&free(u,cy,width/2,12))backup=[u,cy]
            continue
          }
          spot=slot(u,cy,width)
          if(spot)break
        }
        if(!spot&&backup)spot=slot(backup[0],backup[1],width)
        if(!spot&&(ref===lead||lead?.near.has(ref))){
          for(let dy=0;dy<(ref===lead?100:55)&&!spot;dy+=25)for(const sign of [-1,1]){
            spot=slot(x+sign*(width/2+r+12),y+dy,width)||slot(x+sign*(width/2+r+12),y-dy,width)
            if(spot)break
          }
        }
        if(!spot&&endpoint(ref)){
          // Search outward from the projected endpoint, leaving the caption intact.
          for(let step=1;step<=4&&!spot;step++)for(const dx of [0,-1,1])for(const dy of [-1,1]){
            const cx=clamp(x+dx*step*26,width/2+6,w-width/2-6)
            spot??=slot(cx,clamp(y+dy*step*24,frame.top+16,frame.bottom-16),width)
          }
        }
        if(!spot)continue
        let b=labels.querySelector('[data-node="'+ref.i+'"]')
        if(!b){b=document.createElement('button');b.dataset.node=ref.i;b.textContent=short;b.setAttribute('aria-label',ref.title);labels.append(b)}
        b.className=ref===lead?'current':ref.type
        b.style.opacity=lead&&!near&&ref!==lead&&ref!==hover?'.6':'1'
        b.style.transform='translate('+Math.round(spot.x)+'px,'+Math.round(spot.y)+'px) translate(-50%,-50%)'
        used.add(b)
      }
      for(const el of [...labels.children])if(!used.has(el)&&el!==document.activeElement)el.remove()
      host.dataset.points=projected.length
    }
    function hit(e){
      const b=e.target.closest('[data-node]');if(b)return full[+b.dataset.node]
      const rect=host.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
      // Use the visible label's hit area for touch too.
      if(e.pointerType==='touch')for(const label of labels.children){
        const box=label.getBoundingClientRect()
        if(e.clientX>=box.left&&e.clientX<=box.right&&e.clientY>=box.top&&e.clientY<=box.bottom)
          return full[+label.dataset.node]
      }
      let best,score=Infinity
      for(const p of projected){
        if(p.covered)continue
        const d=Math.hypot(p.x-x,p.y-y),r=p.r
        if(d>Math.max(e.pointerType==='touch'?17:12,r+3))continue
        const v=d<=r?p.depth/100000:1+d-r
        if(v<score){score=v;best=p.d.ref}
      }
      return best||null
    }
    function orbitBy(dx,dy){
      const r=camera.position.clone().sub(target)
      const radius=r.length(),pitch=clamp(Math.asin(clamp(r.y/radius,-1,1))+dy,-1.525,1.525)
      const yaw=Math.atan2(r.x,r.z)+dx
      const h=radius*Math.cos(pitch)
      camState={mode:'free'};callbacks.view('free')
      apply(r.set(Math.sin(yaw)*h,Math.sin(pitch)*radius,Math.cos(yaw)*h).add(target),target)
    }
    function dolly(f){
      const r=camera.position.clone().sub(target)
      apply(r.setLength(clamp(r.length()*f,50,11000)).add(target),target)
    }
    function panBy(x,y){
      const scale=2*camera.position.distanceTo(target)*Math.tan(camera.fov*Math.PI/360)/frame.h
      const delta=new Vector3(-x*scale,y*scale,0).applyQuaternion(camera.quaternion)
      apply(camera.position.clone().add(delta),target.clone().add(delta))
    }
    function glide(x,y){
      if(paused||manual||af||spin||hover||active||items.length>85||camState?.mode!=='free')return
      if(!baseEye)baseEye=camera.position.clone().sub(target)
      offsets[0]=x*.053;offsets[1]=y*.033
      if(parallax)return
      function step(){
        parallax=0
        if(!visible()||paused||manual||hover||af||spin||!baseEye)return
        for(let i=0;i<2;i++)plevel[i]+=(offsets[i]-plevel[i])*.19
        const axis=camera.up.clone().cross(baseEye).normalize()
        const v=baseEye.clone().applyAxisAngle(camera.up,plevel[0]).applyAxisAngle(axis,plevel[1])
        apply(v.add(target),target)
        if(Math.max(Math.abs(plevel[0]-offsets[0]),Math.abs(plevel[1]-offsets[1]))>.0009)
          parallax=requestAnimationFrame(step)
      }
      parallax=requestAnimationFrame(step)
    }
    function bind(){
      let down=null,drag=false,lastWheel=-Infinity,pointers=new Map()
      const interrupt=()=>{manual=true;stopSpin();cancelAnimationFrame(af);af=0;cancelAnimationFrame(parallax);parallax=0;setHover(null);wake()}
      const event=(name,fn)=>host.addEventListener(name,fn,{capture:true,passive:false,signal})
      event('focusin',e=>{if(e.target.dataset.node)setHover(full[+e.target.dataset.node])})
      event('focusout',()=>setHover(null))
      event('contextmenu',e=>e.preventDefault())
      event('pointerdown',e=>{
        if(!pointers.size){down={x:e.clientX,y:e.clientY,n:hit(e),pan:e.button!==0||e.shiftKey};drag=false}
        if(e.isTrusted)host.setPointerCapture(e.pointerId)
        pointers.set(e.pointerId,e);interrupt()
        if(pointers.size>1){if(!drag)callbacks.save();drag=true}
      })
      function pinch(){
        const [a,b]=pointers.values()
        return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,d:Math.max(8,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}
      }
      event('pointermove',e=>{
        if(down&&pointers.has(e.pointerId)){
          const prev=pointers.get(e.pointerId)
          const two=pointers.size>1?pinch():null
          pointers.set(e.pointerId,e)
          if(!drag&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4){callbacks.save();drag=true}
          if(drag){
            canvas.style.cursor='grabbing'
            const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY
            if(two){const next=pinch();dolly(two.d/next.d);panBy(next.x-two.x,next.y-two.y)}
            else if(down.pan)panBy(dx,dy)
            else orbitBy(-dx*4.1/frame.h,dy*3.8/frame.h)
          }
        }else if(!pointers.size&&e.pointerType!=='touch'&&!af){
          const n=hit(e)
          if(n)stopSpin()
          setHover(n);canvas.style.cursor=n?'pointer':'grab'
          if(!n){const box=host.getBoundingClientRect();glide((e.clientX-box.left)/frame.w*2-1,(e.clientY-box.top)/frame.h*2-1)}
          if(performance.now()-rest>2000)wake()
        }
      })
      event('pointerleave',()=>{setHover(null);glide(0,0)})
      const cancel=e=>{pointers.delete(e.pointerId);if(!pointers.size){down=null;canvas.style.cursor='grab'}}
      event('pointercancel',cancel);event('lostpointercapture',cancel)
      event('pointerup',e=>{
        pointers.delete(e.pointerId)
        if(!pointers.size&&down&&!drag&&down.n&&e.button===0){
          const n=down.n;queueMicrotask(()=>{if(!disposed)callbacks.focus(n.id)})
        }
        if(!pointers.size)down=null
        canvas.style.cursor='grab'
      })
      event('click',e=>{if(!e.detail&&e.target.closest('[data-node]'))callbacks.focus(hit(e).id)})
      event('wheel',e=>{
        e.preventDefault()
        if(e.timeStamp-lastWheel>320)callbacks.save()
        lastWheel=e.timeStamp;interrupt()
        dolly(Math.exp(clamp(e.deltaY*(e.deltaMode===1?14:1),-200,200)*.00187))
      })
      event('keydown',e=>{
        if(e.key==='Home'){callbacks.save();move(aim(),true)}
        else if(['-','+','='].includes(e.key)){callbacks.save();zoom(e.key==='-'?1.18:.85)}
        else if(/^Arrow(Left|Up|Right|Down)$/.test(e.key)){
          if(!e.repeat)callbacks.save()
          interrupt();orbitBy(e.key==='ArrowLeft'?-.118:e.key==='ArrowRight'?.118:0,e.key==='ArrowUp'?.108:e.key==='ArrowDown'?-.108:0)
        }else return
        e.preventDefault()
      })
      canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!disposed)callbacks.fail('三维渲染中断，已切换至平面图。')},{signal})
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden){suspend()}
        else if(visible()){refreshTheme();size();paint()}
      },{signal})
      watch.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
      resize.observe(host)
      for(const el of root.querySelectorAll('.fg-detail,.fg-summary,.fg-filter,.fg-suggestions'))resize.observe(el)
    }
    function spinToggle(){
      if(!ready)return
      if(spin){stopSpin();wake();return}
      cancelAnimationFrame(af);af=0;stamp=performance.now();manual=true
      const step=now=>{
        if(!visible())return stopSpin()
        const diff=Math.min(now-stamp,60);stamp=now
        orbitBy(diff*.000178,0)
        spin=requestAnimationFrame(step)
      }
      spin=requestAnimationFrame(step);callbacks.rotation(true);wake()
    }
    function updateLinks(priority){
      const shown=view.visible,live=new Set(shown),seen=new Set()
      const order=priority?[priority,...shown.filter(x=>x!==priority)]:shown
      lines=[]
      let total=0
      const queues=[]
      for(const a of order){
        const candidates=[]
        for(const b of a.near.keys()){
          if(!live.has(b)||seen.has(b))continue
          total++
          candidates.push({a,b,source:a.id,target:b.id})
        }
        if(candidates.length)queues.push(candidates)
        seen.add(a)
      }
      if(total<=375)lines=queues.flat()
      else {
        // Reserve space for the focus, then interleave the rest by origin.
        if(priority&&queues[0]?.[0].a===priority)lines.push(...queues.shift().slice(0,110))
        for(let i=0;lines.length<375;i++){
          const size=lines.length
          for(const bucket of queues)if(bucket[i]&&lines.length<375)lines.push(bucket[i])
          if(size===lines.length)break
        }
      }
      sampled=total>lines.length
      callbacks.sampled(sampled)

    }
    function sync(next){
      const lineChanged=view?.isolatedEdge!==next.isolatedEdge
      view=next
      if(!ready||!visible())return
      if(next.paused!==paused)setMotion(next.paused)
      refreshTheme()
      const {visible:shown,focusId,historyCamera,fit,mode}=next
      const last=active
      active=next.active;degree=next.degree
      const signature=shown.map(n=>n.i).join(',')
      if(signature!==keys||selection!==active){
        const changedSet=signature!==keys;keys=signature;selection=active
        if(changedSet)items=shown.map(n=>{
          const {x,y,z,core}=position.get(n.id)||{x:0,y:0,z:0,core:n.type==='topic'}
          return {id:n.id,ref:n,x,y,z,radius:10,core}
        })
        updateLinks(active)
      }
      if(!items.length){pause();return}
      size(true);setHover(null)
      if(historyCamera){move(historyCamera);if(!historyCamera.distance)radii(camera.position.distanceTo(target))}
      else if(fit||(last&&!active))move(aim(mode||'free'),!!camState)
      else if(focusId||lineChanged)focus()
      else if(!camState)move(aim(mode||'free'))
      else changed()
      paint()
    }
    function suspend(){
      stopSpin();cancelAnimationFrame(af);af=0;clearTimeout(tipTimer);clearTimeout(detailTimer)
      hover=null;tip.hidden=true;pause()
    }
    queueMicrotask(()=>{
      if(disposed)return
      try{
        sky=miniatureView(canvas,full.length)
        position=composed?new Map():arrange(full)
        camera.position.set(0,260,800)
        ready=true
        bind();sync(view)
        if(visible()){sky.draw(camera,scaleDepth);annotate()}
        host.dataset.ready='true'
      }catch(err){if(!disposed){console.warn('Graph 3D',err.message);callbacks.fail('此设备暂时无法显示三维效果，已切换为平面图。')}}
    })
    function destroy(){
      if(disposed)return
      disposed=true;ready=false;suspend()
      events.abort();watch.disconnect();resize.disconnect();sky?.dispose()
      items=[];lines=[];projected=[];position?.clear()
      host.replaceChildren();delete host.dataset.ready
    }
    return {sync,destroy,zoom,spinToggle,camera:getCamera,suspend,motion:setMotion,
      orient(mode){if(ready)move(aim(mode,active&&items.find(d=>d.ref===active)),true)},
      points:()=>projected.map(p=>({id:p.d.id,x:p.x,y:p.y,r:p.r,behind:p.covered,depth:p.depth,position:xyz(p.d)}))}
  }
  window.FolioSpatial={mount}
})()
