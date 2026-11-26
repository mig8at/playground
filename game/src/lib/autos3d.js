// LOS AUTOS, CON SUS NIVELES DE DETALLE (2026-11-26, Miguel: «una mesa para los autos… varias versiones de diseños de carros… con un slider de
// cómo pierde triángulos cuando está lejos… así ya quedan optimizados para meterlos al mapa: lejos, pocos triángulos; cerca, muchos más»).
// Cada diseño se arma por cálculo, de su perfil de costado —la carrocería de abajo y la cabina de vidrio, extruidas a lo ancho—, en las
// medidas del catálogo (engine/concesionario.js CARROS) o del tráfico (engine/trafico.js CAJAS: taxi, patrulla, bus), y en NIVELES:
//  · 0, entero: los pasos de rueda redondeados, dos ventanas por lado con el parante del medio, parabrisas y luneta, ruedas de 16 lados con su
//    tapa, faros, stops, parachoques, parrilla, espejos y placas;
//  · 1: pasos de rueda en cuatro tramos, una ventana por lado, ruedas de 10 lados, faros y stops;
//  · 2: el perfil sin pasos de rueda, ventanas lisas, ruedas de 6 lados;
//  · 3: dos cajas —la de abajo y la cabina—, 24 triángulos.
// El nivel lo da cuánto mide el auto en la pantalla (AUTOS_DETALLE.px, como las plantas desde el dron): con la cámara del juego a pie, un
// carro va entero hasta unos 12 m, en el nivel 1 hasta 29, en el 2 hasta 72 y después es su caja.
// Cada nivel son dos geometrías, para instanciar: `pintura` —lo que va del color del auto: la carrocería, la cabina, los espejos; en blanco,
// así el color de cada instancia es el suyo— y `fijo` —vidrios, ruedas, faros…, con su color en los vértices, sin teñir—.
// Marco: +z hacia adelante, +y arriba, x a lo ancho; el centro de la caja a ras del suelo (como engine/cabina.js y el tráfico).
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {CARROS} from '../engine/concesionario.js';
import {CAJAS} from '../engine/trafico.js';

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
 {id:'compacto',nombre:'Compacto',...med(C('compacto')),forma:{ws:.68,rf:.54,rb:.1,rw:.03,cintura:.56,capo:.12,cola:.1},rueda:.3},
 {id:'sedan',nombre:'Sedán',...med(C('sedan')),forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05},rueda:.31},
 {id:'deportivo',nombre:'Deportivo',...med(C('deportivo')),forma:{ws:.6,rf:.44,rb:.24,rw:.07,cintura:.55,capo:.14,cola:.06},rueda:.33},
 {id:'camioneta',nombre:'Camioneta',...med(C('camioneta')),forma:{ws:.72,rf:.63,rb:.07,rw:.03,cintura:.6,capo:.1,cola:.06},rueda:.37},
 {id:'pickup',nombre:'Pickup',...med(C('pickup')),forma:{ws:.74,rf:.65,rb:.43,rw:.41,cintura:.58,capo:.1,cola:.02,platon:.38},rueda:.38},
 {id:'taxi',nombre:'Taxi',len:CAJAS.taxi.len,wid:CAJAS.taxi.wid,alto:CAJAS.taxi.alto,color:'#f6c90e',forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05},rueda:.31,extra:'taxi'},
 {id:'patrulla',nombre:'Patrulla',len:CAJAS.cop.len,wid:CAJAS.cop.wid,alto:CAJAS.cop.alto,color:'#2a57d6',forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05},rueda:.32,extra:'patrulla'},
 {id:'bus',nombre:'Bus',len:CAJAS.bus.len,wid:CAJAS.bus.wid,alto:CAJAS.bus.alto,color:'#e4572e',bus:true,rueda:.5}];
function med(c){return {len:c.largo,wid:c.ancho,alto:c.alto,color:c.color};}
export const disenoDe=id=>DISENOS.find(d=>d.id===id)||DISENOS[1];

// ---- las piezas: todas sin índice, con posición, normal y color ----
const COL={vidrio:[.11,.16,.21],llanta:[.07,.07,.08],tapa:[.62,.64,.67],faro:[.95,.93,.82],stop:[.7,.1,.09],negro:[.12,.12,.13],parachoques:[.2,.2,.21],placa:[.9,.9,.88],
 amarillo:[.98,.8,.1],azul:[.1,.3,.95],rojo:[.95,.12,.1],naranja:[1,.62,.15],blanco:[1,1,1]};
