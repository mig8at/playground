// LA INMOBILIARIA, fuera de la vista (2026-12-06, Miguel: «en cada ciudad abra un solo concesionario y una inmobiliaria; empecemos por la
// inmobiliaria: al entrar, un asesor de venta, y al hablar con él nos deja sobrevolar la ciudad y seleccionar un edificio o una casa de las
// afueras; al seleccionar el edificio sale qué piso desea, con los pisos que tienen apartamentos disponibles, y al seleccionar el apartamento
// lo puedo ver en 3D y sale la opción de comprar»).
// crearInmobiliaria(X): X es lo que la vista le presta —cada X.nombre se lee al usarlo—; devuelve lo que la vista usa de acá.
//  · EL ASESOR: un personaje dibujado a mano (engine/personajes.js) parado en el local de la inmobiliaria (engine/blueprint.js
//    ponerInmobiliaria: una por ciudad); mira al jugador cuando se acerca y, a INMO.cerca m, E es «Hablar con el asesor».
//  · LAS FASES (inmo.value.fase):
//    'hola'  — el saludo del asesor;
//    'volar' — la ciudad desde el aire: arrastrar gira, la rueda acerca, WASD corre el centro. Lo que hay bajo el ratón queda con el velo
//              verde (views/demo/mira.js ponerContorno, el estándar del juego; gris si ahí no se venden viviendas); el clic lo elige;
//    'pisos' — el edificio aislado (views/demo/estudio.js) y sus pisos, con los apartamentos disponibles de cada uno; elegir un piso lo
//              corta ahí y muestra sus apartamentos;
//    'depto' — el apartamento solo, en 3D (la casa de muñecas de estudio.js), con su ficha y «Comprar»;
//    'casa'  — una casa (de manzana o del monte) aislada, con su ficha.
//    Esc o «Volver» retrocede un paso; desde el aire, «Salir» vuelve a la inmobiliaria con la cámara donde estaba.
//  · COMPRAR: la toma de siempre del servidor (servidor/pintura.mjs tomar): la primera vivienda —un departamento— es gratis; las demás se
//    pagan con las monedas. estadoDe(k) dice de quién es, si es gratis, el precio y cuánto falta (lo usa también la ficha de la puerta).
import {ref} from 'vue';
import * as THREE from 'three';
import {makeCubo,ponerDiseno,moverCubo} from '../../lib/cubo3d.js';
import {disenoDePersonaje} from '../../engine/personajes.js';
import {propiedadesDe,CLASE} from '../../engine/propiedades.js';
import {razonParaNoTomar,razonDeLimite,LIMITES} from '../../engine/duenos.js';
import {accionMural} from '../../lib/pinturaGuardada.js';
import {createHouses} from '../../lib/vivienda3d.js';
import {bordesDe} from '../../engine/duplex.js';
import {pendienteEn} from '../../engine/techos.js';
import {MANSARDA} from '../../engine/medidas.js';
import {etiquetar} from '../../lib/capas3d.js';

export const INMO={cerca:2.2,mira:8,gira:6,piso:{pitch:1.05,acerca:.75,min:18},
 vuelo:{dist:170,min:40,max:380,pitch:.95,pitchMin:.3,pitchMax:1.45,gira:.005,inclina:.004,corre:70,niebla:[400,1600],señalaCada:80},
 asesor:{personaje:'senor',nombre:'asesor'}};

