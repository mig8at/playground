<script setup>
// LA CAJA POR DENTRO (2026-11-24, Miguel: «algo parecido a la mesa, pero haciendo la oclusión hacia los interiores de una casa; en este caso,
// los interiores de una caja: una caja, y que la iluminación orbite alrededor de la caja y ver cómo se activa lo que está adentro. Si choca
// contra una pared, muestra la pared; si no, no va a mostrar lo de atrás… hagámoslo en la mesa primero, hacemos las pruebas y después en el
// juego»). Un edificio del plano, sin techo, en el piso elegido: cada cuarto, tramo de pasillo y el núcleo es una celda con su piso, sus
// paredes —por dentro: cada celda tiene las suyas— y sus muebles. La lámpara —la cámara del juego— orbita alrededor de la caja mirando a su
// centro, o se para adentro (clic en un cuarto) y gira. El cálculo es engine/cuartos-visibles.js (por portales: puertas abiertas, ventanas
// abiertas): las celdas que se ven, sólidas y cálidas, con la luz que les entra por cada hueco pintada en su piso; las demás, en punticos.
// La verdad —verdadCuartos, una línea cada 0,05°— marca lo que faltaría en rojo. Abajo a la izquierda, lo que vería la cámara: sólo lo que
// se dibuja, más el cascarón de afuera. /cuartos?ciudad=1&jugadores=3&lote=…&piso=0.
import {ref,reactive,onMounted,onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {planoDe} from '../lib/mapasGuardados.js';
import {celdasDePiso,huecosDePiso,cuartosVisibles,verdadCuartos,celdaDe} from '../engine/cuartos-visibles.js';
import {verdadEnCono} from '../engine/verdad-visibles.js';
import {VISIBLES_CALLE} from '../engine/visibles.js';

const route=useRoute(),seed=Math.max(1,Number(route.query.ciudad)||1),team=Math.max(2,Number(route.query.jugadores)||3);
const host=ref(null),estado=ref('Armando la caja…');
const ALTO=2.7,OJO=1.65,GRUESO=.1,VENTANA=[.9,2.4],PUERTA=2.2;
const cam=reactive({x:0,z:0,yaw:0,fov:72,aspect:16/9,margen:VISIBLES_CALLE.margen});
const modo=ref('orbita'),velocidad=ref(14),radio=ref(8),nivel=ref(0),ventanas=ref('todas'),puertasModo=ref('plano'),verVerdad=ref(true),verOjo=ref(true),verLuz=ref(true);
const cifras=reactive({ve:0,total:0,ms:0,verdad:0,faltan:0,sobran:0,lote:null,pisos:1,abiertas:0,nv:0});
let renderer,scene,vista3d,controls,ojo,bp,L=null,lotes=[],caja=null,luz=null,marca=null,frame=0,ro=null,ang=0,abiertas=new Set(),puertasSet=null,celdas=[],huecos=[],grupos=[],ventanasMalla=[];
const ojoMarco=ref({w:0,h:0}),AYUDA=1;

const M={piso:new THREE.MeshStandardMaterial({color:'#f0b446',roughness:.8}),pared:new THREE.MeshStandardMaterial({color:'#f6deae',roughness:.85}),mueble:new THREE.MeshStandardMaterial({color:'#b5764a',roughness:.7}),
 cascaron:new THREE.MeshStandardMaterial({color:'#8a8478',roughness:.9,transparent:true,opacity:.35,depthWrite:false}),vidrio:new THREE.MeshStandardMaterial({color:'#7fb4e8',roughness:.2,transparent:true,opacity:.55}),
 hoja:new THREE.MeshStandardMaterial({color:'#6b4a2f',roughness:.7}),oculto:new THREE.LineDashedMaterial({color:'#8d96a3',dashSize:.25,gapSize:.35,transparent:true,opacity:.7}),
 falta:new THREE.MeshStandardMaterial({color:'#ff3b3b',emissive:'#5a0000'}),sobra:new THREE.LineBasicMaterial({color:'#ff8a3d'}),luz:new THREE.MeshBasicMaterial({color:'#fff1b0',transparent:true,opacity:.42,depthWrite:false,side:THREE.DoubleSide})};
const caja3=(x0,y0,z0,x1,y1,z1,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(Math.max(.01,x1-x0),Math.max(.01,y1-y0),Math.max(.01,z1-z0)),mat);m.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);m.castShadow=m.receiveShadow=true;return m;};

