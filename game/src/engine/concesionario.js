import {dinero} from './moneda.js';
// LOS CONCESIONARIOS Y LA COMPRA DE UN CARRO (2026-11-26, Miguel: «concesionarios… todo eso iría en planta baja… cosas que puedan llegar a
// funcionar desde el primer día en el jueguito de pixel art: que alguien pueda comprar un carro… motos y bicicletas, saquémoslas de ahí»).
// Puro, sobre el plano. (Hasta el 2026-12-06 la plata y lo comprado vivían en el estado del mundo del navegador —E.saldo, E.vehiculos—; desde
// entonces viven en el servidor: las monedas y la tabla de carros con su placa.)
//  · CARROS: los estilos de carrocería —sólo carros: motos y bicicletas, después—, con sus medidas de caja (lib/autos3d.js los dibuja).
//  · exhibidosDe(plan): los carros de los salones —los muebles 'vehiculo' de los locales con giro 'concesionario', blueprint.js—, cada uno
//    con su modelo del catálogo y su color, que rotan cada hora (ver más abajo). Su id, 'L{lote}:{n}', es el del lugar.
//  · el catálogo con marcas, los colores, las placas por ciudad, razonParaNoComprarCarro y misCarros (ver más abajo).
export const CARROS=[
 {id:'compacto',nombre:'Compacto',precio:18000,largo:3.8,ancho:1.7,alto:1.45,color:'#d64541'},
 {id:'sedan',nombre:'Sedán',precio:26000,largo:4.5,ancho:1.8,alto:1.45,color:'#2e6fbf'},
 {id:'pickup',nombre:'Pickup',precio:34000,largo:5,ancho:1.9,alto:1.8,color:'#e9e4d8'},
 {id:'camioneta',nombre:'Camioneta',precio:38000,largo:4.7,ancho:1.9,alto:1.75,color:'#2d3436'},
 {id:'deportivo',nombre:'Deportivo',precio:55000,largo:4.4,ancho:1.85,alto:1.25,color:'#f1c40f'},
];
const PORID=new Map(CARROS.map(c=>[c.id,c]));
export const carroDe=id=>PORID.get(id)||null;
const h=(a,b)=>{let x=Math.imul(a|0,374761393)+Math.imul(b|0,668265263);x=Math.imul(x^x>>>13,1274126177);return((x^x>>>16)>>>0)/4294967296;};
// (los carros de los salones: centro, giro y modelo; las coordenadas del plano —x, y— son las del mundo —x, z—)
// EL CATÁLOGO, LOS COLORES Y LA ROTACIÓN (2026-12-06, Miguel: «al entrar al concesionario, varios carros en exhibición; al seleccionar uno, escoger
// el color, y con las flechas ver otras marcas y estilos, para no llenar el concesionario con todos sino con algunos, y que roten de vez en
// cuando»). Las marcas son inventadas (ninguna real). Cada modelo es de un ESTILO —uno de CARROS: su carrocería, sus medidas (lib/autos3d.js)—
// con su nombre y su precio. En el salón se exhiben los que caben; qué modelo y qué color va en cada lugar cambia cada ROTACION.ms, igual para
// todos los jugadores (sale de la hora, no del azar), y en un salón nunca se repite un modelo.
export const MARCAS=['Aurora','Tamba','Cóndor','Brío'];
export const CATALOGO=[
 {id:'aurora-brisa',marca:'Aurora',nombre:'Brisa',estilo:'compacto',precio:17500},{id:'aurora-via',marca:'Aurora',nombre:'Vía',estilo:'sedan',precio:24500},
 {id:'aurora-altura',marca:'Aurora',nombre:'Altura',estilo:'camioneta',precio:39000},{id:'tamba-uno',marca:'Tamba',nombre:'Uno',estilo:'compacto',precio:15500},
 {id:'tamba-faena',marca:'Tamba',nombre:'Faena',estilo:'pickup',precio:33000},{id:'tamba-sierra',marca:'Tamba',nombre:'Sierra',estilo:'camioneta',precio:36500},
 {id:'condor-s',marca:'Cóndor',nombre:'S',estilo:'deportivo',precio:58000},{id:'condor-real',marca:'Cóndor',nombre:'Real',estilo:'sedan',precio:29500},
 {id:'condor-andes',marca:'Cóndor',nombre:'Andes',estilo:'pickup',precio:37000},{id:'brio-chispa',marca:'Brío',nombre:'Chispa',estilo:'compacto',precio:19000},
 {id:'brio-rayo',marca:'Brío',nombre:'Rayo',estilo:'deportivo',precio:52000},{id:'brio-ciudad',marca:'Brío',nombre:'Ciudad',estilo:'sedan',precio:22500}];
