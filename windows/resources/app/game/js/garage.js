// The parts of each car of cars.js, ready for carmesh.js.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {bodywork} from './bodywork.js';
import {conceptParts,treadOf} from './car.js';
import {CORNERS,HUBS} from './carmesh.js';
import {VEHICLE} from './setup.js';

const loader=new GLTFLoader();
// The models are text files, because the game may run as a page that can only carry text.
export async function readModel(name){
 const response=await fetch(`assets/${name}.json`);
 if(!response.ok)throw new Error(name+' '+response.status);

 const text=atob((await response.json()).base64),bytes=new Uint8Array(text.length);
 for(let i=0;i<bytes.length;i++)bytes[i]=text.charCodeAt(i);
 return loader.parseAsync(bytes.buffer,'');
}

// parts: every part with the joint it turns with. hubs: where the wheels sit. radius: of the front and rear wheels.
// lamps: where the head and the tail lamp on the left glow.
export function carParts(id,model,mats,ringSides){
 if(id==='formula')return formulaParts(mats);
 if(id!=='concept')return fileParts(model,mats);

 const {body,spin,steer}=conceptParts(model,mats,{ringSides}),parts=[[body,0]];
 CORNERS.forEach((corner,i)=>{
  if(steer[corner])parts.push([steer[corner],1+i]);
  parts.push([spin[corner],5+i]);
 });
 return {parts,hubs:HUBS,radius:[VEHICLE.wheelRadius,VEHICLE.wheelRadius],lamps:[[.74,.68,2.32],[.6,.97,-1.72]],tread:treadOf(model)};
}

function formulaParts(mats){
 const root=new T.Group(),hub=bodywork(root,mats);
 const wheel=corner=>{
  const copy=hub.clone();
  if(corner[1]==='R')copy.rotation.y=Math.PI;
  if(corner[0]==='F')copy.scale.x=.84;
  return copy;
 };
 return {parts:[[root,0],...CORNERS.map((corner,i)=>[wheel(corner),5+i])],hubs:HUBS,radius:[VEHICLE.wheelRadius,VEHICLE.wheelRadius]};
}

// A file whose wheels stand in their place: body, wheelFL to wheelRR, which spin, and hubFL to hubRR, which only steer.
// Materials with a name of carMaterials() get this game's look, the others keep their own.
function fileParts({scene},mats){
 const parts=[],hubs=[],radius=[0,0];
 scene.traverse(o=>{if(o.isMesh)o.material=mats[o.material.name]??o.material});
 for(const node of scene.children){
  const corner=CORNERS.indexOf(node.name.slice(-2)),spins=node.name.startsWith('wheel');
  if(corner<0){
   parts.push([node,0]);
   continue;
  }

  hubs[corner]=node.position.toArray();
  node.position.set(0,0,0);
  parts.push([node,(spins?5:1)+corner]);
  if(spins)radius[corner>>1]=new T.Box3().setFromObject(node).max.y;
 }
 return {parts,hubs,radius,lamps:['head','brake'].map(light=>middleOf(scene,light))};
}

// The middle of the lamps on the left side, a little outside of the car so that the body does not hide their glow
function middleOf(scene,light){
 const sum=new T.Vector3(),point=new T.Vector3();let count=0,end=0;
 scene.traverse(o=>{
  if(!o.isMesh||o.material.userData.light!==light)return;

  const {position}=o.geometry.attributes;
  for(let i=0;i<position.count;i++){
   point.fromBufferAttribute(position,i);
   if(point.x<=.1)continue;

   sum.add(point);
   if(Math.abs(point.z)>Math.abs(end))end=point.z;
   count++;
  }
 });
 return [sum.x/Math.max(1,count),sum.y/Math.max(1,count),end+Math.sign(end)*.05];
}
