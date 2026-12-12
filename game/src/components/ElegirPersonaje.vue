<script setup>
// ELEGIR PERSONAJE (2026-12-06, Miguel: «va a entrar y saldría la caja por defecto; al costado derecho la paleta de colores con el grosor
// del lápiz y en el centro la caja con el input para colocar su nombre; unas flechas minimalistas como triángulos para ir a la derecha e
// izquierda; puede mostrar 3 o 5 personajes, y al presionar izquierda o derecha en el teclado muestra más»). El primer paso de la entrada:
//  · en el centro, el personaje elegido en 3D, girando; a los lados, los vecinos de la lista (5 a la vista; ← y → o los triángulos pasan);
//  · se pinta ENCIMA del 3D: arrastrar sobre el bloque pinta el píxel que toca (el rayo da el uv y el uv, la cara y el píxel); arrastrar
//    fuera del bloque lo gira. «Las seis caras» abre el editor de siempre (PanelCubo) con el mismo diseño;
//  · la lista: el tuyo (si ya guardaste uno), el limpio —gris, sólo los ojos— y los personajes armados (engine/personajes.js). Lo pintado
//    sobre cada uno se recuerda mientras se elige.
// No sabe del servidor: avisa `aceptar` con {nombre, diseno} (el texto de engine/cubo-diseno.js) o `volver`.
import {GANCHOS} from '../lib/ganchos.js';
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue';
import * as THREE from 'three';
import {CARAS,GROSORES,deTextoDiseno,aTextoDiseno,copiaDe,pintaBrocha,trazo,aRGBA,paletaDe,ampliarPaleta} from '../engine/cubo-diseno.js';
import {PERSONAJES,disenoDePersonaje,personajeLimpio,LIMPIO} from '../engine/personajes.js';
import {CUBO,geoCubo6,texturaCubo,colorDe} from '../lib/cubo3d.js';
import PanelCubo from './PanelCubo.vue';
const props=defineProps({nombre:{type:String,default:''},mio:{type:String,default:null},sesion:{type:Boolean,default:false},guardando:{type:Boolean,default:false},error:{type:String,default:''}});
const emit=defineEmits(['aceptar','volver']);
const ELEGIR={vecinos:2,giro:.55,arrastre:.012,inclina:.45,miniatura:[120,168]};

// LA LISTA: cada uno con su diseño original; lo pintado vive aparte (pintados) hasta aceptar
const lista=computed(()=>{const mio=props.mio&&deTextoDiseno(props.mio);
 return [...(mio?[{id:'mio',nombre:'El tuyo',hace:()=>deTextoDiseno(props.mio)}]:[]),{id:'limpio',nombre:LIMPIO.nombre+' · para pintar',hace:personajeLimpio},
  ...Object.entries(PERSONAJES).map(([id,P])=>({id,nombre:P.nombre,hace:()=>disenoDePersonaje(id)}))];});
const originales=new Map(),pintados=new Map(),historial=new Map();
const original=id=>{if(!originales.has(id))originales.set(id,lista.value.find(p=>p.id===id).hace());return originales.get(id);};
const disenoDe=id=>pintados.get(id)||original(id);
const elegido=ref(0),cambio=ref(0);
const actual=computed(()=>lista.value[elegido.value]);
const mover=d=>{const n=lista.value.length;elegido.value=((elegido.value+d)%n+n)%n;};
const vecinos=computed(()=>{const n=lista.value.length,out=[];for(let k=-ELEGIR.vecinos;k<=ELEGIR.vecinos;k++)if(k)out.push({k,i:((elegido.value+k)%n+n)%n});return out;});
const editado=computed(()=>(cambio.value,pintados.has(actual.value.id)));

// EL NOMBRE: sin espacios, como lo pide el servidor; con sesión, el de la cuenta
const nombre=ref(props.nombre);
const NOMBRE_OK=/^[\p{L}\p{N}_.-]{1,40}$/u;
const nombreMal=computed(()=>!nombre.value?'Escribe tu nombre.':NOMBRE_OK.test(nombre.value)?'':'Sin espacios: letras, números, punto o guion.');
const colorNombre=computed(()=>'#'+colorDe(nombre.value||'?').getHexString());

