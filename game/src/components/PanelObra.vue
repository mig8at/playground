<script setup>
// EL PANEL DE LA OBRA (2026-11-28, Miguel: «que la misma persona pinte sobre el 3D… que vaya viendo cómo va quedando la casa»): pintar una
// casa, un edificio o un apartamento directo sobre el 3D (views/demo/obra.js). Las herramientas del editor de murales —lápiz, borrador,
// balde, gotero, mano—, la paleta de los grafitis, el grueso, deshacer y rehacer, la cuadrícula, «Ver en plano» (el editor 2D sobre el
// mismo dibujo), «Listo» y «Publicar». No sabe del 3D: muestra `obra` y avisa lo que se toca.
import {GRAFITI} from '../engine/grafiti.js';
defineProps({obra:{type:Object,required:true},pincel:{type:Number,default:3},grosor:{type:Number,default:1},herramienta:{type:String,default:'lapiz'}});
defineEmits(['update:pincel','update:grosor','update:herramienta','deshacer','rehacer','borrar','grilla','plano','listo','publicar']);
const HERR=[['lapiz','Lápiz','B'],['aerosol','Aerosol','R'],['borrador','Borrador','E'],['balde','Balde','G'],['gotero','Gotero','I'],['mano','Girar','H']];
</script>

<template>
 <aside class="obra" aria-label="Pintar sobre el 3D"><div class="cab"><b>{{ obra.nombre[0].toUpperCase()+obra.nombre.slice(1) }}</b>
   <p>Pinta encima: clic o arrastra sobre una pared. El gotero toma el color de lo que toques, también de la ciudad. La rueda acerca hacia el ratón; fuera de la pared, o con el botón derecho, se gira.</p></div>
  <div class="herr"><button v-for="[id,t,k] in HERR" :key="id" :class="{on:herramienta===id}" :title="t+' ('+k+')'" @click="$emit('update:herramienta',id)">{{ t }}</button></div>
  <div class="paleta"><button v-for="(c,i) in GRAFITI.paleta" v-show="c" :key="i" :class="{on:pincel===i}" :style="{background:c}" :title="c" @click="$emit('update:pincel',i);if(herramienta!=='balde'&&herramienta!=='aerosol')$emit('update:herramienta','lapiz')"></button></div>
  <div class="grosor"><span>Grueso</span><button v-for="g in [1,4,10]" :key="g" :class="{on:grosor===g}" @click="$emit('update:grosor',g)"><i :style="{width:(4+g*1.4)+'px',height:(4+g*1.4)+'px'}"></i>{{ g*5 }} cm</button></div>
  <div class="fila"><button :disabled="!obra.deshacer" title="Deshacer (Ctrl+Z)" @click="$emit('deshacer')">↶ Deshacer</button><button :disabled="!obra.rehacer" title="Rehacer (Ctrl+Y)" @click="$emit('rehacer')">↷ Rehacer</button><button :class="{on:obra.grilla}" title="Cuadrícula (#)" @click="$emit('grilla')">#</button></div>
  <small class="cuenta">{{ obra.paredes }} {{ obra.paredes===1?'pared':'paredes' }} · {{ obra.n.toLocaleString('es-CO') }} píxeles pintados<template v-if="obra.estado"> · {{ obra.estado }}</template></small>
  <div class="fila"><button @click="$emit('plano')">Ver en plano</button><button :disabled="!obra.n" @click="$emit('borrar')">Borrar todo</button></div>
  <div class="botones"><button :disabled="!obra.n" @click="$emit('publicar')">Publicar</button><button class="si" @click="$emit('listo')">Listo</button></div></aside>
</template>

<style scoped>
/* (como el panel del taller de los vehículos: a la derecha, sobre el 3D) */
.obra{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(320px,calc(100vw - 32px));display:grid;gap:10px;padding:14px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;backdrop-filter:blur(14px);color:var(--tx2)}
.obra .cab{display:grid;gap:6px}.obra b{font:700 17px system-ui;color:var(--tx1,#fff)}.obra p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.obra button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 8px;font:600 13px system-ui;cursor:pointer}.obra button:disabled{opacity:.45;cursor:default}
.obra button.on{border-color:#2ee88a;background:rgba(46,232,138,.2);color:#c9ffe3}
.obra .herr{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.obra .herr button{padding:6px 2px;font-size:12px}
.obra .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.obra .paleta button{height:24px;padding:0;border-radius:5px;border:1px solid rgba(255,255,255,.25)}.obra .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}
.obra .grosor{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx3)}.obra .grosor button{display:flex;align-items:center;gap:6px;padding:4px 8px;font-size:12px}.obra .grosor i{display:inline-block;background:currentColor;border-radius:2px}
.obra .fila{display:flex;gap:6px}.obra .fila button{flex:1}.obra .fila button:last-child:first-child{flex:1}
.obra .cuenta{font-size:12px;color:var(--tx3)}
.obra .botones{display:flex;gap:8px}.obra .botones button{flex:1;border-radius:9px;padding:8px;font-size:14px}.obra .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
</style>
