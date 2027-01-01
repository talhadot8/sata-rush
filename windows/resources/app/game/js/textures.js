import {shopAtlas,streetMaterial} from './street.js';
// Every surface texture is painted here at start-up, so there are no image files to load for them.
import * as T from 'three';
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const tex = (c, srgb = true, rep = true) => { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 12; return t; };
// Circuits share most of their surfaces, so each is painted once and kept. A world that closes frees the copies on the
// graphics card; Three.js uploads them again when the next world uses them.
const painted = new Map();
const once = (name, paint) => (...options) => {
  const key = name + options.map(String).join();
  if (!painted.has(key)) painted.set(key, paint(...options));
  return painted.get(key);
};

// The first numbers of rng(seed) in one list, and a generator that goes on after them.
function grain(count, seed) {
  const values = new Float32Array(count), step = 0x6D2B79F5;
  let s = seed | 0;

  for (let i = 0; i < count; i++) {
    s = s + step | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    values[i] = ((t ^ t >>> 14) >>> 0) / 4294967296;
  }

  return [values, rng(s)];
}

// Tileable value noise, several octaves, 0..1
export function noise(size, cells, octaves, seed) {
  const out = new Float32Array(size * size), left = new Uint16Array(size), right = new Uint16Array(size), blend = new Float32Array(size);
  let strength = 1, total = 0;

  for (let octave = 0; octave < octaves; octave++, cells *= 2, strength *= .55) {
    const lattice = Float32Array.from({ length: cells * cells }, rng(seed + octave * 77)), line = new Float32Array(cells);
    total += strength;

    for (let x = 0; x < size; x++) {
      const at = x / size * cells, cell = at | 0, t = at - cell;
      left[x] = cell;
      right[x] = (cell + 1) % cells;
      blend[x] = t * t * (3 - 2 * t);
    }

    for (let y = 0; y < size; y++) {
      const at = y / size * cells, cell = at | 0, t = at - cell, down = t * t * (3 - 2 * t), above = cell * cells, below = (cell + 1) % cells * cells, row = y * size;
      for (let c = 0; c < cells; c++) line[c] = (lattice[above + c] + (lattice[below + c] - lattice[above + c]) * down) * strength;
      for (let x = 0; x < size; x++) out[row + x] += line[left[x]] + (line[right[x]] - line[left[x]]) * blend[x];
    }
  }

  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const ROAD = 2048, ROAD_SCALE = ROAD / 1024;
const roadPatches = once('road patches', () => noise(ROAD, 4, 5, 5));
const asphalt = once('asphalt', () => streetMaterial('asphalt', 1024));
// How much traffic has polished each column of the road: two wheel tracks.
const roadWear = once('road wear', () => Float32Array.from({ length: ROAD }, (_, x) => Math.exp(-(((x / ROAD - .36) / .06) ** 2)) + Math.exp(-(((x / ROAD - .64) / .06) ** 2))));

// Worn white lines in squares of two pixels. paint(first pixel, opacity, also rubbed smooth).
function wornLines(R, paint) {
  for (const [left, width, bottom] of [[26, 14, ROAD], [ROAD / ROAD_SCALE - 40, 14, ROAD], [ROAD / ROAD_SCALE / 2 - 6, 12, ROAD * .42]]) {
    for (let y = 0; y < bottom; y += 2) {
      for (let x = 0; x < width * ROAD_SCALE; x += 2) {
        if (R() < .12) continue;
        paint(y * ROAD + left * ROAD_SCALE + x, .75 + R() * .25, R() < .3);
      }
    }
  }
}

function cover(data, first, color, opacity) {
  for (const pixel of [first, first + 1, first + ROAD, first + ROAD + 1]) for (let k = 0; k < 3; k++) data[pixel * 4 + k] += (color[k] - data[pixel * 4 + k]) * opacity;
}

const roadColor = once('road color', () => {
  const c = canvas(ROAD, ROAD), g = c.getContext('2d'), image = g.createImageData(ROAD, ROAD), { data } = image, [speckle, R] = grain(ROAD * ROAD, 9);
  const patches = roadPatches(), fine = noise(ROAD, 160, 2, 15), wear = roadWear();

  // 1. Grain, patches and wheel tracks
  for (let i = 0; i < ROAD * ROAD; i++) {
    const n = speckle[i];
    let v = 58 + (n - .5) * 34 + (fine[i] - .5) * 40 + (patches[i] - .5) * 46 - wear[i % ROAD] * 13;
    if (n > .985) v += 46;
    if (n < .02) v -= 24;
    data[i * 4] = v * .98;
    data[i * 4 + 1] = v * .99;
    data[i * 4 + 2] = v * 1.05;
    data[i * 4 + 3] = 255;
  }

  // 2. Lines
  const white = [226, 228, 232];
  wornLines(R, (first, opacity) => cover(data, first, white, opacity * (first % ROAD < ROAD * .4 || first % ROAD > ROAD * .6 ? .92 : .82)));
  g.putImageData(image, 0, 0);

  // 3. Tyre marks and cracks
  for (let k = 0; k < 7; k++) {
    const x = ROAD * (.2 + R() * .6), y = R() * ROAD, length = ROAD * (.12 + R() * .3), bend = (R() - .5) * 90 * ROAD_SCALE;
    for (const o of [0, 118 * ROAD_SCALE]) {
      g.strokeStyle = `rgba(12,12,15,${.05 + R() * .09})`;
      g.lineWidth = (13 + R() * 6) * ROAD_SCALE;
      g.beginPath();
      g.moveTo(x + o, y);
      g.quadraticCurveTo(x + o, y + length * .6, x + o + bend, y + length);
      g.stroke();
    }
  }

  g.strokeStyle = 'rgba(16,16,20,.5)';
  g.lineWidth = 2.4 * ROAD_SCALE;
  for (let k = 0; k < 8; k++) {
    let x = R() * ROAD, y = R() * ROAD;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 18; j++) g.lineTo(x += (R() - .5) * 40 * ROAD_SCALE, y += R() * 26 * ROAD_SCALE);
    g.stroke();
  }

  // 4. Repairs
  g.globalAlpha = .32;
  g.drawImage(asphalt().color, 0, 0, ROAD, ROAD);
  return tex(c);
});