// EL PINCEL: el color (0, el del bloque), el grosor (en píxeles del diseño: los personajes van de a 2) y el espejo
const pincel=ref(1),grosor=ref(2),espejo=ref(false);
// (la paleta a la vista: la del personaje con los colores de los grafitis sumados —lo mismo que tendrá al pintarlo—)
const paleta=computed(()=>(cambio.value,paletaDe(ampliarPaleta(copiaDe(disenoDe(actual.value.id))))));
const colorBase=computed(()=>{cambio.value;const D=disenoDe(actual.value.id);return D.base?paletaDe(D)[D.base]:colorNombre.value;});
watch(elegido,()=>{if(pincel.value>=paleta.value.length)pincel.value=1;});
function paraPintar(){const id=actual.value.id;if(!pintados.has(id))pintados.set(id,ampliarPaleta(copiaDe(original(id))));return pintados.get(id);}
const recordar=()=>{const id=actual.value.id,h=historial.get(id)||historial.set(id,[]).get(id);h.push(pintados.has(id)?copiaDe(pintados.get(id)):null);if(h.length>40)h.shift();};
function deshacer(){const id=actual.value.id,h=historial.get(id);if(!h?.length)return;const d=h.pop();if(d)pintados.set(id,d);else pintados.delete(id);cambio.value++;}
function comoEra(){if(!pintados.has(actual.value.id))return;recordar();pintados.delete(actual.value.id);cambio.value++;}

// LA VISTA 3D: el bloque elegido, girando mientras no se lo toca; un segundo renderer chico saca las miniaturas de los vecinos
const vista=ref(null);let R=null,escena,cam,malla,tex,cuadro=0,reloj=0,encima=false;
const ray=new THREE.Raycaster(),puntero=new THREE.Vector2();
function subir(){if(tex){tex.image.data.set(aRGBA(disenoDe(actual.value.id),colorNombre.value));tex.needsUpdate=true;}}
watch([elegido,cambio,colorNombre],subir);
let RM=null,escenaM,camM,mallaM,texM;const miniaturas=ref({});
function miniatura(id){const clave=id+':'+(pintados.has(id)?cambio.value:0)+':'+colorNombre.value;if(miniaturas.value[id]?.clave===clave||!RM)return;
 texM.image.data.set(aRGBA(disenoDe(id),colorNombre.value));texM.needsUpdate=true;RM.render(escenaM,camM);miniaturas.value={...miniaturas.value,[id]:{clave,url:RM.domElement.toDataURL()}};}
watch([vecinos,colorNombre],()=>{for(const v of vecinos.value)miniatura(lista.value[v.i].id);});
watch(elegido,(ahora,antes)=>{const id=lista.value[antes]?.id;if(id&&pintados.has(id)){delete miniaturas.value[id];miniatura(id);}});
const escenaDe=(c)=>{const e=new THREE.Scene();e.add(new THREE.HemisphereLight('#ffffff','#8a8f99',1.7));const sol=new THREE.DirectionalLight('#ffffff',1.5);sol.position.set(2,3,2.5);e.add(sol);return e;};
function armarVista(){
 try{R=new THREE.WebGLRenderer({canvas:vista.value,antialias:true,alpha:true});}catch{R=null;}if(!R)return;
 R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.outputColorSpace=THREE.SRGBColorSpace;medir();
 escena=escenaDe();cam=new THREE.PerspectiveCamera(30,1,.1,20);cam.position.set(0,.35,4.4);cam.lookAt(0,0,0);
 tex=texturaCubo(aRGBA(disenoDe(actual.value.id),colorNombre.value));malla=new THREE.Mesh(geoCubo6(),new THREE.MeshLambertMaterial({map:tex}));malla.rotation.y=-.5;escena.add(malla);
 try{RM=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});}catch{RM=null;}
 if(RM){const [w,h]=ELEGIR.miniatura;RM.setSize(w,h,false);RM.outputColorSpace=THREE.SRGBColorSpace;escenaM=escenaDe();camM=new THREE.PerspectiveCamera(30,w/h,.1,20);camM.position.set(0,.3,3.6);camM.lookAt(0,0,0);
  texM=texturaCubo(new Uint8Array(CUBO.ancho*CUBO.alto*4));mallaM=new THREE.Mesh(geoCubo6(),new THREE.MeshLambertMaterial({map:texM}));mallaM.rotation.y=-.55;escenaM.add(mallaM);
  for(const v of vecinos.value)miniatura(lista.value[v.i].id);}
 const anda=t=>{cuadro=requestAnimationFrame(anda);const dt=reloj?Math.min(.05,(t-reloj)/1000):0;reloj=t;if(!encima&&!gesto)malla.rotation.y+=dt*ELEGIR.giro;R.render(escena,cam);};
 cuadro=requestAnimationFrame(anda);}
