/* Las piezas de fachada low poly propias (2026-10-16, Miguel: «ventanas y acabados low poly propios»): en lugar de las
   piezas del Downtown MegaKit (ladrillo en relieve, marcos tallados, molduras con textura), cajas de color plano con la
   MISMA huella —2 m de ancho, 3 de alto, la cara de afuera en z = 0 y la de adentro en z = −0,2— y el MISMO vidrio (el
   que el 2D usa para la luz de cada cuarto: VIDRIO de medidas.js sale de esas medidas). town3d.js las pide igual que
   antes, por nombre; downtown3d.js las cambia al cargar el paquete (LOWPOLY).
   Puro: piezaLowPoly(nombre, medidas) da cajas {x0,x1,y0,y1,z0,z1, mat}, con mat el material del paquete que les toca
   (así el tinte del edificio —pared, moldura— las pinta igual). medidas: {material: {min:[x,y,z], max:[x,y,z]}}, las de
   cada material de la pieza original (las mismas en el navegador y en el validador, que las lee de los .gltf). */

// Las piezas que se cambian: las de muro, ventana, vidriera, puerta, cornisa, columna y banda. Los accesorios (escaleras,
// barandas, aire acondicionado, mansarda, losas) siguen siendo del paquete, ya lisos. (2026-11-22: las hojas de puerta, también
// propias: la minimalista —ver piezaBase—)
import {COLUMNA,PUERTA} from '../engine/medidas.js';
import {VIDRIO_TOPE,ACABADO,vidrioEnX} from '../engine/fachada.js';
export const ES_DE_FACHADA=n=>(/(Window|FirstFloor|Plain|BottomTrim|TopTrim|Inset|Cornice_|Column|Ornament|DoorFrame)/.test(n)||/^Door_\d$/.test(n))&&!/InteriorWall|Wall_Guard|SlateCornice/.test(n);
// Medidas del acabado (m): el marco alrededor del vidrio, lo que sobresale, el alféizar y el dintel.
export {ACABADO};/* (2026-11-24: vive en engine/fachada.js —el hueco pintable de cada ventana, engine/fachada-piezas.js huecosDeModulo, mide con él—) */
// Los materiales propios de las zonas del esquema (color.js esquemaDe, 2026-10-18): los marcos de ventanas y puertas, y el
// zócalo de la planta baja (de .35 a .8 m: la franja de Guatapé, que se lee de lejos).
export const MARCO='MI_Marco',ZOCALO='MI_Zocalo';
// (2026-11-28: el muro de las vidrieras y de los portales de planta baja, cuando el del paquete es de carpintería —MI_Trim_MetalConcrete—:
// town3d lo tiñe con la pared del edificio, para que el paño entre la puerta y la vidriera se lea como pared)
export const MURO='MI_Muro';
export const PARED=['MI_RedBrick','MI_RedBrick_Pale','MI_Trim_MetalConcrete','MI_Concrete','MI_Trim','MI_Muro'];

// La pared de la pieza: el material pintable más grande (el que lleva el color de la fachada)
const paredDe=M=>{let best=null,ba=-1;for(const k of PARED){const b=M[k];if(!b)continue;const a=(b.max[0]-b.min[0])*(b.max[1]-b.min[1]);if(a>ba){ba=a;best=k;}}return best||'MI_RedBrick';};
const caja=(x0,x1,y0,y1,z0,z1,mat)=>({x0:Math.min(x0,x1),x1:Math.max(x0,x1),y0:Math.min(y0,y1),y1:Math.max(y0,y1),z0:Math.min(z0,z1),z1:Math.max(z0,z1),mat});

