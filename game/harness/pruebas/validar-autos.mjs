// LOS AUTOS Y SUS NIVELES DE DETALLE, MEDIDOS (2026-11-26, Miguel: «varias versiones de diseños de carros… que pierdan triángulos cuando están
// lejos… así ya quedan optimizados para meterlos al mapa»): lib/autos3d.js, sin dibujo:
//  · por diseño, cada nivel tiene MENOS triángulos que el anterior; el entero —con su interior y sus vidrios, desde el 2026-11-26— no pasa de TOPE.entero y el último (las dos cajas) de TOPE.caja;
//  · NO SALTA DE TAMAÑO al cambiar de nivel: todos miden lo que dice el diseño —el catálogo del concesionario o la caja del tráfico— a
//    MEDIDA.holgura de largo, ancho y alto (el ancho del entero, con los espejos, hasta MEDIDA.espejos más), y apoyan en el suelo (las ruedas, a
//    ras; las dos cajas, a lo sumo a MEDIDA.caja);
//  · CERCA VA ENTERO: con la pantalla del juego (720 px, 72°), un carro está entero hasta CERCA.entero m o más, y no queda en su caja antes de
//    CERCA.caja m;
//  · la pintura va en blanco (para que la tiña el color de cada auto) y ningún vértice es inválido;
//  · para mirar: cuánto se ahorra en una calle como la de la mesa.
// Uso: node harness/pruebas/validar-autos.mjs
import {DISENOS,NIVELES,AUTOS_DETALLE,geometriaAuto,pixelesAuto,nivelAuto} from '../../src/lib/autos3d.js';
export const TOPE={entero:1500,caja:24},MEDIDA={holgura:.1,espejos:.32,alto:.22,caja:.16},CERCA={entero:10,caja:45};
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
const filas=[];
for(const d of DISENOS){const t=[];
 for(let n=0;n<NIVELES;n++){const g=geometriaAuto(d.id,n),b=g.caja;t.push(g.tris);
  const largo=b.max.z-b.min.z,ancho=b.max.x-b.min.x,alto=b.max.y-b.min.y;
  if(Math.abs(largo-d.len)>MEDIDA.holgura)falla('un nivel no mide el largo del diseño',{diseno:d.id,nivel:n,mide:+largo.toFixed(2),debe:d.len});
  if(ancho<d.wid-MEDIDA.holgura||ancho>d.wid+(n===0?MEDIDA.espejos:MEDIDA.holgura))falla('un nivel no mide el ancho del diseño',{diseno:d.id,nivel:n,mide:+ancho.toFixed(2),debe:d.wid});
  if(Math.abs(b.max.y-d.alto)>MEDIDA.alto)falla('un nivel no mide el alto del diseño',{diseno:d.id,nivel:n,mide:+b.max.y.toFixed(2),debe:d.alto});
  if(b.min.y<-.01||b.min.y>(n<NIVELES-1?.02:MEDIDA.caja))falla('un nivel no apoya en el suelo',{diseno:d.id,nivel:n,abajo:+b.min.y.toFixed(3)});
  for(const [nom,G] of [['pintura',g.pintura],['fijo',g.fijo]]){const P=G.attributes.position.array,N=G.attributes.normal?.array,Cc=G.attributes.color?.array;
   if(!N||!Cc)falla('una geometría sin normales o sin color',{diseno:d.id,nivel:n,parte:nom});
   for(let i=0;i<P.length;i++)if(!Number.isFinite(P[i])){falla('un vértice inválido',{diseno:d.id,nivel:n,parte:nom});break;}
   if(nom==='pintura'&&Cc)for(let i=0;i<Cc.length;i++)if(Cc[i]!==1){falla('la pintura no va en blanco',{diseno:d.id,nivel:n});break;}}}
 for(let n=1;n<NIVELES;n++)if(!(t[n]<t[n-1]))falla('un nivel no tiene menos triángulos que el anterior',{diseno:d.id,nivel:n,tris:t[n],antes:t[n-1]});
 if(t[0]>TOPE.entero)falla('el entero pasa del tope de triángulos',{diseno:d.id,tris:t[0],tope:TOPE.entero});if(t[NIVELES-1]>TOPE.caja)falla('la caja pasa del tope de triángulos',{diseno:d.id,tris:t[NIVELES-1]});
 // (dónde cambia de nivel con la pantalla del juego, alejándose de a 10 cm)
 const cambia=[];let k=0;for(let dist=1;dist<600&&cambia.length<NIVELES-1;dist+=.1){const nk=nivelAuto(pixelesAuto(d.alto,dist,720,72),k);if(nk>k){cambia.push(+dist.toFixed(1));k=nk;}}
 if(!(cambia[0]>=CERCA.entero))falla('deja de ir entero demasiado cerca',{diseno:d.id,m:cambia[0],minimo:CERCA.entero});if(!(cambia[NIVELES-2]>=CERCA.caja))falla('queda en su caja demasiado cerca',{diseno:d.id,m:cambia[NIVELES-2],minimo:CERCA.caja});
 filas.push(`${d.nombre} ${t.join('/')} (cambia a ${cambia.map(m=>Math.round(m)).join(', ')} m)`);}
// (una calle de 40 autos repartidos de 4 a 290 m, como la de la mesa)
let tr=0,ent=0;for(let i=0;i<40;i++){const d=DISENOS[(i*5+3)%DISENOS.length],dist=4+i*7.2,n=nivelAuto(pixelesAuto(d.alto,dist,720,72),0);tr+=geometriaAuto(d.id,n).tris;ent+=geometriaAuto(d.id,0).tris;}
console.log(`autos · ${DISENOS.length} diseños × ${NIVELES} niveles · umbrales ${AUTOS_DETALLE.px.join('/')} px · ${filas.join(' · ')} · una calle de 40 autos hasta 290 m: ${tr} triángulos contra ${ent} enteros (${Math.round(100-100*tr/ent)} % menos)`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
