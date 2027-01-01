// SI units. Body +u forwards (+Z), +v left (+X), positive yaw turns left.
import * as TR from './track.js';
import { GRIP } from './states.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix=(a,b,t)=>a+(b-a)*t;
const blend=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const follow=(a,b,rate,h)=>a+clamp(b-a,-rate*h,rate*h);

// Shared by every player model. Wheel centres come from car.js. Drivetrain,
// mass, CG height and inertia retain the 3.5 cars' scale. Grip is arcade-tuned.
export const VEHICLE=Object.freeze({
  mass:1500, inertia:2300, cgHeight:.46, frontArm:1.485, rearArm:1.315,
  trackWidth:1.952, wheelRadius:.384, gravity:9.81,
  radius:3.4, minRadius:3.1, maxRadius:6, steerTime:.2, steerTimeFast:.36, centreTime:.2, steerRate:5,
  lowSpeed:4, dynamicSpeed:9, turnAccel:21, turnAccelFast:13, steerReserve:.12, steerReserveFast:.025,
  engineForce:17250, power:560000, topSpeed:88, reverseSpeed:7, reverseForce:7500,
  throttleRise:5, throttleFall:10, coast:1.4, drag:.78, rolling:180,
  brakeForce:19000, brakeSpeedForce:125, brakeRate:9, reverseDelay:.18, handbrakeRate:12, lockedGrip:.66, downforce:.85,
  longitudinal:2.6, lateral:2.15, frontGrip:1, rearGrip:1.09, shoulder:.53,
  frontStiffness:13, rearStiffness:16, slipStiffness:12, yawDamping:1.1, loadSensitivity:.25,
  brakeYawDamping:1.2, slideDamping:7, travelSmoothing:8, lowTurnThrottle:.97, highTurnThrottle:.39, powerFadeStart:22, powerFadeEnd:28,
  // Brake tap and handbrake slides. Angles in radians, speeds in m/s.
  drift:Object.freeze({
    shortestTap:.04, longestTap:.3, kick:.35, entrySteer:.7, handbrakeSteer:.35, entrySpeed:11, exitSpeed:8, exitSlip:.09, exitHit:.3,
    slowAngle:.6, fastAngle:.38, slow:15, fast:65, handbrakeAngle:.08, coastShare:.1,
    frontGrip:1.15, rearGrip:.74, rearGripFast:.84, rearStiffness:7, powerFloor:.35, yawDamping:.6, loosen:9, recover:3,
    angleGain:5, swingOut:1.2, swingBack:.7, swingCounter:.5, turnGain:.5, leanOut:.01, leanIn:.2, lock:.7
  }),
  substeps:2, hz:120
});
const VCFG=VEHICLE, {mass:M,gravity:G,frontArm:LA,rearArm:LB,inertia:IZ}=VCFG, WB=LA+LB;
// Keyboard sensitivity 1 to 100. The default, 75, steers at the times in VEHICLE.
export const steeringGain=level=>2**((clamp(+level||75,1,100)-75)/35);
export function wheelAngle(steer,side){
  // Ackermann: positive side is the left front wheel.
  const k=Math.tan(steer)/WB;
  return Math.atan(WB*k/(1-side*VCFG.trackWidth*.5*k));
}
export function driveForce(sp){
  return Math.min(VCFG.engineForce,VCFG.power/Math.max(1,sp));
}
function drag(sp){return (VCFG.drag*sp*sp+VCFG.rolling*Math.min(1,sp))/M}

// Each axle shares one friction budget between driving or braking and cornering.
// A locked tyre slides: its friction points against the travel, whatever the steering.
function axle(out, demand, normal, mu, angle, grip, stiffness, restLoad, lock, u){
  const maxX=normal*mu*VCFG.longitudinal;
  // Sublinear load response approximates load-sensitive cornering stiffness.
  const effectiveLoad=restLoad+(normal-restLoad)*VCFG.loadSensitivity;
  const maxY=effectiveLoad*mu*VCFG.lateral*grip;
  const use=clamp(demand/maxX,-1,1);
  const cap=maxY*Math.sqrt(1-use*use);
  const rolling=1-lock,sliding=lock*VCFG.lockedGrip;
  out.slip=rolling*use/VCFG.slipStiffness-lock;
  out.x=rolling*use*maxX-sliding*maxX*Math.cos(angle)*Math.sign(u);
  out.y=-rolling*cap*Math.tanh(stiffness*angle)-sliding*maxY*Math.sin(angle);
  out.use=Math.hypot(out.x/maxX,out.y/maxY);
}

