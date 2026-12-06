<script setup>
// EL EDITOR DE TU CUBO (2026-12-05, Miguel: «sí, el editor» —personalizar el cubo sin sumar polígonos; plan revisado con Neon,
// mejoras-3d/cubo.md—). Las seis caras desplegadas en cruz —la tapa arriba del frente, la base abajo, los costados y la espalda en fila—,
// píxel a píxel con la paleta de los grafitis (o la propia del diseño, si trae: las caras premium); al lado, el cubo girando, como lo van a ver los demás. Herramientas: pincel y balde, espejo
// (lo que se pinta de un lado de la cara sale también del otro), el color del cubo (el del nombre u otro), patrones para empezar, estampas
// (caras, gafas, gorra, número en la espalda…), copiar una cara a otra y deshacer. No sabe del juego: recibe el diseño guardado y avisa
// `guardar` con el texto (engine/cubo-diseno.js) o `cerrar`.
import {ref,computed,onMounted,onBeforeUnmount} from 'vue';
import * as THREE from 'three';
import {DISENO,CARA,GROSORES,PATRONES,ESTAMPAS,disenoDeFabrica,deTextoDiseno,aTextoDiseno,copiaDe,pinta,pintaBrocha,trazo,colorDe as colorDePixel,patron,estampar,copiarCara,aRGBA,pintados,paletaDe,CARAS,LADOS,CUELLO} from '../engine/cubo-diseno.js';
import {geoCubo6,texturaCubo,colorDe} from '../lib/cubo3d.js';
const props=defineProps({nombre:{type:String,required:true},inicial:{type:String,default:null},guardando:{type:Boolean,default:false},error:{type:String,default:''}});
const emit=defineEmits(['guardar','cerrar']);

// el diseño que se edita (fuera de lo reactivo: 6.144 índices) y un contador para redibujar
let D=(props.inicial&&deTextoDiseno(props.inicial))||disenoDeFabrica();const cambio=ref(0),historial=[];
const pincel=ref(1),grosor=ref(1),herramienta=ref('pincel'),espejo=ref(false),numero=ref(10),hechos=computed(()=>(cambio.value,pintados(D)));
const colorNombre='#'+colorDe(props.nombre).getHexString();
const colorBase=()=>D.base?paletaDe(D)[D.base]:colorNombre;
const colorDeIndice=i=>i?paletaDe(D)[i]:colorBase();
const paleta=computed(()=>(cambio.value,paletaDe(D)));
const baseActual=computed(()=>(cambio.value,D.base)),colorBaseActual=computed(()=>(cambio.value,colorBase()));
const NOMBRES={liso:'Liso',mitad:'Mitad y mitad',rayas:'Rayas',franjas:'Franjas',franja:'Una franja',damero:'Damero'};

// LA CRUZ DEL BLOQUE ALTO (2026-12-05): los cuatro lados en fila —izquierda, frente, derecha, espalda—, la tapa encima del frente y la base
// debajo. EN: dónde va cada cara, en píxeles del diseño; S: cuánto mide cada píxel en el lienzo (512 × 512 px). La línea punteada de los
// lados es el cuello: arriba la cabeza, abajo la ropa.
const C=DISENO.cara,S=2,AN=4*C,AL=2*C+DISENO.lado,EN={[CARA.tapa]:[C,0],[CARA.izquierda]:[0,C],[CARA.frente]:[C,C],[CARA.derecha]:[2*C,C],[CARA.espalda]:[3*C,C],[CARA.base]:[C,C+DISENO.lado]};
const TAM=c=>CARAS[c];
const ROTULO={[CARA.tapa]:'tapa',[CARA.izquierda]:'izquierda',[CARA.frente]:'frente',[CARA.derecha]:'derecha',[CARA.espalda]:'espalda',[CARA.base]:'base'};
const lienzo=ref(null),vista=ref(null);
const hexRgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
let off=null,og=null,img=null,sucio=true,cursor=null;
function volcarPixeles(){if(!off){off=document.createElement('canvas');off.width=AN;off.height=AL;og=off.getContext('2d');img=og.createImageData(AN,AL);}
 const d=img.data,pal=paletaDe(D).map(h=>hexRgb(h||colorBase()));d.fill(0);
 for(const [c,[cx,cy]] of Object.entries(EN)){const K=TAM(+c);for(let y=0;y<K.h;y++)for(let x=0;x<K.w;x++){
  const col=pal[colorDePixel(D,+c,x,y)],i=((cy+y)*AN+cx+x)*4;d[i]=col[0];d[i+1]=col[1];d[i+2]=col[2];d[i+3]=255;}}
 og.putImageData(img,0,0);sucio=false;}
