// La entrada de mycity (2026-11-22, src/views/InicioView.vue; Miguel: «al entrar seleccionamos un país —Colombia— y luego
// una ciudad —Bogotá— y ahí muestra el mapa para caminar»), en el navegador sin ventana (con el servidor en 5181):
//  · cada pantalla —el título, el personaje, el país, la ciudad— abre sin errores en la página;
//  · «Entrar» lleva al personaje (2026-12-06): el limpio está en la lista, pintar sobre el 3D lo marca como pintado y «Aceptar» guarda el
//    bloque en el servidor y lleva a los países;
//  · el país y la ciudad dicen cuánta gente hay conectada (2026-12-06);
//  · la ciudad lleva a comprar (2026-12-06): el apartamento de entrada es suyo y gratis, hay sugerencias con precio y los carros de los
//    concesionarios; comprar el más barato lo cobra de la billetera, y «Entrar a la ciudad» lleva a /ciudad?lugar=<ciudad>;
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
 if(!await clic('.tarjeta.ciudad'))fallas.push('no hay ciudad para elegir');
 // (comprar: el apartamento de entrada, las sugerencias, los carros; se compra el más barato y se entra)
 const co=await P.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<240&&!(window.__compras&&window.__compras.listo.value);i++)await W(500);const C=window.__compras;if(!C?.listo.value)return null;
  const antes=C.billetera.value,x=[...C.carros.value].sort((a,b)=>a.precio-b.precio).find(c=>!c.mio);if(x)C.comprarCarro(x);await W(200);
  const r={url:location.search,mia:C.mia.value&&{id:C.mia.value.id,nombre:C.mia.value.nombre},sugeridas:C.sugeridas.value.map(p=>p.clase+' '+p.precio),carros:C.carros.value.length,antes,despues:C.billetera.value,precio:x?.precio||0,mio:x?C.carros.value.find(c=>c.id===x.id)?.mio:null};
  document.querySelector('.pie .cta').click();return r;})()`,{tiempo:180000});
 if(!co)fallas.push('el paso de comprar no abrió');else{med.push(`comprar: tu apartamento ${co.mia?.nombre||'—'} · sugeridas ${co.sugeridas.join(', ')} · ${co.carros} carros · billetera ${co.antes} → ${co.despues}`);
  if(!co.url.includes('paso=compras'))fallas.push('la ciudad no llevó a comprar: '+co.url);if(!co.mia)fallas.push('no se entregó el apartamento de entrada');if(!co.sugeridas.length)fallas.push('no hay sugerencias para mudarse');
  if(co.carros&&(co.despues!==co.antes-co.precio||!co.mio))fallas.push('comprar el carro no lo cobró o no quedó suyo');
  if(co.mia)await fetch(`${base}/api/pintura`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'dejar',ciudad:claveCiudad(ciudad.semilla,ciudad.tamano),usuario:U,propiedad:co.mia.id})}).catch(()=>null);/* (se devuelve: no gasta departamentos) */}
 let d=null;for(let k=0;k<60&&!d;k++){await espera(2000);try{d=await P.evaluar(`(()=>{const d=window.__demo;return d?.world&&d.tiempos?.total?{url:location.pathname+location.search,semilla:d.plan?.seed,total:d.tiempos.total,donde:document.querySelector('.where small')?.textContent||''}:null;})()`);}catch{}}
 if(!d)fallas.push('la ciudad no arrancó');else{med.push(`ciudad: ${d.url} · semilla ${d.semilla} · lista en ${(d.total/1000).toFixed(1)} s · «${d.donde.split('·')[0].trim()}»`);
  if(!d.url.startsWith(`/ciudad?lugar=${ciudad.id}`))fallas.push('la ciudad no abre su lugar: '+d.url);
  if(d.semilla!==ciudad.semilla)fallas.push(`la ciudad no usa la semilla de ${ciudad.nombre}: ${d.semilla}`);
  if(!d.donde.includes(`${ciudad.nombre}, ${pais.nombre}`))fallas.push('la ciudad no dice dónde se está: '+d.donde);}
 for(const x of errores(P).slice(0,3))fallas.push('error en la página: '+String(x).slice(0,160));}
catch(err){fallas.push('el validador se cortó: '+String(err?.message||err).slice(0,200));}
finally{console.log(`entrada · el título, el personaje, el país y la ciudad con su gente, comprar y entrar a caminarla`);for(const m of med)console.log('  '+m);console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);await N.cerrar();process.exit(0);}
