<script setup>
/* EL EDITOR DEL MURAL (2026-11-24, Miguel: «que la persona pueda escoger varias secciones y luego le salga una sección 2D fácil de
   trabajar, estilo editor, como un Illustrator o Figma… y que al salir podamos ver cómo va quedando y retomar»). El lienzo plano de un
   diseño —engine/murales.js lienzoDeDiseno: sus paredes juntas, las ventanas y lo que no se eligió como zonas que no se pintan— en
   grande, con sus herramientas:
     · lápiz (L), borrador (E), balde (G), gotero (I, o clic derecho) y mano (H, o la barra espaciadora apretada); el pincel de 1, 2 o 3
       píxeles ([ y ]); la paleta de 15 colores (los números 1–8 eligen los primeros; el 9 muestra todo el edificio y el 0 vuelve a lo elegido);
     · la rueda acerca y aleja hacia el ratón; arrastrar con la mano, con la rueda apretada o con espacio mueve el lienzo;
     · deshacer y rehacer (Ctrl+Z, Ctrl+Mayús+Z o Ctrl+Y), por trazo, hasta HISTORIA pasos;
     · se guarda solo —el borrador, a los AUTOGUARDA ms de dejar de pintar—; «Guardar y salir» vuelve a la ciudad, donde el borrador se ve
       en la pared (sólo quien lo pinta) y se retoma eligiendo esas paredes; «Publicar» lo deja para todos.
   No sabe del servidor: emite guardar, publicar y salir con la grilla ({cols, rows, d}) y el título.
   EL LIENZO LIBRE (2026-12-08, Miguel: «sí, el lienzo libre»): con la prop libre ({rgba}: lo que ya tiene, a todo color) se pinta con
   CUALQUIER color —el selector, los recientes, o los de la paleta como atajo— en vez de los 32 de la paleta; las mismas herramientas,
   espejo y deshacer. Emite entonces {cols, rows, rgba} (views/demo/pintar.js lo manda en baldosas WebP: lib/editorBaldosas.js). */
import {ref,computed,onMounted,onBeforeUnmount,watch} from 'vue';
import {GRAFITI} from '../engine/grafiti.js';

const props=defineProps({libre:{type:Object,default:null},lienzo:{type:Object,required:true},inicial:{type:Object,default:null},titulo:{type:String,default:''},estado:{type:String,default:''},paredes:{type:Number,default:1},publicable:{type:Boolean,default:true},salida:{type:String,default:'Guardar y salir'}});/* (salida: el texto del botón de salir —desde la obra en 3D, «Volver al 3D»: views/demo/obra.js—) */
const emit=defineEmits(['guardar','publicar','salir']);
const HISTORIA=60,AUTOGUARDA=1500,PALETA=GRAFITI.paleta;
const Z=props.lienzo,cols=Z.cols,rows=Z.rows;
const g={cols,rows,d:new Uint8Array(cols*rows)};if(props.inicial?.d?.length===g.d.length)g.d.set(props.inicial.d);
for(let i=0;i<g.d.length;i++)if(!Z.mascara[i])g.d[i]=0;
const titulo=ref(props.titulo||''),herramienta=ref('lapiz'),color=ref(1),pincel=ref(1),grilla=ref(true),espejo=ref(false),cambios=ref(0),cursor=ref(null),zoomPct=ref(100);
const PINCELES=[1,2,3,5];
const lienzo=ref(null),caja=ref(null);let ctx=null,escala=8,ox=0,oy=0,ancho=0,alto=0,espacio=false;
const atras=[],adelante=[];let trazo=null,arrastre=null,forma=null,reloj=null;

