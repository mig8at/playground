// CARA PREMIUM: de la imagen de un modelo (una textura pixel art en estilo E: la cara llena todo el cuadro) al diseño del cubo, con su
// paleta propia y la revisión (engine/cubo-imagen.js). Lee la imagen con Python y PIL —el juego no trae decodificador de JPG—.
//   node cara-premium.mjs <imagen>… [--grilla 3x3] [--nombres gato,perro,…] [--vista carpeta] [--json]
//   node cara-premium.mjs --bloque <hoja>… [--vista carpeta] [--json]
// --bloque (2026-12-05, el bloque alto): la hoja trae los cuatro lados en fila —frente, costado derecho del personaje, espalda, costado
// izquierdo— y se corta en cuatro columnas exactas; el bloque entero sale de ahí (engine/cubo-imagen.js disenoDeLados). --vista guarda el lienzo.
// --grilla: la imagen es una hoja de columnas × filas casillas iguales (lo que se le pide a Nano Banana 2) y se corta en partes exactas;
// cada casilla es una cara. No se recorta ni se retoca nada: el dibujo se plasma tal como viene, leído a la resolución del cubo.
// Por cada imagen imprime si pasa (o sus fallas), los colores y el largo del diseño; --vista guarda <nombre>-32.png (la cara a 12×) en esa
// carpeta; --json imprime además el texto del diseño, listo para el servidor (acción `cubo`) o la presencia.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {disenoDeImagen,disenoDeLados} from '../src/engine/cubo-imagen.js';
import {aTextoDiseno,colorDe,CARA,paletaDe,DISENO} from '../src/engine/cubo-diseno.js';

const args=process.argv.slice(2),op=k=>args.includes(k)?args[args.indexOf(k)+1]:null,vista=op('--vista'),json=args.includes('--json');
const [gc,gf]=(op('--grilla')||'1x1').split('x').map(Number),nombres=(op('--nombres')||'').split(',').filter(Boolean);
const imagenes=args.filter((a,i)=>!a.startsWith('--')&&!['--vista','--grilla','--nombres','--juntar'].includes(args[i-1]));
if(!imagenes.length){console.error('uso: node cara-premium.mjs <imagen>… [--vista carpeta] [--json]');process.exit(2);}
const PY='import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB")\nsys.stdout.buffer.write(im.size[0].to_bytes(4,"little")+im.size[1].to_bytes(4,"little")+im.tobytes())';
const leer=f=>{const b=execFileSync('python3',['-I','-c',PY,f],{maxBuffer:64<<20});return {w:b.readUInt32LE(0),h:b.readUInt32LE(4),px:new Uint8Array(b.buffer,b.byteOffset+8,b.length-8)};};
const GUARDA='import sys\nfrom PIL import Image\nd=sys.stdin.buffer.read()\nn=int(sys.argv[2])\nImage.frombytes("RGB",(n,n),d).resize((n*12,n*12),Image.NEAREST).save(sys.argv[1])';

const salida=[];
if(args.includes('--bloque')){for(const f of imagenes){const img=leer(f),nombre=path.basename(f).replace(/\.[^.]+$/,''),paneles=[];
  for(let k=0;k<4;k++){const x0=Math.round(k*img.w/4),x1=Math.round((k+1)*img.w/4),w=x1-x0,px=new Uint8Array(w*img.h*3);for(let y=0;y<img.h;y++)px.set(img.px.subarray((y*img.w+x0)*3,(y*img.w+x1)*3),y*w*3);paneles.push({w,h:img.h,px});}
  const {D,revisiones:RV,colores}=disenoDeLados(paneles),texto=D?aTextoDiseno(D):'';
  console.log(`${D?'✓':'✗'} ${nombre.padEnd(14)} ${colores} colores · ${texto.length} caracteres · ${RV.map((R,k)=>['frente','derecho','espalda','izquierdo'][k]+': '+(R.ok?'pasa':R.fallas.join('+'))).join(' · ')}`);
  if(vista&&D){const W=DISENO.ancho,H=DISENO.alto,P=paletaDe(D),rgb=new Uint8Array(W*H*3);
   for(let i=0;i<W*H;i++){const v=D.g.d[i],hx=v?P[v]:P[D.base];rgb[i*3]=parseInt(hx.slice(1,3),16);rgb[i*3+1]=parseInt(hx.slice(3,5),16);rgb[i*3+2]=parseInt(hx.slice(5,7),16);}
   fs.mkdirSync(vista,{recursive:true});execFileSync('python3',['-I','-c','import sys\nfrom PIL import Image\nd=sys.stdin.buffer.read()\nw,h=int(sys.argv[2]),int(sys.argv[3])\nImage.frombytes("RGB",(w,h),d).resize((w*4,h*4),Image.NEAREST).save(sys.argv[1])',path.join(vista,nombre+'-lienzo.png'),String(W),String(H)],{input:Buffer.from(rgb)});}
  salida.push({imagen:f,nombre,colores,diseno:texto});}
 if(json)console.log(JSON.stringify(salida));process.exit(0);}
// (las casillas de una hoja: partes exactas, sin buscar bordes)
const casillas=(img,base)=>{const out=[];for(let f=0;f<gf;f++)for(let c=0;c<gc;c++){const x0=Math.round(c*img.w/gc),x1=Math.round((c+1)*img.w/gc),y0=Math.round(f*img.h/gf),y1=Math.round((f+1)*img.h/gf),w=x1-x0,h=y1-y0,px=new Uint8Array(w*h*3);
  for(let y=0;y<h;y++)px.set(img.px.subarray(((y0+y)*img.w+x0)*3,((y0+y)*img.w+x1)*3),y*w*3);const k=f*gc+c;out.push({w,h,px,nombre:nombres[k]||(gc*gf>1?`${base}-${k+1}`:base)});}return out;};
for(const f of imagenes)for(const {w,h,px,nombre} of casillas(leer(f),path.basename(f).replace(/\.[^.]+$/,''))){const {D,revision:R}=disenoDeImagen(px,w,h,op('--juntar')?{juntar:+op('--juntar')}:{}),texto=D?aTextoDiseno(D):"";
 console.log(`${R.ok?'✓':'✗'} ${nombre.padEnd(14)} ${R.ok?'pasa':R.fallas.join(', ')} · ${R.colores} colores · damero ${R.damero} · líneas ${R.lineas} · ruido ${R.ruido} · marco ${R.marco} · ${texto.length} caracteres`);
 if(vista&&D){const C=DISENO.cara,P=paletaDe(D),base=P[D.base],rgb=new Uint8Array(C*C*3);
  for(let y=0;y<C;y++)for(let x=0;x<C;x++){const v=colorDe(D,CARA.frente,x,y),hx=v?P[v]:base,i=(y*C+x)*3;rgb[i]=parseInt(hx.slice(1,3),16);rgb[i+1]=parseInt(hx.slice(3,5),16);rgb[i+2]=parseInt(hx.slice(5,7),16);}
  fs.mkdirSync(vista,{recursive:true});execFileSync('python3',['-I','-c',GUARDA,path.join(vista,nombre+'-32.png'),String(C)],{input:Buffer.from(rgb)});}
 salida.push({imagen:f,nombre,...R,diseno:texto});}
if(json)console.log(JSON.stringify(salida));
