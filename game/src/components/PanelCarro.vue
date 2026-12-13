<script setup>
// EL CONFIGURADOR DEL CONCESIONARIO (2026-12-06, Miguel: «al seleccionar uno, escoger el color, y con las flechas ver otras marcas y estilos»).
// Abre con el carro del salón que se eligió; arriba, el carro girando en 3D (lib/autos3d.js, el mismo de la calle) con el color elegido;
// debajo, su marca, su modelo y su estilo, el precio, la plata y lo que falta; los colores (engine/concesionario.js COLORES) y los triángulos
// (o ← →) para recorrer todo el catálogo, esté o no en el salón. No sabe del juego: avisa `comprar` con {ref, color} o `cerrar`.
import {GANCHOS} from '../lib/ganchos.js';
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue';
import * as THREE from 'three';
import {CATALOGO,COLORES,modeloDe,colorDe,nombreModelo,carroDe} from '../engine/concesionario.js';
import {geometriaAuto,materialVidrio,materialPintura,materialFijo} from '../lib/autos3d.js';
const props=defineProps({inicial:{type:Object,required:true},saldo:{type:Number,default:0},concesionario:{type:String,default:''},comprado:{type:Object,default:null},error:{type:String,default:''},limite:{type:String,default:''},placas:{type:Object,default:null},comprando:{type:Boolean,default:false}});
const emit=defineEmits(['comprar','cerrar']);
const i=ref(Math.max(0,CATALOGO.findIndex(m=>m.id===props.inicial.ref))),color=ref(colorDe(props.inicial.color)?props.inicial.color:COLORES[0].id);
const M=computed(()=>CATALOGO[i.value]),C=computed(()=>colorDe(color.value));
const falta=computed(()=>Math.max(0,M.value.precio-props.saldo));
const sinPlacas=computed(()=>!!props.placas&&props.placas.quedan<=0);
const plata=n=>'$'+Math.round(n).toLocaleString('es-CO');
const mover=d=>{const n=CATALOGO.length;i.value=((i.value+d)%n+n)%n;};
function tecla(e){if(e.code==='ArrowLeft'){mover(-1);e.preventDefault();}else if(e.code==='ArrowRight'){mover(1);e.preventDefault();}else if(e.code==='Escape'){emit('cerrar');e.preventDefault();}}

// LA VISTA: un renderer chico con el carro girando (se arma de nuevo al cambiar de estilo; el color, sólo el material)
const vista=ref(null);let R=null,escena,cam,carro=null,mats=null,cuadro=0,reloj=0;
function armarCarro(){if(!escena)return;if(carro){escena.remove(carro);carro=null;}const E=carroDe(M.value.estilo),G=geometriaAuto(M.value.estilo,0);carro=new THREE.Group();
 [G.pintura,G.fijo,G.vidrio].forEach((g,k)=>{const m=new THREE.Mesh(g,mats[k]);if(k===2)m.renderOrder=2;carro.add(m);});escena.add(carro);
 const d=Math.max(E.largo,3.6)*1.55;cam.position.set(0,E.alto*1.35+.6,d);cam.lookAt(0,E.alto*.45,0);}
watch(()=>M.value.estilo,armarCarro);
watch(color,()=>{if(mats)mats[0].color.set(C.value.hex);});
onMounted(()=>{addEventListener('keydown',tecla);try{R=new THREE.WebGLRenderer({canvas:vista.value,antialias:true,alpha:true});}catch{R=null;}if(!R)return;
 R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(320,190,false);R.outputColorSpace=THREE.SRGBColorSpace;
 escena=new THREE.Scene();escena.add(new THREE.HemisphereLight('#ffffff','#7c818a',1.5));const sol=new THREE.DirectionalLight('#ffffff',1.7);sol.position.set(3,5,4);escena.add(sol);
 cam=new THREE.PerspectiveCamera(30,320/190,.1,60);
 mats=[materialPintura({color:C.value.hex}),materialFijo(),materialVidrio()];
 armarCarro();const anda=t=>{cuadro=requestAnimationFrame(anda);const dt=reloj?(t-reloj)/1000:0;reloj=t;if(carro)carro.rotation.y+=dt*.6;R.render(escena,cam);};cuadro=requestAnimationFrame(anda);
 if(GANCHOS)window.__carro={i,color,mover,M};});
onBeforeUnmount(()=>{removeEventListener('keydown',tecla);cancelAnimationFrame(cuadro);mats?.slice(0,2).forEach(m=>m.dispose());R?.dispose();R?.forceContextLoss?.();});
</script>

