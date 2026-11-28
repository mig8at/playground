// LOS CONCESIONARIOS: LOS SALONES DE CARROS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearSalones(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {ref} from 'vue';
import {exhibidosDe,saldoDe,carroDe,esMio} from '../../engine/concesionario.js';
import * as THREE from 'three';
import {etiquetar} from '../../lib/capas3d.js';
import {materialVidrio as materialVidrioAuto,geometriaAuto} from '../../lib/autos3d.js';

export function crearSalones(X){
// LOS CONCESIONARIOS (2026-11-26, Miguel: «que alguien pueda comprar un carro»; engine/concesionario.js): los carros de cada salón, en cajas
// de su color —carrocería y cabina—, con una placa verde en el techo si son del jugador; con E cerca de uno, su ficha y «Comprar». La plata
// y lo comprado van en el estado del mundo (E.saldo, E.vehiculos), guardado como las puertas.
let salones=null,exhibidos=[];const carroSel=ref(null),saldo=ref(0);
const plata=n=>'$'+Math.round(n).toLocaleString('es-CO');
// (2026-11-26, «llévalos a la ciudad»: los carros del salón son los de la mesa —lib/autos3d.js, enteros: se ven de cerca, con su interior y sus
// vidrios—, cada uno de su modelo y su color; el tuyo, con la placa verde encima)
let matSalon=null;
function armarSalones(){if(salones){X.world.group.remove(salones);salones.traverse(o=>{if(o.userData.propia)o.geometry?.dispose();});}exhibidos=exhibidosDe(X.plan);saldo.value=saldoDe(X.estado);if(!exhibidos.length)return;
 salones=new THREE.Group();salones.name='concesionarios';etiquetar(salones,'edificios:interiores');const o=new THREE.Object3D(),c=new THREE.Color();
 matSalon=matSalon||{pin:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.3}),fij:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),vid:materialVidrioAuto(),placa:new THREE.MeshStandardMaterial({color:'#2ecc71',emissive:'#1e8449',emissiveIntensity:.6})};
 const porModelo=new Map();exhibidos.forEach((x,i)=>(porModelo.get(x.modelo)||porModelo.set(x.modelo,[]).get(x.modelo)).push(x));
 for(const [id,L] of porModelo){const g=geometriaAuto(id,0),pin=new THREE.InstancedMesh(g.pintura,matSalon.pin,L.length),fij=new THREE.InstancedMesh(g.fijo,matSalon.fij,L.length),vid=new THREE.InstancedMesh(g.vidrio,matSalon.vid,L.length);vid.renderOrder=2;
  L.forEach((x,i)=>{const y=(X.world.lots.get(x.lote)?.raise||0)+.02;o.position.set(x.x,y,x.z);o.rotation.set(0,x.ry||0,0);o.scale.set(1,1,1);o.updateMatrix();for(const m of [pin,fij,vid])m.setMatrixAt(i,o.matrix);pin.setColorAt(i,c.set(carroDe(x.modelo).color));});
  for(const m of [pin,fij,vid]){m.castShadow=m!==vid;m.receiveShadow=true;m.frustumCulled=false;salones.add(m);}}
 const mios=exhibidos.filter(x=>esMio(X.estado,x.id));if(mios.length){const pg=new THREE.BoxGeometry(.5,.06,.9),placa=new THREE.InstancedMesh(pg,matSalon.placa,mios.length);placa.userData.propia=true;
  mios.forEach((x,i)=>{const M=carroDe(x.modelo),y=(X.world.lots.get(x.lote)?.raise||0)+M.alto+.12;o.position.set(x.x,y,x.z);o.rotation.set(0,x.ry||0,0);o.updateMatrix();placa.setMatrixAt(i,o.matrix);});salones.add(placa);}
 X.world.group.add(salones);}
 return {armarSalones,plata,carroSel,saldo,get exhibidos(){return exhibidos;}};}
