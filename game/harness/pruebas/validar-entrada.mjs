// La entrada de mycity (2026-11-22, src/views/InicioView.vue; Miguel: «al entrar seleccionamos un país —Colombia— y luego
// una ciudad —Bogotá— y ahí muestra el mapa para caminar»), en el navegador sin ventana (con el servidor en 5181):
//  · cada pantalla —el título, el personaje, el país, la ciudad— abre sin errores en la página;
//  · «Entrar» lleva al personaje (2026-12-06): el limpio está en la lista, pintar sobre el 3D lo marca como pintado y «Aceptar» guarda el
//    bloque en el servidor y lleva a los países;
//  · el país y la ciudad dicen cuánta gente hay conectada (2026-12-06);
//  · la ciudad lleva a /<país>/<ciudad> —/colombia/bogota, desde el 2026-12-12; antes /ciudad?lugar=<ciudad>— (carro y casa se compran adentro: en la puerta y en el concesionario);
//  · la dirección lleva el lugar del personaje (?x=&y=&z=&r=) y al recargar aparece ahí (2026-12-12);
//  · la ciudad arma su mundo con la semilla de ese lugar (engine/lugares.js) y dice dónde se está («Bogotá, Colombia»).
// Uso: node harness/pruebas/validar-entrada.mjs
import {abrirNavegador} from './navegador.mjs';
import {PAISES} from '../../src/engine/lugares.js';
import {claveCiudad} from '../../src/engine/grafiti.js';
const fallas=[],med=[],base='http://localhost:5181',U='prueba-entrada',espera=ms=>new Promise(r=>setTimeout(r,ms));
const N=await abrirNavegador();
const errores=P=>(typeof P.errores==='function'?P.errores():P.errores)||[];
try{
 for(const p of ['titulo','personaje','pais','ciudad']){const P=await N.abrir(`${base}/?paso=${p}&usuario=${U}`);await espera(p==='personaje'?2500:1500);
  if(!await P.evaluar(`!!document.querySelector('.inicio section')`))fallas.push(`la pantalla «${p}» no se dibuja`);
  for(const x of errores(P).slice(0,2))fallas.push(`error en «${p}»: `+String(x).slice(0,160));}
 const pais=PAISES[0],ciudad=pais.ciudades[0];
 const P=await N.abrir(`${base}/?usuario=${U}`);await espera(1200);
 const clic=sel=>P.evaluar(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
 if(!await clic('.titulo .cta'))fallas.push('el título no tiene «Entrar»');
 // (el personaje: el limpio, una franja pintada sobre el 3D y Aceptar)
 const pj=await P.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<40&&!window.__personaje;i++)await W(250);await W(600);const X=window.__personaje;if(!X)return null;
  const ids=X.lista.value.map(p=>p.id);X.elegido.value=ids.indexOf('limpio');await W(200);const cv=document.querySelector('.grande canvas'),r=cv.getBoundingClientRect();
  const ev=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{clientX:r.left+x*r.width,clientY:r.top+y*r.height,pointerId:1,bubbles:true}));
  X.malla.rotation.set(0,0,0);X.malla.updateMatrixWorld();ev('pointerdown',.42,.68);for(let k=0;k<8;k++)ev('pointermove',.42+k*.02,.68);ev('pointerup',.58,.68);await W(200);
  const pintado=!!document.querySelector('.cual .marca');document.querySelector('.caja .cta').click();for(let i=0;i<40&&!document.querySelector('.tarjeta');i++)await W(250);
  return {ids,pintado,pais:!!document.querySelector('.tarjeta')};})()`,{tiempo:60000});
 if(!pj)fallas.push('la pantalla del personaje no abrió');else{med.push(`personaje: ${pj.ids.length} para elegir (${pj.ids.slice(0,3).join(', ')}…) · pintado sobre el 3D: ${pj.pintado?'sí':'no'}`);
  if(!pj.ids.includes('limpio'))fallas.push('el limpio no está en la lista');if(!pj.pintado)fallas.push('pintar sobre el 3D no marcó el personaje como pintado');if(!pj.pais)fallas.push('«Aceptar» no llevó a los países');}
 const cubo=await fetch(`${base}/api/pintura`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'cubos',ciudad:'1|3',usuario:U,usuarios:[U]})}).then(r=>r.json()).catch(()=>null);
 if(!cubo?.cubos?.[U])fallas.push('«Aceptar» no guardó el bloque en el servidor');await espera(400);
 const paises=await P.evaluar(`[...document.querySelectorAll('.tarjeta b')].map(b=>b.textContent.trim())`);
 if(!paises.includes(pais.nombre))fallas.push(`los países no ofrecen ${pais.nombre}: `+JSON.stringify(paises));
 if(!await clic('.tarjeta'))fallas.push('no hay país para elegir');await espera(400);
 const ciudades=await P.evaluar(`[...document.querySelectorAll('.tarjeta.ciudad b')].map(b=>b.textContent.trim())`);
 if(!ciudades.includes(ciudad.nombre))fallas.push(`${pais.nombre} no ofrece ${ciudad.nombre}: `+JSON.stringify(ciudades));
 med.push(`${paises.length} país(es): ${paises.join(', ')} · ${pais.nombre}: ${ciudades.join(', ')}`);
 // (la gente conectada: un jugador de prueba mandando su punto en la ciudad)
 const punto=()=>fetch(`${base}/api/pintura`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'presencia',ciudad:claveCiudad(ciudad.semilla,ciudad.tamano),usuario:'prueba-entrada-otro',x:0,y:0,z:0,yaw:0})}).catch(()=>null);
 await punto();const vivo=setInterval(punto,1000);
 const gente=await P.evaluar(`(async()=>{for(let i=0;i<40;i++){const g=[...document.querySelectorAll('.tarjeta.ciudad .gente')].map(e=>e.textContent.trim());if(g.length&&!/^Nadie/.test(g[0]))return g[0];await new Promise(r=>setTimeout(r,500));}return document.querySelector('.tarjeta.ciudad .gente')?.textContent||null;})()`,{tiempo:30000});
 clearInterval(vivo);med.push(`gente en ${ciudad.nombre}: «${gente}»`);if(!gente||!/\d+ persona/.test(gente))fallas.push('la ciudad no dice la gente conectada: '+gente);
 // (LA CIUDAD PREPARADA EN LA ENTRADA —2026-12-12, lib/precarga.js—: se espera a que la entrada la arme, como quien se demora eligiendo, y
 //  la ciudad tiene que tomar lo armado —__demo.tiempos.armadoEnLaEntrada— y estar lista enseguida)
 const pre=JSON.parse(await P.evaluar(`(async()=>{for(let i=0;i<300&&!performance.getEntriesByName('mycity:precarga').length;i++)await new Promise(r=>setTimeout(r,100));const m=performance.getEntriesByName('mycity:precarga')[0];return JSON.stringify(m?m.detail:null);})()`,{tiempo:60000}));
 if(!pre)fallas.push('la entrada no preparó la ciudad');else med.push(`la entrada preparó la ciudad: armada a los ${(pre.armada/1000).toFixed(1)} s (${Object.entries(pre.pasos||{}).map(([k,v])=>k+' '+v).join(', ')} ms)`);
 if(!await clic('.tarjeta.ciudad'))fallas.push('no hay ciudad para elegir');
 let d=null;for(let k=0;k<60&&!d;k++){await espera(2000);try{d=await P.evaluar(`(()=>{const d=window.__demo;return d?.world&&d.tiempos?.total?{armada:!!d.tiempos.armadoEnLaEntrada,url:location.pathname+location.search,semilla:d.plan?.seed,total:d.tiempos.total,donde:document.querySelector('.where small')?.textContent||''}:null;})()`);}catch{}}
 if(!d)fallas.push('la ciudad no arrancó');else{med.push(`ciudad: ${d.url} · semilla ${d.semilla} · lista en ${(d.total/1000).toFixed(1)} s${d.armada?' (armada en la entrada)':''} · «${d.donde.split('·')[0].trim()}»`);
  if(pre&&!d.armada)fallas.push('la ciudad no tomó lo que armó la entrada');
  if(!d.url.startsWith(`/${pais.id}/${ciudad.id}`))fallas.push('la ciudad no abre su lugar: '+d.url);
  if(d.semilla!==ciudad.semilla)fallas.push(`la ciudad no usa la semilla de ${ciudad.nombre}: ${d.semilla}`);
  if(!d.donde.includes(`${ciudad.nombre}, ${pais.nombre}`))fallas.push('la ciudad no dice dónde se está: '+d.donde);
  // (EL LUGAR EN LA DIRECCIÓN —2026-12-12, Miguel: «/colombia/bogota?x=34&y=657&z=45… así, si recargo, está en el lugar»—: al moverse, la
  //  dirección lleva x, y, z y r; al recargar, el personaje aparece ahí y no en el andén de siempre)
  const pos=`JSON.stringify({x:+__demo.player.x.toFixed(1),y:+__demo.player.z.toFixed(1),q:Object.fromEntries(new URLSearchParams(location.search))})`;
  await P.evaluar(`(()=>{__demo.player.x+=6;__demo.player.z-=5;return 1;})()`);let a=null;for(let k=0;k<20;k++){await espera(500);a=JSON.parse(await P.evaluar(pos));if(+a.q.x===a.x&&+a.q.y===a.y)break;}/* (la dirección se escribe cada segundo: con la máquina ocupada, tarda más) */
  if(+a.q.x!==a.x||+a.q.y!==a.y||a.q.z==null||a.q.r==null)fallas.push('la dirección no lleva el lugar del personaje: '+JSON.stringify(a));
  await P.evaluar('location.reload(),1');let b=null;for(let k=0;k<60&&!b;k++){await espera(1000);try{const t=await P.evaluar(`window.__demo?.world&&__demo.tiempos?.total?${pos}:null`);b=t&&JSON.parse(t);}catch{}}
  if(!b)fallas.push('la ciudad no volvió a arrancar al recargar');else{med.push(`lugar en la dirección: ?x=${a.q.x}&y=${a.q.y}&z=${a.q.z}&r=${a.q.r} · al recargar, en (${b.x}, ${b.y})`);
   if(!(Math.hypot(b.x-a.x,b.y-a.y)<=.2))fallas.push(`al recargar no aparece donde estaba: (${b.x}, ${b.y}) en vez de (${a.x}, ${a.y})`);}}
 for(const x of errores(P).slice(0,3))fallas.push('error en la página: '+String(x).slice(0,160));}
catch(err){fallas.push('el validador se cortó: '+String(err?.message||err).slice(0,200));}
finally{console.log(`entrada · el título, el personaje, el país y la ciudad con su gente, y entrar a caminarla`);for(const m of med)console.log('  '+m);console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);await N.cerrar();process.exit(0);}