// Un muro de [x0,x1]×[y0,y1] con un vano [vx0,vx1]×[vy0,vy1] (o sin vano): dos capas —afuera la pared, adentro el revoque
// interior— partidas alrededor del vano.
// (SÓLO LAS CARAS QUE SE VEN —2026-11-24, Miguel: «una pared tiene como tres paredes y como tres capas… debería usarse la menor
// cantidad de polígonos»—: cada caja del muro era una caja entera, 12 triángulos, y de ella se ve una cara: la de afuera en la capa
// de afuera, la de adentro en la de adentro. La cara entre las dos capas está tapada por la otra; las de los bordes del módulo, por
// el módulo vecino (al lado, arriba, abajo; en la esquina, por la columna o el módulo recortado de town3d); las del hueco, por el
// marco, que va de lado a lado del espesor —las jambas y el dintel en la puerta, los cuatro listones en la ventana—. Cada caja lleva
// `caras`: las que se dibujan (downtown3d deCajas). Un módulo liso pasa de 24 triángulos a 4)
function muro(out,x0,x1,y0,y1,pared,vano){const A=ACABADO.capa;
 const M_=(...q)=>out.push({...caja(...q),muro:true,caras:q[5]>-1e-6?'pz':'nz'});
 const capas=[[pared,-A,0],['MI_InteriorWall',-.2,-A]];
 for(const [m,z0,z1] of capas){if(!vano){M_(x0,x1,y0,y1,z0,z1,m);continue;}const [a,b,c,d]=vano;
  if(a>x0+1e-6)M_(x0,a,y0,y1,z0,z1,m);if(b<x1-1e-6)M_(b,x1,y0,y1,z0,z1,m);
  if(c>y0+1e-6)M_(a,b,y0,c,z0,z1,m);if(d<y1-1e-6)M_(a,b,d,y1,z0,z1,m);}}

// Sin caras que titilen (2026-10-16, Miguel: «mucho ruido al moverme, un parpadeo incómodo»): un acabado (zócalo,
// alféizar, dintel, jamba) que comparte un plano con el muro —la cara de adentro en z = −0,2, el borde del módulo, la
// base— y mira al mismo lado se pisa con él y la GPU los alterna al mover la cámara (z-fighting). Esa cara del acabado
// se retira SIN_TITILAR hacia adentro de sí mismo: queda metida en el muro (o a 3 mm de su vecino) y no se nota. Entre
// dos acabados, se retira la del más chico. Lo comprueba validar-fachada3d.
export const SIN_TITILAR=.003;
const vol=b=>(b.x1-b.x0)*(b.y1-b.y0)*(b.z1-b.z0);
function sinTitilar(C){const ejes=[['x','y','z'],['y','x','z'],['z','x','y']];
 for(let pasada=0;pasada<3;pasada++){let cambios=0;
  for(const a of C)for(const b of C){if(a===b||a.mat===b.mat)continue;
   // (se retira a: si b es muro y a no, o si son del mismo tipo y a es el más chico)
   if(a.muro&&!b.muro)continue;if(!!a.muro===!!b.muro&&(vol(a)>vol(b)||(vol(a)===vol(b)&&C.indexOf(a)<C.indexOf(b))))continue;
   for(const [k,u,v] of ejes)for(const [l,sg] of [['0',1],['1',-1]]){if(Math.abs(a[k+l]-b[k+l])>1e-4)continue;
    const ou=Math.min(a[u+'1'],b[u+'1'])-Math.max(a[u+'0'],b[u+'0']),ov=Math.min(a[v+'1'],b[v+'1'])-Math.max(a[v+'0'],b[v+'0']);
    if(ou>.002&&ov>.002&&a[k+'1']-a[k+'0']>3*SIN_TITILAR){a[k+l]+=sg*SIN_TITILAR;cambios++;}}}
  if(!cambios)break;}
 for(const c of C)delete c.muro;return C;}
