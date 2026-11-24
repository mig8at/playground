<script setup>
// LA LINTERNA, EN GRANDE (2026-11-24, Miguel: «muéstrame a nivel conceptual, en el 2D, cómo estaría el tema de la linterna… la
// apertura de la cámara con respecto a lo que ve el usuario… quiero verlo en preview»). El plano entero de la ciudad con una cámara
// que se pone con un clic y se apunta arrastrando; el mismo cálculo del juego (engine/visibles.js visiblesCalleExacta: el horizonte
// sobre las cajitas de los edificios) dice qué se dibuja:
//  · el cono que VE el usuario (la apertura de la cámara) y, a cada lado, el MARGEN que se carga de antemano para girar sin huecos;
//  · la luz: hasta dónde llega la vista a ras del ojo en cada rumbo (lo de atrás de la primera cajita alta queda en sombra);
//  · los lotes: los que ve el usuario, los que se dibujan sólo por el margen y los que no se dibujan (tapados o fuera del cono).
// /linterna?ciudad=1&jugadores=3. Sin three.js.
import {ref,reactive,onMounted,onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import {planoDe} from '../lib/mapasGuardados.js';
import {visiblesCalleExacta,alturasDe,VISIBLES_CALLE} from '../engine/visibles.js';
import {CELL} from '../engine/blueprint.js';
import {ALTURA} from '../engine/medidas.js';
const PISOS_MAX=8;

const route=useRoute();
const seed=Math.max(1,Number(route.query.ciudad)||1),team=Math.max(2,Number(route.query.jugadores)||3);
const estado=ref('Armando el plano…'),lienzo=ref(null),host=ref(null);
// (la cámara: dónde está, hacia dónde mira —yaw como en three: adelante es (−sin, −cos)—, su apertura, el margen y la altura del ojo)
const cam=reactive({x:0,z:0,yaw:0,fov:72,aspect:16/9,margen:VISIBLES_CALLE.margen,ojo:1.65,alcance:270});
// (LA ALTURA DEL OJO, POR PISOS —2026-11-24, Miguel: «la altura del ojo debería estar por pisos, para saber cuándo va a mirar sobre el
// piso 1, 2, 3…»—: 0 es la calle; n, el ojo de alguien parado en el piso n —n × ALTURA.piso más OJO—, y el último paso, el dron)
const OJO=1.65,DRON=30,piso=ref(0);
watch(piso,n=>{cam.ojo=n>PISOS_MAX?DRON:n*ALTURA.piso+OJO;});
const cifras=reactive({ve:0,margen:0,total:0,ms:0,afuera:0});
let bp=null,A=null,vista=null,soloCono=null,k=1,ox=0,oz=0,arrastre=null;

const X=x=>ox+x*k,Z=z=>oz+z*k,deX=px=>(px-ox)/k,deZ=pz=>(pz-oz)/k;
const libre=(x,z)=>{const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);return cx<0||cz<0||cx>=A.W||cz>=A.H||A.lote[cz*A.W+cx]<0;};

function calcular(){const c={x:cam.x,y:cam.ojo,z:cam.z,yaw:cam.yaw,fov:cam.fov,aspect:cam.aspect};const t0=performance.now();
 vista=visiblesCalleExacta(bp,c,cam.margen,cam.alcance,{traza:true});cifras.ms=performance.now()-t0;
 // (lo que de verdad ve el usuario: el mismo cálculo sin margen)
 soloCono=visiblesCalleExacta(bp,c,0,cam.alcance,{traza:true});
 const conPartes=bp.lots.filter(L=>L.parts?.length);cifras.total=conPartes.length;cifras.ve=conPartes.filter(L=>soloCono.lotes.has(L.id)).length;cifras.margen=conPartes.filter(L=>vista.lotes.has(L.id)&&!soloCono.lotes.has(L.id)).length;
 dibujar();}

