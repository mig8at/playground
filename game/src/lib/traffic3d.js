/* Tráfico de /demo: carros, taxis, patrullas y buses (sin motos desde 2026-11-26). Es decorado (el motor no los conoce), pero respeta la ciudad:
   - las avenidas (dos casillas) tienen un carril por sentido y se maneja por la derecha;
   - las calles de una casilla son de doble vía: un carril por sentido, corrido a la derecha del centro;
   - en los cruces se sigue derecho o se dobla, siempre hacia un carril de su mano;
   - frenan ante el vehículo de adelante, la gente y el jugador (y prenden las luces de freno).
   Cada vehículo recorre su casilla por una curva (de borde de entrada a borde de salida), así los giros son suaves.
   El manejo (2026-10-18, Miguel: «que giren orgánicamente, que paren en los semáforos»; engine/transito.js, TRANSITO,
   probado en el 2D por validar-transito y en el 3D por validar-transito3d):
   - semáforos de verdad en los cruces con avenida (los del equipamiento): un ciclo para toda la ciudad, el eje este–oeste
     y después el norte–sur; con rojo se para en la línea de pare (antes de la cebra) y con amarillo decide: para si
     puede, sigue si alcanza a cruzar; las luces de cada semáforo se prenden con su eje;
   - se frena con tiempo: para una curva (a la velocidad que da TRANSITO.lateral de costado), para un cruce sin
     semáforo (TRANSITO.ceda) y para el rojo, con la frenada cómoda; la máxima, sólo para un susto;
   - la sombra, sólo de los de cerca (SOMBRA m del jugador): de lejos no se nota y cada uno es una llamada más. */
import * as THREE from 'three';
import {CELL} from './world3d.js';
import {grillaCarriles,CARRIL} from '../engine/carriles3d.js';
import {luz,curva,amarillo,objetivo,paso,PISA} from '../engine/transito.js';
import {TRANSITO} from '../engine/medidas.js';
import {crucesCiudad} from '../engine/veredas.js';
import {adMaterials} from './ads3d.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {crearTrafico,CAJAS} from '../engine/trafico.js';
import {redMonte} from '../engine/monte.js';
import {geometriaAuto,materialVidrio,disenoDe,NIVELES,pixelesAuto,nivelAuto} from './autos3d.js';
import {MTLLoader} from 'three/addons/loaders/MTLLoader.js';

// Carros de Quaternius (CC0, public/models/carros, OBJ con colores en el .mtl): miden en metros y miran hacia +z,
// como los vehículos de acá. Se cargan una vez; si faltan, los carros quedan como antes (cajas).
const CAR_FILES={car:['NormalCar1','NormalCar2','SUV','SportsCar','SportsCar2'],taxi:['Taxi'],cop:['Cop']};
let carCache=null;
export function loadCars(){
 if(carCache)return carCache;const base='/models/carros/';
 carCache=Promise.all(Object.values(CAR_FILES).flat().map(n=>new MTLLoader().setPath(base).loadAsync(n+'.mtl')
  .then(m=>{m.preload();return new OBJLoader().setMaterials(m).setPath(base).loadAsync(n+'.obj');}).then(o=>[n,o]).catch(()=>null)))
  .then(list=>Object.fromEntries(list.filter(Boolean)));
 return carCache;
}
// Los materiales del modelo pasan a los de acá: faros y luces traseras se encienden de noche (y al frenar), las
// ventanas son vidrio, la sirena de la patrulla destella; el resto, con su color y el mismo acabado que la ciudad.
const converted=new Map();
const asStandard=m=>{if(!converted.has(m.uuid))converted.set(m.uuid,new THREE.MeshStandardMaterial({color:m.color,roughness:.45,metalness:.25}));return converted.get(m.uuid);};

const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function hash(x,y,s=0){let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,1274126177);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;}

const CAR_COLORS=['#c9ccd1','#1f2326','#f2f2ef','#8a1e1e','#24477a','#6f7478','#3e6b48','#b8a68a','#5a2d5e'];
const BUS_COLORS=['#1f5fa8','#3e8f4f','#b5372f','#e07b1a'];

