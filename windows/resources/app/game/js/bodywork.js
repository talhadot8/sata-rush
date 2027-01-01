// Custom bodywork for the single-seater. Local coordinates are metres,
// +Z towards the nose. Batching by material keeps each detail off the draw list.
import * as T from 'three';
const {sin,cos,PI,sqrt,abs}=Math, tau=PI*2;
const steel=(color,metalness=.46,roughness=.32)=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide});
function builder(group){
 const batches=new Map();
 function add(m,g){
  const b=batches.get(m)??{vertices:[],normals:[],indices:[]};batches.set(m,b);
  const shift=b.vertices.length/3;
  if(!g.attributes.normal)g.computeVertexNormals();
  b.vertices.push(...g.attributes.position.array);b.normals.push(...g.attributes.normal.array);
  if(g.index)for(const i of g.index.array)b.indices.push(i+shift);
  else for(let i=0;i<g.attributes.position.count;i++)b.indices.push(i+shift);
  g.dispose();
 }
 function finish(){
  for(const [m,b] of batches){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(b.vertices,3));
   g.setAttribute('normal',new T.Float32BufferAttribute(b.normals,3));g.setIndex(b.indices);
   group.add(new T.Mesh(g,m));
  }
 }
 function patch(m,n,k,f){
  const p=[],idx=[];
  for(let i=0;i<=k;i++)for(let j=0;j<=n;j++){
   p.push(...f(j/n,i/k));
   if(i&&j){const a=i*(n+1)+j;idx.push(a-n-2,a-n-1,a,a-n-2,a,a-1)}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);add(m,g);
 }
 const plate=(m,a,b,c,d)=>patch(m,1,1,(u,v)=>v?(u?c:d):(u?b:a));
 function rod(m,r,...p){
  const pts=p.map(v=>new T.Vector3(...v));
  const curve=pts.length===2?new T.LineCurve3(...pts):new T.CatmullRomCurve3(pts);
  add(m,new T.TubeGeometry(curve,pts.length===2?1:pts.length*3,r,6,false));
 }
 function oval(m,x,y,z,w,h,l){
  add(m,new T.SphereGeometry(1,16,10).scale(w,h,l).translate(x,y,z));
 }
 function block(m,x,y,z,w,h,l,tilt=0){
  add(m,new T.BoxGeometry(w,h,l).rotateX(tilt).translate(x,y,z));
 }
 // Smooth section loft. Stations are z, half-width, bottom, top, centre offset.
 function loft(m,rows,power=.7){
  const ease=x=>Math.sign(x)*abs(x)**power;
  patch(m,24,rows.length-1,(u,v)=>{
   const [z,w,b,t,x=0]=rows[Math.round(v*(rows.length-1))];
   return [x+w*ease(cos(tau*u)),b+(t-b)*(.5+.5*ease(sin(tau*u))),z];
  });
 }
 return {add,patch,plate,rod,oval,block,loft,finish};
}
function wheels(){
 const g=new T.Group(),{patch,plate,finish}=builder(g);
 const rubber=steel(0x13151c,.03,.82),edge=steel(0x252833,.12,.64),yellow=steel(0xe6d325,.14,.39);
 const rim=steel(0x353a42,.83,.23),deep=steel(0x090b12),disc=steel(0x5a5c63,.72,.52);
 const w=.207,r=.242;
 const polar=(x,a,t)=>[x,a*cos(t),a*sin(t)];
 function band(m,x1,r1,x2,r2,start=0,end=tau){
  patch(m,48,1,(u,v)=>polar(v?x2:x1,v?r2:r1,start+(end-start)*u));
 }
 band(rubber,-w+.04,.384,w-.04,.384);
 for(const s of [-1,1]){
  band(rubber,s*(w-.04),.384,s*(w-.012),.373);
  band(rubber,s*(w-.012),.373,s*w,.347);
  band(edge,s*w,.347,s*w,r);
  band(rim,s*w,r,s*w,r-.014);
  band(deep,s*w,r-.014,s*(w-.066),r-.014);
  band(deep,s*(w-.07),r-.012,s*(w-.07),0);
 }
 band(yellow,w+.002,.333,w+.002,.325,.09,PI-.09);
 band(yellow,w+.002,.333,w+.002,.325,PI+.09,tau-.09);
 for(let j=0;j<2;j++)for(let i=0;i<7;i++)band(yellow,w+.003,.319,w+.003,.305,j*PI+.26+.04*i,j*PI+.286+.04*i);
 band(disc,w-.059,.214,w-.059,.055);
 const count=10;
 for(let j=0;j<count;j++){
  const t=tau*j/count;
  const a=polar(w+.003,.048,t-.16),b=polar(w,.048,t+.16);
  const c=polar(w-.008,r-.009,t+.28),d=polar(w+.005,r-.009,t+.19);
  plate(rim,a,b,c,d);
  plate(edge,a,d,polar(w-.02,r-.009,t-.045),polar(w-.022,.05,t-.22));
 }
 band(deep,w+.007,.062,w+.007,0);band(rim,w+.009,.053,w+.009,.044);
 band(rim,w+.012,.022,w+.012,0);
 finish();return g;
}
export function bodywork(root,mats){
 const {patch,plate,rod,oval,block,loft,finish}=builder(root);
 const body=new T.MeshPhysicalMaterial({metalness:.29,
  roughness:.48,clearcoat:.38,clearcoatRoughness:.32,side:T.DoubleSide});
 body.userData.tint='paint';
 const carbon=steel(0x141824,.38,.39),voidM=steel(0x06070b,.07,.68),trim=steel(0x555f70,.69,.28);
 const gold=steel(0xd6a335,.24,.39),red=mats.Brakelight;
 const glass=steel(0x142333,.55,.14);
 const sides=[-1,1];
 // Floor, tapered monocoque, airbox and dorsal fairing.
 loft(carbon,[[-1.82,.35,.095,.19],[-1.04,.68,.084,.15],[-.82,.891,.075,.145],[.53,.91,.08,.125],[.93,.38,.11,.14]],.34);
 loft(body,[[-1.89,.06,.24,.43],[-1.51,.245,.14,.53],[-1.12,.32,.13,.62],[-.69,.39,.14,.74],[-.29,.404,.15,.71],[.31,.38,.16,.665],[.7,.311,.215,.63],[1.1,.226,.242,.58],[1.68,.163,.248,.456],[2.35,.106,.18,.287],[2.53,.069,.18,.237],[2.55,.002,.19,.21]],.58);
 loft(body,[[-1.85,.026,.38,.49],[-1.56,.101,.38,.665],[-1.17,.172,.44,.863],[-.82,.24,.5,1.042],[-.55,.242,.58,1.143],[-.437,.183,.642,1.13],[-.396,.089,.74,1.032]]);
 oval(voidM,0,1.021,-.428,.14,.091,.041);
 rod(carbon,.024,[0,1.135,-.53],[0,.955,-1.01],[0,.645,-1.63]);
 oval(voidM,0,.679,-.022,.331,.095,.473);
 // Open cockpit and halo.
 oval(carbon,0,.75,-.29,.258,.146,.133);
 oval(voidM,0,.83,-.27,.202,.089,.119);
 rod(carbon,.032,[0,.665,.48],[0,.88,.417],[0,.965,.325]);
 for(const s of sides){
  rod(carbon,.029,[0,.965,.325],[.207*s,.977,.236],[.354*s,.966,-.064],[.346*s,.899,-.365],[.302*s,.759,-.465]);
  rod(trim,.014,[.27*s,.695,.284],[.49*s,.783,.33]);
  oval(body,.53*s,.79,.352,.117,.046,.058);oval(glass,.53*s,.79,.313,.094,.032,.025);
  loft(body,[[-1.29,.052,.18,.31,.372*s],[-.93,.193,.158,.5,.464*s],[-.61,.311,.155,.595,.518*s],[-.175,.33,.169,.647,.547*s],[.29,.329,.199,.64,.558*s],[.565,.285,.248,.6,.54*s],[.625,.231,.306,.534,.534*s]],.58);
  oval(voidM,.548*s,.431,.612,.227,.111,.039);
  rod(carbon,.036,[.388*s,.172,-1.31],[.734*s,.149,-.835],[.894*s,.141,-.26],[.889*s,.151,.452],[.543*s,.168,.9]);
  for(let j=0;j<7;j++){
   const z=-.523+j*.092;
   const top=.649+.134*Math.min(z+.175,0);
   block(voidM,.559*s,top,z,.173,.017,.049,-.079);
   block(trim,.559*s,top+.01,z-.023,.177,.012,.009);
   plate(voidM,[.871*s,.51,z],[.885*s,.536,z+.055],[.894*s,.377,z-.06],[.889*s,.386,z-.109]);
  }
  for(const z of [-1.314,1.485])for(const y of [.25,.486])for(const d of [-1,1])
   rod(carbon,.019,[.18*s,y,z+.375*d],[.872*s,.379,z]);
  rod(trim,.018,[.344*s,.555,1.01],[.924*s,.353,1.5]);
  // Curved front endplates and rear wing uprights.
  plate(body,[1.096*s,.114,2.006],[1.093*s,.105,2.599],[1.08*s,.274,2.55],[1.08*s,.405,2.016]);
  plate(body,[.805*s,.54,-1.63],[.812*s,.702,-2.135],[.826*s,1.165,-2.108],[.825*s,1.033,-1.594]);
  plate(gold,[.828*s,.948,-2.027],[.828*s,.944,-1.75],[.828*s,1.013,-1.75],[.828*s,1.027,-2.027]);
  plate(carbon,[.167*s,.354,-1.795],[.155*s,.435,-2.044],[.155*s,1.04,-2.013],[.156*s,.922,-1.82]);
  for(let j=0;j<3;j++)plate(carbon,[s*(.216+j*.128),.061,-2.05],[s*(.216+j*.128),.088,-1.231],[s*(.216+j*.128),.153,-1.28],[s*(.216+j*.128),.267,-2.045]);
 }
 for(const side of sides){
  rod(voidM,.023,[.794*side,.279,-.639],[.902*side,.359,-.253],[.897*side,.45,.072]);
  rod(trim,.011,[.71*side,.214,-.729],[.853*side,.214,-.309],[.846*side,.233,.379]);
 }
 for(let i=0;i<3;i++){
  patch(i===2?body:carbon,20,4,(u,v)=>[(u-.5)*2.18,.101+i*.072+.039*v*v+.058*(2*u-1)**2,2.596-.176*i-.212*v-.046*sin(PI*u)]);
  patch(i===1?body:carbon,18,4,(u,v)=>[(u-.5)*1.625,.8+i*.091+.083*v*v+.043*(2*u-1)**2,-1.594-.182*i-.221*v]);
 }
 rod(carbon,.043,[-.81,1.095,-2.105],[0,1.071,-2.105],[.81,1.095,-2.105]);
 block(carbon,0,.317,-1.987,.17,.155,.32);
 rod(trim,.073,[0,.502,-1.634],[0,.503,-1.953]);
 oval(voidM,0,.502,-1.953,.061,.061,.016);
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)oval(red,i*.043,.314+j*.042,-2.15,.014,.014,.008);
 finish();
 return wheels();
}
