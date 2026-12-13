// PINTAR Y PUBLICAR UNA OBRA: se para frente a un edificio, lo señala con Mayús y clic, «Sí, pintar»; elige un color; elige sus baldosas con
// T —la obra lo pide antes de pintar—, compra una más y la elige; pinta dos trazos con el ratón —sólo quedan en lo elegido— y cambia su
// color con el balde (G); publica y su obra queda.
export const titulo='Pintar y publicar una obra';
export const descripcion='Elige un edificio con Mayús, elige sus baldosas (compra una más), pinta dos trazos, cambia su color con el balde y publica.';
// (entrar, señalar un edificio que se deje pintar y abrir su obra: también lo usa 4-sin-monedas.mjs)
export async function abrirObra(J){
 const cx=J.ancho/2,cy=J.alto/2;
 await J.paso('Abre la ciudad',()=>J.entrar());
 // (los edificios con una fachada ancha en la planta baja: frente a cada uno, a 10 m, hasta que uno se deje pintar)
 const candidatos=await J.json(`const vistos=new Set(),out=[];for(const w of __demo.paredesTodas()){if(w.clase!=='exterior'||typeof w.lote!=='number'||w.nivel!==0||w.plano||w.ancho<5||vistos.has(w.lote))continue;
  vistos.add(w.lote);out.push({lote:w.lote,c:{x:w.c.x,z:w.c.z},n:w.n});}return out.slice(0,12);`);
 // (señala uno, dice «Sí, pintar» y espera la obra; si no abre —otro ya pintó ese edificio, por ejemplo, y el juego lo avisa abajo—, sigue
 // con el siguiente: los recorridos comparten la base y el de antes pudo haber publicado ahí)
 const saltados=[];
 const elegido=await J.paso('Señala un edificio con Mayús y clic, y dice «Sí, pintar»',async()=>{for(const C of candidatos){
   await J.irA({x:C.c.x+C.n[0]*10,z:C.c.z+C.n[1]*10,mira:{x:C.c.x,z:C.c.z},cabeceo:.15});
   await J.mantener('ShiftLeft');await J.espera(900);await J.clicEn(cx,cy);await J.soltar('ShiftLeft');
   const hay=await J.esperar(`document.querySelector('.pregunta')`,{ms:3000}).catch(()=>false);if(!hay)continue;
   if(!(await J.dondeEsta({texto:'Sí, pintar'}))){await J.clic({texto:'Cerrar'}).catch(()=>J.clic({texto:'No'}));await J.espera(400);continue;}
   const nombre=await J.texto('.pregunta b')||'';await J.clic({texto:'Sí, pintar'});
   await J.ver(`(window.__avisoObra='',1)`);const abrio=await J.esperar(`(window.__avisoObra=document.querySelector('.accion')?.textContent||window.__avisoObra,document.querySelector('.obra')&&__demo.obra)`,{ms:12000}).catch(()=>false);
   if(abrio){await J.espera(1500);return `lote ${C.lote}: ${nombre}`+(saltados.length?` (antes, ${saltados.join(' · ')})`:'');}
   saltados.push(`lote ${C.lote}: «${await J.ver('window.__avisoObra')||'no abrió, sin aviso'}»`);}
  throw Error(`ninguno de los ${candidatos.length} edificios se dejó pintar${saltados.length?': '+saltados.join(' · '):''}`);});
 await J.paso('Se abre la obra',()=>J.texto('.obra .cab b'));
 return elegido;}
