// LA MOVILIDAD (2026-12-11, Miguel: «desde el harness podamos hacer todas las pruebas pesadas… de movilidad»): cómo rinde la ciudad mientras
// el jugador se mueve por ella —lo que carga por zonas, los edificios que entran y salen, la gente, las baldosas—, con las teclas de verdad
// (harness/recorridos/jugador.mjs: el protocolo de DevTools, como una persona). Tres tramos:
//  · CAMINAR: W sostenida, girando 90° cada tanto (los metros que avanzó, por si se trancó contra algo);
//  · VOLAR: V para despegar y Mayús+W a toda velocidad sobre la ciudad (lo que más carga y descarga);
//  · GIRAR: una vuelta entera en el lugar, en 8 s.
// En cada tramo la página anota TODOS sus cuadros (requestAnimationFrame) y, cada segundo, lo que dibuja (__demo.rinde) y su memoria
// (performance.memory). Se mide: cuadros por segundo (la mediana y el 1 % más lento), el cuadro p95/p99 y el peor, los TIRONES —cuadros de
// más de 50 ms: el que se ve trabado— y cuánto creció la memoria. Un tramo AGUANTA si el p95 < 33 ms y hay menos de 3 tirones cada 10 s.
// (Hoy no hay tránsito ni se maneja: cuando vuelvan, van acá como otro tramo.)
// Uso: node harness/pruebas/medir-movilidad.mjs [--base=http://localhost:5181] [--segundos=15] [--sin-tope] [--json]
import {abrirNavegador} from './navegador.mjs';
import {crearJugador,espera} from '../recorridos/jugador.mjs';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(x=>x.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const BASE=op('base','http://localhost:5181'),SEG=+op('segundos',15),JSON_=A.includes('--json'),ANCHO=1400,ALTO=860,UMBRAL={p95:33,tirones10s:3};
const pct=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p/100*s.length))];};
// (--sin-tope: sin el límite de 60 de la pantalla —como medir-multitud—, para ver cuánto sobra)
const SIN_TOPE=A.includes('--sin-tope'),nav=await abrirNavegador({ancho:ANCHO,alto:ALTO,args:SIN_TOPE?['--disable-gpu-vsync','--disable-frame-rate-limit']:[]}),salida=[];let error=null;
try{const p=await nav.abrir(`${BASE}/`),J=crearJugador(p,{base:BASE,usuario:'prueba-movilidad',carpeta:mkdtempSync(join(tmpdir(),'movilidad-')),ancho:ANCHO,alto:ALTO});
 await J.entrar();await espera(3000);
 // (el registro de cuadros, en la página)
 await J.ver(`(()=>{const R=window.__mov={on:false,d:[],m:[],t0:0,ult:0,metros:0,ant:null};const f=t=>{if(R.on){if(R.ult)R.d.push(t-R.ult);R.ult=t;const c=__demo.camera.position,a=R.ant;if(a)R.metros+=Math.hypot(c.x-a.x,c.z-a.z);R.ant={x:c.x,z:c.z};}requestAnimationFrame(f);};/* (los metros: lo que anduvo la cámara, cuadro a cuadro) */requestAnimationFrame(f);
  setInterval(()=>{if(!R.on)return;const r=__demo.rinde||{};R.m.push({mem:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,llamadas:r.llamadas,tris:r.tris});},1000);return 1;})()`);
 const empezar=()=>J.ver(`(()=>{const R=__mov;R.on=true;R.d=[];R.m=[];R.ult=0;R.metros=0;R.ant=null;R.p0={x:__demo.player.x,z:__demo.player.z,cx:__demo.camera.position.x,cz:__demo.camera.position.z};return 1;})()`);
 const terminar=async nombre=>{const R=await J.json(`const R=__mov;R.on=false;return {d:R.d,m:R.m,p0:R.p0,metros:R.metros,p1:{x:__demo.player.x,z:__demo.player.z,cx:__demo.camera.position.x,cz:__demo.camera.position.z,y:__demo.camera.position.y}};`);
  const d=R.d,s=d.reduce((a,b)=>a+b,0)/1000,fps=d.map(x=>1000/x),mem=R.m.map(m=>m.mem).filter(x=>x!=null),tir=d.filter(x=>x>50).length;
  const T={tramo:nombre,segundos:+s.toFixed(1),cuadros:d.length,fps:Math.round(d.length/s),fpsBajo:Math.round(pct(fps,1)),p95:+pct(d,95).toFixed(1),p99:+pct(d,99).toFixed(1),peor:Math.round(Math.max(...d)),
   tirones:tir,tirones10s:+(tir/s*10).toFixed(1),memoria:mem.length?{desde:mem[0],hasta:mem.at(-1),max:Math.max(...mem)}:null,llamadas:Math.round(pct(R.m.map(m=>m.llamadas||0),50)),tris:Math.round(pct(R.m.map(m=>m.tris||0),50)),
   recorrido:Math.round(R.metros)};T.aguanta=T.p95<UMBRAL.p95&&T.tirones10s<UMBRAL.tirones10s;salida.push(T);return T;};
 // CAMINAR: W sostenida; cada 3 s, un cuarto de vuelta (por si topa con algo)
 await empezar();await J.mantener('KeyW');for(let t=0;t<SEG;t+=3){await espera(3000);await J.ver(`(()=>{const d=__demo;d.euler.y+=Math.PI/2;d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);}await J.soltar('KeyW');await terminar('caminar');
 // VOLAR: V, subir un poco y Mayús+W hacia adelante
 await J.tecla('KeyV');await espera(2500);await empezar();await J.mantener('ShiftLeft');await J.mantener('KeyW');await espera(SEG*1000);await J.soltar('KeyW');await J.soltar('ShiftLeft');await terminar('volar');await J.tecla('KeyV');await espera(2500);
 // GIRAR: una vuelta entera en 8 s, en el suelo
 await empezar();await J.ver(`(async()=>{const d=__demo,y0=d.euler.y,t0=performance.now();await new Promise(ok=>{const f=t=>{const k=Math.min(1,(t-t0)/8000);d.euler.y=y0+k*2*Math.PI;d.camera.quaternion.setFromEuler(d.euler);k<1?requestAnimationFrame(f):ok();};requestAnimationFrame(f);});return 1;})()`,{tiempo:20000});await terminar('girar');
 const err=[...new Set(p.errores)];if(err.length)salida.errores=err.slice(0,5);}
catch(e){error=String(e?.message||e).split('\n')[0];}finally{await nav.cerrar();}
if(JSON_)console.log(JSON.stringify({base:BASE,segundos:SEG,umbral:UMBRAL,tramos:salida,error},null,1));
else{console.log(`Movilidad · ${BASE} · ${SEG} s por tramo · ${ANCHO}×${ALTO}${SIN_TOPE?' · sin el tope de 60':''}`);
 console.log(`  tramo     cuadros/s (1 % más lento)  cuadro p95/p99 ms  peor ms  tirones (cada 10 s)  memoria MB      dibujos  triángulos  metros  veredicto`);
 for(const T of salida)console.log(`  ${T.tramo.padEnd(8)}  ${`${T.fps} (${T.fpsBajo})`.padStart(24)}  ${`${T.p95}/${T.p99}`.padStart(17)}  ${String(T.peor).padStart(7)}  ${`${T.tirones} (${T.tirones10s})`.padStart(19)}  ${T.memoria?`${T.memoria.desde} → ${T.memoria.hasta}`.padStart(13):'—'.padStart(13)}  ${String(T.llamadas).padStart(7)}  ${`${T.tris} mil`.padStart(10)}  ${String(T.recorrido).padStart(6)}  ${T.aguanta?'aguanta':'NO aguanta'}`);
 if(error)console.log('la medición se cortó: '+error);if(salida.errores)console.log('errores de la página: '+salida.errores.join(' | '));
 console.log(`(aguanta: cuadro p95 < ${UMBRAL.p95} ms y menos de ${UMBRAL.tirones10s} tirones —cuadros de más de 50 ms— cada 10 s)`);}
process.exit(error||salida.some(T=>!T.aguanta)?1:0);/* (sin esperar a que se cierren las conexiones que quedan: el navegador ya se cerró) */
