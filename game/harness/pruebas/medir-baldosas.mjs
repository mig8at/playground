// CÓMO ANDAN LAS BALDOSAS (2026-12-08, Miguel: «mide lo de las baldosas a ver cómo anda» —servidor/pieles.mjs escribirBaldosas,
// views/demo/baldosas.js—). El mismo peor caso que medir-pieles —todas las fachadas de la ciudad pintadas con arte detallado, en alta
// definición— y el mismo arreglo (un servidor de desarrollo propio con datos temporales), pero con baldosas de 128 px en tres detalles, un
// atlas de tamaño fijo y sólo lo que se ve. Se mide, con el avance a la vista (avance.mjs):
//  · LLEGAR: desde que abre la ciudad hasta que todo lo que se ve está con su detalle —«asentado»—: tiempo, baldosas, bytes, cuadros/s;
//  · GIRAR: una vuelta entera en 8 pasos de 45°, 2 s cada uno: lo que se pide en cada uno;
//  · CAMINAR: 200 m por la calle, 10 m por segundo: lo que se pide por metro y si quedan baldosas por llegar;
//  · la memoria: el atlas (fijo) y cuántos lugares se usaron y se soltaron.
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/medir-baldosas.mjs [--red=0 | 20] [--captura=<png>] [--json]
import {createServer} from 'vite';
import net from 'node:net';
import {escribirBaldosas} from '../../servidor/pieles.mjs';
import {lienzoDe,vacio,mascaraDe} from '../../src/engine/grafiti.js';
import {abrirNavegador} from './navegador.mjs';
import {crearAvance} from './avance.mjs';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';

const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const RED=+op('red',0),CAPTURA=op('captura',null),JSONSAL=A.includes('--json'),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const log=(...a)=>{if(!JSONSAL)console.log(...a);},mb=b=>(b/1048576).toFixed(2)+' MB',espera=ms=>new Promise(r=>setTimeout(r,ms));
const azar=s=>()=>{s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x6d2b79f5|0;return ((s^s>>>13)>>>0)/4294967296;};
function arte(w,semilla){const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w),r=azar(semilla),fondo=1+Math.floor(r()*15),a=.02+r()*.05,b=.02+r()*.05,ph=r()*6;
 for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++){if(!M[f*L.cols+c])continue;const v=(Math.sin(c*a+ph)+Math.sin(f*b)+Math.sin((c+f)*a*.7))/3,t=(v+1)/2*6+((c+f)%2?.25:-.25)+(r()-.5)*.6;g.d[f*L.cols+c]=1+Math.max(0,Math.min(14,Math.floor(t)+fondo%8));}
 return g;}