// (LO QUE SE VE, en una imagen de un píxel por celda —buffer— que se dibuja escalada y sin suavizar: el edificio desarmado tiene cientos de
// miles de celdas —engine/murales.js lienzoDesplegado—. Por celda, según el contexto: nada; hueco —ventana, puerta, lo que no se pinta—,
// oscuro; pared de otro, atenuada con lo que tenga publicado; lo elegido, claro o con su color. Al pintar se cambian sólo esas celdas)
const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
// (el lienzo libre: un color por celda en 32 bits —r, g, b, a; 0 es nada—, en lugar del número de la paleta. D: lo que se pinta, sea cual sea)
const LIBRE=!!props.libre,L=LIBRE?new Uint8ClampedArray(cols*rows*4):null,L32=LIBRE?new Uint32Array(L.buffer):null;
if(LIBRE){if(props.libre.rgba?.length===L.length)L.set(props.libre.rgba);for(let i=0;i<L32.length;i++)if(!Z.mascara[i])L32[i]=0;}
const D=LIBRE?L32:g.d;
const empaca=h=>{const r=parseInt(h.slice(1,3),16),v=parseInt(h.slice(3,5),16),b=parseInt(h.slice(5,7),16);return ((255<<24)|(b<<16)|(v<<8)|r)>>>0;};
const aHex=v=>'#'+[v&255,(v>>8)&255,(v>>16)&255].map(x=>x.toString(16).padStart(2,'0')).join('');
const colorLibre=ref('#e2433b'),recientes=ref([]);
const valor=()=>LIBRE?empaca(colorLibre.value):color.value,cssColor=()=>LIBRE?colorLibre.value:(PALETA[color.value]||'#fff');
const RGB=PALETA.map(c=>c?hex(c):null),CTX=Z.contexto||null,FONDO=Z.fondo||null,CARAS=Z.caras||[],TAPADAS=Z.tapadas||[],PENTHOUSE=Z.penthouse||[];
const buffer=document.createElement('canvas');buffer.width=cols;buffer.height=rows;const bctx=buffer.getContext('2d'),img=bctx.createImageData(cols,rows);
function rgbDe(i){const k=i%cols,f=(i/cols)|0,t=CTX?CTX[i]:(Z.mascara[i]?3:1);
 if(t===0)return null;if(t===1)return ((k+f)&1)?[58,63,69]:[51,56,62];
 if(t===4)return ((k+f)>>2)&1?[196,52,46]:[168,40,36];
 if(t===5)return ((k+f)>>2)&1?[122,72,170]:[100,56,146];/* (del penthouse: violeta —su fachada no se pinta—) *//* (la tapa un vecino: roja, con franjas —«aquí no se puede pintar»—) */
 if(t===2){const v=FONDO?.[i],b=v?RGB[v]:[196,190,178];return [b[0]*.42+66,b[1]*.42+68,b[2]*.42+72];}
 if(LIBRE){const v=L32[i];return v?[v&255,(v>>8)&255,(v>>16)&255]:(((k>>1)+(f>>1))&1?[233,228,216]:[226,221,208]);}
 const v=g.d[i];return v?RGB[v]:(((k>>1)+(f>>1))&1?[233,228,216]:[226,221,208]);}
function armarBuffer(){const D=img.data;for(let i=0;i<cols*rows;i++){const c=rgbDe(i),o=i*4;if(!c){D[o+3]=0;continue;}D[o]=c[0];D[o+1]=c[1];D[o+2]=c[2];D[o+3]=255;}bctx.putImageData(img,0,0);}
const sucios=new Set();
function limpiar(){for(const i of sucios){const c=rgbDe(i),k=i%cols,f=(i/cols)|0;if(!c){bctx.clearRect(k,f,1,1);continue;}bctx.fillStyle=`rgb(${c[0]},${c[1]},${c[2]})`;bctx.fillRect(k,f,1,1);}sucios.clear();}
// (lo elegido: el rectángulo que cubre sus partes —ahí va la grilla y el encuadre—)
const EB=Z.partes?.length?{c0:Math.min(...Z.partes.map(p=>p.c0)),c1:Math.max(...Z.partes.map(p=>p.c0+p.cols)),f0:Math.min(...Z.partes.map(p=>p.f0)),f1:Math.max(...Z.partes.map(p=>p.f0+p.rows))}:{c0:0,c1:cols,f0:0,f1:rows};
const espejoC=c=>EB.c0+EB.c1-1-c;
function celdasDeForma(a,b,tipo){const out=[];
 if(tipo==='recta'){const n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f),1);for(let k=0;k<=n;k++)out.push({c:Math.round(a.c+(b.c-a.c)*k/n),f:Math.round(a.f+(b.f-a.f)*k/n)});}
 else if(tipo==='rect'){const c0=Math.min(a.c,b.c),c1=Math.max(a.c,b.c),f0=Math.min(a.f,b.f),f1=Math.max(a.f,b.f);
  for(let f=f0;f<=f1;f++)for(let c=c0;c<=c1;c++)out.push({c,f});}
 return out;}
