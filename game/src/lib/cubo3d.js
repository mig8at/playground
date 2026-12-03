// EL JUGADOR ES UN CUBO (2026-12-03, Miguel: «no le veo la necesidad de que sean tan definidos y que tengan tantas animaciones… que un
// usuario sea un cuadrado con un color… y que puedan pintarle la cara y que puedan pintarle los brazos… cuando son cientos de jugadores
// viendo una obra que hizo alguien… termina fallando por cosas que quizás el usuario no quiere ver»).
// Un cubo de CUBO.lado m de un color, con la cara pintable al frente —un lienzo de CUBO.pixeles × CUBO.pixeles: lo que se pinte ahí se ve
// tal cual, en píxeles— y dos brazos, cada uno con su lienzo. Sin esqueleto ni animaciones: al caminar se mece y los brazos van y vienen.
// Pocas piezas: un cubo y dos cajas —36 triángulos— con tres texturas chicas. makeCubo(nombre) arma uno con el color sacado del nombre
// (el mismo jugador, el mismo color); moverCubo(c, anda, dt) lo mece.
import * as THREE from 'three';

export const CUBO={lado:.9,alto:.25,brazo:{ancho:.18,largo:.62},pixeles:16,mece:{alto:.06,paso:9,brazos:.55}};

// (el color, del nombre: un tono por jugador, con la saturación y la luz de un color vivo pero no chillón)
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h;};
export const colorDe=nombre=>new THREE.Color().setHSL((hash(nombre||'')%360)/360,.55,.55);

// un lienzo de n × n píxeles, con su textura sin suavizado (el pixel art se ve en cuadros)
export function lienzo(n=CUBO.pixeles,fondo='#ffffff'){const cv=document.createElement('canvas');cv.width=cv.height=n;const g=cv.getContext('2d');g.fillStyle=fondo;g.fillRect(0,0,n,n);
 const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;return {cv,g,tex};}

// la cara de fábrica: dos ojos y una boca, en el color del cubo un poco más oscuro, sobre el color del cubo
function caraDeFabrica(L,color){const n=L.cv.width,g=L.g,osc='#'+color.clone().multiplyScalar(.35).getHexString();g.fillStyle='#'+color.getHexString();g.fillRect(0,0,n,n);
 g.fillStyle=osc;const u=n/16;g.fillRect(4*u,5*u,2*u,3*u);g.fillRect(10*u,5*u,2*u,3*u);g.fillRect(5*u,11*u,6*u,u);L.tex.needsUpdate=true;}

export function makeCubo(nombre){const color=colorDe(nombre),holder=new THREE.Group(),C=CUBO,own=[];
 const liso=new THREE.MeshLambertMaterial({color});own.push(liso);
 // (la cara, en la de adelante: +z mira hacia donde camina el cubo —rotation.y como los personajes—)
 const cara=lienzo();caraDeFabrica(cara,color);const mCara=new THREE.MeshLambertMaterial({map:cara.tex});own.push(cara.tex,mCara);
 const geo=new THREE.BoxGeometry(C.lado,C.lado,C.lado);own.push(geo);
 const cuerpo=new THREE.Mesh(geo,[liso,liso,liso,liso,mCara,liso]);cuerpo.position.y=C.alto+C.lado/2;cuerpo.castShadow=true;holder.add(cuerpo);
 // (los brazos: del hombro —arriba del costado— hacia abajo; cada uno con su lienzo, del color del cubo)
 const brazos=[-1,1].map(s=>{const L=lienzo(8,'#'+color.getHexString()),m=new THREE.MeshLambertMaterial({map:L.tex}),g=new THREE.BoxGeometry(C.brazo.ancho,C.brazo.largo,C.brazo.ancho);g.translate(0,-C.brazo.largo/2,0);own.push(L.tex,m,g);
  const hombro=new THREE.Group();hombro.position.set(s*(C.lado/2+C.brazo.ancho/2+.01),C.alto+C.lado*.85,0);const b=new THREE.Mesh(g,m);b.castShadow=true;hombro.add(b);holder.add(hombro);return {hombro,lienzo:L};});
 holder.userData.cubo=true;
 return {holder,cuerpo,brazos,cara,color,fase:0,
  dispose(){for(const o of own)o.dispose?.();}};}

// el mecerse al caminar: el cuerpo sube y baja a cada paso y los brazos van y vienen; quieto, vuelve a su lugar
export function moverCubo(c,anda,dt){const M=CUBO.mece;if(anda)c.fase+=dt*M.paso;else c.fase*=Math.max(0,1-dt*8);
 const a=anda?1:Math.min(1,Math.abs(Math.sin(c.fase)));c.cuerpo.position.y=CUBO.alto+CUBO.lado/2+Math.abs(Math.sin(c.fase))*M.alto*a;
 c.brazos[0].hombro.rotation.x=Math.sin(c.fase)*M.brazos*a;c.brazos[1].hombro.rotation.x=-Math.sin(c.fase)*M.brazos*a;}
