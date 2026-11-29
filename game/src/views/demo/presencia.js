// LOS OTROS JUGADORES (2026-11-29, Miguel: «cada jugador tiene su ciudad y sus personajes en local; del otro tenemos su punto, y sólo se
// muestra cuando aparece»). crearPresencia(X): X es lo que la vista le presta. Cada PRESENCIA.cada segundos manda mi punto —dónde estoy, hacia
// dónde miro, si camino— y recibe los de los demás de esta ciudad (servidor/pintura.mjs presencia). A cada jugador que llega se le arma un
// personaje de los de acá —elegido por su nombre: el mismo jugador, la misma figura— con su nombre encima; entre un punto y el siguiente se
// lo lleva suave (PRESENCIA.suave) y camina o se queda quieto según venga. `people` tiene la forma de la gente de la calle —{body, char, x, z}—:
// la oclusión (views/demo/oculto.js) los esconde igual —fuera de la escena y sin animar— y los vuelve a poner cuando se ven. El que deja de
// mandar su punto se va. Sin servidor, o con la base sin contestar, no hay nadie y nada falla.
import * as THREE from 'three';
import {makeCharacter,moveCharacter} from '../../lib/characters3d.js';
import {accionMural} from '../../lib/pinturaGuardada.js';
export const PRESENCIA={cada:.25,suave:8,salto:12,nombreAlto:2.05};
export function crearPresencia(X){
 const group=new THREE.Group();group.name='jugadores';const people=[],porNombre=new Map();let reloj=0,pidiendo=false,hay=0,enviados=0;
 const semilla=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return ()=>(h=Math.imul(h^(h>>>15),2246822507)>>>0,(h>>>8)/16777216);};
 // (el nombre: un cartel chico que mira siempre a la cámara)
 function cartel(texto){const cv=document.createElement('canvas'),g=cv.getContext('2d');g.font='600 28px system-ui';const w=Math.ceil(g.measureText(texto).width)+24;cv.width=w;cv.height=44;g.font='600 28px system-ui';
  g.fillStyle='rgba(20,24,28,.78)';g.beginPath();g.roundRect(0,0,w,44,12);g.fill();g.fillStyle='#c9ffe3';g.textBaseline='middle';g.fillText(texto,12,23);
  const tx=new THREE.CanvasTexture(cv);tx.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tx,depthWrite:false,transparent:true}));s.scale.set(w/44*.32,.32,1);s.position.y=PRESENCIA.nombreAlto;s.userData.cartel=true;return s;}
 function nuevo(u,q){const T=X.characters||[];if(!T.length)return null;const r=semilla(u),c=makeCharacter(T[Math.floor(r()*T.length)],r),body=c.holder;body.add(cartel(u));body.position.set(q.x,q.y,q.z);body.rotation.y=q.yaw;group.add(body);
  const p={u,body,char:c,x:q.x,y:q.y,z:q.z,yaw:q.yaw,tx:q.x,ty:q.y,tz:q.z,tyaw:q.yaw,anda:!!q.anda};people.push(p);porNombre.set(u,p);return p;}
 function quitar(p){const i=people.indexOf(p);if(i>=0)people.splice(i,1);porNombre.delete(p.u);p.body.parent?.remove(p.body);p.body.traverse(o=>{if(o.userData?.cartel){o.material.map?.dispose();o.material.dispose();}});}
 function recibir(otros){const vistos=new Set();for(const q of otros||[]){vistos.add(q.u);const p=porNombre.get(q.u)||nuevo(q.u,q);if(!p)continue;p.tx=q.x;p.ty=q.y;p.tz=q.z;p.tyaw=q.yaw;p.anda=!!q.anda;
   /* (un salto largo —entró a un edificio, apareció en otra parte—: derecho allá, sin deslizarse) */if(Math.hypot(p.tx-p.x,p.tz-p.z)>PRESENCIA.salto||Math.abs(p.ty-p.y)>4){p.x=p.tx;p.y=p.ty;p.z=p.tz;}}
  for(const p of [...people])if(!vistos.has(p.u))quitar(p);}
 // (cada cuadro: mandar y pedir a su ritmo, y llevar a cada uno hacia su punto)
 function update(dt){if((reloj-=dt)<=0&&!pidiendo&&X.world&&X.player){reloj=PRESENCIA.cada;pidiendo=true;const pl=X.player,W=X.world;
   accionMural(X.seed.value,X.team.value,X.yo,{accion:'presencia',x:pl.x,y:pl.feet||0,z:pl.z,yaw:X.yawDe(),anda:X.andando()?1:0}).then(r=>{if(X.world!==W)return;if(r?.ok){enviados++;hay=r.hay||0;recibir(r.otros);}else recibir([]);}).finally(()=>{pidiendo=false;});}
  const k=1-Math.exp(-PRESENCIA.suave*dt);for(const p of people){const dx=p.tx-p.x,dz=p.tz-p.z,d=Math.hypot(dx,dz);p.x+=dx*k;p.z+=dz*k;p.y+=(p.ty-p.y)*k;let dy=p.tyaw-p.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));p.yaw+=dy*k;
   if(p.body.parent){p.body.position.set(p.x,p.y,p.z);p.body.rotation.y=p.yaw;}moveCharacter(p.char,p.anda||d>.25?'walk':'idle',Math.max(1.2,d*PRESENCIA.suave),dt);}}
 function dispose(){for(const p of [...people])quitar(p);group.parent?.remove(group);}
 return {group,people,update,dispose,recibir,get hay(){return hay;},get enviados(){return enviados;},PRESENCIA};}
