// ======== Qué se puede ver desde adentro (2026-10-16, Miguel: «sólo dibujar lo que se ve, empezando por el caso de
// adentro») ========
// visiblesDesde(bp, lote, nivel): los lotes (y sus manzanas) que se pueden ver estando en ese piso de ese edificio. Desde
// adentro, lo de afuera sólo se ve por una abertura —ventana, vidriera, puerta de calle—: se tiran rayos desde puntos de
// cada abertura del piso hacia todo el medio espacio de afuera (si se ve por la abertura desde algún punto del cuarto,
// se ve desde algún punto de la abertura en esa dirección: así la lista es más grande que lo necesario, nunca más chica),
// y cada rayo recorre la grilla hasta el primer edificio que lo tapa —su lote se ve—, o sube más que todo, o se va del
// mapa. Las alturas que tapan, las mínimas (los pisos por 3 m, sin mansarda ni escalinata): tapan de menos, se ve de más.
// El propio lote, siempre. Se cachea por (lote, nivel). Lo comprueba validar-visibles con rayos al azar desde adentro.
import {aberturasDePiso} from './verdad-visibles.js';
import {CELL} from './veredas.js';
import {ALTURA} from './medidas.js';
export const VISIBLES={azimut:3,elevacion:[-50,60,6],ojos:[.2,1,1.8,2.6],puntos:4,alcance:420,techo:60,fino:.75,arbol:18,vecinos:true};
// (celdas: además de los lotes, las casillas de 6 m por donde pasa algún rayo por debajo de VISIBLES.arbol —lo más alto
// de un árbol—: los árboles, faroles y bancas de ahí se ven)

const cache=new WeakMap();
export function alturasDe(bp){if(cache.has(bp))return cache.get(bp);const {W,H}=bp.map,lote=new Int32Array(W*H).fill(-1),alto=new Float32Array(W*H);
 for(const L of bp.lots)for(const p of L.parts||[])for(let y=p.y/CELL;y<(p.y+p.h)/CELL-1e-6;y++)for(let x=p.x/CELL;x<(p.x+p.w)/CELL-1e-6;x++){const i=Math.floor(y)*W+Math.floor(x);lote[i]=L.id;alto[i]=(L.levels?.length||L.floors||1)*ALTURA.piso;}
 const r={W,H,lote,alto,pvs:new Map()};cache.set(bp,r);return r;}
// Un rayo desde (x, y, z) hacia (dx, dy, dz), unitario: el lote que lo tapa primero (o −1). Recorre la grilla de 6 m
// casilla por casilla (DDA) y en cada una mira la altura más baja del rayo adentro.
rayo.celdas=[];
// (baja: cuánto menos sube —en m por m— la línea con que se cuentan las casillas bajo los árboles; 0, la del rayo: lo usa el abanico en el borde
// de un techo —abanico parteE—)
export function rayo(A,x,y,z,dx,dy,dz,salvo=-1,alcance=VISIBLES.alcance,baja=0){const {W,H,lote,alto}=A;rayo.celdas.length=0;
 // (2026-11-23: si arranca fuera de la grilla —la cámara en el monte o en la playa, mirando la ciudad—, avanza hasta donde
 // entra; antes devolvía «nada» en el primer paso y desde afuera no se veía ningún lote)
 let t00=0;if(x<0||z<0||x>=W*CELL||z>=H*CELL){let t0=0,t1=alcance;
  for(const [p,d,L] of [[x,dx,W*CELL],[z,dz,H*CELL]]){if(Math.abs(d)<1e-12){if(p<0||p>=L)return -1;continue;}let a=(0-p)/d,b=(L-p)/d;if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);}
  if(t0>=t1)return -1;t00=t0+1e-6;x+=dx*t00;y+=dy*t00;z+=dz*t00;alcance-=t00;if(y>VISIBLES.techo&&dy>=0)return -1;}
 const r=rayoAdentro(A,x,y,z,dx,dy,dz,salvo,alcance,W,H,lote,alto,baja);if(r>=0)rayo.t+=t00;return r;}
function rayoAdentro(A,x,y,z,dx,dy,dz,salvo,alcance,W,H,lote,alto,baja=0){const dyA=dy-baja;let cx=Math.min(W-1,Math.max(0,Math.floor(x/CELL))),cz=Math.min(H-1,Math.max(0,Math.floor(z/CELL)));
 const sx=Math.sign(dx),sz=Math.sign(dz),tdx=dx?Math.abs(CELL/dx):1e9,tdz=dz?Math.abs(CELL/dz):1e9;let tx=dx?((sx>0?(cx+1)*CELL-x:x-cx*CELL)/Math.abs(dx)):1e9,tz=dz?((sz>0?(cz+1)*CELL-z:z-cz*CELL)/Math.abs(dz)):1e9,t0=0;
 for(let n=0;n<400;n++){const t1=Math.min(tx,tz,alcance);if(cx<0||cz<0||cx>=W||cz>=H)return -1;const i=cz*W+cx,l=lote[i];if(Math.min(y+dyA*t0,y+dyA*t1)<VISIBLES.arbol)rayo.celdas.push(i);
  if(l>=0&&l!==salvo){const ymin=Math.min(y+dy*t0,y+dy*t1);if(ymin<alto[i]){rayo.t=t0;rayo.x=x+dx*t0;rayo.z=z+dz*t0;return l;}}
  if(y+dy*t1>VISIBLES.techo&&dy>0||t1>=alcance)return -1;t0=t1;if(tx<tz){cx+=sx;tx+=tdx;}else{cz+=sz;tz+=tdz;}}
 return -1;}
