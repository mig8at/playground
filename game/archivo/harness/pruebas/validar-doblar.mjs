// CÓMO DOBLAN LOS VEHÍCULOS, MEDIDO (2026-11-26, Miguel: «los carros en los giros no giran bien… afinar eso en la mesa, también validar»):
// engine/trafico.js sobre el plano, sin dibujo, a 30 cuadros/s simulados; de cada vehículo en cada cuadro se mira cómo se mueve su caja:
//  · SALTO DE RUMBO: cuánto gira de un cuadro al siguiente. Un vehículo no gira de golpe: más de GIRO.salto grados en un cuadro es falla.
//  · DE COSTADO: el ángulo entre hacia dónde mira y hacia dónde se mueve su centro (andando a más de 1 m/s). Un carro no se corre de
//    lado: más de GIRO.costado grados es falla.
//  · RADIO: por dónde pasa su centro al doblar (lo que avanza sobre lo que gira). Menos que GIRO.radio[tipo] metros es falla: nadie dobla
//    sobre su eje.
//    (el bus, 3,25: en una esquina a la derecha su carril deja un arco de 4,5 m y el centro de una caja de 8,5 m pasa a 3,3; abrirse antes de
//    doblar, como un bus de verdad, queda para cuando tenga su modelo)
// Uso: node harness/pruebas/validar-doblar.mjs [ciudades=3] [semilla0=1] [vehículos=60] [segundos=240]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {crearTrafico,roadsDe} from '../../src/engine/trafico.js';

export const GIRO={salto:12,costado:14,radio:{car:3.2,taxi:3.2,cop:3.2,bus:3.25}};
const N=+(process.argv[2]||3),S0=+(process.argv[3]||1),NV=+(process.argv[4]||60),SEG=+(process.argv[5]||240),DT=1/30,G=180/Math.PI;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={salto:0,costado:0,radio:{},giros:0,cuadros:0,vel:0};
const dif=(a,b)=>{let d=a-b;d-=Math.round(d/(2*Math.PI))*2*Math.PI;return d;};
for(const parks of [false,true])for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3,parks}),T=crearTrafico(roadsDe(bp),{seed:s,cantidad:NV,plan:bp});
 const antes=new Map(),enFalla=new Set();
 for(let paso=0;paso<SEG/DT;paso++){T.update(DT,{});const t=+(paso*DT).toFixed(1);
  for(const v of T.vehicles){const a=antes.get(v.id);antes.set(v.id,{x:v.x,z:v.z,yaw:v.yaw});if(!a)continue;const dx=v.x-a.x,dz=v.z-a.z,av=Math.hypot(dx,dz);if(av>3)continue;/* (reapareció lejos) */
   med.cuadros++;med.vel+=v.speed;const dy=Math.abs(dif(v.yaw,a.yaw))*G;if(dy>med.salto)med.salto=dy;
   const k=q=>v.id+':'+q,una=(q,ej)=>{if(!enFalla.has(k(q))){enFalla.add(k(q));falla(q,ej);}};
   const donde={semilla:s,parks,t,tipo:v.type,x:+v.x.toFixed(1),z:+v.z.toFixed(1)};
   if(dy>GIRO.salto)una('gira de golpe (grados en un cuadro)',{...donde,grados:+dy.toFixed(1)});else enFalla.delete(k('gira de golpe (grados en un cuadro)'));
   if(av/DT>1){const c=Math.abs(dif(Math.atan2(dx,dz),v.yaw))*G;if(c>med.costado)med.costado=c;if(c>GIRO.costado)una('se mueve de costado (grados)',{...donde,grados:+c.toFixed(1)});else enFalla.delete(k('se mueve de costado (grados)'));}
   if(dy>.5&&av>.02){const R=av/(dy/G);med.giros++;if(!(med.radio[v.type]<=R))med.radio[v.type]=R;if(R<(GIRO.radio[v.type]??3)-.05)una('dobla más cerrado que su radio (m)',{...donde,radio:+R.toFixed(2)});else enFalla.delete(k('dobla más cerrado que su radio (m)'));}}}}
console.log(`doblar · ${N*2} ciudades (${N} semillas, con y sin parques) · ${NV} vehículos · ${SEG} s simulados · el mayor giro en un cuadro ${med.salto.toFixed(1)}° (tope ${GIRO.salto}) · lo más de costado ${med.costado.toFixed(1)}° (tope ${GIRO.costado}) · el radio más chico: ${Object.entries(med.radio).map(([k,r])=>k+' '+r.toFixed(2)+' m (mín '+(GIRO.radio[k]??3)+')').join(', ')} · a ${(med.vel/Math.max(1,med.cuadros)*3.6).toFixed(1)} km/h de media`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
