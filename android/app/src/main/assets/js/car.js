import {wheelAngle} from './physics.js';
// The hypercar: satin graphite over electric blue, with light signature, rear wing and glowing brakes.
import * as T from '../vendor/three/three.module.js';
import { addLight } from './post.js';
// What the cars see around them right now: drawn into a small cube each frame at the best graphics levels.
export const LIVE = { uCube: { value: null }, uLive: { value: 0 } };
const IBL = T.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;', 'vec3 liveC=min(textureLod(uCube,reflectVec,roughness*6.5).rgb,vec3(1.7)); return mix(envMapColor.rgb,liveC,uLive)*envMapIntensity;').replace('#ifdef USE_ENVMAP', 'uniform samplerCube uCube; uniform float uLive;\n#ifdef USE_ENVMAP');
const live = (m, key) => { const f = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { f.call(m, sh, r); Object.assign(sh.uniforms, LIVE); sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', IBL); }; m.customProgramCacheKey = () => 'live-' + key; return m; };
const WH = { FL: [.975, .384, 1.486], FR: [-.977, .384, 1.484], RL: [.983, .384, -1.314], RR: [-.982, .384, -1.314] };
export const PAINTS = { graphite: ['Graphite and blue', 0x39414f, 0x0d86d0], midnight: ['Midnight and cyan', 0x0c1d4c, 0x17b4e8], silver: ['Silver and red', 0x9aa2ae, 0xc4141c], crimson: ['Crimson and carbon', 0x8c0a12, 0x14161a] };
export function carMaterials(main, accent, hero, glass = hero ? .62 : .9) {
  const P = o => new T.MeshPhysicalMaterial(o), S = o => new T.MeshStandardMaterial(o);
  const paint = hero ? P({ color: main, metalness: .82, roughness: .34, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.55 }) : S({ color: main, metalness: .75, roughness: .3, envMapIntensity: 1.2 });
  if (hero) Object.assign(paint.userData, { brake: { value: 0 }, lit: { value: 1 }, acc: { value: new T.Color(accent) } });
  if (hero) paint.onBeforeCompile = sh => { // air intakes and light signature, projected onto the nose
    sh.uniforms.uBrake = paint.userData.brake; sh.uniforms.acc = paint.userData.acc; sh.uniforms.uLit = paint.userData.lit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position; vNo=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP,vNo; uniform vec3 acc; uniform float uBrake,uLit; float gGrille=0., gDrl=0., gBar=0.;
      float seg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,r=b-a; return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.)); }
      float hexa(vec2 p){ p*=46.; vec2 s=vec2(1.,1.732); vec2 a=mod(p,s)-s*.5,b=mod(p-s*.5,s)-s*.5; vec2 g=abs(dot(a,a)<dot(b,b)?a:b); return max(g.x,dot(g,s*.5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p=vec2(abs(vP.x),vP.y); float front=step(1.55,vP.z)*step(.12,vNo.z);
        float mid=max(max(p.y-.545,.205-p.y),p.x-mix(.165,.235,smoothstep(.2,.5,p.y)));
        float sd=max(max(.265-p.y,p.y-mix(.40,.485,smoothstep(.34,.95,p.x))),max(.315-p.x,p.x-.90));
        float d=min(mid,sd), aa=fwidth(d)+1e-4; gGrille=(1.-smoothstep(0.,aa,d))*front;
        float edge=(1.-smoothstep(.009,.009+aa,abs(d-.004)))*front;
        float hx=smoothstep(.40,.46,hexa(vP.xy)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(mix(.0015,.035,hx)),gGrille); diffuseColor.rgb=mix(diffuseColor.rgb,acc,edge);
        float l=min(seg(p,vec2(.815,.690),vec2(.885,.615)),seg(p,vec2(.885,.615),vec2(.80,.590))); gDrl=(1.-smoothstep(.007,.012,l))*front;
        gBar=(1.-smoothstep(.007,.011,abs(p.y-.735+p.x*p.x*.05)))*step(vP.z,-1.5)*step(vNo.z,-.1)*step(p.x,.93); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=uLit*(vec3(2.4,3.6,5.2)*gDrl+vec3(2.2,.09,.05)*gBar*(1.+uBrake*1.6));')
      .replace('#include <lights_physical_fragment>', 'metalnessFactor*=1.-gGrille; roughnessFactor=mix(roughnessFactor,.6,gGrille);\n#include <lights_physical_fragment>\n material.clearcoat*=1.-gGrille;'); };
  if (hero) live(paint, 'paint');
  const acc0 = hero ? P({ color: accent, metalness: .45, roughness: .3, clearcoat: .8, clearcoatRoughness: .1 }) : S({ color: accent, metalness: .45, roughness: .3 }), acc = hero ? live(acc0, 'accent') : acc0;
  const black = S({ color: 0x08090b, roughness: .5, metalness: .2 }), carbon = S({ color: 0x0f1114, roughness: .28, metalness: .5 });
  return { 'Paint 1': paint, 'Paint 2': acc, Trim: black, Mechanical: S({ color: 0x0b0c0e, roughness: .7, metalness: .4, side: T.DoubleSide }), carbon,
    Glass: S({ color: 0x05070a, roughness: .04, metalness: .2, transparent: true, opacity: glass, envMapIntensity: 1.5, depthWrite: false }),
    'Interior 1': S({ color: 0x0c0d10, roughness: .75 }), 'Interior 2': S({ color: 0x14161a, roughness: .7 }), 'Interior 3': S({ color: accent, roughness: .6 }), 'Panel Sides': black, Plate: carbon,
    Signallight: S({ color: 0x220804, roughness: .3, emissive: 0xff5a10, emissiveIntensity: .15 }), Brakelight: S({ color: 0x300000, roughness: .3, emissive: 0xff1408, emissiveIntensity: 2 }),
    Headlight: S({ color: 0xffffff, emissive: 0xcfe6ff, emissiveIntensity: 4.5 }), Mirror: S({ color: 0xffffff, metalness: 1, roughness: .03 }), Brake: S({ color: accent, roughness: .35, metalness: .3 }), Disc: S({ color: 0x8a8d92, metalness: 1, roughness: .38 }),
    Rim1: S({ color: 0x101216, metalness: .8, roughness: .32 }), Rim2: S({ color: 0xb8bec8, metalness: 1, roughness: .2 }), Tireside: S({ color: 0x0c0c0d, roughness: .85 }), Tiretread: S({ color: 0x0b0b0c, roughness: .92 }),
    ring: S({ color: accent, roughness: .35, emissive: accent, emissiveIntensity: .25 }), };
}
let shadeT; const shade = () => { // soft contact shadow under the car
  if (shadeT) return shadeT; const c = document.createElement('canvas'); c.width = 128; c.height = 224; const g = c.getContext('2d'); g.filter = 'blur(13px)'; g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(27, 30, 74, 164); return shadeT = new T.CanvasTexture(c); };
function wing() { // aerofoil section swept across the car
  const s = new T.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(.05, .05, .16, .035); s.lineTo(.36, .1); s.lineTo(.36, .085); s.quadraticCurveTo(.12, -.01, 0, 0);
  const g = new T.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: false, steps: 12, curveSegments: 8 }); g.translate(0, 0, -.85); g.rotateY(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - Math.abs(p.getX(i)) ** 2 * .06); g.computeVertexNormals(); return g;
}
export function buildCar(gltf, mats, hero, glowT) {
  const car = new T.Group(), body = new T.Group(), wheels = {}; car.add(body);
  const use = n => { const m = n.clone(true); m.traverse(o => { if (!o.isMesh) return; const k = o.material.name; const src = o.material; o.material = mats[k] || mats.Trim; if (k === 'Tiretread' && src.normalMap && !o.material.normalMap) o.material.normalMap = src.normalMap; o.castShadow = k !== 'Glass'; o.receiveShadow = hero; o.renderOrder = k === 'Glass' ? 2 : 0; }); return m; };
  for (const n of [...gltf.scene.children]) { if (n.name === 'body') { body.add(use(n)); continue; }
    const k = n.name.slice(-2), w = wheels[k] ??= (() => { const steer = new T.Group(), spin = new T.Group(); steer.position.set(...WH[k]); steer.add(spin); car.add(steer); return { steer, spin }; })(); (n.name.startsWith('wheel') ? w.spin : w.steer).add(use(n)); }
  const ringG = new T.TorusGeometry(.318, .009, 8, 56).rotateY(Math.PI / 2); for (const k in wheels) { const r = new T.Mesh(ringG, mats.ring); r.position.x = (k[1] === 'L' ? 1 : -1) * (k[0] === 'F' ? .135 : .13); wheels[k].spin.add(r); }
  const w = new T.Mesh(wing(), mats.carbon); w.position.set(0, 1.12, -1.5); w.castShadow = true; body.add(w); const edge = new T.Mesh(new T.BoxGeometry(1.7, .012, .02), mats['Paint 2']); edge.position.set(0, 1.19, -1.87); body.add(edge);
  for (const s of [1, -1]) { const st = new T.Mesh(new T.BoxGeometry(.025, .24, .2), mats.carbon); st.position.set(.52 * s, 1.03, -1.62); st.rotation.x = .25; st.castShadow = true; body.add(st); const ep = new T.Mesh(new T.BoxGeometry(.014, .11, .4), mats['Paint 2']); ep.position.set(.855 * s, 1.1, -1.68); body.add(ep); }
  const blob = new T.Mesh(new T.PlaneGeometry(3.1, 5.6).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: shade(), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); blob.position.set(0, .03, .2); blob.renderOrder = 1; car.add(blob);
  const glows = []; const halo = (x, y, z, c, size) => { const m = new T.Sprite(new T.SpriteMaterial({ ...addLight({ map: glowT, color: c }), fog: false })); m.position.set(x, y, z); m.scale.setScalar(size); body.add(m); return m; };
  const tails = [halo(.6, .97, -1.72, new T.Color(.6, .03, .015), .8), halo(-.6, .97, -1.72, new T.Color(.6, .03, .015), .8)]; for (const s of [1, -1]) glows.push(halo(.74 * s, .68, 2.32, new T.Color(.2, .32, .5), hero ? .3 : 1.3));
  return { group: car, body, wheels, mats, tails, glows, spin: 0,
    pose({ x, y, z, yaw, pitch = 0, roll = 0, steer = 0, dSpin = 0, rearRate = 1, angles, brake = 0, bob = 0 }) {
      car.position.set(x, y, z); car.rotation.set(0, yaw, 0); car.rotateX(pitch.slope ?? 0); body.rotation.set(pitch.body ?? pitch, 0, roll); body.position.y = bob;
      if(angles){this.spin=angles.frontRotation;this.rearSpin=angles.rearRotation;}
      else {this.rearSpin=(this.spin===0?0:(this.rearSpin??this.spin))+dSpin*rearRate;this.spin+=dSpin;}
      for(const k in wheels){
        wheels[k].spin.rotation.x=k[0]==='R'?this.rearSpin:this.spin;
        if(k[0]==='F')wheels[k].steer.rotation.y=wheelAngle(steer,k[1]==='L'?1:-1);
      }
      if (mats['Paint 1'].userData.brake) mats['Paint 1'].userData.brake.value = brake; mats.Brakelight.emissiveIntensity = 1.4 + brake * 3.6; tails.forEach(t => t.scale.setScalar(hero ? .16 + brake * .5 : .4 + brake * .7)); } };
}
