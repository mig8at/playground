// LOS CUARTOS QUE SE VEN (2026-11-24, Miguel: «hacer la oclusión, pero ahora hacia los interiores de una casa… una caja, que la iluminación
// orbite alrededor de la caja y ver cómo se activa lo que está adentro: si choca contra una pared, muestra la pared; si no, no va a mostrar
// lo de atrás»). Por portales —como los motores con interiores—, en el plano de un piso: cada cuarto, cada tramo de pasillo y el núcleo son una celda —un rectángulo, convexo—;
// las puertas que dejan pasar (sin hoja, o con la hoja abierta), las ventanas abiertas y los bordes que comparten dos tramos de pasillo son
// los huecos entre celdas, o entre una celda y la calle. Desde la cámara, una celda se ve si una línea llega a ella pasando sólo por huecos:
// se recorre de celda en celda, achicando el abanico de rumbos al de cada hueco por el que pasa. Como las celdas son convexas, es exacto en
// el plano (sin margen de error, salvo el de la cámara). Lo que se ve de una celda son sus paredes, su piso y lo que tiene adentro; lo de
// atrás de una pared no. La verdad —verdadCuartos: una línea cada `res` grados que choca con las paredes— lo comprueba
// (harness/pruebas/validar-cuartos.mjs) y la mesa lo muestra (views/CuartosView.vue). Puro: sólo el plano. (engine/portales.js es otra
// cosa: qué ventana o puerta abierta ve la cámara desde la calle y qué cuarto hay detrás de cada una; acá, de cuarto en cuarto)
//  · El alto no cuenta (en el plano): por una ventana se ve todo lo que cae en su ancho, también lo que su antepecho taparía. De más, nunca
//    de menos.
//  · Desde afuera, los otros edificios no cuentan (eso es visiblesCalle, que decide si el lote se ve), ni las alas del mismo edificio que se
//    atraviesan: de más.
// Las coordenadas son las del plano: x y z del mundo (el `y` del plano es z).

import {cierreDeTabique} from './unidades.js';

const EPS=1e-6,TOQUE=.02,RESTO_VANO=.35;

// Las celdas de un piso: {i, tipo, id, x0, z0, x1, z1}. tipo: 'cuarto' (id: el del cuarto), 'pasillo' (id: el tramo), 'nucleo'.
export function celdasDePiso(L,nivel){const lv=L?.levels?.[nivel];if(!lv)return [];const out=[];
 const de=(r,tipo,id)=>{if(r&&r.w>EPS&&r.h>EPS)out.push({i:out.length,tipo,id,x0:r.x,z0:r.y,x1:r.x+r.w,z1:r.y+r.h});};
 (lv.rooms||[]).forEach(r=>de(r,'cuarto',r.id));(lv.corridor||[]).forEach((r,k)=>de(r,'pasillo',k));de(lv.core,'nucleo',0);
 return out;}
const dentro=(c,x,z)=>x>c.x0-EPS&&x<c.x1+EPS&&z>c.z0-EPS&&z<c.z1+EPS;
const enLote=(L,x,z)=>(L.parts||[]).some(p=>x>p.x-EPS&&x<p.x+p.w+EPS&&z>p.y-EPS&&z<p.y+p.h+EPS);
// (la celda que tiene el punto: -1 si está afuera del lote; -2 si está en el lote pero en ninguna celda —un muro, un hueco del plano—)
export function celdaDe(L,celdas,x,z){let mejor=-2;for(const c of celdas)if(dentro(c,x,z)){if(x>c.x0+EPS&&x<c.x1-EPS&&z>c.z0+EPS&&z<c.z1-EPS)return c.i;mejor=c.i;}
 return mejor>=0?mejor:enLote(L,x,z)?-2:-1;}

