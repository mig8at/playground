// LOS PERSONAJES DIBUJADOS A MANO (2026-12-05, Miguel: «Nano Banana no logra entender del todo que son cubos alargados; haz mejor tú un
// personaje sin ayuda de Nano Banana»). Puro, sin three: arma el diseño del bloque alto (engine/cubo-diseno.js) píxel a píxel, en el estilo
// que le gustó a Miguel —el chico de gorra roja—: píxeles gruesos de 2 × 2 (32 × 64 por lado), colores planos con una sombra, casi sin
// contorno. Cada lado se dibuja sabiendo que es un bloque: lo que da la vuelta (el pelo, la gorra, la ropa) empalma en las aristas.
// POR CAPAS (2026-12-05, Miguel: «crea los personajes sin ropa para poder compartir la ropa y accesorios»): un personaje es un CUERPO (la
// piel, la cara y un peinado), una PRENDA y ACCESORIOS, cada uno dibujado aparte y con sus colores por nombre; cualquier prenda o accesorio
// le sirve a cualquier cuerpo. Se dibujan en este orden: el cuerpo, la prenda, los brazos (la piel y la mano, pintadas en los costados),
// las mangas de la prenda, el pelo que cae sobre la ropa (el largo, la coleta) y los accesorios.
import {DISENO,CARA,nuevoDiseno,indiceDe,CARAS,paletaDe} from './cubo-diseno.js';

// EL PINCEL: unidades de 2 × 2 px. En los lados, x de 0 a 31 y y de 0 a 63 (0 a 31 la cabeza, 32 a 63 el torso); en la tapa y la base, 0 a 31.
// En los costados, mirados desde afuera, el frente del personaje queda a la izquierda en el +x (CARA.derecha) y a la derecha en el −x
// (CARA.izquierda): `costado` dibuja como si fuera el +x y espeja para el otro. En la tapa, la fila 0 es el borde del frente.
function pincel(D,idx){const u=DISENO.cara/32;
 const pon=(c,x,y,n)=>{const K=CARAS[c];if(x<0||y<0||x*u>=K.w||y*u>=K.h)return;const v=idx[n];if(v==null)throw new Error('color sin nombre: '+n);for(let j=0;j<u;j++)for(let i=0;i<u;i++)D.g.d[indiceDe(c,x*u+i,y*u+j)]=v;};
 const A={pon,
  rect:(c,x,y,w,h,n)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pon(c,i,j,n);},
  // (filas de texto: cada letra es un color de `mapa`; el punto no pinta)
  dib:(c,x0,y0,filas,mapa)=>filas.forEach((f,j)=>[...f].forEach((ch,i)=>{if(mapa[ch])pon(c,x0+i,y0+j,mapa[ch]);})),
  // (un rectángulo pintado con una función de (x, y) → nombre de color, o nada)
  campo:(c,x,y,w,h,f)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const n=f(i,j);if(n)pon(c,i,j,n);}},
  // (un costado: dibuja en el +x y lo copia espejado en el −x)
  costado:f=>{f(CARA.derecha);const K=CARAS[CARA.derecha];for(let y=0;y<K.h;y++)for(let x=0;x<K.w;x++)D.g.d[indiceDe(CARA.izquierda,K.w-1-x,y)]=D.g.d[indiceDe(CARA.derecha,x,y)];}};
 return A;}
const F=CARA.frente,E=CARA.espalda,T=CARA.tapa,B=CARA.base;
const espejar=filas=>filas.map(f=>[...f].reverse().join(''));

// ─── EL CUERPO: la piel y la cara (comunes) y un peinado ───────────────────────────────────────────────────────────────────────────
// Los tonos de piel y de pelo, por nombre (se eligen o se pasan colores sueltos).
export const PIELES={clara:{piel:'#f1c39b',pielS:'#d79f78',mejilla:'#f19c8a'},trigueña:{piel:'#e0a87a',pielS:'#c28558',mejilla:'#e48a72'},
 morena:{piel:'#b97a4f',pielS:'#96603a',mejilla:'#c8775c'},oscura:{piel:'#8d5a3b',pielS:'#6f4229',mejilla:'#a8664d'}};
export const PELOS={castaño:{pelo:'#6b3e22',peloS:'#4b2814'},negro:{pelo:'#2a201c',peloS:'#15100d'},rubio:{pelo:'#e0b54a',peloS:'#b98a2a'},
 pelirrojo:{pelo:'#c4532a',peloS:'#963a1a'},canoso:{pelo:'#d9d6d0',peloS:'#aaa59c'}};
