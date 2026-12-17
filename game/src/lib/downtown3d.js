/* Los edificios de la ciudad de /demo, armados con piezas del «Downtown City MegaKit» de Quaternius (CC0, versión
   Standard, public/models/downtown). Cada pieza de pared mide 2 m (o 4 m) de ancho y 3 m de alto, con el frente hacia +z
   en z=0 y la cara interior 20 cm hacia adentro: dos piezas cubren un lado de una casilla (4 m) y una pieza es un piso.

   Las texturas del paquete vienen a 2048 px con tres mapas por material; acá se usan copias de 1024 px en JPG
   (public/models/downtown/web/, hechas con sips) y sin el mapa ORM: pesan unas 20 veces menos. Al leer cada .gltf se le
   pasa una imagen vacía en lugar de sus PNG, y los materiales se arman una sola vez, compartidos por todas las piezas.

   Los edificios son huecos y tienen sus pisos de verdad (vacíos): las piezas de «interior falso» que van detrás del
   vidrio no se dibujan, así que por las ventanas se ve hacia afuera y hacia adentro, y entra la luz. De noche algunos
   pisos quedan encendidos: su vidrio brilla cálido. */
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FACADE_PIECES} from '../engine/fachada.js';
import {TEXTURAS3D,TEXTURA_FIJA,texturaPared,texturaDe,uvDelMundo,PANETE,conPanete,ACABADOS,conAcabado} from './texturas3d.js';
import {ACABADO,ES_DE_FACHADA,piezaLowPoly,medidasDePartes,PARED,PUERTA_DOBLE,puertaDobleLowPoly,MARQUESINA,marquesinaLowPoly,VENTANAL,ventanalLowPoly,ESCALINATA,escalinataLowPoly,ARQUETIPOS,PIEZA_ARQUETIPO} from './fachada3d.js';
import {VIDRIO_VENTANAL} from '../engine/fachada.js';
import {PUERTA} from '../engine/medidas.js';
import {PELICULA} from '../engine/cortinas.js';
import {COLOR,armonizar} from '../engine/colores.js';
import {NIEBLA_DETALLE,umbralDetalle} from './niebla-detalle.js';

const BASE='/models/downtown/Exports/'+encodeURIComponent('glTF (Godot)')+'/',WEB='/models/downtown/web/';
const BLANK='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

// Estilos de fachada: qué pieza va en la planta baja (vidriera o pared), en la puerta, en los pisos de arriba (cada
// opción con su ancho), en un muro ciego, en la cornisa y en las esquinas.
export const STYLES={
 ladrillo:{ground:[['Metal_FirstFloor_Window',2],['Brick_BottomTrim',2]],door:'DoorFrame_Wooden',
  upper:[[['Brick_Window_Trim',2]],[['Brick_Window_Trim_Single',2]],[['Brick_Window_Trim',2],['Brick_Plain_3',2]]],plain:['Brick_Plain_3',2],plain2:'Brick_Plain_3',single:'Brick_Window_Trim_Single',cornice:'Cornice_Brick_Center',column:'Trim_Column_Center',leaf:'Door_1'},
 claro:{ground:[['Metal_FirstFloor_Window',2],['Trim_FirstFloor_Wall',2]],door:'DoorFrame_Trim',
  upper:[[['Brick_Window_Square_Single',2]],[['Brick_RedWhite_DoubleWindow',4]],[['Brick_Window_CurvedDouble',4]],[['Brick_Inset_Window_Curved',4]],[['Brick_Inset_Window',4]]],plain:['Brick_Inset',4],plain2:'Brick_TopTrim',single:'Brick_Window_Square_Single',cornice:'Cornice_Trim_Center',column:'Trim_Column_Center',leaf:'Door_3'},
 piedra:{ground:[['Trim_FirstFloor_Window_001',2],['Trim_FirstFloor_Wall',2]],door:'DoorFrame_Trim',
  upper:[[['Trim_Window',2]],[['Trim_Window',2],['Trim_Plain_3',2]]],plain:['Trim_Plain_3',2],plain2:'Trim_Plain_3',single:'Trim_Window',cornice:'Cornice_Trim_Center',column:'Trim_Column_Center',leaf:'Door_3',tint:true},
 metal:{ground:[['Metal_FirstFloor_Window',2],['Metal_FirstFloor_Wall',2]],door:'DoorFrame_Metal_Single',
  upper:[[['Metal_FullWindow',2]],[['Metal_Window_Half',2]],[['Metal_Window',4]]],plain:['Metal_Plain_3',2],plain2:'Metal_Plain_3',single:'Metal_FullWindow',cornice:'Cornice_Metal_Center',column:'Metal_Column_Center',leaf:'Door_2'},
};
const EXTRA=['Floor_4x4','Roof_4x4','Brick_InteriorWall_3','Brick_InteriorWall_1'];
const PIECES=[...new Set([...Object.values(STYLES).flatMap(s=>[...s.ground.map(g=>g[0]),s.door,...s.upper.flat().map(u=>u[0]),s.plain[0],s.plain2,s.single,s.cornice,s.column,s.leaf]),...EXTRA,...FACADE_PIECES])];

// Cada material del paquete: sus texturas (de web/) y cómo se ve sin el mapa ORM.
const MATS={
 MI_RedBrick:['T_RedBrick'],MI_RedBrick_Pale:['T_RedBrick'],MI_InteriorWall:['T_Concrete',{color:'#ece5d8',plain:true}],MI_Trim:['T_Trim'],MI_Trim_Dark:['T_Trim'],MI_Trim_Green:['T_Trim'],
 MI_Trim_MetalConcrete:['T_MetalConcrete',{metalness:.25,roughness:.6}],MI_Concrete:['T_Concrete'],MI_InteriorRoof:['T_Concrete',{color:'#f3efe7',plain:true}],MI_Asphalt:['T_Concrete_Asphalt',{normal:'T_Concrete'}],
 MI_InteriorFloor:['T_MarbleFloor',{roughness:.45}],MI_Roof_Slate:['T_RoofSlate'],MI_Ornaments:['T_Ornaments'],MI_Dirt:['T_Dirt'],
};
const BOUNCE_DAY='#6b665e',BOUNCE_PLAIN='#4d4840',BOUNCE_NIGHT='#1c1a17';
// LOWPOLY (2026-10-16, Miguel: «quitar todas las texturas y usar colores, acorde al estilo low poly»): cada material del
// paquete, un color plano con caras planas —sin la foto, sin el relieve (normalMap) ni el brillo por textura—; el tinte
// de cada edificio (sus colores del 2D, color.js) lo pinta tal cual. BASE: el color de cada material sin tinte.
// LA HOJA MACIZA (2026-12-15, Miguel: «las puertas, completamente de madera; no veo la necesidad de que todas tengan un vidrio… las únicas
// con vidrio, la venta de carros y la inmobiliaria»): cada hoja Door_N tiene su versión sin el vidrio —los tres paños hasta arriba—, de
// MI_Hoja, que town3d tiñe del color de la puerta del edificio. town3d VITRINA dice quién conserva el vidrio.
export const HOJA_MACIZA='_maciza';
export const LOWPOLY={on:true,BASE:{MI_RedBrick:'#d9765f',MI_RedBrick_Pale:'#e8a58f',MI_InteriorWall:'#ece5d8',MI_Trim:'#f4efe4',MI_Trim_Dark:'#5d6266',MI_Trim_Green:'#5f8f6a',
 MI_Trim_MetalConcrete:'#9aa3a8',MI_Concrete:'#c9c4bb',MI_InteriorRoof:'#f3efe7',MI_Asphalt:'#9b958d',MI_InteriorFloor:'#d8cdbd',MI_Roof_Slate:'#6e6a72',MI_Ornaments:'#f4efe4',MI_Dirt:'#8a7a62',MI_Marco:'#f4efe4',MI_Muro:'#c9c4bb',MI_Zocalo:'#5d6266',MI_Escalon:'#8a8580',MI_Hoja:'#8c5a35',MI_Blanco:'#f6f5f0',MI_Cruz:'#d0312d'}};

