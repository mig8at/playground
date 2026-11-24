// LOS MURALES: QUIÉN PINTA QUÉ, CUÁNTO DURA Y LOS VOTOS (2026-11-24, Miguel: «no sé cómo resolver el tema de que otros pinten sobre
// algo que alguien está tratando de pintar… me gustaría poder agrupar grillas para definir todo un diseño, y que la gente pueda dar
// like y guardar la cantidad de likes o dislikes»; decidió: «las fachadas no pertenecen a los dueños del apartamento: público», y
// «los 7 días con votos»). Puro: lo usan el servidor (servidor/pintura.mjs, que manda) y el juego (para mostrarlo).
//
//   · UN DISEÑO es un grupo de paredes del mismo plano que se pinta como UN lienzo: varias paredes de una misma fachada —de varios
//     pisos o varios tramos— (lienzoDeDiseno las junta en el rectángulo que las cubre; las ventanas, las puertas, la placa y lo que
//     no es del diseño quedan como huecos), o una pared de adentro. Se guarda partido por pared, como siempre.
//   · DE QUIÉN: toda pared de AFUERA es pública —se reserva para pintarla, se pinta en un borrador que nadie más ve y se publica de
//     una vez—; una de ADENTRO es de quien vive ahí, sin reserva ni protección. (La compra de un departamento todavía vive sólo en el
//     navegador: el servidor no puede comprobar al dueño; por ahora no lo exige.)
//   · LA PROTECCIÓN: lo publicado afuera no se puede pintar encima durante PROTECCION.dias; cada like neto —likes menos dislikes— le
//     suma PROTECCION.porLike horas, hasta PROTECCION.max días; si los dislikes le ganan por PROTECCION.libera.neto con al menos
//     PROTECCION.libera.votos votos, queda libre ya.
//   · LOS VOTOS: uno por persona y por diseño publicado —+1 o −1, se cambia o se quita—; quien lo pintó no vota el suyo.
import {muroExterior,cajaDe} from './muros.js';
import {lienzoDe,mascaraDe,vacio,aTexto,deTexto,huellaDePared} from './grafiti.js';

export const PROTECCION={dias:7,porLike:12,max:30,libera:{neto:-5,votos:5}};
export const RESERVA={minutos:30};
export const DISENO={paredes:64,titulo:60};
const HORA=3600e3,DIA=24*HORA;

// Hasta cuándo está protegido un diseño publicado (un Date), o null si no tiene protección (de adentro, o ya liberado por los votos).
export function protegidoHasta(d){if(!d?.publicado||d.privado)return null;const t0=Date.parse(d.publicado),neto=(d.likes|0)-(d.dislikes|0),votos=(d.likes|0)+(d.dislikes|0);
 if(neto<=PROTECCION.libera.neto&&votos>=PROTECCION.libera.votos)return null;
 return new Date(t0+Math.min(PROTECCION.max*DIA,PROTECCION.dias*DIA+Math.max(0,neto)*PROTECCION.porLike*HORA));}
export const protegido=(d,ahora=new Date())=>{const h=protegidoHasta(d);return !!h&&h>ahora;};

// ¿Se puede armar un diseño con estas paredes? (paredes: las del plano, con su número) → {ok, razon, privado}.
export function validarDiseno(paredes){if(!paredes?.length)return {ok:false,razon:'Un diseño necesita al menos una pared.'};
 if(paredes.length>DISENO.paredes)return {ok:false,razon:`Un diseño tiene a lo sumo ${DISENO.paredes} paredes.`};
 if(new Set(paredes.map(w=>w.numero)).size!==paredes.length)return {ok:false,razon:'Hay una pared repetida.'};
 const ext=paredes.filter(w=>w.clase==='exterior');
 if(ext.length&&ext.length!==paredes.length)return {ok:false,razon:'Un diseño no mezcla paredes de afuera con paredes de adentro.'};
 if(!ext.length){if(paredes.length>1)return {ok:false,razon:'Adentro, un diseño es una sola pared.'};return {ok:true,privado:true};}
 const a=ext[0];if(ext.some(w=>w.lote!==a.lote||w.codigo!==a.codigo))return {ok:false,razon:'Las paredes de un diseño son de la misma fachada.'};
 return {ok:true,privado:false};}

