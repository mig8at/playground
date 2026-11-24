<script setup>
/* EL EDITOR DEL MURAL (2026-11-24, Miguel: «que la persona pueda escoger varias secciones y luego le salga una sección 2D fácil de
   trabajar, estilo editor, como un Illustrator o Figma… y que al salir podamos ver cómo va quedando y retomar»). El lienzo plano de un
   diseño —engine/murales.js lienzoDeDiseno: sus paredes juntas, las ventanas y lo que no se eligió como zonas que no se pintan— en
   grande, con sus herramientas:
     · lápiz (L), borrador (E), balde (G), gotero (I, o clic derecho) y mano (H, o la barra espaciadora apretada); el pincel de 1, 2 o 3
       píxeles ([ y ]); la paleta de 15 colores (los números 1–9 eligen los primeros);
     · la rueda acerca y aleja hacia el ratón; arrastrar con la mano, con la rueda apretada o con espacio mueve el lienzo;
     · deshacer y rehacer (Ctrl+Z, Ctrl+Mayús+Z o Ctrl+Y), por trazo, hasta HISTORIA pasos;
     · se guarda solo —el borrador, a los AUTOGUARDA ms de dejar de pintar—; «Guardar y salir» vuelve a la ciudad, donde el borrador se ve
       en la pared (sólo quien lo pinta) y se retoma eligiendo esas paredes; «Publicar» lo deja para todos.
   No sabe del servidor: emite guardar, publicar y salir con la grilla ({cols, rows, d}) y el título. */
import {ref,computed,onMounted,onBeforeUnmount,watch} from 'vue';
import {GRAFITI} from '../engine/grafiti.js';

const props=defineProps({lienzo:{type:Object,required:true},inicial:{type:Object,default:null},titulo:{type:String,default:''},estado:{type:String,default:''},paredes:{type:Number,default:1},publicable:{type:Boolean,default:true}});
const emit=defineEmits(['guardar','publicar','salir']);
const HISTORIA=60,AUTOGUARDA=1500,PALETA=GRAFITI.paleta;
const Z=props.lienzo,cols=Z.cols,rows=Z.rows;
const g={cols,rows,d:new Uint8Array(cols*rows)};if(props.inicial?.d?.length===g.d.length)g.d.set(props.inicial.d);
for(let i=0;i<g.d.length;i++)if(!Z.mascara[i])g.d[i]=0;
const titulo=ref(props.titulo||''),herramienta=ref('lapiz'),color=ref(1),pincel=ref(1),grilla=ref(true),cambios=ref(0),cursor=ref(null);
const lienzo=ref(null),caja=ref(null);let ctx=null,escala=8,ox=0,oy=0,ancho=0,alto=0,espacio=false;
const atras=[],adelante=[];let trazo=null,arrastre=null,reloj=null;

// (el dibujo: el fondo, la pared —clara—, lo que no se pinta —rayado—, lo pintado, la grilla y el píxel bajo el ratón)
function dibujar(){if(!ctx)return;const c=ctx,dpr=window.devicePixelRatio||1;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#1b1e22';c.fillRect(0,0,ancho,alto);
 const s=escala,x0=Math.max(0,Math.floor(-ox/s)),y0=Math.max(0,Math.floor(-oy/s)),x1=Math.min(cols,Math.ceil((ancho-ox)/s)),y1=Math.min(rows,Math.ceil((alto-oy)/s));
 for(let f=y0;f<y1;f++)for(let k=x0;k<x1;k++){const i=f*cols+k,X=ox+k*s,Y=oy+f*s;
  if(!Z.mascara[i]){c.fillStyle=((k+f)&1)?'#3a3f45':'#33383e';c.fillRect(X,Y,s,s);continue;}
  const v=g.d[i];c.fillStyle=v?PALETA[v]:(((k>>1)+(f>>1))&1?'#e9e4d8':'#e2ddd0');c.fillRect(X,Y,Math.ceil(s),Math.ceil(s));}
 if(grilla.value&&s>=6){c.beginPath();for(let k=x0;k<=x1;k++){if(k%10===0)continue;c.moveTo(Math.round(ox+k*s)+.5,oy+y0*s);c.lineTo(Math.round(ox+k*s)+.5,oy+y1*s);}
  for(let f=y0;f<=y1;f++){if(f%10===0)continue;c.moveTo(ox+x0*s,Math.round(oy+f*s)+.5);c.lineTo(ox+x1*s,Math.round(oy+f*s)+.5);}c.strokeStyle='rgba(0,0,0,.12)';c.lineWidth=1;c.stroke();}
 if(grilla.value&&s>=2){c.beginPath();for(let k=Math.ceil(x0/10)*10;k<=x1;k+=10){c.moveTo(Math.round(ox+k*s)+.5,oy+y0*s);c.lineTo(Math.round(ox+k*s)+.5,oy+y1*s);}
  for(let f=Math.ceil(y0/10)*10;f<=y1;f+=10){c.moveTo(ox+x0*s,Math.round(oy+f*s)+.5);c.lineTo(ox+x1*s,Math.round(oy+f*s)+.5);}c.strokeStyle='rgba(24,160,106,.55)';c.stroke();}
 c.strokeStyle='#18a06a';c.lineWidth=2;c.strokeRect(ox-1,oy-1,cols*s+2,rows*s+2);
 const p=cursor.value;if(p){const n=herramienta.value==='lapiz'||herramienta.value==='borrador'?pincel.value:1,a=Math.floor((n-1)/2);c.strokeStyle='#fff';c.lineWidth=1.5;c.strokeRect(ox+(p.c-a)*s+.5,oy+(p.f-a)*s+.5,n*s-1,n*s-1);}}
