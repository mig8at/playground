// LA MIRA: ELEGIR QUÉ PINTAR, CAMINANDO, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearMira(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {ref} from 'vue';
import * as THREE from 'three';
import {esMio,carroDe} from '../../engine/concesionario.js';
import {createHouses} from '../../lib/vivienda3d.js';
import {paredesTapadas} from '../../engine/muros.js';
import {propiedadDePared,claseDePropiedad,razonParaNoTomar} from '../../engine/duenos.js';
import {accionMural} from '../../lib/pinturaGuardada.js';
import {propiedadesDe} from '../../engine/propiedades.js';
import {dinero,razonParaNoComprar} from '../../engine/moneda.js';

export function crearMira(X){
// ELEGIR QUÉ PINTAR, CAMINANDO (2026-11-27, Miguel: «caminando por la ciudad, presiono Shift y se le pone contorno verde al edificio, bus
// o carro —si es el dueño— para indicar que quiere pintar ese lugar… al hacer clic sale un mensaje: ¿quieres pintar este edificio, carro o
// bus? con una vista a la derecha rotando sobre su eje… al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar»).
// Mayús QUIETO (con las flechas, Mayús es correr): lo que hay en el centro de la vista, a MIRA.lejos m o menos —un edificio, una casa del
// monte, un bus (son públicos) o un carro tuyo— queda con su contorno verde (gris si no se puede: un carro ajeno) y abajo, «Clic · pintar…».
// El clic abre la pregunta con la vista que gira (otra cámara, dibujada en el recuadro de la derecha); «Sí, pintar» entra al modo de
// siempre de ese edificio —ver sólo ese y elegir sus partes— (entrarEdificio, entrarCasa).
const MIRA={lejos:45,paso:.5,verde:'#2ee88a',gris:'#9aa3a8'};
let mirado=null,contornoMira=null,camVista=null,vistaAng=0,contornoPass=null,siluetaMira=null;const pregunta=ref(null),cajaVista=ref(null),miraTexto=ref('');
// (el rayo del centro de la vista contra los vehículos —su caja girada—, los edificios y las casas: lo más cerca)
function objetivoMirado(){const o=X.camera.position,d=new THREE.Vector3();X.camera.getWorldDirection(d);let mejor=null;
 // (LOS INTERIORES —2026-11-27, Miguel: «lo mismo para interiores»—: adentro de un apartamento, lo que se pinta es ese apartamento —sus paredes de
 // adentro, en la casa de muñecas—, mire hacia donde mire)
 const D=X.deptoDelJugador(),adentro=D&&X.paredes.some(deDepto(D))?{t:0,tipo:'depto',D,puede:true,nombre:nombreDepto(D),donde:X.edificioNombre(D.lote)}:null;/* (sin paredes de adentro que se pinten, no; un vehículo al que se apunte gana —tu carro en el salón del concesionario—) */
 for(const v of X.traffic?.vehicles||[]){if(v.group?.visible===false)continue;const dx=v.x-o.x,dz=v.z-o.z;if(dx*dx+dz*dz>MIRA.lejos*MIRA.lejos)continue;const s=Math.sin(v.yaw),c=Math.cos(v.yaw),y0=v.y||0;
  // (el rayo en el marco del vehículo: el método de las losas)
  const L=(px,py,pz)=>[(px)*c-(pz)*s,py,(px)*s+(pz)*c],P=L(o.x-v.x,o.y-y0,o.z-v.z),D=L(d.x,d.y,d.z),mn=[-v.wid/2,0,-v.len/2],mx=[v.wid/2,v.alto,v.len/2];let t0=0,t1=MIRA.lejos,ok=true;
  for(let k=0;k<3&&ok;k++){if(Math.abs(D[k])<1e-9){if(P[k]<mn[k]||P[k]>mx[k])ok=false;continue;}let a=(mn[k]-P[k])/D[k],b=(mx[k]-P[k])/D[k];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)ok=false;}
  if(ok&&(!mejor||t0<mejor.t)){const bus=v.type==='bus';mejor={t:t0,tipo:'vehiculo',v,puede:bus,nombre:bus?`el bus${v.linea&&X.traffic.lineas?.[v.linea.k]?' de la línea '+X.traffic.lineas[v.linea.k].nombre:''}`:'este carro',por:bus?null:'Este carro no es tuyo: los carros son de su dueño, los buses de todos.'};}}
 for(const x of X.exhibidos||[]){if(!esMio(X.estado,x.id))continue;const M=carroDe(x.modelo),v={x:x.x,z:x.z,yaw:x.ry||0,y:(X.world.lots.get(x.lote)?.raise||0),len:M.largo,wid:M.ancho,alto:M.alto};const s=Math.sin(v.yaw),c=Math.cos(v.yaw),L=(px,py,pz)=>[px*c-pz*s,py,px*s+pz*c],P=L(o.x-v.x,o.y-v.y,o.z-v.z),D=L(d.x,d.y,d.z),mn=[-v.wid/2,0,-v.len/2],mx=[v.wid/2,v.alto,v.len/2];let t0=0,t1=MIRA.lejos,ok=true;
  for(let k=0;k<3&&ok;k++){if(Math.abs(D[k])<1e-9){if(P[k]<mn[k]||P[k]>mx[k])ok=false;continue;}let a=(mn[k]-P[k])/D[k],b=(mx[k]-P[k])/D[k];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)ok=false;}
  if(ok&&(!mejor||t0<mejor.t))mejor={t:t0,tipo:'vehiculo',v,puede:true,nombre:`tu ${M.nombre}`,mio:x};}
 if(D){const v=mejor?.v,enCuarto=v&&cuartosDe(D).some(r=>v.x>r.x-.5&&v.x<r.x+r.w+.5&&v.z>r.y-.5&&v.z<r.y+r.h+.5);return enCuarto?mejor:adentro;}/* (adentro, el vehículo mirado si está en ese cuarto —tu carro en el salón; uno de afuera, a través de la pared, no— o el cuarto; no los edificios de afuera) */
 // (los edificios y las casas: se avanza por el rayo hasta dar con uno, por debajo de su techo)
 for(let t=1;t<Math.min(MIRA.lejos,mejor?mejor.t:Infinity);t+=MIRA.paso){const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;if(y<-1)break;
  const k=X.world.lotAt(x,z);if(k>=0){const W=X.world.lots.get(k),top=(W?.raise||0)+(X.plan.lots[k]?.floors||1)*3+.5;if(y<=top&&X.plan.lots[k]?.parts?.length){mejor={t,tipo:'edificio',lote:k,puede:true,nombre:(n=>n==='Este edificio'?'este edificio':`«${n}»`)(X.edificioNombre(k))};/* (el mismo nombre que el modo pintar y el modo edificio: edificioNombre) */break;}}
  const i=X.viviendas?.houseAt?.(x,z);if(i!=null){const h=X.viviendas.houses[i];if(y<=h.y+h.alto+.3){mejor={t,tipo:'casa',casa:i,puede:true,nombre:'esta casa'};break;}}}
 return mejor;}
