// CADA APARTAMENTO, REVISADO (2026-11-29, Miguel: «revisa apartamento por apartamento… no se puede dar un apartamento si no cumple con lo que
// se espera de un apartamento»; engine/unidades.js). En node, sobre el plano de ENTREGA de cada ciudad (engine/entrega.js):
//  · TODO apartamento cumple: un solo espacio, cerrado (su borde nunca da a un hueco del edificio), con su puerta de entrada con hoja y sin
//    puertas a lo ajeno, con ventanas que dan a la fachada, sin que la escalera del edificio le corte el piso, con entrada por la escalera
//    desde los pisos altos, sin tabiques con hoja ni muebles;
//  · el listado es el de las propiedades: los mismos identificadores (engine/propiedades.js), ni uno más ni uno menos;
//  · no hay ascensores (ASCENSOR.on apagado): a cada uno se entra por la escalera y por su puerta;
//  · cada dúplex tiene su segundo nivel por techo, su escalera de adentro y su puerta a la escalera del edificio.
// Con --lista imprime el listado entero (uno por renglón); con --tipos, un renglón por TIPO de apartamento (los que se repiten, juntos). Uso: node harness/pruebas/validar-unidades.mjs [ciudades=3] [semilla0=1] [--lista]
import {generateBlueprint,ASCENSOR} from '../../src/engine/blueprint.js';
import {entregaDe,entregaCasa} from '../../src/engine/entrega.js';
import {unidadesDe,resumenUnidades,tiposDe,casasDe} from '../../src/engine/unidades.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {AGRANDAR} from '../../src/engine/agrandar.js';
const A=process.argv.slice(2).filter(a=>!a.startsWith('--')),N=+(A[0]||3),S0=+(A[1]||1),LISTA=process.argv.includes('--lista');
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const todas=[];let total=0,bien=0,duplex=0,amin=1e9,amax=0,vent=0,formas={};const t0=Date.now();
if(ASCENSOR.on)falla('los ascensores están prendidos',{});
for(let s=S0;s<S0+N;s++){const bp=entregaDe(generateBlueprint({seed:s,team:3})),U=unidadesDe(bp),R=resumenUnidades(U);total+=R.total;bien+=R.bien;duplex+=R.duplex;amin=Math.min(amin,R.area.min);amax=Math.max(amax,R.area.max);for(const [k,v] of Object.entries(R.formas))formas[k]=(formas[k]||0)+v;
 todas.push(...U.map(u=>({...u,ciudad:s})));
 for(const u of U){vent+=u.ventanas;for(const f of u.fallas)falla(f.regla,{ciudad:s,id:u.id,nivel:u.nivel,...f.detalle});if(u.ascensor)falla('un apartamento con ascensor',{ciudad:s,id:u.id});
  if(u.duplex&&u.techo!=='su segundo nivel (dúplex)')falla('un dúplex sin su segundo nivel por techo',{ciudad:s,id:u.id});
  if(LISTA)console.log(`${s}\t${u.id}\t${u.edificio||''}\tnivel ${u.nivel+1} de ${u.pisos}\t${u.area} m²\t${u.forma}\t${u.zonas} zonas\t${u.ventanas} ventanas\t${u.entradas} entrada(s)\t${u.duplex?'dúplex':''}\t${u.fallas.length?'NO CUMPLE: '+[...new Set(u.fallas.map(f=>f.regla))].join('; '):'cumple'}`);}
 const P=new Set(propiedadesDe(bp).filter(p=>p.clase==='departamento').map(p=>p.id)),I=new Set(U.map(u=>u.id));for(const id of P)if(!I.has(id))falla('una propiedad del listado no está entre los apartamentos revisados',{ciudad:s,id});for(const id of I)if(!P.has(id))falla('un apartamento revisado no está en el listado de propiedades',{ciudad:s,id});
 for(const L of bp.lots)for(const u of L.duplex?.unidades||[])if(!u.escalera)falla('un dúplex sin su escalera de adentro',{ciudad:s,lote:L.id,n:u.n});}
// LAS CASAS (2026-12-01): cada casa del monte, revisada igual, y sus tipos
const casas=[];for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),K=casasDe(bp,{entrega:entregaCasa}),P=new Set(propiedadesDe(bp).filter(p=>p.clase==='casa_monte').map(p=>p.id));
 for(const k of K){casas.push({...k,ciudad:s});for(const f of k.fallas)falla('casa: '+f.regla,{ciudad:s,id:k.id,...f.detalle});if(!P.has(k.id))falla('una casa revisada no está en el listado de propiedades',{ciudad:s,id:k.id});
  if(LISTA)console.log(`${s}\t${k.id}\t${k.nombre}\t${k.pisos} piso(s)\t${k.area} m²\t${k.ancho} × ${k.fondo} m\t${k.cuartos} cuartos\t${k.ventanas} ventanas\t${k.cerrados} con puerta\t${k.fallas.length?'NO CUMPLE: '+[...new Set(k.fallas.map(f=>f.regla))].join('; '):'cumple'}`);}
 for(const id of P)if(!K.some(k=>k.id===id))falla('una casa del listado de propiedades sin revisar',{ciudad:s,id});}
