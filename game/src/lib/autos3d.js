// LOS AUTOS, CON SUS NIVELES DE DETALLE (2026-11-26, Miguel: «una mesa para los autos… varias versiones de diseños de carros… con un slider de
// cómo pierde triángulos cuando está lejos… así ya quedan optimizados para meterlos al mapa: lejos, pocos triángulos; cerca, muchos más»).
// Cada diseño se arma por cálculo, de su perfil de costado —la carrocería de abajo y la cabina de vidrio, extruidas a lo ancho—, en las
// medidas del catálogo (engine/concesionario.js CARROS) o del tráfico (engine/trafico.js CAJAS: taxi, patrulla, bus), y en NIVELES:
//  · 0, entero (2026-11-26, «más detalle y más bonitos, pero cuadraditos»): la carrocería cuadrada con chaflanes, la cabina hueca con sus
//    parantes y vidrios que de cerca se ven transparentes, el interior (tablero, timón, asientos), las juntas de las puertas con sus manijas, el
//    estribo, los guardabarros, ruedas de 12 lados con su tapa, faros, stops, parachoques, parrilla, espejos y placas; el bus, la cabina hueca
//    de engine/cabina.js con sus 30 asientos —la misma en la que se sienta el jugador—;
//  · 1: la misma carrocería con menos cortes, la cabina cerrada con vidrios oscuros, ruedas de 8 lados, faros y stops;
//  · 2: el perfil sin pasos de rueda, ventanas lisas, ruedas de 6 lados;
//  · 3: dos cajas —la de abajo y la cabina—, 24 triángulos.
// El nivel lo da cuánto mide el auto en la pantalla (AUTOS_DETALLE.px, como las plantas desde el dron): con la cámara del juego a pie, un
// carro va entero hasta unos 12 m, en el nivel 1 hasta 29, en el 2 hasta 72 y después es su caja.
// Cada nivel son tres geometrías, para instanciar: `pintura` —lo que va del color del auto: la carrocería, la cabina, los espejos; en blanco,
// así el color de cada instancia es el suyo—, `fijo` —ruedas, faros, interior…, con su color en los vértices, sin teñir— y `vidrio` —los
// vidrios del nivel 0, con materialVidrio—.
// Marco: +z hacia adelante, +y arriba, x a lo ancho; el centro de la caja a ras del suelo (como engine/cabina.js y el tráfico).
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {CARROS} from '../engine/concesionario.js';
import {CAJAS} from '../engine/trafico.js';
import {cabinaDe,ojo as ojoAsiento} from '../engine/cabina.js';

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
 {id:'compacto',nombre:'Compacto',...med(C('compacto')),forma:{ws:.68,rf:.54,rb:.1,rw:.03,cintura:.56,capo:.12,cola:.1,puertas:4},rueda:.3},
 {id:'sedan',nombre:'Sedán',...med(C('sedan')),forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05,puertas:4},rueda:.31},
 {id:'deportivo',nombre:'Deportivo',...med(C('deportivo')),forma:{ws:.6,rf:.44,rb:.24,rw:.07,cintura:.55,capo:.1,cola:.06,puertas:2},rueda:.29},
 {id:'camioneta',nombre:'Camioneta',...med(C('camioneta')),forma:{ws:.72,rf:.63,rb:.07,rw:.03,cintura:.6,capo:.1,cola:.06,puertas:4},rueda:.37},
 {id:'pickup',nombre:'Pickup',...med(C('pickup')),forma:{ws:.74,rf:.65,rb:.43,rw:.41,cintura:.58,capo:.1,cola:.02,platon:.38,puertas:2},rueda:.38},
 {id:'taxi',nombre:'Taxi',len:CAJAS.taxi.len,wid:CAJAS.taxi.wid,alto:CAJAS.taxi.alto,color:'#f6c90e',forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05,puertas:4},rueda:.31,extra:'taxi'},
 {id:'patrulla',nombre:'Patrulla',len:CAJAS.cop.len,wid:CAJAS.cop.wid,alto:CAJAS.cop.alto,color:'#2a57d6',forma:{ws:.66,rf:.54,rb:.3,rw:.2,cintura:.56,capo:.12,cola:.05,puertas:4},rueda:.32,extra:'patrulla'},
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
 if(tapa){const t=new THREE.CircleGeometry(r*.58,8,(1.5*Math.PI)%(Math.PI/4));t.rotateY(Math.sign(x)*Math.PI/2);t.translate(x+Math.sign(x)*(w/2+.004),y,z);out.push(limpiar(t,COL.tapa));}return out;}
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
export function geometriaAuto(id,nivel){const k=id+':'+nivel;if(memo.has(k))return memo.get(k);const d=disenoDe(id),r=d.bus?bus(d,nivel):nivel<=1?autoCerca(d,nivel):auto(d,nivel);
 const unir=gs=>gs?.length?mergeGeometries(gs):limpiar(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([],3)));
 const g={pintura:unir(r.pintura),fijo:unir(r.fijo),vidrio:unir(r.vidrio),ojos:r.ojos||[]};g.tris=(g.pintura.attributes.position.count+g.fijo.attributes.position.count+g.vidrio.attributes.position.count)/3;
 const bb=new THREE.Box3();for(const x of [g.pintura,g.fijo,g.vidrio]){x.computeBoundingBox();if(x.attributes.position.count)bb.union(x.boundingBox);}g.caja=bb;memo.set(k,g);return g;}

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
export const HOMBRO={radio:.11};
const COLI={interior:[.2,.2,.22],silla:[.3,.29,.28],tablero:[.13,.13,.14],cromo:[.78,.79,.8],junta:[.08,.08,.09]};
const suave=t=>t;// (tramos rectos: low poly)
function curva(keys){const K=[];for(const k of keys)if(!K.length||k[0]>K.at(-1)[0]+1e-4)K.push(k);
 return t=>{if(t<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(t<=K[i][0]){const [t0,y0]=K[i-1],[t1,y1]=K[i];return y0+(y1-y0)*suave((t-t0)/(t1-t0));}return K.at(-1)[1];};}
// (la forma de un diseño: funciones de z para el alto de arriba y de abajo de la carrocería, y su medio ancho)
function formaDe(d){const {len:L,wid:W,alto}=d,F=d.forma,cl=.17,cint=alto*F.cintura,r=d.rueda,zr=ruedasZ(d),ra=r+.06,t=z=>(z+L/2)/L;
 const top=curva(F.platon?[[0,cint-.38],[F.platon,cint-.38],[F.platon+.012,cint],[F.ws,cint],[.955,cint-F.capo],[1,cint-F.capo-.11]]:[[0,cint-F.cola-.13],[.045,cint-F.cola],[Math.max(.06,F.rw),cint],[F.ws,cint],[.955,cint-F.capo],[1,cint-F.capo-.11]]);
 const base=curva([[0,cl+.14],[.05,cl],[.95,cl],[1,cl+.16]]),arriba=z=>top(t(z));
 const claves=(F.platon?[0,F.platon,F.platon+.012,F.ws,.955,1]:[0,.045,Math.max(.06,F.rw),F.ws,.955,1]).concat([.05,.95]);
 const abajo=z=>{let y=base(t(z));for(const c of [-zr,zr]){const dz=z-c;if(Math.abs(dz)<ra)y=Math.max(y,r+Math.sqrt(ra*ra-dz*dz));}return Math.min(y,arriba(z)-HOMBRO.radio-.03);};
 const ancho=z=>{const u=Math.abs(2*z/L),u0=.96;return W/2*(1-.07*Math.max(0,(u-u0)/(1-u0)));};// (el chaflán de las esquinas, en planta)
 return {L,W,alto,cl,cint,r,zr,ra,arriba,abajo,ancho,z:f=>-L/2+f*L,claves};}
// (una sección: puntos [x, y] y el tipo de cada tramo —del punto i al i+1, cerrando—: lado, hombro, techo, piso)
function seccion(hw,yb,yt,rs,ns){const P=[[hw,yb],[hw,yt-rs]],T=['lado'];
 for(let k=1;k<=ns;k++){const a=Math.PI/2*k/ns;P.push([hw-rs+rs*Math.cos(a),yt-rs+rs*Math.sin(a)]);T.push('hombro');}
 P.push([-(hw-rs),yt]);T.push('techo');
 for(let k=1;k<=ns;k++){const a=Math.PI/2+Math.PI/2*k/ns;P.push([-(hw-rs)+rs*Math.cos(a),yt-rs+rs*Math.sin(a)]);T.push('hombro');}
 P.push([-hw,yb]);T.push('lado');T.push('piso');return {P,T};}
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
const plano=(pts,n,col)=>pts.length===4?quad(...pts,n,col):null;
// (las z donde se cortan las secciones: parejas a lo largo, y más en los pasos de rueda y en las puntas)
function cortes(f,n){const L=f.L,zs=new Set();for(const t of f.claves)zs.add(+(-L/2+L*t).toFixed(4));
 const A=n===0?6:4;for(const c of [-f.zr,f.zr]){for(let k=0;k<=A;k++)zs.add(+(c-f.ra+2*f.ra*k/A).toFixed(4));for(const s of [-1,1])zs.add(+(c+s*(f.ra+.008)).toFixed(4));}// (y justo afuera del paso de rueda: su borde baja derecho al piso)
 for(const e of [.02,.98])zs.add(+(-L/2+L*e).toFixed(4));return [...zs].sort((a,b)=>a-b);}

function autoCerca(d,n){const f=formaDe(d),F=d.forma,{L,W,alto,cl,cint,r,zr,ra}=f,z=f.z,pintura=[],fijo=[],vidrio=[],ojos=[],ns=1,rs=n===0?HOMBRO.radio:.11;
 const zws=z(F.ws),zrf=z(F.rf),zrb=z(F.rb),zrw=z(F.rw),cabina=zz=>zz>zrw-.02&&zz<zws+.02,platon=zz=>!!F.platon&&zz<z(F.platon);
 // la carrocería de abajo
 const C=loft(cortes(f,n),zz=>seccion(f.ancho(zz),f.abajo(zz),f.arriba(zz),rs,ns),(tipo,zz)=>tipo==='techo'&&((n===0&&cabina(zz))||platon(zz))?'interior':'pintura');
 if(C.pintura)pintura.push(limpiar(C.pintura));if(C.tapa)pintura.push(limpiar(C.tapa));if(C.interior)fijo.push(limpiar(C.interior,COLI.interior));
 const hwM=f.ancho(0),hwB=hwM-rs-.012,hwT=hwB-.13,yT=alto-.07;// (la base de la cabina, sobre el techo plano de la carrocería; el techo, 13 cm más adentro)
 if(F.platon){const zp=z(F.platon),lp=zp+L/2;for(const sx of [-1,1])pintura.push(caja(.06,.38,lp-.04,sx*(f.ancho(-L/4)-.03),cint-.19,-L/2+lp/2+.02));pintura.push(caja(2*f.ancho(-L/2+.05)-.06,.38,.06,0,cint-.19,-L/2+.06));}
 if(n===1){// la cabina cerrada, con los vidrios oscuros encima
  const gw=hwB*2;pintura.push(extruir(perfilCabina(d),-gw/2,gw/2));const p=.09,y0=cint+.05,y1=alto-p,fr=y=>zws+(zrf-zws)*(y-cint)/(alto-cint),at=y=>zrw+(zrb-zrw)*(y-cint)/(alto-cint);
  for(const sx of [-1,1])fijo.push(costado([[at(y0)+p,y0],[fr(y0)-p,y0],[fr(y1)-p,y1],[at(y1)+p,y1]],sx*(gw/2+.004),COL.vidrio));
  const nf=[0,zws-zrf,alto-cint],x=gw/2-p;fijo.push(quad([-x,y0,fr(y0)+.004],[x,y0,fr(y0)+.004],[x,y1,fr(y1)+.004],[-x,y1,fr(y1)+.004],nf,COL.vidrio),quad([-x,y0,at(y0)-.004],[x,y0,at(y0)-.004],[x,y1,at(y1)-.004],[-x,y1,at(y1)-.004],[0,.3,-1],COL.vidrio));}
 else{// LA CABINA HUECA: el techo (un loft de su sección: arriba redondeado, abajo el cielo raso), los parantes y los vidrios
  const zb=F.puertas===4?(zrf+zrb)/2+.06:null,rT=.06;
  const T=loft([zrb,zrf].map(v=>+v.toFixed(4)),()=>{const P=[[hwT,yT]],Tt=[];for(let k=0;k<=1;k++){const a=Math.PI/2*k/1;P.push([hwT-rT+rT*Math.cos(a),alto-rT+rT*Math.sin(a)]);Tt.push('hombro');}
   for(let k=0;k<=1;k++){const a=Math.PI/2+Math.PI/2*k/1;P.push([-(hwT-rT)+rT*Math.cos(a),alto-rT+rT*Math.sin(a)]);Tt.push(k===0?'techo':'hombro');}P.push([-hwT,yT]);Tt.push('hombro','piso');P.shift();P.unshift([hwT,yT]);return {P,T:Tt};},(tipo)=>tipo==='piso'?'interior':'pintura');
  if(T.pintura)pintura.push(limpiar(T.pintura));if(T.tapa)pintura.push(limpiar(T.tapa));if(T.interior)fijo.push(limpiar(T.interior,COLI.interior));
  const par=(zBase,zTop,ancho)=>{for(const sx of [-1,1])pintura.push(barra([sx*hwB,cint,zBase],[sx*hwT,yT+.02,zTop],ancho,.05,[sx,0,0]));};
  par(zws,zrf,.09);par(zrw,zrb,F.rw<.06?.12:.1);if(zb!=null)for(const sx of [-1,1])fijo.push(barra([sx*hwB,cint,zb],[sx*hwT,yT+.02,zb-.04],.08,.05,[sx,0,0],COLI.junta));
  // (la moldura negra al pie de los vidrios, todo alrededor de la cabina)
  for(const sx of [-1,1])fijo.push(caja(.04,.035,zws-zrw,sx*(hwB+.01),cint+.012,(zws+zrw)/2,COLI.junta));
  // los vidrios: parabrisas, luneta y los de los costados (dos por lado con el parante B, o uno)
  vidrio.push(quad([-hwB,cint,zws],[hwB,cint,zws],[hwT,yT,zrf],[-hwT,yT,zrf],[0,zws-zrf,alto-cint],COL.blanco),quad([-hwB,cint,zrw],[hwB,cint,zrw],[hwT,yT,zrb],[-hwT,yT,zrb],[0,zrb-zrw,-(alto-cint)],COL.blanco));
  for(const sx of [-1,1]){const xb=sx*hwB,xt=sx*hwT;if(zb!=null){vidrio.push(quad([xb,cint,zb],[xb,cint,zws],[xt,yT,zrf],[xt,yT,zb-.04],[sx,0,0],COL.blanco),quad([xb,cint,zrw],[xb,cint,zb],[xt,yT,zb-.04],[xt,yT,zrb],[sx,0,0],COL.blanco));}
   else vidrio.push(quad([xb,cint,zrw],[xb,cint,zws],[xt,yT,zrf],[xt,yT,zrb],[sx,0,0],COL.blanco));}
  // el interior: el tablero, el timón y los asientos (lo que asoma sobre la cintura)
  const dz=zws-.3,xs=hwB-.33;fijo.push(caja(2*hwB-.06,.12,.4,0,cint+.03,dz,COLI.tablero));
  {const t=new THREE.TorusGeometry(.17,.022,3,10);t.rotateX(-.35);t.translate(xs,cint+.2,dz-.28);fijo.push(limpiar(t,COLI.tablero));}
  const espaldar=(x,zz,w)=>{const g=new THREE.BoxGeometry(w,.46,.1);g.translate(0,.23,0);g.rotateX(-.2);g.translate(x,cint-.12,zz);fijo.push(limpiar(g,COLI.silla));const h=new THREE.BoxGeometry(Math.min(.26,w*.5),.16,.09);h.translate(0,.48,-.1);h.rotateX(-.2);h.translate(x,cint-.12,zz);fijo.push(limpiar(h,COLI.silla));};
  const zF=zb!=null?zb-.18:(zrf+zrb)/2-.05;for(const sx of [1,-1]){espaldar(sx*xs,zF,.48);ojos.push({x:sx*xs,y:cint+.4,z:zF+.08});}
  const zR=Math.max(zrw+.3,zF-.95);if(!F.platon&&zR<zF-.5){espaldar(0,zR,2*hwB-.26);ojos.push({x:0,y:cint+.42,z:zR+.2});}}
 // las ruedas y lo de afuera
 const lados=n===0?12:8,rw=.22;for(const sx of [-1,1])for(const sz of [-1,1]){const xw=sx*(f.ancho(sz*zr)-rw/2+.01);fijo.push(...rueda(r,rw,lados,xw,r,sz*zr,n===0));
  if(n===0){// (el guardabarros: oscuro detrás de la rueda, para no ver de lado a lado por el paso de rueda)
   const pts=[];for(let k=0;k<=6;k++){const a=Math.PI*k/6;pts.push([sz*zr+f.ra*Math.cos(a),r+f.ra*Math.sin(a)]);}pts.push([sz*zr-f.ra,cl]);fijo.push(costado([[sz*zr+f.ra,cl],...pts.slice(0,-1).map(p=>[p[0],Math.min(p[1],f.abajo(p[0])+.01)])],sx*(f.ancho(sz*zr)-rw-.04),COLI.junta));}}
 const yF=f.arriba(L/2),yR=f.arriba(-L/2),hwF=f.ancho(L/2),hwR=f.ancho(-L/2),bF=f.abajo(L/2),bR=f.abajo(-L/2);
 for(const sx of [-1,1]){fijo.push(caja(.34,.1,.05,sx*(hwF-.25),yF-.08,L/2-.005,COL.faro),caja(.32,.11,.05,sx*(hwR-.24),yR-.08,-L/2+.005,COL.stop));}
 if(n===0){fijo.push(caja(2*hwF-.62,.11,.04,0,yF-.08,L/2,COL.negro),caja(2*hwF-.02,.15,.12,0,bF+.06,L/2-.035,COL.parachoques),caja(2*hwR-.02,.15,.12,0,bR+.06,-L/2+.035,COL.parachoques),
   caja(.42,.11,.02,0,bF+.06,L/2+.032,COL.placa),caja(.42,.11,.02,0,yR-.22,-L/2-.002,COL.placa));
  // las puertas: las juntas (verticales, a ras del costado), las manijas y el estribo
  const zd0=zr-ra-.07,zd2=F.puertas===4?-zr+ra+.07:Math.max(-zr+ra+.07,zd0-1.3),zb=F.puertas===4?(zrf+zrb)/2+.06:null,juntas=[zd0,zd2,...(zb!=null?[zb]:[])],yS=cl+.07,yA=cint-HOMBRO.radio;
  for(const sx of [-1,1]){const x=zz=>sx*(f.ancho(zz)+.003);
   for(const zj of juntas)fijo.push(quad([x(zj),yS,zj-.008],[x(zj),yS,zj+.008],[x(zj),yA,zj+.008],[x(zj),yA,zj-.008],[sx,0,0],COLI.junta));
   fijo.push(quad([x(zd2),cl+.005,zd2],[x(zd0),cl+.005,zd0],[x(zd0),yS,zd0],[x(zd2),yS,zd2],[sx,0,0],COLI.junta));
   for(const zm of zb!=null?[zb-.16,zd2+.16]:[zd2+.18])fijo.push(caja(.03,.035,.14,sx*(f.ancho(zm)+.012),cint-.2,zm,COLI.cromo));
   if(d.extra==='patrulla')fijo.push(quad([sx*(f.ancho(0)+.002),yS+.01,zd2+.02],[sx*(f.ancho(0)+.002),yS+.01,zd0-.02],[sx*(f.ancho(0)+.002),yA-.06,zd0-.02],[sx*(f.ancho(0)+.002),yA-.06,zd2+.02],[sx,0,0],COL.blanco));
   if(d.extra==='taxi')fijo.push(quad([sx*(f.ancho(0)+.0025),cint-.3,zd2],[sx*(f.ancho(0)+.0025),cint-.3,zd0],[sx*(f.ancho(0)+.0025),cint-.25,zd0],[sx*(f.ancho(0)+.0025),cint-.25,zd2],[sx,0,0],COL.negro));
   pintura.push(caja(.13,.08,.17,sx*(hwB+.13),cint+.08,zws-.14));}}
 if(d.extra==='taxi')fijo.push(caja(.52,.15,.24,0,alto+.075,z((F.rf+F.rb)/2),COL.amarillo));
 if(d.extra==='patrulla'){const zc=z((F.rf+F.rb)/2);fijo.push(caja(.44,.1,.24,-.26,alto+.05,zc,COL.azul),caja(.44,.1,.24,.26,alto+.05,zc,COL.rojo),caja(.1,.1,.24,0,alto+.05,zc,COL.negro));}
 return {pintura,fijo,vidrio,ojos};}

// LOS VIDRIOS DE CERCA: transparentes a menos de VIDRIO.cerca m de la cámara, y de ahí a VIDRIO.lejos se van empañando hasta quedar opacos,
// oscuros. Un solo material para todos los autos (la distancia la calcula cada píxel).
export const VIDRIO={cerca:3.5,lejos:11,alfaCerca:.14,alfaLejos:.94};
export function materialVidrio(){const u={uCerca:{value:VIDRIO.cerca},uLejos:{value:VIDRIO.lejos},uA0:{value:VIDRIO.alfaCerca},uA1:{value:VIDRIO.alfaLejos}};
 const m=new THREE.MeshStandardMaterial({color:'#b9dcea',roughness:.06,metalness:.4,transparent:true,depthWrite:false,side:THREE.DoubleSide});
 m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,u);sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vDistVidrio;').replace('#include <project_vertex>','#include <project_vertex>\nvDistVidrio=length(mvPosition.xyz);');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vDistVidrio;uniform float uCerca,uLejos,uA0,uA1;').replace('#include <dithering_fragment>','#include <dithering_fragment>\n{float k=smoothstep(uCerca,uLejos,vDistVidrio);gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.14,.18,.22),k*.8);gl_FragColor.a=mix(uA0,uA1,k);}');};
 m.customProgramCacheKey=()=>'vidrio-auto';m.userData.u=u;
 // (modo: 'cerca' —por la distancia—, 'claros' —siempre transparentes— u 'opacos')
 m.userData.modo=modo=>{const C=modo==='claros'?[1e5,1e5+1]:modo==='opacos'?[-2,-1]:[VIDRIO.cerca,VIDRIO.lejos];u.uCerca.value=C[0];u.uLejos.value=C[1];};return m;}