// Los huecos de un piso: {x0, z0, x1, z1, a, b, tipo, i}: a y b, las celdas de cada lado (-1, la calle). Sólo los que dejan pasar:
//  · el borde que comparten dos celdas sin muro opaco: dos tramos de pasillo, el pasillo y el núcleo, o cualquier tabique abierto,
//    de vidrio o de rejas (cierreDeTabique < 2 —igual que town3d.js—);
//  · las puertas sin hoja (vanos) o con la hoja abierta —`puertas`: los índices en lv.doors que están abiertas; sin él, las que vienen
//    abiertas del plano—;
//  · las ventanas abiertas —`abiertas`: sus índices en lv.windows; sin él, ninguna: cerrada, el paño tapa, como en el juego—.
export function huecosDePiso(L,nivel,{abiertas=null,puertas=null,celdas=celdasDePiso(L,nivel)}={}){const lv=L?.levels?.[nivel];if(!lv)return [];const out=[];
 // (bordes compartidos sin tabique opaco: pasillos/núcleo entre sí, o pares donde cierreDeTabique < 2 —abierto 0, vidrio 1, reja 1,5—)
 const porId=new Map((lv.rooms||[]).map(q=>[q.id,q]));
 const regDe=c=>{if(c.tipo==='pasillo')return {id:'pasillo',tipo:'pasillo'};if(c.tipo==='nucleo')return {id:'nucleo',tipo:'nucleo'};
  const q=porId.get(c.id);return q?{id:'r'+q.id,tipo:q.type,unidad:q.unit,abierto:!!q.abierto,libre:!!q.libre}:null;};
 const rango=(r,otro)=>!r?-1:r.tipo==='nucleo'?2:cierreDeTabique(r,otro);
 const abiertoPar=new Set(),par=(a,b)=>a<b?a+','+b:b+','+a;
 for(let u=0;u<celdas.length;u++)for(let v=u+1;v<celdas.length;v++){const A=celdas[u],B=celdas[v];
  let libre=A.tipo!=='cuarto'&&B.tipo!=='cuarto';
  if(!libre){const rA=regDe(A),rB=regDe(B);libre=Math.max(rango(rA,rB?.id),rango(rB,rA?.id))<2;}
  if(!libre)continue;
  for(const [ax,bx] of [[A.x1,B.x0],[A.x0,B.x1]])if(Math.abs(ax-bx)<EPS){const z0=Math.max(A.z0,B.z0),z1=Math.min(A.z1,B.z1);if(z1-z0>TOQUE){out.push({x0:ax,z0,x1:ax,z1,a:A.i,b:B.i,tipo:'abierto',i:-1});abiertoPar.add(par(A.i,B.i));}}
  for(const [az,bz] of [[A.z1,B.z0],[A.z0,B.z1]])if(Math.abs(az-bz)<EPS){const x0=Math.max(A.x0,B.x0),x1=Math.min(A.x1,B.x1);if(x1-x0>TOQUE){out.push({x0,z0:az,x1,z1:az,a:A.i,b:B.i,tipo:'abierto',i:-1});abiertoPar.add(par(A.i,B.i));}}}
 // (de qué celdas es un segmento: se mira un poco a cada lado de su punto medio)
 const lados=(x0,z0,x1,z1)=>{const mx=(x0+x1)/2,mz=(z0+z1)/2,h=Math.abs(z0-z1)<EPS;const p=h?[[mx,mz-TOQUE*5],[mx,mz+TOQUE*5]]:[[mx-TOQUE*5,mz],[mx+TOQUE*5,mz]];
  return p.map(([x,z])=>{let k=-1;for(const c of celdas)if(x>c.x0&&x<c.x1&&z>c.z0&&z<c.z1){k=c.i;break;}return k>=0?k:enLote(L,x,z)?-2:-1;});};
 const poner=(s,tipo,i,estirar=false)=>{let x0=s.x0,z0=s.y0,x1=s.x1,z1=s.y1;const [a,b]=lados(x0,z0,x1,z1);if(a===-2||b===-2||a===b)return;
  if(a>=0&&b>=0&&abiertoPar.has(par(a,b)))return;
  // (un vano abierto sin hoja cuyo resto hasta la fachada o el tabique perpendicular no se dibuja en 3D —town3d RESTO_ABIERTO—: se estira al borde común)
  if(estirar&&a>=0&&b>=0){const A=celdas[a],B=celdas[b],h=Math.abs(z0-z1)<EPS;
   if(h){const u0=Math.max(A.x0,B.x0),u1=Math.min(A.x1,B.x1),lo=Math.min(x0,x1),hi=Math.max(x0,x1);x0=lo-u0<=RESTO_VANO?u0:lo;x1=u1-hi<=RESTO_VANO?u1:hi;}
   else{const u0=Math.max(A.z0,B.z0),u1=Math.min(A.z1,B.z1),lo=Math.min(z0,z1),hi=Math.max(z0,z1);z0=lo-u0<=RESTO_VANO?u0:lo;z1=u1-hi<=RESTO_VANO?u1:hi;}}
  out.push({x0,z0,x1,z1,a,b,tipo,i});};
 (lv.doors||[]).forEach((d,i)=>{const pasa=puertas?puertas.has(i):(!d.hoja||d.abierta);if(pasa)poner(d,'puerta',i,!!(d.wide&&!d.hoja));});
 (lv.windows||[]).forEach((w,i)=>{if(abiertas?.has(i))poner(w,'ventana',i);});
 return out;}

