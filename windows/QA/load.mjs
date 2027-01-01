import {registerHooks} from 'node:module'
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier==='three')return {shortCircuit:true,url:new URL('../resources/app/game/vendor/three/three.module.js',import.meta.url).href};
 return nextResolve(specifier,context)
}})
