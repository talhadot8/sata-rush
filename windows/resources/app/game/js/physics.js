// SI units. Body +u forwards (+Z), +v left (+X), positive yaw turns left.
import * as TR from './track.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const blend=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const follow=(a,b,rate,h)=>a+clamp(b-a,-rate*h,rate*h);

// Shared by every player model. Wheel centres come from car.js. Drivetrain,
// mass, CG height and inertia retain the 3.5 cars' scale. Grip is arcade-tuned.
export const VEHICLE=Object.freeze({
  mass:1500, inertia:2300, cgHeight:.46, frontArm:1.485, rearArm:1.315,
  trackWidth:1.952, wheelRadius:.384, gravity:9.81,
  radius:3.4, minRadius:3.1, maxRadius:6, steerTime:.15, centreTime:.115,
  lowSpeed:4, dynamicSpeed:9, turnAccel:21, steerReserve:.12,
  engineForce:17250, power:560000, topSpeed:88, reverseSpeed:7, reverseForce:7500,
  throttleRise:5, throttleFall:10, coast:1.4, drag:.78, rolling:180,
  brakeForce:15750, brakeRate:10, reverseDelay:.18, handTime:1.8,
  longitudinal:2.02, lateral:2.15, frontGrip:1, rearGrip:1.09, shoulder:.53,
  frontStiffness:13, rearStiffness:16, slipStiffness:12, yawDamping:1.1, loadSensitivity:.36,
  brakeYawDamping:2, slipDamping:5, speedDamping:.12, lowTurnThrottle:.97, highTurnThrottle:.39, powerFadeStart:22, powerFadeEnd:28,
  substeps:2, hz:120
});
const VCFG=VEHICLE, {mass:M,gravity:G,frontArm:LA,rearArm:LB,inertia:IZ}=VCFG, WB=LA+LB;
export function steeringProfile(level) {
  const n=clamp(+level||50,1,100);
  return {gain:n<50?.35+.65*(n-1)/49:1+1.4*(n-50)/50+4*((n-50)/50)**4};
}
export function wheelAngle(steer,side){
  // Ackermann: positive side is the left front wheel.
  const k=Math.tan(steer)/WB;
  return Math.atan(WB*k/(1-side*VCFG.trackWidth*.5*k));
}
export function driveForce(sp){
  return Math.min(VCFG.engineForce,VCFG.power/Math.max(1,sp));
}
function drag(sp){return (VCFG.drag*sp*sp+VCFG.rolling*Math.min(1,sp))/M}

// Longitudinal slip is the quasi-steady slip required for the requested
// drive/brake force. Beyond peak slip a locked tyre loses cornering capacity.
function axle(out, demand, normal, mu, angle, rear, lock){
  const maxX=normal*mu*VCFG.longitudinal;
  // Sublinear load response approximates load-sensitive cornering stiffness.
  const staticLoad=M*G*(rear?LA:LB)/WB;
  const effectiveLoad=staticLoad+(normal-staticLoad)*VCFG.loadSensitivity;
  const maxY=effectiveLoad*mu*VCFG.lateral*(rear?VCFG.rearGrip:VCFG.frontGrip);
  const slip=clamp(demand/maxX,-1,1)/VCFG.slipStiffness;
  out.slip=slip+(slip<0?(-1-slip)*lock:0);
  const use=slip*VCFG.slipStiffness;
  out.x=use*maxX;
  const cap=maxY*(1-lock)*Math.sqrt(Math.max(0,1-use*use));
  out.y=-cap*Math.tanh((rear?VCFG.rearStiffness:VCFG.frontStiffness)*angle);
  out.use=Math.hypot(use,out.y/maxY);
}
const tyre = a => Math.sin(1.4 * Math.atan(13 * a));

