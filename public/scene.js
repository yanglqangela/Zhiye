// Local Three.js renderer supplied by the locked 3d-force-graph browser build.
// The graph component owns filtering and full adjacency. Only this view samples links.
(() => {
  const clamp=(x,l,r)=>Math.max(l,Math.min(r,x))
  const xyz=v=>({x:v.x,y:v.y,z:v.z})
  const tau=Math.PI*2
  let loader
  function library(){
    if(window.ForceGraph3D)return Promise.resolve()
    return loader ||= new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='/vendor/3d-force-graph.min.js'
      script.onload=resolve;script.onerror=reject
      document.head.append(script)
    })
  }
  // Use degree-ranked topics as spatial anchors. Position bridges between memberships,
  // then settle nearby objects with a bounded 3-axis spring/repulsion pass.
  function arrange(full,engine){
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
    for(let step=0;step<(pts.length>500?18:38);step++){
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
    // The complete graph, before any display sampling, is the input to the
    // bundled d3-force-3d integrator. None of the three axes is pinned.
    const adj=pts.flatMap(a=>[...a.v.near.keys()].filter(v=>a.v.i<v.i).map(v=>({source:a,target:coords.get(v)})))
    const link=engine.d3Force('link'),charge=engine.d3Force('charge')
    let seed=123
    const random=()=>((seed=seed*16807%2147483647)/2147483647)
    pts.forEach((p,index)=>Object.assign(p,{index,vx:0,vy:0,vz:0}))
    link.initialize(pts,random,3);link.links(adj).strength(.075).distance(86)
    charge.initialize(pts,random,3);charge.strength(-85).distanceMax(200)
    const ticks=pts.length>350?12:46
    for(let t=0;t<ticks;t++){
      const alpha=Math.pow(.019,t/ticks)
      link(alpha);charge(alpha)
      for(const p of pts)for(const k of ['x','y','z']){
        const f=p.core?.3:pts.length>150?.095:.035
        p['v'+k]=(p['v'+k]+(p.anchor[k]-p[k])*f*alpha)*.64
        p[k]+=p['v'+k]
      }
    }
    // Retain the settled 3D coordinates across hovering, sampling and filtering.
    link.links([]).strength(0)
    engine.d3Force('charge',null).d3Force('center',null)
    return new Map(pts.map(p=>[p.v.id,{...xyz(p),core:p.core}]))
  }
  function mount(host,full,callbacks){
    let graph,camera,control,canvas,disposed=false,ready=false,raf=0,af=0,spin=0,idle,initialTimer,hover=null,items=[],lines=[],projected=[],camState,active,degree,second,selection,keys='',theme={},view,stamp=0,sampled=false
    let position,sky,motion=0,elapsed=0,lastTick=0,detailTimer,lastSafe,adjusting=false;const limitMotion=matchMedia('(prefers-reduced-motion: reduce)')
    const wrapper=document.createElement('div'),labels=document.createElement('div'),tip=document.createElement('div')
    wrapper.className='fg-space';labels.className='fg-labels';tip.className='fg-tip';tip.hidden=true
    const film=document.createElement('canvas'),pen=film.getContext('2d')
    film.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
    film.setAttribute('aria-hidden','true')
    host.replaceChildren(wrapper,film,labels,tip)
    const watch=new MutationObserver(()=>{
      if(!ready||!visible())return
      // The toolbar may change its border or font. Refresh the safe area
      // without triggering a new fit on the next ResizeObserver notification.
      size(true);paint()
    })
    const resize=new ResizeObserver(()=>{if(ready&&!host.hidden)size()})
    const visible=()=>!disposed&&!document.hidden&&!host.hidden&&!!host.clientWidth&&!!host.clientHeight
    function stopSpin(){if(spin){cancelAnimationFrame(spin);spin=0}callbacks.rotation(false)}
    function wake(){
      if(!ready||!visible())return
      graph.resumeAnimation()
      clearTimeout(idle)
      if(limitMotion.matches){
        cancelAnimationFrame(motion);motion=0
        idle=setTimeout(()=>{if(!disposed&&!spin&&!af)graph.pauseAnimation()},260)
      }else if(!motion){lastTick=performance.now();motion=requestAnimationFrame(animate)}
    }
    function getCamera(){
      return camera?{distance:scaleDepth,manual,eye:xyz(camera.position),target:xyz(control.target),mode:camState?.mode||'free'}:camState
    }
    function changed(){
      if(!ready||!visible()||adjusting)return
      // Keep the camera outside each sphere during a dolly or pan.
      const eye=camera.position
      for(const p of items){
        const v=eye.clone().sub(p),r=p.radius*1.36+8
        if(v.length()>=r)continue
        if(!v.length()&&lastSafe)v.copy(lastSafe).sub(p)
        eye.copy(v.setLength(r).add(p))
        adjusting=true;control.update();adjusting=false
      }
      lastSafe=eye.clone()
      camera.updateMatrixWorld()
      clearTimeout(detailTimer)
      detailTimer=setTimeout(()=>{if(visible()&&ready){redrawSky();wake()}},135)
      if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(!visible())return;annotate();callbacks.camera(getCamera())})
    }
    function apply(eye,target){
      camera.position.copy(eye);control.target.copy(target);control.update();camera.updateMatrixWorld()
      changed()
    }
    function move(to,animate=false){
      if(!to||!ready)return
      manual=!to.distance||!!to.manual
      if(to.distance)radii(to.distance)
      stopSpin();cancelAnimationFrame(af);af=0;setHover(null);camState=to;wake()
      const from=getCamera(),begin=performance.now()
      if(!animate||limitMotion.matches){apply(to.eye,to.target);return}
      const step=now=>{
        if(!visible())return
        const t=clamp((now-begin)/620,0,1),f=t*t*(3-2*t)
        const lerp=(a,b)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f})
        apply(lerp(from.eye,to.eye),lerp(from.target,to.target))
        if(t<1)af=requestAnimationFrame(step);else{af=0;wake()}
      }
      af=requestAnimationFrame(step)
    }
    let frame,manual=false,scaleDepth=0
    function clearArea(){
      const b=host.getBoundingClientRect(),w=host.clientWidth,h=host.clientHeight
      let top=0,right=w,bottom=h
      for(const el of host.closest('.wf-graph').querySelectorAll('.fg-tools,.fg-count,.fg-filter,.fg-camera,.fg-key,.fg-zoom,.fg-detail')){
        const r=el.getBoundingClientRect()
        if(!r.width||!r.height||r.bottom<=b.top||r.top>=b.bottom||r.left>=b.right||r.right<=b.left)continue
        if(el.matches('.fg-detail')&&r.width<w*.7)right=Math.min(right,r.left-b.left)
        else if(el.matches('.fg-tools,.fg-count,.fg-filter'))top=Math.max(top,r.bottom-b.top)
        else bottom=Math.min(bottom,r.top-b.top)
      }
      return {w,h,top,right,bottom}
    }
    // Scale in world units once per framing move. Orbit and dolly retain perspective.
    function radii(distance){
      scaleDepth=distance
      const phone=frame.w<560,f=frame.h/(2*Math.tan(camera.fov*Math.PI/360))
      for(const p of items){
        const factor=items.length>160?.42:items.length>62?.68:items.length<16?1.23:1
        const diameter=p.ref===active?(phone?52:76):factor*(phone?.68:1)*(p.core?42:p.ref.type==='work'?32:p.ref.type==='topic'?25:18+5*(p.ref.i%3))
        p.radius=diameter*distance/(2*f)
      }
      paint()
    }
    function aim(mode='free',node=null,zoom=1,orbit=null){
      const vec=(x,y,z)=>camera.position.clone().set(x,y,z)
      const dir=orbit||(mode==='side'?vec(1,.075,.05):mode==='top'?vec(.04,1,.06):host.clientWidth<560?vec(-.32,.37,.95):vec(.64,.72,.80))
      dir.normalize()
      const {w,h,top,right,bottom}=frame,edge=view.isolatedEdge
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
            return {x:u.dot(rel),y:t.dot(rel),z:v.dot(rel),r:p===node?42:p.core?31:p.ref.type==='work'?20:15}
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
      move(aim('free',items.find(d=>d.ref===active),1,camera.position.clone().sub(control.target)),true)
    }
    function zoom(factor){
      if(!ready)return
      const v=camera.position.clone().sub(control.target)
      v.setLength(clamp(v.length()*factor,55,7000))
      move({target:xyz(control.target),eye:xyz(v.add(control.target)),mode:camState?.mode||'free'},true)
    }
    function size(keepView=false){
      if(!visible())return
      const w=host.clientWidth,h=host.clientHeight
      graph.width(w).height(h)
      const prev=frame
      frame=clearArea()
      const {right,top,bottom}=frame
      camera.setViewOffset(w,h,(w-right)/2,(h-top-bottom)/2,w,h)
      camera.updateProjectionMatrix();changed();wake()
      if(!keepView&&prev&&items.length&&camState&&!manual&&Object.keys(frame).some(k=>Math.abs(frame[k]-prev[k])>1))
        move(aim(camState.mode,null,1,camera.position.clone().sub(control.target)))
    }
    // Only annotations and arrow callouts live on the overlay. All planets,
    // rings and connecting ribbons share one WebGL depth buffer.
    function redrawSky(){
      const direction=camera.getWorldDirection(camera.position.clone())
      const f=host.clientHeight/Math.tan(camera.fov*Math.PI/360)
      sky.update(items,lines,active||hover,view.isolatedEdge,d=>{
        const z=direction.dot(camera.position.clone().copy(d).sub(camera.position))
        return z>0?f*d.radius/z:0
      })
    }
    function paint(){
      if(!ready||!visible())return
      const profile=sky.setTheme(document.documentElement.dataset.theme)
      if(theme!==profile){theme=profile;graph.backgroundColor(theme.bg)}
      redrawSky()
      wake();changed()
    }
    function animate(now){
      motion=0
      if(!ready||!visible()||limitMotion.matches)return
      if(now-lastTick>=32){
        elapsed+=Math.min(60,now-lastTick)*.001;lastTick=now
        sky.time(elapsed)
      }
      motion=requestAnimationFrame(animate)
    }
    function pause(){
      cancelAnimationFrame(motion);motion=0
      graph?.pauseAnimation()
    }
    function setHover(n){
      if(n===hover)return
      hover=n
      host.dataset.hover=n?.id||''
      tip.hidden=!n
      if(n){
        const count=degree.get(n)||0
        const strong=document.createElement('strong'),small=document.createElement('small'),p=document.createElement('p')
        strong.textContent=n.title
        small.textContent=({work:'作品',note:'记录',topic:'主题'})[n.type]+' · '+count+' 个关联'
        p.textContent=(n.type==='topic'?[...n.near.keys()].filter(m=>degree.has(m)).slice(0,2).map(m=>m.title).join('  ·  '):n.summary||'').slice(0,78)
        tip.replaceChildren(small,strong,p)
        const pt=projected.find(p=>p.d.ref===n)
        if(pt){
          const edge=active&&host.clientWidth>700?host.clientWidth-337:host.clientWidth-8
          tip.style.left=clamp(pt.x+20,8,edge-tip.offsetWidth)+'px'
          const gap=pt.r*1.3+36
          tip.style.top=clamp(pt.y+gap+tip.offsetHeight>host.clientHeight?pt.y-tip.offsetHeight-gap:pt.y+gap,6,host.clientHeight-tip.offsetHeight-6)+'px'
        }
      }
      if(sampled)updateLinks(active||n)
      paint()
    }
    function annotate(){
      const w=host.clientWidth,h=host.clientHeight
      const dir=camera.getWorldDirection(camera.position.clone()),f=h/(2*Math.tan(camera.fov*Math.PI/360))
      projected=[]
      for(const d of items){
        const depth=dir.dot(camera.position.clone().copy(d).sub(camera.position))
        if(depth<=0)continue
        const {x,y}=graph.graph2ScreenCoords(d.x,d.y,d.z)
        if(x<0||x>w||y<0||y>h)continue
        projected.push({d,x,y,depth,r:f*d.radius/depth})
      }

      const front=projected.slice().sort((a,b)=>a.depth-b.depth)
      const cells=new Map()
      for(const p of front){
        const cell=Math.floor(p.x/42)+':'+Math.floor(p.y/42)
        p.covered=!!cells.get(cell)?.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<q.r)
        for(let x=Math.floor((p.x-p.r)/42);x<=Math.floor((p.x+p.r)/42);x++)
          for(let y=Math.floor((p.y-p.r)/42);y<=Math.floor((p.y+p.r)/42);y++){
            const k=x+':'+y
            if(!cells.has(k))cells.set(k,[])
            cells.get(k).push(p)
          }
      }
      // Draw in CSS pixels after projecting the original, orbitable 3D scene.
      const ratio=Math.min(2,devicePixelRatio||1)
      if(film.width!==Math.round(w*ratio)||film.height!==Math.round(h*ratio)){
        film.width=Math.round(w*ratio);film.height=Math.round(h*ratio)
      }
      pen.setTransform(ratio,0,0,ratio,0,0);pen.clearRect(0,0,w,h)
      const {accent,card}=theme
      const byNode=new Map(front.map(p=>[p.d.ref,p]))
      const root=host.closest('.wf-graph'),rect=host.getBoundingClientRect()
      const boxes=[],used=new Set(),pending=[],tips=[]
      const obstacles=[...root.querySelectorAll('.fg-tools,.fg-camera,.fg-zoom,.fg-detail,.fg-count,.fg-key,.fg-filter,.fg-suggestions')]
      const toolbar=root.closest('.desk')?.querySelector('.toolbar')
      if(toolbar&&!root.classList.contains('fg-immersive'))obstacles.push(toolbar)
      for(const el of obstacles){
        const b=el.getBoundingClientRect()
        if(b.width&&b.height)boxes.push([b.left-rect.left,b.top-rect.top,b.right-rect.left,b.bottom-rect.top])
      }
      const free=(x,y,a,b)=>x-a>3&&x+a<w-3&&y-b>4&&y+b<h-4&&
        !boxes.some(([l,t,r,u])=>x+a+4>l&&x-a-4<r&&y+b+4>t&&y-b-4<u)&&
        !front.some(p=>!p.covered&&Math.hypot(Math.max(0,Math.abs(x-p.x)-a),Math.max(0,Math.abs(y-p.y)-b))<p.r*(p.d.core||p.d.ref.type==='work'||p.d.ref===active?1.7:1.1)+4)
      const slot=(x,y,width)=>{
        if(!free(x,y,width/2,12))return
        boxes.push([x-width/2,y-12,x+width/2,y+12]);return {x,y}
      }
      // near is symmetric. Only the original edge carries semantic endpoints.
      const chosen=view.isolatedEdge;
      const dense=full.length>=45,small=w<430;
      const lead=active||hover
      for(const selected of [false,true])for(const l of lines){
        if((l.a===lead||l.b===lead)!==selected)continue
        const a=byNode.get(l.a),b=byNode.get(l.b)
        if(!a||!b)continue
        const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),gap=len-a.r-b.r
        if(gap<=0)continue
        const ux=dx/len,uy=dy/len,edges=l.a.near.get(l.b)
        const rels=selected?edges.filter(e=>!chosen||e===chosen).map(e=>e.role):[{}]
        rels.forEach(({ai,name,target},index)=>{
          const shift=(index-(rels.length-1)/2)*6
          const x=a.x-uy*shift,y=a.y+ux*shift
          pen.setLineDash([])
          if(!selected)return
          const sign=target===l.b.id?1:-1
          const tip=sign===1?len-b.r-4:a.r+4
          const tx=x+ux*tip,ty=y+uy*tip
          if(target&&!(sign===1?b:a).covered&&gap>=34&&!front.some(p=>p!==a&&p!==b&&Math.hypot(p.x-tx,p.y-ty)<p.r+12)){
            pen.fillStyle=accent;pen.beginPath();pen.moveTo(tx,ty)
            for(const side of [-1,1])pen.lineTo(tx-sign*ux*11+side*uy*5,ty-sign*uy*11-side*ux*5)
            pen.fill()
            boxes.push([tx-12,ty-12,tx+12,ty+12])
            tips.push([target,tx,ty])
          }
          if(!a.covered&&!b.covered)pending.push({ai,target,name,x:x+ux*(a.r+gap/2),y:y+uy*(a.r+gap/2),ux,uy,gap})
        })
      }
      pen.setLineDash([])
      // Cut paths behind silhouettes. WebGL retains depth testing between spheres.
      for(const p of front.slice().reverse()){
        pen.globalCompositeOperation='destination-out'
        pen.beginPath();pen.arc(p.x,p.y,p.r,0,tau);pen.fill()
        pen.globalCompositeOperation='source-over'
        if(p.d.ref===lead){
          pen.strokeStyle=accent;pen.lineWidth=1
          pen.beginPath();pen.arc(p.x,p.y,p.r+(p.d.ref===lead?3:0),0,tau);pen.stroke()
        }
      }
      pen.font='600 13px "Microsoft YaHei",sans-serif'
      function caption(edge){
        const {name,x,y,ux,uy,gap}=edge
        const width=Math.ceil(pen.measureText(name).width)+16
        const along=Math.min(58,gap*.29)
        for(const [dx,dy] of [[0,0],[along*ux,along*uy],[-along*ux,-along*uy],[0,-26],[0,26],[0,-48],[0,48],[width*.6,0],[-width*.6,0],[width*.56,-30],[-width*.56,-30],[width*.56,30],[-width*.56,30],[0,65],[0,-65],[width*.65,55],[-width*.65,55],[width*.65,-55],[-width*.65,-55]]){
          const cx=clamp(x+dx,width/2+6,w-width/2-6),cy=y+dy
          if(w>540&&pending.some(q=>q!==edge&&Math.abs((cx-q.x)*q.uy-(cy-q.y)*q.ux)<Math.abs(q.uy)*width/2+Math.abs(q.ux)*13&&Math.abs((cx-q.x)*q.ux+(cy-q.y)*q.uy)<q.gap*.5+16))continue
          const spot=slot(cx,cy,width)
          if(!spot)continue
          if(Math.abs((cx-x)*uy-dy*ux)>8){
            pen.setLineDash([]);pen.lineWidth=1;pen.strokeStyle=accent
            pen.beginPath();pen.moveTo(x,y);pen.lineTo(cx,cy);pen.stroke()
            pen.fillStyle=accent;pen.beginPath();pen.arc(x,y,2.7,0,tau);pen.fill()
          }
          pen.fillStyle=card;pen.beginPath();pen.roundRect(spot.x-width/2,spot.y-12,width,24,theme.mode===1?0:theme.mode===2?12:5);pen.fill()
          pen.strokeStyle=accent;pen.lineWidth=1;pen.stroke()
          pen.fillStyle=accent;pen.textAlign='center';pen.textBaseline='middle';pen.fillText(name,spot.x,spot.y+1)
          break
        }
      }
      pending.sort((a,b)=>Number(!!b.target)-Number(!!a.target)||b.gap-a.gap)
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
      const sorted=front.filter(p=>!p.covered).sort((a,b)=>priority(b)-priority(a)||a.d.ref.i-b.d.ref.i)
      let captioned=false
      for(const {x,y,r,d} of sorted){
        if(!captioned&&d.ref!==lead){
          pending.filter((e,i)=>pending.findIndex(q=>q.name===e.name)===i).slice(0,small||full.length>12?1:3).forEach(caption)
          captioned=true
        }
        const near=lead?.near.has(d.ref)
        if(lead&&d.ref!==lead&&d.ref!==hover){
          if(chosen&&!endpoint(d.ref))continue
          if(small&&(!near||used.size>=3))continue
          if(dense&&!near&&(!d.core||used.size>=6))continue
        }
        if(used.size>=clamp(Math.floor(w*h/48000),6,26))break
        const ref=d.ref,short=d.shortName??=shortName(ref),width=Math.ceil(pen.measureText(short).width)+18
        let spot
        for(const [cx,cy] of [...(ref===lead&&w>540?[[x+width/2+r+9,y],[x-width/2-r-9,y]]:[]),[x,y+r+21],[x,y-r-21],[x+width/2+r+8,y],[x-width/2-r-8,y],[x,y+r+49],[x,y-r-49]]){
          spot=slot(clamp(cx,width/2+6,w-width/2-6),cy,width)
          if(spot)break
        }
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
        if(!b){b=document.createElement('button');b.dataset.node=ref.i;b.textContent=short;b.title=ref.title;b.setAttribute('aria-label',ref.title);labels.append(b)}
        b.className=ref===lead?'current':ref.type
        b.style.opacity=lead&&dense&&!near&&ref!==lead&&ref!==hover?'.57':'1'
        b.style.transform='translate('+spot.x.toFixed(1)+'px,'+spot.y.toFixed(1)+'px) translate(-50%,-50%)'
        used.add(b)
      }
      for(const el of [...labels.children])if(!used.has(el)&&el!==document.activeElement)el.remove()
      host.dataset.points=projected.length
    }
    function hit(e){
      const b=e.target.closest('[data-node]');if(b)return full[+b.dataset.node]
      const rect=host.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
      // On touch screens a second finger can land over text. Both contacts
      // must reach OrbitControls, while a tap on a label still opens its node.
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
    function bind(){
      let down=null,drag=false,lastWheel=0,pointers=new Set()
      const interrupt=()=>{manual=true;stopSpin();cancelAnimationFrame(af);af=0;setHover(null);wake()}
      const event=(name,fn)=>host.addEventListener(name,fn,{capture:true,signal:events.signal})
      event('focusin',e=>{if(e.target.dataset.node)setHover(full[+e.target.dataset.node])})
      event('focusout',()=>setHover(null))
      event('pointerdown',e=>{
        if(!pointers.size){down={x:e.clientX,y:e.clientY,n:hit(e)};drag=false}
        if(e.target.closest('[data-node]'))host.setPointerCapture(e.pointerId)
        pointers.add(e.pointerId);interrupt()
        if(pointers.size>1){if(!drag)callbacks.save();drag=true}
      })
      event('pointermove',e=>{
        if(pointers.size&&down){
          if(!drag&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4){callbacks.save();drag=true}
          if(drag){camState={mode:'free'};callbacks.view('free');wake()}
        }else if(e.pointerType!=='touch'&&!af){
          const n=hit(e)
          if(n)stopSpin()
          setHover(n);canvas.style.cursor=n?'pointer':'grab'
        }
      })
      event('pointerleave',()=>setHover(null))
      event('pointercancel',e=>{pointers.delete(e.pointerId);down=null})
      event('pointerup',e=>{
        pointers.delete(e.pointerId)
        if(!pointers.size&&down&&!drag&&down.n&&e.button===0){
          const n=down.n;queueMicrotask(()=>{if(!disposed)callbacks.focus(n.id)})
        }
        if(!pointers.size)down=null
      })
      event('click',e=>{if(!e.detail&&e.target.closest('[data-node]'))callbacks.focus(hit(e).id)})
      event('wheel',e=>{if(e.timeStamp-lastWheel>320)callbacks.save();lastWheel=e.timeStamp;interrupt()})
      event('keydown',e=>{
        if(e.key==='Home'){callbacks.save();move(aim(),true)}
        else if(['-','+','='].includes(e.key)){callbacks.save();zoom(e.key==='-'?1.18:.85)}
        else if(/^Arrow(Left|Up|Right|Down)$/.test(e.key)){
          if(!e.repeat)callbacks.save()
          interrupt()
          const v=camera.position.clone().sub(control.target)
          const axis=/Left|Right/.test(e.key)?camera.up:camera.up.clone().cross(v).normalize()
          v.applyAxisAngle(axis,/Left|Down/.test(e.key)?-.11:.11)
          apply(v.add(control.target),control.target)
          camState={mode:'free'};callbacks.view('free')
        }
        else return
        e.preventDefault()
      })
      canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!disposed)callbacks.fail('三维渲染中断，已切换至平面图。')},{signal:events.signal})
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden){stopSpin();cancelAnimationFrame(af);af=0;graph.pauseAnimation()}
        else if(visible()){size();paint()}
      },{signal:events.signal})
      control.addEventListener('change',changed)
      watch.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
      resize.observe(host)
      for(const el of host.closest('.wf-graph').querySelectorAll('.fg-detail,.fg-filter,.fg-count'))resize.observe(el)
    }
    function spinToggle(){
      if(!ready)return
      if(spin){stopSpin();return}
      cancelAnimationFrame(af);af=0;stamp=performance.now()
      const step=now=>{
        if(!visible())return stopSpin()
        const diff=Math.min(now-stamp,50);stamp=now
        const offset=camera.position.clone().sub(control.target)
        offset.applyAxisAngle(camera.up,diff*.00018)
        apply(offset.add(control.target),control.target)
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
      graph.graphData({nodes:items,links:lines})
    }
    function sync(next){
      const lineChanged=view?.isolatedEdge!==next.isolatedEdge
      view=next
      if(!ready)return
      const {visible:shown,focusId,historyCamera,fit,mode}=next
      active=next.active;degree=next.degree;second=next.second
      const signature=shown.map(n=>n.i).join(',')
      if(signature!==keys||selection!==active){
        const changedSet=signature!==keys;keys=signature;selection=active
        if(changedSet)items=shown.map(n=>{
          const {x,y,z,core}=position.get(n.id),radius=core?clamp(11+degree.get(n)*.55,12,19):n.type==='work'?9.6:shown.length>160?3.1:6.2
          return {id:n.id,ref:n,x,y,z,radius,core,independent:n.type==="work"&&![...n.near.keys()].some(t=>t.near.size>=3)}
        })
        updateLinks(active)
      }
      if(!items.length){pause();return}
      size();setHover(null);paint()
      if(historyCamera){move(historyCamera);if(!historyCamera.distance)radii(camera.position.distanceTo(control.target))}
      else if(fit)move(aim(mode||'free'),!!camState)
      else if(focusId||lineChanged)focus()
      else if(!camState){
        const dest=aim(mode||'free')
        if(!limitMotion.matches&&items.length>3){
          const flight=camera.position.clone().copy(dest.eye).sub(dest.target).applyAxisAngle(camera.up,-.19).multiplyScalar(1.08)
          move({...dest,eye:xyz(flight.add(dest.target))})
          move(dest,true)
        }else move(dest)
      }
      else changed()
    }
    const events=new AbortController()
    library().then(async()=>{
      if(disposed)return
      const probe=document.createElement('canvas').getContext('webgl2')
      if(!probe)throw Error('WebGL 2')
      probe.getExtension('WEBGL_lose_context')?.loseContext()
      const {createSky}=await import('/planets.js')
      if(disposed)return
      graph=new ForceGraph3D(wrapper,{controlType:'orbit',rendererConfig:{antialias:true,alpha:false}})
        .showNavInfo(false).enablePointerInteraction(false).enableNodeDrag(false).cooldownTicks(16)
        .numDimensions(3).nodeVisibility(false).linkVisibility(false)
      sky=createSky(graph.scene(),full.length,document.documentElement.dataset.theme)
      position=arrange(full,graph)
      camera=graph.camera();control=graph.controls();canvas=graph.renderer().domElement
      canvas.tabIndex=0;canvas.setAttribute('aria-label','三维关系图，拖动旋转，滚轮缩放，Home 回到全景')
      control.enableDamping=false;control.minDistance=60;control.maxDistance=9000;control.rotateSpeed=.61;control.zoomSpeed=1.3;control.screenSpacePanning=true
      camera.fov=57;camera.far=30000;camera.updateProjectionMatrix()
      graph.renderer().setPixelRatio(Math.min(2,window.devicePixelRatio||1))
      document.addEventListener('visibilitychange',()=>{if(visible())wake();else pause()},{signal:events.signal})
      limitMotion.addEventListener('change',wake,{signal:events.signal})
      camera.position.set(1,1,1000)
      control.update()
      ready=true
      bind()
      sync(view)
      initialTimer=setTimeout(()=>{if(visible()){size();paint()}},100)
      host.dataset.ready='true'
    }).catch(err=>{if(!disposed){console.warn('3D:',err.message);callbacks.fail('当前浏览器无法启用 WebGL 2，已切换至平面图。')}})
    function destroy(){
      if(disposed)return
      disposed=true;ready=false;events.abort();watch.disconnect();resize.disconnect()
      stopSpin();cancelAnimationFrame(af);cancelAnimationFrame(raf);clearTimeout(idle);clearTimeout(initialTimer);clearTimeout(detailTimer);pause();sky?.dispose()
      if(control)control.removeEventListener('change',changed)
      if(graph){
        const renderer=graph.renderer()
        control?.dispose?.()
        graph._destructor()
        renderer.dispose()
        if(!renderer.getContext().isContextLost())renderer.forceContextLoss?.()
      }
      host.replaceChildren();delete host.dataset.ready
    }
    return {sync,destroy,zoom,spinToggle,camera:getCamera,
      suspend(){stopSpin();cancelAnimationFrame(af);af=0;setHover(null);pause()},
      orient(mode){if(ready)move(aim(mode,active&&items.find(d=>d.ref===active)),true)},
      points:()=>projected.map(p=>({id:p.d.id,x:p.x,y:p.y,r:p.r,behind:p.covered,depth:p.depth,position:xyz(p.d)}))}
  }
  window.FolioSpatial={mount}
})()