export const ARQUETIPOS=['ladrillo','piedra','metal'];
export const PIEZA_ARQUETIPO=(nombre,arq)=>nombre+'@'+arq;
export const arquetipoDe=(nombre,pared,familia=null)=>/Metal/.test(nombre)||pared==='MI_Trim_MetalConcrete'?'metal':ARQUETIPOS.includes(familia)?familia:/^Trim_Window/.test(nombre)||pared==='MI_Trim'?'piedra':'ladrillo';
export function piezaLowPoly(nombre,M,arquetipo=null){return sinTitilar(piezaBase(nombre,M,arquetipo));}
// (2026-11-21, lo encontró validar-fachada-piezas: el marco de madera del paquete mide 2,30 m y la pieza salía 15 cm de
// cada lado de su módulo de 2 m, sobre los vecinos. Un marco de puerta va en UN módulo: su huella se recorta a ±1 m)
function piezaBase(nombre,M,arquetipo=null){const out=[],X0=M.__x||[-1,1],X=/DoorFrame/.test(nombre)?[Math.max(-1,X0[0]),Math.min(1,X0[1])]:X0,Y=M.__y||[0,3],pared0=paredDe(M),pared=/FirstFloor_Window|DoorFrame/.test(nombre)&&pared0==='MI_Trim_MetalConcrete'?MURO:pared0,A=ACABADO,mol='MI_Trim',g0=M.MI_Glass,gx=g0?vidrioEnX(nombre,g0.min[0],g0.max[0]):null,g=g0&&!/^Door_\d$/.test(nombre)?{min:[gx[0],g0.min[1],g0.min[2]],max:[gx[1],Math.min(g0.max[1],VIDRIO_TOPE),g0.max[2]]}:g0;/* (el vidrio, hasta VIDRIO_TOPE —engine/fachada.js—: arriba, muro) */
 const x0=X[0],x1=X[1],y0=Y[0],y1=Y[1];
 // (EL ZÓCALO CON BOTAGUAS —2026-12-03, mejoras-3d/edificios.md §5—: los últimos 8 cm se biselan hacia el muro en vez del escalón
 // cuadrado; sigue debajo de lo pintable)
 const zocalo=(ax,bx,ya,yb)=>{if(yb-ya<.12){out.push(caja(ax,bx,ya,yb,-.2,A.saliente,ZOCALO));return;}out.push(caja(ax,bx,ya,yb-.08,-.2,A.saliente,ZOCALO),{...caja(ax,bx,yb-.08,yb,-.2,A.saliente,ZOCALO),arriba:{z1:.004}});};
 // (la caja de toda la pieza original, en z también)
 const Zs=Object.entries(M).filter(([k])=>!k.startsWith('__')).map(([,v])=>v),z0=Math.min(...Zs.map(v=>v.min[2])),z1=Math.max(...Zs.map(v=>v.max[2]));
 // (LA HOJA MINIMALISTA —2026-11-22, Miguel: «las puertas más minimalistas, planas y quizás con unas líneas»—: en la caja de
 // la hoja original, un alma un poco más delgada y tres paños con dos ranuras de 1,2 cm entre ellos, a los tercios de su
 // alto; si el original lleva vidrio, arriba va ese mismo vidrio con su marco, y las ranuras, en lo macizo de abajo)
 if(/^Door_\d$/.test(nombre)){const m=Object.keys(M).filter(k=>!k.startsWith('__')&&k!=='MI_Glass').sort((a,b)=>{const A_=M[a],B_=M[b];return (B_.max[1]-B_.min[1])*(B_.max[0]-B_.min[0])-(A_.max[1]-A_.min[1])*(A_.max[0]-A_.min[0]);})[0]||pared,G=.012,e=.008;
  const tope=g?g.min[1]-.06:y1,h=(tope-y0-2*G)/3;out.push(caja(x0,x1,y0,tope,z0+e,z1-e,m));for(let i=0;i<3;i++)out.push(caja(x0,x1,y0+i*(h+G),y0+i*(h+G)+h,z0,z1,m));
  if(g){out.push(caja(x0,x1,tope,g.min[1],z0,z1,m),caja(x0,g.min[0],g.min[1],y1,z0,z1,m),caja(g.max[0],x1,g.min[1],y1,z0,z1,m),caja(x0,x1,g.max[1],y1,z0,z1,m),caja(g.min[0],g.max[0],g.min[1],g.max[1],g.min[2],g.max[2],'MI_Glass'));}
  return out;}
 // la columna de esquina (COLUMNA): un pilar cuadrado centrado en el origen —town3d lo corre hacia afuera de la esquina—,
 // con base y capitel, del color del material más grande del original (la de ladrillo era una L de 1 m por lado que
 // tapaba media ventana)
 if(/Column_(Bottom|Center|Top)|CornerColumn/.test(nombre)){const m=Object.keys(M).filter(k=>!k.startsWith('__')).sort((a,b)=>{const A_=M[a],B_=M[b];return (B_.max[1]-B_.min[1])*(B_.max[0]-B_.min[0])-(A_.max[1]-A_.min[1])*(A_.max[0]-A_.min[0]);})[0]||mol,h=COLUMNA.lado/2,e=.03;
  out.push({...caja(-h+e,h-e,y0,y1,-h+e,h-e,m),octo:true,abierto:true},{...caja(-h,h,y0,y0+.2,-h,h,m),octo:true},{...caja(-h,h,y1-.15,y1,-h,h,m),octo:true});return out;}/* (octogonal: lib/downtown3d.js octogono —mejoras-3d/edificios.md §3—) */
 // (LAS COLUMNAS DE LA VIDRIERA —2026-12-07, Miguel: «en los locales pareciera como si tuvieras un pedazo de madera encima»—: la pieza del
 // paquete enmarca la vidriera con dos columnas; su caja es la de la vidriera entera —2,14 × 2,34 m— y la regla de abajo la volvía un pilar
 // macizo de ese tamaño, delante del vidrio. Son dos pilares delgados a los costados, y el vidrio con su película queda a la vista)
 if(/FirstFloor_Window_Columns/.test(nombre)){const m=Object.keys(M).filter(k=>!k.startsWith('__'))[0]||mol,a=.12;
  out.push(caja(x0,x0+a,y0,y1,z0,z1,m),caja(x1-a,x1,y0,y1,z0,z1,m));return out;}
 // la columna: un pilar liso con base y capitel, en la caja del original y del color de su material más grande
 if(/Column/.test(nombre)){const m=Object.keys(M).filter(k=>!k.startsWith('__')).sort((a,b)=>{const A_=M[a],B_=M[b];return (B_.max[1]-B_.min[1])*(B_.max[0]-B_.min[0])-(A_.max[1]-A_.min[1])*(A_.max[0]-A_.min[0]);})[0]||mol,e=.04;
  out.push(caja(x0+e,x1-e,y0,y1,z0+e,z1-e,m),caja(x0,x1,y0,y0+Math.min(.2,(y1-y0)/4),z0,z1,m),caja(x0,x1,y1-Math.min(.15,(y1-y0)/4),y1,z0,z1,m));return out;}
 // la cornisa: el friso, la saliente y la tapa, a la altura del original
 if(/Cornice_/.test(nombre)){const h=y1-y0,zi=Math.max(z0,-.2);
  // (LA CORNISA CON VUELO —2026-12-03, mejoras-3d/edificios.md §2, de Gemini 4 Neon—: el friso del color de la pared, una transición a 45°
  // que vuela de 4 a 38 cm y la tapa de 42 —tres valores de luz: tapa clara, frente, chaflán oscuro—; en ladrillo y molduras, tres
  // ménsulas en cuña debajo. Las alturas, en la proporción de la pieza original; el metal vuela menos)
  const metal=/Metal/.test(nombre),vuelo=metal?.32:.42,yf=y0+.45*h,yc=y0+.72*h,yt=y0+.95*h;
  out.push(caja(x0,x1,y0,yf,zi,0,pared),{...caja(x0,x1,yf,yc,zi,vuelo-.04,mol),abajo:{z1:.04}},caja(x0,x1,yc,yt,zi,vuelo,mol));
  if(!metal)for(const cx of [-.66,0,.66])out.push({...caja(cx-.06,cx+.06,y0+.08,yf,0,vuelo-.1,mol),abajo:{z1:.04}});
  return out;}
 // la banda: un listón horizontal
 // (LA IMPOSTA —2026-12-03, mejoras-3d/edificios.md §5—: la banda entre la planta baja y el cuerpo, de 14 cm, que vuela 22 cm arriba y se
 // bisela a 4 abajo; entera DEBAJO de la losa —de y = −0,14 a 0, sobre FLOOR—: la planta baja deja de ser pintable a los 2,6 m y el muro
 // del piso 1 empieza limpio en 3 m —la receta de Neon subía 6 cm y tapaba la primera fila de píxeles—)
 if(/Ornament/.test(nombre)){out.push({...caja(x0,x1,-.14,0,z0,.22,mol),abajo:{z1:.04}});return out;}
 if(/DoorFrame/.test(nombre)){// el marco de la puerta, HERMÉTICO (2026-11-23, Miguel: «no dejar pasar ni un haz de luz», para el occlusion
  // culling): el hueco es exactamente la hoja —M.__hueco, la mitad de su ancho; la sencilla, la luz libre de PUERTA.calle—
  // por PUERTA.alto; a los lados las jambas, arriba el dintel y el muro. Antes el hueco salía de la pieza del paquete
  // (1,84 × 2,88 m el de madera, con 42 cm a cada lado de la hoja y 68 arriba; banderola de vidrio en el de piedra).
  // (el muro deja el hueco CON las jambas y el dintel, que van de lado a lado del espesor —de −0,2 a afuera—: no queda una
  // capa de muro detrás de ellos en el mismo plano que otra pieza. Si la jamba quedaría a menos de 15 cm del borde del
  // módulo —la doble—, llega hasta el borde: no queda una franja de muro suelta, que titilaba con lo que hay en la junta)
  const W=M.__hueco??(PUERTA.calle-2*PUERTA.marco)/2,dx0=-W,dx1=W,top=PUERTA.alto,Fm=PUERTA.jamba(W);
  muro(out,x0,x1,y0,y1,pared,[dx0-Fm,dx1+Fm,y0,top+PUERTA.dintel]);
  out.push(caja(dx0-Fm,dx0,y0,top,-.2,A.saliente,MARCO),caja(dx1,dx1+Fm,y0,top,-.2,A.saliente,MARCO),caja(dx0-Fm,dx1+Fm,top,top+PUERTA.dintel,-.2,A.dintel.sale,mol));
  return out;}
 // con vidrio: el vano del vidrio, el marco, el alféizar y el dintel (o, en la planta baja, la vidriera con su zócalo)
 // (el vano: el vidrio más el marco, sin salirse de la pieza —en las vidrieras el vidrio llega casi al borde—)
 if(g){const gx0=g.min[0],gx1=g.max[0],gy0=g.min[1],gy1=g.max[1],F=A.marco,vano=[Math.max(x0,gx0-F),Math.min(x1,gx1+F),Math.max(y0,gy0-F),Math.min(y1,gy1+F)];
  const vidriera=/FirstFloor/.test(nombre);
  muro(out,x0,x1,y0,y1,pared,vano);
  // el marco (cuatro listones) y un parante al medio en las anchas
  out.push(caja(vano[0],vano[0]+F,vano[2],vano[3],-.2,A.saliente,MARCO),caja(vano[1]-F,vano[1],vano[2],vano[3],-.2,A.saliente,MARCO),caja(vano[0],vano[1],vano[3]-F,vano[3],-.2,A.saliente,MARCO),caja(vano[0],vano[1],vano[2],vano[2]+F,-.2,A.saliente,MARCO));
  if(gx1-gx0>=.9)out.push(caja((gx0+gx1)/2-.025,(gx0+gx1)/2+.025,gy0,gy1,-.12,-.06,MARCO));
  if(vidriera){// el zócalo bajo la vidriera
   if(vano[2]>y0+.05)zocalo(vano[0],vano[1],y0,Math.min(vano[2],A.zocalo));}/* (2026-11-28: sólo bajo la vidriera; a sus lados, pared lisa hasta el piso, que se pinta) */
  else{const S=A.alfeizar,D=A.dintel,cx=v=>Math.max(x0,Math.min(x1,v)),arq=arquetipoDe(nombre,pared,arquetipo);// (2026-12-05, mejoras-3d/edificios.md §8, de Neon: tres arquetipos por familia, dentro de huecosDeModulo y ≥ 4 cm; `extra` marca lo que
   // agregan —visera, aleta, tableta, ménsulas, baranda francesa—, que validar-ventanas-lejos revisa contra el paño pintable)
   if(arq==='metal'){
    // visera parasol (brise-soleil) + aleta lateral de sombra sobre la jamba izquierda (todo en MARCO: 0 BatchedMesh extra)
    if(vano[3]+.08<=y1+1e-6)out.push({...caja(cx(vano[0]-D.sobra+.01),cx(vano[1]+D.sobra-.01),vano[3],vano[3]+.08,-.02,.24,MARCO),extra:1,/* (1 cm adentro de la banda del dintel: en las dobles el vano del 3D y el del plano difieren unos mm) */abajo:{z1:.2},caras:['px','nx','py','ny','pz']});
    const ay0=vano[2]<.3?1.15:vano[2];// (en piso entero —como terraza de dúplex—, despeja la baranda de 1,05 m)
    if(vano[3]-ay0>=.2)out.push({...caja(vano[0],vano[0]+.05,ay0,Math.min(y1,vano[3]+.01),.05,.2,MARCO),extra:1,abajo:{z1:.12},caras:['px','nx','ny','pz']});
    if(vano[2]-S.alto>=y0-1e-6)out.push({...caja(cx(vano[0]-S.sobra),cx(vano[1]+S.sobra),vano[2]-S.alto,vano[2],-.02,.1,MARCO),arriba:{z1:.06},caras:['px','nx','py','ny','pz']});
   }else{
    if(vano[2]-S.alto>=y0-1e-6){
     if(arq==='ladrillo'){// alféizar con tableta biselada apoyada en dos ménsulas dentro de la franja del alféizar
      out.push({...caja(cx(vano[0]-S.sobra),cx(vano[1]+S.sobra),vano[2]-S.alto,vano[2],-.02,.06,mol),caras:['px','nx','py','ny','pz']},
       {...caja(vano[0]+.005,vano[1]-.005,vano[2]-.004,vano[2]+.04,.05,.15,mol),extra:1,arriba:{z1:.11}/* (5 mm adentro del vano: el borde de la tableta caía 3 mm sobre el paño pintable de las dobles) */,caras:['px','nx','py','ny','pz']});
      for(const mx of [vano[0]+.08,vano[1]-.08])out.push({...caja(mx-.04,mx+.04,vano[2]-S.alto,vano[2],.05,.14,mol),extra:1,abajo:{z1:.09},caras:['px','nx','ny','pz']});
     }else out.push({...caja(cx(vano[0]-S.sobra),cx(vano[1]+S.sobra),vano[2]-S.alto,vano[2],-.02,.12,mol),arriba:{z1:.08},caras:['px','nx','py','ny','pz']});}
    if(vano[3]+D.alto<=y1+1e-6)out.push({...caja(cx(vano[0]-D.sobra),cx(vano[1]+D.sobra),vano[3],vano[3]+D.alto,-.02,arq==='ladrillo'?.12:.1,mol),arriba:{z1:.06},caras:['px','nx','py','ny','pz']});
    if(arq==='piedra'&&gy1-gy0>=.9){// baranda francesa en el tercio inferior del vidrio (en MARCO, todo ≥ 4 cm)
     const alto=Math.min(.56,Math.max(.36,+((gy1-gy0)*.36).toFixed(2))),by0=gy0+.04,by1=by0+alto,rx0=Math.max(vano[0],gx0-.04),rx1=Math.min(vano[1],gx1+.04),nb=Math.max(2,Math.min(5,Math.round((gx1-gx0)/.28)));
     out.push({...caja(rx0,rx1,by1-.04,by1,.05,.1,MARCO),extra:1},{...caja(rx0,rx1,by0,by0+.04,.05,.1,MARCO),extra:1});
     for(let i=1;i<=nb;i++){const bx=gx0+(gx1-gx0)*i/(nb+1);out.push({...caja(bx-.02,bx+.02,by0+.04,by1-.04,.055,.095,MARCO),extra:1,caras:['px','nx','pz','nz']});}}
   }}
  out.push(caja(gx0,gx1,gy0,gy1,-.1,-.09,'MI_Glass'));return out;}
 // sin vidrio: el muro liso (con su zócalo en la planta baja, o el remate de arriba)
 muro(out,x0,x1,y0,y1,pared,null);
 /* (sin zócalo en el muro —2026-12-10, Miguel: se veía como «viguitas» por tramos y tapaba lo pintable de la planta baja—: el muro va liso
 hasta el suelo; queda el de debajo de la vidriera, que es parte de ella) */
 if(/TopTrim/.test(nombre))out.push(caja(x0,x1,y1-.25,y1,-.2,A.saliente,mol));
 return out;}

