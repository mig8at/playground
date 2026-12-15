// ======== El pintado del mundo, desde el 2D (2026-10-16, idea de Miguel) ========
// Cada cuarto de cada edificio y casa, cada fachada, moldura y techo recibe un color de PALETA (medidas.js), por su
// función (FAMILIA_CUARTO) y de modo que dos cuartos que se tocan —en el mismo piso— no repitan color ni queden casi
// iguales (ΔE ≥ reglas.vecinos), y dos lotes vecinos tengan fachadas distintas (ΔE ≥ reglas.fachadas). Determinista por
// semilla. Deja en cada lote L.colores {fachada, moldura, techo, pasillo: {nivel: color}, cuartos: {'nivel:id': color}} y
// en cada casa h.colores {fachada, moldura, techo, puerta, cuartos: {'nivel:id': color}} —en el lote o la casa, no en el
// plano: los planos de las casas se comparten (planHogar los guarda)—. colorCuarto(dueño, nivel, cuarto) lo lee.
import {PALETA,FAMILIA_CUARTO,PARED_ADENTRO} from './medidas.js';
import {nivelMansarda} from './duplex.js';

const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
export function lab(h){const [r,g,b]=hex(h).map(lin),X=(.4124*r+.3576*g+.1805*b)/.95047,Y=.2126*r+.7152*g+.0722*b,Z=(.0193*r+.1192*g+.9505*b)/1.08883,f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;
 return [116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z))];}
export const deltaE=(a,b)=>{const p=lab(a),q=lab(b);return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);};
export const luminancia=h=>{const [r,g,b]=hex(h).map(lin);return .2126*r+.7152*g+.0722*b;};
export const contraste=(a,b)=>{const x=luminancia(a),y=luminancia(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
export const familiaDe=t=>FAMILIA_CUARTO[t]||'trabajo';

const rng=s=>{let n=s>>>0;return ()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};};
// el primero de la lista (barajada) que se aleja lo pedido de todos los vecinos ya pintados; si ninguno, el que más se aleja
const elegir=(lista,vecinos,min,r)=>{const L=[...lista].sort(()=>r()-.5);let mejor=null,md=-1;for(const c of L){const d=vecinos.length?Math.min(...vecinos.map(v=>deltaE(c,v))):1e9;if(d>=min)return c;if(d>md){md=d;mejor=c;}}return mejor;};
// dos rectángulos que se tocan (comparten un tramo de borde de más de 0,3 m)
const tocan=(a,b)=>{const ox=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0),oz=Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0),E=.02;return (Math.abs(ox)<=E&&oz>.3)||(Math.abs(oz)<=E&&ox>.3);};

// la misma tinta más oscura (k < 1) o más clara (k > 1), en sRGB
export const sombra=(h,k)=>'#'+hex(h).map(c=>Math.round(Math.max(0,Math.min(1,c*k))*255).toString(16).padStart(2,'0')).join('');
// ---- El esquema de cada edificio (2026-11-22, Miguel: «una mejor paleta de colores por edificio para puertas, ventanas,
// pared, detalles de columnas y techos») ----
// Un edificio lleva un esquema diseñado entero (PALETA.fachadas: pared, detalle, marco, puerta, zócalo, techo, culata) de
// los que caben en su barrio (PALETA.fachadasDe) y uno de los tonos de su pared. Entre vecinos, el que más se aleja: la
// pared y la puerta (distancia: ΔE de las paredes + la mitad del de las puertas) a lo menos reglas.fachadas; si ninguno
// alcanza, el que más se aleja. Las piezas no se mezclan entre esquemas: así combinan.
// (2026-12-15, LA CIUDAD A COLOR: la puerta de cada edificio, de PALETA.puertas —una que se aleje de la pared—, y sus escalones, la pared
// más oscura —PALETA.escalon—)
const coloresDe=(id,pared,puerta)=>{const E=PALETA.fachadas[id];puerta||=E.puerta;return {fachada:pared,moldura:E.detalle,detalle:E.detalle,marco:E.marco,acento:puerta,puerta,zocalo:E.zocalo,escalon:sombra(pared,PALETA.escalon??.72),techo:E.techo,culata:E.culata,esquema:id};};
const puertasPara=(pared,r)=>{const P=(PALETA.puertas||[]).filter(c=>deltaE(c,pared)>=(PALETA.reglas.puerta??30));return P.length?[...P].sort(()=>r()-.5):[null];};
export const distanciaFachadas=(a,b)=>deltaE(a.fachada,b.fachada)+.5*deltaE(a.acento,b.acento);
export function elegirEsquema(ids,vecinos,min,r){const ops=[...ids].sort(()=>r()-.5).flatMap(id=>[...PALETA.fachadas[id].pared].sort(()=>r()-.5).flatMap(p=>puertasPara(p,r).map(q=>coloresDe(id,p,q))));
 let mejor=null,md=-1;for(const c of ops){const d=vecinos.length?Math.min(...vecinos.map(v=>distanciaFachadas(c,v))):1e9;if(d>=min)return c;if(d>md){md=d;mejor=c;}}return mejor;}
