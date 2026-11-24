// LA LUZ JUSTA (2026-11-24, Miguel: «trabajemos a nivel de maqueta, tratando de dejar más espacio para el pixel art sin perder
// la buena iluminación de interiores… paredes libres útiles»).
//
// El plano pone una ventana en cada módulo de 2 m de fachada que da a un cuarto. Con los departamentos abiertos (duplex.js
// abrirDepartamentos: un solo espacio) eso es más vidrio del que hace falta —medido en la ciudad 1: la mediana, 1,49 veces la
// norma; el 10 % de arriba, más de 3 veces— y menos muro donde pintar. Esto deja, en cada departamento, el vidrio que pide la
// norma (MINIMO.luz de su piso), por LUZ.margen:
//   · la luz llega a todo el espacio: cada zona habitable que tenía ventana queda a LUZ.alcance m o menos de una que se queda
//     (de ella o de la zona vecina: en la planta abierta no hay tabique entre las dos); si no, se queda la más cercana a su medio;
//   · lo que falta se completa con las ventanas VECINAS de las que ya quedan (a un módulo, en la misma fachada): así las
//     ventanas quedan en grupos y el muro libre queda en tramos largos y seguidos —para pintar y para amoblar—;
//   · las demás se van del plano: su módulo pasa a muro (fachada-piezas.js) y se vuelve paño pintable (fachada-medida.js).
// El ventanal de la escalera (w.escalera) es común: no se toca. Puro y determinista.
import {cuartoDeVentana} from './cortinas.js';
import {VIDRIO,MINIMO,VIDRIO_ENTERO} from './medidas.js';

// (ventanal: 2026-11-24, Miguel eligió «ventanales más grandes» para liberar más muro: las ventanas de un departamento son
// ventanales —fachada-piezas.js VENTANAL, 1,5 × 1,8 m de vidrio: 2,7 m², el 45 % del módulo, lo más que deja VIDRIO_VIVIENDA—
// en vez de la de su fachada —1,99 m² la más grande—; con el mismo vidrio, menos ventanas). APAGADO: medido en la ciudad 1, con
// margen 1,3 deja 983 ventanas en vez de 1.060, pero cada ventanal ocupa más muro —1,5 m de vidrio y su marco contra 0,99— y
// la pared pintable de afuera BAJA de 9.589 a 9.012 m² (con margen 1: de 10.044 a 9.276). Además, muchos departamentos tienen
// poco frente para su fondo y piden todas sus ventanas igual (84 m² piden 13,7 m² de vidrio: 6 ventanales))
// (margen: 1, la norma justa —2026-11-24, Miguel: «sí, margen 1,0»—; con 1,3, 1.060 ventanas y 9.589 m² pintables afuera; con 1,
// 922 y 10.044 m², medido en la ciudad 1)
export const LUZ={margen:1,vecina:2.3,alcance:4,ventanal:false};
const HABITABLE=new Set(['sala','comedor','dormitorio','estudio','sala_cocina','cocina','cocineta','entrepiso']);

// El vidrio de una ventana del plano (m²): la pieza que decide la fachada —la de la planta baja y el primer piso, ventana1, si
// el vano es ancho—, como lo mide validar-fachada-uso.
export function vidrioDe(L,lv,w){const fa=L.fachada||{},len=Math.hypot(w.x1-w.x0,w.y1-w.y0);return VIDRIO.ventana[w.pieza||(lv.level<=1&&len>=1?fa.ventana1:fa.ventana)]??0;}

