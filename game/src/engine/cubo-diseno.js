// EL DISEÑO DEL CUBO (2026-12-05, Miguel: «sí, el editor» —para que cada jugador personalice su cubo sin sumar polígonos; plan revisado con
// Neon, mejoras-3d/cubo.md—). Puro, sin three: lo usan el juego (lib/cubo3d.js, el editor, la presencia) y el servidor (servidor/pintura.mjs,
// que lo valida y lo guarda).
// Un diseño es el color base y una grilla de DISENO.ancho × DISENO.alto índices de la paleta de los grafitis (engine/grafiti.js GRAFITI.paleta),
// las seis caras de DISENO.cara px puestas de a 3 × 2 (DISENO.CARAS). El índice 0 es «el color base»: el del nombre del jugador, o el que
// elija (base, 1… de la paleta). Viaja y se guarda como texto: «base.RLE» (el RLE de grafiti.js aTexto) —de 100 a 600 bytes—.
import {GRAFITI,vacio,aTexto,deTexto} from './grafiti.js';

export const DISENO={ancho:48,alto:32,cara:16,maxTexto:4096};
// En qué casilla de la grilla va cada cara, en el orden de las caras de BoxGeometry (+x, −x, +y, −y, +z, −z). +z es el frente —hacia donde
// camina—; −z, la espalda; +y, la tapa. (fila 0 arriba)
export const CARAS=[{n:'derecha',c:0,f:0},{n:'izquierda',c:1,f:0},{n:'tapa',c:2,f:0},{n:'base',c:0,f:1},{n:'frente',c:1,f:1},{n:'espalda',c:2,f:1}];
export const CARA={derecha:0,izquierda:1,tapa:2,base:3,frente:4,espalda:5};

export const nuevoDiseno=()=>({base:0,g:vacio(DISENO.ancho,DISENO.alto)});
export const copiaDe=D=>({base:D.base,g:{cols:D.g.cols,rows:D.g.rows,d:D.g.d.slice()}});
// (el índice de la grilla del píxel (x, y) de la cara c: x de izquierda a derecha y y de arriba abajo, mirándola de afuera)
export const indiceDe=(c,x,y)=>{const K=CARAS[c],C=DISENO.cara;return (K.f*C+y)*DISENO.ancho+K.c*C+x;};
export const colorDe=(D,c,x,y)=>D.g.d[indiceDe(c,x,y)];
// pintar un píxel; con espejo, también el de enfrente en la misma cara (la simetría de izquierda a derecha)
export function pinta(D,c,x,y,color,espejo=false){const C=DISENO.cara;if(c<0||c>5||x<0||y<0||x>=C||y>=C||!(Number.isInteger(color)&&color>=0&&color<GRAFITI.paleta.length))return false;
 D.g.d[indiceDe(c,x,y)]=color;if(espejo)D.g.d[indiceDe(c,C-1-x,y)]=color;return true;}
export function llena(D,c,color){const C=DISENO.cara;for(let y=0;y<C;y++)for(let x=0;x<C;x++)D.g.d[indiceDe(c,x,y)]=color;}
export function rect(D,c,x0,y0,w,h,color){for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)pinta(D,c,x,y,color);}
export function copiarCara(D,de,a){const C=DISENO.cara;for(let y=0;y<C;y++)for(let x=0;x<C;x++)D.g.d[indiceDe(a,x,y)]=D.g.d[indiceDe(de,x,y)];}
export const pintados=D=>{let n=0;for(const v of D.g.d)if(v)n++;return n;};

// LOS PATRONES: el cubo entero con el color base (0) y uno de acento, en cuatro costados; la tapa y la base, enteras de uno de los dos
// (mitad y franja: acento la tapa; rayas y damero: base). Pisan lo que había: van primero, y la cara y las estampas encima.
export const PATRONES=['liso','mitad','rayas','franjas','franja','damero'];
export function patron(D,tipo,acento){const C=DISENO.cara,lados=[CARA.derecha,CARA.izquierda,CARA.frente,CARA.espalda];
 const f={liso:()=>0,mitad:(x)=>x<C/2?acento:0,rayas:(x)=>(x>>1)%2?acento:0,franjas:(x,y)=>(y>>1)%2?acento:0,franja:(x,y)=>y>=6&&y<9?acento:0,damero:(x,y)=>((x>>2)+(y>>2))%2?acento:0}[tipo];if(!f)return false;
 for(const c of lados)for(let y=0;y<C;y++)for(let x=0;x<C;x++)D.g.d[indiceDe(c,x,y)]=f(x,y);
 const tapa=tipo==='mitad'||tipo==='franja'?acento:0;llena(D,CARA.tapa,tapa);llena(D,CARA.base,0);return true;}

// LAS ESTAMPAS: caras, accesorios y números ya dibujados, que se pintan encima (quedan en los píxeles: se retocan con el pincel).
const dib=(D,c,filas,color,x0=0,y0=0)=>filas.forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='#')pinta(D,c,x0+x,y0+y,color);}));
const DIGITOS={0:['###','#.#','#.#','#.#','###'],1:['.#.','##.','.#.','.#.','###'],2:['###','..#','###','#..','###'],3:['###','..#','.##','..#','###'],4:['#.#','#.#','###','..#','..#'],
 5:['###','#..','###','..#','###'],6:['###','#..','###','#.#','###'],7:['###','..#','.#.','.#.','.#.'],8:['###','#.#','###','#.#','###'],9:['###','#.#','###','..#','###']};
