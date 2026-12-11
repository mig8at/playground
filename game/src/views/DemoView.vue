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
import {EdgePass} from '../lib/edges3d.js';
import {materialAristas} from '../lib/aristas3d.js';
import {City} from '../engine/index.js';
import {generateBlueprint} from '../engine/blueprint.js';
import {planoDe} from '../lib/mapasGuardados.js';
import {TAMANOS,ciudadDe,ciudadAlAzar} from '../engine/lugares.js';
import {loadAnimals,createAnimals} from '../lib/animals3d.js';
import {loadDowntown} from '../lib/downtown3d.js';
import {detallePorPantalla,NIEBLA_DETALLE} from '../lib/niebla-detalle.js';
import {etiquetar,inventario,mostrarCapa,CAPAS,planoHastaPiso,planoCascaron,filasDeCapas,planoSoloPiso,pisosMaxDe} from '../lib/capas3d.js';
import {modeloDe,nombreModelo,LIMITE_CARROS} from '../engine/concesionario.js';
import {geometriaAuto,materialVidrio as materialVidrioAuto,AUTOS_DETALLE} from '../lib/autos3d.js';
import {loadPlants,loadNature,loadNature2,loadHouseKit,loadOffice,loadCasa2,loadTienda,plantasConNiebla,hacerImpostores,brilloDeLuz} from '../lib/nature3d.js';
import {createHouses} from '../lib/vivienda3d.js';
import {buildIsland,loadIslandBuildings,ISLAND_MARGIN,CLIFF,ISLA3D} from '../lib/island3d.js';
import {dibujarPlano,revisarContrato,revisarSuelo,revisarAndenes} from '../lib/plano3d.js';
import {buildWorld,CELL,EYE,FLOOR,WORLD_TIMES} from '../lib/world3d.js';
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
import {leerMiPaleta,guardarMiPaleta} from '../lib/miPaleta.js';
import {estadoDePared,validarDiseno,lienzoDeDiseno,lienzoDesplegado,partirDiseno,componerDiseno} from '../engine/murales.js';
import {usuarioActual,leerMurales,accionMural} from '../lib/pinturaGuardada.js';
import {claveCiudad,lienzoDe} from '../engine/grafiti.js';
import {crearTaller} from './demo/taller.js';
import {crearGraficos} from './demo/graficos.js';
import PanelObra from '../components/PanelObra.vue';
import PanelMonedas from '../components/PanelMonedas.vue';
import {crearObra} from './demo/obra.js';
import PanelCuenta from '../components/PanelCuenta.vue';
import PanelCubo from '../components/PanelCubo.vue';
import PanelCarro from '../components/PanelCarro.vue';
import PanelVivienda from '../components/PanelVivienda.vue';
import {ponerDiseno} from '../lib/cubo3d.js';
import {crearPresencia} from './demo/presencia.js';
import {crearPieles} from './demo/pieles.js';
import {crearBaldosas} from './demo/baldosas.js';
import {fugasDeUnidad,fugasDeCasa,fugasDesde,FUGAS} from '../lib/fugas-luz.js';
import {dinero} from '../engine/moneda.js';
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
import {crearVista} from './demo/vista.js';
import {crearMira} from './demo/mira.js';
import {crearInmobiliaria} from './demo/inmobiliaria.js';
import {crearCapas} from './demo/capas.js';
import {crearEstudio} from './demo/estudio.js';
import {crearPintar} from './demo/pintar.js';
import {crearLuz} from './demo/luz.js';
import {crearOculto} from './demo/oculto.js';
import {crearDron} from './demo/dron.js';
import {crearPaso} from './demo/paso.js';
import {crearCarga} from './demo/carga.js';
import {crearSalones} from './demo/salones.js';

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
// ladrones (la ronda, la persecución, las patrullas, las armas, el menú, la vida) vivió en game/before/ hasta el 2026-12-05, cuando se borró (queda en la historia de git).
// EL COLOR PLANO (2026-11-22, Miguel: «aplicar color a todo coherentemente desde el motor 2D hasta el 3D; por ahora no apliquemos
// texturas a nada, sólo color armónico»): todo de un color, sin texturas —lib/colorPlano3d.js, con los colores del motor:
// engine/colores.js y color.js—. Reemplaza al boceto blanco del mismo día.
let colorPlano=null;
const PRUEBA=route.query.prueba==='edificio',PRUEBA_LOTES=PRUEBA?String(route.query.lotes||'32,34').split(',').map(Number):null;
const seed=ref(+route.query.ciudad||(PRUEBA?2:LUGAR?.semilla||pickCity(team.value)));
let buildings=null,downtown=null,plants=null,nature=null,nature2=null,casa2=null,tienda=null,furniture=null,office=null;
// (las cerraduras de las viviendas: cerradas hasta que se compren —engine/propiedad.js—)
let cerraduras=null;
// (lo que el jugador abrió —puertas y ventanas— y queda así al volver: engine/estadoMundo.js, guardado por ciudad —lib/estadoGuardado.js—;
// en multijugador, lo mismo lo repartiría el servidor)
let estado=null,verPortales=false;const anotar=(tipo,clave,valor)=>{if(estado&&cambiar(estado,tipo,clave,valor))guardarEstado(seed.value,team.value,estado);};
// La carga (2026-11-19): antes eran ~20 s de pantalla negra. `carga.parte` va de 0 a 1 y `lista` la quita.
const carga=ref({parte:0,etapa:'Trayendo la ciudad…',lista:false});
const rinde=ref(null);
// (EL EDITOR DE TU CUBO —components/PanelCubo.vue, 2026-12-05—: abierto, {inicial, guardando, error}; U o el botón lo abren)
const editorCubo=ref(null);
const baseDelMotor=ref(false);// (2026-12-07: la ciudad publicada, vista con la base del motor de hoy —el interruptor de servidor/ciudad.mjs—)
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

// La ciudad limpia (2026-10-15, decisión de Miguel): sin gente ni árboles mientras la ciudad se define con cálculos; el
// muñeco del jugador sí.
const CIUDAD_LIMPIA=true;
const INERCIA={arranca:14,frena:18};// (1/s: qué tan rápido la velocidad del jugador alcanza a la que piden las teclas)
const SIN_ANIMAR=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiempos={};let mapaPint=null,grafitis=null,recuadro=null,paredesCasa=new Map(),seleccion=[],pintado={},murales={disenos:[],reservas:{},mios:[]},yo=usuarioActual(),muralReloj=0,paredes=[],cajasLotes=[],paredFija=null,paredBajo=null,planoVista=null,shadowTick=0,animalKit=null,animals=null,casas=null,viviendas=null,barrios=null,edgePass=null,renderer,composer,bloom,scene,camera,controls,world,island,city,plan=null,streetLights=[],lightClock=0,sky,stars,sun,hemi,frame=0,last=0,baseMap=null,mapOff={x:0,y:0};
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

// LA LUZ DEL DÍA Y LA NOCHE (views/demo/luz.js): la vista le presta lo suyo y recibe lo que usa.
const LUZ_=crearLuz({get sky(){return sky;},get sun(){return sun;},get scene(){return scene;},get edificio(){return edificio;},get drone(){return drone;},get hemi(){return hemi;},get renderer(){return renderer;},get stars(){return stars;},get bloom(){return bloom;},get CALIDADES(){return CALIDADES;},get grafico(){return grafico;},get world(){return world;},get island(){return island;},get barrios(){return barrios;},get viviendas(){return viviendas;},get streetLights(){return streetLights;},get night(){return night;},get SIN_ANIMAR(){return SIN_ANIMAR;}});
const {applyLight,pasoLuz,luz}=LUZ_;
// LA CARGA DEL MUNDO (views/demo/carga.js): la vista le presta lo suyo y recibe lo que usa.
const CARGA_=crearCarga({get INMO_(){return INMO_;},get tiempos(){return tiempos;},get world(){return world;},set world(v){world=v;},get scene(){return scene;},get barrios(){return barrios;},set barrios(v){barrios=v;},get casas(){return casas;},set casas(v){casas=v;},get viviendas(){return viviendas;},set viviendas(v){viviendas=v;},get island(){return island;},set island(v){island=v;},get planoVista(){return planoVista;},set planoVista(v){planoVista=v;},get animals(){return animals;},set animals(v){animals=v;},get cerraduras(){return cerraduras;},set cerraduras(v){cerraduras=v;},get seed(){return seed;},get team(){return team;},get parks(){return parks;},get plan(){return plan;},set plan(v){plan=v;},get balcones(){return balcones;},get OCULTO_(){return OCULTO_;},get city(){return city;},set city(v){city=v;},get PRUEBA(){return PRUEBA;},get PRUEBA_LOTES(){return PRUEBA_LOTES;},get downtown(){return downtown;},get nature(){return nature;},get furniture(){return furniture;},get office(){return office;},get CIUDAD_LIMPIA(){return CIUDAD_LIMPIA;},get buildings(){return buildings;},get plants(){return plants;},get paredesCasa(){return paredesCasa;},set paredesCasa(v){paredesCasa=v;},get paredes(){return paredes;},set paredes(v){paredes=v;},get paredFija(){return paredFija;},set paredFija(v){paredFija=v;},get paredBajo(){return paredBajo;},set paredBajo(v){paredBajo=v;},get cajasLotes(){return cajasLotes;},set cajasLotes(v){cajasLotes=v;},get recuadro(){return recuadro;},set recuadro(v){recuadro=v;},get pared(){return pared;},get grafitis(){return grafitis;},set grafitis(v){grafitis=v;},get seleccion(){return seleccion;},set seleccion(v){seleccion=v;},get seleccionN(){return seleccionN;},get adentroSel(){return adentroSel;},get cargarPintura(){return cargarPintura;},get nature2(){return nature2;},get itemDeCasa(){return itemDeCasa;},get kitCasas(){return kitCasas;},get niebla(){return niebla;},set niebla(v){niebla=v;},get animalKit(){return animalKit;},get sinDeLaDireccion(){return sinDeLaDireccion;},get acciones(){return acciones;},set acciones(v){acciones=v;},get player(){return player;},get avatar(){return avatar;},set avatar(v){avatar=v;},get anotar(){return anotar;},get accionTexto(){return accionTexto;},get estado(){return estado;},set estado(v){estado=v;},get armarSalones(){return armarSalones;},get armarCalcasCiudad(){return armarCalcasCiudad;},get verPortales(){return verPortales;},set verPortales(v){verPortales=v;},get renderer(){return renderer;},get route(){return route;},get cerradoAlPasear(){return cerradoAlPasear;},set cerradoAlPasear(v){cerradoAlPasear=v;},get colorPlano(){return colorPlano;},set colorPlano(v){colorPlano=v;},get camera(){return camera;},get mapaPint(){return mapaPint;},set mapaPint(v){mapaPint=v;},get euler(){return euler;},get drone(){return drone;},get dronePos(){return dronePos;},get night(){return night;},get lightClock(){return lightClock;},set lightClock(v){lightClock=v;},get baseMap(){return baseMap;},set baseMap(v){baseMap=v;},get MAP_CELL(){return MAP_CELL;},get mapOff(){return mapOff;},set mapOff(v){mapOff=v;},get router(){return router;},get third(){return third;},get view(){return view;},get pickCity(){return pickCity;},get keys(){return keys;},get RUN(){return RUN;},get WALK(){return WALK;},get RADIUS(){return RADIUS;},get divisionEn(){return divisionEn;}});
const {fps,puertaParaE,casaParaE,caminar,enPared,groundHere,alternarPuerta,load,puertasCerca,otherCity,setTeam}=CARGA_;
// LA MIRA: ELEGIR QUÉ PINTAR, CAMINANDO (views/demo/mira.js): la vista le presta lo suyo y recibe lo que usa.
const MIRA_=crearMira({get misCarros(){return SALONES_.misCarros;},get murales(){return murales;},get yo(){return yo;},get seed(){return seed;},get team(){return team;},get cargarPintura(){return cargarPintura;},get pintarTodo(){return pintarTodo;},get abrirObra(){return OBRA_.abrir;},get descartarEditor(){return descartarEditor;},get camera(){return camera;},get deptoDelJugador(){return deptoDelJugador;},get paredes(){return paredes;},get edificioNombre(){return edificioNombre;},get exhibidos(){return SALONES_.exhibidos;},get estado(){return estado;},get world(){return world;},get plan(){return plan;},get viviendas(){return viviendas;},get CORTE(){return CORTE;},get scene(){return scene;},get autoAislado(){return autoAislado;},get mundoDeLote(){return mundoDeLote;},get itemDeCasa(){return itemDeCasa;},get kitCasas(){return kitCasas;},get keys(){return keys;},get drone(){return drone;},get edificio(){return edificio;},get pintando(){return pintando;},get editor(){return editor;},get taller(){return taller;},get controls(){return controls;},get armarVista(){return armarVista;},get soltarVista(){return soltarVista;},get setPintando(){return setPintando;},get entrarDepartamento(){return entrarDepartamento;},get entrarEdificio(){return entrarEdificio;},get entrarCasa(){return entrarCasa;},get entrarTaller(){return entrarTaller;}});
const {cajasDe,pregunta,cajaVista,miraTexto,pasoMira,moverSilueta,abrirPregunta,deDepto,cuartosDe,pisoDepto,nombreDepto,MIRA,objetivoMirado,aceptarPregunta,cerrarPregunta,avisoVehiculo}=MIRA_;
// EL TALLER DE LOS VEHÍCULOS (views/demo/taller.js, 2026-11-28): pintar un bus o tu carro en la ciudad. La vista le presta lo suyo.
const TALLER_=crearTaller({get misCarros(){return SALONES_.misCarros;},get obra(){return OBRA_.obra.value;},get scene(){return scene;},get camera(){return camera;},get renderer(){return renderer;},get world(){return world;},get controls(){return controls;},get euler(){return euler;},
 get orbita(){return ESTUDIO_.orbita;},set orbita(v){ESTUDIO_.orbita=v;},get visKey(){return PASO_.visKey;},set visKey(v){PASO_.visKey=v;},get estudio(){return ESTUDIO_.estudio;},get exhibidos(){return SALONES_.exhibidos;},get estado(){return estado;},edificio,seed,team,
 abrirEstudio:(...a)=>abrirEstudio(...a),cerrarEstudio:()=>cerrarEstudio(),get ORBITA(){return ORBITA;},miPaleta:()=>leerMiPaleta(),guardarMiPaleta});
