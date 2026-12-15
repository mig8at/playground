// LA OBRA: PINTAR UNA CASA Y UN EDIFICIO SOBRE EL 3D (2026-11-28, Miguel: «que la misma persona pinte sobre el 3D… que vaya viendo cómo va
// quedando la casa»; views/demo/obra.js). En el navegador sin ventana (con el servidor en 5181), en la ciudad de siempre —EL CASCARÓN—:
//  · una casa con terraza: de la pregunta, «Sí, pintar» la deja sola con el panel de la obra —sin el plano 2D—, con TODAS sus paredes (y su
//    techo y su terraza entre ellas); un trazo con el puntero sobre una fachada pinta; el balde sobre el techo lo llena; deshacer y rehacer;
//    la rueda acerca; NO hay «Ver en plano» ni editor 2D (2026-12-10, Miguel: «elimínalo todo»); «Listo» guarda y vuelve a caminar; al
//    reabrirla, lo pintado está;
//  · LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta… el hexadecimal»): en el panel, «+ Color», el
//    hexadecimal #123abc y «Agregar a mi paleta» suman un color; con él y la punta de 9 se pinta un trazo; cambiar el color repinta lo
//    hecho; quitar uno pintado no se deja; al guardar y reabrir, la paleta y lo pintado con ella siguen. (Las figuras, el aerosol y el gotero
//    se quitaron el mismo día: también sus pruebas.)
//  · SÓLO LO QUE QUEDA: el panel tiene lápiz, borrador, balde y girar —ni figura, ni aerosol, ni gotero—;
//  · un edificio: abre con las mismas paredes que se pidieron —el lienzo sale del plano ENTERO: con el hueco coincidían 4 de 10— y se pinta;
//  · la página no da ningún error. No deja nada tomado (usuario de prueba, y suelta sus borradores).
// Uso: node harness/pruebas/validar-obra.mjs
import {abrirNavegador} from './navegador.mjs';