// ¿Cabe un ventanal en la ventana o de la unidad qs? Su vano con el marco ocupa VENTANAL_MEDIO a cada lado del centro; ningún muro que
// llegue a la fachada —la esquina del edificio, un tabique, el núcleo, el pasillo, otro departamento— puede quedar más cerca que eso más
// medio muro. Las zonas abiertas de la misma unidad no cuentan: entre ellas no hay muro. (2026-11-24: sin esto, en el módulo de la
// esquina el ventanal se montaba sobre el muro de costado —validar-fachada-piezas—)
// (medio muro: un tabique, 7 cm —12 de espesor—, cabe un ventanal centrado en su módulo de 2 m; contra la esquina del edificio, el muro de
// fachada de 25 cm entero, y en el módulo de la esquina no cabe)
export const VENTANAL_MEDIO=.91,MEDIO_MURO={tabique:.07,fachada:.25};
export function cabeVentanal(L,lv,o,qs){const c=o.c,m=(c.u+c.v)/2,linea=c.at,cerca=(t,e)=>Math.abs(t-m)<VENTANAL_MEDIO+e-1e-6;
 const rs=[...(L.parts||[]).map(p=>({x:p.x,y:p.y,w:p.w,h:p.h,e:MEDIO_MURO.fachada})),...[...lv.rooms.filter(q=>!(qs.includes(q)&&q.abierto)),...(lv.corridor||[]),...(lv.core?[lv.core]:[])].map(r=>({...r,e:MEDIO_MURO.tabique}))];
 for(const r of rs){if(r.x==null||r.w==null)continue;const toca=c.h?(Math.abs(r.y-linea)<.3||Math.abs(r.y+r.h-linea)<.3):(Math.abs(r.x-linea)<.3||Math.abs(r.x+r.w-linea)<.3);if(!toca)continue;
  for(const t of c.h?[r.x,r.x+r.w]:[r.y,r.y+r.h])if(cerca(t,r.e))return false;}
 return true;}

