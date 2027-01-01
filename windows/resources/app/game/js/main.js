import {tireSmoke,skidMesh} from './smoke.js';
const smoke=tireSmoke(),trails=new TireTrails(),skids=skidMesh(trails);
const clock=new RaceClock();
import {EDGE_BLUR, bodyMotion} from './motion.js';
import {ChaseView} from './chase.js';
import {specs} from "./garage.js";
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as TR from './track.js';
import * as TX from './textures.js';
import { makeSky, SUN } from './sky.js';
import { buildWorld } from './world.js';
import { buildStudio } from './studio.js';
import { carMaterials, treadOf, PAINTS } from './car.js';
import { simplifierReady } from './carmesh.js';
import { Fleet } from './fleet.js';
import { buildPost } from './post.js';
import { mirror } from './reflect.js';
import { REFLECTED } from './scenery/batch.js';
import { intro } from './intro.js';
import { keyName,DriverInput } from './controls.js';
import { Player, Rival, VEHICLE, RaceClock, advanceCar, TireTrails } from './physics.js';
import { Hand } from './hand.js';
import { Sound } from './audio.js';
import { MAPS, mapById } from './maps.js';
import * as Net from './net.js';
import { Pacer, STEPS, SHARPEST, measureRefresh } from './pacing.js';

const $ = id => document.getElementById(id), root = document.documentElement, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('sunset.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('sunset.' + k, JSON.stringify(v)); } catch {} } };
const time = t => t == null ? '--' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const show = name => { root.dataset.screen = name; if (name==='race') $('view').focus(); }; // loading, welcome, menu, lobby, calibrate, wait, race, pause, finish

const renderer = new T.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance', antialias: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const camera = new T.PerspectiveCamera(60, 1.6, .12, 4200), post = buildPost(renderer), sound = new Sound(), hand = new Hand(import.meta.url);
let world, skyLight; const mir = mirror(renderer);
// Detail levels, best first: grass, reflections and shading, live car reflections, shadow size
const Q = [[1, 1, 1, 4096], [1, 1, 1, 2048], [1, 1, 0, 2048], [1, 0, 0, 2048], [0, 0, 0, 1024], [0, 0, 0, 1024]];
const FAST_DETAIL = 3, FAST_SHARPNESS = .9; // the "fast" choice, in picture pixels per page pixel
let gfx = store.get('gfx', 'auto'), quality = 0, scale = 1;
const pacer = new Pacer({ step: store.get('step', 0), onStep(step) { store.set('step', step); applyStep(step); } });
const sharpest = () => Math.min(devicePixelRatio || 1, SHARPEST);
const applyStep = step => setQuality(STEPS[step].detail, STEPS[step].scale);
function applyChoice() {
  if (gfx === 'auto') return applyStep(pacer.step);
  if (gfx === 'best') return setQuality(0);

  setQuality(FAST_DETAIL, Math.min(1, FAST_SHARPNESS / sharpest()));
}
function setQuality(detail, size = STEPS.find(s => s.detail === detail).scale) {
  quality = detail;
  scale = size;
  post.detail = Q[detail][1];
  resize();
  if (world) setWorldDetail();
}
function setWorldDetail() {
  const [, , , shadowSize] = Q[quality], { shadow } = world.sun;
  if (shadow.mapSize.x !== shadowSize) {
    shadow.mapSize.set(shadowSize, shadowSize);
    shadow.map?.dispose();
    shadow.map = null;
  }

  world.setDetail?.(quality);
}
// The canvas stays as sharp as the display, the picture is drawn smaller and enlarged by the last step.
// A very small picture gets a smaller canvas too: that step costs something for every pixel.
function resize() {
  const w = innerWidth, h = innerHeight, sharpness = sharpest() * scale;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2, Math.max(1, sharpness * 1.6)));
  renderer.setSize(w, h, false);
  post.setSize(Math.round(w * sharpness), Math.round(h * sharpness));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const player = new Player(), rivals = [0, 1, 2, 3, 4].map(n => new Rival(n));
let opening, studio, hero, rivalFleet, playerFleet, foes = [], kit, pm;
const FOES = [[0xb9bfca, 0x111317], [0x8f0d13, 0x14161a], [0x0b4d3a, 0xd8dade], [0xd07a14, 0x101216], [0x23272f, 0xc9ccd2]];
const S = { mode: 'keys', phase: 'menu', laps: store.get('laps', 3), paint: store.get('paint', 'graphite'), map: mapById(store.get('map', 'sunset')).id, mp: null, field: [], view: 0, t: 0, clock: 0 };
if (!PAINTS[S.paint]) S.paint = 'graphite';

