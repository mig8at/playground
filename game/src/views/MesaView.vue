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
import {visiblesCalleExacta,alturasDe,VISIBLES_CALLE,margenCamara} from '../engine/visibles.js';
import {CELL} from '../engine/blueprint.js';
import {ALTURA} from '../engine/medidas.js';
import {verdadDesde,verdadEnCono,verdadDesdeAdentro,aberturasDePiso,seVePunto} from '../engine/verdad-visibles.js';
import {visiblesAdentro} from '../engine/visibles.js';
import {detalleConNiebla,umbralDetalle} from '../lib/niebla-detalle.js';

const route=useRoute(),seed=Math.max(1,Number(route.query.ciudad)||1),team=Math.max(2,Number(route.query.jugadores)||3);
const host=ref(null),mini=ref(null),estado=ref('Armando la mesa…');
// (la altura: la calle, los pisos 1 a 8 y tres alturas de dron —2026-11-24, «la vista de dron»—; la inclinación, en grados: 0 al frente, negativo hacia abajo)
const OJO=1.65,DRONES=[30,60,120],PISOS_MAX=8,piso=ref(0),inclinacion=ref(-3);const DRON=DRONES[0];
const alturaDe=n=>n>PISOS_MAX?DRONES[Math.min(DRONES.length-1,n-PISOS_MAX-1)]:n*ALTURA.piso+OJO;
// (LA NIEBLA —2026-11-24, Miguel: «aprovechar la neblina, a lo lejos, donde no se muestra»—: empieza en niebla.cerca y tapa todo en niebla.lejos;
// el alcance del cálculo es niebla.lejos —más allá no se dibuja nada— y el detalle baja en tres pasos donde la niebla tapa el 70, 80 y 90 %)
const niebla=reactive({cerca:45,lejos:240,ver:true});
const cam=reactive({x:0,z:0,yaw:0,pitch:-.05,fov:72,aspect:16/9,margen:VISIBLES_CALLE.margen,ojo:OJO,alcance:270});
watch(inclinacion,g=>{cam.pitch=g*Math.PI/180;});
const cifras=reactive({ve:0,margen:0,total:0,ms:0,verdad:0,faltan:0,sobran:0});
// (LA VERDAD —engine/verdad-visibles.js, la misma del cubo de pruebas—: lo que de verdad se ve desde la lámpara, por líneas; se compara
// con lo que el juego dibuja: lo que falta, en rojo —sería un hueco—; lo que sobra, con las aristas naranjas —se dibuja sin verse—)
const andando=ref(true),verVerdad=ref(true),verOjo=ref(true),ojoMarco=ref({w:0,h:0});let verdadCache=null;
// ADENTRO DE UNA CAJA (2026-11-24, Miguel: «la observación desde dentro de una caja con orificios —puertas o ventanas—… girar la cámara por
// dentro y ver cómo se activan otras cajas por fuera al salir el haz de luz por las ventanas»): clic en una cajita y la lámpara entra a ese
// edificio, en el piso elegido. La caja se vuelve hueca: sus paredes con los huecos de las ventanas de ese piso (y las puertas de calle en la
// planta baja), un techo que no deja escapar la luz y el piso. Clic en una ventana la abre o la cierra —cerrada es opaca, como en el juego—.
// Lo que se dibuja es lo del juego desde adentro (visiblesDesde, con las ventanas abiertas); la verdad, verdadDesdeAdentro.
const dentro=ref(null),nVentanas=ref(0),nAbiertas=ref(0);let abiertas=new Set(),caja=null,verdadAdentro=null;
watch(piso,(n,antes)=>{if(dentro.value){const L=bp.lots.find(l=>l.id===dentro.value.lote);entrar(dentro.value.lote,Math.min((L.levels?.length||1)-1,n>PISOS_MAX?99:n),true);return;}cam.ojo=alturaDe(n);/* (la niebla del juego: a pie 45–240 m; en el dron 150–720) */if(n>PISOS_MAX&&!(antes>PISOS_MAX)){niebla.cerca=150;niebla.lejos=720;}if(n<=PISOS_MAX&&antes>PISOS_MAX){niebla.cerca=45;niebla.lejos=240;}cam.alcance=niebla.lejos;/* (al subir al dron, la cámara se inclina hacia abajo; al bajar, vuelve al frente) */if(n>PISOS_MAX&&!(antes>PISOS_MAX)&&inclinacion.value>-10)inclinacion.value=-40;if(n<=PISOS_MAX&&antes>PISOS_MAX)inclinacion.value=-3;});
const AYUDA=1;const nieblaObj=new THREE.Fog('#cad9e2',45,240);/* (sólo en la vista de la cámara: la del juego, de día) */
// (el recorte del foco: un rectángulo blanco sobre negro, en un lienzo cuadrado que cubre el ángulo del foco)
const recorte={c:document.createElement('canvas'),clave:''};recorte.c.width=recorte.c.height=256;recorte.tex=new THREE.CanvasTexture(recorte.c);
function dibujarRecorte(th,tv,tA){const k=th.toFixed(3)+tv.toFixed(3);if(k===recorte.clave)return;recorte.clave=k;const g=recorte.c.getContext('2d'),S=256,w=S*th/tA,h=S*tv/tA;g.fillStyle='#000';g.fillRect(0,0,S,S);g.fillStyle='#fff';g.fillRect((S-w)/2,(S-h)/2,w,h);recorte.tex.needsUpdate=true;}
let haces=null,anillos=null,ojo=null,renderer,scene,vista3d,controls,lampara,blanco,cono,marcaCam,bp,A,cajas=[],frame=0,ro=null,vista=null,soloCono=null;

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
 // (LA LUZ RECTANGULAR —2026-11-24, Miguel: «la cámara es como un cono, pero rectangular… mostrarlo así, cómo se vería el usuario en el
 // computador»—: el foco proyecta un recorte —una textura negra con un rectángulo blanco de la proporción de la pantalla—, y su ángulo
 // llega a la esquina del rectángulo; el cono a la vista es una pirámide de base rectangular, la de lo que entra en la pantalla)
 lampara.map=recorte.tex;lampara.penumbra=.02;
 {const g=new THREE.BufferGeometry(),v=[0,0,0,-1,-1,-1,1,-1,-1,1,1,-1,-1,1,-1];g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex([0,1,2,0,2,3,0,3,4,0,4,1]);
  cono=new THREE.Group();const caras=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#ffd27a',transparent:true,opacity:.07,side:THREE.DoubleSide,depthWrite:false}));
  const aristas=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,-1,-1,-1,0,0,0,1,-1,-1,0,0,0,1,1,-1,0,0,0,-1,1,-1,-1,-1,-1,1,-1,-1,1,-1,-1,1,1,-1,1,1,-1,-1,1,-1,-1,1,-1,-1,-1,-1],3)),new THREE.LineBasicMaterial({color:'#ffd27a',transparent:true,opacity:.45}));
  cono.add(caras,aristas);caras.layers.set(AYUDA);aristas.layers.set(AYUDA);scene.add(cono);}
 haces=new THREE.Group();scene.add(haces);
 anillos=new THREE.Group();anillos.layers.set(AYUDA);scene.add(anillos);
 marcaCam=new THREE.Group();const bola=new THREE.Mesh(new THREE.SphereGeometry(1.2,20,14),new THREE.MeshBasicMaterial({color:'#ff8f6b'}));const palo=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,1,8),new THREE.MeshBasicMaterial({color:'#ff8f6b'}));palo.name='palo';marcaCam.add(bola,palo);bola.layers.set(AYUDA);palo.layers.set(AYUDA);scene.add(marcaCam);
 // (LO QUE VE LA CÁMARA —2026-11-24, Miguel: «pon en la parte inferior izquierda el preview de lo que ve la cámara»—: otra cámara en la
 // lámpara, con su apertura; ve sólo lo que el juego dibuja —la capa de las ayudas (punticos, cono, la marca) no—)
 ojo=new THREE.PerspectiveCamera(cam.fov,cam.aspect,.3,cam.alcance);ojo.layers.set(0);
 // (la vista de la sala, que gira alrededor de la mesa)
 vista3d=new THREE.PerspectiveCamera(45,1,1,4000);vista3d.layers.enable(AYUDA);vista3d.position.set(cx-W*.55,Math.max(W,H)*.75,cz+H*.9);
 controls=new OrbitControls(vista3d,renderer.domElement);controls.target.set(cx,0,cz);controls.maxPolarAngle=Math.PI*.49;controls.update();}

