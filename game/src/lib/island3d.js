/* La isla de /demo: una isla flotando en el cielo, con la ciudad del generador en el centro. Desde el paseo del borde de
   la ciudad: una franja verde, la playa, agua baja hasta el borde de la isla, y por todo el borde el agua cae en
   cascada al vacío; donde hay montaña (uno o dos lados) la isla termina en acantilado. Pinos, árboles y palmeras; abajo,
   la roca que cuelga hasta una punta; alrededor, nubes. Se puede caminar por todo (playa, agua baja, praderas,
   montañas) menos el agua honda y el vacío. Todo sale de la semilla de la ciudad. Es sólo paisaje: para el juego, el
   borde de la ciudad sigue siendo una pared. */
import * as THREE from 'three';
import {CELL} from './world3d.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {plantBatched} from './nature3d.js';
import {liftFor} from './sitting3d.js';
import {islaDe,CLIFF,WATER,mascaraRebaje} from '../engine/isla.js';
import {CALLE,TERRAZA} from '../engine/medidas.js';
// (2026-10-16: los arreglos de los huecos junto a las terrazas —sin rampas, rellenos sólo hasta TERRAZA.acceso y el muro
// del andén hasta el lote—; en false, el dibujo de antes, para comparar: 70 huecos en 26 casillas de la ciudad 1)
const SIN_HUECOS=!globalThis.process?.env?.FUGA_CON_HUECOS;// (FUGA_CON_HUECOS=1 en node: el dibujo de antes, para probar el detector)
import {LOWPOLY} from './downtown3d.js';
import {crearRoca} from './isla/roca.js';
import {crearCasas} from './isla/casas.js';
import {crearHuertas} from './isla/huertas.js';
import {crearArboles} from './isla/arboles.js';
import {crearNaturaleza} from './isla/naturaleza.js';
import {crearDetalles} from './isla/detalles.js';
import {crearAgua} from './isla/agua.js';
import {crearConsultas} from './isla/consultas.js';
// Perillas del 3D de la isla. arboles: pinos, árboles de copa, palmeras y la alameda.
// faroles: los de las carreteras de montaña armados acá; con el plano los pone su equipamiento (plano3d.js) y van apagados.
export const ISLA3D={arboles:false,faroles:true};

// Edificios del «Simple Buildings Pack» de Quaternius (CC0, public/models/edificios): cinco casas, hospital, un edificio
// de columnas, dos de departamentos y una tienda, todos con la misma disposición de colores en una paleta de 32×32
// (Textures/): la paleta elige el color de los techos y remates. Son sólo fachada (no tienen interior).
const BUILDING_MODELS=['House','House2','House3','House4','House5','Hospital','Bank','Flat','Flat2','Shop'];
const BUILDING_TEXTURES=['HouseTexture1','HouseTexture2','HouseTexture3','HouseTexture4','Hotel','Shop'];
// El hospital trae una arista suelta («l» en el .obj): con ella el cargador lo convierte entero en líneas, así que se
// quita del texto antes de leerlo.
const BUILDING_SCALE=5; // vienen chicos: una casa mide 1,2 × 1,7; así queda de unos 6 × 8,5 m
let buildingCache=null;
export function loadIslandBuildings(){
 if(buildingCache)return buildingCache;const base='/models/edificios/',models={},textures={},loader=new OBJLoader(),tl=new THREE.TextureLoader();
 buildingCache=Promise.all([...BUILDING_MODELS.map(n=>fetch(base+n+'.obj').then(x=>x.ok?x.text():Promise.reject()).then(t=>{models[n]=loader.parse(t.replace(/^l .*$/gm,''));}).catch(()=>{})),
  ...BUILDING_TEXTURES.map(n=>tl.loadAsync(base+'Textures/'+n+'.png').then(t=>{t.colorSpace=THREE.SRGBColorSpace;t.magFilter=t.minFilter=THREE.NearestFilter;t.generateMipmaps=false;textures[n]=t;}).catch(()=>{}))])
  .then(()=>Object.keys(models).length&&Object.keys(textures).length?{models,textures}:null);
 return buildingCache;
}

function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
// Ruido de valores suave (y su fbm), con la semilla de la ciudad.
function valueNoise(seed){
 const h=(x,y)=>{let n=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(seed|0,1274126177);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;};
 const s=t=>t*t*(3-2*t);
 const v=(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=s(x-xi),yf=s(y-yi);const a=h(xi,yi),b=h(xi+1,yi),c=h(xi,yi+1),d=h(xi+1,yi+1);return a+(b-a)*xf+(c-a)*yf+(a-b-c+d)*xf*yf;};
 return (x,y,oct=4)=>{let sum=0,amp=.5,f=1,norm=0;for(let i=0;i<oct;i++){sum+=v(x*f,y*f)*amp;norm+=amp;amp*=.5;f*=2.03;}return sum/norm;};
}
const hash01=(x,y)=>{let h=Math.imul(Math.round(x*10)|0,374761393)+Math.imul(Math.round(y*10)|0,668265263);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;};
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

export const ISLAND_MARGIN=520;  // hasta dónde puede ir el dron más allá de la ciudad
export {CLIFF};

