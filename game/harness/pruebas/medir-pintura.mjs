// CUÁNTO PESA LO PINTADO AL VIAJAR (2026-12-08, Miguel: «arranca» —avisos pared por pared y el detalle según la distancia—). En node, con la
// base en memoria (servidor/pintura.mjs), una ciudad con una fracción de sus fachadas PINTADAS con arte sintético —bloques de colores y
// líneas, como un pixel art; no ruido, que no se parece a nada pintado y no se comprime—, y se compara lo que baja un jugador:
//  · ANTES: al entrar, toda la pintura de la ciudad (leer); y cada vez que alguien pintaba, otra vez toda;
//  · AHORA: al entrar, el índice (sin píxeles) y cada pared con el detalle de su distancia al jugador —entera a menos de CERCA.completo m,
//    gruesa ×4 hasta CERCA.medio, ×16 más lejos (views/demo/pintar.js)—; y cada vez que alguien pinta, el aviso y esa pared.
// --arte=detallado: con degradados y trama, como un dibujo con sombras (muchos tramos: lo peor para el texto por tramos).
// En bytes del JSON tal cual y comprimido (gzip: lo que haría una CDN o el servidor con compresión).
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/medir-pintura.mjs [--semilla=1] [--fraccion=0.3,1] [--x=147.5 --z=90] [--arte=bloques|detallado]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad} from '../../src/engine/muros.js';
import {lienzoDe,vacio,mascaraDe,aTexto,huellaDePared,DETALLE} from '../../src/engine/grafiti.js';
import {abrir,PINTURA} from '../../servidor/pintura.mjs';
import {gzipSync} from 'node:zlib';

const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const ARTE=op('arte','bloques'),SEED=+op('semilla',1),TEAM=3,FRACS=op('fraccion','0.3,1').split(',').map(Number),YO={x:+op('x',147.5),z:+op('z',90)},CERCA={completo:60,medio:180};
const kb=b=>(b/1024).toFixed(b<10240?1:0)+' KB',mb=b=>(b/1048576).toFixed(2)+' MB',peso=o=>{const t=Buffer.from(JSON.stringify(o));return {crudo:t.length,gz:gzipSync(t).length};};
// (arte sintético: un fondo de un color en parte de la pared, rectángulos y franjas de otros —determinista por pared—)
const azar=s=>()=>{s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x6d2b79f5|0;return ((s^s>>>13)>>>0)/4294967296;};
function arte(w,semilla){const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w),r=azar(semilla),col=()=>1+Math.floor(r()*15);
 const f0=Math.floor(L.rows*r()*.3),f1=L.rows-Math.floor(L.rows*r()*.3),c0=Math.floor(L.cols*r()*.2),c1=L.cols-Math.floor(L.cols*r()*.2),fondo=col();
 for(let f=f0;f<f1;f++)for(let c=c0;c<c1;c++)g.d[f*L.cols+c]=fondo;
 for(let k=0;k<12;k++){const w2=4+Math.floor(r()*L.cols*.3),h2=4+Math.floor(r()*L.rows*.3),x=Math.floor(r()*L.cols),y=Math.floor(r()*L.rows),c=col();for(let f=y;f<Math.min(L.rows,y+h2);f++)for(let cc=x;cc<Math.min(L.cols,x+w2);cc++)g.d[f*L.cols+cc]=c;}
 for(let k=0;k<6;k++){const y=Math.floor(r()*L.rows),c=col();for(let cc=0;cc<L.cols;cc++)if(r()<.92)g.d[y*L.cols+cc]=c;}
 if(ARTE==='detallado'){const a=.02+r()*.05,b=.02+r()*.05,ph=r()*6;for(let f=f0;f<f1;f++)for(let c=c0;c<c1;c++){const v=(Math.sin(c*a+ph)+Math.sin(f*b)+Math.sin((c+f)*a*.7))/3,t=(v+1)/2*6+((c+f)%2?.25:-.25)+(r()-.5)*.6;g.d[f*L.cols+c]=1+Math.max(0,Math.min(14,Math.floor(t)+fondo%8));}}
 for(let i=0;i<g.d.length;i++)if(!M[i])g.d[i]=0;return g;}

