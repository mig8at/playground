// EL RECUADRO DE LA PARED QUE SE PINTA (2026-11-24, Miguel: «cuando paso por una pared, quiero ver un recuadro donde podré
// hacer pixel art»; y enseguida: «un botón de pintar, un tarrito de pintura, y que al cliquearlo me salga la rejilla por donde
// yo pase el ratón: así puede seleccionar dónde quiere hacer algo en vez de acercarse» —el modo pintar: porRayo—). Al caminar frente a una pared pintable —engine/muros.js paredesPintables: sin ventanas ni puertas, con su
// número de 10 cifras—, sobre ella aparece su lienzo: un marco verde del tamaño exacto de la grilla (engine/grafiti.js lienzoDe,
// píxeles de GRAFITI.px) y, adentro, la cuadrícula tenue de sus píxeles; abajo, en la pantalla, qué pared es y cuánto mide.
// Puro en lo que elige (elegirPared, porRayo); el 3D, una proyección sobre los materiales del muro (ver «la cuadrícula proyectada»).
import * as THREE from 'three';
import {GRAFITI,lienzoDe,pixelEn,pintable} from '../engine/grafiti.js';

// lejos: hasta cuántos m delante de la pared se muestra; costado: cuánto se puede pasar de sus bordes; mira: el coseno mínimo
// entre hacia dónde mira el jugador y la pared (0,35: unos 70° de cada lado); celda: la grilla del índice (m).
export const RECUADRO={lejos:2.2,costado:.3,mira:.35,celda:6,color:'#18a06a',marco:.025,cada:10};

// El índice: cada pared, en las celdas que toca su frente (hasta RECUADRO.lejos delante de ella).
export function indiceParedes(paredes){const C=RECUADRO.celda,M=new Map(),pon=(i,j,w)=>{const k=i+','+j;(M.get(k)||M.set(k,[]).get(k)).push(w);};
 for(const w of paredes){const ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),h=w.ancho/2+RECUADRO.costado,L=RECUADRO.lejos;
  const xs=[w.c.x-tx*h,w.c.x+tx*h,w.c.x-tx*h+w.n[0]*L,w.c.x+tx*h+w.n[0]*L],zs=[w.c.z-tz*h,w.c.z+tz*h,w.c.z-tz*h+w.n[1]*L,w.c.z+tz*h+w.n[1]*L];
  for(let i=Math.floor(Math.min(...xs)/C);i<=Math.floor(Math.max(...xs)/C);i++)for(let j=Math.floor(Math.min(...zs)/C);j<=Math.floor(Math.max(...zs)/C);j++)pon(i,j,w);}
 return M;}

// La pared que se le muestra a quien está en (x, z) con los pies a `pies` y mira hacia (fx, fz) (horizontal, unitario), o null.
// Una pared interior que da a otra zona del mismo departamento abierto no existe (no hay tabique ahí): abierta(w) lo dice.
export function elegirPared(M,x,z,pies,fx,fz,abierta=null){const C=RECUADRO.celda,ws=M.get(Math.floor(x/C)+','+Math.floor(z/C))||[];let mejor=null,dm=1e9;
 for(const w of ws){const dx=x-w.c.x,dz=z-w.c.z,d=dx*w.n[0]+dz*w.n[1];if(d<.05||d>RECUADRO.lejos)continue;
  const ry=Math.atan2(w.n[0],w.n[1]),u=dx*Math.cos(ry)-dz*Math.sin(ry);if(Math.abs(u)>w.ancho/2+RECUADRO.costado)continue;
  if(pies<w.y0-.6||pies>w.y0+w.alto-.6)continue;if(-(fx*w.n[0]+fz*w.n[1])<RECUADRO.mira)continue;if(abierta?.(w))continue;
  if(d<dm){dm=d;mejor=w;}}
 return mejor;}

