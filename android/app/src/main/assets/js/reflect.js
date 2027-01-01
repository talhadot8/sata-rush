// Live reflections for the player's car: the surroundings are redrawn into a small cube, a few faces each frame.
import * as T from '../vendor/three/three.module.js';
import { LIVE } from './car.js';
export function mirror(renderer) {
  const rt = new T.WebGLCubeRenderTarget(192, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), cube = new T.CubeCamera(.6, 900, rt); let face = 0, warm = 0;
  return { reset() { warm = 0; face = 0; LIVE.uLive.value = 0; },
    step(scene, at, hide, faces) { // hide: things that must not show in the car's own paint
      if (!faces) { this.reset(); return; }
      if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); }
      cube.position.set(at.x, at.y + .75, at.z); cube.updateMatrixWorld(); const seen = hide.map(o => o.visible), auto = renderer.shadowMap.autoUpdate, old = renderer.getRenderTarget(); hide.forEach(o => { o.visible = false; }); renderer.shadowMap.autoUpdate = false; LIVE.uLive.value = 0; LIVE.uCube.value = null;
      for (let n = warm < 6 ? 6 - warm : faces; n > 0; n--) { renderer.setRenderTarget(rt, face); renderer.render(scene, cube.children[face]); face = (face + 1) % 6; warm++; }
      hide.forEach((o, i) => { o.visible = seen[i]; }); renderer.shadowMap.autoUpdate = auto; renderer.setRenderTarget(old); LIVE.uCube.value = rt.texture; LIVE.uLive.value = 1; } };
}