// (el ángulo de un punto desde la cámara, relativo a `c`, en (-π, π])
const rel=(a,c)=>{let d=a-c;d-=Math.round(d/(2*Math.PI))*2*Math.PI;return d;};
// (lado de la recta del segmento en que queda un punto)
const lado=(h,x,z)=>Math.sign((h.x1-h.x0)*(z-h.z0)-(h.z1-h.z0)*(x-h.x0));

// Las celdas que se ven desde la cámara cam = {x, z, yaw, fov, aspect} (yaw como el del juego: mira hacia -z con yaw 0), con `margen`
// grados a cada lado (180: todo alrededor). Devuelve {celdas: Set de índices, desde: la celda de la cámara, pasos: [{hueco, a0, a1}] —los
// huecos por los que pasó la vista con el abanico que pasó, para dibujarlo—, ms}.
export function cuartosVisibles(L,nivel,cam,{margen=35,abiertas=null,puertas=null,celdas=null,huecos=null}={}){const t0=performance.now();
 celdas=celdas||celdasDePiso(L,nivel);huecos=huecos||huecosDePiso(L,nivel,{abiertas,puertas,celdas});
 const desde=celdaDe(L,celdas,cam.x,cam.z),vis=new Set(),pasos=[];if(desde>=0)vis.add(desde);
 const por=new Map();for(const h of huecos)for(const k of [h.a,h.b]){if(!por.has(k))por.set(k,[]);por.get(k).push(h);}
 // (el rumbo de la cámara en el plano: hacia donde mira, ángulo en x-z con atan2(z, x))
 const rumbo=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw));
 const hf=Math.atan(Math.tan((cam.fov||72)*Math.PI/360)*(cam.aspect||16/9)),ancho=Math.min(Math.PI,hf+margen*Math.PI/180);
 const todo=ancho>=Math.PI-1e-9;
 // (el centro de una celda, para saber de qué lado de un hueco queda)
 const centro=k=>{const q=celdas[k];return [(q.x0+q.x1)/2,(q.z0+q.z1)/2];};
 // (celdas ya cruzadas estando justo sobre la línea del hueco —evita dar vueltas en una esquina de 4 celdas—)
 const enPunta=new Set([desde]);
 const ir=(celda,c,lo,hi,vino,prof)=>{if(prof>40)return;
  for(const h of por.get(celda)||[]){if(h===vino)continue;const otra=h.a===celda?h.b:h.a,s=lado(h,cam.x,cam.z);
   // (un hueco se cruza sólo alejándose de la cámara: la cámara del lado de la celda en que se está —desde la calle, del lado contrario a
   // la celda de adentro—; si no, se volvería por un hueco paralelo y el recorrido rebotaría entre dos celdas)
   if(celda>=0&&celda!==desde){const [qx,qz]=centro(celda);if(s!==lado(h,qx,qz))continue;}
   if(celda===-1&&otra>=0){const [qx,qz]=centro(otra);if(s===0||s===lado(h,qx,qz))continue;}
   const a=Math.atan2(h.z0-cam.z,h.x0-cam.x),b=Math.atan2(h.z1-cam.z,h.x1-cam.x),largo=Math.hypot(h.x1-h.x0,h.z1-h.z0)||1;
   // (la cámara sobre la línea del hueco y dentro de su ancho —parada en el vano—: pasa con el mismo abanico, también con 360°)
   const cruz=Math.abs((h.x1-h.x0)*(cam.z-h.z0)-(h.z1-h.z0)*(cam.x-h.x0))/largo,t=((cam.x-h.x0)*(h.x1-h.x0)+(cam.z-h.z0)*(h.z1-h.z0))/(largo*largo);
   if(cruz<1e-6&&t>-1e-6&&t<1+1e-6){
    if(otra===-1){
     if(isFinite(c))pasos.push({hueco:h,c,a0:lo,a1:hi,de:celda,a:otra});
     else if(celda>=0){const [qx,qz]=centro(celda);let nx=-(h.z1-h.z0),nz=h.x1-h.x0;if(nx*(qx-h.x0)+nz*(qz-h.z0)>0){nx=-nx;nz=-nz;}
      pasos.push({hueco:h,c:Math.atan2(nz,nx),a0:-Math.PI/2,a1:Math.PI/2,de:celda,a:otra});}
     continue;}
    vis.add(otra);if(enPunta.has(otra))continue;enPunta.add(otra);
    if(isFinite(c)){pasos.push({hueco:h,c,a0:lo,a1:hi,de:celda,a:otra});ir(otra,c,lo,hi,h,prof+1);}
    else ir(otra,NaN,-Math.PI,Math.PI,h,prof+1);
    continue;}
   // (el hueco, desde su propio centro: abarca menos de 180°; en el marco de `c`, puede caer en cualquiera de sus copias cada 360°)
   const m=Math.atan2((h.z0+h.z1)/2-cam.z,(h.x0+h.x1)/2-cam.x),da=rel(a,m),db=rel(b,m);
   if(!isFinite(c)){vis.add(otra);pasos.push({hueco:h,c:m,a0:Math.min(da,db),a1:Math.max(da,db),de:celda,a:otra});ir(otra,m,Math.min(da,db),Math.max(da,db),h,prof+1);continue;}
   const base=rel(m,c);
   for(const k of [-2*Math.PI,0,2*Math.PI]){const p0=Math.max(lo,base+k+Math.min(da,db)),p1=Math.min(hi,base+k+Math.max(da,db));if(p1-p0<1e-9)continue;
    vis.add(otra);pasos.push({hueco:h,c,a0:p0,a1:p1,de:celda,a:otra});ir(otra,c,p0,p1,h,prof+1);}}};
 ir(desde,todo?NaN:rumbo,todo?-Math.PI:-ancho,todo?Math.PI:ancho,null,0);
 vis.delete(-1);vis.delete(-2);
 return {celdas:vis,desde,pasos,huecos,lista:celdas,ms:performance.now()-t0};}

