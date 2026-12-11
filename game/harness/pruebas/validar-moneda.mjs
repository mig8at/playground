// LA MONEDA, MEDIDA (2026-11-29, engine/moneda.js, servidor/pintura.mjs). En node, con la base en memoria y el plano de la ciudad:
//  · publicar NO paga (desde el 2026-12-10: el espacio se mide en baldosas —engine/cupo.js— y las monedas se ganan con los «me gusta»);
//  · EL CUPO DE BALDOSAS (2026-12-10): un jugador nuevo tiene CUPO.gratis; una obra que toca más no se publica y dice cuántas faltan y
//    cuánto cuestan; comprarlas descuenta el precio y entonces sí; repintar lo suyo no gasta más; lo de adentro no cuenta; sin saldo, no se
//    compra;
//  · el «me gusta» de un jugador CON cuenta le paga MONEDA.porLike al autor, y quitarlo se lo descuenta; el de uno sin cuenta no paga;
//  · comprar: sin saldo se niega y dice cuánto falta; con saldo se descuenta el precio del listado, la propiedad queda de quien paga y otro
//    ya no la puede comprar; una casa del monte también se compra;
//  · el saldo guardado es el de inicio (MONEDA.inicial, 2026-12-06) más la suma de los movimientos, y nunca queda negativo por comprar;
//  · LAS MONEDAS DEL DÍA (2026-12-10): cada día MONEDA.diaria gratis, que se gastan primero; lo que no se gasta no pasa a mañana; al otro
//    día vuelven enteras; lo que se puede gastar es lo guardado más lo que queda del día;
//  · LA COMPRA DE MONEDAS (2026-12-10): con el pago simulado, un paquete suma sus monedas y deja su pedido pagado; sin medio de pago no se vende;
//  · el límite por ciudad (2026-12-06): con LIMITES.viviendas no se toma ni se compra otra; se mira antes que el saldo.
// Uso: node harness/pruebas/validar-moneda.mjs [semilla=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad} from '../../src/engine/muros.js';
import {paredesDeCasas} from '../../src/engine/casas-muros.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {propiedadDePared,claseDePropiedad,LIMITES} from '../../src/engine/duenos.js';
import {MONEDA,dinero,PAQUETES} from '../../src/engine/moneda.js';
import {CUPO} from '../../src/engine/cupo.js';
import {lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
const S=+(process.argv[2]||1),fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const bp=generateBlueprint({seed:S,team:3}),P=[...paredesDeLaCiudad(bp),...paredesDeCasas(bp)],porN=new Map(P.map(w=>[w.numero,w])),C=claveCiudad(S,3),props=propiedadesDe(bp);
const B=abrir(':memory:',{plano:c=>c===C?{paredes:porN,bp}:null,pagos:{simulado:true}});let reloj=0;const t=(h=0)=>new Date(Date.UTC(2026,10,29,0,0,reloj++)+h*36e5).toISOString();
const pintada=w=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);/* (un cuadro de 30 × 30 en el primer lugar pintable: cabe en el cupo gratis —engine/cupo.js—) */let i0=M.findIndex(v=>v);if(i0<0)i0=0;const c0=i0%L.cols,f0=Math.floor(i0/L.cols);for(let f=f0;f<Math.min(L.rows,f0+30);f++)for(let c=c0;c<Math.min(L.cols,c0+30);c++)pintar(g,c,f,3,M);return {h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)};};
const saldo=u=>B.monedas({ciudad:C,usuario:u},t()).saldo;/* (lo que puede gastar: lo guardado más lo del día, a la hora de la prueba) */
// (publica una pared: crear, borrador, publicar) → lo que devolvió publicar
const publica=(u,w,h=0)=>{const c=B.crear({ciudad:C,usuario:u,titulo:'x',paredes:[w.numero]},t(h));if(!c.ok)return c;const g=B.borrador({ciudad:C,usuario:u,diseno:c.diseno,cambios:{[w.numero]:pintada(w)}},t(h));if(!g.ok)return g;return {...B.publicar({ciudad:C,usuario:u,diseno:c.diseno},t(h)),id:c.diseno};};
// (una fachada por edificio: cada una es un diseño aparte)
const fachadas=[];{const visto=new Set();for(const w of P)if(w.clase==='exterior'&&w.casa==null&&!w.plano&&!propiedadDePared(w)&&!visto.has(w.lote)&&w.ancho>3){visto.add(w.lote);fachadas.push(w);}}
const p1=publica('ana',fachadas[0]);if(!p1.ok||saldo('ana')!==MONEDA.inicial+MONEDA.diaria)/* (con el saldo de inicio —2026-12-06—; publicar ya no paga) */falla('publicar una pared pública cambió el saldo (ya no paga)',{p1,saldo:saldo('ana')});
const p3=publica('ana',fachadas[0],1);if(!p3.ok)falla('repintar la misma pared no se publicó',{p3});
// (adentro de una propiedad tampoco)
{const wi=P.find(w=>w.clase==='interior'&&claseDePropiedad(propiedadDePared(w)||'')==='departamento'),antes=saldo('ana'),r=publica('ana',wi,3);if(!r.ok||saldo('ana')!==antes)falla('pintar adentro de una propiedad cambió el saldo',{r});}
// (las monedas, de los «me gusta»: cada jugador con cuenta que vota la obra de ana le paga MONEDA.porLike —para juntar lo de las compras—)
let votantes=0;const junta=precio=>{while(saldo('ana')<precio&&votantes<400){const u='voto'+(++votantes),k=B.registrar({usuario:u,clave:'clave'+u},t());B.votar({ciudad:C,usuario:u,token:k.token,diseno:p3.id,valor:1});}};
// (los «me gusta»)
{const antes=saldo('ana');B.votar({ciudad:C,usuario:'beto',diseno:p3.id,valor:1});if(saldo('ana')!==antes)falla('el me gusta de un jugador sin cuenta pagó',{});
 const k=B.registrar({usuario:'caro',clave:'clavecaro'},t());B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:1});if(saldo('ana')!==antes+MONEDA.porLike)falla('el me gusta de un jugador con cuenta no pagó',{saldo:saldo('ana'),antes});
 B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:1});if(saldo('ana')!==antes+MONEDA.porLike)falla('votar dos veces lo mismo pagó dos veces',{});
 B.votar({ciudad:C,usuario:'caro',token:k.token,diseno:p3.id,valor:-1});if(saldo('ana')!==antes)falla('quitar el me gusta no descontó',{saldo:saldo('ana'),antes});}
