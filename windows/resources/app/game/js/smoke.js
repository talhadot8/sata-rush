import * as T from 'three';

// One draw call for both rear contact patches. Old puffs stay in world space.
export function tireSmoke(){
  const count=128, geo=new T.InstancedBufferGeometry();
  const quad=new T.PlaneGeometry(1,1);
  geo.index=quad.index;geo.setAttribute('position',quad.attributes.position);
  const attribute=(name,n)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(count*n),n);
    geo.setAttribute(name,a.setUsage(T.DynamicDrawUsage));return a;
  };
  const pos=attribute('center',3),shape=attribute('cloud',4);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 center;
      attribute vec4 cloud;
      varying vec2 p;
      varying float alpha;
      void main(){
        vec4 eye=modelViewMatrix*vec4(center,1.);
        float a=cloud.z;
        p=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*2.;
        alpha=cloud.y*smoothstep(.65,2.65,-eye.z);
        eye.xy+=position.xy*cloud.x*vec2(1.15,1.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float alpha;
      float hash(vec2 q){return fract(sin(dot(q,vec2(37.17,73.39)))*1583.67);}
      float noise(vec2 q){
        vec2 a=floor(q), f=fract(q);f=f*f*(3.-2.*f);
        return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
      }
      void main(){
        float r=length(p);if(r>=1.)discard;
        float n=.53*noise(p*3.)+.31*noise(p*7.)+.16*noise(p*16.);
        float density=(1.-smoothstep(.04,.95,r+.29*(n-.5)))*(.4+n);
        gl_FragColor=vec4(mix(vec3(.39,.44,.53),vec3(.96,.96,1.),n),alpha*density);
      }`
  });
  const mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;mesh.renderOrder=5;
  const pool=Array.from({length:count},()=>({life:0}));
  let head=0,carry=0,prev=null;
  const reset=()=>{for(const q of pool)q.life=0;geo.instanceCount=0;mesh.visible=false;prev=null;carry=0};
  reset();
  // half: metres from the middle of the car to a rear wheel
  function step(p,dt,slope,half){
    const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
    const now={x:p.x-sn*1.32,z:p.z-cs*1.32,y:p.y+.13-slope*1.32,sn,cs};
    const amount=p.off?0:p.smoke;
    if(amount>.035){
      const rate=26+amount*29;
      carry+=dt*rate;
      for(;carry>=1;carry--){
        const a=prev||now,t=Math.max(0,1-(carry-1)/(dt*rate));
        for(const side of [-1,1]){
          const q=pool[head++%count],rnd=Math.random;
          q.x=a.x+(now.x-a.x)*t+side*half*(a.cs+(cs-a.cs)*t);
          q.z=a.z+(now.z-a.z)*t-side*half*(a.sn+(sn-a.sn)*t);
          q.y=a.y+(now.y-a.y)*t;
          q.vx=sn*p.u*.12+side*cs*.85+(rnd()-.5)*1.6;
          q.vz=cs*p.u*.12-side*sn*.85+(rnd()-.5)*1.6;
          q.vy=.65+rnd()*.85;q.angle=rnd()*6.28;q.turn=(rnd()-.5)*2;
          q.opacity=amount*(.45+rnd()*.25);q.size=.75+rnd()*.45;
          q.age=0;q.life=.78+rnd()*.34;
        }
      }
    }else carry=0;
    prev=now;
    let i=0;
    for(const q of pool){
      if(!q.life||q.age>=q.life)continue;
      const f=q.age/q.life;
      pos.setXYZ(i,q.x,q.y,q.z);
      shape.setXYZW(i++,q.size*(.47+3.35*Math.pow(f,.72)),q.opacity*(1-f)**2,q.angle+q.turn*f,0);
      q.x+=q.vx*dt;q.z+=q.vz*dt;q.y+=q.vy*dt;q.age+=dt;
    }
    geo.instanceCount=i;mesh.visible=i>0;
    if(i)pos.needsUpdate=shape.needsUpdate=true;
  }
  return {mesh,reset,step};
}

export function skidMesh(trails){
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(trails.vertices,3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setDrawRange(0,0);
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
    color:0x111016,transparent:true,opacity:.59,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1
  }));
  mesh.frustumCulled=false;
  return {mesh,update(){
    if(!trails.dirty)return;
    mesh.visible=trails.count>0;
    geometry.setDrawRange(0,trails.count*6);
    position.needsUpdate=true;
    trails.dirty=false;
  }};
}
