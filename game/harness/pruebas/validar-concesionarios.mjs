// LOS CONCESIONARIOS Y LA COMPRA, MEDIDOS (2026-11-26, Miguel: «concesionarios… que alguien pueda comprar un carro»): sobre el plano
// entregado (engine/entrega.js, como lo usa el juego) y con engine/concesionario.js:
//  · cada ciudad tiene UN concesionario (2026-12-06) y ninguna otra tienda guarda sus muebles; tiene al menos un carro exhibido; cada carro cabe en su lugar (su modelo, en el 2,2 × 5 m del mueble) y su lugar
//    queda adentro de un cuarto del salón, sin pisar otro mueble; la entrega no los saca;
//  · la rotación (2026-12-06): la misma hora da los mismos carros, en un salón no se repite un modelo y cambian de una hora a otra; la compra del
//    catálogo (modelo y color) cobra, no deja sin plata ni lo que no existe, vuelve igual de lo guardado y se entrega afuera, en fila, fuera de los lotes;
//  · la compra: cobra el precio, no deja comprar dos veces ni sin plata, el saldo nunca queda negativo y lo guardado (leerEstado) vuelve
//    igual; lo que no tiene la forma —un saldo negativo, un texto— no entra.
// Uso: node harness/pruebas/validar-concesionarios.mjs [ciudades=8] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {entregaDe} from '../../src/engine/entrega.js';
import {exhibidosDe,carroDe,comprar,saldoDe,esMio,SALDO_INICIAL,CARROS,CATALOGO,COLORES,ROTACION,comprarDelCatalogo,misCarros,entregaCarros,carrosDe,LIMITE_CARROS} from '../../src/engine/concesionario.js';
import {DISENOS} from '../../src/lib/autos3d.js';
import {crearEstado,leerEstado} from '../../src/engine/estadoMundo.js';

