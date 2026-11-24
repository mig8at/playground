<script setup>
// LA MESA (2026-11-24, Miguel: «tengo una mesa en la sala y sobre la mesa un montón de cajitas que simulan edificios; quiero ubicar la
// cámara en cualquier parte sobre la mesa y ver cómo esa lámpara iluminaría las cajas, dejando iluminada una parte y las otras no… que
// las que se van a ocultar queden sólo como las cajitas con los punticos… y un minimapa abajo a la derecha, cómo se ve en 2D»).
// Las cajitas son las de siempre —cada parte de un lote, alta como sus pisos (engine/visibles.js alturasDe)— sobre una mesa; la lámpara
// es la cámara del juego: un foco con el ángulo de su apertura, que proyecta sombras, y el mismo cálculo del juego (visiblesCalleExacta)
// dice qué se dibuja: sólidas y cálidas las que ve el usuario, azules las que entran sólo por el margen, y en punticos —sólo sus aristas
// punteadas— las que no se dibujarían. /mesa?ciudad=1&jugadores=3.
import {ref,reactive,onMounted,onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {planoDe} from '../lib/mapasGuardados.js';
import {visiblesCalleExacta,alturasDe,VISIBLES_CALLE} from '../engine/visibles.js';
import {CELL} from '../engine/blueprint.js';
import {ALTURA} from '../engine/medidas.js';
import {verdadDesde,verdadEnCono} from '../engine/verdad-visibles.js';

const route=useRoute(),seed=Math.max(1,Number(route.query.ciudad)||1),team=Math.max(2,Number(route.query.jugadores)||3);
const host=ref(null),mini=ref(null),estado=ref('Armando la mesa…');
const OJO=1.65,DRON=30,PISOS_MAX=8,piso=ref(0);
const cam=reactive({x:0,z:0,yaw:0,fov:72,aspect:16/9,margen:VISIBLES_CALLE.margen,ojo:OJO,alcance:270});
const cifras=reactive({ve:0,margen:0,total:0,ms:0,verdad:0,faltan:0,sobran:0});
// (LA VERDAD —engine/verdad-visibles.js, la misma del cubo de pruebas—: lo que de verdad se ve desde la lámpara, por líneas; se compara
// con lo que el juego dibuja: lo que falta, en rojo —sería un hueco—; lo que sobra, con las aristas naranjas —se dibuja sin verse—)
const verVerdad=ref(true),verOjo=ref(true),ojoMarco=ref({w:0,h:0});let verdadCache=null;
watch(piso,n=>{cam.ojo=n>PISOS_MAX?DRON:n*ALTURA.piso+OJO;});
const AYUDA=1;let ojo=null,renderer,scene,vista3d,controls,lampara,blanco,cono,marcaCam,bp,A,cajas=[],frame=0,ro=null,vista=null,soloCono=null;

// (los materiales: lo que ve el usuario, lo del margen, y los punticos de lo que no se dibuja)
const M={ve:new THREE.MeshStandardMaterial({color:'#f0b446',roughness:.7}),mg:new THREE.MeshStandardMaterial({color:'#6fa3e0',roughness:.7}),
 oculto:new THREE.LineDashedMaterial({color:'#8d96a3',dashSize:.6,gapSize:1.1,transparent:true,opacity:.75}),
 falta:new THREE.MeshStandardMaterial({color:'#ff3b3b',emissive:'#5a0000',roughness:.6}),sobra:new THREE.LineBasicMaterial({color:'#ff8a3d'})};

function armar(){const W=A.W*CELL,H=A.H*CELL,cx=W/2,cz=H/2;
 scene=new THREE.Scene();scene.background=new THREE.Color('#2a2622');
 // (la sala: luz tenue, para que mande la lámpara)
 scene.add(new THREE.HemisphereLight('#c9c3b8','#3a2f25',.6));
 // (la mesa: un tablero de madera un poco más grande que la ciudad)
 const mesa=new THREE.Mesh(new THREE.BoxGeometry(W+60,4,H+60),new THREE.MeshStandardMaterial({color:'#6b4a2f',roughness:.8}));mesa.position.set(cx,-2,cz);mesa.receiveShadow=true;scene.add(mesa);
 const suelo=new THREE.Mesh(new THREE.PlaneGeometry(W,H),new THREE.MeshStandardMaterial({color:'#3b3631',roughness:1}));suelo.rotation.x=-Math.PI/2;suelo.position.set(cx,.02,cz);suelo.receiveShadow=true;suelo.name='suelo';scene.add(suelo);
 // (las cajitas: una por parte de lote, con su sólido y sus aristas punteadas)
 for(const L of bp.lots){if(!L.parts?.length)continue;const h=(L.levels?.length||L.floors||1)*ALTURA.piso;
  for(const p of L.parts){const g=new THREE.BoxGeometry(p.w-.3,h,p.h-.3);const s=new THREE.Mesh(g,M.ve);s.position.set(p.x+p.w/2,h/2,p.y+p.h/2);s.castShadow=s.receiveShadow=true;scene.add(s);
   const ar=new THREE.LineSegments(new THREE.EdgesGeometry(g),M.oculto);ar.position.copy(s.position);ar.computeLineDistances();ar.layers.set(AYUDA);scene.add(ar);
   const so=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(p.w-.1,h+.2,p.h-.1)),M.sobra);so.position.copy(s.position);so.visible=false;scene.add(so);cajas.push({id:L.id,s,ar,so});}}
 // (la lámpara: un foco con la apertura horizontal de la cámara, y su cono a la vista)
 lampara=new THREE.SpotLight('#fff1d0',3.2,cam.alcance,Math.PI/4,.25,0);/* (sin caída con la distancia —una linterna ideal, pareja hasta el alcance—: con caída, una pared a un metro se quemaba y tapaba lo que ve la cámara) */lampara.castShadow=true;lampara.shadow.mapSize.set(2048,2048);lampara.shadow.camera.near=.5;lampara.shadow.camera.far=cam.alcance;lampara.shadow.bias=-.0005;
 blanco=new THREE.Object3D();scene.add(lampara,blanco);lampara.target=blanco;
 cono=new THREE.Mesh(new THREE.ConeGeometry(1,1,48,1,true),new THREE.MeshBasicMaterial({color:'#ffd27a',transparent:true,opacity:.08,side:THREE.DoubleSide,depthWrite:false}));cono.layers.set(AYUDA);scene.add(cono);
 marcaCam=new THREE.Group();const bola=new THREE.Mesh(new THREE.SphereGeometry(1.2,20,14),new THREE.MeshBasicMaterial({color:'#ff8f6b'}));const palo=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,1,8),new THREE.MeshBasicMaterial({color:'#ff8f6b'}));palo.name='palo';marcaCam.add(bola,palo);bola.layers.set(AYUDA);palo.layers.set(AYUDA);scene.add(marcaCam);
 // (LO QUE VE LA CÁMARA —2026-11-24, Miguel: «pon en la parte inferior izquierda el preview de lo que ve la cámara»—: otra cámara en la
 // lámpara, con su apertura; ve sólo lo que el juego dibuja —la capa de las ayudas (punticos, cono, la marca) no—)
 ojo=new THREE.PerspectiveCamera(cam.fov,cam.aspect,.3,cam.alcance);ojo.layers.set(0);
 // (la vista de la sala, que gira alrededor de la mesa)
 vista3d=new THREE.PerspectiveCamera(45,1,1,4000);vista3d.layers.enable(AYUDA);vista3d.position.set(cx-W*.55,Math.max(W,H)*.75,cz+H*.9);
 controls=new OrbitControls(vista3d,renderer.domElement);controls.target.set(cx,0,cz);controls.maxPolarAngle=Math.PI*.49;controls.update();}

