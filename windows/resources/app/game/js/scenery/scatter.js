// Rocks, cacti and palms strewn over the land.
import * as T from 'three';
import * as TR from '../track.js';
import * as TX from '../textures.js';
import { foliage, rankOf, thinned } from './foliage.js';
import { fbm, groundAt } from './ground.js';
import { painted } from './paint.js';
import { join, placed } from './shapes.js';
import { nearRoad } from './shadows.js';

// Spots between two distances from the road, or anywhere past the first one when there is no second.
function spots({ R, straight }, count, [from, to], accepts = () => true) {
  const found = [];

  for (let tries = 0; found.length < count && tries < count * 30; tries++) {
    let x, z;
    if (to) {
      const s = R() * TR.LEN;
      ({ x, z } = TR.at(s, (R() < .5 ? 1 : -1) * (from + R() * (to - from))));
    } else {
      x = (R() - .5) * 2000;
      z = (R() - .5) * 1700;
    }

    const near = TR.locate(x, z);
    if (near.d < from - .5) continue;
    if (straight(near.s) && near.d < 48) continue;

    const y = groundAt(x, z, near);
    if (accepts(x, z, y)) found.push({ x, y, z, yaw: R() * 6.28, away: near.d, road: TR.Y[near.i] });
  }

  return found;
}

// Sinks a thing into the ground, but next to the road never below the verge.
function settle(spot, depth, verge) {
  spot.y -= depth;
  if (spot.away < 27) spot.y = Math.max(spot.y, spot.road - verge);
}

function rock(seed, detail) {
  const R = TX.rng(seed), shift = [R() * 9, R() * 9, R() * 9], geometry = new T.IcosahedronGeometry(1, detail), { position } = geometry.attributes;

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const bump = 1 + .32 * Math.sin(x * 3.1 + shift[0]) * Math.sin(y * 2.7 + shift[1]) * Math.sin(z * 3.3 + shift[2]) + .1 * Math.sin(x * 8 + y * 6 + shift[0]);
    position.setXYZ(i, x * bump, Math.max(-.4, y * bump * .72), z * bump);
  }

  geometry.computeVertexNormals();
  return geometry;
}

export function addRocks(site) {
  const { M, R, paint, castSolid } = site, aboveWater = (x, z, y) => y > .5;
  if (!M.rocks) return;

  for (let k = 0; k < 3; k++) {
    const [fine, rough, block] = [2, 1, 0].map(detail => painted(rock(k + 5, detail), M.mesa ? 0xa4623e : 0x6f7076, .95));

    for (const spot of [...spots(site, M.rocks / 4, [15, 34], aboveWater), ...spots(site, M.rocks / 6, [40], aboveWater)]) {
      const size = spot.away > 50 ? 1.5 + R() ** 2 * 7 : .35 + R() ** 2 * 1.7, scale = [size * (.8 + R() * .6), size, size * (.8 + R() * .6)];
      settle(spot, .1 * size, .75);
      const matrix = placed(spot, spot.yaw, scale);
      paint.put([{ shape: fine, until: 40 + 45 * size }, { shape: rough, until: 110 + 110 * size }, { shape: block, until: Infinity }], { ...spot, matrix });
      if (nearRoad(spot.away)) castSolid(rough, matrix);
    }
  }
}

// Trunk and two bent arms, as [radius, length, x, y, lies down].
const CACTUS = [[.3, 3.6, 0, 1.9], [.19, .7, .6, 1.7, true], [.19, 1.3, .98, 2.4], [.17, .5, -.5, 2.3, true], [.17, .9, -.8, 2.85]];
function cactus(caps, sides) {
  const parts = CACTUS.map(([radius, length, x, y, lying]) => new T.CapsuleGeometry(radius, length, caps, sides).rotateZ(lying ? Math.PI / 2 : 0).translate(x, y, 0));
  return painted(join(parts), 0xffffff, .9);
}

export function addCacti(site) {
  const { M, R, paint, castSolid } = site;
  if (M.trees !== 'cactus') return;

  const look = [{ shape: cactus(3, 8), until: 35 }, { shape: cactus(1, 6), until: 90 }, { shape: cactus(1, 3), until: Infinity }];
  for (const spot of [...spots(site, 110, [15, 36]), ...spots(site, 200, [36], (x, z, y) => y < 40)]) {
    const size = .6 + R() * .8;
    settle(spot, .5, .95);
    const matrix = placed(spot, spot.yaw, size);
    if (nearRoad(spot.away)) castSolid(look[1].shape, matrix);
    paint.put(look, { ...spot, matrix, color: new T.Color().setHSL(.24 + R() * .05, .28, .2 + R() * .1) });
  }
}