// (el contorno: las aristas de las cajas de lo mirado, verdes —o grises—, que se ven también a través de lo que lo tape, y un velo tenue)
// (lo de un «departamento»: el de un apartamento, sus cuartos y sus paredes de adentro; el de un cuarto sin departamento —un local, una oficina,
// una zona común—, ese cuarto solo: como engine/murales.js, que junta las de adentro por departamento o, si no hay, por cuarto)
const deDepto=D=>w=>w.clase==='interior'&&w.lote===D.lote&&w.nivel===D.nivel&&(D.unidad!=null?w.unidad===D.unidad:w.cuarto===D.cuarto);
const cuartosDe=D=>{if(D.casa!=null){/* (una casa: el rectángulo de sus paredes de adentro de ese piso) */const ps=X.paredes.filter(deDepto(D)).flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});if(!ps.length)return [];
  const xs=ps.map(p=>p[0]),zs=ps.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...zs);return [{x,y,w:Math.max(...xs)-x,h:Math.max(...zs)-y}];}
 return (X.plan.lots[D.lote]?.levels?.[D.nivel]?.rooms||[]).filter(r=>D.unidad!=null?r.unit===D.unidad:r.id===D.cuarto);};
const mismoDepto=(a,b)=>a.lote===b.lote&&a.nivel===b.nivel&&a.unidad===b.unidad&&a.cuarto===b.cuarto;
const CUARTO={casa:'esta casa por dentro',local:'el local',oficina:'la oficina',bano:'el baño',sanitario:'el baño',deposito:'el depósito',vestibulo:'el vestíbulo',recepcion:'la recepción',abierta:'la oficina abierta',reuniones:'la sala de reuniones',cocineta:'la cocineta',boveda:'la bóveda',ropas:'el cuarto de ropas',sala_cocina:'la sala-cocina',dormitorio:'el dormitorio',habitacion:'la habitación',habitacion_h:'la habitación',entrada:'la entrada',secretaria:'la secretaría',aula:'el aula',comedor:'el comedor',sala_prof:'la sala de profesores',celda:'la celda',interrogatorio:'la sala de interrogatorio',prestamo:'el préstamo',estanteria:'la estantería',infantil:'la sala infantil',lectura:'la sala de lectura',archivo:'el archivo',urgencias:'urgencias',consultorio:'el consultorio',enfermeria:'la enfermería'};
function nombreDepto(D){if(D.unidad!=null)return `el apto ${D.unidad}`;const L=X.plan.lots[D.lote];if(D.tipo==='local'&&L?.shopName)return `el local «${L.shopName}»`;return CUARTO[D.tipo]||'este cuarto';}
function pisoDepto(D){const ps=X.paredes.filter(deDepto(D));return ps.length?Math.min(...ps.map(w=>w.y0)):(X.world.lots.get(D.lote)?.raise||0)+D.nivel*3;}
function cajasDe(m){if(m.tipo==='depto'){const D=m.D,qs=cuartosDe(D),y=pisoDepto(D);return qs.map(r=>({x:r.x+r.w/2,z:r.y+r.h/2,y:y+X.CORTE.alto/2,w:r.w-.1,h:X.CORTE.alto-.05,d:r.h-.1,ry:0}));}
 if(m.tipo==='edificio'){const L=X.plan.lots[m.lote],y0=X.world.lots.get(m.lote)?.raise||0,alto=(L.floors||1)*3;return L.parts.map(p=>({x:p.x+p.w/2,z:p.y+p.h/2,y:y0+alto/2,w:p.w,h:alto,d:p.h,ry:0}));}
 if(m.tipo==='casa'){const ws=X.paredes.filter(w=>w.casa===m.casa),h=X.viviendas.houses[m.casa];if(!ws.length)return [{x:h.x,z:h.z,y:h.y+h.alto/2,w:6,h:h.alto,d:6,ry:h.ry}];const pts=ws.flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});
  const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),y0=Math.min(...ws.map(w=>w.y0)),y1=Math.max(...ws.map(w=>w.plano?w.y0:w.y0+w.alto))+1.2;return [{x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,y:(y0+y1)/2,w:Math.max(...xs)-Math.min(...xs),h:y1-y0,d:Math.max(...zs)-Math.min(...zs),ry:0}];}
 const v=m.v;return [{x:v.x,z:v.z,y:(v.y||0)+v.alto/2,w:v.wid+.08,h:v.alto+.08,d:v.len+.08,ry:v.yaw}];}
