// A test track, a car with real keys, and two keyboard drivers. They press and release keys,
// see the world 0.2 s late and hold a key for at least a tenth of a second.
import {Player,advanceCar,RaceClock,VEHICLE as C} from '../resources/app/game/js/physics.js'
import {behindFence} from '../resources/app/game/js/collision.js'
import {DriverInput} from '../resources/app/game/js/controls.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import {cornerSpeed,speedGrip} from '../resources/app/game/js/tyre.js'
import * as T from '../resources/app/game/js/track.js'

export const HZ=C.hz,LEVEL=75,deg=180/Math.PI
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))

// A flat pad without walls, so a manoeuvre can take all the room it needs.
export const pad={...MAPS[2],line:null,poly:[[-9000,0,100],[9000,0,100],[9000,-500,100],[-9000,-500,100]],start:2000,height:()=>10}

export function rig(kmh=0,{map=pad,s=0,lat=0,level=LEVEL,radius=C.radius,setup=C}={}){
 if(T.map!==map)T.setMap(map)
 const p=new Player(setup),d=new DriverInput(),clock=new RaceClock()
 p.reset(s,lat,kmh/3.6)
 p.prog=s
 if(map===pad)p.walls=function(){this.loc.lat=lat}
 const r={p,d,clock,level,radius,time:0,distance:0,yaw:p.yaw,each:null}
 r.step=h=>{
  const c=d.sample(h,p,r.level,r.radius),{x,z}=p
  advanceCar(p,c,[],[],true,true)
  r.time+=h
  r.distance+=Math.hypot(p.x-x,p.z-z)
  r.each?.(p)
  return c
 }
 r.down=(...keys)=>keys.forEach(k=>d.event(k,true))
 r.up=(...keys)=>keys.forEach(k=>d.event(k,false))
 r.key=(k,on)=>{if(on!==d.held.has(k))d.event(k,on)}
 r.run=(seconds,each=null)=>{r.each=each;for(let i=0;i<Math.round(seconds*HZ);i++)r.step(1/HZ);r.each=null}
 r.until=(done,limit)=>{const end=r.time+limit;while(!done(p)){r.step(1/HZ);if(r.time>end)throw Error('still waiting after '+limit+' s')}}
 // Hold a speed with the throttle key alone.
 r.cruise=(seconds,kmh,each)=>r.run(seconds,p=>{r.key('w',r.kmh()<kmh);each?.(p)})
 r.kmh=()=>Math.hypot(p.u,p.v)*3.6
 r.slip=()=>Math.hypot(p.u,p.v)<1?0:Math.atan2(p.v,Math.abs(p.u))*deg
 return r
}

// How far the car's body is behind the fence, in metres. Below 0: it is clear of it.
export function behind(p){
 const side=Math.sign(p.loc.lat)||1,sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
 return Math.max(...p.hull.spots.map(([ahead,left])=>behindFence(p.x+sn*ahead+cs*left,p.z+cs*ahead-sn*left,side,p.loc.i).depth))
}

// A path across the road that bends as evenly as it can: wide in, close to the apex, wide out.
export function racingLine(width=4.8){
 const n=T.N,e=new Float64Array(n)
 const X=i=>T.X[i]-T.TZ[i]*e[i],Z=i=>T.Z[i]+T.TX[i]*e[i]
 const bendOf=(a,i,b)=>{
  const x1=X(i)-X(a),z1=Z(i)-Z(a),x2=X(b)-X(i),z2=Z(b)-Z(i)
  return 2*(z1*x2-x1*z2)/(Math.hypot(x1,z1)*Math.hypot(x2,z2)*Math.hypot(x1+x2,z1+z2))
 }
 for(const gap of [16,8,4,2])for(let round=0;round<(gap>4?250:120);round++)for(let i=0;i<n;i++){
  const at=j=>T.idx(i+j*gap),length=gap*T.STEP
  const wanted=(bendOf(at(-2),at(-1),i)+bendOf(i,at(1),at(2)))/2
  e[i]=clamp(e[i]+.125*(wanted-bendOf(at(-1),i,at(1)))*length*length,-width,width)
 }
 const samples=f=>Float64Array.from(e,(_,i)=>f(i)),near=s=>T.idx(Math.round(s/T.STEP))
 const bend=samples(i=>bendOf(T.idx(i-3),i,T.idx(i+3)))
 const heading=samples(i=>{const a=T.idx(i-2),b=T.idx(i+2);return Math.atan2(X(b)-X(a),Z(b)-Z(a))})
 return {bend,lat:s=>e[near(s)],bendAt:s=>bend[near(s)],heading:s=>heading[near(s)]}
}
// Fastest speed along the line for a sideways (at a standstill) and a braking acceleration, m/s2.
export function speedPlan(line,corner,braking){
 const grip=T.map.grip||1
 const plan=Float64Array.from(line.bend,k=>cornerSpeed(Math.abs(k),corner*grip))
 for(let n=2*T.N;n>0;n--){const i=T.idx(n);plan[i]=Math.min(plan[i],Math.sqrt(plan[T.idx(n+1)]**2+2*braking*grip*T.STEP))}
 return plan
}

