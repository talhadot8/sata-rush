// The race around the player's car: rivals, contact, the fixed clock and rubber marks.
import * as TR from './track.js';
import { VEHICLE } from './setup.js';
import { driveForce } from './drivetrain.js';
import { Hull, hitCar } from './collision.js';
import { carSetup, knownCar } from './cars.js';
export { VEHICLE } from './setup.js';
export { Player } from './vehicle.js';
export { wheelAngle } from './steering.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const VCFG=VEHICLE, {mass:M,frontArm:LA,rearArm:LB}=VCFG, WB=LA+LB;
const drag=speed=>(VCFG.drag*speed*speed+VCFG.tyre.rolling*M*VCFG.gravity*Math.min(1,speed))/M;

export class Rival {
  constructor(n) { this.n = n; this.skill = [.955,.949,.943,.937,.931][n]; this.lane = [-2.6, 2.4, -1.2, 3, .4][n]; }
  reset(s, lat) { Object.assign(this, { s, lat, u: 0, lv: 0, brake: 0, ax: 0, prog: s, yaw: TR.yawAt(s) }); }
  step(dt, all, player, go) {
    // Follow the braking envelope and plan the lane before each apex.
    const lead = this.s + this.u*.16;
    let want = go ? Math.min(VCFG.rivals.topSpeed,TR.vmaxAt(lead))*this.skill : 0;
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
    const drive=this.skill*Math.max(0,Math.min(VCFG.rivals.traction,driveForce(v)/M)-drag(v));
    const a = clamp((want - this.u) * 2, -VCFG.rivals.braking, drive);
    this.u = Math.max(0, this.u + a * dt); this.ax += (a - this.ax) * dt * 6; this.brake = a < -2 ? 1 : 0;
    const lv = clamp((lane - this.lat) * 1.25, -4, 4) * Math.min(1, this.u / 12);
    this.lv += (lv - this.lv) * Math.min(1, dt * 4); this.lat = clamp(this.lat+this.lv*dt,-5.5,5.5);
    const k = TR.curvAt(this.s); const ds = this.u * dt / Math.max(.6, 1 + k * this.lat);
    this.s += ds; this.prog += ds; this.ay = k * this.u * this.u; this.steer = Math.atan(WB * k) - Math.atan2(this.lv, Math.max(this.u, 5)) * .5;
    this.yaw = TR.yawAt(this.s) - Math.atan2(this.lv, Math.max(this.u, 6));
  }
}
// Player against the other cars. Those stay on their line: a hit changes their pace and pushes them aside, but never spins them.
const NEAR=12; // m along the track, longer than any two cars
const hulls=new Map();
function hullOf(car){
  const {outline}=carSetup(knownCar(car.vehicle));
  if(!hulls.has(outline))hulls.set(outline,new Hull(outline));
  return hulls.get(outline);
}
export function collide(p,rivals){
  for(const o of rivals){
    const gap=(((p.prog-o.prog)%TR.LEN)+1.5*TR.LEN)%TR.LEN-TR.LEN/2;
    if(Math.abs(gap)>NEAR)continue;

    const {x,z}=TR.at(o.prog,o.lat),hull=hullOf(o);
    if(Math.hypot(x-p.x,z-p.z)>hull.reach+p.hull.reach)continue;

    // 1. Solve the contact in the world.
    const yaw=TR.yawAt(o.prog),tx=Math.sin(yaw),tz=Math.cos(yaw);
    const contact=hitCar(p,{hull,x,z,yaw:o.yaw,mass:M,vx:tx*o.u-tz*o.lv,vz:tz*o.u+tx*o.lv});
    if(!contact)continue;

    // 2. Give the other car its share along the track and across it.
    const {nx,nz,depth,closing,vx,vz,spot}=contact;
    o.u=Math.max(0,vx*tx+vz*tz);
    o.lv=clamp(vz*tx-vx*tz,-6,6);
    const along=(nx*tx+nz*tz)*depth*.4;
    o.s+=along;o.prog+=along;
    o.lat+=(nz*tx-nx*tz)*depth*.4;

    // 3. Move the player the rest of the way, but not through a fence.
    p.x-=nx*depth*.6;p.z-=nz*depth*.6;
    p.feelHit(closing/10,spot);
    const oldS=p.loc.s;
    p.loc=TR.locate(p.x,p.z,p.loc.i);
    p.walls();
    const correction=p.loc.s-oldS;
    p.prog+=correction-TR.LEN*Math.round(correction/TR.LEN);
    p.y=TR.heightAt(p.loc.s);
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

// Rubber left by every wheel that slides, in road coordinates. One quad per stretch.
const QUADS=900, QUAD_FLOATS=18, HALF_TREAD=.115;
export class TireTrails {
  constructor(){
    this.vertices=new Float32Array(QUADS*QUAD_FLOATS);
    this.reset();
  }
  reset(){
    this.lift();
    this.head=this.count=0;
    this.dirty=true;
  }
  lift(){this.last=[null,null,null,null]}
  // hubs: where the wheels are drawn, when that is not where they drive.
  step(p,hubs=null){
    const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
    const along=Math.cos(p.yaw-TR.yawAt(p.loc.s));
    p.wheels.forEach((wheel,i)=>{
      if(wheel.use<1.3||wheel.scrub<2.5||wheel.surface<1){
        this.last[i]=null;
        return;
      }

      const {forward}=wheel,left=hubs?hubs[i][0]:wheel.left,last=this.last[i];
      const x=p.x+sn*forward+cs*left,z=p.z+cs*forward-sn*left;
      const distance=last?Math.hypot(x-last.x,z-last.z):0;
      if(last&&distance<.32)return;

      const mark={x,z,y:TR.heightAt(p.loc.s+forward*along)+wheel.height+.024,sn,cs};
      if(last&&distance<3)this.lay(last,mark);
      this.last[i]=mark;
    });
  }
  lay(from,to){
    let n=this.head*QUAD_FLOATS;
    for(const corner of [0,1,2,2,1,3]){
      const end=corner<2?from:to,aside=corner%2?-HALF_TREAD:HALF_TREAD;
      this.vertices[n++]=end.x+end.cs*aside;
      this.vertices[n++]=end.y;
      this.vertices[n++]=end.z-end.sn*aside;
    }
    this.count=Math.min(QUADS,this.count+1);
    this.head=(this.head+1)%QUADS;
    this.dirty=true;
  }
}
