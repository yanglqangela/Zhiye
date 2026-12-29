// No material texture maps. Each instance carries position, size, variant and a small finish palette.
export const header=`#version 300 es
precision highp float;
precision highp int;
uniform int mode;
uniform float clock;
uniform vec2 screen,look;
uniform mat4 view,projection;
uniform float distance0,density,movement;
`
export const meshV=`
layout(location=0) in vec4 shape;
layout(location=1) in vec4 pigment;
layout(location=2) in vec4 centre;
layout(location=3) in vec4 detail;
layout(location=4) in vec4 color;
out vec3 albedo,world,eye,model;
flat out float finish;
flat out float intensity;
flat out float seed;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void main(){
 vec3 p=shape.xyz/8192.;
 int component=int(shape.w);
 seed=detail.x;
 intensity=detail.y;
 float phase=seed*6.28318;
 float time=clock*(.86+seed*.28);
 float drift=sin(time*.90+phase)*movement;
 if(component==1){
   vec2 hub=vec2(.03,.90);
   p.xy=rot(-time*1.16+.585)*(p.xy-hub)+hub;
 }
 if(component==2)p.xy=rot(.16*drift-.10)*(p.xy-vec2(0.,.32))+vec2(0.,.32);
 if(component==3)p.xz=rot(time*1.87)*p.xz;
 if(component==4){p.xz=rot(time*.61+phase)*p.xz;p.xy=rot(phase+.46)*p.xy;}
 if(component==5){p.yz=rot(time*-.43+phase)*p.yz;p.xy=rot(-time*.32)*p.xy;}
 if(component==6)p.z+=.115*sin(time*3.+phase)*movement;
 if(component==7){p.xy=rot(phase+time*.157)*p.xy;p.xz=rot(.40)*p.xz;}
 if(component==8)p.xz=rot(time*.593+phase)*p.xz;
 if(component==9){p.x+=.06*drift;p.y+=.042*drift;}
 model=p;
 if(mode==2&&detail.w<1.7)p.xy=rot(drift*.065)*p.xy;
 if(mode==0&&detail.w<1.7)p.yz=rot(-.257+.12*drift)*p.yz;
 p.xz=rot(detail.z+(mode==3?.21:.09)*drift)*p.xz;
 p.y+=drift*(mode==1?.057:.052);
 world=centre.xyz+p*centre.w;
 eye=(view*vec4(world,1.)).xyz;
 gl_Position=projection*vec4(eye,1.);
 finish=floor(pigment.a*255.+.5);
 vec3 rgb=pigment.rgb;
 if(finish==3.||finish==5.)rgb*=color.rgb;
 albedo=rgb;
}`
export const meshF=`
in vec3 albedo,world,eye,model;
flat in float finish,intensity,seed;
void main(){
 vec3 dx=dFdx(eye),dy=dFdy(eye);
 vec3 N=normalize(cross(dx,dy));
 vec3 V=normalize(-eye);
 vec3 L=normalize(vec3(-.53,.796,.50));
 if(mode==2)L=normalize(vec3(.63,.94,.056));
 float ndl=dot(N,L);
 float rim=pow(max(0.,1.-abs(dot(N,V))),2.55);
 float depth=clamp((-eye.z/distance0-.62)*1.08,0.,1.);
 float spec=pow(max(0.,dot(N,normalize(L+V))),27.);
 float sky=clamp(N.y*.47+.615,0.,1.);
 vec3 light=vec3(.966,1.,1.);
 vec3 color=albedo;
 if(mode==1){
    float level=floor((ndl+1.)*3.1)/6.;
    color=albedo*(vec3(.536,.521,.618)+vec3(.678,.608,.476)*level);
    color+=vec3(.096,.089,.019)*step(.7,level);
    // Soft ambient shadow at the base of a tree or building. Quantise
    // the grass grain separately from the vertical sandstone seams.
    vec2 tile=floor(model.xz*13.);
    float tileTone=fract(dot(tile,vec2(.7143,.3342)));
    if(model.y>.065&&model.y<.183&&albedo.g>albedo.r)
     color*=.786+.106*tileTone+.17*smoothstep(.18,.79,length(model.xz));
    if(model.y<.02)color*=.824+.145*step(.61,fract(floor(model.y*7.)*.445+floor(model.x*7.+model.z*5.)*.321))+.09*sky;
    color+=vec3(.08,.072,.044)*rim;
    light=vec3(.72,.885,.986);
 }else if(mode==2){
    color=albedo*(vec3(.536,.587,.65)+sky*vec3(.36,.28,.193)+vec3(.516,.385,.24)*max(0.,ndl));
    color+=vec3(.17,.092,.031)*rim+vec3(.136,.113,.09)*spec;
    color+=.108*vec3(.06,.68,.95)*smoothstep(-.83,.21,-N.y);
    color*=.79+.21*smoothstep(-.301,.11,model.y);
    light=vec3(.90,.905,.773);
 }else if(mode==3){
    float gloss=pow(max(0.,dot(N,normalize(vec3(-.61,.63,.351)))),9.);
    vec3 reflected=reflect(-V,N);
    float a=reflected.y*.51+reflected.x*.27;
    color=albedo*(.43+.2*sky+.58*max(0.,ndl))+gloss*vec3(.49,.74,1.)+vec3(.18,.41,.55)*rim;
    if(finish==4.)color=albedo*(.53+.52*sky+.56*cos(13.*a+.13))+.132*rim+.21*spec+.051;
    if(finish==5.){
      float ref=.48+.3*sin(dot(N,vec3(7.11,4.7,5.1))+seed*4.);
      color=albedo*(.31+ref+.40*max(ndl,.0))+rim*vec3(.35,.63,.71)+spec*vec3(.69,.90,.96);
      color+=albedo*.25*step(.04,N.y);
      float gleam=pow(.5+.5*cos(15.*a+seed*7.),8.);
      color+=vec3(.31,.35,.59)*gleam+vec3(.02,.073,.124)*(1.-sky);
    }
    light=vec3(.064,.137,.223);
 }else{
    vec3 low=vec3(.447,.555,.739),high=vec3(1.063,1.072,1.101);
    color=albedo*mix(low,high,smoothstep(-.75,.786,ndl));
    color+=vec3(.14,.19,.25)*rim+spec*.10;
    color*=.88+.12*smoothstep(-.24,.33,model.y);
    light=vec3(.796,.861,.99);
 }
 if(finish==1.)color=albedo*(1.03+.09*cos(clock*2.04+seed*6.28)*movement)+vec3(.105,.11,.102);
 color=mix(light,color,intensity*(1.-depth*(mode==3?.30:.285)));
 fragColor=vec4(color,1.);
}`
// A quadratic path in world coordinates, shared by the cylinder, glints and labels.
// No per-frame buffers. A strip wraps each ring and repeats the seam at the next.
export const trailV=`
layout(location=0) in vec4 src;
layout(location=1) in vec4 dst;
layout(location=2) in vec4 ink;
layout(location=3) in vec4 curve;
uniform int passKind;
uniform float segments;
out vec3 normalEye, viewPoint;
out vec2 local;
flat out vec4 tone;
flat out vec3 profile;
out vec2 facet;
flat out float span;
const float TAU=6.2831853;
vec3 pointAt(float t){return mix(src.xyz,dst.xyz,t)+curve.xyz*(4.*t*(1.-t));}
void main(){
 float seed=dst.w;
 float head=fract(clock*(.119+.067*seed)+seed);
 if(curve.w<.5)head=.5-.485*cos(head*TAU);
 float lead=src.w;
 float i=float(gl_VertexID/2);
 float j=mod(float(gl_VertexID),2.);
 bool halo=passKind==1;
 bool bead=passKind==2;
 bool wire=passKind==0;
 float t=bead?head:(wire?(floor(i/7.)+j)/segments:i/segments);
 vec3 pos=pointAt(t);
 vec3 D=dst.xyz-src.xyz;
 vec3 tangent=normalize(D+curve.xyz*(4.-8.*t)+vec3(.00001));
 vec3 ortho=cross(D,curve.xyz);
 if(dot(ortho,ortho)<.0001)ortho=cross(tangent,abs(tangent.y)>.9?vec3(0.,0.,1.):vec3(0.,1.,0.));
 ortho=normalize(ortho);
 vec3 up=normalize(cross(tangent,ortho));
 mat3 eyeSpace=mat3(view);
 vec3 eye=(view*vec4(pos,1.)).xyz;
 float units=2.*max(1.,-eye.z)/(screen.y*projection[1][1]);
 float nearGain=clamp(distance0/max(1.,-eye.z),.48,2.5);
 float factor=clamp(screen.y/745.,.70,1.36);
 // Radius follows the actual eye-space depth along each cable. The very
 // thinnest distant links retain a readable silhouette at 1x pixel density.
 float depthScale=clamp(nearGain*nearGain*.64+nearGain*.36,.43,1.94);
 float gauge=mode==1?2.03:mode==3?1.81:mode==2?1.94:1.68;
 span=length(D);
 float attenuation=passKind==3?.56:mix(1.,.66,density*(1.-lead));
 float r=units*factor*max(.71,gauge*depthScale)*attenuation*(1.+lead*.34);
 facet=vec2(0.);
 float side=j*2.-1.;
 local=vec2(t,side);
 if(wire){
   float a=mod(i,7.)*(TAU/6.);
   facet=vec2(cos(a),sin(a));
   normalEye=eyeSpace*(up*facet.x+ortho*facet.y);
   eye+=normalEye*r;
 }else if(bead){
   // An actual moving jewel with a solid front and back, not a sprite.
   float lat=(floor(i/9.)+j)*TAU/10.;
   float a=mod(i,9.)*TAU/8.;
   vec3 n=cos(lat)*tangent+sin(lat)*(up*cos(a)+ortho*sin(a));
   normalEye=eyeSpace*n;
   float size=mix(2.14,2.48,lead)*smoothstep(0.,.085,min(t,1.-t));
   eye+=normalEye*r*size;
 }else{
   vec3 v=eyeSpace*tangent;
   vec2 w=normalize(vec2(-v.y*eye.z+eye.y*v.z,v.x*eye.z-eye.x*v.z)+vec2(.00001));
   normalEye=vec3(0.,0.,1.);
   float width=halo?(mode==3?6.4:3.4):2.;
   eye.xy+=w*side*r*width;
 }
 viewPoint=eye;
 gl_Position=projection*vec4(eye,1.);
 tone=ink;
 profile=vec3(lead,head,seed);
}`
export const trailF=`
in vec3 normalEye,viewPoint;
in vec2 local;
flat in vec4 tone;
flat in vec3 profile;
in vec2 facet;
flat in float span;
uniform int passKind;
const float TAU=6.2831853;
void main(){
 float q=local.x,y=abs(local.y),gap=abs(profile.y-q);
 float forward=exp(-gap*39.);
 float depth=clamp((-viewPoint.z/distance0-.72)*.89,0.,1.);
 float fade=1.-depth*.71;
 vec3 N=normalize(normalEye);
 float lambert=dot(N,normalize(vec3(-.53,.77,.79)))*.5+.5;
 vec3 glint=mode==1?vec3(1.,.81,.18):mode==2?vec3(1.,.84,.45):mode==3?vec3(.89,1.,1.):vec3(.24,.52,1.);
 float spec=pow(max(0.,dot(normalize(vec3(-.37,.51,.90)),N)),16.);
 float a=tone.a*fade;
 vec3 c=tone.rgb;
 if(passKind==1){
   // Translucent skirt. The tube and moving jewel already wrote depth.
   float glow=exp(-4.0*y)*(mode==3?.32:.12);
   float spark=exp(-gap*58.-y*y*5.);
   if(mode==2)glow+=.10*exp(-16.*abs(y-.51));
   c=mix(mode==2?vec3(1.,.97,.85):c,glint,spark);
   a*=glow+spark*.79;
 }else if(passKind==2){
   c=glint*(.51+.73*lambert)+vec3(.46,.5,.55)*spec;
   if(mode==3)c+=.33;
   a=min(1.,a*1.75);
 }else if(passKind==3){
   a*=1.-smoothstep(.11,.55,y);
   c+=forward*.46;
 }else{
   // The highlight follows the round cross-section, including when
   // tilted edge on. Projected depth also separates crossing cables.
   vec3 eyeDir=normalize(-viewPoint);
   float facing=clamp(dot(N,eyeDir),.0,1.);
   float rim=pow(1.-facing,2.);
   float shine=pow(max(0.,dot(N,normalize(eyeDir+vec3(-.29,.83,.23)))),7.);
   float shade=.24+.84*lambert;
   float phi=atan(facet.y,facet.x+.000001);
   float pitch=q*clamp(span*.07,5.,29.)*TAU;
   float filament=.5+.5*cos(phi*2.+pitch);
   float core=exp(-gap*16.);
   float band=smoothstep(.77,.975,cos(pitch*.36));
   if(mode==3){
     // Light transported through a dark glass sleeve.
     c*=.22+.45*lambert+.18*filament;
     c+=tone.rgb*(.43*rim+.18*facing+core*.38);
     c+=vec3(.33,.53,.70)*(shine*.83+spec*.45)+forward*.52;
   }else if(mode==2){
     c=mix(c,vec3(.60,.95,.94),.10+.26*filament);
     c=c*shade+vec3(.50,.81,.91)*shine+glint*(.21*band+.35*core);
   }else if(mode==1){
     c=mix(c,vec3(.93,.63,.18),.58*band);
     c=c*shade*(.84+.16*filament)+vec3(.97,.94,.67)*(.13*spec+.37*shine+.46*core);
   }else{
     c=c*(.46+.65*lambert)+vec3(.68,.83,1.)*(.30*shine+.19*filament)+forward*.18;
   }
   c*=.87+.13*facing;
   a=min(1.,a*1.22);
 }
 fragColor=vec4(c,min(a,1.));
}`
export const auraV=`
layout(location=2) in vec4 centre;
layout(location=3) in vec4 detail;
layout(location=4) in vec4 color;
out vec2 uv;
flat out vec4 tone;
flat out vec2 kind;
void main(){
 vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID/2))*2.-1.;
 uv=p;tone=vec4(color.rgb,detail.y);kind=vec2(detail.w,color.w);
 vec4 mid=view*vec4(centre.xyz,1.);
 vec2 size=mode==3?vec2(1.97):mode==2?vec2(1.39,.432):mode==1?vec2(1.18,.352):vec2(1.267,.553);
 float base=mode==3?0.:mode==1?-.82:mode==2?-.371:-.687;
 mid.xy+=centre.w*(p*size+vec2(0.,base));
 mid.z-=.44*centre.w;
 gl_Position=projection*mid;
}`
export const auraF=`
in vec2 uv;
flat in vec4 tone;
flat in vec2 kind;
void main(){
 float r=length(uv);
 float falloff=pow(max(0.,1.-r),2.33);
 float light=kind.y;
 vec3 c;
 float a;
 if(mode==3){
   c=tone.rgb;a=falloff*(.84+light);
   a+=.076*exp(-22.*abs(r-.35));
 }else if(mode==2){
   c=vec3(.035,.29,.378);a=falloff*.6;
   float moving=fract(r*2.5-clock*.35);
   if(r>.205&&moving<.27){c=vec3(1.,.99,.874);a=.56*(1.-r);}
 }else if(mode==1){c=vec3(.078,.25,.41);a=.247*falloff;}
 else {c=vec3(.121,.234,.53);a=.239*pow(max(0.,1.-r),1.875);}
 fragColor=vec4(c,a*tone.a);
}`