// Las aberturas de un piso: [x0,z0,x1,z1, nx,nz (hacia afuera)]
// (abierta(wi): si la ventana wi del piso está abierta; sin ella, todas. Las puertas de calle cuentan siempre)
export function aberturasDe(L,lv,abierta=null){const out=[],dentro=(x,z)=>(L.parts||[]).some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h);
 for(const s of [...(lv.windows||[]).filter((w,wi)=>!abierta||abierta(wi)),...(lv.doors||[]).filter(d=>d.street)]){const h=Math.abs(s.y1-s.y0)<1e-6,mx=(s.x0+s.x1)/2,mz=(s.y0+s.y1)/2;
  const nx=h?0:(dentro(mx+.3,mz)?-1:1),nz=h?(dentro(mx,mz+.3)?-1:1):0;out.push([s.x0,s.y0,s.x1,s.y1,nx,nz]);}
 return out;}
// LO DE AFUERA DE LA GRILLA, DESDE ADENTRO (2026-11-24, el recorrido de render: en el lote 11, piso 1, mirando a la ventana se
// dibujaban 979 mil triángulos —las plantas, las casas y viviendas del monte, la isla— porque al entrar se soltaba la oclusión de
// lo de afuera: la de la calle tira los rayos desde la cámara y el propio edificio los tapaba todos). Los rayos de las aberturas
// que no pegan en ningún lote —salen de la grilla o pasan por encima de los techos— marcan su rumbo, en FUERA_ADENTRO.bins
// sectores, con la elevación más baja a la que ese rumbo ya está libre (más abajo lo tapan los edificios). Lo de afuera se ve si,
// en su rumbo desde el edificio —con su ancho de margen—, su punta queda por encima de esa elevación (holgura: FUERA_ADENTRO.holgura
// grados). Medido primero sólo por rumbo: los rayos que suben por encima de los techos dejaban libre casi todo y no cambió nada.
export const FUERA_ADENTRO={bins:180,margen:6,holgura:3};
const binDe=a=>{const B=FUERA_ADENTRO.bins,t=a/(2*Math.PI);return ((Math.floor((t-Math.floor(t))*B))%B+B)%B;};
function fueraDesdeLibres(L,libres,ojo){const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,
 R=Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs))/2+FUERA_ADENTRO.margen,B=FUERA_ADENTRO.bins;
 const hol=FUERA_ADENTRO.holgura*Math.PI/180;
 return (x,z,alto=10)=>{const dx=x-cx,dz=z-cz,d=Math.hypot(dx,dz);if(d<R)return true;const a=Math.atan2(dz,dx),h=Math.atan2(R,d),n=Math.ceil(h/(2*Math.PI)*B)+1,b=binDe(a),e=Math.atan2(alto-ojo,d)+hol;
  for(let k=-n;k<=n;k++)if(libres[((b+k)%B+B)%B]<=e)return true;return false;};}
// (abiertas: las ventanas abiertas de ese piso, por su índice —un Set—; sin él, todas. 2026-11-24, el recorrido de render: la
// ventana cerrada es opaca —la película, downtown3d VIDRIO.cerrada— y no deja ver nada, pero el cálculo las contaba a todas: con
// todo cerrado, lo de afuera se dibujaba entero detrás de vidrios que no dejan ver)
export function visiblesDesde(bp,loteId,nivel,abiertas=null){const A=alturasDe(bp),k=loteId+':'+nivel+(abiertas?':'+[...abiertas].sort((a,b)=>a-b).join(','):'');if(A.pvs.has(k))return A.pvs.get(k);
 // (un nivel que el edificio no tiene —la azotea— no es «desde adentro»: no se recorta nada)
 {const L0=bp.lots.find(l=>l.id===loteId);if(L0&&!L0.levels?.some(v=>v.level===nivel))return null;}
 const L=bp.lots.find(l=>l.id===loteId),lv=L?.levels?.find(l=>l.level===nivel),lotes=new Set([loteId]),celdas=new Set(),libres=new Float32Array(FUERA_ADENTRO.bins).fill(Infinity);
 const V=VISIBLES;
 if(lv){const y0=nivel*ALTURA.piso;
  for(const [ax,az,bx,bz,nx,nz] of aberturasDe(L,lv,abiertas?wi=>abiertas.has(wi):null))for(let k2=0;k2<V.puntos;k2++){const t=(k2+.5)/V.puntos,px=ax+(bx-ax)*t+nx*.05,pz=az+(bz-az)*t+nz*.05,base=Math.atan2(nz,nx);
   for(const oj of V.ojos)abanico(A,px,y0+oj,pz,base,-88,88,V.elevacion,loteId,lotes,celdas,VISIBLES.alcance,libres);}}
 const r=cerrar(bp,A,lotes,celdas);r.libres=libres;r.fuera=L?.parts?.length?fueraDesdeLibres(L,libres,nivel*ALTURA.piso+1.6):()=>true;A.pvs.set(k,r);return r;}

