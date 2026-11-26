<script setup>
// LA MESA DE LOS AUTOS (2026-11-26, Miguel: «una mesa para los autos… varias versiones de diseños de carros… con un slider de cómo pierde
// triángulos cuando está lejos… así ya quedan optimizados para meterlos al mapa»). Los diseños de lib/autos3d.js, cada uno en sus cuatro
// niveles de detalle, instanciados como irían en el juego (la carrocería del color de cada uno, lo demás con el suyo):
//  · Uno: el diseño elegido, para girarlo; el slider de la distancia lo aleja y el nivel cambia solo, por lo que mide en la pantalla;
//  · Todos: los ocho en fila, a la misma distancia;
//  · Calle: cuarenta autos por una calle que se pierde a lo lejos, vistos desde los ojos de alguien parado en el andén: cada uno en su nivel, y
//    los triángulos de todos contra los que serían si fueran enteros.
// El nivel se puede fijar a mano, y «Colores por nivel» pinta cada auto del color de su nivel. /autos?diseno=sedan&modo=calle
// PINTAR (2026-11-26, Miguel: «aplicar pixel art sobre el bus o sobre el carro, quitando las ventanas, como con los edificios»): en Uno, el
// botón Pintar muestra la grilla de cada lienzo del diseño (lib/autos3d.js lienzosAuto: costados, capó, techo, baúl…; los píxeles que no
// se pueden pintar, en rojo tenue) y el clic pinta con el color elegido de la paleta de los grafitis (engine/grafiti.js); con el botón
// derecho se gira. Lo pintado va encima de la carrocería como una calcomanía, píxel por píxel, y se guarda en este navegador por diseño.
import {ref,reactive,computed,onMounted,onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {DISENOS,NIVELES,AUTOS_DETALLE,geometriaAuto,pixelesAuto,nivelAuto,disenoDe,materialVidrio,VIDRIO,lienzosAuto} from '../lib/autos3d.js';
import {GRAFITI,lienzoDe,mascaraDe,vacio,pintar as pintarPixel,aTexto,deTexto,pintados} from '../engine/grafiti.js';

const route=useRoute();
const diseno=ref(disenoDe(route.query.diseno).id),modo=ref(['uno','todos','calle'].includes(route.query.modo)?route.query.modo:'uno'),distancia=ref(Number(route.query.distancia)||8),forzado=ref(-1),porNivel=ref(false),color=ref(''),vidrios=ref('cerca'),sentado=ref(false),pintando=ref(false),pincel=ref(3),nPintados=ref(0),nLienzos=ref(0);
const COLORES=['#d64541','#2e6fbf','#e9e4d8','#2d3436','#f1c40f','#3e8f4f','#8e44ad','#c9ccd1'],TINTE=['#3ad16b','#f0d53a','#f08a2a','#e0403a'].map(c=>new THREE.Color(c));
const host=ref(null),cifras=reactive({px:0,nivel:0,tris:0,trisEnteros:0,autos:0,porNivel:[0,0,0,0],dist:0,ms:0});
const tabla=computed(()=>DISENOS.map(d=>({id:d.id,nombre:d.nombre,tris:[...Array(NIVELES)].map((_,n)=>geometriaAuto(d.id,n).tris)})));
const elegido=computed(()=>tabla.value.find(t=>t.id===diseno.value));
const umbrales=computed(()=>{const d=disenoDe(diseno.value),h=host.value?.clientHeight||720;return AUTOS_DETALLE.px.map(px=>d.alto*h/(2*Math.tan(36*Math.PI/180)*px));});
let renderer,scene,cam,controls,frame=0,ro=null,mallas=new Map(),autos=[],antes=new Map(),matVidrio=null,calcas=null,lienzos=[];
// LO PINTADO: por diseño, {lienzo: grafiti}; se guarda en este navegador (localStorage), como texto de grafiti.js
const GUARDA='mycity:autos:pintura',pinturas=(()=>{try{return JSON.parse(localStorage.getItem(GUARDA)||'{}');}catch{return {};}})();
let guardarReloj=0;function guardar(){clearTimeout(guardarReloj);guardarReloj=setTimeout(()=>{try{const o={};for(const [id,ls] of Object.entries(pinturas))o[id]=Object.fromEntries(Object.entries(ls).map(([k,g])=>[k,typeof g==='string'?g:aTexto(g)]));localStorage.setItem(GUARDA,JSON.stringify(o));}catch{}},300);}
// (las calcomanías del diseño elegido: por lienzo, la de lo pintado —un texel por píxel— y la grilla, encima de la carrocería)
function armarCalcas(){if(calcas){scene.remove(calcas);calcas.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});calcas=null;}lienzos=[];if(modo.value!=='uno')return;
 const a=autos[0],id=a.d.id,P=pinturas[id]||(pinturas[id]={});calcas=new THREE.Group();calcas.position.set(a.x,0,a.z);calcas.rotation.y=a.yaw;scene.add(calcas);
 for(const p of lienzosAuto(id)){const m={ancho:p.ancho,alto:p.alto,huecos:p.huecos},L=lienzoDe(m),M=mascaraDe(m);let g=P[p.id];g=typeof g==='string'?deTexto(g,L.cols,L.rows):g;if(!g||g.cols!==L.cols||g.rows!==L.rows)g=vacio(L.cols,L.rows);P[p.id]=g;
  const u=new THREE.Vector3(...p.u),v=new THREE.Vector3(...p.v),n=new THREE.Vector3(...p.n),W=L.cols*L.px,H=L.rows*L.px,c=new THREE.Vector3(...p.o).addScaledVector(u,L.du+W/2).addScaledVector(v,L.dy+H/2),base=new THREE.Matrix4().makeBasis(u,v,n);
  const datos=new Uint8Array(L.cols*L.rows*4),tex=new THREE.DataTexture(datos,L.cols,L.rows);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;
  const calca=new THREE.Mesh(new THREE.PlaneGeometry(W,H),new THREE.MeshStandardMaterial({map:tex,transparent:true,alphaTest:.5,roughness:.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  calca.applyMatrix4(base);calca.position.copy(c.clone().addScaledVector(n,.007));calcas.add(calca);
  // (la grilla: un lienzo de 8 px por píxel con las líneas, y en rojo tenue lo que no se puede pintar)
  const cv=document.createElement('canvas'),K=8;cv.width=L.cols*K;cv.height=L.rows*K;const x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);x.fillStyle='rgba(230,60,60,.28)';for(let i=0;i<M.length;i++)if(!M[i])x.fillRect((i%L.cols)*K,Math.floor(i/L.cols)*K,K,K);
  x.strokeStyle='rgba(24,160,106,.55)';x.lineWidth=1;x.beginPath();for(let i=0;i<=L.cols;i++){x.moveTo(i*K+.5,0);x.lineTo(i*K+.5,cv.height);}for(let j=0;j<=L.rows;j++){x.moveTo(0,j*K+.5);x.lineTo(cv.width,j*K+.5);}x.stroke();x.strokeStyle='#18a06a';x.lineWidth=2;x.strokeRect(1,1,cv.width-2,cv.height-2);
  const gt=new THREE.CanvasTexture(cv);gt.magFilter=THREE.LinearFilter;const grilla=new THREE.Mesh(new THREE.PlaneGeometry(W,H),new THREE.MeshBasicMaterial({map:gt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));
  grilla.applyMatrix4(base);grilla.position.copy(c.clone().addScaledVector(n,.009));grilla.visible=pintando.value;grilla.renderOrder=3;calcas.add(grilla);
  const lz={p,L,M,g,tex,datos,calca,grilla};grilla.userData.lz=lz;calca.userData.lz=lz;lienzos.push(lz);refrescar(lz);}
 contar();}
function refrescar(lz){const {L,g,datos,tex}=lz;for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++){const k=g.d[f*L.cols+c],i=((L.rows-1-f)*L.cols+c)*4,col=k?new THREE.Color(GRAFITI.paleta[k]):null;
  datos[i]=col?Math.round(col.r*255):0;datos[i+1]=col?Math.round(col.g*255):0;datos[i+2]=col?Math.round(col.b*255):0;datos[i+3]=col?255:0;}tex.needsUpdate=true;}
const contar=()=>{nPintados.value=lienzos.reduce((a,l)=>a+pintados(l.g),0);nLienzos.value=lienzos.length;};
function pintarEn(lz,c,f,color){if(!pintarPixel(lz.g,c,f,color,lz.M))return false;refrescar(lz);contar();guardar();return true;}
// (el puntero: en el modo pintar, el clic izquierdo pinta lo que tiene debajo)
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();let pintandoAhora=false;
function bajoPuntero(e){const r=renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,cam);const h=ray.intersectObjects(lienzos.map(l=>l.grilla),false)[0];if(!h)return null;const lz=h.object.userData.lz;return {lz,c:Math.floor(h.uv.x*lz.L.cols),f:Math.floor((1-h.uv.y)*lz.L.rows)};}
function alPuntero(e){if(!pintando.value)return;if(e.type==='pointerdown'&&e.button===0)pintandoAhora=true;if(e.type==='pointerup'||e.type==='pointerleave')pintandoAhora=false;if(!pintandoAhora||(e.type!=='pointerdown'&&e.type!=='pointermove'))return;const b=bajoPuntero(e);if(b)pintarEn(b.lz,b.c,b.f,pincel.value);}
function borrarTodo(){for(const l of lienzos){l.g.d.fill(0);refrescar(l);}contar();guardar();}
const CAP=48;

