// Procedural planets in the graph's own Three.js scene. Draw calls are
// independent of the number of notes. No note text is used to make a texture.
import * as T from "./vendor/three.core.js";
const noise='float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}'+
'float field(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec3 d=vec3(1.,0.,0.);'+
'return mix(mix(mix(hash(i),hash(i+d.xyy),f.x),mix(hash(i+d.yxy),hash(i+d.xxy),f.x),f.y),'+
'mix(mix(hash(i+d.yyx),hash(i+d.xyx),f.x),mix(hash(i+d.yxx),hash(i+1.),f.x),f.y),f.z);}'+
'float terrain(vec3 p){return field(p)*.52+field(p*2.09+5.4)*.27+field(p*4.25)*.14+field(p*8.7)*.07;}';
const vary='varying vec3 vP,vN,vTint; varying vec4 vData; uniform float clock;';
const vertex=vary+
'attribute vec4 centerSize, style; attribute vec3 tint;'+
'void main(){vec3 p=position;vP=position;vTint=tint;vData=style;'+
'\n#if defined(ORBIT)\n'+
'float a=style.x*5.61, b=.92+style.x*.36; p.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*p.yz;'+
'p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;'+
'\n#endif\n'+
'vec4 eye=modelViewMatrix*vec4(centerSize.xyz,1.);'+
'\n#ifdef GLOW\n eye.xy+=p.xy*centerSize.w*2.4;'+
'\n#else\n eye.xyz+=mat3(modelViewMatrix)*p*centerSize.w;'+
'\n#endif\n vN=normalMatrix*normal;gl_Position=projectionMatrix*eye;}';
// Colors are display-space RGB. The same material instances survive a theme
// change, including while a node is selected or a camera move is underway.
const pigment=hex=>[16,8,0].map(n=>((hex>>n)&255)/255);
const skies={
 azure:{mode:0,bg:"#f6f7fb",accent:"#294fc8",card:"#ffffff",
  bodies:[0x6099fa,0x244bf5,0x9270ec,0x48b8da,0x747ed8,0x4760b5,0xff873b],
  inks:[0x466edb,0x623cb2,0x087765,0xbe511c]},
 classic:{mode:1,bg:"#162747",accent:"#ffe07b",card:"#203354",
  bodies:[0x408aff,0x4ae18d,0x9073fd,0x57ccff,0xff7395,0x4adac7,0xffad36],
  inks:[0x91ccff,0xfdb3ff,0x88ff9a,0xffc45c]},
 iris:{mode:2,bg:"#fff0d1",accent:"#0c4a4e",card:"#fff9ec",
  bodies:[0x2d8798,0x006656,0xe26b50,0x62a69d,0xe89c48,0x478698,0xef6129],
  inks:[0x25636c,0x76455a,0x00674b,0xab361b]},
 graphite:{mode:3,bg:"#080f24",accent:"#a7e8ff",card:"#102338",
  bodies:[0x478ef2,0x53e6e3,0x9671ff,0x7dc4ff,0xc581c5,0x55ceb4,0xffad58],
  inks:[0x5eafff,0xcc9aff,0x55ffb8,0xffb54d]}
};
for(const p of Object.values(skies)){
 p.bodies=p.bodies.map(pigment);p.inks=p.inks.map(pigment);
}
const modeGL=`
uniform float edition;
#define PAPER (edition < .5)
#define PIXEL (edition > .5 && edition < 1.5)
#define COAST (edition > 1.5 && edition < 2.5)
`;
// The fixed horizon is separate from the star field in world coordinates.
// No note count, text or relation information is baked into the backdrop.
const skyV=`
 varying vec2 skyUV;
 varying float aspect;
 void main(){
  skyUV=uv;
  aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
  gl_Position=vec4(position.xy,1.,1.);
 }`;
