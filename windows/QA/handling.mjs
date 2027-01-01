// Run from the extracted game folder with Node 24 or later.
// node --import ./QA/load.mjs QA/handling.mjs
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {VEHICLE as C,advanceCar,Player,Rival,RaceClock,TireTrails,collide,wheelAngle} from '../resources/app/game/js/physics.js'
import {DriverInput} from '../resources/app/game/js/controls.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'
const straight={...MAPS[2],poly:[[-6000,0,100],[6000,0,100],[6000,-500,100],[-6000,-500,100]],start:2000,height:()=>10}
const deg=180/Math.PI
const near=(a,b,tol=.00001)=>assert(Math.abs(a-b)<tol,a+' differs from '+b)
const speed=p=>Math.hypot(p.u,p.v)*3.6
const slip=p=>Math.atan2(p.v,Math.abs(p.u))*deg
function rig(kmh=0,map=straight,s=0){
 if(T.map!==map)T.setMap(map)
 const p=new Player(),d=new DriverInput(),marks=new TireTrails(),clock=new RaceClock()
 p.reset(s,0);p.u=kmh/3.6;p.prog=s
 const yaw=p.yaw
 let count=0, peak=0, impact=0, distance=0,stop=0,steering=75,radius=C.radius
 const step=h=>{
  const c=d.sample(h,p,steering,radius)
  const x=p.x,z=p.z
  advanceCar(p,c,[],[],true,true)
  marks.step(p)
  count++;distance+=Math.hypot(p.x-x,p.z-z)
  assert([p.x,p.z,p.yaw,p.u,p.v,p.r,p.steer,p.frontRotation,p.rearRotation,p.ax,p.ay].every(Number.isFinite))
  assert(p.front.use<=1+1e-9&&p.rear.use<=1+1e-9)
  if(!stop&&kmh&&speed(p)<.001)stop=count/C.hz
  if(p.u>9)peak=Math.max(peak,Math.abs(slip(p)))
  impact=Math.max(impact,p.hit)
  return c
 }
 return {p,marks,d,clock,yaw,step,down:(...keys)=>keys.forEach(k=>d.event(k,true)),up:(...keys)=>keys.forEach(k=>d.event(k,false)),
 run(seconds,fps=60){for(let i=0;i<Math.round(fps*seconds);i++)clock.advance(1/fps,step)},
 set radius(v){radius=v},set level(v){steering=v},get peak(){return peak},get impact(){return impact},get stop(){return stop},get dist(){return distance}}
}
let a=rig()
a.down('w');a.run(60)
console.log('Flat straight km/h at 60 s',speed(a.p))
near(speed(a.p),316.8,.6);near(a.p.v,0);near(a.p.r,0);assert(!a.impact)
a.up('w');a.run(1);assert(speed(a.p)<310)
for(const n of [3.1,3.4,6]){
 let t=rig(8);t.radius=n;t.down('a');t.run(.2)
 near(t.p.u/t.p.r,n)
 const lf=wheelAngle(t.p.steer,1),rf=wheelAngle(t.p.steer,-1)
 assert(lf>rf&&rf>0)
 console.log('Rear axle radius, virtual steering angle',n,(t.p.steer*deg).toFixed(2))
}
for(const s of [6,45,85,180,280])for(const key of ['a','d']){
 const t=rig(s);t.down(key);t.run(.3)
 const dir=key==='a'?1:-1
 assert((t.p.yaw-t.yaw+slip(t.p)/deg)*dir>.01)
 assert(!t.p.drifting)
 t.up(key);t.run(.25);near(t.p.steer,0)
}
a=rig(140);a.down('s');a.run(4);assert(a.stop>3&&a.stop<4)
console.log('Service stop from 140 km/h seconds',a.stop)
a.down('arrowright');a.run(1);assert(a.p.u<0&&a.p.r>0)
a=rig();a.down('s');a.run(5);near(speed(a.p),25.2,.2)
a.up('s');a.down('w');a.run(1.2);assert(a.p.u>0)
a=rig(90);a.down('s','a');a.run(.4);assert(speed(a.p)<80&&a.p.yaw>a.yaw)
for(const side of ['a','d']){
 const t=rig(85);t.down('w',side,' ');t.run(.4)
 assert(t.p.drifting&&t.marks.count>0&&t.p.smoke>.2&&Math.abs(t.p.v)>.5&&Math.abs(t.p.v)<.7)
 const before=t.p.u
 t.up(side,' ');t.run(.6);assert(t.p.u>before&&Math.abs(slip(t.p))<1&&!t.impact)
 const other=rig(85);other.down('w',side,' ');other.run(.4);other.up(side,' ');other.down(side==='a'?'d':'a');other.run(.24);other.up('a','d');other.run(.36)
 const angle=r=>Math.abs((r.p.yaw-r.yaw)*deg)
 assert(angle(other)<angle(t))
 near(t.peak,1.80435,.005);near(angle(t),25.435,.01);near(angle(other),23.052,.01)
 console.log(side,'peak slip, settled heading change, countersteered heading change',t.peak,angle(t),angle(other))
}
let n=0,base
for(const fps of [15,20,30,60,90,120,144,240]){
 for(const m of MAPS){
  let t=rig(100,m)
  t.down('w',' ');t.run(2,fps);assert(t.stop>1.7&&t.stop<=1.8);assert(!t.impact)
  t.up(' ');t.run(.2,60);assert(t.p.u>0)
  n++
 }
 const b=rig(85)
 b.down('w','d',' ');let step=0;for(let f=0;f<fps;f++)b.clock.advance(1/fps,h=>{if(step++===48)b.up('d',' ');return b.step(h)})
 const state=[b.p.x,b.p.z,b.p.u,b.p.v,b.p.yaw,b.p.r]
 if(!base)base=state
 assert.deepEqual(state,base)
}
console.log(n,'stops within 1.80 s, matching drift end states')
a=rig(100);a.down(' ');a.run(1.8);console.log('100 km/h stopping distance',a.dist)
near(a.dist,24.94213,.001)
a=rig(60);a.down('a','arrowleft','w','w');a.up('a');a.run(.1);assert(a.p.steer>0)
a.down('d');a.run(.1);near(a.p.steer,0)
a.up('arrowleft');a.run(.1);assert(a.p.steer<0)
a.d.reset();a.run(.3);near(a.p.steer,0);near(a.p.gas,0)
a=rig(0);a.down('a');a.run(1);near(a.p.yaw,a.yaw)
a=rig(80);a.down(' ');a.up(' ');a.run(2);near(a.p.u,0)
a=rig(85);a.down('w');a.run(.15);a.down(' ');a.run(.2);let prev=a.p.u;a.up(' ');a.run(1/120,120);assert(a.p.u>prev)
a=rig(85,MAPS[8],221);a.p.gas=1;a.down('w','d');a.run(130/60);a.up('d');a.run(50/60);assert(!a.impact)
a=rig(86,MAPS[1],218);a.level=100;a.p.gas=1;a.down('w','d',' ');a.run(.45);a.up('d');a.run(.05);a.up(' ');a.run(.05);a.down('d');a.run(1.65);assert(!a.impact)
console.log('Key changes, taps, reset, grip and drift corners passed')
a=rig(160);a.down('w','a');a.run(2);assert(a.impact>0&&Math.abs(a.p.loc.lat)<=T.WALL-1.35+.001)
a=rig(110);const rival=new Rival(0);rival.reset(3,0);collide(a.p,[rival]);assert(a.p.hit>0&&a.p.u<110/3.6&&rival.u>0)
console.log('Barrier and car contact passed')
let seed=42;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const start=performance.now();let ticks=0
for(const m of MAPS){
 const t=rig(115,m),field=Array.from({length:5},(_,i)=>new Rival(i))
 field.forEach((r,i)=>r.reset(25+i*9,0))
 for(let i=0;i<3600;i++){
  if(i%45===0)for(const key of ['w','a','d',' ','s'])t.d.event(key,random()<(key==='w'?.82:.18))
  const c=t.d.sample(1/120,t.p,75,3.4)
  advanceCar(t.p,c,field,field,true,true)
  assert([t.p.x,t.p.z,t.p.u,t.p.v,t.p.r,t.p.yaw,...field.map(q=>q.u)].every(Number.isFinite))
  assert(Math.abs(t.p.loc.lat)<=T.WALL-1.35+.01)
  ticks++
 }
}
console.log('Six-car stress ticks',ticks,'mean physics ms per tick',(performance.now()-start)/ticks)
a=rig();a.p.brake=1;a.down('w')
let last=0
for(let j=0;j<500;j++){
 a.run(1/120,120);assert(a.p.u>last);last=a.p.u
 if(speed(a.p)>=100){console.log('Launch 0 to 100 km/h seconds',(j+1)/120);break}
}
assert(speed(a.p)>=100)
const {control}=await import('../resources/app/game/js/hand.js')
a=rig(85)
for(let i=0;i<48;i++){
 const thumb=control({thumbUp:true,center:.65})
 advanceCar(a.p,a.d.sample(1/120,a.p,75,3.4,{...thumb,src:'hand'}),[],[],true,true)
}
assert(a.p.drifting&&a.p.handbrake===1)
console.log('Simulated thumb steering and drift passed')