export class Player {
  constructor(){this.prog=0;}
  reset(s,lat){
    const p=TR.at(s,lat);
    Object.assign(this,p,{yaw:TR.yawAt(s),u:0,v:0,r:0,steer:0,gas:0,brake:0,ax:0,ay:0,
      handbrake:0,brakeTime:0,clutch:0,entrySpeed:0,slidePull:false,slideExit:0,turnRelease:0,turnTime:0,smoke:0,wheelSpin:1,slip:0,
      wallAge:1,wallPulse:0,wallSide:0,rearSlip:0,drifting:false,slide:0,hit:0,off:false,stuck:0,wrong:0,
      front:{},rear:{},frontRotation:0,rearRotation:0});
    this.loc=TR.locate(this.x,this.z);
    this.prev=null;
  }
  savePose(){
    const q=this.prev??={};
    q.x=this.x;q.y=this.y;q.z=this.z;q.yaw=this.yaw;
    q.frontRotation=this.frontRotation;q.rearRotation=this.rearRotation;
  }
  view(alpha){
    if(!this.prev)return this;
    const p=this.prev, v=Object.create(this);
    for(const k of ['x','y','z','yaw','frontRotation','rearRotation'])v[k]=p[k]+alpha*(this[k]-p[k]);
    return v;
  }
  // Version 3.5 pressure, axle loads, handbrake turn and grip recovery.
  // These axle arms belong to the original brake calibration.
  brakeStep(dt, cmd) {
    const LA=1.35, LB=1.45, STOP_SECONDS=VCFG.handTime;
    const L = this.loc, u = this.u, sp = Math.abs(u);
    let gas = cmd.gas, brake = cmd.brake;
    const grip = (TR.map.grip || 1)*(cmd.grip||1);
    const he = TR.wrapA(this.yaw - TR.yawAt(L.s));
    // Take drive torque away immediately. Build line pressure in 50 ms.
    const pulled = !!cmd.handbrake;
    // Release line pressure and re-engage drive on the first simulation
    // step after releasing Space with the accelerator still down.
    if (!pulled && this.brakeTime > 0 && cmd.src === 'keys' && gas > .05 && !brake && !cmd.reverse) {
      this.handbrake = this.clutch = 0;
      this.gas = Math.max(this.gas, gas*.35);
    }
    if (pulled && !this.brakeTime) {
      this.entrySpeed = Math.hypot(u,this.v);
      this.slidePull = u > 6 && (cmd.slide ?? Math.abs(cmd.steer) > .02);
    }
    this.brakeTime = pulled ? this.brakeTime + dt : 0;
    this.handbrake = pulled ? Math.min(1, Math.max(.48,this.handbrake) + dt*10.4)
                             : Math.max(0,this.handbrake - dt*13);
    const reverse = cmd.reverse && !pulled;
    if (pulled) { gas = 0; brake = 0; }
    // A short pull while turning unloads the rear. A sustained pull
    // progressively balances both axles to complete the stop.
    const turning = cmd.slide ?? Math.abs(cmd.steer) > .02;
    // Use the actual steering key for an immediate handbrake turn, even
    // when the steering wheel is still crossing over from the other side.
    const input = cmd.src === 'keys' && cmd.turnKey != null ? cmd.turnKey : cmd.steer;
    const sharp = pulled && u>0 && Math.abs(input)>.01 && (turning || !!cmd.turnKey);
    this.turnTime = sharp ? this.turnTime+dt : 0;
    const drift = sharp ? clamp((u-6)/6,0,1)*clamp((.65-this.turnTime)/.30,0,1) : 0;
    if (sharp) this.turnRelease=.20;
    else this.turnRelease=Math.max(0,this.turnRelease-dt);
    // Keep the slide separate from the increased grip for regular steering.
    // Keep the old grip throughout the slide and its immediate recovery.
    if (pulled) this.slideExit = 1.2 + .84*clamp((25-sp)/8,0,1);
    else if (this.slideExit > 0) {
      this.slideExit = Math.max(0, this.slideExit - dt);
      const settled = this.slideExit < 1.02 && this.smoke < .02 &&
        Math.abs(this.v)<.08 && Math.abs(this.r)<.04 && Math.abs(cmd.steer)<.02;
      if (!this.handbrake && !this.clutch && (settled || sp < 1)) this.slideExit = 0;
    }
    const cornering = !(pulled || this.handbrake || brake || this.brake || reverse || u<0);
    const normal = cornering ? clamp(1-this.slideExit/.4,0,1) : 0;
    // Lower steering lock at speed. More lock is available for catching a slide.
    const lock = (.48/(1+.0055*sp*sp)+.028)*(cmd.lock||1);
    const beta = Math.atan2(this.v,Math.max(5,u));
    const opposite = cmd.steer*beta < 0;
    const requested = -cmd.steer*(lock+(opposite ? .075:0)*clamp(Math.abs(beta)/.14,0,1));
    // Limiting excess lock avoids pushing the front tyres past peak grip.
    // Allow full travel at parking speeds, with extra room for countersteer.
    const turnLimit = Math.min(.79, .135 + 57/(sp*sp+53));
    const target = clamp(requested*(1.30+.30*clamp(1-sp/10,0,1)), -turnLimit, turnLimit);
    const want = sharp ? -input*turnLimit : normal ? requested+(target-requested)*normal : requested;
    const rate=3.2*(sharp ? Math.max(3,cmd.response||1) : cmd.response||1)*dt;
    this.steer += clamp(clamp(want,-.6-.19*normal,.6+.19*normal)-this.steer,-rate,rate);
    this.gas += clamp(gas - this.gas, -6 * dt, 4 * dt); this.brake += clamp(brake - this.brake, -9 * dt, 8 * dt);

    this.off = Math.abs(L.lat) > TR.HALF + 1.1;
    let mu = (this.off ? .85 : 1.62) + (this.off ? 0 : sp * .0022); mu *= grip;
    const pull = pulled ? 1 : this.handbrake;
    this.clutch = Math.max(pull,this.clutch-dt*(sp<1 ? 10 : 3.8));
    const lateral = clamp(Math.abs(this.ay)/(mu*G),0,1);
    const engine = (1-this.clutch)*Math.sqrt(Math.max(.04+(.066+.09*clamp((27-sp)/5,0,1))*normal,1-lateral*lateral));
    // Normal loads from longitudinal weight transfer (0.46 m centre of mass).
    const front = clamp((LB-.46*this.ax/G)/WB,.24,.80);
    const frontLimit = mu*M*G*front, rearLimit = mu*M*G*(1-front);
    // Brake force opposes motion. Modulate front pressure in the drift
    // window, then use both axles at 90% of the available grip.
    const frontUse = this.handbrake*(.9-.80*drift);
    const rearUse = this.handbrake*(.9-.05*drift);
    let ax = -Math.sign(u)*(frontLimit*frontUse + rearLimit*rearUse)/M;
    if (!pulled) {
      if (reverse) ax -= u > -7 ? 5*(1-pull) : 0;
      else {
        ax += engine*(1-this.brake)*(cmd.power||1)*this.gas * Math.min(11.5, 560000 / M / Math.max(sp, 8)) * (this.off ? .55 : 1);
        ax -= this.brake * 10.5 * grip * (this.off ? .6 : 1) * clamp(u / 1.5, -1, 1);
        if (this.gas < .05 && !cmd.brake) ax -= (1-pull)* clamp(u / 3, -1, 1) * 1.4;
      }
    }
    ax -= Math.sign(u) * (.00052 * u * u + .12 * Math.min(1, sp)) + (this.off && sp > 12 ? Math.sign(u) * (sp - 12) * .16 : 0);
    ax -= G * TR.slopeAt(L.s) * Math.cos(he) * (sp > .5 || this.gas > .05 ? 1 : 0);
    // Each axle shares its friction budget between braking and cornering.
    // Retain the normal driving model once brake pressure is gone.
    const load = clamp((Math.abs(beta)-.06)/.11,0,1);
    const recovery = load*load*(3-2*load);
    const frontDrive = clamp(this.brake*6.8*M/frontLimit,0,.96);
    const rearDrive = clamp(Math.abs(ax+this.brake*6.8)*M/rearLimit,0,.98);
    // More lateral grip on pavement for normal turns. Taper at high
    // speed, and keep the original off-road and longitudinal forces.
    const turn = this.off ? 0 : normal*(1-.71*clamp((sp-33)/29,0,1));
    const cornerGrip = 1+.47*turn;
    const frontGrip = cornerGrip*frontLimit*Math.sqrt(1-(pulled ? frontUse : frontDrive)**2);
    const rearGrip = (cornerGrip+.12*turn)*rearLimit*(pulled ? Math.sqrt(1-rearUse**2) :
      (1.09+recovery*.14)*Math.sqrt(1-.48*rearDrive**2));
    let frontY=0,rearY=0;
    if (sharp) {
      // Grip-limited arcade turn. Increase curvature as speed falls,
      // but fade yaw to zero at rest. Do not follow the road heading.
      const traction = (this.off ? .72 : 1)*grip;
      const entry = this.entrySpeed;
      const lockRate = 1.24+.34*clamp((19-entry)/6,0,1)+.22*clamp((entry-24)/5,0,1);
      const rateLimit = Math.min(lockRate, 40/Math.max(1,u), u/3.6)*traction;
      const yawTarget = -input*rateLimit*(1-.38*clamp((this.turnTime-.16)/.30,0,1));
      const priorV = this.v;
      this.r += (yawTarget-this.r)*(1-Math.exp(-28*dt));
      // Keep just a small drift angle. Heading and velocity turn together.
      const slipTarget = input*.031*drift*clamp(this.turnTime/.16,0,1);
      this.v += (u*Math.tan(slipTarget)-this.v)*(1-Math.exp(-24*dt));
      this.ay = (this.v-priorV)/dt + this.r*u;
      this.rearSlip = Math.abs(Math.atan2(this.v-LB*this.r,Math.max(5,u)));
      this.slip = clamp((this.rearSlip-.07)*8,0,1);
      ax -= 1.75*drift*Math.abs(input);
    } else if (u > 5) {
      // Match the parking-speed model at 5 m/s, then transition
      // continuously to tyre forces as forward speed builds.
      const blend = clamp((12-u)/7,0,1);
      const low = turn*blend*blend*(3-2*blend);
      const v0 = this.v, r0 = this.r;
      const af = Math.atan2(this.v + LA * this.r, u) - this.steer, ar = Math.atan2(this.v - LB * this.r, u);
      const frontForce = -frontGrip*tyre(af);
      const Ff = frontForce*Math.cos(this.steer), Fr = -rearGrip*tyre(ar);
      frontY=Ff;rearY=Fr;
      // Steering rotates the tyre force, so scrubbing speed in a turn costs momentum.
      ax -= (1-low)*frontForce*Math.sin(this.steer)/M;
      this.ay = (Ff + Fr) / M;
      this.v += (this.ay - this.r * u) * dt;
      this.r += ((LA * Ff - LB * Fr) / IZ - this.r*((2.9+.06*sp)*(1-.28*turn)+recovery*9.5+pull*(1-drift)*7)) * dt;
      if (low > 0) {
        const f = Math.exp(-10*dt);
        this.r += low*(r0*f + u*Math.tan(this.steer)/WB*(1-f) - this.r);
        this.v += low*(v0*f-this.v);
        this.ay *= 1-low;
      }
      this.rearSlip = Math.abs(ar)*(1-low);

      this.slip = (1-low)*clamp((Math.max(Math.abs(af), Math.abs(ar)) - .1) * 7, 0, 1);
    } else {
      const f = Math.exp(-10 * dt); this.v *= f; this.r = this.r * f + u * Math.tan(this.steer) / WB * (1 - f); this.ay = 0; this.slip = this.rearSlip = 0;
    }
    // Settle quickly on release. Cancel residual yaw when the driver
    // lets the steering return to centre, including midway through a pull.
    if (!sharp && this.turnRelease>0) {
      const release = this.turnRelease/.20;
      this.v *= Math.exp(-18*release*dt);
      if (Math.abs(input)<.01) {
        this.r *= Math.exp(-28*release*dt);
        this.steer *= Math.exp(-34*release*dt);
      }
    }
    // Wheel speed follows the amount of braking slip.
    const rearLock = this.handbrake*(.16+.84*drift);
    this.wheelSpin = (1-rearLock)*(1+.36*engine*this.gas*clamp(this.rearSlip*4,0,1));
    const scrub = clamp((this.rearSlip-(sharp ? .061 : .075))*8.5,0,1)*clamp((u-6)/10,0,1);
    const heat = this.off ? 0 : scrub*(.58+.28*this.gas+.14*rearLock);
    this.smoke += (heat-this.smoke)*(1-Math.exp(-12*dt));
    this.u += (ax + this.r * this.v) * dt; this.ax += (ax - this.ax) * Math.min(1, dt * 8);
    // Arcade handbrake. A speed envelope limits travel without snapping
    // the car to a heading. Apply the same scale to both velocity axes.
    // A short drift keeps more momentum, a sustained pull stops by 1.80 s.
    if (pulled) {
      const t = clamp(this.brakeTime/STOP_SECONDS,0,1);
      const fraction = this.slidePull ? .23*t+.77*t**6 : t;
      const cap = this.entrySpeed*(1-fraction);
      const current = Math.hypot(this.u,this.v);
      if (current > cap) {
        const scale = cap/current;
        this.u *= scale; this.v *= scale;
      }
    }
    if (this.handbrake > 0 && (sp<.001 || u*this.u<=0 || (pulled && this.brakeTime>=STOP_SECONDS-1e-9))) {
      this.u = this.v = this.r = this.ax = this.ay = 0;
    } else if (!pulled && !reverse && this.gas < .05 && Math.abs(this.u) < .15) this.u = 0;

    this.slide=drift;
    this.drifting=sharp && drift>.05 && this.rearSlip>.055 && this.hit<.05;
    this.front.use=Math.hypot(pulled?frontUse:frontDrive,frontY/(cornerGrip*frontLimit));
    this.rear.use=Math.hypot(pulled?rearUse:Math.sqrt(.48)*rearDrive,
      rearY/((cornerGrip+.12*turn)*rearLimit*(pulled?1:1.09+recovery*.14)));
    this.frontRotation+=u*dt/VCFG.wheelRadius;
    this.rearRotation+=u*this.wheelSpin*dt/VCFG.wheelRadius;
    this.integrate(dt,L);
  }
  step(dt,c){
    // Keep normal driving, direction changes and collisions on the current model.
    if(c.handbrake || (c.brake>0 && this.u>0 && !c.reverse) ||
      (!c.reverse && this.u>=0 && (this.slideExit>0 || this.turnRelease>0 ||
       this.brakeTime>0 || this.handbrake>0 || this.clutch>0))){
      this.brakeStep(dt,c);
      return;
    }
    this.slideExit=this.turnRelease=this.turnTime=this.slide=this.brakeTime=0;
    const P=VCFG,L=this.loc,u=this.u,v=this.v,r=this.r,sp=Math.abs(u);
    const speed=Math.hypot(u,v),beta=Math.atan2(v,Math.max(sp,1));
    const dir=clamp(c.steer||0,-1,1);
    const reverse=c.reverse;
    const opposing=(reverse&&u>0)||(c.gas>0&&u<0);
    const service=opposing||c.brake>0;
    this.handbrake=this.clutch=0;
    this.brake=(!service&&(reverse||c.gas>0)&&sp<.5)?0:follow(this.brake,service?(opposing?1:c.brake):0,P.brakeRate,dt);
    const pedal=service?0:reverse?1:c.gas||0;
    this.gas=follow(this.gas,pedal,pedal>this.gas?P.throttleRise:P.throttleFall,dt);
    this.off=Math.abs(L.lat)>TR.HALF+1.1;
    const mu=(TR.map.grip||1)*(c.grip||1)*(this.off?P.shoulder:1);
    const radius=clamp(+c.radius||P.radius,P.minRadius,P.maxRadius);
    const full=Math.atan(WB/radius);
    const envelope=Math.atan(WB*P.turnAccel*mu/Math.max(1,sp*sp))+P.steerReserve*(1-.42*blend(sp,32,80));
    const catchSlide=dir*beta<0?Math.min(.28,Math.abs(beta)):0;
    const limit=Math.min(full,envelope+catchSlide);
    const gain=steeringProfile(c.level).gain;
    const rate=limit*gain/(dir?P.steerTime:P.centreTime);
    this.steer=follow(this.steer,-dir*limit,rate*(dir*this.steer>0?1.65:1),dt);
    const delta=this.steer,co=Math.cos(delta),si=Math.sin(delta);
    // As speed falls the non-slipping rear axle tends to R = WB/tan(delta).
    const dynamic=blend(u,P.lowSpeed,P.dynamicSpeed);
    const af=Math.atan2(v+LA*r,Math.max(1,sp))-delta;
    const ar=Math.atan2(v-LB*r,Math.max(1,sp));
    const rearLoad=clamp((LA+P.cgHeight*this.ax/G)/WB,.25,.76);
    const nf=M*G*(1-rearLoad),nr=M*G*rearLoad;
    const slope=TR.slopeAt(L.s)*Math.cos(this.yaw-TR.yawAt(L.s));
    const grade=sp>.15?G*slope:0;
    const resistance=Math.sign(u)*(drag(sp)+(this.off?.16*Math.max(0,sp-12):0))+grade;
    // Retain launch torque in tight bends, reserve grip for lateral loads at speed.
    const floor=P.lowTurnThrottle+(P.highTurnThrottle-P.lowTurnThrottle)*blend(sp,P.powerFadeStart,P.powerFadeEnd);
    const throttle=service?0:this.gas*(1-this.brake)*Math.sqrt(Math.max(floor**2,1-(this.ay/(G*mu*P.lateral))**2));
    const drive=(reverse||u<0)?-P.reverseForce:driveForce(sp)*(this.off?.55:1);
    const maxSpeed=(reverse||u<0)?P.reverseSpeed:P.topSpeed;
    // A soft governor removes excess thrust over the last 1 m/s.
    const governor=blend(speed,maxSpeed-1,maxSpeed);
    const thrust=throttle*drive*(1-governor)+governor*M*(throttle*resistance-Math.sign(u)*Math.max(0,speed-maxSpeed)*4);
    const coast=!service&&!pedal?P.coast*clamp(u/3,-1,1):0;
    const fx=(thrust-M*coast-Math.sign(u)*P.brakeForce*this.brake*mu);
    axle(this.front,fx*(1-rearLoad),nf,mu,af,false,0);
    axle(this.rear,fx*rearLoad,nr,mu,ar,true,0);
    const fyF=this.front.y*co+this.front.x*si;
    const fyR=this.rear.y;
    const ax=(this.front.x*co-this.front.y*si+this.rear.x)/M-resistance;
    const lateral=(fyF+fyR)/M;
    // Dissipative yaw torque increases as rear slip builds. It cannot add
    // angular energy, command a heading or steer toward the track.
    const damping=P.yawDamping+blend(Math.abs(beta),.04,.16)*(P.slipDamping+sp*P.speedDamping)+(this.brake+this.handbrake)*P.brakeYawDamping;
    const torque=LA*fyF-LB*fyR-IZ*damping*r;
    const yawRate=r+torque/IZ*dt;
    // Rotate the velocity vector into the new body frame. This preserves
    // kinetic energy exactly in the absence of forces.
    const da=yawRate*dt,du=u+ax*dt,dv=v+lateral*dt;
    const longitudinal=du*Math.cos(da)+dv*Math.sin(da);
    const sideways=dv*Math.cos(da)-du*Math.sin(da);
    const curvature=Math.tan(delta)/WB;
    const rolling=(this.front.x+this.rear.x)/M-resistance;
    // Reverse stays on the signed low-speed branch throughout its 7 m/s range.
    const parkU=(Math.sign(u)*speed+rolling*dt)/Math.hypot(1,LB*curvature);
    const parkR=parkU*curvature;
    const weight=dynamic===0?0:Math.pow(dynamic,dt*18);
    this.u=parkU+(longitudinal-parkU)*weight;
    this.r=parkR+(yawRate-parkR)*weight;
    this.v=parkR*LB+(sideways-parkR*LB)*weight;
    const lat=parkU*parkR+(lateral-parkU*parkR)*weight;
    this.ay+=(lat-this.ay)*(1-Math.exp(-dt*18));
    this.ax+=(rolling+(ax-rolling)*dynamic-this.ax)*(1-Math.exp(-dt*10));
    if((!pedal&&u*this.u<=0)||
        (!pedal&&Math.abs(this.u)<.035&&Math.abs(this.v)<.04)){
      this.u=this.v=this.r=0;
    }
    this.rearSlip=Math.abs(ar)*dynamic;
    this.slip=clamp((Math.max(Math.abs(af),Math.abs(ar))-.09)*6,0,1)*dynamic;
    this.drifting=this.rearSlip>.102&&Math.abs(beta)>.054&&u>6&&this.hit<.05;
    const heat=this.off?0:clamp((this.rearSlip-.098)*9,0,1)*blend(u,6,13);
    this.smoke+=(heat-this.smoke)*(1-Math.exp(-dt*13));
    this.wheelSpin=1+this.rear.slip;
    this.frontRotation+=(u*co+(v+LA*r)*si)*(1+this.front.slip)*dt/P.wheelRadius;
    this.rearRotation+=u*this.wheelSpin*dt/P.wheelRadius;
    this.integrate(dt,L);
  }
  integrate(dt,L){
    this.wallAge=Math.min(1,this.wallAge+dt);
    this.yaw+=this.r*dt;
    const sn=Math.sin(this.yaw),cs=Math.cos(this.yaw);
    this.x+=(sn*this.u+cs*this.v)*dt;this.z+=(cs*this.u-sn*this.v)*dt;
    this.loc=TR.locate(this.x,this.z,L.i);this.walls();
    this.y=TR.heightAt(this.loc.s);
    this.hit*=Math.exp(-5*dt);
  }
  setWorldVel(vx, vz) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.u = vx * sn + vz * cs; this.v = vx * cs - vz * sn; }
  worldVel() { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); return [sn * this.u + cs * this.v, cs * this.u - sn * this.v]; }
  walls() {
    const lim = TR.WALL - 1.35, L = this.loc; if (Math.abs(L.lat) <= lim) return;
    const side = Math.sign(L.lat), over = Math.abs(L.lat) - lim, i = L.i, nx = -TR.TZ[i] * side, nz = TR.TX[i] * side;
    this.x -= nx * over; this.z -= nz * over; L.lat = lim * side;
    let [vx, vz] = this.worldVel(); const vn = vx * nx + vz * nz;
    if (vn > 0) {
      // Preserve tangential scrub. Return a small fraction of closing speed
      // into the track, capped so a hard hit cannot fling the car across it.
      const f = 1 - Math.min(.35, vn * .025);
      const rebound = Math.min(2.4, vn*(.08+.16*blend(vn,.25,2.5)));
      vx=(vx-nx*vn)*f-nx*rebound;
      vz=(vz-nz*vn)*f-nz*rebound;
      // Avoid repeated suspension kicks when sliding against one wall.
      if(vn>.35 && (this.wallAge>.32 || side!==this.wallSide || vn>this.wallPulse*11+1)){
        this.wallPulse=Math.min(1,vn/7);
        this.wallSide=side;
        this.wallAge=0;
      }
      this.hit = Math.max(this.hit, Math.min(1, vn / 9)); this.hitSide = side;
      // Absorb normal velocity at the barrier without snapping yaw to the track.
      // An oblique strike at the leading corner also imparts angular impulse.
      const angle=TR.wrapA(this.yaw-TR.yawAt(L.s));
      const arm=clamp(Math.sin(angle)*Math.cos(angle)*3,-1,1);
      this.r=this.r*.4-arm*Math.min(1.25,vn*M*LA/IZ);
      this.setWorldVel(vx,vz);
    }
  }
}

