// LAS CARAS PREMIUM, MEDIDAS (2026-12-05, Miguel: caras en estilo E —una textura pixel art que llena todo el frente del cubo— y «sí, ahora»).
// En node, sin navegador ni modelo de imagen (las imágenes se dibujan acá):
//  · la paleta propia (engine/cubo-diseno.js): un diseño con sus colores va y vuelve por su texto igual; sin paleta, el texto es el de antes;
//    un índice fuera de su paleta, un color mal escrito o más de 31 colores no se aceptan; el servidor (base en memoria) lo guarda y lo devuelve;
//  · de imagen a cara (engine/cubo-imagen.js): una cara limpia de 1024 px, con el ruido de un JPG, pasa la revisión; el color del cubo es el del
//    pelaje y los ojos, la nariz y el hocico quedan donde estaban, cada uno con su color (dos naranjas vecinos no se juntan);
//  · la revisión descarta las fallas del modelo: el damero de «transparencia» alrededor, las líneas de la cuadrícula, el ruido de textura y un
//    marco o fondo alrededor de la cara.
// Uso: node harness/pruebas/validar-cara-premium.mjs
import {abrir} from '../../servidor/pintura.mjs';
import * as M from '../../src/engine/cubo-diseno.js';
import {disenoDeImagen} from '../../src/engine/cubo-imagen.js';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const R={};

// LA PALETA PROPIA
{const D=M.nuevoDiseno();D.pal=[null,'#c8742f','#2a1a10','#f3e2c4'];D.base=1;M.llena(D,M.CARA.frente,3);M.pinta(D,M.CARA.frente,5,5,2);
 const t=M.aTextoDiseno(D),D2=M.deTextoDiseno(t);R.texto=t.length;
 if(!t.endsWith('~c8742f,2a1a10,f3e2c4'))falla('el texto no lleva la paleta propia al final',{t:t.slice(-40)});
 if(!D2||D2.g.d.some((v,i)=>v!==D.g.d[i])||D2.base!==1||D2.pal?.join()!==D.pal.join())falla('el diseño con paleta no vuelve igual de su texto',{t:t.slice(0,60)});
 if(M.colorBaseDe(D2,'#ffffff')!=='#c8742f')falla('el color base no sale de la paleta propia',{c:M.colorBaseDe(D2,'#ffffff')});
 const P=M.aRGBA(D2,'#ffffff'),W=M.DISENO.ancho,H=M.DISENO.alto,i=((H-1-0)*W+0)*4;if(P[i]!==0xc8||P[i+1]!==0x74||P[i+2]!==0x2f)falla('los píxeles del color base no son los de su paleta',{rgb:[P[i],P[i+1],P[i+2]]});
 if(M.pinta(D,M.CARA.frente,0,0,4))falla('se pudo pintar un color fuera de la paleta propia',{});
 const sin=M.aTextoDiseno(M.disenoDeFabrica());if(sin.split('~').length!==3)falla('un diseño sin paleta cambió de texto',{sin:sin.slice(0,30)});
 const malo=t.replace(/~[^~]*$/,'~c8742f,2a1a10');if(M.validarDiseno(malo).ok)falla('se aceptó un índice fuera de la paleta propia',{});
 if(M.validarDiseno(t.replace('c8742f','c8742g')).ok)falla('se aceptó un color mal escrito',{});
 const muchos=t.replace(/~[^~]*$/,'~'+Array.from({length:32},(_,k)=>(k*7).toString(16).padStart(6,'0')).join(','));if(M.validarDiseno(muchos).ok)falla('se aceptaron más de 31 colores',{});
 const B=abrir(':memory:'),C='1|3',g=B.cubo({ciudad:C,usuario:'ana',diseno:t}),c=B.cubos({ciudad:C,usuario:'beto',usuarios:['ana']});
 if(!g.ok||c.cubos?.ana?.d!==t)falla('el servidor no guardó o no devolvió el diseño con paleta',{g,c:c.cubos?.ana?.d?.slice(-30)});
 if(B.cubo({ciudad:C,usuario:'ana',diseno:malo}).ok)falla('el servidor guardó un índice fuera de la paleta',{});B.cerrar();}