export class Player {
  constructor(){this.prog=0;}
  reset(s,lat){
    const p=TR.at(s,lat);
    Object.assign(this,p,{yaw:TR.yawAt(s),u:0,v:0,r:0,beta:0,travelTurn:0,wheel:0,steer:0,gas:0,brake:0,ax:0,ay:0,
      state:GRIP,loose:0,kick:0,brakeTime:0,slideSide:0,handbrake:0,smoke:0,wheelSpin:1,slip:0,
      wallAge:1,wallPulse:0,wallSide:0,rearSlip:0,drifting:false,hit:0,off:false,stuck:0,wrong:0,
      front:{},rear:{},frontRotation:0,rearRotation:0});
    this.loc=TR.locate(this.x,this.z);
    this.prev=null;
  }
  savePose(){
    const q=this.prev??={};
    q.x=this.x;q.y=this.y;q.z=this.z;q.yaw=this.yaw;
    q.frontRotation=this.frontRotation;q.rearRotation=this.rearRotation;
  }
  view(alpha){
    if(!this.prev)return this;
    const p=this.prev, v=Object.create(this);
    for(const k of ['x','y','z','yaw','frontRotation','rearRotation'])v[k]=p[k]+alpha*(this[k]-p[k]);
    return v;
  }
  pedals(dt,c){
    const opposing=(c.reverse&&this.u>0)||(c.gas>0&&this.u<0);
    const braking=opposing||c.brake>0;
    const pedal=braking?0:c.reverse?1:c.gas||0;
    const launching=pedal>0&&Math.abs(this.u)<.5;

    this.gas=follow(this.gas,pedal,pedal>this.gas?VCFG.throttleRise:VCFG.throttleFall,dt);
    this.brake=launching?0:follow(this.brake,opposing?1:c.brake||0,VCFG.brakeRate,dt);
    this.handbrake=follow(this.handbrake,+!!c.handbrake,VCFG.handbrakeRate,dt);
    return pedal;
  }
  // A short brake tap or any pull of the handbrake opens a moment in which
  // steering starts a slide. Holding the brake only brakes.
  watchKick(dt,c){
    const D=VCFG.drift;
    const tapped=!c.brake&&this.brakeTime>D.shortestTap&&this.brakeTime<D.longestTap;
    this.kick=tapped||c.handbrake?D.kick:Math.max(0,this.kick-dt);
    this.brakeTime=c.brake?this.brakeTime+dt:0;
  }
  // The steering wheel moves at hand speed, slower when the car is fast.
  turnWheel(dt,c,sp){
    const P=VCFG,dir=clamp(c.steer||0,-1,1);
    const time=dir?mix(P.steerTime,P.steerTimeFast,blend(sp,12,60)):P.centreTime;
    const crossing=dir*this.wheel<0?1.65:1;
    this.wheel=follow(this.wheel,dir,crossing*steeringGain(c.level)/time,dt);
  }
  turnFrontWheels(dt,c,sp,mu){
    const P=VCFG;
    const radius=clamp(+c.radius||P.radius,P.minRadius,P.maxRadius);
    const envelope=Math.atan(WB*mix(P.turnAccel,P.turnAccelFast,blend(sp,35,80))*mu/Math.max(1,sp*sp))+mix(P.steerReserve,P.steerReserveFast,blend(sp,25,75));
    const catchSlide=this.wheel*this.beta<0?Math.min(.28,Math.abs(this.beta)):0;
    const limit=Math.min(Math.atan(WB/radius),envelope+catchSlide);
    this.steer=follow(this.steer,this.state.wheelTarget(this,limit),P.steerRate,dt);
  }
  // One tyre model for throttle, brakes, handbrake and reverse.
  step(dt,c){
    const P=VCFG,L=this.loc,u=this.u,v=this.v,r=this.r,sp=Math.abs(u);
    const speed=Math.hypot(u,v),beta=Math.atan2(v,Math.max(sp,1)),D=P.drift;
    this.beta=beta;
    this.off=Math.abs(L.lat)>TR.HALF+1.1;
    const mu=(TR.map.grip||1)*(c.grip||1)*(this.off?P.shoulder:1);

    // 1. Pedals and steering follow the driver, the state decides what the front wheels do.
    const pedal=this.pedals(dt,c);
    this.watchKick(dt,c);
    this.turnWheel(dt,c,sp);
    this.state=this.state.next(this,c);
    this.loose=follow(this.loose,this.state.loose,this.state.loose?D.loosen:D.recover,dt);
    this.turnFrontWheels(dt,c,sp,mu);
    const delta=this.steer,co=Math.cos(delta),si=Math.sin(delta);

    // 2. Load on each axle: weight transfer plus downforce.
    const rearLoad=clamp((LA+P.cgHeight*this.ax/G)/WB,.25,.76);
    const weight=M*G+P.downforce*sp*sp;

    // 3. Resistance, drive and service brake.
    const grade=sp>.15?G*TR.slopeAt(L.s)*Math.cos(this.yaw-TR.yawAt(L.s)):0;
    const resistance=Math.sign(u)*(drag(sp)+(this.off?.16*Math.max(0,sp-12):0))+grade;
    // Retain launch torque in tight bends, reserve grip for lateral loads at speed.
    const gripFloor=mix(P.lowTurnThrottle,P.highTurnThrottle,blend(sp,P.powerFadeStart,P.powerFadeEnd));
    const floor=mix(gripFloor,D.powerFloor,this.loose);
    const cornering=Math.sqrt(Math.max(floor**2,1-(this.ay/(G*mu*P.lateral))**2));
    const throttle=this.gas*(1-this.brake)*(1-this.handbrake)*cornering;
    const backing=c.reverse||u<0;
    const drive=backing?-P.reverseForce:driveForce(sp)*(this.off?.55:1);
    const maxSpeed=backing?P.reverseSpeed:P.topSpeed;
    // A soft governor removes excess thrust over the last 1 m/s.
    const governor=blend(speed,maxSpeed-1,maxSpeed);
    const thrust=throttle*drive*(1-governor)+governor*M*(throttle*resistance-Math.sign(u)*Math.max(0,speed-maxSpeed)*4);
    const coast=!pedal&&!this.brake?P.coast*clamp(u/3,-1,1):0;
    const fx=thrust-M*coast-Math.sign(u)*(P.brakeForce+P.brakeSpeedForce*sp)*this.brake*mu;

    // 4. Tyre forces. The handbrake locks the rear axle only.
    const af=Math.atan2(v+LA*r,Math.max(1,sp))-delta;
    const ar=Math.atan2(v-LB*r,Math.max(1,sp));
    axle(this.front,fx*(1-rearLoad),weight*(1-rearLoad),mu,af,mix(P.frontGrip,D.frontGrip,this.loose),P.frontStiffness,M*G*LB/WB,0,u);
    const rearGrip=mix(P.rearGrip,mix(D.rearGrip,D.rearGripFast,blend(sp,D.slow,D.fast)),this.loose);
    const rearStiffness=mix(P.rearStiffness,D.rearStiffness,this.loose);
    axle(this.rear,fx*rearLoad,weight*rearLoad,mu,ar,rearGrip,rearStiffness,M*G*LA/WB,this.handbrake,u);
    const fyF=this.front.y*co+this.front.x*si;
    const fyR=this.rear.y;
    const ax=(this.front.x*co-this.front.y*si+this.rear.x)/M-resistance;
    const lateral=(fyF+fyR)/M;
    // Yaw damping calms the car down. Most of it works on the difference between
    // how fast the nose turns and how fast the travel turns, so it stops a snap
    // without resisting a steady corner.
    const travelTurn=(lateral*u-ax*v)/Math.max(1,speed*speed);
    this.travelTurn+=(travelTurn-this.travelTurn)*(1-Math.exp(-dt*P.travelSmoothing));
    const calm=P.yawDamping+(this.brake+this.handbrake)*P.brakeYawDamping;
    const damping=mix(calm,D.yawDamping,this.loose)*r+(1-this.loose)*P.slideDamping*(r-this.travelTurn);
    const yawRate=r+((LA*fyF-LB*fyR)/IZ-damping)*dt;

    // 5. Rotate the velocity vector into the new body frame. This preserves
    // kinetic energy exactly in the absence of forces.
    const da=yawRate*dt,du=u+ax*dt,dv=v+lateral*dt;
    const longitudinal=du*Math.cos(da)+dv*Math.sin(da);
    const sideways=dv*Math.cos(da)-du*Math.sin(da);

    // 6. As speed falls the car rolls around its rear axle, R = WB/tan(delta).
    // Reverse stays on this signed branch throughout its 7 m/s range.
    const dynamic=blend(u,P.lowSpeed,P.dynamicSpeed);
    const curvature=Math.tan(delta)/WB;
    const rolling=(this.front.x+this.rear.x)/M-resistance;
    const parkU=(Math.sign(u)*speed+rolling*dt)/Math.hypot(1,LB*curvature);
    const parkR=parkU*curvature;
    const share=dynamic===0?0:Math.pow(dynamic,dt*18);
    this.u=parkU+(longitudinal-parkU)*share;
    this.r=parkR+(yawRate-parkR)*share;
    this.v=parkR*LB+(sideways-parkR*LB)*share;
    const lat=parkU*parkR+(lateral-parkU*parkR)*share;
    this.ay+=(lat-this.ay)*(1-Math.exp(-dt*18));
    this.ax+=(rolling+(ax-rolling)*dynamic-this.ax)*(1-Math.exp(-dt*10));
    const driven=pedal>0&&!c.handbrake;
    if(!driven&&(u*this.u<=0||(Math.abs(this.u)<.035&&Math.abs(this.v)<.04))){
      this.u=this.v=this.r=0;
    }

    this.tyreEffects(dt,sp,beta,af,ar,dynamic);
    this.frontRotation+=(u*co+(v+LA*r)*si)*(1+this.front.slip)*dt/P.wheelRadius;
    this.rearRotation+=u*this.wheelSpin*dt/P.wheelRadius;
    this.integrate(dt,L);
  }
  tyreEffects(dt,sp,beta,af,ar,dynamic){
    this.rearSlip=Math.abs(ar)*dynamic;
    this.slip=clamp((Math.max(Math.abs(af),Math.abs(ar))-.09)*6,this.handbrake*.6,1)*dynamic;
    this.wheelSpin=1+this.rear.slip;
    this.drifting=this.rearSlip>.15&&Math.abs(beta)>.14&&this.u>6&&this.hit<.05;

    const scrub=clamp((this.rearSlip-.14)*6,this.handbrake*.5,1);
    const heat=this.off?0:scrub*blend(sp,6,13);
    this.smoke+=(heat-this.smoke)*(1-Math.exp(-dt*13));
  }
  integrate(dt,L){
    this.wallAge=Math.min(1,this.wallAge+dt);
    this.yaw+=this.r*dt;
    const sn=Math.sin(this.yaw),cs=Math.cos(this.yaw);
    this.x+=(sn*this.u+cs*this.v)*dt;this.z+=(cs*this.u-sn*this.v)*dt;
    TR.locate(this.x,this.z,L.i,L);this.walls();
    this.y=TR.heightAt(this.loc.s);
    this.hit*=Math.exp(-5*dt);
  }
  setWorldVel(vx, vz) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.u = vx * sn + vz * cs; this.v = vx * cs - vz * sn; }
  worldVel() { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); return [sn * this.u + cs * this.v, cs * this.u - sn * this.v]; }
  walls() {
    const lim = TR.WALL - 1.35, L = this.loc; if (Math.abs(L.lat) <= lim) return;
    const side = Math.sign(L.lat), over = Math.abs(L.lat) - lim, i = L.i, nx = -TR.TZ[i] * side, nz = TR.TX[i] * side;
    this.x -= nx * over; this.z -= nz * over; L.lat = lim * side;
    let [vx, vz] = this.worldVel(); const vn = vx * nx + vz * nz;
    if (vn > 0) {
      // Preserve tangential scrub. Return a small fraction of closing speed
      // into the track, capped so a hard hit cannot fling the car across it.
      const f = 1 - Math.min(.35, vn * .025);
      const rebound = Math.min(2.4, vn*(.08+.16*blend(vn,.25,2.5)));
      vx=(vx-nx*vn)*f-nx*rebound;
      vz=(vz-nz*vn)*f-nz*rebound;
      // Avoid repeated suspension kicks when sliding against one wall.
      if(vn>.35 && (this.wallAge>.32 || side!==this.wallSide || vn>this.wallPulse*11+1)){
        this.wallPulse=Math.min(1,vn/7);
        this.wallSide=side;
        this.wallAge=0;
      }
      this.hit = Math.max(this.hit, Math.min(1, vn / 9)); this.hitSide = side;
      // Absorb normal velocity at the barrier without snapping yaw to the track.
      // An oblique strike at the leading corner also imparts angular impulse.
      const angle=TR.wrapA(this.yaw-TR.yawAt(L.s));
      const arm=clamp(Math.sin(angle)*Math.cos(angle)*3,-1,1);
      this.r=this.r*.4-arm*Math.min(1.25,vn*M*LA/IZ);
      this.setWorldVel(vx,vz);
    }
  }
}

