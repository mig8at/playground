// LA CABINA, DIBUJADA (2026-11-26, Miguel: «caja con ventanas… ver desde el asiento, por la ventana»): la geometría de engine/cabina.js
// —sus cajas— en dos mallas por tipo de vehículo, para instanciar (el juego, lib/traffic3d.js, y la mesa del tráfico):
//  · cuerpo: la carrocería, el piso, los asientos y las ruedas en una sola geometría, con el color de cada parte en los vértices; la
//    carrocería va en blanco, así el color de la instancia —el del vehículo, o rojizo al frenar— es el suyo, y lo demás queda oscuro;
//  · vidrio: los paños, translúcidos (se ve de afuera hacia adentro y de adentro hacia afuera).
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {cabinaDe} from '../engine/cabina.js';
const TONO={carroceria:[1,1,1],piso:[.3,.3,.32],asiento:[.34,.36,.44],rueda:[.09,.09,.1]};
const memo=new Map();
export function geometriaCabina(tipo){if(memo.has(tipo))return memo.get(tipo);const C=cabinaDe(tipo);
 const de=(cajas,color)=>mergeGeometries(cajas.map(c=>{const g=new THREE.BoxGeometry(c.w,c.h,c.d);g.translate(c.x,c.y,c.z);if(color){const t=TONO[c.parte]||TONO.carroceria,n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set(t,i*3);g.setAttribute('color',new THREE.BufferAttribute(a,3));}return g;}));
 const r={cuerpo:de(C.cajas.filter(c=>c.parte!=='vidrio'),true),vidrio:de(C.cajas.filter(c=>c.parte==='vidrio'),false),cabina:C};memo.set(tipo,r);return r;}
export const materialCuerpo=()=>new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.55,metalness:.15});
export const materialVidrio=()=>new THREE.MeshStandardMaterial({color:'#bfe3f2',transparent:true,opacity:.24,roughness:.08,metalness:.1,depthWrite:false,side:THREE.DoubleSide});
