/* Los mapas guardados (2026-10-18, Miguel: «mapas precargados en IndexedDB para no tener que esperar a cargar todo»). El
   plano de una ciudad (generateBlueprint, ~2–9 s) se guarda en IndexedDB tal cual —structured clone: conserva los
   arreglos tipados y las referencias compartidas— con la firma del motor (virtual:firma-motor, vite.config.js): si el
   motor cambió, el guardado no se usa y se arma de nuevo.
   leerPlano(args) → plano | null · guardarPlano(args, plano) · planoDe(args) → plano (guardado o armado en un worker, y
   guardado) · precargar(lista de args, cada(args, estado)) en segundo plano. args: {seed, team, parks}.
   (2026-12-07, Miguel: «que el backend, cuando alguien se conecta, le envíe la última versión del mapa»: la ciudad la entrega el SERVIDOR
   —vite.config.js planoServidor, GET /api/plano— con su VERSIÓN. planoDe le pregunta siempre, con la versión que ya tiene guardada: si es la
   misma, usa la guardada; si no, la descarga —empacada, src/lib/empaque.js—, la guarda con esa versión en la clave y borra las otras. Sólo
   si el servidor no contesta la genera acá, como antes, con la firma del motor —hoy la versión del servidor es esa misma firma—. IndexedDB
   queda como almacén de lo descargado: nunca sirve una versión que el servidor ya no tiene.)
   (EN PIEZAS, el mismo día —«¿podemos hacer que la semilla sea sólo para las edificaciones, calles…?»—: la ciudad llega en piezas con su
   versión —la base, publicada o no, y cada capa: servidor/ciudades.mjs—. planoDe pide el ÍNDICE —qué piezas y qué versión de cada una— y baja
   sólo las que no tiene guardadas; un árbol nuevo baja la capa de naturaleza —y la de la calle, que la esquiva—, no la ciudad. Cada pieza se
   guarda con su versión en la clave —'<pieza>|<versión>|<semilla>|<jugadores>|<parques>'— y se borran sus otras versiones. Sin servidor, la
   ciudad entera armada acá, con la firma del motor —pieza 'entero'—.) */

import {colorearFachadas} from '../engine/color.js';
import FIRMA from 'virtual:firma-motor';

const DB='fuga-mapas',TIENDA='planos';
const deArgs=a=>`${a.seed}|${a.team}|${a.parks??''}`,clave=(pieza,v,a)=>`${pieza}|${v}|${deArgs(a)}`;
let abierta=null;
const abrir=()=>abierta||(abierta=new Promise((ok,mal)=>{if(typeof indexedDB==='undefined')return mal(new Error('sin IndexedDB'));const r=indexedDB.open(DB,1);
 r.onupgradeneeded=()=>r.result.createObjectStore(TIENDA);r.onsuccess=()=>ok(r.result);r.onerror=()=>mal(r.error);}).catch(e=>{abierta=null;throw e;}));
const tx=async(modo,fn)=>{const db=await abrir();return new Promise((ok,mal)=>{const t=db.transaction(TIENDA,modo),req=fn(t.objectStore(TIENDA));t.oncomplete=()=>ok(req?.result);t.onerror=()=>mal(t.error);});};

async function leer(pieza,v,a){try{return (await tx('readonly',s=>s.get(clave(pieza,v,a))))||null;}catch{return null;}}
async function guardar(pieza,v,a,valor){try{await tx('readwrite',s=>s.put(valor,clave(pieza,v,a)));
 // (de paso se borran las otras versiones de esa pieza de esa ciudad, y lo del formato de antes —'<firma>|<semilla>|…', la ciudad entera—)
 const ini=pieza+'|',fin='|'+deArgs(a),k0=clave(pieza,v,a);
 await tx('readwrite',s=>{const r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;const k=String(c.key);if((k.startsWith(ini)&&k.endsWith(fin)&&k!==k0)||/^[0-9a-f]{12}\|/.test(k))c.delete();c.continue();};return null;});return true;}catch{return false;}}