// ---------- Modelos (miran hacia +z) ----------
let shared=null;
function sharedParts(){
 if(shared)return shared;
 const c=document.createElement('canvas');c.width=128;c.height=256;const g=c.getContext('2d');
 const gr=g.createLinearGradient(0,256,0,0);gr.addColorStop(0,'rgba(255,236,190,.32)');gr.addColorStop(1,'rgba(255,236,190,0)');g.fillStyle=gr;
 g.beginPath();g.moveTo(52,256);g.lineTo(76,256);g.lineTo(128,0);g.lineTo(0,0);g.closePath();g.fill();
 const cone=new THREE.CanvasTexture(c);cone.colorSpace=THREE.SRGBColorSpace;
 // Flecha de sentido pintada en el piso (blanca, sobre transparente; apunta hacia +y del canvas = hacia adelante).
 const ac=document.createElement('canvas');ac.width=64;ac.height=160;const ag=ac.getContext('2d');ag.fillStyle='rgba(245,245,238,.92)';
 ag.beginPath();ag.moveTo(32,0);ag.lineTo(62,52);ag.lineTo(42,52);ag.lineTo(42,160);ag.lineTo(22,160);ag.lineTo(22,52);ag.lineTo(2,52);ag.closePath();ag.fill();
 const arrow=new THREE.CanvasTexture(ac);arrow.colorSpace=THREE.SRGBColorSpace;arrow.anisotropy=8;
 shared={
  arrow:new THREE.MeshStandardMaterial({map:arrow,transparent:true,depthWrite:false,roughness:.8,polygonOffset:true,polygonOffsetFactor:-2}),
  glass:new THREE.MeshStandardMaterial({color:'#1b2730',roughness:.12,metalness:.6}),
  tire:new THREE.MeshStandardMaterial({color:'#1a1b1d',roughness:.9}),
  dark:new THREE.MeshStandardMaterial({color:'#2a2d30',roughness:.7}),
  head:new THREE.MeshStandardMaterial({color:'#fffaf0',emissive:'#fff3d6',emissiveIntensity:.2}),
  sign:new THREE.MeshStandardMaterial({color:'#fff6c8',emissive:'#ffd36b',emissiveIntensity:.3}),
  cone:new THREE.MeshBasicMaterial({map:cone,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),
  siren:new THREE.MeshStandardMaterial({color:'#2a57d6',emissive:'#3f6fff',emissiveIntensity:.2}),
  paint:new Map(),
  geo:{
   wheel:new THREE.CylinderGeometry(.32,.32,.24,14).rotateZ(Math.PI/2),busWheel:new THREE.CylinderGeometry(.5,.5,.3,14).rotateZ(Math.PI/2),
   motoWheel:new THREE.CylinderGeometry(.3,.3,.1,14).rotateZ(Math.PI/2),arrow:new THREE.PlaneGeometry(.75,1.9).rotateX(-Math.PI/2),lamp:new THREE.BoxGeometry(.4,.13,.05),
   cone:new THREE.PlaneGeometry(3.4,7.5).rotateX(-Math.PI/2),smallCone:new THREE.PlaneGeometry(1.8,5).rotateX(-Math.PI/2),
  },
 };
 return shared;
}
const paint=c=>{const P=sharedParts().paint;if(!P.has(c))P.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.35,metalness:.35}));return P.get(c);};

function box(w,h,d,m,x,y,z){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.userData.own=true;return o;}
function shared3(g,m,x,y,z){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;return o;}

