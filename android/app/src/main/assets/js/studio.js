// The menu: the car in a dark studio with a soft key light and a wet concrete floor.
import * as T from '../vendor/three/three.module.js';
import { glossy } from './post.js';
import * as TX from './textures.js';
export function buildStudio(pmrem) {
  const env = new T.Scene(); const strip = (w, h, x, y, z, c, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  env.add(new T.Mesh(new T.SphereGeometry(20), new T.MeshBasicMaterial({ color: 0x030405, side: T.BackSide })));
  strip(7, 1.1, 0, 6.5, 1.5, 0xeaf2ff, 13); strip(.7, 6, -7, 3, 4.5, 0xdfeaff, 14); strip(.6, 6, 7.5, 3, 1, 0xbfd9ff, 20); strip(9, .5, 0, 2.6, -8, 0x9cc4ff, 16); strip(.5, 5, -7, 2.5, -4, 0xbfd9ff, 14); strip(6, .35, 2, 1.7, 9, 0xffffff, 5); strip(14, 14, 0, -7, 0, 0x8899aa, .05);
  const scene = new T.Scene(); scene.environment = pmrem.fromScene(env, .02).texture; scene.background = new T.Color(0x020304); scene.fog = null;
  const c = TX.concrete(); c.map.repeat.set(9, 9); c.rough.repeat.set(9, 9); const floor = new T.Mesh(new T.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), glossy(new T.MeshStandardMaterial({ color: 0x6a6c70, map: c.map, roughnessMap: c.rough, bumpMap: c.map, bumpScale: 1.2, envMapIntensity: .1 }), .95, .1)); floor.receiveShadow = true; scene.add(floor);
  const key = new T.SpotLight(0xe8f0ff, 330, 24, .5, .85, 1.6); key.position.set(2.5, 8.5, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -.0006; key.shadow.normalBias = .03; scene.add(key, key.target); scene.userData.key = key;
  return scene;
}
