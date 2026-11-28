<script setup>
// (?lab=1: los botones de prueba a la vista —el juego, sin ellos, como terminado—)
const LAB=new URLSearchParams(location.search).has('lab');
/* LA CIUDAD (/ciudad?lugar=bogota): caminar mycity en primera persona. Por ahora sólo la ciudad —sin gente, de color plano—,
   como base para comprar propiedades y, más adelante, pintar pixel art. El lugar sale de engine/lugares.js (el país y la
   ciudad que se eligen en la entrada); ?ciudad=1234 y ?jugadores=3 cambian la semilla y el tamaño en el laboratorio. */
import {ref,reactive,onMounted,onBeforeUnmount,watch} from 'vue';
import '@fontsource/bungee/400.css';
import '@fontsource-variable/rubik';
import {useRoute,useRouter} from 'vue-router';
import * as THREE from 'three';
import {PointerLockControls} from 'three/addons/controls/PointerLockControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {OutlinePass} from 'three/addons/postprocessing/OutlinePass.js';
import {COLORS} from '../engine/vestuario.js';
import {EdgePass} from '../lib/edges3d.js';
import {materialAristas} from '../lib/aristas3d.js';
import {City} from '../engine/index.js';
import {generateBlueprint} from '../engine/blueprint.js';
import {planoDe} from '../lib/mapasGuardados.js';
import {TAMANOS,ciudadDe,ciudadAlAzar} from '../engine/lugares.js';
import {createCitizens,createIslandFolk} from '../lib/citizens3d.js';
import {loadAnimals,createAnimals} from '../lib/animals3d.js';
import {createTraffic,loadCars,buildVehicle} from '../lib/traffic3d.js';
import {loadDowntown} from '../lib/downtown3d.js';
import {detallePorPantalla,NIEBLA_DETALLE} from '../lib/niebla-detalle.js';
import {etiquetar,inventario,mostrarCapa,CAPAS,planoHastaPiso,planoCascaron,filasDeCapas} from '../lib/capas3d.js';
import {exhibidosDe,carroDe,comprar,saldoDe,esMio} from '../engine/concesionario.js';
import {cabinaDe,ojo,enMundo,libres} from '../engine/cabina.js';
import {geometriaAuto,materialVidrio as materialVidrioAuto,AUTOS_DETALLE} from '../lib/autos3d.js';
import {loadPlants,loadNature,loadNature2,loadHouseKit,loadOffice,loadCasa2,loadTienda,plantasConNiebla,hacerImpostores,brilloDeLuz} from '../lib/nature3d.js';
import {createHouses} from '../lib/vivienda3d.js';
import {buildIsland,loadIslandBuildings,ISLAND_MARGIN,CLIFF,ISLA3D} from '../lib/island3d.js';
import {dibujarPlano,revisarContrato,revisarSuelo,revisarAndenes} from '../lib/plano3d.js';
import {loadCharacters,LOD_CAM,makeCharacter,moveCharacter} from '../lib/characters3d.js';
import {buildWorld,CELL,EYE,FLOOR,WORLD_TIMES} from '../lib/world3d.js';
import {createIndoor} from '../lib/indoor3d.js';
import {createBarrios} from '../lib/barrios3d.js';
import {createCasas} from '../lib/casas3d.js';
import {drawWorldStage} from '../lib/drawPlan.js';
import {CIRCULACION,ATERRIZAJE,ALCANCE} from '../engine/medidas.js';
import {ubicacionDe} from '../engine/direcciones.js';
import {crearNiebla} from '../lib/niebla3d.js';
import {visiblesDesde,visiblesCalle,visiblesAdentro,visibilidadFuera,VISIBLES_CALLE,margenCamara} from '../engine/visibles.js';
import {createAcciones} from '../lib/acciones3d.js';
import {placeParts,partsMesh,OBJETOS} from '../lib/objetos3d.js';
import {entregaDe,entregaCasa} from '../engine/entrega.js';
import {sitiosDe,aparecerEn} from '../engine/aparecer.js';
import {createGrafitis,createMapaPintable,texturaMural} from '../lib/grafitis3d.js';
import {createRecuadro,textoPared,porRayo} from '../lib/recuadro3d.js';
import {estadoDePared,validarDiseno,lienzoDeDiseno,lienzoDesplegado,partirDiseno,componerDiseno} from '../engine/murales.js';
import EditorMural from '../components/EditorMural.vue';
import {usuarioActual,leerMurales,accionMural} from '../lib/pinturaGuardada.js';
import {claveCiudad,lienzoDe,GRAFITI} from '../engine/grafiti.js';
import {calcasAuto,almacen} from '../lib/calcas3d.js';
import {sincronizar} from '../lib/pinturaGuardada.js';
import {createColorPlano} from '../lib/colorPlano3d.js';
import {cambiar,puertaClave,abiertas} from '../engine/estadoMundo.js';
import {vistaDesde,aberturasDeCasas} from '../engine/portales.js';
import {cuartosVisibles,pasosALaCalle} from '../engine/cuartos-visibles.js';
import {cargarEstado,guardarEstado} from '../lib/estadoGuardado.js';
import {cerradurasDe,puertaTrancadaEn,trancada,adentroCerrado} from '../engine/propiedad.js';
import {paredesDeLaCiudad,paredesTapadas,paredesPenthouse,muroExterior} from '../engine/muros.js';
import {paredesDeCasas,caraDe,conCaras} from '../engine/casas-muros.js';
import {trazarDivision,paredesDeDivisiones,cajasDeDivisiones,plantaDe,DIVISION} from '../engine/divisiones.js';

// (el salto, el del 2D —CIRCULACION.peaton.salto—: de ahí sale ALCANCE, a qué muebles se sube; CHOQUE_MUEBLE)
const WALK=CIRCULACION.peaton.velocidad.camina,RUN=CIRCULACION.peaton.velocidad.corre,RADIUS=.26,GRAVITY=CIRCULACION.peaton.salto.gravedad,JUMP=CIRCULACION.peaton.salto.velocidad,MAP_CELL=2,STREET_LIGHTS=12;
const route=useRoute(),router=useRouter();
// (el lugar elegido en la entrada —engine/lugares.js—: su semilla y su tamaño; ?jugadores= cambia el tamaño en el laboratorio)
const LUGAR=ciudadDe(route.query.lugar||'bogota');
const team=ref([...TAMANOS,12,16].includes(+route.query.jugadores)?+route.query.jugadores:LUGAR?.tamano||3);
// La demo usa los parques repartidos (opción del generador en prueba); ?parques=0 muestra la ciudad de siempre.
const parks=route.query.parques!=='0';
const pickCity=t=>{if(!parks)return ciudadAlAzar(t);for(let i=0;i<200;i++){const s=1+Math.floor(Math.random()*99999);if(City.analyze(City.generate({seed:s,team:t,parks})).ok)return s;}return 1;};
// El edificio de prueba (2026-10-18, Miguel: «hagamos un edificio de prueba y te digo cómo me gustaría moverme»):
// /juego?prueba=edificio dibuja sólo unos lotes de una ciudad (lotes=32,34 de la ciudad 2 —un edificio de vivienda de 4
// pisos y la casa de al lado—), sin gente y sin las casas del monte; se aparece frente a la puerta del primero.
// LA CIUDAD SOLA (2026-11-22, Miguel: «quitemos todo lo de policías y ladrones para trabajar solamente en mycity»): se
// camina, V despega y vuelve a tierra, N cambia el día, y arriba a la derecha va el rendimiento. El juego de policías y
// ladrones (la ronda, la persecución, las patrullas, las armas, el menú, la vida) quedó en game/before/fuga/.
// EL COLOR PLANO (2026-11-22, Miguel: «aplicar color a todo coherentemente desde el motor 2D hasta el 3D; por ahora no apliquemos
// texturas a nada, sólo color armónico»): todo de un color, sin texturas —lib/colorPlano3d.js, con los colores del motor:
// engine/colores.js y color.js—. Reemplaza al boceto blanco del mismo día.
let colorPlano=null;
const PRUEBA=route.query.prueba==='edificio',PRUEBA_LOTES=PRUEBA?String(route.query.lotes||'32,34').split(',').map(Number):null;
const seed=ref(+route.query.ciudad||(PRUEBA?2:LUGAR?.semilla||pickCity(team.value)));
// characters: los personajes animados (se cargan una vez al entrar): el muñeco del jugador.
let characters=[],carModels=null,buildings=null,downtown=null,plants=null,nature=null,nature2=null,casa2=null,tienda=null,furniture=null,indoor=null,office=null;
// (las cerraduras de las viviendas: cerradas hasta que se compren —engine/propiedad.js—)
let cerraduras=null;
// (lo que el jugador abrió —puertas y ventanas— y queda así al volver: engine/estadoMundo.js, guardado por ciudad —lib/estadoGuardado.js—;
// en multijugador, lo mismo lo repartiría el servidor)
let estado=null,verPortales=false;const anotar=(tipo,clave,valor)=>{if(estado&&cambiar(estado,tipo,clave,valor))guardarEstado(seed.value,team.value,estado);};
// La carga (2026-11-19): antes eran ~20 s de pantalla negra. `carga.parte` va de 0 a 1 y `lista` la quita.
const carga=ref({parte:0,etapa:'Trayendo la ciudad…',lista:false});
const rinde=ref(null);let rindeN=0,rindeT=0,rindeLlamadas=0,rindeTris=0,rindePeor=0;
const pared=ref(null),trazando=ref(false),pintando=ref(false),editor=ref(null),edificio=ref(null),seleccionN=ref(0),adentroSel=ref(false),accionTexto=ref(''),accionAlterna=ref(''),host=ref(null),mini=ref(null),locked=ref(false),sinCaptura=ref(false),night=ref(false),showMap=ref(true),place=ref(''),drone=ref(false),lugar=ref(null);let niebla=null;
// Modo dron: la cámara vuela libre (sin choques) y el jugador se queda donde estaba, marcado desde arriba.
const DRONE_SPEED=22,DRONE_FAST=60,DRONE_MIN=-320,DRONE_MAX=260;
const dronePos={x:0,y:0,z:0};let marker,cerradoAlPasear=null,lejosPlantas=0;// (cada 0,3 s, la versión de lejos de las plantas)// (lo de adentro de las viviendas cerradas, para devolverlo al aterrizar)
// SÓLO PRIMERA PERSONA (2026-11-22, Miguel: «para este estilo de juego es mejor primera persona: quita lo de la cámara y lo
// que corta el edificio en capas»). Se quitaron la vista de atrás del muñeco, la de arriba con el edificio cortado por
// pisos (cutaway3d.js), el aclarado de paredes y sus teclas (T, F, la rueda). El dron —V, volar— sigue: es la misma
// primera persona en el aire. (Las vistas estuvieron del 2026-10-14 al 2026-11-22; su código, en la historia de git.)
const view=ref('primera'),third={value:false};
let acciones=null,accionCerca=null,accionReloj=0;
let avatar=null,avatarYaw=0;
// Ascensor: el aviso mientras se está en una cabina, y el fundido a negro al cambiar de piso.
const lift=ref(null),fading=ref(false);let lifting=false;
function ride(d){const at=world.elevatorAt(player.x,player.z,player.feet);if(!at||lifting)return;const to=at.floor+d;if(to<0||to>=at.floors)return;
 lifting=true;fading.value=true;setTimeout(()=>{player.feet=at.y?at.y(to):to*3+(at.raise||0);player.vy=0;fading.value=false;setTimeout(()=>{lifting=false;},250);},300);}

// La ciudad limpia (2026-10-15, decisión de Miguel): sin gente ni árboles mientras la ciudad se define con cálculos; el
// muñeco del jugador sí.
const CIUDAD_LIMPIA=true;
const INERCIA={arranca:14,frena:18};// (1/s: qué tan rápido la velocidad del jugador alcanza a la que piden las teclas)
const SIN_ANIMAR=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiempos={};let mapaPint=null,grafitis=null,recuadro=null,paredesCasa=new Map(),seleccion=[],pintado={},murales={disenos:[],reservas:{},mios:[]},yo=usuarioActual(),muralReloj=0,paredes=[],cajasLotes=[],paredFija=null,paredBajo=null,planoVista=null,shadowTick=0,animalKit=null,animals=null,casas=null,viviendas=null,barrios=null,edgePass=null,renderer,composer,bloom,scene,camera,controls,world,crowd,traffic,island,folk,city,plan=null,streetLights=[],lightClock=0,sky,stars,sun,hemi,frame=0,last=0,baseMap=null,mapOff={x:0,y:0};
// (esJugador: las puertas no se le abren solas —2026-10-18, Miguel: «que toque abrir y cerrar con E»—; a la gente, sí)
const keys=new Set(),player={x:0,z:0,feet:0,vy:0,ground:true,bob:0,esJugador:true};
const euler=new THREE.Euler(0,0,0,'YXZ');