const fallas=[],nav=await abrirNavegador({ancho:1280,alto:800});let r={};const W=ms=>`await new Promise(r=>setTimeout(r,${ms}));`;
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-obra');
 await p.evaluar(`(async()=>{window.__e=[];window.addEventListener('error',e=>window.__e.push(String(e.error?.stack||e.message).split('\\n').slice(0,2).join(' ')));window.addEventListener('unhandledrejection',e=>window.__e.push(String(e.reason?.stack||e.reason).split('\\n').slice(0,2).join(' ')));
  for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:150000});
 // (el puntero: E(tipo, x, y, botón) sobre el lienzo del juego; pant(l): dónde cae en la pantalla el medio de una lámina)
 const util=`const d=window.__demo,cv=document.querySelector('canvas'),R=cv.getBoundingClientRect(),E=(t,x,y,b=0)=>{const o={clientX:R.left+x,clientY:R.top+y,button:b,buttons:t==='pointerup'?0:1,bubbles:true,pointerId:1};(t==='pointerdown'?cv:window).dispatchEvent(new PointerEvent(t,o));},
  pant=l=>{d.camera.updateMatrixWorld();const v=l.malla.position.clone().project(d.camera);return [(v.x+1)/2*R.width,(1-v.y)/2*R.height,v.z];},trazo=async(x,y,dx)=>{E('pointerdown',x,y);for(let k=1;k<=10;k++){E('pointermove',x+dx*k/10,y);${W(12)}}E('pointerup',x+dx,y);${W(250)}};`;
 const abrir=`d.teclas.add('ShiftLeft');${W(800)}const m=d.mirado;d.abrirPregunta();d.teclas.delete('ShiftLeft');${W(400)}const q0=d.pregunta&&{tipo:d.pregunta.tipo,puede:d.pregunta.puede,razon:d.pregunta.razon,lote:d.pregunta.lote};const ra=await d.aceptarPregunta();${W(3000)}`;
 const casa=`const CM=await import('/src/engine/casas-muros.js'),P=CM.paredesDeCasas(d.plan),i=[...new Set(P.filter(w=>w.plano&&w.parte==='terraza').map(w=>w.casa))][0],h=d.viviendas.houses[i],fx=Math.sin(h.ry||0),fz=Math.cos(h.ry||0);d.player.x=h.x+fx*13;d.player.z=h.z+fz*13;d.player.feet=h.y;${W(500)}d.euler.set(.05,Math.atan2(-(h.x-d.player.x),-(h.z-d.player.z)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);`;
 // (LAS MONEDAS —2026-12-10, components/PanelMonedas.vue—: el saldo de abajo abre la tienda —las del día, los paquetes— y Esc la cierra)
 r.monedas=JSON.parse(await p.evaluar(`(async()=>{const b=document.querySelector('.monedas-btn');if(!b)return JSON.stringify({sinBoton:true});b.click();for(let i=0;i<20&&!document.querySelector('.monedas .total');i++)await new Promise(r=>setTimeout(r,250));const o={dia:/Monedas del día/.test(document.querySelector('.monedas')?.innerText||''),paquetes:document.querySelectorAll('.monedas .paquete').length};window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));await new Promise(r=>setTimeout(r,200));o.cierra=!document.querySelector('.monedas');return JSON.stringify(o);})()`,{tiempo:20000}));
 r.casa=JSON.parse(await p.evaluar(`(async()=>{${util}const o={};await d.soltarMios();${casa}${abrir}
  o.mira=m?.tipo;o.pedidas=ra?.paredes;o.obra=d.obra&&{paredes:d.obra.paredes};o.panel=!!document.querySelector('.obra');o.editor2d=!!document.querySelector('.herramientas');if(!d.obra)return JSON.stringify(o);
  // (el balde no se sale del cupo —2026-12-12—: acá se mide el balde y el contorno, no el cupo —eso, en el edificio—: un cupo de sobra)
  for(let i=0;i<40&&!d.OBRA.en.cupo;i++)${W(100)}if(d.OBRA.en.cupo)d.OBRA.en.cupo={...d.OBRA.en.cupo,cupo:99999};o.empiezaEligiendo=d.OBRA.herramienta.value==='elegir';d.OBRA.elegirTodo();d.OBRA.herramienta.value='lapiz';/* (y todas elegidas: elegir se mide en el edificio) */
  const L=d.OBRA.en.laminas;o.acostadas=L.filter(l=>l.w.plano).map(l=>l.w.parte);
  // (un trazo sobre la fachada que mejor se ve de frente: la de más área en pantalla entre las paradas)
  const cam=d.camera.getWorldDirection(d.camera.position.clone()),de=L.filter(l=>!l.w.plano&&l.w.clase==='exterior').map(l=>({l,k:-(l.F.N[0]*cam.x+l.F.N[2]*cam.z)*l.w.ancho*l.w.alto})).sort((a,b)=>b.k-a.k)[0].l;
  d.OBRA.grosor.value=4;d.OBRA.pincel.value=3;let [x,y]=pant(de);const n0=d.obra.n;
  // (el medio puede caer en una ventana: se busca hacia abajo y a los lados un punto que se pueda pintar)
  let pt=null;for(const dy of [0,-30,30,-60,60])for(const dx of [0,-40,40,-80,80]){if(pt)break;if(d.OBRA.bajo({clientX:R.left+x+dx,clientY:R.top+y+dy}))pt=[x+dx,y+dy];}o.punto=!!pt;
  if(pt){await trazo(pt[0],pt[1],30);}o.trazo=d.obra.n-n0;d.OBRA.deshacer();${W(100)}o.trasDeshacer=d.obra.n-n0;d.OBRA.rehacer();${W(100)}o.trasRehacer=d.obra.n-n0;
  // (EL TRAZO NO SE CORTA —2026-12-12, Miguel: «a veces el trazo se corta y genera saltos»—: una fachada son varias paredes; un trazo rápido
  // —el puntero salta de una pared a otra entre dos eventos— pinta lo mismo que el lento, sin el hueco del salto. Se busca en la pantalla una
  // línea vertical que cruce de una pared a otra y se traza dos veces: de un salto —2 eventos— y despacio —40—)
  {const B=d.OBRA.bajo,P=[];for(let x=200;x<900&&!P.length;x+=30){let a=null;for(let y=120;y<760;y+=6){const b=B({clientX:R.left+x,clientY:R.top+y});if(!b){a=null;continue;}if(a&&a.b.l!==b.l&&y-a.y0>=60){P.push({x,y0:a.y0,y1:Math.min(760,y+60)});break;}if(!a||a.b.l!==b.l)a={b,y0:y};}}
   o.salto={hay:!!P.length};if(P.length){const {x,y0,y1}=P[0],g0=d.OBRA.grosor.value;d.OBRA.grosor.value=6;d.OBRA.pincel.value=9;
    const linea=async k=>{const n=d.obra.n;E('pointerdown',x,y0);for(let i=1;i<=k;i++){E('pointermove',x,y0+(y1-y0)*i/k);${W(4)}}E('pointerup',x,y1);${W(150)}const r=d.obra.n-n;d.OBRA.deshacer();${W(80)}return r;};
    o.salto={hay:true,x,y0,y1,rapido:await linea(1),lento:await linea(40)};d.OBRA.grosor.value=g0;}}
  // (el balde sobre el techo: se gira para verlo desde arriba —arrastrar con el botón derecho— y un clic en su medio)
  E('pointerdown',300,200,2);for(let k=1;k<=12;k++){E('pointermove',300,200+k*18,2);${W(12)}}E('pointerup',300,416,2);${W(500)}
  const te=L.find(l=>l.w.parte==='techo'),[tx,ty]=pant(te),n1=d.obra.n;d.OBRA.herramienta.value='balde';d.OBRA.pincel.value=7;E('pointerdown',tx,ty);E('pointerup',tx,ty);${W(300)}o.balde=d.obra.n-n1;o.techo=te.L.cols*te.L.rows;d.OBRA.herramienta.value='lapiz';
  // (la rueda acerca)
  const d0=d.OBRA.en.dist0;for(let k=0;k<6;k++){cv.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,clientX:R.left+tx,clientY:R.top+ty,bubbles:true,cancelable:true}));${W(20)}}o.rueda=+(d.orbitaDe().dist/d0).toFixed(2);
  // (EL BALDE RESPETA EL CONTORNO —2026-12-10, Miguel: «hago una circunferencia con el lápiz y quiero rellenar todo el fondo»—: sobre el techo
  // ya lleno, un círculo cerrado con la punta de 1 y a saltos grandes del puntero —el trazo queda en diagonal, píxeles que sólo se tocan por la
  // esquina—, y el balde en su medio llena sólo adentro: rellena por los cuatro lados, no por las diagonales)
  {const ro=L.find(l=>l.w.parte==='techo'),Z=d.OBRA.en.Z,cnt=k=>{let n=0;for(let f=0;f<ro.L.rows;f++)for(let c=0;c<ro.L.cols;c++)if(d.OBRA.en.g.d[(ro.parte.f0+f)*Z.cols+ro.parte.c0+c]===k)n++;return n;},[cx,cy]=pant(ro),N=28,en=(x,y)=>d.OBRA.bajo({clientX:R.left+x,clientY:R.top+y})?.l===ro;
   let rr=0;for(const r of [90,60,40,25])if(!rr&&en(cx,cy)&&Array.from({length:N},(_,k)=>en(cx+r*Math.cos(k/N*6.283),cy+r*Math.sin(k/N*6.283))).every(Boolean))rr=r;o.contorno={radio:rr};
   if(rr){const n7=cnt(7);d.OBRA.herramienta.value='lapiz';d.OBRA.grosor.value=1;d.OBRA.pincel.value=3;E('pointerdown',cx+rr,cy);for(let k=1;k<=N;k++){E('pointermove',cx+rr*Math.cos(k/N*6.283),cy+rr*Math.sin(k/N*6.283));${W(12)}}E('pointerup',cx+rr,cy);${W(200)}
    const aro=cnt(3);d.OBRA.herramienta.value='balde';d.OBRA.pincel.value=5;E('pointerdown',cx,cy);E('pointerup',cx,cy);${W(200)}Object.assign(o.contorno,{fondo:n7,aro,adentro:cnt(5),afuera:cnt(7)});
    // (el puntico: sobre la pared, sin la cruz del ratón y del color elegido)
    d.OBRA.herramienta.value='lapiz';cv.dispatchEvent(new PointerEvent('pointermove',{clientX:R.left+cx,clientY:R.top+cy,buttons:0,bubbles:true,pointerId:1}));${W(100)}const cu=d.OBRA.en.cursor;o.puntico={raton:cv.style.cursor,visible:cu.visible,color:'#'+cu.material.color.getHexString(),elegido:d.OBRA.paleta.value[5]};
    for(let k=0;k<2;k++)d.OBRA.deshacer();d.OBRA.grosor.value=4;/* (el aro y el balde de adentro) */}}
  // (sin plano 2D: ni el botón ni el editor —2026-12-10—)
  let n2=d.obra.n;o.sinPlano={boton:[...document.querySelectorAll('.obra button')].some(b=>/plano/i.test(b.textContent)),editor2d:!!document.querySelector('.herramientas'),verPlano:typeof d.OBRA.verPlano};
  {const g0=d.OBRA.grosor.value;for(let k=0;k<30;k++)d.OBRA.alTecla({type:'keydown',key:']',target:document.body});o.punta={deslizador:+document.querySelector('.obra .tamano')?.max,teclas:d.OBRA.grosor.value};d.OBRA.grosor.value=g0;}/* (la punta, a lo sumo la cuarta parte de un piso —2026-12-10—) */
  o.herramientas=[...document.querySelectorAll('.obra .herr button')].map(b=>b.getAttribute('aria-label'));o.iconos=[...document.querySelectorAll('.obra .herr button')].every(b=>b.querySelector('svg path')?.getAttribute('d')&&!b.textContent.trim());
  // (la paleta)
  {const pal0=d.OBRA.paleta.value.length;[...document.querySelectorAll('.obra button')].find(b=>b.textContent.includes('+ Color'))?.click();${W(200)}
   const hx=document.querySelector('.obra .hex input');if(hx){hx.value='#123abc';hx.dispatchEvent(new Event('input',{bubbles:true}));}${W(150)}[...document.querySelectorAll('.obra button')].find(b=>b.textContent.includes('Agregar a mi paleta'))?.click();${W(200)}
   const ia=d.OBRA.paleta.value.indexOf('#123abc');o.paleta={antes:pal0,despues:d.OBRA.paleta.value.length,indice:ia,pincel:d.OBRA.pincel.value,selector:!!document.querySelector('.obra .cuadro')};
   if(pt&&ia>0){d.OBRA.grosor.value=9;d.OBRA.herramienta.value='lapiz';const cnt=()=>{let n=0;for(const v of d.OBRA.en.g.d)if(v===ia)n++;return n;};await trazo(pt[0],pt[1]+20,40);o.paleta.pintados=cnt();
    const cm=d.OBRA.cambiarColor(ia,'#abc123');o.paleta.cambia=cm.ok&&d.OBRA.paleta.value[ia]==='#abc123'&&cnt()===o.paleta.pintados;const q=d.OBRA.quitarColor(ia);o.paleta.quitarPintado=q.ok;
    d.OBRA.grosor.value=4;await d.OBRA.guardar();${W(600)}}
   if(document.querySelector('.obra .mas.on'))document.querySelector('.obra .mas').click();}
  // (sólo los colores que usa —2026-12-10—: lo que se guardaría de cada pared lleva en su paleta, a lo sumo, los colores que pinta)
  {const M=await import('/src/engine/murales.js'),G=await import('/src/engine/grafiti.js'),c=M.partirDiseno(d.editor.Z,d.OBRA.en.g,d.editor.pal);let mal=0,paredes=0,conPaleta=0,colores=0;
   for(const s of Object.values(c)){const q=G.deTexto(s.t,s.cols,s.rows),u=new Set([...q.d].filter(v=>v)).size,p=G.paletaDeTexto(s.t);paredes++;if(p!==G.GRAFITI.paleta){conPaleta++;colores+=p.length-1;if(p.length-1!==u)mal++;}}
   o.compacta={paredes,conPaleta,colores,mal,mural:d.editor.pal.length-1};}
  // (EL BORRADOR SE VE ENTERO —2026-12-15, Miguel: «cuando me acerco se van cargando partes… ya lo había visto»—: el proyector tiene
  // MURALES.cerca lugares; con un píxel en CADA pared de la casa —más de 8— y «Listo», todas se ven: proyectadas o en su lámina)
  {const O=d.OBRA;let k=0;for(const l of O.en.laminas){let ok=false;for(let f=0;f<l.L.rows&&!ok;f+=3)for(let c=0;c<l.L.cols&&!ok;c+=3)if(O.en.Z.mascara[(l.parte.f0+f)*O.en.Z.cols+l.parte.c0+c])ok=O.pintarEn(l.w.numero,c,f,9)||O.en.g.d[(l.parte.f0+f)*O.en.Z.cols+l.parte.c0+c]>0;if(ok)k++;}o.borrador={paredes:k};n2=0;for(const v of O.en.g.d)if(v)n2++;/* (lo que se espera al reabrir: también estos píxeles) */}
  await d.OBRA.listo();${W(2000)}o.fin={obra:d.obra,editor:!!d.editor,pintando:d.pintando};
  {const R=d.recuadro;for(let i=0;i<20&&!R.propios;i++)${W(100)}${W(300)}o.borrador={...o.borrador,propios:R.propios,vistos:R.vistosPropios,proyectados:R.proyectados,mezclados:R.planosMezclados};}
  // (al reabrirla, lo pintado está)
  {${casa}${abrir}}o.reabre=d.obra?.n===n2;if(d.obra&&o.paleta?.indice>0){const i=d.OBRA.paleta.value.indexOf('#abc123');let n=0;if(i>0)for(const v of d.OBRA.en.g.d)if(v===i)n++;o.paleta.reabre={indice:i,pintados:n};}if(d.obra){await d.descartarEditor();d.OBRA.cerrar();}await d.soltarMios();return JSON.stringify(o)})()`,{tiempo:180000}));
 r.edificio=JSON.parse(await p.evaluar(`(async()=>{${util}const o={};/* (2026-12-10: si el edificio de siempre lo protege un mural de verdad —lo pinta quien juega—, se prueba con otro) */const lotesW=[...new Set(d.paredesTodas().filter(w=>w.clase==='exterior'&&typeof w.lote==='number'&&w.nivel===0&&!w.plano&&w.ancho>4).map(w=>w.lote))];for(const li of [53,...lotesW.filter(x=>x!==53).slice(0,8)]){const L=d.plan.lots[li];if(!L?.parts?.length)continue;const pp=L.parts[0],cx=pp.x+pp.w/2,cz=pp.y+pp.h/2,dx=147.5-cx,dz=90-cz,n=Math.hypot(dx,dz);d.player.x=147.5+dx/n*8;d.player.z=90+dz/n*8;d.player.feet=0;
   if(li!==53){const w=d.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote===li&&w.nivel===0&&!w.plano).sort((a,b)=>b.ancho-a.ancho)[0];if(w){d.player.x=w.c.x+w.n[0]*9;d.player.z=w.c.z+w.n[1]*9;}}${W(500)}d.euler.set(.15,Math.atan2(-(cx-d.player.x),-(cz-d.player.z)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);
  ${abrir}o.mira=m?.tipo;o.pedidas=ra?.paredes;o.obra=d.obra?.paredes;o.q0=q0;o.ra=ra;o.lote=li;if(d.obra||!/protegida|reservada|usando/.test(ra?.razon||''))break;}if(!d.obra)return JSON.stringify(o);{const ls=d.OBRA.en.laminas,con=ls.filter(l=>l.bald),afuera=ls.filter(l=>l.w.clase==='exterior');d.OBRA.verGrilla(false);const apagadas=con.every(l=>!l.bald.visible);d.OBRA.verGrilla(true);o.baldosas={con:con.length,afuera:afuera.length,lineas:con.reduce((a,l)=>a+l.bald.userData.lineas,0),apagadas,prendidas:con.every(l=>l.bald.visible)};}/* (las líneas rojas de las baldosas —2026-12-10—) */
  // (ELEGIR ANTES DE PINTAR —2026-12-12—: la obra nueva empieza con «Elegir baldosas» y lo pide; un trazo sin elegir no pinta; un clic con
  // «Elegir» pone la baldosa y ahí sí se pinta)
  o.elegir={herramienta:d.OBRA.herramienta.value,estado:d.obra.estado,elegidas:d.OBRA.elegidas?.size};
  d.OBRA.grosor.value=10;d.OBRA.pincel.value=10;const n0=d.obra.n,cam=d.camera.getWorldDirection(d.camera.position.clone());
  {const l=d.OBRA.en.laminas.filter(l=>l.bald).map(l=>({l,k:-(l.F.N[0]*cam.x+l.F.N[2]*cam.z)*l.w.ancho*l.w.alto})).sort((a,b)=>b.k-a.k)[0]?.l;if(l){const [x,y]=pant(l);d.OBRA.herramienta.value='lapiz';await trazo(x-20,y,40);o.elegir.sinElegir=d.obra.n-n0;d.OBRA.herramienta.value='elegir';}}
  for(const {l} of d.OBRA.en.laminas.map(l=>({l,k:-(l.F.N[0]*cam.x+l.F.N[2]*cam.z)*l.w.ancho*l.w.alto})).sort((a,b)=>b.k-a.k).slice(0,3)){const [x,y]=pant(l);let pt=null;for(const dy of [0,-25,25,-50,50])for(const dx of [0,-40,40,-80,80]){if(pt)break;if(d.OBRA.bajo({clientX:R.left+x+dx,clientY:R.top+y+dy}))pt=[x+dx,y+dy];}if(pt){d.OBRA.herramienta.value='elegir';E('pointerdown',pt[0],pt[1]);E('pointerup',pt[0],pt[1]);d.OBRA.herramienta.value='lapiz';await trazo(pt[0],pt[1],40);}}o.pinta=d.obra.n-n0;o.elegir.despues=d.OBRA.elegidas?.size;${W(600)}o.cupo=d.obra.baldosas&&{...d.obra.baldosas};o.cupoPanel=document.querySelector('.obra .cupo span')?.textContent?.trim()||null;
  // (LA BALDOSA ENTERA AL SEÑALARLA —2026-12-12, Miguel: «me sale como si fueran pedacitos»—: una baldosa que cruza varias paredes —una
  // fachada va por piso y por tramo— se marca en TODAS al pasar el puntero con «Elegir», no sólo en la de debajo)
  {const O=d.OBRA,E0=O.en,rango=l=>{const D=l.bald.userData.D,o=[];for(let i=Math.floor(D.u.c0/D.B);i*D.B<D.u.c0+l.L.cols;i++)for(let j=Math.floor(D.u.f0/D.B);j*D.B<D.u.f0+l.L.rows;j++)o.push({k:D.u.pieza+':'+i+':'+j,i,j});return o;};
   const cuenta=new Map();for(const l of E0.laminas.filter(l=>l.bald))for(const t of rango(l))cuenta.set(t.k,(cuenta.get(t.k)||0)+1);
   const clave=b=>{const D=b.l.bald.userData.D;return D.u.pieza+':'+Math.floor((D.u.c0+b.c)/D.B)+':'+Math.floor((D.u.f0+b.f)/D.B);};let pt=null;
   for(let y=100;y<800&&!pt;y+=15)for(let x=80;x<1000&&!pt;x+=15){const b=O.bajo({clientX:R.left+x,clientY:R.top+y});if(b?.l.bald&&cuenta.get(clave(b))>=2)pt={x,y,k:clave(b)};}
   const sen={hay:!!pt};if(pt){const h0=O.herramienta.value;O.herramienta.value='elegir';cv.dispatchEvent(new PointerEvent('pointermove',{clientX:R.left+pt.x,clientY:R.top+pt.y,buttons:0,bubbles:true,pointerId:1}));${W(150)}
    // (en cada lámina que toca, el medio de su pedazo de baldosa en el lienzo de las líneas: ¿está pintado de verde?)
    let tocan=0,marcadas=0;for(const l of E0.laminas.filter(l=>l.bald)){const D=l.bald.userData.D,t=rango(l).find(t=>t.k===pt.k);if(!t)continue;tocan++;
     const c0=Math.max(0,t.i*D.B-D.u.c0),c1=Math.min(l.L.cols,(t.i+1)*D.B-D.u.c0),f0=Math.max(0,t.j*D.B-D.u.f0),f1=Math.min(l.L.rows,(t.j+1)*D.B-D.u.f0),px=D.x.getImageData(Math.floor((c0+c1)/2/D.k),Math.floor((f0+f1)/2/D.k),1,1).data;if(px[3]>60&&px[1]>px[0])marcadas++;}
    Object.assign(sen,{tocan,marcadas,cuadro:E0.cursor.visible});O.herramienta.value=h0;cv.dispatchEvent(new PointerEvent('pointermove',{clientX:R.left+pt.x,clientY:R.top+pt.y,buttons:0,bubbles:true,pointerId:1}));}o.senal=sen;
   // (EL BALDE CRUZA DE PARED A PARED —2026-12-12, Miguel: «no llena toda el área que seleccioné»—: con sólo esa baldosa elegida, el balde en
   // ella la llena en TODAS las paredes que toca, no sólo en la de debajo del puntero)
   if(pt){const el0=E0.elegidas,h0=O.herramienta.value,p0=O.pincel.value;E0.elegidas=new Set([pt.k]);O.herramienta.value='balde';O.pincel.value=9;
    const ev=t=>cv.dispatchEvent(new PointerEvent(t,{clientX:R.left+pt.x,clientY:R.top+pt.y,button:0,buttons:t==='pointerdown'?1:0,bubbles:true,pointerId:1}));ev('pointerdown');ev('pointerup');${W(300)}
    let tocan=0,llenas=0,pint=0;for(const l of E0.laminas.filter(l=>l.bald)){const D=l.bald.userData.D,t=rango(l).find(t=>t.k===pt.k);if(!t)continue;
     const c0=Math.max(0,t.i*D.B-D.u.c0),c1=Math.min(l.L.cols,(t.i+1)*D.B-D.u.c0),f0=Math.max(0,t.j*D.B-D.u.f0),f1=Math.min(l.L.rows,(t.j+1)*D.B-D.u.f0);let n=0,m=0;
     for(let f=f0;f<f1;f++)for(let c=c0;c<c1;c++){const i=(l.parte.f0+f)*E0.Z.cols+l.parte.c0+c;if(!E0.Z.mascara[i])continue;m++;if(E0.g.d[i]===9)n++;}if(m){tocan++;if(n===m)llenas++;}pint+=n;}
    o.baldeCruza={tocan,llenas,pint};
    /* (las elegidas van DEBAJO de la pintura: encima y sin luz, en la cara en sombra se comían el color) */{const ls=E0.laminas.filter(l=>l.bald),e=l=>l.bald.children.find(c=>c.name==='obra-elegidas');o.debajo={paredes:ls.length,bien:ls.filter(l=>e(l)&&e(l).renderOrder<l.malla.renderOrder&&e(l).material.polygonOffsetFactor>l.malla.material.polygonOffsetFactor).length};}
    /* (EL LIENZO —2026-12-15, Miguel: «si selecciono 4 cuadros, quiero que quede como un lienzo»—: pintando, el medio de la baldosa elegida
       queda limpio en las dos capas —ni líneas ni verde— y una baldosa no elegida, en sombra; eligiendo —T—, la elegida vuelve a verse
       verde. Y el balde tiene su ícono de cursor, con la gota) */
    {const ls=E0.laminas.filter(l=>l.bald),medio=(D,l,t)=>{const c0=Math.max(0,t.i*D.B-D.u.c0),c1=Math.min(l.L.cols,(t.i+1)*D.B-D.u.c0),f0=Math.max(0,t.j*D.B-D.u.f0),f1=Math.min(l.L.rows,(t.j+1)*D.B-D.u.f0);return [Math.floor((c0+c1)/2/D.k),Math.floor((f0+f1)/2/D.k)];};
     const lz={tocan:0,limpias:0,afuera:0,oscuras:0,verdes:0};for(const l of ls){const D=l.bald.userData.D;for(const t of rango(l)){const [x,y]=medio(D,l,t);
      if(t.k===pt.k){lz.tocan++;if(D.x.getImageData(x,y,1,1).data[3]===0&&D.xE.getImageData(x,y,1,1).data[3]===0)lz.limpias++;
       /* (y ENTERA, salvo su borde de verdad: donde la corta el borde de una pared —la baldosa cruza paredes— no hay línea —2026-12-15,
          Miguel: «aún muestra líneas, pasa por las divisiones de paredes»—) */
       const c0=t.i*D.B-D.u.c0,c1=(t.i+1)*D.B-D.u.c0,f0=t.j*D.B-D.u.f0,f1=(t.j+1)*D.B-D.u.f0,X0=Math.round(Math.max(0,c0)/D.k),Y0=Math.round(Math.max(0,f0)/D.k),X1=Math.max(X0+1,Math.round(Math.min(l.L.cols,c1)/D.k)),Y1=Math.max(Y0+1,Math.round(Math.min(l.L.rows,f1)/D.k));
       lz.cortes=(lz.cortes||0)+(c0<0)+(c1>l.L.cols)+(f0<0)+(f1>l.L.rows);const px=D.x.getImageData(X0,Y0,X1-X0,Y1-Y0).data;
       for(let yy=Y0;yy<Y1;yy++)for(let xx=X0;xx<X1;xx++){if((xx===X0&&c0>=0)||(yy===Y0&&f0>=0))continue;if(px[((yy-Y0)*(X1-X0)+xx-X0)*4+3]>0)lz.sucios=(lz.sucios||0)+1;}}else if(!E0.mias.has(t.k)){lz.afuera++;if(D.x.getImageData(x,y,1,1).data[3]>0)lz.oscuras++;}}}
     cv.dispatchEvent(new PointerEvent('pointermove',{clientX:R.left+pt.x,clientY:R.top+pt.y,buttons:0,bubbles:true,pointerId:1}));${W(50)}lz.cursorBalde=/svg/.test(cv.style.cursor)&&!/circle/.test(decodeURIComponent(cv.style.cursor));/* (el bote de Paint, sin gota) */
     O.herramienta.value='elegir';${W(80)}for(const l of ls){const D=l.bald.userData.D,t=rango(l).find(t=>t.k===pt.k);if(!t)continue;const [x,y]=medio(D,l,t),px=D.xE.getImageData(x,y,1,1).data;if(px[3]>0&&px[1]>px[0])lz.verdes++;}
     O.herramienta.value='balde';${W(80)}o.lienzo=lz;}
    E0.elegidas=el0;O.deshacer();/* (las elegidas de antes, antes de deshacer: deshacer recuenta las baldosas) */O.herramienta.value=h0;O.pincel.value=p0;}}
  // (EL CUPO AL ELEGIR —2026-12-12, views/demo/obra.js elegirEn y rellenar—: con el cupo justo en las que ya tiene, elegir una baldosa más no se
  // deja y lo dice, y el balde ahí no pinta; con una más de cupo, se elige y el balde la llena sin salirse de ella)
  {const O=d.OBRA,E0=O.en,Z=E0.Z,clave=b=>{const D=b.l.bald.userData.D;return D.u.pieza+':'+Math.floor((D.u.c0+b.c)/D.B)+':'+Math.floor((D.u.f0+b.f)/D.B);},tope={};let pt=null;
   for(const l of E0.laminas.filter(l=>l.bald&&l.w.clase==='exterior')){const [x,y]=pant(l);for(const dy of [0,-30,30,-60,60])for(const dx of [0,-50,50,-100,100]){if(pt)break;const b=O.bajo({clientX:R.left+x+dx,clientY:R.top+y+dy});
     if(b&&b.l===l&&!E0.g.d[(b.l.parte.f0+b.f)*Z.cols+b.l.parte.c0+b.c]&&!O.elegidas.has(clave(b))&&d.obra.baldosas)pt={x:x+dx,y:y+dy,k:clave(b),B:l.bald.userData.D.B};}if(pt)break;}
   tope.hay=!!pt;if(pt&&E0.cupo){const u0=d.obra.baldosas.usadas,clic=()=>{E('pointerdown',pt.x,pt.y);E('pointerup',pt.x,pt.y);};O.pincel.value=6;
    E0.cupo={...E0.cupo,cupo:u0};O.herramienta.value='elegir';clic();${W(200)}tope.justo={cupo:u0,elegida:O.elegidas.has(pt.k),alElegir:d.obra.estado};O.herramienta.value='balde';const n0=d.obra.n;clic();${W(300)}Object.assign(tope.justo,{pinto:d.obra.n-n0,alPintar:d.obra.estado});
    E0.cupo={...E0.cupo,cupo:u0+1};O.herramienta.value='elegir';clic();${W(200)}tope.uno={cupo:u0+1,elegida:O.elegidas.has(pt.k)};O.herramienta.value='balde';const n1=d.obra.n;clic();${W(300)}Object.assign(tope.uno,{pinto:d.obra.n-n1,usadas:d.obra.baldosas.usadas,baldosa:pt.B*pt.B});
    E0.cupo={...E0.cupo,cupo:4};O.herramienta.value='lapiz';}o.tope=tope;}
  // (LO DE ADELANTE TAPA —2026-11-28—: apuntando al centro de cada ventana, puerta o vidriera de las fachadas que miran a la cámara, no hay
  // píxel bajo el puntero: antes el rayo seguía y pintaba la pared de atrás)
  o.huecos=0;o.atraviesa=0;d.camera.updateMatrixWorld();for(const l of d.OBRA.en.laminas){if(l.F.N[0]*cam.x+l.F.N[1]*cam.y+l.F.N[2]*cam.z>-.3)continue;for(const h of (l.w.huecos||[]).filter(h=>h.clase!=='zocalo'&&h.u1-h.u0>.6&&h.y1-h.y0>.6)){const u=(h.u0+h.u1)/2,y=(h.y0+h.y1)/2,v=d.camera.position.clone().set(l.F.O[0]+l.F.T[0]*u+l.F.U[0]*y,l.F.O[1]+l.F.T[1]*u+l.F.U[1]*y,l.F.O[2]+l.F.T[2]*u+l.F.U[2]*y).project(d.camera);if(Math.abs(v.x)>.95||Math.abs(v.y)>.95||v.z>1)continue;o.huecos++;if(d.OBRA.bajo({clientX:R.left+(v.x+1)/2*R.width,clientY:R.top+(1-v.y)/2*R.height}))o.atraviesa++;}}
  await d.descartarEditor();d.OBRA.cerrar();${W(1500)}o.fin={obra:d.obra,pintando:d.pintando};await d.soltarMios();return JSON.stringify(o)})()`,{tiempo:120000}));
 // (DE A PLANOS ENTEROS —2026-12-15, Miguel: «se me generan unas líneas de separación súper raras»—: un borrador sobre una fachada de
 // edificio de más de MURALES.cerca paredes —por piso y por tramo— no mezcla paredes proyectadas y láminas en el mismo plano; una fachada
 // que cabe, va proyectada entera)
 r.planos=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,G=await import('/src/engine/grafiti.js'),T=await import('/src/lib/grafitis3d.js'),R=d.recuadro;
  const por=new Map();for(const w of d.paredesTodas().filter(w=>w.clase==='exterior'&&!w.plano&&w.lote!=null&&w.casa==null)){const k=w.lote+'|'+w.n+'|'+Math.round((w.c.x*w.n[0]+w.c.z*w.n[1])*100);(por.get(k)||por.set(k,[]).get(k)).push(w);}
  const gs=[...por.values()],grande=gs.filter(ws=>ws.length>12).sort((a,b)=>b.length-a.length)[0],chica=gs.filter(ws=>ws.length>=3&&ws.length<=5)[0],o={};
  const prueba=ws=>{const l=[];for(const w of ws){const L=G.lienzoDe(w),g=G.vacio(L.cols,L.rows);g.d.fill(3);const m=T.texturaMural(w,{cols:L.cols,rows:L.rows,t:G.aTexto(g)},true);if(m)l.push(m);}
   R.setPropios(l);const c=ws.reduce((a,w)=>a.c.y0<w.y0?a:w,ws[0]),n=c.n;R.acercar(c.c.x+n[0]*6,1.6,c.c.z+n[1]*6);const r={paredes:l.length,proyectadas:R.proyectados,mezclados:R.planosMezclados};
   R.setPropios([]);for(const m of l){m.mesh.geometry.dispose();m.mesh.material.dispose();m.tex.dispose();}return r;};
  if(grande)o.grande=prueba(grande);if(chica)o.chica=prueba(chica);return JSON.stringify(o);})()`,{tiempo:60000}));
 r.errores=[...(await p.evaluar('JSON.stringify(window.__e)').then(JSON.parse)),...p.errores];
}catch(e){fallas.push('la prueba no terminó: '+String(e.message||e).split('\n')[0]);}finally{await nav.cerrar();}
const C=r.casa||{},B=r.edificio||{};
 {const Q=r.planos||{};if(!Q.grande)fallas.push('no hay una fachada de edificio de más de 12 paredes para probar los planos');else if(Q.grande.mezclados)fallas.push(`una fachada de ${Q.grande.paredes} paredes queda con ${Q.grande.proyectadas} proyectadas y el resto en lámina: se ve una línea en cada corte (2026-12-15)`);
  if(Q.chica&&Q.chica.proyectadas!==Q.chica.paredes)fallas.push(`una fachada de ${Q.chica.paredes} paredes no se proyecta entera (${Q.chica.proyectadas})`);}
