// LAS CABINAS, MEDIDAS (2026-11-26, Miguel: «caja con ventanas… ver desde el asiento, por la ventana… los buses del tamaño real, igual que
// los carros»): engine/cabina.js, de cada tipo del tráfico:
//  · TAMAÑO REAL: la caja mide lo que un vehículo de verdad (REAL: un carro de 3,6 a 5 m de largo y 1,6 a 1,95 de ancho; un bus urbano
//    corto, de 8 a 12,5 m por 2,3 a 2,6 y 2,8 a 3,3 de alto);
//  · cada asiento entra adentro de la cabina (entre las paredes, sobre el piso, bajo el techo), ninguno pisa a otro y hay uno de conductor;
//  · SE VE POR LA VENTANA: los ojos de quien va sentado quedan entre el antepecho y el dintel, con CABEZA de aire hasta el techo, y de todo
//    asiento el rayo horizontal hacia el costado más cercano sale por un vidrio y no por un poste (o le queda vidrio a menos de 25 cm);
//  · en el bus: el pasillo libre de punta a punta (PASILLO de ancho), las filas a no menos de FILA, y la puerta —adelante a la derecha— sin
//    asiento delante;
//  · lo que se dibuja: cuántas cajas y triángulos por vehículo (para mirar), ninguna caja fuera de la caja del vehículo.
// Uso: node harness/pruebas/validar-cabina.mjs
import {cabinaDe,ojo,CABINA,enMundo,libres} from '../../src/engine/cabina.js';
import {CAJAS,tipoAlAzar} from '../../src/engine/trafico.js';
const REAL={liviano:{len:[3.6,5],wid:[1.6,1.95],alto:[1.3,1.9]},bus:{len:[8,12.5],wid:[2.3,2.6],alto:[2.8,3.3]}},CABEZA=.12,PASILLO=.45,FILA=.7;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const tipos=new Set();{let n=1;const r=()=>(n=(n*16807)%2147483647)/2147483647;for(let i=0;i<400;i++)tipos.add(tipoAlAzar(r));}
const res=[];
for(const tipo of tipos){const C=cabinaDe(tipo),R=tipo==='bus'?REAL.bus:REAL.liviano,A=CABINA.asiento,P=CABINA.pared;
 for(const k of ['len','wid','alto'])if(C[k]<R[k][0]||C[k]>R[k][1])falla('no es del tamaño real',{tipo,medida:k,mide:C[k],real:R[k]});
 if(C.asientos.filter(a=>a.conductor).length!==1)falla('sin un asiento de conductor',{tipo});
 for(const a of C.asientos){const e=ojo(a);
  if(Math.abs(a.x)+A.ancho/2>C.wid/2-P+.001||Math.abs(a.z)+A.fondo/2>C.len/2-P+.001)falla('un asiento se sale de la cabina',{tipo,asiento:a.id,x:+a.x.toFixed(2),z:+a.z.toFixed(2)});
  if(a.y<=C.piso)falla('un asiento bajo el piso',{tipo,asiento:a.id});
  if(e.y<C.antepecho+.05||e.y>C.dintel-.03)falla('los ojos no quedan a la altura de la ventana',{tipo,asiento:a.id,ojos:+e.y.toFixed(2),ventana:[C.antepecho,C.dintel]});
  if(e.y+CABEZA>C.alto-CABINA.techo)falla('la cabeza toca el techo',{tipo,asiento:a.id,ojos:+e.y.toFixed(2),techo:+(C.alto-CABINA.techo).toFixed(2)});
  // (mirando al costado más cercano: ¿a esa altura hay un poste justo ahí? los postes son las cajas de carrocería que cruzan la franja)
  const lado=Math.sign(a.x)||1,postes=C.cajas.filter(c=>c.parte==='carroceria'&&Math.sign(c.x)===lado&&Math.abs(Math.abs(c.x)-(C.wid/2-P/2))<.01&&c.y-c.h/2<e.y&&c.y+c.h/2>e.y);
  const tapa=postes.some(p=>Math.abs(p.z-e.z)<p.d/2),aire=Math.min(...postes.map(p=>Math.max(0,Math.abs(p.z-e.z)-p.d/2)).filter(d=>d>0),9);if(tapa&&aire>.25)falla('un asiento mira a un poste',{tipo,asiento:a.id});
  for(const b of C.asientos)if(b.id>a.id&&Math.abs(a.x-b.x)<A.ancho-.01&&Math.abs(a.z-b.z)<A.fondo-.01)falla('dos asientos se pisan',{tipo,a:a.id,b:b.id});}
 if(tipo==='bus'){const pas=Math.min(...C.asientos.filter(a=>!a.conductor).map(a=>Math.abs(a.x)-A.ancho/2))*2;if(pas<PASILLO)falla('el pasillo del bus es angosto',{tipo,pasillo:+pas.toFixed(2)});
  const zs=[...new Set(C.asientos.filter(a=>!a.conductor).map(a=>+a.z.toFixed(3)))].sort((p,q)=>q-p);for(let i=1;i<zs.length;i++)if(zs[i-1]-zs[i]<FILA)falla('dos filas del bus muy juntas',{tipo,cm:Math.round((zs[i-1]-zs[i])*100)});
  const cond=C.asientos.find(a=>a.conductor);if(C.asientos.some(a=>a.x<0&&a.z>cond.z-CABINA.bus.puerta))falla('un asiento delante de la puerta',{tipo});}
 for(const c of C.cajas)if(Math.abs(c.x)+c.w/2>C.wid/2+.03||Math.abs(c.z)+c.d/2>C.len/2+.001||c.y-c.h/2<-.001||c.y+c.h/2>C.alto+.001)falla('una pieza se sale de la caja del vehículo',{tipo,parte:c.parte,x:+c.x.toFixed(2),z:+c.z.toFixed(2)});
 // (en el mundo: un asiento a la derecha —x negativo— queda a la derecha de la marcha)
 {const v={x:10,y:0,z:20,yaw:Math.PI/2},d=C.asientos.find(a=>a.x<0),p=d&&enMundo(v,ojo(d));if(p&&!(p.z>20))falla('la derecha de la cabina no es la derecha de la marcha',{tipo,p});}
 res.push(`${tipo} ${C.len}×${C.wid}×${C.alto} m, ${C.asientos.length} asientos (${libres(tipo).length} de pasajero, ${C.asientos.filter(a=>a.ventana&&!a.conductor).length} de ventana), ojos a ${ojo(C.asientos.at(-1)).y.toFixed(2)} m, ${C.cajas.length} cajas (${C.cajas.length*12} triángulos)`);}
console.log(`cabina · ${tipos.size} tipos del tráfico · ${res.join(' · ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
