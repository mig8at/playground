<script setup>
// EL PANEL DE LA OBRA (2026-11-28, Miguel: «que la misma persona pinte sobre el 3D… que vaya viendo cómo va quedando la casa»): pintar una
// casa, un edificio o un apartamento directo sobre el 3D (views/demo/obra.js). Las herramientas —lápiz, borrador, balde y girar (sin aerosol,
// gotero ni figuras desde el 2026-12-10), en íconos junto a deshacer, rehacer y la cuadrícula—, «Listo» y «Publicar» (sin plano 2D desde el 2026-12-10). No sabe del 3D: muestra `obra` y
// avisa lo que se toca.
//  · LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta de colores… ese cuadrito de muchos colores donde uno
//    selecciona el color que quiere, o el hexadecimal, y agregarlo a la paleta»): los colores de este mural (paleta, hasta 31); el selector
//    —un cuadro de saturación y brillo, la barra del matiz y el hexadecimal— agrega uno, cambia el elegido o lo quita (colores: las
//    funciones de la obra: agregar, cambiar, quitar, usado). Lo que se agrega queda también como «mi paleta» (lib/miPaleta.js).
//  · LA PUNTA: un cuadrado con su tamaño en píxeles de 1 cm desde el 2026-12-10 (grosor; antes de 5 cm), con el deslizador; sobre la pared, con [ y ] o Alt + la rueda.
import {ref,computed,watch} from 'vue';
import {GRAFITI} from '../engine/grafiti.js';
import {dinero} from '../engine/moneda.js';
// (EL CUPO DE BALDOSAS —2026-12-10, engine/cupo.js—: obra.baldosas = {obra, usadas, cupo, precio, saldo}: cuántas usa esta obra, cuántas
// con lo suyo ya publicado, de cuántas; si se pasa, cuántas faltan y el botón para comprarlas; si no, una más)
const B=computed(()=>props.obra?.baldosas||null),faltan=computed(()=>B.value?.cupo!=null?Math.max(0,B.value.usadas-B.value.cupo):0),aComprar=computed(()=>Math.max(1,faltan.value));
// (SIN MONEDAS —2026-12-11, Miguel: «arma el botón»—: si lo que cuestan las baldosas que faltan pasa de lo que tienes, en vez de un botón
// que el servidor iba a negar sale cuánto te falta y «Comprar monedas», que abre la tienda —components/PanelMonedas.vue— encima de la obra;
// al cerrarla, la obra vuelve a pedir el cupo con el saldo nuevo —DemoView.vue—)
const costo=computed(()=>B.value?.precio?aComprar.value*B.value.precio:0),corto=computed(()=>B.value?.saldo!=null&&B.value.saldo<costo.value);
const props=defineProps({obra:{type:Object,required:true},pincel:{type:Number,default:3},grosor:{type:Number,default:1},herramienta:{type:String,default:'lapiz'},paleta:{type:Array,default:()=>[]},colores:{type:Object,default:null},tamanoMax:{type:Number,default:64},modo:{type:String,default:'obra'}});
// (modo 'taller' —2026-12-10, Miguel: «la misma dinámica»—: el mismo panel para pintar tu carro —views/demo/taller.js—: la paleta es la del
// carro, sin «Publicar» —lo del carro se guarda en este navegador— ni paredes)
const esTaller=computed(()=>props.modo==='taller');
const emit=defineEmits(['update:pincel','update:grosor','update:herramienta','deshacer','rehacer','borrar','grilla','listo','publicar','comprar','monedas']);
// («Elegir baldosas» —2026-12-12, Miguel: «debería pedir que seleccionar antes de pintar»—: primero se eligen las baldosas y sólo ahí se
// pinta —views/demo/obra.js ELEGIR—; el carro no va en baldosas: en el taller no está)
const HERR=computed(()=>[...(esTaller.value?[]:[['elegir','Elegir baldosas','T']]),['lapiz','Lápiz','B'],['borrador','Borrador','E'],['balde','Balde','G'],['mano','Girar','H']]);
// (los íconos —2026-12-10, Miguel: «usa mejor iconos, eso para aprovechar el espacio»—: trazos de 24×24, con el nombre en el título)
const ICONO={elegir:'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM14 17.5l2.3 2.3 4.2-4.6',lapiz:'M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8zM13.5 7l3.5 3.5',
 borrador:'M8.5 20H20M4.6 14.6l8.8-8.8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L12 19.2a2.7 2.7 0 0 1-3.8 0l-3.6-3.6a.9.9 0 0 1 0-1zM9 10l5.6 5.6',
 balde:'M5 11l6.5-6.5L19 12l-6.5 6.5a1.4 1.4 0 0 1-2 0L5 13a1.4 1.4 0 0 1 0-2zM5 12h14M20.5 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3zM9 2.5l2.5 2',
 mano:'M7 11V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.4-2.6L3.3 15a1.5 1.5 0 0 1 2.3-2L7 14.5',
 deshacer:'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',rehacer:'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
 grilla:'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'};
