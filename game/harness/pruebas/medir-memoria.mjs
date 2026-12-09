// La memoria del juego (2026-11-24, Miguel: «empieza por la memoria»; en el navegador de la sesión la página pasaba de
// 1.500 MB de JavaScript). Abre la ciudad en un navegador sin ventana (navegador.mjs), espera a que esté lista, fuerza la
// recolección de basura y da:
//  · el montón de JavaScript (Runtime.getHeapUsage: lo usado, lo reservado y los ArrayBuffer aparte);
//  · los bytes de geometría del escenario por grupo de primer nivel (atributos e índices: lo que también va a la placa);
//  · lo que pesan las estructuras grandes del juego (el plano, el mundo), contadas por sus arreglos.
// Uso: node harness/pruebas/medir-memoria.mjs [semilla=1] [--lugar=bogota] [--base=http://localhost:5181]
import {abrirNavegador} from './navegador.mjs';
const A=process.argv.slice(2),S=+(A.find(a=>!a.startsWith('--'))||1);
const base=(A.find(a=>a.startsWith('--base='))||'').slice(7)||'http://localhost:5181',lugar=(A.find(a=>a.startsWith('--lugar='))||'').slice(8);
const N=await abrirNavegador(),P=await N.abrir(`${base}/ciudad?${lugar?'lugar='+lugar+'&':''}jugadores=3&ciudad=${S}`);
const MB=b=>Math.round(b/1048576);
try{
 // (el pico al cargar: se arma la ciudad entera y lo temporal se junta antes de que pase la recolección —2026-11-24: en el
 // navegador de la sesión, 2.700 a 3.400 MB al terminar de cargar y 928 un minuto después—; se muestrea cada 200 ms)
 let pico=0,cuando=0;const t0=Date.now(),muestreo=setInterval(async()=>{try{const u=(await P.cdp('Runtime.getHeapUsage')).usedSize;if(u>pico){pico=u;cuando=Date.now()-t0;}}catch{}},200);
 const ms=await P.evaluar(`new Promise(r=>{const t0=Date.now(),t=setInterval(()=>{const d=window.__demo;if(d?.world&&d.acciones){clearInterval(t);r(Date.now()-t0);}},300);})`,{tiempo:240000});
 await new Promise(r=>setTimeout(r,8000));clearInterval(muestreo);console.log(`pico al cargar: ${MB(pico)} MB a los ${(cuando/1000).toFixed(1)} s`);
 await P.cdp('HeapProfiler.enable');await P.cdp('HeapProfiler.collectGarbage');
 const h=await P.cdp('Runtime.getHeapUsage');
 const geo=await P.evaluar(`(()=>{const d=window.__demo,vistos=new Set(),por={};
  const bytes=g=>{if(!g||vistos.has(g))return 0;vistos.add(g);let b=0;for(const a of Object.values(g.attributes||{}))b+=a.array?.byteLength||0;b+=g.index?.array?.byteLength||0;return b;};
  for(const c of d.scene.children){let b=0,n=0;c.traverse(o=>{if(o.geometry){const x=bytes(o.geometry);if(x)n++;b+=x;}});por[(c.name||c.type)+'#'+d.scene.children.indexOf(c)]={mb:Math.round(b/1048576),geos:n};}
  return por;})()`);
 console.log(`lista en ${(ms/1000).toFixed(0)} s · montón JS usado ${MB(h.usedSize)} MB de ${MB(h.totalSize)} · ArrayBuffer ${MB(h.backingStorageSize||0)} MB · embebido ${MB(h.embedderHeapSize||0)} MB`);
 for(const [k,v] of Object.entries(geo).sort((a,b)=>b[1].mb-a[1].mb).filter(([,v])=>v.mb>0))console.log(`  ${String(v.mb).padStart(5)} MB  ${String(v.geos).padStart(6)} geometrías  ${k}`);
 // (al caminar: el jugador entra a 12 edificios, uno tras otro, como quien recorre la ciudad; si la memoria sube y no baja,
 // algo se arma y no se suelta)
 for(let k=0;k<3;k++){await P.evaluar(`(async()=>{const d=window.__demo,p=d.player,ls=d.plan.lots.filter(l=>l.levels.length>=2);
  for(let i=0;i<12;i++){const L=ls[(i*7+${k}*13)%ls.length],r=L.levels[0].rooms.slice().sort((a,b)=>b.w*b.h-a.w*a.h)[0];p.x=r.x+r.w/2;p.z=r.y+r.h/2;p.feet=(d.world.lots.get(d.plan.lots.indexOf(L))?.raise||0)+.02;p.vy=0;d.oclusionAhora?.();await new Promise(r=>setTimeout(r,1500));}})()`,{tiempo:120000});
  await P.cdp('HeapProfiler.collectGarbage');const h2=await P.cdp('Runtime.getHeapUsage');console.log(`después de la vuelta ${k+1} (12 edificios): montón ${MB(h2.usedSize)} MB · ArrayBuffer ${MB(h2.backingStorageSize||0)} MB`);}
 if(P.errores.length)console.log('errores:',P.errores.slice(0,5));
}finally{await P.cerrar();await N.cerrar();}