// LA VERDAD: una línea cada `res` grados en los 360°, desde (px, pz); en cada celda sale por el borde que cruza y sigue sólo si ese punto cae
// en un hueco; desde la calle, entra al edificio por su primer borde y sigue sólo si ahí hay un hueco. Devuelve, por celda, las líneas
// (sus índices: rumbo = índice × res grados en x-z) que llegan a ella: el formato de verdad-visibles.js, para verdadEnCono.
export function verdadCuartos(L,nivel,px,pz,{res=.05,abiertas=null,puertas=null,celdas=null,huecos=null}={}){
 celdas=celdas||celdasDePiso(L,nivel);huecos=huecos||huecosDePiso(L,nivel,{abiertas,puertas,celdas});const vis=new Map(),n=Math.round(360/res),desde=celdaDe(L,celdas,px,pz);if(desde===-2)return vis;
 const partes=L.parts||[];
 const salida=(x0,z0,x1,z1,dx,dz)=>{const tx=dx?Math.max((x0-px)/dx,(x1-px)/dx):Infinity,tz=dz?Math.max((z0-pz)/dz,(z1-pz)/dz):Infinity;return Math.min(tx,tz);};
 const entrada=(x0,z0,x1,z1,dx,dz)=>{const ax=dx?Math.min((x0-px)/dx,(x1-px)/dx):(px>x0&&px<x1?-Infinity:Infinity),bx=dx?Math.max((x0-px)/dx,(x1-px)/dx):(px>x0&&px<x1?Infinity:-Infinity);
  const az=dz?Math.min((z0-pz)/dz,(z1-pz)/dz):(pz>z0&&pz<z1?-Infinity:Infinity),bz=dz?Math.max((z0-pz)/dz,(z1-pz)/dz):(pz>z0&&pz<z1?Infinity:-Infinity);const t0=Math.max(ax,az),t1=Math.min(bx,bz);return t0<=t1?t0:Infinity;};
 const enHueco=(k,x,z)=>{for(const h of huecos){if(h.a!==k&&h.b!==k)continue;const L2=Math.hypot(h.x1-h.x0,h.z1-h.z0);if(L2<EPS)continue;
   const cruz=Math.abs((h.x1-h.x0)*(z-h.z0)-(h.z1-h.z0)*(x-h.x0))/L2,t=((x-h.x0)*(h.x1-h.x0)+(z-h.z0)*(h.z1-h.z0))/(L2*L2);if(cruz<1e-6&&t>1e-9&&t<1-1e-9)return h;}return null;};
 for(let r=0;r<n;r++){const ang=r*res*Math.PI/180,dx=Math.cos(ang),dz=Math.sin(ang);let k=desde,t=0;
  for(let m=0;m<80;m++){if(k>=0){const c=celdas[k],te=salida(c.x0,c.z0,c.x1,c.z1,dx,dz),h=enHueco(k,px+dx*te,pz+dz*te);if(!h)break;k=h.a===k?h.b:h.a;t=te;}
   else{let te=Infinity;for(const q of partes){const e=entrada(q.x,q.y,q.x+q.w,q.y+q.h,dx,dz);if(e>t+1e-7&&e<te)te=e;}if(!isFinite(te))break;const h=enHueco(-1,px+dx*te,pz+dz*te);if(!h)break;k=h.a===-1?h.b:h.a;t=te;}
   if(k>=0){let v=vis.get(k);if(!v)vis.set(k,v=[]);if(v[v.length-1]!==r)v.push(r);}}}
 return vis;}

