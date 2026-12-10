// CUÁNTO CUESTA CARGAR LAS PIELES (2026-12-08, Miguel: «primero validemos la carga más pesada: las pieles de alta definición; descarga la
// ciudad y luego va cargando las pieles cuando esté en el juego» —servidor/pieles.mjs, views/demo/pieles.js—). Lo peor: TODAS las fachadas de
// la ciudad —edificios y casas— pintadas enteras con arte detallado (degradados y trama: lo que peor se comprime), en alta definición (un
// píxel cada 5 cm). En un solo proceso, sin tocar los datos de nadie:
//  1. levanta un servidor de desarrollo propio (vite, en un puerto libre: el juego con sus ganchos de prueba) con una carpeta de datos
//     temporal (MYCITY_DATOS) —el de :5181 y sus datos no se tocan—;
//  2. abre la ciudad sin pieles: toma sus paredes de afuera —las del juego, con sus números— y mide los cuadros por segundo;
//  3. hace las pieles de esas paredes (lo que se subiría a S3: un PNG por edificio o casa y el índice);
//  4. abre la ciudad con ?pieles=1 —con la red limitada a --red Mbit/s, si se pide— y mide cada segundo: cuántas llegaron, los bytes, los
//     cuadros por segundo; al final, la memoria de las texturas y las llamadas de dibujo.
// El avance (avance.mjs): cada paso se anuncia con cuánto lleva y cuánto tardó la vez pasada, y si se traba, corta diciendo dónde.
// Uso: node harness/pruebas/medir-pieles.mjs [--fraccion=1] [--red=0 (sin límite) | 20] [--captura=<png>] [--json]
import {createServer} from 'vite';
import net from 'node:net';
import {escribirPieles} from '../../servidor/pieles.mjs';
import {lienzoDe,vacio,mascaraDe} from '../../src/engine/grafiti.js';
import {abrirNavegador} from './navegador.mjs';
import {crearAvance} from './avance.mjs';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';

const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const FR=+op('fraccion',1),RED=+op('red',0),CAPTURA=op('captura',null),JSONSAL=A.includes('--json'),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const log=(...a)=>{if(!JSONSAL)console.log(...a);},mb=b=>(b/1048576).toFixed(1)+' MB',espera=ms=>new Promise(r=>setTimeout(r,ms));
// (arte detallado y determinista por pared: un fondo, degradados con trama y algo de ruido —el mismo de medir-pintura --arte=detallado—)
const azar=s=>()=>{s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x6d2b79f5|0;return ((s^s>>>13)>>>0)/4294967296;};
function arte(w,semilla){const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w),r=azar(semilla),fondo=1+Math.floor(r()*15),a=.02+r()*.05,b=.02+r()*.05,ph=r()*6;
 for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++){if(!M[f*L.cols+c])continue;const v=(Math.sin(c*a+ph)+Math.sin(f*b)+Math.sin((c+f)*a*.7))/3,t=(v+1)/2*6+((c+f)%2?.25:-.25)+(r()-.5)*.6;g.d[f*L.cols+c]=1+Math.max(0,Math.min(14,Math.floor(t)+fondo%8));}
 return g;}
