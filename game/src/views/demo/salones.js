// LOS CONCESIONARIOS: LOS SALONES DE CARROS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearSalones(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {ref} from 'vue';
import {exhibidosDe,saldoDe,carroDe,misCarros as misCarrosDe,turnoDe} from '../../engine/concesionario.js';
import * as THREE from 'three';
import {etiquetar} from '../../lib/capas3d.js';
import {materialVidrio as materialVidrioAuto,geometriaAuto} from '../../lib/autos3d.js';

export function crearSalones(X){
// LOS CONCESIONARIOS (2026-11-26, Miguel: «que alguien pueda comprar un carro»; engine/concesionario.js): los carros de cada salón; con E cerca de
// uno, el configurador (components/PanelCarro.vue: el color y, con las flechas, el resto del catálogo) y «Comprar».
// (2026-12-06, Miguel: «varios carros en exhibición… que roten de vez en cuando»): lo del salón cambia cada hora —cada(): si cambió el turno, se
// arma de nuevo— y nunca es del jugador; lo comprado (E.carros) se dibuja aparte, parqueado en la calle frente al concesionario, con la placa
// verde encima. La plata y lo comprado van en el estado del mundo, guardado como las puertas.
let salones=null,exhibidos=[],mios=[],turno=null,reloj=0;const carroSel=ref(null),saldo=ref(0);
const plata=n=>'$'+Math.round(n).toLocaleString('es-CO');
// (2026-11-26, «llévalos a la ciudad»: los carros del salón son los de la mesa —lib/autos3d.js, enteros: se ven de cerca, con su interior y sus
// vidrios—, cada uno de su modelo y su color)
let matSalon=null;
function armarSalones(){if(salones){X.world.group.remove(salones);salones.traverse(o=>{if(o.userData.propia)o.geometry?.dispose();});salones=null;}
 turno=turnoDe();exhibidos=exhibidosDe(X.plan);saldo.value=saldoDe(X.estado);
 mios=misCarrosDe(X.estado,X.plan).map(c=>({...c,y:X.suelo?.(c.x,c.z)??0}));
 if(!exhibidos.length&&!mios.length)return;
 salones=new THREE.Group();salones.name='concesionarios';etiquetar(salones,'edificios:interiores');const o=new THREE.Object3D(),c=new THREE.Color();
 matSalon=matSalon||{pin:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.3}),fij:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),vid:materialVidrioAuto(),placa:new THREE.MeshStandardMaterial({color:'#2ecc71',emissive:'#1e8449',emissiveIntensity:.6})};
 const todos=[...exhibidos.map(x=>({...x,y:(X.world.lots.get(x.lote)?.raise||0)})),...mios],porModelo=new Map();for(const x of todos)(porModelo.get(x.modelo)||porModelo.set(x.modelo,[]).get(x.modelo)).push(x);
 for(const [id,L] of porModelo){const g=geometriaAuto(id,0),pin=new THREE.InstancedMesh(g.pintura,matSalon.pin,L.length),fij=new THREE.InstancedMesh(g.fijo,matSalon.fij,L.length),vid=new THREE.InstancedMesh(g.vidrio,matSalon.vid,L.length);vid.renderOrder=2;
  L.forEach((x,i)=>{o.position.set(x.x,x.y+.02,x.z);o.rotation.set(0,x.ry||0,0);o.scale.set(1,1,1);o.updateMatrix();for(const m of [pin,fij,vid])m.setMatrixAt(i,o.matrix);pin.setColorAt(i,c.set(x.color||carroDe(x.modelo).color));});
  for(const m of [pin,fij,vid]){m.castShadow=m!==vid;m.receiveShadow=true;m.frustumCulled=false;salones.add(m);}}
 if(mios.length){const pg=new THREE.BoxGeometry(.5,.06,.9),placa=new THREE.InstancedMesh(pg,matSalon.placa,mios.length);placa.userData.propia=true;
  mios.forEach((x,i)=>{const M=carroDe(x.modelo);o.position.set(x.x,x.y+M.alto+.12,x.z);o.rotation.set(0,x.ry||0,0);o.updateMatrix();placa.setMatrixAt(i,o.matrix);});salones.add(placa);}
 X.world.group.add(salones);}
// (cada cuadro: cada 5 s mira si cambió el turno de la rotación; si cambió y no hay una ficha abierta, arma el salón de nuevo)
function cada(dt){if(!X.world||(reloj-=dt)>0)return;reloj=5;if(turno!=null&&turnoDe()!==turno&&!carroSel.value)armarSalones();}
 return {armarSalones,cada,plata,carroSel,saldo,get exhibidos(){return exhibidos;},get misCarros(){return mios;}};}