// EL BUS DE CERCA (2026-11-26, Miguel: «en los carros y buses uno va a poder entrar… ver eso»): la cabina hueca de engine/cabina.js —la misma
// en la que se sienta el jugador: piso, paredes hasta el antepecho, la franja de ventanas con sus parantes, techo y 30 asientos— con sus
// vidrios transparentes de cerca, y por fuera la puerta, el letrero de la ruta, faros, stops, parachoques y ruedas de verdad.
const TONO_BUS={piso:[.3,.3,.32],asiento:[.34,.36,.44]};
function busCerca(d){const C=cabinaDe('bus'),{len:L,wid:W,alto}=C,pintura=[],fijo=[],vidrio=[],r=d.rueda;
 for(const c of C.cajas){if(c.parte==='rueda')continue;const g=caja(c.w,c.h,c.d,c.x,c.y,c.z,c.parte==='carroceria'||c.parte==='vidrio'?null:TONO_BUS[c.parte]||COL.negro);(c.parte==='carroceria'?pintura:c.parte==='vidrio'?vidrio:fijo).push(g);}
 const xs=W/2+.004,puerta=[L/2-1.55,L/2-.45];fijo.push(costado([[puerta[0],C.piso],[puerta[1],C.piso],[puerta[1],C.dintel+.1],[puerta[0],C.dintel+.1]],-xs,COLI.junta));
 fijo.push(caja(W*.6,.24,.04,0,alto-.28,L/2+.01,COL.negro),caja(W*.5,.12,.02,0,alto-.28,L/2+.035,COL.naranja));
 for(const sx of [-1,1])fijo.push(caja(.3,.16,.04,sx*(W/2-.3),.62,L/2+.01,COL.faro),caja(.24,.2,.04,sx*(W/2-.25),.75,-L/2-.01,COL.stop));
 fijo.push(caja(W,.22,.1,0,.42,L/2-.04,COL.parachoques),caja(W,.22,.1,0,.42,-L/2+.04,COL.parachoques));
 const zr=L/2-1.7,rw=.3;for(const sx of [-1,1])for(const sz of [-1,1])fijo.push(...rueda(r,rw,12,sx*(W/2-rw/2+.01),r,sz*zr,true));
 return {pintura,fijo,vidrio,ojos:C.asientos.filter(a=>!a.conductor).map(ojoAsiento)};}

