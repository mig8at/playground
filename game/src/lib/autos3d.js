// LOS AUTOS, CON SUS NIVELES DE DETALLE (2026-11-26, Miguel: «una mesa para los autos… varias versiones de diseños de carros… con un slider de
// cómo pierde triángulos cuando está lejos… así ya quedan optimizados para meterlos al mapa: lejos, pocos triángulos; cerca, muchos más»).
// Cada diseño se arma por cálculo, de su perfil de costado —la carrocería de abajo y la cabina de vidrio, extruidas a lo ancho—, en las
// medidas del catálogo (engine/concesionario.js CARROS), y en NIVELES (el taxi, la patrulla y el bus se fueron el 2026-12-05):
//  · 0, entero (2026-11-26, «más detalle y más bonitos, pero cuadraditos»): la carrocería cuadrada con chaflanes, la cabina hueca con sus
//    parantes y vidrios que de cerca se ven transparentes, el interior (tablero, timón, asientos), las juntas de las puertas con sus manijas, el
//    estribo, los guardabarros, ruedas de 12 lados con su tapa, faros, stops, parachoques, parrilla, espejos y placas;
//  · 1: la misma carrocería con menos cortes, la cabina cerrada con vidrios oscuros, ruedas de 8 lados, faros y stops;
//  · 2: el perfil sin pasos de rueda, ventanas lisas, ruedas de 6 lados;
//  · 3: dos cajas —la de abajo y la cabina—, 24 triángulos.
// El nivel lo da cuánto mide el auto en la pantalla (AUTOS_DETALLE.px, como las plantas desde el dron): con la cámara del juego a pie, un
// carro va entero hasta unos 12 m, en el nivel 1 hasta 29, en el 2 hasta 72 y después es su caja.
// Cada nivel son tres geometrías, para instanciar: `pintura` —lo que va del color del auto: la carrocería, la cabina, los espejos; en blanco,
// así el color de cada instancia es el suyo—, `fijo` —ruedas, faros, interior…, con su color en los vértices, sin teñir— y `vidrio` —los
// vidrios del nivel 0, con materialVidrio—.
// Marco: +z hacia adelante, +y arriba, x a lo ancho; el centro de la caja a ras del suelo (como los salones del concesionario).
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {CARROS} from '../engine/concesionario.js';

export const NIVELES=4;
export const AUTOS_DETALLE={px:[60,25,10],vuelve:1.15};
// (cuántos píxeles de alto mide algo de `alto` m a `d` m, con una pantalla de `altoPantalla` px y ese campo de visión vertical)
export const pixelesAuto=(alto,d,altoPantalla=720,fov=72)=>alto*altoPantalla/(2*Math.tan(fov*Math.PI/360)*Math.max(.1,d));
// (el nivel por píxeles, viniendo de `antes`, con margen para no titilar en el borde)
export function nivelAuto(px,antes=0){const U=AUTOS_DETALLE.px;let k=Math.min(antes,U.length);while(k<U.length&&px<U[k])k++;while(k>0&&px>U[k-1]*AUTOS_DETALLE.vuelve)k--;return k;}

// LOS DISEÑOS: medidas y perfil. Las fracciones van a lo largo, de atrás (0) a adelante (1): ws, base del parabrisas; rf, techo adelante;
// rb, techo atrás; rw, base de la luneta. cintura: la línea de abajo de las ventanas, sobre el alto; capo: cuánto baja la trompa.
const C=id=>CARROS.find(c=>c.id===id);
export const DISENOS=[
 {id:'compacto',nombre:'Compacto',frente:'clasico',...med(C('compacto')),forma:{ws:.68,rf:.54,rb:.1,rw:.03,cintura:.56,capo:.12,cola:.1,puertas:4},rueda:.3},
 {id:'sedan',nombre:'Sedán',frente:'clasico',...med(C('sedan')),forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05,puertas:4},rueda:.31},
 {id:'deportivo',nombre:'Deportivo',frente:'deportivo',...med(C('deportivo')),forma:{ws:.6,rf:.44,rb:.24,rw:.07,cintura:.55,capo:.1,cola:.06,puertas:2},rueda:.29},
 {id:'camioneta',nombre:'Camioneta',frente:'utilitario',...med(C('camioneta')),forma:{ws:.72,rf:.63,rb:.07,rw:.03,cintura:.6,capo:.1,cola:.06,puertas:4},rueda:.37},
 {id:'pickup',nombre:'Pickup',frente:'utilitario',...med(C('pickup')),forma:{ws:.74,rf:.65,rb:.43,rw:.41,cintura:.58,capo:.1,cola:.02,platon:.38,puertas:2},rueda:.38}];
function med(c){return {len:c.largo,wid:c.ancho,alto:c.alto,color:c.color};}
export const disenoDe=id=>DISENOS.find(d=>d.id===id)||DISENOS[1];

// ---- las piezas: todas sin índice, con posición, normal y color ----
// ---- las piezas: todas sin índice, con posición, normal plana y color ----
const COL={vidrio:[.11,.16,.21],llanta:[.08,.08,.09],tapa:[.66,.68,.71],tapaOsc:[.42,.44,.47],cubo:[.30,.32,.35],faro:[.96,.94,.84],stop:[.78,.14,.12],reversa:[.92,.91,.86],negro:[.11,.11,.12],parachoques:[.19,.20,.21],placa:[.9,.9,.88],
 amarillo:[.98,.8,.1],azul:[.1,.3,.95],rojo:[.95,.12,.1],naranja:[.98,.64,.16],blanco:[1,1,1]};
// (2026-12-07, mejoras-3d/vehiculos.md §13: siempre recalcular normales planas tras toNonIndexed para que ruedas, timón y loft compartan facetas low poly)
function limpiar(g,col){g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(k!=='position')g.deleteAttribute(k);g.computeVertexNormals();
 const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set(col||COL.blanco,i*3);g.setAttribute('color',new THREE.BufferAttribute(a,3));return g;}