function dibujar(){if(!ctx)return;const c=ctx,dpr=window.devicePixelRatio||1;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#10151f';c.fillRect(0,0,ancho,alto);limpiar();
 const s=escala;zoomPct.value=Math.round(s*12.5);c.imageSmoothingEnabled=false;c.drawImage(buffer,ox,oy,cols*s,rows*s);
 // (la grilla, sólo sobre lo elegido y lo que se ve)
 const x0=Math.max(EB.c0,Math.floor(-ox/s)),y0=Math.max(EB.f0,Math.floor(-oy/s)),x1=Math.min(EB.c1,Math.ceil((ancho-ox)/s)),y1=Math.min(EB.f1,Math.ceil((alto-oy)/s));
 if(grilla.value&&s>=6&&x1>x0&&y1>y0){c.beginPath();for(let k=x0;k<=x1;k++){if(k%10===0)continue;c.moveTo(Math.round(ox+k*s)+.5,oy+y0*s);c.lineTo(Math.round(ox+k*s)+.5,oy+y1*s);}
  for(let f=y0;f<=y1;f++){if(f%10===0)continue;c.moveTo(ox+x0*s,Math.round(oy+f*s)+.5);c.lineTo(ox+x1*s,Math.round(oy+f*s)+.5);}c.strokeStyle='rgba(0,0,0,.12)';c.lineWidth=1;c.stroke();}
 if(grilla.value&&s>=2&&x1>x0&&y1>y0){c.beginPath();for(let k=Math.ceil(x0/10)*10;k<=x1;k+=10){c.moveTo(Math.round(ox+k*s)+.5,oy+y0*s);c.lineTo(Math.round(ox+k*s)+.5,oy+y1*s);}
  for(let f=Math.ceil(y0/10)*10;f<=y1;f+=10){c.moveTo(ox+x0*s,Math.round(oy+f*s)+.5);c.lineTo(ox+x1*s,Math.round(oy+f*s)+.5);}c.strokeStyle='rgba(46,232,138,.45)';c.stroke();}
 // (eje de simetría horizontal cuando está activo)
 if(espejo.value){const xm=ox+(EB.c0+EB.c1)/2*s;c.save();c.strokeStyle='rgba(90,169,255,.85)';c.lineWidth=1.5;c.setLineDash([6,4]);c.beginPath();c.moveTo(xm,oy+EB.f0*s);c.lineTo(xm,oy+EB.f1*s);c.stroke();c.restore();}
 // (previsualización en vivo de línea o rectángulo mientras se arrastra)
 if(forma?.fin){const pts=celdasDeForma(forma.ini,forma.fin,forma.tipo),n=forma.tipo==='recta'?pincel.value:1,a=Math.floor((n-1)/2);
  c.fillStyle=cssColor();c.globalAlpha=.65;
  const pintaPrev=p=>{for(let df=0;df<n;df++)for(let dc=0;dc<n;dc++){const cc=p.c-a+dc,ff=p.f-a+df;if(cc>=0&&ff>=0&&cc<cols&&ff<rows&&Z.mascara[ff*cols+cc])c.fillRect(ox+cc*s,oy+ff*s,s,s);}};
  for(const p of pts){pintaPrev(p);if(espejo.value)pintaPrev({c:espejoC(p.c),f:p.f});}
  c.globalAlpha=1;}
 // (el nombre de cada fachada, encima; y el borde de lo elegido)
 c.font='600 12px Rubik,system-ui';c.fillStyle='#9fb1a8';c.textAlign='left';c.textBaseline='alphabetic';for(const F of CARAS)if(F.cols*s>60)c.fillText(F.nombre,ox+F.c0*s,oy+F.f0*s-8);
 // (el letrero de lo tapado, en el medio de cada tramo rojo, si cabe)
 c.textAlign='center';c.textBaseline='middle';for(const [T,a,b] of [...TAPADAS.map(T=>[T,'AQUÍ NO SE PUEDE PINTAR','La tapa el edificio vecino']),...PENTHOUSE.map(T=>[T,'PENTHOUSE','Su fachada no se pinta'])]){const w=T.cols*s,h=T.rows*s;if(w<70||h<22)continue;const fs=Math.max(9,Math.min(16,w/16,h/3));c.font=`800 ${fs}px Rubik,system-ui`;c.fillStyle='#fff';
  c.fillText(a,ox+(T.c0+T.cols/2)*s,oy+(T.f0+T.rows/2)*s-fs*.55,w-8);c.font=`600 ${fs*.75}px Rubik,system-ui`;c.fillText(b,ox+(T.c0+T.cols/2)*s,oy+(T.f0+T.rows/2)*s+fs*.65,w-8);}
 c.textAlign='left';c.textBaseline='alphabetic';
 c.strokeStyle='#2ee88a';c.lineWidth=2;c.strokeRect(ox+EB.c0*s-1,oy+EB.f0*s-1,(EB.c1-EB.c0)*s+2,(EB.f1-EB.f0)*s+2);
 const p=cursor.value;if(p&&!forma){const usaPincel=herramienta.value==='lapiz'||herramienta.value==='borrador'||herramienta.value==='recta',n=usaPincel?pincel.value:1,a=Math.floor((n-1)/2);
  const dibCursor=pt=>{if(herramienta.value==='lapiz'||herramienta.value==='recta'||herramienta.value==='rect'){c.fillStyle=cssColor();c.globalAlpha=.38;c.fillRect(ox+(pt.c-a)*s,oy+(pt.f-a)*s,n*s,n*s);c.globalAlpha=1;}
   c.strokeStyle='#fff';c.lineWidth=1.5;c.strokeRect(ox+(pt.c-a)*s+.5,oy+(pt.f-a)*s+.5,n*s-1,n*s-1);};
  dibCursor(p);if(espejo.value&&(usaPincel||herramienta.value==='rect'))dibCursor({c:espejoC(p.c),f:p.f});}}
