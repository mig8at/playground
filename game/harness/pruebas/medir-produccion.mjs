// LO QUE TARDA ENTRAR A LA CIUDAD EN PRODUCCIÓN (2026-12-12, Miguel: «que cada vez que uno entre a un mapa sea súper rápido… aprovechar la
// ciudad ya cargada, en caché del servidor»). Compila el juego, lo sirve con el servidor propio (servidor/produccion.mjs, como
// validar-produccion) y abre la ciudad en el navegador —una dirección nueva cada vez: sin nada guardado— dos veces:
//  · FRÍA: la primera vez —el navegador no tiene nada: ni los archivos, ni el plano en IndexedDB—;
//  · TIBIA: recargando —los archivos en la caché del navegador y el plano en IndexedDB—.
// Y por la ENTRADA (/?paso=ciudad): espera a que la entrada termine de preparar la ciudad (lib/precarga.js, la marca mycity:precarga) y
// toca la ciudad, como quien se demora eligiendo; mide desde el clic.
// Mide cuándo se ve la ciudad (la marca mycity:lista de DemoView, con sus tiempos por parte) y lo que bajó: código, modelos, plano.
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/medir-produccion.mjs [--json]
import {build} from 'vite';
import {crearServidor} from '../../servidor/produccion.mjs';
import {crearRutas} from '../../servidor/rutas.mjs';
import {abrirNavegador} from './navegador.mjs';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath,pathToFileURL} from 'node:url';import {dirname,join} from 'node:path';
const RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..'),JSON_=process.argv.includes('--json');
const DIST=mkdtempSync(join(tmpdir(),'mycity-dist-')),DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));let servidor=null,nav=null;const R={};
// (en la página: espera la marca de lista y junta los tiempos y lo que bajó, por tipo)
const LEER=`(async()=>{const t=performance.now();for(let i=0;i<600;i++){if(performance.getEntriesByName('mycity:lista').length)break;await new Promise(r=>setTimeout(r,100));}
 const m=performance.getEntriesByName('mycity:lista')[0];if(!m)return null;const g={};
 for(const r of performance.getEntriesByType('resource')){const u=new URL(r.name),k=/\\/models\\//.test(u.pathname)?'modelos':/\\/api\\/plano/.test(u.pathname)?'plano':/\\/api\\//.test(u.pathname)?'api':/\\/assets\\//.test(u.pathname)?'código':'otro';
  const o=g[k]||(g[k]={n:0,red:0,MB:0});o.n++;o.red+=(r.transferSize||0)/1048576;o.MB+=(r.decodedBodySize||0)/1048576;}
 for(const o of Object.values(g)){o.red=+o.red.toFixed(2);o.MB=+o.MB.toFixed(2);}const N=performance.getEntriesByType('navigation')[0];
 return JSON.stringify({lista:Math.round(m.startTime),html:Math.round(N?.responseEnd||0),tiempos:m.detail,bajado:g});})()`;
try{
 const tc=Date.now();await build({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'silent',build:{outDir:DIST,emptyOutDir:true}});R.compilar=((Date.now()-tc)/1000).toFixed(1);
 const Bm=await import('../../src/engine/blueprint.js');
 const rutas=crearRutas({raiz:RAIZ,datos:DATOS,cargar:p=>p==='/src/engine/blueprint.js'?Promise.resolve(Bm):import(pathToFileURL(join(RAIZ,p)).href)});
 servidor=crearServidor({dist:DIST,rutas});await new Promise(r=>servidor.listen(0,'127.0.0.1',r));const B=`http://127.0.0.1:${servidor.address().port}`;
 // (el servidor arma la ciudad la primera vez que alguien la pide —servidor/ciudades.mjs—: se le pide antes, para medir lo del navegador)
 await fetch(B+'/api/plano/indice?seed=1&team=3&parks=true');
 nav=await abrirNavegador({ancho:1280,alto:800});const p=await nav.abrir(`${B}/colombia/bogota?usuario=medir-produccion`);
 R.fria=JSON.parse(await p.evaluar(LEER,{tiempo:90000}));
 // (se recarga después de que la ciudad guardó los planos de sus casas —DemoView, a los 3 s de estar lista—, como quien camina un rato:
 //  recargando antes, los rehacía y la tibia salía más lenta que una recarga de verdad)
 await new Promise(r=>setTimeout(r,4000));await p.cdp('Page.reload');await new Promise(r=>setTimeout(r,500));R.tibia=JSON.parse(await p.evaluar(LEER,{tiempo:90000}));
 // (por la entrada: de / a la ciudad, eligiendo como una persona —con los archivos y el plano ya guardados—; desde el clic en la ciudad)
 await p.cdp('Page.navigate',{url:`${B}/?paso=ciudad&usuario=medir-produccion`});R.precarga=JSON.parse(await p.evaluar(`(async()=>{const t=performance.now();for(let i=0;i<300&&!performance.getEntriesByName('mycity:precarga').length;i++)await new Promise(r=>setTimeout(r,100));
   const m=performance.getEntriesByName('mycity:precarga')[0];return JSON.stringify(m?{...m.detail,esperada:Math.round(performance.now()-t)}:null);})()`,{tiempo:60000}));const t0=await p.evaluar(`(()=>{const c=document.querySelector('.tarjeta.ciudad');if(!c)return null;window.__clic=performance.now();c.click();return 1;})()`);
 if(t0){const r=JSON.parse(await p.evaluar(LEER,{tiempo:90000})||'null');R.entrada=r&&{...r,desdeClic:Math.round(r.lista-(await p.evaluar('window.__clic||0')))};}
 R.errores=[...new Set(p.errores)].slice(0,5);}
catch(e){R.error=String(e?.message||e).split('\n')[0];}
finally{await nav?.cerrar();servidor?.close();servidor?.closeAllConnections?.();rmSync(DIST,{recursive:true,force:true});rmSync(DATOS,{recursive:true,force:true});}
if(JSON_)console.log(JSON.stringify(R,null,1));
else{console.log(`Entrar a Bogotá en producción · compilado en ${R.compilar} s`);
 const linea=(n,x)=>{if(!x)return console.log(`  ${n}: —`);const t=x.tiempos||{},b=x.bajado||{},bj=Object.entries(b).map(([k,o])=>`${k} ${o.n} (${o.red} MB por la red, ${o.MB} MB)`).join(' · ');
  console.log(`  ${n}: lista a los ${(x.lista/1000).toFixed(2)} s${x.desdeClic!=null?` (${(x.desdeClic/1000).toFixed(2)} s desde el clic en la ciudad)`:''} · página ${x.html} ms · plano ${t.plano} ms (${t.planoOrigen||'?'}) · modelos ${t.centro} ms · armar el mundo ${t.armarMundo} ms`);
  console.log(`     ${JSON.stringify(t.mundo||{})}`);console.log(`     bajó: ${bj}`);};
 if(R.precarga)console.log(`  la entrada preparó la ciudad en ${(R.precarga.lista/1000).toFixed(1)} s (modelos ${R.precarga.modelos} ms, plano ${R.precarga.plano} ms, ${R.precarga.casas} casas —${R.precarga.casasNuevas} planos nuevos— a los ${R.precarga.casasListas} ms)`);
 linea('fría',R.fria);linea('tibia',R.tibia);linea('por la entrada',R.entrada);if(R.error)console.log('se cortó: '+R.error);if(R.errores?.length)console.log('errores: '+R.errores.join(' | '));}
process.exit(R.error?1:0);
