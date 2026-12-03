// LOS EDIFICIOS ARMADOS CON PIEZAS, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearEdificios(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {LOWPOLY,buildDowntown,STYLES} from '../downtown3d.js';
import {buildTown,buildCabins} from '../town3d.js';
import * as THREE from 'three';
import {placeParts,OBJETOS,partsMesh} from '../objetos3d.js';
import {liftFor} from '../sitting3d.js';

export function crearEdificios(X){
 // ---------- Edificios armados con piezas del MegaKit, huecos por dentro ----------
 // Por casilla: un piso de mármol en cada nivel (vacíos, por ahora sin escaleras ni cuartos) y el techo arriba. Por cada lado que
 // da afuera, la fachada piso por piso (dos piezas de 2 m o una de 4 m): vidriera o pared abajo, la puerta donde la grilla
 // tiene una, ventanas arriba y la cornisa. Cada lote es un edificio aparte: muros interiores lo separan de sus vecinos en
 // todos los pisos (y por encima del más bajo, muro ciego), y todos tienen al menos una puerta a la calle.
 // Para los choques, cada fachada y cada muro es una pared fina (con el hueco de la puerta): adentro se camina libre.
 // Tramos seguidos de fachada (mismo lote, mismo lado): en los de dos casillas o más, a veces una valla, entre el primer
 // y el tercer piso. Se decide antes de armar los edificios: detrás de cada valla la fachada va sin ventanas.
 function planFacadeAds(){const out=[],runs=new Map();
  for(const f of X.streetFaces){if(f.inf.h<3*X.FLOOR)continue;const key=`${f.dx},${f.dy},${f.o},${f.dx?f.x:f.y}`;(runs.get(key)||runs.set(key,[]).get(key)).push(f);}
  for(const list of runs.values()){list.sort((a,b)=>(a.dx?a.y-b.y:a.x-b.x));
   let run=[list[0]];const flush=()=>{
    if(run.length>=2&&X.hash(run[0].x,run[0].y,run.length+3)<.42){
     const f0=run[0],f1=run[run.length-1],w=Math.min(run.length*X.S-1.4,8),h=Math.min(w/2,3.6),cx=(f0.e[0]+f0.e[2]+f1.e[0]+f1.e[2])/4,cz=(f0.e[1]+f0.e[3]+f1.e[1]+f1.e[3])/4;
     if(X.FLOOR+.9+h<f0.inf.h-.5)out.push({run:[...run],w,h,cx,cz,dx:f0.dx,dy:f0.dy,y:X.FLOOR+.9+h/2,ad:Math.floor(X.hash(f0.x,f0.y,13)*99)});}
    run=[];};
   for(let i=1;i<list.length;i++){const a=list[i-1],b=list[i];if((a.dx?b.y-a.y:b.x-a.x)===1)run.push(b);else{flush();run=[b];}}
   flush();}
  return out;}
 // Altura de lo construido en un punto (0 en calles, plazas y el paseo), y la más alta bajo un cartel de ancho 2·half
 // centrado en (x,z) que corre a lo largo de (tx,tz): para que ninguna valla quede metida en la pared de un vecino.
 const builtH=(px,pz)=>{const cx=Math.floor(px/X.S),cy=Math.floor(pz/X.S),k=X.at(cx,cy);return X.OPEN.has(k)||k===X.K.border?0:X.info(cx,cy).h;};
 const clearance=(x,z,tx,tz,half,nx,nz)=>{let m=0;for(let t=-half-.3;t<=half+.3;t+=.4)for(const d of [-.35,0,.35])m=Math.max(m,builtH(x+tx*t+nx*d,z+tz*t+nz*d));return m;};
 let escAzotea=null;/* (las escaleras de azotea, con el lote de cada caja: se apagan con setVisibles de los edificios) */let fachadaArmada_=null;let adPlan=null;const blank=new Set(); // «x,y,dx,dy,piso»: tramos de fachada sin ventanas (detrás de un cartel)
 const blankOut=(faces,y0,y1)=>{for(const f of faces)for(let fl=Math.max(1,Math.floor(y0/X.FLOOR));fl<=Math.floor((y1-.01)/X.FLOOR);fl++)blank.add(`${f.x},${f.y},${f.dx},${f.dy},${fl}`);};
 // El frente de cada puerta (y de cada portón): ahí no se pone nada que estorbe el paso (ver inDoor).
 const doorFronts=[],doorFrames=[];
 const stoopsByCell=new Map(),balconiesByCell=new Map(),lotFurniture=new Map(),surfByCell=new Map(),panios=new Map();const vidrioDe=new Map(),marcaVidrio=new Map();let lotPlaques=[],town=null,elevators=[],setElevatorDoors=()=>{};const walls=new Map(),WALL_T=.3;let stairsByLot=new Map(),duplexByLot=new Map(),mansardaArmada_=[],cascarones_=[];
 if(X.downtown&&X.plan){
  // Los edificios del plano (town3d.js): fachadas, pisos, tabiques, ascensores, muebles y choques.
  adPlan=X.barrio||LOWPOLY.on?[]:planFacadeAds();// (van en la azotea: la fachada conserva sus ventanas; con LOWPOLY, sin publicidad)
  const addWall=(cx,cy,ax,az,bx,bz,y0=-1e3,y1=1e3)=>{const key=cy*X.W+cx;(walls.get(key)||walls.set(key,[]).get(key)).push([Math.min(ax,bx),Math.min(az,bz),Math.max(ax,bx),Math.max(az,bz),y0,y1]);};
  elevators=[];
  const T=buildTown(X.plan,{S:X.S,FLOOR:X.FLOOR,CEIL:X.CEIL,W:X.W,H:X.H,lots:X.lots,lotOf:X.lotOf,hash:X.hash,seed:X.map.seed,blank,addWall,furniture:X.furniture,clearance,group:X.group,own:X.own,instanced:X.instanced,base:X.base,PAINT_ON:X.PAINT_ON,elevators,solo:X.solo});
  // (las superficies de los muebles pisables, por casilla: para pararse encima —floorAt—)
  for(const p of T.superficies)for(let cy=Math.floor(p.z0/X.S);cy<=Math.floor((p.z1-1e-6)/X.S);cy++)for(let cx=Math.floor(p.x0/X.S);cx<=Math.floor((p.x1-1e-6)/X.S);cx++){const k=cy*X.W+cx;(surfByCell.get(k)||surfByCell.set(k,[]).get(k)).push(p);}
  // (lo de las azoteas —town3d roofProps, engine/azoteas.js—: del catálogo, en una malla por color, siempre a la vista)
  // (el último tramo de las escaleras que suben a la azotea: siempre a la vista, town3d escalerasAire)
  if(T.escalerasAire?.length){const g=X.base(new THREE.BoxGeometry(1,1,1)),m=new THREE.MeshStandardMaterial({roughness:.85});X.own.push(g,m);const im=X.cajasPorLotes(X.group,g,m,T.escalerasAire,{cast:false});if(im){im.name='escaleras-azotea';escAzotea={bm:im,lotes:T.escalerasAire.map(e=>e.lote)};}}
  X.capa('edificios:azoteas');if(T.roofProps.length){const ps=T.roofProps.flatMap(e=>placeParts(OBJETOS[e.modelo].piezas(e.o),{x:e.x,y:e.y,z:e.z,ry:e.ry}));const g=partsMesh(ps);if(X.solo)g.name='capa:losas';/* (en el estudio, con el techo: sin él flotaban) */X.group.add(g);g.traverse(o=>{if(o.isInstancedMesh)X.own.push(o);});}
  X.capa('edificios:interiores');// Los ensanches del pasillo (blueprint, 2026-10-18, Miguel: «en vez de los cuartos, más pasillo, con floreros y
  // cuadros»): el tramo ciego de los pisos de departamentos. En su pared del fondo —la de enfrente del lado por el que se
  // llega del pasillo—, un cuadro cada ~2 m y, entre ellos, una mesita con un florero; la mesita choca (una caja de su
  // huella y su alto, como las paredes —addWall—).
  // (2026-11-22: en la ciudad entregada vacía —plan.entrega—, sin adornos)
  if(!X.plan.entrega){const ps=[];X.plan.lots.forEach(B=>{if(X.solo&&!X.solo.has(B.id))return;const R0=X.lots[B.id]?.raise||0;for(const lv of B.levels||[])for(const e of lv.corridor||[]){if(!e.ensanche)continue;
   const otros=lv.corridor.filter(o=>o!==e),cruza=(a0,a1,b0,b1)=>a0<b1-.05&&a1>b0+.05;
   const bordes=[{h:true,at:e.y,n:[0,1],t:o=>Math.abs(o.y+o.h-e.y)<.05&&cruza(o.x,o.x+o.w,e.x,e.x+e.w)},{h:true,at:e.y+e.h,n:[0,-1],t:o=>Math.abs(o.y-e.y-e.h)<.05&&cruza(o.x,o.x+o.w,e.x,e.x+e.w)},
    {h:false,at:e.x,n:[1,0],t:o=>Math.abs(o.x+o.w-e.x)<.05&&cruza(o.y,o.y+o.h,e.y,e.y+e.h)},{h:false,at:e.x+e.w,n:[-1,0],t:o=>Math.abs(o.x-e.x-e.w)<.05&&cruza(o.y,o.y+o.h,e.y,e.y+e.h)}];
   const abierto=bordes.find(d=>otros.some(d.t));if(!abierto)continue;const fondo=bordes.find(d=>d.h===abierto.h&&d!==abierto);
   const y=R0+lv.level*X.FLOOR+.02,len=fondo.h?e.w:e.h,a0=fondo.h?e.x:e.y,ry=Math.atan2(fondo.n[0],fondo.n[1]),n=Math.max(1,Math.round(len/2));
   const en=(u,off)=>fondo.h?[u,fondo.at+fondo.n[1]*off]:[fondo.at+fondo.n[0]*off,u];
   for(let k=0;k<n;k++){const u=a0+len*(k+.5)/n,[x,z]=en(u,.08),hs=j=>X.hash(Math.round(u*10),lv.level*31+B.id,j);
    ps.push(...placeParts(OBJETOS.cuadro.piezas({w:.8,h:.6,variante:['paisaje','mar','abstracto','flores'][Math.floor(hs(1)*4)],marco:Math.floor(hs(2)*4)}),{x,y:y+1.3,z,ry}));
    // (la mesita, entre este cuadro y el siguiente; con uno solo, a su lado)
    const um=n===1?Math.min(a0+len-.4,u+.75):k<n-1?a0+len*(k+1)/n:null;if(um==null)continue;const [mx,mz]=en(um,.3);
    {const hu=.27,hd=.24,[x0,z0,x1,z1]=fondo.h?[mx-hu,mz-hd,mx+hu,mz+hd]:[mx-hd,mz-hu,mx+hd,mz+hu];
     for(let cy=Math.floor(z0/X.S);cy<=Math.floor(z1/X.S);cy++)for(let cx=Math.floor(x0/X.S);cx<=Math.floor(x1/X.S);cx++)addWall(cx,cy,x0,z0,x1,z1,y,y+.56);}
    ps.push(...placeParts(OBJETOS.mesa_noche.piezas({}),{x:mx,y,z:mz,ry}),...placeParts(OBJETOS.florero.piezas({variante:['rojas','amarillas','lilas'][Math.floor(hs(3)*3)],paleta:Math.floor(hs(4)*3)}),{x:mx,y:y+OBJETOS.mesa_noche.alto({}),z:mz,ry}));}}});
   if(ps.length){const g=partsMesh(ps);g.name='pasillo:adornos';X.group.add(g);g.traverse(o=>{if(o.isInstancedMesh)X.own.push(o);});}}
  fachadaArmada_=T.fachadaArmada;doorFronts.push(...T.doorFronts);stairsByLot=T.stairs;duplexByLot=T.duplexes||new Map();mansardaArmada_=T.mansardaArmada||[];for(const [k,v] of T.lotFurniture)lotFurniture.set(k,v);
  setElevatorDoors=buildCabins(elevators,{FLOOR:X.FLOOR,group:X.group,own:X.own,instanced:X.instanced,base:X.base,addWall,S:X.S,W:X.W,H:X.H});
  // Las ventanas (town3d T.panios): cada una, con su clave lote:piso:ventana, sus vidrios —claves de downtown3d vidrios: el
  // vidrio mismo se pone opaco o transparente, sin paño aparte (2026-11-22, Miguel)— y su vano (caja, con la base abajo).
  for(const p of T.panios){const c=p.caja;p.centro=new THREE.Vector3(c.x,c.y+c.sy/2,c.z);p.eje=c.sx>=c.sz?'x':'z';p.k=p.cerrada?1:0;panios.set(p.key,p);for(const g of p.vidrios)(vidrioDe.get(g)||vidrioDe.set(g,[]).get(g)).push(p);}
  X.capa('edificios:estructura');X.WORLD_TIMES.lap('unir');lotPlaques=T.plaques;cascarones_=T.cascarones||[];town=buildDowntown(X.downtown,T.items,T.leaves,{cascarones:T.cascarones,capas:!!X.solo});X.group.add(town.group);
  // (las escaleras de azotea se apagan con los lotes que no se ven —engine/visibles.js, desde la calle o desde adentro—: 2026-11-24,
  // medido desde la calle, 3 a 12 mil triángulos por cuadro de escaleras de edificios tapados por la primera fila de fachadas)
  if(escAzotea){const sv=town.setVisibles,E=escAzotea;let antes;town.setVisibles=set=>{sv(set);if(set===antes)return;antes=set;E.lotes.forEach((l,i)=>E.bm.setVisibleAt(i,!set||set.has(l)));};}pintarVidrios(vidrioDe.keys());
  // Las escalinatas (town3d.js): por casilla, para el piso de afuera.
  for(const st of T.stoops||[]){const cx=Math.floor((st.x+st.nx*.5)/X.S),cy=Math.floor((st.z+st.nz*.5)/X.S),k=cy*X.W+cx;(stoopsByCell.get(k)||stoopsByCell.set(k,[]).get(k)).push(st);}
  // Los balcones (town3d.js): por casilla, para pisarlos.
  for(const b of T.balconies||[]){const k=Math.floor((b.z+b.nz*.5)/X.S)*X.W+Math.floor((b.x+b.nx*.5)/X.S);(balconiesByCell.get(k)||balconiesByCell.set(k,[]).get(k)).push(b);}
  // Las sombras de los edificios: las piezas de las fachadas (molduras, marcos, cornisas: ~1,5 M de triángulos) ya no
  // proyectan sombra; cada edificio la proyecta con una caja por parte de su planta, de su alto (12 triángulos), que no se
  // ve (no escribe color ni profundidad) pero entra al mapa de sombras. Siguen recibiendo sombra.
  town.group.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  {const cajas=[];X.plan.lots.forEach(B=>{if(X.solo&&!X.solo.has(B.id))return;const h=B.floors*X.FLOOR;for(const p of B.parts)cajas.push({x:p.x+p.w/2,y:h/2,z:p.y+p.h/2,sx:p.w,sy:h,sz:p.h});});
   if(cajas.length){const g=new THREE.BoxGeometry(1,1,1),m=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}),im=new THREE.InstancedMesh(g,m,cajas.length),o=new THREE.Object3D();
    cajas.forEach((c,i)=>{o.position.set(c.x,c.y,c.z);o.scale.set(c.sx,c.sy,c.sz);o.updateMatrix();im.setMatrixAt(i,o.matrix);});im.castShadow=true;im.receiveShadow=false;im.renderOrder=-1;X.group.add(im);X.own.push(g,m);}}town.debug={lotOf:X.lotOf,lots:X.lots,adPlan,elevators,walls,lotFurniture,items:T.items};
 }

  X.WORLD_TIMES.lap('veredas');
 // (el color de cada vidrio según sus paños —abierto, cerrado, con su marca—: de los edificios; lo usa también lo que la vista consulta)
 function pintarVidrios(gids){if(!town?.setVidrio)return;for(const g of gids){const ab=(vidrioDe.get(g)||[]).some(p=>!p.cerrada);town.setVidrio(g,ab?marcaVidrio.get(g)||'abierta':'cerrada');}}
 return {pintarVidrios,stoopsByCell,doorFronts,walls,planFacadeAds,clearance,vidrioDe,marcaVidrio,surfByCell,balconiesByCell,panios,lotFurniture,get lotPlaques(){return lotPlaques;},get stairsByLot(){return stairsByLot;},get adPlan(){return adPlan;},get town(){return town;},get duplexByLot(){return duplexByLot;},get elevators(){return elevators;},get setElevatorDoors(){return setElevatorDoors;},get mansardaArmada_(){return mansardaArmada_;},get cascarones_(){return cascarones_;},get fachadaArmada_(){return fachadaArmada_;}};}