function limpiar(g,col){g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='normal')g.deleteAttribute(k);if(!g.attributes.normal)g.computeVertexNormals();
 const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set(col||COL.blanco,i*3);g.setAttribute('color',new THREE.BufferAttribute(a,3));return g;}
// (un perfil de costado —[z, y]— extruido a lo ancho, de x0 a x1)
function extruir(pts,x0,x1,col){const s=new THREE.Shape(pts.map(([z,y])=>new THREE.Vector2(z,y)));const g=new THREE.ExtrudeGeometry(s,{depth:x1-x0,bevelEnabled:false,curveSegments:1,steps:1});g.rotateY(-Math.PI/2);g.translate(x1,0,0);return limpiar(g,col);}
const caja=(w,h,d,x,y,z,col)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return limpiar(g,col);};
// (la rueda: el cilindro abierto y sólo la cara de afuera —la de adentro no se ve nunca—, y en el nivel 0 la tapa)
function rueda(r,w,lados,x,y,z,tapa){/* (con un vértice abajo: con 6 o 10 lados, un lado plano abajo dejaba la rueda en el aire) */const t0=(1.5*Math.PI)%(2*Math.PI/lados);const g=new THREE.CylinderGeometry(r,r,w,lados,1,true,t0);g.rotateZ(Math.PI/2);g.translate(x,y,z);const cara=new THREE.CircleGeometry(r,lados,t0);cara.rotateY(Math.sign(x)*Math.PI/2);cara.translate(x+Math.sign(x)*w/2,y,z);const out=[limpiar(g,COL.llanta),limpiar(cara,COL.llanta)];
 if(tapa){const t=new THREE.CircleGeometry(r*.55,Math.max(6,lados>>1));t.rotateY(Math.sign(x)*Math.PI/2);t.translate(x+Math.sign(x)*(w/2+.004),y,z);out.push(limpiar(t,COL.tapa));}return out;}
// (un polígono plano en el costado: [z, y], en x, mirando hacia afuera —el signo de x—)
function costado(pts,x,col){const s=new THREE.Shape(pts.map(([z,y])=>new THREE.Vector2(x>0?-z:z,y)));const g=new THREE.ShapeGeometry(s);g.rotateY(x>0?Math.PI/2:-Math.PI/2);g.translate(x,0,0);return limpiar(g,col);}
// (un cuadrilátero en 3D, mirando hacia `n`)
function quad(a,b,c,d,n,col){const g=new THREE.BufferGeometry(),A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),Cc=new THREE.Vector3(...c),D=new THREE.Vector3(...d);
 const cr=new THREE.Vector3().subVectors(B,A).cross(new THREE.Vector3().subVectors(Cc,A)),P=cr.dot(new THREE.Vector3(...n))>=0?[A,B,Cc,A,Cc,D]:[A,Cc,B,A,D,Cc];
 g.setAttribute('position',new THREE.Float32BufferAttribute(P.flatMap(v=>[v.x,v.y,v.z]),3));g.computeVertexNormals();return limpiar(g,col);}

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
export function geometriaAuto(id,nivel){const k=id+':'+nivel;if(memo.has(k))return memo.get(k);const d=disenoDe(id),r=d.bus?bus(d,nivel):auto(d,nivel);
 const unir=gs=>gs.length?mergeGeometries(gs):limpiar(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([],3)));
 const g={pintura:unir(r.pintura),fijo:unir(r.fijo)};g.tris=(g.pintura.attributes.position.count+g.fijo.attributes.position.count)/3;
 const bb=new THREE.Box3();for(const x of [g.pintura,g.fijo]){x.computeBoundingBox();if(x.attributes.position.count)bb.union(x.boundingBox);}g.caja=bb;memo.set(k,g);return g;}

