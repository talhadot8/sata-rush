// How the car behaves, as ranges. Run from the windows folder with Node 24 or later:
// node --import ./QA/load.mjs QA/handling.mjs
import assert from 'node:assert/strict'
import {VEHICLE as C,Player,Rival,TireTrails,collide,advanceCar} from '../resources/app/game/js/physics.js'
import {turnHands} from '../resources/app/game/js/steering.js'
import {engineTorque} from '../resources/app/game/js/drivetrain.js'
import {control} from '../resources/app/game/js/hand.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'
import {rig,pad,deg,HZ,LEVEL,driftPeople,drift} from './driver.mjs'
const between=(x,a,b,what)=>assert(x>=a&&x<=b,`${what}: ${x} is outside ${a} to ${b}`)
const near=(a,b,tol,what)=>between(a,b-tol,b+tol,what)
const g=C.gravity,sides=[['a','d',1],['d','a',-1]]

// ---- Straight line: launch, gears, top speed, brakes
{
 const r=rig(),at={},shifts=[]
 let gear=1,slip=0,squat=0
 r.down('w')
 r.run(60,p=>{
  for(const kmh of [100,200])if(!at[kmh]&&r.kmh()>=kmh)at[kmh]=r.time
  if(p.drivetrain.gear!==gear){shifts.push(p.drivetrain.gear);gear=p.drivetrain.gear}
  if(r.time<1)slip=Math.max(slip,p.wheelSpin)
  if(r.time<2)squat=Math.min(squat,p.pitch*deg)
 })
 between(at[100],2.4,2.8,'0 to 100 km/h');between(at[200],7,8.5,'0 to 200 km/h')
 between(r.kmh(),312,320,'top speed')
 assert.deepEqual(shifts,[2,3,4,5,6,7])
 between(slip,1.3,4,'wheelspin at the launch');between(squat,-2,-.8,'squat')
 near(r.p.v,0,.02,'drifting sideways at top speed')
 console.log(`0-100 ${at[100].toFixed(2)} s, 0-200 ${at[200].toFixed(2)} s, top speed ${r.kmh().toFixed(0)} km/h, squat ${-squat.toFixed(1)} deg`)
 const peak=Math.max(...Array.from({length:80},(_,i)=>engineTorque(i*100+500)*(i*100+500)*Math.PI/30))
 between(peak/1000,550,570,'engine power in kW')
}
const stop=(kmh,key)=>{
 const r=rig(kmh)
 let dive=0,locked=0
 r.down(key)
 r.until(p=>{dive=Math.max(dive,p.pitch*deg);if(r.kmh()>15)locked+=p.wheels[0].omega<1;return p.u===0},12)
 return {distance:r.distance,time:r.time,dive,locked,r}
}
for(const [kmh,least,most] of [[100,17,22],[200,68,82],[300,145,175]]){
 const foot=stop(kmh,'s'),hand=stop(kmh,' ')
 between(foot.distance,least,most,`S from ${kmh}`);between(foot.dive,1,3,'dive')
 assert(foot.locked===0,'ABS must keep the front wheels turning')
 assert(hand.distance>foot.distance*1.1,'the handbrake is the weaker brake')
 near(foot.r.p.yaw,foot.r.yaw,.05,'braking in a straight line')
 console.log(`${kmh}-0: S ${foot.distance.toFixed(0)} m in ${foot.time.toFixed(1)} s, dive ${foot.dive.toFixed(1)} deg, Space ${hand.distance.toFixed(0)} m`)
}
{
 // Downshifts one at a time while braking, and the throttle blips to match.
 const r=rig(200),gears=[]
 r.down('s')
 r.until(p=>{const n=p.drivetrain.gear;if(gears.at(-1)!==n)gears.push(n);assert(p.drivetrain.rpm<C.engine.limiter+200);return p.u===0},8)
 assert.deepEqual(gears,[...gears].sort((a,b)=>b-a));assert(gears.at(-1)===1)
 const coast=rig(200);coast.run(1);between(200-coast.kmh(),5,16,'lifting at 200 km/h for a second')
}