const elegir=i=>{emit('update:pincel',i);if(props.herramienta!=='balde')emit('update:herramienta','lapiz');};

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
const medida=computed(()=>{const cm=props.grosor*GRAFITI.px*100;return cm>=100?(cm/100).toLocaleString('es-CO',{maximumFractionDigits:2})+' m':Math.round(cm*10)/10+' cm';});
const cuantos=computed(()=>Math.max(0,props.paleta.length-1));
</script>

<template>
 <aside class="obra" aria-label="Pintar sobre el 3D"><div class="cab"><b>{{ obra.nombre[0].toUpperCase()+obra.nombre.slice(1) }}</b>
   <p v-if="esTaller">Pinta encima: clic o arrastra sobre la carrocería; las ventanas, las ruedas y las luces no se pintan. Fuera del carro, o con la mano, se gira.</p>
   <p v-else>Elige las baldosas (T) y pinta encima: clic o arrastra sobre la pared. La rueda acerca hacia el ratón; fuera de la pared, o con el botón derecho, se gira.</p></div>
  <div class="herr"><button v-for="[id,t,k] in HERR" :key="id" :class="{on:herramienta===id}" :title="t+' ('+k+')'" :aria-label="t" @click="$emit('update:herramienta',id)"><svg viewBox="0 0 24 24"><path :d="ICONO[id]"/></svg></button>
   <i class="sep"></i><button :disabled="!obra.deshacer" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" @click="$emit('deshacer')"><svg viewBox="0 0 24 24"><path :d="ICONO.deshacer"/></svg></button><button :disabled="!obra.rehacer" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" @click="$emit('rehacer')"><svg viewBox="0 0 24 24"><path :d="ICONO.rehacer"/></svg></button><button v-if="!esTaller" :class="{on:obra.grilla}" title="Baldosas (#)" aria-label="Baldosas" @click="$emit('grilla')"><svg viewBox="0 0 24 24"><path :d="ICONO.grilla"/></svg></button></div>
  <div class="tit"><span>Paleta del {{ esTaller?'carro':'mural' }} · {{ cuantos }}/31</span><button class="mas" :class="{on:abierto}" title="Elegir un color: el cuadro, la barra o el hexadecimal" @click="abrir">{{ abierto?'Cerrar':'+ Color' }}</button></div>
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
  <div class="tit"><span>Punta</span><small>{{ grosor }} px · {{ medida }} · [ ] o Alt + rueda</small></div>
  <input class="tamano" type="range" min="1" :max="tamanoMax" :value="grosor" aria-label="Tamaño de la punta" @input="$emit('update:grosor',+$event.target.value)">
  <small class="cuenta"><template v-if="!esTaller">{{ obra.paredes }} {{ obra.paredes===1?'pared':'paredes' }} · </template>{{ obra.n.toLocaleString('es-CO') }} píxeles pintados<template v-if="obra.estado"> · {{ obra.estado }}</template></small>
  <div v-if="B" class="cupo" :class="{pasa:faltan>0}"><span>Baldosas: <b>{{ B.usadas }}</b><template v-if="B.cupo!=null"> de {{ B.cupo }}</template><small v-if="B.obra!==B.usadas"> ({{ B.obra }} de esta obra)</small></span>
   <button v-if="B.cupo!=null&&B.precio&&corto" class="comprar-monedas" title="Abre la tienda de monedas" @click="$emit('monedas')">Comprar monedas</button>
   <button v-else-if="B.cupo!=null&&B.precio" :disabled="corto" :title="`Cada baldosa de más cuesta ${dinero(B.precio)}`+(B.saldo!=null?` · tienes ${dinero(B.saldo)}`:'')" @click="$emit('comprar',aComprar)">{{ faltan>0?`Comprar ${aComprar}`:'Comprar 1 más' }} · {{ dinero(costo) }}</button>
   <p v-if="corto" class="falta">{{ faltan===0?'Otra baldosa cuesta':aComprar===1?'La baldosa que falta cuesta':`Las ${aComprar} baldosas que faltan cuestan` }} <span class="m">{{ dinero(costo) }}</span> y tienes <span class="m">{{ dinero(B.saldo) }}</span>: te faltan <b class="m">{{ dinero(costo-B.saldo) }}</b>.</p></div>
  <div class="fila"><button :disabled="!obra.n" @click="$emit('borrar')">Borrar todo</button></div>
  <div class="botones"><button v-if="!esTaller" :disabled="!obra.n" @click="$emit('publicar')">Publicar</button><button class="si" @click="$emit('listo')">Listo</button></div></aside>
