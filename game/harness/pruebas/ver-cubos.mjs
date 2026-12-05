// CÓMO SE VERÍAN LOS JUGADORES PERSONALIZADOS (2026-12-05, Miguel: «muéstrame imágenes de cómo serían los personajes»): con la ciudad abierta
// en el navegador (el servidor del juego en :5181), frena la red de la presencia, pone siete jugadores de ejemplo en fila delante de la
// cámara y le pinta a cada uno un diseño en su lugar del atlas (views/demo/presencia.js pintar; lib/cubo3d.js pixelesCubo): el de fábrica,
// camiseta con número, mitad y mitad con gafas, rayas con gorra, bandera, carita con mejillas y degradado con corazón. Saca tres capturas:
// de frente, de espaldas y desde arriba. No toca el juego: los diseños son de muestra (todavía no hay editor).
// Uso: node harness/pruebas/ver-cubos.mjs <carpeta de salida>
import {abrirNavegador} from './navegador.mjs';
import fs from 'node:fs';
const OUT=process.argv[2]||'.';fs.mkdirSync(OUT,{recursive:true});
const nav=await abrirNavegador({ancho:1280,alto:720});
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-cubos');
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.recuadro&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));const s=document.createElement('style');s.textContent='.start,.card,.ver-piso,.mini,.hud,.rinde{display:none!important}';document.head.appendChild(s);await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:300000});
 const pon=(vista)=>p.evaluar(`(async()=>{const vista=${JSON.stringify(vista)},d=window.__demo,V=d.vecinos,C=await import('/src/lib/cubo3d.js'),W=ms=>new Promise(r=>setTimeout(r,ms));
  const A={x:147.5,z:90,yaw:2.2},fx=-Math.sin(A.yaw),fz=-Math.cos(A.yaw),rx=Math.cos(A.yaw),rz=-Math.sin(A.yaw);
  const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16),255];
  // (los diseños: cada uno una función que pinta sobre P —pinta(cara, x, y, color), llena(cara, color)—; caras: 0 der, 1 izq, 2 tapa, 3 base, 4 frente, 5 espalda)
  const ojos=(P,c)=>{for(const [x0,y0,w,h] of [[4,5,2,3],[10,5,2,3],[5,11,6,1]])for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)P.pinta(4,x,y,c);};
  const rect=(P,cara,x0,y0,w,h,c)=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)P.pinta(cara,x,y,c);};
  const DIG={1:['010','110','010','010','111'],0:['111','101','101','101','111'],7:['111','001','010','010','010']};
  const digito=(P,cara,n,x0,y0,c,k=2)=>DIG[n].forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='1')rect(P,cara,x0+x*k,y0+y*k,k,k,c);}));
  const todas=(P,c)=>{for(let k=0;k<6;k++)P.llena(k,c);};
  const D=[
   ['fábrica',null],
   ['equipo',P=>{const az=hex('#1d4fa8'),bl=hex('#f4f1e8'),am=hex('#f2c230');todas(P,az);for(const k of [0,1,4])rect(P,k,0,7,16,2,bl);digito(P,5,1,3,3,bl);digito(P,5,0,9,2,bl);rect(P,2,0,0,16,16,am);ojos(P,hex('#0d1c3d'));}],
   ['gafas',P=>{const a=hex('#e8574a'),b=hex('#f6efe0'),ng=hex('#1b1b1f');for(let k=0;k<6;k++)for(let y=0;y<16;y++)for(let x=0;x<16;x++)P.pinta(k,x,y,x<8?a:b);rect(P,4,2,5,5,4,ng);rect(P,4,9,5,5,4,ng);rect(P,4,7,6,2,1,ng);rect(P,4,3,6,3,2,hex('#7fd0ff'));rect(P,4,10,6,3,2,hex('#7fd0ff'));rect(P,4,5,12,6,1,ng);}],
   ['gorra',P=>{const v=hex('#2f9e6a'),bl=hex('#eef6ef'),rj=hex('#d83b3b');for(let k=0;k<6;k++)for(let y=0;y<16;y++)for(let x=0;x<16;x++)P.pinta(k,x,y,(x>>1)%2?v:bl);rect(P,2,0,0,16,16,rj);for(const k of [0,1,4,5])rect(P,k,0,0,16,3,rj);rect(P,4,0,3,16,1,hex('#8a1f1f'));ojos(P,hex('#173d29'));}],
   ['bandera',P=>{const am=hex('#f5c518'),az=hex('#1f4fb3'),rj=hex('#d3262c');for(let k=0;k<6;k++)for(let y=0;y<16;y++)for(let x=0;x<16;x++)P.pinta(k,x,y,y<8?am:y<12?az:rj);rect(P,2,0,0,16,16,am);ojos(P,hex('#3b2a05'));}],
   ['carita',P=>{const r=hex('#ffb3c7'),os=hex('#5b2340'),mj=hex('#ff6f91');todas(P,r);rect(P,4,4,5,2,3,os);rect(P,4,10,6,2,1,os);rect(P,4,10,5,1,1,os);rect(P,4,11,5,1,1,os);rect(P,4,2,9,3,2,mj);rect(P,4,11,9,3,2,mj);rect(P,4,5,12,6,1,os);rect(P,4,4,11,1,1,os);rect(P,4,11,11,1,1,os);for(let k=0;k<4;k++)rect(P,2,k*4+1,k*3+2,2,2,hex('#ffffff'));}],
   ['corazón',P=>{for(let k=0;k<6;k++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){const t=y/15;P.pinta(k,x,y,[Math.round(120+100*t),Math.round(70+40*t),Math.round(220-120*t),255]);}
    const cz=['0110110','1111111','1111111','0111110','0011100','0001000'],rj=hex('#ff3d6e');cz.forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='1')rect(P,5,1+x*2,3+y*2,2,2,rj);}));ojos(P,hex('#2a1450'));}]];
  V.pausa=true;const n=D.length,cam={x:A.x,z:A.z},g=D.map(([nombre],i)=>{const lat=(i-(n-1)/2)*1.45,dist=vista==='arriba'?3.2:4.2,x=A.x+fx*dist+rx*lat,z=A.z+fz*dist+rz*lat,mira=Math.atan2(cam.x-x,cam.z-z);
   return {u:nombre,x,y:0,z,yaw:vista==='espalda'?mira+Math.PI:mira+(vista==='arriba'?.35:0),anda:0};});
  V.recibir(g);for(const q of V.people){q.x=q.tx;q.z=q.tz;q.yaw=q.tyaw;}
  D.forEach(([,f],i)=>{if(!f)return;const P=C.pixelesCubo();f(P);V.pintar(g[i].u,P.d);});
  d.player.x=A.x;d.player.z=A.z;d.player.feet=0;d.player.vy=0;
  const alto=vista==='arriba';
  for(let k=0;k<8;k++){d.euler.set(alto?-.5:-.18,A.yaw,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await W(200);}
  return V.mesh.count;})()`,{tiempo:60000});
 for(const v of ['frente','espalda','arriba']){console.log(v,'cubos dibujados:',await pon(v));fs.writeFileSync(`${OUT}/cubos-${v}.png`,Buffer.from(await p.captura(),'base64'));}
}finally{await nav.cerrar();}