// (LA SILUETA —2026-11-27, Miguel: «que el verde sea de todo el exterior del edificio —paredes, escaleras de entrada, techo— y que sólo
// delinee la parte que se ve; no hacen falta las líneas de profundidad»—: del edificio, la casa o el vehículo, una copia armada sola
// —mundoDeLote, createHouses, autoAislado— con un material que no pinta nada, en la escena, y el contorno de su silueta (contornoPass); el
// apartamento, que se mira desde adentro, sigue con sus cajas)
// (¿lo mismo? el mismo edificio, casa, apartamento o vehículo —tu carro, por su id: su caja se arma de nuevo en cada mirada—)
const mismaMira=(a,b)=>!!a&&!!b&&a.tipo===b.tipo&&a.lote===b.lote&&a.casa===b.casa&&(a.mio||b.mio?a.mio?.id===b.mio?.id:a.v===b.v)&&(a.tipo!=='depto'||mismoDepto(a.D,b.D));
// (el velo —2026-11-27, Miguel: «que a las paredes les aplique un color verde semitransparente, para ver que se está seleccionando»—: la copia
// se dibuja verde y translúcida, un poco hacia la cámara —polygonOffset— para ganarle al original; lo que tapa un árbol la tapa a ella)
const matSilueta=new THREE.MeshBasicMaterial({color:MIRA.verde,transparent:true,opacity:.16,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8});
function soltarSilueta(){if(!siluetaMira)return;const S=siluetaMira;siluetaMira=null;X.scene.remove(S.cont.group);S.cont.dispose?.();if(contornoPass){contornoPass.selectedObjects=[];contornoPass.enabled=false;}}
// (el apartamento —o el cuarto, o la casa por dentro— para el velo y el borde: sus paredes de adentro como planos con sus huecos —puertas,
// ventanas—, en su cara —c más n por lo que sale—, mirando al cuarto; 2026-11-27, Miguel: «lo mismo para el apartamento por dentro»)
function paredesAdentro(D){const g=new THREE.Group(),up=new THREE.Vector3(0,1,0);
 for(const w of X.paredes.filter(deDepto(D))){const ry=Math.atan2(w.n[0],w.n[1]),t=new THREE.Vector3(Math.cos(ry),0,-Math.sin(ry)),n=new THREE.Vector3(w.n[0],0,w.n[1]),A=w.ancho/2;
  const sh=new THREE.Shape();sh.moveTo(-A,0);sh.lineTo(A,0);sh.lineTo(A,w.alto);sh.lineTo(-A,w.alto);sh.closePath();
  for(const h of w.huecos||[]){const p=new THREE.Path();p.moveTo(h.u0-A,h.y0);p.lineTo(h.u0-A,h.y1);p.lineTo(h.u1-A,h.y1);p.lineTo(h.u1-A,h.y0);p.closePath();sh.holes.push(p);}
  const o=new THREE.Mesh(new THREE.ShapeGeometry(sh),matSilueta);o.matrixAutoUpdate=false;o.matrix.makeBasis(t,up,n).setPosition(w.c.x+n.x*((w.sale||0)+.015),w.y0,w.c.z+n.z*((w.sale||0)+.015));g.add(o);}
 return {group:g,dispose:()=>g.traverse(o=>o.geometry?.dispose())};}