let cache=null;
export function loadDowntown(){
 if(cache)return cache;
 const manager=new THREE.LoadingManager();manager.setURLModifier(u=>/\.png$/i.test(u)?BLANK:u);
 const loader=new GLTFLoader(manager),pieces={};
 cache=Promise.all(PIECES.map(n=>loader.loadAsync(BASE+n+'.gltf').then(g=>{
  const parts=[];g.scene.updateMatrixWorld(true);
  g.scene.traverse(o=>{if(!o.isMesh)return;const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);
   for(const k of Object.keys(geo.attributes))if(!['position','normal','uv'].includes(k))geo.deleteAttribute(k);
   if(!geo.index)geo.setIndex([...Array(geo.attributes.position.count).keys()]);
   parts.push({geo,mat:o.material.name,color:o.material.color.clone()});});
  pieces[n]={parts};}).catch(()=>{})))
  .then(()=>{if(LOWPOLY.on){for(const n of Object.keys(pieces))if(ES_DE_FACHADA(n)){const orig=pieces[n];pieces[n]=lowPolyDe(n,orig);if(/^Door_\d$/.test(n))pieces[n+HOJA_MACIZA]=lowPolyDe(n,orig,null,{maciza:true});if(!/FirstFloor|Door/.test(n)&&orig.parts.some(p=>p.mat==='MI_Glass'))for(const a of ARQUETIPOS)pieces[PIEZA_ARQUETIPO(n,a)]=lowPolyDe(n,orig,a);}
   // (la puerta doble, una por material de muro: town3d.js la pide con el de su fachada)
   for(const m of PARED)pieces[PUERTA_DOBLE(m)]=deCajas(puertaDobleLowPoly(m,PUERTA.doble.ancho));
   for(const t of ['urgencias','hotel','portal'])pieces[MARQUESINA(t)]=deCajas(marquesinaLowPoly(t));
   pieces[ESCALINATA]=deCajas(escalinataLowPoly(),ESCALINATA);
   for(const m of PARED)pieces[VENTANAL(m)]=deCajas(ventanalLowPoly(m,VIDRIO_VENTANAL));}return Object.keys(pieces).length>=PIECES.length*.8?{pieces}:null;});
 return cache;
}

// La pieza low poly propia (fachada3d.js) en el formato del paquete: una geometría por material, con la misma huella.
// (maciza: la hoja de puerta sin su vidrio y de MI_Hoja —HOJA_MACIZA—)
function lowPolyDe(nombre,piece,arquetipo=null,{maciza=false}={}){
 const parts=piece.parts.filter(p=>!p.mat.startsWith('MI_FakeInterior')&&!(maciza&&p.mat==='MI_Glass')).map(p=>{p.geo.computeBoundingBox();const b=p.geo.boundingBox;return {mat:p.mat,box:{min:b.min.toArray(),max:b.max.toArray()}};});
 const cajas=piezaLowPoly(nombre,medidasDePartes(parts),arquetipo);if(!maciza)return deCajas(cajas,nombre);
 // (la madera de la hoja maciza: coordenadas en metros de la pieza —la cara de frente, x a lo ancho e y a lo alto; los cantos, a lo largo—,
 // así la veta corre a lo alto de cada paño y no se estira con su tamaño)
 const P=deCajas(cajas.map(c=>({...c,mat:'MI_Hoja'})),nombre+HOJA_MACIZA);for(const part of P.parts)uvPorMetros(part.geo);return P;}
function uvPorMetros(geo){const p=geo.attributes.position.array,n=geo.attributes.normal.array,u=geo.attributes.uv.array;
 for(let i=0;i<geo.attributes.position.count;i++){const x=p[i*3],y=p[i*3+1],z=p[i*3+2],nx=Math.abs(n[i*3]),ny=Math.abs(n[i*3+1]),nz=Math.abs(n[i*3+2]);
  if(ny>nx&&ny>nz){u[i*2]=x;u[i*2+1]=z;}else if(nx>nz){u[i*2]=z;u[i*2+1]=y;}else{u[i*2]=x;u[i*2+1]=y;}}
 geo.attributes.uv.needsUpdate=true;return geo;}
// (2026-11-21: las cajas de PARED —la capa de afuera del muro, de ACABADO.capa de espesor, o una columna entera— van
// aparte de las demás del mismo material, marcadas `pared`: son las que llevan textura —texturas3d.js—; un marco o una
// puerta del mismo material sigue liso)
const esPared=(c,columna)=>PARED.includes(c.mat)&&(columna||Math.abs(c.z1)<.02&&Math.abs(c.z1-c.z0-ACABADO.capa)<.02);
// (caras: las de la caja que se dibujan —fachada3d muro: sólo la que se ve—, en el orden de BoxGeometry: px nx py ny pz nz; sin
// ellas, las seis)
const CARAS=['px','nx','py','ny','pz','nz'];
function soloCaras(g,caras){const keep=CARAS.map(c=>caras.includes(c)),idx=g.index.array,out=[];for(const gr of g.groups)if(keep[gr.materialIndex])for(let i=gr.start;i<gr.start+gr.count;i++)out.push(idx[i]);
 g.setIndex(out);g.clearGroups();return g;}
// (EL PRISMA —2026-12-03, mejoras-3d/edificios.md §1—: una caja puede correr su cara de arriba o la de abajo —c.arriba / c.abajo, con
// x0, x1, z0 o z1 nuevos—: así salen el chaflán de una cornisa, una ménsula o un botaguas, con los mismos 12 triángulos. Las caras de una
// BoxGeometry no comparten vértices: cada una queda plana, con su normal)
function prisma(g,c){const P=g.attributes.position,ym=(c.y0+c.y1)/2,xm=(c.x0+c.x1)/2,zm=(c.z0+c.z1)/2;
 for(let i=0;i<P.count;i++){const t=P.getY(i)>ym?c.arriba:c.abajo;if(!t)continue;
  if(t.x0!=null&&P.getX(i)<xm)P.setX(i,t.x0);if(t.x1!=null&&P.getX(i)>xm)P.setX(i,t.x1);if(t.z0!=null&&P.getZ(i)<zm)P.setZ(i,t.z0);if(t.z1!=null&&P.getZ(i)>zm)P.setZ(i,t.z1);}
 g.computeVertexNormals();return g;}
// (EL OCTÓGONO —2026-12-03, mejoras-3d/edificios.md §3—: la columna de esquina deja de ser un cuadrado: un octógono regular INSCRITO en la
// misma caja —sus caras rectas caen en los lados de la caja; las esquinas, achaflanadas 12 cm en una de 42—, así no crece ni se acerca a
// las ventanas. c.abierto: sin tapas —el fuste de los pisos de en medio—)
function octogono(c){const a=Math.min(c.x1-c.x0,c.z1-c.z0)/2,g=new THREE.CylinderGeometry(a/Math.cos(Math.PI/8),a/Math.cos(Math.PI/8),c.y1-c.y0,8,1,!!c.abierto);
 g.rotateY(Math.PI/8);g.translate((c.x0+c.x1)/2,(c.y0+c.y1)/2,(c.z0+c.z1)/2);g.clearGroups();return g;}
function deCajas(cajas,nombre=''){const porMat=new Map(),columna=/Column/.test(nombre);
 for(const c of cajas){const g00=c.octo?octogono(c):new THREE.BoxGeometry(c.x1-c.x0,c.y1-c.y0,c.z1-c.z0).translate((c.x0+c.x1)/2,(c.y0+c.y1)/2,(c.z0+c.z1)/2),g0=c.arriba||c.abajo?prisma(g00,c):g00,g=c.caras&&!c.octo?soloCaras(g0,c.caras):g0,k=c.mat+(esPared(c,columna)?'§pared':'');(porMat.get(k)||porMat.set(k,[]).get(k)).push(g);}
 return {parts:[...porMat].map(([k,gs])=>{const geo=mergeGeometries(gs,false);for(const g of gs)g.dispose();const [mat,pared]=k.split('§');return {geo,mat,pared:!!pared,color:new THREE.Color('#ffffff')};}),lowpoly:true,cajas};}

function textures(){
 const tl=new THREE.TextureLoader(),seen=new Map();
 // Versión en gris claro de una textura (para pintar el ladrillo de cualquier color sin perder su dibujo).
 const gray=name=>{const key=name+'#gris';if(seen.has(key))return seen.get(key);const t=new THREE.Texture();t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
  new THREE.ImageLoader().load(WEB+name+'.jpg',img=>{const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);
   // El gris se normaliza a un brillo promedio de 82 % (con el dibujo de la textura): así el color que se pinta sale como
   // es, en vez de oscurecido por una textura de gris medio.
   const d=g.getImageData(0,0,c.width,c.height),a=d.data;let sum=0;for(let i=0;i<a.length;i+=4)sum+=(a[i]*.3+a[i+1]*.59+a[i+2]*.11)/255;const mean=sum/(a.length/4)||.5;
   for(let i=0;i<a.length;i+=4){const l=(a[i]*.3+a[i+1]*.59+a[i+2]*.11)/255,v=Math.min(255,(.82+(l-mean)*.9)*255);a[i]=a[i+1]=a[i+2]=v;}
   g.putImageData(d,0,0);t.image=c;t.needsUpdate=true;});seen.set(key,t);return t;};
 const get=(name,srgb=true)=>{if(seen.has(name))return seen.get(name);const t=tl.load(WEB+name+'.jpg');t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;
  if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;seen.set(name,t);return t;};
 get.gray=gray;return get;
}

/* items: [{piece, x, y, z, ry, tint?, lit?}]. Junta las piezas en una malla por material (y por tinte o encendido) y
   opcionalmente por zona de la ciudad (DOWNTOWN.zona m de lado), para que el motor descarte las que quedan fuera de la
   vista. */
