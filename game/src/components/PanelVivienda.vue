<script setup>
// EL APARTAMENTO EN 3D, AISLADO (2026-12-06, Miguel: «que se vea en 3D aislado el apartamento como el carro»; y la casa: `casa`, sin flechas). Como el configurador del
// concesionario (PanelCarro): arriba el apartamento solo, girando —sus paredes de adentro con sus puertas y ventanas, y el piso; sin techo,
// visto desde arriba—; debajo su nombre, el detalle, el precio (o gratis, o de quién es, o el límite) y Comprar; los triángulos (o ← →) pasan
// por los otros apartamentos del piso. No sabe del juego: recibe `armar` (→ {group, radio, alto, dispose}: views/demo/inmobiliaria.js
// modeloDepto) y la ficha (estadoDe), y avisa `comprar`, `mover` (−1 o 1) o `cerrar`.
// (los pisos —2026-12-06, Miguel: «unas flechas arriba y abajo para ver el primer y segundo piso» del dúplex y de la casa del monte—: `niveles`,
// sus nombres de abajo hacia arriba; los triángulos de la derecha, o ↑ ↓, suben y bajan, y `armar(nivel)` arma ese piso. Arranca en
// `nivelInicial`, y vuelve a él al cambiar de vivienda)
import {ref,watch,onMounted,onBeforeUnmount} from 'vue';
import * as THREE from 'three';
const props=defineProps({edificio:{type:String,default:''},titulo:{type:String,default:''},detalle:{type:String,default:''},ficha:{type:Object,default:null},armar:{type:Function,required:true},
 clave:{type:String,default:''},casa:{type:Boolean,default:false},niveles:{type:Array,default:()=>[]},nivelInicial:{type:Number,default:0},indice:{type:Number,default:0},total:{type:Number,default:1},dinero:{type:Function,required:true}});
const emit=defineEmits(['comprar','mover','cerrar']);
const nivel=ref(props.nivelInicial);
const subir=d=>{const n=props.niveles.length;if(n<2)return;const k=Math.max(0,Math.min(n-1,nivel.value+d));if(k!==nivel.value){nivel.value=k;ponerModelo();}};
function tecla(e){if(e.code==='ArrowLeft'){emit('mover',-1);e.preventDefault();}else if(e.code==='ArrowRight'){emit('mover',1);e.preventDefault();}
 else if(e.code==='ArrowUp'){subir(1);e.preventDefault();}else if(e.code==='ArrowDown'){subir(-1);e.preventDefault();}}

// LA VISTA: un renderer chico; el modelo se arma de nuevo al cambiar de apartamento
const vista=ref(null);let R=null,escena,cam,sol=null,modelo=null,base=null,cuadro=0,reloj=0;
// (el recorte —2026-12-06, el apartamento como en la ciudad: inmobiliaria.js modeloDepto—: sus planos vienen en el espacio del modelo; cada
// cuadro se pasan al mundo con el giro, para que la caja gire con él. Con recorte, sin sombra: lo recortado de arriba la echaría igual)
const recorte=[];function aplicarRecorte(){if(!R)return;const rs=modelo?.recorte;if(!rs?.length){R.clippingPlanes=[];return;}modelo.group.updateMatrixWorld(true);
 while(recorte.length<rs.length)recorte.push(new THREE.Plane());rs.forEach((pl,i)=>recorte[i].copy(pl).applyMatrix4(modelo.group.matrixWorld));R.clippingPlanes=recorte.slice(0,rs.length);}
function ponerModelo(){if(!escena)return;if(modelo){base.remove(modelo.group);modelo.dispose?.();modelo=null;}modelo=props.armar(props.niveles.length>1?nivel.value:null);if(!modelo){aplicarRecorte();return;}base.add(modelo.group);if(sol)sol.castShadow=!modelo.recorte;
 const bajo=props.casa||(props.niveles.length>1&&nivel.value>0),r=Math.max(3,modelo.radio,modelo.alto*.8),d=r*(props.casa?3.4:2.9);cam.position.set(0,modelo.alto*.5+d*(bajo?.42:.75),d*(bajo?.95:.8));cam.lookAt(0,modelo.alto*.5,0);/* (a distancia del radio: girando, la punta no se sale del cuadro; la casa, más baja —2026-12-06, los estilos dúplex: que se vea la fachada, no sólo el techo—; y el dúplex con sus dos pisos, también: que se vea uno sobre el otro) */}
