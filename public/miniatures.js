// Small indexed meshes. One model per motif, shared by every instance of that motif.
// Distances are relative to a node radius, the light source lives in world space.
const tau=Math.PI*2
function makeMesh(){
 const vertices=[],faces=[]
 let transform=(x,y,z)=>[x,y,z],motion=0
 function local(fn,build){
  const prev=transform
  transform=(x,y,z)=>prev(...fn(x,y,z))
  build()
  transform=prev
 }
 function at(x,y,z,s,build){local((u,v,w)=>[x+s*u,y+s*v,z+s*w],build)}
 function turn(axis,a,build){
  const c=Math.cos(a),s=Math.sin(a)
  local((x,y,z)=>axis==='x'?[x,y*c-z*s,y*s+z*c]:axis==='y'?[x*c+z*s,y,z*c-x*s]:[x*c-y*s,x*s+y*c,z],build)
 }
 function moving(id,build){const prev=motion;motion=id;build();motion=prev}
 function point(x,y,z,color){
  const p=transform(x,y,z),i=vertices.length/5
  vertices.push(...p,motion,color)
  return i
 }
 function tri(a,b,c){faces.push(a,b,c)}
 function quad(a,b,c,d){faces.push(a,b,c,a,c,d)}
 function surface(color,...v){
  const p=v.map(t=>point(...t,color))
  for(let i=2;i<p.length;i++)tri(p[0],p[i-1],p[i])
 }
 function box(x,y,z,w,h,d,color){
  const k=vertices.length/5
  for(const v of [-1,1])for(const u of [-1,1])for(const t of [-1,1])
   point(x+t*w*.5,y+u*h*.5,z+v*d*.5,color)
  quad(k,k+1,k+3,k+2);quad(k+4,k+6,k+7,k+5)
  quad(k,k+2,k+6,k+4);quad(k+1,k+5,k+7,k+3)
  quad(k,k+4,k+5,k+1);quad(k+2,k+3,k+7,k+6)
 }
 // Truncated cones, cylinders, pyramids and polygonal stone.
 function lathe(x,y,z,lo,hi,h,color,n=10,shift=.1){
  const k=vertices.length/5
  for(let i=0;i<n;i++){
   const a=i*tau/n+shift,c=Math.cos(a),s=Math.sin(a)
   point(x+lo*c,y-h*.5,z+lo*s,color);point(x+hi*c,y+h*.5,z+hi*s,color)
  }
  for(let i=0;i<n;i++){
   const a=k+2*i,b=k+2*((i+1)%n)
   if(lo>0)tri(a,b,a+1)
   if(hi>0)tri(a+1,b,b+1)
   if(i>0&&i<n-1){if(lo>0)tri(k,a,b);if(hi>0)tri(k+1,a+1,b+1)}
  }
 }
 function hoop(radius,thick,color,steps=36){
  const start=vertices.length/5
  for(let i=0;i<steps;i++){
   const a=tau*i/steps
   for(const [dr,z] of [[-thick,0],[0,thick],[thick,0],[0,-thick]]){
    point((radius+dr)*Math.cos(a),(radius+dr)*Math.sin(a),z,color)
   }
  }
  for(let i=0;i<steps;i++){
   const j=(i+1)%steps
   for(let u=0;u<4;u++){
    const v=(u+1)%4
    quad(start+i*4+u,start+i*4+v,start+j*4+v,start+j*4+u)
   }
  }
 }
 function pack(){
  const data=new ArrayBuffer(vertices.length/5*12),p=new Int16Array(data),bytes=new Uint8Array(data)
  for(let i=0;i<vertices.length/5;i++){
   for(let j=0;j<3;j++)p[i*6+j]=Math.round(8192*vertices[i*5+j])
   p[i*6+3]=vertices[i*5+3]
   const color=vertices[i*5+4]
   bytes[i*12+8]=color>>16;bytes[i*12+9]=color>>8;bytes[i*12+10]=color
   bytes[i*12+11]=color>>>24
  }
  return {vertices:bytes,indices:Uint16Array.from(faces)}
 }
 return {at,turn,moving,box,lathe,hoop,surface,point,quad,tri,pack}
}
// The upper byte specifies the surface finish. 1 = emissive, 2 = enamel,
// 3 = tinted by node, 4 = reflective alloy, 5 = gemstone.
function meadow(m,k){
 const {at,turn,moving,box:b,lathe:l}=m
 function land(compact=false){
  b(0,-.15,0,1.52,.26,1.23,0x995930)
  b(-.04,-.35,-.04,1.19,.23,.94,0x824532)
  b(.10,-.51,0,.73,.19,.66,0x5d3a3a)
  b(-.05,-.64,-.075,.36,.16,.39,0x694239)
  b(0,.006,0,1.55,.16,1.26,0x76bd3c)
  b(0,.088,0,1.51,.036,1.23,0xadcf42)
  if(compact){
   b(-.37,-.11,.62,.24,.132,.047,0x7e9b2e)
   b(.33,-.38,.466,.135,.12,.087,0xea8a42)
   b(-.32,.117,.34,.139,.025,.147,0xc8e550)
   return
  }
  // Edge tufts, worn stones, copper seams and trailing vines.
  for(let i=0;i<11;i++){
   const x=i*.126-.643,z=(i%2?.54:-.515)
   b(x,.115,z,.052+(i%4)*.023,.021,.064,i%3===1?0x6aac31:0xe5e95a)
  }
  for(let i=0;i<3;i++)b(.772,-.078,-.415+i*.18,.055,.215,.135,[0x6f9c20,0x75a526,0x8bc62f][i])
  for(const x of [-.648,.54]){
   for(let i=0;i<(x>0?5:3);i++)
    b(x+.056*(i%2),-.031-.095*i,.649-i*.014,.088,.116,.061,[0x4e731b,0x72a823,0xabce35][i%3])
  }
  b(-.215,-.268,.515,.164,.125,.084,0xe69554)
  b(.404,-.334,.489,.089,.151,.084,0xb65a22)
  b(-.054,-.42,.372,.152,.135,.055,0x784130)
  b(.082,-.543,.35,.087,.074,.043,0xe5a456)
  for(const [x,y,w] of [[-.57,-.11,.21],[.155,-.08,.19],[.70,-.12,.14]]){
   b(x,y,.618,w,.16,.044,0x7fa62b)
   b(x-.09,y-.20,.50,w*.62,.12,.055,0xd5803f)
  }
  b(.48,-.16,.617,.13,.12,.038,0xc87c43)
  b(.77,-.16,-.17,.045,.11,.19,0xe4a14a)
  b(-.33,-.46,.439,.13,.15,.11,0xab6645)
  b(.24,-.54,.137,.21,.27,.25,0x653d32)
  b(.05,-.77,.105,.14,.13,.15,0x895944)
  b(-.74,-.09,.535,.2,.22,.24,0x619932)
 }
 function pine(x,y,z,s){
  at(x,y,z,s,()=>{
   b(0,.17,0,.12,.35,.12,0x754422)
   b(0,.34,0,.46,.21,.46,0x11724e)
   b(0,.53,0,.35,.21,.35,0x15945a)
   b(0,.7,0,.22,.17,.22,0x3fb05c)
   b(0,.83,0,.11,.13,.11,0x98cc40)
  })
 }
 function flowers(x,z,color=0xffca3d){
  b(x,.165,z,.055,.145,.055,0x408537)
  b(x,.254,z,.117,.097,.11,color)
 }
 function cottage(){
  b(0,.359,0,.69,.50,.58,0xffe6ae)
  for(const x of [-.324,.324]){
   b(x,.365,.298,.048,.472,.039,0xb56737)
   b(x,.365,-.289,.047,.472,.042,0xce824b)
  }
  b(.145,.379,.316,.224,.197,.06,0x764429)
  b(.145,.268,.343,.276,.047,.093,0xdc7138)
  b(-.127,.518,.331,.214,.044,.074,0x985125)
  b(.363,.394,-.02,.054,.196,.243,0xa35426)
  b(.39,.398,-.02,.042,.134,.163,0x01ffca57)
  b(.424,.398,-.02,.026,.139,.028,0x8c4824)
  b(0,.56,0,.792,.071,.697,0xad5730)
  b(0,.154,0,.71,.084,.60,0xcf9260)
  b(-.125,.313,.309,.165,.37,.05,0x753720)
  b(.145,.385,.347,.152,.123,.024,0x01ffe988)
  b(.145,.385,.361,.029,.128,.022,0xc57037)
  b(-.075,.342,.341,.032,.041,.024,0xffcd31)
  b(.345,.39,-.02,.06,.168,.172,0x663a29)
  for(let i=0;i<4;i++){
   b(0,.611+i*.10,0,.99-i*.23,.122,.83,[0xb63421,0xd94421,0xf4552a,0xff7a30][i])
   b(0,.61+i*.093,.416,.73-i*.226,.10,.026,0xffd795)
  }
  for(let i=0;i<3;i++)for(const d of [-1,1]){
   b((.442-i*.115)*d,.675+i*.1,.025,.091,.019,.778,[0xff5527,0xff6e29,0xff9541][i])
   b((.297-i*.114)*d,.618+i*.086,.44,.063,.105,.039,0xb55730)
  }
  b(0,.693,.45,.079,.096,.036,0x6e4a37)
  b(.25,.88,-.195,.13,.34,.125,0x874b40)
  b(.25,1.05,-.195,.17,.06,.16,0xa75e38)
  b(.25,1.085,-.195,.097,.016,.083,0x552920)
  moving(9,()=>{
   b(.251,1.172,-.195,.087,.105,.09,0xe7e5d9)
   b(.324,1.275,-.221,.112,.093,.098,0xfff9ea)
  })
  for(let i=0;i<3;i++)b(-.14,.12,.36+i*.103,.22,.036,.08,0xffdb80)
 }
 if(k<4){
  land()
  if(k===0){
   for(let i=0;i<4;i++)b(.185+.163*i,.224,.513,.052,.223,.056,0xffebbe)
   b(.422,.233,.502,.587,.072,.037,0xce8037)
   b(-.528,.155,-.008,.273,.127,.258,0x4490aa)
   at(-.08,0,.015,1,cottage);pine(.50,.1,-.22,.91);pine(-.59,.1,-.33,.62)
   flowers(.31,.394);flowers(-.52,.35,0xff5964)
  }else if(k===1){
   // Windmill with a separate rotor, rotating around its own spindle.
   b(.03,.42,-.084,.50,.64,.51,0xffe1a3)
   b(.03,.833,-.084,.395,.31,.40,0xf7d391)
   b(.03,1.012,-.084,.602,.12,.563,0xae351d)
   b(.03,1.12,-.084,.394,.123,.36,0xdd4620)
   b(.03,1.224,-.084,.21,.104,.23,0xff7431)
   b(.03,.276,.176,.178,.331,.06,0x5f3528)
   b(.249,.552,-.047,.085,.181,.147,0x7e341c)
   b(.287,.552,-.047,.052,.101,.078,0x01ffde73)
   b(.029,.469,.19,.275,.061,.107,0xc26737)
   b(.03,.90,.255,.142,.14,.36,0x744326)
   moving(1,()=>at(.03,.90,.414,1,()=>{
    for(let i=0;i<4;i++)turn('z',i*Math.PI/2,()=>{
     b(0,.33,0,.06,.703,.059,0x6b351e)
     b(.079,.455,.032,.137,.455,.055,0xfff8c9)
     for(let i=0;i<3;i++)b(.079,.289+i*.11,.065,.146,.021,.012,0xde9144)
     b(.079,.62,.052,.14,.06,.061,0xc75a2e)
    })
    b(0,0,.068,.175,.175,.123,0xffa419)
   }))
   pine(.59,.11,-.23,.56);flowers(-.416,.41);flowers(.36,.46,0xff6141)
  }else if(k===2){
   pine(.14,.09,-.09,1.33);pine(-.42,.09,.08,.91);pine(.54,.095,.224,.67)
   b(.043,.112,.461,.37,.077,.25,0x399ec9)
   b(.24,.103,.60,.19,.088,.235,0x79cbf8)
   flowers(-.49,.43,0xff883b);flowers(-.16,.37)
  }else{
   b(-.025,.466,0,.174,.82,.194,0x653c30)
   b(.218,.61,.012,.34,.115,.127,0x753e2f)
   b(.343,.75,.012,.102,.28,.102,0x734136)
   b(-.12,.78,0,.76,.33,.735,0xd95572)
   b(.307,.928,.017,.64,.38,.663,0xff7391)
   b(-.295,1.06,-.035,.74,.40,.68,0xfe8eaf)
   b(.07,1.256,.038,.624,.32,.574,0xffb6ca)
   b(-.36,1.27,.044,.289,.14,.341,0xffc5cb)
   b(.326,1.117,.243,.42,.21,.392,0xff99b8)
   b(-.55,.92,.28,.31,.22,.25,0xff9cba)
   for(let i=0;i<7;i++){
    const a=i*2.45
    b(.44*Math.sin(a),.925+.21*Math.sin(i*7),.33*Math.cos(a),.245,.223,.274,i%2?0xffb9a6:0xff7399)
   }
   for(let i=0;i<8;i++)b(.52*Math.cos(i),.127,.52*Math.sin(i),.063,.023,.052,0xffb9b6)
   b(0,.147,.0,.32,.091,.33,0xa57338)
   flowers(-.494,.51,0xff689f);flowers(.425,.398,0xffede0)
  }
 }else if(k===4){
  // Small treasure chest, with a raised lock and gold binding.
  b(0,-.18,0,1.37,.63,.915,0x914127)
  b(0,.255,0,1.4,.31,.933,0xbc5522)
  b(0,.45,0,1.38,.125,.638,0xe07c27)
  b(0,.082,0,1.45,.085,1,0x5e3020)
  for(const x of [-.497,.497]){
   b(x,.014,0,.133,1.045,.963,0xffaf12);b(x,.535,0,.13,.063,.63,0xffe050)
  }
  b(0,.037,.53,.36,.381,.131,0xffd834);b(0,.03,.604,.094,.177,.071,0x5b3221)
  b(0,-.472,0,1.46,.109,1,0xf3a824)
  for(const d of [-1,1]){
   for(let y=-.36;y<.44;y+=.29)b(.497*d,y,.487,.067,.072,.034,0xffea80)
   b(.707*d,-.134,.009,.052,.097,.363,0x783919)
  }
  b(0,-.23,.459,.912,.032,.043,0x721f1a)
  b(0,.26,.467,.891,.031,.049,0xec832c)
  b(-.081,.197,.603,.211,.038,.041,0x01fffec8)
 }else if(k===5){
  at(0,-.136,0,.838,()=>land(true));pine(0,-.064,0,1.15)
 }else if(k===6){
  at(0,-.175,0,.86,()=>land(true))
  b(0,.181,0,.113,.528,.13,0x167332)
  b(.18,.152,0,.266,.12,.175,0x549e32)
  b(-.15,.267,0,.258,.133,.144,0x4f9829)
  b(0,.60,0,.253,.70,.265,0xffbd17)
  b(0,.60,0,.756,.223,.26,0xffe42d)
  b(0,.60,.15,.259,.262,.142,0xaa4f13)
 }else if(k===7){
  at(0,-.124,0,.84,()=>land(true))
  b(0,.18,0,.267,.441,.291,0xffefb0)
  b(0,.42,0,.888,.258,.769,0xe1342d)
  b(0,.63,0,.597,.212,.575,0xff5335)
  b(-.20,.447,.389,.128,.111,.042,0xffecba)
  b(.207,.63,.286,.102,.109,.06,0xfffaf3)
 }else b(0,0,0,1.11,1.06,1.11,0x035ec662)
}