</template>

<style scoped>
/* (como el panel del taller de los vehículos: a la derecha, sobre el 3D) */
.obra{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:10px;padding:14px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;backdrop-filter:blur(14px);color:var(--tx2)}
.obra .cab{display:grid;gap:6px}.obra b{font:700 17px system-ui;color:var(--tx1,#fff)}.obra p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.obra button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 8px;font:600 13px system-ui;cursor:pointer}.obra button:disabled{opacity:.45;cursor:default}
.obra button.on{border-color:#2ee88a;background:rgba(46,232,138,.2);color:#c9ffe3}
.obra .herr{display:flex;align-items:center;gap:4px}.obra .herr button{flex:1;display:grid;place-items:center;padding:6px 0;min-width:0}
.obra .herr svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.obra .herr .sep{width:1px;align-self:stretch;margin:2px 2px;background:var(--borde)}
.obra .tit{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--tx3)}.obra .tit small{font-size:11px;font-variant-numeric:tabular-nums}.obra .mas{padding:3px 9px;font-size:12px}
.obra .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.obra .paleta button{height:24px;padding:0;border-radius:5px;border:1px solid rgba(255,255,255,.25)}.obra .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}
.obra .selector{display:grid;gap:8px;padding:10px;border:1px solid var(--borde);border-radius:10px;background:rgba(0,0,0,.18)}
.obra .cuadro{position:relative;height:130px;border-radius:8px;cursor:crosshair;touch-action:none}.obra .cuadro i{position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.5);pointer-events:none}
.obra .matiz{-webkit-appearance:none;appearance:none;width:100%;height:12px;border-radius:6px;background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);outline:none}
.obra .matiz::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid rgba(0,0,0,.4)}
.obra .hex{display:flex;align-items:center;gap:8px}.obra .muestra{width:28px;height:28px;border-radius:7px;border:1px solid rgba(255,255,255,.3);flex:none}
.obra .hex input{flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid var(--borde);color:var(--tx1,#fff);border-radius:8px;padding:6px 9px;font:600 13px ui-monospace,monospace}
.obra .aviso{font-size:12px;color:#ffd38a}
.obra .tamano{width:100%;accent-color:#2ee88a}
.obra .fila{display:flex;gap:6px}.obra .fila button{flex:1}
.obra .cuenta{font-size:12px;color:var(--tx3)}
.obra .cupo{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--tx2);padding:6px 8px;border:1px solid rgba(46,232,138,.35);border-radius:8px;background:rgba(46,232,138,.06)}.obra .cupo small{color:var(--tx3)}.obra .cupo button{padding:4px 8px;font-size:12px}.obra .cupo.pasa{border-color:#ff4040;background:rgba(255,64,64,.16)}.obra .cupo.pasa b{color:#ff8a8a}
.obra .cupo .falta{flex-basis:100%;margin:0;color:var(--tx2)}.obra .cupo .falta b{color:#ff8a8a}.obra .cupo .falta .m{white-space:nowrap}.obra .cupo button.comprar-monedas{background:#f2c230;color:#2a2205;border-color:#f2c230;font-weight:700}
.obra .botones{display:flex;gap:8px}.obra .botones button{flex:1;border-radius:9px;padding:8px;font-size:14px}.obra .botones .si,.obra .selector .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
</style>
