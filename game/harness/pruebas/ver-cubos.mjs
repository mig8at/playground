// CÓMO SE VEN LOS JUGADORES PERSONALIZADOS (2026-12-05, Miguel: «muéstrame imágenes de cómo serían los personajes»): con la ciudad abierta
// en el navegador (el servidor del juego en :5181), frena la red de la presencia, pone siete jugadores de ejemplo en fila delante de la
// cámara y le pinta a cada uno un diseño hecho con lo mismo que el editor —engine/cubo-diseno.js: patrones, estampas, pintar— en su lugar
// del atlas (views/demo/presencia.js pintar): el de fábrica, camiseta con número, mitad y mitad con gafas, rayas con gorra, bandera con
// sonrisa, carita con mejillas y corazón en la espalda. Saca tres capturas: de frente, de espaldas y desde arriba. No toca el juego.
// Uso: node harness/pruebas/ver-cubos.mjs <carpeta de salida>
import {abrirNavegador} from './navegador.mjs';
import fs from 'node:fs';
const OUT=process.argv[2]||'.';fs.mkdirSync(OUT,{recursive:true});
const nav=await abrirNavegador({ancho:1280,alto:720});
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-cubos');
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.recuadro&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));const s=document.createElement('style');s.textContent='.start,.card,.ver-piso,.mini,.hud,.rinde,.btn-cubo{display:none!important}';document.head.appendChild(s);await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:300000});
 const pon=(vista)=>p.evaluar(`(async()=>{const vista=${JSON.stringify(vista)},d=window.__demo,V=d.vecinos,M=await import('/src/engine/cubo-diseno.js'),C=await import('/src/lib/cubo3d.js'),W=ms=>new Promise(r=>setTimeout(r,ms));
  const A={x:147.5,z:90,yaw:2.2},fx=-Math.sin(A.yaw),fz=-Math.cos(A.yaw),rx=Math.cos(A.yaw),rz=-Math.sin(A.yaw),K=M.CARA;
  // (los índices de la paleta de los grafitis: 1 negro, 2 blanco, 3 rojo, 5 amarillo, 6 verde, 8 azul, 9 morado, 10 rosado, 15 rosa claro)
  const D=[
   ['fábrica',null],
   ['equipo',()=>{const D=M.nuevoDiseno();D.base=8;for(const c of [K.derecha,K.izquierda,K.frente])M.rect(D,c,0,26,32,3,2);M.estampar(D,'ojos',1);M.estampar(D,'numero',2,10);M.llena(D,K.tapa,5);return D;}],
   ['gafas',()=>{const D=M.nuevoDiseno();D.base=2;M.patron(D,'mitad',3);M.estampar(D,'gafas',1);M.estampar(D,'bigote',1);return D;}],
   ['gorra',()=>{const D=M.nuevoDiseno();D.base=2;M.patron(D,'rayas',6);M.estampar(D,'ojos',1);M.estampar(D,'gorra',3);return D;}],
   ['bandera',()=>{const D=M.nuevoDiseno();D.base=5;for(const c of [K.derecha,K.izquierda,K.frente,K.espalda]){M.rect(D,c,0,16,32,8,8);M.rect(D,c,0,24,32,8,3);}M.llena(D,K.tapa,5);M.estampar(D,'sonrisa',1);return D;}],
   ['carita',()=>{const D=M.nuevoDiseno();D.base=15;M.estampar(D,'sonrisa',1);M.estampar(D,'mejillas',10);M.estampar(D,'bufanda',3);return D;}],
   ['corazón',()=>{const D=M.nuevoDiseno();D.base=9;M.patron(D,'damero',10);M.estampar(D,'ojos',2);M.estampar(D,'corazon',3);return D;}]];
  V.pausa=true;const n=D.length,cam={x:A.x,z:A.z},g=D.map(([nombre],i)=>{const lat=(i-(n-1)/2)*1.45,dist=vista==='arriba'?3.2:4.2,x=A.x+fx*dist+rx*lat,z=A.z+fz*dist+rz*lat,mira=Math.atan2(cam.x-x,cam.z-z);
   return {u:nombre,x,y:0,z,yaw:vista==='espalda'?mira+Math.PI:mira+(vista==='arriba'?.35:0),anda:0};});
  V.recibir(g);for(const q of V.people){q.x=q.tx;q.z=q.tz;q.yaw=q.tyaw;}
  D.forEach(([,f],i)=>{if(!f)return;const dis=f();V.pintar(g[i].u,C.pixelesDeDiseno(dis,g[i].u));const q=V.people.find(q=>q.u===g[i].u);if(q)q.base=C.colorBaseCubo(dis,g[i].u);});
  d.player.x=A.x;d.player.z=A.z;d.player.feet=0;d.player.vy=0;const alto=vista==='arriba';
  for(let k=0;k<8;k++){d.euler.set(alto?-.5:-.18,A.yaw,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await W(200);}
  return V.mesh.count;})()`,{tiempo:60000});
 for(const v of ['frente','espalda','arriba']){console.log(v,'cubos dibujados:',await pon(v));fs.writeFileSync(`${OUT}/cubos-${v}.png`,Buffer.from(await p.captura(),'base64'));}
}finally{await nav.cerrar();}