// (comprar)
const conParedes=new Set(P.map(propiedadDePared).filter(Boolean)),deptos=props.filter(p=>p.clase==='departamento'&&!p.duplex&&conParedes.has(p.id)).sort((a,b)=>a.precio-b.precio),casa=props.filter(p=>p.clase==='casa_monte'&&conParedes.has(p.id)).sort((a,b)=>a.precio-b.precio)[0];
const e=B.tomar({ciudad:C,usuario:'ana',propiedad:'entrada'},t());if(!e.ok||e.pagado)falla('la propiedad de entrada no fue gratis',{e});
const barato=deptos.find(p=>p.id!==e.propiedad),caro=deptos.find(p=>p.id!==e.propiedad&&p.precio>saldo('ana'));{const r=B.tomar({ciudad:C,usuario:'ana',propiedad:caro.id},t());if(r.ok||!/Te faltan/.test(r.razon||''))falla('se compró sin saldo, o no dijo cuánto falta',{r,saldo:saldo('ana'),precio:caro.precio});}
// (lo que falta, con «me gusta»)
junta(barato.precio);let k=votantes;
const antes=saldo('ana'),c1=B.tomar({ciudad:C,usuario:'ana',propiedad:barato.id},t());
if(!c1.ok||c1.pagado!==barato.precio||saldo('ana')!==antes-barato.precio||B.murales(C).duenos[barato.id]!=='ana')falla('la compra no descontó el precio o no dejó la propiedad a quien pagó',{c1,antes,precio:barato.precio,saldo:saldo('ana')});
if(saldo('ana')<0)falla('el saldo quedó negativo',{saldo:saldo('ana')});if(B.tomar({ciudad:C,usuario:'beto',propiedad:barato.id},t()).ok)falla('otro compró una propiedad con dueño',{});
{const r=B.tomar({ciudad:C,usuario:'ana',propiedad:casa.id},t());if(r.ok!==(antes-barato.precio>=casa.precio))falla('la casa del monte no siguió la regla del saldo',{r,precio:casa.precio});}
{const m=B.murales(C,'ana'),suma=m.movimientos.reduce((a,x)=>a+x.cantidad,0),g=B.monedas({ciudad:C,usuario:'ana'},t()).guardado;if(m.movimientos.length<20&&MONEDA.inicial+suma!==g)falla('el saldo guardado no es la suma de los movimientos',{suma,guardado:g});}
// (EL LÍMITE POR CIUDAD —2026-12-06, engine/duenos.js LIMITES—: con LIMITES.viviendas viviendas en la ciudad no se toma ni se compra otra,
// aunque alcance el saldo; el servidor lo dice)
const R={};{const D=()=>B.murales(C).duenos,mias=()=>Object.values(D()).filter(u=>u==='ana').length;
 for(let j=0;j<6&&mias()<LIMITES.viviendas;j++){const libre=deptos.find(p=>!D()[p.id]);junta(libre.precio);if(!B.tomar({ciudad:C,usuario:'ana',propiedad:libre.id},t()).ok)break;}
 R.mias=mias();if(R.mias!==LIMITES.viviendas)falla('no se pudo llegar al límite de viviendas para probarlo',{mias:R.mias,saldo:saldo('ana'),votantes});
 else{const libre=deptos.find(p=>!D()[p.id]);junta(libre.precio);R.saldo=saldo('ana');const r=B.tomar({ciudad:C,usuario:'ana',propiedad:libre.id},t());R.razon=r.razon;
  if(r.ok||!r.limite)falla('se pasó del límite de viviendas por ciudad',{r,mias:mias(),saldo:saldo('ana'),precio:libre.precio});/* (el límite se mira antes que el saldo: la razón es el límite, no cuánto falta) */if(/Te faltan/.test(r.razon||''))falla('el límite no se mira antes que el saldo',{r});}}
