// DE UNA IMAGEN A LA CARA DE UN CUBO (2026-12-05, Miguel: caras premium en estilo E —una textura pixel art que llena todo el frente del
// cubo, sin contorno ni fondo— y «sí, ahora»). Puro, sin three ni navegador: recibe los píxeles RGB(A) de una imagen ya cuadrada (la que
// devuelve un modelo de imagen, 1024 × 1024) y arma el diseño (engine/cubo-diseno.js) con su PALETA PROPIA: los colores salen de la imagen,
// no de la de los grafitis, que juntaba los naranjas y marrones de un gato o un león en el mismo color y borraba los rasgos.
// No arregla nada: LEE la imagen tal como viene —cada celda toma el color de su centro— y la REVISA. Si el modelo dibujó el damero de
// «transparencia», las líneas de la cuadrícula, ruido, un marco o más colores de los que caben, la imagen no viene lista y se descarta: se le
// piden dos o tres opciones por animal y se queda la que pasa.
import {DISENO,CARA,nuevoDiseno,indiceDe,llena} from './cubo-diseno.js';

// celdas: los píxeles de la cara; colores: los que caben en la paleta propia (31 —el 0 es el color base— por el RLE de base 32); juntar: dos
// colores a menos de esta distancia (ΔE en Lab) son el mismo, separado por el JPG —12 medido el 2026-12-05 en la hoja de Nano Banana 2 leída a
// 64 px: con 5 el JPG partía un naranja en 73 «colores»; con 12 quedan de 7 a 24 por cara y los rasgos siguen aparte—; anillo: el borde de la cara de donde sale el color del cubo (el del pelaje).
// damero, lineas, ruido, pocos: los topes de la revisión (medidos el 2026-12-05 sobre las nueve caras de prueba: panda, zorro y gato pasan;
// el perro trae damero, el oso líneas, el conejo y el búho ruido).
export const TEXTURA={celdas:DISENO.cara,colores:31,juntar:12,raros:.0006,anillo:.15,damero:20,lineas:6,ruido:.08,pocos:4,marco:.5};

// (sRGB → Lab, como lo ve el ojo)
const lin=c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;};
const f3=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;
export function aLab(r,g,b){const R=lin(r),G=lin(g),B=lin(b),x=f3((R*.4124+G*.3576+B*.1805)/.95047),y=f3(R*.2126+G*.7152+B*.0722),z=f3((R*.0193+G*.1192+B*.9505)/1.08883);
 return [116*y-16,500*(x-y),200*(y-z)];}
const d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
const hex=c=>'#'+c.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');

// EL COLOR DE CADA CELDA: la imagen se parte en nx × ny bloques y cada uno toma el color que más aparece en su centro (el borde de un bloque
// del dibujo puede caer justo en la línea entre dos celdas, y el JPG ensucia las orillas). px: RGB o RGBA (canales: 3 o 4).
export function celdasDeImagen(px,w,h,nx=TEXTURA.celdas,ny=nx,canales=px.length/(w*h)){const out=[];
 for(let cy=0;cy<ny;cy++)for(let cx=0;cx<nx;cx++){const x0=cx*w/nx,x1=(cx+1)*w/nx,y0=cy*h/ny,y1=(cy+1)*h/ny,mx=(x1-x0)*.25,my=(y1-y0)*.25,cubetas=new Map();
  const pasoX=Math.max(1,(x1-x0-2*mx)/8),pasoY=Math.max(1,(y1-y0-2*my)/8);
  for(let y=y0+my;y<y1-my;y+=pasoY)for(let x=x0+mx;x<x1-mx;x+=pasoX){const i=(Math.floor(y)*w+Math.floor(x))*canales,r=px[i],g=px[i+1],b=px[i+2],k=(r>>3)<<10|(g>>3)<<5|(b>>3);
   const c=cubetas.get(k);if(c){c.n++;c.r+=r;c.g+=g;c.b+=b;}else cubetas.set(k,{n:1,r,g,b});}
  let m=null;for(const c of cubetas.values())if(!m||c.n>m.n)m=c;out.push([m.r/m.n,m.g/m.n,m.b/m.n]);}
 return out;}