export function crearInmobiliaria(X){
const inmo=ref(null),bajo=ref(null);let asesor=null,vuelo=null,props=null,propsPlan=null,cajas=null,arrastre=null,ultimaSeña=0;
const PM=()=>X.plan?.entero||X.plan;
const ndc=new THREE.Vector2(),ray=new THREE.Raycaster(),punto=new THREE.Vector3();

// LAS PROPIEDADES Y DE QUIÉN SON
function propiedades(){const P=PM();if(!P)return [];if(propsPlan!==P){propsPlan=P;props=propiedadesDe(P);}return props;}
const propiedad=k=>propiedades().find(p=>p.id===k)||null;
const duenos=()=>X.murales?.duenos||{};
function estadoDe(k){const D=duenos(),dueno=D[k]||null,mias=Object.values(D).filter(u=>u===X.yo).length,P=propiedad(k),no=razonParaNoTomar(k,dueno,X.yo,mias,!!P?.duplex),saldo=X.murales?.saldo||0;
 const limite=!dueno?razonDeLimite(mias):null,precio=!dueno&&no&&!limite?(P?.precio||0):0;return {k,P,dueno,mia:dueno===X.yo,gratis:!dueno&&!no&&!limite,precio,saldo,falta:Math.max(0,precio-saldo),limite,mias,tope:LIMITES.viviendas};}/* (limite: ya tiene las que se pueden en esta ciudad —engine/duenos.js LIMITES—) */
const nombreDe=P=>P?(P.clase==='casa_monte'?CLASE.casa_monte:P.nombre):'Esta vivienda';
const detalleDe=P=>P?[P.direccion,P.area+' m²',P.dormitorios?P.dormitorios+(P.dormitorios===1?' dormitorio':' dormitorios'):'',P.clase==='departamento'?'piso '+P.piso:''/* (el piso como lo dice el número del apartamento: los 301 en el piso 3) */,P.clase==='casa_monte'?'para '+P.nombre.toLowerCase():''].filter(Boolean).join(' · '):'';

// EL ASESOR
function armar(){quitar();const L=X.plan?.lots?.find(l=>l.giro==='inmobiliaria');if(!L)return null;
 const qs=L.levels?.[0]?.rooms.filter(q=>q.type==='local')||[];if(!qs.length)return null;const q=qs.reduce((a,b)=>a.w*a.h>=b.w*b.h?a:b);
 const c=makeCubo(INMO.asesor.nombre);ponerDiseno(c,disenoDePersonaje(INMO.asesor.personaje),INMO.asesor.nombre);
 const y=X.world.lots.get(L.id)?.raise||0,x=q.x+q.w/2,z=q.y+q.h/2;c.holder.position.set(x,y,z);c.holder.name='inmobiliaria:asesor';/* (2026-12-07: el asesor está adentro de la oficina, así que es de ese edificio —capas3d: «los objetos que están dentro de una casa
   deberían pertenecer a esa casa»—; sin capa, al quitar los edificios quedaba parado en el aire —validar-capas—) */etiquetar(c.holder,'edificios:interiores',{lote:L.id});X.scene.add(c.holder);moverCubo(c,false,0);
 asesor={c,x,y,z,lote:L.id,nombre:L.shopName||'la inmobiliaria'};return asesor;}
function quitar(){if(!asesor)return;X.scene.remove(asesor.c.holder);asesor.c.dispose?.();asesor=null;}
// (cada cuadro: mira al jugador si está cerca; no se ve en el estudio —el edificio aislado—)
function cada(dt){if(!asesor)return;const h=asesor.c.holder;h.visible=!X.edificio.value;if(!h.visible)return;
 const dx=X.player.x-asesor.x,dz=X.player.z-asesor.z;if(Math.hypot(dx,dz)<INMO.mira){const quiere=Math.atan2(dx,dz);let d=quiere-h.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));h.rotation.y+=d*Math.min(1,dt*INMO.gira);}
 moverCubo(asesor.c,false,dt);}
// (¿el jugador está junto al asesor? a INMO.cerca m y en su piso)
function cerca(){if(!asesor||inmo.value||X.drone.value)return null;const d=Math.hypot(X.player.x-asesor.x,X.player.z-asesor.z);
 return d<INMO.cerca&&Math.abs((X.player.feet??0)-asesor.y)<1.5?{d,nombre:asesor.nombre}:null;}
function hablar(){if(!asesor)return;X.controls?.unlock?.();X.keys.clear();inmo.value={fase:'hola',nombre:asesor.nombre};}

// DESDE EL AIRE: una órbita sobre la ciudad (su centro empieza en la inmobiliaria)
function volar(){if(!vuelo){const e=new THREE.Euler().setFromQuaternion(X.camera.quaternion,'YXZ'),V=INMO.vuelo;
  vuelo={cx:asesor?.x??X.player.x,cz:asesor?.z??X.player.z,cy:0,yaw:e.y,pitch:V.pitch,dist:V.dist,antes:{pos:X.camera.position.clone(),quat:X.camera.quaternion.clone()},niebla:[X.scene.fog.near,X.scene.fog.far]};}
 armarCajas();inmo.value={...inmo.value,fase:'volar'};bajo.value=null;}
function paso(dt){const v=vuelo;if(!v||inmo.value?.fase!=='volar')return;const V=INMO.vuelo,K=X.keys;
 const fw=(K.has('KeyW')||K.has('ArrowUp')?1:0)-(K.has('KeyS')||K.has('ArrowDown')?1:0),st=(K.has('KeyD')||K.has('ArrowRight')?1:0)-(K.has('KeyA')||K.has('ArrowLeft')?1:0);
 if(fw||st){const s=V.corre*dt*(v.dist/V.dist),sy=Math.sin(v.yaw),cy=Math.cos(v.yaw);v.cx+=(-sy*fw+cy*st)*s;v.cz+=(-cy*fw-sy*st)*s;
  const sz=X.world.size;v.cx=Math.max(-60,Math.min(sz.w+60,v.cx));v.cz=Math.max(-60,Math.min(sz.h+60,v.cz));}
 const cp=Math.cos(v.pitch);X.camera.position.set(v.cx+Math.sin(v.yaw)*cp*v.dist,v.cy+Math.sin(v.pitch)*v.dist,v.cz+Math.cos(v.yaw)*cp*v.dist);X.camera.lookAt(v.cx,v.cy,v.cz);
 X.scene.fog.near=V.niebla[0];X.scene.fog.far=V.niebla[1];}
