// One shader for every part of every car. Each vertex knows its own colour and finish, and the wheel it turns with;
// where the cars are and what their lights do is one small table that is refreshed each frame.
import * as T from 'three';
import { HUBS, MAX_BEAM } from './carmesh.js';
// What the cars see around them right now: drawn into a small cube at the best graphics levels.
export const LIVE = { uCube: { value: null }, uLive: { value: 0 } };
export const MAX_CARS = 5, ROWS = 11; // rows of the table for one car, see Fleet.write
export const TABLE = `uniform vec4 uCar[${MAX_CARS * ROWS}];`;

const POSE = /* glsl */`
  attribute float car; attribute vec4 rig; ${TABLE}
  const vec3 HUB[4]=vec3[4](${HUBS.map(h => `vec3(${h.map(v => v.toFixed(3))})`)});
  void place(inout vec3 p,inout vec3 n){ int c=int(car)*${ROWS},j=int(rig.x)-1,row=c+3;
    if(j>=0){ row=c; bool front=(j&3)<2; vec4 turn=uCar[c+6];
      if(j>3){ float a=front?turn.x:turn.y; mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a)); p.yz=m*p.yz; n.yz=m*n.yz; }
      if(front){ float a=(j&1)==0?turn.z:turn.w; mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a)); p.xz=m*p.xz; n.xz=m*n.xz; }
      p+=HUB[j&3]; p.y+=uCar[c+10][j&3]; }
    vec4 q=vec4(p,1.); p=vec3(dot(uCar[row],q),dot(uCar[row+1],q),dot(uCar[row+2],q));
    n=vec3(dot(uCar[row].xyz,n),dot(uCar[row+1].xyz,n),dot(uCar[row+2].xyz,n)); }`;

const VERTEX_HEAD = /* glsl */`#include <common>
  attribute vec4 tone,finish,beam; ${POSE}
  flat varying vec4 vTone,vFinish,vBeam,vAccent; varying vec3 vP,vNo; varying vec2 vTread;
  vec3 toLinear(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }`;

const VERTEX_LOOK = /* glsl */`
  vec3 objectNormal=normal,posed=position; vP=position; vNo=normal; vTread=uv;
  { int c=int(car)*${ROWS}; vec3 accent=uCar[c+9].rgb; vec2 lamps=uCar[c+7].xy;
    vTone=vec4(rig.y<.5?toLinear(tone.rgb):rig.y<1.5?uCar[c+8].rgb:accent,rig.w); vFinish=vec4(finish.xyz,tone.a); vAccent=vec4(accent,lamps.y);
    float power=rig.z<.5||rig.z>2.5?beam.a*${MAX_BEAM.toFixed(1)}:rig.z<1.5?1.4+lamps.x*3.6:beam.a*${MAX_BEAM.toFixed(1)}*lamps.y;
    vBeam=vec4((rig.z>2.5?accent:toLinear(beam.rgb))*power,lamps.x); }
  place(posed,objectNormal);`;

