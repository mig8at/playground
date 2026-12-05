// LOS OTROS JUGADORES (2026-11-29, Miguel: «cada jugador tiene su ciudad y sus personajes en local; del otro tenemos su punto, y sólo se
// muestra cuando aparece»). crearPresencia(X): X es lo que la vista le presta. Cada PRESENCIA.cada segundos manda mi punto —dónde estoy, hacia
// dónde miro, si camino— y recibe los de los demás de esta ciudad (servidor/pintura.mjs presencia); entre un punto y el siguiente se lleva
// a cada uno suave (PRESENCIA.suave) y camina o se queda quieto según venga. El que deja de mandar su punto se va. Sin servidor, o con la
// base sin contestar, no hay nadie y nada falla.
// TODOS EN UNA MALLA (2026-12-05, Miguel: «dale, comitea», sobre el plan revisado con Neon —mejoras-3d/cubo.md—): cada jugador es un cubo de
// 12 triángulos (lib/cubo3d.js) y TODOS van en un solo InstancedMesh con un atlas compartido —una DataTexture de ATLAS.lado px, con un
// lugar de CUBO.ancho × CUBO.alto por jugador—: 1 llamada de dibujo (más la sombra) para todos, en vez de 9 por jugador. El material es el
// Lambert de siempre con dos agregados en su sombreador: cada instancia lee su lugar del atlas (aSlot) y de lejos se funde al color base
// (aBase), sin el titileo de los píxeles. La oclusión (views/demo/oculto.js) marca p.oculto; acá se ponen al principio sólo los que se
// ven y mesh.count dice cuántos son —uno oculto no le cuesta nada a la tarjeta—. El nombre, un cartel por jugador, sólo de cerca
// (PRESENCIA.cartelCerca m, los PRESENCIA.carteles más cercanos): de lejos son cientos de carteles tapando la obra.
import * as THREE from 'three';
import {CUBO,geoCubo6,pixelesDeFabrica,colorDe,faseCubo,meceDe} from '../../lib/cubo3d.js';
import {accionMural} from '../../lib/pinturaGuardada.js';
export const PRESENCIA={cada:.25,suave:8,salto:12,nombreAlto:1.55,cartelCerca:18,carteles:24,capacidad:512,lejos:[28,48]};
// el atlas: ATLAS.lado px de lado; caben ATLAS.columnas × ATLAS.filas jugadores
export const ATLAS={lado:1024};ATLAS.columnas=Math.floor(ATLAS.lado/CUBO.ancho);ATLAS.filas=Math.floor(ATLAS.lado/CUBO.alto);ATLAS.lugares=ATLAS.columnas*ATLAS.filas;