// Cielo: un domo con degradé y el sol (o la luna); no lo toca la niebla.
function makeSky(){
 const m=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{top:{value:new THREE.Color()},horizon:{value:new THREE.Color()},bottom:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3()},sunColor:{value:new THREE.Color()},cloudColor:{value:new THREE.Color()},cloud:{value:.5},time:{value:0}},
  vertexShader:'varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  // Las nubes (2026-11-19): ruido en un techo plano que se corre despacio con el viento. Se desvanecen hacia el
  // horizonte (donde se estirarían) y toman el color de la hora: blancas de día, naranjas al atardecer, casi negras de noche.
  fragmentShader:`uniform vec3 top,horizon,bottom,sunColor,cloudColor;uniform vec3 sunDir;uniform float cloud,time;varying vec3 vDir;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
   float fbm(vec2 p){float a=.5,v=0.0;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.0,9.0);a*=.5;}return v;}
   void main(){vec3 d=normalize(vDir);float h=d.y;vec3 c=h>0.0?mix(horizon,top,pow(h,.55)):mix(horizon,bottom,pow(-h,.35));
    float s=max(dot(d,normalize(sunDir)),0.0);c+=sunColor*(pow(s,900.0)*3.0+pow(s,10.0)*.18);
    if(h>.02&&cloud>0.0){vec2 uv=d.xz/(h+.12)*1.15+vec2(time*.006,time*.0025);float n=fbm(uv)+.35*fbm(uv*2.7+3.0);
     float k=smoothstep(.78-.3*cloud,1.08-.3*cloud,n)*smoothstep(.02,.22,h);
     c=mix(c,cloudColor+sunColor*pow(s,6.0)*.25,k*.85);}
    gl_FragColor=vec4(c,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 return new THREE.Mesh(new THREE.SphereGeometry(700,32,16),m);
}
function makeStars(){
 const p=[];for(let i=0;i<1400;i++){const t=Math.random()*Math.PI*2,u=.05+Math.random()*.95,r=650;p.push(Math.cos(t)*Math.sqrt(1-u*u)*r,u*r,Math.sin(t)*Math.sqrt(1-u*u)*r);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
 return new THREE.Points(g,new THREE.PointsMaterial({color:0xffffff,size:1.6,sizeAttenuation:false,fog:false,transparent:true,opacity:.8}));
}

// LA LUZ (2026-11-19). Antes el día y la noche eran dos estados y el cambio, un salto. Ahora son paletas que se mezclan:
// `luz.n` va de 0 (día) a 1 (noche) y `luz.w` de 0 a 1 es el atardecer o el amanecer (sol bajo y naranja, sombras
// largas). applyLight() fija a dónde hay que llegar y el bucle (pasoLuz) va hacia ahí en un par de segundos.
const PAL={
 dia:{top:'#3f7fc9',horizon:'#cfe2ee',bottom:'#9fbfd8',sunSky:'#fff2d6',cloud:'#ffffff',fog:'#cad9e2',sun:'#fff1dc',sunI:2.6,hemi:'#e3eef8',ground:'#8a8170',hemiI:1.25,exp:1,dir:[.55,.72,.38],nubes:.5},
 tarde:{top:'#3d5fa8',horizon:'#f7b98a',bottom:'#d2a08c',sunSky:'#ffc27a',cloud:'#ffd2a8',fog:'#e9c7a8',sun:'#ffbf85',sunI:2.3,hemi:'#ecd9cf',ground:'#8a705c',hemiI:1.05,exp:1.02,dir:[.78,.3,.46],nubes:.6},
 noche:{top:'#03050b',horizon:'#33293a',bottom:'#141a2a',sunSky:'#9fb0d0',cloud:'#1b2030',fog:'#1c1f2c',sun:'#8ea6e0',sunI:.35,hemi:'#4a5a7a',ground:'#1a1410',hemiI:.3,exp:1.05,dir:[-.45,.6,-.5],nubes:.35}};
for(const P of Object.values(PAL)){for(const k of ['top','horizon','bottom','sunSky','cloud','fog','sun','hemi','ground'])P[k]=new THREE.Color(P[k]);P.dir=new THREE.Vector3(...P.dir).normalize();}
const luz={n:0,w:0,tn:0,tw:0,aplicada:null,lista:false},cA=new THREE.Color(),vA=new THREE.Vector3();
const mezcla=(k,out)=>out.copy(PAL.dia[k]).lerp(PAL.tarde[k],luz.w).lerp(PAL.noche[k],luz.n),num=k=>(PAL.dia[k]+(PAL.tarde[k]-PAL.dia[k])*luz.w)*(1-luz.n)+PAL.noche[k]*luz.n;
function pintarLuz(){
 const n=luz.n,u=sky.material.uniforms,lerp=(a,b)=>a+(b-a)*n;
 mezcla('top',u.top.value);mezcla('horizon',u.horizon.value);mezcla('bottom',u.bottom.value);mezcla('sunSky',u.sunColor.value);mezcla('cloud',u.cloudColor.value);u.cloud.value=num('nubes');
 const dir=(sun.userData.dir||(sun.userData.dir=new THREE.Vector3())).copy(mezcla('dir',vA)).normalize();u.sunDir.value.copy(dir);
 // Desde el dron se ve lejos: la niebla se corre para que entre la ciudad entera.
 mezcla('fog',scene.fog.color);if(edificio.value){scene.fog.near=900;scene.fog.far=1000;}/* (aislado: sin niebla) */else{scene.fog.near=drone.value?lerp(150,80):lerp(45,22);scene.fog.far=drone.value?lerp(720,480):lerp(240,170);}plantasConNiebla(scene.fog.near,scene.fog.far);
 mezcla('sun',sun.color);sun.intensity=num('sunI');mezcla('hemi',hemi.color);mezcla('ground',hemi.groundColor);hemi.intensity=num('hemiI');brilloDeLuz(hemi,sun);/* (los carteles de las plantas lejanas, con la luz: nature3d) */
 renderer.toneMappingExposure=num('exp');stars.visible=n>.02;stars.material.opacity=.8*n;
 // El brillo (bloom) entra de a poco con la noche: de día no se ve y cuesta.
 bloom.enabled=n>.02&&CALIDADES[grafico.calidad].brillo;bloom.strength=.55*n;
 // Lo que es de un estado o del otro (ventanas encendidas, faros, postes) cambia a mitad de camino.
 const noche=n>.5;if(noche!==luz.aplicada){luz.aplicada=noche;world?.setNight(noche);traffic?.setNight(noche);island?.setNight(noche);barrios?.setNight(noche);viviendas?.setNight(noche);for(const l of streetLights)l.visible=noche;}
}
// ya=true: sin transición (la primera vez, las pruebas de pantalla y quien pide menos movimiento).
function applyLight(ya=false){
 luz.tn=night.value?1:0;if(ya||!luz.lista||SIN_ANIMAR){luz.n=luz.tn;luz.w=luz.tw;luz.lista=true;}
 luz.aplicada=null;pintarLuz();// (aplicada=null: una ciudad recién armada también recibe su noche)
}
function pasoLuz(dt,t){
 sky.material.uniforms.time.value=t/1000;
 if(Math.abs(luz.tn-luz.n)<.002&&Math.abs(luz.tw-luz.w)<.002)return;
 const k=1-Math.exp(-dt*1.8);luz.n+=(luz.tn-luz.n)*k;luz.w+=(luz.tw-luz.w)*k;
 if(Math.abs(luz.tn-luz.n)<.002)luz.n=luz.tn;if(Math.abs(luz.tw-luz.w)<.002)luz.w=luz.tw;
 pintarLuz();
}

function load(ready=null){
 const L0=performance.now();let Lp=L0;const lap=n=>{const t=performance.now();(tiempos.mundo||(tiempos.mundo={}))[n]=Math.round(t-Lp);Lp=t;};
if(world){scene.remove(world.group);world.dispose();barrios?.dispose();casas?.dispose();viviendas?.dispose();crowd.dispose();traffic.dispose();island.dispose();folk.dispose();planoVista?.dispose();indoor?.dispose();animals?.dispose();}
 cerraduras=null;
 // La ciudad del plano por etapas (/generador): el 3D dibuja sus edificios tal cual.
 const want={seed:seed.value,team:team.value,parks};plan=ready&&ready.seed===want.seed&&ready.team===want.team?ready:generateBlueprint(want);
 // (2026-11-21, Miguel: la ciudad se muestra como se vende, con las viviendas vacías —engine/entrega.js—: sólo el baño y
 // la cocina)
 if(!plan.entrega)plan=entregaDe(plan);
 balcones.clear();hermLote=null;
 city=plan.map;lap('plano');let vs=7;const vr=()=>((vs=(vs*9301+49297)%233280)/233280);
 // (prueba: el plano con sólo sus lotes —renumerados: el 3D supone que el número de cada lote es su lugar en la lista—, y
 // nada dibujado a más de 2 casillas de ellos)
 let vacio=null;
 if(PRUEBA){plan={...plan,lots:PRUEBA_LOTES.map(id=>plan.lots.find(L=>L.id===id)).filter(Boolean).map((L,i)=>({...L,id:i}))};const ps=plan.lots.flatMap(L=>L.parts),M=2*CELL;
  const x0=Math.min(...ps.map(p=>p.x))-M,z0=Math.min(...ps.map(p=>p.y))-M,x1=Math.max(...ps.map(p=>p.x+p.w))+M,z1=Math.max(...ps.map(p=>p.y+p.h))+M;
  vacio=new Uint8Array(city.W*city.H);for(let y=0;y<city.H;y++)for(let x=0;x<city.W;x++){const cx=(x+.5)*CELL,cz=(y+.5)*CELL;if(cx<x0||cx>x1||cz<z0||cz>z1)vacio[y*city.W+x]=1;}}
 world=buildWorld(city,{plan,vacio,downtown,nature,vehicle:type=>buildVehicle(type,vr,carModels),furniture:furniture||office?{...(furniture||{}),...(office||{})}:null,arboles:!CIUDAD_LIMPIA,mobiliario:!plan.equipamiento});lap('ciudad');
 // (con el plano, faroles, bancas, cebras, árboles… los pone su contrato —plano3d.js—: ni la ciudad, ni la isla ni los barrios los ponen por su cuenta)
 ISLA3D.faroles=!plan.equipamiento;
 // La gente de la calle: la misma cantidad que en el prototipo (crowd por jugador, los dos equipos).
 crowd=createCitizens(world,{count:0,/* (la gente de la calle es la de la sociedad: sociedad3d.js) */seed:seed.value,templates:characters,seats:world.benchSeats});world.group.add(crowd.group);lap('gente calle');
 traffic=createTraffic(world,{seed:seed.value,models:carModels,plan});world.group.add(traffic.group);lap('tráfico');
 // La isla alrededor: playa, montañas y mar; los pueblos, casas, senderos, globo y parapente salen del plano (etapa 9).
 island=buildIsland(city,{plan,buildings,plants,nature,furniture:furniture||office?{...(furniture||{}),...(office||{})}:null});world.group.add(island.group);lap('isla');
 // Los barrios residenciales de las manzanas de la montaña: edificios como los de la ciudad, con su parque alrededor.
 barrios=createBarrios(PRUEBA?{...plan,isla:{...plan.isla,barrios:[]}}:plan,{downtown,nature,furniture:furniture||office?{...(furniture||{}),...(office||{})}:null,ocultar:island.rampaEn,mobiliario:!plan.equipamiento});world.group.add(barrios.group);lap('barrios');
 // La gente de la isla rodea los edificios de los barrios (y los árboles y faroles de sus jardines).
 // Las casas de las manzanas de la montaña, con su jardín.
 // (los grafitis guardados en el plano —'fuga.grafitis', engine/grafiti.js—: cada uno, en su paño de muro)
 // (2026-11-21: vienen de la base —lib/pinturaGuardada.js—, conciliados con las paredes de este plano; llegan cuando llegan)
 // (el recuadro de la pared que se pinta —lib/recuadro3d.js; 2026-11-24, Miguel: «cuando paso por una pared, quiero ver un
 // recuadro donde podré hacer pixel art»—; una pared de adentro que da a otra zona del mismo departamento abierto no es pared)
 const todasLasParedes=[...paredesDeLaCiudad(plan),...paredesDeCasas(plan)];/* (y las de las casas del monte —engine/casas-muros.js—) */paredesCasa=new Map(todasLasParedes.filter(w=>w.casa!=null).map(w=>[w.numero,w]));paredes=todasLasParedes;paredFija=paredBajo=null;cajasLotes=plan.lots.flatMap(L=>L.levels?.length?(L.parts||[]).map(p=>({id:L.id,x0:p.x,x1:p.x+p.w,z0:p.y,z1:p.y+p.h,y1:L.floors*3+(world.lots.get(L.id)?.raise||0)+.6})):[]);recuadro?.dispose();recuadro=createRecuadro(todasLasParedes,{abierta:w=>{if(w.clase!=='interior')return false;const L=plan.lots[w.lote],lv=L?.levels?.[w.nivel],q=lv?.rooms.find(r=>r.id===w.cuarto);if(!q||q.unit==null)return false;
  const x=w.c.x-w.n[0]*.3,z=w.c.z-w.n[1]*.3;return lv.rooms.some(r=>r!==q&&r.unit===q.unit&&r.abierto&&q.abierto&&x>r.x&&x<r.x+r.w&&z>r.y&&z<r.y+r.h);}});world.group.add(recuadro.group);pared.value=null;/* (la proyección de la cuadrícula: se viste lo que ya hay; lo que se arme después, al pintar) */requestAnimationFrame(()=>recuadro?.vestir(scene));
 grafitis?.dispose();grafitis=null;seleccion=[];seleccionN.value=0;adentroSel.value=false;cargarPintura();
 casas=createCasas(PRUEBA?{...plan,isla:{...plan.isla,casas:[]}}:plan,{nature,nature2,rampaEn:island.rampaEn});world.group.add(casas.group);world.piezas?.agregar(casas.piezas,casas.refrescarPiezas);/* (el jardín de cada casa —cerca, buzón, caminito, lo plantado en su lote—, al catálogo, con su casa) */lap('casas');
 // Las casas armadas (vivienda3d.js): se entra, se sube y se ve por las ventanas.
 viviendas=createHouses((PRUEBA?[]:plan.isla?.casas||[]).filter(c=>c.spec).map(itemDeCasa),{kit:kitCasas()});world.group.add(viviendas.group);world.piezas?.agregar(viviendas.piezas,viviendas.refrescarPiezas);/* (las casas, al catálogo —lib/piezas3d.js—) */lap('viviendas');
 // (lo que queda entero detrás de la niebla no se dibuja: las casas del monte, por baldosas —niebla3d.js—)
 niebla=crearNiebla([viviendas.group]);// (el plano se suma al dibujarlo, más abajo)
 // La vegetación y el equipamiento del plano, por el contrato del 2D con el 3D (src/engine/contrato3d.js): cada cosa en
 // su lugar, con su giro y su medida, sobre el suelo del 3D. window.__contrato.revisar() compara lo dibujado con el plano.
 // (el suelo: el piso que hay justo encima del terreno —adentro de una casa del monte, su planta baja; afuera, el terreno—)
 const sueloPlano=(x,z)=>{const g=groundHere(x,z,0);return groundHere(x,z,g+1);};
 planoVista=dibujarPlano(plan,{kits:{nature2,plants},suelo:sueloPlano});world.group.add(planoVista.group);lap('plano 3d');niebla=crearNiebla([viviendas.group,planoVista.group]);
 {const pv=planoVista;window.__contrato={esperado:pv.esperado,registro:pv.registro,choques:pv.choques,collide:pv.collide,revisar:()=>revisarContrato(pv.esperado,pv.registro),
  // suelo(n): n puntos al azar (fijo) por zona caminable —calles del monte, playa, monte natural, veredas de la ciudad—
  suelo:(n=300)=>{let q=7;const rnd=()=>(q=(q*16807)%2147483647)/2147483647,cs=plan.isla.cells,pts=[],W=world.size;
   for(let i=0;i<n;i++){const c=cs[Math.floor(rnd()*cs.length)],x=(c.x+rnd())*CELL,z=(c.y+rnd())*CELL,t=c.carretera?'calle monte':c.zona==='playa'?'playa':c.zona==='montaña'&&!c.lote?'monte':c.zona==='pradera'&&!c.lote?'pradera':null;if(t)pts.push([t,x,z]);}
   const enLote=(x,z)=>plan.lots.some(L=>L.parts.some(p=>x>=p.x&&x<=p.x+p.w&&z>=p.y&&z<=p.y+p.h));// (plan.map.kind no marca los lotes)
   for(let i=0;i<n/3;i++){const x=rnd()*W.w,z=rnd()*W.h,k=city.kind[Math.floor(z/CELL)*city.W+Math.floor(x/CELL)];if((k===0||k===1)&&!enLote(x,z))pts.push(['ciudad',x,z]);}
   return revisarSuelo({scene,suelo:(x,z)=>groundHere(x,z,0),puntos:pts});},
  // andenes(): lo de la vereda, sobre el andén dibujado (no en el asfalto)
  andenes:()=>{const meshes=[];scene.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&o.visible&&!o.material?.transparent)meshes.push(o);});const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),W=world.size;
   const arriba=(x,z)=>{const g=groundHere(x,z,0);ray.set(new THREE.Vector3(x,g+1.5,z),down);const h=ray.intersectObjects(meshes,false)[0];return h?h.point.y:null;};
   const ejes=(plan.isla?.carreteras||[]).filter(c=>c.tipo==='grilla'&&c.puntos).flatMap(c=>c.puntos.slice(1).map((b,i)=>({a:c.puntos[i],b})));
   return revisarAndenes({esperado:pv.esperado,plan,ejes,arriba,enCiudad:(x,z)=>x>=0&&z>=0&&x<=W.w&&z<=W.h,pisoCiudad:(x,z)=>world.floorAt(x,z,0)});}};}
 island.portal=casas.portal;// por la puerta de la cerca de los lotes
 island.jardin=casas.jardin;// los vecinos también visitan los jardines
 island.visita=viviendas.visita;// …y entran a las casas armadas a sentarse en el sofá o a acostarse en una cama
 island.sueloCasa=(x,z,feet)=>viviendas.floorAt(x,z,feet??island.ground(x,z)+.4);// el piso de adentro (feet: la planta en que está)
 island.bloqueo=(x,z)=>{const g=island.ground(x,z);return casas.collide(x,z,.3)||viviendas.dentro(x,z,g+1)||viviendas.collide(x,z,.3,true,g)||barrios.dentro(x,z,g+1)||barrios.collide(x,z,.3,true,g);};
 // Y nadie aparece ni va a un lugar adentro de uno.
 {const spot0=island.spot;island.spot=(...a)=>{for(let i=0;i<20;i++){const q=spot0(...a);if(!q||!island.bloqueo(q.x,q.z))return q;}return null;};}
 // Gente en la isla (playa, montaña, casas): para que afuera de la ciudad tampoco se delate nadie por estar solo.
 folk=createIslandFolk(world,island,{count:CIUDAD_LIMPIA?0:Math.min(40,8+4*team.value),seed:seed.value,templates:characters});world.group.add(folk.group);lap('gente isla');
 // (los animales: del monte, de granja, perros con la gente y los de mar; animals3d.js)
 animals=createAnimals(world,island,crowd,animalKit,{seed:seed.value});world.group.add(animals.group);lap('animales');
 // (la gente de adentro de los edificios: todavía nadie, la ciudad va sola —CIUDAD_LIMPIA—)
 indoor=createIndoor(world,{civil:CIUDAD_LIMPIA?[]:characters,police:[],seed:seed.value});world.group.add(indoor.group);lap('adentro');
 // (LAS CAPAS —capas3d.js, 2026-11-26, Miguel: «poder desarmar la ciudad de forma fácil»—: cada sistema con la suya; lo de adentro de
 // cada uno ya trae la propia)
 etiquetar(crowd.group,'gente');etiquetar(folk.group,'gente');etiquetar(traffic.group,'trafico');etiquetar(island.group,'isla');etiquetar(barrios.group,'barrios');
 // (la calle, los árboles, la isla y los barrios, al catálogo —capas3d filasDeCapas—: una fila por farol, banca, árbol… con su lugar)
 for(const raiz of [world.group,island?.group,barrios?.group].filter(g=>g&&(g===world.group||g.parent!==world.group))){const F=filasDeCapas(raiz);world.piezas?.agregar(F.filas,F.refrescar);}
 etiquetar(recuadro.group,'pintura');etiquetar(casas.group,'casas:jardines');etiquetar(viviendas.group,'casas');etiquetar(animals.group,'animales');etiquetar(indoor.group,'gente');
 scene.add(world.group);sinDeLaDireccion();
makeAvatar();lap('muñeco');
 // (las casas del 3D: sólo las que tienen plano de casa)
 const conPlano=(plan.isla?.casas||[]).map((c,i)=>c.spec?i:-1).filter(i=>i>=0);
 acciones=createAcciones({plan,world,player,avatar:()=>avatar,viviendas:()=>viviendas,alVentana:(k,abierta)=>anotar('ventanas',k,abierta)});accionTexto.value='';
 // (lo que quedó abierto la última vez en esta ciudad: las ventanas, por su clave; las puertas, por su lugar)
 estado=cargarEstado(seed.value,team.value);armarSalones();armarCalcasCiudad();
 // (lo que se ve por las aberturas lo decide el motor —engine/portales.js—: la cámara y lo abierto, del estado del mundo)
 // (2026-11-22, Miguel: «sí, las casas»: con las aberturas de las casas del monte —engine/portales.js aberturasDeCasas—; lo que
 // da para ellas lo aplica vistaCasas: sus vidrios marcados y, de cada casa, sólo los cuartos que se ven —la casa donde está la
 // cámara, entera—)
 const deCasas=viviendas?aberturasDeCasas(viviendas.houses):[];
 const vistaCasas=(v,cam)=>{if(!viviendas?.setInteriores)return;const sel=new Map(),ci=viviendas.houseAt(cam.position.x,cam.position.z);
  if(ci!=null&&viviendas.dentro(cam.position.x,cam.position.z,cam.position.y))sel.set(ci,null);
  for(const a of v.vistas){if(a.casa==null||sel.has(a.casa)&&sel.get(a.casa)===null)continue;if(!a.cuarto){sel.set(a.casa,null);continue;}const ids=sel.get(a.casa)||new Set();ids.add(a.cuarto.id);sel.set(a.casa,ids);}
  viviendas.setInteriores(sel);
  const m=new Map();if(verPortales)for(const [l,k] of [[v.vistas,'rojo'],[v.tapadas,'azul'],[v.chicas||[],'amarillo']])for(const a of l)if(a.casa!=null&&a.tipo==='ventana')m.set(a.clave,k);viviendas.setMarcas(m);};
 {const e=new THREE.Euler();world.setVista?.(cam=>{e.setFromQuaternion(cam.quaternion,'YXZ');const v=vistaDesde(plan,{x:cam.position.x,y:cam.position.y,z:cam.position.z,yaw:e.y,pitch:e.x,fov:cam.fov,aspect:cam.aspect,alto:renderer?.domElement?.clientHeight||innerHeight},{ventanas:abiertas(estado,'ventanas'),puertas:abiertas(estado,'puertas')},deCasas);vistaCasas(v,cam);return v;});}
 for(const k of abiertas(estado,'ventanas'))if(/^c\d+:v/.test(k))viviendas?.setVentana?.(k,true);else world.cortina?.(k,false);
 for(const k of abiertas(estado,'puertas')){const [x,z,y]=k.split(',').map(Number),p=puertasCerca(x,z,y,.4).find(q=>puertaClave(q)===k);if(p&&!p.abierta&&!p.trancada?.())alternarPuerta(p,false);}
 // (2026-11-22: en el paseo, toda vivienda está cerrada hasta que se compre —engine/propiedad.js—: su puerta trancada y lo
 // de adentro sin armar)
 // (?portales=1: las aberturas marcadas desde el arranque)
 if(route.query.portales!=null){world.portales?.(true);barrios.portales?.(true);verPortales=true;}
 if(!PRUEBA){const R=cerradurasDe(plan);trancar(R,conPlano);cerradoAlPasear=adentroCerrado(plan,R);world.setCerrados?.(cerradoAlPasear);}
 // (compilar los shaders ya, en paralelo, en vez de a la primera vez que cada cosa aparece en cámara: eso eran los tirones
 // al girar o al entrar a un edificio)
 // (2026-11-22, Miguel: «al entrar al 3D sigo teniendo un flash de cambio de color»: el color plano se ponía recién en
 // el bucle, después de compilar con los materiales de color, y los primeros cuadros salían con color. Ahora se pone acá,
 // antes de compilar: lo que se compila y lo primero que se ve ya es de color plano)
 colorPlano||(colorPlano=createColorPlano());colorPlano.aplicar(world.group);
 renderer.compileAsync?.(scene,camera).catch(()=>{});
 // (en la ciudad sola se aparece donde dice el plano —engine/aparecer.js—: el sitio del andén con menos gente. Todavía no
 // hay gente de verdad, así que es el más cercano al centro; cuando la haya, se le pasa acá)
 if(!PRUEBA){const a=aparecerEn(plan,[],{sitios:sitiosDe(plan)});if(a.ok)world.spawn={...world.spawn,x:a.x,z:a.z};}
 Object.assign(player,{x:world.spawn.x,z:world.spawn.z,feet:world.groundAt(world.spawn.x,world.spawn.z),vy:0});
 // (?pintables=1: sobre las fachadas cercanas, blanco lo que se pinta y gris lo que no —lib/grafitis3d.js—)
 mapaPint?.dispose();mapaPint=null;if(route.query.pintables!=null){mapaPint=createMapaPintable(plan,{x:player.x,z:player.z,radio:+route.query.pintables>1?+route.query.pintables:90});world.group.add(mapaPint.group);}
 if(PRUEBA){const L=plan.lots[0],d=L?.levels?.[0]?.doors?.find(d=>d.street);
  if(d){const mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2,h=Math.abs(d.y1-d.y0)<1e-6,adentro=L.parts.some(p=>(h?mx:mx+.5)>p.x&&(h?mx:mx+.5)<p.x+p.w&&(h?mz+.5:mz)>p.y&&(h?mz+.5:mz)<p.y+p.h),s=adentro?-1:1,
   ox=h?0:s,oz=h?s:0;world.spawn={x:mx+ox*2.5,z:mz+oz*2.5,yaw:Math.atan2(ox,oz)};Object.assign(player,{x:world.spawn.x,z:world.spawn.z,feet:world.groundAt(world.spawn.x,world.spawn.z)});}}
 euler.set(-.05,world.spawn.yaw,0);camera.quaternion.setFromEuler(euler);
 if(drone.value){Object.assign(dronePos,{x:world.spawn.x,y:30,z:world.spawn.z});euler.x=-.6;camera.quaternion.setFromEuler(euler);}
 world.setNight(night.value);traffic.setNight(night.value);island.setNight(night.value);barrios.setNight(night.value);viviendas.setNight(night.value);lightClock=0;
 // El minimapa: el mundo entero del plano (la isla, el monte con sus carreteras y casas, y la ciudad), el mismo de
 // /generador en la etapa de lotes. mapOff es la esquina de la isla, en casillas (queda negativa: la ciudad no es el origen).
 baseMap=document.createElement('canvas');const o=drawWorldStage(baseMap,plan,{cell:MAP_CELL,stage:3,fronts:false});mapOff={x:o.x0,y:o.y0};
 router.replace({query:{...route.query,jugadores:team.value,ciudad:seed.value}});
}
// Las puertas de las viviendas: la altura de cada una (el piso del apartamento o el de la casa) y las trancadas, que
// frenan al jugador a esa altura y cuyas hojas no se abren solas. Sólo abre el dueño.
function trancar(R,conPlano){cerraduras=R;
 for(const p of R.puertas){if(p.lote!=null)p.y=(world.lots.get(p.lote)?.raise||0)+(p.nivel||0)*3+.02;else{const h=viviendas?.houses?.[conPlano.indexOf(p.casa)];if(h)p.y=h.y+(h.plan.FLOOR0||0);}}
 const f=(x,z,y)=>!!cerraduras&&puertaTrancadaEn(cerraduras,x,z,y);world.setTrancadas?.(f);viviendas?.setTrancadas?.(f);island?.setTrancadas?.(f);}
const trancadoEn=(x,z,r,F)=>!!cerraduras&&trancada(cerraduras,x,z,r,F);
// (tFijo: con esa plantilla —al cambiarse de ropa, la misma persona con otra ropa—; si no, una al azar)
function makeAvatar(tFijo=null){
 if(avatar){scene.remove(avatar.holder);avatar.mixer.stopAllAction();avatar=null;}
 const lista=characters;if(!lista.length&&!tFijo)return;const t=tFijo||lista[Math.floor(Math.random()*lista.length)];avatar=makeCharacter(t,Math.random);avatar.lods=[];avatar.look=t.look;avatar.tpl=t;
 avatar.holder.visible=(third.value||fps.on)&&!drone.value;etiquetar(avatar.holder,'jugador');scene.add(avatar.holder);
 // La silueta: el mismo muñeco otra vez, de un color plano, dibujado sólo donde algo lo tapa (prueba de profundidad al
 // revés) y después de todo lo opaco. Así nunca se pierde detrás de una pared.
 // Pero la prueba al revés también da «tapado» contra el propio muñeco (la piel bajo la ropa, el casco bajo el pelo, las
 // caras de atrás) y la silueta salía a manchas encima de él. Por eso el muñeco se dibuja después de lo opaco y marca
 // en el stencil (1) los píxeles donde se ve; la silueta no se pinta ahí. Sus materiales son copias: los de la
 // plantilla los comparte la gente de la calle.
 avatar.holder.traverse(o=>{if(!o.isMesh||o.userData.silueta)return;o.renderOrder=998;avatar.fadeMats||(avatar.fadeMats=[]);
  o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();
  for(const m of [o.material].flat()){Object.assign(m,{stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp});avatar.fadeMats.push(m);}});
 avatar.holder.traverse(o=>{if(!o.isSkinnedMesh||o.userData.silueta)return;const m=new THREE.MeshBasicMaterial({color:'#f2c14e',transparent:true,opacity:.55,depthFunc:THREE.GreaterDepth,depthWrite:false,fog:false,stencilWrite:true,stencilRef:1,stencilFunc:THREE.NotEqualStencilFunc,stencilZPass:THREE.KeepStencilOp});
  (avatar.silMats||(avatar.silMats=[])).push(m);const sil=new THREE.SkinnedMesh(o.geometry,m);sil.bind(o.skeleton,o.bindMatrix);sil.userData.silueta=true;sil.renderOrder=999;sil.frustumCulled=false;sil.castShadow=false;sil.position.copy(o.position);sil.quaternion.copy(o.quaternion);sil.scale.copy(o.scale);o.parent.add(sil);
  sil.onBeforeRender=()=>{if(sil.geometry!==o.geometry)sil.geometry=o.geometry;};});
 if(view.value==='primera'){fps.on=true;fps.enter();}}
function otherCity(){seed.value=pickCity(team.value);load();}
function setTeam(t){team.value=t;seed.value=pickCity(t);load();}

// El piso: el de la ciudad adentro (con sus veredas); afuera, el terreno de la isla.
// Dentro de la ciudad el piso depende de a qué altura se viene (planta baja, escalera o un piso de arriba).
const groundHere=(x,z,feet=0)=>{const sz=world.size;if(x>=0&&z>=0&&x<=sz.w&&z<=sz.h)return world.floorAt(x,z,feet);const b=barrios?.floorAt(x,z,feet)??viviendas?.floorAt(x,z,feet);return b??island.ground(x,z,feet);};
// ---------- Primera persona, como un shooter (2026-10-14) ----------
// Lo que hacen los FPS (Call of Duty y compañía): un FOV propio (75°) que se abre unos grados al correr, suave; el
// balanceo al caminar en ocho —arriba-abajo al paso y de lado a medio paso—, chico para no marear; la cámara se inclina
// apenas al moverse de costado; al caer de un salto, un golpe que se recupera con resorte. Y el cuerpo propio visible
// («full body awareness»): el muñeco va debajo de la cámara mirando hacia donde se mira, sin la cabeza (el hueso Head a
// escala 0 se lleva pelo y sombrero), así al mirar abajo se ven el pecho, las piernas y los pies caminando.
const FPS_FOV=75,FPS_RUN_FOV=83,FPS_NEAR=.05;
const fps={on:false,fov:FPS_FOV,roll:0,dip:0,dipV:0,amp:0,head:null,arms:[],sil:[],
 enter(){if(!avatar)return;avatar.holder.visible=true;this.head=null;this.sil=[];this.arms=[];avatar.holder.traverse(o=>{if(o.isBone&&/^Head$/.test(o.name))this.head=o;if(o.userData.silueta){o.visible=false;this.sil.push(o);}});camera.near=FPS_NEAR;camera.updateProjectionMatrix();
 },
 leave(){if(this.head)this.head.scale.setScalar(1);for(const b of this.arms)b.scale.setScalar(1);this.arms=[];for(const o of this.sil)o.visible=true;this.sil=[];camera.near=.15;camera.fov=72;this.fov=FPS_FOV;camera.rotation.z=0;camera.updateProjectionMatrix();},
 step(dt,moving,landed){
  const run=moving&&player.run,e=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');
  // (la amplitud del balanceo entra y sale con el movimiento, para que no salte al arrancar o frenar)
  this.amp+=((moving&&player.ground?(run?1.4:1):0)-this.amp)*Math.min(1,dt*8);
  const by=Math.abs(Math.sin(player.bob))*.05*this.amp,bx=Math.sin(player.bob*.5)*.035*this.amp*(run?1.2:1);
  // (el golpe al caer: un resorte amortiguado)
  if(landed)this.dipV-=landed*2.2;this.dipV+=(-this.dip*90-this.dipV*14)*dt;this.dip+=this.dipV*dt;
  // (inclinación de costado: A/D, como mucho 1,5°)
  const side=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
  this.roll+=(-side*.026-this.roll)*Math.min(1,dt*6);
  const goal=run?FPS_RUN_FOV:FPS_FOV;this.fov+=(goal-this.fov)*Math.min(1,dt*10);if(Math.abs(camera.fov-this.fov)>.01){camera.fov=this.fov;camera.updateProjectionMatrix();}
  const fx=-Math.sin(e.y),fz=-Math.cos(e.y),rx=Math.cos(e.y),rz=-Math.sin(e.y);
  camera.position.set(player.x+rx*bx,player.feet+EYE-by+this.dip,player.z+rz*bx);
  camera.rotation.set(e.x,e.y,this.roll,'YXZ');
  // El cuerpo: debajo de la cámara, un poco atrás (la cámara queda a la altura de los ojos, delante del cuello) y mirando
  // hacia donde se mira.
  // (al mirar abajo el cuerpo se corre más atrás: si no, se ve el cuello desde arriba en vez del pecho y los pies)
  if(avatar){const h=avatar.holder,back=.14+.3*Math.max(0,-e.x-.3);h.visible=true;h.position.set(player.x-fx*back,player.feet,player.z-fz*back);h.rotation.y=e.y+Math.PI;
   moveCharacter(avatar,moving?(run?'run':'walk'):'idle',moving?(run?RUN:WALK)/3.5:0,dt);if(this.head)this.head.scale.setScalar(1e-4);for(const b of this.arms)b.scale.setScalar(1e-4);}
 },
 };
// Un paso del jugador (mx, mz: lo que avanza en este cuadro), con los choques. (ayudaEsquinas: en false, como antes —para
// comparar en las pruebas: __demo.ayudaEsquinas—)
let ayudaEsquinas=true;
// Las puertas que se abren y cierran con E (2026-10-18): las de los edificios, los barrios, las casas del monte y las de
// la isla, cerca de (x, z) a la altura de los pies (cada una: {cx, cz, cy, seg, a, abierta, alternar, trancada}).
function puertasCerca(x,z,F,r=1.5){return [...(world?.puertasCerca?.(x,z,F,r)||[]),...(barrios?.puertasCerca?.(x,z,F,r)||[]),...(viviendas?.puertasCerca?.(x,z,F,r)||[]),...(island?.puertasCerca?.(x,z,F,r)||[])];}
// la más cercana que se puede abrir o cerrar (no las trancadas: esas se fuerzan)
function puertaParaE(){let best=null,bd=1.3;for(const p of puertasCerca(player.x,player.z,player.feet,1.6)){if(p.trancada())continue;const d=distSeg(player.x,player.z,p.seg);if(d<bd){bd=d;best=p;}}return best?{p:best,d:bd}:null;}
// (todas las hojas de esa puerta —la doble de calle tiene dos—: abiertas o cerradas juntas)
// (y se anota en el estado del mundo: queda así al volver —anotar=false al reponer lo guardado—)
function alternarPuerta(p,anota=true){const on=!p.abierta;for(const q of puertasCerca(p.cx,p.cz,p.cy,.3))if(Math.hypot(q.cx-p.cx,q.cz-p.cz)<.1&&q.abierta!==on)q.alternar();if(anota)anotar('puertas',puertaClave(p),on);}
const distSeg=(x,z,[ax,az,bx,bz])=>{const dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l));return Math.hypot(ax+dx*t-x,az+dz*t-z);};
// (¿hay una pared en (x, z) a la altura del jugador? la ciudad, los barrios, las casas y sus cercas)
const enPared=(x,z)=>world.collide(x,z,RADIUS,false,player.feet)||barrios.collide(x,z,RADIUS,false,player.feet)||viviendas.collide(x,z,RADIUS,false,player.feet)||casas.collide(x,z,RADIUS);
function caminar(mx,mz){
 // Si ya está metido en algo (una persona, un contenedor, un vehículo), puede moverse libremente hasta salir: sólo
 // las paredes lo frenan. Si no, nada se atraviesa.
 // Afuera de la ciudad se camina por la isla: playa, agua baja, praderas y montañas (no el agua honda ni el vacío).
 const up=player.feet>1,F=player.feet;
 // (2026-10-16: lo que queda más alto que ALCANCE —el salto más un escalón, la misma regla que los muebles del 2D— no se
 // sube caminando: el muro de una terraza del monte frena; antes se subía cualquier altura de a poco)
 const alto=(x,z)=>groundHere(x,z,F)>F+ALCANCE;
 // (una puerta cerrada —menos de 60 % abierta— frena como una pared: su hoja, de la bisagra a la otra punta)
 const cerradas=puertasCerca(player.x,player.z,F,2.5).filter(p=>p.choque!==false&&p.a<.6),puertaEn=(x,z)=>cerradas.some(p=>distSeg(x,z,p.seg)<RADIUS);
 const blocked=(x,z)=>alto(x,z)||puertaEn(x,z)||divisionEn(x,z,RADIUS,F)||trancadoEn(x,z,RADIUS,F)||!island.walkable(x,z,F)||world.collide(x,z,RADIUS,true,F)||!!planoVista?.collide(x,z,RADIUS,F)||barrios.collide(x,z,RADIUS,true,F)||viviendas.collide(x,z,RADIUS,true,F)||casas.collide(x,z,RADIUS)||indoor.blocks(x,z,RADIUS,F)||!up&&(crowd.blocks(x,z,RADIUS)||folk.blocks(x,z,RADIUS)||traffic.blocks(x,z,RADIUS,F));
 const hit=blocked(player.x,player.z)?(x,z)=>alto(x,z)||trancadoEn(x,z,RADIUS,F)||!island.walkable(x,z,F)||world.collide(x,z,RADIUS,false,F)||barrios.collide(x,z,RADIUS,false,F)||viviendas.collide(x,z,RADIUS,false,F)||casas.collide(x,z,RADIUS):blocked;
 // De a un eje por vez: así se resbala por las paredes en vez de quedar pegado. (2026-10-18, Miguel: «por los pasillos
 // angostos es difícil entrar y salir de una casa»): si así casi no avanza —trabado contra el canto de un marco o una
 // esquina—, el mismo paso girado de a 15° hasta 75°: uno de los dos lados queda libre y se mete por la puerta. Contra una
 // pared de frente no resbala: girado hasta 75° sigue entrando en ella.
 const x=player.x,z=player.z;if(!hit(x+mx,z))player.x+=mx;if(!hit(player.x,z+mz))player.z+=mz;
 if(!ayudaEsquinas||(player.x-x)**2+(player.z-z)**2>.09*(mx*mx+mz*mz))return;
 for(const a of [.26,.52,.79,1.05,1.31])for(const sg of [1,-1]){const c=Math.cos(a),sn=Math.sin(a)*sg,k=Math.max(.5,c),rx=(mx*c-mz*sn)*k,rz=(mx*sn+mz*c)*k;if(!hit(x+rx,z+rz)){player.x=x+rx;player.z=z+rz;return;}}}
// ENCIMA DE UN VEHÍCULO (2026-11-27, Miguel: «empecemos con las colisiones… si me subo a un bus y me quedo quieto, el bus debería
// arrastrarme, como que yo quedo encima»): los vehículos son cajas sólidas con techo (engine/trafico.js blocks, sobre, alLado). Parado o
// saltando sobre un techo, el jugador va guardado en el marco del vehículo —su lugar en él y el rumbo—, y en cada cuadro vuelve a ese lugar
// con el vehículo donde quedó: el vehículo lo lleva, y si gira, la vista gira con él. Caminar encima mueve ese lugar; salirse del borde lo deja
// caer. Para subirse: pegado al costado de uno con techo a no más de 3,3 m, E (o R si E ya hace otra cosa) «Subirse al techo».
let encima=null;// {v, lx, lz (su lugar en el vehículo), yaw, top}
function llevarEncima(){if(!encima)return;const {v}=encima;if(!traffic?.vehicles.includes(v)){encima=null;return;}const s=Math.sin(v.yaw),c=Math.cos(v.yaw),nx=v.x+encima.lx*c+encima.lz*s,nz=v.z-encima.lx*s+encima.lz*c;
 if(Math.hypot(nx-player.x,nz-player.z)>4){encima=null;return;}/* (el vehículo reapareció lejos: el jugador se queda y cae) */
 player.x=nx;player.z=nz;const top=(v.y||0)+v.alto;if(player.ground)player.feet=top;else player.feet+=top-encima.top;encima.top=top;
 let dy=v.yaw-encima.yaw;dy-=Math.round(dy/(2*Math.PI))*2*Math.PI;encima.yaw=v.yaw;if(dy){euler.setFromQuaternion(camera.quaternion,'YXZ');euler.y+=dy;camera.quaternion.setFromEuler(euler);}}
function guardarEncima(t){if(!t){encima=null;return;}const v=t.v,s=Math.sin(v.yaw),c=Math.cos(v.yaw),rx=player.x-v.x,rz=player.z-v.z;encima={v,lx:rx*c-rz*s,lz:rx*s+rz*c,yaw:v.yaw,top:t.y};}
function trepar(t){if(!t)return;player.x=t.x;player.z=t.z;player.feet=t.y;player.vy=0;player.vx=player.vz=0;player.ground=true;guardarEncima({v:t.v,y:t.y});accionCerca=null;accionReloj=0;}
// ELEGIR QUÉ PINTAR, CAMINANDO (2026-11-27, Miguel: «caminando por la ciudad, presiono Shift y se le pone contorno verde al edificio, bus
// o carro —si es el dueño— para indicar que quiere pintar ese lugar… al hacer clic sale un mensaje: ¿quieres pintar este edificio, carro o
// bus? con una vista a la derecha rotando sobre su eje… al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar»).
// Mayús QUIETO (con las flechas, Mayús es correr): lo que hay en el centro de la vista, a MIRA.lejos m o menos —un edificio, una casa del
// monte, un bus (son públicos) o un carro tuyo— queda con su contorno verde (gris si no se puede: un carro ajeno) y abajo, «Clic · pintar…».
// El clic abre la pregunta con la vista que gira (otra cámara, dibujada en el recuadro de la derecha); «Sí, pintar» entra al modo de
// siempre de ese edificio —ver sólo ese y elegir sus partes— (entrarEdificio, entrarCasa).
const MIRA={lejos:45,paso:.5,verde:'#2ee88a',gris:'#9aa3a8'};
let mirado=null,contornoMira=null,camVista=null,vistaAng=0,contornoPass=null,siluetaMira=null;const pregunta=ref(null),cajaVista=ref(null),miraTexto=ref('');
// (el rayo del centro de la vista contra los vehículos —su caja girada—, los edificios y las casas: lo más cerca)
function objetivoMirado(){const o=camera.position,d=new THREE.Vector3();camera.getWorldDirection(d);let mejor=null;
 // (LOS INTERIORES —2026-11-27, Miguel: «lo mismo para interiores»—: adentro de un apartamento, lo que se pinta es ese apartamento —sus paredes de
 // adentro, en la casa de muñecas—, mire hacia donde mire)
 const D=deptoDelJugador(),adentro=D&&paredes.some(deDepto(D))?{t:0,tipo:'depto',D,puede:true,nombre:nombreDepto(D),donde:edificioNombre(D.lote)}:null;/* (sin paredes de adentro que se pinten, no; un vehículo al que se apunte gana —tu carro en el salón del concesionario—) */
 for(const v of traffic?.vehicles||[]){if(v.group?.visible===false)continue;const dx=v.x-o.x,dz=v.z-o.z;if(dx*dx+dz*dz>MIRA.lejos*MIRA.lejos)continue;const s=Math.sin(v.yaw),c=Math.cos(v.yaw),y0=v.y||0;
  // (el rayo en el marco del vehículo: el método de las losas)
  const L=(px,py,pz)=>[(px)*c-(pz)*s,py,(px)*s+(pz)*c],P=L(o.x-v.x,o.y-y0,o.z-v.z),D=L(d.x,d.y,d.z),mn=[-v.wid/2,0,-v.len/2],mx=[v.wid/2,v.alto,v.len/2];let t0=0,t1=MIRA.lejos,ok=true;
  for(let k=0;k<3&&ok;k++){if(Math.abs(D[k])<1e-9){if(P[k]<mn[k]||P[k]>mx[k])ok=false;continue;}let a=(mn[k]-P[k])/D[k],b=(mx[k]-P[k])/D[k];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)ok=false;}
  if(ok&&(!mejor||t0<mejor.t)){const bus=v.type==='bus';mejor={t:t0,tipo:'vehiculo',v,puede:bus,nombre:bus?`el bus${v.linea&&traffic.lineas?.[v.linea.k]?' de la línea '+traffic.lineas[v.linea.k].nombre:''}`:'este carro',por:bus?null:'Este carro no es tuyo: los carros son de su dueño, los buses de todos.'};}}
 for(const x of exhibidos||[]){if(!esMio(estado,x.id))continue;const M=carroDe(x.modelo),v={x:x.x,z:x.z,yaw:x.ry||0,y:(world.lots.get(x.lote)?.raise||0),len:M.largo,wid:M.ancho,alto:M.alto};const s=Math.sin(v.yaw),c=Math.cos(v.yaw),L=(px,py,pz)=>[px*c-pz*s,py,px*s+pz*c],P=L(o.x-v.x,o.y-v.y,o.z-v.z),D=L(d.x,d.y,d.z),mn=[-v.wid/2,0,-v.len/2],mx=[v.wid/2,v.alto,v.len/2];let t0=0,t1=MIRA.lejos,ok=true;
  for(let k=0;k<3&&ok;k++){if(Math.abs(D[k])<1e-9){if(P[k]<mn[k]||P[k]>mx[k])ok=false;continue;}let a=(mn[k]-P[k])/D[k],b=(mx[k]-P[k])/D[k];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)ok=false;}
  if(ok&&(!mejor||t0<mejor.t))mejor={t:t0,tipo:'vehiculo',v,puede:true,nombre:`tu ${M.nombre}`,mio:x};}
 if(D){const v=mejor?.v,enCuarto=v&&cuartosDe(D).some(r=>v.x>r.x-.5&&v.x<r.x+r.w+.5&&v.z>r.y-.5&&v.z<r.y+r.h+.5);return enCuarto?mejor:adentro;}/* (adentro, el vehículo mirado si está en ese cuarto —tu carro en el salón; uno de afuera, a través de la pared, no— o el cuarto; no los edificios de afuera) */
 // (los edificios y las casas: se avanza por el rayo hasta dar con uno, por debajo de su techo)
 for(let t=1;t<Math.min(MIRA.lejos,mejor?mejor.t:Infinity);t+=MIRA.paso){const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;if(y<-1)break;
  const k=world.lotAt(x,z);if(k>=0){const W=world.lots.get(k),top=(W?.raise||0)+(plan.lots[k]?.floors||1)*3+.5;if(y<=top&&plan.lots[k]?.parts?.length){mejor={t,tipo:'edificio',lote:k,puede:true,nombre:(n=>n==='Este edificio'?'este edificio':`«${n}»`)(edificioNombre(k))};/* (el mismo nombre que el modo pintar y el modo edificio: edificioNombre) */break;}}
  const i=viviendas?.houseAt?.(x,z);if(i!=null){const h=viviendas.houses[i];if(y<=h.y+h.alto+.3){mejor={t,tipo:'casa',casa:i,puede:true,nombre:'esta casa'};break;}}}
 return mejor;}
// (el contorno: las aristas de las cajas de lo mirado, verdes —o grises—, que se ven también a través de lo que lo tape, y un velo tenue)
// (lo de un «departamento»: el de un apartamento, sus cuartos y sus paredes de adentro; el de un cuarto sin departamento —un local, una oficina,
// una zona común—, ese cuarto solo: como engine/murales.js, que junta las de adentro por departamento o, si no hay, por cuarto)
const deDepto=D=>w=>w.clase==='interior'&&w.lote===D.lote&&w.nivel===D.nivel&&(D.unidad!=null?w.unidad===D.unidad:w.cuarto===D.cuarto);
const cuartosDe=D=>{if(D.casa!=null){/* (una casa: el rectángulo de sus paredes de adentro de ese piso) */const ps=paredes.filter(deDepto(D)).flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});if(!ps.length)return [];
  const xs=ps.map(p=>p[0]),zs=ps.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...zs);return [{x,y,w:Math.max(...xs)-x,h:Math.max(...zs)-y}];}
 return (plan.lots[D.lote]?.levels?.[D.nivel]?.rooms||[]).filter(r=>D.unidad!=null?r.unit===D.unidad:r.id===D.cuarto);};
const mismoDepto=(a,b)=>a.lote===b.lote&&a.nivel===b.nivel&&a.unidad===b.unidad&&a.cuarto===b.cuarto;
const CUARTO={casa:'esta casa por dentro',local:'el local',oficina:'la oficina',bano:'el baño',sanitario:'el baño',deposito:'el depósito',vestibulo:'el vestíbulo',recepcion:'la recepción',abierta:'la oficina abierta',reuniones:'la sala de reuniones',cocineta:'la cocineta',boveda:'la bóveda',ropas:'el cuarto de ropas',sala_cocina:'la sala-cocina',dormitorio:'el dormitorio',habitacion:'la habitación',habitacion_h:'la habitación',entrada:'la entrada',secretaria:'la secretaría',aula:'el aula',comedor:'el comedor',sala_prof:'la sala de profesores',celda:'la celda',interrogatorio:'la sala de interrogatorio',prestamo:'el préstamo',estanteria:'la estantería',infantil:'la sala infantil',lectura:'la sala de lectura',archivo:'el archivo',urgencias:'urgencias',consultorio:'el consultorio',enfermeria:'la enfermería'};
function nombreDepto(D){if(D.unidad!=null)return `el apto ${D.unidad}`;const L=plan.lots[D.lote];if(D.tipo==='local'&&L?.shopName)return `el local «${L.shopName}»`;return CUARTO[D.tipo]||'este cuarto';}
function pisoDepto(D){const ps=paredes.filter(deDepto(D));return ps.length?Math.min(...ps.map(w=>w.y0)):(world.lots.get(D.lote)?.raise||0)+D.nivel*3;}
function cajasDe(m){if(m.tipo==='depto'){const D=m.D,qs=cuartosDe(D),y=pisoDepto(D);return qs.map(r=>({x:r.x+r.w/2,z:r.y+r.h/2,y:y+CORTE.alto/2,w:r.w-.1,h:CORTE.alto-.05,d:r.h-.1,ry:0}));}
 if(m.tipo==='edificio'){const L=plan.lots[m.lote],y0=world.lots.get(m.lote)?.raise||0,alto=(L.floors||1)*3;return L.parts.map(p=>({x:p.x+p.w/2,z:p.y+p.h/2,y:y0+alto/2,w:p.w,h:alto,d:p.h,ry:0}));}
 if(m.tipo==='casa'){const ws=paredes.filter(w=>w.casa===m.casa),h=viviendas.houses[m.casa];if(!ws.length)return [{x:h.x,z:h.z,y:h.y+h.alto/2,w:6,h:h.alto,d:6,ry:h.ry}];const pts=ws.flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});
  const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),y0=Math.min(...ws.map(w=>w.y0)),y1=Math.max(...ws.map(w=>w.y0+w.alto))+1.2;return [{x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,y:(y0+y1)/2,w:Math.max(...xs)-Math.min(...xs),h:y1-y0,d:Math.max(...zs)-Math.min(...zs),ry:0}];}
 const v=m.v;return [{x:v.x,z:v.z,y:(v.y||0)+v.alto/2,w:v.wid+.08,h:v.alto+.08,d:v.len+.08,ry:v.yaw}];}
// (LA SILUETA —2026-11-27, Miguel: «que el verde sea de todo el exterior del edificio —paredes, escaleras de entrada, techo— y que sólo
// delinee la parte que se ve; no hacen falta las líneas de profundidad»—: del edificio, la casa o el vehículo, una copia armada sola
// —mundoDeLote, createHouses, autoAislado— con un material que no pinta nada, en la escena, y el contorno de su silueta (contornoPass); el
// apartamento, que se mira desde adentro, sigue con sus cajas)
// (¿lo mismo? el mismo edificio, casa, apartamento o vehículo —tu carro, por su id: su caja se arma de nuevo en cada mirada—)
const mismaMira=(a,b)=>!!a&&!!b&&a.tipo===b.tipo&&a.lote===b.lote&&a.casa===b.casa&&(a.mio||b.mio?a.mio?.id===b.mio?.id:a.v===b.v)&&(a.tipo!=='depto'||mismoDepto(a.D,b.D));
// (el velo —2026-11-27, Miguel: «que a las paredes les aplique un color verde semitransparente, para ver que se está seleccionando»—: la copia
// se dibuja verde y translúcida, un poco hacia la cámara —polygonOffset— para ganarle al original; lo que tapa un árbol la tapa a ella)
const matSilueta=new THREE.MeshBasicMaterial({color:MIRA.verde,transparent:true,opacity:.16,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8});
function soltarSilueta(){if(!siluetaMira)return;const S=siluetaMira;siluetaMira=null;scene.remove(S.cont.group);S.cont.dispose?.();if(contornoPass){contornoPass.selectedObjects=[];contornoPass.enabled=false;}}
// (el apartamento —o el cuarto, o la casa por dentro— para el velo y el borde: sus paredes de adentro como planos con sus huecos —puertas,
// ventanas—, en su cara —c más n por lo que sale—, mirando al cuarto; 2026-11-27, Miguel: «lo mismo para el apartamento por dentro»)
function paredesAdentro(D){const g=new THREE.Group(),up=new THREE.Vector3(0,1,0);
 for(const w of paredes.filter(deDepto(D))){const ry=Math.atan2(w.n[0],w.n[1]),t=new THREE.Vector3(Math.cos(ry),0,-Math.sin(ry)),n=new THREE.Vector3(w.n[0],0,w.n[1]),A=w.ancho/2;
  const sh=new THREE.Shape();sh.moveTo(-A,0);sh.lineTo(A,0);sh.lineTo(A,w.alto);sh.lineTo(-A,w.alto);sh.closePath();
  for(const h of w.huecos||[]){const p=new THREE.Path();p.moveTo(h.u0-A,h.y0);p.lineTo(h.u0-A,h.y1);p.lineTo(h.u1-A,h.y1);p.lineTo(h.u1-A,h.y0);p.closePath();sh.holes.push(p);}
  const o=new THREE.Mesh(new THREE.ShapeGeometry(sh),matSilueta);o.matrixAutoUpdate=false;o.matrix.makeBasis(t,up,n).setPosition(w.c.x+n.x*((w.sale||0)+.015),w.y0,w.c.z+n.z*((w.sale||0)+.015));g.add(o);}
 return {group:g,dispose:()=>g.traverse(o=>o.geometry?.dispose())};}
function ponerSilueta(m){soltarSilueta();let cont=null;try{if(m.tipo==='depto')cont=paredesAdentro(m.D);else if(m.tipo==='vehiculo')cont=autoAislado(m,{grilla:false});else if(m.tipo==='edificio')cont=mundoDeLote(m.lote);else if(m.tipo==='casa')cont=createHouses([itemDeCasa(plan.isla.casas[m.casa])],{kit:kitCasas()});}catch(e){console.warn('la silueta',e);}
 if(!cont||!contornoPass)return false;const mats=new Map();cont.group.traverse(o=>{if(o.isMesh||o.isInstancedMesh||o.isBatchedMesh){mats.set(o,o.material);o.material=matSilueta;o.castShadow=o.receiveShadow=false;}else if(o.isLine||o.isPoints||o.isSprite)o.visible=false;});
 const d0=cont.dispose;cont.dispose=()=>{for(const [o,mt] of mats)o.material=mt;d0?.();};/* (cada uno suelta lo suyo con sus materiales de vuelta) */
 scene.add(cont.group);siluetaMira={cont,m};contornoPass.visibleEdgeColor.set(m.puede?MIRA.verde:MIRA.gris);matSilueta.color.set(m.puede?MIRA.verde:MIRA.gris);contornoPass.selectedObjects=[cont.group];contornoPass.enabled=true;return true;}
function moverSilueta(){const S=siluetaMira;if(!S||S.m.tipo!=='vehiculo'||S.m.mio)return;const v=S.m.v,c=S.cont.group.children[0];if(c){c.position.set(v.x,v.y||0,v.z);c.rotation.set(v.pitch||0,v.yaw,0,'YXZ');}}
function ponerContorno(m){if(contornoMira){scene.remove(contornoMira);contornoMira.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});contornoMira=null;}if(siluetaMira&&!mismaMira(siluetaMira.m,m))soltarSilueta();if(!m)return;
 if(siluetaMira||ponerSilueta(m)){contornoMira=new THREE.Group();contornoMira.userData.m=m;return;}/* (con silueta, sin cajas) */
 const g=new THREE.Group(),col=m.puede?MIRA.verde:MIRA.gris;for(const b of cajasDe(m)){const box=new THREE.BoxGeometry(b.w+.06,b.h+.06,b.d+.06);
  const l=new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:col,depthTest:false,transparent:true,opacity:.95}));const f=new THREE.Mesh(box,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.06,depthWrite:false}));
  for(const o of [l,f]){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;o.renderOrder=20;g.add(o);}}g.userData.m=m;scene.add(g);contornoMira=g;}
// (cada cuadro: con Mayús quieto, busca lo mirado; el contorno de un vehículo lo sigue)
function pasoMira(pide){const quiere=(keys.has('ShiftLeft')||keys.has('ShiftRight'))&&!pide&&!drone.value&&!edificio.value&&!pintando.value&&!aBordo&&!pregunta.value&&!editor.value&&!taller.value;
 if(!quiere){if(mirado){mirado=null;ponerContorno(null);}return;}const m=objetivoMirado();
 const igual=mismaMira(m,mirado);if(!igual){mirado=m;ponerContorno(m);}
 else if(m?.tipo==='vehiculo'&&contornoMira){const b=cajasDe(m)[0];for(const o of contornoMira.children){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;}}}
function abrirPregunta(){if(!mirado)return;const m=mirado;controls?.unlock();mirado=null;ponerContorno(m);
 const B=cajasDe(m),xs=B.flatMap(b=>[b.x-b.w/2,b.x+b.w/2]),zs=B.flatMap(b=>[b.z-b.d/2,b.z+b.d/2]),ys=B.flatMap(b=>[b.y-b.h/2,b.y+b.h/2]);
 const c={x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,z:(Math.min(...zs)+Math.max(...zs))/2},r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),Math.max(...ys)-Math.min(...ys));
 vistaAng=Math.atan2(camera.position.x-c.x,camera.position.z-c.z);pregunta.value={...m,centro:c,radio:r,titulo:m.puede?`¿Quieres pintar ${m.nombre}?`:m.nombre[0].toUpperCase()+m.nombre.slice(1),texto:m.puede?(m.tipo==='depto'?`${m.donde}, piso ${m.D.nivel+1}. Lo vas a ver desde arriba, sin techo, y eliges las paredes de adentro que quieres pintar; las ventanas y las puertas quedan como están.`:m.tipo==='vehiculo'?'Lo pintado va sobre la carrocería; las ventanas, las ruedas y las luces quedan como están.':'Vas a verlo solo, girarlo y elegir las paredes que quieres pintar; las ventanas y las puertas quedan como están.'):m.por};armarVista(pregunta.value);}
function cerrarPregunta(){pregunta.value=null;ponerContorno(null);soltarVista();}
let pintarDesdeMira=false;// (el modo edificio abierto desde la pregunta: al salir, se vuelve a caminar —sin el modo pintar—)
function aceptarPregunta(){const q=pregunta.value;if(!q?.puede)return cerrarPregunta();cerrarPregunta();if(q.tipo!=='vehiculo')pintarDesdeMira=true;
 if(q.tipo==='depto'){setPintando(true);entrarDepartamento(q.D);}else if(q.tipo==='edificio'){setPintando(true);entrarEdificio(q.lote);}else if(q.tipo==='casa'){setPintando(true);entrarCasa(q.casa);}
 else entrarTaller(q);}
const avisoVehiculo=ref('');
// EL TALLER: PINTAR UN VEHÍCULO EN LA CIUDAD (2026-11-27, Miguel: «al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar y se
// habilita el botón pintar»). El bus elegido —o tu carro— queda solo en el estudio (el de los edificios: fondo gris, piso con grilla), quieto, y
// se gira arrastrando alrededor. Paso 2, las partes: cada lienzo de la carrocería (lib/calcas3d.js: costados, capó, techo, baúl, frente, cola)
// se marca con un clic —o en la lista—; «Pintar» pasa al paso 3, donde sólo esas llevan la grilla y el clic pinta píxel por píxel con la paleta
// de los grafitis. Lo pintado se guarda en este navegador POR VEHÍCULO —cada bus el suyo, como cada pared; tu carro, por su placa— y se ve
// encima de él en la calle, de cerca (en los niveles 0 y 1: de lejos, la carrocería simplificada ya no lo calza).
const TALLER={llave:'mycity:vehiculos:pintura',dist:1.15,minDist:6};
const taller=ref(null),pinturasVeh=almacen(TALLER.llave);let enTaller=null,pincelTaller=ref(3),grosorTaller=ref(4),pintandoTaller=false;
const calcasCiudad=new Map();let grupoCalcas=null;// clave → {c (calcas), v (vehículo del tráfico) o x (exhibido)}; en su grupo, colgado de la escena —en el del mundo, lo que arma la ciudad después le cambia los materiales y pierden la textura—
const claveVeh=m=>m.mio?`carro:${m.mio.id}`:`${seed.value}:${team.value}:${m.v.type}:${traffic.vehicles.indexOf(m.v)}`;
// (un vehículo solo, entero —nivel 0, con lo pintado encima—, donde está: para el taller y para la vista de la pregunta)
function autoAislado(q,{grilla=true}={}){const mio=q.mio,v=q.v,id=mio?mio.modelo:v.diseno,y0=mio?(world.lots.get(mio.lote)?.raise||0)+.02:(v.y||0),yaw=mio?mio.ry||0:v.yaw,cx=mio?mio.x:v.x,cz=mio?mio.z:v.z;
 const G=geometriaAuto(id,0),col=new THREE.Color(mio?carroDe(mio.modelo).color:v.color),grupo=new THREE.Group(),carro=new THREE.Group();carro.position.set(cx,y0,cz);carro.rotation.y=yaw;grupo.add(carro);
 const mats=[new THREE.MeshStandardMaterial({color:col,vertexColors:true,roughness:.42,metalness:.25}),new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),materialVidrioAuto()];
 [G.pintura,G.fijo,G.vidrio].forEach((g,i)=>{const m=new THREE.Mesh(g,mats[i]);m.castShadow=i<2;m.receiveShadow=true;if(i===2)m.renderOrder=2;carro.add(m);});
 const clave=claveVeh(q),P={...(pinturasVeh.de(clave)||{})},C=calcasAuto(id,P,{grilla});carro.add(C.group);
 return {group:grupo,C,clave,cx,cz,y0,alto:mio?carroDe(mio.modelo).alto:v.alto,largo:mio?carroDe(mio.modelo).largo:v.len,dispose:()=>{C.dispose();mats.forEach(m=>m.dispose());}};}
function entrarTaller(q){if(edificio.value||taller.value)return;const mio=q.mio,v=q.v,A=autoAislado(q),{C,clave,cx,cz,y0,alto,largo}=A,grupo=A.group,mats=null;
 orbita={cx,cy:y0+alto*.45,cz,yaw:Math.atan2(camera.position.x-cx,camera.position.z-cz),pitch:.38,dist:distTaller(largo),antes:{pos:camera.position.clone(),quat:camera.quaternion.clone()}};
 orbita.aisla=abrirEstudio({group:grupo,dispose:A.dispose},{cx,cz,base:y0,R:Math.max(24,largo*3),lote:'vehiculo'});visKey='edificio';
 enTaller={C,clave,v,mio,sel:new Set(),encima:null};controls?.unlock();C.marcar('elegir',enTaller.sel);
 taller.value={nombre:q.nombre,fase:'elegir',partes:C.lienzos.map(l=>({id:l.p.id,nombre:l.p.nombre})),elegidas:[],n:C.cuantos()};}
// (el vehículo, centrado en lo que deja libre el panel de la derecha: la vista se corre —setViewOffset— medio panel; en una pantalla angosta, menos)
function correrVista(){const W=renderer.domElement.clientWidth,H=renderer.domElement.clientHeight,dx=taller.value?Math.min(W*.22,(Math.min(320,W-32)+32)/2):0;
 if(dx>0){if(camera.view?.offsetX!==dx||camera.view?.fullWidth!==W||camera.view?.fullHeight!==H)camera.setViewOffset(W,H,dx,0,W,H);}else if(camera.view?.enabled)camera.clearViewOffset();}
// (a qué distancia cabe entero, de costado, en lo que deja libre el panel: el ancho visible a esa distancia, TALLER.dist veces su largo)
function distTaller(largo){const W=renderer.domElement.clientWidth||1,H=renderer.domElement.clientHeight||1,libre=Math.max(.35,1-2*Math.min(W*.22,(Math.min(320,W-32)+32)/2)/W);
 return Math.min(ORBITA.max,Math.max(TALLER.minDist,largo*TALLER.dist/(2*Math.tan(camera.fov*Math.PI/360)*(W/H)*libre)));}
function marcarTaller(){const T=taller.value,E=enTaller;if(!T||!E)return;E.C.marcar(T.fase,E.sel,E.encima);T.elegidas=[...E.sel];T.n=E.C.cuantos();}
function alternarParte(id){const E=enTaller;if(!E||taller.value?.fase!=='elegir')return;if(E.sel.has(id))E.sel.delete(id);else E.sel.add(id);marcarTaller();}
function faseTaller(f){const T=taller.value;if(!T||(f==='pintar'&&!enTaller.sel.size))return;T.fase=f;enTaller.encima=null;marcarTaller();}
function borrarTaller(){const E=enTaller;if(!E)return;E.C.borrar(E.sel);pinturasVeh.poner(E.clave,E.C.texto());marcarTaller();}
function salirTaller(){const E=enTaller;if(!E)return;pinturasVeh.poner(E.clave,E.C.texto());enTaller=null;taller.value=null;pintandoTaller=false;cerrarEstudio();
 camera.position.copy(orbita.antes.pos);camera.quaternion.copy(orbita.antes.quat);euler.setFromQuaternion(camera.quaternion,'YXZ');orbita=null;visKey='';correrVista();armarCalcasCiudad();}
// (el puntero en el taller: lo que tiene debajo —sólo las partes elegidas al pintar—)
const _rayT=new THREE.Raycaster(),_ndcT=new THREE.Vector2();
function bajoTaller(e){const E=enTaller;if(!E)return null;const r=renderer.domElement.getBoundingClientRect();_ndcT.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);_rayT.setFromCamera(_ndcT,camera);E.C.group.updateMatrixWorld(true);return E.C.bajo(_rayT,taller.value.fase==='pintar'?E.sel:null);}
// (un trazo es una línea: del píxel anterior al de ahora, en el mismo lienzo, se pintan todos los del medio —el ratón salta varios entre dos eventos—)
let trazoTaller=null;
function pintarTaller(e){const b=bajoTaller(e);if(!b){trazoTaller=null;return;}const C=enTaller.C,k=pincelTaller.value,a=trazoTaller?.lz===b.lz?trazoTaller:b;let hubo=false;
 const n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f));const g=grosorTaller.value,g0=-Math.floor((g-1)/2);for(let i=0;i<=n;i++){const t=n?i/n:0,c=Math.round(a.c+(b.c-a.c)*t),f=Math.round(a.f+(b.f-a.f)*t);for(let dy=0;dy<g;dy++)for(let dx=0;dx<g;dx++)if(C.pintarEn(b.lz,c+g0+dx,f+g0+dy,k))hubo=true;}/* (el pincel: un cuadrado de grosorTaller píxeles) */
 trazoTaller=b;if(hubo){taller.value.n=C.cuantos();pinturasVeh.poner(enTaller.clave,C.texto);}}
// (lo pintado, en la calle: las calcomanías de cada vehículo con algo guardado, que lo siguen —sin grilla—)
function armarCalcasCiudad(){for(const {c} of calcasCiudad.values()){c.group.parent?.remove(c.group);c.dispose();}calcasCiudad.clear();if(!world||!traffic)return;
 const pre=`${seed.value}:${team.value}:`;for(const [clave,txt] of Object.entries(pinturasVeh.todas())){let v=null,x=null,id;
  if(clave.startsWith('carro:')){x=(exhibidos||[]).find(e=>'carro:'+e.id===clave&&esMio(estado,e.id));if(!x)continue;id=x.modelo;}
  else if(clave.startsWith(pre)){const i=+clave.split(':').pop();v=traffic.vehicles[i];if(!v||clave!==pre+v.type+':'+i)continue;id=v.diseno;}else continue;
  const c=calcasAuto(id,{...txt},{grilla:false});if(x){c.group.position.set(x.x,(world.lots.get(x.lote)?.raise||0)+.02,x.z);c.group.rotation.y=x.ry||0;}if(!grupoCalcas){grupoCalcas=new THREE.Group();grupoCalcas.name='calcas-vehiculos';scene.add(grupoCalcas);}grupoCalcas.add(c.group);calcasCiudad.set(clave,{c,v,x});}}
function moverCalcasCiudad(){if(grupoCalcas)grupoCalcas.visible=!estudio;for(const {c,v} of calcasCiudad.values()){if(!v)continue;const ve=v.group?.visible!==false&&v.nivel<=1;c.group.visible=ve;if(!ve)continue;c.group.position.set(v.x,v.y||0,v.z);c.group.rotation.set(v.pitch||0,v.yaw,0,'YXZ');}}
// (la vista que gira: otra cámara alrededor de lo elegido, dibujada en el recuadro de la pregunta después del cuadro de siempre)
// LA VISTA, SOBRE UN PLANO DESPEJADO (2026-11-27, Miguel: «al dar Mayús clic debe rotar la casa sobre un plano despejado, lo mismo para buses,
// carros y apartamentos»): lo elegido, armado solo —el edificio (mundoDeLote), la casa (createHouses), el vehículo (autoAislado)— en una escena
// propia, sin la ciudad: el piso gris del estudio con su grilla, sus luces y nada más. Se arma al abrir la pregunta y se suelta al cerrarla.
const VISTA={fondo:'#393b40',piso:'#4a4d53'};let vista3d=null;
function armarVista(q){soltarVista();let cont=null;try{
  if(q.tipo==='vehiculo')cont=autoAislado(q,{grilla:false});
  else if(q.tipo==='edificio'){cont=mundoDeLote(q.lote);const T=tapadasGrupo(plan.lots[q.lote]);cont.group.add(T);const d0=cont.dispose;cont.dispose=()=>{T.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});cont.group.remove(T);d0?.();};/* (el cascarón: lo que pega con el vecino, cerrado con el muro rojo —2026-11-27, Miguel: «que la parte que no tiene pared, roja, como AQUÍ NO SE PUEDE PINTAR»—) */}
  else if(q.tipo==='casa')cont=createHouses([itemDeCasa(plan.isla.casas[q.casa])],{kit:kitCasas()});
  else if(q.tipo==='depto')cont=q.D.casa!=null?createHouses([itemDeCasa(plan.isla.casas[q.D.casa])],{kit:kitCasas()}):mundoDeLote(q.D.lote);}catch(e){console.warn('la vista',e);}
 if(!cont)return;
 // (el apartamento o el cuarto de un edificio: con su interior —tabiques, marcos, muebles— hasta su piso; world3d armarInterior, como el estudio)
 let interior=null;if(q.tipo==='depto'&&q.D.casa==null&&cont.world?.armarInterior){interior=cont.world.armarInterior(q.D.lote,{pisos:new Set(Array.from({length:q.D.nivel+1},(_,i)=>i))});cont.group.add(interior.group);}
 const S=new THREE.Scene(),B=cajasDe(q),base=Math.min(...B.map(b=>b.y-b.h/2))-(q.tipo==='depto'?.05:0),R=Math.max(12,q.radio*2.2),c=q.centro;
 S.add(new THREE.HemisphereLight(0xe3eef8,0x8a8170,1.6));const sol=new THREE.DirectionalLight(0xfff1dc,2.2);sol.position.set(c.x+30,c.y+50,c.z+20);sol.target.position.set(c.x,c.y,c.z);S.add(sol,sol.target);
 const piso=new THREE.Mesh(new THREE.CircleGeometry(R,48),new THREE.MeshStandardMaterial({color:VISTA.piso,roughness:1}));piso.rotation.x=-Math.PI/2;piso.position.set(c.x,base-.03,c.z);S.add(piso);
 const grilla=new THREE.GridHelper(R*2,Math.round(R*2),0x6c7078,0x55585e);grilla.position.set(c.x,base-.02,c.z);grilla.material.transparent=true;grilla.material.opacity=.55;S.add(grilla);
 S.add(cont.group);vista3d={S,cont,piso,grilla,interior};}
function soltarVista(){if(!vista3d)return;const V=vista3d;vista3d=null;if(V.interior){V.cont.group.remove(V.interior.group);V.interior.dispose();}V.S.remove(V.cont.group);V.cont.dispose?.();for(const o of [V.piso,V.grilla]){o.geometry.dispose();o.material.dispose();}}
function dibujarVista(dt){const q=pregunta.value,el=cajaVista.value;if(!q||!el)return;const R=renderer.domElement.getBoundingClientRect(),b=el.getBoundingClientRect(),x=b.left-R.left,y=R.bottom-b.bottom,w=b.width,h=b.height;if(w<4||h<4)return;
 camVista=camVista||new THREE.PerspectiveCamera(40,1,.1,1500);camVista.aspect=w/h;camVista.updateProjectionMatrix();vistaAng+=dt*.55;const d=q.radio*1.55+3,c=q.centro;
 const alto=q.tipo==='vehiculo'?q.radio*.45+1.2:q.tipo==='depto'?q.radio*.95+3:q.radio*.55+2,dd=q.tipo==="vehiculo"?q.radio*.95+1.5:q.tipo==='depto'?q.radio*.6+2:d;/* (sola sobre su plano, nada la tapa: al vehículo, casi a su altura; al apartamento, desde arriba —sin techo—) */camVista.position.set(c.x+Math.sin(vistaAng)*dd,c.y+alto,c.z+Math.cos(vistaAng)*dd);/* (desde un poco arriba: los árboles de la vereda tapan menos) */camVista.lookAt(c.x,c.y,c.z);
 const ac=renderer.autoClear;renderer.autoClear=false;renderer.setScissorTest(true);renderer.setScissor(x,y,w,h);renderer.setViewport(x,y,w,h);renderer.setClearColor(vista3d?VISTA.fondo:0xcad9e2,1);renderer.clear();const cortes=renderer.clippingPlanes;
 if(vista3d&&q.tipo==='depto'){/* (el apartamento, como casa de muñecas —sin lo de arriba ni lo de afuera—: primero el plano entero, sin corte; encima, lo cortado) */const V=vista3d;V.cont.group.visible=false;renderer.render(V.S,camVista);V.cont.group.visible=true;V.piso.visible=V.grilla.visible=false;renderer.clippingPlanes=cortesDepto(q.D);renderer.render(V.S,camVista);V.piso.visible=V.grilla.visible=true;}
 else{if(q.tipo==='depto')renderer.clippingPlanes=cortesDepto(q.D);renderer.render(vista3d?vista3d.S:scene,camVista);}renderer.clippingPlanes=cortes;
 renderer.setScissorTest(false);renderer.setViewport(0,0,R.width,R.height);renderer.autoClear=ac;}
function step(dt){
 if(edificio.value||taller.value)return pasoEdificio(dt);
 if(drone.value)return droneStep(dt);
 llevarEncima();
 // Las acciones (acciones3d.js): mientras dura una, el jugador no camina —caminar o E la terminan—; si no, cada 0,15 s,
 // el uso más cercano y su tecla.
 const quiere=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].some(k=>keys.has(k));
 if(aBordo){accionTexto.value=(aBordo.v.speed>BUS.lento?'Bajarse (cuando el bus frene)':'Bajarse del bus')+proximoParadero(aBordo.v);accionAlterna.value=libres(aBordo.v.type,aBordo.v.pasajeros).length?'Cambiar de asiento':'';fps.step(dt,false,0);seguirBus();return;}
 if(acciones?.activa){acciones.update(dt,quiere);accionAlterna.value='';accionTexto.value=acciones.fase==='quieto'?'Levantarse':'';
  fps.step(dt,false,0);return;}
 if(acciones&&(accionReloj-=dt)<=0){accionReloj=.15;accionCerca=acciones.cerca();{const pu=puertaParaE();if(pu&&(!accionCerca||pu.d<.9))accionCerca={puerta:pu.p,texto:pu.p.abierta?(pu.p.garaje?'Cerrar el garaje':'Cerrar la puerta'):(pu.p.garaje?'Abrir el garaje':'Abrir la puerta')};}
  {const cc=carroCerca();if(cc&&(!accionCerca||cc.d<1.6))accionCerca={carro:cc.x,texto:esMio(estado,cc.x.id)?`Tu ${cc.x.nombre}`:`Ver el ${cc.x.nombre} · ${plata(cc.x.precio)}`};}
  {const tr=player.ground&&traffic?.alLado?.(player.x,player.z,RADIUS,player.feet);/* (subirse al techo del vehículo pegado) */if(tr){const t={trepa:tr,texto:'Subirse al techo'};if(!accionCerca)accionCerca=t;else if(!accionCerca.alterna&&!accionCerca.cortina)accionCerca={...accionCerca,alterna:t};}}
  {const bc=busCerca();if(bc&&(!accionCerca||bc.d<.5)){const n=libres(bc.v.type,bc.v.pasajeros).length;accionCerca={bus:bc.v,texto:`Subir al bus${lineaDe(bc.v)} · ${n} asiento${n===1?'':'s'} libre${n===1?'':'s'}`};}}
  accionTexto.value=accionCerca?.texto||'';accionAlterna.value=(accionCerca?.cortina||accionCerca?.alterna)?.texto||'';}
 miraTexto.value=mirado?(mirado.puede?`Clic · pintar ${mirado.nombre}`:mirado.nombre[0].toUpperCase()+mirado.nombre.slice(1)+' · no es tuyo'):'';
 const f=new THREE.Vector3();camera.getWorldDirection(f);f.y=0;f.normalize();const r=new THREE.Vector3(-f.z,0,f.x);
 const fw=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
 const st=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
 // (hacia dónde mira el cuerpo: hacia la cámara; de costado o en diagonal gira como mucho 45° hacia donde va, y para atrás
 // camina de espaldas sin darse vuelta)
 {const cam=Math.atan2(f.x,f.z),rel=Math.atan2(st,fw);player.face=fw<0?cam:cam-Math.max(-Math.PI/4,Math.min(Math.PI/4,rel));}
 // EL ARRANQUE Y LA FRENADA (2026-11-19): antes la velocidad era todo o nada —de quieto a 5,2 m/s en un cuadro, y al
 // soltar la tecla, clavado—. Ahora la velocidad va hacia la que piden las teclas (INERCIA: llega al 95 % en ~0,2 s
 // al arrancar y frena un poco más rápido), así que arrancar, frenar y cambiar de rumbo se ven como un movimiento. Con
 // «menos movimiento» pedido en el sistema, queda como antes.
 const want=f.multiplyScalar(fw).add(r.multiplyScalar(st)),pide=want.lengthSq()>0,corre=keys.has('ShiftLeft')||keys.has('ShiftRight');
 if(pide)want.normalize().multiplyScalar(corre?RUN:WALK);
 pasoMira(pide);
 {const k=SIN_ANIMAR?1:1-Math.exp(-dt*(pide?INERCIA.arranca:INERCIA.frena));player.vx=(player.vx||0)+(want.x-(player.vx||0))*k;player.vz=(player.vz||0)+(want.z-(player.vz||0))*k;}
 const rapidez=Math.hypot(player.vx,player.vz),moving=rapidez>.35;if(!pide&&!moving)player.vx=player.vz=0;
 player.rapidez=moving?rapidez:0;
 if(moving){
  player.dir=Math.atan2(player.vx,player.vz);player.run=rapidez>(WALK+RUN)/2;// (corre desde la mitad del camino entre las dos: el muñeco no cambia de paso con cada cuadro)
  const x0=player.x,z0=player.z;caminar(player.vx*dt,player.vz*dt);
  // (contra una pared la velocidad se pierde: si no, al despegarse saldría disparado)
  {const hecho=Math.hypot(player.x-x0,player.z-z0)/(rapidez*dt||1);if(hecho<.5){player.vx*=hecho+.5;player.vz*=hecho+.5;}}
  if(player.ground)player.bob+=dt*(player.run?11:8)*Math.min(1,rapidez/(player.run?RUN:WALK));
 }
 // Un vehículo que lo alcanza lo empuja hacia afuera (sin meterlo en una pared: las de la ciudad, las casas y los barrios).
 const out=traffic.pushOut(player.x,player.z,RADIUS,player.feet);/* (por debajo de su techo: parado encima, no) */if((out.x!==player.x||out.z!==player.z)&&!enPared(out.x,out.z)){player.x=out.x;player.z=out.z;}
 const g0=groundHere(player.x,player.z,player.feet),techoV=traffic?.sobre?.(player.x,player.z,player.feet),g=techoV&&techoV.y>g0?techoV.y:g0;/* (el techo de un vehículo, si está encima de él) */
 // (en el aire: al saltar o al salir de un borde —antes seguía «en el suelo» mientras caía—)
 if(player.ground&&player.feet>g+.12)player.ground=false;
 if(keys.has('Space')&&player.ground){player.vy=JUMP;player.ground=false;}
 player.vy=Math.max(player.vy-GRAVITY*dt,-ATERRIZAJE.caida);player.feet+=player.vy*dt;// (con tope: la caída del dron se ve)
 let landed=0;if(player.feet<=g&&!player.ground){landed=Math.min(1,-player.vy/9);
  }
 if(player.feet<=g){player.feet=player.ground&&g>player.feet?player.feet+(g-player.feet)*Math.min(1,dt*18):g;player.feet=Math.max(player.feet,g-.0001);player.vy=0;player.ground=true;}
 guardarEncima(techoV&&techoV.y>g0?techoV:null);
 fadeTo=1;fadeAvatar(1);fps.step(dt,moving,landed);
 actualizarVisibles();
 followCamera();
}
// Sólo dibujar lo que se ve (2026-10-16, engine/visibles.js): adentro de un edificio, de las fachadas de la ciudad sólo
// los lotes que se pueden ver desde ese piso por sus aberturas; en la escalera, entre dos pisos, lo de los dos; afuera,
// todo (y three.js descarta por cámara cada lote). Se recalcula sólo al cambiar de lote o de piso.
let visKey='';
// (al dejar la calle —adentro, el dron, la oclusión apagada—, lo de afuera de la grilla vuelve a dibujarse entero)
const soltarFuera=()=>{viviendas?.setVisiblesFuera?.(null);casas?.setVisiblesFuera?.(null);island?.setVisiblesFuera?.(null);};
const oclusion={on:new URLSearchParams(location.search).get('oclusion')!=='0',x:0,z:0,y:0,yaw:0,lotes:0,ms:0,veces:0};const _eC=new THREE.Euler();
// (EL DRON —2026-11-24, Miguel: «con el dron»—: el mismo cálculo desde la cámara del dron; picada, mira alrededor —engine/visibles.js
// margenPicada—; se recalcula al correrse una distancia que crece con la altura —desde arriba, un metro no cambia nada— o al girar o
// inclinarse 8°)
// LO QUE ANDA (2026-11-24, Miguel: «que el juego oculte todo lo que debería ocultarse» —con la mesa: carros, gente—): los carros y la gente se
// esconden si caen en una casilla donde el cálculo no ve a la altura de una persona (V.celdasGente, con una casilla de margen); afuera de la
// grilla, con la función de lo de afuera. Se aplica en cada cuadro, después de moverlos; sin cálculo —la escalera, el estudio—, todos.
let veMovil=null;
const movilDe=V=>{const W=V.W,H=V.H,cg=V.celdasGente,f=V.fuera;return (x,z,y=0)=>{const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);return cx>=0&&cz>=0&&cx<W&&cz<H?(!cg||cg.has(cz*W+cx)):(!f||f(x,z,y+2.2));};};/* (afuera de la grilla, con el suelo del vehículo: 2026-11-26, un carro en la ladera a 15 m se miraba como si estuviera a nivel de la calle y un edificio lo tapaba —lo mismo que los árboles del monte—) */
function ocultarMoviles(){const ve=veMovil;for(const v of traffic?.vehicles||[]){const g=v.group;if(g)g.visible=!ve||ve(g.position.x,g.position.z,g.position.y||0);}
 for(const P of [crowd?.people,folk?.people])for(const p of P||[])if(p.body)p.body.visible=!ve||ve(p.x,p.z);}
function calleVisible(B){_eC.setFromQuaternion(camera.quaternion,'YXZ');const p=camera.position,O=oclusion,dg=Math.abs(Math.atan2(Math.sin(_eC.y-O.yaw),Math.cos(_eC.y-O.yaw)))*180/Math.PI,dp=Math.abs(_eC.x-(O.pitch??0))*180/Math.PI;
 if(visKey==='calle'&&Math.hypot(p.x-O.x,p.z-O.z,p.y-O.y)<Math.max(1,p.y/20)&&dg<8&&dp<8)return;
 const t0=performance.now(),cam={x:p.x,y:p.y,z:p.z,yaw:_eC.y,fov:camera.fov,aspect:camera.aspect},alc=scene.fog?.far||240/* (hasta donde la niebla tapa todo —2026-11-24: antes +30 m, y entre 240 y 270 todo estaba cubierto—) */,V=visiblesCalle(plan,cam,margenCamara(_eC.x,camera.fov,camera.aspect),alc,{traza:linterna.value});O.pitch=_eC.x;
 // (lo que cuesta cada parte, para medir —oclusion.partes: el cálculo, los edificios, lo del plano, lo de afuera—)
 const t1=performance.now();B.setVisibles(V.lotes);world.setVisiblesCortinas?.(V.lotes);const t2=performance.now();const fuera=V.fuera||visibilidadFuera(plan,cam,VISIBLES_CALLE.margen,alc);/* (el mismo horizonte de la calle: visiblesCalleExacta) */planoVista?.setCeldas?.(V.celdas,V.W,V.H,fuera);const t3=performance.now();O.casas=viviendas?.setVisiblesFuera?.(fuera)??0;casas?.setVisiblesFuera?.(fuera);island?.setVisiblesFuera?.(fuera);const t4=performance.now();
 O.partes={calculo:t1-t0,edificios:t2-t1,plano:t3-t2,afuera:t4-t3};
 veMovil=movilDe(V); Object.assign(O,{x:p.x,z:p.z,y:p.y,yaw:_eC.y,lotes:V.lotes.size,ms:performance.now()-t0,veces:O.veces+1});visKey='calle';if(linterna.value)dibujarLinterna({lotes:V.lotes,traza:V.traza,ms:O.ms,donde:'calle'});}
// DESDE ADENTRO, CON LA CÁMARA (2026-11-24, la mesa por dentro de una caja: con 3 ventanas abiertas se veía 1 lote y visiblesDesde —abanicos
// desde cada abertura, sin mirar la cámara— dibujaba 25; validar-adentro: en 16.344 vistas, la lista bajó de 35 a 4 lotes, sin que falte
// ninguno): con la cámara adentro de su lote, el recorrido exacto por las aberturas abiertas desde la cámara (engine/visibles.js
// visiblesAdentro); se recalcula, como en la calle, cuando la cámara se corre 1 m o gira 8°, o cambian las ventanas abiertas.
// (CON LOS CUARTOS —2026-11-24, Miguel: «primero el recorte»—: lo de afuera, sólo por los huecos a la calle a los que llega la vista por los
// cuartos —engine/cuartos-visibles.js, con el estado del juego: world3d pisoJuego— y sólo en el abanico que pasa; desde un cuarto con la
// puerta cerrada, nada de afuera aunque el piso tenga ventanas abiertas. Si la vista no llega a ningún hueco a la calle, hermético, también
// en la planta baja. Se recalcula además cuando cambian esos huecos —una puerta que se abre—)
function pasosAdentro(lote,nivel,p,yaw){const P=world.pisoJuego?.(lote,nivel),L=plan.lots.find(l=>l.id===lote);if(!P||!L)return null;
 const C=cuartosVisibles(L,nivel,{x:p.x,z:p.z,yaw,fov:camera.fov,aspect:camera.aspect},{margen:VISIBLES_CALLE.margen,celdas:P.celdas,huecos:P.huecos});return C.desde>=0?pasosALaCalle(C):null;}
function adentroVisible(B,lote,nivel,ab,key){_eC.setFromQuaternion(camera.quaternion,'YXZ');const p=camera.position,O=oclusion,dg=Math.abs(Math.atan2(Math.sin(_eC.y-O.yaw),Math.cos(_eC.y-O.yaw)))*180/Math.PI;
 const pasos=pasosAdentro(lote,nivel,p,_eC.y),firma=pasos?pasos.map(q=>q.mx.toFixed(1)+':'+q.mz.toFixed(1)).join(','):'-';
 if(visKey===key&&Math.hypot(p.x-O.x,p.z-O.z,p.y-O.y)<1&&dg<8&&firma===O.firma)return;if(visKey==='calle')soltarFuera();
 const t0=performance.now(),cam={x:p.x,y:p.y,z:p.z,yaw:_eC.y,fov:camera.fov,aspect:camera.aspect},alc=scene.fog?.far||240/* (hasta donde la niebla tapa todo —2026-11-24: antes +30 m, y entre 240 y 270 todo estaba cubierto—) */,V=visiblesAdentro(plan,lote,nivel,cam,ab,VISIBLES_CALLE.margen,alc,{traza:linterna.value,pasos});
 B.setVisibles(V.lotes);world.setVisiblesCortinas?.(V.lotes);planoVista?.setCeldas?.(V.celdas,V.W,V.H,V.fuera);viviendas?.setVisiblesFuera?.(V.fuera);casas?.setVisiblesFuera?.(V.fuera);island?.setVisiblesFuera?.(V.fuera);
 // (hermético: la vista no llega a ningún hueco a la calle —con los cuartos—; sin ellos, como antes: sin ventanas abiertas, arriba de la planta baja)
 hermLote=(pasos?!pasos.length:!ab.size&&nivel>0)?lote:null;veMovil=movilDe(V);O.firma=firma;
 Object.assign(O,{x:p.x,z:p.z,y:p.y,yaw:_eC.y,lotes:V.lotes.size,ms:performance.now()-t0,veces:O.veces+1});visKey=key;if(linterna.value)dibujarLinterna({lotes:V.lotes,traza:V.traza,ms:O.ms,donde:'adentro',lote,abiertas:[...ab].join(',')});}
// (las ventanas abiertas de un piso, por su índice: «2,5» —world3d cortinaK: 0 abierta—; la cerrada es opaca y no deja ver)
// LA LINTERNA (2026-11-24, Miguel: «la analogía de una lámpara o linterna que pongo en el piso y empiezo a mover… tengo cajas en el
// piso, ahí choca la luz y esconde las cajas de los otros lados… la apertura de la luz vendría a ser la apertura de la cámara, lo que
// realmente debería renderizar»): el cálculo de lo que se dibuja —engine/visibles.js visiblesCalle, la oclusión desde la calle—
// dibujado en un mapa 2D alrededor de la cámara: el cono (el ángulo de la cámara más el margen), cada rayo casi horizontal hasta
// donde pega, la luz que dejan, y los lotes: en ámbar los que se dibujan, en gris los que no. Adentro, los lotes que se ven por lo
// abierto. Tecla L (o ?linterna=1).
const linterna=ref(new URLSearchParams(location.search).get('linterna')==='1'),linternaCv=ref(null),LINTERNA={radio:120,px:440};
function alternarLinterna(){linterna.value=!linterna.value;visKey='';oclusion.x=1e9;}
function dibujarLinterna({lotes,traza=null,ms=0,donde,lote=null,abiertas=''}){const c=linternaCv.value;if(!c)return;const P=LINTERNA.px,dpr=Math.min(2,window.devicePixelRatio||1);
 if(c.width!==P*dpr){c.width=c.height=P*dpr;c.style.width=c.style.height=P+'px';}const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
 const cx=traza?traza.x:camera.position.x,cz=traza?traza.z:camera.position.z,k=P/2/LINTERNA.radio,X=x=>(x-cx)*k+P/2,Z=z=>(z-cz)*k+P/2;
 g.fillStyle='#14171b';g.fillRect(0,0,P,P);
 // (la luz: de la cámara a la punta de cada rayo, en orden de rumbo)
 if(traza){const rs=[...traza.rayos].sort((a,b)=>a.a-b.a),por=new Map();for(const r of rs){const q=Math.round(r.a*1e4);const o=por.get(q);if(!o||r.d<o.d)por.set(q,r);}const R=[...por.values()].sort((a,b)=>a.a-b.a);
  g.fillStyle='rgba(255,214,120,.16)';g.beginPath();g.moveTo(X(cx),Z(cz));for(const r of R)g.lineTo(X(cx+Math.cos(r.a)*r.d),Z(cz+Math.sin(r.a)*r.d));g.closePath();g.fill();
  g.beginPath();g.arc(X(cx),Z(cz),traza.cerca*k,0,7);g.fillStyle='rgba(255,214,120,.1)';g.fill();}
 // (los lotes: ámbar si se dibujan)
 let n=0,tot=0;for(const L of plan.lots){if(!L.parts?.length)continue;tot++;const on=lotes?.has(L.id);if(on)n++;g.fillStyle=L.id===lote?'#7fd1a8':on?'#e8b95c':'#3a3f46';g.strokeStyle=on?'#ffe2a6':'#555b63';g.lineWidth=.7;
  for(const p of L.parts){g.fillRect(X(p.x),Z(p.y),p.w*k,p.h*k);g.strokeRect(X(p.x),Z(p.y),p.w*k,p.h*k);}}
 if(traza){g.strokeStyle='rgba(255,226,140,.35)';g.lineWidth=.6;g.beginPath();for(const r of traza.rayos){g.moveTo(X(cx),Z(cz));g.lineTo(X(cx+Math.cos(r.a)*r.d),Z(cz+Math.sin(r.a)*r.d));}g.stroke();
  // (el cono: el ángulo de la cámara más el margen, a cada lado)
  g.setLineDash([5,4]);g.strokeStyle='#ffd27a';g.lineWidth=1.2;g.beginPath();for(const s of [-1,1]){const a=traza.base+s*traza.ancho;g.moveTo(X(cx),Z(cz));g.lineTo(X(cx+Math.cos(a)*LINTERNA.radio*1.5),Z(cz+Math.sin(a)*LINTERNA.radio*1.5));}g.stroke();g.setLineDash([]);}
 g.fillStyle='#ff8f6b';g.beginPath();g.arc(X(cx),Z(cz),4,0,7);g.fill();
 g.fillStyle='rgba(20,23,27,.8)';g.fillRect(0,0,P,traza?40:24);g.fillStyle='#e9e2d0';g.font='600 12px system-ui';
 g.fillText(donde==='calle'?`Linterna${traza?.exacta?' exacta':''} · ${n} de ${tot} lotes se dibujan · ${ms.toFixed(1)} ms`:`Adentro del lote ${lote} · ${n} de ${tot} lotes se ven${abiertas?' · ventanas abiertas: '+abiertas:' · todo cerrado'}`,10,16);
 if(traza){g.fillStyle='#a9a294';g.font='500 11px system-ui';g.fillText(`ámbar: se dibuja · gris: no · luz: hasta la primera cajita más alta que el ojo · cono ± ${Math.round((traza.ancho*180/Math.PI))}°`,10,32);}}
// (las de balcón y terraza cuentan abiertas siempre: su puerta se abre sola al acercarse, aunque su ventana figure cerrada)
const balcones=new Map();
function balconesDe(lote,nivel){const k=lote+':'+nivel;if(balcones.has(k))return balcones.get(k);const B=plan.lots[lote],lv=B?.levels?.[nivel],out=new Set();
 for(const m of B?.modulos||[]){if(m.f!==nivel||(m.tipo!=='balcon'&&m.tipo!=='terraza'))continue;const c=-CELL/2+1+2*m.k,ex=(m.x+.5+m.dx*.5)*CELL+m.dy*c,ez=(m.y+.5+m.dy*.5)*CELL-m.dx*c;
  (lv?.windows||[]).forEach((w,wi)=>{if(Math.hypot((w.x0+w.x1)/2-ex,(w.y0+w.y1)/2-ez)<1.2)out.add(wi);});}
 balcones.set(k,out);return out;}
function abiertasDe(lote,nivel){const lv=plan.lots[lote]?.levels?.[nivel];if(!lv||!world.cortinaK)return '';const bal=balconesDe(lote,nivel);let s='';(lv.windows||[]).forEach((w,wi)=>{if(bal.has(wi)||world.cortinaK(lote+':'+nivel+':'+wi)===0)s+=(s?',':'')+wi;});return s;}/* (una ventana sin su vidrio de cuarto —world3d panios— queda cerrada siempre) */
function actualizarVisibles(){const B=world?.buildings;if(!B?.setVisibles)return;if(edificio.value)return;pasoHermetico();/* (en el modo edificio sólo se ve ese: entrarEdificio) */const lot=world.lotAt(player.x,player.z);let key='afuera';
 // (en la azotea se está afuera: el último piso es floors−1; 2026-10-16, Miguel: «subí a la terraza y desaparecieron los
 // edificios» —los pies quedan 0,1 mm bajo el techo y dentro() decía que sí: se calculaba lo visible desde un piso que no
 // existe y se apagaba todo lo demás—)
 if(lot>=0&&!drone.value&&world.dentro?.(player.x,player.z,player.feet+1)){const Lw=world.lots.get(lot),R=Lw?.raise||0,f=Math.max(0,(player.feet-R)/3),n0=Math.floor(f+.05);if(n0<(Lw?.floors??99))key=lot+':'+n0+(f-n0>.15&&n0+1<(Lw?.floors??99)?'+':'')+'|'+abiertasDe(lot,n0)+'|'+abiertasDe(lot,n0+1);}
 // DESDE LA CALLE (2026-11-23, Miguel: «el occlusion culling… que calcule sólo lo que tiene a la vista, más un desfase a los
 // costados para aprovechar el movimiento de la cámara»): con puertas y ventanas herméticas, lo que está detrás de la primera
 // fila de fachadas no se dibuja. visiblesCalle tira rayos desde la cámara sobre el plano en su ángulo de visión más
 // VISIBLES_CALLE.margen grados a cada lado, hasta la niebla; se recalcula cuando la cámara se corre 1 m o gira 8° (cuesta
 // medio milisegundo). En el dron, todo (desde arriba se ve casi todo). ?oclusion=0 o __demo.oclusion=false la apaga.
 if(key==='afuera'&&oclusion.on){calleVisible(B);return;}/* (también en el dron: 2026-11-24) */
 // (adentro de un piso entero —no en la escalera entre dos— y con la cámara también adentro de ese lote: con la cámara)
 if(key!=='afuera'){const k0=key.split('|')[0],lote=+k0.split(':')[0],n0=parseInt(k0.split(':')[1]),c=camera.position;
  if(!k0.endsWith('+')&&world.lotAt(c.x,c.z)===lote&&world.dentro?.(c.x,c.z,c.y)){adentroVisible(B,lote,n0,new Set(abiertasDe(lote,n0).split(',').filter(Boolean).map(Number)),key+'|cam');return;}}
 if(key===visKey)return;visKey=key;veMovil=null;if(key==='afuera'){soltarFuera();B.setVisibles(null);world.setVisiblesCortinas?.(null);planoVista?.setCeldas?.(null);return;}
 const k0=key.split('|')[0],lote=+k0.split(':')[0],n0=parseInt(k0.split(':')[1]),ab=n=>new Set(abiertasDe(lote,n).split(',').filter(Boolean).map(Number)),uno=visiblesDesde(plan,lote,n0,ab(n0)),dos=k0.endsWith('+')?visiblesDesde(plan,lote,n0+1,ab(n0+1)):null;if(!uno){soltarFuera();B.setVisibles(null);world.setVisiblesCortinas?.(null);planoVista?.setCeldas?.(null);return;}
 {const ls=dos?new Set([...uno.lotes,...dos.lotes]):uno.lotes;B.setVisibles(ls);world.setVisiblesCortinas?.(ls);if(linterna.value)dibujarLinterna({lotes:ls,donde:'adentro',lote,abiertas:abiertasDe(lote,n0)});}
 // (lo de afuera de la grilla —las casas y viviendas del monte, la isla, las palmeras—: sólo en los rumbos que las ventanas de
 // ese piso dejan ver —engine/visibles.js FUERA_ADENTRO—; antes, adentro, todo entero. 2026-11-24, el recorrido de render)
 const fuera=dos?(x,z,h)=>uno.fuera(x,z,h)||dos.fuera(x,z,h):uno.fuera;
 planoVista?.setCeldas?.(dos?new Set([...uno.celdas,...dos.celdas]):uno.celdas,uno.W,uno.H,fuera);viviendas?.setVisiblesFuera?.(fuera);casas?.setVisiblesFuera?.(fuera);island?.setVisiblesFuera?.(fuera);
 // (HERMÉTICO: sin ninguna ventana abierta ni puerta de calle en ese piso, desde adentro no se ve nada de afuera —ni la isla, ni el
 // tráfico, ni la gente, ni el monte—: pasoHermetico los apaga mientras la cámara también esté adentro de ese edificio)
 const cerrado=r=>r.lotes.size===1&&!r.libres.some(Number.isFinite);hermLote=cerrado(uno)&&(!dos||cerrado(dos))?lote:null;}
let hermLote=null,hermetico=false;
const grupoAfuera=()=>[island?.group,traffic?.group,casas?.group,viviendas?.group,barrios?.group,crowd?.group,folk?.group,animals?.group,planoVista?.group].filter(Boolean);
function pasoHermetico(){const c=camera.position,v=hermLote!=null&&!edificio.value&&visKey!=='calle'&&visKey!=='afuera'&&world.lotAt(c.x,c.z)===hermLote&&!!world.dentro?.(c.x,c.z,c.y);if(v===hermetico)return;hermetico=v;for(const g of grupoAfuera())g.visible=!v;}
const camDbg={};
let fadeTo=1;
function fadeAvatar(a){if(!avatar?.fadeMats)return;if(a>.995)a=1;if(a<=.04)avatar.holder.visible=false;if(avatar.fade===a)return;avatar.fade=a;
 // (sigue escribiendo profundidad: así sólo se mezcla la cara de afuera, no las capas de ropa de adentro)
 for(const m of avatar.fadeMats){const t=a<1;if(m.transparent!==t){m.transparent=t;m.needsUpdate=true;}m.opacity=a;m.depthWrite=true;}
 for(const m of avatar.silMats||[])m.opacity=.55*a;}
// El cielo, las estrellas y la caja de sombras van con la cámara (camine o vuele).
function followCamera(){
 sky.position.copy(camera.position);stars.position.copy(camera.position);
 // La sombra sigue al jugador: una caja chica bien definida en vez de una enorme borrosa.
 const d=sun.userData.dir,cx=camera.position.x,cz=camera.position.z;sun.position.set(cx+d.x*90,d.y*90,cz+d.z*90);sun.target.position.set(cx,0,cz);sun.target.updateMatrixWorld();
}

function droneStep(dt){
 const f=new THREE.Vector3();camera.getWorldDirection(f);const flat=new THREE.Vector3(f.x,0,f.z).normalize(),r=new THREE.Vector3(-flat.z,0,flat.x);
 const fw=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
 const st=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
 const up=(keys.has('Space')||keys.has('KeyE')?1:0)-(keys.has('KeyC')||keys.has('KeyQ')?1:0);
 // Adelante es hacia donde mira (si mira abajo, baja); Espacio/E sube y C/Q baja; Shift acelera.
 const move=f.multiplyScalar(fw).add(r.multiplyScalar(st)).add(new THREE.Vector3(0,up,0));
 // (el despegue: sube solo hasta 28 m sobre donde arrancó, salvo que se pida subir o bajar)
 if(despegue!=null){if(up||Math.abs(despegue-dronePos.y)<.3)despegue=null;else dronePos.y+=(despegue-dronePos.y)*Math.min(1,dt*2.5);}
 // (2026-11-22, Miguel: «en el modo volar déjame atravesar las paredes para inspeccionar y decirte qué veo mal»: el dron pasa
 // por paredes, techos y pisos; sólo no se mete en el terreno. Antes no entraba a los edificios: resbalaba por la fachada)
 if(move.lengthSq()>0){move.normalize().multiplyScalar((keys.has('ShiftLeft')||keys.has('ShiftRight')?DRONE_FAST:DRONE_SPEED)*dt);
  dronePos.x+=move.x;dronePos.y+=move.y;dronePos.z+=move.z;}
 const sz=world.size,M=ISLAND_MARGIN;dronePos.x=Math.max(-M,Math.min(sz.w+M,dronePos.x));dronePos.z=Math.max(-M,Math.min(sz.h+M,dronePos.z));
 // Sobre la isla no se mete en el suelo ni en la montaña; por debajo del borde vuela libre (para ver la roca que cuelga).
 if(dronePos.y>CLIFF)dronePos.y=Math.max(dronePos.y,island.height(dronePos.x,dronePos.z)+.3);// (no por dentro del terreno; los edificios sí se atraviesan)
 // Cuanto más alto, más lejos se ve: la niebla se corre con la altura.
 {const n=night.value,sz=world.size,away=Math.hypot(dronePos.x-sz.w/2,dronePos.z-sz.h/2,dronePos.y);scene.fog.near=(n?120:220)+away*.5;scene.fog.far=(n?700:1000)+away*.6;plantasConNiebla(scene.fog.near,scene.fog.far);/* (los pasos de detalle siguen a la niebla del dron: niebla-detalle.js) */}dronePos.y=Math.max(DRONE_MIN,Math.min(DRONE_MAX,dronePos.y));
 camera.position.set(dronePos.x,dronePos.y,dronePos.z);
 // El jugador sigue en la calle: si un vehículo lo alcanza, igual lo corre.
 const out=traffic.pushOut(player.x,player.z,RADIUS);if((out.x!==player.x||out.z!==player.z)&&!enPared(out.x,out.z)){player.x=out.x;player.z=out.z;}
 // El marcador sobre el jugador crece con la altura, para que se vea desde lejos.
 const k=Math.max(1,(dronePos.y-player.feet)/22);marker.visible=true;marker.scale.setScalar(k);marker.position.set(player.x,player.feet+2.6*k+Math.sin(performance.now()/300)*.25*k,player.z);
 followCamera();
}
// El dron es sólo para mirar el mundo (Miguel, 2026-10-17): despega desde la cámara y sube 28 m de a poco; al soltarlo,
// la cámara vuelve al jugador, que sigue donde estaba. Ya no se baja donde está el dron: moverse con el dron no es una
// dinámica del juego. Desde el 2026-10-18 no es del juego: sólo el laboratorio (?lab=1, la tecla V y su botón) y las
// pruebas que miden la ciudad desde arriba (validar-3d). Tampoco entra a los edificios ni a
// las casas (dronAdentro). La regla del aterrizaje (aterrizaje.js) queda en el motor, sin uso en el 3D.
let zonaAterrizaje=null,despegue=null;
const CASA_ALTO=7;// m: las casas armadas como modelo (casas3d) no dicen su alto; el dron pasa por encima de eso
// (adentro de algo: un edificio, un barrio, una casa, o contra un muro —lo usa el dron para no meterse—)
const insideAny=(x,z,y)=>!!(world.dentro?.(x,z,y)||barrios.dentro(x,z,y)||viviendas.dentro(x,z,y)||world.collide(x,z,.05,false,y-1.2));
const dronAdentro=(x,z,y)=>insideAny(x,z,y)||world.collide(x,z,.4,false,y-1.2)||(casas.collide(x,z,.4)&&y<island.ground(x,z)+CASA_ALTO);
function toggleDrone(){
 if(acciones?.activa||aBordo)return;// (sentado o acostado —o en un bus— no se despega: primero hay que levantarse)
 drone.value=!drone.value;
 // (en el dron, el detalle de las plantas por su tamaño en la pantalla —niebla-detalle.js PANTALLA—; a pie, por la niebla)
 detallePorPantalla(drone.value?{alto:renderer?.domElement?.clientHeight||720,fov:camera.fov}:null);lejosPlantas=0;
 if(drone.value){Object.assign(dronePos,{x:camera.position.x,y:camera.position.y,z:camera.position.z});despegue=camera.position.y+28;euler.setFromQuaternion(camera.quaternion,'YXZ');euler.x=-.6;camera.quaternion.setFromEuler(euler);
  // (despegando desde adentro de un edificio, se queda adentro —para inspeccionarlo—: sin el despegue de 28 m ni la mirada hacia abajo)
  if(dronAdentro(dronePos.x,dronePos.z,dronePos.y)){despegue=null;euler.x=0;camera.quaternion.setFromEuler(euler);}
  // (y mientras vuela se arma también lo de adentro de las viviendas cerradas: se ve lo que hay para inspeccionar)
  world.setCerrados?.(null);world.refrescarInteriores?.();}
 else{marker.visible=false;despegue=null;euler.setFromQuaternion(camera.quaternion,'YXZ');euler.x=0;camera.quaternion.setFromEuler(euler);
  if(cerradoAlPasear){world.setCerrados?.(cerradoAlPasear);world.refrescarInteriores?.();}}
 lightClock=0;applyLight();
}

function drawMini(){
 const c=mini.value;if(!c||!baseMap||!showMap.value)return;
 const B=plan.isla.bounds,Wp=(B.x1-B.x0)*MAP_CELL,Hp=(B.y1-B.y0)*MAP_CELL;
 if(c.width!==baseMap.width){c.width=baseMap.width;c.height=baseMap.height;c.style.width=`${Wp}px`;c.style.height=`${Hp}px`;}
 const g=c.getContext('2d'),dpr=baseMap.width/Wp;g.setTransform(1,0,0,1,0,0);g.drawImage(baseMap,0,0);g.setTransform(dpr,0,0,dpr,-mapOff.x*MAP_CELL*dpr,-mapOff.y*MAP_CELL*dpr);
 for(const v of traffic.positions()){g.save();g.translate(v.x/CELL*MAP_CELL,v.z/CELL*MAP_CELL);g.rotate(-v.yaw);g.fillStyle=v.type==='taxi'?'#f6c90e':v.type==='bus'?'#3d6f8f':v.type==='cop'?'#e8eef5':'#343c42';g.fillRect(-v.wid/CELL*MAP_CELL/2-.4,-v.len/CELL*MAP_CELL/2,v.wid/CELL*MAP_CELL+.8,v.len/CELL*MAP_CELL);g.restore();}
 g.fillStyle='#d9c7a0';g.strokeStyle='rgba(52,60,66,.8)';g.lineWidth=.8;
 for(const c of crowd.positions()){g.beginPath();g.arc(c.x/CELL*MAP_CELL,c.z/CELL*MAP_CELL,1.8,0,7);g.fill();g.stroke();}
 if(drone.value){g.fillStyle='#e3907c';g.strokeStyle='#343c42';g.lineWidth=1.2;g.beginPath();g.arc(player.x/CELL*MAP_CELL,player.z/CELL*MAP_CELL,3,0,7);g.fill();g.stroke();}
 const px=camera.position.x/CELL*MAP_CELL,py=camera.position.z/CELL*MAP_CELL;euler.setFromQuaternion(camera.quaternion,'YXZ');const a=euler.y;
 const fx=-Math.sin(a),fy=-Math.cos(a);
 g.fillStyle='rgba(227,144,124,.25)';g.beginPath();g.moveTo(px,py);g.arc(px,py,16,Math.atan2(fy,fx)-.5,Math.atan2(fy,fx)+.5);g.fill();
 g.fillStyle='#e3907c';g.strokeStyle='#343c42';g.lineWidth=1.2;g.beginPath();g.moveTo(px+fx*7,py+fy*7);g.lineTo(px-fy*4-fx*4,py+fx*4-fy*4);g.lineTo(px+fy*4-fx*4,py-fx*4-fy*4);g.closePath();g.fill();g.stroke();
}

// Las sombras del sol se rehacen un cuadro de cada dos: son ~350 llamadas y ~1,1 M de triángulos por vez, y la gente
// camina lento; un cuadro de atraso en la sombra no se ve. Pero si el sol todavía no tiene mapa (el primer cuadro, o
// __demo.render() con la pestaña oculta, donde el bucle no corre) se pide ya: sin mapa, three r186 ata en
// directionalShadowMap[0] una textura de profundidad vacía SIN modo de comparación (la ruta de arreglos de samplers no se
// lo pone) y cada dibujo que recibe sombra falla con GL_INVALID_OPERATION y no se pinta.
// (el rendimiento: se junta medio segundo y se muestra el promedio; llamadas y triángulos, sumando todas las pasadas del
// cuadro —la escena, los contornos, el brillo—, por eso el contador del renderizador se pone en cero a mano)
let rindeUlt=0;
// LA RESOLUCIÓN QUE SE ADAPTA (2026-11-26, Miguel, con Chrome a pantalla completa en su monitor 5K: 13 cuadros/s): el juego dibuja a 1,5 × la
// resolución de la ventana —en 5K, casi 4K, con suavizado y dos pasos de posproceso encima—. Cada medio segundo mira lo que tardó el cuadro:
// pasado RESOLUCION.lento ms, baja la escala de píxeles un 15 % (hasta RESOLUCION.min); por debajo de RESOLUCION.holgado, la sube de a 8 %
// hasta la de siempre. El recuadro de los cuadros dice la tarjeta que usa el navegador y a cuánto dibuja. ?resolucion=fija la deja quieta.
const RESOLUCION={max:Math.min(1.5,window.devicePixelRatio||1),min:.5,lento:36,holgado:22,fija:new URLSearchParams(location.search).get('resolucion')==='fija'};
// LA CALIDAD Y LA RESOLUCIÓN, A ELEGIR (2026-11-27, Miguel: «agrégale resolución para poder hacer pruebas, e incluso low, medium, high para el
// rendimiento del PC»). El botón Gráficos (o la tecla G) abre el menú; se guarda en este navegador y también va por la dirección
// (?calidad=baja|media|alta&resolucion=auto|50|75|100). La calidad decide:
//  · max: la escala de píxeles más alta (sobre los píxeles de la ventana; 1,5 es más fino que la pantalla);
//  · msaa: el suavizado de bordes (muestras); sombras: el tamaño del mapa de sombras del sol (0, sin sombras);
//  · brillo (el bloom de la noche) y contornos (las aristas de adentro de los edificios);
//  · autos: los píxeles de alto en que cada auto baja de nivel (autos3d AUTOS_DETALLE); plantas: dónde, dentro de la niebla, bajan las
//    plantas (niebla-detalle NIEBLA_DETALLE.pasos).
// La resolución: auto —baja sola si el cuadro pasa de 36 ms y vuelve cuando sobra—, o fija al 50, 75 o 100 % de la pantalla.
const CALIDADES={baja:{nombre:'Baja',max:1,msaa:0,sombras:0,brillo:false,contornos:false,autos:[120,50,20],plantas:[.45,.6,.75]},
 media:{nombre:'Media',max:1.25,msaa:2,sombras:1024,brillo:true,contornos:true,autos:[80,35,14],plantas:[.6,.72,.85]},
 alta:{nombre:'Alta',max:1.5,msaa:4,sombras:2048,brillo:true,contornos:true,autos:[60,25,10],plantas:[.7,.8,.9]}};
const ESCALAS=['auto','50','75','100'];
const grafico=reactive((()=>{const q=new URLSearchParams(location.search);let g={};try{g=JSON.parse(localStorage.getItem('mycity:graficos')||'{}');}catch{}
 const calidad=CALIDADES[q.get('calidad')]?q.get('calidad'):CALIDADES[g.calidad]?g.calidad:'alta',escala=ESCALAS.includes(q.get('resolucion'))?q.get('resolucion'):q.get('resolucion')==='fija'?'100':ESCALAS.includes(g.escala)?g.escala:'auto';return {calidad,escala,abierto:false};})());
function aplicarGraficos(){const C=CALIDADES[grafico.calidad],dpr=window.devicePixelRatio||1;try{localStorage.setItem('mycity:graficos',JSON.stringify({calidad:grafico.calidad,escala:grafico.escala}));}catch{}
 RESOLUCION.max=Math.min(C.max,dpr*1.5);RESOLUCION.fija=grafico.escala!=='auto';AUTOS_DETALLE.px=[...C.autos];NIEBLA_DETALLE.pasos=[...C.plantas];
 if(!renderer||!composer)return;const pr=RESOLUCION.fija?dpr*(+grafico.escala)/100:RESOLUCION.max;
 const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setPixelRatio(pr);renderer.setSize(w,h);
 for(const rt of [composer.renderTarget1,composer.renderTarget2])if(rt.samples!==C.msaa){rt.samples=C.msaa;rt.dispose();}composer.setPixelRatio(pr);composer.setSize(w,h);
 if(sun){sun.castShadow=C.sombras>0;if(C.sombras&&sun.shadow.mapSize.x!==C.sombras){sun.shadow.mapSize.set(C.sombras,C.sombras);sun.shadow.map?.dispose();sun.shadow.map=null;}renderer.shadowMap.needsUpdate=true;}
 if(bloom&&!C.brillo)bloom.enabled=false;else applyLight?.(true);}
watch(()=>[grafico.calidad,grafico.escala],aplicarGraficos);
const _tamBuf=new THREE.Vector2();let _tarjeta=null;
function tarjetaDe(){if(_tarjeta!=null)return _tarjeta;try{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'),t=e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  const m=/ANGLE \(([^,]*),\s*([^,(]*)/.exec(t);_tarjeta=(m?m[2]:t).replace(/\/PCIe.*|Direct3D.*|\(0x[0-9a-f]+\)/gi,'').replace(/\s+/g,' ').trim().slice(0,34);}catch{_tarjeta='—';}return _tarjeta;}
function ajustarResolucion(ms){if(RESOLUCION.fija||!composer)return;const pr=renderer.getPixelRatio();let n=pr;
 if(ms>RESOLUCION.lento&&pr>RESOLUCION.min)n=Math.max(RESOLUCION.min,pr*.85);else if(ms<RESOLUCION.holgado&&pr<RESOLUCION.max)n=Math.min(RESOLUCION.max,pr*1.08);
 if(Math.abs(n-pr)<.01)return;const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setPixelRatio(n);renderer.setSize(w,h);composer.setPixelRatio(n);composer.setSize(w,h);}
function medir(){
 const ahora=performance.now(),dt=rindeUlt?(ahora-rindeUlt)/1000:0;rindeUlt=ahora;if(!dt||dt>1)return;// (el tiempo de verdad entre cuadros: el del bucle va recortado a 50 ms)
 const I=renderer.info.render;rindeN++;rindeT+=dt;rindeLlamadas+=I.calls;rindeTris+=I.triangles;rindePeor=Math.max(rindePeor,dt);renderer.info.reset();
 if(rindeT>=.5){const ms=rindeT/rindeN*1000;ajustarResolucion(ms);const b=renderer.getDrawingBufferSize(_tamBuf);
  rinde.value={fps:Math.round(rindeN/rindeT),ms:ms.toFixed(1),peor:Math.round(rindePeor*1000),llamadas:Math.round(rindeLlamadas/rindeN),tris:Math.round(rindeTris/rindeN/1000),tarjeta:tarjetaDe(),res:`${b.x}×${b.y}`,escala:Math.round(100*renderer.getPixelRatio()/(window.devicePixelRatio||1))};/* (sobre los píxeles de la pantalla) */rindeN=rindeT=rindeLlamadas=rindeTris=rindePeor=0;}
}
// DESARMAR LA CIUDAD (2026-11-26, Miguel: «si digo quitar los árboles, se quiten todos… todo lo de la calle con un solo comando… todos los
// edificios, todas las casas»): quitarCapa('naturaleza:arboles') —o 'calle', 'edificios', 'casas'…: capas3d.js CAPAS— apaga todo lo de esa
// capa y lo de adentro; ponerCapa la vuelve a prender. Lo quitado se vuelve a apagar en cada cuadro (otros —la oclusión, lo hermético—
// prenden y apagan los mismos grupos). __demo.capas, el panel de capas (tecla K) y ?sin=arboles,calle en la dirección.
const capasQuitadas=reactive(new Set());let nodosQuitados=[];
function recalcularQuitadas(){for(const o of nodosQuitados)if(o.userData.quitada){o.visible=true;o.userData.quitada=false;}nodosQuitados=[];
 for(const c of capasQuitadas)scene.traverse(o=>{const k=o.userData?.capa;if(!k||!(k===c||k.startsWith(c+':')))return;for(let p=o.parent;p;p=p.parent){const q=p.userData?.capa;if(q&&(q===c||q.startsWith(c+':')))return;}o.visible=false;o.userData.quitada=true;nodosQuitados.push(o);});}
function quitarCapa(c){capasQuitadas.add(c);recalcularQuitadas();}
function ponerCapa(c){for(const q of [...capasQuitadas])if(q===c||q.startsWith(c+':')||c.startsWith(q+':'))capasQuitadas.delete(q);recalcularQuitadas();}
// (el panel: las capas en árbol, con lo que dibuja cada una; y hasta qué piso —recarga con ?pisos=N—)
const verCapas=ref(false),filasCapas=ref([]),pisosCiudad=ref(+(new URLSearchParams(location.search).get('pisos')||0));
function refrescarCapas(){const inv=new Map(inventario(scene).map(e=>[e.capa,e]));const filas=[];
 for(const [k,t] of Object.entries(CAPAS)){const hijos=[...inv.values()].filter(e=>e.capa===k||e.capa.startsWith(k+':'));const mallas=hijos.reduce((a,e)=>a+e.mallas,0),tri=hijos.reduce((a,e)=>a+e.tri,0);if(!mallas)continue;
  filas.push({k,t,nivel:k.split(':').length-1,mallas,tri,quitada:[...capasQuitadas].some(q=>k===q||k.startsWith(q+':'))});}
 const sin=inv.get('sin capa');if(sin)filas.push({k:'sin capa',t:'Lo que no tiene capa (quedaría flotando)',nivel:0,mallas:sin.mallas,tri:sin.tri,quitada:false,mal:true});filasCapas.value=filas;}
function alternarCapa(k){if([...capasQuitadas].some(q=>k===q||k.startsWith(q+':')))ponerCapa(k);else quitarCapa(k);refrescarCapas();}
function irAPisos(n){const u=new URL(location.href);if(n>=1)u.searchParams.set('pisos',n);else u.searchParams.delete('pisos');location.href=u.toString();}
// (?sin=arboles,calle: las capas que arrancan quitadas; un nombre corto busca la capa que termina así)
function sinDeLaDireccion(){const q=new URLSearchParams(location.search).get('sin');if(!q)return;for(const n of q.split(',').map(x=>x.trim()).filter(Boolean)){const k=CAPAS[n]?n:Object.keys(CAPAS).find(c=>c.endsWith(':'+n))||n;capasQuitadas.add(k);}recalcularQuitadas();}
let relojCapas=0;
const capasCiudad={lista:CAPAS,get quitadas(){return [...capasQuitadas];},inventario:()=>inventario(scene),quitar:quitarCapa,poner:ponerCapa,todas:()=>{capasQuitadas.clear();recalcularQuitadas();},pisos:irAPisos};
// LOS CONCESIONARIOS (2026-11-26, Miguel: «que alguien pueda comprar un carro»; engine/concesionario.js): los carros de cada salón, en cajas
// de su color —carrocería y cabina—, con una placa verde en el techo si son del jugador; con E cerca de uno, su ficha y «Comprar». La plata
// y lo comprado van en el estado del mundo (E.saldo, E.vehiculos), guardado como las puertas.
let salones=null,exhibidos=[];const carroSel=ref(null),saldo=ref(0);
const plata=n=>'$'+Math.round(n).toLocaleString('es-CO');
// (2026-11-26, «llévalos a la ciudad»: los carros del salón son los de la mesa —lib/autos3d.js, enteros: se ven de cerca, con su interior y sus
// vidrios—, cada uno de su modelo y su color; el tuyo, con la placa verde encima)
let matSalon=null;
function armarSalones(){if(salones){world.group.remove(salones);salones.traverse(o=>{if(o.userData.propia)o.geometry?.dispose();});}exhibidos=exhibidosDe(plan);saldo.value=saldoDe(estado);if(!exhibidos.length)return;
 salones=new THREE.Group();salones.name='concesionarios';etiquetar(salones,'edificios:interiores');const o=new THREE.Object3D(),c=new THREE.Color();
 matSalon=matSalon||{pin:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.3}),fij:new THREE.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.35,metalness:.1}),vid:materialVidrioAuto(),placa:new THREE.MeshStandardMaterial({color:'#2ecc71',emissive:'#1e8449',emissiveIntensity:.6})};
 const porModelo=new Map();exhibidos.forEach((x,i)=>(porModelo.get(x.modelo)||porModelo.set(x.modelo,[]).get(x.modelo)).push(x));
 for(const [id,L] of porModelo){const g=geometriaAuto(id,0),pin=new THREE.InstancedMesh(g.pintura,matSalon.pin,L.length),fij=new THREE.InstancedMesh(g.fijo,matSalon.fij,L.length),vid=new THREE.InstancedMesh(g.vidrio,matSalon.vid,L.length);vid.renderOrder=2;
  L.forEach((x,i)=>{const y=(world.lots.get(x.lote)?.raise||0)+.02;o.position.set(x.x,y,x.z);o.rotation.set(0,x.ry||0,0);o.scale.set(1,1,1);o.updateMatrix();for(const m of [pin,fij,vid])m.setMatrixAt(i,o.matrix);pin.setColorAt(i,c.set(carroDe(x.modelo).color));});
  for(const m of [pin,fij,vid]){m.castShadow=m!==vid;m.receiveShadow=true;m.frustumCulled=false;salones.add(m);}}
 const mios=exhibidos.filter(x=>esMio(estado,x.id));if(mios.length){const pg=new THREE.BoxGeometry(.5,.06,.9),placa=new THREE.InstancedMesh(pg,matSalon.placa,mios.length);placa.userData.propia=true;
  mios.forEach((x,i)=>{const M=carroDe(x.modelo),y=(world.lots.get(x.lote)?.raise||0)+M.alto+.12;o.position.set(x.x,y,x.z);o.rotation.set(0,x.ry||0,0);o.updateMatrix();placa.setMatrixAt(i,o.matrix);});salones.add(placa);}
 world.group.add(salones);}
// SUBIRSE A UN BUS (2026-11-26, Miguel: «alguien puede subirse a un bus y, si hay un asiento libre, va a poder ver desde el asiento, por la
// ventana»): los buses son públicos —los carros, privados—. Parado junto a uno que va despacio o está quieto, E: queda sentado en el asiento
// libre más cercano (engine/cabina.js: su cabina, sus asientos, los ojos de quien va sentado), la cámara va con el bus y gira con él, y se
// mira con el ratón. R pasa al asiento libre siguiente; E baja, del lado de la puerta —la derecha—, cuando el bus frena. No se camina adentro.
const BUS={alcance:1.6,lento:2.2};let aBordo=null;
// (la línea de un bus y cuánto le falta para su próximo paradero —engine/lineas.js—, para saber adónde va)
const lineaDe=v=>v.linea&&traffic.lineas?.[v.linea.k]?` de la línea ${traffic.lineas[v.linea.k].nombre}`:'';
function proximoParadero(v){if(!v.linea||!traffic.lineas?.[v.linea.k])return '';const L=traffic.lineas[v.linea.k],P=traffic.paraderos[L.paraderos[v.linea.j]];if(!P)return '';
 return ` · línea ${L.nombre}, `+(v.enParada?'en el paradero':`próximo paradero a ${Math.max(5,Math.round(Math.hypot(P.x-v.x,P.z-v.z)/5)*5)} m`);}
function busCerca(){if(drone.value||aBordo||!traffic)return null;let mejor=null,dm=BUS.alcance;for(const v of traffic.vehicles){if(v.type!=='bus'||v._enP||v.speed>BUS.lento||Math.abs(player.feet-(v.y||0))>1.2)continue;
  const s=Math.sin(v.yaw),c=Math.cos(v.yaw),rx=player.x-v.x,rz=player.z-v.z,d=Math.hypot(Math.max(0,Math.abs(rx*c-rz*s)-v.wid/2),Math.max(0,Math.abs(rx*s+rz*c)-v.len/2));if(d<dm&&libres(v.type,v.pasajeros).length){dm=d;mejor=v;}}return mejor?{v:mejor,d:dm}:null;}
function subirBus(v,id=null){const L=libres(v.type,v.pasajeros);if(!L.length||aBordo)return false;let a=id!=null?L.find(q=>q.id===id):null;
 if(!a){let dm=1e9;for(const q of L){const p=enMundo(v,q),d=Math.hypot(p.x-player.x,p.z-player.z)-(q.ventana?.6:0);if(d<dm){dm=d;a=q;}}}// (el más cercano; de ventana, con ventaja)
 (v.pasajeros||(v.pasajeros=new Set())).add(a.id);aBordo={v,a,yaw:v.yaw};seguirBus();return true;}
function cambiarAsiento(){if(!aBordo)return;const {v,a}=aBordo,L=libres(v.type,v.pasajeros);if(!L.length)return;const n=L.find(q=>q.id>a.id)||L[0];v.pasajeros.delete(a.id);v.pasajeros.add(n.id);aBordo.a=n;seguirBus();}
function bajarBus(fuerza=false){if(!aBordo)return false;const {v,a}=aBordo;if(v.speed>BUS.lento&&!fuerza)return false;v.pasajeros.delete(a.id);aBordo=null;
 const p=enMundo(v,{x:-(v.wid/2+.9),y:0,z:Math.max(-v.len/2+.6,Math.min(v.len/2-.6,a.z))});player.x=p.x;player.z=p.z;player.feet=(v.y||0)+.25;player.vy=0;accionReloj=0;return true;}
// (cada cuadro, después de mover el tráfico: el jugador y la cámara, en los ojos del asiento; la vista gira lo que giró el bus)
function seguirBus(){if(!aBordo)return;const {v,a}=aBordo,p=enMundo(v,ojo(a));player.x=p.x;player.z=p.z;player.feet=p.y-EYE;let dy=v.yaw-aBordo.yaw;dy-=Math.round(dy/(2*Math.PI))*2*Math.PI;aBordo.yaw=v.yaw;
 if(dy){euler.setFromQuaternion(camera.quaternion,'YXZ');euler.y+=dy;camera.quaternion.setFromEuler(euler);}camera.position.set(p.x,p.y,p.z);}
function carroCerca(){if(!exhibidos.length||drone.value)return null;let mejor=null,dm=3.2;for(const x of exhibidos){const y=world.lots.get(x.lote)?.raise||0;if(Math.abs(player.feet-y)>1.4)continue;const d=Math.hypot(player.x-x.x,player.z-x.z);if(d<dm){dm=d;mejor=x;}}return mejor?{x:mejor,d:dm}:null;}
function abrirCarro(x){carroSel.value={...x,mio:esMio(estado,x.id)};saldo.value=saldoDe(estado);controls?.unlock?.();}
function comprarCarro(){const x=carroSel.value;if(!x)return;const r=comprar(estado,x);if(!r.ok){carroSel.value={...x,error:r.motivo};return;}guardarEstado(seed.value,team.value,estado);saldo.value=saldoDe(estado);carroSel.value={...x,mio:true,recien:true};armarSalones();}
function renderFrame(){
 // (lo quitado se queda quitado; cada segundo se vuelve a buscar, por lo que se arma después —los grafitis, lo de cerca—)
 for(const o of nodosQuitados)o.visible=false;if(capasQuitadas.size&&(relojCapas+=1/60)>1){relojCapas=0;recalcularQuitadas();}
 // (las fotos de los carteles de las plantas lejanas —nature3d hacerImpostores—: una vez, cuando ya hay plantas y renderer)
 hacerImpostores(renderer);
 // (los murales más cerca de la cámara, proyectados sobre la pared —recuadro3d.js acercar—; cada 0,3 s)
 if(contornoMira?.userData.m?.tipo==='vehiculo'&&pregunta.value){const b=cajasDe(contornoMira.userData.m)[0];for(const o of contornoMira.children){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;}}
 if(recuadro&&grafitis&&(muralReloj-=1/60)<=0){muralReloj=.3;const cp=camera.getWorldPosition(_cpMural);recuadro.acercar(cp.x,cp.y,cp.z);}
 if((shadowTick=(shadowTick+1)%2)===0||!sun.shadow.map)renderer.shadowMap.needsUpdate=true;
 moverCalcasCiudad();moverSilueta();composer.render();dibujarVista(1/60);}

function loop(t){
 frame=requestAnimationFrame(loop);const dt=Math.min(.05,(t-last)/1000||0);last=t;
 step(dt);pasoLuz(dt,t);actualizarVisibles();
 // (el estudio: lo de cerca —el detalle de la fachada, los muebles del piso de la casa de muñecas— alrededor de lo que se mira)
 if(estudio?.contenido.world&&orbita)estudio.contenido.world.updateInteriors(orbita.cx,orbita.cz,dt,edificio.value?.depto?orbita.cy+.7:1e3);
 // (los interiores —muebles del piso, casa armada— se eligen por donde está el muñeco, no la cámara: desde arriba la
 // cámara queda dos pisos más alta)
 const eye=third.value&&!drone.value?{x:player.x,y:player.feet+1.7,z:player.z}:camera.position;island.update(t/1000);const people=crowd.positions();crowd.update(dt,player);LOD_CAM.x=camera.position.x;LOD_CAM.y=camera.position.y;LOD_CAM.z=camera.position.z;folk.update(dt,player);animals?.update(dt,camera.position);indoor.update(dt,camera.position);const adentro=island.insideHouse(eye.x,eye.z);island.setEdges(adentro);
 // Los contornos sólo delinean paredes interiores: afuera no se ven y el paso costaba más de la mitad del cuadro.
 // (en cada cuadro, antes de dibujar: lo que se arma al acercarse —un interior— nunca llega a verse con su color. Medido:
 // 0,12 ms recorrer las 3.831 piezas de la ciudad chica)
 if(edgePass)edgePass.enabled=CALIDADES[grafico.calidad].contornos&&(adentro||!!world.dentro?.(camera.position.x,camera.position.z,camera.position.y)||barrios.dentro(camera.position.x,camera.position.z,camera.position.y)||viviendas.dentro(camera.position.x,camera.position.z,camera.position.y));traffic.update(dt,{player:aBordo||encima?null:player,people,vista:{pos:camera.position,alto:renderer.domElement.clientHeight,fov:camera.fov}});/* (vista: para el nivel de detalle de cada auto —lib/autos3d.js—) */seguirBus();/* (a bordo no es un peatón delante del bus: no lo frena) */ocultarMoviles();world.updateDoors(dt,[player,...people,...(indoor.positions?.()||[])]);island.updateDoors(dt,[player,...folk.positions()]);viviendas.updateDoors(dt,[player,...folk.positions()]);viviendas.update(eye.x,eye.z);casas.update(eye.x,eye.z,scene.fog.far);world.updateAds(t/1000);(lejosPlantas-=dt)<=0&&(lejosPlantas=.3,planoVista?.setLejos?.(eye.x,eye.z,eye.y));world.updateInteriors(eye.x,eye.z,dt,eye.y,camera);barrios.updateInteriors(eye.x,eye.z,dt,eye.y,camera);barrios.updateDoors(dt,[player,...folk.positions()]);world.updateElevators(dt,player);
 {const at=drone.value?null:world.elevatorAt(player.x,player.z,player.feet);lift.value=at?{floor:at.floor,floors:at.floors,roof:at.roof}:null;}
 // Las luces reales van a los postes más cercanos; se reparten de nuevo cada tanto, no en cada cuadro.
 if(luz.n>.5&&(lightClock-=dt)<=0){lightClock=.35;const cp=camera.position,near=[...world.lights,...(island?.lights||[]),...(barrios?.lights||[]),...(viviendas?.lights||[]),...(planoVista?.lights||[])].map(l=>({l,d:(l.x-cp.x)**2+(l.z-cp.z)**2})).sort((a,b)=>a.d-b.d);streetLights.forEach((s,i)=>{const n=near[i];if(n)s.position.set(n.l.x,n.l.y,n.l.z);s.intensity=n?6:0;});}
 // (justo antes de dibujar: lo que se armó en este cuadro —un interior al acercarse— tampoco llega a verse con color)
 if(world){colorPlano||(colorPlano=createColorPlano());colorPlano.aplicar(world.group);}
 renderFrame();medir();drawMini();
 if(Math.floor(t/250)!==Math.floor((t-dt*1000)/250)){niebla?.actualizar(camera,scene.fog.far);
  // Dónde estoy (direcciones.js ubicacionDe, validada en validar-ubicacion): la calle y la carrera del punto donde está el
  // jugador o, en el dron, del punto de abajo; y el nombre del lugar (el edificio, el parque, la playa) si dice algo más.
  const px=drone.value?dronePos.x:player.x,pz=drone.value?dronePos.z:player.z;
  const nombre=px<4||pz<4||px>world.size.w-4||pz>world.size.h-4?island.where(px,pz):world.where(px,pz),u=plan.vias?ubicacionDe(plan.vias,px,pz):null;
  const otro=nombre&&!/^(Calle|Carrera|Avenida|Callejón)\b/.test(nombre)?nombre:null;
  place.value=drone.value?`Dron · ${Math.round(dronePos.y)} m`:'';
  lugar.value=u?{titulo:u.titulo,sub:[drone.value?place.value:null,u.detalle,otro].filter(Boolean).join(' · ')}:{titulo:drone.value?place.value:nombre,sub:drone.value?nombre:''};}
}

// Mirar: con el puntero capturado (clic) o, si el navegador no lo permite, arrastrando.
let drag=null;
const noMenu=e=>{if(view.value==='primera')e.preventDefault();};
function onDown(e){if(mirado&&e.button===0){abrirPregunta();return;}
 if(taller.value&&e.button===0){const b=bajoTaller(e);if(b){if(taller.value.fase==='elegir')alternarParte(b.lz.p.id);else{pintandoTaller=true;pintarTaller(e);}drag=null;return;}drag={x:e.clientX,y:e.clientY,moved:false};return;}/* (en el taller: sobre una parte, elegirla o pintarla; fuera, arrastrar gira) */
 if(locked.value)return;if(trazando.value&&edificio.value?.depto){const p=pisoBajo(e);if(p){trazo={a:p,b:p};verTrazo();}drag=null;return;}drag={x:e.clientX,y:e.clientY,moved:false};}
// LA HERRAMIENTA DE DIVISIONES (en la casa de muñecas): arrastrar sobre el piso traza una —se ve mientras tanto—; un clic sobre una la borra.
let trazo=null,previa=null;
function pisoBajo(e){const D=edificio.value?.depto;if(!D)return null;const ref=paredes.find(deDepto(D));if(!ref)return null;const r=renderer.domElement.getBoundingClientRect();
 ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);rayoRaton.setFromCamera(ndc,camera);const o=rayoRaton.ray.origin,d=rayoRaton.ray.direction;if(Math.abs(d.y)<1e-4)return null;const t=(ref.y0-o.y)/d.y;if(t<0)return null;return {x:o.x+d.x*t,z:o.z+d.z*t,y:ref.y0};}
function verTrazo(){const D=edificio.value?.depto;if(!trazo||!D)return;const t=trazarDivision(plantaDe(plan.lots[D.lote],D.nivel,D.unidad),trazo.a,trazo.b);
 if(!previa){previa=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:'#2ee88a',transparent:true,opacity:.55,depthWrite:false}));previa.name='grafiti-previa';previa.renderOrder=5;world.group.add(previa);}
 if(t.razon){previa.visible=false;avisoSel=Math.hypot(trazo.b.x-trazo.a.x,trazo.b.z-trazo.a.z)>.3?t.razon:'';actualizarLetrero();return;}avisoSel='';const [c]=cajasDeDivisiones([t]);previa.visible=true;previa.scale.set(c.w,ALTO_DIV,c.d);previa.position.set(c.x,trazo.a.y+ALTO_DIV/2,c.z);}
function cerrarTrazo(){const D=edificio.value?.depto;const tr=trazo;trazo=null;if(previa)previa.visible=false;if(!tr||!D)return;const mias=divisiones.find(x=>x.lote===D.lote&&x.nivel===D.nivel&&x.unidad===D.unidad)?.lista||[];
 if(Math.hypot(tr.b.x-tr.a.x,tr.b.z-tr.a.z)<.2){/* (un clic: borrar la que está a 35 cm o menos) */const k=mias.findIndex(d=>{const px=Math.max(d.x0,Math.min(d.x1,tr.a.x)),pz=Math.max(d.z0,Math.min(d.z1,tr.a.z));return Math.hypot(tr.a.x-px,tr.a.z-pz)<.35;});if(k>=0)guardarDivisiones(D,mias.filter((_,i)=>i!==k));return;}
 const t=trazarDivision(plantaDe(plan.lots[D.lote],D.nivel,D.unidad),tr.a,tr.b);if(t.razon){avisoSel=t.razon;actualizarLetrero();return;}guardarDivisiones(D,[...mias,t]);}
// EL MODO PINTAR (2026-11-24, Miguel: «un botón como de pintar o tarrito de pintura, y que al cliquearlo me salga la rejilla por donde
// yo pase el ratón: así puede seleccionar dónde quiere hacer algo en vez de acercarse»). Con la P —antes, un botón con un tarrito, y la B— se suelta el ratón:
// la pared pintable que queda bajo él muestra su lienzo y el píxel señalado (lib/recuadro3d.js porRayo); un clic la deja elegida
// —clic afuera, o en otra, la cambia—; arrastrar sigue girando la vista y WASD sigue caminando. Esc o la P, salir.
// Lo que se ve: desde afuera, las paredes de fachada que ningún edificio tapa (las cajas de los lotes); desde adentro, las de ese
// piso, del cuarto —o del departamento— donde uno está.
const _cpMural=new THREE.Vector3(),rayoRaton=new THREE.Raycaster(),ndc=new THREE.Vector2();
function cajaCorta(c,o,d){let t0=-1e9,t1=1e9;for(const [a,b,oo,dd] of [[c.x0,c.x1,o.x,d.x],[0,c.y1,o.y,d.y],[c.z0,c.z1,o.z,d.z]]){if(Math.abs(dd)<1e-9){if(oo<a||oo>b)return null;continue;}let u=(a-oo)/dd,v=(b-oo)/dd;if(u>v)[u,v]=[v,u];t0=Math.max(t0,u);t1=Math.min(t1,v);if(t0>t1)return null;}return t1<0?null:t0;}
function puedeVer(o,d){if(edificio.value?.depto){const D=edificio.value.depto;return deDepto(D);}/* (la casa de muñecas: las paredes de adentro de ese departamento) */
 if(edificio.value){const lote=edificio.value.lote;return w=>w.clase==='exterior'&&w.lote===lote;}/* (en el modo edificio, sólo las de afuera de ese edificio; nada lo tapa) */
 const dentro=cajasLotes.find(c=>o.x>c.x0&&o.x<c.x1&&o.z>c.z0&&o.z<c.z1&&o.y<c.y1);
 if(dentro){const L=plan.lots[dentro.id],nivel=Math.max(0,Math.floor(((player.feet??0)-(world.lots.get(L.id)?.raise||0)+.3)/3)),q=L.levels?.[nivel]?.rooms.find(r=>player.x>r.x&&player.x<r.x+r.w&&player.z>r.y&&player.z<r.y+r.h);
  return (w,t)=>w.clase==='interior'&&w.lote===L.id&&w.nivel===nivel&&t<20&&!!q&&(w.cuarto===q.id||q.unit!=null&&L.levels[nivel].rooms.find(r=>r.id===w.cuarto)?.unit===q.unit);}
 return (w,t)=>{if(w.clase!=='exterior')return false;for(const c of cajasLotes){const e=cajaCorta(c,o,d);if(e!=null&&e<t-(c.id===w.lote?.4:.05))return false;}return true;};}
 // LO PINTADO Y LOS MURALES, desde la base: lo publicado (cada pared, su lámina y su textura), los diseños con sus votos y mis borradores
// (que se ven sólo para mí, proyectados encima de lo publicado —recuadro3d.js setPropios—). Se llama al armar la ciudad y al publicar.
// (primero los murales —con las divisiones de cada departamento: sus paredes tienen que estar en la lista antes de conciliar lo pintado, o
// lo pintado sobre una división quedaría huérfano—; después lo pintado)
function cargarPintura(){const s0=seed.value,t0=team.value,W=world;
 return leerMurales(s0,t0,yo).then(m=>{if(world!==W)return null;murales=m;ponerDivisiones(m.divisiones||[]);return sincronizar(s0,t0,paredes);}).then(r=>{if(!r||world!==W||seed.value!==s0||team.value!==t0)return;pintado=r.vigentes||{};if(grafitis){grafitis.group.parent?.remove(grafitis.group);grafitis.dispose();}
  grafitis=createGrafitis(plan,pintado,paredesCasa);etiquetar(grafitis.group,'grafitis');padrePintura().add(grafitis.group);filtrarEstudio();recuadro?.setMurales(grafitis.murales);muralReloj=0;ponerPropios();});}
// LAS DIVISIONES (2026-11-24, Miguel: «haz que las divisiones del apartamento se puedan agregar» —engine/divisiones.js—): cada una, un
// tabique de 12 cm del piso al cielo raso en el 3D, un obstáculo y dos paredes pintables más (en la lista de paredes y en el mapa de lo pintado).
let divisiones=[],grupoDiv=null,cajasDiv=[],paredesDiv=[];
function ponerDivisiones(lista){divisiones=lista;paredes=paredes.filter(w=>w.tipo!=='division');for(const w of paredesDiv)paredesCasa.delete(w.numero);paredesDiv=[];cajasDiv=[];
 if(grupoDiv){grupoDiv.parent?.remove(grupoDiv);grupoDiv.traverse(o=>o.geometry?.dispose());}grupoDiv=new THREE.Group();grupoDiv.name='divisiones';
 const mat=new THREE.MeshStandardMaterial({color:'#ece6da',roughness:.95});
 for(const D of lista){const ps=paredesDeDivisiones(D,D.lista);paredesDiv.push(...ps);
  for(const c of cajasDeDivisiones(D.lista)){const m=new THREE.Mesh(new THREE.BoxGeometry(c.w,ALTO_DIV,c.d),mat);m.position.set(c.x,D.y0+ALTO_DIV/2,c.z);m.castShadow=m.receiveShadow=true;m.userData.lote=D.lote;grupoDiv.add(m);cajasDiv.push({...c,y0:D.y0});}}
 paredes=[...paredes,...paredesDiv];for(const w of paredesDiv)paredesCasa.set(w.numero,w);padrePintura().add(grupoDiv);recuadro?.vestir(grupoDiv);filtrarEstudio();recuadro?.reindexar?.(paredes);}
const ALTO_DIV=2.9;
// (¿un círculo de radio r con los pies a esa altura choca con una división?)
const divisionEn=(x,z,r,F)=>cajasDiv.some(c=>F>c.y0-.5&&F<c.y0+2.5&&Math.abs(x-c.x)<c.w/2+r&&Math.abs(z-c.z)<c.d/2+r);
function guardarDivisiones(D,lista){return accionMural(seed.value,team.value,yo,{accion:'divisiones',lote:D.lote,nivel:D.nivel,unidad:D.unidad,lista}).then(r=>{if(!r.ok){avisoSel=r.razon;actualizarLetrero();return r;}
 const ot=divisiones.filter(x=>!(x.lote===D.lote&&x.nivel===D.nivel&&x.unidad===D.unidad)),ref=paredes.find(w=>w.clase==='interior'&&w.lote===D.lote&&w.nivel===D.nivel&&w.unidad===D.unidad);
 ponerDivisiones(lista.length&&ref?[...ot,{...D,lista,prefijo:ref.numero.slice(0,7),y0:ref.y0}]:ot);return r;});}
const paredPorNumero=n=>paredes.find(w=>w.numero===n);
function ponerPropios(){const l=[];for(const d of murales.mios||[])for(const [n,s] of Object.entries(d.borrador||{})){const w=paredPorNumero(n),t=w&&texturaMural(w,s);if(t)l.push(t);}recuadro?.setPropios(l);muralReloj=0;}
// LA SELECCIÓN DEL MODO PINTAR (2026-11-24, Miguel: «que la persona pueda escoger varias secciones y luego le salga una sección 2D»):
// clic, una pared; Mayús+clic, suma o quita (de la misma fachada: engine/murales.js validarDiseno); clic en una pared de un borrador
// mío, todas las suyas; Enter abre el editor. El velo verde se ve sobre todo lo elegido (el estándar, lib/recuadro3d.js; la cuadrícula, en el editor).
const miDisenoDe=n=>(murales.mios||[]).find(d=>d.paredes.includes(n));
let avisoSel='';
function elegir(w,suma){avisoSel='';if(!w){if(!suma)seleccion=[];}else if(suma&&!seleccion.length&&miDisenoDe(w.numero)){const d=miDisenoDe(w.numero);seleccion=d.paredes.map(paredPorNumero).filter(Boolean);}else if(suma){const ya=seleccion.includes(w),nueva=ya?seleccion.filter(x=>x!==w):[...seleccion,w];const v=validarDiseno(nueva);if(nueva.length&&!v.ok){avisoSel=v.razon;}else seleccion=nueva;}
 else{const d=miDisenoDe(w.numero);seleccion=d?d.paredes.map(paredPorNumero).filter(Boolean):[w];}seleccionN.value=seleccion.length;adentroSel.value=seleccion[0]?.clase==='interior';zonaSel=null;}
// (la zona de lo elegido, para el velo del 3D: una por fachada —lo elegido puede doblar la esquina—; adentro, la pared)
let zonaSel=null;const zonaDeSel=()=>{if(zonaSel)return zonaSel;
 // (adentro, una zona por cara del departamento —su plano—: engine/casas-muros.js conCaras y caraDe)
 if(seleccion[0]?.clase!=='exterior'){const por=new Map();for(const w of conCaras(seleccion))(por.get(w.codigo)||por.set(w.codigo,[]).get(w.codigo)).push(w);return zonaSel=[...por.values()].map(ws=>ws.length<2?recuadro.zonaDe(seleccion.find(x=>x.numero===ws[0].numero)):caraDe(ws));}
 const por=new Map();for(const w of seleccion)(por.get(w.codigo)||por.set(w.codigo,[]).get(w.codigo)).push(w);
 return zonaSel=[...por.values()].map(ws=>ws.length<2?recuadro.zonaDe(ws[0]):ws[0].casa!=null?caraDe(ws):{...lienzoDeDiseno(plan,ws),pared:ws[0]});};
const pixelesSel=()=>{const Z=seleccion[0]?.clase==='exterior'?null:zonaDeSel()[0];let n=0;for(const w of seleccion){const L=lienzoDe(w);n+=L.cols*L.rows;}return Z?Z.cols*Z.rows:n;};
async function abrirEditor(){if(!seleccion.length||editor.value)return;const ws=seleccion.slice(),ns=ws.map(w=>w.numero);
 // (afuera, el edificio desarmado —engine/murales.js lienzoDesplegado: todas sus fachadas, lo elegido para pintar y lo demás atenuado—; adentro, la pared sola)
 const Z=lienzoDesplegado(plan,ws,pintado,paredesDiv);/* (afuera, el edificio o la casa; adentro, el departamento —2026-11-24—) */
 let d=(murales.mios||[]).find(d=>d.paredes.length===ns.length&&ns.every(n=>d.paredes.includes(n)));
 if(!d){const r=await accionMural(seed.value,team.value,yo,{accion:'crear',titulo:'Mural',paredes:ns});
  if(!r.ok){const c=r.conflictos?.[0];avisoSel=c?(c.razon==='reservada'?`Una pared la está usando ${c.usuario}`:`Una pared está protegida hasta el ${fecha(new Date(c.hasta))}`):r.razon;actualizarLetrero();return;}
  d={id:r.diseno,titulo:'Mural',paredes:ns,borrador:{}};murales.mios=[...(murales.mios||[]),d];}
 const base=Object.keys(d.borrador||{}).length?d.borrador:pintado;
 editor.value={Z,diseno:d.id,titulo:d.titulo,inicial:componerDiseno(Z,base),paredes:ws.length,estado:'Borrador · reservado 30 min'};controls?.unlock();}
async function guardarEditor(g,titulo){const E=editor.value;if(!E)return null;const cambios=partirDiseno(E.Z,g),r=await accionMural(seed.value,team.value,yo,{accion:'borrador',diseno:E.diseno,cambios,titulo});
 if(editor.value===E)E.estado=r.ok?`Guardado ${new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})}`:(r.razon||'No se pudo guardar');
 const d=(murales.mios||[]).find(x=>x.id===E.diseno);if(r.ok&&d){d.borrador=cambios;d.titulo=titulo||d.titulo;}return r;}
async function salirEditor(g,titulo){await guardarEditor(g,titulo);editor.value=null;ponerPropios();actualizarLetrero();}
async function publicarEditor(g,titulo){const E=editor.value;const r0=await guardarEditor(g,titulo);if(!r0?.ok)return;const r=await accionMural(seed.value,team.value,yo,{accion:'publicar',diseno:E.diseno});
 if(!r.ok){E.estado=r.razon||'No se pudo publicar';return;}editor.value=null;seleccion=[];seleccionN.value=0;adentroSel.value=false;zonaSel=null;murales.mios=(murales.mios||[]).filter(d=>d.id!==E.diseno);await cargarPintura();actualizarLetrero();}
let ultimoEvento=null;const actualizarLetrero=()=>{if(ultimoEvento)senalarRaton(ultimoEvento);else{const w=seleccion[0];pared.value=w?letreroDe(w,null):null;}};
function letreroDe(w,P){const base={id:w.id,...textoPared(w,P,false),...muralDe(w)};
 if(seleccion.length){const fs=new Set(seleccion.map(w=>w.codigo)).size;base.titulo=seleccion.length>1?`${seleccion.length} paredes elegidas`:'Pared elegida';base.sub=`${fs>1&&seleccion[0].clase==='exterior'?fs+' fachadas · ':''}${pixelesSel().toLocaleString('es-CO')} píxeles · Enter para pintar${edificio.value||seleccion[0].clase==='interior'?' · clic suma o quita':' · Mayús+clic suma'}`;}
 else if(!edificio.value&&w.clase==='exterior'){base.titulo=edificioNombre(w.lote);base.sub='Clic para pintar este edificio';}
 const d=miDisenoDe(w.numero);if(d){base.estado=edificio.value?`Tu borrador «${d.titulo}» · clic para retomarlo y Enter para pintar`:`Aquí tienes un borrador, «${d.titulo}»`;base.libre=true;}if(avisoSel){base.estado=avisoSel;base.libre=false;}return base;}
const edificioNombre=l=>esCasa(l)?(plan.isla.casas[+l.slice(1)]?.direccion?.texto?'Casa · '+plan.isla.casas[+l.slice(1)].direccion.texto:'Esta casa'):plan.lots[l]?.bname||plan.lots[l]?.name||'Este edificio';
function senalarRaton(e){if(!pintando.value||!recuadro||!camera)return;const r=renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);
 rayoRaton.setFromCamera(ndc,camera);const o=rayoRaton.ray.origin,d=rayoRaton.ray.direction,h=porRayo(paredes,o,d,puedeVer(o,d));paredBajo=h?.w||null;
 ultimoEvento=e;
 // (con algo elegido, el velo se ve sobre lo elegido; si no, sobre la pared bajo el ratón)
 if(seleccion.length){const Z=zonaDeSel();if(recuadro.zona!==Z){recuadro.vestir(scene);recuadro.mostrar(Z);}const P=h&&seleccion.includes(h.w)?recuadro.marcar(h.p):recuadro.marcar(null);pared.value=letreroDe(h?.w&&seleccion.includes(h.w)?h.w:seleccion[0],P);return;}
 const w=paredBajo;if(w&&w!==recuadro.actual)recuadro.vestir(scene);const P=w?recuadro.senalar(w,h?.p||null):(recuadro.ocultar(),null);/* (la cuadrícula va proyectada sobre la pared misma —recuadro3d.js—) */
 pared.value=w?letreroDe(w,P):null;}
// (lo del diseño de esa pared —engine/murales.js estadoDePared—: título, autor, votos, hasta cuándo está protegido o quién la usa)
const fecha=d=>d.toLocaleDateString('es-CO',{day:'numeric',month:'short'});
function muralDe(w){const E=estadoDePared(w.numero,murales,new Date(),yo),d=E.diseno;
 const estado=E.reservadaPor?`En uso por ${E.reservadaPor}`:w.clase!=='exterior'?(d?'Adentro: sin protección':'Adentro: de quien vive aquí'):E.protegidoHasta&&d?.autor!==yo?`Protegido hasta el ${fecha(E.protegidoHasta)}`:'Libre para pintar';
 return {estado,libre:E.libre,diseno:d?{id:d.id,titulo:d.titulo,autor:d.autor,likes:d.likes,dislikes:d.dislikes,miVoto:d.miVoto||0,paredes:d.paredes.length,mio:d.autor===yo}:null};}
async function votar(valor){const d=pared.value?.diseno;if(!d||d.mio)return;const v=d.miVoto===valor?0:valor,r=await accionMural(seed.value,team.value,yo,{accion:'votar',diseno:d.id,valor:v});
 if(!r.ok)return;const D=murales.disenos.find(x=>x.id===d.id);if(D){D.likes=r.likes;D.dislikes=r.dislikes;D.miVoto=v;D.protegidoHasta=r.protegidoHasta;}
 const w=paredFija||paredBajo;if(w)pared.value={...pared.value,...muralDe(w)};}
// EL MODO EDIFICIO (2026-11-24, Miguel: «que al trabajar en un edificio se cargue en 3D sólo el edificio, en un plano 3D, y ahí sí
// seleccionamos los espacios a trabajar; así podemos ver sin salir a la ciudad»). F, con el ratón sobre una pared (o con algo elegido, o
// parado junto a un edificio): se ve sólo ese edificio —lo demás de la ciudad se esconde— y la cámara gira a su alrededor: arrastrar gira,
// la rueda acerca. Se elige y se pinta como en el modo pintar (clic, Mayús+clic, Enter abre el editor). F o Esc (sin nada elegido) vuelve.
const ORBITA={min:6,max:120};let orbita=null;
// (una casa del monte como la arma vivienda3d —sus colores y cortinas del 2D— y el kit de sus muebles: para crearlas todas y para aislar una)
function itemDeCasa(c0){const c={...c0,spec:entregaCasa(c0.spec)};return {spec:c.colores||c.cortinas?{...c.spec,...(c.colores?{colores2d:c.colores}:{}),...(c.cortinas?{cortinas2d:c.cortinas}:{})}:c.spec,x:c.x,y:c.nivel,z:c.z,ry:c.ry};}
const kitCasas=()=>furniture||casa2?{...(furniture||{}),...(casa2||{}),...(tienda||{})}:null;
const esCasa=l=>typeof l==='string'&&l[0]==='c';
// EL ESTUDIO (2026-11-24, Miguel: «deberíamos poder aislar cualquier elemento del mapa… moví el editor del edificio y empiezan a aparecer
// como habitaciones de otros lugares… debería ser como un editor limpio donde se está trabajando solo ese edificio… no tiene que compartir
// nada con respecto al mapa»): ya no se esconde la ciudad pedazo a pedazo —las mallas van fundidas por zona y siempre se colaba algo—. Se
// arma APARTE un mundo con sólo ese edificio (world3d buildWorld con solo: el plano entero, para que sus medianeras sigan siendo
// medianeras, pero un solo edificio dibujado y ningún piso de la ciudad) o esa casa, sobre un piso con su grilla, y la escena dibuja eso
// en vez de la ciudad: la ciudad sale de la escena entera y vuelve al salir. Lo pintado, el recuadro y las divisiones se mudan al estudio
// mientras dure (sólo lo de ese edificio se ve). Los números de pared y lo pintado son los del plano de la ciudad: todo cae en su lugar.
let estudio=null;
// LAS CAPAS DEL ESTUDIO (2026-11-24, Miguel: «una forma de poder desacoplar las cosas para poderlas ver bien… quitar todos los pisos y
// escaleras y todo eso, y mirar sólo el cascarón»): la fachada, las losas (pisos y techo), las escaleras y el interior (tabiques,
// escaleras de adentro, marcos, muebles: de todos los pisos, world3d armarInterior) se prenden y apagan; y el CORTE en un piso quita lo
// que queda arriba de él (un plano de recorte a CORTE.alto de su piso), con el interior hasta ese piso.
const capas=reactive({fachada:true,losas:true,escaleras:true,interior:false}),corte=ref(null),pisosEst=ref(0);
function aplicarCapas(){if(!estudio)return;const G=estudio.contenido.group;
 G.traverse(o=>{const n=o.name||'';if(n.startsWith('capa:'))o.visible=capas[n.slice(5)]!==false;else if(n==='escaleras-azotea')o.visible=capas.escaleras;});
 if(estudio.interior){estudio.group.remove(estudio.interior.group);estudio.interior.dispose();estudio.interior=null;}
 const W=estudio.contenido.world;if(capas.interior&&W?.armarInterior){const pisos=corte.value==null?null:new Set(Array.from({length:corte.value+1},(_,i)=>i));estudio.interior=W.armarInterior(estudio.lote,{pisos});estudio.group.add(estudio.interior.group);}
 if(!edificio.value?.depto)renderer.clippingPlanes=corte.value==null?[]:[new THREE.Plane(new THREE.Vector3(0,-1,0),(world.lots.get(estudio.lote)?.raise||0)+corte.value*3+CORTE.alto)];}
function capa(k){capas[k]=!capas[k];aplicarCapas();}
function cortarEn(n){corte.value=n;if(n!=null&&orbita){orbita.cy=(world.lots.get(estudio?.lote)?.raise||0)+n*3+1;}aplicarCapas();}
const padrePintura=()=>estudio?.group||world.group;
function abrirEstudio(contenido,{cx,cz,base,R,lote}){const g=new THREE.Group();g.name='estudio';g.add(contenido.group);
 const piso=new THREE.Mesh(new THREE.PlaneGeometry(R*2,R*2),new THREE.MeshStandardMaterial({color:'#4a4d53',roughness:1}));piso.rotation.x=-Math.PI/2;piso.position.set(cx,base-.03,cz);piso.receiveShadow=true;g.add(piso);
 const grilla=new THREE.GridHelper(R*2,Math.round(R*2),0x6c7078,0x55585e);grilla.position.set(cx,base-.02,cz);grilla.material.transparent=true;grilla.material.opacity=.55;g.add(grilla);
 const aisla=new THREE.Group();aisla.name='grafiti-aislado';g.add(aisla);
 const escondidos=[avatar?.holder,marker,sky,stars].filter(Boolean).map(o=>[o,o.visible]);for(const [o] of escondidos)o.visible=false;
 for(const o of [grafitis?.group,recuadro?.group,grupoDiv])if(o)g.add(o);
 scene.remove(world.group);scene.add(g);
 estudio={group:g,contenido,aisla,escondidos,lote,fondo:scene.background,niebla:[scene.fog.near,scene.fog.far]};filtrarEstudio();
 Object.assign(capas,{fachada:true,losas:true,escaleras:true,interior:false});corte.value=null;pisosEst.value=typeof lote==='number'?plan.lots[lote]?.floors||0:0;
 scene.background=new THREE.Color('#393b40');scene.fog.near=900;scene.fog.far=1000;return aisla;}
// (en el estudio, de lo pintado y de las divisiones de la ciudad, sólo lo de ese edificio: lo demás no se ve —recuadro3d setSolo—)
function filtrarEstudio(){const l=estudio?.lote??null;recuadro?.setSolo(l);for(const m of grupoDiv?.children||[])m.visible=l==null||m.userData.lote===l;}
function cerrarEstudio(){if(!estudio)return;const E=estudio;estudio=null;scene.remove(E.group);if(E.interior){E.group.remove(E.interior.group);E.interior.dispose();}corte.value=null;
 for(const o of [grafitis?.group,recuadro?.group,grupoDiv])if(o)world.group.add(o);
 E.group.remove(E.contenido.group);E.contenido.dispose?.();E.group.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});
 for(const [o,v] of E.escondidos)o.visible=v;filtrarEstudio();scene.add(world.group);scene.background=E.fondo;[scene.fog.near,scene.fog.far]=E.niebla;}
// (un edificio solo: el plano entero, pero sólo sus casillas sin vaciar y sólo él armado; sin árboles ni mobiliario)
function mundoDeLote(lote){const L=plan.lots[lote],vacio=new Uint8Array(city.W*city.H).fill(1);
 for(const p of L.parts)for(let y=p.y/CELL;y<(p.y+p.h)/CELL;y++)for(let x=p.x/CELL;x<(p.x+p.w)/CELL;x++)vacio[y*city.W+x]=0;
 const kit=furniture||office?{...(furniture||{}),...(office||{})}:null,a=performance.now();
 const w=buildWorld(city,{plan,vacio,solo:new Set([lote]),downtown,nature,furniture:kit,arboles:false,mobiliario:false});tiempos.estudio=Math.round(performance.now()-a);
 // (lo que el mundo arma sin mirar los lotes —el suelo y los andenes de toda la ciudad, las puntas de las esquinas, los públicos, los
 // letreros—: fuera. El suelo, siempre —el estudio trae el suyo—; lo demás, si no toca el terreno del edificio con 3 m de margen; las
 // instancias, una por una)
 {const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),m=3,caja=new THREE.Box3(new THREE.Vector3(Math.min(...xs)-m,-50,Math.min(...zs)-m),new THREE.Vector3(Math.max(...xs)+m,500,Math.max(...zs)+m));
  const bb=new THREE.Box3(),m4=new THREE.Matrix4(),cero=new THREE.Matrix4().makeScale(0,0,0),p=new THREE.Vector3(),fuera=[];w.group.updateMatrixWorld(true);
  w.group.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh||o.isBatchedMesh||o.isLine||o.isPoints))return;if(/^suelo/.test(o.name||'')){fuera.push(o);return;}
   if(o.isInstancedMesh){let n=0;for(let k=0;k<o.count;k++){o.getMatrixAt(k,m4);p.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);if(!caja.containsPoint(p)){o.setMatrixAt(k,cero);n++;}}if(n)o.instanceMatrix.needsUpdate=true;return;}
   if(o.isBatchedMesh)return;bb.setFromObject(o);if(!bb.isEmpty()&&!bb.intersectsBox(caja))fuera.push(o);});
  for(const o of fuera)o.visible=false;}
 return {group:w.group,world:w,dispose:()=>w.dispose()};}
function entrarEdificio(lote){if(esCasa(lote))return entrarCasa(+lote.slice(1));const L=plan.lots[lote];if(!L?.parts?.length||edificio.value)return;seleccion=[];seleccionN.value=0;adentroSel.value=false;zonaSel=null;avisoSel='';recuadro?.ocultar();
 const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,alto=L.floors*3+(world.lots.get(lote)?.raise||0);
 const r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),alto);
 // (desde donde está la cámara, para no perder la orientación)
 const yaw=Math.atan2(camera.position.x-cx,camera.position.z-cz);
 orbita={cx,cy:alto/2,cz,yaw,pitch:.32,dist:Math.min(ORBITA.max,r*1.7),antes:{pos:camera.position.clone(),quat:camera.quaternion.clone()}};
 // (AISLADO, como en Blender —2026-11-24, Miguel: «no muestres las calles, sólo un plano: como la casa en un espacio 3D de Blender»—: fondo gris,
 // sin niebla, un piso con su grilla de 1 m; y donde un vecino tapa la fachada, una pared roja: «aquí no se puede pintar»)
 const aisla=abrirEstudio(mundoDeLote(lote),{cx,cz,base:0,R:Math.max(40,r*3),lote});
 aisla.add(tapadasGrupo(L));
 orbita.aisla=aisla;visKey='edificio';
 edificio.value={lote,nombre:L.bname||L.name||'Edificio'};if(!pintando.value)setPintando(true);controls?.unlock();recuadro?.vestir(scene);}
// (lo que tapa un vecino: el cartel rojo «AQUÍ NO SE PUEDE PINTAR» —violeta, el penthouse— y detrás el muro; para el estudio y la vista de la pregunta)
function tapadasGrupo(L){const aisla=new THREE.Group();aisla.name='tapadas';
 for(const T of [...tapadasDe(L),...tapadasDe(L,paredesPenthouse(L).filter(w=>!paredesTapadas(plan,L).some(t=>t.id===w.id))).map(T=>({...T,ph:true}))/* (lo tapado gana: ya no se ve) */]){const m=new THREE.Mesh(new THREE.PlaneGeometry(T.ancho,T.alto),new THREE.MeshBasicMaterial({map:texturaTapada(T.ancho,T.alto,T.ph),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
  m.position.set(T.x+T.n[0]*.06,T.y,T.z+T.n[1]*.06);m.rotation.y=Math.atan2(T.n[0],T.n[1]);m.renderOrder=3;aisla.add(m);}
 // (detrás del cartel de lo tapado, el muro: el 3D no lo pone —se apoya en el del vecino— y en el estudio, sin vecino, se veía el
 // interior a través del cartel; en el cascarón y el corte esa cara quedaba abierta. 2026-11-24, el recorrido de render)
 {const mm=new THREE.MeshStandardMaterial({color:'#b9b3a8',roughness:1});for(const T of tapadasDe(L)){const b=new THREE.Mesh(new THREE.BoxGeometry(T.ancho,T.alto,.2),mm);b.position.set(T.x-T.n[0]*.1,T.y,T.z-T.n[1]*.1);b.rotation.y=Math.atan2(T.n[0],T.n[1]);b.castShadow=b.receiveShadow=true;aisla.add(b);}}
 return aisla;}
// (las paredes que tapa un vecino, juntas por fachada y por tramo: los pisos con el mismo tramo, un solo rectángulo —su centro, su normal y su medida—)
function tapadasDe(L,lista=paredesTapadas(plan,L)){const por=new Map();for(const w of lista){const g=por.get(w.codigo)||por.set(w.codigo,{w,u0:1e9,u1:-1e9,y0:1e9,y1:-1e9}).get(w.codigo);g.u0=Math.min(g.u0,w.u0);g.u1=Math.max(g.u1,w.u1);g.y0=Math.min(g.y0,w.y0);g.y1=Math.max(g.y1,w.y0+w.alto);}/* (todo lo tapado de una fachada, un solo rectángulo) */
 return [...por.values()].map(({w,u0,u1,y0,y1})=>{const F=muroExterior(plan.lots[w.lote],w.codigo),ry=Math.atan2(w.n[0],w.n[1]),k=(u0+u1)/2-F.ancho/2;return {x:F.c.x+Math.cos(ry)*k,z:F.c.z-Math.sin(ry)*k,y:(y0+y1)/2,n:w.n,ancho:u1-u0,alto:y1-y0};});}
// (la textura de una pared tapada: rojo con franjas y el letrero, a 64 px por metro)
function texturaTapada(an,al,ph=false){/* (ph: la del penthouse, violeta —su fachada no se pinta—) */const k=64,c=document.createElement('canvas');c.width=Math.max(64,Math.round(an*k));c.height=Math.max(64,Math.round(al*k));const g=c.getContext('2d');
 g.fillStyle=ph?'rgba(112,62,160,.9)':'rgba(196,48,43,.9)';g.fillRect(0,0,c.width,c.height);g.strokeStyle='rgba(255,255,255,.14)';g.lineWidth=10;for(let x=-c.height;x<c.width;x+=36){g.beginPath();g.moveTo(x,c.height);g.lineTo(x+c.height,0);g.stroke();}
 g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=4;g.strokeRect(2,2,c.width-4,c.height-4);
 const t1=Math.min(c.width/12,c.height/4,96),t2=t1*.55;g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font=`800 ${t1}px system-ui,sans-serif`;g.fillText(ph?'PENTHOUSE':'AQUÍ NO SE PUEDE PINTAR',c.width/2,c.height/2-t2*.7,c.width-20);
 g.font=`600 ${t2}px system-ui,sans-serif`;g.fillText(ph?'Su fachada no se pinta':'La tapa el edificio vecino',c.width/2,c.height/2+t1*.7,c.width-20);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
// (UNA CASA DEL MONTE, AISLADA —2026-11-24, Miguel: «que también hagas lo mismo con las casas: que quede la casa en un plano»—: las casas
// van fundidas por zona —vivienda3d, baldosas— y no se puede esconder una sola; se arma esa casa sola —createHouses con ella— y se
// esconde todo lo demás del mundo: la ciudad, las demás casas, el suelo)
function entrarCasa(i){const c=plan.isla?.casas?.[i];if(!c?.spec||edificio.value)return;seleccion=[];seleccionN.value=0;adentroSel.value=false;zonaSel=null;avisoSel='';recuadro?.ocultar();
 const ws=paredes.filter(w=>w.casa===i);if(!ws.length)return;const pts=ws.flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});
 const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,base=c.nivel||0,alto=Math.max(...ws.map(w=>w.y0+w.alto))-base+1.5,r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),alto);
 orbita={cx,cy:base+alto/2,cz,yaw:Math.atan2(camera.position.x-cx,camera.position.z-cz),pitch:.32,dist:Math.min(ORBITA.max,Math.max(ORBITA.min+4,r*1.9)),antes:{pos:camera.position.clone(),quat:camera.quaternion.clone()}};
 orbita.aisla=abrirEstudio(createHouses([itemDeCasa(c)],{kit:kitCasas()}),{cx,cz,base,R:Math.max(30,r*3),lote:'c'+i});visKey='edificio';
 edificio.value={lote:'c'+i,nombre:edificioNombre('c'+i)};if(!pintando.value)setPintando(true);controls?.unlock();recuadro?.vestir(scene);}
// (dónde está parado el jugador: el lote, el piso y el departamento del cuarto donde está, o null)
function deptoDelJugador(){const l=world.lotAt(player.x,player.z);
 // (adentro de una casa del monte —2026-11-27—: el piso de la casa donde está, con sus paredes de adentro —engine/casas-muros.js, cuarto 'casa'—)
 if(l<0){const i=viviendas?.houseAt?.(player.x,player.z),F=player.feet??0;if(i==null||!viviendas.dentro?.(player.x,player.z,F+1))return null;
  const ns=[...new Set(paredes.filter(w=>w.casa===i&&w.clase==='interior').map(w=>w.nivel))].sort((a,b)=>a-b);let nivel=null;for(const n of ns){const y=Math.min(...paredes.filter(w=>w.casa===i&&w.clase==='interior'&&w.nivel===n).map(w=>w.y0));if(y<=F+.6)nivel=n;}
  return nivel==null?null:{lote:'c'+i,nivel,unidad:null,cuarto:'casa',casa:i,tipo:'casa'};}
 if(!world.dentro?.(player.x,player.z,(player.feet??0)+1))return null;const L=plan.lots[l],nivel=Math.max(0,Math.floor(((player.feet??0)-(world.lots.get(l)?.raise||0)+.3)/3)),q=L?.levels?.[nivel]?.rooms.find(r=>player.x>r.x&&player.x<r.x+r.w&&player.z>r.y&&player.z<r.y+r.h);
 return q?q.unit!=null?{lote:l,nivel,unidad:q.unit}:{lote:l,nivel,unidad:null,cuarto:q.id,tipo:q.type}:null;}/* (sin departamento —un local, una oficina, una zona común—: ese cuarto solo, 2026-11-27) */
// LA CASA DE MUÑECAS (2026-11-24, Miguel: «sí, la casa de muñecas»): el departamento solo, abierto por arriba, visto desde arriba. Es el
// edificio aislado —entrarEdificio— con un CORTE: planos de recorte que quitan lo que queda más arriba de CORTE.alto sobre el piso del
// departamento —los pisos de arriba, el cielo raso, el techo— y lo que queda fuera de su planta (CORTE.margen de más). La cámara gira
// alrededor desde arriba; se eligen sus paredes de adentro con un clic, y Enter abre el departamento desarmado.
const CORTE={alto:2.55,margen:.35};
// (los planos del corte de un apartamento: arriba de CORTE.alto sobre su piso, debajo de su piso y fuera de su planta —con CORTE.margen—)
function cortesDepto(D){const qs=cuartosDe(D);if(!qs.length)return [];const x0=Math.min(...qs.map(r=>r.x)),x1=Math.max(...qs.map(r=>r.x+r.w)),z0=Math.min(...qs.map(r=>r.y)),z1=Math.max(...qs.map(r=>r.y+r.h)),m=CORTE.margen,y=pisoDepto(D)-.02;
 return [new THREE.Plane(new THREE.Vector3(0,-1,0),y+CORTE.alto),new THREE.Plane(new THREE.Vector3(0,1,0),-(y-.35)),new THREE.Plane(new THREE.Vector3(1,0,0),-(x0-m)),new THREE.Plane(new THREE.Vector3(-1,0,0),x1+m),new THREE.Plane(new THREE.Vector3(0,0,1),-(z0-m)),new THREE.Plane(new THREE.Vector3(0,0,-1),z1+m)];}
function entrarDepartamento(D){const L=plan.lots[D.lote],qs=cuartosDe(D);if(!qs.length)return;entrarEdificio(D.lote);if(!orbita)return;
 const x0=Math.min(...qs.map(r=>r.x)),x1=Math.max(...qs.map(r=>r.x+r.w)),z0=Math.min(...qs.map(r=>r.y)),z1=Math.max(...qs.map(r=>r.y+r.h)),m=CORTE.margen,ps=paredes.filter(deDepto(D)),y=ps.length?Math.min(...ps.map(w=>w.y0))-.02:(world.lots.get(D.lote)?.raise||0)+D.nivel*3;/* (el piso: el de sus paredes —con la escalinata, si la hay—) */
 Object.assign(orbita,{cx:(x0+x1)/2,cy:y+1,cz:(z0+z1)/2,pitch:.95,dist:Math.max(x1-x0,z1-z0)*1.35+5});
 renderer.clippingPlanes=cortesDepto(D);/* (lo de arriba de CORTE.alto, lo de abajo de su piso y lo de fuera de su planta) */
 if(orbita.aisla)orbita.aisla.traverse(o=>{if(o.isMesh&&o.material?.map)o.visible=false;});/* (los paneles rojos y violetas de la fachada no van aquí) */
 edificio.value={...edificio.value,depto:{...D},nombre:`${(n=>n[0].toUpperCase()+n.slice(1))(nombreDepto(D))} · ${edificioNombre(D.lote)}`};}
function salirEdificio(){if(!edificio.value)return;renderer.clippingPlanes=[];trazando.value=false;trazo=null;if(previa)previa.visible=false;cerrarEstudio();camera.position.copy(orbita.antes.pos);camera.quaternion.copy(orbita.antes.quat);euler.setFromQuaternion(camera.quaternion,'YXZ');
 edificio.value=null;orbita=null;visKey='';if(pintarDesdeMira){pintarDesdeMira=false;setPintando(false);}}
function pasoEdificio(){const o=orbita;if(!o)return;correrVista();const cp=Math.cos(o.pitch);camera.position.set(o.cx+Math.sin(o.yaw)*cp*o.dist,o.cy+Math.sin(o.pitch)*o.dist,o.cz+Math.cos(o.yaw)*cp*o.dist);camera.lookAt(o.cx,o.cy,o.cz);}
function ruedaEdificio(e){if(!(edificio.value||taller.value)||editor.value)return;e.preventDefault();orbita.dist=Math.max(ORBITA.min,Math.min(ORBITA.max,orbita.dist*(e.deltaY>0?1.12:1/1.12)));}
function loteParaEdificio(){if(paredBajo)return paredBajo.lote;if(seleccion.length)return seleccion[0].lote;const l=world.lotAt(player.x,player.z);if(l>=0)return l;
 // (si no, el edificio más cerca hacia donde se mira, a 30 m o menos)
 const f=new THREE.Vector3();camera.getWorldDirection(f);for(let d=2;d<=30;d+=1){const k=world.lotAt(player.x+f.x*d,player.z+f.z*d);if(k>=0)return k;}return -1;}
function setPintando(v){pintando.value=v;paredFija=paredBajo=null;seleccion=[];seleccionN.value=0;adentroSel.value=false;zonaSel=null;avisoSel='';ultimoEvento=null;if(v){controls?.unlock();recuadro?.vestir(scene);}else{recuadro?.ocultar();pared.value=null;if(edificio.value)salirEdificio();}}
// (sin el puntero capturado se mira arrastrando con el clic apretado —2026-10-18, Miguel lo probó sin clic y prefirió
// volver a esto—)
function onMove(e){if(taller.value&&e.target===renderer?.domElement||pintandoTaller){if(pintandoTaller){pintarTaller(e);return;}if(!drag&&taller.value.fase==='elegir'){const b=bajoTaller(e),id=b?.lz.p.id||null;if(id!==enTaller.encima){enTaller.encima=id;marcarTaller();}renderer.domElement.style.cursor=b?'pointer':'grab';}else if(!drag)renderer.domElement.style.cursor=bajoTaller(e)?'crosshair':'grab';}
 if(trazo){const p=pisoBajo(e);if(p){trazo.b=p;verTrazo();}return;}if(!drag&&!locked.value&&pintando.value&&e.target===renderer?.domElement&&!trazando.value)senalarRaton(e);if(!drag||locked.value)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
 if((edificio.value||taller.value)&&orbita){orbita.yaw-=dx*.006;orbita.pitch=Math.max(-.1,Math.min(1.35,orbita.pitch+dy*.005));return;}/* (en el modo edificio, arrastrar gira alrededor) */
 euler.setFromQuaternion(camera.quaternion,'YXZ');euler.y-=dx*.004;euler.x=Math.max(-1.45,Math.min(1.45,euler.x-dy*.004));camera.quaternion.setFromEuler(euler);}
function onLockError(){sinCaptura.value=true;}
// (EL CLIC DEL MODO PINTAR, por paso —2026-11-24, Miguel: «de la ciudad sale la selección "quiero pintar este edificio", luego pasa al 3D y ahí
// selecciona qué partes va a pintar»—: en la ciudad, una pared de afuera lleva a su edificio aislado —paso 2—; una de adentro se elige sola.
// En el edificio aislado, cada clic suma o quita una pared —sin Mayús: elegir es lo que se hace ahí—; la de un borrador mío, todas las suyas)
function onUp(e){if(taller.value||pintandoTaller){if(pintandoTaller&&taller.value)pintarTaller(e);/* (el último tramo del trazo) */pintandoTaller=false;trazoTaller=null;drag=null;return;}if(trazo){cerrarTrazo();return;}if(drag&&!drag.moved&&pintando.value){if(!edificio.value&&paredBajo?.clase==='exterior'){const l=paredBajo.lote;drag=null;entrarEdificio(l);return;}
  elegir(paredBajo,!!edificio.value||e.shiftKey||paredBajo?.clase==='interior');/* (adentro, cada clic suma o quita paredes del departamento) */senalarRaton(e);drag=null;return;}if(drag&&!drag.moved&&!sinCaptura.value)controls.lock();drag=null;}
function onKey(e){
 if(editor.value)return;/* (con el editor abierto, las teclas son suyas) */
 if(e.target.closest?.('button,input,select'))return;
 if(taller.value){if(e.type==='keydown'&&e.code==='Escape'){if(taller.value.fase==='pintar')faseTaller('elegir');else salirTaller();}if(e.type==='keydown'&&(e.code==='Enter'||e.code==='NumpadEnter'))faseTaller('pintar');return;}/* (en el taller, Esc vuelve a las partes y después sale; Enter pinta) */
 if(e.type==='keydown'&&pintando.value&&(e.code==='Enter'||e.code==='NumpadEnter')&&seleccion.length){abrirEditor();return;}
 if(e.type==='keydown'){
  if(e.code==='KeyF'&&!drone.value){if(edificio.value)salirEdificio();else{const dp=deptoDelJugador();if(dp)entrarDepartamento(dp);else{const l=loteParaEdificio();if(l>=0)entrarEdificio(l);}}}// (F: el modo edificio; adentro de un departamento, la casa de muñecas)
  if(e.code==='KeyP'&&!drone.value){const era=pintando.value;if(edificio.value)salirEdificio();setPintando(!era);}// (P: el modo pintar —2026-11-24, Miguel: «¿qué tal usar la letra P en vez del botón?»—)
  if(e.code==='Escape'&&pintando.value&&trazando.value){trazando.value=false;return;}/* (Esc: primero, dejar de trazar divisiones) */
  if(e.code==='Escape'&&pintando.value){if(seleccion.length){elegir(null,false);recuadro?.ocultar();pared.value=null;}else if(edificio.value)salirEdificio();else setPintando(false);}
  if(e.code==='KeyN'){night.value=!night.value;applyLight();}
  if(e.code==='KeyM')showMap.value=!showMap.value;
  if(e.code==='KeyL')alternarLinterna();
  // (O —de oclusión; hasta el 2026-11-24, la P—: las aberturas por donde la cámara ve adentro —rojo, cuentan; azul, tapadas—: world3d portales, para depurar)
  if(e.code==='KeyO'){const on=world?.portales?.();barrios?.portales?.(on);verPortales=!!on;}
  if(e.code==='KeyK'){verCapas.value=!verCapas.value;if(verCapas.value)refrescarCapas();}// (K: el panel de las capas de la ciudad —desarmarla—)
  if(e.code==='KeyG'&&e.type==='keydown'){grafico.abierto=!grafico.abierto;if(grafico.abierto)controls?.unlock();}// (G: el menú de gráficos)
  if(e.code==='KeyV')toggleDrone();// (volar: la cámara libre, para mirar la ciudad desde arriba)
  if(aBordo&&e.type==='keydown'&&(e.code==='KeyE'||e.code==='KeyR')){if(e.code==='KeyE')bajarBus();else cambiarAsiento();return;}
  if(e.type==='keydown'&&!drone.value&&((e.code==='KeyE'&&accionCerca?.trepa)||(e.code==='KeyR'&&accionCerca?.alterna?.trepa))){trepar(e.code==='KeyE'?accionCerca.trepa:accionCerca.alterna.trepa);return;}
  if(e.code==='KeyE'||e.code==='KeyQ'){const d=e.code==='KeyE'?1:-1;if(e.code==='KeyE'&&accionCerca?.bus&&!drone.value){subirBus(accionCerca.bus);accionCerca=null;accionReloj=0;}else if(e.code==='KeyE'&&accionCerca?.carro&&!drone.value){abrirCarro(accionCerca.carro);accionCerca=null;accionReloj=0;}else if(e.code==='KeyE'&&accionCerca?.puerta&&!drone.value){alternarPuerta(accionCerca.puerta);accionCerca=null;accionReloj=0;}else if(world.elevatorAt(player.x,player.z,player.feet))ride(d);
   else if(e.code==='KeyE'&&acciones?.activa)acciones.terminar();else if(e.code==='KeyE'&&!drone.value&&(accionCerca=acciones?.cerca())?.u){acciones.empezar(accionCerca);accionReloj=0;}}
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  keys.add(e.code);
 }else keys.delete(e.code);
}
function onBlur(){keys.clear();}
// (la rueda: acercar y alejar la cámara de arriba, entre 4 y 18 m)

let resize;
onMounted(async()=>{
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.localClippingEnabled=true;renderer.setPixelRatio(Math.min(CALIDADES[grafico.calidad].max,(window.devicePixelRatio||1)*1.5));// 1,5 y no 2: en pantallas retina casi no se nota y dibuja ~44 % menos píxeles
 renderer.info.autoReset=false;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;
 host.value.appendChild(renderer.domElement);
 scene=new THREE.Scene();scene.fog=new THREE.Fog(0xcad9e2,45,240);
 camera=new THREE.PerspectiveCamera(72,1,.15,2400);
 sky=makeSky();sky.renderOrder=-1;stars=makeStars();etiquetar(sky,'cielo');etiquetar(stars,'cielo');scene.add(sky,stars);
 hemi=new THREE.HemisphereLight(0xe3eef8,0x8a8170,1.25);scene.add(hemi);
 sun=new THREE.DirectionalLight(0xfff1dc,2.6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:1,far:260});sun.shadow.bias=-.0004;sun.shadow.normalBias=.04;
 scene.add(sun,sun.target);
 for(let i=0;i<STREET_LIGHTS;i++){const l=new THREE.PointLight(0xffc98a,0,15,1.4);l.visible=false;scene.add(l);streetLights.push(l);}
 // Postproceso: el brillo de ventanas, avisos y faros de noche. Con MSAA en el buffer para no perder el antialias.
 composer=new EffectComposer(renderer,new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:4,stencilBuffer:true}));
 // Contornos grises en aristas y siluetas (antes del brillo nocturno).
 composer.addPass(new RenderPass(scene,camera));composer.addPass(edgePass=new EdgePass(scene,camera));
 bloom=new UnrealBloomPass(new THREE.Vector2(1,1),.55,.45,.92);composer.addPass(bloom);
 // (el contorno de lo mirado con Mayús, por su silueta —2026-11-27—: una copia del objeto, seleccionada; sólo el borde de afuera que se ve, sin
 // las aristas de atrás)
 contornoPass=new OutlinePass(new THREE.Vector2(256,256),scene,camera);Object.assign(contornoPass,{edgeStrength:5,edgeThickness:2,edgeGlow:0,pulsePeriod:0});contornoPass.visibleEdgeColor.set(MIRA.verde);contornoPass.hiddenEdgeColor.set(0,0,0);contornoPass.enabled=false;
 // (lo tapado no se dibuja —2026-11-27, Miguel: «que el borde no se vea detrás de los árboles»—: la profundidad del pase, en 8 bits por canal
 // —el empaquetado RGBA de three la espera así; en media precisión erraba 1 a 2 m a 20 m— y leída sin filtrar —con el filtro lineal, en la
 // silueta mezclaba la del edificio con la del cielo y el borde salía «tapado»—; y un margen chico, porque la copia coincide con el original)
 {const M=contornoPass.prepareMaskMaterial;M.fragmentShader=M.fragmentShader.replace('(-vPosition.z > viewZ)','(-vPosition.z > viewZ + 0.1 + viewZ*0.002)');M.needsUpdate=true;
  const D=contornoPass.renderTargetDepthBuffer;contornoPass.renderTargetDepthBuffer=new THREE.WebGLRenderTarget(D.width,D.height,{type:THREE.UnsignedByteType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});contornoPass.renderTargetDepthBuffer.texture.name='OutlinePass.depth';D.dispose();}

 composer.addPass(contornoPass);composer.addPass(new OutputPass());
 for(const rt of [composer.renderTarget1,composer.renderTarget2])rt.samples=CALIDADES[grafico.calidad].msaa;sun.castShadow=CALIDADES[grafico.calidad].sombras>0;if(CALIDADES[grafico.calidad].sombras)sun.shadow.mapSize.set(CALIDADES[grafico.calidad].sombras,CALIDADES[grafico.calidad].sombras);
 controls=new PointerLockControls(camera,renderer.domElement);
 controls.addEventListener('lock',()=>{locked.value=true;});
 // (si el navegador no deja capturar el ratón —p. ej. un navegador embebido—, se quita la tarjeta y se mira arrastrando)
 document.addEventListener('pointerlockerror',onLockError);controls.addEventListener('unlock',()=>{locked.value=false;keys.clear();});
 marker=new THREE.Mesh(new THREE.ConeGeometry(.7,1.5,4).rotateX(Math.PI),new THREE.MeshStandardMaterial({color:'#e3907c',emissive:'#e3907c',emissiveIntensity:.6}));marker.visible=false;etiquetar(marker,'jugador');scene.add(marker);
 // (tiempos de carga, para revisar desde la consola: __demo.tiempos)
 const PIEZAS=13;let hechas=0;// (12 paquetes de modelos y el plano)
 const t0=performance.now(),T=(n,pr)=>pr.then(v=>{tiempos[n]=Math.round(performance.now()-t0);carga.value.parte=Math.min(.8,++hechas/PIEZAS*.8);return v;});
 const cuadro=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 // El plano, en un worker mientras bajan los modelos (si el worker falla, load() lo arma acá).
 // (el plano: el guardado en IndexedDB —mapasGuardados.js, las salas precargadas— o armado en un worker y guardado)
 const planReady=T('plano',planoDe({seed:seed.value,team:team.value,parks}).then(r=>{tiempos.planoGuardado=r.guardado;/* (?pisos=N: la ciudad hasta su piso N —capas3d planoHastaPiso—) */const Q=new URLSearchParams(location.search),np=+(Q.get('pisos')||0),pl=np>=1?planoHastaPiso(r.plano,np):r.plano;/* (el cascarón, lo de siempre desde el 2026-11-28 —edificios y casas huecos—; ?completo=1 trae los pisos y los interiores) */return Q.get('completo')==='1'?pl:planoCascaron(pl);}));
[characters,carModels,buildings,downtown,plants,nature,furniture,office,nature2,casa2,tienda,animalKit]=await Promise.all([T('gente',loadCharacters().catch(()=>[])),T('autos',Promise.resolve(null)/* (2026-11-26, Miguel: «por ahora sólo cajas, saca los que tienen hartos polígonos»: los modelos de carro ya no se cargan; el tráfico va en cajas —traffic3d— y las patrullas estacionadas, con el carro de cajas de buildVehicle. Vuelven con loadCars()) */),T('edificios',loadIslandBuildings().catch(()=>null)),T('centro',loadDowntown().catch(()=>null)),T('plantas',loadPlants().catch(()=>null)),T('naturaleza',loadNature().catch(()=>null)),T('muebles',loadHouseKit().catch(()=>null)),T('oficina',loadOffice().catch(()=>null)),T('naturaleza2',loadNature2().catch(()=>null)),T('casa2',loadCasa2().catch(()=>null)),T('tienda',loadTienda().catch(()=>null)),T('animales',loadAnimals().catch(()=>null))]);if(casa2)office={...(office||{}),...casa2};if(tienda)office={...(office||{}),...tienda};/* (y la comida de Tienda, F_*; los muebles de Casa2 van con los de oficina, C2_*) */
 carga.value.etapa='Trazando las calles…';
 {const ready=await planReady;carga.value={parte:.82,etapa:'Levantando los edificios…',lista:false};await cuadro();// (armar el mundo ocupa el hilo unos segundos: el texto se pinta antes)
  const a=performance.now();load(ready);tiempos.armarMundo=Math.round(performance.now()-a);}tiempos.total=Math.round(performance.now()-t0);applyLight(true);
 carga.value={parte:1,etapa:'Listo',lista:false};
 // Para revisar desde la consola: mover al jugador y la cámara sin teclado.
 // (el modo aristas —lib/aristas3d.js, 2026-11-22—: para leer una captura; ?aristas=1 o __demo.aristas(true))
let matAristas=null;const aristas=(on=true)=>{if(!scene)return false;scene.overrideMaterial=on?(matAristas||(matAristas=materialAristas())):null;return !!on;};
if(import.meta.env.DEV&&new URLSearchParams(location.search).get('aristas')==='1'){const prende=()=>{if(!aristas(true))setTimeout(prende,500);};setTimeout(prende,0);}// (hasta que la escena exista)
if(import.meta.env.DEV)window.__demo={get piezas(){return world?.piezas;},sql:t=>world?.piezas.sql(t),get pintando(){return pintando.value;},get vista3d(){return vista3d;},get taller(){return taller.value;},get enTaller(){return enTaller;},entrarTaller,salirTaller,alternarParte,faseTaller,borrarTaller,pincelTaller,grosorTaller,get calcasCiudad(){return calcasCiudad;},armarCalcasCiudad,get mirado(){return mirado;},objetivoMirado,abrirPregunta,aceptarPregunta,cerrarPregunta,get pregunta(){return pregunta.value;},pasoMira,grafico,get encima(){return encima;},trepar,teclas:keys,subirBus,bajarBus,cambiarAsiento,busCerca,seguirBus,get aBordo(){return aBordo;},get exhibidos(){return exhibidos;},abrirCarro,comprarCarro,get carroSel(){return carroSel.value;},get estadoMundo(){return estado;},capasCiudad,capa,cortarEn,capas,alternarLinterna,get linterna(){return linterna.value;},get recuadro(){return recuadro;},entrarDepartamento:D=>{if(!pintando.value)setPintando(true);entrarDepartamento(D);},entrarEdificio:l=>{if(!pintando.value)setPintando(true);entrarEdificio(l);},salirEdificio:()=>salirEdificio(),get orbita(){return orbita;},get oclusion(){return oclusion;},set oclusion(v){oclusion.on=!!v;if(visKey==='calle')soltarFuera();visKey='';},oclusionAhora(){if(visKey==='calle')soltarFuera();visKey='';actualizarVisibles();return oclusion;},aristas,caminar,get mundo(){return world;},get plan(){return plan;},get ayudaEsquinas(){return ayudaEsquinas;},set ayudaEsquinas(v){ayudaEsquinas=v;},get cerraduras(){return cerraduras;},tiempos,WORLD_TIMES,THREE,fps,get scene(){return scene;},player,camera,euler,get avatar(){return avatar;},view,get world(){return world;},get city(){return city;},get plan(){return plan;},get composer(){return composer;},get renderer(){return renderer;},get crowd(){return crowd;},get traffic(){return traffic;},get island(){return island;},get folk(){return folk;},get animals(){return animals;},get indoor(){return indoor;},get viviendas(){return viviendas;},get casas(){return casas;},keys,step,dronePos,render:renderFrame,get visKey(){return visKey;},get acciones(){return acciones;},portales:on=>{const r=world?.portales?.(on);barrios?.portales?.(r);verPortales=!!r;return r;},get estado(){return estado;},alternarPuerta,puertasCerca,get niebla(){return niebla;},get lugar(){return lugar.value;},fijarDron(x,y,z){Object.assign(dronePos,{x,y,z});despegue=null;},huecosTerrazas(){// (2026-10-16: rayos hacia abajo en 3×3 puntos de cada casilla de lote del monte: un hueco es ver más de 1 m bajo el lote y bajo la calle de al lado)
  const I=plan.isla,ray=new THREE.Raycaster(),out=[];let n=0;island.group.updateMatrixWorld(true);const objs=[];island.group.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh)objs.push(o);});
  const ejes=I.carreteras.filter(c=>c.puntos).flatMap(c=>c.puntos.slice(1).map((p,i)=>({a:c.puntos[i],b:p})));
  const calle=(x,z)=>{let best=null,bd=1e9;for(const {a,b} of ejes){const dx=b.x-a.x,dz=b.z-a.z,L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/L2)),dd=Math.hypot(x-a.x-t*dx,z-a.z-t*dz);if(dd<bd){bd=dd;best=a.h+(b.h-a.h)*t;}}return bd<14?best:null;};
  for(const c of I.cells){if(!c.lote||c.manzana==='mirador')continue;for(const u of [.1,.5,.9])for(const v of [.1,.5,.9]){const x=(c.x+u)*CELL,z=(c.y+v)*CELL;n++;ray.set(new THREE.Vector3(x,c.terraza+40,z),new THREE.Vector3(0,-1,0));const h=ray.intersectObjects(objs,false)[0];const ys=h?h.point.y:-99,cal=calle(x,z);if(ys<Math.min(c.terraza,cal??c.terraza)-1)out.push({c:[c.x,c.y],visto:+ys.toFixed(2),lote:c.terraza});}}
  return {muestras:n,huecos:out.length,ej:out.slice(0,5)};},get zonaAterrizaje(){return zonaAterrizaje;},toggleDrone,camDbg,get planoVista(){return planoVista;},setNight(v){night.value=v;applyLight(true);},get luz(){return luz;},get jugador(){return player;},get plan(){return plan;},get camara(){return camera;}};
 if(!host.value)return;// (si se dejó la ciudad mientras cargaba, ya no hay dónde dibujar)
 resize=new ResizeObserver(()=>{const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});
 resize.observe(host.value);
 renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('wheel',ruedaEdificio,{passive:false});window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);
 window.addEventListener('keydown',onKey);window.addEventListener('keyup',onKey);window.addEventListener('contextmenu',noMenu);window.addEventListener('blur',onBlur);
 frame=requestAnimationFrame(loop);
 await cuadro();carga.value={parte:1,etapa:'Listo',lista:true};
});
onBeforeUnmount(()=>{
 cancelAnimationFrame(frame);resize?.disconnect();controls?.unlock();controls?.dispose();
 window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);window.removeEventListener('contextmenu',noMenu);
 document.removeEventListener('pointerlockerror',onLockError);window.removeEventListener('keydown',onKey);window.removeEventListener('keyup',onKey);window.removeEventListener('blur',onBlur);
 world?.dispose();crowd?.dispose();traffic?.dispose();island?.dispose();folk?.dispose();composer?.dispose();renderer?.dispose();
});
</script>

<template>
 <div class="demo" :class="{pintando}">
  <div ref="host" class="view"></div>
  <div class="vineta" aria-hidden="true"></div>
  <div class="cross" v-if="locked&&view==='primera'" aria-hidden="true"></div>
  <div class="lift" v-if="lift">Ascensor · {{ lift.roof?'azotea':lift.floor===0?'planta baja':'piso '+lift.floor }}<span><kbd>E</kbd> subir · <kbd>Q</kbd> bajar</span></div>
  <div class="fade" :class="{on:fading}" aria-hidden="true"></div>

  <header class="hud">
   <RouterLink to="/" class="back" title="Volver a elegir la ciudad">mycity</RouterLink>
   <div v-if="rinde" class="rinde" aria-live="off" :class="{lento:rinde.fps<40,malo:rinde.fps<25}">
    <b>{{ rinde.fps }}</b><span>cuadros/s</span>
    <dl><dt>cuadro</dt><dd>{{ rinde.ms }} ms</dd><dt>el peor</dt><dd>{{ rinde.peor }} ms</dd><dt>dibujos</dt><dd>{{ rinde.llamadas.toLocaleString('es-CO') }}</dd><dt>triángulos</dt><dd>{{ rinde.tris.toLocaleString('es-CO') }} mil</dd><dt>resolución</dt><dd>{{ rinde.res }} · {{ rinde.escala }} %</dd><dt>tarjeta</dt><dd class="tarjeta">{{ rinde.tarjeta }}</dd></dl>
   </div>
   <button class="graf-btn" :class="{on:grafico.abierto}" title="Calidad y resolución (G)" @click="grafico.abierto=!grafico.abierto">Gráficos · {{ CALIDADES[grafico.calidad].nombre }}</button>
   <div v-if="grafico.abierto" class="graf">
    <b>Calidad</b><div class="opc"><button v-for="(c,k) in CALIDADES" :key="k" :class="{on:grafico.calidad===k}" @click="grafico.calidad=k">{{ c.nombre }}</button></div>
    <small>{{ grafico.calidad==='baja'?'Sin sombras, sin suavizado ni brillo; los autos y las plantas se simplifican antes.':grafico.calidad==='media'?'Sombras y suavizado a la mitad; el detalle baja un poco antes.':'Todo: sombras finas, suavizado 4×, brillo de noche y contornos.' }}</small>
    <b>Resolución</b><div class="opc"><button v-for="e in ESCALAS" :key="e" :class="{on:grafico.escala===e}" @click="grafico.escala=e">{{ e==='auto'?'Auto':e+' %' }}</button></div>
    <small>{{ grafico.escala==='auto'?'Baja sola si un cuadro tarda más de 36 ms y vuelve cuando sobra.':'Fija, sobre los píxeles de la pantalla.' }}<template v-if="rinde"> Ahora: {{ rinde.res }}.</template></small>
   </div>
   <EditorMural v-if="editor" :key="editor.diseno" :lienzo="editor.Z" :inicial="editor.inicial" :titulo="editor.titulo" :estado="editor.estado" :paredes="editor.paredes" @guardar="guardarEditor" @salir="salirEditor" @publicar="publicarEditor"/>
   <nav v-if="pintando&&!drone&&!editor" class="pasos" aria-label="Pasos para pintar"><template v-if="adentroSel||edificio?.depto"><span class="hecho">{{ edificio?.depto&&edificio.depto.unidad==null?(edificio.depto.casa!=null?"1 · Casa":"1 · Cuarto"):"1 · Departamento" }}</span><i>›</i><span class="on">2 · Paredes</span><i>›</i><span>3 · Pintar</span></template><template v-else><span :class="{on:!edificio,hecho:edificio}">1 · Edificio</span><i>›</i><span :class="{on:edificio}">2 · Partes</span><i>›</i><span>3 · Pintar</span></template>
    <button v-if="edificio||adentroSel" class="sig" :disabled="!seleccionN" @click="abrirEditor()">{{ seleccionN?`Pintar ${seleccionN} ${seleccionN===1?'pared':'paredes'}`:'Pintar' }} · Enter</button><button v-if="edificio?.depto&&edificio.depto.unidad!=null" :class="{on:trazando}" @click="trazando=!trazando;recuadro?.ocultar()" title="Arrastrar sobre el piso: una división; clic sobre una: borrarla">{{ trazando?'Divisiones: arrastra en el piso':'+ Divisiones' }}</button><button v-if="edificio" @click="salirEdificio()">{{ edificio.depto?'Volver adentro · F':'Volver a la ciudad · F' }}</button><button v-if="!edificio&&adentroSel" @click="entrarDepartamento({lote:seleccion[0].lote,nivel:seleccion[0].nivel,unidad:seleccion[0].unidad})">Ver desde arriba · F</button></nav>
   <nav v-if="edificio&&pisosEst&&!edificio.depto&&!editor&&!drone" class="capas" aria-label="Capas del edificio"><span>Ver</span><button v-for="(t,k) in {fachada:'Fachada',losas:'Pisos y techo',escaleras:'Escaleras',interior:'Interior'}" :key="k" :class="{on:capas[k]}" @click="capa(k)">{{ t }}</button><i></i><span>Cortar en</span><button :class="{on:corte==null}" @click="cortarEn(null)">—</button><button v-for="n in pisosEst" :key="n" :class="{on:corte===n-1}" @click="cortarEn(n-1)">{{ n-1 }}</button></nav>
   <div v-if="pintando&&!drone" class="tarrito on" aria-live="polite"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 9.5 11.5 3l7.5 7.5-6.5 6.5a2 2 0 0 1-2.8 0L5 12.3a2 2 0 0 1 0-2.8Z" fill="currentColor" opacity=".9"/><path d="M8 6.5 4.2 2.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19.5 14.5s2 2.4 2 3.6a2 2 0 0 1-4 0c0-1.2 2-3.6 2-3.6Z" fill="#c9f2dc"/></svg><span v-if="edificio">{{ edificio.nombre }} · clic: elegir paredes · arrastrar: girar · rueda: acercar</span><span v-else>Pintando · clic en un edificio para pintarlo; adentro, en tus paredes · <kbd>F</kbd> desde arriba · <kbd>P</kbd> para salir</span></div>
   <Transition name="sube"><div v-if="pared&&!drone" class="pared-pixel"><b>{{ pared.titulo }}</b><span>{{ pared.sub }}</span><span class="mural" v-if="pared.diseno"><i>«{{ pared.diseno.titulo }}»</i> de {{ pared.diseno.autor }}<template v-if="pared.diseno.paredes>1"> · {{ pared.diseno.paredes }} paredes</template><button class="voto" :class="{on:pared.diseno.miVoto===1}" :disabled="pared.diseno.mio" @click="votar(1)" title="Me gusta">▲ {{ pared.diseno.likes }}</button><button class="voto" :class="{on:pared.diseno.miVoto===-1,no:true}" :disabled="pared.diseno.mio" @click="votar(-1)" title="No me gusta">▼ {{ pared.diseno.dislikes }}</button></span><span class="estado" :class="{libre:pared.libre}">{{ pared.estado }}</span></div></Transition>
   <div v-if="carroSel" class="ficha-carro" role="dialog" aria-label="Un carro del concesionario"><small>{{ carroSel.concesionario }}</small><b>{{ carroSel.nombre }}</b>
    <div class="precio">{{ plata(carroSel.precio) }}</div><div class="saldo">Tu plata: <b>{{ plata(saldo) }}</b></div>
    <p v-if="carroSel.mio" class="mio">{{ carroSel.recien?'¡Es tuyo! Lo dejamos aquí, en el salón, con su placa verde.':'Este carro ya es tuyo.' }}</p><p v-else-if="carroSel.error" class="error">{{ carroSel.error }}</p>
    <div class="botones"><button v-if="!carroSel.mio" class="comprar" :disabled="saldo<carroSel.precio" @click="comprarCarro()">Comprar</button><button @click="carroSel=null">Cerrar</button></div></div>
   <Transition name="sube"><div v-if="miraTexto&&!pregunta" class="accion mira"><kbd>Clic</kbd> {{ miraTexto.replace(/^Clic · /,'') }}</div></Transition>
   <Transition name="sube"><div v-if="avisoVehiculo" class="accion">{{ avisoVehiculo }}</div></Transition>
   <Transition name="lado"><aside v-if="pregunta" class="pregunta"><div class="cab"><b>{{ pregunta.titulo }}</b><p>{{ pregunta.texto }}</p></div><div ref="cajaVista" class="vista"></div>
    <div class="botones"><button v-if="pregunta.puede" class="si" @click="aceptarPregunta">Sí, pintar</button><button @click="cerrarPregunta">{{ pregunta.puede?'No':'Cerrar' }}</button></div></aside></Transition>
   <template v-if="taller"><nav class="pasos" aria-label="Pasos para pintar"><span class="hecho">1 · Vehículo</span><i>›</i><span :class="{on:taller.fase==='elegir',hecho:taller.fase==='pintar'}">2 · Partes</span><i>›</i><span :class="{on:taller.fase==='pintar'}">3 · Pintar</span></nav>
    <aside class="taller" aria-label="Pintar el vehículo"><div class="cab"><b>{{ taller.nombre[0].toUpperCase()+taller.nombre.slice(1) }}</b>
      <p v-if="taller.fase==='elegir'">Toca las partes que quieres pintar: se marcan en verde. Arrastra afuera para girarlo.</p><p v-else>Clic o arrastra sobre la grilla para pintar; las ventanas, las ruedas y las luces no se pintan.</p></div>
     <div v-if="taller.fase==='elegir'" class="partes"><button v-for="p in taller.partes" :key="p.id" :class="{on:taller.elegidas.includes(p.id)}" @click="alternarParte(p.id)">{{ p.nombre }}</button></div>
     <div v-else class="paleta"><button v-for="(c,i) in GRAFITI.paleta" :key="i" :class="{on:pincelTaller===i,borra:!c}" :style="c?{background:c}:{}" :title="c||'Borrar'" @click="pincelTaller=i">{{ c?'':'×' }}</button></div>
     <div v-if="taller.fase==='pintar'" class="grosor"><span>Pincel</span><button v-for="g in [1,4,10]" :key="g" :class="{on:grosorTaller===g}" @click="grosorTaller=g"><i :style="{width:(4+g*1.4)+'px',height:(4+g*1.4)+'px'}"></i>{{ g*5 }} cm</button></div>
     <small class="cuenta">{{ taller.n }} píxeles pintados<template v-if="taller.fase==='pintar'"> · {{ taller.elegidas.length }} {{ taller.elegidas.length===1?'parte':'partes' }}</template></small>
     <div class="botones"><template v-if="taller.fase==='elegir'"><button class="si" :disabled="!taller.elegidas.length" @click="faseTaller('pintar')" title="Enter">{{ taller.elegidas.length?`Pintar ${taller.elegidas.length} ${taller.elegidas.length===1?'parte':'partes'}`:'Pintar' }}</button><button @click="salirTaller">Listo</button></template>
      <template v-else><button @click="faseTaller('elegir')">‹ Partes</button><button @click="borrarTaller">Borrar</button><button class="si" @click="salirTaller">Listo</button></template></div></aside></template>
   <Transition name="sube"><div v-if="accionTexto&&!edificio&&!taller&&!miraTexto&&!pregunta&&(locked||sinCaptura)" class="accion"><kbd>E</kbd> {{ accionTexto }}<template v-if="accionAlterna"> · <kbd>R</kbd> {{ accionAlterna }}</template></div></Transition>
   <div class="where"><b>{{ lugar?.titulo }}</b><span v-if="lugar?.sub" class="via">{{ lugar.sub }}</span><small><template v-if="LUGAR">{{ LUGAR.nombre }}, {{ LUGAR.pais.nombre }} · </template><kbd class="tabk">V</kbd> {{ drone?'aterrizar':'volar' }} · <kbd class="tabk">N</kbd> día/noche<template v-if="LAB"> · ciudad {{ seed }} · tamaño {{ team }}</template></small></div>
   <!-- (los botones de prueba —tamaño, otra ciudad, dron, día/noche—: sólo con ?lab=1; quedan en la página,
   ocultos, porque las pruebas de pantalla los usan) -->
   <div class="actions" v-show="LAB">
    <div class="sizes" role="group" aria-label="Tamaño de la ciudad">
     <button v-for="s in TAMANOS" :key="s" :class="{on:s===team}" @click="setTeam(s)">{{ s }}</button>
    </div>
    <button @click="otherCity">Otra ciudad</button>
    <button @click="toggleDrone" :class="{on:drone}">{{ drone?'Caminar':'Dron' }}</button>
    <button @click="night=!night;applyLight()">{{ night?'Día':'Noche' }}</button>
   </div>
  </header>

  <canvas v-show="showMap&&!pregunta&&!taller" ref="mini" class="mini" aria-label="Plano de la ciudad"></canvas>
  <aside v-if="verCapas" class="panel-capas" aria-label="Las capas de la ciudad"><b>Desarmar la ciudad</b> <small>(K)</small>
   <ul><li v-for="f in filasCapas" :key="f.k" :class="{sub:f.nivel,mal:f.mal}"><label><input v-if="!f.mal" type="checkbox" :checked="!f.quitada" @change="alternarCapa(f.k)"> {{ f.t }}</label><small>{{ f.mallas }} · {{ Math.round(f.tri/1000) }} mil tri</small></li></ul>
   <div class="pisos">Hasta el piso <button v-for="n in [0,1,2,3,4]" :key="n" :class="{on:pisosCiudad===n}" @click="irAPisos(n)">{{ n||'todos' }}</button></div></aside>
  <canvas v-show="linterna&&!edificio" ref="linternaCv" class="linterna" aria-label="La linterna: lo que se dibuja desde la cámara"></canvas>

  <Transition name="carga">
   <div v-if="!carga.lista" class="carga" role="status" aria-live="polite">
    <div class="carga-centro">
     <b class="carga-logo">mycity</b>
     <p class="carga-papel">{{ LUGAR?`${LUGAR.nombre}, ${LUGAR.pais.nombre}`:'La ciudad' }}</p>
     <div class="carga-barra" role="progressbar" :aria-valuenow="Math.round(carga.parte*100)" aria-valuemin="0" aria-valuemax="100"><i :style="{transform:`scaleX(${carga.parte})`}"></i></div>
     <p class="carga-etapa">{{ carga.etapa }}</p>
     <p class="carga-pista">De color plano, sin texturas: cada cosa con su color. Las viviendas se entregan vacías, con el baño y la cocina.</p>
    </div>
   </div>
  </Transition>
  <div v-if="carga.lista&&!locked&&!sinCaptura&&!pintando&&!carroSel&&!pregunta&&!grafico.abierto&&!miraTexto&&!taller" class="start">
   <div class="card" @click="controls.lock()">
    <b>Clic para pasear</b>
    <p class="paseo-nota">La ciudad, por ahora sola. <kbd>V</kbd> despega y aterriza; en el aire se avanza hacia donde se mira con WASD, Espacio sube, C baja y Shift acelera.</p>
    <dl>
     <dt>WASD</dt><dd>moverse</dd><dt>Ratón</dt><dd>mirar</dd><dt>Shift</dt><dd>correr</dd><dt>Espacio</dt><dd>saltar</dd>
     <dt>N</dt><dd>día / noche</dd><dt>M</dt><dd>plano</dd><dt>L</dt><dd>linterna: lo que se dibuja desde la cámara, en 2D</dd><dt>E · Q</dt><dd>en un ascensor: subir · bajar</dd><dt>E · R</dt><dd>usar lo de cerca (abrir y cerrar puertas, sentarse, asomarse…) · aclarar u opacar el vidrio de la ventana</dd><dt>Shift quieto</dt><dd>marca en verde lo que se puede pintar (edificio, casa, apartamento, bus o tu carro); clic: ¿pintarlo?</dd><dt>P</dt><dd>pintar: la pared bajo el ratón se marca en verde; clic elige, Mayús+clic suma, Enter abre el editor</dd><dt>F</dt><dd>pintando: ver sólo ese edificio y girar a su alrededor</dd><dt>Esc</dt><dd>soltar el ratón</dd>
    </dl>
   </div>
  </div>
 </div>
</template>

<style scoped>
.demo{position:fixed;inset:0;background:#0b0f15;overflow:hidden;color:#f4f1ea;font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.view{position:absolute;inset:0}
.view :deep(canvas){display:block}
.cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 0 0 1.5px rgba(0,0,0,.35);pointer-events:none}
.hud{position:absolute;left:16px;right:16px;top:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;pointer-events:none}
.hud>*{pointer-events:auto}
.back{width:42px;height:42px;border-radius:12px;background:#edb4a5;color:#343c42;display:grid;place-items:center;font-weight:900;font-size:11px;letter-spacing:.5px;text-decoration:none;transform:rotate(-4deg)}
.lift{position:absolute;left:50%;bottom:90px;transform:translateX(-50%);background:rgba(20,24,28,.72);color:#fff;padding:8px 14px;border-radius:10px;font-size:14px;display:flex;gap:12px;align-items:center;pointer-events:none;z-index:5}
.lift span{opacity:.8;font-size:12px}.lift kbd{background:rgba(255,255,255,.15);border-radius:4px;padding:1px 6px;font:11px ui-monospace,monospace}
.fade{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .28s;pointer-events:none;z-index:6}.fade.on{opacity:1}
/* (la tecla de la acción cercana: abajo al centro, sin tapar la mira) */
.where kbd.tabk{background:rgba(255,255,255,.18);border-radius:4px;padding:0 5px;font:inherit}
/* (el aviso del modo pintar —la P—: hasta el 2026-11-24 era un botón) */.tarrito{position:fixed;left:16px;bottom:16px;z-index:7;display:flex;align-items:center;gap:8px;padding:8px 13px 8px 10px;border-radius:12px;border:1px solid #2ee88a;background:#2ee88a;color:#0f2a1d;font:600 14px system-ui;pointer-events:none}
.pasos{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:7;display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:12px;background:rgba(20,24,28,.82);color:#cfd6d2;font:600 13px system-ui;pointer-events:auto;backdrop-filter:blur(6px);flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 32px)}
.panel-capas{position:fixed;top:90px;right:16px;z-index:9;width:min(330px,calc(100vw - 32px));max-height:calc(100vh - 120px);overflow:auto;padding:12px 14px;border-radius:12px;background:rgba(20,24,28,.9);color:#e8e4da;font:13px/1.35 system-ui}.panel-capas ul{list-style:none;margin:8px 0;padding:0;display:grid;gap:3px}.panel-capas li{display:flex;justify-content:space-between;gap:8px;align-items:center}.panel-capas li.sub{padding-left:18px;color:#cfc8b8}.panel-capas li.mal{color:#ff7a6b}.panel-capas small{color:#8e887c;white-space:nowrap}.panel-capas input{accent-color:#ffb547}.panel-capas .pisos{display:flex;gap:4px;align-items:center;flex-wrap:wrap}.panel-capas button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:#fff;border-radius:6px;padding:2px 7px;font:600 12px system-ui;cursor:pointer}.panel-capas button.on{background:#ffb547;color:#1b1b1b}
.capas{position:fixed;top:96px;left:50%;transform:translateX(-50%);z-index:7;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:12px;background:rgba(20,24,28,.82);color:#cfd6d2;font:600 12px system-ui;flex-wrap:wrap;max-width:calc(100vw - 32px)}
.capas span{opacity:.7}.capas i{width:1px;height:18px;background:rgba(255,255,255,.2)}.capas button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#cfd6d2;border-radius:7px;padding:3px 8px;font:600 12px system-ui;cursor:pointer}.capas button.on{background:#18a06a;border-color:#18a06a;color:#fff}
.pasos span{padding:3px 8px;border-radius:7px;opacity:.6}.pasos span.on{background:#2ee88a;color:#0f2a1d;opacity:1}.pasos span.hecho{opacity:.9}.pasos i{opacity:.4;font-style:normal}
.pasos button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:4px 10px;font:600 13px system-ui;cursor:pointer}.pasos button.sig{background:#2ee88a;border-color:#2ee88a;color:#0f2a1d}.pasos button.on{background:#c2408a;border-color:#e07ab5}.pasos button:disabled{opacity:.45;cursor:default}
.tarrito kbd{display:inline-block;padding:0 6px;border-radius:5px;background:#f2f2ef;color:#1d1f22;font:600 12px/1.5 system-ui}
.demo.pintando .view :deep(canvas){cursor:crosshair}
.pared-pixel{position:fixed;left:50%;bottom:12%;transform:translateX(-50%);background:rgba(20,24,28,.72);color:#fff;padding:7px 14px;border-radius:10px;font-size:13px;pointer-events:none;z-index:6;backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;gap:2px;border:1px solid rgba(24,160,106,.7)}
.pared-pixel b{color:#5fd49f;font-weight:600}.pared-pixel span{opacity:.85;font-size:12px}
.pared-pixel .mural{opacity:1;display:flex;align-items:center;gap:6px}.pared-pixel .mural i{font-style:normal;font-weight:600}
.pared-pixel .voto{pointer-events:auto;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;border-radius:6px;padding:1px 7px;font:600 12px system-ui;cursor:pointer}
.pared-pixel .voto.on{background:#2ee88a;border-color:#2ee88a;color:#0f2a1d}.pared-pixel .voto.no.on{background:#c0392b;border-color:#e2433b}.pared-pixel .voto:disabled{opacity:.5;cursor:default}
.pared-pixel .estado{color:#f2c230}.pared-pixel .estado.libre{color:#9ed27a}
.ficha-carro{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;min-width:260px;padding:16px 18px;border-radius:14px;background:rgba(20,24,28,.94);color:#f2efe8;font:14px/1.4 system-ui;box-shadow:0 12px 40px rgba(0,0,0,.5);display:grid;gap:6px}.ficha-carro small{color:#a9a294}.ficha-carro>b{font-size:20px}.ficha-carro .precio{font:700 24px system-ui;color:#ffd27a}.ficha-carro .saldo{color:#cfc8b8}.ficha-carro .mio{color:#5dff94;margin:4px 0}.ficha-carro .error{color:#ff7a6b;margin:4px 0}.ficha-carro .botones{display:flex;gap:8px;margin-top:6px}.ficha-carro button{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:6px 14px;font:600 13px system-ui;cursor:pointer}.ficha-carro button.comprar{background:#ffb547;color:#1b1b1b;border-color:#ffb547}.ficha-carro button:disabled{opacity:.4;cursor:not-allowed}
.accion{position:fixed;left:50%;bottom:20%;transform:translateX(-50%);background:rgba(20,24,28,.72);color:#fff;padding:8px 14px;border-radius:10px;font-size:15px;pointer-events:none;z-index:6;backdrop-filter:blur(6px)}
.accion kbd{display:inline-block;min-width:20px;padding:1px 6px;margin-right:6px;border-radius:5px;background:#f2f2ef;color:#1d1f22;font:600 13px/1.4 system-ui;text-align:center}
.where{background:rgba(20,24,28,.55);backdrop-filter:blur(8px);padding:6px 12px;border-radius:10px;min-width:150px}
.where b{display:block;font-size:15px}
.where .via{display:block;font-size:12px;opacity:.9;margin:1px 0 2px}
.where small{display:block;font:11px ui-monospace,SFMono-Regular,monospace;opacity:.7}
.actions{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
.actions button,.sizes button{border:1px solid rgba(255,255,255,.18);background:rgba(20,24,28,.55);backdrop-filter:blur(8px);color:inherit;border-radius:9px;padding:7px 12px;cursor:pointer;font:inherit}
.actions button:hover,.sizes button:hover{background:rgba(40,46,52,.75)}
.actions button.on{background:rgba(237,180,165,.9);color:#343c42;font-weight:700}
.sizes{display:flex;gap:2px;background:rgba(20,24,28,.35);border-radius:10px;padding:2px}
.sizes button{padding:5px 10px;border-color:transparent;background:transparent}
.sizes button.on{background:rgba(237,180,165,.9);color:#343c42;font-weight:700}
.linterna{position:absolute;left:16px;bottom:64px;z-index:6;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.45);max-width:calc(100vw - 32px);height:auto!important;pointer-events:none}
.mini{position:absolute;right:16px;bottom:16px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.35);opacity:.92;max-width:40vw;height:auto!important}
.start{position:absolute;inset:0;display:grid;place-items:center;background:rgba(8,10,14,.28);pointer-events:none}
.card{pointer-events:auto;cursor:pointer;background:rgba(20,24,28,.72);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:20px 26px;min-width:240px}
.card b{display:block;font-size:20px;margin-bottom:10px}
.card dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0}
.card dt{font:12px ui-monospace,SFMono-Regular,monospace;background:rgba(255,255,255,.12);border-radius:5px;padding:1px 7px;justify-self:start}
.card dd{margin:0;opacity:.85}
@media (max-width:640px){.mini{max-width:44vw}.where{min-width:0}}

/* EL HUD CON EL DISEÑO DE LA ENTRADA (2026-11-19): la partida usaba la letra del sistema y cajas grises; ahora comparte
   con InicioView los paneles de vidrio, Bungee en los títulos, Rubik en el texto, ámbar los ladrones y azul la policía.
   Van al final para pisar lo de arriba sin reordenar la hoja. */
.demo{--tx:#f5f2ea;--tx2:#c3cad6;--tx3:#8e97a6;--panel:rgba(14,20,33,.72);--borde:rgba(255,255,255,.12);--ladron:#ffa94d;--ladron2:#ff7a3d;--policia:#5aa9ff;--policia2:#3d7eff;--ok:#45d483;
 --t:'Bungee',Impact,system-ui,sans-serif;--c:'Rubik Variable','Rubik',system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--tx);font:14px/1.4 var(--c)}
/* (un oscurecido suave en los bordes: junta la imagen y le da aire de cámara; no tapa nada porque no recibe el ratón) */
.rinde{position:fixed;right:16px;top:14px;z-index:7;background:var(--panel);border:1px solid var(--borde);border-radius:12px;padding:8px 12px;backdrop-filter:blur(12px);display:grid;grid-template-columns:auto auto;align-items:baseline;gap:0 6px;pointer-events:none;font-variant-numeric:tabular-nums}
.rinde>b{font:400 26px var(--t);color:var(--ok)}.rinde.lento>b{color:var(--ladron)}.rinde.malo>b{color:#ff6b6b}.rinde>span{font-size:11px;color:var(--tx3)}
.pregunta{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(340px,calc(100vw - 32px));display:grid;gap:6px;color:var(--tx2)}
/* (la vista que gira se dibuja en el lienzo del juego, detrás: el recuadro del medio no lleva fondo ni desenfoque —es una ventana—; el título y los botones, cada uno con el suyo) */
.pregunta .cab,.pregunta .botones{background:var(--panel);border:1px solid var(--borde);border-radius:12px;padding:12px;backdrop-filter:blur(14px)}.pregunta .cab{display:grid;gap:6px}
.pregunta b{font:700 17px system-ui;color:var(--tx1,#fff)}.pregunta p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}.pregunta .vista{height:240px;border-radius:12px;border:2px solid #2ee88a;background:transparent;box-shadow:0 6px 24px rgba(0,0,0,.35)}
.pregunta .botones{display:flex;gap:8px}.pregunta .botones button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:9px;padding:8px;font:600 14px system-ui;cursor:pointer}.pregunta .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
.accion.mira kbd{background:#2ee88a;color:#0f2a1d}
/* (el taller de los vehículos: el panel a la derecha, como la pregunta) */
.taller{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(320px,calc(100vw - 32px));display:grid;gap:10px;padding:14px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;backdrop-filter:blur(14px);color:var(--tx2)}
.taller .cab{display:grid;gap:6px}.taller b{font:700 17px system-ui;color:var(--tx1,#fff)}.taller p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.taller .partes{display:flex;flex-wrap:wrap;gap:6px}.taller .partes button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:6px 10px;font:600 13px system-ui;cursor:pointer}.taller .partes button.on{background:rgba(46,232,138,.22);border-color:#2ee88a;color:#c9ffe3}
.taller .paleta{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}.taller .paleta button{height:24px;border-radius:5px;border:1px solid rgba(255,255,255,.25);cursor:pointer;color:#fff;font:700 13px system-ui;background:transparent}.taller .paleta button.on{outline:2px solid #2ee88a;outline-offset:1px}
.taller .cuenta{font-size:12px;color:var(--tx3)}
.taller .grosor{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx3)}.taller .grosor button{display:flex;align-items:center;gap:6px;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:8px;padding:4px 8px;font:600 12px system-ui;cursor:pointer}.taller .grosor button.on{border-color:#2ee88a;background:rgba(46,232,138,.18)}.taller .grosor i{display:inline-block;background:currentColor;border-radius:2px}
.taller .botones{display:flex;gap:8px}.taller .botones button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:9px;padding:8px;font:600 14px system-ui;cursor:pointer}.taller .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}.taller .botones button:disabled{opacity:.45;cursor:default}
.lado-enter-active,.lado-leave-active{transition:opacity .2s,transform .2s}.lado-enter-from,.lado-leave-to{opacity:0;transform:translate(20px,-50%)}
.graf-btn{position:fixed;right:16px;top:176px;z-index:7;background:var(--panel);border:1px solid var(--borde);border-radius:9px;padding:4px 10px;color:var(--tx2);font:600 12px system-ui;cursor:pointer;backdrop-filter:blur(12px)}.graf-btn.on{color:#1b1b1b;background:#ffb547}
.graf{position:fixed;right:16px;top:208px;z-index:8;width:250px;background:var(--panel);border:1px solid var(--borde);border-radius:12px;padding:10px 12px;backdrop-filter:blur(12px);display:grid;gap:4px;font-size:12px;color:var(--tx2)}.graf b{color:var(--tx1,#fff);font-size:12px;margin-top:4px}.graf small{color:var(--tx3);font-size:11px;line-height:1.35}
.graf .opc{display:flex;gap:4px}.graf .opc button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.06);color:var(--tx2);border-radius:7px;padding:4px 0;font:600 12px system-ui;cursor:pointer}.graf .opc button.on{background:#ffb547;color:#1b1b1b;border-color:#ffb547}
.rinde dd.tarjeta{max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rinde dl{grid-column:1/-1;display:grid;grid-template-columns:auto auto;gap:1px 10px;margin:4px 0 0;font-size:11px}.rinde dt{color:var(--tx3)}.rinde dd{margin:0;text-align:right;color:var(--tx2)}
.paseo-nota{margin:0 0 12px;max-width:380px;color:var(--tx2);font-size:13px;line-height:1.45}.paseo-nota kbd{background:#f5f2ea;color:#1b2130;border-radius:5px;padding:0 6px;font:600 11px/1.6 var(--c)}
.vineta{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 46%,transparent 58%,rgba(6,9,16,.34) 100%)}
.back{font:400 12px var(--t);letter-spacing:.5px;background:linear-gradient(135deg,var(--ladron),var(--ladron2));color:#2a1705;box-shadow:0 6px 18px rgba(255,122,61,.35),inset 0 1px 0 rgba(255,255,255,.35);transition:transform .18s}
.back:hover{transform:rotate(-4deg) scale(1.06)}
.where,.accion,.lift,.card{background:var(--panel);border:1px solid var(--borde);backdrop-filter:blur(12px) saturate(1.2);box-shadow:0 10px 30px rgba(0,0,0,.28)}
.where{border-radius:12px;padding:7px 14px}
.where b{font:400 14px var(--t);letter-spacing:.4px}
.where small{font:11px var(--c);color:var(--tx3);opacity:1}
.accion,.lift{border-radius:12px}
.accion kbd,.lift kbd,.where kbd.tabk{background:#f5f2ea;color:#1b2130;border-radius:6px;box-shadow:0 2px 0 rgba(0,0,0,.35);font:600 12px/1.5 var(--c);padding:0 7px}
.where kbd.tabk{font-size:10px;padding:0 5px;margin-right:2px}
.mini{border-radius:14px;border:1px solid var(--borde);box-shadow:0 10px 30px rgba(0,0,0,.4);opacity:.95}
.start{background:rgba(6,9,16,.3)}
.card{border-radius:18px;padding:22px 28px;animation:entra .35s cubic-bezier(.2,.8,.2,1);transition:transform .18s,border-color .18s}
.card:hover{transform:translateY(-2px);border-color:rgba(255,169,77,.55)}
.card b{font:400 22px var(--t);letter-spacing:.5px;margin-bottom:14px;color:var(--ladron)}
.card dl{gap:6px 16px}
.card dt{font:600 11px/1.6 var(--c);background:#f5f2ea;color:#1b2130;border-radius:6px;padding:0 8px;box-shadow:0 2px 0 rgba(0,0,0,.35)}
.card dd{color:var(--tx2);opacity:1}
.actions button,.sizes button{font:inherit}
.actions button.on,.sizes button.on{background:linear-gradient(135deg,var(--ladron),var(--ladron2));color:#2a1705}
@keyframes entra{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
/* (los avisos entran y salen en vez de aparecer de golpe; el translateX es el centrado que ya traían) */
.sube-enter-active,.sube-leave-active{transition:opacity .2s,transform .2s cubic-bezier(.2,.8,.2,1)}
.sube-enter-from,.sube-leave-to{opacity:0;transform:translateX(-50%) translateY(8px)}
/* LA CARGA: la ciudad de noche de la entrada, el título y una barra. La barra crece con transform (lo anima el
   compositor: sigue moviéndose aunque armar el mundo tenga ocupado el hilo). */
.carga{position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:linear-gradient(rgba(8,11,20,.72),rgba(8,11,20,.9)),url(/fondos/noche.jpg) center/cover #0b0f15}
.carga-centro{display:flex;flex-direction:column;align-items:center;gap:12px;width:min(420px,84vw);text-align:center}
.carga-logo{font:400 64px/1 var(--t);letter-spacing:4px;color:#fff3df;text-shadow:0 5px 0 var(--ladron2),0 14px 40px rgba(255,122,61,.4);transform:rotate(-3deg);animation:late 2.4s ease-in-out infinite}
.carga-papel{margin:0;font:400 13px var(--t);letter-spacing:2px;text-transform:uppercase;color:var(--ladron)}
.carga-barra{width:100%;height:10px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden;margin-top:10px;position:relative}
.carga-barra i{display:block;height:100%;border-radius:99px;transform-origin:left;background:linear-gradient(90deg,var(--ladron),var(--ladron2));transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.carga-barra::after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent);animation:brillo 1.4s linear infinite}
.carga-etapa{margin:0;color:var(--tx2);font-size:13px}
.carga-pista{margin:14px 0 0;color:var(--tx3);font-size:12.5px;line-height:1.5}
.carga-leave-active{transition:opacity .7s ease}.carga-leave-to{opacity:0}
@keyframes late{50%{transform:rotate(-3deg) scale(1.03)}}
@keyframes brillo{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.carga-logo,.carga-barra::after,.card{animation:none}.carga-barra i{transition:none}}
</style>
