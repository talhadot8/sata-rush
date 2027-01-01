// The scenery of one circuit. Each part of it lives in scenery/; this file puts them together and keeps them up to date.
// Anything static that shares a material goes into one batch, so the whole world is a few dozen draw calls.
import * as T from 'three';
import * as TR from './track.js';
import * as TX from './textures.js';
import { makeSky, setSky, SUN } from './sky.js';
import { addStreet } from './streetscape.js';
import { Batch, REFLECTED, SHADOW_ONLY } from './scenery/batch.js';
import { addTowers } from './scenery/city.js';
import { thinning } from './scenery/foliage.js';
import { addBoards, addPaddock } from './scenery/paddock.js';
import { paintMaterial } from './scenery/paint.js';
import { addBarrier, addGravel, addGround, addKerbs, addLamps, addRoad } from './scenery/roadside.js';
import { addCacti, addPalms, addRocks } from './scenery/scatter.js';
import { placed } from './scenery/shapes.js';
import { Shadows } from './scenery/shadows.js';
import { addForest, addNearTrees } from './scenery/trees.js';
import { addTufts, updateTufts } from './scenery/tufts.js';
import { addTurbines } from './scenery/turbines.js';
import { addSea, addSnowfall } from './scenery/weather.js';

// Picture levels, best first. reach scales every distance at which something gets simpler, tufts is the share of the
// grass, shadows names the batches that may cast them ('all', or a list).
const NO_BARRIER = ['tree shadows', 'palm shadows', 'solid shadows'];
const DETAIL = [
  { reach: 1, tufts: 1, shadows: 'all' },
  { reach: .85, tufts: .75, shadows: 'all' },
  { reach: .7, tufts: .5, shadows: 'all' },
  { reach: .55, tufts: .4, shadows: NO_BARRIER },
  { reach: .42, tufts: 0, shadows: NO_BARRIER },
  { reach: .3, tufts: 0, shadows: ['tree shadows', 'palm shadows'] },
];

function makeSun(M) {
  const sun = new T.DirectionalLight(...M.sun), { shadow } = sun;
  sun.castShadow = true;
  shadow.mapSize.set(2048, 2048);
  Object.assign(shadow, { bias: -.0004, normalBias: .05, radius: 2.5 });
  Object.assign(shadow.camera, { left: -48, right: 48, top: 40, bottom: -40, near: 1, far: 260 });
  shadow.camera.layers.enable(SHADOW_ONLY);
  return sun;
}

// What every part of the scenery needs: the map, its random numbers, the shared batches and a few measures.
function openSite(M, kit, scene) {
  const batches = [];
  const batch = (name, material, options) => {
    const made = new Batch(name, material, options);
    batches.push(made);
    return made;
  };

  const along = (s, lateral, rise = 0) => {
    const spot = TR.at(s, lateral);
    spot.y += rise;
    return placed(spot, TR.yawAt(s));
  };
  const straight = s => {
    const lap = ((s % TR.LEN) + TR.LEN) % TR.LEN;
    return lap < 330 || lap > TR.LEN - 220;
  };

  const shadows = new Shadows(batch), solid = new T.MeshBasicMaterial();
  return {
    M, kit, scene, batches, batch, along, straight, R: TX.rng(77), maxAniso: kit.maxAniso,
    paint: batch('paint', paintMaterial()),
    light: batch('light', new T.MeshBasicMaterial({ vertexColors: true }), { receives: false, reflected: true }),
    shadows,
    castSolid: (shape, matrix) => shadows.cast('solid shadows', solid, shape, matrix),
  };
}

// Nothing static moves again, so Three.js need not work out its matrix every frame.
function freeze(scene, moving) {
  scene.updateMatrixWorld(true);
  scene.traverse(object => {
    if (object === scene || moving.includes(object)) return;
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  });
}

function disposeScene(scene, { trees, cards }) {
  const shared = new Set(Object.values(trees).flatMap(tree => [tree.geometry, tree.material, tree.material.map]));
  shared.add(cards);

  scene.traverse(object => {
    if (object.isInstancedMesh || object.isBatchedMesh) object.dispose();
    if (object.geometry && !shared.has(object.geometry)) object.geometry.dispose();

    for (const material of [object.material].flat()) {
      if (!material || shared.has(material)) continue;

      for (const value of Object.values(material)) if (value?.isTexture && !shared.has(value)) value.dispose();
      material.dispose();
    }
  });
}

export function buildWorld(M, kit) {
  // 1. Track, light and sky
  TR.setMap(M);
  setSky(M.sky);
  const scene = new T.Scene(), sky = makeSky(M.sky), sun = makeSun(M), ambient = new T.HemisphereLight(...M.hemi), toSun = SUN.clone().setY(M.sky.light).normalize();
  scene.fog = new T.FogExp2(0xffffff, M.fog);
  for (const object of [sky, sun, ambient]) object.layers.enable(REFLECTED);
  scene.add(sky, sun, sun.target, ambient);

  // 2. Scenery. The parts that draw random numbers keep this order, so every circuit looks the same each time.
  const site = openSite(M, kit, scene), { batches } = site, moving = [];
  for (const add of [addRoad, addGround, addKerbs, addGravel, addBarrier, addLamps, addNearTrees, addForest]) add(site);
  const tufts = addTufts(site);
  addPaddock(site);
  addBoards(site);
  const spin = addTurbines(site);
  for (const add of [addRocks, addCacti, addPalms]) add(site);

  if (M.city) {
    moving.push(addTowers(site));
    addStreet(site);
  }

  if (M.sea) moving.push(addSea(site));
  if (M.snow) moving.push(addSnowfall(site));

  // 3. Hand the batches to the scene
  site.shadows.build();
  for (const batch of batches) batch.build(scene);
  freeze(scene, [sun, sun.target]);

  const placedMeshes = batches.map(batch => batch.mesh).filter(mesh => mesh?.chooseDrawn);
  scene.onBeforeRender = (renderer, _, camera) => { for (const mesh of placedMeshes) mesh.chooseDrawn(renderer, camera); };

  let detail = DETAIL[0];
  const setDetail = level => {
    detail = DETAIL[Math.min(DETAIL.length - 1, Math.max(0, level))];
    thinning.value = detail.reach;
    for (const { name, mesh, casts } of batches) if (mesh) mesh.castShadow = casts && (detail.shadows === 'all' || detail.shadows.includes(name));
  };
  setDetail(0);

  return {
    id: M.id, map: M, scene, sun, tufts, glowT: TX.glow(), setDetail,
    dispose() {
      disposeScene(scene, kit);
      sun.shadow.map?.dispose();
      sun.dispose();
      scene.environment?.dispose();
    },
    update(t, dt, focus, cam, showTufts) {
      sky.material.uniforms.time.value = t;
      spin(dt);
      for (const move of moving) move(t, cam);
      for (const batch of batches) batch.update(cam, detail.reach);
      updateTufts(tufts, cam, showTufts ? detail.tufts : 0);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(toSun, 130);
    },
  };
}
