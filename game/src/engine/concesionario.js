// LOS CONCESIONARIOS Y LA COMPRA DE UN CARRO (2026-11-26, Miguel: «concesionarios… todo eso iría en planta baja… cosas que puedan llegar a
// funcionar desde el primer día en el jueguito de pixel art: que alguien pueda comprar un carro… motos y bicicletas, saquémoslas de ahí»).
// Puro, sobre el plano. Es la primera compra del juego —hasta hoy había precios (propiedades.js) pero ni plata ni dueños—, así que trae la
// billetera: el saldo del jugador y lo que es suyo viven en el estado del mundo (estadoMundo.js: E.saldo, E.vehiculos), el mismo que guarda
// puertas y ventanas en el navegador y que en multijugador repartiría un servidor. Después sirve igual para los apartamentos.
//  · CARROS: el catálogo —sólo carros: motos y bicicletas, después—, con sus medidas de caja y su precio, en la escala de propiedades.js
//    (un apartamento vale ~60 a 150 mil).
//  · exhibidosDe(plan): los carros de los salones —los muebles 'vehiculo' de los locales con giro 'concesionario', blueprint.js—, cada uno
//    con su modelo (al azar fijo, por su lugar) y su precio. Su id, 'L{lote}:{n}', es lo que se guarda al comprarlo.
//  · comprar(E, carro): si alcanza y no es de nadie, lo cobra y lo anota; devuelve {ok, motivo, cambios} (el de antes: el carro del salón).
//  · desde el 2026-12-06: el catálogo con marcas, los colores y la rotación del salón; comprarDelCatalogo y misCarros (ver más abajo).
export const SALDO_INICIAL=100000;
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
// LOS CARROS DEL JUGADOR (2026-12-06): lo comprado ya no es el carro del salón —rota— sino uno propio, con su modelo y su color, en el estado
// del mundo (E.carros: id → {ref, color}). Se entrega parqueado en la calle frente al concesionario: junto a la puerta de calle del salón, a
// ENTREGA.calle m de la fachada y en fila a lo largo de la calle (ENTREGA.fila m entre uno y otro).
export const ENTREGA={calle:4.3,fila:5.6};
// EL LÍMITE POR CIUDAD (2026-12-06, Miguel: «hay que dejar un límite de compras por ciudad»): cuántos carros puede tener un jugador en una ciudad
// (el estado del mundo es por ciudad: lib/estadoGuardado.js).
export const LIMITE_CARROS=2;
export const razonLimiteCarros=E=>carrosDe(E).length>=LIMITE_CARROS?`Ya tienes ${LIMITE_CARROS} carros en esta ciudad: es el límite.`:null;// (calle: del andén al carril, sin montarse en el andén —medido en la ciudad 1—)
export const carrosDe=E=>Object.entries(E?.carros||{}).map(([id,c])=>({id,...c}));
export function comprarDelCatalogo(E,ref,color){const M=modeloDe(ref),C=colorDe(color),tope=razonLimiteCarros(E);if(tope)return {ok:false,motivo:tope,limite:true};if(!M)return {ok:false,motivo:'ese modelo no existe'};if(!C)return {ok:false,motivo:'ese color no existe'};
 const s=saldoDe(E);if(s<M.precio)return {ok:false,motivo:`no alcanza: te faltan ${M.precio-s}`};
 const n=Object.keys(E.carros||{}).length+1;let id='C'+n;while(E.carros?.[id])id='C'+(+id.slice(1)+1);E.saldo=s-M.precio;(E.carros||(E.carros={}))[id]={ref:M.id,color:C.id};
 return {ok:true,id,cambios:[{tipo:'saldo',valor:E.saldo,t:Date.now()},{tipo:'carros',clave:id,valor:{ref:M.id,color:C.id},t:Date.now()}]};}
// (dónde quedan: la puerta de calle del salón y hacia afuera; el carro, a lo largo de la calle)
export function entregaCarros(plan){const L=(plan.lots||[]).find(l=>l.giro==='concesionario');if(!L)return null;const lv=L.levels[0],qs=lv.rooms.filter(q=>q.type==='local');
 const en=(d,q)=>{const xs=[d.x0,d.x1],ys=[d.y0,d.y1];return xs.every(x=>x>=q.x-.05&&x<=q.x+q.w+.05)&&ys.every(y=>y>=q.y-.05&&y<=q.y+q.h+.05);};
 const d=lv.doors.find(d=>d.street&&qs.some(q=>en(d,q)))||lv.doors.find(d=>d.street);if(!d)return null;
 const P=L.parts,x0=Math.min(...P.map(p=>p.x)),x1=Math.max(...P.map(p=>p.x+p.w)),z0=Math.min(...P.map(p=>p.y)),z1=Math.max(...P.map(p=>p.y+p.h)),mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2;
 const n=Math.abs(d.y0-d.y1)<1e-6?[0,Math.abs(mz-z1)<Math.abs(mz-z0)?1:-1]:[Math.abs(mx-x1)<Math.abs(mx-x0)?1:-1,0];
 return {x:mx+n[0]*ENTREGA.calle,z:mz+n[1]*ENTREGA.calle,ry:n[1]?Math.PI/2:0,a:[n[1]?1:0,n[0]?1:0],lote:L.id,concesionario:L.shopName||'Concesionario'};}
export function misCarros(E,plan){const D=entregaCarros(plan);if(!D)return [];
 return carrosDe(E).filter(c=>modeloDe(c.ref)&&colorDe(c.color)).map((c,i)=>{const M=modeloDe(c.ref),k=(i%2?-1:1)*Math.ceil(i/2)*ENTREGA.fila;
  return {id:c.id,ref:M.id,modelo:M.estilo,nombre:nombreModelo(M),precio:M.precio,color:colorDe(c.color).hex,colorId:c.color,x:D.x+D.a[0]*k,z:D.z+D.a[1]*k,ry:D.ry,lote:null,concesionario:D.concesionario};});}
// LA BILLETERA: el saldo (con el inicial si nunca se tocó) y lo propio.
export const saldoDe=E=>Number.isFinite(E?.saldo)?E.saldo:SALDO_INICIAL;
export const esMio=(E,id)=>!!E?.vehiculos?.[id];
export function comprar(E,carro){if(!carro)return {ok:false,motivo:'ese carro no existe'};if(esMio(E,carro.id))return {ok:false,motivo:'ya es tuyo'};
 const s=saldoDe(E);if(s<carro.precio)return {ok:false,motivo:`no alcanza: te faltan ${carro.precio-s}`};
 E.saldo=s-carro.precio;(E.vehiculos||(E.vehiculos={}))[carro.id]=true;const t=Date.now();
 return {ok:true,cambios:[{tipo:'saldo',valor:E.saldo,t},{tipo:'vehiculos',clave:carro.id,valor:true,t}]};}
