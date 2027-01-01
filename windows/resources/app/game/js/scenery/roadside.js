// The track itself and what lines it: road, verge, kerbs, gravel, steel barrier and lamps.
import * as T from 'three';
import * as TR from '../track.js';
import * as TX from '../textures.js';
import { surface } from '../streetscape.js';
import { glossy, addLight } from '../post.js';
import { REFLECTED } from './batch.js';
import { fbm, patches } from './ground.js';
import { terrainTiles } from './terrain.js';
import { lit, painted } from './paint.js';
import { byStretch, cutRibbon, placed, ribbon, stamp } from './shapes.js';

const LONG = 28, SHORT = 14; // track samples per piece, about 3 m each

export function addRoad({ M, maxAniso, batch }) {
  const textures = TX.road(M.wet);
  for (const texture of Object.values(textures)) texture.anisotropy = maxAniso;

  const material = new T.MeshStandardMaterial({ map: textures.map, roughnessMap: textures.rough, bumpMap: textures.bump, bumpScale: .17, vertexColors: true, metalness: 0, envMapIntensity: .9 });
  const wear = (x, z) => Array(3).fill(.82 + fbm(x * .3, z * .3) * .36);
  const road = batch('road', glossy(material, M.wet ? .92 : .66, M.wet ? .06 : .2), { reflected: true });
  for (const piece of cutRibbon(ribbon([-7, -3.5, 0, 3.5, 7].map(lateral => [lateral, 0]), { color: wear }), LONG)) road.put(piece);
}

