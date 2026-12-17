// LAS TEXTURAS DE LAS FACHADAS EN EL 3D (2026-11-21, Miguel: «las fachadas están muy planas, que tengan textura, más
// bonitas; hacé varias»).
//
// En octubre las fachadas pasaron a color plano (LOWPOLY: sin las fotos del paquete). Esto les devuelve material sin
// volver a las fotos: cada textura se DIBUJA acá, en un lienzo, y es sólo claro-oscuro —casi blanca, con las juntas y el
// grano más oscuros—. Al multiplicarse por el color del edificio, la pared conserva su color del plano y gana el dibujo
// del ladrillo, la piedra o la tablilla; la misma imagen sirve de relieve (las juntas hundidas) para que el sol las marque.
// Una baldosa mide LADO metros y se repite; las medidas son las de obra (un ladrillo de 24 × 6 cm, un sillar de 50 × 25).
import * as THREE from 'three';

export const TEXTURAS3D={on:false,/* (2026-11-28, Miguel: «eliminá todas las texturas del juego»: color plano; el interruptor queda) */LADO:2,PX:256};
const rnd=s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296);
const gris=v=>{const n=Math.max(0,Math.min(255,Math.round(v*255)));return `rgb(${n},${n},${n})`;};
// (el grano: puntitos apenas más claros o más oscuros, para que ninguna superficie sea un color exacto)
const grano=(g,P,r,n,d)=>{for(let i=0;i<n;i++){g.fillStyle=gris(.94+(r()-.5)*d);g.globalAlpha=.5;g.fillRect(r()*P,r()*P,1+r()*2,1+r()*2);}g.globalAlpha=1;};

