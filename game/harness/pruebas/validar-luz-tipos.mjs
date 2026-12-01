// LA LUZ, UNA VEZ POR TIPO DE APARTAMENTO (2026-11-29, Miguel: «valida que no tenga huecos de salida de luz que no sean las puertas, ventanas y
// balcones… la validación es por cada apartamento, no en toda la ciudad»). En el navegador, con la ciudad de entrega: de cada TIPO de
// apartamento de la ciudad (engine/unidades.js) se toma uno, se para adentro —en el centro de cada zona— y se mide en lo dibujado por dónde se
// ve más lejos de lo que el apartamento mide (lib/fugas-luz.js): por una ventana o una puerta del plano está permitido; por un muro, el piso
// o el techo es una fuga.
//  · primero, EL MEDIDOR MIDE: en un apartamento se quita la fachada del edificio y después las losas, y tiene que ver la fuga por el muro y por
//    el piso; con todo de vuelta, ninguna;
//  · después, cada tipo: ninguno con fugas. Los dúplex, en sus dos niveles: abajo, el entrepiso y la sala a doble altura (2026-12-01).
// Lo ya visto queda en referencias/luz-tipos.json, por TIPO: otra ciudad sólo mide los tipos que no estaban (--todo los mide igual).
// Uso: node harness/pruebas/validar-luz-tipos.mjs [ciudad=1] [--todo]   (con el servidor del juego en :5181)
import fs from 'node:fs';
import {abrirNavegador} from './navegador.mjs';
const C=+(process.argv.slice(2).find(a=>/^\d+$/.test(a))||1),TODO=process.argv.includes('--todo'),REF=new URL('./referencias/luz-tipos.json',import.meta.url);
let visto={};try{visto=JSON.parse(fs.readFileSync(REF,'utf8'));}catch{}
// (LO QUE SE SABE Y FALTA ARREGLAR: no pone la prueba en rojo, pero sale en su renglón cada vez —y si deja de pasar, avisa que se quite de acá—)
export const PENDIENTES={};// (2026-12-01: la «rendija en la medianera» del lote 51 no existía: el medidor miraba una sola cara de cada lámina)
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const nav=await abrirNavegador({ancho:1000,alto:700});let M={},R={medidos:[],tipos:0,unidades:0};const pend=[];const t0=Date.now();
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad='+C+'&usuario=prueba-luz');
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.crowd&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');window.__demo.world.setCerrados(null);/* (y el edificio ENTERO armado: el juego sólo arma las zonas que se ven desde donde está el jugador; un apartamento grande quedaba a medias y medía fugas que no eran —2026-12-01—) */window.__demo.world.setInspeccion({radio:45,pisos:99});return 1})()`,{tiempo:300000});
 const lista=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,{unidadesDe}=await import('/src/engine/unidades.js'),U=unidadesDe(d.plan.entero||d.plan),T=new Map();for(const u of U)if(!T.has(u.tipo))T.set(u.tipo,{tipo:u.tipo,id:u.id,lote:u.lote,nivel:u.nivel,n:u.n,duplex:u.duplex,area:u.area,veces:0});for(const u of U)T.get(u.tipo).veces++;return JSON.stringify({unidades:U.length,tipos:[...T.values()]})})()`,{tiempo:60000}));
 R.tipos=lista.tipos.length;R.unidades=lista.unidades;
 const medir=(u,antes='')=>p.evaluar(`(async()=>{const d=window.__demo,W=ms=>new Promise(r=>setTimeout(r,ms)),L=(d.plan.entero||d.plan).lots[${u.lote}],lv=L.levels[${u.nivel}],q=lv.rooms.filter(q=>q.unit===${u.n}).sort((a,b)=>b.w*b.h-a.w*a.h)[0];
   d.player.x=q.x+q.w/2;d.player.z=q.y+q.h/2;d.player.feet=(d.world.lots.get(${u.lote})?.raise||0)+${u.nivel}*3+.1;await W(2600);${antes}const r=d.fugasDeUnidad(${u.lote},${u.nivel},${u.n},{});return JSON.stringify(r)})()`,{tiempo:60000}).then(JSON.parse);
 // 1: el medidor mide
 {const u=lista.tipos.find(t=>!t.duplex&&t.nivel>0)||lista.tipos[0],q=(s)=>`try{d.sql(${JSON.stringify(s)});}catch(e){}await W(700);`;
  M.entero=await medir(u);M.sinFachada=await medir(u,q('quitar donde lote='+u.lote+' parte=fachada'));M.sinLosas=await medir(u,q('poner donde lote='+u.lote+' parte=fachada')+q('quitar donde lote='+u.lote+' parte=losa'));M.vuelta=await medir(u,q('poner donde lote='+u.lote+' parte=losa'));
  if(!(M.sinFachada.cuenta.muro>50))falla('el medidor no vio la fuga por el muro al quitar la fachada',{id:u.id,cuenta:M.sinFachada.cuenta});if(!(M.sinLosas.cuenta.piso>50))falla('el medidor no vio la fuga por el piso al quitar las losas',{id:u.id,cuenta:M.sinLosas.cuenta});
  if(!M.vuelta.cumple)falla('con todo de vuelta, el medidor sigue viendo fugas',{id:u.id,fugas:M.vuelta.fugas.slice(0,2)});}
 // 2: cada tipo
 for(const u of lista.tipos){if(!TODO&&visto[u.tipo]?.cumple){R.medidos.push({...u,cumple:true,deAntes:true});continue;}const r=await medir(u);R.medidos.push({...u,cumple:r.cumple,cuenta:r.cuenta});
  visto[u.tipo]={cumple:r.cumple,...(r.duplex?{duplex:'medido en sus dos niveles'}:{}),ejemplo:C+':'+u.id,area:u.area,duplex:u.duplex,puntos:r.puntos,porVentana:r.cuenta.ventana,porPuerta:r.cuenta.puerta,fugas:r.fugas.slice(0,3)};
  if(r.cumple&&PENDIENTES[u.tipo])falla('un pendiente anotado ya no falla: quitarlo de PENDIENTES',{tipo:u.tipo});
  if(!r.cumple&&PENDIENTES[u.tipo]){pend.push(u.tipo+': '+PENDIENTES[u.tipo]);continue;}
  if(!r.cumple)falla('un tipo de apartamento deja ver por donde no hay abertura',{tipo:u.tipo,ejemplo:u.id,veces:u.veces,cuenta:r.cuenta,fugas:r.fugas.slice(0,3)});}
 // 3: LAS CASAS (2026-12-01), también una por tipo —engine/unidades.js casasDe, lib/fugas-luz.js fugasDeCasa—. El medidor se prueba con una:
 // quitada entera del catálogo, tiene que ver por el muro; de vuelta, nada.
 {const casas=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,{casasDe}=await import('/src/engine/unidades.js'),{entregaCasa}=await import('/src/engine/entrega.js'),P=d.plan.entero||d.plan,K=casasDe(P,{entrega:entregaCasa}),orden=P.isla.casas.map((c,i)=>c.spec?i:-1).filter(i=>i>=0),T=new Map();
   for(const k of K){if(!T.has(k.tipo))T.set(k.tipo,{tipo:k.tipo,id:k.id,k:orden.indexOf(k.casa),pisos:k.pisos,area:k.area,veces:0});T.get(k.tipo).veces++;}return JSON.stringify({casas:K.length,tipos:[...T.values()]})})()`,{tiempo:60000}));
  R.casas=casas.casas;R.tiposCasa=casas.tipos.length;R.casasMal=0;R.casasNuevas=0;
  const medirCasa=(k,antes='')=>p.evaluar(`(async()=>{const d=window.__demo,W=ms=>new Promise(r=>setTimeout(r,ms)),h=d.viviendas.houses[${k}];d.player.x=h.x;d.player.z=h.z;d.player.feet=h.y+.3;await W(2200);${antes}return JSON.stringify(d.fugasDeCasa(${k}))})()`,{tiempo:60000}).then(JSON.parse);
  {const u=casas.tipos[0],q=s=>`try{d.sql(${JSON.stringify(s)});}catch(e){}await W(700);`;M.casaEntera=await medirCasa(u.k);M.casaQuitada=await medirCasa(u.k,q('quitar donde tipo=casa id='+u.id.slice(1)));M.casaVuelta=await medirCasa(u.k,q('poner donde tipo=casa id='+u.id.slice(1)));
   if(!(M.casaQuitada.cuenta.muro>50))falla('el medidor no vio nada al quitar la casa entera',{id:u.id,cuenta:M.casaQuitada.cuenta});if(!M.casaVuelta.cumple)falla('con la casa de vuelta, el medidor sigue viendo fugas',{id:u.id,fugas:M.casaVuelta.fugas.slice(0,2)});}
  for(const u of casas.tipos){if(!TODO&&visto[u.tipo]?.cumple)continue;R.casasNuevas++;const r=await medirCasa(u.k);visto[u.tipo]={cumple:r.cumple,casa:true,ejemplo:C+':'+u.id,area:u.area,pisos:u.pisos,puntos:r.puntos,porVentana:r.cuenta.ventana,porPuerta:r.cuenta.puerta,fugas:r.fugas.slice(0,3)};
   if(!r.cumple){R.casasMal++;falla('un tipo de casa deja ver por donde no hay abertura',{tipo:u.tipo,ejemplo:u.id,veces:u.veces,cuenta:r.cuenta,fugas:r.fugas.slice(0,3)});}}}
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
fs.writeFileSync(REF,JSON.stringify(Object.fromEntries(Object.entries(visto).sort()),null,1));
const nuevos=R.medidos.filter(m=>!m.deAntes).length,mal=R.medidos.filter(m=>!m.cumple);
console.log(`luz por tipo · ciudad ${C} · ${R.unidades} apartamentos, ${R.tipos} tipos: ${nuevos} medidos ahora y ${R.tipos-nuevos} ya vistos · ${R.tipos-mal.length} sin fugas${mal.length?', '+mal.length+' CON FUGAS (en '+mal.reduce((a,m)=>a+m.veces,0)+' apartamentos)':''} · ${R.medidos.filter(m=>m.duplex).length} dúplex, medidos en sus dos niveles · el medidor: sin fachada ${M.sinFachada?.cuenta.muro??'—'} píxeles por el muro, sin losas ${M.sinLosas?.cuenta.piso??'—'} por el piso · ${Object.keys(visto).length} tipos en la referencia · ${((Date.now()-t0)/1000).toFixed(0)} s`);
for(const q of pend)console.log('  PENDIENTE (anotado, sin arreglar) · '+q);
console.log(`  casas: ${R.casas??'—'}, ${R.tiposCasa??'—'} tipos: ${R.casasNuevas??'—'} medidos ahora · ${(R.tiposCasa||0)-(R.casasMal||0)} sin fugas · el medidor: con la casa quitada ${M.casaQuitada?.cuenta.muro??'—'} píxeles por el muro`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,500)).join('\n')}`);
process.exit(fallas.size?1:0);
