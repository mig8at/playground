// LOS PEATONES CON EL TRÁFICO, MEDIDOS (2026-11-26, Miguel: «valida cómo el tráfico funciona con peatones… las cebras, cómo cruzan»):
// engine/trafico.js con engine/peatones.js sobre el plano, sin dibujo, a 30 cuadros/s simulados, y se cuenta:
//  · ATROPELLOS: el cilindro de un peatón (PEATON.radio) que toca la caja de un vehículo; cada par cuenta una vez por encuentro. Es falla.
//  · ROJOS: un peatón que empieza a cruzar una cebra con semáforo cuando los carros de esa calle no tienen rojo. Es falla.
//  · FUERA DE LA CEBRA: un peatón en la calzada —una casilla de calle, a más de un andén (CALLE.vereda) de toda fachada— sin estar
//    adentro de una cebra. Es falla.
//  · CHOQUES entre vehículos (como validar-flota). Es falla.
//  · para mirar: cruces hechos, cuánto esperan en el borde, peatones trabados más de un minuto, y los carros que entran a una cebra
//    con alguien cruzando (no tienen que frenar si ya no alcanzaban: el peatón no debió salir).
// Uso: node harness/pruebas/validar-peatones.mjs [ciudades=1] [semilla0=1] [vehículos=100] [peatones=150] [segundos=300]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {crearTrafico,roadsDe} from '../../src/engine/trafico.js';
import {crearPeatones,PEATON} from '../../src/engine/peatones.js';
import {CALLE,CIRCULACION} from '../../src/engine/medidas.js';