const skyF=modeGL+`
 varying vec2 skyUV;
 varying float aspect;
 uniform float clock;
 float grain(vec2 p){
  vec3 a=fract(p.xyx*.1031);
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
 }
 float value(vec2 p){
  vec2 a=floor(p),w=fract(p);w=w*w*(3.-2.*w);
  return mix(mix(grain(a),grain(a+vec2(1.,0.)),w.x),
             mix(grain(a+vec2(0.,1.)),grain(a+1.),w.x),w.y);
 }
 void main(){
  vec2 uv=skyUV;
  vec2 p=(uv-.5)*vec2(aspect,1.);
  vec3 c;
  if(PAPER){
   c=mix(vec3(1.),vec3(.895,.918,.99),smoothstep(.05,.94,length(p)));
  }else if(PIXEL){
   vec2 px=floor(p*196.)/196.;
   float h=px.y+.5;
   c=mix(vec3(.81,.45,.43),vec3(.215,.19,.405),smoothstep(.0,.34,h));
   c=mix(c,vec3(.038,.101,.20),smoothstep(.23,.92,h));
   float ridge=.072+.124*value(vec2(px.x*6.,7.))+.013*grain(vec2(px.x,1.));
   if(h<ridge)c=vec3(.204,.212,.383);
   if(h<.033+.09*value(vec2(px.x*9.,1.)))c=vec3(.09,.161,.275);
   if(h<.04+.045*value(vec2(px.x*10.,2.))+.023*grain(vec2(px.x,3.)))c=vec3(.045,.095,.178);
  }else if(COAST){
   float h=uv.y;
   c=mix(vec3(1.,.675,.426),vec3(1.,.921,.768),smoothstep(.1,.54,h));
   c=mix(c,vec3(.84,.922,.90),smoothstep(.52,1.,h));
   float x=(uv.x-.826)*aspect;
   float d=length(vec2(x,h-.133));
   c+=vec3(.08,.095,.077)*exp(-d*7.);
   c=mix(c,vec3(1.,.978,.78),1.-smoothstep(.059,.061,d));
   if(h<.137+.065*value(vec2(p.x*7.,4.))-.07*uv.x)c=vec3(.78,.478,.373);
   if(h<.122){
    float ripple=value(vec2(x*24.+clock*.19,floor(h*420.)*.9));
    c=mix(vec3(.085,.33,.36),vec3(.46,.675,.61),h/.122)+.04*ripple;
    c+=vec3(.66,.37,.15)*smoothstep(.45,1.,h/.122);
    c=mix(c,vec3(1.,.91,.64),smoothstep(.2,.8,ripple)*exp(-abs(x)*16.));
   }
   if(h<.15*pow(1.-uv.x,6.)+.032*value(vec2(p.x*9.,1.)))c=vec3(.073,.258,.293);
  }else{
   float mist=value(p*3.25)*.59+value(p*7.2)*.28+value(p*15.5)*.13;
   float band=exp(-abs(p.y+.32*p.x+mist*.46-.25)*6.);
   c=vec3(.019,.037,.092)+vec3(.025,.066,.093)*exp(-length(p)*2.6);
   c+=mix(vec3(.07,.35,.44),vec3(.28,.16,.48),smoothstep(-.4,.5,p.x))*band*mist*mist;
  }
  gl_FragColor=vec4(c,1.);
 }`;

const skin=modeGL+vary+noise+`
 void main(){
  vec3 n=normalize(vN);
  float seed=vData.x,spin=seed*43.+clock*(.023+.023*seed);
  vec3 sun=normalize(vec3(-.65,.55,.45));
  float day=dot(n,sun);
  float rim=pow(max(0.,1.-n.z),2.6);
  float strength=vData.y;
  bool large=vData.w>.5;
  vec3 q=vP;
  q.xz=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q.xz;
  vec3 color;
  if(PAPER){
   float grain=.5;
   if(large)grain=terrain(q*4.+seed*77.);
   float diffuse=smoothstep(-.64,1.,day);
   float strata=sin(q.y*42.+grain*8.)*.035;
   color=mix(vTint*.45,vTint*.86+vec3(.23),diffuse);
   color+=vec3((grain-.5)*.19+strata*diffuse+pow(max(day,0.),24.)*.34);
   color=mix(color,vec3(.8,.86,1.),.65*smoothstep(.28,.98,rim));
   color=mix(vec3(.92,.94,1.),color,strength);
  }else if(PIXEL){
   vec3 cell=floor(q*10.)/10.;
   float pigment=field(cell*3.5+seed*41.);
   float level=floor((day+.99)*2.7)/5.;
   vec3 land=mix(vTint,vTint.g>.7?vec3(.086,.45,.72):vTint*.59,step(.50,pigment));
   if(vData.z>.5)land=mix(vTint,vTint*.74,step(.52,fract(cell.y*2.5+.26*pigment)));
   color=land*(.38+.74*level)+vec3(.22,.20,.09)*step(.90,level);
   if(n.z<.29)color=vec3(.045,.082,.16);
   color+=vec3(.2,.14,.04)*step(.81,day);
   color*=strength;
  }else if(COAST){
   float sea=large?terrain(q*3.2+seed*36.):.46;
   float roll=q.y*3.7+sea*1.15;
   float surf=smoothstep(.80,.91,fract(roll));
   vec3 base=mix(vTint,vec3(1.,.83,.55),surf*.42);
   if(vData.z<.5)base=mix(vTint,vec3(1.,.79,.48),smoothstep(.56,.61,sea));
   float shade=smoothstep(-.5,.93,dot(n,vec3(.67,.49,.54)));
   color=base*(.47+.49*shade)+vec3(.17,.09,.04)*shade;
   color+=rim*(vec3(.08,.10,.07)+.39*shade);
   color=mix(vec3(.955,.832,.70),color,strength);
  }else{
   float land=.5;
   if(large)land=terrain(q*3.75+seed*70.);
   float bands=sin(q.y*37.+land*9.)*.16+land;
   vec3 ocean=mix(vTint*.48,vTint*1.2,land);
   vec3 ice=mix(vTint,vec3(.94,.95,1.),smoothstep(.45,.8,bands));
   vec3 albedo=mix(ocean,ice,smoothstep(.47,.53,land));
   if(vData.z>.5)albedo=mix(vTint*.52,mix(vTint,vec3(1.),.72),smoothstep(.2,.9,bands));
   color=albedo*(.11+.98*smoothstep(-.34,1.,day))+.075*vTint+vec3(.08,.15,.38)*rim;
   color+=rim*(vTint+.4)*(.3+.55*smoothstep(-.6,.35,day));
   color+=vec3(.63,.84,1.)*pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),18.)*.35;
   color*=strength;
  }
  gl_FragColor=vec4(color,1.);
 }`;
