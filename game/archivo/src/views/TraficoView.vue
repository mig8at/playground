<script setup>
// LA MESA DEL TRÁFICO (2026-11-26, Miguel: «el movimiento de los carros, que sea lo más realista posible… semáforos… carros en toda la
// ciudad… sólo cajas para validar el giro, que se estacionen, que no se choquen… calcula la lógica de cómo se deberían mover en la mesa
// antes de pasarlo al mapa»). El plano visto desde arriba —calles, avenidas, cruces— y el tráfico del motor (engine/trafico.js, el mismo
// que mide harness/pruebas/validar-flota.mjs) con cada vehículo como una caja del color de su tipo, que se pone roja al frenar; los
// semáforos de cada cruce de avenida con la luz de su eje; si se quiere, las casillas que cada uno tiene reservadas. Y los peatones
// (engine/peatones.js, 2026-11-26): cilindros por los andenes que cruzan por las cebras —encendidas cuando alguien las pide o las cruza—. Las cifras, en vivo:
// velocidad media, detenidos, y los choques medidos con las cajas giradas. /trafico?ciudad=1&jugadores=3&vehiculos=100.
import {ref,reactive,onMounted,onBeforeUnmount,watch} from 'vue';
import {useRoute} from 'vue-router';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {planoDe} from '../lib/mapasGuardados.js';
import {crearTrafico,roadsDe,CAJAS} from '../engine/trafico.js';
import {crucesCiudad} from '../engine/veredas.js';
import {redVehicular} from '../engine/circulacion.js';
import {CALLE} from '../engine/medidas.js';
import {geometriaCabina,materialCuerpo,materialVidrio} from '../lib/cabina3d.js';
import {crearPeatones,PEATON} from '../engine/peatones.js';

const route=useRoute(),seed=Math.max(1,Number(route.query.ciudad)||1),team=Math.max(2,Number(route.query.jugadores)||3),S=6;
const host=ref(null),estado=ref('Armando la mesa…');
const cantidad=ref(Math.max(4,Math.min(600,Number(route.query.vehiculos)||60))),cantPeatones=ref(Math.max(0,Math.min(600,Number(route.query.peatones)??150))||150),rapidez=ref(1),pausa=ref(false),verReservas=ref(false);
const cifras=reactive({vecinos:0,lineas:0,paraderos:0,paradas:0,monte:0,n:0,vel:0,detenidos:0,choques:0,choquesAhora:0,reloj:0,ms:0,luzH:'',luzV:'',np:0,cruzando:0,esperando:0,cruces:0,atropellos:0});
const COLOR={car:'#c9ccd1',taxi:'#f6c90e',cop:'#2a57d6',moto:'#e0503a',bus:'#3e8f4f'},FRENO=new THREE.Color('#ff2a1a');
let renderer,scene,cam,controls,bp,roads,T=null,P=null,mallas={},luces=null,reservas=null,frame=0,ro=null,acum=0,cilindros=null,cebrasM=null;

// (el plano, pintado en un lienzo: calle, avenida, lo demás; una casilla, 8 píxeles)
function mapaDe(){const {W,H,kind}=bp.map,P=8,c=document.createElement('canvas');c.width=W*P;c.height=H*P;const g=c.getContext('2d');
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const k=kind[y*W+x];g.fillStyle=k===0?'#3b3f44':k===1?'#4a4f55':k===3?'#7c8a6a':'#b9b2a4';g.fillRect(x*P,y*P,P,P);}
 // (las manzanas con edificio, un poco más oscuras)
 for(const L of bp.lots||[])for(const p of L.parts||[]){g.fillStyle='#9d9585';g.fillRect(p.x/S*P,p.y/S*P,p.w/S*P,p.h/S*P);}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.magFilter=THREE.NearestFilter;return t;}