// (EL CUPO DE BALDOSAS —engine/cupo.js—: dani, nuevo, pinta una pared entera de afuera —toca más de CUPO.gratis baldosas—)
const Q={};{const cu=()=>B.cupo({ciudad:C,usuario:'dani'});const c0=cu();Q.inicio=c0;if(!c0.ok||c0.cupo!==CUPO.gratis||c0.usadas.length)falla('un jugador nuevo no empieza con el cupo gratis y sin baldosas',{c0});
 const llena=w=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)pintar(g,c,f,5,M);return {h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)};};
 const w=fachadas.find(x=>x.ancho>5&&x!==fachadas[0]),pub=(u,w,s)=>{const c=B.crear({ciudad:C,usuario:u,titulo:'c',paredes:[w.numero]},t());if(!c.ok)return c;const g=B.borrador({ciudad:C,usuario:u,diseno:c.diseno,cambios:{[w.numero]:s}},t());if(!g.ok)return g;return B.publicar({ciudad:C,usuario:u,diseno:c.diseno},t());};
 const r1=pub('dani',w,llena(w));Q.rechazo=r1;if(r1.ok||!r1.cupo||!(r1.cupo.faltan>0)||!/te falta/.test(r1.razon||''))falla('una obra que se pasa del cupo se publicó, o no dijo cuántas faltan',{r1});
 else{const s0=saldo('dani'),cb=B.comprarCupo({ciudad:C,usuario:'dani',cantidad:r1.cupo.faltan},t());Q.compra=cb;if(!cb.ok||saldo('dani')!==s0-r1.cupo.faltan*CUPO.precio||cb.cupo!==CUPO.gratis+r1.cupo.faltan)falla('comprar cupo no descontó el precio o no subió el cupo',{cb,s0,saldo:saldo('dani')});
  const r2=pub('dani',w,llena(w));if(!r2.ok)falla('con el cupo comprado la obra no se publicó',{r2});const c2=cu();Q.usadas=c2.usadas.length;if(c2.usadas.length!==r1.cupo.usadas)falla('lo publicado no cuenta las baldosas que dijo',{usadas:c2.usadas.length,esperadas:r1.cupo.usadas});
  const r3=pub('dani',w,llena(w));if(!r3.ok||cu().usadas.length!==c2.usadas.length)falla('repintar lo suyo gastó más cupo',{r3});
  const wi=P.find(x=>x.clase==='interior'&&!propiedadDePared(x)),ri=pub('dani',wi,llena(wi));if(ri.ok&&cu().usadas.length!==c2.usadas.length)falla('lo de adentro contó para el cupo',{});
  const r4=B.comprarCupo({ciudad:C,usuario:'dani',cantidad:100},t());Q.sinSaldo=r4.razon;if(r4.ok||!/Te faltan/.test(r4.razon||''))falla('se compró cupo sin saldo, o no dijo cuánto falta',{r4,saldo:saldo('dani')});}}