// LA PARED BAJO EL RATÓN (el modo pintar): la primera pared pintable que corta el rayo que sale de o en la dirección d (unitario,
// en 3D), por su cara de adentro del lienzo, a RECUADRO.rayo m o menos; puede(w, t) descarta la que no se ve —la tapa otro
// edificio, o es de otro cuarto—. Devuelve {w, t, u (desde el borde izquierdo de la pared, mirándola), y (desde su pie)} o null.
RECUADRO.rayo=80;
export function porRayo(paredes,o,d,puede=null){let mejor=null;
 for(const w of paredes){const den=d.x*w.n[0]+d.z*w.n[1];if(den>-1e-4)continue;const px=w.c.x+w.n[0]*w.sale,pz=w.c.z+w.n[1]*w.sale,t=((px-o.x)*w.n[0]+(pz-o.z)*w.n[1])/den;
  if(t<.05||t>RECUADRO.rayo||mejor&&t>=mejor.t)continue;const hx=o.x+d.x*t,hy=o.y+d.y*t,hz=o.z+d.z*t,ry=Math.atan2(w.n[0],w.n[1]),u=(hx-w.c.x)*Math.cos(ry)-(hz-w.c.z)*Math.sin(ry)+w.ancho/2,y=hy-w.y0;
  if(u<0||u>w.ancho||y<0||y>w.alto)continue;const V=lienzoVisible(w);if(y<V.y0||y>V.y1)continue;{const P=pixelEn(w,u,y);if(!P||!pintable(w,P.c,P.f))continue;}/* (sobre una ventana o una puerta no se señala: es hueco —2026-11-24—) */if(puede&&!puede(w,t))continue;mejor={w,t,u,y};}
 return mejor;}

// El lienzo de una pared en metros de ella: lo que se pinta, sin el zócalo de la planta baja (se pinta de ahí para arriba).
export function lienzoVisible(w){const L=lienzoDe(w),z=(w.huecos||[]).filter(h=>h.clase==='zocalo').reduce((a,h)=>Math.max(a,h.y1),0);
 const y0=L.dy+Math.ceil(Math.max(0,z-L.dy)/L.px-1e-6)*L.px,y1=L.dy+L.rows*L.px;return {u0:L.du,u1:L.du+L.cols*L.px,y0,y1,cols:L.cols,rows:Math.round((y1-y0)/L.px),px:L.px};}

// LA CUADRÍCULA PROYECTADA SOBRE LA PARED (2026-11-24, Miguel, al ver la lámina flotando 8 cm delante del muro: «debería estar
// sobre la pared, e incluso adaptarse a la forma por si tiene algún relieve, pero sin alterar la grilla: debe ser plana para luego
// guardarla como imagen»; y «sí, hazlo así, incluyendo las molduras»). No hay lámina: a los materiales del mundo se les suma un
// cálculo (onBeforeCompile) que, en cada punto de la superficie de verdad —el muro, la banda, una moldura—, mide dónde cae sobre el
// PLANO del lienzo y ahí dibuja la grilla, el marco y el píxel señalado, como pintura con plantilla. La grilla sigue siendo la plana
// de engine/grafiti.js (cols × rows de GRAFITI.px): el relieve sólo cambia cómo se ve. Toma la luz y las sombras del muro.
// Qué superficie la recibe: la que está dentro del rectángulo del lienzo, a PROYECCION.atras m detrás o PROYECCION.adelante m delante
// de la cara del muro (lo que sale una cornisa), y que mira como el muro (coseno de su normal con la del muro, PROYECCION.mira o más).
export const PROYECCION={atras:.08,adelante:.32,mira:.5};
const U={uLienzoOn:{value:0},uLienzoO:{value:new THREE.Vector3()},uLienzoT:{value:new THREE.Vector3(1,0,0)},uLienzoN:{value:new THREE.Vector3(0,0,1)},
 uLienzoTam:{value:new THREE.Vector4(1,1,GRAFITI.px,0)},uLienzoPix:{value:new THREE.Vector2(-1,-1)},uLienzoHuecos:{value:Array.from({length:24},()=>new THREE.Vector4(0,0,0,0))},uLienzoNH:{value:0},uLienzoColor:{value:new THREE.Color(RECUADRO.color)}};
