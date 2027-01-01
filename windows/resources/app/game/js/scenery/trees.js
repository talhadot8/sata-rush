// Trees: real geometry near the road, flat cards behind. The shadow of a tree is one card turned to the sun.
import * as T from 'three';
import * as TR from '../track.js';
import { SUN, HZ } from '../sky.js';
import { fbm, groundAt } from './ground.js';
import { foliage, rankOf, thinned } from './foliage.js';
import { placed } from './shapes.js';

const KINDS = ['pine', 'ash', 'aspen'], WIDTH = [.72, .9, .63]; // width of a card over its height
const FULL_LEAVES = 50, FULL_BRANCHES = 50, TRUNK_ONLY = 120; // metres

// The model file packs its attributes together; the batches need them as separate float arrays.
function unpacked(geometry) {
  const out = new T.BufferGeometry();

  for (const name of ['position', 'normal', 'uv']) {
    const source = geometry.attributes[name], { count, itemSize } = source, values = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) values[i * itemSize + k] = source.getComponent(i, k);
    out.setAttribute(name, new T.BufferAttribute(values, itemSize));
  }

  out.setIndex([...geometry.index.array]);
  return out;
}

// The model stores every leaf as four vertices in a row.
function leafLevels(source) {
  const geometry = unpacked(source), { position } = geometry.attributes, count = position.count, leaf = new Float32Array(count * 4);

  for (let n = 0; n < count / 4; n++) {
    const middle = [0, 1, 2].map(k => [0, 1, 2, 3].reduce((sum, v) => sum + position.getComponent(n * 4 + v, k), 0) / 4);
    for (let v = 0; v < 4; v++) leaf.set([...middle, rankOf(n)], (n * 4 + v) * 4);
  }

  geometry.setAttribute('leaf', new T.BufferAttribute(leaf, 4));
  return thinned(geometry, 4, FULL_LEAVES);
}

// Triangles grouped by the branch they belong to, largest branch first. The first one is the trunk.
function branches(geometry) {
  const { position } = geometry.attributes, { array: index } = geometry.index, parent = [...Array(position.count).keys()], seen = new Map();
  const root = v => {
    while (parent[v] !== v) v = parent[v] = parent[parent[v]];
    return v;
  };

  for (let v = 0; v < position.count; v++) {
    const key = [0, 1, 2].map(k => position.getComponent(v, k).toFixed(4)).join();
    if (seen.has(key)) parent[root(v)] = root(seen.get(key)); else seen.set(key, v);
  }

  for (let i = 0; i < index.length; i += 3) {
    parent[root(index[i])] = root(index[i + 1]);
    parent[root(index[i + 1])] = root(index[i + 2]);
  }

  const groups = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const key = root(index[i]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index[i], index[i + 1], index[i + 2]);
  }

  return [...groups.values()].sort((a, b) => b.length - a.length);
}

function pick(geometry, index) {
  const used = [...new Set(index)], place = new Map(used.map((v, n) => [v, n])), out = new T.BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(geometry.attributes)) {
    const values = new Float32Array(used.length * itemSize);
    used.forEach((v, n) => values.set(array.subarray(v * itemSize, (v + 1) * itemSize), n * itemSize));
    out.setAttribute(name, new T.BufferAttribute(values, itemSize));
  }

  out.setIndex(index.map(v => place.get(v)));
  return out;
}

function barkLevels(source) {
  const geometry = unpacked(source), parts = branches(geometry), sturdy = parts.slice(0, Math.ceil(parts.length * .3));
  return [
    { shape: geometry, until: FULL_BRANCHES },
    { shape: pick(geometry, sturdy.flat()), until: TRUNK_ONLY },
    { shape: pick(geometry, parts[0]), until: Infinity },
  ];
}

const models = new Map(); // the levels of a tree are the same on every track
function modelOf(trees, kind) {
  if (!models.has(kind)) models.set(kind, { leaf: leafLevels(trees[kind + '-leaf'].geometry), bark: barkLevels(trees[kind + '-bark'].geometry) });
  return models.get(kind);
}

