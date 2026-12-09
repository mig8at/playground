// LO QUE SE VE DESDE ADENTRO (2026-11-24, la mesa por dentro de una caja → «sí, ajústalo»): visiblesAdentro (engine/visibles.js, el
// recorrido exacto por las aberturas abiertas) contra la verdad desde adentro (engine/verdad-visibles.js verdadDesdeAdentro: cada línea
// sale del lote sólo por una abertura abierta y dentro de su hueco). Por ciudad: lotes al azar, cada piso, puntos al azar en sus
// cuartos, con todas las ventanas abiertas, ninguna, o la mitad al azar, en RUMBOS rumbos.
//  · FALTA: un lote que se ve de verdad, dentro de lo que abarca la cámara más el margen, y no está en la lista. Es falla.
//  · SOBRA: lo que está en la lista y no se ve: lo que cuesta de más.
// Uso: node harness/pruebas/validar-adentro.mjs [ciudades=1] [semilla0=1] [lotes=12] [puntos por piso=2] [rumbos=8]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {visiblesAdentro,visiblesDesde,alturasDe,VISIBLES_CALLE} from '../../src/engine/visibles.js';
import {verdadDesdeAdentro,verdadEnCono,verdadDesdeCuartos} from '../../src/engine/verdad-visibles.js';
import {celdasDePiso,huecosDePiso,cuartosVisibles,pasosALaCalle,celdaDe} from '../../src/engine/cuartos-visibles.js';
import {ALTURA} from '../../src/engine/medidas.js';
import {rng} from '../../src/engine/veredas.js';

const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),NL=+(process.argv[4]||12),NP=+(process.argv[5]||2),DIRS=+(process.argv[6]||8),FOV=72,ASPECTO=16/9,ALCANCE=270;
const hf=Math.atan(Math.tan(FOV*Math.PI/360)*ASPECTO),ancho=hf+VISIBLES_CALLE.margen*Math.PI/180;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vistas:0,lista:0,antes:0,verdad:0,falta:0,sobra:0,ms:0,cv:0,cl:0,cverdad:0,cfalta:0,csobra:0,cms:0};
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),A=alturasDe(bp),r=rng(s*977);
 const lotes=bp.lots.filter(L=>L.levels?.length&&L.parts?.length).sort(()=>r()-.5).slice(0,NL);
 for(const L of lotes)for(let nivel=0;nivel<L.levels.length;nivel++){const lv=L.levels[nivel],rooms=(lv.rooms||[]).filter(q=>q.w>1&&q.h>1);if(!rooms.length)continue;const nv=(lv.windows||[]).length;
  for(let pi=0;pi<NP;pi++){const q=rooms[Math.floor(r()*rooms.length)],px=q.x+.4+r()*(q.w-.8),pz=q.y+.4+r()*(q.h-.8),oy=nivel*ALTURA.piso+1.65;
   for(const modo of ['todas','ninguna','mitad']){const ab=modo==='todas'?new Set(lv.windows.map((w,i)=>i)):modo==='ninguna'?new Set():new Set(lv.windows.map((w,i)=>i).filter(()=>r()<.5));
    const vis=verdadDesdeAdentro(A,L,nivel,px,pz,oy,{abiertas:ab,alcance:ALCANCE}),antes=visiblesDesde(bp,L.id,nivel,ab).lotes.size;
    // (con los cuartos: las puertas de calle abiertas —como en el juego—, las de adentro como vienen del plano)
    const celdas=celdasDePiso(L,nivel),dentroCelda=celdaDe(L,celdas,px,pz)>=0,puertas=new Set((lv.doors||[]).map((d,i)=>i).filter(i=>{const d=lv.doors[i];return d.street||!d.hoja||d.abierta;})),huecos=huecosDePiso(L,nivel,{abiertas:ab,puertas,celdas});
    const visC=dentroCelda?verdadDesdeCuartos(A,L,nivel,px,pz,oy,{celdas,huecos,alcance:ALCANCE}):null;
    for(let d=0;d<DIRS;d++){const base=d*2*Math.PI/DIRS+r()*.2,yaw=Math.atan2(-Math.cos(base),-Math.sin(base)),cam={x:px,y:oy,z:pz,yaw,fov:FOV,aspect:ASPECTO};
     const t0=performance.now(),V=visiblesAdentro(bp,L.id,nivel,cam,ab,VISIBLES_CALLE.margen,ALCANCE);med.ms+=performance.now()-t0;
     const T=verdadEnCono(vis,base,ancho);T.delete(L.id);let falta=0,sobra=0;
     for(const l of T)if(!V.lotes.has(l)){falta++;falla('un lote que se ve desde adentro no está en la lista (no se dibujaría)',{semilla:s,lote:L.id,nivel,cam:[+px.toFixed(2),+pz.toFixed(2),+(base*180/Math.PI).toFixed(1)+'°'],ventanas:modo,ve:l});}
     for(const l of V.lotes)if(l!==L.id&&!T.has(l))sobra++;
     if(visC){const t1=performance.now(),C=cuartosVisibles(L,nivel,cam,{margen:VISIBLES_CALLE.margen,celdas,huecos}),V2=visiblesAdentro(bp,L.id,nivel,cam,ab,VISIBLES_CALLE.margen,ALCANCE,{pasos:pasosALaCalle(C)});med.cms+=performance.now()-t1;
      const T2=verdadEnCono(visC,base,ancho);T2.delete(L.id);med.cv++;med.cl+=V2.lotes.size-1;med.cverdad+=T2.size;
      for(const l of T2)if(!V2.lotes.has(l)){med.cfalta++;falla('con los cuartos: un lote que se ve no está en la lista',{semilla:s,lote:L.id,nivel,cam:[+px.toFixed(2),+pz.toFixed(2),+(base*180/Math.PI).toFixed(1)+'°'],ventanas:modo,ve:l});}
      for(const l of V2.lotes)if(l!==L.id&&!T2.has(l))med.csobra++;}
     med.vistas++;med.lista+=V.lotes.size-1;med.antes+=antes-1;med.verdad+=T.size;med.falta+=falta;med.sobra+=sobra;}}}}}
console.log(`adentro · ${N} ciudad(es) · ${med.vistas} vistas desde adentro (${NL} lotes por ciudad, cada piso, ${NP} puntos, ventanas todas/ninguna/la mitad, ${DIRS} rumbos) · por vista se ven ${(med.verdad/med.vistas).toFixed(1)} lotes; la lista trae ${(med.lista/med.vistas).toFixed(1)} (antes, visiblesDesde, ${(med.antes/med.vistas).toFixed(1)}): faltan ${med.falta}, sobran ${(100*med.sobra/Math.max(1,med.lista)).toFixed(0)} % · cálculo ${(med.ms/med.vistas).toFixed(2)} ms por vista`);
console.log(`con los cuartos · ${med.cv} vistas · por vista se ven ${(med.cverdad/Math.max(1,med.cv)).toFixed(1)} lotes; la lista trae ${(med.cl/Math.max(1,med.cv)).toFixed(1)}: faltan ${med.cfalta}, sobran ${(100*med.csobra/Math.max(1,med.cl)).toFixed(0)} % · cálculo ${(med.cms/Math.max(1,med.cv)).toFixed(2)} ms por vista`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