const {herramientaTaller,paletaTaller,tamanoTaller,taller,pincelTaller,grosorTaller,calcasCiudad,autoAislado,entrarTaller,salirTaller,alternarParte,faseTaller,borrarTaller,correrVista,armarCalcasCiudad,moverCalcasCiudad}=TALLER_;
// (la vista que gira: otra cámara alrededor de lo elegido, dibujada en el recuadro de la pregunta después del cuadro de siempre)
// LA VISTA DE LA PREGUNTA (views/demo/vista.js): la vista le presta lo suyo y recibe lo que usa.
const VISTA_=crearVista({get autoAislado(){return autoAislado;},get mundoDeLote(){return mundoDeLote;},get tapadasGrupo(){return tapadasGrupo;},get plan(){return plan;},get itemDeCasa(){return itemDeCasa;},get kitCasas(){return kitCasas;},get cajasDe(){return cajasDe;},get pregunta(){return pregunta;},get cajaVista(){return cajaVista;},get renderer(){return renderer;},get camVista(){return MIRA_.camVista;},set camVista(v){MIRA_.camVista=v;},get vistaAng(){return MIRA_.vistaAng;},set vistaAng(v){MIRA_.vistaAng=v;},get cortesDepto(){return cortesDepto;},get scene(){return scene;}});
const {armarVista,soltarVista,dibujarVista}=VISTA_;
// EL PASO DE CADA CUADRO: CAMINAR, ACCIONES Y AVISOS (views/demo/paso.js): la vista le presta lo suyo y recibe lo que usa.
const PASO_=crearPaso({get INMO_(){return INMO_;},get casaParaE(){return casaParaE;},get textoCasa(){return textoCasa;},get edificio(){return edificio;},get taller(){return taller;},get pasoEdificio(){return pasoEdificio;},get drone(){return drone;},get droneStep(){return droneStep;},get keys(){return keys;},get accionTexto(){return accionTexto;},get accionAlterna(){return accionAlterna;},get fps(){return fps;},get acciones(){return acciones;},get accionReloj(){return accionReloj;},set accionReloj(v){accionReloj=v;},get accionCerca(){return accionCerca;},set accionCerca(v){accionCerca=v;},get puertaParaE(){return puertaParaE;},get carroCerca(){return carroCerca;},get estado(){return estado;},get plata(){return plata;},get player(){return player;},get RADIUS(){return RADIUS;},get miraTexto(){return miraTexto;},get MIRA_(){return MIRA_;},get camera(){return camera;},get RUN(){return RUN;},get WALK(){return WALK;},get pasoMira(){return pasoMira;},get SIN_ANIMAR(){return SIN_ANIMAR;},get INERCIA(){return INERCIA;},get caminar(){return caminar;},get enPared(){return enPared;},get groundHere(){return groundHere;},get JUMP(){return JUMP;},get GRAVITY(){return GRAVITY;},get OCULTO_(){return OCULTO_;},get fadeAvatar(){return fadeAvatar;},get actualizarVisibles(){return actualizarVisibles;},get followCamera(){return followCamera;},get viviendas(){return viviendas;},get casas(){return casas;},get island(){return island;}});
const {_eC,oclusion,soltarFuera,step}=PASO_;
// LO QUE SE OCULTA: LA OCLUSIÓN Y LA LINTERNA (views/demo/oculto.js): la vista le presta lo suyo y recibe lo que usa.
const OCULTO_=crearOculto({get volando(){return INMO_.volando;},get vecinos(){return PRESENCIA_;},get _eC(){return _eC;},get camera(){return camera;},get oclusion(){return oclusion;},get visKey(){return PASO_.visKey;},set visKey(v){PASO_.visKey=v;},get scene(){return scene;},get plan(){return plan;},get world(){return world;},get planoVista(){return planoVista;},get viviendas(){return viviendas;},get casas(){return casas;},get island(){return island;},get soltarFuera(){return soltarFuera;},get edificio(){return edificio;},get player(){return player;},get drone(){return drone;},get barrios(){return barrios;},get animals(){return animals;},get avatar(){return avatar;},get sky(){return sky;},get stars(){return stars;},get sun(){return sun;}});
const {balcones,fadeAvatar,actualizarVisibles,followCamera,ocultarMoviles,alternarLinterna,linterna,camDbg,linternaCv}=OCULTO_;
// EL DRON Y EL MINIMAPA (views/demo/dron.js): la vista le presta lo suyo y recibe lo que usa.
const DRON_=crearDron({get camera(){return camera;},get keys(){return keys;},get dronePos(){return dronePos;},get DRONE_FAST(){return DRONE_FAST;},get DRONE_SPEED(){return DRONE_SPEED;},get world(){return world;},get island(){return island;},get night(){return night;},get scene(){return scene;},get DRONE_MIN(){return DRONE_MIN;},get DRONE_MAX(){return DRONE_MAX;},get player(){return player;},get RADIUS(){return RADIUS;},get enPared(){return enPared;},get marker(){return marker;},get followCamera(){return followCamera;},get barrios(){return barrios;},get viviendas(){return viviendas;},get casas(){return casas;},get acciones(){return acciones;},get drone(){return drone;},get renderer(){return renderer;},get lejosPlantas(){return lejosPlantas;},set lejosPlantas(v){lejosPlantas=v;},get euler(){return euler;},get cerradoAlPasear(){return cerradoAlPasear;},get lightClock(){return lightClock;},set lightClock(v){lightClock=v;},get applyLight(){return applyLight;},get mini(){return mini;},get baseMap(){return baseMap;},get showMap(){return showMap;},get plan(){return plan;},get MAP_CELL(){return MAP_CELL;},get mapOff(){return mapOff;}});
const {droneStep,drawMini,toggleDrone}=DRON_;
// LOS GRÁFICOS (views/demo/graficos.js, 2026-11-28): la calidad, la resolución y la medición de cada cuadro.
const {CALIDADES,ESCALAS,grafico,aplicarGraficos,medir}=crearGraficos({get renderer(){return renderer;},get composer(){return composer;},host,get sun(){return sun;},get bloom(){return bloom;},applyLight:(...a)=>applyLight?.(...a),rinde});
// DESARMAR LA CIUDAD POR CAPAS (views/demo/capas.js): la vista le presta lo suyo y recibe lo que usa.
const CAPAS_=crearCapas({get scene(){return scene;}});
const {sinDeLaDireccion,capasQuitadas,recalcularQuitadas,verCapas,refrescarCapas,capasCiudad,filasCapas,pisosCiudad,alternarCapa,irAPisos}=CAPAS_;
// LOS CONCESIONARIOS: LOS SALONES DE CARROS (views/demo/salones.js): la vista le presta lo suyo y recibe lo que usa.
const SALONES_=crearSalones({get scene(){return scene;},get world(){return world;},get plan(){return plan;},get estado(){return estado;},get murales(){return murales;},suelo:(x,z)=>groundHere(x,z,0)});
const {armarSalones,plata,carroSel,saldo}=SALONES_;
function carroCerca(){if(!SALONES_.exhibidos.length||drone.value)return null;let mejor=null,dm=3.2;for(const x of SALONES_.exhibidos){const y=world.lots.get(x.lote)?.raise||0;if(Math.abs(player.feet-y)>1.4)continue;const d=Math.hypot(player.x-x.x,player.z-x.z);if(d<dm){dm=d;mejor=x;}}return mejor?{x:mejor,d:dm}:null;}
// LA CASA EN SU PUERTA (2026-12-06, Miguel: «que la persona se acerque a la puerta del apartamento y salga la opción de comprar»; «que sólo
// dentro del juego se compre carro y casa»). Junto a la puerta trancada de una vivienda, E abre su ficha: de quién es o, sin dueño, tomarla
// gratis (la primera, un departamento —engine/duenos.js—) o comprarla con las monedas al precio del listado (engine/propiedades.js). Al
// comprarla se vuelve a leer lo de la ciudad: la puerta queda abierta para su dueño.
const casaSel=ref(null);
const estadoCasa=k=>INMO_.estadoDe(k),nombreCasa=P=>INMO_.nombreDe(P);/* (de quién es y cuánto cuesta: views/demo/inmobiliaria.js) */
function textoCasa(k){const s=estadoCasa(k),n=nombreCasa(s.P);return s.mia?`${n} · tuyo`:s.dueno?`${n} · es de ${s.dueno}`:s.limite?`${n} · ya tienes ${s.tope} viviendas aquí`:s.gratis?`${n} · tomarlo gratis`:s.precio?`${n} · ${dinero(s.precio)}`:n;}
function abrirCasa(k){controls?.unlock?.();keys.clear();casaSel.value=estadoCasa(k);}
async function comprarCasa(){const s=casaSel.value;if(!s||s.comprando)return;casaSel.value={...s,comprando:true,error:''};const r=await accionMural(seed.value,team.value,yo,{accion:'tomar',propiedad:s.k});
 if(!casaSel.value)return;if(!r?.ok){casaSel.value={...s,comprando:false,error:r?.razon||'No se pudo: sin conexión con el servidor.'};return;}
 await PINTAR_.cargarPintura();casaSel.value={...estadoCasa(s.k),mia:true,recien:true};}
