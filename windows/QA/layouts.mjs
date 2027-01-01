// Every circuit must look like a road people race on: smooth bends of many sizes, room between its parts, gentle slopes.
// node --import ./QA/load.mjs QA/layouts.mjs
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {MAPS,mapById} from '../resources/app/game/js/maps.js'
import * as T from '../resources/app/game/js/track.js'

const deg=180/Math.PI,samples=()=>Array.from({length:T.N},(_,i)=>i)
const turnAt=i=>T.wrapA(T.YAW[T.idx(i+1)]-T.YAW[i]),round=metres=>Math.round(metres/T.STEP)

// Closest two stretches come that are more than 160 m apart along the lap. The two legs of a hairpin are closer than that.
function closestStretches(){
 let least=Infinity
 for(let i=0;i<T.N;i++)for(let j=i+round(160);j<T.N&&j-i<=T.N-round(160);j++)least=Math.min(least,Math.hypot(T.X[i]-T.X[j],T.Z[i]-T.Z[j]))
 return least
}
// Share of the lap that runs along one of four directions at right angles, for the directions that hold the most of it.
function boxedShare(){
 const bins=new Uint16Array(90)
 for(const yaw of T.YAW)bins[Math.floor(((yaw*deg)%90+90)%90)]++
 return Math.max(...bins.map((_,d)=>bins[d]+bins[(d+1)%90]+bins[(d+2)%90]))/T.N
}
// Corners: runs that bend the same way at less than 400 m radius and turn at least 25 degrees.
const BEND=1/400
function corners(){
 const found=[],first=samples().find(i=>Math.abs(T.K[i])<BEND)
 let corner=null
 for(let n=0;n<=T.N;n++){
  const i=T.idx(first+n),bend=T.K[i]
  if(corner&&(Math.abs(bend)<BEND||Math.sign(bend)!==corner.side)){
   if(corner.turn*deg>25)found.push(corner)
   corner=null
  }
  if(Math.abs(bend)<BEND)continue

  corner??={side:Math.sign(bend),turn:0,tightest:Infinity}
  corner.turn+=Math.abs(turnAt(i))
  corner.tightest=Math.min(corner.tightest,1/Math.abs(bend))
 }
 return found
}
// How far the road leaves the line of the start, from 90 m behind it (the grandstand) to 60 m ahead.
function startBend(){
 const from=T.at(0,0),yaw=T.yawAt(0)
 return Math.max(...Array.from({length:16},(_,k)=>{const p=T.at(k*10-90,0);return Math.abs((p.x-from.x)*Math.cos(yaw)-(p.z-from.z)*Math.sin(yaw))}))
}

assert(MAPS.length>=10&&MAPS.length<=12)
assert.equal(new Set(MAPS.flatMap(m=>[m.id,m.name])).size,MAPS.length*2,'every id and name is used once')
assert.equal(mapById('city'),MAPS[0],'a saved circuit that is gone falls back to the first')
for(const map of MAPS){
 T.setMap(map)
 const bends=corners(),radii=bends.map(c=>c.tightest).sort((a,b)=>a-b),square=bends.filter(c=>Math.abs(c.turn*deg-90)<3).length/bends.length
 const kink=Math.max(...samples().map(i=>Math.abs(T.K[T.idx(i+1)]-T.K[i])/T.STEP)),sharpest=Math.max(...samples().map(i=>Math.abs(turnAt(i))/T.STEP))
 const slope=Math.max(...samples().map(i=>Math.abs(T.Y[T.idx(i+1)]-T.Y[i])/T.STEP)),crest=Math.max(...samples().map(i=>Math.abs(T.Y[T.idx(i+4)]-2*T.Y[i]+T.Y[T.idx(i-4)])/(4*T.STEP)**2))
 const gap=closestStretches(),boxed=boxedShare(),aside=startBend(),ok=(good,what)=>assert(good,`${map.id}: ${what}`)
 console.log(map.id.padEnd(10),`${(T.LEN/1000).toFixed(2)} km, ${bends.length} corners of ${radii[0].toFixed(0)} to ${radii.at(-1).toFixed(0)} m, ${(square*100).toFixed(0)}% of them square, ${(boxed*100).toFixed(0)}% of the lap at right angles, stretches ${gap.toFixed(0)} m apart, slope ${(slope*100).toFixed(1)}%, kink ${(kink*1e4).toFixed(1)}, crest ${(crest*1e4).toFixed(1)}, start ${aside.toFixed(1)} m`)
 ok(T.LEN>2500&&T.LEN<6500,'length')
 ok(1/sharpest>18,`a kink of ${1/sharpest} m radius`)
 ok(kink<.0016,`a corner starts too suddenly: ${kink}`)
 ok(gap>45,`two stretches only ${gap} m apart`)
 ok(slope<.082,`slope ${slope}`)
 ok(crest<.002,`a jump: ${crest}`)
 ok(aside<3,`the road bends ${aside} m away at the start`)
 ok(boxed<.35,`${boxed} of the lap runs at right angles`)
 ok(square<.34,`${square} of the corners are square`)
 ok(bends.length>=6&&radii.at(-1)>radii[0]*2,'the corners are all alike')
 for(const file of [`${map.id}.svg`,`map-${map.id}.webp`])ok(existsSync(new URL('../resources/app/game/assets/'+file,import.meta.url)),file+' is missing')
}
console.log('All',MAPS.length,'layouts are plausible roads')
