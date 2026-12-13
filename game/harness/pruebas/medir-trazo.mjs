// LO QUE CUESTA PINTAR (2026-12-12, Miguel: «pintar es muy demorado, se traba… debería ser muy rendidor»): abre la obra de un edificio como
// una persona (harness/recorridos/casos/3-pintar.mjs abrirObra), elige todas sus baldosas y pinta con el ratón de verdad —el protocolo de
// DevTools— trazos largos en zigzag sobre la fachada; luego suelta y espera el guardado. Mide:
//  · los CUADROS mientras pinta —por segundo, el p95, el peor y los tirones (más de 50 ms)— y el cuadro del soltar;
//  · un PERFIL DE CPU (Profiler de DevTools) de todo eso: el tiempo propio de cada función, de mayor a menor —dónde se va—.
// Uso: node harness/pruebas/medir-trazo.mjs [--base=http://localhost:5181] [--trazos=4] [--sin-tope] [--json]
import {abrirNavegador} from './navegador.mjs';
import {crearJugador,espera} from '../recorridos/jugador.mjs';
import {abrirObra} from '../recorridos/casos/3-pintar.mjs';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(x=>x.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const BASE=op('base','http://localhost:5181'),TRAZOS=+op('trazos',4),JSON_=A.includes('--json'),ANCHO=1400,ALTO=860,SIN_TOPE=A.includes('--sin-tope');
const pct=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p/100*s.length))];};
const nav=await abrirNavegador({ancho:ANCHO,alto:ALTO,args:SIN_TOPE?['--disable-gpu-vsync','--disable-frame-rate-limit']:[]});let error=null;const R={};
try{const p=await nav.abrir(`${BASE}/`),J=crearJugador(p,{base:BASE,usuario:'prueba-pintura-'+Date.now().toString(36),carpeta:mkdtempSync(join(tmpdir(),'pintura-')),ancho:ANCHO,alto:ALTO});
 R.edificio=await abrirObra(J);
 R.obra=await J.json(`const O=__demo.OBRA;for(let i=0;i<40&&!O.en.cupo;i++)await new Promise(r=>setTimeout(r,100));if(O.en.cupo)O.en.cupo={...O.en.cupo,cupo:99999};const n=O.elegirTodo();
   const E=O.en;return {elegidas:n,paredes:E.laminas.length,texeles:E.laminas.reduce((a,l)=>a+l.L.cols*l.L.rows,0),grilla:E.g.d.length,mayor:Math.max(...E.laminas.map(l=>l.L.cols*l.L.rows))};`);
 await J.tecla('KeyB');
 // (las filas de la pantalla con pared, para el zigzag)
 const filas=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),ok=(x,y)=>!!__demo.OBRA.bajo({clientX:R.left+x,clientY:R.top+y}),out=[];
   for(let y=200;y<=700;y+=50){let a=null,m=null;for(let x=60;x<${ANCHO-420};x+=6){if(ok(x,y)){a??=x;if(!m||x-a>m.b-m.a)m={y,a,b:x};}else a=null;}if(m&&m.b-m.a>=200)out.push(m);}return out;`);
 if(!filas.length)throw Error('no hay pared delante para pintar');
 // (el registro de cuadros, en la página)
 await J.ver(`(()=>{const M=window.__pin={on:false,d:[],ult:0};const f=t=>{if(M.on){if(M.ult)M.d.push(t-M.ult);M.ult=t;}requestAnimationFrame(f);};requestAnimationFrame(f);return 1;})()`);
 await p.cdp('Profiler.enable');await p.cdp('Profiler.setSamplingInterval',{interval:200});await p.cdp('Profiler.start');
 await J.ver(`(__pin.on=true,__pin.d=[],__pin.ult=0,1)`);const t0=Date.now();
 for(let i=0;i<TRAZOS;i++){const a=filas[i%filas.length],b=filas[(i+1)%filas.length];await J.arrastrar([{x:a.a,y:a.y},{x:a.b,y:a.y},{x:b.a,y:b.y},{x:b.b,y:b.y}],{pasosEntre:20});}
 const durante=await J.json(`const d=__pin.d;__pin.d=[];return d;`);R.pintando={segundos:+((Date.now()-t0)/1000).toFixed(1)};
 await espera(3000);/* (el guardado: OBRA.guarda después de soltar) */const despues=await J.json(`__pin.on=false;return __pin.d;`);
 const {profile}=await p.cdp('Profiler.stop');
 const T=(d,s)=>({cuadros:d.length,fps:Math.round(d.length/(d.reduce((a,b)=>a+b,0)/1000||1)),p95:+(pct(d,95)||0).toFixed(1),peor:Math.round(Math.max(0,...d)),tirones:d.filter(x=>x>50).length});
 R.cuadros={pintando:T(durante),soltar:T(despues)};R.pixeles=await J.ver('__demo.obra.n');
 // (el perfil: tiempo propio por función)
 const nodo=new Map(profile.nodes.map(n=>[n.id,n])),propio=new Map();let total=0;
 for(let i=0;i<profile.samples.length;i++){const n=nodo.get(profile.samples[i]),dt=(profile.timeDeltas[i]||0)/1000;total+=dt;const c=n.callFrame,k=`${c.functionName||'(anónima)'} · ${(c.url||'').replace(/^.*\/(src|node_modules)\//,'$1/').replace(/\?.*$/,'')}:${c.lineNumber+1}`;propio.set(k,(propio.get(k)||0)+dt);}
 R.perfil={total:Math.round(total),top:[...propio].filter(([k])=>!/^\(idle\)|^\(program\)|^\(garbage/.test(k)).sort((a,b)=>b[1]-a[1]).slice(0,18).map(([k,ms])=>({k,ms:Math.round(ms)})),
  ocioso:Math.round(propio.get('(idle) · :0')||0),programa:Math.round(propio.get('(program) · :0')||0),basura:Math.round(propio.get('(garbage collector) · :0')||0)};
 R.errores=[...new Set(p.errores)].slice(0,5);}
catch(e){error=String(e?.message||e).split('\n')[0];}finally{await nav.cerrar();}
if(JSON_)console.log(JSON.stringify({...R,error},null,1));
else{console.log(`Pintar · ${BASE} · ${R.edificio||'—'} · ${R.obra?`${R.obra.paredes} paredes, ${(R.obra.texeles/1e6).toFixed(2)} M píxeles (la mayor ${(R.obra.mayor/1e3).toFixed(0)} mil), ${R.obra.elegidas} baldosas`:''}`);
 if(R.cuadros){const {pintando:P,soltar:S}=R.cuadros;console.log(`  pintando (${R.pintando.segundos} s): ${P.fps} cuadros/s · p95 ${P.p95} ms · peor ${P.peor} ms · ${P.tirones} tirones   ·   al soltar y guardar: peor ${S.peor} ms · ${S.tirones} tirones · ${R.pixeles?.toLocaleString('es-CO')} px pintados`);
  console.log(`  CPU ${R.perfil.total} ms (ocioso ${R.perfil.ocioso}, del navegador ${R.perfil.programa}, basura ${R.perfil.basura}) · lo que más tiempo propio se lleva:`);for(const t of R.perfil.top)console.log(`    ${String(t.ms).padStart(6)} ms  ${t.k}`);}
 if(error)console.log('la medición se cortó: '+error);if(R.errores?.length)console.log('errores de la página: '+R.errores.join(' | '));}
process.exit(error?1:0);