// ¿SE VE UN PUNTO? (2026-11-24, al llevarlo al juego: la verdad para cada cosa de adentro —una pared, un mueble—): la línea de la cámara
// (px, pz) al punto (x, z), de celda en celda; sigue sólo si sale de cada celda por un hueco. Un punto sobre el borde de una celda —una
// pared— cuenta si la línea llega a ese borde. true si llega.
export function seVeEnPlano(L,celdas,huecos,px,pz,x,z){let k=celdaDe(L,celdas,px,pz);if(k===-2)return false;const dx=x-px,dz=z-pz,d=Math.hypot(dx,dz);if(d<1e-6)return true;const ux=dx/d,uz=dz/d;
 const sale=c=>{const tx=ux?Math.max((c.x0-px)/ux,(c.x1-px)/ux):Infinity,tz=uz?Math.max((c.z0-pz)/uz,(c.z1-pz)/uz):Infinity;return Math.min(tx,tz);};
 const enHueco=(k,qx,qz)=>huecos.find(h=>(h.a===k||h.b===k)&&(()=>{const L2=Math.hypot(h.x1-h.x0,h.z1-h.z0);if(L2<EPS)return false;const cr=Math.abs((h.x1-h.x0)*(qz-h.z0)-(h.z1-h.z0)*(qx-h.x0))/L2,t=((qx-h.x0)*(h.x1-h.x0)+(qz-h.z0)*(h.z1-h.z0))/(L2*L2);return cr<1e-6&&t>1e-9&&t<1-1e-9;})());
 const partes=L.parts||[];let t=0;
 for(let m=0;m<80;m++){if(k>=0){const te=sale(celdas[k]);if(te>=d-1e-6)return true;const h=enHueco(k,px+ux*te,pz+uz*te);if(!h)return false;k=h.a===k?h.b:h.a;t=te;}
  else{let te=Infinity;for(const q of partes){const ax=ux?Math.min((q.x-px)/ux,(q.x+q.w-px)/ux):-Infinity,bx=ux?Math.max((q.x-px)/ux,(q.x+q.w-px)/ux):Infinity,az=uz?Math.min((q.y-pz)/uz,(q.y+q.h-pz)/uz):-Infinity,bz=uz?Math.max((q.y-pz)/uz,(q.y+q.h-pz)/uz):Infinity,e=Math.max(ax,az);if(e<=Math.min(bx,bz)&&e>t+1e-7&&e<te)te=e;}
   if(!isFinite(te)||te>=d-1e-6)return true;const h=enHueco(-1,px+ux*te,pz+uz*te);if(!h)return false;k=h.a===-1?h.b:h.a;t=te;}}
 return false;}

// LOS HUECOS A LA CALLE A LOS QUE LLEGA LA VISTA (2026-11-24, «primero el recorte»: lo de afuera, desde adentro, sólo por ahí): de un
// resultado de cuartosVisibles, cada hueco que da a la calle por el que pasó la vista, con su punto medio y los abanicos que pasaron (en
// rumbos absolutos, atan2(z, x)). Es lo que engine/visibles.js visiblesAdentro recibe en op.pasos.
export function pasosALaCalle(C){const por=new Map();for(const p of C.pasos){if(p.a!==-1)continue;const h=p.hueco,k=h.x0+','+h.z0+','+h.x1+','+h.z1;
  let o=por.get(k);if(!o)por.set(k,o={mx:(h.x0+h.x1)/2,mz:(h.z0+h.z1)/2,tipo:h.tipo,i:h.i,piezas:[]});o.piezas.push([p.c+p.a0,p.c+p.a1]);}
 return [...por.values()];}
