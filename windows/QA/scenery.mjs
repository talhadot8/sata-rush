// Run from windows/ with --import ./QA/load.mjs.
import assert from 'node:assert/strict'
import * as TR from '../resources/app/game/js/track.js'
import {MAPS} from '../resources/app/game/js/maps.js'
import {setSky} from '../resources/app/game/js/sky.js'
import {terrainTiles} from '../resources/app/game/js/scenery/terrain.js'

let seed=1
const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296

// The search locate() had before the grid: every sample, first of the closest wins.
function closestByHand(x,z){
 let best=Infinity,closest=0
 for(let i=0;i<TR.N;i++){
  const d=(TR.X[i]-x)**2+(TR.Z[i]-z)**2
  if(d<best){best=d;closest=i}
 }
 return [closest,Math.sqrt(best)]
}

function checkLocate(){
 const points=Array.from({length:1500},(_,n)=>{const width=n%5?1800:9000;return [(random()-.5)*width,(random()-.5)*width]})
 for(let i=0;i<TR.N;i++){
  const beside=TR.at(i*TR.STEP,(random()-.5)*24)
  points.push([beside.x,beside.z],[TR.X[i],TR.Z[i]])
 }

 for(const [x,z] of points){
  const {i,d,s,lat}=TR.locate(x,z),[closest,distance]=closestByHand(x,z)
  assert.equal(i,closest,`${TR.map.id}: another sample is closer to ${x}, ${z}`)
  assert.equal(d,distance)
  const dx=x-TR.X[i],dz=z-TR.Z[i]
  const along=dx*TR.TX[i]+dz*TR.TZ[i]
  assert.equal(s,i*TR.STEP+along)
  assert.equal(lat,-dx*TR.TZ[i]+dz*TR.TX[i])
 }
 return points.length
}

// Every edge must belong to two triangles that run along it in opposite directions, also across tiles. Only the rim of the
// land and the strip hidden under the road may be open.
function checkTerrain(){
 const open=new Map()
 let triangles=0
 for(const tile of terrainTiles()){
  const {array:p}=tile.attributes.position,{array:index}=tile.index
  const corner=v=>`${p[v*3]} ${p[v*3+1]} ${p[v*3+2]}`
  for(let k=0;k<index.length;k+=3){
   const [a,b,c]=index.slice(k,k+3)
   const up=(p[b*3+2]-p[a*3+2])*(p[c*3]-p[a*3])-(p[b*3]-p[a*3])*(p[c*3+2]-p[a*3+2])
   assert(up>0,'a triangle of the land faces down')
   triangles++
   for(const [from,to] of [[a,b],[b,c],[c,a]]){
    const edge=corner(from)+'|'+corner(to),back=corner(to)+'|'+corner(from)
    if(open.has(back))open.delete(back)
    else{assert(!open.has(edge),'two triangles overlap');open.set(edge,[from,to].map(v=>[p[v*3],p[v*3+2]]))}
   }
  }
 }

 const rim=3072
 for(const ends of open.values()){
  const onRim=[0,1].some(axis=>Math.abs(ends[0][axis])===rim&&ends[0][axis]===ends[1][axis])
  const underRoad=ends.every(([x,z])=>TR.locate(x,z).d<13)
  assert(onRim||underRoad,`${TR.map.id}: the land is open along ${ends}`)
 }
 return triangles
}

let points=0
const triangles=[]
for(const map of MAPS){
 TR.setMap(map)
 setSky(map.sky)
 points+=checkLocate()
 triangles.push(checkTerrain())
}
console.log('locate() equals a full search at',points,'points. Land is closed on',MAPS.length,'maps, triangles',Math.min(...triangles),'to',Math.max(...triangles))