// ---- Loading
async function boot() {
  measureRefresh().then(ms => { pacer.refresh = ms; }); applyChoice(); const L = new GLTFLoader(), model = async n => { const r = await fetch(`assets/${n}.json`); if (!r.ok) throw new Error(n + ' ' + r.status); const t = atob((await r.json()).base64), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return L.parseAsync(u.buffer, ''); }, bar = p => $('bar').style.width = p + '%';
  const [hi, lo, tr, cards] = await Promise.all([model('car-high'), model('car-low'), model('trees'), new T.TextureLoader().loadAsync('assets/tree-cards.webp'), document.fonts?.load('italic 800 84px "Saira Condensed"').catch(() => {}), simplifierReady]);
  cards.colorSpace = T.SRGBColorSpace; bar(45); await next();
  buildFleets(hi, lo); selectCar(store.get('vehicle','concept')); setPaint(S.paint);
  pm = new T.PMREMGenerator(renderer); studio = buildStudio(pm); studio.add(hero.group); bar(60); await next();
  const trees = {}; tr.scene.traverse(o => { if (o.isMesh) { trees[o.name] = o; const leaf = o.name.endsWith('leaf'); o.material = new T.MeshLambertMaterial({ map: o.material.map, alphaTest: leaf ? .4 : 0, side: leaf ? T.DoubleSide : T.FrontSide, emissive: leaf ? 0x2a2018 : 0, emissiveMap: leaf ? o.material.map : null }); } });
  kit = { trees, cards, tall: post.tall, maxAniso: Math.min(12, renderer.capabilities.getMaxAnisotropy()) };
  tags=foes.map(f=>{const t=nameTag(); f.group.add(t.sprite); return t;});
  loadMap(S.map); bar(85); grid(); await next();
  // Compile and draw both scenes behind the loading screen, so nothing stalls later
  opening = intro({ hero, foes, studio, getWorld: () => world, camera, post, sound, root, inStudio: studioView, onEnd: welcome });
  await Promise.all([warmWorld(), post.compile(studio, camera)]); bar(95); firstLook(); await next(); post.rp.scene = studio; post.sun = null; post.glossy = true; render(); bar(100); await next();
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) welcome(); else { S.phase = 'intro'; opening.start(); } last = performance.now(); renderer.setAnimationLoop(frame);
}
const next = () => new Promise(r => setTimeout(r, 20));
// The player's car comes from the detailed file, the others from the light one in three detail levels
function buildFleets(hi, lo) {
  const glowMap = TX.glow(), source = (gltf, ringSides) => ({ gltf, ringSides, mats: carMaterials(), tread: treadOf(gltf) });
  playerFleet = new Fleet({ count: 1, source: source(hi, 8), glowMap, glass: .62, halo: [.3, .16, .5], receiveShadow: true, detail: { errors: [[.0006, .03]], reach: [], casterError: .03 } });
  rivalFleet = new Fleet({ count: FOES.length, source: source(lo, 4), glowMap, glass: .9, halo: [1.3, .4, .7], receiveShadow: false, detail: { errors: [[.001, .06], [.014, .25], [.06, 1]], reach: [16, 55], casterError: .05, mergeGlass: true } });
  hero = playerFleet.cars[0]; foes = rivalFleet.cars;
  hero.group.add(playerFleet.object); rivalFleet.object.add(...foes.map(f => f.group));
  foes.forEach((f, i) => { f.choose('concept'); f.setPaint(...FOES[i]); });
  // Always part of the scene and dark when not needed: adding a light later would recompile every material
  const beam = new T.SpotLight(0xd8e8ff, 0, 70, .5, .7, 1.4); beam.position.set(0, .8, 2.2); beam.target.position.set(0, -.3, 20); beam.layers.enable(REFLECTED);
  hero.beam = beam; hero.group.add(beam, beam.target);
}
function render() { playerFleet.update(camera); rivalFleet.update(camera); post.render(); }
// The player's car stands in the studio, but its paint must be ready for the light of the track as well
function withHero(use) { world.scene.add(hero.group); try { return use(); } finally { studio.add(hero.group); } }
const warmWorld = () => withHero(() => post.compile(world.scene, camera));
// One picture nobody sees: it sends the textures to the graphics card and compiles what is left.
// Smoke, skid marks, sparks and speed blur are in it too, or the race would stall the first time each appears.
function firstLook() {
  const effects = [smoke.mesh, skids.mesh, fx.points], seen = effects.map(effect => effect.visible);
  camera.position.set(player.x, player.y + 2, player.z - 8);
  post.rp.camera = camera;
  for (const effect of effects) effect.visible = true;
  post.u.speed.value = EDGE_BLUR;
  smoke.mesh.geometry.instanceCount = 1;
  skids.mesh.geometry.setDrawRange(0, 3);
  withHero(() => { scenery(0); render(); });
  effects.forEach((effect, i) => { effect.visible = seen[i]; });
  post.u.speed.value = 0;
  smoke.reset();
  skids.mesh.geometry.setDrawRange(0, 0);
}
async function openMap(id) {
  if (world.id === id) return;

  loadMap(id);
  await warmWorld();
  firstLook();
  last = performance.now();
}
// Build a circuit, throwing the previous one away
function loadMap(id) {
  if (world?.id === id) return; const M = mapById(id); if (world) { world.scene.remove(rivalFleet.object, fx.points, smoke.mesh, skids.mesh, hero.group); world.dispose(); }
  world = buildWorld(M, kit); const e = new T.Scene(), sky = makeSky(M.sky); e.add(sky); skyLight?.dispose(); skyLight = pm.fromScene(e, 0, .1, 10); world.scene.environment = skyLight.texture; world.scene.environmentIntensity = (M.env || 1) * .95; sky.geometry.dispose(); sky.material.dispose();
  world.scene.add(rivalFleet.object,fx.points,smoke.mesh,skids.mesh); setWorldDetail(); pacer.newTrack(); mir.reset(); drawMap();
}
// The other player's name, floating above their car
let tags; function nameTag() { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const sprite = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false })); sprite.scale.set(3.2, .6, 1); sprite.position.y = 2.15; sprite.visible = false; return { sprite, set(n) { const g = c.getContext('2d'); g.clearRect(0, 0, 512, 96); g.font = '800 62px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.min(500, g.measureText(n).width + 44); g.fillStyle = 'rgba(6,9,14,.72)'; g.beginPath(); g.roundRect(256 - w / 2, 8, w, 80, 14); g.fill(); g.fillStyle = '#fff'; g.fillText(n, 256, 51, 480); t.needsUpdate = true; } }; }
function welcome() { S.phase = 'menu'; show('welcome'); let done = false; const go = () => { if (done) return; done = true; removeEventListener('keydown', go); removeEventListener('pointerdown', go); sound.start(); show('menu'); }; setTimeout(() => { addEventListener('keydown', go); addEventListener('pointerdown', go); }, 400); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { if (!done) { done = true; removeEventListener('keydown', go); removeEventListener('pointerdown', go); show('menu'); } }, 4500))); }
function setPaint(k) { S.paint = k; store.set('paint', k); const [, m, a] = PAINTS[k]; hero.setPaint(m, a); for (const b of document.querySelectorAll('[data-paint]')) b.setAttribute('aria-checked', b.dataset.paint === k); }

// ---- Dust, smoke and sparks
const fx = (() => { const n = 90, p = new Float32Array(n * 3).fill(-999), c = new Float32Array(n * 4), z = new Float32Array(n), v = Array.from({ length: n }, () => ({ l: 0 })), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('col', new T.BufferAttribute(c, 4)); g.setAttribute('size', new T.BufferAttribute(z, 1));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tall: post.tall }, vertexShader: 'attribute vec4 col; attribute float size; uniform float tall; varying vec4 C; void main(){ C=col; vec4 q=modelViewMatrix*vec4(position,1.); gl_PointSize=size*tall*.43/max(-q.z,.5); gl_Position=projectionMatrix*q; }', fragmentShader: 'varying vec4 C; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(C.rgb,C.a*pow(max(0.,1.-d),1.4)); }' });
  const points = new T.Points(g, m), slots = [g.attributes.position, g.attributes.col, g.attributes.size]; points.frustumCulled = false; points.visible = false; let k = 0;
  const write = (q, i) => {
    const f = Math.max(0, q.l / q.L), at = i * 3, to = i * 4;
    p[at] = q.x; p[at + 1] = q.y; p[at + 2] = q.z;
    c[to] = q.col[0]; c[to + 1] = q.col[1]; c[to + 2] = q.col[2]; c[to + 3] = q.a * f;
    z[i] = q.spark ? q.size : q.size * (1 + (1 - f) * 3);
  };
  return { points, add(x, y, zz, vx, vy, vz, life, size, col, a, spark) { v[k] = { l: life, L: life, x, y, z: zz, vx, vy, vz, size, col, a, spark }; k = (k + 1) % n; },
    step(dt) {
      let alive = false;
      for (let i = 0; i < n; i++) {
        const q = v[i];
        if (q.l <= 0) { c[i * 4 + 3] = 0; continue; }

        alive = true;
        q.l -= dt;
        if (q.spark) q.vy -= 9 * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        write(q, i);
      }
      points.visible = alive;
      if (alive) for (const slot of slots) slot.needsUpdate = true;
    } };
})();

