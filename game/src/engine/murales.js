// LOS MURALES: QUIÉN PINTA QUÉ, CUÁNTO DURA Y LOS VOTOS (2026-11-24, Miguel: «no sé cómo resolver el tema de que otros pinten sobre
// algo que alguien está tratando de pintar… me gustaría poder agrupar grillas para definir todo un diseño, y que la gente pueda dar
// like y guardar la cantidad de likes o dislikes»; decidió: «las fachadas no pertenecen a los dueños del apartamento: público», y
// «los 7 días con votos»). Puro: lo usan el servidor (servidor/pintura.mjs, que manda) y el juego (para mostrarlo).
//
//   · UN DISEÑO es un grupo de paredes que se pinta como UN lienzo: paredes de un mismo edificio —de varios pisos, varios tramos y, desde el
//     2026-11-24, varias fachadas: dobla la esquina— (lienzoDeDiseno las junta en el rectángulo que las cubre, o en el edificio desarmado; las ventanas, las puertas, la placa y lo que
//     no es del diseño quedan como huecos), o una pared de adentro. Se guarda partido por pared, como siempre.
//   · DE QUIÉN: toda pared de AFUERA es pública —se reserva para pintarla, se pinta en un borrador que nadie más ve y se publica de
//     una vez—; una de ADENTRO es de quien vive ahí, sin reserva ni protección. (La compra de un departamento todavía vive sólo en el
//     navegador: el servidor no puede comprobar al dueño; por ahora no lo exige.)
//   · LA PROTECCIÓN: lo publicado afuera no se puede pintar encima durante PROTECCION.dias; cada like neto —likes menos dislikes— le
//     suma PROTECCION.porLike horas, hasta PROTECCION.max días; si los dislikes le ganan por PROTECCION.libera.neto con al menos
//     PROTECCION.libera.votos votos, queda libre ya.
//   · LOS VOTOS: uno por persona y por diseño publicado —+1 o −1, se cambia o se quita—; quien lo pintó no vota el suyo.
import {muroExterior,cajaDe,fachadaPintable,tramosDe,componerFachada,paredesDeFachada,tapadaPor,dePenthouse} from './muros.js';
import {lienzoDe,mascaraDe,vacio,aTexto,deTexto,huellaDePared,GRAFITI,paletaDeTexto,PALETA_MAX,compactar} from './grafiti.js';
import {paredesDeCasa,desplegarParedes} from './casas-muros.js';
import {paredesPintables} from './muros.js';

export const PROTECCION={dias:7,porLike:12,max:30,libera:{neto:-5,votos:5}};
export const RESERVA={minutos:30};
export const DISENO={paredes:128,titulo:60};// (128 y no 64 —2026-11-28—: un edificio entero se pinta de una vez, sin elegir paredes; el más grande de la ciudad 1 tiene 92)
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
 // (adentro —2026-11-24, Miguel: «sí, el interior»—: paredes de UN departamento, del mismo piso; sin departamento, de un solo cuarto)
 if(!ext.length){const a=paredes[0],mismo=w=>w.lote===a.lote&&w.nivel===a.nivel&&(a.unidad!=null?w.unidad===a.unidad:w.cuarto===a.cuarto);if(!paredes.every(mismo))return {ok:false,razon:'Adentro, un diseño junta paredes de un mismo departamento.'};return {ok:true,privado:true};}
 /* (2026-11-24, Miguel: «sí, permite doblar la esquina»: las paredes de un diseño son de un mismo edificio, de cualquiera de sus fachadas —el
    lienzo es el edificio desarmado, lienzoDesplegado—; antes, de una sola fachada) */
 const a=ext[0];if(ext.some(w=>w.lote!==a.lote))return {ok:false,razon:'Las paredes de un diseño son de un mismo edificio.'};
 return {ok:true,privado:false};}