const CARA_COLORES={blanco:'#ffffff',ojo:'#2a1d18',boca:'#8c3a2b'};
// La piel y la cara: el frente con la cara y la sombra de la barbilla; los costados con la oreja; las aristas del torso un tono más oscuro
// —lo que da el volumen del bloque, y lo siguen las prendas—.
function piel(A){
 A.rect(F,0,0,32,64,'piel');A.rect(F,0,30,32,2,'pielS');A.rect(F,0,32,2,32,'pielS');A.rect(F,30,32,2,32,'pielS');
 A.costado(c=>{A.rect(c,0,0,32,64,'piel');A.rect(c,0,30,10,2,'pielS');A.rect(c,10,27,22,5,'pielS');A.rect(c,0,32,2,32,'pielS');A.rect(c,30,32,2,32,'pielS');
  A.dib(c,13,15,['.ppp.','psssp','pspsp','psssp','.sss.','..s..'],{p:'piel',s:'pielS'});});
 A.rect(E,0,0,32,64,'piel');A.rect(E,0,28,32,4,'pielS');A.rect(E,0,32,2,32,'pielS');A.rect(E,30,32,2,32,'pielS');
 A.rect(T,0,0,32,32,'piel');A.rect(B,0,0,32,32,'pielS');}
function caraDe(A){
 A.rect(F,6,15,6,1,'peloS');A.rect(F,20,15,6,1,'peloS');// (las cejas)
 const ojo=['.nnnn.','bnnwwn','bnnwwn','bnnnnn','bnnnnn','.nnnn.'],M={b:'blanco',n:'ojo',w:'blanco'};A.dib(F,6,17,ojo,M);A.dib(F,20,17,espejar(ojo),M);
 A.rect(F,15,23,2,1,'pielS');A.rect(F,4,24,4,2,'mejilla');A.rect(F,24,24,4,2,'mejilla');
 A.dib(F,11,25,['b........b','.bbbbbbbb.','..bbbbbb..'],{b:'boca'});}
// LOS BRAZOS: no hay brazos de verdad; el brazo y la mano se pintan en los costados, y las mangas de la prenda van encima.
function brazos(A){A.costado(c=>{const s=[];for(let j=0;j<22;j++)s.push(j===0?'.ssssssssssss.':'sLLLLLLLLLLLLs');s.push('.ssssssssssss.');
 A.dib(c,9,35,s,{s:'pielS',L:'piel'});A.dib(c,11,57,['pppppppppp','pppppppppp','pppppppppp','.ppsppspp.','..p..p.p..'],{p:'piel',s:'pielS'});});}