// (LO DE ADELANTE TAPA, en seco —2026-11-28—: dos paredes paralelas, la de adelante con una ventana. Por la ventana, sin tapa el rayo llega
// a la de atrás —así se pintaba a través—; con tapa, nada. Por el muro, la de adelante. En los dos órdenes de la lista)
{await import('./sin-pantalla.mjs');const {porRayo}=await import('../../src/lib/recuadro3d.js'),W=(z,huecos)=>({numero:'p'+z,n:[0,1],c:{x:0,z},ancho:6,alto:3,y0:0,huecos}),A=W(0,[{u0:2,u1:4,y0:1,y1:2,clase:'ventana'}]),Z=W(-3,[]),d={x:0,y:0,z:-1},hueco={x:0,y:1.5,z:8},muro={x:2.5,y:1.5,z:8};
 if(porRayo([A,Z],hueco,d)?.w!==Z)fallas.push('sin tapa, el rayo por una ventana no llega a la pared de atrás (la comprobación no mide nada)');
 for(const ws of [[A,Z],[Z,A]]){if(porRayo(ws,hueco,d,null,true))fallas.push('con tapa, el rayo pinta a través de una ventana');if(porRayo(ws,muro,d,null,true)?.w!==A)fallas.push('con tapa, el rayo al muro no da la pared de adelante');}}
