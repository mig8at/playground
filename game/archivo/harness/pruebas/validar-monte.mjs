// LOS CARROS POR EL MONTE, MEDIDOS (2026-11-26, Miguel: «los carros también deberían ir por las casas de las montañas… ya hay carreteras para
// eso y sólo se mueven en la ciudad»): engine/trafico.js con los paseos de engine/monte.js sobre el plano, sin dibujo, a 30 cuadros/s:
//  · cada portón de calle con camino al monte tiene sus paseos, cerrados (empiezan y terminan en el portón) y sin curvas más cerradas que
//    MONTE.radio;
//  · SALEN Y VUELVEN: de cada ciudad salen vehículos al monte y vuelven a entrar (los que salieron, menos los que siguen afuera al final);
//  · SOBRE EL CAMINO: el centro de cada vehículo que anda afuera queda sobre la calzada de algún camino —a no más de media calzada, menos
//    medio carro, más MONTE.holgura, del eje de un tramo del monte o de la salida—;
//  · SUBEN: alguno pasa de MONTE.sube m de alto (van a las casas, no se quedan en la puerta);
//  · CHOQUES entre vehículos, adentro o afuera (como validar-flota), y ninguno trabado en el monte más de un minuto;
//  · LOS VECINOS (2026-11-26, Miguel: «quiero que el tráfico se vea en todo, también en las carreteras de las colinas»): hay uno cada
//    PASEO.vecino m de camino (al menos el 80 %), los circuitos y los paseos cubren todos los tramos del monte, POR CADA TRAMO pasa algún
//    vehículo durante la prueba, y casi ninguno se tranca tanto que haya que ponerlo en otro lado (MONTE.reaparecen por ciudad, a lo sumo).
// Uso: node harness/pruebas/validar-monte.mjs [ciudades=3] [semilla0=1] [vehículos=60] [segundos=600]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {crearTrafico,roadsDe} from '../../src/engine/trafico.js';
import {redVehicular} from '../../src/engine/circulacion.js';
import {CALLE} from '../../src/engine/medidas.js';
import {redMonte,PASEO} from '../../src/engine/monte.js';