// ---- Input
const driver=new DriverInput(),keys=driver.held,touch={on:false,x:.5,y:.55};
function releaseControls(){driver.reset();touch.on=false;fist=0}
let blurEnabled = store.get('motionBlur', true);
function setBlur(enabled) {
  blurEnabled = enabled;
  const button = $('blur-toggle');
  button.textContent = enabled ? 'Motion blur on' : 'Motion blur off';
  button.setAttribute('aria-pressed', String(enabled));
}
function toggleBlur() {
  setBlur(!blurEnabled);
  store.set('motionBlur', blurEnabled);
}
setBlur(blurEnabled);
$('blur-toggle').onclick = toggleBlur;
const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
addEventListener('keydown', e => {
  const racing = root.dataset.screen === 'race';
  const k = keyName(e);
  const resumeKey = root.dataset.screen === 'pause' && (k==='p' || k==='escape');
  if (!racing && typing(e) && !resumeKey) return;
  if (racing && ['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
  if (e.repeat || (!racing && k===' ')) return;
  if (k==='b' && !e.ctrlKey && !e.altKey && !e.metaKey && (racing || root.dataset.screen==='pause')) { toggleBlur(); return; }
  if (resumeKey) { e.preventDefault(); pause(); return; }
  if(racing && !e.ctrlKey && !e.metaKey && !e.altKey && ['a','d','w','s',' ','arrowleft','arrowright','arrowup','arrowdown'].includes(k))driver.event(k,true);
  if (k === 'escape' || k === 'p') pause(); if (k === 'c' && racing && playing()) S.view = (S.view + 1) % 3; if (k === 'r' && racing && S.phase === 'race') rescue(); if (k === 'm') mute(); });
addEventListener('keyup',e=>driver.event(keyName(e),false));
addEventListener('blur',releaseControls);
document.addEventListener('visibilitychange',()=>{
  last=performance.now();
  pacer.settle();
  if(document.hidden){releaseControls();if(playing()&&!S.mp)pause(true)}
});
{ const v = $('view'), set = e => { touch.x = e.clientX / innerWidth; touch.y = e.clientY / innerHeight; }; v.addEventListener('pointerdown', e => { if (!playing()) return; touch.on = true; touch.hx = e.clientX / innerWidth; touch.hy = e.clientY / innerHeight; set(e); try { v.setPointerCapture(e.pointerId); } catch {} }); v.addEventListener('pointermove', e => touch.on && set(e)); for (const n of ['pointerup', 'pointercancel']) v.addEventListener(n, () => touch.on = false); }
let fist=0;
function command(dt){
  if(root.dataset.screen==='pause')return {steer:0,gas:0,brake:0,src:'pause'};
  const alt=alternative(dt);
  if(S.mode==='hand' && hand.lost<.22 && hand.m?.thumbUp)alt.handbrake=true;
  const c=driver.sample(dt,player,keyLevel,turnRadius,alt);
  if(S.mp && c.gas>.1)c.gas=1;
  return c;
}
function alternative(dt){
  if (touch.on) return { steer: clamp((touch.x - touch.hx) / .22, -1, 1), gas: clamp(.8 + (touch.hy - touch.y) * 2.5, 0, 1), brake: clamp((touch.y - touch.hy - .28) * 5, 0, 1), src: 'touch' };
  if (S.mode === 'hand' && hand.m && hand.lost < .8) { // finger down or closed hand: brake to a stop, then back up for as long as it is held
    const c = hand.command(); if(c.handbrake && hand.lost>=.22) return {steer:0,gas:0,brake:0,src:'lost'}; fist = c.pose === 'brake' && S.phase === 'race' && player.u < .6 ? fist + dt : 0;
    return fist > .35 ? { ...c, brake: 0, reverse: true, pose: 'back', src: 'hand' } : { ...c, src: 'hand' };
  }
  fist=0;return S.mode==='hand'?{steer:0,gas:0,brake:0,src:'lost'}:null;
}

// ---- Race flow
const playing = () => S.phase === 'race' || S.phase === 'count';
const remotes=()=>S.mp?.drivers||[];
const total=()=>1+S.field.length+remotes().length;
function grid(){
  smoke.reset();trails.reset();skids.update();clock.reset();releaseControls();roll=pit=shake=0;
  const mp=S.mp,ids=mp?.race.ids;
  const spot=i=>[-9,(i-(ids.length-1)/2)*Math.min(3.6,11.7/Math.max(1,ids.length-1))];
  const slot=i=>[-9-i*8.5,i%2?3:-3];
  S.field=mp?rivals.slice(0,mp.race.ai?6-ids.length:0):rivals;
  S.field.forEach((r,i)=>r.reset(...slot(i+(mp?1:0))));
  const [s,l]=mp?spot(ids.indexOf(mp.uid)):slot(S.field.length);
  player.reset(s,l);player.prog=s;
  if(mp)mp.drivers=ids.filter(id=>id!==mp.uid && mp.peers.has(id)).map(id=>{
    const [q,lat]=spot(ids.indexOf(id)),p=TR.at(q,lat),peer=mp.peers.get(id);
    return {id,name:Net.cleanName(peer.name),paint:peer.paint,vehicle:peer.vehicle,prog:q,s:q,lat,u:0,v:0,r:0,lv:0,x:p.x,z:p.z,yaw:TR.yawAt(q),steer:0,brake:1,tx:p.x,tz:p.z,tyaw:TR.yawAt(q),fin:null};
  });
  displayGrid();
}
function displayGrid(){
  txt('of','of '+total());
  foes.forEach((f,i)=>{
    const driver=remotes()[i-S.field.length],dot=$('foes').children[i],visible=i<S.field.length||!!driver;
    f.group.visible=visible;dot.style.display=visible?'':'none';dot.classList.toggle('mate',!!driver);
    tags[i].sprite.visible=!!driver;
    if(driver)tags[i].set(driver.name);
    const paint=driver&&Object.hasOwn(PAINTS,driver.paint)?PAINTS[driver.paint]:null;
    f.choose(Object.hasOwn(specs,driver?.vehicle)?driver.vehicle:'concept');
    f.setPaint(...(paint?paint.slice(1):FOES[i]));
  });
}
async function startRace() { // one player
  if (world.id !== S.map) { $('wait-msg').textContent = 'Building ' + mapById(S.map).name; S.phase = 'wait'; show('wait'); await next(); await next(); await openMap(S.map); if (S.phase !== 'wait') return; }
  begin();
}
function begin() { grid(); Object.assign(S, { phase: 'count', count: 3.6, clock: 0, lap: 1, lapStart: 0, last: null, best: store.get('best.' + world.id, world.id === 'sunset' ? store.get('best', null) : null), raceBest: null, place: S.mp?1:total(), camYaw: null }); sound.start(); world.scene.add(hero.group); hero.beam.intensity = 150 * (world.map.beam || 1); txt('of', 'of ' + total()); $('count').textContent = ''; root.toggleAttribute('data-mp', !!S.mp); show('race'); $('view').focus?.(); }
function toMenu() { leaveNet(); studioView(); hand.stop(); show('menu'); }
function studioView() { S.phase = 'menu'; hero.beam.intensity = 0; studio.add(hero.group); hero.spin = 0; hero.pose({ x: 0, y: 0, z: 0, yaw: 0, steer: .32 }); }
function pause(force) { releaseControls();clock.reset(); if (S.mp && playing()) { const open = root.dataset.screen === 'pause'; show(open ? 'race' : 'pause'); if (!open) $('resume').focus(); return; } if (playing()) { S.was = S.phase; S.phase = 'pause'; show('pause'); $('resume').focus(); } else if (S.phase === 'pause' && !force) { S.phase = S.was; show('race'); } }
function rescue() { smoke.reset();trails.prev=null;clock.reset();S.camYaw=null;roll=pit=shake=0;driver.taps.clear();driver.reverseTime=0; const s = player.loc.s; const p = player.prog; player.reset(s, clamp(player.loc.lat, -3, 3)); player.prog = p; }
function mute() { sound.mute(sound.on); $('mute').textContent = sound.on ? 'Sound on' : 'Sound off'; }
let toastT; const toast = (t, ms = 1800) => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); };

