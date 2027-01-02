// Solid bodies. A car is its outline seen from above, a fence is the steel rail as it is drawn. Where they meet,
// the car is moved out and gets an impulse at that spot: it stops going in, slides along, and turns as it would in real life.
import * as TR from './track.js';
const STEPS=6;       // rounds of solving for spots that touch at the same time
const SPACING=.6;    // m between two spots on the outline, so a bent rail cannot slip in between
const BEND=.1;       // m a straight piece of rail cuts a corner, at most
const HARD=1;        // m/s. Slower contacts do not bounce, so a car leaning on a rail lies still against it
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// outline: [metres ahead of the centre of gravity, half width] from nose to tail.
// corners go round the car, spots are the corners and points in between.
export class Hull {
  constructor(outline){
    this.corners=[...outline,...outline.map(([ahead,half])=>[ahead,-half]).reverse()];
    this.reach=Math.max(...this.corners.map(([ahead,left])=>Math.hypot(ahead,left)));
    this.spots=this.corners.flatMap(([ahead,left],i)=>{
      const [nextAhead,nextLeft]=this.corners[(i+1)%this.corners.length];
      const parts=Math.ceil(Math.hypot(nextAhead-ahead,nextLeft-left)/SPACING);
      return Array.from({length:parts},(_,k)=>[ahead+(nextAhead-ahead)*k/parts,left+(nextLeft-left)*k/parts]);
    });
  }
}
const placed=(points,x,z,yaw)=>{
  const sn=Math.sin(yaw),cs=Math.cos(yaw);
  return points.map(([ahead,left])=>[x+sn*ahead+cs*left,z+cs*ahead-sn*left]);
};

// How far a point is behind the rail on one side (1: right), and the distance along the track there.
// hint: a track sample close by. The result is one object, filled again by every call.
const found={depth:0,s:0};
const squared=(x,z,i)=>(TR.X[i]-x)**2+(TR.Z[i]-z)**2;
export function behindFence(x,z,side,hint){
  // 1. Walk to the closest sample.
  let i=hint,best=squared(x,z,i);
  for(const way of [1,-1])for(let n=TR.idx(i+way),d=squared(x,z,n);d<best;n=TR.idx(n+way),d=squared(x,z,n)){best=d;i=n}

  // 2. Measure from the straight piece of rail beside the point.
  const along=(x-TR.X[i])*TR.TX[i]+(z-TR.Z[i])*TR.TZ[i];
  const from=along<0?TR.idx(i-1):i,to=TR.idx(from+1),out=side*TR.FENCE;
  const fromX=TR.X[from]-TR.TZ[from]*out,fromZ=TR.Z[from]+TR.TX[from]*out;
  const railX=TR.X[to]-TR.TZ[to]*out-fromX,railZ=TR.Z[to]+TR.TX[to]*out-fromZ;
  found.depth=side*(railX*(z-fromZ)-railZ*(x-fromX))/Math.hypot(railX,railZ);
  found.s=i*TR.STEP+along;
  return found;
}

// One impulse per spot, several rounds. n points out of the car. other: {mass, vx, vz} when the thing it hits can move.
// Returns the hardest closing speed and where on the car it was.
function strike(p,spots,bounce,friction,other=null){
  const {mass,contact}=p.setup,inertia=p.setup.inertia*contact.inertia,give=other?1/other.mass:0;
  let [vx,vz]=p.worldVel(),closing=0,at=null;
  const speedAt=({ax,az})=>[vx+p.r*az-(other?.vx??0),vz-p.r*ax-(other?.vz??0)];
  const push=({ax,az},jx,jz)=>{
    vx+=jx/mass;vz+=jz/mass;
    p.r+=(jx*az-jz*ax)/inertia;
    if(other){other.vx-=jx*give;other.vz-=jz*give}
  };
  const answer=({ax,az},x,z)=>1/(1/mass+give+(x*az-z*ax)**2/inertia);

  for(const spot of spots){
    const [x,z]=speedAt(spot),into=x*spot.nx+z*spot.nz;
    spot.back=into>HARD?bounce*into:0;
    spot.pressed=spot.rubbed=0;
    if(into>closing){closing=into;at=spot}
  }
  if(!at)return {closing,at};

  for(let n=0;n<STEPS;n++)for(const spot of spots){
    const {nx,nz}=spot,tx=-nz,tz=nx;
    let [x,z]=speedAt(spot);
    const pressed=Math.max(0,spot.pressed+(x*nx+z*nz+spot.back)*answer(spot,nx,nz));
    push(spot,-(pressed-spot.pressed)*nx,-(pressed-spot.pressed)*nz);
    spot.pressed=pressed;

    [x,z]=speedAt(spot);
    const rubbed=clamp(spot.rubbed+(x*tx+z*tz)*answer(spot,tx,tz),-friction*pressed,friction*pressed);
    push(spot,-(rubbed-spot.rubbed)*tx,-(rubbed-spot.rubbed)*tz);
    spot.rubbed=rubbed;
  }
  p.setWorldVel(vx,vz);
  return {closing,at};
}