export const colorCuarto=(dueno,nivel,q)=>dueno?.colores?.cuartos?.[nivel+':'+q.id]??null;
// pinta un piso: cs = [{id, tipo, rect}], fijos = vecinos ya pintados (los pasillos); devuelve {id: color}
function pintarPiso(cs,fijos,r){const R=PALETA.reglas,out={};for(const c of cs){const vec=[...fijos,...cs].filter(o=>o!==c&&o.color&&tocan(o.rect,c.rect)).map(o=>o.color);c.color=elegir(PALETA.cuarto[familiaDe(c.tipo)],vec,R.vecinos,r);out[c.id]=c.color;}return out;}

// LAS FACHADAS, APARTE (2026-12-15, LA CIUDAD A COLOR: la ciudad publicada —servidor/ciudades.mjs— viene congelada con los colores del día en
// que se publicó; el color no es de nadie —no mueve una propiedad ni una pared pintada—, así que al cargarla se vuelve a elegir con la
// paleta de hoy —lib/mapasGuardados.js planoDe—). Sólo lo de afuera: el esquema de cada lote y cada casa; los cuartos y los pasillos quedan.
// Con su propio azar (rf), el mismo que usa pintar: da lo mismo llamarla sola que dentro de pintar.
const lotesDe=bp=>[...bp.lots,...(bp.isla?.lots||[]).filter(L=>L.parts)];
export function colorearFachadas(bp){const R=PALETA.reglas,rf=rng((bp.seed*1543+(bp.team||0)*911+3)>>>0);
 // las fachadas: lotes vecinos (sus rectángulos de casillas se tocan o están a una casilla) distintos
 const lotes=lotesDe(bp),caja=L=>{const p=L.parts;return {x0:Math.min(...p.map(q=>q.x)),x1:Math.max(...p.map(q=>q.x+q.w)),z0:Math.min(...p.map(q=>q.y)),z1:Math.max(...p.map(q=>q.y+q.h))};};
 const cajas=lotes.map(caja),cerca=(a,b)=>Math.max(a.x0-b.x1,b.x0-a.x1,a.z0-b.z1,b.z0-a.z1)<=6.01;
 // (cada lote, un esquema de los de su barrio —los del monte, del monte—, el que más se aleja de los vecinos ya pintados)
 lotes.forEach((L,i)=>{const vec=lotes.slice(0,i).filter((o,j)=>cerca(cajas[i],cajas[j])).map(o=>o.colores);
  L.colores={...elegirEsquema(PALETA.fachadasDe[L.barrio]||PALETA.fachadasDe.monte,vec,R.fachadas,rf),pasillo:L.colores?.pasillo||{},cuartos:L.colores?.cuartos||{}};});
 // las casas del monte
 const casas=(bp.isla?.casas||[]).filter(h=>h.spec);
 // (las casas, como los lotes: un esquema del monte; su moldura son sus marcos —vivienda.js: los marcos de la casa—)
 // (EL BARRIO DE CADA CASA —2026-11-29, PALETA.barriosDeCasas—: las manzanas que se tocan —la «x,y» de h.manzana, a un paso— son un barrio;
 // los barrios, en el orden de su primera manzana, toman su paleta por turno)
 const barrioDe=new Map();{const ms=[...new Set(casas.map(h=>h.manzana).filter(Boolean))].sort(),xy=m=>m.split(',').map(Number);let n=0;
  for(const m of ms){if(barrioDe.has(m))continue;const cola=[m];barrioDe.set(m,n);while(cola.length){const [x,y]=xy(cola.pop());for(const o of ms)if(!barrioDe.has(o)){const [a,b]=xy(o);if(Math.abs(a-x)<=1&&Math.abs(b-y)<=1){barrioDe.set(o,n);cola.push(o);}}}n++;}}
 const paletaDe=h=>{const B=PALETA.barriosDeCasas,k=barrioDe.get(h.manzana);return k==null||!B?.length?PALETA.fachadasDe.monte:B[k%B.length];};
 casas.forEach((h,i)=>{const vec=casas.slice(0,i).filter(o=>Math.hypot(o.x-h.x,o.z-h.z)<24).map(o=>o.colores);const E=elegirEsquema(paletaDe(h),vec,R.fachadas,rf);h.barrio=barrioDe.get(h.manzana)??0;
  h.colores={...E,moldura:E.marco,cuartos:h.colores?.cuartos||{}};});
 return {lotes:lotes.length,casas:casas.length};}