// Los peinados: `dibuja` va con la cabeza; `encima`, lo que cae sobre la ropa (se dibuja después de la prenda).
const CUERPOS={
 corto:{nombre:'Pelo corto',dibuja(A){
  A.rect(F,0,0,32,14,'pelo');A.rect(F,0,0,32,1,'peloS');A.dib(F,0,14,['pp...p.......p..p......p....pp','pp..........................pp','pp..........................pp','p............................p','p............................p'],{p:'pelo'});
  A.costado(c=>{A.rect(c,0,0,32,11,'pelo');A.rect(c,10,10,22,17,'pelo');A.rect(c,9,10,3,9,'pelo');A.rect(c,0,11,2,6,'pelo');A.rect(c,0,17,1,2,'pelo');
   A.dib(c,19,12,['s....s....s.','.s....s....s','..s....s....'],{s:'peloS'});A.dib(c,13,15,['.ppp.','psssp','pspsp','psssp','.sss.','..s..'],{p:'piel',s:'pielS'});});
  A.rect(E,0,0,32,28,'pelo');A.dib(E,2,12,['s.....s......s.....s......s','.s.....s......s.....s......','..s.....s......s.....s.....'],{s:'peloS'});A.rect(E,0,28,4,3,'pelo');A.rect(E,28,28,4,3,'pelo');
  A.rect(T,0,0,32,32,'pelo');A.dib(T,3,4,['s......s......s......s','........................','...s......s......s.....'],{s:'peloS'});A.dib(T,3,18,['s......s......s......s','........................','...s......s......s.....'],{s:'peloS'});}},
 largo:{nombre:'Pelo largo',dibuja(A){
  A.rect(F,0,0,32,13,'pelo');A.rect(F,15,0,2,7,'peloS');A.dib(F,0,13,['pppppppp..p............p..pppppp','pppp......p................ppppp','pppp...........................p'.slice(0,32)],{p:'pelo'});A.rect(F,0,16,4,16,'pelo');A.rect(F,28,16,4,16,'pelo');A.rect(F,3,16,1,16,'peloS');A.rect(F,28,16,1,16,'peloS');
  A.costado(c=>{A.rect(c,0,0,32,32,'pelo');A.rect(c,4,15,4,15,'piel');A.dib(c,10,6,['s.....s.....s.....s.','.s.....s.....s.....s','..s.....s.....s.....','...s.....s.....s....'],{s:'peloS'});A.dib(c,10,20,['s.....s.....s.....s.','.s.....s.....s.....s'],{s:'peloS'});});
  A.rect(E,0,0,32,32,'pelo');A.rect(E,15,0,2,10,'peloS');A.dib(E,2,14,['s....s....s....s....s....s','.s....s....s....s....s....s'],{s:'peloS'});
  A.rect(T,0,0,32,32,'pelo');A.rect(T,15,0,2,32,'peloS');},
  encima(A){const puntas=(c,x0,w)=>{A.rect(c,x0,32,w,9,'pelo');for(let i=0;i<w;i++)if(i%3!==1)A.pon(c,x0+i,41,'pelo');for(let i=0;i<w;i+=3)A.pon(c,x0+i,42,'pelo');};
   puntas(F,0,4);puntas(F,28,4);A.rect(F,3,32,1,9,'peloS');A.rect(F,28,32,1,9,'peloS');
   A.costado(c=>{puntas(c,8,24);A.dib(c,10,34,['s.....s.....s.....s.','.s.....s.....s.....s'],{s:'peloS'});});puntas(E,0,32);A.dib(E,2,34,['s....s....s....s....s....s','.s....s....s....s....s....s'],{s:'peloS'});}},
 coleta:{nombre:'Coleta',dibuja(A){
  A.rect(F,0,0,32,13,'pelo');A.rect(F,0,12,32,1,'peloS');A.rect(F,0,13,2,5,'pelo');A.rect(F,30,13,2,5,'pelo');A.dib(F,4,3,['s.......s.......s.......','.s.......s.......s......'],{s:'peloS'});
  A.costado(c=>{A.rect(c,0,0,32,11,'pelo');A.rect(c,18,10,14,14,'pelo');A.rect(c,0,11,2,7,'pelo');A.dib(c,4,3,['s.......s.......s.......','.s.......s.......s......'],{s:'peloS'});A.rect(c,28,13,4,19,'pelo');A.rect(c,28,13,4,2,'peloS');});
  A.rect(E,0,0,32,25,'pelo');A.rect(E,12,13,8,2,'peloS');A.rect(E,12,15,8,17,'pelo');A.rect(E,15,16,1,16,'peloS');A.dib(E,3,4,['s.....s.....s.....s.....s.','.s.....s.....s.....s.....s'],{s:'peloS'});
  A.rect(T,0,0,32,32,'pelo');for(let x=4;x<32;x+=6)A.rect(T,x,0,1,28,'peloS');},
  encima(A){A.dib(E,12,32,['pppppppp','pppppppp','pppppppp','pppppppp','.pppppp.','.pppppp.','.pppppp.','..pppp..','..pppp..','...pp...','...pp...'],{p:'pelo'});A.rect(E,15,32,1,9,'peloS');
   A.costado(c=>{A.dib(c,28,32,['pppp','pppp','pppp','ppp.','ppp.','pp..','pp..'],{p:'pelo'});});}},
 rizado:{nombre:'Pelo rizado',dibuja(A){const rulos=(c,x,y,w,h)=>A.campo(c,x,y,w,h,(i,j)=>((i*7+j*3)%11===0||(i*5+j*9)%13===0)?'peloS':'pelo');
  rulos(F,0,0,32,14);A.dib(F,0,14,['pppp.pp..pp..pp..pp..pp..pp.pppp','ppp...........................ppp','ppp...........................ppp','pp............................pp','pp............................pp','pp............................pp'].map(f=>f.slice(0,32)),{p:'pelo'});A.rect(F,0,20,2,7,'pelo');A.rect(F,30,20,2,7,'pelo');
  A.costado(c=>{rulos(c,0,0,32,31);A.rect(c,3,16,6,13,'piel');A.rect(c,3,27,6,2,'pielS');});
  rulos(E,0,0,32,31);rulos(T,0,0,32,32);}}};