const cloud=modeGL+vary+noise+`
 void main(){
  vec3 p=vP;float a=vData.x*71.+clock*.081;
  p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
  if(PIXEL)p=floor(p*9.)/9.;
  p.y+=.065*sin(5.*p.x+clock*.07);
  float fog=smoothstep(.55,.74,terrain(p*vec3(4.,9.,4.)+vData.x*90.));
  if(PIXEL)fog=step(.4,fog);
  gl_FragColor=vec4(COAST?vec3(1.,.94,.78):vec3(.91,.97,1.),fog*(PAPER?.31:.82)*vData.y*max(0.,dot(normalize(vN),vec3(-.5,.5,.73))));
 }`;
const rings=modeGL+vary+`
 void main(){
  float r=length(vP.xy);
  float grains=.58+.23*sin(r*139.)+.17*cos(r*64.+vData.x);
  float cut=smoothstep(.0,.024,abs(r-1.56));
  vec3 ink=mix(vTint,vec3(1.),.47);
  float a=grains*cut*.66;
  if(PAPER||COAST){
   ink=PAPER?mix(vTint,vec3(.08,.15,.48),.45):mix(vTint,vec3(.18,.23,.24),.56);
   a=.82*(1.-smoothstep(.03,.065,abs(r-1.49)))+.33*(1.-smoothstep(.02,.05,abs(r-1.78)));
  }else if(PIXEL){
   ink=vec3(1.,.827,.357);
   a=step(.4,fract(r*4.))*step(.19,fract(atan(vP.y,vP.x)*2.6-clock*.07))*.95;
  }
  gl_FragColor=vec4(ink,a*vData.y);
 }`;
const glow=modeGL+vary+`
 void main(){
  float r=length(vP.xy);
  float a=pow(max(0.,1.-r),3.)*1.2+.32*exp(-32.*abs(r-.42));
  if(PAPER||COAST){
   float radius=length(vP.xy+vec2(.06,.10));
   gl_FragColor=vec4(vTint*.35,(1.-smoothstep(.24,.74,radius))*.26*vData.y);
  }else gl_FragColor=vec4(vTint,a*vData.y*(PIXEL?.4:1.));
 }`;