// (un perfil de costado —[z, y]— extruido a lo ancho, de x0 a x1)
function extruir(pts,x0,x1,col){const s=new THREE.Shape(pts.map(([z,y])=>new THREE.Vector2(z,y)));const g=new THREE.ExtrudeGeometry(s,{depth:x1-x0,bevelEnabled:false,curveSegments:1,steps:1});g.rotateY(-Math.PI/2);g.translate(x1,0,0);return limpiar(g,col);}
const caja=(w,h,d,x,y,z,col)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return limpiar(g,col);};
// (la rueda: el cilindro abierto y sólo la cara de afuera —la de adentro no se ve nunca—, y en el nivel 0 la tapa)
// (la rueda: en LOD 0, 10 lados con hombro biselado de goma, garganta hundida —dish— y tapacubo hexagonal; en LOD 1/2, cilindro y cara)
function rueda(r,w,lados,x,y,z,tapa){const sg=Math.sign(x),t0=(1.5*Math.PI)%(2*Math.PI/lados);
 const cil=(rTop,rBot,h,dx,col)=>{const g=new THREE.CylinderGeometry(rTop,rBot,h,lados,1,true,t0);g.rotateZ(Math.PI/2);g.translate(x+dx,y,z);return limpiar(g,col);};
 const out=[cil(r,r,tapa?w*.76:w,0,COL.llanta)];
 if(tapa){
  const rA=sg>0?r:r*.84,rB=sg>0?r*.84:r;
  out.push(cil(rA,rB,w*.12,sg*w*.44,COL.llanta));
  const anillo=new THREE.RingGeometry(r*.62,r*.84,lados,1,t0);anillo.rotateY(sg*Math.PI/2);anillo.translate(x+sg*w*.50,y,z);out.push(limpiar(anillo,COL.llanta));
  // Garganta hundida (dish) hacia adentro de la llanta, con normales mirando al observador
  const xOut=x+sg*w*.50,xIn=x+sg*(w*.50-.045),r1=r*.62,r2=r*.54;
  for(let k=0;k<lados;k++){
   const a0=t0+2*Math.PI*k/lados,a1=t0+2*Math.PI*(k+1)/lados,am=(a0+a1)/2;
   const p=(xx,rr,a)=>[xx,y+rr*Math.sin(a),z+rr*Math.cos(a)];
   out.push(quad(p(xOut,r1,a0),p(xOut,r1,a1),p(xIn,r2,a1),p(xIn,r2,a0),[sg*.4,-Math.sin(am),-Math.cos(am)],COL.tapaOsc));
  }
  const fondo=new THREE.CircleGeometry(r2,lados,t0);fondo.rotateY(sg*Math.PI/2);fondo.translate(xIn,y,z);out.push(limpiar(fondo,COL.tapa));
  const cubo=new THREE.CylinderGeometry(r*.16,r*.16,.032,6,1,false);cubo.rotateZ(Math.PI/2);cubo.translate(x+sg*(w*.50-.028),y,z);out.push(limpiar(cubo,COL.cubo));
 }else{
  const cara=new THREE.CircleGeometry(r,lados,t0);cara.rotateY(sg*Math.PI/2);cara.translate(x+sg*w/2,y,z);out.push(limpiar(cara,COL.llanta));
  if(lados>=8){const t=new THREE.CircleGeometry(r*.56,lados,t0);t.rotateY(sg*Math.PI/2);t.translate(x+sg*(w/2+.004),y,z);out.push(limpiar(t,COL.tapa));}
 }
 return out;}
// (un polígono plano en el costado: [z, y], en x, mirando hacia afuera —el signo de x—)
function costado(pts,x,col){const s=new THREE.Shape(pts.map(([z,y])=>new THREE.Vector2(x>0?-z:z,y)));const g=new THREE.ShapeGeometry(s);g.rotateY(x>0?Math.PI/2:-Math.PI/2);g.translate(x,0,0);return limpiar(g,col);}
// (un cuadrilátero en 3D, mirando hacia `n`)
function quad(a,b,c,d,n,col){const g=new THREE.BufferGeometry(),A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),Cc=new THREE.Vector3(...c),D=new THREE.Vector3(...d);
 const cr=new THREE.Vector3().subVectors(B,A).cross(new THREE.Vector3().subVectors(Cc,A)),P=cr.dot(new THREE.Vector3(...n))>=0?[A,B,Cc,A,Cc,D]:[A,Cc,B,A,D,Cc];
 g.setAttribute('position',new THREE.Float32BufferAttribute(P.flatMap(v=>[v.x,v.y,v.z]),3));return limpiar(g,col);}
// (cabina trapezoidal con tumblehome —inclinación hacia adentro arriba— para LOD 1 y LOD 2: evita que el auto se «infle» al alejarse)
function prismaCabina(d,hwB,hwT,pintura,fijo){
 const {len:L,alto}=d,F=d.forma,c=alto*F.cintura,z=f=>-L/2+f*L;
 const zws=z(F.ws),zrf=z(F.rf),zrb=z(F.rb),zrw=z(F.rw);
 pintura.push(quad([-hwT,alto,zrb],[hwT,alto,zrb],[hwT,alto,zrf],[-hwT,alto,zrf],[0,1,0]));
 for(const sx of [-1,1]){
  const n=[sx*(alto-c),hwB-hwT,0],l=Math.hypot(n[0],n[1]),ox=n[0]/l*.005,oy=n[1]/l*.005;
  pintura.push(quad([sx*hwB,c,zrw],[sx*hwB,c,zws],[sx*hwT,alto,zrf],[sx*hwT,alto,zrb],n));
  const t0=.12,t1=.86,x0=sx*(hwB+(hwT-hwB)*t0)+ox,x1=sx*(hwB+(hwT-hwB)*t1)+ox,y0=c+(alto-c)*t0+oy,y1=c+(alto-c)*t1+oy;
  const fr=t=>zws+(zrf-zws)*t-.08,at=t=>zrw+(zrb-zrw)*t+.08;
  fijo.push(quad([x0,y0,at(t0)],[x0,y0,fr(t0)],[x1,y1,fr(t1)],[x1,y1,at(t1)],n,COL.vidrio));
 }
 const nf=[0,zws-zrf,alto-c],nr=[0,zrb-zrw,-(alto-c)];
 pintura.push(quad([-hwB,c,zws],[hwB,c,zws],[hwT,alto,zrf],[-hwT,alto,zrf],nf),quad([-hwB,c,zrw],[hwB,c,zrw],[hwT,alto,zrb],[-hwT,alto,zrb],nr));
 for(const [zb,zt,nn] of [[zws,zrf,nf],[zrw,zrb,nr]]){
  const l=Math.hypot(nn[1],nn[2]),oy=nn[1]/l*.005,oz=nn[2]/l*.005,xb=hwB-.09,xt=hwT-.09,y0=c+.06,y1=alto-.07;
  const z0=zb+(zt-zb)*.08+oz,z1=zb+(zt-zb)*.88+oz;
  fijo.push(quad([-xb,y0+oy,z0],[xb,y0+oy,z0],[xt,y1+oy,z1],[-xt,y1+oy,z1],nn,COL.vidrio));
 }
}
// (ceja de guardabarros sobre un paso de rueda: 5 segmentos, 20 tris por rueda)
function cejaRueda(cz,r,ra,xBase,sx,col,sal=.028,grueso=.05,seg=5){
 const out=[],rOut=ra+grueso,a0=-Math.PI*.04,a1=Math.PI*1.04;
 for(let k=0;k<seg;k++){
  const t0=a0+(a1-a0)*k/seg,t1=a0+(a1-a0)*(k+1)/seg,tm=(t0+t1)/2;
  const p=(rr,t,dx)=>[xBase+sx*dx,Math.max(.17,r+rr*Math.sin(t)),cz+rr*Math.cos(t)];
  out.push(quad(p(ra,t0,sal),p(ra,t1,sal),p(rOut,t1,sal*.45),p(rOut,t0,sal*.45),[sx,0,0],col),
   quad(p(ra,t0,0),p(ra,t1,0),p(ra,t1,sal),p(ra,t0,sal),[0,-Math.sin(tm),-Math.cos(tm)],COLI.junta));
 }
 return out;}
