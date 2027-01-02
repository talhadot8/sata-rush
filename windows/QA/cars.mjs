// Every car can have its own values, and a car without them drives as it always did.
// node --import ./QA/load.mjs QA/cars.mjs
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {VEHICLE as C} from '../resources/app/game/js/physics.js'
import {CARS,DEFAULT_CAR,carSetup,knownCar,tuned} from '../resources/app/game/js/cars.js'
import {rig,HZ} from './driver.mjs'

// ---- Short drives that use all of the car. keys: tick: [key, pressed]
const DRIVES=[
 // Launch, corner, handbrake slide, countersteer, brake to a stop, reverse
 {kmh:0,keys:{0:['w',1],500:['a',1],560:[' ',1],596:[' ',0],600:['a',0],604:['d',1],660:['d',0],700:['w',0],760:['a',1],790:['s',1],830:['a',0],1500:['d',1]}},
 // Top speed, lift, brake, and a flick at walking pace
 {kmh:290,radius:9,keys:{0:['w',1],100:['a',1],130:['a',0],200:['w',0],300:['s',1],700:['s',0],760:['w',1],770:['a',1],800:[' ',1],850:[' ',0]}},
 // Full lock in a long slide, the foot brake ends it, then the shoulder
 {kmh:100,level:100,lat:8.5,keys:{0:['w',1],20:['a',1],60:[' ',1],110:[' ',0],120:['a',0],121:['d',1],200:['s',1],330:['s',0],340:['d',0]}},
 // Coast down through the gears, kick down, then spin the wheels on the limiter in a slide
 {kmh:170,keys:{600:['w',1],760:['a',1],790:[' ',1],830:[' ',0],840:['a',0],846:['d',1],880:['d',0],900:['a',1],1000:['a',0],1100:['w',0]}}
]
function start(setup,{kmh,keys,...options}){
 const r=rig(kmh,{setup,...options});let n=0
 return {p:r.p,step(){const event=keys[n++];if(event)r.d.event(event[0],!!event[1]);r.step(1/HZ)}}
}
const stateOf=p=>[p.x,p.z,p.yaw,p.u,p.v,p.r,p.heave,p.pitch,p.roll,p.drivetrain.rpm]
// Where each car is every half second. They drive at the same time, tick by tick.
function film(drive,...setups){
 const cars=setups.map(setup=>start(setup,drive)),shots=cars.map(()=>[])
 for(let i=1;i<=1800;i++)cars.forEach(({p,step},k)=>{step();if(i%60===0)shots[k].push(stateOf(p))})
 return shots
}
const filmAll=setup=>DRIVES.map(drive=>film(drive,setup)[0])
const before=filmAll(C)

// ---- The shared values still drive as they did when all cars had to use them. After 4.5 and 14.5 s of each drive.
// Changed setup.js on purpose? Put in what this prints: node --import ./QA/load.mjs QA/cars.mjs record
const RECORDED=[
 [[-6796.66257,-0.44396,1.67556,41.13648,-0.41359,0.62195,-0.02285,-0.01024,0.03866,7866.08839],[-6721.88692,-43.41517,6.56039,-6.36781,2.92668,1.79358,-0.00503,0.005,-0.02713,5447.38598]],
 [[-6589.33255,-31.64315,1.71811,34.64123,-0.00107,0.00086,-0.00709,0.03261,0.00191,6226.78135],[-6498.02283,-30.55172,8.96195,39.22647,-1.08603,0.63138,-0.01613,-0.00679,0.04313,7561.47138]],
 [[-6832.8809,-18.98045,2.29013,15.33992,0.10351,-0.04117,-0.0183,-0.02208,0.00816,6668.90978],[-6469.50304,-234.26972,1.97844,58.90742,0.15212,-0.05354,-0.04931,-0.00812,0.00984,7168.27061]],
 [[-6714.4806,0.00284,1.57075,35.7663,0.00061,-0.00008,-0.01354,0.00113,-0.00017,4254.83748],[-6581.42246,-91.49759,4.38294,4.51635,0,0.00002,-0.00372,-0.00079,-0.00011,1000]],
]
const samples=before.map(shots=>[shots[8],shots[28]])
if(process.argv[2]==='record'){
 for(const drive of samples)console.log(' '+JSON.stringify(drive.map(state=>state.map(v=>+v.toFixed(5))))+',')
 process.exit()
}
samples.forEach((drive,i)=>drive.forEach((state,j)=>state.forEach((v,k)=>assert(Math.abs(v-RECORDED[i][j][k])<1e-3,`drive ${i+1} went another way: ${v}, not ${RECORDED[i][j][k]}`))))
console.log('The shared setup drives as recorded')