// (los paraderos de las líneas de bus —engine/lineas.js—: un disco del color de su línea en el andén; los buses van del mismo color)
let paraderosM=null;function armarParaderos(){if(paraderosM){scene.remove(paraderosM);paraderosM.geometry.dispose();}const Ps=T.paraderos.filter(p=>p.linea>=0);if(!Ps.length){paraderosM=null;return;}
 paraderosM=new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1,1.1,.5,14),new THREE.MeshStandardMaterial({color:'#fff',roughness:.6}),Ps.length);Ps.forEach((p,i)=>{_o.position.set(p.anden.x,.3,p.anden.z);_o.rotation.set(0,0,0);_o.scale.set(1,1,1);_o.updateMatrix();paraderosM.setMatrixAt(i,_o.matrix);paraderosM.setColorAt(i,_c.set(T.lineas[p.linea].color));});scene.add(paraderosM);cifras.lineas=T.lineas.length;cifras.paraderos=Ps.length;}
function armarVehiculos(){for(const m of Object.values(mallas)){scene.remove(m,m.userData.vidrio);m.material.dispose();m.userData.vidrio.material.dispose();}mallas={};
 const por={};for(const v of T.vehicles)(por[v.type]||(por[v.type]=[])).push(v);
 // (2026-11-26: la caja hueca con ventanas y asientos —engine/cabina.js, lib/cabina3d.js—, la misma del juego)
 for(const [tipo,L] of Object.entries(por)){const G=geometriaCabina(tipo),m=new THREE.InstancedMesh(G.cuerpo,materialCuerpo(),L.length),vd=new THREE.InstancedMesh(G.vidrio,materialVidrio(),L.length);vd.renderOrder=2;m.frustumCulled=vd.frustumCulled=false;
  m.userData.lista=L;m.userData.vidrio=vd;m.userData.base=new THREE.Color(COLOR[tipo]||'#ccc');for(const v of L)v.base=v.linea?new THREE.Color(T.lineas[v.linea.k].color):m.userData.base;for(let i=0;i<L.length;i++)m.setColorAt(i,L[i].base);scene.add(m,vd);mallas[tipo]=m;}}
// (los semáforos: en cada cruce de avenida, una marca a cada lado —norte y sur muestran la luz del eje norte–sur; este y oeste, la del otro—)
function armarLuces(){const marcas=[];for(const c of crucesCiudad(bp.map)){if(!c.av)continue;const x0=c.x0*S,x1=(c.x1+1)*S,z0=c.y0*S,z1=(c.y1+1)*S,mx=(x0+x1)/2,mz=(z0+z1)/2;
  marcas.push({x:mx,z:z0-1,eje:'v'},{x:mx,z:z1+1,eje:'v'},{x:x0-1,z:mz,eje:'h'},{x:x1+1,z:mz,eje:'h'});}
 const g=new THREE.CylinderGeometry(.9,.9,.4,16),m=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial({color:'#fff'}),Math.max(1,marcas.length)),o=new THREE.Object3D();
 marcas.forEach((k,i)=>{o.position.set(k.x,.3,k.z);o.updateMatrix();m.setMatrixAt(i,o.matrix);m.setColorAt(i,new THREE.Color('#888'));});m.count=marcas.length;m.userData.marcas=marcas;scene.add(m);luces=m;}
const LUZ={rojo:new THREE.Color('#ff3b2f'),amarillo:new THREE.Color('#ffb21f'),verde:new THREE.Color('#3dff7a')};

function iniciar(){if(T)T=null;T=crearTrafico(roads,{seed,cantidad:cantidad.value,plan:bp});armarVehiculos();armarParaderos();cifras.choques=0;cifras.n=T.vehicles.length;contacto.clear();
 // (los peatones —engine/peatones.js—: cilindros, blancos andando, naranjas esperando en el borde, celestes cruzando; y las cebras)
 P=crearPeatones(bp,T,{cantidad:cantPeatones.value,seed});cifras.np=P.peatones.length;cifras.cruces=0;cifras.atropellos=0;contactoP.clear();
 if(cilindros){scene.remove(cilindros);cilindros.geometry.dispose();}const g=new THREE.CylinderGeometry(PEATON.radio,PEATON.radio,1.7,10);g.translate(0,.85,0);cilindros=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({color:'#fff',roughness:.6}),Math.max(1,P.peatones.length));cilindros.count=P.peatones.length;cilindros.frustumCulled=false;scene.add(cilindros);
 if(cebrasM){scene.remove(cebrasM);cebrasM.geometry.dispose();}const cs=P.cebras.filter(c=>!c.suelta);cebrasM=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#fff',transparent:true,opacity:.5,depthWrite:false}),Math.max(1,cs.length));cebrasM.userData.lista=cs;
 cs.forEach((c,i)=>{_o.position.set((c.rect.x0+c.rect.x1)/2,.08,(c.rect.z0+c.rect.z1)/2);_o.rotation.set(0,0,0);_o.scale.set(c.rect.x1-c.rect.x0,1,c.rect.z1-c.rect.z0);_o.updateMatrix();cebrasM.setMatrixAt(i,_o.matrix);cebrasM.setColorAt(i,_c.set('#eeeeee'));});scene.add(cebrasM);}
