// Towers in rows along the streets, then a skyline behind, with red warning lights on the tallest.
import * as T from 'three';
import * as TR from '../track.js';
import * as TX from '../textures.js';
import { REFLECTED } from './batch.js';
import { groundAt } from './ground.js';
import { join } from './shapes.js';

const FACADES = 4;

function plan({ M, R, straight }) {
  const towers = [];

  const build = (x, z, width, depth, height, yaw) => {
    const near = TR.locate(x, z), radius = Math.hypot(width, depth) / 2;
    if (near.d < radius + 22) return;
    if (M.sea && z + radius > M.sea - 25) return;
    if (towers.some(other => Math.hypot(other.x - x, other.z - z) < (other.radius + radius) * .82)) return;
    if (straight(near.s) && near.d < 60 && near.s > TR.LEN - 110) return;

    towers.push({ x, y: groundAt(x, z, near) - 2, z, width, depth, height, yaw, radius, facade: R() * FACADES | 0 });
  };

  for (let s = 0; s < TR.LEN; s += 9) {
    for (const side of [1, -1]) {
      const width = 14 + R() * 14, depth = 13 + R() * 9, spot = TR.at(s, side * (Math.hypot(width, depth) / 2 + 22.5 + R() * 5));
      build(spot.x, spot.z, depth, width, 12 + R() ** 2 * 62, TR.yawAt(s));
    }
  }

  for (let t = 0; t < 1500; t++) {
    const angle = R() * 6.283, out = 40 + Math.sqrt(R()) * 850;
    build(Math.cos(angle) * out, Math.sin(angle) * out * .8, 16 + R() * 18, 16 + R() * 18, 22 + R() ** 2 * 120, (R() * 4 | 0) * 1.571);
  }

  return towers;
}

// Whole windows only: a facade texture is 8 wide and 16 high. The roof shows a plain spot of wall.
function towerShape({ x, y, z, width, depth, height, yaw }) {
  const shape = new T.BoxGeometry(width, height, depth), { uv } = shape.attributes, sides = [depth, depth, width, width, width, width];

  for (let i = 0; i < 24; i++) {
    const face = i >> 2;
    if (face === 2 || face === 3) uv.setXY(i, .004, .004);
    else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(sides[face] / 2.5)) / 8, uv.getY(i) * Math.round(height / 3) / 16);
  }

  return shape.rotateY(yaw).translate(x, y + height / 2, z);
}

export function addTowers(site) {
  const { M, scene } = site, towers = plan(site), glow = M.sky.stars ? 1.5 : .2;

  for (let facade = 0; facade < FACADES; facade++) {
    const mine = towers.filter(tower => tower.facade === facade);
    if (!mine.length) continue;

    const look = TX.facade(facade + 2);
    const mesh = new T.Mesh(join(mine.map(towerShape)), new T.MeshStandardMaterial({ map: look.map, roughnessMap: look.rough, emissive: 0xffffff, emissiveMap: look.glow, emissiveIntensity: glow * 1.7, roughness: 1, metalness: .15, envMapIntensity: 1.3 }));
    mesh.name = 'towers ' + facade;
    mesh.layers.enable(REFLECTED);
    scene.add(mesh);
  }

  const tops = towers.filter(tower => tower.height > 48).flatMap(({ x, y, z, height }) => [x, y + height + 1.5, z]);
  const beacon = new T.PointsMaterial({ map: TX.glow(), size: 9, color: new T.Color(1.6, .1, .06), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const beacons = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(tops, 3)), beacon);
  beacons.name = 'beacons';
  scene.add(beacons);
  return t => { beacon.size = 5 + 5 * Math.max(0, Math.sin(t * 2.2)); };
}
