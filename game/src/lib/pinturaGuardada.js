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

// LO MISMO CON EL ÍNDICE (2026-12-08, Miguel: «arranca» —bajar sólo lo cercano, con el detalle según la distancia—): para el paseo 3D. La base
// manda lo pintado SIN píxeles (servidor/pintura.mjs indicePintura) y se concilia igual: lo de la base va marcado con t '@<versión>' —no son
// píxeles—; los píxeles se piden después, cada pared con el detalle que le toca por la distancia (views/demo/pintar.js). Una mudanza de lo de
// la base sube con sus píxeles, que se piden a su número viejo; si no se consiguen, no se muda. (El plano 2D sigue con sincronizar: lo dibuja todo)
const leerIndice=async clave=>{try{const r=await fetch('/api/pintura?indice=1&ciudad='+encodeURIComponent(clave));if(!/json/.test(r.headers.get('content-type')||''))return null;return await r.json();}catch{return null;}};
export const esMarca=s=>typeof s?.t==='string'&&s.t[0]==='@';
export async function sincronizarIndice(seed,team,paredes){const clave=claveCiudad(seed,team),todo=leerLocal(),local=todo[clave]||{},V=versionDeParedes(paredes),S=await leerIndice(clave),hay=!!S&&!S.error;
 const marcadas={};if(hay)for(const [n,b] of Object.entries(S.paredes||{}))marcadas[n]={h:b.h,cols:b.cols,rows:b.rows,t:'@'+b.v};
 const C=conciliar(paredes,hay?(S.version?marcadas:{...local,...marcadas}):local);
 if(hay){const cambios={};for(const [n,s] of Object.entries(C.vigentes)){const b=marcadas[n];if(!b||b.h!==s.h||b.t!==s.t)cambios[n]=s;}
  const sinPixeles=C.mudadas.filter(m=>esMarca(cambios[m.a]));
  if(sinPixeles.length){const P=await leerParedes(seed,team,sinPixeles.map(m=>m.de));for(const m of sinPixeles){const p=P?.[m.de];if(p?.t){cambios[m.a]={...cambios[m.a],t:p.t};C.vigentes[m.a]={...C.vigentes[m.a],t:p.t};}else delete cambios[m.a];}}
  for(const n of Object.keys(cambios))if(esMarca(cambios[n]))delete cambios[n];
  const mudadas=C.mudadas.filter(m=>marcadas[m.de]&&cambios[m.a]),huerfanas=Object.keys(C.huerfanas).filter(n=>marcadas[n]);
  if(Object.keys(cambios).length||mudadas.length||huerfanas.length||S.version!==V.version)await pedir('POST',{ciudad:clave,version:V.version,total:V.paredes,cambios,mudadas,huerfanas});}
 if(Object.keys(C.huerfanas).length)try{const H=JSON.parse(localStorage.getItem(LOCAL+'.huerfanas')||'{}');H[clave]={...(H[clave]||{}),...Object.fromEntries(Object.entries(C.huerfanas).filter(([,s])=>!esMarca(s)))};localStorage.setItem(LOCAL+'.huerfanas',JSON.stringify(H));}catch{}
 /* (la copia del navegador: sólo lo que tiene píxeles) */todo[clave]=Object.fromEntries(Object.entries(C.vigentes).filter(([,s])=>!esMarca(s)));guardarLocal(todo);
 return {vigentes:C.vigentes,mudadas:C.mudadas,huerfanas:Object.keys(C.huerfanas).length+(hay?S.huerfanas:0),base:hay,version:V.version};}
// Guarda (o borra, con null) paredes recién pintadas. cambios: {numero: {h, cols, rows, t} | null}.
export async function guardarPintura(seed,team,cambios){if(!Object.keys(cambios).length)return {ok:true};const r=await pedir('POST',{ciudad:claveCiudad(seed,team),cambios});return r||{ok:false,razon:'La base no contestó: quedó sólo en este navegador.'};}