// (los tramos de un borde de celda: [t0, t1] a lo largo del borde, partidos donde empieza o termina otra celda o una abertura)
function armarCaja(){if(caja){scene.remove(caja);caja.traverse(o=>o.geometry?.dispose());}caja=new THREE.Group();grupos=[];ventanasMalla=[];
 const lv=L.levels[nivel.value];celdas=celdasDePiso(L,nivel.value);
 const abs=[...(lv.doors||[]).map((d,i)=>({s:d,tipo:'puerta',i})),...(lv.windows||[]).map((w,i)=>({s:w,tipo:'ventana',i}))];
 const abiertos=huecosDePiso(L,nivel.value,{abiertas:new Set(),puertas:new Set(),celdas}).filter(h=>h.tipo==='abierto');
 for(const c of celdas){const g=new THREE.Group(),solido=new THREE.Group(),lineas=new THREE.Group();g.add(solido,lineas);g.userData.celda=c.i;
  const fl=caja3(c.x0+.02,0,c.z0+.02,c.x1-.02,.06,c.z1-.02,M.piso);fl.userData.celda=c.i;solido.add(fl);
  // (sus cuatro bordes, cada uno con su pared por dentro, corrida medio grueso hacia el centro de la celda)
  const bordes=[{h:true,at:c.z0,a0:c.x0,a1:c.x1,n:1},{h:true,at:c.z1,a0:c.x0,a1:c.x1,n:-1},{h:false,at:c.x0,a0:c.z0,a1:c.z1,n:1},{h:false,at:c.x1,a0:c.z0,a1:c.z1,n:-1}];
  for(const b of bordes){const cortes=new Set([b.a0,b.a1]);const sobre=s=>b.h?Math.abs(s.y0-b.at)<.05&&Math.abs(s.y1-b.at)<.05:Math.abs(s.x0-b.at)<.05&&Math.abs(s.x1-b.at)<.05;
   const tramo=s=>b.h?[Math.min(s.x0,s.x1),Math.max(s.x0,s.x1)]:[Math.min(s.y0,s.y1),Math.max(s.y0,s.y1)];
   const aqui=abs.filter(a=>sobre(a.s)).map(a=>({...a,t:tramo(a.s)})).filter(a=>a.t[1]>b.a0&&a.t[0]<b.a1);
   const libres=abiertos.filter(h=>(h.a===c.i||h.b===c.i)&&(b.h?Math.abs(h.z0-b.at)<.05&&Math.abs(h.z1-b.at)<.05:Math.abs(h.x0-b.at)<.05&&Math.abs(h.x1-b.at)<.05)).map(h=>b.h?[Math.min(h.x0,h.x1),Math.max(h.x0,h.x1)]:[Math.min(h.z0,h.z1),Math.max(h.z0,h.z1)]);
   for(const a of aqui){cortes.add(Math.max(b.a0,a.t[0]));cortes.add(Math.min(b.a1,a.t[1]));}for(const t of libres){cortes.add(Math.max(b.a0,t[0]));cortes.add(Math.min(b.a1,t[1]));}
   for(const o of celdas){if(o===c)continue;for(const v of b.h?[o.x0,o.x1]:[o.z0,o.z1])if(v>b.a0&&v<b.a1)cortes.add(v);}
   const ts=[...cortes].sort((p,q)=>p-q);
   for(let k=0;k+1<ts.length;k++){const t0=ts[k],t1=ts[k+1];if(t1-t0<.01)continue;const tm=(t0+t1)/2;if(libres.some(t=>tm>t[0]&&tm<t[1]))continue;
    const a=aqui.find(q=>tm>q.t[0]&&tm<q.t[1]);const off=b.at+b.n*GRUESO/2,afuera=b.h?celdaDe(L,celdas,tm,b.at-b.n*.15):celdaDe(L,celdas,b.at-b.n*.15,tm);
    const tira=(y0,y1,mat,dest,extra=0)=>{const p=b.h?caja3(t0,y0,off-GRUESO/2-extra,t1,y1,off+GRUESO/2+extra,mat):caja3(off-GRUESO/2-extra,y0,t0,off+GRUESO/2+extra,y1,t1,mat);dest.add(p);return p;};
    const tramos=!a?[[0,ALTO]]:a.tipo==='puerta'?[[PUERTA,ALTO]]:[[0,VENTANA[0]],[VENTANA[1],ALTO]];
    for(const [y0,y1] of tramos)tira(y0,y1,M.pared,solido);
    // (el paño cerrado de una ventana, o la hoja cerrada de una puerta: del lado de esta celda)
    if(a?.tipo==='ventana'&&!abiertas.has(a.i)){const v=tira(VENTANA[0],VENTANA[1],M.vidrio,solido);v.userData.ventana=a.i;ventanasMalla.push(v);}
    if(a?.tipo==='ventana'&&abiertas.has(a.i)){const v=tira(VENTANA[0],VENTANA[1],new THREE.MeshBasicMaterial({visible:false}),solido);v.userData.ventana=a.i;ventanasMalla.push(v);}
    if(a?.tipo==='puerta'&&!(puertasSet?puertasSet.has(a.i):(!a.s.hoja||a.s.abierta)))tira(0,PUERTA,M.hoja,solido);
    // (el cascarón de afuera: la cara de la calle, siempre —es la caja de la ciudad—)
    if(afuera===-1){const cerrada=a?.tipo==='ventana'?!abiertas.has(a.i):a?.tipo==='puerta'?!(puertasSet?puertasSet.has(a.i):(!a.s.hoja||a.s.abierta)):false;
     if(cerrada){const [y0,y1]=a.tipo==='ventana'?VENTANA:[0,PUERTA],mat=a.tipo==='ventana'?M.vidrio:M.hoja,p=b.h?caja3(t0,y0,b.at-b.n*GRUESO*1.5,t1,y1,b.at-b.n*GRUESO*.5,mat):caja3(b.at-b.n*GRUESO*1.5,y0,t0,b.at-b.n*GRUESO*.5,y1,t1,mat);caja.add(p);if(a.tipo==='ventana'){p.userData.ventana=a.i;ventanasMalla.push(p);}}}
    if(afuera===-1)for(const [y0,y1] of tramos){const p=b.h?caja3(t0,y0,b.at-b.n*GRUESO*1.5,t1,y1,b.at-b.n*GRUESO*.5,M.cascaron):caja3(b.at-b.n*GRUESO*1.5,y0,t0,b.at-b.n*GRUESO*.5,y1,t1,M.cascaron);p.castShadow=false;caja.add(p);}}}
  // (los muebles de la celda: cajas a su medida)
  for(const f of lv.furniture||[]){if(celdaDe(L,celdas,f.x,f.y)!==c.i)continue;const w=Math.max(.2,f.w),d=Math.max(.2,f.h),alto=/planta|lampara|estante|biblioteca|nevera|armario|closet/.test(f.kind)?1.6:.75;solido.add(caja3(f.x-w/2,.06,f.y-d/2,f.x+w/2,alto,f.y+d/2,M.mueble));}
  // (los punticos: las aristas de todo lo sólido, punteadas, para cuando la celda no se dibuja)
  solido.traverse(o=>{if(o.isMesh&&o.material!==M.vidrio&&o.material.visible!==false){const e=new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry),M.oculto);e.position.copy(o.position);e.computeLineDistances();e.layers.set(AYUDA);lineas.add(e);}});
  caja.add(g);grupos.push(g);}
 luz=new THREE.Group();luz.layers.set(AYUDA);caja.add(luz);scene.add(caja);
 cifras.nv=(lv.windows||[]).length;cifras.abiertas=abiertas.size;cifras.total=celdas.length;}