// (las cajas que se pueden señalar: todos los edificios —los que no venden viviendas, en gris, tapan a los de atrás— y las casas del monte)
function armarCajas(){const ps=propiedades(),vende=new Map();for(const p of ps){if(p.clase!=='departamento'&&p.clase!=='casa')continue;const n=vende.get(p.lote)||{total:0};n.total++;vende.set(p.lote,n);}
 cajas=[];for(const L of X.plan.lots){if(!L.parts?.length)continue;const m={tipo:'edificio',lote:L.id,puede:vende.has(L.id)};for(const b of X.MIRA_.cajasDe(m))cajas.push({m,box:caja(b)});}
 (X.plan.isla?.casas||[]).forEach((c,i)=>{if(!c?.spec||!X.viviendas?.houses?.[i])return;const m={tipo:'casa',casa:i,puede:!!propiedad('M'+i)};try{for(const b of X.MIRA_.cajasDe(m))cajas.push({m,box:caja(b)});}catch{}});}
const caja=b=>new THREE.Box3(new THREE.Vector3(b.x-b.w/2,b.y-b.h/2,b.z-b.d/2),new THREE.Vector3(b.x+b.w/2,b.y+b.h/2,b.z+b.d/2));
function bajoRaton(e){if(!cajas)return null;const r=X.renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);ray.setFromCamera(ndc,X.camera);
 let mejor=null,dm=Infinity;for(const c of cajas){if(ray.ray.intersectBox(c.box,punto)){const d=punto.distanceTo(ray.ray.origin);if(d<dm){dm=d;mejor=c.m;}}}return mejor;}
const mismo=(a,b)=>a===b||(!!a&&!!b&&a.tipo===b.tipo&&a.lote===b.lote&&a.casa===b.casa);
function señalar(m){if(mismo(m,bajo.value))return;bajo.value=m?{...m,info:infoDe(m)}:null;X.MIRA_.ponerContorno(m);}
// (lo que se dice del edificio o la casa señalada: su nombre y cuántos apartamentos hay disponibles, desde qué precio)
function infoDe(m){if(m.tipo==='casa'){const s=estadoDe('M'+m.casa);return {nombre:CLASE.casa_monte,texto:s.dueno?(s.mia?'Es tuya':'Es de '+s.dueno):s.gratis?'Disponible':'Disponible · '+dinero(s.precio)};}
 const L=X.plan.lots[m.lote],nombre=X.edificioNombre?.(m.lote)||L?.name||'Edificio';if(!m.puede)return {nombre,texto:'Aquí no se venden viviendas'};
 const ps=propiedades().filter(p=>p.lote===m.lote&&(p.clase==='departamento'||p.clase==='casa')),D=duenos(),libres=ps.filter(p=>!D[p.id]);
 if(ps[0]?.clase==='casa')return {nombre,texto:libres.length?'Casa disponible · '+dinero(ps[0].precio):'Casa vendida'};
 return {nombre,texto:libres.length?`${libres.length} de ${ps.length} apartamentos disponibles · desde ${dinero(Math.min(...libres.map(p=>p.precio)))}`:'Todo vendido'};}
const dinero=n=>X.dinero(n);

// ELEGIR: el edificio (sus pisos) o la casa (su ficha)
// (una casa —de manzana o del monte—, como el apartamento: sola y girando en su panel —2026-12-06, Miguel: «sí» a hacer lo mismo con las
// casas—, sin salir del aire; un edificio, aislado con sus pisos)
function elegir(m){if(!m?.puede)return;señalar(null);
 if(m.tipo==='casa'){inmo.value={...inmo.value,fase:'casa',casa:m,edificio:CLASE.casa_monte,ficha:estadoDe('M'+m.casa)};return;}
 const ps=propiedades().filter(p=>p.lote===m.lote&&(p.clase==='departamento'||p.clase==='casa'));if(!ps.length)return;
 if(ps[0].clase==='casa'){inmo.value={...inmo.value,fase:'casa',casa:m,edificio:X.edificioNombre?.(m.lote)||'Casa',ficha:estadoDe(ps[0].id)};return;}
 X.entrarEdificio(m.lote,{pintar:false});sinCarteles();
 inmo.value={...inmo.value,fase:'pisos',lote:m.lote,edificio:X.edificioNombre?.(m.lote)||'Edificio',piso:null,pisos:pisosDe(m.lote),deptos:[]};}
// (los pisos del edificio con apartamentos: de arriba abajo, cuántos hay disponibles y desde qué precio)
function pisosDe(lote){const D=duenos(),por=new Map();for(const p of propiedades()){if(p.lote!==lote||p.clase!=='departamento')continue;const g=por.get(p.piso)||por.set(p.piso,[]).get(p.piso);g.push(p);}
 return [...por.entries()].sort((a,b)=>b[0]-a[0]).map(([piso,ps])=>{const libres=ps.filter(p=>!D[p.id]);return {piso,total:ps.length,libres:libres.length,desde:libres.length?Math.min(...libres.map(p=>p.precio)):0};});}
