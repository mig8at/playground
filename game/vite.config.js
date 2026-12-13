/* FUGA en Vue. Además de la app, el servidor de desarrollo calcula la firma del motor (abajo). (2026-10-30: se quitaron el
   calibrador web —/api/experimentos y /api/referencia, con datos/— y el intermediario con Jev —/api/decide—: nadie los
   usaba. Las pruebas y el calibrador por consola están en harness/pruebas.) */
import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {googleSimulado} from './servidor/pintura.mjs';
import {crearRutas} from './servidor/rutas.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const PORT=5181;


// La firma del motor (2026-10-18, los mapas guardados en IndexedDB —src/lib/mapasGuardados.js—): un hash de todo
// src/engine. Un mapa guardado con otra firma no se usa (el motor cambió: el plano sería otro). Se recalcula cada vez que
// cambia un archivo del motor.
// (2026-12-07: la ciudad la entrega el servidor en piezas con su propia versión —servidor/ciudades.mjs—; esta firma queda para la ciudad armada
// en el navegador cuando el servidor no contesta)
// (el empaque entra en la firma: si cambia cómo viaja la ciudad, lo guardado con el empaque viejo ya no sirve)
const DIR_MOTOR=path.join(here,'src/engine'),EMPAQUE=path.join(here,'src/lib/empaque.js');let firmaHecha=null;
function calcularFirma(){if(firmaHecha)return firmaHecha;const dir=DIR_MOTOR;const h=createHash('sha1');const ir=d=>{for(const n of readdirSync(d).sort()){const p=path.join(d,n);if(statSync(p).isDirectory())ir(p);else if(/\.(js|json)$/.test(n))h.update(n).update(readFileSync(p));}};ir(dir);h.update(readFileSync(EMPAQUE));return firmaHecha=h.digest('hex').slice(0,12);}
function firmaMotor(){
 const dir=DIR_MOTOR,ID='virtual:firma-motor',RID='\0'+ID;
 const calcular=()=>calcularFirma();
 return {name:'fuga-firma-motor',resolveId:id=>id===ID?RID:null,load:id=>id===RID?`export default ${JSON.stringify(calcular())};`:null,
  configureServer(server){server.watcher.on('change',f=>{if(f.startsWith(dir)||f===EMPAQUE){firmaHecha=null;const m=server.moduleGraph.getModuleById(RID);if(m)server.moduleGraph.invalidateModule(m);}});}};
}

// LO QUE SIRVE EL SERVIDOR (servidor/rutas.mjs, 2026-12-07: aparte, el mismo para este servidor de desarrollo y para el servidor propio
// —servidor/produccion.mjs—): /api/plano, la ciudad en piezas con su versión (servidor/ciudades.mjs; publicar o migrar una ciudad:
// node servidor/ciudad.mjs), y /api/pintura, lo pintado, las compras y las cuentas (servidor/pintura.mjs, en datos/pintura.sqlite).
// (entrar con Google: el ID de cliente, de MYCITY_GOOGLE_CLIENT_ID o de datos/config.json {"google":{"clientId":"…"}}; sin él, este servidor
// de desarrollo hace de Google —cuentas simuladas, 2026-11-29—; MYCITY_GOOGLE_SIMULADO=0 lo apaga)
const googleDev=()=>{let id=process.env.MYCITY_GOOGLE_CLIENT_ID||'';if(!id)try{id=JSON.parse(readFileSync(path.join(here,'datos/config.json'),'utf8')).google?.clientId||'';}catch{}return id?{clientId:id}:process.env.MYCITY_GOOGLE_SIMULADO==='0'?null:googleSimulado();};
// (la compra de monedas, con el pago SIMULADO —2026-12-10: no se cobra nada—; MYCITY_PAGOS_SIMULADO=0 lo apaga)
// EL INSPECTOR (2026-12-11, harness/inspector/inspector.js): lo de mirar y medir la ciudad —rendimiento, pisos, capas, portales— no es del juego:
// el servidor de desarrollo lo carga encima SÓLO con ?inspector en la dirección; el juego compilado no lo trae (apply: 'serve')
function inspector(){return {name:'inspector',apply:'serve',transformIndexHtml:()=>[{tag:'script',attrs:{type:'module'},children:"if(new URLSearchParams(location.search).has('inspector'))import('/harness/inspector/inspector.js');",injectTo:'body'}]};}
let srv=null;const rutas=crearRutas({raiz:here,cargar:p=>srv.ssrLoadModule(p),google:googleDev,pagos:process.env.MYCITY_PAGOS_SIMULADO==='0'?null:{simulado:true}});
function servidorJuego(){return {name:'fuga-servidor',configureServer(s){srv=s;s.watcher.on('change',f=>{if(f.startsWith(path.join(here,'src')))rutas.ciudades.invalidar();});s.middlewares.use(rutas.plano);s.middlewares.use(rutas.pintura);s.middlewares.use(rutas.pieles);/* (la presencia por WebSocket: sólo /api/presencia; lo demás —el de vite— sigue a su manejador) */s.httpServer?.on('upgrade',(req,socket,head)=>{rutas.vivo.atender(req,socket,head);});s.httpServer?.on('close',()=>rutas.baldosas?.cerrar());/* (el índice de baldosas al día, al disco) */}};}

export default defineConfig({
 plugins:[vue(),firmaMotor(),servidorJuego(),inspector()],
 resolve:{alias:{'@':path.join(here,'src')}},
 server:{host:'127.0.0.1',port:PORT,strictPort:true},
 worker:{format:'es'},
});