// (la luz que entra a cada celda: el abanico de cada paso, recortado por la celda; en el piso)
function pintarLuz(C){for(const o of [...luz.children]){luz.remove(o);o.geometry.dispose();}if(!verLuz.value)return;const pos=[];
 const corte=(c,th)=>{const dx=Math.cos(th),dz=Math.sin(th),tx=dx?Math.max((c.x0-cam.x)/dx,(c.x1-cam.x)/dx):Infinity,tz=dz?Math.max((c.z0-cam.z)/dz,(c.z1-cam.z)/dz):Infinity;return Math.min(tx,tz);};
 const entra=(h,th)=>{const dx=Math.cos(th),dz=Math.sin(th);const hx=h.x1-h.x0,hz=h.z1-h.z0,den=dx*hz-dz*hx;if(Math.abs(den)<1e-9)return 0;return ((h.x0-cam.x)*hz-(h.z0-cam.z)*hx)/den;};
 const abanico=(c,a0,a1,h)=>{const n=Math.max(2,Math.ceil((a1-a0)/(.5*Math.PI/180)));let ant=null;for(let k=0;k<=n;k++){const th=a0+(a1-a0)*k/n,t0=h?Math.max(0,entra(h,th)):0,t1=corte(c,th);if(!(t1>t0)){ant=null;continue;}
   const p=[cam.x+Math.cos(th)*t0,cam.z+Math.sin(th)*t0,cam.x+Math.cos(th)*t1,cam.z+Math.sin(th)*t1];if(ant){pos.push(ant[0],.09,ant[1],ant[2],.09,ant[3],p[2],.09,p[3],ant[0],.09,ant[1],p[2],.09,p[3],p[0],.09,p[1]);}ant=p;}};
 const rumbo=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),w=Math.min(Math.PI,hf+cam.margen*Math.PI/180);
 if(C.desde>=0)abanico(celdas[C.desde],rumbo-w,rumbo+w,null);
 for(const p of C.pasos)if(p.a>=0)abanico(celdas[p.a],p.c+p.a0,p.c+p.a1,p.hueco);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));const m=new THREE.Mesh(g,M.luz);m.layers.set(AYUDA);luz.add(m);}

