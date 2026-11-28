// EL TALLER: PINTAR UN VEHÍCULO EN LA CIUDAD (2026-11-27, Miguel: «al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar y
// se habilita el botón pintar»): la ciudad en el navegador sin ventana (con el servidor en 5181), con los ganchos de desarrollo:
//  · «Sí, pintar» sobre un bus abre el taller: el bus solo en el estudio (el mundo fuera de la escena), el paso de las partes con un botón por
//    lienzo de la carrocería, y la vista corrida a la izquierda del panel;
//  · sin partes elegidas no se pasa a pintar; con dos, sí;
//  · con el ratón de verdad —eventos del puntero sobre el lienzo, un trazo de punta a punta del costado— se pinta, sólo en las partes elegidas;
//  · Esc vuelve a las partes y otro Esc sale: el mundo vuelve, la vista deja de correrse, lo pintado queda guardado en este navegador por
//    vehículo y en la calle va encima del bus —con su textura— y lo sigue cuando anda (en los cuadros en que se ve: oculto, no se mueve).
//  · los interiores: adentro de un apartamento, de un local (un cuarto sin departamento) y de una casa del monte, Mayús marca ese lugar —el
//    velo y el borde sobre sus paredes de adentro—, sale
//    la pregunta —su vista, sola sobre un plano: una escena propia sin la ciudad, que se suelta al aceptar— y «Sí, pintar» entra a su casa de
//    muñecas (los seis cortes); al salir no quedan cortes;
//  · tu carro, en el salón del concesionario: apuntarle gana al cuarto, Mayús le pone el contorno de su silueta (y al cerrar se apaga) y su
//    vista va sola sobre el plano.
// Uso: node harness/pruebas/validar-taller.mjs
import {abrirNavegador} from './navegador.mjs';
const fallas=[],nav=await abrirNavegador({ancho:1280,alto:720});let r={};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1');
 await p.evaluar(`(async()=>{try{localStorage.removeItem('mycity:vehiculos:pintura');}catch{}for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:150000});
 r=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,THREE=d.THREE,out={},cv=d.renderer.domElement,cuadro=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const v=d.traffic.vehicles.find(q=>q.type==='bus');if(!v)return JSON.stringify({sinBus:true});const i=d.traffic.vehicles.indexOf(v);
  d.entrarTaller({tipo:'vehiculo',v,puede:true,nombre:'el bus de prueba'});await cuadro();
  out.abre={taller:!!d.taller,fase:d.taller?.fase,partes:d.taller?.partes.length,lienzos:d.enTaller?.C.lienzos.length,mundoFuera:!d.scene.children.includes(d.mundo.group),corrida:!!d.camera.view?.enabled&&d.camera.view.offsetX>0};
  d.faseTaller('pintar');out.sinPartes=d.taller.fase;
  d.alternarParte('costado-izquierdo');d.alternarParte('techo');d.faseTaller('pintar');out.conPartes={fase:d.taller.fase,elegidas:d.taller.elegidas.length};
  // (de costado al lado del conductor —el +x del bus—, y un trazo con el puntero de punta a punta, a media altura del costado bajo las ventanas)
  d.orbita.yaw=v.yaw+Math.PI/2;d.orbita.pitch=.15;d.grosorTaller.value=4;d.pincelTaller.value=5;d.step(1/30);await cuadro();
  const C=d.enTaller.C,lz=C.lienzos.find(l=>l.p.id==='costado-izquierdo');lz.calca.updateMatrixWorld(true);const R=cv.getBoundingClientRect();
  const aPantalla=(fx,fy)=>{const q=new THREE.Vector3((fx-.5)*lz.L.cols*lz.L.px,(fy-.5)*lz.L.rows*lz.L.px,0).applyMatrix4(lz.calca.matrixWorld).project(d.camera);return {x:R.left+(q.x+1)/2*R.width,y:R.top+(1-q.y)/2*R.height};};
  const ev=(t,pt,el)=>el.dispatchEvent(new PointerEvent(t,{clientX:pt.x,clientY:pt.y,button:0,buttons:t==='pointerup'?0:1,bubbles:true,pointerId:1,pointerType:'mouse'}));
  const a=aPantalla(.04,.18),b=aPantalla(.96,.18);ev('pointerdown',a,cv);for(let k=1;k<=6;k++)ev('pointermove',{x:a.x+(b.x-a.x)*k/6,y:a.y+(b.y-a.y)*k/6},window);ev('pointerup',b,window);
  const por=Object.fromEntries(C.lienzos.map(l=>[l.p.id,l.g.d.reduce((s,x)=>s+(x?1:0),0)]));out.pinta={total:d.taller.n,porLienzo:por,ancho:lz.L.cols};
  // (Esc vuelve a las partes; otro Esc sale)
  const tecla=c=>window.dispatchEvent(new KeyboardEvent('keydown',{code:c,bubbles:true}));tecla('Escape');out.esc1=d.taller?.fase;tecla('Escape');await cuadro();await new Promise(r=>setTimeout(r,600));
  out.sale={taller:!!d.taller,mundo:d.scene.children.includes(d.mundo.group),corrida:!!d.camera.view?.enabled};
  let guardado={};try{guardado=JSON.parse(localStorage.getItem('mycity:vehiculos:pintura')||'{}');}catch{}const clave=Object.keys(guardado).find(k=>k.endsWith(':bus:'+i));out.guarda={clave:clave||null,lienzos:clave?Object.keys(guardado[clave]):[]};
  // (en la calle: la calcomanía del bus, con textura, en su lugar mientras anda)
  const e=[...d.calcasCiudad.entries()].find(([k])=>k===clave)?.[1];let lejos=0,vistos=0;const x0=v.x,z0=v.z,mide=()=>{if(!e||!e.c.group.visible)return;vistos++;lejos=Math.max(lejos,Math.hypot(e.c.group.position.x-v.x,e.c.group.position.z-v.z));};
  /* (el jugador, junto al bus: lejos, el bus se oculta y su calcomanía no se mueve —no se dibuja—; sólo cuentan los cuadros en que se ve) */
  for(let k=0;k<30*20;k++){d.traffic.update(1/30,{player:null,people:[]});if(k%15===0){d.player.x=v.x+Math.cos(v.yaw)*6;d.player.z=v.z-Math.sin(v.yaw)*6;await new Promise(r=>requestAnimationFrame(r));mide();}}
  out.calle={hay:!!e,textura:!!e?.c.lienzos.find(l=>l.p.id==='costado-izquierdo')?.calca.material.map,anduvo:+Math.hypot(v.x-x0,v.z-z0).toFixed(1),separado:+lejos.toFixed(3),vistos,enLaEscena:!!e?.c.group.parent?.parent};
  // (LOS INTERIORES: adentro de un apartamento, Mayús lo marca —su contorno, un cuadro por cuarto—; la pregunta lo nombra y su vista va con el
  // corte de la casa de muñecas; «Sí, pintar» entra al apartamento cortado)
  // (tres casos: un apartamento, un cuarto sin departamento —un local— y una casa del monte; en cada uno, el jugador adentro)
  const P=d.plan,V=d.viviendas,probar=async(lugar,espera)=>{if(!lugar)return {sinLugar:true};d.player.x=lugar.x;d.player.z=lugar.z;d.player.feet=lugar.y;d.player.vy=0;d.player.ground=true;
    for(let k=0;k<4;k++)await cuadro();d.teclas.add('ShiftLeft');for(let k=0;k<3;k++)await cuadro();const m=d.mirado,SP=d.composer.passes.find(q=>q.selectedObjects),silueta=!!SP?.enabled&&(SP.selectedObjects[0]?.children.length||0)>0;d.abrirPregunta();d.teclas.delete('ShiftLeft');await cuadro();const pr=d.pregunta,V=d.vista3d,vista=!!V&&!V.S.children.includes(d.mundo.group)&&V.S.children.includes(V.cont.group);d.aceptarPregunta();await cuadro();
    const o={tipo:m?.tipo||null,D:m?.D||null,espera,silueta,vista,suelta:!d.vista3d,titulo:pr?.titulo||null,entra:!!d.orbita,cortes:d.renderer.clippingPlanes.length};d.salirEdificio();await cuadro();o.sale=!d.orbita&&d.renderer.clippingPlanes.length===0;o.camina=!d.pintando;window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Escape',bubbles:true}));await cuadro();/* (Esc: deja el modo pintar, como el jugador) */return o;};
  const enCuarto=f=>{for(const L of P.lots){if(!L?.levels)continue;for(let n=0;n<L.levels.length;n++){const q=(L.levels[n].rooms||[]).find(q=>f(q,n,L)&&q.w>3&&q.h>3);if(q)return {x:q.x+q.w/2,z:q.y+q.h/2,y:(d.mundo.lots.get(L.id)?.raise||0)+n*3+.05,q,L,n};}}return null;};
  const apto=enCuarto((q,n)=>q.unit!=null&&n>0),local=enCuarto(q=>q.unit==null&&q.type==='local');
  let casa=null;for(let i=0;i<V.houses.length&&!casa;i++){const h=V.houses[i];for(const [dx,dz] of [[0,0],[1,1],[-1,1],[1,-1],[-1,-1],[2,0],[0,2]]){const x=h.x+dx,z=h.z+dz;if(V.houseAt(x,z)===i&&V.dentro(x,z,h.y+1.2)){casa={x,z,y:h.y+.2,i};break;}}}
  out.adentro={apto:await probar(apto,apto&&{unidad:apto.q.unit}),local:await probar(local,local&&{cuarto:local.q.id,lote:local.L.id}),casa:await probar(casa,casa&&{casa:casa.i})};
  // (TU CARRO, en el salón del concesionario —adentro de un cuarto—: apuntarle gana al cuarto, y su vista va sola sobre el plano)
  {const x=d.exhibidos[0];if(!x)out.carro={sinSalon:true};else{d.abrirCarro(x);if(!d.carroSel?.mio){d.estadoMundo.plata=1e9;d.comprarCarro();}document.querySelector('.ficha-carro .botones button:last-child')?.click();const y0=d.mundo.lots.get(x.lote)?.raise||0;let m=null;
   for(const a of [0,1.57,3.14,4.71,.78,2.35,3.92,5.5]){const px=x.x+Math.sin(a)*3.2,pz=x.z+Math.cos(a)*3.2;d.player.x=px;d.player.z=pz;d.player.feet=y0;d.player.vy=0;for(let k=0;k<3;k++)await cuadro();d.euler.set(-.3,Math.atan2(-(x.x-px),-(x.z-pz)),0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.teclas.add('ShiftLeft');for(let k=0;k<3;k++)await cuadro();m=d.mirado;d.teclas.delete('ShiftLeft');if(m?.mio)break;}
   let vista=false,titulo=null,silueta=false;if(m?.mio){d.teclas.add('ShiftLeft');await cuadro();{const P=d.composer.passes.find(q=>q.selectedObjects);silueta=!!P?.enabled&&P.selectedObjects.length===1;}d.abrirPregunta();d.teclas.delete('ShiftLeft');await cuadro();const V=d.vista3d;vista=!!V&&!V.S.children.includes(d.mundo.group);titulo=d.pregunta?.titulo||null;d.cerrarPregunta();}
   out.carro={mio:!!m?.mio,titulo,vista,silueta,suelta:!d.vista3d,sinSilueta:!d.composer.passes.find(q=>q.selectedObjects)?.enabled};}}
  try{localStorage.removeItem('mycity:vehiculos:pintura');}catch{}return JSON.stringify(out);})()`,{tiempo:120000}));
}finally{await nav.cerrar();}
if(r.sinBus)fallas.push('no hay un bus en la ciudad');else{
 const A=r.abre;if(!A.taller||A.fase!=='elegir')fallas.push('el taller no abre en el paso de las partes');if(!A.partes||A.partes!==A.lienzos)fallas.push(`las partes del panel (${A.partes}) no son los lienzos (${A.lienzos})`);
 if(!A.mundoFuera)fallas.push('en el taller la ciudad sigue en la escena');if(!A.corrida)fallas.push('la vista no se corre a la izquierda del panel');
 if(r.sinPartes!=='elegir')fallas.push('sin partes elegidas se pasa a pintar');if(r.conPartes.fase!=='pintar'||r.conPartes.elegidas!==2)fallas.push('con dos partes elegidas no se pasa a pintar');
 const P=r.pinta,izq=P.porLienzo['costado-izquierdo']||0;if(izq<P.ancho*.6)fallas.push(`el trazo de punta a punta pintó ${izq} píxeles del costado (ancho ${P.ancho}): el puntero no pinta o deja huecos`);
 for(const [k,n] of Object.entries(P.porLienzo))if(n&&k!=='costado-izquierdo'&&k!=='techo')fallas.push(`se pintó una parte no elegida (${k}: ${n})`);
 if(r.esc1!=='pintar'&&r.esc1!=='elegir')fallas.push('Esc cerró el taller desde el paso de pintar');else if(r.esc1!=='elegir')fallas.push('Esc no vuelve a las partes');
 const S=r.sale;if(S.taller)fallas.push('el segundo Esc no sale del taller');if(!S.mundo)fallas.push('al salir la ciudad no vuelve a la escena');if(S.corrida)fallas.push('al salir la vista sigue corrida');
 if(!r.guarda.clave||!r.guarda.lienzos.includes('costado-izquierdo'))fallas.push('lo pintado no queda guardado por vehículo');
 const K=r.calle;if(!K.hay)fallas.push('en la calle el bus no lleva lo pintado');else{if(!K.textura)fallas.push('la calcomanía de la calle perdió su textura');if(!K.enLaEscena)fallas.push('la calcomanía no está en la escena');if(!K.vistos)fallas.push('el bus pintado no se vio en ningún cuadro');if(K.separado>.01)fallas.push(`la calcomanía se separa del bus (${K.separado} m)`);}}
{const A=r.adentro||{};for(const [k,o] of Object.entries({apto:'apartamento',local:'local',casa:'casa'})){const C=A[k];if(!C||C.sinLugar){fallas.push(`no hay un ${o} para probar los interiores`);continue;}
  const e=C.espera,bien=C.tipo==='depto'&&C.D&&(e.unidad!=null?C.D.unidad===e.unidad:e.casa!=null?C.D.casa===e.casa:C.D.cuarto===e.cuarto&&C.D.lote===e.lote);if(!bien)fallas.push(`adentro del ${o}, Mayús marca otra cosa (${C.tipo} ${JSON.stringify(C.D)})`);
  if(!/^¿Quieres pintar/.test(C.titulo||''))fallas.push(`la pregunta adentro del ${o} no sale`);if(!C.entra||C.cortes!==6)fallas.push(`«Sí, pintar» no entra cortado al ${o}`);if(!C.sale)fallas.push(`al salir del ${o} quedan los cortes`);if(!C.camina)fallas.push(`al salir del ${o} sigue el modo pintar: se vuelve a caminar (el estándar)`);if(!C.silueta)fallas.push(`adentro del ${o}, Mayús no le pone el velo y el borde a sus paredes`);if(!C.vista)fallas.push(`la vista del ${o} no va sola sobre su plano (escena propia, sin la ciudad)`);if(!C.suelta)fallas.push(`al aceptar, la vista del ${o} no se suelta`);}}
{const K=r.carro;if(!K||K.sinSalon)fallas.push('no hay un concesionario para probar tu carro');else{if(!K.mio)fallas.push('adentro del salón, apuntarle a tu carro no lo marca');if(!/tu /.test(K.titulo||''))fallas.push('la pregunta de tu carro no sale');if(!K.vista)fallas.push('la vista de tu carro no va sola sobre su plano');if(!K.suelta)fallas.push('al cerrar, la vista de tu carro no se suelta');if(!K.silueta)fallas.push('mirado con Mayús, tu carro no lleva el contorno de su silueta');if(!K.sinSilueta)fallas.push('al cerrar, el contorno de la silueta sigue prendido');}}
console.log(`taller · ${JSON.stringify(r)}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  '+f);
process.exitCode=fallas.length?1:0;
