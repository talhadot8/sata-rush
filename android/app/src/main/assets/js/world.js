// The scenery: road, verge, hills, barriers, trees, lamps, grandstand and wind turbines.
import * as T from '../vendor/three/three.module.js';
import * as TR from './track.js';
import * as TX from './textures.js';
import {surface} from './streetscape.js';
import { props } from './props.js';
import { glossy, addLight } from './post.js';
import { makeSky, setSky, SUN, HZ } from './sky.js';
const vnoise = (() => { const S = 256, a = TX.noise(S, 8, 1, 31); return (x, z) => { x = ((x % S) + S) % S; z = ((z % S) + S) % S; const i = x | 0, j = z | 0, u = x - i, v = z - j, i1 = (i + 1) % S, j1 = (j + 1) % S; return (a[j * S + i] * (1 - u) + a[j * S + i1] * u) * (1 - v) + (a[j1 * S + i] * (1 - u) + a[j1 * S + i1] * u) * v; }; })();
export const fbm = (x, z) => vnoise(x, z) * .55 + vnoise(x * 2.1 + 40, z * 2.1) * .28 + vnoise(x * 4.3, z * 4.3 + 90) * .17;
export const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
export function groundAt(x, z, L = TR.locate(x, z)) {
  const m = TR.map, [amp, off, peak] = m.hills, base = TR.Y[L.i], far = Math.hypot(x, z);
  let hills = fbm(x * .06, z * .06) * amp + off + ss(700, 1900, far) * (60 * Math.min(1, peak / 200) + fbm(x * .025 + 9, z * .025) * peak * (1 - .75 * ss(.55, .95, (x * SUN.x + z * SUN.z) / (far + 1))));
  if (m.mesa) { const f = fbm(x * .07 + 30, z * .07 + 8); for (const [e, h] of [[.55, 34], [.60, 40], [.68, 46]]) hills += h * ss(e, e + .022, f) * ss(90, 190, L.d); }
  let near = base - .75 * (1 - ss(18, 27, L.d)) - ss(24, 60, L.d) * .4;
  let y = near + (hills - base) * ss(30, 170, L.d);
  if (m.sea) { const k = ss(m.sea - 12, m.sea + 26, z + Math.sin(x * .012) * 10); y = y * (1 - k) - 7 * k; }
  return y;
}
// A strip that follows the track. prof = [[lat, dy], ...]
function ribbon(prof, { v = 14, uScale = null, from = 0, to = TR.N, color } = {}) {
  const w = prof.length, n = to - from, P = [], U = [], C = [], I = [], vk = Math.max(1, Math.round(TR.LEN / v)) / TR.N;
  for (let k = 0; k <= n; k++) { const i = TR.idx(from + k);
    prof.forEach(([lat, dy], j) => { const x = TR.X[i] - TR.TZ[i] * lat, z = TR.Z[i] + TR.TX[i] * lat; P.push(x, TR.Y[i] + dy, z);
      if (uScale) U.push(x / uScale, z / uScale); else U.push(j / (w - 1), (from + k) * vk);
      const c = color ? color(x, z, from + k, j) : [1, 1, 1]; C.push(...c); });
    if (k < n) for (let j = 0; j < w - 1; j++) { const a = k * w + j, b = a + w; I.push(a, a + 1, b, b, a + 1, b + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const tint = (x, z) => { const k = TR.map.ground; if (k !== 'grass') { const v = k === 'snow' ? .9 + fbm(x * .3, z * .3) * .2 : .8 + fbm(x * .3, z * .3) * .4; return [v, v, v]; } const a = .62 + fbm(x * .35, z * .35) * .75, d = fbm(x * .12 + 50, z * .12); return [a * (1 + d * .28), a, a * (.92 - d * .2)]; };

export function buildWorld(M, { trees, cards, maxAniso }) {
  TR.setMap(M); setSky(M.sky); const { N, STEP, LEN } = TR;
  const scene = new T.Scene(); scene.fog = new T.FogExp2(0xffffff, M.fog);
  const sky = makeSky(M.sky); scene.add(sky);
  const sun = new T.DirectionalLight(...M.sun), sd = SUN.clone().setY(M.sky.light).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 40, bottom: -40, near: 1, far: 260 }); scene.add(sun, sun.target);
  scene.add(new T.HemisphereLight(...M.hemi));

  // Road
  const rt = TX.road(M.wet); rt.map.anisotropy = rt.rough.anisotropy = rt.bump.anisotropy = maxAniso;
  const road = new T.Mesh(ribbon([-7, -3.5, 0, 3.5, 7].map(l => [l, 0]), { color: (x, z) => { const a = .82 + fbm(x * .3, z * .3) * .36; return [a, a, a]; } }), glossy(new T.MeshStandardMaterial({ map: rt.map, roughnessMap: rt.rough, bumpMap: rt.bump, bumpScale: .17, vertexColors: true, metalness: 0, envMapIntensity: .9 }), M.wet ? .92 : .66, M.wet ? .06 : .2));
  road.receiveShadow = true; scene.add(road);

  // Verge and hills share one material
  const gt = M.ground === 'grass' ? TX.grass(M.lush) : TX[M.ground](); gt.anisotropy = maxAniso; const gm = new T.MeshStandardMaterial({ map: gt, vertexColors: true, roughness: M.snow ? .75 : M.city ? .55 : 1, envMapIntensity: .55 }); // big soft patches of light and dry ground hide the repeat of the texture
  gm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    float gh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7); }
    float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }`).replace('#include <map_fragment>', `#include <map_fragment>
    float ga=gn(vMapUv*.11),gb=gn(mat2(.8,.6,-.6,.8)*vMapUv*.43+9.),gc=gn(mat2(.6,.8,-.8,.6)*vMapUv*1.9+3.); diffuseColor.rgb*=1.+(${M.snow ? '.16' : M.city ? '.35' : '.62'})*(ga*.5+gb*.3+gc*.2-.5)*2.; diffuseColor.rgb*=mix(vec3(1.),vec3(1.12,1.02,.82),${M.ground === 'grass' ? 'smoothstep(.45,.8,gb*.6+ga*.4)' : '0.'});`); };
  const dirt = (x, z, k, j) => { const c = tint(x, z); return j === 0 ? (M.snow ? [.62, .64, .7] : [.5, .46, .42]) : c; };
  const right = [[7, -.01], [8.3, -.03], [11, -.06], [15, -.18], [21, -.55], [29, -2.6]], left = right.map(([a, b]) => [-a, b]).reverse();
  for (const [p, f] of [[right, dirt], [left, (x, z, k, j) => dirt(x, z, k, 5 - j)]]) { const m = new T.Mesh(ribbon(p, { uScale: 5, color: f }), gm); m.receiveShadow = true; scene.add(m); }
  const land = (x, z, y, L) => { const c = tint(x, z); const e = 5, gx = groundAt(x + e, z, L) - y, gz = groundAt(x, z + e, L) - y, steep = ss(.45, 1.1, Math.hypot(gx, gz) / e);
    if (M.mesa) { const b = .5 + .5 * Math.sin(y * .55 + fbm(x * .2, z * .2) * 5); return c.map((v, i) => v * (1 - steep) + steep * [.86 + b * .2, .50 + b * .2, .36 + b * .16][i]); }
    if (M.snow) return c.map((v, i) => v * (1 - steep * .75) + steep * .75 * [.30, .31, .36][i]);
    if (M.sea && L.d > 24) { const k = ss(2.4, .3, y); return c.map((v, i) => v * (1 - k) + k * [2.5, 1.75, 2.6][i]); }
    return c.map((v, i) => v * (1 - steep * .5) + steep * .5 * [.7, .55, .5][i]); };
  { const ax = []; for (let v = -720; v <= 720; v += 8) ax.push(v); let s = 9, v = 720; const o = []; while (v < 2700) { s *= 1.09; v += s; o.push(v); } const all = [...o.map(a => -a).reverse(), ...ax, ...o], n = all.length, P = [], U = [], C = [], I = [];
    all.forEach(z => all.forEach(x => { const L = TR.locate(x, z), y = groundAt(x, z, L); P.push(x, y, z); U.push(x / 5, z / 5); C.push(...land(x, z, y, L)); }));
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, gm); m.receiveShadow = true; scene.add(m); }

  // Kerbs in the corners, white and blue like the car
  { const km = new T.MeshStandardMaterial({ vertexColors: true, roughness: .55 }); let a = -1;
    const flush = (i0, i1, sd) => { const p = sd > 0 ? [[6.95, .01], [7.25, .05], [8.2, .07], [8.3, -.02]] : [[-8.3, -.02], [-8.2, .07], [-7.25, .05], [-6.95, .01]]; const g = ribbon(p, { from: i0, to: i1, color: (x, z, k) => k % 2 ? [.86, .87, .9] : [.02, .2, .62] }); const m = new T.Mesh(g.toNonIndexed(), km);
      const c = m.geometry.attributes.color; for (let i = 0; i < c.count; i += 6 * 3) { const k = (i / 18) | 0, q = k % 2 ? M.kerb[0] : M.kerb[1]; for (let j = 0; j < 18; j++) c.setXYZ(i + j, ...q); } m.geometry.computeVertexNormals(); m.receiveShadow = true; scene.add(m); };
    for (let i = 0; i <= N; i++) { const on = i < N && Math.abs(TR.K[i]) > .005; if (on && a < 0) a = i; if (!on && a >= 0) { if (i - a > 6) { flush(a, i, 1); flush(a, i, -1); } a = -1; } } }

  // Broken-down gravel at the outer shoulder, kept outside the driving lane.
  if(!M.snow){
    const grit=new T.MeshStandardMaterial({...surface('dirt',maxAniso),
      roughness:1,color:M.city?0x857976:M.dry?0xffe8cb:0xb5ab91,side:T.DoubleSide});
    for(const side of [-1,1]){
      const edge=new T.Mesh(ribbon([[side*10.58,-.040],[side*11.67,-.052]],{uScale:2.3}),grit);
      edge.receiveShadow=true;scene.add(edge);
    }
  }
  // Steel barrier with posts
  const steel = new T.MeshStandardMaterial({ color: 0xaab0ba, metalness: .85, roughness: .42, side: T.DoubleSide });
  for (const s of [1, -1]) { const b = 11.6 * s, d = -.07 * s; const p = [[b, .82], [b + d, .76], [b + d, .68], [b, .62], [b, .58], [b + d, .52], [b + d, .44], [b, .38]]; const m = new T.Mesh(ribbon(p), steel); m.castShadow = m.receiveShadow = true; scene.add(m); }
  const put = (mesh, list) => { const o = new T.Object3D(); list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.r || 0, 0); o.scale.set(q.sx || q.s || 1, q.sy || q.s || 1, q.sz || q.s || 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (q.c) mesh.setColorAt(i, q.c); }); mesh.computeBoundingSphere(); scene.add(mesh); return mesh; };
  const track = (s, lat, dy = 0) => { const p = TR.at(s, lat); p.y += dy; p.r = TR.yawAt(s); return p; };
  { const l = []; for (let i = 0; i < N; i += 1) for (const s of [1, -1]) l.push(track(i * STEP, 11.72 * s, .35)); put(new T.InstancedMesh(new T.BoxGeometry(.1, .95, .14), steel, l.length), l); }

  // Lamps: pole, arm, bright head, halo and a pool of light on the road
  const lampOn = new T.MeshBasicMaterial({ color: new T.Color(9, 7.2, 5) }), glowT = TX.glow(); let glowPts = [];
  if (M.lamps) { const P = [], H = [], pool = [], gm2 = new T.MeshStandardMaterial({ color: 0x3a3e46, metalness: .7, roughness: .5 }), arm = [];
    for (let k = 0, s = 20; s < LEN - 10; s += M.city ? 34 : 52, k++) { const sd = k % 2 ? 1 : -1; P.push(track(s, 13 * sd, 4.4)); arm.push(track(s, 11.4 * sd, 8.75)); const h = track(s, 9.8 * sd, 8.66); H.push(h); glowPts.push(h.x, h.y - .1, h.z); pool.push(track(s, 6 * sd, .035)); }
    put(new T.InstancedMesh(new T.CylinderGeometry(.07, .12, 8.9, 8), gm2, P.length), P).castShadow = true; put(new T.InstancedMesh(new T.BoxGeometry(3.4, .08, .1), gm2, arm.length), arm); put(new T.InstancedMesh(new T.BoxGeometry(.75, .07, .3), lampOn, H.length), H);
    const g = new T.PlaneGeometry(15, 24).rotateX(-Math.PI / 2); put(new T.InstancedMesh(g, new T.MeshBasicMaterial({ ...addLight({ map: glowT, color: new T.Color(.16, .115, .07).multiplyScalar(M.lamps) }), fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), pool.length), pool); }

  // Trees: real geometry near the road, flat cards behind
  const R = TX.rng(77), names = ['pine', 'ash', 'aspen'], pick = (x, z) => { if (M.trees === 'pine') return 0; if (M.trees === 'palm') return 1; const f = fbm(x * .2 + 11, z * .2); const r = R(); return f > .52 ? (r < .85 ? 0 : 1) : r < .5 ? 1 : r < .72 ? 2 : 0; };
  const wood = M.trees === 'pine' || M.trees === 'mixed';
  const tint2 = k => M.snow ? new T.Color(1, 1, 1).multiplyScalar(.75 + R() * .35) : new T.Color().setHSL([.24, .24, .1][k] + R() * .03, .25, [.62, .7, .72][k] + R() * .2);
  let iced; const frost = m => iced ??= (() => { const f = m.clone(); f.emissiveIntensity = .4; f.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb*.55,vec3(.80,.86,.94),smoothstep(.02,.16,dot(diffuseColor.rgb,vec3(.33)))*.72);\n#include <color_fragment>'); }; f.customProgramCacheKey = () => 'frost'; return f; })();
  const straight = s => { s = ((s % LEN) + LEN) % LEN; return s < 330 || s > LEN - 220; };
  if (wood) { const CH = 18, near = Array.from({ length: CH }, () => [[], [], []]); let n = 0;
    for (let t = 0; t < 1500 && n < 300; t++) { const s = R() * LEN, sd = R() < .5 ? 1 : -1, lat = sd * (17 + R() * 19); if (straight(s) && Math.abs(lat) < 60) continue; const p = TR.at(s, lat), L = TR.locate(p.x, p.z); if (L.d < 16) continue; const k = pick(p.x, p.z); p.y = groundAt(p.x, p.z, L) - .25; if (L.d < 27) p.y = Math.max(p.y, TR.Y[L.i] - .9); p.s = .85 + R() * .75; p.r = R() * 6.28; p.c = tint2(k); near[Math.floor(s / LEN * CH)][k].push(p); n++; }
    near.forEach(c => c.forEach((l, k) => { if (!l.length) return; for (const part of ['bark', 'leaf']) { const src = trees[names[k] + '-' + part]; const m = new T.InstancedMesh(src.geometry, part === 'leaf' && M.snow ? frost(src.material) : src.material, l.length); m.castShadow = true; m.receiveShadow = part === 'bark'; const o = new T.Object3D(); l.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.y = q.r; o.scale.setScalar(q.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (part === 'leaf') m.setColorAt(i, q.c); }); m.computeBoundingSphere(); scene.add(m); } })); }
  if (M.wood < 1) { const n = 8200, q = new T.InstancedBufferGeometry(); q.index = new T.PlaneGeometry(1, 1).index; const b = new T.PlaneGeometry(1, 1).translate(0, .5, 0); q.setAttribute('position', b.attributes.position); q.setAttribute('uv', b.attributes.uv);
    const a = new Float32Array(n * 4), c = new Float32Array(n * 4); let i = 0;
    for (let t = 0; i < n && t < 60000; t++) { const far = t % 3 === 0, x = (R() - .5) * (far ? 3400 : 1700), z = (R() - .5) * (far ? 3400 : 1500), L = TR.locate(x, z); if (L.d < 34) continue; if (straight(L.s) && L.d < 75) continue; if (M.sea && groundAt(x, z, L) < 1.2) continue; if (fbm(x * .16, z * .16) < M.wood + R() * .12) continue; const k = pick(x, z), h = 10 * (.8 + R() * .8), wr = [.72, .9, .63][k]; a.set([x, groundAt(x, z, L) - .3, z, h], i * 4); const l = .62 + R() * .5; c.set([k, wr, l, R() < .5 ? -1 : 1], i * 4); i++; }
    q.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); q.setAttribute('b', new T.InstancedBufferAttribute(c, 4)); q.instanceCount = i;
    const m = new T.ShaderMaterial({ fog: true, uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), map: { value: cards }, lift: { value: M.snow ? 1 : 0 }, amb: { value: new T.Color(M.hemi[0]).multiplyScalar(M.trees === 'mixed' ? .55 : .85) }, sunC: { value: new T.Color(M.sun[0]).multiplyScalar(M.trees === 'mixed' ? 1.45 : 1.1) }, ...HZ }, side: T.DoubleSide,
      vertexShader: `attribute vec4 a,b; varying vec2 vU; varying float vL,vH,vS;
