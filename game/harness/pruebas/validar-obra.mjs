// LA OBRA: PINTAR UNA CASA Y UN EDIFICIO SOBRE EL 3D (2026-11-28, Miguel: «que la misma persona pinte sobre el 3D… que vaya viendo cómo va
// quedando la casa»; views/demo/obra.js). En el navegador sin ventana (con el servidor en 5181), en la ciudad de siempre —EL CASCARÓN—:
//  · una casa con terraza: de la pregunta, «Sí, pintar» la deja sola con el panel de la obra —sin el plano 2D—, con TODAS sus paredes (y su
//    techo y su terraza entre ellas); un trazo con el puntero sobre una fachada pinta; el balde sobre el techo lo llena; deshacer y rehacer;
//    la rueda acerca; NO hay «Ver en plano» ni editor 2D (2026-12-10, Miguel: «elimínalo todo»); «Listo» guarda y vuelve a caminar; al
//    reabrirla, lo pintado está;
//  · LA PALETA DEL MURAL Y LAS FIGURAS (2026-12-10, Miguel: «que cada quien cree su propia paleta… el hexadecimal… y figuras: el cuadrado,
//    el círculo y el triángulo, con su tamaño»): en el panel, «+ Color», el hexadecimal #123abc y «Agregar a mi paleta» suman un color;
//    con él y la punta en círculo de 9 se pinta un trazo; el círculo tapa menos que el cuadrado y el triángulo menos que el círculo; cambiar
//    el color repinta lo hecho; quitar uno pintado no se deja; al guardar y reabrir, la paleta y lo pintado con ella siguen;
//  · LA FIGURA QUE SE MUEVE (2026-12-10, «que se puedan mover y redimensionar las figuras sobre la pared»): con la herramienta Figura,
//    arrastrar dibuja un círculo que todavía no pinta; arrastrarlo por dentro lo mueve; tirar de una esquina lo agranda; Enter lo pinta;
//    un clic pone uno del tamaño de la punta y Esc lo descarta sin pintar ni salir de la obra;
//  · un edificio: abre con las mismas paredes que se pidieron —el lienzo sale del plano ENTERO: con el hueco coincidían 4 de 10— y se pinta;
//  · la página no da ningún error. No deja nada tomado (usuario de prueba, y suelta sus borradores).
// Uso: node harness/pruebas/validar-obra.mjs
import {abrirNavegador} from './navegador.mjs';
// (el gotero: lo que toma, a ΔE de lo que se ve como mucho; el aerosol: un trazo corto con la nube de 14 px deja menos que su mancha llena)
export const GOTERO_DE=25,AEROSOL_LLENO=1200;
const fallas=[],nav=await abrirNavegador({ancho:1280,alto:800});let r={};const W=ms=>`await new Promise(r=>setTimeout(r,${ms}));`;
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-obra');
 await p.evaluar(`(async()=>{window.__e=[];window.addEventListener('error',e=>window.__e.push(String(e.error?.stack||e.message).split('\\n').slice(0,2).join(' ')));window.addEventListener('unhandledrejection',e=>window.__e.push(String(e.reason?.stack||e.reason).split('\\n').slice(0,2).join(' ')));
  for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:150000});
 // (el puntero: E(tipo, x, y, botón) sobre el lienzo del juego; pant(l): dónde cae en la pantalla el medio de una lámina)
 const util=`const d=window.__demo,cv=document.querySelector('canvas'),R=cv.getBoundingClientRect(),E=(t,x,y,b=0)=>{const o={clientX:R.left+x,clientY:R.top+y,button:b,buttons:t==='pointerup'?0:1,bubbles:true,pointerId:1};(t==='pointerdown'?cv:window).dispatchEvent(new PointerEvent(t,o));},
  pant=l=>{d.camera.updateMatrixWorld();const v=l.malla.position.clone().project(d.camera);return [(v.x+1)/2*R.width,(1-v.y)/2*R.height,v.z];},trazo=async(x,y,dx)=>{E('pointerdown',x,y);for(let k=1;k<=10;k++){E('pointermove',x+dx*k/10,y);${W(12)}}E('pointerup',x+dx,y);${W(250)}};`;
 const abrir=`d.teclas.add('ShiftLeft');${W(800)}const m=d.mirado;d.abrirPregunta();d.teclas.delete('ShiftLeft');${W(400)}const ra=await d.aceptarPregunta();${W(3000)}`;
 const casa=`const CM=await import('/src/engine/casas-muros.js'),P=CM.paredesDeCasas(d.plan),i=[...new Set(P.filter(w=>w.plano&&w.parte==='terraza').map(w=>w.casa))][0],h=d.viviendas.houses[i],fx=Math.sin(h.ry||0),fz=Math.cos(h.ry||0);d.player.x=h.x+fx*13;d.player.z=h.z+fz*13;d.player.feet=h.y;${W(500)}d.euler.set(.05,Math.atan2(-(h.x-d.player.x),-(h.z-d.player.z)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);`;
 r.casa=JSON.parse(await p.evaluar(`(async()=>{${util}const o={};await d.soltarMios();${casa}${abrir}
  o.mira=m?.tipo;o.pedidas=ra?.paredes;o.obra=d.obra&&{paredes:d.obra.paredes};o.panel=!!document.querySelector('.obra');o.editor2d=!!document.querySelector('.herramientas');if(!d.obra)return JSON.stringify(o);
  const L=d.OBRA.en.laminas;o.acostadas=L.filter(l=>l.w.plano).map(l=>l.w.parte);
  // (un trazo sobre la fachada que mejor se ve de frente: la de más área en pantalla entre las paradas)
  const cam=d.camera.getWorldDirection(d.camera.position.clone()),de=L.filter(l=>!l.w.plano&&l.w.clase==='exterior').map(l=>({l,k:-(l.F.N[0]*cam.x+l.F.N[2]*cam.z)*l.w.ancho*l.w.alto})).sort((a,b)=>b.k-a.k)[0].l;
  d.OBRA.grosor.value=4;d.OBRA.pincel.value=3;let [x,y]=pant(de);const n0=d.obra.n;
  // (el medio puede caer en una ventana: se busca hacia abajo y a los lados un punto que se pueda pintar)
  let pt=null;for(const dy of [0,-30,30,-60,60])for(const dx of [0,-40,40,-80,80]){if(pt)break;if(d.OBRA.bajo({clientX:R.left+x+dx,clientY:R.top+y+dy}))pt=[x+dx,y+dy];}o.punto=!!pt;
  if(pt){await trazo(pt[0],pt[1],30);}o.trazo=d.obra.n-n0;d.OBRA.deshacer();${W(100)}o.trasDeshacer=d.obra.n-n0;d.OBRA.rehacer();${W(100)}o.trasRehacer=d.obra.n-n0;
  // (EL GOTERO DEL MUNDO —2026-11-28—: sobre la pared sin pintar toma el color que se ve y lo lleva a la paleta; y EL AEROSOL: un trazo deja
  // píxeles sueltos —menos que la mancha llena de su nube—)
  if(pt){let libre=null;for(const dy of [45,-45,80,-80,0,120,-120])for(const dx of [0,-50,50,-100,100,-150,150]){if(libre)break;const b=d.OBRA.bajo({clientX:R.left+pt[0]+dx,clientY:R.top+pt[1]+dy});if(b&&!d.OBRA.en.g.d[(b.l.parte.f0+b.f)*d.OBRA.en.Z.cols+b.l.parte.c0+b.c])libre=[pt[0]+dx,pt[1]+dy];}
   if(libre){const ev={clientX:R.left+libre[0],clientY:R.top+libre[1]},g=d.OBRA.gotear(ev,d.OBRA.bajo(ev));o.gotero={k:g.k,visto:g.visto,toma:d.OBRA.paleta.value[g.k],agregado:!!g.agregado,pincel:d.OBRA.pincel.value,herr:d.OBRA.herramienta.value};/* (toma: de la paleta del mural —2026-12-10: el color visto entra a la paleta—) */
    const na=d.obra.n;d.OBRA.herramienta.value='aerosol';d.OBRA.grosor.value=10;await trazo(libre[0],libre[1],30);o.aerosol=d.obra.n-na;d.OBRA.herramienta.value='lapiz';d.OBRA.grosor.value=4;}}
  // (el balde sobre el techo: se gira para verlo desde arriba —arrastrar con el botón derecho— y un clic en su medio)
  E('pointerdown',300,200,2);for(let k=1;k<=12;k++){E('pointermove',300,200+k*18,2);${W(12)}}E('pointerup',300,416,2);${W(500)}
  const te=L.find(l=>l.w.parte==='techo'),[tx,ty]=pant(te),n1=d.obra.n;d.OBRA.herramienta.value='balde';d.OBRA.pincel.value=7;E('pointerdown',tx,ty);E('pointerup',tx,ty);${W(300)}o.balde=d.obra.n-n1;o.techo=te.L.cols*te.L.rows;d.OBRA.herramienta.value='lapiz';
  // (la rueda acerca)
  const d0=d.OBRA.en.dist0;for(let k=0;k<6;k++){cv.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,clientX:R.left+tx,clientY:R.top+ty,bubbles:true,cancelable:true}));${W(20)}}o.rueda=+(d.orbitaDe().dist/d0).toFixed(2);
  // (sin plano 2D: ni el botón ni el editor —2026-12-10—)
  const n2=d.obra.n;o.sinPlano={boton:[...document.querySelectorAll('.obra button')].some(b=>/plano/i.test(b.textContent)),editor2d:!!document.querySelector('.herramientas'),verPlano:typeof d.OBRA.verPlano};
  // (la figura que se mueve —antes que la paleta: así no pinta encima de lo que ésa cuenta—)
  if(pt){const K=(code)=>{window.dispatchEvent(new KeyboardEvent('keydown',{code,key:code,bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{code,key:code,bubbles:true}));},arr=async(x0,y0,x1,y1)=>{E('pointerdown',x0,y0);for(let k=1;k<=8;k++){E('pointermove',x0+(x1-x0)*k/8,y0+(y1-y0)*k/8);${W(10)}}E('pointerup',x1,y1);${W(150)}};
    d.OBRA.herramienta.value='figura';d.OBRA.forma.value='circulo';d.OBRA.pincel.value=5;const n0=d.obra.n,c5=()=>{let n=0;for(const v of d.OBRA.en.g.d)if(v===5)n++;return n;},a5=c5(),o2=o.figura={};
    await arr(pt[0]-30,pt[1]-10,pt[0]+30,pt[1]+30);const F1=d.OBRA.figura;o2.creada=F1&&{w:F1.w,h:F1.h};o2.sinPintar=d.obra.n===n0;o2.panel=!!document.querySelector('.obra .figura b');
    if(F1){const [cx,cy]=d.OBRA.pantallaFigura(-1);await arr(cx,cy,cx+25,cy+10);const F2=d.OBRA.figura;o2.mueve=!!F2&&(F2.c0!==F1.c0||F2.f0!==F1.f0)&&F2.w===F1.w&&F2.h===F1.h;
     const [ex,ey]=d.OBRA.pantallaFigura(2);await arr(ex,ey,ex+25,ey+20);const F3=d.OBRA.figura;o2.agranda=!!F3&&F3.w>F2.w&&F3.h>F2.h&&F3.c0===F2.c0&&F3.f0===F2.f0;
     K('Enter');${W(200)}o2.pinta=c5()-a5;/* (los píxeles de su color: pintar encima de algo ya pintado no sube la cuenta de pintados) */o2.trasEnter=d.OBRA.figura;
     const n1=d.obra.n,b5=c5();E('pointerdown',pt[0],pt[1]);E('pointerup',pt[0],pt[1]);${W(150)}const F4=d.OBRA.figura;o2.clic=F4&&{w:F4.w,h:F4.h,punta:Math.max(4,d.OBRA.grosor.value)};K('Escape');${W(200)}o2.descarta=!d.OBRA.figura&&d.obra?.n===n1&&c5()===b5&&!!d.obra;}
    d.OBRA.herramienta.value='lapiz';d.OBRA.forma.value='cuadrado';}
  // (la paleta y las figuras)
  {const pal0=d.OBRA.paleta.value.length;[...document.querySelectorAll('.obra button')].find(b=>b.textContent.includes('+ Color'))?.click();${W(200)}
   const hx=document.querySelector('.obra .hex input');if(hx){hx.value='#123abc';hx.dispatchEvent(new Event('input',{bubbles:true}));}${W(150)}[...document.querySelectorAll('.obra button')].find(b=>b.textContent.includes('Agregar a mi paleta'))?.click();${W(200)}
   const ia=d.OBRA.paleta.value.indexOf('#123abc');o.paleta={antes:pal0,despues:d.OBRA.paleta.value.length,indice:ia,pincel:d.OBRA.pincel.value,selector:!!document.querySelector('.obra .cuadro')};
   o.puntas={cuadrado:d.OBRA.puntaDe('cuadrado',9).length,circulo:d.OBRA.puntaDe('circulo',9).length,triangulo:d.OBRA.puntaDe('triangulo',9).length};
   if(pt&&ia>0){d.OBRA.forma.value='circulo';d.OBRA.grosor.value=9;d.OBRA.herramienta.value='lapiz';const cnt=()=>{let n=0;for(const v of d.OBRA.en.g.d)if(v===ia)n++;return n;};await trazo(pt[0],pt[1]+20,40);o.paleta.pintados=cnt();
    const cm=d.OBRA.cambiarColor(ia,'#abc123');o.paleta.cambia=cm.ok&&d.OBRA.paleta.value[ia]==='#abc123'&&cnt()===o.paleta.pintados;const q=d.OBRA.quitarColor(ia);o.paleta.quitarPintado=q.ok;
    d.OBRA.forma.value='cuadrado';d.OBRA.grosor.value=4;await d.OBRA.guardar();${W(600)}}
   if(document.querySelector('.obra .mas.on'))document.querySelector('.obra .mas').click();}
  // (sólo los colores que usa —2026-12-10—: lo que se guardaría de cada pared lleva en su paleta, a lo sumo, los colores que pinta)
  {const M=await import('/src/engine/murales.js'),G=await import('/src/engine/grafiti.js'),c=M.partirDiseno(d.editor.Z,d.OBRA.en.g,d.editor.pal);let mal=0,paredes=0,conPaleta=0,colores=0;
   for(const s of Object.values(c)){const q=G.deTexto(s.t,s.cols,s.rows),u=new Set([...q.d].filter(v=>v)).size,p=G.paletaDeTexto(s.t);paredes++;if(p!==G.GRAFITI.paleta){conPaleta++;colores+=p.length-1;if(p.length-1!==u)mal++;}}
   o.compacta={paredes,conPaleta,colores,mal,mural:d.editor.pal.length-1};}
  await d.OBRA.listo();${W(2000)}o.fin={obra:d.obra,editor:!!d.editor,pintando:d.pintando};
  // (al reabrirla, lo pintado está)
  {${casa}${abrir}}o.reabre=d.obra?.n===n2;if(d.obra&&o.paleta?.indice>0){const i=d.OBRA.paleta.value.indexOf('#abc123');let n=0;if(i>0)for(const v of d.OBRA.en.g.d)if(v===i)n++;o.paleta.reabre={indice:i,pintados:n};}if(d.obra){await d.descartarEditor();d.OBRA.cerrar();}await d.soltarMios();return JSON.stringify(o)})()`,{tiempo:180000}));
 r.edificio=JSON.parse(await p.evaluar(`(async()=>{${util}const o={};const L=d.plan.lots[53],pp=L.parts[0],cx=pp.x+pp.w/2,cz=pp.y+pp.h/2,dx=147.5-cx,dz=90-cz,n=Math.hypot(dx,dz);d.player.x=147.5+dx/n*8;d.player.z=90+dz/n*8;d.player.feet=0;${W(500)}d.euler.set(.15,Math.atan2(-(cx-d.player.x),-(cz-d.player.z)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);
  ${abrir}o.mira=m?.tipo;o.pedidas=ra?.paredes;o.obra=d.obra?.paredes;if(!d.obra)return JSON.stringify(o);d.OBRA.grosor.value=10;d.OBRA.pincel.value=10;const n0=d.obra.n,cam=d.camera.getWorldDirection(d.camera.position.clone());
  for(const {l} of d.OBRA.en.laminas.map(l=>({l,k:-(l.F.N[0]*cam.x+l.F.N[2]*cam.z)*l.w.ancho*l.w.alto})).sort((a,b)=>b.k-a.k).slice(0,3)){const [x,y]=pant(l);let pt=null;for(const dy of [0,-25,25,-50,50])for(const dx of [0,-40,40,-80,80]){if(pt)break;if(d.OBRA.bajo({clientX:R.left+x+dx,clientY:R.top+y+dy}))pt=[x+dx,y+dy];}if(pt)await trazo(pt[0],pt[1],40);}o.pinta=d.obra.n-n0;
  // (LO DE ADELANTE TAPA —2026-11-28—: apuntando al centro de cada ventana, puerta o vidriera de las fachadas que miran a la cámara, no hay
  // píxel bajo el puntero: antes el rayo seguía y pintaba la pared de atrás)
  o.huecos=0;o.atraviesa=0;d.camera.updateMatrixWorld();for(const l of d.OBRA.en.laminas){if(l.F.N[0]*cam.x+l.F.N[1]*cam.y+l.F.N[2]*cam.z>-.3)continue;for(const h of (l.w.huecos||[]).filter(h=>h.clase!=='zocalo'&&h.u1-h.u0>.6&&h.y1-h.y0>.6)){const u=(h.u0+h.u1)/2,y=(h.y0+h.y1)/2,v=d.camera.position.clone().set(l.F.O[0]+l.F.T[0]*u+l.F.U[0]*y,l.F.O[1]+l.F.T[1]*u+l.F.U[1]*y,l.F.O[2]+l.F.T[2]*u+l.F.U[2]*y).project(d.camera);if(Math.abs(v.x)>.95||Math.abs(v.y)>.95||v.z>1)continue;o.huecos++;if(d.OBRA.bajo({clientX:R.left+(v.x+1)/2*R.width,clientY:R.top+(1-v.y)/2*R.height}))o.atraviesa++;}}
  await d.descartarEditor();d.OBRA.cerrar();${W(1500)}o.fin={obra:d.obra,pintando:d.pintando};await d.soltarMios();return JSON.stringify(o)})()`,{tiempo:120000}));
 r.errores=[...(await p.evaluar('JSON.stringify(window.__e)').then(JSON.parse)),...p.errores];
}catch(e){fallas.push('la prueba no terminó: '+String(e.message||e).split('\n')[0]);}finally{await nav.cerrar();}
const C=r.casa||{},B=r.edificio||{};
{const {lab}=await import('../../src/engine/color.js'),{GRAFITI}=await import('../../src/engine/grafiti.js'),G=C.gotero;if(G)G.toma??=GRAFITI.paleta[G.k];if(!G)fallas.push('no se probó el gotero del mundo (no hubo pared sin pintar a mano)');
 else{const a=lab(G.visto),b=lab(G.toma),dE=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);C.goteroDE=+dE.toFixed(1);if(!(G.k>=1)||G.pincel!==G.k||G.herr!=='lapiz')fallas.push('el gotero del mundo no deja su color en el pincel');if(dE>GOTERO_DE)fallas.push(`el gotero del mundo toma un color lejano de lo que se ve (ΔE ${dE.toFixed(1)}: vio ${G.visto}, tomó ${G.toma})`);}
 if(!(C.aerosol>0))fallas.push('el aerosol no pinta');else if(C.aerosol>AEROSOL_LLENO)fallas.push(`el aerosol llena en vez de rociar (${C.aerosol} píxeles en un trazo)`);}
// (LO DE ADELANTE TAPA, en seco —2026-11-28—: dos paredes paralelas, la de adelante con una ventana. Por la ventana, sin tapa el rayo llega
// a la de atrás —así se pintaba a través—; con tapa, nada. Por el muro, la de adelante. En los dos órdenes de la lista)
{await import('./sin-pantalla.mjs');const {porRayo}=await import('../../src/lib/recuadro3d.js'),W=(z,huecos)=>({numero:'p'+z,n:[0,1],c:{x:0,z},ancho:6,alto:3,y0:0,huecos}),A=W(0,[{u0:2,u1:4,y0:1,y1:2,clase:'ventana'}]),Z=W(-3,[]),d={x:0,y:0,z:-1},hueco={x:0,y:1.5,z:8},muro={x:2.5,y:1.5,z:8};
 if(porRayo([A,Z],hueco,d)?.w!==Z)fallas.push('sin tapa, el rayo por una ventana no llega a la pared de atrás (la comprobación no mide nada)');
 for(const ws of [[A,Z],[Z,A]]){if(porRayo(ws,hueco,d,null,true))fallas.push('con tapa, el rayo pinta a través de una ventana');if(porRayo(ws,muro,d,null,true)?.w!==A)fallas.push('con tapa, el rayo al muro no da la pared de adelante');}}
if(B.obra&&!(B.huecos>0))fallas.push('no se probó ningún hueco del edificio contra el pincel');if(B.atraviesa>0)fallas.push(`el pincel pinta a través de ${B.atraviesa} de ${B.huecos} huecos (ventanas, puertas)`);
if(C.paleta){const P=C.paleta;if(!P.selector||P.indice<1||P.despues!==P.antes+1||P.pincel!==P.indice)fallas.push('«+ Color» con el hexadecimal no agrega el color a la paleta (ni lo elige)');
 if(!(P.pintados>0))fallas.push('con el color nuevo y la punta en círculo, el trazo no pinta');if(!P.cambia)fallas.push('cambiar el color de la paleta no repinta lo hecho con él');if(P.quitarPintado)fallas.push('se dejó quitar un color pintado');
 if(!(P.reabre?.indice>0)||P.reabre.pintados!==P.pintados)fallas.push('al guardar y reabrir, la paleta propia o lo pintado con ella no siguen');}
{const Fi=C.figura;if(!Fi)fallas.push('no se probó la figura que se mueve');else{if(!Fi.creada||!(Fi.creada.w>1&&Fi.creada.h>1)||!Fi.sinPintar||!Fi.panel)fallas.push('arrastrar con Figura no deja una figura sin pintar (con su panel)');if(!Fi.mueve)fallas.push('arrastrar la figura por dentro no la mueve');
 if(!Fi.agranda)fallas.push('tirar de una esquina no agranda la figura');if(!(Fi.pinta>0)||Fi.trasEnter)fallas.push('Enter no pinta la figura');if(!Fi.clic||Fi.clic.w!==Fi.clic.punta||Fi.clic.h!==Fi.clic.punta)fallas.push('un clic con Figura no pone una del tamaño de la punta');if(!Fi.descarta)fallas.push('Esc no descarta la figura (o pinta, o sale de la obra)');}}
if(!C.compacta||C.compacta.mal)fallas.push('una pared guarda colores que no usa');
const Pu=C.puntas;if(!Pu||!(Pu.circulo<Pu.cuadrado&&Pu.triangulo<Pu.circulo&&Pu.triangulo>0))fallas.push('las figuras de la punta no tapan lo que deberían (cuadrado > círculo > triángulo)');
if(C.mira!=='casa')fallas.push(`la casa no se señala (${C.mira})`);if(!C.obra||!C.panel||C.editor2d)fallas.push('«Sí, pintar» no deja la casa en la obra 3D (o abre el plano 2D)');
else{if(C.obra.paredes!==C.pedidas)fallas.push(`la obra de la casa trae ${C.obra.paredes} paredes de ${C.pedidas}`);if(!C.acostadas?.includes('techo')||!C.acostadas?.includes('terraza'))fallas.push('la obra de la casa no trae su techo y su terraza');
 if(!C.punto||!(C.trazo>0))fallas.push('un trazo sobre la fachada no pinta');if(C.trasDeshacer!==0)fallas.push('deshacer no quita el trazo');if(C.trasRehacer!==C.trazo)fallas.push('rehacer no lo devuelve');
 if(!(C.balde>=C.techo*.9))fallas.push(`el balde no llena el techo (${C.balde} de ${C.techo})`);if(!(C.rueda<.8))fallas.push(`la rueda no acerca (${C.rueda})`);
 if(C.sinPlano?.boton||C.sinPlano?.editor2d||C.sinPlano?.verPlano!=='undefined')fallas.push('todavía hay «Ver en plano» o editor 2D en la obra');
 if(C.fin?.obra||C.fin?.editor||C.fin?.pintando)fallas.push('«Listo» no vuelve a caminar');if(!C.reabre)fallas.push('al reabrir la casa no está lo pintado');}
if(B.mira!=='edificio')fallas.push(`el edificio no se señala (${B.mira})`);else{if(B.obra!==B.pedidas)fallas.push(`la obra del edificio trae ${B.obra} paredes de ${B.pedidas}`);if(!(B.pinta>0))fallas.push('en el edificio no se pinta');if(B.fin?.obra||B.fin?.pintando)fallas.push('al cerrar la obra del edificio no se vuelve a caminar');}
for(const e of r.errores||[])fallas.push('error de la página: '+e);
console.log(`obra · casa: ${C.obra?.paredes??'—'} paredes (${(C.acostadas||[]).join(' y ')}), trazo ${C.trazo} px, balde ${C.balde} de ${C.techo}, rueda a ${C.rueda}, gotero ${C.gotero?.toma??'—'} (vio ${C.gotero?.visto??'—'}, ΔE ${C.goteroDE??'—'}), aerosol ${C.aerosol??'—'} px · edificio: ${B.obra??'—'} de ${B.pedidas??'—'} paredes, ${B.pinta} px, ${B.huecos??'—'} huecos probados y ${B.atraviesa??'—'} atravesados`);
console.log(`  paleta: ${C.paleta?`${C.paleta.antes-1} → ${C.paleta.despues-1} colores con #123abc, ${C.paleta.pintados} px con la punta en círculo de 9, cambiar ${C.paleta.cambia?'repinta':'—'}, al reabrir ${C.paleta.reabre?.pintados??'—'} px`:'—'} · puntas de 9: cuadrado ${C.puntas?.cuadrado??'—'}, círculo ${C.puntas?.circulo??'—'}, triángulo ${C.puntas?.triangulo??'—'} px`);
console.log(`  figura: ${C.figura?.creada?`${C.figura.creada.w}×${C.figura.creada.h} px sin pintar, se mueve ${C.figura.mueve?'sí':'no'}, crece ${C.figura.agranda?'sí':'no'}, Enter pinta ${C.figura.pinta} px, un clic ${C.figura.clic?.w}×${C.figura.clic?.h}, Esc ${C.figura.descarta?'la descarta':'—'}`:'—'}`);
console.log(`  sólo los colores usados: ${C.compacta?`${C.compacta.paredes} paredes, ${C.compacta.conPaleta} con paleta propia, ${C.compacta.colores} colores entre todas (el mural tiene ${C.compacta.mural})`:'—'}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);
process.exitCode=fallas.length?1:0;
