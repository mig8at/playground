// EL AVANCE DE UNA MEDICIÓN LARGA (2026-12-08, Miguel: «¿por qué está tan demorada? ¿es posible saber si ya vamos más de la mitad? sería bueno
// agregar código para medir cuánto puede durar» —medir-pieles se quedó trabado una hora sin decir nada—). crearAvance(nombre) → {paso, dato, fin}:
//  · paso(texto, {limite}) anuncia en la salida de errores —se ve aunque la salida normal vaya a un archivo o a --json— el paso que empieza,
//    cuánto lleva en total y cuánto tardó ese paso la vez pasada (y el total), para saber si va por la mitad;
//  · si un paso pasa su `limite` en segundos (o el total pasa `total`), corta diciendo en qué paso se trabó y cuánto llevaba: process.exit(2)
//    —los navegadores de navegador.mjs se cierran solos al salir—;
//  · fin() guarda cuánto tardó cada paso en harness/pruebas/.tiempos/<nombre>.json, para la próxima.
// Uso: const A=crearAvance('medir-pieles',{total:900}); A.paso('abrir la ciudad',{limite:240}); … A.fin();
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';

const CARPETA=join(dirname(fileURLToPath(import.meta.url)),'.tiempos');
const seg=ms=>ms<60000?(ms/1000).toFixed(0)+' s':`${Math.floor(ms/60000)} min ${Math.round(ms%60000/1000)} s`;

export function crearAvance(nombre,{total=null,silencio=false}={}){
 const archivo=join(CARPETA,nombre+'.json'),t0=Date.now();let antes={};try{antes=JSON.parse(readFileSync(archivo,'utf8'));}catch{}
 const hechos={},decir=t=>{if(!silencio)process.stderr.write(t+'\n');};let actual=null,tPaso=0,reloj=null,n=0;
 if(antes.total)decir(`[${nombre}] la vez pasada tardó ${seg(antes.total)} en total (${new Date(antes.cuando).toLocaleString('es-CO')})`);
 const cerrarPaso=()=>{if(actual)hechos[actual]=Date.now()-tPaso;clearTimeout(reloj);reloj=null;};
 const trabado=(que,lim)=>{decir(`[${nombre}] ✗ se trabó en «${que}»: más de ${seg(lim*1000)} (lleva ${seg(Date.now()-t0)} en total) — corto`);process.exit(2);};
 if(total){const r=setTimeout(()=>trabado(actual||'el total',total),total*1000);r.unref?.();}
 return {
  paso(texto,{limite=null}={}){cerrarPaso();actual=texto;tPaso=Date.now();n++;const ya=Date.now()-t0,prev=antes.pasos?.[texto];
   decir(`[${nombre}] ${seg(ya)}${antes.total?` de ~${seg(antes.total)}`:''} · paso ${n}: ${texto}${prev!=null?` (la vez pasada, ${seg(prev)})`:''}`);
   if(limite){reloj=setTimeout(()=>trabado(texto,limite),limite*1000);reloj.unref?.();}},
  // (una línea de progreso dentro del paso, con el tiempo)
  dato(texto){decir(`[${nombre}] ${seg(Date.now()-t0)} · ${texto}`);},
  fin(){cerrarPaso();const tt=Date.now()-t0;try{mkdirSync(CARPETA,{recursive:true});writeFileSync(archivo,JSON.stringify({cuando:new Date().toISOString(),total:tt,pasos:hechos},null,1));}catch{}
   decir(`[${nombre}] terminó en ${seg(tt)}`);return {total:tt,pasos:hechos};}};}