function coast(m,k){
 const {at,turn,moving,box:b,lathe:l,surface:q}=m
 const cream=0xfff1ca,sand=0xecc48d,red=0xdf4224,teal=0x16485a
 function rock(x,y,z,s,t=0){
  at(x,y,z,s,()=>{
   l(0,-.14,0,.95,.83,.26,t?0xce8c69:0xbd7050,7)
   l(0,.022,0,.88,.79,.14,t?0xffde90:0xffd494,7)
   l(.013,.1,0,.7,.64,.06,0xcdad5c,7)
  })
 }
 function island(){
  rock(0,-.24,-.035,.87);rock(.535,-.20,.18,.38,1);rock(-.54,-.225,.271,.33,1)
  rock(.165,-.25,.526,.25);rock(-.72,-.26,-.3,.28,1)
  l(.26,-.078,.37,.21,.13,.16,0x749e55,6)
  l(-.5,-.082,.06,.16,.125,.22,0x346f56,7)
 }
 function tower(){
  l(0,.45,0,.3,.172,1.17,cream,20)
  l(0,.28,0,.282,.256,.22,red,20)
  l(0,.711,0,.232,.211,.193,red,20)
  l(0,1.036,0,.272,.275,.095,teal,12)
  l(0,1.12,0,.235,.221,.10,cream,12)
  l(0,1.277,0,.164,.164,.218,0x01ffd366,10)
  for(const x of [-1,1])b(x*.13,1.28,.092,.025,.227,.05,teal)
  l(0,1.46,0,.233,.039,.156,red,10)
  l(0,1.57,0,.031,.031,.13,teal,7)
  b(-.05,0,.27,.116,.29,.115,0x123d4e)
  b(.044,.509,.231,.081,.126,.036,teal)
  b(.04,.897,.176,.051,.105,.038,teal)
  l(0,.941,0,.186,.281,.099,teal,16)
  l(0,1.078,0,.303,.303,.04,0xf5cb7c,20)
  l(0,1.21,0,.291,.292,.027,teal,16)
  for(let i=0;i<10;i++)turn('y',i*tau/10,()=>b(.27,1.139,0,.019,.14,.022,teal))
  l(0,1.371,0,.222,.23,.039,teal,16)
  l(0,1.657,0,.043,.036,.058,0x01ffdf80,8)
  for(const d of [-1,1])turn('y',d*1.74,()=>{
   b(0,.495,.25,.062,.121,.023,0x164756)
   b(0,.53,.263,.066,.017,.023,0xffca66)
  })
  moving(3,()=>b(.01,1.277,.166,.07,.114,.064,0x01fff7c2))
 }
 function home(x,y,z,s,col=red){
  at(x,y,z,s,()=>{
   b(0,.227,0,.63,.45,.524,cream)
   b(0,.036,0,.676,.081,.57,0xc6905f)
   b(-.154,.24,.29,.158,.158,.035,0xdf833c)
   b(.081,.341,.278,.209,.04,.095,col)
   b(.091,.16,.269,.145,.333,.03,teal)
   b(-.157,.24,.308,.103,.109,.03,0x1b535d)
   b(-.157,.24,.329,.017,.104,.018,0xffecb3)
   b(-.086,.451,.0,.077,.139,.135,0xffeece)
   b(.318,.226,0,.037,.153,.142,teal)
   for(const side of [1,-1])at(.181*side,.532,0,1,()=>turn('z',-side*.43,()=>b(0,0,0,.432,.087,.656,col)))
   for(const z of [-.262,.262])q(cream,[-.317,.452,z],[.317,.452,z],[0,.611,z])
   b(0,.628,0,.062,.05,.677,0xff945d)
  })
 }
 function cypress(x,z,s){
  l(x,-.015,z,.044,.04,.295,0x6d4d31,5)
  l(x,s*.42,z,s*.16,s*.103,s*.71,0x22624c,7)
  l(x,s*.867,z,s*.116,0,s*.201,0x5e8954,7)
 }
 function palm(x,z,s){
  at(x,-.118,z,s,()=>turn('z',-.13,()=>{
   l(0,.43,0,.042,.025,.95,0x8c5026,7)
   for(let i=0;i<8;i++)turn('y',i*tau/8,()=>{
    const h=.85+(i%2)*.116
    q(0x137753,[0,.87,0],[-.145,h+.076,.224],[.01,h-.19,.553],[.08,h+.05,.229])
    q(0x7cac45,[0,.87,0],[-.099,h+.102,.196],[.008,h-.17,.51])
   })
  }))
 }
 if(k<4){
  island()
  for(let i=0;i<7;i++){
   const a=i*2.42
   l(.695*Math.cos(a),-.158,.608*Math.sin(a),.12,.078,.124,i%2?0xb96244:0xfec878,6)
  }
  for(let i=0;i<5;i++)b(.174,-.173,.549+.066*i,.252,.049,.057,i%2?0xc0713c:0xe8985c)
  for(const x of [.057,.289])b(x,-.151,.854,.044,.169,.049,teal)
  if(k===0){
   at(.02,-.025,0,.95,tower);home(-.39,-.109,.24,.746)
   cypress(.467,-.143,.544)
  }else if(k===1){
   home(0,.06,.01,1.10,0xf48b36)
   home(.417,-.06,.287,.73,0xd44321);home(-.371,-.027,.324,.714)
   cypress(-.46,-.174,.816);cypress(.509,-.187,.662)
   b(.18,.728,.059,.119,.283,.11,cream)
  }else if(k===2){
   at(-.18,-.039,-.054,.754,tower);palm(.371,.025,.978)
   home(-.018,-.088,.334,.626,0x278687)
  }else{
   home(-.201,-.08,.121,1.295)
   palm(.434,-.122,1.156);palm(-.484,-.096,.784)
   b(-.169,.296,.488,.84,.058,.188,0x159a98)
  }
 }else if(k===4||k===5||k===6){
  const sail=k===4?0xf45a23:k===5?0xfff9df:0x1d9599
  // Chine, gunwale, mast, jib and a cambered mainsail.
  const bow=[.97,-.2,.026],stern=[-.74,-.185,.155]
  q(0x814834,bow,stern,[-.54,-.45,.102],[.562,-.45,.117])
  q(teal,bow,[-.74,-.185,-.165],[-.54,-.45,-.14],[.562,-.45,-.09])
  q(0xfec06b,bow,stern,[-.74,-.185,-.165])
  b(.03,-.224,.113,1.41,.074,.14,0xffe2ba)
  b(-.103,.343,.024,.054,1.327,.049,0x434343)
  // Billowing cross-sections taper to the masthead. Reef seams remain
  // visible from the reverse side of a sail when the camera turns.
  function cloth(side,width,height,tint){
   function v(u,f){
    const w=(1-f)*width
    return [-.103+side*(.043+w*u),-.102+height*f+.05*u*(1-f),.033+w*.246*Math.sin(u*Math.PI)]
   }
   const rows=[0,.05,.123,.185,.417,.71,1]
   for(let j=0;j<rows.length-1;j++)for(let i=0;i<5;i++){
    const u=i/5,x=(i+1)/5
    q(j===2?(side>0?0xffb544:0xe99049):tint,v(u,rows[j]),v(x,rows[j]),v(x,rows[j+1]),v(u,rows[j+1]))
   }
  }
  cloth(1,.761,1.04,sail);cloth(-1,.542,.82,cream)
  b(.267,-.099,.024,.84,.034,.035,teal)
  b(-.255,-.174,.05,.315,.147,.251,0xf2da91)
  for(let i=0;i<3;i++)b(-.379+i*.104,-.142,.183,.059,.063,.03,teal)
  q(0x714032,[-.74,-.185,-.165],stern,[-.54,-.45,.102],[-.54,-.45,-.14])
  q(0x913719,bow,[.562,-.45,.117],[.562,-.45,-.09])
  moving(6,()=>q(0xf54118,[-.095,1.067,.033],[-.452,.973,.016],[-.095,.91,.049]))
  if(k===4)b(-.5,-.232,.16,.114,.11,.098,0x1d7363)
 }else if(k===7){
  rock(0,-.226,0,.759,1);palm(-.17,.084,1.29);palm(.252,-.063,.849)
 }else{
  l(0,-.19,0,.393,.626,.344,0x1d657e,6)
  q(cream,[-.181,.023,.08],[.681,.023,.08],[-.18,1.011,.11])
 }
}
function paper(m,k){
 const {at,turn,moving,box:b,lathe:l,surface:q}=m
 const ice=0xe6eeff,white=0xffffff,ink=0x415879,blue=0x02436deb,accent=0x03ffffff,coral=0xff7249
 function book(y,s,col){
  at(0,y,0,s,()=>{
   b(.04,0,0,1.4,.168,1.01,0xfff9e7)
   b(-.675,0,0,.085,.234,1.058,col)
   for(const z of [-1,1]){
    b(0,.107*z,0,1.481,.048,1.08,col)
    b(-.66,.014,z*.343,.126,.228,.047,0xffd262)
   }
   b(.044,0,.517,1.246,.025,.021,0xb0c0d6)
  })
 }
 if(k<4){
  // A folded spread with a deep blue binding and a tiny ribbon.
  turn('y',-.13,()=>book(-.346,1.065,0x213e99))
  turn('y',.147,()=>book(-.074,1,accent))
  for(const d of [-1,1])at(0,.099,0,1,()=>turn('z',d*.185,()=>{
    b(.422*d,.012,0,.835,.076,1.144,accent)
    b(.412*d,.129,0,.785,.162,1.084,ice)
    b(.4*d,.217,0,.79,.05,1.09,white)
    for(let i=0;i<4;i++)b(.404*d,.249,-.273+i*.164,.52,.012,.037,i===0?blue:0xb8c8e2)
  }))
  // Thin, curled vellum with a hinged spine. Trace the same surface
  // for the ink so strokes do not float when looking across the book.
  function leaf(d,theta,col,inked){
   turn('z',theta*d,()=>{
    const v=(t,z,y=0)=>[t*.747*d,.314+y+Math.sin(t*2.89)*.103,z]
    for(let i=0;i<8;i++){
     const a=i/8,r=(i+1)/8
     q(col,v(a,-.522),v(r,-.522),v(r,.522),v(a,.522))
     if(inked&&i>0&&i<7)for(let j=0;j<4;j++){
      if(j===3&&i>4)continue
      const z=-.327+.171*j
      q(j===0?0x5376cd:0xb0bedb,v(a,z,.006),v(r,z,.006),v(r,z+.034,.006),v(a,z+.034,.006))
     }
    }
   })
  }
  for(const d of [-1,1]){
   leaf(d,.21,0xf9faff,true)
   b(.489*d,.245,.553,.571,.015,.012,0x7794d7)
  }
  moving(2,()=>leaf(1,.86,0xe6efff,true))
  if(k%2===0)at(.693,.424,.045,1,()=>turn('x',1.34,()=>{
   l(0,0,0,.042,.042,.883,0xffb134,6)
   l(0,-.515,0,.003,.043,.161,0xe5ad7b,6)
   l(0,.412,0,.045,.045,.046,0x526dba,8)
   l(0,.486,0,.041,.041,.104,coral,8)
  }))
  b(-.346,.347,.437,.123,.035,.364,coral)
  b(-.346,.066,.604,.127,.584,.027,coral)
  for(const s of [-1,1])q(coral,[-.346,.015,.62],[-.346+.063*s,-.22,.62],[-.346+.063*s,-.323,.62],[-.346,-.224,.62])
 }else if(k===4){
  // A little framed print, with the sun in relief.
  b(0,0,-.007,1.433,1.44,.148,white)
  b(0,.102,.084,1.239,1.014,.053,0x9abfff)
  q(0x3868d5,[-.621,-.39,.134],[.412,-.389,.134],[-.16,.163,.134])
  q(0x113a98,[-.16,-.392,.142],[.62,-.39,.142],[.62,-.053,.142],[.441,.119,.142])
  turn('x',Math.PI/2,()=>l(.308,.141,-.344,.147,.147,.06,0xffc439,12))
  b(-.332,-.553,.081,.551,.025,.019,ink)
 }else if(k<8){
  turn('z',k===6?-.096:.065,()=>{
   b(-.073,-.041,-.104,1.161,1.499,.174,accent)
   b(-.124,.045,.052,.872,1.367,.132,white)
   b(.432,-.102,.052,.244,1.071,.132,white)
   q(ice,[.285,.398,.119],[.309,.74,.119],[.57,.431,.119])
   q(0x6a9dff,[.267,.428,.16],[.29,.765,.16],[.58,.418,.16])
   for(let i=0;i<4;i++)b(i===3?-.132:-.04,.28-i*.196,.135,i===3?.477:.719,.073,.031,i===0?accent:0x98aed6)
   b(-.38,.586,.134,.189,.102,.043,accent)
  })
 }else b(0,0,0,1.08,1.35,.18,accent)
}