function dibujar(actualiza3d=true){const cv=lienzo.value;if(!cv)return;if(sucio)volcarPixeles();
 const g=cv.getContext('2d');g.clearRect(0,0,cv.width,cv.height);g.imageSmoothingEnabled=false;g.drawImage(off,0,0,cv.width,cv.height);
 for(const [c,[cx,cy]] of Object.entries(EN)){const K=TAM(+c),x0=cx*S,y0=cy*S,FW=K.w*S,FH=K.h*S;
  const lineas=(paso,alfa)=>{g.strokeStyle=`rgba(0,0,0,${alfa})`;g.lineWidth=1;g.beginPath();for(let k=paso;k<K.w;k+=paso){g.moveTo(x0+k*S+.5,y0);g.lineTo(x0+k*S+.5,y0+FH);}for(let k=paso;k<K.h;k+=paso){g.moveTo(x0,y0+k*S+.5);g.lineTo(x0+FW,y0+k*S+.5);}g.stroke();};
  lineas(8,.08);lineas(16,.18);
  g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2;g.strokeRect(x0+1,y0+1,FW-2,FH-2);
  if(LADOS.includes(+c)){g.strokeStyle='rgba(255,255,255,.7)';g.setLineDash([6,4]);g.beginPath();g.moveTo(x0,y0+CUELLO*S+.5);g.lineTo(x0+FW,y0+CUELLO*S+.5);g.stroke();g.setLineDash([]);}
  if(espejo.value){g.strokeStyle='rgba(46,232,138,.7)';g.setLineDash([4,4]);g.beginPath();g.moveTo(x0+FW/2,y0);g.lineTo(x0+FW/2,y0+FH);g.stroke();g.setLineDash([]);}
  g.font='600 11px system-ui';g.fillStyle='rgba(255,255,255,.9)';g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=3;g.strokeText(ROTULO[c],x0+5,y0+FH-6);g.fillText(ROTULO[c],x0+5,y0+FH-6);}
 if(cursor){const [cx,cy]=EN[cursor.c],K=TAM(cursor.c),x0=cx*S,y0=cy*S,s=herramienta.value==='pincel'?grosor.value:1,o=(s-1)>>1;
  const caja=(px,py)=>{const a=Math.max(0,px),b=Math.max(0,py),a1=Math.min(K.w,px+s),b1=Math.min(K.h,py+s);if(a1<=a||b1<=b)return;
   g.fillStyle=colorDeIndice(pincel.value);g.globalAlpha=.45;g.fillRect(x0+a*S,y0+b*S,(a1-a)*S,(b1-b)*S);g.globalAlpha=1;
   g.strokeStyle='rgba(0,0,0,.85)';g.lineWidth=2;g.strokeRect(x0+a*S+.5,y0+b*S+.5,(a1-a)*S-1,(b1-b)*S-1);
   g.strokeStyle='#fff';g.lineWidth=1;g.strokeRect(x0+a*S+.5,y0+b*S+.5,(a1-a)*S-1,(b1-b)*S-1);};
  const px=cursor.x-o,py=cursor.y-o;caja(px,py);if(espejo.value)caja(K.w-px-s,py);}
 if(actualiza3d)actualizarVista();}
