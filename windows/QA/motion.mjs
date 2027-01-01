// Run from the extracted folder with Node 24+ and --import ./QA/load.mjs.
import assert from 'node:assert/strict'
import {Player,RaceClock,advanceCar} from '../resources/app/game/js/physics.js'
import {DriverInput} from '../resources/app/game/js/controls.js'
import {ChaseView} from '../resources/app/game/js/chase.js'
import {EDGE_BLUR,bodyMotion} from '../resources/app/game/js/motion.js'
import * as T from '../resources/app/game/js/track.js'
import {MAPS} from '../resources/app/game/js/maps.js'
const near=(a,b)=>assert(Math.abs(a-b)<2e-5,a+' differs from '+b)
assert(EDGE_BLUR>.115&&EDGE_BLUR<.14)
T.setMap(MAPS[8])
const p=new Player()
p.reset(0,0)
const amplitude=[]
for(const kmh of [0,180,199.99,200,201,220,248,300]){
 p.u=kmh/3.6
 const before=JSON.stringify(p)
 let peak=0
 for(let i=0;i<240;i++){
  const m=bodyMotion(p,i/240)
  peak=Math.max(peak,Math.abs(m.bob))
  if(kmh<=200)for(const v of Object.values(m))near(v,0)
  assert(Math.abs(m.roll)<=.0091&&Math.abs(m.pitch)<=.00281)
 }
 if(kmh>200)assert(peak>.001&&peak<=.0191)
 assert.equal(JSON.stringify(p),before)
 amplitude.push(peak)
}
assert(amplitude[4]<amplitude[5]&&amplitude[5]<amplitude[6])
near(amplitude[6],amplitude[7])
console.log('Vibration onset above 200 km/h. Peak travel at 248 km/h (mm)',(1000*amplitude[6]).toFixed(2))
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
   p.wallAge=.06
   const m=bodyMotion(p,0)
   assert(m.bob>0&&m.bob<.034&&side*m.roll<0)
   p.loc.lat=side*(T.WALL-1.35+.01)
   p.setWorldVel(20*tx+closing*nx,20*tz+closing*nz)
   if(closing<10){p.walls();near(p.wallAge,.06)}
   p.wallAge=.5; p.setWorldVel(20*tx,20*tz)
   near(bodyMotion(p,0).bob,0)
  }
  p.reset(0,0);near(p.wallPulse,0);near(bodyMotion(p,0).bob,0)
  count++
 }
}
console.log('Boundary checks on all tracks, both sides',count)
T.setMap(MAPS[8])
for(const dir of [-1,1]){
 p.reset(0,0);p.u=193/3.6;p.gas=1;p.prog=0
 let impact=0
 for(let i=0;i<470;i++){
  const steer=dir*(i<130?0:i<184?1:i<264?0:i<370?-1:0)
  advanceCar(p,{gas:1,steer,src:'keys',brake:0,level:75},[],[],true,true)
  impact=Math.max(impact,p.wallPulse)
  assert(Math.abs(p.loc.lat)<=T.WALL-1.35+.00001)
  assert(dir*p.loc.lat>-.01)
 }
 assert(impact>.5&&Math.abs(p.loc.lat)<T.HALF)
}
console.log('High speed left and right impact and recovery checks passed')

// ---- Chase camera: follows the travel, moves with the pedals, same at any display rate
const pad={...MAPS[2],poly:[[-9000,0,100],[9000,0,100],[9000,-500,100],[-9000,-500,100]],start:2000,height:()=>10}
const deg=180/Math.PI
// keys: [time, key, pressed]
function film(map,kmh,seconds,fps,keys=[]){
 T.setMap(map)
 const car=new Player(),driver=new DriverInput(),clock=new RaceClock(),camera=new ChaseView(),shots=[]
 car.reset(0,0);car.u=kmh/3.6;car.prog=0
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

const flick=[[0,'w',true],[.1,'a',true],[.5,' ',true],[.62,' ',false],[2.5,'a',false]]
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
  assert(Math.abs(s.yaw-r.yaw)*deg<.25&&Math.abs(s.pull-r.pull)<.02,`view differs at ${fps} fps: ${(s.yaw-r.yaw)*deg} deg, ${s.pull-r.pull} m`)
 }
 for(let i=2;i<shots.length;i++)turn=Math.max(turn,Math.abs(shots[i].yaw-2*shots[i-1].yaw+shots[i-2].yaw)*fps*fps)
 assert(turn*deg<500,'the view jerks: '+turn*deg+' deg/s2')
}
// A car rolling straight towards a bend: the road turns, the view does not.
for(const shot of film(MAPS[1],60,2,60))assert(Math.abs(shot.yaw-shot.nose)<1e-9)
console.log('Camera follows the slide, ignores the road ahead and matches at 30, 60 and 144 fps')