// ─── LAS PRENDAS: el torso (frente, costados, espalda, base) y sus mangas ─────────────────────────────────────────────────────────────
// Sus colores: ropa, ropaS (sombra), ropaL (luz) y ropa2 (un detalle: cordones, botones, la camiseta de adentro).
const torso=(A,f=()=> 'ropa')=>{for(const c of [F,E])A.campo(c,0,32,32,32,f);A.costado(c=>A.campo(c,0,32,32,32,f));
 for(const c of [F,E]){A.rect(c,0,32,2,28,'ropaS');A.rect(c,30,32,2,28,'ropaS');}A.costado(c=>{A.rect(c,0,32,2,28,'ropaS');A.rect(c,30,32,2,28,'ropaS');});A.rect(B,0,0,32,32,'ropaS');};
const elastico=A=>{for(const c of [F,E]){A.rect(c,0,60,32,4,'ropaS');A.rect(c,0,61,32,1,'ropa');}A.costado(c=>{A.rect(c,0,60,32,4,'ropaS');A.rect(c,0,61,32,1,'ropa');});};
// (la manga: larga hasta la muñeca, con puño; corta hasta el codo. f: el relleno —un color o un patrón—)
function manga(A,largo,f=()=>'ropa',borde='ropaS'){A.costado(c=>{const h=largo?21:10;A.campo(c,9,35,14,h,(i,j)=>(i===9||i===22||j===35)?((i===9||i===22)&&j===35?null:borde):f(i,j));
 if(largo){A.rect(c,9,53,14,3,borde);A.rect(c,10,54,12,1,'ropa');}else A.rect(c,9,35+h-1,14,1,borde);});}