const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),NV=+(process.argv[4]||100),NP=+(process.argv[5]||150),SEG=+(process.argv[6]||300),DT=1/30,S=6;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vel:0,velN:0,atropellos:0,rojos:0,fuera:0,choques:0,cruces:0,espera:0,esperas:0,trabados:0,pisanOcupada:0,pasos:0,ms:0};
const tocaPeaton=(v,p)=>{const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=p.x-v.x,rz=p.z-v.z;return Math.abs(rx*fx+rz*fz)<v.len/2+PEATON.radio-.05&&Math.abs(rx*fz-rz*fx)<v.wid/2+PEATON.radio-.05;};
function pisan(a,b){const ax=[Math.sin(a.yaw),Math.cos(a.yaw)],bx=[Math.sin(b.yaw),Math.cos(b.yaw)];for(const [ex,ez] of [ax,[ax[1],-ax[0]],bx,[bx[1],-bx[0]]]){const ra=Math.abs(a.len/2*(ax[0]*ex+ax[1]*ez))+Math.abs(a.wid/2*(ax[1]*ex-ax[0]*ez)),rb=Math.abs(b.len/2*(bx[0]*ex+bx[1]*ez))+Math.abs(b.wid/2*(bx[1]*ex-bx[0]*ez));if(Math.abs((b.x-a.x)*ex+(b.z-a.z)*ez)>ra+rb-.15)return false;}return true;}
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),roads=roadsDe(bp),T=crearTrafico(roads,{seed:s,cantidad:NV,plan:bp}),P=crearPeatones(bp,T,{cantidad:NP,seed:s});
 const {W,H,kind}=bp.map,calle=(cx,cz)=>cx>=0&&cz>=0&&cx<W&&cz<H&&(kind[cz*W+cx]===0||kind[cz*W+cx]===1);
 // (¿calzada? una casilla de calle cuyo punto está a más de un andén de todo borde con algo que no es calle)
 const calzada=(x,z)=>{const cx=Math.floor(x/S),cz=Math.floor(z/S);if(!calle(cx,cz))return false;const V=CALLE.vereda-.05,fx=x-cx*S,fz=z-cz*S;
  if(fx<V&&!calle(cx-1,cz)||S-fx<V&&!calle(cx+1,cz)||fz<V&&!calle(cx,cz-1)||S-fz<V&&!calle(cx,cz+1))return false;
  // (las esquinas de cordón: la casilla de al lado en diagonal no es calle —la esquina de una manzana—; el cordón ahí es redondeado, de
  // radio CIRCULACION.vehiculo.esquina con centro a ese radio de la esquina de la fachada: andén sólo lo que queda afuera de ese círculo)
  const Rq=CIRCULACION.vehiculo.esquina,esq=(ox,oz)=>Math.hypot(Rq-ox,Rq-oz)>=Rq-.05;
  if(fx<V&&fz<V&&!calle(cx-1,cz-1))return !esq(fx,fz);if(S-fx<V&&fz<V&&!calle(cx+1,cz-1))return !esq(S-fx,fz);if(fx<V&&S-fz<V&&!calle(cx-1,cz+1))return !esq(fx,S-fz);if(S-fx<V&&S-fz<V&&!calle(cx+1,cz+1))return !esq(S-fx,S-fz);return true;};
 const enCebra=(x,z)=>P.cebras.some(c=>x>c.rect.x0-.35&&x<c.rect.x1+.35&&z>c.rect.z0-.35&&z<c.rect.z1+.35);
 const contacto=new Set(),contactoV=new Set(),cruzaba=new Map(),espera=new Map();
 for(let paso=0;paso<SEG/DT;paso++){const t0=performance.now();P.update(DT);T.update(DT,{people:P.peatones});med.ms+=performance.now()-t0;med.pasos++;const t=+(paso*DT).toFixed(1);
  const ahora=new Set();
  for(const p of P.peatones){
   // (empieza a cruzar: con semáforo, los carros de esa calle tienen que tener rojo)
   const era=cruzaba.get(p.id)??-1;if(p.cruzando>=0&&era<0){med.cruces++;const c=P.cebras[p.cruzando];if(c.sem&&T.luz(c.ejeCarros).luz!=='rojo'){med.rojos++;falla('un peatón empieza a cruzar con verde para los carros',{semilla:s,t,cebra:c.i,luz:T.luz(c.ejeCarros).luz});}
    const e=espera.get(p.id);if(e!=null){med.espera+=e;med.esperas++;}espera.delete(p.id);}
   cruzaba.set(p.id,p.cruzando);if(p.quieto>0)espera.set(p.id,p.quieto);
   if(p.quieto>60&&!p.trabado){p.trabado=true;med.trabados++;falla('un peatón lleva más de un minuto esperando para cruzar',{semilla:s,t,x:+p.x.toFixed(1),z:+p.z.toFixed(1)});}if(p.quieto===0)p.trabado=false;
   if(calzada(p.x,p.z)&&!enCebra(p.x,p.z)){med.fuera++;if(med.fuera<=4)falla('un peatón en la calzada fuera de una cebra',{semilla:s,t,x:+p.x.toFixed(1),z:+p.z.toFixed(1)});}
   for(const v of T.vehicles){if(Math.abs(v.x-p.x)>6||Math.abs(v.z-p.z)>6)continue;if(tocaPeaton(v,p)){const k=v.id+':'+p.id;ahora.add(k);if(!contacto.has(k)){med.atropellos++;falla('atropello: un vehículo toca a un peatón',{semilla:s,t,v:[v.type,+v.x.toFixed(1),+v.z.toFixed(1),+v.speed.toFixed(1)],p:[+p.x.toFixed(1),+p.z.toFixed(1)],cruzando:p.cruzando});}}}}
  contacto.clear();for(const k of ahora)contacto.add(k);
  // (los vehículos: choques, y si entran a una cebra con alguien cruzando)
  const ahoraV=new Set(),V=T.vehicles;for(let i=0;i<V.length;i++){for(let j=i+1;j<V.length;j++){const a=V[i],b=V[j];if(Math.abs(a.x-b.x)>9||Math.abs(a.z-b.z)>9)continue;if(pisan(a,b)){const k=i+':'+j;ahoraV.add(k);if(!contactoV.has(k)){med.choques++;falla('choque entre vehículos',{semilla:s,t,a:[a.type,+a.x.toFixed(1),+a.z.toFixed(1)],b:[b.type,+b.x.toFixed(1),+b.z.toFixed(1)]});}}}}
  for(const v of V){med.vel+=v.speed;med.velN++;}
  contactoV.clear();for(const k of ahoraV)contactoV.add(k);}}
console.log(`peatones · ${N} ciudad(es) · ${NV} vehículos y ${NP} peatones por ciudad · ${SEG} s simulados · cruces ${med.cruces} · espera media en el borde ${(med.espera/Math.max(1,med.esperas)).toFixed(1)} s · trabados más de 1 min ${med.trabados} · atropellos ${med.atropellos} · cruzan en verde de los carros ${med.rojos} · en la calzada fuera de cebra ${med.fuera} · choques ${med.choques} · carros a ${(med.vel/Math.max(1,med.velN)*3.6).toFixed(1)} km/h de media · ${(med.ms/med.pasos).toFixed(2)} ms por cuadro`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
