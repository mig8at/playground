// CÓMO ANDAN LAS BALDOSAS (2026-12-08, Miguel: «mide lo de las baldosas a ver cómo anda» —servidor/pieles.mjs escribirBaldosas,
// views/demo/baldosas.js—). El mismo peor caso que medir-pieles —todas las fachadas de la ciudad pintadas con arte detallado, en alta
// definición— y el mismo arreglo (un servidor de desarrollo propio con datos temporales), pero con baldosas de 128 px en tres detalles, un
// atlas de tamaño fijo y sólo lo que se ve. Desde el 2026-12-08 (Miguel: «que sea un conjunto: el diseño completo del primer piso al último»)
// por PIEZA —la fachada entera de cada edificio, o una pared de casa— y con el arte de prueba CONTINUO sobre cada fachada (no pared por pared:
// así parecían parches por piso). Se mide, con el avance a la vista (avance.mjs):
//  · LA PIEL DE UN EDIFICIO: cuánto pesa entera —todas sus fachadas— en cada detalle (la menor, la del medio, la mayor);
//  · LLEGAR: desde que abre la ciudad hasta que todo lo que se ve está con su detalle —«asentado»—: tiempo, baldosas, bytes, cuadros/s;
//  · GIRAR: una vuelta entera en 8 pasos de 45°, 2 s cada uno: lo que se pide en cada uno;
//  · CAMINAR: 200 m por la calle, 10 m por segundo: lo que se pide por metro y si quedan baldosas por llegar;
//  · la memoria: el atlas (fijo) y cuántos lugares se usaron y se soltaron.
// LA DENSIDAD (2026-12-08, Miguel: «¿qué tal si duplicamos la densidad de píxel para que las obras sean más bonitas?»): --densidad=2 mide
// píxeles de la mitad (2,5 cm: cada pieza con el doble de columnas y de filas, la máscara agrandada); --arte=detallado (lo peor: degradados
// y trama a esa densidad) o --arte=grueso (pixel art con la punta de 2 × 2: el arte a 5 cm, agrandado).
// UNA IMAGEN DE VERDAD (2026-12-08, Miguel: «carga una imagen de internet, digamos un gato, cuádrala en la piel bajando el pixelaje para que
// case, y mira cómo se ve de 5 a 2,5»): --imagen=<archivo.ppm> la pone en cada fachada de edificio —la cubre entera, recortada al centro—: cada
// píxel del muro es el promedio de los de la imagen que le caen, con el color más parecido de la paleta del juego (GRAFITI.paleta, 32); las
// ventanas y las puertas quedan transparentes, como de verdad. --plano=<png>: la fachada que tiene la cámara delante, en plano.
// --rapido: sólo llegar (sin girar ni caminar).
// A TODO COLOR (2026-12-08, Miguel, sobre un lienzo estilo Paint: «sí, pruébalo»): --color=<calidad 1–100> pone la imagen sin la paleta —el
// promedio tal cual— y escribe las baldosas en WebP con esa calidad (servidor/pieles.mjs escribirBaldosasColor); las codifica el navegador,
// como lo haría el editor. Las paredes de casas llevan el arte de prueba con los colores de la paleta. Desde el mismo día, el formato va por
// obra: las piezas de pocos colores salen en PNG de paleta sin pérdida, y el resto en WebP (se reporta cuánto pesa cada formato). --plano sale entonces a todo color.
// LOS AVISOS (2026-12-08, Miguel: «que le diga cada vez que cambie qué cambió, sólo el número de baldosa; lo desactualizado se pide al
// caminar o girar»): --avisos, al llegar, pinta por el servidor (POST /api/baldosas/pintar, con MYCITY_BALDOSAS_PRUEBA=1; servidor/pieles.mjs
// crearBaldosasVivas) un cuadro en una baldosa que se ve y otro en una pieza de atrás, y comprueba: que el aviso llega, que lo visible se
// actualiza sin caer al detalle grueso, que lo de atrás NO se pide hasta girar, y que al ir a verlo llega. Después, 100 trazos seguidos en
// piezas al azar: cuánto pesan los avisos y cuánto se baja. Sale con 1 si algo no se cumple. Desde el mismo día, los avisos son sólo de lo
// cercano (AVISOS.cerca): una pieza lejana pintada NO avisa; al ir hacia ella, llega; de los 100 trazos sólo avisan los de cerca.
// EL EDITOR CODIFICA (2026-12-08, Miguel: «que el editor mande sus WebP ya codificados»): con --color, el trazo de lo que se ve lo hace el
// editor en el navegador (lib/editorBaldosas.js): sus baldosas viajan en WebP y se guardan tal cual; se comprueba que la baldosa servida,
// decodificada, cuadra con la que sale del original (el mismo cálculo: engine/baldosas-calculo.js).
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/medir-baldosas.mjs [--densidad=1|2] [--arte=detallado|grueso] [--imagen=<ppm>] [--color=<calidad>] [--plano=<png>] [--rapido] [--avisos] [--red=0 | 20] [--captura=<png>] [--json]
import {createServer} from 'vite';
import net from 'node:net';
import {escribirBaldosas,escribirBaldosasColor,pngPaleta,pngRGBA,celdaDe,celdasCerca,AVISOS} from '../../servidor/pieles.mjs';
import {vacio,GRAFITI} from '../../src/engine/grafiti.js';
import {abrirNavegador} from './navegador.mjs';
import {crearAvance} from './avance.mjs';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';

