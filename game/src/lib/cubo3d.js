// EL JUGADOR ES UN CUBO (2026-12-03, Miguel: «no le veo la necesidad de que sean tan definidos y que tengan tantas animaciones… que un
// usuario sea un cuadrado con un color… y que puedan pintarle la cara… cuando son cientos de jugadores viendo una obra que hizo alguien…
// termina fallando por cosas que quizás el usuario no quiere ver»).
// SIN BRAZOS Y CON SEIS CARAS (2026-12-05, Miguel: personalizar «sin elevar la cantidad de polígonos y sin ponerle piernas ni brazos»;
// revisado con Neon —mejoras-3d/cubo.md—): un cubo de CUBO.lado m, 12 triángulos, con las seis caras pintables en UN lienzo de
// CUBO.ancho × CUBO.alto px —3 × 2 caras de CUBO.pixeles—: así todos los jugadores caben en un atlas compartido y se dibujan en una sola
// malla (views/demo/presencia.js). Antes: cubo y dos brazos, 36 triángulos, y 9 llamadas de dibujo por jugador (un material por cara).
// Sin esqueleto ni animaciones: al caminar se mece.
// EL BLOQUE ALTO (2026-12-05, Miguel: «bloque alto» —casi sólo cabeza y ropa, sin brazos ni piernas—): base cuadrada de CUBO.lado y
// CUBO.alto de alto, el doble; sigue siendo una caja de 12 triángulos. La mitad de arriba es la cabeza; la de abajo, la ropa.
import * as THREE from 'three';
import {DISENO,CARAS,LADOS,CUELLO,aRGBA,deTextoDiseno,colorBaseDe} from '../engine/cubo-diseno.js';

// lado: el ancho del bloque (m); altura: su alto (m); piso: cuánto flota sobre el piso; pixeles: el ancho de cada cara en el lienzo; ancho × alto:
// el lienzo entero
export const CUBO={lado:.75,altura:1.5,piso:.15,pixeles:DISENO.cara,ancho:DISENO.ancho,alto:DISENO.alto,mece:{alto:.05,paso:9}};
// (en qué casilla del lienzo va cada cara: engine/cubo-diseno.js CARAS —el frente +z, la espalda −z, la tapa +y—)
export {CARAS};

// (el color, del nombre: un tono por jugador, con la saturación y la luz de un color vivo pero no chillón)
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h;};
export const colorDe=nombre=>new THREE.Color().setHSL((hash(nombre||'')%360)/360,.55,.55);

// La geometría: un BoxGeometry de un solo grupo (una llamada de dibujo) con el uv de cada cara llevado a su casilla del lienzo. Medio
// píxel adentro de cada casilla: con NearestFilter, el borde de una cara no toma el color de la vecina.
let geo6=null;
export function geoCubo6(){if(geo6)return geo6;const C=CUBO,g=new THREE.BoxGeometry(C.lado,C.altura,C.lado),uv=g.attributes.uv;
 for(let i=0;i<6;i++){const K=CARAS[i],mu=.5/K.w,mv=.5/K.h;for(let v=i*4;v<i*4+4;v++){const u0=mu+uv.getX(v)*(1-2*mu),v0=mv+uv.getY(v)*(1-2*mv);
  uv.setXY(v,(K.x+u0*K.w)/C.ancho,1-(K.y+(1-v0)*K.h)/C.alto);}}
 g.clearGroups();g.addGroup(0,g.index.count,0);uv.needsUpdate=true;geo6=g;return g;}

// Los píxeles de un cubo (RGBA, CUBO.ancho × CUBO.alto, la fila 0 abajo como una DataTexture): pinta(c, x, y, color) pinta el píxel (x, y) de
// la cara c —x de izquierda a derecha, y de arriba abajo, mirándola de frente—.
export function pixelesCubo(){const C=CUBO,d=new Uint8Array(C.ancho*C.alto*4);
 const pinta=(c,x,y,col)=>{const K=CARAS[c],px=K.x+x,py=C.alto-1-(K.y+y),i=(py*C.ancho+px)*4;d[i]=col[0];d[i+1]=col[1];d[i+2]=col[2];d[i+3]=col[3]??255;};
 const llena=(c,col,y0=0)=>{const K=CARAS[c];for(let y=y0;y<K.h;y++)for(let x=0;x<K.w;x++)pinta(c,x,y,col);};
 return {d,pinta,llena};}