export const COLORES=[{id:'rojo',nombre:'Rojo',hex:'#d64541'},{id:'azul',nombre:'Azul',hex:'#2e6fbf'},{id:'blanco',nombre:'Blanco',hex:'#ece8df'},{id:'negro',nombre:'Negro',hex:'#2d3436'},
 {id:'gris',nombre:'Gris',hex:'#8e959b'},{id:'amarillo',nombre:'Amarillo',hex:'#f1c40f'},{id:'verde',nombre:'Verde',hex:'#2f9e6b'},{id:'naranja',nombre:'Naranja',hex:'#e67e22'}];
export const ROTACION={ms:3600000,pasos:[1,5,7,11,13]};// (cada hora; pasos: los saltos posibles en el catálogo entre un lugar y el siguiente del salón —se usan los primos con su largo: no se repite—)
const mcd=(a,b)=>b?mcd(b,a%b):a;
const PORREF=new Map(CATALOGO.map(m=>[m.id,m])),PORCOLOR=new Map(COLORES.map(c=>[c.id,c]));
export const modeloDe=ref=>PORREF.get(ref)||null;
export const colorDe=id=>PORCOLOR.get(id)||null;
export const nombreModelo=m=>m?`${m.marca} ${m.nombre}`:'';
export const turnoDe=(t=Date.now())=>Math.floor(t/ROTACION.ms);
// (los carros de los salones: centro, giro, modelo del catálogo y color; las coordenadas del plano —x, y— son las del mundo —x, z—. El id del
// lugar, 'L{lote}:{n}', no cambia con la rotación; modelo es el estilo —la carrocería— y ref el modelo del catálogo)
export function exhibidosDe(plan,t=Date.now()){const out=[],turno=turnoDe(t),N=CATALOGO.length;
 for(const L of plan.lots||[]){if(L.giro!=='concesionario')continue;const lv=L.levels?.[0];if(!lv)continue;let n=0;const base=Math.floor(h(L.id*97+turno,13)*N),pasos=ROTACION.pasos.filter(p=>mcd(p,N)===1),paso=pasos[Math.floor(h(L.id*89+turno,17)*pasos.length)];/* (cada hora otro punto de partida: fijo para esa hora y ese salón) */
  for(const f of lv.furniture||[]){if(f.kind!=='vehiculo')continue;const M=CATALOGO[(base+n*paso)%N],C=COLORES[(Math.floor(h(L.id*31+n,11)*COLORES.length)+turno*3)%COLORES.length],E=carroDe(M.estilo);
   out.push({id:`L${L.id}:${n}`,lote:L.id,nivel:0,x:f.x+f.w/2,z:f.y+f.h/2,ry:f.ry||0,lugar:{w:f.w,h:f.h},modelo:M.estilo,ref:M.id,marca:M.marca,nombre:nombreModelo(M),estilo:E.nombre,precio:M.precio,color:C.hex,colorId:C.id,concesionario:L.shopName||'Concesionario'});n++;}}
 return out;}
