import {bodywork} from './bodywork.js';
import {conceptParts} from './car.js';
import {CORNERS} from './carmesh.js';
import * as T from 'three';
export const specs = {
 concept:['Concept GT',1,1], veloce:['Bugatti-inspired V16',1,1],
 formula:['F2 single-seater',1,1], rally:['Rally RS',1,1]
};
export const REFERENCE_PAINT={formula:0x8491a8,veloce:0x222938};

// Every part of a model paired with the joint it turns with, see carmesh.js
export function carParts(id,source){
 if(id==='formula'||id==='veloce'){
  const root=new T.Group(),hub=bodywork(root,source.mats,id==='formula');
  return [[root,0],...CORNERS.map((corner,i)=>[cornerWheel(hub,corner,id),5+i])];
 }

 const {body,spin,steer}=conceptParts(source.gltf,source.mats,source);
 const parts=[[id==='rally'?rally(source.mats):body,0]];
 CORNERS.forEach((corner,i)=>{
  if(steer[corner])parts.push([steer[corner],1+i]);
  parts.push([spin[corner],5+i]);
 });
 return parts;
}

function cornerWheel(hub,corner,id){
 const wheel=hub.clone();
 if(corner[1]==='R')wheel.rotation.y=Math.PI;
 if(id==='formula'&&corner[0]==='F')wheel.scale.x=.84;
 return wheel;
}

function rally(m){
  const root=new T.Group(), blue=m['Paint 2'], black=m.carbon, dark=m.Trim, glass=m.Mirror, lamp=new T.MeshStandardMaterial({color:0xeefaff,emissive:0x86bafa,emissiveIntensity:1.1});
  const shell=new T.MeshPhysicalMaterial({metalness:.54,roughness:.24,clearcoat:.9});
  shell.userData.tint='paint';
  const windowMat=new T.MeshStandardMaterial({color:0x102235,metalness:.65,roughness:.13});
  function mesh(g,mat,x=0,y=0,z=0){const o=new T.Mesh(g,mat);o.position.set(x,y,z);root.add(o);return o}
  const box=(x,y,z,a,b,c,mat=black)=>mesh(new T.BoxGeometry(a,b,c),mat,x,y,z);
  function hull(rows,mat=shell){
   const points=[],faces=[],n=32;
   rows.forEach(([z,w,b,t],i)=>{for(let j=0;j<n;j++){
    const f=x=>Math.sign(x)*Math.abs(x)**.54,a=j*Math.PI*2/n;
    points.push(w*f(Math.cos(a)),(b+t)/2+(t-b)/2*f(Math.sin(a)),z);
    if(i){const k=i*n+j,l=i*n+(j+1)%n;faces.push(k-n,l-n,k,k,l-n,l)}
   }});
   const end=(rows.length-1)*n;
   for(let j=1;j<n-1;j++)faces.push(0,j+1,j,end,end+j,end+j+1);
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(faces);g.computeVertexNormals();return mesh(g,mat)
  }
   hull([[-2.04,1,.19,.88],[-1.45,1.095,.18,1.01],[-.85,1.02,.14,.93],[.35,.99,.15,.86],[1.45,1.08,.16,.87],[2.06,1.04,.17,.79],[2.27,.91,.2,.73]]);
   hull([[-1.94,.86,.68,1.19],[-1.13,.84,.75,1.53],[-.48,.83,.74,1.55],[.33,.79,.72,1.5],[1.3,.87,.7,.84]],windowMat);
   hull([[-1.42,.68,1.4,1.49],[-.51,.76,1.5,1.57],[.34,.71,1.46,1.53]]);
   box(0,.165,2.1,2.1,.055,.45);box(0,.39,-2.05,1.95,.37,.08);
   box(0,.71,-2.06,1.89,.046,.045,m.Brakelight);
   for(const s of [-1,1]){
    box(s*1.01,.19,.06,.1,.12,2.11,blue);
    box(s*.71,.42,2.226,.45,.24,.12);
    box(s*1.08,.91,.69,.24,.095,.13,blue);
    {
     box(.81*s,1.45,-1.79,.05,.29,.31);
     for(const x of [.38,.68])mesh(new T.CylinderGeometry(.122,.122,.1,24),lamp,s*x,.66,2.29).rotation.x=Math.PI/2;
     box(.93*s,1,-.87,.1,.6,.13,blue).rotation.z=.25*s
    }
    for(const x of [.32,.51]) mesh(new T.CylinderGeometry(.082,.082,.17,24),glass,x*s,.34,-2.1).rotation.x=Math.PI/2;
   }
   box(0,.39,2.28,.53,.38,.03,dark);
   {box(0,1.605,-1.8,1.94,.07,.4,blue);box(0,1.58,0,.5,.13,.43)}
 return root;
}