function medir(){if(!R)return;const cv=vista.value,w=cv.clientWidth||300,h=cv.clientHeight||400;R.setSize(w,h,false);if(cam){cam.aspect=w/h;cam.updateProjectionMatrix();}}

// PINTAR SOBRE EL 3D: del puntero al uv del bloque, del uv a la casilla del lienzo (320 × 128) y de ahí a la cara y su píxel
function tocado(e){const r=vista.value.getBoundingClientRect();puntero.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);ray.setFromCamera(puntero,cam);
 const h=ray.intersectObject(malla)[0];if(!h?.uv)return null;const X=h.uv.x*CUBO.ancho,Y=(1-h.uv.y)*CUBO.alto;
 for(let c=0;c<CARAS.length;c++){const K=CARAS[c];if(X>=K.x&&X<K.x+K.w&&Y>=K.y&&Y<K.y+K.h)return {c,x:Math.min(K.w-1,Math.floor(X-K.x)),y:Math.min(K.h-1,Math.floor(Y-K.y))};}return null;}
let gesto=null;// {tipo:'pinta', ultimo} | {tipo:'gira', x, y}
function abajo(e){if(!R)return;vista.value.setPointerCapture?.(e.pointerId);const p=tocado(e);
 if(p){recordar();const D=paraPintar();pintaBrocha(D,p.c,p.x,p.y,pincel.value,grosor.value,espejo.value);gesto={tipo:'pinta',ultimo:p};cambio.value++;}
 else gesto={tipo:'gira',x:e.clientX,y:e.clientY};}
function mueve(e){if(!R)return;if(!gesto){const sobre=!!tocado(e);if(sobre!==encima){encima=sobre;vista.value.style.cursor=sobre?'crosshair':'grab';}return;}
 if(gesto.tipo==='gira'){malla.rotation.y+=(e.clientX-gesto.x)*ELEGIR.arrastre;malla.rotation.x=Math.max(-ELEGIR.inclina,Math.min(ELEGIR.inclina,malla.rotation.x+(e.clientY-gesto.y)*ELEGIR.arrastre));gesto.x=e.clientX;gesto.y=e.clientY;return;}
 const p=tocado(e);if(!p)return;const D=paraPintar(),u=gesto.ultimo;
 const ok=u&&u.c===p.c?trazo(D,p.c,u.x,u.y,p.x,p.y,pincel.value,grosor.value,espejo.value):pintaBrocha(D,p.c,p.x,p.y,pincel.value,grosor.value,espejo.value);gesto.ultimo=p;if(ok)cambio.value++;}
function suelta(){gesto=null;}
function sale(){if(!gesto){encima=false;}}

// LAS SEIS CARAS: el editor de siempre, con lo que lleva el elegido; guardar ahí lo trae de vuelta
const seisCaras=ref(null);
function abrirSeis(){seisCaras.value={inicial:aTextoDiseno(disenoDe(actual.value.id))};}
function deSeis(t){const D=deTextoDiseno(t);if(D){recordar();pintados.set(actual.value.id,D);cambio.value++;}seisCaras.value=null;}

function aceptar(){if(nombreMal.value||props.guardando)return;emit('aceptar',{nombre:nombre.value,diseno:aTextoDiseno(disenoDe(actual.value.id)),id:actual.value.id});}
function tecla(e){if(seisCaras.value||e.target.closest?.('input,textarea,select'))return;if(e.code==='ArrowLeft'){mover(-1);e.preventDefault();}else if(e.code==='ArrowRight'){mover(1);e.preventDefault();}
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){deshacer();e.preventDefault();}}
onMounted(()=>{armarVista();addEventListener('keydown',tecla);addEventListener('resize',medir);
 if(GANCHOS)window.__personaje={elegido,lista,mover,disenoDe,pintados,aceptar,nombre,get malla(){return malla;},tocado,abajo,mueve,suelta};});
onBeforeUnmount(()=>{cancelAnimationFrame(cuadro);removeEventListener('keydown',tecla);removeEventListener('resize',medir);malla?.material.dispose();tex?.dispose();R?.dispose();R?.forceContextLoss?.();
 mallaM?.material.dispose();texM?.dispose();RM?.dispose();RM?.forceContextLoss?.();});
</script>

