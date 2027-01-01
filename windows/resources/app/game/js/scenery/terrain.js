// The land as a quadtree: small cells by the road and where the ground bends, large ones where it is flat or far away.
// A cell next to smaller ones is fanned around its centre through their corners, so no edge ever opens.
import * as T from 'three';
import * as TR from '../track.js';
import { groundAt, landColor } from './ground.js';

const UNIT = 8, HALF_UNITS = 384, ROOT = 128, SIDE = HALF_UNITS * 2 + 1; // metres per unit, then units
const NEAR_TILE = 32, FAR_TILE = 128, INNER = 128; // a tile is what the camera can skip; the small ones lie within INNER of the middle
const UNDER_ROAD = 13; // metres from the centre line that the road and its verge always cover

class Samples {
  constructor() {
    this.height = new Float32Array(SIDE * SIDE).fill(NaN);
    this.away = new Float32Array(SIDE * SIDE);
    this.nearest = new Int16Array(SIDE * SIDE);
  }

  // i and j are units from the north-west corner; returns the slot holding that point.
  at(i, j) {
    const slot = j * SIDE + i;
    if (this.height[slot] === this.height[slot]) return slot;

    const x = (i - HALF_UNITS) * UNIT, z = (j - HALF_UNITS) * UNIT, near = TR.locate(x, z);
    this.height[slot] = groundAt(x, z, near);
    this.away[slot] = near.d;
    this.nearest[slot] = near.i;
    return slot;
  }

  heightAt(i, j) { return this.height[this.at(i, j)]; }
}

const cellKey = (size, i, j) => (Math.log2(size) * SIDE + j) * SIDE + i;

// How large a cell may be this far from the road, in units. Distance hides a coarse mesh.
function largestAllowed(away) {
  if (away < 45) return 1;
  if (away < 110) return 2;
  if (away < 260) return 4;
  if (away < 700) return 8;
  return 32;
}

// Cliffs would split down to the last cell all the way to the horizon; this stops them earlier the farther they are.
function smallestUseful(away) {
  if (away < 380) return 1;
  if (away < 900) return 2;
  if (away < 1400) return 4;
  return 8;
}

// Metres the flat cell may miss the real ground by: about two pixels seen from the road.
const tolerance = away => Math.max(.12, away * .003);