if(B.obra&&!(B.huecos>0))fallas.push('no se probó ningún hueco del edificio contra el pincel');if(B.atraviesa>0)fallas.push(`el pincel pinta a través de ${B.atraviesa} de ${B.huecos} huecos (ventanas, puertas)`);
if(C.paleta){const P=C.paleta;if(!P.selector||P.indice<1||P.despues!==P.antes+1||P.pincel!==P.indice)fallas.push('«+ Color» con el hexadecimal no agrega el color a la paleta (ni lo elige)');
 if(!(P.pintados>0))fallas.push('con el color nuevo y la punta en círculo, el trazo no pinta');if(!P.cambia)fallas.push('cambiar el color de la paleta no repinta lo hecho con él');if(P.quitarPintado)fallas.push('se dejó quitar un color pintado');
 if(!(P.reabre?.indice>0)||P.reabre.pintados!==P.pintados)fallas.push('al guardar y reabrir, la paleta propia o lo pintado con ella no siguen');}
{const Mo=r.monedas||{};if(Mo.sinBoton||!Mo.dia||Mo.paquetes!==3||!Mo.cierra)fallas.push(`el saldo no abre la tienda de monedas con las del día y los paquetes, o Esc no la cierra (${JSON.stringify(Mo)})`);}
if((C.herramientas||[]).join(',')!=='Elegir baldosas,Lápiz,Borrador,Balde,Girar,Deshacer,Rehacer,Baldosas')fallas.push(`el panel no tiene sólo lápiz, borrador, balde y girar, con deshacer, rehacer y la cuadrícula (${(C.herramientas||[]).join(', ')})`);
if(C.herramientas&&(!C.punta||C.punta.deslizador!==75||C.punta.teclas!==75))fallas.push(`la punta no llega justo a la cuarta parte de un piso, 75 cm = 75 px de 1 cm (deslizador ${C.punta.deslizador}, con ] ${C.punta.teclas})`);
if(C.herramientas&&!C.iconos)fallas.push('las herramientas no son íconos (llevan texto, o les falta el dibujo)');
{const K=C.contorno;if(!K?.radio)fallas.push('no se pudo dibujar el círculo sobre el techo (la prueba del contorno no mide nada)');
 else{if(!(K.aro>0))fallas.push('el círculo con el lápiz no pinta');if(!(K.adentro>0))fallas.push('el balde dentro del círculo no llena');
  if(!(K.afuera>=K.fondo-K.aro-K.adentro-2&&K.afuera>K.fondo*.3))fallas.push(`el balde se sale del círculo cerrado (afuera quedan ${K.afuera} de ${K.fondo})`);}
 const P=C.puntico;if(K?.radio&&(!P||P.raton!=='none'||!P.visible||P.color!==P.elegido))fallas.push(`con el lápiz sobre la pared, el cursor no es sólo el puntico del color elegido (${JSON.stringify(P)})`);}
