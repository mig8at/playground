// CUÁNTO RINDE VER MUCHA GENTE (2026-12-08, Miguel: «valida en local cómo rinde ver tantos jugadores al tiempo en el mapa, cómo van los fps»).
// El juego de verdad en un navegador con la tarjeta de video (harness/pruebas/navegador.mjs), contra el servidor del juego en :5181, y
// jugadores simulados POR LA RED —WebSocket de node, como el juego (servidor/presencia-ws.mjs)—: caminan en círculos delante de la cámara, de
// 5 a 45 m. Por escalón (0, 25, 50…) se espera a que el juego los reciba, les ponga nombre y les reparta sus caras en el atlas, y se miden:
//  · los cuadros por segundo y lo que tarda cada cuadro (p50/p95/p99, del requestAnimationFrame) —sin el tope de 60 de la pantalla
//    (--disable-gpu-vsync), para ver cuánto sobra; con --tope, como lo ve alguien con una pantalla de 60 Hz—;
//  · cuánto se lleva la presencia de cada cuadro (views/demo/presencia.js update), las llamadas de dibujo y los triángulos;
//  · cuántos recibe el juego (el servidor manda a lo sumo PRESENCIA.vecinos), cuántos se dibujan y cuántos llevan cartel.
// Al final, --inyectados (500) se le dan al juego de una vez, con la red frenada: lo más que aguanta la malla (PRESENCIA.capacidad), más
// allá de lo que manda el servidor. Los gráficos, los de fábrica (calidad alta, resolución automática: hasta 1,5 veces la pantalla, y baja
// sola si un cuadro pasa de 36 ms): la resolución con la que dibujó sale en cada escalón.
// --cpu=N frena la CPU de la página N veces (DevTools, Emulation.setCPUThrottlingRate): una máquina más lenta en lo que corre en JS —el juego,
// three.js armando cada cuadro—; la tarjeta sigue siendo esta.
// Lo que NO mide: otra máquina (esta tiene la tarjeta que tiene: sale en la cabecera, con lo que la está usando) ni el servidor (eso es
// medir-carga.mjs).
// Uso: node harness/pruebas/medir-multitud.mjs [--jugadores=0,25,50,100,150,300] [--segundos=6] [--inyectados=500] [--ancho=1280] [--alto=800]
//      [--tope] [--cpu=4] [--captura=<archivo.png>] [--json]     (con el servidor del juego en :5181)
import {abrirNavegador} from './navegador.mjs';
import {PRESENCIA} from '../../servidor/pintura.mjs';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';

