// Everything that shares a material is drawn with one call. What lies outside the view, or is too small to see from
// where the camera stands, is left out of that call.
import * as T from 'three';
import { withIndex } from './shapes.js';

// Camera layers: the live car reflections look at REFLECTED only, the sun's shadow camera also sees SHADOW_ONLY.
export const REFLECTED = 1, SHADOW_ONLY = 2;

const total = (shapes, count) => shapes.reduce((sum, shape) => sum + count(shape), 0);

export class Batch {
  constructor(name, material, { casts = false, receives = true, reflected = false, shadowOnly = false, fixedReach = false } = {}) {
    Object.assign(this, { name, material, casts, receives, reflected, shadowOnly, fixedReach, items: [], ranged: [], mesh: null });
  }

  // look: a geometry, or [{ shape, until }] from near to far, where until is the distance in metres at which the next one
  // takes over. Nothing is drawn past the last one.
  put(look, { matrix, color, x, y, z } = {}) {
    this.items.push({ levels: Array.isArray(look) ? look : [{ shape: look, until: Infinity }], matrix, color, x, y, z, level: 0 });
  }

  build(scene) {
    if (!this.items.length) return;

    // 1. Copy every geometry once
    const shapes = [...new Set(this.items.flatMap(item => item.levels.map(level => level.shape)))].map(withIndex);
    const mesh = new T.BatchedMesh(this.items.length, total(shapes, s => s.attributes.position.count), total(shapes, s => s.index.count), this.material);
    const ids = new Map(shapes.map(shape => {
      if (!shape.boundingSphere) shape.computeBoundingSphere();
      return [shape, mesh.addGeometry(shape)];
    }));

    // 2. Place the items
    for (const item of this.items) {
      const { levels, matrix, color } = item, id = mesh.addInstance(ids.get(levels[0].shape));
      if (matrix) mesh.setMatrixAt(id, matrix);
      if (color) mesh.setColorAt(id, color);
      if (levels.length === 1 && levels[0].until === Infinity) continue;

      const { center } = levels[0].shape.boundingSphere;
      this.ranged.push({ id, level: 0, x: item.x ?? center.x, y: item.y ?? center.y, z: item.z ?? center.z, levels: levels.map(({ shape, until }) => ({ geometry: ids.get(shape), until })) });
    }

    // 3. Say who sees it
    Object.assign(mesh, { name: this.name, castShadow: this.casts, receiveShadow: this.receives, sortObjects: false });
    if (this.shadowOnly) mesh.layers.set(SHADOW_ONLY);
    if (this.reflected) mesh.layers.enable(REFLECTED);
    scene.add(mesh);
    this.mesh = mesh;
    this.items = [];
  }

  // reach scales every distance: 1 is the best picture.
  update(eye, reach) {
    const scale = this.fixedReach ? 1 : reach;

    for (const item of this.ranged) {
      const away = Math.sqrt((item.x - eye.x) ** 2 + (item.y - eye.y) ** 2 + (item.z - eye.z) ** 2);
      let level = 0;
      while (level < item.levels.length && away >= item.levels[level].until * scale) level++;
      if (level === item.level) continue;

      item.level = level;
      const seen = level < item.levels.length;
      this.mesh.setVisibleAt(item.id, seen);
      if (seen) this.mesh.setGeometryIdAt(item.id, item.levels[level].geometry);
    }
  }
}