if(!C.compacta||C.compacta.mal)fallas.push('una pared guarda colores que no usa');

if(C.mira!=='casa')fallas.push(`la casa no se señala (${C.mira})`);if(!C.obra||!C.panel||C.editor2d)fallas.push('«Sí, pintar» no deja la casa en la obra 3D (o abre el plano 2D)');
else{if(C.obra.paredes!==C.pedidas)fallas.push(`la obra de la casa trae ${C.obra.paredes} paredes de ${C.pedidas}`);if(!C.acostadas?.includes('techo')||!C.acostadas?.includes('terraza'))fallas.push('la obra de la casa no trae su techo y su terraza');
 if(!C.punto||!(C.trazo>0))fallas.push('un trazo sobre la fachada no pinta');if(C.trasDeshacer!==0)fallas.push('deshacer no quita el trazo');if(C.trasRehacer!==C.trazo)fallas.push('rehacer no lo devuelve');
 if(!C.salto?.hay)fallas.push('no se encontró en la pantalla una línea que cruce de una pared a otra (el trazo rápido no se midió)');else if(!(C.salto.lento>0&&C.salto.rapido>=C.salto.lento*.85))fallas.push(`un trazo rápido que cruza de una pared a otra se corta: pinta ${C.salto.rapido} px y el lento ${C.salto.lento}`);
 if(!(C.balde>=C.techo*.9))fallas.push(`el balde no llena el techo (${C.balde} de ${C.techo})`);if(!(C.rueda<.8))fallas.push(`la rueda no acerca (${C.rueda})`);
 if(C.sinPlano?.boton||C.sinPlano?.editor2d||C.sinPlano?.verPlano!=='undefined')fallas.push('todavía hay «Ver en plano» o editor 2D en la obra');
 if(C.fin?.obra||C.fin?.editor||C.fin?.pintando)fallas.push('«Listo» no vuelve a caminar');
 {const Q=C.borrador;if(Q?.mezclados)fallas.push(`${Q.mezclados} planos con paredes proyectadas y otras en su lámina: se ve una línea entre las dos (2026-12-15)`);if(!Q||!(Q.propios>8)||Q.vistos!==Q.propios)fallas.push(`el borrador de más de 8 paredes no se ve entero al volver a caminar (${JSON.stringify(Q||null)})`);}if(!C.reabre)fallas.push('al reabrir la casa no está lo pintado');}
