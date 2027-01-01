// From a key to the front wheels: hands that need time, an angle that suits the speed,
// and caster, which makes the front wheels follow the direction of travel in a slide.
import { VEHICLE } from './setup.js';
import { speedGrip } from './tyre.js';
const V=VEHICLE, S=V.steering, BASE=V.frontArm+V.rearArm;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
export const blend=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
export const follow=(a,b,rate,h)=>a+clamp(b-a,-rate*h,rate*h);

// Keyboard sensitivity 1 to 100. The default, 75, steers at the times in VEHICLE.
export const steeringGain=level=>2**((clamp(+level||75,1,100)-75)/35);
// Ackermann: the inner wheel turns further. side is 1 for the left wheel.
export function wheelAngle(steer,side){
  const bend=Math.tan(steer)/BASE;
  return Math.atan(BASE*bend/(1-side*V.trackWidth*.5*bend));
}
// The driver's hands. 1 is full right.
export function turnHands(hands,h,c,speed){
  const wanted=clamp(c.steer||0,-1,1);
  const time=wanted?mix(S.time,S.timeFast,blend(speed,11,61)):S.centreTime;
  const crossing=wanted*hands<0?1.6:1;
  return follow(hands,wanted,crossing*steeringGain(c.level)/time,h);
}
// Most steering angle at this speed: the corner it can hold plus the slip its tyres need.
export function steeringRange(speed,radius,grip){
  const parking=Math.atan(BASE/clamp(+radius||V.radius,V.minRadius,V.maxRadius));
  const corner=Math.atan(BASE*S.corner*speedGrip(speed)*grip/Math.max(1,speed*speed));
  return Math.min(parking,corner+mix(S.reserve,S.reserveFast,blend(speed,15,60)));
}
// slide: angle from the nose to the direction of travel, positive when it points left.
export function frontWheelTarget(hands,range,slide,forwardSpeed){
  const rolling=blend(forwardSpeed,3,8);
  const deeper=hands*slide>0?1-blend(Math.abs(slide),V.assist.easeFrom,V.assist.easeTo)*rolling:1;
  const soft=mix(S.soft,S.softFast,blend(forwardSpeed,11,61));
  const turned=hands*(1-soft+soft*Math.abs(hands));
  const caster=S.caster*slide*slide*slide/(slide*slide+S.casterFrom*S.casterFrom)*rolling;
  return clamp(caster-turned*range*deeper,-S.lock,S.lock);
}