const contactoP=new Set();
function contarAtropellos(){const ahora=new Set();for(const p of P.peatones)for(const v of T.vehicles){if(Math.abs(v.x-p.x)>6||Math.abs(v.z-p.z)>6)continue;const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=p.x-v.x,rz=p.z-v.z;if(Math.abs(rx*fx+rz*fz)<v.len/2+PEATON.radio-.05&&Math.abs(rx*fz-rz*fx)<v.wid/2+PEATON.radio-.05){const k=v.id+':'+p.id;ahora.add(k);if(!contactoP.has(k))cifras.atropellos++;}}contactoP.clear();for(const k of ahora)contactoP.add(k);}
// (choques con las cajas giradas —separación por ejes, 5 cm de roce—, por casillas de 8 m)
const contacto=new Set();
function pisan(a,b){const ax=[Math.sin(a.yaw),Math.cos(a.yaw)],bx=[Math.sin(b.yaw),Math.cos(b.yaw)];for(const [ex,ez] of [ax,[ax[1],-ax[0]],bx,[bx[1],-bx[0]]]){const ra=Math.abs(a.len/2*(ax[0]*ex+ax[1]*ez))+Math.abs(a.wid/2*(ax[1]*ex-ax[0]*ez)),rb=Math.abs(b.len/2*(bx[0]*ex+bx[1]*ez))+Math.abs(b.wid/2*(bx[1]*ex-bx[0]*ez));if(Math.abs((b.x-a.x)*ex+(b.z-a.z)*ez)>ra+rb-.05)return false;}return true;}
function contarChoques(){const gr=new Map();for(const v of T.vehicles){const k=Math.floor(v.x/8)+','+Math.floor(v.z/8);(gr.get(k)||gr.set(k,[]).get(k)).push(v);}const ahora=new Set();
 for(const v of T.vehicles){const gx=Math.floor(v.x/8),gz=Math.floor(v.z/8);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const o of gr.get((gx+i)+','+(gz+j))||[]){if(o.id<=v.id||Math.hypot(o.x-v.x,o.z-v.z)>(o.len+v.len)/2+1)continue;if(pisan(v,o)){const k=v.id+':'+o.id;ahora.add(k);if(!contacto.has(k))cifras.choques++;}}}
 contacto.clear();for(const k of ahora)contacto.add(k);cifras.choquesAhora=ahora.size;}

