// Lo pintado, entre el navegador y la base (servidor/pintura.mjs, 2026-11-21). El plano y el paseo 3D leen y guardan por
// acá. La base manda; 'fuga.grafitis' del navegador queda como copia: es lo que se usa si el servidor no está (la versión
// compilada, sin /api) y lo que se sube la primera vez (lo pintado antes de que hubiera base).
import {conciliar,versionDeParedes,claveCiudad} from '../engine/grafiti.js';

const LOCAL='fuga.grafitis';
export const leerLocal=()=>{try{const o=JSON.parse(localStorage.getItem(LOCAL)||'{}');for(const k of Object.keys(o))for(const id of Object.keys(o[k]||{}))if(!o[k][id]?.t)delete o[k][id];return o;}catch{return {};}};
export const guardarLocal=o=>{try{localStorage.setItem(LOCAL,JSON.stringify(o));}catch{}};
const pedir=async(metodo,cuerpo,clave)=>{try{const r=await fetch('/api/pintura'+(metodo==='GET'?'?ciudad='+encodeURIComponent(clave):''),metodo==='GET'?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(cuerpo)});
  if(!/json/.test(r.headers.get('content-type')||''))return null;return await r.json();}catch{return null;}};

// Trae lo pintado de una ciudad y lo pone de acuerdo con sus paredes de HOY (engine/grafiti.js conciliar): lo vigente, lo
// que se mudó de número y lo que quedó huérfano; y deja la base igual. paredes: paredesDeLaCiudad(plano).
// Devuelve {vigentes, mudadas, huerfanas (cuántas, contando las ya apartadas), base (si contestó), version}.
export async function sincronizar(seed,team,paredes){const clave=claveCiudad(seed,team),todo=leerLocal(),local=todo[clave]||{},V=versionDeParedes(paredes),S=await pedir('GET',null,clave),hay=!!S&&!S.error;
 // (lo del navegador que la base no tiene: se sube; si están los dos, gana la base)
 // (2026-11-29, con varios jugadores: la copia del navegador sólo se sube si la base nunca tuvo esta ciudad —S.version nula: lo pintado antes
 // de que hubiera base—. Después manda la base sola: si no, una pared que otro borró o cambió volvía a subirse desde la copia vieja de cada navegador)
 const C=conciliar(paredes,hay?(S.version?S.paredes:{...local,...S.paredes}):local);
 if(hay){const cambios={};for(const [n,s] of Object.entries(C.vigentes)){const b=S.paredes[n];if(!b||b.h!==s.h||b.t!==s.t)cambios[n]=s;}
  const mudadas=C.mudadas.filter(m=>S.paredes[m.de]),huerfanas=Object.keys(C.huerfanas).filter(n=>S.paredes[n]);
  if(Object.keys(cambios).length||mudadas.length||huerfanas.length||S.version!==V.version)await pedir('POST',{ciudad:clave,version:V.version,total:V.paredes,cambios,mudadas,huerfanas});}
 // (las huérfanas no se pierden: la base aparta las suyas, y las que sólo estaban en este navegador quedan en
 // 'fuga.grafitis.huerfanas', por ciudad)
 if(Object.keys(C.huerfanas).length)try{const H=JSON.parse(localStorage.getItem(LOCAL+'.huerfanas')||'{}');H[clave]={...(H[clave]||{}),...C.huerfanas};localStorage.setItem(LOCAL+'.huerfanas',JSON.stringify(H));}catch{}
 todo[clave]=C.vigentes;guardarLocal(todo);
 return {vigentes:C.vigentes,mudadas:C.mudadas,huerfanas:Object.keys(C.huerfanas).length+(hay?S.huerfanas:0),base:hay,version:V.version};}

// Guarda (o borra, con null) paredes recién pintadas. cambios: {numero: {h, cols, rows, t} | null}.
export async function guardarPintura(seed,team,cambios){if(!Object.keys(cambios).length)return {ok:true};const r=await pedir('POST',{ciudad:claveCiudad(seed,team),cambios});return r||{ok:false,razon:'La base no contestó: quedó sólo en este navegador.'};}

// LOS MURALES (2026-11-24, engine/murales.js): quién soy —por ahora un nombre: ?usuario= o 'fuga.usuario'; todavía no hay cuentas—,
// los diseños publicados con sus votos y su protección, las reservas, y votar.
export function usuarioActual(){try{const q=new URLSearchParams(location.search).get('usuario');if(q){localStorage.setItem('fuga.usuario',q);return q;}return localStorage.getItem('fuga.usuario')||'miguel';}catch{return 'miguel';}}
export async function leerMurales(seed,team,usuario){try{const r=await fetch('/api/pintura?ciudad='+encodeURIComponent(claveCiudad(seed,team))+'&usuario='+encodeURIComponent(usuario));const o=await r.json();return o.murales||{disenos:[],reservas:{},mios:[]};}catch{return {disenos:[],reservas:{},mios:[]};}}
export async function accionMural(seed,team,usuario,o){try{const r=await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:claveCiudad(seed,team),usuario,...o})});return await r.json();}catch{return {ok:false,razon:'La base no contestó.'};}}

// LA MARCA de lo pintado (2026-11-29, servidor/pintura.mjs marca): cambia cuando cambia lo que se ve de la ciudad. null si la base no contesta.
export async function leerMarca(seed,team){try{const r=await fetch('/api/pintura?marca=1&ciudad='+encodeURIComponent(claveCiudad(seed,team)));if(!/json/.test(r.headers.get('content-type')||''))return null;return (await r.json()).marca??null;}catch{return null;}}
