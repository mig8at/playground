/* FUGA en Vue. Además de la app, el servidor de desarrollo calcula la firma del motor (abajo). (2026-10-30: se quitaron el
   calibrador web —/api/experimentos y /api/referencia, con datos/— y el intermediario con Jev —/api/decide—: nadie los
   usaba. Las pruebas y el calibrador por consola están en harness/pruebas.) */
import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,statSync,mkdirSync,writeFileSync,renameSync,existsSync,unlinkSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {abrir,atender,googleSimulado} from './servidor/pintura.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const PORT=5181;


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
 const antes=async clave=>{const m=/^(\d+)\|(\d+)$/.exec(String(clave||''));if(!m)return;const B=await server.ssrLoadModule('/src/engine/blueprint.js'),M=await server.ssrLoadModule('/src/engine/muros.js'),K=await server.ssrLoadModule('/src/engine/casas-muros.js'),f=B.generateBlueprint;
  const p=planos.get(clave);if(p&&p.f===f)return;const bp=f({seed:+m[1],team:+m[2]}),ps=[...M.paredesDeLaCiudad(bp),...K.paredesDeCasas(bp)];/* (y las de las casas del monte) */planos.set(clave,{f,v:{bp,paredes:new Map(ps.map(w=>[w.numero,w]))}});};
 // (entrar con Google —servidor/pintura.mjs—: el ID de cliente, de MYCITY_GOOGLE_CLIENT_ID o de datos/config.json {"google":{"clientId":"…"}}; sin él, no hay botón)
 const google=()=>{let id=process.env.MYCITY_GOOGLE_CLIENT_ID||'';if(!id)try{id=JSON.parse(readFileSync(path.join(here,'datos/config.json'),'utf8')).google?.clientId||'';}catch{}/* (sin ID de verdad, el servidor de desarrollo hace de Google —cuentas simuladas, 2026-11-29—; MYCITY_GOOGLE_SIMULADO=0 lo apaga) */return id?{clientId:id}:process.env.MYCITY_GOOGLE_SIMULADO==='0'?null:googleSimulado();};
 const abre=()=>base||(base=abrir(path.join(here,'datos/pintura.sqlite'),{plano,google:google()}));
 const perezosa=new Proxy({},{get:(_,k)=>(...a)=>abre()[k](...a)});
 return {name:'fuga-pintura',configureServer(s){server=s;s.middlewares.use(atender(perezosa,{antes}));}};}

// LA CIUDAD LA ENTREGA EL SERVIDOR (2026-12-07, Miguel: «que el backend, cuando alguien se conecta, le envíe la última versión del mapa, que
// la descargue y se arme en el navegador»): GET /api/plano?seed=&team=&parks=&tengo=. La versión es la firma del motor (calcularFirma, la
// misma del navegador); si el navegador ya tiene esa versión —tengo—, contesta «igual» y no manda nada; si no, la ciudad empacada
// (src/lib/empaque.js) y comprimida —~0,6 MB por ciudad; generarla en el navegador eran 7,6 s—. La genera una vez por versión con el mismo
// motor (ssrLoadModule) y la guarda en memoria y en datos/planos/; si llegan dos pedidos a la vez, la genera una sola. Las de otra versión
// se borran. Cabeceras: X-Plano-Version y, cuando no hace falta mandarla, X-Plano-Igual.
// (las capas que no cambian la ciudad —animales, lo de una temporada— irían por su propia ruta y su propia versión, para no hacer bajar
// la ciudad entera por algo chico: anotado, no hecho)
function planoServidor(){let server=null;const enMemoria=new Map(),enCurso=new Map(),DIR=path.join(here,'datos/planos');
 // (sin semilla no hay ciudad: +null es 0, y mandaba la ciudad 0)
 const argsDe=q=>{if(!q.get('seed')||!q.get('team'))return null;const seed=+q.get('seed'),team=+q.get('team'),pk=q.get('parks');if(!Number.isInteger(seed)||!Number.isInteger(team))return null;return {seed,team,...(pk==null?{}:{parks:pk==='true'||pk==='1'})};};
 const nombre=(v,a)=>`${v}-${a.seed}-${a.team}-${a.parks==null?'d':a.parks?'p':'n'}.json.gz`;
 const armar=async(v,a)=>{const k=nombre(v,a);if(enMemoria.has(k))return enMemoria.get(k);const f=path.join(DIR,k);
  if(existsSync(f)){const gz=readFileSync(f);enMemoria.set(k,gz);return gz;}
  if(enCurso.has(k))return enCurso.get(k);
  const p=(async()=>{const B=await server.ssrLoadModule('/src/engine/blueprint.js'),E=await server.ssrLoadModule('/src/lib/empaque.js');const gz=gzipSync(E.empacar(B.generateBlueprint(a)));
   mkdirSync(DIR,{recursive:true});const tmp=f+'.'+process.pid+'.tmp';writeFileSync(tmp,gz);renameSync(tmp,f);
   for(const n of readdirSync(DIR))if(!n.startsWith(v+'-'))try{unlinkSync(path.join(DIR,n));}catch{}
   for(const m of [...enMemoria.keys()])if(!m.startsWith(v+'-'))enMemoria.delete(m);
   enMemoria.set(k,gz);return gz;})().finally(()=>enCurso.delete(k));
  enCurso.set(k,p);return p;};
 return {name:'fuga-plano-servidor',configureServer(s){server=s;
  s.middlewares.use('/api/plano',async(req,res)=>{try{const q=new URL(req.url,'http://x').searchParams,a=argsDe(q);if(!a){res.statusCode=400;res.end('seed y team');return;}
   const v=calcularFirma();res.setHeader('X-Plano-Version',v);res.setHeader('Cache-Control','no-store');
   if(q.get('tengo')===v){res.setHeader('X-Plano-Igual','1');res.statusCode=204;res.end();return;}
   const gz=await armar(v,a);res.setHeader('Content-Type','application/json');res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',gz.length);res.end(gz);}
   catch(e){res.statusCode=500;res.end(String(e?.message||e));}});}};}

export default defineConfig({
 plugins:[vue(),firmaMotor(),planoServidor(),pintura()],
 resolve:{alias:{'@':path.join(here,'src')}},
 server:{host:'127.0.0.1',port:PORT,strictPort:true},
 worker:{format:'es'},
});
