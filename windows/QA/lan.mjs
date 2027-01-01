// Loopback seats, transport and replicated state. Run with Node 24+.
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
import {setTimeout as wait} from 'node:timers/promises'
import {openLan,packCar,car} from '../resources/app/game/js/net.js'
const server=createRequire(import.meta.url)('../resources/app/server.js')
const root=fileURLToPath(new URL('../resources/app/game',import.meta.url))
for(let n=1;n<=6;n++){
 const clients=[]
 try{
  const {port,token}=await server.host(root,'Test',n)
  const addr='127.0.0.1:'+port
  for(let i=0;i<n;i++) clients.push(await openLan(addr,i===0,i===0?token:''))
  assert.equal(new Set(clients.map(c=>c.uid)).size,n)
  assert(clients.every(c=>c.capacity===n))
  await assert.rejects(openLan(addr,false),/full/)
  const host=clients[0]
  host.send({v:1,race:{ids:clients.map(c=>c.uid)},car:packCar({x:8,z:3,yaw:0,u:24,v:2,r:-.7,steer:-.16,brake:0,handbrake:1,prog:0,loc:{lat:0},wheelSpin:.25})})
  for(let i=0;i<100&&clients.slice(1).some(c=>!c.peers.has(host.uid));i++)await wait(10)
  for(const client of clients.slice(1)){
   const remote=car(client.peers.get(host.uid).car)
   assert.equal(remote.brake,1);assert.equal(remote.rearRate,.25);assert.equal(remote.v,2)
  }
  console.log('LAN loopback seats and state passed',n)
 }finally{for(const c of clients)c.close();await server.stop()}
}
