// What a wheel rolls over: smooth undulation, kerbs in the corners and the rough shoulder.
// The same place always has the same height, so every run and every machine agrees.
import * as TR from './track.js';
const TAU=Math.PI*2, KERB_IN=6.95, KERB_OUT=8.3, SHOULDER=TR.HALF+1.1;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mod=s=>((s%TR.LEN)+TR.LEN)%TR.LEN;

// Wave numbers that fit the lap, so nothing jumps at the start line.
let builtFor=null,kerbs,slow,medium,quick,ridge,rough,gravel;
function build(){
  const wave=length=>TAU*Math.round(TR.LEN/length)/TR.LEN;
  slow=wave(37);medium=wave(17);quick=wave(7.3);ridge=wave(1.1);rough=wave(3.1);gravel=wave(1.7);
  kerbs=new Uint8Array(TR.N);
  // world.js draws a kerb where more than 6 samples in a row bend this much.
  let start=-1;
  for(let i=0;i<=TR.N;i++){
    const bends=i<TR.N&&Math.abs(TR.K[i])>.005;
    if(bends&&start<0)start=i;
    if(bends||start<0)continue;

    if(i-start>6)kerbs.fill(1,start,i);
    start=-1;
  }
  builtFor=TR.K;
}
const kerbAt=s=>{
  if(builtFor!==TR.K)build();
  return kerbs[Math.floor(mod(s)/TR.STEP)%TR.N]===1;
};
function kerbHeight(out,s){
  if(out<KERB_IN||out>KERB_OUT)return 0;
  const face=.05*clamp((out-KERB_IN)/.3,0,1)+.02*clamp((out-7.25)/.95,0,1);
  const back=clamp((KERB_OUT-out)/.1,0,1);
  return (face+.007*Math.sin(ridge*s))*back;
}
export const onKerb=(s,lat)=>{
  const out=Math.abs(lat);
  return out>KERB_IN&&out<KERB_OUT&&kerbAt(s);
};
export const offRoad=(s,lat)=>Math.abs(lat)>(kerbAt(s)?SHOULDER:TR.HALF+.3);

// Metres above the plane of the road.
export function surfaceHeight(s,lat){
  const kerb=kerbAt(s),out=Math.abs(lat);
  let height=.004*Math.sin(slow*s+lat*.3)+.0022*Math.sin(medium*s-lat*.9)+.0011*Math.sin(quick*s+lat*1.7);
  if(kerb)height+=kerbHeight(out,s);
  if(out>SHOULDER){
    const depth=clamp(out-SHOULDER,0,1);
    height+=depth*(.013*Math.sin(rough*s+lat*2.1)+.008*Math.sin(gravel*s-lat*3.7)-.03);
  }
  return height;
}
// How much the slope changes per metre: crests lift the car, dips press it down.
export function verticalBend(s){
  const reach=12;
  return (TR.heightAt(s+reach)-2*TR.heightAt(s)+TR.heightAt(s-reach))/(reach*reach);
}