function deptosDe(lote,piso){const D=duenos();return propiedades().filter(p=>p.lote===lote&&p.clase==='departamento'&&p.piso===piso).sort((a,b)=>a.unidad-b.unidad).map(p=>({...p,dueno:D[p.id]||null}));}
// (la vista del piso: cortado ahí, con su interior, mirado desde arriba)
function verPiso(piso){const I=inmo.value;if(!I||I.lote==null)return;X.cortarEn(piso);if(!X.capas.interior)X.capa('interior');const o=X.orbita;if(o){o.pitch=INMO.piso.pitch;o.dist=Math.max(INMO.piso.min,o.dist*INMO.piso.acerca);}sinCarteles();inmo.value={...I,fase:'pisos',piso,deptos:deptosDe(I.lote,piso)};}
// (el apartamento elegido, aislado y girando como el carro del concesionario —2026-12-06, Miguel: «que se vea en 3D aislado el apartamento como el
// carro»—: components/PanelVivienda.vue con modeloDepto; las flechas pasan por los apartamentos de ese piso)
function verDepto(p){const I=inmo.value;if(!I)return;resaltar(null);inmo.value={...I,fase:'depto',depto:p,ficha:estadoDe(p.id)};}
function moverDepto(d){const I=inmo.value;if(I?.fase!=='depto'||!I.deptos?.length)return;const n=I.deptos.length,k=I.deptos.findIndex(x=>x.id===I.depto?.id),p=I.deptos[((k+d)%n+n)%n];inmo.value={...I,depto:p,ficha:estadoDe(p.id)};}
// LA CASA SOLA, EN 3D: la del monte, armada sola como la arma la ciudad (lib/vivienda3d.js createHouses, con su kit); la de manzana, su lote solo
// (views/demo/estudio.js mundoDeLote). Su caja —la de la mira— la centra con el piso en y=0. → {group, radio, alto, dispose} o null
function modeloCasa(m,nivel=null){let cont=null;try{cont=m.tipo==='casa'?createHouses([soloPiso(X.itemDeCasa(X.plan.isla.casas[m.casa]),nivel)],{kit:X.kitCasas()}):X.mundoDeLote(m.lote);}catch(e){console.warn('la casa sola',e);}if(!cont)return null;
 // (la del monte trae más que sus paredes —el terreno de su casilla, el techo, el jardín—: su caja es la de todo lo que se arma; la de manzana
 // trae escondido lo del mundo que no es suyo: su caja es la de la mira)
 let x0,x1,y0,y1,z0,z1;if(m.tipo==='casa'){cont.group.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(cont.group);({x:x0,y:y0,z:z0}=b.min);({x:x1,y:y1,z:z1}=b.max);}
 else{const B=X.MIRA_.cajasDe(m);x0=Math.min(...B.map(b=>b.x-b.w/2));x1=Math.max(...B.map(b=>b.x+b.w/2));z0=Math.min(...B.map(b=>b.z-b.d/2));z1=Math.max(...B.map(b=>b.z+b.d/2));y0=Math.min(...B.map(b=>b.y-b.h/2));y1=Math.max(...B.map(b=>b.y+b.h/2));}
 const g=new THREE.Group();cont.group.position.set(-(x0+x1)/2,-y0,-(z0+z1)/2);g.add(cont.group);return {group:g,radio:Math.hypot(x1-x0,z1-z0)/2,alto:y1-y0,dispose(){cont.dispose?.();}};}
