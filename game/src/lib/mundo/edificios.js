// LOS EDIFICIOS ARMADOS CON PIEZAS, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearEdificios(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {LOWPOLY,buildDowntown,STYLES} from '../downtown3d.js';
import {buildTown,buildCabins} from '../town3d.js';
import {CIVIC,buildCivic,CIVIC_ORDER} from '../civic3d.js';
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
  for(const f of X.streetFaces){if(f.inf.site||f.inf.station||f.inf.civic||f.inf.h<3*X.FLOOR)continue;const key=`${f.dx},${f.dy},${f.o},${f.dx?f.x:f.y}`;(runs.get(key)||runs.set(key,[]).get(key)).push(f);}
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
 const stoopsByCell=new Map(),balconiesByCell=new Map(),lotFurniture=new Map(),surfByCell=new Map(),panios=new Map();const vidrioDe=new Map(),marcaVidrio=new Map();let stationInfo=null,lotPlaques=[],town=null,civ=null,civicFronts=[],elevators=[],setElevatorDoors=()=>{};const walls=new Map(),WALL_T=.3;let stairsByLot=new Map(),duplexByLot=new Map(),mansardaArmada_=[],cascarones_=[];
 if(X.downtown&&X.plan){
  // Los edificios del plano (town3d.js): fachadas, pisos, tabiques, ascensores, muebles y choques.
  adPlan=X.barrio||LOWPOLY.on?[]:planFacadeAds();// (van en la azotea: la fachada conserva sus ventanas; con LOWPOLY, sin publicidad)
  const addWall=(cx,cy,ax,az,bx,bz,y0=-1e3,y1=1e3)=>{const key=cy*X.W+cx;(walls.get(key)||walls.set(key,[]).get(key)).push([Math.min(ax,bx),Math.min(az,bz),Math.max(ax,bx),Math.max(az,bz),y0,y1]);};
  elevators=[];
  const T=buildTown(X.plan,{S:X.S,FLOOR:X.FLOOR,CEIL:X.CEIL,W:X.W,H:X.H,lots:X.lots,lotOf:X.lotOf,hash:X.hash,seed:X.map.seed,blank,addWall,furniture:X.furniture,clearance,CIVIC,group:X.group,own:X.own,instanced:X.instanced,base:X.base,PAINT_ON:X.PAINT_ON,elevators,solo:X.solo});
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
  fachadaArmada_=T.fachadaArmada;doorFronts.push(...T.doorFronts);stairsByLot=T.stairs;duplexByLot=T.duplexes||new Map();mansardaArmada_=T.mansardaArmada||[];for(const [k,v] of T.lotFurniture)lotFurniture.set(k,v);stationInfo=T.stationInfo;civicFronts.push(...T.civicFronts);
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
    cajas.forEach((c,i)=>{o.position.set(c.x,c.y,c.z);o.scale.set(c.sx,c.sy,c.sz);o.updateMatrix();im.setMatrixAt(i,o.matrix);});im.castShadow=true;im.receiveShadow=false;im.renderOrder=-1;X.group.add(im);X.own.push(g,m);}}town.debug={lotOf:X.lotOf,lots:X.lots,civics:T.civics,adPlan,elevators,walls,lotFurniture,items:T.items};
  X.capa('edificios:publicos');civ=buildCivic(T.civics,{vehicle:X.vehicle});X.group.add(civ.group);
  for(const [ax,az,bx,bz] of civ.blocks)for(let cy=Math.floor(az/X.S);cy<=Math.floor(bz/X.S);cy++)for(let cx=Math.floor(ax/X.S);cx<=Math.floor(bx/X.S);cx++)addWall(cx,cy,ax,az,bx,bz);
 }
 else if(X.downtown){
  const items=[],isH=(x,y)=>x>=0&&y>=0&&x<X.W&&y<X.H&&X.hollow[y*X.W+x]===1,lotAt=(x,y)=>X.lots[X.lotOf[y*X.W+x]];
  // Paredes de choque: rectángulo en planta y, opcional, el tramo de alturas en que existe (y0..y1).
  const addWall=(cx,cy,ax,az,bx,bz,y0=-1e3,y1=1e3)=>{const key=cy*X.W+cx;(walls.get(key)||walls.set(key,[]).get(key)).push([Math.min(ax,bx),Math.min(az,bz),Math.max(ax,bx),Math.max(az,bz),y0,y1]);};
  // Una fila de piezas a lo largo de un lado (4 m): pieces=[[nombre,ancho],…] se repite hasta llenar.
  // Una fila de piezas a lo largo de un lado (S m): la lista se repite hasta llenar; si una pieza no entra en lo que
  // queda, va fit (una de 2 m).
  const HALF=X.S/2;
  const row=(list,x,y,dx,dy,yb,extra=()=>({}),shift=0,fit=null)=>{const ry=Math.atan2(dx,dy),tx=dy,tz=-dx,mx=(x+.5+dx*(.5+shift/X.S))*X.S,mz=(y+.5+dy*(.5+shift/X.S))*X.S;let at_=-HALF,i=0;
   while(at_<HALF-.01){let [name,w]=list[i%list.length];if(at_+w>HALF+.01)[name,w]=fit||list.find(e=>e[1]<=HALF-at_+.01)||[name,w];const c=at_+w/2;items.push({piece:name,x:mx+tx*c,y:yb,z:mz+tz*c,ry,...extra(c,i)});at_+=w;i++;}};
  const wallRect=(x,y,dx,dy,from,to,y0,y1)=>{const tx=dy,tz=-dx,mx=(x+.5+dx*.5)*X.S,mz=(y+.5+dy*.5)*X.S;addWall(x,y,mx+tx*from,mz+tz*from,mx+tx*to-dx*WALL_T,mz+tz*to-dy*WALL_T,y0,y1);};
  X.capa('edificios:estructura');// Edificios públicos (civic3d.js): los lotes más grandes con frente a la calle, separados entre sí, pasan a ser
  // hospital, bomberos, colegio, mercado, biblioteca y cine (más cuanto más grande la ciudad). Toman estilo, color y
  // altura propios; el hospital y los bomberos tienen portones abiertos con su vehículo adentro.
  const civics=[],bays=new Map(),lotCells=new Map(),lotFront=new Map(),keyOf=(x,y,dx,dy)=>`${x},${y},${dx},${dy}`;
  for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){if(!isH(x,y))continue;const id=X.lotOf[y*X.W+x];(lotCells.get(id)||lotCells.set(id,[]).get(id)).push([x,y]);
   for(const [dx,dy] of X.DIRS){const nk=X.at(x+dx,y+dy);if(nk===X.K.street||nk===X.K.avenue||nk===X.K.plaza)(lotFront.get(id)||lotFront.set(id,[]).get(id)).push({x,y,dx,dy});}}
  const centerOf=id=>{const c=lotCells.get(id);return [c.reduce((a,p)=>a+p[0],0)/c.length,c.reduce((a,p)=>a+p[1],0)/c.length];};
  // Un portón necesita fondo: la casilla de atrás tiene que ser del mismo lote (y no ser una puerta del mapa).
  const bayEdges=id=>lotFront.get(id).filter(e=>{const bx=e.x-e.dx,by=e.y-e.dy;return X.kind[e.y*X.W+e.x]!==X.K.door&&isH(bx,by)&&X.lotOf[by*X.W+bx]===id;});
  const pool=[...lotFront.keys()].filter(id=>!X.lots[id].site&&!X.lots[id].station&&lotFront.get(id).length>=2&&lotCells.get(id).length>=3)
   .sort((a,b)=>lotCells.get(b).length-lotCells.get(a).length||X.hash(a,13,X.map.seed)-X.hash(b,13,X.map.seed));
  for(const type of CIVIC_ORDER.slice(0,Math.min(CIVIC_ORDER.length,Math.max(3,Math.round(lotCells.size/16))))){const info=CIVIC[type];
   const pick=pool.find(id=>!X.lots[id].civic&&(!info.bay||bayEdges(id).length)&&civics.every(c=>{const [ax,ay]=centerOf(id),[bx,by]=centerOf(c.id);return Math.hypot(ax-bx,ay-by)>6;}));
   if(pick===undefined)continue;const L=X.lots[pick];
   Object.assign(L,{civic:type,style:info.style,fs:null,paint:info.tint||null,upper:0,civicName:info.names[Math.floor(X.hash(pick,19,X.map.seed+83)*info.names.length)]});
   L.floors=info.floors[0]+Math.floor(X.hash(pick,17,X.map.seed+79)*(info.floors[1]-info.floors[0]+1));L.h=L.floors*X.FLOOR;
   const c={id:pick,type,name:L.civicName,bay:[]};civics.push(c);
   if(info.bay)for(const e of bayEdges(pick).sort((a,b)=>X.hash(a.x,a.y,7)-X.hash(b.x,b.y,7)).slice(0,info.bays||1))bays.set(keyOf(e.x,e.y,e.dx,e.dy),c);}
  // La comisaría (la del mapa) también lleva letrero en la azotea y dos portones con patrulla.
  for(const [id] of lotCells){if(!X.lots[id].station)continue;const c={id,type:'comisaria',name:'Comisaría',bay:[]};civics.push(c);
   for(const e of bayEdges(id).sort((a,b)=>X.hash(a.x,a.y,7)-X.hash(b.x,b.y,7)).slice(0,2))bays.set(keyOf(e.x,e.y,e.dx,e.dy),c);
   stationInfo={floors:X.lots[id].floors,cells:lotCells.get(id).map(([x,y])=>[x*X.S,y*X.S,(x+1)*X.S,(y+1)*X.S])};}
  // El tramo de fachada más largo de cada edificio público: ahí va su nombre (en la azotea; el cine, en marquesina).
  for(const c of civics){const runs=new Map();for(const e of lotFront.get(c.id)){const k=`${e.dx},${e.dy},${e.dx?e.x:e.y}`;(runs.get(k)||runs.set(k,[]).get(k)).push(e);}
   let best=[];for(const list of runs.values()){list.sort((a,b)=>a.dx?a.y-b.y:a.x-b.x);let run=[list[0]];for(let i=1;i<list.length;i++){const a=list[i-1],b=list[i];if((a.dx?b.y-a.y:b.x-a.x)===1)run.push(b);else{if(run.length>best.length)best=run;run=[b];}}if(run.length>best.length)best=run;}
   c.run=best;if(CIVIC[c.type].marquee)blankOut(best,X.FLOOR,X.FLOOR+1.6);}
  adPlan=X.barrio||LOWPOLY.on?[]:planFacadeAds();// (van en la azotea: la fachada conserva sus ventanas; con LOWPOLY, sin publicidad)
  // Puertas: las del mapa y, en cada lote que no tenga, una hacia la calle (y otra lejos de la primera si tiene mucho
  // frente). Así se puede entrar a todos los edificios; el motor 2D se calibra aparte.
  const doorSet=new Set(),fronts_=new Map(),leaves=[],ekey=e=>`${e.x},${e.y},${e.dx},${e.dy}`;
  for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){if(!isH(x,y))continue;for(const [dx,dy] of X.DIRS){const nk=X.at(x+dx,y+dy);if(!X.OPEN.has(nk)||isH(x+dx,y+dy)||bays.has(keyOf(x,y,dx,dy)))continue;
   const id=X.lotOf[y*X.W+x];(fronts_.get(id)||fronts_.set(id,[]).get(id)).push({x,y,dx,dy,street:nk===X.K.street||nk===X.K.avenue||nk===X.K.plaza,engine:X.kind[y*X.W+x]===X.K.door,r:X.hash(x*5+dx,y*7+dy,X.map.seed+71)});}}
  for(const list of fronts_.values()){const chosen=list.filter(e=>e.engine),want=list.length>=6?2:1;
   const rest=list.filter(e=>!e.engine).sort((a,b)=>(b.street-a.street)||(a.r-b.r));
   while(chosen.length<want&&rest.length){const far=chosen.length?rest.reduce((m,e)=>{const d=Math.min(...chosen.map(c=>Math.abs(c.x-e.x)+Math.abs(c.y-e.y)));return d>m.d?{e,d}:m;},{e:null,d:-1}).e:rest[0];
    if(!far||chosen.length&&Math.min(...chosen.map(c=>Math.abs(c.x-far.x)+Math.abs(c.y-far.y)))<3)break;chosen.push(far);rest.splice(rest.indexOf(far),1);}
   for(const e of chosen)doorSet.add(ekey(e));}
  X.WORLD_TIMES.lap('nombres');
  // ---------- Nombres de los edificios ----------
  // Cada edificio tiene el suyo, sin repetirse en la ciudad (con su propio azar: no cambia nada más). Va en una placa
  // sobre cada puerta y en la barra de lugar al entrar. Los públicos, objetivos y la comisaría usan el que ya tienen.
  {const nr=X.rng(X.map.seed*991+5),pool=[...X.BUILDING_NAMES],used=new Set();for(let i=pool.length-1;i>0;i--){const j=Math.floor(nr()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}let k=0;
   for(const id of [...lotCells.keys()].sort((a,b)=>a-b)){const L=X.lots[id];
    if(L.civicName)L.bname=L.civicName;else if(L.site)L.bname=L.site.name;else if(L.station)L.bname='Comisaría';
    else{const kinds=L.floors>=6?['Torre','Edificio']:L.floors>=4?['Edificio','Torre','Residencias']:['Edificio','Residencias','Casa'],first=Math.floor(nr()*kinds.length);
     // Sin repetir: si el nombre ya está, el siguiente de la lista (y si se acaba, con otro prefijo).
     let name=null;for(let t=0;t<pool.length*kinds.length&&!name;t++){const n=`${kinds[(first+Math.floor(t/pool.length))%kinds.length]} ${pool[(k+t)%pool.length]}`;if(!used.has(n))name=n;}
     k++;L.bname=name||`Edificio ${id}`;}used.add(L.bname);}}
  const plaques=[];
  X.WORLD_TIMES.lap('ascensores');
  // ---------- Ascensores: uno por edificio de dos pisos o más ----------
  // Una cabina de 1,7 m por piso, apiladas en una esquina de una casilla del lote (lejos de las puertas), con la puerta
  // hacia el centro de la casilla. No cortan los pisos ni cambian las fachadas. Se usa con E (subir) y Q (bajar).
  elevators=[];
  for(const [id,cells] of lotCells){const L=X.lots[id];if(L.floors<2)continue;let best=null;
   for(const [x,y] of cells){const doorSides=X.DIRS.filter(([dx,dy])=>doorSet.has(keyOf(x,y,dx,dy))||bays.has(keyOf(x,y,dx,dy)));
    const outside=X.DIRS.filter(([dx,dy])=>!isH(x+dx,y+dy)).length;
    for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){if(doorSides.some(([dx,dy])=>dx===sx||dy===sy))continue;
     const score=outside*2+X.hash(x*5+sx,y*5+sy,X.map.seed+89);if(!best||score<best.score)best={x,y,sx,sy,score};}}
   if(!best)continue;const cx=(best.x+.5)*X.S+best.sx*(X.S/2-.95),cz=(best.y+.5)*X.S+best.sy*(X.S/2-.95);
   elevators.push({lot:id,cx,cz,fx:-best.sx,fz:0,sx:best.sx,sy:best.sy,cell:best.y*X.W+best.x,floors:L.floors,open:new Float32Array(L.floors)});}
  for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){if(!isH(x,y))continue;
   const L=lotAt(x,y),st=STYLES[L.style],cx=(x+.5)*X.S,cz=(y+.5)*X.S,tint=L.paint?{c:L.paint,on:X.PAINT_ON[L.style]}:null;
   // Un piso por nivel (el de arriba hace de cielo raso del de abajo) y, bajo el techo, el cielo raso del último.
   const fs=X.S/4; // las piezas de piso y techo miden 4×4 m: se estiran a la casilla
   for(let f=0;f<L.floors;f++)items.push({piece:'Floor_4x4',x:cx,y:f?f*X.FLOOR:.02,z:cz,sx:fs,sz:fs});
   items.push({piece:'Floor_4x4',x:cx,y:L.h-.03,z:cz,sx:fs,sz:fs},{piece:'Roof_4x4',x:cx,y:L.h+.2,z:cz,sx:fs,sz:fs});
   for(const [dx,dy] of X.DIRS){const nx=x+dx,ny=y+dy,nk=X.at(nx,ny),O=isH(nx,ny)?lotAt(nx,ny):null;
    if(O&&X.owner[ny*X.W+nx]===X.owner[y*X.W+x]){
     // Entre dos lotes: muro interior en los pisos que comparten (lo pone uno solo de los dos), y pared para los choques.
     const a=X.lotOf[y*X.W+x],b=X.lotOf[ny*X.W+nx];
     if(a<b){for(let f=0;f<Math.min(L.floors,O.floors);f++)row([['Brick_InteriorWall_3',2]],x,y,dx,dy,f*X.FLOOR,()=>({}),.2);wallRect(x,y,dx,dy,-HALF,HALF);}
     // Escalón entre lotes de la misma manzana: muro ciego del alto, mirando al bajo, y su cornisa.
     if(O.h<L.h){for(let f=O.floors;f<L.floors;f++)row([st.plain],x,y,dx,dy,f*X.FLOOR,()=>({tint}),0,[st.plain2,2]);row([[st.cornice,2]],x,y,dx,dy,L.h,()=>({tint}));}
     continue;}
    if(O){ // dos edificios pegados de manzanas distintas: una pared entera, la pone el más alto
     if(O.h>L.h||(O.h===L.h&&ny*X.W+nx<y*X.W+x))continue;
     for(let f=0;f<L.floors;f++)row([st.plain],x,y,dx,dy,f*X.FLOOR,()=>({tint}),0,[st.plain2,2]);wallRect(x,y,dx,dy,-HALF,HALF);continue;}
    // Fachada hacia afuera.
    const toStreet=nk===X.K.street||nk===X.K.avenue||nk===X.K.plaza,door=doorSet.has(`${x},${y},${dx},${dy}`);
    const shop=toStreet&&X.hash(x,y,X.map.seed+63)<.6?st.ground[0]:st.ground[1];
    // De noche se enciende un piso entero de un lote (los locales de abajo, casi siempre).
    const lit=(c,i,f)=>X.hash(X.lotOf[y*X.W+x]*7+f,f*3+1,X.map.seed+67)<(f?.5:.8)?0:-1;
    const bay=bays.get(keyOf(x,y,dx,dy));
    if(bay){ // portón abierto: dos columnas en las puntas, sin pared; el vehículo y el letrero los pone civic3d
     const mx=(x+.5+dx*.5)*X.S,mz=(y+.5+dy*.5)*X.S,tx=dy,tz=-dx;for(const s of [-1,1])items.push({piece:st.column,x:mx+tx*s*(HALF-.05),y:0,z:mz+tz*s*(HALF-.05),tint});
     doorFronts.push({x:mx,z:mz,nx:dx,nz:dy,half:HALF});
     wallRect(x,y,dx,dy,-HALF,HALF,2.5);const kindV=CIVIC[bay.type].bay;bay.bay.push({kind:kindV,x:mx,z:mz,ry:Math.atan2(dx,dy),len:kindV==='camion'?6.4:kindV==='patrulla'?4.5:5.2});}
    else if(door){const n=Math.round(X.S/2),k=Math.floor(X.hash(x,y,X.map.seed+61)*n),side=-HALF+1+2*k;row([...Array(n)].map((_,j)=>j===k?[st.door,2]:shop),x,y,dx,dy,0,(c,i)=>({tint,lit:lit(c,i,0)}));
     // El hueco del marco mide 1 a 1,12 m: la pared de choque deja libre ±0,6 m (un poco más que el marco, para no trabarse en la puerta).
     wallRect(x,y,dx,dy,-HALF,side-.6);wallRect(x,y,dx,dy,side+.6,HALF);wallRect(x,y,dx,dy,side-.6,side+.6,2.5); // sobre la puerta (y en los pisos de arriba) es pared
     const tx=dy,tz=-dx,mx=(x+.5+dx*.5)*X.S,mz=(y+.5+dy*.5)*X.S;
     doorFronts.push({x:mx+tx*side,z:mz+tz*side,nx:dx,nz:dy,half:1});
     plaques.push({x:mx+tx*side+dx*.08,z:mz+tz*side+dy*.08,ry:Math.atan2(dx,dy),name:L.bname});
     leaves.push({piece:st.leaf,x:mx+tx*(side+.5)-dx*.12,y:0,z:mz+tz*(side+.5)-dy*.12,ry:Math.atan2(dx,dy),cx:mx+tx*side,cz:mz+tz*side});}
    else{row([shop],x,y,dx,dy,0,(c,i)=>({tint,lit:lit(c,i,0)}));wallRect(x,y,dx,dy,-HALF,HALF);}
    const up=st.upper[L.upper],order=up.length>1&&(x+y)%2?[...up].reverse():up;
    for(let f=1;f<L.floors;f++){const bl=blank.has(`${x},${y},${dx},${dy},${f}`);row(bl?[st.plain]:order,x,y,dx,dy,f*X.FLOOR,(c,i)=>({tint,lit:lit(c,i,f)}),0,bl?[st.plain2,2]:[st.single,2]);}
    row([[st.cornice,2]],x,y,dx,dy,L.h,()=>({tint}));
   }
   // Esquinas hacia afuera: una columna por piso.
   for(const [ex,ey] of [[-1,-1],[1,-1],[-1,1],[1,1]]){if(isH(x+ex,y)||isH(x,y+ey))continue;
    for(let f=0;f<L.floors;f++)items.push({piece:st.column,x:(x+.5+ex*.5)*X.S,y:f*X.FLOOR,z:(y+.5+ey*.5)*X.S,tint});}
  }
  // Las cabinas: paredes de metal, techo con luz y botonera (cajas con instancias), y las puertas corredizas aparte
  // (se abren cuando el jugador está cerca, en ese piso). Para los choques, sus paredes con el hueco de la puerta.
  const cab=[],cabLight=[],E=.85,T=.07,DOOR=.5;
  for(const e of elevators){const ax=Math.abs(e.fx)>0;
   // (la cabina del catálogo de objetos, la misma que la de los edificios con plano: su frente, +z, mira a fx,fz)
   for(let f=0;f<e.floors;f++){const y0=f*X.FLOOR+.02;for(const q of placeParts(OBJETOS.ascensor.piezas(),{x:e.cx,y:y0,z:e.cz,ry:Math.atan2(e.fx,e.fz||0)}))(q.luz?cabLight:cab).push(q);}
   // Choques (todos los pisos): espalda, costados y el frente menos el vano.
   const r=(x0,z0,x1,z1)=>{for(let cy=Math.floor(Math.min(z0,z1)/X.S);cy<=Math.floor(Math.max(z0,z1)/X.S);cy++)for(let cx=Math.floor(Math.min(x0,x1)/X.S);cx<=Math.floor(Math.max(x0,x1)/X.S);cx++)addWall(cx,cy,x0,z0,x1,z1);};
   const bx=e.cx-e.fx*E,fxp=e.cx+e.fx*E;r(bx-.05,e.cz-E,bx+.05,e.cz+E);r(e.cx-E,e.cz-E-.05,e.cx+E,e.cz-E+.05);r(e.cx-E,e.cz+E-.05,e.cx+E,e.cz+E+.05);
   r(fxp-.05,e.cz-E,fxp+.05,e.cz-DOOR);r(fxp-.05,e.cz+DOOR,fxp+.05,e.cz+E);}
  if(cab.length){const sm=new THREE.MeshStandardMaterial({roughness:.45,metalness:.12});X.own.push(sm);X.instanced(X.group,X.base(new THREE.BoxGeometry(1,1,1)),sm,cab);
   // La luz del techo de la cabina: siempre encendida (adentro no llega el sol).
   const lm=new THREE.MeshStandardMaterial({color:'#fff8e8',emissive:'#fff1d6',emissiveIntensity:1.1});X.own.push(lm);X.instanced(X.group,X.base(new THREE.BoxGeometry(1,1,1)),lm,cabLight,{cast:false});}
  // Puertas corredizas: dos hojas por cabina y piso; se mueven hacia los costados al abrir.
  let doorMesh=null;const doorList=[];for(const e of elevators)for(let f=0;f<e.floors;f++)for(const s2 of [-1,1])doorList.push({e,f,s2});
  if(doorList.length){const dm=new THREE.MeshStandardMaterial({color:'#c3c9cd',roughness:.3,metalness:.2});X.own.push(dm);doorMesh=new THREE.InstancedMesh(X.base(new THREE.BoxGeometry(1,1,1)),dm,doorList.length);doorMesh.frustumCulled=false;doorMesh.castShadow=true;X.group.add(doorMesh);}
  const o3=new THREE.Object3D();
  setElevatorDoors=()=>{if(!doorMesh)return;doorList.forEach((d,i)=>{const a=d.e.open[d.f];o3.position.set(d.e.cx+d.e.fx*(E+.02),d.f*X.FLOOR+.02,d.e.cz+d.s2*(DOOR/2+a*DOOR*.9));o3.scale.set(.04,2.2,DOOR);o3.updateMatrix();doorMesh.setMatrixAt(i,o3.matrix);});doorMesh.instanceMatrix.needsUpdate=true;};
  setElevatorDoors();
  X.WORLD_TIMES.lap('cuartos');
  // ---------- Cuartos y muebles ----------
  // Pisos de arriba: cada casilla del lote es un cuarto; entre cuartos, tabique de revoque con un vano de 2 m (y su
  // dintel) donde hace falta para llegar a todos desde el ascensor (y alguno más), o cerrado. El cuarto del ascensor es
  // la sala; los demás, dormitorios y cocina; un lote de una casilla, un estudio. La planta baja es un local abierto.
  // Los muebles van contra las paredes (sin tapar vanos, puertas ni el ascensor) y los grandes no se atraviesan. Se
  // dibujan sólo en los edificios cerca de la cámara (updateInteriors); los choques quedan siempre.
  if(X.furniture){const FK=.52,hz=HALF,elevOf=new Map(elevators.map(e=>[e.lot,e]));
   const block=(cx,cy,x0,z0,x1,z1,y0,y1)=>addWall(cx,cy,x0,z0,x1,z1,y0,y1);
   for(const [id,cells] of lotCells){const L=X.lots[id];if(!L.floors)continue;const set=new Set(cells.map(([x,y])=>y*X.W+x)),E=elevOf.get(id);
    // Vanos entre cuartos: árbol desde la casilla del ascensor (o la primera) y, a veces, uno más.
    const start=E?E.cell:cells[0][1]*X.W+cells[0][0],open_=new Set(),seen=new Set([start]),q=[start],order=[start];
    for(let h=0;h<q.length;h++){const c=q[h],x=c%X.W,y=(c-x)/X.W;for(const [dx,dy] of X.DIRS){const n=(y+dy)*X.W+x+dx;if(!set.has(n)||seen.has(n))continue;seen.add(n);q.push(n);order.push(n);open_.add(Math.min(c,n)+':'+Math.max(c,n));}}
    // Todos los tabiques entre cuartos llevan su vano de puerta (con marco): se entra a cada cuarto desde los vecinos.
    for(const c of set){const x=c%X.W,y=(c-x)/X.W;for(const [dx,dy] of [[1,0],[0,1]]){const n=(y+dy)*X.W+x+dx;if(set.has(n))open_.add(c+':'+n);}}
    const types=new Map();order.forEach((c,i)=>types.set(c,cells.length===1?'estudio':c===start&&E?'sala':['dormitorio','cocina','dormitorio','sala','dormitorio','cocina'][(i-(E?1:0))%6]));
    const items_=[],beds_=[],seats_=[],sleeps_=[],who=L.station?'police':L.civic==='hospital'?'doctor':'civil';let lotDesk=false;const deskFloor=L.floors-1;lotFurniture.set(id,{id,who,floors:L.floors,cells:cells.map(([x,y])=>[x*X.S,y*X.S,(x+1)*X.S,(y+1)*X.S]),items:items_,beds:beds_,seats:seats_,sleeps:sleeps_,x:cells.reduce((a,c)=>a+(c[0]+.5)*X.S,0)/cells.length,z:cells.reduce((a,c)=>a+(c[1]+.5)*X.S,0)/cells.length,r:Math.sqrt(cells.length)*X.S});
    for(const c of set){const x=c%X.W,y=(c-x)/X.W,cx=(x+.5)*X.S,cz=(y+.5)*X.S;
     // Tabiques hacia los vecinos del mismo lote (de este lado, una sola vez por par), en los pisos de arriba.
     for(const [dx,dy] of [[1,0],[0,1]]){const n=(y+dy)*X.W+x+dx;if(!set.has(n))continue;const isOpen=open_.has(c+':'+n);
      for(let f=1;f<L.floors;f++){const yb=f*X.FLOOR;row(isOpen?[['Brick_InteriorWall_3',2],['__',2],['Brick_InteriorWall_3',2]]:[['Brick_InteriorWall_3',2]],x,y,dx,dy,yb,()=>({}),.2);
       if(isOpen){row([['__',2],['Brick_InteriorWall_1',2],['__',2]],x,y,dx,dy,yb+2.05,()=>({}),.2);
        // Marco de madera alrededor del vano: dos jambas y el cabezal.
        const bx2=cx+dx*hz,bz2=cz+dy*hz,tx2=dy,tz2=-dx;for(const s3 of [-1,1])doorFrames.push({x:bx2+tx2*s3*1.02,y:yb,z:bz2+tz2*s3*1.02,sx:Math.abs(dx)?.3:.1,sy:2.08,sz:Math.abs(dx)?.1:.3});
        doorFrames.push({x:bx2,y:yb+2.0,z:bz2,sx:Math.abs(dx)?.3:2.14,sy:.1,sz:Math.abs(dx)?2.14:.3});}
       const bx=cx+dx*hz,bz=cz+dy*hz,tx=dy,tz=-dx,seg_=(a,b2)=>block(x,y,Math.min(bx+tx*a,bx+tx*b2)-Math.abs(dx)*.12,Math.min(bz+tz*a,bz+tz*b2)-Math.abs(dy)*.12,Math.max(bx+tx*a,bx+tx*b2)+Math.abs(dx)*.12,Math.max(bz+tz*a,bz+tz*b2)+Math.abs(dy)*.12,yb-.05,yb+X.FLOOR-.05);
       if(isOpen){seg_(-hz,-1);seg_(1,hz);}else seg_(-hz,hz);}}
     // Muebles de cada piso. Zonas que se dejan libres: la cabina del ascensor y 1,3 m frente a su puerta, 1,1 m frente a
     // cada vano entre cuartos, la puerta de calle y los portones. Cada mueble se mide entero (ancho y fondo) y no
     // puede pisar esas zonas, salirse del cuarto ni pisar otro mueble.
     for(let f=0;f<L.floors;f++){const yb=f*X.FLOOR+.06,atDoor=X.DIRS.some(([dx,dy])=>doorSet.has(keyOf(x,y,dx,dy))),
       type=L.station?(f===0&&atDoor?'recepcion':'oficina'):L.civic==='hospital'?(f===0?(atDoor?'recepcion':'hospital'):'hospital'):L.civic==='biblioteca'?'biblioteca':L.civic==='colegio'?(f===0&&atDoor?'recepcion':'aula'):L.civic?'oficina':f===0?'local':types.get(c);
      if(f===0&&(L.site||L.civic&&!['hospital','biblioteca','colegio'].includes(L.civic)))continue;
      const sideKind=(dx,dy)=>{const n=(y+dy)*X.W+x+dx;if(set.has(n))return f>0&&open_.has(Math.min(c,n)+':'+Math.max(c,n))?'vano':f>0?'pared':'abierto';
       if(f===0&&bays.has(keyOf(x,y,dx,dy)))return 'porton';if(f===0&&doorSet.has(keyOf(x,y,dx,dy)))return 'puerta';return 'muro';};
      const R=(ax,az,bx2,bz2)=>[Math.min(ax,bx2),Math.min(az,bz2),Math.max(ax,bx2),Math.max(az,bz2)],ko=[],placed=[];
      const edgeRect=(dx,dy,t0,t1,depth)=>{const tx=dy,tz=-dx,ex=cx+dx*hz,ez=cz+dy*hz;return R(ex+tx*t0,ez+tz*t0,ex+tx*t1-dx*depth,ez+tz*t1-dy*depth);};
      if(E&&E.cell===c){const e2=.95;ko.push(R(E.cx-e2,E.cz-e2,E.cx+e2,E.cz+e2),R(E.cx+E.fx*.85,E.cz-.85,E.cx+E.fx*2.2,E.cz+.85));}
      for(const [dx,dy] of X.DIRS){const sk=sideKind(dx,dy);if(sk==='vano')ko.push(edgeRect(dx,dy,-1.15,1.15,1.15));
       if(sk==='puerta'){const k3=Math.floor(X.hash(x,y,X.map.seed+61)*Math.round(X.S/2)),t=-hz+1+2*k3;ko.push(edgeRect(dx,dy,t-.85,t+.85,1.5));}if(sk==='porton')ko.push(edgeRect(dx,dy,-hz,hz,3.2));}
      const hit=(r2,list)=>list.some(o=>r2[0]<o[2]&&r2[2]>o[0]&&r2[1]<o[3]&&r2[3]>o[1]);
      const inside=r2=>r2[0]>=cx-hz+.15&&r2[2]<=cx+hz-.15&&r2[1]>=cz-hz+.15&&r2[3]<=cz+hz-.15;
      const SC=n=>X.furniture[n]?.scale||FK;
      const sizeOf=n=>n==='bed'?[1.6,2.15]:(m=>m?[(m.box.max.x-m.box.min.x)*SC(n),(m.box.max.z-m.box.min.z)*SC(n)]:[.6,.6])(X.furniture[n]);
      const fits=(px,pz,ry,w2,d2)=>{const t=Math.abs(Math.sin(ry))>.5,r2=R(px-(t?d2:w2)/2,pz-(t?w2:d2)/2,px+(t?d2:w2)/2,pz+(t?w2:d2)/2);return inside(r2)&&!hit(r2,ko)&&!hit(r2,placed)?r2:null;};
      // Pone un mueble con el centro de su caja en (px,pz): los modelos no siempre traen el origen al centro.
      const put=(name,px,pz,ry,blockIt=true,yo=0,r2=null)=>{const m=X.furniture[name];if(!m)return;const sc=SC(name),b=m.box,ox=(b.max.x+b.min.x)/2*sc,oz=(b.max.z+b.min.z)/2*sc,c2=Math.cos(ry),s2=Math.sin(ry);
       items_.push({name,x:px-(ox*c2+oz*s2),y:yb+yo,z:pz-(-ox*s2+oz*c2),ry,s:sc,f});if(r2)placed.push(r2);
       // Toda silla es un asiento para la gente del edificio (indoor3d.js): mira hacia donde mira la silla.
       if(/Chair/.test(name))seats_.push({x:px,y:yb,z:pz,yaw:ry,f,lot:id,who,lift:liftFor((b.max.y-b.min.y)*sc),ap:-.55,by:null});if(!blockIt)return;
       const [w2,d2]=sizeOf(name),t=Math.abs(s2)>.5;block(x,y,px-(t?d2:w2)/2,pz-(t?w2:d2)/2,px+(t?d2:w2)/2,pz+(t?w2:d2)/2,yb,yb+(b.max.y-b.min.y)*sc);};
      // Un lugar contra la pared (lado dx,dy; tercio o=-1,0,1) donde entre el mueble entero.
      const slotFor=(n,os,sides)=>{const [w2,d2]=sizeOf(n);for(const o of os)for(const [dx,dy] of sides){const sk=sideKind(dx,dy);if(sk==='abierto')continue;
        const tx=dy,tz=-dx,px=cx+dx*(hz-.25-d2/2)+tx*o*1.9,pz=cz+dy*(hz-.25-d2/2)+tz*o*1.9,ry=Math.atan2(-dx,-dy),r2=fits(px,pz,ry,w2,d2);if(r2)return {px,pz,ry,dx,dy,o,r2};}return null;};
      const place=(n,os,sides,blockIt=true)=>{const sl=slotFor(n,os,sides);if(sl)put(n,sl.px,sl.pz,sl.ry,blockIt,0,sl.r2);return sl;};
      const sidesR=[...X.DIRS].sort((a,b2)=>X.hash(c+a[0]*7,f+a[1]*5,61)-X.hash(c+b2[0]*7,f+b2[1]*5,61));
      const ceil=n=>put(n,cx+(E&&E.cell===c?-E.sx*1.2:0),cz+(E&&E.cell===c?-E.sy*1.2:0),0,false,X.FLOOR-.2);
      // Mesa con sillas (y alfombra) en el primer lugar libre de 2,8 m cerca del centro.
      const tableSet=chairs=>{for(const [ox,oz] of [[0,0],...(E&&E.cell===c?[[-E.sx*1.3,-E.sy*1.3]]:[]),[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){const tx2=cx+ox,tz2=cz+oz,r2=R(tx2-1.35,tz2-1.35,tx2+1.35,tz2+1.35);
        if(!inside(r2)||hit(r2,ko)||hit(r2,placed))continue;put('Carpet_Round',tx2,tz2,0,false,.01);put('Table_RoundSmall',tx2,tz2,0,true,0,r2);
        [[1,0],[-1,0],[0,1],[0,-1]].slice(0,chairs).forEach(([ax,az],i)=>put(i%2?'Chair_1':'Chair_3',tx2+ax*.85,tz2+az*.85,Math.atan2(-ax,-az),false));return true;}return false;};
      // La cama (armada con cajas): cabecera contra la pared.
      const bed=()=>{const sl=slotFor('bed',[0,-1,1],sidesR);if(!sl)return null;placed.push(sl.r2);const fx=-sl.dx,fz=-sl.dy,bx=sl.px,bz=sl.pz,ry=sl.ry,col=['#c2412d','#3d6f8f','#7b4e7e','#4f7d5a','#d9a23a'][Math.floor(X.hash(c,f,13)*5)];
       beds_.push({x:bx,y:yb+.15,z:bz,sx:1.55,sy:.3,sz:2.05,ry,color:'#7a5a3a',f},{x:bx,y:yb+.45,z:bz,sx:1.5,sy:.18,sz:1.95,ry,color:col,f},{x:bx-fx*.75,y:yb+.6,z:bz-fz*.75,sx:1.3,sy:.12,sz:.38,ry,color:'#f3efe8',f},{x:bx-fx*1.02,y:yb+.6,z:bz-fz*1.02,sx:1.6,sy:1.2,sz:.08,ry,color:'#6b4e36',f});
       block(x,y,...sl.r2,yb,yb+1);const tx=sl.dy,tz=-sl.dx;
       // Para dormir (indoor3d.js): pies hacia el cuarto, costados a 1,1 m del centro.
       sleeps_.push({x:bx,z:bz,top:yb+.54,yaw:Math.atan2(fx,fz),f,by:null,sides:[{x:bx+tx*1.1,z:bz+tz*1.1},{x:bx-tx*1.1,z:bz-tz*1.1}]});for(const s2 of [-1,1]){const px=bx-fx*.75+tx*s2*1.25,pz=bz-fz*.75+tz*s2*1.25,r2=fits(px,pz,ry,.5,.5);if(r2)put(s2<0?'NightStand_1':'NightStand_2',px,pz,ry,true,0,r2);}return sl;};
      // Con el paquete de oficina: escritorio con silla de oficina, mesa de reuniones con sillas, bibliotecas, armarios,
      // sofás de espera y las camas blancas del hospital.
      // Puesto de trabajo (escritorio con silla): un monitor sobre el escritorio mirando a la silla. (fx,fz): dirección
      // del escritorio a la silla.
      const workplace=(dx2,dz2,fx,fz,sx2,sz2)=>{const m=X.furniture.Desk;if(!m)return;const top=yb+m.box.max.y*SC('Desk'),ry=Math.atan2(fx,fz),bx=dx2-fx*.12,bz=dz2-fz*.12;
       beds_.push({x:bx,y:top+.01,z:bz,sx:.24,sy:.02,sz:.16,ry,color:'#2a2d30',f},{x:bx-fx*.02,y:top+.08,z:bz-fz*.02,sx:.05,sy:.14,sz:.04,ry,color:'#2a2d30',f},
        {x:bx,y:top+.32,z:bz,sx:.58,sy:.36,sz:.04,ry,color:'#1c1f22',f},{x:bx+fx*.022,y:top+.32,z:bz+fz*.022,sx:.53,sy:.31,sz:.005,ry,color:'#3d78a8',f});
       lotDesk=true;};
      const OF=!!X.furniture.Desk,deskSet=()=>{const sl=slotFor('Desk',[-1,1,0],sidesR);if(!sl)return false;put('Desk',sl.px,sl.pz,sl.ry,true,0,sl.r2);const fx=-sl.dx,fz=-sl.dy,px=sl.px+fx*.85,pz=sl.pz+fz*.85,r2=fits(px,pz,sl.ry,.65,.65);if(r2){put('OfficeChair',px,pz,sl.ry+Math.PI,false,0,r2);workplace(sl.px,sl.pz,fx,fz,px,pz);}return true;};
      const meeting=()=>{for(const [ox,oz] of [[0,0],...(E&&E.cell===c?[[-E.sx*1.3,-E.sy*1.3]]:[]),[1,0],[-1,0],[0,1],[0,-1]]){const ry=X.hash(c,f,3)<.5?0:Math.PI/2,px=cx+ox,pz=cz+oz,[tw,td]=sizeOf('Table'),t=Math.abs(Math.sin(ry))>.5;
        const r2=R(px-(t?td:tw)/2-.7,pz-(t?tw:td)/2-.7,px+(t?td:tw)/2+.7,pz+(t?tw:td)/2+.7);if(!inside(r2)||hit(r2,ko)||hit(r2,placed))continue;put('Table',px,pz,ry,true,0,r2);
        const ax=t?[0,1]:[1,0],al=t?[1,0]:[0,1];for(const sgn of [-1,1])for(const k3 of [-.75,0,.75])put('Chair',px+ax[0]*sgn*.95+al[0]*k3,pz+ax[1]*sgn*.95+al[1]*k3,Math.atan2(-ax[0]*sgn,-ax[1]*sgn),false);return true;}return false;};
      // Por la trama (el ladrón del dron trabaja en una computadora), todo edificio tiene al menos un escritorio con
      // computador: si nada lo puso antes, va en el primer cuarto de su último piso donde quepa.
      if(OF&&!lotDesk&&f===deskFloor)deskSet();
      if(OF&&(type==='recepcion'||type==='oficina'||type==='hospital'||type==='biblioteca'||type==='aula')){
       if(type==='recepcion'){for(const [ox,oz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){const ry=sidesR[0][0]?Math.PI/2:0,r2=fits(cx+ox,cz+oz,ry,...sizeOf('Desk'));if(r2){put('Desk',cx+ox,cz+oz,ry,true,0,r2);put('OfficeChair',cx+ox-Math.sin(ry)*.8,cz+oz-Math.cos(ry)*.8,ry,false);workplace(cx+ox,cz+oz,-Math.sin(ry),-Math.cos(ry),cx+ox-Math.sin(ry)*.8,cz+oz-Math.cos(ry)*.8);break;}}
        place('Sofa2',[0,-1,1],sidesR)||place('Sofa_individual',[-1,1],sidesR);place('Sofa_individual',[-1,1],sidesR);place('Bookcase',[-1,1],sidesR);place('Houseplant_6',[1,-1],sidesR,false);ceil('Light_Ceiling3');}
       else if(type==='oficina'){deskSet();deskSet();meeting()||deskSet();place('Bookcase_Books',[-1,1,0],sidesR);place('ShortCloset',[-1,1,0],sidesR);place('Houseplant_8',[1,-1],sidesR,false);ceil('Light_Ceiling1');}
       else if(type==='hospital'){let n2=0;for(let k3=0;k3<4;k3++){const sl=slotFor('HospitalBed',[-1,1,0],sidesR);if(!sl)break;put('HospitalBed',sl.px,sl.pz,sl.ry,true,0,sl.r2);n2++;
         const tx=sl.dy,tz=-sl.dx,np=[sl.px+tx*1.05+sl.dx*.7,sl.pz+tz*1.05+sl.dy*.7],r2=fits(np[0],np[1],sl.ry,.6,.5);if(r2)put('NightStand',np[0],np[1],sl.ry,true,0,r2);}
        place('ShortCloset',[-1,1,0],sidesR);place('Houseplant_1',[1,-1],sidesR,false);ceil('Light_Ceiling1');}
       else if(type==='biblioteca'){for(let k3=0;k3<6;k3++)if(!place('Bookcase_Books',[-1,1,0],sidesR))break;meeting();place('Houseplant_8',[1,-1],sidesR,false);ceil('Light_Ceiling3');}
       else{// aula: escritorio del profesor contra una pared y pupitres (escritorio + silla) en dos filas mirando hacia él
        const front=slotFor('Desk',[0],sidesR);if(front){put('Desk',front.px,front.pz,front.ry,true,0,front.r2);const fx=-front.dx,fz=-front.dy,tx=front.dy,tz=-front.dx;
         for(const row3 of [2.1,3.6])for(const col of [-1.25,1.25]){const px=front.px+fx*row3+tx*col,pz=front.pz+fz*row3+tz*col,r2=fits(px,pz,front.ry,...sizeOf('Desk'));if(!r2)continue;put('Desk',px,pz,front.ry+Math.PI,true,0,r2);
          const cp=[px+fx*.7,pz+fz*.7],r3=fits(cp[0],cp[1],front.ry,.55,.55);if(r3){put('Chair',cp[0],cp[1],front.ry+Math.PI,false,0,r3);workplace(px,pz,fx,fz,cp[0],cp[1]);}}}
        place('Bookcase_Books',[-1,1],sidesR);ceil('Light_Ceiling1');}}
      // Comisaría: recepción abajo (mostrador, sillas de espera, archivos) y oficinas arriba (escritorios con silla,
      // mesa de reuniones, archivos). Nada de camas.
      else if(type==='recepcion'||type==='oficina'||type==='hospital'||type==='biblioteca'||type==='aula'){
       const desk=(n,chairN)=>{const sl=slotFor(n,[-1,1,0],sidesR);if(!sl)return;put(n,sl.px,sl.pz,sl.ry,true,0,sl.r2);const fx=-sl.dx,fz=-sl.dy,px=sl.px+fx*.85,pz=sl.pz+fz*.85;
        const r2=fits(px,pz,sl.ry,.6,.6);if(r2)put(chairN,px,pz,sl.ry+Math.PI,false,0,r2);};
       if(type==='recepcion'){for(const [ox,oz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){const ry=sidesR[0][0]?Math.PI/2:0,r2=fits(cx+ox,cz+oz,ry,...sizeOf('Drawer_2'));if(r2){put('Drawer_2',cx+ox,cz+oz,ry,true,0,r2);break;}}
        const row2=slotFor('Couch_Small2',[-1,1,0],sidesR);if(row2){const tx=row2.dy,tz=-row2.dx;placed.push(row2.r2);for(const s2 of [-.6,0,.6])put('Chair_1',row2.px+tx*s2,row2.pz+tz*s2,row2.ry,false);}
        place('Shelf_2',[-1,1,0],sidesR);place('Houseplant_6',[1,-1],sidesR,false);place('Houseplant_8',[1,-1,0],sidesR,false);ceil('Light_Ceiling3');}
       else{desk('Drawer_1','Chair_3');desk('Drawer_1','Chair_1');tableSet(4);place('Shelf_2',[-1,1,0],sidesR);place('Houseplant_1',[1,-1],sidesR,false);ceil('Light_Ceiling1');}}
      else if(type==='local'){for(const n of ['Shelf_2','Shelf_2','Shelf_1','Shelf_2'])place(n,[-1,1,0],sidesR);
       for(const [ox,oz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){const r2=fits(cx+ox,cz+oz,sidesR[0][0]?Math.PI/2:0,...sizeOf('Drawer_2'));if(r2){put('Drawer_2',cx+ox,cz+oz,sidesR[0][0]?Math.PI/2:0,true,0,r2);break;}}
       place('Houseplant_6',[1,-1],sidesR,false);ceil('Light_Ceiling3');}
      else if(type==='sala'){place('Couch_Medium2',[0],sidesR)||place('Couch_Small2',[-1,1,0],sidesR);place('Shelf_1',[-1,1],sidesR);place('Houseplant_8',[1,-1],sidesR,false);place('Light_Floor3',[-1,1],sidesR,false);tableSet(2);ceil('Light_Ceiling1');}
      else if(type==='cocina'||type==='estudio'){const sl=slotFor('Kitchen_Sink',[-1,1,0],sidesR);
       if(sl){const tx=sl.dy,tz=-sl.dx;let off=-.87;for(const n of ['Kitchen_Fridge','Kitchen_Sink','Kitchen_2Drawers']){const m=X.furniture[n];if(!m)continue;const [kw,kd]=sizeOf(n),px=sl.px+tx*(off+kw/2),pz=sl.pz+tz*(off+kw/2),r2=fits(px,pz,sl.ry,kw,kd);if(r2)put(n,px,pz,sl.ry,true,0,r2);off+=kw;}}
       place('Trashcan_Small1',[1,-1,0],sidesR,false);place('Houseplant_1',[1,-1],sidesR,false);
       if(type==='estudio')bed();tableSet(type==='cocina'?4:2);ceil('Light_Ceiling3');}
      else{const b=bed();place('Drawer_1',[0,-1,1],sidesR);place('Light_Floor1',[-1,1],sidesR,false);place('Houseplant_7',[1,-1],sidesR,false);
       const r2=fits(cx,cz,b?b.ry:0,...sizeOf('Carpet_1'));if(r2)put('Carpet_1',cx,cz,b?b.ry:0,false,.01);ceil('Light_Ceiling1');}
     }}}}
    if(doorFrames.length){const fm=new THREE.MeshStandardMaterial({color:'#8a6a4a',roughness:.8});X.own.push(fm);X.instanced(X.group,X.base(new THREE.BoxGeometry(1,1,1)),fm,doorFrames,{cast:false});}
    X.capa('edificios:estructura');lotPlaques=plaques;town=buildDowntown(X.downtown,items,leaves);X.group.add(town.group);town.debug={doorSet,lotOf:X.lotOf,lots:X.lots,civics,adPlan,elevators,walls,lotFurniture};
  // Lo de cada edificio público: letrero en su tramo de fachada más largo, cruz en la azotea del hospital, bandera del
  // colegio junto a su puerta; y sus puertas pasan a ser lugares que visita la gente.
  for(const c of civics){const L=X.lots[c.id],best=c.run;
   const e0=best[0],e1=best[best.length-1],mx=((e0.x+e1.x)/2+.5+e0.dx*.5)*X.S,mz=((e0.y+e1.y)/2+.5+e0.dy*.5)*X.S,w=Math.min(best.length*X.S-.8,9);
   // En la azotea, un poco detrás de la cornisa y parado sobre patas; el cine lo lleva en marquesina sobre la entrada.
   c.sign=CIVIC[c.type].marquee?{x:mx+e0.dx*.24,z:mz+e0.dy*.24,ry:Math.atan2(e0.dx,e0.dy),w}
    :{x:mx-e0.dx*.8,z:mz-e0.dy*.8,ry:Math.atan2(e0.dx,e0.dy),w:Math.min(w*1.15,11),roof:L.h};
   if(c.sign.roof)c.sign.y0=Math.max(L.h+1.35,clearance(c.sign.x,c.sign.z,e0.dy,-e0.dx,c.sign.w/2,e0.dx,e0.dy)+.6);
   if(c.type==='hospital'){const [ax,ay]=centerOf(c.id),cell=lotCells.get(c.id).reduce((m,p)=>Math.hypot(p[0]-ax,p[1]-ay)<Math.hypot(m[0]-ax,m[1]-ay)?p:m);c.roof={x:(cell[0]+.5)*X.S,y:L.h,z:(cell[1]+.5)*X.S};}
   const doors=[...doorSet].map(k=>k.split(',').map(Number)).filter(([x,y])=>X.lotOf[y*X.W+x]===c.id);
   for(const [x,y,dx,dy] of doors)civicFronts.push({x:(x+.5+dx*.9)*X.S,z:(y+.5+dy*.9)*X.S});
   // Las puertas de la comisaría: de ahí salen (y ahí vuelven) los policías que patrullan la calle.
   if(c.type==='comisaria'&&stationInfo)stationInfo.doors=doors.map(([x,y,dx,dy])=>({x:(x+.5+dx*.75)*X.S,z:(y+.5+dy*.75)*X.S}));
   if(CIVIC[c.type].flag&&doors.length){const [x,y,dx,dy]=doors[0];c.flag={x:(x+.5+dx*.7)*X.S+dy*1.8,z:(y+.5+dy*.7)*X.S-dx*1.8};}}
  X.capa('edificios:publicos');civ=buildCivic(civics,{vehicle:X.vehicle});X.group.add(civ.group);
  // Los vehículos estorban: su huella entra a los choques (en cada casilla que pisan).
  for(const [ax,az,bx,bz] of civ.blocks)for(let cy=Math.floor(az/X.S);cy<=Math.floor(bz/X.S);cy++)for(let cx=Math.floor(ax/X.S);cx<=Math.floor(bx/X.S);cx++)addWall(cx,cy,ax,az,bx,bz);
 }

  X.WORLD_TIMES.lap('veredas');
 // (el color de cada vidrio según sus paños —abierto, cerrado, con su marca—: de los edificios; lo usa también lo que la vista consulta)
 function pintarVidrios(gids){if(!town?.setVidrio)return;for(const g of gids){const ab=(vidrioDe.get(g)||[]).some(p=>!p.cerrada);town.setVidrio(g,ab?marcaVidrio.get(g)||'abierta':'cerrada');}}
 return {pintarVidrios,stoopsByCell,doorFronts,walls,planFacadeAds,clearance,vidrioDe,marcaVidrio,surfByCell,balconiesByCell,panios,lotFurniture,get lotPlaques(){return lotPlaques;},get stairsByLot(){return stairsByLot;},get adPlan(){return adPlan;},get town(){return town;},get duplexByLot(){return duplexByLot;},get elevators(){return elevators;},get setElevatorDoors(){return setElevatorDoors;},get civ(){return civ;},get civicFronts(){return civicFronts;},get stationInfo(){return stationInfo;},get mansardaArmada_(){return mansardaArmada_;},get cascarones_(){return cascarones_;},get fachadaArmada_(){return fachadaArmada_;}};}