const beamV='attribute float fade;varying float alpha;attribute vec4 tail,head;attribute vec3 tone;varying vec2 coord;varying vec3 ink;varying vec2 spec;'+
'void main(){vec4 a=modelViewMatrix*vec4(tail.xyz,1.);vec4 b=modelViewMatrix*vec4(head.xyz,1.);'+
'coord=uv;ink=tone;alpha=fade;spec=vec2(tail.w,head.w);vec4 p=mix(a,b,uv.x);'+
'vec2 t=(b.xy*a.z-a.xy*b.z);vec2 side=normalize(vec2(t.y,-t.x)+vec2(.00001));'+
'p.xy+=side*position.y*max(1.4,-p.z*.006)*(1.+tail.w*.62);gl_Position=projectionMatrix*p;}';
const beamF=modeGL+`
 varying vec2 coord,spec;
 varying vec3 ink;
 varying float alpha;
 uniform float clock;
 void main(){
  float y=abs(coord.y*2.-1.),x=coord.x;
  float head=fract(clock*(.14+.09*spec.y)+spec.y);
  float pulse=exp(-14.*fract(head-x));
  float shard=max(0.,1.-abs(x-head)*39.-y*1.45);
  float a;
  vec3 pigment=ink;
  if(PAPER||COAST){
   float line=1.-smoothstep(.02,.29,y);
   a=(.65+.19*spec.x+pulse)*line;
   a+=1.-smoothstep(.18,.46,length(vec2((head-x)*22.,y)));
   if(COAST)pigment=mix(ink,vec3(.96,.31,.08),pulse*.87);
  }else if(PIXEL){
   float beat=step(.27,fract(x*13.-clock*.31));
   float box=step(abs(x-head),.022)*step(y,.5);
   a=(.19+.63*beat)*(1.-smoothstep(.11,.34,y))+box;
   pigment=mix(ink,vec3(1.,.85,.4),box);
  }else{
   float energy=.20*exp(-3.2*y)+.86*exp(-16.*y);
   a=(.40+.47*spec.x+pulse)*energy+shard;
   pigment=mix(ink,vec3(1.),min(1.,.72*pulse+shard));
  }
  gl_FragColor=vec4(pigment,alpha*min(1.,a));
 }`;
function random(id){
 let h=2166136261;
 for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x45d9f3b);
 return ((h^(h>>>16))>>>0)/4294967296;
}
const starV=modeGL+`
 varying float k;
 uniform float clock;
 void main(){
  float b=fract(position.x*.424);
  k=(.19+.44*b)*(.91+.09*sin(clock+position.y));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_PointSize=PIXEL?(b>.94?7.:2.):.9+2.1*b*b;
  if(PIXEL||COAST)k*=smoothstep(-.71,-.5,gl_Position.y/gl_Position.w);
 }`;
const starF=modeGL+`
 varying float k;
 void main(){
  vec2 p=abs(gl_PointCoord-.5);
  float dotAlpha=1.-smoothstep(.07,.5,length(p));
  if(PAPER)gl_FragColor=vec4(.27,.29,.27,dotAlpha*k*.47);
  else if(PIXEL)gl_FragColor=vec4(1.,.88,.59,k*step(min(p.x,p.y),.28));
  else if(COAST)gl_FragColor=vec4(1.,.98,.82,k*dotAlpha);
  else gl_FragColor=vec4(.62,.79,1.,k*dotAlpha);
 }`;
