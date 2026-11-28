// LAS CASAS DE LA PLAYA Y LAS AFUERAS, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearCasas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearCasas(X){
 // ---------- Casas: cabañas en la playa y casas campestres en las afueras (con la semilla) ----------
 // Cada una se asienta donde el terreno es casi plano, lejos del borde y de las otras; la de playa mira al agua, la de
 // las afueras a la ciudad. No se atraviesan (walkable) y no les crecen árboles encima.
 // Con el plano: plazas, senderos, salidas, el globo y el parapente quedan libres (ni árboles, ni rocas, ni huertas).
 const ways=new Set();if(X.plan?.isla){for(const c of X.plan.isla.cells)if(c.plaza!=null||c.sendero||c.carretera)ways.add(c.x+','+c.y);for(const g of X.plan.isla.gates)ways.add(g.x+','+g.y);for(const k of ['globo','parapente'])if(X.plan.isla[k])ways.add(X.plan.isla[k].cell.join(','));}
 const nearWay=(x,z,m)=>{if(!ways.size)return false;const S6=6,cx=Math.floor(x/S6),cz=Math.floor(z/S6),R=Math.ceil(m/S6);for(let dz=-R;dz<=R;dz++)for(let dx=-R;dx<=R;dx++){if(!ways.has((cx+dx)+','+(cz+dz)))continue;
  const qx=Math.max((cx+dx)*S6,Math.min(x,(cx+dx+1)*S6)),qz=Math.max((cz+dz)*S6,Math.min(z,(cz+dz+1)*S6));if(Math.hypot(qx-x,qz-z)<m)return true;}return false;};
 const FH=2.8,houses=[],modelHouses=[],nearHouse=(x,z,m)=>houses.some(h=>Math.hypot(h.x-x,h.z-z)<m)||modelHouses.some(h=>Math.hypot(h.x-x,h.z-z)<m+Math.max(h.w,h.d)/2)||nearWay(x,z,Math.min(m*.4,2.5))||!X.offRoad(x,z);
 const unevenness=(x,z,R)=>{const hs=[[R,0],[-R,0],[0,R],[0,-R],[0,0]].map(([a,b])=>X.height(x+a,z+b));return Math.max(...hs)-Math.min(...hs);};
 const BEACH_WALLS=['#9fd3c7','#f4c7a1','#f6e3a1','#c9b6e4','#a8c8e8','#f2b5b5'],FARM_WALLS=['#f3efe8','#e6d9bb','#cfe0d6','#e9c9a8','#d9c2c9'],FARM_ROOFS=['#b5523e','#8a3b3b','#5e6a72','#a8643f'];
 const place=(kind,max,ok,spacing)=>{for(let k=0;k<9000&&houses.filter(h=>h.kind===kind).length<max;k++){
  const x=X.x0+X.r()*X.reach*2,z=X.z0+X.r()*X.reach*2,h=X.height(x,z);if(!ok(x,z,h)||nearHouse(x,z,spacing))continue;
  // Pisos: las cabañas, uno; las fincas, uno o dos (con su propio azar, para no mover el resto). Las de dos, más hondas (la escalera).
  const beach=kind==='playa',floors=beach?1:(X.hash01(x,z+7)<.6?2:1),w=beach?5+X.r()*2:6.8+X.r()*2.2,dd=beach?4.5+X.r()*1.5:floors>1?6.6+X.r()*1.4:6+X.r()*2,ry=beach?Math.atan2(x-X.cx,z-X.cz):Math.atan2(X.cx-x,X.cz-z)+(X.r()-.5)*.6;
  const corners=[[-w/2,-dd/2],[w/2,-dd/2],[-w/2,dd/2],[w/2,dd/2],[0,dd/2+1.5]].map(([lx,lz])=>X.height(x+lx*Math.cos(ry)+lz*Math.sin(ry),z-lx*Math.sin(ry)+lz*Math.cos(ry))),lo=Math.min(...corners),base=Math.max(...corners)+.15;
  houses.push({kind,x,z,ry,w,d:dd,lo,base,door:-w*.18,floors,hw:beach?FH:(X.r(),floors*FH),wall:beach?BEACH_WALLS[Math.floor(X.r()*BEACH_WALLS.length)]:FARM_WALLS[Math.floor(X.r()*FARM_WALLS.length)],roof:beach?(X.r()<.5?'#efe8da':'#d9775f'):FARM_ROOFS[Math.floor(X.r()*FARM_ROOFS.length)]});}};
 // Más casas cuanto más grande es la isla.
 const scale=Math.max(1,X.reach/260);
 // Con el plano (etapa 9: blueprint.js), las casas son las de la isla del plano: el mismo lugar, el mismo tamaño y la
 // puerta del mismo lado (la casa mira a +z local: el frente). La de playa y la tienda, como cabaña de playa; las demás,
 // como finca; el puesto de policía en azul y la tienda en naranja. Sin plano, las de siempre (al azar).
 // Con plano, la isla es la del plano aunque no tenga casas (ninguna casa al azar).
 const fromPlan=!!X.plan?.isla;
 let superficie=null,charcos=null,lotesTri=null;// charcos: la luz de los faroles sobre la calle (de noche)
 let superficie_=null;// el suelo que se ve sobre el terreno (calles, andenes, rampas): ver sueloEn
 if(fromPlan){const KCOL={puesto:['#9fbcdc','#3b4a5a'],tienda:['#f0b98f','#b5523e']};
  for(const L of X.plan.isla.lots){const q=L.rect,F=L.front,ry=F==='S'?0:F==='N'?Math.PI:F==='E'?Math.PI/2:-Math.PI/2,horiz=F==='N'||F==='S';
   const w=(horiz?q.w:q.h)-.8,dd=(horiz?q.h:q.w)-.8,x=q.x+q.w/2,z=q.y+q.h/2,beachy=L.kind==='playa'||L.kind==='tienda',hs=X.hash01(x,z);
   const corners=[[-w/2,-dd/2],[w/2,-dd/2],[-w/2,dd/2],[w/2,dd/2],[0,dd/2+1.5]].map(([lx,lz])=>X.height(x+lx*Math.cos(ry)+lz*Math.sin(ry),z-lx*Math.sin(ry)+lz*Math.cos(ry)));
   const pad=L.nivel!=null?{h:L.nivel}:X.pads.find(P=>P.id===L.id);
   houses.push({kind:beachy?'playa':'afueras',planKind:L.kind,planName:L.name,x,z,ry,w,d:dd,lo:pad?pad.h:Math.min(...corners),base:pad?pad.h+.15:Math.max(...corners)+.15,door:-w*.18,floors:L.floors,hw:L.floors*FH,
    wall:KCOL[L.kind]?.[0]||(beachy?BEACH_WALLS[Math.floor(hs*BEACH_WALLS.length)]:FARM_WALLS[Math.floor(hs*FARM_WALLS.length)]),
    roof:KCOL[L.kind]?.[1]||(beachy?(hs<.5?'#efe8da':'#d9775f'):FARM_ROOFS[Math.floor(X.hash01(z,x)*FARM_ROOFS.length)])});}
  // Las casas de las manzanas de la montaña (plan.isla.casas, casas3d.js): afuera se ve el modelo; adentro, esta casa
  // armada (paredes con puertas y ventanas, uno o dos pisos según la casa, escalera y muebles), en el cuerpo de la casa
  // medido en el modelo (c.interior), 0,25 m más adentro por lado, con la puerta donde la del modelo. casaIdx: cuál de plan.isla.casas es (para ocultar su modelo con alguien adentro).
  (X.plan.isla.casas||[]).forEach((c,i)=>{if(c.spec)return;/* las armadas (vivienda3d.js) se arman solas */const I=c.interior||{dx:0,dz:0,w:c.w,d:c.d,puerta:0},w=I.w-.5,dd=I.d-.5,hs=X.hash01(c.x,c.z),cs=Math.cos(c.ry),sn=Math.sin(c.ry);
   // El interior va en el cuerpo de la casa (c.interior: medido en el modelo), girado con ella.
   houses.push({kind:'afueras',planKind:'casa',planName:'Casa',x:c.x+I.dx*cs+I.dz*sn,z:c.z-I.dx*sn+I.dz*cs,ry:c.ry,w,d:dd,lo:c.nivel+.05,base:c.nivel+.07,door:I.puerta,floors:c.pisos||1,hw:(c.pisos||1)*FH,
    wall:FARM_WALLS[Math.floor(hs*FARM_WALLS.length)],roof:FARM_ROOFS[Math.floor(X.hash01(c.z,c.x)*FARM_ROOFS.length)],casaIdx:i});});}
 else place('playa',Math.round(22*scale),(x,z,h)=>X.beyond(x,z)<-12&&X.outside(x,z)>10&&h>.18&&h<.72&&unevenness(x,z,4)<1.1,14);
 // Con los modelos cargados, las casas de las afueras son los del paquete (cerradas), y cerca de la ciudad aparecen el
 // hospital, la alcaldía, dos edificios de departamentos y una tienda. Sin modelos, las fincas de siempre.
 // Con plano, nada de edificios sueltos afuera (los hitos): lo que haya afuera lo decide el plano.
 if(X.buildings&&!fromPlan){
  const dims=n=>{const b=new THREE.Box3().setFromObject(X.buildings.models[n]),S2=X.BUILDING_SCALE;return {w:(b.max.x-b.min.x)*S2,d:(b.max.z-b.min.z)*S2,ox:(b.max.x+b.min.x)/2*S2,oz:(b.max.z+b.min.z)/2*S2};};
  const placeModel=(kind,pick,max,ok,spacing,name=null)=>{let placed=0;for(let k=0;k<6000&&placed<max;k++){
   const x=X.x0+X.r()*X.reach*2,z=X.z0+X.r()*X.reach*2,h=X.height(x,z),[model,tex]=pick(),D=dims(model),R=Math.max(D.w,D.d)/2;
   if(!X.buildings.models[model]||!X.buildings.textures[tex]||!ok(x,z,h,R)||nearHouse(x,z,spacing+R))continue;
   const ry=Math.atan2(X.cx-x,X.cz-z)+(X.r()-.5)*.5,cs=[[-1,-1],[1,-1],[-1,1],[1,1],[0,0]].map(([a,b])=>X.height(x+a*D.w/2*Math.cos(ry)+b*D.d/2*Math.sin(ry),z-a*D.w/2*Math.sin(ry)+b*D.d/2*Math.cos(ry)));
   modelHouses.push({kind,model,tex,x,z,ry,...D,base:Math.max(...cs)+.05,lo:Math.min(...cs),name});placed++;}};
  const flat=(x,z,h,R)=>X.beyond(x,z)<-R-10&&h>.95&&unevenness(x,z,Math.max(3,R*.7))<2.2;
  for(const [model,tex,name] of [['Hospital','Hotel','Clínica Costa Azul'],['Bank','HouseTexture2','Alcaldía'],['Flat','HouseTexture3','Edificio Mirador del Mar'],['Flat2','HouseTexture1','Edificio Las Brisas'],['Shop','Shop','Tienda La Esquina']])
   placeModel('hito',()=>[model,tex],1,(x,z,h,R)=>flat(x,z,h,R)&&h<10&&X.outside(x,z)>R+6&&X.outside(x,z)<R+70,10,name);
 }
 // Las fincas: casas armadas acá (se entra a todas; las de dos pisos tienen escalera).
 if(!fromPlan)place('afueras',Math.round(30*scale),(x,z,h)=>X.beyond(x,z)<-12&&X.outside(x,z)>12&&h>.95&&h<32&&unevenness(x,z,5)<2.4,17);
 return {fromPlan,modelHouses,houses,nearHouse,FH,unevenness,get charcos(){return charcos;},set charcos(v){charcos=v;},get superficie(){return superficie;},set superficie(v){superficie=v;},get lotesTri(){return lotesTri;},set lotesTri(v){lotesTri=v;}};}