function calcular(){if(!L)return;const lv=L.levels[nivel.value],t0=performance.now();
 huecos=huecosDePiso(L,nivel.value,{abiertas,puertas:puertasSet,celdas});
 const C=cuartosVisibles(L,nivel.value,{x:cam.x,z:cam.z,yaw:cam.yaw,fov:cam.fov,aspect:cam.aspect},{margen:cam.margen,celdas,huecos});cifras.ms=performance.now()-t0;
 let T=null;if(verVerdad.value){const V=verdadCuartos(L,nivel.value,cam.x,cam.z,{celdas,huecos,res:.1}),rumbo=Math.atan2(-Math.cos(cam.yaw),-Math.sin(cam.yaw)),hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect);T=verdadEnCono(V,rumbo,Math.min(Math.PI,hf+cam.margen*Math.PI/180),.1);if(C.desde>=0)T.add(C.desde);}
 let faltan=0,sobran=0;
 for(const g of grupos){const k=g.userData.celda,ve=C.celdas.has(k),falta=!!T&&T.has(k)&&!ve;g.children[0].visible=ve||falta;g.children[1].visible=!ve&&!falta;
  g.children[0].children[0].material=falta?M.falta:M.piso;if(falta)faltan++;if(T&&ve&&!T.has(k))sobran++;}
 cifras.ve=C.celdas.size;cifras.verdad=T?T.size:0;cifras.faltan=faltan;cifras.sobran=sobran;pintarLuz(C);
 marca.position.set(cam.x,OJO,cam.z);marca.rotation.y=cam.yaw;
 ojo.position.set(cam.x,OJO,cam.z);ojo.rotation.set(-.12,cam.yaw,0,'YXZ');ojo.fov=cam.fov;ojo.aspect=cam.aspect;ojo.updateProjectionMatrix();}