function ajustar(){const r=caja.value.getBoundingClientRect(),dpr=window.devicePixelRatio||1;ancho=r.width;alto=r.height;lienzo.value.width=Math.round(ancho*dpr);lienzo.value.height=Math.round(alto*dpr);lienzo.value.style.width=ancho+'px';lienzo.value.style.height=alto+'px';ctx=lienzo.value.getContext('2d');dibujar();}
// (LAS VISTAS —2026-11-24, Miguel: «que pueda ser varias vistas»—: lo elegido, con un margen; una fachada a la vez —◀ ▶—; o todo el edificio)
const vista=ref('elegido'),caraI=ref(Math.max(0,CARAS.findIndex(F=>EB.c0>=F.c0&&EB.c0<F.c0+F.cols)));
function verCara(d=0){if(!CARAS.length)return;caraI.value=(caraI.value+d+CARAS.length)%CARAS.length;vista.value='fachada';const F=CARAS[caraI.value];encuadrar({c0:F.c0,c1:F.c0+F.cols,f0:F.f0,f1:F.f0+F.rows});}
function encuadrar(todo=false){if(todo===false)vista.value='elegido';else if(todo===true)vista.value='todo';const r=caja.value.getBoundingClientRect(),B=typeof todo==='object'?todo:todo===true?{c0:0,c1:cols,f0:0,f1:rows}:{c0:Math.max(0,EB.c0-6),c1:Math.min(cols,EB.c1+6),f0:Math.max(0,EB.f0-6),f1:Math.min(rows,EB.f1+6)},w=B.c1-B.c0,h=B.f1-B.f0;
 escala=Math.max(.2,Math.min(40,Math.min((r.width-40)/w,(r.height-60)/h)));if(escala>=1)escala=Math.floor(escala);ox=Math.round((r.width-w*escala)/2-B.c0*escala);oy=Math.round((r.height-h*escala)/2-B.f0*escala+10);redibujar();}
const redibujar=()=>dibujar();