// EL LIENZO DE UN DISEÑO: el rectángulo de píxeles que cubre sus paredes. bp: el plano; paredes: las del diseño (validadas).
// Devuelve {cols, rows, px, muro (la fachada entera, o la pared de adentro), u0, y0 (dónde empieza el lienzo en ese muro: desde su borde
// izquierdo mirándolo y desde su pie, en m), mascara (1: se pinta), partes: [{numero, h, c0, f0, cols, rows}]} —c0, f0: dónde cae cada
// pared en el lienzo, de izquierda a derecha y de arriba abajo—.
export function lienzoDeDiseno(bp,paredes){
 if(paredes[0].casa!=null)return desplegarParedes(paredesDeCasa(bp.isla.casas[paredes[0].casa],paredes[0].casa),paredes);/* (una casa del monte: desarmada —engine/casas-muros.js—) */
 if(paredes[0].clase==='interior'&&paredes.length>1)return lienzoDesplegado(bp,paredes);
 if(paredes[0].clase==='exterior'&&new Set(paredes.map(w=>w.codigo)).size>1)return lienzoDesplegado(bp,paredes);/* (de varias fachadas: el edificio desarmado) */
 if(paredes.length===1&&paredes[0].clase!=='exterior'){const w=paredes[0],L=lienzoDe(w);return {cols:L.cols,rows:L.rows,px:L.px,muro:w,u0:L.du,y0:L.dy,mascara:mascaraDe(w),partes:[{numero:w.numero,h:huellaDePared(w),c0:0,f0:0,cols:L.cols,rows:L.rows}]};}
 const L=bp.lots.find(l=>l.id===paredes[0].lote),F=muroExterior(L,paredes[0].codigo),Z=lienzoDe(F),cajas=paredes.map(w=>({w,B:cajaDe(F,Z,w)}));
 const c0=Math.min(...cajas.map(o=>o.B.c0)),c1=Math.max(...cajas.map(o=>o.B.c1)),f0=Math.min(...cajas.map(o=>o.B.f0)),f1=Math.max(...cajas.map(o=>o.B.f1)),cols=c1-c0,rows=f1-f0,M=new Uint8Array(cols*rows);
 const partes=cajas.map(({w,B})=>{const m=mascaraDe(w),pc=B.c1-B.c0,pr=B.f1-B.f0;for(let f=0;f<pr;f++)for(let c=0;c<pc;c++)if(m[f*pc+c])M[(B.f0-f0+f)*cols+(B.c0-c0+c)]=1;return {numero:w.numero,h:huellaDePared(w),c0:B.c0-c0,f0:B.f0-f0,cols:pc,rows:pr};});
 return {cols,rows,px:Z.px,muro:F,u0:Z.du+c0*Z.px,y0:Z.dy+(Z.rows-f1)*Z.px,mascara:M,partes};}