// Las medidas de una pieza original, por material, desde sus partes {geo, mat} (en el navegador) o sus accesores (node)
export function medidasDePartes(parts){const M={};let X=[1e9,-1e9],Y=[1e9,-1e9];for(const p of parts){const b=p.box;const k=p.mat;const m=M[k]||(M[k]={min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]});
 for(let i=0;i<3;i++){m.min[i]=Math.min(m.min[i],b.min[i]);m.max[i]=Math.max(m.max[i],b.max[i]);}X=[Math.min(X[0],b.min[0]),Math.max(X[1],b.max[0])];Y=[Math.min(Y[0],b.min[1]),Math.max(Y[1],b.max[1])];}
 M.__x=X;M.__y=Y;return M;}

// La puerta de calle doble (PUERTA.doble de medidas.js): un módulo de 2 m con el vano de ancho m (de 0 a 2,48), jambas,
// dintel y una banderola de vidrio arriba de las hojas (las hojas, aparte: town3d pone dos de ancho/2, espejadas). pared:
// el material del muro (el de la fachada de su familia, para que la pinte su tinte).
export const PUERTA_DOBLE=pared=>'LP_PuertaDoble_'+pared;
export function puertaDobleLowPoly(pared,ancho){const a=ancho/2;
 return piezaLowPoly('DoorFrame_Doble',{[pared]:{min:[-1,0,-.1],max:[1,3,0]},MI_Trim:{min:[-a-.08,0,-.2],max:[a+.08,2.45,0]},MI_Glass:{min:[-a+.04,2.3,-.1],max:[a-.04,2.4,-.1]},__x:[-1,1],__y:[0,3],__hueco:a});}

