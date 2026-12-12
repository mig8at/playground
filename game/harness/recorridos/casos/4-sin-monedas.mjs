// SIN MONEDAS PARA LAS BALDOSAS (2026-12-11, Miguel: «arma el botón»; desde el 2026-12-12 se eligen las baldosas antes de pintar): elige
// baldosas por toda la pared con T —se frena en las 4 de su cupo y lo dice—; compra de a una hasta quedarse sin monedas; la obra le dice
// cuánto le falta para otra y «Comprar monedas» le abre la tienda encima; compra un Cofre (pago de prueba), cierra con Esc, la obra ya sabe
// su saldo nuevo; compra una más, la elige, la rellena con el balde —sin salirse de lo elegido— y publica.
import {abrirObra,sinElegir} from './3-pintar.mjs';
export const titulo='Sin monedas para las baldosas';
export const descripcion='Elige baldosas hasta su cupo, compra de a una hasta quedarse sin monedas, compra monedas desde la obra, elige otra, la rellena y publica.';
export async function recorrer(J){
 const cx=J.ancho/2,cy=J.alto/2;
 const elegido=await abrirObra(J);
 const estado=()=>J.json(`return {n:__demo.OBRA.elegidas.size,estado:__demo.obra.estado||'',usadas:__demo.obra.baldosas?.usadas,cupo:__demo.obra.baldosas?.cupo,saldo:__demo.obra.baldosas?.saldo};`);
 // (filas de la pantalla con pared: para elegir arrastrando)
 const filas=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),ok=(x,y)=>!!__demo.OBRA.bajo({clientX:R.left+x,clientY:R.top+y}),out=[];
   for(let y=${cy-320};y<=${cy+320};y+=40){let a=null,mejor=null;for(let x=40;x<${J.ancho-420};x+=6){if(ok(x,y)){a??=x;if(!mejor||x-a>mejor.b-mejor.a)mejor={y,a,b:x};}else a=null;}if(mejor&&mejor.b-mejor.a>=60)out.push(mejor);}return out;`);
 await J.paso('Elige baldosas por toda la pared con T y se frena en su cupo',async()=>{await J.tecla('KeyT');await J.esperar(`__demo.OBRA.herramienta.value==='elegir'&&__demo.obra.baldosas?.cupo!=null`,{ms:5000,que:'«Elegir baldosas» y el cupo'});
  // (cada fila empieza en una baldosa sin elegir: si empezara en una elegida, arrastrar las quitaría)
  for(let i=0;i<filas.length;i++){const pt=await sinElegir(J);if(!pt)break;await J.arrastrar([pt,{x:pt.x+300,y:pt.y}]);await J.espera(200);if(/Ya elegiste/.test((await estado()).estado))break;}
  const r=await estado();if(r.usadas!==r.cupo||!/Ya elegiste las \d+ baldosas de tu cupo/.test(r.estado))throw Error(`no se frenó en el cupo: ${r.usadas} de ${r.cupo} · «${r.estado}»`);return `${r.n} elegidas · «${r.estado}»`;});
 await J.paso('Compra baldosas de a una hasta quedarse sin monedas',async()=>{let compradas=0;
  for(let i=0;i<40&&!(await J.ver(`!!document.querySelector('.obra .cupo button.comprar-monedas')`));i++){const s0=(await estado()).saldo;await J.clic('.obra .cupo button');
   await J.esperar(`(__demo.obra.baldosas?.saldo??0)<${s0}||!!document.querySelector('.obra .cupo button.comprar-monedas')`,{ms:5000,que:'que baje el saldo'});compradas++;}
  const r=await estado();if(!(await J.ver(`!!document.querySelector('.obra .cupo button.comprar-monedas')`)))throw Error(`compró ${compradas} y la obra no ofrece comprar monedas`);
  const f=await J.texto('.obra .cupo .falta');if(!/Otra baldosa cuesta .* te faltan/.test(f))throw Error(`no dice cuánto falta para otra: «${f}»`);return `${compradas} compradas · cupo ${r.cupo} · «${f}»`;});
 await J.paso('Toca «Comprar monedas» y la tienda se abre encima de la obra',async()=>{await J.clic('.obra .cupo button.comprar-monedas');
  await J.esperar(`document.querySelector('.monedas .total')`,{que:'la tienda de monedas'});if(!(await J.ver(`!!document.querySelector('.obra')`)))throw Error('la obra se cerró');});
 await J.paso('Compra un Cofre',async()=>{await J.clic({texto:'Cofre'});await J.esperar(`/Compraste/.test(document.querySelector('.monedas .aviso')?.textContent||'')`,{que:'«Compraste…»'});return J.texto('.monedas .total');});
 await J.paso('Cierra con Esc y la obra ya le deja comprar otra',async()=>{await J.tecla('Escape');await J.esperar(`!document.querySelector('section.monedas')&&document.querySelector('.obra')`,{ms:3000,que:'que la tienda se cierre y la obra siga'});
  await J.esperar(`(b=>b&&!b.disabled&&!b.classList.contains('comprar-monedas')&&/^Comprar 1 más/.test(b.textContent))(document.querySelector('.obra .cupo button'))`,{ms:5000,que:'«Comprar 1 más»'});return J.texto('.obra .cupo button');});
 await J.paso('Compra una más y la elige con un clic',async()=>{const r0=await estado();await J.clic('.obra .cupo button');await J.esperar(`/Compraste/.test(document.querySelector('.obra .cuenta')?.textContent||'')`,{ms:5000,que:'«Compraste…»'});
  const pt=await sinElegir(J);if(!pt)throw Error('no hay una baldosa sin elegir en la pantalla');await J.clicEn(pt.x,pt.y);await J.espera(300);
  const r=await estado();if(!(r.n>r0.n))throw Error('no eligió la baldosa comprada');if(r.usadas>r.cupo)throw Error(`eligió más de su cupo (${r.usadas} de ${r.cupo})`);return `${r.n} elegidas · ${r.usadas} de ${r.cupo}`;});
 // (el balde en una baldosa elegida y vacía: la llena sin salirse de lo elegido)
 await J.paso('Rellena con el balde (G) sin salirse de lo elegido',async()=>{await J.clic('.obra .paleta button:nth-child(5)');await J.tecla('KeyG');await J.esperar(`__demo.OBRA.herramienta.value==='balde'`,{ms:2000,que:'el balde'});
  const pt=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),O=__demo.OBRA,Z=O.en.Z;for(let dy=-320;dy<=320;dy+=20)for(let dx=-600;dx<=300;dx+=20){const b=O.bajo({clientX:R.left+${cx}+dx,clientY:R.top+${cy}+dy});if(!b||!b.l.bald)continue;
    const D=b.l.bald.userData.D,k=D.u.pieza+':'+Math.floor((D.u.c0+b.c)/D.B)+':'+Math.floor((D.u.f0+b.f)/D.B);if(O.elegidas.has(k)&&!O.en.g.d[(b.l.parte.f0+b.f)*Z.cols+b.l.parte.c0+b.c])return {x:${cx}+dx,y:${cy}+dy};}return null;`);
  if(!pt)throw Error('no hay una baldosa elegida y vacía delante');const n0=await J.ver('__demo.obra.n');await J.clicEn(pt.x,pt.y);await J.espera(600);
  const r=await estado(),n=await J.ver('__demo.obra.n');if(!(n>n0))throw Error('el balde no pintó');if(r.usadas>r.cupo)throw Error(`el balde se salió de lo elegido: usa ${r.usadas} de ${r.cupo}`);return `${(n-n0).toLocaleString('es-CO')} píxeles · ${r.usadas} de ${r.cupo}`;});
 await J.paso('Publica',async()=>{await J.clic({texto:'Publicar'});await J.esperar(`!document.querySelector('.obra')`,{ms:15000,que:'que la obra se publique y se cierre'});});
 return elegido;}
