// The shape and colour of the land: one height function and one colour function that every part of the scenery asks.
import * as TR from '../track.js';
import { noise } from '../textures.js';
import { SUN } from '../sky.js';

const SIZE = 256, WRAP = SIZE - 1, lattice = noise(SIZE, 8, 1, 31);

function valueNoise(x, z) {
  const left = Math.floor(x), top = Math.floor(z), u = x - left, v = z - top;
  const row = (top & WRAP) * SIZE, below = ((top + 1) & WRAP) * SIZE, i = left & WRAP, next = (left + 1) & WRAP;
  return (lattice[row + i] * (1 - u) + lattice[row + next] * u) * (1 - v) + (lattice[below + i] * (1 - u) + lattice[below + next] * u) * v;
}

export const fbm = (x, z) => valueNoise(x, z) * .55 + valueNoise(x * 2.1 + 40, z * 2.1) * .28 + valueNoise(x * 4.3, z * 4.3 + 90) * .17;

export const smooth = (from, to, value) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const CLIFFS = [[.55, 34], [.60, 40], [.68, 46]];

// Everything groundAt needs from locate() is the nearest sample (i) and the distance to it (d).
export function groundAt(x, z, near = TR.locate(x, z)) {
  const { hills: [swell, lift, peak], mesa, sea } = TR.map, road = TR.Y[near.i], out = Math.hypot(x, z);

  let hills = fbm(x * .06, z * .06) * swell + lift;
  const mountains = smooth(700, 1900, out);
  if (mountains > 0) {
    const sunward = smooth(.55, .95, (x * SUN.x + z * SUN.z) / (out + 1));
    hills += mountains * (60 * Math.min(1, peak / 200) + fbm(x * .025 + 9, z * .025) * peak * (1 - .75 * sunward));
  }

  if (mesa && near.d > 90) {
    const plateau = fbm(x * .07 + 30, z * .07 + 8), clear = smooth(90, 190, near.d);
    for (const [edge, height] of CLIFFS) hills += height * smooth(edge, edge + .022, plateau) * clear;
  }

  const shoulder = road - .75 * (1 - smooth(18, 27, near.d)) - smooth(24, 60, near.d) * .4;
  const land = shoulder + (hills - road) * smooth(30, 170, near.d);
  if (!sea) return land;

  const wet = smooth(sea - 12, sea + 26, z + Math.sin(x * .012) * 10);
  return land * (1 - wet) - 7 * wet;
}

// Light and dark patches of the plain ground, as a colour that multiplies the texture.
export function patches(x, z) {
  const kind = TR.map.ground;
  if (kind === 'snow') return grey(.9 + fbm(x * .3, z * .3) * .2);
  if (kind !== 'grass') return grey(.8 + fbm(x * .3, z * .3) * .4);

  const light = .62 + fbm(x * .35, z * .35) * .75, dry = fbm(x * .12 + 50, z * .12);
  return [light * (1 + dry * .28), light, light * (.92 - dry * .2)];
}

const grey = v => [v, v, v];
const blend = (from, to, t) => from.map((v, i) => v * (1 - t) + t * to[i]);

// Ground colour with rock on the steep faces and sand by the water.
export function landColor(x, z, y, near) {
  const { mesa, snow, sea } = TR.map, step = 5, plain = patches(x, z);
  const steep = smooth(.45, 1.1, Math.hypot(groundAt(x + step, z, near) - y, groundAt(x, z + step, near) - y) / step);

  if (mesa) {
    const band = .5 + .5 * Math.sin(y * .55 + fbm(x * .2, z * .2) * 5);
    return blend(plain, [.86 + band * .2, .50 + band * .2, .36 + band * .16], steep);
  }

  if (snow) return blend(plain, [.30, .31, .36], steep * .75);
  if (sea && near.d > 24) return blend(plain, [2.5, 1.75, 2.6], smooth(2.4, .3, y));
  return blend(plain, [.7, .55, .5], steep * .5);
}
