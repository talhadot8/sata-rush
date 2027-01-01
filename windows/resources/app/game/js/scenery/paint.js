// Plain coloured things share one material. Colour, roughness and metalness are stored per vertex instead of per material.
import * as T from 'three';

export function paintMaterial() {
  const material = new T.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 finish; varying vec2 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;');
  };
  material.customProgramCacheKey = () => 'paint';
  return material;
}

const fill = (count, values) => {
  const array = new Float32Array(count * values.length);
  for (let i = 0; i < count; i++) array.set(values, i * values.length);
  return new T.BufferAttribute(array, values.length);
};

// color: a hex number or linear [r, g, b].
export function painted(geometry, color, roughness, metalness = 0) {
  const count = geometry.attributes.position.count, rgb = Array.isArray(color) ? color : new T.Color(color).toArray();
  geometry.deleteAttribute('uv');
  geometry.setAttribute('color', fill(count, rgb));
  geometry.setAttribute('finish', fill(count, [roughness, metalness]));
  return geometry;
}

// Geometry for the shared light material: only a position and a colour, which may be brighter than white.
export function lit(geometry, rgb) {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  geometry.setAttribute('color', fill(geometry.attributes.position.count, rgb));
  return geometry;
}
