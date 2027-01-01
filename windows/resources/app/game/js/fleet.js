// Draws a group of cars. Cars of the same model and detail level share one draw call; the halos around the lamps
// and the soft contact shadows are one more call each.
import * as T from 'three';
import { wheelAngle } from './physics.js';
import { addLight } from './post.js';
import { bakeCar } from './carmesh.js';
import { carPaint, carShadow, TABLE, MAX_CARS, ROWS } from './carpaint.js';
import { carParts, readModel } from './garage.js';
import { CARS, carSetup, DEFAULT_CAR } from './cars.js';
import { PAINTS } from './car.js';
const FAR = 900, CLOSE = 25; // metres: beyond FAR a car is under two pixels; within CLOSE its shadow may be in view when it is not
const TURN = Math.PI * 2, FLAT = [0, 0, 0, 0];

class Car {
  constructor(fleet, halo) {
    this.ride = FLAT;
    Object.assign(this, { fleet, halo, model: DEFAULT_CAR, spin: 0, rearSpin: 0, steer: 0, brake: 0, lit: 1, glowing: true });
    this.paint = new T.Color();
    this.accent = new T.Color();
    this.group = new T.Group();
    this.body = new T.Group();
    this.group.add(this.body);
  }

  setPaint(paint, accent) {
    this.accent.set(accent);
    // Graphite is the default swatch. Some cars have a finish of their own with it.
    this.paint.set(paint === PAINTS.graphite[1] ? CARS[this.model].paint ?? paint : paint);
    this.chosen = [paint, accent];
  }

  // Keeps its present look until the new one is loaded. A car that cannot be loaded becomes the default one.
  async choose(model) {
    this.wanted = model;
    try {
      await this.fleet.build(model);
    } catch (error) {
      if (model === DEFAULT_CAR) throw error;

      console.error(error);
      if (this.wanted === model) await this.choose(DEFAULT_CAR);
      return;
    }

    if (this.wanted !== model) return; // another car was chosen meanwhile

    this.model = model;
    if (this.chosen) this.setPaint(...this.chosen);
  }

  // Front and rear wheels may turn at their own speeds
  roll(angles, dSpin, rearRate) {
    const [front, rear] = this.fleet.models[this.model].turns;
    if (angles) {
      this.spin = angles.frontRotation * front % TURN;
      this.rearSpin = angles.rearRotation * rear % TURN;
      return;
    }

    this.rearSpin = ((this.spin === 0 ? 0 : this.rearSpin) + dSpin * rear * rearRate) % TURN;
    this.spin = (this.spin + dSpin * front) % TURN;
  }

  // Where the wheels of the picture sit, front left first
  get hubs() { return this.fleet.models[this.model].hubs; }

  // The inner front wheel turns further. side: 1 left, -1 right
  wheelAngle(side) { return wheelAngle(this.steer, side, carSetup(this.model)); }

  pose({ x, y, z, yaw, pitch = 0, roll = 0, steer = 0, dSpin = 0, rearRate = 1, angles, ride = FLAT, brake = 0, bob = 0 }) {
    this.group.position.set(x, y, z);
    this.group.rotation.set(0, yaw, 0);
    this.group.rotateX(pitch.slope ?? 0);
    this.body.rotation.set(pitch.body ?? pitch, 0, roll);
    this.body.position.y = bob;
    this.roll(angles, dSpin, rearRate);
    this.steer = steer;
    this.brake = brake;
    this.ride = ride; // metres each wheel sits above the road plane: front left, front right, rear left, rear right
  }
}

function quads(places) {
  const geometry = new T.BufferGeometry(), columns = { car: [], spot: [], corner: [], halo: [], tint: [] }, index = [];
  places.forEach(({ car, spot, halo = [0, 0], tint = [0, 0, 0] }, i) => {
    for (const corner of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      columns.car.push(car);
      columns.spot.push(...spot);
      columns.corner.push(...corner);
      columns.halo.push(...halo);
      columns.tint.push(...tint);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map(k => i * 4 + k));
  });

  const sizes = { car: 1, spot: 3, corner: 2, halo: 2, tint: 3 };
  for (const key in columns) geometry.setAttribute(key, new T.Float32BufferAttribute(columns[key], sizes[key]));
  geometry.setAttribute('position', geometry.attributes.spot);
  geometry.setIndex(index);
  return geometry;
}