export class Rival {
  constructor(n) { this.n = n; this.skill = [.955,.949,.943,.937,.931][n]; this.lane = [-2.6, 2.4, -1.2, 3, .4][n]; }
  reset(s, lat) { Object.assign(this, { s, lat, u: 0, lv: 0, brake: 0, ax: 0, prog: s, yaw: TR.yawAt(s) }); }
  step(dt, all, player, go) {
    // Follow the braking envelope and plan the lane before each apex.
    const lead = this.s + this.u*.16;
    let want = go ? Math.min(VCFG.topSpeed,TR.vmaxAt(lead))*this.skill : 0;
    const near = TR.curvAt(this.s+6+this.u*.28);
    const far = TR.curvAt(this.s+20+this.u*.66);
    const line = clamp(near*65,-1,1)*3.5 - clamp(far*62,-1,1)*1.65;
    let lane = this.lane*.42 - line;
    for (const o of all) { if (o === this) continue;
      const ds = o.prog - this.prog, rel = (((ds % TR.LEN) + 1.5 * TR.LEN) % TR.LEN) - TR.LEN / 2;
      if (rel > 0 && rel < 9 + this.u * .45 && Math.abs(o.lat - lane) < 2.9) { const room = o.lat > 0 ? -1 : 1; lane = o.lat + room * 3.3; if (rel < 8 && Math.abs(o.lat - this.lat) < 2.2) want = Math.min(want, o.u * .97); }
      if (Math.abs(rel) < 6 && Math.abs(o.lat - this.lat) < 2.7) lane = o.lat + Math.sign(this.lat - o.lat || 1) * 3;
    }
    lane = clamp(lane, -5.4, 5.4);
    // Same drivetrain curve as the player, scaled to each driver's pace.
    const v=this.u/this.skill;
    const drive=this.skill*Math.max(0,driveForce(v)/M-drag(v));
    const a = clamp((want - this.u) * 2, -11, drive);
    this.u = Math.max(0, this.u + a * dt); this.ax += (a - this.ax) * dt * 6; this.brake = a < -2 ? 1 : 0;
    const lv = clamp((lane - this.lat) * 1.25, -4, 4) * Math.min(1, this.u / 12);
    this.lv += (lv - this.lv) * Math.min(1, dt * 4); this.lat = clamp(this.lat+this.lv*dt,-5.5,5.5);
    const k = TR.curvAt(this.s); const ds = this.u * dt / Math.max(.6, 1 + k * this.lat);
    this.s += ds; this.prog += ds; this.ay = k * this.u * this.u; this.steer = Math.atan(WB * k) - Math.atan2(this.lv, Math.max(this.u, 5)) * .5;
    this.yaw = TR.yawAt(this.s) - Math.atan2(this.lv, Math.max(this.u, 6));
  }
}
// Player against rivals, solved along the track's own axes.
export function collide(p, rivals) {
  for (const o of rivals) {
    const ds = (((p.prog - o.prog) % TR.LEN) + 1.5 * TR.LEN) % TR.LEN - TR.LEN / 2, dl = p.loc.lat - o.lat;
    const ps = 4.35 - Math.abs(ds), pl = 2.15 - Math.abs(dl); if (ps <= 0 || pl <= 0) continue;
    const i = p.loc.i, tx = TR.TX[i], tz = TR.TZ[i]; let [vx, vz] = p.worldVel();
    if (ps < pl) { const sg = Math.sign(ds) || 1; p.x += tx * sg * ps * .7; p.z += tz * sg * ps * .7; o.s -= sg * ps * .3; o.prog -= sg * ps * .3;
      const vt = vx * tx + vz * tz, rel = vt - o.u; if (rel * sg < 0) { vx -= tx * rel * .75; vz -= tz * rel * .75; o.u = Math.max(0, o.u + rel * .5); p.hit = Math.max(p.hit, Math.min(1, Math.abs(rel) / 12)); } }
    else { const sg = Math.sign(dl) || 1, nx = -tz * sg, nz = tx * sg; p.x += nx * pl * .6; p.z += nz * pl * .6; o.lat -= sg * pl * .4;
      const vn = vx * nx + vz * nz; if (vn < 0) { vx -= nx * vn * 1.2; vz -= nz * vn * 1.2; o.lv -= sg * 1.5; p.hit = Math.max(p.hit, Math.min(.8, -vn / 6)); } }
    p.setWorldVel(vx, vz);
    const oldS=p.loc.s;
    p.loc = TR.locate(p.x, p.z, p.loc.i);
    const correction=p.loc.s-oldS;
    p.prog+=correction-TR.LEN*Math.round(correction/TR.LEN);
    p.walls();p.y=TR.heightAt(p.loc.s);
  }
}

