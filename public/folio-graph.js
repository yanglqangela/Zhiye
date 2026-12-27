(() => {
  'use strict';
  const types = {note:'记录', work:'作品', topic:'主题'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const clamp = (n, min, max) => Math.min(max, Math.max(min,n));
  const unique = items => [...new Map(items.map(item => [item.id,item])).values()];
  const dateBound = (day,end) => day ? new Date(day + (end ? 'T23:59:59.999' : 'T00:00:00')).getTime() || 0 : 0;
  const button = (action,title,attr='') => `<button type="button" data-action="${action}" ${attr}>${title}</button>`;

  // Seed each neighbourhood on a spiral. Short springs and local repulsion
  // settle the full graph once, independent of selection and filters.
  function layout(nodes, links) {
    const rank = [...nodes].sort((a,b) => b.near.size-a.near.size || (a.id<b.id?-1:1));
    const placed = new Set();
    let group = 0;
    function place(n,x,y) {
      placed.add(n);
      Object.assign(n,{x,y,vx:0,vy:0});
    }
    for (const hub of rank) {
      if (placed.has(hub)) continue;
      const r = 104*Math.sqrt(group), theta = 2.4*group++;
      place(hub,r*Math.cos(theta),r*Math.sin(theta));
      let i = 1;
      for (const n of hub.near.keys()) if (!placed.has(n)) {
        const radius = 37*Math.sqrt(i), angle = i++*2.4+theta;
        place(n,hub.x+radius*Math.cos(angle),hub.y+radius*Math.sin(angle));
      }
    }
    for (let step=0;step<85;step++) {
      const grid = new Map();
      for (const n of rank) {
        const x = Math.floor(n.x/92), y = Math.floor(n.y/92);
        for (let a=x-1;a<=x+1;a++) for (let b=y-1;b<=y+1;b++) {
          const cell = grid.get(a*65536+b);
          if (!cell) continue;
          for (const m of cell) {
            const dx = n.x-m.x, dy = n.y-m.y, d = Math.hypot(dx,dy)||.01;
            if (d>=92) continue;
            const f = (.035*(92-d)+.18*Math.max(0,42-d))/d;
            n.vx += dx*f; n.vy += dy*f;
            m.vx -= dx*f; m.vy -= dy*f;
          }
        }
        const key = x*65536+y;
        if (!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(n);
      }
      for (const {a,b} of links) {
        const dx = a.x-b.x, dy = a.y-b.y;
        const f = .042*(1-86/(Math.hypot(dx,dy)||1));
        a.vx -= dx*f; a.vy -= dy*f;
        b.vx += dx*f; b.vy += dy*f;
      }
      for (const n of rank) {
        const damping = .65/Math.sqrt(1+n.near.size*.14);
        n.x += clamp(n.vx=(n.vx-n.x*.003)*damping,-12,12);
        n.y += clamp(n.vy=(n.vy-n.y*.003)*damping,-12,12);
      }
    }
    return rank;
  }

  function mount(container, options={}) {
    const nodes = unique(options.nodes||[]).map((n,i)=>({...n,i,near:new Map()}));
    const byId = new Map(nodes.map(n=>[n.id,n]));
    let isolatedEdge=null;
    function describe(e){
      const {source,target}=e;
      if(e.kind==='inferred'){
        const kind=({topic:'同一议题',solves:'可能解决',replaces:'可能取代'})[e.relation]
        const reverse=e.direction==='right_to_left'
        const from=reverse?e.right:e.left,to=reverse?e.left:e.right
        const directed=['solves','replaces'].includes(e.relation)&&
          (reverse||e.direction==='left_to_right')&&from?.id&&to?.id&&source==='n'+from.id&&target==='n'+to.id
        const roles=e.relation==='solves'?['方案','问题']:['新方案','旧方案']
        return {ai:true,name:(e.origin?.provider==='local'?'本机推断':'AI 推断')+(kind?' · '+kind:''),target:directed?target:null,roles:directed?roles:null}
      }
      if(e.kind==='reference'&&source.startsWith('q')&&target.startsWith('n'))return {name:'回答引用',target,roles:['回答','依据']}
      if(e.kind==='manual')return {name:'手动关联'}
      return {name:e.label||'关联'}
    }
    function describeDirection(e){
      if(!e.role.roles)return '';
      const [from,to]=e.role.roles;
      const way=active===e.a?'本篇（'+from+'） → '+to:from+' → 本篇（'+to+'）';
      return '<small class="fg-direction">'+escape(way)+'</small>';
    }

    const links = [];
    function join(a,b,e) {
      if (!a.near.has(b)) a.near.set(b,[]);
      a.near.get(b).push(e);
    }
    for (const edge of unique(options.edges||[])) {
      const a=byId.get(edge.source), b=byId.get(edge.target);
      if (!a || !b || a===b) continue;
      const e={...edge,a,b,i:links.length,role:describe(edge)};
      links.push(e);
      join(a,b,e); join(b,a,e);
    }
    const ranked = layout(nodes,links);
    const defaults = {selected:null,type:'all',start:'',end:'',isolated:false,depth:1,mode:'free',camera:null,
      list:false,query:'',collapsed:false,all:false,x:0,y:0,zoom:1,auto:true,filtersOpen:false};
    let state = {...defaults,...options.state};
    let visible, active, degree, first, second, matches, projection, groups, dead=false;
    const history=[];
    let scene,failed=false,animation=false
    const getState=()=>({...state,camera:scene&&!state.list&&state.mode!=='flat'?scene.camera()||state.camera:state.camera});
    const emit=()=>{ if (!dead) options.onState?.(getState()); };
    const paths={
      find:'M16 10a6.5 6.5 0 1 0-13 0 6.5 6.5 0 1 0 13 0M15 15l6 6',
      filter:'M3 7h8m4 0h6M3 17h3m4 0h11M11 4v6M7 14v6',
      list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
      back:'M19 18v-3a5 5 0 0 0-5-5H4m6-6-6 6 6 6',
      reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
      orbit:'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12Q0 9 4 6Q12 1 20 7T14 19L10 19 M13 15l-4 4 4 3',
      pause:'M8 5v14M16 5v14',expand:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
      exit:'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
      fit:'M3 8V5h4m10 0h4v3m0 8v3h-4M7 19H3v-3M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
      minus:'M5 12h14',plus:'M5 12h14M12 5v14',
      cube:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10'
    }
    const glyph=id=>'<svg class="fg-glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[id]+'"/></svg>'
    const tool=(id,t)=>button(id,glyph(id),'aria-label="'+t+'" title="'+t+'"')
    const root=document.createElement('div');
    root.className='wf-graph';
    root.innerHTML=`
      <div class="fg-tools">
        <form role="search"><button type="submit" aria-label="定位节点" title="定位节点">${glyph('find')}</button>
          <input aria-label="搜索标题或摘要" placeholder="搜索图谱" type="search">
        </form>
        ${tool('filter','筛选')}${tool('list','浏览列表')}
      </div>
      <div class="fg-suggestions" hidden></div>
      <div class="fg-camera">
        ${tool('back','返回上一视角')}
        <label>${glyph('cube')}<select class="fg-view" aria-label="视角"><option value="free">自由透视</option><option value="top">俯视</option><option value="side">侧视</option><option value="flat">平面</option></select></label>
        ${tool('orbit','慢速环绕')}${tool('fit','全景')}${tool('reset','重置视角及筛选')}${button('expand',glyph('expand')+'<span>展开星图</span>','title="展开星图" aria-label="展开星图"')}
      </div>
      <div class="fg-filter" hidden>
        <select aria-label="内容类型"><option value="all">全部内容</option><option value="note">记录</option><option value="work">作品</option></select>
        <label>从 <input type="date" aria-label="开始日期"></label>
        <label>至 <input type="date" aria-label="结束日期"></label>
        <label><input type="checkbox"> 仅孤立项</label>
        ${button('clear','清除筛选')}
      </div>
      <div class="fg-count" role="status"></div>
      <div class="fg-body">
        <div class="fg-stage">
          <div class="fg-webgl" hidden></div>
          <svg class="fg-map" tabindex="0" role="group" aria-label="关系图，方向键平移，加减键缩放，Home 还原，列表可逐项浏览"></svg>
          <div class="fg-list" hidden></div>
          <div class="fg-zoom">${tool('plus','放大')}${tool('minus','缩小')}</div>
          <div class="fg-key">● 核心　· 内容　◎ 聚合</div>
        </div>
        <div class="fg-detail" hidden></div>
      </div>`;
    container.replaceChildren(root);
    const q=s=>root.querySelector(s);
    const svg=q('.fg-map'), panel=q('.fg-detail'), list=q('.fg-list'), search=q('form input');
    const [start,end,isolated]=root.querySelectorAll('.fg-filter input');
    const select=q('.fg-filter select'), filters=q('.fg-filter'),viewSelect=q('.fg-view'),host=q('.fg-webgl');
    const action=name=>q('[data-action="'+name+'"]');
    function save() {
      history.push(getState());
      if (history.length>40) history.shift();
      action('back').disabled=false;
    }
    function calculate() {
      const from=dateBound(state.start,false),to=dateBound(state.end,true);
      const content=new Set(nodes.filter(n=>n.type!=='topic' && (state.type==='all'||n.type===state.type)
        && (!(from||to) || (n.timestamp>0 && n.timestamp>=from && (!to||n.timestamp<=to)))));
      degree=new Map();
      for (const n of ranked) {
        if (n.type==='topic') {
          const count=[...n.near.keys()].filter(m=>content.has(m)).length;
          if (count) degree.set(n,count);
        } else if (content.has(n)) degree.set(n,0);
      }
      for (const n of content) {
        const count=[...n.near.keys()].filter(m=>degree.has(m)).length;
        degree.set(n,count);
      }
      if (state.isolated) for (const [n,count] of degree) if (count) degree.delete(n);
      visible=[...degree.keys()].sort((a,b)=>degree.get(b)-degree.get(a));
      active=byId.get(state.selected);
      if (!degree.has(active)) { active=null; state.selected=null; }
      first=new Map(); second=new Map();
      if (active) {
        for (const [n,edges] of active.near) if (degree.has(n)) first.set(n,edges);
        for (const via of first.keys()) for (const [n,edges] of via.near) {
          if (n!==active && degree.has(n) && !first.has(n) && !second.has(n)) second.set(n,{via,edges});
        }
      }
      const term=state.query.trim().toLowerCase();
      matches=visible.filter(n=>(n.title+' '+(n.summary||'')).toLowerCase().includes(term));
    }
    const related=()=>[...first.keys(),...(state.depth===2?second.keys():[])];
    const countTypes=items=>Object.keys(types).map(t=>types[t]+' '+items.filter(n=>n.type===t).length).join('　');
    const title=n=>escape(n.title||'未命名');
    const reason=(edges,editable)=>edges.map(e=>(e.kind==='inferred'&&options.onEvidence?button('evidence',escape(e.label)+' · 依据','data-e="'+e.i+'"'):escape(e.label||'关联'))+
      (editable?describeDirection(e)+(first.size>1||edges.length>1?button("isolate",isolatedEdge===e?"显示全部连线":"突出此线",'data-e="'+e.i+'" aria-pressed="'+(isolatedEdge===e)+'"'):""):"")+
      (editable && e.editable===true && options.onUnlink ? button('unlink','移除','data-e="'+e.i+'" aria-label="移除'+escape(e.label)+'关联"'):'')).join(' · ');
    function row(n,detail=false) {
      const via=second.get(n);
      const why=detail ? (first.has(n)?reason(first.get(n),true):
        '经 '+title(via.via)+' · '+reason(first.get(via.via),false)+' → '+reason(via.edges,false)) :
        (n.type==='topic'?degree.get(n)+' 个内容':n.timestamp?escape(new Date(n.timestamp).toLocaleDateString()):'无日期');
      return `<div class="fg-row">
        ${button('focus',`<small>${types[n.type]}</small> ${title(n)}`,'data-i="'+n.i+'"')}
        <div>${why}</div>
        ${n.summary?'<p>'+escape(n.summary)+'</p>':''}
        ${n.type!=='topic' && options.onOpen ? button('open','原文','data-i="'+n.i+'"'):''}
      </div>`;
    }
    function detail() {
      panel.hidden=!active;
      if (!active) { panel.replaceChildren(); return; }
      const items=related(), topic=active.type==='topic';
      panel.innerHTML=`<div class="fg-head"><strong tabindex="-1" role="heading" aria-level="2">${title(active)}</strong>
        ${button('fold',state.collapsed?'展开':'收起')}${button('close','×','aria-label="关闭详情"')}</div>
        <div class="fg-scroll">
          <small>${types[active.type]} · ${topic?degree.get(active)+' 个内容':degree.get(active)+' 个直接关联'}</small>
          ${active.summary?'<p>'+escape(active.summary)+'</p>':''}
          <div class="fg-actions">
          ${!topic&&options.onOpen?button('open','查看原文','data-i="'+active.i+'"'):''}
          ${options.onAsk?button('ask','问 Agent','class="fg-primary"'):''}
          ${!topic&&options.onLink?button('link','手动引用'):''}</div>
          <div class="fg-layers">${button('one','直接 '+first.size,'aria-pressed="'+(state.depth===1)+'"')}
          ${button('two','含二层 +'+second.size,'aria-pressed="'+(state.depth===2)+'"')}</div>
          <small>${countTypes(items)}</small>
          ${items.length?items.slice(0,state.all?undefined:3).map(n=>row(n,true)).join(''):'<p>暂无关联</p>'}
          ${items.length>3?button('more',state.all?'收起列表':'查看全部 '+items.length):''}
        </div>`;
    }

    function draw(reveal=false) {
      if (dead || svg.hidden || !visible.length || state.mode!=='flat') return;
      const {width:w,height:h}=svg.getBoundingClientRect();
      if (!w || !h) return;
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for (const n of visible) {
        left=Math.min(left,n.x); right=Math.max(right,n.x);
        top=Math.min(top,n.y); bottom=Math.max(bottom,n.y);
      }
      const fit=Math.max(.001,Math.min(2.25,(w-82)/Math.max(1,right-left),(h-104)/Math.max(1,bottom-top)));
      const scale=fit*state.zoom;
      if (state.auto) { state.x=(left+right)/2; state.y=(top+bottom)/2; }
      if (active && reveal) {
        // Keep a tapped node under the pointer when the inspector opens.
        if (typeof reveal==='object') {
          state.x=active.x-(reveal.x-w/2)/scale;
          state.y=active.y-(reveal.y-h/2)/scale;
        }
        const dx=Math.max(0,w/2-48)/scale, dy=Math.max(0,h/2-60)/scale;
        state.x=clamp(state.x,active.x-dx,active.x+dx);
        state.y=clamp(state.y,active.y-dy,active.y+dy);
      }
      projection={w,h,scale};
      action('fit').title='全景 · '+Math.round(100*state.zoom)+'%';
      const cells=new Map(), points=new Map();
      const size=visible.length>160 && state.zoom<8?clamp(36/state.zoom**.35,23,36):0;
      const priority=new Set([active,...[...first.keys()].slice(0,8),...visible.slice(0,4)]);
      for (const n of visible) {
        const x=w/2+(n.x-state.x)*scale,y=h/2+(n.y-state.y)*scale;
        const key=size&&!priority.has(n)?Math.round(n.x*scale/size)+','+Math.round(n.y*scale/size):n;
        if (!cells.has(key)) cells.set(key,{x:0,y:0,members:[],level:3});
        const p=cells.get(key);
        p.x+=x; p.y+=y; p.members.push(n);
        p.level=Math.min(p.level,n===active?0:first.has(n)?1:state.depth===2&&second.has(n)?2:3);
        points.set(n,p);
      }
      // Keep small groups as dots so the fringe stays legible. Only compact
      // the busiest cells. All members remain addressable in the list.
      groups=[];
      for (const p of cells.values()) {
        if (p.members.length<2 || p.members.length>=8) { groups.push(p); continue; }
        for (const n of p.members) {
          const point={x:w/2+(n.x-state.x)*scale,y:h/2+(n.y-state.y)*scale,members:[n],
            level:first.has(n)?1:state.depth===2&&second.has(n)?2:3};
          groups.push(point); points.set(n,point);
        }
      }
      for (const p of groups) {
        p.x/=p.members.length; p.y/=p.members.length;
        p.off=p.x < -24 || p.x>w+24 || p.y < -24 || p.y>h+24;
        p.i=p.members[0].i;
      }
      const paths=['','',''],seen=new Set(), drawn=[0,0,0];
      const limits=[Math.min(260,groups.length*2),64,72];
      let sampled=false;
      // Interleave input blocks so the budget also reaches later records.
      const stride=Math.max(1,Math.ceil(links.length/180));
      for (let offset=0;offset<stride;offset++) for (let j=offset;j<links.length;j+=stride) {
        const {a,b}=links[j];
        const p=points.get(a), t=points.get(b);
        if (!p||!t||p===t||(p.off&&t.off)) continue;
        const key=Math.min(p.i,t.i)*nodes.length+Math.max(p.i,t.i);
        if (seen.has(key)) continue;
        seen.add(key);
        const layer=a===active||b===active?1:state.depth===2&&
          ((first.has(a)&&second.has(b))||(first.has(b)&&second.has(a)))?2:0;
        if (drawn[layer]++>=limits[layer]) { sampled=true; continue; }
        paths[layer]+='M'+p.x.toFixed(1)+' '+p.y.toFixed(1)+'L'+t.x.toFixed(1)+' '+t.y.toFixed(1);
      }
      q('.fg-key').textContent=(active?'● 焦点　━ 直接'+(state.depth===2?'　┄ 二层':''):'● 核心　· 内容　◎ 聚合')+
        (sampled?'　部分连线':'');
      svg.classList.toggle('fg-many',sampled);
      const html=paths.map((d,i)=>`<path class="fg-path fg-p${i}" d="${d}"/>`);
      groups.sort((a,b)=>a.level-b.level||degree.get(b.members[0])-degree.get(a.members[0]));
      const dots=[],labels=[],boxes=[],leaders=new Set(visible.slice(0,Math.max(2,visible.length*.025)));
      groups.forEach(({x,y,members,level,off},i)=>{
        if (off) return;
        const n=members[0],count=members.length,cluster=count>1;
        const core=degree.get(n)>1 && (leaders.has(n)||n.type==='topic') && (visible.length<80||degree.get(n)>4);
        const radius=cluster?Math.min(17,8+Math.sqrt(count)):level===0?12:core?
          Math.min(13,5+2*Math.log2(degree.get(n))):level===1?(first.size>80?3.2:6):visible.length<40?5:2.5;
        const label=cluster?count+' 个节点，点击展开':n.title+(n.type==='topic'?' · '+degree.get(n):'');
        const hit=Math.max(visible.length>160?5:12,radius+3);
        dots.push(`<g transform="translate(${x},${y})" data-group="${i}" class="fg-dot fg-l${level}${core?' fg-core':''}${cluster?' fg-cluster':''}">
          <title>${escape(label)}</title><circle r="${hit}" fill="transparent"/>
          ${!level?'<rect class="fg-ring" x="-17" y="-17" width="34" height="34" rx="17"/>':''}
          <rect class="fg-mark" x="${-radius}" y="${-radius}" width="${2*radius}" height="${2*radius}" rx="${radius}"/>${cluster?'<text dy=".35em" text-anchor="middle">'+count+'</text>':''}</g>`);
        if (cluster || labels.length>=Math.max(4,Math.min(20,w*h/34000)) ||
            (visible.length>24 && !core && level!==0 && (labels.length>=4 || visible.length>160))) return;
        const str=Array.from(n.title||'未命名');
        const short=str.slice(0,9).join('')+(str.length>9?'…':'')+(n.type==='topic'?' · '+degree.get(n):'');
        const len=short.length*13+6;
        for (const [cx,cy] of [[x,y+radius+17],[x,y-radius-16],[x+radius+len/2+5,y],[x-radius-len/2-5,y]]) {
          const l=cx-len/2,r=cx+len/2;
          if (l<3||r>w-3||cy<10||cy>h-26||(cy>h-62&&r>w-162)||boxes.some(b=>l<b.r&&r>b.l&&Math.abs(b.cy-cy)<24)) continue;
          if (groups.some(p=>p.members!==members && (level!==0&&!core || p.level===0 || leaders.has(p.members[0])&&degree.get(p.members[0])>4)
            && p.x>l-6&&p.x<r+6&&Math.abs(p.y-cy)<(p.members.length>1?22:13))) continue;
          boxes.push({l,r,cy});
          labels.push(`<text class="fg-label fg-l${level}" x="${cx}" y="${cy+4}" text-anchor="middle" data-group="${i}">${escape(short)}</text>`);
          break;
        }
      });
      svg.innerHTML=html.concat(dots.reverse(),labels).join('');
    }

    let restore=true,fit3=false
    const fallback=message=>{
      failed=message;state.mode='flat';scene?.destroy();scene=null
      for(const opt of viewSelect.options)opt.disabled=opt.value!=='flat'
      render();emit()
    }
    function render(reveal=false) {
      calculate();
      if(isolatedEdge&&![...first.values()].some(group=>group.includes(isolatedEdge)))isolatedEdge=null;
      if(failed)state.mode='flat'
      viewSelect.value=state.mode
      filters.hidden=!state.filtersOpen;
      action('filter').setAttribute('aria-expanded',String(state.filtersOpen));
      select.value=state.type; start.value=state.start; end.value=state.end;
      isolated.checked=state.isolated; search.value=state.query;
      const filtered=state.type!=='all'||state.start||state.end||state.isolated;
      action('filter').setAttribute('aria-pressed',String(filtered));
      action('list').setAttribute('aria-pressed',String(state.list));action('list').title=state.list?'返回图谱':'浏览列表';
      action('back').disabled=!history.length;
      q('.fg-count').textContent=(failed?failed+'　':'')+countTypes(visible)+(state.query?'　搜索 '+matches.length:'')+
        (filtered?'　'+[types[state.type],state.start,state.end,state.isolated?'孤立项':''].filter(Boolean).join(' · '):'');
      root.classList.toggle('fg-browse',state.list)
      root.classList.toggle('fg-fallback',!!failed)
      const empty=!nodes.some(n=>n.type!=='topic');
      q('.fg-camera').hidden=empty
      q('.fg-tools').hidden=empty
      if(empty)filters.hidden=true
      action('fit').disabled=state.list||!visible.length
      viewSelect.disabled=!visible.length
      const showList=state.list||!visible.length;
      list.hidden=!showList;
      const spatial=!showList&&state.mode!=='flat'
      svg.hidden=showList||spatial;
      svg.style.display=svg.hidden?'none':'block';
      root.classList.toggle('fg-cosmos',spatial)
      host.hidden=!spatial
      action('orbit').hidden=!spatial
      q('.fg-zoom').hidden=q('.fg-key').hidden=showList;
      list.innerHTML=!showList?'':!matches.length?`<div class="fg-empty"><strong>${empty?'从第一条记录开始':'没有匹配的内容'}</strong>
        ${empty?button('record','新建记录','class="fg-primary"'):button('reset','重置')}</div>`:matches.map(n=>row(n)).join('');
      root.classList.toggle('fg-folded',state.collapsed);
      detail();
      if(spatial){
        if(!window.FolioSpatial)return fallback('三维模块未载入，当前为平面图。')
        action('fit').title='全景'
        q('.fg-key').textContent='拖动旋转  ·  滚轮缩放  ·  点击飞近'
        if(!scene)scene=window.FolioSpatial.mount(host,nodes,{
          save,focus,fail:fallback,
          rotation:v=>{animation=v;action('orbit').setAttribute('aria-pressed',v);action('orbit').innerHTML=glyph(v?'pause':'orbit');action('orbit').title=v?'暂停环绕':'慢速环绕';action('orbit').setAttribute('aria-label',action('orbit').title)},
          camera:cam=>{if(!dead)state.camera=cam},
          view:m=>{state.mode=m;viewSelect.value=m},
          sampled:v=>{host.dataset.sampled=v?'true':'false'}
        })
        scene.sync({visible,active,isolatedEdge,degree,second:state.depth===2?second:null,focusId:reveal?active?.id:null,mode:state.mode,fit:fit3,historyCamera:restore?state.camera:null})
        restore=false;fit3=false
      }else{
        scene?.suspend()
        draw(reveal)
      }
    }
    function update(patch,reveal=false) {
      save(); Object.assign(state,patch); render(reveal); emit();
    }
    function focus(id,center=true) {
      const n=byId.get(id);
      if (!n || dead) return;
      update({...(!degree.has(n)?{type:'all',start:'',end:'',isolated:false}:{}),
        selected:id,collapsed:false,all:false,list:false,auto:false,
        ...(center?{x:n.x,y:n.y}:{})},center?true:{
          x:projection.w/2+(n.x-state.x)*projection.scale,
          y:projection.h/2+(n.y-state.y)*projection.scale
        });
      if(state.mode==='flat')svg.focus({preventScroll:true});
    }
    function zoom(factor,x=projection.w/2,y=projection.h/2) {
      const z=clamp(state.zoom*factor,.25,32), k=(1-state.zoom/z)/projection.scale;
      state.x+=(x-projection.w/2)*k; state.y+=(y-projection.h/2)*k;
      state.auto=false; state.zoom=z; draw(); emit();
    }
    function activate(i) {
      const group=groups[i];
      if (!group) return;
      if (group.members.length===1) focus(group.members[0].id,false);
      else {
        save();
        state.x+=(group.x-projection.w/2)/projection.scale;
        state.y+=(group.y-projection.h/2)/projection.scale;
        zoom(2.5);
      }
    }
    const suggestions=q('.fg-suggestions')
    function runSearch(locate) {
      const query=search.value,term=query.trim().toLowerCase()
      const results=visible.filter(n=>(n.title+' '+(n.summary||'')).toLowerCase().includes(term))
      suggestions.hidden=true
      if (locate&&term&&results.length) {
        const found=results.find(n=>n.title.toLowerCase()===term)||results[0]
        state.query=query;focus(found.id);return
      }
      if(state.list){update({query});return}
      if(!term){state.query='';render();return}
      suggestions.hidden=false
      suggestions.innerHTML=results.length?results.slice(0,6).map(n=>button('jump','<small>'+types[n.type]+'</small><span>'+title(n)+'</span>','data-i="'+n.i+'"')).join(''):'<p>未找到匹配内容</p>'
    }
    const form=q('form'), trigger=form.querySelector('button')
    function closeSearch(){
      if(!form.classList.contains('fg-searching'))return
      form.classList.remove('fg-searching')
      trigger.focus({preventScroll:true})
    }
    search.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();suggestions.hidden=true;search.value=state.query;closeSearch()}
    }
    root.addEventListener('pointerdown',e=>{if(!e.target.closest('.fg-suggestions,form'))suggestions.hidden=true})
    form.onsubmit=e=>{
      e.preventDefault()
      if(!search.offsetWidth){form.classList.add('fg-searching');search.focus();return}
      runSearch(true)
      if(suggestions.hidden)closeSearch()
    }
    form.addEventListener('focusout',()=>requestAnimationFrame(()=>{
      if(!form.contains(document.activeElement)&&!suggestions.contains(document.activeElement))form.classList.remove('fg-searching')
    }))
    search.oninput=e=>{if(!search.value)state.query='';if(!e.isComposing)runSearch(false)}
    search.oncompositionend=()=>runSearch(false);
    filters.onchange=()=>{fit3=true;update({type:select.value,start:start.value,end:end.value,isolated:isolated.checked,
      auto:true,zoom:1,all:false})};
    viewSelect.onchange=()=>{
      const next=viewSelect.value
      save()
      if(state.mode!=='flat')state.camera=scene?.camera()||state.camera
      state.list=false
      state.mode=next
      render()
      if(next!=='flat')scene?.orient(next)
      emit()
    }
    function immersive(enter){
      root.classList.toggle('fg-immersive',enter)
      action('expand').innerHTML=glyph(enter?'exit':'expand')+'<span>'+(enter?'收起':'展开星图')+'</span>'
      action('expand').title=enter?'退出全屏 (Esc)':'展开星图'
      action('expand').setAttribute('aria-label',action('expand').title)
      action('expand').setAttribute('aria-pressed',String(enter))
      if(enter)root.requestFullscreen?.().catch(()=>{})
      else if(document.fullscreenElement===root)document.exitFullscreen().catch(()=>{})
    }
    const fullscreen=()=>{if(!document.fullscreenElement)immersive(false)}
    const escapeImmersive=e=>{if(e.key==='Escape'&&root.classList.contains('fg-immersive'))immersive(false)}
    document.addEventListener('fullscreenchange',fullscreen)
    document.addEventListener('keydown',escapeImmersive)
    let listReturn
    root.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||!listReturn||state.list||!panel.contains(e.target))return
      e.preventDefault();e.stopPropagation()
      const {index,top,prior}=listReturn
      listReturn=null
      state=prior;restore=true;render();emit()
      list.scrollTop=top
      const row=list.querySelector('[data-i="'+index+'"][data-action=focus]')
      ;(row||action('list')).focus({preventScroll:true})
    })
    root.onclick=e=>{
      const b=e.target.closest('[data-action]');
      if (!b) return;
      const name=b.dataset.action;
      switch(name) {
        case 'filter':
          state.filtersOpen=filters.hidden; filters.hidden=!filters.hidden;
          b.setAttribute('aria-expanded',String(!filters.hidden)); draw(true); emit(); break;
        case 'list': if(!state.list)state.camera=getState().camera;
          update({list:!state.list,query:state.list?'':state.query}); break;
        case 'back': if (history.length) { state=history.pop();restore=true; render(); emit(); } break;
        case 'clear':fit3=true; update({type:'all',start:'',end:'',isolated:false,auto:true,zoom:1}); break;
        case 'reset':fit3=true;update(defaults); break;
        case 'expand':immersive(!root.classList.contains('fg-immersive'));break;
        case 'orbit':scene?.spinToggle();break;
        case 'fit':fit3=true;update({zoom:1,auto:true,selected:null,mode:state.mode==='flat'?'flat':'free'}); break;
        case 'plus': case 'minus': save(); if(state.mode==='flat')zoom(name==='plus'?1.35:1/1.35);else scene?.zoom(name==='plus'?.78:1.28); break;
        case 'jump': suggestions.hidden=true;closeSearch();state.query=search.value;focus(nodes[b.dataset.i].id);break;
        case 'focus': {
          if(list.contains(b))listReturn={index:b.dataset.i,top:list.scrollTop,prior:getState()}
          focus(nodes[b.dataset.i].id)
          panel.querySelector('.fg-head strong')?.focus({preventScroll:true})
          break
        }
        case 'open': options.onOpen?.(nodes[b.dataset.i].id); break;
        case 'record': options.onRecord?.(); break;
        case 'link': options.onLink?.(active.id); break;
        case 'isolate': {
          const edge=links[b.dataset.e],y=panel.querySelector(".fg-scroll").scrollTop;
          isolatedEdge=edge===isolatedEdge?null:edge;
          render();panel.querySelector(".fg-scroll").scrollTop=y;
          panel.querySelector('[data-action=isolate][data-e="'+edge.i+'"]')?.focus({preventScroll:true});
          return
        }
        case 'evidence': options.onEvidence?.(links[b.dataset.e].id);break;
          case 'unlink': {
          const edge=links[b.dataset.e];
          if(edge?.editable===true) options.onUnlink?.(edge.id);
          break;
        }
        case 'ask': options.onAsk?.(active.id,{ids:related().filter(n=>n.type!=='topic').map(n=>n.id),
          from:dateBound(state.start,false),to:dateBound(state.end,true)}); break;
        case 'close': update({selected:null}); break;
        case 'fold': update({collapsed:!state.collapsed}); break;
        case 'one': case 'two': update({depth:name==='one'?1:2,all:false}); break;
        case 'more': update({all:!state.all}); break;
      }
      if (!b.isConnected && name!=='focus') action(name)?.focus({preventScroll:true});
    };

    let wheelTime=-Infinity;
    svg.addEventListener('wheel',e=>{
      e.preventDefault();
      if (e.timeStamp-wheelTime>300) save();
      wheelTime=e.timeStamp;
      const rect=svg.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY,-200,200)*.002),e.clientX-rect.left,e.clientY-rect.top);
    },{passive:false});
    svg.onkeydown=e=>{
      const delta={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
      if (delta) {
        if (!e.repeat) save();
        state.auto=false;
        state.x+=delta[0]*52/projection.scale; state.y+=delta[1]*52/projection.scale;
        draw(); emit();
      } else if (['+','=','-','Home','Escape'].includes(e.key)) {
        action(({Home:'fit',Escape:'back','-':'minus'})[e.key]||'plus').click();
      } else return;
      e.preventDefault();
    };
    const pointers=new Map();
    let gesture;
    function position() {
      const [a,b=a]=pointers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
    }
    svg.onpointerdown=e=>{
      if(e.button!==0 || pointers.size>=2) return;
      svg.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,e);
      if (pointers.size===1) gesture={...position(),group:e.target.closest('[data-group]')?.dataset.group};
      else {
        if (!gesture.moved) save();
        gesture={...position(),moved:true};
      }
    };
    svg.onpointermove=e=>{
      if(!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId,e);
      const next=position(), dx=next.x-gesture.x, dy=next.y-gesture.y;
      if(!gesture.moved && Math.hypot(dx,dy)<5) return;
      if(!gesture.moved) save();
      state.auto=false;
      state.x-=dx/projection.scale; state.y-=dy/projection.scale;
      if (next.d && gesture.d) {
        const rect=svg.getBoundingClientRect();
        zoom(next.d/gesture.d,next.x-rect.left,next.y-rect.top);
      } else draw();
      gesture={...next,moved:true};
    };
    svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=e=>{
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) gesture={...position(),moved:true};
      else if (gesture.moved) emit();
      else if (e.type==='pointerup' && gesture.group!=null) activate(gesture.group);
    };
    render();
    const observer=new ResizeObserver(()=>draw());
    observer.observe(svg);
    return {getState,focus:id=>focus(id),points:()=>scene?.points()||[],destroy(){
      dead=true;document.removeEventListener('fullscreenchange',fullscreen);document.removeEventListener('keydown',escapeImmersive);scene?.destroy(); observer.disconnect(); pointers.clear(); root.remove();
    }};
  }
  window.FolioGraph={mount};
})();