// (un dígito en grande: cada píxel del dibujo, k × k)
const digito=(D,c,n,x0,y0,color,k=2)=>DIGITOS[n].forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='#')rect(D,c,x0+x*k,y0+y*k,k,k,color);}));
export const ESTAMPAS={
 ojos:{nombre:'Ojos y boca',cara:'frente',pinta:(D,col)=>{rect(D,CARA.frente,4,5,2,3,col);rect(D,CARA.frente,10,5,2,3,col);rect(D,CARA.frente,5,11,6,1,col);}},
 sonrisa:{nombre:'Sonrisa',cara:'frente',pinta:(D,col)=>{rect(D,CARA.frente,4,5,2,3,col);rect(D,CARA.frente,10,5,2,3,col);dib(D,CARA.frente,['#........#','.#......#.','..######..'],col,3,10);}},
 gafas:{nombre:'Gafas',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,['#####..#####','#...####...#','#...#..#...#','#####..#####'],col,2,5);}},
 bigote:{nombre:'Bigote',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,['.##....##.','##########','#..####..#'],col,3,10);}},
 mejillas:{nombre:'Mejillas',cara:'frente',pinta:(D,col)=>{rect(D,CARA.frente,2,9,3,2,col);rect(D,CARA.frente,11,9,3,2,col);}},
 gorra:{nombre:'Gorra',cara:'tapa',pinta:(D,col)=>{llena(D,CARA.tapa,col);for(const c of [CARA.derecha,CARA.izquierda,CARA.frente,CARA.espalda])rect(D,c,0,0,16,3,col);}},
 bufanda:{nombre:'Bufanda',cara:'todos',pinta:(D,col)=>{for(const c of [CARA.derecha,CARA.izquierda,CARA.frente,CARA.espalda])rect(D,c,0,13,16,2,col);rect(D,CARA.frente,11,15,2,1,col);}},
 corazon:{nombre:'Corazón',cara:'espalda',pinta:(D,col)=>{['.##.##.','#######','#######','.#####.','..###..','...#...'].forEach((r,y)=>[...r].forEach((b,x)=>{if(b==='#')rect(D,CARA.espalda,1+x*2,2+y*2,2,2,col);}));}},
 numero:{nombre:'Número',cara:'espalda',pinta:(D,col,n=10)=>{const s=String(Math.max(0,Math.min(99,n|0)));if(s.length===1)digito(D,CARA.espalda,+s,5,3,col);else{digito(D,CARA.espalda,+s[0],1,3,col);digito(D,CARA.espalda,+s[1],9,3,col);}}}};
export function estampar(D,tipo,color,extra){const E=ESTAMPAS[tipo];if(!E||!(Number.isInteger(color)&&color>0&&color<GRAFITI.paleta.length))return false;E.pinta(D,color,extra);return true;}

// El de fábrica, como diseño: todo del color base, con ojos y boca en el negro de la paleta (el editor arranca de acá).
export function disenoDeFabrica(){const D=nuevoDiseno();estampar(D,'ojos',1);return D;}

// TEXTO: «base.RLE»
export const aTextoDiseno=D=>`${D.base|0}~${aTexto(D.g)}`;
export function deTextoDiseno(t){const s=String(t||''),i=s.indexOf('~');if(i<1)return null;const base=+s.slice(0,i);if(!Number.isInteger(base)||base<0||base>=GRAFITI.paleta.length)return null;
 const g=deTexto(s.slice(i+1),DISENO.ancho,DISENO.alto);return g?{base,g}:null;}
// ¿se puede guardar este texto? (el servidor lo pregunta antes de guardarlo)
export function validarDiseno(t){if(typeof t!=='string')return {ok:false,razon:'Falta el diseño.'};if(t.length>DISENO.maxTexto)return {ok:false,razon:'El diseño es demasiado largo.'};
 const D=deTextoDiseno(t);if(!D)return {ok:false,razon:'El diseño no se entiende.'};for(const v of D.g.d)if(v>=GRAFITI.paleta.length)return {ok:false,razon:'Un color del diseño no está en la paleta.'};
 return {ok:true,D};}

// LOS PÍXELES (RGBA, la fila 0 ABAJO como una DataTexture de three): el 0 es el color base —el elegido o, si es 0, `colorNombre` ('#rrggbb')—
const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
export function aRGBA(D,colorNombre){const W=DISENO.ancho,H=DISENO.alto,out=new Uint8Array(W*H*4),P=GRAFITI.paleta.map(c=>c?rgb(c):null),base=rgb(D.base?GRAFITI.paleta[D.base]:colorNombre);
 for(let f=0;f<H;f++)for(let x=0;x<W;x++){const v=D.g.d[f*W+x],c=v?P[v]:base,i=((H-1-f)*W+x)*4;out[i]=c[0];out[i+1]=c[1];out[i+2]=c[2];out[i+3]=255;}return out;}