// EL BUS: una caja de esquinas romas, la franja de ventanas —en el nivel 0, una por fila de asientos, con su parante—, el parabrisas grande,
// la puerta adelante a la derecha (−x), el letrero de la ruta y las ruedas.
function bus(d,n){if(n===0)return busCerca(d);const {len:L,wid:W,alto}=d,pintura=[],fijo=[],r=d.rueda,cl=.3,y0=1.25,y1=2.25,zr=L/2-1.7;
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

// ======== LOS LIENZOS: PIXEL ART SOBRE LA CARROCERÍA (2026-11-26, Miguel: «que se pueda aplicar pixel art sobre el bus o sobre el carro,
// quitando las ventanas, como se hace con los edificios») ========
// Cada diseño tiene sus paneles pintables, planos, en la carrocería del nivel 0: los dos costados, el capó, el techo y el baúl del carro (el
// frente y la cola si les queda lugar entre las luces); los costados, el frente, la cola y el techo del bus. Cada panel es un MURO como los de
// los edificios (engine/grafiti.js): un rectángulo de `ancho` × `alto` con sus HUECOS, y la grilla, la máscara, pintar y guardar son las de
// grafiti.js —los mismos píxeles de 5 cm y la misma paleta—. Huecos: lo que no es carrocería plana (los pasos de rueda, lo que queda por
// encima del capó o del baúl en el costado, los chaflanes) y lo que tiene encima otra cosa (vidrios, faros, stops, parrilla, parachoques,
// placas, la puerta del bus, el letrero de la ruta).
// Un panel: {id, nombre, o, u, v, n, ancho, alto, huecos}: o, la esquina de abajo a la izquierda mirándolo de frente; u, hacia la derecha; v,
// hacia arriba (sobre el panel); n, hacia afuera; todo en el marco del vehículo. El píxel (c, f) —f desde arriba, como en grafiti.js—
// tiene su centro en o + u·(du + (c+½)·px) + v·(dy + (filas−1−f+½)·px) (lienzoDe).
const PASO_HUECO=.1;
export function lienzosAuto(id){const d=disenoDe(id),L=d.bus?lienzosBus(d):lienzosCarro(d);/* (n, siempre u × v: mirándolo de frente, u a la derecha y v arriba, n hacia quien mira) */for(const p of L){const n=new THREE.Vector3(...p.u).cross(new THREE.Vector3(...p.v)).normalize();p.n=[n.x,n.y,n.z];}return L;}
function lienzosCarro(d){const f=formaDe(d),F=d.forma,{L,cl,cint,alto}=f,z=f.z,rs=HOMBRO.radio,out=[];
 const hwM=f.ancho(0),zws=z(F.ws),zrf=z(F.rf),zrb=z(F.rb),zrw=z(F.rw),hwB=hwM-rs-.012,hwT=hwB-.13,rT=.06;
 // los costados: de un extremo al otro antes de los chaflanes; de abajo, el piso; arriba, donde empieza el chaflán del hombro
 {const z0=-L/2+L*.05,z1=L/2-L*.05,y0=cl+.075,y1=cint-rs,zd0=f.zr-f.ra-.07,zd2=F.puertas===4?-f.zr+f.ra+.07:Math.max(-f.zr+f.ra+.07,zd0-1.3),zb=(zrf+zrb)/2+.06,manijas=F.puertas===4?[zb-.16,zd2+.16]:[zd2+.18];/* (de abajo, sobre el estribo) */
  for(const sx of [1,-1]){const huecos=[];for(let a=z0;a<z1-1e-6;a+=PASO_HUECO){const b=Math.min(z1,a+PASO_HUECO),arr=Math.min(f.arriba(a),f.arriba(b))-rs-.005,abj=Math.max(f.abajo(a),f.abajo(b))+.005,u0=sx>0?z1-b:a-z0,u1=sx>0?z1-a:b-z0;
    if(arr<y1)huecos.push({u0,u1,y0:arr-y0,y1:y1-y0+1});if(abj>y0)huecos.push({u0,u1,y0:-1,y1:abj-y0});}
   for(const zm of manijas){const u=sx>0?z1-zm:zm-z0;huecos.push({u0:u-.08,u1:u+.08,y0:cint-.2-y0-.03,y1:cint-.2-y0+.03});}
   out.push({id:sx>0?'costado-izquierdo':'costado-derecho',nombre:sx>0?'Costado del conductor':'Costado del pasajero',o:[sx*hwM,y0,sx>0?z1:z0],u:[0,0,-sx],v:[0,1,0],n:[sx,0,0],ancho:z1-z0,alto:y1-y0,huecos});}}
 // el capó: del frente a la base del parabrisas, en el tramo recto del techo de la carrocería
 {const zf=z(.955),yf=f.arriba(zf),hw=f.ancho(zf)-rs-.01,V=new THREE.Vector3(0,cint-yf,zws-zf),largo=V.length();V.normalize();
  out.push({id:'capo',nombre:'Capó',o:[-hw,yf,zf],u:[1,0,0],v:[V.x,V.y,V.z],n:[0,V.z,-V.y],ancho:2*hw,alto:largo-.02,huecos:[]});}
 // el techo
 {const huecos=[],zc=z((F.rf+F.rb)/2),pon=(w,dd)=>huecos.push({u0:(hwT-rT)-w/2-.03,u1:(hwT-rT)+w/2+.03,y0:(zrf-zc)-dd/2-.03,y1:(zrf-zc)+dd/2+.03});if(d.extra==='taxi')pon(.52,.24);if(d.extra==='patrulla')pon(1.02,.24);/* (lo que va sobre el techo) */
  out.push({id:'techo',nombre:'Techo',o:[-(hwT-rT),alto,zrf],u:[1,0,0],v:[0,0,-1],n:[0,1,0],ancho:2*(hwT-rT),alto:zrf-zrb,huecos});}
 // el baúl (si es largo), de la cola a la base de la luneta
 if(!F.platon&&F.rw-.045>=.06){const za=z(.045),ya=cint-F.cola,zb=z(Math.max(.06,F.rw)),hw=f.ancho(za)-rs-.01,V=new THREE.Vector3(0,cint-ya,zb-za),largo=V.length();V.normalize();
  // (mirándolo desde atrás: u hacia −x; v sube hacia la luneta; n hacia afuera, arriba y atrás)
  out.push({id:'baul',nombre:'Baúl',o:[hw,ya,za],u:[-1,0,0],v:[V.x,V.y,V.z],n:[0,V.z,-V.y],ancho:2*hw,alto:largo-.02,huecos:[]});}
 // el frente y la cola: entre el parachoques y las luces, si queda lugar
 for(const [lado,sz] of [['frente',1],['cola',-1]]){const zc=sz*L/2,hw=f.ancho(zc),yb=f.abajo(zc),yt=f.arriba(zc),y0=yb+.14,y1=yt-.14;if(y1-y0<.1)continue;
  const huecos=sz<0?[{u0:hw-.24,u1:hw+.24,y0:yt-.22-.085-y0,y1:yt-.22+.085-y0}]:[];/* (la placa de atrás) */
  out.push({id:lado,nombre:lado==='frente'?'Frente':'Cola',o:[-sz*hw,y0,zc],u:[sz,0,0],v:[0,1,0],n:[0,0,sz],ancho:2*hw,alto:y1-y0,huecos});}
 return out;}
function lienzosBus(d){const C=cabinaDe('bus'),{len:L,wid:W,alto}=C,y0=C.piso,y1=alto-.08,out=[],zr=L/2-1.7,r=d.rueda,puerta=[L/2-1.55,L/2-.45],P=.1;
 for(const sx of [1,-1]){const U=z=>sx>0?L/2-z:z+L/2,hu=(za,zb,ya,yb)=>({u0:Math.min(U(za),U(zb)),u1:Math.max(U(za),U(zb)),y0:ya-y0,y1:yb-y0});
  const huecos=[hu(-L/2+P,L/2-P,C.antepecho,C.dintel),hu(zr-r-.06,zr+r+.06,y0-1,2*r+.06),hu(-zr-r-.06,-zr+r+.06,y0-1,2*r+.06)];if(sx<0)huecos.push(hu(puerta[0],puerta[1],y0-1,C.dintel+.1));
  out.push({id:sx>0?'costado-izquierdo':'costado-derecho',nombre:sx>0?'Costado del conductor':'Costado de la puerta',o:[sx*W/2,y0,sx>0?L/2:-L/2],u:[0,0,-sx],v:[0,1,0],n:[sx,0,0],ancho:L,alto:y1-y0,huecos});}
 for(const [lado,sz] of [['frente',1],['cola',-1]]){const X=x=>sz>0?x+W/2:W/2-x,hu=(xa,xb,ya,yb)=>({u0:Math.min(X(xa),X(xb)),u1:Math.max(X(xa),X(xb)),y0:ya-y0,y1:yb-y0});
  const huecos=[hu(-W/2+.06,W/2-.06,C.antepecho,C.dintel),hu(-W*.3-.02,W*.3+.02,alto-.42,alto-.14),hu(-W/2,W/2,y0-1,.55)];for(const s of [-1,1])huecos.push(hu(s*(W/2-.3)-.17,s*(W/2-.3)+.17,.52,.88));
  out.push({id:lado,nombre:lado==='frente'?'Frente':'Cola',o:[-sz*W/2,y0,sz*L/2],u:[sz,0,0],v:[0,1,0],n:[0,0,sz],ancho:W,alto:y1-y0,huecos});}
 out.push({id:'techo',nombre:'Techo',o:[-W/2,alto,L/2],u:[1,0,0],v:[0,0,-1],n:[0,1,0],ancho:W,alto:L,huecos:[]});
 return out;}