const _o=new THREE.Object3D(),_c=new THREE.Color();
const C_ANDA=new THREE.Color('#f4f1ea'),C_ESPERA=new THREE.Color('#ff9f2e'),C_CRUZA=new THREE.Color('#38c8ff');
function dibujar(){
 if(P&&cilindros){let cr=0,es=0;P.peatones.forEach((p,i)=>{_o.position.set(p.x,0,p.z);_o.rotation.set(0,0,0);_o.scale.set(1,1,1);_o.updateMatrix();cilindros.setMatrixAt(i,_o.matrix);const c=p.cruzando>=0?(cr++,C_CRUZA):p.quieto>0?(es++,C_ESPERA):C_ANDA;cilindros.setColorAt(i,c);});cilindros.instanceMatrix.needsUpdate=true;cilindros.instanceColor.needsUpdate=true;cifras.cruzando=cr;cifras.esperando=es;
  cebrasM.userData.lista.forEach((c,i)=>cebrasM.setColorAt(i,_c.set(c.ocupada?'#38c8ff':c.pedida?'#ff9f2e':c.sem?'#ffffff':'#bbbbbb')));cebrasM.instanceColor.needsUpdate=true;}for(const m of Object.values(mallas)){const L=m.userData.lista;for(let i=0;i<L.length;i++){const v=L[i];_o.position.set(v.x,v.y||0,v.z);_o.rotation.set(v.pitch||0,v.yaw,0,'YXZ');_o.updateMatrix();m.setMatrixAt(i,_o.matrix);m.userData.vidrio.setMatrixAt(i,_o.matrix);m.setColorAt(i,v.enParada?v.base:v.frenando&&v.speed>.3?_c.copy(v.base).lerp(FRENO,.55):v.frenando?_c.copy(v.base).lerp(FRENO,.3):v.base);}m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.userData.vidrio.instanceMatrix.needsUpdate=true;}
 if(luces){const lh=T.luz('h').luz,lv=T.luz('v').luz;cifras.luzH=lh;cifras.luzV=lv;luces.userData.marcas.forEach((k,i)=>luces.setColorAt(i,LUZ[k.eje==='h'?lh:lv]));luces.instanceColor.needsUpdate=true;}
 if(verReservas.value)pintarReservas();else if(reservas)reservas.visible=false;}