// (del puntero a la cara y el píxel)
function posCanvas(e){const cv=lienzo.value,r=cv.getBoundingClientRect();return {px:(e.clientX-r.left)*cv.width/r.width,py:(e.clientY-r.top)*cv.height/r.height};}
function enCara(e,c){const {px,py}=posCanvas(e),[cx,cy]=EN[c];return {c,x:Math.floor(px/S-cx),y:Math.floor(py/S-cy)};}
function bajo(e){const {px,py}=posCanvas(e);
 for(const [c,[cx,cy]] of Object.entries(EN)){const K=TAM(+c),x=Math.floor(px/S-cx),y=Math.floor(py/S-cy);if(x>=0&&y>=0&&x<K.w&&y<K.h)return {c:+c,x,y};}return null;}
const recordar=()=>{historial.push(copiaDe(D));if(historial.length>40)historial.shift();};
function balde(c,x,y,col){const de=colorDePixel(D,c,x,y);if(de===col)return;const pila=[[x,y]];while(pila.length){const [a,b]=pila.pop();if(a<0||b<0||a>=TAM(c).w||b>=TAM(c).h||colorDePixel(D,c,a,b)!==de)continue;pinta(D,c,a,b,col,espejo.value);pila.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);}}
let apretado=false,caraActiva=null,ultimo=null;
const acota=v=>Math.max(-C,Math.min(3*C,v));
function abajo(e){const b=bajo(e);if(!b)return;e.target.setPointerCapture?.(e.pointerId);recordar();cursor=b;
 if(herramienta.value==='balde'){balde(b.c,b.x,b.y,pincel.value);apretado=false;caraActiva=null;ultimo=null;}
 else{apretado=true;caraActiva=b.c;ultimo={x:b.x,y:b.y};pintaBrocha(D,b.c,b.x,b.y,pincel.value,grosor.value,espejo.value);}
 sucio=true;cambio.value++;dibujar(true);}
function mueve(e){if(apretado&&caraActiva!=null){const p=enCara(e,caraActiva),x=acota(p.x),y=acota(p.y);
  cursor=p.x>=0&&p.y>=0&&p.x<TAM(caraActiva).w&&p.y<TAM(caraActiva).h?p:null;
  const ok=trazo(D,caraActiva,ultimo.x,ultimo.y,x,y,pincel.value,grosor.value,espejo.value);
  ultimo={x,y};if(ok){sucio=true;cambio.value++;dibujar(true);}else dibujar(false);return;}
 const b=bajo(e);if(b?.c!==cursor?.c||b?.x!==cursor?.x||b?.y!==cursor?.y){cursor=b;dibujar(false);}}
function suelta(){apretado=false;caraActiva=null;ultimo=null;}
function sale(){if(!apretado){cursor=null;dibujar(false);}}
// (las acciones de los botones: cada una se puede deshacer)
const hacer=f=>{recordar();f();sucio=true;cambio.value++;dibujar(true);};
const acento=()=>pincel.value||1;
const usarPatron=t=>hacer(()=>patron(D,t,acento()));
const usarEstampa=t=>hacer(()=>estampar(D,t,acento(),numero.value));
const copiar=(de,a)=>hacer(()=>copiarCara(D,de,a));
const baseDe=i=>hacer(()=>{D.base=i;});
const deshacer=()=>{const d=historial.pop();if(!d)return;D=d;sucio=true;cambio.value++;dibujar(true);};
const deFabrica=()=>hacer(()=>{D=disenoDeFabrica();});
const guardar=()=>emit('guardar',aTextoDiseno(D));

