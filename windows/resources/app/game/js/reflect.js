// Live reflections for the player's car: the large things around it are redrawn into a small cube, one face at a time.
// Only objects on REFLECTED are drawn: sky, road, ground, towers, neon and every light.
import * as T from 'three';
import { LIVE } from './carpaint.js';
import { POINT_SHARE } from './post.js';
export const REFLECTED = 1; // layer number
const STEP = .3, JUMP = 8; // metres the car moves before the next face is worth drawing, and before all six are

export function mirror(renderer) {
  const target = new T.WebGLCubeRenderTarget(192, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const cube = new T.CubeCamera(.6, 900, target), drawnAt = new T.Vector3();
  cube.layers.set(REFLECTED);
  LIVE.uCube.value = target.texture;
  let face = 0, drawn = 0, anything = false;

  const reset = () => {
    face = drawn = 0;
    LIVE.uLive.value = 0;
  };

  function draw(scene) {
    const shadows = renderer.shadowMap.autoUpdate, previous = renderer.getRenderTarget(), share = POINT_SHARE[0];
    POINT_SHARE[0] = target.height / renderer.domElement.height;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target, face);
    renderer.render(scene, cube.children[face]);
    renderer.setRenderTarget(previous);
    renderer.shadowMap.autoUpdate = shadows;
    POINT_SHARE[0] = share;
    face = (face + 1) % 6;
    drawn++;
  }

  function place(at) {
    if (cube.coordinateSystem !== renderer.coordinateSystem) {
      cube.coordinateSystem = renderer.coordinateSystem;
      cube.updateCoordinateSystem();
    }

    drawnAt.copy(at);
    cube.position.set(at.x, at.y + .75, at.z);
    cube.updateMatrixWorld();
  }

  function hasReflected(scene) {
    let found = false;
    scene.traverse(o => { found ||= o.isMesh && o.layers.isEnabled(REFLECTED); });
    return found;
  }

  return {
    reset,
    step(scene, at, enabled) {
      if (!enabled) return reset();
      if (!drawn) anything = hasReflected(scene);
      if (!anything) return; // the still picture of the sky stays in the paint

      const moved = drawnAt.distanceTo(at);
      if (moved > JUMP) drawn = 0;
      if (drawn >= 6 && moved < STEP) return;

      place(at);
      do draw(scene); while (drawn < 6);
      LIVE.uLive.value = 1;
    },
  };
}
