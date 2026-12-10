// EL DISEÑO DEL CUBO (2026-12-05, Miguel: «sí, el editor» —para que cada jugador personalice su cubo sin sumar polígonos; plan revisado con
// Neon, mejoras-3d/cubo.md—). Puro, sin three: lo usan el juego (lib/cubo3d.js, el editor, la presencia) y el servidor (servidor/pintura.mjs,
// que lo valida y lo guarda).
// Un diseño es el color base y una grilla de DISENO.ancho × DISENO.alto índices de la paleta de los grafitis (engine/grafiti.js GRAFITI.paleta),
// las seis caras puestas en un lienzo (CARAS). El índice 0 es «el color base»: el del nombre del jugador, o el que elija (base, 1… de la
// paleta). Viaja y se guarda como texto: «base~B64~RLE» (el RLE de grafiti.js aTexto) —de 1 a 25 KB—.
// EL BLOQUE ALTO (2026-12-05, Miguel: «bloque alto» —el personaje es casi sólo cabeza y ropa, sin brazos ni piernas; validado con vistas 3D
// de Nano Banana 2—): base cuadrada y el doble de alto. Los cuatro lados son de DISENO.cara × DISENO.lado px —la mitad de arriba es la
// cabeza, la de abajo la ropa—; la tapa y la base, de DISENO.cara × DISENO.cara. En el lienzo: los cuatro lados en fila (derecha,
// izquierda, frente, espalda) y en la última columna la tapa sobre la base.
// LA PALETA PROPIA (2026-12-05, Miguel: caras premium en estilo E —la textura pixel art llena todo el frente—): un diseño puede traer sus
// colores (D.pal: [null, '#rrggbb'…], hasta 32 lugares como la de los grafitis, porque el RLE guarda un dígito de base 32). Los índices
// de la grilla son entonces de ESA paleta; el 0 sigue siendo el color base. Con la de los grafitis, los naranjas y marrones de un gato o
// un león caían en el mismo color y se borraban los rasgos. Texto: «base~32~RLE~rrggbb,rrggbb…».
import {GRAFITI,vacio,aTexto,deTexto} from './grafiti.js';

// (maxTexto: el peor caso del RLE en 320 × 128 —un color distinto en cada píxel— son 123 KB; con 128 KB todo lo que se puede pintar se guarda.
// 64 px por cara desde el 2026-12-05 —Miguel: «64 por 64 o 120 por 120, como consideres»—: Nano Banana 2 dibuja unos 32 a 34 píxeles por
// casilla, y a 64 cada píxel del dibujo cae entero en 2 × 2 de la cara, sin retocarlo; a 120 no hay más detalle que leer y el atlas cuesta
// 3,5 veces más. Antes cubos de 32 y de 16: los diseños de entonces se leen agrandados y van a la cabeza —deTextoDiseno—.
// U: el lado de una «unidad» de dibujo —las estampas y los patrones están dibujados en 32 unidades por cara y se agrandan—)
export const DISENO={ancho:320,alto:128,cara:64,lado:128,maxTexto:131072};
const U=DISENO.cara/32;
// Dónde va cada cara en el lienzo (x, y: su esquina de arriba a la izquierda; w × h: su tamaño, en px), en el orden de las caras de
// BoxGeometry (+x, −x, +y, −y, +z, −z). +z es el frente —hacia donde camina—; −z, la espalda; +y, la tapa. (fila 0 arriba)
const C_=DISENO.cara,L_=DISENO.lado;
export const CARAS=[{n:'derecha',x:0,y:0,w:C_,h:L_},{n:'izquierda',x:C_,y:0,w:C_,h:L_},{n:'tapa',x:4*C_,y:0,w:C_,h:C_},{n:'base',x:4*C_,y:C_,w:C_,h:C_},
 {n:'frente',x:2*C_,y:0,w:C_,h:L_},{n:'espalda',x:3*C_,y:0,w:C_,h:L_}];