// Soft contact shadow under the car
function contactShade() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 224;
  const g = canvas.getContext('2d');
  g.filter = 'blur(13px)';
  g.fillStyle = 'rgba(0,0,0,.85)';
  g.fillRect(27, 30, 74, 164);
  return new T.CanvasTexture(canvas);
}

const unlit = (map, table, vertexShader, options) => new T.ShaderMaterial({
  uniforms: { map: { value: map }, uCar: { value: table } }, transparent: true, depthWrite: false, ...options,
  vertexShader: `attribute float car; attribute vec3 spot,tint; attribute vec2 corner,halo; varying vec2 vU; varying vec3 vC; ${TABLE}
    void main(){ int c=int(car)*${ROWS}; vU=corner; vC=tint; ${vertexShader} }`,
  fragmentShader: 'varying vec2 vU; varying vec3 vC; uniform sampler2D map; void main(){ vec4 t=texture2D(map,vU); gl_FragColor=vec4(t.rgb*vC,t.a); }',
});
const ROW = (row, v) => `vec3(dot(uCar[c+${row}],${v}),dot(uCar[c+${row + 1}],${v}),dot(uCar[c+${row + 2}],${v}))`;

export class Fleet {
  // file: which model of a car this fleet draws, see cars.js. halo: how large the lamps' glow is, [front, tail, extra tail when braking]
  constructor({ count, file, mats, ringSides, glowMap, glass, halo, detail, receiveShadow }) {
    Object.assign(this, { file, mats, ringSides, detail, receiveShadow, tread: { value: null } });
    this.table = new Float32Array(MAX_CARS * ROWS * 4);
    this.solid = carPaint({ table: this.table, tread: this.tread });
    this.glass = carPaint({ table: this.table, tread: this.tread, glass });
    this.shadow = carShadow(this.table);
    this.models = {}; // ready to draw
    this.building = {};
    this.frustum = new T.Frustum();
    this.view = new T.Matrix4();
    this.sphere = new T.Sphere(new T.Vector3(), 3.2);
    this.object = new T.Group(); // stays at the origin: the shader places every car in the world itself
    this.object.matrixWorldAutoUpdate = false;
    this.cars = Array.from({ length: count }, () => new Car(this, halo));
    this.addSoftParts(glowMap, halo);
  }