// ---- Every value counts for the car that has it
const SHARED=['hz','substeps','rivals','radius','outline','contact'] // the clock, the computer's cars, the driver's slider, and what needs something to hit: contact.mjs
const RARE=['engine.clutchGrip','gearbox.spinning'] // only in moments these drives do not have
const isGroup=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const leaves=(group,path=[])=>Object.entries(group).flatMap(([key,value])=>SHARED.includes(key)?[]:isGroup(value)?leaves(value,[...path,key]):[[...path,key]])
const scaled=(value,by)=>Array.isArray(value)?value.map(v=>scaled(v,by)):value*by
const drivesTheSame=setup=>DRIVES.every((drive,i)=>JSON.stringify(film(drive,setup)[0])===JSON.stringify(before[i]))
for(const path of leaves(C)){
 if(RARE.includes(path.join('.')))continue

 const value=path.reduce((group,key)=>group[key],C)
 const changed=[1.1,.7].map(by=>tuned(path.reduceRight((inner,key)=>({[key]:inner}),scaled(value,by))))
 assert(!changed.every(drivesTheSame),`changing ${path.join('.')} changes nothing`)
}
console.log(leaves(C).length,'values of a car are its own')

// ---- Two different cars in one program
const truck=tuned({mass:2400,drag:1.1,engine:{torque:C.engine.torque.map(([rpm,nm])=>[rpm,nm*.6])},gearbox:{speeds:[60,90,120,150,180,215,250]},tyre:{frontGrip:1.3,rearGrip:1.4}})
DRIVES.forEach((drive,i)=>{
 const [mine,other]=film(drive,truck,C)
 assert.deepEqual(other,before[i],'the other car must not notice')
 assert.notDeepEqual(mine,before[i])
})
const measure=setup=>{
 const r=rig(0,{setup});let hundred=0
 r.down('w');r.run(50,()=>{if(!hundred&&r.kmh()>=100)hundred=r.time})
 const turn=rig(80,{setup});let pull=0
 turn.down('a');turn.cruise(1.2,80,p=>{pull=Math.max(pull,Math.abs(p.ay)/C.gravity)})
 return {hundred,top:r.kmh(),pull,load:rig(0,{setup}).p.wheels.reduce((sum,wheel)=>sum+wheel.load,0)}
}
const slow=measure(truck),quick=measure(C)
assert(slow.hundred>quick.hundred*1.5&&slow.top<quick.top-50&&slow.pull<quick.pull*.85);assert(Math.abs(slow.load-2400*C.gravity)<1)
for(const [name,{hundred,top,pull}] of [['default',quick],['heavy',slow]])console.log(name.padEnd(8),`0-100 in ${hundred.toFixed(1)} s, top speed ${top.toFixed(0)} km/h, corners at ${pull.toFixed(1)} g`)
assert.throws(()=>tuned({tyre:{rearGrp:1}}),/rearGrp/)

// ---- The list
for(const id in CARS)assert(carSetup(id)===carSetup(id)&&carSetup(id).hz===C.hz,id)
for(const [id,name] of Object.entries(CARS).flatMap(([id,{model,rivalModel}])=>[model,rivalModel].filter(Boolean).map(name=>[id,name]))){
 const text=readFileSync(new URL(`../resources/app/game/assets/${name}.json`,import.meta.url),'utf8'),file=Buffer.from(JSON.parse(text).base64,'base64')
 const {nodes,materials}=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12))),names=nodes.map(node=>node.name)
 for(const part of ['body','wheelFL','wheelFR','wheelRL','wheelRR'])assert(names.includes(part),`${name} has no ${part}`)
 assert(text.length<2.3e6,name+' is too large')
 if(id!==DEFAULT_CAR)for(const light of ['brake','head'])assert(materials.some(({extras})=>extras?.light===light),`${name} has no ${light} light`)
}
for(const id of ['a removed car','__proto__','constructor',null,undefined])assert.equal(knownCar(id),DEFAULT_CAR)
console.log(Object.keys(CARS).length,'cars listed, unknown ones become the',CARS[DEFAULT_CAR].name)