function auto(d,n){const {len:L,wid:W,alto}=d,F=d.forma,cint=alto*F.cintura,gw=W-.14,pintura=[],fijo=[],r=d.rueda,zr=ruedasZ(d),z=f=>-L/2+f*L;
 if(n>=3){// dos cajas
  pintura.push(caja(W,cint-.1,L,0,(cint+.1)/2,0),caja(gw,alto-cint,(F.ws-F.rw)*L*.85,0,(cint+alto)/2,(z(F.ws)+z(F.rw))/2));return {pintura,fijo};}
 const P=perfilAbajo(d,n===0?8:n===1?4:0);
 pintura.push(extruir(P,-W/2,W/2));
 if(F.platon){// (el platón de la pickup: su piso oscuro, un poco más abajo que el borde)
  fijo.push(quad([-W/2+.08,cint-.25,-L/2+.15],[W/2-.08,cint-.25,-L/2+.15],[W/2-.08,cint-.25,z(F.rw)-.08],[-W/2+.08,cint-.25,z(F.rw)-.08],[0,1,0],COL.negro));
  if(n<2){for(const sx of [-1,1])fijo.push(quad([sx*(W/2-.08),cint-.25,-L/2+.15],[sx*(W/2-.08),cint+.005,-L/2+.15],[sx*(W/2-.08),cint+.005,z(F.rw)-.08],[sx*(W/2-.08),cint-.25,z(F.rw)-.08],[-sx,0,0],COL.negro));
   pintura.push(caja(W,.05,L*F.platon-.1,0,cint+.02,-L/2+(L*F.platon)/2,null));}}
 const G=perfilCabina(d);pintura.push(extruir(G,-gw/2,gw/2));
 // los vidrios
 const p=n===0?.07:.09,m=.05,frente=y=>z(F.ws)+(z(F.rf)-z(F.ws))*(y-cint)/(alto-cint),atras=y=>z(F.rw)+(z(F.rb)-z(F.rw))*(y-cint)/(alto-cint),y0=cint+m,y1=alto-p;
 const ventanas=n===0?(()=>{const zm=(frente(y0)+atras(y0))/2+.1;return [[[atras(y0)+p,y0],[zm-p/2,y0],[zm-p/2,y1],[atras(y1)+p,y1]],[[zm+p/2,y0],[frente(y0)-p,y0],[frente(y1)-p,y1],[zm+p/2,y1]]];})():[[[atras(y0)+p,y0],[frente(y0)-p,y0],[frente(y1)-p,y1],[atras(y1)+p,y1]]];
 for(const sx of [-1,1])for(const v of ventanas)fijo.push(costado(v,sx*(gw/2+.004),COL.vidrio));
 {const nf=[0,z(F.ws)-z(F.rf),alto-cint],l=Math.hypot(nf[1],nf[2]),o=[0,nf[1]/l*.004,nf[2]/l*.004],x=gw/2-p,fz=y=>frente(y)+o[2];
  fijo.push(quad([-x,y0+o[1],fz(y0)],[x,y0+o[1],fz(y0)],[x,y1+o[1],fz(y1)],[-x,y1+o[1],fz(y1)],[0,nf[1],nf[2]],COL.vidrio));
  const nb=[0,z(F.rb)-z(F.rw),-(alto-cint)],lb=Math.hypot(nb[1],nb[2]);if(Math.abs(z(F.rb)-z(F.rw))>.05||true){const ob=[0,-Math.abs(nb[1]/lb)*.004,-.004],bz=y=>atras(y)-.004;
   fijo.push(quad([-x,y0,bz(y0)],[x,y0,bz(y0)],[x,y1,bz(y1)],[-x,y1,bz(y1)],[0,(z(F.rb)-z(F.rw))>0?.5:0,-1],COL.vidrio));}}
 // las ruedas
 const lados=n===0?16:n===1?10:6,rw=.22;for(const sx of [-1,1])for(const sz of [-1,1])fijo.push(...rueda(r,rw,lados,sx*(W/2-rw/2+.01),r,sz*zr,n===0));
 if(n<=1){// faros y stops
  const yf=cint-F.capo-.14,yb=cint-F.cola-.08;for(const sx of [-1,1]){fijo.push(caja(.36,.12,.04,sx*(W/2-.26),yf,L/2+.005,COL.faro),caja(.34,.12,.04,sx*(W/2-.25),yb,-L/2-.005,COL.stop));}
  if(n===0){fijo.push(caja(W-.1,.16,.08,0,.3,L/2-.02,COL.parachoques),caja(W-.1,.16,.08,0,.32,-L/2+.02,COL.parachoques),caja(W*.42,.12,.03,0,yf,L/2+.01,COL.negro),caja(.42,.11,.02,0,.48,-L/2-.01,COL.placa),caja(.42,.11,.02,0,.42,L/2+.03,COL.placa));
   for(const sx of [-1,1])pintura.push(caja(.12,.08,.16,sx*(W/2+.04),cint+.06,frente(cint)-.12));}}
 if(d.extra==='taxi'&&n<=2)fijo.push(caja(.5,.14,.22,0,alto+.07,z((F.rf+F.rb)/2),COL.amarillo));
 if(d.extra==='patrulla'&&n<=2){const zc=z((F.rf+F.rb)/2);if(n===2)fijo.push(caja(1,.1,.24,0,alto+.05,zc,COL.blanco));else fijo.push(caja(.44,.1,.24,-.26,alto+.05,zc,COL.azul),caja(.44,.1,.24,.26,alto+.05,zc,COL.rojo),caja(.1,.1,.24,0,alto+.05,zc,COL.negro));}
 return {pintura,fijo};}

