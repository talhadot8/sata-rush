// Webcam + hand landmarks turned into steering, gas and brake.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const LINKS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// How far a finger reaches out from its knuckle, in palm lengths. Reaching towards the camera counts,
// reaching away does not: from behind a closed hand, that is what folded fingers look like.
const reach = (w, k, tip, palm) => Math.hypot(w[tip][0] - w[k][0], w[tip][1] - w[k][1], Math.max(0, w[k][2] - w[tip][2])) / palm;
// p = landmarks in the camera picture, w = the same points in 3D. Everything is relative to the hand's own size, so it suits any hand.
// Directions come out as the player sees them: +x is their right, +y is up, +z is towards the camera.
export function measure(p, w) {
  const palm = dist(w[0], w[9]), dir = (a, b) => { const v = [w[a][0] - w[b][0], w[a][1] - w[b][1], w[a][2] - w[b][2]], l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const [ix, iy, iz] = dir(5, 8);
  const thumb = +(dir(2,4)[1] > .56 && w[3][1]>w[4][1] && w[5][1]-w[4][1]>.23*palm && dist(w[2],w[4])>.47*palm);
  return { thumb, center:1-2*p[9][0], index: reach(w, 5, 8, palm), rest: (reach(w, 9, 12, palm) + reach(w, 13, 16, palm) + reach(w, 17, 20, palm)) / 3, ix, iy, iz };
}
const side = (v, from, to) => Math.sign(v) * clamp((Math.abs(v) - from) / (to - from), 0, 1);
// One finger drives: up (or at the camera) = go, tilted to a side = go and turn that way, down = back up.
// A closed hand backs up too. Both brake first: the game turns the brake into reverse once the car has stopped.
export function control(m, sens = 1) {
  if(m.thumbUp) return {steer:side(m.center,.09,.09+.48/sens),gas:.72,brake:0,pose:'drift',handbrake:true};
  if (m.point && !m.down) { // a finger at the camera wanders more than one held up, so it gets a wider middle
    const up = clamp((m.iy - .2) / .5, 0, 1), from = .38 - .17 * up, steer = side(m.ix, from, from + (.42 + .08 * up) / sens);
    return { steer, gas: 1 - Math.abs(steer) * .35, brake: 0, pose: Math.abs(steer) > .15 ? 'turn' : 'go' };
  }
  if (m.point || m.closed) return { steer: 0, gas: 0, brake: 1, pose: 'brake' };
  return { steer: 0, gas: 0, brake: 0, pose: 'open' };
}
export class Hand {
  constructor(base) { this.base = base; this.state = 'off'; this.sens = 1; this.seen = 0; this.lost = 9; this.fps = 0; this.load = 0; }
  prepare() { // 24 MB, so only once the player picks hand control
    if (this.ready) return this.ready;
    return this.ready = new Promise((ok, no) => { let w; try { w = this.w = new Worker(new URL('hand-worker.js', this.base)); } catch (e) { return no(e); }
      w.onerror = e => { this.ready = null; no(new Error(e.message || 'worker')); };
      w.onmessage = e => { const d = e.data; if (d.load) this.load = d.load; else if (d.ready) ok(); else if (d.error) { this.ready = null; no(new Error(d.error)); } else if ('hand' in d) this.got(d.hand, d.world); };
      w.postMessage({ init: new URL('../vendor/mediapipe/', this.base).href }); });
  }
  async camera(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NotFoundError' });
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' }, audio: false });
    this.stream.getVideoTracks()[0].addEventListener('ended', () => { this.state = 'off'; this.onlost?.(); });
    this.video = video; video.srcObject = this.stream; await video.play(); this.state = 'on'; this.busy = false; this.vt = -1; this.m = null;
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.state = 'off'; this.m = null; }
  async pump() {
    const v = this.video; if (this.state !== 'on' || this.busy || v.readyState < 2 || v.currentTime === this.vt) return; this.vt = v.currentTime; this.busy = true;
    try { const h = Math.round(384 * v.videoHeight / v.videoWidth); const img = await createImageBitmap(v, { resizeWidth: 384, resizeHeight: h }); this.t = Math.max((this.t || 0) + 1, Math.round(performance.now())); this.w.postMessage({ img, t: this.t }, [img]); } catch { this.busy = false; }
  }
  got(p, w) {
    this.busy = false; const now = performance.now(), dt = clamp((now - (this.last || now - 33)) / 1000, .005, .2); this.last = now; this.fps += (1 / dt - this.fps) * .1; this.raw = p;
    if (!p || !w) return; const q = measure(p, w), fresh = !this.m || this.lost > .5, m = this.m ??= { ...q };
    const k = fresh ? 1 : 1 - Math.exp(-dt * 15); for (const f in q) m[f] += (q[f] - m[f]) * k;
    m.thumbUp = m.thumb>(m.thumbUp?.36:.62) && m.index<.59 && m.rest<.57;
    m.point = m.index > (m.point ? .5 : .6) && m.index - m.rest > (m.point ? .1 : .18); m.closed = !m.point && m.rest < (m.closed ? .56 : .48); m.down = m.point && m.iy < (m.down ? -.4 : -.55); this.lost = 0;
  }
  tick(dt) { this.lost += dt; this.pump(); return !!this.m && this.lost < .8; }
  command() { return control(this.m, this.sens); }
  draw(cv) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, v = this.video; g.save(); g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H); if (v && v.readyState >= 2) { g.translate(W, 0); g.scale(-1, 1); g.globalAlpha = .75; g.drawImage(v, 0, 0, W, H); } g.restore();
    if (!this.raw || this.lost > .45) return; const c = this.command(), col = { drift: '#ffb140', go: '#3ddc84', brake: '#ff4a3d', turn: '#35b6ff', open: '#c9d2e0' }[c.pose], P = this.raw.map(p => [(1 - p[0]) * W, p[1] * H]), k = W / 320;
    g.strokeStyle = col; g.lineWidth = 3.5 * k; g.lineCap = g.lineJoin = 'round'; for (const l of LINKS) { g.beginPath(); l.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](...P[i])); g.stroke(); }
    if (!this.m.point) return; g.strokeStyle = g.fillStyle = '#fff'; const [x, y] = P[8], flat = Math.hypot(this.m.ix, this.m.iy);
    if (c.pose === 'go' && flat < .6) { g.beginPath(); g.arc(x, y, 7 * k, 0, 7); g.fill(); g.lineWidth = 3 * k; g.beginPath(); g.arc(x, y, 15 * k, 0, 7); g.stroke(); return; } // at the camera
    const a = c.pose === 'brake' ? Math.PI / 2 : c.pose === 'go' ? -Math.PI / 2 : Math.atan2(-Math.max(this.m.iy, 0), this.m.ix), L = 38 * k, h = 16 * k; // an arrow the way the car goes
    g.save(); g.translate(x, y); g.rotate(a); g.lineWidth = 5 * k; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.moveTo(L - h * .75, -h * .75); g.lineTo(L, 0); g.lineTo(L - h * .75, h * .75); g.stroke(); g.restore();
  }
}
