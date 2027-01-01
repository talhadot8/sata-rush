// Run from the extracted game folder with Node 24 or later.
// node --import ./QA/load.mjs QA/handling.mjs
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {VEHICLE as C,advanceCar,Player,Rival,RaceClock,TireTrails,collide,wheelAngle} from '../resources/app/game/js/physics.js'
import {DriverInput} from '../resources/app/game/js/controls.js'
import {control} from '../resources/app/game/js/hand.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'

// A flat pad without walls, so a manoeuvre can take all the room it needs.
const pad={...MAPS[2],poly:[[-9000,0,100],[9000,0,100],[9000,-500,100],[-9000,-500,100]],start:2000,height:()=>10}
const LEVEL=75
const deg=180/Math.PI
const near=(a,b,tol=.00001)=>assert(Math.abs(a-b)<tol,a+' differs from '+b)
const between=(x,a,b,what)=>assert(x>=a&&x<=b,`${what}: ${x} is outside ${a} to ${b}`)
const speed=p=>Math.hypot(p.u,p.v)*3.6
const slip=p=>Math.atan2(p.v,Math.abs(p.u))*deg

function rig(kmh=0,map=pad,s=0){
 if(T.map!==map)T.setMap(map)
 const p=new Player(),d=new DriverInput(),marks=new TireTrails(),clock=new RaceClock()
 p.reset(s,0);p.u=kmh/3.6;p.prog=s
 if(map===pad)p.walls=function(){this.loc.lat=this.shoulder?9:0}
 const r={p,d,marks,clock,yaw:p.yaw,radius:C.radius,level:LEVEL,time:0,distance:0,impact:0}
 r.step=h=>{
  const c=d.sample(h,p,r.level,r.radius),x=p.x,z=p.z
  advanceCar(p,c,[],[],true,true)
  marks.step(p)
  r.time+=h
  r.distance+=Math.hypot(p.x-x,p.z-z)
  r.impact=Math.max(r.impact,p.hit)
  assert([p.x,p.z,p.yaw,p.u,p.v,p.r,p.steer,p.frontRotation,p.rearRotation,p.ax,p.ay].every(Number.isFinite))
  assert(p.front.use<=1+1e-9&&p.rear.use<=1+1e-9)
  r.each?.(p)
  return c
 }
 r.down=(...keys)=>keys.forEach(k=>d.event(k,true))
 r.up=(...keys)=>keys.forEach(k=>d.event(k,false))
 r.run=(seconds,fps=120)=>{for(let i=0;i<Math.round(fps*seconds);i++)clock.advance(1/fps,r.step)}
 r.until=(done,limit)=>{while(!done(p)){r.run(1/120);assert(r.time<limit,'still waiting after '+limit+' s')}}
 return r
}

// ---- Engine, parking speed geometry and steering direction
{
 const launch=rig()
 launch.p.brake=1;launch.down('w')
 launch.until(p=>speed(p)>=100,4)
 between(launch.time,2.45,2.7,'0 to 100 km/h')
 launch.run(57)
 near(speed(launch.p),316.5,.8);near(launch.p.v,0);near(launch.p.r,0)
 launch.up('w');launch.run(1);assert(speed(launch.p)<310)
 console.log('0 to 100 km/h and top speed passed')
}
for(const radius of [3.1,3.4,6]){
 const t=rig(8)
 t.radius=radius;t.down('a');t.run(.6)
 near(t.p.u/t.p.r,radius,.02)
 const left=wheelAngle(t.p.steer,1),right=wheelAngle(t.p.steer,-1)
 assert(left>right&&right>0)
}
for(const kmh of [6,45,85,180,280])for(const key of ['a','d']){
 const t=rig(kmh),dir=key==='a'?1:-1
 t.down(key);t.run(.4)
 assert((t.p.yaw-t.yaw+slip(t.p)/deg)*dir>.01)
 assert(!t.p.drifting)
 t.up(key);t.run(.4);near(t.p.steer,0)
}
console.log('Turning radius and steering passed')