${T.ShaderChunk.fog_pars_vertex}
        void main(){ vec3 f=cameraPosition-a.xyz; f.y=0.; f=normalize(f); vec3 r=vec3(f.z,0.,-f.x); vec3 p=a.xyz+r*position.x*a.w*b.y*b.w+vec3(0,position.y*a.w,0); vU=vec2((b.x+uv.x)/3.,uv.y); vL=b.z; vH=uv.y; vS=dot(r,vec3(${SUN.x},0.,${SUN.z}))*position.x*b.w; vec4 mvPosition=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mvPosition;
${T.ShaderChunk.fog_vertex}
}`,
      fragmentShader: `uniform sampler2D map; uniform float lift; uniform vec3 amb,sunC; varying vec2 vU; varying float vL,vH,vS;
${T.ShaderChunk.fog_pars_fragment}
        void main(){ vec4 t=texture2D(map,vU); if(t.a<.45) discard; t.rgb=mix(t.rgb,vec3(.82,.88,.96),lift*smoothstep(.10,.30,dot(t.rgb,vec3(.4)))*(.45+.4*vH)); vec3 c=t.rgb*vL*mix(amb*.32,amb*.85,vH)+t.rgb*vL*sunC*smoothstep(-.05,.55,vS)*vH; gl_FragColor=vec4(c,1.);
${T.ShaderChunk.fog_fragment}
}` });
    const mesh = new T.Mesh(q, m); mesh.frustumCulled = false; scene.add(mesh); }

  // Grass tufts, only drawn close to the car
  const tufts = [];
  if (M.tufts) { const g = new T.PlaneGeometry(1.1, .5).translate(0, .22, 0), g2 = g.clone().rotateY(1.7), G = new T.BufferGeometry(); for (const k of ['position', 'uv']) G.setAttribute(k, new T.Float32BufferAttribute([...g.attributes[k].array, ...g2.attributes[k].array], k === 'uv' ? 2 : 3)); G.setAttribute('normal', new T.Float32BufferAttribute(Array(8).fill([0, 1, 0]).flat(), 3)); G.setIndex([...g.index.array, ...[...g2.index.array].map(i => i + 4)]);
    const m = new T.MeshLambertMaterial({ map: TX.tuft(M.dry, M.lush), alphaTest: .35, emissive: 0x4a3c22, emissiveIntensity: .35, side: T.DoubleSide }), C = 80, per = Math.round(560 * M.tufts), o = new T.Object3D(), col = new T.Color();
    for (let c = 0; c < C; c++) { const M = new T.InstancedMesh(G, m, per); for (let i = 0; i < per; i++) { const s = (c + R()) / C * LEN, sd = R() < .5 ? 1 : -1, lat = 8.5 + (R() ** 1.4) * 12.5, p = TR.at(s, lat * sd); o.position.set(p.x, p.y - (lat < 11 ? .05 : lat < 15 ? .05 + (lat - 11) * .032 : .18 + (lat - 15) * .062), p.z); o.rotation.y = R() * 6.28; o.scale.set(.6 + R() * .8, .45 + R() * .9 * (lat > 11.7 ? 1.3 : .55), 1); o.updateMatrix(); M.setMatrixAt(i, o.matrix); M.setColorAt(i, col.setScalar(.6 + R() * .7)); } M.receiveShadow = true; M.computeBoundingSphere(); scene.add(M); tufts.push(M); } }

  // Start line, gantry, grandstand, pit building, trackside boards
  { const dark = new T.MeshStandardMaterial({ color: 0x22262d, metalness: .6, roughness: .45 }), grp = new T.Group(), p0 = TR.at(0, 0); grp.position.set(p0.x, p0.y, p0.z); grp.rotation.y = TR.yawAt(0); scene.add(grp); const F = M.flip ? -1 : 1, NAME = M.name.toUpperCase();
    const box = (w, h, d, x, y, z, m = dark) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; grp.add(b); return b; };
    const ck = TX.canvas(256, 32), g = ck.getContext('2d'); for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#e8e8ea' : '#15161a'; g.fillRect(i * 8, j * 8, 8, 8); }
    const line = new T.Mesh(new T.PlaneGeometry(14, 1.8).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: TX.tex(ck, true, false), roughness: .6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); line.position.y = .02; line.receiveShadow = true; grp.add(line);
    box(.6, 8.4, .6, 12.6, 4, 0); box(.6, 8.4, .6, -12.6, 4, 0); box(26, 1.7, .5, 0, 7.4, 0); const led = new T.Mesh(new T.PlaneGeometry(13, 1.4), new T.MeshBasicMaterial({map:TX.board(NAME,'#05080f','#9eeaff'),color:new T.Color(3,3.6,4)})); led.position.set(0, 7.4, -.27); led.rotation.y = Math.PI; grp.add(led);
    const strip = new T.MeshBasicMaterial({ color: new T.Color(.2, 1.7, 5) }); box(26, .09, .1, 0, 6.5, -.3, strip); box(26, .09, .1, 0, 8.3, -.3, strip);
    const seat = new T.MeshStandardMaterial({ color: 0x474d58, roughness: .85 }); // stand on the right
    for (let r = 0; r < 9; r++) box(1.3, .6 + r * .62, 96, -F * (18 + r * 1.3), (.6 + r * .62) / 2 - .6, -36, seat);
    box(15, .22, 100, -24 * F, 11.2, -36); for (let k = 0; k < 7; k++) box(.3, 12, .3, -30.4 * F, 5, -84 + k * 16);
    const crowd = [], cc = [0x2b67b8, 0xe6e6ea, 0x1c1f26, 0x8b2f35, 0xc79a5b, 0x54616f, 0x0f7fd0]; for (let r = 0; r < 9; r++) for (let k = 0; k < 120; k++) if (R() < .76) { const v = new T.Vector3(-F * (18 + r * 1.3), r * .62 + .4, -83 + k * .79 + R() * .2).applyMatrix4(grp.matrix.compose(grp.position, grp.quaternion, grp.scale)); crowd.push({ x: v.x, y: v.y, z: v.z, r: R(), s: .9 + R() * .2, c: new T.Color(cc[R() * 7 | 0]) }); }
    const pg = new T.CapsuleGeometry(.2, .5, 2, 6); put(new T.InstancedMesh(pg, new T.MeshStandardMaterial({ roughness: .9 }), crowd.length), crowd); put(new T.InstancedMesh(new T.SphereGeometry(.13, 8, 6), new T.MeshStandardMaterial({ color: 0xb98a6c, roughness: .8 }), crowd.length), crowd.map(q => ({ ...q, y: q.y + .58, c: null })));
    if (M.pit) { box(10, 7.5, 90, 24, 3, -34); const win = new T.MeshBasicMaterial({ color: new T.Color(2.1, 1.5, .85) }), wb = new T.MeshBasicMaterial({ color: new T.Color(.5, .8, 1.5) }); for (let k = 0; k < 14; k++) { box(.1, 2.7, 4.4, 18.95, 1.3, -75 + k * 6.2, k % 3 ? win : wb); box(.1, 1.2, 5.2, 18.95, 5.2, -75 + k * 6.2, win); } box(12, .3, 92, 23.4, 6.9, -34); }
    const ads = [[NAME, '#092754', '#83f6ff'], ['VOLTAIC TYRES', '#151328', '#ff9e60'], ['NORTHLIGHT FUEL', '#10131a', '#5cc1ff'], ['HALO BRAKES', '#101a3a', '#ff6c93']].map(a=>{
      const board=TX.board(...a);
      return new T.MeshStandardMaterial({map:board,roughness:.35,emissive:0xffffff,
        emissiveMap:board,emissiveIntensity:M.city?3.4:2.1});
    });
    let k = 0; const ad = (s, lat) => { const m = new T.Mesh(new T.PlaneGeometry(8, 1), ads[k++ % 4]), p = TR.at(s, lat); m.position.set(p.x, p.y + 1.5, p.z); m.rotation.y = TR.yawAt(s) + (lat > 0 ? Math.PI / 2 : -Math.PI / 2); m.receiveShadow = true; scene.add(m); };
    for (let s = -190; s < 300; s += 8.6) { if (!M.sea) ad(s, 12); ad(s, -12); } for (let i = 0; i < N; i += 45) if (Math.abs(TR.K[i]) > .007) for (let j = -2; j < 3; j++) ad(i * STEP + j * 8.6, -Math.sign(-TR.K[i]) * 12.1); }

  // Wind turbines on the hills
  const rotors = [];
  { const wm = new T.MeshStandardMaterial({ color: 0xdfe2ea, roughness: .5 }), blade = new T.ConeGeometry(1.1, 30, 4).scale(1, 1, .25).translate(0, 16, 0); (M.turbines || []).forEach(([x, z], i) => { const y = Math.max(-1, groundAt(x, z)), g = new T.Group(); g.position.set(x, y, z); const t = new T.Mesh(new T.CylinderGeometry(1, 2, 62, 10), wm); t.position.y = 31; const r = new T.Group(); r.position.set(0, 62, 2.4); for (let k = 0; k < 3; k++) { const b = new T.Mesh(blade, wm); b.rotation.z = k * 2.094 + i; r.add(b); } g.rotation.y = Math.atan2(-x, -z); g.add(t, r); scene.add(g); rotors.push(r); }); }

  const extra = props(M, { scene, put, R, straight, maxAniso, tint });

  const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(glowPts, 3)); const halos = new T.Points(gg, new T.PointsMaterial({ ...addLight({ map: glowT, size: 5, color: new T.Color(.9, .6, .34) }), fog: false })); halos.frustumCulled = false; scene.add(halos);

  return { id: M.id, map: M, scene, sun, tufts, glowT, dispose() { const own = new Set(Object.values(trees).flatMap(t => [t.geometry, t.material, t.material.map])); own.add(cards); scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !own.has(o.geometry)) o.geometry.dispose(); for (const m of [o.material].flat()) if (m && !own.has(m)) { for (const k in m) if (m[k]?.isTexture && !own.has(m[k])) m[k].dispose(); m.dispose(); } }); sun.shadow.map?.dispose(); sun.dispose(); scene.environment?.dispose(); }, update(t, dt, focus, cam, showTufts) { sky.material.uniforms.time.value = t; extra.update(t, cam); rotors.forEach((r, i) => r.rotation.z += dt * (.5 + i * .03));
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sd, 130);
      for (const m of tufts) m.visible = showTufts && m.boundingSphere.center.distanceTo(cam) < 150; } };
}