// (el configurador —components/PanelCarro.vue, 2026-12-06—: abre con el carro elegido del salón; comprar es del catálogo —el modelo y el color que
// se eligieron—, y el carro se entrega parqueado afuera: engine/concesionario.js misCarros)
const limiteCarros=()=>(murales?.carros?.length||0)>=LIMITE_CARROS?`Ya tienes ${LIMITE_CARROS} carros en esta ciudad: es el límite.`:'';
function abrirCarro(x){carroSel.value={inicial:{ref:x.ref,color:x.colorId},concesionario:x.concesionario,comprado:null,error:'',limite:limiteCarros(),placas:SALONES_.placas(),comprando:false};saldo.value=murales?.saldo||0;controls?.unlock?.();keys.clear();}
// (comprar va al servidor —servidor/pintura.mjs carro, 2026-12-06—: le toca una placa; después se lee de nuevo lo de la ciudad y el carro aparece afuera)
async function comprarCarro({ref,color}={}){const S=carroSel.value;if(!S||S.comprando)return;carroSel.value={...S,comprando:true,error:''};
 const r=await accionMural(seed.value,team.value,yo,{accion:'carro',ref,color});if(!carroSel.value)return r;
 if(!r?.ok){carroSel.value={...S,comprando:false,error:r?.razon||'No se pudo: sin conexión con el servidor.',placas:r?.placas?{...r.placas,quedan:Math.max(0,r.placas.total-r.placas.usadas)}:S.placas};return r;}
 await cargarPintura();saldo.value=murales?.saldo??r.saldo;armarSalones();armarCalcasCiudad();
 if(carroSel.value)carroSel.value={...S,comprando:false,comprado:{placa:r.placa,nombre:nombreModelo(modeloDe(ref))},error:'',limite:limiteCarros(),placas:SALONES_.placas()};return r;}
function renderFrame(){
 // (lo quitado se queda quitado; cada segundo se vuelve a buscar, por lo que se arma después —los grafitis, lo de cerca—)
 for(const o of CAPAS_.nodosQuitados)o.visible=false;if(capasQuitadas.size&&(CAPAS_.relojCapas+=1/60)>1){CAPAS_.relojCapas=0;recalcularQuitadas();}
 // (las fotos de los carteles de las plantas lejanas —nature3d hacerImpostores—: una vez, cuando ya hay plantas y renderer)
 hacerImpostores(renderer);
 // (los murales más cerca de la cámara, proyectados sobre la pared —recuadro3d.js acercar—; cada 0,3 s)
 if(MIRA_.contornoMira?.userData.m?.tipo==='vehiculo'&&pregunta.value){const b=cajasDe(MIRA_.contornoMira.userData.m)[0];for(const o of MIRA_.contornoMira.children){o.position.set(b.x,b.y,b.z);o.rotation.y=b.ry;}}
 if(world){if(PRESENCIA_.group.parent!==scene)scene.add(PRESENCIA_.group);PRESENCIA_.update(1/60);PIELES_.update();BALDOSAS_.update(1/60);}/* (los otros jugadores: su punto, del servidor; su personaje, de acá) */
 PINTAR_.vigilar(1/60);/* (lo que pintan los demás: views/demo/pintar.js vigilar) */
 if(recuadro&&grafitis&&(muralReloj-=1/60)<=0){muralReloj=.3;const cp=camera.getWorldPosition(_cpMural);recuadro.acercar(cp.x,cp.y,cp.z);}
 if((shadowTick=(shadowTick+1)%2)===0||!sun.shadow.map)renderer.shadowMap.needsUpdate=true;
 moverCalcasCiudad();moverSilueta();composer.render();dibujarVista(1/60);}

