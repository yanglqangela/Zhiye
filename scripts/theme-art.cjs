"use strict";
// Rebuild the two local theme plates. node scripts/theme-art.cjs
// Art is compiled into the shared stylesheet for the self-contained gallery.
const sharp=require("sharp"),fs=require("node:fs"),path=require("node:path");
const W=1440,H=480;
function random(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}
const svg=body=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 720 240">${body}</svg>`);
const linear=(name,colors,dir='x1="0" y1="0" x2="0.2" y2="1"')=>
 `<linearGradient id="${name}" ${dir}>${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="#${c}"/>`).join("")}</linearGradient>`;
const group=(t,body,attrs="")=>`<g transform="${t}" ${attrs}>${body}</g>`;
const curve=(d,stroke,sw=1,opacity=1,fill="none")=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}"/>`;
const dot=(x,y,r,c,o=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${o}"/>`;
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
// A panoramic linocut. The sea reflects the same sun at every resolution.
function coast(){
 const rand=random(792);
 const fill=(d,c,o=1)=>curve(d,"none",0,o,c);
 const shape=(x,y,k,d,c)=>group(`translate(${x} ${y}) scale(${k})`,fill(d,c));
 const defs=linear("sky",["ef8771","ffa875","ffc576","ffdf9c"],'x2="0" y2="1"')+
  linear("sea",["e3a16f","589597","196576","0b4558"],'x2="0" y2="1"')+
  linear("sun",["fffac7","ffef9a","ffbb65"],'x2="0" y2="1"')+
  linear("wash",["ffdfbb","ffd39f","ffc38f"],'x2="0" y2="1"');
 const cloud="M-98 0Q-82 -2 -51 -3Q-40 -6 -28 -5Q-20 -10 -7 -8Q-2 -15 16 -12Q25 -11 30 -7Q53 -10 60 -4L95 -1Z";
 const sky=fill("M0 0H720V158H0Z","url(#sky)")+
  dot(433,105,109,"#fff1a4",.11)+dot(433,105,86,"#fff196",.20)+dot(433,105,65,"url(#sun)")+
  shape(305,51,.86,cloud,"#ffde98")+shape(677,35,.9,cloud,"#ffc992")+
  shape(184,85,1.42,cloud,"#ffe2a8")+shape(518,101,.7,cloud,"#ffe4a1")+
  fill("M291 69L457 67 401 65Z M380 90H212L353 88Z M420 116L567 113H626Z M506 60L637 59L575 57Z","#ffe89e",.82)+
  fill("M0 82L100 94 155 77 198 91 215 99 247 102 271 93 295 102 318 111 352 117 396 137 427 141 455 144H0Z","#de8764")+
  fill("M443 145L488 136 504 133 530 122 560 119 583 108 627 111 676 87 694 90 720 82V146Z","#d98160")+
  fill("M0 65Q109 65 149 91L187 101 212 100 233 115 268 119 290 131 335 140 351 146H0Z","#975864")+
  fill("M0 112L138 102 206 128 243 132 278 146H0Z","#4c5666");
 const sea=fill("M0 144H720V240H0Z","url(#sea)")+
  fill("M361 144H505L458 165 493 188 428 240H360L405 207 387 180Z","#ffbc73",.22)+
  repeat(275,()=>{const a=rand(),y=145+94*a,x=100+rand()*620;
    return fill(`M${x} ${y}l${rand()*60+3} -0.9 l-23 ${a*2+.8}Z`,rand()>.42?"#fae9ba":"#175567",.08+rand()*.3)})+
  repeat(165,()=>{const a=rand(),y=144+96*a,x=433+(rand()+rand()-1)*(50+a*39)-10;
    return fill(`M${x} ${y}l${4+rand()*26} -0.5 l-5 ${.5+rand()*2}Z`,rand()>.44?"#ffdd76":"#fff8be",.35+rand()*.6)})+
  curve("M276 144H548","#fff2ac",1.4);
 const hull=group("translate(316 175)",
  fill("M0 0L-24 -1Q-6 -24 1 -49Z","#ffefd0")+
  fill("M4 -38Q10 -27 17 -2H4Z","#ed7750")+
  curve("M2 -51V4","#2a4554",1)+fill("M-25 2L21 1 14 7 -16 7Z","#153d4c")+
  fill("M-25 8H16L-11 11 8 13 -17 15 8 19 -8 18 -14 27Z","#fff0ce",.58)+
  curve("M-40 7h74m-63 4h30m-49 5h55","#fff6d2",.86));
 const birds=[[300,29,.7,-12],[341,73,.89,12],[367,54,.6,5],[517,56,.5,-6],[498,44,.37,7],[260,56,.37,-18]];
 const flock=birds.map(([x,y,s,a])=>group(`translate(${x} ${y}) rotate(${a}) scale(${s})`,
  fill("M-17 -5Q-5 -7 0 0Q6 -8 16 -8Q3 -3 0 5Q-6 -2 -17 -5Z","#1d4550"))).join("");
 const cape=fill("M720 103L688 115 664 111 644 128 595 130 563 140 536 155 493 161 467 167 720 170Z","#356272")+
  fill("M720 117L683 122 658 136 620 137 581 144 573 157 552 166 528 170 519 180 498 184 482 192H720Z","#164758")+
  fill("M720 117Q666 141 627 135L602 140 582 143 574 153 589 145 618 141 664 140 669 133Z","#e5a05f")+
  fill("M528 170L550 166 531 175 524 181 504 184Z M562 179L582 151 595 146 581 173Z M613 155L620 150 600 183 585 184Z","#367579")+
  curve("M466 192L578 195 525 199 646 202M487 186h29M491 170h22","#ffe7ac",1.2);
 const pine=(x,y,k)=>shape(x,y,k,"M0 0Q-6 -4 -2 -21L1 -32Q8 -2 3 -3L3 0Z","#103946");
 const tower=group("translate(605 137)",
  fill("M-16 1L-9 -63H10L17 1Z","#fff2c8")+
  fill("M2 -63H10L17 1H3Z","#be725a")+
  fill("M-11 -52H11L13 -39H-12Z M-13 -29H13L15 -17H-14Z","#dc462b")+
  fill("M2 -52H11L13 -39H2Z M2 -29H13L15 -17H2Z","#903f37")+
  fill("M-3 0V-10Q0 -14 4 -10V0Z M-2 -35H1V-31H-2Z M-2 -59H1V-55H-2Z M-14 -68H14L10 -62H-10Z M-10 -69V-82H10V-69Z M-13 -82Q-3 -96 0 -92Q5 -93 13 -82Z","#143946")+
  fill("M-7 -81H-2V-71H-7Z M0 -81H6V-71H0Z","#ffda75")+
  curve("M0 -98V-88M-14 -67V-74H14V-68M-5 -74V-67M6 -74V-67","#123947",1.1)+
  dot(0,-98,1.7,"#143946")+dot(-5,-76,4,"#fffdbb")+
  fill("M-6 -78L-144 -94V-61L-6 -74Z","#fff5bb",.27)+
  fill("M14 0V-19L25 -29 L41 -14V1Z","#ffe6b7")+
  fill("M25 -29L43 -27 58 -14H37Z","#cf572f")+
  fill("M37 -14H57V0H37Z M22 -12H28V-2H22Z","#183f45"));
 const land=fill("M720 142Q684 178 651 186L575 210 545 205 514 218 465 223 440 240H720Z","#113746")+
  fill("M720 156L641 191 591 219 631 215 656 192Z M491 227L548 206 520 221Z","#2a6571")+
  fill("M0 134L83 141 136 160 166 164 181 174 237 187 271 209 309 216 338 240H0Z","#225461")+
  fill("M0 151L139 175 166 177 187 183 230 195 270 223 297 225 311 240H0Z","#133347")+
  repeat(22,i=>pine(660+i*3.1,139-i*.75,.4+rand()*1.33))+
  repeat(30,i=>pine(91+i*4.1,159+i*1.45,.25+rand()*.89))+
  repeat(48,i=>pine(579+i*3,230-i*1.2,.25+rand()*1.22));
 return svg(`<defs>${defs}</defs>${sky}${sea}${flock}${hull}${cape}${tower}${land}`);
}

// A lit sphere with a small icy moon, viewed through a chart of orbital paths.
function observatory(){
 const r=random(56091),buf=Buffer.alloc(W*H*3),terrain=Array.from({length:256*256},()=>r());
 const blend=(a,b,t)=>a+(b-a)*t,smooth=f=>f*f*(3-2*f),clamp=v=>Math.max(0,Math.min(v,1));
 function noise(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),u=smooth(x-ix),v=smooth(y-iy);
  const at=(a,b)=>terrain[(a&255)+((b&255)<<8)];
  return blend(blend(at(ix,iy),at(ix+1,iy),u),blend(at(ix,iy+1),at(ix+1,iy+1),u),v);
 }
 function field(x,y){
  return noise(x,y)*.5+noise(x*2,y*2)*.25+noise(x*4,y*4)*.14+
    noise(x*8,y*8)*.07+noise(x*16,y*16)*.04;
 }
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=i/2,y=j/2,d=Math.hypot(x-465,y-119);
  const nebula=Math.exp(-(((y-263+x*.34)/85)**2))*(.15+field(x/53,y/43)**2);
  const glow=nebula*1.12+Math.exp(-Math.abs(d-88)/32)*1.24+.57*Math.exp(-d/160);
  const bg=[9+glow*9,20+glow*31,35+glow*48];
  function planet(cx,cy,radius,tiny=false){
   const nx=(x-cx)/radius,ny=(y-cy)/radius,l=Math.hypot(nx,ny);
   if(l>=1)return;
   const nz=Math.sqrt(1-l*l),u=nx*8+nz*3,v=ny*7+nx*3;
   const wind=field(u*1.3,v*1.4);
   const rock=field(u*3.3+wind,v*3.3+wind);
   const bands=field(u*.9+rock,v*8+nz*14+wind*4);
   const clouds=clamp(5*(field(u+wind*2,v+rock*.6)+.7*rock+.3*bands-1.12));
   const sun=Math.max(0,(-.85*nx-.6*ny-.18*nz)+.13*(rock-.4));
   const rim=Math.pow(l,10)*(.08+Math.max(0,-.86*nx-.6*ny)*.98);
   const ambient=.23*(1-nz)+.12*wind;
   const albedo=clamp(.13+bands*.48+rock*.6);
   for(let k=0;k<3;k++){
    const surface=tiny?130+96*rock:blend([34,133,192][k]*albedo,238,clouds*.93);
    bg[k]=[6,16,31][k]+ambient*[12,35,68][k]+
     surface*Math.pow(sun,.73)*1.25+rim*[90,160,210][k]+Math.pow(l,70)*[56,126,165][k]*clamp(sun+.12);
   }
  }
  planet(465,119,88);planet(617,47,13,true);
  const grain=(r()-.5)*3;
  for(let k=0;k<3;k++)buf[3*(i+j*W)+k]=Math.max(0,Math.min(255,Math.round(bg[k]+grain)));
 }
 const stars=repeat(520,()=>{
  const x=720*r(),y=240*r();
  if(Math.hypot(x-465,y-119)<90||Math.hypot(x-617,y-47)<15)return "";
  return dot(x,y,.2+1.2*r()**6,r()>.82?"#ffda9d":"#cbeaff",.3+.65*r())
 });
 const cross=(x,y,k,c)=>group(`translate(${x} ${y}) scale(${k})`,
  dot(0,0,6,c,.1)+curve("M-8 0 Q0 .8 0 -11 Q.1 -.3 8 0 Q0 0 0 11 Q0 .1 -8 0Z",c,.6,.97,c)+dot(0,0,1.4,"white"));
 const orbit=(a,b,c,sw,o,dash)=>`<ellipse cx="0" cy="0" rx="${a}" ry="${b}" stroke="${c}" fill="none" stroke-width="${sw}" opacity="${o}" stroke-dasharray="${dash}"/>`;
 const grid=group("translate(465 119)",
 orbit(108,108,"#9fdce4",.7,.45,"1 3")+
 orbit(158,158,"#b9e2ee",.5,.31,"none")+
 repeat(72,i=>group("rotate("+i*5+")",curve("M0 -113V"+(i%6?-116:-121),i%6?"#85c3dc":"#fed6a5",.8,.7)))+
 group("rotate(-16)",orbit(217,30,"#ffe2b0",.9,.72,"none")+
 orbit(202,36,"#b2dded",.55,.5,"none")+
 orbit(210,33,"#fae1b7",2.5,.22,"1 2")+
 orbit(270,56,"#94cde4",.5,.7,"2 6"))+
 group("rotate(26)",orbit(257,73,"#b1eaff",.8,.4,"none")));
 const lines=curve("M86 145L143 110L166 125L212 92L230 42L268 74L212 92 M575 203L592 165L643 153L672 185L706 170","#85c2d9",.65,.54)+
 [[86,145],[143,110],[166,125],[212,92],[230,42],[268,74],[575,203],[592,165],[643,153],[672,185],[706,170]]
  .map(([x,y])=>dot(x,y,1.5,"#cbe9ff",.96)).join("");
 const starbursts=cross(212,92,.84,"#b5ebff")+cross(317,178,1.22,"#ffdc9e")+cross(278,30,.52,"#bdefff")+
  cross(643,153,.95,"#bae9ff")+cross(571,26,.55,"#fff1cf")+cross(145,196,.74,"#bceaff");
 // Clip the back half of each ring to the sky, leaving its front arc visible.
 const clipped=grid.replace(/<ellipse cx="0" cy="0" rx="(217|202|210|270|257)"/g,
  '<ellipse clip-path="url(#front)" cx="0" cy="0" rx="$1"');
 return sharp(buf,{raw:{width:W,height:H,channels:3}}).composite([{input:svg(
  '<defs><clipPath id="front"><path d="M-370 -300H370V300H-370Z M-88 0A88 88 0 0 1 88 0Z" clip-rule="evenodd"/></clipPath></defs>'+
  stars+lines+clipped+starbursts)}]);
}
async function build(){
 const [sunset,night]=await Promise.all([
  sharp(coast()).webp({quality:91}).toBuffer(),
  observatory().webp({quality:84}).toBuffer()]);
 const file=path.resolve(__dirname,"../public/folio-themes.css");
 const css=fs.readFileSync(file,"utf8").split("/* Local theme art */")[0].trimEnd();
 let out=css+"\n\n/* Local theme art */\n";
 for(const [theme,bytes] of [["iris",sunset],["graphite",night]]){
  out+=`html[data-theme="${theme}"],button.swatch.${theme}{--plate:url("data:image/webp;base64,${bytes.toString("base64")}")}\n`;
 }
 fs.writeFileSync(file,out);
}
build().catch(e=>{console.error(e);process.exitCode=1})
