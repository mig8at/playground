// EL EDITOR DE TU CUBO, MEDIDO (2026-12-05, Miguel: «sí, el editor»). En node:
//  · el diseño (engine/cubo-diseno.js, el bloque alto: lados de 64 × 128) va y vuelve por su texto igual; un patrón, las estampas y copiar una cara hacen lo que dicen; un texto
//    roto, con un color fuera de la paleta o demasiado largo no se acepta; el trazo grueso no deja huecos ni pasa de su cara; un diseño de
//    del cubo de antes (16 o 32 px por cara) va agrandado a la cabeza; los patrones pintan la ropa;
//  · el servidor (servidor/pintura.mjs, base en memoria) guarda el cubo de un jugador y sube su versión; la presencia manda esa versión; `cubos`
//    devuelve los diseños pedidos; un nombre con cuenta no guarda su cubo sin su sesión.
// En el navegador (con el servidor del juego en :5181):
//  · U abre el editor —la cruz de las seis caras y el cubo girando—; un patrón y dos estampas lo cambian; «Guardar» lo cierra, tu cubo lleva el
//    diseño y el servidor lo tiene;
//  · otro jugador con su cubo guardado aparece delante: su versión llega con la presencia, el juego pide su diseño UNA vez y lo pinta en su lugar
//    del atlas (se lee el color de un píxel de su espalda en el atlas).
// Uso: node harness/pruebas/validar-cubo-editor.mjs [captura.png]   (con el servidor del juego en :5181)
import {abrir} from '../../servidor/pintura.mjs';
import {abrirNavegador} from './navegador.mjs';
import {GRAFITI} from '../../src/engine/grafiti.js';
import * as M from '../../src/engine/cubo-diseno.js';
import fs from 'node:fs';
const CAPTURA=process.argv[2]||null;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const R={};
// EL MOTOR
{const D=M.disenoDeFabrica();M.patron(D,'rayas',6);M.estampar(D,'gafas',1);M.estampar(D,'numero',2,7);M.copiarCara(D,M.CARA.frente,M.CARA.izquierda);const t=M.aTextoDiseno(D),D2=M.deTextoDiseno(t),U=M.DISENO.cara/32,C=M.DISENO.cara;// (U: píxeles por unidad de dibujo —las estampas y patrones están en 32 unidades—)
 if(!D2||D2.g.d.some((v,i)=>v!==D.g.d[i])||D2.base!==D.base)falla('el diseño no vuelve igual de su texto',{t:t.slice(0,60)});
 if(M.colorDe(D,M.CARA.derecha,5*U,M.CUELLO+8*U)!==6||M.colorDe(D,M.CARA.derecha,1*U,M.CUELLO+8*U)!==0||M.colorDe(D,M.CARA.derecha,5*U,8*U)===6)falla('las rayas no quedan en la ropa (o pisan la cabeza)',{});
 {let n=0;for(let y=7*U;y<17*U;y++)for(let x=0;x<M.DISENO.cara;x++)if(M.colorDe(D,M.CARA.frente,x,y)===1)n++;if(n<60*U*U)falla('las gafas no quedan en el frente',{n});}
 if(!D.g.d.some((v,i)=>v===2))falla('el número no quedó en la espalda',{});
 for(let y=0;y<M.DISENO.cara;y++)for(let x=0;x<M.DISENO.cara;x++)if(M.colorDe(D,M.CARA.izquierda,x,y)!==M.colorDe(D,M.CARA.frente,x,y)){falla('copiar el frente a la izquierda no la dejó igual',{x,y});y=99;break;}
 {const E=M.nuevoDiseno();M.pinta(E,M.CARA.frente,3,4,5,true);if(M.colorDe(E,M.CARA.frente,M.DISENO.cara-4,4)!==5)falla('el espejo no pinta el píxel de enfrente',{});}
 {const E=M.nuevoDiseno();M.trazo(E,M.CARA.frente,0,10,C-1,10,5,2);let n=0;for(let x=0;x<M.DISENO.cara;x++)if(M.colorDe(E,M.CARA.frente,x,10)===5&&M.colorDe(E,M.CARA.frente,x,11)===5)n++;if(n!==M.DISENO.cara)falla('el trazo de grosor 2 deja huecos o no es de 2 px',{n});
  M.trazo(E,M.CARA.tapa,C-2,3,C+8,3,6,4);if(M.colorDe(E,M.CARA.tapa,C-1,3)!==6||E.g.d.filter(v=>v===6).length>4*4)falla('el pincel grueso se pasa de la cara',{});}
 {const viejo='0~'+'1'+(48*32).toString(36),D=M.deTextoDiseno(viejo);if(!D||D.g.d.length!==M.DISENO.ancho*M.DISENO.alto||M.colorDe(D,M.CARA.frente,5,5)!==1||M.colorDe(D,M.CARA.tapa,60,60)!==1||M.colorDe(D,M.CARA.frente,5,M.CUELLO+5)!==0)falla('un diseño de 16 px del cubo no va agrandado a la cabeza',{});}
 {const de32='0~32~'+'0'+(96*31).toString(36)+'.3'+(96).toString(36)+'.0'+(96*32).toString(36),D=M.deTextoDiseno(de32);if(!D||D.g.d.length!==M.DISENO.ancho*M.DISENO.alto||D.g.d.filter(v=>v===3).length!==96*4||M.colorDe(D,M.CARA.derecha,0,62)!==3)falla('un diseño de 32 px guardado antes no se lee al doble',{});}
 if(M.validarDiseno('0~zz').ok||M.validarDiseno('0~'+(GRAFITI.paleta.length).toString(32)+'1536').ok||M.validarDiseno('x'.repeat(M.DISENO.maxTexto+1)).ok)falla('se aceptó un diseño roto, con un color de más o demasiado largo',{});
 R.bytes=t.length;}