// EL EDIFICIO DESARMADO (2026-11-24, Miguel: «al pasar al modo edición, que sea como cuando uno desarma una caja: todas las fachadas en
// el plano, con las secciones que va a editar y las que no puede editar»). Las fachadas del edificio, una al lado de la otra en el orden
// en que se las ve al rodearlo —el borde derecho de cada una sigue con el izquierdo de la siguiente: norte, oeste, sur, este—, con
// DESPLIEGUE.separa píxeles entre una y otra y apoyadas abajo. Es el mismo lienzo de un diseño —cols, rows, mascara (lo que se puede
// pintar: sólo lo elegido), partes—, con lo de alrededor: contexto (por píxel: 0 nada, 1 hueco —ventana, puerta, zócalo, lo que no se
// pinta—, 2 pared de otro, 3 lo elegido, 4 tapada por un vecino), tapadas [{c0, f0, cols, rows}], fondo (lo publicado de cada píxel, para verlo atenuado) y caras [{codigo, nombre, c0, cols, f0,
// rows}]. bp: el plano; paredes: las elegidas (de una fachada, validadas); pintado: lo publicado {numero: {cols, rows, t}}.
export const DESPLIEGUE={separa:8};
const NOMBRE_LADO={N:'norte',S:'sur',E:'este',W:'oeste'};
export function lienzoDesplegado(bp,paredes,pintado={},extra=[]){/* (extra: más paredes —las de las divisiones, engine/divisiones.js—) */
 if(paredes[0].casa!=null){const a=paredes[0];return desplegarParedes(paredesDeCasa(bp.isla.casas[a.casa],a.casa).filter(w=>w.clase===a.clase&&(a.clase==='exterior'||w.nivel===a.nivel)),paredes,pintado);}/* (afuera, la casa entera; adentro, ese piso —2026-11-27—) */
 // (adentro: el departamento desarmado —todas sus paredes pintables, en el orden en que se ven al girar adentro—)
 if(paredes[0].clase==='interior'){const a=paredes[0],L=bp.lots.find(l=>l.id===a.lote),todas=paredesPintables(bp,L).filter(w=>w.clase==='interior'&&w.nivel===a.nivel&&(a.unidad!=null?w.unidad===a.unidad:w.cuarto===a.cuarto));return desplegarParedes([...todas,...extra.filter(w=>w.clase==='interior'&&w.lote===a.lote&&w.nivel===a.nivel&&w.unidad===a.unidad&&!todas.some(t=>t.numero===w.numero))],paredes,pintado);}const L=bp.lots.find(l=>l.id===paredes[0].lote),elegidas=new Set(paredes.map(w=>w.numero));
 const cx=(L.rect?.x??0)+(L.rect?.w??0)/2,cz=(L.rect?.y??0)+(L.rect?.h??0)/2;
 const caras=tramosDe(L).map(t=>{const F=fachadaPintable(bp,L,t.codigo),Z=lienzoDe(F),a=Math.atan2(F.c.x-cx,-(F.c.z-cz))*180/Math.PI;return {t,F,Z,orden:((-a)%360+360)%360};}).sort((a,b)=>a.orden-b.orden);
 const S=DESPLIEGUE.separa,rows=Math.max(...caras.map(c=>c.Z.rows)),cols=caras.reduce((n,c)=>n+c.Z.cols,0)+S*(caras.length-1);
 const mascara=new Uint8Array(cols*rows),contexto=new Uint8Array(cols*rows),fondo=new Uint8Array(cols*rows),partes=[],salida=[],tapadas=[],penthouse=[];let x=0;
 for(const c of caras){const {F,Z}=c,f0=rows-Z.rows,M=mascaraDe(F),g=componerFachada(L,c.t.codigo,pintado);
  for(let f=0;f<Z.rows;f++)for(let k=0;k<Z.cols;k++){const i=(f0+f)*cols+x+k,j=f*Z.cols+k;contexto[i]=M[j]?2:1;if(g?.d[j])fondo[i]=g.d[j];}
  // (lo que tapa un vecino: contexto 4 —el editor lo muestra en rojo: «ahí no se puede pintar»—)
  for(const w of paredesDeFachada(L,c.t.codigo)){const tapa=!!tapadaPor(bp,L,w),ph=!tapa&&dePenthouse(L,w);if(!tapa&&!ph)continue;const B=cajaDe(F,Z,w),v=tapa?4:5;for(let f=B.f0;f<B.f1;f++)for(let k=B.c0;k<B.c1;k++)contexto[(f0+f)*cols+x+k]=v;
   (tapa?tapadas:penthouse).push({c0:x+B.c0,f0:f0+B.f0,cols:B.c1-B.c0,rows:B.f1-B.f0});}/* (5: del penthouse —su fachada no se pinta—) */
  for(const w of F.paredes.filter(w=>elegidas.has(w.numero))){const B=cajaDe(F,Z,w),m=mascaraDe(w),pc=B.c1-B.c0,pr=B.f1-B.f0;
   for(let f=0;f<pr;f++)for(let k=0;k<pc;k++)if(m[f*pc+k]){const i=(f0+B.f0+f)*cols+x+B.c0+k;mascara[i]=1;contexto[i]=3;}
   partes.push({numero:w.numero,h:huellaDePared(w),c0:x+B.c0,f0:f0+B.f0,cols:pc,rows:pr});}
  salida.push({codigo:c.t.codigo,nombre:`Fachada ${NOMBRE_LADO[c.t.lado]||c.t.lado}${c.t.recta?' '+(c.t.recta+1):''}`,c0:x,cols:Z.cols,f0,rows:Z.rows});x+=Z.cols+S;}
 return {cols,rows,px:GRAFITI.px,mascara,partes,contexto,fondo,caras:salida,tapadas,penthouse};}