export const LADOS=[0,1,4,5];// (los cuatro lados altos: derecha, izquierda, frente, espalda)
// (la cabeza: los primeros DISENO.cara px de arriba de cada lado; la ropa, de ahí para abajo)
export const CUELLO=DISENO.cara;
export const CARA={derecha:0,izquierda:1,tapa:2,base:3,frente:4,espalda:5};

export const nuevoDiseno=()=>({base:0,g:vacio(DISENO.ancho,DISENO.alto)});
export const copiaDe=D=>({base:D.base,g:{cols:D.g.cols,rows:D.g.rows,d:D.g.d.slice()},...(D.pal?{pal:D.pal.slice()}:{})});
// la paleta de un diseño: la suya, si trae, o la de los grafitis
export const paletaDe=D=>D?.pal||GRAFITI.paleta;
// (para pintar encima de un diseño con paleta propia —un personaje armado—: se le suman los colores de los grafitis que no tiene, hasta
// llenar los 31; los índices que ya tenía no cambian. Sin paleta propia ya tiene los de los grafitis)
export function ampliarPaleta(D){if(!D.pal)return D;const ya=new Set(D.pal.slice(1).map(h=>h.toLowerCase()));
 for(const h of GRAFITI.paleta.slice(1)){if(D.pal.length>=GRAFITI.paleta.length)break;if(!ya.has(h)){D.pal.push(h);ya.add(h);}}return D;}
const colorValido=(D,color)=>Number.isInteger(color)&&color>=0&&color<paletaDe(D).length;
// (el índice de la grilla del píxel (x, y) de la cara c: x de izquierda a derecha y y de arriba abajo, mirándola de afuera)
export const indiceDe=(c,x,y)=>{const K=CARAS[c];return (K.y+y)*DISENO.ancho+K.x+x;};
export const colorDe=(D,c,x,y)=>D.g.d[indiceDe(c,x,y)];
// pintar un píxel; con espejo, también el de enfrente en la misma cara (la simetría de izquierda a derecha)
export function pinta(D,c,x,y,color,espejo=false){const K=CARAS[c];if(!K||x<0||y<0||x>=K.w||y>=K.h||!colorValido(D,color))return false;
 D.g.d[indiceDe(c,x,y)]=color;if(espejo)D.g.d[indiceDe(c,K.w-1-x,y)]=color;return true;}
export const GROSORES=[1,2,4,8];
// pintar un pincel cuadrado de g × g píxeles (1, 2, 4 u 8), recortado a la cara c (pinta descarta lo que cae fuera)
export function pintaBrocha(D,c,x,y,color,grosor=1,espejo=false){const s=GROSORES.includes(grosor)?grosor:1,o=(s-1)>>1;let ok=false;
 for(let dy=0;dy<s;dy++)for(let dx=0;dx<s;dx++)if(pinta(D,c,x-o+dx,y-o+dy,color,espejo))ok=true;return ok;}
// trazo continuo de (x0, y0) a (x1, y1) dentro de la cara c (Bresenham): los puntos fuera de [0, cara) se saltan para no cruzar caras
export function trazo(D,c,x0,y0,x1,y1,color,grosor=1,espejo=false){const K=CARAS[c];if(!K)return false;
 let ax=Math.round(x0),ay=Math.round(y0),bx=Math.round(x1),by=Math.round(y1),ok=false;
 const dx=Math.abs(bx-ax),dy=Math.abs(by-ay),sx=ax<bx?1:-1,sy=ay<by?1:-1;let err=dx-dy;
 for(let n=dx+dy+1;n>0;n--){if(ax>=0&&ay>=0&&ax<K.w&&ay<K.h&&pintaBrocha(D,c,ax,ay,color,grosor,espejo))ok=true;
  if(ax===bx&&ay===by)break;const e2=err*2;if(e2>-dy){err-=dy;ax+=sx;}if(e2<dx){err+=dx;ay+=sy;}}return ok;}