// También lo usa la comisaría para sus patrullas estacionadas.
export function buildVehicle(type,r,models=null){return build(type,r,models);}
function build(type,r,models=null){
 const P=sharedParts(),G=new THREE.Group(),tail=new THREE.MeshStandardMaterial({color:'#7a1010',emissive:'#ff2a1a',emissiveIntensity:.15});
 // Carros, taxis y patrullas de modelo, si están cargados.
 const names=CAR_FILES[type],name=names?.[Math.floor(r()*names.length)];
 if(models&&name&&models[name]){
  const obj=models[name].clone(true),recolor=type==='car'&&!name.startsWith('Sports')?paint(CAR_COLORS[Math.floor(r()*CAR_COLORS.length)]):null;
  obj.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;
   const swap=m=>m.name==='Headlights'||m.name==='WhiteLights'?P.head:m.name==='TailLights'?tail:m.name==='Windows'?P.glass:m.name==='BlueLights'?P.siren:recolor&&!['Black','Grey'].includes(m.name)?recolor:asStandard(m);
   o.material=Array.isArray(o.material)?o.material.map(swap):swap(o.material);});
  G.add(obj);const b=new THREE.Box3().setFromObject(obj),len=b.max.z-b.min.z,wid=b.max.x-b.min.x;
  const cone=shared3(P.geo.cone,P.cone,0,.04,len/2+3.6);cone.castShadow=false;cone.visible=false;G.add(cone);
  return {group:G,len,wid,vmax:type==='cop'?8+r()*2:name.startsWith('Sports')?9+r()*2:7.5+r()*2.5,tail,cone};
 }
 const lamps=(len,y,xs)=>{for(const x of xs){G.add(shared3(P.geo.lamp,P.head,x,y,len/2+.01));G.add(shared3(P.geo.lamp,tail,x,y+.03,-len/2-.01));}};
 let len,wid,vmax,cone;
 if(type==='car'||type==='taxi'){
  const body=paint(type==='taxi'?'#f6c90e':CAR_COLORS[Math.floor(r()*CAR_COLORS.length)]);len=4.2;wid=1.76;vmax=7.5+r()*2.5;
  G.add(box(1.76,.62,4.2,body,0,.62,0),box(1.56,.5,2.1,P.glass,0,1.18,-.15),box(1.6,.07,1.9,body,0,1.46,-.15),box(1.7,.12,.3,P.dark,0,.4,2.12),box(1.7,.12,.3,P.dark,0,.4,-2.12));
  for(const [x,z] of [[.82,1.32],[-.82,1.32],[.82,-1.32],[-.82,-1.32]])G.add(shared3(P.geo.wheel,P.tire,x,.32,z));
  if(type==='taxi')G.add(box(.62,.2,.26,P.sign,0,1.6,-.3));
  lamps(len,.74,[.55,-.55]);cone=shared3(P.geo.cone,P.cone,0,.04,len/2+3.6);
 }else if(type==='bus'){
  const body=paint(BUS_COLORS[Math.floor(r()*BUS_COLORS.length)]),ads=adMaterials(),ad=ads[Math.floor(r()*ads.length)];len=8.5;wid=2.45;vmax=5.5+r()*1.2;
  G.add(box(2.45,2.6,8.5,body,0,1.65,0),box(2.48,.95,7.5,P.glass,0,2.28,-.15),box(2.25,1.35,.06,P.glass,0,2.05,4.26),box(1.6,.26,.07,P.sign,0,2.82,4.27),box(2.47,.1,8.52,P.dark,0,.4,0));
  for(const s of [1,-1]){const p=new THREE.Mesh(new THREE.PlaneGeometry(4.4,1.05),ad);p.userData.own=true;p.position.set(s*1.237,1.2,-.5);p.rotation.y=s*Math.PI/2;G.add(p);}
  for(const [x,z] of [[1.1,2.7],[-1.1,2.7],[1.1,-2.6],[-1.1,-2.6]])G.add(shared3(P.geo.busWheel,P.tire,x,.5,z));
  lamps(len,.8,[.85,-.85]);cone=shared3(P.geo.cone,P.cone,0,.04,len/2+3.6);cone.scale.set(1.2,1,1);
 }else{ // moto
  const body=paint(CAR_COLORS[Math.floor(r()*CAR_COLORS.length)]),jacket=paint(['#2b3a55','#1f2326','#7a1f1f','#3e6b48','#c96f1a'][Math.floor(r()*5)]);len=2;wid=.8;vmax=8.5+r()*2.5;
  G.add(shared3(P.geo.motoWheel,P.tire,0,.3,.68),shared3(P.geo.motoWheel,P.tire,0,.3,-.68),box(.32,.36,1.15,body,0,.62,0),box(.3,.12,.6,P.dark,0,.86,-.22));
  const torso=box(.42,.56,.3,jacket,0,1.2,-.12);torso.rotation.x=.3;G.add(torso);
  const helmet=new THREE.Mesh(new THREE.SphereGeometry(.17,12,10),paint(['#f2f2ef','#1f2326','#c2412d','#e0b23c'][Math.floor(r()*4)]));helmet.userData.own=true;helmet.position.set(0,1.62,.02);helmet.castShadow=true;G.add(helmet);
  G.add(box(.1,.1,.55,jacket,.22,1.22,.2),box(.1,.1,.55,jacket,-.22,1.22,.2),box(.12,.45,.14,paint('#2b3a55'),.15,.8,.05),box(.12,.45,.14,paint('#2b3a55'),-.15,.8,.05));
  G.add(shared3(P.geo.lamp,P.head,0,.86,.6));G.add(shared3(P.geo.lamp,tail,0,.82,-.6));cone=shared3(P.geo.smallCone,P.cone,0,.04,len/2+2.5);
 }
 cone.castShadow=false;cone.visible=false;G.add(cone);
 return {group:G,len,wid,vmax,tail,cone};
}

