// PUBLICAR Y MIGRAR UNA CIUDAD (2026-12-07, servidor/ciudades.mjs): publicar congela su base —calles, lotes, edificios, apartamentos, la isla
// con sus casas— y el servidor la entrega así aunque el motor cambie; migrar la cambia por la del motor de ahora, y sin --si sólo dice qué
// se movería (lotes, apartamentos, casas, nombres de la isla, propiedades, paredes): lo comprado y lo pintado cuelgan de eso.
// EL INTERRUPTOR: `modo motor` hace que el servidor entregue la base del motor de ahora en vez de las publicadas —para ver y probar un cambio
// en los edificios—; `modo publicada` vuelve a congelarlas; `modo` solo dice cuál está puesto. No cambia ninguna publicada.
// Uso: node servidor/ciudad.mjs estado|publicar|migrar <semilla> <jugadores> [--parques=0|1] [--si]  ·  node servidor/ciudad.mjs modo [motor|publicada]
// (el servidor de desarrollo lo ve en el próximo pedido; MYCITY_DATOS cambia la carpeta de datos)
import {crearCiudades} from './ciudades.mjs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const raiz=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const A=process.argv.slice(2),[orden,seed,team]=A.filter(a=>!a.startsWith('--')),pk=(A.find(a=>a.startsWith('--parques='))||'').slice(10),si=A.includes('--si');
const C0=crearCiudades({raiz,cargar:p=>import(pathToFileURL(path.join(raiz,p)).href)});
if(orden==='modo'){const m=seed?C0.ponerModo(seed):C0.modo();console.log(m==='motor'?'modo motor: el servidor entrega la base del motor de ahora (las publicadas quedan guardadas, sin usar)':'modo publicada: el servidor entrega las bases publicadas, congeladas');process.exit(0);}
if(!['estado','publicar','migrar'].includes(orden)||!Number.isInteger(+seed)||!Number.isInteger(+team)){console.log('uso: node servidor/ciudad.mjs estado|publicar|migrar <semilla> <jugadores> [--parques=0|1] [--si]  ·  modo [motor|publicada]');process.exit(2);}
const C=C0,a={seed:+seed,team:+team,...(pk?{parks:pk==='1'}:{})};
const r=orden==='estado'?await C.estado(a):await C.publicar(a,{migrar:orden==='migrar',si});
if(r.cambios&&Object.keys(r.cambios).length){console.log(`ciudad ${C.claveDe(await C.args(a))} · ${r.escrita?'migrada':'lo que se movería'} (${r.version}${r.nueva?' → '+r.nueva:''}):`);
 for(const [k,{cambian,de}] of Object.entries(r.cambios))console.log(`  ${k}: ${cambian} de ${de}`);if(!r.escrita)console.log('  (nada escrito: --si para migrar)');}
else console.log(JSON.stringify(r,null,1));