<template>
 <section class="elegir" aria-label="Elige tu personaje">
  <header><button class="volver" @click="emit('volver')" aria-label="Volver al título">‹</button><h2>¿Quién eres?</h2></header>
  <div class="escena">
   <div class="centro">
    <div class="carrusel">
     <button class="flecha izq" @click="mover(-1)" aria-label="El anterior (←)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M16 3 4 12l12 9z"/></svg></button>
     <button v-for="v in vecinos.filter(v=>v.k<0)" :key="'a'+v.k" class="mini" :class="'k'+Math.abs(v.k)" @click="mover(v.k)" :aria-label="lista[v.i].nombre">
      <img v-if="miniaturas[lista[v.i].id]" :src="miniaturas[lista[v.i].id].url" alt=""></button>
     <div class="grande"><canvas ref="vista" @pointerdown="abajo" @pointermove="mueve" @pointerup="suelta" @pointercancel="suelta" @pointerleave="sale" aria-label="Tu personaje: arrastra sobre él para pintarlo, fuera para girarlo"></canvas></div>
     <button v-for="v in vecinos.filter(v=>v.k>0)" :key="'d'+v.k" class="mini" :class="'k'+v.k" @click="mover(v.k)" :aria-label="lista[v.i].nombre">
      <img v-if="miniaturas[lista[v.i].id]" :src="miniaturas[lista[v.i].id].url" alt=""></button>
     <button class="flecha der" @click="mover(1)" aria-label="El siguiente (→)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M4 3l12 9-12 9z"/></svg></button>
    </div>
    <p class="cual"><b>{{ actual.nombre }}</b><span v-if="editado" class="marca">pintado por ti</span><small>{{ elegido+1 }} de {{ lista.length }} · <kbd>←</kbd> <kbd>→</kbd> para ver más</small></p>
    <form class="caja" @submit.prevent="aceptar">
     <label><span>Tu nombre</span><input v-model.trim="nombre" :readonly="sesion" maxlength="40" autocomplete="nickname" spellcheck="false" placeholder="tu-nombre"></label>
     <small class="nota" :class="{mal:nombreMal&&nombre}">{{ sesion?'Es el de tu cuenta.':nombreMal&&nombre?nombreMal:'Así te ven los demás, encima de tu personaje.' }}</small>
     <span v-if="error" class="error" role="alert">{{ error }}</span>
     <button class="cta" type="submit" :disabled="!!nombreMal||guardando">{{ guardando?'Guardando…':'Aceptar' }}</button>
    </form>
   </div>
   <aside class="herr" aria-label="Pintar el personaje">
    <b>Pintar</b><small>Arrastra sobre el personaje para pintarlo; fuera de él, para girarlo.</small>
    <div class="paleta" aria-label="Color del lápiz"><button :class="{on:pincel===0}" :style="{background:colorBase}" title="El color del bloque" @click="pincel=0">◦</button>
     <button v-for="i in paleta.length-1" :key="i" :class="{on:pincel===i}" :style="{background:paleta[i]}" :title="paleta[i]" @click="pincel=i"></button></div>
    <div class="grupo"><small>Grosor del lápiz</small><div class="fila"><button v-for="g in GROSORES" :key="g" :class="{on:grosor===g}" @click="grosor=g" :aria-label="g+' píxeles'"><i :style="{width:(2+g*1.5)+'px',height:(2+g*1.5)+'px'}"></i></button></div></div>
    <div class="fila"><button :class="{on:espejo}" @click="espejo=!espejo" title="Lo que pintas de un lado de la cara sale también del otro">Espejo</button><button @click="deshacer">Deshacer</button></div>
    <div class="fila"><button @click="comoEra" :disabled="!editado">Como era</button><button @click="abrirSeis">Las seis caras</button></div>
   </aside>
  </div>
  <PanelCubo v-if="seisCaras" :nombre="nombre||'?'" :inicial="seisCaras.inicial" @guardar="deSeis" @cerrar="seisCaras=null"/>
 </section>
</template>