export function luzJusta(bp){let antes=0,despues=0,unidades=0;
 // (antes de elegir, todo ventanal de un departamento o de la escalera que no cabe —el del piso de abajo de un dúplex, engine/duplex.js; el de la
 // escalera— pasa a la de piedra clave: el vano no se monta sobre un muro)
 let achicados=0;
 for(const L of bp.lots)for(const lv of L.levels||[])for(const w of lv.windows){if(w.pieza!=='ventanal')continue;const h=Math.abs(w.y0-w.y1)<1e-3,u=Math.min(h?w.x0:w.y0,h?w.x1:w.y1),v=Math.max(h?w.x0:w.y0,h?w.x1:w.y1);
  const c=cuartoDeVentana(lv,w)||{h,at:h?w.y0:w.x0,u,v};if(c.q?.unit==null&&!w.escalera)continue;/* (sólo los de un departamento y los de la escalera: el ventanal de una casa o un hotel lo elige el generador con sus reglas) */const qs=c.q?.unit!=null?lv.rooms.filter(q=>q.unit===c.q.unit):[];if(!cabeVentanal(L,lv,{w,c},qs)){w.pieza='clave';achicados++;}}
 for(const L of bp.lots)for(const lv of L.levels||[])for(const u of lv.units||[]){const qs=lv.rooms.filter(q=>q.unit===u.n);if(!qs.length||!qs.every(q=>q.abierto||qs.length===1))continue;
  const mias=lv.windows.map((w,i)=>({w,i,c:cuartoDeVentana(lv,w)})).filter(o=>!o.w.escalera&&o.c&&qs.includes(o.c.q));if(!mias.length)continue;unidades++;antes+=mias.length;
  if(LUZ.ventanal)for(const o of mias)if(!o.w.shop&&cabeVentanal(L,lv,o,qs))o.w.pieza='ventanal';
  // (donde se vive no hay vidrio entero —FACHADAS.md A2—, tampoco en los departamentos de un edificio de comercio, que la regla de
  // blueprint —por tipo de edificio— no alcanzaba: esa ventana pasa a ventanal, con antepecho. 2026-11-24, Miguel: «normalmente el
  // piso hace que las ventanas estén más alejadas del piso»)
  for(const o of mias){if(o.w.shop)continue;const fa=L.fachada||{},len=Math.hypot(o.w.x1-o.w.x0,o.w.y1-o.w.y0),k=o.w.pieza||(lv.level<=1&&len>=1?fa.ventana1:fa.ventana);if(VIDRIO_ENTERO.has(k))o.w.pieza=cabeVentanal(L,lv,o,qs)?'ventanal':'clave';}/* (si el ventanal no cabe, la de piedra clave: 1,99 m², con antepecho) */
  // (si ni con todas sus ventanas llega a la norma, pasan a ventanal —2,7 m², con antepecho: lo más que deja VIDRIO_VIVIENDA—,
  // de a una, hasta llegar: medido, en la ciudad 2 un departamento de 56 m² con tres ventanas de 1,99 m² se quedaba en 5,97 de 7)
  {const pideN=qs.reduce((a,q)=>a+q.w*q.h,0)*MINIMO.luz;let tot=mias.reduce((a,o)=>a+vidrioDe(L,lv,o.w),0);
   for(const o of mias){if(tot>=pideN-1e-9)break;if(o.w.shop||o.w.pieza==='ventanal'||!cabeVentanal(L,lv,o,qs))continue;const antes=vidrioDe(L,lv,o.w);o.w.pieza='ventanal';tot+=vidrioDe(L,lv,o.w)-antes;}}
  const area=qs.reduce((a,q)=>a+q.w*q.h,0),pide=area*MINIMO.luz*LUZ.margen,g=o=>vidrioDe(L,lv,o.w),centro=o=>[(o.w.x0+o.w.x1)/2,(o.w.y0+o.w.y1)/2];
  const quedan=new Set();let vidrio=0;const pon=o=>{if(quedan.has(o))return;quedan.add(o);vidrio+=g(o);};
  // (el alcance: de la zona más grande a la más chica, si ninguna de las que quedan está a LUZ.alcance de su ventana más cercana a su
  // medio, ésa se queda)
  for(const q of [...qs].sort((a,b)=>b.w*b.h-a.w*a.h||a.id-b.id)){if(!HABITABLE.has(q.type))continue;const deQ=mias.filter(o=>o.c.q===q);if(!deQ.length)continue;
   const m=[q.x+q.w/2,q.y+q.h/2];if(deQ.some(o=>[...quedan].some(k=>{const [ax,az]=centro(o),[bx,bz]=centro(k);return Math.hypot(ax-bx,az-bz)<=LUZ.alcance;})))continue;pon(deQ.reduce((b,o)=>{const [x,z]=centro(o),[bx,bz]=centro(b);return Math.hypot(x-m[0],z-m[1])<Math.hypot(bx-m[0],bz-m[1])?o:b;}));}
  // (lo que falta, con las vecinas de las que quedan: en la misma línea de fachada y a un módulo; si ninguna es vecina, la más
  // cercana a alguna de las que quedan)
  const misma=(a,b)=>a.c.h===b.c.h&&Math.abs(a.c.at-b.c.at)<.05,dist=(a,b)=>{const [ax,az]=centro(a),[bx,bz]=centro(b);return Math.hypot(ax-bx,az-bz);};
  while(vidrio<pide-1e-9&&quedan.size<mias.length){const resto=mias.filter(o=>!quedan.has(o));
   const vec=resto.filter(o=>[...quedan].some(k=>misma(o,k)&&dist(o,k)<LUZ.vecina));
   const lista=vec.length?vec:resto,mejor=lista.reduce((b,o)=>{const d=Math.min(...[...quedan].map(k=>dist(o,k)),1e9),db=Math.min(...[...quedan].map(k=>dist(b,k)),1e9);return d<db-1e-9||Math.abs(d-db)<1e-9&&o.i<b.i?o:b;});
   pon(mejor);}
  const fuera=new Set(mias.filter(o=>!quedan.has(o)).map(o=>o.i));lv.windows=lv.windows.filter((w,i)=>!fuera.has(i));despues+=quedan.size;}
 return {unidades,antes,despues,achicados};}