function armarMallas(){matVidrio=materialVidrio();for(const d of DISENOS)for(let n=0;n<NIVELES;n++){const g=geometriaAuto(d.id,n),
  pin=new THREE.InstancedMesh(g.pintura,new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.42,metalness:.25}),CAP),
  fij=new THREE.InstancedMesh(g.fijo,new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),CAP);
  const vid=new THREE.InstancedMesh(g.vidrio,matVidrio,CAP);vid.renderOrder=2;
  for(const m of [pin,fij,vid]){m.castShadow=m!==vid;m.receiveShadow=true;m.frustumCulled=false;m.count=0;scene.add(m);}pin.setColorAt(0,new THREE.Color());mallas.set(d.id+':'+n,{pin,fij,vid});}}
// (los autos de cada modo: diseño, lugar, rumbo y color)
function armarAutos(){const col=c=>new THREE.Color(color.value||c);antes.clear();
 if(modo.value==='uno'){const d=disenoDe(diseno.value);autos=[{d,x:0,z:0,yaw:.6,c:col(d.color)}];}
 else if(modo.value==='todos'){let x=0;const L=[];for(const d of DISENOS){L.push({d,x,z:0,yaw:Math.PI,c:col(d.color)});x+=d.wid+1.4;}const m=(x-1.4)/2;for(const a of L)a.x-=m;autos=L;}
 else{const L=[],zs=[4,9];for(let i=0;L.length<40;i++){const d=DISENOS[(i*5+3)%DISENOS.length],lado=i%2;if(zs[lado]>290)break;L.push({d,x:lado?-1.6:1.6,z:zs[lado]+d.len/2,yaw:lado?Math.PI:0,c:col(COLORES[(i*3)%COLORES.length])});zs[lado]+=d.len+3+(i%4)*2.5;}autos=L;}}/* (por cada carril, el suyo: cuarenta autos hasta unos 290 m) */