export function llena(D,c,color){const K=CARAS[c];for(let y=0;y<K.h;y++)for(let x=0;x<K.w;x++)D.g.d[indiceDe(c,x,y)]=color;}
export function rect(D,c,x0,y0,w,h,color){for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)pinta(D,c,x,y,color);}
// (lo mismo en unidades de dibujo: 32 por cara, cada una U × U píxeles)
const rectU=(D,c,x0,y0,w,h,color)=>rect(D,c,x0*U,y0*U,w*U,h*U,color);
export function copiarCara(D,de,a){const w=Math.min(CARAS[de].w,CARAS[a].w),h=Math.min(CARAS[de].h,CARAS[a].h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)D.g.d[indiceDe(a,x,y)]=D.g.d[indiceDe(de,x,y)];}
export const pintados=D=>{let n=0;for(const v of D.g.d)if(v)n++;return n;};

// LOS PATRONES: la ROPA —la mitad de abajo de los cuatro lados— con el color base (0) y uno de acento; la base, del color base. Pisan la ropa
// que había; la cabeza queda.
export const PATRONES=['liso','mitad','rayas','franjas','franja','damero'];
export function patron(D,tipo,acento){const C=DISENO.cara;
 // (x, y en unidades de dibujo: 0 … 31)
 const f={liso:()=>0,mitad:(x)=>x<16?acento:0,rayas:(x)=>(x>>2)%2?acento:0,franjas:(x,y)=>(y>>2)%2?acento:0,franja:(x,y)=>y>=12&&y<18?acento:0,damero:(x,y)=>((x>>3)+(y>>3))%2?acento:0}[tipo];if(!f)return false;
 for(const c of LADOS)for(let y=0;y<DISENO.lado-CUELLO;y++)for(let x=0;x<C;x++)D.g.d[indiceDe(c,x,CUELLO+y)]=f(Math.floor(x/U),Math.floor(y/U));
 llena(D,CARA.base,0);return true;}

// LAS ESTAMPAS: caras, accesorios y números ya dibujados, que se pintan encima (quedan en los píxeles: se retocan con el pincel).
// (dib: cada «#» es una unidad de dibujo —U × U píxeles—; x0, y0 en unidades)
const dib=(D,c,filas,color,x0=0,y0=0)=>filas.forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='#')rectU(D,c,x0+x,y0+y,1,1,color);}));
// Dígitos de camiseta 11 × 18 px (trazo de 3 px con esquinas biseladas para leerse en la espalda de lejos)
const DIGITOS={
 0:['..#######..','.#########.','###########','####...####','###.....###','###.....###','###.....###','###.....###','###.....###','###.....###','###.....###','###.....###','###.....###','###.....###','####...####','###########','.#########.','..#######..'],
 1:['....###....','...####....','..#####....','.######....','.##.###....','....###....','....###....','....###....','....###....','....###....','....###....','....###....','....###....','....###....','....###....','.#########.','.#########.','.#########.'],
 2:['..#######..','.#########.','###########','###.....###','###.....###','........###','.......####','......####.','.....####..','....####...','...####....','..####.....','.####......','####.......','###........','###########','###########','###########'],
 3:['..#######..','.#########.','###########','###.....###','........###','........###','.......####','....######.','....######.','.......####','........###','........###','........###','###.....###','###.....###','###########','.#########.','..#######..'],
 4:['......####.','.....#####.','....######.','...#######.','..####.###.','.####..###.','####...###.','###....###.','###....###.','###########','###########','###########','.......###.','.......###.','.......###.','.......###.','.......###.','.......###.'],
 5:['###########','###########','###########','###........','###........','###........','#########..','##########.','###########','........###','........###','........###','........###','###.....###','###.....###','###########','.#########.','..#######..'],
 6:['..#######..','.#########.','###########','###.....###','###........','###........','###........','##########.','###########','####....###','###.....###','###.....###','###.....###','###.....###','####...####','###########','.#########.','..#######..'],
 7:['###########','###########','###########','###.....###','........###','.......####','......####.','.....####..','.....###...','....####...','....###....','...####....','...###.....','...###.....','...###.....','...###.....','...###.....','...###.....'],
 8:['..#######..','.#########.','###########','###.....###','###.....###','###.....###','####...####','.#########.','.#########.','####...####','###.....###','###.....###','###.....###','###.....###','####...####','###########','.#########.','..#######..'],
 9:['..#######..','.#########.','###########','####...####','###.....###','###.....###','###.....###','###.....###','###....####','###########','.##########','........###','........###','........###','###.....###','###########','.#########.','..#######..']};
