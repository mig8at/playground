// EL RECUADRO DE LA PARED QUE SE PINTA (2026-11-24, Miguel: «cuando paso por una pared, quiero ver un recuadro donde podré
// hacer pixel art»; y enseguida: «un botón de pintar, un tarrito de pintura, y que al cliquearlo me salga la rejilla por donde
// yo pase el ratón: así puede seleccionar dónde quiere hacer algo en vez de acercarse» —el modo pintar: porRayo—). Al caminar frente a una pared pintable —engine/muros.js paredesPintables: sin ventanas ni puertas, con su
// número de 10 cifras—, sobre ella aparece su lienzo: un marco verde del tamaño exacto de la grilla (engine/grafiti.js lienzoDe,
// píxeles de GRAFITI.px) y, adentro, la cuadrícula tenue de sus píxeles —desde el 2026-11-27, el velo verde: ver EL ESTÁNDAR—; abajo, en la
// pantalla, qué pared es y cuánto mide.
// Puro en lo que elige (elegirPared, porRayo); el 3D, una proyección sobre los materiales del muro (ver «la cuadrícula proyectada»).
import * as THREE from 'three';
import {GRAFITI,lienzoDe,pixelEn,pintable,mascaraDe,marcoDe} from '../engine/grafiti.js';

// lejos: hasta cuántos m delante de la pared se muestra; costado: cuánto se puede pasar de sus bordes; mira: el coseno mínimo
// entre hacia dónde mira el jugador y la pared (0,35: unos 70° de cada lado); celda: la grilla del índice (m).
// EL ESTÁNDAR (2026-11-27, Miguel: «paso por edificios y sale la grilla cuando debería ser el velo verde… que todo el juego respete los cambios»):
// lo que se señala o se elige para pintar lleva el VELO —verde semitransparente, RECUADRO.velo— con su BORDE —el marco, del verde de la mira
// de DemoView—; la cuadrícula de los píxeles es sólo para pintar (grilla: true, el editor y el taller la traen aparte).
export const RECUADRO={lejos:2.2,costado:.3,mira:.35,celda:6,color:'#2ee88a',marco:.025,cada:10,velo:.22,grilla:false};

