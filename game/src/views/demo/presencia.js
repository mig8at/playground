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
import {CUBO,geoCubo6,pixelesDeFabrica,pixelesDeDiseno,colorDe,colorBaseCubo,faseCubo,meceDe} from '../../lib/cubo3d.js';
import {accionMural,sesionGuardada} from '../../lib/pinturaGuardada.js';
import {etiquetar} from '../../lib/capas3d.js';
import {leerPresencia} from '../../engine/presencia-bin.js';
// LA CONEXIÓN PERMANENTE (2026-12-07, Miguel: «dale, mídelo» —servidor/presencia-ws.mjs—): la presencia va por un WebSocket a /api/presencia.
// El servidor manda los cercanos cada PRESENCIA.cada s sin que se le pregunte; el juego manda su punto sólo si cambió —o cada PRESENCIA.siga
// s, para no vencer—. Mientras no abre, o si se cae, pregunta por HTTP como antes y reintenta cada PRESENCIA.reintento s.
// EN BINARIO (2026-12-08, engine/presencia-bin.js; servidor/pintura.mjs «en binario y sólo lo que cambió»): llegan números, no nombres —el
// nombre de un número se pide una vez, de a lotes, cada PRESENCIA.nombresCada s—; un mensaje COMPLETO trae a todos los cercanos (el que no
// vino se va, con la gracia de PRESENCIA.olvido) y uno PARCIAL sólo a los de cerca que se movieron (no quita a nadie).
export const PRESENCIA={nombresCada:.5,siga:2,reintento:5,olvido:1.5,cubosCada:1,cada:.25,suave:8,salto:12,nombreAlto:1.95,cartelCerca:18,carteles:24,capacidad:512,lejos:[14,26],lote:10,lugaresCada:.5,lugaresPorVez:8};
// LUGARES POR CERCANÍA (2026-12-05, caras de 64 px: en el atlas de 2048 caben 160 cubos, no 672): el lugar del atlas es de los ATLAS.lugares
// jugadores más cerca de la cámara —se reparte cada `lugaresCada` s, a lo sumo `lugaresPorVez` escrituras por vez—; el que no tiene lugar se
// dibuja entero de su color base, como ya se ve de lejos (lejos: a 14 m empieza a fundirse, a 26 m es sólo su color).
// el atlas: ATLAS.lado px de lado; caben ATLAS.columnas × ATLAS.filas jugadores
export const ATLAS={lado:2048};ATLAS.columnas=Math.floor(ATLAS.lado/CUBO.ancho);ATLAS.filas=Math.floor(ATLAS.lado/CUBO.alto);ATLAS.lugares=ATLAS.columnas*ATLAS.filas;

