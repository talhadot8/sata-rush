// The player's car: four tyres, a sprung body and a drivetrain on the ribbon of the track.
// Body +u forwards (+Z), +v left (+X), positive yaw turns left.
import * as TR from './track.js';
import { VEHICLE } from './setup.js';
import { Wheel, speedGrip } from './tyre.js';
import { Suspension } from './suspension.js';
import { Drivetrain } from './drivetrain.js';
import { Hull, hitFence } from './collision.js';
import { offRoad, onKerb, verticalBend } from './road.js';
import { blend, follow, turnHands, steeringRange, frontWheelTarget, wheelAngle } from './steering.js';
const PARKED=.05, CREEP=.7, MOST_SHOVE=30; // m/s, m/s, m/s2
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// What the renderer interpolates between two ticks.
const POSE=['x','y','z','yaw','frontRotation','rearRotation','heave','pitch','roll','rideFL','rideFR','rideRL','rideRR'];

export class Player {
  constructor(setup=VEHICLE){
    this.prog=0;
    this.loc={};
    this.push=this.side=0;
    this.use(setup);
  }
  // Change to another car. Call reset before it drives.
  use(setup){
    const {frontArm,rearArm}=setup,half=setup.trackWidth/2;
    this.setup=setup;
    this.hull=new Hull(setup.outline);
    this.wheels=[new Wheel(setup,frontArm,half),new Wheel(setup,frontArm,-half),new Wheel(setup,-rearArm,half),new Wheel(setup,-rearArm,-half)];
    this.suspension=new Suspension(setup,this.wheels);
    this.drivetrain=new Drivetrain(setup,this.wheels[2],this.wheels[3]);
  }
  reset(s,lat,speed=0){
    Object.assign(this,TR.at(s,lat),{yaw:TR.yawAt(s),u:speed,v:0,r:0,beta:0,travelTurn:0,sliding:0,bite:0,dive:0,wheel:0,hands:{at:0,rate:0},steer:0,
      gas:0,brake:0,handbrake:0,ax:0,ay:0,push:0,side:0,
      smoke:0,slip:0,lockup:0,wheelSpin:1,drifting:false,kerb:0,thump:0,
      wallAge:1,wallPulse:0,wallSide:0,hit:0,hitSpot:null,shoveU:0,shoveV:0,off:false,stuck:0,wrong:0,
      frontRotation:0,rearRotation:0});
    this.loc=TR.locate(this.x,this.z);
    for(const wheel of this.wheels)wheel.reset(speed);
    this.suspension.reset();
    this.suspension.settle(this.loc.s,this.loc.lat,1,0);
    this.drivetrain.reset(speed);
    this.showBody();
    this.prev=null;
  }
  savePose(){
    this.prev??={};
    for(const key of POSE)this.prev[key]=this[key];
  }
  view(alpha){
    if(!this.prev)return this;

    const seen=Object.create(this);
    for(const key of POSE)seen[key]=this.prev[key]+alpha*(this[key]-this.prev[key]);
    return seen;
  }

