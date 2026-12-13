// EL SERVIDOR PROPIO (2026-12-07, Miguel: «arranca» —el multijugador de verdad no puede depender del servidor de desarrollo de vite: al
// compilar el juego, /api/plano y /api/pintura desaparecían—). Un servidor de node, sin dependencias más allá de las del juego, que sirve:
//  · el juego compilado (dist/, de `npm run build`): los archivos tal cual —los de assets/, con nombre por contenido, se guardan en caché un
//    año; index.html, nunca—, y para cualquier otra ruta sin archivo (/ciudad, /taller…) index.html: el juego elige la vista;
//  · las mismas rutas que el servidor de desarrollo (servidor/rutas.mjs): /api/plano (la ciudad en piezas, con la base publicada si la hay) y
//    /api/pintura (lo pintado, las compras, las cuentas), con la misma carpeta de datos, y la presencia por WebSocket en /api/presencia.
// Entrar con Google: el ID de cliente de MYCITY_GOOGLE_CLIENT_ID o de datos/config.json; sin él no hay botón. A diferencia del de desarrollo,
// NO hace de Google por su cuenta (serían cuentas sin verificar): sólo con MYCITY_GOOGLE_SIMULADO=1, para probar.
// Uso: npm run build && node servidor/produccion.mjs [--puerto=8080] [--host=0.0.0.0] [--dist=dist]   (o npm start)
import http from 'node:http';
import {createReadStream,existsSync,statSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {crearRutas} from './rutas.mjs';
import {googleSimulado} from './pintura.mjs';

const RAIZ=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const TIPOS={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json',
 '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2',
 '.ttf':'font/ttf','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.wasm':'application/wasm','.txt':'text/plain; charset=utf-8','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav'};

// (google: el de verdad, o el simulado sólo si se pide)
const googleDe=()=>{let id=process.env.MYCITY_GOOGLE_CLIENT_ID||'';if(!id)try{id=JSON.parse(readFileSync(path.join(process.env.MYCITY_DATOS||path.join(RAIZ,'datos'),'config.json'),'utf8')).google?.clientId||'';}catch{}
 return id?{clientId:id}:process.env.MYCITY_GOOGLE_SIMULADO==='1'?googleSimulado():null;};

// LO DE PRODUCCIÓN (2026-12-10, Miguel: «sí, prepáralo» —game/DESPLIEGUE.md—), por variables de entorno, con lo seguro por defecto:
//  · MYCITY_GUARDADO_DIRECTO=1 abre el guardado sin obra (POST /api/pintura sin acción: paredes sin reserva ni cupo); cerrado si no;
//  · MYCITY_LIMITE_MB: el tope de un pedido (64 MB; el de desarrollo es 256);
//  · MYCITY_CONEXIONES_POR_IP: cuántas conexiones de presencia a la vez desde una dirección (8; 0, sin tope —para una prueba de carga—);
//  · MYCITY_PRECALENTAR: las ciudades que se arman al arrancar, «semilla|equipo» separadas por coma (1|3, Bogotá); «no», ninguna.
const ENV=process.env,PRODUCCION={directo:ENV.MYCITY_GUARDADO_DIRECTO==='1',limiteBytes:Math.max(1,+(ENV.MYCITY_LIMITE_MB||64))*1e6,porIP:ENV.MYCITY_CONEXIONES_POR_IP!=null?Math.max(0,+ENV.MYCITY_CONEXIONES_POR_IP||0):8};
// LA SALUD (/api/salud): que está vivo, desde cuándo, la memoria, la CPU del proceso desde la última vez que se preguntó (100: un núcleo
// entero) y las conexiones de presencia abiertas. La usan el contenedor (HEALTHCHECK) y la prueba de carga contra un servidor de verdad.
let cpuAntes=process.cpuUsage(),tAntes=performance.now();
function salud(rutas){const c=process.cpuUsage(cpuAntes),t=performance.now(),ms=Math.max(1,t-tAntes);cpuAntes=process.cpuUsage();tAntes=t;const m=process.memoryUsage();
 return {ok:true,desde:Math.round(process.uptime()),cpu:Math.round((c.user+c.system)/1000/ms*1000)/10,memoriaMB:Math.round(m.rss/1e6),conexiones:rutas.vivo?.cuantas?.()??null,node:process.version};}
// LAS CIUDADES ARMADAS AL ARRANCAR (MYCITY_PRECALENTAR): armar una tarda de 6,5 a 8 s —y sus baldosas, otros 10—; que no lo pague el primero que
// entra. Se pide lo mismo que pide el juego al entrar: el índice, la base, las capas y el índice de baldosas.
async function precalentar(puerto,lista=String(ENV.MYCITY_PRECALENTAR??'1|3')){if(lista==='no'||!lista)return;const ir=u=>fetch(`http://127.0.0.1:${puerto}${u}`);
 for(const c of lista.split(',').map(x=>x.trim()).filter(Boolean)){const m=/^(\d+)\|(\d+)$/.exec(c);if(!m)continue;const t=performance.now(),q=`seed=${m[1]}&team=${m[2]}&parks=true`;
  try{const I=await (await ir(`/api/plano/indice?${q}`)).json();await (await ir(`/api/plano/base?${q}`)).arrayBuffer();for(const k of I.capas||[])await (await ir(`/api/plano/capa?nombre=${k.nombre}&${q}`)).arrayBuffer();
   await (await ir(`/pieles/${m[1]}-${m[2]}/baldosas.json`)).arrayBuffer();console.log(`mycity · ciudad ${c} armada en ${((performance.now()-t)/1000).toFixed(1)} s`);}
  catch(e){console.warn(`mycity · no se pudo armar la ciudad ${c}: ${e.message}`);}}}
// crearServidor({dist, rutas}) → un http.Server (sin escuchar): lo usa también la prueba (harness/pruebas/validar-produccion.mjs)
export function crearServidor({dist=path.join(RAIZ,'dist'),rutas=crearRutas({raiz:RAIZ,cargar:p=>import(pathToFileURL(path.join(RAIZ,p)).href),google:googleDe,pagos:process.env.MYCITY_PAGOS_SIMULADO==='1'?{simulado:true}:null/* (en producción no se venden monedas mientras no haya un medio de pago de verdad; el simulado, sólo si se pide) */,...PRODUCCION})}={}){
 const DIST=path.resolve(dist),INDICE=path.join(DIST,'index.html');
 const archivo=(res,f,cache)=>{const st=statSync(f);res.writeHead(200,{'Content-Type':TIPOS[path.extname(f).toLowerCase()]||'application/octet-stream','Content-Length':st.size,'Cache-Control':cache});createReadStream(f).pipe(res);};
 const estatico=(req,res)=>{if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;res.end();return;}
  let ruta;try{ruta=decodeURIComponent(new URL(req.url,'http://x').pathname);}catch{res.statusCode=400;res.end();return;}
  // (nada fuera de dist/: la ruta resuelta tiene que quedar adentro)
  const f=path.resolve(DIST,'.'+ruta);if(f!==DIST&&!f.startsWith(DIST+path.sep)){res.statusCode=403;res.end();return;}
  if(existsSync(f)&&statSync(f).isFile())return archivo(res,f,f===INDICE?'no-cache':/[\\/]assets[\\/]/.test(f.slice(DIST.length))?'public, max-age=31536000, immutable':'public, max-age=3600');
  // (una ruta del juego —sin extensión—: index.html; un archivo que no existe: 404)
  if(path.extname(ruta)){res.statusCode=404;res.end('no existe');return;}
  if(!existsSync(INDICE)){res.statusCode=503;res.end('falta compilar el juego: npm run build');return;}
  archivo(res,INDICE,'no-cache');};
 const S=http.createServer((req,res)=>{if(req.url==='/api/salud'){const b=JSON.stringify(salud(rutas));res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(b);return;}rutas.plano(req,res,()=>rutas.pintura(req,res,()=>(rutas.pieles||((q,r,n)=>n()))(req,res,()=>estatico(req,res))));});
 // (la presencia por WebSocket —/api/presencia, servidor/presencia-ws.mjs—; otra conexión permanente, no)
 S.on('upgrade',(req,socket,head)=>{if(!rutas.vivo?.atender(req,socket,head))socket.destroy();});S.on('close',()=>{rutas.vivo?.cerrar();rutas.baldosas?.cerrar();});/* (y el índice de baldosas al día, al disco) */return S;}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const A=process.argv.slice(2),op=k=>(A.find(a=>a.startsWith(`--${k}=`))||'').split('=')[1];
 const puerto=+(op('puerto')||process.env.PORT||8080),host=op('host')||process.env.HOST||'0.0.0.0',dist=op('dist')?path.resolve(op('dist')):path.join(RAIZ,'dist');
 if(!existsSync(path.join(dist,'index.html')))console.warn(`(no hay ${path.relative(RAIZ,dist)||'dist'}/index.html: compilá el juego con npm run build)`);
 const S=crearServidor({dist});
 /* (al pedirle que pare —SIGTERM, SIGINT—: deja de aceptar y sale ordenado; node --cpu-prof escribe su perfil al salir) */for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{S.close();S.closeAllConnections?.();process.exit(0);});
 /* (la cola de conexiones nuevas: 4096 —node usa 511—; con miles entrando a la vez y el tic de la presencia ocupado, 511 se llenaba y las conexiones no abrían: harness/pruebas/medir-carga.mjs, 2026-12-08) */S.listen({port:puerto,host,backlog:4096},()=>console.log(`mycity · http://${host==='0.0.0.0'?'localhost':host}:${puerto} · el juego de ${path.relative(RAIZ,dist)||'.'}/ · /api/plano y /api/pintura`)||precalentar(puerto));}
