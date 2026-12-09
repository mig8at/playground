// LOS CUARTOS QUE SE VEN (2026-11-24, «la oclusión hacia los interiores de una caja»): cuartosVisibles (engine/cuartos-visibles.js, por
// portales) contra su verdad (verdadCuartos: una línea cada 0,05° que choca con las paredes). Por ciudad: lotes al azar, cada piso, la cámara
// adentro —puntos al azar en sus celdas— y afuera —en órbita alrededor del lote, como la lámpara de la mesa—, con las ventanas todas
// abiertas, ninguna o la mitad, y las puertas como vienen del plano o todas abiertas, en RUMBOS rumbos.
//  · FALTA: una celda que se ve de verdad dentro de lo que abarca la cámara más el margen y no está en la lista. Es falla.
//  · SOBRA: lo que está en la lista y no se ve.
// Uso: node harness/pruebas/validar-cuartos.mjs [ciudades=1] [semilla0=1] [lotes=10] [puntos=3] [rumbos=8]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {celdasDePiso,huecosDePiso,cuartosVisibles,verdadCuartos,celdaDe} from '../../src/engine/cuartos-visibles.js';
import {verdadEnCono} from '../../src/engine/verdad-visibles.js';
import {VISIBLES_CALLE} from '../../src/engine/visibles.js';
import {rng} from '../../src/engine/veredas.js';

const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),NL=+(process.argv[4]||10),NP=+(process.argv[5]||3),DIRS=+(process.argv[6]||8),FOV=72,ASPECTO=16/9,MARGEN=VISIBLES_CALLE.margen;
const hf=Math.atan(Math.tan(FOV*Math.PI/360)*ASPECTO),ancho=hf+MARGEN*Math.PI/180;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vf:0,vfv:0,vfl:0,vistas:0,dentro:0,fuera:0,celdas:0,lista:0,verdad:0,falta:0,sobra:0,ms:0,huecoArea:0,lotes:0};
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),r=rng(s*1319);
 const lotes=bp.lots.filter(L=>L.levels?.length&&L.parts?.length).sort(()=>r()-.5).slice(0,NL);
 for(const L of lotes){med.lotes++;const area=L.parts.reduce((a,p)=>a+p.w*p.h,0);
  for(let nivel=0;nivel<L.levels.length;nivel++){const lv=L.levels[nivel],celdas=celdasDePiso(L,nivel);if(!celdas.length)continue;
   med.huecoArea+=Math.max(0,1-celdas.reduce((a,c)=>a+(c.x1-c.x0)*(c.z1-c.z0),0)/area);
   const bx0=Math.min(...L.parts.map(p=>p.x)),bz0=Math.min(...L.parts.map(p=>p.y)),bx1=Math.max(...L.parts.map(p=>p.x+p.w)),bz1=Math.max(...L.parts.map(p=>p.y+p.h)),cx=(bx0+bx1)/2,cz=(bz0+bz1)/2,R=Math.hypot(bx1-bx0,bz1-bz0)/2;
   const puntos=[];for(let i=0;i<NP;i++){const c=celdas[Math.floor(r()*celdas.length)];puntos.push({x:c.x0+.2+r()*(c.x1-c.x0-.4),z:c.z0+.2+r()*(c.z1-c.z0-.4),dentro:true});}
   for(let i=0;i<NP;i++){const a=r()*Math.PI*2,d=R+2+r()*15;puntos.push({x:cx+Math.cos(a)*d,z:cz+Math.sin(a)*d,dentro:false});}
   const nv=(lv.windows||[]).length,nd=(lv.doors||[]).length;
   for(const modo of ['todas','ninguna','mitad'])for(const pm of ['plano','abiertas']){
    const abiertas=modo==='todas'?new Set(lv.windows.map((w,i)=>i)):modo==='ninguna'?new Set():new Set((lv.windows||[]).map((w,i)=>i).filter(()=>r()<.5));
    const puertas=pm==='abiertas'?new Set((lv.doors||[]).map((d,i)=>i)):null;const huecos=huecosDePiso(L,nivel,{abiertas,puertas,celdas});
    for(const P of puntos){if(P.dentro===false&&celdaDe(L,celdas,P.x,P.z)!==-1)continue;const V=verdadCuartos(L,nivel,P.x,P.z,{celdas,huecos});
     for(let d=0;d<DIRS;d++){const base=P.dentro?d*2*Math.PI/DIRS+r()*.2:Math.atan2(cz-P.z,cx-P.x)+(r()-.5)*1.2,yaw=Math.atan2(-Math.cos(base),-Math.sin(base));
      const C=cuartosVisibles(L,nivel,{x:P.x,z:P.z,yaw,fov:FOV,aspect:ASPECTO},{margen:MARGEN,celdas,huecos});med.ms+=C.ms;
      const T=verdadEnCono(V,base,ancho);if(C.desde>=0)T.add(C.desde);let falta=0,sobra=0;
      for(const k of T)if(!C.celdas.has(k)){falta++;falla(P.dentro?'desde adentro: una celda que se ve no está en la lista':'desde afuera: una celda que se ve no está en la lista',{semilla:s,lote:L.id,nivel,cam:[+P.x.toFixed(2),+P.z.toFixed(2),+(base*180/Math.PI).toFixed(1)+'°'],ventanas:modo,puertas:pm,celda:k,tipo:celdas[k].tipo});}
      for(const k of C.celdas)if(!T.has(k))sobra++;
      med.vistas++;P.dentro?med.dentro++:(med.fuera++,med.vfv+=T.size,med.vfl+=C.celdas.size);med.celdas+=celdas.length;med.lista+=C.celdas.size;med.verdad+=T.size;med.falta+=falta;med.sobra+=sobra;}}}}}}
console.log(`cuartos · ${N} ciudad(es) · ${med.lotes} lotes · ${med.vistas} vistas (${med.dentro} desde adentro, ${med.fuera} desde afuera; ventanas todas/ninguna/la mitad, puertas del plano/todas abiertas, ${DIRS} rumbos) · por vista: ${(med.celdas/med.vistas).toFixed(1)} celdas en el piso, se ven ${(med.verdad/med.vistas).toFixed(1)}, la lista trae ${(med.lista/med.vistas).toFixed(1)}: desde afuera se ven ${(med.vfv/Math.max(1,med.fuera)).toFixed(1)} y la lista trae ${(med.vfl/Math.max(1,med.fuera)).toFixed(1)}: faltan ${med.falta}, sobran ${(100*med.sobra/Math.max(1,med.lista)).toFixed(0)} % · cálculo ${(med.ms/med.vistas).toFixed(3)} ms por vista`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
