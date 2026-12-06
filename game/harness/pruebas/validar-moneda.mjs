// LA MONEDA, MEDIDA (2026-11-29, engine/moneda.js, servidor/pintura.mjs). En node, con la base en memoria y el plano de la ciudad:
//  · publicar una pared pública con algo pintado paga MONEDA.porPared; la misma pared no vuelve a pagarle al mismo jugador antes de
//    MONEDA.cadaHoras, y después sí; lo de adentro de una propiedad no paga;
//  · el «me gusta» de un jugador CON cuenta le paga MONEDA.porLike al autor, y quitarlo se lo descuenta; el de uno sin cuenta no paga;
//  · comprar: sin saldo se niega y dice cuánto falta; con saldo se descuenta el precio del listado, la propiedad queda de quien paga y otro
//    ya no la puede comprar; una casa del monte también se compra;
//  · el saldo que llega con los murales es el de inicio (MONEDA.inicial, 2026-12-06) más la suma de los movimientos, y nunca queda negativo por comprar;
//  · el límite por ciudad (2026-12-06): con LIMITES.viviendas no se toma ni se compra otra; se mira antes que el saldo.
// Uso: node harness/pruebas/validar-moneda.mjs [semilla=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad} from '../../src/engine/muros.js';
import {paredesDeCasas} from '../../src/engine/casas-muros.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {propiedadDePared,claseDePropiedad,LIMITES} from '../../src/engine/duenos.js';
import {MONEDA,dinero} from '../../src/engine/moneda.js';
import {lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
const S=+(process.argv[2]||1),fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const bp=generateBlueprint({seed:S,team:3}),P=[...paredesDeLaCiudad(bp),...paredesDeCasas(bp)],porN=new Map(P.map(w=>[w.numero,w])),C=claveCiudad(S,3),props=propiedadesDe(bp);
const B=abrir(':memory:',{plano:c=>c===C?{paredes:porN,bp}:null});let reloj=0;const t=(h=0)=>new Date(Date.UTC(2026,10,29,0,0,reloj++)+h*36e5).toISOString();
const pintada=w=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let i=0;i<80;i++)pintar(g,(i*7)%L.cols,(i*3)%L.rows,3,M);return {h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)};};
const saldo=u=>B.murales(C,u).saldo;
// (publica una pared: crear, borrador, publicar) → lo que devolvió publicar
const publica=(u,w,h=0)=>{const c=B.crear({ciudad:C,usuario:u,titulo:'x',paredes:[w.numero]},t(h));if(!c.ok)return c;const g=B.borrador({ciudad:C,usuario:u,diseno:c.diseno,cambios:{[w.numero]:pintada(w)}},t(h));if(!g.ok)return g;return {...B.publicar({ciudad:C,usuario:u,diseno:c.diseno},t(h)),id:c.diseno};};
// (una fachada por edificio: cada una es un diseño aparte)
const fachadas=[];{const visto=new Set();for(const w of P)if(w.clase==='exterior'&&w.casa==null&&!w.plano&&!propiedadDePared(w)&&!visto.has(w.lote)&&w.ancho>3){visto.add(w.lote);fachadas.push(w);}}
const p1=publica('ana',fachadas[0]);if(!p1.ok||p1.ganado!==MONEDA.porPared||saldo('ana')!==MONEDA.inicial+MONEDA.porPared)/* (con el saldo de inicio —2026-12-06—) */falla('publicar una pared pública no pagó lo que dice la tabla',{p1,saldo:saldo('ana')});
// (la misma pared, otra vez: suya, así que puede repintarla; no paga hasta pasadas las horas)
const p2=publica('ana',fachadas[0],1);if(!p2.ok||p2.ganado!==0)falla('repintar la misma pared volvió a pagar antes de tiempo',{p2});
const p3=publica('ana',fachadas[0],MONEDA.cadaHoras+2);if(!p3.ok||p3.ganado!==MONEDA.porPared)falla('pasadas las horas, la pared no volvió a pagar',{p3});
// (adentro de una propiedad no paga)
{const wi=P.find(w=>w.clase==='interior'&&claseDePropiedad(propiedadDePared(w)||'')==='departamento'),antes=saldo('ana'),r=publica('ana',wi,MONEDA.cadaHoras+3);if(!r.ok||r.ganado||saldo('ana')!==antes)falla('pintar adentro de una propiedad pagó',{r});}
// (los «me gusta»)
{const antes=saldo('ana');B.votar({ciudad:C,usuario:'beto',diseno:p3.id,valor:1});if(saldo('ana')!==antes)falla('el me gusta de un jugador sin cuenta pagó',{});
 const k=B.registrar({usuario:'caro',clave:'clavecaro'},t());B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:1});if(saldo('ana')!==antes+MONEDA.porLike)falla('el me gusta de un jugador con cuenta no pagó',{saldo:saldo('ana'),antes});
 B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:1});if(saldo('ana')!==antes+MONEDA.porLike)falla('votar dos veces lo mismo pagó dos veces',{});
 B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:-1});if(saldo('ana')!==antes)falla('quitar el me gusta no descontó',{saldo:saldo('ana'),antes});}