// Dry patches are rough and wet ones mirror; wet: 1 rain, 0 dusty, undefined normal.
const roadRoughness = once('road roughness', wet => {
  const c = canvas(ROAD, ROAD), g = c.getContext('2d'), image = g.createImageData(ROAD, ROAD), { data } = image, [speckle, R] = grain(ROAD * ROAD, 9);
  const patches = roadPatches(), wear = roadWear(), dry = wet ? .40 : wet === 0 ? .9 : .52, gloss = wet ? 760 : 420, least = wet ? 26 : 58;

  for (let i = 0; i < ROAD * ROAD; i++) {
    const q = 185 + (speckle[i] - .5) * 60 - wear[i % ROAD] * 46 - Math.max(0, patches[i] - dry) * gloss;
    data[i * 4 + 1] = Math.max(least, Math.min(250, q));
    data[i * 4 + 3] = 255;
  }

  const rubbed = [0, 120, 0];
  wornLines(R, (first, _, smooth) => { if (smooth) cover(data, first, rubbed, .7); });
  g.putImageData(image, 0, 0);
  g.globalAlpha = .19;
  g.drawImage(asphalt().rough, 0, 0, ROAD, ROAD);
  return tex(c, false);
});

// The repair mask changes the surface relief separately from paint.
const roadRelief = once('road relief', () => tex(asphalt().height, false));

export const road = wet => ({ map: roadColor(), rough: roadRoughness(wet), bump: roadRelief() });

// Brick or dirt with its relief and roughness.
export const street = once('street', kind => {
  const { color, rough, height } = streetMaterial(kind);
  return { map: tex(color), roughnessMap: tex(rough, false), bumpMap: tex(height, false) };
});
export const shopSigns = once('shop signs', () => tex(shopAtlas(), true, false));