// ---- Brakes
const stopFrom=(kmh,key)=>{const t=rig(kmh);t.down(key);t.until(p=>speed(p)<.01,12);return t}
for(const [kmh,least,most] of [[100,2,2.3],[200,3.3,4],[300,4.5,5.05]]){
 const service=stopFrom(kmh,'s'),hand=stopFrom(kmh,' ')
 between(service.time,least,most,'S from '+kmh)
 assert(hand.time>service.time*1.4,'Space must be the weaker brake')
 near(hand.p.yaw,hand.yaw);near(hand.p.v,0)
 console.log(kmh+' km/h to zero: S',service.time.toFixed(2)+' s',service.distance.toFixed(0)+' m, Space',hand.time.toFixed(2)+' s',hand.distance.toFixed(0)+' m')
}
for(const key of ['s',' ']){
 const t=rig(160)
 t.down(key);t.run(.05);t.up(key);t.run(.15)
 near(t.p.brake,0);near(t.p.handbrake,0)
 const released=speed(t.p)
 t.run(1);between(released-speed(t.p),0,12,'coasting after a tap')
 assert(speed(t.p)>130)
}
{
 const t=rig(85)
 t.down('w',' ');t.run(.3);const locked=t.p.wheelSpin,before=t.p.u
 t.up(' ');t.run(.3)
 assert(locked<.1&&t.p.u>before)
}
// S in a corner: the turn rate changes smoothly and never turns into something else.
for(const kmh of [80,120,180,240])for(const key of ['a','d']){
 const t=rig(kmh)
 t.down('w',key);t.run(.9)
 const before=Math.abs(t.p.r)
 let last=t.p.r,jump=0,least=1e9,most=0
 t.each=p=>{jump=Math.max(jump,Math.abs(p.r-last));last=p.r;least=Math.min(least,Math.abs(p.r));most=Math.max(most,Math.abs(p.r))}
 t.up('w');t.down('s');t.run(.6)
 assert(jump*deg<1,'turn rate jumps '+jump*deg)
 assert(least/before>.6&&most/before<1.35,`turn rate at ${kmh} goes from ${least/before} to ${most/before} of the start`)
 assert(!t.p.drifting)
}
console.log('Brake release and braking in a corner passed')

// ---- Reverse
{
 const t=rig(30)
 t.down('s');t.until(p=>p.u===0,2);const stopped=t.time
 t.until(p=>p.u<-.05,4);between(t.time-stopped,.15,.4,'reverse delay')
 t.down('arrowright');t.run(1);assert(t.p.u<0&&t.p.r>0)
 t.up('arrowright');t.run(4);near(speed(t.p),25.2,.2)
 t.up('s');t.down('w');t.run(1.2);assert(t.p.u>0)
}

// ---- Keys: aliases, opposite keys, taps, reset
{
 const t=rig(60)
 t.down('a','arrowleft','w','w');t.up('a');t.run(.1);assert(t.p.steer>0)
 t.down('d');t.run(.4);near(t.p.steer,0)
 t.up('arrowleft');t.run(.1);assert(t.p.steer<0)
 t.d.reset();t.run(.4);near(t.p.steer,0);near(t.p.gas,0)
 const still=rig(0);still.down('a');still.run(1);near(still.p.yaw,still.yaw)
 const tap=rig(60);tap.down('a');tap.up('a');tap.run(.2);assert(tap.p.yaw>tap.yaw)
}
console.log('Reverse and key handling passed')

// ---- Hand control: thumb up pulls the handbrake, whatever the keyboard does
{
 const t=rig(85)
 const c=t.d.sample(1/120,t.p,LEVEL,C.radius,{...control({thumbUp:true,center:.65}),src:'hand'})
 assert(c.handbrake&&c.steer>.5&&c.gas>0)
 const brake=t.d.sample(1/120,t.p,LEVEL,C.radius,{...control({closed:true}),src:'hand'})
 assert(brake.brake===1&&!brake.handbrake)
}

// ---- The result does not depend on the display
{
 const play=(map,fps)=>{
  const t=rig(95,map),keys={12:['w',1],60:['a',1],108:[' ',1],120:[' ',0],200:['a',0],210:['d',1],240:['s',1],252:['s',0],300:['d',0]}
  let n=0
  const step=h=>{const e=keys[n++];if(e)t.d.event(e[0],!!e[1]);return t.step(h)}
  for(let i=0;i<fps*3;i++)t.clock.advance(1/fps,step)
  return [t.p.x,t.p.z,t.p.u,t.p.v,t.p.yaw,t.p.r]
 }
 for(const map of [pad,...MAPS]){
  const base=play(map,120)
  for(const fps of [15,20,30,60,90,144,240])assert.deepEqual(play(map,fps),base)
 }
 console.log('Same drive at 15 to 240 frames a second on every map')
}