const celda=e=>{const r=lienzo.value.getBoundingClientRect(),c=Math.floor((e.clientX-r.left-ox)/escala),f=Math.floor((e.clientY-r.top-oy)/escala);return c>=0&&f>=0&&c<cols&&f<rows?{c,f}:null;};
function ponerUno(p,v,n=pincel.value){const a=Math.floor((n-1)/2);let hubo=false;for(let f=p.f-a;f<p.f-a+n;f++)for(let c=p.c-a;c<p.c-a+n;c++){if(c<0||f<0||c>=cols||f>=rows)continue;const i=f*cols+c;if(!Z.mascara[i]||D[i]===v)continue;D[i]=v;sucios.add(i);hubo=true;}return hubo;}
function poner(p,v,n=pincel.value){let hubo=ponerUno(p,v,n);if(espejo.value)hubo=ponerUno({c:espejoC(p.c),f:p.f},v,n)||hubo;return hubo;}
// (el balde: todo lo del mismo color que se toca de lado, dentro de lo pintable)
function balde(p,v){const i0=p.f*cols+p.c,de=D[i0];if(!Z.mascara[i0]||de===v)return false;const pila=[i0];while(pila.length){const i=pila.pop();if(D[i]!==de||!Z.mascara[i])continue;D[i]=v;sucios.add(i);const c=i%cols,f=(i/cols)|0;if(c>0)pila.push(i-1);if(c<cols-1)pila.push(i+1);if(f>0)pila.push(i-cols);if(f<rows-1)pila.push(i+cols);}return true;}
// (una línea entre dos puntos del trazo: si el ratón va rápido, no quedan huecos)
function linea(a,b,v){let hubo=false;const n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f),1);for(let k=0;k<=n;k++)hubo=poner({c:Math.round(a.c+(b.c-a.c)*k/n),f:Math.round(a.f+(b.f-a.f)*k/n)},v)||hubo;return hubo;}
const empezarTrazo=()=>{trazo={antes:D.slice(),ultimo:null,hubo:false};};
const cerrarTrazo=()=>{if(trazo?.hubo&&LIBRE&&herramienta.value!=='borrador'){const c=colorLibre.value;recientes.value=[c,...recientes.value.filter(x=>x!==c)].slice(0,10);}if(trazo?.hubo){atras.push(trazo.antes);if(atras.length>HISTORIA)atras.shift();adelante.length=0;cambiado();}trazo=null;};
function cambiado(){cambios.value++;clearTimeout(reloj);reloj=setTimeout(()=>emit('guardar',copia(),titulo.value),AUTOGUARDA);}
const copia=()=>LIBRE?{cols,rows,rgba:L.slice()}:{cols,rows,d:g.d.slice()};
function deshacer(){if(!atras.length)return;adelante.push(D.slice());D.set(atras.pop());armarBuffer();cambiado();redibujar();}
function rehacer(){if(!adelante.length)return;atras.push(D.slice());D.set(adelante.pop());armarBuffer();cambiado();redibujar();}

function abajo(e){e.preventDefault();lienzo.value.setPointerCapture?.(e.pointerId);const mano=herramienta.value==='mano'||espacio||e.button===1;
 if(mano){arrastre={x:e.clientX,y:e.clientY,ox,oy};return;}const p=celda(e);if(!p)return;
 if(e.button===2||herramienta.value==='gotero'){const i=p.f*cols+p.c;if(LIBRE){const v=L32[i],f=FONDO?.[i];if(v)colorLibre.value=aHex(v);else if(f&&PALETA[f])colorLibre.value=PALETA[f];}else{const v=g.d[i]||FONDO?.[i];if(v)color.value=v;}/* (también de lo pintado por otros, atenuado alrededor) */if(herramienta.value==='gotero')herramienta.value='lapiz';return;}
 if(herramienta.value==='recta'||herramienta.value==='rect'){forma={tipo:herramienta.value,ini:p,fin:p};redibujar();return;}
 empezarTrazo();if(herramienta.value==='balde'){trazo.hubo=balde(p,valor());if(espejo.value)trazo.hubo=balde({c:espejoC(p.c),f:p.f},valor())||trazo.hubo;cerrarTrazo();redibujar();return;}
 trazo.hubo=poner(p,herramienta.value==='borrador'?0:valor());trazo.ultimo=p;redibujar();}