<style scoped>
/* (con los tonos y las letras de la entrada —InicioView: --panel, --borde, --ambar, Bungee y Rubik—; lo elegido, en verde como en todo el juego) */
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.elegir{margin:auto;width:min(1040px,100% - 32px);padding:28px 0;display:flex;flex-direction:column;gap:18px}
header{display:flex;align-items:center;gap:12px}h2{margin:0;font:400 clamp(22px,4vw,32px)/1.15 var(--t);letter-spacing:.5px;color:var(--tx);text-shadow:0 2px 12px rgba(0,0,0,.6)}
.volver{width:40px;height:40px;border-radius:12px;border:1px solid var(--borde2);background:rgba(255,255,255,.06);font-size:24px;line-height:1;display:grid;place-items:center;flex:none}.volver:hover{background:rgba(255,255,255,.12)}
.escena{display:grid;grid-template-columns:minmax(0,1fr) 248px;gap:20px;align-items:start}
.centro{display:flex;flex-direction:column;align-items:center;gap:12px;min-width:0}
.carrusel{display:flex;align-items:center;justify-content:center;gap:clamp(4px,1.2vw,14px);width:100%}
.grande{width:clamp(220px,30vw,300px);aspect-ratio:3/4;border-radius:20px;background:radial-gradient(ellipse at 50% 60%,rgba(255,255,255,.16),rgba(255,255,255,.03) 70%);border:1px solid var(--borde);flex:none}
.grande canvas{width:100%;height:100%;display:block;touch-action:none;cursor:grab}
.mini{flex:none;width:clamp(56px,8vw,96px);aspect-ratio:120/168;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid var(--borde);padding:0;overflow:hidden;transition:transform .15s,opacity .15s}
.mini img{width:100%;height:100%;display:block}.mini.k2{opacity:.5;transform:scale(.82)}.mini:hover{opacity:1;transform:none;border-color:rgba(46,232,138,.7)}
.flecha{flex:none;width:36px;height:52px;display:grid;place-items:center;border-radius:10px;color:var(--tx2)}.flecha svg{width:16px;height:20px;fill:currentColor}.flecha:hover{color:#2ee88a;background:rgba(255,255,255,.06)}
.cual{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:4px 10px;text-align:center}.cual b{font:400 20px var(--t);letter-spacing:.5px}.cual small{width:100%;color:var(--tx3);font-size:12.5px}
.cual kbd{font:600 11px var(--c);padding:1px 6px;border-radius:5px;border:1px solid var(--borde2);background:rgba(255,255,255,.06)}
.marca{font-size:12px;font-weight:600;color:#0f2a1d;background:#2ee88a;border-radius:999px;padding:1px 9px}
.caja{width:min(360px,100%);display:flex;flex-direction:column;gap:8px;padding:16px;border-radius:18px;background:var(--panel);border:1px solid var(--borde);backdrop-filter:blur(16px) saturate(1.2)}
.caja label{display:flex;flex-direction:column;gap:6px}.caja label span{font-size:13px;color:var(--tx2)}
.caja input{font:600 17px var(--c);color:var(--tx);background:rgba(255,255,255,.07);border:1px solid var(--borde2);border-radius:12px;padding:11px 14px;outline:none}.caja input:focus{border-color:#2ee88a;box-shadow:0 0 0 3px rgba(46,232,138,.25)}
.caja input[readonly]{opacity:.75}
.nota{font-size:12.5px;color:var(--tx3)}.nota.mal{color:#ffb4a6}.error{font-size:13px;color:#ff8a7a}
.cta{background:linear-gradient(180deg,var(--ambar),var(--ambar2));color:#1d1206;font-weight:700;font-size:17px;border-radius:14px;box-shadow:0 8px 24px -8px rgba(255,122,61,.7),inset 0 1px 0 rgba(255,255,255,.4);transition:transform .12s,filter .12s}
.cta:hover:not(:disabled){transform:translateY(-1px);filter:brightness(1.06)}
.caja .cta{margin-top:4px;padding:13px 20px}.caja .cta:disabled{filter:grayscale(.7) brightness(.8);cursor:default;transform:none}
.herr{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:18px;background:var(--panel);border:1px solid var(--borde);backdrop-filter:blur(16px) saturate(1.2)}
.herr>b{font:400 18px var(--t);letter-spacing:.5px}.herr>small,.grupo small{font-size:12.5px;color:var(--tx3)}
.paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:5px}.paleta button{aspect-ratio:1;border-radius:6px;border:1px solid rgba(255,255,255,.25);color:#fff;font:700 13px var(--c);padding:0}
.paleta button.on{outline:2px solid #2ee88a;outline-offset:2px}
.grupo{display:flex;flex-direction:column;gap:6px}
.fila{display:flex;gap:6px}.fila button{flex:1;min-height:34px;border-radius:10px;border:1px solid var(--borde2);background:rgba(255,255,255,.07);font-weight:600;font-size:13px;display:grid;place-items:center}
.fila button:hover:not(:disabled){background:rgba(255,255,255,.13)}.fila button.on{background:rgba(46,232,138,.22);border-color:#2ee88a}.fila button:disabled{opacity:.4;cursor:default}
.fila button i{display:block;border-radius:2px;background:currentColor}
@media (max-width:820px){.escena{grid-template-columns:1fr}.mini.k2{display:none}}
@media (max-width:480px){.mini{display:none}.grande{width:min(260px,70vw)}}
</style>