const AV=crearAvance('medir-pieles',{total:900});
const DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));process.env.MYCITY_DATOS=DATOS;process.on('exit',()=>{try{rmSync(DATOS,{recursive:true,force:true});}catch{}});/* (también si avance.mjs corta por tiempo) */let servidor=null,nav=null;
const libre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});const S={red:RED||null,fraccion:FR};
// (el medidor de la página: cuadros —requestAnimationFrame— y llamadas de dibujo —el juego reinicia renderer.info al final de cada cuadro—)
const MEDIDOR=`(()=>{const d=window.__demo,M=window.__mm={dt:[],calls:0,k:0,ult:0};const I=d.renderer.info,o=I.reset.bind(I);I.reset=()=>{M.calls+=I.render.calls;M.k++;o();};const f=t=>{if(M.ult)M.dt.push(t-M.ult);M.ult=t;requestAnimationFrame(f);};requestAnimationFrame(f);return 1;})()`;
const LEER=`(()=>{const M=window.__mm,s=M.dt.reduce((a,b)=>a+b,0),q=Float64Array.from(M.dt).sort(),r={fps:+(M.dt.length/(s/1000||1)).toFixed(1),p99:q.length?+q[Math.floor(q.length*.99)].toFixed(1):null,peor:q.length?+q.at(-1).toFixed(0):null,llamadas:Math.round(M.calls/Math.max(1,M.k)),texturas:window.__demo.renderer.info.memory.textures};M.dt=[];M.calls=0;M.k=0;return JSON.stringify(r);})()`;
const ESPERAR=`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,500));const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);await new Promise(r=>setTimeout(r,3000));return 1;})()`;
try{
 AV.paso('levantar el servidor de desarrollo',{limite:60});const PUERTO=await libre();servidor=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'error',server:{port:PUERTO,strictPort:true,host:'127.0.0.1',hmr:false}});await servidor.listen();
 const URL0=`http://127.0.0.1:${PUERTO}/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=medir-pieles`;
 AV.paso('abrir el navegador',{limite:30});nav=await abrirNavegador({ancho:1280,alto:800,args:['--disable-gpu-vsync','--disable-frame-rate-limit']});
 // 2. sin pieles: las paredes de afuera y los cuadros por segundo
 AV.paso('abrir la ciudad sin pieles',{limite:240});let p=await nav.abrir(URL0);await p.evaluar(ESPERAR,{tiempo:300000});
 const paredes=JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote!=null).map(w=>({numero:w.numero,lote:w.lote,clase:w.clase,plano:w.plano,c:w.c,n:w.n,y0:w.y0,ancho:w.ancho,alto:w.alto,huecos:w.huecos})))`));
 AV.paso('medir sin pieles',{limite:60});await p.evaluar(MEDIDOR);await espera(6000);S.sinPieles=JSON.parse(await p.evaluar(LEER));await p.cerrar();
 // 3. las pieles
 AV.paso('hacer las pieles',{limite:120});const tp=Date.now(),r=azar(11),elegidas=new Set(paredes.filter(()=>r()<FR).map(w=>w.numero));
 const I=escribirPieles(DATOS,'1|3',paredes,w=>elegidas.has(w.numero)?arte(w,+String(w.numero).slice(-6)||1):null);
 S.pieles={paredes:paredes.length,pintadas:elegidas.size,edificios:I.pieles.filter(x=>!String(x.id).startsWith('c')).length,casas:I.pieles.filter(x=>String(x.id).startsWith('c')).length,bytes:I.bytes,pixeles:I.pixeles,
  pixelesTextura:I.pieles.reduce((a,x)=>a+x.ancho*x.alto,0),mayor:I.pieles.reduce((m,x)=>x.bytes>m.bytes?x:m,{bytes:0}),hechas:+((Date.now()-tp)/1000).toFixed(1)};
 log(`Pieles · ciudad 1|3 · ${S.pieles.paredes} paredes de afuera, ${S.pieles.pintadas} pintadas · ${S.pieles.edificios} edificios y ${S.pieles.casas} casas · ${mb(I.bytes)} en PNG (${(I.pixeles/1e6).toFixed(1)} millones de píxeles pintados; texturas de ${(S.pieles.pixelesTextura/1e6).toFixed(1)} millones) · la mayor, ${S.pieles.mayor.id}: ${(S.pieles.mayor.bytes/1024).toFixed(0)} KB, ${S.pieles.mayor.ancho}×${S.pieles.mayor.alto} · hechas en ${S.pieles.hechas} s`);
 // 4. con pieles
 AV.paso('abrir la ciudad con pieles',{limite:240});p=await nav.abrir(URL0+'&pieles=1');
 if(RED){await p.cdp('Network.enable');await p.cdp('Network.emulateNetworkConditions',{offline:false,latency:30,downloadThroughput:RED*125000,uploadThroughput:RED*125000/4});}
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,250));const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);return 1;})()`,{tiempo:300000});
 AV.paso('cargar las pieles',{limite:240});await p.evaluar(MEDIDOR);const serie=[];
 for(let s=1;s<=180;s++){await espera(1000);const e=JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.pieles)`)),c=JSON.parse(await p.evaluar(LEER));serie.push({s,listas:e.listas,total:e.total,bytes:e.bytes,...c});AV.dato(`${e.listas} de ${e.total||'?'} pieles · ${mb(e.bytes)} · ${c.fps} cuadros/s · peor cuadro ${c.peor} ms`);if(e.tUltima!=null||(e.indice&&!e.total))break;}
 AV.paso('medir con todas',{limite:60});const e=JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.pieles)`));await espera(5000);S.despues=JSON.parse(await p.evaluar(LEER));S.carga=e;S.serie=serie;
 S.diagnostico=JSON.parse(await p.evaluar(`(()=>{const d=window.__demo,ms=[];d.scene.traverse(o=>{if(o.name?.startsWith('grafiti-piel:'))ms.push(o);});const g=ms[0]?.parent;if(!ms.length)return JSON.stringify({sinMallas:true,grupos:(()=>{const n=[];d.scene.traverse(o=>{if(o.name==='pieles')n.push(o.children.length);});return n;})()});const m=ms.find(o=>o.material.map)||ms[0];if(!m.material.map)return JSON.stringify({sinMapa:true,n:ms.length,tipo:m.material.type});const img=m.material.map.image,c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
   const px=[[.25,.25],[.5,.5],[.1,.05]].map(([u,v])=>Array.from(x.getImageData(Math.floor(u*img.width),Math.floor(v*img.height),1,1).data));const P=m.geometry.attributes.position,b=new d.renderer.constructor===Object?null:null;
   return JSON.stringify({mallas:g.children.length,visible:g.visible,enEscena:(()=>{let o=g;while(o.parent)o=o.parent;return o===d.scene;})(),nombre:m.name,img:[img.width,img.height],px,v0:[P.getX(0),P.getY(0),P.getZ(0)],uv0:[m.geometry.attributes.uv.getX(0),m.geometry.attributes.uv.getY(0)],color:m.material.color.getHexString(),capa:m.userData.capa});})()`));
 S.memoriaTexturas=e.pixelesTextura*4*4/3;/* (RGBA, con sus versiones achicadas) */S.errores=[...new Set(p.errores)].slice(0,5);
 AV.paso('la captura',{limite:60});if(CAPTURA){await p.evaluar(`(async()=>{const d=window.__demo;d.player.x=147.5;d.player.z=90;d.player.feet=0;d.euler.set(0,2.2,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await new Promise(r=>setTimeout(r,2500));return 1;})()`);writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));}
 log(`  la red: ${RED?RED+' Mbit/s':'sin límite (la misma máquina)'} · índice a los ${(e.tIndice/1000).toFixed(2)} s · la primera piel a los ${(e.tPrimera/1000).toFixed(2)} s · todas (${e.listas} de ${e.total}, ${e.errores} errores) a los ${(e.tUltima/1000).toFixed(1)} s · ${mb(e.bytes)}`);
 log(`  segundo  llegadas  MB      cuadros/s  p99 ms  peor ms  llamadas`);for(const x of serie)log(`  ${String(x.s).padStart(7)}  ${String(x.listas).padStart(8)}  ${(x.bytes/1048576).toFixed(1).padStart(6)}  ${String(x.fps).padStart(9)}  ${String(x.p99).padStart(6)}  ${String(x.peor).padStart(7)}  ${String(x.llamadas).padStart(8)}`);
 log(`  sin pieles: ${S.sinPieles.fps} cuadros/s, ${S.sinPieles.llamadas} llamadas, ${S.sinPieles.texturas} texturas · con todas: ${S.despues.fps} cuadros/s, ${S.despues.llamadas} llamadas, ${S.despues.texturas} texturas · memoria de las texturas de las pieles ≈ ${mb(S.memoriaTexturas)}`);
 log('  diagnóstico:',JSON.stringify(S.diagnostico));
 if(S.errores.length)log('  errores de la página:',S.errores.join(' · '));
 AV.fin();if(JSONSAL)console.log(JSON.stringify(S,null,1));}
finally{await nav?.cerrar();await servidor?.close();rmSync(DATOS,{recursive:true,force:true});}
process.exit(0);