const AV=crearAvance('medir-baldosas',{total:900}),DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));process.env.MYCITY_DATOS=DATOS;let servidor=null,nav=null;const S={red:RED||null};
const libre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const MEDIDOR=`(()=>{const d=window.__demo,M=window.__mm={dt:[],calls:0,k:0,ult:0};const I=d.renderer.info,o=I.reset.bind(I);I.reset=()=>{M.calls+=I.render.calls;M.k++;o();};const f=t=>{if(M.ult)M.dt.push(t-M.ult);M.ult=t;requestAnimationFrame(f);};requestAnimationFrame(f);return 1;})()`;
const LEER=`(()=>{const M=window.__mm,s=M.dt.reduce((a,b)=>a+b,0),q=Float64Array.from(M.dt).sort(),r={fps:+(M.dt.length/(s/1000||1)).toFixed(1),peor:q.length?+q.at(-1).toFixed(0):null,llamadas:Math.round(M.calls/Math.max(1,M.k))};M.dt=[];M.calls=0;M.k=0;return JSON.stringify(r);})()`;
const SIN_AYUDA=`(()=>{const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);return 1;})()`;
const A0={x:147.5,z:90,yaw:2.2};
try{
 AV.paso('levantar el servidor de desarrollo',{limite:60});const PUERTO=await libre();servidor=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'error',server:{port:PUERTO,strictPort:true,host:'127.0.0.1',hmr:false}});await servidor.listen();
 const URL0=`http://127.0.0.1:${PUERTO}/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=medir-baldosas`;
 AV.paso('abrir el navegador',{limite:30});nav=await abrirNavegador({ancho:1280,alto:800,args:['--disable-gpu-vsync','--disable-frame-rate-limit']});
 AV.paso('abrir la ciudad y tomar sus paredes',{limite:240});let p=await nav.abrir(URL0);
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,500));return 1;})()`,{tiempo:200000});
 const paredes=JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote!=null).map(w=>({numero:w.numero,lote:w.lote,clase:w.clase,plano:w.plano,c:w.c,n:w.n,y0:w.y0,ancho:w.ancho,alto:w.alto,huecos:w.huecos})))`));await p.cerrar();
 AV.paso('hacer las baldosas',{limite:240});const I=escribirBaldosas(DATOS,'1|3',paredes,w=>arte(w,+String(w.numero).slice(-6)||1));
 S.baldosas={paredes:paredes.length,archivos:I.archivos,bytes:I.bytes,porNivel:I.porNivel};
 log(`Baldosas · ciudad 1|3 · ${paredes.length} paredes de afuera, todas pintadas · ${I.archivos} baldosas, ${mb(I.bytes)} en total · ${Object.entries(I.porNivel).map(([f,v])=>`×${f}: ${v.archivos} (${mb(v.bytes)})`).join(' · ')}`);
 AV.paso('abrir la ciudad con baldosas',{limite:240});p=await nav.abrir(URL0+'&baldosas=1');
 if(RED){await p.cdp('Network.enable');await p.cdp('Network.emulateNetworkConditions',{offline:false,latency:30,downloadThroughput:RED*125000,uploadThroughput:RED*125000/4});}
 await p.evaluar(`(async()=>{for(let i=0;i<480&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,250));return 1;})()`,{tiempo:200000});await p.evaluar(SIN_AYUDA);
 await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.reiniciarBaldosas?.();return 1;})()`);
 await p.evaluar(MEDIDOR);const est=async()=>JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.baldosas)`));
 // LLEGAR
 AV.paso('llegar: hasta que lo que se ve esté completo',{limite:180});const llegar=[];let e=null;
 for(let s=1;s<=120;s++){await espera(1000);e=await est();const c=JSON.parse(await p.evaluar(LEER));llegar.push({s,listas:e.listas,bytes:e.bytes,faltan:e.faltan,dibujadas:e.dibujadas,...c});AV.dato(`${e.listas} baldosas · ${mb(e.bytes)} · faltan ${e.faltan} · ${c.fps} cuadros/s · peor ${c.peor} ms`);if(e.asentado!=null)break;}
 S.llegar={asentado:e.asentado,tIndice:e.tIndice,tPrimera:e.tPrimera,listas:e.listas,bytes:e.bytes,visibles:e.visibles,dibujadas:e.dibujadas,serie:llegar};
 await espera(3000);S.quieto=JSON.parse(await p.evaluar(LEER));
 if(CAPTURA)writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));
 // GIRAR
 AV.paso('girar: una vuelta en 8 pasos',{limite:120});const girar=[];
 for(let k=1;k<=8;k++){const b0=(await est()).bytes,n0=(await est()).listas;await p.evaluar(`(()=>{const d=window.__demo;d.euler.set(0,${A0.yaw}+${k}*Math.PI/4,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.reiniciarBaldosas();return 1;})()`);
  await espera(2000);const x=await est(),c=JSON.parse(await p.evaluar(LEER));girar.push({paso:k,grados:k*45,nuevas:x.listas-n0,bytes:x.bytes-b0,faltan:x.faltan,asentado:x.asentado,...c});AV.dato(`${k*45}° · ${x.listas-n0} nuevas (${mb(x.bytes-b0)}) · faltan ${x.faltan} · ${c.fps} cuadros/s · peor ${c.peor} ms`);}
 S.girar=girar;
 // CAMINAR
 AV.paso('caminar 200 m',{limite:120});const caminar=[];const dx=-Math.sin(A0.yaw),dz=-Math.cos(A0.yaw);let b0=(await est()).bytes;
 for(let m=10;m<=200;m+=10){const n0=(await est()).listas;await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${A0.x}+${dx}*${m};d.player.z=${A0.z}+${dz}*${m};d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);
  await espera(1000);const x=await est(),c=JSON.parse(await p.evaluar(LEER));caminar.push({m,nuevas:x.listas-n0,bytes:x.bytes,faltan:x.faltan,...c});}
 const fin=await est();S.caminar={metros:200,bytes:fin.bytes-b0,serie:caminar};AV.dato(`200 m · ${mb(fin.bytes-b0)} · faltan al final ${fin.faltan}`);
 S.memoria={atlas:'4096×4096',mb:4096*4096*4/1048576,lugares:fin.lugares,usados:fin.listas-fin.soltadas,soltadas:fin.soltadas};S.total={pedidas:fin.pedidas,listas:fin.listas,bytes:fin.bytes,errores:fin.errores};
 S.erroresPagina=[...new Set(p.errores)].slice(0,5);AV.fin();
 log(`  LLEGAR: índice a los ${(S.llegar.tIndice/1000).toFixed(2)} s · la primera baldosa a los ${(S.llegar.tPrimera/1000).toFixed(2)} s · todo lo que se ve completo a los ${S.llegar.asentado!=null?(S.llegar.asentado/1000).toFixed(1)+' s':'— (no se asentó)'} · ${S.llegar.listas} baldosas, ${mb(S.llegar.bytes)} · ${S.llegar.visibles} paredes a la vista, ${S.llegar.dibujadas} rectángulos`);
 log(`    segundo  baldosas  MB     faltan  cuadros/s  peor ms  llamadas`);for(const x of llegar)log(`    ${String(x.s).padStart(7)}  ${String(x.listas).padStart(8)}  ${(x.bytes/1048576).toFixed(2).padStart(5)}  ${String(x.faltan).padStart(6)}  ${String(x.fps).padStart(9)}  ${String(x.peor).padStart(7)}  ${String(x.llamadas).padStart(8)}`);
 log(`    quieto, ya completo: ${S.quieto.fps} cuadros/s, peor ${S.quieto.peor} ms, ${S.quieto.llamadas} llamadas`);
 log(`  GIRAR: ${girar.map(g=>`${g.grados}° +${g.nuevas} (${(g.bytes/1024).toFixed(0)} KB, ${g.fps} c/s)`).join(' · ')}`);
 log(`  CAMINAR 200 m: ${mb(S.caminar.bytes)} (${(S.caminar.bytes/200/1024).toFixed(1)} KB por metro) · faltan al final ${fin.faltan} · cuadros/s ${Math.min(...caminar.map(c=>c.fps))}–${Math.max(...caminar.map(c=>c.fps))} · peor ${Math.max(...caminar.map(c=>c.peor))} ms`);
 log(`  MEMORIA: el atlas, ${S.memoria.mb} MB fijos · ${S.memoria.usados} de ${S.memoria.lugares} lugares en uso, ${S.memoria.soltadas} soltados · en total ${fin.listas} baldosas, ${mb(fin.bytes)}, ${fin.errores} errores`);
 if(S.erroresPagina.length)log('  errores de la página:',S.erroresPagina.join(' · '));
 if(JSONSAL)console.log(JSON.stringify(S,null,1));}
finally{await nav?.cerrar();await servidor?.close();rmSync(DATOS,{recursive:true,force:true});}
process.exit(0);