export function crearPresencia(X){
 const group=new THREE.Group();group.name='jugadores';const people=[],porNombre=new Map();let reloj=0,pidiendo=false,hay=0,enviados=0,pausa=false;
 // EL ATLAS Y LA MALLA
 const datos=new Uint8Array(ATLAS.lado*ATLAS.lado*4),atlas=new THREE.DataTexture(datos,ATLAS.lado,ATLAS.lado,THREE.RGBAFormat);
 atlas.colorSpace=THREE.SRGBColorSpace;atlas.magFilter=atlas.minFilter=THREE.NearestFilter;atlas.generateMipmaps=false;atlas.needsUpdate=true;
 const libres=[...Array(ATLAS.lugares).keys()].reverse(),N=PRESENCIA.capacidad;
 const aSlot=new THREE.InstancedBufferAttribute(new Float32Array(N*2),2),aBase=new THREE.InstancedBufferAttribute(new Float32Array(N*3),3);
 const geo=geoCubo6().clone();geo.setAttribute('aSlot',aSlot);geo.setAttribute('aBase',aBase);
 const mat=new THREE.MeshLambertMaterial({map:atlas});
 mat.onBeforeCompile=sh=>{sh.uniforms.uLugar={value:new THREE.Vector2(CUBO.ancho/ATLAS.lado,CUBO.alto/ATLAS.lado)};sh.uniforms.uLejos={value:new THREE.Vector2(...PRESENCIA.lejos)};
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 aSlot;attribute vec3 aBase;uniform vec2 uLugar;varying vec3 vBase;varying float vDist;')
   .replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=aSlot+vMapUv*uLugar;vBase=aBase;')
   .replace('#include <project_vertex>','#include <project_vertex>\nvDist=-mvPosition.z;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec2 uLejos;varying vec3 vBase;varying float vDist;')
   .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vBase,smoothstep(uLejos.x,uLejos.y,vDist));');};
 mat.customProgramCacheKey=()=>'cubos-atlas';
 const mesh=new THREE.InstancedMesh(geo,mat,N);mesh.name='jugadores:cubos';mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(mesh);
 // (escribir los píxeles de un jugador en su lugar del atlas)
 const lugarDe=k=>({x:(k%ATLAS.columnas)*CUBO.ancho,y:Math.floor(k/ATLAS.columnas)*CUBO.alto});
 function escribe(k,px){const {x,y}=lugarDe(k);for(let f=0;f<CUBO.alto;f++)datos.set(px.subarray(f*CUBO.ancho*4,(f+1)*CUBO.ancho*4),((y+f)*ATLAS.lado+x)*4);atlas.needsUpdate=true;}
 // (el nombre: un cartel chico que mira siempre a la cámara)
 function cartel(texto){const cv=document.createElement('canvas'),g=cv.getContext('2d');g.font='600 28px system-ui';const w=Math.ceil(g.measureText(texto).width)+24;cv.width=w;cv.height=44;g.font='600 28px system-ui';
  g.fillStyle='rgba(20,24,28,.78)';g.beginPath();g.roundRect(0,0,w,44,12);g.fill();g.fillStyle='#c9ffe3';g.textBaseline='middle';g.fillText(texto,12,23);
  const tx=new THREE.CanvasTexture(cv);tx.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tx,depthWrite:false,transparent:true}));s.scale.set(w/44*.32,.32,1);s.userData.cartel=true;s.visible=false;group.add(s);return s;}
 function nuevo(u,q){const k=libres.pop();if(k==null)return null;/* (el atlas lleno: ATLAS.lugares jugadores a la vez) */
  escribe(k,pixelesDeFabrica(u));const p={u,lugar:k,base:colorDe(u),cartel:cartel(u),x:q.x,y:q.y,z:q.z,yaw:q.yaw,tx:q.x,ty:q.y,tz:q.z,tyaw:q.yaw,anda:!!q.anda,fase:0,oculto:false};
  people.push(p);porNombre.set(u,p);return p;}
 function quitar(p){const i=people.indexOf(p);if(i>=0)people.splice(i,1);porNombre.delete(p.u);libres.push(p.lugar);group.remove(p.cartel);p.cartel.material.map?.dispose();p.cartel.material.dispose();}
 function recibir(otros){const vistos=new Set();for(const q of otros||[]){vistos.add(q.u);const p=porNombre.get(q.u)||nuevo(q.u,q);if(!p)continue;p.tx=q.x;p.ty=q.y;p.tz=q.z;p.tyaw=q.yaw;p.anda=!!q.anda;
   /* (un salto largo —entró a un edificio, apareció en otra parte—: derecho allá, sin deslizarse) */if(Math.hypot(p.tx-p.x,p.tz-p.z)>PRESENCIA.salto||Math.abs(p.ty-p.y)>4){p.x=p.tx;p.y=p.ty;p.z=p.tz;}}
  for(const p of [...people])if(!vistos.has(p.u))quitar(p);}
 // (cada cuadro: mandar y pedir a su ritmo, llevar a cada uno hacia su punto y armar la malla con los que se ven)
 const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_p=new THREE.Vector3(),_s=new THREE.Vector3(1,1,1),_y=new THREE.Vector3(0,1,0);
 function update(dt){if(!pausa&&(reloj-=dt)<=0&&!pidiendo&&X.world&&X.player){reloj=PRESENCIA.cada;pidiendo=true;const pl=X.player,W=X.world;
   accionMural(X.seed.value,X.team.value,X.yo,{accion:'presencia',x:pl.x,y:pl.feet||0,z:pl.z,yaw:X.yawDe(),anda:X.andando()?1:0}).then(r=>{if(X.world!==W||pausa)return;if(r?.ok){enviados++;hay=r.hay||0;recibir(r.otros);}else recibir([]);}).finally(()=>{pidiendo=false;});}
  const k=1-Math.exp(-PRESENCIA.suave*dt),cam=X.camera?.position,cerca=[];let n=0;
  for(const p of people){const dx=p.tx-p.x,dz=p.tz-p.z,d=Math.hypot(dx,dz);p.x+=dx*k;p.z+=dz*k;p.y+=(p.ty-p.y)*k;let dy=p.tyaw-p.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));p.yaw+=dy*k;
   if(p.oculto||n>=N){p.cartel.visible=false;continue;}
   const a=faseCubo(p,p.anda||d>.25,dt),yc=p.y+CUBO.piso+CUBO.lado/2+meceDe(p.fase,a);
   _p.set(p.x,yc,p.z);_q.setFromAxisAngle(_y,p.yaw);_m.compose(_p,_q,_s);mesh.setMatrixAt(n,_m);
   const l=lugarDe(p.lugar);aSlot.setXY(n,l.x/ATLAS.lado,l.y/ATLAS.lado);aBase.setXYZ(n,p.base.r,p.base.g,p.base.b);p.indice=n;n++;
   const dc=cam?Math.hypot(cam.x-p.x,cam.z-p.z):0;if(dc<=PRESENCIA.cartelCerca)cerca.push([dc,p]);else p.cartel.visible=false;}
  mesh.count=n;mesh.instanceMatrix.needsUpdate=true;aSlot.needsUpdate=true;aBase.needsUpdate=true;
  cerca.sort((a,b)=>a[0]-b[0]);cerca.forEach(([,p],i)=>{const s=p.cartel;s.visible=i<PRESENCIA.carteles;if(s.visible)s.position.set(p.x,p.y+PRESENCIA.nombreAlto,p.z);});}
 function dispose(){for(const p of [...people])quitar(p);group.parent?.remove(group);geo.dispose();mat.dispose();atlas.dispose();}
 // (para las pruebas y las capturas: pintar el lugar de un jugador con otros píxeles, y frenar la red para inyectar una multitud)
 const pintar=(u,px)=>{const p=porNombre.get(u);if(!p)return false;escribe(p.lugar,px);return true;};
 return {group,people,update,dispose,recibir,pintar,mesh,atlas,get hay(){return hay;},get enviados(){return enviados;},get pausa(){return pausa;},set pausa(v){pausa=!!v;},PRESENCIA,ATLAS};}
