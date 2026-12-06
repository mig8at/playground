// LOS CONCESIONARIOS Y LA COMPRA, MEDIDOS (2026-11-26, Miguel: «concesionarios… que alguien pueda comprar un carro»): sobre el plano
// entregado (engine/entrega.js, como lo usa el juego) y con engine/concesionario.js:
//  · cada ciudad tiene UN concesionario (2026-12-06) y ninguna otra tienda guarda sus muebles; tiene al menos un carro exhibido; cada carro cabe en su lugar (su modelo, en el 2,2 × 5 m del mueble) y su lugar
//    queda adentro de un cuarto del salón, sin pisar otro mueble; la entrega no los saca;
//  · la compra: cobra el precio, no deja comprar dos veces ni sin plata, el saldo nunca queda negativo y lo guardado (leerEstado) vuelve
//    igual; lo que no tiene la forma —un saldo negativo, un texto— no entra.
// Uso: node harness/pruebas/validar-concesionarios.mjs [ciudades=8] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {entregaDe} from '../../src/engine/entrega.js';
import {exhibidosDe,carroDe,comprar,saldoDe,esMio,SALDO_INICIAL,CARROS} from '../../src/engine/concesionario.js';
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
 const E2=leerEstado(JSON.parse(JSON.stringify(E)));if(saldoDe(E2)!==saldoDe(E)||X.some(x=>esMio(E2,x.id)!==esMio(E,x.id)))falla('lo guardado no vuelve igual',{semilla:s});}}
// (lo que no tiene la forma no entra)
{const E=leerEstado({saldo:-5,vehiculos:{'L1:0':'si',['x'.repeat(90)]:true}});if(saldoDe(E)!==SALDO_INICIAL||Object.keys(E.vehiculos).length)falla('entra algo sin la forma',{saldo:saldoDe(E),vehiculos:Object.keys(E.vehiculos)});}
console.log(`concesionarios · ${med.ciudades} ciudades (${N} semillas, con y sin parques) · ${med.concesionarios} concesionarios · ${med.carros} carros exhibidos (${Object.entries(med.porModelo).map(([k,n])=>k+' '+n).join(', ')}) · catálogo de ${CARROS.length} modelos · saldo inicial ${SALDO_INICIAL}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