function luzDe(t,color){const g=lienzo.value.getContext('2d'),R=[...t.rayos].sort((a,b)=>a.a-b.a);g.fillStyle=color;g.beginPath();g.moveTo(X(t.x),Z(t.z));for(const r of R)g.lineTo(X(t.x+Math.cos(r.a)*r.d),Z(t.z+Math.sin(r.a)*r.d));g.closePath();g.fill();}
function dibujar(){const c=lienzo.value;if(!c||!bp)return;const g=c.getContext('2d'),dpr=Math.min(2,window.devicePixelRatio||1),Wc=c.clientWidth,Hc=c.clientHeight;
 if(c.width!==Math.round(Wc*dpr)){c.width=Math.round(Wc*dpr);c.height=Math.round(Hc*dpr);}g.setTransform(dpr,0,0,dpr,0,0);
 g.fillStyle='#101317';g.fillRect(0,0,Wc,Hc);
 // (el suelo de la ciudad)
 g.fillStyle='#1b2026';g.fillRect(X(0),Z(0),A.W*CELL*k,A.H*CELL*k);
 // (la luz del margen —más tenue— y la del cono que ve el usuario)
 if(vista?.traza)luzDe(vista.traza,'rgba(255,214,120,.10)');
 if(soloCono?.traza)luzDe(soloCono.traza,'rgba(255,214,120,.24)');
 // (los lotes: cada casilla, más clara cuanto más alta; con su estado)
 const altoMax=Math.max(...A.alto);
 for(const L of bp.lots){if(!L.parts?.length)continue;const ve=soloCono?.lotes.has(L.id),mg=!ve&&vista?.lotes.has(L.id);
  for(const p of L.parts){const h=(L.levels?.length||L.floors||1)*3,t=h/altoMax;
   g.fillStyle=ve?`rgba(240,180,70,${.55+.45*t})`:mg?`rgba(120,170,230,${.5+.4*t})`:`rgba(${60+50*t},${66+50*t},${74+50*t},1)`;g.fillRect(X(p.x),Z(p.y),p.w*k,p.h*k);
   g.strokeStyle=ve?'#ffd98a':mg?'#a9cdf5':'#4b525b';g.lineWidth=1;g.strokeRect(X(p.x)+.5,Z(p.y)+.5,p.w*k-1,p.h*k-1);}
  // (los pisos, en el medio del lote más grande)
  if(k>1.6){const p=L.parts.reduce((a,b)=>a.w*a.h>b.w*b.h?a:b);g.fillStyle=ve?'#3a2a08':mg?'#0f2742':'#9aa3ad';g.font='600 10px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(`${L.levels?.length||L.floors}p`,X(p.x+p.w/2),Z(p.y+p.h/2));}}
 // (el cono: lo que ve el usuario, lleno; el margen, punteado)
 const t=vista?.traza;if(t){const hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),R=cam.alcance;
  g.strokeStyle='#ffd27a';g.lineWidth=2;g.beginPath();for(const s of [-1,1]){const a=t.base+s*hf;g.moveTo(X(cam.x),Z(cam.z));g.lineTo(X(cam.x+Math.cos(a)*R),Z(cam.z+Math.sin(a)*R));}g.stroke();
  g.setLineDash([6,5]);g.strokeStyle='#8fbef0';g.lineWidth=1.5;g.beginPath();for(const s of [-1,1]){const a=t.base+s*t.ancho;g.moveTo(X(cam.x),Z(cam.z));g.lineTo(X(cam.x+Math.cos(a)*R),Z(cam.z+Math.sin(a)*R));}g.stroke();g.setLineDash([]);
  g.strokeStyle='rgba(255,255,255,.12)';g.beginPath();g.arc(X(cam.x),Z(cam.z),cam.alcance*k,0,7);g.stroke();
  g.strokeStyle='rgba(255,214,120,.35)';g.beginPath();g.arc(X(cam.x),Z(cam.z),VISIBLES_CALLE.cerca*k,0,7);g.stroke();}
 // (la cámara: un punto con su flecha)
 const fx=-Math.sin(cam.yaw),fz=-Math.cos(cam.yaw);g.fillStyle='#ff8f6b';g.strokeStyle='#101317';g.lineWidth=2;g.beginPath();g.arc(X(cam.x),Z(cam.z),7,0,7);g.fill();g.stroke();
 g.strokeStyle='#ff8f6b';g.lineWidth=3;g.beginPath();g.moveTo(X(cam.x),Z(cam.z));g.lineTo(X(cam.x+fx*14),Z(cam.z+fz*14));g.stroke();}

function encuadrar(){const c=lienzo.value;if(!c||!A)return;const Wc=c.clientWidth,Hc=c.clientHeight,Wm=A.W*CELL,Hm=A.H*CELL;k=Math.min(Wc/(Wm+40),Hc/(Hm+40));ox=(Wc-Wm*k)/2;oz=(Hc-Hm*k)/2;dibujar();}
// (clic: la cámara va ahí —si es calle— y arrastrar la apunta; rueda: la apertura)
function abajo(e){const r=lienzo.value.getBoundingClientRect(),x=deX(e.clientX-r.left),z=deZ(e.clientY-r.top);
 if(Math.hypot(x-cam.x,z-cam.z)*k>14&&libre(x,z)){cam.x=x;cam.z=z;}arrastre=true;lienzo.value.setPointerCapture(e.pointerId);apuntar(e);}
function apuntar(e){if(!arrastre)return;const r=lienzo.value.getBoundingClientRect(),x=deX(e.clientX-r.left),z=deZ(e.clientY-r.top),dx=x-cam.x,dz=z-cam.z;if(Math.hypot(dx,dz)*k<10){calcular();return;}cam.yaw=Math.atan2(-dx,-dz);calcular();}
function arriba(){arrastre=null;}
function rueda(e){e.preventDefault();cam.fov=Math.max(20,Math.min(120,cam.fov+(e.deltaY>0?4:-4)));}
watch(()=>[cam.fov,cam.margen,cam.ojo],()=>bp&&calcular());
let ro=null;
onMounted(async()=>{const r=await planoDe({seed,team,parks:true});bp=r.plano;A=alturasDe(bp);
 // (la cámara arranca en la calle más cerca del centro, mirando al norte)
 let best=null;for(let cz=0;cz<A.H;cz++)for(let cx=0;cx<A.W;cx++){if(A.lote[cz*A.W+cx]>=0)continue;const x=(cx+.5)*CELL,z=(cz+.5)*CELL,d=Math.hypot(x-A.W*CELL/2,z-A.H*CELL/2);if(!best||d<best.d)best={x,z,d};}
 Object.assign(cam,{x:best.x,z:best.z,yaw:0});estado.value='';encuadrar();calcular();
 ro=new ResizeObserver(encuadrar);ro.observe(host.value);
 if(import.meta.env.DEV)window.__linterna={cam,cifras,calcular,get vista(){return vista;}};});
onBeforeUnmount(()=>ro?.disconnect());
</script>

<template>
 <div ref="host" class="linterna-vista">
  <canvas ref="lienzo" @pointerdown="abajo" @pointermove="apuntar" @pointerup="arriba" @wheel="rueda" aria-label="El plano de la ciudad con la linterna de la cámara"></canvas>
  <aside class="panel">
   <h1>La linterna</h1>
   <p class="sub">Lo que el juego decide dibujar desde la cámara. Clic en una calle: la cámara va ahí. Arrastrar: hacia dónde mira. Rueda: la apertura.</p>
   <p v-if="estado" class="estado">{{ estado }}</p>
   <label>Apertura de la cámara <b>{{ Math.round(cam.fov) }}°</b> (vertical; de lado, {{ Math.round(2*Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect)*180/Math.PI) }}°)<input type="range" min="20" max="120" step="1" v-model.number="cam.fov"></label>
   <label>Margen a cada lado <b>{{ cam.margen }}°</b><input type="range" min="0" max="90" step="1" v-model.number="cam.margen"></label>
   <label>Altura del ojo <b>{{ piso===0?'en la calle':piso>PISOS_MAX?'el dron':'desde el piso '+piso }}</b> ({{ cam.ojo.toFixed(1) }} m) — {{ piso===0?'no ve por encima de ningún edificio':piso>PISOS_MAX?'ve por encima de toda la ciudad':'ve por encima de los edificios de '+piso+' piso'+(piso===1?'':'s')+' o menos' }}<input type="range" min="0" :max="PISOS_MAX+1" step="1" v-model.number="piso"></label>
   <ul class="leyenda">
    <li><i class="sw ve"></i><span><b>{{ cifras.ve }}</b> lotes que ve el usuario (dentro de la apertura y no tapados)</span></li>
    <li><i class="sw mg"></i><span><b>{{ cifras.margen }}</b> que se dibujan sólo por el margen, para girar sin huecos</span></li>
    <li><i class="sw no"></i><span><b>{{ cifras.total-cifras.ve-cifras.margen }}</b> que no se dibujan: tapados o fuera del cono</span></li>
    <li><i class="sw luz"></i><span>la luz: hasta dónde llega la vista a ras del ojo; detrás de la primera cajita más alta que el ojo, sombra</span></li>
    <li><i class="ln cono"></i><span>la apertura: lo que se ve en la pantalla</span></li>
    <li><i class="ln marg"></i><span>el margen: lo que se carga de más a los lados</span></li>
   </ul>
   <p class="pie">Se dibuja el {{ cifras.total?Math.round(100*(cifras.ve+cifras.margen)/cifras.total):0 }} % de los lotes · cálculo {{ cifras.ms.toFixed(1) }} ms · cada cajita es una casilla de 6 m, alta como sus pisos (más clara, más alta)</p>
  </aside>
 </div>
</template>

<style scoped>
.linterna-vista{position:fixed;inset:0;background:#101317;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
.panel{position:absolute;top:16px;left:16px;width:min(340px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:16px 18px;border-radius:14px;background:rgba(20,24,29,.9);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}
.sub{margin:0 0 12px;color:#a9a294;font-size:13px}
.estado{color:#ffd27a}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}
label b{color:#fff}
input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.leyenda{list-style:none;padding:0;margin:14px 0 8px;display:grid;gap:7px;font-size:13px}
.leyenda li{display:flex;gap:8px;align-items:flex-start}
.sw{flex:none;width:16px;height:16px;border-radius:4px;margin-top:2px}
.sw.ve{background:#f0b446}.sw.mg{background:#78aae6}.sw.no{background:#5a626c}.sw.luz{background:rgba(255,214,120,.35)}
.ln{flex:none;width:16px;height:0;margin-top:9px;border-top:2px solid}
.ln.cono{border-color:#ffd27a}.ln.marg{border-top:2px dashed #8fbef0}
.pie{margin:8px 0 0;color:#8e887c;font-size:12px}
</style>