// LO PINTADO, PROYECTADO IGUAL (2026-11-24, Miguel: «sí, proyéctalo», al ver los murales de muestra como una lámina 7 cm delante
// del muro). Los MURALES.cerca murales más cerca de la cámara se proyectan sobre la superficie de verdad, con el mismo cálculo que la
// cuadrícula —cada uno con su plano y su textura: la de lib/grafitis3d.js, un texel por píxel—; los de más lejos siguen con su
// lámina (de lejos el relieve no se nota). Un píxel sin pintar es transparente: se ve el muro.
export const MURALES={cerca:8,lejos:90};
const VACIA=new THREE.DataTexture(new Uint8Array(4),1,1);VACIA.needsUpdate=true;
U.uMurN={value:0};U.uMurO={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3())};U.uMurT={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3(1,0,0))};
U.uMurNr={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3(0,0,1))};U.uMurTam={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector4(1,1,0,0))};
for(let i=0;i<MURALES.cerca;i++)U['uMurTex'+i]={value:VACIA};
const MURAL_PARS=`uniform int uMurN;uniform vec3 uMurO[${MURALES.cerca}],uMurT[${MURALES.cerca}],uMurNr[${MURALES.cerca}];uniform vec4 uMurTam[${MURALES.cerca}];
${Array.from({length:MURALES.cerca},(_,i)=>`uniform sampler2D uMurTex${i};`).join('')}
vec4 muralEn(vec3 nf){vec4 r=vec4(0.);
${Array.from({length:MURALES.cerca},(_,i)=>` if(${i}<uMurN){vec3 q=vLienzoPos-uMurO[${i}];float lu=dot(q,uMurT[${i}]),ly=q.y,ld=dot(q,uMurNr[${i}])-uMurTam[${i}].w;
  if(ld>-${PROYECCION.atras.toFixed(3)}&&ld<${PROYECCION.adelante.toFixed(3)}&&abs(dot(nf,uMurNr[${i}]))>=${PROYECCION.mira.toFixed(2)}&&lu>=0.&&lu<=uMurTam[${i}].x&&ly>=0.&&ly<=uMurTam[${i}].y){
   vec4 c=texture(uMurTex${i},vec2(lu/uMurTam[${i}].x,ly/uMurTam[${i}].y));if(c.a>.5)r=vec4(c.rgb,1.);}}`).join('\n')}
 return r;}
`;
const VERT_PARS='varying vec3 vLienzoPos;\n',VERT=`
 {vec4 lpW=vec4(transformed,1.0);
  #ifdef USE_BATCHING
  lpW=batchingMatrix*lpW;
  #endif
  #ifdef USE_INSTANCING
  lpW=instanceMatrix*lpW;
  #endif
  vLienzoPos=(modelMatrix*lpW).xyz;}`;
