// Wind turbines on the hills. The towers are static paint; the rotors are one instanced mesh that turns every frame.
import * as T from 'three';
import { groundAt } from './ground.js';
import { painted } from './paint.js';
import { join, placed } from './shapes.js';

export function addTurbines({ M, scene, paint }) {
  const spots = M.turbines || [];
  if (!spots.length) return () => {};

  const blade = new T.ConeGeometry(1.1, 30, 4).scale(1, 1, .25).translate(0, 16, 0);
  const rotor = join([0, 1, 2].map(k => blade.clone().rotateZ(k * 2.094)));
  const rotors = new T.InstancedMesh(rotor, new T.MeshStandardMaterial({ color: 0xdfe2ea, roughness: .5 }), spots.length);

  const hubs = spots.map(([x, z]) => {
    const foot = placed({ x, y: Math.max(-1, groundAt(x, z)), z }, Math.atan2(-x, -z));
    paint.put(painted(new T.CylinderGeometry(1, 2, 62, 8, 1, true).translate(0, 31, 0).applyMatrix4(foot), 0xdfe2ea, .5));
    return foot.multiply(new T.Matrix4().makeTranslation(0, 62, 2.4));
  });
  const angles = spots.map((_, i) => i), turn = new T.Matrix4();

  const spin = dt => {
    for (let i = 0; i < hubs.length; i++) {
      angles[i] += dt * (.5 + i * .03);
      rotors.setMatrixAt(i, turn.makeRotationZ(angles[i]).premultiply(hubs[i]));
    }
    rotors.instanceMatrix.needsUpdate = true;
  };

  spin(0);
  rotors.name = 'rotors';
  rotors.computeBoundingSphere();
  scene.add(rotors);
  return spin;
}