const DIBUJOS={
 // ladrillo a la vista: hiladas de 6,25 cm, ladrillos de 25 cm trabados a media pieza, la junta hundida
 ladrillo(g,P,r){g.fillStyle=gris(.70);g.fillRect(0,0,P,P);const h=P/32,w=P/8;for(let j=0;j<32;j++)for(let i=-1;i<8;i++){const x=i*w+(j%2?w/2:0);g.fillStyle=gris(.86+r()*.14);g.fillRect(x+1,j*h+1,w-1,h-1);}grano(g,P,r,900,.12);},
 // ladrillo pintado: el mismo aparejo, casi tapado por la pintura
 ladrillo_pintado(g,P,r){g.fillStyle=gris(.88);g.fillRect(0,0,P,P);const h=P/32,w=P/8;for(let j=0;j<32;j++)for(let i=-1;i<8;i++){const x=i*w+(j%2?w/2:0);g.fillStyle=gris(.95+r()*.05);g.fillRect(x+1,j*h+1,w-1,h-1);}grano(g,P,r,500,.06);},
 // sillar: bloques de piedra de 50 × 25 cm, con la junta marcada y cada bloque de un tono
 sillar(g,P,r){g.fillStyle=gris(.79);g.fillRect(0,0,P,P);const h=P/8,w=P/4;for(let j=0;j<8;j++)for(let i=-1;i<4;i++){const x=i*w+(j%2?w/2:0);g.fillStyle=gris(.9+r()*.1);g.fillRect(x+1.5,j*h+1.5,w-3,h-3);g.fillStyle=gris(1);g.globalAlpha=.25;g.fillRect(x+1.5,j*h+1.5,w-3,2);g.globalAlpha=1;}grano(g,P,r,1400,.14);},
 // estuco: revoque fino, con manchas suaves y grano
 estuco(g,P,r){g.fillStyle=gris(.95);g.fillRect(0,0,P,P);for(let i=0;i<40;i++){const x=r()*P,y=r()*P,R=12+r()*30,G=g.createRadialGradient(x,y,0,x,y,R),v=.95+(r()-.5)*.1;G.addColorStop(0,gris(v));G.addColorStop(1,'rgba(242,242,242,0)');g.fillStyle=G;g.fillRect(x-R,y-R,2*R,2*R);}grano(g,P,r,2600,.12);},
 // panel: placas de 1 × 1 m con la junta abierta y un remache en cada esquina
 panel(g,P,r){g.fillStyle=gris(.66);g.fillRect(0,0,P,P);const w=P/2;for(let j=0;j<2;j++)for(let i=0;i<2;i++){g.fillStyle=gris(.92+r()*.08);g.fillRect(i*w+1.5,j*w+1.5,w-3,w-3);g.fillStyle=gris(.74);for(const [a,b] of [[.08,.08],[.92,.08],[.08,.92],[.92,.92]]){g.beginPath();g.arc(i*w+a*w,j*w+b*w,1.6,0,7);g.fill();}}grano(g,P,r,500,.05);},
 // hormigón a la vista: las tablas del encofrado cada 25 cm y los agujeros de los tensores
 hormigon(g,P,r){g.fillStyle=gris(.93);g.fillRect(0,0,P,P);const h=P/8;for(let j=0;j<8;j++){g.fillStyle=gris(.9+r()*.08);g.fillRect(0,j*h+1,P,h-1);g.fillStyle=gris(.8);g.fillRect(0,j*h,P,1);}g.fillStyle=gris(.7);for(const x of [.25,.75])for(const y of [.25,.75]){g.beginPath();g.arc(x*P,y*P,2.2,0,7);g.fill();}grano(g,P,r,1800,.1);},
 // tablilla: tablas horizontales de 16,7 cm solapadas; la de arriba le hace sombra a la de abajo
 tablilla(g,P,r){const h=P/12;for(let j=0;j<12;j++){const G=g.createLinearGradient(0,j*h,0,(j+1)*h),v=.93+r()*.06;G.addColorStop(0,gris(.72));G.addColorStop(.14,gris(v));G.addColorStop(1,gris(v-.05));g.fillStyle=G;g.fillRect(0,j*h,P,h);}grano(g,P,r,700,.06);},
 // ---- techos y zócalo (2026-11-21, «que la ciudad se vea bien bonita») ----
 // pizarra: escamas de 25 × 20 cm en hiladas trabadas, cada una con su tono y la sombra de la de arriba
 pizarra(g,P,r){g.fillStyle=gris(.7);g.fillRect(0,0,P,P);const h=P/10,w=P/8;for(let j=0;j<10;j++)for(let i=-1;i<8;i++){const x=i*w+(j%2?w/2:0),v=.84+r()*.16;g.fillStyle=gris(v);g.fillRect(x+1,j*h+1,w-1.5,h-1);g.fillStyle=gris(.66);g.globalAlpha=.55;g.fillRect(x+1,j*h+1,w-1.5,2.5);g.globalAlpha=1;}grano(g,P,r,700,.1);},
 // azotea: la membrana en rollos de 1 m, con la junta apenas marcada, y gravilla
 azotea(g,P,r){g.fillStyle=gris(.92);g.fillRect(0,0,P,P);for(let i=0;i<2;i++){g.fillStyle=gris(.88+r()*.1);g.fillRect(i*P/2+2,0,P/2-2,P);g.fillStyle=gris(.7);g.fillRect(i*P/2,0,2,P);}for(let i=0;i<7000;i++){g.fillStyle=gris(.74+r()*.26);g.fillRect(r()*P,r()*P,1.6,1.6);}},
 // zócalo: piedra en bloques desiguales, en hiladas de 20 cm, con la junta honda
 zocalo(g,P,r){g.fillStyle=gris(.62);g.fillRect(0,0,P,P);const h=P/10;for(let j=0;j<10;j++){let x=-r()*P/8;while(x<P){const w=P/10+r()*P/7;g.fillStyle=gris(.84+r()*.16);g.fillRect(x+1.5,j*h+1.5,w-3,h-3);g.fillStyle=gris(1);g.globalAlpha=.22;g.fillRect(x+1.5,j*h+1.5,w-3,2);g.globalAlpha=1;x+=w;}}grano(g,P,r,1500,.14);},
};
export const NOMBRES_TEXTURA=Object.keys(DIBUJOS);