const PRENDAS={
 buzo:{nombre:'Buzo con capucha',colores:{ropa:'#2f64c9',ropaS:'#224b9b',ropaL:'#4d84e8',ropa2:'#ecebe6'},manga:'larga',dibuja(A){torso(A);elastico(A);
  A.dib(F,4,32,['LLLLLLLLssssssssLLLLLLLL','.LLLLLLLssssssssLLLLLLL.','..LLLLLLLssssssLLLLLLL..','....LLLLLLLLLLLLLLLL....'],{L:'ropaL',s:'ropaS'});
  for(const x of [13,18]){A.rect(F,x,35,1,7,'ropa2');A.rect(F,x,42,1,1,'ropaS');}
  A.dib(F,7,48,['ssssssssssssssssss','s................s','s................s','s................s','s................s','s................s','s................s','s................s','.ssssssssssssssss.'],{s:'ropaS'});
  A.costado(c=>{A.rect(c,18,32,12,6,'ropaL');A.rect(c,18,38,12,1,'ropaS');});
  A.dib(E,5,32,['LLLLLLLLLLLLLLLLLLLLLL','LLLLLLLLLLLLLLLLLLLLLL','LssssssssssssssssssssL','LLssssssssssssssssssLL','.LLssssssssssssssssLL.','..LLLssssssssssssLLL..','....LLLLLLLLLLLLLL....'],{L:'ropaL',s:'ropaS'});}},
 camiseta:{nombre:'Camiseta',colores:{ropa:'#e2433b',ropaS:'#b02e27',ropaL:'#f06a62',ropa2:'#ffffff'},manga:'corta',dibuja(A){torso(A);
  A.dib(F,10,32,['sppppppppppps','.sppppppppps.','..sssssssss..'],{p:'piel',s:'ropaS'});for(const c of [F,E])A.rect(c,0,47,32,3,'ropa2');A.costado(c=>A.rect(c,0,47,32,3,'ropa2'));// (la franja que da la vuelta)A.rect(F,0,62,32,2,'ropaS');
  A.rect(E,10,32,12,1,'ropaS');A.rect(E,0,62,32,2,'ropaS');A.costado(c=>A.rect(c,0,62,32,2,'ropaS'));}},
 camisa:{nombre:'Camisa a cuadros',colores:{ropa:'#c9302c',ropaS:'#8e1f1c',ropaL:'#e8e3d8',ropa2:'#2b1b1a'},manga:'larga',
  cuadros:(i,j)=>{const a=(i%6)<2,b=(j%6)<2;return a&&b?'ropa2':(a||b)?'ropaS':'ropa';},
  dibuja(A){torso(A,this.cuadros);A.dib(F,9,32,['LLLLLL..LLLLLL','.LLLLLppLLLLL.','..LLLppppLLL..','...LLppppLL...','.....pppp.....'],{L:'ropaL',p:'piel'});
   A.rect(F,15,37,2,26,'ropa');for(let y=39;y<62;y+=5)A.rect(F,15,y,2,1,'ropaL');A.rect(E,9,32,14,2,'ropaL');}},
 vestido:{nombre:'Vestido',colores:{ropa:'#f2c230',ropaS:'#c99a17',ropaL:'#fbe08a',ropa2:'#ffffff'},manga:'corta',dibuja(A){torso(A);
  A.dib(F,9,32,['ppppppppppppp','spppppppppps.','sssssssssssss'].map(f=>f.slice(0,13)),{p:'piel',s:'ropaS'});
  for(const c of [F,E])A.rect(c,0,46,32,2,'ropaS');A.costado(c=>A.rect(c,0,46,32,2,'ropaS'));
  for(const c of [F,E]){for(const x of [7,13,19,25])A.rect(c,x,50,1,11,'ropaS');A.rect(c,0,61,32,3,'ropaL');}A.costado(c=>{for(const x of [7,16,25])A.rect(c,x,50,1,11,'ropaS');A.rect(c,0,61,32,3,'ropaL');});
  A.rect(E,10,32,12,1,'ropaS');A.rect(B,0,0,32,32,'ropaL');}},
 chaqueta:{nombre:'Chaqueta',colores:{ropa:'#3d4a63',ropaS:'#29334a',ropaL:'#5a6b8c',ropa2:'#ecebe6'},manga:'larga',dibuja(A){torso(A);elastico(A);
  A.rect(F,11,32,10,28,'ropa2');A.rect(F,10,32,1,32,'ropaS');A.rect(F,21,32,1,32,'ropaS');
  A.dib(F,6,32,['LLLLL..........LLLLL','.LLLLL........LLLLL.','..LLLL........LLLL..','...LLL........LLL...','....LL........LL....','.....L........L.....'],{L:'ropaL'});
  A.dib(F,3,50,['sssss','s...s','sssss'],{s:'ropaS'});A.dib(F,24,50,['sssss','s...s','sssss'],{s:'ropaS'});A.rect(E,0,40,32,1,'ropaS');A.costado(c=>A.rect(c,0,40,32,1,'ropaS'));}},
 ninguna:{nombre:'Sin ropa',colores:{},manga:null,dibuja(){}}};

