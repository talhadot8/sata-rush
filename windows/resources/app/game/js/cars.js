// The cars of the game. model: its file in assets, and rivalModel a lighter one for cars that are not yours.
// paint: the finish it gets with the default swatch.
// A car drives on the shared values in setup.js, except for what its `drive` changes.
// drive uses the names of setup.js, for example: drive:{mass:1250,tyre:{rearGrip:1.8},engine:{limiter:9200}}
import { VEHICLE } from './setup.js';
export const DEFAULT_CAR='concept';
export const CARS={
  concept:{name:'Concept GT',model:'car-high',rivalModel:'car-low'},
  formula:{name:'F2 single-seater',paint:0x8491a8}, // drawn by bodywork.js
  nocturne:{name:'Nocturne V12',model:'car-nocturne'},
  gravelhound:{name:"Gravelhound '89",model:'car-gravelhound'},
  ironside:{name:"Ironside '71",model:'car-ironside'},
  speakeasy:{name:"Speakeasy '33",model:'car-speakeasy'},
  stiletto:{name:'Stiletto LM',model:'car-stiletto'}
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
  if(!setups.has(id))setups.set(id,CARS[id].drive?tuned(CARS[id].drive):VEHICLE);
  return setups.get(id);
}