// ---- Shoulder, barrier and car contact
{
 const t=rig(120)
 t.p.shoulder=true;t.p.loc.lat=9;t.down('w','a');t.run(1.5)
 assert(t.p.off&&!t.p.drifting&&Math.abs(slip(t.p))<12)
 const road=stopFrom(100,'s'),dirt=rig(100)
 dirt.p.shoulder=true;dirt.p.loc.lat=9;dirt.down('s');dirt.until(p=>speed(p)<.01,8)
 assert(dirt.time>road.time*1.3)
 const wall=rig(160,MAPS[2]);wall.down('w','a');wall.run(2)
 assert(wall.impact>0&&Math.abs(wall.p.loc.lat)<=T.WALL-1.35+.001)
 const a=rig(110),rival=new Rival(0);rival.reset(3,0);collide(a.p,[rival])
 assert(a.p.hit>0&&a.p.u<110/3.6&&rival.u>0)
 console.log('Shoulder, barrier and car contact passed')
}

// ---- A simple keyboard driver against the rivals, one lap of every map
const limits=m=>{
 const grip=m.grip||1,v=Float32Array.from(T.K,k=>Math.min(C.topSpeed,Math.sqrt(13*grip/Math.max(Math.abs(k),1e-4))))
 for(let n=2*T.N;n>0;n--){const i=T.idx(n);v[i]=Math.min(v[i],Math.sqrt(v[T.idx(n+1)]**2+2*9*grip*T.STEP))}
 return v
}
function drive(t,limit){
 const {p,d}=t,key=(k,on)=>{if(on!==d.held.has(k))d.event(k,on)}
 const pace=Math.hypot(p.u,p.v),q=T.at(p.loc.s+8+.45*pace,0),dx=q.x-p.x,dz=q.z-p.z
 const off=T.wrapA(Math.atan2(dx,dz)-p.yaw-.5*Math.atan2(p.v,Math.max(5,p.u)))
 const need=2*Math.sin(off)/Math.hypot(dx,dz)*pace-p.r
 const allowed=limit[T.idx(Math.round((p.loc.s+pace*.12)/T.STEP))]
 key('a',need>.06);key('d',need<-.06);key('s',pace>allowed*1.03);key('w',pace<allowed)
}
for(const m of MAPS){
 const t=rig(0,m,-51),field=Array.from({length:5},(_,i)=>new Rival(i)),limit=limits(m)
 field.forEach((r,i)=>r.reset(-9-i*8.5,i%2?3:-3))
 let hits=0,touching=false,mine=0
 const finish=field.map(()=>0)
 while(!mine||finish.includes(0)){
  drive(t,limit)
  const c=t.d.sample(1/120,t.p,LEVEL,C.radius)
  advanceCar(t.p,c,field,[],true,true)
  t.time+=1/120
  if(t.p.hit>.05&&!touching)hits++
  touching=t.p.hit>.05
  if(!mine&&t.p.prog>=T.LEN)mine=t.time
  field.forEach((r,i)=>{if(!finish[i]&&r.prog>=T.LEN)finish[i]=t.time})
  assert(t.time<240,m.id+': a lap takes too long')
 }
 assert(hits<=2,m.id+': '+hits+' wall hits')
 between(mine/Math.min(...finish),.85,1.03,m.id+' lap against the fastest rival')
 console.log(m.id.padEnd(7),'keyboard driver',mine.toFixed(1)+' s, rivals',Math.min(...finish).toFixed(1),'to',Math.max(...finish).toFixed(1)+' s, wall hits',hits)
}

// ---- Random keys in traffic
let seed=42;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
let ticks=0,spent=0
for(const m of MAPS){
 const t=rig(115,m),field=Array.from({length:5},(_,i)=>new Rival(i))
 field.forEach((r,i)=>r.reset(25+i*9,0))
 for(let i=0;i<3600;i++){
  if(i%45===0)for(const key of ['w','a','d',' ','s'])t.d.event(key,random()<(key==='w'?.82:.18))
  const c=t.d.sample(1/120,t.p,LEVEL,C.radius),start=performance.now()
  advanceCar(t.p,c,field,field,true,true)
  spent+=performance.now()-start
  assert([t.p.x,t.p.z,t.p.u,t.p.v,t.p.r,t.p.yaw,...field.map(q=>q.u)].every(Number.isFinite))
  assert(Math.abs(t.p.loc.lat)<=T.WALL-1.35+.01)
  ticks++
 }
}
console.log('Six-car stress ticks',ticks,'mean physics ms per tick',(spent/ticks).toFixed(4))
