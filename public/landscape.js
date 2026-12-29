// One triangle paints the scenery. No skybox textures or postprocessing passes.
export const landscapeV=`
out vec2 v;
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 v=p;gl_Position=vec4(p*2.-1.,.99999,1.);
}`
export const landscapeF=`
in vec2 v;
float hash(vec2 p){
 vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float hill(float x,float seed){
 return .65*noise(vec2(x*4.,seed))+.25*noise(vec2(x*12.,seed+1.))+.1*noise(vec2(x*45.,seed));
}
float ridges(float x,float seed){
 return .8*abs(fract(x*2.+seed)-.5)+.25*noise(vec2(x*9.,seed))+.07*noise(vec2(x*57.,seed));
}
float forest(float x,float seed){
 float s=x*66.+seed;
 return (.012+.038*hash(vec2(floor(s),seed)))*(1.-abs(fract(s)-.5)*1.8);
}
float cloud(vec2 p, float seed){
 float n=hill(p.x,seed);
 float low=.024*floor(3.*noise(vec2(p.x*4.,seed)))-.01;
 float high=.18*pow(max(0.,n-.305),1.29)+.018;
 return p.y>low&&p.y<high&&n>.31?1.:0.;
}
vec3 sunny(vec2 p,float ratio){
 float res=clamp(screen.y/4.3,158.,290.);
 vec2 grid=floor(vec2(p.x,v.y)*res)/res;
 float x=grid.x+.014*look.x,h=grid.y;
 vec3 c=mix(vec3(1.,.97,.766),vec3(.63,.894,1.),smoothstep(.12,.74,h));
 c=mix(c,vec3(.433,.771,.988),smoothstep(.58,1.08,h)*.85);
 vec2 sun=vec2(x-.299*ratio,h-.824);
 float d=length(sun);
 c+=vec3(.217,.086,.011)*exp(-d*9.);
 if(d<.061)c=vec3(1.,.984,.77);
 if(d<.047)c=mix(vec3(1.,.91,.325),vec3(1.,.993,.735),smoothstep(-.055,.04,sun.y));
 if(h>.26){
  float wander=floor(clock*.61)*.004;
  vec2 sky=vec2(x+wander+.023*look.x,h);
  if(h>.67){
   float a=cloud(vec2(sky.x*1.27+.14,h-.779),4.)+cloud(vec2(sky.x*.7+.5,h-.9),13.);
   float b=cloud(vec2(sky.x*1.27+.14,h-.798),4.)+cloud(vec2(sky.x*.7+.5,h-.918),13.);
   c=mix(c,vec3(.79,.929,1.),.67*min(1.,a));c=mix(c,vec3(1.,1.,.971),.76*min(1.,b));
  }
  float whisper=cloud(vec2(x*1.5-wander,h-.336),9.)+cloud(vec2(x*1.7-wander,h-.558),3.);
  c=mix(c,vec3(1.),.42*min(1.,whisper));
 }
 if(h<.32){
  float y=.052+hill(x+.011*look.x,2.1)*.224;
  if(h<y)c=mix(vec3(.53,.792,.824),vec3(.73,.894,.864),smoothstep(.06,.2,h));
  x+=.026*look.x;
  y=.022+hill(x-.85,8.)*.175;
  if(h<y)c=mix(vec3(.232,.653,.647),vec3(.466,.763,.69),h*6.8);
  float line=-.025+.122*hill(x+.05*look.x,1.)+.062*abs(2.*v.x-1.);
  if(h<line+.025)c=vec3(.44,.71,.325);
  if(h<line+.022)c=vec3(.21,.59,.333);
  line+=.015*noise(grid*51.);
  if(h<line+forest(x*1.26,29.)-.018)c=vec3(.082,.458,.327);
  if(h<line+forest(x,9.)-.044)c=vec3(.061,.346,.293);
  if(h<line-.05)c=mix(vec3(.36,.621,.17),vec3(.659,.802,.222),step(.66,hash(grid)));
 }
 float seed=hash(floor(grid*screen.y*.14));
 if(seed>.996&&fract(grid.x*res/5.)<.2&&fract(grid.y*res/5.)<.2)c+=vec3(.14,.11,.03)*(.67+.33*sin(clock*1.4+seed*382.));
 return c;
}
vec3 shore(vec2 p,float ratio){
 float horizon=clamp(1.-128./screen.y,.829,.904)+.008*(look.y-.34);
 float h=v.y-horizon,x=p.x+.022*look.x;
 float s=x-ratio*.18,ds=length(vec2(s,h-.04));
 vec3 cream=vec3(1.,.928,.757),peach=vec3(1.,.644,.414);
 vec3 c;
 if(h>=0.){
  c=mix(peach,cream,smoothstep(.005,.174,h));
  c=mix(c,vec3(.47,.812,.871),smoothstep(.072,.30,h)*.75);
  float clouds=noise(vec2(x*5.+clock*.005,h*27.))*.85+noise(vec2(x*16.,h*78.))*.18;
  c=mix(c,vec3(1.,.964,.84),smoothstep(.49,.72,clouds)*.63);
  c+=vec3(.24,.123,.046)*exp(-ds*7.);
  c=mix(c,vec3(1.,1.,.834),1.-smoothstep(.063,.064,ds));
  float ridge=hill(x*1.11,4.4)*.109-.015-.067*exp(-abs(s)*11.);
  if(h<ridge)c=mix(vec3(.755,.411,.356),vec3(.966,.661,.459),.38+3.7*h);
  float cap=.167*pow(abs(v.x*2.-1.),4.)+.091*hill(x,8.)-.081;
  if(h<cap)c=mix(vec3(.24,.408,.439),vec3(.532,.61,.549),min(1.,h*7.));
  if(h<cap-.04)c=vec3(.098,.318,.36);
 }else{
  float z=-h;
  float row=1./(z+.18);
  float line=floor(row*148.);
  float w=noise(vec2(s*row*24.+clock*.19,line))*.71+noise(vec2(s*row*42.-clock*.413,line*.747))*.29;
  vec3 water=mix(vec3(.19,.616,.626),vec3(.616,.851,.782),smoothstep(0.,.64,z));
  water=mix(water,vec3(.08,.46,.494),smoothstep(.55,.96,z+.07*w));
  c=mix(vec3(1.,.755,.52),water,smoothstep(.0,.196,z+.022*w));
  float gleam=exp(-abs(s)*10./(.37+z*.964))*(1.-smoothstep(.09,.83,z)*.79);
  c=mix(c,vec3(1.,.945,.72),min(.86,gleam*(.56+1.26*smoothstep(.535,.78,w))));
  c+=vec3(.083,.095,.082)*(w-.39)+vec3(.67,.61,.43)*(smoothstep(.74,.864,w)*(.112+gleam*.81));
  float foam=abs(sin(row*25.+.54*sin(x*16.+clock*.39)));
  c+=vec3(.056,.067,.058)*(1.-smoothstep(.0,.08,foam))*smoothstep(.48,.68,w);
  float point=.093*hill(x,2.)+.249*pow(abs(v.x*2.-1.),16.)-.201;
  if(z<point)c=mix(vec3(.046,.237,.275),vec3(.292,.447,.394),max(.0,point-z)*5.);
  if(z<point-.05)c=vec3(.042,.19,.235);
 }
 return c;
}
float stars(vec2 p,float scale,float level){
 vec2 c=p*scale,fr=fract(c)-.5;
 vec2 id=floor(c);
 float f=hash(id);
 vec2 off=vec2(hash(id+.3),hash(id+.71))-.5;
 float r=length(fr-off*.73);
 float k=smoothstep(level,1.,f)*(.72+.28*cos(f*675.+clock*.55));
 return k*(1.-smoothstep(.012,.05,r));
}
vec3 nebula(vec2 p){
 vec2 z=p+look*.049;
 vec3 c=mix(vec3(.017,.036,.106),vec3(.021,.087,.15),1.-smoothstep(.01,.839,length(z)));
 float n=.62*noise(z*3.4)+.24*noise(z*7.4)+.11*noise(z*13.21)+.06*noise(z*37.);
 float band=exp(-abs(z.y-.38*z.x+.62*n-.28)*6.);
 c+=mix(vec3(.102,.50,.715),vec3(.474,.22,.639),smoothstep(-.52,.488,z.x))*band*pow(n,2.52)*.8;
 c+=vec3(.092,.18,.25)*pow(n,3.)*(1.-band);
 c+=vec3(.94,.949,1.)*stars(p+look*.145,42.,.805);
 c+=vec3(.696,.817,1.)*stars(z,81.,.926);
 return c;
}
vec3 studio(vec2 p){
 vec2 g=p-vec2(.0,.16);
 vec3 c=mix(vec3(.997,.998,1.),vec3(.872,.914,.997),clamp(.18+length(g)*.79,0.,1.));
 c+=vec3(.024,.027,.02)*exp(-length(p-vec2(-.45,.21))*3.);
 vec2 uv=vec2(g.x+.035*look.x,g.y*1.36+.026*look.y)/(1.41-g.y);
 vec2 dt=abs(fract(uv*12.+.5)-.5)/max(fwidth(uv*12.),vec2(.0001));
 float grid=1.-smoothstep(.2,.85,min(dt.x,dt.y));
 float dots=1.-smoothstep(.9,2.,length(dt));
 float fade=(1.-smoothstep(.23,.58,p.y))*(.84-.74*smoothstep(.54,1.,length(p)));
 c-=vec3(.18,.12,.075)*fade*(grid*.33+dots*.64);
 return c;
}
void main(){
 float ratio=screen.x/screen.y;
 vec2 p=(v-.5)*vec2(ratio,1.);
 vec3 col;
 if(mode==1)col=sunny(p,ratio);
 else if(mode==2)col=shore(p,ratio);
 else if(mode==3)col=nebula(p);
 else col=studio(p);
 fragColor=vec4(col,1.);
}`
