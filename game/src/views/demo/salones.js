// LOS CONCESIONARIOS: LOS SALONES DE CARROS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearSalones(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {ref} from 'vue';
import {exhibidosDe,carroDe,misCarros as misCarrosDe,turnoDe,totalPlacas} from '../../engine/concesionario.js';
import {propiedadesDe} from '../../engine/propiedades.js';
import * as THREE from 'three';
import {etiquetar} from '../../lib/capas3d.js';
import {materialVidrio as materialVidrioAuto,geometriaAuto} from '../../lib/autos3d.js';

export function crearSalones(X){
// LOS CONCESIONARIOS (2026-11-26, Miguel: «que alguien pueda comprar un carro»; engine/concesionario.js): los carros de cada salón; con E cerca de
// uno, el configurador (components/PanelCarro.vue: el color y, con las flechas, el resto del catálogo) y «Comprar».
// (2026-12-06, Miguel: «varios carros en exhibición… que roten de vez en cuando»): lo del salón cambia cada hora —cada(): si cambió el turno, se
// arma de nuevo— y nunca es del jugador; lo comprado se dibuja aparte, parqueado en la calle frente al concesionario, con la marca verde encima
// y su placa adelante y atrás. Lo comprado y la plata vienen del servidor (X.murales: carros, placas y saldo —servidor/pintura.mjs—).
let salones=null,placasGrupo=null,exhibidos=[],mios=[],turno=null,reloj=0,firmaMios='',vivPlan=null,viviendas=0;const carroSel=ref(null),saldo=ref(0);
const plata=n=>'$'+Math.round(n).toLocaleString('es-CO');
// (2026-11-26, «llévalos a la ciudad»: los carros del salón son los de la mesa —lib/autos3d.js, enteros: se ven de cerca, con su interior y sus
// vidrios—, cada uno de su modelo y su color)
let matSalon=null;
function armarSalones(){if(placasGrupo){placasGrupo.parent?.remove(placasGrupo);placasGrupo.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});placasGrupo=null;}if(salones){X.world.group.remove(salones);salones.traverse(o=>{if(o.userData.propia){o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();}});salones=null;}
 turno=turnoDe();exhibidos=exhibidosDe(X.plan);saldo.value=X.murales?.saldo||0;const lista=X.murales?.carros||[];firmaMios=JSON.stringify(lista);
 mios=misCarrosDe(lista,X.plan).map(c=>({...c,y:X.suelo?.(c.x,c.z)??0}));
 if(!exhibidos.length&&!mios.length)return;
 salones=new THREE.Group();salones.name='concesionarios';etiquetar(salones,'edificios:interiores');const o=new THREE.Object3D(),c=new THREE.Color();
 matSalon=matSalon||{pin:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.3}),fij:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),vid:materialVidrioAuto(),placa:new THREE.MeshStandardMaterial({color:'#2ecc71',emissive:'#1e8449',emissiveIntensity:.6})};
 const todos=[...exhibidos.map(x=>({...x,y:(X.world.lots.get(x.lote)?.raise||0)})),...mios],porModelo=new Map();for(const x of todos)(porModelo.get(x.modelo)||porModelo.set(x.modelo,[]).get(x.modelo)).push(x);
 for(const [id,L] of porModelo){const g=geometriaAuto(id,0),pin=new THREE.InstancedMesh(g.pintura,matSalon.pin,L.length),fij=new THREE.InstancedMesh(g.fijo,matSalon.fij,L.length),vid=new THREE.InstancedMesh(g.vidrio,matSalon.vid,L.length);vid.renderOrder=2;
  L.forEach((x,i)=>{o.position.set(x.x,x.y+.02,x.z);o.rotation.set(0,x.ry||0,0);o.scale.set(1,1,1);o.updateMatrix();for(const m of [pin,fij,vid])m.setMatrixAt(i,o.matrix);pin.setColorAt(i,c.set(x.color||carroDe(x.modelo).color));});
  for(const m of [pin,fij,vid]){m.castShadow=m!==vid;m.receiveShadow=true;m.frustumCulled=false;salones.add(m);}}
 if(mios.length){const pg=new THREE.BoxGeometry(.5,.06,.9),placa=new THREE.InstancedMesh(pg,matSalon.placa,mios.length);placa.userData.propia=true;
  mios.forEach((x,i)=>{const M=carroDe(x.modelo);o.position.set(x.x,x.y+M.alto+.12,x.z);o.rotation.set(0,x.ry||0,0);o.updateMatrix();placa.setMatrixAt(i,o.matrix);});salones.add(placa);}
  // (las placas, en un grupo propio de la escena —no del mundo: lo que cuelga del grupo del mundo cambia de material y perdía la textura—; se
  // saca de la escena cuando el mundo sale —el estudio, el taller—: cada())
  if(mios.length&&X.scene){placasGrupo=new THREE.Group();placasGrupo.name='placas-carros';for(const x of mios){const M=carroDe(x.modelo),tex=texturaPlaca(x.placa),mat=new THREE.MeshBasicMaterial({map:tex});
   for(const lado of [1,-1]){const m=new THREE.Mesh(new THREE.PlaneGeometry(.52,.13),mat);const fx=Math.sin(x.ry||0),fz=Math.cos(x.ry||0),d=M.largo/2+.04;m.position.set(x.x+fx*d*lado,x.y+.5,x.z+fz*d*lado);m.rotation.y=(x.ry||0)+(lado<0?Math.PI:0);placasGrupo.add(m);}}X.scene.add(placasGrupo);}
 X.world.group.add(salones);}
// (la placa: amarilla con letras negras, como un rótulo, a 256 × 64 px)
function texturaPlaca(t){const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');g.fillStyle='#f4c430';g.fillRect(0,0,256,64);g.strokeStyle='#1a1a1a';g.lineWidth=5;g.strokeRect(3,3,250,58);
 g.fillStyle='#1a1a1a';g.font='800 44px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(t.slice(0,3)+' '+t.slice(3),128,35);const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=4;return tx;}
// (las placas de esta ciudad: el total —de las viviendas del plano, como el servidor— y cuántas se usaron)
function placas(){const P=X.plan?.entero||X.plan;if(P&&vivPlan!==P){vivPlan=P;viviendas=propiedadesDe(P).filter(p=>p.clase==='departamento'||p.clase==='casa'||p.clase==='casa_monte').length;}
 const total=X.murales?.placas?.total??totalPlacas(viviendas),usadas=X.murales?.placas?.usadas||0;return {total,usadas,quedan:Math.max(0,total-usadas)};}
// (cada cuadro: cada 5 s mira si cambió el turno de la rotación; si cambió y no hay una ficha abierta, arma el salón de nuevo)
// (y si cambió lo comprado —llegó del servidor—, también)
// (las placas salen de la escena mientras el mundo no está —en el taller el rayo del pincel chocaba con ellas: están en las puntas del carro—)
function cada(dt){if(placasGrupo&&X.scene){const en=!!X.world?.group?.parent;if(en&&!placasGrupo.parent)X.scene.add(placasGrupo);else if(!en&&placasGrupo.parent)X.scene.remove(placasGrupo);}if(!X.world||(reloj-=dt)>0)return;reloj=5;saldo.value=X.murales?.saldo||0;if(carroSel.value)return;if((turno!=null&&turnoDe()!==turno)||JSON.stringify(X.murales?.carros||[])!==firmaMios)armarSalones();}
 return {armarSalones,cada,placas,plata,carroSel,saldo,get exhibidos(){return exhibidos;},get misCarros(){return mios;}};}
