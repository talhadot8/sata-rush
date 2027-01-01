import * as T from 'three';
import * as TR from './track.js';
import * as TX from './textures.js';
import {cityBlock} from './street.js';

export function surface(kind,aniso){
  const {map,roughnessMap,bumpMap}=TX.street(kind);
  for(const t of [map,roughnessMap,bumpMap])t.anisotropy=aniso;
  return {map,roughnessMap,bumpMap,bumpScale:kind==='brick'?.28:.14};
}

const FAINT=.12,FAINT_UNTIL=110; // metres: strips thinner than this are left out beyond that distance
const PIECE=42,BLOCK=7,STREET_UNTIL=340; // track samples, track samples, metres; the skyline stays in view farther out
const thickness=([a,b,,d])=>Math.min(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),Math.hypot(a[0]-d[0],a[1]-d[1],a[2]-d[2]));

function streetPiece(a){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(a.pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(a.uv,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(a.col,3));
  geometry.setIndex(a.idx);
  geometry.computeVertexNormals();
  return geometry;
}

export function addStreet({batch,maxAniso:aniso}){
  const atlas=TX.shopSigns();
  atlas.anisotropy=aniso;
  const opts={vertexColors:true,side:T.DoubleSide};
  const materials={
    7:new T.MeshStandardMaterial({...opts,...surface('brick',aniso),roughness:1,envMapIntensity:.6}),
    8:new T.MeshStandardMaterial({...opts,map:atlas,emissiveMap:atlas,emissive:0xffffff,emissiveIntensity:3.5,roughness:.25}),
    9:new T.MeshBasicMaterial({...opts,map:atlas}),
    10:new T.MeshBasicMaterial({...opts,color:new T.Color(4.8,4.8,4.8)}),
    11:new T.MeshStandardMaterial({...opts,metalness:.39,roughness:.41,envMapIntensity:1.3})
  };
  const batches={};
  for(const [id,material] of Object.entries(materials)){
    batches[id]=batch('street '+id,material,{receives:id==='7'||id==='11',reflected:id!=='11',fixedReach:true});
  }
  batches.faint=batch('street trim',materials[11]);

  const tint=new T.Color();
  for(let start=0;start<TR.N;start+=PIECE){
    const buckets={};
    const emit=(k,col,pts,uv=[0,0,1,1])=>{
      const a=buckets[k===11&&thickness(pts)<FAINT?'faint':k]??={pos:[],uv:[],col:[],idx:[]};
      const n=a.pos.length/3;
      tint.setHex(col);
      const gain=k===9?1.55:1;
      for(const p of pts){
        a.pos.push(...p);
        a.col.push(tint.r*gain,tint.g*gain,tint.b*gain);
      }
      const [x,y,u,v]=uv;
      a.uv.push(x,y,u,y,u,v,x,v);
      a.idx.push(n,n+1,n+2,n,n+2,n+3);
    };

    for(let j=start;j<Math.min(TR.N,start+PIECE);j+=BLOCK)for(const side of [-1,1])cityBlock(j,side,emit);
    for(const [id,a] of Object.entries(buckets))batches[id].put([{shape:streetPiece(a),until:id==='faint'?FAINT_UNTIL:STREET_UNTIL}]);
  }
}
