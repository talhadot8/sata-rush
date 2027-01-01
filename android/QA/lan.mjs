// Run from android with Node 24 and JDK 17+. Use the exact JS client from the APK.
import {spawn, execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {delimiter} from 'node:path'
import {mkdirSync,readdirSync} from 'node:fs'
import {openLan} from '../app/src/main/assets/js/net.js'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
mkdirSync('build/test', {recursive:true})
const cp=['build/test','QA/json-20250107.jar',...readdirSync('app/libs').filter(j=>j.endsWith('.jar')).map(j=>'app/libs/'+j)].join(delimiter)
execFileSync('java',['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',cp,'-d','build/test',
 'app/src/main/java/com/satarush/racing/LanRace.java','QA/Host.java'],{stdio:'inherit'})
for(let n=1;n<=6;n++){
 const h=spawn('java',['-cp',cp,'com.satarush.racing.Host',String(n)],{stdio:['pipe','pipe','inherit']})
 const members=[]
 const closed=once(h,'exit')
 const timer=setTimeout(()=>h.kill(),15000)
 try{
  const lines=createInterface({input:h.stdout})
  const {token,port}=JSON.parse((await once(lines,'line'))[0])
  const addr='127.0.0.1:'+port
  for(let i=0;i<n;i++){
   const m=await openLan(addr,i===0,i===0?token:'')
   assert.equal(m.capacity,n)
   members.push(m)
   m.send({v:1,name:'Guest'+i})
  }
  await assert.rejects(openLan(addr,false),/full/)
  const host=members[0]
  for(let i=0;i<50 && host.peers.size<n-1;i++)await sleep(10)
  assert.equal(host.peers.size,n-1)
  const ids=members.map(p=>p.uid)
  host.send({v:1,race:{ids},car:[101,-22,2,25]})
  for(const guest of members.slice(1)){
   for(let i=0;i<50&&!guest.peers.get(host.uid)?.race;i++)await sleep(10)
   assert.deepEqual(guest.peers.get(host.uid).race.ids,ids)
   assert.equal(guest.peers.get(host.uid).car[0],101)
  }
  console.log('Android LAN seats and state passed',n)
 }finally{
  for(const c of members)c.close()
  h.stdin.end('x')
  const [code]=await closed
  clearTimeout(timer)
  assert.equal(code,0,'Test host did not shut down normally')
 }
}