const LATE=.2,SHORTEST_PRESS=.09
export class GripDriver{
 constructor(r,line,{corner=14.5,braking=14,calm=1.6,ahead=.35,squeeze=.6,sliding=.7}={}){
  Object.assign(this,{r,line,calm,ahead,squeeze,sliding,seen:[],pressed:0,changed:-1})
  this.plan=speedPlan(line,corner,braking)
 }
 look(){
  const {p}=this.r
  this.seen.push({x:p.x,z:p.z,yaw:p.yaw,u:p.u,v:p.v,turn:p.travelTurn,beta:p.beta,s:p.loc.s})
  return this.seen.length>LATE*HZ?this.seen.shift():this.seen[0]
 }
 drive(){
  const q=this.look(),{p}=this.r,pace=Math.max(4,Math.hypot(q.u,q.v))
  // 1. Drivers see late but feel where their hands are, which tells them how the car turns by now.
  const most=Math.min(1.5,15*speedGrip(pace)*(T.map.grip||1)/pace),turning=(q.turn-p.wheel*most)/2
  const travel=q.yaw+Math.atan2(q.v,Math.max(5,q.u)),now=travel+turning*LATE,middle=travel+turning*LATE/2
  const x=q.x+Math.sin(middle)*pace*LATE,z=q.z+Math.cos(middle)*pace*LATE,s=q.s+pace*LATE

  // 2. Turn as the line turns a little further on, and work back to it.
  const here=T.locate(x,z,T.idx(Math.round(s/T.STEP)))
  const heading=T.wrapA(now-this.line.heading(here.s)),aside=this.line.lat(here.s)-here.lat
  const need=pace*this.line.bendAt(here.s+pace*this.ahead)-1.5*this.calm*heading-this.calm**2*aside/Math.max(8,pace)
  const wanted=clamp(-need/most,-1,1),hard=Math.abs(wanted)
  this.steer(hard>.9?Math.sign(wanted):hard<.12||Math.sign(wanted)*(wanted-p.wheel)<=0?0:Math.sign(wanted))
  this.pedals(pace,this.plan[T.idx(Math.round((s+pace*.05)/T.STEP))],Math.abs(q.beta),hard,s)
 }
 steer(side){
  if(side===this.pressed||this.r.time-this.changed<SHORTEST_PRESS)return
  this.pressed=side
  this.changed=this.r.time
  this.r.key('a',side<0)
  this.r.key('d',side>0)
 }
 // The throttle comes in taps: fewer while cornering hard, none when the tail is far out.
 pedals(pace,allowed,angle,hard){
  const share=pace<9?1:angle>.42?0:angle>.12?this.sliding:hard>.6&&pace<32?this.squeeze:1
  this.r.key('s',pace>allowed*1.03)
  this.r.key('w',pace<allowed&&this.r.time*HZ%24/24<share)
 }
}
// Pulls the handbrake on the way in, holds the slide with the throttle and straightens for the exit.
export class SlideDriver extends GripDriver{
 constructor(r,line,corner,o){
  super(r,line,o)
  this.corner=corner
  this.o=o
 }
 pedals(pace,allowed,angle,hard,s){
  const {r,o,corner}=this
  if(this.pulled===undefined&&s>corner.from-o.before)this.pulled=r.time
  const since=this.pulled===undefined?-1:r.time-this.pulled,pulling=since>=0&&since<o.pull
  r.key(' ',pulling)
  if(since<0){
   super.pedals(pace,allowed*o.entry,angle,hard)
   return
  }
  if(pulling){
   r.key('w',false)
   r.key('s',false)
   return
  }

  const leaving=s>corner.to-o.exit
  r.key('s',!leaving&&pace>allowed*o.pace*1.15)
  r.key('w',leaving?angle<o.leave:angle<o.angle&&pace<allowed*o.pace)
 }
}

// People who drift by hand. They see the slide late, guess where it is going and tap the countersteer.
export function driftPeople(count,seed=5){
 const between=(a,b)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
 return Array.from({length:count},()=>({aim:between(18,35),look:between(.1,.45),dead:between(3,9),late:between(.15,.25),pull:between(.15,.4),lift:between(8,25)}))
}
// A drift to the left by one of them. After `swing` seconds the same person throws the car to the other side.
// Seconds of the slide between 12 and 60 degrees on the side it should be, before and after the swing.
export function drift(kmh,{aim,look,dead,late,pull,lift},seconds=3.5,swing=Infinity){
 const r=rig(kmh),seen=[]
 let side=-1,changed=-1,first=0,second=0,spun=false
 r.down('w','a');r.run(.3);r.down(' ');r.run(pull);r.up(' ')
 const from=r.time
 r.run(seconds,p=>{
  const way=r.time-from>swing?-1:1
  seen.push([-r.slip(),(p.r-p.travelTurn)*deg])
  const [angle,growing]=seen.length>late*HZ?seen.shift():seen[0]
  const error=angle+growing*look-aim*way,wanted=error>dead?1:error<-dead?-1:0
  if(wanted!==side&&r.time-changed>SHORTEST_PRESS){
   side=wanted
   changed=r.time
   r.key('d',side>0)
   r.key('a',side<0)
  }
  r.key('w',Math.abs(angle)<aim+lift)
  const out=-r.slip()*way
  if(out>12&&out<60){
   if(way>0)first+=1/HZ
   else second+=1/HZ
  }
  if(Math.abs(r.slip())>80&&r.kmh()>15)spun=true
 })
 return {first,second,spun}
}