function calcular(){const c={x:cam.x,y:cam.ojo,z:cam.z,yaw:cam.yaw,fov:cam.fov,aspect:cam.aspect},t0=performance.now();
 if(dentro.value){calcularAdentro();ponerLampara();return;}
 const mg=margenCamara(cam.pitch,cam.fov,cam.aspect,cam.margen);vista=visiblesCalleExacta(bp,c,mg,cam.alcance,{traza:true});cifras.ms=performance.now()-t0;soloCono=visiblesCalleExacta(bp,c,0,cam.alcance,{traza:true});
 // (lo que ve el usuario: lo de la lista que entra en el cuadro de la cámara —su pirámide en 3D, con la inclinación—)
 ponerLampara();const enCuadro=cuadroDeCamara(),veSet=new Set([...vista.lotes].filter(enCuadro));soloCono={lotes:veSet,traza:soloCono.traza};
 const ids=new Set(cajas.map(k=>k.id));cifras.total=ids.size;cifras.ve=[...ids].filter(i=>veSet.has(i)).length;cifras.margen=[...ids].filter(i=>vista.lotes.has(i)&&!veSet.has(i)).length;cifras.picada=mg>=180;cifras.margenReal=Math.round(mg);
 // (la verdad, una vez por lugar y altura de la lámpara; después, sólo el cono)
 const clave=cam.x+','+cam.z+','+cam.ojo;if(!verdadCache||verdadCache.clave!==clave)verdadCache={clave,vis:verdadDesde(A,cam.x,cam.z,cam.ojo,{alcance:cam.alcance})};
 const base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hfr=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),T=verdadEnCono(verdadCache.vis,base,Math.min(Math.PI,hfr+mg*Math.PI/180));
 cifras.verdad=[...ids].filter(i=>T.has(i)).length;cifras.faltan=[...ids].filter(i=>T.has(i)&&!vista.lotes.has(i)).length;cifras.sobran=[...ids].filter(i=>!T.has(i)&&vista.lotes.has(i)).length;
 for(const k of cajas){const ve=soloCono.lotes.has(k.id),mg=!ve&&vista.lotes.has(k.id),falta=verVerdad.value&&T.has(k.id)&&!vista.lotes.has(k.id);
  k.s.visible=ve||mg||falta;k.s.material=falta?M.falta:ve?M.ve:M.mg;k.ar.visible=!(ve||mg||falta);k.so.visible=verVerdad.value&&(ve||mg)&&!T.has(k.id);}
 ponerLampara();}
const _fr=new THREE.Frustum(),_pm=new THREE.Matrix4(),cajaDe=new Map();
function cuadroDeCamara(){ojo.updateMatrixWorld();_fr.setFromProjectionMatrix(_pm.multiplyMatrices(ojo.projectionMatrix,ojo.matrixWorldInverse));
 return id=>cajas.some(k=>{if(k.id!==id)return false;let b=cajaDe.get(k);if(!b){b=new THREE.Box3().setFromObject(k.s);cajaDe.set(k,b);}return _fr.intersectsBox(b);});}
// (los anillos de la niebla sobre la mesa: dónde empieza, los pasos de detalle —niebla-detalle.js: el 70, 80 y 90 % de la niebla, del verde
// al verde oscuro: ahí, y sólo ahí, plantas, edificios y personas van perdiendo polígonos— y dónde tapa todo)
const anillosNiebla=[['cerca','#9aa3ad',[3,4]],['paso1','#7cbf4a',[6,4]],['paso2','#4f9a35',[6,4]],['paso3','#2f6e22',[6,4]],['lejos','#e9e2d0',[]]];
const pasosNiebla=()=>{detalleConNiebla(niebla.cerca,niebla.lejos);return [1,2,3].map(umbralDetalle);};
function ponerNiebla(){if(!anillos)return;for(const o of [...anillos.children]){anillos.remove(o);o.geometry.dispose();}if(!niebla.ver)return;
 const [p1,p2,p3]=pasosNiebla(),r={cerca:niebla.cerca,paso1:p1,paso2:p2,paso3:p3,lejos:niebla.lejos};
 for(const [k,col,dash] of anillosNiebla){const pts=[];for(let i=0;i<=128;i++){const a=i/128*Math.PI*2;pts.push(new THREE.Vector3(Math.cos(a)*r[k],.3,Math.sin(a)*r[k]));}
  const g=new THREE.BufferGeometry().setFromPoints(pts),m=dash.length?new THREE.LineDashedMaterial({color:col,dashSize:dash[0],gapSize:dash[1]}):new THREE.LineBasicMaterial({color:col});const l=new THREE.Line(g,m);l.computeLineDistances();l.layers.set(AYUDA);anillos.add(l);}
 anillos.position.set(cam.x,0,cam.z);}
