// EL TALLER DE LOS VEHÍCULOS, fuera de la vista (2026-11-28, Miguel: «ordenar el proyecto y el código para que sea más fácil de mantener»):
// todo lo de pintar tu carro en la ciudad —el vehículo aislado, sus partes, el pincel, el guardado por vehículo y las calcomanías que
// lo siguen en la calle— vivía en views/DemoView.vue. crearTaller(X) recibe de la vista lo que necesita —X: la escena, la cámara, el mundo, la
// órbita, el estudio… como propiedades que se leen (y, las que cambia, se escriben) al usarlas— y le devuelve lo que ella usa.
import * as THREE from 'three';
import {ref} from 'vue';
import {geometriaAuto,materialVidrio as materialVidrioAuto,materialPintura as materialPinturaAuto,materialFijo as materialFijoAuto} from '../../lib/autos3d.js';
import {calcasAuto,almacen} from '../../lib/calcas3d.js';
import {carroDe} from '../../engine/concesionario.js';
import {POR,GRAFITI,PALETA_MAX} from '../../engine/grafiti.js';

export function crearTaller(X){
// EL TALLER: PINTAR TU CARRO EN LA CIUDAD (2026-11-27, Miguel: «al hacer clic pasa a primer plano y te deja seleccionar las áreas a pintar y se
// habilita el botón pintar»). Tu carro queda solo en el estudio (el de los edificios: fondo gris, piso con grilla), quieto, y
// se gira arrastrando alrededor. Paso 2, las partes: cada lienzo de la carrocería (lib/calcas3d.js: costados, capó, techo, baúl, frente, cola)
// se marca con un clic —o en la lista—; «Pintar» pasa al paso 3, donde sólo esas llevan la grilla y el clic pinta píxel por píxel con la paleta
// de los grafitis. Lo pintado se guarda en este navegador POR CARRO —por su placa, como cada pared— (los buses del tráfico se pintaban igual hasta el 2026-12-05) y se ve
// encima de él en la calle, de cerca (en los niveles 0 y 1: de lejos, la carrocería simplificada ya no lo calza).
const TALLER={llave:'mycity:vehiculos:pintura',dist:1.15,minDist:6};
// (LA MISMA DINÁMICA QUE LA OBRA —2026-12-10, Miguel: «funcionaría igual que los edificios y casas… seleccionar el color que quiere y el lápiz…
// para que sea también como la misma dinámica»—: lápiz, borrador, balde y girar, deshacer y rehacer, la cuadrícula, la paleta propia del carro
// —calcas3d— con el mismo selector y la punta cuadrada con su tamaño, hasta la cuarta parte del alto del carro. El panel es el de la obra
// —components/PanelObra.vue, modo taller—)
const TALLER_TECLAS={KeyB:'lapiz',KeyE:'borrador',KeyG:'balde',KeyH:'mano'},TALLER_DESHACER=30;
const taller=ref(null),pinturasVeh=almacen(TALLER.llave);let enTaller=null,pincelTaller=ref(3),grosorTaller=ref(POR)/* (5 cm, una celda —como la obra—) */,pintandoTaller=false;
const herramientaTaller=ref('lapiz'),paletaTaller=ref(GRAFITI.paleta.slice()),tamanoTaller=ref(4*POR);
const calcasCiudad=new Map();let grupoCalcas=null;// clave → {c (calcas), x (tu carro exhibido)}; en su grupo, colgado de la escena —en el del mundo, lo que arma la ciudad después le cambia los materiales y pierden la textura—
const claveVeh=m=>`carro:${m.mio.id}`;
// (un vehículo solo, entero —nivel 0, con lo pintado encima—, donde está: para el taller y para la vista de la pregunta)
function autoAislado(q,{grilla=false}={}){/* (sin cuadrícula —2026-12-12—: la de 5 cm no era el píxel de 1 cm y el carro no va en baldosas) */const mio=q.mio,M=carroDe(mio.modelo),id=mio.modelo,y0=(mio.y??(X.world.lots.get(mio.lote)?.raise||0))+.02,yaw=mio.ry||0,cx=mio.x,cz=mio.z;
 const G=geometriaAuto(id,0),col=new THREE.Color(mio.color||M.color),/* (el color que eligió al comprarlo —2026-12-06—) */grupo=new THREE.Group(),carro=new THREE.Group();carro.position.set(cx,y0,cz);carro.rotation.y=yaw;grupo.add(carro);
 const mats=[materialPinturaAuto({color:col}),materialFijoAuto(),materialVidrioAuto()];
 [G.pintura,G.fijo,G.vidrio].forEach((g,i)=>{const m=new THREE.Mesh(g,mats[i]);m.castShadow=i<2;m.receiveShadow=true;if(i===2)m.renderOrder=2;carro.add(m);});
 const clave=claveVeh(q),P={...(pinturasVeh.de(clave)||{})},C=calcasAuto(id,P,{grilla,paleta:X.miPaleta?.()||null});carro.add(C.group);
 return {group:grupo,C,clave,cx,cz,y0,alto:M.alto,largo:M.largo,dispose:()=>{C.dispose();mats.forEach(m=>m.dispose());}};}
function entrarTaller(q){if(X.edificio.value||taller.value)return;const mio=q.mio,A=autoAislado(q),{C,clave,cx,cz,y0,alto,largo}=A,grupo=A.group,mats=null;
 X.orbita={cx,cy:y0+alto*.45,cz,yaw:Math.atan2(X.camera.position.x-cx,X.camera.position.z-cz),pitch:.38,dist:distTaller(largo),antes:{pos:X.camera.position.clone(),quat:X.camera.quaternion.clone()}};
 X.orbita.aisla=X.abrirEstudio({group:grupo,dispose:A.dispose},{cx,cz,base:y0,R:Math.max(24,largo*3),lote:'vehiculo'});X.visKey='edificio';
 /* (2026-11-28, Miguel: «sin necesidad de seleccionar»: todas las partes, y derecho a pintar) */enTaller={C,clave,mio,sel:new Set(C.lienzos.map(l=>l.p.id)),encima:null};X.controls?.unlock();C.marcar('pintar',enTaller.sel);
 enTaller.pila=[];enTaller.futuro=[];paletaTaller.value=C.paleta.slice();if(pincelTaller.value>=paletaTaller.value.length)pincelTaller.value=1;herramientaTaller.value='lapiz';
 tamanoTaller.value=Math.max(POR,Math.round((alto||1.5)/4/GRAFITI.px));if(grosorTaller.value>tamanoTaller.value)grosorTaller.value=tamanoTaller.value;
 taller.value={nombre:q.nombre,fase:'pintar',partes:C.lienzos.map(l=>({id:l.p.id,nombre:l.p.nombre})),elegidas:[...enTaller.sel],n:C.cuantos(),deshacer:false,rehacer:false,grilla:true};}
// (el vehículo, centrado en lo que deja libre el panel de la derecha —2026-12-05: también si la vista ya se había corrido y soltado con
// el mismo tamaño; clearViewOffset deja las cifras y sólo la apaga, y no se volvía a correr—: la vista se corre —setViewOffset— medio panel; en una pantalla angosta, menos)
function correrVista(){const W=X.renderer.domElement.clientWidth,H=X.renderer.domElement.clientHeight,dx=taller.value||X.obra&&!X.obra.plano?Math.min(W*.22,(Math.min(320,W-32)+32)/2):0;
 if(dx>0){if(!X.camera.view?.enabled||X.camera.view.offsetX!==dx||X.camera.view?.fullWidth!==W||X.camera.view?.fullHeight!==H)X.camera.setViewOffset(W,H,dx,0,W,H);}else if(X.camera.view?.enabled)X.camera.clearViewOffset();}
// (a qué distancia cabe entero, de costado, en lo que deja libre el panel: el ancho visible a esa distancia, TALLER.dist veces su largo)
function distTaller(largo){const W=X.renderer.domElement.clientWidth||1,H=X.renderer.domElement.clientHeight||1,libre=Math.max(.35,1-2*Math.min(W*.22,(Math.min(320,W-32)+32)/2)/W);
 return Math.min(X.ORBITA.max,Math.max(TALLER.minDist,largo*TALLER.dist/(2*Math.tan(X.camera.fov*Math.PI/360)*(W/H)*libre)));}
function marcarTaller(){const T=taller.value,E=enTaller;if(!T||!E)return;E.C.marcar(T.fase,E.sel,E.encima);T.elegidas=[...E.sel];T.n=E.C.cuantos();}
function alternarParte(id){const E=enTaller;if(!E||taller.value?.fase!=='elegir')return;if(E.sel.has(id))E.sel.delete(id);else E.sel.add(id);marcarTaller();}
function faseTaller(f){const T=taller.value;if(!T||(f==='pintar'&&!enTaller.sel.size))return;T.fase=f;enTaller.encima=null;marcarTaller();}
function borrarTaller(){const E=enTaller;if(!E)return;pasoTaller();E.C.borrar(E.sel);pinturasVeh.poner(E.clave,E.C.texto());marcarTaller();estadoTaller();}
function salirTaller(){const E=enTaller;if(!E)return;pinturasVeh.poner(E.clave,E.C.texto());enTaller=null;taller.value=null;pintandoTaller=false;X.cerrarEstudio();
 X.camera.position.copy(X.orbita.antes.pos);X.camera.quaternion.copy(X.orbita.antes.quat);X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');X.orbita=null;X.visKey='';correrVista();armarCalcasCiudad();}
// (el puntero en el taller: lo que tiene debajo —sólo las partes elegidas al pintar—)
const _rayT=new THREE.Raycaster(),_ndcT=new THREE.Vector2();
function bajoTaller(e){const E=enTaller;if(!E)return null;const r=X.renderer.domElement.getBoundingClientRect();_ndcT.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);_rayT.setFromCamera(_ndcT,X.camera);E.C.group.updateMatrixWorld(true);return E.C.bajo(_rayT,taller.value.fase==='pintar'?E.sel:null);}
// (un trazo es una línea: del píxel anterior al de ahora, en el mismo lienzo, se pintan todos los del medio —el ratón salta varios entre dos eventos—)
let trazoTaller=null;
function pintarTaller(e){const b=bajoTaller(e);if(!b){trazoTaller=null;return;}const C=enTaller.C,k=herramientaTaller.value==='borrador'?0:pincelTaller.value,a=trazoTaller?.carta===b.carta?trazoTaller:b;/* (el trazo sigue sólo dentro de la misma cara de la piel) */let hubo=false;
 const n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f));const g=grosorTaller.value,g0=-Math.floor((g-1)/2),paso=Math.max(1,Math.floor(g/4));/* (con el píxel de 1 cm, el pincel ancho no se estampa en cada píxel del trazo —como en la obra—) */for(let i=0;i<=n;i+=(i+paso>n&&i<n?n-i:paso)){const t=n?i/n:0,c=Math.round(a.c+(b.c-a.c)*t),f=Math.round(a.f+(b.f-a.f)*t);for(let dy=0;dy<g;dy++)for(let dx=0;dx<g;dx++)if(C.pintarEn(b.lz,c+g0+dx,f+g0+dy,k,b.carta))hubo=true;}/* (el pincel: un cuadrado de grosorTaller píxeles) */
 trazoTaller=b;if(hubo){taller.value.n=C.cuantos();pinturasVeh.poner(enTaller.clave,C.texto);}}