// La marquesina de la entrada principal (2026-10-18, FACHADAS.md B5): una losa delgada que sale 1,5 m sobre la puerta, a
// 2,7 m, con su frente; la del hospital, blanca con la cruz roja en el frente (urgencias), la del hotel, del acento
// (MI_Trim_Dark: la carpintería, que el esquema pinta del acento). Sin texto: el low poly no lleva letreros.
export const MARQUESINA=tipo=>'LP_Marquesina_'+tipo;
export function marquesinaLowPoly(tipo){
 if(tipo==='portal'){const a=.98,z0=SIN_TITILAR,z1=1.04,m='MI_Trim_MetalConcrete';
  return [
   {...caja(-a,a,2.64,2.76,z0,z1,m),abajo:{z1:.92},caras:['px','nx','py','ny','pz']},
   ...[-.84,.84].map(cx=>({...caja(cx-.03,cx+.03,2.36,2.64,z0,.78,m),abajo:{z1:z0+.06},caras:['px','nx','ny','pz']}))
  ];}
 const m=tipo==='urgencias'?'MI_Blanco':'MI_Trim_Dark',a=1.7,z1=1.5,out=[
 caja(-a,a,2.72,2.84,0,z1,m),caja(-a,a,2.5,3.05,z1-.1,z1,m),caja(-a,-a+.06,2.5,2.84,0,z1,m),caja(a-.06,a,2.5,2.84,0,z1,m)];
 if(tipo==='urgencias')out.push(caja(-.32,.32,2.71,2.84,z1,z1+.02,'MI_Cruz'),caja(-.1,.1,2.55,3.0,z1,z1+.02,'MI_Cruz'));
 return out;}