// LA PALETA PROPIA, LEÍDA (2026-12-05, Miguel: «no quiero que tú arregles los píxeles sino que Nano Banana te los dé listos»): los colores
// son los que trae la imagen, sin reducirlos ni elegir. Sólo se tratan como uno los que el JPG separó de un mismo color —a menos de `juntar`
// (ΔE)—, del más usado al menos. No hay tope: si la imagen trae más colores de los que caben (31), la revisión la descarta y se pide otra.
// · raros (2026-12-05, el bloque alto): un «color» que cae en menos de esa parte de las celdas es la mezcla del JPG en la orilla entre dos
//   colores —entre la raya verde y la blanca de una camiseta salían 44 así, de 72—; esas celdas van al color común más cercano.
export function paletaDeCeldas(celdas,juntar=TEXTURA.juntar,raros=TEXTURA.raros){const L=celdas.map(c=>aLab(...c)),n=L.length,clave=l=>l.map(v=>Math.round(v/2)).join(',');
 const cuenta=new Map();for(const l of L)cuenta.set(clave(l),(cuenta.get(clave(l))||0)+1);
 const orden=[...L.keys()].sort((a,b)=>cuenta.get(clave(L[b]))-cuenta.get(clave(L[a]))),cen=[],grupo=new Int32Array(n);
 for(const i of orden){let g=cen.findIndex(c=>d2(c,L[i])<juntar*juntar);if(g<0){g=cen.length;cen.push(L[i]);}grupo[i]=g;}
 {const usos=new Int32Array(cen.length);for(const g of grupo)usos[g]++;const tope=Math.max(2,n*raros),comun=[...usos.keys()].filter(g=>usos[g]>=tope);
  if(comun.length){const a=new Int32Array(cen.length).map((_,g)=>usos[g]>=tope?g:comun.reduce((b,c)=>d2(cen[c],cen[g])<d2(cen[b],cen[g])?c:b,comun[0]));
   const nuevo=new Int32Array(cen.length).fill(-1);let k=0;for(const g of comun)nuevo[g]=k++;for(let i=0;i<n;i++)grupo[i]=nuevo[a[grupo[i]]];cen.splice(0,cen.length,...comun.map(g=>cen[g]));}}
 const colores=cen.map(()=>[0,0,0,0]);for(let i=0;i<n;i++){const s=colores[grupo[i]];s[0]+=celdas[i][0];s[1]+=celdas[i][1];s[2]+=celdas[i][2];s[3]++;}
 return {colores:colores.map(s=>[s[0]/s[3],s[1]/s[3],s[2]/s[3]]),grupo};}

// LA REVISIÓN de la imagen (sobre los píxeles crudos y sobre las celdas ya agrupadas):
// · damero: el patrón de «transparencia» dibujado —grises claros que alternan rápido— en las bandas del borde: cuántos saltos de gris a gris
//   por cada 1000 px de banda;
// · lineas: las líneas de la cuadrícula dibujadas —columnas (o filas) más oscuras que sus vecinas a lo LARGO de toda la imagen (la mediana:
//   el borde de un dibujo cruza sólo un tramo)—; cuenta las del lado que menos tiene;
// · ruido: la parte de las celdas distinta de sus cuatro vecinas (el pixel art de verdad viene en bloques de más de una celda);
// · marco: la parte del borde (las dos celdas de afuera) de un color que casi no está en el medio —un fondo o un marco alrededor del
//   dibujo, lo contrario del estilo E: la cara llega al borde—;
// · colores: cuántos quedaron en la paleta (con muy pocos, la cara no tiene rasgos).
export function revisarImagen(px,w,h,grupo,nx=TEXTURA.celdas,ny=nx,canales=px.length/(w*h)){
 const lab=(x,y)=>{const i=(y*w+x)*canales;return aLab(px[i],px[i+1],px[i+2]);};
 let saltos=0,largo=0;
 for(const t of [.02,.05,.08]){const bandas=[[0,Math.floor(h*t),1,0],[0,Math.floor(h*(1-t)),1,0],[Math.floor(w*t),0,0,1],[Math.floor(w*(1-t)),0,0,1]];
  for(const [x0,y0,dx,dy] of bandas){let prev=null;const N=dx?w:h;largo+=N;for(let s=0;s<N;s+=2){const l=lab(x0+dx*s,y0+dy*s),gris=Math.hypot(l[1],l[2])<8;
   if(gris&&prev&&Math.abs(l[0]-prev[0])>15)saltos++;prev=gris?l:null;}}}
 const damero=saltos*1000/largo;
 const L=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)L[y*w+x]=lab(x,y)[0];
 const perfil=(N,M,en)=>{let lineas=0,dentro=false;for(let a=4;a<N-4;a++){const v=[];for(let b=0;b<M;b+=4)v.push(en(a,b)-(en(a-4,b)+en(a+4,b))/2);v.sort((p,q)=>p-q);const med=v[v.length>>1];
   if(med<-3){if(!dentro)lineas++;dentro=true;}else dentro=false;}return lineas;};
 const lineas=Math.min(perfil(w,h,(x,y)=>L[y*w+x]),perfil(h,w,(y,x)=>L[y*w+x]));
 let sueltas=0;for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const v=grupo[y*nx+x];let igual=0;for(const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]])if(a>=0&&b>=0&&a<nx&&b<ny&&grupo[b*nx+a]===v)igual++;if(!igual)sueltas++;}
 const medio=new Map();let nm=0;for(let y=ny>>2;y<ny-(ny>>2);y++)for(let x=nx>>2;x<nx-(nx>>2);x++){medio.set(grupo[y*nx+x],(medio.get(grupo[y*nx+x])||0)+1);nm++;}
 let borde=0,ajeno=0;for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(Math.min(x,y,nx-1-x,ny-1-y)<2){borde++;if((medio.get(grupo[y*nx+x])||0)<nm*.03)ajeno++;}
 const marco=ajeno/borde,ruido=sueltas/(nx*ny),colores=new Set(grupo).size,T=TEXTURA;
 const fallas=[...(damero>T.damero?['damero']:[]),...(lineas>T.lineas?['líneas']:[]),...(ruido>T.ruido?['ruido']:[]),...(colores<T.pocos?['pocos colores']:[]),...(colores>T.colores?['demasiados colores']:[]),...(marco>T.marco?['marco']:[])];
 return {ok:!fallas.length,fallas,damero:+damero.toFixed(1),lineas,ruido:+ruido.toFixed(3),marco:+marco.toFixed(2),colores};}

