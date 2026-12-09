// LA PIEL DE UN AUTO (2026-11-28, Miguel: «en los carros se debería poder ocupar todo lo que no sean ventanas y la llanta… aprovechar todo el
// espacio posible»). Hasta acá se pintaba sobre RECTÁNGULOS pegados a la carrocería —un costado, el capó, el techo…— y quedaba afuera todo lo
// que no era un rectángulo limpio: en el sedán, cada costado era una franja de 46 cm con la mitad de sus píxeles; ni frente ni cola, ni
// pilares, guardabarros o parachoques. La piel es la carrocería misma: cada cara de la malla de la pintura (lib/autos3d.js geometriaAuto,
// nivel 0 —las ventanas, las ruedas y las luces son otras mallas: no entran—) recibe su pedazo de una textura, de un texel por píxel de
// PIEL.px m, y se pinta TODO lo que se ve de afuera.
//  · Cada triángulo va a la CARTA de hacia dónde mira —+x, −x, +y, +z, −z; por debajo (−y) no—, proyectado derecho sobre ese plano: los
//    píxeles quedan alineados con el auto, cuadrados en las caras rectas y hasta 1,4 veces estirados en las inclinadas.
//  · SÓLO LO DE AFUERA: la carrocería es hueca —trae sus caras de adentro—. En cada carta los triángulos se ponen de afuera hacia adentro; el
//    que cae sobre lugar ya ocupado (más de PIEL.tapado de sus píxeles) es de adentro y no se pinta.
//  · Devuelve la malla con sus uv, la máscara de los píxeles que son carrocería y, por píxel, su carta —el pincel no salta de una cara a
//    otra aunque en la textura sean vecinas—. Puro en lo que calcula (sin dibujar nada); una vez por diseño.
import * as THREE from 'three';
import {geometriaAuto} from './autos3d.js';