// EL ABANICO DE RAYOS (de visiblesDesde, 2026-11-23 aparte para usarlo también desde la calle): desde (px, py, pz), un rayo
// por dirección de la grilla —azimut desde `base` (rad) entre a0 y a1 grados, cada V.azimut; elevación según E =
// [desde, hasta, paso]— y, donde dos vecinos dan distinto —uno pasa por encima de un techo o por el costado y el otro pega—,
// rayos en el medio hasta V.fino grados, en los dos sentidos: lo que asoma entre los dos no se escapa. Lo que pega va a
// `lotes` (con lo que queda a su alrededor, por el hueco entre rayos), y las casillas que cruza bajo los árboles a `celdas`.
// (abanico.traza: si es una lista, cada rayo casi horizontal —elevación de 2° o menos— deja ahí su rumbo, hasta dónde llega en
// planta y el lote donde pega: la LINTERNA del mapa 2D, DemoView —2026-11-24, Miguel: «una lámpara que pongo en el piso… la luz
// choca con las cajas y esconde las de los otros lados»—)
function abanico(A,px,py,pz,base,a0,a1,E,salvo,lotes,celdas,alcance=VISIBLES.alcance,libres=null){const V=VISIBLES;
 const tira=(a,e,baja=0)=>{const az2=base+a*Math.PI/180,el=e*Math.PI/180,c=Math.cos(el),l=rayo(A,px,py,pz,Math.cos(az2)*c,Math.sin(el),Math.sin(az2)*c,salvo,alcance,baja);for(const ci of rayo.celdas)celdas.add(ci);if(l<0&&libres){const b=binDe(az2);if(el<libres[b])libres[b]=el;}if(abanico.traza&&e<=2)abanico.traza.push(l>=0?{a:az2,d:rayo.t*c,l}:{a:az2,d:alcance*c,l});if(l>=0){lotes.add(l);
   const hueco=1.5*rayo.t*Math.sin(V.fino*Math.PI/180)+2,c0=Math.floor((rayo.x-hueco)/CELL),c1=Math.floor((rayo.x+hueco)/CELL),r0=Math.floor((rayo.z-hueco)/CELL),r1=Math.floor((rayo.z+hueco)/CELL);
   for(let cz=r0;cz<=r1;cz++)for(let cx=c0;cx<=c1;cx++){if(cx<0||cz<0||cx>=A.W||cz>=A.H)continue;const m=A.lote[cz*A.W+cx];if(m>=0)lotes.add(m);}}
  return l;};
 // (EL BORDE DE UN TECHO —2026-12-07, validar-visibles: 140 casillas en un piso, a 170–200 m—: afinado hasta V.fino, entre el de abajo que
 // pega y el de arriba que pasa, un rayo hasta V.fino más bajo también pasa sobre ese techo y sube menos: a 180 m, 2,4 m menos, y por ahí
 // asomaban copas de árboles que no se contaban. El de arriba se tira otra vez contando las casillas con la pendiente del de abajo)
 const borde=(a,e0,l0,e1,l1)=>{if(l0>=0&&l1<0)tira(a,e1,Math.sin(e1*Math.PI/180)-Math.sin(e0*Math.PI/180));};
 const parteE=(a,e0,l0,e1,l1)=>{if(l0===l1)return;if(e1-e0<=V.fino){borde(a,e0,l0,e1,l1);return;}const em=(e0+e1)/2,lm=tira(a,em);parteE(a,e0,l0,em,lm);parteE(a,em,lm,e1,l1);};
 const parteA=(e,a0_,l0,a1_,l1)=>{if(l0===l1||a1_-a0_<=V.fino)return;const am=(a0_+a1_)/2,lm=tira(am,e);parteA(e,a0_,l0,am,lm);parteA(e,am,lm,a1_,l1);};
 const es=[];for(let e=E[0];e<=E[1];e+=E[2])es.push(e);let prev=null,ap=null;
 for(let a=a0;;a=Math.min(a1,a+V.azimut)){const fila=es.map(e=>tira(a,e));for(let k=1;k<es.length;k++)parteE(a,es[k-1],fila[k-1],es[k],fila[k]);
  if(prev)for(let k=0;k<es.length;k++)parteA(es[k],ap,prev[k],a,fila[k]);prev=fila;ap=a;if(a>=a1)break;}}
// Lo que se ve, con sus márgenes (de visiblesDesde).
function cerrar(bp,A,lotes,celdas){const V=VISIBLES;
 // (las celdas, con una de margen alrededor: el árbol de la casilla vecina asoma con su copa —y el hueco entre rayos—)
 const conMargen=new Set();for(const ci of celdas){const cx=ci%A.W,cz=(ci-cx)/A.W;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const x=cx+dx,z=cz+dz;if(x>=0&&z>=0&&x<A.W&&z<A.H)conMargen.add(z*A.W+x);}}
 // (y los lotes que tocan una casilla que se ve: una rendija entre dos edificios, más angosta que lo que separa los puntos
 // de partida, deja ver un pedazo de lo de atrás desde un solo punto de la ventana —se escapaba un lote a 92 m—; si su
 // vereda se ve, el lote entra)
 if(V.vecinos)for(const ci of celdas){const m=A.lote[ci];if(m>=0)lotes.add(m);const cx=ci%A.W,cz=(ci-cx)/A.W;for(const [ex,ez] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=cx+ex,z=cz+ez;if(x>=0&&z>=0&&x<A.W&&z<A.H){const n=A.lote[z*A.W+x];if(n>=0)lotes.add(n);}}}
 const manzanas=new Set([...lotes].map(id=>bp.lots.find(l=>l.id===id)?.block)); return {lotes,manzanas,celdas:conMargen,W:A.W,H:A.H};}

// ======== Qué se puede ver desde la CALLE (2026-11-23, Miguel: «calibrar el occlusion culling… que calcule todo sólo lo
// que tiene a la vista, más un desfase a los costados para aprovechar el movimiento de la cámara») ========
// visiblesCalle(bp, cam): los lotes que se pueden ver desde la cámara (afuera, o en el aire) en lo que abarca su ángulo de
// visión MÁS VISIBLES_CALLE.margen grados a cada lado, el mismo abanico de rayos de adentro desde el ojo de la cámara. Con
// las puertas y las ventanas cerradas la fachada es hermética: lo que está detrás de la primera fila no se ve (las alturas
// que tapan, las mínimas: se ve de más, nunca de menos). Los lotes a menos de VISIBLES_CALLE.cerca m entran siempre (la
// cámara de tercera persona, un giro brusco). cam: {x, y, z, yaw, fov (vertical, grados), aspect}; alcance: hasta dónde
// miran los rayos (m: el juego pasa la niebla —más allá no se ve nada—).
export const VISIBLES_CALLE={margen:35,cerca:14,elevacion:[-6,70,4]};
// (los rayos a saltos: lo que se usaba hasta el 2026-11-24 —visiblesCalle es ahora el recorrido exacto sobre las cajitas—; queda para
// comparar: en 4 ciudades, 1.200 puntos, dejaba escapar 2 lotes que se veían y dibujaba el p90 46 % de los lotes contra 29 %)
export function visiblesCalleRayos(bp,cam,margen=VISIBLES_CALLE.margen,alcance=VISIBLES.alcance,{traza=false}={}){const A=alturasDe(bp),lotes=new Set(),celdas=new Set(),C=VISIBLES_CALLE;
 const hf=Math.atan(Math.tan((cam.fov||72)*Math.PI/360)*(cam.aspect||1.6))*180/Math.PI,ancho=Math.min(180,hf+margen);
 // (three: la cámara mira hacia −z girada yaw; adelante = (−sin yaw, −cos yaw). El rayo va por (cos a, sin a) en (x, z))
 const base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw));
 if(traza)abanico.traza=[];abanico(A,cam.x,cam.y,cam.z,base,-ancho,ancho,C.elevacion,-1,lotes,celdas,alcance);const rayos=abanico.traza;abanico.traza=null;
 {const r=Math.ceil(C.cerca/CELL)+1,cx0=Math.floor(cam.x/CELL),cz0=Math.floor(cam.z/CELL);
  for(let cz=cz0-r;cz<=cz0+r;cz++)for(let cx=cx0-r;cx<=cx0+r;cx++){if(cx<0||cz<0||cx>=A.W||cz>=A.H)continue;const m=A.lote[cz*A.W+cx];
   if(m>=0&&Math.hypot(Math.max(cx*CELL-cam.x,0,cam.x-(cx+1)*CELL),Math.max(cz*CELL-cam.z,0,cam.z-(cz+1)*CELL))<C.cerca)lotes.add(m);}}
 const r=cerrar(bp,A,lotes,celdas);if(rayos)r.traza={x:cam.x,z:cam.z,base,ancho:ancho*Math.PI/180,alcance,cerca:C.cerca,rayos};return r;}