// EL SERVIDOR
{const B=abrir(':memory:'),C='1|3',t=M.aTextoDiseno(M.disenoDeFabrica()),a=B.cubo({ciudad:C,usuario:'ana',diseno:t}),b=B.cubo({ciudad:C,usuario:'ana',diseno:t});
 if(!a.ok||a.v!==1||b.v!==2)falla('guardar el cubo no sube su versión',{a,b});
 B.presencia({ciudad:C,usuario:'ana',x:0,y:0,z:0,yaw:0},1000);const p=B.presencia({ciudad:C,usuario:'beto',x:1,y:0,z:1,yaw:0},1100);if(p.otros[0]?.v!==2)falla('la presencia no manda la versión del cubo',p);
 const c=B.cubos({ciudad:C,usuario:'beto',usuarios:['ana','nadie']});if(c.cubos?.ana?.d!==t||c.cubos.nadie)falla('cubos no devuelve el diseño pedido',c);
 if(B.cubo({ciudad:C,usuario:'ana',diseno:'0~zz'}).ok)falla('el servidor guardó un diseño roto',{});
 const k=B.registrar({usuario:'dani',clave:'clavedani'});if(B.cubo({ciudad:C,usuario:'dani',diseno:t}).ok||!B.cubo({ciudad:C,usuario:'dani',token:k.token,diseno:t}).ok)falla('un nombre con cuenta guardó su cubo sin su sesión (o no pudo con ella)',{});B.cerrar();}
