// Merges the many parts of a car into one vertex buffer. What a part looks like and which wheel it turns with
// travels with its vertices, so a whole car is one draw call (glass is a second one).
import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

export const CORNERS = ['FL', 'FR', 'RL', 'RR'];
export const HUBS = [[.975, .384, 1.486], [-.977, .384, 1.484], [.983, .384, -1.314], [-.982, .384, -1.314]];
export const MAX_BEAM = 8; // brightest emissive strength a byte can hold
const TINTS = { paint: 1, accent: 2 }, LIGHTS = { brake: 1, head: 2, accent: 3 };
const SIGNATURE = 1, LIVE = 2, TREAD = 4;
export const simplifierReady = MeshoptSimplifier.ready;

const bytes = hex => [hex >> 16, hex >> 8 & 255, hex & 255];
const share = v => Math.round(Math.min(1, v) * 255);

// How one material is written into each of its vertices
function look(m, joint) {
  const { tint, light, signature, live, tread } = m.userData;
  return {
    rig: [joint, TINTS[tint] ?? 0, LIGHTS[light] ?? 0, (signature ? SIGNATURE : 0) | (live ? LIVE : 0) | (tread ? TREAD : 0)],
    tone: [...bytes(m.color.getHex()), share(m.clearcoat ?? 0)],
    finish: [share(m.metalness), share(m.roughness), share(m.clearcoatRoughness ?? 0), 0],
    beam: [...bytes(m.emissive.getHex()), share(m.emissiveIntensity / MAX_BEAM)],
  };
}

// Appends every mesh under root. Joints: 0 the body, 1 to 4 a steered hub, 5 to 8 a spinning wheel.
function append(out, root, joint, hubs) {
  root.updateMatrixWorld(true);
  const p = new T.Vector3(), n = new T.Vector3(), turn = new T.Matrix3();
  const hub = joint ? hubs[(joint - 1) % 4] : [0, 0, 0];

  root.traverse(mesh => {
    if (!mesh.isMesh) return;

    const { position, normal, uv } = mesh.geometry.attributes, index = mesh.geometry.index;
    const first = out.position.length / 3, style = look(mesh.material, joint), twoSided = mesh.material.side === T.DoubleSide;
    turn.getNormalMatrix(mesh.matrixWorld);

    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      out.position.push(p.x, p.y, p.z);
      out.placed.push(p.x + hub[0], p.y + hub[1], p.z + hub[2]);
      out.normal.push(n.x, n.y, n.z);
      out.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      out.twoSided.push(twoSided);
      for (const key in style) out[key].push(...style[key]);
    }

    const triangles = mesh.material.transparent ? out.glass : out.solid;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) triangles.push(first + (index ? index.getX(i) : i));
  });
}

// Fewer triangles, never further than `error` metres from the original surface. `bend` is how far a normal may turn.
function simplify(triangles, placed, normals, error, bend) {
  const indices = new Uint32Array(triangles);
  if (!indices.length) return indices;

  const flags = ['ErrorAbsolute', ...(error > .01 ? ['Prune'] : []), ...(error > .03 ? ['Permissive'] : [])], weight = error / bend;
  return MeshoptSimplifier.simplifyWithAttributes(indices, placed, 3, normals, 3, [weight, weight, weight], null, 0, error, flags)[0];
}

// A surface seen from both sides gets a second, turned copy, so that no material needs double-sided drawing
function addBacks(indices, out, backs) {
  const result = [...indices];

  const back = v => {
    if (backs.has(v)) return backs.get(v);

    const copy = out.position.length / 3;
    for (const key of ['position', 'uv', 'rig', 'tone', 'finish', 'beam']) {
      const size = out[key].length / copy;
      for (let k = 0; k < size; k++) out[key].push(out[key][v * size + k]);
    }
    for (let k = 0; k < 3; k++) out.normal.push(-out.normal[v * 3 + k]);
    backs.set(v, copy);
    return copy;
  };

  for (let i = 0; i < indices.length; i += 3) {
    if (out.twoSided[indices[i]]) result.push(back(indices[i]), back(indices[i + 2]), back(indices[i + 1]));
  }

  return result;
}

// parts: [root, joint] pairs. errors: [metres, normal change] for each detail level. The last level draws its glass as solid when `mergeGlass`.
export function bakeCar({ parts, hubs }, { errors, mergeGlass, casterError }) {
  const out = { position: [], placed: [], normal: [], uv: [], rig: [], tone: [], finish: [], beam: [], twoSided: [], solid: [], glass: [] };
  for (const [root, joint] of parts) append(out, root, joint, hubs);

  const placed = new Float32Array(out.placed), normals = new Float32Array(out.normal), backs = new Map();
  const reduce = (triangles, limits) => simplify(triangles, placed, normals, ...limits);
  const caster = reduce(out.solid, [casterError, 100]);
  const levels = errors.map((limits, i) => {
    const merged = mergeGlass && i === errors.length - 1;
    return {
      solid: addBacks(reduce(merged ? [...out.solid, ...out.glass] : out.solid, limits), out, backs),
      glass: merged ? [] : addBacks(reduce(out.glass, limits), out, backs),
    };
  });

  const packed = new Int8Array(out.position.length / 3 * 4); // four bytes each: graphics cards want them aligned
  out.normal.forEach((v, i) => { packed[(i / 3 | 0) * 4 + i % 3] = Math.round(v * 127); });

  const attributes = {
    position: new T.Float32BufferAttribute(out.position, 3),
    normal: new T.BufferAttribute(packed, 4, true),
    uv: new T.Float32BufferAttribute(out.uv, 2),
    rig: new T.BufferAttribute(new Uint8Array(out.rig), 4),
    tone: new T.BufferAttribute(new Uint8Array(out.tone), 4, true),
    finish: new T.BufferAttribute(new Uint8Array(out.finish), 4, true),
    beam: new T.BufferAttribute(new Uint8Array(out.beam), 4, true),
  };
  return { attributes, levels, caster };
}
