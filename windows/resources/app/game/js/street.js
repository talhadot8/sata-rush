// Shared by the full renderer and the lightweight driving preview.
// Tileable material maps. Colour is sRGB, height and roughness are data.
import * as TR from './track.js';

function canvas2d(w,h=w){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d',{willReadFrequently:true});
}
function seeded(s){
  return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
}
export function streetMaterial(type,size=512){
  const g=canvas2d(size),r=canvas2d(size),b=canvas2d(size);
  const color=g.createImageData(size,size),rough=r.createImageData(size,size),height=b.createImageData(size,size);
  const rand=seeded(71931),table=Float32Array.from({length:65536},rand);
  const hash=(x,y)=>table[((y&255)<<8)|(x&255)];
  const brick=type==='brick',dust=type==='dirt';
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(x+y*size)*4,px=x*512/size,py=y*512/size;
    const grit=rand()-.5;
    const rock=hash(px>>2,py>>2);
    const mottled=Math.sin(px*.049087+Math.cos(py*.07363)*2)*Math.cos(py*.036816);
    let red,green,blue,h,q;
    if(brick){
      const course=Math.floor(py/32),u=px+(course%2)*64;
      const edge=Math.min(u%128,128-u%128,py%32,32-py%32)+grit*1.7;
      const clay=hash(Math.floor(u/128),course);
      const tone=clay*51+grit*31+rock*16+mottled*10;
      const joint=edge<1.65;
      red=joint?80+grit*18:102+tone;
      green=joint?70+grit*17:45+tone*.74;
      blue=joint?68+grit*14:34+tone*.65;
      h=joint?45:Math.min(172,edge*35)+grit*22+rock*20;
      q=joint?245:189+rock*35+grit*22;
    }else if(dust){
      const v=grit*46+rock*39+mottled*17+(rand()<.036?44:0);
      red=98+v;green=74+v*.82;blue=55+v*.67;
      h=93+v*1.4;q=220+grit*27+mottled*18;
    }else{
      const lane=Math.exp(-Math.pow((Math.abs(px-256)-112)/31,2));
      const grain=grit*43+rock*16+mottled*7+(rand()>.976?48:0);
      red=49+grain-lane*10;green=54+grain-lane*10;blue=66+grain-lane*9;
      h=110+grain*1.6;q=161+grit*60+rock*20-lane*48+mottled*56;
    }
    color.data[i]=red;color.data[i+1]=green;color.data[i+2]=blue;color.data[i+3]=255;
    rough.data[i]=rough.data[i+1]=rough.data[i+2]=q;rough.data[i+3]=255;
    height.data[i]=height.data[i+1]=height.data[i+2]=h;height.data[i+3]=255;
  }
  g.putImageData(color,0,0);r.putImageData(rough,0,0);b.putImageData(height,0,0);
  if(type==='asphalt'){
    for(const c of [g,r,b])c.scale(size/512,size/512);
    // Bitumen repairs, recessed cracks and smoother utility covers.
    for(let i=0;i<18;i++){
      const x=18+rand()*424,y=rand()*480;
      const crack=new Path2D();crack.moveTo(x,y);
      for(let j=1;j<17;j++)crack.lineTo(x+Math.sin(j*.5)*7+rand()*6,y+j*3.3);
      for(const [c,ink] of [[g,'#15171f'],[r,'#434343'],[b,'#303030']]){
        c.globalAlpha=.7;c.lineWidth=.6+(i%4)*.22;c.strokeStyle=ink;c.stroke(crack);
      }
    }
    for(const [c,ink] of [[g,'#191e26'],[r,'#777777'],[b,'#434343']]){
      c.lineWidth=1.4;c.strokeStyle=ink;c.strokeRect(331,133,58,94);
      c.beginPath();c.arc(85,374,12,0,Math.PI*2);c.stroke();
      c.lineWidth=.85;
      for(let k=-7;k<9;k+=3){c.beginPath();c.moveTo(77,374+k);c.lineTo(93,374+k);c.stroke()}
    }
  }
  return {color:g.canvas,rough:r.canvas,height:b.canvas};
}