function elegir(id,n=0){L=bp.lots.find(l=>l.id===id)||lotes[0];cifras.lote=L.id;cifras.pisos=L.levels.length;nivel.value=Math.min(n,L.levels.length-1);ponerVentanas();armarCaja();centrar();calcular();}
function centrar(){const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,R=Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs))/2;
 L._c={x:cx,z:cz,R};/* (la caja corrida a la derecha: a la izquierda va el panel) */controls.target.set(cx-R*.45,0,cz+R*.1);vista3d.position.set(cx-R*.9,R*1.7+12,cz+R*1.4+8);controls.update();if(modo.value==='orbita')orbitar(0);}
function orbitar(dt){if(!L?._c)return;ang+=dt*velocidad.value*Math.PI/180;const {x,z,R}=L._c,d=R+radio.value;cam.x=x+Math.cos(ang)*d;cam.z=z+Math.sin(ang)*d;cam.yaw=Math.atan2(-(x-cam.x),-(z-cam.z));}
function ponerVentanas(){const lv=L.levels[nivel.value],idx=(lv.windows||[]).map((w,i)=>i);abiertas=new Set(ventanas.value==='todas'?idx:ventanas.value==='ninguna'?[]:idx.filter((i)=>(i*7919+L.id)%2===0));
 const ds=(lv.doors||[]).map((d,i)=>i);puertasSet=puertasModo.value==='plano'?null:new Set(puertasModo.value==='abiertas'?ds:[]);}
watch([ventanas,puertasModo],()=>{if(!L)return;ponerVentanas();armarCaja();calcular();});
watch(nivel,()=>{if(!L)return;ponerVentanas();armarCaja();calcular();});
watch(()=>[cam.fov,cam.margen,verVerdad.value,verLuz.value],()=>calcular());
function otra(d){const i=lotes.indexOf(L);elegir(lotes[(i+d+lotes.length)%lotes.length].id,0);}

const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();let bajo=null;
function arriba(e){if(!bajo||Math.hypot(e.clientX-bajo.x,e.clientY-bajo.y)>4){bajo=null;return;}bajo=null;const r=renderer.domElement.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,vista3d);
 // (clic en una ventana: abrirla o cerrarla)
 const hv=ray.intersectObjects(ventanasMalla,false)[0];if(hv){const i=hv.object.userData.ventana;abiertas.has(i)?abiertas.delete(i):abiertas.add(i);ventanas.value='a mano';armarCaja();calcular();return;}
 const p=new THREE.Vector3();if(!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),p))return;
 if(e.shiftKey){cam.yaw=Math.atan2(-(p.x-cam.x),-(p.z-cam.z));modo.value='quieta';calcular();return;}
 // (clic en una celda: la lámpara entra ahí y gira; afuera: se queda ahí, mirando a la caja)
 const k=celdaDe(L,celdas,p.x,p.z);if(k===-2)return;cam.x=p.x;cam.z=p.z;if(k>=0)modo.value='gira';else{modo.value='quieta';cam.yaw=Math.atan2(-(L._c.x-cam.x),-(L._c.z-cam.z));}calcular();}
let ultimo=0;function bucle(t=0){frame=requestAnimationFrame(bucle);const dt=Math.min(.1,(t-ultimo)/1000||0);ultimo=t;
 if(modo.value==='orbita'){orbitar(dt);calcular();}else if(modo.value==='gira'){cam.yaw+=dt*velocidad.value*Math.PI/180;calcular();}
 controls?.update();const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);renderer.setClearColor('#2a2622');renderer.clear();renderer.render(scene,vista3d);
 if(verOjo.value){const pw=Math.min(340,w*.42),ph=pw/cam.aspect,m=16;renderer.setScissorTest(true);renderer.setScissor(m,m,pw,ph);renderer.setViewport(m,m,pw,ph);renderer.setClearColor('#cad9e2');renderer.clear();renderer.render(scene,ojo);renderer.setScissorTest(false);ojoMarco.value={w:pw,h:ph};}}