// (parachoques envolvente con chaflán de esquina: abraza 20 cm el costado y sobresale 3.2 cm sin salirse de holgura)
function parachoques(hw,zExt,sgZ,y0,h,col){
 const z0=zExt+sgZ*.032,z1=zExt-sgZ*.04,z2=zExt-sgZ*.20,x0=hw-.13,x1=hw+.018;
 const pts=[[-x1,z2],[-x1,z1],[-x0,z0],[x0,z0],[x1,z1],[x1,z2]],out=[];
 for(let i=0;i<pts.length-1;i++){
  const [ax,az]=pts[i],[bx,bz]=pts[i+1],nx=(bz-az)*sgZ,nz=-(bx-ax)*sgZ;
  out.push(quad([ax,y0,az],[bx,y0,bz],[bx,y0+h,bz],[ax,y0+h,az],[nx,0,nz],col),
   quad([ax,y0+h,az],[bx,y0+h,bz],[bx*.94,y0+h,bz-sgZ*.045],[ax*.94,y0+h,az-sgZ*.045],[0,1,0],col));
 }
 return out;}
// (placa de sombra de contacto bajo el chasis: 2 tris en LOD 0..2, ancla el carro al asfalto)
const sombraContacto=(W,L)=>quad([-(W/2-.08),.018,-(L/2-.10)],[W/2-.08,.018,-(L/2-.10)],[W/2-.08,.018,L/2-.10],[-(W/2-.08),.018,L/2-.10],[0,1,0],[.05,.05,.06]);

// EL PERFIL DE ABAJO: el piso con los pasos de rueda (arcos de `seg` tramos, o ninguno), la trompa con el capó, la cola con el baúl.
function perfilAbajo(d,seg){const {len:L,alto}=d,F=d.forma,cl=.17,cint=alto*F.cintura,r=d.rueda,zr=ruedasZ(d),ra=r+.06,out=[];
 const zf=L/2,zb=-L/2,z=f=>zb+f*L;
 out.push([zb+.08,cl]);
 for(const c of [-zr,zr]){if(seg){const a=Math.asin(Math.min(1,(r-cl)/ra));for(let k=0;k<=seg;k++){const t=Math.PI+a-(Math.PI+2*a)*k/seg;out.push([c+ra*Math.cos(t),r+ra*Math.sin(t)]);}}}
 out.push([zf-.08,cl],[zf,cl+.14],[zf,cint-F.capo-.06],[zf-.18,cint-F.capo+.02],[z(F.ws),cint]);
 out.push([z(F.rw),cint],[zb+.12,cint-F.cola],[zb,cint-F.cola-.12],[zb,cl+.12]);
 return out;}
const ruedasZ=d=>d.len*.31;
// LA CABINA: el trapecio de los vidrios, un poco más angosta que la carrocería.
function perfilCabina(d){const {len:L,alto}=d,F=d.forma,cint=alto*F.cintura,z=f=>-L/2+f*L;return [[z(F.rw),cint-.01],[z(F.ws),cint-.01],[z(F.rf),alto],[z(F.rb),alto]];}

// UN AUTO EN UN NIVEL: {pintura, fijo, tris}
const memo=new Map();
export function geometriaAuto(id,nivel){const k=id+':'+nivel;if(memo.has(k))return memo.get(k);const d=disenoDe(id),r=nivel<=1?autoCerca(d,nivel):auto(d,nivel);
 const unir=gs=>gs?.length?mergeGeometries(gs):limpiar(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([],3)));
 const g={pintura:unir(r.pintura),fijo:unir(r.fijo),vidrio:unir(r.vidrio),ojos:r.ojos||[]};g.tris=(g.pintura.attributes.position.count+g.fijo.attributes.position.count+g.vidrio.attributes.position.count)/3;
 const bb=new THREE.Box3();for(const x of [g.pintura,g.fijo,g.vidrio]){x.computeBoundingBox();if(x.attributes.position.count)bb.union(x.boundingBox);}g.caja=bb;memo.set(k,g);return g;}