// (LAS MONEDAS DEL DÍA: eva gasta parte de las de hoy; mañana vuelven enteras —no se suman—; un día sin gastar sigue igual)
const DIA={};{const u='eva',d0='2026-12-01T15:00:00Z',d1='2026-12-02T15:00:00Z',d3='2026-12-04T15:00:00Z',m=a=>B.monedas({ciudad:C,usuario:u},a);
 const a0=m(d0);DIA.inicio=a0.hoy;if(a0.hoy.libre!==MONEDA.diaria||a0.saldo!==MONEDA.inicial+MONEDA.diaria)falla('un jugador nuevo no tiene las monedas del día enteras',{a0});
 const r=B.comprarCupo({ciudad:C,usuario:u,cantidad:1},d0),a1=m(d0);DIA.gasto={libre:a1.hoy.libre,guardado:a1.guardado};if(!r.ok||a1.hoy.libre!==MONEDA.diaria-CUPO.precio||a1.guardado!==MONEDA.inicial)falla('al comprar no se gastaron primero las del día',{r,a1});
 const r2=B.comprarCupo({ciudad:C,usuario:u,cantidad:2},d0),a2=m(d0);if(!r2.ok||a2.hoy.libre!==0||a2.guardado!==MONEDA.inicial-(3*CUPO.precio-MONEDA.diaria))falla('pasadas las del día, no se cobró de las guardadas',{r2,a2});
 const b=m(d1);DIA.manana=b.hoy.libre;if(b.hoy.libre!==MONEDA.diaria||b.saldo!==b.guardado+MONEDA.diaria)falla('al otro día las monedas del día no volvieron enteras',{b});
 const c=m(d3);DIA.sinGastar=c.hoy.libre;if(c.hoy.libre!==MONEDA.diaria)falla('las monedas del día se acumularon de un día a otro',{c});
 if(new Date(Date.parse(a0.hoy.reinicia)).getUTCHours()!==(24-MONEDA.zona)%24)falla('las monedas del día no vuelven a la medianoche de Colombia',{reinicia:a0.hoy.reinicia});}
// (LA COMPRA DE MONEDAS: con el pago simulado)
const PED={};{const u='fede',P0=PAQUETES[1],antes=B.monedas({ciudad:C,usuario:u},t()).guardado,r=B.comprarMonedas({ciudad:C,usuario:u,paquete:P0.id},t()),m=B.monedas({ciudad:C,usuario:u},t());PED.r=r;
 if(!r.ok||!r.simulado||m.guardado!==antes+P0.monedas||m.pedidos?.[0]?.estado!=='pagado')falla('comprar un paquete con el pago simulado no sumó sus monedas o no dejó el pedido pagado',{r,m});
 if(B.comprarMonedas({ciudad:C,usuario:u,paquete:'nada'},t()).ok)falla('se compró un paquete que no existe',{});
 const sin=abrir(':memory:',{plano:()=>null}),rs=sin.comprarMonedas({ciudad:C,usuario:u,paquete:P0.id});PED.sinPago=rs.razon;if(rs.ok)falla('sin medio de pago se vendieron monedas',{rs});sin.cerrar();}
console.log(`moneda · ciudad ${S} · publicar no paga, un me gusta con cuenta ${dinero(MONEDA.porLike)} · el departamento más barato ${dinero(deptos[0].precio)}, comprado ${barato.id} por ${dinero(barato.precio)} con ${k} me gusta · la casa del monte más barata ${dinero(casa.precio)}`);
console.log(`día · ${dinero(MONEDA.diaria)} gratis, vuelven a las ${DIA.inicio?.reinicia?.slice(11,16)||'—'} UTC · tras gastar: ${dinero(DIA.gasto?.libre)} del día y ${dinero(DIA.gasto?.guardado)} guardadas · al otro día ${dinero(DIA.manana)} · días después sin gastar ${dinero(DIA.sinGastar)}`);
console.log(`compra · ${PED.r?.ok?`${dinero(PED.r.monedas)} con el pago simulado, pedido ${PED.r.pedido}`:'—'} · sin medio de pago: «${PED.sinPago||'—'}»`);
console.log(`cupo · ${CUPO.gratis} gratis, ${dinero(CUPO.precio)} cada una de más · una pared entera: «${Q.rechazo?.razon||'—'}» · comprada${Q.compra?.ok?`s ${Q.compra.compradas}, cupo ${Q.compra.cupo}`:' —'}, ${Q.usadas??'—'} usadas · sin saldo: «${Q.sinSaldo||'—'}»`);
B.cerrar();
console.log(`límite · ${R.mias} viviendas en la ciudad; la siguiente, con ${dinero(R.saldo||0)}: «${R.razon||'—'}»`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [kk,f] of fallas)console.log(`  ${f.n}\t${kk}\n${f.ej.map(x=>'        '+JSON.stringify(x).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