const FULL_PALM = 60, RINGS = 9; // metres; trunk pieces

function palmTrunk(at, sides, pieces) {
  const parts = [];

  for (let i = 0; i < pieces; i++) {
    const low = i * RINGS / pieces, high = low + RINGS / pieces, a = at(low / RINGS), b = at(high / RINGS), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const piece = new T.CylinderGeometry(.13 - (high - 1) * .006, .17 - low * .007, length * 1.06, sides, 1, true).rotateZ(-Math.atan2(b[0] - a[0], b[1] - a[1]));
    piece.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    const bark = painted(piece, i % 2 ? [.30, .23, .16] : [.36, .28, .20], 0);
    bark.deleteAttribute('finish');
    bark.setAttribute('leaf', new T.BufferAttribute(new Float32Array(bark.attributes.position.count * 4).fill(-1), 4));
    parts.push(bark);
  }

  return join(parts);
}

// Seventeen fronds of thirteen leaflet pairs each. Leaflets thin out like the leaves of a tree.
function palmLevels(seed) {
  const R = TX.rng(seed), lean = .9 + R() * 1.4, at = t => [lean * t * t, 7.4 * t, .3 * Math.sin(t * 3)], [topX, topY, topZ] = at(1);
  const position = [], color = [], leaf = [];

  for (let k = 0; k < 17; k++) {
    const angle = k / 17 * 6.283 + R() * .3, rise = .75 - (k % 3) * .42 + R() * .15, length = 3 + R() * .7, cos = Math.cos(angle), sin = Math.sin(angle);
    const spine = t => {
      const out = length * t * (1 - .12 * t);
      return [topX + cos * out, topY + rise * 1.5 * t - 2.5 * t * t, topZ + sin * out];
    };

    for (let j = 0; j < 13; j++) {
      const t = .06 + j / 13 * .94, width = (.95 - Math.abs(t - .42) * 1.05) * .85, shade = .6 + R() * .7, green = [.10 * shade, .23 * shade, .055 * shade];
      const a = spine(t), b = spine(Math.min(1, t + .055)), tip = spine(Math.min(1, t + .16));
      for (const side of [1, -1]) {
        const rank = rankOf(leaf.length / 12);
        position.push(...a, ...b, tip[0] - sin * width * side, tip[1] - .34 * width, tip[2] + cos * width * side);
        color.push(...green, ...green, green[0] * 1.6, green[1] * 1.4, green[2]);
        for (let v = 0; v < 3; v++) leaf.push(...a, rank);
      }
    }
  }

  const fronds = new T.BufferGeometry();
  fronds.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  fronds.computeVertexNormals();
  fronds.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  fronds.setAttribute('leaf', new T.Float32BufferAttribute(leaf, 4));
  fronds.setIndex([...Array(position.length / 3).keys()]);

  const { normal } = fronds.attributes;
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));

  const trunks = [palmTrunk(at, 7, 9), palmTrunk(at, 5, 5), palmTrunk(at, 4, 3)];
  return thinned(fronds, 3, FULL_PALM, (shape, level) => join([trunks[Math.min(level, 2)], shape]));
}

// A thinned plant with its leaves as large as the shader draws them.
function grown({ shape, share }) {
  const { position, leaf } = shape.attributes, wide = position.clone(), size = share ** -.5;
  for (let i = 0; i < leaf.count; i++) {
    if (leaf.getW(i) < 0) continue;
    for (let k = 0; k < 3; k++) wide.setComponent(i, k, leaf.getComponent(i, k) + (position.getComponent(i, k) - leaf.getComponent(i, k)) * size);
  }

  return new T.BufferGeometry().setAttribute('position', wide).setIndex(shape.index);
}

export function addPalms(site) {
  const { M, R, batch, shadows } = site;
  if (M.trees !== 'palm') return;

  const palms = batch('palms', foliage(new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: T.DoubleSide }), FULL_PALM));
  const shade = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const inGrove = (x, z, y) => y > .8 && y < 26 && fbm(x * .16, z * .16) > .42;

  for (let k = 0; k < 3; k++) {
    const look = palmLevels(k + 3), crown = grown(look[1]);
    for (const spot of [...spots(site, 75, [14, 30], (x, z, y) => y > .8), ...spots(site, 130, [32], inGrove)]) {
      const size = 1 + R() * .6;
      settle(spot, .3, .9);
      const matrix = placed(spot, spot.yaw, size);
      palms.put(look, { ...spot, matrix });
      if (nearRoad(spot.away)) shadows.cast('palm shadows', shade, crown, matrix);
    }
  }
}