function auto(d,n){const {len:L,wid:W,alto}=d,F=d.forma,cint=alto*F.cintura,gw=W-.14,pintura=[],fijo=[],r=d.rueda,zr=ruedasZ(d),z=f=>-L/2+f*L;
 if(n>=3){// silueta low poly de 20 triángulos (≤ TOPE.caja = 24): base con capó inclinado + cabina trapezoidal sin tapas ocultas
  const hw=W/2,hwb=gw/2,hwt=gw/2-.13,y0=.15;
  pintura.push(
   quad([-hw,y0,L/2],[hw,y0,L/2],[hw,cint-F.capo,L/2],[-hw,cint-F.capo,L/2],[0,0,1]),
   quad([hw,y0,-L/2],[-hw,y0,-L/2],[-hw,cint-F.cola,-L/2],[hw,cint-F.cola,-L/2],[0,0,-1]),
   quad([hw,y0,L/2],[hw,y0,-L/2],[hw,cint-F.cola,-L/2],[hw,cint-F.capo,L/2],[1,0,0]),
   quad([-hw,y0,-L/2],[-hw,y0,L/2],[-hw,cint-F.capo,L/2],[-hw,cint-F.cola,-L/2],[-1,0,0]),
   quad([-hw,cint-F.cola,-L/2],[hw,cint-F.cola,-L/2],[hw,cint-F.capo,L/2],[-hw,cint-F.capo,L/2],[0,1,0]),
   quad([-hwt,alto,z(F.rb)],[hwt,alto,z(F.rb)],[hwt,alto,z(F.rf)],[-hwt,alto,z(F.rf)],[0,1,0]),
   quad([-hwb,cint,z(F.ws)],[hwb,cint,z(F.ws)],[hwt,alto,z(F.rf)],[-hwt,alto,z(F.rf)],[0,.6,.8]),
   quad([hwb,cint,z(F.rw)],[-hwb,cint,z(F.rw)],[-hwt,alto,z(F.rb)],[hwt,alto,z(F.rb)],[0,.5,-.8]),
   quad([hwb,cint,z(F.ws)],[hwb,cint,z(F.rw)],[hwt,alto,z(F.rb)],[hwt,alto,z(F.rf)],[1,.3,0]),
   quad([-hwb,cint,z(F.rw)],[-hwb,cint,z(F.ws)],[-hwt,alto,z(F.rf)],[-hwt,alto,z(F.rb)],[-1,.3,0])
  );
  return {pintura,fijo};}
 const P=perfilAbajo(d,0);
 pintura.push(extruir(P,-W/2,W/2));
 if(F.platon)fijo.push(quad([-W/2+.08,cint-.25,-L/2+.15],[W/2-.08,cint-.25,-L/2+.15],[W/2-.08,cint-.25,z(F.rw)-.08],[-W/2+.08,cint-.25,z(F.rw)-.08],[0,1,0],COL.negro));
 prismaCabina(d,gw/2,gw/2-.13,pintura,fijo);
 const lados=6,rw=.22;for(const sx of [-1,1])for(const sz of [-1,1])fijo.push(...rueda(r,rw,lados,sx*(W/2-rw/2+.01),r,sz*zr,false));
 fijo.push(sombraContacto(W,L));
 return {pintura,fijo};}