// (las reservas: cada casilla tomada, del color de su dueño; la de un carril, media casilla hacia su lado)
function pintarReservas(){const {W,H}=roads,N=W*H,own=T.owner;if(!reservas){reservas=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#fff',transparent:true,opacity:.35,depthWrite:false}),N*3);reservas.frustumCulled=false;scene.add(reservas);}
 reservas.visible=true;let n=0;for(let k=0;k<N*3;k++){const id=own[k];if(id<0)continue;const c=k%N,x=c%W,y=(c-x)/W,lado=Math.floor(k/N);
  _o.position.set((x+.5)*S,.15+lado*.01,(y+.5)*S);_o.rotation.set(0,0,0);_o.scale.set(lado?S*.45:S*.95,1,lado?S*.45:S*.95);if(lado){_o.position.x+=lado===1?S*.25:-S*.25;_o.position.z+=lado===1?S*.25:-S*.25;}_o.updateMatrix();reservas.setMatrixAt(n,_o.matrix);reservas.setColorAt(n,_c.setHSL((id*.618)%1,.75,.55));n++;}
 reservas.count=n;reservas.instanceMatrix.needsUpdate=true;if(reservas.instanceColor)reservas.instanceColor.needsUpdate=true;}

let ultimo=0,velAcum=0,detAcum=0,muestras=0;
function bucle(t=0){frame=requestAnimationFrame(bucle);const dt=Math.min(.1,(t-ultimo)/1000||0);ultimo=t;
 if(T&&!pausa.value){const t0=performance.now();acum+=dt*rapidez.value;let pasos=0;while(acum>=1/30&&pasos<40){const antes=P?P.peatones.map(p=>p.cruzando):[];P?.update(1/30);T.update(1/30,{people:P?.peatones||[]});if(P){P.peatones.forEach((p,i)=>{if(p.cruzando>=0&&antes[i]<0)cifras.cruces++;});contarAtropellos();}acum-=1/30;pasos++;contarChoques();}cifras.ms=(performance.now()-t0)/Math.max(1,pasos);
  let v=0,d=0;for(const x of T.vehicles){v+=x.speed;if(x.speed<.2)d++;}velAcum=velAcum*.97+v/T.vehicles.length*.03;detAcum=detAcum*.97+d/T.vehicles.length*.03;cifras.vel=velAcum*3.6;cifras.detenidos=detAcum*100;cifras.reloj=T.reloj;cifras.monte=T.vehicles.filter(x=>x._enP).length;cifras.vecinos=T.vehicles.filter(x=>x.residente).length;cifras.paradas=T.vehicles.reduce((a,x)=>a+(x.linea?.paradas||0),0);}
 if(T)dibujar();controls?.update();renderer.render(scene,cam);}
function medir(){const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();}
watch([cantidad,cantPeatones],()=>{if(bp)iniciar();});
onMounted(async()=>{renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));host.value.appendChild(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color('#2a2622');scene.add(new THREE.HemisphereLight('#ffffff','#5a5046',1.6));const sol=new THREE.DirectionalLight('#fff',1);sol.position.set(50,100,30);scene.add(sol);
 const r=await planoDe({seed,team,parks:true});bp=r.plano;roads=roadsDe(bp);const W=roads.W*S,H=roads.H*S;
 const suelo=new THREE.Mesh(new THREE.PlaneGeometry(W,H),new THREE.MeshStandardMaterial({map:mapaDe(),roughness:1}));suelo.rotation.x=-Math.PI/2;suelo.position.set(W/2,0,H/2);scene.add(suelo);
 // EL MONTE EN LA MESA (2026-11-26, Miguel: «si tienes que agregar en la mesa la forma de las montañas…»): los caminos del monte de la red
 // vehicular —circulacion.js: el andén y la calzada de cada tramo, con sus alturas, y una placa en cada cruce—, para ver los paseos
 // (engine/monte.js) que hacen los carros que salen por los portones.
 {const R=redVehicular(bp),pos={anden:[],calzada:[]},cinta=(P,ancho,dy,a)=>{for(let i=1;i<P.length;i++){const p=P[i-1],q=P[i],dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)||1,nx=-dz/l*ancho/2,nz=dx/l*ancho/2,v=(o,sg)=>[o.x+nx*sg,(o.h||0)+dy,o.z+nz*sg];a.push(...v(p,1),...v(q,1),...v(q,-1),...v(p,1),...v(q,-1),...v(p,-1));}};
  const anchoEn=new Map();for(const t of R.tramos){if(t.origen!=='monte'&&t.origen!=='salida')continue;cinta(t.puntos,t.ancho,.02,pos.anden);cinta(t.puntos,t.ancho-2*CALLE.vereda,.05,pos.calzada);for(const id of [t.a,t.b])anchoEn.set(id,Math.max(anchoEn.get(id)||0,t.ancho));}
  for(const n of R.nodos){const w=anchoEn.get(n.id);if(!w||n.tipo==='salida')continue;const q=(m,dy,a)=>{const h=(n.h||0)+dy;a.push(n.x-m,h,n.z-m,n.x-m,h,n.z+m,n.x+m,h,n.z+m,n.x-m,h,n.z-m,n.x+m,h,n.z+m,n.x+m,h,n.z-m);};q(w/2,.03,pos.anden);q(w/2-CALLE.vereda,.06,pos.calzada);}
  for(const [k,color] of [['anden','#8d8478'],['calzada','#4a4844']]){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos[k],3));g.computeVertexNormals();scene.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide})));}}
 cam=new THREE.PerspectiveCamera(40,1,1,5000);cam.position.set(W/2,Math.max(W,H)*1.05,H/2+Math.max(W,H)*.35);controls=new OrbitControls(cam,renderer.domElement);controls.target.set(W/2,0,H/2);controls.enableDamping=true;
 armarLuces();iniciar();estado.value='';medir();bucle();ro=new ResizeObserver(medir);ro.observe(host.value);
 if(import.meta.env.DEV)window.__trafico={get T(){return T;},get P(){return P;},get cam(){return cam;},get controls(){return controls;},cifras,cantidad,rapidez,pausa,verReservas};});
onBeforeUnmount(()=>{cancelAnimationFrame(frame);ro?.disconnect();controls?.dispose();renderer?.dispose();});
</script>

