// LA VERDAD DE LO QUE SE VE (2026-11-24, el cubo y la mesa): lo que de verdad se ve desde un punto, sin el cálculo del juego, para
// compararlo con él. Por punto y altura del ojo, una línea cada `res` grados en los 360° por la grilla de casillas (alturasDe); en cada
// línea, de cerca a lejos, una casilla de edificio se ve si su silueta —su borde de arriba, del lado cercano si es más alta que el ojo,
// del lejano si no— asoma por encima de todo lo de antes en esa línea por más de `roce` (una línea que roza justo dos bordes no cuenta:
// es una franja de ancho cero), y sube el horizonte de la línea. Independiente del horizonte por rumbo de engine/visibles.js
// (visiblesCalleExacta), que es lo que se valida: lo usan harness/pruebas/validar-cubo.mjs y la mesa (views/MesaView.vue). Puro.
import {CELL} from './blueprint.js';

export const VERDAD={res:.05,alcance:270,roce:1e-4};
const tablas=new Map();
const tabla=res=>{let t=tablas.get(res);if(t)return t;const n=Math.round(360/res),c=new Float64Array(n),s=new Float64Array(n);for(let k=0;k<n;k++){const a=k*res*Math.PI/180;c[k]=Math.cos(a);s[k]=Math.sin(a);}tablas.set(res,t={n,c,s});return t;};

// Por lote, las líneas (sus índices: el rumbo es índice × res grados, en el plano x-z) desde donde se ve.
export function verdadDesde(A,px,pz,oy,{res=VERDAD.res,alcance=VERDAD.alcance,roce=VERDAD.roce}={}){const {W,H,lote,alto}=A,{n,c,s}=tabla(res),vis=new Map();
 for(let k=0;k<n;k++){const dx=c[k],dz=s[k];let cx=Math.floor(px/CELL),cz=Math.floor(pz/CELL);const sx=Math.sign(dx),sz=Math.sign(dz),tdx=dx?Math.abs(CELL/dx):1e9,tdz=dz?Math.abs(CELL/dz):1e9;
  let tx=dx?((sx>0?(cx+1)*CELL-px:px-cx*CELL)/Math.abs(dx)):1e9,tz=dz?((sz>0?(cz+1)*CELL-pz:pz-cz*CELL)/Math.abs(dz)):1e9,t0=0,emax=-Infinity;
  for(let m=0;m<200;m++){const t1=Math.min(tx,tz);if(cx<0||cz<0||cx>=W||cz>=H||t0>alcance)break;const i=cz*W+cx,l=lote[i];
   if(l>=0&&t0>0){const h=alto[i],e=h>oy?Math.atan2(h-oy,t0):Math.atan2(h-oy,Math.max(t1,1e-6));if(e>emax+roce){let v=vis.get(l);if(!v)vis.set(l,v=[]);v.push(k);}if(e>emax)emax=e;}
   t0=t1;if(tx<tz){cx+=sx;tx+=tdx;}else{cz+=sz;tz+=tdz;}}}
 return vis;}

// Los lotes que se ven dentro de lo que abarca una cámara: rumbo `base` (radianes, en el plano x-z) y `ancho` a cada lado; estrictamente
// adentro (una línea un poco afuera del borde no cuenta).
export function verdadEnCono(vis,base,ancho,res=VERDAD.res){const n=Math.round(360/res),paso=res*Math.PI/180,k0=Math.round(base/paso),lim=Math.floor(ancho/paso),T=new Set();
 for(const [l,ks] of vis)for(const k of ks){let d=k-k0;d-=Math.round(d/n)*n;if(Math.abs(d)<=lim){T.add(l);break;}}
 return T;}
