<script setup>
// EL PANEL DE LA OBRA (2026-11-28, Miguel: «que la misma persona pinte sobre el 3D… que vaya viendo cómo va quedando la casa»): pintar una
// casa, un edificio o un apartamento directo sobre el 3D (views/demo/obra.js). Las herramientas —lápiz, aerosol, borrador, balde, gotero,
// girar—, deshacer y rehacer, la cuadrícula, «Listo» y «Publicar» (sin plano 2D desde el 2026-12-10). No sabe del 3D: muestra `obra` y
// avisa lo que se toca.
//  · LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta de colores… ese cuadrito de muchos colores donde uno
//    selecciona el color que quiere, o el hexadecimal, y agregarlo a la paleta»): los colores de este mural (paleta, hasta 31); el selector
//    —un cuadro de saturación y brillo, la barra del matiz y el hexadecimal— agrega uno, cambia el elegido o lo quita (colores: las
//    funciones de la obra: agregar, cambiar, quitar, usado). Lo que se agrega queda también como «mi paleta» (lib/miPaleta.js).
//  · LA PUNTA (2026-12-10, «en vez de grueso de lápiz, una figura… el cuadrado, el círculo y el triángulo, y darle un tamaño»): su figura
//    (forma) y su tamaño en píxeles de 5 cm (grosor), con el deslizador; sobre la pared, con [ y ] o Alt + la rueda.
//  · LA FIGURA (2026-12-10, «que se puedan mover y redimensionar las figuras sobre la pared»): la herramienta Figura deja una figura
//    encima de la pared que se mueve y se agranda antes de pintarla (views/demo/obra.js); mientras está, su tamaño y «Aplicar» / «Cancelar».
import {ref,computed,watch} from 'vue';
const props=defineProps({obra:{type:Object,required:true},pincel:{type:Number,default:3},grosor:{type:Number,default:1},herramienta:{type:String,default:'lapiz'},forma:{type:String,default:'cuadrado'},paleta:{type:Array,default:()=>[]},colores:{type:Object,default:null},tamanoMax:{type:Number,default:64}});
const emit=defineEmits(['update:pincel','update:grosor','update:herramienta','update:forma','deshacer','rehacer','borrar','grilla','listo','publicar','aplicar-figura','cancelar-figura']);
const HERR=[['lapiz','Lápiz','B'],['figura','Figura','F'],['aerosol','Aerosol','R'],['borrador','Borrador','E'],['balde','Balde','G'],['gotero','Gotero','I'],['mano','Girar','H']];
const FORMAS=[['cuadrado','Cuadrado'],['circulo','Círculo'],['triangulo','Triángulo']];
const elegir=i=>{emit('update:pincel',i);if(props.herramienta!=='balde'&&props.herramienta!=='aerosol')emit('update:herramienta','lapiz');};

// (el selector: matiz 0–360, saturación y brillo 0–1; el hexadecimal sigue a los tres y al revés)
const abierto=ref(false),h=ref(0),s=ref(1),v=ref(1),hexTxt=ref('#e2433b'),aviso=ref('');
const aHex=(H,S,V)=>{const f=n=>{const k=(n+H/60)%6,c=V-V*S*Math.max(0,Math.min(k,4-k,1));return Math.round(c*255).toString(16).padStart(2,'0');};return '#'+f(5)+f(3)+f(1);};
function deHex(x){const m=/^#?([0-9a-f]{6})$/i.exec(String(x).trim());if(!m)return null;const n=parseInt(m[1],16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
 let H=0;if(d){if(mx===r)H=60*(((g-b)/d)%6);else if(mx===g)H=60*((b-r)/d+2);else H=60*((r-g)/d+4);}return {h:(H+360)%360,s:mx?d/mx:0,v:mx,hex:'#'+m[1].toLowerCase()};}
