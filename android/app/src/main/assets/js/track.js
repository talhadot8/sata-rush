// The circuit: a closed spline sampled every ~3 m, plus everything that asks "where am I on it".
import * as T from '../vendor/three/three.module.js';
export const HALF = 7, WALL = 11.6;
export let map, LEN, N, STEP, X, Z, Y, TX, TZ, K, VMAX, YAW;
// A path is { length, point(distance) -> [x, z, tangentX, tangentZ] }.
function flowing(pts) {
  const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], 0, p[1])), true, 'centripetal'), v = new T.Vector3(); c.arcLengthDivisions = 3000; const length = c.getLength();
  return { length, point(s) { const u = (s / length) % 1; c.getPointAt(u, v); const x = v.x, z = v.z; c.getTangentAt(u, v); return [x, z, v.x, v.z]; } };
}
function cornered(poly) {
  const n = poly.length, seg = []; let length = 0;
  const corner = poly.map(([x, z, r], i) => { const p = poly[(i + n - 1) % n], q = poly[(i + 1) % n], la = Math.hypot(x - p[0], z - p[1]), lb = Math.hypot(q[0] - x, q[1] - z), a = [(x - p[0]) / la, (z - p[1]) / la], b = [(q[0] - x) / lb, (q[1] - z) / lb], turn = Math.atan2(a[1] * b[0] - a[0] * b[1], a[0] * b[0] + a[1] * b[1]), t = r * Math.tan(Math.abs(turn) / 2); return { x, z, r, a, b, turn, t }; });
  const add = (len, f) => { if (len > 0) { seg.push([length, len, f]); length += len; } };
  corner.forEach((c, i) => { const d = corner[(i + 1) % n], sx = c.x + c.b[0] * c.t, sz = c.z + c.b[1] * c.t; const L = Math.hypot(d.x - c.x, d.z - c.z) - c.t - d.t; if (L < 0) throw new Error('corners overlap at ' + i); add(L, s => [sx + c.b[0] * s, sz + c.b[1] * s, ...c.b]);
    const y0 = Math.atan2(d.a[0], d.a[1]), sg = Math.sign(d.turn), ex = d.x - d.a[0] * d.t, ez = d.z - d.a[1] * d.t; // yaw grows to the left
    add(Math.abs(d.turn) * d.r, s => { const y = y0 + sg * s / d.r; return [ex + sg * d.r * (Math.cos(y0) - Math.cos(y)), ez + sg * d.r * (Math.sin(y) - Math.sin(y0)), Math.sin(y), Math.cos(y)]; }); });
  return { length, point(s) { s = ((s % length) + length) % length; let k = seg.length - 1; while (seg[k][0] > s) k--; return seg[k][2](s - seg[k][0]); } };
}
// Switch to another circuit. Everything below reads these arrays.
export function setMap(m) {
  const path = m.line ? flowing(m.line) : cornered(m.poly); map = m; LEN = path.length; N = Math.round(LEN / 3); STEP = LEN / N;
  [X, Z, Y, TX, TZ, K, VMAX, YAW] = Array.from({ length: 8 }, () => new Float32Array(N));
  for (let i = 0; i < N; i++) { const [x, z, tx, tz] = path.point(i * STEP + m.start); X[i] = x; Z[i] = z; TX[i] = tx; TZ[i] = tz; YAW[i] = Math.atan2(tx, tz); Y[i] = m.height(i / N * Math.PI * 2); }
  const raw = Float32Array.from(YAW, (y, i) => wrapA(YAW[idx(i + 1)] - YAW[idx(i - 1)]) / (2 * STEP)), w = m.line ? 3 : 5;
  for (let i = 0; i < N; i++) { let s = 0; for (let j = -w; j <= w; j++) s += raw[idx(i + j)]; K[i] = s / (2 * w + 1); }
  // Fastest sensible speed at each point: grip limit in the corner, then braking distance backwards.
  const g = 12.5 * (m.grip || 1);
  for (let i = 0; i < N; i++) VMAX[i] = Math.min(88, Math.sqrt(g / Math.max(Math.abs(K[i]), 1e-4)));
  for (let n = 2 * N; n > 0; n--) { const i = idx(n), j = idx(n + 1); VMAX[i] = Math.min(VMAX[i], Math.sqrt(VMAX[j] ** 2 + 2 * 8.5 * (m.grip || 1) * STEP)); }
}
export const wrapA = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const idx = i => ((i % N) + N) % N;
const lerp = (A, s) => { const f = (((s / STEP) % N) + N) % N, i = Math.floor(f), t = f - i; return A[i] * (1 - t) + A[(i + 1) % N] * t; };
export const heightAt = s => lerp(Y, s), curvAt = s => lerp(K, s), vmaxAt = s => lerp(VMAX, s);
export const slopeAt = s => (heightAt(s + 2) - heightAt(s - 2)) / 4;
export const yawAt = s => { const f = (((s / STEP) % N) + N) % N, i = Math.floor(f), t = f - i; return YAW[i] + wrapA(YAW[(i + 1) % N] - YAW[i]) * t; };
// World point at distance s, lat metres to the right of the centre line.
export function at(s, lat, out = {}) {
  const tx = lerp(TX, s), tz = lerp(TZ, s);
  out.x = lerp(X, s) - tz * lat; out.z = lerp(Z, s) + tx * lat; out.y = heightAt(s); return out;
}
// Closest place on the track. hint = sample index from last time (-1 searches everything).
export function locate(x, z, hint = -1) {
  let best = 1e18, b = 0;
  const from = hint < 0 ? 0 : hint - 14, to = hint < 0 ? N : hint + 15;
  for (let n = from; n < to; n++) { const i = idx(n), d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < best) { best = d; b = i; } }
  const dx = x - X[b], dz = z - Z[b], along = dx * TX[b] + dz * TZ[b];
  return { i: b, s: b * STEP + along, lat: -dx * TZ[b] + dz * TX[b], d: Math.sqrt(best) };
}
