// LAS TECLAS DEL JUEGO, SIN ERRORES (2026-11-28): la vista del juego se partió en módulos (views/demo/*.js, con harness/cortar-bloque.mjs) y
// un corte dejó la linterna leyendo un nombre tapado —un error que sólo salía al apretar L, y que ninguna prueba apretaba—. Ésta recorre, en el
// navegador sin ventana (con el servidor en 5181), lo que se maneja con el teclado y falla si la página da CUALQUIER error:
//  · V: el dron despega (la cámara sube) y vuelve a aterrizar;      · N: anochece (cambia el color de la niebla) y amanece;
//  · L: la linterna se prende y se apaga;                            · K: ya nada —las capas están en el inspector—;  · G: el menú de gráficos;
//  · P: el modo pintar se prende y se apaga;                         · comprar un carro del concesionario: queda como propio.
// Uso: node harness/pruebas/validar-teclas.mjs
import {abrirNavegador} from './navegador.mjs';
const fallas=[],nav=await abrirNavegador({ancho:1280,alto:720});let r={};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=prueba-teclas');
 await p.evaluar(`(async()=>{window.__e=[];window.addEventListener('error',e=>window.__e.push(String(e.error?.stack||e.message).split('\\n').slice(0,2).join(' ')));window.addEventListener('unhandledrejection',e=>window.__e.push(String(e.reason?.stack||e.reason).split('\\n').slice(0,2).join(' ')));
  for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:150000});
 const W=ms=>`await new Promise(r=>setTimeout(r,${ms}));`;
 r=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,out={errores:{}};const tecla=c=>{window.dispatchEvent(new KeyboardEvent('keydown',{code:c}));window.dispatchEvent(new KeyboardEvent('keyup',{code:c}));};
  const paso=async(k,f)=>{window.__e.length=0;await f();out.errores[k]=[...window.__e];};
  await paso('dron',async()=>{const y0=d.camera.position.y;tecla('KeyV');${W(2500)}out.sube=+(d.camera.position.y-y0).toFixed(1);tecla('KeyV');${W(2500)}out.aterriza=+(d.camera.position.y-y0).toFixed(1);});
  await paso('noche',async()=>{const f0=d.scene.fog.color.getHexString();tecla('KeyN');${W(2500)}out.noche=f0!==d.scene.fog.color.getHexString();tecla('KeyN');${W(1500)}});
  await paso('linterna',async()=>{tecla('KeyL');${W(700)}out.linterna=d.linterna;tecla('KeyL');${W(300)}out.linternaFuera=d.linterna;});
  // (K ya no abre nada en el juego —2026-12-11: el panel de las capas, el rendimiento y los pisos están en el inspector del harness—)
  await paso('capas',async()=>{tecla('KeyK');${W(500)}out.capas=!document.querySelector('.panel-capas,.rinde,.ver-piso,#inspector');tecla('KeyK');${W(200)}});
  await paso('graficos',async()=>{tecla('KeyG');${W(300)}out.graficos=!!document.querySelector('.graf');tecla('KeyG');${W(200)}out.graficosFuera=!document.querySelector('.graf');});
  await paso('pintar',async()=>{tecla('KeyP');${W(400)}out.pintar=d.pintando;tecla('KeyP');${W(300)}out.pintarFuera=!d.pintando;});
  await paso('carro',async()=>{const x=d.exhibidos[0];if(!x){out.carro=null;return;}
   /* (2026-12-07: desde el 2026-12-06 la compra la hace el servidor —le toca una placa, se paga con el saldo— con el modelo y el color del
      configurador; queda propio si el servidor dio placa y el carro está entre misCarros. El jugador es de prueba —prueba-teclas—: al final
      devuelve lo que compró y no gasta placas de la ciudad ni llega al límite de 2) */
   d.abrirCarro(x);${W(200)}const r=await d.comprarCarro({ref:x.ref,color:x.colorId});${W(400)}
   out.carro=!!(r?.ok&&d.carroSel?.comprado?.placa&&(d.misCarros||[]).some(c=>c.placa===r.placa));if(!out.carro)out.razonCarro=r?.razon||d.carroSel?.error||'sin respuesta';
   for(const c of d.misCarros||[])await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'soltarCarro',ciudad:'1|3',usuario:'prueba-teclas',placa:c.placa})});
   document.querySelector('.ficha-carro .botones button:last-child')?.click();});
  return JSON.stringify(out)})()`,{tiempo:120000}));
 r.consola=p.errores.slice(0,5);
}finally{await nav.cerrar();}
for(const [k,es] of Object.entries(r.errores||{}))for(const e of es)fallas.push(`${k}: la página dio un error — ${e.slice(0,220)}`);
for(const e of r.consola||[])if(!fallas.some(f=>f.includes(e.slice(0,40))))fallas.push(`la consola dio un error — ${e.slice(0,220)}`);
if(!(r.sube>5))fallas.push(`V no despega el dron (la cámara subió ${r.sube} m)`);if(Math.abs(r.aterriza)>1)fallas.push(`la segunda V no aterriza (la cámara quedó ${r.aterriza} m arriba)`);
if(!r.noche)fallas.push('N no cambia la luz');if(!r.linterna||r.linternaFuera)fallas.push('L no prende y apaga la linterna');if(!r.capas)fallas.push('el juego todavía trae herramientas del inspector (las capas, el rendimiento o los pisos)');
if(!r.graficos||!r.graficosFuera)fallas.push('G no abre y cierra el menú de gráficos');if(!r.pintar||!r.pintarFuera)fallas.push('P no prende y apaga el modo pintar');if(r.carro===false)fallas.push('comprar un carro no lo deja como propio'+(r.razonCarro?' ('+r.razonCarro+')':''));
console.log(`teclas · dron sube ${r.sube} m y aterriza · noche ${r.noche?'sí':'no'} · linterna ${r.linterna?'sí':'no'} · sin inspector ${r.capas?'sí':'no'} · gráficos ${r.graficos?'sí':'no'} · pintar ${r.pintar?'sí':'no'} · carro ${r.carro==null?'sin salón':r.carro?'comprado':'no'}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);
process.exitCode=fallas.length?1:0;