if(B.obra){const U=B.cupo;if(!U||!(U.obra>0)||U.cupo!==4||!/Baldosas:/.test(B.cupoPanel||''))fallas.push(`la obra no dice cuántas baldosas usa de su cupo (${JSON.stringify(U)} · «${B.cupoPanel}»)`);}
if(B.obra){const T=B.tope||{},L=B.elegir||{};
 {const K=B.baldeCruza;if(!K)fallas.push('no se midió el balde de pared a pared');else if(!(K.tocan>=2&&K.llenas===K.tocan))fallas.push(`el balde no llena la baldosa elegida en todas las paredes que toca (${K.llenas} de ${K.tocan})`);}
 {const Z=B.lienzo;if(!Z||!Z.tocan||Z.limpias!==Z.tocan||!Z.afuera||Z.oscuras!==Z.afuera||Z.verdes!==Z.tocan||!Z.cursorBalde||Z.sucios)fallas.push(`al pintar, lo elegido no queda como lienzo limpio, o al elegir no vuelve el verde, o el balde no tiene su ícono (${JSON.stringify(Z||null)})`);}
 {const U=B.debajo;if(!U||!U.paredes||U.bien!==U.paredes)fallas.push(`el sombreado de las elegidas no va debajo de la pintura (${U?.bien??'—'} de ${U?.paredes??'—'} paredes)`);}
 {const S=B.senal||{};if(!S.hay)fallas.push('no se encontró una baldosa que cruce varias paredes (la marca de la baldosa entera no se midió)');else if(!(S.tocan>=2&&S.marcadas===S.tocan)||S.cuadro)fallas.push(`al señalar con «Elegir», la baldosa no se marca entera en las paredes que toca (${S.marcadas} de ${S.tocan}${S.cuadro?', y sale el cuadro de una sola pared':''})`);}
 if(L.herramienta!=='elegir'||!/elige las baldosas/i.test(L.estado||''))fallas.push(`la obra nueva no empieza pidiendo elegir las baldosas (${JSON.stringify(L)})`);
 if(L.sinElegir!==0)fallas.push(`sin elegir baldosas, el lápiz pinta (${L.sinElegir} px)`);if(!(L.despues>0))fallas.push('un clic con «Elegir» no elige la baldosa');
 if(!T.hay)fallas.push('no se encontró una baldosa vacía sin elegir para probar el cupo');else{
 if(!T.justo||T.justo.elegida||!/compra más/.test(T.justo.alElegir||'')||T.justo.pinto!==0||!/no está elegida/.test(T.justo.alPintar||''))fallas.push(`con el cupo lleno, se elige otra baldosa o el balde pinta fuera de las elegidas (${JSON.stringify(T.justo)})`);
 if(!T.uno||!T.uno.elegida||!(T.uno.pinto>0)||T.uno.pinto>T.uno.baldosa||T.uno.usadas!==T.uno.cupo)fallas.push(`con una baldosa de cupo, no se elige o el balde se sale de ella (${JSON.stringify(T.uno)})`);}}
