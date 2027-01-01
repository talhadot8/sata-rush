import {streetMaterial} from './street.js';
// Every surface texture is painted here at start-up, so there are no image files to load for them.
import * as T from '../vendor/three/three.module.js';
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const tex = (c, srgb = true, rep = true) => { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 12; return t; };
// Tileable value noise, several octaves, 0..1
export function noise(size, cells, oct, seed) {
  const out = new Float32Array(size * size); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++, cells *= 2, amp *= .55) {
    const r = rng(seed + o * 77), g = Float32Array.from({ length: cells * cells }, r); tot += amp;
    for (let y = 0; y < size; y++) { const fy = y / size * cells, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % cells;
      for (let x = 0; x < size; x++) { const fx = x / size * cells, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
        out[y * size + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy); } }
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot; return out;
}
export function road(wet) {
  const S = 2048, K = S / 1024, big = noise(S, 4, 5, 5), fine = noise(S, 160, 2, 15), c = canvas(S, S), r = canvas(S, S), g = c.getContext('2d'), h = r.getContext('2d'), a = g.createImageData(S, S), b = h.createImageData(S, S), R = rng(9);
  const wheel = x => Math.exp(-(((x - .36) / .06) ** 2)) + Math.exp(-(((x - .64) / .06) ** 2));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, n = R(), w = wheel(x / S), patch = big[i];
    let v = 58 + (n - .5) * 34 + (fine[i] - .5) * 40 + (patch - .5) * 46 - w * 13; if (n > .985) v += 46; if (n < .02) v -= 24;
    a.data[i * 4] = v * .98; a.data[i * 4 + 1] = v * .99; a.data[i * 4 + 2] = v * 1.05; a.data[i * 4 + 3] = 255;
    const q = 185 + (n - .5) * 60 - w * 46 - Math.max(0, patch - (wet ? .40 : wet === 0 ? .9 : .52)) * (wet ? 760 : 420); b.data[i * 4] = 0; b.data[i * 4 + 1] = Math.max(wet ? 26 : 58, Math.min(250, q)); b.data[i * 4 + 2] = 0; b.data[i * 4 + 3] = 255;
  }
  g.putImageData(a, 0, 0); h.putImageData(b, 0, 0);
  const worn = (x, w, y0, y1, al) => { for (let y = y0; y < y1; y += 2) for (let k = 0; k < w; k += 2) { if (R() < .12) continue; g.fillStyle = `rgba(226,228,232,${al * (.75 + R() * .25)})`; g.fillRect(x + k, y, 2, 2); h.fillStyle = 'rgba(0,120,0,.7)'; if (R() < .3) h.fillRect(x + k, y, 2, 2); } };
  worn(26 * K, 14 * K, 0, S, .92); worn(S - 40 * K, 14 * K, 0, S, .92); worn(S / 2 - 6 * K, 12 * K, 0, S * .42, .82);
  // tyre marks
  for (let k = 0; k < 7; k++) { let x = S * (.2 + R() * .6), y = R() * S; const L = S * (.12 + R() * .3), bend = (R() - .5) * 90 * K; for (const o of [0, 118 * K]) { g.strokeStyle = `rgba(12,12,15,${.05 + R() * .09})`; g.lineWidth = (13 + R() * 6) * K; g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + o, y + L * .6, x + o + bend, y + L); g.stroke(); } }
  g.strokeStyle = 'rgba(16,16,20,.5)'; g.lineWidth = 2.4 * K; for (let k = 0; k < 8; k++) { let x = R() * S, y = R() * S; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 18; j++) g.lineTo(x += (R() - .5) * 40 * K, y += R() * 26 * K); g.stroke(); }
  // The repair mask changes the surface relief separately from paint.
  const patch=streetMaterial('asphalt',1024);
  g.globalAlpha=.32;g.drawImage(patch.color,0,0,S,S);
  h.globalAlpha=.19;h.drawImage(patch.rough,0,0,S,S);
  return {map:tex(c),rough:tex(r,false),bump:tex(patch.height,false)};
}
export function grass(lush) {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), R = rng(4); g.fillStyle = lush ? '#33491c' : '#39401f'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 42000; i++) { const x = R() * S, y = R() * S, l = 6 + R() * 20, a = R() * 6.28, t = R();
    g.strokeStyle = t < (lush ? .88 : .62) ? `hsl(${74 + R() * 24} ${26 + R() * 20}% ${15 + R() * 17}%)` : t < .92 ? `hsl(${46 + R() * 14} ${26 + R() * 18}% ${28 + R() * 20}%)` : 'hsl(50 20% 12%)'; g.lineWidth = .8 + R() * 1.5;
    for (const ox of x < 26 ? [0, S] : x > S - 26 ? [0, -S] : [0]) for (const oy of y < 26 ? [0, S] : y > S - 26 ? [0, -S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); } }
  return tex(c);
}
export function tuft(dry, lush) {
  const c = canvas(256, 128), g = c.getContext('2d'), R = rng(8);
  for (let i = 0; i < 170; i++) { const x = 14 + R() * 228, h = 40 + R() * 84, b = (R() - .5) * 46; g.strokeStyle = R() < (dry ? .1 : lush ? .95 : .6) ? `hsl(${66 + R() * 24} 34% ${20 + R() * 20}%)` : `hsl(${44 + R() * 10} 38% ${36 + R() * 20}%)`; g.lineWidth = 1.2 + R() * 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 128 - h * .6, x + b, 128 - h); g.stroke(); }
  return tex(c, true, false);
}
export function concrete() {
  const S = 1024, a = noise(S, 5, 6, 21), b = noise(S, 3, 3, 88), c = canvas(S, S), r = canvas(S, S), g = c.getContext('2d'), h = r.getContext('2d'), p = g.createImageData(S, S), q = h.createImageData(S, S), R = rng(3);
  for (let i = 0; i < S * S; i++) { const v = 64 + (a[i] - .5) * 48 + (R() - .5) * 13; p.data.set([v * .98, v, v * 1.03, 255], i * 4); const w = 150 + (a[i] - .5) * 130 - Math.max(0, b[i] - .5) * 380; q.data.set([0, Math.max(45, Math.min(240, w)), 0, 255], i * 4); }
  g.putImageData(p, 0, 0); h.putImageData(q, 0, 0); g.strokeStyle = 'rgba(8,9,11,.75)'; g.lineWidth = 4; g.strokeRect(0, 0, S, S); g.lineWidth = 1.5; for (let k = 0; k < 9; k++) { let x = R() * S, y = R() * S, d = R() * 6; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 22; j++) { d += (R() - .5) * .8; g.lineTo(x += Math.cos(d) * 16, y += Math.sin(d) * 16); } g.stroke(); }
  // The repair mask changes the surface relief separately from paint.
  const patch=streetMaterial('asphalt',1024);
  g.globalAlpha=.32;g.drawImage(patch.color,0,0,S,S);
  h.globalAlpha=.19;h.drawImage(patch.rough,0,0,S,S);
  return {map:tex(c),rough:tex(r,false),bump:tex(patch.height,false)};
}
export function glow() { const c = canvas(128, 128), g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.25, 'rgba(255,255,255,.35)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); return tex(c, true, false); }
export function board(text, bg, fg) { const c = canvas(1024, 128), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 128); g.fillStyle = fg; g.shadowColor=fg; g.shadowBlur=15;
  g.fillRect(0,6,1024,3);g.fillRect(0,119,1024,3);g.font = 'italic 800 84px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 68); return tex(c, true, false); }

// Plain grounds: rippled sand, packed snow, city paving
export function sand() { const S = 1024, a = noise(S, 6, 5, 61), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), R = rng(12);
  for (let i = 0; i < S * S; i++) { const y = i / S | 0, v = .8 + (a[i] - .5) * .2 + Math.sin(y / S * 6.2832 * 26 + a[i] * 16) * .015 + (R() - .5) * .12; p.data.set([204 * v, 142 * v, 96 * v, 255], i * 4); } g.putImageData(p, 0, 0);
  for (let i = 0; i < 700; i++) { const v = 60 + R() * 70; g.fillStyle = `rgb(${v * 1.3},${v * .9},${v * .65})`; g.beginPath(); g.ellipse(R() * S, R() * S, 1 + R() * 4, 1 + R() * 3, R() * 3, 0, 7); g.fill(); } return tex(c); }
