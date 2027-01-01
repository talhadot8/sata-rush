// Keyboard drivers on all 11 maps: one lap alone, one in traffic against the rivals, then random keys.
// node --import ./QA/load.mjs QA/laps.mjs
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {advanceCar,Rival,VEHICLE as C} from '../resources/app/game/js/physics.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'
import {rig,racingLine,GripDriver,HZ,LEVEL} from './driver.mjs'

const grid=i=>[-9-i*8.5,i%2?3:-3]
function lap(map,line,field){
 const r=rig(0,{map,s:grid(5)[0],lat:grid(5)[1]}),driver=new GripDriver(r,line,{corner:11.8})
 field.forEach((rival,i)=>rival.reset(...grid(i)))
 const finish=field.map(()=>0)
 let mine=0,hits=0,touching=false,angle=0
 while(!mine||finish.includes(0)){
  driver.drive()
  advanceCar(r.p,r.d.sample(1/HZ,r.p,LEVEL,C.radius),field,field,true,true)
  r.time+=1/HZ
  if(r.p.hit>.05&&!touching)hits++
  touching=r.p.hit>.05
  angle=Math.max(angle,Math.abs(r.slip()))
  if(!mine&&r.p.prog>=T.LEN)mine=r.time
  field.forEach((rival,i)=>{if(!finish[i]&&rival.prog>=T.LEN)finish[i]=r.time})
  assert(r.time<240,map.id+': a lap takes too long')
 }
 return {mine,hits,angle,best:Math.min(...finish),worst:Math.max(...finish)}
}
let ratios=0
for(const map of MAPS){
 T.setMap(map)
 const line=racingLine(4),alone=lap(map,line,[]),race=lap(map,line,Array.from({length:5},(_,i)=>new Rival(i)))
 assert(alone.hits<=3,`${map.id}: ${alone.hits} wall hits alone`)
 assert(alone.angle<60,`${map.id}: slid to ${alone.angle} degrees`)
 const ratio=alone.mine/race.best
 ratios+=ratio/MAPS.length
 assert(ratio>.88&&ratio<1.1,`${map.id}: ${ratio} of the fastest rival's lap`)
 console.log(map.id.padEnd(7),`alone ${alone.mine.toFixed(1)} s, in traffic ${race.mine.toFixed(1)} s, rivals ${race.best.toFixed(1)} to ${race.worst.toFixed(1)} s, widest slide ${alone.angle.toFixed(0)} deg, wall hits ${alone.hits}`)
}
assert(ratios>.93&&ratios<1.03,`races must be close, not ${ratios}`)

// ---- Random keys in traffic
let seed=42
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
let ticks=0,spent=0
for(const map of MAPS){
 const r=rig(115,{map}),field=Array.from({length:5},(_,i)=>new Rival(i))
 field.forEach((rival,i)=>rival.reset(25+i*9,0))
 for(let i=0;i<6000;i++){
  if(i%45===0)for(const key of ['w','a','d',' ','s'])r.key(key,random()<(key==='w'?.8:.2))
  const command=r.d.sample(1/HZ,r.p,LEVEL,C.radius),start=performance.now()
  advanceCar(r.p,command,[],field,true,true)
  spent+=performance.now()-start
  for(const rival of field)rival.step(1/HZ,field,r.p,true)
  const {p}=r
  assert([p.x,p.y,p.z,p.u,p.v,p.r,p.yaw,p.heave,p.pitch,p.roll,p.drivetrain.rpm,...p.wheels.flatMap(w=>[w.load,w.omega,w.forceX,w.forceY,w.height])].every(Number.isFinite),map.id)
  assert(Math.abs(p.loc.lat)<=T.WALL-1.35+.01&&Math.abs(p.roll)<.2&&Math.abs(p.pitch)<.2&&Math.abs(p.heave)<.3,`${map.id}: roll ${p.roll}, pitch ${p.pitch}, heave ${p.heave}`)
  ticks++
 }
}
const cost=spent/ticks*1000
console.log(`${ticks} ticks of random keys, ${cost.toFixed(1)} microseconds for the player's car per tick`)
assert(cost<40,'the simulation is too slow')
