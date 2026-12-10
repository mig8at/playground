// El gancho de resolución de Node para la caché de ciudades (registrar-cache.mjs lo registra): un import de src/engine/blueprint.js hecho
// desde harness/pruebas —menos desde plano-cache.mjs mismo— se resuelve a plano-cache.mjs, que lo reexporta todo con generateBlueprint
// guardado en disco.
const PRUEBAS=new URL('./',import.meta.url).href,CACHE=new URL('./plano-cache.mjs',import.meta.url).href;
export async function resolve(especificador,contexto,siguiente){const r=await siguiente(especificador,contexto);
 if(process.env.PLANO_CACHE!=='0'&&r.url.endsWith('/src/engine/blueprint.js')&&contexto.parentURL?.startsWith(PRUEBAS)&&contexto.parentURL!==CACHE)return {...r,url:CACHE,shortCircuit:true};
 return r;}