// Snow lies on the lighter parts of the needles.
function frosted(material) {
  material.emissiveIntensity = .4;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb*.55,vec3(.80,.86,.94),smoothstep(.02,.16,dot(diffuseColor.rgb,vec3(.33)))*.72);\n#include <color_fragment>');
  };
  material.customProgramCacheKey = () => 'frost';
  return material;
}

// Which tree grows here. Draws a random number only where kinds mix.
function kindAt({ M, R }, x, z) {
  if (M.trees === 'pine') return 0;
  if (M.trees === 'palm') return 1;

  const grove = fbm(x * .2 + 11, z * .2), r = R();
  if (grove > .52) return r < .85 ? 0 : 1;
  if (r < .5) return 1;
  return r < .72 ? 2 : 0;
}

function leafTint({ M, R }, kind) {
  if (M.snow) return new T.Color(1, 1, 1).multiplyScalar(.75 + R() * .35);
  return new T.Color().setHSL([.24, .24, .1][kind] + R() * .03, .25, [.62, .7, .72][kind] + R() * .2);
}

function plantByRoad(site) {
  const { R, straight } = site, trees = [];

  for (let tries = 0; tries < 1500 && trees.length < 300; tries++) {
    const s = R() * TR.LEN, side = R() < .5 ? 1 : -1, lateral = side * (17 + R() * 19);
    if (straight(s)) continue;

    const spot = TR.at(s, lateral), near = TR.locate(spot.x, spot.z);
    if (near.d < 16) continue;

    const kind = kindAt(site, spot.x, spot.z);
    spot.y = groundAt(spot.x, spot.z, near) - .25;
    if (near.d < 27) spot.y = Math.max(spot.y, TR.Y[near.i] - .9);
    trees.push({ ...spot, kind, size: .85 + R() * .75, yaw: R() * 6.28, color: leafTint(site, kind) });
  }

  return trees;
}

export function addNearTrees(site) {
  const { M, kit, batch } = site;
  if (M.trees !== 'pine' && M.trees !== 'mixed') return;

  const planted = plantByRoad(site);
  KINDS.forEach((kind, k) => {
    const mine = planted.filter(tree => tree.kind === k);
    if (!mine.length) return;

    const { leaf, bark } = modelOf(kit.trees, kind), leafMaterial = kit.trees[kind + '-leaf'].material.clone();
    const leaves = batch(kind + ' leaves', foliage(M.snow ? frosted(leafMaterial) : leafMaterial, FULL_LEAVES), { receives: false });
    const wood = batch(kind + ' wood', kit.trees[kind + '-bark'].material.clone());
    for (const tree of mine) {
      const matrix = placed(tree, tree.yaw, tree.size);
      leaves.put(leaf, { ...tree, matrix });
      wood.put(bark, { ...tree, matrix, color: undefined });
    }
  });
  addTreeShadows(site, planted);
}

const cardUv = kind => [kind / 3, (kind + 1) / 3];

function addTreeShadows({ kit, batch }, trees) {
  const shadows = batch('tree shadows', new T.MeshBasicMaterial({ map: kit.cards, alphaTest: .45, side: T.DoubleSide }), { casts: true, receives: false, shadowOnly: true });
  const toSun = Math.atan2(SUN.x, SUN.z), forward = .4;

  const cards = KINDS.map((_, kind) => {
    const card = new T.PlaneGeometry(10 * WIDTH[kind], 10).translate(0, 5, 0), [left, right] = cardUv(kind), { uv } = card.attributes;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) ? right : left);
    return card;
  });
  for (const { x, y, z, kind, size } of trees) shadows.put(cards[kind], { matrix: placed({ x: x + Math.sin(toSun) * forward, y, z: z + Math.cos(toSun) * forward }, toSun, size) });
}