// Big soft patches of light and dry ground hide the repeat of the texture.
function groundMaterial(M, maxAniso) {
  const map = M.ground === 'grass' ? TX.grass(!!M.lush) : TX[M.ground]();
  map.anisotropy = maxAniso;

  const material = new T.MeshStandardMaterial({ map, vertexColors: true, roughness: M.snow ? .75 : M.city ? .55 : 1, envMapIntensity: .55 });
  const strength = M.snow ? '.16' : M.city ? '.35' : '.62', dry = M.ground === 'grass' ? 'smoothstep(.45,.8,gb*.6+ga*.4)' : '0.';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    float gh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7); }
    float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }`).replace('#include <map_fragment>', `#include <map_fragment>
    float ga=gn(vMapUv*.11),gb=gn(mat2(.8,.6,-.6,.8)*vMapUv*.43+9.),gc=gn(mat2(.6,.8,-.8,.6)*vMapUv*1.9+3.); diffuseColor.rgb*=1.+(${strength})*(ga*.5+gb*.3+gc*.2-.5)*2.; diffuseColor.rgb*=mix(vec3(1.),vec3(1.12,1.02,.82),${dry});`);
  };
  material.customProgramCacheKey = () => 'ground' + strength + dry;
  return material;
}

const VERGE = [[7, -.01], [8.3, -.03], [11, -.06], [15, -.18], [21, -.55], [29, -2.6]];

export function addGround({ M, maxAniso, batch }) {
  const ground = batch('ground', groundMaterial(M, maxAniso), { reflected: true });
  const worn = M.snow ? [.62, .64, .7] : [.5, .46, .42];
  const right = VERGE, left = VERGE.map(([lateral, rise]) => [-lateral, rise]).reverse();

  for (const [profile, roadEdge] of [[right, 0], [left, VERGE.length - 1]]) {
    const verge = ribbon(profile, { uScale: 5, color: (x, z, j) => j === roadEdge ? worn : patches(x, z) });
    for (const piece of cutRibbon(verge, LONG)) ground.put(piece);
  }

  for (const tile of terrainTiles()) ground.put(tile);
}

// Flat quads, one colour per row: [from, to) in track samples.
function kerbPiece(from, to, profile, colors) {
  const position = [], color = [], index = [];

  for (let row = from; row < to; row++) {
    for (let j = 0; j < profile.length - 1; j++) {
      const first = position.length / 3;
      for (const [k, [lateral, rise]] of [[row, profile[j]], [row, profile[j + 1]], [row + 1, profile[j]], [row + 1, profile[j + 1]]]) {
        const i = TR.idx(k);
        position.push(TR.X[i] - TR.TZ[i] * lateral, TR.Y[i] + rise, TR.Z[i] + TR.TX[i] * lateral);
        color.push(...colors[row % 2]);
      }

      index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  painted(geometry, 0xffffff, .55);
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  return geometry;
}

const KERB = [[6.95, .01], [7.25, .05], [8.2, .07], [8.3, -.02]];

export function addKerbs({ M, paint }) {
  const sides = [KERB, KERB.map(([lateral, rise]) => [-lateral, rise]).reverse()];
  let start = -1;

  for (let i = 0; i <= TR.N; i++) {
    const inCorner = i < TR.N && Math.abs(TR.K[i]) > .005;
    if (inCorner && start < 0) start = i;
    if (inCorner || start < 0) continue;

    if (i - start > 6) {
      for (let from = start; from < i; from += LONG) for (const side of sides) paint.put(kerbPiece(from, Math.min(i, from + LONG), side, M.kerb));
    }
    start = -1;
  }
}

// Broken-down gravel at the outer shoulder, kept outside the driving lane.
export function addGravel({ M, maxAniso, batch }) {
  if (M.snow) return;

  const material = new T.MeshStandardMaterial({ ...surface('dirt', maxAniso), roughness: 1, color: M.city ? 0x857976 : M.dry ? 0xffe8cb : 0xb5ab91, side: T.DoubleSide });
  const gravel = batch('gravel', material);
  for (const side of [-1, 1]) for (const piece of cutRibbon(ribbon([[side * 10.58, -.040], [side * 11.67, -.052]], { uScale: 2.3 }), LONG)) gravel.put(piece);
}

// Height and bulge of the steel rail, from top to bottom.
const RAIL = [[.82, 0], [.76, .07], [.68, .07], [.62, 0], [.58, 0], [.52, .07], [.44, .07], [.38, 0]], FAR_RAIL = [[.82, 0], [.72, .07], [.48, .07], [.38, 0]];
const RAIL_DETAIL = 130; // metres

export function addBarrier({ batch }) {
  const material = new T.MeshStandardMaterial({ color: 0xaab0ba, metalness: .85, roughness: .42, side: T.DoubleSide });
  const barrier = batch('barrier', material, { casts: true }), post = new T.BoxGeometry(.1, .95, .14);
  post.deleteAttribute('uv');

  const strip = (side, profile) => {
    const whole = ribbon(profile.map(([rise, bulge]) => [(11.6 - bulge) * side, rise]));
    whole.deleteAttribute('uv');
    return cutRibbon(whole, SHORT);
  };

  for (const side of [1, -1]) {
    const far = strip(side, FAR_RAIL);
    strip(side, RAIL).forEach((near, n) => barrier.put([{ shape: near, until: RAIL_DETAIL }, { shape: far[n], until: Infinity }]));
  }

  const posts = batch('barrier posts', material);
  for (let from = 0; from < TR.N; from += SHORT) {
    const spots = [];
    for (let i = from; i < Math.min(TR.N, from + SHORT); i++) for (const side of [1, -1]) spots.push(postAt(i * TR.STEP, side));
    posts.put([{ shape: stamp(post, spots), until: RAIL_DETAIL * 2 }]);
  }
}

function postAt(s, side) {
  const spot = TR.at(s, 11.72 * side);
  spot.y += .35;
  return placed(spot, TR.yawAt(s));
}

// Lamps: pole, arm, bright head, halo and a pool of light on the road.
export function addLamps({ M, scene, along, paint, light, castSolid }) {
  if (!M.lamps) return;

  const metal = geometry => painted(geometry, 0x3a3e46, .5, .7), lamps = [];
  const pole = metal(new T.CylinderGeometry(.07, .12, 8.9, 7, 1, true)), arm = metal(new T.BoxGeometry(3.4, .08, .1)), head = lit(new T.BoxGeometry(.75, .07, .3), [9, 7.2, 5]);
  for (let k = 0, s = 20; s < TR.LEN - 10; s += M.city ? 34 : 52, k++) lamps.push({ s, side: k % 2 ? 1 : -1 });

  for (const group of byStretch(lamps, 130)) {
    const poles = stamp(pole, group.map(({ s, side }) => along(s, 13 * side, 4.4)));
    paint.put(poles);
    castSolid(poles);
    paint.put(stamp(arm, group.map(({ s, side }) => along(s, 11.4 * side, 8.75))));
    light.put(stamp(head, group.map(({ s, side }) => along(s, 9.8 * side, 8.66))));
  }

  const glow = TX.glow(), pool = new T.PlaneGeometry(15, 24).rotateX(-Math.PI / 2);
  const pools = new T.InstancedMesh(pool, new T.MeshBasicMaterial({ ...addLight({ map: glow, color: new T.Color(.16, .115, .07).multiplyScalar(M.lamps) }), fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), lamps.length);
  const tilt = new T.Matrix4(); // lies on the road, also uphill
  lamps.forEach(({ s, side }, i) => pools.setMatrixAt(i, along(s, 6 * side, .035).multiply(tilt.makeRotationX(-Math.atan(TR.slopeAt(s))))));
  pools.name = 'lamp pools';

  const spots = lamps.flatMap(({ s, side }) => {
    const { x, y, z } = TR.at(s, 9.8 * side);
    return [x, y + 8.56, z];
  });
  const halos = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(spots, 3)), new T.PointsMaterial({ ...addLight({ map: glow, size: 5, color: new T.Color(.9, .6, .34) }), fog: false }));
  halos.name = 'lamp halos';
  for (const object of [pools, halos]) object.layers.enable(REFLECTED);
  scene.add(pools, halos);
}