const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const AVISOS_=A.includes('--avisos');if(AVISOS_)process.env.MYCITY_BALDOSAS_PRUEBA='1';
const COLOR=op('color',null)!=null?Math.max(1,Math.min(100,+op('color',70))):null,IMAGEN=op('imagen',null),PLANO=op('plano',null),RAPIDO=A.includes('--rapido'),DENS=Math.max(1,Math.round(+op('densidad',1))),ARTE=op('arte','detallado'),RED=+op('red',0),CAPTURA=op('captura',null),JSONSAL=A.includes('--json'),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const log=(...a)=>{if(!JSONSAL)console.log(...a);},mb=b=>(b/1048576).toFixed(2)+' MB',espera=ms=>new Promise(r=>setTimeout(r,ms));
const azar=s=>()=>{s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x6d2b79f5|0;return ((s^s>>>13)>>>0)/4294967296;};
// (una imagen PPM —P6— : {w, h, d: RGB})
function leerPPM(f){const b=readFileSync(f);let i=0;const esp=c=>c===32||c===10||c===13||c===9;const tok=()=>{for(;;){while(esp(b[i]))i++;if(b[i]===35){while(b[i]!==10)i++;continue;}break;}let t='';while(!esp(b[i]))t+=String.fromCharCode(b[i++]);return t;};
 if(tok()!=='P6')throw Error('la imagen tiene que ser PPM (P6)');const w=+tok(),h=+tok();tok();i++;return {w,h,d:b.subarray(i,i+w*h*3)};}
const RGB=GRAFITI.paleta.map(c=>c&&[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
// (el color más parecido de la paleta —la distancia «redmean»: pesa el verde, como el ojo—)
const masParecido=(r,g,b)=>{let m=1,dm=Infinity;for(let k=1;k<RGB.length;k++){const q=RGB[k];if(!q)continue;const rm=(r+q[0])/2,dr=r-q[0],dg=g-q[1],db=b-q[2],d=(2+rm/256)*dr*dr+4*dg*dg+(2+(255-rm)/256)*db*db;if(d<dm){dm=d;m=k;}}return m;};
// (la imagen en una pieza: la cubre entera, recortada al centro; cada píxel, el promedio de los de la imagen que le caen)
function imagenEn(IM,cols,rows,M){const g=vacio(cols,rows),s=Math.max(cols/IM.w,rows/IM.h),ox=(IM.w-cols/s)/2,oy=(IM.h-rows/s)/2;
 for(let f=0;f<rows;f++){const y0=Math.floor(oy+f/s),y1=Math.max(y0+1,Math.floor(oy+(f+1)/s));for(let c=0;c<cols;c++){if(!M[f*cols+c])continue;const x0=Math.floor(ox+c/s),x1=Math.max(x0+1,Math.floor(ox+(c+1)/s));let r=0,gg=0,b=0,n=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*IM.w+x)*3;r+=IM.d[i];gg+=IM.d[i+1];b+=IM.d[i+2];n++;}g.d[f*cols+c]=masParecido(r/n,gg/n,b/n);}}
 return g;}
const IM=IMAGEN?leerPPM(IMAGEN):null;
// (lo mismo a todo color: RGBA, alfa 0 donde no se pinta)
function imagenEnColor(IM,cols,rows,M){const o=new Uint8Array(cols*rows*4),s=Math.max(cols/IM.w,rows/IM.h),ox=(IM.w-cols/s)/2,oy=(IM.h-rows/s)/2;
 for(let f=0;f<rows;f++){const y0=Math.floor(oy+f/s),y1=Math.max(y0+1,Math.floor(oy+(f+1)/s));for(let c=0;c<cols;c++){if(!M[f*cols+c])continue;const x0=Math.floor(ox+c/s),x1=Math.max(x0+1,Math.floor(ox+(c+1)/s));let r=0,gg=0,b=0,n=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*IM.w+x)*3;r+=IM.d[i];gg+=IM.d[i+1];b+=IM.d[i+2];n++;}const k=(f*cols+c)*4;o[k]=r/n;o[k+1]=gg/n;o[k+2]=b/n;o[k+3]=255;}}
 return o;}
// (índices de la paleta → RGBA)
const aColor=d=>{const o=new Uint8Array(d.length*4);for(let i=0;i<d.length;i++){const q=RGB[d[i]];if(d[i]&&q){o[i*4]=q[0];o[i*4+1]=q[1];o[i*4+2]=q[2];o[i*4+3]=255;}}return o;};
// (el codificador: WebP en el navegador —OffscreenCanvas.convertToBlob—, de a varias baldosas por viaje)
let codificadas=0;const codificadorWebP=(pag,q)=>async l=>{const t0=Date.now(),r=JSON.parse(await pag.evaluar(`(async()=>{const L=${JSON.stringify(l.map(t=>({w:t.w,h:t.h,b:Buffer.from(t.rgba.buffer,t.rgba.byteOffset,t.rgba.length).toString('base64')})))};
 const de64=async b=>new Uint8ClampedArray(await (await fetch('data:application/octet-stream;base64,'+b)).arrayBuffer()),a64=bl=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.readAsDataURL(bl);});
 const out=[];for(const t of L){const c=new OffscreenCanvas(t.w,t.h),x=c.getContext('2d');x.putImageData(new ImageData(await de64(t.b),t.w,t.h),0,0);const bl=await c.convertToBlob({type:'image/webp',quality:${q/100}});if(bl.type!=='image/webp')throw Error('este navegador no codifica WebP');out.push(await a64(bl));}
 return JSON.stringify(out);})()`,{tiempo:120000})).map(b=>Buffer.from(b,'base64'));codificadas+=l.length;if(codificadas%960<l.length)AV.dato(`${codificadas} baldosas codificadas (${Date.now()-t0} ms las últimas ${l.length})`);return r;};