// One command per fixed tick. Two tyre/contact solves and one AI update.
// Interpolated poses are disposable and never fed back into the simulation.
export class RaceClock {
  constructor(){this.reset()}
  reset(){this.carry=0;this.alpha=0;this.last=null}
  advance(seconds,step){
    if(!Number.isFinite(seconds)||seconds<=0)return this.last;
    const h=1/VCFG.hz;
    this.carry+=Math.min(.25,seconds);
    while(this.carry>=h-1e-10){
      this.carry=Math.max(0,this.carry-h);
      this.last=step(h);
      if(!this.last){this.carry=0;break}
    }
    this.alpha=clamp(this.carry/h,0,1);
    return this.last;
  }
}
export function advanceCar(p,cmd,field,others,go,host,impact){
  const dt=1/VCFG.hz,h=dt/VCFG.substeps;
  p.savePose();
  if(field.length){
    const all=[...others,{prog:p.prog,lat:p.loc.lat,u:p.u}];
    for(const o of field){
      if(host)o.step(dt,all,p,go);
      else{
        o.prog+=o.u*dt;o.s=o.prog;o.lat+=o.lv*dt;
        o.yaw=TR.yawAt(o.s)-Math.atan2(o.lv,Math.max(o.u,6));
      }
    }
  }
  for(let i=0;i<VCFG.substeps;i++){
    const s0=p.loc.s,pre=p.hit;
    p.step(h,cmd);
    let ds=p.loc.s-s0;
    if(ds>TR.LEN/2)ds-=TR.LEN;
    if(ds< -TR.LEN/2)ds+=TR.LEN;
    p.prog+=ds;
    if(others.length)collide(p,others);
    if(p.hit>pre+.12)impact?.();
  }
}

