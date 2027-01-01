// What the driver sees: body on its springs, wheels, rubber marks, barrier contact and the chase camera.
// node --import ./QA/load.mjs QA/motion.mjs
import assert from 'node:assert/strict'
import {Player,RaceClock,TireTrails,advanceCar,VEHICLE as C} from '../resources/app/game/js/physics.js'
import {DriverInput} from '../resources/app/game/js/controls.js'
import {ChaseView} from '../resources/app/game/js/chase.js'
import {EDGE_BLUR} from '../resources/app/game/js/motion.js'
import * as T from '../resources/app/game/js/track.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import {rig,pad,deg,HZ} from './driver.mjs'
const near=(a,b,tol=2e-5)=>assert(Math.abs(a-b)<tol,a+' differs from '+b)
const between=(x,a,b,what)=>assert(x>=a&&x<=b,`${what}: ${x} is outside ${a} to ${b}`)
assert(EDGE_BLUR>.115&&EDGE_BLUR<.14)

// ---- The body moves like a heavy thing on springs: small bumps, no steps
for(const [kmh,least,most] of [[60,.3,12],[150,.5,16],[280,1,25]]){
 const r=rig(kmh);r.cruise(1,kmh)
 const heave=[];r.cruise(3,kmh,p=>heave.push(p.heave*1000))
 between(Math.max(...heave)-Math.min(...heave),least,most,`body movement at ${kmh} km/h in mm`)
}
{
 const r=rig(130),last={}
 let steps={heave:0,pitch:0,roll:0}
 const watch=p=>{for(const k in steps){if(k in last)steps[k]=Math.max(steps[k],Math.abs(p[k]-last[k]));last[k]=p[k]}}
 r.down('w','a');r.run(1,watch);r.up('a');r.down('d','s');r.run(1,watch);r.up('s');r.down(' ');r.run(1,watch)
 assert(steps.roll*deg<.5&&steps.pitch*deg<.3&&steps.heave<.006,'the body jumps: '+JSON.stringify(steps))
 // The nose answers the wheel first, the body leans after it.
 const turn=rig(100);let yaw=0,roll=0
 turn.cruise(.3,100);turn.down('a');const from=turn.time
 turn.cruise(1,100,p=>{if(!yaw&&p.r>.1)yaw=turn.time-from;if(!roll&&p.roll*deg>1.8)roll=turn.time-from})
 between(yaw,.02,.14,'turn-in');between(roll,yaw+.06,.5,'the body takes a moment to lean')
}
// Wheels turn at their own speed: locked by the handbrake, faster than the road at a launch.
{
 const r=rig(100),front=r.p.frontRotation
 r.run(1);near(r.p.frontRotation-front,r.distance/C.wheelRadius,1)
 r.down(' ');r.run(.3);const rear=r.p.rearRotation,rolling=r.p.frontRotation;r.run(.3)
 near(r.p.rearRotation,rear,.01);assert(r.p.frontRotation>rolling+10)
 // Halfway between two ticks the picture shows the middle of both.
 const seen=r.p.view(.5);near(seen.heave,(r.p.prev.heave+r.p.heave)/2,1e-9);near(seen.rideRL,(r.p.prev.rideRL+r.p.rideRL)/2,1e-9)
}
// Rubber marks and smoke come from the tyre that slides.
{
 const marks=(kmh,keys,seconds)=>{const r=rig(kmh),t=new TireTrails();let smoke=0;r.down(...keys);r.run(seconds,p=>{t.step(p);smoke=Math.max(smoke,p.smoke)});return {count:t.count,smoke,t}}
 assert(marks(0,['w'],1).count>2,'a launch leaves marks');assert(marks(100,['a',' '],1).count>20&&marks(100,['a',' '],1).smoke>.6)
 const calm=marks(100,['w'],1);assert(calm.count===0&&calm.smoke<.05)
 const long=marks(140,['w','a',' '],8).t;assert(long.count<=long.vertices.length/18&&long.vertices.every(Number.isFinite))
}
console.log('Body movement, wheels, marks and smoke passed')