// (un punto de la pantalla en una baldosa que todavía no está elegida —también lo usa 4-sin-monedas.mjs—; null si no hay)
export const sinElegir=J=>J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),O=__demo.OBRA;for(let y=120;y<=${J.alto-80};y+=20)for(let x=60;x<=${J.ancho-420};x+=20){const b=O.bajo({clientX:R.left+x,clientY:R.top+y});if(!b||!b.l.bald)continue;
  const D=b.l.bald.userData.D;if(!O.elegidas.has(D.u.pieza+':'+Math.floor((D.u.c0+b.c)/D.B)+':'+Math.floor((D.u.f0+b.f)/D.B)))return {x,y};}return null;`);
export async function recorrer(J){
 const cx=J.ancho/2,cy=J.alto/2;
 const elegido=await abrirObra(J);
 await J.paso('Elige un color de la paleta',async()=>{await J.clic('.obra .paleta button:nth-child(5)');await J.esperar(`document.querySelector('.obra .paleta button:nth-child(5).on')`,{ms:2000,que:'el color elegido'});});
 // (dos tramos de pared: filas de la pantalla con un tramo largo que se pueda pintar —lo que una persona ve antes de pintar—)
 const tramos=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),ok=(x,y)=>!!__demo.OBRA.bajo({clientX:R.left+x,clientY:R.top+y}),out=[];
   for(const y of [${cy},${cy-60},${cy+60},${cy-120},${cy+120},${cy-180},${cy+180}]){let a=null,mejor=null;for(let x=60;x<${J.ancho-420};x+=8){if(ok(x,y)){a??=x;if(!mejor||x-a>mejor.b-mejor.a)mejor={y,a,b:x};}else a=null;}
    if(mejor&&mejor.b-mejor.a>=250&&!out.some(t=>Math.abs(t.y-y)<100))out.push(mejor);if(out.length===2)break;}return out;`);
 // (ELEGIR ANTES DE PINTAR —2026-12-12—: la obra lo pide; con «Elegir baldosas» (T) arrastra sobre el primer tramo —se frena en su cupo—;
 // compra una más y la elige con un clic)
 const elegidas=()=>J.json(`return {n:__demo.OBRA.elegidas.size,estado:__demo.obra.estado||'',usadas:__demo.obra.baldosas?.usadas,cupo:__demo.obra.baldosas?.cupo};`);
 await J.paso('Le pide elegir las baldosas y las elige con T, arrastrando',async()=>{if(!tramos.length)throw Error('no hay un tramo de pared delante');
  const r0=await elegidas();if(!/elige las baldosas/i.test(r0.estado))throw Error(`no pide elegir las baldosas: «${r0.estado}»`);
  await J.tecla('KeyT');await J.esperar(`__demo.OBRA.herramienta.value==='elegir'`,{ms:2000,que:'«Elegir baldosas»'});const t=tramos[0];await J.arrastrar([{x:t.a,y:t.y},{x:t.b,y:t.y}]);await J.espera(300);
  const r=await elegidas();if(!(r.n>0))throw Error('arrastrar con «Elegir» no eligió nada');if(r.usadas>r.cupo)throw Error(`eligió más de su cupo (${r.usadas} de ${r.cupo})`);return `${r.n} elegidas · «${r.estado}»`;});
 await J.paso('Compra una baldosa más y la elige con un clic',async()=>{const r0=await elegidas();await J.clic('.obra .cupo button');
  await J.esperar(`/Compraste/.test(document.querySelector('.obra .cuenta')?.textContent||'')`,{ms:5000,que:'«Compraste…»'});
  const pt=await sinElegir(J);if(!pt)throw Error('no hay una baldosa sin elegir en la pantalla');await J.clicEn(pt.x,pt.y);await J.espera(300);
  const r=await elegidas();if(!(r.n>r0.n))throw Error(`no eligió la baldosa comprada (${r0.n} → ${r.n})`);if(r.usadas>r.cupo)throw Error(`eligió más de su cupo (${r.usadas} de ${r.cupo})`);return `${r.n} elegidas · ${r.usadas} de ${r.cupo}`;});
 await J.paso('Pinta dos trazos con el lápiz (B)',async()=>{await J.tecla('KeyB');const n0=await J.ver('__demo.obra.n');
  for(const t of tramos)await J.arrastrar([{x:t.a,y:t.y},{x:(t.a+t.b)/2,y:t.y+6},{x:t.b,y:t.y}]);await J.espera(400);const n=await J.ver('__demo.obra.n'),B=await J.json(`return __demo.obra.baldosas;`);if(B.usadas>B.cupo)throw Error(`pintó fuera de lo elegido: usa ${B.usadas} de ${B.cupo}`);if(!(n>n0))throw Error('los trazos no pintaron');
  return `${(n-n0).toLocaleString('es-CO')} píxeles · ${await J.texto('.obra .cupo span')}`;});
 await J.paso('Cambia el color del trazo con el balde (G)',async()=>{await J.clic('.obra .paleta button:nth-child(8)');await J.tecla('KeyG');await J.esperar(`__demo.OBRA.herramienta.value==='balde'`,{ms:2000,que:'el balde elegido'});
  const t=tramos[0],n0=await J.ver('__demo.obra.n');
  // (un punto que esté pintado: el trazo es de 5 cm —unos pocos píxeles de pantalla—, y uno de al lado rellenaría la pared entera)
  const pt=await J.json(`const R=document.querySelector('canvas').getBoundingClientRect(),O=__demo.OBRA,Z=O.en.Z;for(let x=${t.a+12};x<${t.a+80};x+=2)for(let y=${t.y-4};y<=${t.y+8};y++){const b=O.bajo({clientX:R.left+x,clientY:R.top+y});if(b&&O.en.g.d[(b.l.parte.f0+b.f)*Z.cols+b.l.parte.c0+b.c])return {x,y};}return null;`);
  if(!pt)throw Error('no encontró el trazo en la pantalla');await J.clicEn(pt.x,pt.y);await J.espera(500);
  const r=await J.json(`return {n:__demo.obra.n,usa:__demo.OBRA.usado(__demo.OBRA.pincel.value)};`);if(!r.usa)throw Error('el balde no pintó con el color nuevo');if(r.n!==n0)throw Error(`el balde se salió del trazo (${n0} → ${r.n} píxeles)`);
  await J.tecla('KeyB');return 'el trazo cambió de color, sin salirse';});
 // (publicar: si se pasó de su cupo, el servidor dice cuántas faltan; las compra desde el panel y publica)
 await J.paso('Intenta publicar',async()=>{await J.clic({texto:'Publicar'});await J.espera(2500);return (await J.ver(`!!document.querySelector('.obra')`))?await J.texto('.obra .cuenta'):'publicada';});
 if(await J.ver(`!!document.querySelector('.obra')`)){
  await J.paso('Compra las baldosas que le faltan',async()=>{await J.clic('.obra .cupo button');await J.esperar(`/Compraste/.test(document.querySelector('.obra .cuenta')?.textContent||'')`,{ms:5000,que:'«Compraste…»'});return J.texto('.obra .cupo span');});
  await J.paso('Publica',async()=>{await J.clic({texto:'Publicar'});await J.esperar(`!document.querySelector('.obra')`,{ms:15000,que:'que la obra se publique y se cierre'});});}
 await J.paso('Su obra quedó publicada en la ciudad',async()=>{const r=await J.json(`const u=new URLSearchParams(location.search).get('usuario'),m=await fetch('/api/pintura?ciudad=1%7C3&usuario='+encodeURIComponent(u)).then(r=>r.json());
   return (m.murales?.disenos||[]).filter(d=>d.autor===u).map(d=>({titulo:d.titulo,paredes:d.paredes?.length??d.paredes}));`);
  if(!r.length)throw Error('no aparece publicada');return `${r.length} obra(s): «${r[0].titulo}»`;});
 return elegido;}
