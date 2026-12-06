<script setup>
// EL PASO DE COMPRAR (2026-12-06, Miguel: «luego sugiera comprar casa, apartamento o carro, y por último jugar»; «si no tiene monedas,
// entonces pueda omitir y seguir adelante»). El último paso de la entrada, con la ciudad ya elegida:
//  · TU APARTAMENTO: el primero es gratis —el servidor entrega el departamento libre más chico (servidor/pintura.mjs tomar 'entrada')—;
//    acá se toma y se muestra cuál es. Al lado, tres para subir de nivel —el departamento más grande que le sigue, una casa y una casa del
//    monte, libres y lo más baratos posible—, que se compran con las MONEDAS (las que se ganan pintando: engine/moneda.js);
//  · UN CARRO: los que se exhiben en los concesionarios de la ciudad (engine/concesionario.js exhibidosDe), con la BILLETERA de carros
//    (el estado del mundo en este navegador: lib/estadoGuardado.js). Son dos plata distintas —así están hoy en el juego—, y se dice cuál paga.
//  · Todo se puede saltar: «Entrar a la ciudad» va siempre.
// El plano sale del guardado de la entrada (lib/mapasGuardados.js: la ciudad ya se precargó al elegirla). Avisa `entrar` o `volver`.
import {ref,computed,onMounted} from 'vue';
import {planoDe} from '../lib/mapasGuardados.js';
import {propiedadesDe,CLASE} from '../engine/propiedades.js';
import {exhibidosDe,saldoDe as billeteraDe,esMio,comprar} from '../engine/concesionario.js';
import {dinero} from '../engine/moneda.js';
import {accionMural,leerMurales} from '../lib/pinturaGuardada.js';
import {cargarEstado,guardarEstado} from '../lib/estadoGuardado.js';
import {JUEGO} from '../engine/medidas.js';
const props=defineProps({ciudad:{type:Object,required:true},yo:{type:String,required:true}});
const emit=defineEmits(['entrar','volver']);
const COMPRAS={sugeridas:['departamento','casa','casa_monte']};

const listo=ref(false),error=ref(''),mia=ref(null),sugeridas=ref([]),monedas=ref(0),carros=ref([]),billetera=ref(0),aviso=ref(null),comprando=ref('');
let props_=[],estado=null;
const S=()=>props.ciudad.semilla,T=()=>props.ciudad.tamano;
// (las sugeridas: de cada clase, la libre más barata que sea más grande que la mía)
function sugerir(duenos){const area=mia.value?.area||0;
 sugeridas.value=COMPRAS.sugeridas.map(cl=>props_.filter(p=>p.clase===cl&&!duenos[p.id]&&p.area>area).sort((a,b)=>a.precio-b.precio)[0]).filter(Boolean);}
async function cargar(){listo.value=false;error.value='';
 const [{plano},t,m]=await Promise.all([planoDe({seed:S(),team:T(),parks:JUEGO.parques}),accionMural(S(),T(),props.yo,{accion:'tomar',propiedad:'entrada'}),leerMurales(S(),T(),props.yo)]);
 if(!plano){error.value='No se pudo armar el plano de la ciudad.';return;}
 props_=propiedadesDe(plano);monedas.value=m.saldo||0;
 mia.value=t?.ok?{...props_.find(p=>p.id===t.propiedad),nueva:!t.ya}:null;if(!t?.ok)aviso.value={tipo:'mal',texto:t?.razon||'No se pudo entregar tu apartamento.'};
 sugerir({...(m.duenos||{}),...(t?.ok?{[t.propiedad]:props.yo}:{})});
 estado=cargarEstado(S(),T());billetera.value=billeteraDe(estado);carros.value=exhibidosDe(plano).map(x=>({...x,mio:esMio(estado,x.id)}));listo.value=true;}
