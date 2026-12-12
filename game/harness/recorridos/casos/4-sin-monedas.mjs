// SIN MONEDAS PARA LAS BALDOSAS (2026-12-11, Miguel: «arma el botón»): rellena una pared vacía con el balde —que para en las 4 baldosas de su
// cupo (2026-12-12)— y sigue con el lápiz, trazo a trazo, hasta pasarse de lo que alcanza a pagar con lo del día y lo inicial; la obra le dice
// cuánto le falta y «Comprar monedas» le abre la tienda encima; compra un Cofre (pago de prueba), cierra con Esc, la obra ya sabe su saldo
// nuevo, compra las baldosas y publica.
import {abrirObra} from './3-pintar.mjs';
export const titulo='Sin monedas para las baldosas';
export const descripcion='El balde para en sus 4 baldosas; sigue con el lápiz hasta pasarse de lo que tiene, la obra le dice cuánto le falta, compra monedas desde ahí, luego las baldosas, y publica.';
export async function recorrer(J){
 const cx=J.ancho/2,cy=J.alto/2;
 const elegido=await abrirObra(J);
 // (el balde no se sale de las baldosas que tiene —2026-12-12—: en una pared vacía se queda con las de su cupo, las más cercanas al clic)
 await J.paso('Rellena una pared vacía con el balde (G) y para en sus baldosas',async()=>{await J.clic('.obra .paleta button:nth-child(5)');await J.tecla('KeyG');
  await J.esperar(`__demo.OBRA.herramienta.value==='balde'&&__demo.obra.baldosas?.cupo!=null`,{ms:5000,que:'el balde elegido y el cupo'});
  const pt=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),O=__demo.OBRA,Z=O.en.Z;for(let dy=-240;dy<=240;dy+=40)for(let dx=-560;dx<=400;dx+=40){
    const b=O.bajo({clientX:R.left+${cx}+dx,clientY:R.top+${cy}+dy});if(b&&!O.en.g.d[(b.l.parte.f0+b.f)*Z.cols+b.l.parte.c0+b.c])return {x:${cx}+dx,y:${cy}+dy};}return null;`);
  if(!pt)throw Error('no hay pared vacía delante');await J.clicEn(pt.x,pt.y);await J.espera(800);
  const r=await J.json(`return {..._b(__demo.obra.baldosas),n:__demo.obra.n,estado:__demo.obra.estado};function _b(B){return {usadas:B.usadas,cupo:B.cupo};}`);
  if(!(r.n>0))throw Error('el balde no pintó nada');if(r.usadas>r.cupo)throw Error(`el balde se salió del cupo: usa ${r.usadas} de ${r.cupo}`);
  if(!/paró en el borde de tus baldosas/.test(r.estado||''))throw Error(`no avisa que paró: «${r.estado}»`);
  return `${r.n.toLocaleString('es-CO')} píxeles · ${r.usadas} de ${r.cupo} · «${r.estado}»`;});
 // (lo de más se pinta con el lápiz —no tiene tope: se compra antes de publicar—: trazos de lado a lado, fila por fila, con la punta grande)
 await J.paso('Pinta con el lápiz (B) por toda la pared hasta pasarse de lo que tiene',async()=>{await J.tecla('KeyB');for(let i=0;i<24;i++)await J.tecla('BracketRight');
  const filas=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),ok=(x,y)=>!!__demo.OBRA.bajo({clientX:R.left+x,clientY:R.top+y}),out=[];
    for(let y=${cy-320};y<=${cy+320};y+=24){let a=null,mejor=null;for(let x=40;x<${J.ancho-420};x+=6){if(ok(x,y)){a??=x;if(!mejor||x-a>mejor.b-mejor.a)mejor={y,a,b:x};}else a=null;}if(mejor&&mejor.b-mejor.a>=40)out.push(mejor);}return out;`);
  let trazos=0;for(const t of filas){if(await J.ver(`!!document.querySelector('.obra .cupo button.comprar-monedas')`))break;await J.arrastrar([{x:t.a,y:t.y},{x:t.b,y:t.y}]);trazos++;}
  await J.espera(500);return `${trazos} trazos · ${(await J.ver('__demo.obra.n')).toLocaleString('es-CO')} píxeles · ${await J.texto('.obra .cupo span')}`;});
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
