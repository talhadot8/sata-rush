// From a key to the front wheels: hands that need time and an angle that suits the speed.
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
// In a slide the front wheels do what the driver's hands do, nothing else: no countersteer by itself. Steering
// against the slide has room to reach the direction of travel and pass it, so the driver can catch the car.
// While the tyres still grip, the wheels centre themselves by a degree or two, as on any car.
// slide: angle from the nose to the direction of travel, positive when it points left.
export function frontWheelTarget(hands,range,slide,forwardSpeed){
  const against=hands*slide<0?Math.abs(slide)*blend(forwardSpeed,3,8)+S.catch*range:0;
  const soft=mix(S.soft,S.softFast,blend(forwardSpeed,11,61));
  const turned=hands*(1-soft+soft*Math.abs(hands));
  const grips=1-blend(Math.abs(slide),S.centreFrom,S.centreTo);
  const centring=S.centring*slide**3/(slide*slide+.005)*blend(forwardSpeed,3,8)*grips;
  return clamp(centring-turned*Math.max(range,against),-S.lock,S.lock);
}