// DE IMAGEN A CARA: una cara de zorro de 16 × 16 bloques llevada a 1024 px, con ruido de JPG
const N=1024,B16=N/16,U=M.DISENO.cara/32,PC=N/M.DISENO.cara;// (U: píxeles de la cara por unidad de 32; PC: píxeles de la imagen por celda)
const COL={pelo:[214,110,40],pelo2:[230,140,60],crema:[245,232,210],ojo:[30,20,15],nariz:[60,35,25]};
function cara(o={}){const px=new Uint8Array(N*N*3);let s=7;const azar=()=>(s=(s*1103515245+12345)>>>0)/4294967296;
 const bloque=(bx,by)=>{if(bx<=3&&by<=3&&(bx+by)<=3)return COL.pelo2;if(bx>=12&&by<=3&&(15-bx+by)<=3)return COL.pelo2;
  if(by>=10&&bx>=3&&bx<=12)return COL.crema;if(by>=6&&by<=7&&(bx===4||bx===5||bx===10||bx===11))return COL.ojo;if(by===9&&bx>=7&&bx<=8)return COL.nariz;return COL.pelo;};
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let c=bloque(Math.floor(x/B16),Math.floor(y/B16));
  if(o.damero&&(x<N*.12||y<N*.12||x>=N*.88||y>=N*.88))c=((x>>5)+(y>>5))%2?[200,200,200]:[60,60,60];
  if(o.marco&&(x<N*.1||y<N*.1||x>=N*.9||y>=N*.9))c=[40,90,160];
  if(o.lineas&&(x%B16<3||y%B16<3))c=c.map(v=>v*.7);
  if(o.ruido){const cx=Math.floor(x/PC),cy=Math.floor(y/PC),h=((cx*73856093)^(cy*19349663))>>>0;if(h%5===0)c=h%2?COL.crema:COL.ojo;}
  const i=(y*N+x)*3,j=(azar()-.5)*10;px[i]=c[0]+j;px[i+1]=c[1]+j;px[i+2]=c[2]+j;}
 return px;}
{const {D,revision:V}=disenoDeImagen(cara(),N,N),P=M.paletaDe(D),en=(x,y)=>{const v=M.colorDe(D,M.CARA.frente,x,y);return v?P[v]:P[D.base];};
 R.limpia=V;const hx=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join(''),cerca=(h,c)=>Math.abs(parseInt(h.slice(1,3),16)-c[0])+Math.abs(parseInt(h.slice(3,5),16)-c[1])+Math.abs(parseInt(h.slice(5,7),16)-c[2])<18;
 if(!V.ok)falla('una cara limpia no pasa la revisión',V);
 if(!cerca(P[D.base],COL.pelo))falla('el color del cubo no es el del pelaje',{base:P[D.base]});
 for(const [x,y,c,n] of [[9*U,13*U,COL.ojo,'ojo'],[15*U,19*U,COL.nariz,'nariz'],[16*U,26*U,COL.crema,'hocico'],[U,U,COL.pelo2,'oreja']])if(!cerca(en(x,y),c))falla(`el ${n} no quedó en su lugar con su color`,{x,y,hay:en(x,y),quiere:hx(c)});
 if(cerca(en(U,U),COL.pelo))falla('los dos naranjas se juntaron en uno',{});
 for(const c of [M.CARA.espalda,M.CARA.tapa,M.CARA.derecha])if(M.colorDe(D,c,10*U,10*U)!==0)falla('los otros lados no quedan del color del cubo',{c});
 const t=M.aTextoDiseno(D);R.bytes=t.length;if(!M.validarDiseno(t).ok)falla('la cara premium no se puede guardar',{});}
R.malas={};
for(const [k,f] of [['damero','damero'],['lineas','líneas'],['ruido','ruido'],['marco','marco']]){const {revision:V}=disenoDeImagen(cara({[k]:1}),N,N);R.malas[k]=V.fallas.join('+')||'pasa';if(!V.fallas.includes(f))falla(`la revisión no ve ${f}`,V);}

console.log(`cara premium · paleta propia: ${R.texto} caracteres, vuelve igual y el servidor la guarda · la cara limpia: ${R.limpia?.ok?'pasa':'NO pasa'} (${R.limpia?.colores} colores, ${R.bytes} caracteres) · con fallas: ${Object.entries(R.malas).map(([k,v])=>k+' → '+v).join(', ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