  addSoftParts(glowMap, [front, tail, braking]) {
    const all = this.cars.map((_, car) => car), sides = [1, -1];
    const lamps = all.flatMap(car => sides.flatMap(side => [
      { car, spot: [side, 1, 0], halo: [tail, braking], tint: [.6, .03, .015] }, // side, tail or head. The place is in the table
      { car, spot: [side, 0, 0], halo: [front, 0], tint: [.2, .32, .5] },
    ]));
    const shades = all.map(car => ({ car, spot: [0, .03, .2] }));

    this.add(new T.Mesh(quads(lamps), unlit(glowMap, this.table, `vec4 at=vec4(uCar[c+13+int(spot.y)].xyz,1.); at.x*=spot.x; vec4 eye=viewMatrix*vec4(${ROW(3, 'at')},1.);
      eye.xy+=(corner-.5)*(halo.x+halo.y*uCar[c+7].x)*uCar[c+7].z; gl_Position=projectionMatrix*eye;`, addLight({}))));
    const ground = this.add(new T.Mesh(quads(shades), unlit(contactShade(), this.table, `vec4 at=vec4(spot+vec3(corner.x-.5,0.,.5-corner.y)*vec3(3.1,0.,5.6)*uCar[c+7].w,1.);
      gl_Position=projectionMatrix*viewMatrix*vec4(${ROW(0, 'at')},1.);`, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    ground.renderOrder = 1;
  }

  add(mesh) {
    mesh.frustumCulled = false;
    mesh.matrixWorldAutoUpdate = false;
    this.object.add(mesh);
    return mesh;
  }

  // Reads and merges a model the first time a car of this fleet uses it
  async build(model) {
    this.building[model] ??= this.load(model);
    try {
      await this.building[model];
    } catch (error) {
      delete this.building[model]; // so that the next time can try again
      throw error;
    }
  }

  async load(model) {
    const { model: file, rivalModel = file } = CARS[model], name = this.file === 'rivalModel' ? rivalModel : file;
    const shape = carParts(model, name && await readModel(name), this.mats, this.ringSides), { hubs, radius, lamps } = shape;
    const { attributes, levels, caster } = bakeCar(shape, this.detail);
    if (shape.tread) this.tread.value = shape.tread;
    // turns: a wheel that is drawn smaller than it drives turns faster
    const turns = radius.map(drawn => carSetup(model).wheelRadius / drawn);
    this.models[model] = { hubs, lamps, turns, levels: this.assemble(attributes, levels, caster) };
  }

  assemble(attributes, levels, caster) {
    return levels.map((level, i) => {
      const cars = new T.InstancedBufferAttribute(new Float32Array(this.cars.length), 1).setUsage(T.DynamicDrawUsage);
      const part = (indices, material) => {
        const geometry = new T.InstancedBufferGeometry();
        for (const key in attributes) geometry.setAttribute(key, attributes[key]);
        geometry.setAttribute('car', cars);
        geometry.setIndex(indices);
        const mesh = this.add(new T.Mesh(geometry, material));
        mesh.visible = false;
        mesh.receiveShadow = this.receiveShadow;
        return mesh;
      };

      const meshes = [part([...level.solid, ...caster], this.solid)];
      this.castSimply(meshes[0], level.solid.length, caster.length, i === levels.length - 1 && levels.length > 1);
      if (level.glass.length) {
        meshes.push(part(level.glass, this.glass));
        meshes[1].renderOrder = 2;
      }
      return { meshes, cars, count: 0 };
    });
  }

  // The shadow is drawn from a simpler shape, kept at the end of the same index
  castSimply(mesh, drawn, caster, tooFar) {
    mesh.geometry.setDrawRange(0, drawn);
    mesh.castShadow = !tooFar;
    mesh.customDepthMaterial = this.shadow;
    mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(drawn, caster);
    mesh.onAfterShadow = () => mesh.geometry.setDrawRange(0, drawn);
  }

  write(car, i, shown) {
    const { hubs, lamps } = this.models[car.model];
    const { table } = this, at = i * ROWS * 4, root = car.group.matrixWorld.elements, body = car.body.matrixWorld.elements;
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 4; k++) {
        table[at + row * 4 + k] = root[k * 4 + row];
        table[at + 12 + row * 4 + k] = body[k * 4 + row];
      }
    }

    table[at + 24] = car.spin;
    table[at + 25] = car.rearSpin;
    table[at + 26] = car.wheelAngle(1);
    table[at + 27] = car.wheelAngle(-1);
    table[at + 28] = car.brake;
    table[at + 29] = car.lit;
    table[at + 30] = shown && car.glowing && lamps ? 1 : 0;
    table[at + 31] = shown ? 1 : 0;
    car.paint.toArray(table, at + 32);
    car.accent.toArray(table, at + 36);
    for (let k = 0; k < 4; k++) table[at + 40 + k] = car.ride[k];
    for (let k = 0; k < 3; k++) {
      table[at + 44 + k] = hubs[0][k];
      table[at + 48 + k] = hubs[2][k];
      table[at + 52 + k] = lamps?.[0][k] ?? 0;
      table[at + 56 + k] = lamps?.[1][k] ?? 0;
    }
  }

  inSight(car, distance) {
    if (!car.group.visible || distance > FAR) return false;
    if (distance < CLOSE) return true;

    this.sphere.center.copy(car.group.position);
    return this.frustum.intersectsSphere(this.sphere);
  }

  // Call once the cars and the camera are in place, before drawing
  update(camera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const zoom = 1.73 / camera.projectionMatrix.elements[5]; // how much smaller things look than through a 60 degree lens
    for (const model in this.models) for (const level of this.models[model].levels) level.count = 0;

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      car.group.updateMatrixWorld();
      const distance = car.group.position.distanceTo(camera.position), shown = this.inSight(car, distance);
      this.write(car, i, shown);
      if (!shown) continue;

      const { levels } = this.models[car.model];
      let n = 0;
      while (n < levels.length - 1 && distance * zoom > this.detail.reach[n]) n++;
      this.list(levels[n], i);
    }

    for (const model in this.models) for (const level of this.models[model].levels) this.show(level);
  }

  list(level, i) {
    if (level.cars.array[level.count] !== i) {
      level.cars.array[level.count] = i;
      level.cars.needsUpdate = true;
    }
    level.count++;
  }

  show(level) {
    for (const mesh of level.meshes) {
      mesh.visible = level.count > 0;
      mesh.geometry.instanceCount = level.count;
    }
  }
}