function calcular(){const c={x:cam.x,y:cam.ojo,z:cam.z,yaw:cam.yaw,fov:cam.fov,aspect:cam.aspect},t0=performance.now();
 vista=visiblesCalleExacta(bp,c,cam.margen,cam.alcance,{traza:true});cifras.ms=performance.now()-t0;soloCono=visiblesCalleExacta(bp,c,0,cam.alcance,{traza:true});
 const ids=new Set(cajas.map(k=>k.id));cifras.total=ids.size;cifras.ve=[...ids].filter(i=>soloCono.lotes.has(i)).length;cifras.margen=[...ids].filter(i=>vista.lotes.has(i)&&!soloCono.lotes.has(i)).length;
 // (la verdad, una vez por lugar y altura de la lámpara; después, sólo el cono)
 const clave=cam.x+','+cam.z+','+cam.ojo;if(!verdadCache||verdadCache.clave!==clave)verdadCache={clave,vis:verdadDesde(A,cam.x,cam.z,cam.ojo,{alcance:cam.alcance})};
 const base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hfr=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),T=verdadEnCono(verdadCache.vis,base,Math.min(Math.PI,hfr+cam.margen*Math.PI/180));
 cifras.verdad=[...ids].filter(i=>T.has(i)).length;cifras.faltan=[...ids].filter(i=>T.has(i)&&!vista.lotes.has(i)).length;cifras.sobran=[...ids].filter(i=>!T.has(i)&&vista.lotes.has(i)).length;
 for(const k of cajas){const ve=soloCono.lotes.has(k.id),mg=!ve&&vista.lotes.has(k.id),falta=verVerdad.value&&T.has(k.id)&&!vista.lotes.has(k.id);
  k.s.visible=ve||mg||falta;k.s.material=falta?M.falta:ve?M.ve:M.mg;k.ar.visible=!(ve||mg||falta);k.so.visible=verVerdad.value&&(ve||mg)&&!T.has(k.id);}
 // (la lámpara, en el ojo, mirando hacia adelante y un poco abajo; el ángulo, la apertura de lado)
 const fx=-Math.sin(cam.yaw),fz=-Math.cos(cam.yaw),hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect);
 lampara.position.set(cam.x,cam.ojo,cam.z);blanco.position.set(cam.x+fx*50,cam.ojo-50*Math.tan(.05),cam.z+fz*50);/* (casi horizontal, como la cámara: apuntada al piso se quemaba de luz) */lampara.angle=Math.min(Math.PI/2-.01,hf);
 const L=60;cono.scale.set(Math.tan(hf)*L,L,Math.tan(hf)*L);cono.position.set(cam.x+fx*L/2,cam.ojo,cam.z+fz*L/2);cono.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),new THREE.Vector3(fx,0,fz));
 ojo.fov=cam.fov;ojo.aspect=cam.aspect;ojo.far=cam.alcance;ojo.position.set(cam.x,cam.ojo,cam.z);ojo.rotation.set(-.05,cam.yaw,0,'YXZ');ojo.updateProjectionMatrix();
 marcaCam.position.set(cam.x,0,cam.z);const palo=marcaCam.getObjectByName('palo');palo.scale.y=cam.ojo;palo.position.y=cam.ojo/2;marcaCam.children[0].position.y=cam.ojo;
 dibujarMini();}