function ponerLampara(){
 // (la lámpara, en el ojo, mirando hacia adelante y un poco abajo; el ángulo, la apertura de lado)
 const fx=-Math.sin(cam.yaw),fz=-Math.cos(cam.yaw),hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect);
 const cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);lampara.position.set(cam.x,cam.ojo,cam.z);if(anillos)anillos.position.set(cam.x,0,cam.z);blanco.position.set(cam.x+fx*cp*50,cam.ojo+sp*50,cam.z+fz*cp*50);/* (hacia donde mira la cámara, con su inclinación) *//* (casi horizontal, como la cámara: apuntada al piso se quemaba de luz) */const th=Math.tan(hf),tv=Math.tan(cam.fov*Math.PI/360),tA=Math.hypot(th,tv)*1.01;lampara.angle=Math.min(Math.PI/2-.01,Math.atan(tA));dibujarRecorte(th,tv,tA);
 const L=60;cono.position.set(cam.x,cam.ojo,cam.z);cono.rotation.set(cam.pitch,cam.yaw,0,'YXZ');cono.scale.set(th*L,tv*L,L);cono.visible=!dentro.value;ponerHaces(th,tv);
 ojo.fov=cam.fov;ojo.aspect=cam.aspect;ojo.far=cam.alcance;ojo.position.set(cam.x,cam.ojo,cam.z);ojo.rotation.set(cam.pitch,cam.yaw,0,'YXZ');ojo.updateProjectionMatrix();
 marcaCam.position.set(cam.x,0,cam.z);const palo=marcaCam.getObjectByName('palo');palo.scale.y=cam.ojo;palo.position.y=cam.ojo/2;marcaCam.children[0].position.y=cam.ojo;
 dibujarMini();estadoObjetos();}

const MURO={grueso:.2,color:'#d9cfc1'},matMuro=new THREE.MeshStandardMaterial({color:MURO.color,roughness:.9}),matPiso=new THREE.MeshStandardMaterial({color:'#8a7d6c',roughness:1}),
 matTecho=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}),/* (no se ve —se mira desde arriba— pero tapa la luz: proyecta sombra) */
 matCerrada=new THREE.MeshStandardMaterial({color:'#4f6675',roughness:.4}),matAbierta=new THREE.MeshBasicMaterial({color:'#ffe2a6',transparent:true,opacity:.18,depthWrite:false});
function armarCaja(L,nivel){if(caja){scene.remove(caja);caja.traverse(o=>o.geometry?.dispose());}caja=new THREE.Group();const H=(L.levels?.length||L.floors||1)*ALTURA.piso,y0=nivel*ALTURA.piso,y1=y0+ALTURA.piso,T=MURO.grueso;
 const propio=(cx,cz)=>cx>=0&&cz>=0&&cx<A.W&&cz<A.H&&A.lote[cz*A.W+cx]===L.id,abs=aberturasDePiso(L,nivel,null);
 const bloque=(v,at,n,u0,u1,ya,yb,mat,quien)=>{if(u1-u0<1e-3||yb-ya<1e-3)return null;const m=new THREE.Mesh(v?new THREE.BoxGeometry(T,yb-ya,u1-u0):new THREE.BoxGeometry(u1-u0,yb-ya,T),mat);
  m.position.set(v?at-n*T/2:(u0+u1)/2,(ya+yb)/2,v?(u0+u1)/2:at-n*T/2);m.castShadow=m.receiveShadow=true;if(quien)m.userData=quien;caja.add(m);return m;};
 for(const p of L.parts)for(let cz=p.y/CELL;cz<(p.y+p.h)/CELL-1e-6;cz++)for(let cx=p.x/CELL;cx<(p.x+p.w)/CELL-1e-6;cx++)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
  if(propio(cx+dx,cz+dz))continue;const v=dx!==0,n=v?dx:dz,at=v?(cx+(dx>0?1:0))*CELL:(cz+(dz>0?1:0))*CELL,e0=v?cz*CELL:cx*CELL,e1=e0+CELL;
  bloque(v,at,n,e0,e1,0,y0,matMuro);bloque(v,at,n,e0,e1,y1,H,matMuro);
  // (en el piso: entre huecos, la pared entera; en cada hueco, abajo el antepecho y arriba el dintel, y el vidrio —o la puerta—)
  const hs=abs.filter(o=>o.h!==v&&Math.abs(o.at-at)<.05&&o.a1>e0+1e-3&&o.a0<e1-1e-3).map(o=>({...o,u0:Math.max(e0,o.a0),u1:Math.min(e1,o.a1)})).sort((a,b)=>a.u0-b.u0);let u=e0;
  for(const o of hs){bloque(v,at,n,u,o.u0,y0,y1,matMuro);bloque(v,at,n,o.u0,o.u1,y0,o.y0,matMuro);bloque(v,at,n,o.u0,o.u1,o.y1,y1,matMuro);
   const ab=o.tipo==='puerta'||abiertas.has(o.i),pan=bloque(v,at-n*T*.4,n,o.u0,o.u1,o.y0,o.y1,ab?matAbierta:matCerrada,{abertura:o.tipo,i:o.i});if(pan){pan.castShadow=!ab;pan.scale.set(v?.25:1,1,v?1:.25);}u=o.u1;}
  bloque(v,at,n,u,e1,y0,y1,matMuro);}
 // (el piso y el techo de ese nivel, en toda la planta)
 for(const p of L.parts){const f=new THREE.Mesh(new THREE.BoxGeometry(p.w,.12,p.h),matPiso);f.position.set(p.x+p.w/2,y0+.06,p.y+p.h/2);f.receiveShadow=true;caja.add(f);
  const t=new THREE.Mesh(new THREE.BoxGeometry(p.w,.12,p.h),matTecho);t.position.set(p.x+p.w/2,y1-.06,p.y+p.h/2);t.castShadow=true;caja.add(t);}
 scene.add(caja);}