async function comprarCasa(p){if(comprando.value)return;comprando.value=p.id;const r=await accionMural(S(),T(),props.yo,{accion:'tomar',propiedad:p.id});comprando.value='';
 if(!r?.ok){aviso.value={tipo:'mal',texto:r?.razon||'No se pudo comprar.'};return;}monedas.value=r.saldo??monedas.value;aviso.value={tipo:'bien',texto:`Compraste ${titulo(p)} en ${p.direccion}.`};
 const m=await leerMurales(S(),T(),props.yo);sugerir(m.duenos||{});}
function comprarCarro(x){const r=comprar(estado,x);if(!r.ok){aviso.value={tipo:'mal',texto:'No se pudo: '+r.motivo+'.'};return;}guardarEstado(S(),T(),estado);billetera.value=billeteraDe(estado);
 carros.value=carros.value.map(c=>c.id===x.id?{...c,mio:true}:c);aviso.value={tipo:'bien',texto:`Compraste el ${x.nombre}: te espera en ${x.concesionario}.`};}
const faltan=(precio,saldo)=>saldo>=precio?'':'Te faltan '+dinero(precio-saldo);
const piso=p=>p.clase==='departamento'?(p.piso?`piso ${p.piso+1}`:'primer piso'):'';
// (la casa del monte trae en `nombre` para quién es —«Una persona»—: el título es su clase y eso va en el detalle)
const titulo=p=>p.clase==='casa_monte'?CLASE.casa_monte:p.nombre+(p.clase==='departamento'&&p.edificio?' · '+p.edificio:'');
const detalle=p=>[p.clase==='casa_monte'?'para '+p.nombre.toLowerCase():CLASE[p.clase],p.area+' m²',piso(p),p.parque?'cerca de un parque':''].filter(Boolean).join(' · ');
const compraste=computed(()=>carros.value.some(c=>c.mio));
onMounted(()=>{cargar();if(import.meta.env.DEV)window.__compras={mia,sugeridas,monedas,carros,billetera,comprarCarro,comprarCasa,listo};});
</script>

<template>
 <section class="compras" aria-label="Comprar antes de entrar">
  <header><button class="volver" @click="emit('volver')" aria-label="Volver a las ciudades">‹</button><h2>{{ ciudad.nombre }} · ¿compras algo?</h2></header>
  <p v-if="!listo&&!error" class="esperando">Preparando la ciudad…</p>
  <p v-else-if="error" class="esperando mal">{{ error }}</p>
  <template v-else>
   <p v-if="aviso" class="aviso" :class="aviso.tipo" role="status">{{ aviso.texto }}</p>
   <div class="bloques">
    <article class="bloque">
     <div class="cabeza"><b>Dónde vivir</b><span class="plata" title="Se ganan pintando las paredes de la calle y con los «me gusta»">Monedas: {{ dinero(monedas) }}</span></div>
     <div v-if="mia" class="tuyo"><small>{{ mia.nueva?'Te lo entregamos, gratis':'Ya es tuyo' }}</small><b>{{ titulo(mia) }}</b><span>{{ mia.direccion }} · {{ detalle(mia) }}</span></div>
     <p class="nota">Para mudarte a algo más grande:</p>
     <ul class="lista">
      <li v-for="p in sugeridas" :key="p.id"><div><b>{{ titulo(p) }}</b><span>{{ p.direccion }} · {{ detalle(p) }}</span></div>
       <div class="precio"><b>{{ dinero(p.precio) }}</b><button v-if="!faltan(p.precio,monedas)" class="comprar" :disabled="!!comprando" @click="comprarCasa(p)">{{ comprando===p.id?'Comprando…':'Comprar' }}</button><small v-else>{{ faltan(p.precio,monedas) }}</small></div></li>
     </ul>
     <p class="nota">Las monedas se ganan pintando las paredes de la calle.</p>
    </article>
    <article class="bloque">
     <div class="cabeza"><b>Un carro</b><span class="plata">Billetera: {{ dinero(billetera) }}</span></div>
     <p v-if="!carros.length" class="nota">Esta ciudad no tiene concesionarios todavía.</p>
     <ul class="lista">
      <li v-for="x in carros" :key="x.id"><div><b>{{ x.nombre }}</b><span>{{ x.concesionario }}</span></div>
       <div class="precio"><template v-if="x.mio"><span class="tuyo-chip">Tuyo</span></template><template v-else><b>{{ dinero(x.precio) }}</b>
        <button v-if="!faltan(x.precio,billetera)" class="comprar" @click="comprarCarro(x)">Comprar</button><small v-else>{{ faltan(x.precio,billetera) }}</small></template></div></li>
     </ul>
     <p class="nota">{{ compraste?'Lo encuentras en el concesionario.':'También se compran adentro, en los concesionarios.' }}</p>
    </article>
   </div>
   <div class="pie"><button class="cta" @click="emit('entrar')">Entrar a la ciudad ›</button><small>Puedes comprar después, adentro.</small></div>
  </template>
 </section>