// EL MINIMAPA: la linterna en 2D, como /linterna
function dibujarMini(){const c=mini.value;if(!c||!A)return;const dpr=Math.min(2,window.devicePixelRatio||1),Wc=c.clientWidth,Hc=c.clientHeight;if(c.width!==Math.round(Wc*dpr)){c.width=Math.round(Wc*dpr);c.height=Math.round(Hc*dpr);}
 const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);const Wm=A.W*CELL,Hm=A.H*CELL,k=Math.min(Wc/(Wm+12),Hc/(Hm+12)),ox=(Wc-Wm*k)/2,oz=(Hc-Hm*k)/2,X=x=>ox+x*k,Z=z=>oz+z*k;
 g.fillStyle='#14171b';g.fillRect(0,0,Wc,Hc);g.fillStyle='#1d2228';g.fillRect(X(0),Z(0),Wm*k,Hm*k);
 const luz=(t,col)=>{if(!t)return;const R=[...t.rayos].sort((a,b)=>a.a-b.a);g.fillStyle=col;g.beginPath();g.moveTo(X(t.x),Z(t.z));for(const r of R)g.lineTo(X(t.x+Math.cos(r.a)*r.d),Z(t.z+Math.sin(r.a)*r.d));g.closePath();g.fill();};
 luz(vista?.traza,'rgba(255,214,120,.12)');luz(soloCono?.traza,'rgba(255,214,120,.28)');
 for(const L of bp.lots){if(!L.parts?.length)continue;const ve=soloCono?.lotes.has(L.id),mg=!ve&&vista?.lotes.has(L.id);g.fillStyle=ve?'#f0b446':mg?'#6fa3e0':'#3c424a';for(const p of L.parts)g.fillRect(X(p.x)+.5,Z(p.y)+.5,p.w*k-1,p.h*k-1);}
 g.fillStyle='#ff8f6b';g.beginPath();g.arc(X(cam.x),Z(cam.z),4,0,7);g.fill();}

