// From a key to the front wheels: hands on a wheel with weight, and an angle that suits the speed.
import { VEHICLE } from './setup.js';
import { speedGrip } from './tyre.js';
// The functions below take the values of the car they steer. Without them they use the shared ones.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
export const blend=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
export const follow=(a,b,rate,h)=>a+clamp(b-a,-rate*h,rate*h);

// Keyboard sensitivity 1 to 100. The default, 75, steers at the times in setup.js.
export const steeringGain=level=>2**((clamp(+level||75,1,100)-75)/35);
// Ackermann: the inner wheel turns further. side is 1 for the left wheel.
export function wheelAngle(steer,side,V=VEHICLE){
  const base=V.frontArm+V.rearArm,bend=Math.tan(steer)/base;
  return Math.atan(base*bend/(1-side*V.trackWidth*.5*bend));
}
// The driver's hands on a wheel with weight, moved in place. 1 is full right. They speed up and settle like a hand
// does, get slower the harder the car corners, and let the tyres pull the wheel back to straight.
// load: 0 on a straight, 1 at the limit of the grip.
export function turnHands(hands,h,c,speed,load,S=VEHICLE.steering){
  const wanted=clamp(c.steer||0,-1,1);
  const against=wanted*hands.at<0;
  const turning=mix(S.turnIn,S.turnInFast,blend(speed,11,61))*(1-S.weight*load);
  const quickness=steeringGain(c.level)*(against?S.opposite:wanted?turning:mix(S.release,S.releaseLoaded,load));

  // A critically damped spring, solved exactly so every step size gives the same path.
  const gap=hands.at-wanted,pull=(hands.rate+quickness*gap)*h,fade=Math.exp(-quickness*h);
  hands.at=clamp(wanted+(gap+pull)*fade,-1,1);
  hands.rate=(hands.rate-quickness*pull)*fade;
}
// Most steering angle at this speed: the corner it can hold plus the slip its tyres need.
export function steeringRange(speed,radius,grip,V=VEHICLE){
  const S=V.steering,base=V.frontArm+V.rearArm;
  const parking=Math.atan(base/clamp(+radius||V.radius,V.minRadius,V.maxRadius));
  const corner=Math.atan(base*S.corner*speedGrip(speed,V.tyre)*grip/Math.max(1,speed*speed));
  return Math.min(parking,corner+mix(S.reserve,S.reserveFast,blend(speed,15,60)));
}
// In a slide the front wheels do what the driver's hands do, nothing else: no countersteer by itself. Steering
// against the slide has room to reach the direction of travel and pass it, so the driver can catch the car.
// While the tyres still grip, the wheels centre themselves by a degree or two, as on any car.
// slide: angle from the nose to the direction of travel, positive when it points left.
export function frontWheelTarget(hands,range,slide,forwardSpeed,S=VEHICLE.steering){
  const against=hands*slide<0?Math.abs(slide)*blend(forwardSpeed,3,8)+S.catch*range:0;
  const soft=mix(S.soft,S.softFast,blend(forwardSpeed,11,61));
  const turned=hands*(1-soft+soft*Math.abs(hands));
  const grips=1-blend(Math.abs(slide),S.centreFrom,S.centreTo);
  const centring=S.centring*slide**3/(slide*slide+.005)*blend(forwardSpeed,3,8)*grips;
  return clamp(centring-turned*Math.max(range,against),-S.lock,S.lock);
}