function loop(t){
 frame=requestAnimationFrame(loop);const dt=Math.min(.05,(t-last)/1000||0);last=t;
 step(dt);INMO_.cada(dt);SALONES_.cada(dt);pasoLuz(dt,t);actualizarVisibles();
 // (el estudio: lo de cerca —el detalle de la fachada, los muebles del piso de la casa de muñecas— alrededor de lo que se mira)
 if(ESTUDIO_.estudio?.contenido.world&&ESTUDIO_.orbita)ESTUDIO_.estudio.contenido.world.updateInteriors(ESTUDIO_.orbita.cx,ESTUDIO_.orbita.cz,dt,edificio.value?.depto?ESTUDIO_.orbita.cy+.7:1e3);
 // (los interiores —muebles del piso, casa armada— se eligen por donde está el muñeco, no la cámara: desde arriba la
 // cámara queda dos pisos más alta)
 const eye=third.value&&!drone.value?{x:player.x,y:player.feet+1.7,z:player.z}:camera.position;island.update(t/1000);animals?.update(dt,camera.position);const adentro=island.insideHouse(eye.x,eye.z);island.setEdges(adentro);
 // Los contornos sólo delinean paredes interiores: afuera no se ven y el paso costaba más de la mitad del cuadro.
 // (en cada cuadro, antes de dibujar: lo que se arma al acercarse —un interior— nunca llega a verse con su color. Medido:
 // 0,12 ms recorrer las 3.831 piezas de la ciudad chica)
 if(edgePass)edgePass.enabled=CALIDADES[grafico.calidad].contornos&&(adentro||!!world.dentro?.(camera.position.x,camera.position.z,camera.position.y)||barrios.dentro(camera.position.x,camera.position.z,camera.position.y)||viviendas.dentro(camera.position.x,camera.position.z,camera.position.y));ocultarMoviles();world.updateDoors(dt,[player]);island.updateDoors(dt,[player]);viviendas.updateDoors(dt,[player]);viviendas.update(eye.x,eye.z);casas.update(eye.x,eye.z,scene.fog.far);world.updateAds(t/1000);(lejosPlantas-=dt)<=0&&(lejosPlantas=.3,planoVista?.setLejos?.(eye.x,eye.z,eye.y));world.updateInteriors(eye.x,eye.z,dt,eye.y,camera);barrios.updateInteriors(eye.x,eye.z,dt,eye.y,camera);barrios.updateDoors(dt,[player]);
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
function onDown(e){if(INMO_.alBajar(e)){drag=null;return;}/* (la inmobiliaria: en el aire, arrastrar gira y el clic elige) */if(MIRA_.mirado&&e.button===0){abrirPregunta();return;}
 if(OBRA_.activa){if(OBRA_.alBajar(e)){drag=null;return;}drag={x:e.clientX,y:e.clientY,moved:false};return;}/* (en la obra: sobre una pared, pintar; fuera —o con el botón derecho o la mano—, arrastrar gira) */
 if(taller.value&&e.button===0){if(TALLER_.alBajar(e)){drag=null;return;}drag={x:e.clientX,y:e.clientY,moved:false};return;}/* (en el taller: sobre una parte, elegirla o pintarla; fuera, arrastrar gira) */
 if(locked.value)return;if(trazando.value&&edificio.value?.depto){const p=pisoBajo(e);if(p){PINTAR_.trazo={a:p,b:p};verTrazo();}drag=null;return;}drag={x:e.clientX,y:e.clientY,moved:false};}
// EL MODO PINTAR: DIVISIONES, SELECCIÓN Y EDITOR (views/demo/pintar.js): la vista le presta lo suyo y recibe lo que usa.
const PINTAR_=crearPintar({miPaleta:()=>leerMiPaleta(),get conBaldosas(){return !!BALDOSAS_?.estado.activa;},get presenciaViva(){return !!PRESENCIA_?.conectado;},get ponerDuenos(){return CARGA_.ponerDuenos;},get edificioNombre(){return edificioNombre;},get obra(){return OBRA_.obra;},get taller(){return taller;},get edificio(){return edificio;},get paredes(){return paredes;},set paredes(v){paredes=v;},get deDepto(){return deDepto;},get renderer(){return renderer;},get camera(){return camera;},get plan(){return plan;},get world(){return world;},get cajasLotes(){return cajasLotes;},get player(){return player;},get seed(){return seed;},get team(){return team;},get yo(){return yo;},get murales(){return murales;},set murales(v){murales=v;},get pintado(){return pintado;},set pintado(v){pintado=v;},get grafitis(){return grafitis;},set grafitis(v){grafitis=v;},get paredesCasa(){return paredesCasa;},get padrePintura(){return padrePintura;},get filtrarEstudio(){return filtrarEstudio;},get recuadro(){return recuadro;},get muralReloj(){return muralReloj;},set muralReloj(v){muralReloj=v;},get seleccion(){return seleccion;},set seleccion(v){seleccion=v;},get seleccionN(){return seleccionN;},get adentroSel(){return adentroSel;},get editor(){return editor;},get controls(){return controls;},get pared(){return pared;},get esCasa(){return esCasa;},get pintando(){return pintando;},get paredBajo(){return paredBajo;},set paredBajo(v){paredBajo=v;},get scene(){return scene;},get paredFija(){return paredFija;}});
// LOS OTROS JUGADORES (views/demo/presencia.js, 2026-11-29): del otro viaja sólo su punto; su personaje es de acá y se muestra cuando se ve
const PIELES_=crearPieles({get world(){return world;},get player(){return player;},get seed(){return seed;},get team(){return team;},get plan(){return plan;},get paredesCasa(){return paredesCasa;}});/* (las pieles de los edificios, con ?pieles=1: views/demo/pieles.js) */
const BALDOSAS_=crearBaldosas({get world(){return world;},get player(){return player;},get camera(){return camera;},get renderer(){return renderer;},get oclusion(){return oclusion;},get seed(){return seed;},get team(){return team;},get plan(){return plan;},get paredesCasa(){return paredesCasa;},get presencia(){return PRESENCIA_;},get grafitis(){return grafitis;},get recuadro(){return recuadro;},get editando(){return !!(editor.value||obra.value||taller.value);}});/* (las baldosas, con ?baldosas=1: views/demo/baldosas.js; sus avisos llegan por la conexión de la presencia) */
const PRESENCIA_=crearPresencia({alPintar:p=>PINTAR_.aviso(p),alBaldosas:(p,n)=>BALDOSAS_.aviso(p,n),get world(){return world;},get player(){return player;},get seed(){return seed;},get team(){return team;},get yo(){return yo;},yawDe:()=>{_eP.setFromQuaternion(camera.quaternion,'YXZ');return _eP.y;},andando:()=>keys.has('KeyW')||keys.has('KeyA')||keys.has('KeyS')||keys.has('KeyD')||keys.has('ArrowUp')});const _eP=new THREE.Euler();
// VER SÓLO UN PISO (2026-12-01, lib/capas3d.js planoSoloPiso): el menú «Ver por dentro» recarga la ciudad con ?piso=N; al quedar lista, se
// quitan del catálogo los techos de los edificios destapados y se arman todos los interiores, también los de viviendas cerradas —es para mirar—
const pisosMax=ref(1),soloPiso=ref(+(new URLSearchParams(location.search).get('piso')||0));
function irAPiso(n){const u=new URL(location.href);if(n>=1)u.searchParams.set('piso',n);else u.searchParams.delete('piso');location.href=u.toString();}
watch(()=>carga.value.lista,lista=>{if(!lista||!plan?.soloPiso||!world)return;let quitados=0;for(const L of plan.lots)if(L.sinTecho)try{quitados+=+world.piezas.sql('quitar donde lote='+L.id+' parte=techo')||0;}catch{}world.setCerrados?.(null);world.setInspeccion?.({radio:1e6,pisos:plan.soloPiso});/* (todos los interiores de ese piso, desde el aire: lib/mundo/consultas.js) */soloPisoInfo.value={piso:plan.soloPiso,destapados:plan.lots.filter(L=>L.sinTecho).length,quitados};});const soloPisoInfo=ref(null);
const miPropiedad=PINTAR_.miPropiedad;const cuentaDe=PINTAR_.cuentaDe;const saldoMoneda=PINTAR_.saldo;
// (LAS MONEDAS —2026-12-10, components/PanelMonedas.vue—: el saldo de abajo a la izquierda las abre; Esc las cierra)
const verMonedas=ref(false);
// SÓLO EN EL 3D (2026-12-10, Miguel: «el ver plano no me llama la atención… elimínalo todo; que sólo se pinte en la parte 3D, que es lo que
// van a ver las personas afuera»): lo elegido en el modo pintar —Enter o «Pintar N paredes»— también va a la obra (views/demo/obra.js), como
// el «Sí, pintar» de la pregunta. Si no se puede aislar, se suelta el diseño: ya no hay editor 2D al que caer.
async function pintarSeleccion(){const ws=seleccion.slice();if(!ws.length||editor.value)return;const w=ws[0],D=edificio.value?.depto;
 const q=D?{tipo:'depto',D}:w.casa!=null?{tipo:'casa',casa:w.casa}:{lote:w.lote};const r=await pintarTodo(ws);if(r?.ok&&!OBRA_.abrir(q,ws))await descartarEditor();return r;}
const {pintarTodo,descartarEditor,soltarMios,cargarPintura,divisionEn,edificioNombre,_cpMural,pisoBajo,verTrazo,senalarRaton,cerrarTrazo,elegir,abrirEditor,guardarEditor,salirEditor,publicarEditor,votar}=PINTAR_;
// EL MODO EDIFICIO, EL ESTUDIO Y LA CASA DE MUÑECAS (views/demo/estudio.js): la vista le presta lo suyo y recibe lo que usa.
const ESTUDIO_=crearEstudio({get furniture(){return furniture;},get casa2(){return casa2;},get tienda(){return tienda;},get edificio(){return edificio;},get renderer(){return renderer;},get world(){return world;},get avatar(){return avatar;},get marker(){return marker;},get sky(){return sky;},get stars(){return stars;},get grafitis(){return grafitis;},get recuadro(){return recuadro;},get grupoDiv(){return PINTAR_.grupoDiv;},get scene(){return scene;},get plan(){return plan;},get city(){return city;},get office(){return office;},get downtown(){return downtown;},get nature(){return nature;},get tiempos(){return tiempos;},get seleccion(){return seleccion;},set seleccion(v){seleccion=v;},get seleccionN(){return seleccionN;},get adentroSel(){return adentroSel;},get zonaSel(){return PINTAR_.zonaSel;},set zonaSel(v){PINTAR_.zonaSel=v;},get avisoSel(){return PINTAR_.avisoSel;},set avisoSel(v){PINTAR_.avisoSel=v;},get camera(){return camera;},get visKey(){return PASO_.visKey;},set visKey(v){PASO_.visKey=v;},get pintando(){return pintando;},get controls(){return controls;},get paredes(){return paredes;},get edificioNombre(){return edificioNombre;},get player(){return player;},get viviendas(){return viviendas;},get cuartosDe(){return cuartosDe;},get pisoDepto(){return pisoDepto;},get deDepto(){return deDepto;},get nombreDepto(){return nombreDepto;},get trazando(){return trazando;},get trazo(){return PINTAR_.trazo;},set trazo(v){PINTAR_.trazo=v;},get previa(){return PINTAR_.previa;},get euler(){return euler;},get MIRA_(){return MIRA_;},get correrVista(){return correrVista;},get taller(){return taller;},get editor(){return editor;},get paredBajo(){return paredBajo;},set paredBajo(v){paredBajo=v;},get paredFija(){return paredFija;},set paredFija(v){paredFija=v;},get ultimoEvento(){return PINTAR_.ultimoEvento;},set ultimoEvento(v){PINTAR_.ultimoEvento=v;},get pared(){return pared;}});
const {itemDeCasa,kitCasas,deptoDelJugador,CORTE,mundoDeLote,setPintando,entrarDepartamento,entrarEdificio,entrarCasa,abrirEstudio,cerrarEstudio,ORBITA,tapadasGrupo,cortesDepto,pasoEdificio,padrePintura,filtrarEstudio,esCasa,salirEdificio,loteParaEdificio,capa,cortarEn,capas,ruedaEdificio,corte,pisosEst}=ESTUDIO_;
// LA OBRA (views/demo/obra.js, 2026-11-28, Miguel: «que la misma persona pinte sobre el 3D»): del «Sí, pintar» de un edificio, una casa o un
// apartamento, lo elegido queda solo y se pinta encima; el plano 2D, a un botón.
// LA INMOBILIARIA (views/demo/inmobiliaria.js, 2026-12-06): el asesor, la ciudad desde el aire, los pisos del edificio y el apartamento en 3D para comprarlo.
const INMO_=crearInmobiliaria({get plan(){return plan;},get world(){return world;},get scene(){return scene;},get player(){return player;},get drone(){return drone;},get edificio(){return edificio;},get keys(){return keys;},get controls(){return controls;},get camera(){return camera;},get euler(){return euler;},get renderer(){return renderer;},
 get murales(){return murales;},get yo(){return yo;},get seed(){return seed;},get team(){return team;},get MIRA_(){return MIRA_;},get viviendas(){return viviendas;},get capas(){return capas;},get orbita(){return ESTUDIO_.orbita;},get paredes(){return paredes;},itemDeCasa:c=>itemDeCasa(c),kitCasas:()=>kitCasas(),mundoDeLote:l=>mundoDeLote(l),
 entrarEdificio:(...a)=>entrarEdificio(...a),entrarCasa:(...a)=>entrarCasa(...a),entrarDepartamento:(...a)=>entrarDepartamento(...a),salirEdificio:()=>salirEdificio(),cortarEn:n=>cortarEn(n),capa:k=>capa(k),cargarPintura:()=>cargarPintura(),edificioNombre:l=>edificioNombre(l),dinero:n=>dinero(n)});
const {inmo,bajo:inmoBajo}=INMO_;
const OBRA_=crearObra({guardarMiPaleta,cupo:o=>accionMural(seed.value,team.value,yo,{accion:'cupo',...o}),comprarCupo:o=>accionMural(seed.value,team.value,yo,{accion:'comprarCupo',...o}),get enPieza(){return PINTAR_.enPieza;},ladoBaldosa:()=>BALDOSAS_?.lado,dibujar:()=>composer.render(),get editor(){return editor;},get correrVista(){return TALLER_.correrVista;},get estudio(){return ESTUDIO_.estudio;},get orbita(){return ESTUDIO_.orbita;},get ORBITA(){return ORBITA;},get recuadro(){return recuadro;},get pared(){return pared;},get edificio(){return edificio;},get renderer(){return renderer;},get camera(){return camera;},
 entrarDepartamento,entrarCasa,entrarEdificio,salirEdificio,setPintando,get guardarEditor(){return guardarEditor;},get salirEditor(){return salirEditor;},get publicarEditor(){return publicarEditor;}});
const {obra,pincel:pincelObra,grosor:grosorObra,herramienta:herramientaObra,paleta:paletaObra}=OBRA_;
function onMove(e){if(INMO_.alMover(e))return;if(OBRA_.alMover(e,!!drag))return;if(TALLER_.alMover(e,!!drag))return;
 if(PINTAR_.trazo){const p=pisoBajo(e);if(p){PINTAR_.trazo.b=p;verTrazo();}return;}if(!drag&&!locked.value&&pintando.value&&e.target===renderer?.domElement&&!trazando.value)senalarRaton(e);if(!drag||locked.value)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
 if((edificio.value||taller.value)&&ESTUDIO_.orbita){ESTUDIO_.orbita.yaw-=dx*.006;ESTUDIO_.orbita.pitch=Math.max(-.1,Math.min(1.35,ESTUDIO_.orbita.pitch+dy*.005));return;}/* (en el modo edificio, arrastrar gira alrededor) */
 euler.setFromQuaternion(camera.quaternion,'YXZ');euler.y-=dx*.004;euler.x=Math.max(-1.45,Math.min(1.45,euler.x-dy*.004));camera.quaternion.setFromEuler(euler);}
function onLockError(){sinCaptura.value=true;}
// (EL CLIC DEL MODO PINTAR, por paso —2026-11-24, Miguel: «de la ciudad sale la selección "quiero pintar este edificio", luego pasa al 3D y ahí
// selecciona qué partes va a pintar»—: en la ciudad, una pared de afuera lleva a su edificio aislado —paso 2—; una de adentro se elige sola.
// En el edificio aislado, cada clic suma o quita una pared —sin Mayús: elegir es lo que se hace ahí—; la de un borrador mío, todas las suyas)
function onUp(e){if(INMO_.alSoltar(e)){drag=null;return;}if(OBRA_.alSoltar(e)){drag=null;return;}if(TALLER_.alSoltar(e)){drag=null;return;}if(PINTAR_.trazo){cerrarTrazo();return;}if(drag&&!drag.moved&&pintando.value){if(!edificio.value&&paredBajo?.clase==='exterior'){const l=paredBajo.lote;drag=null;entrarEdificio(l);return;}
  elegir(paredBajo,!!edificio.value||e.shiftKey||paredBajo?.clase==='interior');/* (adentro, cada clic suma o quita paredes del departamento) */senalarRaton(e);drag=null;return;}if(drag&&!drag.moved&&!sinCaptura.value)controls.lock();drag=null;}
// el editor del cubo: se suelta el ratón, se abre con el diseño de tu cubo; guardar lo manda al servidor y se lo pone a tu cubo
function abrirCubo(){if(editorCubo.value)return;controls?.unlock();keys.clear();editorCubo.value={inicial:avatar?.diseno||null,guardando:false,error:''};}
async function guardarCubo(t){const E=editorCubo.value;if(!E)return;E.guardando=true;E.error='';const r=await accionMural(seed.value,team.value,yo,{accion:'cubo',diseno:t});
 if(!editorCubo.value)return;if(r?.ok){if(avatar){avatar.diseno=t;ponerDiseno(avatar,t,yo);}editorCubo.value=null;}else{E.guardando=false;E.error=r?.razon||'No se pudo guardar: sin conexión con el servidor.';}}
function onKey(e){
 if(verMonedas.value){if(e.type==='keydown'&&e.code==='Escape')verMonedas.value=false;return;}/* (las monedas abiertas: Esc las cierra; el jugador no se mueve) */
 if(INMO_.alTecla(e))return;/* (la inmobiliaria: Esc retrocede; sólo moverse sigue) */
 if(carroSel.value)return;/* (el configurador del carro tiene sus teclas: ← → y Esc —components/PanelCarro.vue—) */
 if(OBRA_.alTecla(e))return;/* (en la obra, las teclas son suyas: Esc, deshacer, las herramientas) */
 if(TALLER_.alTecla(e))return;/* (en el taller, las mismas que en la obra —2026-12-10—) */
 if(editor.value)return;/* (con el editor abierto, las teclas son suyas) */
 if(editorCubo.value){if(e.type==='keydown'&&e.code==='Escape')editorCubo.value=null;return;}
 if(casaSel.value&&e.type==='keydown'&&e.code==='Escape'){casaSel.value=null;return;}/* (la ficha de la casa: Esc la cierra) *//* (el editor del cubo: Esc lo cierra; las demás teclas no mueven al jugador) */
 if(e.target.closest?.('button,input,select'))return;
 if(taller.value){if(e.type==='keydown'&&e.code==='Escape')salirTaller();return;}/* (en el taller, Esc sale —2026-11-28: ya no hay paso de elegir partes—) */
 if(e.type==='keydown'&&pintando.value&&(e.code==='Enter'||e.code==='NumpadEnter')&&seleccion.length){pintarSeleccion();return;}
 if(e.type==='keydown'){
  if(e.code==='KeyF'&&!drone.value){if(edificio.value)salirEdificio();else{const dp=deptoDelJugador();if(dp)entrarDepartamento(dp);else{const l=loteParaEdificio();if(l>=0)entrarEdificio(l);}}}// (F: el modo edificio; adentro de un departamento, la casa de muñecas)
  if(e.code==='KeyP'&&!drone.value){const era=pintando.value;if(edificio.value)salirEdificio();setPintando(!era);}// (P: el modo pintar —2026-11-24, Miguel: «¿qué tal usar la letra P en vez del botón?»—)
  if(e.code==='Escape'&&pintando.value&&trazando.value){trazando.value=false;return;}/* (Esc: primero, dejar de trazar divisiones) */
  if(e.code==='Escape'&&pintando.value){if(seleccion.length){elegir(null,false);recuadro?.ocultar();pared.value=null;}else if(edificio.value)salirEdificio();else setPintando(false);}
  if(e.code==='KeyU'&&!pintando.value&&!edificio.value&&!taller.value&&!pregunta.value)abrirCubo();// (U: tu cubo, el editor)
  if(e.code==='KeyN'){night.value=!night.value;applyLight();}
  if(e.code==='KeyM')showMap.value=!showMap.value;
  if(e.code==='KeyL')alternarLinterna();
  // (O —de oclusión; hasta el 2026-11-24, la P—: las aberturas por donde la cámara ve adentro —rojo, cuentan; azul, tapadas—: world3d portales, para depurar)
  if(e.code==='KeyO'){const on=world?.portales?.();barrios?.portales?.(on);verPortales=!!on;}
  if(e.code==='KeyK'){verCapas.value=!verCapas.value;if(verCapas.value)refrescarCapas();}// (K: el panel de las capas de la ciudad —desarmarla—)
  if(e.code==='KeyG'&&e.type==='keydown'){grafico.abierto=!grafico.abierto;if(grafico.abierto)controls?.unlock();}// (G: el menú de gráficos)
  if(e.code==='KeyV')toggleDrone();// (volar: la cámara libre, para mirar la ciudad desde arriba)
  if(e.code==='KeyE'){if(accionCerca?.asesor&&!drone.value){INMO_.hablar();accionCerca=null;accionReloj=0;}else if(e.code==='KeyE'&&accionCerca?.casa&&!drone.value){abrirCasa(accionCerca.casa.propiedad);accionCerca=null;accionReloj=0;}else if(e.code==='KeyE'&&accionCerca?.carro&&!drone.value){abrirCarro(accionCerca.carro);accionCerca=null;accionReloj=0;}else if(e.code==='KeyE'&&accionCerca?.puerta&&!drone.value){alternarPuerta(accionCerca.puerta);accionCerca=null;accionReloj=0;}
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
 MIRA_.contornoPass=new OutlinePass(new THREE.Vector2(256,256),scene,camera);Object.assign(MIRA_.contornoPass,{edgeStrength:5,edgeThickness:2,edgeGlow:0,pulsePeriod:0});MIRA_.contornoPass.visibleEdgeColor.set(MIRA.verde);MIRA_.contornoPass.hiddenEdgeColor.set(0,0,0);MIRA_.contornoPass.enabled=false;
 // (lo tapado no se dibuja —2026-11-27, Miguel: «que el borde no se vea detrás de los árboles»—: la profundidad del pase, en 8 bits por canal
 // —el empaquetado RGBA de three la espera así; en media precisión erraba 1 a 2 m a 20 m— y leída sin filtrar —con el filtro lineal, en la
 // silueta mezclaba la del edificio con la del cielo y el borde salía «tapado»—; y un margen chico, porque la copia coincide con el original)
 {const M=MIRA_.contornoPass.prepareMaskMaterial;M.fragmentShader=M.fragmentShader.replace('(-vPosition.z > viewZ)','(-vPosition.z > viewZ + 0.1 + viewZ*0.002)');M.needsUpdate=true;
  const D=MIRA_.contornoPass.renderTargetDepthBuffer;MIRA_.contornoPass.renderTargetDepthBuffer=new THREE.WebGLRenderTarget(D.width,D.height,{type:THREE.UnsignedByteType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});MIRA_.contornoPass.renderTargetDepthBuffer.texture.name='OutlinePass.depth';D.dispose();}

 composer.addPass(MIRA_.contornoPass);composer.addPass(new OutputPass());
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
 const planReady=T('plano',planoDe({seed:seed.value,team:team.value,parks}).then(async r=>{tiempos.planoGuardado=r.guardado;tiempos.planoOrigen=r.origen;tiempos.planoBajadas=r.bajadas;tiempos.planoBase=r.publicada?'publicada':r.dejada?'motor (hay una publicada)':'motor';baseDelMotor.value=!!r.dejada;/* (el interruptor —servidor/ciudad.mjs modo—: con una publicada dejada de lado, se avisa en pantalla) *//* (2026-12-07: guardado, servidor o generado, y qué piezas bajó —lib/mapasGuardados.js—) *//* (?pisos=N: la ciudad hasta su piso N —capas3d planoHastaPiso—) */const Q=new URLSearchParams(location.search),np=+(Q.get('pisos')||0),sp=+(Q.get('piso')||0),pl0=np>=1?planoHastaPiso(r.plano,np):r.plano;pisosMax.value=pisosMaxDe(r.plano);/* (?piso=N: sólo el piso N, destapado —capas3d planoSoloPiso—) */const pl=sp>=1?planoSoloPiso(pl0,Math.min(sp,pisosMax.value)):pl0;/* (el cascarón, lo de siempre desde el 2026-11-28 —edificios y casas huecos—; ?completo=1 trae los pisos y los interiores) *//* (2026-11-29, Miguel: «lo primero es la ciudad, y lo que espera el usuario… cada apartamento con su piso y su techo, sin cuartos ni adornos»:
     LA CIUDAD QUE SE ABRE ES LA DE ENTREGA —el plano entero del motor: cada apartamento cerrado, abierto por dentro y vacío (engine/entrega.js,
     engine/unidades.js)—. Medido: pesa lo mismo que la hueca en la calle (706 contra 696 mil triángulos; 10,7 contra 10,3 ms). La hueca —el
     cascarón del 2026-11-28— queda a pedido: ?cascaron=1, que es como la abren sus pruebas) */if(Q.get('cascaron')!=='1')return pl;
  /* (LO MÍO, ARMADO —2026-11-29—: antes de armar la ciudad se pide mi propiedad de entrada —si no la tengo— y se leen los dueños: el edificio
     donde tengo algo no se vacía; los demás, huecos. Si la base no contesta, todo hueco, como antes. Los usuarios «prueba-…» no piden solos) */
  let enteros=null;try{if(!/^prueba/.test(yo))await accionMural(seed.value,team.value,yo,{accion:'tomar',propiedad:'entrada'});const m=await leerMurales(seed.value,team.value,yo);
   enteros=new Set(Object.keys(m.duenos||{}).filter(k=>m.duenos[k]===yo).map(k=>/^L(\d+)-/.exec(k)).filter(Boolean).map(x=>+x[1]));}catch{}
  return planoCascaron(pl,{enteros});}));
[buildings,downtown,plants,nature,furniture,office,nature2,casa2,tienda,animalKit]=await Promise.all([T('edificios',loadIslandBuildings().catch(()=>null)),T('centro',loadDowntown().catch(()=>null)),T('plantas',loadPlants().catch(()=>null)),T('naturaleza',loadNature().catch(()=>null)),T('muebles',loadHouseKit().catch(()=>null)),T('oficina',loadOffice().catch(()=>null)),T('naturaleza2',loadNature2().catch(()=>null)),T('casa2',loadCasa2().catch(()=>null)),T('tienda',loadTienda().catch(()=>null)),T('animales',loadAnimals().catch(()=>null))]);if(casa2)office={...(office||{}),...casa2};if(tienda)office={...(office||{}),...tienda};/* (y la comida de Tienda, F_*; los muebles de Casa2 van con los de oficina, C2_*) */
 carga.value.etapa='Trazando las calles…';
 {const ready=await planReady;carga.value={parte:.82,etapa:'Levantando los edificios…',lista:false};await cuadro();// (armar el mundo ocupa el hilo unos segundos: el texto se pinta antes)
  const a=performance.now();load(ready);tiempos.armarMundo=Math.round(performance.now()-a);}tiempos.total=Math.round(performance.now()-t0);applyLight(true);
 carga.value={parte:1,etapa:'Listo',lista:false};
 // Para revisar desde la consola: mover al jugador y la cámara sin teclado.
 // (el modo aristas —lib/aristas3d.js, 2026-11-22—: para leer una captura; ?aristas=1 o __demo.aristas(true))
let matAristas=null;const aristas=(on=true)=>{if(!scene)return false;scene.overrideMaterial=on?(matAristas||(matAristas=materialAristas())):null;return !!on;};
if(import.meta.env.DEV&&new URLSearchParams(location.search).get('aristas')==='1'){const prende=()=>{if(!aristas(true))setTimeout(prende,500);};setTimeout(prende,0);}// (hasta que la escena exista)
if(import.meta.env.DEV)window.__demo={abrirCubo,guardarCubo,get editorCubo(){return editorCubo.value;},get soloPiso(){return soloPisoInfo.value;},get pisosMax(){return pisosMax.value;},fugasDeCasa:k=>fugasDeCasa({renderer,scene},viviendas.houses[k]),FUGAS,fugasDesde:(ojo,salida,vano,sonda)=>fugasDesde({renderer,scene},ojo,salida,vano,sonda),/* (las fugas de luz de un apartamento, en lo dibujado: lib/fugas-luz.js) */fugasDeUnidad:(lote,nivel,n,op)=>{const P=plan.entero||plan,L=P.lots[lote],lv=L.levels[nivel];return fugasDeUnidad({renderer,scene},L,lv,n,(world.lots.get(lote)?.raise||0)+nivel*3,op);},get vecinos(){return PRESENCIA_;},get editor(){return editor.value;},get pregunta(){return pregunta.value;},tomarPropiedad:()=>MIRA_.tomarPropiedad(),entregar:()=>PINTAR_.entregar(),get miPropiedad(){return PINTAR_.miPropiedad.value;},get saldoMoneda(){return PINTAR_.saldo.value;},get abiertasMias(){return [...(cerraduras?.abiertas||[])];},dejarPropiedad:k=>accionMural(seed.value,team.value,yo,{accion:'dejar',propiedad:k}),get duenos(){return murales.duenos||{};},get pieles(){return PIELES_.estado;},get baldosas(){return BALDOSAS_.estado;},reiniciarBaldosas:()=>BALDOSAS_.reiniciar(),baldosaInfo:(id,f,i,j)=>BALDOSAS_.info(id,f,i,j),get vigia(){return {vistas:PINTAR_.vistas,porAviso:PINTAR_.porAviso,marca:PINTAR_.marca,cada:PINTAR_.VIGIA.cada,viva:!!PRESENCIA_.conectado};},cargarPintura:()=>PINTAR_.cargarPintura(),get pintadoN(){return Object.keys(pintado).length;},paredesTodas:()=>paredes,pintadoTiene:n=>!!pintado[n]||!!PINTAR_.lejosDe(n),lejosDe:n=>PINTAR_.lejosDe(n),traerEnteras:ns=>PINTAR_.traerEnteras(ns),get detallePintura(){return PINTAR_.detalle;},get obra(){return obra.value;},OBRA:OBRA_,orbitaDe:()=>ESTUDIO_.orbita,pintarTodo,descartarEditor,soltarMios,salirEditor,get piezas(){return world?.piezas;},sql:t=>world?.piezas.sql(t),get pintando(){return pintando.value;},get vista3d(){return VISTA_.vista3d;},get taller(){return taller.value;},get enTaller(){return TALLER_.enTaller;},entrarTaller,salirTaller,alternarParte,faseTaller,borrarTaller,pincelTaller,grosorTaller,herramientaTaller,paletaTaller,get calcasCiudad(){return calcasCiudad;},armarCalcasCiudad,get mirado(){return MIRA_.mirado;},objetivoMirado,abrirPregunta,aceptarPregunta,cerrarPregunta,get pregunta(){return pregunta.value;},pasoMira,grafico,teclas:keys,get exhibidos(){return SALONES_.exhibidos;},abrirCarro,comprarCarro,get carroSel(){return carroSel.value;},get misCarros(){return SALONES_.misCarros;},abrirCasa,comprarCasa,casaParaE,textoCasa,get casaSel(){return casaSel.value;},INMO_,MIRA_,get edificioActual(){return edificio.value;},get estadoMundo(){return estado;},capasCiudad,capa,cortarEn,capas,alternarLinterna,get linterna(){return linterna.value;},get recuadro(){return recuadro;},entrarDepartamento:D=>{if(!pintando.value)setPintando(true);entrarDepartamento(D);},entrarEdificio:l=>{if(!pintando.value)setPintando(true);entrarEdificio(l);},salirEdificio:()=>salirEdificio(),get orbita(){return ESTUDIO_.orbita;},get oclusion(){return oclusion;},set oclusion(v){oclusion.on=!!v;if(PASO_.visKey==='calle')soltarFuera();PASO_.visKey='';},oclusionAhora(){if(PASO_.visKey==='calle')soltarFuera();PASO_.visKey='';actualizarVisibles();return oclusion;},aristas,caminar,get mundo(){return world;},get plan(){return plan;},get ayudaEsquinas(){return CARGA_.ayudaEsquinas;},set ayudaEsquinas(v){CARGA_.ayudaEsquinas=v;},get cerraduras(){return cerraduras;},tiempos,WORLD_TIMES,THREE,fps,get scene(){return scene;},player,camera,euler,get avatar(){return avatar;},view,get world(){return world;},get city(){return city;},get plan(){return plan;},get composer(){return composer;},get renderer(){return renderer;},get island(){return island;},get animals(){return animals;},get viviendas(){return viviendas;},get casas(){return casas;},keys,step,dronePos,render:renderFrame,get visKey(){return PASO_.visKey;},get acciones(){return acciones;},portales:on=>{const r=world?.portales?.(on);barrios?.portales?.(r);verPortales=!!r;return r;},get estado(){return estado;},alternarPuerta,puertasCerca,get niebla(){return niebla;},get lugar(){return lugar.value;},fijarDron(x,y,z){Object.assign(dronePos,{x,y,z});DRON_.despegue=null;},huecosTerrazas(){// (2026-10-16: rayos hacia abajo en 3×3 puntos de cada casilla de lote del monte: un hueco es ver más de 1 m bajo el lote y bajo la calle de al lado)
  const I=plan.isla,ray=new THREE.Raycaster(),out=[];let n=0;island.group.updateMatrixWorld(true);const objs=[];island.group.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh)objs.push(o);});
  const ejes=I.carreteras.filter(c=>c.puntos).flatMap(c=>c.puntos.slice(1).map((p,i)=>({a:c.puntos[i],b:p})));
  const calle=(x,z)=>{let best=null,bd=1e9;for(const {a,b} of ejes){const dx=b.x-a.x,dz=b.z-a.z,L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/L2)),dd=Math.hypot(x-a.x-t*dx,z-a.z-t*dz);if(dd<bd){bd=dd;best=a.h+(b.h-a.h)*t;}}return bd<14?best:null;};
  for(const c of I.cells){if(!c.lote||c.manzana==='mirador')continue;for(const u of [.1,.5,.9])for(const v of [.1,.5,.9]){const x=(c.x+u)*CELL,z=(c.y+v)*CELL;n++;ray.set(new THREE.Vector3(x,c.terraza+40,z),new THREE.Vector3(0,-1,0));const h=ray.intersectObjects(objs,false)[0];const ys=h?h.point.y:-99,cal=calle(x,z);if(ys<Math.min(c.terraza,cal??c.terraza)-1)out.push({c:[c.x,c.y],visto:+ys.toFixed(2),lote:c.terraza});}}
  return {muestras:n,huecos:out.length,ej:out.slice(0,5)};},get zonaAterrizaje(){return DRON_.zonaAterrizaje;},toggleDrone,camDbg,get planoVista(){return planoVista;},setNight(v){night.value=v;applyLight(true);},get luz(){return luz;},get jugador(){return player;},get plan(){return plan;},get camara(){return camera;}};
 if(!host.value)return;// (si se dejó la ciudad mientras cargaba, ya no hay dónde dibujar)
 resize=new ResizeObserver(()=>{const w=host.value.clientWidth,h=host.value.clientHeight;renderer.setSize(w,h);composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});
 resize.observe(host.value);
 renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('wheel',e=>{if(!OBRA_.rueda(e)&&!TALLER_.rueda(e)&&!INMO_.rueda(e))ruedaEdificio(e);},{passive:false});window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);
 window.addEventListener('keydown',onKey);window.addEventListener('keyup',onKey);window.addEventListener('contextmenu',noMenu);window.addEventListener('blur',onBlur);
 frame=requestAnimationFrame(loop);
 await cuadro();carga.value={parte:1,etapa:'Listo',lista:true};
});
onBeforeUnmount(()=>{
 cancelAnimationFrame(frame);resize?.disconnect();controls?.unlock();controls?.dispose();
 window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);window.removeEventListener('contextmenu',noMenu);
 document.removeEventListener('pointerlockerror',onLockError);window.removeEventListener('keydown',onKey);window.removeEventListener('keyup',onKey);window.removeEventListener('blur',onBlur);
 world?.dispose();island?.dispose();composer?.dispose();renderer?.dispose();
});
</script>