// EL APARTAMENTO SOLO, EN 3D: sus paredes de adentro (las del plano de la pintura —X.paredes—, con sus huecos de puertas y ventanas) y el piso de
// sus cuartos, centrado en el origen con el piso en y=0. → {group, radio, alto, dispose} o null
// EL APARTAMENTO COMO EN LA CIUDAD (2026-12-06, Miguel: «quiero ver en el panel el apartamento como se ve casi en la ciudad»; «que las uniones
// estén siempre presentes»; con Neon): el edificio aislado —X.mundoDeLote, lo mismo que arma el estudio— con el interior de su piso (y en el
// segundo piso del dúplex, también la mansarda), y una caja de recorte al departamento: en planta, sus cuartos con RECORTE.margen (sus paredes,
// sus ventanas, las buhardillas); en alto, de su losa hasta RECORTE.alto sobre el último piso a la vista —como el corte del estudio—. Los
// planos van en el espacio del modelo (recorte): el panel los hace girar con él. Sin el mundo (falla al armar), la reconstrucción de antes.
const RECORTE={margen:.35,abajo:.25,alto:2.55,piso:3};
function modeloDepto(p,nivel=0){let cont=null,dentro=null;const DX=duplexDe(p),arriba=nivel===1&&!!DX;
 try{cont=X.mundoDeLote(p.lote);}catch(e){console.warn('el edificio solo',e);}if(!cont)return modeloDeptoArmado(p,nivel);
 const pisos=new Set(arriba?[p.piso,p.piso+1]:[p.piso]);try{dentro=cont.world?.armarInterior?.(p.lote,{pisos})||null;if(dentro)cont.group.add(dentro.group);}catch(e){console.warn('el interior',e);}
 const qs=[...X.MIRA_.cuartosDe({lote:p.lote,nivel:p.piso,unidad:p.unidad}),...(arriba?DX.u.rooms:[])];if(!qs.length){dentro?.dispose?.();cont.dispose();return modeloDeptoArmado(p,nivel);}
 const M=RECORTE.margen,x0=Math.min(...qs.map(q=>q.x))-M,x1=Math.max(...qs.map(q=>q.x+q.w))+M,z0=Math.min(...qs.map(q=>q.y))-M,z1=Math.max(...qs.map(q=>q.y+q.h))+M;
 const raise=cont.world?.lots?.get?.(p.lote)?.raise??X.world.lots.get(p.lote)?.raise??0,yP=raise+p.piso*RECORTE.piso,y0=yP-RECORTE.abajo,y1=raise+(p.piso+(arriba?1:0))*RECORTE.piso+RECORTE.alto;
 const cx=(x0+x1)/2,cz=(z0+z1)/2,g=new THREE.Group();cont.group.position.set(-cx,-yP,-cz);g.add(cont.group);
 const P=(nx,ny,nz,c)=>new THREE.Plane(new THREE.Vector3(nx,ny,nz),c),hx=(x1-x0)/2,hz=(z1-z0)/2;
 const recorte=[P(1,0,0,hx),P(-1,0,0,hx),P(0,0,1,hz),P(0,0,-1,hz),P(0,1,0,yP-y0),P(0,-1,0,y1-yP)];
 return {group:g,radio:Math.hypot(hx,hz),alto:y1-yP,recorte,dispose(){dentro?.dispose?.();cont.dispose();}};}
// (la de antes, a mano: las paredes de pintura —X.paredes— y el piso de sus cuartos; queda de respaldo)
function modeloDeptoArmado(p,nivel=0){const D={lote:p.lote,nivel:p.piso,unidad:p.unidad},ws=(X.paredes||[]).filter(X.MIRA_.deDepto(D)),qs=X.MIRA_.cuartosDe(D);if(!ws.length&&!qs.length)return null;
 const g=new THREE.Group(),up=new THREE.Vector3(0,1,0),mp=new THREE.MeshStandardMaterial({color:'#ece7dd',roughness:.9,side:THREE.DoubleSide}),mf=new THREE.MeshStandardMaterial({color:'#c9a77c',roughness:.85});
 for(const w of ws){const ry=Math.atan2(w.n[0],w.n[1]),t=new THREE.Vector3(Math.cos(ry),0,-Math.sin(ry)),n=new THREE.Vector3(w.n[0],0,w.n[1]),A=w.ancho/2,sh=new THREE.Shape();
  sh.moveTo(-A,0);sh.lineTo(A,0);sh.lineTo(A,w.alto);sh.lineTo(-A,w.alto);sh.closePath();
  for(const h of w.huecos||[]){const q=new THREE.Path();q.moveTo(h.u0-A,h.y0);q.lineTo(h.u0-A,h.y1);q.lineTo(h.u1-A,h.y1);q.lineTo(h.u1-A,h.y0);q.closePath();sh.holes.push(q);}
  const m=new THREE.Mesh(new THREE.ShapeGeometry(sh),mp);m.matrixAutoUpdate=false;m.matrix.makeBasis(t,up,n).setPosition(w.c.x+n.x*(w.sale||0),w.y0,w.c.z+n.z*(w.sale||0));m.castShadow=m.receiveShadow=true;g.add(m);}
 const y0=ws.length?Math.min(...ws.map(w=>w.y0)):0;for(const q of qs){const b=new THREE.Mesh(new THREE.BoxGeometry(q.w,.1,q.h),mf);b.position.set(q.x+q.w/2,y0-.05,q.y+q.h/2);b.receiveShadow=true;g.add(b);}
 // (el dúplex: su escalera, que sube al segundo piso —peldaños flotantes, del pie a la llegada—)
 let arriba=null;const DX=duplexDe(p);if(DX){const E=DX.u.escalera,n=E.peldanos||15,ax=E.eje==='x',sg=Math.sign(ax?E.llegada[0]-E.pie[0]:E.llegada[1]-E.pie[1])||1,l=ax?E.w:E.h,t=l/n,o0=ax?(sg>0?E.x:E.x+E.w):(sg>0?E.y:E.y+E.h),sube=NIVEL_DX.alto/n;
  // (el segundo piso, encima y pegado —2026-12-06, Miguel: «cuando muestre el segundo, el de abajo quede pegado para que al girar se entienda
  // que son uno»—: a la altura de un piso sobre el de abajo, donde llega la escalera)
  if(nivel===1){const A=segundoPiso(p);if(A){A.group.position.y=y0+NIVEL_DX.alto;g.add(A.group);arriba=A;}}
  for(let k=0;k<n;k++){const a=o0+sg*(k+.5)*t,b=new THREE.Mesh(ax?new THREE.BoxGeometry(t*1.05,.07,E.h):new THREE.BoxGeometry(E.w,.07,t*1.05),mf);b.position.set(ax?a:E.x+E.w/2,y0+(k+1)*sube-.035,ax?E.y+E.h/2:a);b.castShadow=true;g.add(b);}}
 g.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(g),c=box.getCenter(new THREE.Vector3()),z=box.getSize(new THREE.Vector3());g.position.set(-c.x,-box.min.y,-c.z);
 return {group:g,radio:Math.hypot(z.x,z.z)/2,alto:z.y,dispose(){g.traverse(o=>o.geometry?.dispose());mp.dispose();mf.dispose();arriba?.dispose();}};}