export function crearPresencia(X){
 const group=new THREE.Group();group.name='jugadores';/* (2026-12-07: los otros jugadores son gente —capas3d—; sin capa, validar-capas los contaba sueltos) */etiquetar(group,'gente');const people=[],porNombre=new Map();let reloj=0,pidiendo=false,hay=0,enviados=0,pausa=false;
 // (la conexión: ws, abierta y con el saludo contestado —lista—, de qué mundo es, lo último que mandé)
 let ws=null,lista=false,wsMundo=null,esperaWs=0,ultimo='',sigue=0,porWs=0,miId=null,relojNombres=0;const nombres=new Map(),faltan=new Set();/* (número → nombre, de esta conexión; los números sin nombre todavía) */
 // (EL DISEÑO DE CADA CUBO —2026-12-05, engine/cubo-diseno.js—: la presencia trae la versión de cada uno —v, 0 el de fábrica—; el diseño se pide
 // una sola vez, de a lotes, sólo de los que no lo tenemos o cambió, y se guarda acá: nombre → {v, d})
 const disenos=new Map(),pendientes=new Set();let relojCubos=0,pidiendoCubos=false,pedidosCubos=0;
 // EL ATLAS Y LA MALLA
 const datos=new Uint8Array(ATLAS.lado*ATLAS.lado*4),atlas=new THREE.DataTexture(datos,ATLAS.lado,ATLAS.lado,THREE.RGBAFormat);
 atlas.colorSpace=THREE.SRGBColorSpace;atlas.magFilter=atlas.minFilter=THREE.NearestFilter;atlas.generateMipmaps=false;atlas.needsUpdate=true;
 const libres=[...Array(ATLAS.lugares).keys()].reverse(),N=PRESENCIA.capacidad;let relojLugares=0;
 const aSlot=new THREE.InstancedBufferAttribute(new Float32Array(N*2),2),aBase=new THREE.InstancedBufferAttribute(new Float32Array(N*3),3);
 const geo=geoCubo6().clone();geo.setAttribute('aSlot',aSlot);geo.setAttribute('aBase',aBase);
 const mat=new THREE.MeshLambertMaterial({map:atlas});
 mat.onBeforeCompile=sh=>{sh.uniforms.uLugar={value:new THREE.Vector2(CUBO.ancho/ATLAS.lado,CUBO.alto/ATLAS.lado)};sh.uniforms.uLejos={value:new THREE.Vector2(...PRESENCIA.lejos)};
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 aSlot;attribute vec3 aBase;uniform vec2 uLugar;varying vec3 vBase;varying float vDist;varying float vSin;')
   .replace('#include <uv_vertex>','#include <uv_vertex>\nvSin=aSlot.x<0.?1.:0.;vMapUv=max(aSlot,vec2(0.))+vMapUv*uLugar;vBase=aBase;')
   .replace('#include <project_vertex>','#include <project_vertex>\nvDist=-mvPosition.z;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec2 uLejos;varying vec3 vBase;varying float vDist;varying float vSin;')
   .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vBase,max(vSin,smoothstep(uLejos.x,uLejos.y,vDist)));');};
 mat.customProgramCacheKey=()=>'cubos-atlas';
 const mesh=new THREE.InstancedMesh(geo,mat,N);mesh.name='jugadores:cubos';mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(mesh);
 // (escribir los píxeles de un jugador en su lugar del atlas)
 const lugarDe=k=>({x:(k%ATLAS.columnas)*CUBO.ancho,y:Math.floor(k/ATLAS.columnas)*CUBO.alto});
 // (2026-12-05: sólo se sube a la tarjeta el lugar que cambió —una fila de CUBO.ancho px por cada una de sus CUBO.alto filas, 96 KB con caras de 64 px—; marcar el
 // atlas entero subía 16 MB cada vez que llegaba un jugador. Lo avisó Neon)
 function escribe(k,px){if(k<0)return;const {x,y}=lugarDe(k);for(let f=0;f<CUBO.alto;f++){const i=((y+f)*ATLAS.lado+x)*4;datos.set(px.subarray(f*CUBO.ancho*4,(f+1)*CUBO.ancho*4),i);atlas.addUpdateRange(i,CUBO.ancho*4);}atlas.needsUpdate=true;}
 // (el nombre: un cartel chico que mira siempre a la cámara)
 function cartel(texto){const cv=document.createElement('canvas'),g=cv.getContext('2d');g.font='600 28px system-ui';const w=Math.ceil(g.measureText(texto).width)+24;cv.width=w;cv.height=44;g.font='600 28px system-ui';
  g.fillStyle='rgba(20,24,28,.78)';g.beginPath();g.roundRect(0,0,w,44,12);g.fill();g.fillStyle='#c9ffe3';g.textBaseline='middle';g.fillText(texto,12,23);
  const tx=new THREE.CanvasTexture(cv);tx.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tx,depthWrite:false,transparent:true}));s.scale.set(w/44*.32,.32,1);s.userData.cartel=true;s.visible=false;group.add(s);return s;}
 // (los píxeles de su cubo: su diseño, si ya lo tenemos en su versión, o el de fábrica; se escriben sólo si tiene lugar en el atlas)
 const pixelesDe=p=>{const d=p.v&&disenos.get(p.u)?.v===p.v?disenos.get(p.u).d:null;return d?pixelesDeDiseno(d,p.u):pixelesDeFabrica(p.u);};
 const ponCubo=(p,v)=>{p.v=v;const d=v?disenos.get(p.u)?.d:null;p.base=d?colorBaseCubo(d,p.u):colorDe(p.u);escribe(p.lugar,pixelesDe(p));};
 function nuevo(u,q){/* (sin lugar en el atlas: lo recibe al repartirlos, si está entre los más cerca) */
  const conocido=q.v&&disenos.get(u)?.v===q.v?disenos.get(u):null;const p={u,v:conocido?q.v:0,lugar:-1,base:conocido?colorBaseCubo(conocido.d,u):colorDe(u),cartel:cartel(u),x:q.x,y:q.y,z:q.z,yaw:q.yaw,tx:q.x,ty:q.y,tz:q.z,tyaw:q.yaw,anda:!!q.anda,fase:0,oculto:false};
  people.push(p);porNombre.set(u,p);return p;}
 function quitar(p){const i=people.indexOf(p);if(i>=0)people.splice(i,1);porNombre.delete(p.u);if(p.lugar>=0)libres.push(p.lugar);group.remove(p.cartel);p.cartel.material.map?.dispose();p.cartel.material.dispose();}
 function recibir(otros,parcial=false){const vistos=new Set(),ahora=performance.now();for(const q of otros||[]){vistos.add(q.u);const p=porNombre.get(q.u)||nuevo(q.u,q);if(!p)continue;p.visto=ahora;p.tx=q.x;p.ty=q.y;p.tz=q.z;p.tyaw=q.yaw;p.anda=!!q.anda;
   /* (su cubo cambió: el de fábrica, el que ya tenemos, o se pide) */{const v=q.v|0;if(v!==p.v){if(!v||disenos.get(p.u)?.v===v)ponCubo(p,v);else pendientes.add(p.u);}}
   /* (un salto largo —entró a un edificio, apareció en otra parte—: derecho allá, sin deslizarse) */if(Math.hypot(p.tx-p.x,p.tz-p.z)>PRESENCIA.salto||Math.abs(p.ty-p.y)>4){p.x=p.tx;p.y=p.ty;p.z=p.tz;}}
  /* (el que no vino: se quita —se fue de la ciudad, o salió de los cercanos—; si es lo segundo y está en el borde, entra y sale, así que se le da
   PRESENCIA.olvido s antes de quitarlo; una lista vacía a propósito —sin servidor, la base sin contestar— los quita a todos ya) */
  if(!parcial)for(const p of [...people])if(!vistos.has(p.u)&&(!vistos.size||ahora-(p.visto??0)>PRESENCIA.olvido*1000))quitar(p);}
 // (las filas del servidor —[u, x, y, z, yaw, anda, v], servidor/pintura.mjs presencia— en puntos, sin la mía: la respuesta es la misma para
 // toda mi celda)
 const dePuntos=r=>r.p?r.p.filter(f=>f[0]!==X.yo).map(([u,x,y,z,yaw,anda,v])=>({u,x,y,z,yaw,anda,v})):r.otros;
 // (abrir la conexión: el saludo lleva quién soy —con mi sesión, si el nombre tiene cuenta— y mi punto)
 const n2=v=>Math.round((+v||0)*100)/100,miPunto=()=>{const pl=X.player;return [n2(pl.x),n2(pl.feet||0),n2(pl.z),n2(X.yawDe()),X.andando()?1:0];};
 function conectar(){if(typeof WebSocket==='undefined'||typeof location==='undefined')return;const W=X.world;let s;
  try{s=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/presencia');}catch{esperaWs=PRESENCIA.reintento;return;}ws=s;wsMundo=W;lista=false;s.binaryType='arraybuffer';miId=null;nombres.clear();faltan.clear();
  s.onopen=()=>{if(ws!==s)return;const [x,y,z,yaw,anda]=miPunto(),ses=sesionGuardada();s.send(JSON.stringify({ciudad:`${X.seed.value}|${X.team.value}`,usuario:X.yo,token:ses?.usuario===X.yo?ses.token:null,x,y,z,yaw,anda}));};
  s.onmessage=e=>{if(ws!==s||X.world!==W||pausa)return;
   if(typeof e.data==='string'){/* (el saludo —mi número—, los nombres, o que no) */let r;try{r=JSON.parse(e.data);}catch{return;}
    if(r?.nombres){for(const [id,u] of Object.entries(r.nombres))nombres.set(+id,u);return;}
    if(r?.pintura){X.alPintar?.(r.pintura);return;}if(r?.baldosas){X.alBaldosas?.(r.baldosas,e.data.length);return;}/* (las baldosas que cambiaron: views/demo/baldosas.js aviso) *//* (lo que se pinta: views/demo/pintar.js aviso) */if(!r?.ok){recibir([]);return;}miId=r.id;lista=true;hay=r.hay||0;return;}
   const m=leerPresencia(e.data);if(!m)return;lista=true;porWs++;enviados++;hay=m.hay;const otros=[];let sinNombre=0;
   for(const f of m.filas){if(f.id===miId)continue;const u=nombres.get(f.id);if(u==null){faltan.add(f.id);sinNombre++;continue;}otros.push({u,x:f.x,y:f.y,z:f.z,yaw:f.yaw,anda:f.anda,v:f.v});}
   /* (un completo con números sin nombre todavía no quita a nadie: el que ya estaba puede ser uno de ellos) */recibir(otros,!m.completo||sinNombre>0);};
  s.onclose=s.onerror=()=>{if(ws!==s)return;ws=null;lista=false;esperaWs=PRESENCIA.reintento;};}
 const soltarWs=()=>{const s=ws;ws=null;lista=false;try{s?.close();}catch{}};
 // (cada cuadro: mandar y pedir a su ritmo, llevar a cada uno hacia su punto y armar la malla con los que se ven)
 const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_p=new THREE.Vector3(),_s=new THREE.Vector3(1,1,1),_y=new THREE.Vector3(0,1,0);
 function update(dt){if(ws&&(X.world!==wsMundo||!X.world))soltarWs();/* (otra ciudad: otra conexión) */
  if(!pausa&&X.world&&X.player&&!ws&&(esperaWs-=dt)<=0)conectar();
  if(!pausa&&lista&&ws?.readyState===1&&faltan.size&&(relojNombres-=dt)<=0){relojNombres=PRESENCIA.nombresCada;ws.send(JSON.stringify({nombres:[...faltan].slice(0,300)}));faltan.clear();}
  if(!pausa&&lista&&ws?.readyState===1){if((reloj-=dt)<=0){reloj=PRESENCIA.cada;const q=miPunto(),k=q.join(',');sigue-=PRESENCIA.cada;if(k!==ultimo||sigue<=0){ws.send(JSON.stringify(q));ultimo=k;sigue=PRESENCIA.siga;}}}
  else if(!pausa&&(reloj-=dt)<=0&&!pidiendo&&X.world&&X.player){reloj=PRESENCIA.cada;pidiendo=true;const pl=X.player,W=X.world;
   accionMural(X.seed.value,X.team.value,X.yo,{accion:'presencia',x:pl.x,y:pl.feet||0,z:pl.z,yaw:X.yawDe(),anda:X.andando()?1:0}).then(r=>{if(X.world!==W||pausa||lista)return;if(r?.ok){enviados++;hay=r.hay||0;recibir(dePuntos(r));}else recibir([]);}).finally(()=>{pidiendo=false;});}
  if(pendientes.size&&!pidiendoCubos&&(relojCubos-=dt)<=0&&X.world){relojCubos=PRESENCIA.cubosCada;pidiendoCubos=true;const us=[...pendientes].slice(0,PRESENCIA.lote);
   accionMural(X.seed.value,X.team.value,X.yo,{accion:'cubos',usuarios:us}).then(r=>{if(!r?.ok)return;pedidosCubos++;for(const u of us){pendientes.delete(u);const c=r.cubos?.[u];if(!c)continue;disenos.set(u,c);const p=porNombre.get(u);if(p)ponCubo(p,c.v);}}).finally(()=>{pidiendoCubos=false;});}
  const k=1-Math.exp(-PRESENCIA.suave*dt),cam=X.camera?.position,cerca=[];let n=0;
  if((relojLugares-=dt)<=0){relojLugares=PRESENCIA.lugaresCada;repartirLugares(cam);}
  for(const p of people){const dx=p.tx-p.x,dz=p.tz-p.z,d=Math.hypot(dx,dz);p.x+=dx*k;p.z+=dz*k;p.y+=(p.ty-p.y)*k;let dy=p.tyaw-p.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));p.yaw+=dy*k;
   if(p.oculto||n>=N){p.cartel.visible=false;continue;}
   const a=faseCubo(p,p.anda||d>.25,dt),yc=p.y+CUBO.piso+CUBO.altura/2+meceDe(p.fase,a);
   _p.set(p.x,yc,p.z);_q.setFromAxisAngle(_y,p.yaw);_m.compose(_p,_q,_s);mesh.setMatrixAt(n,_m);
   if(p.lugar<0)aSlot.setXY(n,-1,-1);else{const l=lugarDe(p.lugar);aSlot.setXY(n,l.x/ATLAS.lado,l.y/ATLAS.lado);}aBase.setXYZ(n,p.base.r,p.base.g,p.base.b);p.indice=n;n++;
   const dc=cam?Math.hypot(cam.x-p.x,cam.z-p.z):0;if(dc<=PRESENCIA.cartelCerca)cerca.push([dc,p]);else p.cartel.visible=false;}
  mesh.count=n;mesh.instanceMatrix.needsUpdate=true;aSlot.needsUpdate=true;aBase.needsUpdate=true;
  cerca.sort((a,b)=>a[0]-b[0]);cerca.forEach(([,p],i)=>{const s=p.cartel;s.visible=i<PRESENCIA.carteles;if(s.visible)s.position.set(p.x,p.y+PRESENCIA.nombreAlto,p.z);});}
 // (repartir el atlas: los ATLAS.lugares más cerca de la cámara —y que se ven— lo tienen; el que se alejó lo suelta, sin escribir nada)
 function repartirLugares(cam){const L=ATLAS.lugares,c=cam||{x:0,z:0};
  const orden=people.filter(p=>!p.oculto).map(p=>[Math.hypot(c.x-p.x,c.z-p.z),p]).sort((a,b)=>a[0]-b[0]),quiere=new Set(orden.slice(0,L).map(o=>o[1]));
  for(const p of people)if(p.lugar>=0&&!quiere.has(p)){libres.push(p.lugar);p.lugar=-1;}
  let puestos=0;for(const [,p] of orden.slice(0,L)){if(p.lugar>=0)continue;if(puestos>=PRESENCIA.lugaresPorVez||!libres.length)break;p.lugar=libres.pop();escribe(p.lugar,pixelesDe(p));puestos++;}}
 function dispose(){soltarWs();for(const p of [...people])quitar(p);group.parent?.remove(group);geo.dispose();mat.dispose();atlas.dispose();}
 // (para las pruebas y las capturas: pintar el lugar de un jugador con otros píxeles, y frenar la red para inyectar una multitud)
 const pintar=(u,px)=>{const p=porNombre.get(u);if(!p)return false;if(p.lugar<0){if(!libres.length)return false;p.lugar=libres.pop();}escribe(p.lugar,px);return true;};
 // (mandar algo por la conexión, si está lista: las baldosas dicen desde qué marca avisarles)
 const enviar=o=>{if(pausa||!lista||ws?.readyState!==1)return false;ws.send(JSON.stringify(o));return true;};
 return {group,people,update,dispose,recibir,pintar,enviar,mesh,atlas,CUBO,get pedidosCubos(){return pedidosCubos;},get pendientes(){return pendientes.size;},get hay(){return hay;},get enviados(){return enviados;},get porWs(){return porWs;},get conectado(){return lista;},get pausa(){return pausa;},set pausa(v){pausa=!!v;},PRESENCIA,ATLAS};}