// EL BUS: una caja de esquinas romas, la franja de ventanas —en el nivel 0, una por fila de asientos, con su parante—, el parabrisas grande,
// la puerta adelante a la derecha (−x), el letrero de la ruta y las ruedas.
function bus(d,n){const {len:L,wid:W,alto}=d,pintura=[],fijo=[],r=d.rueda,cl=.3,y0=1.25,y1=2.25,zr=L/2-1.7;
 if(n>=3){pintura.push(caja(W,alto-.15,L,0,(alto+.15)/2,0));for(const sx of [-1,1])fijo.push(costado([[-L/2+.4,y0],[L/2-.4,y0],[L/2-.4,y1],[-L/2+.4,y1]],sx*(W/2+.005),COL.vidrio));return {pintura,fijo};}
 const rr=n===0?.18:.1;pintura.push(extruir([[-L/2+rr,cl],[L/2-rr,cl],[L/2,cl+rr],[L/2,alto-rr],[L/2-rr,alto],[-L/2+rr,alto],[-L/2,alto-rr],[-L/2,cl+rr]],-W/2,W/2));
 const xs=W/2+.005,zA=-L/2+.35,zB=L/2-.35,puerta=[L/2-1.55,L/2-.45];
 for(const sx of [-1,1]){if(n===0){const N=Math.max(3,Math.round((zB-zA)/1.25)),paso=(zB-zA)/N;for(let i=0;i<N;i++){const a=zA+i*paso+.05,b=zA+(i+1)*paso-.05;if(sx<0&&b>puerta[0]-.05)continue;fijo.push(costado([[a,y0],[b,y0],[b,y1],[a,y1]],sx*xs,COL.vidrio));}}
  else fijo.push(costado([[zA,y0],[sx<0?puerta[0]-.1:zB,y0],[sx<0?puerta[0]-.1:zB,y1],[zA,y1]],sx*xs,COL.vidrio));}
 if(n<=1)fijo.push(costado([[puerta[0],cl+.12],[puerta[1],cl+.12],[puerta[1],y1+.15],[puerta[0],y1+.15]],-xs,COL.vidrio));
 fijo.push(quad([-W/2+.12,.95,L/2+.005],[W/2-.12,.95,L/2+.005],[W/2-.12,y1+.2,L/2+.005],[-W/2+.12,y1+.2,L/2+.005],[0,0,1],COL.vidrio));
 if(n<=1){fijo.push(quad([-W/2+.2,y0+.1,-L/2-.005],[W/2-.2,y0+.1,-L/2-.005],[W/2-.2,y1,-L/2-.005],[-W/2+.2,y1,-L/2-.005],[0,0,-1],COL.vidrio));
  fijo.push(caja(W*.6,.24,.04,0,alto-.28,L/2+.01,COL.negro));if(n===0)fijo.push(caja(W*.5,.12,.02,0,alto-.28,L/2+.035,COL.naranja));
  for(const sx of [-1,1])fijo.push(caja(.3,.16,.04,sx*(W/2-.3),.62,L/2+.01,COL.faro),caja(.24,.2,.04,sx*(W/2-.25),.75,-L/2-.01,COL.stop));
  if(n===0)fijo.push(caja(W,.22,.1,0,.42,L/2-.04,COL.parachoques),caja(W,.22,.1,0,.42,-L/2+.04,COL.parachoques));}
 const lados=n===0?16:n===1?10:6,rw=.3;for(const sx of [-1,1])for(const sz of [-1,1])fijo.push(...rueda(r,rw,lados,sx*(W/2-rw/2+.01),r,sz*zr,n===0));
 return {pintura,fijo};}