// LOS PISOS EN EL PANEL (2026-12-06, Miguel: «cuando esté uno viendo el apartamento dúplex o la casa de las montañas, unas flechas arriba y
// abajo para ver el primer y segundo piso»): el dúplex, su planta de abajo, o la de arriba encima de ella (modeloDepto con nivel 1, segundoPiso); la casa del monte, cada
// piso destapado —como el piso N del juego: lib/capas3d.js planoSoloPiso— o entera, por fuera. nivelesDe → los nombres, de abajo hacia arriba
// (el panel arranca en el primero; la casa, por fuera).
const NIVELES={depto:['Primer piso','Segundo piso'],casa:['Primer piso','Segundo piso','Por fuera']},NIVEL_DX={alto:3};
function nivelesDe({depto,casa}){if(depto)return duplexDe(depto)?NIVELES.depto:[];if(casa?.tipo!=='casa')return [];const s=X.plan.isla?.casas?.[casa.casa]?.spec;return (s?.hogar?.floors||s?.pisos||1)>1?NIVELES.casa:[];}
// el dúplex de una propiedad: su lote (del plano entero: el de la ciudad puede venir hueco) y su unidad de arriba
function duplexDe(p){if(!p?.duplex)return null;const PM=X.plan.entero||X.plan,L=PM.lots.find(l=>l.id===p.lote),u=L?.duplex?.unidades?.find(u=>u.n===p.unidad);return u?{L,u}:null;}
// la casa hasta el piso nivel+1 y sin techo (nivel null o el último: entera)
function soloPiso(it,nivel){const s=it.spec,H=s.hogar,p=H?.floors||s.pisos||1;if(nivel==null||nivel>=p)return it;const n=nivel+1;
 return {...it,spec:{...s,pisos:n,sinTecho:true,...(H?{hogar:{...H,floors:n,levels:H.levels.slice(0,n)}}:{})}};}
