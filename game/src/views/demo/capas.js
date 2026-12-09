// DESARMAR LA CIUDAD POR CAPAS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearCapas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {reactive,ref} from 'vue';
import {inventario,CAPAS} from '../../lib/capas3d.js';

export function crearCapas(X){
// DESARMAR LA CIUDAD (2026-11-26, Miguel: «si digo quitar los árboles, se quiten todos… todo lo de la calle con un solo comando… todos los
// edificios, todas las casas»): quitarCapa('naturaleza:arboles') —o 'calle', 'edificios', 'casas'…: capas3d.js CAPAS— apaga todo lo de esa
// capa y lo de adentro; ponerCapa la vuelve a prender. Lo quitado se vuelve a apagar en cada cuadro (otros —la oclusión, lo hermético—
// prenden y apagan los mismos grupos). __demo.capas, el panel de capas (tecla K) y ?sin=arboles,calle en la dirección.
const capasQuitadas=reactive(new Set());let nodosQuitados=[];
function recalcularQuitadas(){for(const o of nodosQuitados)if(o.userData.quitada){o.visible=true;o.userData.quitada=false;}nodosQuitados=[];
 for(const c of capasQuitadas)X.scene.traverse(o=>{const k=o.userData?.capa;if(!k||!(k===c||k.startsWith(c+':')))return;for(let p=o.parent;p;p=p.parent){const q=p.userData?.capa;if(q&&(q===c||q.startsWith(c+':')))return;}o.visible=false;o.userData.quitada=true;nodosQuitados.push(o);});}
function quitarCapa(c){capasQuitadas.add(c);recalcularQuitadas();}
function ponerCapa(c){for(const q of [...capasQuitadas])if(q===c||q.startsWith(c+':')||c.startsWith(q+':'))capasQuitadas.delete(q);recalcularQuitadas();}
// (el panel: las capas en árbol, con lo que dibuja cada una; y hasta qué piso —recarga con ?pisos=N—)
const verCapas=ref(false),filasCapas=ref([]),pisosCiudad=ref(+(new URLSearchParams(location.search).get('pisos')||0));
function refrescarCapas(){const inv=new Map(inventario(X.scene).map(e=>[e.capa,e]));const filas=[];
 for(const [k,t] of Object.entries(CAPAS)){const hijos=[...inv.values()].filter(e=>e.capa===k||e.capa.startsWith(k+':'));const mallas=hijos.reduce((a,e)=>a+e.mallas,0),tri=hijos.reduce((a,e)=>a+e.tri,0);if(!mallas)continue;
  filas.push({k,t,nivel:k.split(':').length-1,mallas,tri,quitada:[...capasQuitadas].some(q=>k===q||k.startsWith(q+':'))});}
 const sin=inv.get('sin capa');if(sin)filas.push({k:'sin capa',t:'Lo que no tiene capa (quedaría flotando)',nivel:0,mallas:sin.mallas,tri:sin.tri,quitada:false,mal:true});filasCapas.value=filas;}
function alternarCapa(k){if([...capasQuitadas].some(q=>k===q||k.startsWith(q+':')))ponerCapa(k);else quitarCapa(k);refrescarCapas();}
function irAPisos(n){const u=new URL(location.href);if(n>=1)u.searchParams.set('pisos',n);else u.searchParams.delete('pisos');location.href=u.toString();}
// (?sin=arboles,calle: las capas que arrancan quitadas; un nombre corto busca la capa que termina así)
function sinDeLaDireccion(){const q=new URLSearchParams(location.search).get('sin');if(!q)return;for(const n of q.split(',').map(x=>x.trim()).filter(Boolean)){const k=CAPAS[n]?n:Object.keys(CAPAS).find(c=>c.endsWith(':'+n))||n;capasQuitadas.add(k);}recalcularQuitadas();}
let relojCapas=0;
const capasCiudad={lista:CAPAS,get quitadas(){return [...capasQuitadas];},inventario:()=>inventario(X.scene),quitar:quitarCapa,poner:ponerCapa,todas:()=>{capasQuitadas.clear();recalcularQuitadas();},pisos:irAPisos};
 return {sinDeLaDireccion,capasQuitadas,recalcularQuitadas,verCapas,refrescarCapas,capasCiudad,filasCapas,pisosCiudad,alternarCapa,irAPisos,get nodosQuitados(){return nodosQuitados;},get relojCapas(){return relojCapas;},set relojCapas(v){relojCapas=v;}};}
