// EL JUGADOR DE LOS RECORRIDOS (2026-12-11, Miguel: «en una carpeta aparte, algo parecido al harness para hacer pruebas» —jugar como un
// usuario—). Sobre una página del navegador de las pruebas (harness/pruebas/navegador.mjs), las acciones de una persona con el ratón y el
// teclado DE VERDAD —el protocolo de DevTools: Input.dispatchMouseEvent / dispatchKeyEvent, eventos que el navegador da por del usuario—, no
// eventos armados a mano como en las pruebas. Lo único que no se hace a mano es caminar hasta un lugar: irA() pone al jugador ahí con los
// ganchos del juego (window.__demo), como si hubiera caminado.
// Cada acción se agrupa en un PASO: paso(título, fn) la corre con su tiempo, saca una foto al terminar y, si falla, anota el error con la
// foto y corta el recorrido (los pasos que siguen dependen de él).
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const TECLAS={Escape:[27,'Escape'],Enter:[13,'Enter'],ShiftLeft:[16,'Shift'],Space:[32,' '],BracketLeft:[219,'['],BracketRight:[221,']']};
const teclaDe=code=>TECLAS[code]||(/^Key([A-Z])$/.test(code)?[code.charCodeAt(3),code[3].toLowerCase()]:/^Digit(\d)$/.test(code)?[48+ +code[5],code[5]]:[0,code]);
export const espera=ms=>new Promise(r=>setTimeout(r,ms));