const names=[
  ['ARCADE','ARCADE  99','#55e9ff'],['HOTEL','AURORA  HOTEL','#ff4883'],
  ['NOODLE','NOODLE  24','#ff9a38'],['LUX','LUX  CINEMA','#b38cff'],
  ['VINYL','RADIO  88','#36ffd5'],['CAFE','MIDNIGHT  CAFE','#ff6552'],
  ['MOTEL','ORBIT  MOTEL','#92baff'],['AUTO','VOLTAIC  AUTO','#ffd369']
];
export function shopAtlas(){
  const g=canvas2d(2048,1024);
  g.fillStyle='#070915';g.fillRect(0,0,2048,1024);
  g.textBaseline='middle';g.textAlign='center';
  names.forEach(([blade,name,hue],i)=>{
    g.save();g.translate(0,i*128);g.beginPath();g.rect(0,0,1024,128);g.clip();
    g.shadowColor=hue;g.shadowBlur=18;g.strokeStyle=hue;g.lineWidth=3;
    g.strokeRect(10,9,1004,110);
    g.font='italic 900 80px "Arial Black",sans-serif';g.fillStyle=hue;
    g.fillText(name,512,70,920);g.shadowBlur=5;g.fillText(name,512,70,920);
    g.restore();
    g.save();g.translate(1024+i*128,0);g.beginPath();g.rect(0,0,128,640);g.clip();
    g.fillStyle=hue;g.globalAlpha=.13;g.fillRect(0,0,128,640);g.globalAlpha=1;
    g.strokeStyle=hue;g.fillStyle=hue;g.lineWidth=4;g.shadowBlur=8;g.shadowColor=hue;
    g.strokeRect(8,9,112,622);g.font='900 92px sans-serif';
    for(let j=0;j<blade.length;j++){
      const y=320+(j-(blade.length-1)/2)*Math.min(103,540/blade.length);
      g.fillText(blade[j],64,y+5,91);g.fillText(blade[j],64,y+5,91);
    }
    for(const y of [32,608])g.fillRect(32,y,64,4);
    g.restore();
    // Interior LEDs, shaded reveals, display shelves and mullions.
    g.save();g.translate(1024+(i%4)*256,640+Math.floor(i/4)*192);
    const wash=g.createLinearGradient(0,0,0,192);
    wash.addColorStop(0,'#17152c');wash.addColorStop(.22,i%2?'#ffcd82':'#8cd7fb');
    wash.addColorStop(1,'#322538');g.fillStyle=wash;g.fillRect(0,0,256,192);
    g.fillStyle='#1a1b2c';g.fillRect(0,114,256,6);
    const rand=seeded(i*37+13);
    for(let j=0;j<25;j++){const h=4+rand()*25;g.fillRect(245*rand(),115-h,3+rand()*13,h)}
    g.fillRect(0,157,256,35);g.fillStyle='#080e1e';
    for(const x of [0,65,128,193,250])g.fillRect(x,0,6,192);
    g.fillRect(0,48,256,5);g.lineWidth=9;g.strokeStyle='#111527';g.strokeRect(0,0,256,192);
    g.restore();
  });
  return g.canvas;
}