// ---- Barrier
const p=new Player()
let count=0
for(const map of MAPS){
 T.setMap(map)
 for(const side of [-1,1])for(const closing of [-1,0,.05,.3,1,3,7,10,15,30,70]){
  p.reset(0,0)
  const i=p.loc.i,tx=T.TX[i],tz=T.TZ[i],nx=-tz*side,nz=tx*side
  p.loc.lat=side*(T.WALL-1.35+.01)
  p.setWorldVel(20*tx+closing*nx,20*tz+closing*nz)
  p.walls()
  const [x,z]=p.worldVel(),vn=x*nx+z*nz
  near(Math.abs(p.loc.lat),T.WALL-1.35)
  near(x*tx+z*tz,20*(1-Math.min(.35,Math.max(0,closing)*.025)))
  if(closing>0){
   assert(vn<0&&vn>=-2.40001&&Math.abs(vn)<closing)
   if(closing>=2.5)near(vn,-Math.min(2.4,.24*closing))
  }else near(vn,closing)
  if(closing<=.35)near(p.wallPulse,0)
  else{
   near(p.wallSide,side)
   assert(p.suspension.rollRate*side>0,'the body leans towards the barrier')
   p.wallAge=.06
   p.loc.lat=side*(T.WALL-1.35+.01)
   p.setWorldVel(20*tx+closing*nx,20*tz+closing*nz)
   if(closing<10){p.walls();near(p.wallAge,.06)}
  }
  count++
 }
}
console.log('Boundary checks on all tracks, both sides',count)
T.setMap(MAPS[8])
for(const dir of [-1,1]){
 p.reset(0,0,193/3.6);p.gas=1;p.prog=0
 let impact=0,back=false
 for(let i=0;i<470&&!back;i++){
  // Into the barrier, then the driver steers away until the car is on the road again.
  const steer=i<130?0:impact?-dir:i<184?dir:0
  advanceCar(p,{gas:1,steer,src:'keys',brake:0,level:75},[],[],true,true)
  impact=Math.max(impact,p.wallPulse)
  assert(Math.abs(p.loc.lat)<=T.WALL-1.35+.00001)
  assert(dir*p.loc.lat>-.01)
  back=impact>0&&Math.abs(p.loc.lat)<T.HALF-1
 }
 assert(impact>.5&&back)
}
console.log('High speed left and right impact and recovery checks passed')

// ---- Chase camera: follows the travel, moves with the pedals, same at any display rate
// keys: [time, key, pressed]
function film(map,kmh,seconds,fps,keys=[]){
 T.setMap(map)
 const car=new Player(),driver=new DriverInput(),clock=new RaceClock(),camera=new ChaseView(),shots=[]
 car.reset(0,0,kmh/3.6);car.prog=0
 if(map===pad)car.walls=function(){this.loc.lat=0}
 camera.reset(car)
 let time=0
 const queue=[...keys]
 const step=h=>{
  while(queue.length&&queue[0][0]<=time+1e-9){const [,key,down]=queue.shift();driver.event(key,down)}
  time+=h
  const c=driver.sample(h,car,75,3.4)
  advanceCar(car,c,[],[],true,true)
  return c
 }
 for(let i=1;i<=seconds*fps;i++){
  clock.advance(1/fps,step)
  camera.step(1/fps,car.view(clock.alpha))
  shots.push({time:i/fps,yaw:camera.yaw.value,pull:camera.pull.value,nose:car.yaw,slip:Math.atan2(car.v,car.u)})
 }
 return shots
}
const launch=film(pad,0,1.5,120,[[0,'w',true]]).at(-1)
const braking=film(pad,200,1.5,120,[[0,'s',true]]).at(-1)
const cruise=film(pad,0,60,60,[[0,'w',true]]).at(-1)
assert(launch.pull>.7&&braking.pull<-1&&Math.abs(cruise.pull)<.1)
console.log('Camera distance change: launch',launch.pull.toFixed(2)+' m, braking',braking.pull.toFixed(2)+' m, top speed',cruise.pull.toFixed(2)+' m')

const flick=[[0,'w',true],[.1,'a',true],[.5,' ',true],[.62,' ',false],[2.5,'a',false],[2.5,'s',true]]
const slide=film(pad,120,4,144,flick)
const side=slide.find(s=>s.time>=2.4)
assert((side.nose-side.yaw)*deg>25,'a slide must show the side of the car')
const after=slide.at(-1)
assert(Math.abs(after.nose-after.yaw)*deg<1)
const reference=film(pad,120,4,120,flick)
for(const fps of [30,60,144]){
 const shots=film(pad,120,4,fps,flick)
 let turn=0
 for(let i=0;i<shots.length;i++){
  const s=shots[i],r=reference[Math.round(s.time*120)-1]
  if(Math.abs(r.time-s.time)>1e-6)continue
  assert(Math.abs(s.yaw-r.yaw)*deg<.25&&Math.abs(s.pull-r.pull)<.05,`view differs at ${fps} fps: ${(s.yaw-r.yaw)*deg} deg, ${s.pull-r.pull} m`)
 }
 for(let i=2;i<shots.length;i++)turn=Math.max(turn,Math.abs(shots[i].yaw-2*shots[i-1].yaw+shots[i-2].yaw)*fps*fps)
 assert(turn*deg<650,'the view jerks: '+turn*deg+' deg/s2')
}
// A car rolling straight towards a bend: the road turns, the view does not.
for(const shot of film(MAPS[1],60,2,60))assert(Math.abs(shot.yaw-shot.nose)*deg<.2)
console.log('Camera follows the slide, ignores the road ahead and matches at 30, 60 and 144 fps')
