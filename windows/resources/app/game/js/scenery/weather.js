// The sea with its lighthouse, and falling snow.
import * as T from 'three';
import * as TX from '../textures.js';
import { REFLECTED } from './batch.js';
import { lit, painted } from './paint.js';
import { join } from './shapes.js';

export function addSea({ M, scene, maxAniso, paint, light }) {
  const waves = TX.waves();
  waves.repeat.set(170, 90);
  waves.anisotropy = maxAniso;

  const water = new T.Mesh(new T.PlaneGeometry(6400, 3400).rotateX(-Math.PI / 2).translate(0, 0, M.sea + 1690), new T.MeshStandardMaterial({ color: 0x0b4f66, roughness: .28, metalness: .1, normalMap: waves, normalScale: new T.Vector2(.4, .4), envMapIntensity: 1.1 }));
  water.name = 'sea';
  water.layers.enable(REFLECTED);
  scene.add(water);

  const foot = [560, -1, M.sea + 60], red = 0xb3221c, bands = [];
  for (let i = 0; i < 6; i++) bands.push(painted(new T.CylinderGeometry(3 - i * .25 - .25, 3 - i * .25, 5, 16, 1, true).translate(0, 2.5 + i * 5, 0), i % 2 ? red : 0xeef0f2, .5));
  const tower = join([...bands, painted(new T.ConeGeometry(2, 1.8, 14).translate(0, 33, 0), red, .5)]).translate(...foot);
  paint.put(tower);
  light.put(lit(new T.CylinderGeometry(1.2, 1.2, 2.4, 14).translate(0, 31, 0), [4, 3.6, 2.4]).translate(...foot));
  return t => waves.offset.set(t * .012, t * .02);
}

export function addSnowfall({ scene, kit }) {
  const flakes = Float32Array.from({ length: 2600 * 3 }, () => Math.random() * 44), uniforms = { cam: { value: new T.Vector3() }, t: { value: 0 }, tall: kit.tall };
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: 'uniform vec3 cam; uniform float t,tall; varying float a; void main(){ vec3 q=position+vec3(sin(t*.7+position.y)*.8-t*1.6,-t*2.4,cos(t*.5+position.x)*.8); q=mod(q-cam,44.)-22.+cam; vec4 v=viewMatrix*vec4(q,1.); float d=-v.z; a=smoothstep(.6,3.,d)*smoothstep(22.,12.,d); gl_PointSize=tall*clamp(.032/max(d,.4),.001,.00625); gl_Position=projectionMatrix*v; }',
    fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.95,.97,1.),a*.8*smoothstep(1.,.3,d)); }',
  });

  const snow = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(flakes, 3)), material);
  snow.name = 'snowfall';
  snow.frustumCulled = false;
  scene.add(snow);
  return (t, eye) => {
    uniforms.t.value = t;
    uniforms.cam.value.copy(eye);
  };
}