export function createSky(scene,total,initial='azure'){
 const group=new T.Group(),clock={value:0};
 group.name="线索 · 星图";scene.add(group);
 const edition={value:0},uniforms={clock,edition};
 let profile;
 const backdrop=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms,vertexShader:skyV,fragmentShader:skyF,depthWrite:false,depthTest:false
 }));
 backdrop.name="天幕";backdrop.renderOrder=-1000;backdrop.frustumCulled=false;
 group.add(backdrop);
 const layers=[],luminous=[];
 function layer(name,base,vs,fs,fields,transparent=true,additive=false,defines={}){
  const geo=new T.InstancedBufferGeometry();
  geo.index=base.index;
  for(const [k,v] of Object.entries(base.attributes))geo.setAttribute(k,v);
  const buffers={};
  for(const [k,size] of Object.entries(fields)){
   const count=name==="关联光束"?375:Math.max(1,total);
   buffers[k]=new T.InstancedBufferAttribute(new Float32Array(count*size),size);
   geo.setAttribute(k,buffers[k]);
  }
  geo.instanceCount=0;
  const mat=new T.ShaderMaterial({uniforms,defines,vertexShader:vs,fragmentShader:fs,
   transparent,depthWrite:!transparent,depthTest:true,side:name==="星环"?T.DoubleSide:T.FrontSide,
   blending:T.NormalBlending});
  if(additive)luminous.push(mat);
  const mesh=new T.Mesh(geo,mat);
  mesh.name=name;mesh.frustumCulled=false;group.add(mesh);
  const obj={reset(){geo.instanceCount=0},write(row){
   const i=geo.instanceCount++;
   for(const k of Object.keys(fields))buffers[k].array.set(row[k],i*fields[k]);
  },commit(){for(const b of Object.values(buffers))b.needsUpdate=true}};
  layers.push(obj);return obj;
 }
 const attrs={centerSize:4,style:4,tint:3},res=total>150?16:40;
 const sphere=layer("地表",new T.SphereGeometry(1,res,res/2),vertex,skin,attrs,false);
 const clouds=layer("云层",new T.SphereGeometry(1.019,res,res/2),vertex,cloud,attrs);
 const orbit=layer("星环",new T.RingGeometry(1.24,1.88,64),vertex,rings,attrs,true,false,{ORBIT:1});
 const halo=layer("大气",new T.PlaneGeometry(2,2),vertex,glow,attrs,true,true,{GLOW:1});
 const beams=layer("关联光束",new T.PlaneGeometry(1,2),beamV,beamF,{tail:4,head:4,tone:3,fade:1},true,true);
 const stars=new T.BufferGeometry(),pos=[];
 for(let i=0;i<3600;i++){
  const t=random(i+"x")*6.283,y=random(i+"y")*2-1,r=1800+random("d"+i)*6800,q=Math.sqrt(1-y*y);
  pos.push(r*q*Math.cos(t),r*y,r*q*Math.sin(t));
 }
 stars.setAttribute("position",new T.Float32BufferAttribute(pos,3));
 const light=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
  vertexShader:starV,fragmentShader:starF});
 const background=new T.Points(stars,light);background.name="恒星";group.add(background);
 luminous.push(light);
 function setTheme(name){
  const next=Object.hasOwn(skies,name)?skies[name]:skies.azure;
  if(next!==profile){
   profile=next;
   edition.value=next.mode;
   const dark=next.mode===1||next.mode===3;
   for(const mat of luminous)mat.blending=dark?T.AdditiveBlending:T.NormalBlending;
  }
  return profile;
 }
 setTheme(initial);
 function update(items,lines,lead,edge,pixels=()=>36){
  const palette=profile.bodies;
  layers.forEach(l=>l.reset());
  const map=new Map(items.map(d=>[d.ref,d]));
  const chosen=items.find(d=>d.ref===lead);
  // Screen-space detail budget. At high density only the focus can animate.
  const budget=items.length>90?1:items.length>30?2:3;
  const weather=new Set(chosen?[chosen]:[]);
  const rings=new Set(chosen?[chosen]:[]);
  const ranked=items.filter(d=>d.core||d.ref.type==="work")
    .map(d=>({d,px:pixels(d)})).sort((a,b)=>b.px-a.px);
  for(const {d,px} of ranked){
   if(px>=32&&d.core&&weather.size<budget&&items.length<=90)weather.add(d);
   if(px>=25&&rings.size<(items.length>90?2:5))rings.add(d);
  }
  for(const d of items){
   const s=random(d.id),focus=lead===d.ref,work=d.ref.type==="work",size=pixels(d);
   const tint=work?palette[6]:d.core?palette[1]:palette[Math.floor(s*6)];
   const row={centerSize:[d.x,d.y,d.z,d.radius],tint,
    style:[s,!lead||focus||lead.near.has(d.ref)?1:.54,(work||s>.64)?1:0,focus||size>12?1:0]};
   sphere.write(row);
   if(size>8||focus)halo.write(row);
   if(weather.has(d))clouds.write(row);
   if(rings.has(d))orbit.write(row);
  }
  for(const line of lines){
   let a=map.get(line.a),b=map.get(line.b);
   if(!a||!b)continue;
   const rels=line.a.near.get(line.b),rel=rels.find(e=>e===edge)||rels.find(e=>e.role.target)||rels[0];
   if(edge&&!rels.includes(edge))continue;
   const lit=lead===line.a||lead===line.b;
   if(rel.role.target===line.a.id)[a,b]=[b,a];
   const color=profile.inks[rel.relation==="solves"?2:rel.relation==="replaces"?3:rel.role.ai?1:0];
   const gain=lit?1:lead?.19:total>140?.43:.76;
   beams.write({tail:[a.x,a.y,a.z,lit?1:0],head:[b.x,b.y,b.z,random(a.id+"/"+b.id)],tone:color,fade:[gain]});
  }
  layers.forEach(l=>l.commit());
 }
 return {setTheme,update,time:t=>clock.value=t,dispose(){
  group.removeFromParent();
  for(const m of group.children){m.geometry.dispose();m.material.dispose()}
  group.clear();
 }};
}