function mueve(e){if(arrastre){ox=arrastre.ox+e.clientX-arrastre.x;oy=arrastre.oy+e.clientY-arrastre.y;redibujar();return;}const p=celda(e);cursor.value=p;
 if(forma&&p){forma.fin=p;redibujar();return;}
 if(trazo&&p){trazo.hubo=linea(trazo.ultimo||p,p,herramienta.value==='borrador'?0:valor())||trazo.hubo;trazo.ultimo=p;}redibujar();}
function arriba(){arrastre=null;
 if(forma?.fin){empezarTrazo();const pts=celdasDeForma(forma.ini,forma.fin,forma.tipo),n=forma.tipo==='recta'?pincel.value:1;for(const pt of pts)trazo.hubo=poner(pt,valor(),n)||trazo.hubo;forma=null;cerrarTrazo();redibujar();return;}
 forma=null;if(trazo)cerrarTrazo();}
function rueda(e){e.preventDefault();const r=lienzo.value.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top,k=e.deltaY<0?1.2:1/1.2,n=Math.max(.2,Math.min(60,escala*k));ox=mx-(mx-ox)*n/escala;oy=my-(my-oy)*n/escala;escala=n;redibujar();}
function tecla(e){if(e.target.closest?.('input'))return;const k=e.key.toLowerCase();e.stopPropagation();
 if(e.type==='keyup'){if(e.code==='Space')espacio=false;return;}
 if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();e.shiftKey?rehacer():deshacer();return;}if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();rehacer();return;}
 if(e.code==='Space'){espacio=true;e.preventDefault();return;}
 const H={l:'lapiz',b:'lapiz',e:'borrador',u:'recta',r:'rect',g:'balde',i:'gotero',h:'mano'};if(H[k])herramienta.value=H[k];
 if(k==='m')espejo.value=!espejo.value;
 if(k==='['){const idx=PINCELES.indexOf(pincel.value);pincel.value=PINCELES[Math.max(0,(idx<0?0:idx)-1)];}
 if(k===']'){const idx=PINCELES.indexOf(pincel.value);pincel.value=PINCELES[Math.min(PINCELES.length-1,(idx<0?0:idx)+1)];}
 if(/^[1-8]$/.test(k)){if(LIBRE)colorLibre.value=PALETA[+k];else color.value=+k;}/* (el 9: ver todo) */if(k==='0')encuadrar();if(k==='9')encuadrar(true);
 if(e.key==='Escape')salir();redibujar();}
function salir(){clearTimeout(reloj);emit('salir',copia(),titulo.value);}
function publicar(){clearTimeout(reloj);emit('publicar',copia(),titulo.value);}
const pintados=computed(()=>{cambios.value;let n=0;for(let i=0;i<D.length;i++)if(D[i])n++;return n;});
watch([herramienta,color,colorLibre,pincel,grilla,espejo],redibujar);
let ro=null;
onMounted(()=>{armarBuffer();ajustar();encuadrar();ro=new ResizeObserver(()=>{ajustar();redibujar();});ro.observe(caja.value);window.addEventListener('keydown',tecla,true);window.addEventListener('keyup',tecla,true);});
onBeforeUnmount(()=>{ro?.disconnect();window.removeEventListener('keydown',tecla,true);window.removeEventListener('keyup',tecla,true);clearTimeout(reloj);});
const HERR=[['lapiz','Lápiz','L'],['recta','Línea recta','U'],['rect','Rectángulo','R'],['borrador','Borrador','E'],['balde','Balde','G'],['gotero','Gotero','I'],['mano','Mano','H']];
</script>