const actual=computed(()=>aHex(h.value,s.value,v.value));
watch(actual,x=>{if(deHex(hexTxt.value)?.hex!==x)hexTxt.value=x;});
function alHex(){const c=deHex(hexTxt.value);if(!c)return;h.value=c.h;s.value=c.s;v.value=c.v;}
function abrir(){abierto.value=!abierto.value;aviso.value='';const c=deHex(props.paleta[props.pincel]||'#e2433b');if(c){h.value=c.h;s.value=c.s;v.value=c.v;hexTxt.value=c.hex;}}
// (el cuadro: x es la saturación, y el brillo de arriba abajo; se arrastra)
const cuadro=ref(null);let arrastra=false;
function enCuadro(e){const r=cuadro.value.getBoundingClientRect();s.value=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));v.value=Math.max(0,Math.min(1,1-(e.clientY-r.top)/r.height));}
const bajar=e=>{arrastra=true;cuadro.value.setPointerCapture?.(e.pointerId);enCuadro(e);},mover=e=>{if(arrastra)enCuadro(e);},soltar=()=>{arrastra=false;};
function agregar(){const r=props.colores?.agregar(actual.value);aviso.value=r?.ok?(r.ya?'Ya estaba en la paleta: elegido.':''):(r?.razon||'');}
function cambiar(){if(!(props.pincel>0))return;const r=props.colores?.cambiar(props.pincel,actual.value);aviso.value=r?.ok?'':'No se pudo cambiar.';}
function quitar(){if(!(props.pincel>0))return;const r=props.colores?.quitar(props.pincel);aviso.value=r?.ok?'':(r?.razon||'No se pudo quitar.');}
const cuantos=computed(()=>Math.max(0,props.paleta.length-1));
</script>

<template>
 <aside class="obra" aria-label="Pintar sobre el 3D"><div class="cab"><b>{{ obra.nombre[0].toUpperCase()+obra.nombre.slice(1) }}</b>
   <p>Pinta encima: clic o arrastra sobre una pared. El gotero toma el color de lo que toques, también de la ciudad, y lo agrega a tu paleta. La rueda acerca hacia el ratón; fuera de la pared, o con el botón derecho, se gira.</p></div>
  <div class="herr"><button v-for="[id,t,k] in HERR" :key="id" :class="{on:herramienta===id}" :title="t+' ('+k+')'" @click="$emit('update:herramienta',id)">{{ t }}</button></div>
  <div class="tit"><span>Paleta del mural · {{ cuantos }}/31</span><button class="mas" :class="{on:abierto}" title="Elegir un color: el cuadro, la barra o el hexadecimal" @click="abrir">{{ abierto?'Cerrar':'+ Color' }}</button></div>
  <div class="paleta"><button v-for="(c,i) in paleta" v-show="i>0&&c" :key="i+c" :class="{on:pincel===i}" :style="{background:c}" :title="c" @click="elegir(i)"></button></div>
  <div v-if="abierto" class="selector">
   <div ref="cuadro" class="cuadro" :style="{background:`linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${h}deg 100% 50%))`}" @pointerdown="bajar" @pointermove="mover" @pointerup="soltar">
    <i :style="{left:(s*100)+'%',top:((1-v)*100)+'%',background:actual}"></i></div>
   <input v-model.number="h" class="matiz" type="range" min="0" max="359" aria-label="Matiz">
   <div class="hex"><span class="muestra" :style="{background:actual}"></span><input v-model="hexTxt" maxlength="7" spellcheck="false" aria-label="Hexadecimal" @input="alHex" @keydown.enter="agregar"></div>
   <div class="fila"><button class="si" @click="agregar">Agregar a mi paleta</button></div>
   <div class="fila"><button :disabled="!(pincel>0)" title="El elegido pasa a este color; lo pintado con él también cambia" @click="cambiar">Cambiar el elegido</button><button :disabled="!(pincel>0)||cuantos<2" title="Sólo si no está pintado" @click="quitar">Quitar el elegido</button></div>
   <small v-if="aviso" class="aviso">{{ aviso }}</small>
  </div>
  <div v-if="herramienta==='figura'" class="figura"><template v-if="obra.figura"><b>Figura · {{ obra.figura.w }} × {{ obra.figura.h }} px</b><small>Arrastra por dentro para moverla y por una esquina para el tamaño (Mayús: sin deformarla).</small>
    <div class="fila"><button class="si" title="Pintarla (Enter)" @click="$emit('aplicar-figura')">Aplicar · Enter</button><button title="Descartarla (Esc)" @click="$emit('cancelar-figura')">Cancelar · Esc</button></div></template>
   <small v-else>Arrastra sobre una pared para dibujar la figura —o haz clic para ponerla del tamaño de la punta—; después la mueves, la agrandas y la aplicas.</small></div>
  <div class="tit"><span>{{ herramienta==='figura'?'Figura':'Punta' }}</span><small>{{ grosor }} px · {{ grosor*5 }} cm · [ ] o Alt + rueda</small></div>
  <div class="formas"><button v-for="[id,t] in FORMAS" :key="id" :class="{on:forma===id}" :title="t" @click="$emit('update:forma',id)">
    <svg viewBox="0 0 20 20"><rect v-if="id==='cuadrado'" x="3" y="3" width="14" height="14" rx="1"/><circle v-else-if="id==='circulo'" cx="10" cy="10" r="7.5"/><path v-else d="M10 2.5L18 17H2z"/></svg>{{ t }}</button></div>
  <input class="tamano" type="range" min="1" :max="tamanoMax" :value="grosor" aria-label="Tamaño de la punta" @input="$emit('update:grosor',+$event.target.value)">
  <div class="fila"><button :disabled="!obra.deshacer" title="Deshacer (Ctrl+Z)" @click="$emit('deshacer')">↶ Deshacer</button><button :disabled="!obra.rehacer" title="Rehacer (Ctrl+Y)" @click="$emit('rehacer')">↷ Rehacer</button><button :class="{on:obra.grilla}" title="Cuadrícula (#)" @click="$emit('grilla')">#</button></div>
  <small class="cuenta">{{ obra.paredes }} {{ obra.paredes===1?'pared':'paredes' }} · {{ obra.n.toLocaleString('es-CO') }} píxeles pintados<template v-if="obra.estado"> · {{ obra.estado }}</template></small>
  <div class="fila"><button :disabled="!obra.n" @click="$emit('borrar')">Borrar todo</button></div>
  <div class="botones"><button :disabled="!obra.n" @click="$emit('publicar')">Publicar</button><button class="si" @click="$emit('listo')">Listo</button></div></aside>