export function crearJugador(p,{base,usuario,carpeta,ancho,alto,lento=0}){
 const pasos=[];let n=0;mkdirSync(carpeta,{recursive:true});
 const ver=(expr,o)=>p.evaluar(expr,o);
 const json=async expr=>JSON.parse(await ver(`(async()=>JSON.stringify(await (async()=>{${expr}})()))()`));
 // (hasta que la expresión dé algo verdadero; si no llega a tiempo, falla con lo que se esperaba)
 async function esperar(expr,{ms=15000,que=expr}={}){const t=Date.now();for(;;){const v=await ver(`(()=>{try{return !!(${expr});}catch{return false;}})()`);if(v)return true;if(Date.now()-t>ms)throw Error(`no pasó a tiempo (${ms/1000} s): ${que}`);await espera(150);}}
 // EL RATÓN
 const raton=(type,x,y,o={})=>p.cdp('Input.dispatchMouseEvent',{type,x,y,button:o.button??'left',buttons:o.buttons??(type==='mouseReleased'?0:1),clickCount:o.clickCount??1,modifiers:o.modifiers||0,...(o.delta?{deltaX:0,deltaY:o.delta}:{})});
 async function clicEn(x,y,o={}){await raton('mouseMoved',x,y,{buttons:0});await raton('mousePressed',x,y,o);await raton('mouseReleased',x,y,o);await espera(80+lento);}
 // (dónde está en la pantalla un elemento: un selector CSS, o {texto} —el botón, enlace o elemento que lo contiene—)
 async function dondeEsta(que){const q=JSON.stringify(que);return json(`const Q=${q};let el=null;
   if(typeof Q==='string')el=document.querySelector(Q);else{const L=[...document.querySelectorAll(Q.en||'button,a,[role=button]')].filter(e=>e.offsetParent!==null);el=L.find(e=>e.textContent.replace(/\\s+/g,' ').trim()===Q.texto)||L.find(e=>e.textContent.replace(/\\s+/g,' ').includes(Q.texto));}
   if(!el)return null;el.scrollIntoView?.({block:'center'});const r=el.getBoundingClientRect();return r.width&&r.height?{x:r.left+r.width/2,y:r.top+r.height/2,deshabilitado:!!el.disabled}:null;`);}
 async function clic(que){const d=await dondeEsta(que);if(!d)throw Error(`no está en la pantalla: ${JSON.stringify(que)}`);if(d.deshabilitado)throw Error(`está deshabilitado: ${JSON.stringify(que)}`);await clicEn(d.x,d.y);}
 // (un trazo: apretar en el primero, moverse por los demás —de a poco, como una mano— y soltar en el último)
 async function arrastrar(puntos,{pasosEntre=6}={}){const [a,...resto]=puntos;await raton('mouseMoved',a.x,a.y,{buttons:0});await raton('mousePressed',a.x,a.y);let ant=a;
  for(const b of resto){for(let k=1;k<=pasosEntre;k++){const x=ant.x+(b.x-ant.x)*k/pasosEntre,y=ant.y+(b.y-ant.y)*k/pasosEntre;await raton('mouseMoved',x,y);await espera(12);}ant=b;}
  await raton('mouseReleased',ant.x,ant.y);await espera(150+lento);}
 const rueda=async(x,y,delta)=>{await p.cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:delta});await espera(60);};
 // EL TECLADO
 const tecla1=(type,code)=>{const [vk,key]=teclaDe(code);return p.cdp('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,...(type==='keyDown'&&key.length===1?{text:key}:{})});};
 async function tecla(code){await tecla1('keyDown',code);await espera(40);await tecla1('keyUp',code);await espera(80+lento);}
 const mantener=code=>tecla1('keyDown',code),soltar=code=>tecla1('keyUp',code);
 async function sostener(code,ms){await mantener(code);await espera(ms);await soltar(code);}
 // LO QUE SE VE
 async function foto(nombre){const f=join(carpeta,`${String(++n).padStart(2,'0')}-${nombre.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').toLowerCase().slice(0,50)}.png`);writeFileSync(f,Buffer.from(await p.captura(),'base64'));return f;}
 const texto=async sel=>ver(`document.querySelector(${JSON.stringify(sel)})?.innerText?.replace(/\\s+/g,' ').trim()??null`);
 // ENTRAR: la ciudad como la abre una persona (Bogotá), con su nombre; sin el cartel de «Clic para pasear» —el recorrido no bloquea el ratón—
 async function entrar({ciudad=null}={}){/* (sin ciudad, por su nombre como la abre la entrada: /colombia/bogota —src/router.js—) */const url=ciudad?`${base}/ciudad${ciudad}&usuario=${encodeURIComponent(usuario)}`:`${base}/colombia/bogota?usuario=${encodeURIComponent(usuario)}`;await ver(`location.href=${JSON.stringify(url)};1`).catch(()=>{});await espera(500);
  await esperar('window.__demo&&window.__demo.recuadro',{ms:150000,que:'que la ciudad termine de cargar'});await espera(1500);await ver(`document.querySelector('.start')?.style.setProperty('display','none');1`);}
 // IR A: lo único que no se camina —ganchos del juego—: el jugador en (x, z), mirando hacia (hx, hz)
 async function irA({x,z,mira,pies=0,cabeceo=.05}){await ver(`(async()=>{const d=window.__demo;d.player.x=${x};d.player.z=${z};d.player.feet=${pies};await new Promise(r=>setTimeout(r,400));
   d.euler.set(${cabeceo},Math.atan2(-(${mira.x}-d.player.x),-(${mira.z}-d.player.z)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await new Promise(r=>setTimeout(r,600));return 1;})()`);}
 // EL PASO
 async function paso(titulo,fn){const t=Date.now(),P={titulo,ok:false};pasos.push(P);
  try{P.dato=await fn();P.ok=true;}catch(e){P.error=String(e?.message||e).split('\n')[0];}
  P.ms=Date.now()-t;try{P.foto=await foto(titulo);}catch{}const err=p.errores.splice(0);if(err.length)P.consola=[...new Set(err)].slice(0,5);
  if(!P.ok)throw Object.assign(Error(P.error),{paso:titulo});return P.dato;}
 return {usuario,base,ancho,alto,pasos,paso,ver,json,esperar,clic,clicEn,dondeEsta,arrastrar,rueda,tecla,mantener,soltar,sostener,foto,texto,entrar,irA,espera};}