const rgb=c=>[Math.round(c.r*255),Math.round(c.g*255),Math.round(c.b*255),255];
// El bloque de fábrica: la cabeza del color del nombre, con dos ojos y una boca en el mismo color más oscuro; la ropa, del mismo color un poco
// más oscuro (que se lea como una camiseta).
const OJO=['.###.','#.###','#####','#####','#####','.###.'];
const BOCA=['##########','.########.'];
export function pixelesDeFabrica(nombre){const col=colorDe(nombre),P=pixelesCubo(),base=rgb(col),osc=rgb(col.clone().multiplyScalar(.35)),U=CUBO.pixeles/32;
 const ropa=rgb(col.clone().multiplyScalar(.72));for(let c=0;c<6;c++)P.llena(c,base);for(const c of LADOS)P.llena(c,ropa,CUELLO);P.llena(3,ropa);
 // (dibujados en 32 unidades por cara: cada «#» es U × U píxeles)
 const dib=(filas,x0,y0)=>filas.forEach((f,y)=>[...f].forEach((b,x)=>{if(b==='#')for(let j=0;j<U;j++)for(let i=0;i<U;i++)P.pinta(4,(x0+x)*U+i,(y0+y)*U+j,osc);}));
 dib(OJO,7,9);dib(OJO,20,9);dib(BOCA,11,21);
 return P.d;}

// Los píxeles de un diseño guardado (engine/cubo-diseno.js: su texto o el diseño ya leído), con el color del nombre como base; sin
// diseño, o si no se entiende, el de fábrica.
export function pixelesDeDiseno(diseno,nombre){const D=typeof diseno==='string'?deTextoDiseno(diseno):diseno;return D?aRGBA(D,'#'+colorDe(nombre).getHexString()):pixelesDeFabrica(nombre);}
export function colorBaseCubo(diseno,nombre){const D=typeof diseno==='string'?deTextoDiseno(diseno):diseno;return D?.base?new THREE.Color(colorBaseDe(D,'#ffffff')):colorDe(nombre);}
// Una textura de un cubo solo (el avatar propio, el estudio): los píxeles en una DataTexture sin suavizado.
export function texturaCubo(d){const t=new THREE.DataTexture(d,CUBO.ancho,CUBO.alto,THREE.RGBAFormat);t.colorSpace=THREE.SRGBColorSpace;t.magFilter=t.minFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t;}

// El cubo suelto (el avatar del jugador, en carga.js; acciones3d lo sienta y lo acuesta): una malla, un material, una textura.
export function makeCubo(nombre){const color=colorDe(nombre),holder=new THREE.Group(),tex=texturaCubo(pixelesDeFabrica(nombre)),mat=new THREE.MeshLambertMaterial({map:tex});
 const cuerpo=new THREE.Mesh(geoCubo6(),mat);cuerpo.position.y=CUBO.piso+CUBO.altura/2;cuerpo.castShadow=true;holder.add(cuerpo);holder.userData.cubo=true;
 return {holder,cuerpo,color,tex,fase:0,dispose(){tex.dispose();mat.dispose();}};}

// cambiarle el diseño a un cubo suelto (el propio, al guardarlo en el editor o al leerlo del servidor)
export function ponerDiseno(c,diseno,nombre){c.tex.image.data.set(pixelesDeDiseno(diseno,nombre));c.tex.needsUpdate=true;}
// el mecerse al caminar: cuánto sube el cubo en la fase f (a: cuánto pesa, 0 quieto … 1 andando)
export const meceDe=(f,a=1)=>Math.abs(Math.sin(f))*CUBO.mece.alto*a;
// la fase avanza al caminar; quieto vuelve a su lugar
export function faseCubo(c,anda,dt){if(anda)c.fase+=dt*CUBO.mece.paso;else c.fase*=Math.max(0,1-dt*8);return anda?1:Math.min(1,Math.abs(Math.sin(c.fase)));}
// El cubo suelto se mece; el que no se ve no se mueve (2026-12-05, Neon: se animaba igual estando oculto)
export function moverCubo(c,anda,dt){if(c.oculto)return;const a=faseCubo(c,anda,dt);c.cuerpo.position.y=CUBO.piso+CUBO.altura/2+meceDe(c.fase,a);}