const FRAG_PARS=`varying vec3 vLienzoPos;uniform float uLienzoOn;uniform vec3 uLienzoO,uLienzoT,uLienzoN;uniform vec4 uLienzoTam;uniform vec2 uLienzoPix;uniform vec3 uLienzoColor;uniform vec4 uLienzoHuecos[24];uniform int uLienzoNH;
vec4 lienzoEn(vec3 nf){if(uLienzoOn<.5)return vec4(0.);vec3 q=vLienzoPos-uLienzoO;float lu=dot(q,uLienzoT),ly=q.y,ld=dot(q,uLienzoN)-uLienzoTam.w;
 if(ld<-${PROYECCION.atras.toFixed(3)}||ld>${PROYECCION.adelante.toFixed(3)})return vec4(0.);
 if(abs(dot(nf,uLienzoN))<${PROYECCION.mira.toFixed(2)})return vec4(0.);
 float W=uLienzoTam.x,H=uLienzoTam.y,px=uLienzoTam.z,k=${RECUADRO.marco.toFixed(3)};
 if(lu<-k||lu>W+k||ly<-k||ly>H+k)return vec4(0.);
 if(lu<0.||lu>W||ly<0.||ly>H)return vec4(uLienzoColor,.95);
 /* (los huecos —ventanas y puertas con su marco—: la grilla los salta; su borde, una línea del color del marco) */
 for(int i=0;i<24;i++){if(i>=uLienzoNH)break;vec4 h=uLienzoHuecos[i];if(lu>h.x&&lu<h.z&&ly>h.y&&ly<h.w){float b=min(min(lu-h.x,h.z-lu),min(ly-h.y,h.w-ly));return b<k?vec4(uLienzoColor,.8):vec4(0.);}}
 vec2 g=vec2(lu,ly)/px,fw=max(fwidth(g),vec2(1e-4)),d=min(fract(g),1.-fract(g))/fw;float fino=1.-clamp(min(d.x,d.y),0.,1.);
 vec2 g10=g/${RECUADRO.cada.toFixed(1)},fw10=max(fwidth(g10),vec2(1e-4)),d10=min(fract(g10),1.-fract(g10))/fw10;float grueso=1.-clamp(min(d10.x,d10.y)-.5,0.,1.);
 if(floor(g.x)==uLienzoPix.x&&floor(g.y)==uLienzoPix.y)return vec4(1.,1.,1.,.85);
 /* (las líneas finas se apagan de lejos, cuando un píxel mide menos de 3 de pantalla: si no, la grilla se vuelve un velo) */
 float lejos=clamp((1./max(fw.x,fw.y)-1.5)/3.,0.,1.);
 return vec4(uLienzoColor,max(.12,max(grueso*.7,fino*.5*lejos)));}
`;
function vestirMaterial(m){if(!m||m.userData.lienzo||m.transparent||!(m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial))return false;
 const prev=m.onBeforeCompile,prevKey=m.customProgramCacheKey;m.userData.lienzo=true;
 m.onBeforeCompile=function(sh,r){prev?.call(this,sh,r);Object.assign(sh.uniforms,U);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\n'+VERT_PARS).replace('#include <project_vertex>','#include <project_vertex>'+VERT);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+FRAG_PARS+MURAL_PARS)
   .replace('#include <color_fragment>','#include <color_fragment>\n vec3 lienzoNf=normalize(cross(dFdx(vLienzoPos),dFdy(vLienzoPos)));vec4 muralC=muralEn(lienzoNf);diffuseColor.rgb=mix(diffuseColor.rgb,muralC.rgb,muralC.a);vec4 lienzoC=lienzoEn(lienzoNf);diffuseColor.rgb=mix(diffuseColor.rgb,lienzoC.rgb,lienzoC.a);')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=lienzoC.rgb*lienzoC.a*.35;');};
 m.customProgramCacheKey=function(){return (prevKey?prevKey.call(this):'')+'|lienzo|murales';};m.needsUpdate=true;return true;}

export function createRecuadro(paredes,{abierta=null}={}){const M=indiceParedes(paredes),group=new THREE.Group();group.name='recuadro';
 let actual=null;
 // vestir(raíz): les suma la proyección a los materiales que todavía no la tienen (los del mundo se arman de a poco: se llama al
 // entrar al modo pintar y al cambiar de pared). Devuelve cuántos vistió.
 const vestir=raiz=>{let n=0;raiz?.traverse(o=>{if(!o.isMesh&&!o.isBatchedMesh&&!o.isInstancedMesh)return;for(const m of Array.isArray(o.material)?o.material:[o.material])if(vestirMaterial(m))n++;});return n;};
 const mostrar=w=>{if(w===actual)return;actual=w;U.uLienzoOn.value=w?1:0;U.uLienzoPix.value.set(-1,-1);if(!w)return;
  const V=lienzoVisible(w),ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),k=V.u0-w.ancho/2;
  U.uLienzoO.value.set(w.c.x+tx*k,w.y0+V.y0,w.c.z+tz*k);U.uLienzoT.value.set(tx,0,tz);U.uLienzoN.value.set(w.n[0],0,w.n[1]);
  /* (w: dónde está la cara del muro, desde la línea de la pared: la de un cuarto, a medio tabique —w.sale—; la de afuera, en la línea) */
  U.uLienzoTam.value.set(V.u1-V.u0,V.y1-V.y0,V.px,w.clase==='interior'?w.sale:0);
  /* (los huecos, con el marco que no se pinta —GRAFITI.marco—, en metros del lienzo: desde su borde izquierdo y desde abajo) */
  const H=(w.huecos||[]).filter(h=>h.clase!=='zocalo').slice(0,24),m=GRAFITI.marco;U.uLienzoNH.value=H.length;
  H.forEach((h,i)=>U.uLienzoHuecos.value[i].set(h.u0-m-V.u0,h.y0-m-V.y0,h.u1+m-V.u0,h.y1+m-V.y0));};
 const update=(x,z,pies,fx,fz)=>{mostrar(elegirPared(M,x,z,pies,fx,fz,abierta));return actual;};
 // senalar: la pared w y, en ella, el punto (u, y) en metros —el del ratón—: se proyecta su lienzo y se marca el píxel de ese punto.
 // Devuelve el píxel {c, f} de la grilla de la pared (engine/grafiti.js) o null.
 const senalar=(w,u=null,y=null)=>{mostrar(w);if(!w||u==null){U.uLienzoPix.value.set(-1,-1);return null;}const L=lienzoDe(w),P=pixelEn(w,u,y);if(!P){U.uLienzoPix.value.set(-1,-1);return null;}
  const V=lienzoVisible(w),fila=L.rows-1-P.f-Math.round((V.y0-L.dy)/L.px);if(fila<0||!pintable(w,P.c,P.f)){U.uLienzoPix.value.set(-1,-1);return null;}
  U.uLienzoPix.value.set(P.c,fila);return P;};
 // LOS MURALES: setMurales(lista) —lib/grafitis3d.js murales: {M (la pared), L (su grilla), tex, mesh}—; acercar(x, y, z): los
 // MURALES.cerca más cerca de ese punto (la cámara), a MURALES.lejos m o menos, se proyectan y su lámina se esconde; los demás, lámina.
 let murales=[],proyectados=new Set();
 const setMurales=l=>{for(const m of murales)if(m.mesh)m.mesh.visible=true;murales=l||[];proyectados=new Set();U.uMurN.value=0;};
 const acercar=(x,y,z)=>{const cerca=murales.map(m=>({m,d:Math.hypot(m.M.c.x-x,m.M.y0+m.M.alto/2-y,m.M.c.z-z)})).filter(o=>o.d<=MURALES.lejos).sort((a,b)=>a.d-b.d).slice(0,MURALES.cerca).map(o=>o.m);
  const nuevos=new Set(cerca);let i=0;for(const m of cerca){const w=m.M,L=m.L,ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),k=L.du-w.ancho/2;
   U.uMurO.value[i].set(w.c.x+tx*k,w.y0+L.dy,w.c.z+tz*k);U.uMurT.value[i].set(tx,0,tz);U.uMurNr.value[i].set(w.n[0],0,w.n[1]);U.uMurTam.value[i].set(L.cols*L.px,L.rows*L.px,0,w.clase==='interior'?w.sale:0);U['uMurTex'+i].value=m.tex;i++;}
  for(;i<MURALES.cerca;i++)U['uMurTex'+i].value=VACIA;U.uMurN.value=cerca.length;
  for(const m of murales)if(m.mesh)m.mesh.visible=!nuevos.has(m);proyectados=nuevos;return cerca.length;};
 return {group,update,senalar,vestir,setMurales,acercar,get proyectados(){return proyectados.size;},ocultar:()=>mostrar(null),get actual(){return actual;},uniforms:U,dispose(){U.uLienzoOn.value=0;}};}

// El letrero de una pared: qué es, cuánto mide y su grilla.
export function textoPared(w,P=null,fija=false){if(!w)return null;const V=lienzoVisible(w),m=v=>v.toFixed(1).replace('.',',');
 return {titulo:fija?'Pared elegida para pixel art':'Pared para pixel art',sub:`${m(V.u1-V.u0)} × ${m(V.y1-V.y0)} m · ${V.cols} × ${V.rows} píxeles · n.º ${w.numero||w.id}${P?` · píxel ${P.c+1}, ${P.f+1}`:''}`};}