export const MONTE={radio:4.2,holgura:1,sube:3,reaparecen:3};// (holgura: al doblar a la derecha el carro corta la esquina de la calzada, que es redondeada —un cordón de 3 m de radio—; medido contra la esquina en punta se pasa hasta 0,92 m)
const N=+(process.argv[2]||3),S0=+(process.argv[3]||1),NV=+(process.argv[4]||60),SEG=+(process.argv[5]||600),DT=1/30;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vecinos:0,cubiertos:0,tramos:0,pasados:0,reaparecen:0,portones:0,paseos:0,largo:0,salen:0,vuelven:0,afuera:0,cuadros:0,choques:0,trabados:0,alto:0,lejos:0,radio:Infinity};
function pisan(a,b){const ax=[Math.sin(a.yaw),Math.cos(a.yaw)],bx=[Math.sin(b.yaw),Math.cos(b.yaw)];for(const [ex,ez] of [ax,[ax[1],-ax[0]],bx,[bx[1],-bx[0]]]){const ra=Math.abs(a.len/2*(ax[0]*ex+ax[1]*ez))+Math.abs(a.wid/2*(ax[1]*ex-ax[0]*ez)),rb=Math.abs(b.len/2*(bx[0]*ex+bx[1]*ez))+Math.abs(b.wid/2*(bx[1]*ex-bx[0]*ez));if(Math.abs((b.x-a.x)*ex+(b.z-a.z)*ez)>ra+rb-.15)return false;}return true;}
const aTramo=(x,z,P)=>{let m=Infinity;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));m=Math.min(m,Math.hypot(x-a.x-dx*t,z-a.z-dz*t));}return m;};
for(const parks of [false,true])for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3,parks}),roads=roadsDe(bp),T=crearTrafico(roads,{seed:s,cantidad:NV,plan:bp});
 const R=redVehicular(bp),caminos=R.tramos.filter(t=>t.origen==='monte'||t.origen==='salida').map(t=>({P:t.puntos,media:t.ancho/2-CALLE.vereda}));
 med.portones+=roads.exits.length;
 {const RM=redMonte(bp),V=T.vehicles.filter(v=>v.residente);med.vecinos+=V.length;med.tramos+=RM.tramos;med.cubiertos+=RM.cubiertos;
  if(V.length<RM.largo/PASEO.vecino*.8)falla('pocos vecinos en el monte',{semilla:s,parks,vecinos:V.length,metros:Math.round(RM.largo)});if(RM.cubiertos<RM.tramos)falla('tramos del monte que no anda nadie',{semilla:s,parks,cubiertos:RM.cubiertos,tramos:RM.tramos});}
 const medios=R.tramos.filter(t=>t.origen==='monte').map(t=>{const P=t.puntos,k=Math.floor((P.length-1)/2),a=P[k],b=P[k+1]||a;return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,visto:false,t};}),posV=new Map();let reap=0;if(!roads.exits.length)falla('una ciudad sin portones al monte',{semilla:s,parks});
 for(const e of roads.exits)for(const P of e.paseos){med.paseos++;med.largo+=P.L;const a=P.pts[0],b=P.pts.at(-1);if(Math.hypot(a[0]-b[0],a[2]-b[2])>4)falla('un paseo no vuelve a su portón',{semilla:s,porton:e.gate,ini:a.map(Math.round),fin:b.map(Math.round)});
  for(const n of P.nodos)if(n.radio!=null){med.radio=Math.min(med.radio,n.radio);if(n.radio<MONTE.radio)falla('una curva del monte más cerrada que su radio',{semilla:s,porton:e.gate,cruce:n.id,radio:+n.radio.toFixed(2)});}}
 const era=new Map(),contacto=new Set(),quieto=new Map();let salen=0,vuelven=0,alto=0;
 for(let paso=0;paso<SEG/DT;paso++){T.update(DT,{});const t=+(paso*DT).toFixed(1),V=T.vehicles,ahora=new Set();
  for(const v of V){const en=v.route.some(g=>g.paseo);if(en&&era.get(v.id)===false)salen++;if(!en&&era.get(v.id)){vuelven++;/* (¿volvió, o reapareció en la ciudad?) */}era.set(v.id,en);if(!en){quieto.delete(v.id);continue;}
   med.afuera++;alto=Math.max(alto,v.y||0);for(const m of medios)if(!m.visto&&Math.abs(v.x-m.x)<5&&Math.abs(v.z-m.z)<5&&Math.hypot(v.x-m.x,v.z-m.z)<4)m.visto=true;
   if(v.residente){const a=posV.get(v.id);if(a&&Math.hypot(v.x-a[0],v.z-a[1])>15)reap++;posV.set(v.id,[v.x,v.z]);}const W=roads.W*6,H=roads.H*6;
   if(v.x<0||v.z<0||v.x>W||v.z>H){let m=Infinity,media=0;for(const c of caminos){const d=aTramo(v.x,v.z,c.P)-c.media;if(d<m){m=d;media=c.media;}}const pasa=m+v.wid/2;if(pasa>med.lejos)med.lejos=pasa;if(pasa>MONTE.holgura)falla('un vehículo del monte fuera de la calzada (m de más)',{semilla:s,parks,t,v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1)],demas:+pasa.toFixed(2)});}
   const q=v.speed<.2?(quieto.get(v.id)||0)+DT:0;quieto.set(v.id,q);if(q>60&&q-DT<=60){med.trabados++;falla('un vehículo trabado en el monte más de un minuto',{semilla:s,parks,t,v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1)],motivo:v.motivo});}}
  for(let i=0;i<V.length;i++)for(let j=i+1;j<V.length;j++){const a=V[i],b=V[j];if(Math.abs(a.x-b.x)>9||Math.abs(a.z-b.z)>9)continue;if(pisan(a,b)){const k=i+':'+j;ahora.add(k);if(!contacto.has(k)){med.choques++;falla('choque entre vehículos',{semilla:s,parks,t,a:[a.type,+a.x.toFixed(1),+a.z.toFixed(1)],b:[b.type,+b.x.toFixed(1),+b.z.toFixed(1)]});}}}
  contacto.clear();for(const k of ahora)contacto.add(k);med.cuadros++;}
 med.pasados+=medios.filter(m=>m.visto).length;for(const m of medios.filter(m=>!m.visto).slice(0,2))falla('un tramo del monte por donde no pasó nadie',{semilla:s,parks,de:m.t.a,a:m.t.b});
 med.reaparecen+=reap;if(reap>MONTE.reaparecen)falla('vecinos que se trancan y hay que poner en otro lado',{semilla:s,parks,veces:reap});
 med.salen+=salen;med.vuelven+=vuelven;med.alto=Math.max(med.alto,alto);const quedan=T.vehicles.filter(v=>v.route.some(g=>g.paseo)).length;
 if(roads.exits.length&&!salen)falla('de una ciudad no sale nadie al monte',{semilla:s,parks});if(vuelven<salen-quedan-2)falla('salen y no vuelven',{semilla:s,parks,salen,vuelven,quedan});
 if(roads.exits.length&&alto<MONTE.sube)falla('nadie sube al monte',{semilla:s,parks,alto:+alto.toFixed(1)});}
console.log(`monte · ${N*2} ciudades (${N} semillas, con y sin parques) · ${NV} vehículos · ${SEG} s simulados · ${med.vecinos} vecinos del monte · tramos cubiertos ${med.cubiertos}/${med.tramos}, con tráfico pasando ${med.pasados}/${med.tramos} · vecinos puestos en otro lado por trancarse ${med.reaparecen} · ${med.portones} portones con ${med.paseos} paseos de ${Math.round(med.largo/Math.max(1,med.paseos))} m de media · salieron ${med.salen}, volvieron ${med.vuelven} · afuera a la vez ${(med.afuera/Math.max(1,med.cuadros)).toFixed(1)} de media · suben hasta ${med.alto.toFixed(1)} m · la curva más cerrada ${isFinite(med.radio)?med.radio.toFixed(1):'—'} m · lo más que se salen de la calzada ${med.lejos.toFixed(2)} m (tope ${MONTE.holgura}) · choques ${med.choques} · trabados ${med.trabados}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
