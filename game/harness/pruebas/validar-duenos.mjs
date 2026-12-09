// LOS DUEÑOS, MEDIDOS (2026-11-29, Miguel: «dale»: la calle es de todos, lo propio es de su dueño; la primera propiedad, gratis). En node,
// con la base en memoria y el plano de la ciudad (engine/duenos.js, servidor/pintura.mjs):
//  · cada pared es pública o de UNA propiedad, y toda propiedad del listado de viviendas tiene paredes (departamentos y casas del monte);
//  · una fachada de edificio la pinta cualquiera; adentro de un departamento sin dueño, cualquiera;
//  · tomar: el primero es gratis y tiene que ser un departamento; el segundo se niega; una con dueño no se toma; lo pintado ahí se borra;
//  · con dueño: otro no puede crear ni publicar un diseño ahí (razón «ajena»); el dueño sí;
//  · la lista de dueños llega con los murales, la marca de la ciudad cambia al tomar, y al dejarla vuelve a ser de todos.
// Uso: node harness/pruebas/validar-duenos.mjs [semilla=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad} from '../../src/engine/muros.js';
import {paredesDeCasas} from '../../src/engine/casas-muros.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {propiedadDePared,claseDePropiedad,puedePintar,viviendaDePropiedad,DUENOS} from '../../src/engine/duenos.js';
import {lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
let entrada=null;const S=+(process.argv[2]||1),fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const bp=generateBlueprint({seed:S,team:3}),P=[...paredesDeLaCiudad(bp),...paredesDeCasas(bp)],porN=new Map(P.map(w=>[w.numero,w])),clave=claveCiudad(S,3);
const porProp=new Map();let publicas=0;for(const w of P){const k=propiedadDePared(w);if(!k){publicas++;continue;}if(!claseDePropiedad(k))falla('una pared con una propiedad sin clase',{numero:w.numero,k});(porProp.get(k)||porProp.set(k,[]).get(k)).push(w);}
const lista=propiedadesDe(bp).filter(p=>p.clase==='departamento'||p.clase==='casa_monte');let sinParedes=0;for(const p of lista)if(!porProp.has(p.id))sinParedes++;
if(sinParedes>lista.length*.02)falla('propiedades del listado sin paredes propias',{sinParedes,de:lista.length});
for(const k of porProp.keys())if(!lista.some(p=>p.id===k)){falla('paredes de una propiedad que el listado no tiene',{k});break;}
const B=abrir(':memory:',{plano:c=>c===clave?{paredes:porN,bp}:null}),t=(m)=>new Date(Date.UTC(2026,10,29,12,m)).toISOString();
const deptos=[...porProp.keys()].filter(k=>claseDePropiedad(k)==='departamento'),casaK=[...porProp.keys()].find(k=>claseDePropiedad(k)==='casa_monte'),[d1,d2]=deptos;
const fach=P.find(w=>w.clase==='exterior'&&w.casa==null),w1=porProp.get(d1)[0];
const pintada=w=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let i=0;i<60;i++)pintar(g,(i*7)%L.cols,(i*3)%L.rows,3,M);return {h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)};};
if(!puedePintar(fach,'beto',{[d1]:'ana'}).ok)falla('una fachada de edificio no es pública',{});
// sin dueño: cualquiera crea ahí
{const r=B.crear({ciudad:clave,usuario:'beto',titulo:'x',paredes:[w1.numero]},t(0));if(!r.ok)falla('adentro de un departamento sin dueño no se pudo pintar',{r});else B.soltar({ciudad:clave,usuario:'beto',diseno:r.diseno});}
B.guardar(clave,{cambios:{[w1.numero]:pintada(w1)}},t(1));const m0=B.marca(clave).marca;
if(casaK){const r=B.tomar({ciudad:clave,usuario:'ana',propiedad:casaK},t(2));if(r.ok)falla('la propiedad gratis fue una casa',{r});}
{const r=B.tomar({ciudad:clave,usuario:'ana',propiedad:'L99999-1'},t(2));if(r.ok)falla('se tomó una propiedad que no existe',{r});}
const r1=B.tomar({ciudad:clave,usuario:'ana',propiedad:d1},t(3));if(!r1.ok)falla('no se pudo tomar la primera propiedad',{r1});
if(r1.borradas!==1||B.leer(clave).paredes[w1.numero])falla('lo pintado en la propiedad no se borró al tomarla',{r1});
if(B.marca(clave).marca===m0)falla('la marca no cambia al tomar una propiedad',{});
if(B.murales(clave,'beto').duenos?.[d1]!=='ana')falla('la lista de dueños no llega con los murales',{});
{const r=B.tomar({ciudad:clave,usuario:'ana',propiedad:d2},t(4));if(r.ok)falla('se tomó una segunda propiedad gratis',{r});}
{const r=B.tomar({ciudad:clave,usuario:'beto',propiedad:d1},t(4));if(r.ok)falla('se tomó una propiedad con dueño',{r});}
{const r=B.crear({ciudad:clave,usuario:'beto',titulo:'x',paredes:[w1.numero]},t(5));if(r.ok||r.conflictos?.[0]?.razon!=='ajena')falla('otro pudo pintar adentro de una propiedad con dueño',{r});}
{const r=B.crear({ciudad:clave,usuario:'ana',titulo:'mío',paredes:[w1.numero]},t(6));if(!r.ok)falla('el dueño no pudo pintar lo suyo',{r});
 else{const g=B.borrador({ciudad:clave,usuario:'ana',diseno:r.diseno,cambios:{[w1.numero]:pintada(w1)}},t(7)),pu=B.publicar({ciudad:clave,usuario:'ana',diseno:r.diseno},t(8));if(!g.ok||!pu.ok)falla('el dueño no pudo publicar lo suyo',{g,pu});}}
{const r=B.crear({ciudad:clave,usuario:'beto',titulo:'calle',paredes:[fach.numero]},t(9));if(!r.ok)falla('la calle dejó de ser de todos',{r});}
{const r=B.dejar({ciudad:clave,usuario:'beto',propiedad:d1});if(r.dejadas)falla('otro pudo dejar una propiedad ajena',{r});const r2=B.dejar({ciudad:clave,usuario:'ana',propiedad:d1});if(r2.dejadas!==1||B.murales(clave).duenos?.[d1])falla('la propiedad no quedó libre al dejarla',{r2});}
// (la de entrada: el departamento libre más chico; pedirla dos veces da la misma; a otro le toca otra)
// (la que tiene algo pintado no se entrega sola: se salta)
{const libres=lista.filter(p=>p.clase==='departamento'&&!p.duplex&&porProp.has(p.id)).sort((a,b)=>a.area-b.area||(a.id<b.id?-1:1)),chica=libres[0],w=porProp.get(chica.id)[0];B.guardar(clave,{cambios:{[w.numero]:pintada(w)}},t(18));
 const e=B.tomar({ciudad:clave,usuario:'eva',propiedad:'entrada'},t(19));if(!e.ok||e.propiedad===chica.id||e.borradas)falla('la entrega sola tomó una propiedad con algo pintado',{e,chica:chica.id});B.dejar({ciudad:clave,usuario:'eva',propiedad:e.propiedad});B.guardar(clave,{cambios:{[w.numero]:null}},t(19));}
{const e1=B.tomar({ciudad:clave,usuario:'caro',propiedad:'entrada'},t(20)),e2=B.tomar({ciudad:clave,usuario:'caro',propiedad:'entrada'},t(21)),e3=B.tomar({ciudad:clave,usuario:'dani',propiedad:'entrada'},t(22));
 if(!e1.ok||claseDePropiedad(e1.propiedad)!=='departamento')falla('no se entregó un departamento al entrar',{e1});if(e2.propiedad!==e1.propiedad||!e2.ya)falla('pedir la de entrada dos veces dio otra',{e1,e2});if(!e3.ok||e3.propiedad===e1.propiedad)falla('dos jugadores con la misma propiedad de entrada',{e1,e3});
 const a1=lista.find(p=>p.id===e1.propiedad)?.area,menor=Math.min(...lista.filter(p=>p.clase==='departamento'&&!p.duplex&&porProp.has(p.id)).map(p=>p.area));if(a1!==menor)falla('la de entrada no es el departamento más chico',{a1,menor});
 if(viviendaDePropiedad(e1.propiedad)!==e1.propiedad.replace('-',':'))falla('la vivienda de la propiedad no es la suya',{e1});entrada=e1.propiedad;}
B.cerrar();
console.log(`dueños · ciudad ${S} · ${P.length} paredes: ${publicas} públicas y ${P.length-publicas} de ${porProp.size} propiedades (${deptos.length} departamentos, ${porProp.size-deptos.length} casas del monte; ${sinParedes} del listado sin paredes) · la primera, gratis (${DUENOS.claseGratis}); con dueño, sólo él pinta; la calle, cualquiera · al entrar se entrega ${entrada}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,300)).join('\n')}`);
process.exit(fallas.size?1:0);