if(B.obra){const K=B.baldosas||{};if(!(K.con>0&&K.lineas>0))fallas.push(`la obra del edificio no muestra dónde van las baldosas (líneas de baldosa: ${JSON.stringify(K)})`);if(!K.apagadas||!K.prendidas)fallas.push('las líneas de las baldosas no se apagan y se prenden con la cuadrícula');}
if(B.mira!=='edificio')fallas.push(`el edificio no se señala (${B.mira})`);else{if(B.obra!==B.pedidas)fallas.push(`la obra del edificio trae ${B.obra} paredes de ${B.pedidas}`);if(!(B.pinta>0))fallas.push('en el edificio no se pinta');if(B.fin?.obra||B.fin?.pintando)fallas.push('al cerrar la obra del edificio no se vuelve a caminar');}
for(const e of r.errores||[])fallas.push('error de la página: '+e);
console.log(`obra · casa: ${C.obra?.paredes??'—'} paredes (${(C.acostadas||[]).join(' y ')}), trazo ${C.trazo} px, de pared a pared de un salto ${C.salto?.rapido??'—'} px y despacio ${C.salto?.lento??'—'}, balde ${C.balde} de ${C.techo}, rueda a ${C.rueda} · edificio: ${B.obra??'—'} de ${B.pedidas??'—'} paredes, ${B.pinta} px, ${B.huecos??'—'} huecos probados y ${B.atraviesa??'—'} atravesados`);
console.log(`  elegir: al señalar una baldosa que cruza ${B.senal?.tocan??'—'} paredes se marca en ${B.senal?.marcadas??'—'} · el balde en ella la llena en ${B.baldeCruza?.llenas??'—'} de ${B.baldeCruza?.tocan??'—'} (${B.baldeCruza?.pint??'—'} px) · empieza con «${B.elegir?.herramienta}», sin elegir el lápiz pinta ${B.elegir?.sinElegir??'—'} px, con un clic ${B.elegir?.despues??'—'} elegida · cupo: «${B.cupoPanel||'—'}» · con el cupo lleno ${B.tope?.justo?.elegida?'SE ELIGE':'no se elige'} y el balde pinta ${B.tope?.justo?.pinto??'—'} px; con una más, ${B.tope?.uno?.pinto??'—'} px de ${B.tope?.uno?.baldosa??'—'} y usa ${B.tope?.uno?.usadas??'—'} de ${B.tope?.uno?.cupo??'—'}`);
console.log(`  lienzo: ${B.lienzo?`pintando, la elegida limpia en ${B.lienzo.limpias} de ${B.lienzo.tocan} paredes y ${B.lienzo.oscuras} de ${B.lienzo.afuera} no elegidas en sombra; eligiendo, verde en ${B.lienzo.verdes}; el balde ${B.lienzo.cursorBalde?'con':'SIN'} su ícono; ${B.lienzo.cortes??0} cortes de pared sobre ella y ${B.lienzo.sucios??0} píxeles de línea adentro`:'—'}`);
console.log(`  baldosas: ${B.baldosas?`${B.baldosas.con} de ${B.baldosas.afuera} paredes de afuera con sus líneas de baldosa (${B.baldosas.lineas} líneas)`:'—'}`);
console.log(`  contorno: ${C.contorno?.radio?`círculo de ${C.contorno.radio} px en pantalla, ${C.contorno.aro} px de aro, el balde llenó ${C.contorno.adentro} adentro y afuera quedan ${C.contorno.afuera} de ${C.contorno.fondo}`:'—'} · puntico: ${JSON.stringify(C.puntico||null)}`);
console.log(`  planos: ${r.planos?.grande?`fachada de ${r.planos.grande.paredes} paredes, ${r.planos.grande.proyectadas} proyectadas, ${r.planos.grande.mezclados} planos mezclados`:'—'}${r.planos?.chica?`; una de ${r.planos.chica.paredes}, ${r.planos.chica.proyectadas} proyectadas`:''}`);
console.log(`  borrador: ${C.borrador?`${C.borrador.propios} paredes pintadas, ${C.borrador.vistos} se ven (${C.borrador.proyectados} proyectadas, el resto en su lámina; ${C.borrador.mezclados??'—'} planos mezclados)`:'—'}`);
console.log(`  paleta: ${C.paleta?`${C.paleta.antes-1} → ${C.paleta.despues-1} colores con #123abc, ${C.paleta.pintados} px con la punta de 9, cambiar ${C.paleta.cambia?'repinta':'—'}, al reabrir ${C.paleta.reabre?.pintados??'—'} px`:'—'}`);
console.log(`  sólo los colores usados: ${C.compacta?`${C.compacta.paredes} paredes, ${C.compacta.conPaleta} con paleta propia, ${C.compacta.colores} colores entre todas (el mural tiene ${C.compacta.mural})`:'—'}`);
if(!B.obra)console.log('  edificio sin abrir:',JSON.stringify({q0:B.q0,ra:B.ra,lote:B.lote}));
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);
process.exitCode=fallas.length?1:0;
