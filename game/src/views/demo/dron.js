// EL DRON Y EL MINIMAPA, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearDron(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {ISLAND_MARGIN,CLIFF} from '../../lib/island3d.js';
import {plantasConNiebla} from '../../lib/nature3d.js';
import {detallePorPantalla} from '../../lib/niebla-detalle.js';
import {CELL} from '../../lib/world3d.js';

export function crearDron(X){
function droneStep(dt){
 const f=new THREE.Vector3();X.camera.getWorldDirection(f);const flat=new THREE.Vector3(f.x,0,f.z).normalize(),r=new THREE.Vector3(-flat.z,0,flat.x);
 const fw=(X.keys.has('KeyW')||X.keys.has('ArrowUp')?1:0)-(X.keys.has('KeyS')||X.keys.has('ArrowDown')?1:0);
 const st=(X.keys.has('KeyD')||X.keys.has('ArrowRight')?1:0)-(X.keys.has('KeyA')||X.keys.has('ArrowLeft')?1:0);
 const up=(X.keys.has('Space')||X.keys.has('KeyE')?1:0)-(X.keys.has('KeyC')||X.keys.has('KeyQ')?1:0);
 // Adelante es hacia donde mira (si mira abajo, baja); Espacio/E sube y C/Q baja; Shift acelera.
 const move=f.multiplyScalar(fw).add(r.multiplyScalar(st)).add(new THREE.Vector3(0,up,0));
 // (el despegue: sube solo hasta 28 m sobre donde arrancó, salvo que se pida subir o bajar)
 if(despegue!=null){if(up||Math.abs(despegue-X.dronePos.y)<.3)despegue=null;else X.dronePos.y+=(despegue-X.dronePos.y)*Math.min(1,dt*2.5);}
 // (2026-11-22, Miguel: «en el modo volar déjame atravesar las paredes para inspeccionar y decirte qué veo mal»: el dron pasa
 // por paredes, techos y pisos; sólo no se mete en el terreno. Antes no entraba a los edificios: resbalaba por la fachada)
 if(move.lengthSq()>0){move.normalize().multiplyScalar((X.keys.has('ShiftLeft')||X.keys.has('ShiftRight')?X.DRONE_FAST:X.DRONE_SPEED)*dt);
  X.dronePos.x+=move.x;X.dronePos.y+=move.y;X.dronePos.z+=move.z;}
 const sz=X.world.size,M=ISLAND_MARGIN;X.dronePos.x=Math.max(-M,Math.min(sz.w+M,X.dronePos.x));X.dronePos.z=Math.max(-M,Math.min(sz.h+M,X.dronePos.z));
 // Sobre la isla no se mete en el suelo ni en la montaña; por debajo del borde vuela libre (para ver la roca que cuelga).
 if(X.dronePos.y>CLIFF)X.dronePos.y=Math.max(X.dronePos.y,X.island.height(X.dronePos.x,X.dronePos.z)+.3);// (no por dentro del terreno; los edificios sí se atraviesan)
 // Cuanto más alto, más lejos se ve: la niebla se corre con la altura.
 {const n=X.night.value,sz=X.world.size,away=Math.hypot(X.dronePos.x-sz.w/2,X.dronePos.z-sz.h/2,X.dronePos.y);X.scene.fog.near=(n?120:220)+away*.5;X.scene.fog.far=(n?700:1000)+away*.6;plantasConNiebla(X.scene.fog.near,X.scene.fog.far);/* (los pasos de detalle siguen a la niebla del dron: niebla-detalle.js) */}X.dronePos.y=Math.max(X.DRONE_MIN,Math.min(X.DRONE_MAX,X.dronePos.y));
 X.camera.position.set(X.dronePos.x,X.dronePos.y,X.dronePos.z);
 // El jugador sigue en la calle: si un vehículo lo alcanza, igual lo corre.
 const out=X.traffic.pushOut(X.player.x,X.player.z,X.RADIUS);if((out.x!==X.player.x||out.z!==X.player.z)&&!X.enPared(out.x,out.z)){X.player.x=out.x;X.player.z=out.z;}
 // El marcador sobre el jugador crece con la altura, para que se vea desde lejos.
 const k=Math.max(1,(X.dronePos.y-X.player.feet)/22);X.marker.visible=true;X.marker.scale.setScalar(k);X.marker.position.set(X.player.x,X.player.feet+2.6*k+Math.sin(performance.now()/300)*.25*k,X.player.z);
 X.followCamera();
}
// El dron es sólo para mirar el mundo (Miguel, 2026-10-17): despega desde la cámara y sube 28 m de a poco; al soltarlo,
// la cámara vuelve al jugador, que sigue donde estaba. Ya no se baja donde está el dron: moverse con el dron no es una
// dinámica del juego. Desde el 2026-10-18 no es del juego: sólo el laboratorio (?lab=1, la tecla V y su botón) y las
// pruebas que miden la ciudad desde arriba (validar-3d). Tampoco entra a los edificios ni a
// las casas (dronAdentro). La regla del aterrizaje (aterrizaje.js) queda en el motor, sin uso en el 3D.
let zonaAterrizaje=null,despegue=null;
const CASA_ALTO=7;// m: las casas armadas como modelo (casas3d) no dicen su alto; el dron pasa por encima de eso
// (adentro de algo: un edificio, un barrio, una casa, o contra un muro —lo usa el dron para no meterse—)
const insideAny=(x,z,y)=>!!(X.world.dentro?.(x,z,y)||X.barrios.dentro(x,z,y)||X.viviendas.dentro(x,z,y)||X.world.collide(x,z,.05,false,y-1.2));
const dronAdentro=(x,z,y)=>insideAny(x,z,y)||X.world.collide(x,z,.4,false,y-1.2)||(X.casas.collide(x,z,.4)&&y<X.island.ground(x,z)+CASA_ALTO);
function toggleDrone(){
 if(X.acciones?.activa||X.BUS_.aBordo)return;// (sentado o acostado —o en un bus— no se despega: primero hay que levantarse)
 X.drone.value=!X.drone.value;
 // (en el dron, el detalle de las plantas por su tamaño en la pantalla —niebla-detalle.js PANTALLA—; a pie, por la niebla)
 detallePorPantalla(X.drone.value?{alto:X.renderer?.domElement?.clientHeight||720,fov:X.camera.fov}:null);X.lejosPlantas=0;
 if(X.drone.value){Object.assign(X.dronePos,{x:X.camera.position.x,y:X.camera.position.y,z:X.camera.position.z});despegue=X.camera.position.y+28;X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');X.euler.x=-.6;X.camera.quaternion.setFromEuler(X.euler);
  // (despegando desde adentro de un edificio, se queda adentro —para inspeccionarlo—: sin el despegue de 28 m ni la mirada hacia abajo)
  if(dronAdentro(X.dronePos.x,X.dronePos.z,X.dronePos.y)){despegue=null;X.euler.x=0;X.camera.quaternion.setFromEuler(X.euler);}
  // (y mientras vuela se arma también lo de adentro de las viviendas cerradas: se ve lo que hay para inspeccionar)
  X.world.setCerrados?.(null);X.world.refrescarInteriores?.();}
 else{X.marker.visible=false;despegue=null;X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');X.euler.x=0;X.camera.quaternion.setFromEuler(X.euler);
  if(X.cerradoAlPasear){X.world.setCerrados?.(X.cerradoAlPasear);X.world.refrescarInteriores?.();}}
 X.lightClock=0;X.applyLight();
}

function drawMini(){
 const c=X.mini.value;if(!c||!X.baseMap||!X.showMap.value)return;
 const B=X.plan.isla.bounds,Wp=(B.x1-B.x0)*X.MAP_CELL,Hp=(B.y1-B.y0)*X.MAP_CELL;
 if(c.width!==X.baseMap.width){c.width=X.baseMap.width;c.height=X.baseMap.height;c.style.width=`${Wp}px`;c.style.height=`${Hp}px`;}
 const g=c.getContext('2d'),dpr=X.baseMap.width/Wp;g.setTransform(1,0,0,1,0,0);g.drawImage(X.baseMap,0,0);g.setTransform(dpr,0,0,dpr,-X.mapOff.x*X.MAP_CELL*dpr,-X.mapOff.y*X.MAP_CELL*dpr);
 for(const v of X.traffic.positions()){g.save();g.translate(v.x/CELL*X.MAP_CELL,v.z/CELL*X.MAP_CELL);g.rotate(-v.yaw);g.fillStyle=v.type==='taxi'?'#f6c90e':v.type==='bus'?'#3d6f8f':v.type==='cop'?'#e8eef5':'#343c42';g.fillRect(-v.wid/CELL*X.MAP_CELL/2-.4,-v.len/CELL*X.MAP_CELL/2,v.wid/CELL*X.MAP_CELL+.8,v.len/CELL*X.MAP_CELL);g.restore();}
 g.fillStyle='#d9c7a0';g.strokeStyle='rgba(52,60,66,.8)';g.lineWidth=.8;
 for(const c of X.crowd.positions()){g.beginPath();g.arc(c.x/CELL*X.MAP_CELL,c.z/CELL*X.MAP_CELL,1.8,0,7);g.fill();g.stroke();}
 if(X.drone.value){g.fillStyle='#e3907c';g.strokeStyle='#343c42';g.lineWidth=1.2;g.beginPath();g.arc(X.player.x/CELL*X.MAP_CELL,X.player.z/CELL*X.MAP_CELL,3,0,7);g.fill();g.stroke();}
 const px=X.camera.position.x/CELL*X.MAP_CELL,py=X.camera.position.z/CELL*X.MAP_CELL;X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');const a=X.euler.y;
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

 return {droneStep,drawMini,toggleDrone,get despegue(){return despegue;},set despegue(v){despegue=v;},get zonaAterrizaje(){return zonaAterrizaje;}};}