export const PIEL={px:.05,tapado:.3,sep:1,afuera:.25,ras:.02};
const EJES={x:['z','y'],y:['x','z'],z:['x','y']},cache=new Map();
export function pielDeAuto(id){if(cache.has(id))return cache.get(id);
 const src=geometriaAuto(id,0).pintura,P=src.attributes.position,n=P.count/3,px=PIEL.px,V=i=>new THREE.Vector3().fromBufferAttribute(P,i),tris=[];
 for(let t=0;t<n;t++){const a=V(t*3),b=V(t*3+1),c=V(t*3+2),N=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)),area=N.length()/2;if(area<1e-9){tris.push({a,b,c,carta:-1});continue;}N.normalize();
  const m=[Math.abs(N.x),Math.abs(N.y),Math.abs(N.z)],eje='xyz'[m.indexOf(Math.max(...m))],signo=N[eje]>0?1:-1;tris.push({a,b,c,eje,signo,area,hondo:signo*(a[eje]+b[eje]+c[eje])/3,carta:-1});}
 // (las cartas: por eje y signo, de afuera hacia adentro; el lugar ya ocupado es de una cara de más afuera)
 const cartas=[];
 for(const eje of 'xyz')for(const signo of [1,-1]){if(eje==='y'&&signo<0)continue;const G=tris.filter(t=>t.eje===eje&&t.signo===signo).sort((p,q)=>q.hondo-p.hondo);if(!G.length)continue;
  const [U,W]=EJES[eje],us=G.flatMap(t=>[t.a[U],t.b[U],t.c[U]]),vs=G.flatMap(t=>[t.a[W],t.b[W],t.c[W]]),u0=Math.min(...us),v0=Math.min(...vs),cols=Math.max(1,Math.ceil((Math.max(...us)-u0)/px-1e-6)),rows=Math.max(1,Math.ceil((Math.max(...vs)-v0)/px-1e-6)),occ=new Uint8Array(cols*rows),lugar=new Float32Array(cols*rows*3);
  const k=cartas.length;let usados=0;
  for(const t of G){const p=[[t.a[U],t.a[W]],[t.b[U],t.b[W]],[t.c[U],t.c[W]]],d=(p[1][1]-p[2][1])*(p[0][0]-p[2][0])+(p[2][0]-p[1][0])*(p[0][1]-p[2][1]);if(Math.abs(d)<1e-12)continue;
   const i0=Math.max(0,Math.floor((Math.min(p[0][0],p[1][0],p[2][0])-u0)/px)),i1=Math.min(cols-1,Math.floor((Math.max(p[0][0],p[1][0],p[2][0])-u0)/px)),j0=Math.max(0,Math.floor((Math.min(p[0][1],p[1][1],p[2][1])-v0)/px)),j1=Math.min(rows-1,Math.floor((Math.max(p[0][1],p[1][1],p[2][1])-v0)/px)),celdas=[];let tapados=0;
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=u0+(i+.5)*px,y=v0+(j+.5)*px,l1=((p[1][1]-p[2][1])*(x-p[2][0])+(p[2][0]-p[1][0])*(y-p[2][1]))/d,l2=((p[2][1]-p[0][1])*(x-p[2][0])+(p[0][0]-p[2][0])*(y-p[2][1]))/d;
     if(l1<-1e-6||l2<-1e-6||l1+l2>1+1e-6)continue;celdas.push(j*cols+i);if(occ[j*cols+i])tapados++;else{const l3=1-l1-l2,q=(j*cols+i)*3;lugar[q]=t.a.x*l1+t.b.x*l2+t.c.x*l3;lugar[q+1]=t.a.y*l1+t.b.y*l2+t.c.y*l3;lugar[q+2]=t.a.z*l1+t.b.z*l2+t.c.z*l3;}}
   if(celdas.length&&tapados/celdas.length>PIEL.tapado)continue;/* (de adentro) */t.carta=k;for(const c of celdas)if(!occ[c]){occ[c]=1;usados++;}}
  cartas.push({eje,signo,U,W,u0,v0,cols,rows,occ,lugar,usados,ox:0,oy:0});}
 // (LO QUE TIENE ALGO ENCIMA NO SE PINTA: un píxel de la carrocería bajo una luz, el parachoques, un espejo o un vidrio no se vería. De cada
 // píxel, un rayo que entra derecho desde PIEL.afuera m afuera: si topa con otra pieza más de PIEL.ras m antes de llegar, se saca. Lo pegado
 // a la carrocería —las juntas de las puertas, la franja del taxi— queda: se pinta debajo)
 {const G0=geometriaAuto(id,0),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),tapan=[G0.fijo,G0.vidrio,src].filter(g=>g?.attributes?.position?.count).map(g=>{const m=new THREE.Mesh(g,mat);m.updateMatrixWorld();return m;}),ray=new THREE.Raycaster(),o=new THREE.Vector3(),d=new THREE.Vector3();
  for(const c of cartas){d.set(0,0,0);d[c.eje]=-c.signo;for(let q=0;q<c.occ.length;q++){if(!c.occ[q])continue;o.set(c.lugar[q*3],c.lugar[q*3+1],c.lugar[q*3+2]).addScaledVector(d,-PIEL.afuera);ray.set(o,d);ray.far=PIEL.afuera-PIEL.ras;if(ray.intersectObjects(tapan,false).length){c.occ[q]=0;c.usados--;}}}mat.dispose();}
 // (la textura: las cartas una al lado de la otra; la columna 0 queda vacía —ahí apuntan las caras de adentro: transparente—)
 let x=1;for(const c of cartas){c.ox=x;x+=c.cols+PIEL.sep;}const cols=x,rows=Math.max(1,...cartas.map(c=>c.rows)),mascara=new Uint8Array(cols*rows),carta=new Uint8Array(cols*rows);
 cartas.forEach((c,k)=>{for(let j=0;j<c.rows;j++)for(let i=0;i<c.cols;i++)if(c.occ[j*c.cols+i]){const q=(c.oy+j)*cols+c.ox+i;mascara[q]=1;carta[q]=k+1;}});
 const pos=new Float32Array(n*9),uv=new Float32Array(n*6);let afuera=0;
 tris.forEach((t,i)=>{[t.a,t.b,t.c].forEach((v,k)=>{pos.set([v.x,v.y,v.z],i*9+k*3);const c=t.carta>=0?cartas[t.carta]:null;uv.set(c?[((v[c.U]-c.u0)/px+c.ox)/cols,((v[c.W]-c.v0)/px+c.oy)/rows]:[.5/cols,.5/rows],i*6+k*2);});if(t.carta>=0)afuera+=t.area;});
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));geo.computeVertexNormals();geo.computeBoundingSphere();geo.computeBoundingBox();
 const pintables=mascara.reduce((a,b)=>a+b,0),S={id,geo,cols,rows,px,mascara,carta,cartas:cartas.map(({eje,signo,ox,oy,cols,rows,usados})=>({eje,signo,ox,oy,cols,rows,usados})),pintables,afuera,triAfuera:tris.filter(t=>t.carta>=0).length,tri:n};
 cache.set(id,S);return S;}