// EL SEGUNDO PISO DEL DÚPLEX (va encima del primero: modeloDepto con nivel 1): el entrepiso (sin el vacío de la doble altura ni el hueco de la escalera), sus barandas, y en cada borde la
// pendiente de la mansarda —de 0 en el borde a su alto, MANSARDA.retiro adentro: engine/techos.js— con sus buhardillas, o un muro derecho
// donde no hay pendiente (contra un vecino alto). Sin techo, visto desde arriba, como el de abajo. Con su piso en y=0 (las x, z del plano).
function segundoPiso(p){const D=duplexDe(p);if(!D)return null;const {L,u}=D,H=MANSARDA.alto,R=MANSARDA.retiro,g=new THREE.Group(),mats=[];
 const mat=(c,o={})=>{const m=new THREE.MeshStandardMaterial({color:c,roughness:.85,side:THREE.DoubleSide,...o});mats.push(m);return m;};
 const mPiso=mat('#c9a77c'),mPared=mat('#ece7dd'),mTecho=mat('#8c929a'),mBar=mat('#3a4048',{roughness:.5}),mVid=mat('#9fc3d6',{roughness:.2,transparent:true,opacity:.55});
 const caja=(x0,y0,z0,x1,y1,z1,m)=>{if(x1-x0<1e-3||y1-y0<1e-3||z1-z0<1e-3)return;const b=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0),m);b.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);b.castShadow=b.receiveShadow=true;g.add(b);};
 const cuad=(P,m)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([...P[0],...P[1],...P[2],...P[0],...P[2],...P[3]],3));geo.computeVertexNormals();const o=new THREE.Mesh(geo,m);o.castShadow=o.receiveShadow=true;g.add(o);};
 const en=(r,x,z)=>x>r.x&&x<r.x+r.w&&z>r.y&&z<r.y+r.h,hueco=(x,z)=>[u.escalera,...(u.vacios||[])].some(r=>en(r,x,z));
 // el piso, por tiras de casillas de 1 m (los cuartos de arriba van en metros enteros)
 for(const q of u.rooms)for(let z=q.y;z<q.y+q.h-1e-6;z++){let x=q.x;while(x<q.x+q.w-1e-6){if(hueco(x+.5,z+.5)){x++;continue;}let x1=x;while(x1<q.x+q.w-1e-6&&!hueco(x1+.5,z+.5))x1++;caja(x,-.1,z,x1,0,z+1,mPiso);x=x1;}}
 // los bordes, metro a metro: la pendiente (con su buhardilla donde el plano pone una) o el muro
 const ventanas=(u.windows||[]).map(w=>{const h=Math.abs(w.y0-w.y1)<1e-3;return {h,f:h?w.y0:w.x0,a0:h?Math.min(w.x0,w.x1):Math.min(w.y0,w.y1),a1:h?Math.max(w.x0,w.x1):Math.max(w.y0,w.y1)};});
 // (las juntas —2026-12-06, Miguel: «se salen aristas que no hacen falta en la junta del techo»—: en la punta de un borde, la franja de
 // pendiente se corta en diagonal contra la del borde que dobla: en una esquina de afuera su lado alto se acorta R —la limatesa—, en una de
 // adentro (la L) se alarga R —la limahoya—; contra un muro, derecha. Antes cada franja llegaba entera a la punta y se cruzaban)
 const enCuartos=(x,z)=>u.rooms.some(q=>x>q.x&&x<q.x+q.w&&z>q.y&&z<q.y+q.h),pend=(x,z)=>!!L.mansarda&&pendienteEn(L.mansarda,x,z);
 const corteEn=(b,a,lado)=>{const Q=(t,d)=>b.h?[t,b.fija+b.sg*d]:[b.fija+b.sg*d,t],afuera=Q(a+lado*.5,.5);// (lado −1: la punta a0; 1: la a1)
  if(enCuartos(...afuera)){const o=Q(a,-.5);return pend(...o)?-lado*R:0;}// (adentro: el piso sigue más allá de la punta)
  const o=Q(a,.5);return pend(...o)?lado*R:0;};
 for(const b of bordesDe(u.rooms)){const c0=corteEn(b,b.a0,-1),c1=corteEn(b,b.a1,1);for(let a=b.a0;a<b.a1-1e-6;a++){const a1=Math.min(b.a1,a+1),m=(a+a1)/2,f=b.fija,P=(t,y,d)=>b.h?[t,y,f+b.sg*d]:[f+b.sg*d,y,t];
  const muro=(t0,t1,y0,y1,mm=mPared)=>b.h?caja(t0,y0,f-.05,t1,y1,f+.05,mm):caja(f-.05,y0,t0,f+.05,y1,t1,mm);
  const [mx,,mz]=P(m,0,0);if(!(L.mansarda&&pendienteEn(L.mansarda,mx,mz))){muro(a,a1,0,H);continue;}
  const v=ventanas.find(v=>v.h===b.h&&Math.abs(v.f-f)<.05&&v.a1>a+.01&&v.a0<a1-.01);
  if(!v){const t0=Math.abs(a-b.a0)<1e-6?a-c0:a,t1=Math.abs(a1-b.a1)<1e-6?a1-c1:a1;// (la punta del borde, cortada o alargada; si no, derecha)
   if(t1>t0+1e-3)cuad([P(a,0,0),P(a1,0,0),P(t1,H,R),P(t0,H,R)],mTecho);else cuad([P(a,0,0),P(a1,0,0),P((t0+t1)/2,H,R),P((t0+t1)/2,H,R)],mTecho);continue;}
  // (la buhardilla: el frente derecho, con su vidrio de 0,9 a 2,1 m)
  const g0=Math.max(a,v.a0),g1=Math.min(a1,v.a1);muro(a,a1,0,.9);muro(a,a1,2.1,H);muro(a,g0,.9,2.1);muro(g1,a1,.9,2.1);muro(g0,g1,.9,2.1,mVid);}}
 // las barandas: pasamanos y un paño de vidrio
 for(const r of u.barandas||[]){const h=Math.abs(r.y0-r.y1)<1e-3,t0=h?Math.min(r.x0,r.x1):Math.min(r.y0,r.y1),t1=h?Math.max(r.x0,r.x1):Math.max(r.y0,r.y1),f=h?r.y0:r.x0;
  if(h){caja(t0,.92,f-.03,t1,.97,f+.03,mBar);caja(t0,.05,f-.01,t1,.92,f+.01,mVid);}else{caja(f-.03,.92,t0,f+.03,.97,t1,mBar);caja(f-.01,.05,t0,f+.01,.92,t1,mVid);}}
 return {group:g,dispose(){g.traverse(o=>o.geometry?.dispose());mats.forEach(m=>m.dispose());}};}
