// The cars of the game. A car drives on the shared values in setup.js, except for what its `drive` changes.
// drive uses the names of setup.js, for example: drive:{mass:1250,tyre:{rearGrip:1.8},engine:{limiter:9200}}
import { VEHICLE } from './setup.js';
export const DEFAULT_CAR='concept';
export const CARS={
  concept:{name:'Concept GT'},
  veloce:{name:'Bugatti-inspired V16',paint:0x222938}, // paint: the finish it gets with the default swatch
  formula:{name:'F2 single-seater',paint:0x8491a8},
  rally:{name:'Rally RS'}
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