<template>
 <div class="editor" @contextmenu.prevent>
  <header>
   <input v-model="titulo" class="titulo" maxlength="60" placeholder="Título del mural" @input="cambiado()">
   <span class="dato">{{ cols }} × {{ rows }} px · {{ paredes }} {{ paredes===1?'pared':'paredes' }} · {{ pintados.toLocaleString('es-CO') }} pintados · {{ zoomPct }} %</span>
   <span v-if="LIBRE" class="chip" title="Cualquier color; lo que pintas se ve en la ciudad en vivo">Lienzo libre · en vivo</span>
   <span class="estado">{{ estado }}</span>
   <button @click="deshacer" title="Deshacer (Ctrl+Z)">↶</button><button @click="rehacer" title="Rehacer (Ctrl+Mayús+Z)">↷</button>
   <button :class="{on:grilla}" @click="grilla=!grilla" title="Ver la grilla">#</button>
   <button :class="{on:espejo}" @click="espejo=!espejo" title="Simetría horizontal (M)">⇄</button>
   <span class="vistas"><button :class="{on:vista==='elegido'}" @click="encuadrar()" title="Encuadrar lo elegido (0)">Lo elegido</button><template v-if="CARAS.length"><button @click="verCara(-1)" title="Fachada anterior">◀</button><button :class="{on:vista==='fachada'}" @click="verCara(0)" title="Una fachada a la vez">{{ vista==='fachada'?CARAS[caraI].nombre:'Por fachada' }}</button><button @click="verCara(1)" title="Fachada siguiente">▶</button><button :class="{on:vista==='todo'}" @click="encuadrar(true)" title="Ver todo el edificio (9)">Todo</button></template></span>
   <button class="sale" @click="salir">{{ salida }}</button>
   <button class="publica" :disabled="!publicable||!pintados" @click="publicar">Publicar</button>
  </header>
  <aside class="herramientas">
   <button v-for="[id,t,k] in HERR" :key="id" :class="{on:herramienta===id}" :title="t+' ('+k+')'" @click="herramienta=id">
    <svg v-if="id==='lapiz'" viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else-if="id==='recta'" viewBox="0 0 24 24"><path d="M5 19L19 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="5" cy="19" r="2" fill="currentColor"/><circle cx="19" cy="5" r="2" fill="currentColor"/></svg>
    <svg v-else-if="id==='rect'" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
    <svg v-else-if="id==='borrador'" viewBox="0 0 24 24"><path d="M8 20h12M5 15l8-9 6 6-6 7H9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else-if="id==='balde'" viewBox="0 0 24 24"><path d="M5 10l6-6 7 7-6 6a2 2 0 0 1-3 0l-4-4a2 2 0 0 1 0-3zM19 15s2 2.4 2 3.5a2 2 0 0 1-4 0c0-1.1 2-3.5 2-3.5z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
    <svg v-else-if="id==='gotero'" viewBox="0 0 24 24"><path d="M14 4l6 6-2 2-6-6zM12 8l-7 7v4h4l7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else viewBox="0 0 24 24"><path d="M8 13V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 6-5.5 6S7 18.5 5 15l-1-2a1.5 1.5 0 0 1 2.5-1.5L8 13z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
   </button>
   <div class="pincel" title="Tamaño del pincel ([ y ])"><button v-for="n in PINCELES" :key="n" :class="{on:pincel===n}" :title="n+' px'" @click="pincel=n"><i :style="{width:Math.min(18,n*3+3)+'px',height:Math.min(18,n*3+3)+'px'}"></i></button></div>
  </aside>
  <div ref="caja" class="area"><canvas ref="lienzo" @pointerdown="abajo" @pointermove="mueve" @pointerup="arriba" @pointerleave="cursor=null;redibujar()" @wheel="rueda"></canvas></div>
  <footer>
   <label v-if="LIBRE" class="libre" title="Cualquier color: el lienzo libre"><input type="color" v-model="colorLibre" @input="herramienta=['borrador','gotero','mano'].includes(herramienta)?'lapiz':herramienta"><span>{{ colorLibre }}</span></label>
   <button v-for="c in (LIBRE?recientes:[])" :key="'r'+c" class="color reciente" :class="{on:colorLibre===c}" :style="{background:c}" :title="'Reciente: '+c" @click="colorLibre=c;if(herramienta==='borrador'||herramienta==='gotero'||herramienta==='mano')herramienta='lapiz'"></button>
   <span v-if="LIBRE" class="sep"></span>
   <button v-for="(c,i) in PALETA" v-show="i>0" :key="i" class="color" :class="{on:LIBRE?colorLibre===c:color===i}" :style="{background:c}" :title="'Color '+i+(i<9?' ('+i+')':'')" @click="LIBRE?(colorLibre=c):(color=i);herramienta=['borrador','gotero','mano'].includes(herramienta)?'lapiz':herramienta"></button>
   <span class="ayuda"><template v-if="CARAS.length">Lo claro es lo tuyo; lo atenuado, el resto; rojo lo tapa un vecino<template v-if="PENTHOUSE.length">; violeta es penthouse</template> · </template>Rueda: acercar · espacio: mover · clic derecho: color · M: espejo · Esc: guardar</span>
  </footer>
 </div>