// EL TRÁFICO DEL JUEGO, EN CAJAS (2026-11-26, Miguel: «carros en toda la ciudad… por ahora sólo cajas, saca los que tienen hartos polígonos,
// para validar el giro, que no se choquen»): la simulación es la del motor —engine/trafico.js, la misma de la mesa del tráfico (/trafico)
// y de harness/pruebas/validar-flota.mjs— y acá sólo se dibuja: una malla instanciada por tipo, cada vehículo una caja de su medida y su
// color, que se pone rojiza al frenar; los semáforos, con la luz de su eje. Cada vehículo lleva un `group` liviano ({visible, position})
// para lo de siempre de DemoView: ocultar los que no se ven (ocultarMoviles), y el minimapa.
export const TRAFICO={cantidad:null,porCasillas:10};// (10: unos 60 en la ciudad 1 —con 100 la red se congestiona y bajan a menos de 5 km/h; con 60, ~9—, validar-flota 2026-11-26)// (cuántos: TRAFICO.cantidad, o uno cada porCasillas casillas de calle)
// (vacia —2026-12-03, Miguel: «esos carros… en la primera versión van a estar en el concesionario»—: la calle sin vehículos —ni carros, ni
// buses de línea, ni los vecinos del monte—; lo que el juego le pregunta al tráfico —choques, el dron— sigue contestando, con nada)
export function createTraffic(world,{seed=1,density=1,models=null,plan=null,cantidad=null,vacia=false}={}){
 const S=CELL,group=new THREE.Group();group.name='trafico';
 const rr=rng(seed*53+11),colorDe=tipo=>tipo==='taxi'?'#f6c90e':tipo==='cop'?'#2a57d6':tipo==='bus'?BUS_COLORS[Math.floor(rr()*BUS_COLORS.length)]:CAR_COLORS[Math.floor(rr()*CAR_COLORS.length)];
 const calles=(()=>{let n=0;const {W,H,road}=world.roads;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(road(x,y))n++;return n;})();
 // (el monte —engine/monte.js, 2026-11-26—: las salidas del mundo con los paseos de la ciudad, y los circuitos de los vecinos que viven allá)
 const RM=plan&&!vacia?redMonte(plan):null;
 // (LOS AUTOS DE LA MESA —lib/autos3d.js, 2026-11-26, Miguel: «llévalos a la ciudad»—: cada vehículo del tráfico es uno de sus diseños, con
 // las medidas de ese diseño —el tráfico mueve la caja que va a dibujar—: el carro, uno de los cinco del concesionario; el taxi, la patrulla y
 // el bus, los suyos)
 const CARROS_TRAFICO=[['sedan',.3],['compacto',.25],['camioneta',.2],['pickup',.15],['deportivo',.1]];
 const hacer=(tipo,r)=>{let id=tipo==='taxi'?'taxi':tipo==='cop'?'patrulla':tipo==='bus'?'bus':null;if(!id){let p=r();id=CARROS_TRAFICO.find(([,w])=>(p-=w)<=0)?.[0]||'sedan';}
  const d=disenoDe(id),c=CAJAS[tipo]||CAJAS.car;return {len:d.len,wid:d.wid,alto:d.alto,vmax:c.vmax[0]+r()*(c.vmax[1]-c.vmax[0]),diseno:id};};
 const T=crearTrafico({...world.roads,exits:vacia?[]:RM?RM.salidas:world.roads.exits,circuitos:RM?.circuitos||[],largoMonte:RM?.largo||0},{hacer,seed,density,plan,S,conLineas:!vacia,cantidad:vacia?0:cantidad??TRAFICO.cantidad??Math.max(8,Math.round(calles/TRAFICO.porCasillas*density))});
 // Las luces de los semáforos del equipamiento: tres por semáforo (rojo, ámbar, verde), en una malla instanciada por eje y
 // color (seis llamadas en total); cada cuadro se prende la de su eje. Un brazo N o S regula a los que vienen por el eje
 // norte–sur ('v'); E u O, el este–oeste ('h'). Mira a su brazo (contrato3d BRAZO): el frente (+z) girado por ry.
 const BRAZO={N:Math.PI,S:0,E:Math.PI/2,W:-Math.PI/2},COLOR={rojo:'#ff3b2f',amarillo:'#ffb21f',verde:'#3dff7a'},ALTO={rojo:3.15,amarillo:2.9,verde:2.65};
 const luces={};{const sem=(plan?.equipamiento||[]).filter(e=>e.tipo==='semaforo'&&BRAZO[e.brazo]!=null),geo=new THREE.CircleGeometry(.085,14),m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e3=new THREE.Euler();
  for(const eje of ['h','v'])for(const c of ['rojo','amarillo','verde']){const L=sem.filter(e=>(e.brazo==='N'||e.brazo==='S'?'v':'h')===eje);if(!L.length)continue;
   const mat=new THREE.MeshBasicMaterial({color:COLOR[c],transparent:true,opacity:.12}),M=new THREE.InstancedMesh(geo,mat,L.length);M.userData.own=true;M.castShadow=false;M.frustumCulled=false;
   L.forEach((e,i)=>{const ry=BRAZO[e.brazo],y0=world.groundAt?.(e.x,e.z)??.15;e3.set(0,ry,0);q.setFromEuler(e3);const px=e.x+Math.sin(ry)*.275,pz=e.z+Math.cos(ry)*.275;m4.compose(new THREE.Vector3(px,y0+ALTO[c]+.09,pz),q,new THREE.Vector3(1,1,1));M.setMatrixAt(i,m4);});
   group.add(M);(luces[eje]||(luces[eje]={}))[c]=mat;}}

 // (las cajas: una malla por tipo; el color de cada uno, y rojizo al frenar)
 const mallas=new Map(),_o=new THREE.Object3D(),_c=new THREE.Color(),FRENO=new THREE.Color('#ff2a1a');
 // LOS PARADEROS (engine/lineas.js, 2026-11-26): un poste con su cartel del color de la línea, en el andén de cada uno; y cada bus, del color
 // de su línea —así se sabe adónde va antes de subirse—.
 {const Ps=T.paraderos.filter(p=>p.linea>=0);if(Ps.length){const gp=new THREE.CylinderGeometry(.05,.05,2.5,8);gp.translate(0,1.25,0);const gc=new THREE.BoxGeometry(.7,.5,.06);gc.translate(0,2.3,0);
   const postes=new THREE.InstancedMesh(gp,new THREE.MeshStandardMaterial({color:'#3a3f45',roughness:.6}),Ps.length),carteles=new THREE.InstancedMesh(gc,new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.5}),Ps.length),o=new THREE.Object3D(),c=new THREE.Color();
   Ps.forEach((p,i)=>{o.position.set(p.anden.x,world.groundAt?.(p.anden.x,p.anden.z)??.15,p.anden.z);o.rotation.set(0,Math.atan2(p.d[0],p.d[1]),0);o.updateMatrix();postes.setMatrixAt(i,o.matrix);carteles.setMatrixAt(i,o.matrix);carteles.setColorAt(i,c.set(T.lineas[p.linea].color));});
   for(const m of [postes,carteles]){m.userData.own=true;m.castShadow=true;m.name='paraderos';group.add(m);}}}
 // LOS AUTOS, POR NIVEL DE DETALLE: por diseño y nivel, tres mallas instanciadas —la pintura (del color de cada uno, rojiza al frenar), lo fijo y
 // los vidrios (transparentes de cerca, empañados de lejos)—; en cada cuadro, cada vehículo va a la de su nivel, que da lo que mide en la
 // pantalla (autos3d nivelAuto, con margen para no titilar). Lo que la oclusión esconde no se pone. Las geometrías son las de autos3d (las
 // comparte con la mesa: no se liberan acá).
 for(const v of T.vehicles){v.color=new THREE.Color(v.linea?T.lineas[v.linea.k].color:colorDe(v.type));v.group={visible:true,position:{x:v.x,y:0,z:v.z}};v.nivel=1;}
 const porDiseno=new Map();for(const v of T.vehicles)porDiseno.set(v.diseno,(porDiseno.get(v.diseno)||0)+1);
 const matPintura=new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.42,metalness:.25}),matFijo=new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),matVid=materialVidrio();
 for(const [id,n] of porDiseno)for(let k=0;k<NIVELES;k++){const g=geometriaAuto(id,k),pin=new THREE.InstancedMesh(g.pintura,matPintura,n),fij=new THREE.InstancedMesh(g.fijo,matFijo,n),vid=new THREE.InstancedMesh(g.vidrio,matVid,n);
  vid.renderOrder=2;pin.setColorAt(0,new THREE.Color());for(const m of [pin,fij,vid]){m.castShadow=m!==vid&&k<3;m.receiveShadow=true;m.frustumCulled=false;m.count=0;m.name='trafico:'+id+':'+k;group.add(m);}mallas.set(id+':'+k,{pin,fij,vid});}
 let trisAutos=0;
 function update(dt,{player,people=[],vista=null}={}){
  T.update(dt,{player,people});
  for(const eje of ['h','v']){const L=T.luz(eje).luz;for(const c in luces[eje]||{})luces[eje][c].opacity=c===L?1:.12;}
  for(const M of mallas.values()){M.pin.count=0;M.fij.count=0;M.vid.count=0;}trisAutos=0;
  for(const v of T.vehicles){v.group.position.x=v.x;v.group.position.z=v.z;v.group.position.y=v.y||0;if(v.group.visible===false)continue;
   if(vista){const dd=Math.hypot(v.x-vista.pos.x,(v.y||0)+v.alto*.5-vista.pos.y,v.z-vista.pos.z);v.nivel=nivelAuto(pixelesAuto(v.alto,dd,vista.alto||720,vista.fov||72),v.nivel);}
   const M=mallas.get(v.diseno+':'+v.nivel);if(!M)continue;const i=M.pin.count;
   _o.position.set(v.x,v.y||0,v.z);_o.rotation.set(v.pitch||0,v.yaw,0,'YXZ');_o.updateMatrix();M.pin.setMatrixAt(i,_o.matrix);M.fij.setMatrixAt(i,_o.matrix);M.vid.setMatrixAt(i,_o.matrix);
   M.pin.setColorAt(i,v.frenando&&v.speed>.3?_c.copy(v.color).lerp(FRENO,.5):v.color);M.pin.count++;M.fij.count++;M.vid.count++;trisAutos+=geometriaAuto(v.diseno,v.nivel).tris;}
  for(const M of mallas.values()){const on=M.pin.count>0;M.pin.visible=M.fij.visible=on;M.vid.visible=on&&M.vid.geometry.attributes.position.count>0;/* (las vacías, apagadas: no cuestan una llamada, tampoco en las sombras) */if(on){M.pin.instanceMatrix.needsUpdate=true;M.fij.instanceMatrix.needsUpdate=true;M.vid.instanceMatrix.needsUpdate=true;M.pin.instanceColor.needsUpdate=true;}}}
 function setNight(on){}
 function dispose(){group.traverse(o=>{if(o.userData.own){o.geometry?.dispose();o.material?.dispose?.();}});matPintura.dispose();matFijo.dispose();matVid.dispose();}
 return {group,update,setNight,get trisAutos(){return trisAutos;},porNivel:()=>{const n=[0,0,0,0];for(const v of T.vehicles)if(v.group.visible!==false)n[v.nivel]++;return n;},lineas:T.lineas,paraderos:T.paraderos,blocks:T.blocks,pushOut:T.pushOut,sobre:T.sobre,alLado:T.alLado,positions:T.positions,dispose,vehicles:T.vehicles,motor:T,debug:{allows:T.allows,axis:T.axis,drive:T.open,segs:T.segs,owner:T.owner,semaforo:T.semaforo,get reloj(){return T.reloj;},luz:eje=>T.luz(eje).luz}};
}