// ======== DE CERCA: LA CARROCERÍA REDONDEADA, LAS PUERTAS, EL INTERIOR Y LOS VIDRIOS (2026-11-26, Miguel: «haz los carros más redondeados y
// bonitos, agrega detalles de puertas… en los carros y buses uno va a poder entrar, la idea es ver eso… las ventanas, que a lo lejos se
// difuminen y queden borrosas y cuando alguien se acerca se vean transparentes») ========
// (Miguel, el mismo día: «nada de formas redondas… casi cuadrados, low poly, como los tenías, pero con más detalle y más bonitos»): la
// carrocería de abajo es un LOFT —una sección por cada corte a lo largo, unidas— CUADRADO: la sección tiene los costados rectos, un solo
// chaflán en cada hombro (HOMBRO.radio) y el techo plano; a lo largo, el alto sigue el capó, la cintura y el baúl en tramos rectos entre sus
// puntos (y se corta justo en ellos), el de abajo sube en los pasos de rueda en pocos tramos, y en las puntas un chaflán recoge las esquinas.
// Sombreado plano: cada cara, su color.
// En el nivel 0 la cabina es hueca: techo, parantes (A, B si tiene cuatro puertas, C) y vidrios aparte —la geometría `vidrio`, que se dibuja
// con materialVidrio: transparente de cerca y opaca, como empañada, de lejos—; adentro, el tablero, el timón y los espaldares con su cabecera
// (lo que se ve por encima de la cintura), y la tapa de la carrocería entre los vidrios en el color del interior. Por fuera: las juntas de
// las puertas, las manijas, el estribo oscuro, el guardabarros oscuro detrás de cada rueda, faros, stops, parrilla, parachoques y placas.
// `ojos`: el punto de vista sentado en cada asiento (el del conductor primero), para subirse.
// ======== DE CERCA: LA CARROCERÍA CON CINTURA, TUCK-IN, CABINA HUECA, RUEDAS CON PROFUNDIDAD E IDENTIDAD POR ARQUETIPO ========
export const HOMBRO={radio:.11};
const COLI={interior:[.2,.2,.22],silla:[.3,.29,.28],tablero:[.13,.13,.14],cromo:[.78,.79,.8],junta:[.08,.08,.09]};
const suave=t=>t;// (tramos rectos: low poly)
function curva(keys){const K=[];for(const k of keys)if(!K.length||k[0]>K.at(-1)[0]+1e-4)K.push(k);
 return t=>{if(t<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(t<=K[i][0]){const [t0,y0]=K[i-1],[t1,y1]=K[i];return y0+(y1-y0)*suave((t-t0)/(t1-t0));}return K.at(-1)[1];};}
// (la forma de un diseño: funciones de z para el alto de arriba y de abajo de la carrocería, y su medio ancho)
function formaDe(d){const {len:L,wid:W,alto}=d,F=d.forma,cl=d.frente==='utilitario'?.21:.17,cint=alto*F.cintura,r=d.rueda,zr=ruedasZ(d),ra=r+.06,t=z=>(z+L/2)/L;
 const top=curva(F.platon?[[0,cint-.38],[F.platon,cint-.38],[F.platon+.012,cint],[F.ws,cint],[.955,cint-F.capo],[1,cint-F.capo-.11]]:[[0,cint-F.cola-.13],[.045,cint-F.cola],[Math.max(.06,F.rw),cint],[F.ws,cint],[.955,cint-F.capo],[1,cint-F.capo-.11]]);
 const base=curva([[0,cl+.14],[.05,cl],[.95,cl],[1,cl+.16]]),arriba=z=>top(t(z));
 const claves=(F.platon?[0,F.platon,F.platon+.012,F.ws,.955,1]:[0,.045,Math.max(.06,F.rw),F.ws,.955,1]).concat([.05,.95]);
 const abajo=z=>{let y=base(t(z));for(const c of [-zr,zr]){const dz=z-c;if(Math.abs(dz)<ra)y=Math.max(y,r+Math.sqrt(ra*ra-dz*dz));}return Math.min(y,arriba(z)-HOMBRO.radio-.03);};
 // (estrechamiento en planta desde los ejes —u0 = .72—: trompa y cola se afinan; zona de puertas queda paralela y pintable)
 const ancho=z=>{const u=Math.abs(2*z/L),frente=z>0;
  const k1=Math.max(0,(u-.72)/.22)*(frente?.055:.035),k2=Math.max(0,(u-.94)/.06)*.055;
  return W/2*(1-Math.min(.12,k1+k2));};
 return {L,W,alto,cl,cint,r,zr,ra,arriba,abajo,ancho,z:f=>-L/2+f*L,claves};}
// (una sección: puntos [x, y] y el tipo de cada tramo —del punto i al i+1, cerrando—: lado, hombro, techo, piso)
// (sección transversal con tuck-in inferior —rocker— en el zócalo: rompe el ladrillo lateral manteniendo el paño de puerta plano)
function seccion(hw,yb,yt,rs,ns,cl=.17){
 const yZ=Math.min(Math.max(yb,cl+.14),yt-rs-.02),tuck=yb<cl+.06?.06:0;
 const P=[[hw-tuck,yb],[hw,yZ],[hw,yt-rs]],T=['zocalo','lado'];
 for(let k=1;k<=ns;k++){const a=Math.PI/2*k/ns;P.push([hw-rs+rs*Math.cos(a),yt-rs+rs*Math.sin(a)]);T.push('hombro');}
 P.push([-(hw-rs),yt]);T.push('techo');
 for(let k=1;k<=ns;k++){const a=Math.PI/2+Math.PI/2*k/ns;P.push([-(hw-rs)+rs*Math.cos(a),yt-rs+rs*Math.sin(a)]);T.push('hombro');}
 P.push([-hw,yZ],[-(hw-tuck),yb]);T.push('lado','zocalo','piso');return {P,T};}
// (el loft: secciones en las z dadas; `cubo(tipo, z)` dice a qué geometría va cada triángulo; tapas planas en las puntas)
function loft(zs,sec,cubo,tapas=true){const S=zs.map(z=>sec(z)),n=S[0].P.length,pos=[],idx=[],dest=[];
 S.forEach((s,j)=>{for(const [x,y] of s.P)pos.push(x,y,zs[j]);});
 for(let j=0;j<zs.length-1;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n,c=(j+1)*n+(i+1)%n,e=(j+1)*n+i,k=cubo(S[0].T[i],(zs[j]+zs[j+1])/2);idx.push(a,c,b,a,e,c);dest.push(k,k);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
 // (¿las normales para afuera? el techo tiene que mirar hacia arriba)
 {const iT=S[0].T.indexOf('techo'),N=g.attributes.normal;if(iT>=0&&N.getY(Math.floor(zs.length/2)*n+iT)<0){for(let q=0;q<idx.length;q+=3){const t=idx[q+1];idx[q+1]=idx[q+2];idx[q+2]=t;}g.setIndex(idx);g.computeVertexNormals();}}
 const P=g.attributes.position.array,out={};
 for(let q=0;q<idx.length;q+=3){const k=dest[q/3],o=out[k]||(out[k]={p:[]});for(let u=0;u<3;u++){const v=idx[q+u];o.p.push(P[v*3],P[v*3+1],P[v*3+2]);}}
 /* (sombreado plano: cada triángulo con su normal; los degenerados —un tramo de largo cero— se descartan) */
 const res={};for(const [k,o] of Object.entries(out)){const p=[];for(let q=0;q<o.p.length;q+=9){const a=new THREE.Vector3(o.p[q],o.p[q+1],o.p[q+2]),b=new THREE.Vector3(o.p[q+3],o.p[q+4],o.p[q+5]),c=new THREE.Vector3(o.p[q+6],o.p[q+7],o.p[q+8]);if(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()>1e-10)p.push(...o.p.slice(q,q+9));}const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(p,3));G.computeVertexNormals();res[k]=G;}
 if(tapas)for(const [j,sg] of [[0,-1],[zs.length-1,1]]){const s=S[j],cx=0,cy=s.P.reduce((a,p)=>a+p[1],0)/n,ps=[];for(let i=0;i<n;i++){const a=s.P[i],b=s.P[(i+1)%n];ps.push([cx,cy,zs[j]],[a[0],a[1],zs[j]],[b[0],b[1],zs[j]]);}
  const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(ps.flat(),3));G.computeVertexNormals();if(G.attributes.normal.getZ(0)*sg<0){const a=G.attributes.position.array;for(let q=0;q<a.length;q+=9)for(let c=0;c<3;c++){const t=a[q+3+c];a[q+3+c]=a[q+6+c];a[q+6+c]=t;}G.computeVertexNormals();}
  res.tapa=res.tapa?mergeGeometries([res.tapa,G]):G;}
 return res;}
// (una barra entre dos puntos: ancho a lo largo del auto, grosor hacia `afuera`)
function barra(a,b,ancho,grosor,afuera,col){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),Y=B.clone().sub(A),L=Y.length();Y.normalize();const X=new THREE.Vector3(...afuera).normalize(),Z=new THREE.Vector3().crossVectors(X,Y).normalize();X.crossVectors(Y,Z).normalize();
 const g=new THREE.BoxGeometry(grosor,L,ancho);g.applyMatrix4(new THREE.Matrix4().makeBasis(X,Y,Z).setPosition(A.clone().add(B).multiplyScalar(.5)));return limpiar(g,col);}