const hechas=new Map();
// EL PAÑETE (2026-12-15, Miguel: «una textura estilo corrugosa, como cuando alguien pañeta, que queda grumosa… una sola textura para todo,
// todo, todo»): Painted Plaster 017 de ambientCG (CC0, ambientcg.com/a/PaintedPlaster017), a 512 px —public/texturas—: panete.jpg es su
// color en gris casi blanco (se multiplica por el color de la pared: no lo cambia) y panete-relieve.jpg su relieve (normal GL), que el sol
// marca. Va en las paredes de afuera de todos los edificios —downtown3d.js— y de todas las casas —vivienda3d.js—, sin TEXTURAS3D (que
// devolvería las tablas y las tejas dibujadas). lado: cuántos metros de pared cubre una vez; relieve: cuánto se hunde.
export const PANETE={on:true,lado:1.6,relieve:.8,color:'/texturas/panete.jpg',normal:'/texturas/panete-relieve.jpg'};
const panetes=new Map();let cargador=null;
// (las dos texturas, repetidas `repetir` veces por unidad de las coordenadas de la malla; una por repetición, compartidas)
export function texturaPanete(repetir=1){if(panetes.has(repetir))return panetes.get(repetir);cargador||=new THREE.TextureLoader();
 const una=(url,srgb)=>{const t=cargador.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repetir,repetir);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;};
 const T={map:una(PANETE.color,true),normalMap:una(PANETE.normal,false),normalScale:new THREE.Vector2(PANETE.relieve,PANETE.relieve)};panetes.set(repetir,T);return T;}
// LO PINTADO, CON EL PAÑETE DE SU PARED (2026-12-15, Miguel: «que la textura de la pared se plasme por detrás del diseño… se ve raro, como
// si lo pintado arreglara la pared y se pierde esa textura de grietas»): la lámina de lo pintado —lib/grafitis3d.js— lleva el mismo pañete,
// en las mismas coordenadas del mundo que la pared de atrás —uvDelMundo, en metros / PANETE.lado— por un segundo juego de coordenadas
// (uv1): su relieve, el mapa de normales; su grano y sus grietas multiplican el color pintado, como en la pared.
let panete1=null;
export function texturaPaneteUv1(){if(panete1)return panete1;const T=texturaPanete(1),una=t=>{const c=t.clone();c.channel=1;c.repeat.set(1,1);return c;};
 panete1={map:una(T.map),normalMap:una(T.normalMap),normalScale:T.normalScale};return panete1;}
// (las coordenadas uv1 de una malla ya en su lugar —matriz: la suya—, como las de uvDelMundo: a lo largo de la pared y hacia arriba)
export function uv1DelMundo(geo,matriz){const p=geo.attributes.position,n=new THREE.Vector3(),v=new THREE.Vector3(),k=1/PANETE.lado,uv=new Float32Array(p.count*2);
 const nm=new THREE.Matrix3().getNormalMatrix(matriz),N=geo.attributes.normal;
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(matriz);n.fromBufferAttribute(N,i).applyMatrix3(nm);const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
  if(ay>ax&&ay>az){uv[i*2]=v.x*k;uv[i*2+1]=v.z*k;}else if(ax>az){uv[i*2]=v.z*k;uv[i*2+1]=v.y*k;}else{uv[i*2]=v.x*k;uv[i*2+1]=v.y*k;}}
 geo.setAttribute('uv1',new THREE.BufferAttribute(uv,2));return geo;}
// (el pañete en el material de una lámina pintada: el relieve por su normalMap y el grano multiplicando el color, los dos por uv1)
export function laminaConPanete(m){if(!PANETE.on)return m;const T=texturaPaneteUv1(),prev=m.onBeforeCompile;m.normalMap=T.normalMap;m.normalScale=T.normalScale;m.userData.panete=true;
 m.onBeforeCompile=function(sh,r){prev?.call(this,sh,r);sh.uniforms.uPaneteGris={value:T.map};
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uPaneteGris;').replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=texture2D(uPaneteGris,vNormalMapUv).rgb;');};
 const k0=m.customProgramCacheKey;m.customProgramCacheKey=function(){return (k0?k0.call(this):'')+'|panete-lamina';};return m;}
// (le pone el pañete a un material: las coordenadas de su malla van por `metros` metros cada unidad)
export function conPanete(m,metros){const T=texturaPanete(metros/PANETE.lado);m.map=T.map;m.normalMap=T.normalMap;m.normalScale=T.normalScale;m.userData.panete=true;return m;}
// LA MADERA Y LA TEJA (2026-12-15, Miguel: «textura de madera… de tejado… las puertas de madera»): como el pañete, de ambientCG (CC0;
// Wood049 y RoofingTiles006, preparadas en gris a 512 px —la madera, girada para que la veta vaya a lo alto—). El gris multiplica el color
// de la pieza —la puerta de su edificio, el techo—: la de madera natural se ve madera; la pintada, madera pintada. lado: los metros que
// cubre una repetición.
export const ACABADOS={madera:{on:true,lado:1.1,relieve:.9,color:'/texturas/madera.jpg',normal:'/texturas/madera-relieve.jpg'},
 teja:{on:true,lado:2.4,relieve:1.2,color:'/texturas/teja.jpg',normal:'/texturas/teja-relieve.jpg'}};