// ─── LOS ACCESORIOS: cada uno con sus colores, para poder llevar varios ──────────────────────────────────────────────────────────────
const ACCESORIOS={
 gorra:{nombre:'Gorra',colores:{gorra:'#d8392d',gorraS:'#a3241b',gorraL:'#f05c4b'},dibuja(A){
  A.rect(F,0,0,32,9,'gorra');A.rect(F,0,1,32,1,'gorraL');A.rect(F,15,0,2,8,'gorraS');A.rect(F,0,9,32,2,'gorraS');A.rect(F,0,11,32,1,'peloS');
  A.costado(c=>{A.rect(c,0,0,32,9,'gorra');A.rect(c,0,1,32,1,'gorraL');A.rect(c,0,9,9,2,'gorraS');A.rect(c,9,9,23,1,'gorra');});
  A.rect(E,0,0,32,9,'gorra');A.rect(E,0,1,32,1,'gorraL');A.rect(E,15,0,2,5,'gorraS');A.rect(E,11,5,10,4,'pelo');A.rect(E,10,7,12,1,'gorraS');
  A.rect(T,0,0,32,32,'gorra');A.rect(T,15,0,2,32,'gorraS');A.rect(T,0,15,32,2,'gorraS');A.rect(T,14,14,4,4,'gorraL');A.rect(T,15,15,2,2,'gorraS');A.rect(T,0,0,32,3,'gorraS');}},
 gorro:{nombre:'Gorro de lana',colores:{gorro:'#7a4bb3',gorroS:'#5a3389',gorroL:'#a079d6'},dibuja(A){
  const lana=(c)=>{A.rect(c,0,0,32,13,'gorro');A.rect(c,0,0,32,1,'gorroL');for(let x=0;x<32;x+=2)A.rect(c,x,9,1,4,'gorroS');A.rect(c,0,8,32,1,'gorroS');};
  lana(F);A.costado(lana);lana(E);A.rect(T,0,0,32,32,'gorro');for(let x=0;x<32;x+=4)A.rect(T,x,0,1,32,'gorroS');A.rect(T,12,12,8,8,'gorroL');A.rect(T,13,13,6,6,'gorro');A.rect(T,14,14,4,4,'gorroL');}},
 moño:{nombre:'Moño',colores:{moño:'#ef5d8f',moñoS:'#c23b6b'},dibuja(A){const M={m:'moño',s:'moñoS'};
  A.dib(F,19,1,['mm.......mm','mmmm...mmmm','mmmmmsmmmmm','mmmmsssmmmm','mmmmmsmmmmm','mmmm...mmmm','mm.......mm'],M);A.dib(E,19,1,espejar(['mm.......mm','mmmm...mmmm','mmmmmsmmmmm','mmmmsssmmmm','mmmmmsmmmmm','mmmm...mmmm','mm.......mm']),M);}},
 audífonos:{nombre:'Audífonos',colores:{audif:'#2b2d35',audifS:'#17181d',audifL:'#5a5e6b'},dibuja(A){
  A.rect(T,0,13,32,5,'audif');A.rect(T,0,13,32,1,'audifL');A.rect(T,0,17,32,1,'audifS');
  A.costado(c=>{A.rect(c,13,0,5,12,'audif');A.rect(c,13,0,1,12,'audifL');A.dib(c,10,11,['.ssssssssss.','sLLaaaaaaaas','sLaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','saaaaaaaaaas','.ssssssssss.'],{s:'audifS',a:'audif',L:'audifL'});});
  for(const c of [F,E]){A.rect(c,0,12,2,11,'audif');A.rect(c,30,12,2,11,'audif');}}},
 gafas:{nombre:'Gafas',colores:{gafas:'#1f2430'},dibuja(A){const G={g:'gafas'};const marco=['gggggggg','g......g','g......g','g......g','g......g','g......g','gggggggg'];
  A.dib(F,5,16,marco,G);A.dib(F,19,16,marco,G);A.rect(F,13,18,6,1,'gafas');A.rect(F,0,18,5,1,'gafas');A.rect(F,27,18,5,1,'gafas');A.costado(c=>A.rect(c,0,18,14,1,'gafas'));}},
 barba:{nombre:'Barba',colores:{},dibuja(A){
  A.dib(F,0,22,['pp............................pp','ppp..........................ppp','pppp.......pppppppppp.......pppp','ppppp.....pp........pp.....ppppp','pppppp...pp..........pp...pppppp','pppppppppp.bbbbbbbbbb.pppppppppp','ppppppppppp..........ppppppppppp','pppppppppppppppppppppppppppppppp','.pppppppppppppppppppppppppppppp.','..pppppppppppppppppppppppppppp..'],{p:'pelo',b:'boca'});
  A.costado(c=>{A.rect(c,0,19,11,13,'pelo');A.rect(c,9,10,3,10,'pelo');A.dib(c,1,24,['s...s...s','..s...s..'],{s:'peloS'});});}}};

// ─── ARMAR UN PERSONAJE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
// p: {cuerpo, prenda, accesorios: [], piel: 'clara'…, pelo: 'castaño'…, colores: {nombre: '#rrggbb'} —pisan los de la prenda, los accesorios
// y los tonos—}. El color base del bloque —el que se ve de lejos— es el de la ropa, o la piel si va sin ropa.
export function armarPersonaje(p={}){const Cu=CUERPOS[p.cuerpo||'corto'],Pr=PRENDAS[p.prenda||'ninguna'],Ac=(p.accesorios||[]).map(a=>ACCESORIOS[a]);
 if(!Cu||!Pr||Ac.some(a=>!a))return null;
 const pal={...PIELES[p.piel||'clara'],...PELOS[p.pelo||'castaño'],...CARA_COLORES,...Pr.colores,...Object.assign({},...Ac.map(a=>a.colores)),...(p.colores||{})};
 const nombres=Object.keys(pal),D=nuevoDiseno(),idx=Object.fromEntries(nombres.map((n,i)=>[n,i+1]));D.pal=[null,...nombres.map(n=>pal[n])];
 D.base=idx[Pr.manga!==null?'ropa':'piel'];const A=pincel(D,idx);
 piel(A);Cu.dibuja(A);caraDe(A);Pr.dibuja.call(Pr,A);brazos(A);
 if(Pr.manga)manga(A,Pr.manga==='larga',Pr.cuadros?Pr.cuadros:()=>'ropa',Pr.cuadros?'ropa2':'ropaS');
 Cu.encima?.(A);for(const a of Ac)a.dibuja(A);return D;}