// LA VISTA: el cubo girando, con su textura al día (un renderer chico, sólo mientras el editor está abierto)
let R=null,escena,cam,malla,tex,reloj=0,cuadro=0;
function actualizarVista(){if(!tex)return;tex.image.data.set(aRGBA(D,colorNombre));tex.needsUpdate=true;}
onMounted(()=>{dibujar();try{R=new THREE.WebGLRenderer({canvas:vista.value,antialias:true,alpha:true});}catch{R=null;}if(!R)return;R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(200,200,false);R.outputColorSpace=THREE.SRGBColorSpace;
 escena=new THREE.Scene();cam=new THREE.PerspectiveCamera(32,1,.1,20);cam.position.set(0,1.1,4);cam.lookAt(0,0,0);
 escena.add(new THREE.HemisphereLight('#ffffff','#8a8f99',1.6));const sol=new THREE.DirectionalLight('#ffffff',1.6);sol.position.set(2,3,2.5);escena.add(sol);
 tex=texturaCubo(aRGBA(D,colorNombre));malla=new THREE.Mesh(geoCubo6(),new THREE.MeshLambertMaterial({map:tex}));escena.add(malla);
 const anda=t=>{cuadro=requestAnimationFrame(anda);const dt=reloj?(t-reloj)/1000:0;reloj=t;malla.rotation.y+=dt*.8;malla.rotation.x=.12*Math.sin(t/1600);R.render(escena,cam);};cuadro=requestAnimationFrame(anda);});
onBeforeUnmount(()=>{cancelAnimationFrame(cuadro);malla?.material.dispose();tex?.dispose();R?.dispose();R?.forceContextLoss?.();});
</script>

<template>
 <div class="fondo-cubo" @keydown.esc="emit('cerrar')">
  <section class="cubo-editor" role="dialog" aria-label="Tu cubo">
   <header><div><b>Tu cubo</b><p>Pinta sus seis caras: arriba de la línea punteada va la cabeza y abajo la ropa. Así te ven los demás jugadores; en una multitud, lo que más se ve es la espalda.</p></div>
    <button class="x" @click="emit('cerrar')" aria-label="Cerrar">×</button></header>
   <div class="cuerpo">
    <div class="cruz"><canvas ref="lienzo" :width="AN*S" :height="AL*S" @pointerdown="abajo" @pointermove="mueve" @pointerup="suelta" @pointercancel="suelta" @pointerleave="sale" aria-label="Las seis caras del cubo, desplegadas"></canvas>
     <div class="pie-cruz"><small>{{ hechos }} de {{ DISENO.ancho*DISENO.alto }} píxeles pintados</small><div class="fila"><button @click="deshacer">Deshacer</button><button @click="deFabrica">De fábrica</button></div></div></div>
    <div class="lado">
     <canvas ref="vista" class="vista" width="200" height="200" aria-label="Tu cubo girando"></canvas>
     <div class="fila"><button :class="{on:herramienta==='pincel'}" @click="herramienta='pincel';dibujar(false)">Pincel</button><button :class="{on:herramienta==='balde'}" @click="herramienta='balde';dibujar(false)">Balde</button><button :class="{on:espejo}" @click="espejo=!espejo;dibujar(false)" title="Lo que pintas de un lado de la cara sale también del otro">Espejo</button></div>
     <div class="fila" v-if="herramienta==='pincel'" aria-label="Grosor del pincel"><small class="etiq">Grosor</small><button v-for="g in GROSORES" :key="g" :class="{on:grosor===g}" @click="grosor=g;dibujar(false)">{{ g }} px</button></div>
     <div class="paleta" aria-label="Color del pincel"><button :class="{on:pincel===0}" :style="{background:colorBaseActual}" title="El color del cubo" @click="pincel=0">◦</button>
      <button v-for="i in paleta.length-1" :key="i" :class="{on:pincel===i}" :style="{background:paleta[i]}" :title="paleta[i]" @click="pincel=i"></button></div>
     <details><summary>Color del cubo</summary><div class="paleta chica"><button :class="{on:!baseActual}" :style="{background:colorNombre}" title="El de tu nombre" @click="baseDe(0)">◦</button>
      <button v-for="i in paleta.length-1" :key="i" :class="{on:baseActual===i}" :style="{background:paleta[i]}" @click="baseDe(i)"></button></div></details>
     <details open><summary>Patrones <small>(con el color del pincel)</small></summary><div class="fila envuelve"><button v-for="t in PATRONES" :key="t" @click="usarPatron(t)">{{ NOMBRES[t] }}</button></div></details>
     <details open><summary>Estampas</summary><div class="fila envuelve"><button v-for="(E,t) in ESTAMPAS" :key="t" @click="usarEstampa(t)">{{ E.nombre }}</button>
      <label class="num">n.º <input type="number" min="0" max="99" v-model.number="numero"></label></div></details>
     <details><summary>Copiar</summary><div class="fila envuelve"><button @click="copiar(CARA.frente,CARA.espalda)">Frente → espalda</button><button @click="copiar(CARA.izquierda,CARA.derecha)">Izquierda → derecha</button><button @click="copiar(CARA.derecha,CARA.izquierda)">Derecha → izquierda</button></div></details>
    </div>
   </div>
   <footer><span class="error" v-if="error">{{ error }}</span><button @click="emit('cerrar')">Cancelar</button><button class="si" :disabled="guardando" @click="guardar">{{ guardando?'Guardando…':'Guardar' }}</button></footer>
  </section>
 </div>