// (las z donde se cortan las secciones: parejas a lo largo, y más en los pasos de rueda y en las puntas)
// (las z donde se cortan las secciones: podando cortes redundantes en los extremos para ahorrar triángulos)
function cortes(f,n){const L=f.L,zs=new Set();for(const t of f.claves)zs.add(+(-L/2+L*t).toFixed(4));
 const A=n===0?5:3;for(const c of [-f.zr,f.zr]){for(let k=0;k<=A;k++)zs.add(+(c-f.ra+2*f.ra*k/A).toFixed(4));for(const s of [-1,1])zs.add(+(c+s*(f.ra+.008)).toFixed(4));}
 return [...zs].sort((a,b)=>a-b);}

function autoCerca(d,n){const f=formaDe(d),F=d.forma,{L,W,alto,cl,cint,r,zr,ra}=f,z=f.z,pintura=[],fijo=[],vidrio=[],ojos=[],ns=1,rs=n===0?HOMBRO.radio:.11;
 const zws=z(F.ws),zrf=z(F.rf),zrb=z(F.rb),zrw=z(F.rw),cabina=zz=>zz>zrw-.02&&zz<zws+.02,platon=zz=>!!F.platon&&zz<z(F.platon);
 // la carrocería de abajo
 // la carrocería de abajo (zócalo oscuro en fijo para acentuar el tuck-in y mantener el paño de puerta limpio)
 const C=loft(cortes(f,n),zz=>seccion(f.ancho(zz),f.abajo(zz),f.arriba(zz),rs,ns,cl),(tipo,zz)=>tipo==='zocalo'?'zocalo':tipo==='techo'&&((n===0&&cabina(zz))||platon(zz))?'interior':'pintura');
 if(C.pintura)pintura.push(limpiar(C.pintura));if(C.tapa)pintura.push(limpiar(C.tapa));if(C.interior)fijo.push(limpiar(C.interior,COLI.interior));if(C.zocalo)fijo.push(limpiar(C.zocalo,COLI.junta));
 const hwM=f.ancho(0),hwB=hwM-rs-.012,hwT=hwB-.13,yT=alto-.07;
 if(F.platon){const zp=z(F.platon),lp=zp+L/2;for(const sx of [-1,1])pintura.push(caja(.06,.38,lp-.04,sx*(f.ancho(-L/4)-.03),cint-.19,-L/2+lp/2+.02));pintura.push(caja(2*f.ancho(-L/2+.05)-.06,.38,.06,0,cint-.19,-L/2+.06));}
 if(n===1){// cabina trapezoidal consistente con LOD 0
  prismaCabina(d,hwB,hwT,pintura,fijo);
 }else{// LA CABINA HUECA: techo, parantes (con parante C trapezoidal), largueros superiores y vidrios empotrados 2 cm
  const zb=F.puertas===4?(zrf+zrb)/2+.06:null,rT=.06;
  const T=loft([zrb,zrf].map(v=>+v.toFixed(4)),()=>{const P=[[hwT,yT]],Tt=[];for(let k=0;k<=1;k++){const a=Math.PI/2*k/1;P.push([hwT-rT+rT*Math.cos(a),alto-rT+rT*Math.sin(a)]);Tt.push('hombro');}
   for(let k=0;k<=1;k++){const a=Math.PI/2+Math.PI/2*k/1;P.push([-(hwT-rT)+rT*Math.cos(a),alto-rT+rT*Math.sin(a)]);Tt.push(k===0?'techo':'hombro');}P.push([-hwT,yT]);Tt.push('hombro','piso');P.shift();P.unshift([hwT,yT]);return {P,T:Tt};},(tipo)=>tipo==='piso'?'interior':'pintura');
  if(T.pintura)pintura.push(limpiar(T.pintura));if(T.tapa)pintura.push(limpiar(T.tapa));if(T.interior)fijo.push(limpiar(T.interior,COLI.interior));
  const par=(zBase,zTop,ancho)=>{for(const sx of [-1,1])pintura.push(barra([sx*hwB,cint,zBase],[sx*hwT,yT+.02,zTop],ancho,.05,[sx,0,0]));};
  // (la moldura negra al pie de los vidrios, todo alrededor de la cabina)
  par(zws,zrf,.085);par(zrw,zrb,F.rw<.06?.15:.12);if(zb!=null)for(const sx of [-1,1])fijo.push(barra([sx*hwB,cint,zb],[sx*hwT,yT+.02,zb-.04],.075,.045,[sx,0,0],COLI.junta));
  // Moldura negra al pie de los vidrios
  for(const sx of [-1,1])fijo.push(caja(.04,.035,zws-zrw,sx*(hwB+.01),cint+.012,(zws+zrw)/2,COLI.junta));
  // los vidrios: parabrisas, luneta y los de los costados (dos por lado con el parante B, o uno)
  // el interior: el tablero, el timón y los asientos (lo que asoma sobre la cintura)
  // Vidrios empotrados 2 cm dentro del marco para rebaje real
  const ins=.02,hbV=hwB-ins,htV=hwT-ins;
  vidrio.push(quad([-hbV,cint,zws-ins],[hbV,cint,zws-ins],[htV,yT,zrf-ins],[-htV,yT,zrf-ins],[0,zws-zrf,alto-cint],COL.blanco),
   quad([-hbV,cint,zrw+ins],[hbV,cint,zrw+ins],[htV,yT,zrb+ins],[-htV,yT,zrb+ins],[0,zrb-zrw,-(alto-cint)],COL.blanco));
  for(const sx of [-1,1]){const xb=sx*hbV,xt=sx*htV;if(zb!=null){vidrio.push(quad([xb,cint,zb],[xb,cint,zws-ins],[xt,yT,zrf-ins],[xt,yT,zb-.04],[sx,0,0],COL.blanco),quad([xb,cint,zrw+ins],[xb,cint,zb],[xt,yT,zb-.04],[xt,yT,zrb+ins],[sx,0,0],COL.blanco));}
   else vidrio.push(quad([xb,cint,zrw+ins],[xb,cint,zws-ins],[xt,yT,zrf-ins],[xt,yT,zrb+ins],[sx,0,0],COL.blanco));}
  // El interior: tablero, timón y asientos
  const dz=zws-.3,xs=hwB-.33;fijo.push(caja(2*hwB-.06,.12,.4,0,cint+.03,dz,COLI.tablero));
  {const t=new THREE.TorusGeometry(.17,.022,3,10);t.rotateX(-.35);t.translate(xs,cint+.2,dz-.28);fijo.push(limpiar(t,COLI.tablero));}
  const espaldar=(x,zz,w)=>{const g=new THREE.BoxGeometry(w,.46,.1);g.translate(0,.23,0);g.rotateX(-.2);g.translate(x,cint-.12,zz);fijo.push(limpiar(g,COLI.silla));const h=new THREE.BoxGeometry(Math.min(.26,w*.5),.16,.09);h.translate(0,.48,-.1);h.rotateX(-.2);h.translate(x,cint-.12,zz);fijo.push(limpiar(h,COLI.silla));};
  const zF=zb!=null?zb-.18:(zrf+zrb)/2-.05;for(const sx of [1,-1]){espaldar(sx*xs,zF,.48);ojos.push({x:sx*xs,y:cint+.4,z:zF+.08});}
  const zR=Math.max(zrw+.3,zF-.95);if(!F.platon&&zR<zF-.5){espaldar(0,zR,2*hwB-.26);ojos.push({x:0,y:cint+.42,z:zR+.2});}}
 // las ruedas y lo de afuera
 // Ruedas (10 lados con dish en LOD 0, 8 en LOD 1), guardabarros y cejas de paso de rueda
 const lados=n===0?10:8,rw=.22;for(const sx of [-1,1])for(const sz of [-1,1]){const xw=sx*(f.ancho(sz*zr)-rw/2+.01);fijo.push(...rueda(r,rw,lados,xw,r,sz*zr,n===0));
  if(n===0){
   const pts=[];for(let k=0;k<=5;k++){const a=Math.PI*k/5;pts.push([sz*zr+f.ra*Math.cos(a),r+f.ra*Math.sin(a)]);}pts.push([sz*zr-f.ra,cl]);
   fijo.push(costado([[sz*zr+f.ra,cl],...pts.slice(0,-1).map(p=>[p[0],Math.min(p[1],f.abajo(p[0])+.01)])],sx*(f.ancho(sz*zr)-rw-.04),COLI.junta));
   // Ceja de guardabarros (más ancha en camioneta/pickup)
   const esUtil=d.frente==='utilitario';
   fijo.push(...cejaRueda(sz*zr,r,f.ra,sx*f.ancho(sz*zr),sx,esUtil?COL.negro:COL.parachoques,esUtil?.034:.024,esUtil?.06:.045,5));
  }}
 // Frente y cola: diferenciados por arquetipo (clásico, deportivo, utilitario)
 const yF=f.arriba(L/2),yR=f.arriba(-L/2),hwF=f.ancho(L/2),hwR=f.ancho(-L/2),bF=f.abajo(L/2),bR=f.abajo(-L/2);
  // las puertas: las juntas (verticales, a ras del costado), las manijas y el estribo
 if(n===1){
  for(const sx of [-1,1]){fijo.push(caja(.34,.1,.04,sx*(hwF-.25),yF-.08,L/2-.005,COL.faro),caja(.32,.11,.04,sx*(hwR-.24),yR-.08,-L/2+.005,COL.stop));}
 }else{
  const zF=L/2+.006,zR=-L/2-.006,esDep=d.frente==='deportivo',esUtil=d.frente==='utilitario';
  const yf=yF-(esDep?.075:.09),fh=esDep?.045:esUtil?.065:.055,xf=hwF-.08;
  // Máscara frontal oscura de lado a lado (2 tris) + ópticas biseladas con intermitentes ámbar
  fijo.push(quad([-xf,yf-fh-.01,zF],[xf,yf-fh-.01,zF],[xf,yf+fh+.01,zF],[-xf,yf+fh+.01,zF],[0,0,1],COL.negro));
  for(const sx of [-1,1]){
   const xIn=sx*(hwF-(esDep?.46:.40)),xOut=sx*(hwF-.14),xInt=sx*(hwF-.055);
   fijo.push(
    quad([xIn,yf-fh,zF+.005],[xOut,yf-fh,zF+.005],[xOut,yf+fh+(esDep?.015:0),zF+.005],[xIn,yf+fh-(esDep?.015:0),zF+.005],[0,0,1],COL.faro),
    quad([xOut,yf-fh,zF+.005],[xInt,yf-fh+.01,zF-.012],[xInt,yf+fh,zF-.012],[xOut,yf+fh+(esDep?.015:0),zF+.005],[sx*.4,0,.9],COL.naranja)
   );
  }
  if(esUtil){// 3 barrotes cromados verticales en parrilla utilitaria
   for(const gx of [-.18,0,.18])fijo.push(quad([gx-.015,yf-fh,zF+.006],[gx+.015,yf-fh,zF+.006],[gx+.015,yf+fh,zF+.006],[gx-.015,yf+fh,zF+.006],[0,0,1],COLI.cromo));
  }else if(esDep){// toma baja deportiva + doble escape trasero
   fijo.push(quad([-(hwF-.26),bF+.02,zF+.004],[hwF-.26,bF+.02,zF+.004],[hwF-.22,bF+.10,zF+.004],[-(hwF-.22),bF+.10,zF+.004],[0,0,1],COLI.junta));
   for(const sx of [-1,1])fijo.push(caja(.08,.05,.04,sx*(hwR*.52),bR+.02,-L/2-.01,COLI.cromo));
  }else{// barra horizontal cromada en parrilla clásica
   fijo.push(quad([-(hwF-.44),yf-.01,zF+.006],[hwF-.44,yf-.01,zF+.006],[hwF-.44,yf+.012,zF+.006],[-(hwF-.44),yf+.012,zF+.006],[0,0,1],COLI.cromo));
  }
  // Stops bicolor atrás (rojo arriba, reversa/ámbar abajo) + franja trasera oscura en sedán/deportivo
  const yr=yR-.085,xr=hwR-.08;
  if(d.id==='sedan'||esDep)fijo.push(quad([xr,yr-.055,zR],[-xr,yr-.055,zR],[-xr,yr+.055,zR],[xr,yr+.055,zR],[0,0,-1],COL.negro));
  for(const sx of [-1,1]){
   const xIn=sx*(hwR-.40),xOut=sx*(hwR-.08);
   fijo.push(
    quad([xOut,yr-.005,zR-.005],[xIn,yr-.005,zR-.005],[xIn,yr+.055,zR-.005],[xOut,yr+.055,zR-.005],[0,0,-1],COL.stop),
    quad([xOut,yr-.05,zR-.005],[xIn,yr-.05,zR-.005],[xIn,yr-.005,zR-.005],[xOut,yr-.005,zR-.005],[0,0,-1],COL.reversa)
   );
  }
  // Parachoques envolventes + placas
  fijo.push(...parachoques(hwF,L/2,1,bF-.01,.14,COL.parachoques),...parachoques(hwR,-L/2,-1,bR-.01,.14,COL.parachoques));
  fijo.push(caja(.42,.11,.02,0,bF+.06,L/2+.028,COL.placa),caja(.42,.11,.02,0,yR-.22,-L/2-.004,COL.placa));
  // Remates de silueta por arquetipo (barras de techo SUV, alerón deportivo, barra antivuelco pickup)
  if(d.id==='camioneta'){for(const sx of [-1,1])fijo.push(caja(.045,.05,(zrf-zrb)*.84,sx*(hwT-.07),alto+.025,(zrf+zrb)/2,COLI.junta));}
  if(d.id==='deportivo'){const yA=f.arriba(-L/2+.20);fijo.push(caja(hwR*1.76,.032,.15,0,yA+.085,-L/2+.18,COLI.junta));for(const sx of [-1,1])fijo.push(caja(.04,.085,.09,sx*(hwR*.56),yA+.042,-L/2+.18,COLI.junta));}
  if(d.id==='pickup'){const zBar=zrw-.12,xBar=hwB-.04;fijo.push(barra([xBar,cint,zBar],[xBar,alto-.04,zBar],.055,.055,[1,0,0],COLI.junta),barra([-xBar,cint,zBar],[-xBar,alto-.04,zBar],.055,.055,[-1,0,0],COLI.junta),caja(xBar*2,.055,.055,0,alto-.04,zBar,COLI.junta));}
  // Puertas: juntas, manijas cromadas y espejos retrovisores con brazo oscuro
  const zd0=zr-ra-.07,zd2=F.puertas===4?-zr+ra+.07:Math.max(-zr+ra+.07,zd0-1.3),zb=F.puertas===4?(zrf+zrb)/2+.06:null,juntas=[zd0,zd2,...(zb!=null?[zb]:[])],yS=cl+.14,yA=cint-HOMBRO.radio;
  for(const sx of [-1,1]){const x=zz=>sx*(f.ancho(zz)+.003);
   for(const zj of juntas)fijo.push(quad([x(zj),yS,zj-.008],[x(zj),yS,zj+.008],[x(zj),yA,zj+.008],[x(zj),yA,zj-.008],[sx,0,0],COLI.junta));
   for(const zm of zb!=null?[zb-.16,zd2+.16]:[zd2+.18])fijo.push(caja(.03,.035,.14,sx*(f.ancho(zm)+.012),cint-.2,zm,COLI.cromo));
   fijo.push(caja(.06,.028,.04,sx*(hwB+.05),cint+.065,zws-.14,COLI.junta));
   pintura.push(caja(.11,.075,.12,sx*(hwB+.125),cint+.08,zws-.14));}}
 fijo.push(sombraContacto(W,L));
 return {pintura,fijo,vidrio,ojos};}