// (el arte de una pieza entera —cols × rows, con su máscara—: un solo diseño de abajo arriba)
function arte(cols,rows,M,semilla,k=1){const L={cols,rows},g=vacio(cols,rows),r=azar(semilla),fondo=1+Math.floor(r()*15),a=(.01+r()*.03)/k,b=(.01+r()*.03)/k,ph=r()*6;/* (k: la densidad —el mismo dibujo en el mundo, con la trama a la escala del píxel—) */
 for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++){if(!M[f*L.cols+c])continue;const v=(Math.sin(c*a+ph)+Math.sin(f*b)+Math.sin((c+f)*a*.7))/3,t=(v+1)/2*6+((c+f)%2?.25:-.25)+(r()-.5)*.6;g.d[f*L.cols+c]=1+Math.max(0,Math.min(14,Math.floor(t)+fondo%8));}
 return g;}
const AV=crearAvance(`medir-baldosas${DENS>1?'-x'+DENS:''}${COLOR?'-color':''}`,{total:900}),DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));process.env.MYCITY_DATOS=DATOS;process.on('exit',()=>{try{rmSync(DATOS,{recursive:true,force:true});}catch{}});/* (también si avance.mjs corta por tiempo: no deja la carpeta en /tmp) */let servidor=null,nav=null;const S={red:RED||null};
const libre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const MEDIDOR=`(()=>{const d=window.__demo,M=window.__mm={dt:[],calls:0,k:0,ult:0};const I=d.renderer.info,o=I.reset.bind(I);I.reset=()=>{M.calls+=I.render.calls;M.k++;o();};const f=t=>{if(M.ult)M.dt.push(t-M.ult);M.ult=t;requestAnimationFrame(f);};requestAnimationFrame(f);return 1;})()`;
const LEER=`(()=>{const M=window.__mm,s=M.dt.reduce((a,b)=>a+b,0),q=Float64Array.from(M.dt).sort(),r={fps:+(M.dt.length/(s/1000||1)).toFixed(1),peor:q.length?+q.at(-1).toFixed(0):null,llamadas:Math.round(M.calls/Math.max(1,M.k))};M.dt=[];M.calls=0;M.k=0;return JSON.stringify(r);})()`;
const SIN_AYUDA=`(()=>{const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);return 1;})()`;
const A0={x:147.5,z:90,yaw:2.2};
// (los avisos: ver el encabezado)
const fallas=[];const chequeo=(ok,txt)=>{log(`    ${ok?'✓':'✗'} ${txt}`);if(!ok)fallas.push(txt);};
async function avisos({p,piezas,PUERTO}){
 const info=(id,f,i,j)=>p.evaluar(`JSON.stringify(window.__demo.baldosaInfo(${JSON.stringify(id)},${f},${i},${j}))`).then(JSON.parse),est=async()=>JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.baldosas)`));
 const pintar=async(id,x,y,w,h,rgb)=>{const b=Buffer.alloc(w*h*4);for(let k=0;k<w*h;k++){b[k*4]=rgb[0];b[k*4+1]=rgb[1];b[k*4+2]=rgb[2];b[k*4+3]=255;}const t=performance.now();
  const r=await fetch(`http://127.0.0.1:${PUERTO}/api/baldosas/pintar`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ciudad:'1|3',pieza:id,x,y,w,h,rgba:b.toString('base64')})});if(!r.ok)throw Error('pintar: '+r.status+' '+await r.text());return {...await r.json(),ms:performance.now()-t};};
 const pintarEditor=async(id,x,y,w,h,rgb)=>JSON.parse(await p.evaluar(`(async()=>{const {crearEditorBaldosas}=await import('/src/lib/editorBaldosas.js');window.__ed??=crearEditorBaldosas({ciudad:'1|3',calidad:${COLOR||70}});const w=${w},h=${h},b=new Uint8Array(w*h*4);for(let k=0;k<w*h;k++){b[k*4]=${rgb[0]};b[k*4+1]=${rgb[1]};b[k*4+2]=${rgb[2]};b[k*4+3]=255;}return JSON.stringify(await window.__ed.pintar(${JSON.stringify(id)},{x:${x},y:${y},w,h,rgba:b}));})()`,{tiempo:60000}));
 const hasta=async(fn,ms)=>{const t=performance.now();for(;;){const v=await fn();if(v)return {v,ms:performance.now()-t};if(performance.now()-t>ms)return {v:null,ms:null};await espera(50);}};
 AV.paso('avisos: la conexión lista',{limite:30});const con=await hasta(()=>p.evaluar('!!window.__demo.vecinos.conectado'),20000);chequeo(!!con.v,'la conexión permanente está abierta');await espera(1500);
 // (1) UNA BALDOSA QUE SE VE: la de la fachada de delante que está cargada en ×1
 AV.paso('avisos: pintar lo que se ve',{limite:30});const px=A0.x-Math.sin(A0.yaw)*15,pz=A0.z-Math.cos(A0.yaw)*15,F=piezas.filter(P=>P.id[0]==='F').sort((a,b)=>Math.hypot(a.muro.c.x-px,a.muro.c.z-pz)-Math.hypot(b.muro.c.x-px,b.muro.c.z-pz))[0];
 const C=F.cols*DENS,Rw=F.rows*DENS;let T=null;for(let j=0;j<Math.ceil(Rw/128)&&!T;j++)for(let i=0;i<Math.ceil(C/128)&&!T;i++){const q=await info(F.id,1,i,j);if(q?.cargada)T={i,j,q};}
 chequeo(!!T,`hay una baldosa ×1 cargada en la fachada de delante (${F.id})`);if(!T)return;
 let e0=await est();const r1=await (COLOR?pintarEditor:pintar)(F.id,T.i*128+30,T.j*128+30,60,60,[230,20,40]),k1=`${F.id}-1-${T.i}-${T.j}`,v1=r1.c.find(c=>c[0]===k1)?.[1];
 log(`  pinté 60×60 px en ${k1}${COLOR?' desde el editor':''}: el servidor rehízo ${r1.c.length} baldosas (${r1.c.map(c=>c[0].split('-').slice(-3,-2)[0]).map(f=>'×'+f).join(', ')}) en ${r1.ms.toFixed(0)} ms · ${r1.formato?`del editor ${r1.formato.editor}, en PNG ${r1.formato.png}`:''}${COLOR?` · el editor mandó ${r1.baldosas} WebP, ${(r1.bytes/1024).toFixed(1)} KB`:''}`);
 const a1=await hasta(async()=>(await est()).avisos>e0.avisos,5000);let vieja=false;
 const c1=await hasta(async()=>{const q=await info(F.id,1,T.i,T.j);if(q.vieja)vieja=true;return q.v===v1&&q.cargada;},8000);const e1=await est();
 chequeo(a1.ms!=null&&a1.ms<=2500,`el aviso llegó a los ${a1.ms!=null?(a1.ms/1000).toFixed(2)+' s':'— (no llegó)'} (cada tic de pintura es de 1 s)`);
 chequeo(c1.ms!=null,`la baldosa nueva está en el atlas a los ${c1.ms!=null?((a1.ms+c1.ms)/1000).toFixed(2)+' s':'— (no llegó)'} del trazo · se bajaron ${e1.pedidas-e0.pedidas} baldosas, ${((e1.bytes-e0.bytes)/1024).toFixed(1)} KB · el aviso pesó ${e1.bytesAvisos-e0.bytesAvisos} bytes`);
 chequeo(vieja||c1.ms===0,'mientras llegaba, se dibujó la versión vieja (no cayó al detalle grueso)');
 if(COLOR){chequeo(r1.formato?.editor>0&&!r1.formato.png&&String(v1).endsWith('.webp'),`las baldosas del editor se guardaron en WebP (versión ${v1}; ${r1.formato?.png??'—'} en PNG)`);
  const q=await info(F.id,1,T.i,T.j),cu=JSON.parse(await p.evaluar(`(async()=>{const {baldosaDe}=await import('/src/engine/baldosas-calculo.js'),M=await window.__ed.original(${JSON.stringify(F.id)}),E=baldosaDe(M,1,${T.i},${T.j},false);
   const r=await fetch('/pieles/1-3/b/${q.k}'),tipo=r.headers.get('content-type'),bm=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'}),c=new OffscreenCanvas(bm.width,bm.height),x=c.getContext('2d');x.drawImage(bm,0,0);const D=x.getImageData(0,0,bm.width,bm.height).data;
   let dif=0,n=0,alfa=0;for(let k=0;k<D.length;k+=4){if((D[k+3]>127)!==(E.rgba[k+3]>127)){alfa++;continue;}if(!E.rgba[k+3])continue;n++;dif+=(Math.abs(D[k]-E.rgba[k])+Math.abs(D[k+1]-E.rgba[k+1])+Math.abs(D[k+2]-E.rgba[k+2]))/3;}
   return JSON.stringify({tipo,ancho:bm.width,alto:bm.height,esperado:[E.tc,E.tr],dif:+(dif/(n||1)).toFixed(2),alfa,n});})()`));
  const r1b=await pintarEditor(F.id,T.i*128+40,T.j*128+40,30,30,[20,200,80]);{const vb=r1b.c.find(c=>c[0]===k1)?.[1];await hasta(async()=>{const q=await info(F.id,1,T.i,T.j);return q.v===vb&&q.cargada;},6000);await espera(1200);}/* (que llegue antes de seguir: si no, su aviso cae en lo de atrás) */log(`  un segundo trazo desde el editor (con el original ya en memoria): ${r1b.ms.toFixed(0)} ms, ${r1b.baldosas} WebP, ${(r1b.bytes/1024).toFixed(1)} KB · el primero tardó ${r1.ms.toFixed(0)} ms con el original (${(JSON.parse(await p.evaluar(`(async()=>{const M=await window.__ed.original(${JSON.stringify(F.id)});return JSON.stringify(M.cols*M.rows);})()`))/1000).toFixed(0)} mil píxeles)`);
  chequeo(cu.tipo==='image/webp'&&cu.ancho===cu.esperado[0]&&cu.alto===cu.esperado[1]&&cu.alfa===0&&cu.dif<8,`la baldosa servida (${cu.tipo}, ${cu.ancho}×${cu.alto}) cuadra con la del original: ${cu.alfa} píxeles con otro alfa, ${cu.dif} de diferencia media de color en 255 (la pérdida del WebP ${COLOR})`);}
 // (2) UNA PIEZA DE ATRÁS: una fachada que da la espalda a la cámara, cerca
 AV.paso('avisos: pintar lo de atrás',{limite:40});const cam={x:A0.x,z:A0.z},H=piezas.filter(P=>P.id[0]==='F'&&P.id!==F.id&&((cam.x-P.muro.c.x)*P.muro.n[0]+(cam.z-P.muro.c.z)*P.muro.n[1])<0).sort((a,b)=>Math.hypot(a.muro.c.x-cam.x,a.muro.c.z-cam.z)-Math.hypot(b.muro.c.x-cam.x,b.muro.c.z-cam.z))[0];
 e0=await est();const r2=await pintar(H.id,20,20,60,60,[20,90,230]),k2=`${H.id}-1-0-0`,v2=r2.c.find(c=>c[0]===k2)?.[1];
 const a2=await hasta(async()=>(await est()).avisos>e0.avisos,5000);await espera(2000);const q2=await info(H.id,1,0,0),e2=await est();
 chequeo(a2.ms!=null&&q2.v===v2,`el aviso de ${H.id} llegó y anotó la versión nueva (${q2.v})`);
 chequeo(!q2.cargada&&!q2.pedida&&e2.pedidas===e0.pedidas,`lo de atrás no se pidió (${e2.pedidas-e0.pedidas} pedidas en 2 s)`);
 // (girar e ir a verla: delante de su fachada, a 12 m, mirándola)
 const n=H.muro.n,yaw=Math.atan2(n[0],n[1]),gx=H.muro.c.x+n[0]*12,gz=H.muro.c.z+n[1]*12;/* (n: [x, z]) */
 await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${gx};d.player.z=${gz};d.player.feet=0;d.euler.set(0,${yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);
 const c2=await hasta(async()=>{const q=await info(H.id,1,0,0);return q.v===v2&&q.cargada;},10000);
 chequeo(c2.ms!=null,`al ir a verla, la baldosa nueva llegó en ${c2.ms!=null?(c2.ms/1000).toFixed(2)+' s':'— (no llegó)'}`);
 // (2b) UNA PIEZA LEJANA —su celda fuera de AVISOS.cerca—: no avisa; al ir hacia ella, llega
 AV.paso('avisos: pintar lejos',{limite:40});{const cerca=new Set(celdasCerca(gx,gz)),L=piezas.filter(P=>!P.muro.plano&&P.cols*DENS>=16&&P.rows*DENS>=16&&!cerca.has(celdaDe(P.muro.c.x,P.muro.c.z)))/* (la más lejana: una fachada o una pared de casa del monte) */.sort((a,b)=>Math.hypot(b.muro.c.x-gx,b.muro.c.z-gz)-Math.hypot(a.muro.c.x-gx,a.muro.c.z-gz))[0];
  if(!L)chequeo(false,`hay una pieza lejos (${piezas.filter(P=>!cerca.has(celdaDe(P.muro.c.x,P.muro.c.z))).length} fuera de ${AVISOS.cerca} m)`);else{e0=await est();const lw=Math.min(60,L.cols*DENS),lh=Math.min(60,L.rows*DENS),r3=await pintar(L.id,0,0,lw,lh,[240,200,20]),k3=`${L.id}-1-0-0`,v3=r3.c.find(c=>c[0]===k3)?.[1];await espera(2500);const q3=await info(L.id,1,0,0),e4=await est();
   chequeo(e4.avisos===e0.avisos&&q3.v!==v3,`lo de lejos (${L.id}, a ${Math.round(Math.hypot(L.muro.c.x-gx,L.muro.c.z-gz))} m) no avisó en 2,5 s (${e4.avisos-e0.avisos} avisos)`);
   const n3=L.muro.n;await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${L.muro.c.x+L.muro.n[0]*12};d.player.z=${L.muro.c.z+L.muro.n[1]*12};d.player.feet=0;d.euler.set(0,${Math.atan2(n3[0],n3[1])},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.reiniciarBaldosas();return 1;})()`);const ped0=(await est()).pedidas;
   let tAv=null;const t3=performance.now(),c3=await hasta(async()=>{const q=await info(L.id,1,0,0);if(tAv==null&&q.v===v3)tAv=performance.now()-t3;return q.v===v3&&q.cargada;},12000);
   chequeo(c3.ms!=null,`al ir hacia ella, el aviso llegó en ${tAv!=null?(tAv/1000).toFixed(2)+' s':'—'} y la baldosa en ${c3.ms!=null?(c3.ms/1000).toFixed(2)+' s':'— (no llegó)'}${await (async()=>{await hasta(async()=>(await est()).asentado!=null,15000);const x=await est();return `; cada pieza con algo a los ${x.conAlgo!=null?(x.conAlgo/1000).toFixed(2)+' s':'—'}; lo de cerca completo a los ${x.asentadoCerca!=null?(x.asentadoCerca/1000).toFixed(2)+' s':'—'}; todo lo que se ve allá, a los ${x.asentado!=null?(x.asentado/1000).toFixed(2)+' s':'—'} (${x.pedidas-ped0} baldosas)`;})()} (la posición viaja cada ~2 s y el aviso sale cada 1 s)`);}}
 // (3) 100 TRAZOS SEGUIDOS en piezas al azar —como 100 personas pintando un trazo cada una—: cuánto pesan los avisos, cuánto se baja
 AV.paso('avisos: 100 trazos',{limite:120});await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);await espera(3000);
 e0=await est();const az=azar(7),ms=[],unicas=new Set(),cerca0=new Set(celdasCerca(A0.x,A0.z)),unicasCerca=new Set();let cambiadas=0,cambiadasCerca=0;const t0=performance.now();
 for(let k=0;k<100;k++){const P=piezas[Math.floor(az()*piezas.length)],cc=P.cols*DENS,rr=P.rows*DENS,w=Math.min(24,cc),h=Math.min(24,rr);const r=await pintar(P.id,Math.floor(az()*(cc-w+1)),Math.floor(az()*(rr-h+1)),w,h,[Math.floor(az()*255),Math.floor(az()*255),Math.floor(az()*255)]);ms.push(r.ms);cambiadas+=r.c.length;for(const c of r.c)unicas.add(c[0]);if(cerca0.has(celdaDe(P.muro.c.x,P.muro.c.z))){cambiadasCerca+=r.c.length;for(const c of r.c)unicasCerca.add(c[0]);}}
 const dur=(performance.now()-t0)/1000;await espera(2500);const e3=await est();ms.sort((a,b)=>a-b);
 log(`  100 trazos en ${dur.toFixed(1)} s: el servidor tardó ${ms[50].toFixed(1)} ms por trazo (mediana; el peor ${ms[99].toFixed(0)}) y rehízo ${cambiadas} baldosas`);
 log(`    al jugador: ${e3.avisos-e0.avisos} avisos con ${e3.cambiadas-e0.cambiadas} baldosas, ${e3.bytesAvisos-e0.bytesAvisos} bytes (${((e3.bytesAvisos-e0.bytesAvisos)/(e3.cambiadas-e0.cambiadas||1)).toFixed(0)} por baldosa) · se bajaron ${e3.pedidas-e0.pedidas} baldosas, ${((e3.bytes-e0.bytes)/1024).toFixed(1)} KB (sólo lo que ve)`);
 {const n=e3.cambiadas-e0.cambiadas;chequeo(n>=unicasCerca.size&&n<=cambiadasCerca,`llegaron sólo las de cerca: ${n} de ${unicas.size} rehechas (${unicasCerca.size} en las ${cerca0.size} celdas a menos de ${AVISOS.cerca} m)`);}
 if(fallas.length){log(`  ✗ ${fallas.length} cosas no se cumplieron`);process.exitCode=1;}}
try{
 AV.paso('levantar el servidor de desarrollo',{limite:60});const PUERTO=await libre();servidor=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'error',server:{port:PUERTO,strictPort:true,host:'127.0.0.1',hmr:false}});await servidor.listen();
 const URL0=`http://127.0.0.1:${PUERTO}/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=medir-baldosas`;
 AV.paso('abrir el navegador',{limite:30});nav=await abrirNavegador({ancho:1280,alto:800,args:['--disable-gpu-vsync','--disable-frame-rate-limit']});
 AV.paso('abrir la ciudad y armar sus piezas',{limite:240});let p=await nav.abrir(URL0);
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,500));return 1;})()`,{tiempo:200000});
 // (las piezas, armadas en la página con lo del juego: cada fachada de edificio con engine/murales.js lienzoDeDiseno —todas sus paredes:
 // la fachada de piso a techo—; cada pared de casa, sola. La máscara —1 se pinta— viaja por tramos alternados, empezando por los ceros)
 const piezas=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,PM=d.plan.entero||d.plan,{lienzoDeDiseno}=await import('/src/engine/murales.js'),{lienzoDe,mascaraDe}=await import('/src/engine/grafiti.js');
  const tramos=m=>{const out=[];let v=0,n=0;for(let i=0;i<m.length;i++){const x=m[i]?1:0;if(x===v)n++;else{out.push(n);v=x;n=1;}}out.push(n);return out;};
  const ws=d.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote!=null),fach=new Map(),sueltas=[];for(const w of ws){if(typeof w.lote!=='number'||w.plano){sueltas.push(w);continue;}const k=w.lote+'-'+w.codigo;(fach.get(k)||fach.set(k,[]).get(k)).push(w);}
  const out=[];for(const [k,l] of fach){const Z=lienzoDeDiseno(PM,l),F=Z.muro;out.push({id:'F'+k,lote:l[0].lote,paredes:l.length,cols:Z.cols,rows:Z.rows,m:tramos(Z.mascara),muro:{c:F.c,n:F.n,y0:F.y0||0,ancho:F.ancho,alto:F.alto,sale:F.sale},u0:Z.u0,vb:Z.y0});}
  for(const w of sueltas){const L=lienzoDe(w);out.push({id:w.numero,lote:w.lote,paredes:1,cols:L.cols,rows:L.rows,m:tramos(mascaraDe(w)),muro:{c:w.c,n:w.n,y0:w.y0,ancho:w.ancho,alto:w.alto,sale:w.sale,plano:w.plano},u0:L.du,vb:L.dy});}
  return JSON.stringify(out);})()`,{tiempo:120000}));await p.cerrar();
 AV.paso('hacer las baldosas',{limite:COLOR?600:240});const enc=COLOR?await nav.abrir('about:blank'):null;
 const deTramos=(t,n)=>{const m=new Uint8Array(n);let i=0,v=0;for(const k of t){if(v)m.fill(1,i,i+k);i+=k;v^=1;}return m;};
 // (otra densidad: la pieza con DENS veces más columnas y filas —el mismo tamaño en el mundo—, la máscara agrandada; el arte, a esa densidad
 // —detallado— o a 5 cm y agrandado —grueso: la punta de DENS × DENS—)
 const agrandar=(d,cols,rows,k)=>{if(k===1)return d;const o=new Uint8Array(cols*k*rows*k);for(let f=0;f<rows*k;f++)for(let c=0;c<cols*k;c++)o[f*cols*k+c]=d[((f/k)|0)*cols+((c/k)|0)];return o;};
 const semilla=P=>(P.id.length*7919+[...P.id].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7))>>>0;
 const grillas=new Map();/* (lo pintado de cada pieza: para --plano) */
 const hechas=piezas.map(P=>{const M=deTramos(P.m,P.cols*P.rows),C=P.cols*DENS,Rw=P.rows*DENS;let d;
  if(COLOR&&IM&&P.id[0]==='F'){const rgba=imagenEnColor(IM,C,Rw,agrandar(M,P.cols,P.rows,DENS));grillas.set(P.id,{cols:C,rows:Rw,rgba,muro:P.muro});return {id:P.id,lote:P.lote,cols:C,rows:Rw,rgba,muro:P.muro,u0:P.u0,vb:P.vb};}
  if(IM&&P.id[0]==='F'){d=imagenEn(IM,C,Rw,agrandar(M,P.cols,P.rows,DENS)).d;grillas.set(P.id,{cols:C,rows:Rw,d,muro:P.muro});}
  else if(ARTE==='grueso'||DENS===1){const g=arte(P.cols,P.rows,M,semilla(P));d=agrandar(g.d,P.cols,P.rows,DENS);}
  else{const MM=agrandar(M,P.cols,P.rows,DENS),g=arte(C,Rw,MM,semilla(P),DENS);d=g.d;}
  return COLOR||AVISOS_?{id:P.id,lote:P.lote,cols:C,rows:Rw,rgba:aColor(d),muro:P.muro,u0:P.u0,vb:P.vb}:{id:P.id,lote:P.lote,cols:C,rows:Rw,d,muro:P.muro,u0:P.u0,vb:P.vb};});
 const I=COLOR||AVISOS_?await escribirBaldosasColor(DATOS,'1|3',hechas,{px:.05/DENS,maestros:AVISOS_,codificar:COLOR?codificadorWebP(enc,COLOR):async()=>{throw Error('sin --color no hay codificador WebP');}}):escribirBaldosas(DATOS,'1|3',hechas,{px:.05/DENS});if(enc)await enc.cerrar();
 if(PLANO&&grillas.size){/* (la fachada que tiene delante la cámara de la captura —a 15 m de A0, hacia donde mira—) */const px=147.5-Math.sin(2.2)*15,pz=90-Math.cos(2.2)*15;let mejor=null,dm=Infinity;
  for(const [id,g] of grillas){const d=Math.hypot(g.muro.c.x-px,g.muro.c.z-pz);if(d<dm){dm=d;mejor=[id,g];}}if(mejor){writeFileSync(PLANO,mejor[1].rgba?pngRGBA(mejor[1].cols,mejor[1].rows,mejor[1].rgba):pngPaleta(mejor[1].cols,mejor[1].rows,mejor[1].d));log(`  la fachada en plano: ${mejor[0]}, ${mejor[1].cols}×${mejor[1].rows} píxeles → ${PLANO}`);}}
 const fachadas=piezas.filter(P=>P.id[0]==='F'),paredesN=piezas.reduce((a,P)=>a+P.paredes,0);
 // (la piel de cada edificio: la suma de sus fachadas, por detalle)
 const porEdificio=new Map();for(const P of fachadas){const e=I.piezas[P.id],q=porEdificio.get(P.lote)||porEdificio.set(P.lote,{fachadas:0,b:{},n:{}}).get(P.lote);q.fachadas++;for(const f of I.niveles){q.b[f]=(q.b[f]||0)+e.bytes[f];q.n[f]=(q.n[f]||0)+String(e.b[f]).split(',').filter(Boolean).length;}}
 const ed=[...porEdificio.values()],pieles={};for(const f of I.niveles){const o=ed.map(q=>[q.b[f],q.n[f]]).sort((a,b)=>a[0]-b[0]);pieles[f]={menor:o[0],medio:o[o.length>>1],mayor:o.at(-1)};}
 S.baldosas={piezas:piezas.length,fachadas:fachadas.length,paredes:paredesN,edificios:ed.length,archivos:I.archivos,bytes:I.bytes,porNivel:I.porNivel,pieles};
 log(`Baldosas por pieza · densidad ${(5/DENS).toFixed(1)} cm por píxel${COLOR?` · a todo color, WebP calidad ${COLOR}`:''}${DENS>1&&!IM?`, arte ${ARTE}`:''} · ciudad 1|3 · ${paredesN} paredes de afuera, todas pintadas, en ${piezas.length} piezas (${fachadas.length} fachadas enteras de ${ed.length} edificios y ${piezas.length-fachadas.length} paredes de casas) · ${I.archivos} baldosas, ${mb(I.bytes)} · ${Object.entries(I.porNivel).map(([f,v])=>`×${f}: ${v.archivos} (${mb(v.bytes)})`).join(' · ')}`);
 if(I.porFormato)log(`  POR OBRA (hasta ${255} colores, PNG de paleta sin pérdida; más, WebP): ${Object.entries(I.porFormato).map(([k,v])=>`${k}: ${v.piezas} piezas, ${v.archivos} baldosas, ${mb(v.bytes)}`).join(' · ')}`);
 log(`  LA PIEL ENTERA DE UN EDIFICIO (todas sus fachadas): ${I.niveles.map(f=>`×${f}: ${['menor','medio','mayor'].map(k=>`${(pieles[f][k][0]/1024).toFixed(0)} KB en ${pieles[f][k][1]}`).join(' / ')}`).join(' · ')}  (menor / del medio / mayor)`);
 AV.paso('abrir la ciudad con baldosas',{limite:240});p=await nav.abrir(URL0+'&baldosas=1');
 if(RED){await p.cdp('Network.enable');await p.cdp('Network.emulateNetworkConditions',{offline:false,latency:30,downloadThroughput:RED*125000,uploadThroughput:RED*125000/4});}
 await p.evaluar(`(async()=>{for(let i=0;i<480&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,250));return 1;})()`,{tiempo:200000});await p.evaluar(SIN_AYUDA);
 await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.reiniciarBaldosas?.();return 1;})()`);
 await p.evaluar(MEDIDOR);const est=async()=>JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.baldosas)`));
 // LLEGAR
 AV.paso('llegar: hasta que lo que se ve esté completo',{limite:180});const llegar=[];let e=null;
 for(let s=1;s<=120;s++){await espera(1000);e=await est();const c=JSON.parse(await p.evaluar(LEER));llegar.push({s,listas:e.listas,bytes:e.bytes,faltan:e.faltan,dibujadas:e.dibujadas,...c});AV.dato(`${e.listas} baldosas · ${mb(e.bytes)} · faltan ${e.faltan} · ${c.fps} cuadros/s · peor ${c.peor} ms`);if(e.asentado!=null)break;}
 S.llegar={msPiezas:e.msPiezas,asentado:e.asentado,tIndice:e.tIndice,tPrimera:e.tPrimera,listas:e.listas,bytes:e.bytes,visibles:e.visibles,dibujadas:e.dibujadas,serie:llegar};
 await espera(3000);S.quieto=JSON.parse(await p.evaluar(LEER));
 if(CAPTURA)writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));
 if(AVISOS_){await avisos({p,piezas,PUERTO});AV.fin();throw Object.assign(Error('avisos'),{rapido:true});}
 if(RAPIDO){AV.fin();log(`  LLEGAR: lo de cerca completo a los ${e.asentadoCerca!=null?(e.asentadoCerca/1000).toFixed(2)+' s':'—'} · todo lo que se ve completo a los ${S.llegar.asentado!=null?(S.llegar.asentado/1000).toFixed(1)+' s':'—'} · ${S.llegar.listas} baldosas, ${mb(S.llegar.bytes)} · quieto: ${S.quieto.fps} cuadros/s · ${e.pedidas} pedidas, ${e.errores} errores${p.errores.length?' · la página: '+[...new Set(p.errores)].slice(0,3).join(' · '):''}`);throw Object.assign(Error('rápido'),{rapido:true});}
 // GIRAR
 AV.paso('girar: una vuelta en 8 pasos',{limite:120});const girar=[];
 for(let k=1;k<=8;k++){const b0=(await est()).bytes,n0=(await est()).listas;await p.evaluar(`(()=>{const d=window.__demo;d.euler.set(0,${A0.yaw}+${k}*Math.PI/4,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);d.reiniciarBaldosas();return 1;})()`);
  await espera(2000);const x=await est(),c=JSON.parse(await p.evaluar(LEER));girar.push({paso:k,grados:k*45,nuevas:x.listas-n0,bytes:x.bytes-b0,faltan:x.faltan,asentado:x.asentado,...c});AV.dato(`${k*45}° · ${x.listas-n0} nuevas (${mb(x.bytes-b0)}) · faltan ${x.faltan} · ${c.fps} cuadros/s · peor ${c.peor} ms`);}
 S.girar=girar;
 // CAMINAR
 AV.paso('caminar 200 m',{limite:120});const caminar=[];const dx=-Math.sin(A0.yaw),dz=-Math.cos(A0.yaw);let b0=(await est()).bytes;
 for(let m=10;m<=200;m+=10){const n0=(await est()).listas;await p.evaluar(`(()=>{const d=window.__demo;d.player.x=${A0.x}+${dx}*${m};d.player.z=${A0.z}+${dz}*${m};d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);
  await espera(1000);const x=await est(),c=JSON.parse(await p.evaluar(LEER));caminar.push({m,nuevas:x.listas-n0,bytes:x.bytes,faltan:x.faltan,...c});}
 const fin=await est();S.caminar={metros:200,bytes:fin.bytes-b0,serie:caminar};AV.dato(`200 m · ${mb(fin.bytes-b0)} · faltan al final ${fin.faltan}`);
 S.memoria={atlas:'4096×4096',mb:4096*4096*4/1048576,lugares:fin.lugares,usados:fin.listas-fin.soltadas,soltadas:fin.soltadas};S.total={pedidas:fin.pedidas,listas:fin.listas,bytes:fin.bytes,errores:fin.errores};
 S.erroresPagina=[...new Set(p.errores)].slice(0,5);AV.fin();
 log(`  LLEGAR: índice a los ${(S.llegar.tIndice/1000).toFixed(2)} s · ubicar las piezas ${S.llegar.msPiezas} ms · la primera baldosa a los ${(S.llegar.tPrimera/1000).toFixed(2)} s · todo lo que se ve completo a los ${S.llegar.asentado!=null?(S.llegar.asentado/1000).toFixed(1)+' s':'— (no se asentó)'} · ${S.llegar.listas} baldosas, ${mb(S.llegar.bytes)} · ${S.llegar.visibles} paredes a la vista, ${S.llegar.dibujadas} rectángulos`);
 log(`    segundo  baldosas  MB     faltan  cuadros/s  peor ms  llamadas`);for(const x of llegar)log(`    ${String(x.s).padStart(7)}  ${String(x.listas).padStart(8)}  ${(x.bytes/1048576).toFixed(2).padStart(5)}  ${String(x.faltan).padStart(6)}  ${String(x.fps).padStart(9)}  ${String(x.peor).padStart(7)}  ${String(x.llamadas).padStart(8)}`);
 log(`    quieto, ya completo: ${S.quieto.fps} cuadros/s, peor ${S.quieto.peor} ms, ${S.quieto.llamadas} llamadas`);
 log(`  GIRAR: ${girar.map(g=>`${g.grados}° +${g.nuevas} (${(g.bytes/1024).toFixed(0)} KB, ${g.fps} c/s)`).join(' · ')}`);
 log(`  CAMINAR 200 m: ${mb(S.caminar.bytes)} (${(S.caminar.bytes/200/1024).toFixed(1)} KB por metro) · faltan al final ${fin.faltan} · cuadros/s ${Math.min(...caminar.map(c=>c.fps))}–${Math.max(...caminar.map(c=>c.fps))} · peor ${Math.max(...caminar.map(c=>c.peor))} ms`);
 log(`  MEMORIA: el atlas, ${S.memoria.mb} MB fijos · ${S.memoria.usados} de ${S.memoria.lugares} lugares en uso, ${S.memoria.soltadas} soltados · en total ${fin.listas} baldosas, ${mb(fin.bytes)}, ${fin.errores} errores`);
 if(S.erroresPagina.length)log('  errores de la página:',S.erroresPagina.join(' · '));
 if(JSONSAL)console.log(JSON.stringify(S,null,1));}
catch(e){if(!e.rapido)throw e;}
finally{await nav?.cerrar();await servidor?.close();rmSync(DATOS,{recursive:true,force:true});}
process.exit(process.exitCode||0);