// Lo pintado en el lienzo del diseño (g: {cols, rows, d}), partido por pared y listo para guardar: {numero: {h, cols, rows, t}}.
// Lo que cae fuera de lo pintable no se lleva.
export function partirDiseno(Z,g,pal=null){/* (pal: la paleta del mural —va con cada pared: engine/grafiti.js aTexto—) */const out={},C0=Z.cols,M=Z.mascara,G=g.d;for(const p of Z.partes){const q=vacio(p.cols,p.rows),Q=q.d,pc=p.cols,pr=p.rows,pf=p.f0,pk=p.c0;/* (en locales: el lazo corre por cada píxel) */for(let f=0;f<pr;f++){const b=(pf+f)*C0+pk,o=f*pc;for(let c=0;c<pc;c++)if(M[b+c])Q[o+c]=G[b+c];}
  const C=compactar(q,pal);/* (cada pared, sólo con los colores que usa: engine/grafiti.js compactar) */out[p.numero]={h:p.h,cols:p.cols,rows:p.rows,t:aTexto(C.g,C.pal)};}return out;}
// LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta»): lo guardado de cada pared, armado en el lienzo, con UNA
// paleta para todo el mural —la de partida (la mía, o la de los grafitis), más los colores que traigan las paredes y no estén; si ya no caben
// (PALETA_MAX), el más parecido—. → {g, pal}. Cada pared puede venir con su paleta propia o con la de siempre.
const rgbHex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
export function componerConPaleta(Z,guardados,base=GRAFITI.paleta){const pal=[null,...(base||GRAFITI.paleta).slice(1,PALETA_MAX)],donde=new Map(pal.map((h,i)=>[h&&h.toLowerCase(),i]).filter(([h])=>h)),g=vacio(Z.cols,Z.rows);
 const indice=h=>{h=h.toLowerCase();let i=donde.get(h);if(i!=null)return i;if(pal.length<PALETA_MAX){pal.push(h);donde.set(h,pal.length-1);return pal.length-1;}
  const c=rgbHex(h);let m=1,md=Infinity;for(let k=1;k<pal.length;k++){const q=rgbHex(pal[k]),d=(c[0]-q[0])**2+(c[1]-q[1])**2+(c[2]-q[2])**2;if(d<md){md=d;m=k;}}donde.set(h,m);return m;};
 for(const p of Z.partes){const s=guardados?.[p.numero];if(!s?.t||s.cols!==p.cols||s.rows!==p.rows)continue;const q=deTexto(s.t,p.cols,p.rows);if(!q)continue;const wp=paletaDeTexto(s.t),mapa=new Map();
  for(let f=0;f<p.rows;f++)for(let c=0;c<p.cols;c++){const v=q.d[f*p.cols+c];if(!v||!wp[v])continue;let k=mapa.get(v);if(k==null)mapa.set(v,k=indice(wp[v]));g.d[(p.f0+f)*Z.cols+p.c0+c]=k;}}
 return {g,pal};}
// Y al revés: lo guardado de cada pared, armado en el lienzo del diseño (con los números tal cual: sin mirar paletas —componerConPaleta—).
export function componerDiseno(Z,guardados){const g=vacio(Z.cols,Z.rows);for(const p of Z.partes){const s=guardados?.[p.numero];if(!s?.t||s.cols!==p.cols||s.rows!==p.rows)continue;const q=deTexto(s.t,p.cols,p.rows);if(!q)continue;
  for(let f=0;f<p.rows;f++)g.d.set(q.d.subarray(f*p.cols,(f+1)*p.cols),(p.f0+f)*Z.cols+p.c0);}return g;}

// Lo que dice el letrero de una pared sobre su diseño: título, autor, votos, protección o quién la está usando.
export function estadoDePared(numero,{disenos=[],reservas={}}={},ahora=new Date(),usuario=null){const r=reservas[numero];
 const d=disenos.find(d=>d.paredes?.includes(numero));const hasta=d?protegidoHasta(d):null;
 return {diseno:d||null,reservadaPor:r&&Date.parse(r.vence)>ahora&&r.usuario!==usuario?r.usuario:null,mia:!!(r&&r.usuario===usuario&&Date.parse(r.vence)>ahora),protegidoHasta:hasta&&hasta>ahora?hasta:null,libre:!(r&&Date.parse(r.vence)>ahora&&r.usuario!==usuario)&&!(hasta&&hasta>ahora&&d.autor!==usuario)};}