// EL RECORRIDO EXACTO SOBRE LAS CAJITAS (2026-11-24, Miguel: «cajitas sobre los edificios, como cuando se hacen las colisiones, que
// sólo se marca el pedacito que choca» → «sí, hazlo»): lo mismo que visiblesCalle, sin rayos a saltos. Las cajitas son las de
// siempre —cada casilla de 6 m de un edificio, alta como sus pisos (alturasDe)—; se recorren de cerca a lejos y, por cada rumbo en
// pasos de HORIZONTE.paso grados, se lleva el HORIZONTE: la elevación más alta que ya tapa lo de adelante. Una casilla se ve si en
// algún rumbo que abarca su punta asoma por encima del horizonte (con su esquina más cerca: se ve de más, nunca de menos); y tapa
// —sube el horizonte con su elevación más baja, desde su esquina más lejos— sólo los rumbos que cubre enteros, y sólo para lo que
// queda entero más lejos que ella: una casilla de al lado nunca tapa a otra que en algún rumbo le queda delante. Sin rendijas
// entre rayos: cada casilla cubre todos los rumbos de su ancho. traza: la luz a ras del ojo por rumbo, para la linterna.
// (paso: medido en 4 ciudades, 1.200 puntos —validar-calle—: 0,1° y 0,25° dan lo mismo, mediana 16 % de los lotes y p90 29 %, en
// 2,5 y 1,1 ms; 0,5°, 17 % y 30 % en 0,7 ms. Los rayos a saltos: 18 % y 46 %, y dejaban escapar 2 lotes)
export const HORIZONTE={paso:.25,balde:.5,suelo:.5,gente:2.2};/* (gente: la altura de lo que anda por la calle —una persona, un carro—: sus casillas vistas, celdasGente) */
export function visiblesCalleExacta(bp,cam,margen=VISIBLES_CALLE.margen,alcance=VISIBLES.alcance,{traza=false,adentro=null}={}){const A=alturasDe(bp),{W,H,lote,alto}=A,lotes=new Set(),celdas=new Set(),celdasSuelo=new Set(),C=VISIBLES_CALLE,gente=new Uint8Array(A.W*A.H);
 const hf=Math.atan(Math.tan((cam.fov||72)*Math.PI/360)*(cam.aspect||1.6))*180/Math.PI,ancho=Math.min(180,hf+margen)*Math.PI/180,base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw));
 const paso=HORIZONTE.paso*Math.PI/180,NB=Math.ceil(2*ancho/paso),hor=new Float32Array(NB).fill(-Infinity),luz=traza?new Float32Array(NB).fill(alcance):null,ojo=cam.y,cx=cam.x,cz=cam.z;
 const cosB=new Float64Array(NB+1),sinB=new Float64Array(NB+1);for(let k=0;k<=NB;k++){const a=base-ancho+k*paso;cosB[k]=Math.cos(a);sinB[k]=Math.sin(a);}
 const rel=(x,z)=>{let a=Math.atan2(z-cz,x-cx)-base;a-=Math.round(a/(2*Math.PI))*2*Math.PI;return a;};
 // DESDE ADENTRO (2026-11-24, la mesa por dentro de una caja: con 3 ventanas abiertas se veía 1 lote y visiblesDesde daba 25 —abanicos de ±88°
 // desde cada abertura, sin mirar la cámara—). adentro: {lote, nivel, abiertas}. Desde la cámara, los rumbos que no pasan por una abertura
 // abierta de ese piso arrancan tapados; los que pasan, con el horizonte en el antepecho y un tope en el dintel (lo más bajo y lo más alto
 // del hueco visto desde la cámara: se ve de más, nunca de menos). Las casillas del propio lote ni tapan ni se miran: son las paredes.
 let tope=null,mascara=null,propio=-2;
 if(adentro){const L=bp.lots.find(l=>l.id===adentro.lote);propio=adentro.lote;tope=new Float32Array(NB).fill(-Infinity);hor.fill(Infinity);
  for(const o of aberturasDePiso(L,adentro.nivel,adentro.abiertas||null)){const [ax,az,bx,bz]=o.h?[o.a0,o.at,o.a1,o.at]:[o.at,o.a0,o.at,o.a1],L2=(bx-ax)**2+(bz-az)**2||1;
   const u=Math.max(0,Math.min(1,((cx-ax)*(bx-ax)+(cz-az)*(bz-az))/L2)),dn=Math.max(.05,Math.hypot(ax+(bx-ax)*u-cx,az+(bz-az)*u-cz)),df=Math.max(Math.hypot(ax-cx,az-cz),Math.hypot(bx-cx,bz-cz));
   const lo=o.y0-ojo,hi=o.y1-ojo,elo=Math.atan2(lo,lo<0?dn:df),ehi=Math.atan2(hi,hi>0?dn:df);
   const rm=rel((ax+bx)/2,(az+bz)/2),dr=a=>{let d=a-rm;d-=Math.round(d/(2*Math.PI))*2*Math.PI;return d;},q0=dr(rel(ax,az)),q1=dr(rel(bx,bz));let a0=rm+Math.min(q0,q1),a1=rm+Math.max(q0,q1);
   if(dn<.06){a0=-ancho;a1=ancho;}/* (la cámara en el hueco mismo: todo) */if(a1<-ancho||a0>ancho)continue;
   // (CON LOS CUARTOS —2026-11-24, Miguel: «primero el recorte»—: con adentro.pasos —engine/cuartos-visibles.js, los huecos a la calle a los
   // que llega la vista por los cuartos, con el abanico que pasa: [{mx, mz, piezas: [[r0, r1]…] en rumbos absolutos]}—, una abertura sólo
   // cuenta si la vista llega a ella, y sólo en ese abanico: la ventana de un cuarto cerrado, o lo que el marco de una puerta tapa, no)
   let piezas=[[a0,a1]];
   if(adentro.pasos){const P=adentro.pasos.find(q=>Math.abs(q.mx-(ax+bx)/2)<.15&&Math.abs(q.mz-(az+bz)/2)<.15);if(!P)continue;
    piezas=P.piezas.map(([r0,r1])=>{let c=(r0+r1)/2-base;c-=Math.round(c/(2*Math.PI))*2*Math.PI;const h=(r1-r0)/2+1e-4;return [Math.max(a0,c-h),Math.min(a1,c+h)];}).filter(([x,y])=>y>x);}
   for(const [p0,p1] of piezas){if(p1<-ancho||p0>ancho)continue;const k0=Math.max(0,Math.floor((p0+ancho)/paso)),k1=Math.min(NB-1,Math.floor((p1+ancho)/paso));for(let b=k0;b<=k1;b++){if(elo<hor[b])hor[b]=elo;if(ehi>tope[b])tope[b]=ehi;}}}
  mascara=Float32Array.from(hor);}
 // (VOLANDO ADENTRO —2026-12-07, Miguel: «viendo por la ventana de un penthouse en modo volar, al acercarme al balcón aparecía el edificio del
 // fondo y después desaparecía»—: sin `adentro`, si la cámara queda dentro de un edificio y por debajo de su techo, sus otras casillas —un
 // edificio ocupa varias— tapaban todo lo de afuera, y al pasar de una a otra se prendía y se apagaba. Ese edificio es el propio: sus casillas
 // ni tapan ni se miran, como al caminar adentro; él se dibuja entero)
 else{const ic=Math.floor(cz/CELL)*W+Math.floor(cx/CELL),gxc=Math.floor(cx/CELL),gzc=Math.floor(cz/CELL);if(gxc>=0&&gzc>=0&&gxc<W&&gzc<H&&lote[ic]>=0&&ojo<alto[ic]){propio=lote[ic];lotes.add(propio);}}
 // (los eventos: cada rumbo de cada casilla —para tapar, a la distancia por donde el rumbo SALE de ella; para ver, por donde ENTRA—,
 // en baldes de HORIZONTE.balde m; en un mismo balde va primero lo que se ve: se ve de más, nunca de menos)
 const BK=HORIZONTE.balde,NK=Math.ceil(alcance/BK)+2;let cap=1<<15,n=0,eK=new Int32Array(cap),eB=new Int32Array(cap),eE=new Float32Array(cap),eC=new Int32Array(cap),eD=new Float32Array(cap),eT=new Float32Array(cap);
 const pon=(t,tipo,b,e,c,d)=>{if(n===cap){cap*=2;for(const nm of ['eK','eB','eC']){}const g=(a,T)=>{const x=new T(cap);x.set(a);return x;};eK=g(eK,Int32Array);eB=g(eB,Int32Array);eE=g(eE,Float32Array);eC=g(eC,Int32Array);eD=g(eD,Float32Array);eT=g(eT,Float32Array);}
  eK[n]=Math.min(NK-1,Math.floor(t/BK))*2+tipo;eB[n]=b;eE[n]=e;eC[n]=c;eD[n]=d;eT[n]=t;n++;};
 const r=Math.ceil(alcance/CELL)+1,gx=Math.floor(cx/CELL),gz=Math.floor(cz/CELL);
 for(let iz=Math.max(0,gz-r);iz<=Math.min(H-1,gz+r);iz++)for(let ix=Math.max(0,gx-r);ix<=Math.min(W-1,gx+r);ix++){const x0=ix*CELL,z0=iz*CELL,x1=x0+CELL,z1=z0+CELL;
  const dn=Math.hypot(Math.max(x0-cx,0,cx-x1),Math.max(z0-cz,0,cz-z1));if(dn>alcance)continue;const i=iz*W+ix,l=lote[i];if(l===propio)continue;
  if(dn<1e-6){if(l>=0)lotes.add(l);else{celdas.add(i);celdasSuelo.add(i);gente[i]=1;}continue;}// (la cámara adentro de la casilla)
  // (su rumbo, de una esquina a la otra, medido desde el de su centro: así una casilla que queda justo a la espalda —con esquinas a los
  // dos lados de ±180°— no parece pegada a la cámara. 2026-11-24, Miguel con la linterna: «está mirando a la parte inferior
  // izquierda, pero se activa la superior derecha»; antes se medía desde el de la cámara y toda la fila de la espalda entraba)
  const rc=rel((x0+x1)/2,(z0+z1)/2),dr=a=>{let d=a-rc;d-=Math.round(d/(2*Math.PI))*2*Math.PI;return d;},d0=dr(rel(x0,z0)),d1=dr(rel(x1,z0)),d2=dr(rel(x0,z1)),d3=dr(rel(x1,z1)),a0=rc+Math.min(d0,d1,d2,d3),a1=rc+Math.max(d0,d1,d2,d3);
  if(a1-a0>Math.PI*.98){if(l>=0)lotes.add(l);else{celdas.add(i);celdasSuelo.add(i);gente[i]=1;}continue;}// (la cámara en su borde: pegada)
  if(a1<-ancho||a0>ancho)continue;
  const h=l>=0?alto[i]:VISIBLES.arbol,dh=h-ojo,dh0=HORIZONTE.suelo-ojo,dhG=HORIZONTE.gente-ojo,k0=Math.max(0,Math.floor((a0+ancho)/paso)),k1=Math.min(NB-1,Math.floor((a1+ancho)/paso));
  // (dónde entra y sale el rayo del borde k: tin/tout, o −1 si no la toca)
  let pin=-1,pout=-1;
  for(let k=k0;k<=k1+1;k++){const dx=cosB[k],dz=sinB[k];let t0=0,t1=1e9;
   if(Math.abs(dx)<1e-12){if(cx<x0||cx>x1)t0=2e9;}else{let a=(x0-cx)/dx,b=(x1-cx)/dx;if(a>b){const t=a;a=b;b=t;}if(a>t0)t0=a;if(b<t1)t1=b;}
   if(Math.abs(dz)<1e-12){if(cz<z0||cz>z1)t0=2e9;}else{let a=(z0-cz)/dz,b=(z1-cz)/dz;if(a>b){const t=a;a=b;b=t;}if(a>t0)t0=a;if(b<t1)t1=b;}
   const cin=t0<=t1?t0:-1,cout=t0<=t1?t1:-1;
   if(k>k0){const b=k-1;
    // (para ver: con el borde que más alto llega a tocarla; si ningún borde la toca, el rumbo la toca por adentro, por su esquina más cerca)
    const tin=pin>=0&&cin>=0?Math.min(pin,cin):pin>=0?pin:cin>=0?cin:dn,tout=Math.max(pout,cout,dn);
    pon(tin,0,b,Math.atan2(dh,dh>0?Math.max(tin,1e-3):Math.max(tout,1e-3)),i,0);
    // (y en la calle, el suelo: lo que deja entrar a los lotes de al lado —cerrar—; la copa de un árbol que asoma por encima de los techos no)
    if(l<0)pon(tin,0,b,Math.atan2(dh0,dh0>0?Math.max(tin,1e-3):Math.max(tout,1e-3)),i,1);
    if(l<0)pon(tin,0,b,Math.atan2(dhG,dhG>0?Math.max(tin,1e-3):Math.max(tout,1e-3)),i,2);/* (y a la altura de la gente y los carros) */
    // (para tapar: el rumbo entero adentro —los dos bordes la cruzan—, con lo más bajo que tapa; vale desde que el rumbo sale de ella)
    if(l>=0&&pin>=0&&cin>=0)pon(Math.max(pout,cout),1,b,dh>0?Math.atan2(dh,Math.max(pin,cin)):Math.atan2(dh,Math.min(pout,cout)),i,Math.min(pin,cin));}
   pin=cin;pout=cout;}}
 // LAS TIRAS (2026-11-24, el cubo de lo que se ve: tapar sólo los rumbos que una casilla cubre ENTEROS deja una rendija en cada
 // junta entre dos casillas de edificio, cada 6 m de fachada, y por ahí se colaban los lotes de atrás —en la calle sobraba el 36 % de
 // la lista—). Cada tira de casillas de edificio seguidas, en fila y en columna, tapa además como un bloque, con la altura más baja de
 // la tira: la junta queda adentro de la tira, y la regla sigue sin tapar nunca de más. (Tapar por las rayas del borde de cada rumbo
 // también cerraba las juntas, pero desde arriba perdía rendijas reales de 0,1° entre los techos de dos edificios a distinta distancia)
 const tira=(x0,z0,x1,z1,h)=>{const dn=Math.hypot(Math.max(x0-cx,0,cx-x1),Math.max(z0-cz,0,cz-z1));if(dn>alcance||dn<1e-6)return;
  const rc=rel((x0+x1)/2,(z0+z1)/2),dr=a=>{let d=a-rc;d-=Math.round(d/(2*Math.PI))*2*Math.PI;return d;},ds=[dr(rel(x0,z0)),dr(rel(x1,z0)),dr(rel(x0,z1)),dr(rel(x1,z1))],a0=rc+Math.min(...ds),a1=rc+Math.max(...ds);
  if(a1-a0>Math.PI*.98||a1<-ancho||a0>ancho)return;const dh=h-ojo,k0=Math.max(0,Math.floor((a0+ancho)/paso)),k1=Math.min(NB-1,Math.floor((a1+ancho)/paso));let pin=-1,pout=-1;
  for(let k=k0;k<=k1+1;k++){const dx=cosB[k],dz=sinB[k];let t0=0,t1=1e9;
   if(Math.abs(dx)<1e-12){if(cx<x0||cx>x1)t0=2e9;}else{let a=(x0-cx)/dx,b=(x1-cx)/dx;if(a>b){const t=a;a=b;b=t;}if(a>t0)t0=a;if(b<t1)t1=b;}
   if(Math.abs(dz)<1e-12){if(cz<z0||cz>z1)t0=2e9;}else{let a=(z0-cz)/dz,b=(z1-cz)/dz;if(a>b){const t=a;a=b;b=t;}if(a>t0)t0=a;if(b<t1)t1=b;}
   const cin=t0<=t1?t0:-1,cout=t0<=t1?t1:-1;
   if(k>k0&&pin>=0&&cin>=0)pon(Math.max(pout,cout),1,k-1,dh>0?Math.atan2(dh,Math.max(pin,cin)):Math.atan2(dh,Math.min(pout,cout)),-1,Math.min(pin,cin));
   pin=cin;pout=cout;}};
 {const lo=(i,j)=>i>=0&&j>=0&&i<W&&j<H&&lote[j*W+i]>=0&&lote[j*W+i]!==propio;
  for(let iz=Math.max(0,gz-r);iz<=Math.min(H-1,gz+r);iz++){let i0=-1,hm=Infinity;for(let ix=Math.max(0,gx-r);ix<=Math.min(W-1,gx+r)+1;ix++){if(ix<=Math.min(W-1,gx+r)&&lo(ix,iz)){if(i0<0){i0=ix;hm=Infinity;}hm=Math.min(hm,alto[iz*W+ix]);continue;}if(i0>=0&&ix-i0>1)tira(i0*CELL,iz*CELL,ix*CELL,(iz+1)*CELL,hm);i0=-1;}}
  for(let ix=Math.max(0,gx-r);ix<=Math.min(W-1,gx+r);ix++){let j0=-1,hm=Infinity;for(let iz=Math.max(0,gz-r);iz<=Math.min(H-1,gz+r)+1;iz++){if(iz<=Math.min(H-1,gz+r)&&lo(ix,iz)){if(j0<0){j0=iz;hm=Infinity;}hm=Math.min(hm,alto[iz*W+ix]);continue;}if(j0>=0&&iz-j0>1)tira(ix*CELL,j0*CELL,(ix+1)*CELL,iz*CELL,hm);j0=-1;}}}
 // (orden por balde —y en el balde, lo que se ve antes que lo que tapa—: conteo)
 const cnt=new Int32Array(NK*2+1);for(let k=0;k<n;k++)cnt[eK[k]+1]++;for(let k=1;k<cnt.length;k++)cnt[k]+=cnt[k-1];const ord=new Int32Array(n);for(let k=0;k<n;k++)ord[cnt[eK[k]]++]=k;
 const vista=new Uint8Array(W*H),suelo=new Uint8Array(W*H),hist=new Array(NB);/* (hist: por rumbo, cómo sube el horizonte con la distancia —[t, elevación, …]—: para lo de afuera de la grilla) */
 for(let m=0;m<n;m++){const k=ord[m],b=eB[k];
  if(eK[k]&1){const e=eE[k];if(e>hor[b]){hor[b]=e;(hist[b]||(hist[b]=[])).push(eT[k],e);}if(luz&&e>0&&eD[k]<luz[b])luz[b]=eD[k];}
  else{const c=eC[k],su=eD[k]===1,ge=eD[k]===2;if((ge?gente[c]:su?suelo[c]:vista[c])||!(hor[b]<eE[k])||(tope&&!(hor[b]<tope[b])))continue;if(ge){gente[c]=1;continue;}if(su){suelo[c]=1;celdasSuelo.add(c);continue;}vista[c]=1;const l=lote[c];if(l>=0)lotes.add(l);else celdas.add(c);}}
 if(adentro)lotes.add(propio);/* (el propio, siempre; lo de cerca no: desde adentro, las paredes lo tapan) */
 if(!adentro){const r2=Math.ceil(C.cerca/CELL)+1;for(let iz=gz-r2;iz<=gz+r2;iz++)for(let ix=gx-r2;ix<=gx+r2;ix++){if(ix<0||iz<0||ix>=W||iz>=H)continue;const m=lote[iz*W+ix];
   if(m>=0&&Math.hypot(Math.max(ix*CELL-cx,0,cx-(ix+1)*CELL),Math.max(iz*CELL-cz,0,cz-(iz+1)*CELL))<C.cerca)lotes.add(m);}}
 // (los lotes, con el suelo que se ve; las celdas de los árboles, con su margen de una alrededor)
 const out=cerrar(bp,A,lotes,celdasSuelo),cm=new Set();for(const ci of celdas){const x=ci%W,z=(ci-x)/W;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Z=z+dz;if(X>=0&&Z>=0&&X<W&&Z<H)cm.add(Z*W+X);}}out.celdas=cm;
 // (las casillas donde se ve la gente y los carros, con una de margen: un carro anda entre dos casillas)
 {const cg=new Set();for(let ci=0;ci<W*H;ci++){if(!gente[ci])continue;const x=ci%W,z=(ci-x)/W;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Z=z+dz;if(X>=0&&Z>=0&&X<W&&Z<H)cg.add(Z*W+X);}}out.celdasGente=cg;}
 // LO DE AFUERA DE LA GRILLA (las casas del monte, la isla, las palmeras; 2026-11-24): con el mismo horizonte. Un objeto se ve si su
 // punta asoma por encima de lo que lo tapa en su rumbo —lo que sale entero más cerca que él (hist)— en el suyo o en el de al lado.
 // Antes (visibilidadFuera de rayos) se miraban tres rayos al centro y a los costados de una casilla de 12 m, a una altura redondeada:
 // un objeto que se veía junto a la esquina de un edificio podía darse por tapado (validar-calle, 5 en 4 ciudades)
 const altoA=(b,d)=>{const H=hist[b];if(!H)return -Infinity;let lo=0,hi=H.length/2-1,r=-Infinity;while(lo<=hi){const m=(lo+hi)>>1;if(H[2*m]<=d){r=H[2*m+1];lo=m+1;}else hi=m-1;}return r;};
 out.fuera=(x,z,altoObj=10)=>{const dx=x-cx,dz=z-cz,d=Math.hypot(dx,dz);if(d<C.cerca&&!adentro)return true;if(d>alcance+FUERA.casilla)return false;let a=Math.atan2(dz,dx)-base;a-=Math.round(a/(2*Math.PI))*2*Math.PI;
  const w=Math.atan2(FUERA.ancho,d);if(a-w>ancho||a+w<-ancho)return false;const e=Math.atan2(altoObj-ojo,d),k0=Math.max(0,Math.floor((a-w+ancho)/paso)-1),k1=Math.min(NB-1,Math.floor((a+w+ancho)/paso)+1);
  for(let k=k0;k<=k1;k++){const hk=mascara?Math.max(altoA(k,d),mascara[k]):altoA(k,d);if(hk<e&&(!tope||hk<tope[k]))return true;}return false;};
 if(luz){const rayos=[];for(let b=0;b<NB;b+=5)rayos.push({a:base-ancho+(b+.5)*paso,d:luz[b],l:-1});out.traza={x:cx,z:cz,base,ancho,alcance,cerca:C.cerca,rayos,exacta:true};}
 return out;}