// LOS MATERIALES DE LOS AUTOS (2026-12-07, mejoras-3d/vehiculos.md §4): exentos de colorPlano3d.js, con flatShading real y degradado vertical en la pintura.
export function materialPintura(opts={}){
 const m=new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.46,metalness:.20,flatShading:true,...opts});
 m.onBeforeCompile=sh=>{
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vAutoY;').replace('#include <begin_vertex>','#include <begin_vertex>\nvAutoY=position.y;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vAutoY;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=mix(.84,1.06,smoothstep(.15,1.35,vAutoY));');
 };
 m.customProgramCacheKey=()=>'pintura-auto';return m;}
export function materialFijo(opts={}){
 const m=new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.58,metalness:.12,flatShading:true,...opts});
 m.customProgramCacheKey=()=>'fijo-auto';return m;}

// LOS VIDRIOS DE CERCA: transparentes a menos de VIDRIO.cerca m de la cámara, y de ahí a VIDRIO.lejos se van empañando hasta quedar opacos,
// oscuros. Un solo material para todos los autos (la distancia la calcula cada píxel).
// oscuros, con brillo Fresnel suave hacia el cielo. Un solo material para todos los autos.
export const VIDRIO={cerca:3.5,lejos:11,alfaCerca:.14,alfaLejos:.94};
export function materialVidrio(){const u={uCerca:{value:VIDRIO.cerca},uLejos:{value:VIDRIO.lejos},uA0:{value:VIDRIO.alfaCerca},uA1:{value:VIDRIO.alfaLejos}};
 const m=new THREE.MeshStandardMaterial({color:'#b9dcea',roughness:.06,metalness:.4,transparent:true,depthWrite:false,side:THREE.DoubleSide});
 m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,u);sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vDistVidrio;').replace('#include <project_vertex>','#include <project_vertex>\nvDistVidrio=length(mvPosition.xyz);');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vDistVidrio;uniform float uCerca,uLejos,uA0,uA1;').replace('#include <dithering_fragment>','#include <dithering_fragment>\n{float k=smoothstep(uCerca,uLejos,vDistVidrio);float fr=pow(1.0-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.0);gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.14,.18,.22),k*.8)+vec3(.55,.72,.82)*fr*.22;gl_FragColor.a=mix(uA0,uA1,k);}');};
 m.customProgramCacheKey=()=>'vidrio-auto';m.userData.u=u;
 // (modo: 'cerca' —por la distancia—, 'claros' —siempre transparentes— u 'opacos')
 m.userData.modo=modo=>{const C=modo==='claros'?[1e5,1e5+1]:modo==='opacos'?[-2,-1]:[VIDRIO.cerca,VIDRIO.lejos];u.uCerca.value=C[0];u.uLejos.value=C[1];};return m;}

// (LOS LIENZOS —rectángulos pintables pegados a la carrocería, 2026-11-26— se fueron el 2026-11-28: ahora se pinta sobre la PIEL, la carrocería
// misma, cara por cara —lib/piel3d.js—: todo lo que no es vidrio, rueda ni luz)
