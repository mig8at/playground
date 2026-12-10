<script setup>
// EL PANEL DEL TALLER (2026-11-28, fuera de views/DemoView.vue): pintar un bus o tu carro. La paleta de los grafitis y el grosor del pincel: se pinta toda la
// carrocería, sin elegir partes (2026-11-28). No sabe del 3D: muestra `taller` (views/demo/taller.js) y avisa
// lo que se toca —parte, fase, borrar, salir— y el pincel y el grosor elegidos (v-model:pincel, v-model:grosor).
import {GRAFITI,POR} from '../engine/grafiti.js';
// (los grosores del pincel: 5, 20 y 50 cm —desde el 2026-12-10 en píxeles de 1 cm—)
const GRUESOS=[1,4,10].map(g=>g*POR);
defineProps({taller:{type:Object,required:true},pincel:{type:Number,default:3},grosor:{type:Number,default:4}});
defineEmits(['parte','fase','borrar','salir','update:pincel','update:grosor']);
</script>

<template>
 <aside class="taller" aria-label="Pintar el vehículo"><div class="cab"><b>{{ taller.nombre[0].toUpperCase()+taller.nombre.slice(1) }}</b>
      <p>Clic o arrastra sobre la grilla para pintar; las ventanas, las ruedas y las luces no se pintan.</p></div>
     
     <div class="paleta"><button v-for="(c,i) in GRAFITI.paleta" :key="i" :class="{on:pincel===i,borra:!c}" :style="c?{background:c}:{}" :title="c||'Borrar'" @click="$emit('update:pincel',i)">{{ c?'':'×' }}</button></div>
     <div class="grosor"><span>Pincel</span><button v-for="g in GRUESOS" :key="g" :class="{on:grosor===g}" @click="$emit('update:grosor',g)"><i :style="{width:(4+g/POR*1.4)+'px',height:(4+g/POR*1.4)+'px'}"></i>{{ Math.round(g*GRAFITI.px*100) }} cm</button></div>
     <small class="cuenta">{{ taller.n }} píxeles pintados</small>
     <div class="botones"><button @click="$emit('borrar')">Borrar todo</button><button class="si" @click="$emit('salir')">Listo</button></div></aside>
</template>

<style scoped>
/* (el taller de los vehículos: el panel a la derecha, como la pregunta) */
.taller{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(330px,calc(100vw - 32px));display:grid;gap:11px;padding:16px;background:var(--panel,rgba(14,20,33,.84));border:1px solid var(--borde,rgba(255,255,255,.14));border-radius:14px;backdrop-filter:blur(16px);box-shadow:0 14px 36px rgba(0,0,0,.42);color:var(--tx2);font-family:'Rubik Variable','Rubik',system-ui,sans-serif}
.taller .cab{display:grid;gap:5px}.taller b{font:400 18px 'Bungee',Impact,system-ui;letter-spacing:.3px;color:var(--tx1,#fff)}.taller p{margin:0;font-size:12.5px;color:var(--tx3);line-height:1.45}
.taller .partes{display:flex;flex-wrap:wrap;gap:6px}.taller .partes button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 10px;font:600 13px inherit;cursor:pointer}.taller .partes button.on{background:rgba(46,232,138,.22);border-color:#2ee88a;color:#c9ffe3}
.taller .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:5px}.taller .paleta button{height:26px;border-radius:6px;border:1.5px solid rgba(255,255,255,.25);cursor:pointer;color:#fff;font:700 13px system-ui;background:transparent;transition:transform .12s,border-color .12s}.taller .paleta button:hover{transform:scale(1.1);border-color:#fff}.taller .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px;transform:scale(1.08)}
.taller .cuenta{font-size:12px;color:var(--tx3);font-variant-numeric:tabular-nums}
.taller .grosor{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx3)}.taller .grosor button{display:flex;align-items:center;gap:6px;border:1px solid var(--borde);background:rgba(255,255,255,.07);color:var(--tx1,#fff);border-radius:8px;padding:5px 9px;font:600 12px inherit;cursor:pointer;transition:background .15s,border-color .15s}.taller .grosor button:hover{background:rgba(255,255,255,.14)}.taller .grosor button.on{border-color:#2ee88a;background:rgba(46,232,138,.2);color:#c9ffe3}.taller .grosor i{display:inline-block;background:currentColor;border-radius:2px}
.taller .botones{display:flex;gap:8px}.taller .botones button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:10px;padding:9px;font:600 14px inherit;cursor:pointer;transition:background .15s}.taller .botones button:hover:not(:disabled){background:rgba(255,255,255,.15)}.taller .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a;font-weight:700}.taller .botones .si:hover:not(:disabled){background:#44f199}.taller .botones button:disabled{opacity:.45;cursor:default}
</style>