<template>
 <div class="fondo-carro">
  <section class="config" role="dialog" aria-label="El configurador del carro">
   <header><small>{{ concesionario }}</small><button class="x" @click="emit('cerrar')" aria-label="Cerrar">×</button></header>
   <div class="vista-fila">
    <button class="flecha" @click="mover(-1)" aria-label="El anterior (←)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M16 3 4 12l12 9z"/></svg></button>
    <canvas ref="vista" class="vista" width="320" height="190" aria-label="El carro girando"></canvas>
    <button class="flecha" @click="mover(1)" aria-label="El siguiente (→)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M4 3l12 9-12 9z"/></svg></button>
   </div>
   <div class="nombre"><b>{{ nombreModelo(M) }}</b><span>{{ carroDe(M.estilo).nombre }} · {{ i+1 }} de {{ CATALOGO.length }}</span></div>
   <div class="colores" aria-label="Color"><button v-for="c in COLORES" :key="c.id" :class="{on:c.id===color}" :style="{background:c.hex}" :title="c.nombre" :aria-label="c.nombre" @click="color=c.id"></button></div>
   <small class="color-nombre">{{ C.nombre }}</small>
   <div class="precio">{{ plata(M.precio) }}</div>
   <div class="saldo">Tu plata: <b>{{ plata(saldo) }}</b><template v-if="falta"> · te faltan {{ plata(falta) }}</template></div>
   <div v-if="placas" class="placas" :class="{sin:sinPlacas}">{{ sinPlacas?`No quedan placas en esta ciudad (${placas.total} en total): no se venden más carros por ahora.`:`Placas en esta ciudad: quedan ${placas.quedan} de ${placas.total}` }}</div>
   <p v-if="limite&&!comprado" class="error">{{ limite }}</p>
   <p v-if="comprado" class="mio">¡Es tuyo! Tu {{ comprado.nombre }}, placa {{ comprado.placa }}, te espera parqueado afuera de {{ concesionario }}.</p>
   <p v-else-if="error" class="error">{{ error }}</p>
   <div class="botones"><button class="comprar" :disabled="!!falta||!!limite||sinPlacas||comprando" @click="emit('comprar',{ref:M.id,color})">{{ comprando?'Un momento…':'Comprar' }}</button><button @click="emit('cerrar')">Cerrar</button></div>
   <small class="ayuda"><kbd>←</kbd> <kbd>→</kbd> otras marcas y estilos · <kbd>Esc</kbd> cerrar</small>
  </section>
 </div>
</template>

<style scoped>
/* (como la ficha de siempre del carro, más ancha: la vista arriba, los colores en fila; elegido en verde, como en todo el juego) */
.fondo-carro{position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:rgba(6,10,18,.48);backdrop-filter:blur(4px)}
.config{width:min(450px,100%);display:grid;gap:9px;padding:18px 20px;border-radius:16px;background:rgba(14,20,33,.94);border:1px solid rgba(255,255,255,.14);color:#f5f2ea;font:14px/1.4 'Rubik Variable','Rubik',system-ui;box-shadow:0 18px 50px rgba(0,0,0,.55);backdrop-filter:blur(16px)}
header{display:flex;justify-content:space-between;align-items:center}header small{color:#7ff0b4;font-weight:600;text-transform:uppercase;letter-spacing:.6px;font-size:11.5px}.x{border:0;background:transparent;color:#c3cad6;font:400 24px system-ui;cursor:pointer;line-height:1;transition:color .15s}.x:hover{color:#fff}
.vista-fila{display:flex;align-items:center;gap:6px}.vista{flex:1;min-width:0;width:100%;height:auto;aspect-ratio:320/190;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:radial-gradient(ellipse at 50% 72%,rgba(140,185,220,.18),rgba(255,255,255,.02) 70%)}
.flecha{flex:none;width:32px;height:48px;display:grid;place-items:center;border:1px solid transparent;border-radius:9px;background:transparent;color:#c3cad6;cursor:pointer;transition:color .15s,background .15s,border-color .15s}.flecha svg{width:14px;height:18px;fill:currentColor}.flecha:hover{color:#2ee88a;background:rgba(46,232,138,.1);border-color:rgba(46,232,138,.3)}
.nombre{display:flex;flex-direction:column}.nombre b{font:400 20px 'Bungee',Impact,system-ui;letter-spacing:.3px}.nombre span{color:#9aa3b2;font-size:13px}
.colores{display:flex;gap:8px;flex-wrap:wrap}.colores button{width:27px;height:27px;border-radius:50%;border:2px solid rgba(255,255,255,.35);cursor:pointer;padding:0;transition:transform .12s,border-color .12s}.colores button:hover{transform:scale(1.12);border-color:#fff}.colores button.on{outline:2px solid #2ee88a;outline-offset:2px;transform:scale(1.1)}
.color-nombre{color:#9aa3b2;font-size:12px;margin-top:-4px}
.placas{font-size:12.5px;color:#d6dce6;background:rgba(255,210,122,.1);border:1px solid rgba(255,210,122,.35);border-radius:9px;padding:6px 10px}.placas.sin{color:#ffb4a6;border-color:rgba(255,120,100,.45);background:rgba(255,120,100,.1)}
.precio{font:400 24px 'Bungee',Impact,system-ui;color:#ffd27a;letter-spacing:.4px}.saldo{color:#c3cad6}.mio{color:#5dff94;margin:2px 0}.error{color:#ff7a6b;margin:2px 0}
.botones{display:flex;gap:8px;margin-top:4px}.botones button{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#fff;border-radius:10px;padding:9px 16px;font:600 14px 'Rubik Variable','Rubik',system-ui;cursor:pointer;transition:background .15s,border-color .15s}.botones button:hover:not(:disabled){background:rgba(255,255,255,.15)}
.botones .comprar{flex:1;background:#2ee88a;color:#0f2a1d;border-color:#2ee88a;font-weight:700}.botones .comprar:hover:not(:disabled){background:#44f199}.botones .comprar:disabled{opacity:.45;cursor:default}
.ayuda{color:#8e97a6;font-size:12px}.ayuda kbd{font:600 11px 'Rubik Variable','Rubik',system-ui;padding:1px 6px;border-radius:5px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#f5f2ea}
</style>
