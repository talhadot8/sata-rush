// One tyre. Slip builds up as the tyre rolls, force follows slip up to a peak and
// then falls off a little. Driving, braking and cornering share that one peak.
import { VEHICLE } from './setup.js';
const TYRE=VEHICLE.tyre, STATIC_LOAD=VEHICLE.mass*VEHICLE.gravity/4;
const DAMPED_BELOW=3, DAMPING=.03, MOST_SLIP=5;

// Magic formula with the peak moved to slip 1, so the peak slips above mean what they say.
const SHAPE=2-Math.asin(TYRE.slideGrip)*2/Math.PI;
const STEEPNESS=(()=>{
  const goal=Math.tan(Math.PI/2/SHAPE);
  let low=0,high=9;
  for(let i=0;i<50;i++){
    const middle=(low+high)/2;
    if(2*middle-Math.atan(middle)<goal)low=middle;
    else high=middle;
  }
  return low;
})();
export function gripShape(slip){
  const x=STEEPNESS*slip;
  return Math.sin(SHAPE*Math.atan(2*x-Math.atan(x)));
}

// Grip grows with speed, for every car on the road.
export const speedGrip=speed=>1+TYRE.speedGrip*Math.min(speed,TYRE.speedGripTo);
// Fastest speed through a bend (1/m) with this much grip (m/s2 at a standstill): bend*v*v = grip*speedGrip(v).
export function cornerSpeed(bend,grip){
  const gain=grip*TYRE.speedGrip;
  return Math.min(VEHICLE.rivals.topSpeed,(gain+Math.sqrt(gain*gain+4*bend*grip))/(2*Math.max(bend,1e-5)));
}

export class Wheel {
  // forward and left: metres from the centre of gravity.
  constructor(forward,left){
    this.front=forward>0;
    this.forward=forward;
    this.left=left;
    this.peak=this.front?TYRE.frontPeak:TYRE.rearPeak;
    this.grip=this.front?TYRE.frontGrip:TYRE.rearGrip;
    this.reset(0);
  }
  reset(speed){
    this.omega=speed/VEHICLE.wheelRadius;
    this.along=speed;this.across=0;
    this.slipX=this.slipY=0;
    this.forceX=this.forceY=0;
    this.load=STATIC_LOAD;
    this.use=0;this.scrub=0;
    this.surface=1;
    this.height=0;this.heightRate=0;this.travel=0;
  }
  // along and across: speed of the contact patch in the direction the wheel points.
  roll(h,along,across,grip){
    this.along=along;this.across=across;
    const rim=this.omega*VEHICLE.wheelRadius;
    const spin=rim-along;
    const transport=Math.max(Math.abs(along),Math.abs(rim));

    // 1. The contact patch takes up slip over the relaxation length.
    const settle=transport*h/TYRE.relaxation;
    const keep=Math.exp(-settle);
    const gain=settle>1e-6?(1-keep)/transport:h/TYRE.relaxation;
    this.slipX=this.slipX*keep+spin*gain;
    this.slipY=this.slipY*keep-across*gain;

    // 2. Near standstill the tyre is a spring, so it needs a little damping.
    const damping=DAMPING*Math.max(0,1-transport/DAMPED_BELOW);
    const x=(this.slipX+spin*damping)/TYRE.drivePeak;
    const y=(this.slipY-across*damping)/this.peak;
    const slip=Math.hypot(x,y);
    if(slip>MOST_SLIP){
      this.slipX*=MOST_SLIP/slip;
      this.slipY*=MOST_SLIP/slip;
    }

    // 3. Force points against the sliding.
    const loaded=this.load/STATIC_LOAD-1;
    this.scrub=Math.hypot(spin,across);
    const hot=(this.scrub/TYRE.hotScrub)**4;
    const most=this.load*this.grip*grip*(1-TYRE.loadLoss*Math.min(2,loaded))*(1-TYRE.hotLoss*hot/(1+hot));
    const force=slip>1e-9?most*gripShape(slip)/slip:0;
    this.forceX=force*x*TYRE.driveGrip;
    this.forceY=force*y;
    this.use=slip;
  }
}
