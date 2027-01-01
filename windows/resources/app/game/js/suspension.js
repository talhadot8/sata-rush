// The body on its springs: it can rise, pitch and roll. Wheel loads come from here.
// pitch is positive nose down, roll is positive left side up.
import { VEHICLE } from './setup.js';
import { surfaceHeight } from './road.js';
const V=VEHICLE, S=V.suspension, BASE=V.frontArm+V.rearArm;
const REST_FRONT=V.mass*V.gravity*V.rearArm/BASE/2, REST_REAR=V.mass*V.gravity*V.frontArm/BASE/2;

export class Suspension {
  constructor(wheels){
    this.wheels=wheels;
    this.springs=new Float64Array(4);
    this.reset();
  }
  reset(){
    this.heave=this.pitch=this.roll=0;
    this.heaveRate=this.pitchRate=this.rollRate=0;
    this.thump=0;
    for(const wheel of this.wheels)wheel.load=wheel.front?REST_FRONT:REST_REAR;
  }
  // Put the wheels on the ground where the car stands, without a drop.
  settle(s,lat,cos,sin){
    for(const wheel of this.wheels){
      wheel.height=surfaceHeight(s+wheel.forward*cos-wheel.left*sin,lat-wheel.left*cos-wheel.forward*sin);
      wheel.heightRate=0;
    }
    const [fl,fr,rl,rr]=this.wheels;
    this.heave=(fl.height+fr.height+rl.height+rr.height)/4;
    this.roll=(fl.height-fr.height+rl.height-rr.height)/(2*V.trackWidth);
    this.pitch=(rl.height+rr.height-fl.height-fr.height)/(2*BASE);
  }
  // cos and sin: the nose against the road. push and side: tyre forces on the car.
  step(h,s,lat,cos,sin,push,side,speed,bend){
    const wheels=this.wheels;

    // 1. Follow the ground and compress the springs.
    for(let i=0;i<4;i++){
      const wheel=wheels[i];
      const ground=surfaceHeight(s+wheel.forward*cos-wheel.left*sin,lat-wheel.left*cos-wheel.forward*sin);
      wheel.heightRate=(ground-wheel.height)*S.envelope;
      wheel.height+=wheel.heightRate*(1-Math.exp(-S.envelope*h))/S.envelope;
      wheel.travel=wheel.height-this.heave-this.roll*wheel.left+this.pitch*wheel.forward;
      this.springs[i]=this.spring(wheel);
    }

    // 2. Anti-roll bars resist the difference between left and right.
    const frontBar=S.frontBar*(wheels[0].travel-wheels[1].travel);
    const rearBar=S.rearBar*(wheels[2].travel-wheels[3].travel);
    this.springs[0]+=frontBar;this.springs[1]-=frontBar;
    this.springs[2]+=rearBar;this.springs[3]-=rearBar;

    // 3. Part of the load moves through the suspension arms at once.
    const along=S.antiDive*push*V.cgHeight/BASE/2;
    let lift=0,pitchTurn=-push*V.cgHeight,rollTurn=side*V.cgHeight;
    for(let i=0;i<4;i++){
      const wheel=wheels[i];
      const axleShare=(wheel.front?V.rearArm:V.frontArm)/BASE;
      const across=side*axleShare*S.rollCentre/V.trackWidth;
      const arms=(wheel.front?-along:along)-Math.sign(wheel.left)*across;
      wheel.load=Math.max(0,this.springs[i]+arms);
      lift+=wheel.load;
      pitchTurn-=wheel.load*wheel.forward;
      rollTurn+=wheel.load*wheel.left;
    }

    // 4. Move the body. A crest takes the road away from under it.
    const air=V.downforce*speed*speed;
    const airTurn=air*(V.aeroBalance*V.frontArm-(1-V.aeroBalance)*V.rearArm);
    this.heaveRate+=((lift-air)/V.mass-V.gravity-bend*speed*speed)*h;
    this.pitchRate+=(pitchTurn+airTurn)/V.pitchInertia*h;
    this.rollRate+=rollTurn/V.rollInertia*h;
    this.heave+=this.heaveRate*h;
    this.pitch+=this.pitchRate*h;
    this.roll+=this.rollRate*h;
  }
  // A barrier stops the wheels first, so the body leans towards it. side is 1 on the right.
  strike(side,hardness){
    this.rollRate+=side*hardness*.9;
    this.heaveRate+=hardness*.25;
  }
  spring(wheel){
    const rate=wheel.heightRate-this.heaveRate-this.rollRate*wheel.left+this.pitchRate*wheel.forward;
    const rest=wheel.front?REST_FRONT:REST_REAR;
    const stiffness=wheel.front?S.frontSpring:S.rearSpring;
    const beyond=Math.max(0,wheel.travel-S.travel);
    const damper=rate*(rate>0?S.bump:S.rebound);
    this.thump=Math.max(this.thump,Math.abs(rate));
    return rest+stiffness*wheel.travel+S.bumpStop*beyond+damper;
  }
}