async function comprar(){const I=inmo.value,s=I?.ficha;if(!s||s.comprando||s.mia||s.dueno)return;inmo.value={...I,ficha:{...s,comprando:true,error:''}};
 const r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'tomar',propiedad:s.k});if(!inmo.value)return r;
 if(!r?.ok){inmo.value={...inmo.value,ficha:{...s,comprando:false,error:r?.razon||'No se pudo: sin conexión con el servidor.'}};return r;}
 await X.cargarPintura();if(inmo.value)inmo.value={...inmo.value,ficha:{...estadoDe(s.k),mia:true,recien:true},...(inmo.value.lote!=null&&inmo.value.piso!=null?{deptos:deptosDe(inmo.value.lote,inmo.value.piso)}:{})};return r;}

// (en el edificio aislado, los carteles de «aquí no se puede pintar» son del modo pintar: fuera)
function sinCarteles(){X.scene.traverse(o=>{if(o.name==='tapadas')o.visible=false;});}
// (el apartamento de la lista bajo el ratón, con el velo verde —views/demo/mira.js—; gris si ya tiene dueño)
function resaltar(p){X.MIRA_.ponerContorno(p?{tipo:'depto',D:{lote:p.lote,nivel:p.piso,unidad:p.unidad},puede:!p.dueno}:null);}
// VOLVER Y SALIR
function volver(){const I=inmo.value;if(!I)return;
 if(I.fase==='depto'){inmo.value={...I,fase:'pisos',ficha:null,depto:null,pisos:pisosDe(I.lote),deptos:deptosDe(I.lote,I.piso)};return;}/* (el panel del apartamento se cierra; el piso sigue cortado detrás) */
 if(I.fase==='pisos'&&I.piso!=null){resaltar(null);X.cortarEn(null);if(X.capas.interior)X.capa('interior');inmo.value={...I,piso:null,deptos:[],pisos:pisosDe(I.lote)};return;}
 if(I.fase==='pisos'||I.fase==='casa'){if(X.edificio.value)X.salirEdificio();inmo.value={fase:'volar',nombre:I.nombre};armarCajas();return;}
 cerrar();}
function cerrar(){if(X.edificio.value)X.salirEdificio();señalar(null);
 if(vuelo){X.camera.position.copy(vuelo.antes.pos);X.camera.quaternion.copy(vuelo.antes.quat);X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');[X.scene.fog.near,X.scene.fog.far]=vuelo.niebla;vuelo=null;}
 cajas=null;arrastre=null;inmo.value=null;}

// EL RATÓN Y LAS TECLAS (la vista los pasa primero por acá; true: era de la inmobiliaria)
function alBajar(e){const f=inmo.value?.fase;if(!f)return false;if(f==='volar'){arrastre={x:e.clientX,y:e.clientY,moved:false};return true;}return f==='hola';}
function alMover(e){if(inmo.value?.fase!=='volar')return false;const V=INMO.vuelo;
 if(arrastre){const dx=e.clientX-arrastre.x,dy=e.clientY-arrastre.y;if(Math.abs(dx)+Math.abs(dy)>3)arrastre.moved=true;arrastre.x=e.clientX;arrastre.y=e.clientY;
  if(arrastre.moved){vuelo.yaw-=dx*V.gira;vuelo.pitch=Math.max(V.pitchMin,Math.min(V.pitchMax,vuelo.pitch+dy*V.inclina));}return true;}
 if(e.target!==X.renderer?.domElement)return true;const t=performance.now();if(t-ultimaSeña>V.señalaCada){ultimaSeña=t;señalar(bajoRaton(e));}return true;}
function alSoltar(e){const f=inmo.value?.fase;if(!f)return false;if(f==='volar'){const a=arrastre;arrastre=null;if(a&&!a.moved&&e.target===X.renderer?.domElement){const m=bajoRaton(e);if(m?.puede)elegir(m);else señalar(m);}}return true;}
function rueda(e){if(inmo.value?.fase!=='volar')return false;e.preventDefault();const V=INMO.vuelo;vuelo.dist=Math.max(V.min,Math.min(V.max,vuelo.dist*(e.deltaY>0?1.12:1/1.12)));return true;}
// (Esc retrocede; las demás teclas no hacen lo de siempre —pintar, el dron, el cubo—, salvo moverse: en el aire corren el centro)
const MUEVE=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function alTecla(e){if(!inmo.value)return false;if(e.code==='Escape'){if(e.type==='keydown')volver();return true;}return !MUEVE.has(e.code);}

return {inmo,bajo,resaltar,moverDepto,modeloDepto,modeloCasa,nivelesDe,armar,quitar,cada,cerca,hablar,volar,paso,elegir,verPiso,verDepto,comprar,volver,cerrar,estadoDe,nombreDe,detalleDe,propiedad,alBajar,alMover,alSoltar,rueda,alTecla,
 get activa(){return !!inmo.value;},get volando(){return inmo.value?.fase==='volar';},get asesor(){return asesor;},get vuelo(){return vuelo;},bajoRaton,señalar};}