// Medido (2026-10-11, 31337, cuatro vistas): zonas de 60 m (251 mallas) o 30 m (667) dibujan MÁS LENTO que una sola
// (38 mallas): las llamadas de dibujo de más cuestan más que los triángulos que se ahorran. Queda apagado (null).
export const DOWNTOWN={zona:null};
// El vidrio de una ventana según su estado: [color, alfa]. Cerrada, la película lechosa —engine/cortinas.js PELICULA—, opaca;
// abierta, el vidrio claro —engine/colores.js—; rojo y azul, la marca de lo que se ve (?portales=1): roja, abierta y vista —su
// interior se arma—; azul, abierta a la vista pero tapada por otro edificio; amarilla, a la vista pero tan chica en la pantalla que no vale la pena
// armar su interior (engine/portales.js pxMin).
export const VIDRIO={cerrada:[PELICULA.color,1],abierta:[COLOR.material.vidrio,.28],rojo:['#ff2a2a',.55],azul:['#2a7bff',.55],amarillo:['#ffc21a',.55]};
// El color de una pieza para un material: tint es un color (todo), {c, on} (el color en esos materiales) o {zones:
// [[color, materiales], …]} (pared, molduras y carpintería de fachada.js).
export const tintOf=(tint,mat)=>{if(!tint)return null;if(typeof tint==='string')return tint;if(tint.zones){for(const [c,on] of tint.zones)if(c&&on.includes(mat))return c;return null;}return tint.on?.includes(mat)?tint.c:null;};
// Las piezas de un balde, cada una con su matriz, en una sola geometría (2026-10-14): se transforman directo al arreglo
// final, sin clonar cada pieza y después copiarlas otra vez al juntar (así era la mitad del armado de la ciudad: ~340 ms).
// Las piezas del paquete traen posición, normal y uv, indexadas; si alguna no, va por el camino de siempre.
const SIMPLE=g=>g.index&&!Object.keys(g.morphAttributes).length&&Object.keys(g.attributes).length===3&&['position','normal','uv'].every(k=>{const a=g.attributes[k];return a&&!a.isInterleavedBufferAttribute&&a.array instanceof Float32Array;});
// JUNTAR LOS TRAMOS (2026-11-24, Miguel: «juntar tramos de pared»): cada módulo de fachada trae su pedazo de cara —un rectángulo de
// 2 m por piso— y una pared de 10 módulos seguidos eran 10 rectángulos en el mismo plano. Después de juntar las piezas de un lote
// y un material (bake), fusionarCoplanares busca los rectángulos alineados a los ejes —dos triángulos que llenan su caja— y junta
// los que comparten un lado entero en el mismo plano: primero a lo largo, después hacia arriba, hasta que no se junte nada más.
// Lo que no es un rectángulo así (triángulos sueltos, caras inclinadas) queda como estaba; dos rectángulos que se pisan, también.
// El color y la textura no cambian: el material es el mismo y las coordenadas de textura van por metros del mundo (uvDelMundo).
export const FUSIONAR={on:true,ms:0};
// LA SOMBRA FALSA POR VÉRTICE (2026-12-03, mejoras-3d/edificios.md §1, de Gemini 4 Neon: «hace que lo demás se lea»): cada vértice de la
// fachada ya juntada lleva un color gris que multiplica el del material —cero triángulos, cero llamadas de dibujo—: las caras que miran
// abajo (el sofito de una cornisa, de un balcón, de una marquesina) más oscuras, las que miran arriba apenas más claras, y todo el
// edificio con un degradado suave de la calle (más asentado) hacia arriba. Se calcula DESPUÉS de juntar los tramos —sólo de la normal y
// la altura—, así fusionarCoplanares sigue juntando igual. on: false para comparar.
export const SOMBRA_VERTICE={on:true,abajo:.76,inclinada:.86,arriba:1.04,calle:.93,cielo:1.03,alto:18};
function sombrear(geo){const S=SOMBRA_VERTICE,P=geo.attributes.position.array,N=geo.attributes.normal.array,n=P.length/3,c=new Float32Array(n*3);
 for(let i=0;i<n;i++){const ny=N[i*3+1],y=P[i*3+1],k=(ny<-.5?S.abajo:ny<-.15?S.inclinada:ny>.5?S.arriba:1)*(S.calle+(S.cielo-S.calle)*Math.max(0,Math.min(1,y/S.alto)));
  c[i*3]=c[i*3+1]=c[i*3+2]=Math.min(1,k);}
 geo.setAttribute('color',new THREE.BufferAttribute(c,3));return geo;}
// (las piezas que usan los mismos materiales sin pasar por aquí —las puertas, instanciadas—: blancas, o el material las pintaría negras)
const blanco=geo=>{if(!geo.attributes.color)geo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count*3).fill(1),3));return geo;};/* (on: false para comparar; ms: lo que tardó en total —medido en la ciudad 1, ~200 ms de ~3,3 s del mundo—) */
const FUS=1e-4;
export function fusionarCoplanares(geo){if(!geo.index||Object.keys(geo.attributes).some(k=>!['position','normal','uv'].includes(k)))return geo;/* (con otros atributos, como estaba: las de una malla por lotes tienen que llevar los mismos) */const P=geo.attributes.position.array,U=geo.attributes.uv?.array,I=geo.index.array,nt=I.length/3;
 const resto=[],mitades=new Map(),pares=[],Q=v=>Math.round(v*1e4);let pend=null;
 const alMapa=r=>{const k=r.ax+'|'+r.s+'|'+r.off+'|'+r.u0+'|'+r.u1+'|'+r.v0+'|'+r.v1,m=mitades.get(k);if(m)m.ts.push(...r.ts);else mitades.set(k,r);};
 for(let t=0;t<nt;t++){const a=I[t*3]*3,b=I[t*3+1]*3,c=I[t*3+2]*3;
  const ex=P[b]-P[a],ey=P[b+1]-P[a+1],ez=P[b+2]-P[a+2],fx=P[c]-P[a],fy=P[c+1]-P[a+1],fz=P[c+2]-P[a+2];
  const nx=ey*fz-ez*fy,ny=ez*fx-ex*fz,nz=ex*fy-ey*fx,ax_=Math.abs(nx),ay_=Math.abs(ny),az_=Math.abs(nz),l=ax_+ay_+az_;
  // (alineada a un eje: las otras dos componentes de la normal, nulas)
  let ax;if(ax_>.9999*l)ax=0;else if(ay_>.9999*l)ax=1;else if(az_>.9999*l)ax=2;else{resto.push(t);continue;}if(l<1e-12){resto.push(t);continue;}
  const off=Q(P[a+ax]);if(Q(P[b+ax])!==off||Q(P[c+ax])!==off){resto.push(t);continue;}
  const ua=(ax+1)%3,va=(ax+2)%3,pa=Q(P[a+ua]),pb=Q(P[b+ua]),pc=Q(P[c+ua]),qa=Q(P[a+va]),qb=Q(P[b+va]),qc=Q(P[c+va]);
  const u0=Math.min(pa,pb,pc),u1=Math.max(pa,pb,pc),v0=Math.min(qa,qb,qc),v1=Math.max(qa,qb,qc);
  if(u1===u0||v1===v0||(pa!==u0&&pa!==u1)||(pb!==u0&&pb!==u1)||(pc!==u0&&pc!==u1)||(qa!==v0&&qa!==v1)||(qb!==v0&&qb!==v1)||(qc!==v0&&qc!==v1)){resto.push(t);continue;}
  const s=(ax===0?nx:ax===1?ny:nz)>0?1:-1;
  // (las dos mitades de un rectángulo suelen venir seguidas —así las arma BoxGeometry—: se juntan sin buscar; si no, por su clave)
  if(pend&&pend.ax===ax&&pend.s===s&&pend.off===off&&pend.u0===u0&&pend.u1===u1&&pend.v0===v0&&pend.v1===v1){pend.ts.push(t);pares.push(pend);pend=null;continue;}
  if(pend)alMapa(pend);pend={ax,s,off,u0,u1,v0,v1,ts:[t]};}
 if(pend)alMapa(pend);
 const planos=new Map();
 for(const r of [...pares,...mitades.values()]){if(r.ts.length!==2){resto.push(...r.ts);continue;}const pk=r.off*8+r.ax*2+(r.s>0?1:0),L=planos.get(pk);if(L)L.push(r);else planos.set(pk,[r]);}
 const rects=[];let antes=0;
 for(const rs of planos.values()){const {ax,s,off}=rs[0];antes+=rs.length;let L=rs,cambio=true;
  while(cambio){cambio=false;
   for(const [a0,a1,b0,b1] of [['u0','u1','v0','v1'],['v0','v1','u0','u1']]){L.sort((p,q)=>p[b0]-q[b0]||p[b1]-q[b1]||p[a0]-q[a0]);const out=[];
    for(const r of L){const u=out[out.length-1];if(u&&u[b0]===r[b0]&&u[b1]===r[b1]&&u[a1]===r[a0]){u[a1]=r[a1];cambio=true;}else out.push(r);}L=out;}}
  for(const r of L)rects.push(r);}
 if(rects.length===antes)return geo;/* (nada que juntar) */
 const nv=resto.length*3+rects.length*4,pos=new Float32Array(nv*3),uv=new Float32Array(nv*2),idx=new Uint32Array(resto.length*3+rects.length*6);let v=0,i=0;
 for(const t of resto)for(let j=0;j<3;j++){const o=I[t*3+j];pos.set(P.subarray(o*3,o*3+3),v*3);if(U)uv.set(U.subarray(o*2,o*2+2),v*2);idx[i++]=v++;}
 for(const r of rects){const ua=(r.ax+1)%3,va=(r.ax+2)%3,c=[[r.u0,r.v0],[r.u1,r.v0],[r.u1,r.v1],[r.u0,r.v1]];
  for(const [u,w] of c){const q=[0,0,0];q[r.ax]=r.off*FUS;q[ua]=u*FUS;q[va]=w*FUS;pos.set(q,v*3);v++;}
  // (el orden de las esquinas da la normal ua × va = +eje: si la cara mira al otro lado, al revés)
  const b=v-4;if(r.s>0){idx.set([b,b+1,b+2,b,b+2,b+3],i);}else{idx.set([b,b+2,b+1,b,b+3,b+2],i);}i+=6;}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();
 geo.dispose();return g;}