// Several boards on one texture, from top to bottom.
export function boards(list) {
  const c = canvas(1024, 128 * list.length), g = c.getContext('2d');
  list.forEach((look, row) => g.drawImage(board(...look).image, 0, row * 128));
  return tex(c, true, false);
}
export const grass = once('grass', (lush) => {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), R = rng(4); g.fillStyle = lush ? '#33491c' : '#39401f'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 42000; i++) { const x = R() * S, y = R() * S, l = 6 + R() * 20, a = R() * 6.28, t = R();
    g.strokeStyle = t < (lush ? .88 : .62) ? `hsl(${74 + R() * 24} ${26 + R() * 20}% ${15 + R() * 17}%)` : t < .92 ? `hsl(${46 + R() * 14} ${26 + R() * 18}% ${28 + R() * 20}%)` : 'hsl(50 20% 12%)'; g.lineWidth = .8 + R() * 1.5;
    for (const ox of x < 26 ? [0, S] : x > S - 26 ? [0, -S] : [0]) for (const oy of y < 26 ? [0, S] : y > S - 26 ? [0, -S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); } }
  return tex(c);
});
export const tuft = once('tuft', (dry, lush) => {
  const c = canvas(256, 128), g = c.getContext('2d'), R = rng(8);
  for (let i = 0; i < 170; i++) { const x = 14 + R() * 228, h = 40 + R() * 84, b = (R() - .5) * 46; g.strokeStyle = R() < (dry ? .1 : lush ? .95 : .6) ? `hsl(${66 + R() * 24} 34% ${20 + R() * 20}%)` : `hsl(${44 + R() * 10} 38% ${36 + R() * 20}%)`; g.lineWidth = 1.2 + R() * 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 128 - h * .6, x + b, 128 - h); g.stroke(); }
  return tex(c, true, false);
});
export function concrete() {
  const S = 1024, a = noise(S, 5, 6, 21), b = noise(S, 3, 3, 88), c = canvas(S, S), r = canvas(S, S), g = c.getContext('2d'), h = r.getContext('2d'), p = g.createImageData(S, S), q = h.createImageData(S, S), R = rng(3);
  for (let i = 0; i < S * S; i++) { const v = 64 + (a[i] - .5) * 48 + (R() - .5) * 13; p.data.set([v * .98, v, v * 1.03, 255], i * 4); const w = 150 + (a[i] - .5) * 130 - Math.max(0, b[i] - .5) * 380; q.data.set([0, Math.max(45, Math.min(240, w)), 0, 255], i * 4); }
  g.putImageData(p, 0, 0); h.putImageData(q, 0, 0); g.strokeStyle = 'rgba(8,9,11,.75)'; g.lineWidth = 4; g.strokeRect(0, 0, S, S); g.lineWidth = 1.5; for (let k = 0; k < 9; k++) { let x = R() * S, y = R() * S, d = R() * 6; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 22; j++) { d += (R() - .5) * .8; g.lineTo(x += Math.cos(d) * 16, y += Math.sin(d) * 16); } g.stroke(); }
  // The repair mask changes the surface relief separately from paint.
  const patch=asphalt();
  g.globalAlpha=.32;g.drawImage(patch.color,0,0,S,S);
  h.globalAlpha=.19;h.drawImage(patch.rough,0,0,S,S);
  return {map:tex(c),rough:tex(r,false),bump:tex(patch.height,false)};
}
export const glow = once('glow', () => { const c = canvas(128, 128), g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.25, 'rgba(255,255,255,.35)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); return tex(c, true, false); });
export function board(text, bg, fg) { const c = canvas(1024, 128), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 128); g.fillStyle = fg; g.shadowColor=fg; g.shadowBlur=15;
  g.fillRect(0,6,1024,3);g.fillRect(0,119,1024,3);g.font = 'italic 800 84px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 68); return tex(c, true, false); }

function dot(data, i, red, green, blue) {
  data[i * 4] = red;
  data[i * 4 + 1] = green;
  data[i * 4 + 2] = blue;
  data[i * 4 + 3] = 255;
}

// Plain grounds: rippled sand, packed snow, city paving
export const sand = once('sand', () => { const S = 1024, a = noise(S, 6, 5, 61), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), [n, R] = grain(S * S, 12);
  for (let i = 0; i < S * S; i++) { const y = i / S | 0, v = .8 + (a[i] - .5) * .2 + Math.sin(y / S * 6.2832 * 26 + a[i] * 16) * .015 + (n[i] - .5) * .12; dot(p.data, i, 204 * v, 142 * v, 96 * v); } g.putImageData(p, 0, 0);
  for (let i = 0; i < 700; i++) { const v = 60 + R() * 70; g.fillStyle = `rgb(${v * 1.3},${v * .9},${v * .65})`; g.beginPath(); g.ellipse(R() * S, R() * S, 1 + R() * 4, 1 + R() * 3, R() * 3, 0, 7); g.fill(); } return tex(c); });
export const snow = once('snow', () => { const S = 1024, a = noise(S, 5, 5, 71), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), R = rng(13); for (let i = 0; i < S * S; i++) { const v = 226 + (a[i] - .5) * 46 + (R() - .5) * 9 + (R() > .998 ? 26 : 0); dot(p.data, i, v * .955, v * .98, v * 1.02); } g.putImageData(p, 0, 0); return tex(c); });
export const paving = once('paving', () => { const S = 1024, a = noise(S, 8, 5, 81), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S), R = rng(14); for (let i = 0; i < S * S; i++) { const v = 88 + (a[i] - .5) * 60 + (R() - .5) * 14; dot(p.data, i, v, v, v * 1.05); } g.putImageData(p, 0, 0); g.strokeStyle = 'rgba(12,13,18,.75)'; g.lineWidth = 3; for (let k = 0; k < 8; k++) { g.strokeRect(-2, k * 128, S + 4, 128); for (let j = 0; j < 8; j++) { g.beginPath(); g.moveTo(j * 128 + (k % 2) * 64, k * 128); g.lineTo(j * 128 + (k % 2) * 64, k * 128 + 128); g.stroke(); } } return tex(c); });
// A tower block face: 8 windows across, 16 up, each a small room with its own light, blinds and furniture.
// Returns wall colour, window light and roughness (glass is smooth).
export const facade = once('facade', (seed) => { const W = 768, H = 1536, u = W / 8, c = canvas(W, H), e = canvas(W, H), r = canvas(W / 2, H / 2), g = c.getContext('2d'), h = e.getContext('2d'), q = r.getContext('2d'), R = rng(seed * 13 + 1), style = seed % 4;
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
  return { map: tex(c), glow: tex(e), rough: tex(r, false) }; });
export const waves = once('waves', () => { const S = 256, a = noise(S, 6, 5, 91), c = canvas(S, S), g = c.getContext('2d'), p = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, dx = a[y * S + (x + 1) % S] - a[y * S + (x + S - 1) % S], dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x]; p.data.set([128 - dx * 1500, 128 - dy * 1500, 235, 255], i * 4); } g.putImageData(p, 0, 0); return tex(c, false); });