function entrar(lote,nivel,mismo=false){const L=bp.lots.find(l=>l.id===lote);if(!L?.levels?.length)return;nivel=Math.max(0,Math.min(L.levels.length-1,nivel));const lv=L.levels[nivel];
 if(!mismo||dentro.value?.lote!==lote)abiertas=new Set((lv.windows||[]).map((w,i)=>i));/* (al entrar, todas abiertas: para ver salir la luz) */else abiertas=new Set([...abiertas].filter(i=>i<(lv.windows||[]).length));
 const q=(lv.rooms||[]).slice().sort((a,b)=>b.w*b.h-a.w*a.h)[0]||L.parts[0];cam.x=q.x+q.w/2;cam.z=(q.y??q.z)+q.h/2;cam.ojo=nivel*ALTURA.piso+OJO;
 dentro.value={lote,nivel};nVentanas.value=(lv.windows||[]).length;nAbiertas.value=abiertas.size;verdadAdentro=null;armarCaja(L,nivel);
 if(!mismo){controls.target.set(cam.x,cam.ojo,cam.z);vista3d.position.set(cam.x-40,cam.ojo+70,cam.z+55);controls.update();}calcular();}
function salir(){if(caja){scene.remove(caja);caja.traverse(o=>o.geometry?.dispose());caja=null;}dentro.value=null;cam.ojo=alturaDe(piso.value);calcular();}
function todas(abrir){if(!dentro.value)return;const L=bp.lots.find(l=>l.id===dentro.value.lote);abiertas=abrir?new Set((L.levels[dentro.value.nivel].windows||[]).map((w,i)=>i)):new Set();nAbiertas.value=abiertas.size;verdadAdentro=null;armarCaja(L,dentro.value.nivel);calcular();}
function alternar(i){const L=bp.lots.find(l=>l.id===dentro.value.lote);if(abiertas.has(i))abiertas.delete(i);else abiertas.add(i);abiertas=new Set(abiertas);nAbiertas.value=abiertas.size;verdadAdentro=null;armarCaja(L,dentro.value.nivel);calcular();}
// (el cálculo desde adentro: lo que dibuja el juego con esas ventanas abiertas, y la verdad desde la lámpara)
function calcularAdentro(){const {lote,nivel}=dentro.value,L=bp.lots.find(l=>l.id===lote),t0=performance.now(),D=visiblesAdentro(bp,lote,nivel,{x:cam.x,y:cam.ojo,z:cam.z,yaw:cam.yaw,fov:cam.fov,aspect:cam.aspect},abiertas,cam.margen,cam.alcance);cifras.ms=performance.now()-t0;
 const clave=cam.x+','+cam.z+','+nivel+','+[...abiertas].join('.');if(!verdadAdentro||verdadAdentro.clave!==clave)verdadAdentro={clave,vis:verdadDesdeAdentro(A,L,nivel,cam.x,cam.z,cam.ojo,{abiertas,alcance:cam.alcance})};
 const base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hfr=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),T=verdadEnCono(verdadAdentro.vis,base,Math.min(Math.PI,hfr+cam.margen*Math.PI/180));T.delete(lote);
 const enCono=Lt=>(Lt.parts||[]).some(p=>{let a=Math.atan2(p.y+p.h/2-cam.z,p.x+p.w/2-cam.x)-base;a-=Math.round(a/(2*Math.PI))*2*Math.PI;return Math.abs(a)<=hfr;});
 const ve=new Set(),ids=new Set(cajas.map(k=>k.id));for(const id of D.lotes)if(id!==lote&&enCono(bp.lots.find(l=>l.id===id)))ve.add(id);
 vista={lotes:D.lotes,celdas:D.celdas,celdasGente:D.celdasGente,fuera:D.fuera};soloCono={lotes:ve};cifras.total=ids.size-1;cifras.ve=ve.size;cifras.margen=[...D.lotes].filter(i=>i!==lote&&!ve.has(i)).length;
 cifras.verdad=T.size;cifras.faltan=[...T].filter(i=>!D.lotes.has(i)).length;cifras.sobran=[...D.lotes].filter(i=>i!==lote&&!T.has(i)).length;
 for(const k of cajas){if(k.id===lote){k.s.visible=k.ar.visible=k.so.visible=false;continue;}const v1=ve.has(k.id),mg=!v1&&D.lotes.has(k.id),falta=verVerdad.value&&T.has(k.id)&&!D.lotes.has(k.id);
  k.s.visible=v1||mg||falta;k.s.material=falta?M.falta:v1?M.ve:M.mg;k.ar.visible=!(v1||mg||falta);k.so.visible=verVerdad.value&&(v1||mg)&&!T.has(k.id);}}