const acabados=new Map();
export function texturaAcabado(nombre,ru=1,rv=ru){const k=nombre+'|'+ru+'|'+rv;if(acabados.has(k))return acabados.get(k);const A=ACABADOS[nombre];cargador||=new THREE.TextureLoader();
 const una=(url,srgb)=>{const t=cargador.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(ru,rv);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;};
 const T={map:una(A.color,true),normalMap:una(A.normal,false),normalScale:new THREE.Vector2(A.relieve,A.relieve)};acabados.set(k,T);return T;}
// (le pone un acabado a un material: sus coordenadas van por `metros` metros cada unidad —o ru, rv repeticiones por unidad, si se dan—)
export function conAcabado(m,nombre,metros=1,rv=null){const A=ACABADOS[nombre];if(!A?.on)return m;const ru=rv==null?metros/A.lado:metros;const T=texturaAcabado(nombre,ru,rv??ru);
 m.map=T.map;m.normalMap=T.normalMap;m.normalScale=T.normalScale;m.userData.acabado=nombre;return m;}
export function texturaPared(nombre){if(hechas.has(nombre))return hechas.get(nombre);const P=TEXTURAS3D.PX,c=document.createElement('canvas');c.width=c.height=P;const g=c.getContext('2d');(DIBUJOS[nombre]||DIBUJOS.estuco)(g,P,rnd(NOMBRES_TEXTURA.indexOf(nombre)*7919+13));
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;hechas.set(nombre,t);return t;}

// Qué textura le toca a una pared: sale de su material (la familia de la fachada: ladrillo, piedra, metal) y de su color,
// para que dos edificios de la misma familia no sean siempre iguales. Sin azar: el mismo edificio, la misma textura.
const POR_MATERIAL={MI_RedBrick:['ladrillo','ladrillo','ladrillo_pintado','estuco'],MI_RedBrick_Pale:['ladrillo','estuco','tablilla','ladrillo_pintado'],MI_Concrete:['sillar','sillar','hormigon','estuco'],MI_Trim_MetalConcrete:['panel','hormigon','panel','tablilla'],MI_Trim:['estuco','sillar','ladrillo_pintado']};
export function texturaDe(material,color){const L=POR_MATERIAL[material];if(!L)return null;let h=2166136261;for(const ch of String(color||''))h=Math.imul(h^ch.charCodeAt(0),16777619);return L[(h>>>0)%L.length];}

// Los materiales que llevan siempre la misma textura, en todas sus piezas: la mansarda, la azotea y el zócalo.
export const TEXTURA_FIJA={MI_Roof_Slate:'pizarra',MI_Asphalt:'azotea',MI_Zocalo:'zocalo'};

// Las coordenadas de textura de una malla ya puesta en su lugar: por metros del mundo. En una pared, a lo largo de ella y
// hacia arriba; en una cara horizontal, en planta. Así el dibujo no se estira y sigue de una pieza a la de al lado.
export function uvDelMundo(geo){const p=geo.attributes.position.array,n=geo.attributes.normal.array,u=geo.attributes.uv.array,k=1/TEXTURAS3D.LADO,c=geo.attributes.position.count;
 for(let i=0;i<c;i++){const x=p[i*3],y=p[i*3+1],z=p[i*3+2],nx=Math.abs(n[i*3]),ny=Math.abs(n[i*3+1]),nz=Math.abs(n[i*3+2]);
  if(ny>nx&&ny>nz){u[i*2]=x*k;u[i*2+1]=z*k;}else if(nx>nz){u[i*2]=z*k;u[i*2+1]=y*k;}else{u[i*2]=x*k;u[i*2+1]=y*k;}}
 geo.attributes.uv.needsUpdate=true;return geo;}