// LA CARA PREMIUM: el diseño con la imagen (cuadrada) en la cabeza del frente, su paleta propia y el color del pelaje —el más usado en el
// anillo del borde— como color del bloque: el resto queda de ese color.
export function disenoDeImagen(px,w,h,o={}){const T={...TEXTURA,...o},n=T.celdas,canales=px.length/(w*h);
 const celdas=celdasDeImagen(px,w,h,n,n,canales),{colores,grupo}=paletaDeCeldas(celdas,T.juntar),revision=revisarImagen(px,w,h,grupo,n,n,canales);
 if(colores.length>T.colores)return {D:null,revision};
 const anillo=new Map();for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(Math.min(x,y,n-1-x,n-1-y)<n*T.anillo){const g=grupo[y*n+x];anillo.set(g,(anillo.get(g)||0)+1);}
 let pelo=0,m=-1;for(const [g,c] of anillo)if(c>m){m=c;pelo=g;}
 const D=nuevoDiseno();D.pal=[null,...colores.map(hex)];D.base=pelo+1;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const g=grupo[y*n+x];D.g.d[indiceDe(CARA.frente,x,y)]=g===pelo?0:g+1;}
 return {D,revision};}

// EL BLOQUE ENTERO, DE SUS CUATRO LADOS (2026-12-05, Miguel: «bloque alto» y pedir a Nano Banana 2 las texturas): cuatro imágenes —el frente, el
// costado derecho DEL PERSONAJE, la espalda y su costado izquierdo, cada una vista desde afuera, como en una hoja de vistas— leídas a
// DISENO.cara × DISENO.lado cada una, con UNA paleta propia para todo el bloque. Sin retocar: cada celda toma el color de la imagen.
// · el costado derecho del personaje es el lado −x del bloque (CARA.izquierda, que se nombra mirándolo de frente); el izquierdo, el +x;
// · la tapa y la base no vienen en las imágenes: toman el color que más aparece en el borde de arriba (el pelo, la gorra) y en el de abajo de
//   los cuatro lados; el color base —el que se ve de lejos— es el que más aparece en todo el bloque.
export const ORDEN_LADOS=[CARA.frente,CARA.izquierda,CARA.espalda,CARA.derecha];
export function disenoDeLados(paneles,o={}){const T={...TEXTURA,...o},nx=DISENO.cara,ny=DISENO.lado,celdas=[];
 for(const P of paneles)celdas.push(...celdasDeImagen(P.px,P.w,P.h,nx,ny,P.px.length/(P.w*P.h)));
 const {colores,grupo}=paletaDeCeldas(celdas,T.juntar),N=nx*ny;
 const revisiones=paneles.map((P,k)=>revisarImagen(P.px,P.w,P.h,grupo.subarray(k*N,(k+1)*N),nx,ny,P.px.length/(P.w*P.h)));
 if(colores.length>T.colores)return {D:null,revisiones,colores:colores.length};
 const mas=f=>{const c=new Map();for(let k=0;k<paneles.length;k++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(f(y)){const g=grupo[k*N+y*nx+x];c.set(g,(c.get(g)||0)+1);}let m=-1,g0=0;for(const [g,n] of c)if(n>m){m=n;g0=g;}return g0;};
 const todo=mas(()=>true),arriba=mas(y=>y<4),abajo=mas(y=>y>=ny-4);
 const D=nuevoDiseno();D.pal=[null,...colores.map(hex)];D.base=todo+1;const idx=g=>g===todo?0:g+1;
 paneles.forEach((P,k)=>{const c=ORDEN_LADOS[k];for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)D.g.d[indiceDe(c,x,y)]=idx(grupo[k*N+y*nx+x]);});
 llena(D,CARA.tapa,idx(arriba));llena(D,CARA.base,idx(abajo));
 return {D,revisiones,colores:colores.length};}
