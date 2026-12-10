// DOS JUGADORES, MEDIDO (2026-11-29, Miguel: «dale» a que lo que pinta una persona lo vea otra): con la ciudad abierta en un navegador,
// OTRO guarda una pared en la base (el mismo pedido que hace el juego al pintar) y después la borra:
//  · el que mira la VE sin recargar, en menos de VER_MAX segundos (el vigía pregunta la marca cada VIGIA.cada: views/demo/pintar.js);
//  · al borrarse, deja de verla: su navegador no la vuelve a subir desde su copia vieja (lib/pinturaGuardada.js: manda la base);
//  · la marca de la base cambia con cada cosa y no cambia sola (servidor/pintura.mjs marca), sin errores de la página;
//  · POR AVISO (2026-12-08, servidor/presencia-ws.mjs «lo que se pinta»): con la conexión permanente abierta, el que mira no pregunta: el
//    servidor le avisa qué pared cambió y la pide sola —la ve en menos de AVISO_MAX s, y por aviso, no recargando toda la pintura—;
//  · EL DETALLE SEGÚN LA DISTANCIA (2026-12-08, views/demo/pintar.js): una pared pintada LEJOS llega gruesa (su grilla ×4 o ×16, no entera);
//    el que mira se acerca y en menos de CERCA_MAX s la tiene entera; borrada, se va.
// Deja la base como estaba. Uso: node harness/pruebas/validar-dos-jugadores.mjs   (con el servidor del juego en :5181)
import {abrirNavegador} from './navegador.mjs';
export const VER_MAX=12,AVISO_MAX=3,CERCA_MAX=4;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const nav=await abrirNavegador({ancho:1000,alto:700});let R={};
try{const B=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-vecino');
 const b0=JSON.parse(await B.evaluar(`(async()=>{for(let i=0;i<150&&!(window.__demo&&window.__demo.vigia&&window.__demo.vigia.marca!=null);i++)await new Promise(r=>setTimeout(r,1000));return JSON.stringify(window.__demo?.vigia||null)})()`,{tiempo:200000}));
 if(!b0?.marca)falla('el juego no llegó a leer la marca de la ciudad',{b0});
 else{R=JSON.parse(await B.evaluar(`(async()=>{const d=window.__demo;const {lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad}=await import('/src/engine/grafiti.js');
  const api=o=>fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:claveCiudad(1,3),...o})}).then(r=>r.json()),marca=()=>fetch('/api/pintura?marca=1&ciudad='+encodeURIComponent(claveCiudad(1,3))).then(r=>r.json()).then(o=>o.marca);
  const w=d.paredesTodas().find(w=>w.clase==='exterior'&&!w.plano&&!d.pintadoTiene(w.numero)&&w.ancho>3);if(!w)return JSON.stringify({sinPared:true});
  const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);let n=0;for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)if(pintar(g,c,f,3,M))n++;
  const esperar=async si=>{const t0=performance.now();for(let i=0;i<${VER_MAX*2+8};i++){await new Promise(r=>setTimeout(r,500));if(d.pintadoTiene(w.numero)===si)return (performance.now()-t0)/1000;}return null;};
  const m0=await marca(),m0b=await marca(),g1=await api({cambios:{[w.numero]:{h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)}}}),m1=await marca(),ve=await esperar(true);
  const g2=await api({cambios:{[w.numero]:null}}),m2=await marca(),deja=await esperar(false);await new Promise(r=>setTimeout(r,${8}*1000));const vuelve=d.pintadoTiene(w.numero),enBase=await fetch('/api/pintura?ciudad='+encodeURIComponent(claveCiudad(1,3))).then(r=>r.json()).then(o=>!!o.paredes?.[w.numero]);
  if(vuelve||enBase)await api({cambios:{[w.numero]:null}});
  return JSON.stringify({numero:w.numero,n,ok1:g1.ok,ok2:g2.ok,quieta:m0===m0b,cambia1:m0!==m1,cambia2:m1!==m2,queda:!enBase,ve,deja,vuelve,vistas:d.vigia.vistas,porAviso:d.vigia.porAviso,viva:d.vigia.viva,cada:d.vigia.cada})})()`,{tiempo:150000}));
  if(R.sinPared)falla('no hay una pared de afuera sin pintar para probar',{});
  else{if(!R.ok1||!R.ok2)falla('la base no guardó o no borró',R);if(!R.quieta)falla('la marca cambia sola',R);if(!R.cambia1||!R.cambia2)falla('la marca no cambia al pintar o al borrar',R);
   if(R.ve==null||R.ve>VER_MAX)falla('lo que pinta otro no se ve a tiempo',{segundos:R.ve,max:VER_MAX});
   if(!R.viva)falla('el juego no tiene la conexión permanente abierta',R);else if(R.ve>AVISO_MAX||!(R.porAviso>=1))falla('con la conexión permanente, lo pintado no llega por aviso a tiempo',{segundos:R.ve,max:AVISO_MAX,porAviso:R.porAviso});if(R.deja==null)falla('lo que otro borra se sigue viendo',R);
   // (2026-12-01: se pregunta a la base por ESA pared, no por la marca de toda la ciudad: con el probador entero, otras pruebas del navegador
   // —mi edificio, ciudad de entrega, obra— escriben en la misma ciudad a la vez y la marca cambiaba sin que la pared volviera: falla falsa)
   if(R.vuelve||!R.queda)falla('una pared borrada vuelve a subirse desde la copia del navegador',R);}}
 // (lejos: una pared a más de CERCA.completo m —la más lejana sin pintar—; llega gruesa, y al acercarse, entera)
 if(R.viva){R.lejos=JSON.parse(await B.evaluar(`(async()=>{const d=window.__demo,C=d.detallePintura.CERCA;const {lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad}=await import('/src/engine/grafiti.js');
  const api=o=>fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:claveCiudad(1,3),...o})}).then(r=>r.json()),W=ms=>new Promise(r=>setTimeout(r,ms)),p=d.player;
  const dist=w=>Math.hypot(p.x-w.c.x,p.z-w.c.z),w=d.paredesTodas().filter(w=>w.clase==='exterior'&&!w.plano&&!d.pintadoTiene(w.numero)&&w.ancho>3&&dist(w)>C.completo+10).sort((a,b)=>dist(b)-dist(a))[0];
  if(!w)return JSON.stringify({sinPared:true});const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)pintar(g,c,f,5,M);
  const a=await api({cambios:{[w.numero]:{h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)}}}),d0=dist(w);let f=0;for(let i=0;i<${AVISO_MAX*4};i++){await W(250);f=d.lejosDe(w.numero);if(f)break;}
  /* (acercarse: delante de la pared, a 3 m) */p.x=w.c.x+w.n[0]*3;p.z=w.c.z+w.n[1]*3;const t0=performance.now();let entera=null;for(let i=0;i<${CERCA_MAX*4};i++){await W(250);if(d.pintadoTiene(w.numero)&&!d.lejosDe(w.numero)){entera=(performance.now()-t0)/1000;break;}}
  const b=await api({cambios:{[w.numero]:null}});let sale=false;for(let i=0;i<${AVISO_MAX*4};i++){await W(250);if(!d.pintadoTiene(w.numero)){sale=true;break;}}
  return JSON.stringify({numero:w.numero,distancia:Math.round(d0),ok:a.ok&&b.ok,f,entera,sale,detalle:d.detallePintura});})()`,{tiempo:60000}));
  const Lj=R.lejos;if(Lj.sinPared)falla('no hay una pared lejos para probar el detalle según la distancia',Lj);
  else{if(!Lj.ok)falla('la base no guardó o no borró la pared lejana',Lj);if(!(Lj.f>1))falla('una pared pintada lejos no llega gruesa',Lj);if(Lj.entera==null)falla('al acercarse, la pared lejana no se vuelve entera a tiempo',{...Lj,max:CERCA_MAX});if(!Lj.sale)falla('la pared lejana borrada se sigue viendo',Lj);}}
 if(B.errores.length)falla('errores de la página',{e:B.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`dos jugadores · pared ${R.numero||'—'} (${R.n??'—'} px) guardada por otro: se ve a los ${R.ve?.toFixed?.(1)??'—'} s (${R.viva?`por aviso: ${R.porAviso} veces, máximo ${AVISO_MAX} s`:`máximo ${VER_MAX}; el vigía pregunta cada ${R.cada??'—'} s`}) · borrada: deja de verse a los ${R.deja?.toFixed?.(1)??'—'} s y no vuelve · la marca cambia al pintar y al borrar, y quieta no cambia · lejos (${R.lejos?.distancia??'—'} m): llega ×${R.lejos?.f??'—'}, entera a los ${R.lejos?.entera?.toFixed?.(1)??'—'} s de acercarse`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
