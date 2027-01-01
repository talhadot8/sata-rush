// What a slide is good for. Two keyboard drivers take the same corner many times, each with its own style:
// one keeps the tyres gripping, the other pulls the handbrake and holds the slide with the throttle.
// node --import ./QA/load.mjs QA/corners.mjs
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import * as T from '../resources/app/game/js/track.js'
import {rig,pad,HZ,racingLine,GripDriver,SlideDriver} from './driver.mjs'
const TRIES=160,RUN_UP=170,RUN_OUT=130 // metres before and after the corner that count

const bend=(radius,turn)=>({...pad,start:0,poly:turn===90
 ?[[-700,0,100],[0,0,radius],[0,700,100],[-700,700,100]]
 :[[-600,0,60],[0,0,radius],[0,2*radius+.5,radius],[-900,2*radius+.5,100],[-900,-300,100],[-600,-300,100]]})
function build(radius,turn){
 const map=bend(radius,turn)
 T.setMap(map)
 const curved=Array.from({length:Math.floor(900/T.STEP)},(_,i)=>i).filter(i=>Math.abs(T.K[i])>.8/radius)
 const first=curved[0],last=curved.findLast((i,k)=>k===0||i-curved[k-1]<12&&i*T.STEP<first*T.STEP+radius*4)
 return {map,radius,line:racingLine(5),from:first*T.STEP,to:last*T.STEP}
}

let seed=7
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const GRIP={corner:[12,18],braking:[12,19],calm:[1.1,2.1],ahead:[.2,.45],squeeze:[.3,1],sliding:[0,.8]}
const SLIDE={...GRIP,entry:[.95,1.1],before:[-5,30],pull:[.1,.4],angle:[12,40],exit:[0,60],leave:[6,35],pace:[.95,1.3]}
const DEGREES=Math.PI/180
function style(ranges,best){
 const o={}
 for(const key in ranges){
  const [low,high]=ranges[key]
  const near=best&&random()<.6?best[key]:best?best[key]+(random()-.5)*(high-low)*.35:low+random()*(high-low)
  o[key]=Math.min(high,Math.max(low,near))
 }
 return o
}
function pass(corner,sliding,o){
 const s=corner.from-RUN_UP,r=rig(150,{map:corner.map,s,lat:corner.line.lat(s)})
 const driver=sliding?new SlideDriver(r,corner.line,corner,{...o,angle:o.angle*DEGREES,leave:o.leave*DEGREES}):new GripDriver(r,corner.line,o)
 let hit=0,angle=0,sideways=0
 while(r.p.loc.s<corner.to+RUN_OUT&&r.time<20){
  driver.drive()
  r.step(1/HZ)
  hit=Math.max(hit,r.p.hit)
  angle=Math.max(angle,Math.abs(r.slip()))
  sideways+=r.p.drifting/HZ
 }
 const clean=hit===0&&r.time<20&&(sliding?angle>15&&sideways>corner.radius/60:angle<13)
 return {time:clean?r.time:Infinity,angle,sideways,o}
}
// Half the tries look around, half improve on the best so far.
function best(corner,sliding){
 const ranges=sliding?SLIDE:GRIP
 let top={time:Infinity}
 for(let i=0;i<TRIES;i++){
  const run=pass(corner,sliding,style(ranges,i<TRIES/2?null:top.o))
  if(run.time<top.time)top=run
 }
 return top
}

function compare([radius,turn]){
 const corner=build(radius,turn),grip=best(corner,false),slide=best(corner,true)
 return {name:`R${radius} ${turn} deg`,grip:grip.time,slide:slide.time,angle:slide.angle}
}

// Every corner runs in its own process.
if(process.argv[2]){
 console.log(JSON.stringify(compare(JSON.parse(process.argv[2]))))
 process.exit()
}
const HAIRPINS=[[28,180],[35,180],[45,180]],TIGHT=[[28,90],[35,90],[45,90]],SWEEPERS=[[90,90],[140,90]]
const run=promisify(execFile)
const gains=corners=>Promise.all(corners.map(async corner=>{
 const {stdout}=await run(process.execPath,[...process.execArgv,import.meta.filename,JSON.stringify(corner)])
 return JSON.parse(stdout)
}))
const report=list=>list.reduce((total,{name,grip,slide,angle})=>{
 if(slide===null){ // JSON has no Infinity: no try held a clean slide
  console.log(name.padEnd(12),`grip ${grip.toFixed(2)} s, too fast for a clean slide`)
  return total-1
 }
 const gain=grip-slide
 console.log(name.padEnd(12),`grip ${grip.toFixed(2)} s, slide ${slide.toFixed(2)} s at up to ${angle.toFixed(0)} deg, ${gain>0?'slide':'grip'} ${Math.abs(gain).toFixed(2)} s faster`)
 return total+gain
},0)
const [hairpins,tight,sweepers]=await Promise.all([HAIRPINS,TIGHT,SWEEPERS].map(gains))
assert(report(hairpins)>0,'hairpins must be faster with a slide')
report(tight)
for(const {name,grip,slide} of tight)assert(slide<grip*1.045,name+': a slide costs too much')
assert(report(sweepers)<0,'sweepers must be faster with grip')
