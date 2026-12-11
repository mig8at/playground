// EL INSPECTOR (2026-12-11, harness/inspector/inspector.js): lo de mirar y medir la ciudad salió del juego. Con ?inspector en la dirección,
// el servidor de desarrollo lo pone encima del juego (vite.config.js); sin él, no está. Mide:
//  · sin ?inspector: ni el inspector ni lo que tenía el juego antes —el rendimiento (.rinde), «Ver por dentro» (.ver-piso), las capas (.panel-capas)—;
//  · con ?inspector: el rendimiento —cuadros por segundo con número—; «Ver por dentro» con Todo y un botón por piso (pisosMax); las capas en
//    árbol, y quitar «edificios» en el panel apaga sus mallas y ponerla las vuelve a prender; los portales se prenden; Alt+I lo esconde.
// Uso: node harness/pruebas/validar-inspector.mjs
import {abrirNavegador} from './navegador.mjs';
const fallas=[],W=ms=>`await new Promise(r=>setTimeout(r,${ms}));`,BASE='http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-inspector';
const listo=`(async()=>{for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));${W(2500)}return 1;})()`;
const nav=await abrirNavegador({ancho:1400,alto:860});const r={};
try{let p=await nav.abrir(BASE);await p.evaluar(listo,{tiempo:150000});
 r.sin=JSON.parse(await p.evaluar(`JSON.stringify({inspector:!!document.querySelector('#inspector'),viejos:[...document.querySelectorAll('.rinde,.ver-piso,.panel-capas')].map(e=>e.className)})`));
 p=await nav.abrir(BASE+'&inspector=1');await p.evaluar(listo,{tiempo:150000});
 r.con=JSON.parse(await p.evaluar(`(async()=>{for(let i=0;i<40&&!document.querySelector('#inspector');i++)${W(250)}const I=document.querySelector('#inspector'),o={hay:!!I};if(!I)return JSON.stringify(o);${W(1500)}
  o.fps=I.querySelector('.fps')?.textContent||'';o.pisos=[...I.querySelectorAll('.ver button')].map(b=>b.textContent);o.pisosMax=__demo.pisosMax;
  // (las capas: se abre la sección, se quita «Edificios» y se cuenta lo que queda a la vista de esa capa)
  I.querySelector('[data-s=capas] h3').click();${W(300)}const filas=[...I.querySelectorAll('[data-s=capas] li')];o.filas=filas.length;
  const vis=()=>{let n=0;__demo.scene.traverse(x=>{if(!(x.isMesh||x.isInstancedMesh||x.isBatchedMesh))return;let p=x,ok=true;for(;p;p=p.parent)if(!p.visible){ok=false;break;}if(!ok)return;for(let q=x;q;q=q.parent){const c=q.userData?.capa;if(c){if(c==='edificios'||c.startsWith('edificios:'))n++;break;}}});return n;};
  const fila=filas.find(li=>/Edificios/i.test(li.textContent)&&!li.classList.contains('sub')),cb=fila?.querySelector('input');o.antes=vis();
  if(cb){cb.click();${W(400)}o.quitada=vis();I.querySelector('[data-s=capas] li input')&&[...I.querySelectorAll('[data-s=capas] li')].find(li=>/Edificios/i.test(li.textContent)&&!li.classList.contains('sub'))?.querySelector('input').click();${W(400)}o.puesta=vis();}
  // (los portales y Alt+I)
  const bp=I.querySelector('.portales');bp.click();${W(200)}o.portales=bp.classList.contains('on');bp.click();
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyI',altKey:true,bubbles:true}));${W(100)}o.escondido=I.style.display==='none';
  return JSON.stringify(o);})()`,{tiempo:60000}));
 r.errores=p.errores;}
catch(e){fallas.push('la prueba no terminó: '+String(e.message||e).split('\n')[0]);}finally{await nav.cerrar();}
const S=r.sin||{},C=r.con||{};
if(S.inspector)fallas.push('sin ?inspector, el inspector igual aparece');if(S.viejos?.length)fallas.push(`el juego todavía trae herramientas del inspector: ${S.viejos.join(', ')}`);
if(!C.hay)fallas.push('con ?inspector, el inspector no aparece');else{
 if(!/^\d+ cuadros\/s$/.test(C.fps))fallas.push(`el inspector no dice los cuadros por segundo («${C.fps}»)`);
 if(C.pisos?.[0]!=='Todo'||C.pisos.length!==(C.pisosMax||1)+1)fallas.push(`«Ver por dentro» no tiene Todo y un botón por piso (${C.pisos?.join(' ')} · ${C.pisosMax} pisos)`);
 if(!(C.filas>3))fallas.push(`las capas no salen en el inspector (${C.filas} filas)`);
 if(!(C.antes>0)||C.quitada!==0||C.puesta!==C.antes)fallas.push(`quitar y poner «Edificios» desde el inspector no apaga y prende sus mallas (${C.antes} → ${C.quitada} → ${C.puesta})`);
 if(!C.portales)fallas.push('los portales no se prenden');if(!C.escondido)fallas.push('Alt+I no esconde el inspector');}
for(const e of r.errores||[])fallas.push('error de la página: '+e);
console.log(`inspector · sin ?inspector: ${S.inspector?'aparece':'no aparece'}, ${S.viejos?.length??'—'} herramientas viejas · con ?inspector: «${C.fps||'—'}», pisos ${C.pisos?.join(' ')||'—'}, ${C.filas??'—'} capas, edificios ${C.antes??'—'} → ${C.quitada??'—'} → ${C.puesta??'—'} mallas`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log("  "+f);process.exit(fallas.length?1:0);
