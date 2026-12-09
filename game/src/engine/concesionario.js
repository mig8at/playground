// LOS CONCESIONARIOS Y LA COMPRA DE UN CARRO (2026-11-26, Miguel: «concesionarios… todo eso iría en planta baja… cosas que puedan llegar a
// funcionar desde el primer día en el jueguito de pixel art: que alguien pueda comprar un carro… motos y bicicletas, saquémoslas de ahí»).
// Puro, sobre el plano. Es la primera compra del juego —hasta hoy había precios (propiedades.js) pero ni plata ni dueños—, así que trae la
// billetera: el saldo del jugador y lo que es suyo viven en el estado del mundo (estadoMundo.js: E.saldo, E.vehiculos), el mismo que guarda
// puertas y ventanas en el navegador y que en multijugador repartiría un servidor. Después sirve igual para los apartamentos.
//  · CARROS: el catálogo —sólo carros: motos y bicicletas, después—, con sus medidas de caja y su precio, en la escala de propiedades.js
//    (un apartamento vale ~60 a 150 mil).
//  · exhibidosDe(plan): los carros de los salones —los muebles 'vehiculo' de los locales con giro 'concesionario', blueprint.js—, cada uno
//    con su modelo (al azar fijo, por su lugar) y su precio. Su id, 'L{lote}:{n}', es lo que se guarda al comprarlo.
//  · comprar(E, carro): si alcanza y no es de nadie, lo cobra y lo anota; devuelve {ok, motivo, cambios}.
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
export function exhibidosDe(plan){const out=[];
 for(const L of plan.lots||[]){if(L.giro!=='concesionario')continue;const lv=L.levels?.[0];if(!lv)continue;let n=0;
  for(const f of lv.furniture||[]){if(f.kind!=='vehiculo')continue;const m=CARROS[Math.floor(h(L.id*31+n,7)*CARROS.length)];
   out.push({id:`L${L.id}:${n}`,lote:L.id,nivel:0,x:f.x+f.w/2,z:f.y+f.h/2,ry:f.ry||0,lugar:{w:f.w,h:f.h},modelo:m.id,nombre:m.nombre,precio:m.precio,concesionario:L.shopName||'Concesionario'});n++;}}
 return out;}
// LA BILLETERA: el saldo (con el inicial si nunca se tocó) y lo propio.
export const saldoDe=E=>Number.isFinite(E?.saldo)?E.saldo:SALDO_INICIAL;
export const esMio=(E,id)=>!!E?.vehiculos?.[id];
export function comprar(E,carro){if(!carro)return {ok:false,motivo:'ese carro no existe'};if(esMio(E,carro.id))return {ok:false,motivo:'ya es tuyo'};
 const s=saldoDe(E);if(s<carro.precio)return {ok:false,motivo:`no alcanza: te faltan ${carro.precio-s}`};
 E.saldo=s-carro.precio;(E.vehiculos||(E.vehiculos={}))[carro.id]=true;const t=Date.now();
 return {ok:true,cambios:[{tipo:'saldo',valor:E.saldo,t},{tipo:'vehiculos',clave:carro.id,valor:true,t}]};}
