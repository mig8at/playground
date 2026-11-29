// MI EDIFICIO, MEDIDO (2026-11-29, Miguel: «sigue como consideres mejor» → el interior de lo propio): un jugador nuevo abre la ciudad hueca:
//  · se le ENTREGA un departamento (el letrero lo dice) y su puerta queda destrancada;
//  · SU edificio —y sólo ése— está armado: sus cuartos en el plano y UNA LOSA POR PISO en el 3D (el catálogo de piezas; el 2026-11-29 la
//    marca no llegaba al código de las losas y los pisos altos quedaban sin piso: se veía la calle desde el tercer nivel);
//  · adentro de su departamento hay paredes para pintar, la pregunta dice «es tuyo», se abre la obra y un trazo deja píxeles;
//  · sin errores de la página. Al final deja la propiedad: la base queda como estaba.
// Uso: node harness/pruebas/validar-mi-edificio.mjs   (con el servidor del juego en :5181)
import {abrirNavegador} from './navegador.mjs';
const U='vecino-prueba-edificio',fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const nav=await abrirNavegador({ancho:1280,alto:800});let A={},B={},C={};const W=ms=>`await new Promise(r=>setTimeout(r,${ms}));`;
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario='+U);
 await p.evaluar(`(async()=>{for(let i=0;i<150&&!(window.__demo&&window.__demo.vigia&&window.__demo.vigia.marca!=null);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:200000});
 try{A=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,k=Object.keys(d.duenos).find(k=>d.duenos[k]===${JSON.stringify(U)});if(!k)return JSON.stringify({sin:true});const [,lo,un]=/^L(\\d+)-(\\d+)$/.exec(k),L=d.plan.lots[+lo];
  let lv=null,qs=[];for(const l of L.levels){const r=l.rooms.filter(r=>r.unit===+un);if(r.length){lv=l;qs=r;break;}}const q=qs.slice().sort((a,b)=>b.w*b.h-a.w*a.h)[0],raise=d.world.lots.get(+lo)?.raise||0;
  let losas=null;try{losas=d.sql('agrupar piso donde lote='+lo+' parte=losa');}catch(e){losas={error:e.message};}
  if(q){d.player.x=q.x+q.w/2;d.player.z=q.y+q.h/2;d.player.feet=raise+lv.level*3+.3;${W(2500)}d.euler.set(0,0,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);${W(600)}}
  return JSON.stringify({k,letrero:d.miPropiedad,armados:d.plan.lots.filter(l=>l.armado).map(l=>l.id),lote:+lo,pisos:L.floors,conLosa:Object.keys(losas||{}).length,losas,adentro:d.paredesTodas().filter(w=>w.clase==='interior'&&w.lote===+lo&&w.unidad===+un).length,deOtros:d.paredesTodas().filter(w=>w.clase==='interior'&&w.casa==null&&w.tipo!=='division'&&w.lote!==+lo).length,abiertas:d.abiertasMias,nivel:lv?.level})})()`,{tiempo:90000}));
  if(A.sin)falla('al jugador nuevo no se le entregó un departamento',{});
  else{if(!/^Tu apartamento/.test(A.letrero||''))falla('el letrero no dice cuál es mi apartamento',{letrero:A.letrero});if(A.armados.length!==1||A.armados[0]!==A.lote)falla('no quedó armado sólo mi edificio',{armados:A.armados,lote:A.lote});
   if(A.conLosa!==A.pisos)falla('mi edificio no tiene una losa por piso',{pisos:A.pisos,losas:A.losas});if(!A.adentro)falla('mi departamento no tiene paredes para pintar',{});if(A.deOtros)falla('hay paredes de adentro de edificios huecos',{n:A.deOtros});
   if(!A.abiertas.includes(A.k.replace('-',':')))falla('la puerta de lo mío sigue trancada',{abiertas:A.abiertas});
   B=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo;d.teclas.add('ShiftLeft');${W(900)}const m=d.mirado;d.abrirPregunta?.();d.teclas.delete('ShiftLeft');${W(500)}const q=d.pregunta&&{tipo:d.pregunta.tipo,puede:d.pregunta.puede,mia:d.pregunta.mia};const r=q?await d.aceptarPregunta():null;${W(3500)}return JSON.stringify({m:m?.tipo,q,r,obra:d.obra&&{p:d.obra.paredes}})})()`,{tiempo:120000}));
   if(B.m!=='depto'||!B.q?.mia||!B.q?.puede)falla('adentro de lo mío, la pregunta no dice que es mío',B);if(!B.obra?.p)falla('no se abrió la obra de mi departamento',B);
   else{C=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,cv=document.querySelector('canvas'),R=cv.getBoundingClientRect(),E=(t,x,y)=>{const o={clientX:R.left+x,clientY:R.top+y,button:0,buttons:t==='pointerup'?0:1,bubbles:true,pointerId:1};(t==='pointerdown'?cv:window).dispatchEvent(new PointerEvent(t,o));};
    d.OBRA.grosor.value=10;d.OBRA.pincel.value=5;/* (se busca en la pantalla un punto que caiga en una pared —OBRA.bajo— y desde ahí va el trazo: fuera de una pared, arrastrar gira la vista) */let ini=null;for(let y=140;y<=660&&!ini;y+=40)for(let x=120;x<=860&&!ini;x+=40)if(d.OBRA.bajo({clientX:R.left+x,clientY:R.top+y,target:cv}))ini=[x,y];if(ini){const [x0,y0]=ini;for(const dy of [0,30,60]){E('pointerdown',x0,y0+dy);for(let x=x0;x<=x0+260;x+=10){E('pointermove',x,y0+dy);${W(8)}}E('pointerup',x0+260,y0+dy);}}${W(400)}const n=d.obra.n;await d.OBRA.listo();${W(2500)}return JSON.stringify({n,obra:!!d.obra})})()`,{tiempo:120000}));
    if(!(C.n>0))falla('el trazo adentro de mi departamento no dejó píxeles',C);if(C.obra)falla('la obra no se cerró con Listo',C);}}}
 finally{await p.evaluar(`(async()=>{const d=window.__demo;try{await d.soltarMios?.();}catch{}const k=Object.keys(d.duenos||{}).find(k=>d.duenos[k]===${JSON.stringify(U)});if(k)await d.dejarPropiedad(k);return 1})()`,{tiempo:60000}).catch(()=>{});}
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`mi edificio · se entregó ${A.k||'—'} («${A.letrero||'—'}») · armado sólo el lote ${A.armados?.join(',')??'—'} · ${A.conLosa??'—'} de ${A.pisos??'—'} pisos con losa · ${A.adentro??'—'} paredes de adentro para pintar · puerta abierta · la obra: ${B.obra?.p??'—'} paredes, trazo ${C.n??'—'} px`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
