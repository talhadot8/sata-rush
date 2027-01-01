// Foliage that thins out with distance instead of switching between models. Every leaf has a rank. As the camera moves
// away the leaves with a high rank shrink to nothing and the others grow to fill the gaps, so the change never shows.
// The batch then draws a shorter list, without the leaves that are already gone.
import * as T from 'three';

const FADE = 1.25; // a leaf starts to shrink this much before its rank is cut
const LEAST = .12; // share of the leaves that always stays
const FALL = 1.25; // how fast the share drops with distance
const SHARES = [1, .6, .35, .22, LEAST * FADE]; // shorter lists, near to far

// Metres at which every list becomes too long, for foliage that is complete up to `full` metres.
const limits = full => SHARES.map((_, n) => n === SHARES.length - 1 ? Infinity : full * (FADE / SHARES[n + 1]) ** (1 / FALL));

export const thinning = { value: 1 }; // the detail reach, shared by every foliage material

export function foliage(material, full) {
  const inherited = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    inherited.call(material, shader, renderer);
    shader.uniforms.thinning = thinning;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 leaf; uniform float thinning;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float away = distance(cameraPosition, batchingMatrix[3].xyz);
        float share = clamp(pow(${full.toFixed(1)} * thinning / max(away, 1.), ${FALL}), ${LEAST}, 1.);
        float size = clamp((share * ${FADE} - leaf.w) / (share * ${FADE - 1}), 0., 1.) * min(inversesqrt(share), 2.6);
        if (leaf.w >= 0.) transformed = leaf.xyz + (transformed - leaf.xyz) * size;`);
  };
  material.customProgramCacheKey = () => key + 'foliage' + full;
  return material;
}

// The random order in which leaves go. Golden-ratio steps keep what is left evenly spread over the tree.
export const rankOf = n => (n * .618034 + .31) % 1;

// Near to far versions of one plant for a batch. leaves: geometry with a `leaf` attribute, perLeaf: vertices of one leaf.
// withTrunk(shape, level) may add what never thins; its vertices carry rank -1.
export function thinned(leaves, perLeaf, full, withTrunk = geometry => geometry) {
  const count = leaves.attributes.position.count / perLeaf, perIndex = leaves.index.count / count, until = limits(full);
  const order = [...Array(count).keys()].sort((a, b) => leaves.attributes.leaf.getW(a * perLeaf) - leaves.attributes.leaf.getW(b * perLeaf));

  return SHARES.map((share, level) => {
    const kept = order.slice(0, Math.ceil(count * share) + 1), shape = new T.BufferGeometry();

    for (const [name, { array, itemSize }] of Object.entries(leaves.attributes)) {
      const width = perLeaf * itemSize, out = new Float32Array(kept.length * width);
      kept.forEach((from, to) => out.set(array.subarray(from * width, (from + 1) * width), to * width));
      shape.setAttribute(name, new T.BufferAttribute(out, itemSize));
    }

    const index = [];
    kept.forEach((from, to) => { for (let i = 0; i < perIndex; i++) index.push(leaves.index.getX(from * perIndex + i) + (to - from) * perLeaf); });
    shape.setIndex(index);
    return { shape: withTrunk(shape, level), until: until[level], share };
  });
}