// ---- Loads: they add up, and move the right way
{
 const level=rig(0);level.run(2)
 const sum=p=>p.wheels.reduce((n,w)=>n+w.load,0),front=p=>p.wheels[0].load+p.wheels[1].load,left=p=>p.wheels[0].load+p.wheels[2].load
 near(sum(level.p),C.mass*g,60,'weight on the wheels');near(front(level.p)/sum(level.p),C.rearArm/(C.frontArm+C.rearArm),.01,'weight on the front axle')
 const average=(r,seconds,f)=>{let n=0,t=0;r.run(seconds,p=>{n++;t+=f(p)});return t/n}
 const brake=rig(160);brake.down('s');brake.run(.7)
 near(average(brake,.3,p=>front(p)-(sum(p)*C.rearArm/(C.frontArm+C.rearArm))),-brake.p.push*C.cgHeight/(C.frontArm+C.rearArm),700,'load moved forward by braking')
 for(const [key,,dir] of sides){
  const turn=rig(90);turn.down(key);turn.cruise(1,90)
  turn.each=null
  const moved=average(turn,.05,p=>sum(p)/2-left(p))*dir
  near(moved,Math.abs(turn.p.side)*C.cgHeight/C.trackWidth,900,'load moved outwards by cornering')
  assert(turn.p.roll*dir>0,'the body leans outwards')
 }
 const fast=rig(300);fast.down('w');fast.run(1);near(sum(fast.p)-C.mass*g,C.downforce*fast.p.u**2,700,'downforce')
}

// ---- Cornering: grip, roll, response
for(const [kmh,least,most] of [[50,1.5,2],[80,1.8,2.2],[120,2.1,2.5],[200,2.6,3.2],[260,3,3.6]])for(const [key,,dir] of sides){
 const r=rig(kmh)
 r.cruise(.2,kmh)
 r.down(key)
 let n=0,ay=0,roll=0,first=0
 const from=r.time
 r.cruise(1.3,kmh,p=>{
  if(!first&&p.r*dir>.3*12.5/p.u)first=r.time-from
  if(r.time-from>.6){n++;ay+=p.ay*dir/g;roll+=p.roll*dir*deg}
 })
 between(ay/n,least,most,`cornering at ${kmh} km/h in g`);between(roll/n,1.7,3.7,'body roll');between(first,.03,.14,'time until the nose turns')
 if(dir>0)console.log(`${kmh} km/h: ${(ay/n).toFixed(2)} g, roll ${(roll/n).toFixed(1)} deg, nose turns after ${(first*1000).toFixed(0)} ms`)
}
for(const radius of [C.minRadius,C.radius,C.maxRadius]){
 const r=rig(9,{radius});r.down('a');r.run(1)
 near(r.p.u/r.p.r,radius,.15,'parking radius')
}
// The wheel has weight: it settles without a jerk, turns in slower when the car corners hard, and is quickest to the other side.
{
 const time=(r,done)=>{const from=r.time;r.until(done,2);return r.time-from}
 const light=rig(120);light.down('a');const turnIn=time(light,p=>p.wheel<-.9)
 const moved=load=>{const hands={at:.3,rate:0};for(let i=0;i<12;i++)turnHands(hands,1/HZ,{steer:1,level:LEVEL},33,load);return hands.at-.3}
 assert(moved(1)<moved(0)*.75,'the wheel must be heavier in a corner')
 const back=rig(120);back.down('a');back.run(.8);back.up('a');const straight=time(back,p=>p.wheel>-.1)
 const other=rig(120);other.down('a');other.run(.8);other.up('a');other.down('d');const centre=time(other,p=>p.wheel>0)
 between(turnIn,.2,.45,'time to turn in');between(straight,.15,.4,'time to straighten');assert(centre<straight*.6,'the other side must be quickest')
 back.run(.5);between(back.p.wheel,-.02,.001,'the wheel stops straight, it never countersteers')
}
// A tap is a nudge at speed, the sensitivity slider goes from slow to quick.
{
 const tap=rig(250);tap.down('w','a');tap.run(.1);tap.up('a');tap.run(1)
 between((tap.p.yaw-tap.yaw)*deg,.2,1.4,'heading after a 0.1 s tap at 250 km/h');near(tap.p.r,0,.01,'turning on after a tap')
 const turned=level=>{const r=rig(120,{level});r.down('a');r.run(.2);return r.p.yaw-r.yaw}
 assert(turned(1)<turned(50)&&turned(50)<turned(75)&&turned(75)<turned(100))
}
console.log('Straight line, loads and cornering passed')