</template>

<style scoped>
/* (con los tonos de la entrada —InicioView—; comprar en verde, como lo elegido en todo el juego) */
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.compras{margin:auto;width:min(920px,100% - 32px);padding:32px 0;display:flex;flex-direction:column;gap:18px}
header{display:flex;align-items:center;gap:12px}h2{margin:0;font:400 clamp(22px,4vw,32px)/1.15 var(--t);letter-spacing:.5px;color:var(--tx);text-shadow:0 2px 12px rgba(0,0,0,.6)}
.volver{width:40px;height:40px;border-radius:12px;border:1px solid var(--borde2);background:rgba(255,255,255,.06);font-size:24px;line-height:1;display:grid;place-items:center;flex:none}.volver:hover{background:rgba(255,255,255,.12)}
.esperando{text-align:center;color:var(--tx2)}.esperando.mal{color:#ffb4a6}
.aviso{margin:0;padding:10px 14px;border-radius:12px;font-weight:600;font-size:14px}.aviso.bien{background:rgba(46,232,138,.16);color:#9ff5c6;border:1px solid rgba(46,232,138,.4)}.aviso.mal{background:rgba(255,120,100,.14);color:#ffc2b6;border:1px solid rgba(255,120,100,.4)}
.bloques{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.bloque{display:flex;flex-direction:column;gap:10px;padding:18px;border-radius:18px;background:var(--panel);border:1px solid var(--borde);backdrop-filter:blur(16px) saturate(1.2)}
.cabeza{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}.cabeza>b{font:400 20px var(--t);letter-spacing:.5px}
.plata{font-size:13px;font-weight:600;color:var(--ambar);background:rgba(255,169,77,.12);border-radius:999px;padding:3px 10px}
.tuyo{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:14px;background:rgba(46,232,138,.12);border:1px solid rgba(46,232,138,.45)}
.tuyo small{color:#7ff0b4;font-weight:600;font-size:12.5px}.tuyo b{font-size:16px}.tuyo span{color:var(--tx2);font-size:13px}
.nota{margin:0;font-size:13px;color:var(--tx3)}
.lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.lista li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid var(--borde)}
.lista li>div:first-child{display:flex;flex-direction:column;min-width:0}.lista li span{color:var(--tx2);font-size:12.5px}
.precio{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none;text-align:right}.precio small{font-size:12px;color:var(--tx3)}
.comprar{padding:6px 14px;border-radius:10px;background:#2ee88a;color:#0f2a1d;font-weight:700;font-size:13px}.comprar:hover:not(:disabled){filter:brightness(1.08)}.comprar:disabled{opacity:.6;cursor:default}
.tuyo-chip{font-size:12.5px;font-weight:700;color:#0f2a1d;background:#2ee88a;border-radius:999px;padding:2px 10px}
.pie{display:flex;flex-direction:column;align-items:center;gap:8px}.pie small{color:var(--tx3);font-size:13px}
.cta{background:linear-gradient(180deg,var(--ambar),var(--ambar2));color:#1d1206;font-weight:700;font-size:18px;border-radius:14px;padding:15px 44px;box-shadow:0 8px 24px -8px rgba(255,122,61,.7),inset 0 1px 0 rgba(255,255,255,.4);transition:transform .12s,filter .12s}
.cta:hover{transform:translateY(-1px);filter:brightness(1.06)}
</style>