export function snow() { const S = 1024, a = noise(S, 5, 5, 71), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), R = rng(13); for (let i = 0; i < S * S; i++) { const v = 226 + (a[i] - .5) * 46 + (R() - .5) * 9 + (R() > .998 ? 26 : 0); p.data.set([v * .955, v * .98, Math.min(255, v * 1.02), 255], i * 4); } g.putImageData(p, 0, 0); return tex(c); }
export function paving() { const S = 1024, a = noise(S, 8, 5, 81), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), R = rng(14); for (let i = 0; i < S * S; i++) { const v = 88 + (a[i] - .5) * 60 + (R() - .5) * 14; p.data.set([v, v, v * 1.05, 255], i * 4); } g.putImageData(p, 0, 0); g.strokeStyle = 'rgba(12,13,18,.75)'; g.lineWidth = 3; for (let k = 0; k < 8; k++) { g.strokeRect(-2, k * 128, S + 4, 128); for (let j = 0; j < 8; j++) { g.beginPath(); g.moveTo(j * 128 + (k % 2) * 64, k * 128); g.lineTo(j * 128 + (k % 2) * 64, k * 128 + 128); g.stroke(); } } return tex(c); }
// A tower block face: 8 windows across, 16 up, each a small room with its own light, blinds and furniture.
// Returns wall colour, window light and roughness (glass is smooth).
export function facade(seed) { const W = 768, H = 1536, u = W / 8, c = canvas(W, H), e = canvas(W, H), r = canvas(W / 2, H / 2), g = c.getContext('2d'), h = e.getContext('2d'), q = r.getContext('2d'), R = rng(seed * 13 + 1), style = seed % 4;
  g.fillStyle = ['#2b2f3a', '#3a3230', '#23282f', '#3b3b40'][style]; g.fillRect(0, 0, W, H); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},.035)`; g.fillRect(R() * W, R() * H, 2 + R() * 14, 1 + R() * 3); }
  for (let y = 0; y <= 16; y++) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, y * u - 2, W, 4); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, y * u + 2, W, 3); } if (style % 2) for (let x = 0; x <= 8; x++) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x * u - 7, 0, 14, H); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x * u + 7, 0, 3, H); }
  h.fillStyle = '#000'; h.fillRect(0, 0, W, H); q.fillStyle = 'rgb(0,205,0)'; q.fillRect(0, 0, W, H);
  const warm = [[255, 190, 116], [255, 214, 160], [178, 205, 255], [255, 232, 200], [255, 170, 92], [214, 226, 255]], box = [[14, 16, 68, 62], [9, 12, 78, 70], [4, 14, 88, 66], [20, 12, 56, 72]][style];
  for (let y = 0; y < 16; y++) { const office = R() < .22, tone = warm[R() * 6 | 0]; for (let x = 0; x < 8; x++) { const X = x * u + box[0], Y = y * u + box[1], w = box[2], t = box[3]; const sky = g.createLinearGradient(X, Y, X + w * .4, Y + t); sky.addColorStop(0, '#1c2536'); sky.addColorStop(1, '#070a10'); g.fillStyle = sky; g.fillRect(X, Y, w, t); q.fillStyle = 'rgb(0,28,0)'; q.fillRect(X / 2, Y / 2, w / 2, t / 2);
    if (R() < (office ? .88 : .36)) { const k = office ? tone : warm[R() * 6 | 0], a = office ? .55 + R() * .2 : .16 + R() ** 1.6 * .75, rgb = m => `rgb(${k.map(v => Math.min(255, v * a * m) | 0)})`; const d = h.createLinearGradient(0, Y, 0, Y + t); d.addColorStop(0, rgb(1.25)); d.addColorStop(.3, rgb(.85)); d.addColorStop(1, rgb(.34)); h.fillStyle = d; h.fillRect(X, Y, w, t);
      h.fillStyle = rgb(.42); h.beginPath(); h.moveTo(X, Y); h.lineTo(X + w * .16, Y + t * .14); h.lineTo(X + w * .16, Y + t * .8); h.lineTo(X, Y + t); h.fill(); h.beginPath(); h.moveTo(X + w, Y); h.lineTo(X + w * .84, Y + t * .14); h.lineTo(X + w * .84, Y + t * .8); h.lineTo(X + w, Y + t); h.fill(); // side walls
      h.fillStyle = 'rgba(0,0,0,.55)'; for (let f = 0; f < 3; f++) if (R() < .6) { const fw = w * (.1 + R() * .22), fh = t * (.14 + R() * .3); h.fillRect(X + R() * (w - fw), Y + t - fh, fw, fh); }
      if (office) { h.fillStyle = 'rgba(255,255,255,.75)'; h.fillRect(X + w * .2, Y + t * .09, w * .22, 3); h.fillRect(X + w * .58, Y + t * .09, w * .22, 3); } const b = R(); if (b < .3) { h.fillStyle = `rgba(${k.map(v => v * .32 | 0)},.9)`; h.fillRect(X, Y, w, t * (.15 + R() * .55)); } else if (b < .5) { h.fillStyle = `rgba(${k.map(v => v * .4 | 0)},.85)`; h.fillRect(X, Y, w * .2, t); h.fillRect(X + w * .8, Y, w * .2, t); } }
    for (const z of [g, h]) { z.fillStyle = z === g ? '#0d0f14' : '#000'; z.fillRect(X + w / 2 - 1.5, Y, 3, t); if (style !== 2) z.fillRect(X, Y + t * .36, w, 2.5); } g.strokeStyle = 'rgba(150,160,180,.22)'; g.lineWidth = 2.5; g.strokeRect(X, Y, w, t); } }
  return { map: tex(c), glow: tex(e), rough: tex(r, false) }; }
export function waves() { const S = 256, a = noise(S, 6, 5, 91), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, dx = a[y * S + (x + 1) % S] - a[y * S + (x + S - 1) % S], dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x]; p.data.set([128 - dx * 1500, 128 - dy * 1500, 235, 255], i * 4); } g.putImageData(p, 0, 0); return tex(c, false); }