function ponerCamara(){if(modo.value==='uno'){const t=new THREE.Vector3(0,disenoDe(diseno.value).alto*.45,0);controls.target.copy(t);const dir=cam.position.clone().sub(t);if(dir.lengthSq()<1e-6)dir.set(1,.35,1);dir.normalize().multiplyScalar(distancia.value);cam.position.copy(t).add(dir);}
 else if(modo.value==='todos'){controls.target.set(0,.9,0);cam.position.set(0,1.7,-distancia.value);}
 else{controls.target.set(0,1,40);cam.position.set(4.6,1.65,-2);}controls.update();}
function suelo(){const c=document.createElement('canvas');c.width=512;c.height=512;const g=c.getContext('2d');g.fillStyle='#4a4d52';g.fillRect(0,0,512,512);g.fillStyle='#d8d2bd';for(let y=0;y<512;y+=64)g.fillRect(250,y,12,34);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,60);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
 const calle=new THREE.Mesh(new THREE.PlaneGeometry(8,600),new THREE.MeshStandardMaterial({map:t,roughness:.95}));calle.rotation.x=-Math.PI/2;calle.position.set(0,.001,250);calle.receiveShadow=true;scene.add(calle);
 const piso=new THREE.Mesh(new THREE.PlaneGeometry(1400,1400),new THREE.MeshStandardMaterial({color:'#6f7f5a',roughness:1}));piso.rotation.x=-Math.PI/2;piso.receiveShadow=true;scene.add(piso);
 for(const sx of [-1,1]){const a=new THREE.Mesh(new THREE.BoxGeometry(2.6,.15,600),new THREE.MeshStandardMaterial({color:'#b8b1a1',roughness:.9}));a.position.set(sx*5.3,.075,250);a.receiveShadow=true;scene.add(a);}}

