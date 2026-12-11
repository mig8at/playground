// EL TALLER: PINTAR TU CARRO EN LA CIUDAD (2026-11-27, Miguel: «al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar y
// se habilita el botón pintar»): la ciudad en el navegador sin ventana (con el servidor en 5181), con los ganchos de desarrollo:
//  · tu carro (el que la prueba compra en el salón del concesionario) abre el taller: solo en el estudio (el mundo fuera de la escena), con
//    un botón por lienzo de la carrocería, y la vista corrida a la izquierda del panel;
//  · abre derecho a pintar TODA la carrocería —la piel, lib/piel3d.js—, sin paso de elegir partes (2026-11-28);
//  · con el ratón de verdad —eventos del puntero sobre el lienzo, un trazo de punta a punta del costado— se pinta, en una sola cara;
//  · Esc sale: el mundo vuelve, la vista deja de correrse, lo pintado queda guardado en este navegador por la placa del carro y va encima de
//    él en el salón, con su textura. (Hasta el 2026-12-05 se probaba con un bus de la calle; el tráfico se borró.)
//  · los interiores: adentro de un apartamento, de un local (un cuarto sin departamento) y de una casa del monte, Mayús marca ese lugar —el
//    velo y el borde sobre sus paredes de adentro—, sale
//    la pregunta —su vista, sola sobre un plano: una escena propia sin la ciudad, que se suelta al aceptar— y «Sí, pintar» entra a su casa de
//    muñecas (los seis cortes); al salir no quedan cortes;
//  · tu carro, en el salón del concesionario: apuntarle gana al cuarto, Mayús le pone el contorno de su silueta (y al cerrar se apaga) y su
//    vista va sola sobre el plano.
// Uso: node harness/pruebas/validar-taller.mjs
import {abrirNavegador} from './navegador.mjs';
const fallas=[],nav=await abrirNavegador({ancho:1280,alto:720});let r={};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=prueba-taller');/* (otro usuario: los borradores de la prueba no le toman paredes a nadie, y se sueltan) */
 await p.evaluar(`(async()=>{try{localStorage.removeItem('mycity:vehiculos:pintura');}catch{}for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:150000});
 r=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,THREE=d.THREE,out={},cv=d.renderer.domElement,cuadro=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  // (LOS INTERIORES: adentro de un apartamento, Mayús lo marca —su contorno, un cuadro por cuarto—; la pregunta lo nombra y su vista va con el
  // corte de la casa de muñecas; «Sí, pintar» entra al apartamento cortado)
  // (tres casos: un apartamento, un cuarto sin departamento —un local— y una casa del monte; en cada uno, el jugador adentro)
  const P=d.plan,V=d.viviendas,probar=async(lugar,espera)=>{if(!lugar)return {sinLugar:true};d.player.x=lugar.x;d.player.z=lugar.z;d.player.feet=lugar.y;d.player.vy=0;d.player.ground=true;
    for(let k=0;k<4;k++)await cuadro();d.teclas.add('ShiftLeft');for(let k=0;k<3;k++)await cuadro();const m=d.mirado,SP=d.composer.passes.find(q=>q.selectedObjects),silueta=!!SP?.enabled&&(SP.selectedObjects[0]?.children.length||0)>0;d.abrirPregunta();d.teclas.delete('ShiftLeft');await cuadro();const pr=d.pregunta,V=d.vista3d,vista=!!V&&!V.S.children.includes(d.mundo.group)&&V.S.children.includes(V.cont.group);const abre=await d.aceptarPregunta();await cuadro();
    /* (2026-11-28: «Sí, pintar» abre derecho el editor con todas las paredes de ese lugar, sin el paso de elegir; el borrador se suelta) */const E=d.editor,o={tipo:m?.tipo||null,D:m?.D||null,espera,silueta,vista,suelta:!d.vista3d,titulo:pr?.titulo||null,entra:!!E,paredes:E?.paredes||0,todas:abre?.paredes||0,fuera:abre?.fuera||0,razon:abre?.razon||null,sinModo:!!d.obra&&!document.querySelector('.pasos .sig')&&!document.querySelector('.herramientas')};/* (2026-11-28: a la obra en 3D —views/demo/obra.js—, sin paso de elegir ni el plano 2D) */await d.descartarEditor();d.OBRA.cerrar();await cuadro();o.sale=!d.editor&&!document.querySelector('.pared-pixel');o.camina=!d.pintando;window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Escape',bubbles:true}));await cuadro();/* (Esc: deja el modo pintar, como el jugador) */return o;};
  const enCuarto=f=>{for(const L of P.lots){if(!L?.levels)continue;for(let n=0;n<L.levels.length;n++){const q=(L.levels[n].rooms||[]).find(q=>f(q,n,L)&&q.w>3&&q.h>3);if(q)return {x:q.x+q.w/2,z:q.y+q.h/2,y:(d.mundo.lots.get(L.id)?.raise||0)+n*3+.05,q,L,n};}}return null;};
  const apto=enCuarto((q,n)=>q.unit!=null&&n>0),local=enCuarto(q=>q.unit==null&&q.type==='local');
  let casa=null;for(let i=0;i<V.houses.length&&!casa;i++){const h=V.houses[i];for(const [dx,dz] of [[0,0],[1,1],[-1,1],[1,-1],[-1,-1],[2,0],[0,2]]){const x=h.x+dx,z=h.z+dz;if(V.houseAt(x,z)===i&&V.dentro(x,z,h.y+1.2)){casa={x,z,y:h.y+.2,i};break;}}}
  out.adentro={apto:await probar(apto,apto&&{unidad:apto.q.unit}),local:await probar(local,local&&{cuarto:local.q.id,lote:local.L.id}),casa:await probar(casa,casa&&{casa:casa.i})};
  // (TU CARRO —2026-12-06: comprado en el configurador del concesionario, con su modelo y su color, y entregado parqueado en la calle de enfrente—:
  // apuntarle con Mayús lo marca, y su vista va sola sobre el plano)
  {const s0=d.exhibidos[0];if(s0){d.abrirCarro(s0);await cuadro();await d.comprarCarro({ref:'aurora-via',color:'rojo'});await cuadro();/* (2026-12-06: la compra va al servidor —con placa— y vuelve con lo de la ciudad; un sedán, como el del salón de antes: el trazo de la prueba está medido sobre él) */document.querySelector('.config .botones button:last-child')?.click();await cuadro();}
   const x=d.misCarros?.[0];if(!x)out.carro={sinSalon:true};else{const y0=x.y??0;let m=null;
   for(const a of [0,1.57,3.14,4.71,.78,2.35,3.92,5.5]){const px=x.x+Math.sin(a)*3.2,pz=x.z+Math.cos(a)*3.2;d.player.x=px;d.player.z=pz;d.player.feet=y0;d.player.vy=0;for(let k=0;k<3;k++)await cuadro();d.euler.set(-.3,Math.atan2(-(x.x-px),-(x.z-pz)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.teclas.add('ShiftLeft');for(let k=0;k<3;k++)await cuadro();m=d.mirado;d.teclas.delete('ShiftLeft');if(m?.mio)break;}
   let vista=false,titulo=null,silueta=false;if(m?.mio){d.teclas.add('ShiftLeft');await cuadro();{const P=d.composer.passes.find(q=>q.selectedObjects);silueta=!!P?.enabled&&P.selectedObjects.length===1;}d.abrirPregunta();d.teclas.delete('ShiftLeft');await cuadro();const V=d.vista3d;vista=!!V&&!V.S.children.includes(d.mundo.group);titulo=d.pregunta?.titulo||null;d.cerrarPregunta();}
   out.carro={mio:!!m?.mio,titulo,vista,silueta,suelta:!d.vista3d,sinSilueta:!d.composer.passes.find(q=>q.selectedObjects)?.enabled};}}
  // (EL TALLER CON TU CARRO —el que se acaba de comprar en el salón; desde el 2026-12-05 no hay buses en la calle—: abre derecho a pintar, un
  // trazo de punta a punta del costado, Esc sale; lo pintado queda guardado por su placa y va encima del carro en la calle)
  {const x=d.misCarros?.[0];if(!x)out.abre={sinCarro:true};else{d.entrarTaller({tipo:'vehiculo',mio:x,puede:true,nombre:'tu carro'});await cuadro();
  out.abre={taller:!!d.taller,fase:d.taller?.fase,partes:d.taller?.partes.length,lienzos:d.enTaller?.C.lienzos.length,mundoFuera:!d.scene.children.includes(d.mundo.group),corrida:!!d.camera.view?.enabled&&d.camera.view.offsetX>0};
  out.todo={fase:d.taller?.fase,elegidas:d.taller?.elegidas.length,partes:d.taller?.partes.length};
  if(d.taller){d.orbita.yaw=(x.ry||0)+Math.PI/2;d.orbita.pitch=.15;d.grosorTaller.value=4;d.pincelTaller.value=5;d.step(1/30);await cuadro();
  const C=d.enTaller.C,lz=C.lienzos[0],g=C.piel.geo;g.computeBoundingBox();const B=g.boundingBox,largo=B.max.z-B.min.z;C.group.updateMatrixWorld(true);const R=cv.getBoundingClientRect();
  const aPantalla=fz=>{const q=new THREE.Vector3(B.max.x,B.min.y+(B.max.y-B.min.y)*.35,B.min.z+largo*(.05+.9*fz)).applyMatrix4(C.group.matrixWorld).project(d.camera);return {x:R.left+(q.x+1)/2*R.width,y:R.top+(1-q.y)/2*R.height};};
  const ev=(t,pt,el)=>el.dispatchEvent(new PointerEvent(t,{clientX:pt.x,clientY:pt.y,button:0,buttons:t==='pointerup'?0:1,bubbles:true,pointerId:1,pointerType:'mouse'}));
  const a=aPantalla(0),b=aPantalla(1);ev('pointerdown',a,cv);for(let k=1;k<=6;k++)ev('pointermove',{x:a.x+(b.x-a.x)*k/6,y:a.y+(b.y-a.y)*k/6},window);ev('pointerup',b,window);
  const caras=new Set();lz.g.d.forEach((v,i)=>{if(v)caras.add(lz.carta[i]);});out.pinta={total:d.taller.n,caras:caras.size,largo:Math.round(largo/lz.L.px),piel:lz.L.cols+'×'+lz.L.rows,pintables:C.piel.pintables};
  const tecla=(c,o={})=>window.dispatchEvent(new KeyboardEvent('keydown',{code:c,bubbles:true,...o}));
  // (LA MISMA DINÁMICA QUE LA OBRA —2026-12-10, Miguel: «funcionaría igual que los edificios y casas»—: el panel de la obra en modo taller
  // —siete íconos, sin «Publicar», la paleta del carro—; Ctrl+Z / Ctrl+Y; «+ Color» con el hexadecimal agrega a la paleta del carro y lo
  // pintado con él se guarda con su paleta; G y un clic, el balde llena la cara)
  {const btns=()=>[...document.querySelectorAll('.obra button')],n1=d.taller.n;
   out.panel={hay:!!document.querySelector('.obra'),herr:[...document.querySelectorAll('.obra .herr button')].map(b=>b.getAttribute('aria-label')).join(','),publicar:btns().some(b=>/Publicar/.test(b.textContent)),titulo:document.querySelector('.obra .tit span')?.textContent||''};
   tecla('KeyZ',{ctrlKey:true});await cuadro();const nz=d.taller.n;tecla('KeyY',{ctrlKey:true});await cuadro();out.deshacer={antes:n1,deshecho:nz,rehecho:d.taller.n};
   btns().find(b=>b.textContent.includes('+ Color'))?.click();await cuadro();const hx=document.querySelector('.obra .hex input');if(hx){hx.value='#123abc';hx.dispatchEvent(new Event('input',{bubbles:true}));}await cuadro();
   btns().find(b=>b.textContent.includes('Agregar a mi paleta'))?.click();await cuadro();const sel=document.querySelector('.obra .paleta button.on');out.color={elegido:sel?getComputedStyle(sel).backgroundColor:null};
   const a2=aPantalla(.2),b2=aPantalla(.5);const sube=p=>({x:p.x,y:p.y-18});ev('pointerdown',sube(a2),cv);for(let k=1;k<=6;k++)ev('pointermove',sube({x:a2.x+(b2.x-a2.x)*k/6,y:a2.y+(b2.y-a2.y)*k/6}),window);ev('pointerup',sube(b2),window);await cuadro();
   await new Promise(r=>setTimeout(r,700));let G={};try{G=JSON.parse(localStorage.getItem('mycity:vehiculos:pintura')||'{}');}catch{}out.color.guardado=String(G['carro:'+x.id]?.carroceria||'').slice(0,200).includes('123abc');
   tecla('KeyG');await cuadro();const n2=d.taller.n;/* (un punto de la carrocería sin pintar: el primero de estos que cambie algo) */for(const fz of [.65,.4,.8,.3])for(const dy of [-40,-28,25,40]){if(d.taller.n!==n2)break;const pb=aPantalla(fz),q={x:pb.x,y:pb.y+dy};ev('pointerdown',q,cv);ev('pointerup',q,window);await cuadro();}out.balde={antes:n2,despues:d.taller.n,herramienta:d.herramientaTaller?.value};tecla('KeyB');}
  tecla('Escape');await cuadro();await new Promise(r=>setTimeout(r,600));
  out.sale={taller:!!d.taller,mundo:d.scene.children.includes(d.mundo.group),corrida:!!d.camera.view?.enabled};
  let guardado={};try{guardado=JSON.parse(localStorage.getItem('mycity:vehiculos:pintura')||'{}');}catch{}const clave='carro:'+x.id;out.guarda={clave:guardado[clave]?clave:null,lienzos:guardado[clave]?Object.keys(guardado[clave]):[]};
  const e=d.calcasCiudad.get(clave);out.calle={hay:!!e,textura:!!e?.c.lienzos[0]?.malla.material.map,enLaEscena:!!e?.c.group.parent?.parent,separado:e?+Math.hypot(e.c.group.position.x-x.x,e.c.group.position.z-x.z).toFixed(3):null};}}}
  try{localStorage.removeItem('mycity:vehiculos:pintura');}catch{}/* (los carros comprados se devuelven: no gastan placas de la ciudad) */for(const c of d.misCarros||[])await fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'soltarCarro',ciudad:'1|3',usuario:'prueba-taller',placa:c.placa})});return JSON.stringify(out);})()`,{tiempo:120000}));
}finally{await nav.cerrar();}
if(r.abre?.sinCarro)fallas.push('no hay un carro tuyo para probar el taller');else{
 const A=r.abre;if(!A.taller)fallas.push('el taller no abre');if(!A.partes||A.partes!==A.lienzos)fallas.push(`las partes del panel (${A.partes}) no son los lienzos (${A.lienzos})`);
 if(!A.mundoFuera)fallas.push('en el taller la ciudad sigue en la escena');if(!A.corrida)fallas.push('la vista no se corre a la izquierda del panel');
 const T=r.todo;if(T.fase!=='pintar'||T.elegidas!==T.partes)fallas.push('el taller no abre derecho a pintar todo, sin elegir partes');
 const P=r.pinta;if(P.total<P.largo*.6*2)fallas.push(`el trazo de punta a punta pintó ${P.total} píxeles (largo ${P.largo}, pincel de 4): el puntero no pinta o deja huecos`);if(P.caras!==1)fallas.push(`el trazo pintó en ${P.caras} caras de la piel: el pincel salta de una cara a otra`);
 const S=r.sale;if(S.taller)fallas.push('Esc no sale del taller');if(!S.mundo)fallas.push('al salir la ciudad no vuelve a la escena');if(S.corrida)fallas.push('al salir la vista sigue corrida');
 if(!r.guarda.clave||!r.guarda.lienzos.includes('carroceria'))fallas.push('lo pintado no queda guardado por la placa de tu carro');
 {const Q=r.panel||{};if(!Q.hay)fallas.push('el taller no usa el panel de la obra');else{if(Q.herr!=='Lápiz,Borrador,Balde,Girar,Deshacer,Rehacer,Cuadrícula')fallas.push(`el panel del taller no tiene las herramientas de la obra (${Q.herr})`);if(Q.publicar)fallas.push('el panel del taller tiene «Publicar»');if(!/Paleta del carro/.test(Q.titulo))fallas.push(`la paleta no dice que es del carro (${Q.titulo})`);}
  const D=r.deshacer||{};if(!(D.deshecho<D.antes&&D.rehecho===D.antes))fallas.push(`Ctrl+Z / Ctrl+Y no deshacen y rehacen el trazo (${JSON.stringify(D)})`);
  const K=r.color||{};if(K.elegido!=='rgb(18, 58, 188)')fallas.push(`«+ Color» con #123abc no lo agrega ni lo elige en la paleta del carro (${K.elegido})`);if(!K.guardado)fallas.push('lo pintado con el color nuevo no se guarda con la paleta del carro');
  const B2=r.balde||{};if(!(B2.despues-B2.antes>1000))fallas.push(`la G y un clic no llenan con el balde (${JSON.stringify(B2)})`);}
 const K=r.calle;if(!K?.hay)fallas.push('en la calle tu carro no lleva lo pintado');else{if(!K.textura)fallas.push('la calcomanía perdió su textura');if(!K.enLaEscena)fallas.push('la calcomanía no está en la escena');if(K.separado>.01)fallas.push(`la calcomanía no está sobre tu carro (${K.separado} m)`);}}
{const A=r.adentro||{};for(const [k,o] of Object.entries({apto:'apartamento',local:'local',casa:'casa'})){const C=A[k];if(!C||C.sinLugar){fallas.push(`no hay un ${o} para probar los interiores`);continue;}
  const e=C.espera,bien=C.tipo==='depto'&&C.D&&(e.unidad!=null?C.D.unidad===e.unidad:e.casa!=null?C.D.casa===e.casa:C.D.cuarto===e.cuarto&&C.D.lote===e.lote);if(!bien)fallas.push(`adentro del ${o}, Mayús marca otra cosa (${C.tipo} ${JSON.stringify(C.D)})`);
  if(!/^¿Quieres pintar/.test(C.titulo||''))fallas.push(`la pregunta adentro del ${o} no sale`);if(!C.entra||!C.paredes)fallas.push(`«Sí, pintar» no abre el editor con las paredes del ${o}${C.razon?' — '+C.razon:''}`);if(C.entra&&!C.sinModo)fallas.push(`«Sí, pintar» en el ${o} no va derecho a la obra en 3D (pasa por elegir, o abre el plano)`);if(!C.sale)fallas.push(`al salir del editor del ${o} queda algo a la vista`);if(!C.camina)fallas.push(`al salir del ${o} sigue el modo pintar: se vuelve a caminar (el estándar)`);if(!C.silueta)fallas.push(`adentro del ${o}, Mayús no le pone el velo y el borde a sus paredes`);if(!C.vista)fallas.push(`la vista del ${o} no va sola sobre su plano (escena propia, sin la ciudad)`);if(!C.suelta)fallas.push(`al aceptar, la vista del ${o} no se suelta`);}}
{const K=r.carro;if(!K||K.sinSalon)fallas.push('no hay un concesionario para probar tu carro');else{if(!K.mio)fallas.push('adentro del salón, apuntarle a tu carro no lo marca');if(!/tu /.test(K.titulo||''))fallas.push('la pregunta de tu carro no sale');if(!K.vista)fallas.push('la vista de tu carro no va sola sobre su plano');if(!K.suelta)fallas.push('al cerrar, la vista de tu carro no se suelta');if(!K.silueta)fallas.push('mirado con Mayús, tu carro no lleva el contorno de su silueta');if(!K.sinSilueta)fallas.push('al cerrar, el contorno de la silueta sigue prendido');}}
console.log(`taller · ${JSON.stringify(r)}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);
process.exitCode=fallas.length?1:0;