// (clic en la mesa —sin arrastrar—: la lámpara va ahí si es calle; Mayús + clic: hacia dónde mira)
const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();let bajo=null;
function enMesa(e){const r=renderer.domElement.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,vista3d);const p=new THREE.Vector3();return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),p)?p:null;}
function abajo(e){bajo={x:e.clientX,y:e.clientY};}
function arriba(e){if(!bajo||Math.hypot(e.clientX-bajo.x,e.clientY-bajo.y)>4){bajo=null;return;}bajo=null;const p=enMesa(e);if(!p)return;
 if(e.shiftKey){cam.yaw=Math.atan2(-(p.x-cam.x),-(p.z-cam.z));calcular();return;}
 const cx=Math.floor(p.x/CELL),cz=Math.floor(p.z/CELL);if(cx<0||cz<0||cx>=A.W||cz>=A.H||A.lote[cz*A.W+cx]>=0)return;cam.x=p.x;cam.z=p.z;calcular();}
function girar(d){cam.yaw+=d;calcular();}
watch(()=>[cam.fov,cam.margen,cam.ojo,verVerdad.value],()=>bp&&calcular());
function bucle(){frame=requestAnimationFrame(bucle);controls?.update();const w=host.value.clientWidth,h=host.value.clientHeight;
 renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);renderer.render(scene,vista3d);
 // (la ventanita de abajo a la izquierda: lo que ve la cámara, a 16:9)
 if(ojo&&verOjo.value){const pw=Math.min(320,w*.42),ph=pw/cam.aspect,m=16;renderer.setScissorTest(true);renderer.setScissor(m,m,pw,ph);renderer.setViewport(m,m,pw,ph);renderer.setClearColor('#14171b');renderer.clear();renderer.render(scene,ojo);renderer.setScissorTest(false);
  ojoMarco.value={w:pw,h:ph};}}
function medir(){const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);vista3d.aspect=w/h;vista3d.updateProjectionMatrix();dibujarMini();}
onMounted(async()=>{renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.value.appendChild(renderer.domElement);
 renderer.domElement.addEventListener('pointerdown',abajo);renderer.domElement.addEventListener('pointerup',arriba);
 const r=await planoDe({seed,team,parks:true});bp=r.plano;A=alturasDe(bp);armar();
 let best=null;for(let cz=0;cz<A.H;cz++)for(let cx=0;cx<A.W;cx++){if(A.lote[cz*A.W+cx]>=0)continue;const x=(cx+.5)*CELL,z=(cz+.5)*CELL,d=Math.hypot(x-A.W*CELL/2,z-A.H*CELL/2);if(!best||d<best.d)best={x,z,d};}
 Object.assign(cam,{x:best.x,z:best.z,yaw:0});
 // (una cámara desde la URL —el informe del cubo abre así cada punto—: x, z, rumbo en grados en el plano x-z —0: hacia +x, 90: hacia +z— y piso: 0 la calle, 1…8, 9 el dron)
 {const q=route.query;if(q.x!=null&&q.z!=null){cam.x=+q.x;cam.z=+q.z;}if(q.rumbo!=null){const b=+q.rumbo*Math.PI/180;cam.yaw=Math.atan2(-Math.cos(b),-Math.sin(b));}if(q.piso!=null)piso.value=Math.max(0,Math.min(PISOS_MAX+1,+q.piso));
  /* (y la vista, sobre la lámpara) */if(q.x!=null){controls.target.set(cam.x,0,cam.z);vista3d.position.set(cam.x-70,110,cam.z+100);controls.update();}}estado.value='';medir();calcular();bucle();ro=new ResizeObserver(medir);ro.observe(host.value);
 if(import.meta.env.DEV)window.__mesa={cam,cifras,calcular,piso,verVerdad};});
onBeforeUnmount(()=>{cancelAnimationFrame(frame);ro?.disconnect();controls?.dispose();renderer?.dispose();});
</script>