export function pintar(bp){const r=rng((bp.seed*7919+(bp.team||0)*104729)>>>0);
 colorearFachadas(bp);const lotes=lotesDe(bp),casas=(bp.isla?.casas||[]).filter(h=>h.spec);
 // (los cuartos, con su azar r: un color por cuarto y por pasillo)
 for(const L of lotes){L.colores.pasillo={};L.colores.cuartos={};
  for(const lv of L.levels||[]){const cp=PALETA.cuarto.paso[Math.floor(r()*PALETA.cuarto.paso.length)];L.colores.pasillo[lv.level]=cp;
   // (los pasillos cuentan como vecinos de los cuartos que dan a ellos)
   const pas=(lv.corridor||[]).map(c=>({color:cp,rect:{x0:c.x,x1:c.x+c.w,z0:c.y,z1:c.y+c.h}})),cs=lv.rooms.map(q=>({id:q.id,tipo:q.type,rect:{x0:q.x,x1:q.x+q.w,z0:q.y,z1:q.y+q.h}}));
   for(const [id,c] of Object.entries(pintarPiso(cs,pas,r)))L.colores.cuartos[lv.level+':'+id]=c;}}
 for(const h of casas){h.colores.cuartos={};
  for(const lv of h.spec.hogar?.levels||[]){const cs=lv.rooms.map(q=>({id:q.id,tipo:q.type,rect:{x0:q.u0,x1:q.u1,z0:q.v0,z1:q.v1}}));
   for(const [id,c] of Object.entries(pintarPiso(cs,[],r)))h.colores.cuartos[lv.level+':'+id]=c;}}
 // (adentro, todo gris —medidas.js PARED_ADENTRO—: se sortea igual —el azar de lo demás no cambia— y después se pisa)
 if(PARED_ADENTRO.gris)for(const o of [...lotes,...casas]){const C=o.colores;for(const k of Object.keys(C.cuartos))C.cuartos[k]=PARED_ADENTRO.gris;for(const k of Object.keys(C.pasillo||{}))C.pasillo[k]=PARED_ADENTRO.gris;}
 return {lotes:lotes.length,casas:casas.length};}

// UN APARTAMENTO, UN COLOR (2026-12-01, Miguel: «primero hay que eliminar las subdivisiones de los apartamentos, parece que aún está esa
// lógica: por eso los colores»). pintar() le da un color a cada cuarto del plano de obra; después el plano se entrega abierto
// (engine/agrandar.js, engine/duplex.js abrirDepartamentos y plantaLibre) y las zonas de un apartamento ya no son cuartos: cada una con
// su color dejaba franjas en una misma pared. Aquí, ya abierto: cada apartamento toma UN color (PALETA.cuarto.vivienda, distinto del de
// los apartamentos que toca), en todas sus zonas —las nuevas también— y en el altillo de su dúplex; la planta libre, el color de su
// pasillo (están abiertos el uno al otro). Los locales conservan el suyo.
export function unificarColores(bp){const R=PALETA.reglas;let unidades=0,zonas=0;
 // (adentro todo gris —medidas.js PARED_ADENTRO—: las zonas nuevas de cada apartamento, del mismo gris)
 if(PARED_ADENTRO.gris){for(const L of bp.lots){if(!L.colores||!L.levels)continue;for(const lv of L.levels)for(const q of lv.rooms){L.colores.cuartos[lv.level+':'+q.id]=PARED_ADENTRO.gris;zonas++;}const m=nivelMansarda(L);if(m)for(const q of m.rooms){L.colores.cuartos[m.level+':'+q.id]=PARED_ADENTRO.gris;zonas++;}}return {unidades,zonas};}
 for(const L of bp.lots){if(!L.colores||!L.levels)continue;const r=rng((bp.seed*6151+(bp.team||0)*331+L.id*97)>>>0),C=L.colores.cuartos,deUnidad=new Map();
  for(const lv of L.levels){const k=q=>lv.level+':'+q.id,grupos=new Map();
   for(const q of lv.rooms){if(q.unit!=null)(grupos.get(q.unit)||grupos.set(q.unit,[]).get(q.unit)).push(q);else if(q.libre){C[k(q)]=L.colores.pasillo[lv.level]||C[k(q)];zonas++;}}
   const pintados=[];
   for(const [n,qs] of grupos){const rect=q=>({x0:q.x,x1:q.x+q.w,z0:q.y,z1:q.y+q.h}),vec=pintados.filter(o=>o.qs.some(a=>qs.some(b=>tocan(rect(a),rect(b))))).map(o=>o.color);
    const color=elegir(PALETA.cuarto.vivienda,vec,R.vecinos,r);for(const q of qs){C[k(q)]=color;zonas++;}pintados.push({qs,color});deUnidad.set(n,color);unidades++;}}
  // (el altillo del dúplex: el color de su unidad)
  const m=nivelMansarda(L);if(m)for(const q of m.rooms){const c=deUnidad.get(q.unit);if(c){C[m.level+':'+q.id]=c;zonas++;}}}
 return {unidades,zonas};}
