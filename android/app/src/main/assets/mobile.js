'use strict';
(()=>{
 const id=s=>document.getElementById(s);
 if(window.MobileRace){
  const requests=new Map();
  let n=0;
  window.lanReply=(key,ok,text)=>{
   const task=requests.get(key);
   if(!task)return;
   clearTimeout(task.timer);requests.delete(key);
   if(!ok)return task.reject(new Error(text));
   try{task.resolve(JSON.parse(text))}catch(e){task.reject(e)}
  };
  const call=(method,...args)=>new Promise((resolve,reject)=>{
   const key=++n;
   const timer=setTimeout(()=>window.lanReply(key,false,'Network request timed out'),5500);
   requests.set(key,{resolve,reject,timer});
   try{MobileRace[method](key,...args)}catch(e){window.lanReply(key,false,e.message)}
  });
  window.desktop={host:(name,seats)=>call('host',name,seats),find:()=>call('find'),stopHost:()=>MobileRace.stopHost()};
 }
 id('options').onclick=()=>{id('tuning').hidden=false};
 id('done').onclick=()=>{id('tuning').hidden=true};
 const pressed=new Map();
 function change(pointer,button){
  const before=pressed.get(pointer);
  if(before===button)return;
  pressed.delete(pointer);
  if(before&&![...pressed.values()].includes(before)){
   before.classList.remove('down');
   window.driveButton?.(before.dataset.drive,false);
  }
  if(button){
   pressed.set(pointer,button);
   button.classList.add('down');
   window.driveButton?.(button.dataset.drive,true);
  }
 }
 window.cancelDrive=()=>{for(const pointer of [...pressed.keys()])change(pointer,null)};
 for(const b of document.querySelectorAll('[data-drive]')){
  b.addEventListener('pointerdown',e=>{
   e.preventDefault();
   b.setPointerCapture(e.pointerId);change(e.pointerId,b);
  });
  b.addEventListener('pointermove',e=>{
   if(!pressed.has(e.pointerId)||b.parentNode.id!=='turn')return;
   const over=document.elementFromPoint(e.clientX,e.clientY)?.closest('#turn button');
   if(over)change(e.pointerId,over);
  });
  for(const type of ['pointercancel','pointerup','lostpointercapture'])b.addEventListener(type,e=>change(e.pointerId,null));
 }
 addEventListener('contextmenu',e=>{if(!e.target.matches('input'))e.preventDefault()});
 addEventListener('error',e=>{
  if(!document.documentElement.dataset.screen&&e.message)id('load-msg').textContent='Could not load 3D graphics. Check Android System WebView and restart the game.';
 });
})();