function ponerSilueta(m){soltarSilueta();let cont=null;try{if(m.tipo==='depto')cont=paredesAdentro(m.D);else if(m.tipo==='vehiculo')cont=X.autoAislado(m,{grilla:false});else if(m.tipo==='edificio')cont=X.mundoDeLote(m.lote);else if(m.tipo==='casa')cont=createHouses([X.itemDeCasa(X.plan.isla.casas[m.casa])],{kit:X.kitCasas()});}catch(e){console.warn('la silueta',e);}
 if(!cont||!contornoPass)return false;const mats=new Map();cont.group.traverse(o=>{if(o.isMesh||o.isInstancedMesh||o.isBatchedMesh){mats.set(o,o.material);o.material=matSilueta;o.castShadow=o.receiveShadow=false;}else if(o.isLine||o.isPoints||o.isSprite)o.visible=false;});
 const d0=cont.dispose;cont.dispose=()=>{for(const [o,mt] of mats)o.material=mt;d0?.();};/* (cada uno suelta lo suyo con sus materiales de vuelta) */
 X.scene.add(cont.group);siluetaMira={cont,m};contornoPass.visibleEdgeColor.set(m.puede?MIRA.verde:MIRA.gris);matSilueta.color.set(m.puede?MIRA.verde:MIRA.gris);contornoPass.selectedObjects=[cont.group];contornoPass.enabled=true;return true;}
function moverSilueta(){const S=siluetaMira;if(!S||S.m.tipo!=='vehiculo'||S.m.mio)return;const v=S.m.v,c=S.cont.group.children[0];if(c){c.position.set(v.x,v.y||0,v.z);c.rotation.set(v.pitch||0,v.yaw,0,'YXZ');}}
function ponerContorno(m){if(contornoMira){X.scene.remove(contornoMira);contornoMira.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});contornoMira=null;}if(siluetaMira&&!mismaMira(siluetaMira.m,m))soltarSilueta();if(!m)return;
 if(siluetaMira||ponerSilueta(m)){contornoMira=new THREE.Group();contornoMira.userData.m=m;return;}/* (con silueta, sin cajas) */
 const g=new THREE.Group(),col=m.puede?MIRA.verde:MIRA.gris;for(const b of cajasDe(m)){const box=new THREE.BoxGeometry(b.w+.06,b.h+.06,b.d+.06);
  const l=new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:col,depthTest:false,transparent:true,opacity:.95}));const f=new THREE.Mesh(box,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.06,depthWrite:false}));
  for(const o of [l,f]){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;o.renderOrder=20;g.add(o);}}g.userData.m=m;X.scene.add(g);contornoMira=g;}
