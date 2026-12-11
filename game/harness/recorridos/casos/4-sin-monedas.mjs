// SIN MONEDAS PARA LAS BALDOSAS (2026-12-11, Miguel: «arma el botón»): rellena paredes enteras con el balde hasta pasarse de lo que alcanza a
// pagar con lo del día y lo inicial (una sola puede salir justo: 26 baldosas, $110.000); la obra le dice cuánto le falta y «Comprar monedas» le abre la tienda encima; compra un Cofre
// (pago de prueba), cierra con Esc, la obra ya sabe su saldo nuevo, compra las baldosas y publica.
import {abrirObra} from './3-pintar.mjs';
export const titulo='Sin monedas para las baldosas';
export const descripcion='Rellena una pared entera, la obra le dice cuánto le falta, compra monedas desde ahí, luego las baldosas, y publica.';
export async function recorrer(J){
 const cx=J.ancho/2,cy=J.alto/2;
 const elegido=await abrirObra(J);
 await J.paso('Rellena paredes enteras con el balde (G) hasta pasarse de lo que tiene',async()=>{await J.clic('.obra .paleta button:nth-child(5)');await J.tecla('KeyG');
  await J.esperar(`__demo.OBRA.herramienta.value==='balde'`,{ms:2000,que:'el balde elegido'});
  // (rellena paredes sin pintar, una por una, hasta que no le alcance: una sola puede salir justo lo que tiene)
  for(let i=0;i<12&&!(await J.ver(`!!document.querySelector('.obra .cupo button.comprar-monedas')`));i++){
   const pt=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),O=__demo.OBRA,Z=O.en.Z;for(let dy=-240;dy<=240;dy+=40)for(let dx=-560;dx<=400;dx+=40){
     const b=O.bajo({clientX:R.left+${cx}+dx,clientY:R.top+${cy}+dy});if(b&&!O.en.g.d[(b.l.parte.f0+b.f)*Z.cols+b.l.parte.c0+b.c])return {x:${cx}+dx,y:${cy}+dy};}return null;`);
   if(!pt)break;await J.clicEn(pt.x,pt.y);await J.espera(800);}
  return `${(await J.ver('__demo.obra.n')).toLocaleString('es-CO')} píxeles · ${await J.texto('.obra .cupo span')}`;});
 await J.paso('La obra le dice cuánto le falta y ofrece comprar monedas',async()=>{
  await J.esperar(`document.querySelector('.obra .cupo button.comprar-monedas')`,{ms:5000,que:'«Comprar monedas» (¿le alcanzaba?)'});
  const f=await J.texto('.obra .cupo .falta');if(!/te faltan/.test(f))throw Error(`no dice cuánto falta: «${f}»`);return f;});
 const antes=await J.texto('.obra .cupo .falta b');
 await J.paso('Toca «Comprar monedas» y la tienda se abre encima de la obra',async()=>{await J.clic('.obra .cupo button.comprar-monedas');
  await J.esperar(`document.querySelector('.monedas .total')`,{que:'la tienda de monedas'});if(!(await J.ver(`!!document.querySelector('.obra')`)))throw Error('la obra se cerró');});
 await J.paso('Compra un Cofre',async()=>{await J.clic({texto:'Cofre'});await J.esperar(`/Compraste/.test(document.querySelector('.monedas .aviso')?.textContent||'')`,{que:'«Compraste…»'});return J.texto('.monedas .total');});
 await J.paso('Cierra con Esc y la obra ya le deja comprar las baldosas',async()=>{await J.tecla('Escape');await J.esperar(`!document.querySelector('section.monedas')&&document.querySelector('.obra')`,{ms:3000,que:'que la tienda se cierre y la obra siga'});
  await J.esperar(`(b=>b&&!b.disabled&&!b.classList.contains('comprar-monedas')&&/^Comprar \\d/.test(b.textContent))(document.querySelector('.obra .cupo button'))`,{ms:5000,que:'el botón de comprar las baldosas'});
  if(await J.ver(`!!document.querySelector('.obra .cupo .falta')`))throw Error('sigue diciendo que le falta');return `le faltaban ${antes} · ${await J.texto('.obra .cupo button')}`;});
 await J.paso('Compra las baldosas que faltan',async()=>{await J.clic('.obra .cupo button');
  await J.esperar(`/Compraste/.test(document.querySelector('.obra .cuenta')?.textContent||'')`,{ms:5000,que:'«Compraste…»'});return J.texto('.obra .cupo span');});
 await J.paso('Publica',async()=>{await J.clic({texto:'Publicar'});await J.esperar(`!document.querySelector('.obra')`,{ms:15000,que:'que la obra se publique y se cierre'});});
 return elegido;}