</template>

<style scoped>
.editor{position:fixed;inset:0;z-index:50;pointer-events:auto;display:grid;grid-template-columns:60px 1fr;grid-template-rows:auto 1fr auto;background:#0f141e;color:#f4f1ea;font:14px 'Rubik Variable','Rubik',system-ui,sans-serif}
header{grid-column:1/3;display:flex;align-items:center;gap:8px;padding:9px 14px;flex-wrap:wrap;border-bottom:1px solid rgba(255,255,255,.1);background:rgba(16,22,34,.96);backdrop-filter:blur(12px)}
.titulo{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:#fff;border-radius:10px;padding:6px 11px;font:600 14px 'Rubik Variable','Rubik',system-ui;min-width:210px;transition:border-color .15s,background .15s}
.titulo:focus{outline:none;border-color:#2ee88a;background:rgba(255,255,255,.11)}
.dato{opacity:.75;font-size:12px;font-variant-numeric:tabular-nums}.vistas{display:flex;gap:4px}.vistas button{padding:6px 9px}.estado{margin-left:auto;font-size:12px;color:#7ff0b4;font-weight:500}
header button,.herramientas button{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#eef0ee;border-radius:9px;padding:6px 10px;cursor:pointer;font:600 13px 'Rubik Variable','Rubik',system-ui;transition:background .15s,border-color .15s,transform .12s}
header button:hover:not(:disabled),.herramientas button:hover:not(:disabled){background:rgba(255,255,255,.13);border-color:rgba(255,255,255,.25)}
header button.on,.herramientas button.on{background:#2ee88a;border-color:#2ee88a;color:#0f2a1d;box-shadow:0 0 12px rgba(46,232,138,.28)}
.sale{background:rgba(255,255,255,.1)}.publica{background:#2ee88a!important;border-color:#2ee88a!important;color:#0f2a1d!important;font-weight:700}.publica:disabled{opacity:.4;cursor:default;box-shadow:none}
.herramientas{display:flex;flex-direction:column;gap:6px;padding:10px 8px;border-right:1px solid rgba(255,255,255,.1);background:rgba(16,22,34,.96)}
.herramientas button{padding:7px;display:grid;place-items:center}.herramientas svg{width:20px;height:20px}
.pincel{display:flex;flex-direction:column;gap:5px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.1)}.pincel button{height:30px}.pincel i{display:block;background:currentColor;border-radius:2px}
.area{position:relative;overflow:hidden;cursor:crosshair}.area canvas{display:block;touch-action:none}
footer{grid-column:1/3;display:flex;align-items:center;gap:7px;padding:9px 14px;border-top:1px solid rgba(255,255,255,.1);background:rgba(16,22,34,.96);flex-wrap:wrap}
.color{width:28px;height:28px;border-radius:8px;border:2px solid rgba(255,255,255,.22);cursor:pointer;transition:transform .12s,border-color .12s}.color:hover{transform:scale(1.12);border-color:#fff}.color.on{border-color:#fff;transform:scale(1.1);box-shadow:0 0 0 2px #2ee88a}
.ayuda{margin-left:auto;font-size:11.5px;opacity:.65}
.libre{display:flex;align-items:center;gap:7px;padding:3px 9px 3px 3px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);cursor:pointer;font:600 12px 'Rubik Variable','Rubik',system-ui;font-variant-numeric:tabular-nums}
.libre input{width:34px;height:28px;border:0;padding:0;background:none;cursor:pointer}.sep{width:1px;height:22px;background:rgba(255,255,255,.15);margin:0 3px}
.chip{font-size:12px;font-weight:600;padding:4px 9px;border-radius:999px;background:rgba(90,169,255,.16);color:#9cc9ff;border:1px solid rgba(90,169,255,.35)}
</style>