function observatory(m,k){
 const {at,turn,moving,box:b,lathe:l,hoop}=m
 const gold=0x04e2a650,silver=0x04c6e1f7,alloy=0x04375e89,shine=0x01adf9ff
 const gem=0x05ffffff,center=0x0141daf0
 function crystal(h,w){
  // Staggered crown facets catch moving reflections at different angles.
  const ring=(r,y,i)=>[w*r*Math.cos(i*tau/8),h*y,w*r*Math.sin(i*tau/8)]
  for(let i=0;i<8;i++){
   const u=ring(.562,.042,i),v=ring(.562,.042,i+1)
   const a=ring(.44,.381,i+.5),b=ring(.44,.381,i+1.5),low=ring(.361,-.356,i+.5)
   const p=ring(.275,.592,i),t=ring(.275,.592,i+1)
   m.surface(gem,u,v,a);m.surface(gem,a,b,v)
   m.surface(gem,p,t,a);m.surface(gem,t,a,b)
   m.surface(gem,u,v,low);m.surface(gem,v,low,ring(.361,-.356,i+1.5))
   m.surface(gem,low,ring(.361,-.356,i+1.5),[0,-.83*h,0])
   m.surface(shine,p,t,[0,.604*h,0])
  }
 }
 if(k<4){
  // The gimbals are separate rigid bodies. The centre is solid faceted glass.
  turn('z',.25+k*.43,()=>{
   hoop(1,.04,k===0?gold:silver,60)
   hoop(.924,.009,alloy,48)
   for(let i=0;i<24;i++)if(i%3)turn('z',i*tau/24,()=>b(0,.973,.042,.022,.07,.013,0x01fcf6ca))
   for(let i=0;i<8;i++)turn('z',Math.PI*i/4,()=>b(0,.993,0,.12,.065,.095,i%2===0?shine:alloy))
  })
  moving(4,()=>turn('y',.91,()=>{
   hoop(.811,.035,gold,48)
   b(.823,0,0,.085,.146,.096,shine)
   b(-.81,0,0,.07,.133,.084,silver)
  }))
  moving(5,()=>turn('x',.858,()=>hoop(.682,.029,center,32)))
  moving(8,()=>at(0,0,0,.676,()=>crystal(.92,1.17)))
  if(k===0||k===2)moving(7,()=>turn('x',1.12,()=>{
   hoop(1.29,.014,0x0166cbfb,40)
   at(1.29,0,0,.136,()=>crystal(1,1))
   at(-1.29,0,0,.10,()=>crystal(1,1))
  }))
 }else if(k===4){
  // Orbital probe and two solar panels.
  turn('z',-.26,()=>{
   b(0,.13,0,.60,.79,.54,gold)
   b(0,-.221,0,.62,.22,.575,0x04294b69)
   b(0,.11,0,2.02,.082,.093,silver)
   for(const x of [-1,1]){
    b(.742*x,.123,0,.709,.78,.063,0x044378b1)
    for(const col of [-1,1])for(let i=-1;i<=1;i++)b(.742*x+col*.167,.117+i*.229,.018,.28,.182,.062,0x0257b3ff)
   }
   turn('x',Math.PI/2,()=>{
    l(0,.344,.135,.307,.404,.21,silver,10)
    l(0,.46,.135,.358,.216,.10,alloy,10)
    l(0,.559,.135,.139,.086,.093,0x01ffdd80,9)
   })
   l(0,.792,0,.045,.021,.541,silver,6)
   b(0,1.034,0,.133,.14,.13,0x01ffd876)
  })
 }else if(k<8){
  moving(8,()=>turn('z',k===5?.20:k===6?-.19:.11,()=>{
   crystal(1.06,.974)
   if(k===6)turn('x',1.07,()=>hoop(.75,.029,silver,22))
   if(k===7)at(.49,-.055,.19,.47,()=>crystal(.921,.81))
  }))
 }else{
  l(0,.324,0,.625,0,.641,gem,4)
  l(0,-.324,0,0,.625,.641,gem,4)
 }
}
export function modelFor(mode,kind){
 const builder=makeMesh()
 ;[paper,meadow,coast,observatory][mode](builder,kind)
 return builder.pack()
}
