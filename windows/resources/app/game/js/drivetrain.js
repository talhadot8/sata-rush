// Engine, clutch, automatic gearbox and limited-slip differential. The parts meet
// through torque impulses, so nothing can overshoot at any speed or step size.
import { VEHICLE } from './setup.js';
import { blend } from './steering.js';
const V=VEHICLE, E=V.engine, GB=V.gearbox, D=V.differential, TC=V.traction, R=V.wheelRadius;
const RPM=60/(2*Math.PI), WHEEL_INERTIA=V.wheelInertia;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const ratioFor=kmh=>E.limiter/RPM*R/(kmh/3.6);
const RATIOS=[0,...GB.speeds.map(ratioFor)], REVERSE=-ratioFor(GB.reverse), TOP=GB.speeds.length;

export function engineTorque(rpm){
  const curve=E.torque;
  let i=1;
  while(i<curve.length-1&&rpm>curve[i][0])i++;
  const [fromRpm,from]=curve[i-1],[toRpm,to]=curve[i];
  return from+(to-from)*clamp((rpm-fromRpm)/(toRpm-fromRpm),0,1);
}
// Most push at a road speed in the best gear, newtons. The rivals use it too.
export function driveForce(speed){
  let best=0;
  for(let gear=1;gear<=TOP;gear++){
    const rpm=Math.max(3000,speed/R*RATIOS[gear]*RPM);
    if(rpm<E.limiter)best=Math.max(best,engineTorque(rpm)*RATIOS[gear]*E.efficiency/R);
  }
  return best;
}

export class Drivetrain {
  constructor(left,right){
    this.left=left;this.right=right;
    this.reset(0);
  }
  reset(speed){
    this.gear=1;
    while(this.gear<TOP&&speed/R*RATIOS[this.gear]*RPM>GB.kickdown)this.gear++;
    this.shifting=0;
    this.sinceShift=9;
    this.engine=Math.max(E.idle/RPM,speed/R*RATIOS[this.gear]);
    this.load=0;
    this.cut=0;
  }
  get rpm(){return this.engine*RPM}
  get ratio(){return this.gear<0?REVERSE:RATIOS[this.gear]}

  // ---- Gear choice, once per tick. road: speed along the nose, m/s.
  chooseGear(dt,road,gas,brake,reverse,sliding){
    this.shifting=Math.max(0,this.shifting-dt);
    this.sinceShift+=dt;
    if(reverse||this.gear<0){
      this.gear=reverse?-1:1;
      return;
    }
    if(this.shifting>0)return;

    const at=gear=>road/R*RATIOS[gear]*RPM;
    // With the wheels spinning the engine reaches the limiter before the car is fast enough.
    const onLimiter=this.rpm>E.limiter-150&&this.sinceShift>.5;
    const enough=onLimiter?sliding?GB.spinning:GB.upshift*.88:GB.upshift;
    if(this.gear<TOP&&at(this.gear)>enough){
      this.shift(1);
      return;
    }
    if(this.gear===1||this.sinceShift<.16)return;

    const allowed=sliding&&gas>.1?GB.sliding:brake>.2?GB.braking:gas>.6?GB.kickdown:GB.cruising;
    if(at(this.gear-1)<allowed)this.shift(-1);
  }
  shift(step){
    this.gear+=step;
    this.shifting=GB.shiftTime;
    this.sinceShift=0;
  }

  // ---- One substep: torque from the engine to the two rear wheels.
  step(h,gas,brake,road,slide,handbrake){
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
    this.load=this.shifting>0?0:torque/engineTorque(rpm);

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
    const friction=E.friction+E.frictionPerRpm*rpm;
    const idling=rpm<E.idle+50?clamp((E.idle+50-rpm)*1.5,0,250)+friction:0;
    if(rpm>E.limiter)return -friction;
    return Math.max(gas*(engineTorque(rpm)*E.efficiency+friction)-friction,idling-friction);
  }
  // Light traction control: lets the wheels slip past their best grip, not run away.
  tractionLimit(ratio,road,slide){
    const sideways=Math.max(0,slide-TC.slideFrom)*(1-blend(road,TC.slideSlow,TC.slideNone));
    const slip=TC.slip+(TC.slipFast-TC.slip)*blend(road,TC.slow,TC.fast)+TC.slide*sideways;
    const target=(Math.abs(road)*(1+slip)+(ratio>0?TC.launch:TC.reverse))/R;
    return this.torqueTowards(target,1,ratio);
  }
  // Engine braking may slow the rear wheels, not lock them, least of all on top of the brakes.
  overrunLimit(ratio,road,brake){
    return this.torqueTowards((Math.abs(road)*(1-TC.overrun*(1-.7*brake))-.3)/R,-1,ratio);
  }
  // Crank torque that holds the grip of the rear tyres and brings them to a target speed.
  torqueTowards(target,way,ratio){
    const {left,right}=this,direction=way*Math.sign(ratio);
    const grip=(left.forceX+right.forceX)*direction*R;
    const gap=way*(target-Math.abs(left.omega+right.omega)/2);
    const inertia=2*WHEEL_INERTIA+E.inertia*ratio*ratio;
    return Math.max(0,(grip+gap*inertia*25)/Math.abs(ratio));
  }
  // In the lowest gear the clutch slips while pulling away, so the engine can rev.
  clutchCapacity(){
    const grip=Math.abs(this.gear)===1?E.launchGrip:E.clutchGrip;
    return clamp((this.rpm-E.clutchBite)*grip,0,E.clutchMax);
  }
}