watch(()=>props.clave,()=>{nivel.value=props.nivelInicial;ponerModelo();});
onMounted(()=>{addEventListener('keydown',tecla);try{R=new THREE.WebGLRenderer({canvas:vista.value,antialias:true,alpha:true});}catch{R=null;}if(!R)return;
 R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(360,230,false);R.outputColorSpace=THREE.SRGBColorSpace;R.shadowMap.enabled=true;
 escena=new THREE.Scene();escena.add(new THREE.HemisphereLight('#ffffff','#8a8f99',1.4));sol=new THREE.DirectionalLight('#ffffff',1.6);sol.position.set(6,12,8);sol.castShadow=true;sol.shadow.bias=-.0005;sol.shadow.normalBias=.04;/* (sin el sesgo, las caras se hacían sombra a sí mismas: rayas como de tela en el techo, las paredes y el piso) */escena.add(sol);
 cam=new THREE.PerspectiveCamera(32,360/230,.1,200);base=new THREE.Group();escena.add(base);ponerModelo();
 const anda=t=>{cuadro=requestAnimationFrame(anda);const dt=reloj?(t-reloj)/1000:0;reloj=t;base.rotation.y+=dt*.35;aplicarRecorte();R.render(escena,cam);};cuadro=requestAnimationFrame(anda);});
onBeforeUnmount(()=>{removeEventListener('keydown',tecla);cancelAnimationFrame(cuadro);modelo?.dispose?.();R?.dispose();R?.forceContextLoss?.();});
</script>

<template>
 <div class="fondo-vivienda">
  <section class="vivienda" role="dialog" aria-label="El apartamento en 3D">
   <header><small class="edif">{{ edificio }}</small><button class="x" @click="emit('cerrar')" aria-label="Volver al piso">×</button></header>
   <div class="vista-fila">
    <button v-if="!casa" class="flecha" :disabled="total<2" @click="emit('mover',-1)" aria-label="El anterior (←)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M16 3 4 12l12 9z"/></svg></button>
    <canvas ref="vista" class="vista" width="360" height="230" aria-label="El apartamento girando"></canvas>
    <button v-if="!casa" class="flecha" :disabled="total<2" @click="emit('mover',1)" aria-label="El siguiente (→)"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M4 3l12 9-12 9z"/></svg></button>
    <div v-if="niveles.length>1" class="pisos" aria-label="Pisos">
     <button class="flecha v" :disabled="nivel>=niveles.length-1" @click="subir(1)" aria-label="Subir un piso (↑)"><svg viewBox="0 0 24 20" aria-hidden="true"><path d="M3 16 12 4l9 12z"/></svg></button>
     <small class="piso">{{ niveles[nivel] }}</small>
     <button class="flecha v" :disabled="nivel<=0" @click="subir(-1)" aria-label="Bajar un piso (↓)"><svg viewBox="0 0 24 20" aria-hidden="true"><path d="M3 4h18l-9 12z"/></svg></button>
    </div>
   </div>
   <div class="nombre"><b>{{ titulo }}</b><span>{{ detalle }}</span><small v-if="total>1">{{ indice+1 }} de {{ total }} en este piso</small></div>
   <template v-if="ficha">
    <p v-if="ficha.mia" class="mio">{{ ficha.recien?'¡Es tuyo! Ya puedes entrar por su puerta.':'Es tuyo.' }}</p>
    <p v-else-if="ficha.dueno" class="error">Es de {{ ficha.dueno }}.</p>
    <p v-else-if="ficha.limite" class="error">{{ ficha.limite }}</p>
    <template v-else-if="ficha.gratis"><div class="precio">Gratis</div><p class="nota">Es tu primera vivienda: te la damos.</p></template>
    <template v-else-if="ficha.precio"><div class="precio">{{ dinero(ficha.precio) }}</div><p class="nota">Tus monedas: <b>{{ dinero(ficha.saldo) }}</b><template v-if="ficha.falta"> · te faltan {{ dinero(ficha.falta) }}</template></p></template>
    <p v-else class="nota">Esta vivienda no se vende.</p>
    <p v-if="ficha.error" class="error">{{ ficha.error }}</p>
   </template>
   <div class="botones"><button v-if="ficha&&!ficha.mia&&!ficha.dueno&&!ficha.limite&&(ficha.gratis||ficha.precio)" class="comprar" :disabled="!!ficha.falta||ficha.comprando" @click="emit('comprar')">{{ ficha.comprando?'Un momento…':ficha.gratis?'Tomarlo gratis':'Comprar' }}</button><button @click="emit('cerrar')">{{ casa?'Volver':'Volver al piso' }}</button></div>
   <small class="ayuda"><template v-if="total>1"><kbd>←</kbd> <kbd>→</kbd> otros apartamentos del piso · </template><template v-if="niveles.length>1"><kbd>↑</kbd> <kbd>↓</kbd> pisos · </template><kbd>Esc</kbd> volver</small>
  </section>
 </div>
