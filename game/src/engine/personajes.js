// LOS PERSONAJES DIBUJADOS A MANO (2026-12-05, Miguel: «Nano Banana no logra entender del todo que son cubos alargados; haz mejor tú un
// personaje sin ayuda de Nano Banana»). Puro, sin three: arma el diseño del bloque alto (engine/cubo-diseno.js) píxel a píxel, en el estilo
// que le gustó a Miguel —el chico de gorra roja—: píxeles gruesos de 2 × 2 (32 × 64 por lado), colores planos con una sombra, casi sin
// contorno. Cada lado se dibuja sabiendo que es un bloque: lo que da la vuelta (la gorra, el pelo, el buzo) empalma en las aristas.
// Un personaje es una función que dibuja con `A` (el pincel en unidades de 2 px) y una paleta propia con nombres; los colores se cambian sin
// redibujar (otra piel, otro pelo, otra gorra, otro buzo).
import {DISENO,CARA,nuevoDiseno,indiceDe,CARAS} from './cubo-diseno.js';

// EL PINCEL: unidades de 2 × 2 px. En los lados, x de 0 a 31 y y de 0 a 63 (0 a 31 la cabeza, 32 a 63 la ropa); en la tapa y la base, 0 a 31.
// En los costados, mirados desde afuera, el frente del personaje queda a la izquierda en el +x (CARA.derecha) y a la derecha en el −x
// (CARA.izquierda): `costado` dibuja como si fuera el +x y espeja para el otro. En la tapa, la fila 0 es el borde del frente.
function pincel(D,P){const u=DISENO.cara/32,k=n=>P.idx[n];
 const pon=(c,x,y,n)=>{const K=CARAS[c];if(x<0||y<0||x*u>=K.w||y*u>=K.h)return;for(let j=0;j<u;j++)for(let i=0;i<u;i++)D.g.d[indiceDe(c,x*u+i,y*u+j)]=k(n);};
 const A={pon,
  rect:(c,x,y,w,h,n)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pon(c,i,j,n);},
  // (filas de texto: cada letra es un color de `mapa`; el punto no pinta)
  dib:(c,x0,y0,filas,mapa)=>filas.forEach((f,j)=>[...f].forEach((ch,i)=>{if(mapa[ch])pon(c,x0+i,y0+j,mapa[ch]);})),
  // (un costado: dibuja en el +x y lo copia espejado en el −x)
  costado:f=>{f(CARA.derecha);const K=CARAS[CARA.derecha];for(let y=0;y<K.h;y++)for(let x=0;x<K.w;x++)D.g.d[indiceDe(CARA.izquierda,K.w-1-x,y)]=D.g.d[indiceDe(CARA.derecha,x,y)];}};
 return A;}

// EL CHICO DE GORRA: gorra roja de visera, pelo castaño, buzo azul con capucha, cordones y bolsillo; las mangas y las manos, pintadas en los
// costados (no hay brazos). Los colores, por nombre.
export const PALETA_GORRA={piel:'#f1c39b',pielS:'#d79f78',pelo:'#6b3e22',peloS:'#4b2814',gorra:'#d8392d',gorraS:'#a3241b',gorraL:'#f05c4b',
 blanco:'#ffffff',ojo:'#2a1d18',boca:'#8c3a2b',mejilla:'#f19c8a',buzo:'#2f64c9',buzoS:'#224b9b',buzoL:'#4d84e8',cordon:'#ecebe6'};
