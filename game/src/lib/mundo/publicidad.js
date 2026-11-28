// LA PUBLICIDAD, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearPublicidad(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {adMaterials} from '../ads3d.js';
import {LOWPOLY} from '../downtown3d.js';
import {MANSARDA} from '../../engine/medidas.js';

export function crearPublicidad(X){
 // ---------- Publicidad: vallas en fachadas y azoteas, y paneles de calle iluminados ----------
 // Pantallas digitales: cada aviso cambia cada ~8 s (cada pantalla a su ritmo), con un parpadeo corto en negro entre
 // uno y otro. updateAds(t) lo llama la vista en cada cuadro; sólo toca las pantallas que cambian.
 const screens=[],SLOT=8,BLINK=.18;
 const screen=(mesh,ad)=>screens.push({mesh,ad,off:X.hash(screens.length*7,ad,77)*SLOT,cur:-2});
 function updateAds(t){for(const s2 of screens){const u=t+s2.off,slot=Math.floor(u/SLOT),blink=u-slot*SLOT<BLINK,key=blink?-1:slot;
  if(key===s2.cur)continue;s2.cur=key;s2.mesh.material=blink?blankAd:ADS[(s2.ad+slot)%ADS.length];}}
 const blankAd=new THREE.MeshStandardMaterial({color:'#05070a',emissive:'#0a1626',emissiveIntensity:.6,roughness:.3});X.own.push(blankAd);
 const ADS=adMaterials(),frameMat=X.mat({color:'#2a2e31',metalness:.4,roughness:.5});
 X.capa('edificios:letreros');// Placas con el nombre del edificio sobre cada puerta (encima del marco, donde la fachada es muro).
 // (los letreros de los locales con giro traen sus colores, su tamaño y cuánto más arriba van: dy)
 // (con LOWPOLY, sin letreros de edificios ni de tiendas —2026-10-16, Miguel—: cada puerta lleva su dirección, plano3d.js)
 if(!LOWPOLY.on)for(const p of X.lotPlaques)X.plate(p.name,p.bg||'#2f3437',p.fg||'#f1e3b5',p.w||1.7,p.h||.42,p.x,3.22+(p.dy||0)+(p.y||0),p.z,p.ry,false);
 const panel=(w,h,x,y,z,nx,nz,ad,depth=.14)=>{
  const ry=Math.atan2(nx,nz),f=new THREE.Mesh(X.geo(new THREE.BoxGeometry(w+.3,h+.3,depth)),frameMat);f.position.set(x-nx*depth/2,y,z-nz*depth/2);f.rotation.y=ry;f.castShadow=true;X.group.add(f);
  const p=new THREE.Mesh(X.geo(new THREE.PlaneGeometry(w,h)),ADS[ad%ADS.length]);p.position.set(x+nx*.01,y,z+nz*.01);p.rotation.y=ry;X.group.add(p);screen(p,ad);
 };
 X.capa('edificios:estructura');// El techo de un edificio (con la mansarda y la planta baja levantada).
 const topOf=inf=>(inf.h||0)+(inf.fs?.mansard?MANSARDA.alto:0)+(inf.raise||0);
 // ¿el rectángulo (x0, z0)–(x1, z1) pisa la salida de una escalera a la azotea? (2026-11-22: los avisos de azotea caían con
 // sus postes dentro del hueco —lo vio Miguel—; town3d stairs, con 60 cm de aire alrededor)
 const pisaEscalera=(x0,z0,x1,z1)=>{for(const [,st] of X.stairsByLot||[]){if(!st.azotea)continue;const r=st.rect(-.6,-.6,st.W+.6,st.sd.d+.6);if(Math.min(x1,r.x+r.w)>Math.max(x0,r.x)&&Math.min(z1,r.z+r.h)>Math.max(z0,r.z))return true;}return false;};
 const tablero=(cx,cz,tx,tz,nx,nz,w)=>{const xs=[],zs=[];for(const s of [-1,1])for(const d of [-1,.3]){xs.push(cx+tx*s*w/2+nx*d);zs.push(cz+tz*s*w/2+nz*d);}return pisaEscalera(Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs));};
 X.capa('edificios:azoteas');// Los avisos de los edificios (planFacadeAds: tramos de dos casillas o más): ya no van pegados a la fachada (tapaban
 // ventanas) sino en la azotea, al frente, sobre dos postes y mirando a la calle.
 const roofBoards=[];
 for(const a of X.adPlan||X.planFacadeAds()){const inf=a.run[0].inf,roof=topOf(inf),bottom=roof+1.2,y=bottom+a.h/2,tx=a.dy,tz=-a.dx,ex=a.cx-a.dx*.7,ez=a.cz-a.dy*.7;
  if(roofBoards.some(b=>Math.hypot(b.x-ex,b.z-ez)<6)||tablero(ex,ez,tx,tz,a.dx,a.dy,a.w))continue;roofBoards.push({x:ex,z:ez,tx,tz,nx:a.dx,nz:a.dy,roof,bottom});
  panel(a.w,a.h,ex,y,ez,a.dx,a.dy,a.ad,.2);
  for(const s of [-1,1]){const l=new THREE.Mesh(X.geo(new THREE.CylinderGeometry(.09,.11,bottom-roof+.2,10)),frameMat);l.position.set(ex-a.dx*.4+tx*s*(a.w/2-.5),roof+(bottom-roof+.2)/2,ez-a.dy*.4+tz*s*(a.w/2-.5));l.castShadow=true;X.group.add(l);}}

 // Una valla de azotea por manzana: la publicidad de toda la cuadra. Va de frente a una avenida o plaza si la manzana
 // da a una, sobre el techo más bajo de ese frente (se ve mejor) y nunca sobre un edificio público.
 const byBlock=new Map();
 for(const f of X.streetFaces){if(f.inf.site||f.inf.station||f.inf.civic||f.o<0)continue;const b=X.owner[f.y*X.W+f.x];if(b<0)continue;(byBlock.get(b)||byBlock.set(b,[]).get(b)).push(f);}
 const wide=f=>f.nk===X.K.avenue||f.nk===X.K.plaza?1:0;
 // (con LOWPOLY, ninguna: la publicidad era del estilo de antes)
 for(const list of LOWPOLY.on?[]:byBlock.values()){list.sort((a,c)=>(wide(c)-wide(a))||(a.inf.h-c.inf.h)||(X.hash(a.x,a.y,57)-X.hash(c.x,c.y,57)));
  for(const f of list){
    const ex=(f.e[0]+f.e[2])/2-f.dx*1.2,ez=(f.e[1]+f.e[3])/2-f.dy*1.2,roof=topOf(f.inf);
    // Por encima del edificio más alto que haya bajo todo su ancho (si un vecino es más alto, sube sobre tubos largos);
    // si tuviera que subir más de 10 m, esa azotea queda sin valla.
    const bottom=Math.max(roof+1.1,X.clearance(ex,ez,f.dy,-f.dx,3.5,f.dx,f.dy)+.6);if(bottom>roof+10)continue;
    // Ni encima de la valla de otra manzana: a menos de 8 m se pisarían.
    if(roofBoards.some(b=>Math.hypot(b.x-ex,b.z-ez)<8)||tablero(ex,ez,f.dy,-f.dx,f.dx,f.dy,10.5))continue;
    const y=bottom+1.75,len=y-roof;roofBoards.push({x:ex,z:ez,tx:f.dy,tz:-f.dx,nx:f.dx,nz:f.dy,roof,bottom});
    panel(7,3.5,ex,y,ez,f.dx,f.dy,Math.floor(X.hash(f.x,f.y,21)*99),.2);
    for(const s of [-1,1]){const l=new THREE.Mesh(X.geo(new THREE.CylinderGeometry(.09,.11,len,10)),frameMat);l.position.set(ex-f.dx*.4+f.dy*s*2.6,roof+len/2,ez-f.dy*.4-f.dx*s*2.6);l.castShadow=true;X.group.add(l);}
    // Travesaños entre los tubos (uno cada 2,5 m) para que se vea armado.
    for(let hy=roof+1.2;hy<bottom-.3;hy+=2.5){const b=new THREE.Mesh(X.geo(new THREE.BoxGeometry(Math.abs(f.dy)*5.2+.1,.1,Math.abs(f.dx)*5.2+.1)),frameMat);b.position.set(ex-f.dx*.4,hy,ez-f.dy*.4);X.group.add(b);}
   break;}
 }
 X.capa('calle:publicidad');// Paneles de calle (mupis) en las veredas de las avenidas: aviso por los dos lados, iluminado de noche.
 for(const m of X.mupis){
  const ry=Math.atan2(m.nx,m.nz),f=new THREE.Mesh(X.geo(new THREE.BoxGeometry(2,1.1,.22)),frameMat);f.position.set(m.x,X.CURB+1.6,m.z);f.rotation.y=ry;f.castShadow=true;X.group.add(f);
  for(const s of [-1,1]){const l=new THREE.Mesh(X.geo(new THREE.BoxGeometry(.1,1.05,.1)),frameMat);l.position.set(m.x+m.nz*s*.85,X.CURB+.52,m.z-m.nx*s*.85);X.group.add(l);}
  for(const side of [1,-1]){const p=new THREE.Mesh(X.geo(new THREE.PlaneGeometry(1.8,.9)),ADS[(m.ad+(side<0?5:0))%ADS.length]);screen(p,m.ad+(side<0?5:0));p.position.set(m.x+m.nx*.112*side,X.CURB+1.6,m.z+m.nz*.112*side);p.rotation.y=ry+(side<0?Math.PI:0);X.group.add(p);}
 }

  X.WORLD_TIMES.lap('techos');
 return {updateAds,roofBoards};}
