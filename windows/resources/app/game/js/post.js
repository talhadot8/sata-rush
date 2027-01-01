// Final picture. The scene is drawn once with multisampling at the render size. Contact shading, wet-road reflections,
// light shafts and bloom are worked out from it at half size or less. The last pass brings it up to the size of the
// screen and adds speed blur, film tone curve, lens flare and just enough noise to hide colour steps in the sky.
import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export const GLOW_CAP = 1.8; // brightest light bloom may spread, 1 is white
const SKY = '.99999'; // depth from which a pixel is sky
const BLOOM_WIDTH = 512, BLOOM = [.2, .27, .46, .32, .38, .36, .4]; // pixels across, and the strength of each width of glow from narrow to wide

// Points are sized for the canvas. This corrects them when the picture is drawn at another height.
export const POINT_SHARE = new Float32Array([1]);
T.ShaderLib.points.uniforms.pointShare = { value: POINT_SHARE };
T.ShaderLib.points.vertexShader = T.ShaderLib.points.vertexShader
  .replace('uniform float size;', 'uniform float size; uniform float pointShare[1];')
  .replace('gl_PointSize = size;', 'gl_PointSize = size*pointShare[0];');

// Glossy ground writes how reflective it is into the picture's spare channel, for the reflection step to read.
export function glossy(m, from, to) {
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a=1.-smoothstep(${from.toFixed(3)},${to.toFixed(3)},roughnessFactor);`); };
  m.customProgramCacheKey = () => 'glossy' + from + to; return m;
}
// Light added on top of a surface must leave that channel alone.
export const addLight = o => ({ ...o, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, transparent: true, depthWrite: false });

const VERTEX = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
const COMMON = /* glsl */`varying vec2 u; uniform sampler2D tDepth; uniform mat4 P,iP;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715)))); }
  vec3 at(vec2 q,float z){ vec4 p=iP*vec4(vec3(q,z)*2.-1.,1.); return p.xyz/p.w; }
  vec3 at(vec2 q){ return at(q,textureLod(tDepth,q,0.).r); }
  float zAt(float d){ vec2 p=vec2(iP[2][2]*(d*2.-1.)+iP[3][2],iP[2][3]*(d*2.-1.)+iP[3][3]); return p.x/p.y; }`;

// The picture at quarter size, with the share of sky in the fourth channel. Reflections and light shafts read it blurred.
const COPY = /* glsl */`varying vec2 u; uniform sampler2D t,tDepth; uniform vec2 px;
  vec4 S(vec2 q){ return vec4(min(texture2D(t,q).rgb,vec3(24.)),step(${SKY},textureLod(tDepth,q,0.).r)); }
  void main(){ gl_FragColor=(S(u+px)+S(u-px)+S(u+vec2(px.x,-px.y))+S(u+vec2(-px.x,px.y)))*.25; }`;

const SHADE = COMMON + /* glsl */`uniform float asp;
  void main(){ float d=textureLod(tDepth,u,0.).r; if(d>=${SKY}){ gl_FragColor=vec4(1.,5000.,0.,1.); return; }
    vec3 p=at(u,d); if(p.z<-110.){ gl_FragColor=vec4(1.,-p.z,0.,1.); return; }
    vec2 e=1.5/vec2(textureSize(tDepth,0));
    vec3 r=at(u+vec2(e.x,0.))-p,l=p-at(u-vec2(e.x,0.)),t=at(u+vec2(0.,e.y))-p,b=p-at(u-vec2(0.,e.y));
    vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
    float R=.95,rad=min(R*P[1][1]*.5/-p.z,.16),a0=ign(gl_FragCoord.xy)*6.2832,s=0.;
    for(int i=0;i<8;i++){ float k=(float(i)+.5)/8.,a=a0+float(i)*2.39996; vec3 v=at(u+vec2(cos(a)/asp,sin(a))*rad*k)-p; float vv=dot(v,v),f=max(0.,1.-vv/(R*R)); s+=f*f*max(0.,dot(v,n)-.012-.0012*-p.z)/(vv+.012); }
    gl_FragColor=vec4(mix(max(0.,1.-s*.24),1.,smoothstep(45.,110.,-p.z)),-p.z,0.,1.); }`;

// What glossy ground mirrors, and how sure that is. How strongly it shows is decided at full size, in JOIN.
const REFLECT = COMMON + /* glsl */`uniform sampler2D t,tSmall; uniform vec3 up; uniform float time;
  void main(){ gl_FragColor=vec4(0.); float gl=1.-texture2D(t,u).a,d=textureLod(tDepth,u,0.).r; if(gl<.02||d>=${SKY}) return;
    vec3 p=at(u,d),v=normalize(p); float j=ign(gl_FragCoord.xy+time*37.); vec3 n=normalize(up+vec3(0.,0.,(j-.5)*.035*(1.2-gl))),r=reflect(v,n);
    float k=.22*(1.+j*.4),k0=0.; vec2 q=u; bool hit=false; vec4 s;
    for(int i=0;i<20;i++){ vec3 a=p+r*k; if(a.z>-.2) break; s=P*vec4(a,1.); q=s.xy/s.w*.5+.5; if(q.x<0.||q.x>1.||q.y>1.||q.y<0.) break;
      float g=zAt(textureLod(tDepth,q,0.).r)-a.z; if(g>.04&&g<.5+k*.4){ hit=true; break; } k0=k; k*=1.33; }
    float ok=0.;
    if(hit){ for(int i=0;i<5;i++){ float m=(k0+k)*.5; s=P*vec4(p+r*m,1.); q=s.xy/s.w*.5+.5; if(zAt(textureLod(tDepth,q,0.).r)-(p+r*m).z>.04) k=m; else k0=m; } ok=1.; }
    else if(q.x>=0.&&q.x<=1.&&q.y<=1.&&textureLod(tDepth,q,0.).r>=${SKY}) ok=.7;
    if(ok<=0.) return;
    float lod=clamp(log2(1.+k*(1.25-gl)*1.1)-1.,0.,4.),st=min(.03,.006+k*.0008)*(1.3-gl);
    vec3 c=textureLod(tSmall,q,lod).rgb*.4+textureLod(tSmall,q+vec2(0.,st),lod+.5).rgb*.3+textureLod(tSmall,q-vec2(0.,st),lod+.5).rgb*.3;
    ok*=smoothstep(0.,.07,q.x)*smoothstep(1.,.93,q.x)*smoothstep(1.,.86,q.y); gl_FragColor=vec4(min(c,vec3(9.))*ok,ok); }`;

const RAYS = /* glsl */`varying vec2 u; uniform sampler2D tSmall; uniform vec2 sun; uniform float asp;
  void main(){ vec2 d=(sun-u)/16.*min(1.,.9/max(length(sun-u),.001)); float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); vec2 q=u+d*j; vec3 s=vec3(0.); float w=1.;
    for(int i=0;i<16;i++){ vec4 c=textureLod(tSmall,q,0.); if(q.x>0.&&q.x<1.&&q.y<1.) s+=min(max(c.rgb-.75,0.),vec3(5.))*c.a*w; q+=d; w*=.94; }
    gl_FragColor=vec4(s/16.*smoothstep(1.15,.0,length((u-sun)*vec2(asp*.7,1.))),1.); }`;

// Half-size shading and reflections are blended back along the edges of things: the nearer a neighbour's distance, the more it counts
const JOIN = COMMON + /* glsl */`uniform sampler2D t,tShade,tReflect; uniform vec3 up; uniform float wet;
  void main(){ vec4 c=texture2D(t,u); float d=textureLod(tDepth,u,0.).r; if(d>=${SKY}){ gl_FragColor=vec4(c.rgb,1.); return; }
    float z=-zAt(d),s=0.,w=0.,gl=wet>0.?1.-c.a:0.; vec2 e=1./vec2(textureSize(tShade,0)); vec4 r=vec4(0.);
    for(int i=0;i<4;i++){ vec2 q=u+e*(vec2(float(i&1),float(i>>1))-.5); vec2 a=texture2D(tShade,q).rg; float k=1./(.02+abs(a.y-z)/z); s+=a.x*k; w+=k; if(gl>.02) r+=texture2D(tReflect,q)*k; }
    vec3 col=c.rgb*mix(s/w,1.,smoothstep(1.2,4.,max(c.r,max(c.g,c.b))));
    if(gl>.02){ r/=w; float fr=.04+.96*pow(1.-max(dot(-normalize(at(u,d)),up),0.),5.),k=clamp(fr*gl,0.,.92); col=col*(1.-k*r.a)+r.rgb*k; }
    gl_FragColor=vec4(col,1.); }`;

// Only what is brighter than white glows. The sun and its glints are over ten times brighter than anything else:
// uncapped, their glow covers the road.
const BLOOM_PICK = /* glsl */`varying vec2 u; uniform sampler2D t,tRays; uniform vec2 px; uniform float ray;
  vec3 pick(vec2 q){ vec3 c=texture2D(t,q).rgb+texture2D(tRays,q).rgb*ray; c*=min(1.,${GLOW_CAP.toFixed(1)}/max(max(c.r,c.g),max(c.b,.001))); return c*smoothstep(1.04,1.05,dot(c,vec3(.2126,.7152,.0722))); }
  void main(){ gl_FragColor=vec4((pick(u+px*vec2(.5,.5))+pick(u+px*vec2(-.5,.5))+pick(u+px*vec2(.5,-.5))+pick(u-px*.5))*.25,1.); }`;
// Every mipmap of the bright parts is one width of glow. Four reads placed between the pixels enlarge each one smoothly.
const BLOOM_SPREAD = /* glsl */`varying vec2 u; uniform sampler2D t;
  vec3 level(float lod){ vec2 size=vec2(textureSize(t,int(lod))),p=u*size-.5,f=fract(p),c=p-f+.5,g=1.-f;
    vec2 w0=g*g*g/6.,w1=(4.+f*f*(3.*f-6.))/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,s0=w0+w1,s1=w2+w3,a=(c-1.+w1/s0)/size,b=(c+1.+w3/s1)/size;
    return (textureLod(t,a,lod).rgb*s0.x+textureLod(t,vec2(b.x,a.y),lod).rgb*s1.x)*s0.y+(textureLod(t,vec2(a.x,b.y),lod).rgb*s0.x+textureLod(t,b,lod).rgb*s1.x)*s1.y; }
  void main(){ gl_FragColor=vec4(${BLOOM.map((strength, i) => `level(${i + 1}.)*${strength.toFixed(3)}`).join('+')},1.); }`;

// Speed blur pulls the edges of the picture towards its centre, and leaves the player's car alone. Two rounds of eight
// reads act like 64: the first fills the gaps the second leaves, so neither has to hide them with noise.
const SMEAR = /* glsl */`uniform float speed,asp; uniform vec2 centre; uniform vec4 car;
  float smear(vec2 q){ return speed*smoothstep(.10,.57,length((q-centre)*vec2(asp*.62,1.)))*smoothstep(.93,1.5,length((q-car.xy)/car.zw)); }`;
const STREAK = /* glsl */`varying vec2 u; uniform sampler2D tDiffuse; ${SMEAR}
  void main(){ vec2 d=(u-centre)*smear(u)*.15; vec3 c=vec3(0.); for(int i=0;i<8;i++) c+=min(texture2D(tDiffuse,u+d*((float(i)+.5)/8.-.5)).rgb,vec3(12.)); gl_FragColor=vec4(c*.125,1.); }`;

const FINAL_VERTEX = /* glsl */`varying vec2 u; flat varying float vFlare; uniform sampler2D tRays; uniform vec2 sun; uniform float flare;
  void main(){ u=uv; vFlare=flare>.001?flare*clamp(dot(textureLod(tRays,clamp(sun,.01,.99),0.).rgb,vec3(.4)),0.,1.):0.; gl_Position=vec4(position.xy,0.,1.); }`;
const FINAL = /* glsl */`varying vec2 u; flat varying float vFlare; uniform sampler2D tDiffuse,tStreak,tRays,tBloom; uniform float time,expo,ray,sharp,fade; uniform vec2 sun,px; ${SMEAR}
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
  vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  vec3 S(vec2 q){ return min(texture2D(tDiffuse,q).rgb,vec3(12.)); }
  // Bicubic enlargement in five reads. The curve is steeper than usual, which also sharpens.
  const float K=-.8;
  vec3 enlarge(vec2 q){ vec2 p=q/px,c=floor(p-.5)+.5,f=p-c,w0=K*f*(1.-f)*(1.-f),w1=1.+f*f*((K+2.)*f-K-3.),w3=K*f*f*(1.-f),w2=1.-w0-w1-w3,w=w1+w2;
    vec2 a=(c-1.)*px,m=(c+w2/w)*px,b=(c+2.)*px; vec3 mid=S(m);
    vec4 s=vec4(mid,1.)*w.x*w.y+vec4(S(vec2(m.x,a.y)),1.)*w.x*w0.y+vec4(S(vec2(a.x,m.y)),1.)*w0.x*w.y+vec4(S(vec2(b.x,m.y)),1.)*w3.x*w.y+vec4(S(vec2(m.x,b.y)),1.)*w.x*w3.y;
    return clamp(s.rgb/s.a,mid*.5,mid*1.6+.02); }
  vec3 sharpen(vec2 q){ vec3 c=texture2D(tDiffuse,q).rgb,b=(S(q+vec2(px.x,0.))+S(q-vec2(px.x,0.))+S(q+vec2(0.,px.y))+S(q-vec2(0.,px.y)))*.25,e=c-b; return max(c+e*sharp/(1.+abs(e)*3.),0.); }
  float ring(vec2 q,float r,float w){ return smoothstep(w,0.,abs(length(q)-r)); }
  void main(){ float a=smear(u); vec3 c=vec3(0.);
    if(a>.001){ vec2 d=(u-centre)*a; for(int i=0;i<8;i++) c+=texture2D(tStreak,u-d*((float(i)+.5)/8.)).rgb; c*=.125; }
    else c=sharp>0.?sharpen(u):enlarge(u);
    c+=texture2D(tBloom,u).rgb+texture2D(tRays,u).rgb*ray;
    if(vFlare>.002){ vec2 A=vec2(asp,1.),s=(sun-.5)*A,p=(u-.5)*A; vec3 f=vec3(0.);
      f+=vec3(1.,.55,.25)*exp(-abs(p.y-s.y)*90.)*exp(-abs(p.x-s.x)*2.6)*.5;
      f+=vec3(.25,.6,.35)*smoothstep(.09,.0,length(p+s*.45))*.10+vec3(.9,.45,.2)*ring(p+s*.8,.10,.02)*.07+vec3(.3,.4,.9)*smoothstep(.17,.05,length(p+s*1.25))*.06+vec3(1.,.6,.3)*smoothstep(.035,.0,length(p-s*.45))*.12;
      c+=f*vFlare; }
    vec2 q=u-.5; c*=1.-dot(q,q)*.75; c=film(c*expo*.82); c=mix(c,c*c*(3.-2.*c),.22);
    c=mix(12.92*c,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(u+.37)-.5)*.004; gl_FragColor=vec4(c*fade,1.); }`;

const val = v => ({ value: v });
const pass = (name, uniforms, fragmentShader, vertexShader = VERTEX) => new T.ShaderMaterial({ name, uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false });

export function buildPost(renderer) {
  const light = { type: T.UnsignedInt101111Type, format: T.RGBFormat, depthBuffer: false }; // colour only, half the memory of half-float
  const half = { type: T.HalfFloatType, depthBuffer: false };
  const target = options => new T.WebGLRenderTarget(4, 4, options);
  const depth = new T.DepthTexture(4, 4);
  const main = target({ type: T.HalfFloatType, samples: 4, depthTexture: depth }), joined = target(light), streakRT = target(light);
  const small = target({ ...half, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const shadeRT = target({ ...half, format: T.RGFormat }), reflectRT = target(half), raysRT = target(light);
  const bright = target({ ...light, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), glow = target(light);

  const view = { P: val(new T.Matrix4()), iP: val(new T.Matrix4()), tDepth: val(depth) }, upward = val(new T.Vector3(0, 1, 0)), asp = val(1.6), time = val(0), sun = val(new T.Vector2()), ray = val(0);
  const copy = pass('copy', { t: val(main.texture), tDepth: val(depth), px: val(new T.Vector2()) }, COPY);
  const shade = pass('shade', { ...view, asp }, SHADE);
  const reflect = pass('reflect', { ...view, t: val(main.texture), tSmall: val(small.texture), up: upward, time }, REFLECT);
  const rays = pass('rays', { tSmall: val(small.texture), sun, asp }, RAYS);
  const join = pass('join', { ...view, t: val(main.texture), tShade: val(shadeRT.texture), tReflect: val(reflectRT.texture), up: upward, wet: val(1) }, JOIN);
  const pick = pass('bloom pick', { t: val(joined.texture), tRays: val(raysRT.texture), px: val(new T.Vector2()), ray }, BLOOM_PICK);
  const spread = pass('bloom spread', { t: val(bright.texture) }, BLOOM_SPREAD);
  const u = { tDiffuse: val(joined.texture), tStreak: val(streakRT.texture), tRays: val(raysRT.texture), tBloom: val(glow.texture), speed: val(0), centre: val(new T.Vector2(.5, .56)), car: val(new T.Vector4(.5, .32, .2, .2)), time, expo: val(1), asp, sun, ray, flare: val(0), sharp: val(0) /* only for a picture that is not enlarged */, fade: val(1), px: val(new T.Vector2(1, 1)) };
  const streak = pass('speed blur', u, STREAK);
  const final = pass('final', u, FINAL, FINAL_VERTEX);

  const quad = new FullScreenQuad(), V = new T.Vector3();
  const draw = (material, to) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };

  function lookFrom(camera) {
    camera.updateMatrixWorld();
    view.P.value.copy(camera.projectionMatrix);
    view.iP.value.copy(camera.projectionMatrixInverse);
    upward.value.copy(post.up).transformDirection(camera.matrixWorldInverse);
  }

  // How strongly the sun shines into the lens, and where it is in the picture
  function aimRays(camera) {
    if (!post.sun || !post.ray) return 0;

    const ahead = -V.copy(post.sun).transformDirection(camera.matrixWorldInverse).z;
    const strength = post.ray * T.MathUtils.smoothstep(ahead, .15, .6);
    V.copy(post.sun).multiplyScalar(1000).add(camera.position).project(camera);
    sun.value.set(V.x / 2 + .5, V.y / 2 + .5);
    return strength;
  }

  // Contact shading, reflections and light shafts: the best four graphics levels
  function refine(camera) {
    lookFrom(camera);
    draw(copy, small);
    draw(shade, shadeRT);
    const wet = join.uniforms.wet.value = post.glossy ? 1 : 0;
    if (wet) draw(reflect, reflectRT);
    ray.value = aimRays(camera);
    if (ray.value) draw(rays, raysRT);
    draw(join, joined);
  }

  const post = {
    tall: val(4), // height of the picture in pixels, for anything that sizes points itself
    u, up: new T.Vector3(0, 1, 0), rp: { scene: null, camera: null },
    detail: 1, // 0 leaves out everything but bloom
    glossy: true, // whether any ground in this scene mirrors
    sun: null, ray: 0,
    // width and height of the picture in pixels, before it is enlarged to the canvas
    setSize(width, height) {
      const size = (rt, share) => rt.setSize(Math.max(2, width / share | 0), Math.max(2, height / share | 0));
      size(main, 1);
      size(joined, 1);
      size(streakRT, 1);
      for (const rt of [shadeRT, reflectRT]) size(rt, 2);
      for (const rt of [small, raysRT]) size(rt, 4);
      copy.uniforms.px.value.set(1 / width, 1 / height);
      bright.setSize(BLOOM_WIDTH, Math.max(1, Math.round(BLOOM_WIDTH * height / width / 32)) * 32);
      glow.setSize(bright.width / 2, bright.height / 2);
      u.px.value.set(1 / width, 1 / height);
      pick.uniforms.px.value.set(.5 / bright.width, .5 / bright.height);
      asp.value = width / height;
      u.sharp.value = width === renderer.domElement.width ? .35 : 0;
      POINT_SHARE[0] = height / renderer.domElement.height;
      post.tall.value = height;
    },
    // Compiles every material of a scene without blocking. A program also depends on where it will draw.
    compile(scene, camera) {
      renderer.setRenderTarget(main);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      return ready;
    },
    render() {
      const { scene, camera } = post.rp;
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      ray.value = 0;
      if (post.detail) refine(camera);
      const picture = post.detail ? joined : main;
      pick.uniforms.t.value = u.tDiffuse.value = picture.texture;
      u.flare.value = ray.value;
      draw(pick, bright);
      draw(spread, glow);
      if (u.speed.value) draw(streak, streakRT);
      draw(final, null);
    },
  };
  return post;
}
