// Engine, clutch, automatic gearbox and limited-slip differential. The parts meet
// through torque impulses, so nothing can overshoot at any speed or step size.
import { VEHICLE } from './setup.js';
import { blend } from './steering.js';
const RPM=60/(2*Math.PI);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Engine turns per wheel turn in each gear, counted from 1, so that the limiter is at the road speed the setup names.
const ratioFor=(setup,kmh)=>setup.engine.limiter/RPM*setup.wheelRadius/(kmh/3.6);
const ratiosOf=setup=>[0,...setup.gearbox.speeds.map(kmh=>ratioFor(setup,kmh))];
const SHARED_RATIOS=ratiosOf(VEHICLE);

export function engineTorque(rpm,curve=VEHICLE.engine.torque){
  let i=1;
  while(i<curve.length-1&&rpm>curve[i][0])i++;
  const [fromRpm,from]=curve[i-1],[toRpm,to]=curve[i];
  return from+(to-from)*clamp((rpm-fromRpm)/(toRpm-fromRpm),0,1);
}
// Most push of the rivals at a road speed, newtons: the shared engine in its best gear.
export function driveForce(speed){
  const {engine,wheelRadius}=VEHICLE;
  let best=0;
  for(let gear=1;gear<SHARED_RATIOS.length;gear++){
    const rpm=Math.max(3000,speed/wheelRadius*SHARED_RATIOS[gear]*RPM);
    if(rpm<engine.limiter)best=Math.max(best,engineTorque(rpm)*SHARED_RATIOS[gear]*engine.efficiency/wheelRadius);
  }
  return best;
}

export class Drivetrain {
  constructor(setup,left,right){
    this.setup=setup;
    this.left=left;this.right=right;
    this.ratios=ratiosOf(setup);
    this.reverse=-ratioFor(setup,setup.gearbox.reverse);
    this.top=setup.gearbox.speeds.length;
    this.reset(0);
  }
  reset(speed){
    const {engine,gearbox,wheelRadius}=this.setup;
    this.gear=1;
    while(this.gear<this.top&&speed/wheelRadius*this.ratios[this.gear]*RPM>gearbox.kickdown)this.gear++;
    this.shifting=0;
    this.sinceShift=9;
    this.engine=Math.max(engine.idle/RPM,speed/wheelRadius*this.ratios[this.gear]);
    this.load=0;
    this.cut=0;
  }
  get rpm(){return this.engine*RPM}
  get ratio(){return this.gear<0?this.reverse:this.ratios[this.gear]}

  // ---- Gear choice, once per tick. road: speed along the nose, m/s.
  chooseGear(dt,road,gas,brake,reverse,sliding){
    this.shifting=Math.max(0,this.shifting-dt);
    this.sinceShift+=dt;
    if(reverse||this.gear<0){
      this.gear=reverse?-1:1;
      return;
    }
    if(this.shifting>0)return;

    const {engine,gearbox:GB,wheelRadius}=this.setup;
    const at=gear=>road/wheelRadius*this.ratios[gear]*RPM;
    // With the wheels spinning the engine reaches the limiter before the car is fast enough.
    const onLimiter=this.rpm>engine.limiter-150&&this.sinceShift>.5;
    const enough=onLimiter?sliding?GB.spinning:GB.upshift*.88:GB.upshift;
    if(this.gear<this.top&&at(this.gear)>enough){
      this.shift(1);
      return;
    }
    if(this.gear===1||this.sinceShift<.16)return;

    const allowed=sliding&&gas>.1?GB.sliding:brake>.2?GB.braking:gas>.6?GB.kickdown:GB.cruising;
    if(at(this.gear-1)<allowed)this.shift(-1);
  }
  shift(step){
    this.gear+=step;
    this.shifting=this.setup.gearbox.shiftTime;
    this.sinceShift=0;
  }