</template>

<style scoped>
/* (el editor del cubo: un panel al centro, como un taller, con la ciudad atenuada detrás) */
.fondo-cubo{position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:16px;background:rgba(8,10,12,.45)}
.cubo-editor{width:min(820px,100%);max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:12px;padding:16px;background:var(--panel,#1b2026);border:1px solid var(--borde,#2c333b);border-radius:14px;backdrop-filter:blur(14px);color:var(--tx2,#d9dde2)}
header{display:flex;justify-content:space-between;gap:12px}header b{font:700 18px system-ui;color:var(--tx1,#fff)}header p{margin:4px 0 0;font-size:13px;color:var(--tx3,#a9b0b8)}
.x{border:0;background:transparent;color:var(--tx2,#ddd);font:400 26px system-ui;cursor:pointer;line-height:1}
.cuerpo{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:14px;align-items:start}
.cruz{display:grid;gap:6px}.cruz canvas{width:100%;height:auto;image-rendering:pixelated;cursor:crosshair;touch-action:none;border-radius:8px;background:rgba(255,255,255,.04)}.cruz small{font-size:12px;color:var(--tx3,#a9b0b8)}.pie-cruz{display:flex;justify-content:space-between;align-items:center;gap:8px}
.lado{display:grid;gap:10px}.vista{width:200px;height:200px;justify-self:center;border-radius:10px;background:radial-gradient(circle at 50% 40%,rgba(255,255,255,.14),rgba(255,255,255,.02))}
.fila{display:flex;gap:6px}.fila.envuelve{flex-wrap:wrap}
button{border:1px solid var(--borde,#2c333b);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 9px;font:600 12px system-ui;cursor:pointer}button.on{background:rgba(46,232,138,.22);border-color:#2ee88a}
.paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.paleta button{height:22px;padding:0;border-radius:5px;border:1px solid rgba(255,255,255,.25);color:#fff;font:700 13px system-ui}.paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}.paleta.chica button{height:18px}
details summary{cursor:pointer;font:600 13px system-ui;color:var(--tx1,#fff);margin-bottom:6px}details summary small{font-weight:400;color:var(--tx3,#a9b0b8)}
.etiq{align-self:center;font-size:12px;color:var(--tx3,#a9b0b8);margin-right:2px}
.num{display:flex;align-items:center;gap:4px;font-size:12px}.num input{width:48px;padding:4px;border-radius:6px;border:1px solid var(--borde,#2c333b);background:rgba(255,255,255,.08);color:var(--tx1,#fff)}
footer{display:flex;justify-content:flex-end;align-items:center;gap:8px;position:sticky;bottom:-16px;margin:0 -16px -16px;padding:12px 16px;background:#1c2127;border-top:1px solid var(--borde,#2c333b);border-radius:0 0 14px 14px}/* (Guardar siempre a la vista, aunque el panel tenga que bajar) */footer button{padding:8px 16px;font-size:14px}footer .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}footer .error{margin-right:auto;color:#ff8a7a;font-size:13px}
@media (max-width:640px){.cuerpo{grid-template-columns:1fr}.vista{width:160px;height:160px}}
</style>
