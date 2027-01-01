// Small helpers that build geometry for the batches.
import * as T from 'three';
import * as TR from '../track.js';

const attribute = (values, width) => new T.BufferAttribute(values, width);

export function withIndex(geometry) {
  if (!geometry.index) geometry.setIndex([...Array(geometry.attributes.position.count).keys()]);
  return geometry;
}

// A strip along the whole lap. profile = [[metres to the right, height], ...]. Rows repeat at the end to close the lap.
export function ribbon(profile, { repeat = 14, uScale = null, color = null } = {}) {
  const width = profile.length, rows = TR.N + 1, count = rows * width, turns = Math.max(1, Math.round(TR.LEN / repeat)) / TR.N;
  const position = new Float32Array(count * 3), uv = new Float32Array(count * 2), tint = color && new Float32Array(count * 3);
  const index = new Uint32Array(TR.N * (width - 1) * 6);
  let n = 0, k = 0;

  for (let row = 0; row < rows; row++) {
    const i = TR.idx(row);
    for (let j = 0; j < width; j++, n++) {
      const [lateral, rise] = profile[j], x = TR.X[i] - TR.TZ[i] * lateral, z = TR.Z[i] + TR.TX[i] * lateral;
      position.set([x, TR.Y[i] + rise, z], n * 3);
      uv.set(uScale ? [x / uScale, z / uScale] : [j / (width - 1), row * turns], n * 2);
      if (color) tint.set(color(x, z, j), n * 3);
      if (row === TR.N || j === width - 1) continue;

      index.set([n, n + 1, n + width, n + width, n + 1, n + width + 1], k);
      k += 6;
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', attribute(position, 3));
  geometry.setAttribute('uv', attribute(uv, 2));
  if (color) geometry.setAttribute('color', attribute(tint, 3));
  geometry.setIndex(attribute(index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

// Cuts a ribbon into pieces of some rows each, without changing its normals at the cuts.
export function cutRibbon(geometry, rowsPerPiece) {
  const width = geometry.attributes.position.count / (TR.N + 1), perRow = (width - 1) * 6, pieces = [];

  for (let from = 0; from < TR.N; from += rowsPerPiece) {
    const to = Math.min(TR.N, from + rowsPerPiece), piece = new T.BufferGeometry();
    for (const [name, { array, itemSize }] of Object.entries(geometry.attributes)) {
      piece.setAttribute(name, attribute(array.subarray(from * width * itemSize, (to + 1) * width * itemSize), itemSize));
    }
    piece.setIndex(attribute(geometry.index.array.slice(from * perRow, to * perRow).map(v => v - from * width), 1));
    pieces.push(piece);
  }

  return pieces;
}

// One geometry made of copies of a small one. colors, when given, replaces the template's own colour per copy.
export function stamp(template, matrices, colors = null) {
  const vertices = template.attributes.position.count, source = withIndex(template).index, copies = matrices.length, made = new T.BufferGeometry();
  const turn = new T.Matrix3();

  for (const [name, { array, itemSize }] of Object.entries(template.attributes)) {
    const out = new Float32Array(array.length * copies);
    for (let c = 0; c < copies; c++) out.set(array, c * array.length);
    const filled = attribute(out, itemSize);
    made.setAttribute(name, filled);
    if (name !== 'position' && name !== 'normal') continue;

    const v = new T.Vector3();
    for (let c = 0; c < copies; c++) {
      turn.getNormalMatrix(matrices[c]);
      for (let i = c * vertices; i < (c + 1) * vertices; i++) {
        v.fromBufferAttribute(filled, i);
        if (name === 'position') v.applyMatrix4(matrices[c]); else v.applyNormalMatrix(turn);
        filled.setXYZ(i, v.x, v.y, v.z);
      }
    }
  }

  if (colors) colors.forEach((color, c) => { if (color) for (let i = c * vertices; i < (c + 1) * vertices; i++) color.toArray(made.attributes.color.array, i * 3); });

  const index = new Uint32Array(source.count * copies);
  for (let c = 0; c < copies; c++) for (let i = 0; i < source.count; i++) index[c * source.count + i] = source.getX(i) + c * vertices;
  made.setIndex(attribute(index, 1));
  return made;
}

// Joins geometries that have the same attributes.
export function join(parts) {
  const joined = new T.BufferGeometry();

  for (const [name, { itemSize }] of Object.entries(parts[0].attributes)) {
    const arrays = parts.map(part => part.attributes[name].array), out = new Float32Array(arrays.reduce((sum, a) => sum + a.length, 0));
    let at = 0;
    for (const array of arrays) { out.set(array, at); at += array.length; }
    joined.setAttribute(name, attribute(out, itemSize));
  }

  const index = [];
  let first = 0;
  for (const part of parts) {
    for (const i of withIndex(part).index.array) index.push(i + first);
    first += part.attributes.position.count;
  }

  joined.setIndex(index);
  return joined;
}

const maker = new T.Object3D();
// Matrix for something standing at a point: yaw in radians, scale as one number or [x, y, z].
export function placed({ x, y, z }, yaw = 0, scale = 1) {
  maker.position.set(x, y, z);
  maker.rotation.set(0, yaw, 0);
  if (Array.isArray(scale)) maker.scale.set(...scale); else maker.scale.setScalar(scale);
  maker.updateMatrix();
  return maker.matrix.clone();
}

// Splits things that know their distance along the lap (s) into lists of neighbours.
export function byStretch(things, metres) {
  const groups = new Map();

  for (const thing of things) {
    const key = Math.floor(thing.s / metres);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(thing);
  }

  return [...groups.values()];
}