// ---- The handbrake starts a slide. Lifting, braking and the throttle alone keep their grip.
const turnIn=(kmh,key)=>{const r=rig(kmh);r.down('w',key);r.run(.35);r.up('w');return r}
const starts={
 lift:(kmh,key)=>{const r=turnIn(kmh,key);r.run(.3);r.down('w');return r},
 brake:(kmh,key)=>{const r=turnIn(kmh,key);r.down('s');r.run(.4);r.up('s');r.down('w');return r},
 handbrake:(kmh,key)=>{const r=turnIn(kmh,key);r.down(' ');r.run(.3);r.up(' ');r.down('w');return r},
 throttle:(kmh,key)=>{const r=rig(kmh);r.down('w',key);return r}
}
for(const cause in starts)for(const kmh of [50,70,90,120,160,200]){
 const ends=sides.map(([key,,dir])=>{
  const r=starts[cause](kmh,key),marks=new TireTrails()
  let peak=0,drifting=0
  r.run(1.6,p=>{peak=Math.max(peak,-dir*r.slip());drifting+=p.drifting/HZ;marks.step(p)})
  if(cause==='handbrake'){
   between(peak,20,95,`${cause} at ${kmh} km/h`)
   assert(drifting>.3&&marks.count>3,`${cause} at ${kmh} km/h must count as a slide and leave marks`)
  }else between(peak,0,11,`${cause} at ${kmh} km/h`)
  return [peak,r.kmh()]
 })
 if(cause==='handbrake')continue // left alone it spins, and no two spins are alike

 // The bumps in the road differ from left to right, so the two sides are close, not equal.
 near(ends[0][0],ends[1][0],3,`${cause} at ${kmh} km/h, left against right`);near(ends[0][1],ends[1][1],5,`${cause} at ${kmh} km/h, speed left against right`)
 if(kmh===90)console.log(`${cause} in a corner at ${kmh} km/h: ${ends[0][0].toFixed(0)} deg, still ${ends[0][1].toFixed(0)} km/h`)
}
// Braking leaves the steering usable.
for(const kmh of [100,150,250]){
 const turning=braking=>{const r=rig(kmh);r.down('a');r.run(.5);if(braking)r.down('s');r.run(.15);let n=0,ay=0;r.run(.4,p=>{n++;ay+=Math.abs(p.ay)});return ay/n}
 const share=turning(true)/turning(false)
 assert(share>.8,`braking at ${kmh} km/h leaves ${share} of the cornering`)
}

