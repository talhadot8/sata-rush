// Runs hand tracking off the main thread so the picture stays smooth. Video never leaves the computer.
self.exports = {}; self.module = { exports: self.exports };
let lm = null;
onmessage = async e => {
  const d = e.data;
  if (d.init) {
    try {
      const b = d.init; importScripts(b + 'vision_bundle.js');
      const got = [0, 0], load = async (f, k) => { const r = await fetch(b + f + '.json'); if (!r.ok) throw new Error(f + ' ' + r.status); const parts = [], rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[k] += value.length; postMessage({ load: Math.min(1, (got[0] + got[1]) / 10425500) }); } const j = JSON.parse(await new Blob(parts).text()), t = atob(j.base64), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return [j.name, u]; };
      const buf = bundle(await Promise.all([load('hand_detector', 0), load('hand_landmarks_detector', 1)]));
      lm = await self.exports.HandLandmarker.createFromOptions({ wasmLoaderPath: b + 'vision_wasm_internal.js', wasmBinaryPath: b + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetBuffer: buf, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .3, minHandPresenceConfidence: .35, minTrackingConfidence: .35 });
      postMessage({ ready: true });
    } catch (x) { postMessage({ error: String(x && x.message || x) }); }
    return;
  }
  let out = null, w = null; try { const r = lm.detectForVideo(d.img, d.t); out = r.landmarks[0] || null; w = r.worldLandmarks[0] || null; } catch (x) { postMessage({ warn: String(x) }); } d.img.close();
  postMessage({ hand: out && out.map(p => [p.x, p.y]), world: w && w.map(p => [p.x, p.y, p.z]) });
};
// The tracker wants its two models as one bundle: an uncompressed zip, put together here.
function bundle(files) {
  const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; }), enc = new TextEncoder(), out = [], dir = []; let at = 0, dirSize = 0;
  const rec = (len, f) => { const u = new Uint8Array(len), d = new DataView(u.buffer); f((o, v) => d.setUint16(o, v, true), (o, v) => d.setUint32(o, v, true)); return u; };
  for (const [name, u] of files) { let c = ~0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); c = ~c >>> 0; const n = enc.encode(name);
    out.push(rec(30, (s, w) => { w(0, 0x04034b50); s(4, 20); s(12, 33); w(14, c); w(18, u.length); w(22, u.length); s(26, n.length); }), n, u);
    dir.push(rec(46, (s, w) => { w(0, 0x02014b50); s(4, 20); s(6, 20); s(14, 33); w(16, c); w(20, u.length); w(24, u.length); s(28, n.length); w(42, at); }), n); at += 30 + n.length + u.length; dirSize += 46 + n.length; }
  const end = rec(22, (s, w) => { w(0, 0x06054b50); s(8, files.length); s(10, files.length); w(12, dirSize); w(16, at); }), all = [...out, ...dir, end], r = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const a of all) { r.set(a, p); p += a.length; } return r;
}