// (ADENTRO, LOS HACES —2026-11-24, Miguel: «cuando está dentro de una casa, mostrar sólo los haces de luz que salen por las ventanas, no todo
// el rectángulo»—: por cada abertura abierta que cae en lo que abarca la cámara —recortada a sus bordes—, un haz desde el hueco hacia afuera,
// con las rayas de la cámara por sus cuatro esquinas, hasta 60 m de la lámpara)
const matHaz=new THREE.MeshBasicMaterial({color:'#ffd27a',transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false}),matHazBorde=new THREE.LineBasicMaterial({color:'#ffd27a',transparent:true,opacity:.5});
function ponerHaces(th,tv){if(!haces)return;for(const o of [...haces.children]){haces.remove(o);o.geometry.dispose();}if(!dentro.value)return;
 const L=bp.lots.find(l=>l.id===dentro.value.lote),base=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hf=Math.atan(th),vf=Math.atan(tv),Lf=60,ojoY=cam.ojo;
 const rel=(x,z)=>{let a=Math.atan2(z-cam.z,x-cam.x)-base;a-=Math.round(a/(2*Math.PI))*2*Math.PI;return a;};
 for(const o of aberturasDePiso(L,dentro.value.nivel,null)){if(o.tipo!=='puerta'&&!abiertas.has(o.i))continue;
  const P=t=>o.h?[o.a0+(o.a1-o.a0)*t,o.at]:[o.at,o.a0+(o.a1-o.a0)*t],dentroCono=t=>{const [x,z]=P(t);return Math.abs(rel(x,z))<=hf;};
  // (la parte del hueco que cae en lo que abarca la cámara: a pasos, y afinada en los bordes)
  let t0=-1,t1=-1;for(let k=0;k<=40;k++){const t=k/40;if(dentroCono(t)){if(t0<0)t0=t;t1=t;}}if(t0<0)continue;
  const afina=(a,b)=>{for(let k=0;k<20;k++){const m=(a+b)/2;if(dentroCono(m)===dentroCono(b))b=m;else a=m;}return b;};if(t0>0)t0=afina(t0-1/40,t0);if(t1<1)t1=afina(t1+1/40,t1);
  const [x0,z0]=P(t0),[x1,z1]=P(t1),y0=Math.max(o.y0,ojoY-Math.tan(vf+.05)*Math.hypot((x0+x1)/2-cam.x,(z0+z1)/2-cam.z)),y1=Math.min(o.y1,ojoY+Math.tan(vf-.05)*Math.hypot((x0+x1)/2-cam.x,(z0+z1)/2-cam.z));if(y1<=y0)continue;
  const cerca=[[x0,y0,z0],[x1,y0,z1],[x1,y1,z1],[x0,y1,z0]],lejos=cerca.map(([x,y,z])=>{const dx=x-cam.x,dy=y-ojoY,dz=z-cam.z,d=Math.hypot(dx,dy,dz)||1;return [cam.x+dx*Lf/d,ojoY+dy*Lf/d,cam.z+dz*Lf/d];});
  const v=[...cerca.flat(),...lejos.flat()],g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex([0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);
  const m=new THREE.Mesh(g,matHaz);m.layers.set(AYUDA);haces.add(m);
  const b=new THREE.BufferGeometry();b.setAttribute('position',new THREE.Float32BufferAttribute([0,4,1,5,2,6,3,7,4,5,5,6,6,7,7,4].flatMap(i=>v.slice(i*3,i*3+3)),3));const ln=new THREE.LineSegments(b,matHazBorde);ln.layers.set(AYUDA);haces.add(ln);}}

// LO CHICO (2026-11-24, Miguel: «simular los carros, las personas, como cuadritos pequeños que se van moviendo, y los árboles, los semáforos…
// como simplemente cubos, y ver que eso también lo omita, para no cargarlo»): árboles y palmeras (plano: vegetación), faroles, semáforos y
// mobiliario (plano: equipamiento), y carros y gente que andan por las calles. La regla del juego para lo chico es la de las plantas y el
// equipamiento (plano3d setCeldas): se dibuja lo que cae en una casilla que el cálculo ve —V.celdas, con su margen—. La verdad, por objeto:
// que su punta entre en el cuadro de la cámara y la línea desde la lámpara llegue sin chocar con un edificio (seVePunto). Los colores: el
// suyo si se dibuja; apagado si no; rojo si se ve y no se dibujaría.
const GRUPOS={arboles:'Árboles',postes:'Postes y semáforos',mobiliario:'Mobiliario',carros:'Carros',personas:'Personas'};
const objCifras=reactive(Object.fromEntries(Object.keys(GRUPOS).map(k=>[k,{n:0,dib:0,ve:0,faltan:0,sobran:0,livianas:0}])));
const CAT={arbol:{g:'arboles',c:'#4f9a46',m:[1.6,6,1.6]},palmera:{g:'arboles',c:'#7cbf4a',m:[1,8,1]},farol:{g:'postes',c:'#ffd27a',m:[.35,6,.35]},semaforo:{g:'postes',c:'#ff5a3d',m:[.45,4,.45]},
 banca:{g:'mobiliario',c:'#b08a5a',m:[1.6,.6,.6]},papelera:{g:'mobiliario',c:'#9aa3ad',m:[.5,1,.5]},hidrante:{g:'mobiliario',c:'#e04848',m:[.4,.8,.4]},parada:{g:'mobiliario',c:'#6fa3e0',m:[3,2.6,1.4]},
 carro:{g:'carros',c:'#e8e2d0',m:[1.8,1.5,4.2]},persona:{g:'personas',c:'#f4f1ea',m:[.55,1.8,.55]}};
let objetos=[],mallasObj=new Map(),moviles=[];const _o=new THREE.Object3D(),_col=new THREE.Color(),APAGADO=new THREE.Color('#3a3f46'),ROJO=new THREE.Color('#ff2a2a');
function armarObjetos(){objetos=[];
 for(const t of bp.vegetacion?.arboles||[])objetos.push({cat:'arbol',x:t.x,z:t.z,h:Math.max(4,Math.min(9,(t.r||3)*1.8))});
 for(const t of bp.vegetacion?.palmeras||[])objetos.push({cat:'palmera',x:t.x,z:t.z,h:8});
 for(const e of bp.equipamiento||[])if(CAT[e.tipo])objetos.push({cat:e.tipo,x:e.x,z:e.z,h:CAT[e.tipo].m[1],ry:e.hacia||0});
 // (los carros, por las calles y avenidas: de centro a centro de casilla, y en cada cruce, a donde se pueda —sin devolverse si hay otra—)
 const {W,H}=A,kind=bp.map.kind,calle=(cx,cz)=>cx>=0&&cz>=0&&cx<W&&cz<H&&(kind[cz*W+cx]===0||kind[cz*W+cx]===1)&&A.lote[cz*W+cx]<0,libres=[];
 for(let cz=0;cz<H;cz++)for(let cx=0;cx<W;cx++)if(calle(cx,cz))libres.push([cx,cz]);
 let sem=7;const rnd=()=>((sem=(sem*9301+49297)%233280)/233280);
 moviles=[];for(let i=0;i<60&&libres.length;i++){const [cx,cz]=libres[Math.floor(rnd()*libres.length)];moviles.push({cat:'carro',cx,cz,dx:0,dz:0,t:1,vel:7+rnd()*5,x:(cx+.5)*CELL,z:(cz+.5)*CELL,h:1.5,calle});}
 for(let i=0;i<140&&libres.length;i++){const [cx,cz]=libres[Math.floor(rnd()*libres.length)];moviles.push({cat:'persona',cx,cz,dx:0,dz:0,t:1,vel:1.2+rnd()*.6,ox:(rnd()-.5)*4.4,oz:(rnd()-.5)*4.4,x:(cx+.5)*CELL,z:(cz+.5)*CELL,h:1.8,calle});}
 objetos.push(...moviles);
 // (una malla por categoría, con un color por instancia)
 for(const m of mallasObj.values())scene.remove(m);mallasObj=new Map();
 for(const [cat,def] of Object.entries(CAT)){const lista=objetos.filter(o=>o.cat===cat);if(!lista.length)continue;const g=new THREE.BoxGeometry(...def.m);g.translate(0,def.m[1]/2,0);
  const im=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({roughness:.8}),lista.length);im.castShadow=im.receiveShadow=true;im.frustumCulled=false;lista.forEach((o,j)=>{o.im=im;o.j=j;});mallasObj.set(cat,im);scene.add(im);}
 for(const o of objetos)ponerObjeto(o);for(const im of mallasObj.values()){im.instanceMatrix.needsUpdate=true;}}