const N=+(process.argv[2]||8),S0=+(process.argv[3]||1);
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={ciudades:0,concesionarios:0,carros:0,porModelo:{}};
const pisa=(a,b)=>a.x<b.x+b.w-.02&&b.x<a.x+a.w-.02&&a.y<b.y+b.h-.02&&b.y<a.y+a.h-.02;
for(let s=S0;s<S0+N;s++){for(const parks of [false,true]){const bp0=generateBlueprint({seed:s,team:3,parks}),bp=entregaDe(bp0);med.ciudades++;
 const X=exhibidosDe(bp),X0=exhibidosDe(bp0);if(X.length!==X0.length)falla('la entrega saca carros del concesionario',{semilla:s,parks,antes:X0.length,despues:X.length});
 const conc=bp.lots.filter(L=>L.giro==='concesionario');med.concesionarios+=conc.length;med.carros+=X.length;
 if(conc.length!==1)falla('la ciudad no tiene exactamente un concesionario',{semilla:s,parks,n:conc.length});/* (2026-12-06, Miguel: «un solo concesionario por ciudad») */
 if(bp0.lots.some(L=>L.giro!=='concesionario'&&L.levels?.some(lv=>lv.furniture.some(f=>f.giro==='concesionario'))))falla('quedaron muebles de concesionario en una tienda que ya no lo es',{semilla:s,parks});
 for(const L of conc){const lv=L.levels[0],mios=lv.furniture.filter(f=>f.kind==='vehiculo');if(!mios.length)falla('un concesionario sin carros',{semilla:s,parks,lote:L.id});
  for(const f of mios){const M=carroDe(X.find(x=>x.lote===L.id&&Math.abs(x.x-(f.x+f.w/2))<1e-6&&Math.abs(x.z-(f.y+f.h/2))<1e-6)?.modelo);med.porModelo[M?.id]=(med.porModelo[M?.id]||0)+1;
   const largo=Math.max(f.w,f.h),ancho=Math.min(f.w,f.h);if(!M||M.largo>largo+.05||M.ancho>ancho+.05)falla('un carro no cabe en su lugar',{semilla:s,lote:L.id,lugar:[+f.w.toFixed(2),+f.h.toFixed(2)],modelo:M?.id});
   const q=lv.rooms.find(r=>f.x>=r.x-.01&&f.y>=r.y-.01&&f.x+f.w<=r.x+r.w+.01&&f.y+f.h<=r.y+r.h+.01);if(!q)falla('un carro fuera de un cuarto',{semilla:s,lote:L.id,x:+f.x.toFixed(2),y:+f.y.toFixed(2)});
   for(const o of lv.furniture)if(o!==f&&pisa(f,o))falla('un carro pisa otro mueble',{semilla:s,lote:L.id,otro:o.kind});}}
 // (la compra, con los de esta ciudad)
 const E=crearEstado();let esperado=SALDO_INICIAL;
 for(const x of X){const r=comprar(E,x);if(esperado>=x.precio){if(!r.ok)falla('no deja comprar con plata',{semilla:s,carro:x.id,saldo:esperado,precio:x.precio});else esperado-=x.precio;}else if(r.ok)falla('deja comprar sin plata',{semilla:s,carro:x.id,saldo:esperado,precio:x.precio});
  if(saldoDe(E)!==esperado)falla('el saldo no da',{semilla:s,esperado,saldo:saldoDe(E)});if(saldoDe(E)<0)falla('el saldo quedó negativo',{semilla:s,saldo:saldoDe(E)});}
 for(const x of X)if(esMio(E,x.id)&&comprar(E,x).ok)falla('deja comprar dos veces',{semilla:s,carro:x.id});
 // (2026-12-06: la rotación —cada turno, otros modelos; en un salón no se repiten; la misma hora da lo mismo—, la compra del catálogo y la entrega)
 {const t0=1796500000000,turnos=[0,1,2,3].map(k=>exhibidosDe(bp,t0+k*ROTACION.ms));if(JSON.stringify(exhibidosDe(bp,t0+5))!==JSON.stringify(turnos[0]))falla('la misma hora no da los mismos carros',{semilla:s});
  for(const T of turnos){const refs=T.map(x=>x.ref);if(new Set(refs).size!==refs.length)falla('un modelo repetido en el salón',{semilla:s,refs});for(const x of T)if(!COLORES.some(c=>c.hex===x.color))falla('un carro del salón sin color del catálogo',{semilla:s,x:x.id});}
  if(turnos.every(T=>T.map(x=>x.ref+x.colorId).join()===turnos[0].map(x=>x.ref+x.colorId).join()))falla('el salón no rota',{semilla:s});med.rotan=(med.rotan||0)+1;
  const E3=crearEstado(),a=comprarDelCatalogo(E3,'brio-rayo','rojo'),b=comprarDelCatalogo(E3,'tamba-uno','azul'),c=comprarDelCatalogo(E3,'condor-s','verde');
  if(!a.ok||!b.ok||saldoDe(E3)!==SALDO_INICIAL-52000-15500)falla('la compra del catálogo no cobra bien',{semilla:s,a,b,saldo:saldoDe(E3)});if(c.ok)falla('deja comprar del catálogo sin plata',{semilla:s,saldo:saldoDe(E3)});
  {const d=comprarDelCatalogo(E3,'tamba-uno','rojo');if(LIMITE_CARROS<=2&&(d.ok||!d.limite))falla('se pasó del límite de carros por ciudad',{semilla:s,d,carros:carrosDe(E3).length,saldo:saldoDe(E3)});}/* (2026-12-06: con LIMITE_CARROS no se compra otro aunque alcance) */
  if(comprarDelCatalogo(E3,'no-existe','rojo').ok||comprarDelCatalogo(E3,'brio-rayo','fucsia').ok)falla('deja comprar un modelo o un color que no existe',{semilla:s});
  const E4=leerEstado(JSON.parse(JSON.stringify(E3)));if(JSON.stringify(carrosDe(E4))!==JSON.stringify(carrosDe(E3)))falla('los carros comprados no vuelven igual de lo guardado',{semilla:s});
  const D=entregaCarros(bp),L=bp.lots[D?.lote],P=L?.parts||[],dentro=(x,z)=>P.some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h),ms=misCarros(E3,bp);
  if(!D||dentro(D.x,D.z))falla('la entrega no queda afuera del concesionario',{semilla:s,D});if(ms.length!==2||Math.hypot(ms[0].x-ms[1].x,ms[0].z-ms[1].z)<5)falla('los carros entregados no quedan en fila',{semilla:s,ms:ms.map(m=>[m.x,m.z])});
  if(bp.lots.some(L=>L.parts?.some(p=>ms.some(m=>m.x>p.x+.3&&m.x<p.x+p.w-.3&&m.z>p.y+.3&&m.z<p.y+p.h-.3))))falla('un carro entregado queda adentro de un lote',{semilla:s,ms:ms.map(m=>[m.x,m.z])});}
 const E2=leerEstado(JSON.parse(JSON.stringify(E)));if(saldoDe(E2)!==saldoDe(E)||X.some(x=>esMio(E2,x.id)!==esMio(E,x.id)))falla('lo guardado no vuelve igual',{semilla:s});}}
// (lo que no tiene la forma no entra)
{const E=leerEstado({saldo:-5,vehiculos:{'L1:0':'si',['x'.repeat(90)]:true}});if(saldoDe(E)!==SALDO_INICIAL||Object.keys(E.vehiculos).length)falla('entra algo sin la forma',{saldo:saldoDe(E),vehiculos:Object.keys(E.vehiculos)});}
for(const m of CATALOGO){if(!DISENOS.some(d=>d.id===m.estilo))falla('un modelo del catálogo sin carrocería',{m:m.id});if(!(m.precio>0))falla('un modelo sin precio',{m:m.id});}
if(new Set(CATALOGO.map(m=>m.id)).size!==CATALOGO.length)falla('dos modelos con el mismo id',{});
console.log(`concesionarios · ${med.ciudades} ciudades (${N} semillas, con y sin parques) · ${med.concesionarios} concesionarios · ${med.carros} carros exhibidos (${Object.entries(med.porModelo).map(([k,n])=>k+' '+n).join(', ')}) · ${CARROS.length} estilos · catálogo de ${CATALOGO.length} modelos en ${new Set(CATALOGO.map(m=>m.marca)).size} marcas y ${COLORES.length} colores, rotan en ${med.rotan||0} ciudades · saldo inicial ${SALDO_INICIAL}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