</template>

<style scoped>
/* (como el panel del taller de los vehículos: a la derecha, sobre el 3D) */
.obra{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:10px;padding:14px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;backdrop-filter:blur(14px);color:var(--tx2)}
.obra .cab{display:grid;gap:6px}.obra b{font:700 17px system-ui;color:var(--tx1,#fff)}.obra p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.obra button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 8px;font:600 13px system-ui;cursor:pointer}.obra button:disabled{opacity:.45;cursor:default}
.obra button.on{border-color:#2ee88a;background:rgba(46,232,138,.2);color:#c9ffe3}
.obra .herr{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.obra .herr button{padding:6px 2px;font-size:12px}
.obra .tit{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--tx3)}.obra .tit small{font-size:11px;font-variant-numeric:tabular-nums}.obra .mas{padding:3px 9px;font-size:12px}
.obra .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.obra .paleta button{height:24px;padding:0;border-radius:5px;border:1px solid rgba(255,255,255,.25)}.obra .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}
.obra .selector{display:grid;gap:8px;padding:10px;border:1px solid var(--borde);border-radius:10px;background:rgba(0,0,0,.18)}
.obra .cuadro{position:relative;height:130px;border-radius:8px;cursor:crosshair;touch-action:none}.obra .cuadro i{position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.5);pointer-events:none}
.obra .matiz{-webkit-appearance:none;appearance:none;width:100%;height:12px;border-radius:6px;background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);outline:none}
.obra .matiz::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid rgba(0,0,0,.4)}
.obra .hex{display:flex;align-items:center;gap:8px}.obra .muestra{width:28px;height:28px;border-radius:7px;border:1px solid rgba(255,255,255,.3);flex:none}
.obra .hex input{flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid var(--borde);color:var(--tx1,#fff);border-radius:8px;padding:6px 9px;font:600 13px ui-monospace,monospace}
.obra .aviso{font-size:12px;color:#ffd38a}
.obra .formas{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.obra .formas button{display:flex;align-items:center;justify-content:center;gap:5px;padding:6px 2px;font-size:12px}.obra .formas svg{width:15px;height:15px;fill:currentColor}
.obra .tamano{width:100%;accent-color:#2ee88a}
.obra .figura{display:grid;gap:6px;padding:9px;border:1px solid rgba(46,232,138,.4);border-radius:10px;background:rgba(46,232,138,.07)}.obra .figura b{font-size:13px;color:#c9ffe3}.obra .figura small{font-size:12px;color:var(--tx3);line-height:1.35}.obra .figura .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
.obra .fila{display:flex;gap:6px}.obra .fila button{flex:1}
.obra .cuenta{font-size:12px;color:var(--tx3)}
.obra .botones{display:flex;gap:8px}.obra .botones button{flex:1;border-radius:9px;padding:8px;font-size:14px}.obra .botones .si,.obra .selector .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
</style>