</template>

<style scoped>
/* (como el configurador del carro: la vista arriba, la ficha debajo; comprar en verde) */
.fondo-vivienda{position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:rgba(8,10,12,.3)}
.vivienda{width:min(480px,100%);display:grid;gap:8px;padding:16px 18px;border-radius:14px;background:rgba(20,24,28,.95);color:#f2efe8;font:14px/1.4 system-ui;box-shadow:0 12px 40px rgba(0,0,0,.5)}
header{display:flex;justify-content:space-between;align-items:center}.edif{color:#7ff0b4;font-weight:600;text-transform:uppercase;letter-spacing:.6px;font-size:12px}.x{border:0;background:transparent;color:#ddd;font:400 24px system-ui;cursor:pointer;line-height:1}
.vista-fila{display:flex;align-items:center;gap:6px}.vista{flex:1;min-width:0;width:100%;height:auto;aspect-ratio:360/230;border-radius:10px;background:radial-gradient(ellipse at 50% 60%,rgba(255,255,255,.14),rgba(255,255,255,.02) 70%)}
.flecha{flex:none;width:30px;height:46px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:#cfc8b8;cursor:pointer}.flecha svg{width:14px;height:18px;fill:currentColor}.flecha:hover:not(:disabled){color:#2ee88a;background:rgba(255,255,255,.06)}.flecha:disabled{opacity:.3;cursor:default}
.pisos{flex:none;width:64px;display:flex;flex-direction:column;align-items:center;gap:4px}.flecha.v{width:46px;height:30px}.flecha.v svg{width:18px;height:14px}.piso{color:#7ff0b4;font-size:11.5px;text-align:center;line-height:1.2}
.nombre{display:flex;flex-direction:column}.nombre b{font-size:20px}.nombre span{color:#a9a294;font-size:13px}.nombre small{color:#8d877b;font-size:12px}
.precio{font:700 24px system-ui;color:#ffd27a}.nota{margin:0;color:#cfc8b8}.mio{color:#5dff94;margin:2px 0}.error{color:#ff7a6b;margin:2px 0}
.botones{display:flex;gap:8px;margin-top:4px}.botones button{border:1px solid #3a4048;background:rgba(255,255,255,.08);color:#fff;border-radius:9px;padding:8px 16px;font:600 14px system-ui;cursor:pointer}
.botones .comprar{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}.botones .comprar:disabled{opacity:.5;cursor:default}
.ayuda{color:#8d877b;font-size:12px}.ayuda kbd{font:600 11px system-ui;padding:1px 5px;border-radius:4px;border:1px solid #4a4f57}
</style>
