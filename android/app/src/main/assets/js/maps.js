// Every circuit: its shape, height, light, ground and what stands beside the road.
// line: control points of a flowing curve. poly: corners [x, z, radius] joined by true straights.
const wave = (b, ...w) => a => w.reduce((y, [amp, n, ph]) => y + amp * Math.sin(n * a + ph), b);
export const MAPS = [
  { id: 'sunset', rays: 0.13, name: 'Sunset Ring', note: 'Fast hills at dusk', start: 330,
    line: [[-420,300],[-150,322],[150,322],[430,290],[585,170],[565,20],[430,-60],[255,-25],[90,62],[-65,45],[-130,-70],[-40,-190],[140,-225],[265,-325],[185,-450],[-50,-475],[-260,-405],[-335,-240],[-325,-60],[-430,60],[-575,125],[-565,250]],
    height: wave(9, [5.5, 2, 1.2], [3.2, 5, .4], [1.1, 9, 0]),
    sky: { sun: [.86, .115, -.5], light: .24, cool: [.30, .215, .33], warm: [.92, .44, .21], midC: [.30, .20, .36], midW: [.62, .34, .30], zen: [.085, .085, .21], cloud: [.17, .12, .22], litC: [.72, .33, .34], litW: [1.9, .82, .34], glow: [1.5, .62, .2], disc: [26, 15, 7], cover: .47, stars: 0 },
    sun: [0xffa766, 5.2], hemi: [0x9a8fc4, 0x4a3c30, 1.25], fog: .001, expo: 1.05, ground: 'grass', hills: [46, -12, 330], trees: 'mixed', wood: .43, lamps: 1, tufts: 1, kerb: [[.8, .82, .86], [.02, .17, .6]], pit: true, turbines: [[820, -260], [930, -120], [980, 60], [1010, 230], [-820, -330], [-900, -120], [180, 720], [420, 760], [900, -420]] },
  { id: 'city', rays: 0, name: 'Neon City', note: 'Tight streets at night', start: 170,
    poly: [[-400,-210,42],[70,-210,42],[70,-70,34],[250,-70,34],[250,-270,40],[450,-270,46],[450,130,52],[250,130,36],[250,260,42],[-30,260,42],[-30,60,34],[-215,60,34],[-215,230,40],[-400,230,46]],
    height: wave(6, [1.6, 2, 0], [.8, 5, 1]),
    sky: { sun: [.4, .5, .6], light: .6, cool: [.030, .040, .085], warm: [.15, .075, .11], midC: [.018, .022, .055], midW: [.03, .026, .06], zen: [.004, .006, .018], cloud: [.02, .02, .035], litC: [.05, .045, .07], litW: [.08, .065, .08], glow: [.05, .07, .12], disc: [5, 5.6, 7], cover: .5, stars: 1 },
    sun: [0x93b4ff, 1.1], hemi: [0x6d83c4, 0x4b4058, 1.9], fog: .0013, expo: 1.35, ground: 'paving', hills: [6, 1, 30], trees: 'none', wood: 9, lamps: 3.2, wet: 1, tufts: 0, kerb: [[.8, .82, .86], [.62, .03, .05]], city: true, beam: 2.4, env: 2.6 },
  { id: 'desert', rays: 0.05, name: 'Red Canyon', note: 'Wide open desert speed', start: 240,
    poly: [[-560,270,110],[330,290,120],[600,110,90],[430,-130,85],[140,-40,85],[-50,-210,75],[190,-380,85],[-90,-540,95],[-430,-400,110],[-330,-110,80],[-600,10,85]],
    height: wave(10, [5, 2, .5], [2.6, 4, 2]),
    sky: { sun: [.55, .62, -.45], light: .62, cool: [.50, .55, .62], warm: [.86, .68, .50], midC: [.24, .40, .68], midW: [.36, .48, .66], zen: [.05, .15, .44], cloud: [.52, .52, .56], litC: [.95, .93, .9], litW: [1.3, 1.2, 1.1], glow: [.8, .6, .35], disc: [28, 25, 19], cover: .62, stars: 0 },
    sun: [0xffe2b8, 4.6], hemi: [0x9dbbe8, 0x8a5a38, 1.3], fog: .00055, expo: .8, ground: 'sand', hills: [60, -14, 260], mesa: true, trees: 'cactus', wood: 9, lamps: 0, tufts: .5, dry: true, wet: 0, kerb: [[.85, .84, .8], [.62, .06, .03]], pit: true, rocks: 260 },
  { id: 'alpine', rays: 0.07, name: 'Alpine Pass', note: 'Snow, climbs and slippery corners', start: 230, grip: .84, snow: 1,
    poly: [[-430,330,85],[190,345,85],[420,190,55],[170,90,48],[420,-60,55],[270,-280,75],[40,-160,55],[-60,-350,65],[-340,-310,85],[-170,-60,52],[-470,30,70]],
    height: wave(22, [13, 1, 2.4], [5, 3, .4], [1.8, 6, 1]),
    sky: { sun: [-.6, .3, -.55], light: .34, cool: [.52, .62, .78], warm: [.88, .80, .74], midC: [.28, .44, .72], midW: [.46, .56, .74], zen: [.07, .18, .46], cloud: [.50, .55, .64], litC: [.92, .95, 1], litW: [1.3, 1.2, 1.1], glow: [.7, .55, .4], disc: [26, 23, 19], cover: .52, stars: 0 },
    sun: [0xffe6cc, 3.3], hemi: [0xa9c4ef, 0x8fa0ba, 1.25], fog: .0009, expo: .78, ground: 'snow', hills: [80, -6, 620], trees: 'pine', wood: .38, lamps: 0, tufts: 0, kerb: [[.02, .17, .6], [.75, .05, .04]], rocks: 90 },
  { id: 'coast', rays: 0.06, name: 'Palm Coast', note: 'Sea air and long bends', start: 230,
    poly: [[-600,200,95],[380,215,100],[590,50,75],[470,-150,65],[260,-60,65],[60,-210,75],[-170,-80,70],[-380,-240,85],[-650,-60,95]],
    height: wave(7, [2.4, 2, 1.7], [1.2, 5, .4]),
    sky: { sun: [.45, .5, .62], light: .5, cool: [.46, .62, .74], warm: [.82, .80, .74], midC: [.17, .42, .76], midW: [.38, .56, .76], zen: [.035, .15, .50], cloud: [.55, .60, .66], litC: [.97, .97, .98], litW: [1.35, 1.3, 1.2], glow: [.7, .6, .45], disc: [28, 26, 21], cover: .58, stars: 0 },
    sun: [0xfff0d4, 4.4], hemi: [0xa4cdf2, 0x857a52, 1.35], fog: .0007, expo: .78, ground: 'grass', lush: true, hills: [40, 0, 170], sea: 246, trees: 'palm', wood: .5, lamps: 0, tufts: 1, kerb: [[.85, .86, .88], [.02, .36, .5]], flip: true, wet: 0, rocks: 60, turbines: [[-420, 720], [-150, 800], [130, 760], [420, 830], [700, 740]] },
];
export const mapById = id => MAPS.find(m => m.id === id) || MAPS[0];
MAPS.push(
 {...mapById('city'),id:'quay',name:'Midnight Quay',note:'Linked corners under city lights',start:260,grip:.94,
 poly:[[-570,-360,85],[470,-360,90],[470,-60,66],[150,-60,50],[150,135,56],[540,135,68],[540,375,88],[-140,375,74],[-140,80,48],[-370,80,48],[-370,260,55],[-570,260,68]],height:wave(5,[1,3,.8])},
 {...mapById('desert'),id:'dunes',name:'Dune Sprint',note:'A full-speed straight and sweeping desert bends',start:280,sky:mapById('sunset').sky,sun:[0xffb480,4],expo:1,
 poly:[[-725,325,146],[710,325,150],[710,-240,120],[320,-480,100],[-30,-75,112],[-375,-420,108],[-725,-240,102]],height:wave(12,[4,2,1],[2,3,0])},
 {...mapById('sunset'),id:'ridge',name:'Pine Ridge',note:'Climb through the pines into downhill hairpins',start:220,sky:mapById('alpine').sky,trees:'pine',sun:[0xffecc9,3.5],expo:.86,turbines:[],hills:[72,-10,420],
 line:[[-520,310],[-70,325],[380,310],[565,150],[380,35],[45,135],[-110,15],[60,-110],[470,-150],[540,-330],[210,-440],[-170,-350],[-470,-415],[-580,-215],[-320,0],[-560,115]],height:wave(24,[12,2,1],[5,4,.3])}
);
// Technical circuits. Each starts on a long, straight section for the six-wide grid.
MAPS.push(
 {...mapById('city'),id:'switch',art:'city',name:'Switchyard',note:'Hard · 24 turns · Offset chicanes and short braking zones',start:170,
 poly:[[-540,-400,55],[-60,-400,34],[-60,-285,27],[115,-285,32],[115,-415,35],[550,-415,62],[550,-110,36],[310,-110,28],[310,25,34],[550,25,38],[550,395,58],[225,395,38],[225,190,30],[70,190,28],[70,415,32],[-220,415,44],[-220,255,30],[-455,255,44],[-455,110,27],[-125,110,39],[-125,-75,28],[-365,-75,29],[-365,-185,27],[-540,-185,40]]},
 {...mapById('alpine'),id:'ice',art:'alpine',name:'Frostbite',note:'Expert · 21 turns · Four snowbound switchbacks',start:230,grip:.87,height:wave(26,[12,1,2.8],[7,3,.8],[2,6,0]),
 poly:[[-560,380,70],[460,380,51],[560,270,40],[450,155,38],[30,155,34],[30,38,40],[495,38,33],[495,-85,32],[-60,-85,39],[-60,-215,42],[540,-215,37],[540,-395,60],[-390,-395,54],[-560,-245,44],[-310,-135,35],[-310,12,38],[-555,12,38],[-555,136,32],[-350,136,30],[-350,255,34],[-560,255,37]]},
 {...mapById('desert'),id:'razor',art:'desert',name:'Razor Run',note:'Expert · Fast esses into a double hairpin',start:210,height:wave(14,[6,2,1.4],[4,5,0]),
 poly:[[-600,390,55],[5,390,53],[123,280,42],[230,390,35],[540,390,50],[610,195,48],[365,130,35],[530,-25,36],[320,-155,37],[530,-315,40],[390,-450,47],[105,-420,55],[105,42,38],[-28,42,40],[-28,-310,42],[-175,-310,43],[-175,175,42],[-335,175,48],[-335,-385,52],[-580,-385,52],[-475,-125,34],[-610,15,41],[-480,170,40]]}
);