export const CATALOGO={cuerpos:CUERPOS,prendas:PRENDAS,accesorios:ACCESORIOS,pieles:PIELES,pelos:PELOS};

// LOS PERSONAJES ARMADOS (combinaciones del catálogo).
export const PERSONAJES={
 gorra:{nombre:'Chico de gorra',arma:{cuerpo:'corto',prenda:'buzo',accesorios:['gorra']}},
 coleta:{nombre:'Chica de coleta',arma:{cuerpo:'coleta',prenda:'vestido',accesorios:['moño'],piel:'trigueña',pelo:'negro'}},
 rizada:{nombre:'Chica de audífonos',arma:{cuerpo:'rizado',prenda:'camiseta',accesorios:['audífonos'],piel:'oscura',pelo:'negro',colores:{ropa:'#2f9e6b',ropaS:'#217650',ropaL:'#52c08c'}}},
 larga:{nombre:'Chica de gorro',arma:{cuerpo:'largo',prenda:'chaqueta',accesorios:['gorro'],pelo:'pelirrojo'}},
 senor:{nombre:'Señor de barba',arma:{cuerpo:'corto',prenda:'camisa',accesorios:['barba','gafas'],piel:'morena',pelo:'negro'}},
 abuela:{nombre:'Abuela',arma:{cuerpo:'coleta',prenda:'chaqueta',accesorios:['gafas'],pelo:'canoso',colores:{ropa:'#3f8a5a',ropaS:'#2c6541',ropaL:'#62ad7c',ropa2:'#f3ead8'}}},
 // (2026-12-06, para la pantalla de elegir personaje: más pieles, peinados y prendas)
 deportista:{nombre:'Deportista',arma:{cuerpo:'corto',prenda:'camiseta',accesorios:['audífonos'],piel:'trigueña',pelo:'negro',colores:{ropa:'#2f6fbf',ropaS:'#21528f',ropaL:'#5590d8',ropa2:'#f2c230'}}},
 rubia:{nombre:'Chica de gafas',arma:{cuerpo:'largo',prenda:'buzo',accesorios:['gafas'],pelo:'rubio',colores:{ropa:'#c2408a',ropaS:'#952c68',ropaL:'#dc6aa8',ropa2:'#ffffff'}}},
 rulos:{nombre:'Chico de rulos',arma:{cuerpo:'rizado',prenda:'chaqueta',accesorios:['gorra'],piel:'morena',pelo:'negro',colores:{gorra:'#2f9e6b',gorraS:'#217650',gorraL:'#52c08c'}}},
 nina:{nombre:'Niña de vestido',arma:{cuerpo:'largo',prenda:'vestido',accesorios:['moño'],piel:'oscura',pelo:'negro',colores:{ropa:'#3fb6c4',ropaS:'#2b8995',ropaL:'#8ad8e0'}}}};
// El diseño de un personaje armado (con los cambios de color que se pidan).
export function disenoDePersonaje(id,colores={}){const Pj=PERSONAJES[id];return Pj?armarPersonaje({...Pj.arma,colores:{...(Pj.arma.colores||{}),...colores}}):null;}

// EL LIMPIO (2026-12-06, Miguel: «que exista uno muy simple, completamente gris, sólo con ojos y sin boca ni nariz, que dé la idea de que está
// limpio para pintar»). Sin paleta propia —la de los grafitis entera queda para pintar—: el bloque gris de la paleta y los dos ojos del frente.
export const LIMPIO={nombre:'Limpio',gris:'#9aa3a8'};
export function personajeLimpio(){const P=paletaDe(null),i=h=>P.indexOf(h),D=nuevoDiseno();D.base=i(LIMPIO.gris);
 const A=pincel(D,{blanco:i('#ffffff'),ojo:i('#16181b')}),ojo=['.nnnn.','bnnwwn','bnnwwn','bnnnnn','bnnnnn','.nnnn.'],M={b:'blanco',n:'ojo',w:'blanco'};
 A.dib(F,6,17,ojo,M);A.dib(F,20,17,espejar(ojo),M);return D;}