function isTooCoarse(samples, size, i, j) {
  const middle = samples.at(i + size / 2, j + size / 2), away = Math.max(0, samples.away[middle] - size * UNIT * .7);
  if (size > largestAllowed(away)) return true;
  if (size <= smallestUseful(away)) return false;

  const a = samples.heightAt(i, j), b = samples.heightAt(i + size, j), c = samples.heightAt(i, j + size), d = samples.heightAt(i + size, j + size);
  const steps = Math.min(4, size), stride = size / steps, limit = tolerance(away);

  for (let v = 0; v <= steps; v++) {
    for (let u = 0; u <= steps; u++) {
      const s = u / steps, t = v / steps, flat = (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
      if (Math.abs(samples.heightAt(i + u * stride, j + v * stride) - flat) > limit) return true;
    }
  }

  return false;
}

// Splits cells until each fits the ground. Neighbours differ by one size at most, which the fans rely on.
function divide(samples) {
  const splits = new Set();
  const inside = (i, j) => i >= 0 && j >= 0 && i < HALF_UNITS * 2 && j < HALF_UNITS * 2;

  const split = (size, i, j) => {
    const key = cellKey(size, i, j);
    if (splits.has(key)) return;

    splits.add(key);
    if (size === ROOT) return;

    const parent = size * 2, snap = v => Math.floor(v / parent) * parent;
    for (const [di, dj] of [[0, 0], [-size, 0], [size, 0], [0, -size], [0, size]]) {
      if (inside(i + di, j + dj)) split(parent, snap(i + di), snap(j + dj));
    }
  };

  const visit = (size, i, j) => {
    if (size === 1) return;
    if (!splits.has(cellKey(size, i, j)) && !isTooCoarse(samples, size, i, j)) return;

    split(size, i, j);
    const half = size / 2;
    for (const [di, dj] of [[0, 0], [half, 0], [0, half], [half, half]]) visit(half, i + di, j + dj);
  };

  for (let j = 0; j < HALF_UNITS * 2; j += ROOT) for (let i = 0; i < HALF_UNITS * 2; i += ROOT) visit(ROOT, i, j);
  return splits;
}

function leaves(splits) {
  const cells = [];
  const visit = (size, i, j) => {
    if (!splits.has(cellKey(size, i, j))) { cells.push({ size, i, j }); return; }

    const half = size / 2;
    for (const [di, dj] of [[0, 0], [half, 0], [0, half], [half, half]]) visit(half, i + di, j + dj);
  };

  for (let j = 0; j < HALF_UNITS * 2; j += ROOT) for (let i = 0; i < HALF_UNITS * 2; i += ROOT) visit(ROOT, i, j);
  return cells;
}

// Corners of a cell in order, with the corner of each smaller neighbour between them.
function outline({ size, i, j }, splits) {
  const half = size / 2, e = i + size, s = j + size;
  const finer = (ni, nj) => size > 1 && splits.has(cellKey(size, ni, nj));
  const points = [[i, j]];

  if (finer(i - size, j)) points.push([i, j + half]);
  points.push([i, s]);
  if (finer(i, j + size)) points.push([i + half, s]);
  points.push([e, s]);
  if (finer(i + size, j)) points.push([e, j + half]);
  points.push([e, j]);
  if (finer(i, j - size)) points.push([i + half, j]);
  return points;
}

class Tile {
  constructor(samples) {
    Object.assign(this, { samples, slots: new Map(), position: [], normal: [], color: [], uv: [], index: [] });
  }

  vertex([i, j]) {
    const { samples, slots } = this, slot = samples.at(i, j), known = slots.get(slot);
    if (known !== undefined) return known;

    const x = (i - HALF_UNITS) * UNIT, z = (j - HALF_UNITS) * UNIT, y = samples.height[slot], n = slots.size;
    const west = i > 0 ? i - 1 : i, east = i < SIDE - 1 ? i + 1 : i, north = j > 0 ? j - 1 : j, south = j < SIDE - 1 ? j + 1 : j;
    const slopeX = (samples.heightAt(east, j) - samples.heightAt(west, j)) / ((east - west) * UNIT);
    const slopeZ = (samples.heightAt(i, south) - samples.heightAt(i, north)) / ((south - north) * UNIT);
    const length = Math.hypot(slopeX, 1, slopeZ);

    slots.set(slot, n);
    this.position.push(x, y, z);
    this.normal.push(-slopeX / length, 1 / length, -slopeZ / length);
    this.uv.push(x / 5, z / 5);
    this.color.push(...landColor(x, z, y, { i: samples.nearest[slot], d: samples.away[slot] }));
    return n;
  }

  add(cell, splits) {
    const { samples } = this, points = outline(cell, splits);
    if (points.every(([i, j]) => samples.away[samples.at(i, j)] < UNDER_ROAD)) return;

    const ring = points.map(point => this.vertex(point));
    if (ring.length === 4) { this.addQuad(points, ring); return; }

    const hub = this.vertex([cell.i + cell.size / 2, cell.j + cell.size / 2]);
    ring.forEach((corner, k) => this.index.push(hub, corner, ring[(k + 1) % ring.length]));
  }

  // Cut along the flatter diagonal, or a slope that runs across the grid would show as steps.
  addQuad(points, [a, b, c, d]) {
    const [ya, yb, yc, yd] = points.map(([i, j]) => this.samples.heightAt(i, j));
    if (Math.abs(ya - yc) < Math.abs(yb - yd)) this.index.push(a, b, c, a, c, d);
    else this.index.push(a, b, d, d, b, c);
  }

  geometry() {
    const geometry = new T.BufferGeometry();
    for (const [name, width] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) geometry.setAttribute(name, new T.Float32BufferAttribute(this[name], width));
    geometry.setIndex(this.index);
    return geometry;
  }
}

function tileWidth({ size, i, j }) {
  const out = Math.max(Math.abs(i - HALF_UNITS), Math.abs(j - HALF_UNITS));
  return size <= 8 && out < INNER ? NEAR_TILE : FAR_TILE;
}

// One geometry per tile, ready to be culled on its own.
export function terrainTiles() {
  const samples = new Samples(), splits = divide(samples), tiles = new Map();

  for (const cell of leaves(splits)) {
    const width = tileWidth(cell), key = `${width} ${Math.floor(cell.i / width)} ${Math.floor(cell.j / width)}`;
    if (!tiles.has(key)) tiles.set(key, new Tile(samples));
    tiles.get(key).add(cell, splits);
  }

  const filled = [...tiles.values()].filter(tile => tile.index.length);
  return filled.map(tile => tile.geometry());
}