<template>
 <div class="mesa">
  <div ref="host" class="lienzo"></div>
  <aside class="panel">
   <h1>La mesa del tráfico</h1>
   <p class="sub">El tráfico del juego, en cajas: carros grises, taxis amarillos, patrullas azules y cada bus del color de su línea, como sus paraderos (los discos en el andén); rojizos cuando frenan. En el monte andan sus vecinos, que no bajan, y los de la ciudad que llegan a un portón salen a dar una vuelta y vuelven a entrar. Los peatones, cilindros: blancos andando por el andén, naranjas esperando en el borde, celestes cruzando. Cruzan sólo por las cebras —con semáforo, con el rojo de los carros; sin él, cuando nadie viene sin poder frenar— y los carros paran antes de una cebra pedida u ocupada.</p>
   <p v-if="estado" class="estado">{{ estado }}</p>
   <label>Vehículos <b>{{ cantidad }}</b><input type="range" min="4" max="400" step="4" v-model.number="cantidad"></label>
   <label>Peatones <b>{{ cantPeatones }}</b><input type="range" min="0" max="400" step="10" v-model.number="cantPeatones"></label>
   <label>Rapidez <b>× {{ rapidez }}</b><input type="range" min="0.25" max="8" step="0.25" v-model.number="rapidez"></label>
   <div class="botones"><button :class="{on:pausa}" @click="pausa=!pausa">{{ pausa?'Seguir':'Pausa' }}</button><button @click="cantidad=cantidad+0;iniciar()">Empezar de nuevo</button></div>
   <label class="chk"><input type="checkbox" v-model="verReservas"> Las casillas reservadas (del color de su dueño)</label>
   <ul class="leyenda">
    <li><b>{{ cifras.n }}</b> vehículos · velocidad media <b>{{ cifras.vel.toFixed(1) }} km/h</b></li>
    <li>detenidos <b>{{ cifras.detenidos.toFixed(0) }} %</b></li>
    <li>por el monte <b>{{ cifras.monte }}</b> ({{ cifras.vecinos }} vecinos y {{ cifras.monte-cifras.vecinos }} de la ciudad de paseo)</li>
    <li><b>{{ cifras.lineas }}</b> líneas de bus · <b>{{ cifras.paraderos }}</b> paraderos · <b>{{ cifras.paradas }}</b> paradas hechas</li>
    <li>semáforos: este–oeste <b :class="cifras.luzH">{{ cifras.luzH }}</b> · norte–sur <b :class="cifras.luzV">{{ cifras.luzV }}</b></li>
    <li><b>{{ cifras.np }}</b> peatones · <i class="pt c"></i>{{ cifras.cruzando }} cruzando · <i class="pt e"></i>{{ cifras.esperando }} esperando · {{ cifras.cruces }} cruces</li>
    <li :class="{mal:cifras.atropellos}">atropellos: <b>{{ cifras.atropellos }}</b></li>
    <li :class="{mal:cifras.choques}">choques: <b>{{ cifras.choques }}</b> en {{ Math.round(cifras.reloj) }} s<template v-if="cifras.choquesAhora"> ({{ cifras.choquesAhora }} ahora)</template></li>
   </ul>
   <p class="pie">simulación {{ cifras.ms.toFixed(2) }} ms por paso · <a :href="`/mesa?ciudad=${seed}&jugadores=${team}`">la mesa</a></p>
  </aside>
 </div>
</template>

<style scoped>
.mesa{position:fixed;inset:0;background:#2a2622;color:#e9e2d0;font:14px/1.4 system-ui,sans-serif}
.lienzo{position:absolute;inset:0}
.panel{position:absolute;top:16px;left:16px;width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:14px 16px;border-radius:14px;background:rgba(20,24,29,.88);box-shadow:0 10px 30px rgba(0,0,0,.45)}
h1{margin:0 0 4px;font:700 20px system-ui}.sub{margin:0 0 10px;color:#a9a294;font-size:13px}.estado{color:#ffd27a}
label{display:block;margin:10px 0;font-size:13px;color:#cfc8b8}label b{color:#fff}input[type=range]{display:block;width:100%;margin-top:4px;accent-color:#ffb547}
.chk{display:flex;gap:8px;align-items:center}.chk input{accent-color:#ffb547}
.botones{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.botones button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:4px 9px;font:600 12px system-ui;cursor:pointer}.botones button.on{background:#ffb547;color:#1b1b1b}
.leyenda{list-style:none;padding:0;margin:12px 0 6px;display:grid;gap:6px;font-size:13px}.leyenda .mal b{color:#ff5a5a}
b.rojo{color:#ff5a4f}b.amarillo{color:#ffc34d}b.verde{color:#5dff94}
.pt{display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 4px 0 6px;vertical-align:-1px}.pt.c{background:#38c8ff}.pt.e{background:#ff9f2e}
.pie{margin:6px 0 0;color:#8e887c;font-size:12px}.pie a{color:#ffd27a}
</style>