const _o=new THREE.Object3D(),_c=new THREE.Color();
function dibujar(){const t0=performance.now(),h=renderer.domElement.clientHeight||720,cp=cam.position,cuenta=new Map();let tris=0,ent=0;const pn=[0,0,0,0];
 for(const m of mallas.values()){m.pin.count=0;m.fij.count=0;m.vid.count=0;}
 for(const a of autos){const dist=Math.hypot(a.x-cp.x,a.d.alto*.5-cp.y,a.z-cp.z),px=pixelesAuto(a.d.alto,dist,h,cam.fov),k=a.d.id+a.x+','+a.z,n=forzado.value>=0?forzado.value:nivelAuto(px,antes.get(k)??0);antes.set(k,n);
  const M=mallas.get(a.d.id+':'+n),i=M.pin.count;if(i>=CAP)continue;_o.position.set(a.x,0,a.z);_o.rotation.set(0,a.yaw,0);_o.updateMatrix();M.pin.setMatrixAt(i,_o.matrix);M.fij.setMatrixAt(i,_o.matrix);M.vid.setMatrixAt(i,_o.matrix);M.vid.count++;M.pin.setColorAt(i,porNivel.value?TINTE[n]:a.c);M.pin.count++;M.fij.count++;
  const g=geometriaAuto(a.d.id,n);tris+=g.tris;ent+=geometriaAuto(a.d.id,0).tris;pn[n]++;if(autos.length===1||a===autos[0]){cifras.px=px;cifras.nivel=n;cifras.dist=dist;}}
 for(const m of mallas.values()){m.pin.instanceMatrix.needsUpdate=true;m.fij.instanceMatrix.needsUpdate=true;m.vid.instanceMatrix.needsUpdate=true;if(m.pin.instanceColor)m.pin.instanceColor.needsUpdate=true;}
 Object.assign(cifras,{tris,trisEnteros:ent,autos:autos.length,porNivel:pn,ms:performance.now()-t0});}
function bucle(){frame=requestAnimationFrame(bucle);controls.update();if(calcas)calcas.visible=cifras.nivel<=1;/* (de lejos —la cabina cerrada o la caja— la calcomanía ya no calza) */if(modo.value==='uno'&&!sentado.value){const t=controls.target,d=cam.position.distanceTo(t);if(Math.abs(d-distancia.value)>.05&&!arrastrando)distancia.value=+d.toFixed(1);}dibujar();renderer.render(scene,cam);}
let arrastrando=false;
watch([modo,diseno,color],()=>{sentado.value=false;armarAutos();ponerCamara();armarCalcas();});
watch(pintando,v=>{for(const l of lienzos)l.grilla.visible=v;controls.mouseButtons.LEFT=v?null:THREE.MOUSE.ROTATE;controls.mouseButtons.RIGHT=v?THREE.MOUSE.ROTATE:THREE.MOUSE.PAN;forzado.value=v?0:-1;if(v&&modo.value!=='uno')modo.value='uno';});
watch(vidrios,v=>matVidrio?.userData.modo(v));
// (sentarse: la cámara en los ojos del conductor, mirando hacia adelante; otra vez, se levanta)
function sentarse(){if(modo.value!=='uno')return;const a=autos[0],g=geometriaAuto(a.d.id,0),o=g.ojos[0];if(!o)return;sentado.value=!sentado.value;
 const s=Math.sin(a.yaw),c=Math.cos(a.yaw),P=(x,y,z)=>new THREE.Vector3(a.x+x*c+z*s,y,a.z-x*s+z*c);
 if(sentado.value){controls.minDistance=0;cam.position.copy(P(o.x,o.y,o.z));controls.target.copy(P(o.x,o.y-.05,o.z+.25));forzado.value=0;}else{controls.minDistance=0;forzado.value=-1;ponerCamara();}controls.update();}