function bake(list){
 if(!list.every(([g])=>SIMPLE(g))){const gs=list.map(([g,m])=>g.clone().applyMatrix4(m)),geo=mergeGeometries(gs,false);for(const g of gs)g.dispose();return geo;}
 let nv=0,ni=0;for(const [g] of list){nv+=g.attributes.position.count;ni+=g.index.count;}
 const P=new Float32Array(nv*3),N=new Float32Array(nv*3),U=new Float32Array(nv*2),I=nv>65535?new Uint32Array(ni):new Uint16Array(ni),nm=new THREE.Matrix3();
 let v0=0,i0=0;
 for(const [g,m] of list){const p=g.attributes.position.array,n=g.attributes.normal.array,e=m.elements,c=g.attributes.position.count;nm.getNormalMatrix(m);const k=nm.elements;
  for(let i=0;i<c;i++){const x=p[i*3],y=p[i*3+1],z=p[i*3+2],w=1/(e[3]*x+e[7]*y+e[11]*z+e[15]),o=(v0+i)*3;
   P[o]=(e[0]*x+e[4]*y+e[8]*z+e[12])*w;P[o+1]=(e[1]*x+e[5]*y+e[9]*z+e[13])*w;P[o+2]=(e[2]*x+e[6]*y+e[10]*z+e[14])*w;
   const a=n[i*3],b=n[i*3+1],d=n[i*3+2],nx=k[0]*a+k[3]*b+k[6]*d,ny=k[1]*a+k[4]*b+k[7]*d,nz=k[2]*a+k[5]*b+k[8]*d,l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
   N[o]=nx/l;N[o+1]=ny/l;N[o+2]=nz/l;}
  U.set(g.attributes.uv.array,v0*2);const ix=g.index.array;for(let j=0;j<ix.length;j++)I[i0+j]=ix[j]+v0;v0+=c;i0+=ix.length;}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(P,3));geo.setAttribute('normal',new THREE.BufferAttribute(N,3));geo.setAttribute('uv',new THREE.BufferAttribute(U,2));geo.setIndex(new THREE.BufferAttribute(I,1));return geo;}

// (la buhardilla de la mansarda, recortada por la pendiente —2026-11-22, Miguel, desde adentro de un penthouse: «quita los
// polígonos que no aportan»—: su moldura atravesaba el plano de la pizarra —z = −y/3 en la pieza: de la base, en z = 0, a la
// cornisa, en z = −1 y 3 m de alto— y por dentro asomaban orejas y un costado hasta el piso. Se quedan sólo los triángulos de
// afuera; la pizarra y el vidrio, enteros. Una vez por pieza)
// (cada triángulo se corta exacto por el plano —d = z + y/3, adentro si d < 0—: lo de afuera queda, con su normal y su uv)
function recortarBuhardilla(piece){if(piece._recortada)return;piece._recortada=true;
 for(const part of piece.parts){if(part.mat==='MI_Roof_Slate'||part.mat==='MI_Glass')continue;part.geo=cortarPorPendiente(part.geo);}}
function cortarPorPendiente(geo){{const g=geo.index?geo.toNonIndexed():geo;
  const P=g.attributes.position.array,N=g.attributes.normal?.array,U=g.attributes.uv?.array,oP=[],oN=[],oU=[],d=i=>P[i*3+2]+P[i*3+1]/3+.005;
  const vtx=(i,j,t)=>({p:[0,1,2].map(k=>P[i*3+k]+(P[j*3+k]-P[i*3+k])*t),n:N?[0,1,2].map(k=>N[i*3+k]+(N[j*3+k]-N[i*3+k])*t):null,u:U?[0,1].map(k=>U[i*2+k]+(U[j*2+k]-U[i*2+k])*t):null});
  for(let t=0;t<P.length/3;t+=3){const ids=[t,t+1,t+2],ds=ids.map(d);if(ds.every(x=>x>=0)){for(const i of ids){oP.push(P[i*3],P[i*3+1],P[i*3+2]);if(N)oN.push(N[i*3],N[i*3+1],N[i*3+2]);if(U)oU.push(U[i*2],U[i*2+1]);}continue;}if(ds.every(x=>x<0))continue;
   // (Sutherland–Hodgman contra un plano: el polígono de afuera, en abanico)
   const poly=[];for(let k=0;k<3;k++){const a=ids[k],b=ids[(k+1)%3],da=ds[k],db=ds[(k+1)%3];if(da>=0)poly.push(vtx(a,a,0));if((da>=0)!==(db>=0))poly.push(vtx(a,b,da/(da-db)));}
   for(let k=1;k+1<poly.length;k++)for(const v of [poly[0],poly[k],poly[k+1]]){oP.push(...v.p);if(N)oN.push(...v.n);if(U)oU.push(...v.u);}}
  const ng=new THREE.BufferGeometry();ng.setAttribute('position',new THREE.Float32BufferAttribute(oP,3));if(N)ng.setAttribute('normal',new THREE.Float32BufferAttribute(oN,3));if(U)ng.setAttribute('uv',new THREE.Float32BufferAttribute(oU,2));
  ng.setIndex([...Array(oP.length/3).keys()]);return ng;}}

// LA BUHARDILLA MODERNA DEL DÚPLEX (2026-11-22, Miguel: «ventanas más modernas en los dúplex, para que se vea más bonito y
// moderno»): una caja de techo plano en metal oscuro —los costados y el techo de 6 cm— con un solo paño de vidrio de 1 × 2,3 m
// y marco delgado, en vez del frontón clásico. Sale de la pizarra con su hueco de la buhardilla del paquete; las cajas se
// cortan por la pendiente como la otra, para que por dentro no atraviesen nada. Pocos polígonos: siete cajas
export const BUHARDILLA_MODERNA='Roof_Buhardilla_Moderna';
// (la distancia a la que un edificio pasa a su caja de lejos, y a la que vuelve su detalle: m. 2026-11-24, Miguel: «que eso solo pasara después
// del umbral de donde se empieza a generar la neblina»: antes 120 y 100 m, a la vista; ahora el primer umbral de la niebla —niebla-detalle.js:
// a pie de día, 182 m, donde la niebla ya tapa el 70 %— y vuelve más acá del margen)
export const LEJOS={get lejos(){return umbralDetalle(1);},get cerca(){return umbralDetalle(1)*NIEBLA_DETALLE.vuelve;}};
function buhardillaModerna(kit){if(kit.pieces[BUHARDILLA_MODERNA]||!kit.pieces['Roof_SlateCornice_Window_1'])return;const base=kit.pieces['Roof_SlateCornice_Window_1'];
 const B=(x0,x1,y0,y1,z0,z1)=>{const g=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0);g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);return g;};
 const metal=mergeGeometries([B(-.62,.62,2.55,2.61,-.95,.06),B(-.62,-.56,.1,2.55,-.95,.06),B(.56,.62,.1,2.55,-.95,.06),B(-.62,.62,.08,.16,-.35,.08),B(-.56,.56,2.47,2.55,-.07,0),B(-.56,-.5,.16,2.47,-.07,0),B(.5,.56,.16,2.47,-.07,0)].map(g=>g.toNonIndexed()),false);
 const vidrio=B(-.5,.5,.16,2.47,-.045,-.03);
 const de=m=>base.parts.find(p=>p.mat===m),slate=de('MI_Roof_Slate'),gl=de('MI_Glass'),mt=de('MI_Trim_MetalConcrete')||de('MI_Trim');
 kit.pieces[BUHARDILLA_MODERNA]={...base,parts:[slate,{...(mt||{}),mat:'MI_Trim_MetalConcrete',geo:cortarPorPendiente(metal),color:mt?.color||new THREE.Color('#3a3d40')},{...(gl||{}),mat:'MI_Glass',geo:vidrio}].filter(p=>p&&p.geo)};}

