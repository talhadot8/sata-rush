// What casts shadows, apart from what is seen. The stand-ins are simple, already in place, and only the sun sees them.
import * as T from 'three';
import { join, stamp, withIndex } from './shapes.js';

const SQUARE = 64, FAR_FROM_ROAD = 75; // metres; beyond that no shadow falls where the sun's shadow map looks
const IN_PLACE = new T.Matrix4();

export const nearRoad = away => away < FAR_FROM_ROAD;

// A shadow needs no colours or normals; a cut-out one needs its texture.
function outlineOf(shape, textured) {
  const outline = new T.BufferGeometry();
  outline.setAttribute('position', shape.attributes.position);
  if (textured) outline.setAttribute('uv', shape.attributes.uv);
  outline.setIndex(withIndex(shape).index);
  outline.computeBoundingSphere();
  return outline;
}

export class Shadows {
  constructor(batch) { Object.assign(this, { batch, kinds: new Map(), outlines: new Map() }); }

  // kind: a name for the things that share a material. matrix places the shape, unless it is in place already.
  cast(kind, material, shape, matrix = IN_PLACE) {
    if (!this.outlines.has(shape)) this.outlines.set(shape, outlineOf(shape, !!material.map));
    if (!this.kinds.has(kind)) this.kinds.set(kind, { material, squares: new Map() });

    const outline = this.outlines.get(shape), { squares } = this.kinds.get(kind), { x, z } = outline.boundingSphere.center.clone().applyMatrix4(matrix);
    const key = `${Math.floor(x / SQUARE)} ${Math.floor(z / SQUARE)}`;
    if (!squares.has(key)) squares.set(key, new Map());

    const places = squares.get(key);
    if (!places.has(outline)) places.set(outline, []);
    places.get(outline).push(matrix);
  }

  build() {
    for (const [kind, { material, squares }] of this.kinds) {
      const batch = this.batch(kind, material, { casts: true, receives: false, shadowOnly: true });
      for (const places of squares.values()) batch.put(join([...places].map(([outline, matrices]) => stamp(outline, matrices))));
    }
  }
}