const OJO=['.###.','#.###','#####','#####','#####','.###.'];
const MEJILLA=['.####.','#.####','######','.####.'];
export const ESTAMPAS={
 ojos:{nombre:'Ojos y boca',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,OJO,col,7,9);dib(D,CARA.frente,OJO,col,20,9);dib(D,CARA.frente,['##########','.########.'],col,11,21);}},
 sonrisa:{nombre:'Sonrisa',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,OJO,col,7,9);dib(D,CARA.frente,OJO,col,20,9);
  dib(D,CARA.frente,['##............##','###..........###','.###........###.','..####....####..','...##########...','.....######.....'],col,8,19);}},
 gafas:{nombre:'Gafas',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,[
  '.....#########....#########.....','....###########..###########....','######.......######.......######','######.......######.......######',
  '....##.......##..##.......##....','....##.......##..##.......##....','....##.......##..##.......##....','....###.....###..###.....###....',
  '.....#########....#########.....','......#######......#######......'],col,0,7);}},
 bigote:{nombre:'Bigote',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,[
  '......####..####......','....##############....','.#.################.#.','##.#######..#######.##',
  '#########....#########','.######........######.','..###............###..'],col,5,18);}},
 mejillas:{nombre:'Mejillas',cara:'frente',pinta:(D,col)=>{dib(D,CARA.frente,MEJILLA,col,3,17);dib(D,CARA.frente,MEJILLA,col,23,17);}},
 gorra:{nombre:'Gorra',cara:'tapa',pinta:(D,col)=>{llena(D,CARA.tapa,col);
  for(const c of [CARA.derecha,CARA.izquierda,CARA.frente])rectU(D,c,0,0,32,6,col);
  rectU(D,CARA.frente,2,6,28,1,col);rectU(D,CARA.frente,5,7,22,1,col);rectU(D,CARA.izquierda,28,6,4,1,col);rectU(D,CARA.derecha,0,6,4,1,col);
  rectU(D,CARA.espalda,0,0,32,4,col);rectU(D,CARA.espalda,0,4,11,2,col);rectU(D,CARA.espalda,21,4,11,2,col);rectU(D,CARA.espalda,11,5,10,1,col);}},
 bufanda:{nombre:'Bufanda',cara:'todos',pinta:(D,col)=>{for(const c of [CARA.derecha,CARA.izquierda,CARA.frente,CARA.espalda])rectU(D,c,0,25,32,4,col);
  dib(D,CARA.frente,['.######..','#########','#########','#########','#########','.#####.##','.#####..#','.#.#.#..#'],col,19,24);}},
 corazon:{nombre:'Corazón',cara:'espalda',pinta:(D,col)=>{dib(D,CARA.espalda,[
  '...#####......#####...','..#######....#######..','.#########..#########.','####..################','###.##################','###.##################',
  '######################','.####################.','.####################.','..##################..','...################...','....##############....',
  '.....############.....','......##########......','.......########.......','........######........','.........####.........','..........##..........'],col,5,38);}},
 numero:{nombre:'Número',cara:'espalda',pinta:(D,col,n=10)=>{const s=String(Math.max(0,Math.min(99,n|0)));
  if(s.length===1)dib(D,CARA.espalda,DIGITOS[+s],col,10,39);else{dib(D,CARA.espalda,DIGITOS[+s[0]],col,4,39);dib(D,CARA.espalda,DIGITOS[+s[1]],col,17,39);}}}};
export function estampar(D,tipo,color,extra){const E=ESTAMPAS[tipo];if(!E||!(color>0&&colorValido(D,color)))return false;E.pinta(D,color,extra);return true;}

// El de fábrica, como diseño: todo del color base, con ojos y boca en el negro de la paleta (el editor arranca de acá).
export function disenoDeFabrica(){const D=nuevoDiseno();estampar(D,'ojos',1);return D;}

