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
// (2026-11-24, validar-cuartos: el ángulo de cada línea contra el borde exacto; antes el centro se redondeaba a la línea más cercana y el
// cono se corría hasta media línea —0,025°— más allá de su borde)
export function verdadEnCono(vis,base,ancho,res=VERDAD.res){const paso=res*Math.PI/180,T=new Set();
 for(const [l,ks] of vis)for(const k of ks){let d=k*paso-base;d-=Math.round(d/(2*Math.PI))*2*Math.PI;if(Math.abs(d)<=ancho){T.add(l);break;}}
 return T;}

// DESDE ADENTRO (2026-11-24, Miguel: «la observación desde dentro de una caja con orificios —puertas o ventanas—… girar la cámara por dentro
// y ver cómo se activan otras cajas por fuera al salir el haz de luz por las ventanas»): la misma verdad, desde un punto adentro del lote L
// en su piso `nivel`. Cada línea anda por las casillas del propio lote y, donde sale de él, sigue sólo si cruza una abertura de ese piso:
// una ventana abierta (`abiertas`: sus índices en lv.windows; sin él, todas) o una puerta de calle; y sólo entre las elevaciones de su hueco
// —del antepecho al dintel, HUECO—. Desde ahí, el horizonte de siempre, dentro de ese hueco.
export const HUECO={ventana:[.9,2.4],puerta:[0,2.2]};
export function aberturasDePiso(L,nivel,abiertas=null){const lv=L?.levels?.[nivel];if(!lv)return [];const y0=nivel*3,out=[];
 const de=(s,[a,b],tipo,i)=>{const h=Math.abs(s.y0-s.y1)<1e-6;out.push({h,at:h?s.y0:s.x0,a0:h?Math.min(s.x0,s.x1):Math.min(s.y0,s.y1),a1:h?Math.max(s.x0,s.x1):Math.max(s.y0,s.y1),y0:y0+a,y1:y0+b,tipo,i});};
 (lv.windows||[]).forEach((w,i)=>{if(!abiertas||abiertas.has(i))de(w,HUECO.ventana,'ventana',i);});
 (lv.doors||[]).filter(d=>d.street).forEach((d,i)=>de(d,HUECO.puerta,'puerta',i));
 return out;}
export function verdadDesdeAdentro(A,L,nivel,px,pz,oy,{abiertas=null,res=VERDAD.res,alcance=VERDAD.alcance,roce=VERDAD.roce}={}){const {W,H,lote,alto}=A,{n,c,s}=tabla(res),vis=new Map(),propio=L.id,abs=aberturasDePiso(L,nivel,abiertas);
 for(let k=0;k<n;k++){const dx=c[k],dz=s[k];let cx=Math.floor(px/CELL),cz=Math.floor(pz/CELL);const sx=Math.sign(dx),sz=Math.sign(dz),tdx=dx?Math.abs(CELL/dx):1e9,tdz=dz?Math.abs(CELL/dz):1e9;
  let tx=dx?((sx>0?(cx+1)*CELL-px:px-cx*CELL)/Math.abs(dx)):1e9,tz=dz?((sz>0?(cz+1)*CELL-pz:pz-cz*CELL)/Math.abs(dz)):1e9,t0=0,emax=-Infinity,eTope=Infinity,afuera=false,cruzaX=false;
  for(let m=0;m<200;m++){const t1=Math.min(tx,tz);if(cx<0||cz<0||cx>=W||cz>=H||t0>alcance)break;const i=cz*W+cx,l=lote[i];
   if(!afuera){if(l===propio){/* (adentro del propio lote) */}
    else{// (sale del lote: ¿por una abertura?) — cruzaX: el borde que cruzó es una línea x = constante
     const qx=px+dx*t0,qz=pz+dz*t0,o=abs.find(a=>a.h?(!cruzaX&&Math.abs(a.at-qz)<.05&&qx>=a.a0-1e-6&&qx<=a.a1+1e-6):(cruzaX&&Math.abs(a.at-qx)<.05&&qz>=a.a0-1e-6&&qz<=a.a1+1e-6));
     if(!o||t0<=0)break;afuera=true;emax=Math.atan2(o.y0-oy,t0);eTope=Math.atan2(o.y1-oy,t0);}}
   if(afuera&&l>=0&&l!==propio){const h=alto[i],e=h>oy?Math.atan2(h-oy,t0):Math.atan2(h-oy,Math.max(t1,1e-6));if(emax<eTope&&e>emax+roce){let v=vis.get(l);if(!v)vis.set(l,v=[]);v.push(k);}if(e>emax)emax=e;if(emax>=eTope)break;}
   t0=t1;if(tx<tz){cx+=sx;tx+=tdx;cruzaX=true;}else{cz+=sz;tz+=tdz;cruzaX=false;}}}
 return vis;}