  // One substep. c is the driver's command.
  step(h,c){
    const L=this.loc,speed=Math.hypot(this.u,this.v);
    const heading=this.yaw-TR.yawAt(L.s),cos=Math.cos(heading),sin=Math.sin(heading);
    const mapGrip=TR.map.grip||1;
    this.off=Math.abs(L.lat)>TR.HALF+1.1;

    // 1. Pedals, gear and steering follow the driver.
    const pedal=this.pedals(h,c);
    this.steerWheels(h,c,mapGrip);
    this.drivetrain.chooseGear(h,Math.max(0,this.u),this.gas,this.brake,c.reverse,Math.abs(this.beta)>.1&&this.u>5);
    if(this.parked(pedal)){
      this.stand();
      this.body(h,cos,sin,0,0,0);
      this.effects(h);
      return;
    }

    // 2. Every tyre answers to its own slip and load.
    this.feelSlide(h);
    this.rollTyres(h,cos,sin,mapGrip*speedGrip(speed,this.setup.tyre));

    // 3. Engine and brakes turn the wheels.
    this.turnWheels(h,c);

    // 4. Tyres, air and slope move the car. Springs carry the body.
    this.move(h,cos,sin,speed);
    this.body(h,cos,sin,this.push,this.side,speed);
    this.integrate(h);
    this.effects(h);
  }
  pedals(h,c){
    const V=this.setup;
    // A slope or a fence may push the car a little the other way. That is not a reason to brake.
    const opposing=(c.reverse&&this.u>CREEP)||(c.gas>0&&this.u<-CREEP);
    const braking=opposing||c.brake>0;
    const pedal=braking?0:c.reverse?1:c.gas||0;
    const rolling=Math.hypot(this.u,this.v);
    const launching=pedal>0&&rolling<.5;
    const reverseFade=c.reverse?1-blend(-this.u,V.gearbox.reverseSpeed-1,V.gearbox.reverseSpeed):1;

    this.gas=follow(this.gas,pedal*reverseFade,pedal>this.gas?V.throttleRise:V.throttleFall,h);
    this.brake=launching?0:follow(this.brake,opposing?1:c.brake||0,V.brakes.speed,h);
    this.handbrake=follow(this.handbrake,+!!c.handbrake,V.brakes.handSpeed,h);
    // An automatic with hill hold: it stays where it stopped.
    this.hold=!pedal&&rolling<CREEP?.5:0;
    return pedal;
  }
  steerWheels(h,c,grip){
    const V=this.setup;
    const forward=Math.abs(this.u);
    this.beta=Math.atan2(this.v,Math.max(forward,1));
    turnHands(this.hands,h,c,forward,Math.min(1,Math.abs(this.ay)/(V.steering.corner*speedGrip(forward,V.tyre)*grip)),V.steering);
    this.wheel=this.hands.at;
    const range=steeringRange(forward,c.radius,grip,V);
    this.steer=follow(this.steer,frontWheelTarget(this.wheel,range,this.beta,this.u,V.steering),V.steering.rate,h);
  }
  parked(pedal){
    return !pedal&&Math.hypot(this.u,this.v)<PARKED&&Math.abs(this.r)<PARKED;
  }
  stand(){
    this.u=this.v=this.r=0;
    this.push=this.side=0;
    this.travelTurn=this.ax=this.ay=0;
    for(const wheel of this.wheels){
      wheel.omega=wheel.slipX=wheel.slipY=wheel.forceX=wheel.forceY=wheel.along=wheel.across=wheel.scrub=wheel.use=0;
    }
  }
  // How loose the rear tyres are in a slide. 1: the throttle keeps them spinning. Below 0: the driver has
  // lifted and they bite, which pulls the tail back in line. With the handbrake on they do neither.
  feelSlide(h){
    const S=this.setup.slide,angle=blend(Math.abs(this.beta),S.from,S.full)*blend(this.u,4,9);
    const loose=angle*this.gas*(1-this.stability());
    this.sliding=follow(this.sliding,loose,loose>this.sliding?S.build:this.gas>.5?S.recover:S.recoverLifted,h);
    this.bite=angle*Math.max(0,1-this.gas*2)*(1-this.handbrake);
  }
  rollTyres(h,cos,sin,grip){
    const V=this.setup;
    const L=this.loc;
    let push=0,side=0,turn=0;
    for(const wheel of this.wheels){
      const s=L.s+wheel.forward*cos-wheel.left*sin,lat=L.lat-wheel.left*cos-wheel.forward*sin;
      wheel.surface=offRoad(s,lat)?V.tyre.shoulder:1;
      const angle=wheel.front?wheelAngle(this.steer,Math.sign(wheel.left),V):0;
      const co=wheel.front?Math.cos(angle):1,si=wheel.front?Math.sin(angle):0;
      const x=this.u-this.r*wheel.left,y=this.v+this.r*wheel.forward;
      wheel.roll(h,x*co+y*si,y*co-x*si,grip*wheel.surface*(wheel.front?1:1-V.slide.rearLoss*this.sliding+V.slide.rearBite*this.bite));

      const forceX=wheel.forceX*co-wheel.forceY*si,forceY=wheel.forceX*si+wheel.forceY*co;
      push+=forceX;
      side+=forceY;
      turn+=wheel.forward*forceY-wheel.left*forceX;
    }
    this.push=push;this.side=side;this.turn=turn;
  }
  turnWheels(h,c){
    const {brakes:B,tyre,wheelRadius:R,wheelInertia:WHEEL_INERTIA}=this.setup;
    for(const wheel of this.wheels)wheel.omega-=wheel.forceX*R/WHEEL_INERTIA*h;
    this.drivetrain.step(h,this.gas,this.brake,this.u,Math.abs(this.beta),this.handbrake);

    const pedal=Math.max(this.brake,this.hold);
    for(const wheel of this.wheels){
      const service=Math.min(pedal*(wheel.front?B.front:B.rear),this.antilock(wheel));
      const hand=wheel.front?0:this.handbrake*B.hand;
      const rolling=wheel.load*R*(wheel.surface<1?tyre.shoulderRolling:tyre.rolling);
      const most=(service+hand+rolling)*h/WHEEL_INERTIA;
      wheel.omega-=clamp(wheel.omega,-most,most);
    }
  }
  // The most brake torque that keeps the wheel near its best slip.
  antilock(wheel){
    const V=this.setup,R=wheel.radius;
    const along=Math.abs(wheel.along);
    if(along<2)return Infinity;

    const way=Math.sign(wheel.along);
    const rearSlip=V.brakes.rearSlip*(1-this.stability()*blend(Math.abs(this.beta),V.assist.brakeAngle,V.assist.brakeRelease));
    const target=(along*(1-(wheel.front?V.brakes.slip:rearSlip))-.2)/R;
    return Math.max(0,(wheel.omega*way-target)*V.wheelInertia*60-wheel.forceX*way*R);
  }
  move(h,cos,sin,speed){
    const {mass:M,gravity:G,inertia:IZ,drag}=this.setup;
    const slope=TR.slopeAt(this.loc.s),air=drag*speed;
    const along=this.slideDrive(speed)-this.bodyBrake(speed);
    const ax=(this.push-air*this.u)/M-G*slope*cos+along*this.u;
    const ay=(this.side-air*this.v)/M+G*slope*sin+along*this.v;

    // Turning the nose does not change the speed: rotate the velocity into the new body frame.
    const r=this.r+(this.turn/IZ+this.assist(h,ax,ay,speed))*h;
    const angle=r*h,ca=Math.cos(angle),sa=Math.sin(angle);
    const u=this.u+ax*h,v=this.v+ay*h;
    this.r=r;
    this.u=u*ca+v*sa;
    this.v=v*ca-u*sa;
    this.ax+=(ax-this.ax)*(1-Math.exp(-h*14));
    this.ay+=(ay-this.ay)*(1-Math.exp(-h*18));
  }
  // Sliding tyres slow the car down. The throttle gives most of that back, never more, per m/s of speed.
  slideDrive(speed){
    const loss=-(this.push*this.u+this.side*this.v)/this.setup.mass;
    return this.setup.slide.keep*this.sliding*this.gas*(1-this.handbrake)*Math.max(0,loss)/Math.max(25,speed*speed);
  }
  // The part of the foot brake that works against the travel itself, per m/s of speed.
  // It leaves the tyres free to steer and fades out with the last bit of speed.
  bodyBrake(speed){
    const surface=this.wheels.reduce((sum,wheel)=>sum+wheel.surface,0)/4;
    return this.setup.brakes.body*this.stability()*surface*(TR.map.grip||1)/Math.max(2,speed);
  }
  // 1 while the driver brakes with the foot brake alone.
  stability(){return this.brake*(1-this.handbrake)}
  // Calms the nose when it turns faster than the car travels. Only the foot brake also pulls a slide straight:
  // without it, catching the car is up to the driver.
  assist(h,ax,ay,speed){
    const {assist:A,slide}=this.setup,fast=blend(this.u,4,10);
    // A fence turns the travel too. Without its part this would steer the nose back into the rail.
    const travelTurn=((ay+this.shoveV)*this.u-(ax+this.shoveU)*this.v)/Math.max(1,speed*speed);
    this.travelTurn+=(travelTurn-this.travelTurn)*(1-Math.exp(-h*10));
    const beyond=Math.max(0,Math.abs(this.beta)-A.brakeAngle)*Math.sign(this.beta);
    const stability=this.stability();
    const steady=A.damping+(A.dampingFast-A.damping)*blend(this.u,22,61)+A.slideDamping*blend(Math.abs(this.beta),slide.from,slide.full);
    const calm=steady*(1-this.handbrake)+A.brakeDamping*stability;
    return fast*(calm*(this.travelTurn-this.r)+A.brakeHelp*stability*beyond);
  }
  body(h,cos,sin,push,side,speed){
    this.suspension.step(h,this.loc.s,this.loc.lat,cos,sin,push,side,speed,speed>1?verticalBend(this.loc.s):0);
    this.dive+=(this.setup.brakes.dive*this.stability()*blend(speed,1,8)-this.dive)*(1-Math.exp(-h*9));
    this.showBody();
  }
  showBody(){
    const body=this.suspension,[fl,fr,rl,rr]=this.wheels;
    this.heave=body.heave;this.pitch=body.pitch+this.dive;this.roll=body.roll;
    this.rideFL=fl.height;this.rideFR=fr.height;this.rideRL=rl.height;this.rideRR=rr.height;
  }
  // What the driver sees and hears of the tyres, from their real slip.
  effects(h){
    let sliding=0,locking=0,smoke=0,kerb=0;
    const L=this.loc;
    for(const wheel of this.wheels){
      const scrubbing=wheel.surface===1?blend(wheel.use,1.15,3)*blend(wheel.scrub,1.5,7):0;
      const locked=Math.abs(wheel.omega*wheel.radius)<Math.abs(wheel.along)*.5;
      sliding=Math.max(sliding,scrubbing);
      if(locked)locking=Math.max(locking,scrubbing);
      if(!wheel.front)smoke=Math.max(smoke,blend(wheel.use,1.6,3.5)*blend(wheel.scrub,1.5,8)*wheel.surface);
      if(onKerb(L.s+wheel.forward,L.lat-wheel.left))kerb=1;
    }
    const [,,left,right]=this.wheels;
    this.slip=sliding;
    this.lockup=locking;
    this.kerb=kerb;
    this.wheelSpin=clamp((left.omega+right.omega)/2*left.radius/Math.max(1,Math.abs(this.u))*Math.sign(this.u||1),0,4);
    this.drifting=this.u>5&&Math.abs(this.beta)>.16&&Math.max(left.use,right.use)>1.2&&this.hit<.05;
    this.smoke+=((this.off?0:smoke)-this.smoke)*(1-Math.exp(-h*12));
    this.thump=Math.max(this.thump*Math.exp(-h*9),this.suspension.thump);
    this.suspension.thump=0;
    this.frontRotation+=(this.wheels[0].omega+this.wheels[1].omega)/2*h;
    this.rearRotation+=(left.omega+right.omega)/2*h;
    this.wallAge=Math.min(1,this.wallAge+h);
    this.hit*=Math.exp(-5*h);
  }
  integrate(h){
    this.yaw+=this.r*h;
    const sn=Math.sin(this.yaw),cs=Math.cos(this.yaw),L=this.loc;
    this.x+=(sn*this.u+cs*this.v)*h;
    this.z+=(cs*this.u-sn*this.v)*h;
    TR.locate(this.x,this.z,L.i,L);
    this.shoveU=this.shoveV=0;
    this.walls(h);
    this.y=TR.heightAt(L.s);
  }
  setWorldVel(vx, vz) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.u = vx * sn + vz * cs; this.v = vx * cs - vz * sn; }
  worldVel() { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); return [sn * this.u + cs * this.v, cs * this.u - sn * this.v]; }
  // Fences are solid, see collision.js.
  walls(h=1/(this.setup.hz*this.setup.substeps)){
    const {u,v}=this,contact=hitFence(this);
    if(!contact)return;

    const {closing,side,spot}=contact;
    TR.locate(this.x,this.z,this.loc.i,this.loc);
    if(!spot)return;

    this.shoveU=clamp((this.u-u)/h,-MOST_SHOVE,MOST_SHOVE);
    this.shoveV=clamp((this.v-v)/h,-MOST_SHOVE,MOST_SHOVE);
    if(spot[0]>1)this.turnNose(h);

    // Avoid repeated suspension kicks when sliding against one fence.
    if(closing>.35&&(this.wallAge>.32||side!==this.wallSide||closing>this.wallPulse*11+1)){
      this.wallPulse=Math.min(1,closing/7);
      this.wallSide=side;
      this.wallAge=0;
      this.suspension.strike(side,this.wallPulse);
    }
    this.feelHit(closing/9,spot);
  }
  // Front wheels that cannot roll forwards do not steer, so a car that stands with its nose against a fence would stay there.
  turnNose(h){
    const {noseTurn,noseGrip}=this.setup.contact;
    const wanted=-this.wheel*noseTurn*this.gas*(1-blend(Math.hypot(this.u,this.v),4,9)),missing=wanted-this.r;
    if(missing*wanted>0)this.r+=clamp(missing,-noseGrip*h,noseGrip*h);
  }
  // hardness from 0 to 1. spot: where on the car, metres ahead and to the left.
  feelHit(hardness,spot){
    if(hardness>this.hit)this.hitSpot=spot;
    this.hit=Math.max(this.hit,Math.min(1,hardness));
  }
}