// LOS DISEÑOS DEL CUBO (antes del bloque alto: seis caras cuadradas de 16, 32 o 64 px puestas de a 3 × 2, «base~RLE», «base~32~RLE»,
// «base~64~RLE»): cada cara se agranda a 64 px y va a la CABEZA de su lado —la mitad de arriba—; la tapa y la base, enteras; la ropa, del
// color base.
const CUBO_VIEJO=[[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]];// (columna y fila de cada cara, en el orden de CARAS)
function deCuboViejo(t,cara){const g=deTexto(t,cara*3,cara*2);if(!g)return null;const out=vacio(DISENO.ancho,DISENO.alto),k=DISENO.cara/cara;
 CUBO_VIEJO.forEach(([c,f],i)=>{const K=CARAS[i];for(let y=0;y<DISENO.cara;y++)for(let x=0;x<DISENO.cara;x++)out.d[(K.y+y)*DISENO.ancho+K.x+x]=g.d[(f*cara+Math.floor(y/k))*g.cols+c*cara+Math.floor(x/k)];});
 return out;}

// TEXTO: «base~B64~RLE», «base~B64~RLE~paleta» con paleta propia (o los del cubo de antes: «base~64~RLE», «base~32~RLE», «base~RLE»)
const MARCA='B'+DISENO.cara;
const PAL_MAX=32;
export const aTextoDiseno=D=>`${D.base|0}~${MARCA}~${aTexto(D.g)}`+(D.pal?'~'+D.pal.slice(1).map(h=>h.slice(1)).join(','):'');
function dePaleta(t){const L=t.split(',');if(!L.length||L.length>PAL_MAX-1)return null;for(const h of L)if(!/^[0-9a-f]{6}$/.test(h))return null;return [null,...L.map(h=>'#'+h)];}
export function deTextoDiseno(t){const p=String(t||'').split('~');if(p.length<2||p.length>4)return null;
 const pal=p.length===4?dePaleta(p[3]):null;if(p.length===4&&!pal)return null;
 if(!/^\d+$/.test(p[0]))return null;const base=+p[0];if(!Number.isInteger(base)||base<0||base>=(pal||GRAFITI.paleta).length)return null;
 if(p.length===2){const g=deCuboViejo(p[1],16);return g?{base,g}:null;}
 const g=p[1]===MARCA?deTexto(p[2],DISENO.ancho,DISENO.alto):['32','64'].includes(p[1])?deCuboViejo(p[2],+p[1]):null;
 return g?{base,g,...(pal?{pal}:{})}:null;}
// ¿se puede guardar este texto? (el servidor lo pregunta antes de guardarlo)
export function validarDiseno(t){if(typeof t!=='string')return {ok:false,razon:'Falta el diseño.'};if(t.length>DISENO.maxTexto)return {ok:false,razon:'El diseño es demasiado largo.'};
 const D=deTextoDiseno(t);if(!D)return {ok:false,razon:'El diseño no se entiende.'};const n=paletaDe(D).length;for(const v of D.g.d)if(v>=n)return {ok:false,razon:'Un color del diseño no está en la paleta.'};
 return {ok:true,D};}

export const colorBaseDe=(D,colorNombre)=>D?.base?paletaDe(D)[D.base]:colorNombre;
// LOS PÍXELES (RGBA, la fila 0 ABAJO como una DataTexture de three): el 0 es el color base —el elegido o, si es 0, `colorNombre` ('#rrggbb')—
const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
export function aRGBA(D,colorNombre){const W=DISENO.ancho,H=DISENO.alto,out=new Uint8Array(W*H*4),P=paletaDe(D).map(c=>c?rgb(c):null),base=rgb(colorBaseDe(D,colorNombre));
 for(let f=0;f<H;f++)for(let x=0;x<W;x++){const v=D.g.d[f*W+x],c=v?P[v]:base,i=((H-1-f)*W+x)*4;out[i]=c[0];out[i+1]=c[1];out[i+2]=c[2];out[i+3]=255;}return out;}
