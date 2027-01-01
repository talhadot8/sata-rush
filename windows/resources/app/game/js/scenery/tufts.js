// Grass tufts, only drawn close to the car. Tufts stand in random order, so drawing the first part of a stretch thins it evenly.
import * as T from 'three';
import * as TR from '../track.js';
import * as TX from '../textures.js';

const STRETCHES = 40, VIEW = 150, FULL = 45; // metres

// Two crossed blades, lit from above.
function tuftShape() {
  const blade = new T.PlaneGeometry(1.1, .5).translate(0, .22, 0), crossed = blade.clone().rotateY(1.7), shape = new T.BufferGeometry();
  shape.setAttribute('position', new T.Float32BufferAttribute([...blade.attributes.position.array, ...crossed.attributes.position.array], 3));
  shape.setAttribute('uv', new T.Float32BufferAttribute([...blade.attributes.uv.array, ...crossed.attributes.uv.array], 2));
  shape.setAttribute('normal', new T.Float32BufferAttribute(Array(8).fill([0, 1, 0]).flat(), 3));
  shape.setIndex([...blade.index.array, ...[...crossed.index.array].map(i => i + 4)]);
  return shape;
}

// How far the ground has dropped this many metres from the centre line.
function drop(lateral) {
  if (lateral < 11) return .05;
  if (lateral < 15) return .05 + (lateral - 11) * .032;
  return .18 + (lateral - 15) * .062;
}

export function addTufts({ M, R, scene }) {
  if (!M.tufts) return [];

  const shape = tuftShape(), each = Math.round(560 * M.tufts) * 80 / STRETCHES, spot = {}, color = new T.Color(), maker = new T.Object3D(), tufts = [];
  const material = new T.MeshLambertMaterial({ map: TX.tuft(!!M.dry, !!M.lush), alphaTest: .35, emissive: 0x4a3c22, emissiveIntensity: .35, side: T.DoubleSide });

  for (let n = 0; n < STRETCHES; n++) {
    const mesh = new T.InstancedMesh(shape, material, each);

    for (let i = 0; i < each; i++) {
      const s = (n + R()) / STRETCHES * TR.LEN, side = R() < .5 ? 1 : -1, lateral = 8.5 + (R() ** 1.4) * 12.5;
      TR.at(s, lateral * side, spot);
      maker.position.set(spot.x, spot.y - drop(lateral), spot.z);
      maker.rotation.y = R() * 6.28;
      maker.scale.set(.6 + R() * .8, .45 + R() * .9 * (lateral > 11.7 ? 1.3 : .55), 1);
      maker.updateMatrix();
      mesh.setMatrixAt(i, maker.matrix);
      mesh.setColorAt(i, color.setScalar(.6 + R() * .7));
    }

    mesh.name = 'tufts';
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    tufts.push(mesh);
  }

  return tufts;
}

// share: part of the tufts the picture quality allows.
export function updateTufts(tufts, eye, share) {
  for (const mesh of tufts) {
    const { center, radius } = mesh.boundingSphere, away = Math.max(0, center.distanceTo(eye) - radius);
    const density = share * Math.min(1, (VIEW - away) / (VIEW - FULL));
    mesh.visible = density > .02;
    if (mesh.visible) mesh.count = Math.ceil(mesh.instanceMatrix.count * density * density);
  }
}