const P=paredesDeLaCiudad(generateBlueprint({seed:SEED,team:TEAM})),fach=P.filter(w=>w.clase==='exterior');
console.log(`Lo pintado al viajar · arte ${ARTE} · ciudad ${SEED}|${TEAM} · ${fach.length} paredes de fachada · el jugador en (${YO.x}, ${YO.z}) · entera a < ${CERCA.completo} m, ×${DETALLE.medio} hasta ${CERCA.medio} m, ×${DETALLE.lejos} más lejos`);
for(const FR of FRACS){const B=abrir(':memory:'),clave=SEED+'|'+TEAM,r=azar(7),elegidas=fach.filter(()=>r()<FR),cambios={};
 for(const w of elegidas){const L=lienzoDe(w);cambios[w.numero]={h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(arte(w,+w.numero.slice(-6)))};}
 // (de a PINTURA.lote, como lo mandaría el juego)
 const E=Object.entries(cambios);for(let i=0;i<E.length;i+=100){const g=B.guardar(clave,{cambios:Object.fromEntries(E.slice(i,i+100))});if(!g.ok)throw Error(g.razon);}
 const antes=peso(B.leer(clave)),I=B.indicePintura(clave),ind=peso(I),porNivel={1:[],[DETALLE.medio]:[],[DETALLE.lejos]:[]};
 for(const n of Object.keys(I.paredes)){const w=P.find(w=>w.numero===n),d=Math.hypot(YO.x-w.c.x,YO.z-w.c.z);porNivel[d<=CERCA.completo?1:d<=CERCA.medio?DETALLE.medio:DETALLE.lejos].push(n);}
 const niveles=Object.entries(porNivel).map(([f,ns])=>{let crudo=0,gz=0;for(let i=0;i<ns.length;i+=PINTURA.lote){const p=peso(B.paredes(clave,ns.slice(i,i+PINTURA.lote),+f));crudo+=p.crudo;gz+=p.gz;}return {f:+f,n:ns.length,crudo,gz};});
 const ahora={crudo:ind.crudo+niveles.reduce((a,v)=>a+v.crudo,0),gz:ind.gz+niveles.reduce((a,v)=>a+v.gz,0)};
 // (un cambio: una pared cerca —la más cercana pintada— y una lejos; el aviso es ~90 bytes)
 const aviso=peso({pintura:{marca:'x'.repeat(60),paredes:['0010100001']}}),cerca=porNivel[1][0]||porNivel[DETALLE.medio][0],lejos=porNivel[DETALLE.lejos].at(-1);
 const uno=(n,f)=>n?peso(B.paredes(clave,[n],f)):{crudo:0,gz:0},uc=uno(cerca,porNivel[1][0]?1:DETALLE.medio),ul=uno(lejos,DETALLE.lejos);
 console.log(`\n  ${Math.round(FR*100)}% de las fachadas pintadas · ${elegidas.length} paredes · ${(elegidas.reduce((a,w)=>{const L=lienzoDe(w);return a+L.cols*L.rows;},0)/1e6).toFixed(1)} millones de píxeles`);
 console.log(`    al entrar   antes: toda la pintura ${mb(antes.crudo)} (${mb(antes.gz)} comprimida)`);
 console.log(`                ahora: índice ${kb(ind.crudo)} + ${niveles.map(v=>`${v.n} ${v.f===1?'enteras':'×'+v.f} ${kb(v.crudo)}`).join(' + ')} = ${mb(ahora.crudo)} (${mb(ahora.gz)} comprimida) · ${(antes.crudo/ahora.crudo).toFixed(1)} veces menos`);
 console.log(`    cada trazo  antes: otra vez toda, ${mb(antes.crudo)} a cada jugador de la ciudad`);
 console.log(`                ahora: el aviso ${aviso.crudo} B + esa pared: cerca ${kb(uc.crudo)}, lejos ${kb(ul.crudo)}`);
 B.cerrar();}
