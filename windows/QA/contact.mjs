// Cars and fences are solid: nothing goes through them and nothing sticks to them.
// node --import ./QA/load.mjs QA/contact.mjs
import assert from 'node:assert/strict'
import {Rival,VEHICLE as C,collide} from '../resources/app/game/js/physics.js'
import {hitCar} from '../resources/app/game/js/collision.js'
import {CARS,carSetup} from '../resources/app/game/js/cars.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'
import {GripDriver,HZ,behind,deg,pad,racingLine,rig} from './driver.mjs'

const CANYON=MAPS.find(map=>map.id==='canyon')
const headingOf=p=>T.wrapA(p.yaw-T.yawAt(p.loc.s))*deg
const pace=p=>Math.hypot(p.u,p.v)
let seed=11
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
// On the right (side 1) or left, pointing `angle` degrees at the fence.
function towards(side,angle,kmh,{map=CANYON,s=300,setup}={}){
 const r=rig(kmh,{map,s,lat:side*6.5,setup})
 r.p.yaw-=side*angle/deg
 r.down('w')
 r.until(p=>p.hit>.02||r.time>5.9,6)
 return r
}

// ---- The body stays on the road side of the fence: every car and circuit, every angle, random keys
let deepest=-Infinity,hits=0
Object.keys(CARS).forEach((id,n)=>MAPS.forEach((map,m)=>{
 T.setMap(map)
 for(let i=0;i<6;i++){
  const r=rig(random()*300,{map,s:random()*T.LEN,lat:(random()*2-1)*7,setup:carSetup(id)}),keys=['w','a','d','s',' ']
  r.p.yaw+=(random()*2-1)*Math.PI
  let touched=false
  for(let k=0;k<8;k++){
   for(const key of keys)r.key(key,random()<(key==='w'?.7:.3))
   r.run(.5,p=>{
    deepest=Math.max(deepest,behind(p))
    touched||=p.hit>.02
    assert([p.x,p.z,p.yaw,p.u,p.v,p.r].every(Number.isFinite)&&Math.abs(p.r)<20,`${id} on ${map.id}: turns ${p.r} rad/s`)
   })
  }
  hits+=touched
 }
}))
assert(hits>200&&deepest<.02,`${hits} hits, ${deepest} m into a fence`)
console.log(`${hits} random crashes of every car on every circuit, never more than ${(Math.max(0,deepest)*1000).toFixed(0)} mm into a fence`)

// ---- A hit costs speed, and a glancing one turns the car along the fence by itself
for(const side of [-1,1])for(const angle of [3,10,20,35])for(const kmh of [40,100,180,260]){
 const r=rig(kmh,{map:CANYON,s:300,lat:side*6.5})
 r.p.yaw-=side*angle/deg
 let before=0
 r.down('w')
 r.until(p=>{const hit=p.hit>.02;if(!hit)before=pace(p);return hit||r.time>5.9},6)
 assert(pace(r.p)<before+.2,'a hit never makes the car faster')
 r.run(2)
 assert(-side*headingOf(r.p)<8,`${angle} degrees at ${kmh} km/h: still points ${-side*headingOf(r.p)} degrees into the fence after 2 s`)
 assert(pace(r.p)*3.6>kmh*.6,`${angle} degrees at ${kmh} km/h leaves ${pace(r.p)*3.6} km/h`)
}

// ---- Nobody stays at a fence. With throttle and steering alone, from any angle
T.setMap(CANYON)
const line=racingLine()
let slowest=0
for(const side of [-1,1])for(const angle of [10,35,50,70,88])for(const kmh of [20,60,120,200]){
 const r=towards(side,angle,kmh),driver=new GripDriver(r,line),from=r.time
 r.up('w')
 try{r.until(p=>{driver.drive();return r.time-from>.3&&Math.abs(p.loc.lat)<6.5&&p.u>15},9)}
 catch{assert.fail(`stuck after a hit at ${angle} degrees and ${kmh} km/h`)}
 slowest=Math.max(slowest,r.time-from)
}
console.log(`Back on the road at speed after every hit, in ${slowest.toFixed(1)} s at most`)

// ---- Reverse: from a fence, and on slopes both ways
for(const angle of [30,60,88]){
 const r=towards(1,angle,40)
 r.up('w');r.down('s');r.run(3)
 assert(r.p.u<-3,`reverse does not leave the fence at ${angle} degrees: ${r.p.u} m/s`)
}
for(const way of [-1,1]){
 const s=Array.from({length:T.N},(_,i)=>i*T.STEP).reduce((a,b)=>T.slopeAt(b)*way>T.slopeAt(a)*way?b:a)
 const r=rig(40,{map:CANYON,s})
 r.down('s');r.run(3)
 assert(r.p.u<-3,`no reverse on a slope of ${T.slopeAt(s)}`)
}
console.log('Reverse works at a fence and on every slope')

// ---- Cars against cars
const apart=(p,o)=>{const at=T.at(o.prog,o.lat);return hitCar({...p,worldVel:()=>[0,0],setWorldVel(){}},{hull:p.hull,x:at.x,z:at.z,yaw:o.yaw,mass:1500,vx:0,vz:0})?.depth??0}
for(const [what,angle,lat,ahead,kmh,rivalKmh] of [['rear end',0,0,12,160,60],['side swipe',8,3,1,120,110],['crossing it',90,8,0,40,0],['offset',0,1.4,10,120,40]]){
 const r=rig(kmh,{map:pad,s:100,lat}),rival=new Rival(0),{p}=r
 p.walls=()=>{}
 rival.reset(100+ahead,0)
 rival.u=rivalKmh/3.6
 p.yaw+=angle/deg
 const before=pace(p)**2+rival.u**2
 let hit=0,energy=0,most=0
 for(let i=0;i<HZ*2;i++){
  for(let k=0;k<C.substeps;k++){
   p.step(1/HZ/C.substeps,{gas:0,brake:0,steer:0,level:75})
   p.prog=p.loc.s
   collide(p,[rival])
  }
  rival.s+=rival.u/HZ;rival.prog+=rival.u/HZ;rival.lat+=rival.lv/HZ
  hit=Math.max(hit,p.hit)
  energy=Math.max(energy,pace(p)**2+rival.u**2+rival.lv**2)
  most=Math.max(most,apart(p,rival))
 }
 assert(hit>.05,`${what}: no contact`)
 assert(most<.12,`${what}: ${most} m into the other car`)
 assert(energy<=before*1.02,`${what}: a hit adds energy`)
}
// Between a car and the fence: neither gives way to the inside of the other.
{
 const r=rig(100,{map:CANYON,s:300,lat:9.9}),rival=new Rival(0),{p}=r
 rival.reset(300,7.2);rival.u=p.u
 for(let i=0;i<HZ;i++){r.step(1/HZ);rival.lv=3;rival.lat+=rival.lv/HZ;rival.s=rival.prog=p.loc.s;collide(p,[rival]);assert(behind(p)<.02,`pushed ${behind(p)} m into the fence`)}
}
console.log('Cars push, turn and slow each other, and never through a fence')
