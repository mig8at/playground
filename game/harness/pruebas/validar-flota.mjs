// EL TRÁFICO, MEDIDO (2026-11-26, Miguel: «validar el comportamiento del giro, que se estacionen, que no se choquen, todo eso con las
// cajitas»): engine/trafico.js corre sobre el plano, sin dibujo, a 30 cuadros por segundo simulados, y se cuenta:
//  · CHOQUES: dos vehículos cuyas cajas (su largo y su ancho, giradas) se pisan; cada par cuenta una vez por encuentro. Es falla.
//  · ROJOS: un vehículo cuya trompa entra a un cruce con semáforo con la luz en rojo para su eje (pasado el todo-rojo: ahí ya no es
//    el que venía comprometido con el amarillo). Es falla.
//  · CONTRAVÍA: en una calle (no en un cruce), un vehículo que va hacia un lado que esa casilla no permite. Es falla.
//  · FUERA: el centro de un vehículo fuera de toda casilla de calle. Es falla.
//  · lo demás, para mirar: reapariciones (un tranque que se resolvió llevándose a uno), detenidos, velocidad media, giros.
// Uso: node harness/pruebas/validar-flota.mjs [ciudades=1] [semilla0=1] [vehículos=200] [segundos=300]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {crearTrafico,roadsDe} from '../../src/engine/trafico.js';
import {luz} from '../../src/engine/transito.js';
import {TRANSITO} from '../../src/engine/medidas.js';
const luzEn=(t,eje)=>luz(t,eje).luz,TODO_ROJO=TRANSITO.semaforo.todoRojo+.05;

const TIPOS=(process.env.TIPOS||'').split(',').filter(Boolean),N=+(process.argv[2]||1),S0=+(process.argv[3]||1),NV=+(process.argv[4]||200),SEG=+(process.argv[5]||300),DT=1/30,S=6;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vehiculos:0,pasos:0,choques:0,rojos:0,contravia:0,fuera:0,reaparece:0,detenido:0,vel:0,giros:0,cruces:0,ms:0};
// (dos cajas giradas: ¿se pisan? —separación por ejes, con 5 cm de margen para el roce—)
// (devuelve cuánto se pisan —la menor penetración por los ejes, m— o 0)
function pisan(a,b){const ax=[Math.sin(a.yaw),Math.cos(a.yaw)],bx=[Math.sin(b.yaw),Math.cos(b.yaw)];const ejes=[ax,[ax[1],-ax[0]],bx,[bx[1],-bx[0]]],dx=b.x-a.x,dz=b.z-a.z;let m=Infinity;
 for(const [ex,ez] of ejes){const ra=Math.abs(a.len/2*(ax[0]*ex+ax[1]*ez))+Math.abs(a.wid/2*(ax[1]*ex-ax[0]*ez)),rb=Math.abs(b.len/2*(bx[0]*ex+bx[1]*ez))+Math.abs(b.wid/2*(bx[1]*ex-bx[0]*ez)),p=ra+rb-Math.abs(dx*ex+dz*ez);if(p<=.05)return 0;m=Math.min(m,p);}return m;}