// LOS CARROS DEL JUGADOR Y LAS PLACAS (2026-12-06, Miguel: «una cantidad limitada de carros para circular… le podemos colocar placa: sólo hay una
// cantidad de placas; así hay escasez» y «el servidor guarda las propiedades de cada jugador»). Lo comprado vive en el SERVIDOR
// (servidor/pintura.mjs, la tabla carro: ciudad, placa, dueño, modelo y color), compartido entre jugadores, y se paga con las monedas del
// servidor (engine/moneda.js: con el saldo de inicio). Cada ciudad emite PLACAS.porViviendas de sus viviendas —un número fijo—: cuando se
// acaban, no se venden más carros (la reventa, más adelante). Cada carro lleva la suya: 3 letras de la ciudad y 3 números, todas distintas.
// Se entrega parqueado en la calle frente al concesionario: junto a la puerta de calle del salón, a ENTREGA.calle m de la fachada y en fila a lo
// largo de la calle (ENTREGA.fila m entre uno y otro).
export const ENTREGA={calle:4.3,fila:5.6};// (calle: del andén al carril, sin montarse en el andén —medido en la ciudad 1—)
export const PLACAS={porViviendas:6,minimo:4};
// EL LÍMITE POR JUGADOR (2026-12-06, «un límite de compras por ciudad»): cuántos carros puede tener cada uno en una ciudad.
export const LIMITE_CARROS=2;
export const totalPlacas=viviendas=>Math.max(PLACAS.minimo,Math.ceil(viviendas/PLACAS.porViviendas));
const LETRAS='BCDFGHJKLMNPRSTVWXYZ';
// (las placas de una ciudad: el mismo prefijo de 3 letras —sale de su clave— y números de 100 a 999 que no se repiten —37 es primo con 900—)
export function placasDe(ciudad,total){let x=0;for(const ch of String(ciudad))x=Math.imul(x^ch.charCodeAt(0),16777619)>>>0;const pre=[0,1,2].map(k=>LETRAS[(x>>>(k*5))%LETRAS.length]).join('');
 return Array.from({length:Math.min(total,900)},(_,i)=>pre+String((i*37+101)%900+100));}
// ¿se puede comprar este carro? → null si sí, o la razón (en este orden: que exista, el límite del jugador, las placas, la plata)
export function razonParaNoComprarCarro({ref,color,saldo,mios,quedan}){const M=modeloDe(ref);if(!M)return 'Ese modelo no existe.';if(!colorDe(color))return 'Ese color no existe.';
 if(mios>=LIMITE_CARROS)return `Ya tienes ${LIMITE_CARROS} carros en esta ciudad: es el límite.`;if(!(quedan>0))return 'No quedan placas en esta ciudad: no se venden más carros por ahora.';
 if(saldo<M.precio)return `Te faltan ${dinero(M.precio-saldo)}.`;return null;}
export function entregaCarros(plan){const L=(plan.lots||[]).find(l=>l.giro==='concesionario');if(!L)return null;const lv=L.levels[0],qs=lv.rooms.filter(q=>q.type==='local');
 const en=(d,q)=>{const xs=[d.x0,d.x1],ys=[d.y0,d.y1];return xs.every(x=>x>=q.x-.05&&x<=q.x+q.w+.05)&&ys.every(y=>y>=q.y-.05&&y<=q.y+q.h+.05);};
 const d=lv.doors.find(d=>d.street&&qs.some(q=>en(d,q)))||lv.doors.find(d=>d.street);if(!d)return null;
 const P=L.parts,x0=Math.min(...P.map(p=>p.x)),x1=Math.max(...P.map(p=>p.x+p.w)),z0=Math.min(...P.map(p=>p.y)),z1=Math.max(...P.map(p=>p.y+p.h)),mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2;
 const n=Math.abs(d.y0-d.y1)<1e-6?[0,Math.abs(mz-z1)<Math.abs(mz-z0)?1:-1]:[Math.abs(mx-x1)<Math.abs(mx-x0)?1:-1,0];
 return {x:mx+n[0]*ENTREGA.calle,z:mz+n[1]*ENTREGA.calle,ry:n[1]?Math.PI/2:0,a:[n[1]?1:0,n[0]?1:0],lote:L.id,concesionario:L.shopName||'Concesionario'};}
// (tus carros, donde quedan: lista —la del servidor— [{placa, ref, color}]; su id es la placa)
export function misCarros(lista,plan){const D=entregaCarros(plan);if(!D)return [];
 return (lista||[]).filter(c=>modeloDe(c.ref)&&colorDe(c.color)).map((c,i)=>{const M=modeloDe(c.ref),k=(i%2?-1:1)*Math.ceil(i/2)*ENTREGA.fila;
  return {id:c.placa,placa:c.placa,ref:M.id,modelo:M.estilo,nombre:nombreModelo(M),precio:M.precio,color:colorDe(c.color).hex,colorId:c.color,x:D.x+D.a[0]*k,z:D.z+D.a[1]*k,ry:D.ry,lote:null,concesionario:D.concesionario};});}