const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const ESCALONES=op('jugadores','0,25,50,100,150,300').split(',').map(Number),SEG=+op('segundos',6),INY=+op('inyectados',500),ANCHO=+op('ancho',1280),ALTO=+op('alto',800);
const TOPE=A.includes('--tope'),CPU=+op('cpu',1),CAPTURA=op('captura',null),JSONSAL=A.includes('--json'),SERVIDOR='localhost:5181',CIUDAD='1|3';
// (dónde se para el jugador y hacia dónde mira: el mismo lugar que validar-presencia, una calle de la ciudad 1)
const A0={x:147.5,z:90,yaw:2.2},DIR={x:-Math.sin(A0.yaw),z:-Math.cos(A0.yaw)},LAT={x:-DIR.z,z:DIR.x};
const espera=ms=>new Promise(r=>setTimeout(r,ms)),log=(...a)=>{if(!JSONSAL)console.log(...a);};
// (la tarjeta: cuánto la usa ya otra cosa —un juego abierto cambia los números—)
const tarjeta=()=>{try{return execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu,memory.used,memory.total','--format=csv,noheader'],{encoding:'utf8',timeout:3000}).trim();}catch{return null;}};

// ── LOS JUGADORES SIMULADOS: cada uno con su WebSocket; caminan en un círculo de 2 m alrededor de su lugar
const bots=[];
function bot(i){const d=5+40*((i*0.618)%1),l=((i*0.383)%1-.5)*24,cx=A0.x+DIR.x*d+LAT.x*l,cz=A0.z+DIR.z*d+LAT.z*l,B={i,cx,cz,fase:i,s:null,abierto:false};
 const s=new WebSocket(`ws://${SERVIDOR}/api/presencia`);s.binaryType='arraybuffer';B.s=s;s.onopen=()=>{B.abierto=true;s.send(JSON.stringify({ciudad:CIUDAD,usuario:`multitud-${i}`,x:cx,y:0,z:cz,yaw:0,anda:1}));};
 s.onerror=()=>{};s.onmessage=()=>{};return B;}
const paso=setInterval(()=>{for(const B of bots){if(!B.abierto||B.s.readyState!==1)continue;B.fase+=.25*.9;const x=B.cx+Math.cos(B.fase)*2,z=B.cz+Math.sin(B.fase)*2;B.s.send(`[${x.toFixed(2)},0,${z.toFixed(2)},${(-B.fase).toFixed(2)},1]`);}},PRESENCIA.cada*1000);
const ajustar=async n=>{while(bots.length<n)bots.push(bot(bots.length));while(bots.length>n){try{bots.pop().s.close();}catch{}}for(let k=0;k<50&&bots.some(B=>!B.abierto);k++)await espera(100);};

let nav=null;const salida={tarjeta:tarjeta(),tope:TOPE,cpu:CPU,resolucion:`${ANCHO}×${ALTO}`,escalones:[]};
try{
 try{await fetch(`http://${SERVIDOR}/`);}catch{throw Error(`el servidor del juego no contesta en ${SERVIDOR} (npm run dev)`);}
 nav=await abrirNavegador({ancho:ANCHO,alto:ALTO,args:TOPE?[]:['--disable-gpu-vsync','--disable-frame-rate-limit']});
 const p=await nav.abrir(`http://${SERVIDOR}/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=medir-multitud`);
 const t0=Date.now();
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));/* (la ayuda de «clic para pasear» tapa la vista: fuera) */const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);
  const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);
  /* (el medidor: lo que tarda cada cuadro, lo que se lleva la presencia y lo que dibuja —el juego reinicia renderer.info al final de cada cuadro—) */
  const M=window.__mm={dt:[],upd:0,n:0,calls:0,tris:0,k:0,ult:0};const V=d.vecinos,u=V.update;V.update=dt=>{const t=performance.now();u(dt);M.upd+=performance.now()-t;M.n++;};
  const I=d.renderer.info,orig=I.reset.bind(I);I.reset=()=>{M.calls+=I.render.calls;M.tris+=I.render.triangles;M.k++;orig();};
  const f=t=>{if(M.ult)M.dt.push(t-M.ult);M.ult=t;requestAnimationFrame(f);};requestAnimationFrame(f);await new Promise(r=>setTimeout(r,3000));return 1;})()`,{tiempo:300000});
 if(CPU>1)await p.cdp('Emulation.setCPUThrottlingRate',{rate:CPU});
 log(`Multitud en el juego · ventana de ${salida.resolucion} · ${CPU>1?`CPU frenada ${CPU} veces · `:''}${TOPE?'con el tope de la pantalla (60)':'sin tope de cuadros'} · cargó en ${((Date.now()-t0)/1000).toFixed(0)} s · ${salida.tarjeta||'tarjeta: ?'}`);
 log(`  jugadores  recibe  dibuja  carteles  cuadros/s  cuadro p50/p95/p99 ms  presencia ms/cuadro  llamadas  triángulos  dibujó a`);
 const medir=async()=>{await p.evaluar(`(()=>{const M=window.__mm;M.dt=[];M.upd=0;M.n=0;M.calls=0;M.tris=0;M.k=0;return 1;})()`);await espera(SEG*1000);
  return JSON.parse(await p.evaluar(`(()=>{const M=window.__mm,V=window.__demo.vecinos,s=Float64Array.from(M.dt).sort(),q=x=>s.length?+s[Math.min(s.length-1,Math.floor(x*s.length))].toFixed(1):null,suma=M.dt.reduce((a,b)=>a+b,0);
   return JSON.stringify({recibe:V.people.length,dibuja:V.mesh.count,carteles:V.people.filter(q=>q.cartel?.visible).length,conectado:V.conectado,fps:+(M.dt.length/(suma/1000)).toFixed(1),p50:q(.5),p95:q(.95),p99:q(.99),
    presencia:+(M.upd/Math.max(1,M.n)).toFixed(2),llamadas:Math.round(M.calls/Math.max(1,M.k)),tris:Math.round(M.tris/Math.max(1,M.k)),res:(()=>{const c=window.__demo.renderer.domElement;return c.width+"×"+c.height;})()});})()`));};
 const fila=(et,r)=>log(`  ${String(et).padStart(9)}  ${String(r.recibe).padStart(6)}  ${String(r.dibuja).padStart(6)}  ${String(r.carteles).padStart(8)}  ${String(r.fps).padStart(9)}  ${`${r.p50}/${r.p95}/${r.p99}`.padStart(21)}  ${r.presencia.toFixed(2).padStart(19)}  ${String(r.llamadas).padStart(8)}  ${(Math.round(r.tris/1000)+' mil').padStart(10)}  ${r.res}`);
 for(const N of ESCALONES){await ajustar(N);
  // (que lleguen todos, con nombre, y que el atlas reparta las caras: PRESENCIA.lugaresPorVez cada PRESENCIA.lugaresCada s en el juego)
  const quiere=Math.min(N,PRESENCIA.vecinos);for(let k=0;k<40;k++){const n=+(await p.evaluar(`window.__demo.vecinos.people.length`));if(n>=quiere)break;await espera(500);}await espera(N?Math.min(12000,3000+N*40):1500);
  const r=await medir();r.jugadores=N;salida.escalones.push(r);fila(N,r);
  if(CAPTURA&&N===Math.max(...ESCALONES.filter(n=>n<=PRESENCIA.vecinos))){writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));}}
 await ajustar(0);
 if(INY){// (la malla al tope, sin la red: INY jugadores de una vez, de 5 a 60 m delante)
  await p.evaluar(`(()=>{const V=window.__demo.vecinos;V.pausa=true;V.recibir([]);const g=[];for(let i=0;i<${INY};i++){const d=5+55*((i*0.618)%1),l=((i*0.383)%1-.5)*30;g.push({u:'inyectado-'+i,x:${A0.x}+${DIR.x}*d+${LAT.x}*l,y:0,z:${A0.z}+${DIR.z}*d+${LAT.z}*l,yaw:i,anda:i%3?1:0});}V.recibir(g);return 1;})()`);
  await espera(8000);const r=await medir();r.jugadores=`${INY} sin red`;salida.escalones.push(r);fila(`${INY}*`,r);
  await p.evaluar(`(()=>{const V=window.__demo.vecinos;V.recibir([]);V.pausa=false;return 1;})()`);}
 salida.errores=[...new Set(p.errores)].slice(0,5);
 if(salida.errores.length)log('errores de la página:',salida.errores.join(' · '));
 log(`(* sin la red: el servidor manda a lo sumo ${PRESENCIA.vecinos}; recibe = los que tiene el juego, dibuja = los que están a la vista)`);
 if(JSONSAL)console.log(JSON.stringify(salida,null,1));}
finally{clearInterval(paso);for(const B of bots)try{B.s.close();}catch{}await nav?.cerrar();}
process.exit(0);
