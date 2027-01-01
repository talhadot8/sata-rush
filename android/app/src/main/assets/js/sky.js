// The sky, plus haze that takes the colour of the sky behind it.
import * as T from '../vendor/three/three.module.js';
export const SUN = new T.Vector3(0, 1, 0);
// Shared by every material: changing these recolours the haze everywhere.
export const HZ = { hzCool: { value: new Float32Array(3) }, hzWarm: { value: new Float32Array(3) }, hzSun: { value: new Float32Array(3) } };
for (const k in T.ShaderLib) Object.assign(T.ShaderLib[k].uniforms, HZ);
const HAZE = /* glsl */`uniform vec3 hzCool,hzWarm,hzSun; vec3 hazeColor(vec3 d){
  float s=max(dot(normalize(vec3(d.x,0.,d.z)+1e-5),hzSun),-1.)*.5+.5; return mix(hzCool,hzWarm,pow(s,3.2)); }`;
export function setSky(sky) { SUN.fromArray(sky.sun).normalize(); HZ.hzCool.value.set(sky.cool); HZ.hzWarm.value.set(sky.warm); const l = Math.hypot(SUN.x, SUN.z); HZ.hzSun.value.set([SUN.x / l, 0, SUN.z / l]); }
T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';
T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogV = mvPosition.xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogV; uniform float fogDensity; uniform vec3 fogColor;\n' + HAZE + '\n#endif';
T.ShaderChunk.fog_fragment = /* glsl */`#ifdef USE_FOG
  vec3 fw=(vec4(vFogV,0.)*viewMatrix).xyz; float fd=length(vFogV);
  float ff=1.-exp(-fd*fogDensity-fd*fd*fogDensity*fogDensity*.35);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeColor(fw),ff*.94);
#endif`;
export function makeSky(sky) {
  const c3 = v => ({ value: new T.Vector3(...v) });
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { time: { value: 0 }, S: { value: SUN.clone() }, midC: c3(sky.midC), midW: c3(sky.midW), zen: c3(sky.zen), cloud: c3(sky.cloud), litC: c3(sky.litC), litW: c3(sky.litW), glow: c3(sky.glow), disc: c3(sky.disc), cover: { value: sky.cover }, stars: { value: sky.stars }, ...HZ },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: /* glsl */`varying vec3 d; uniform float time,cover,stars; uniform vec3 S,midC,midW,zen,cloud,litC,litW,glow,disc; ${HAZE}
      float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.; a*=.5; } return s; }
      void main(){ vec3 r=normalize(d); float y=max(r.y,0.); float c=max(dot(r,S),0.);
        vec3 hz=hazeColor(r);
        vec3 mid=mix(midC,midW,pow(c,2.));
        vec3 col=mix(hz,mid,smoothstep(0.,.20,y)); col=mix(col,zen,smoothstep(.12,.75,y));
        vec2 q=r.xz/(y+.10); float a=fb(q*vec2(.9,.55)+vec2(time*.004,0.)), b=fb(q*vec2(2.2,.9)+3.);
        float cl=smoothstep(cover,cover+.31,a*.75+b*.32)*smoothstep(.015,.14,y);
        float lit=smoothstep(.85,.40,a);
        vec3 cc=mix(cloud,mix(litC,litW,pow(c,3.)),lit);
        col=mix(col,cc,cl*.82);
        col+=glow*pow(c,24.)*.55+glow*1.6*pow(c,260.)*1.2;
        if(stars>0.){ vec3 g=r*210.; vec3 i=floor(g); float k=h(i.xy+i.z*17.3); col+=vec3(.8,.88,1.)*step(.9965,k)*smoothstep(.55,.1,length(fract(g)-.5))*smoothstep(.05,.35,y)*(1.-cl)*(.5+k*30.-29.6)*1.6; }
        col+=disc*smoothstep(.99955,.9998,c)*(1.-cl*.8);
        if(r.y<0.) col=mix(hz,hz*.22,smoothstep(0.,-.12,r.y));
        gl_FragColor=vec4(col,1.); }` });
  const s = new T.Mesh(new T.SphereGeometry(1, 48, 24), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}
