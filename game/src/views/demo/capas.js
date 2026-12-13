// DESARMAR LA CIUDAD POR CAPAS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearCapas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {reactive} from 'vue';
import {inventario,CAPAS} from '../../lib/capas3d.js';

export function crearCapas(X){
// DESARMAR LA CIUDAD (2026-11-26, Miguel: «si digo quitar los árboles, se quiten todos… todo lo de la calle con un solo comando… todos los
// edificios, todas las casas»): quitarCapa('naturaleza:arboles') —o 'calle', 'edificios', 'casas'…: capas3d.js CAPAS— apaga todo lo de esa
// capa y lo de adentro; ponerCapa la vuelve a prender. Lo quitado se vuelve a apagar en cada cuadro (otros —la oclusión, lo hermético—
// prenden y apagan los mismos grupos). __demo.capasCiudad —el inspector del harness la usa— y ?sin=arboles,calle en la dirección.
const capasQuitadas=reactive(new Set());let nodosQuitados=[];
function recalcularQuitadas(){for(const o of nodosQuitados)if(o.userData.quitada){o.visible=true;o.userData.quitada=false;}nodosQuitados=[];
 for(const c of capasQuitadas)X.scene.traverse(o=>{const k=o.userData?.capa;if(!k||!(k===c||k.startsWith(c+':')))return;for(let p=o.parent;p;p=p.parent){const q=p.userData?.capa;if(q&&(q===c||q.startsWith(c+':')))return;}o.visible=false;o.userData.quitada=true;nodosQuitados.push(o);});}
function quitarCapa(c){capasQuitadas.add(c);recalcularQuitadas();}
function ponerCapa(c){for(const q of [...capasQuitadas])if(q===c||q.startsWith(c+':')||c.startsWith(q+':'))capasQuitadas.delete(q);recalcularQuitadas();}
// (el panel de las capas —la tecla K— está en el inspector del harness desde el 2026-12-11 —harness/inspector—; acá queda el mecanismo)
function irAPisos(n){const u=new URL(location.href);if(n>=1)u.searchParams.set('pisos',n);else u.searchParams.delete('pisos');location.href=u.toString();}
// (?sin=arboles,calle: las capas que arrancan quitadas; un nombre corto busca la capa que termina así)
function sinDeLaDireccion(){const q=new URLSearchParams(location.search).get('sin');if(!q)return;for(const n of q.split(',').map(x=>x.trim()).filter(Boolean)){const k=CAPAS[n]?n:Object.keys(CAPAS).find(c=>c.endsWith(':'+n))||n;capasQuitadas.add(k);}recalcularQuitadas();}
let relojCapas=0;
const capasCiudad={lista:CAPAS,get quitadas(){return [...capasQuitadas];},inventario:()=>inventario(X.scene),quitar:quitarCapa,poner:ponerCapa,todas:()=>{capasQuitadas.clear();recalcularQuitadas();},pisos:irAPisos};
 return {sinDeLaDireccion,capasQuitadas,recalcularQuitadas,capasCiudad,get nodosQuitados(){return nodosQuitados;},get relojCapas(){return relojCapas;},set relojCapas(v){relojCapas=v;}};}
