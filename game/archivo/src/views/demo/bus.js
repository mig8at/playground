// EL BUS A BORDO, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearBus(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {libres,enMundo,ojo} from '../../engine/cabina.js';
import {EYE} from '../../lib/world3d.js';

export function crearBus(X){
// SUBIRSE A UN BUS (2026-11-26, Miguel: «alguien puede subirse a un bus y, si hay un asiento libre, va a poder ver desde el asiento, por la
// ventana»): los buses son públicos —los carros, privados—. Parado junto a uno que va despacio o está quieto, E: queda sentado en el asiento
// libre más cercano (engine/cabina.js: su cabina, sus asientos, los ojos de quien va sentado), la cámara va con el bus y gira con él, y se
// mira con el ratón. R pasa al asiento libre siguiente; E baja, del lado de la puerta —la derecha—, cuando el bus frena. No se camina adentro.
const BUS={alcance:1.6,lento:2.2};let aBordo=null;
// (la línea de un bus y cuánto le falta para su próximo paradero —engine/lineas.js—, para saber adónde va)
const lineaDe=v=>v.linea&&X.traffic.lineas?.[v.linea.k]?` de la línea ${X.traffic.lineas[v.linea.k].nombre}`:'';
function proximoParadero(v){if(!v.linea||!X.traffic.lineas?.[v.linea.k])return '';const L=X.traffic.lineas[v.linea.k],P=X.traffic.paraderos[L.paraderos[v.linea.j]];if(!P)return '';
 return ` · línea ${L.nombre}, `+(v.enParada?'en el paradero':`próximo paradero a ${Math.max(5,Math.round(Math.hypot(P.x-v.x,P.z-v.z)/5)*5)} m`);}
function busCerca(){if(X.drone.value||aBordo||!X.traffic)return null;let mejor=null,dm=BUS.alcance;for(const v of X.traffic.vehicles){if(v.type!=='bus'||v._enP||v.speed>BUS.lento||Math.abs(X.player.feet-(v.y||0))>1.2)continue;
  const s=Math.sin(v.yaw),c=Math.cos(v.yaw),rx=X.player.x-v.x,rz=X.player.z-v.z,d=Math.hypot(Math.max(0,Math.abs(rx*c-rz*s)-v.wid/2),Math.max(0,Math.abs(rx*s+rz*c)-v.len/2));if(d<dm&&libres(v.type,v.pasajeros).length){dm=d;mejor=v;}}return mejor?{v:mejor,d:dm}:null;}
function subirBus(v,id=null){const L=libres(v.type,v.pasajeros);if(!L.length||aBordo)return false;let a=id!=null?L.find(q=>q.id===id):null;
 if(!a){let dm=1e9;for(const q of L){const p=enMundo(v,q),d=Math.hypot(p.x-X.player.x,p.z-X.player.z)-(q.ventana?.6:0);if(d<dm){dm=d;a=q;}}}// (el más cercano; de ventana, con ventaja)
 (v.pasajeros||(v.pasajeros=new Set())).add(a.id);aBordo={v,a,yaw:v.yaw};seguirBus();return true;}
function cambiarAsiento(){if(!aBordo)return;const {v,a}=aBordo,L=libres(v.type,v.pasajeros);if(!L.length)return;const n=L.find(q=>q.id>a.id)||L[0];v.pasajeros.delete(a.id);v.pasajeros.add(n.id);aBordo.a=n;seguirBus();}
function bajarBus(fuerza=false){if(!aBordo)return false;const {v,a}=aBordo;if(v.speed>BUS.lento&&!fuerza)return false;v.pasajeros.delete(a.id);aBordo=null;
 const p=enMundo(v,{x:-(v.wid/2+.9),y:0,z:Math.max(-v.len/2+.6,Math.min(v.len/2-.6,a.z))});X.player.x=p.x;X.player.z=p.z;X.player.feet=(v.y||0)+.25;X.player.vy=0;X.accionReloj=0;return true;}
// (cada cuadro, después de mover el tráfico: el jugador y la cámara, en los ojos del asiento; la vista gira lo que giró el bus)
function seguirBus(){if(!aBordo)return;const {v,a}=aBordo,p=enMundo(v,ojo(a));X.player.x=p.x;X.player.z=p.z;X.player.feet=p.y-EYE;let dy=v.yaw-aBordo.yaw;dy-=Math.round(dy/(2*Math.PI))*2*Math.PI;aBordo.yaw=v.yaw;
 if(dy){X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');X.euler.y+=dy;X.camera.quaternion.setFromEuler(X.euler);}X.camera.position.set(p.x,p.y,p.z);}
 return {BUS,proximoParadero,seguirBus,busCerca,lineaDe,bajarBus,cambiarAsiento,subirBus,get aBordo(){return aBordo;}};}