// Air intakes and light signature, projected onto the nose
const SIGNATURE = /* glsl */`
  float seg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,r=b-a; return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.)); }
  float hexa(vec2 p){ p*=46.; vec2 s=vec2(1.,1.732); vec2 a=mod(p,s)-s*.5,b=mod(p-s*.5,s)-s*.5; vec2 g=abs(dot(a,a)<dot(b,b)?a:b); return max(g.x,dot(g,s*.5)); }
  void signature(inout vec3 col,inout vec3 glow,out float grille,float on){
    vec2 p=vec2(abs(vP.x),vP.y); float front=step(1.55,vP.z)*step(.12,vNo.z)*on;
    float mid=max(max(p.y-.545,.205-p.y),p.x-mix(.165,.235,smoothstep(.2,.5,p.y)));
    float sd=max(max(.265-p.y,p.y-mix(.40,.485,smoothstep(.34,.95,p.x))),max(.315-p.x,p.x-.90));
    float d=min(mid,sd),aa=fwidth(d)+1e-4; grille=(1.-smoothstep(0.,aa,d))*front;
    float edge=(1.-smoothstep(.009,.009+aa,abs(d-.004)))*front;
    float hx=smoothstep(.40,.46,hexa(vP.xy)); col=mix(mix(col,vec3(mix(.0015,.035,hx)),grille),vAccent.rgb,edge);
    float l=min(seg(p,vec2(.815,.690),vec2(.885,.615)),seg(p,vec2(.885,.615),vec2(.80,.590)));
    float lamp=(1.-smoothstep(.007,.012,l))*front;
    float bar=(1.-smoothstep(.007,.011,abs(p.y-.735+p.x*p.x*.05)))*step(vP.z,-1.5)*step(vNo.z,-.1)*step(p.x,.93)*on;
    glow+=vAccent.a*(vec3(2.4,3.6,5.2)*lamp+vec3(2.2,.09,.05)*bar*(1.+vBeam.a*1.6)); }
  vec3 treaded(vec3 n,vec3 eye,float on){
    vec3 q0=dFdx(eye),q1=dFdy(eye),q1p=cross(q1,n),q0p=cross(n,q0); vec2 s0=dFdx(vTread),s1=dFdy(vTread);
    vec3 t=q1p*s0.x+q0p*s1.x,b=q1p*s0.y+q0p*s1.y; float d=max(dot(t,t),dot(b,b)); d=d==0.?0.:inversesqrt(d);
    vec3 m=texture2D(uTread,vTread).xyz*2.-1.; return mix(n,normalize(t*d*m.x+b*d*m.y+n*m.z),on); }`;

const FRAGMENT_HEAD = /* glsl */`#include <common>
  flat varying vec4 vTone,vFinish,vBeam,vAccent; varying vec3 vP,vNo; varying vec2 vTread; uniform sampler2D uTread;
  bool role(int bit){ return (int(vTone.a+.5)&bit)!=0; }
  float grille=0.; ${SIGNATURE}`;

const LIVE_IBL = T.ShaderChunk.envmap_physical_pars_fragment
  .replace('return envMapColor.rgb * envMapIntensity;', 'vec3 liveC=min(textureLod(uCube,reflectVec,roughness*6.5).rgb,vec3(1.7)); return mix(envMapColor.rgb,liveC,role(2)?uLive:0.)*envMapIntensity;')
  .replace('#ifdef USE_ENVMAP', 'uniform samplerCube uCube; uniform float uLive;\n#ifdef USE_ENVMAP');

const LIGHTS = T.ShaderChunk.lights_physical_fragment
  .replace('material.clearcoat = clearcoat;', 'material.clearcoat = vFinish.w*(1.-grille);')
  .replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = vFinish.z;');

export function carPaint({ table, tread, glass }) {
  const material = new T.MeshPhysicalMaterial({ clearcoat: 1, transparent: glass !== undefined, opacity: glass ?? 1, depthWrite: glass === undefined });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, LIVE, { uCar: { value: table }, uTread: { value: tread } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_HEAD)
      .replace('#include <beginnormal_vertex>', VERTEX_LOOK)
      .replace('#include <begin_vertex>', 'vec3 transformed=posed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <color_fragment>', 'diffuseColor.rgb=vTone.rgb; totalEmissiveRadiance=vBeam.rgb; signature(diffuseColor.rgb,totalEmissiveRadiance,grille,role(1)?1.:0.);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(vFinish.y,.6,grille);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFinish.x*(1.-grille);')
      .replace('#include <normal_fragment_maps>', 'normal=treaded(normal,-vViewPosition,role(4)?1.:0.);')
      .replace('#include <lights_physical_fragment>', LIGHTS)
      .replace('#include <envmap_physical_pars_fragment>', LIVE_IBL);
  };
  material.customProgramCacheKey = () => 'car';
  return material;
}

export function carShadow(table) {
  const material = new T.MeshDepthMaterial();
  material.onBeforeCompile = shader => {
    shader.uniforms.uCar = { value: table };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE}`)
      .replace('#include <begin_vertex>', 'vec3 transformed=position,unused=vec3(0.); place(transformed,unused);');
  };
  material.customProgramCacheKey = () => 'car-shadow';
  return material;
}