// EL LIENZO DE UN DISEÑO: el rectángulo de píxeles que cubre sus paredes. bp: el plano; paredes: las del diseño (validadas).
// Devuelve {cols, rows, px, muro (la fachada entera, o la pared de adentro), u0, y0 (dónde empieza el lienzo en ese muro: desde su borde
// izquierdo mirándolo y desde su pie, en m), mascara (1: se pinta), partes: [{numero, h, c0, f0, cols, rows}]} —c0, f0: dónde cae cada
// pared en el lienzo, de izquierda a derecha y de arriba abajo—.
export function lienzoDeDiseno(bp,paredes){
 if(paredes.length===1&&paredes[0].clase!=='exterior'){const w=paredes[0],L=lienzoDe(w);return {cols:L.cols,rows:L.rows,px:L.px,muro:w,u0:L.du,y0:L.dy,mascara:mascaraDe(w),partes:[{numero:w.numero,h:huellaDePared(w),c0:0,f0:0,cols:L.cols,rows:L.rows}]};}
 const L=bp.lots.find(l=>l.id===paredes[0].lote),F=muroExterior(L,paredes[0].codigo),Z=lienzoDe(F),cajas=paredes.map(w=>({w,B:cajaDe(F,Z,w)}));
 const c0=Math.min(...cajas.map(o=>o.B.c0)),c1=Math.max(...cajas.map(o=>o.B.c1)),f0=Math.min(...cajas.map(o=>o.B.f0)),f1=Math.max(...cajas.map(o=>o.B.f1)),cols=c1-c0,rows=f1-f0,M=new Uint8Array(cols*rows);
 const partes=cajas.map(({w,B})=>{const m=mascaraDe(w),pc=B.c1-B.c0,pr=B.f1-B.f0;for(let f=0;f<pr;f++)for(let c=0;c<pc;c++)if(m[f*pc+c])M[(B.f0-f0+f)*cols+(B.c0-c0+c)]=1;return {numero:w.numero,h:huellaDePared(w),c0:B.c0-c0,f0:B.f0-f0,cols:pc,rows:pr};});
 return {cols,rows,px:Z.px,muro:F,u0:Z.du+c0*Z.px,y0:Z.dy+(Z.rows-f1)*Z.px,mascara:M,partes};}
// Lo pintado en el lienzo del diseño (g: {cols, rows, d}), partido por pared y listo para guardar: {numero: {h, cols, rows, t}}.
// Lo que cae fuera de lo pintable no se lleva.
export function partirDiseno(Z,g){const out={};for(const p of Z.partes){const q=vacio(p.cols,p.rows);for(let f=0;f<p.rows;f++)for(let c=0;c<p.cols;c++){const i=(p.f0+f)*Z.cols+p.c0+c;if(Z.mascara[i])q.d[f*p.cols+c]=g.d[i];}
  out[p.numero]={h:p.h,cols:p.cols,rows:p.rows,t:aTexto(q)};}return out;}
// Y al revés: lo guardado de cada pared, armado en el lienzo del diseño.
export function componerDiseno(Z,guardados){const g=vacio(Z.cols,Z.rows);for(const p of Z.partes){const s=guardados?.[p.numero];if(!s?.t||s.cols!==p.cols||s.rows!==p.rows)continue;const q=deTexto(s.t,p.cols,p.rows);if(!q)continue;
  for(let f=0;f<p.rows;f++)g.d.set(q.d.subarray(f*p.cols,(f+1)*p.cols),(p.f0+f)*Z.cols+p.c0);}return g;}

// Lo que dice el letrero de una pared sobre su diseño: título, autor, votos, protección o quién la está usando.
export function estadoDePared(numero,{disenos=[],reservas={}}={},ahora=new Date(),usuario=null){const r=reservas[numero];
 const d=disenos.find(d=>d.paredes?.includes(numero));const hasta=d?protegidoHasta(d):null;
 return {diseno:d||null,reservadaPor:r&&Date.parse(r.vence)>ahora&&r.usuario!==usuario?r.usuario:null,mia:!!(r&&r.usuario===usuario&&Date.parse(r.vence)>ahora),protegidoHasta:hasta&&hasta>ahora?hasta:null,libre:!(r&&Date.parse(r.vence)>ahora&&r.usuario!==usuario)&&!(hasta&&hasta>ahora&&d.autor!==usuario)};}
