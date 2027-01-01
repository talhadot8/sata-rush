import * as T from '../vendor/three/three.module.js';
import * as TR from './track.js';
import * as TX from './textures.js';
import {cityBlock,shopAtlas,streetMaterial} from './street.js';

export function surface(kind,aniso){
  const images=streetMaterial(kind);
  const map=TX.tex(images.color),roughnessMap=TX.tex(images.rough,false),bumpMap=TX.tex(images.height,false);
  for(const t of [map,roughnessMap,bumpMap])t.anisotropy=aniso;
  return {map,roughnessMap,bumpMap,bumpScale:kind==='brick'?.28:.14};
}

// Meshes are batched into street sections. Limit per-frame work to the blocks
// near the car, while the more distant skyline remains in view.
export function addStreet(scene,aniso){
  const atlas=TX.tex(shopAtlas(),true,false);
  atlas.anisotropy=aniso;
  const opts={vertexColors:true,side:T.DoubleSide};
  const materials={
    7:new T.MeshStandardMaterial({...opts,...surface('brick',aniso),roughness:1,envMapIntensity:.6}),
    8:new T.MeshStandardMaterial({...opts,map:atlas,emissiveMap:atlas,emissive:0xffffff,emissiveIntensity:3.5,roughness:.25}),
    9:new T.MeshBasicMaterial({...opts,map:atlas}),
    10:new T.MeshBasicMaterial({...opts,color:new T.Color(4.8,4.8,4.8)}),
    11:new T.MeshStandardMaterial({...opts,metalness:.39,roughness:.41,envMapIntensity:1.3})
  };
  const chunks=[],tint=new T.Color();
  for(let start=0;start<TR.N;start+=42){
    const buckets={},center=TR.at((start+21)*TR.STEP,0);
    const group=new T.Group();
    group.name='Shopfronts '+start;
    scene.add(group);chunks.push({group,center});
    function emit(k,col,pts,uv=[0,0,1,1]){
      const a=buckets[k]??={pos:[],uv:[],col:[],idx:[]};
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
    }
    for(let j=start;j<Math.min(TR.N,start+42);j+=7)
      for(const side of [-1,1])cityBlock(j,side,emit);
    for(const [id,a] of Object.entries(buckets)){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(a.pos,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(a.uv,2));
      geo.setAttribute('color',new T.Float32BufferAttribute(a.col,3));
      geo.setIndex(a.idx);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,materials[id]);
      mesh.receiveShadow=id==='7'||id==='11';
      group.add(mesh);
    }
  }
  return (_,cam)=>{
    for(const {group,center} of chunks){
      group.visible=(center.x-cam.x)**2+(center.z-cam.z)**2<340**2;
    }
  };
}