// LO DE AFUERA DE LA GRILLA, desde la calle (2026-11-23: las plantas de la isla, las palmeras de la playa; lo que el plano no
// tiene en casillas): visibilidadFuera(bp, cam, margen, alcance) da una función (x, z, alto) → ¿se puede ver? No, si queda
// más lejos que el alcance (la niebla) o fuera del ángulo de la cámara más el margen; sí, a menos de VISIBLES_CALLE.cerca m;
// y si no, sí cuando al menos uno de tres rayos de la cámara a lo alto del objeto —el centro de su casilla de FUERA.casilla m
// y sus dos costados— llega sin que lo tape un edificio de la ciudad. Cachea por casilla y altura: los rayos salen de a
// uno por casilla, no por objeto.
export const FUERA={casilla:12,ancho:1.5};/* (ancho: el medio ancho de lo que se mira de afuera —una palmera, una casa—, para los rumbos de al lado) */
export function visibilidadFueraRayos(bp,cam,margen=VISIBLES_CALLE.margen,alcance=VISIBLES.alcance){const A=alturasDe(bp),C=VISIBLES_CALLE,S=FUERA.casilla,cache=new Map();
 const hf=Math.atan(Math.tan((cam.fov||72)*Math.PI/360)*(cam.aspect||1.6))+margen*Math.PI/180,base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw));
 const llega=(x,y,z)=>{const dx=x-cam.x,dy=y-cam.y,dz=z-cam.z,d=Math.hypot(dx,dy,dz);if(d<1e-6)return true;return rayo(A,cam.x,cam.y,cam.z,dx/d,dy/d,dz/d,-1,d)<0;};
 return (x,z,alto=10)=>{const dx=x-cam.x,dz=z-cam.z,d=Math.hypot(dx,dz);if(d<C.cerca)return true;if(d>alcance+S)return false;
  const da=Math.abs(Math.atan2(Math.sin(Math.atan2(dz,dx)-base),Math.cos(Math.atan2(dz,dx)-base)));if(da>Math.min(Math.PI,hf+Math.atan2(S,d)))return false;
  const bx=Math.floor(x/S),bz=Math.floor(z/S),h=Math.ceil(alto/4)*4,k=((bx+2048)*4096+(bz+2048))*64+Math.max(0,Math.min(63,h/4));let v=cache.get(k);if(v!==undefined)return v;
  const cx=(bx+.5)*S,cz=(bz+.5)*S,ex=cx-cam.x,ez=cz-cam.z,el=Math.hypot(ex,ez)||1,px=-ez/el*S/2,pz=ex/el*S/2;
  v=llega(cx,h,cz)||llega(cx+px,h,cz+pz)||llega(cx-px,h,cz-pz);cache.set(k,v);return v;};}
