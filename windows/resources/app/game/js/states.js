// The car is always in one of two states. Both use the same tyres and steps.
// A state picks the front wheel angle, how loose the rear is, and when to leave.
import { VEHICLE } from './physics.js';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
const blend=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};

export const GRIP={
  loose:0,
  next(car,c){
    const D=VEHICLE.drift;
    if(car.kick<=0||car.u<D.entrySpeed)return this;

    const enough=car.handbrake>0?D.handbrakeSteer:D.entrySteer;
    if(c.steer*car.wheel<=0||Math.abs(car.wheel)<enough)return this;

    car.slideSide=Math.sign(car.wheel);
    return DRIFT;
  },
  wheelTarget(car,limit){
    return -car.wheel*limit;
  }
};

export const DRIFT={
  loose:1,
  next(car){
    const D=VEHICLE.drift;
    if(car.u<D.exitSpeed||car.hit>D.exitHit)return GRIP;
    if(car.kick>0)return this;

    const settled=car.beta*car.slideSide<D.exitSlip&&this.slipTarget(car)<D.exitSlip;
    return settled?GRIP:this;
  },
  // Steering into the slide holds the angle, the throttle keeps it up.
  // Letting go of either, or steering out, brings the target back to zero.
  slipTarget(car){
    const D=VEHICLE.drift;
    const angle=mix(D.slowAngle,D.fastAngle,blend(car.u,D.slow,D.fast))+car.handbrake*D.handbrakeAngle;
    const power=car.kick>0?1:car.gas;
    return clamp(car.wheel*car.slideSide,0,1)*angle*mix(D.coastShare,1,power);
  },
  // Countersteer help: the front wheels point where the car is travelling, then
  // lean just enough to bring the slide to its target. Tyres do all the work.
  // Counted towards the inside of the slide. Little lean outwards keeps the exit soft.
  wheelTarget(car){
    const D=VEHICLE.drift,inside=-car.slideSide;
    const missing=this.slipTarget(car)+car.beta*inside;
    const back=D.swingBack+D.swingCounter*clamp(car.wheel*inside,0,1);
    const swing=clamp(missing*D.angleGain,-back,D.swingOut);
    const lean=clamp((swing+(car.travelTurn-car.r)*inside)*D.turnGain,-D.leanOut,D.leanIn);
    const travel=Math.atan2(car.v+VEHICLE.frontArm*car.r,Math.max(car.u,1));
    return clamp(travel+lean*inside,-D.lock,D.lock);
  }
};