// Paired rubber trails in road coordinates, shared by both renderers.
export class TireTrails {
  constructor(){
    this.vertices=new Float32Array(256*12*3);
    this.reset();
  }
  reset(){this.prev=null;this.head=this.count=0;this.dirty=true}
  step(p){
    if(!(p.drifting||p.handbrake>.5)||p.off||p.hit>.1){this.prev=null;return}
    const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
    const x=p.x-LB*sn,z=p.z-LB*cs;
    const dist=this.prev?Math.hypot(x-this.prev.x,z-this.prev.z):0;
    if(this.prev&&dist<.32)return;
    const loc=TR.locate(x,z,p.loc.i);
    const q={x,y:TR.heightAt(loc.s)+.024,z,sn,cs};
    if(this.prev&&dist<3){
      let i=this.head*36;
      for(const sign of [-1,1]){
        const w=sign*.982;
        for(const j of [0,1,2,2,1,3]){
          const a=j<2?this.prev:q,dx=w+(j%2?-.115:.115);
          this.vertices[i++]=a.x+a.cs*dx;
          this.vertices[i++]=a.y;
          this.vertices[i++]=a.z-a.sn*dx;
        }
      }
      this.count=Math.min(256,this.count+1);this.head=(this.head+1)%256;this.dirty=true;
    }
    this.prev=q;
  }
}