function medir(){const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);vista3d.aspect=w/h;vista3d.updateProjectionMatrix();}
onMounted(async()=>{renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.autoClear=false;host.value.appendChild(renderer.domElement);
 renderer.domElement.addEventListener('pointerdown',e=>{bajo={x:e.clientX,y:e.clientY};});renderer.domElement.addEventListener('pointerup',arriba);
 scene=new THREE.Scene();scene.add(new THREE.HemisphereLight('#fff6e8','#3a2f25',1.1));const sol=new THREE.DirectionalLight('#ffffff',1.2);sol.position.set(30,60,20);scene.add(sol);
 vista3d=new THREE.PerspectiveCamera(45,1,.1,2000);vista3d.layers.enable(AYUDA);controls=new OrbitControls(vista3d,renderer.domElement);controls.enableDamping=true;
 ojo=new THREE.PerspectiveCamera(72,16/9,.05,400);
 // (la lámpara: un puntito y una flecha hacia donde mira)
 marca=new THREE.Group();const bola=new THREE.Mesh(new THREE.SphereGeometry(.25,16,12),new THREE.MeshBasicMaterial({color:'#ffd27a'}));const fl=new THREE.Mesh(new THREE.ConeGeometry(.18,.7,12),new THREE.MeshBasicMaterial({color:'#ffd27a'}));fl.rotation.x=-Math.PI/2;fl.position.z=-.55;marca.add(bola,fl);marca.traverse(o=>o.layers.set(AYUDA));scene.add(marca);
 const mesa=new THREE.Mesh(new THREE.BoxGeometry(400,2,400),new THREE.MeshStandardMaterial({color:'#6b4a2f',roughness:.85}));mesa.position.y=-1.02;mesa.receiveShadow=true;scene.add(mesa);
 const r=await planoDe({seed,team,parks:true});bp=r.plano;
 lotes=bp.lots.filter(l=>l.levels?.length&&l.parts?.length&&(l.levels[0].rooms||[]).length>=3).sort((a,b)=>(b.levels[0].rooms.length)-(a.levels[0].rooms.length));
 mesa.position.x=0;estado.value='';medir();
 const q=route.query;elegir(q.lote!=null?+q.lote:lotes[0].id,+(q.piso||0));mesa.position.set(L._c.x,-1.02,L._c.z);
 bucle();ro=new ResizeObserver(medir);ro.observe(host.value);
 if(import.meta.env.DEV)window.__cuartos={cam,cifras,modo,elegir,calcular,nivel,ventanas,puertasModo,get L(){return L;}};});
onBeforeUnmount(()=>{cancelAnimationFrame(frame);ro?.disconnect();controls?.dispose();renderer?.dispose();});
</script>

