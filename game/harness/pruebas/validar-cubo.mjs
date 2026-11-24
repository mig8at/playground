// EL CUBO DE LO QUE SE VE (2026-11-24, Miguel: «hartas pruebas como si fuera una matriz de lo que se activa o desactiva según la
// altura, como un cubo de Rubik, para saber qué debería mostrarse y qué no con respecto a los rayos»). No a puntos al azar: el cubo
// ENTERO de cámaras de la calle —cada punto de calle a PASO m × cada rumbo de 360/DIRS grados × cada altura del ojo (la calle, los
// pisos 1 a 8 y el dron)— contra la verdad:
//  · LA VERDAD, por punto y altura, una vez para los 360°: una línea cada RES grados por la grilla (independiente del horizonte por
//    rumbo de engine/visibles.js); en cada línea, de cerca a lejos, una casilla de edificio se ve si su silueta —su borde de arriba,
//    del lado cercano si es más alta que el ojo, del lejano si no— asoma por encima de todo lo de antes en esa línea, y sube ese
//    horizonte. Un lote se ve desde un rumbo si alguna de sus líneas visibles cae en lo que abarca la cámara más el margen.
//  · FALTA: un lote que se ve y no está en la lista de visiblesCalle (no se dibujaría: un hueco). Es falla.
//  · SOBRA: uno que está en la lista y no se ve: lo que cuesta de más (los vecinos de cerrar, lo de cerca, el margen de cada casilla).
//    Sólo es falla si está entero fuera de lo que abarca la cámara y lejos (la fila de la espalda).
// Deja un informe con un mapa por altura: cada punto de calle, rojo si a algún rumbo le falta algo, y de verde a azul según cuánto sobra.
// Uso: node harness/pruebas/validar-cubo.mjs [ciudades=1] [semilla0=1] [paso m=6] [rumbos=24] [informe.html]
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {generateBlueprint,CELL} from '../../src/engine/blueprint.js';
import {visiblesCalle,alturasDe,VISIBLES_CALLE} from '../../src/engine/visibles.js';
import {ALTURA} from '../../src/engine/medidas.js';
import {verdadDesde,verdadEnCono,VERDAD} from '../../src/engine/verdad-visibles.js';