<template>
 <div class="demo" :class="{pintando}">
  <div ref="host" class="view"></div>
  <div class="vineta" aria-hidden="true"></div>
  <div class="cross" v-if="locked&&view==='primera'" aria-hidden="true"></div>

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
   <template v-if="obra"><nav class="pasos" aria-label="Pasos para pintar"><span class="hecho">1 · {{ edificio?.depto?(edificio.depto.casa!=null?'Casa':'Apartamento'):esCasa(edificio?.lote)?'Casa':'Edificio' }}</span><i>›</i><span class="on">2 · Pintar</span></nav>
    <PanelObra :obra="obra" :paleta="paletaObra" :colores="{agregar:OBRA_.agregarColor,cambiar:OBRA_.cambiarColor,quitar:OBRA_.quitarColor,usado:OBRA_.usado}" :tamano-max="OBRA_.OBRA_TAMANO" v-model:pincel="pincelObra" v-model:grosor="grosorObra" v-model:herramienta="herramientaObra" @deshacer="OBRA_.deshacer()" @rehacer="OBRA_.rehacer()" @borrar="OBRA_.borrarTodo()" @grilla="OBRA_.verGrilla()" @listo="OBRA_.listo()" @publicar="OBRA_.publicar()" @comprar="OBRA_.comprarCupo($event)"/></template>
   <nav v-if="pintando&&!drone&&!editor" class="pasos" aria-label="Pasos para pintar"><template v-if="adentroSel||edificio?.depto"><span class="hecho">{{ edificio?.depto&&edificio.depto.unidad==null?(edificio.depto.casa!=null?"1 · Casa":"1 · Cuarto"):"1 · Departamento" }}</span><i>›</i><span class="on">2 · Paredes</span><i>›</i><span>3 · Pintar</span></template><template v-else><span :class="{on:!edificio,hecho:edificio}">1 · Edificio</span><i>›</i><span :class="{on:edificio}">2 · Partes</span><i>›</i><span>3 · Pintar</span></template>
    <button v-if="edificio||adentroSel" class="sig" :disabled="!seleccionN" @click="pintarSeleccion()">{{ seleccionN?`Pintar ${seleccionN} ${seleccionN===1?'pared':'paredes'}`:'Pintar' }} · Enter</button><button v-if="edificio?.depto&&edificio.depto.unidad!=null" :class="{on:trazando}" @click="trazando=!trazando;recuadro?.ocultar()" title="Arrastrar sobre el piso: una división; clic sobre una: borrarla">{{ trazando?'Divisiones: arrastra en el piso':'+ Divisiones' }}</button><button v-if="edificio" @click="salirEdificio()">{{ edificio.depto?'Volver adentro · F':'Volver a la ciudad · F' }}</button><button v-if="!edificio&&adentroSel" @click="entrarDepartamento({lote:seleccion[0].lote,nivel:seleccion[0].nivel,unidad:seleccion[0].unidad})">Ver desde arriba · F</button></nav>
   <nav v-if="edificio&&pisosEst&&!edificio.depto&&!editor&&!drone&&!inmo" class="capas" aria-label="Capas del edificio"><span>Ver</span><button v-for="(t,k) in {fachada:'Fachada',losas:'Pisos y techo',escaleras:'Escaleras',interior:'Interior'}" :key="k" :class="{on:capas[k]}" @click="capa(k)">{{ t }}</button><i></i><span>Cortar en</span><button :class="{on:corte==null}" @click="cortarEn(null)">—</button><button v-for="n in pisosEst" :key="n" :class="{on:corte===n-1}" @click="cortarEn(n-1)">{{ n-1 }}</button></nav>
   <nav v-if="carga.lista&&!obra&&!taller&&!editor&&!pregunta&&!edificio&&!inmo" class="ver-piso" aria-label="Ver la ciudad por dentro, piso por piso"><span>Ver por dentro</span><button :class="{on:!soloPiso}" @click="irAPiso(0)">Todo</button><button v-for="n in pisosMax" :key="n" :class="{on:soloPiso===n}" :title="'Sólo el piso '+n+' de toda la ciudad, destapado'" @click="irAPiso(n)">{{ n }}</button><small v-if="soloPiso">piso {{ soloPiso }} destapado · V para volar</small></nav>
   <div v-if="(miPropiedad||saldoMoneda)&&!obra&&!taller&&!editor&&!pintando" class="mi-propiedad">{{ miPropiedad }}<template v-if="miPropiedad"> · </template><button class="monedas-btn" title="Tus monedas: las del día y comprar más" @click="verMonedas=true">{{ dinero(saldoMoneda) }}</button></div>
   <PanelMonedas v-if="verMonedas" :seed="seed" :team="team" :yo="yo" @cerrar="verMonedas=false" @saldo="saldoMoneda=$event"/>
   <button v-if="!obra&&!taller&&!editor&&!pintando&&!edificio&&!pregunta&&!editorCubo&&!inmo" class="btn-cubo" @click="abrirCubo">Tu cubo <kbd>U</kbd></button>
   <PanelCubo v-if="editorCubo" :nombre="yo" :inicial="editorCubo.inicial" :guardando="editorCubo.guardando" :error="editorCubo.error" @guardar="guardarCubo" @cerrar="editorCubo=null"/>
   <PanelCuenta v-if="!obra&&!taller&&!editor&&!pintando&&!edificio&&!pregunta&&!inmo" :yo="yo" :protegido="cuentaDe.protegido" :sesion="cuentaDe.sesion" />
   <div v-if="pintando&&!drone&&!obra" class="tarrito on" aria-live="polite"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 9.5 11.5 3l7.5 7.5-6.5 6.5a2 2 0 0 1-2.8 0L5 12.3a2 2 0 0 1 0-2.8Z" fill="currentColor" opacity=".9"/><path d="M8 6.5 4.2 2.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19.5 14.5s2 2.4 2 3.6a2 2 0 0 1-4 0c0-1.2 2-3.6 2-3.6Z" fill="#c9f2dc"/></svg><span v-if="edificio">{{ edificio.nombre }} · clic: elegir paredes · arrastrar: girar · rueda: acercar</span><span v-else>Pintando · clic en un edificio para pintarlo; adentro, en tus paredes · <kbd>F</kbd> desde arriba · <kbd>P</kbd> para salir</span></div>
   <Transition name="sube"><div v-if="pared&&!drone" class="pared-pixel"><b>{{ pared.titulo }}</b><span>{{ pared.sub }}</span><span class="mural" v-if="pared.diseno"><i>«{{ pared.diseno.titulo }}»</i> de {{ pared.diseno.autor }}<template v-if="pared.diseno.paredes>1"> · {{ pared.diseno.paredes }} paredes</template><button class="voto" :class="{on:pared.diseno.miVoto===1}" :disabled="pared.diseno.mio" @click="votar(1)" title="Me gusta">▲ {{ pared.diseno.likes }}</button><button class="voto" :class="{on:pared.diseno.miVoto===-1,no:true}" :disabled="pared.diseno.mio" @click="votar(-1)" title="No me gusta">▼ {{ pared.diseno.dislikes }}</button></span><span class="estado" :class="{libre:pared.libre}">{{ pared.estado }}</span></div></Transition>
   <div v-if="casaSel" class="ficha-carro ficha-casa" role="dialog" aria-label="Una vivienda"><small>{{ casaSel.P?.edificio||casaSel.P?.direccion||'' }}</small><b>{{ nombreCasa(casaSel.P) }}</b>
    <span class="detalle" v-if="casaSel.P">{{ [casaSel.P.direccion,casaSel.P.area+' m²',casaSel.P.clase==='departamento'?'piso '+casaSel.P.piso:'',casaSel.P.clase==='casa_monte'?'para '+casaSel.P.nombre.toLowerCase():''].filter(Boolean).join(' · ') }}</span>
    <template v-if="casaSel.mia"><p class="mio">{{ casaSel.recien?'¡Es tuyo! Ya puedes abrir la puerta.':'Es tuyo.' }}</p></template>
    <template v-else-if="casaSel.dueno"><p class="error">Es de {{ casaSel.dueno }}: sólo su dueño entra.</p></template>
    <template v-else-if="casaSel.limite"><p class="nota-casa">{{ casaSel.limite }}</p></template>
    <template v-else-if="casaSel.gratis"><div class="precio">Gratis</div><p class="nota-casa">Es tu primera vivienda: te la damos.</p></template>
    <template v-else-if="casaSel.precio"><div class="precio">{{ dinero(casaSel.precio) }}</div><div class="saldo">Tus monedas: <b>{{ dinero(casaSel.saldo) }}</b></div>
     <p v-if="casaSel.falta" class="nota-casa">Te faltan {{ dinero(casaSel.falta) }}. Se ganan pintando las paredes de la calle.</p></template>
    <template v-else><p class="nota-casa">Esta vivienda no se vende.</p></template>
    <p v-if="casaSel.error" class="error">{{ casaSel.error }}</p>
    <div class="botones"><button v-if="!casaSel.mia&&!casaSel.dueno&&(casaSel.gratis||casaSel.precio)" class="comprar" :disabled="!!casaSel.falta||casaSel.comprando" @click="comprarCasa()">{{ casaSel.comprando?'Un momento…':casaSel.gratis?'Tomarlo gratis':'Comprar' }}</button><button @click="casaSel=null">Cerrar</button></div></div>
   <PanelCarro v-if="carroSel" :inicial="carroSel.inicial" :saldo="saldo" :concesionario="carroSel.concesionario" :comprado="carroSel.comprado" :error="carroSel.error" :limite="carroSel.limite" :placas="carroSel.placas" :comprando="carroSel.comprando" @comprar="comprarCarro" @cerrar="carroSel=null"/>
   <Transition name="sube"><div v-if="miraTexto&&!pregunta" class="accion mira"><kbd>Clic</kbd> {{ miraTexto.replace(/^Clic · /,'') }}</div></Transition>
   <Transition name="sube"><div v-if="avisoVehiculo" class="accion">{{ avisoVehiculo }}</div></Transition>
   <PanelVivienda v-if="inmo?.fase==='depto'&&inmo.depto&&inmo.ficha" :edificio="inmo.edificio" :titulo="INMO_.nombreDe(inmo.ficha.P)" :detalle="INMO_.detalleDe(inmo.ficha.P)" :ficha="inmo.ficha" :armar="n=>INMO_.modeloDepto(inmo.depto,n??0)" :niveles="INMO_.nivelesDe({depto:inmo.depto})" :clave="inmo.depto.id"
    :indice="Math.max(0,inmo.deptos.findIndex(x=>x.id===inmo.depto.id))" :total="inmo.deptos.length" :dinero="dinero" @comprar="INMO_.comprar()" @mover="INMO_.moverDepto" @cerrar="INMO_.volver()"/>
   <PanelVivienda v-if="inmo?.fase==='casa'&&inmo.casa&&inmo.ficha" casa :edificio="inmo.edificio" :titulo="INMO_.nombreDe(inmo.ficha.P)" :detalle="INMO_.detalleDe(inmo.ficha.P)" :ficha="inmo.ficha" :armar="n=>INMO_.modeloCasa(inmo.casa,n)" :niveles="INMO_.nivelesDe({casa:inmo.casa})" :nivel-inicial="2" :clave="inmo.ficha.k"
    :dinero="dinero" @comprar="INMO_.comprar()" @cerrar="INMO_.volver()"/>
   <Transition name="lado"><aside v-if="inmo&&inmo.fase!=='depto'&&inmo.fase!=='casa'" class="inmo" role="dialog" aria-label="La inmobiliaria"><!-- (la inmobiliaria: views/demo/inmobiliaria.js) -->
    <div class="cab"><small>{{ inmo.nombre }}</small>
     <template v-if="inmo.fase==='hola'"><b>¡Hola! Soy tu asesor.</b><p>¿Buscas dónde vivir? Te muestro la ciudad desde el aire: elige un edificio o una casa de las afueras y te digo qué hay disponible.</p></template>
     <template v-else-if="inmo.fase==='volar'"><b>Elige un edificio o una casa</b><p>Arrastra para girar, la rueda acerca y WASD te mueve. Donde se venden viviendas se marca en verde.</p></template>
     <template v-else-if="inmo.fase==='pisos'"><b>{{ inmo.edificio }}</b><p>{{ inmo.piso==null?'¿Qué piso deseas? Arrastra para girar el edificio.':`Piso ${inmo.piso}: elige un apartamento.` }}</p></template>
     <template v-else-if="inmo.ficha"><b>{{ INMO_.nombreDe(inmo.ficha.P) }}</b><p>{{ INMO_.detalleDe(inmo.ficha.P) }}</p></template></div>
    <div v-if="inmo.fase==='volar'&&inmoBajo" class="senalado" :class="{no:!inmoBajo.puede}"><b>{{ inmoBajo.info.nombre }}</b><span>{{ inmoBajo.info.texto }}</span><small v-if="inmoBajo.puede">Clic para verlo</small></div>
    <div v-if="inmo.fase==='pisos'&&inmo.piso==null" class="lista"><button v-for="p in inmo.pisos" :key="p.piso" :disabled="!p.libres" @click="INMO_.verPiso(p.piso)"><b>Piso {{ p.piso }}</b><span>{{ p.libres?`${p.libres} de ${p.total} disponibles · desde ${dinero(p.desde)}`:'Vendido' }}</span></button></div>
    <div v-if="inmo.fase==='pisos'&&inmo.piso!=null" class="lista"><button v-for="d in inmo.deptos" :key="d.id" @click="INMO_.verDepto(d)" @mouseenter="INMO_.resaltar(d)" @mouseleave="INMO_.resaltar(null)" @focus="INMO_.resaltar(d)" @blur="INMO_.resaltar(null)"><b>{{ d.nombre }}</b><span>{{ d.area }} m² · {{ d.dueno?(d.dueno===yo?'es tuyo':'de '+d.dueno):dinero(d.precio) }}</span></button></div>
    <div v-if="inmo.ficha&&(inmo.fase==='depto'||inmo.fase==='casa')" class="ficha">
     <p v-if="inmo.ficha.mia" class="mio">{{ inmo.ficha.recien?'¡Es tuyo! Ya puedes entrar por su puerta.':'Es tuyo.' }}</p>
     <p v-else-if="inmo.ficha.dueno" class="error">Es de {{ inmo.ficha.dueno }}.</p>
     <p v-else-if="inmo.ficha.limite">{{ inmo.ficha.limite }}</p>
     <template v-else-if="inmo.ficha.gratis"><div class="precio">Gratis</div><p>Es tu primera vivienda: te la damos.</p></template>
     <template v-else-if="inmo.ficha.precio"><div class="precio">{{ dinero(inmo.ficha.precio) }}</div><p>Tus monedas: <b>{{ dinero(inmo.ficha.saldo) }}</b><template v-if="inmo.ficha.falta"> · te faltan {{ dinero(inmo.ficha.falta) }}. Se ganan pintando las paredes de la calle.</template></p></template>
     <p v-else>Esta vivienda no se vende.</p>
     <p v-if="inmo.ficha.error" class="error">{{ inmo.ficha.error }}</p></div>
    <div class="botones">
     <template v-if="inmo.fase==='hola'"><button class="si" @click="INMO_.volar()">Ver la ciudad desde el aire</button><button @click="INMO_.cerrar()">Ahora no</button></template>
     <template v-else-if="inmo.fase==='volar'"><button @click="INMO_.cerrar()">Salir · Esc</button></template>
     <template v-else><button v-if="inmo.ficha&&(inmo.fase==='depto'||inmo.fase==='casa')&&!inmo.ficha.mia&&!inmo.ficha.dueno&&(inmo.ficha.gratis||inmo.ficha.precio)" class="si" :disabled="!!inmo.ficha.falta||inmo.ficha.comprando" @click="INMO_.comprar()">{{ inmo.ficha.comprando?'Un momento…':inmo.ficha.gratis?'Tomarlo gratis':'Comprar' }}</button><button @click="INMO_.volver()">Volver · Esc</button></template></div></aside></Transition>
   <Transition name="lado"><aside v-if="pregunta" class="pregunta"><div class="cab"><b>{{ pregunta.titulo }}</b><p>{{ pregunta.texto }}</p><p v-if="pregunta.nota" class="nota">{{ pregunta.nota }}</p></div><div ref="cajaVista" class="vista"></div>
    <div v-if="pregunta.tomable" class="botones"><button class="tomar" @click="MIRA_.tomarPropiedad()">{{ pregunta.tomarTexto||'Tomarlo gratis' }}</button></div>
    <div class="botones"><button v-if="pregunta.puede" class="si" @click="aceptarPregunta">Sí, pintar</button><button @click="cerrarPregunta">{{ pregunta.puede?'No':'Cerrar' }}</button></div></aside></Transition>
   <template v-if="taller"><nav class="pasos" aria-label="Pasos para pintar"><span class="hecho">1 · Vehículo</span><i>›</i><span class="on">2 · Pintar</span></nav>
    <PanelObra modo="taller" :obra="taller" :paleta="paletaTaller" :colores="{agregar:TALLER_.agregarColorTaller,cambiar:TALLER_.cambiarColorTaller,quitar:TALLER_.quitarColorTaller,usado:TALLER_.usadoTaller}" :tamano-max="tamanoTaller" v-model:pincel="pincelTaller" v-model:grosor="grosorTaller" v-model:herramienta="herramientaTaller" @deshacer="TALLER_.deshacerTaller()" @rehacer="TALLER_.rehacerTaller()" @borrar="borrarTaller()" @grilla="TALLER_.grillaTaller()" @listo="salirTaller()"/></template>
   <Transition name="sube"><div v-if="accionTexto&&!edificio&&!taller&&!miraTexto&&!pregunta&&!carroSel&&!casaSel&&!inmo&&(locked||sinCaptura)" class="accion"><kbd>E</kbd> {{ accionTexto }}<template v-if="accionAlterna"> · <kbd>R</kbd> {{ accionAlterna }}</template></div></Transition>
   <div class="where"><b>{{ lugar?.titulo }}</b><span v-if="lugar?.sub" class="via">{{ lugar.sub }}</span><small><template v-if="LUGAR">{{ LUGAR.nombre }}, {{ LUGAR.pais.nombre }} · </template><kbd class="tabk">V</kbd> {{ drone?'aterrizar':'volar' }} · <kbd class="tabk">N</kbd> día/noche<template v-if="LAB"> · ciudad {{ seed }} · tamaño {{ team }}</template></small><small v-if="baseDelMotor" class="base-motor" title="El servidor está en modo motor (node servidor/ciudad.mjs modo publicada lo vuelve a congelar)">Base del motor de hoy · la publicada no se está usando</small></div>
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

  <canvas v-show="showMap&&!pregunta&&!taller&&!inmo" ref="mini" class="mini" aria-label="Plano de la ciudad"></canvas>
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
  <div v-if="carga.lista&&!locked&&!sinCaptura&&!pintando&&!carroSel&&!casaSel&&!inmo&&!pregunta&&!grafico.abierto&&!miraTexto&&!taller" class="start">
   <div class="card" @click="controls.lock()">
    <b>Clic para pasear</b>
    <p class="paseo-nota">La ciudad, por ahora sola. <kbd>V</kbd> despega y aterriza; en el aire se avanza hacia donde se mira con WASD, Espacio sube, C baja y Shift acelera.</p>
    <dl>
     <dt>WASD</dt><dd>moverse</dd><dt>Ratón</dt><dd>mirar</dd><dt>Shift</dt><dd>correr</dd><dt>Espacio</dt><dd>saltar</dd>
     <dt>N</dt><dd>día / noche</dd><dt>M</dt><dd>plano</dd><dt>L</dt><dd>linterna: lo que se dibuja desde la cámara, en 2D</dd><dt>E · R</dt><dd>usar lo de cerca (abrir y cerrar puertas, sentarse, asomarse…) · aclarar u opacar el vidrio de la ventana</dd><dt>Shift quieto</dt><dd>marca en verde lo que se puede pintar (edificio, casa, apartamento, bus o tu carro); clic: ¿pintarlo?</dd><dt>P</dt><dd>pintar: la pared bajo el ratón se marca en verde; clic elige, Mayús+clic suma, Enter abre el editor</dd><dt>F</dt><dd>pintando: ver sólo ese edificio y girar a su alrededor</dd><dt>Esc</dt><dd>soltar el ratón</dd>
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
/* (la tecla de la acción cercana: abajo al centro, sin tapar la mira) */
.where kbd.tabk{background:rgba(255,255,255,.18);border-radius:4px;padding:0 5px;font:inherit}
.ver-piso{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:7;display:flex;align-items:center;gap:5px;padding:6px 10px;border-radius:12px;background:rgba(20,24,28,.82);color:#cfd6d2;font:600 12px system-ui;backdrop-filter:blur(8px)}.ver-piso span{margin-right:4px}.ver-piso small{margin-left:6px;font-weight:500;color:#c9ffe3}.ver-piso button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:3px 9px;font:600 12px system-ui;cursor:pointer}.ver-piso button.on{border-color:#2ee88a;background:rgba(46,232,138,.2);color:#c9ffe3}
.mi-propiedad{position:fixed;left:16px;bottom:16px;z-index:6;padding:6px 11px;border-radius:10px;background:rgba(20,24,28,.72);color:#c9ffe3;font:600 12px system-ui;backdrop-filter:blur(6px);pointer-events:none}
.mi-propiedad .monedas-btn{pointer-events:auto;border:none;background:none;padding:0;color:#ffd76a;font:inherit;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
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
.ficha-casa .detalle{color:#cfc8b8;font-size:13px}.ficha-casa .nota-casa{color:#cfc8b8;margin:2px 0;font-size:13px}/* (la ficha de la casa —2026-12-06—: la del carro, con su detalle) */
.ficha-carro{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;min-width:260px;padding:16px 18px;border-radius:14px;background:rgba(20,24,28,.94);color:#f2efe8;font:14px/1.4 system-ui;box-shadow:0 12px 40px rgba(0,0,0,.5);display:grid;gap:6px}.ficha-carro small{color:#a9a294}.ficha-carro>b{font-size:20px}.ficha-carro .precio{font:700 24px system-ui;color:#ffd27a}.ficha-carro .saldo{color:#cfc8b8}.ficha-carro .mio{color:#5dff94;margin:4px 0}.ficha-carro .error{color:#ff7a6b;margin:4px 0}.ficha-carro .botones{display:flex;gap:8px;margin-top:6px}.ficha-carro button{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:6px 14px;font:600 13px system-ui;cursor:pointer}.ficha-carro button.comprar{background:#ffb547;color:#1b1b1b;border-color:#ffb547}.ficha-carro button:disabled{opacity:.4;cursor:not-allowed}
.accion{position:fixed;left:50%;bottom:20%;transform:translateX(-50%);background:rgba(20,24,28,.72);color:#fff;padding:8px 14px;border-radius:10px;font-size:15px;pointer-events:none;z-index:6;backdrop-filter:blur(6px)}
.accion kbd{display:inline-block;min-width:20px;padding:1px 6px;margin-right:6px;border-radius:5px;background:#f2f2ef;color:#1d1f22;font:600 13px/1.4 system-ui;text-align:center}
/* (el botón de tu cubo —el editor, components/PanelCubo.vue—: abajo a la izquierda, arriba del de la cuenta) */
.btn-cubo{position:fixed;left:16px;bottom:96px;z-index:8;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:10px;border:1px solid var(--borde,rgba(255,255,255,.18));background:rgba(20,24,28,.62);backdrop-filter:blur(8px);color:#f2efe6;font:600 13px system-ui;cursor:pointer}
.btn-cubo kbd{background:#f5f2ea;color:#1b2130;border-radius:6px;padding:0 6px;font:600 11px/1.5 system-ui}
.where{background:rgba(20,24,28,.55);backdrop-filter:blur(8px);padding:6px 12px;border-radius:10px;min-width:150px}
.where b{display:block;font-size:15px}
.where .via{display:block;font-size:12px;opacity:.9;margin:1px 0 2px}
.where .base-motor{display:block;margin-top:3px;font-size:11px;color:#ffd27f}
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
/* (la inmobiliaria —2026-12-06—: el panel del asesor a la derecha, como la pregunta; lo elegible, en verde) */
.inmo{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(340px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:6px;color:var(--tx2)}
.inmo .cab,.inmo .botones,.inmo .lista,.inmo .ficha,.inmo .senalado{background:var(--panel);border:1px solid var(--borde);border-radius:12px;padding:12px;backdrop-filter:blur(14px)}
.inmo .cab{display:grid;gap:5px}.inmo .cab small{color:#7ff0b4;font:600 12px system-ui;text-transform:uppercase;letter-spacing:.6px}.inmo b{font:700 16px system-ui;color:var(--tx1,#fff)}.inmo p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}
.inmo .senalado{display:grid;gap:3px;border-color:#2ee88a}.inmo .senalado.no{border-color:var(--borde)}.inmo .senalado span{font-size:13px}.inmo .senalado small{color:#7ff0b4;font-size:12px}
.inmo .lista{display:grid;gap:6px;padding:8px}.inmo .lista button{display:grid;gap:2px;text-align:left;padding:9px 11px;border-radius:9px;border:1px solid var(--borde);background:rgba(255,255,255,.06);color:inherit;cursor:pointer;font:13px system-ui}
.inmo .lista button:hover:not(:disabled){border-color:#2ee88a;background:rgba(46,232,138,.12)}.inmo .lista button:disabled{opacity:.45;cursor:default}.inmo .lista button b{font-size:14px}.inmo .lista button span{color:var(--tx3)}
.inmo .ficha{display:grid;gap:5px}.inmo .ficha .precio{font:700 24px system-ui;color:#ffd27a}.inmo .ficha .mio{color:#5dff94}.inmo .ficha .error{color:#ff8a7a}
.inmo .botones{display:flex;gap:8px;flex-wrap:wrap}.inmo .botones button{border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:9px;padding:8px 14px;font:600 13px system-ui;cursor:pointer}
.inmo .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}.inmo .botones .si:disabled{opacity:.55;cursor:default}
.pregunta{position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:9;width:min(340px,calc(100vw - 32px));display:grid;gap:6px;color:var(--tx2)}
/* (la vista que gira se dibuja en el lienzo del juego, detrás: el recuadro del medio no lleva fondo ni desenfoque —es una ventana—; el título y los botones, cada uno con el suyo) */
.pregunta .cab,.pregunta .botones{background:var(--panel);border:1px solid var(--borde);border-radius:12px;padding:12px;backdrop-filter:blur(14px)}.pregunta .cab{display:grid;gap:6px}
.pregunta b{font:700 17px system-ui;color:var(--tx1,#fff)}.pregunta p{margin:0;font-size:13px;color:var(--tx3);line-height:1.4}.pregunta .vista{height:240px;border-radius:12px;border:2px solid #2ee88a;background:transparent;box-shadow:0 6px 24px rgba(0,0,0,.35)}
.pregunta .nota{color:#c9ffe3}.pregunta .botones .tomar{border-color:#2ee88a;color:#c9ffe3}.pregunta .botones{display:flex;gap:8px}.pregunta .botones button{flex:1;border:1px solid var(--borde);background:rgba(255,255,255,.08);color:var(--tx1,#fff);border-radius:9px;padding:8px;font:600 14px system-ui;cursor:pointer}.pregunta .botones .si{background:#2ee88a;color:#0f2a1d;border-color:#2ee88a}
.accion.mira kbd{background:#2ee88a;color:#0f2a1d}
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
.where,.accion,.card{background:var(--panel);border:1px solid var(--borde);backdrop-filter:blur(12px) saturate(1.2);box-shadow:0 10px 30px rgba(0,0,0,.28)}
.where{border-radius:12px;padding:7px 14px}
.where b{font:400 14px var(--t);letter-spacing:.4px}
.where small{font:11px var(--c);color:var(--tx3);opacity:1}
.accion{border-radius:12px}
.accion kbd,.where kbd.tabk{background:#f5f2ea;color:#1b2130;border-radius:6px;box-shadow:0 2px 0 rgba(0,0,0,.35);font:600 12px/1.5 var(--c);padding:0 7px}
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