// El ventanal de vivienda (2026-10-18, FACHADAS.md A2; medidas.js VENTANAS_VIVIENDA): 1,5 m de ancho, antepecho de 0,9 m
// y vidrio hasta 2,4 (VIDRIO_VENTANAL de fachada.js; hasta el 2026-11-24, 2,7), con el marco, el alféizar y el dintel de cualquier ventana. Uno por
// material de muro, como la puerta doble (town3d lo pide con el de su fachada).
export const VENTANAL=pared=>'LP_Ventanal_'+pared;
export function ventanalLowPoly(pared,g){return piezaLowPoly('Window_Ventanal',{[pared]:{min:[-1,0,-.2],max:[1,3,0]},MI_Glass:{min:[g[0],g[2],-.1],max:[g[1],g[3],-.1]},__x:[-1,1],__y:[0,3]});}

// LA ESCALINATA LOW POLY (2026-12-07, mejoras-3d/edificios.md §14): 3 peldaños limpios + 2 muretes laterales en rampa biselada
// en altura normalizada 1 m (town3d escala sy = R; huella 2 × 1 m exacta a stoops). Reemplaza Stairs_Entrance_Concrete + Rails del MegaKit.
export const ESCALINATA='LP_Escalinata';
export function escalinataLowPoly(){
 const out=[],n=3,dy=1/n,dz=1/n,z0=SIN_TITILAR;
 for(let i=0;i<n;i++)out.push({...caja(-.84,.84,0,1-i*dy,z0+i*dz,(i+1)*dz,ZOCALO),caras:['py','pz']});
 for(const [a,b] of [[-1,-.84],[.84,1]])
  out.push({...caja(a,b,0,1.35,z0,1,'MI_Trim'),arriba:{z1:.28},caras:['px','nx','py','pz']});
 return out;}