// The player's car against the rail. Returns null, or the closing speed, the side and the spot on the car.
export function hitFence(p){
  const {i,lat}=p.loc,{hull,setup:{contact}}=p;
  if(Math.abs(lat)+hull.reach+BEND<=TR.FENCE)return null;

  // 1. Which spots of the body are behind the rail?
  const side=Math.sign(lat),touching=[],sn=Math.sin(p.yaw),cs=Math.cos(p.yaw),clear=(TR.FENCE-BEND)**2;
  for(const spot of hull.spots){
    const ax=sn*spot[0]+cs*spot[1],az=cs*spot[0]-sn*spot[1],x=p.x+ax,z=p.z+az;
    if(squared(x,z,i)<clear)continue; // this close to the middle of the road it cannot touch

    const {depth,s}=behindFence(x,z,side,i);
    if(depth<=0)continue;

    const yaw=TR.yawAt(s);
    touching.push({ax,az,nx:-Math.cos(yaw)*side,nz:Math.sin(yaw)*side,depth,spot});
  }
  if(!touching.length)return null;

  // 2. Move the car out, the deepest spot first.
  for(let n=0;n<STEPS;n++){
    const deepest=touching.reduce((a,b)=>b.depth>a.depth?b:a),{depth,nx,nz}=deepest;
    if(depth<1e-6)break;

    p.x-=nx*depth;p.z-=nz*depth;
    for(const spot of touching)spot.depth-=depth*(nx*spot.nx+nz*spot.nz);
  }

  // 3. Stop the spots that still move into it.
  const {closing,at}=strike(p,touching,contact.fenceBounce,contact.fenceFriction);
  return {closing,side,spot:at?.spot};
}

// How far two outlines overlap in the direction that separates them soonest. n points from a to b. null: apart.
function overlap(a,b){
  let best=null;
  for(const [shape,rest,way] of [[a,b,1],[b,a,-1]])for(let i=0;i<shape.length;i++){
    const [x,z]=shape[i],[toX,toZ]=shape[(i+1)%shape.length],length=Math.hypot(toX-x,toZ-z);
    const nx=(z-toZ)/length,nz=(toX-x)/length;
    const depth=-Math.min(...rest.map(([px,pz])=>(px-x)*nx+(pz-z)*nz));
    if(depth<=0)return null;
    if(!best||depth<best.depth)best={depth,nx:nx*way,nz:nz*way};
  }
  return best;
}
const inside=(shape,[px,pz])=>shape.every(([x,z],i)=>{
  const [toX,toZ]=shape[(i+1)%shape.length];
  return (px-x)*(z-toZ)+(pz-z)*(toX-x)<=0;
});

// The player's car against another one at x, z, yaw, which moves at vx, vz and does not turn from it.
// Returns null, or the closing speed, the spot on the car and how far the two must move apart along n.
export function hitCar(p,{hull,...other}){
  const mine=placed(p.hull.corners,p.x,p.z,p.yaw),theirs=placed(hull.corners,other.x,other.z,other.yaw);
  const meet=overlap(mine,theirs);
  if(!meet)return null;

  // The middle of what overlaps is where they push each other.
  const shared=[...placed(p.hull.spots,p.x,p.z,p.yaw).filter(spot=>inside(theirs,spot)),...placed(hull.spots,other.x,other.z,other.yaw).filter(spot=>inside(mine,spot))];
  const middle=k=>shared.length?shared.reduce((sum,spot)=>sum+spot[k],0)/shared.length:(k?p.z+other.z:p.x+other.x)/2;
  const ax=middle(0)-p.x,az=middle(1)-p.z,{carBounce,carFriction}=p.setup.contact;
  const {closing}=strike(p,[{ax,az,nx:meet.nx,nz:meet.nz}],carBounce,carFriction,other);
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
  return {...meet,closing,vx:other.vx,vz:other.vz,spot:[ax*sn+az*cs,ax*cs-az*sn]};
}