const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),PASO=+(process.argv[4]||6),DIRS=+(process.argv[5]||24),INFORME=process.argv[6]||null;
// (ROCE: una casilla que asoma menos de 0,006° por encima de lo de adelante —2 cm a 200 m, menos que un pixel— no cuenta como vista: con
// el cubo entero apareció una línea que rozaba justo el borde de un techo y el de otro, las dos a −2,783°, y daba una falta de ancho cero)
const ROCE=1e-4,RES=.05,ALCANCE=270,FOV=72,ASPECTO=16/9,OJOS=[{n:'calle',y:1.65},...Array.from({length:8},(_,i)=>({n:'piso '+(i+1),y:(i+1)*ALTURA.piso+1.65})),{n:'dron',y:30},{n:'dron 60',y:60},{n:'dron 120',y:120}];
const hf=Math.atan(Math.tan(FOV*Math.PI/360)*ASPECTO),ancho=hf+VISIBLES_CALLE.margen*Math.PI/180;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const med={vistas:0,falta:0,sobra:0,lista:0,verdad:0,ms:0,porOjo:OJOS.map(()=>({vistas:0,falta:0,sobra:0,lista:0}))};
const ciudades=[];
const t0=performance.now();
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),A=alturasDe(bp),{W,H,lote,alto}=A,porLote=new Map(bp.lots.map(L=>[L.id,L])),puntos=[];
 // (la verdad: engine/verdad-visibles.js, la misma que muestra la mesa)
 const verdad=(px,pz,oy)=>verdadDesde(A,px,pz,oy,{res:RES,alcance:ALCANCE,roce:ROCE});
 // (los puntos de calle: a PASO m, en las casillas sin lote)
 for(let z=PASO/2;z<H*CELL;z+=PASO)for(let x=PASO/2;x<W*CELL;x+=PASO){const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);if(lote[cz*W+cx]>=0)continue;puntos.push({x,z,res:OJOS.map(()=>({falta:0,sobra:0,lista:0}))});}
 for(const p of puntos)for(const [oi,O] of OJOS.entries()){const vis=verdad(p.x,p.z,O.y);
  for(let d=0;d<DIRS;d++){const base=d*2*Math.PI/DIRS,yaw=Math.atan2(-Math.cos(base),-Math.sin(base)),cam={x:p.x,y:O.y,z:p.z,yaw,fov:FOV,aspect:ASPECTO};
   const tv=performance.now(),V=visiblesCalle(bp,cam,VISIBLES_CALLE.margen,ALCANCE);med.ms+=performance.now()-tv;
   const T=verdadEnCono(vis,base,ancho,RES);
   let falta=0,sobra=0;
   for(const l of T)if(!V.lotes.has(l)){falta++;falla('un lote que se ve no está en la lista (no se dibujaría)',{semilla:s,cam:[+p.x.toFixed(1),+p.z.toFixed(1),O.n,+(base*180/Math.PI).toFixed(0)+'°'],lote:l});}
   for(const l of V.lotes){if(T.has(l))continue;sobra++;const L=porLote.get(l);if(!L?.parts?.length)continue;let dmin=1e9,amin=1e9;
    for(const q of L.parts){dmin=Math.min(dmin,Math.hypot(Math.max(q.x-p.x,0,p.x-q.x-q.w),Math.max(q.y-p.z,0,p.z-q.y-q.h)));for(const [qx,qz] of [[q.x,q.y],[q.x+q.w,q.y],[q.x,q.y+q.h],[q.x+q.w,q.y+q.h]]){const da=Math.abs(Math.atan2(Math.sin(Math.atan2(qz-p.z,qx-p.x)-base),Math.cos(Math.atan2(qz-p.z,qx-p.x)-base)));amin=Math.min(amin,da);}}
    if(dmin>VISIBLES_CALLE.cerca+2*CELL&&amin>ancho+Math.atan2(3*CELL,dmin))falla('un lote fuera de lo que abarca la cámara, y lejos, está en la lista',{semilla:s,cam:[+p.x.toFixed(1),+p.z.toFixed(1),O.n,+(base*180/Math.PI).toFixed(0)+'°'],lote:l});}
   const r=p.res[oi];r.falta+=falta;r.sobra+=sobra;r.lista+=V.lotes.size;{const peso=falta*1e3+sobra;if(r.peor==null||peso>r.peso){r.peor=d;r.peso=peso;}}const po=med.porOjo[oi];po.vistas++;po.falta+=falta;po.sobra+=sobra;po.lista+=V.lotes.size;
   med.vistas++;med.falta+=falta;med.sobra+=sobra;med.lista+=V.lotes.size;med.verdad+=T.size;}}
 ciudades.push({s,W,H,lotes:bp.lots.filter(L=>L.parts?.length).map(L=>({id:L.id,parts:L.parts,pisos:L.levels?.length||L.floors})),puntos});}
const seg=(performance.now()-t0)/1000;
console.log(`cubo · ${N} ciudad(es) · ${med.vistas} vistas (${ciudades.reduce((a,c)=>a+c.puntos.length,0)} puntos de calle a ${PASO} m × ${DIRS} rumbos × ${OJOS.length} alturas) · por vista se ven ${(med.verdad/med.vistas).toFixed(1)} lotes y la lista trae ${(med.lista/med.vistas).toFixed(1)}: faltan ${med.falta}, sobran ${(100*med.sobra/Math.max(1,med.lista)).toFixed(0)} % de la lista · cálculo ${(med.ms/med.vistas).toFixed(2)} ms por vista · ${seg.toFixed(0)} s`);
console.log('por altura: '+OJOS.map((O,i)=>{const p=med.porOjo[i];return `${O.n} ${(p.lista/p.vistas).toFixed(1)} lotes (sobran ${(100*p.sobra/Math.max(1,p.lista)).toFixed(0)} %, faltan ${p.falta})`;}).join(' · '));
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);