// (LOS PLANOS DE LAS CASAS —engine/vivienda.js planesRecordados—, con la firma del motor: si el motor cambió, no se usan)
export const leerPlanesCasas=a=>leer('casas',FIRMA,a);
export const guardarPlanesCasas=(a,lista)=>guardar('casas',FIRMA,a,lista);
// (la ciudad entera armada acá, sin servidor: con la firma del motor)
export const guardarPlano=(a,plano)=>guardar('entero',FIRMA,a,plano);
// (lo guardado de esa ciudad, sin preguntarle al servidor —el minimapa de las salas—: la base con sus capas, la versión que haya; si no, la entera)
export async function leerPlano(a){try{const fin='|'+deArgs(a),ks=(await tx('readonly',s=>s.getAllKeys())||[]).map(String).filter(k=>k.endsWith(fin));
 const kb=ks.find(k=>k.startsWith('base|'));if(kb){const plano=await tx('readonly',s=>s.get(kb));if(plano){for(const k of ks.filter(k=>k.startsWith('capa:')))Object.assign(plano,await tx('readonly',s=>s.get(k)));return plano;}}}catch{}
 return leer('entero',FIRMA,a);}

// (al servidor: el índice de la ciudad, o null si no contesta; una pieza: {version, valor}, o null)
const consulta=(a,extra={})=>new URLSearchParams({seed:a.seed,team:a.team,...(a.parks==null?{}:{parks:String(!!a.parks)}),...extra});
export async function indiceDelServidor(a){try{const r=await fetch('/api/plano/indice?'+consulta(a));return r.ok?await r.json():null;}catch{return null;}}
async function piezaDelServidor(ruta,a,extra){try{const r=await fetch(`/api/plano/${ruta}?`+consulta(a,extra));if(!r.ok)return null;const version=r.headers.get('X-Plano-Version');
 const {desempacar}=await import('./empaque.js');return {version,valor:desempacar(await r.text())};}catch{return null;}}

// el plano en un worker (fuera del hilo principal)
export function planoEnWorker(a){return new Promise(res=>{let w;try{w=new Worker(new URL('../engine/plano.worker.js',import.meta.url),{type:'module'});}catch{return res(null);}
 const fin=v=>{w.terminate();res(v);};w.onmessage=e=>{if(e.data.error)console.warn('plano en worker:',e.data.error);fin(e.data.plan||null);};w.onerror=e=>{console.warn('plano en worker:',e.message);fin(null);};w.postMessage(a);});}

// EL PLANO: la base y cada capa —de lo guardado si ya está esa versión; si no, del servidor— armadas en uno; sin servidor, la ciudad entera
// guardada con la firma del motor o armada en un worker. → {plano, guardado (todo de IndexedDB), origen: 'guardado'|'servidor'|'generado',
// bajadas (las piezas que bajó), version (la de la base), publicada, dejada (la versión publicada que el servidor no usa: el modo motor)}
// (LA CIUDAD A COLOR —2026-12-15—: lo de afuera se vuelve a colorear con la paleta de hoy —engine/color.js colorearFachadas—: la publicada
//  trae congelados los colores del día en que se publicó)
export async function planoDe(a){const r=await planoSinColor(a);if(r?.plano?.lots)colorearFachadas(r.plano);return r;}
async function planoSinColor(a){
 for(let intento=0;intento<2;intento++){const I=await indiceDelServidor(a);if(!I)break;
  try{const bajadas=[];
   const traer=async(pieza,ruta,v,extra={})=>{const g=await leer(pieza,v,a);if(g)return g;const x=await piezaDelServidor(ruta,a,extra);
    // (si la versión ya no es la del índice —el motor cambió entre los dos pedidos—, se empieza de nuevo)
    if(!x||x.version!==v)throw Error(`la pieza ${pieza} no llegó en la versión del índice`);guardar(pieza,v,a,x.valor);bajadas.push(pieza);return x.valor;};
   const plano=await traer('base','base',I.base.version);
   for(const C of I.capas)Object.assign(plano,await traer('capa:'+C.nombre,'capa',C.version,{nombre:C.nombre}));
   return {plano,guardado:!bajadas.length,origen:bajadas.length?'servidor':'guardado',bajadas,version:I.base.version,publicada:!!I.base.publicada,dejada:I.base.dejada||null};}
  catch(e){console.warn('el plano del servidor:',e.message);}}
 const g=await leerPlano(a);if(g)return {plano:g,guardado:true,origen:'guardado',bajadas:[]};const p=await planoEnWorker(a);if(p)guardarPlano(a,p);return {plano:p,guardado:false,origen:'generado',bajadas:[]};}

// precargar en segundo plano, de a uno (cada(args, 'listo' | 'armando' | 'error'))
export async function precargar(lista,cada=()=>{}){for(const a of lista){cada(a,'armando');const r=await planoDe(a);cada(a,r.plano?'listo':'error');}}