export class Rival {
  constructor(n) { this.n = n; this.skill = [.955,.949,.943,.937,.931][n]; this.lane = [-2.6, 2.4, -1.2, 3, .4][n]; }
  reset(s, lat) { Object.assign(this, { s, lat, u: 0, lv: 0, brake: 0, ax: 0, prog: s, yaw: TR.yawAt(s) }); }
  step(dt, all, player, go) {
    // Follow the braking envelope and plan the lane before each apex.
    const lead = this.s + this.u*.16;
    let want = go ? Math.min(VCFG.topSpeed,TR.vmaxAt(lead))*this.skill : 0;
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
    const drive=this.skill*Math.max(0,driveForce(v)/M-drag(v));
    const a = clamp((want - this.u) * 2, -11, drive);
    this.u = Math.max(0, this.u + a * dt); this.ax += (a - this.ax) * dt * 6; this.brake = a < -2 ? 1 : 0;
    const lv = clamp((lane - this.lat) * 1.25, -4, 4) * Math.min(1, this.u / 12);
    this.lv += (lv - this.lv) * Math.min(1, dt * 4); this.lat = clamp(this.lat+this.lv*dt,-5.5,5.5);
    const k = TR.curvAt(this.s); const ds = this.u * dt / Math.max(.6, 1 + k * this.lat);
    this.s += ds; this.prog += ds; this.ay = k * this.u * this.u; this.steer = Math.atan(WB * k) - Math.atan2(this.lv, Math.max(this.u, 5)) * .5;
    this.yaw = TR.yawAt(this.s) - Math.atan2(this.lv, Math.max(this.u, 6));
  }
}
// Player against rivals, solved along the track's own axes.
export function collide(p, rivals) {
  for (const o of rivals) {
    const ds = (((p.prog - o.prog) % TR.LEN) + 1.5 * TR.LEN) % TR.LEN - TR.LEN / 2, dl = p.loc.lat - o.lat;
    const ps = 4.35 - Math.abs(ds), pl = 2.15 - Math.abs(dl); if (ps <= 0 || pl <= 0) continue;
    const i = p.loc.i, tx = TR.TX[i], tz = TR.TZ[i]; let [vx, vz] = p.worldVel();
    if (ps < pl) { const sg = Math.sign(ds) || 1; p.x += tx * sg * ps * .7; p.z += tz * sg * ps * .7; o.s -= sg * ps * .3; o.prog -= sg * ps * .3;
      const vt = vx * tx + vz * tz, rel = vt - o.u; if (rel * sg < 0) { vx -= tx * rel * .75; vz -= tz * rel * .75; o.u = Math.max(0, o.u + rel * .5); p.hit = Math.max(p.hit, Math.min(1, Math.abs(rel) / 12)); } }
    else { const sg = Math.sign(dl) || 1, nx = -tz * sg, nz = tx * sg; p.x += nx * pl * .6; p.z += nz * pl * .6; o.lat -= sg * pl * .4;
      const vn = vx * nx + vz * nz; if (vn < 0) { vx -= nx * vn * 1.2; vz -= nz * vn * 1.2; o.lv -= sg * 1.5; p.hit = Math.max(p.hit, Math.min(.8, -vn / 6)); } }
    p.setWorldVel(vx, vz);
    const oldS=p.loc.s;
    p.loc = TR.locate(p.x, p.z, p.loc.i);
    const correction=p.loc.s-oldS;
    p.prog+=correction-TR.LEN*Math.round(correction/TR.LEN);
    p.walls();p.y=TR.heightAt(p.loc.s);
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

// Paired rubber trails in road coordinates, shared by both renderers.
export class TireTrails {
  constructor(){
    this.vertices=new Float32Array(256*12*3);
    this.reset();
  }
  reset(){this.prev=null;this.head=this.count=0;this.dirty=true}
  step(p){
    if(!p.drifting||p.off||p.hit>.1){this.prev=null;return}
    const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
    const x=p.x-LB*sn,z=p.z-LB*cs;
    const dist=this.prev?Math.hypot(x-this.prev.x,z-this.prev.z):0;
    if(this.prev&&dist<.32)return;
    const loc=TR.locate(x,z,p.loc.i);
    const q={x,y:TR.heightAt(loc.s)+.024,z,sn,cs};
    if(this.prev&&dist<3){
      let i=this.head*36;
      for(const sign of [-1,1]){
        const w=sign*.982;
        for(const j of [0,1,2,2,1,3]){
          const a=j<2?this.prev:q,dx=w+(j%2?-.115:.115);
          this.vertices[i++]=a.x+a.cs*dx;
          this.vertices[i++]=a.y;
          this.vertices[i++]=a.z-a.sn*dx;
        }
      }
      this.count=Math.min(256,this.count+1);this.head=(this.head+1)%256;this.dirty=true;
    }
    this.prev=q;
  }
}
