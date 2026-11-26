// EL PIXEL ART SOBRE LOS AUTOS, MEDIDO (2026-11-26, Miguel: «que se pueda aplicar pixel art sobre el bus o sobre el carro, quitando las
// ventanas, como se hace con los edificios»): los lienzos de lib/autos3d.js contra la geometría del nivel 0, sin dibujo:
//  · cada diseño tiene lienzos, todos con píxeles pintables, y su marco es derecho (u y v de largo 1 y perpendiculares, n = u × v);
//  · SOBRE LA CARROCERÍA: de cada píxel pintable —todos, o MUESTRA al azar en los grandes— un rayo que entra derecho desde PIXEL.afuera m
//    afuera topa primero con la pintura del auto, a ras del lienzo (a PIXEL.holgura m o menos), y no con un vidrio, una rueda, un faro…
//    (eso es «quitando las ventanas»: ningún píxel cae sobre un vidrio); lo que va pegado a la carrocería —a PIXEL.ras m: las juntas de las
//    puertas, la franja del taxi— se pinta encima;
//  · lo pintado se guarda y vuelve igual (aTexto / deTexto de engine/grafiti.js) y no se puede pintar fuera de la máscara.
// Uso: node harness/pruebas/validar-pintura-autos.mjs
import * as THREE from 'three';
import {DISENOS,geometriaAuto,lienzosAuto} from '../../src/lib/autos3d.js';
import {lienzoDe,mascaraDe,vacio,pintar,aTexto,deTexto,GRAFITI} from '../../src/engine/grafiti.js';
export const PIXEL={afuera:.06,holgura:.012,ras:.006},MUESTRA=400;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
let rnd=7;const azar=()=>(rnd=(rnd*16807)%2147483647)/2147483647;
const med={lienzos:0,pixeles:0,probados:0},filas=[];const V=a=>new THREE.Vector3(...a);
for(const d of DISENOS){const g=geometriaAuto(d.id,0),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mallas=[['pintura',g.pintura],['fijo',g.fijo],['vidrio',g.vidrio]].map(([k,G])=>{const m=new THREE.Mesh(G,mat);m.userData.k=k;m.updateMatrixWorld();return m;});
 const Ls=lienzosAuto(d.id);if(!Ls.length)falla('un diseño sin lienzos',{diseno:d.id});let tot=0;
 for(const p of Ls){med.lienzos++;const u=V(p.u),v=V(p.v),n=V(p.n);if(Math.abs(u.length()-1)>1e-6||Math.abs(v.length()-1)>1e-6||Math.abs(u.dot(v))>1e-6||u.clone().cross(v).distanceTo(n)>1e-6)falla('un lienzo con el marco torcido',{diseno:d.id,lienzo:p.id});
  const m={ancho:p.ancho,alto:p.alto,huecos:p.huecos},L=lienzoDe(m),M=mascaraDe(m),ids=[];for(let i=0;i<M.length;i++)if(M[i])ids.push(i);tot+=ids.length;med.pixeles+=ids.length;
  if(!ids.length){falla('un lienzo sin píxeles pintables',{diseno:d.id,lienzo:p.id});continue;}
  const prueba=ids.length<=MUESTRA?ids:Array.from({length:MUESTRA},()=>ids[Math.floor(azar()*ids.length)]),ray=new THREE.Raycaster();
  for(const i of prueba){med.probados++;const c=i%L.cols,fr=Math.floor(i/L.cols),q=V(p.o).addScaledVector(u,L.du+(c+.5)*L.px).addScaledVector(v,L.dy+(L.rows-1-fr+.5)*L.px);
   ray.set(q.clone().addScaledVector(n,PIXEL.afuera),n.clone().negate());ray.far=PIXEL.afuera+.3;const h=ray.intersectObjects(mallas,false)[0];
   if(!h){falla('un píxel que no cae sobre el auto',{diseno:d.id,lienzo:p.id,c,f:fr});continue;}
   /* (lo que va a ras de la carrocería —las juntas de las puertas, la franja del taxi, las puertas blancas de la patrulla— se pinta encima) */if(h.object.userData.k==='fijo'&&Math.abs(h.distance-PIXEL.afuera)<=PIXEL.ras)continue;
   if(h.object.userData.k!=='pintura'){falla('un píxel que cae sobre otra cosa ('+h.object.userData.k+')',{diseno:d.id,lienzo:p.id,c,f:fr,a:+(h.distance-PIXEL.afuera).toFixed(3)});continue;}
   if(Math.abs(h.distance-PIXEL.afuera)>PIXEL.holgura)falla('un píxel lejos de la carrocería',{diseno:d.id,lienzo:p.id,c,f:fr,m:+(h.distance-PIXEL.afuera).toFixed(3)});}
  // (guardar y volver; fuera de la máscara no se pinta)
  const G=vacio(L.cols,L.rows);for(let k=0;k<30;k++){const i=ids[Math.floor(azar()*ids.length)];pintar(G,i%L.cols,Math.floor(i/L.cols),1+Math.floor(azar()*(GRAFITI.paleta.length-1)),M);}
  const fuera=M.findIndex(x=>!x);if(fuera>=0&&pintar(G,fuera%L.cols,Math.floor(fuera/L.cols),3,M))falla('se puede pintar fuera de la máscara',{diseno:d.id,lienzo:p.id});
  const B=deTexto(aTexto(G),L.cols,L.rows);if(B.d.some((x,k)=>x!==G.d[k]))falla('lo pintado no vuelve igual',{diseno:d.id,lienzo:p.id});}
 filas.push(`${d.nombre} ${Ls.length} lienzos, ${tot} píxeles`);}
console.log(`pintura de autos · ${med.lienzos} lienzos · ${med.pixeles} píxeles pintables (${med.probados} probados con su rayo) · ${filas.join(' · ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