function plantForest(site) {
  const { M, R, straight } = site, trees = [];

  for (let tries = 0; trees.length < 8200 && tries < 60000; tries++) {
    const wide = tries % 3 === 0, x = (R() - .5) * (wide ? 3400 : 1700), z = (R() - .5) * (wide ? 3400 : 1500), near = TR.locate(x, z);
    if (near.d < 34) continue;
    if (straight(near.s) && near.d < 75) continue;
    if (M.sea && groundAt(x, z, near) < 1.2) continue;
    if (fbm(x * .16, z * .16) < M.wood + R() * .12) continue;

    const kind = kindAt(site, x, z), height = 10 * (.8 + R() * .8);
    trees.push({ x, y: groundAt(x, z, near) - .3, z, kind, height, shade: .62 + R() * .5, flip: R() < .5 ? -1 : 1 });
  }

  return trees;
}

function forestMaterial(M, cards) {
  const mixed = M.trees === 'mixed';
  return new T.ShaderMaterial({
    fog: true, side: T.DoubleSide,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), map: { value: cards }, lift: { value: M.snow ? 1 : 0 }, amb: { value: new T.Color(M.hemi[0]).multiplyScalar(mixed ? .55 : .85) }, sunC: { value: new T.Color(M.sun[0]).multiplyScalar(mixed ? 1.45 : 1.1) }, ...HZ },
    vertexShader: /* glsl */`attribute vec4 card; varying vec2 vU; varying float vL,vH,vS; // card: metres to the right and up, shade, side
${T.ShaderChunk.fog_pars_vertex}
        void main(){ vec3 f=cameraPosition-position; f.y=0.; f=normalize(f); vec3 r=vec3(f.z,0.,-f.x); vec3 p=position+r*card.x+vec3(0,card.y,0); vU=uv; vL=card.z; vH=uv.y; vS=dot(r,vec3(${SUN.x},0.,${SUN.z}))*card.w; vec4 mvPosition=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mvPosition;
${T.ShaderChunk.fog_vertex}
}`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform float lift; uniform vec3 amb,sunC; varying vec2 vU; varying float vL,vH,vS;
${T.ShaderChunk.fog_pars_fragment}
        void main(){ vec4 t=texture2D(map,vU); if(t.a<.45) discard; t.rgb=mix(t.rgb,vec3(.82,.88,.96),lift*smoothstep(.10,.30,dot(t.rgb,vec3(.4)))*(.45+.4*vH)); vec3 c=t.rgb*vL*mix(amb*.32,amb*.85,vH)+t.rgb*vL*sunC*smoothstep(-.05,.55,vS)*vH; gl_FragColor=vec4(c,1.);
${T.ShaderChunk.fog_fragment}
}`,
  });
}

// The cards of one patch of forest. The shader turns each to the camera around its foot.
function forestPatch(trees) {
  const position = [], card = [], uv = [], index = [];

  for (const { x, y, z, kind, height, shade, flip } of trees) {
    const first = position.length / 3, half = height * WIDTH[kind] / 2, [left, right] = cardUv(kind);
    for (const [side, up] of [[-1, 1], [1, 1], [-1, 0], [1, 0]]) {
      position.push(x, y, z);
      card.push(side * half * flip, up * height, shade, side * flip / 2);
      uv.push(side < 0 ? left : right, up);
    }

    index.push(first, first + 2, first + 1, first + 2, first + 3, first + 1);
  }

  const geometry = new T.BufferGeometry();
  for (const [name, values, width] of [['position', position, 3], ['card', card, 4], ['uv', uv, 2]]) geometry.setAttribute(name, new T.Float32BufferAttribute(values, width));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 17; // the tallest card
  return geometry;
}

const PATCH = 280; // metres

export function addForest(site) {
  const { M, kit, batch } = site;
  if (M.wood >= 1) return;

  const patches = new Map();
  for (const tree of plantForest(site)) {
    const key = Math.floor(tree.x / PATCH) + ' ' + Math.floor(tree.z / PATCH);
    if (!patches.has(key)) patches.set(key, []);
    patches.get(key).push(tree);
  }

  const forest = batch('forest', forestMaterial(M, kit.cards), { receives: false });
  for (const trees of patches.values()) forest.put(forestPatch(trees));
}