// UN PUNTO (2026-11-24, la mesa con carros, gente, árboles y postes: «ver que eso también lo omita, para no cargarlo»): ¿se ve desde (px, oy,
// pz) la punta (x, h, z) de un objeto? La línea de la cámara a la punta, casilla por casilla: si en alguna casilla de edificio —salvo la de
// `salvo`— pasa por debajo de su alto, la tapa.
export function seVePunto(A,px,pz,oy,x,z,h,salvo=-1){const {W,H,lote,alto}=A,dx=x-px,dz=z-pz,d=Math.hypot(dx,dz);if(d<1e-6)return true;const ux=dx/d,uz=dz/d,dy=(h-oy)/d;
 let cx=Math.floor(px/CELL),cz=Math.floor(pz/CELL);const sx=Math.sign(ux),sz=Math.sign(uz),tdx=ux?Math.abs(CELL/ux):1e9,tdz=uz?Math.abs(CELL/uz):1e9;
 let tx=ux?((sx>0?(cx+1)*CELL-px:px-cx*CELL)/Math.abs(ux)):1e9,tz=uz?((sz>0?(cz+1)*CELL-pz:pz-cz*CELL)/Math.abs(uz)):1e9,t0=0;
 for(let m=0;m<400&&t0<d;m++){const t1=Math.min(tx,tz,d);if(cx>=0&&cz>=0&&cx<W&&cz<H){const i=cz*W+cx,l=lote[i];if(l>=0&&l!==salvo&&Math.min(oy+dy*t0,oy+dy*t1)<alto[i])return false;}
  t0=t1;if(tx<tz){cx+=sx;tx+=tdx;}else{cz+=sz;tz+=tdz;}}
 return true;}

// DESDE ADENTRO, CON LAS PAREDES DE LOS CUARTOS (2026-11-24, «primero el recorte»): como verdadDesdeAdentro, pero adentro del lote la línea
// anda de celda en celda —cuartos, pasillos, núcleo: engine/cuartos-visibles.js— y sólo pasa por sus huecos (puertas abiertas, ventanas
// abiertas); sale a la calle sólo por un hueco que da afuera, y desde ahí sigue con el horizonte de siempre entre el antepecho y el
// dintel de ese hueco (HUECO). `celdas` y `huecos`: los de cuartos-visibles para ese piso, con el estado de puertas y ventanas.
export function verdadDesdeCuartos(A,L,nivel,px,pz,oy,{celdas,huecos,res=VERDAD.res,alcance=VERDAD.alcance,roce=VERDAD.roce}={}){const {W,H,lote,alto}=A,{n,c,s}=tabla(res),vis=new Map(),propio=L.id,y0=nivel*3,EPS=1e-6;
 const dentro=(q,x,z)=>x>q.x0-EPS&&x<q.x1+EPS&&z>q.z0-EPS&&z<q.z1+EPS;let k0=-1;for(const q of celdas)if(dentro(q,px,pz)){k0=q.i;break;}if(k0<0)return vis;
 const enHueco=(k,x,z)=>{for(const h of huecos){if(h.a!==k&&h.b!==k)continue;const L2=Math.hypot(h.x1-h.x0,h.z1-h.z0);if(L2<EPS)continue;const cr=Math.abs((h.x1-h.x0)*(z-h.z0)-(h.z1-h.z0)*(x-h.x0))/L2,t=((x-h.x0)*(h.x1-h.x0)+(z-h.z0)*(h.z1-h.z0))/(L2*L2);if(cr<1e-6&&t>1e-9&&t<1-1e-9)return h;}return null;};
 for(let r=0;r<n;r++){const dx=c[r],dz=s[r];let k=k0,te=0,sal=null;
  for(let m=0;m<60;m++){const q=celdas[k],tx=dx?Math.max((q.x0-px)/dx,(q.x1-px)/dx):Infinity,tz=dz?Math.max((q.z0-pz)/dz,(q.z1-pz)/dz):Infinity;te=Math.min(tx,tz);const h=enHueco(k,px+dx*te,pz+dz*te);if(!h)break;const o=h.a===k?h.b:h.a;if(o===-1){sal=h;break;}k=o;}
  if(!sal||sal.tipo==='abierto')continue;const [b0,b1]=sal.tipo==='ventana'?HUECO.ventana:HUECO.puerta;let emax=Math.atan2(y0+b0-oy,te),eTope=Math.atan2(y0+b1-oy,te);
  // (desde el hueco, por la grilla de la ciudad: lo del propio lote ni tapa ni se mira)
  let cx=Math.floor((px+dx*(te+1e-4))/CELL),cz=Math.floor((pz+dz*(te+1e-4))/CELL);const sx=Math.sign(dx),sz=Math.sign(dz),tdx=dx?Math.abs(CELL/dx):1e9,tdz=dz?Math.abs(CELL/dz):1e9;
  let tx=dx?((sx>0?(cx+1)*CELL-px:px-cx*CELL)/Math.abs(dx)):1e9,tz=dz?((sz>0?(cz+1)*CELL-pz:pz-cz*CELL)/Math.abs(dz)):1e9,t0=te;
  for(let m=0;m<200;m++){const t1=Math.min(tx,tz);if(cx<0||cz<0||cx>=W||cz>=H||t0>alcance)break;const i=cz*W+cx,l=lote[i];
   if(l>=0&&l!==propio){const hh=alto[i],e=hh>oy?Math.atan2(hh-oy,t0):Math.atan2(hh-oy,Math.max(t1,1e-6));if(emax<eTope&&e>emax+roce){let v=vis.get(l);if(!v)vis.set(l,v=[]);v.push(r);}if(e>emax)emax=e;if(emax>=eTope)break;}
   t0=t1;if(tx<tz){cx+=sx;tx+=tdx;}else{cz+=sz;tz+=tdz;}}}
 return vis;}