// (cada cuadro: con Mayús quieto, busca lo mirado; el contorno de un vehículo lo sigue)
function pasoMira(pide){const quiere=(X.keys.has('ShiftLeft')||X.keys.has('ShiftRight'))&&!pide&&!X.drone.value&&!X.edificio.value&&!X.pintando.value&&!X.BUS_.aBordo&&!pregunta.value&&!X.editor.value&&!X.taller.value;
 if(!quiere){if(mirado){mirado=null;ponerContorno(null);}return;}const m=objetivoMirado();
 const igual=mismaMira(m,mirado);if(!igual){mirado=m;ponerContorno(m);}
 else if(m?.tipo==='vehiculo'&&contornoMira){const b=cajasDe(m)[0];for(const o of contornoMira.children){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;}}}
function abrirPregunta(){if(!mirado)return;const m=mirado;X.controls?.unlock();mirado=null;ponerContorno(m);
 const B=cajasDe(m),xs=B.flatMap(b=>[b.x-b.w/2,b.x+b.w/2]),zs=B.flatMap(b=>[b.z-b.d/2,b.z+b.d/2]),ys=B.flatMap(b=>[b.y-b.h/2,b.y+b.h/2]);
 const c={x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,z:(Math.min(...zs)+Math.max(...zs))/2},r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),Math.max(...ys)-Math.min(...ys));
 vistaAng=Math.atan2(X.camera.position.x-c.x,X.camera.position.z-c.z);pregunta.value={...m,centro:c,radio:r,titulo:m.puede?`¿Quieres pintar ${m.nombre}?`:m.nombre[0].toUpperCase()+m.nombre.slice(1),texto:m.puede?(m.tipo==='depto'?`${m.donde}, piso ${m.D.nivel+1}. Se abren todas sus paredes de adentro para pintar; las ventanas y las puertas quedan como están.`:m.tipo==='vehiculo'?'Lo pintado va sobre la carrocería; las ventanas, las ruedas y las luces quedan como están.':'Se abre entero, desarmado, para pintar todo lo que se puede; las ventanas y las puertas quedan como están.'):m.por};X.armarVista(pregunta.value);marcarDueno();}
// DE QUIÉN ES (2026-11-29, engine/duenos.js: la calle es de todos, lo propio de su dueño): la propiedad de lo elegido sale de sus paredes; con
// dueño ajeno no se pinta —se dice de quién es—; sin dueño, se pinta y, si todavía no tengo la mía y es un departamento, se puede TOMAR gratis.
let preciosDe=null,preciosPlan=null;const precioDe=k=>{const PM=X.plan.entero||X.plan;if(preciosPlan!==PM){preciosPlan=PM;preciosDe=new Map(propiedadesDe(PM).map(p=>[p.id,p.precio]));}return preciosDe.get(k)||0;};
function marcarDueno(){const q=pregunta.value;if(!q||q.tipo==='vehiculo'||q.tipo==='edificio')return;let k=null;try{k=propiedadDePared(paredesDe(q)[0]);}catch{}if(!k)return;
 const D=X.murales?.duenos||{},dueno=D[k]||null,mias=Object.values(D).filter(u=>u===X.yo).length,mia=dueno===X.yo,ajena=!!dueno&&!mia,no=razonParaNoTomar(k,dueno,X.yo,mias);
 // (sin dueño: gratis si es mi primera —un departamento—; si no, se compra con la moneda —engine/moneda.js— al precio del listado)
 const gratis=!dueno&&!no,precio=!dueno&&no?precioDe(k):0,caro=precio?razonParaNoComprar(precio,X.murales?.saldo||0):null,compra=!!precio&&!caro;
 pregunta.value={...q,propiedad:k,dueno,mia,ajena,tomable:gratis||compra,precio:gratis?0:precio,tomarTexto:gratis?'Tomarlo gratis':compra?`Comprar por ${dinero(precio)}`:'',puede:q.puede&&!ajena,...(ajena?{titulo:q.nombre[0].toUpperCase()+q.nombre.slice(1),texto:`Es de ${dueno}: sólo su dueño lo pinta.`}:{}),
  nota:mia?'Es tuyo: sólo tú lo pintas.':ajena?'':gratis?'No tiene dueño. Puedes tomarlo gratis: es tu primera propiedad, y sólo tú podrás pintarlo.':compra?`No tiene dueño. Cuesta ${dinero(precio)} y tienes ${dinero(X.murales?.saldo||0)}: si lo compras, sólo tú podrás pintarlo.`:precio?`No tiene dueño: por ahora lo pinta cualquiera. ${caro} Se gana pintando la calle y con los me gusta.`:'No tiene dueño: por ahora lo pinta cualquiera.'};
 if(ajena&&siluetaMira){contornoPass?.visibleEdgeColor.set(MIRA.gris);matSilueta.color.set(MIRA.gris);}}
