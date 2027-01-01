// Where the chase camera looks and how far back it sits. No scene or track in here,
// so the view never turns because of the road ahead.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const wrap=a=>a-Math.PI*2*Math.round(a/(Math.PI*2));

// A value that trails a moving target. Exact for a target that moves evenly
// during the frame, so 30 and 144 frames a second give the same path.
class Trail {
  constructor(rate){this.rate=rate;this.reset(0)}
  reset(target){this.value=this.target=target}
  step(target,dt){
    const gap=(target-this.target)/(this.rate*dt);
    this.value=target-gap+(this.value-this.target+gap)*Math.exp(-this.rate*dt);
    this.target=target;
  }
}

export class ChaseView {
  constructor(){
    this.yaw=new Trail(6.5);
    this.pull=new Trail(3.2);
    this.look=new Trail(4);
    this.sway=new Trail(4.5);
    this.rough=new Trail(9);
  }
  // The direction of travel. Below 8 m/s it settles on the nose, in reverse too.
  travel(p){return p.yaw+Math.atan2(p.v,Math.max(p.u,8))}
  reset(p){
    this.yaw.reset(this.travel(p));
    this.pull.reset(0);
    this.look.reset(0);
    this.sway.reset(0);
    this.rough.reset(0);
  }
  step(dt,p){
    if(dt<=0)return;

    this.yaw.step(this.yaw.target+wrap(this.travel(p)-this.yaw.target),dt);
    // Metres: back under power, closer under braking.
    this.pull.step(clamp(p.ax*.095,-1.5,1.1),dt);
    // A glance into the corner, from the steering only.
    this.look.step(-p.wheel*.07,dt);
    // Lean with the body, a fraction of it: enough to feel the weight, not enough to tilt the world.
    this.sway.step(p.ay*.0016,dt);
    // 0 on smooth road, 1 on kerbs and the shoulder at speed.
    this.rough.step((p.off||p.kerb?1:0)*clamp(Math.abs(p.u)/35,0,1),dt);
  }
}