// ---- The drift is the driver's. The car never countersteers, holds an angle or ends a slide by itself.
const thrown=(kmh,key,pull=.3)=>{const r=rig(kmh);r.down('w',key);r.run(.3);r.down(' ');r.run(pull);r.up(' ');return r}
for(const kmh of [70,110,160])for(const [key,other,dir] of sides){
 const angle=r=>-dir*r.slip()
 // A longer pull throws the tail out further.
 const pulls=[.15,.3,.5].map(pull=>{const r=thrown(kmh,key,pull);let most=0;r.run(.25,()=>{most=Math.max(most,angle(r))});return most})
 assert(pulls[1]>pulls[0]+5&&pulls[2]>pulls[1]+10,`length of the pull at ${kmh}: ${pulls}`)
 between(pulls[1],16,36,`a normal pull at ${kmh}`)

 // Hands off: the wheels point straight ahead and the slide keeps growing.
 const free=thrown(kmh,key);free.up(key);free.run(.4)
 const start=angle(free);assert(start>14)
 near(free.p.steer,0,.01,'the wheels steer by themselves')
 free.run(1.1);assert(angle(free)>start+12,`hands off at ${kmh} must go towards a spin: ${start} to ${angle(free)}`)

 // Off the throttle the rear tyres bite and the car comes back by itself, steering held or not.
 for(const keys of [['w'],['w',key]]){
  const lifted=thrown(kmh,key);lifted.run(.2);lifted.up(...keys)
  const from=lifted.time;lifted.until(()=>Math.abs(lifted.slip())<8,1.5)
  assert(lifted.time-from<1.1,`lifting at ${kmh} takes ${lifted.time-from} s to end a slide`)
 }

 // Steering into it makes it worse, countersteering catches it, and too much swings past.
 const into=thrown(kmh,key);into.run(1.4);assert(angle(into)>start+10)
 const caught=thrown(kmh,key);caught.up(key);caught.down(other);caught.run(.3)
 assert(caught.p.steer*dir<-.1,'the front wheels must follow the countersteer')
 let over=0;caught.run(1,()=>{over=Math.max(over,-angle(caught))})
 assert(Math.abs(angle(caught))<25&&over>1,`countersteer at ${kmh}: ${angle(caught)}, past the middle ${over}`)
 if(dir>0)console.log(`${kmh} km/h: pulls of 0.15, 0.3 and 0.5 s give ${pulls.map(x=>x.toFixed(0)).join(', ')} deg, hands off ${angle(free).toFixed(0)}, countersteered ${angle(caught).toFixed(0)}`)
}
// People can hold it, and swing from one side to the other: sixty drivers with human reactions and different habits.
for(const kmh of [60,90,130,170]){
 const people=driftPeople(60),share=able=>people.filter(able).length/60
 const hold=share(person=>{const {first,spun}=drift(kmh,person);return first>2&&!spun})
 const link=share(person=>{const {second,spun}=drift(kmh,person,6,3);return second>.5&&!spun})
 assert(hold>.8,`only ${hold*100}% can hold a drift at ${kmh} km/h`)
 assert(link>.7,`only ${link*100}% can link two drifts at ${kmh} km/h`)
 console.log(`from ${kmh} km/h ${(hold*100).toFixed(0)}% of the drivers hold a drift, ${(link*100).toFixed(0)}% swing it to the other side`)
}
// The foot brake ends a slide whatever the hands do, and the handbrake still holds one.
// At walking pace full lock alone makes an angle, so that does not count.
for(const kmh of [70,110,160,210])for(const [key,other,dir] of sides){
 const braked=(change,seconds=.8)=>{const r=starts.handbrake(kmh,key);r.run(.4);assert(-dir*r.slip()>15);change(r);r.down('s');r.run(seconds);let swing=0;r.run(.6,()=>{if(r.kmh()>25)swing=Math.max(swing,Math.abs(r.slip()))});return swing}
 for(const [hands,change] of [['held',()=>{}],['released',r=>r.up(key)],['countersteering',r=>{r.up(key);r.down(other)}]])
  between(braked(change),0,12,`braking out of a slide from ${kmh} km/h, steering ${hands}`)
 between(braked(r=>r.down(' '),.2),25,100,`handbrake and brake together from ${kmh} km/h`)
}
for(const kmh of [90,120,160,210]){
 const r=turnIn(kmh,'a');r.down('s');let most=0;r.run(1.5,()=>{if(r.kmh()>25)most=Math.max(most,Math.abs(r.slip()))})
 assert(most<9,`braking in a corner from ${kmh} km/h slides ${most}`)
}
// Without the handbrake nothing spins: whole seconds of clumsy but plausible key use.
for(const kmh of [60,100,150,220])for(const [key,other] of sides)for(const script of [
 r=>{r.down('w',key);r.run(1);r.up(key);r.down(other);r.run(.7);r.up(other);r.down(key);r.run(.7);r.up(key)},
 r=>{r.down(key,'s');r.run(1.2);r.up('s')},
 r=>{r.down('w',key);r.run(3)}
]){
 const r=rig(kmh);let most=0
 const run=r.run;r.run=s=>run(s,()=>{if(r.kmh()>20)most=Math.max(most,Math.abs(r.slip()))})
 script(r);r.d.reset();r.run(1.5)
 assert(most<50,`slid to ${most} deg from ${kmh} km/h`);assert(Math.abs(r.slip())<4,'the car must settle')
}
console.log('Slide control and recovery passed')

// ---- Coasting never gains energy. Below 15 km/h the tyres give back what they stored by flexing.
for(const keys of [[],['a'],['d',' ']]){
 const r=rig(150),energy=p=>.5*C.mass*(p.u**2+p.v**2)+.5*C.inertia*p.r**2+p.wheels.reduce((e,w)=>e+.85*w.omega**2,0)+.5*C.engine.inertia*p.drivetrain.engine**2
 let last=energy(r.p)
 r.down(...keys)
 r.run(6,p=>{const now=energy(p);assert(now<=last+90||r.kmh()<15,`energy rises by ${now-last} J with ${keys}`);last=now})
}

// ---- Standing still, on every map's steepest slope
for(const map of MAPS){
 T.setMap(map)
 let s=0
 for(let i=0;i<T.LEN;i+=10)if(Math.abs(T.slopeAt(i))>Math.abs(T.slopeAt(s)))s=i
 const r=rig(0,{map,s});r.run(2)
 const {x,z,yaw,heave,roll}=r.p
 r.run(4,p=>assert(p.u===0&&p.v===0&&p.r===0))
 assert(x===r.p.x&&z===r.p.z&&yaw===r.p.yaw,map.id+': creeping');near(r.p.heave,heave,1e-5,'bouncing');near(r.p.roll,roll,1e-5,'rocking')
}

