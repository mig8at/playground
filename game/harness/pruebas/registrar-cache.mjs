// El gancho de la caché de ciudades (plano-cache.mjs): lo que una prueba de esta carpeta importe de src/engine/blueprint.js le llega con
// caché. Sólo los import que salen de harness/pruebas —el motor se importa entre sí como siempre: una sola copia de blueprint.js—.
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/validar-x.mjs (probar.mjs lo pone solo). PLANO_CACHE=0 lo apaga.
// (module.registerHooks, síncrono, en el mismo hilo; en un node que no lo tenga, module.register con ganchos-cache.mjs)
import * as mod from 'node:module';
const PRUEBAS=new URL('./',import.meta.url).href,CACHE=new URL('./plano-cache.mjs',import.meta.url).href;
const redirigir=(r,contexto)=>process.env.PLANO_CACHE!=='0'&&r.url.endsWith('/src/engine/blueprint.js')&&contexto.parentURL?.startsWith(PRUEBAS)&&contexto.parentURL!==CACHE?{...r,url:CACHE,shortCircuit:true}:r;
if(mod.registerHooks)mod.registerHooks({resolve:(e,contexto,siguiente)=>redirigir(siguiente(e,contexto),contexto)});
else mod.register('./ganchos-cache.mjs',import.meta.url);
