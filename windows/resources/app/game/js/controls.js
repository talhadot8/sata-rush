import { VEHICLE } from './physics.js';
// Physical keys are kept separate. Releasing W must not release a held Up arrow.
const bindings = {KeyA:'a',KeyD:'d',KeyW:'w',KeyS:'s',Space:' ',ArrowUp:'arrowup',
  ArrowDown:'arrowdown',ArrowLeft:'arrowleft',ArrowRight:'arrowright',
  KeyR:'r',KeyB:'b',KeyC:'c',KeyM:'m',KeyP:'p',Escape:'escape'};
export const keyName = e => bindings[e.code] || (/^space(bar)?$/i.test(e.key) ? ' ' : e.key.toLowerCase());

function brakeProfile(level) {
  const n = Math.min(100,Math.max(1,Math.round(+level||50)));
  const high = Math.max(0, (n-50)/50);
  return {
    gain: n <= 50 ? .25 + .75*(n-1)/49 : 1 + 3*high + 16*high**3,
    lock: 1 + .75*high
  };
}

// Keep a quick tap, even if the OS delivers down and up during one render.
// With no throttle a straight tap brakes to a stop. With a forward
// key held, braking lasts only until Space is released.
class SpaceBrake {
  reset() { this.stopping = this.tap = this.pedal = this.corner = false; this.pulse = 0; }
  constructor() { this.reset(); }
  apply(c, down, thumb, speed, dt) {
    const space = this.tap || down;
    const pedal = c.gas > .05 || c.brake > .05 || !!c.reverse;
    const turning = c.src === 'keys' ? !!c.turnKey : Math.abs(c.steer) > .12;
    if (space) {
      // Releasing the steering key just before Space should end the
      // drift cleanly, without turning it into a latched full stop.
      if (this.tap) this.corner = false;
      if (turning && speed >= 5) this.corner = true;
      this.stopping = !this.corner || speed < 5;
      if (this.tap && !this.stopping) this.pulse = .09;
    } else {
      this.corner = false;
      const forward = c.src === 'keys' && c.gas > .05 && !c.brake && !c.reverse;
      if (forward || (pedal && !this.pedal)) this.stopping = false;
      if (forward) this.pulse = 0;
    }
    if (!turning || this.stopping) this.pulse = 0;
    const sliding = (space || this.pulse > 0 || thumb) && turning && !this.stopping;
    c.slide = sliding;
    c.handbrake = space || this.stopping || thumb || sliding;
    if (c.handbrake) { c.reverse = false; c.gas = c.brake = 0; }
    this.pulse = Math.max(0, this.pulse - dt);
    this.pedal = pedal;
    this.tap = false;
    return c;
  }
}

export class DriverInput {
  constructor(){ this.held=new Set(); this.reset(); }
  reset(){
    this.held.clear();
    this.taps=new Set();
    this.spaceBrake=new SpaceBrake();
    this.brakeSteer=0;
    this.reverseTime=0;
    this.tapTime=0;this.tapDirection=0;
  }
  event(k,down){
    if(down){
      if(!this.held.has(k))this.taps.add(k);
      this.held.add(k);
    }else{
      this.held.delete(k);
    }
  }
  sample(dt,p,level,radius,alt=null){
    const active=k=>this.held.has(k)||this.taps.has(k);
    const left=active('a')||active('arrowleft'), right=active('d')||active('arrowright');
    const up=active('w')||active('arrowup'),down=active('s')||active('arrowdown');
    const space=active(' '),press=this.taps.has(' ');
    this.taps.clear();
    // A tap shorter than a simulation tick still has a perceptible response.
    // Live keys, including an opposite key, always supersede a pending tap.
    if(left||right){
      this.tapDirection=+right-+left;
      this.tapTime=(!this.held.has('a')&&!this.held.has('d')&&!this.held.has('arrowright')&&!this.held.has('arrowleft'))?1/30:0;
    }
    const steering=left||right||this.tapTime>1e-9;
    this.tapTime=Math.max(0,this.tapTime-dt);
    const keyboard=up||down||steering||!alt;
    const c=keyboard?{src:'keys',steer:steering?this.tapDirection:0,gas:+(up&&!down),brake:+down}: {...alt};
    c.level=keyboard?level:50;
    c.radius=radius;
    const profile=brakeProfile(c.level);
    if(!c.steer&&p.turnRelease>0)this.brakeSteer=0;
    const step=(c.steer?3.2:5)*profile.gain*dt;
    this.brakeSteer+=Math.min(step,Math.max(-step,c.steer-this.brakeSteer));
    if(keyboard)c.turnKey=c.steer;
    this.spaceBrake.tap=press;
    this.spaceBrake.apply(c,space,!!alt?.handbrake,Math.abs(p.u),dt);
    if(keyboard&&(c.handbrake || c.brake || p.brakeTime || p.slideExit || p.turnRelease)){
      c.steer=this.brakeSteer;
      c.response=Math.max(1,profile.gain);
      c.lock=profile.lock;
    }
    if(c.handbrake){
      c.gas=c.brake=0;c.reverse=false;
      this.reverseTime=0;
    }else if(keyboard){
      // Delay reverse engagement until the service brake has fully stopped the car.
      if(down&&!up&&p.u<=0 && Math.abs(p.v)<.3)this.reverseTime+=dt;
      else this.reverseTime=0;
      c.reverse=down&&!up&&(p.u<-.01||this.reverseTime>=VEHICLE.reverseDelay);
      if(c.reverse)c.brake=0;
    }
    return c;
  }
}
