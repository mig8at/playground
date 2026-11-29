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

const here=path.dirname(fileURLToPath(import.meta.url));
const PORT=5181;


// La firma del motor (2026-10-18, los mapas guardados en IndexedDB —src/lib/mapasGuardados.js—): un hash de todo
// src/engine. Un mapa guardado con otra firma no se usa (el motor cambió: el plano sería otro). Se recalcula cada vez que
// cambia un archivo del motor.
function firmaMotor(){
 const dir=path.join(here,'src/engine'),ID='virtual:firma-motor',RID='\0'+ID;
 const calcular=()=>{const h=createHash('sha1');const ir=d=>{for(const n of readdirSync(d).sort()){const p=path.join(d,n);if(statSync(p).isDirectory())ir(p);else if(/\.(js|json)$/.test(n))h.update(n).update(readFileSync(p));}};ir(dir);return h.digest('hex').slice(0,12);};
 return {name:'fuga-firma-motor',resolveId:id=>id===ID?RID:null,load:id=>id===RID?`export default ${JSON.stringify(calcular())};`:null,
  configureServer(server){server.watcher.on('change',f=>{if(f.startsWith(dir)){const m=server.moduleGraph.getModuleById(RID);if(m)server.moduleGraph.invalidateModule(m);}});}};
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

export default defineConfig({
 plugins:[vue(),firmaMotor(),pintura()],
 resolve:{alias:{'@':path.join(here,'src')}},
 server:{host:'127.0.0.1',port:PORT,strictPort:true},
 worker:{format:'es'},
});