// (deshacer y rehacer: copias de lo pintado, como en la obra)
function pasoTaller(){const E=enTaller;if(!E)return;E.pila.push(E.C.g.d.slice());if(E.pila.length>TALLER_DESHACER)E.pila.shift();E.futuro=[];estadoTaller();}
function estadoTaller(){const T=taller.value,E=enTaller;if(!T||!E)return;T.n=E.C.cuantos();T.deshacer=E.pila.length>0;T.rehacer=E.futuro.length>0;}
function deshacerTaller(){const E=enTaller;if(!E?.pila.length)return;E.futuro.push(E.C.g.d.slice());E.C.g.d.set(E.pila.pop());E.C.refrescar();estadoTaller();pinturasVeh.poner(E.clave,E.C.texto);}
function rehacerTaller(){const E=enTaller;if(!E?.futuro.length)return;E.pila.push(E.C.g.d.slice());E.C.g.d.set(E.futuro.pop());E.C.refrescar();estadoTaller();pinturasVeh.poner(E.clave,E.C.texto);}
function grillaTaller(v=!taller.value?.grilla){if(!taller.value||!enTaller)return;taller.value.grilla=v;enTaller.C.verGrilla(v);}
// (la paleta del carro: agregar, cambiar y quitar, como la del mural —views/demo/obra.js—; lo que cambia queda también como «mi paleta»)
function ponerPaletaTaller(p){paletaTaller.value=p;enTaller?.C.ponerPaleta(p);X.guardarMiPaleta?.(p);if(enTaller)pinturasVeh.poner(enTaller.clave,enTaller.C.texto);}
function agregarColorTaller(hex){hex=String(hex||'').toLowerCase();if(!/^#[0-9a-f]{6}$/.test(hex))return {ok:false,razon:'Ese color no es válido (#rrggbb).'};const P=paletaTaller.value,i=P.indexOf(hex);
 if(i>0){pincelTaller.value=i;return {ok:true,i,ya:true};}if(P.length>=PALETA_MAX)return {ok:false,razon:`La paleta ya tiene ${PALETA_MAX-1} colores: cambia o quita uno.`,lleno:true};
 ponerPaletaTaller([...P,hex]);pincelTaller.value=paletaTaller.value.length-1;if(herramientaTaller.value!=='balde')herramientaTaller.value='lapiz';return {ok:true,i:pincelTaller.value};}
function cambiarColorTaller(i,hex){hex=String(hex||'').toLowerCase();const P=paletaTaller.value;if(!(i>0&&i<P.length)||!/^#[0-9a-f]{6}$/.test(hex))return {ok:false};const p=P.slice();p[i]=hex;ponerPaletaTaller(p);return {ok:true};}
const usadoTaller=i=>{const d=enTaller?.C.g.d;if(!d)return false;for(let k=0;k<d.length;k++)if(d[k]===i)return true;return false;};
function quitarColorTaller(i){const E=enTaller,P=paletaTaller.value;if(!E||!(i>0&&i<P.length)||P.length<=2)return {ok:false};if(usadoTaller(i))return {ok:false,razon:'Ese color está pintado en el carro: bórralo primero o cámbialo por otro.'};
 const d=E.C.g.d;for(let k=0;k<d.length;k++)if(d[k]>i)d[k]--;E.pila=[];E.futuro=[];estadoTaller();if(pincelTaller.value>=i)pincelTaller.value=Math.max(1,pincelTaller.value-1);ponerPaletaTaller(P.filter((_,k)=>k!==i));return {ok:true};}
const tamanoEnTaller=v=>Math.max(1,Math.min(tamanoTaller.value,Math.round(v)));
// (lo pintado, en la calle: las calcomanías de cada vehículo con algo guardado, que lo siguen —sin grilla—)
function armarCalcasCiudad(){for(const {c} of calcasCiudad.values()){c.group.parent?.remove(c.group);c.dispose();}calcasCiudad.clear();if(!X.world)return;
 for(const [clave,txt] of Object.entries(pinturasVeh.todas())){let x=null,id;
  if(clave.startsWith('carro:')){x=(X.misCarros||[]).find(e=>'carro:'+e.id===clave);if(!x)continue;id=x.modelo;/* (tus carros comprados —2026-12-06—) */}
  else continue;
  const c=calcasAuto(id,{...txt},{grilla:false});if(x){c.group.position.set(x.x,(x.y??(X.world.lots.get(x.lote)?.raise||0))+.02,x.z);c.group.rotation.y=x.ry||0;}if(!grupoCalcas){grupoCalcas=new THREE.Group();grupoCalcas.name='calcas-vehiculos';X.scene.add(grupoCalcas);}grupoCalcas.add(c.group);calcasCiudad.set(clave,{c,x});}}
function moverCalcasCiudad(){if(grupoCalcas)grupoCalcas.visible=!X.estudio;}
 // (EL PUNTERO Y LAS TECLAS, para la vista: cada uno dice si el taller se hizo cargo)
 // alBajar: sobre una parte, elegirla o empezar a pintar (true); fuera, nada (la vista gira arrastrando)
 const alBajar=e=>{if(herramientaTaller.value==='mano')return false;/* (con la mano, arrastrar gira) */const b=bajoTaller(e);if(!b)return false;if(taller.value.fase==='elegir'){alternarParte(b.lz.p.id);return true;}
  pasoTaller();if(herramientaTaller.value==='balde'){enTaller.C.rellenar(b.c,b.f,pincelTaller.value,b.carta);estadoTaller();pinturasVeh.poner(enTaller.clave,enTaller.C.texto);return true;}pintandoTaller=true;trazoTaller=null;pintarTaller(e);return true;};
 // alMover(e, arrastrando): pintando, pinta (true); si no, marca la parte bajo el ratón y pone el cursor
 const alMover=(e,arrastrando)=>{if(!(taller.value&&e.target===X.renderer?.domElement||pintandoTaller))return false;if(pintandoTaller){pintarTaller(e);return true;}
  if(!arrastrando&&taller.value.fase==='elegir'){const b=bajoTaller(e),id=b?.lz.p.id||null;if(id!==enTaller.encima){enTaller.encima=id;marcarTaller();}X.renderer.domElement.style.cursor=b?'pointer':'grab';}else if(!arrastrando)X.renderer.domElement.style.cursor=herramientaTaller.value!=='mano'&&bajoTaller(e)?'crosshair':'grab';return false;};
 // alSoltar: el último tramo del trazo (true si el taller estaba abierto o pintando)
 const alSoltar=e=>{if(!(taller.value||pintandoTaller))return false;if(pintandoTaller&&taller.value){pintarTaller(e);estadoTaller();}pintandoTaller=false;trazoTaller=null;return true;};
 // alTecla: las de la obra —Esc sale, Ctrl+Z / Ctrl+Y, B E G H, [ ] el tamaño, # la cuadrícula— (true si el taller está abierto)
 const alTecla=e=>{if(!taller.value)return false;if(e.type!=='keydown')return true;if(e.target.closest?.('input,textarea'))return true;
  if(e.code==='Escape')salirTaller();else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();e.shiftKey?rehacerTaller():deshacerTaller();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();rehacerTaller();}
  else if(e.key==='['||e.key===']')grosorTaller.value=tamanoEnTaller(grosorTaller.value*(e.key===']'?1.25:.8)+(e.key===']'?.5:-.5));else if(TALLER_TECLAS[e.code]&&!e.ctrlKey&&!e.metaKey)herramientaTaller.value=TALLER_TECLAS[e.code];else if(e.key==='#')grillaTaller();return true;};
 // rueda: con Alt, el tamaño de la punta (true); sin Alt, la vista acerca como siempre
 const rueda=e=>{if(!taller.value||!e.altKey)return false;e.preventDefault();grosorTaller.value=tamanoEnTaller(grosorTaller.value*(e.deltaY<0?1.15:1/1.15)+(e.deltaY<0?.5:-.5));return true;};
 return {herramientaTaller,paletaTaller,tamanoTaller,deshacerTaller,rehacerTaller,grillaTaller,agregarColorTaller,cambiarColorTaller,quitarColorTaller,usadoTaller,alTecla,rueda,
  taller,pincelTaller,grosorTaller,calcasCiudad,get enTaller(){return enTaller;},autoAislado,entrarTaller,salirTaller,alternarParte,faseTaller,borrarTaller,correrVista,armarCalcasCiudad,moverCalcasCiudad,alBajar,alMover,alSoltar};}