// LOS CIERRES DE LA MANSARDA (2026-12-06, Miguel: «que las uniones estén siempre presentes: que no se vea como que le hacen falta piezas»):
// el paquete trae la pizarra del medio y la esquina de afuera; nada cierra (a) la punta de un faldón que termina contra un muro derecho —un
// lado sin pendiente, frente a un vecino alto—: quedaba un triángulo al cielo; ni (b) la esquina de adentro de un edificio en L: entre los
// dos faldones se veía el cielo (validar-luz-tipos, con la doble altura grande del dúplex: ciudad 1, L53 y L29). En el marco de las piezas
// de la mansarda —x a lo largo de la fachada, y arriba desde el alero, z hacia afuera; la pendiente es z = −y/3, de 0 a 3 m en 1 m—:
//   · MEJILLA: el triángulo vertical en x = 0 entre la fachada (z = 0) y la pendiente: (0,0,0), (0,3,0), (0,3,−1).
//   · HOYA: la canal de la esquina de adentro, con el vértice en el rincón; cada faldón sigue hasta la diagonal: (0,0,0), (0,3,−1),
//     (−1,3,−1) y (0,0,0), (−1,3,−1), (−1,3,0). Las dos caras de cada triángulo; la pizarra del paquete (su material y su color).
export const MANSARDA_CIERRE={mejilla:'Roof_Mansarda_Mejilla',hoya:'Roof_Mansarda_Hoya'};
function cierresMansarda(kit){const base=kit.pieces['Roof_SlateCornice_Center'];if(!base||kit.pieces[MANSARDA_CIERRE.mejilla])return;const slate=base.parts.find(p=>p.mat==='MI_Roof_Slate');if(!slate)return;
 const geo=tris=>{const P=[],U=[];for(const t of tris)for(const k of [[0,1,2],[0,2,1]])for(const i of k){P.push(...t[i]);U.push(t[i][0]+t[i][2],t[i][1]);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.computeVertexNormals();g.setIndex([...Array(P.length/3).keys()]);/* (con índice, como las del paquete: el balde lee geo.index —sin él, se caía la pizarra entera—) */return g;};
 const pieza=tris=>({...base,parts:[{...slate,geo:geo(tris)}]});
 kit.pieces[MANSARDA_CIERRE.mejilla]=pieza([[[0,0,0],[0,3,-1],[0,0,-1]]]);/* (DEBAJO del faldón —2026-12-10, Miguel: «arregla esos de los techos de los dúplex»—: era el triángulo de DELANTE —del alero subía 3 m en el plano de la fachada— y asomaba como una cuña clara sobre el techo. La mejilla cierra el costado de la mansarda: del alero, a lo alto del faldón adentro, y abajo adentro) */
 kit.pieces[MANSARDA_CIERRE.hoya]=pieza([[[0,0,0],[0,3,-1],[-1,3,-1]],[[0,0,0],[-1,3,-1],[-1,3,0]]]);}

// LA BARANDA DE BARROTES (2026-11-24, Miguel: «los balcones… los dejas como si fueran vidrios, de pronto por el estilo moderno;
// déjalos mejor como barandas»): el paquete no trae una baranda para el frente de un balcón —Trim_Wall_Guard es un antepecho
// macizo de 64 cm; las de barrotes son las de escalera, de a pares—. Ésta es propia: 2 m de ancho (x de −1 a 1, como un módulo),
// 1,05 m de alto, de metal: el pasamanos, un travesaño abajo y barrotes. (2026-12-05, mejoras-3d/edificios.md §7, de Neon: barrotes y
// travesaño de 4 cm cada 25 cm —antes 2 cm cada 11: por debajo del mínimo de 4 cm, 252 triángulos—, postes de las puntas apoyados en
// y = 0 —la baranda flotaba 8 cm sobre la losa— y los costados con piezas propias del mismo armado —antes la baranda de una escalera
// del paquete en el balcón y ésta escalada a la mitad en la terraza, con los barrotes de 1 cm—)
export const BARANDA='Baranda_Barrotes',BARANDA_COSTADO='Baranda_Barrotes_Costado',BARANDA_TERRAZA='Baranda_Barrotes_Terraza';
export const BARANDA_MEDIDA={alto:1.05,paso:.25,barrote:.04,pasamanos:.05,abajo:.08,travesano:.04};
export const LOSA_BALCON='Losa_Balcon_LP',LOSA_TERRAZA='Losa_Terraza_LP',PILASTRA_RITMO='Pilastra_Ritmo';
// LOS REMATES DE AZOTEA (2026-12-03, mejoras-3d/edificios.md §4, de Gemini 4 Neon: «el perfil del cielo deja de ser una línea plana»): dos
// piezas propias, hechas de cajas y prismas (deCajas). Remate_Baranda: el antepecho bajo de 46 cm con su baranda metálica arriba —llega a
// los 0,80 m del pretil: el salto entre azoteas no cambia—; Remate_Fronton: un frontón escalonado de tres tramos con las tapas biseladas,
// hasta 1,34 m —va sólo sobre la calle, donde no hay a qué azotea saltar: town3d lo decide—)
export function rematesLowPoly(kit){if(kit.pieces.Remate_Baranda&&kit.pieces.Medianera_Adentro&&kit.pieces[PILASTRA_RITMO])return;const B=(x0,x1,y0,y1,z0,z1,mat,extra={})=>({x0,x1,y0,y1,z0,z1,mat,...extra});
 kit.pieces[PILASTRA_RITMO]=deCajas([B(-.07,.07,0,3,.003,.08,'MI_Trim',{caras:['px','nx','pz']})],PILASTRA_RITMO);
 kit.pieces.Remate_Fronton=deCajas([B(-1,1,0,.72,-.2,.04,'MI_Trim'),B(-.72,.72,.72,1.06,-.2,.08,'MI_Trim',{arriba:{x0:-.62,x1:.62}}),B(-.36,.36,1.06,1.34,-.2,.12,'MI_Trim',{arriba:{x0:-.24,x1:.24}})],'Remate_Fronton');
 // (Remate_Culata: sobre el muro que asoma encima de un vecino más bajo, una tapa lisa de 12 cm de vuelo —la cornisa de 42 cm volaba sobre la
 // azotea del vecino y tapaba la salida de su escalera: validar-escalera-azotea, ciudad 1, L11—)
 kit.pieces.Remate_Culata=deCajas([B(-1,1,0,.72,-.2,0,'MI_Trim'),B(-1,1,.72,.84,-.2,.12,'MI_Trim')],'Remate_Culata');
 // (Medianera_Adentro —2026-12-03—: sólo la cara de adentro del muro liso, para los pisos que tapa el vecino: la de afuera no se ve nunca y,
 // en el mismo plano que el borde de la losa del vecino más bajo, titilaba —validar-triangulos—)
 kit.pieces.Medianera_Adentro=deCajas([B(-1,1,0,3,-.2,-.19,'MI_InteriorWall',{muro:true,caras:'nz'})],'Medianera_Adentro');
 kit.pieces.Remate_Baranda=deCajas([B(-1,1,0,.46,-.2,.06,'MI_Trim'),B(-1,1,.76,.8,-.04,.02,'MI_Trim_MetalConcrete'),B(-.98,-.92,.46,.76,-.04,.02,'MI_Trim_MetalConcrete'),B(.92,.98,.46,.76,-.04,.02,'MI_Trim_MetalConcrete'),B(-.03,.03,.46,.76,-.04,.02,'MI_Trim_MetalConcrete')],'Remate_Baranda');}
function armarBaranda(ancho){const B=BARANDA_MEDIDA,h=ancho/2,b=B.barrote,mat='MI_Trim_MetalConcrete',cs=[];
 cs.push({x0:-h,x1:h,y0:B.alto-B.pasamanos,y1:B.alto,z0:0,z1:.05,mat});
 cs.push({x0:-h+b,x1:h-b,y0:B.abajo,y1:B.abajo+B.travesano,z0:.005,z1:.045,mat,caras:['py','ny','pz','nz']});
 const n=Math.max(2,Math.round(ancho/B.paso));
 for(let i=0;i<=n;i++){const x0=i===0?-h:i===n?h-b:Math.max(-h+b,Math.min(h-2*b,-h+i*ancho/n-b/2));
  const y0=i===0||i===n?0:B.abajo+B.travesano;
  cs.push({x0,x1:x0+b,y0,y1:B.alto-B.pasamanos,z0:.005,z1:.045,mat,caras:['px','nx','pz','nz']});}
 return deCajas(cs);}
export function barandaBarrotes(kit){
 if(!kit.pieces[BARANDA])kit.pieces[BARANDA]=armarBaranda(2);
 if(!kit.pieces[BARANDA_COSTADO])kit.pieces[BARANDA_COSTADO]=armarBaranda(.934);
 if(!kit.pieces[BARANDA_TERRAZA])kit.pieces[BARANDA_TERRAZA]=armarBaranda(1.334);}
// LAS LOSAS DE BALCÓN Y TERRAZA (2026-12-05, mejoras-3d/edificios.md §7): balcón con losa de 10 cm biselada y 2 ménsulas en cuña
// hasta y = −0,24 (despeja el cerco de la ventana del piso de abajo, que llega a 2,76); terraza continua de 14 cm biselada sólo al frente,
// sin ménsulas. Reemplazan a Entrance_Concrete_2x1 del paquete, que iba sin el color del edificio.
export function balconLowPoly(kit){if(kit.pieces[LOSA_BALCON]&&kit.pieces[LOSA_TERRAZA])return;
 const C=(x0,x1,y0,y1,z0,z1,extra={})=>({x0,x1,y0,y1,z0,z1,mat:'MI_Trim',...extra});
 kit.pieces[LOSA_BALCON]=deCajas([
  C(-1,1,-.10,0,.003,1,{abajo:{x0:-.92,x1:.92,z1:.88},caras:['px','nx','py','ny','pz']}),
  ...[-.72,.72].map(cx=>C(cx-.07,cx+.07,-.24,-.10,.003,.56,{abajo:{z1:.063},caras:['px','nx','ny','pz']}))
 ],LOSA_BALCON);
 kit.pieces[LOSA_TERRAZA]=deCajas([
  C(-1,1,-.14,0,.003,1,{abajo:{z1:.90},caras:['px','nx','py','ny','pz']})
 ],LOSA_TERRAZA);}

// capas (el estudio —DemoView—: 2026-11-24, Miguel: «que pueda quitar todos los pisos y escaleras y mirar sólo el cascarón»): cada pieza
// va además por su capa —fachada, losas (pisos y techo) o escaleras— en mallas aparte, con el nombre `capa:<capa>`, para prenderlas y
// apagarlas. En la ciudad no: serían más llamadas de dibujo.
// LAS PIEZAS, CON SUS COLUMNAS (2026-11-28, Miguel: «un orden jerárquico para poder desacoplar piezas del mundo… como si fueran consultas
// SQL»): cada pieza de un edificio —lo que se funde junto— es de un lote, de una PARTE (fachada, losa, techo, escalera) y de un PISO (el
// techo, −1). La parte y el piso los puede traer el item (town3d: it.parte, it.piso); si no, salen de la pieza y de su altura. Van en la
// clave del balde, pero NO parten la malla: siguen en la BatchedMesh de su material —las mismas llamadas de dibujo—, cada una con su
// instancia, que es lo que se prende y se apaga (lib/piezas3d.js, el catálogo).
export const PIEZAS={piso:3,porPiso:true};
const parteDe=it=>it.parte||(/^Roof_|^Prop_ACUnit/.test(it.piece)?'techo':/^Floor_/.test(it.piece)?'losa':/Stair/i.test(it.piece)?'escalera':'fachada');
const pisoDe=(it,parte)=>parte==='techo'?-1:!PIEZAS.porPiso?0:it.piso??Math.max(0,Math.floor((it.y+.5)/PIEZAS.piso));
const CAPA_DE={fachada:'fachada',losa:'losas',techo:'losas',escalera:'escaleras'};
const matDe=k=>k.split('§')[0].split('@')[0].split('~')[0];
export function buildDowntown(kit,items,leaves=[],{cascarones=[],capas=false}={}){
 for(const [n,pc] of Object.entries(kit.pieces||{}))if(/^Roof_SlateCornice_Window/.test(n))recortarBuhardilla(pc);
 if(kit.pieces)buhardillaModerna(kit);
 if(kit.pieces)cierresMansarda(kit);
 if(kit.pieces)barandaBarrotes(kit);
 if(kit.pieces)balconLowPoly(kit);
 if(kit.pieces)rematesLowPoly(kit);
 if(kit.pieces&&!kit.pieces[MARQUESINA('portal')])kit.pieces[MARQUESINA('portal')]=deCajas(marquesinaLowPoly('portal'));
 if(kit.pieces&&!kit.pieces[ESCALINATA])kit.pieces[ESCALINATA]=deCajas(escalinataLowPoly(),ESCALINATA);
 const tex=textures(),mats=new Map(),buckets=new Map(),group=new THREE.Group(),own=[],litMats=[],bounce=[];
 const material=(name,color,tint,lit,pared=false,textura=null)=>{
  // (pared: la capa de afuera de un muro; con TEXTURAS3D lleva la textura que le toca a su material y su color)
  // (EL PAÑETE —texturas3d.js PANETE—: las paredes de afuera y el zócalo, que es del color de la pared)
  const tx=PANETE.on&&LOWPOLY.on&&(pared||name==='MI_Zocalo')?'panete':LOWPOLY.on&&name==='MI_Hoja'&&ACABADOS.madera.on?'madera':LOWPOLY.on&&name==='MI_Roof_Slate'&&ACABADOS.teja.on?'teja':TEXTURAS3D.on&&LOWPOLY.on?(pared?(textura||texturaDe(name,tint)):TEXTURA_FIJA[name]||null):null;// (textura: la que trae el edificio del plano)
  const key=name+'|'+(tint||'')+'|'+(name==='MI_Glass'?lit>=0:'')+(tx?'|T:'+tx:'');if(mats.has(key))return key;
  let m;
  if(name==='MI_Glass'){m=new THREE.MeshStandardMaterial({color:'#9fb4c2',transparent:true,opacity:.22,roughness:.05,metalness:.1,depthWrite:false,emissive:new THREE.Color(0)});if(lit>=0)litMats.push(m);}
  else if(LOWPOLY.on){const o=(MATS[name]||[])[1]||{};m=new THREE.MeshStandardMaterial({color:tint||LOWPOLY.BASE[name]||'#c9c4bb',roughness:o.roughness??.9,metalness:o.metalness??0,flatShading:true,side:THREE.DoubleSide,vertexColors:SOMBRA_VERTICE.on});
   if(tx==='panete'){conPanete(m,TEXTURAS3D.LADO);m.userData.uvMundo=true;}
   // (la hoja maciza, de madera —sus coordenadas, en metros de la pieza: lowPolyDe—; la mansarda, de teja, por metros del mundo como el pañete)
   else if(tx==='madera'){conAcabado(m,'madera',1);m.roughness=.7;}
   else if(tx==='teja'){conAcabado(m,'teja',TEXTURAS3D.LADO);m.userData.uvMundo=true;}
   else if(tx){const t=texturaPared(tx);m.map=t;m.bumpMap=t;m.bumpScale=1.2;m.userData.uvMundo=true;}
   // (adentro, sin lámparas: un rebote parejo del mismo tono, en vez del de la textura)
   if(/^MI_Interior/.test(name)){m.emissive=new THREE.Color(o.plain?BOUNCE_PLAIN:BOUNCE_DAY);m.userData.day=o.plain?BOUNCE_PLAIN:BOUNCE_DAY;bounce.push(m);}}
  else{const [base,o={}]=MATS[name]||['T_Concrete'];m=new THREE.MeshStandardMaterial({map:o.plain?null:tint&&(base==='T_RedBrick'||base==='T_MetalConcrete'||base==='T_Trim')?tex.gray(base+'_BaseColor'):tex(base+'_BaseColor'),normalMap:tex((o.normal||base)+'_Normal',false),color:color.clone(),
   roughness:o.roughness??.88,metalness:o.metalness??0,side:THREE.DoubleSide,vertexColors:SOMBRA_VERTICE.on});
   // El cielo raso, sin luces adentro, quedaba casi negro: se aclara y brilla apenas, como si la luz entrara por las vidrieras.
   if(o.color)m.color.set(o.color);
   // Adentro no hay lámparas y el sol entra sólo por las ventanas: sin más, los pisos quedaban en penumbra. Paredes,
   // pisos y cielos rasos interiores brillan apenas con su propia textura, como la luz que rebota (de noche, menos).
   // Paredes y cielos rasos: revoque claro liso (la textura de concreto del paquete es gris oscura).
   if(/^MI_Interior/.test(name)){m.emissiveMap=m.map;m.emissive=new THREE.Color(o.plain?BOUNCE_PLAIN:BOUNCE_DAY);m.userData.day=o.plain?BOUNCE_PLAIN:BOUNCE_DAY;bounce.push(m);}
   // (el revoque liso toma el color tal cual: multiplicado por el claro de base, los tonos salían sucios)
   if(tint){if(o.plain)m.color.set(tint);else m.color.multiply(new THREE.Color(tint));}}
  mats.set(key,m);own.push(m);return key;};
 const vidrioList=[],sueltos={};let fijos=0;
 const mtx=new THREE.Matrix4(),q=new THREE.Quaternion(),Y=new THREE.Vector3(0,1,0),one=new THREE.Vector3(1,1,1),sc=new THREE.Vector3(),p=new THREE.Vector3();
 const faltan={};// (las piezas pedidas que el paquete no tiene: un módulo sin muro —2026-11-24—; las cuenta piezasQueFaltan)
 for(const it of items){const piece=kit.pieces[it.piece]||(it.piece?.includes('@')?kit.pieces[it.piece.split('@')[0]]:null);/* (la variante de una ventana por familia —pieza@familia, mejoras-3d §8—; si no está, la de siempre) */if(!piece){faltan[it.piece]=(faltan[it.piece]||0)+1;continue;}
  mtx.compose(p.set(it.x,it.y,it.z),q.setFromAxisAngle(Y,it.ry||0),sc.set(it.sx||1,it.sy||1,it.sz||1));const M=mtx.clone();
  for(const part of piece.parts){if(part.mat.startsWith('MI_FakeInterior'))continue;
   if(part.mat==='MI_Glass'&&it.vidrio&&SIMPLE(part.geo)){vidrioList.push({geo:part.geo,M,gid:it.vidrio,lote:it.lote??-1});continue;}// (el vidrio de una ventana, aparte: VIDRIO)
   // (un vidrio que no es de una ventana del plano —el de un marco de puerta, la puerta doble, la buhardilla del dúplex—: con su
   // clave fija, cerrado; 2026-11-22, Miguel: «todas deben tener ese comportamiento, ya que es para evaluar el rendimiento»)
   if(part.mat==='MI_Glass'&&SIMPLE(part.geo)){vidrioList.push({geo:part.geo,M,gid:'fijo:'+(it.lote??-1)+':'+(fijos++),lote:it.lote??-1});continue;}
   if(part.mat==='MI_Glass')sueltos[it.piece]=(sueltos[it.piece]||0)+1;// (vidrio que no se pudo apartar: queda como está —lo cuenta vidriosSueltos—)
   // El color del edificio va sólo en sus paredes (tint.on); el resto queda con su color.
   const tint=tintOf(it.tint,part.mat);
   // (las molduras de la cornisa de la mansarda, de un solo lado: por fuera se ven igual y por dentro del dúplex no asoman.
   // Miguel, 2026-11-22: «mejora y quita los polígonos innecesarios». La buhardilla no: se recorta por la pendiente
   // —recortarBuhardilla— y queda de los dos lados, para que por dentro se vea su nicho con el marco)
   let k0=material(part.mat,part.color,tint,it.lit??-1,part.pared,it.tint?.textura);
   if(/^Roof_SlateCornice_(?!Window)/.test(it.piece)&&part.mat!=='MI_Roof_Slate'&&part.mat!=='MI_Glass'){const k1=k0+'|afuera';if(!mats.has(k1)){const m=mats.get(k0).clone();m.side=THREE.FrontSide;mats.set(k1,m);}k0=k1;}
   const parte=parteDe(it),key=k0+'~'+parte+'^'+pisoDe(it,parte)+(DOWNTOWN.zona?'@'+Math.floor(it.x/DOWNTOWN.zona)+','+Math.floor(it.z/DOWNTOWN.zona):'')+'§'+(it.lote??-1);(buckets.get(key)||buckets.set(key,[]).get(key)).push([part.geo,M]);}}
 // (el vidrio de las hojas de puerta, opaco como el de una ventana cerrada —2026-11-22, Miguel: «al igual que las puertas con
 // vidrio»—: cerrada, la puerta no deja ver adentro; abierta, se ve por el hueco, y eso lo cuenta el motor —engine/portales.js—)
 let vpM=null;const vidrioPuerta=()=>{if(!vpM){vpM=new THREE.MeshStandardMaterial({color:VIDRIO.cerrada[0],roughness:.35,metalness:0});vpM.userData.plano=true;own.push(vpM);}return vpM;};
 // Hojas de puerta (1 m × 2,2 m, con la bisagra en su origen): instancias que se abren hacia adentro cuando alguien
 // se acerca a menos de 2,5 m y se cierran solas. No se suman a las mallas juntadas porque se mueven.
 const doors=leaves.map(l=>({...l,a:0})),inst=[],byPiece=new Map();
 // (por pieza y color: cada edificio pinta su puerta con su carpintería)
 doors.forEach((d,i)=>{const k=d.piece+'|'+(tintOf(d.tint,'MI_Trim_MetalConcrete')||'');(byPiece.get(k)||byPiece.set(k,[]).get(k)).push(i);});
 // (sx: el ancho de la hoja —las de la puerta doble, la mitad—; dir: hacia dónde abre —la espejada, al revés—)
 const place=(im,j,d)=>{mtx.compose(p.set(d.x,d.y,d.z),q.setFromAxisAngle(Y,d.ry-(d.dir||1)*d.a*Math.PI*.47),sc.set(d.sx||1,1,1));im.setMatrixAt(j,mtx);};
 // (EL CANTO DE LA PUERTA DOBLE —2026-11-24, Miguel: «las puertas dobles, que se vea que son dobles sin dejar hueco»—: las dos hojas
 // se tocan al medio y, cerradas, se leían como una sola tabla. Cada hoja lleva en su borde libre un listón oscuro de CANTO.ancho,
 // un poco más grueso que ella, que se mueve con la hoja: cerradas, los dos listones juntos marcan la junta, sin abrir hueco)
 const CANTO={ancho:.035,alto:2.16,sobra:.006,color:'#1b1714'},cantos=doors.map((d,i)=>d.doble?i:-1).filter(i=>i>=0);let cantoIM=null;
 if(cantos.length){const z=[1e9,-1e9],x=[1e9,-1e9];for(const i of cantos)for(const part of kit.pieces[doors[i].piece]?.parts||[]){part.geo.computeBoundingBox();const b=part.geo.boundingBox;z[0]=Math.min(z[0],b.min.z);z[1]=Math.max(z[1],b.max.z);x[0]=Math.min(x[0],b.min.x);x[1]=Math.max(x[1],b.max.x);}
  /* (el borde libre: el lado de la hoja más lejos de la bisagra, que está en su origen) */CANTO.libre=Math.abs(x[0])>Math.abs(x[1])?x[0]:x[1];if(!isFinite(CANTO.libre))CANTO.libre=1;
  if(!(z[1]>z[0]))z.splice(0,2,-.03,.03);CANTO.z=(z[0]+z[1])/2;CANTO.fondo=z[1]-z[0]+2*CANTO.sobra;
  const m=new THREE.MeshStandardMaterial({color:CANTO.color,roughness:.7});own.push(m);cantoIM=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),m,cantos.length);cantoIM.castShadow=true;cantoIM.receiveShadow=true;cantoIM.frustumCulled=false;cantoIM.name='cantos';group.add(cantoIM);}
 const _mc=new THREE.Matrix4(),_pc=new THREE.Vector3(),_sc=new THREE.Vector3();
 const placeCanto=(j,d)=>{mtx.compose(p.set(d.x,d.y,d.z),q.setFromAxisAngle(Y,d.ry-(d.dir||1)*d.a*Math.PI*.47),_sc.set(1,1,1));_mc.compose(_pc.set(CANTO.libre*(d.sx||1)-Math.sign(CANTO.libre)*CANTO.ancho/2,CANTO.alto/2,CANTO.z),new THREE.Quaternion(),_sc.set(CANTO.ancho,CANTO.alto,CANTO.fondo));cantoIM.setMatrixAt(j,mtx.multiply(_mc));};
 const refresh=()=>{for(const {im,idx} of inst){idx.forEach((i,j)=>place(im,j,doors[i]));im.instanceMatrix.needsUpdate=true;}if(cantoIM){cantos.forEach((i,j)=>placeCanto(j,doors[i]));cantoIM.instanceMatrix.needsUpdate=true;}};
 for(const [key,idx] of byPiece){const name=key.split('|')[0],piece=kit.pieces[name];if(!piece)continue;const lt=doors[idx[0]].tint;
  for(const part of piece.parts){const m=part.mat==='MI_Glass'?vidrioPuerta():mats.get(material(part.mat,part.color,tintOf(lt,part.mat),-1)),im=new THREE.InstancedMesh(m.vertexColors?blanco(part.geo):part.geo,m,idx.length);
   im.castShadow=!m.transparent;im.receiveShadow=true;im.frustumCulled=false;if(m.transparent)im.renderOrder=1;group.add(im);inst.push({im,idx});}}
 refresh();
 // Por material, una BatchedMesh con una pieza por lote (2026-10-16, «sólo dibujar lo que se ve»): una sola llamada de
 // dibujo por material, como antes de partir (con zonas de mallas sueltas, las llamadas de más costaban más que lo que
 // ahorraban), pero three.js descarta por cámara cada pieza —un lote— y setVisibles apaga los lotes que no se ven desde
 // adentro (engine/visibles.js).
 // (el lote va después de §: la clave del material lleva colores con #)
 let triangles=0;const porMat=new Map(),piezas=[];
 for(const [key,list] of buckets){const geo0=bake(list);if(!geo0)continue;const t0f=performance.now(),geo=FUSIONAR.on?fusionarCoplanares(geo0):geo0;FUSIONAR.ms=(FUSIONAR.ms||0)+performance.now()-t0f;if(mats.get(matDe(key))?.userData.uvMundo)uvDelMundo(geo);if(mats.get(matDe(key))?.vertexColors)sombrear(geo);triangles+=geo.index.count/3;const pre=key.split('§')[0],lote=+key.split('§')[1],cp=/~([a-z]+)\^(-?\d+)/.exec(pre),parte=cp[1],piso=+cp[2],base=pre.replace(cp[0],''),mk=capas?base+'~'+CAPA_DE[parte]:base;/* (la malla, por material —y por capa en el estudio—; la parte y el piso, columnas de la pieza) */(porMat.get(mk)||porMat.set(mk,[]).get(mk)).push({geo,lote,parte,piso});}// (la geometría se copia a la BatchedMesh: no se guarda)
 for(const [key,list] of porMat){const m=mats.get(matDe(key)),nv=list.reduce((a,g)=>a+g.geo.attributes.position.count,0),ni=list.reduce((a,g)=>a+g.geo.index.count,0);
  const bm=new THREE.BatchedMesh(list.length,nv,ni,m);bm.sortObjects=!!m.transparent;
  for(const {geo,lote,parte,piso} of list){const gid=bm.addGeometry(geo),iid=bm.addInstance(gid);piezas.push({bm,iid,lote,tipo:'edificio',id:lote,parte,piso,material:matDe(key).split('|')[0],tri:geo.index.count/3,quitada:false});}
  // El contorno gris (edges3d.js) va sólo por dentro: paredes, pisos y cielos rasos interiores.
  if(capas)bm.name='capa:'+(key.split('~')[1]||'fachada').split('@')[0];
  if(/^MI_Interior/.test(key))bm.userData.edges=true;bm.castShadow=!m.transparent;bm.receiveShadow=true;if(m.transparent)bm.renderOrder=1;group.add(bm);own.push(bm);}
 // LOS VIDRIOS DE LAS VENTANAS (2026-11-22, Miguel: «en vez de un paño aparte, que permite ver de costado el interior, sea la
 // misma ventana la que cambie de color a transparente u opaco… y el rojo podría ir directamente en el vidrio, como un cambio
 // de color para la inspección»): una BatchedMesh con una instancia por vidrio —su clave, town3d item.vidrio—, cada una con su
 // color y su alfa (setColorAt con un Vector4: three lo multiplica en el color del material). setVidrio(clave, estado) lo cambia.
 const vidrios=new Map();let vidriosBM=null;const _c=new THREE.Color(),_v4=new THREE.Vector4();
 if(vidrioList.length){const geoId=new Map(),uni=[...new Set(vidrioList.map(v=>v.geo))],nv=uni.reduce((a,g)=>a+g.attributes.position.count,0),ni=uni.reduce((a,g)=>a+g.index.count,0);
  const m=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.3,metalness:0,transparent:true,depthWrite:false,side:THREE.DoubleSide});m.userData.plano=true;own.push(m);
  vidriosBM=new THREE.BatchedMesh(vidrioList.length,nv,ni,m);vidriosBM.sortObjects=true;vidriosBM.renderOrder=1;vidriosBM.castShadow=false;vidriosBM.receiveShadow=false;vidriosBM.name='vidrios';
  for(const g of uni)geoId.set(g,vidriosBM.addGeometry(g));
  for(const v of vidrioList){const iid=vidriosBM.addInstance(geoId.get(v.geo));vidriosBM.setMatrixAt(iid,v.M);(vidrios.get(v.gid)||vidrios.set(v.gid,[]).get(v.gid)).push(iid);piezas.push({bm:vidriosBM,iid,lote:v.lote,tipo:'edificio',id:v.lote,parte:'vidrio',piso:Math.max(0,Math.floor((new THREE.Vector3().setFromMatrixPosition(v.M).y+.5)/PIEZAS.piso)),material:'vidrio',tri:v.geo.index.count/3,quitada:false});}
  group.add(vidriosBM);own.push(vidriosBM);}
 const setVidrio=(gid,estado)=>{const ids=vidrios.get(gid);if(!ids)return false;const [hex,a]=VIDRIO[estado]||VIDRIO.cerrada;_c.set(hex);_v4.set(_c.r,_c.g,_c.b,a);for(const i of ids)vidriosBM.setColorAt(i,_v4);return true;};
 for(const gid of vidrios.keys())setVidrio(gid,'cerrada');
 // LA CAJA DE LEJOS (2026-11-22, la versión baja de cada edificio, como en los juegos de Rockstar): cada lote tiene además su caja
 // —town3d cascarones: sus partes hasta su altura, con la mansarda—, en una BatchedMesh propia, una instancia por lote. Más allá
 // de LEJOS.lejos de la cámara se dibuja la caja y no sus piezas; vuelve el detalle más acá de LEJOS.cerca (el margen, para que
 // no parpadee en el borde). La distancia, al rectángulo del lote. setVisibles —lo que se ve desde adentro— manda sobre las dos.
 const cajaGeo=(cs)=>mergeGeometries(cs.map(c=>{const g=new THREE.BoxGeometry(c.w,c.h,c.d);g.translate(c.x,c.y+c.h/2,c.z);return g;}),false);
 const cajas=new Map();let cajasBM=null;
 if(cascarones.length){const geos=cascarones.map(c=>({lote:c.lote,color:c.color||'#e9e6df',geo:cajaGeo(c.cajas),rect:c.cajas.reduce((r,b)=>({x0:Math.min(r.x0,b.x-b.w/2),x1:Math.max(r.x1,b.x+b.w/2),z0:Math.min(r.z0,b.z-b.d/2),z1:Math.max(r.z1,b.z+b.d/2)}),{x0:1e9,x1:-1e9,z0:1e9,z1:-1e9})}));
  const nv=geos.reduce((t,g)=>t+g.geo.attributes.position.count,0),ni=geos.reduce((t,g)=>t+g.geo.index.count,0);
  const cMat=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.92,metalness:0,flatShading:true});cMat.userData.plano=true;own.push(cMat);
  cajasBM=new THREE.BatchedMesh(geos.length,nv,ni,cMat);cajasBM.castShadow=true;cajasBM.receiveShadow=true;cajasBM.name='cajas de lejos';
  for(const g of geos){const iid=cajasBM.addInstance(cajasBM.addGeometry(g.geo));cajasBM.setColorAt(iid,_c.set(armonizar(g.color)));cajasBM.setVisibleAt(iid,false);cajas.set(g.lote,{iid,rect:g.rect});g.geo.dispose();}
  group.add(cajasBM);own.push(cajasBM);}
 let visibles=null;const lejos=new Set();
 const aplicar=()=>{for(const p of piezas)p.bm.setVisibleAt(p.iid,!p.quitada&&(!visibles||visibles.has(p.lote))&&!lejos.has(p.lote));/* (quitada: lo que apagó una consulta del catálogo —lib/piezas3d.js—; manda sobre la oclusión y la distancia) */
  if(cajasBM)for(const [lote,c] of cajas)cajasBM.setVisibleAt(c.iid,(!visibles||visibles.has(lote))&&lejos.has(lote));};
 const setVisibles=set=>{if(set===visibles)return;visibles=set;aplicar();};
 const setLejos=(x,z)=>{if(!cajasBM)return;let cambio=false;const LL=LEJOS.lejos,LC=LEJOS.cerca;
  for(const [lote,c] of cajas){const r=c.rect,d=Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1)),era=lejos.has(lote),es=era?d>LC:d>LL;if(es!==era){cambio=true;es?lejos.add(lote):lejos.delete(lote);}}
  if(cambio)aplicar();};
 return {group,triangles,meshes:group.children.length,doors:doors.length,piezas,refrescarPiezas:aplicar,setVisibles,setVidrio,vidrios:()=>vidrios,piezasQueFaltan:()=>({...faltan}),vidriosSueltos:()=>({...sueltos}),setLejos,lejos:()=>new Set(lejos),lotesConPiezas:()=>new Set(piezas.map(p=>p.lote)),
  // people: [{x,z}]. Abre las puertas con alguien cerca; sólo se recalculan si alguna se movió. trancada(x, z, y): la
  // puerta de calle de una vivienda trancada (o de un lugar cerrado) no se abre sola (la ronda, como las de adentro).
  // (2026-10-18: al jugador —o.esJugador— no se le abren solas: d.mano, la abrió él con E)
  updateDoors(dt,people,trancada=null){let moved=false;for(const d of doors){/* (primero si alguien la abre, y sólo entonces si está trancada —lo caro—: casi ninguna se abre, y preguntarlo por cada puerta en cada
   cuadro costaba ~1 ms) */const near=(d.mano||people.some(o=>!o.esJugador&&(o.x-d.cx)**2+(o.z-d.cz)**2<6.25&&(d.cy==null||Math.abs((o.feet??o.y??0)-d.cy)<2)))&&!(trancada&&trancada(d.cx,d.cz,d.cy??0)),a=near?Math.min(1,d.a+dt*2.5):Math.max(0,d.a-dt*1.4);if(a!==d.a){d.a=a;moved=true;}}if(moved)refresh();},
  // las puertas de calle cerca de (x, z, y), como world3d.puertasCerca (la hoja: de la bisagra al centro, y otro tanto)
  puertasCerca(x,z,y,r=1.5,trancada=null){const out=[];for(const d of doors){const cy=d.cy??d.y??0;if(Math.abs(cy-y)>1.6||Math.hypot(d.cx-x,d.cz-z)>r)continue;
   out.push({cx:d.cx,cz:d.cz,cy,seg:[d.x,d.z,2*d.cx-d.x,2*d.cz-d.z],get a(){return d.a;},get abierta(){return !!d.mano;},alternar(){d.mano=!d.mano;},trancada:()=>!!trancada?.(d.cx,d.cz,cy)});}return out;},
  setNight(on){for(const m of bounce)m.emissive.set(on?BOUNCE_NIGHT:m.userData.day);for(const m of litMats){m.emissive.set(on?'#ffc777':0);m.emissiveIntensity=on?.9:0;m.opacity=on?.55:.22;}},
  dispose(){for(const o of own)o.dispose();}};
}