function ponerObjeto(o){_o.position.set(o.x,0,o.z);_o.rotation.set(0,o.cat==='carro'?Math.atan2(o.dx,o.dz):o.ry||0,0);_o.updateMatrix();o.im.setMatrixAt(o.j,_o.matrix);}
// (el estado de cada objeto con lo que el juego dibuja ahora —V.celdas— y la verdad desde la lámpara)
function estadoObjetos(lista=objetos){if(!vista||!objetos.length)return;const celdas=vista.celdas,W=A.W,c=cam;ojo.updateMatrixWorld();_fr.setFromProjectionMatrix(_pm.multiplyMatrices(ojo.projectionMatrix,ojo.matrixWorldInverse));
 const propio=dentro.value?.lote??-1,P=new THREE.Vector3();
 for(const o of lista){const cx=Math.floor(o.x/CELL),cz=Math.floor(o.z/CELL),i=cz*W+cx,enGrilla=cx>=0&&cz>=0&&cx<W&&cz<A.H,anda=o.cat==='carro'||o.cat==='persona',cs=anda&&vista.celdasGente?vista.celdasGente:celdas,dib=enGrilla?(!cs||cs.has(i)):(vista.fuera?vista.fuera(o.x,o.z,o.h):true);/* (carros y gente: las casillas vistas a la altura de una persona, como el juego) *//* (afuera de la grilla —el monte, la playa—, como el juego: la función de lo de afuera) */
  const enCuadro=Math.hypot(o.x-c.x,o.z-c.z)<=c.alcance&&(_fr.containsPoint(P.set(o.x,o.h,o.z))||_fr.containsPoint(P.set(o.x,o.h*.3,o.z)));/* (hasta el alcance —la niebla—, como el juego) */
  // (desde adentro, la verdad del objeto pide además salir por una abertura: se aproxima con lo que la verdad desde adentro ve —su casilla vista—)
  const ve=enCuadro&&(dentro.value?dib&&seVePunto(A,c.x,c.z,c.ojo,o.x,o.z,o.h,propio):seVePunto(A,c.x,c.z,c.ojo,o.x,o.z,o.h));
  o.dib=dib;o.ve=ve;o.im.setColorAt(o.j,ve&&!dib?ROJO:dib?_col.set(CAT[o.cat].c):APAGADO);}
 for(const im of mallasObj.values())if(im.instanceColor)im.instanceColor.needsUpdate=true;
 {const rl=pasosNiebla()[0];objCifras.arboles.livianas=objetos.filter(o=>CAT[o.cat].g==='arboles'&&o.dib&&Math.hypot(o.x-c.x,o.z-c.z)>rl).length;}
 for(const g of Object.keys(GRUPOS)){const L=objetos.filter(o=>CAT[o.cat].g===g),k=objCifras[g];k.n=L.length;k.dib=L.filter(o=>o.dib).length;k.ve=L.filter(o=>o.ve).length;k.faltan=L.filter(o=>o.ve&&!o.dib).length;k.sobran=L.filter(o=>o.dib&&!o.ve).length;}}
// (andar: los carros de casilla en casilla por la calle; la gente igual, más despacio y corrida de su centro)
let relojObj=0;
function andar(dt){if(!moviles.length)return;for(const o of moviles){o.t+=dt*o.vel/CELL;
  if(o.t>=1){o.t-=1;o.cx+=o.dx;o.cz+=o.dz;const ops=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>o.calle(o.cx+a,o.cz+b));let sig=ops.filter(([a,b])=>!(a===-o.dx&&b===-o.dz));if(!sig.length)sig=ops;if(!sig.length){o.dx=o.dz=0;}else{const [a,b]=sig[Math.floor(Math.random()*sig.length)];o.dx=a;o.dz=b;}}
  o.x=(o.cx+.5+o.dx*o.t)*CELL+(o.ox||0);o.z=(o.cz+.5+o.dz*o.t)*CELL+(o.oz||0);ponerObjeto(o);}
 for(const im of mallasObj.values())im.instanceMatrix.needsUpdate=true;
 if((relojObj-=dt)<=0){relojObj=.15;estadoObjetos(moviles);for(const g of ['carros','personas']){const L=moviles.filter(o=>CAT[o.cat].g===g),k=objCifras[g];k.n=L.length;k.dib=L.filter(o=>o.dib).length;k.ve=L.filter(o=>o.ve).length;k.faltan=L.filter(o=>o.ve&&!o.dib).length;k.sobran=L.filter(o=>o.dib&&!o.ve).length;}}}

// EL MINIMAPA: la linterna en 2D
function dibujarMini(){const c=mini.value;if(!c||!A)return;const dpr=Math.min(2,window.devicePixelRatio||1),Wc=c.clientWidth,Hc=c.clientHeight;if(c.width!==Math.round(Wc*dpr)){c.width=Math.round(Wc*dpr);c.height=Math.round(Hc*dpr);}
 const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);const Wm=A.W*CELL,Hm=A.H*CELL,k=Math.min(Wc/(Wm+12),Hc/(Hm+12)),ox=(Wc-Wm*k)/2,oz=(Hc-Hm*k)/2,X=x=>ox+x*k,Z=z=>oz+z*k;
 g.fillStyle='#14171b';g.fillRect(0,0,Wc,Hc);g.fillStyle='#1d2228';g.fillRect(X(0),Z(0),Wm*k,Hm*k);
 const luz=(t,col)=>{if(!t)return;const R=[...t.rayos].sort((a,b)=>a.a-b.a);g.fillStyle=col;g.beginPath();g.moveTo(X(t.x),Z(t.z));for(const r of R)g.lineTo(X(t.x+Math.cos(r.a)*r.d),Z(t.z+Math.sin(r.a)*r.d));g.closePath();g.fill();};
 luz(vista?.traza,'rgba(255,214,120,.12)');luz(soloCono?.traza,'rgba(255,214,120,.28)');
 for(const L of bp.lots){if(!L.parts?.length)continue;const ve=soloCono?.lotes.has(L.id),mg=!ve&&vista?.lotes.has(L.id);g.fillStyle=ve?'#f0b446':mg?'#6fa3e0':'#3c424a';for(const p of L.parts)g.fillRect(X(p.x)+.5,Z(p.y)+.5,p.w*k-1,p.h*k-1);}
 if(dentro.value){const L=bp.lots.find(l=>l.id===dentro.value.lote);g.fillStyle='#7fd1a8';for(const p of L.parts)g.fillRect(X(p.x)+.5,Z(p.y)+.5,p.w*k-1,p.h*k-1);g.lineWidth=2.5;for(const o of aberturasDePiso(L,dentro.value.nivel,null)){g.strokeStyle=o.tipo==='puerta'||abiertas.has(o.i)?'#ffd27a':'#4f6675';g.beginPath();if(o.h){g.moveTo(X(o.a0),Z(o.at));g.lineTo(X(o.a1),Z(o.at));}else{g.moveTo(X(o.at),Z(o.a0));g.lineTo(X(o.at),Z(o.a1));}g.stroke();}}
 g.fillStyle='#ff8f6b';g.beginPath();g.arc(X(cam.x),Z(cam.z),4,0,7);g.fill();}

