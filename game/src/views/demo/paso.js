// EL PASO DE CADA CUADRO: CAMINAR, ACCIONES Y AVISOS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearPaso(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {libres} from '../../engine/cabina.js';
import {esMio} from '../../engine/concesionario.js';
import * as THREE from 'three';
import {ATERRIZAJE} from '../../engine/medidas.js';

export function crearPaso(X){
function step(dt){
 if(X.edificio.value||X.taller.value)return X.pasoEdificio(dt);
 if(X.drone.value)return X.droneStep(dt);
 X.llevarEncima();
 // Las acciones (acciones3d.js): mientras dura una, el jugador no camina —caminar o E la terminan—; si no, cada 0,15 s,
 // el uso más cercano y su tecla.
 const quiere=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].some(k=>X.keys.has(k));
 if(X.BUS_.aBordo){X.accionTexto.value=(X.BUS_.aBordo.v.speed>X.BUS.lento?'Bajarse (cuando el bus frene)':'Bajarse del bus')+X.proximoParadero(X.BUS_.aBordo.v);X.accionAlterna.value=libres(X.BUS_.aBordo.v.type,X.BUS_.aBordo.v.pasajeros).length?'Cambiar de asiento':'';X.fps.step(dt,false,0);X.seguirBus();return;}
 if(X.acciones?.activa){X.acciones.update(dt,quiere);X.accionAlterna.value='';X.accionTexto.value=X.acciones.fase==='quieto'?'Levantarse':'';
  X.fps.step(dt,false,0);return;}
 if(X.acciones&&(X.accionReloj-=dt)<=0){X.accionReloj=.15;X.accionCerca=X.acciones.cerca();{const pu=X.puertaParaE();if(pu&&(!X.accionCerca||pu.d<.9))X.accionCerca={puerta:pu.p,texto:pu.p.abierta?(pu.p.garaje?'Cerrar el garaje':'Cerrar la puerta'):(pu.p.garaje?'Abrir el garaje':'Abrir la puerta')};}
  {const cc=X.carroCerca();if(cc&&(!X.accionCerca||cc.d<1.6))X.accionCerca={carro:cc.x,texto:esMio(X.estado,cc.x.id)?`Tu ${cc.x.nombre}`:`Ver el ${cc.x.nombre} · ${X.plata(cc.x.precio)}`};}
  {const tr=X.player.ground&&X.traffic?.alLado?.(X.player.x,X.player.z,X.RADIUS,X.player.feet);/* (subirse al techo del vehículo pegado) */if(tr){const t={trepa:tr,texto:'Subirse al techo'};if(!X.accionCerca)X.accionCerca=t;else if(!X.accionCerca.alterna&&!X.accionCerca.cortina)X.accionCerca={...X.accionCerca,alterna:t};}}
  {const bc=X.busCerca();if(bc&&(!X.accionCerca||bc.d<.5)){const n=libres(bc.v.type,bc.v.pasajeros).length;X.accionCerca={bus:bc.v,texto:`Subir al bus${X.lineaDe(bc.v)} · ${n} asiento${n===1?'':'s'} libre${n===1?'':'s'}`};}}
  X.accionTexto.value=X.accionCerca?.texto||'';X.accionAlterna.value=(X.accionCerca?.cortina||X.accionCerca?.alterna)?.texto||'';}
 X.miraTexto.value=X.MIRA_.mirado?(X.MIRA_.mirado.puede?`Clic · pintar ${X.MIRA_.mirado.nombre}`:X.MIRA_.mirado.nombre[0].toUpperCase()+X.MIRA_.mirado.nombre.slice(1)+' · no es tuyo'):'';
 const f=new THREE.Vector3();X.camera.getWorldDirection(f);f.y=0;f.normalize();const r=new THREE.Vector3(-f.z,0,f.x);
 const fw=(X.keys.has('KeyW')||X.keys.has('ArrowUp')?1:0)-(X.keys.has('KeyS')||X.keys.has('ArrowDown')?1:0);
 const st=(X.keys.has('KeyD')||X.keys.has('ArrowRight')?1:0)-(X.keys.has('KeyA')||X.keys.has('ArrowLeft')?1:0);
 // (hacia dónde mira el cuerpo: hacia la cámara; de costado o en diagonal gira como mucho 45° hacia donde va, y para atrás
 // camina de espaldas sin darse vuelta)
 {const cam=Math.atan2(f.x,f.z),rel=Math.atan2(st,fw);X.player.face=fw<0?cam:cam-Math.max(-Math.PI/4,Math.min(Math.PI/4,rel));}
 // EL ARRANQUE Y LA FRENADA (2026-11-19): antes la velocidad era todo o nada —de quieto a 5,2 m/s en un cuadro, y al
 // soltar la tecla, clavado—. Ahora la velocidad va hacia la que piden las teclas (INERCIA: llega al 95 % en ~0,2 s
 // al arrancar y frena un poco más rápido), así que arrancar, frenar y cambiar de rumbo se ven como un movimiento. Con
 // «menos movimiento» pedido en el sistema, queda como antes.
 const want=f.multiplyScalar(fw).add(r.multiplyScalar(st)),pide=want.lengthSq()>0,corre=X.keys.has('ShiftLeft')||X.keys.has('ShiftRight');
 if(pide)want.normalize().multiplyScalar(corre?X.RUN:X.WALK);
 X.pasoMira(pide);
 {const k=X.SIN_ANIMAR?1:1-Math.exp(-dt*(pide?X.INERCIA.arranca:X.INERCIA.frena));X.player.vx=(X.player.vx||0)+(want.x-(X.player.vx||0))*k;X.player.vz=(X.player.vz||0)+(want.z-(X.player.vz||0))*k;}
 const rapidez=Math.hypot(X.player.vx,X.player.vz),moving=rapidez>.35;if(!pide&&!moving)X.player.vx=X.player.vz=0;
 X.player.rapidez=moving?rapidez:0;
 if(moving){
  X.player.dir=Math.atan2(X.player.vx,X.player.vz);X.player.run=rapidez>(X.WALK+X.RUN)/2;// (corre desde la mitad del camino entre las dos: el muñeco no cambia de paso con cada cuadro)
  const x0=X.player.x,z0=X.player.z;X.caminar(X.player.vx*dt,X.player.vz*dt);
  // (contra una pared la velocidad se pierde: si no, al despegarse saldría disparado)
  {const hecho=Math.hypot(X.player.x-x0,X.player.z-z0)/(rapidez*dt||1);if(hecho<.5){X.player.vx*=hecho+.5;X.player.vz*=hecho+.5;}}
  if(X.player.ground)X.player.bob+=dt*(X.player.run?11:8)*Math.min(1,rapidez/(X.player.run?X.RUN:X.WALK));
 }
 // Un vehículo que lo alcanza lo empuja hacia afuera (sin meterlo en una pared: las de la ciudad, las casas y los barrios).
 const out=X.traffic.pushOut(X.player.x,X.player.z,X.RADIUS,X.player.feet);/* (por debajo de su techo: parado encima, no) */if((out.x!==X.player.x||out.z!==X.player.z)&&!X.enPared(out.x,out.z)){X.player.x=out.x;X.player.z=out.z;}
 const g0=X.groundHere(X.player.x,X.player.z,X.player.feet),techoV=X.traffic?.sobre?.(X.player.x,X.player.z,X.player.feet),g=techoV&&techoV.y>g0?techoV.y:g0;/* (el techo de un vehículo, si está encima de él) */
 // (en el aire: al saltar o al salir de un borde —antes seguía «en el suelo» mientras caía—)
 if(X.player.ground&&X.player.feet>g+.12)X.player.ground=false;
 if(X.keys.has('Space')&&X.player.ground){X.player.vy=X.JUMP;X.player.ground=false;}
 X.player.vy=Math.max(X.player.vy-X.GRAVITY*dt,-ATERRIZAJE.caida);X.player.feet+=X.player.vy*dt;// (con tope: la caída del dron se ve)
 let landed=0;if(X.player.feet<=g&&!X.player.ground){landed=Math.min(1,-X.player.vy/9);
  }
 if(X.player.feet<=g){X.player.feet=X.player.ground&&g>X.player.feet?X.player.feet+(g-X.player.feet)*Math.min(1,dt*18):g;X.player.feet=Math.max(X.player.feet,g-.0001);X.player.vy=0;X.player.ground=true;}
 X.guardarEncima(techoV&&techoV.y>g0?techoV:null);
 X.OCULTO_.fadeTo=1;X.fadeAvatar(1);X.fps.step(dt,moving,landed);
 X.actualizarVisibles();
 X.followCamera();
}
// Sólo dibujar lo que se ve (2026-10-16, engine/visibles.js): adentro de un edificio, de las fachadas de la ciudad sólo
// los lotes que se pueden ver desde ese piso por sus aberturas; en la escalera, entre dos pisos, lo de los dos; afuera,
// todo (y three.js descarta por cámara cada lote). Se recalcula sólo al cambiar de lote o de piso.
let visKey='';
// (al dejar la calle —adentro, el dron, la oclusión apagada—, lo de afuera de la grilla vuelve a dibujarse entero)
const soltarFuera=()=>{X.viviendas?.setVisiblesFuera?.(null);X.casas?.setVisiblesFuera?.(null);X.island?.setVisiblesFuera?.(null);};
const oclusion={on:new URLSearchParams(location.search).get('oclusion')!=='0',x:0,z:0,y:0,yaw:0,lotes:0,ms:0,veces:0};const _eC=new THREE.Euler();
// (EL DRON —2026-11-24, Miguel: «con el dron»—: el mismo cálculo desde la cámara del dron; picada, mira alrededor —engine/visibles.js
// margenPicada—; se recalcula al correrse una distancia que crece con la altura —desde arriba, un metro no cambia nada— o al girar o
// inclinarse 8°)
 return {_eC,oclusion,soltarFuera,step,get visKey(){return visKey;},set visKey(v){visKey=v;}};}