watch(distancia,v=>{if(sentado.value)return;if(modo.value==='uno'){const t=controls.target,dir=cam.position.clone().sub(t).normalize();arrastrando=true;cam.position.copy(t).addScaledVector(dir,v);controls.update();arrastrando=false;}else if(modo.value==='todos'){cam.position.set(0,1.7,-v);controls.target.set(0,.9,0);controls.update();}});
function medir(){const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();}
onMounted(()=>{renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;host.value.appendChild(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color('#bcd3e6');scene.fog=new THREE.Fog('#bcd3e6',180,600);
 scene.add(new THREE.HemisphereLight('#eaf3ff','#5d5a4c',1.5));const sol=new THREE.DirectionalLight('#fff3dd',2.2);sol.position.set(30,50,-20);sol.castShadow=true;sol.shadow.mapSize.set(2048,2048);Object.assign(sol.shadow.camera,{left:-30,right:30,top:30,bottom:-30,far:150});scene.add(sol,sol.target);
 cam=new THREE.PerspectiveCamera(72,1,.05,1500);cam.position.set(6,3,6);controls=new OrbitControls(cam,renderer.domElement);controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.49;
 suelo();armarMallas();armarAutos();medir();ponerCamara();armarCalcas();bucle();ro=new ResizeObserver(medir);ro.observe(host.value);
 for(const t of ['pointerdown','pointermove','pointerup','pointerleave'])renderer.domElement.addEventListener(t,alPuntero);
 if(import.meta.env.DEV)window.__autos={get cam(){return cam;},get controls(){return controls;},cifras,diseno,modo,distancia,forzado,porNivel,color,vidrios,sentarse,sentado,pintando,pincel,get lienzos(){return lienzos;},pintarEn,borrarTodo,nPintados,dibujar,render:()=>renderer.render(scene,cam)};});
onBeforeUnmount(()=>{cancelAnimationFrame(frame);ro?.disconnect();controls?.dispose();renderer?.dispose();});
const fmt=n=>Math.round(n).toLocaleString('es-CO');
</script>

<template>
 <div class="mesa">
  <div ref="host" class="lienzo"></div>
  <aside class="panel">
   <h1>La mesa de los autos</h1>
   <p class="sub">Cada diseño en cuatro niveles de detalle. Cerca va entero, con su interior y vidrios que se aclaran al acercarse; al alejarse pierde triángulos según lo que mide en la pantalla: la cabina se cierra, las ruedas y las luces se simplifican, y a lo lejos queda en dos cajas.</p>
   <div class="botones"><button v-for="m in [['uno','Uno'],['todos','Todos'],['calle','Calle']]" :key="m[0]" :class="{on:modo===m[0]}" @click="modo=m[0]">{{ m[1] }}</button></div>
   <div v-if="modo==='uno'" class="botones disenos"><button v-for="d in tabla" :key="d.id" :class="{on:diseno===d.id}" @click="diseno=d.id">{{ d.nombre }}</button></div>
   <div v-if="modo!=='calle'" class="colores"><button :class="{on:!color}" @click="color=''">propio</button><button v-for="c in COLORES" :key="c" :style="{background:c}" :class="{on:color===c}" @click="color=c"></button></div>
   <label v-if="modo!=='calle'">Distancia <b>{{ distancia.toFixed(1) }} m</b><input type="range" min="2" max="250" step="0.5" v-model.number="distancia"></label>
   <div class="botones"><span class="et">Nivel</span><button :class="{on:forzado<0}" @click="forzado=-1">Auto</button><button v-for="n in 4" :key="n" :class="{on:forzado===n-1}" @click="forzado=n-1">{{ n-1 }}</button></div>
   <div class="botones"><span class="et">Vidrios</span><button v-for="v in [['cerca','Por cercanía'],['claros','Claros'],['opacos','Opacos']]" :key="v[0]" :class="{on:vidrios===v[0]}" @click="vidrios=v[0]">{{ v[1] }}</button></div>
   <div v-if="modo==='uno'" class="botones"><button :class="{on:sentado}" @click="sentarse">{{ sentado?'Levantarse':'Sentarse adelante' }}</button><button :class="{on:pintando}" @click="pintando=!pintando">{{ pintando?'Dejar de pintar':'Pintar' }}</button></div>
   <div v-if="pintando" class="pintar">
    <div class="paleta"><button v-for="(c,i) in GRAFITI.paleta" :key="i" :class="{on:pincel===i,borra:!c}" :style="c?{background:c}:{}" :title="c?c:'Borrar'" @click="pincel=i">{{ c?'':'×' }}</button></div>
    <p class="nota">Clic izquierdo pinta, derecho gira. {{ nPintados }} píxeles pintados en {{ nLienzos }} lienzos (las ventanas, las ruedas y las luces no se pintan).</p>
    <div class="botones"><button @click="borrarTodo">Borrar todo</button></div>
   </div>
   <label class="chk"><input type="checkbox" v-model="porNivel"> Colores por nivel <span class="tintes"><i style="background:#3ad16b">0</i><i style="background:#f0d53a">1</i><i style="background:#f08a2a">2</i><i style="background:#e0403a">3</i></span></label>
   <ul class="leyenda">
    <li v-if="modo!=='calle'">mide <b>{{ cifras.px.toFixed(0) }} px</b> de alto a <b>{{ cifras.dist.toFixed(1) }} m</b> · nivel <b>{{ cifras.nivel }}</b></li>
    <li>{{ cifras.autos }} auto{{ cifras.autos===1?'':'s' }} · <b>{{ fmt(cifras.tris) }}</b> triángulos<template v-if="cifras.autos>1"> (enteros serían {{ fmt(cifras.trisEnteros) }}: <b>{{ Math.round(100-100*cifras.tris/Math.max(1,cifras.trisEnteros)) }} % menos</b>)</template></li>
    <li v-if="cifras.autos>1">por nivel: <b>{{ cifras.porNivel.join(' · ') }}</b></li>
   </ul>
   <table v-if="modo==='uno'" class="tabla"><tr><th>nivel</th><th>triángulos</th><th>hasta</th></tr>
    <tr v-for="(t,n) in elegido.tris" :key="n" :class="{on:cifras.nivel===n}"><td>{{ n }}</td><td>{{ t }}</td><td>{{ n<3?umbrales[n].toFixed(0)+' m':'—' }}</td></tr></table>
   <table v-else class="tabla"><tr><th></th><th>0</th><th>1</th><th>2</th><th>3</th></tr><tr v-for="d in tabla" :key="d.id"><td>{{ d.nombre }}</td><td v-for="(t,n) in d.tris" :key="n">{{ t }}</td></tr></table>
   <p class="pie">Los umbrales, en píxeles de alto: {{ AUTOS_DETALLE.px.join(' / ') }}. Los vidrios del nivel 0 son transparentes a menos de {{ VIDRIO.cerca }} m y se empañan hasta quedar opacos a {{ VIDRIO.lejos }} m. La carrocería toma el color de cada auto; vidrios, ruedas y luces llevan el suyo. <a href="/trafico">La mesa del tráfico</a></p>
  </aside>
 </div>
</template>

<style scoped>
.mesa{position:fixed;inset:0;background:#2a2622;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
.lienzo{position:absolute;inset:0}
.panel{position:absolute;top:16px;left:16px;width:min(330px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:14px 16px;border-radius:14px;background:rgba(20,24,29,.88);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}.sub{margin:0 0 10px;color:#a9a294;font-size:13px}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}label b{color:#fff}input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.chk{display:flex;gap:8px;align-items:center}.chk input{accent-color:#ffb547}
.botones{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0;align-items:center}.botones button,.colores button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:4px 9px;font:600 12px system-ui;cursor:pointer}
.botones button.on{background:#ffb547;color:#1b1b1b}.et{font-size:12px;color:#a9a294;margin-right:2px}
.colores{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.colores button{width:24px;height:24px;padding:0}.colores button:first-child{width:auto;padding:0 8px}.colores button.on{outline:2px solid #ffb547;outline-offset:1px}
.tintes{display:inline-flex;gap:3px;margin-left:4px}.tintes i{font-style:normal;font-size:10px;color:#111;width:16px;text-align:center;border-radius:3px}
.leyenda{list-style:none;padding:0;margin:10px 0 6px;display:grid;gap:5px;font-size:13px}
.tabla{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}.tabla th,.tabla td{padding:2px 4px;text-align:right;border-bottom:1px solid rgba(255,255,255,.08)}.tabla td:first-child,.tabla th:first-child{text-align:left}.tabla tr.on td{color:#ffb547;font-weight:700}
.paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;margin:6px 0}.paleta button{height:22px;border-radius:5px;border:1px solid rgba(255,255,255,.25);cursor:pointer;color:#fff;font:700 13px system-ui;background:transparent}.paleta button.on{outline:2px solid #ffb547;outline-offset:1px}.nota{font-size:12px;color:#a9a294;margin:4px 0}
.pie{margin:8px 0 0;color:#8e887c;font-size:12px}.pie a{color:#ffd27a}
</style>
