// LAS LÍNEAS DE BUS Y SUS PARADEROS, MEDIDAS (2026-11-26, Miguel: «paraderos… que cada bus tenga sus propias rutas para movilizarse por todo
// el mapa… que ayude en serio»): engine/lineas.js sobre el tráfico del motor, sin dibujo, a 30 cuadros/s:
//  · cada ciudad tiene líneas, cada una con LINEA.paraderos o más, y todo bus lleva una;
//  · un paradero está en el medio de una cuadra (a 2 casillas o más de un cruce), en un carril de un solo sentido, y dos no comparten casilla;
//  · POR TODO EL MAPA: los paraderos de cada línea abarcan LINEA.abarca o más del ancho y del alto de la ciudad, y toda casilla de calle
//    tiene un paradero a LINEA.cerca m o menos;
//  · de cada paradero se llega al siguiente de su línea manejando (la vuelta mide algo y no es infinita);
//  · ANDANDO: en SEG segundos cada línea sirve paraderos —se detiene en ellos, en orden—; ningún bus se pasa LINEA.sinParar s sin llegar
//    a uno; parado en un paradero, su centro queda a medio metro de él y no se mueve hasta cumplir la espera;
//  · para mirar (no es falla): a cuánto anda un bus con sus paradas —contra el jugador a pie, CIRCULACION.peaton.velocidad— y cada cuánto
//    pasa uno por un paradero.
// Uso: node harness/pruebas/validar-lineas.mjs [ciudades=3] [semilla0=1] [vehículos=60] [segundos=900]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {crearTrafico,roadsDe} from '../../src/engine/trafico.js';
import {LINEAS} from '../../src/engine/lineas.js';
import {CIRCULACION} from '../../src/engine/medidas.js';
export const LINEA={paraderos:3,abarca:.5,cerca:130,sinParar:600};// (sinParar: 10 min; medido el 2026-11-26 con 60 vehículos, el peor bus tardó algo más de 7 min entre dos paraderos, trancado en los cruces: el tráfico todavía hace esperar de más —ver la tarea—)
const N=+(process.argv[2]||3),S0=+(process.argv[3]||1),NV=+(process.argv[4]||60),SEG=+(process.argv[5]||900),DT=1/30,S=6;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={lineas:0,paraderos:0,buses:0,paradas:0,metros:0,seg:0,vuelta:0,lejos:0,frecuencia:[]};
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),roads=roadsDe(bp),T=crearTrafico(roads,{seed:s,cantidad:NV,plan:bp}),{W,H}=roads,Ls=T.lineas,Ps=T.paraderos.filter(p=>p.linea>=0);
 med.lineas+=Ls.length;med.paraderos+=Ps.length;if(!Ls.length)falla('una ciudad sin líneas de bus',{semilla:s});
 const B=T.vehicles.filter(v=>v.type==='bus');med.buses+=B.length;for(const v of B)if(!v.linea)falla('un bus sin línea',{semilla:s,bus:v.id});
 const vistos=new Set();for(const p of Ps){const k=p.cx+','+p.cy;if(vistos.has(k))falla('dos paraderos en la misma casilla',{semilla:s,casilla:k});vistos.add(k);
  for(let q=-2;q<=2;q++){const a=T.axis(p.cx+p.d[0]*q,p.cy+p.d[1]*q);if(a!=='h'&&a!=='v')falla('un paradero pegado a un cruce',{semilla:s,casilla:k});}
  if([[1,0],[-1,0],[0,1],[0,-1]].filter(d=>T.allows(p.cx,p.cy,d[0],d[1])).length!==1)falla('un paradero en un carril de dos sentidos',{semilla:s,casilla:k});}
 for(const L of Ls){if(L.paraderos.length<LINEA.paraderos)falla('una línea con pocos paraderos',{semilla:s,linea:L.nombre,paraderos:L.paraderos.length});med.vuelta+=L.vuelta*S;
  if(!(L.vuelta>0&&L.vuelta<Infinity))falla('una línea que no cierra su vuelta',{semilla:s,linea:L.nombre});
  const xs=L.paraderos.map(i=>T.paraderos[i].cx),ys=L.paraderos.map(i=>T.paraderos[i].cy),ax=(Math.max(...xs)-Math.min(...xs))/W,ay=(Math.max(...ys)-Math.min(...ys))/H;
  if(L.paraderos.length>=4&&(ax<LINEA.abarca||ay<LINEA.abarca))falla('una línea que no recorre toda la ciudad',{semilla:s,linea:L.nombre,ancho:+ax.toFixed(2),alto:+ay.toFixed(2)});}
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(!roads.road(x,y))continue;const d=Math.min(...Ps.map(p=>Math.hypot(p.x-(x+.5)*S,p.z-(y+.5)*S)));if(d>med.lejos)med.lejos=d;if(d>LINEA.cerca)falla('una calle lejos de todo paradero',{semilla:s,casilla:[x,y],m:Math.round(d)});}
 // andando
 const st=new Map(B.map(v=>[v.id,{x:v.x,z:v.z,m:0,sin:0,j:v.linea?.j,en:false,quieto:null}])),pasa=new Map();
 for(let paso=0;paso<SEG/DT;paso++){T.update(DT,{});const t=paso*DT;for(const v of B){if(!v.linea)continue;const o=st.get(v.id),ds=Math.hypot(v.x-o.x,v.z-o.z);if(ds<20)o.m+=ds;else o.sin=0;o.x=v.x;o.z=v.z;o.sin+=DT;
   if(o.sin>LINEA.sinParar){falla('un bus lleva demasiado sin llegar a un paradero',{semilla:s,bus:v.id,linea:T.lineas[v.linea.k].nombre,s:LINEA.sinParar,x:+v.x.toFixed(1),z:+v.z.toFixed(1),motivo:v.motivo});o.sin=0;}
   if(v.enParada){const P=T.paraderos[T.lineas[v.linea.k].paraderos[v.linea.j]],d=Math.hypot(v.x-P.x,v.z-P.z);if(!o.en){o.en=true;o.quieto={x:v.x,z:v.z};if(d>1.3)falla('un bus para lejos de su paradero',{semilla:s,bus:v.id,m:+d.toFixed(2)});(pasa.get(P.i)||pasa.set(P.i,[]).get(P.i)).push(t);}
    else if(Math.hypot(v.x-o.quieto.x,v.z-o.quieto.z)>.4)falla('un bus se mueve mientras espera en el paradero',{semilla:s,bus:v.id});}
   else if(o.en){o.en=false;o.sin=0;med.paradas++;}}}
 for(const v of B)if(v.linea){med.metros+=st.get(v.id).m;med.seg+=SEG;}
 for(const L of Ls)if(!B.some(v=>v.linea?.k===L.id&&v.linea.paradas>0)&&B.some(v=>v.linea?.k===L.id))falla('una línea que no sirvió ningún paradero',{semilla:s,linea:L.nombre});
 for(const ts of pasa.values())for(let i=1;i<ts.length;i++)med.frecuencia.push(ts[i]-ts[i-1]);}
const kmh=med.metros/Math.max(1,med.seg)*3.6,fr=med.frecuencia.sort((a,b)=>a-b),pie=CIRCULACION.peaton.velocidad;
console.log(`líneas · ${N} ciudad(es) · ${NV} vehículos · ${SEG} s simulados · ${med.lineas} líneas con ${med.paraderos} paraderos (vuelta media ${Math.round(med.vuelta/Math.max(1,med.lineas))} m) · ${med.buses} buses · la calle más lejos de un paradero, a ${Math.round(med.lejos)} m (tope ${LINEA.cerca}) · ${med.paradas} paradas servidas · un bus anda a ${kmh.toFixed(1)} km/h con sus paradas de ${LINEAS.espera} s (el jugador, a pie ${(pie.camina*3.6).toFixed(1)} y corriendo ${(pie.corre*3.6).toFixed(1)} km/h) · por un paradero pasa un bus cada ${fr.length?Math.round(fr[fr.length>>1]):'—'} s de mediana`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
