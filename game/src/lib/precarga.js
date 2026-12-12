/* LA CIUDAD, PREPARADA DESDE LA ENTRADA (2026-12-12, Miguel: «que cada vez que uno entre a un mapa sea súper rápido»). Mientras la persona
   mira el título, arma su personaje y elige el país y la ciudad pasan varios segundos sin nada que hacer; en ellos se adelanta lo que la
   ciudad (views/DemoView.vue) necesita y no depende de su escena, y queda en memoria —la app es una sola página: al entrar a la ciudad se
   reusa—:
    · los MODELOS (edificios, plantas, muebles, animales…): cada cargador guarda su promesa (nature3d.js, downtown3d.js…), y la ciudad pide
      la misma —medido en producción, ~1 s de cada carga—;
    · el PLANO de la ciudad (mapasGuardados.js planoDe: del servidor, o de IndexedDB si ya está esa versión);
    · los PLANOS DE LAS CASAS del monte (engine/vivienda.js planHouse, ~0,7 s): los guardados en IndexedDB y, los que falten, armados de a
      poco cuando el navegador está libre, y guardados.
   Los módulos del 3D se piden con import(): la entrada no los espera para mostrarse.
   precargarCiudad(lugar) → promesa (una por ciudad); precarga.estado: lo hecho, para mirarlo desde la consola o una prueba. */
import {planoDe,leerPlanesCasas,guardarPlanesCasas} from './mapasGuardados.js';

export const precarga={estado:{}};
const hechas=new Map();
const libre=()=>new Promise(r=>(window.requestIdleCallback||(f=>setTimeout(f,16)))(()=>r(),{timeout:500}));
// (QUIETA —2026-12-12—: cada paso de la ciudad congela la pantalla de 30 a 700 ms; no se arranca uno mientras la persona está haciendo algo
//  —arrastrando para girar el personaje, tecleando su nombre, con la rueda—, sino cuando lleva QUIETA ms sin hacerlo. Pasar el ratón por
//  encima no cuenta. Si entra a la ciudad antes, lo que falta se arma allá de seguido —tomarArmado—)
const QUIETA=700;let ultimo=-1e9;
if(typeof window!=='undefined'){const toca=()=>{ultimo=performance.now();};for(const t of ['pointerdown','keydown','wheel','touchmove'])window.addEventListener(t,toca,{passive:true,capture:true});
 window.addEventListener('pointermove',e=>{if(e.buttons)toca();},{passive:true,capture:true});}
async function quieta(){for(;;){const f=QUIETA-(performance.now()-ultimo);if(f<=0)return libre();await new Promise(r=>setTimeout(r,f));}}
const claveDe=a=>`${a.seed}|${a.team}|${a.parks}`;
// (LO ARMADO —views/demo/armado.js—: el plano entregado de la ciudad, el armador a medias y lo que va armando. Uno solo: el de la última ciudad
// que se preparó)
let armado=null;

export function precargarCiudad(c,{parks=true}={}){if(!c)return null;const a={seed:c.semilla,team:c.tamano,parks},k=claveDe(a);
 if(hechas.has(k))return hechas.get(k);const E=precarga.estado[k]={inicio:Math.round(performance.now())},marca=n=>{E[n]=Math.round(performance.now()-E.inicio);};
 const p=(async()=>{
  // (los modelos: todos a la vez, como la ciudad —DemoView.vue onMounted—)
  const modelos=Promise.all([import('./island3d.js').then(m=>m.loadIslandBuildings()),import('./downtown3d.js').then(m=>m.loadDowntown()),
   import('./nature3d.js').then(m=>Promise.all([m.loadPlants(),m.loadNature(),m.loadHouseKit(),m.loadOffice(),m.loadNature2(),m.loadCasa2(),m.loadTienda()])),
   import('./animals3d.js').then(m=>m.loadAnimals())].map(x=>x.catch(()=>null))).then(v=>{marca('modelos');return v;});
  // (el plano, y los planos de las casas ya guardados)
  const r=await planoDe(a);marca('plano');if(!r?.plano){E.error='sin plano';return;}
  const [{planHouse,recordarPlanes,planesRecordados},{entregaCasa,specDeCasa},A]=await Promise.all([import('../engine/vivienda.js'),import('../engine/entrega.js'),import('../views/demo/armado.js')]);
  recordarPlanes(await leerPlanesCasas(a).catch(()=>null));marca('casasGuardadas');
  // (LA CIUDAD ARMADA, un paso por cada rato libre: la calle, la isla, los barrios, las casas, lo del plano —views/demo/armado.js—. Si la
  // persona entra antes, la ciudad toma el armador y termina de seguido: tomarArmado)
  const [buildings,downtown,[plants,nature,furniture,office,nature2,casa2,tienda]=[]]=await modelos;
  const plan=A.entregado(r.plano),M={buildings,downtown,plants,nature,nature2,furniture,office:A.juntarOficina(office,casa2,tienda),casa2,tienda};
  armado={clave:k,plan,r:{...r,plano:plan},g:A.armarCiudad(plan,M),P:null,tomado:false,pasos:{}};const Y=armado;
  for(;;){await quieta();if(Y.tomado||armado!==Y)break;const t=performance.now(),x=Y.g.next();if(x.done){Y.P=x.value;break;}Y.pasos[x.value]=Math.round(performance.now()-t);}
  E.pasos=Y.pasos;marca(Y.tomado?'tomadoAMedias':'armada');
  // (los planos de las casas que la ciudad todavía pide aparte —engine/casas-muros.js, con la casa entregada—, de a poco, y todos guardados)
  const cs=(plan.isla?.casas||[]).filter(x=>x.spec);let n=0;
  for(const x of cs){await libre();planHouse(x.spec);planHouse(entregaCasa(x.spec));planHouse(specDeCasa(x));n++;}
  const P=planesRecordados();E.casas=n;E.casasNuevas=P.nuevos;if(P.nuevos)await guardarPlanesCasas(a,P.planes);marca('casasListas');
  marca('lista');try{performance.mark('mycity:precarga',{detail:{...E}});}catch{}/* (también en producción: harness/pruebas/medir-produccion.mjs) */})().catch(e=>{E.error=String(e?.message||e);});
 hechas.set(k,p);return p;}

// EL PLANO QUE PREPARÓ LA ENTRADA para esa ciudad (el mismo objeto que se armó: así la ciudad puede tomar lo armado), o null si no se
// preparó. Si todavía lo está bajando, espera. → lo mismo que mapasGuardados planoDe ({plano, guardado, origen, bajadas…})
export async function planoDeLaEntrada(a){const k=claveDe(a),p=hechas.get(k);if(!p)return null;
 for(;;){if(armado?.clave===k)return armado.r;if(precarga.estado[k]?.error||precarga.estado[k]?.lista!=null)return null;await new Promise(r=>setTimeout(r,30));}}
// LO ARMADO para ese plano (el mismo objeto): lo que falte se arma ya, de seguido, y se entrega una sola vez. → {world, island, barrios,
// casas, viviendas, planoVista} o null
export function tomarArmado(plan){const Y=armado;if(!Y||Y.plan!==plan||Y.tomado)return null;Y.tomado=true;armado=null;
 try{if(!Y.P){let x;while(!(x=Y.g.next()).done){}Y.P=x.value;}return Y.P;}catch(e){console.warn('lo armado en la entrada:',e);return null;}}
