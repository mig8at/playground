/* FUGA en Vue. Además de la app, el servidor de desarrollo calcula la firma del motor (abajo). (2026-10-30: se quitaron el
   calibrador web —/api/experimentos y /api/referencia, con datos/— y el intermediario con Jev —/api/decide—: nadie los
   usaba. Las pruebas y el calibrador por consola están en harness/pruebas.) */
import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {abrir,atender,googleSimulado} from './servidor/pintura.mjs';
import {crearCiudades} from './servidor/ciudades.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const PORT=5181;
// (las ciudades —la base y las capas—, una sola para la entrega del plano y para lo que el servidor de la pintura necesita saber de la ciudad)
let srvCiudades=null;const ciudades=crearCiudades({raiz:here,cargar:p=>srvCiudades.ssrLoadModule(p)});


// La firma del motor (2026-10-18, los mapas guardados en IndexedDB —src/lib/mapasGuardados.js—): un hash de todo
// src/engine. Un mapa guardado con otra firma no se usa (el motor cambió: el plano sería otro). Se recalcula cada vez que
// cambia un archivo del motor.
// (2026-12-07: la misma firma es la VERSIÓN de la ciudad que entrega el servidor —planoServidor, abajo—: navegador y servidor la calculan igual)
// (el empaque entra en la firma: si cambia cómo viaja la ciudad, lo guardado con el empaque viejo ya no sirve)
const DIR_MOTOR=path.join(here,'src/engine'),EMPAQUE=path.join(here,'src/lib/empaque.js');let firmaHecha=null;
function calcularFirma(){if(firmaHecha)return firmaHecha;const dir=DIR_MOTOR;const h=createHash('sha1');const ir=d=>{for(const n of readdirSync(d).sort()){const p=path.join(d,n);if(statSync(p).isDirectory())ir(p);else if(/\.(js|json)$/.test(n))h.update(n).update(readFileSync(p));}};ir(dir);h.update(readFileSync(EMPAQUE));return firmaHecha=h.digest('hex').slice(0,12);}
function firmaMotor(){
 const dir=DIR_MOTOR,ID='virtual:firma-motor',RID='\0'+ID;
 const calcular=()=>calcularFirma();
 return {name:'fuga-firma-motor',resolveId:id=>id===ID?RID:null,load:id=>id===RID?`export default ${JSON.stringify(calcular())};`:null,
  configureServer(server){server.watcher.on('change',f=>{if(f.startsWith(dir)||f===EMPAQUE){firmaHecha=null;const m=server.moduleGraph.getModuleById(RID);if(m)server.moduleGraph.invalidateModule(m);}});}};
}

// Lo pintado en las paredes, en SQLite (servidor/pintura.mjs): /api/pintura. La base se abre con el primer pedido.
// (2026-11-24, los murales: para reservar, publicar y votar el servidor necesita las paredes de la ciudad —servidor/pintura.mjs plano—:
// las arma el motor la primera vez que se pide esa ciudad y las guarda; si el motor cambia, se vuelven a armar)
function pintura(){let base=null,server=null;const planos=new Map();
 const plano=clave=>planos.get(clave)?.v||null;
 const antes=async clave=>{const m=/^(\d+)\|(\d+)$/.exec(String(clave||''));if(!m)return;if(!srvCiudades)srvCiudades=server;const M=await server.ssrLoadModule('/src/engine/muros.js'),K=await server.ssrLoadModule('/src/engine/casas-muros.js');
  // (2026-12-07: la base que entrega el servidor —la publicada, si la hay—: las paredes y las viviendas son las mismas que ve el navegador)
  const a={seed:+m[1],team:+m[2]},v=(await ciudades.base(a)).version;const p=planos.get(clave);if(p&&p.f===v)return;const bp=await ciudades.baseObjeto(a),ps=[...M.paredesDeLaCiudad(bp),...K.paredesDeCasas(bp)];/* (y las de las casas del monte) */planos.set(clave,{f:v,v:{bp,paredes:new Map(ps.map(w=>[w.numero,w]))}});};
 // (entrar con Google —servidor/pintura.mjs—: el ID de cliente, de MYCITY_GOOGLE_CLIENT_ID o de datos/config.json {"google":{"clientId":"…"}}; sin él, no hay botón)
 const google=()=>{let id=process.env.MYCITY_GOOGLE_CLIENT_ID||'';if(!id)try{id=JSON.parse(readFileSync(path.join(here,'datos/config.json'),'utf8')).google?.clientId||'';}catch{}/* (sin ID de verdad, el servidor de desarrollo hace de Google —cuentas simuladas, 2026-11-29—; MYCITY_GOOGLE_SIMULADO=0 lo apaga) */return id?{clientId:id}:process.env.MYCITY_GOOGLE_SIMULADO==='0'?null:googleSimulado();};
 const abre=()=>base||(base=abrir(path.join(here,'datos/pintura.sqlite'),{plano,google:google()}));
 const perezosa=new Proxy({},{get:(_,k)=>(...a)=>abre()[k](...a)});
 return {name:'fuga-pintura',configureServer(s){server=s;s.middlewares.use(atender(perezosa,{antes}));}};}

