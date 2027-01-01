// The start: line, gantry, grandstand with its crowd, pit building, and the advertising boards around the lap.
import * as T from 'three';
import * as TR from '../track.js';
import * as TX from '../textures.js';
import { lit, painted } from './paint.js';
import { join, placed, stamp } from './shapes.js';

const ROWS = 9, SEATS = 120, SHIRTS = [0x2b67b8, 0xe6e6ea, 0x1c1f26, 0x8b2f35, 0xc79a5b, 0x54616f, 0x0f7fd0];
const WARM_WINDOW = [2.1, 1.5, .85], COLD_WINDOW = [.5, .8, 1.5], STRIP = [.2, 1.7, 5];

const dark = geometry => painted(geometry, 0x22262d, .45, .6);
const seat = geometry => painted(geometry, 0x474d58, .85);

export function addPaddock(site) {
  const { M, paint, light, scene, castSolid } = site, start = placed(TR.at(0, 0), TR.yawAt(0)), standSide = M.flip ? 1 : -1;
  const solid = [], bright = [];
  const block = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(start);

  // 1. Gantry with two light strips
  solid.push(dark(block(.6, 8.4, .6, 12.6, 4, 0)), dark(block(.6, 8.4, .6, -12.6, 4, 0)), dark(block(26, 1.7, .5, 0, 7.4, 0)));
  for (const y of [6.5, 8.3]) bright.push(lit(block(26, .09, .1, 0, y, -.3), STRIP));

  // 2. Grandstand
  for (let r = 0; r < ROWS; r++) solid.push(seat(block(1.3, .6 + r * .62, 96, standSide * (18 + r * 1.3), (.6 + r * .62) / 2 - .6, -36)));
  solid.push(dark(block(15, .22, 100, 24 * standSide, 11.2, -36)));
  for (let k = 0; k < 7; k++) solid.push(dark(block(.3, 12, .3, 30.4 * standSide, 5, -84 + k * 16)));

  // 3. Pit building
  if (M.pit) {
    solid.push(dark(block(10, 7.5, 90, 24, 3, -34)), dark(block(12, .3, 92, 23.4, 6.9, -34)));
    for (let k = 0; k < 14; k++) {
      bright.push(lit(block(.1, 2.7, 4.4, 18.95, 1.3, -75 + k * 6.2), k % 3 ? WARM_WINDOW : COLD_WINDOW));
      bright.push(lit(block(.1, 1.2, 5.2, 18.95, 5.2, -75 + k * 6.2), WARM_WINDOW));
    }
  }

  const building = join(solid);
  paint.put(building);
  castSolid(building);
  light.put(join(bright));
  addLineAndSign(scene, M, start);
  addCrowd(site, start, standSide);
}

function addLineAndSign(scene, M, start) {
  const checks = TX.canvas(256, 32), pen = checks.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { pen.fillStyle = (i + j) % 2 ? '#e8e8ea' : '#15161a'; pen.fillRect(i * 8, j * 8, 8, 8); }

  const line = new T.Mesh(new T.PlaneGeometry(14, 1.8).rotateX(-Math.PI / 2).translate(0, .02, 0).applyMatrix4(start), new T.MeshStandardMaterial({ map: TX.tex(checks, true, false), roughness: .6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  line.receiveShadow = true;
  const sign = new T.Mesh(new T.PlaneGeometry(13, 1.4).rotateY(Math.PI).translate(0, 7.4, -.27).applyMatrix4(start), new T.MeshBasicMaterial({ map: TX.board(M.name.toUpperCase(), '#05080f', '#9eeaff'), color: new T.Color(3, 3.6, 4) }));
  scene.add(line, sign);
}

const shirt = geometry => painted(geometry, 0xffffff, .9), skin = geometry => painted(geometry, 0xb98a6c, .8);

// Near to far: a round figure, a four-sided one, and a flat one that faces the track.
const FIGURES = [
  { until: 55, body: () => shirt(new T.CapsuleGeometry(.2, .5, 1, 6)), head: () => skin(new T.SphereGeometry(.13, 6, 4)) },
  { until: 130, body: () => shirt(new T.CylinderGeometry(.17, .2, .86, 4, 1, true)), head: () => skin(new T.OctahedronGeometry(.15)) },
  { until: Infinity, flat: true, body: () => shirt(new T.PlaneGeometry(.38, .86)), head: () => skin(new T.PlaneGeometry(.22, .25)) },
];
const SECTION = 20; // seats of each row in one section

function addCrowd({ R, paint }, start, standSide) {
  const sections = new Map(), toTrack = TR.yawAt(0) - standSide * Math.PI / 2;

  for (let r = 0; r < ROWS; r++) {
    for (let k = 0; k < SEATS; k++) {
      if (R() >= .76) continue;

      const spot = new T.Vector3(standSide * (18 + r * 1.3), r * .62 + .4, -83 + k * .79 + R() * .2).applyMatrix4(start);
      const person = { spot, yaw: R(), size: .9 + R() * .2, shirt: new T.Color(SHIRTS[R() * 7 | 0]) }, section = Math.floor(k / SECTION);
      if (!sections.has(section)) sections.set(section, []);
      sections.get(section).push(person);
    }
  }

  for (const people of sections.values()) paint.put(FIGURES.map(figure => ({ shape: crowdOf(people, figure, toTrack), until: figure.until })));
}

function crowdOf(people, { body, head, flat }, toTrack) {
  const standing = (person, rise) => placed({ x: person.spot.x, y: person.spot.y + rise, z: person.spot.z }, flat ? toTrack : person.yaw, person.size);
  return join([stamp(body(), people.map(person => standing(person, 0)), people.map(person => person.shirt)), stamp(head(), people.map(person => standing(person, .58)))]);
}

export function addBoards({ M, scene }) {
  const name = M.name.toUpperCase(), faces = TX.boards([[name, '#092754', '#83f6ff'], ['VOLTAIC TYRES', '#151328', '#ff9e60'], ['NORTHLIGHT FUEL', '#10131a', '#5cc1ff'], ['HALO BRAKES', '#101a3a', '#ff6c93']]);
  const panels = [];

  const put = (s, lateral) => {
    const row = panels.length % 4, panel = new T.PlaneGeometry(8, 1), { uv } = panel.attributes, spot = TR.at(s, lateral);
    for (let i = 0; i < 4; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / 4);
    spot.y += 1.5;
    panels.push(panel.applyMatrix4(placed(spot, TR.yawAt(s) + Math.sign(lateral) * Math.PI / 2)));
  };

  for (let s = -190; s < 300; s += 8.6) {
    if (!M.sea) put(s, 12);
    put(s, -12);
  }

  for (let i = 0; i < TR.N; i += 45) {
    if (Math.abs(TR.K[i]) <= .007) continue;
    for (let j = -2; j < 3; j++) put(i * TR.STEP + j * 8.6, Math.sign(TR.K[i]) * 12.1);
  }

  const boards = new T.Mesh(join(panels), new T.MeshStandardMaterial({ map: faces, roughness: .35, emissive: 0xffffff, emissiveMap: faces, emissiveIntensity: M.city ? 3.4 : 2.1 }));
  boards.name = 'boards';
  boards.receiveShadow = true;
  scene.add(boards);
}