// ---- Reverse, keys, hand control
{
 const r=rig(30)
 r.down('s');r.until(p=>p.u===0,3);const stopped=r.time
 r.until(p=>p.u<-.05,2);between(r.time-stopped,.4,.7,'reverse delay')
 r.run(4);near(r.kmh(),25,2.5,'reverse speed');assert(r.p.drivetrain.gear===-1)
 r.down('d');r.run(1);assert(r.p.u<0&&r.p.r>0);r.up('d','s');r.down('w');r.run(2.5);assert(r.p.u>0&&r.p.drivetrain.gear>0)
 const t=rig(60)
 t.down('a','arrowleft');t.up('a');t.run(.15);assert(t.p.steer>0);t.down('d');t.run(.5);near(t.p.steer,0,.01,'opposite keys')
 t.d.reset();t.run(.6);near(t.p.steer,0,.01,'released keys');near(t.p.gas,0,0,'released throttle')
 const still=rig();still.down('a');still.run(1);assert(still.p.yaw===still.yaw)
 const thumb=rig(85).d.sample(1/HZ,t.p,LEVEL,C.radius,{...control({thumbUp:true,center:.65}),src:'hand'})
 assert(thumb.handbrake&&thumb.steer>.5&&thumb.gas>0)
 const fist=rig(85).d.sample(1/HZ,t.p,LEVEL,C.radius,{...control({closed:true}),src:'hand'});assert(fist.brake===1&&!fist.handbrake)
}
console.log('Coasting, standing still, reverse and keys passed')

// ---- The result does not depend on the display
{
 const keys={12:['w',1],60:['a',1],108:[' ',1],140:[' ',0],200:['a',0],210:['d',1],240:['s',1],262:['s',0],300:['d',0]}
 const play=(map,fps)=>{
  const r=rig(95,{map})
  let n=0
  const step=h=>{const e=keys[n++];if(e)r.d.event(e[0],!!e[1]);return r.step(h)}
  for(let i=0;i<fps*3;i++)r.clock.advance(1/fps,step)
  const {x,z,u,v,yaw,r:turn,heave,roll}=r.p
  return [x,z,u,v,yaw,turn,heave,roll,r.p.drivetrain.rpm]
 }
 for(const map of [pad,...MAPS]){
  const base=play(map,120)
  for(const fps of [15,30,60,90,144,240])assert.deepEqual(play(map,fps),base)
 }
}

// ---- Shoulder, kerb, barrier, cars
{
 const road=stop(100,'s'),dirt=rig(100,{lat:9});dirt.down('s');dirt.until(p=>p.u===0,8)
 assert(dirt.distance>road.distance*1.15,'the shoulder has less grip')
 const shake=lat=>{const r=rig(120,{lat});let least=1e9,most=0;r.down('w');r.run(1.5,p=>{const load=p.wheels[1].load;if(r.time>.4){least=Math.min(least,load);most=Math.max(most,load)}});return most-least}
 assert(shake(9)>3*shake(0),'the shoulder shakes the car')
 T.setMap(MAPS[1])
 const corner=Array.from({length:T.N},(_,i)=>i).find(i=>[0,3,6,9].every(k=>Math.abs(T.K[T.idx(i+k)])>.005))
 const kerb=rig(60,{map:MAPS[1],s:corner*T.STEP+3,lat:6.6});let drums=0;kerb.run(.3,p=>{drums+=p.kerb});assert(drums>10,'the kerb is felt')
 const wall=rig(160,{map:MAPS[2]});let impact=0;wall.down('w','a');wall.run(2.5,p=>{impact=Math.max(impact,p.hit)})
 assert(impact>0&&Math.abs(wall.p.loc.lat)<=T.WALL-1.35+.001&&wall.kmh()>30)
 const a=rig(110),rival=new Rival(0);rival.reset(3,0);collide(a.p,[rival]);assert(a.p.hit>0&&a.p.u<110/3.6&&rival.u>0)
 // Countdown: the car waits on the brake, then goes at once.
 const grid=rig(0);for(let i=0;i<HZ*3;i++)advanceCar(grid.p,{gas:0,brake:1,steer:0,level:75},[],[],true,true);assert(grid.p.u===0)
 grid.down('w');grid.run(.3);between(grid.kmh(),2,12,'0.3 s after the start')
}
console.log('Display rate, shoulder, kerb, barrier and contact passed')
