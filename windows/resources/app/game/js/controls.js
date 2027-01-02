// Physical keys are kept separate. Releasing W must not release a held Up arrow.
const bindings = {KeyA:'a',KeyD:'d',KeyW:'w',KeyS:'s',Space:' ',ArrowUp:'arrowup',
  ArrowDown:'arrowdown',ArrowLeft:'arrowleft',ArrowRight:'arrowright',
  KeyR:'r',KeyB:'b',KeyC:'c',KeyM:'m',KeyP:'p',Escape:'escape'};
export const keyName = e => bindings[e.code] || (/^space(bar)?$/i.test(e.key) ? ' ' : e.key.toLowerCase());

const STEER_KEYS=['a','d','arrowleft','arrowright'];

export class DriverInput {
  constructor(){
    this.held=new Set();
    this.taps=new Set();
    this.reset();
  }
  reset(){
    this.held.clear();
    this.taps.clear();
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
  // A key pressed and released between two samples still counts once.
  steering(dt){
    const active=k=>this.held.has(k)||this.taps.has(k);
    const left=active('a')||active('arrowleft'),right=active('d')||active('arrowright');
    if(left||right){
      this.tapDirection=+right-+left;
      this.tapTime=STEER_KEYS.some(k=>this.held.has(k))?0:1/30;
    }
    const steering=left||right||this.tapTime>1e-9;
    this.tapTime=Math.max(0,this.tapTime-dt);
    return steering?this.tapDirection:null;
  }
  sample(dt,p,level,radius,alt=null){
    const active=k=>this.held.has(k)||this.taps.has(k);
    const up=active('w')||active('arrowup'),down=active('s')||active('arrowdown');
    const handbrake=active(' ')||!!alt?.handbrake;
    const steer=this.steering(dt);
    this.taps.clear();

    const keyboard=up||down||steer!==null||!alt;
    const c=keyboard?{src:'keys',steer:steer??0,gas:+(up&&!down),brake:+down}:{...alt};
    c.level=keyboard?level:100;
    c.radius=radius;
    c.handbrake=handbrake;
    if(handbrake){
      c.reverse=false;
      this.reverseTime=0;
      return c;
    }
    if(!keyboard)return c;

    // Delay reverse engagement until the service brake has fully stopped the car.
    // Once engaged it stays until the key is up, even where a slope or a fence moves the car.
    const engaged=this.reverseTime>=p.setup.reverseDelay;
    const stopped=down&&!up&&(engaged||p.u<=0&&Math.abs(p.v)<.3);
    this.reverseTime=stopped?this.reverseTime+dt:0;
    c.reverse=down&&!up&&(p.u<-.01||this.reverseTime>=p.setup.reverseDelay);
    if(c.reverse)c.brake=0;
    return c;
  }
}
