// Lo pintado, entre el navegador y la base (servidor/pintura.mjs, 2026-11-21): el paseo 3D lee por acá, y pinta con las acciones de los
// murales (accionMural: crear, borrador, publicar…). La base manda (desde el 2026-12-11 sin copia en el navegador).
import {conciliar,versionDeParedes,claveCiudad} from '../engine/grafiti.js';

// LO PINTADO DE UNA CIUDAD, POR SU ÍNDICE (2026-12-08, Miguel: «arranca» —bajar sólo lo cercano, con el detalle según la distancia—): para el paseo 3D. La base
// manda lo pintado SIN píxeles (servidor/pintura.mjs indicePintura) y se concilia igual: lo de la base va marcado con t '@<versión>' —no son
// píxeles—; los píxeles se piden después, cada pared con el detalle que le toca por la distancia (views/demo/pintar.js). Una mudanza de lo de
// la base no se sube desde acá (ver abajo).
const leerIndice=async clave=>{try{const r=await fetch('/api/pintura?indice=1&ciudad='+encodeURIComponent(clave));if(!/json/.test(r.headers.get('content-type')||''))return null;return await r.json();}catch{return null;}};
export const esMarca=s=>typeof s?.t==='string'&&s.t[0]==='@';
// (SÓLO LEE desde el 2026-12-11 —Miguel: «borrar todo el código viejo y en desuso»—: ya no hay copia en el navegador —'fuga.grafitis'— ni se
// sube nada sin obra —el servidor de producción no lo deja—; lo que se mudó de número se ve cuando la base lo muda)
export async function sincronizarIndice(seed,team,paredes){const clave=claveCiudad(seed,team),V=versionDeParedes(paredes),S=await leerIndice(clave),hay=!!S&&!S.error;
 const marcadas={};if(hay)for(const [n,b] of Object.entries(S.paredes||{}))marcadas[n]={h:b.h,cols:b.cols,rows:b.rows,t:'@'+b.v};
 const C=conciliar(paredes,marcadas);
 return {vigentes:C.vigentes,mudadas:C.mudadas,huerfanas:Object.keys(C.huerfanas).length+(hay?S.huerfanas:0),base:hay,version:V.version};}
// Guarda (o borra, con null) paredes recién pintadas. cambios: {numero: {h, cols, rows, t} | null}.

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
