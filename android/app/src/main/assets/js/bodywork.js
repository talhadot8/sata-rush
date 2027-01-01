// Custom bodywork for the two reference cars. Local coordinates are metres,
// +Z towards the nose. Batching by material keeps each detail off the draw list.
import * as T from '../vendor/three/three.module.js';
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
   const o=new T.Mesh(g,m);o.castShadow=!m.transparent;o.receiveShadow=true;group.add(o);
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
function wheels(f2){
 const g=new T.Group(),{patch,plate,finish}=builder(g);
 const rubber=steel(0x13151c,.03,.82),edge=steel(0x252833,.12,.64),yellow=steel(0xe6d325,.14,.39);
 const rim=steel(f2?0x353a42:0xb9bfca,.83,.23),deep=steel(0x090b12),disc=steel(0x5a5c63,.72,.52);
 const w=f2?.207:.148,r=f2?.242:.294;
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
 if(f2){
  band(yellow,w+.002,.333,w+.002,.325,.09,PI-.09);
  band(yellow,w+.002,.333,w+.002,.325,PI+.09,tau-.09);
  for(let j=0;j<2;j++)for(let i=0;i<7;i++)band(yellow,w+.003,.319,w+.003,.305,j*PI+.26+.04*i,j*PI+.286+.04*i);
 }
 band(disc,w-.059,.214,w-.059,.055);
 const count=f2?10:5;
 for(let j=0;j<count;j++){
  const t=tau*j/count;
  const a=polar(w+.003,.048,t-.16),b=polar(w,.048,t+.16);
  const c=polar(w-.008,r-.009,t+.28),d=polar(w+.005,r-.009,t+(f2?.19:.01));
  plate(rim,a,b,c,d);
  plate(edge,a,d,polar(w-.02,r-.009,t-.045),polar(w-.022,.05,t-.22));
 }
 band(deep,w+.007,.062,w+.007,0);band(rim,w+.009,.053,w+.009,.044);
 band(f2?rim:yellow,w+.012,.022,w+.012,0);
 finish();return g;
}
export function bodywork(root,car,f2){
 const {patch,plate,rod,oval,block,loft,finish}=builder(root);
 const body=new T.MeshPhysicalMaterial({color:f2?0x8491a8:0x222938,metalness:f2?.29:.65,
  roughness:f2?.48:.29,clearcoat:f2?.38:.83,clearcoatRoughness:f2?.32:.17,envMapIntensity:f2?.83:1.16,side:T.DoubleSide});
 root.userData.shell=body;
 const carbon=steel(0x141824,.38,.39),voidM=steel(0x06070b,.07,.68),trim=steel(0x555f70,.69,.28);
 const gold=steel(0xd6a335,.24,.39),silver=steel(0xc1c9d6,.74,.2),red=car.mats.Brakelight;
 const glass=steel(0x142333,.55,.14);
 const led=new T.MeshStandardMaterial({color:0xf8ffff,emissive:0xbadaff,emissiveIntensity:2});
 const sides=[-1,1];
 if(f2){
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
 }else{
  // Roadster. The belt line rises over the tyres. Cut the wheel arches
  // into the body rather than hiding the wheels under a solid hull.
  const stations=[[-2.19,1.01,.84,.945],[-2.07,1.119,.864,.98],[-1.72,1.155,.858,1.01],[-1.314,1.17,.842,1.035],[-.78,1.112,.832,.956],[-.53,1.047,.784,.902],[-.2,1.014,.724,.846],[.39,1.028,.724,.847],[.86,1.099,.754,.901],[1.485,1.163,.732,.971],[1.93,1.117,.672,.821],[2.162,1.038,.61,.704],[2.305,.89,.569,.633]];
  function shape(z){
   let i=1;while(i<stations.length-1&&stations[i][0]<z)i++;
   const a=stations[i-1],b=stations[i],t=(z-a[0])/(b[0]-a[0]);
   return b.map((x,k)=>a[k]+t*(x-a[k]));
  }
  loft(carbon,[[-2.19,.873,.135,.405],[-1.34,.747,.117,.486],[.04,.792,.106,.527],[1.44,.698,.132,.482],[2.289,.908,.159,.512]],.4);
  const wind=steel(0x324661,.32,.09);
  wind.transparent=true;wind.opacity=.61;wind.depthWrite=false;
  for(const s of sides){
   // Separate centre deck, fender tops, radiused shoulders and lower flanks.
   patch(body,16,70,(u,v)=>{
    const z=-2.19+4.495*v,[,w,base,h]=shape(z);
    const opening=Math.min(1,Math.max(0,Math.min((z+.694)*9,(.931-z)*10)));
    const x=.763*opening+(.91*w-.763*opening)*u;
    const y=base+(h-base)*(.5-.5*cos(PI*x/(.91*w)));
    return [s*x,y,z]
   });
   patch(body,7,70,(u,v)=>{
    const z=-2.19+4.495*v,[,w,,h]=shape(z);
    return [s*w*(.91+.09*sin(u*PI/2)),h-.125*(1-cos(u*PI/2)),z]
   });
   patch(body,8,134,(u,v)=>{
    const z=-2.19+4.495*v,[,w,,h]=shape(z);
    const d=Math.min(abs(z+1.314),abs(z-1.485));
    const cut=d<.433?.384+sqrt(.433**2-d*d):.18;
    const inset=Math.min(1,Math.max(0,(d-.42)*3.4));
    return [s*(w-inset*(.078*u+.045*sin(PI*u))),h-.125+(cut-h+.125)*u,z];
   });
   for(const z of [-1.314,1.485]){
    patch(voidM,32,1,(u,v)=>[s*(1.146-.405*v),.384+.428*sin(u*PI),z+.428*cos(u*PI)]);
    patch(body,32,1,(u,v)=>{
     const p=z+.432*cos(u*PI);
     return [s*(shape(p)[1]+.001+.008*v),.384+(.427+.024*v)*sin(u*PI),p]
    });
   }
   // Curved door scallop and side intake.
   patch(voidM,14,3,(u,v)=>[s*(1.046-.047*u+.051*sin(PI*u)),.226+.508*u,.14-.94*u+.46*u*(1-u)*v+.2*v]);
   rod(trim,.017,[1.021*s,.217,.716],[1.039*s,.239,-.408],[1.095*s,.385,-.777],[1.116*s,.713,-.795],[1.039*s,.862,-.508]);
   rod(carbon,.052,[1.075*s,.161,-.885],[1.047*s,.166,.054],[1.086*s,.17,1.019]);
   rod(body,.031,[.95*s,.79,.615],[1.113*s,.924,.662]);
   oval(body,1.146*s,.94,.667,.121,.07,.089);oval(glass,1.146*s,.945,.611,.094,.052,.046);
   block(silver,.999*s,.744,-.28,.023,.021,.159);
   // Open cabin, twin head restraints and tapered intake nacelles.
   oval(voidM,.373*s,.701,.082,.403,.066,.816);
   oval(carbon,.392*s,.806,-.244,.26,.283,.151);
   oval(gold,.392*s,.983,-.255,.164,.156,.112);
   loft(body,[[-1.975,.019,.84,.873,.43*s],[-1.701,.095,.822,1.003,.442*s],[-1.066,.187,.805,1.215,.472*s],[-.648,.239,.804,1.293,.492*s],[-.477,.232,.896,1.293,.493*s],[-.398,.185,1.04,1.234,.498*s]],.77);
   oval(voidM,.495*s,1.149,-.406,.158,.094,.024);
   rod(carbon,.02,[.35*s,.853,-1.719],[.294*s,1.037,-1.251],[.27*s,1.139,-.737],[.27*s,1.164,-.522]);
   for(let j=0;j<9;j++)block(carbon,.113*s,.865,-1.613+j*.086,.204,.019,.05);
   // Raked wraparound glass.
   const screen=(u,v)=>[s*u*(.902-.085*v),.755+v*.495+.057*u*u-.1*v*u*u,.978-.592*v-.28*u*u];
   patch(wind,12,4,screen);
   rod(carbon,.023,screen(0,1),screen(.54,1),screen(1,1),screen(1,.87),screen(1,0));
   rod(body,.025,screen(0,0),screen(.55,0),screen(1,0));
   // Rear lamp recesses, four tapering strips and radial red fins.
   const rear=(x,y,offset=0)=>[s*x,y,-2.259+.065*x**3-offset];
   patch(voidM,18,4,(u,v)=>rear(1.014*u,.506+v*(.342+.101*u*u)));
   patch(body,16,3,(u,v)=>[s*1.01*u,(.833+.106*u*u)*(1-v)+(.84+.105*(.5-.5*cos(PI*Math.min(1,u/.91))))*v,-2.259+.065*u**3+v*(.071-.065*u**3)]);
   patch(voidM,18,2,(u,v)=>rear(1.01*u,.432+.105*v));
   rod(trim,.012,rear(.337,.508,.006),rear(.593,.474,.006),rear(.894,.474,.006),rear(.981,.516,.006));
   patch(body,18,3,(u,v)=>rear(1.008*u,.341+.184*v-.044*sin(u*PI),.015*sin(PI*v)));
   patch(carbon,14,3,(u,v)=>rear(.986*u,.132+.242*v+.067*u**4-.028*sin(PI*u)));
   patch(body,8,3,(u,v)=>[s*(1.007+.041*sin(PI*u)),.368+.567*u,-2.191+.075*v]);
   patch(red,20,1,(t,v)=>{const u=s===1?1-t:t;return rear(.126+.873*u,.741+.193*u**1.48+.018*v,.012)});
   patch(red,20,1,(t,v)=>{const u=s===1?1-t:t;return rear(.126+.876*u,.742-.157*u**1.26+.016*v,.013)});
   for(let i=0;i<17;i++){
    const u=.103+.05*i,x=.126+.876*u,y=.742-.157*u**1.26;
    const fin=[rear(x,y,.006),rear(x+.018,y,.006),rear(x+.092,y+.061*u,.006),rear(x+.085,y+.061*u,.006)];
    plate(red,...(s===1?fin.reverse():fin));
   }
   rod(trim,.012,rear(.32,.284,.019),rear(.238,.156,.02),rear(0,.146,.02));
   plate(carbon,rear(.34,.316,.016),rear(.781,.385,.016),rear(.992,.272,.014),rear(.831,.151,.014));
   for(const x of [.495,.735])plate(voidM,rear(x,.146,.042),rear(x,.333,.066),[s*x,.256,-1.87],[s*x,.061,-1.871]);
   rod(trim,.009,rear(.34,.284,.028),rear(.434,.361,.031),rear(.711,.38,.037),rear(.934,.253,.022));
   rod(carbon,.013,rear(.286,.143,.022),rear(.551,.122,.026),rear(.804,.153,.02),rear(.969,.232,.019));
   // Front air intakes and stepped lamps.
   block(voidM,s*.618,.352,2.286,.584,.293,.072);
   for(let i=0;i<4;i++)block(led,s*(.505+.112*i),.575+.014*i,2.298-i*.002,.091,.037,.041);
   rod(silver,.014,[0,.632,2.334],[.167*s,.594,2.333],[.239*s,.495,2.334],[.204*s,.207,2.334]);
  }
  block(carbon,0,.551,.047,1.591,.31,1.742);
  block(voidM,0,.397,2.31,.439,.409,.036);
  block(carbon,0,.162,2.18,1.973,.041,.338);
  block(voidM,0,.734,-2.265,.422,.065,.014);
  block(voidM,0,.415,-2.279,.682,.156,.025);
  block(carbon,0,.421,-2.296,.645,.133,.011);
  block(voidM,0,.217,-2.28,.494,.122,.028);
  block(trim,0,.282,-2.289,.628,.012,.024);
  // Fine geometric lettering stays visible both in the garage and in chase view.
  const letters={B:['110','101','110','101','110'],U:['101','101','101','101','111'],G:['111','100','101','101','111'],A:['010','101','111','101','101'],T:['111','010','010','010','010'],I:['111','010','010','010','111']};
  [...'BUGATTI'].forEach((c,i)=>letters[c].forEach((row,j)=>[...row].forEach((a,k)=>{
   if(a==='1')block(red,(3-i)*.044+(1-k)*.008,.754-j*.006,-2.277,.008,.006,.004);
  })));
  rod(silver,.005,[-.043,.867,-2.122],[0,.875,-2.179],[.046,.867,-2.122]);
  // Hand-drawn gold script on the rear plate.
  const signature=[
   [[-4,1],[0,6],[-1,0],[4,7],[2,0],[5,3],[4.4,0],[6,1],[8,3],[7,0],[6,0],[10,2],[12,6],[9,0],[12,2],[13,3],[13,1],[15,3]],
   [[8,4],[14,4]],[[18,2],[17,3],[15,2],[15,0],[17,1],[18,3],[17,0],[20,2],[22,6],[19,0],[23,2]],
   [[5.6,4.7],[5.9,5.1]], [[-2,-2],[8,-.5],[20,-1]]
  ];
  for(const path of signature)for(let j=1;j<path.length;j++)
   rod(gold,.003,...path.slice(j-1,j+1).map(([x,y])=>[(9-x)*.011,.399+y*.009,-2.306]));
 }
 finish();
 return wheels(f2);
}