// EN EL NAVEGADOR
const URL='http://localhost:5181',YO='prueba-editor-cubo',OTRO='prueba-cubo-otro',A0={x:147.5,z:90,yaw:2.2};
const post=o=>fetch(URL+'/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:'1|3',...o})}).then(r=>r.json()).catch(()=>null);
const nav=await abrirNavegador({ancho:1280,alto:800});
try{const p=await nav.abrir(`${URL}/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=${YO}`);
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.recuadro&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await new Promise(r=>setTimeout(r,2000));return 1})()`,{tiempo:300000});
 // (el editor: U lo abre; un patrón y dos estampas; guardar)
 R.editor=JSON.parse(await p.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms)),d=window.__demo;window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyU',bubbles:true}));await W(800);
  const ed=document.querySelector('.cubo-editor'),cruz=ed?.querySelector('.cruz canvas'),vista=ed?.querySelector('canvas.vista');const out={abre:!!ed,cruz:cruz?[cruz.width,cruz.height]:null,vista:!!vista};if(!ed)return JSON.stringify(out);
  const boton=t=>[...ed.querySelectorAll('button')].find(b=>b.textContent.trim()===t);ed.querySelectorAll('.paleta')[0].querySelectorAll('button')[6].click();boton('Rayas')?.click();ed.querySelectorAll('.paleta')[0].querySelectorAll('button')[1].click();boton('Gafas')?.click();boton('Número')?.click();await W(400);
  out.pintados=+(ed.querySelector('.cruz small')?.textContent.match(/\\d+/)?.[0]||0);${CAPTURA?"await W(600);":""}return JSON.stringify(out);})()`,{tiempo:30000}));
 if(!R.editor.abre)falla('U no abre el editor del cubo',R.editor);else{if(!R.editor.vista||!R.editor.cruz)falla('al editor le falta la cruz o el cubo girando',R.editor);if(!(R.editor.pintados>200))falla('el patrón y las estampas no cambiaron el diseño',R.editor);}
 if(CAPTURA)fs.writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));
 R.guarda=JSON.parse(await p.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms)),d=window.__demo,ed=document.querySelector('.cubo-editor');[...(ed?.querySelectorAll('button')||[])].find(b=>b.textContent.trim()==='Guardar')?.click();for(let i=0;i<30&&d.editorCubo;i++)await W(200);
  return JSON.stringify({cerrado:!d.editorCubo,diseno:(d.avatar?.diseno||'').length,error:d.editorCubo?.error||null});})()`,{tiempo:30000}));
 if(!R.guarda.cerrado)falla('«Guardar» no cerró el editor',R.guarda);if(!R.guarda.diseno)falla('tu cubo no quedó con el diseño',R.guarda);
 {const c=await post({accion:'cubos',usuario:YO,usuarios:[YO]});R.servidor={v:c?.cubos?.[YO]?.v||0,bytes:c?.cubos?.[YO]?.d?.length||0};if(!R.servidor.v)falla('el servidor no tiene tu cubo',R.servidor);}
 // (otro jugador con su cubo guardado —la espalda entera de rojo— aparece delante)
 {const D=M.disenoDeFabrica();M.llena(D,M.CARA.espalda,3);const g=await post({accion:'cubo',usuario:OTRO,diseno:M.aTextoDiseno(D)});R.otroGuardado=g?.v||0;}
 const dir={x:-Math.sin(A0.yaw),z:-Math.cos(A0.yaw)},P1={x:+(A0.x+dir.x*6).toFixed(2),z:+(A0.z+dir.z*6).toFixed(2)};
 for(let fin=Date.now()+4000;Date.now()<fin;){await post({accion:'presencia',usuario:OTRO,y:0,yaw:0,anda:0,...P1});await new Promise(r=>setTimeout(r,200));}
 R.otro=JSON.parse(await p.evaluar(`(()=>{const d=window.__demo,V=d.vecinos,q=V.people.find(q=>q.u===${JSON.stringify(OTRO)});if(!q)return JSON.stringify({esta:false});
  const A=V.ATLAS,C=V.CUBO,cara=C.pixeles,lugar={x:(q.lugar%A.columnas)*C.ancho,y:Math.floor(q.lugar/A.columnas)*C.alto},px=lugar.x+3*cara+cara/2,py=lugar.y+(C.alto-1-cara)/* (la espalda: cuarta columna del lienzo del bloque, a media altura) */,i=(py*A.lado+px)*4,dt=V.atlas.image.data;
  return JSON.stringify({esta:true,v:q.v,pedidos:V.pedidosCubos,espalda:[dt[i],dt[i+1],dt[i+2]]});})()`));
 if(!R.otro.esta)falla('el otro jugador no apareció',R.otro);else{if(R.otro.v!==R.otroGuardado)falla('al otro jugador no le llegó la versión de su cubo',{...R.otro,guardado:R.otroGuardado});
  const rojo=[0xe2,0x43,0x3b];if(R.otro.espalda.some((c,k)=>Math.abs(c-rojo[k])>2))falla('el atlas no tiene el diseño del otro jugador (su espalda no es roja)',R.otro);if(!(R.otro.pedidos>=1))falla('el juego no pidió el diseño del otro jugador',R.otro);}
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`cubo editor · un diseño con rayas, gafas, número y una cara copiada: ${R.bytes} bytes · el editor abre con la cruz y el cubo girando, ${R.editor?.pintados??'—'} píxeles pintados · guardado: versión ${R.servidor?.v??'—'} en el servidor (${R.servidor?.bytes??'—'} bytes) · el otro jugador: versión ${R.otro?.v??'—'}, pedido ${R.otro?.pedidos??'—'} vez, espalda ${R.otro?.espalda?.join(',')??'—'} en el atlas`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