<template>
 <div class="mesa">
  <div ref="host" class="lienzo"></div>
  <aside class="panel">
   <h1>La mesa</h1>
   <p class="sub">Las cajitas son los edificios; la lámpara es la cámara del juego. Clic en una calle: la lámpara va ahí. Mayús + clic: hacia dónde mira. Arrastrar: girar la mesa; rueda: acercar.</p>
   <p v-if="estado" class="estado">{{ estado }}</p>
   <div class="giro"><button @click="girar(.26)" title="Girar a la izquierda">↶</button><span>girar la lámpara</span><button @click="girar(-.26)" title="Girar a la derecha">↷</button></div>
   <label>Apertura <b>{{ Math.round(cam.fov) }}°</b> (de lado, {{ Math.round(2*Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect)*180/Math.PI) }}°)<input type="range" min="20" max="120" step="1" v-model.number="cam.fov"></label>
   <label>Margen a cada lado <b>{{ cam.margen }}°</b><input type="range" min="0" max="90" step="1" v-model.number="cam.margen"></label>
   <label>Altura de la lámpara <b>{{ piso===0?'en la calle':piso>PISOS_MAX?'el dron':'desde el piso '+piso }}</b> ({{ cam.ojo.toFixed(1) }} m)<input type="range" min="0" :max="PISOS_MAX+1" step="1" v-model.number="piso"></label>
   <ul class="leyenda">
    <li><i class="sw ve"></i><b>{{ cifras.ve }}</b> que ve el usuario</li>
    <li><i class="sw mg"></i><b>{{ cifras.margen }}</b> sólo por el margen</li>
    <li><i class="sw no"></i><b>{{ cifras.total-cifras.ve-cifras.margen }}</b> no se dibujan (punticos)</li>
   </ul>
   <label class="chk"><input type="checkbox" v-model="verOjo"> Lo que ve la cámara (abajo a la izquierda)</label>
   <label class="chk"><input type="checkbox" v-model="verVerdad"> Comparar con la verdad (líneas cada 0,05°)</label>
   <ul v-if="verVerdad" class="leyenda">
    <li><i class="sw vd"></i><b>{{ cifras.verdad }}</b> se ven de verdad (apertura + margen)</li>
    <li><i class="sw fa"></i><b>{{ cifras.faltan }}</b> faltan: se ven y no se dibujarían</li>
    <li><i class="sw so"></i><b>{{ cifras.sobran }}</b> sobran: se dibujan sin verse</li>
   </ul>
   <p class="pie">Se dibuja el {{ cifras.total?Math.round(100*(cifras.ve+cifras.margen)/cifras.total):0 }} % · cálculo {{ cifras.ms.toFixed(1) }} ms</p>
  </aside>
  <canvas ref="mini" class="mini" aria-label="El minimapa: la linterna en 2D"></canvas>
  <div v-show="verOjo" class="ojo-marco" :style="{width:ojoMarco.w+'px',height:ojoMarco.h+'px'}"><span>Lo que ve la cámara</span></div>
 </div>
</template>

<style scoped>
.mesa{position:fixed;inset:0;background:#2a2622;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
.lienzo{position:absolute;inset:0}
.panel{position:absolute;top:16px;left:16px;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:14px 16px;border-radius:14px;background:rgba(20,24,29,.88);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}.sub{margin:0 0 10px;color:#a9a294;font-size:13px}.estado{color:#ffd27a}
.giro{display:flex;align-items:center;gap:8px;margin:6px 0 4px;font-size:13px;color:#cfc8b8}.giro button{width:34px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-size:16px;cursor:pointer}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}label b{color:#fff}input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.leyenda{list-style:none;padding:0;margin:12px 0 6px;display:grid;gap:6px;font-size:13px}.leyenda li{display:flex;gap:8px;align-items:center}
.sw{width:14px;height:14px;border-radius:4px;flex:none}.sw.ve{background:#f0b446}.sw.mg{background:#6fa3e0}.sw.no{border:2px dotted #8d96a3}
.pie{margin:6px 0 0;color:#8e887c;font-size:12px}
.chk{display:flex;gap:8px;align-items:center}.chk input{accent-color:#ffb547}.sw.vd{background:linear-gradient(90deg,#f0b446 50%,#6fa3e0 50%)}.sw.fa{background:#ff3b3b}.sw.so{border:2px solid #ff8a3d}
.ojo-marco{position:absolute;left:16px;bottom:16px;border-radius:6px;box-shadow:0 0 0 2px rgba(255,210,122,.6),0 8px 24px rgba(0,0,0,.5);pointer-events:none}.ojo-marco span{position:absolute;left:8px;top:6px;font:600 11px system-ui;color:#ffe2a6;text-shadow:0 1px 2px #000}
.mini{position:absolute;right:16px;bottom:16px;width:min(300px,40vw);height:min(220px,30vw);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.5);background:#14171b}
</style>