const TC=tiposDe(casas),vc=[...TC.values()].sort((a,b)=>b.veces-a.veces);for(const T of vc)if(T.dispar)falla('dos casas del mismo tipo con distinto veredicto',{tipo:T.tipo});
if(process.argv.includes('--tipos'))for(const T of vc)console.log(`${T.tipo}\t×${T.veces}\tcasa\t${T.ejemplo.pisos} piso(s)\t${T.area} m²\t${T.ejemplo.ancho} × ${T.ejemplo.fondo} m\t${T.ventanas} ventanas\tejemplo ${T.ejemplo.ciudad}:${T.ejemplo.id}\t${T.cumple?'cumple':'NO CUMPLE: '+T.reglas.join('; ')}`);
console.log(`  casas: ${casas.length} revisadas una por una, ${casas.filter(k=>!k.fallas.length).length} cumplen · ${vc.length} tipos (la más repetida, ${vc[0]?.veces} veces) · ${casas.filter(k=>k.pisos>1).length} de dos pisos · con cuartos de puerta (el baño): ${casas.filter(k=>k.cerrados).length}`);
// POR TIPO (2026-11-29, Miguel: «la validación es por cada apartamento, no en toda la ciudad»): los apartamentos se repiten; se cuentan los
// tipos distintos, y dos del mismo tipo tienen que dar el mismo veredicto —si no, la firma no alcanza para validar por tipo—
const TP=tiposDe(todas),vs=[...TP.values()].sort((a,b)=>b.veces-a.veces);for(const T of vs)if(T.dispar)falla('dos apartamentos del mismo tipo con distinto veredicto',{tipo:T.tipo,ejemplo:T.ejemplo.id});
if(vs.length>total*.5)falla('casi no se repiten los tipos: validar por tipo no ahorra',{tipos:vs.length,total});
if(process.argv.includes('--tipos'))for(const T of vs)console.log(`${T.tipo}\t×${T.veces}\t${T.area} m²\t${T.forma}\t${T.zonas} zonas\t${T.ventanas} ventanas\t${T.duplex?'dúplex':''}\tejemplo ${T.ejemplo.ciudad}:${T.ejemplo.id}\t${T.cumple?'cumple':'NO CUMPLE: '+T.reglas.join('; ')}`);
// EL REPARTO DE CADA PISO (2026-12-01, Miguel: «validar la mejor forma de aprovechar el espacio para cada piso con 2, 3, 4… apartamentos, pero
// tratando de dejarlos amplios, no un apartamento diminuto»): en un piso con más de un apartamento, ninguno mide menos de AGRANDAR.minimo
// (engine/agrandar.js); el único de su piso mide lo que el piso deja. Un renglón por cantidad de apartamentos por piso.
const reparto={};for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3});for(const L of bp.lots)(L.levels||[]).slice(1,L.floors).forEach((lv,i)=>{const us=new Map();for(const q of lv.rooms)if(q.unit!=null)us.set(q.unit,(us.get(q.unit)||0)+q.w*q.h);if(!us.size)return;
 const as=[...us.values()],n=as.length,k=n>=4?'4+':String(n),P=reparto[k]||(reparto[k]={pisos:0,min:1e9,suma:0,cuantos:0});P.pisos++;P.min=Math.min(P.min,...as);P.suma+=as.reduce((a,b)=>a+b,0);P.cuantos+=n;
 if(n>1)for(const a of as)if(a<AGRANDAR.minimo-1e-6)falla('un apartamento chico en un piso con varios',{ciudad:s,lote:L.id,piso:i+1,apartamentos:as.map(Math.round)});});}
console.log('  reparto por piso: '+Object.entries(reparto).sort().map(([k,P])=>`${k} por piso, ${P.pisos} pisos (el menor ${Math.round(P.min)} m², promedio ${Math.round(P.suma/P.cuantos)})`).join(' · '));
console.log(`  por tipo: ${vs.length} tipos distintos para ${total} apartamentos (el más repetido, ${vs[0]?.veces} veces; ${vs.filter(T=>T.veces===1).length} de un solo uso) · ${vs.filter(T=>T.cumple).length} tipos cumplen`);
console.log(`unidades · ${N} ciudades · ${total} apartamentos revisados uno por uno: ${bien} cumplen · ${duplex} dúplex · de ${amin} a ${amax} m² · ${JSON.stringify(formas).replace(/[{}"]/g,'')} · ${vent} ventanas, todas a la fachada · sin ascensores: se entra por la escalera · ${((Date.now()-t0)/1000).toFixed(0)} s`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,300)).join('\n')}`);
process.exit(fallas.size?1:0);