function ajustar(){const r=caja.value.getBoundingClientRect(),dpr=window.devicePixelRatio||1;ancho=r.width;alto=r.height;lienzo.value.width=Math.round(ancho*dpr);lienzo.value.height=Math.round(alto*dpr);lienzo.value.style.width=ancho+'px';lienzo.value.style.height=alto+'px';ctx=lienzo.value.getContext('2d');ctx.imageSmoothingEnabled=false;dibujar();}
function encuadrar(){const r=caja.value.getBoundingClientRect();escala=Math.max(1,Math.min(40,Math.floor(Math.min((r.width-40)/cols,(r.height-40)/rows))));ox=Math.round((r.width-cols*escala)/2);oy=Math.round((r.height-rows*escala)/2);redibujar();}
const redibujar=()=>dibujar();

const celda=e=>{const r=lienzo.value.getBoundingClientRect(),c=Math.floor((e.clientX-r.left-ox)/escala),f=Math.floor((e.clientY-r.top-oy)/escala);return c>=0&&f>=0&&c<cols&&f<rows?{c,f}:null;};
function poner(p,v){const n=pincel.value,a=Math.floor((n-1)/2);let hubo=false;for(let f=p.f-a;f<p.f-a+n;f++)for(let c=p.c-a;c<p.c-a+n;c++){if(c<0||f<0||c>=cols||f>=rows)continue;const i=f*cols+c;if(!Z.mascara[i]||g.d[i]===v)continue;g.d[i]=v;hubo=true;}return hubo;}
// (el balde: todo lo del mismo color que se toca de lado, dentro de lo pintable)
function balde(p,v){const i0=p.f*cols+p.c,de=g.d[i0];if(!Z.mascara[i0]||de===v)return false;const pila=[i0];while(pila.length){const i=pila.pop();if(g.d[i]!==de||!Z.mascara[i])continue;g.d[i]=v;const c=i%cols,f=(i/cols)|0;if(c>0)pila.push(i-1);if(c<cols-1)pila.push(i+1);if(f>0)pila.push(i-cols);if(f<rows-1)pila.push(i+cols);}return true;}
// (una línea entre dos puntos del trazo: si el ratón va rápido, no quedan huecos)
function linea(a,b,v){let hubo=false;const n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f),1);for(let k=0;k<=n;k++)hubo=poner({c:Math.round(a.c+(b.c-a.c)*k/n),f:Math.round(a.f+(b.f-a.f)*k/n)},v)||hubo;return hubo;}
const empezarTrazo=()=>{trazo={antes:g.d.slice(),ultimo:null,hubo:false};};
const cerrarTrazo=()=>{if(trazo?.hubo){atras.push(trazo.antes);if(atras.length>HISTORIA)atras.shift();adelante.length=0;cambiado();}trazo=null;};
function cambiado(){cambios.value++;clearTimeout(reloj);reloj=setTimeout(()=>emit('guardar',copia(),titulo.value),AUTOGUARDA);}
const copia=()=>({cols,rows,d:g.d.slice()});
function deshacer(){if(!atras.length)return;adelante.push(g.d.slice());g.d.set(atras.pop());cambiado();redibujar();}
function rehacer(){if(!adelante.length)return;atras.push(g.d.slice());g.d.set(adelante.pop());cambiado();redibujar();}