// LA CIUDAD LA ENTREGA EL SERVIDOR (2026-12-07, Miguel: «que el backend, cuando alguien se conecta, le envíe la última versión del mapa, que
// la descargue y se arme en el navegador»), EN PIEZAS CON SU VERSIÓN (el mismo día: «¿podemos hacer que la semilla sea sólo para las
// edificaciones, calles…?»): la base —publicada y congelada, o la del motor de ahora— y cada capa encima (servidor/ciudades.mjs). Rutas:
//  · GET /api/plano/indice?seed=&team=&parks= → {base:{version, publicada}, capas:[{nombre, version, depende, campos}]};
//  · GET /api/plano/base?… y /api/plano/capa?nombre=…&… → la pieza empacada (src/lib/empaque.js) y comprimida, con X-Plano-Version;
//    con &tengo=<esa versión>, 204 y X-Plano-Igual.
// El navegador pide el índice y baja sólo las piezas cuya versión no tiene (src/lib/mapasGuardados.js). Publicar o migrar una ciudad:
// node servidor/ciudad.mjs.
function planoServidor(){
 return {name:'fuga-plano-servidor',configureServer(s){srvCiudades=s;s.watcher.on('change',f=>{if(f.startsWith(path.join(here,'src')))ciudades.invalidar();});
  s.middlewares.use('/api/plano',async(req,res)=>{try{const u=new URL(req.url,'http://x'),q=u.searchParams;res.setHeader('Cache-Control','no-store');
   if(!q.get('seed')||!q.get('team')||!Number.isInteger(+q.get('seed'))||!Number.isInteger(+q.get('team'))){res.statusCode=400;res.end('seed y team');return;}/* (sin semilla no hay ciudad: +null es 0, y mandaba la ciudad 0) */
   const a={seed:+q.get('seed'),team:+q.get('team'),...(q.get('parks')==null?{}:{parks:q.get('parks')==='true'||q.get('parks')==='1'})},ruta=u.pathname.replace(/\/+$/,'');
   if(ruta==='/indice'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(await ciudades.indice(a)));return;}
   const P=ruta==='/base'?await ciudades.base(a):ruta==='/capa'?await ciudades.capa(q.get('nombre'),a):undefined;
   if(P===undefined){res.statusCode=404;res.end('rutas: /indice, /base, /capa?nombre=');return;}if(!P){res.statusCode=404;res.end('no hay capa '+q.get('nombre'));return;}
   res.setHeader('X-Plano-Version',P.version);if(q.get('tengo')===P.version){res.setHeader('X-Plano-Igual','1');res.statusCode=204;res.end();return;}
   res.setHeader('Content-Type','application/json');res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',P.gz.length);res.end(P.gz);}
   catch(e){res.statusCode=500;res.end(String(e?.message||e));}});}};}

export default defineConfig({
 plugins:[vue(),firmaMotor(),planoServidor(),pintura()],
 resolve:{alias:{'@':path.join(here,'src')}},
 server:{host:'127.0.0.1',port:PORT,strictPort:true},
 worker:{format:'es'},
});