async function tomarPropiedad(){const q=pregunta.value;if(!q?.tomable)return {ok:false};const r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'tomar',propiedad:q.propiedad});
 if(!r?.ok){if(pregunta.value)pregunta.value={...pregunta.value,nota:r?.razon||'No se pudo tomar.'};return r;}await X.cargarPintura();if(pregunta.value?.propiedad===q.propiedad)marcarDueno();return r;}
function cerrarPregunta(){pregunta.value=null;ponerContorno(null);X.soltarVista();}
let pintarDesdeMira=false;// (el modo edificio abierto desde la pregunta: al salir, se vuelve a caminar —sin el modo pintar—)
// («Sí, pintar» —2026-11-28, Miguel: «sin necesidad de seleccionar»—: derecho a pintar TODO lo pintable de lo elegido —views/demo/pintar.js
// pintarTodo—: el edificio entero desarmado (sin lo que tapa un vecino; con su penthouse —engine/muros.js PENTHOUSE.pintable—), la casa por fuera, el apartamento o la casa por dentro;
// el vehículo, al taller con todas sus partes)
function paredesDe(q){if(q.tipo==='depto')return X.paredes.filter(deDepto(q.D));if(q.tipo==='casa')return X.paredes.filter(w=>w.casa===q.casa&&w.clase==='exterior');
 const PM=X.plan.entero||X.plan,L=PM.lots[q.lote],no=new Set(paredesTapadas(PM,L).map(w=>w.id));/* (el plano entero: views/demo/pintar.js PM) */return X.paredes.filter(w=>w.clase==='exterior'&&w.lote===q.lote&&w.casa==null&&!no.has(w.id));}
function aceptarPregunta(){const q=pregunta.value;if(!q?.puede)return cerrarPregunta();cerrarPregunta();
 if(q.tipo==='vehiculo')return X.entrarTaller(q);
 const ws=paredesDe(q);return X.pintarTodo(ws).then(r=>{if(r.ok)X.abrirObra(q,ws);/* (derecho al 3D —views/demo/obra.js, 2026-11-28—: lo elegido solo, para pintarlo encima; el plano, a un botón) */if(!r.ok){avisoVehiculo.value=r.razon;setTimeout(()=>{avisoVehiculo.value='';},6000);}else if(r.fuera){avisoVehiculo.value=`${r.fuera} ${r.fuera===1?'pared la tiene':'paredes las tiene'} otro mural: se abrió sin ${r.fuera===1?'ella':'ellas'}.`;setTimeout(()=>{avisoVehiculo.value='';},6000);}return r;});}
const avisoVehiculo=ref('');
 return {tomarPropiedad,cajasDe,pregunta,cajaVista,miraTexto,pasoMira,moverSilueta,abrirPregunta,deDepto,cuartosDe,pisoDepto,nombreDepto,MIRA,objetivoMirado,aceptarPregunta,cerrarPregunta,avisoVehiculo,get camVista(){return camVista;},set camVista(v){camVista=v;},get vistaAng(){return vistaAng;},set vistaAng(v){vistaAng=v;},get mirado(){return mirado;},get contornoMira(){return contornoMira;},get pintarDesdeMira(){return pintarDesdeMira;},set pintarDesdeMira(v){pintarDesdeMira=v;},get contornoPass(){return contornoPass;},set contornoPass(v){contornoPass=v;}};}