function abajo(e){e.preventDefault();lienzo.value.setPointerCapture?.(e.pointerId);const mano=herramienta.value==='mano'||espacio||e.button===1;
 if(mano){arrastre={x:e.clientX,y:e.clientY,ox,oy};return;}const p=celda(e);if(!p)return;
 if(e.button===2||herramienta.value==='gotero'){const v=g.d[p.f*cols+p.c];if(v)color.value=v;if(herramienta.value==='gotero')herramienta.value='lapiz';return;}
 empezarTrazo();if(herramienta.value==='balde'){trazo.hubo=balde(p,color.value);cerrarTrazo();redibujar();return;}
 trazo.hubo=poner(p,herramienta.value==='borrador'?0:color.value);trazo.ultimo=p;redibujar();}
function mueve(e){if(arrastre){ox=arrastre.ox+e.clientX-arrastre.x;oy=arrastre.oy+e.clientY-arrastre.y;redibujar();return;}const p=celda(e);cursor.value=p;
 if(trazo&&p){trazo.hubo=linea(trazo.ultimo||p,p,herramienta.value==='borrador'?0:color.value)||trazo.hubo;trazo.ultimo=p;}redibujar();}
function arriba(){arrastre=null;if(trazo)cerrarTrazo();}
function rueda(e){e.preventDefault();const r=lienzo.value.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top,k=e.deltaY<0?1.2:1/1.2,n=Math.max(1,Math.min(60,escala*k));ox=mx-(mx-ox)*n/escala;oy=my-(my-oy)*n/escala;escala=n;redibujar();}
function tecla(e){if(e.target.closest?.('input'))return;const k=e.key.toLowerCase();e.stopPropagation();
 if(e.type==='keyup'){if(e.code==='Space')espacio=false;return;}
 if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();e.shiftKey?rehacer():deshacer();return;}if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();rehacer();return;}
 if(e.code==='Space'){espacio=true;e.preventDefault();return;}
 const H={l:'lapiz',b:'lapiz',e:'borrador',g:'balde',i:'gotero',h:'mano'};if(H[k])herramienta.value=H[k];
 if(k==='[')pincel.value=Math.max(1,pincel.value-1);if(k===']')pincel.value=Math.min(3,pincel.value+1);if(/^[1-9]$/.test(k))color.value=+k;if(k==='0')encuadrar();
 if(e.key==='Escape')salir();redibujar();}
function salir(){clearTimeout(reloj);emit('salir',copia(),titulo.value);}
function publicar(){clearTimeout(reloj);emit('publicar',copia(),titulo.value);}
const pintados=computed(()=>{cambios.value;let n=0;for(let i=0;i<g.d.length;i++)if(g.d[i])n++;return n;});
watch([herramienta,color,pincel,grilla],redibujar);
let ro=null;
onMounted(()=>{ajustar();encuadrar();ro=new ResizeObserver(()=>{ajustar();redibujar();});ro.observe(caja.value);window.addEventListener('keydown',tecla,true);window.addEventListener('keyup',tecla,true);});
onBeforeUnmount(()=>{ro?.disconnect();window.removeEventListener('keydown',tecla,true);window.removeEventListener('keyup',tecla,true);clearTimeout(reloj);});
const HERR=[['lapiz','Lápiz','L'],['borrador','Borrador','E'],['balde','Balde','G'],['gotero','Gotero','I'],['mano','Mano','H']];
</script>