function chicoDeGorra(A){const F=CARA.frente,E=CARA.espalda,T=CARA.tapa,B=CARA.base;
 // · EL FRENTE
 A.rect(F,0,0,32,32,'piel');
 A.rect(F,0,0,32,9,'gorra');A.rect(F,0,1,32,1,'gorraL');A.rect(F,15,0,2,8,'gorraS');// (la copa y su costura)
 A.rect(F,0,9,32,2,'gorraS');A.rect(F,0,11,32,1,'peloS');// (la visera, pintada sobre la frente, y su sombra)
 A.rect(F,0,12,32,2,'pelo');A.dib(F,0,14,['pp...p.......p..p......p....pp','pp..........................pp','pp..........................pp','p............................p','p............................p'],{p:'pelo'});
 A.rect(F,6,15,6,1,'peloS');A.rect(F,20,15,6,1,'peloS');// (las cejas)
 const ojo=['.nnnn.','bnnwwn','bnnwwn','bnnnnn','bnnnnn','.nnnn.'],M={b:'blanco',n:'ojo',w:'blanco'};A.dib(F,6,17,ojo,M);A.dib(F,20,17,ojo.map(f=>[...f].reverse().join('')),M);
 A.rect(F,15,23,2,1,'pielS');// (la nariz)
 A.rect(F,4,24,4,2,'mejilla');A.rect(F,24,24,4,2,'mejilla');
 A.dib(F,11,25,['b........b','.bbbbbbbb.','..bbbbbb..'],{b:'boca'});
 A.rect(F,0,30,32,2,'pielS');// (la sombra de la barbilla sobre el cuello)
 A.rect(F,0,32,32,32,'buzo');A.rect(F,0,32,2,32,'buzoS');A.rect(F,30,32,2,32,'buzoS');
 A.dib(F,4,32,['LLLLLLLLsssssssssssssssLLLLLLLL','.LLLLLLLsssssssssssssssLLLLLLL.','..LLLLLLLssssssssssssssLLLLLL..','....LLLLLLLssssssssssLLLLLLL...','.......LLLLLLLLLLLLLLLLLL......'].map(f=>f.slice(0,24)),{L:'buzoL',s:'buzoS'});
 for(const x of [13,18]){A.rect(F,x,35,1,7,'cordon');A.rect(F,x,42,1,1,'buzoS');}
 A.dib(F,7,48,['ssssssssssssssssss','s................s','s................s','s................s','s................s','s................s','s................s','s................s','.ssssssssssssssss.'],{s:'buzoS'});
 A.rect(F,0,60,32,4,'buzoS');A.rect(F,0,61,32,1,'buzo');// (el elástico de abajo)
 // · LOS COSTADOS (el frente a la izquierda)
 A.costado(c=>{A.rect(c,0,0,32,32,'piel');
  A.rect(c,0,0,32,9,'gorra');A.rect(c,0,1,32,1,'gorraL');A.rect(c,0,9,9,2,'gorraS');A.rect(c,9,9,23,1,'gorra');// (la copa y el comienzo de la visera)
  A.rect(c,10,10,22,17,'pelo');A.rect(c,9,10,3,9,'pelo');A.dib(c,19,12,['s....s....s.','.s....s....s','..s....s....'],{s:'peloS'});A.rect(c,10,10,22,1,'peloS');// (el pelo de atrás, con mechones, y la patilla)
  A.dib(c,13,15,['.ppp.','psssp','pspsp','psssp','.sss.','..s..'],{p:'piel',s:'pielS'});// (la oreja)
  A.rect(c,10,27,22,5,'pielS');A.rect(c,0,30,10,2,'pielS');// (la nuca y la barbilla)
  A.rect(c,0,11,2,1,'peloS');A.rect(c,0,12,2,5,'pelo');A.rect(c,0,17,1,2,'pelo');// (el pelo de la sien, que viene del frente por la arista)
  A.rect(c,0,32,32,32,'buzo');A.rect(c,18,32,12,6,'buzoL');A.rect(c,18,38,12,1,'buzoS');A.rect(c,0,32,2,28,'buzoS');A.rect(c,30,32,2,28,'buzoS');// (la capucha, atrás, y la sombra de las aristas, que sigue la del frente y la espalda)
  A.dib(c,9,35,['.ssssssssssss.','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sLLLLLLLLLLLLs','sssssssssssssss','sbbbbbbbbbbbbs','sbbbbbbbbbbbbs','.ssssssssssss.'],{s:'buzoS',L:'buzo',b:'buzoS'});// (la manga y el puño)
  A.dib(c,11,57,['pppppppppp','pppppppppp','pppppppppp','.ppsppspp.','..p..p.p..'],{p:'piel',s:'pielS'});// (la mano)
  A.rect(c,0,60,32,4,'buzoS');A.rect(c,0,61,32,1,'buzo');});
 // · LA ESPALDA
 A.rect(E,0,0,32,9,'gorra');A.rect(E,0,1,32,1,'gorraL');A.rect(E,15,0,2,6,'gorraS');
 A.rect(E,11,5,10,4,'pelo');A.rect(E,10,7,12,1,'gorraS');// (el hueco de atrás de la gorra con su tira)
 A.rect(E,0,9,32,19,'pelo');A.dib(E,2,12,['s.....s......s.....s......s','.s.....s......s.....s......','..s.....s......s.....s.....'],{s:'peloS'});
 A.rect(E,0,28,32,4,'pielS');A.rect(E,0,28,4,3,'pelo');A.rect(E,28,28,4,3,'pelo');
 A.rect(E,0,32,32,32,'buzo');A.rect(E,0,32,2,32,'buzoS');A.rect(E,30,32,2,32,'buzoS');
 A.dib(E,5,32,['LLLLLLLLLLLLLLLLLLLLLL','LLLLLLLLLLLLLLLLLLLLLL','LsssssssssssssssssssL.','LLsssssssssssssssssLL.','.LLsssssssssssssssLL..','..LLLssssssssssLLLL...','....LLLLLLLLLLLL......'],{L:'buzoL',s:'buzoS'});// (la capucha caída)
 A.rect(E,0,60,32,4,'buzoS');A.rect(E,0,61,32,1,'buzo');
 // · LA TAPA (la gorra vista desde arriba; la fila 0 es el frente) Y LA BASE
 A.rect(T,0,0,32,32,'gorra');A.rect(T,15,0,2,32,'gorraS');A.rect(T,0,15,32,2,'gorraS');A.rect(T,14,14,4,4,'gorraL');A.rect(T,15,15,2,2,'gorraS');
 A.rect(T,0,0,32,3,'gorraS');// (el borde de la visera, adelante)
 A.rect(B,0,0,32,32,'buzoS');}

export const PERSONAJES={gorra:{nombre:'Chico de gorra',paleta:PALETA_GORRA,dibuja:chicoDeGorra,base:'buzo'}};

// El diseño de un personaje: su paleta propia (con los cambios de color que se pidan: {gorra:'#2a9d5c'…}) y su dibujo.
export function disenoDePersonaje(id,colores={}){const Pj=PERSONAJES[id];if(!Pj)return null;
 const pal={...Pj.paleta,...colores},nombres=Object.keys(pal),D=nuevoDiseno();
 D.pal=[null,...nombres.map(n=>pal[n])];const idx=Object.fromEntries(nombres.map((n,i)=>[n,i+1]));D.base=idx[Pj.base];
 Pj.dibuja(pincel(D,{idx}));return D;}