// (clic en la mesa —sin arrastrar—: la lámpara va ahí si es calle; Mayús + clic: hacia dónde mira)
const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();let bajo=null;
function enMesa(e){const r=renderer.domElement.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,vista3d);const p=new THREE.Vector3();return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),p)?p:null;}
function abajo(e){bajo={x:e.clientX,y:e.clientY};}
function arriba(e){if(!bajo||Math.hypot(e.clientX-bajo.x,e.clientY-bajo.y)>4){bajo=null;return;}bajo=null;const p=enMesa(e);if(!p)return;
 if(e.shiftKey){cam.yaw=Math.atan2(-(p.x-cam.x),-(p.z-cam.z));calcular();return;}
 // (adentro: clic en una ventana la abre o la cierra)
 if(dentro.value&&caja){const h=ray.intersectObjects(caja.children,false).find(x=>x.object.userData?.abertura);if(h){if(h.object.userData.abertura==='ventana')alternar(h.object.userData.i);return;}}
 // (clic en una cajita: la lámpara entra a ese edificio, en el piso elegido)
 {const h=ray.intersectObjects(cajas.map(k=>k.s),false)[0];if(h){const k=cajas.find(c=>c.s===h.object);if(k&&k.id!==dentro.value?.lote){entrar(k.id,piso.value>PISOS_MAX?99:piso.value);return;}}}
 if(dentro.value){const cx=Math.floor(p.x/CELL),cz=Math.floor(p.z/CELL);if(A.lote[cz*A.W+cx]===dentro.value.lote){cam.x=p.x;cam.z=p.z;verdadAdentro=null;calcular();return;}/* (adentro, clic en su planta: la lámpara se corre ahí) */salir();}
 const cx=Math.floor(p.x/CELL),cz=Math.floor(p.z/CELL);if(cx<0||cz<0||cx>=A.W||cz>=A.H||A.lote[cz*A.W+cx]>=0)return;cam.x=p.x;cam.z=p.z;calcular();}
function girar(d){cam.yaw+=d;calcular();}
watch(()=>[niebla.cerca,niebla.lejos],()=>{cam.alcance=niebla.lejos;ponerNiebla();bp&&calcular();});
watch(()=>[cam.fov,cam.margen,cam.ojo,cam.pitch,verVerdad.value],()=>bp&&calcular());
let ultimo=0;function bucle(t=0){frame=requestAnimationFrame(bucle);const dt=Math.min(.1,(t-ultimo)/1000||0);ultimo=t;if(andando.value)andar(dt);controls?.update();const w=host.value.clientWidth,h=host.value.clientHeight;
 renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);renderer.render(scene,vista3d);
 // (la ventanita de abajo a la izquierda: lo que ve la cámara, a 16:9)
 if(ojo&&verOjo.value){const pw=Math.min(320,w*.42),ph=pw/cam.aspect,m=16;renderer.setScissorTest(true);renderer.setScissor(m,m,pw,ph);renderer.setViewport(m,m,pw,ph);renderer.setClearColor('#14171b');renderer.clear();if(niebla.ver){scene.fog=nieblaObj;nieblaObj.near=niebla.cerca;nieblaObj.far=niebla.lejos;const bg=scene.background;scene.background=nieblaObj.color;renderer.render(scene,ojo);scene.background=bg;scene.fog=null;}else renderer.render(scene,ojo);renderer.setScissorTest(false);
  ojoMarco.value={w:pw,h:ph};}}