<template>
 <div class="editor" @contextmenu.prevent>
  <header>
   <input v-model="titulo" class="titulo" maxlength="60" placeholder="Título del mural" @input="cambiado()">
   <span class="dato">{{ cols }} × {{ rows }} píxeles · {{ paredes }} {{ paredes===1?'pared':'paredes' }} · {{ pintados.toLocaleString('es-CO') }} pintados</span>
   <span class="estado">{{ estado }}</span>
   <button @click="deshacer" title="Deshacer (Ctrl+Z)">↶</button><button @click="rehacer" title="Rehacer (Ctrl+Mayús+Z)">↷</button>
   <button :class="{on:grilla}" @click="grilla=!grilla" title="Ver la grilla">#</button><button @click="encuadrar" title="Encuadrar (0)">⤢</button>
   <button class="sale" @click="salir">Guardar y salir</button>
   <button class="publica" :disabled="!publicable||!pintados" @click="publicar">Publicar</button>
  </header>
  <aside class="herramientas">
   <button v-for="[id,t,k] in HERR" :key="id" :class="{on:herramienta===id}" :title="t+' ('+k+')'" @click="herramienta=id">
    <svg v-if="id==='lapiz'" viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else-if="id==='borrador'" viewBox="0 0 24 24"><path d="M8 20h12M5 15l8-9 6 6-6 7H9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else-if="id==='balde'" viewBox="0 0 24 24"><path d="M5 10l6-6 7 7-6 6a2 2 0 0 1-3 0l-4-4a2 2 0 0 1 0-3zM19 15s2 2.4 2 3.5a2 2 0 0 1-4 0c0-1.1 2-3.5 2-3.5z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
    <svg v-else-if="id==='gotero'" viewBox="0 0 24 24"><path d="M14 4l6 6-2 2-6-6zM12 8l-7 7v4h4l7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
    <svg v-else viewBox="0 0 24 24"><path d="M8 13V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 6-5.5 6S7 18.5 5 15l-1-2a1.5 1.5 0 0 1 2.5-1.5L8 13z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
   </button>
   <div class="pincel" title="Tamaño del pincel ([ y ])"><button v-for="n in 3" :key="n" :class="{on:pincel===n}" @click="pincel=n"><i :style="{width:(n*4+2)+'px',height:(n*4+2)+'px'}"></i></button></div>
  </aside>
  <div ref="caja" class="area"><canvas ref="lienzo" @pointerdown="abajo" @pointermove="mueve" @pointerup="arriba" @pointerleave="cursor=null;redibujar()" @wheel="rueda"></canvas></div>
  <footer>
   <button v-for="(c,i) in PALETA" v-show="i>0" :key="i" class="color" :class="{on:color===i}" :style="{background:c}" :title="'Color '+i+(i<10?' ('+i+')':'')" @click="color=i;if(herramienta==='borrador'||herramienta==='gotero'||herramienta==='mano')herramienta='lapiz'"></button>
   <span class="ayuda">Rueda: acercar · espacio o rueda apretada: mover · clic derecho: tomar color · Esc: guardar y salir</span>
  </footer>
 </div>
</template>

<style scoped>
.editor{position:fixed;inset:0;z-index:50;pointer-events:auto;display:grid;grid-template-columns:56px 1fr;grid-template-rows:auto 1fr auto;background:#15181b;color:#eef0ee;font:14px system-ui,sans-serif}
header{grid-column:1/3;display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #2a2f35;background:#1d2126}
.titulo{background:#262b31;border:1px solid #343a41;color:#fff;border-radius:8px;padding:6px 10px;font:600 15px system-ui;min-width:220px}
.dato{opacity:.7;font-size:12px}.estado{margin-left:auto;font-size:12px;color:#9ed27a}
header button,.herramientas button{background:#262b31;border:1px solid #343a41;color:#eef0ee;border-radius:8px;padding:6px 10px;cursor:pointer;font:600 14px system-ui}
header button.on,.herramientas button.on{background:#18a06a;border-color:#5fd49f}
.sale{background:#2f343b}.publica{background:#18a06a!important;border-color:#5fd49f!important}.publica:disabled{opacity:.45;cursor:default}
.herramientas{display:flex;flex-direction:column;gap:6px;padding:10px 7px;border-right:1px solid #2a2f35;background:#1d2126}
.herramientas button{padding:6px;display:grid;place-items:center}.herramientas svg{width:22px;height:22px}
.pincel{display:flex;flex-direction:column;gap:4px;margin-top:10px}.pincel button{height:30px}.pincel i{display:block;background:currentColor;border-radius:2px}
.area{position:relative;overflow:hidden;cursor:crosshair}.area canvas{display:block;touch-action:none}
footer{grid-column:1/3;display:flex;align-items:center;gap:6px;padding:8px 12px;border-top:1px solid #2a2f35;background:#1d2126;flex-wrap:wrap}
.color{width:28px;height:28px;border-radius:7px;border:2px solid #343a41;cursor:pointer}.color.on{border-color:#fff;box-shadow:0 0 0 2px #18a06a}
.ayuda{margin-left:auto;font-size:12px;opacity:.6}
</style>