// El índice: cada pared, en las celdas que toca su frente (hasta RECUADRO.lejos delante de ella).
export function indiceParedes(paredes){const C=RECUADRO.celda,M=new Map(),pon=(i,j,w)=>{const k=i+','+j;(M.get(k)||M.set(k,[]).get(k)).push(w);};
 for(const w of paredes){if(w.plano)continue;/* (las acostadas —el techo, una terraza— no se señalan al caminar: se eligen con la casa) */const ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),h=w.ancho/2+RECUADRO.costado,L=RECUADRO.lejos;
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
// tapa (2026-11-28, pintando sobre el 3D: «el pincel pinta a través de las ventanas»): con tapa, la pared que el rayo corta PRIMERO manda
// aunque ahí no se pinte —un vidrio, una puerta, el zócalo—: si queda delante de la elegida, no hay pared bajo el ratón (null). Sin tapa,
// como antes: el rayo sigue hasta la primera donde se puede pintar (caminando, apuntar por una ventana a la pared de adentro sirve).
export function porRayo(paredes,o,d,puede=null,tapa=false){let mejor=null,cerca=1e9;
 for(const w of paredes){const F=marcoDe(w),[nx,ny,nz]=F.N,den=d.x*nx+d.y*ny+d.z*nz;if(den>-1e-4)continue;const sl=w.sale||0,t=((F.O[0]+nx*sl-o.x)*nx+(F.O[1]+ny*sl-o.y)*ny+(F.O[2]+nz*sl-o.z)*nz)/den;
  if(t<.05||t>RECUADRO.rayo||mejor&&t>=mejor.t&&!(tapa&&t<cerca))continue;const hx=o.x+d.x*t,hy=o.y+d.y*t,hz=o.z+d.z*t,qx=hx-F.O[0],qy=hy-F.O[1],qz=hz-F.O[2],u=qx*F.T[0]+qy*F.T[1]+qz*F.T[2],y=qx*F.U[0]+qy*F.U[1]+qz*F.U[2];
  if(u<0||u>w.ancho||y<0||y>w.alto)continue;if(tapa&&t<cerca&&(!puede||puede(w,t)))cerca=t;const V=lienzoVisible(w);if(y<V.y0||y>V.y1)continue;{const P=pixelEn(w,u,y);if(!P||!pintable(w,P.c,P.f))continue;}/* (sobre una ventana o una puerta no se señala: es hueco —2026-11-24—) */if(puede&&!puede(w,t))continue;if(mejor&&t>=mejor.t)continue;mejor={w,t,u,y,p:{x:hx,y:hy,z:hz}};}
 return tapa&&mejor&&cerca<mejor.t-.02?null:mejor;}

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
// (varias ZONAS a la vez —2026-11-24, «doblar la esquina»: lo elegido en varias fachadas—: hasta LZ, cada una con su plano y su máscara;
// las máscaras van apiladas en UNA textura —uLienzoMask, de ancho el mayor y de alto la suma—: no gastan más unidades de textura)
export const LZ=6;
const U={uLienzoOn:{value:0},uLzN:{value:0},uLzO:{value:Array.from({length:LZ},()=>new THREE.Vector3())},uLzT:{value:Array.from({length:LZ},()=>new THREE.Vector3(1,0,0))},uLzNr:{value:Array.from({length:LZ},()=>new THREE.Vector3(0,0,1))},uLzUp:{value:Array.from({length:LZ},()=>new THREE.Vector3(0,1,0))},
 uLzTam:{value:Array.from({length:LZ},()=>new THREE.Vector4(1,1,GRAFITI.px,0))},uLzAt:{value:Array.from({length:LZ},()=>new THREE.Vector4(1,1,0,0))},uLienzoPix:{value:new THREE.Vector3(-1,-1,-1)},uLienzoMask:{value:null},uLienzoAtlas:{value:new THREE.Vector2(1,1)},uLienzoColor:{value:new THREE.Color(RECUADRO.color)}};
// LO PINTADO, PROYECTADO IGUAL (2026-11-24, Miguel: «sí, proyéctalo», al ver los murales de muestra como una lámina 7 cm delante
// del muro). Los MURALES.cerca murales más cerca de la cámara se proyectan sobre la superficie de verdad, con el mismo cálculo que la
// cuadrícula —cada uno con su plano y su textura: la de lib/grafitis3d.js, un texel por píxel—; los de más lejos siguen con su
// lámina (de lejos el relieve no se nota). Un píxel sin pintar es transparente: se ve el muro.
export const MURALES={cerca:8,lejos:90};
const VACIA=new THREE.DataTexture(new Uint8Array(4),1,1);VACIA.needsUpdate=true;
U.uMurN={value:0};U.uMurO={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3())};U.uMurT={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3(1,0,0))};
U.uMurNr={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3(0,0,1))};U.uMurUp={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector3(0,1,0))};U.uMurTam={value:Array.from({length:MURALES.cerca},()=>new THREE.Vector4(1,1,0,0))};
for(let i=0;i<MURALES.cerca;i++)U['uMurTex'+i]={value:VACIA};
const MURAL_PARS=`uniform int uMurN;uniform vec3 uMurO[${MURALES.cerca}],uMurT[${MURALES.cerca}],uMurNr[${MURALES.cerca}],uMurUp[${MURALES.cerca}];uniform vec4 uMurTam[${MURALES.cerca}];
${Array.from({length:MURALES.cerca},(_,i)=>`uniform sampler2D uMurTex${i};`).join('')}
vec4 muralEn(vec3 nf){vec4 r=vec4(0.);
${Array.from({length:MURALES.cerca},(_,i)=>` if(${i}<uMurN){vec3 q=vLienzoPos-uMurO[${i}];float lu=dot(q,uMurT[${i}]),ly=dot(q,uMurUp[${i}]),ld=dot(q,uMurNr[${i}])-uMurTam[${i}].w;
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
// (2026-11-24, «escoger varias secciones»: lo que se pinta lo dice una MÁSCARA —una textura de cols × rows, 1 lo pintable— y no una
// lista de huecos: así la zona puede ser una pared o varias juntas —el lienzo de un diseño, engine/murales.js lienzoDeDiseno—; el borde,
// entre un píxel pintable y uno que no —una ventana, lo que no se eligió—)
const FRAG_PARS=`varying vec3 vLienzoPos;uniform float uLienzoOn;uniform int uLzN;uniform vec3 uLzO[${LZ}],uLzT[${LZ}],uLzNr[${LZ}],uLzUp[${LZ}];uniform vec4 uLzTam[${LZ}],uLzAt[${LZ}];uniform vec3 uLienzoPix;uniform vec3 uLienzoColor;uniform sampler2D uLienzoMask;uniform vec2 uLienzoAtlas;
float lienzoM(vec4 at,vec2 c){if(c.x<0.||c.y<0.||c.x>=at.x||c.y>=at.y)return 0.;return texture(uLienzoMask,vec2((c.x+.5)/uLienzoAtlas.x,(at.z+c.y+.5)/uLienzoAtlas.y)).r;}
vec4 lienzoZona(int z,vec3 nf){vec3 N=uLzNr[z],q=vLienzoPos-uLzO[z];vec4 Tm=uLzTam[z],at=uLzAt[z];float lu=dot(q,uLzT[z]),ly=dot(q,uLzUp[z]),ld=dot(q,N)-Tm.w;
 if(ld<-${PROYECCION.atras.toFixed(3)}||ld>${PROYECCION.adelante.toFixed(3)})return vec4(0.);
 if(abs(dot(nf,N))<${PROYECCION.mira.toFixed(2)})return vec4(0.);
 float W=Tm.x,H=Tm.y,px=Tm.z,k=${RECUADRO.marco.toFixed(3)};
 if(lu<0.||lu>W||ly<0.||ly>H)return vec4(0.);
 vec2 cel=floor(vec2(lu,ly)/px),fr=vec2(lu,ly)-cel*px;if(lienzoM(at,cel)<.5)return vec4(0.);
 if((lienzoM(at,cel-vec2(1.,0.))<.5&&fr.x<k)||(lienzoM(at,cel+vec2(1.,0.))<.5&&px-fr.x<k)||(lienzoM(at,cel-vec2(0.,1.))<.5&&fr.y<k)||(lienzoM(at,cel+vec2(0.,1.))<.5&&px-fr.y<k))return vec4(uLienzoColor,.95);
 vec2 g=vec2(lu,ly)/px,fw=max(fwidth(g),vec2(1e-4)),d=min(fract(g),1.-fract(g))/fw;float fino=1.-clamp(min(d.x,d.y),0.,1.);
 vec2 g10=g/${RECUADRO.cada.toFixed(1)},fw10=max(fwidth(g10),vec2(1e-4)),d10=min(fract(g10),1.-fract(g10))/fw10;float grueso=1.-clamp(min(d10.x,d10.y)-.5,0.,1.);
 if(${RECUADRO.grilla?'false':'true'})return vec4(uLienzoColor,${RECUADRO.velo.toFixed(2)});/* (el velo: verde parejo, sin las líneas) */
 if(float(z)==uLienzoPix.x&&cel.x==uLienzoPix.y&&cel.y==uLienzoPix.z)return vec4(1.,1.,1.,.85);
 /* (las líneas finas se apagan de lejos, cuando un píxel mide menos de 3 de pantalla: si no, la grilla se vuelve un velo) */
 float lejos=clamp((1./max(fw.x,fw.y)-1.5)/3.,0.,1.);
 return vec4(uLienzoColor,max(.12,max(grueso*.7,fino*.5*lejos)));}
vec4 lienzoEn(vec3 nf){if(uLienzoOn<.5)return vec4(0.);for(int z=0;z<${LZ};z++){if(z>=uLzN)break;vec4 r=lienzoZona(z,nf);if(r.a>0.)return r;}return vec4(0.);}
`;
function vestirMaterial(m){if(!m||m.userData.lienzo||m.transparent||!(m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial))return false;
 const prev=m.onBeforeCompile,prevKey=m.customProgramCacheKey;m.userData.lienzo=true;
 m.onBeforeCompile=function(sh,r){prev?.call(this,sh,r);Object.assign(sh.uniforms,U);if(this.userData.panete&&this.map)sh.fragmentShader='#define PANETE_PARED\n'+sh.fragmentShader;/* (lo proyectado, con el grano del pañete de la pared —texturas3d.js PANETE, 2026-12-15—; el relieve ya lo pone su normalMap) */
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\n'+VERT_PARS).replace('#include <project_vertex>','#include <project_vertex>'+VERT);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+FRAG_PARS+MURAL_PARS)
   .replace('#include <color_fragment>','#include <color_fragment>\n vec3 lienzoNf=normalize(cross(dFdx(vLienzoPos),dFdy(vLienzoPos)));vec4 muralC=muralEn(lienzoNf);\n#ifdef PANETE_PARED\n muralC.rgb*=sampledDiffuseColor.rgb;\n#endif\n diffuseColor.rgb=mix(diffuseColor.rgb,muralC.rgb,muralC.a);vec4 lienzoC=lienzoEn(lienzoNf);diffuseColor.rgb=mix(diffuseColor.rgb,lienzoC.rgb,lienzoC.a);')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=lienzoC.rgb*lienzoC.a*.35;');};
 m.customProgramCacheKey=function(){return (prevKey?prevKey.call(this):'')+'|lienzo|murales'+(this.userData.panete&&this.map?'|panete':'');};m.needsUpdate=true;return true;}

export function createRecuadro(paredes,{abierta=null}={}){const M=indiceParedes(paredes),group=new THREE.Group();group.name='recuadro';
 let actual=null;
 // vestir(raíz): les suma la proyección a los materiales que todavía no la tienen (los del mundo se arman de a poco: se llama al
 // entrar al modo pintar y al cambiar de pared). Devuelve cuántos vistió.
 const vestir=raiz=>{let n=0;raiz?.traverse(o=>{if(!o.isMesh&&!o.isBatchedMesh&&!o.isInstancedMesh)return;for(const m of Array.isArray(o.material)?o.material:[o.material])if(vestirMaterial(m))n++;});return n;};
 // LA ZONA QUE SE MUESTRA: Z = {cols, rows, px, muro, u0, y0, mascara} —una pared (zonaDePared) o varias (engine/murales.js
 // lienzoDeDiseno)—. mostrar(Z | null). Su origen en el mundo: el borde izquierdo y el pie del lienzo, sobre la cara del muro.
 // mostrar(Z | [Z…] | null): una zona o varias (hasta LZ: las fachadas de lo elegido). Cada zona: {cols, rows, px, muro, u0, y0, mascara}.
 let zona=null,lista=[],mascaraTex=null;
 // (EL VELO, A LA MEDIDA DE LA CELDA —2026-12-10, el píxel de 1 cm: engine/grafiti.js—: sólo señala, y a 1 cm la máscara de varias fachadas
// altas pasaba del lado máximo de una textura; va por celdas de GRAFITI.celda, cada una pintable si lo es su píxel del medio)
 const celdas=new WeakMap(),aCeldas=Z=>{const k=Math.round(GRAFITI.celda/Z.px);if(!(k>1))return Z;let R=celdas.get(Z);if(R)return R;const cols=Math.ceil(Z.cols/k),rows=Math.ceil(Z.rows/k),m=new Uint8Array(cols*rows),h=k>>1;
  for(let f=0;f<rows;f++)for(let c=0;c<cols;c++){const ff=Math.min(Z.rows-1,f*k+h),cc=Math.min(Z.cols-1,c*k+h);m[f*cols+c]=Z.mascara[ff*Z.cols+cc];}R={...Z,cols,rows,px:Z.px*k,mascara:m};celdas.set(Z,R);return R;};
 const mostrar=Z=>{if(Z===zona)return;zona=Z;lista=!Z?[]:(Array.isArray(Z)?Z:[Z]).slice(0,LZ).map(aCeldas);actual=lista[0]?.pared||null;U.uLienzoOn.value=lista.length?1:0;U.uLienzoPix.value.set(-1,-1,-1);U.uLzN.value=lista.length;if(!lista.length)return;
  const aw=Math.max(...lista.map(z=>z.cols)),ah=lista.reduce((n,z)=>n+z.rows,0),d=new Uint8Array(aw*ah);let off=0;
  lista.forEach((Z,i)=>{const w=Z.muro,F=marcoDe(w),a=Z.u0,b=Z.y0;/* (el origen: la esquina del lienzo —Z.u0 a lo ancho, Z.y0 a lo alto— desde la de la pared; engine/grafiti.js marcoDe) */
   U.uLzO.value[i].set(F.O[0]+F.T[0]*a+F.U[0]*b,F.O[1]+F.T[1]*a+F.U[1]*b,F.O[2]+F.T[2]*a+F.U[2]*b);U.uLzT.value[i].set(...F.T);U.uLzNr.value[i].set(...F.N);U.uLzUp.value[i].set(...F.U);
   /* (w: dónde está la cara del muro, desde la línea de la pared: la de un cuarto, a medio tabique —w.sale—; la de afuera, en la línea) */
   U.uLzTam.value[i].set(Z.cols*Z.px,Z.rows*Z.px,Z.px,w.clase==='interior'?w.sale:0);U.uLzAt.value[i].set(Z.cols,Z.rows,off,0);Z._off=off;
   /* (la máscara viene de arriba abajo; la textura, de abajo arriba) */
   for(let f=0;f<Z.rows;f++)for(let c=0;c<Z.cols;c++)d[(off+Z.rows-1-f)*aw+c]=Z.mascara[f*Z.cols+c]?255:0;off+=Z.rows;});
  U.uLienzoAtlas.value.set(aw,ah);mascaraTex?.dispose();mascaraTex=new THREE.DataTexture(d,aw,ah,THREE.RedFormat,THREE.UnsignedByteType);mascaraTex.magFilter=mascaraTex.minFilter=THREE.NearestFilter;mascaraTex.needsUpdate=true;U.uLienzoMask.value=mascaraTex;};
 const zonas=new WeakMap();const zonaDe=w=>{let Z=zonas.get(w);if(!Z){const L=lienzoDe(w);Z={cols:L.cols,rows:L.rows,px:L.px,muro:w,u0:L.du,y0:L.dy,mascara:mascaraDe(w),pared:w};zonas.set(w,Z);}return Z;};
 const update=(x,z,pies,fx,fz)=>{const w=elegirPared(M,x,z,pies,fx,fz,abierta);mostrar(w?zonaDe(w):null);return actual;};
 // marcar(punto): el punto del mundo bajo el ratón (o null) → el píxel de la zona {c, f} (f de arriba abajo) si se puede pintar.
 // marcar(punto): el punto del mundo bajo el ratón (o null) → {zona, c, f} (f de arriba abajo) si cae en lo que se puede pintar.
 const marcar=p=>{U.uLienzoPix.value.set(-1,-1,-1);if(!lista.length||!p)return null;
  for(let i=0;i<lista.length;i++){const Z=lista[i],O=U.uLzO.value[i],T=U.uLzT.value[i],N=U.uLzNr.value[i],Up=U.uLzUp.value[i],qx=p.x-O.x,qy=p.y-O.y,qz=p.z-O.z,lu=qx*T.x+qy*T.y+qz*T.z,ly=qx*Up.x+qy*Up.y+qz*Up.z,ld=qx*N.x+qy*N.y+qz*N.z;if(Math.abs(ld-(U.uLzTam.value[i].w))>.5)continue;
   const c=Math.floor(lu/Z.px),fb=Math.floor(ly/Z.px),f=Z.rows-1-fb;if(c<0||fb<0||c>=Z.cols||fb>=Z.rows||!Z.mascara[f*Z.cols+c])continue;U.uLienzoPix.value.set(i,c,fb);return {zona:i,c,f};}
  return null;};
 // senalar(pared, punto): la zona de esa pared y el píxel del punto (lo de antes, para una sola pared)
 const senalar=(w,p=null)=>{mostrar(w?zonaDe(w):null);return marcar(p);};
 // LOS MURALES: setMurales(lista) —lib/grafitis3d.js murales: {M (la pared), L (su grilla), tex, mesh}—; acercar(x, y, z): los
 // MURALES.cerca más cerca de ese punto (la cámara), a MURALES.lejos m o menos, se proyectan y su lámina se esconde; los demás, lámina.
 let murales=[],propios=[],proyectados=new Set(),solo=null,vistosPropios=0;
 // (el plano de una pared: su edificio o casa, hacia dónde mira y a qué distancia del origen —al cm—; las acostadas, por su altura)
 const planoDe=M=>M._plano??=[M.lote??'c'+M.casa,M.plano||'v',M.n[0],M.n[1],Math.round((M.plano==='h'?M.y0:M.c.x*M.n[0]+M.c.z*M.n[1])*100)].join('|');/* (solo: el lote del estudio —DemoView abrirEstudio—: sólo sus murales se ven) */
 const delSolo=m=>solo==null||m.M.lote===solo;
 const setMurales=l=>{for(const m of murales)if(m.mesh)m.mesh.visible=true;murales=l||[];proyectados=new Set();U.uMurN.value=0;};
 // (los borradores propios —setPropios—: se proyectan antes que nada y tapan lo publicado de esas paredes, que no se dibuja)
 const setPropios=l=>{propios=l||[];};
 // (las paredes de la obra abierta —views/demo/obra.js—: ni lo publicado ni el borrador proyectado de ésas se dibuja; las pinta la obra)
 let ocultas=null;const setOcultas=s=>{ocultas=s&&s.size?s:null;for(const m of [...murales,...propios])if(m.mesh&&ocultas?.has(m.numero))m.mesh.visible=false;};
 const acercar=(x,y,z)=>{const tapadas=new Set([...propios.map(m=>m.numero),...(ocultas||[])]),pubs=murales.filter(m=>!tapadas.has(m.numero)&&delSolo(m));
  const medio=M=>M.plano?M.y0:M.y0+M.alto/2,dist=m=>Math.hypot(m.M.c.x-x,medio(m.M)-y,m.M.c.z-z);
  // (DE A PLANOS ENTEROS —2026-12-15, Miguel: «se me generan unas líneas de separación súper raras»—: la lámina flota apenas delante de la
  //  pared y lo proyectado va sobre ella; con dos paredes vecinas, una de cada forma, de lado se veía la pared entre las dos —una línea en
  //  cada corte por piso o por tramo—. Por eso las paredes de un mismo plano —planoDe— se proyectan todas o ninguna: si no caben en los
  //  MURALES.cerca lugares, ese plano va entero en sus láminas, que quedan pegadas —0 cm entre vecinas—. Los propios eligen primero)
  const grupos=new Map();for(const [m,mio] of [...propios.filter(m=>delSolo(m)&&!ocultas?.has(m.numero)).map(m=>[m,true]),...pubs.map(m=>[m,false])]){const k=planoDe(m.M);let G=grupos.get(k);if(!G)grupos.set(k,G={ms:[],d:Infinity,mio:false});G.ms.push(m);G.d=Math.min(G.d,dist(m));G.mio||=mio;}
  const sel=[];let libres=MURALES.cerca;for(const G of [...grupos.values()].filter(G=>G.d<=MURALES.lejos).sort((a,b)=>(b.mio-a.mio)||a.d-b.d)){if(G.ms.length>libres)continue;sel.push(...G.ms);libres-=G.ms.length;if(!libres)break;}
  const pset=new Set(propios),cerca=[...sel.filter(m=>!pset.has(m)),...sel.filter(m=>pset.has(m))];/* (los propios, al final: el último que cae en un punto es el que se ve) */
  const nuevos=new Set(cerca);let i=0;for(const m of cerca){const w=m.M,L=m.L,F=marcoDe(w);
   U.uMurO.value[i].set(F.O[0]+F.T[0]*L.du+F.U[0]*L.dy,F.O[1]+F.T[1]*L.du+F.U[1]*L.dy,F.O[2]+F.T[2]*L.du+F.U[2]*L.dy);U.uMurT.value[i].set(...F.T);U.uMurNr.value[i].set(...F.N);U.uMurUp.value[i].set(...F.U);U.uMurTam.value[i].set(L.cols*L.px,L.rows*L.px,0,w.clase==='interior'?w.sale:0);U['uMurTex'+i].value=m.tex;i++;}
  for(;i<MURALES.cerca;i++)U['uMurTex'+i].value=VACIA;U.uMurN.value=cerca.length;
  for(const m of murales)if(m.mesh)m.mesh.visible=delSolo(m)&&!nuevos.has(m)&&!tapadas.has(m.numero);
  for(const m of propios)if(m.mesh)m.mesh.visible=delSolo(m)&&!nuevos.has(m)&&!ocultas?.has(m.numero);/* (el borrador que no cabe en el proyector, en su lámina —2026-12-15—) */proyectados=nuevos;vistosPropios=propios.filter(m=>nuevos.has(m)||m.mesh?.visible).length;return cerca.length;};
 return {group,update,senalar,marcar,mostrar,zonaDe,vestir,setMurales,setPropios,setOcultas,acercar,setSolo:l=>{solo=l;},get zona(){return zona;},get proyectados(){return proyectados.size;},get propios(){return propios.length;},get vistosPropios(){return vistosPropios;},get planosMezclados(){/* (planos con una pared proyectada y otra en su lámina: la línea entre las dos —para las pruebas—) */const P=new Map();for(const m of [...murales,...propios]){const k=planoDe(m.M),e=P.get(k)||{p:0,l:0};if(proyectados.has(m))e.p++;else if(m.mesh?.visible)e.l++;P.set(k,e);}let n=0;for(const e of P.values())if(e.p&&e.l)n++;return n;},ocultar:()=>mostrar(null),get actual(){return actual;},uniforms:U,dispose(){U.uLienzoOn.value=0;}};}

// El letrero de una pared: qué es, cuánto mide y su grilla.
export function textoPared(w,P=null,fija=false){if(!w)return null;const V=lienzoVisible(w),m=v=>v.toFixed(1).replace('.',',');
 return {titulo:fija?'Pared elegida para pixel art':'Pared para pixel art',sub:`${m(V.u1-V.u0)} × ${m(V.y1-V.y0)} m · ${V.cols} × ${V.rows} píxeles · n.º ${w.numero||w.id}${P?` · píxel ${P.c+1}, ${P.f+1}`:''}`};}
