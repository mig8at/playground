// LA CIUDAD GENERADA, EN DISCO (2026-12-07, Miguel: «hay cosas que se podrían validar demasiado más rápido, incluso utilizando varios
// núcleos»). Generar una ciudad tarda de 6,5 a 8 s y casi todas las pruebas generan las suyas desde cero: en una de 15 s, lo que valida son
// milisegundos. Este módulo es generateBlueprint con caché: la primera vez la genera y la guarda (v8.serialize: conserva Map, Set, los
// arreglos tipados y las referencias compartidas, como el navegador en IndexedDB —lib/mapasGuardados.js—); las demás la leen en una fracción
// de segundo. Cada lectura es una copia nueva: una prueba que la cambie no toca a otra.
//   · La clave: la huella de TODOS los archivos que blueprint.js importa (recorrido de sus import), más los argumentos. Si cambia cualquier
//     archivo del motor, cambia la huella y se genera de nuevo; las guardadas de otra huella se borran solas.
//   · Las pruebas no cambian: registrar-cache.mjs (un gancho de Node) hace que su import de src/engine/blueprint.js llegue acá. probar.mjs lo
//     pone solo; a mano: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/validar-x.mjs. PLANO_CACHE=0 lo apaga.
//   · Varios procesos a la vez (probar.mjs en paralelo): cada uno escribe en un archivo temporal y lo renombra —el renombre es atómico—.
import * as real from '../../src/engine/blueprint.js';
import {serialize,deserialize} from 'node:v8';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,mkdirSync,readdirSync,unlinkSync,existsSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export * from '../../src/engine/blueprint.js';

const AQUI=dirname(fileURLToPath(import.meta.url)),RAIZ=resolve(AQUI,'../..'),DIR=join(AQUI,'.planos'),ORIGEN=join(RAIZ,'src/engine/blueprint.js');
export const PLANO_CACHE={on:process.env.PLANO_CACHE!=='0',dir:DIR};

// La huella del motor: el contenido de blueprint.js y de todo lo que importa, recursivo (sólo rutas relativas: lo de node_modules no cambia).
function huellaMotor(){const h=createHash('sha1'),vistos=new Set(),cola=[ORIGEN];
 while(cola.length){const f=cola.pop();if(vistos.has(f)||!existsSync(f))continue;vistos.add(f);const src=readFileSync(f,'utf8');h.update(f.slice(RAIZ.length)+'\0'+src);
  for(const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)){const r=m[1]||m[2];cola.push(resolve(dirname(f),r.split('?')[0]));}}
 return {huella:h.digest('hex').slice(0,16),archivos:vistos.size};}
let motor=null;const huella=()=>motor||(motor=huellaMotor());

const ordenado=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,ordenado(o[k])])):o;
let limpio=false;
// (2026-12-07: también la base sola —generarBase, engine/blueprint.js: la ciudad sin sus capas—, con «base-» en el nombre del archivo)
export const generateBlueprint=(args={})=>cacheado('',real.generateBlueprint,args);
export const generarBase=(args={})=>cacheado('base-',real.generarBase,args);
function cacheado(tipo,generar,args){if(!PLANO_CACHE.on)return generar(args);
 let clave;try{clave=createHash('sha1').update(JSON.stringify(ordenado(args))).digest('hex').slice(0,16);}catch{return generar(args);}
 const H=huella().huella,f=join(DIR,H+'-'+tipo+clave+'.bin');
 if(existsSync(f)){try{return deserialize(readFileSync(f));}catch{/* (un archivo a medias o de otra versión de node: se genera de nuevo) */}}
 const bp=generar(args);
 try{mkdirSync(DIR,{recursive:true});const tmp=f+'.'+process.pid+'.tmp';writeFileSync(tmp,serialize(bp));renameSync(tmp,f);
  // (las de otra huella ya no sirven: se borran, una vez por proceso)
  if(!limpio){limpio=true;for(const n of readdirSync(DIR))if(!n.startsWith(H)&&!n.endsWith('.tmp'))try{unlinkSync(join(DIR,n));}catch{}}}
 catch{/* (algo que no se puede guardar —una función adentro—: sin caché, como antes) */}
 return bp;}
