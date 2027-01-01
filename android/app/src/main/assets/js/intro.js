// The opening: lights come on in a dark studio, two close-ups, then the pack at full speed under the title.
import * as T from '../vendor/three/three.module.js';
import * as TR from './track.js';
const ease = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const CUTS = [0, 2, 3.2, 4.4, 6, 9.2]; // when each shot starts, and the end
export function intro({ hero, foes, studio, getWorld, camera, post, sound, root, inStudio, onEnd }) {
  let t = 0, shot = -1, on = false, s = 0; const look = new T.Vector3(), beat = (a, b) => ease(a, b, t), key = studio.userData.key, power = key.intensity, wide = () => innerWidth / innerHeight;
  const lights = v => { hero.mats['Paint 1'].userData.lit.value = v; hero.mats.Headlight.emissiveIntensity = 4.5 * v; hero.glows.forEach(g => { g.visible = v > .3; }); };
  const lens = f => { f *= wide() < 1 ? 1.7 : 1; if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } }, view = (p, l, f) => { camera.up.set(0, 1, 0); camera.position.set(...p); camera.lookAt(look.set(...l)); lens(f); };
  const road = (q, lat, up) => { const p = TR.at(q, lat); return [p.x, p.y + up, p.z]; }, drive = (car, q, lat, dt, u) => car.pose({ ...TR.at(q, lat), yaw: TR.yawAt(q), pitch: { slope: -Math.atan(TR.slopeAt(q)), body: 0 }, steer: 0, dSpin: u * dt / .384, brake: 0 });
  const end = () => { if (!on) return; on = false; removeEventListener('keydown', end); removeEventListener('pointerdown', end); lights(1); key.intensity = power; studio.environmentIntensity = 1; post.u.fade.value = 1; post.u.speed.value = 0; foes.forEach(f => { f.group.visible = false; }); delete root.dataset.title; inStudio(); onEnd(); };
  return { get on() { return on; }, end,
    start() { on = true; t = 0; shot = -1; root.dataset.screen = 'intro'; sound.start(); setTimeout(() => { if (on) { addEventListener('keydown', end); addEventListener('pointerdown', end); } }, 300); },
    step(dt) { t += dt; const n = CUTS.findLastIndex(c => t >= c); if (n >= 5) { end(); return false; } const fresh = n !== shot; shot = n; const k = (t - CUTS[n]) / (CUTS[n + 1] - CUTS[n]), W = getWorld(), track = n >= 3;
      if (fresh) { if (n === 3) { W.scene.add(hero.group); foes.forEach((f, i) => { f.group.visible = i < 3; }); s = -150; } sound.hit(n ? .5 : .2); }
      if (n === 4 && t > 6.7 && !root.dataset.title) { root.dataset.title = ''; sound.hit(1); }
      if (!track) { const flick = t < .55 ? 0 : t < .63 ? .9 : t < .74 ? .08 : t < .8 ? .7 : t < .9 ? .2 : 1; lights(flick); key.intensity = power * beat(.9, 1.9); studio.environmentIntensity = .04 + .96 * beat(.9, 1.7); hero.pose({ x: 0, y: 0, z: 0, yaw: 0, steer: n === 1 ? .34 - k * .3 : .1, dSpin: n ? dt * 26 : 0, brake: n === 2 && k > .35 ? 1 : 0 });
        if (n === 0) view([mix(1.25, .75, k), mix(.42, .62, k), mix(5.2, 4.3, k)], [.1, .62, 1.6], 38); else if (n === 1) view([mix(3.1, 2.7, k), .42, mix(2.7, 1.2, k)], [.9, .46, 1.35], 32); else view([mix(-2.3, -.9, k), mix(1.0, 1.35, k), -4.9], [0, .82, -1.4], 36); post.u.speed.value = 0; post.u.expo.value = 1.1; }
      else { const u = 78; s += u * dt; lights(1); drive(hero, s, 0, dt, u); drive(foes[0], s - 9 + t * .5, 3.4, dt, u); drive(foes[1], s - 15, -3.6, dt, u); drive(foes[2], s - 24, 2, dt, u);
        if (n === 3) { view(road(-78, -5.6, .55), road(s + 2, 0, .7), mix(50, 34, beat(4.4, 5.1))); post.u.speed.value = .05; } else { const d = mix(7.5, 5.6, k); view(road(s + d, mix(-2.4, -1.1, k), .62), road(s, 0, .72), 46); post.u.speed.value = .16; } post.u.expo.value = W.map.expo * 1.3; }
      const cut = n && k < 1 ? Math.min(1, (t - CUTS[n]) / .12) : 1; post.u.fade.value = Math.min(ease(.1, .5, t), .25 + .75 * cut) * (1 - ease(8.95, 9.2, t)); post.u.car.value.set(.5, .4, .32, .3); sound.drive(track ? 78 : n ? 20 + k * 20 : 6, n ? 1 : .2, 0, false, t > .8); return track ? 'world' : 'studio'; } };
}
