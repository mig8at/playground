// LO PINTADO, PARED POR PARED Y CON EL DETALLE DE LA DISTANCIA (2026-12-08, Miguel: «arranca»). En node, con la base en memoria:
//  · reducir (engine/grafiti.js): la grilla f veces más gruesa —un cuadro pintado si al menos la mitad de sus píxeles lo están, del color que
//    más tiene; las orillas, cuadros más chicos—; f 1 la deja igual;
//  · el índice (servidor/pintura.mjs indicePintura): cada pared pintada con su huella, su grilla y su versión, SIN píxeles; la versión cambia
//    cuando cambia lo pintado;
//  · paredes(): enteras como se guardaron; con f, la grilla gruesa —la misma que da reducir—; una que no está pintada, null;
//  · cambiosPintura(): las paredes escritas desde la última vez, por ciudad —pintadas y borradas—, y después vacío.
// (cómo lo usa el juego —el aviso, lo cercano, acercarse— lo mide en el navegador validar-dos-jugadores)
// Uso: node harness/pruebas/validar-pintura-detalle.mjs [semillas] [semilla inicial]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad} from '../../src/engine/muros.js';
import {lienzoDe,vacio,pintar,mascaraDe,aTexto,deTexto,huellaDePared,reducir,DETALLE} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
const N=+(process.argv[2]||2),S0=+(process.argv[3]||1),TEAM=3,t0=Date.now();
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
// (reducir, a mano)
{const g=vacio(10,6);for(let f=0;f<6;f++)for(let c=0;c<10;c++)g.d[f*10+c]=c<6?(c<2?4:3):0;const r=reducir(g,4);
 if(r.cols!==3||r.rows!==2||Array.from(r.d).join('')!=='330330')falla('reducir no da la grilla gruesa esperada',{cols:r.cols,rows:r.rows,d:Array.from(r.d).join('')});
 const m=vacio(4,4);m.d[0]=7;if(reducir(m,4).d[0]!==0)falla('reducir pinta un cuadro con menos de la mitad pintada',{});if(reducir(g,1)!==g)falla('reducir con f 1 no deja el grafiti igual',{});}
let paredes=0,gruesas=0;
for(let s=S0;s<S0+N;s++){const P=paredesDeLaCiudad(generateBlueprint({seed:s,team:TEAM})).filter(w=>w.clase==='exterior'&&w.ancho>3).slice(0,40),B=abrir(':memory:'),clave=s+'|'+TEAM;
 const arte=(w,color)=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)if((c*7+f*3)%11<6)pintar(g,c,f,color+((c>>3)%3),M);return {h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)};};
 const cambios=Object.fromEntries(P.map((w,i)=>[w.numero,arte(w,1+i%10)]));const g=B.guardar(clave,{cambios});if(!g.ok){falla('la base no guardó las paredes',{s,razon:g.razon});B.cerrar();continue;}
 const avisadas=new Map(B.cambiosPintura()).get(clave)||[];if(avisadas.length!==P.length||P.some(w=>!avisadas.includes(w.numero)))falla('cambiosPintura no da las paredes escritas',{s,avisadas:avisadas.length,escritas:P.length});
 if(B.cambiosPintura().length)falla('cambiosPintura no queda vacío después de leerlo',{s});
 const I=B.indicePintura(clave),ni=Object.keys(I.paredes).length;paredes+=ni;
 if(ni!==P.length||Object.values(I.paredes).some(p=>'t' in p||!p.v||!p.h))falla('el índice no trae cada pared sin píxeles, con su versión',{s,ni,ej:Object.values(I.paredes)[0]});
 const ns=P.map(w=>w.numero),E=B.paredes(clave,ns).paredes;
 for(const w of P){const e=E[w.numero];if(!e||e.t!==cambios[w.numero].t||e.v!==I.paredes[w.numero].v)falla('una pared entera no vuelve como se guardó',{s,numero:w.numero});}
 for(const f of [DETALLE.medio,DETALLE.lejos]){const G=B.paredes(clave,ns,f).paredes;
  for(const w of P){const e=G[w.numero],L=lienzoDe(w);if(!e||e.f!==f||e.fc!==Math.ceil(L.cols/f)||e.fr!==Math.ceil(L.rows/f)||e.cols!==L.cols){falla('una pared gruesa no trae su grilla',{s,numero:w.numero,f,e:e&&{f:e.f,fc:e.fc,fr:e.fr}});continue;}
   const r=reducir(deTexto(cambios[w.numero].t,L.cols,L.rows),f);if(e.t!==aTexto(r))falla('la pared gruesa no es la que da reducir',{s,numero:w.numero,f});else gruesas++;}}
 // (repintar una: cambia su versión y se avisa; borrar otra: null en paredes, se avisa y sale del índice)
 const [a,b]=P;B.guardar(clave,{cambios:{[a.numero]:arte(a,9),[b.numero]:null}});const av=new Map(B.cambiosPintura()).get(clave)||[],I2=B.indicePintura(clave);
 if(I2.paredes[a.numero]?.v===I.paredes[a.numero].v)falla('la versión no cambia al repintar',{s});if(I2.paredes[b.numero]||B.paredes(clave,[b.numero]).paredes[b.numero]!==null)falla('una pared borrada sigue en el índice o no da null',{s});
 if(!av.includes(a.numero)||!av.includes(b.numero))falla('repintar o borrar no se avisa',{s,av});
 B.cerrar();}
console.log(`pintura detalle · ${N} ciudades · ${paredes} paredes en el índice, sin píxeles · ${gruesas} grillas gruesas (×${DETALLE.medio} y ×${DETALLE.lejos}) iguales a reducir · repintar cambia la versión y se avisa · ${Math.round((Date.now()-t0)/1000)} s`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