// El muro de contención de las terrazas: piedra en hiladas irregulares con juntas de mortero (textura de lienzo). La
// textura va en metros del mundo (3 m por repetición), así no se estira en un muro alto ni se encoge en uno bajo: el
// sombreador toma las coordenadas del lugar (x o z a lo largo, y hacia arriba) en vez de las de la caja.
let piedraTex=null;
function muroDePiedra(){
 if(!piedraTex){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d'),r=rng(4242);
  g.fillStyle='#6f675c';g.fillRect(0,0,256,256);// el mortero
  const tonos=['#a39887','#958a7a','#ada290','#8c8273','#b3a996','#9c917f'];let y=0;
  while(y<256){const h=22+Math.floor(r()*16),off=r()*40;let x=-off;
   while(x<256){const w=30+Math.floor(r()*40);g.fillStyle=tonos[Math.floor(r()*tonos.length)];
    const pad=2.2;g.beginPath();g.moveTo(x+pad+r()*2,y+pad+r()*2);g.lineTo(x+w-pad-r()*2,y+pad+r()*2);g.lineTo(x+w-pad-r()*2,y+h-pad-r()*2);g.lineTo(x+pad+r()*2,y+h-pad-r()*2);g.closePath();g.fill();
    // un poco de relieve: luz arriba, sombra abajo
    g.fillStyle='rgba(255,255,255,.08)';g.fillRect(x+pad,y+pad,w-2*pad,3);g.fillStyle='rgba(0,0,0,.12)';g.fillRect(x+pad,y+h-pad-3,w-2*pad,3);
    for(let k=0;k<14;k++){g.fillStyle=r()<.5?'rgba(0,0,0,.07)':'rgba(255,255,255,.07)';g.fillRect(x+r()*w,y+r()*h,2,2);}
    x+=w;}
   y+=h;}
  // la fila de arriba toca la de abajo al repetir: se repinta una junta
  g.fillStyle='#6f675c';g.fillRect(0,254,256,2);
  piedraTex=new THREE.CanvasTexture(c);piedraTex.wrapS=piedraTex.wrapT=THREE.RepeatWrapping;piedraTex.colorSpace=THREE.SRGBColorSpace;piedraTex.anisotropy=4;}
 // (LOWPOLY: la piedra, un gris cálido liso con caras planas)
 const m=new THREE.MeshStandardMaterial(LOWPOLY.on?{color:'#b3a99a',roughness:.95,flatShading:true}:{map:piedraTex,roughness:.95});
 if(!LOWPOLY.on)m.onBeforeCompile=sh=>{
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vMuroP;varying vec3 vMuroN;')
   .replace('#include <begin_vertex>',`#include <begin_vertex>
    vec4 muroP=vec4(transformed,1.0);vec3 muroN=objectNormal;
    #ifdef USE_INSTANCING
     muroP=instanceMatrix*muroP;muroN=mat3(instanceMatrix)*muroN;
    #endif
    vMuroP=(modelMatrix*muroP).xyz;vMuroN=normalize(mat3(modelMatrix)*muroN);`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vMuroP;varying vec3 vMuroN;')
   .replace('#include <map_fragment>',`vec2 muroUV=abs(vMuroN.y)>.5?vMuroP.xz:vec2(abs(vMuroN.x)>abs(vMuroN.z)?vMuroP.z:vMuroP.x,vMuroP.y);
    vec4 sampledDiffuseColor=texture2D(map,muroUV/3.0);diffuseColor*=sampledDiffuseColor;`);};
 m.customProgramCacheKey=()=>'muro-piedra';
 return m;
}

export function buildIsland(map,{plan=null,buildings=null,plants=null,nature=null,furniture=null}={}){
 // La isla como datos (src/engine/isla.js): los macizos, el contorno y la altura de cada punto. El azar r sigue desde ahí.
 const I=islaDe(map),{S,Wm,Hm,cx,cz,r,fbm,sectors,angDiff,mountain,outside,rimOf,edgeAlong,rimAt,rimPoint,beyond}=I,group=new THREE.Group(),own=[];
 // (2026-11-23, la oclusión desde la calle: las plantas de la isla en mallas por lotes —nature3d plantBatched—, no en una
 // InstancedMesh por modelo, cuya esfera era la isla entera y nunca se descartaba; cada planta se apaga sola —setVisiblesFuera—)
 // (la capa de cada planta —capas3d.js—: los árboles y palmeras de la isla también son «naturaleza:arboles», para quitarlos con los de la ciudad)
 const plantas=[],plantar=(kit,name,list,g,opt)=>{const b=plantBatched(kit,name,list,g,{...opt,capa:/tree|pine|palm|birch|willow|arbol|pino|palmera|coconut|banana/i.test(name)?'naturaleza:arboles':'naturaleza:plantas'});if(b)plantas.push(b);return b?b.n:0;};
 // El rebaje de la montaña, sólo junto a la grilla (la huella del plano): el resto, la montaña natural.
 if(plan?.isla?.huella)I.setMascara(mascaraRebaje(plan.isla.huella));
 // Con el plano, cada casa se asienta al nivel del suelo frente a su puerta, y el terreno se rebaja o se rellena alrededor
 // (desbaste): plano en la casa más PAD_M m, y empalma con la ladera en PAD_B m. Así se camina alrededor y se entra a
 // todas sin zócalo. Todo lo que mira la altura (el terreno, los árboles, los senderos, la gente) ve el terreno ya
 // desbastado. La casa mira a +z local (el frente).
 const land0=I.landH;// el terreno natural, sin desbastes (I se tapa más abajo con la isla del plano)
 const PAD_M=2.5,PAD_B=6,pads=[];
 if(plan?.isla)for(const L of plan.isla.lots){if(L.nivel!=null)continue;const q=L.rect,F=L.front,ry=F==='S'?0:F==='N'?Math.PI:F==='E'?Math.PI/2:-Math.PI/2,horiz=F==='N'||F==='S',w=(horiz?q.w:q.h)-.8,d=(horiz?q.h:q.w)-.8,x=q.x+q.w/2,z=q.y+q.h/2;
  const fx=x+Math.sin(ry)*(d/2+2),fz=z+Math.cos(ry)*(d/2+2);pads.push({x,z,ry,w,d,h:Math.max(I.landH(fx,fz),.25),R:Math.hypot(w,d)/2+PAD_M+PAD_B,id:L.id});}
 // (2026-10-16, medido sin pantalla —validar-oclusion—: los objetos de base plana del plano —banca, kiosco, parada,
 // salvavidas, papelera, hidrante— sobre el terreno natural, con su plataforma: la malla del terreno va en triángulos de
 // 2,6 m y en una ladera dejaba una esquina flotando o hundida hasta 21 cm aunque el 2D la viera pareja)
 for(const o of plan?.equipamiento||[]){if(!['banca','papelera','kiosco','parada','salvavidas','hidrante'].includes(o.tipo)||outside(o.x,o.z)<=0)continue;const w=o.largo||.6,d=o.fondo||.6;
  pads.push({x:o.x,z:o.z,ry:o.ang||0,w,d,h:null,obj:true,m:2.8,b:2.5,R:Math.hypot(w,d)/2+2.8+2.5});}// (m: un triángulo de la malla —2,6 m— de margen: si no, sus vértices quedaban afuera de la plataforma)
 // (las plataformas que se tocan van juntas, a una sola altura —la de la primera—: dos bancas a 4 m se torcían una a la otra)
 {const ob=pads.filter(p=>p.obj);for(const p of ob)p.grupo=p;const raiz=p=>{while(p.grupo!==p)p=p.grupo;return p;};
  for(let i=0;i<ob.length;i++)for(let j=i+1;j<ob.length;j++){const a=ob[i],b=ob[j];if(Math.hypot(a.x-b.x,a.z-b.z)<Math.hypot(a.w,a.d)/2+Math.hypot(b.w,b.d)/2+a.m+b.m){const ra=raiz(a),rb=raiz(b);if(ra!==rb)rb.grupo=ra;}}
  for(const p of ob)p.grupo=raiz(p);}
 // Las terrazas de los pueblos (etapa 9): cada casilla del pueblo es una meseta plana a su nivel; alrededor del pueblo el
 // terreno empalma en TER_B m. terrazaAt da el nivel de la casilla de un punto (o null).
 const TER_B=6,ter=new Map();if(plan?.isla)for(const c of plan.isla.cells)if(c.terraza!=null)ter.set(c.x+','+c.y,c.terraza);
 const terrazaAt=(x,z)=>ter.get(Math.floor(x/6)+','+Math.floor(z/6))??null;
 // Las casillas de lote al borde de una calle de la grilla que queda más baja que el lote: ahí va una rampa que sube
 // (island3d, junto a las calles) y su bloque se dibuja más bajo, a la altura más baja de la calle a lo largo de la casilla.
 // Se llena cuando ya están las calles (rampaTope); rampaArriba(cx, cy) dice si una casilla es así.
 const rampas=new Map(),rampaArriba=(cx,cy)=>rampas.has(cx+','+cy);
 const nearTerraza=(x,z)=>{const cx=Math.floor(x/6),cz=Math.floor(z/6);let best=Infinity,lv=null;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const v=ter.get((cx+dx)+','+(cz+dz));if(v==null)continue;
   const qx=Math.max((cx+dx)*6,Math.min(x,(cx+dx+1)*6)),qz=Math.max((cz+dz)*6,Math.min(z,(cz+dz+1)*6)),d=Math.hypot(qx-x,qz-z);if(d<best){best=d;lv=v;}}return {d:best,lv};};
 // Las carreteras de montaña (etapa 9): el trazado por casillas se suaviza (Chaikin, dos pasadas) y su altura es la del
 // terreno promediada a lo largo (unos 30 m), con el nivel de la terraza en los pueblos. El terreno se corta o se rellena a
 // lo ancho (ROAD_W) y empalma en ROAD_B m. roadAt(x,z) da la carretera más cercana: {d, h} (d: distancia al eje).
 // La sección de una calle de la ciudad (world3d.js): 6 m, 4 de asfalto y 1 m de andén a cada lado, 15 cm arriba.
 const ROAD_W=6,ASF=4,CURB_H=.15,ROAD_B=6,roads=[],roadLights=[];// roadLights: los faroles de las carreteras (el demo les pone luz de noche)
 // Con el trazado de la serpentina (r.puntos: x, z y la altura de la carretera) se usa tal cual: ya es suave y su
 // perfil respeta la pendiente máxima; si no, el trazado por casillas se suaviza y la altura sale del terreno.
 if(plan?.isla?.carreteras)for(const r of plan.isla.carreteras){if(r.puntos){
   // La carretera empieza en el borde de afuera de la casilla del muro, que la ciudad ya dibuja como calle (world3d.js):
   // sigue la carrera sin costura. Al final, la mini rotonda (r.rotonda).
   // En cada cruce la calle es plana hasta el borde del cruce (ROAD_W/2): un punto ahí a la altura del cruce, así el
   // terreno, la calle dibujada y las rampas usan el mismo perfil.
   const pts=r.puntos.map(p=>({...p})),ini=r.extremos?.[0]||null,fin=r.extremos?.[1]||null,plano=(a,b)=>{const l=Math.hypot(b.x-a.x,b.z-a.z);return l>ROAD_W?{...a,x:a.x+(b.x-a.x)*ROAD_W/2/l,z:a.z+(b.z-a.z)*ROAD_W/2/l,h:a.h}:null;};
   if(ini&&pts.length>1){const q=plano(pts[0],pts[1]);if(q)pts.splice(1,0,q);}if(fin&&pts.length>1){const q=plano(pts.at(-1),pts.at(-2));if(q)pts.splice(pts.length-1,0,q);}
   roads.push({RW:r.ancho||ROAD_W,ini,fin,muro:!!r.desde,P:pts.map(p=>[p.x,p.z]),H:pts.map(p=>p.h),IZ:pts.map(p=>p.izq||0),DE:pts.map(p=>p.der||0),rot:r.rotonda||null});continue;}let P=r.map(([x,y])=>[(x+.5)*6,(y+.5)*6]);
  for(let it=0;it<2;it++){const Q=[P[0]];for(let i=0;i+1<P.length;i++){const [ax,az]=P[i],[bx,bz]=P[i+1];Q.push([ax*.75+bx*.25,az*.75+bz*.25],[ax*.25+bx*.75,az*.25+bz*.75]);}Q.push(P.at(-1));P=Q;}
  const raw=P.map(([x,z])=>terrazaAt(x,z)??I.landH(x,z)),acc=[0];for(let i=1;i<P.length;i++)acc.push(acc[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  const H=P.map((_,i)=>{const tv=terrazaAt(...P[i]);if(tv!=null)return tv;let sw=0,sh=0;for(let j=0;j<P.length;j++){const d=Math.abs(acc[j]-acc[i]);if(d>15)continue;const w=1-d/16;sw+=w;sh+=w*raw[j];}return sh/sw;});
  roads.push({P,H});}
 const segGrid=new Map(),SG=12;for(const [ri,R] of roads.entries())for(let i=0;i+1<R.P.length;i++){const [ax,az]=R.P[i],[bx,bz]=R.P[i+1];const pad=(R.RW||ROAD_W)/2+ROAD_B;
  const pad2=pad+(R.IZ?Math.max(R.IZ[i],R.DE[i],R.IZ[i+1],R.DE[i+1]):0);
  for(let gz=Math.floor((Math.min(az,bz)-pad2)/SG);gz<=Math.floor((Math.max(az,bz)+pad2)/SG);gz++)for(let gx=Math.floor((Math.min(ax,bx)-pad2)/SG);gx<=Math.floor((Math.max(ax,bx)+pad2)/SG);gx++){const k=gx+','+gz;(segGrid.get(k)||segGrid.set(k,[]).get(k)).push([ri,i]);}}
 const roadAt=(x,z)=>{const L=segGrid.get(Math.floor(x/SG)+','+Math.floor(z/SG))||[];let best=null;for(const [ri,i] of L){const R=roads[ri],[ax,az]=R.P[i],[bx,bz]=R.P[i+1],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2)),d=Math.max(0,Math.hypot(ax+dx*t-x,az+dz*t-z)-((R.RW||ROAD_W)-ROAD_W)/2);// una avenida: como una calle más ancha
   if(!best||d<best.d){const side=(x-ax)*(-dz)+(z-az)*dx>=0,w=R.IZ?(side?R.IZ[i]+(R.IZ[i+1]-R.IZ[i])*t:R.DE[i]+(R.DE[i+1]-R.DE[i])*t):0;best={d,h:R.H[i]+(R.H[i+1]-R.H[i])*t,w};}}
  // La rotonda cuenta como carretera: plana hasta su borde (R) y, afuera, empalma igual que una carretera.
  for(const R of roads){const o=R.rot;if(!o)continue;const d=Math.hypot(x-o.x,z-o.z)-o.R+ROAD_W/2;if(d<ROAD_W/2+ROAD_B+2&&(!best||d<best.d))best={d:Math.max(0,d),h:o.h,w:0};}return best;};
 // Lejos de la carretera y de sus franjas (1,5 m más allá del borde): ahí no van árboles, rocas ni arbustos.
 const offRoad=(x,z)=>{if(!roads.length)return true;const rd=roadAt(x,z);return !rd||rd.d>ROAD_W/2+rd.w+1.5;};
 if(plan?.isla&&roads.length)for(const c of plan.isla.cells){if(!c.lote)continue;const x=(c.x+.5)*6,z=(c.y+.5)*6,rd=roadAt(x,z);if(!rd||rd.d>ROAD_W/2+3.5)continue;
  let mn=Infinity;for(const [ox,oz] of [[-3,-3],[3,-3],[-3,3],[3,3]]){const r2=roadAt(x+ox,z+oz);if(r2&&r2.d<ROAD_W/2+.5)mn=Math.min(mn,r2.h);}
  // (2026-10-16, Miguel: «siguen habiendo huecos en los escalones»: sin rampas —cada mitad va a la altura de su calle y no
  // hacen falta—: la casilla con rampa no llevaba bloque y, donde la calle de al lado no la dibujaba, quedaba hueca hasta
  // abajo de la isla. El bloque de la terraza baja con su muro hasta el andén, como entre dos terrazas)
  if(mn<Infinity&&c.terraza>mn+.07+CURB_H+.05&&!SIN_HUECOS){rampas.set(c.x+','+c.y,{orig:c.terraza,low:mn-.1});ter.set(c.x+','+c.y,mn-.4);}}// el terreno, debajo de la rampa
 const padded=f=>pads.length||ter.size||roads.length?(x,z)=>{const h0=f(x,z);if(ter.size){const v=terrazaAt(x,z);if(v!=null)return v;}
  // La carretera y su franja de ese lado quedan planas a la altura de la carretera; afuera, empalma en ROAD_B m.
  // (las plataformas de los objetos —P.obj— se aplican encima de todo lo demás: una banca junto a una calle del monte quedaba
  // en el empalme con la calle y sin su plataforma; 2026-10-16, validar-oclusion)
  const conObj=h=>{let best=1,ph=h;for(const P of pads){if(!P.obj)continue;const dx=x-P.x,dz=z-P.z;if(dx*dx+dz*dz>P.R*P.R)continue;
    const lx=dx*Math.cos(P.ry)-dz*Math.sin(P.ry),lz=dx*Math.sin(P.ry)+dz*Math.cos(P.ry),e=Math.max(Math.abs(lx)-(P.w/2+P.m),0),g=Math.max(Math.abs(lz)-(P.d/2+P.m),0),t=smooth(0,P.b,Math.hypot(e,g));
    if(t<best){best=t;const G=P.grupo||P;ph=G.h??(G.h=sinObj(G.x,G.z));}}return best>=1?h:ph+(h-ph)*best;};
  const rd=roads.length?roadAt(x,z):null;if(rd){const flat=ROAD_W/2+rd.w;if(rd.d<flat+ROAD_B){const t=smooth(0,ROAD_B,rd.d-flat);return conObj(rd.h+(h0-rd.h)*t);}}
  if(ter.size){const n=nearTerraza(x,z);if(n.d<TER_B)return conObj(n.lv+(h0-n.lv)*smooth(0,TER_B,n.d));}let best=1,ph=h0;for(const P of pads){if(P.obj)continue;const dx=x-P.x,dz=z-P.z;if(dx*dx+dz*dz>P.R*P.R)continue;
   const lx=dx*Math.cos(P.ry)-dz*Math.sin(P.ry),lz=dx*Math.sin(P.ry)+dz*Math.cos(P.ry),e=Math.max(Math.abs(lx)-(P.w/2+PAD_M),0),g=Math.max(Math.abs(lz)-(P.d/2+PAD_M),0),t=smooth(0,PAD_B,Math.hypot(e,g));
   if(t<best){best=t;ph=P.h;}}return conObj(best>=1?h0:ph+(h0-ph)*best);}:f;
 // (la altura de la plataforma de un objeto: la del terreno con todo lo demás en su centro —sin las plataformas de objetos—)
 let sinObj=(x,z)=>0;
 const landH=padded(I.landH);{const sinP=pads.filter(p=>p.obj),guard=pads.slice();sinObj=(x,z)=>{const keep=pads.splice(0,pads.length,...guard.filter(p=>!p.obj));const h=landH(x,z);pads.splice(0,pads.length,...keep);return h;};}
 const height=(x,z)=>{if(outside(x,z)<0)return -.02;return beyond(x,z)>0?CLIFF:landH(x,z);};
 // La malla del terreno, bajo y junto a las terrazas, queda por debajo de la meseta más baja cercana (los bloques de las
 // terrazas dibujan el piso ahí): así no asoma una rampa entre dos mesetas.
 // los cruces de la grilla del monte (las puntas de sus calles): centro, altura y medio lado (la calle más ancha que llega)
 const nodosCruce=(()=>{const m=new Map();for(const r of plan?.isla?.carreteras||[])for(const e of r.extremos||[]){if(!e)continue;const k=e.id;const c=m.get(k)||m.set(k,{x:e.x,z:e.z,h:e.h,R:0}).get(k);c.R=Math.max(c.R,(r.ancho||ROAD_W)/2);}return [...m.values()];})();
 const meshH=(x,z)=>{let h=height(x,z);
  // Bajo la carretera (y un poco a los costados) la malla queda debajo del asfalto: la malla es más gruesa que la cinta.
  if(roads.length){const rd=roadAt(x,z);if(rd&&rd.d<ROAD_W/2+.5)h=Math.min(h,rd.h-.35);// sólo debajo (afuera, sin zanja)
   // (2026-10-16, medido sin pantalla —validar-suelo—: junto a la calle, la ladera queda a la altura del andén un paso de
   // la malla más allá de su borde y desde ahí sube como mucho a 45°: si no, el triángulo entre un vértice bajo la calle y
   // otro alto en la ladera pasaba por encima del andén —hasta 63 cm—)
   else if(rd&&rd.d<ROAD_W/2+rd.w+2*step)h=Math.min(h,rd.h+.07+CURB_H+Math.max(0,rd.d-ROAD_W/2-rd.w-step));}// (hasta dos pasos de malla: más lejos ningún triángulo cruza el andén, y pisaba las plataformas de las bancas)
  // (y en las esquinas de los cruces —el cuadro del cruce y sus andenes, Rw por lado—: el mismo talud desde su borde)
  for(const c of nodosCruce){const dch=Math.max(Math.abs(x-c.x),Math.abs(z-c.z))-c.R;if(dch<0)h=Math.min(h,c.h-.35);else if(dch<2*step)h=Math.min(h,c.h+.07+CURB_H+Math.max(0,dch-step));}// (adentro del cuadro, debajo del asfalto)
  if(!ter.size)return h;const cx=Math.floor(x/6),cz=Math.floor(z/6);let lo=Infinity;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const v=ter.get((cx+dx)+','+(cz+dz));if(v==null)continue;
   const qx=Math.max((cx+dx)*6,Math.min(x,(cx+dx+1)*6)),qz=Math.max((cz+dz)*6,Math.min(z,(cz+dz+1)*6));if(Math.hypot(qx-x,qz-z)<4.5)lo=Math.min(lo,v);}return lo<Infinity?Math.min(h,lo-.4):h;};

 // ---------- Arriba: el terreno low-poly, con caras planas y color por altura y pendiente ----------
 const reach=Math.max(...Array.from({length:72},(_,i)=>{const a=i/72*Math.PI*2;return edgeAlong(a)+rimOf(a);}))+20;
 const step=Math.max(2.6,reach*2/240),x0=cx-reach,z0=cz-reach,n=Math.ceil(reach*2/step);
 // Los vértices que caen fuera de la isla se corren justo al borde: así la orilla sigue el contorno (sin escalones).
 const Hh=new Float32Array((n+1)*(n+1)),VX=new Float32Array((n+1)*(n+1)),VZ=new Float32Array((n+1)*(n+1));
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){let x=x0+i*step,z=z0+j*step;const k=j*(n+1)+i;
  if(beyond(x,z)>0){const a=Math.atan2(z-cz,x-cx),R=rimAt(a);x=cx+Math.cos(a)*R;z=cz+Math.sin(a)*R;Hh[k]=landH(x,z);}else Hh[k]=meshH(x,z);VX[k]=x;VZ[k]=z;}
 const pos=[],col=[],c=new THREE.Color(),peakMax=Math.max(...sectors.map(s=>s.peak));
 const SAND=new THREE.Color('#ead7a4'),WET=new THREE.Color('#cdb684'),GRASS=new THREE.Color('#86ad4f'),SUN=new THREE.Color('#c7c45a'),FOREST=new THREE.Color('#5a8a43'),ROCK=new THREE.Color('#8f8070'),SNOW=new THREE.Color('#f0f2ef'),EARTH=new THREE.Color('#7a5638'),EARTH2=new THREE.Color('#5a4030'),MUD=new THREE.Color('#6d7f5a');
 // La arena: del lado de la playa empieza en la orilla de la ciudad; junto a la montaña, lo bajo es pradera.
 const isSand=(x,z)=>mountain(Math.atan2(z-cz,x-cx))<=.25;
 // (2026-10-16, medido sin pantalla —validar-triangulos—: un triángulo del terreno que queda entero debajo de una terraza
 // —su meseta, sin rampa— o de una calle —asfalto y andenes, o el cuadro de un cruce— no se ve nunca: no se dibuja. Ni
 // los que no tienen área. La física del terreno sale de la grilla de alturas, no de estos triángulos)
 const tapado=(x,z)=>{const k=Math.floor(x/6)+','+Math.floor(z/6);if(ter.has(k)&&!rampas.has(k))return true;
  if(roads.length){const rd=roadAt(x,z);if(rd&&rd.d<ROAD_W/2+rd.w-.05)return true;}
  for(const c of nodosCruce)if(Math.max(Math.abs(x-c.x),Math.abs(z-c.z))<c.R-.05)return true;return false;};
 const tri=(a,b,d)=>{
  {const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<2e-6)return;}
  if(tapado(a[0],a[2])&&tapado(b[0],b[2])&&tapado(d[0],d[2])&&tapado((a[0]+b[0]+d[0])/3,(a[2]+b[2]+d[2])/3))return;
  const hy=(a[1]+b[1]+d[1])/3,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
  const nn=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],len=Math.hypot(...nn)||1,slope=1-Math.abs(nn[1]/len),mx=(a[0]+b[0]+d[0])/3,mz=(a[2]+b[2]+d[2])/3;
  if(hy<-4)c.copy(EARTH).lerp(EARTH2,fbm(mx*.05,mz*.05,2));
  // Arena sólo donde la isla da al agua: junto a la montaña, lo bajo es pradera.
  else if(hy<1.6&&isSand(mx,mz))c.copy(hy<WATER?WET:SAND);
  else if(hy>peakMax*.72&&hy>55&&slope<.55)c.copy(SNOW);else if(slope>.62||hy>peakMax*.6)c.copy(ROCK);
  else c.copy(GRASS).lerp(SUN,smooth(.5,.75,fbm(mx*.015+20,mz*.015,2))*.8).lerp(FOREST,smooth(.5,.72,fbm(mx*.02,mz*.02,2))*.7);
  c.multiplyScalar(.93+.14*fbm(mx*.3,mz*.3,1));
  for(const p of [a,b,d]){pos.push(...p);col.push(c.r,c.g,c.b);}
 };
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const X=x0+i*step,Z=z0+j*step;
  if(X>step&&Z>step&&X+step<Wm-step&&Z+step<Hm-step)continue;                              // bajo la ciudad no hace falta
  // bajo un lote (su bloque o su rampa lo tapan entero) tampoco: no queda terreno escondido debajo
  if(ter.size&&[[X,Z],[X+step,Z],[X,Z+step],[X+step,Z+step]].every(([x,z])=>ter.has(Math.floor(x/6)+','+Math.floor(z/6))))continue;
  if([[X,Z],[X+step,Z],[X,Z+step],[X+step,Z+step]].every(([x,z])=>beyond(x,z)>0))continue; // fuera de la isla
  const p=(ii,jj)=>{const k=jj*(n+1)+ii;return [VX[k],Hh[k],VZ[k]];};
  const a=p(i,j),b=p(i+1,j),d=p(i,j+1),e=p(i+1,j+1);
  if((i+j)%2){tri(a,d,b);tri(b,d,e);}else{tri(a,d,e);tri(a,e,b);}
 }

 // LA ROCA QUE CUELGA BAJO LA ISLA (isla/roca.js): el armado le presta lo suyo y recibe lo que usa.
 const ROCA_=crearRoca({get r(){return r;},get edgeAlong(){return edgeAlong;},get rimOf(){return rimOf;},get fbm(){return fbm;},get cx(){return cx;},get cz(){return cz;},get c(){return c;},get pos(){return pos;},get col(){return col;},get rimAt(){return rimAt;},get landH(){return landH;},get group(){return group;},get own(){return own;}});
 const {N,SK,skirt,depth}=ROCA_;
 // LAS CASAS DE LA PLAYA Y LAS AFUERAS (isla/casas.js): el armado le presta lo suyo y recibe lo que usa.
 const CASAS_=crearCasas({get plan(){return plan;},get offRoad(){return offRoad;},get height(){return height;},get x0(){return x0;},get r(){return r;},get reach(){return reach;},get z0(){return z0;},get hash01(){return hash01;},get cx(){return cx;},get cz(){return cz;},get pads(){return pads;},get beyond(){return beyond;},get outside(){return outside;},get buildings(){return buildings;},get BUILDING_SCALE(){return BUILDING_SCALE;}});
 const {fromPlan,modelHouses,houses,nearHouse,FH,unevenness}=CASAS_;
 // LAS HUERTAS Y LOS FRUTALES (isla/huertas.js): el armado le presta lo suyo y recibe lo que usa.
 const HUERTAS_=crearHuertas({get rng(){return rng;},get map(){return map;},get fromPlan(){return fromPlan;},get plan(){return plan;},get plants(){return plants;},get modelHouses(){return modelHouses;},get houses(){return houses;},get height(){return height;},get beyond(){return beyond;},get outside(){return outside;},get group(){return group;},get own(){return own;},get plantar(){return plantar;}});
 const {inPlot,enLote,pr,plots}=HUERTAS_;
 // LOS PINOS, LOS ÁRBOLES REDONDOS Y LAS PALMERAS (isla/arboles.js): el armado le presta lo suyo y recibe lo que usa.
 const ARBOLES_=crearArboles({get reach(){return reach;},get beyond(){return beyond;},get outside(){return outside;},get nearHouse(){return nearHouse;},get inPlot(){return inPlot;},get offRoad(){return offRoad;},get roads(){return roads;},get r(){return r;},get ROAD_W(){return ROAD_W;},get height(){return height;},get roadAt(){return roadAt;},get enLote(){return enLote;},get CURB_H(){return CURB_H;},get x0(){return x0;},get z0(){return z0;},get peakMax(){return peakMax;},get fbm(){return fbm;},get I(){return I;},get cz(){return cz;},get cx(){return cx;},get ISLA3D(){return ISLA3D;},get group(){return group;},get own(){return own;},get nature(){return nature;}});
 const {round,span,palms,fronds,inst}=ARBOLES_;
 // LA NATURALEZA DE LOS PRADOS (isla/naturaleza.js): el armado le presta lo suyo y recibe lo que usa.
 const NATURALEZA_=crearNaturaleza({get nature(){return nature;},get rng(){return rng;},get map(){return map;},get plantar(){return plantar;},get group(){return group;},get round(){return round;},get hash01(){return hash01;},get x0(){return x0;},get span(){return span;},get z0(){return z0;},get height(){return height;},get beyond(){return beyond;},get outside(){return outside;},get nearHouse(){return nearHouse;},get inPlot(){return inPlot;},get plants(){return plants;},get palms(){return palms;},get fronds(){return fronds;},get pr(){return pr;},get fbm(){return fbm;},get inst(){return inst;},get r(){return r;},get N(){return N;},get SK(){return SK;},get skirt(){return skirt;},get FH(){return FH;},get furniture(){return furniture;},get houses(){return houses;},get own(){return own;}});
 const {piece,DW,at,box,put,lampMat,prism,windowMat,T,stairOf,DH,rocks,doorLeaves,seats,sleeps,edgeMeshes}=NATURALEZA_;
 // LOS DETALLES DE LAS CASAS (isla/detalles.js): el armado le presta lo suyo y recibe lo que usa.
 const DETALLES_=crearDetalles({get piece(){return piece;},get houses(){return houses;},get hash01(){return hash01;},get DW(){return DW;},get FH(){return FH;},get at(){return at;},get height(){return height;},get inst(){return inst;},get box(){return box;},get put(){return put;},get lampMat(){return lampMat;},get own(){return own;},get prism(){return prism;},get windowMat(){return windowMat;},get buildings(){return buildings;},get modelHouses(){return modelHouses;},get BUILDING_SCALE(){return BUILDING_SCALE;},get group(){return group;},get T(){return T;},get stairOf(){return stairOf;}});
 const {houseFloor,inHouse,local,insideFloor}=DETALLES_;
 // EL AGUA Y SUS CAÍDAS (isla/agua.js): el armado le presta lo suyo y recibe lo que usa.
 const AGUA_=crearAgua({get own(){return own;},get edgeAlong(){return edgeAlong;},get rimOf(){return rimOf;},get cx(){return cx;},get cz(){return cz;},get fbm(){return fbm;},get outside(){return outside;},get I(){return I;},get height(){return height;},get smooth(){return smooth;},get group(){return group;},get depth(){return depth;},get r(){return r;},get inst(){return inst;}});
 const {seaMat,fallMat,mistMat}=AGUA_;
 // ---------- Nubes: racimos low-poly alrededor y por debajo, que giran despacio ----------
 const clouds=new THREE.Group(),puff=new THREE.IcosahedronGeometry(1,1),cloudMat=new THREE.MeshStandardMaterial({color:'#fff6ea',roughness:1,flatShading:true,emissive:'#fff1e0',emissiveIntensity:.15});own.push(puff,cloudMat);
 const items=[];
 for(let i=0;i<46;i++){const a=r()*Math.PI*2,R=reach+60+r()*520,y=-260+r()*330,s=10+r()*16;
  for(let k=0;k<4+Math.floor(r()*3);k++)items.push({x:Math.cos(a)*R+(r()-.5)*s*2.4,y:y+(r()-.3)*s*.5,z:Math.sin(a)*R+(r()-.5)*s*1.4,sx:s*(.8+r()*.6),sy:s*(.45+r()*.25),sz:s*(.7+r()*.5)});}
 const cm=new THREE.InstancedMesh(puff,cloudMat,items.length),o=new THREE.Object3D();items.forEach((it,i)=>{o.position.set(it.x,it.y,it.z);o.scale.set(it.sx,it.sy,it.sz);o.updateMatrix();cm.setMatrixAt(i,o.matrix);});
 clouds.add(cm);clouds.position.set(cx,0,cz);group.add(clouds);

 // LOS NOMBRES DE LA ISLA Y LO QUE LA VISTA CONSULTA (isla/consultas.js): el armado le presta lo suyo y recibe lo que usa.
 const CONSULTAS_=crearConsultas({get rng(){return rng;},get map(){return map;},get sectors(){return sectors;},get mountain(){return mountain;},get angDiff(){return angDiff;},get smooth(){return smooth;},get houses(){return houses;},get modelHouses(){return modelHouses;},get own(){return own;},get group(){return group;},get edgeAlong(){return edgeAlong;},get rimAt(){return rimAt;},get cx(){return cx;},get cz(){return cz;},get landH(){return landH;},get houseFloor(){return houseFloor;},get DH(){return DH;},get clouds(){return clouds;},get CASAS_(){return CASAS_;},get windowMat(){return windowMat;},get lampMat(){return lampMat;},get cloudMat(){return cloudMat;},get seaMat(){return seaMat;},get fallMat(){return fallMat;},get mistMat(){return mistMat;},get rocks(){return rocks;},get outside(){return outside;},get beyond(){return beyond;},get height(){return height;},get inHouse(){return inHouse;},get local(){return local;},get x0(){return x0;},get reach(){return reach;},get z0(){return z0;},get unevenness(){return unevenness;},get doorLeaves(){return doorLeaves;}});
 const {update,updateDoors,setNight,dispose,walkable,where,spot,doorPath,beaches,agua}=CONSULTAS_;
 // ---------- Del plano: senderos, plazas, el globo y el parapente ----------
 // Los senderos: losetas de tierra cada 1,2 m entre casillas de sendero vecinas (y hacia las plazas), sobre el terreno.
 // Las plazas: una loseta clara por casilla. El globo, inflado y atado en la arena; el parapente, desplegado al borde.
 if(fromPlan){const I=plan.isla,Cs=6,ck=(x,y)=>x+','+y,byK=new Map(I.cells.map(c=>[ck(c.x,c.y),c])),tiles=[],plz=[];
  // Cada loseta se apoya en el terreno: se inclina con la pendiente del lugar (e: a qué distancia se mide).
  const UP=new THREE.Vector3(0,1,0),tilt=(x,z,e)=>{const n=new THREE.Vector3(-(height(x+e,z)-height(x-e,z))/(2*e),1,-(height(x,z+e)-height(x,z-e))/(2*e)).normalize();return new THREE.Quaternion().setFromUnitVectors(UP,n);};
  for(const c of I.cells){if(c.terraza!=null)continue;if(c.plaza!=null){const x=(c.x+.5)*Cs,z=(c.y+.5)*Cs,hs=[[-2.5,-2.5],[2.5,-2.5],[-2.5,2.5],[2.5,2.5],[0,0]].map(([a,b])=>height(x+a,z+b));plz.push({x,y:hs.reduce((a,b)=>a+b,0)/hs.length+.06,z,q:tilt(x,z,2.5)});}
   if(!c.sendero||c.carretera)continue;for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){const nb=byK.get(ck(c.x+dx,c.y+dy));if(!nb||!(nb.sendero||nb.plaza!=null)||nb.carretera)continue;if((dx<0||dy<0)&&nb.sendero)continue;
    const ax=(c.x+.5)*Cs,az=(c.y+.5)*Cs,bx=(nb.x+.5)*Cs,bz=(nb.y+.5)*Cs;for(let t=0;t<=1.0001;t+=.2){const x=ax+(bx-ax)*t,z=az+(bz-az)*t;tiles.push({x,y:height(x,z)+.04,z,q:tilt(x,z,.8)});}}}
  // Una loseta en cada salida del muro donde arranca un sendero (no en las de las avenidas: ahí la ciudad pone calle).
  const conSendero=I.cells.some(c=>c.sendero),deAvenida=new Set((I.carreteras||[]).filter(r=>r.desde).map(r=>r.desde.join(',')));
  if(conSendero)for(const g of I.gates){if(deAvenida.has(g.x+','+g.y))continue;const x=(g.x+.5)*Cs,z=(g.y+.5)*Cs;tiles.push({x,y:height(x,z)+.04,z,q:tilt(x,z,.8)});}
  const tileG=new THREE.BoxGeometry(1.5,.08,1.5),tileM=new THREE.MeshStandardMaterial({color:'#a8865c',roughness:1}),plazaG=new THREE.BoxGeometry(Cs+.4,.3,Cs+.4),plazaM=new THREE.MeshStandardMaterial({color:'#d9d2bf',roughness:.95});own.push(tileG,tileM,plazaG,plazaM);
  const im=(geo,mat,list)=>{if(!list.length)return;const M=new THREE.InstancedMesh(geo,mat,list.length),o=new THREE.Object3D();list.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);if(p.q)o.quaternion.copy(p.q);else o.quaternion.identity();o.updateMatrix();M.setMatrixAt(i,o.matrix);});M.receiveShadow=true;group.add(M);};
  im(tileG,tileM,tiles);im(plazaG,plazaM,plz);
  // Las carreteras: una cinta de asfalto de ROAD_W m sobre el terreno ya cortado, la línea amarilla al medio y, del lado
  // del barranco (donde el terreno de afuera cae más de 1,5 m), postes y baranda.
  if(roads.length){const spos=[],tpos=[],tcol=[],yel=[],pos=[],uv=[],idx=[],dash=[],posts=[],rails=[],lamps=[],arms=[],heads=[],wpos=[],wuv=[],widx=[];
   const up=(arr,ix,a,b,c)=>{const A=arr.slice(a*3,a*3+3),B=arr.slice(b*3,b*3+3),C=arr.slice(c*3,c*3+3),ny=(B[2]-A[2])*(C[0]-A[0])-(B[0]-A[0])*(C[2]-A[2]);if(ny>=0)ix.push(a,b,c);else ix.push(a,c,b);};
   // Recorta una polilínea d m desde su comienzo (la punta queda a la altura de la punta original: el cruce es plano).
   const recorta=(P,H,d)=>{let acc=0;for(let i=1;i<P.length;i++){const l=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);if(acc+l>d+.01){const t=(d-acc)/l;
     return [[[P[i-1][0]+(P[i][0]-P[i-1][0])*t,P[i-1][1]+(P[i][1]-P[i-1][1])*t],...P.slice(i)],[H[0],...H.slice(i)]];}acc+=l;}return [P,H];};
   // Los cruces de la grilla (como los de la ciudad): un cuadro plano de ROAD_W por lado en cada punta que no es el muro;
   // cada calle que llega se recorta hasta su borde. cruces: id → {x, z, h, brazos (direcciones de las calles que llegan)}.
   const cruces=new Map(),anota=(e,q,w=ROAD_W)=>{if(!e)return;const c=cruces.get(e.id)||cruces.set(e.id,{x:e.x,z:e.z,h:e.h,brazos:[],w:0}).get(e.id);c.w=Math.max(c.w,w);const l=Math.hypot(q[0]-e.x,q[1]-e.z)||1;c.brazos.push({d:[Math.round((q[0]-e.x)/l),Math.round((q[1]-e.z)/l)],g:((q[2]??e.h)-e.h)/Math.max(1,l-ROAD_W/2)});};// la pendiente empieza en el borde del cruce
   const sideTop=(x0,z0,x1,z1,y)=>{const b=wpos.length/3;wpos.push(x0,y,z0,x1,y,z0,x0,y,z1,x1,y,z1);wuv.push(x0/6,z0/6,x1/6,z0/6,x0/6,z1/6,x1/6,z1/6);up(wpos,widx,b,b+1,b+2);up(wpos,widx,b+1,b+3,b+2);};
   const face=(ax,az,bx,bz,ylo,yhi)=>{const c=wpos.length/3;wpos.push(ax,yhi,az,ax,ylo,az,bx,yhi,bz,bx,ylo,bz);wuv.push(0,0,0,.03,1,0,1,.03);widx.push(c,c+1,c+2,c+1,c+3,c+2);};
   // (el asfalto: en las calles de la grilla —las de 12 m o más—, la calzada del 2D, ancho − 2·CALLE.vereda: andenes de 3 m
   // como los del plano, donde van sus árboles y faroles; hasta 2026-10-16 era ancho − 2, andenes de 1 m)
   const asfDe=w=>w>=12?w-2*CALLE.vereda:w-2;
   for(const R of roads){let {P,H}=R;const base0=pos.length/3,ROAD_W=R.RW,ASF=asfDe(ROAD_W),av=ROAD_W>6;
    if(R.ini){const k=P.length>2?2:1;anota(R.ini,[...P[k],H[k]],ROAD_W);[P,H]=recorta(P,H,ROAD_W/2);}
    if(R.fin){const k=P.length>2?-3:-2;anota(R.fin,[...P.at(k),H.at(k)],ROAD_W);const [Q,G]=recorta([...P].reverse(),[...H].reverse(),ROAD_W/2);P=Q.reverse();H=G.reverse();}
    R.D={P,H};const base=base0;let along=0;const walkL=[[],[]];
    for(let i=0;i<P.length;i++){
     // Normal con inglete: en un chaflán, el promedio de las normales de los dos tramos, alargado para que el ancho no cambie.
     const n1=i>0?[-(P[i][1]-P[i-1][1]),P[i][0]-P[i-1][0]]:null,n2=i+1<P.length?[-(P[i+1][1]-P[i][1]),P[i+1][0]-P[i][0]]:null,nl=v=>{const l=Math.hypot(...v)||1;return [v[0]/l,v[1]/l];};
     const u1=n1&&nl(n1),u2=n2&&nl(n2),m=nl(u1&&u2?[u1[0]+u2[0],u1[1]+u2[1]]:u1||u2),k=1/Math.max(.5,u1?m[0]*u1[0]+m[1]*u1[1]:1),nx=m[0]*k,nz=m[1]*k;
     if(i)along+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);
     // Al pie del muro, al nivel de la calle de la ciudad (y=0 y el andén a CURB_H); más allá, 7 cm sobre el terreno.
     const lift=R.muro?.07*smooth(0,12,along):.07;
     pos.push(P[i][0]+nx*ASF/2,H[i]+lift,P[i][1]+nz*ASF/2,P[i][0]-nx*ASF/2,H[i]+lift,P[i][1]-nz*ASF/2);uv.push(0,along/12,ASF/12,along/12);
     // Los andenes: arriba de 2 a 3 m del eje, el cordón (la cara de 2 m) y, afuera, la cara que baja hasta el terreno.
     for(const sg of [1,-1]){const a2=[P[i][0]+nx*sg*ASF/2,P[i][1]+nz*sg*ASF/2],a3=[P[i][0]+nx*sg*ROAD_W/2,P[i][1]+nz*sg*ROAD_W/2],y0=H[i]+lift,y1=H[i]+lift+CURB_H;
      walkL[sg>0?0:1].push([a2[0],y1,a2[1],a3[0],y1,a3[1],a2[0],y0,a2[1],along,a3[0],H[i]-.45,a3[1]]);}
     if(i+1<P.length){const k=base+i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}}
    for(const L of walkL)for(let i=1;i<L.length;i++){const a=L[i-1],b=L[i],k=wpos.length/3;
     wpos.push(a[0],a[1],a[2],a[3],a[4],a[5],b[0],b[1],b[2],b[3],b[4],b[5]);wuv.push(0,a[9]/6,1/6,a[9]/6,0,b[9]/6,1/6,b[9]/6);up(wpos,widx,k,k+1,k+2);up(wpos,widx,k+1,k+3,k+2);
     const c=wpos.length/3;wpos.push(a[0],a[1],a[2],a[6],a[7],a[8],b[0],b[1],b[2],b[6],b[7],b[8]);wuv.push(0,0,0,.03,1,0,1,.03);widx.push(c,c+1,c+2,c+1,c+3,c+2);
     const o=wpos.length/3;wpos.push(a[3],a[4],a[5],a[10],a[11],a[12],b[3],b[4],b[5],b[10],b[11],b[12]);wuv.push(0,0,0,.08,1,0,1,.08);widx.push(o,o+1,o+2,o+1,o+3,o+2);}
    // Las rampas a la manzana, a cada lado de la calle, casilla por casilla del borde:
    // - baja: el lote queda más bajo que la calle (la mitad de abajo junto a una calle que sube): un relleno con pasto
    //   baja desde el borde del andén hasta el lote (de 1,2 a 5,5 m de ancho según lo que baje: triangular);
    // - sube: el lote queda más alto (la mitad de arriba): el filo del lote se corta en rampa desde el andén hasta el
    //   nivel del lote, del mismo ancho; el resto de la casilla del borde queda plano al nivel del lote (esa casilla no
    //   lleva bloque: rampas).
    // Se decide por tramo (entre dos muestras, por la casilla de su punto medio) y las muestras caen en los bordes de las
    // casillas, así la rampa termina justo donde termina la casilla; en cada punta, la cara de tierra hasta el vecino.
    // (sobre la calle entera, sin recortar: la rampa sigue hasta la esquina de la manzana, junto al cruce)
    {const cl=h=>{const c=new THREE.Color(h);return [c.r,c.g,c.b];},GR=cl('#86ad4f'),EA=cl('#9a8f80');
     // La calle entera, con su tramo plano en cada cruce (el mismo perfil que se dibuja).
     const Q=R.P,HQ=R.H,plana=Math.max(...R.H)-Math.min(...R.H)<.3;
     const tri=(a,b,c,col)=>{{const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<2e-6)return;}/* (sin área: una punta a ras) */if((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])<0)[b,c]=[c,b];if(col===EA){spos.push(...a,...b,...c);return;}tpos.push(...a,...b,...c);for(let k=0;k<3;k++)tcol.push(...col);};// las caras de las puntas, de piedra (como el muro)
     const quad=(a,b,c,d,col)=>{tri(a,b,c,col);tri(a,c,d,col);};
     const gOf=(x,z)=>{const k=Math.floor(x/6)+','+Math.floor(z/6);return rampas.get(k)?.orig??terrazaAt(x,z);};
     for(const sg of [1,-1]){
      // Las muestras: en los bordes de casilla (a 3 m de los cruces y cada 6 m): entre dos, la rampa es plana.
      const S=[];for(let i=1;i<Q.length;i++){const [ax,az]=Q[i-1],[bx,bz]=Q[i],l=Math.hypot(bx-ax,bz-az);if(l<.01)continue;const nx=-(bz-az)/l*sg,nz=(bx-ax)/l*sg,n=Math.max(1,Math.round(l/6));
       for(let k=(S.length?1:0);k<=n;k++){const t=k/n,px=ax+(bx-ax)*t,pz=az+(bz-az)*t;S.push({x:px+nx*ROAD_W/2,z:pz+nz*ROAD_W/2,nx,nz,hr:HQ[i-1]+(HQ[i]-HQ[i-1])*t+.07+CURB_H});}}
      const modo=(a,b)=>{const mx=(a.x+b.x)/2+a.nx*1.2,mz=(a.z+b.z)/2+a.nz*1.2,k=Math.floor(mx/6)+','+Math.floor(mz/6),g=gOf(mx,mz),hr=(a.hr+b.hr)/2;
       if(g==null)return null;if(rampas.has(k))return plana?null:{m:'sube',g};/* la casilla con rampa la dibuja la calle que sube (la plana del cruce no) */if(g<hr-CURB_H-.07-.05&&(!SIN_HUECOS||hr-CURB_H-.07-g<=TERRAZA.acceso))return {m:'baja',g};return null;};// (más abajo que eso, la cara del andén baja hasta el lote: sin relleno)
      const prof=(p,M)=>{const q=[p.x,p.hr,p.z],at=w=>[p.x+p.nx*w,M.g+.06,p.z+p.nz*w];
       if(M.m==='baja'){const w=Math.min(5.5,Math.max(0,(p.hr-CURB_H-.07-M.g)*1.2));return {borde:[p.x,M.g+.06+Math.min(p.hr-M.g-.06,w/1.2+CURB_H+.07),p.z],filo:at(w)};}
       const w=Math.min(5.5,Math.max(0,(M.g-p.hr+CURB_H+.07)*1.2));return {borde:[p.x,Math.min(M.g,p.hr-CURB_H-.07)+.06,p.z],filo:at(w),fin:at(6)};};// a ras: sin ancho mínimo, la punta termina en cero
      // La cara de una punta: del perfil hacia abajo hasta piso (el vecino o la calle).
      const cara=(p,M,piso)=>{const f=prof(p,M),d=v=>[v[0],piso,v[2]];
       if(M.m==='baja')tri(f.borde,f.filo,[p.x,M.g+.06,p.z],EA);
       else{if(f.borde[1]>piso+.01||f.filo[1]>piso+.01)quad(f.borde,f.filo,d(f.filo),d(f.borde),EA);quad(f.filo,f.fin,d(f.fin),d(f.filo),EA);}};
      const ms=[];for(let i=1;i<S.length;i++)ms.push(modo(S[i-1],S[i]));
      for(let i=1;i<S.length;i++){const M=ms[i-1];if(!M)continue;const a=prof(S[i-1],M),b=prof(S[i],M);
       quad(a.borde,b.borde,b.filo,a.filo,GR);if(a.fin)quad(a.filo,b.filo,b.fin,a.fin,GR);
       // Puntas: donde el tramo de al lado no es del mismo modo.
       const piso=(N,p)=>Math.min(p.hr-CURB_H,N?N.g:p.hr-CURB_H)-.05;
       const A=ms[i-2],B=ms[i];if(!A||A.m!==M.m||A.g!==M.g)cara(S[i-1],M,piso(A,S[i-1]));if(!B||B.m!==M.m||B.g!==M.g)cara(S[i],M,piso(B,S[i]));}}}
    const FAROL=18,largo=P.reduce((a,q,i)=>i?a+Math.hypot(q[0]-P[i-1][0],q[1]-P[i-1][1]):0,0);
    let acc=0;for(let i=1;i<P.length;i++){const [ax,az]=P[i-1],[bx,bz]=P[i],l=Math.hypot(bx-ax,bz-az),ry=Math.atan2(bx-ax,bz-az);acc+=l;
     // (la línea del medio la dice el plano —engine/pintura.js— y la pega al asfalto plano3d con pintura3d.js)
     // Faroles como los de la ciudad: uno cada FAROL m (el primero a la mitad), alternando el lado, en el andén con el
     // brazo hacia la calle; a la altura de la calle en ese punto. No a menos de 2 m de las puntas (ahí está el cruce).
     for(let m=Math.ceil((acc-l-FAROL/2)/FAROL)*FAROL+FAROL/2;m<=acc;m+=FAROL){if(m<acc-l||m<2||m>largo-2)continue;const t=(m-(acc-l))/(l||1),cx0=ax+(bx-ax)*t,cz0=az+(bz-az)*t,hy=H[i-1]+(H[i]-H[i-1])*t;
      const sg=Math.round((m-FAROL/2)/FAROL)%2?1:-1,tl0=l||1,nx0=-(bz-az)/tl0*sg,nz0=(bx-ax)/tl0*sg,px=cx0+nx0*(ASF/2+.6),pz=cz0+nz0*(ASF/2+.6),py=hy+.07+CURB_H,ryl=Math.atan2(nz0,-nx0);// el eje x del brazo apunta hacia la calle
      if(ISLA3D.faroles){lamps.push({x:px,y:py,z:pz,ry:0});arms.push({x:px-nx0*.6,y:py+4.45,z:pz-nz0*.6,ry:ryl});heads.push({x:px-nx0*1.15,y:py+4.35,z:pz-nz0*1.15,ry:ryl});}}
     const tx=bx-ax,tz=bz-az,tl=l||1,nx=-tz/tl,nz=tx/tl;for(const sgn of [1,-1]){const ox=(ax+bx)/2+nx*sgn*(ROAD_W/2+3),oz=(az+bz)/2+nz*sgn*(ROAD_W/2+3);
      // Baranda sólo donde ese lado no tiene franja (con franja, el borde es plano).
      const wl=R.IZ?(sgn>0?Math.min(R.IZ[i-1],R.IZ[i]):Math.min(R.DE[i-1],R.DE[i])):0;
      if(!wl&&!R.ini&&!R.fin&&land0(ox,oz)<(H[i-1]+H[i])/2-1.5&&Math.floor(acc/4)!==Math.floor((acc-l)/4)){const px=(ax+bx)/2+nx*sgn*(ROAD_W/2+.3),pz=(az+bz)/2+nz*sgn*(ROAD_W/2+.3),py=(H[i-1]+H[i])/2;posts.push({x:px,y:py+.45,z:pz,ry});rails.push({x:px,y:py+.75,z:pz,ry});}}}}
   // Los cruces: el cuadro de asfalto a nivel; en cada esquina un andén de 1×1 m y, del lado donde no llega calle, el andén
   // que lo cierra (como en la ciudad). Las cebras de las calles que llegan las pone el plano.
   // (cada cruce con el ancho de sus calles —c.w, la más ancha que llega—: el cuadro y sus esquinas de andén de 3 m)
   for(const c of cruces.values()){const Rw=(c.w||ROAD_W)/2,y=c.h+.07,yt=y+CURB_H,yb=c.h-.45,b=pos.length/3,A=asfDe(c.w||ROAD_W)/2;
    for(const [dx,dz] of [[-Rw,-Rw],[Rw,-Rw],[-Rw,Rw],[Rw,Rw]]){pos.push(c.x+dx,y,c.z+dz);uv.push((c.x+dx)/12,(c.z+dz)/12);}up(pos,idx,b,b+1,b+2);up(pos,idx,b+1,b+3,b+2);
    // (2026-10-16, Miguel: «agrega acabados a las esquinas de los andenes, que se vea curvo»: cada esquina, un cuarto de
    // círculo de radio Rw − A con centro en la esquina de afuera —como la vereda de la ciudad—; el cordón sigue el arco)
    for(const sx of [-1,1])for(const sz of [-1,1]){const x0=c.x+sx*A,x1=c.x+sx*Rw,z0=c.z+sz*A,z1=c.z+sz*Rw,r=Rw-A,NA=10,P=k=>{const a=k/NA*Math.PI/2;return [x1-sx*r*Math.cos(a),z1-sz*r*Math.sin(a)];};
     for(let k=0;k<NA;k++){const [ax,az]=P(k),[bx,bz]=P(k+1),b=wpos.length/3;wpos.push(x1,yt,z1,ax,yt,az,bx,yt,bz);wuv.push(x1/6,z1/6,ax/6,az/6,bx/6,bz/6);up(wpos,widx,b,b+1,b+2);face(ax,az,bx,bz,y,yt);}
     face(x1,z0,x1,z1,yb,yt);face(x0,z1,x1,z1,yb,yt);}
    const tiene=(dx,dz)=>c.brazos.some(a=>a.d[0]===dx&&a.d[1]===dz);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
     if(!tiene(dx,dz)){// el lado cerrado: andén de A a Rw, de una esquina a la otra
      const px=dz?1:0,pz=dx?1:0,x0=c.x+dx*A-px*A,x1=c.x+dx*Rw+px*A,z0=c.z+dz*A-pz*A,z1=c.z+dz*Rw+pz*A;sideTop(Math.min(x0,x1),Math.min(z0,z1),Math.max(x0,x1),Math.max(z0,z1),yt);
      face(c.x+dx*A-px*A,c.z+dz*A-pz*A,c.x+dx*A+px*A,c.z+dz*A+pz*A,y,yt);face(c.x+dx*Rw-px*A,c.z+dz*Rw-pz*A,c.x+dx*Rw+px*A,c.z+dz*Rw+pz*A,yb,yt);continue;}
     }}// (las cebras de los brazos: las del plano —equipamiento.js—, pintadas por pintura3d.js; antes había otras acá encima)
   if(tpos.length){const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(tpos,3));tg.setAttribute('color',new THREE.Float32BufferAttribute(tcol,3));tg.computeVertexNormals();
    const tm=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1,side:THREE.DoubleSide});own.push(tg,tm);const tk=new THREE.Mesh(tg,tm);tk.name='suelo:rellenos';tk.receiveShadow=true;tk.castShadow=true;group.add(tk);}
   // La física del suelo sale de lo que se dibuja: los triángulos que miran hacia arriba del asfalto, de la cima de los
   // andenes y de las rampas y rellenos, en una grilla de 4 m (cada consulta mira sólo los de su cuadro).
   {const T=[],add=(a,b,c)=>{const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
     const n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],l=Math.hypot(...n)||1;if(Math.abs(n[1]/l)<.5)return;T.push(...a,...b,...c);};
    const v3=(arr,i)=>[arr[i*3],arr[i*3+1],arr[i*3+2]];
    for(let i=0;i<idx.length;i+=3)add(v3(pos,idx[i]),v3(pos,idx[i+1]),v3(pos,idx[i+2]));
    for(let i=0;i<widx.length;i+=3)add(v3(wpos,widx[i]),v3(wpos,widx[i+1]),v3(wpos,widx[i+2]));
    for(let i=0;i<tpos.length;i+=9)add(tpos.slice(i,i+3),tpos.slice(i+3,i+6),tpos.slice(i+6,i+9));
    const SC=4,grid=new Map();for(let t=0;t<T.length;t+=9){const xs=[T[t],T[t+3],T[t+6]],zs=[T[t+2],T[t+5],T[t+8]];
     for(let gz=Math.floor(Math.min(...zs)/SC);gz<=Math.floor(Math.max(...zs)/SC);gz++)for(let gx=Math.floor(Math.min(...xs)/SC);gx<=Math.floor(Math.max(...xs)/SC);gx++){const k=gx+','+gz;(grid.get(k)||grid.set(k,[]).get(k)).push(t);}}
    CASAS_.superficie={T,grid,SC,tris:T.length/9};}
   if(spos.length){const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.Float32BufferAttribute(spos,3));sg.computeVertexNormals();const sm=muroDePiedra();sm.side=THREE.DoubleSide;own.push(sg,sm);const sk=new THREE.Mesh(sg,sm);sk.name='suelo:caras';sk.receiveShadow=true;sk.castShadow=true;group.add(sk);}
   // Las mini rotondas: un anillo de asfalto (de la isla del medio a o.asf), el andén de 1 m alrededor con su cordón
   // (abierto donde entra la avenida) y la isla del medio con pasto. Faroles en el andén, con el brazo hacia el centro.
   // up: agrega el triángulo con la cara hacia arriba (el mismo sentido que el resto de la malla).
   const islas=[];
   for(const R of roads){const o=R.rot;if(!o)continue;const ASF=asfDe(R.RW),NS=48,y=o.h+.07,e=R.P.at(-1),ul=Math.hypot(o.x-e[0],o.z-e[1])||1,ux=(o.x-e[0])/ul,uz=(o.z-e[1])/ul;
    let k0=pos.length/3;for(let k=0;k<=NS;k++){const a=k/NS*Math.PI*2,c=Math.cos(a),sn=Math.sin(a);for(const rr of [o.isla,o.asf]){const x=o.x+c*rr,z=o.z+sn*rr;pos.push(x,y,z);uv.push(x/12,z/12);}}
    for(let k=0;k<NS;k++){const a=k0+k*2;up(pos,idx,a,a+1,a+2);up(pos,idx,a+1,a+3,a+2);}
    // El andén: de o.asf a o.R, salvo donde llega el asfalto de la avenida.
    const inRoad=a=>{const px=Math.cos(a),pz=Math.sin(a);return px*ux+pz*uz<0&&Math.abs(px*uz-pz*ux)*o.asf<ASF/2+.05;};
    const yt=y+CURB_H;for(let k=0;k<NS;k++){const a0=k/NS*Math.PI*2,a1=(k+1)/NS*Math.PI*2;if(inRoad(a0)||inRoad(a1))continue;
     const P4=[[a0,o.asf],[a0,o.R],[a1,o.asf],[a1,o.R]].map(([a,rr])=>[o.x+Math.cos(a)*rr,o.z+Math.sin(a)*rr]),b=wpos.length/3;
     for(const [x,z] of P4){wpos.push(x,yt,z);wuv.push(x/6,z/6);}up(wpos,widx,b,b+1,b+2);up(wpos,widx,b+1,b+3,b+2);
     // El cordón: la cara de o.asf, de y a yt.
     const c=wpos.length/3;for(const [x,z] of [P4[0],P4[2]])wpos.push(x,yt,z,x,y,z);wuv.push(0,0,0,.03,1,0,1,.03);widx.push(c,c+1,c+2,c+1,c+3,c+2);}
    islas.push({x:o.x,y,z:o.z,r:o.isla});
    // Tres faroles en el andén, lejos de la entrada.
    const ae=Math.atan2(-uz,-ux);for(const da of [Math.PI*.55,Math.PI,-Math.PI*.55]){const a=ae+da,px=o.x+Math.cos(a)*(o.asf+.6),pz=o.z+Math.sin(a)*(o.asf+.6),nx0=-Math.cos(a),nz0=-Math.sin(a),py=yt,ryl=Math.atan2(-nz0,nx0);
     if(ISLA3D.faroles){lamps.push({x:px,y:py,z:pz,ry:0});arms.push({x:px+nx0*.6,y:py+4.45,z:pz+nz0*.6,ry:ryl});heads.push({x:px+nx0*1.15,y:py+4.35,z:pz+nz0*1.15,ry:ryl});}}}
   if(islas.length){const ig=new THREE.CylinderGeometry(1,1,1,32),im2=new THREE.MeshStandardMaterial({color:'#86ad4f',roughness:1}),cg=new THREE.CylinderGeometry(1,1,1,32,1,true),cm=new THREE.MeshStandardMaterial({color:'#c9c5bc',roughness:.9});own.push(ig,im2,cg,cm);
    for(const o of islas){const g=new THREE.Mesh(ig,im2);g.scale.set(o.r-.15,CURB_H+.12,o.r-.15);g.position.set(o.x,o.y+(CURB_H+.12)/2-.04,o.z);g.receiveShadow=true;group.add(g);
     const cb=new THREE.Mesh(cg,cm);cb.scale.set(o.r,CURB_H+.1,o.r);cb.position.set(o.x,o.y+(CURB_H+.1)/2-.02,o.z);cb.receiveShadow=true;group.add(cb);}}
   const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));rg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));rg.setIndex(idx);rg.computeVertexNormals();
   // El asfalto de la ciudad (world3d.js): el mismo gris con manchas y alguna grieta, una textura cada 12 m.
   const ac=document.createElement('canvas');ac.width=ac.height=256;{const g=ac.getContext('2d'),ar=rng(99);g.fillStyle='#55595c';g.fillRect(0,0,256,256);const cs=['#4a4e51','#62676a','#5c6063','#45494b'];
    for(let k=0;k<5000;k++){g.fillStyle=cs[Math.floor(ar()*cs.length)];g.fillRect(ar()*256,ar()*256,1+ar()*2,1+ar()*2);}g.strokeStyle='rgba(30,30,30,.35)';g.lineWidth=1.2;
    for(let k=0;k<4;k++){g.beginPath();let x=ar()*256,y=ar()*256;g.moveTo(x,y);for(let j=0;j<6;j++){x+=(ar()-.5)*40;y+=(ar()-.5)*40;g.lineTo(x,y);}g.stroke();}}
   const at=new THREE.CanvasTexture(ac);at.wrapS=at.wrapT=THREE.RepeatWrapping;at.colorSpace=THREE.SRGBColorSpace;own.push(at);
   const rm=new THREE.MeshStandardMaterial({...(LOWPOLY.on?{color:'#5d6266',flatShading:true}:{map:at}),roughness:.92,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});own.push(rg,rm);const road=new THREE.Mesh(rg,rm);road.name='suelo:asfalto';road.receiveShadow=true;group.add(road);
   const dG=new THREE.BoxGeometry(.18,.03,2.4),dM=new THREE.MeshStandardMaterial({color:'#f4f1ea',roughness:.7}),pG=new THREE.BoxGeometry(.15,.9,.15),pM=new THREE.MeshStandardMaterial({color:'#c9ccd0'}),lG=new THREE.BoxGeometry(.08,.22,4.2),lM=new THREE.MeshStandardMaterial({color:'#d8dbde',metalness:.3,roughness:.5});own.push(dG,dM,pG,pM,lG,lM);
   const imR=(geo,mat,list)=>{if(!list.length)return;const M=new THREE.InstancedMesh(geo,mat,list.length),o=new THREE.Object3D();list.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry,0);o.updateMatrix();M.setMatrixAt(i,o.matrix);});M.castShadow=true;group.add(M);};
   imR(dG,dM,dash);imR(pG,pM,posts);imR(lG,lM,rails);
   if(yel.length){const yG=new THREE.BoxGeometry(.11,.03,1),yM=new THREE.MeshStandardMaterial({color:'#f2c640',roughness:.7}),M=new THREE.InstancedMesh(yG,yM,yel.length),o=new THREE.Object3D();own.push(yG,yM);
    yel.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry,0);o.scale.set(1,1,p.len);o.updateMatrix();M.setMatrixAt(i,o.matrix);});group.add(M);}
   // El andén, con la textura de las veredas de la ciudad (losas grises con juntas).
   const sc=document.createElement('canvas');sc.width=sc.height=128;{const g=sc.getContext('2d'),sr=rng(7);g.fillStyle='#c9c5bc';g.fillRect(0,0,128,128);for(let k=0;k<900;k++){g.fillStyle=sr()<.5?'rgba(0,0,0,.07)':'rgba(255,255,255,.1)';g.fillRect(sr()*128,sr()*128,2,2);}
    g.fillStyle='rgba(0,0,0,.16)';for(let k=0;k<128;k+=32){g.fillRect(k,0,1.5,128);g.fillRect(0,k,128,1.5);}}
   const st=new THREE.CanvasTexture(sc);st.wrapS=st.wrapT=THREE.RepeatWrapping;st.colorSpace=THREE.SRGBColorSpace;own.push(st);
   if(wpos.length){const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wpos,3));wg.setAttribute('uv',new THREE.Float32BufferAttribute(wuv,2));wg.setIndex(widx);wg.computeVertexNormals();
    const wm=new THREE.MeshStandardMaterial({...(LOWPOLY.on?{color:'#d6d1c6',flatShading:true}:{map:st}),roughness:.92,side:THREE.DoubleSide});own.push(wg,wm);const wk=new THREE.Mesh(wg,wm);wk.name='suelo:andenes';wk.receiveShadow=true;wk.castShadow=true;group.add(wk);}
   const poleG=new THREE.CylinderGeometry(.07,.1,4.6,8);poleG.translate(0,2.3,0);const armG=new THREE.BoxGeometry(1.25,.08,.08),headG=new THREE.BoxGeometry(.55,.12,.28),poleM=new THREE.MeshStandardMaterial({color:'#3a3f43',metalness:.5,roughness:.5});own.push(poleG,armG,headG,poleM);
   imR(poleG,poleM,lamps);imR(armG,poleM,arms);imR(headG,lampMat,heads);roadLights.push(...heads.map(h=>({x:h.x,y:h.y-.15,z:h.z})));
   // Bajo cada farol, un charco de luz sobre el suelo (como en la ciudad): una malla chica que sigue la calle, el andén o
   // el lote, con un degradé que se suma a lo que hay debajo. Sólo de noche (setNight). No depende de cuántas luces
   // reales alcance a poner el demo: así toda la calle se ve iluminada.
   if(heads.length){const cp=[],cu=[],ci=[],N=4,RAD=5.2;
    const suelo=(x,z)=>{const rd=roadAt(x,z);let y=height(x,z);if(rd&&rd.d<ROAD_W/2)y=Math.max(y,rd.h+.07+(rd.d>ASF/2?CURB_H:0));return y+.04;};
    for(const h of heads){const b=cp.length/3;for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){const x=h.x+(i/N*2-1)*RAD,z=h.z+(j/N*2-1)*RAD;cp.push(x,suelo(x,z),z);cu.push(i/N,j/N);}
     for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=b+j*(N+1)+i;ci.push(a,a+N+1,a+1,a+1,a+N+1,a+N+2);}}
    const cc=document.createElement('canvas');cc.width=cc.height=128;{const g=cc.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,214,150,.6)');gr.addColorStop(.5,'rgba(255,200,120,.22)');gr.addColorStop(1,'rgba(255,190,110,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);}
    const ct=new THREE.CanvasTexture(cc);ct.colorSpace=THREE.SRGBColorSpace;const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(cp,3));cg.setAttribute('uv',new THREE.Float32BufferAttribute(cu,2));cg.setIndex(ci);
    const cm=new THREE.MeshBasicMaterial({map:ct,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});own.push(ct,cg,cm);
    CASAS_.charcos=new THREE.Mesh(cg,cm);CASAS_.charcos.visible=false;CASAS_.charcos.renderOrder=2;group.add(CASAS_.charcos);}}
  // Las terrazas: un bloque de piedra por casilla (sus costados son el muro de contención) con la meseta encima: pasto,
  // plaza o sendero. Donde el sendero o la plaza pasan a una casilla más baja, una escalera de 0,3 m por peldaño.
  {const lotes_=[],tc=I.cells.filter(c=>c.terraza!=null),blocks=[],tops=[],steps=[],key=(x,y)=>x+','+y,byT=new Map(tc.map(c=>[key(c.x,c.y),c]));
   const GRASS='#86ad4f',PLAZA='#d9d2bf',DIRT='#a8865c';
   for(const c of tc){let lo=c.terraza;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const n=byT.get(key(c.x+dx,c.y+dy));const nb=n?n.terraza:landH((c.x+.5+dx*.7)*Cs,(c.y+.5+dy*.7)*Cs);lo=Math.min(lo,nb);}
    if(rampas.has(c.x+','+c.y))continue;// la casilla con rampa la dibujan las calles (rampa + plano), sin bloque
    if(c.lote){lotes_.push(c);continue;}// los lotes de la grilla se dibujan juntos (abajo): un rectángulo por escalón
    const bottom=Math.min(lo,c.terraza)-.8,x=(c.x+.5)*Cs,z=(c.y+.5)*Cs;blocks.push({x,y:(c.terraza+bottom)/2,z,sy:c.terraza-bottom});
    tops.push({x,y:c.terraza+.02,z,color:c.plaza!=null?PLAZA:c.sendero?DIRT:GRASS});
    if(c.sendero||c.plaza!=null)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const n=byT.get(key(c.x+dx,c.y+dy));if(!n||!(n.sendero||n.plaza!=null)||n.terraza>=c.terraza-.5)continue;
     // Escalera en la casilla de abajo (n), pegada al muro, bajando desde c.
     const dh=c.terraza-n.terraza,k=Math.round(dh/.3),run=.4;for(let i=0;i<k;i++){const t=(i+.5)*run,ex=(n.x+.5)*Cs-dx*(Cs/2-t),ez=(n.y+.5)*Cs-dy*(Cs/2-t),top=c.terraza-(i+1)*dh/k;
      steps.push({x:ex,y:(top+n.terraza)/2,z:ez,sx:dx?run:2.2,sy:top-n.terraza+.02,sz:dy?run:2.2});}}}
   const boxG=new THREE.BoxGeometry(Cs,1,Cs),stoneM=muroDePiedra(),topG=new THREE.BoxGeometry(Cs,.06,Cs),topM=new THREE.MeshStandardMaterial({roughness:.95}),stepG=new THREE.BoxGeometry(1,1,1),stepM=new THREE.MeshStandardMaterial({color:'#b3a894',roughness:.9});own.push(boxG,stoneM,topG,topM,stepG,stepM);
   const im2=(geo,mat,list,colored,nombre='')=>{if(!list.length)return;const M=new THREE.InstancedMesh(geo,mat,list.length);M.name=nombre;const o=new THREE.Object3D(),cc=new THREE.Color();list.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);o.scale.set(p.sx||1,p.sy||1,p.sz||1);o.quaternion.identity();o.updateMatrix();M.setMatrixAt(i,o.matrix);if(colored)M.setColorAt(i,cc.set(p.color));});M.receiveShadow=true;M.castShadow=true;group.add(M);};
   im2(boxG,stoneM,blocks,false,'muro:bloques');im2(topG,topM,tops,true,'suelo:mesetas');im2(stepG,stepM,steps,false,'suelo:peldaños');
   // Los lotes de la grilla, optimizados: cada escalón es un rectángulo de pasto (2 triángulos por rectángulo; las
   // casillas de un mismo escalón se juntan en rectángulos) y el muro va sólo donde el vecino queda más bajo, en tramos
   // largos (las aristas seguidas de un mismo muro, con la misma altura arriba y abajo, se juntan en un solo cuadro).
   if(lotes_.length){const tp=[],wp=[],grp=c=>(c.manzana||'')+'|'+c.terraza,byL=new Map(lotes_.map(c=>[key(c.x,c.y),c])),visto=new Set();
    const quadUp=(x0,z0,x1,z1,y)=>{tp.push(x0,y,z0,x0,y,z1,x1,y,z0,x1,y,z0,x0,y,z1,x1,y,z1);};
    for(const c of [...lotes_].sort((a,b)=>a.y-b.y||a.x-b.x)){if(visto.has(key(c.x,c.y)))continue;const g=grp(c),same=(x,y)=>{const n=byL.get(key(x,y));return n&&grp(n)===g&&!visto.has(key(x,y));};
     let x1=c.x;while(same(x1+1,c.y))x1++;let y1=c.y;for(;;){let ok=true;for(let x=c.x;x<=x1;x++)if(!same(x,y1+1)){ok=false;break;}if(!ok)break;y1++;}
     for(let y=c.y;y<=y1;y++)for(let x=c.x;x<=x1;x++)visto.add(key(x,y));quadUp(c.x*Cs,c.y*Cs,(x1+1)*Cs,(y1+1)*Cs,c.terraza+.05);}
    // Los muros: por arista de casilla, si lo de al lado queda más bajo (otro escalón, la calle o el terreno).
    const tramos=new Map();
    for(const c of lotes_){const top=c.terraza+.05;
     for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nk=key(c.x+dx,c.y+dy),n=byL.get(nk);if(n&&grp(n)===grp(c))continue;
      const mx=(c.x+.5+dx*.5)*Cs,mz=(c.y+.5+dy*.5)*Cs,ox=mx+dx*.6,oz=mz+dy*.6;let nb;
      if(n)nb=n.terraza+.05;else if(rampas.has(nk))nb=rampas.get(nk).orig+.05;else{const rd=roadAt(ox,oz);nb=rd&&rd.d<ROAD_W/2+.2?rd.h+.07+CURB_H:height(ox,oz);}
      // (la calle de al lado más alta que el lote —la mitad de abajo junto a una calle que sube—: el muro va del andén hasta
      // el lote, mirando al lote; antes no había nada y se veía el terreno bajado, «un hueco»)
      // (con el borde de arriba siguiendo al andén en las dos puntas de la arista —la calle sube—: plano, quedaba una franja
      // sin cubrir de hasta 25 cm —validar-empalmes, 2026-10-16—)
      // (contra una calle —el andén sube o baja a lo largo de la arista—: UNA cara que en cada punta va de lo más bajo a lo
      // más alto de las dos, el lote o el andén: plana, quedaba una franja sin cubrir de hasta 25 cm —validar-empalmes—)
      if(SIN_HUECOS&&!n&&!rampas.has(nk)){const rd=roadAt(ox,oz);if(rd&&rd.d<ROAD_W/2+.2){const v=(dx?(c.x+(dx>0?1:0)):(c.y+(dy>0?1:0)))*Cs,a0=(dx?c.y:c.x)*Cs,a1=a0+Cs,pt=a=>dx?[v,a]:[a,v],
        ar=a=>{const [px,pz]=pt(a),r=roadAt(px+dx*.6,pz+dy*.6);return r&&r.d<ROAD_W/2+.2?r.h+.07+CURB_H:nb;},sA=ar(a0+.001),sB=ar(a1-.001);
        if(Math.max(Math.abs(sA-top),Math.abs(sB-top))>.02){const [xa,za]=pt(a0),[xb,zb]=pt(a1),tA=Math.max(top,sA),tB=Math.max(top,sB),bA=Math.min(top,sA)-.2,bB=Math.min(top,sB)-.2;
         wp.push(xa,tA,za,xa,bA,za,xb,tB,zb,xb,tB,zb,xa,bA,za,xb,bB,zb);}continue;}}
      if(nb>top-.1)continue;const bot=nb-.2,lin=dx?'x'+(c.x+(dx>0?1:0)):'z'+(c.y+(dy>0?1:0)),k=lin+'|'+dx+','+dy+'|'+top.toFixed(2)+'|'+bot.toFixed(2);
      (tramos.get(k)||tramos.set(k,[]).get(k)).push(dx?c.y:c.x);}}
    for(const [k,list] of tramos){const [lin,d,topS,botS]=k.split('|'),[dx,dy]=d.split(',').map(Number),top=+topS,bot=+botS,v=+lin.slice(1)*Cs;list.sort((a,b)=>a-b);
     for(let i=0;i<list.length;){let j=i;while(j+1<list.length&&list[j+1]===list[j]+1)j++;const a=list[i]*Cs,b=(list[j]+1)*Cs;
      if(dx){wp.push(v,top,a,v,bot,a,v,top,b,v,top,b,v,bot,a,v,bot,b);}else{wp.push(a,top,v,a,bot,v,b,top,v,b,top,v,a,bot,v,b,bot,v);}i=j+1;}}
    const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(tp,3));tg.computeVertexNormals();const tm=new THREE.MeshStandardMaterial({color:GRASS,roughness:.95,side:THREE.DoubleSide});
    const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wp,3));wg.computeVertexNormals();const wm=muroDePiedra();wm.side=THREE.DoubleSide;own.push(tg,tm,wg,wm);
    const tk=new THREE.Mesh(tg,tm),wk=new THREE.Mesh(wg,wm);tk.name='suelo:lotes';wk.name='muro:lotes';tk.receiveShadow=true;wk.receiveShadow=true;wk.castShadow=true;group.add(tk,wk);
    CASAS_.lotesTri={pasto:tp.length/9,muros:wp.length/9};}}
  if(I.globo){const {x,y:z}=I.globo,y0=height(x,z),gl=new THREE.Group(),mats=[new THREE.MeshStandardMaterial({color:'#e0503a',roughness:.7}),new THREE.MeshStandardMaterial({color:'#f2d06b',roughness:.7}),new THREE.MeshStandardMaterial({color:'#8a6a4c',roughness:.9}),new THREE.MeshStandardMaterial({color:'#3b3b3b'})];
   const env=new THREE.SphereGeometry(4,16,12),stripe=new THREE.SphereGeometry(4.05,16,12,0,Math.PI*2,Math.PI*.42,Math.PI*.16),basket=new THREE.BoxGeometry(1.6,1.1,1.6),rope=new THREE.CylinderGeometry(.03,.03,5.6,4);own.push(env,stripe,basket,rope,...mats);
   const e=new THREE.Mesh(env,mats[0]);e.scale.set(1,1.18,1);e.position.y=9.4;const sb=new THREE.Mesh(stripe,mats[1]);sb.scale.set(1,1.18,1);sb.position.y=9.4;const b=new THREE.Mesh(basket,mats[2]);b.position.y=.55;
   gl.add(e,sb,b);for(const [a,c] of [[1,1],[1,-1],[-1,1],[-1,-1]]){const rp=new THREE.Mesh(rope,mats[3]);rp.position.set(a*.9,3.6,c*.9);rp.rotation.set(c*.18,0,-a*.18);gl.add(rp);}
   gl.position.set(x,y0,z);gl.traverse(o=>{if(o.isMesh)o.castShadow=true;});group.add(gl);}
  if(I.parapente){const {x,y:z}=I.parapente,y0=height(x,z),pg=new THREE.Group(),wingM=new THREE.MeshStandardMaterial({color:'#4f7fa8',roughness:.6,side:THREE.DoubleSide}),postM=new THREE.MeshStandardMaterial({color:'#7a5a3a'});
   const wing=new THREE.SphereGeometry(3.4,18,8,0,Math.PI*2,0,Math.PI/2),post=new THREE.CylinderGeometry(.08,.08,2.2,6),flag=new THREE.BoxGeometry(.9,.5,.04);own.push(wing,post,flag,wingM,postM);
   // El ala tendida en el suelo, como una cúpula aplanada (ancha de lado a lado, angosta hacia el borde).
   const wm=new THREE.Mesh(wing,wingM);wm.scale.set(1,.22,.42);wm.position.set(0,.15,0);const pm=new THREE.Mesh(post,postM);pm.position.set(2.6,1.1,1.6);const fm=new THREE.Mesh(flag,wingM);fm.position.set(3.05,2,1.6);
   // Mirando al vacío y apoyado en la pendiente.
   // El ala, apoyada en la pendiente; el poste con el banderín, derecho (sólo gira hacia el vacío), clavado donde cae.
   const yaw=Math.atan2(x-cx,z-cz),post0=new THREE.Vector3(2.6,0,1.6).applyAxisAngle(UP,yaw),fx=x+post0.x,fz=z+post0.z,fy=height(fx,fz);
   pm.position.set(0,1.1,0);fm.position.set(.45,1.9,0);const flagG=new THREE.Group();flagG.add(pm,fm);flagG.position.set(fx,fy,fz);flagG.rotation.y=yaw;
   pg.add(wm);pg.position.set(x,y0,z);pg.quaternion.copy(tilt(x,z,2)).multiply(new THREE.Quaternion().setFromAxisAngle(UP,yaw));
   for(const G of [pg,flagG]){G.traverse(o=>{if(o.isMesh)o.castShadow=true;});group.add(G);}}}
 // El suelo de un punto: lo más alto que se dibuja ahí (asfalto, andén, rampa o relleno) o, si no hay nada, el terreno.
 // El terreno que se ve (2026-10-16, medido en el navegador: los pies flotaban o se hundían hasta ~1 m en el monte y junto a
 // las calles): la altura de la malla misma —los vértices de meshH, con la diagonal que usa cada cuadro—, no la de la
 // fórmula. Afuera de la grilla, la de siempre.
 // (con los vértices de verdad —VX, VZ: junto al borde se corren al contorno—: el punto se busca en los dos triángulos de
 // su cuadro y en los de los vecinos, por baricéntricas)
 const terrenoEn=(x,z)=>{const fi=(x-x0)/step,fj=(z-z0)/step,i0=Math.floor(fi),j0=Math.floor(fj);
  for(const [di,dj] of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]){const i=i0+di,j=j0+dj;if(i<0||j<0||i>=n||j>=n)continue;
   const P=(ii,jj)=>{const k=jj*(n+1)+ii;return [VX[k],Hh[k],VZ[k]];},a=P(i,j),b=P(i+1,j),d=P(i,j+1),e=P(i+1,j+1);
   for(const [A,B,C] of (i+j)%2?[[a,d,b],[b,d,e]]:[[a,d,e],[a,e,b]]){const det=(B[2]-C[2])*(A[0]-C[0])+(C[0]-B[0])*(A[2]-C[2]);if(Math.abs(det)<1e-9)continue;
    const w1=((B[2]-C[2])*(x-C[0])+(C[0]-B[0])*(z-C[2]))/det,w2=((C[2]-A[2])*(x-C[0])+(A[0]-C[0])*(z-C[2]))/det,w3=1-w1-w2;
    if(w1>=-1e-6&&w2>=-1e-6&&w3>=-1e-6)return w1*A[1]+w2*B[1]+w3*C[1];}}
  return height(x,z);};
 // la terraza de un punto (sin las casillas con rampa: ahí manda la rampa dibujada): su nivel, y si es lote (meseta a 5 cm)
 const loteDe=new Set((plan?.isla?.cells||[]).filter(c=>c.lote).map(c=>c.x+','+c.y));
 const enTerraza=(x,z)=>{const k=Math.floor(x/6)+','+Math.floor(z/6);if(rampas.has(k))return null;const v=ter.get(k);if(v==null)return null;const o=new Number(v);o.lote=loteDe.has(k);return o;};
 const sueloEn=(x,z)=>{let best=-Infinity;if(CASAS_.superficie){const {T,grid,SC}=CASAS_.superficie,L=grid.get(Math.floor(x/SC)+','+Math.floor(z/SC));
   if(L)for(const t of L){const ax=T[t],az=T[t+2],bx=T[t+3],bz=T[t+5],cx_=T[t+6],cz_=T[t+8],d=(bz-cz_)*(ax-cx_)+(cx_-bx)*(az-cz_);if(Math.abs(d)<1e-9)continue;
    const w1=((bz-cz_)*(x-cx_)+(cx_-bx)*(z-cz_))/d,w2=((cz_-az)*(x-cx_)+(ax-cx_)*(z-cz_))/d,w3=1-w1-w2;if(w1<-1e-4||w2<-1e-4||w3<-1e-4)continue;
    const y=w1*T[t+1]+w2*T[t+4]+w3*T[t+7];if(y>best)best=y;}
   if(best>-Infinity&&!enTerraza(x,z))return best;}
  // (2026-10-16, Miguel: «la colisión de los pisos de los escalones se cae»: sobre una terraza se pisa la terraza —su
  // meseta dibujada—, no la malla del terreno, que debajo queda bajada hasta la terraza vecina más baja: con muros de 6 m
  // el jugador caía 6 m y quedaba debajo del pasto)
  const tv=enTerraza(x,z);if(tv!=null){const top=tv+(tv.lote?.05:.02);return CASAS_.superficie&&best>-Infinity?Math.max(best,top):top;}
  return terrenoEn(x,z);};
 // las puertas cerca de (x, z, y), como world3d.puertasCerca (la hoja: DW a lo largo del frente de la casa)
 const puertasCerca=(x,z,y,r=1.5)=>doorLeaves.filter(d=>Math.abs(d.h.base-y)<1.6&&Math.hypot(d.cx-x,d.cz-z)<=r).map(d=>{const ex=Math.cos(d.h.ry),ez=-Math.sin(d.h.ry),w=DW/2;
  return {cx:d.cx,cz:d.cz,cy:d.h.base,seg:[d.cx-ex*w,d.cz-ez*w,d.cx+ex*w,d.cz+ez*w],get a(){return d.a;},get abierta(){return !!d.mano;},alternar(){d.mano=!d.mano;},trancada:()=>!!CONSULTAS_.trancadaFn?.(d.cx,d.cz,d.h.base)};});
 return {setVisiblesFuera:fn=>{for(const b of plantas)b.setVe(fn);},/* (para medir: cada planta de la isla y si se dibuja) */plantas:()=>plantas.flatMap(b=>b.estado()),setTrancadas:fn=>{CONSULTAS_.trancadaFn=fn;},puertasCerca,lights:roadLights,superficie:CASAS_.superficie,lotesTri:()=>CASAS_.lotesTri,casaDentro:(x,z)=>{const hf=houseFloor(x,z);return hf?.inside&&hf.h.casaIdx!=null?hf.h.casaIdx:null;},rampaEn:(cx,cy)=>rampas.has(cx+','+cy),techo:(x,z)=>{const r=rampas.get(Math.floor(x/6)+','+Math.floor(z/6));return Math.max(sueloEn(x,z),r?r.orig:-Infinity);},group,seats,sleeps,insideHouse:(x,z)=>!!houseFloor(x,z)?.inside,setEdges(on){for(const m of edgeMeshes)m.userData.edges=on;},landmarks:modelHouses,plots,update,updateDoors,setNight,dispose,walkable,where,houses,spot,doorPath,names:{beaches:beaches.map(b=>b.name),cerros:sectors.map(s=>s.name)},ground:(x,z,feet)=>{const hf=houseFloor(x,z);if(!hf)return sueloEn(x,z);if(!hf.inside)return hf.h.base;const [lx,lz]=local(hf.h,x,z);return insideFloor(hf.h,lx,lz,feet);},height:(x,z)=>beyond(x,z)>0?-Infinity:sueloEn(x,z),agua,water:WATER};
}