const hondo=[0,0,0,0];// (choques por cuánto se pisan: <15 cm, <50 cm, <1 m, más)
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),roads=roadsDe(bp),T=crearTrafico(roads,{seed:s,cantidad:NV,plan:bp,...(TIPOS.length?{tipo:r=>TIPOS[Math.floor(r()*TIPOS.length)]}:{})});
 med.vehiculos+=T.vehicles.length;const choque=new Map(),reaparecio=new Map(),antes=new Map(),dentroJ=new Map();
 const celda=(x,z)=>[Math.floor(x/S),Math.floor(z/S)];
 for(let paso=0;paso<SEG/DT;paso++){const t0=performance.now();T.update(DT,{});med.ms+=performance.now()-t0;med.pasos++;
  // (choques: por casillas)
  const grilla=new Map();for(const v of T.vehicles){const k=Math.floor(v.x/8)+','+Math.floor(v.z/8);(grilla.get(k)||grilla.set(k,[]).get(k)).push(v);}
  const ahora=new Set();for(const v of T.vehicles){const gx=Math.floor(v.x/8),gz=Math.floor(v.z/8);for(let ix=-1;ix<=1;ix++)for(let iz=-1;iz<=1;iz++)for(const o of grilla.get((gx+ix)+','+(gz+iz))||[]){if(o.id<=v.id)continue;
    if(Math.hypot(o.x-v.x,o.z-v.z)>(o.len+v.len)/2+1)continue;const pen=pisan(v,o);if(pen){const k=v.id+':'+o.id;ahora.add(k);const c=choque.get(k);if(!c){choque.set(k,{pen,v,o,t:paso*DT});}else c.pen=Math.max(c.pen,pen);}}}
  for(const [k,c] of choque)if(!ahora.has(k)){choque.delete(k);med.choques++;hondo[c.pen<.15?0:c.pen<.5?1:c.pen<1?2:3]++;if(c.pen>=.15){const rr=[reaparecio.get(c.v.id),reaparecio.get(c.o.id)].some(x=>x!=null&&c.t-x<3);med[rr?'chocaRecien':'chocaNormal']=(med[rr?'chocaRecien':'chocaNormal']||0)+1;}if(c.pen>=.15)falla('choque: dos vehículos se pisan más de 15 cm',{recien:[reaparecio.get(c.v.id),reaparecio.get(c.o.id)].map(x=>x!=null?+(c.t-x).toFixed(1):null),semilla:s,t:+c.t.toFixed(1),pisan:+c.pen.toFixed(2),a:[c.v.type,+c.v.x.toFixed(1),+c.v.z.toFixed(1),+(c.v.yaw*57.3).toFixed(0)],b:[c.o.type,+c.o.x.toFixed(1),+c.o.z.toFixed(1),+(c.o.yaw*57.3).toFixed(0)]});}
  for(const v of T.vehicles){const [cx,cz]=celda(v.x,v.z),a=antes.get(v.id);
   // (reaparecer: un salto de más de 20 m en un cuadro)
   if(a&&Math.hypot(v.x-a.x,v.z-a.z)>20){med.reaparece++;reaparecio.set(v.id,paso*DT);antes.set(v.id,{x:v.x,z:v.z});dentroJ.set(v.id,false);continue;}
   /* (los que andan por el monte —engine/monte.js— no están en una casilla: los mide validar-monte) */const enMonte=v.route.some(g=>g.paseo);
   if(!enMonte&&!roads.road(cx,cz)){med.fuera++;falla('fuera de la calle',{semilla:s,t:+(paso*DT).toFixed(1),v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1)]});}
   // (contravía: en una casilla de calle, el sentido de la marcha —por su rumbo, redondeado al eje— tiene que estar permitido)
   const ax=enMonte?'':T.axis(cx,cz);if((ax==='h'||ax==='v')&&v.speed>.5){const d=ax==='h'?[Math.sign(Math.sin(v.yaw)),0]:[0,Math.sign(Math.cos(v.yaw))];if((d[0]||d[1])&&Math.abs(ax==='h'?Math.sin(v.yaw):Math.cos(v.yaw))>.9&&!T.allows(cx,cz,d[0],d[1])){med.contravia++;falla('contravía',{semilla:s,t:+(paso*DT).toFixed(1),v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1)],eje:ax,d});}}
   // (rojo: la trompa entra a un cruce con semáforo con rojo para su eje)
   const fx=v.x+Math.sin(v.yaw)*v.len/2,fz=v.z+Math.cos(v.yaw)*v.len/2,[tx,tz]=celda(fx,fz),enJ=T.axis(tx,tz)==='j'&&T.semaforo(tx,tz),eraJ=dentroJ.get(v.id);
   if(enJ&&eraJ===false){med.cruces++;const eje=Math.abs(Math.sin(v.yaw))>Math.abs(Math.cos(v.yaw))?'h':'v',L=T.luz(eje);/* (en el todo-rojo entra el que venía comprometido con el amarillo: sólo cuenta si ya era rojo hace TRANSITO.semaforo.todoRojo s) *//* (y no cuenta el que viene de otro cruce pegado —una sola casilla entre los dos—: ese tramo es parte del cruce y adentro no hay semáforo; engine/trafico.js enlaceCorto) */const dd=eje==='h'?[Math.sign(Math.sin(v.yaw)),0]:[0,Math.sign(Math.cos(v.yaw))],pegado=(()=>{let k=0;while(k<2&&T.axis(cx-k*dd[0],cz-k*dd[1])==='j')k++;return T.axis(cx-k*dd[0],cz-k*dd[1])!=='j'&&T.axis(cx-(k+1)*dd[0],cz-(k+1)*dd[1])==='j';})();
    if(L.luz==='rojo'&&luzEn(T.reloj-TODO_ROJO,eje)==='rojo'&&v.speed>1&&!pegado){med.rojos++;falla('entra al cruce en rojo',{semilla:s,t:+(paso*DT).toFixed(1),v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1)],vel:+v.speed.toFixed(1),eje});}}
   dentroJ.set(v.id,enJ);
   if(a){const y0=a.yaw??v.yaw;let dy=v.yaw-y0;dy-=Math.round(dy/(2*Math.PI))*2*Math.PI;a.giro=(a.giro||0)+dy;if(Math.abs(a.giro)>Math.PI/2-.2){med.giros++;a.giro=0;}}
   med.vel+=v.speed;if(v.speed<.2)med.detenido++;antes.set(v.id,{x:v.x,z:v.z,yaw:v.yaw,giro:a?.giro||0});}}}
const vp=med.vehiculos/N*med.pasos/N||1,muestras=med.vehiculos*med.pasos/N;
console.log(`flota · ${N} ciudad(es) · ${med.vehiculos} vehículos · ${SEG} s simulados a ${Math.round(1/DT)} cuadros/s · velocidad media ${(med.vel/muestras*3.6).toFixed(1)} km/h · detenidos ${(100*med.detenido/muestras).toFixed(0)} % · giros ${med.giros} · cruces con semáforo ${med.cruces} · reapariciones ${med.reaparece} · choques ${med.choques} (por lo que se pisan: <15 cm ${hondo[0]}, <50 cm ${hondo[1]}, <1 m ${hondo[2]}, más ${hondo[3]}) · de ellos, recién reaparecido ${med.chocaRecien||0} · rojos ${med.rojos} · contravía ${med.contravia} · fuera ${med.fuera} · ${(med.ms/med.pasos).toFixed(2)} ms por cuadro`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