<template>
 <div class="mesa">
  <div ref="host" class="lienzo"></div>
  <aside class="panel">
   <h1>La caja por dentro</h1>
   <p class="sub">Un edificio sin techo, en un piso. La lámpara es la cámara del juego: orbita la caja o se para adentro. Se dibujan sólo los cuartos a los que llega la luz por puertas y ventanas abiertas; lo demás, en punticos. Clic en un cuarto: la lámpara entra y gira. Clic en una ventana: abrirla o cerrarla.</p>
   <p v-if="estado" class="estado">{{ estado }}</p>
   <div class="botones"><button @click="otra(-1)">‹ otra caja</button><span class="cual">lote {{ cifras.lote }}</span><button @click="otra(1)">otra caja ›</button><a class="volver" :href="`/mesa?ciudad=${seed}&jugadores=${team}`">la mesa</a></div>
   <label>Piso <b>{{ nivel }}</b> de {{ cifras.pisos-1 }}<input type="range" min="0" :max="cifras.pisos-1" step="1" v-model.number="nivel"></label>
   <div class="botones"><button :class="{on:modo==='orbita'}" @click="modo='orbita'">Orbitar</button><button :class="{on:modo==='gira'}" @click="modo='gira'">Girar en el sitio</button><button :class="{on:modo==='quieta'}" @click="modo='quieta'">Quieta</button></div>
   <label>Velocidad <b>{{ velocidad }}°/s</b><input type="range" min="2" max="60" step="1" v-model.number="velocidad"></label>
   <label>Distancia de la órbita <b>{{ radio }} m</b> de la caja<input type="range" min="1" max="40" step="1" v-model.number="radio"></label>
   <label>Apertura <b>{{ Math.round(cam.fov) }}°</b> · margen <b>{{ cam.margen }}°</b><input type="range" min="20" max="120" step="1" v-model.number="cam.fov"><input type="range" min="0" max="90" step="1" v-model.number="cam.margen"></label>
   <label>Ventanas <b>{{ cifras.abiertas }} de {{ cifras.nv }} abiertas</b>
    <div class="botones"><button v-for="v in ['todas','ninguna','la mitad']" :key="v" :class="{on:ventanas===v}" @click="ventanas=v">{{ v }}</button></div></label>
   <label>Puertas
    <div class="botones"><button v-for="[v,t] in [['plano','como vienen'],['abiertas','todas abiertas'],['cerradas','todas cerradas']]" :key="v" :class="{on:puertasModo===v}" @click="puertasModo=v">{{ t }}</button></div></label>
   <ul class="leyenda">
    <li><i class="sw ve"></i><b>{{ cifras.ve }}</b> de {{ cifras.total }} cuartos se dibujan</li>
    <li><i class="sw no"></i><b>{{ cifras.total-cifras.ve }}</b> no (punticos)</li>
    <li><i class="sw lz"></i>la luz que entra a cada uno</li>
   </ul>
   <label class="chk"><input type="checkbox" v-model="verLuz"> La luz en el piso</label>
   <label class="chk"><input type="checkbox" v-model="verOjo"> Lo que ve la cámara (abajo a la izquierda)</label>
   <label class="chk"><input type="checkbox" v-model="verVerdad"> Comparar con la verdad (líneas cada 0,1°)</label>
   <ul v-if="verVerdad" class="leyenda">
    <li><i class="sw ve"></i><b>{{ cifras.verdad }}</b> se ven de verdad</li>
    <li><i class="sw fa"></i><b>{{ cifras.faltan }}</b> faltan: se ven y no se dibujarían</li>
    <li><i class="sw so"></i><b>{{ cifras.sobran }}</b> sobran: se dibujan sin verse</li>
   </ul>
   <p class="pie">cálculo {{ cifras.ms.toFixed(2) }} ms</p>
  </aside>
  <div v-show="verOjo" class="ojo-marco" :style="{width:ojoMarco.w+'px',height:ojoMarco.h+'px'}"><span>Lo que ve la cámara</span></div>
 </div>
</template>

<style scoped>
.mesa{position:fixed;inset:0;background:#2a2622;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
.lienzo{position:absolute;inset:0}
.panel{position:absolute;top:16px;left:16px;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 230px);overflow:auto;padding:14px 16px;border-radius:14px;background:rgba(20,24,29,.88);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}.sub{margin:0 0 10px;color:#a9a294;font-size:13px}.estado{color:#ffd27a}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}label b{color:#fff}input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.leyenda{list-style:none;padding:0;margin:12px 0 6px;display:grid;gap:6px;font-size:13px}.leyenda li{display:flex;gap:8px;align-items:center}
.sw{width:14px;height:14px;border-radius:4px;flex:none}.sw.ve{background:#f0b446}.sw.no{border:2px dotted #8d96a3}.sw.lz{background:#fff1b0}.sw.fa{background:#ff3b3b}.sw.so{border:2px solid #ff8a3d}
.pie{margin:6px 0 0;color:#8e887c;font-size:12px}
.botones{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px}.botones button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:4px 9px;font:600 12px system-ui;cursor:pointer}.botones button.on{background:#ffb547;color:#1b1b1b;border-color:#ffb547}
.cual{font-size:12px;color:#cfc8b8}.volver{margin-left:auto;font-size:12px;color:#ffd27a}
.chk{display:flex;gap:8px;align-items:center}.chk input{accent-color:#ffb547}
.ojo-marco{position:absolute;left:16px;bottom:16px;border-radius:6px;box-shadow:0 0 0 2px rgba(255,210,122,.6),0 8px 24px rgba(0,0,0,.5);pointer-events:none}.ojo-marco span{position:absolute;left:8px;top:6px;font:600 11px system-ui;color:#3a2f25;text-shadow:0 1px 1px #fff}
</style>
