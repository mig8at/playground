<script setup>
// LAS MONEDAS (2026-12-10, Miguel: «trabaja en la compra de monedas y que cada día le reinicien el cupo de monedas gratis por día, sin
// acumulación»): lo que puedes gastar —las tuyas más las del día—, las del día con cuándo vuelven, y los paquetes para comprar más
// (engine/moneda.js PAQUETES). El pago es el del servidor (servidor/pintura.mjs comprarMonedas): con el SIMULADO —desarrollo— se dice que
// es de prueba y no se cobra nada; sin medio de pago, no se vende. No sabe del 3D: pide y avisa el saldo nuevo (emit 'saldo').
import {ref,computed,onMounted,onBeforeUnmount} from 'vue';
import {accionMural} from '../lib/pinturaGuardada.js';
import {dinero,pesos} from '../engine/moneda.js';
const props=defineProps({seed:{type:Number,required:true},team:{type:Number,required:true},yo:{type:String,required:true}});
const emit=defineEmits(['cerrar','saldo']);
const M=ref(null),aviso=ref(''),ocupado=ref(''),ahora=ref(Date.now());let reloj=0;
async function cargar(){const r=await accionMural(props.seed,props.team,props.yo,{accion:'monedas'});if(r?.ok){M.value=r;emit('saldo',r.saldo);}else aviso.value=r?.razon||'No se pudo leer tu saldo: sin conexión con el servidor.';}
async function comprar(p){if(ocupado.value)return;ocupado.value=p.id;aviso.value='';const r=await accionMural(props.seed,props.team,props.yo,{accion:'comprarMonedas',paquete:p.id});ocupado.value='';
 if(r?.ok){aviso.value=`Compraste ${dinero(r.monedas)}${r.simulado?' (pago de prueba: no se cobró nada)':''}.`;await cargar();}else aviso.value=r?.razon||'No se pudo comprar.';}
// (cuánto falta para que vuelvan las del día)
const falta=computed(()=>{const t=M.value?.hoy?.reinicia;if(!t)return '';const ms=Math.max(0,Date.parse(t)-ahora.value),h=Math.floor(ms/36e5),m=Math.floor(ms%36e5/6e4);return h?`${h} h ${m} min`:`${m} min`;});
const parteDia=computed(()=>M.value?Math.round(100*M.value.hoy.libre/M.value.hoy.diaria):0);
onMounted(()=>{cargar();reloj=setInterval(()=>{ahora.value=Date.now();},30000);});onBeforeUnmount(()=>clearInterval(reloj));
</script>

<template>
 <div class="monedas-fondo" @click.self="$emit('cerrar')"><section class="monedas" aria-label="Tus monedas">
  <header><b>Tus monedas</b><button class="x" title="Cerrar (Esc)" @click="$emit('cerrar')">×</button></header>
  <template v-if="M">
   <div class="total">{{ dinero(M.saldo) }}<small>para gastar hoy</small></div>
   <div class="dia"><div class="fila"><span>Monedas del día</span><b>{{ dinero(M.hoy.libre) }} de {{ dinero(M.hoy.diaria) }}</b></div>
    <div class="barra"><i :style="{width:parteDia+'%'}"></i></div>
    <small>Vuelven a {{ dinero(M.hoy.diaria) }} a medianoche (en {{ falta }}). Lo que no gastes hoy no se acumula. Al comprar se gastan primero estas.</small></div>
   <div class="fila guardadas"><span>Tus monedas guardadas</span><b>{{ dinero(M.guardado) }}</b></div>
   <h3>Comprar monedas</h3>
   <p v-if="M.pagos==='simulado'" class="prueba">Pago de prueba: no se cobra dinero de verdad.</p>
   <p v-else-if="!M.pagos" class="prueba">La compra de monedas todavía no está disponible.</p>
   <div class="paquetes"><button v-for="p in M.paquetes" :key="p.id" class="paquete" :disabled="!M.pagos||!!ocupado" @click="comprar(p)">
    <b>{{ p.nombre }}</b><span class="m">{{ dinero(p.monedas) }}</span><span class="cop">{{ ocupado===p.id?'Comprando…':pesos(p.cop) }}</span></button></div>
  </template>
  <p v-else-if="!aviso" class="cargando">Leyendo tu saldo…</p>
  <p v-if="aviso" class="aviso">{{ aviso }}</p>
 </section></div>
</template>

<style scoped>
.monedas-fondo{position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:rgba(0,0,0,.35)}
.monedas{width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:12px;padding:16px;border-radius:14px;background:var(--panel,rgba(14,20,33,.92));border:1px solid var(--borde,rgba(255,255,255,.14));backdrop-filter:blur(16px);box-shadow:0 14px 36px rgba(0,0,0,.42);color:var(--tx2,#dfe6ee);font:14px system-ui}
header{display:flex;align-items:center;justify-content:space-between}header b{font:400 18px 'Bungee',Impact,system-ui;color:var(--tx1,#fff)}
.x{border:none;background:transparent;color:var(--tx2,#dfe6ee);font-size:22px;line-height:1;cursor:pointer}
.total{display:grid;font:700 28px system-ui;color:#ffd76a}.total small{font:500 12px system-ui;color:var(--tx3,#9aa6b2)}
.dia{display:grid;gap:6px;padding:10px;border-radius:10px;background:rgba(255,255,255,.05)}.dia small{font-size:12px;color:var(--tx3,#9aa6b2);line-height:1.4}
.barra{height:8px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden}.barra i{display:block;height:100%;background:#2ee88a}
.fila{display:flex;justify-content:space-between;gap:8px;font-size:13px}.fila b{font:700 13px system-ui;color:var(--tx1,#fff)}.guardadas{padding:0 2px}
h3{margin:4px 0 0;font:700 14px system-ui;color:var(--tx1,#fff)}
.prueba{margin:0;font-size:12px;color:#ffd38a}
.paquetes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.paquete{display:grid;gap:4px;justify-items:center;padding:10px 6px;border-radius:10px;border:1px solid var(--borde,rgba(255,255,255,.14));background:rgba(255,255,255,.07);color:var(--tx1,#fff);cursor:pointer;font:600 13px system-ui}
.paquete:hover:not(:disabled){border-color:#2ee88a;background:rgba(46,232,138,.12)}.paquete:disabled{opacity:.5;cursor:default}
.paquete .m{color:#ffd76a;font-weight:700}.paquete .cop{font-size:12px;color:var(--tx3,#9aa6b2)}
.aviso{margin:0;font-size:13px;color:#c9ffe3}.cargando{margin:0;color:var(--tx3,#9aa6b2)}
</style>