function medir(){const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);vista3d.aspect=w/h;vista3d.updateProjectionMatrix();dibujarMini();}
onMounted(async()=>{renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.value.appendChild(renderer.domElement);
 renderer.domElement.addEventListener('pointerdown',abajo);renderer.domElement.addEventListener('pointerup',arriba);
 const r=await planoDe({seed,team,parks:true});bp=r.plano;A=alturasDe(bp);armar();armarObjetos();cam.alcance=niebla.lejos;
 let best=null;for(let cz=0;cz<A.H;cz++)for(let cx=0;cx<A.W;cx++){if(A.lote[cz*A.W+cx]>=0)continue;const x=(cx+.5)*CELL,z=(cz+.5)*CELL,d=Math.hypot(x-A.W*CELL/2,z-A.H*CELL/2);if(!best||d<best.d)best={x,z,d};}
 Object.assign(cam,{x:best.x,z:best.z,yaw:0});ponerNiebla();
 // (una cámara desde la URL —el informe del cubo abre así cada punto—: x, z, rumbo en grados en el plano x-z —0: hacia +x, 90: hacia +z— y piso: 0 la calle, 1…8, 9 el dron)
 {const q=route.query;if(q.x!=null&&q.z!=null){cam.x=+q.x;cam.z=+q.z;}if(q.rumbo!=null){const b=+q.rumbo*Math.PI/180;cam.yaw=Math.atan2(-Math.cos(b),-Math.sin(b));}if(q.piso!=null)piso.value=Math.max(0,Math.min(PISOS_MAX+DRONES.length,+q.piso));
  /* (y la vista, sobre la lámpara) */if(q.x!=null){controls.target.set(cam.x,0,cam.z);vista3d.position.set(cam.x-70,110,cam.z+100);controls.update();}}estado.value='';medir();calcular();bucle();ro=new ResizeObserver(medir);ro.observe(host.value);
 if(import.meta.env.DEV)window.__mesa={objCifras,cam,cifras,calcular,piso,inclinacion,verVerdad,entrar,salir,todas,alternar,dentro};});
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
   <label>Altura de la lámpara <b>{{ dentro?'adentro, piso '+dentro.nivel:piso===0?'en la calle':piso>PISOS_MAX?'dron a '+cam.ojo+' m':'desde el piso '+piso }}</b> ({{ cam.ojo.toFixed(1) }} m)<input type="range" min="0" :max="PISOS_MAX+DRONES.length" step="1" v-model.number="piso"></label>
   <label>Inclinación <b>{{ inclinacion }}°</b><template v-if="cifras.picada"> · el cuadro ve lo de atrás: el cálculo mira alrededor</template><template v-else-if="cifras.margenReal>cam.margen+2"> · el cuadro abre de lado: margen {{ cifras.margenReal }}°</template><input type="range" min="-85" max="15" step="1" v-model.number="inclinacion"></label>
   <ul class="leyenda">
    <li><i class="sw ve"></i><b>{{ cifras.ve }}</b> que ve el usuario</li>
    <li><i class="sw mg"></i><b>{{ cifras.margen }}</b> sólo por el margen</li>
    <li><i class="sw no"></i><b>{{ cifras.total-cifras.ve-cifras.margen }}</b> no se dibujan (punticos)</li>
   </ul>
   <div v-if="dentro" class="dentro"><b>Adentro del lote {{ dentro.lote }}, piso {{ dentro.nivel }}</b> · {{ nAbiertas }} de {{ nVentanas }} ventanas abiertas
    <div class="botones"><button @click="todas(true)">Abrir todas</button><button @click="todas(false)">Cerrar todas</button><button @click="salir()">Salir de la caja</button></div>
    <small>Clic en una ventana: abrirla o cerrarla. Clic en su planta: correr la lámpara. La altura elige el piso.</small></div>
   <p v-else class="sub">Clic en una cajita: la lámpara entra a ese edificio. <a class="enlace" :href="`/cuartos?ciudad=${seed}&jugadores=${team}`">La caja por dentro: los cuartos que se ven →</a></p>
   <label class="chk"><input type="checkbox" v-model="niebla.ver" @change="ponerNiebla()"> Niebla: anillos en la mesa y en la vista de la cámara</label>
   <label>Niebla desde <b>{{ niebla.cerca }} m</b> hasta <b>{{ niebla.lejos }} m</b> · menos polígonos, de a poco, en {{ pasosNiebla().map(Math.round).join(' · ') }} m · más allá, nada<input type="range" min="10" max="400" step="5" v-model.number="niebla.cerca"><input type="range" min="60" max="900" step="10" v-model.number="niebla.lejos"></label>
   <label class="chk"><input type="checkbox" v-model="verOjo"> Lo que ve la cámara (abajo a la izquierda)</label>
   <label class="chk"><input type="checkbox" v-model="verVerdad"> Comparar con la verdad (líneas cada 0,05°)</label>
   <ul v-if="verVerdad" class="leyenda">
    <li><i class="sw vd"></i><b>{{ cifras.verdad }}</b> se ven de verdad (apertura + margen)</li>
    <li><i class="sw fa"></i><b>{{ cifras.faltan }}</b> faltan: se ven y no se dibujarían</li>
    <li><i class="sw so"></i><b>{{ cifras.sobran }}</b> sobran: se dibujan sin verse</li>
   </ul>
   <label class="chk"><input type="checkbox" v-model="andando"> Carros y gente andando</label>
   <table class="objs"><thead><tr><th></th><th>dibuja</th><th>ve</th><th>faltan</th><th>sobran</th></tr></thead><tbody>
    <tr v-for="(t,g) in GRUPOS" :key="g"><td>{{ t }} <small>({{ objCifras[g].n }})</small><small v-if="g==='arboles'&&objCifras[g].livianas"> · {{ objCifras[g].livianas }} livianas</small></td><td>{{ objCifras[g].dib }}</td><td>{{ objCifras[g].ve }}</td><td :class="{mal:objCifras[g].faltan}">{{ objCifras[g].faltan }}</td><td>{{ objCifras[g].sobran }}</td></tr></tbody></table>
   <p class="pie">Se dibuja el {{ cifras.total?Math.round(100*(cifras.ve+cifras.margen)/cifras.total):0 }} % · cálculo {{ cifras.ms.toFixed(1) }} ms</p>
  </aside>
  <canvas ref="mini" class="mini" aria-label="El minimapa: la linterna en 2D"></canvas>
  <div v-show="verOjo" class="ojo-marco" :style="{width:ojoMarco.w+'px',height:ojoMarco.h+'px'}"><span>Lo que ve la cámara</span></div>
 </div>
</template>

<style scoped>
.mesa{position:fixed;inset:0;background:#2a2622;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
.lienzo{position:absolute;inset:0}
.panel{position:absolute;top:16px;left:16px;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 230px);overflow:auto;padding:14px 16px;border-radius:14px;background:rgba(20,24,29,.88);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}.sub{margin:0 0 10px;color:#a9a294;font-size:13px}.estado{color:#ffd27a}
.giro{display:flex;align-items:center;gap:8px;margin:6px 0 4px;font-size:13px;color:#cfc8b8}.giro button{width:34px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-size:16px;cursor:pointer}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}label b{color:#fff}input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.leyenda{list-style:none;padding:0;margin:12px 0 6px;display:grid;gap:6px;font-size:13px}.leyenda li{display:flex;gap:8px;align-items:center}
.sw{width:14px;height:14px;border-radius:4px;flex:none}.sw.ve{background:#f0b446}.sw.mg{background:#6fa3e0}.sw.no{border:2px dotted #8d96a3}
.pie{margin:6px 0 0;color:#8e887c;font-size:12px}
.objs{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}.objs th{font-weight:600;color:#a9a294;text-align:right;padding:2px 4px}.objs th:first-child{text-align:left}.objs td{text-align:right;padding:2px 4px;border-top:1px solid rgba(255,255,255,.06)}.objs td:first-child{text-align:left}.objs td.mal{color:#ff5a5a;font-weight:700}.objs small{color:#8e887c}
.dentro{margin:10px 0;padding:10px;border-radius:10px;background:rgba(127,209,168,.12);font-size:13px}.dentro small{display:block;margin-top:6px;color:#a9a294}.botones{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.botones button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:4px 9px;font:600 12px system-ui;cursor:pointer}
.chk{display:flex;gap:8px;align-items:center}.chk input{accent-color:#ffb547}.sw.vd{background:linear-gradient(90deg,#f0b446 50%,#6fa3e0 50%)}.sw.fa{background:#ff3b3b}.sw.so{border:2px solid #ff8a3d}
.ojo-marco{position:absolute;left:16px;bottom:16px;border-radius:6px;box-shadow:0 0 0 2px rgba(255,210,122,.6),0 8px 24px rgba(0,0,0,.5);pointer-events:none}.ojo-marco span{position:absolute;left:8px;top:6px;font:600 11px system-ui;color:#ffe2a6;text-shadow:0 1px 2px #000}
.enlace{color:#ffd27a}.mini{position:absolute;right:16px;bottom:16px;width:min(300px,40vw);height:min(220px,30vw);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.5);background:#14171b}
</style>