// EL INFORME: un mapa por altura, por ciudad
if(INFORME){const esc=3,mapa=(c,oi)=>{const Wm=c.W*CELL,Hm=c.H*CELL,pts=c.puntos.map(p=>{const r=p.res[oi],sob=r.sobra/Math.max(1,r.lista),col=r.falta?'#ff3b3b':`hsl(${140-120*Math.min(1,sob/.8)},70%,${45+10*Math.min(1,sob)}%)`;
   // (cada punto abre la mesa en esa cámara, con el rumbo donde peor le fue: /mesa?x=&z=&rumbo=&piso=)
   const url=`/mesa?ciudad=${c.s}&jugadores=3&x=${p.x}&z=${p.z}&rumbo=${Math.round((r.peor||0)*360/DIRS)}&piso=${oi}`;
   return `<a href="${url}" target="_top"><circle cx="${(p.x*esc).toFixed(0)}" cy="${(p.z*esc).toFixed(0)}" r="${r.falta?7:4.5}" fill="${col}"><title>(${p.x.toFixed(0)}, ${p.z.toFixed(0)}) · lista ${(r.lista/DIRS).toFixed(1)} lotes por rumbo · sobra ${(100*sob).toFixed(0)} % · faltan ${r.falta} · clic: verlo en la mesa</title></circle></a>`;}).join('');
  const ls=c.lotes.map(L=>L.parts.map(q=>`<rect x="${q.x*esc}" y="${q.y*esc}" width="${q.w*esc}" height="${q.h*esc}" fill="hsl(215,10%,${22+5*L.pisos}%)"/>`).join('')).join('');
  return `<figure><figcaption>${OJOS[oi].n} · ojo a ${OJOS[oi].y.toFixed(1)} m</figcaption><svg viewBox="-10 -10 ${Wm*esc+20} ${Hm*esc+20}" role="img" aria-label="Mapa del cubo, ${OJOS[oi].n}"><rect x="0" y="0" width="${Wm*esc}" height="${Hm*esc}" fill="#1b2026"/>${ls}${pts}</svg></figure>`;};
 const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>El cubo de lo que se ve</title>
<style>:root{color-scheme:dark}body{margin:0;padding:16px;background:#101317;color:#e9e2d0;font:14px/1.45 system-ui,sans-serif}h1{margin:0 0 4px;font-size:22px}p{margin:4px 0 12px;color:#b9b2a3;max-width:900px}
.grilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}figure{margin:0;background:#161a1f;border-radius:12px;padding:10px}figcaption{font-weight:600;margin-bottom:6px}svg{width:100%;height:auto;display:block}
.ley{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0 14px;font-size:13px}.ley i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}</style></head><body>
<h1>El cubo de lo que se ve</h1><p>Cada punto de calle (cada ${PASO} m) mirado en ${DIRS} rumbos —clic en uno: se abre en la mesa, en el rumbo donde peor le fue—, en cada altura del ojo, contra la verdad: líneas cada ${RES}° por la grilla. ${med.vistas} vistas en ${seg.toFixed(0)} s. Faltan <b>${med.falta}</b> (lotes que se ven y no se dibujarían); sobra el <b>${(100*med.sobra/Math.max(1,med.lista)).toFixed(0)} %</b> de la lista (se dibujan sin verse: vecinos, lo de cerca, el margen).</p>
<div class="ley"><span><i style="background:#ff3b3b"></i>a algún rumbo le falta un lote</span><span><i style="background:hsl(140,70%,45%)"></i>casi nada sobra</span><span><i style="background:hsl(80,70%,50%)"></i>sobra la mitad</span><span><i style="background:hsl(20,70%,55%)"></i>sobra casi todo</span><span>los edificios, más claros cuanto más altos</span></div>
${ciudades.map(c=>`<h2>Ciudad ${c.s}</h2><div class="grilla">${OJOS.map((O,i)=>mapa(c,i)).join('')}</div>`).join('')}</body></html>`;
 mkdirSync(dirname(INFORME),{recursive:true});writeFileSync(INFORME,html);console.log('informe: '+INFORME);}
