// LOS CONCESIONARIOS Y LA COMPRA, MEDIDOS (2026-11-26, Miguel: «concesionarios… que alguien pueda comprar un carro»): sobre el plano
// entregado (engine/entrega.js, como lo usa el juego) y con engine/concesionario.js:
//  · cada ciudad tiene UN concesionario (2026-12-06) y ninguna otra tienda guarda sus muebles; tiene al menos un carro exhibido; cada carro cabe en su lugar (su modelo, en el 2,2 × 5 m del mueble) y su lugar
//    queda adentro de un cuarto del salón, sin pisar otro mueble; la entrega no los saca;
//  · la rotación (2026-12-06): la misma hora da los mismos carros, en un salón no se repite un modelo y cambian de una hora a otra;
//  · la compra (2026-12-06, en el servidor): cobra con las monedas —con el saldo de inicio—, cada carro con una placa distinta de la forma ABC123,
//    no deja pasar el límite del jugador, ni sin plata, ni un modelo o un color que no existe; las placas de la ciudad no se repiten y, cuando
//    se acaban, no se vende más; lo comprado se entrega afuera, en fila, fuera de los lotes.
// Uso: node harness/pruebas/validar-concesionarios.mjs [ciudades=8] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {entregaDe} from '../../src/engine/entrega.js';
import {exhibidosDe,carroDe,CARROS,CATALOGO,COLORES,ROTACION,misCarros,entregaCarros,totalPlacas,placasDe} from '../../src/engine/concesionario.js';
import {MONEDA} from '../../src/engine/moneda.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {claveCiudad} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
import {DISENOS} from '../../src/lib/autos3d.js';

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
 // (2026-12-06: la rotación —cada turno, otros modelos; en un salón no se repiten; la misma hora da lo mismo—, la compra del catálogo y la entrega)
 {const t0=1796500000000,turnos=[0,1,2,3].map(k=>exhibidosDe(bp,t0+k*ROTACION.ms));if(JSON.stringify(exhibidosDe(bp,t0+5))!==JSON.stringify(turnos[0]))falla('la misma hora no da los mismos carros',{semilla:s});
  for(const T of turnos){const refs=T.map(x=>x.ref);if(new Set(refs).size!==refs.length)falla('un modelo repetido en el salón',{semilla:s,refs});for(const x of T)if(!COLORES.some(c=>c.hex===x.color))falla('un carro del salón sin color del catálogo',{semilla:s,x:x.id});}
  if(turnos.every(T=>T.map(x=>x.ref+x.colorId).join()===turnos[0].map(x=>x.ref+x.colorId).join()))falla('el salón no rota',{semilla:s});med.rotan=(med.rotan||0)+1;
  // (la compra en el servidor —servidor/pintura.mjs carro, base en memoria—: cobra con las monedas —con el saldo de inicio—, le toca una placa
  // distinta a cada uno, no deja pasar el límite del jugador, ni sin plata, ni un modelo o un color que no existe; cuando se acaban las placas, no vende)
  const Cc=claveCiudad(s,3),Bs=abrir(':memory:',{plano:c=>c===Cc?{bp:bp0,paredes:new Map()}:null}),compra=(u,ref,color)=>Bs.carro({ciudad:Cc,usuario:u,ref,color});
  const a=compra('ana','brio-rayo','rojo'),b=compra('ana','tamba-uno','azul'),c2=compra('ana','tamba-uno','rojo'),pobre=compra('beto','condor-s','negro'),pobre2=compra('beto','condor-s','negro');
  if(!a.ok||!b.ok||Bs.murales(Cc,'ana').saldo!==MONEDA.inicial+MONEDA.diaria-52000-15500)/* (con las monedas del día —2026-12-10—: se gastan primero) */falla('la compra del servidor no cobra bien',{semilla:s,a,b,saldo:Bs.murales(Cc,'ana').saldo});
  if(a.placa===b.placa||!/^[A-Z]{3}\d{3}$/.test(a.placa||''))falla('las placas no son distintas o no tienen la forma',{semilla:s,a:a.placa,b:b.placa});
  if(c2.ok||!/límite/.test(c2.razon||''))falla('se pasó del límite de carros por jugador',{semilla:s,c2});if(pobre2.ok&&MONEDA.inicial-58000<58000)falla('deja comprar un carro sin plata',{semilla:s,pobre2,saldo:Bs.murales(Cc,'beto').saldo});
  if(compra('caro','no-existe','rojo').ok||compra('caro','brio-rayo','fucsia').ok)falla('deja comprar un modelo o un color que no existe',{semilla:s});
  const viv=propiedadesDe(bp0).filter(p=>['departamento','casa','casa_monte'].includes(p.clase)).length,total=totalPlacas(viv);med.placas=(med.placas||[]);med.placas.push(total);
  if(new Set(placasDe(Cc,total)).size!==total)falla('las placas de la ciudad se repiten',{semilla:s,total});
  {let n=0,r=null;for(;n<total+3;n++){r=compra('j'+n,'tamba-uno','gris');if(!r.ok)break;}const usadas=Bs.murales(Cc,'ana').placas.usadas;if(usadas!==total||!/placas/.test(r?.razon||''))falla('las placas no se acaban en su número, o se vendió sin placa',{semilla:s,total,usadas,r});}
  {const x=compra('prueba-x','brio-rayo','rojo'),antes=Bs.murales(Cc,'prueba-x').saldo;/* (sólo los de prueba devuelven: la placa se libera y se les devuelve lo pagado) */
   if(x.ok){const d=Bs.soltarCarro({ciudad:Cc,usuario:'prueba-x',placa:x.placa}),n=Bs.soltarCarro({ciudad:Cc,usuario:'ana',placa:a.placa});if(!d.ok||Bs.murales(Cc,'prueba-x').saldo!==antes+52000||n.ok)falla('devolver un carro no sigue la regla (sólo los de prueba, con su plata)',{semilla:s,d,n});}}
  const mc=Bs.murales(Cc,'ana').carros;Bs.cerrar();
  const D=entregaCarros(bp),L=bp.lots[D?.lote],P=L?.parts||[],dentro=(x,z)=>P.some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h),ms=misCarros(mc,bp);
  if(!D||dentro(D.x,D.z))falla('la entrega no queda afuera del concesionario',{semilla:s,D});if(ms.length!==2||Math.hypot(ms[0].x-ms[1].x,ms[0].z-ms[1].z)<5)falla('los carros entregados no quedan en fila',{semilla:s,ms:ms.map(m=>[m.x,m.z])});
  if(bp.lots.some(L=>L.parts?.some(p=>ms.some(m=>m.x>p.x+.3&&m.x<p.x+p.w-.3&&m.z>p.y+.3&&m.z<p.y+p.h-.3))))falla('un carro entregado queda adentro de un lote',{semilla:s,ms:ms.map(m=>[m.x,m.z])});}
}}
// (el catálogo)
for(const m of CATALOGO){if(!DISENOS.some(d=>d.id===m.estilo))falla('un modelo del catálogo sin carrocería',{m:m.id});if(!(m.precio>0))falla('un modelo sin precio',{m:m.id});}
if(new Set(CATALOGO.map(m=>m.id)).size!==CATALOGO.length)falla('dos modelos con el mismo id',{});
console.log(`concesionarios · ${med.ciudades} ciudades (${N} semillas, con y sin parques) · ${med.concesionarios} concesionarios · ${med.carros} carros exhibidos (${Object.entries(med.porModelo).map(([k,n])=>k+' '+n).join(', ')}) · ${CARROS.length} estilos · catálogo de ${CATALOGO.length} modelos en ${new Set(CATALOGO.map(m=>m.marca)).size} marcas y ${COLORES.length} colores, rotan en ${med.rotan||0} ciudades · placas por ciudad ${med.placas?.join(', ')} · saldo de inicio ${MONEDA.inicial}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
