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

export function precargarCiudad(c,{parks=true}={}){if(!c)return null;const a={seed:c.semilla,team:c.tamano,parks},k=`${a.seed}|${a.team}|${a.parks}`;
 if(hechas.has(k))return hechas.get(k);const E=precarga.estado[k]={inicio:Math.round(performance.now())},marca=n=>{E[n]=Math.round(performance.now()-E.inicio);};
 const p=(async()=>{
  // (los modelos: todos a la vez, como la ciudad —DemoView.vue onMounted—)
  const modelos=Promise.all([import('./island3d.js').then(m=>m.loadIslandBuildings()),import('./downtown3d.js').then(m=>m.loadDowntown()),
   import('./nature3d.js').then(m=>Promise.all([m.loadPlants(),m.loadNature(),m.loadHouseKit(),m.loadOffice(),m.loadNature2(),m.loadCasa2(),m.loadTienda()])),
   import('./animals3d.js').then(m=>m.loadAnimals())].map(x=>x.catch(()=>null))).then(()=>marca('modelos'));
  // (el plano, y con él los planos de sus casas: los de la ciudad tal como la arma views/demo/carga.js —con la entrega, engine/entrega.js—)
  const casas=(async()=>{const r=await planoDe(a);marca('plano');if(!r?.plano)return;
   const [{planHouse,recordarPlanes,planesRecordados},{entregaDe,entregaCasa,specDeCasa}]=await Promise.all([import('../engine/vivienda.js'),import('../engine/entrega.js')]);
   recordarPlanes(await leerPlanesCasas(a).catch(()=>null));marca('casasGuardadas');
   const cs=(entregaDe(r.plano).isla?.casas||[]).filter(x=>x.spec);let n=0;
   for(const x of cs){await libre();planHouse(x.spec);planHouse(entregaCasa(x.spec));planHouse(specDeCasa(x));n++;/* (las tres recetas: lib/casas3d.js, engine/casas-muros.js y lib/vivienda3d.js) */}
   const P=planesRecordados();E.casas=n;E.casasNuevas=P.nuevos;if(P.nuevos)await guardarPlanesCasas(a,P.planes);marca('casasListas');})().catch(e=>{E.error=String(e?.message||e);});
  await Promise.all([modelos,casas]);marca('lista');try{performance.mark('mycity:precarga',{detail:{...E}});}catch{}/* (también en producción: harness/pruebas/medir-produccion.mjs) */})();
 hechas.set(k,p);return p;}
