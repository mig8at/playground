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
   queda como almacén de lo descargado: nunca sirve una versión que el servidor ya no tiene.) */
import FIRMA from 'virtual:firma-motor';

const DB='fuga-mapas',TIENDA='planos';
const deArgs=a=>`${a.seed}|${a.team}|${a.parks??''}`,clave=(a,v=FIRMA)=>`${v}|${deArgs(a)}`;
let abierta=null;
const abrir=()=>abierta||(abierta=new Promise((ok,mal)=>{if(typeof indexedDB==='undefined')return mal(new Error('sin IndexedDB'));const r=indexedDB.open(DB,1);
 r.onupgradeneeded=()=>r.result.createObjectStore(TIENDA);r.onsuccess=()=>ok(r.result);r.onerror=()=>mal(r.error);}).catch(e=>{abierta=null;throw e;}));
const tx=async(modo,fn)=>{const db=await abrir();return new Promise((ok,mal)=>{const t=db.transaction(TIENDA,modo),req=fn(t.objectStore(TIENDA));t.oncomplete=()=>ok(req?.result);t.onerror=()=>mal(t.error);});};

export async function leerPlano(a,v=FIRMA){try{return (await tx('readonly',s=>s.get(clave(a,v))))||null;}catch{return null;}}
// (la versión guardada de esa ciudad, sea cual sea: para preguntarle al servidor si sigue siendo la vigente)
async function versionGuardada(a){try{const ks=await tx('readonly',s=>s.getAllKeys());const fin='|'+deArgs(a),k=(ks||[]).map(String).find(k=>k.endsWith(fin));return k?k.slice(0,-fin.length):null;}catch{return null;}}
export async function guardarPlano(a,plano,v=FIRMA){try{await tx('readwrite',s=>s.put(plano,clave(a,v)));
 // (de paso, los de otra versión se borran: no sirven más)
 await tx('readwrite',s=>{const r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;if(!String(c.key).startsWith(v+'|'))c.delete();c.continue();};return null;});return true;}catch{return false;}}
// (al servidor: {version, igual: true} si la que tengo sigue vigente, {version, plano} si no, o null si no contesta)
export async function planoDelServidor(a,tengo=null){try{const q=new URLSearchParams({seed:a.seed,team:a.team,...(a.parks==null?{}:{parks:String(!!a.parks)}),...(tengo?{tengo}:{})});
 const r=await fetch('/api/plano?'+q);if(!r.ok&&r.status!==204)return null;const version=r.headers.get('X-Plano-Version');if(!version)return null;
 if(r.headers.get('X-Plano-Igual'))return {version,igual:true};const {desempacar}=await import('./empaque.js');return {version,plano:desempacar(await r.text())};}catch{return null;}}

// el plano en un worker (fuera del hilo principal)
export function planoEnWorker(a){return new Promise(res=>{let w;try{w=new Worker(new URL('../engine/plano.worker.js',import.meta.url),{type:'module'});}catch{return res(null);}
 const fin=v=>{w.terminate();res(v);};w.onmessage=e=>{if(e.data.error)console.warn('plano en worker:',e.data.error);fin(e.data.plan||null);};w.onerror=e=>{console.warn('plano en worker:',e.message);fin(null);};w.postMessage(a);});}

// el plano: el del servidor —el guardado, si sigue siendo su versión; si no, el que manda— o, sin servidor, el guardado con la firma del motor
// o armado en un worker. guardado: si vino de IndexedDB; origen: 'guardado' | 'servidor' | 'generado'; version: la del servidor, si contestó
export async function planoDe(a){const vg=await versionGuardada(a),S=await planoDelServidor(a,vg);
 if(S?.igual){const g=await leerPlano(a,S.version);if(g)return {plano:g,guardado:true,origen:'guardado',version:S.version};const R=await planoDelServidor(a);if(R?.plano){guardarPlano(a,R.plano,R.version);return {plano:R.plano,guardado:false,origen:'servidor',version:R.version};}}
 if(S?.plano){guardarPlano(a,S.plano,S.version);return {plano:S.plano,guardado:false,origen:'servidor',version:S.version};}
 const g=await leerPlano(a);if(g)return {plano:g,guardado:true,origen:'guardado'};const p=await planoEnWorker(a);if(p)guardarPlano(a,p);return {plano:p,guardado:false,origen:'generado'};}

// precargar en segundo plano, de a uno (cada(args, 'listo' | 'armando' | 'error'))
export async function precargar(lista,cada=()=>{}){for(const a of lista){cada(a,'armando');const r=await planoDe(a);cada(a,r.plano?'listo':'error');}}
