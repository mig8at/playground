<script setup>
// EL PANEL DEL TALLER (2026-11-28, fuera de views/DemoView.vue): pintar un bus o tu carro. Paso 2, las partes —un botón por lienzo de la
// carrocería—; paso 3, la paleta de los grafitis y el grosor del pincel. No sabe del 3D: muestra `taller` (views/demo/taller.js) y avisa
// lo que se toca —parte, fase, borrar, salir— y el pincel y el grosor elegidos (v-model:pincel, v-model:grosor).
import {GRAFITI} from '../engine/grafiti.js';
defineProps({taller:{type:Object,required:true},pincel:{type:Number,default:3},grosor:{type:Number,default:4}});
defineEmits(['parte','fase','borrar','salir','update:pincel','update:grosor']);
</script>

<template>
 <aside class="taller" aria-label="Pintar el vehículo"><div class="cab"><b>{{ taller.nombre[0].toUpperCase()+taller.nombre.slice(1) }}</b>
      <p v-if="taller.fase==='elegir'">Toca las partes que quieres pintar: se marcan en verde. Arrastra afuera para girarlo.</p><p v-else>Clic o arrastra sobre la grilla para pintar; las ventanas, las ruedas y las luces no se pintan.</p></div>
     <div v-if="taller.fase==='elegir'" class="partes"><button v-for="p in taller.partes" :key="p.id" :class="{on:taller.elegidas.includes(p.id)}" @click="$emit('parte',p.id)">{{ p.nombre }}</button></div>
     <div v-else class="paleta"><button v-for="(c,i) in GRAFITI.paleta" :key="i" :class="{on:pincel===i,borra:!c}" :style="c?{background:c}:{}" :title="c||'Borrar'" @click="$emit('update:pincel',i)">{{ c?'':'×' }}</button></div>
     <div v-if="taller.fase==='pintar'" class="grosor"><span>Pincel</span><button v-for="g in [1,4,10]" :key="g" :class="{on:grosor===g}" @click="$emit('update:grosor',g)"><i :style="{width:(4+g*1.4)+'px',height:(4+g*1.4)+'px'}"></i>{{ g*5 }} cm</button></div>
     <small class="cuenta">{{ taller.n }} píxeles pintados<template v-if="taller.fase==='pintar'"> · {{ taller.elegidas.length }} {{ taller.elegidas.length===1?'parte':'partes' }}</template></small>
     <div class="botones"><template v-if="taller.fase==='elegir'"><button class="si" :disabled="!taller.elegidas.length" @click="$emit('fase','pintar')" title="Enter">{{ taller.elegidas.length?`Pintar ${taller.elegidas.length} ${taller.elegidas.length===1?'parte':'partes'}`:'Pintar' }}</button><button @click="$emit('salir')">Listo</button></template>
      <template v-else><button @click="$emit('fase','elegir')">‹ Partes</button><button @click="$emit('borrar')">Borrar</button><button class="si" @click="$emit('salir')">Listo</button></template></div></aside>
</template>

<style scoped>
/* (el taller de los vehículos: el panel a la derecha, como la pregunta) */
.taller{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(320px,calc(100vw - 32px));display:grid;gap:10px;padding:14px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;backdrop-filter:blur(14px);color:var(--tx2)}
.taller .cab{display:grid;gap:6px}.taller b{font:700 17px system-ui;color:var(--tx1,#fff)}.taller p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.taller .partes{display:flex;flex-wrap:wrap;gap:6px}.taller .partes button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 10px;font:600 13px system-ui;cursor:pointer}.taller .partes button.on{background:rgba(46,232,138,.22);border-color:#2ee88a;color:#c9ffe3}
.taller .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.taller .paleta button{height:24px;border-radius:5px;border:1px solid rgba(255,255,255,.25);cursor:pointer;color:#fff;font:700 13px system-ui;background:transparent}.taller .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}
.taller .cuenta{font-size:12px;color:var(--tx3)}
.taller .grosor{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx3)}.taller .grosor button{display:flex;align-items:center;gap:6px;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:4px 8px;font:600 12px system-ui;cursor:pointer}.taller .grosor button.on{border-color:#2ee88a;background:rgba(46,232,138,.18)}.taller .grosor i{display:inline-block;background:currentColor;border-radius:2px}
.taller .botones{display:flex;gap:8px}.taller .botones button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:9px;padding:8px;font:600 14px system-ui;cursor:pointer}.taller .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}.taller .botones button:disabled{opacity:.45;cursor:default}
</style>
