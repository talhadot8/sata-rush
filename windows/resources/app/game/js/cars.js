// The cars of the game. model: its file in assets, and rivalModel a lighter one for cars that are not yours.
// paint: the finish it gets with the default swatch.
// outline: the car from above, see setup.js. It is what hits the fences and the other cars.
// A car drives on the shared values in setup.js, except for what its `drive` changes.
// drive uses the names of setup.js, for example: drive:{mass:1250,tyre:{rearGrip:1.8},engine:{limiter:9200}}
import { VEHICLE } from './setup.js';
export const DEFAULT_CAR='concept';
export const CARS={
  concept:{name:'Concept GT',model:'car-high',rivalModel:'car-low'},
  formula:{name:'F2 single-seater',paint:0x8491a8,outline:[[2.6,1.1],[1.8,1.17],[-1.75,1.2],[-2.16,.83]]}, // drawn by bodywork.js
  nocturne:{name:'Nocturne V12',model:'car-nocturne',outline:[[2.64,.75],[2.1,1.05],[-1.85,1.17],[-2.26,.65]]},
  gravelhound:{name:"Gravelhound '89",model:'car-gravelhound',outline:[[2.37,.85],[1.8,1.06],[-1.8,1],[-2.08,.89]]},
  ironside:{name:"Ironside '71",model:'car-ironside',outline:[[2.4,.86],[1.9,1.03],[-1.7,1.03],[-2.56,.8]]},
  speakeasy:{name:"Speakeasy '33",model:'car-speakeasy',outline:[[2.1,.83],[1.85,.93],[-1.9,.87],[-2.22,.74]]},
  stiletto:{name:'Stiletto LM',model:'car-stiletto',outline:[[2.87,.4],[2.1,1.11],[-1.8,1.04],[-2.31,.53]]}
};
// An old save or another player's game may name a car this one does not have.
export const knownCar=id=>Object.hasOwn(CARS,id)?id:DEFAULT_CAR;

const isGroup=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
// A copy of the shared values with a few of them changed.
export function tuned(changes,base=VEHICLE){
  const values={...base};
  for(const key in changes){
    if(!Object.hasOwn(base,key))throw new Error(`setup.js has no value called ${key}`);
    values[key]=isGroup(base[key])?tuned(changes[key],base[key]):changes[key];
  }

  return Object.freeze(values);
}
const setups=new Map();
// All the values one car drives with, the same object on every call.
export function carSetup(id){
  if(!setups.has(id)){
    const {outline=VEHICLE.outline,drive}=CARS[id];
    setups.set(id,tuned({outline,...drive}));
  }

  return setups.get(id);
}