// LOS MURALES (2026-11-24, engine/murales.js): quién soy —por ahora un nombre: ?usuario= o 'fuga.usuario'; todavía no hay cuentas—,
// los diseños publicados con sus votos y su protección, las reservas, y votar.
// LA SESIÓN (2026-11-29, servidor/pintura.mjs «las cuentas»): {usuario, token} en 'fuga.sesion'. Va en la cabecera x-sesion de cada pedido de
// ese usuario; quién soy: ?usuario= (las pruebas, mirar como otro), la sesión guardada, o el nombre de siempre.
const SESION='fuga.sesion';
export const sesionGuardada=()=>{try{const s=JSON.parse(localStorage.getItem(SESION)||'null');return s?.usuario&&s?.token?s:null;}catch{return null;}};
const cabeceras=(usuario,extra={})=>{const s=sesionGuardada();return s&&s.usuario===usuario?{...extra,'x-sesion':s.token}:extra;};
export function usuarioActual(){try{const q=new URLSearchParams(location.search).get('usuario');if(q){localStorage.setItem('fuga.usuario',q);return q;}return sesionGuardada()?.usuario||localStorage.getItem('fuga.usuario')||'miguel';}catch{return 'miguel';}}
export async function leerMurales(seed,team,usuario){try{const r=await fetch('/api/pintura?ciudad='+encodeURIComponent(claveCiudad(seed,team))+'&usuario='+encodeURIComponent(usuario),{headers:cabeceras(usuario)});const o=await r.json();return o.murales||{disenos:[],reservas:{},mios:[]};}catch{return {disenos:[],reservas:{},mios:[]};}}
export async function accionMural(seed,team,usuario,o){try{const r=await fetch('/api/pintura',{method:'POST',headers:cabeceras(usuario,{'content-type':'application/json'}),body:JSON.stringify({ciudad:claveCiudad(seed,team),usuario,...o})});return await r.json();}catch{return {ok:false,razon:'La base no contestó.'};}}
// LA GENTE CONECTADA AHORA (servidor/pintura.mjs gente): {clave de ciudad: cuántos}, o null si la base no contesta
export async function leerGente(claves){try{const r=await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'gente',ciudades:claves})});const o=await r.json();return o?.ok?o.gente:null;}catch{return null;}}
// registrar o entrar: {ok, usuario, token} y la sesión queda guardada (y el nombre, para la próxima vez); salir la borra
export async function cuenta(accion,usuario,clave){try{const r=await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion,usuario,clave})}),o=await r.json();
  if(o?.ok&&o.token){localStorage.setItem(SESION,JSON.stringify({usuario:o.usuario,token:o.token}));localStorage.setItem('fuga.usuario',o.usuario);}return o;}catch{return {ok:false,razon:'La base no contestó.'};}}
export async function salirDeCuenta(){const s=sesionGuardada();try{localStorage.removeItem(SESION);}catch{}if(!s)return {ok:true};try{await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json','x-sesion':s.token},body:JSON.stringify({accion:'salir'})});}catch{}return {ok:true};}

// LA MARCA de lo pintado (2026-11-29, servidor/pintura.mjs marca): cambia cuando cambia lo que se ve de la ciudad. null si la base no contesta.
// UNAS PAREDES (2026-12-08, servidor/pintura.mjs paredes): {numero: {h, cols, rows, t} | null}, o null si la base no contestó.
export async function leerParedes(seed,team,numeros,f=1){try{const r=await fetch('/api/pintura?ciudad='+encodeURIComponent(claveCiudad(seed,team))+'&paredes='+numeros.map(encodeURIComponent).join(',')+(f>1?'&f='+f:''));if(!/json/.test(r.headers.get('content-type')||''))return null;return (await r.json()).paredes||null;}catch{return null;}}
export async function leerMarca(seed,team){try{const r=await fetch('/api/pintura?marca=1&ciudad='+encodeURIComponent(claveCiudad(seed,team)));if(!/json/.test(r.headers.get('content-type')||''))return null;return (await r.json()).marca??null;}catch{return null;}}

// ENTRAR CON GOOGLE (2026-11-29, servidor/pintura.mjs): la configuración del servidor ({google: {clientId} | null}) y el canje del comprobante
// que entrega Google por una sesión del juego. nombre: el que se usaba en este navegador (el servidor lo conserva si no es de nadie con cuenta).
export async function leerConfig(){try{const r=await fetch('/api/pintura?config=1');if(!/json/.test(r.headers.get('content-type')||''))return {google:null};return await r.json();}catch{return {google:null};}}
export async function cuentaGoogle(credential){/* (el nombre con el que venía jugando —también el de siempre, si nunca se puso otro—) */let nombre='';try{nombre=usuarioActual();}catch{}
 try{const r=await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'google',credential,nombre})}),o=await r.json();
  if(o?.ok&&o.token){localStorage.setItem(SESION,JSON.stringify({usuario:o.usuario,token:o.token}));localStorage.setItem('fuga.usuario',o.usuario);}return o;}catch{return {ok:false,razon:'La base no contestó.'};}}
// (la cuenta simulada —servidor SIMULADO, sólo en local—: se le pide al servidor el comprobante de esa cuenta inventada y se canjea igual)
export async function cuentaGoogleSimulada(cuentaSim){try{const r=await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'googleSimulado',cuenta:cuentaSim})}),o=await r.json();if(!o?.ok)return o;return await cuentaGoogle(o.credential);}catch{return {ok:false,razon:'La base no contestó.'};}}
