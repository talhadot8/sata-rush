// The hypercar: satin graphite over electric blue, with light signature, rear wing and glowing brakes.
// Materials here only describe the parts. carmesh.js merges the parts and carpaint.js draws them.
import * as T from 'three';
export const PAINTS = { graphite: ['Graphite and blue', 0x39414f, 0x0d86d0], midnight: ['Midnight and cyan', 0x0c1d4c, 0x17b4e8], silver: ['Silver and red', 0x9aa2ae, 0xc4141c], crimson: ['Crimson and carbon', 0x8c0a12, 0x14161a] };

const describe = (values, role = {}) => Object.assign(new T.MeshPhysicalMaterial(values), { userData: role });

export function carMaterials() {
  const black = describe({ color: 0x08090b, roughness: .5, metalness: .2 });
  const carbon = describe({ color: 0x0f1114, roughness: .28, metalness: .5 });

  return {
    'Paint 1': describe({ metalness: .82, roughness: .34, clearcoat: 1, clearcoatRoughness: .05 }, { tint: 'paint', signature: true, live: true }),
    'Paint 2': describe({ metalness: .45, roughness: .3, clearcoat: .8, clearcoatRoughness: .1 }, { tint: 'accent', live: true }),
    Body: describe({ metalness: .82, roughness: .34, clearcoat: 1, clearcoatRoughness: .05 }, { tint: 'paint', live: true }), // the paint of every other car
    Trim: black, 'Panel Sides': black, Plate: carbon, carbon,
    Mechanical: describe({ color: 0x0b0c0e, roughness: .7, metalness: .4, side: T.DoubleSide }),
    Glass: describe({ color: 0x05070a, roughness: .04, metalness: .2, transparent: true }),
    'Interior 1': describe({ color: 0x0c0d10, roughness: .75 }),
    'Interior 2': describe({ color: 0x14161a, roughness: .7 }),
    'Interior 3': describe({ roughness: .6 }, { tint: 'accent' }),
    Signallight: describe({ color: 0x220804, roughness: .3, emissive: 0xff5a10, emissiveIntensity: .15 }),
    Brakelight: describe({ color: 0x300000, roughness: .3, emissive: 0xff1408 }, { light: 'brake' }),
    Headlight: describe({ color: 0xffffff, emissive: 0xcfe6ff, emissiveIntensity: 4.5 }, { light: 'head' }),
    Mirror: describe({ color: 0xffffff, metalness: 1, roughness: .03 }),
    Brake: describe({ roughness: .35, metalness: .3 }, { tint: 'accent' }),
    Disc: describe({ color: 0x8a8d92, metalness: 1, roughness: .38 }),
    Rim1: describe({ color: 0x101216, metalness: .8, roughness: .32 }),
    Rim2: describe({ color: 0xb8bec8, metalness: 1, roughness: .2 }),
    Tireside: describe({ color: 0x0c0c0d, roughness: .85 }),
    Tiretread: describe({ color: 0x0b0b0c, roughness: .92 }, { tread: true }),
    ring: describe({ roughness: .35, emissive: 0xffffff, emissiveIntensity: .25 }, { tint: 'accent', light: 'accent' }),
  };
}

// Aerofoil section swept across the car
function wing() {
  const section = new T.Shape();
  section.moveTo(0, 0);
  section.quadraticCurveTo(.05, .05, .16, .035);
  section.lineTo(.36, .1);
  section.lineTo(.36, .085);
  section.quadraticCurveTo(.12, -.01, 0, 0);
  const geometry = new T.ExtrudeGeometry(section, { depth: 1.7, bevelEnabled: false, steps: 12, curveSegments: 8 });
  geometry.translate(0, 0, -.85);
  geometry.rotateY(Math.PI / 2);
  const position = geometry.attributes.position;

  for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) - Math.abs(position.getX(i)) ** 2 * .06);

  geometry.computeVertexNormals();
  return geometry;
}

// The file's parts with this game's materials. Returns the body and, for each corner, what spins and what only steers.
export function conceptParts(gltf, mats, { ringSides }) {
  const body = new T.Group(), spin = {}, steer = {};
  const dress = node => {
    const copy = node.clone(true);
    copy.traverse(o => { if (o.isMesh) o.material = mats[o.material.name] || mats.Trim; });
    return copy;
  };

  for (const node of gltf.scene.children) {
    if (node.name === 'body') { body.add(dress(node)); continue; }

    const corner = node.name.slice(-2), group = node.name.startsWith('wheel') ? spin : steer;
    (group[corner] ??= new T.Group()).add(dress(node));
  }

  const ring = new T.TorusGeometry(.318, .009, ringSides, ringSides * 7).rotateY(Math.PI / 2);
  for (const corner in spin) {
    const mesh = new T.Mesh(ring, mats.ring);
    mesh.position.x = (corner[1] === 'L' ? 1 : -1) * (corner[0] === 'F' ? .135 : .13);
    spin[corner].add(mesh);
  }

  const add = (geometry, material, x, y, z, tilt = 0) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = tilt;
    body.add(mesh);
  };
  add(wing(), mats.carbon, 0, 1.12, -1.5);
  add(new T.BoxGeometry(1.7, .012, .02), mats['Paint 2'], 0, 1.19, -1.87);

  for (const side of [1, -1]) {
    add(new T.BoxGeometry(.025, .24, .2), mats.carbon, .52 * side, 1.03, -1.62, .25);
    add(new T.BoxGeometry(.014, .11, .4), mats['Paint 2'], .855 * side, 1.1, -1.68);
  }

  return { body, spin, steer };
}

// The tyre pattern is the only picture on the car
export function treadOf(gltf) {
  let tread = null;
  gltf.scene.traverse(o => { if (o.isMesh && o.material.normalMap) tread = o.material.normalMap; });
  return tread;
}