// (comprar)
const conParedes=new Set(P.map(propiedadDePared).filter(Boolean)),deptos=props.filter(p=>p.clase==='departamento'&&!p.duplex&&conParedes.has(p.id)).sort((a,b)=>a.precio-b.precio),casa=props.filter(p=>p.clase==='casa_monte'&&conParedes.has(p.id)).sort((a,b)=>a.precio-b.precio)[0];
const e=B.tomar({ciudad:C,usuario:'ana',propiedad:'entrada'},t());if(!e.ok||e.pagado)falla('la propiedad de entrada no fue gratis',{e});
const barato=deptos.find(p=>p.id!==e.propiedad),caro=deptos.find(p=>p.id!==e.propiedad&&p.precio>saldo('ana'));{const r=B.tomar({ciudad:C,usuario:'ana',propiedad:caro.id},t());if(r.ok||!/Te faltan/.test(r.razon||''))falla('se compró sin saldo, o no dijo cuánto falta',{r,saldo:saldo('ana'),precio:caro.precio});}
// (se gana lo que falta publicando en otros edificios)
let k=1;while(saldo('ana')<barato.precio&&k<fachadas.length){const r=publica('ana',fachadas[k++],MONEDA.cadaHoras+4);if(!r.ok){falla('no se pudo publicar para juntar saldo',{r});break;}}
const antes=saldo('ana'),c1=B.tomar({ciudad:C,usuario:'ana',propiedad:barato.id},t());
if(!c1.ok||c1.pagado!==barato.precio||saldo('ana')!==antes-barato.precio||B.murales(C).duenos[barato.id]!=='ana')falla('la compra no descontó el precio o no dejó la propiedad a quien pagó',{c1,antes,precio:barato.precio,saldo:saldo('ana')});
if(saldo('ana')<0)falla('el saldo quedó negativo',{saldo:saldo('ana')});if(B.tomar({ciudad:C,usuario:'beto',propiedad:barato.id},t()).ok)falla('otro compró una propiedad con dueño',{});
{const r=B.tomar({ciudad:C,usuario:'ana',propiedad:casa.id},t());if(r.ok!==(antes-barato.precio>=casa.precio))falla('la casa del monte no siguió la regla del saldo',{r,precio:casa.precio});}
{const m=B.murales(C,'ana'),suma=m.movimientos.reduce((a,x)=>a+x.cantidad,0);if(m.movimientos.length<20&&MONEDA.inicial+suma!==m.saldo)falla('el saldo no es la suma de los movimientos',{suma,saldo:m.saldo});}
// (EL LÍMITE POR CIUDAD —2026-12-06, engine/duenos.js LIMITES—: con LIMITES.viviendas viviendas en la ciudad no se toma ni se compra otra,
// aunque alcance el saldo; el servidor lo dice)
const R={};{const D=()=>B.murales(C).duenos,mias=()=>Object.values(D()).filter(u=>u==='ana').length,junta=precio=>{while(saldo('ana')<precio&&k<fachadas.length){const r=publica('ana',fachadas[k++],MONEDA.cadaHoras+5);if(!r.ok)break;}};
 for(let j=0;j<6&&mias()<LIMITES.viviendas;j++){const libre=deptos.find(p=>!D()[p.id]);junta(libre.precio);if(!B.tomar({ciudad:C,usuario:'ana',propiedad:libre.id},t()).ok)break;}
 R.mias=mias();if(R.mias!==LIMITES.viviendas)falla('no se pudo llegar al límite de viviendas para probarlo',{mias:R.mias,saldo:saldo('ana'),fachadasUsadas:k});
 else{const libre=deptos.find(p=>!D()[p.id]);junta(libre.precio);R.saldo=saldo('ana');const r=B.tomar({ciudad:C,usuario:'ana',propiedad:libre.id},t());R.razon=r.razon;
  if(r.ok||!r.limite)falla('se pasó del límite de viviendas por ciudad',{r,mias:mias(),saldo:saldo('ana'),precio:libre.precio});/* (el límite se mira antes que el saldo: la razón es el límite, no cuánto falta) */if(/Te faltan/.test(r.razon||''))falla('el límite no se mira antes que el saldo',{r});}}
console.log(`moneda · ciudad ${S} · una pared pública paga ${dinero(MONEDA.porPared)} (otra vez a las ${MONEDA.cadaHoras} h), un me gusta con cuenta ${dinero(MONEDA.porLike)} · el departamento más barato ${dinero(deptos[0].precio)}, comprado ${barato.id} por ${dinero(barato.precio)} tras ${k} paredes · la casa del monte más barata ${dinero(casa.precio)}`);
B.cerrar();
console.log(`límite · ${R.mias} viviendas en la ciudad; la siguiente, con ${dinero(R.saldo||0)}: «${R.razon||'—'}»`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [kk,f] of fallas)console.log(`  ${f.n}\t${kk}\n${f.ej.map(x=>'        '+JSON.stringify(x).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
