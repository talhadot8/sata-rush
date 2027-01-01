// Final picture. The scene is drawn once with multisampling, then: contact shading and wet-road reflections
// worked out from the depth of the picture, light shafts, bloom, speed blur, film tone curve, lens flare and grain.
import * as T from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
const COMMON = /* glsl */`varying vec2 u; uniform sampler2D tDepth; uniform mat4 P,iP;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715)))); }
  vec3 at(vec2 q,float z){ vec4 p=iP*vec4(vec3(q,z)*2.-1.,1.); return p.xyz/p.w; }
  vec3 at(vec2 q){ return at(q,textureLod(tDepth,q,0.).r); }
  float zAt(float d){ vec2 p=vec2(iP[2][2]*(d*2.-1.)+iP[3][2],iP[2][3]*(d*2.-1.)+iP[3][3]); return p.x/p.y; }`;
const mat = (uniforms, fragmentShader) => new T.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false });
const val = v => ({ value: v });
export const GLOW_CAP = 1.8; // brightest light bloom may spread, 1 is white

// Glossy ground writes how reflective it is into the picture's spare channel, for the reflection step to read.
export function glossy(m, from, to) {
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a=1.-smoothstep(${from.toFixed(3)},${to.toFixed(3)},roughnessFactor);`); };
  m.customProgramCacheKey = () => 'glossy' + from + to; return m;
}
// Light added on top of a surface must leave that channel alone.
export const addLight = o => ({ ...o, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, transparent: true, depthWrite: false });

export function buildPost(renderer) {
  const half = { type: T.HalfFloatType, depthBuffer: false }, depth = new T.DepthTexture(4, 4);
  const main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, depthTexture: depth }), out = new T.WebGLRenderTarget(4, 4, half);
  const small = new T.WebGLRenderTarget(4, 4, { ...half, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), shadeRT = new T.WebGLRenderTarget(4, 4, half), rayRT = new T.WebGLRenderTarget(4, 4, half);
  const quad = new FullScreenQuad(), cam = { P: val(new T.Matrix4()), iP: val(new T.Matrix4()), tDepth: val(depth) };
  const copy = mat({ t: val(main.texture) }, 'varying vec2 u; uniform sampler2D t; void main(){ gl_FragColor=vec4(min(texture2D(t,u).rgb,vec3(24.)),1.); }');
  const shade = mat({ ...cam, asp: val(1.6) }, COMMON + /* glsl */`uniform float asp;
    void main(){ float d=textureLod(tDepth,u,0.).r; if(d>=.99999){ gl_FragColor=vec4(1.,5000.,0.,1.); return; }
      vec3 p=at(u,d); vec2 e=1./vec2(textureSize(tDepth,0)); e*=1.5;
      vec3 r=at(u+vec2(e.x,0.))-p,l=p-at(u-vec2(e.x,0.)),t=at(u+vec2(0.,e.y))-p,b=p-at(u-vec2(0.,e.y));
      vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
      float R=.95,rad=min(R*P[1][1]*.5/-p.z,.16),a0=ign(gl_FragCoord.xy)*6.2832,s=0.;
      for(int i=0;i<12;i++){ float k=(float(i)+.5)/12.,a=a0+float(i)*2.39996; vec3 v=at(u+vec2(cos(a)/asp,sin(a))*rad*k)-p; float vv=dot(v,v),f=max(0.,1.-vv/(R*R)); s+=f*f*max(0.,dot(v,n)-.012-.0012*-p.z)/(vv+.012); }
      float ao=max(0.,1.-s*.16); gl_FragColor=vec4(mix(ao,1.,smoothstep(45.,110.,-p.z)),-p.z,0.,1.); }`);
  const rays = mat({ t: val(small.texture), tDepth: val(depth), sun: val(new T.Vector2()), asp: val(1.6) }, /* glsl */`varying vec2 u; uniform sampler2D t,tDepth; uniform vec2 sun; uniform float asp;
    void main(){ vec2 d=(sun-u)/28.*min(1.,.9/max(length(sun-u),.001)); float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); vec2 q=u+d*j; vec3 s=vec3(0.); float w=1.;
      for(int i=0;i<28;i++){ if(textureLod(tDepth,q,0.).r>=.99999&&q.x>0.&&q.x<1.&&q.y<1.) s+=min(max(textureLod(t,q,1.).rgb-.75,0.),vec3(5.))*w; q+=d; w*=.965; }
      gl_FragColor=vec4(s/28.*smoothstep(1.15,.0,length((u-sun)*vec2(asp*.7,1.))),1.); }`);
  const join = mat({ ...cam, t: val(main.texture), tSmall: val(small.texture), tShade: val(shadeRT.texture), tRays: val(rayRT.texture), up: val(new T.Vector3(0, 1, 0)), ray: val(0), wet: val(1), time: val(0) }, COMMON + /* glsl */`uniform sampler2D t,tSmall,tShade,tRays; uniform vec3 up; uniform float ray,wet,time;
    void main(){ vec4 c=texture2D(t,u); float d=textureLod(tDepth,u,0.).r; vec3 col=c.rgb;
      if(d<.99999){ float z=-zAt(d); vec2 e=1./vec2(textureSize(tShade,0)); float s=0.,w=0.;
        for(int i=0;i<4;i++){ vec2 q=texture2D(tShade,u+e*(vec2(float(i&1),float(i>>1))*2.-1.)).rg; float k=1./(.02+abs(q.y-z)/z); s+=q.x*k; w+=k; }
        col*=mix(s/w,1.,smoothstep(1.2,4.,max(c.r,max(c.g,c.b))));
        float gl=clamp(1.-c.a,0.,1.);
        if(gl>.02){ vec3 p=at(u,d),v=normalize(p),n=up; float j=ign(gl_FragCoord.xy+time*37.); n=normalize(n+vec3(0.,0.,(j-.5)*.035*(1.2-gl)));
          vec3 r=reflect(v,n); float fr=.04+.96*pow(1.-max(dot(-v,n),0.),5.),k=.22*(1.+j*.4),k0=0.; vec2 q=u; float hit=0.; vec4 s4;
          for(int i=0;i<30;i++){ vec3 a=p+r*k; if(a.z>-.2) break; s4=P*vec4(a,1.); q=s4.xy/s4.w*.5+.5; if(q.x<0.||q.x>1.||q.y>1.||q.y<0.) break;
            float g=zAt(textureLod(tDepth,q,0.).r)-a.z; if(g>.04&&g<.5+k*.3){ hit=1.; break; } k0=k; k*=1.21; }
          vec3 rc=vec3(0.); float ok=0.;
          if(hit>.5){ for(int i=0;i<5;i++){ float m=(k0+k)*.5; vec3 a=p+r*m; s4=P*vec4(a,1.); q=s4.xy/s4.w*.5+.5; if(zAt(textureLod(tDepth,q,0.).r)-a.z>.04) k=m; else k0=m; } ok=1.; }
          else if(q.x>=0.&&q.x<=1.&&q.y<=1.&&textureLod(tDepth,q,0.).r>=.99999) ok=.7;
          if(ok>0.){ float lod=clamp(log2(1.+k*(1.25-gl)*1.1),0.,5.),st=min(.03,.006+k*.0008)*(1.3-gl); rc=textureLod(tSmall,q,lod).rgb*.4+textureLod(tSmall,q+vec2(0.,st),lod+.5).rgb*.3+textureLod(tSmall,q-vec2(0.,st),lod+.5).rgb*.3;
            ok*=smoothstep(0.,.07,q.x)*smoothstep(1.,.93,q.x)*smoothstep(1.,.86,q.y); }
          col=mix(col,min(rc,vec3(9.)),clamp(fr*gl*wet,0.,.92)*ok); } }
      col+=texture2D(tRays,u).rgb*ray; gl_FragColor=vec4(col,1.); }`);
  const bloom = new UnrealBloomPass(new T.Vector2(256, 256), .33, .53, 1.04);
  // The sun and its glints are over ten times brighter than anything else. Uncapped, their glow covers the road.
  const highPass = bloom.materialHighPassFilter;
  highPass.fragmentShader = highPass.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', `$&
      texel.rgb *= min( 1., ${GLOW_CAP.toFixed(1)} / max( max( texel.r, texel.g ), max( texel.b, .001 ) ) );`);
  const u = { tDiffuse: val(null), tRays: val(rayRT.texture), speed: val(0), centre: val(new T.Vector2(.5, .56)), car: val(new T.Vector4(.5, .32, .2, .2)), time: val(0), expo: val(1), asp: val(1.6), sun: val(new T.Vector2()), flare: val(0), sharp: val(0), fade: val(1), px: val(new T.Vector2(1, 1)) };
  const fin = mat(u, /* glsl */`varying vec2 u; uniform sampler2D tDiffuse,tRays; uniform float speed,time,expo,asp,flare,sharp,fade; uniform vec2 centre,sun,px; uniform vec4 car;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
      vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      vec3 S(vec2 q){ return min(texture2D(tDiffuse,q).rgb,vec3(12.)); }
      float ring(vec2 q,float r,float w){ return smoothstep(w,0.,abs(length(q)-r)); }
      void main(){ vec2 d=u-centre; float r=length(d*vec2(asp*.62,1.)); float keep=smoothstep(.93,1.5,length((u-car.xy)/car.zw)); float a=speed*smoothstep(.10,.57,r)*keep; vec3 c=vec3(0.);
        if(a>.001){ float j=h(u); for(int i=0;i<16;i++){ vec2 q=u-d*a*((float(i)+j)/16.); c+=S(q); } c/=16.; }
        else { c=texture2D(tDiffuse,u).rgb; if(sharp>0.){ vec3 b=(S(u+vec2(px.x,0.))+S(u-vec2(px.x,0.))+S(u+vec2(0.,px.y))+S(u-vec2(0.,px.y)))*.25; vec3 e=c-b; c=max(c+e*sharp/(1.+abs(e)*3.),0.); } }
        if(flare>.001){ float vis=flare*clamp(dot(texture2D(tRays,clamp(sun,.01,.99)).rgb,vec3(.4)),0.,1.); if(vis>.002){ vec2 A=vec2(asp,1.),s=(sun-.5)*A,p=(u-.5)*A; vec3 f=vec3(0.);
          f+=vec3(1.,.55,.25)*exp(-abs(p.y-s.y)*90.)*exp(-abs(p.x-s.x)*2.6)*.5;
          f+=vec3(.25,.6,.35)*smoothstep(.09,.0,length(p+s*.45))*.10+vec3(.9,.45,.2)*ring(p+s*.8,.10,.02)*.07+vec3(.3,.4,.9)*smoothstep(.17,.05,length(p+s*1.25))*.06+vec3(1.,.6,.3)*smoothstep(.035,.0,length(p-s*.45))*.12;
          c+=f*vis; } }
        vec2 q=u-.5; c*=1.-dot(q,q)*.75; c=film(c*expo*.82); c=mix(c,c*c*(3.-2.*c),.22);
        c=mix(12.92*c,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(u+.37)-.5)*.016; gl_FragColor=vec4(c*fade,1.); }`);
  const draw = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); quad.render(renderer); };
  let w = 4, h = 4, pr = 1; const V = new T.Vector3();
  const post = { bloom, u, rp: { scene: null, camera: null }, detail: 1, sun: null, ray: 0, up: new T.Vector3(0, 1, 0), wet: 1, comp: {
    setPixelRatio(v) { pr = v; }, setSize(a, b) { w = Math.max(2, Math.round(a * pr)); h = Math.max(2, Math.round(b * pr)); const s = (rt, k) => rt.setSize(Math.max(2, w / k | 0), Math.max(2, h / k | 0)); s(main, 1); s(out, 1); s(small, 2); s(shadeRT, 2); s(rayRT, 4); bloom.setSize(Math.min(w,1280),Math.round(h*Math.min(1,1280/w))); u.px.value.set(1 / w, 1 / h); },
    render() { const { scene, camera } = post.rp; let src = main; renderer.setRenderTarget(main); renderer.render(scene, camera); u.flare.value = 0;
      if (post.detail) { camera.updateMatrixWorld(); cam.P.value.copy(camera.projectionMatrix); cam.iP.value.copy(camera.projectionMatrixInverse); shade.uniforms.asp.value = rays.uniforms.asp.value = w / h; join.uniforms.time.value = u.time.value; join.uniforms.wet.value = post.wet; join.uniforms.up.value.copy(post.up).transformDirection(camera.matrixWorldInverse);
        draw(copy, small); draw(shade, shadeRT); let k = 0;
        if (post.sun && post.ray) { V.copy(post.sun).multiplyScalar(1000).add(camera.position).project(camera); const f = -V.copy(post.sun).transformDirection(camera.matrixWorldInverse).z; k = post.ray * T.MathUtils.smoothstep(f, .15, .6); if (k > 0) { V.copy(post.sun).multiplyScalar(1000).add(camera.position).project(camera); rays.uniforms.sun.value.set(V.x / 2 + .5, V.y / 2 + .5); u.sun.value.copy(rays.uniforms.sun.value); draw(rays, rayRT); u.flare.value = k; } }
        if (!k) { renderer.setRenderTarget(rayRT); renderer.clear(); } join.uniforms.ray.value = k; draw(join, out); src = out; }
      if (bloom.enabled) bloom.render(renderer, null, src, 0, false);
      u.tDiffuse.value = src.texture; u.sharp.value = post.detail ? .35 : 0; draw(fin, null); } } };
  return post;
}