// Coordinates are metres along the street, above the road and outward.
// Emit static quads grouped by material so each storefront costs no extra draw calls.
export function cityBlock(i,side,emit,preview=false){
  const step=TR.STEP,s=i*step;
  if(!preview&&side===(TR.map.flip?-1:1)&&(s<23||s>TR.LEN-98))return; // the grandstand
  const seed=Math.round(i/7)*13+(side>0?4:0);
  const rand=seeded(seed*361+124),id=seed%8;
  const yaw=TR.yawAt(s),o=TR.at(s,0),tx=Math.sin(yaw),tz=Math.cos(yaw);
  const width=Math.min(24,step*7*(1+side*TR.curvAt(s)*16))-.65;
  if(width<7)return;
  const w=width*.5,face=15.8+rand()*1.4,top=12+Math.floor(rand()*4)*3.4;
  const point=(u,h,r)=>[o.x+u*tx-side*r*tz,o.y+h,o.z+u*tz+side*r*tx];
  if(point(0,0,60)[2]>TR.map.sea)return; // the quay stays open to the water
  // Keep facades clear of the next leg of a hairpin.
  for(const a of [-w,0,w]){
    const [x,,z]=point(a,0,face);
    if(TR.locate(x,z).d<12.9)return;
  }
  const metal=0x344059,trim=0x637089,neon=parseInt(names[id][2].slice(1),16);
  const rect=(x,y,r,a,b,k,c,uv)=>emit(k,c,[point(x+side*a/2,y,r),point(x-side*a/2,y,r),
    point(x-side*a/2,y+b,r),point(x+side*a/2,y+b,r)],uv);
  const blade=(x,y,r,a,b,k,c,uv)=>emit(k,c,[point(x,y,r-side*a/2),point(x,y,r+side*a/2),
    point(x,y+b,r+side*a/2),point(x,y+b,r-side*a/2)],uv);
  const deck=(x,y,r,a,b,c)=>emit(11,c,[point(x-a/2,y,r),point(x+a/2,y,r),point(x+a/2,y,r+b),point(x-a/2,y,r+b)]);
  const tex=(x,y,a,b)=>[(x+2)/2048,1-(y+b-2)/1024,(x+a-2)/2048,1-(y+2)/1024];
  const glass=j=>tex(1024+(j%4)*256,640+Math.floor(j/4)*192,256,192);
  const wall=[0xe2d8cf,0xb9c0d1,0xffd1ad,0xa3b0ca][seed%4];
  rect(0,-1,face,width,top+1,7,wall,[0,0,width/4,(top+1)/4]);
  const depth=Math.max(.5,Math.min(8,TR.locate(o.x-side*tz*face,o.z+side*tx*face).d-11));
  for(const edge of [-w,w])blade(edge,-1,face+depth/2,depth,top+1,7,0xbcb3b6,[0,0,depth/4,(top+1)/4]);
  deck(0,top,face-.36,width+.55,depth+.36,metal);
  rect(0,top-.25,face-.36,width+.55,.43,11,trim);
  rect(0,top+.14,face-.37,width+.55,.055,10,neon);
  // Recessed glass, stone lintels and projecting balcony slabs.
  const bays=Math.max(2,Math.floor(width/4.6)),bw=(width-1.4)/bays;
  for(let row=0;row<Math.floor((top-5.2)/3.4);row++){
    const h=5.65+row*3.4;
    for(let j=0;j<bays;j++){
      const x=(j-(bays-1)/2)*bw;
      rect(x,h,face-.06,bw*.75,2.07,11,0x101625);
      rect(x,h+.12,face-.08,bw*.69,1.81,9,rand()>.52?0xc5ad97:0x374359,glass((j+row+id)%8));
      rect(x,h-.11,face-.23,bw*.83,.17,11,trim);
    }
    if((id+row)%3===0){
      deck(0,h-.21,face-.85,width-.9,.87,metal);
      rect(0,h-.27,face-.85,width-.9,.16,11,trim);
      rect(0,h+.53,face-.85,width-.9,.075,11,trim);
      for(let x=.65-w;x<w-.3;x+=1.3)rect(x,h-.18,face-.85,.045,.74,11,metal);
    }
  }
  for(const sign of [-1,1]){
    const x=sign*(w-.25);
    rect(x,0,face-.2,.29,top,11,metal);
    rect(x-.09,.1,face-.22,.035,top-.1,11,0x8794ad);
  }
  for(let j=0;j<bays;j++){
    const x=(j-(bays-1)/2)*bw;
    rect(x,.29,face-.1,bw-.14,3.25,9,0xffffff,glass(id));
    rect(x-bw*.5,.2,face-.22,.16,3.42,11,metal);
    if(j===id%bays){
      // Paired entrance doors, lintel, steel frames and pull handles.
      rect(x,2.86,face-.21,2.54,.16,11,metal);
      rect(x,.21,face-.22,2.54,.16,11,trim);
      for(const u of [-1.2,0,1.2])rect(x+u,.29,face-.23,.1,2.62,11,metal);
      for(const u of [-.23,.23])rect(x+u,1.18,face-.26,.05,.76,11,0xd5dde1);
    }else if((id+j)%6===1){
      rect(x,.21,face-.16,bw-.25,3,11,metal);
      for(let h=.28;h<3.18;h+=.23)rect(x,h,face-.19,bw-.25,.04,11,trim);
    }
  }
  // Fascia, sloped awning and downlights.
  rect(0,3.52,face-.18,width-.8,1.57,11,0x101223);
  rect(0,3.66,face-.21,Math.min(width-1.3,11.3),1.27,8,0xffffff,tex(0,id*128,1024,128));
  emit(11,metal,[point(-w,3.33,face-1.5),point(w,3.33,face-1.5),point(w,3.6,face),point(-w,3.6,face)]);
  rect(0,3.12,face-1.5,width,.23,11,0x141929);
  rect(0,3.25,face-1.52,width,.068,10,neon);
  for(let x=-w+.6;x<w;x+=3.2)blade(x,3.31,face-.78,1.44,.08,11,trim);
  // A projecting, bracket-mounted illuminated blade. Faces the driver.
  const sx=w*(i===7?.38:-.56),sy=3.65+rand()*1.35,sr=face-1.92,sw=1.87,sh=7.15;
  for(const h of [sy+.45,sy+sh-.45])blade(sx,h,face-1.07,2.15,.14,11,trim);
  blade(sx,sy-.12,sr,sw+.2,sh+.24,11,metal);
  blade(sx-.055,sy,sr,sw,sh,8,0xffffff,tex(1024+id*128,0,128,640));
  rect(sx,sy-.12,sr-sw/2-.10,.34,sh+.24,11,metal);
  rect(sx,sy+.12,sr-sw/2-.11,.072,sh-.24,10,neon);
  // Raised pavement and drainage grilles beyond the safety barrier.
  deck(0,.16,12,width,face-12,0x505260);
  rect(0,-.15,12,width,.31,11,trim);
  for(let x=-w+.6;x<w;x+=2.2)deck(x,.173,12,.033,face-12,0x202331);
  for(let x=-1;x<1;x+=.18)deck(x,.035,10.75,.11,.64,0x141622);
  if(seed%3!==1){
    rect(w*.5,top,face+1,3.6,1.29,11,metal);
    for(let q=0;q<5;q++)rect(w*.5,top+.08+q*.22,face+.97,3.29,.1,11,0x151e2f);
    rect(w*.5+1.32,top+1,face+1,.06,3.7,11,trim);
    rect(w*.5+1.32,top+4.67,face+.95,.13,.18,10,0xff4738);
  }
}