// Lo que se ve desde la calle: el recorrido exacto sobre las cajitas.
export const visiblesCalle=(...a)=>visiblesCalleExacta(...a);
// Lo de afuera de la grilla desde la calle: con el horizonte exacto (visiblesCalleExacta → fuera).
export const visibilidadFuera=(bp,cam,margen=VISIBLES_CALLE.margen,alcance=VISIBLES.alcance)=>visiblesCalleExacta(bp,cam,margen,alcance).fuera;
// Lo que se ve desde adentro de un lote, en su piso, con la cámara: el recorrido exacto por sus aberturas abiertas (abiertas: un Set de
// índices de ventana; sin él, todas).
export const visiblesAdentro=(bp,lote,nivel,cam,abiertas=null,margen=VISIBLES_CALLE.margen,alcance=VISIBLES.alcance,op={})=>visiblesCalleExacta(bp,cam,margen,alcance,{...op,adentro:{lote,nivel,abiertas,pasos:op.pasos||null}});
// LA CÁMARA PICADA (2026-11-24, el dron: «con el dron… y en la mesa la vista de dron»): el cálculo mira en planta lo que abarca la cámara de
// lado más el margen; con la cámara inclinada, la parte de abajo del cuadro abre más de lado —y pasado cierto ángulo ve lo que queda detrás,
// en planta—. Con la vertical de 72° y la pantalla 16:9, el margen de 35° alcanza hasta unos 50° de inclinación; desde PICADA.grados se
// mira alrededor (margen 180°): el horizonte sigue tapando lo que esconden los edificios, y el motor descarta lo que no entra en el cuadro.
export const PICADA={grados:25};
// (LA CUENTA EXACTA —2026-11-24, Miguel con la mesa: «en dron está cargando los edificios de la parte trasera, eso no debería pasar»; desde 25°
// se miraba alrededor y a −35° entraba toda la espalda—): un rayo del cuadro (x, y, −1) —x hasta tan(lado), y hasta tan(alto)— inclinado
// `pitch` va hacia adelante, en planta, cos p − y·sen p. Lo más de lado que llega el cuadro es atan(tan(lado) / (cos p − tan(alto)·|sen p|));
// si eso adelante llega a cero, el cuadro ve lo de detrás (o justo abajo) y se mira alrededor. Devuelve el margen —en grados— que hay que
// sumar a la apertura de lado para cubrir eso, más el margen de siempre.
export function margenCamara(pitch,fov=72,aspect=16/9,margen=VISIBLES_CALLE.margen){const p=Math.abs(pitch||0),tv=Math.tan(fov*Math.PI/360),th=tv*aspect,f=Math.cos(p)-tv*Math.sin(p);
 if(f<=.02)return 180;const lado=Math.atan(th/f)*180/Math.PI,hf=Math.atan(th)*180/Math.PI;return Math.min(180,lado-hf+margen);}
// (la de antes, por umbral: queda por compatibilidad —todo pasa por margenCamara—)
export const margenPicada=(pitch,margen=VISIBLES_CALLE.margen)=>margenCamara(pitch,72,16/9,margen);