async function playByHand(note = 'note', after = startRace) {
  const n = $(note), bs = [$('play-hand'), $('lobby-hand')]; sound.start(); bs.forEach(b => b.disabled = true); n.className = 'note';
  const end = t => { bs.forEach(b => b.disabled = false); n.className = 'note warn'; n.textContent = t; };
  try { n.textContent = 'Asking for your camera. Choose Allow.'; await hand.camera($('cam')); }
  catch (e) { return end(e.name === 'NotFoundError' ? 'No camera was found. Connect one and try again, or play with the keyboard.' : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it and try again.' : 'The camera is blocked here. If you just allowed it, press the button again. Otherwise open the game in Chrome or Edge on a computer, or play with the keyboard.'); }
  const tick = setInterval(() => n.textContent = `Loading hand tracking: ${Math.round(hand.load * 100)}%`, 150);
  try { await hand.prepare(); clearInterval(tick); n.textContent = ''; S.mode = root.dataset.mode = 'hand'; practise(after); bs.forEach(b => b.disabled = false); }
  catch (e) { clearInterval(tick); console.error(e); hand.stop(); end('Hand tracking could not start in this browser. Try Chrome or Edge, or play with the keyboard.'); }
}
// A moment to try the hand signs. Holding "go" for a second starts the race.
let cal; function practise(after) { cal = { hold: 0, after, back: S.mp ? 'lobby' : 'menu' }; S.phase = 'calibrate'; show('calibrate'); }
function calibrate(dt) {
  const ok = hand.tick(dt), c = ok ? hand.command() : null, sign = !c ? '' : c.pose === 'turn' ? (c.steer < 0 ? 'left' : 'right') : c.pose;
  for (const e of $('signs').children) e.classList.toggle('on', e.dataset.s === sign);
  cal.hold = sign === 'go' ? cal.hold + dt : Math.max(0, cal.hold - dt * 1.5); $('cal-msg').textContent = !ok ? 'Show one hand to the camera' : sign === "drift" ? "Handbrake detected" : sign === 'go' ? 'Good. Hold it there' : 'Point one finger up to start';
  $('cal-bar').style.width = clamp(cal.hold / 1.2 * 100, 0, 100) + '%'; hand.draw($('cal-view')); if (cal.hold >= 1.2) { const f = cal.after; cal.hold = -9; S.phase = 'menu'; f(); }
}
const PLACES = ['', 'You won', 'Second place', 'Third place', 'Fourth place', 'Fifth place', 'Sixth place'];
function finish() { S.phase = 'finish'; S.ahead = S.field.filter(r => r.fin!=null || r.prog > player.prog).length; if (!S.mp) S.place = S.ahead + 1; if (S.mp) { S.mp.net.set({ fin: S.clock }); S.mp.net.flush?.(); mateResult(); $('again').textContent = S.mp.host ? 'Back to setup' : 'Back to waiting room'; } else $('again').textContent = 'Race again'; $('fin-title').textContent = PLACES[S.place]; $('fin-time').textContent = time(S.clock); $('fin-best').textContent = time(S.raceBest); $('fin-rec').textContent = time(S.best); show('finish'); $('again').focus(); }

function simulate(dt) {
  if (S.phase === 'count') { const a = Math.ceil(S.count); S.count = S.mp?.deadline ? (S.mp.deadline-S.mp.net.now())/1000 : S.count-dt; const b = Math.ceil(S.count); if (a !== b && b >= 0 && b <= 3) sound.beep(b === 0); $('count').textContent = b > 3 ? '' : b > 0 ? b : 'Go'; if (S.count <= 1e-9) { S.phase = 'race'; setTimeout(() => $('count').textContent = '', 800); } }

  const go = S.phase !== 'count'; let cmd = command(dt); if (!go) cmd = { ...cmd, gas: 0, brake: 1, reverse: false }; if (S.mp) {sync(dt); if(!go)return cmd;}
  if (S.phase === 'finish') cmd = { steer: 0, gas: .35, brake: player.u > 35 ? .4 : 0 };
  const others=S.mp?[...S.field,...remotes()]:S.field;
  advanceCar(player,cmd,S.field,others,go,!S.mp||S.mp.host,()=>{
    sound.hit(player.hit);shake=Math.max(shake,player.hit);sparks();
  });
  trails.step(player);
  if (S.phase === 'race') {
    S.clock += dt; const lap = Math.floor(player.prog / TR.LEN) + 1;
    if (lap > S.lap) { const t = S.clock - S.lapStart; S.last = t; S.lapStart = S.clock; S.lap = lap; if (!S.raceBest || t < S.raceBest) S.raceBest = t; const rec = !S.best || t < S.best; if (rec) { S.best = t; store.set('best.' + world.id, t); } if (lap > S.laps) { finish(); return cmd; } toast(rec ? `New record: ${time(t)}` : lap === S.laps ? 'Final lap' : `Lap ${lap}`, 2200); }
    S.place = 1 + [...S.field, ...remotes()].filter(r => r.fin!=null || r.prog > player.prog).length;
    const he = Math.abs(TR.wrapA(player.yaw - TR.yawAt(player.loc.s)));
    player.stuck = Math.abs(player.u) < 1.5 && cmd.gas > .3 ? player.stuck + dt : 0; player.wrong = he > 1.9 && Math.abs(player.u) > 1 ? player.wrong + dt : 0;
    if (player.wrong > .6) toast('Wrong way', 700); if (player.stuck > 1.8) toast('Press R to reset',700);
  }
  return cmd;
}
let shake = 0; const col = [.42, .33, .3], dust = [.36, .27, .18];
const local = (x, z) => { const s = Math.sin(player.yaw), c = Math.cos(player.yaw); return [player.x + s * z + c * x, player.z + c * z - s * x]; };
function sparks() { const sd = -(player.hitSide || 1), [x, z] = local(sd * 1.1, .8), [vx, vz] = player.worldVel(); for (let i = 0; i < 9; i++) fx.add(x, player.y + .5, z, vx * .6 + (Math.random() - .5) * 6, 1 + Math.random() * 3, vz * .6 + (Math.random() - .5) * 6, .35 + Math.random() * .3, .05, [7, 3.6, 1.2], 1, true); }

// ---- Camera and drawing
const V = new T.Vector3(), LK = new T.Vector3(), view = new ChaseView(); let fov = 60;
// Distance, height, look height, look ahead, and how much the distance follows the pedals
const SEATS = [[5.5, 1.72, .92, 7, 1], [4.3, 1.35, .95, 9, .5], [-.55, 1.02, .9, 16, 0]];
function chase(dt,p) {
  const sp = Math.hypot(p.u,p.v), onBumper = S.view === 2;
  // 1. Follow the direction of travel. The bumper view turns with the car.
  if (S.camYaw == null) view.reset(p);
  view.step(dt,p);
  S.camYaw = view.yaw.value;
  const y = onBumper ? p.yaw : S.camYaw, a = y + view.look.value, sn = Math.sin(y), cs = Math.cos(y);

  // 2. Sit further back at speed and under power, closer under braking.
  const [distance, h, ly, lz, give] = SEATS[S.view], d = distance + give * (sp * .01 + view.pull.value), sl = TR.slopeAt(p.loc.s);

  // 3. Impacts, rough ground and speed shake the camera along smooth waves.
  shake *= Math.exp(-6 * dt);
  const j = shake * .06 + (p.off ? Math.min(sp, 30) * .00045 : sp * .00005), wave = (f, o) => j * (Math.sin(S.t * f + o) + .6 * Math.sin(S.t * f * 1.7 + o * 2));

  camera.position.set(p.x - sn * d + wave(43, 0), p.y + h + give * view.pull.value * .12 - d * sl * .8 + wave(51, 1), p.z - cs * d + wave(47, 2));
  LK.set(p.x + Math.sin(a) * lz, p.y + ly + lz * sl, p.z + Math.cos(a) * lz);
  camera.up.set(cs * p.ay * -.0012, 1, sn * p.ay * .0012); camera.lookAt(LK);
  if(S.mp && S.phase==='count' && S.mp.race.ids.length>1 && S.count>.1){
    const t=clamp((S.count-.1)/1.55,0,1), k=t*t*(3-2*t);
    const middle=TR.at(-9,0), yaw=TR.yawAt(-9);
    const far= Math.max(13,26/camera.aspect);
    camera.position.lerp(V.set(middle.x-Math.sin(yaw)*far,middle.y+7.2,middle.z-Math.cos(yaw)*far),k);
    LK.lerp(V.set(middle.x+Math.sin(yaw)*3,middle.y+.65,middle.z+Math.cos(yaw)*3),k);
    camera.lookAt(LK);
  }
  const f = (onBumper ? 66 : 55) + sp * .24 + (innerWidth < innerHeight ? 18 : 0); fov += (f - fov) * (1-Math.exp(-dt*3)); if (Math.abs(camera.fov - fov) > .02) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
let roll = 0, pit = 0;
function poseAll(dt, cmd,p) {
  skids.update(); roll += (clamp(-p.ay * .0042, -.06, .06) - roll) * (1-Math.exp(-dt*6)); pit += (clamp(-p.ax * .0028, -.035, .045) - pit) * (1-Math.exp(-dt*6));
  const motion=bodyMotion(p,S.clock+clock.alpha/VEHICLE.hz);
  const he = TR.wrapA(p.yaw - TR.yawAt(p.loc.s)); hero.pose({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: { slope: -Math.atan(TR.slopeAt(p.loc.s) * Math.cos(he)), body: pit+motion.pitch }, roll:roll+motion.roll, steer: p.steer, angles:p, brake: Math.max(p.brake, p.handbrake, S.phase === 'count' ? 1 : 0), bob: motion.bob+(p.off ? (Math.random() - .5) * Math.min(.03, p.u * .001) : 0) });
  remotes().forEach((r,i)=>{
    const f=foes[S.field.length+i];f.group.visible=true;
    f.pose({x:r.x,y:TR.heightAt(r.prog),z:r.z,yaw:r.yaw,pitch:{slope:-Math.atan(TR.slopeAt(r.prog)),body:0},steer:r.steer,dSpin:r.u*dt/.384,rearRate:r.rearRate??1,brake:r.brake});
  });
  S.field.forEach((r, i) => { const q = TR.at(r.s, r.lat); foes[i].pose({ ...q, yaw: r.yaw, pitch: { slope: -Math.atan(TR.slopeAt(r.s)), body: clamp(-r.ax * .0026, -.03, .04) }, roll: clamp(-(r.ay || 0) * .004, -.05, .05), steer: r.steer || 0, dSpin: r.u * dt / .384, brake: r.brake }); });
  smoke.step(p,dt,TR.slopeAt(p.loc.s)*Math.cos(he));
  if (cmd.handbrake||p.brake>.1) {
    const stopped = Math.hypot(p.u,p.v)<.03;
    txt('handbrake',stopped ? (keys.has(' ') && (keys.has('arrowup') || keys.has('w')) ? 'STOPPED · RELEASE SPACE' : 'STOPPED') :
        cmd.handbrake ? 'HANDBRAKE' : 'BRAKING');
  }
  $('handbrake').hidden=!((cmd.handbrake||p.brake>.1) && S.phase==='race');
  $('slide').hidden=!(S.phase==='race' && !p.off && p.drifting);
  if (p.off && Math.abs(p.u) > 7 && Math.random() < .55) for (const s of [1, -1]) { const [x, z] = local(s * .95, -1.4); fx.add(x, p.y + .15, z, (Math.random() - .5), .6 + Math.random() * .6, (Math.random() - .5), .8, .35, p.off ? dust : col, p.off ? .26 : .2 * p.slip, false); }
}
let last = 0;
function frame(now) {
  if (window.game?.hold) return;

  const ms = now - last, real = ms / 1000, dt = clamp(real, 0, .25);
  last = now;
  S.t += dt;
  if (gfx === 'auto' && document.visibilityState === 'visible') pacer.frame(ms, playing());
  tick(S.phase === 'intro' ? clamp(real, .001, 1.5) : dt);
}
// Light, haze and reflections of the track the car is on
function scenery(dt) { const h = hero.group.position, y = TR.yawAt(player.loc.s), sl = TR.slopeAt(player.loc.s); world.update(S.t, dt, V.set(h.x + Math.sin(y) * 18, h.y, h.z + Math.cos(y) * 18), camera.position, !!Q[quality][0]); post.rp.scene = world.scene; post.sun = SUN; post.ray = world.map.rays; post.glossy = world.map.wet !== 0; post.up.set(-Math.sin(y) * sl, 1, -Math.cos(y) * sl).normalize(); mir.step(world.scene, h, Q[quality][2]); }
function tick(dt) {
  if (S.phase === 'intro') { const where = opening.step(dt); if (where) { post.rp.camera = camera; post.u.time.value = S.t % 10; if (where === 'world') { player.loc.s = TR.locate(hero.group.position.x, hero.group.position.z).s; scenery(dt); } else { post.rp.scene = studio; post.sun = null; post.glossy = true; post.up.set(0, 1, 0); mir.reset(); } render(); return; } }
  const inWorld = !['menu', 'calibrate', 'wait'].includes(S.phase); if (S.mp) S.mp.net.tick(dt); let cmd = null;
  if (S.phase === 'calibrate') calibrate(dt);
  if (playing() || S.phase === 'finish') {
    if(S.mode==='hand')hand.tick(dt);
    cmd=clock.advance(dt,simulate)||{steer:0,gas:0,brake:0};
  }
  if(inWorld){
    if(cmd){
      const pose=player.view(clock.alpha);
      chase(dt,pose);
      poseAll(dt,cmd,pose);
      fx.step(dt);
    }
    scenery(cmd ? dt : 0);
    const kmh = Math.hypot(player.u, player.v) * 3.6;
    post.u.speed.value = blurEnabled && cmd && S.phase === 'race' ? EDGE_BLUR * clamp((kmh - 35) / 150, 0, 1) : 0;
    post.u.expo.value = world.map.expo; const c = V.set(player.x, player.y + .6, player.z).project(camera); post.u.car.value.set(S.view === 2 ? .5 : c.x / 2 + .5, S.view === 2 ? -.1 : c.y / 2 + .5, .19 / (camera.aspect / 1.78), .17); }
  else { const a = .72 + Math.sin(S.t * .16) * .42, wide = innerWidth > innerHeight * 1.05, d = wide ? Math.max(8.8,14.8*innerHeight/innerWidth) : 10.8; camera.up.set(0, 1, 0); camera.position.set(Math.sin(a) * d, 1.75 + Math.sin(S.t * .11) * .3, Math.cos(a) * d); if (camera.fov !== 34) { camera.fov = fov = 34; } const sh = wide ? 2.02 : 0; LK.set(-Math.cos(a) * sh, wide ? .5 : -.55, Math.sin(a) * sh); camera.lookAt(LK); camera.updateProjectionMatrix(); post.rp.scene = studio; post.sun = null; post.glossy = true; post.up.set(0, 1, 0); mir.reset(); post.u.speed.value = 0; post.u.expo.value = 1.1; }
  post.rp.camera = camera; post.u.time.value = S.t % 10; render(); hud(dt, cmd); }

// ---- Instruments
const TXT = {}; const txt = (id, v) => { if (TXT[id] !== v) { TXT[id] = v; $(id).textContent = v; } };
let mapF;
function drawMap() { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < TR.N; i++) { x0 = Math.min(x0, TR.X[i]); x1 = Math.max(x1, TR.X[i]); z0 = Math.min(z0, TR.Z[i]); z1 = Math.max(z1, TR.Z[i]); } const k = 150 / Math.max(x1 - x0, z1 - z0); mapF = (x, z) => [(x - x0) * k + 10, (z - z0) * k + 10]; let d = ''; for (let i = 0; i < TR.N; i += 5) d += (i ? 'L' : 'M') + mapF(TR.X[i], TR.Z[i]).map(v => v.toFixed(1)).join(' '); $('map').setAttribute('viewBox', `0 0 170 ${((z1 - z0) * k + 20).toFixed(0)}`); $('map').querySelectorAll('path').forEach(p => p.setAttribute('d', d + 'Z')); }
// The page is only touched when a value changes what is seen
const STYLED = {}; const move = (id, transform, v) => { v = Math.round(v * 200) / 200; if (STYLED[id] !== v) { STYLED[id] = v; $(id).style.transform = transform + '(' + v + ')'; } };
const HUD_GAP = .05; // seconds between two refreshes of the numbers and the map: redrawing text and the map is slow
let hudDue = 0;
const dot = (el, x, z) => {
  const [a, b] = mapF(x, z), place = `translate(${a.toFixed(1)} ${b.toFixed(1)})`;
  if (el.place === place) return;
  el.place = place;
  el.setAttribute('transform', place);
};
function readouts(gear) {
  txt('speed', String(Math.round(Math.hypot(player.u, player.v) * 3.6)));
  txt('gear', S.phase === 'count' ? 'N' : player.u < -.3 ? 'R' : String(gear));
  txt('place', String(S.place));
  txt('lap', `${Math.min(S.lap, S.laps)}/${S.laps}`);
  txt('laptime', time(S.clock - S.lapStart));
  txt('besttime', time(S.best));
}
function minimap() {
  const dots = $('foes').children;
  dot($('me'), player.x, player.z);
  for (let i = 0; i < S.field.length; i++) {
    const q = TR.at(S.field[i].s, 0);
    dot(dots[i], q.x, q.z);
  }
  remotes().forEach((r, i) => dot(dots[S.field.length + i], r.x, r.z));
}
function handReadout(cmd) {
  hand.draw($('mini'));
  txt('hint', cmd?.src === 'keys' ? 'Keyboard' : cmd?.src === 'lost' ? 'Show your hand' : ({ drift:'Handbrake', go: 'Go', brake: 'Brake', back: 'Reverse', open: 'Coasting', turn: cmd?.steer < 0 ? 'Left' : 'Right' })[cmd?.pose] || '');
  $('pad').classList.toggle('lost', cmd?.src === 'lost');
}
function hud(dt, cmd) {
  const act = playing() || S.phase === 'finish', gas = player.gas * (1 - player.handbrake), e = sound.drive(player.u, gas, player.slip, player.off, act);
  if (!act) return;

  move('rpm', 'scaleX', clamp(e.rpm, 0, 1));
  move('gas', 'scaleY', gas);
  move('brk', 'scaleY', Math.max(player.brake, player.handbrake));
  const steer = Math.round((cmd?.steer || 0) * 200) / 4;
  if (STYLED.st !== steer) { STYLED.st = steer; $('st').style.transform = `translateX(${steer}%)`; }
  if (S.mode === 'hand') handReadout(cmd);

  hudDue -= dt;
  if (hudDue > 0 && dt) return;

  hudDue = HUD_GAP;
  readouts(e.gear);
  minimap();
}

// ---- Buttons
$('paints').innerHTML = Object.entries(PAINTS).map(([k, [n, m, a]]) => `<button role="radio" data-paint="${k}" aria-label="${n}" title="${n}" style="--m:#${m.toString(16).padStart(6, '0')};--a:#${a.toString(16).padStart(6, '0')}"></button>`).join('');
$('paints').onclick = e => e.target.dataset.paint && setPaint(e.target.dataset.paint);
const laps = n => { S.laps = n; store.set('laps', n); for (const b of $('laps').children) b.setAttribute('aria-checked', +b.dataset.n === n); }; $('laps').onclick = e => e.target.dataset.n && laps(+e.target.dataset.n); laps(S.laps);
const graphics = k => { gfx = k; store.set('gfx', k); for (const b of $('gfx').children) b.setAttribute('aria-checked', b.dataset.k === k); }; $('gfx').onclick = e => { const k = e.target.dataset.k; if (k) { graphics(k); pacer.step = 0; pacer.newTrack(); applyChoice(); } }; graphics(gfx);
let keyLevel,turnRadius;
function setRadius(value){
  turnRadius=clamp(+value||VEHICLE.radius,VEHICLE.minRadius,VEHICLE.maxRadius);
  $('turn-radius').value=turnRadius;
  $('radius-value').textContent=turnRadius.toFixed(1)+' m';
  store.set('radius36',turnRadius);
}
$('turn-radius').oninput=e=>setRadius(e.target.value);
setRadius(store.get('radius36',VEHICLE.radius));
function keyboard(v) {
  v = Math.round(clamp(Number(v)||50,1,100));
  keyLevel=v;
  const name = v===100 ? 'Max' : v>=70 ? 'High' : v===50 ? 'Normal' : '';
  for (const i of [1,2]) {
    $('key'+i).value=v;
    $('pct'+i).textContent=v+' / 100'+(name?' · '+name:'');
  }
  store.set('keysV3',v);
}
for(const i of [1,2]) $('key'+i).oninput=e=>keyboard(+e.target.value);
const previousKeys = store.get('keys100',50);
keyboard(store.get('keysV3',previousKeys===50 ? 75 : previousKeys));
const sens = v => { hand.sens = v; for (const id of ['sens', 'sens2']) $(id).value = v; store.set('sens', v); }; for (const id of ['sens', 'sens2']) $(id).oninput = e => sens(+e.target.value); sens(store.get('sens', 1));
$('play-hand').onclick = () => playByHand(); $('play-keys').onclick = () => { S.mode = root.dataset.mode = 'keys'; hand.stop(); startRace(); };
$('cal-cancel').onclick = () => { hand.stop(); S.mode = root.dataset.mode = 'keys'; S.phase = 'menu'; show(cal.back); lobby(); };
$('resume').onclick = () => pause(); $('restart').onclick = startRace; $('again').onclick = () => S.mp ? backToLobby() : startRace(); for (const id of ['quit', 'fin-menu']) $(id).onclick = toMenu; $('mute').onclick = mute; $('pausebtn').onclick = () => pause();
hand.onlost = () => { if (playing() && !S.mp) pause(true); };
const pickMap = id => { S.map = id; store.set('map', id); for (const b of $('maps').children) b.setAttribute('aria-checked', b.dataset.map === id); $('map-note').textContent = mapById(id).note; };
$('maps').innerHTML = MAPS.map(m => `<button role="radio" data-map="${m.id}"><img src="assets/map-${({quay:"city",dunes:"desert",ridge:"alpine",switch:"city",ice:"alpine",razor:"desert"})[m.id]||m.id}.webp" alt="" width="160" height="90"><img class="route" alt="" src="assets/${m.id}.svg"><span>${m.name}</span></button>`).join(''); $('maps').onclick = e => { const b = e.target.closest('[data-map]'); if (b) pickMap(b.dataset.map); }; pickMap(S.map);

// ---- Two players
const me = () => ({ v: 1, name: Net.cleanName($('nick').value), paint: S.paint, vehicle:S.vehicle });
$('nick').value = store.get('nick', ''); $('nick').onchange = e => { store.set('nick', e.target.value.slice(0, 14)); S.mp?.net.set(me());lobby(); };
let finding = null, going = false;
async function openLobby() {
  show('lobby'); studioView(); $('lobby-note').className = 'note'; root.dataset.net = 'checking'; lobby(); const k = await Net.carrier(); root.dataset.net = k || 'none';
  if (k === 'app') scan(); if (k === 'guest' && !S.mp) connect(() => Net.openLan(location.host, false), false, 'Joining the race');
}
async function scan() { clearTimeout(finding); if (S.mp || $('lan').hidden || root.dataset.screen !== 'lobby') return; const l = await window.desktop.find().catch(() => []); if (S.mp || root.dataset.screen !== 'lobby') return; const box = $('found'); box.textContent = ''; for (const h of l) { const b = document.createElement('button'); b.textContent = `Join ${Net.cleanName(h.name)}'s race`; b.onclick = () => connect(() => Net.openLan(`${h.address}:${h.port}`, false), false, 'Joining'); box.append(b); } $('found-note').textContent = l.length ? '' : 'Looking for races on this network'; finding = setTimeout(scan, 2500); }
async function connect(open, host, doing, extra = {}) {
  if (going || S.mp) return; going = true; const n = $('lobby-note'); n.className = 'note'; n.textContent = doing; root.dataset.via = extra.code ? 'code' : 'lan'; sound.start();
  try {
    const net=await open(),mp=S.mp={net,host,uid:net.uid||(host?'host':'guest'),peers:new Map(),drivers:[],...extra};
    net.on={
      state:p=>heard(mp,p),leave:id=>depart(mp,id||(host?'guest':'host')),
      clash:()=>{leaveNet();$('room-host').click()},
      full:()=>{leaveNet();warn('Room full.')},
      changed:()=>{cancelStart(mp);warn('Drivers changed. Start again.')},
      lost:m=>{if(S.mp===mp){leaveNet();studioView();show('lobby');warn(m||'Disconnected.')}}
    };
    net.set({...me(),uid:mp.uid,host,race:null,ok:null,go:null,fin:null});
    net.flush?.();n.textContent='';
    for(const p of net.peers?.values()||[])heard(mp,p);
    if(!host && extra.code)n.textContent='Waiting for host';
  } catch (e) { console.error(e); if(host)window.desktop?.stopHost?.(); warn(e.message && !/not_|_error/.test(e.message) ? e.message + '.' : 'Could not connect. Try again in a moment.'); }
  going = false; lobby();
}
const warn = t => { $('lobby-note').className = 'note warn'; $('lobby-note').textContent = t; };
function leaveNet() { const mp = S.mp; if (!mp) return; S.mp = null; mp.net.on = {}; mp.net.close(); if (mp.host && !mp.code) window.desktop?.stopHost?.(); root.removeAttribute('data-mp'); lobby(); }
function lobby(){
  const mp=S.mp; root.dataset.seat=mp?(mp.host?'host':'guest'):'';
  if(!mp){if(root.dataset.net==='app')scan(); return}
  const peers=[...mp.peers.values()], count=1+peers.length;
  const room=mp.net.capacity||2;
  const list=$('drivers');list.replaceChildren();
  const seats=[{...me(),uid:mp.uid,host:mp.host},...peers].sort((a,b)=>Number(b.host)-Number(a.host)||a.uid.localeCompare(b.uid));
  for(let i=0;i<room;i++){
    const item=document.createElement('li'),driver=seats[i];
    item.classList.toggle('dim',!driver);
    item.textContent=driver?[Net.cleanName(driver.name),driver.host?'Host':'',driver.uid===mp.uid?'You':''].filter(Boolean).join(' · '):'Open seat';
    list.append(item);
  }
  $('occupancy').textContent=count+' / '+room+' drivers';
  $('invite').textContent=mp.code||(mp.at||[]).join(' or ')||'Local discovery';
  const pick=mp.host?{map:S.map,laps:S.laps,ai:$('mp-ai').checked}:peers.find(p=>p.host)?.setup;
  if(mp.host&&JSON.stringify(mp.net.me.setup)!==JSON.stringify(pick))mp.net.set({setup:pick});
  const m=mapById(pick?.map);
  $('mp-map').textContent=m.name;$('mp-pic').src='assets/'+m.id+'.svg';
  const bots=pick?.ai?6-count:0;
  $('mp-laps').textContent=pick?pick.laps+' lap'+(pick.laps===1?'':'s')+' · '+bots+' computer cars':'Waiting for host';
  $('mp-ai').disabled=count===6;
  $('mp-start').disabled=!!mp.code&&count<2;
  $('lobby-hand').textContent=S.mode==='hand'?'Hand control is on':'Use my hand';
}
const step = d => { const i = MAPS.findIndex(m => m.id === S.map); pickMap(MAPS[(i + d + MAPS.length) % MAPS.length].id); lobby(); }; $('mp-prev').onclick = () => step(-1); $('mp-next').onclick = () => step(1); $('mp-ai').onchange = lobby;
$('mp-lap').onclick = () => { laps(S.laps === 1 ? 3 : S.laps === 3 ? 5 : 1); lobby(); };
$('play-two').onclick = openLobby; $('lobby-back').onclick = () => { if (S.mp) { leaveNet(); $('lobby-note').textContent = ''; } else toMenu(); };
$('room-host').onclick = () => { const code = Net.newCode(); connect(() => Net.openRoom(code, true), true, 'Creating your room', { code }); };
$('room-form').onsubmit = e => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); if (/^[A-Z]{5}$/.test(c)) connect(() => Net.openRoom(c, false), false, 'Joining the room', { code: c }); else warn('A room code is five letters.'); };
const openUp = (b, box, on = box.hidden) => { box.hidden = !on; b.setAttribute('aria-expanded', on); }; $('room-join').onclick = e => { openUp(e.target, $('room-form')); if (!$('room-form').hidden) $('code').focus(); }; $('lan-open').onclick = e => { openUp(e.target, $('lan')); scan(); };
$('lan-host').onclick = async () => { let at = []; await connect(async () => { const h = await window.desktop.host(Net.cleanName($('nick').value),+$('capacity').value); at.push(...h.addresses.map(a => `${a}:${h.port}`)); return Net.openLan(`127.0.0.1:${h.port}`, true,h.token); }, true, 'Creating the race', { at }); };
$('lan-form').onsubmit = e => { e.preventDefault(); connect(() => Net.openLan($('addr').value, false), false, 'Joining the race'); };
$('lobby-hand').onclick = () => { if (S.mode === 'hand') { S.mode = root.dataset.mode = 'keys'; hand.stop(); lobby(); } else playByHand('lobby-note', () => { S.phase = 'menu'; show('lobby'); lobby(); if (S.mp?.race && !S.mp.host && S.mp.net.me.ok !== S.mp.race.id) prepareRace(); }); };
$('mp-start').onclick=()=>{
 const mp=S.mp;if(!mp?.host||mp.race)return;
 mp.race={id:Date.now(),map:S.map,laps:S.laps,ai:$('mp-ai').checked,ids:[mp.uid,...mp.peers.keys()]};
 mp.net.set({race:mp.race,go:null,ok:null,fin:null,on:null,startAt:null});mp.net.flush?.();prepareRace();
};
async function prepareRace(){
 const mp=S.mp,r=mp.race;S.laps=r.laps;
 $('wait-msg').textContent='Building '+mapById(r.map).name;S.phase='wait';show('wait');
 await next();await next();if(S.mp!==mp||mp.race!==r)return;
 await openMap(r.map);if(S.mp!==mp||mp.race!==r)return;
 mp.net.ping?.();mp.net.set({ok:r.id,fin:null,on:null});mp.net.flush?.();
 $('wait-msg').textContent='Waiting for drivers';tryGo();
}
function tryGo(){
 const mp=S.mp,r=mp?.race;
 if(!r||S.phase!=='wait'||mp.net.me.ok!==r.id)return;
 if(!r.ids.every(id=>id===mp.uid||mp.peers.has(id)))return;
 if(mp.host){
  if(![...mp.peers.values()].every(p=>p.ok===r.id))return;
  mp.deadline=mp.net.now?mp.net.now()+3600:null;
  mp.net.set({go:r.id,startAt:mp.deadline});mp.net.flush?.();
 }else{
  const owner=mp.peers.get(r.ids[0]);if(owner?.go!==r.id)return;
  mp.deadline=mp.net.now?owner.startAt:null;
 }
 begin();
}
function cancelStart(mp){
 if(mp!==S.mp)return;
 mp.race=null;mp.deadline=null;mp.drivers=[];
 mp.net.set({race:null,go:null,ok:null,on:null,fin:null});mp.net.flush?.();
 studioView();show('lobby');lobby();
}
$('cancel-wait').onclick=()=>{if(S.mp?.host)cancelStart(S.mp);else toMenu()};
function depart(mp,id){
 if(mp!==S.mp)return;
 const p=mp.peers.get(id);mp.peers.delete(id);
 if(!mp.host&&(p?.host||id===mp.race?.ids[0])){
  leaveNet();studioView();show('lobby');warn('The host closed the race.');return;
 }
 if(S.phase==='wait'){if(mp.host)cancelStart(mp);return}
 if(mp.race){
  mp.drivers=mp.drivers.filter(m=>m.id!==id||m.fin!=null);
  displayGrid();if(S.phase==='finish')mateResult();
 }
 if(root.dataset.screen==='lobby')lobby();
 else toast(Net.cleanName(p?.name)+' left',2200);
}
function heard(mp,p){
 if(S.mp!==mp||!p)return;
 const id=mp.code?(mp.host?'guest':'host'):p.uid;
 if(!id||id===mp.uid)return;
 const old=mp.peers.get(id);mp.peers.set(id,{...p,uid:id,at:performance.now()});
 if(!old)$('lobby-note').textContent='';
 if(!mp.host&&p.host){
  const r=p.race;
  if(!r&&mp.race&&S.phase==='wait'){cancelStart(mp);return}
  if(r&&r.id!==mp.race?.id&&r.id!==mp.last&&Array.isArray(r.ids)&&r.ids.includes(mp.uid)&&r.ids.length<=6){
   mp.race={id:r.id,ids:r.ids,map:mapById(r.map).id,laps:Math.min(5,Math.max(1,r.laps|0)),ai:!!r.ai};
   if(S.phase!=='calibrate')prepareRace();
  }
 }
 tryGo();
 if(root.dataset.screen==='lobby'&&(!old||old.name!==p.name||JSON.stringify(old.setup)!==JSON.stringify(p.setup)))lobby();
 if(!(playing()||S.phase==='finish')||!mp.race)return;
 const m=mp.drivers.find(d=>d.id===id);
 if(!m)return;
 if(Array.isArray(p.car)&&p.on===mp.race.id){
  const c=Net.car(p.car);Object.assign(m,{u:c.u,v:c.v,r:c.r,steer:c.steer,brake:c.brake,rearRate:c.rearRate,prog:c.prog,s:c.prog,lat:c.lat,tx:c.x,tz:c.z,tyaw:c.yaw});
  if(!mp.host&&p.host)Net.rivalsFrom(p.q).forEach((q,i)=>{
    const r=S.field[i];if(!r)return;
    r.prog=Math.abs(q.prog-r.prog)>25?q.prog:r.prog+(q.prog-r.prog)*.25;
    r.lat+=(q.lat-r.lat)*.35;r.s=r.prog;r.u=q.u;r.lv=q.lv;r.steer=q.steer;r.brake=q.brake;
  });
 }
 if(Number.isFinite(p.fin)&&p.ok===mp.race.id&&m.fin==null){
  m.fin=p.fin;if(S.phase==='finish')mateResult();else toast(m.name+' finished',2500);
 }
}
function sync(dt){
 const mp=S.mp;
 mp.net.set({car:Net.packCar(player),on:mp.race.id,...(mp.host?{q:Net.packRivals(S.field)}:{})});
 for(const m of mp.drivers){
  const peer=mp.peers.get(m.id);if(!peer)continue;
  if(performance.now()-peer.at<350&&S.phase!=='count'){
   m.tyaw+=m.r*dt;const s=Math.sin(m.tyaw),c=Math.cos(m.tyaw),dx=(s*m.u+c*m.v)*dt,dz=(c*m.u-s*m.v)*dt;
   m.tx+=dx;m.tz+=dz;m.x+=dx;m.z+=dz;m.prog+=m.u*dt;m.s=m.prog;
  }
  const k=Math.hypot(m.tx-m.x,m.tz-m.z)>15?1:Math.min(1,dt*10);
  m.x+=(m.tx-m.x)*k;m.z+=(m.tz-m.z)*k;m.yaw+=TR.wrapA(m.tyaw-m.yaw)*k;
 }
}
function mateResult(){
 const mp=S.mp,drivers=[...mp.drivers].sort((a,b)=>(a.fin??Infinity)-(b.fin??Infinity));
 $('fin-mate-n').textContent=drivers.length?'Drivers':'';
 $('fin-mate').textContent=drivers.map(m=>m.name+'  '+(m.fin==null?'Racing':time(m.fin))).join('\n');
 S.place=1+S.ahead+drivers.filter(m=>m.fin!=null&&(m.fin<S.clock||m.fin===S.clock&&m.id<mp.uid)).length;
 $('fin-title').textContent=PLACES[S.place];
}
function backToLobby(){
 const mp=S.mp;mp.last=mp.race?.id;
 mp.net.flush?.();mp.race=null;mp.deadline=null;mp.drivers=[];
 if(mp.host){mp.net.set({race:null,go:null});mp.net.flush?.()}
 studioView();show('lobby');lobby();
}
if (new URLSearchParams(location.search).has('test')) window.game = { S, player, driver,clock,trails, get hero(){return hero}, get foes(){return foes}, rivals, hand, tick, camera, renderer, resize, startRace, post, jump() { const s = TR.LEN - 120; const p = TR.at(s, player.loc.lat); Object.assign(player, { x: p.x, z: p.z, yaw: TR.yawAt(s), prog: s }); player.loc = TR.locate(p.x, p.z); }, get opening(){return opening}, setQuality, pacer, set q(v) { setQuality(Math.min(v, Q.length - 1)); } };
boot().catch(e => { console.error(e); $('load-msg').textContent = 'The game could not start. It needs a browser with 3D graphics (WebGL) turned on, such as Chrome, Edge or Safari.'; });
function selectCar(id){
 S.vehicle=Object.hasOwn(specs,id)?id:'concept'; hero.choose(S.vehicle);
 store.set('vehicle',S.vehicle);
 for(const b of $('garage').children)b.setAttribute('aria-checked',b.dataset.car===S.vehicle);
}
$('garage').innerHTML=Object.entries(specs).map(([k,[name]])=>`<button role="radio" data-car="${k}">${name}</button>`).join('');
$('garage').onclick=e=>{if(e.target.dataset.car)selectCar(e.target.dataset.car)};