  // ---- One substep: torque from the engine to the two rear wheels.
  step(h,gas,brake,road,slide,handbrake){
    const {engine:E,differential:D,wheelInertia:WHEEL_INERTIA}=this.setup;
    const ratio=this.ratio,rpm=this.rpm,{left,right}=this;
    const input=(left.omega+right.omega)/2*ratio;
    const open=this.shifting>0||handbrake>.1;

    // 1. Torque at the crank. With the clutch open the engine matches the next gear, or revs with the pedal.
    const wanted=this.pedalTorque(rpm,gas);
    const allowed=wanted>0?Math.min(wanted,this.tractionLimit(ratio,road,slide)):Math.max(wanted,-this.overrunLimit(ratio,road,brake));
    this.cut=wanted>1?1-allowed/wanted:0;
    const free=this.shifting>0?input:(E.idle+gas*E.freeRevs)/RPM;
    const matching=clamp((Math.max(free,E.idle/RPM)-this.engine)*E.inertia*(this.shifting>0?40:9),-900,900);
    const torque=open?matching:allowed;
    this.engine=Math.max(0,this.engine+torque/E.inertia*h);
    this.load=this.shifting>0?0:torque/engineTorque(rpm,E.torque);

    // 2. The clutch brings engine and gearbox together, as far as it can hold.
    if(!open){
      const capacity=this.clutchCapacity();
      const together=(this.engine-input)/(1/E.inertia+ratio*ratio/(2*WHEEL_INERTIA));
      const impulse=clamp(together,-capacity*h,capacity*h);
      this.engine-=impulse/E.inertia;
      const push=impulse*ratio/(2*WHEEL_INERTIA);
      left.omega+=push;
      right.omega+=push;
    }

    // 3. The differential lets the rear wheels differ, but not freely.
    const hold=(D.preload+D.lock*Math.abs(torque*ratio))*h;
    const even=clamp((left.omega-right.omega)*WHEEL_INERTIA/2,-hold,hold)/WHEEL_INERTIA;
    left.omega-=even;
    right.omega+=even;
  }
  pedalTorque(rpm,gas){
    const E=this.setup.engine;
    const friction=E.friction+E.frictionPerRpm*rpm;
    const idling=rpm<E.idle+50?clamp((E.idle+50-rpm)*1.5,0,250)+friction:0;
    if(rpm>E.limiter)return -friction;
    return Math.max(gas*(engineTorque(rpm,E.torque)*E.efficiency+friction)-friction,idling-friction);
  }
  // Light traction control: lets the wheels slip past their best grip, not run away.
  tractionLimit(ratio,road,slide){
    const {traction:TC,wheelRadius:R}=this.setup;
    const sideways=Math.max(0,slide-TC.slideFrom)*(1-blend(road,TC.slideSlow,TC.slideNone));
    const slip=TC.slip+(TC.slipFast-TC.slip)*blend(road,TC.slow,TC.fast)+TC.slide*sideways;
    const target=(Math.abs(road)*(1+slip)+(ratio>0?TC.launch:TC.reverse))/R;
    return this.torqueTowards(target,1,ratio);
  }
  // Engine braking may slow the rear wheels, not lock them, least of all on top of the brakes.
  overrunLimit(ratio,road,brake){
    const {traction,wheelRadius}=this.setup;
    return this.torqueTowards((Math.abs(road)*(1-traction.overrun*(1-.7*brake))-.3)/wheelRadius,-1,ratio);
  }
  // Crank torque that holds the grip of the rear tyres and brings them to a target speed.
  torqueTowards(target,way,ratio){
    const {left,right}=this,{engine,wheelInertia,wheelRadius}=this.setup,direction=way*Math.sign(ratio);
    const grip=(left.forceX+right.forceX)*direction*wheelRadius;
    const gap=way*(target-Math.abs(left.omega+right.omega)/2);
    const inertia=2*wheelInertia+engine.inertia*ratio*ratio;
    return Math.max(0,(grip+gap*inertia*25)/Math.abs(ratio));
  }
  // In the lowest gear the clutch slips while pulling away, so the engine can rev.
  clutchCapacity(){
    const E=this.setup.engine;
    const grip=Math.abs(this.gear)===1?E.launchGrip:E.clutchGrip;
    return clamp((this.rpm-E.clutchBite)*grip,0,E.clutchMax);
  }
}
