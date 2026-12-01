// LO QUE LA VISTA CONSULTA, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearConsultas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {alturaMansarda} from '../../engine/techos.js';
import {City} from '../../engine/index.js';
import {setAdsNight} from '../ads3d.js';
import * as THREE from 'three';
import {etiquetar} from '../capas3d.js';
import {celdasDePiso,huecosDePiso,cuartosVisibles} from '../../engine/cuartos-visibles.js';
import {VISIBLES_CALLE} from '../../engine/visibles.js';
import {plantInstances} from '../nature3d.js';
import {kitModel} from '../objetos3d.js';

export function crearConsultas(X){
 // ---------- Lo que la vista consulta ----------
 // Fuera de la grilla y el borde no bloquean acá: afuera manda la isla (lo resuelve la vista con island.walkable).
 const solidCell=(cx,cy)=>cx>=0&&cy>=0&&cx<X.W&&cy<X.H&&X.isSolid(X.kind[cy*X.W+cx])&&X.kind[cy*X.W+cx]!==X.K.border&&!X.hollow[cy*X.W+cx];
 // props=false: sólo paredes (para salir de algo en lo que el jugador quedó metido).
 // feet: la altura de los pies (en los pisos de arriba no cuentan los postes de la calle ni el hueco de la puerta).
 // (h: el alto de lo que se prueba, desde feet; una persona 1 m, la cámara 40 cm)
 function collide(px,pz,r,props=true,feet=0,h=1){
  const xa=Math.floor((px-r)/X.S),xb=Math.floor((px+r)/X.S),za=Math.floor((pz-r)/X.S),zb=Math.floor((pz+r)/X.S);
  for(let cy=za;cy<=zb;cy++)for(let cx=xa;cx<=xb;cx++){
   if(solidCell(cx,cy)){const nx=Math.max(cx*X.S,Math.min(px,cx*X.S+X.S)),nz=Math.max(cy*X.S,Math.min(pz,cy*X.S+X.S));if((px-nx)**2+(pz-nz)**2<r*r)return true;}
   for(const [ax,az,bx,bz,y0,y1] of X.walls.get(cy*X.W+cx)||[]){if(feet>=y1-.3*h||feet+h<=y0)continue;const nx=Math.max(ax,Math.min(px,bx)),nz=Math.max(az,Math.min(pz,bz));if((px-nx)**2+(pz-nz)**2<r*r)return true;}
   if(props&&feet<1)for(const c of X.colliders.get(cy*X.W+cx)||[])if((px-c.x)**2+(pz-c.z)**2<(r+c.r)**2)return true;
  }
  return false;
 }
 // (el vidrio de una ventana: abierto si alguna de las ventanas del plano que lo comparten —las dos de una doble— lo está; con
 // su marca de lo que se ve, si hay)
 const groundAt=(px,pz)=>{const sx=Math.floor(px/X.SW),sy=Math.floor(pz/X.SW);if(sx>=0&&sy>=0&&sx<X.SWW&&sy<X.H*X.SUB&&X.curb[sy*X.SWW+sx]===2)return X.enPunta(px,pz)?X.CURB:0;return X.curbAt(sx,sy)?X.CURB:0;};
 // El piso bajo los pies: dentro de un edificio, el más alto de sus pisos que quede a menos de 45 cm por encima de los
 // pies (así no se «sube» un piso caminando: se llega con el ascensor); afuera, la calle o la vereda.
 function floorAt(px,pz,feet){const cx=Math.floor(px/X.S),cy=Math.floor(pz/X.S);if(cx<0||cy<0||cx>=X.W||cy>=X.H||!X.hollow[cy*X.W+cx]){const bl=balconyAt(px,pz,feet);if(bl!=null)return bl;const sp=stoopAt(px,pz);return sp!=null?Math.max(sp,groundAt(px,pz)):groundAt(px,pz);}
  // Con escalera (town3d.js): sobre el hueco de una losa no hay piso, y en los tramos el piso sube con los peldaños.
  // Con la planta baja levantada (escalinata), todo el edificio está R m más arriba.
  const id=X.lotOf[cy*X.W+cx],L=X.lots[id],st=X.EDIFICIOS_.stairsByLot.get(id),R=L.raise||0,fe=feet-R;let g=0;
  // La azotea (se llega en ascensor): el techo plano, o el de arriba de la mansarda.
  // (la mansarda: su pendiente desde cada fachada y la cubierta arriba —techos.js, la misma altura que mide el 2D—)
  // (sobre el hueco de la escalera que sube a la azotea no hay techo: se sigue por los peldaños)
  const roof=L.h+(L.mansarda?alturaMansarda(L.mansarda,px,pz):0);if(fe>=roof-.45&&!(st?.azotea&&st.inHole(px,pz,L.floors)))return roof+R;
  // (un dúplex: arriba, el piso del altillo —la losa del último piso—, menos el hueco de su escalera; en el hueco, los peldaños)
  const dx=X.EDIFICIOS_.duplexByLot.get(id);if(dx&&fe>=L.h-.45&&dx.arriba(px,pz)&&!dx.hueco(px,pz))return L.h+R;
  for(let f=L.floors-1;f>0;f--)if(f*X.FLOOR<=fe+.45&&!(st&&st.inHole(px,pz,f))){g=f*X.FLOOR;break;}
  // (la planta baja se dibuja 2 cm arriba del suelo, para que no titile con él —town3d yb, piezasSinTitilar—: se pisa ahí.
  // 2026-10-16, medido sin pantalla —validar-pisos—: los pies quedaban 2 cm dentro del piso en toda planta baja)
  if(g===0)g=.02;
  if(st){const h=st.surface(px,pz,fe);if(h!==null&&h>g)g=h;}
  if(dx){const h=dx.surface(px,pz,fe);if(h!==null&&h>g)g=h;}
  // (encima de un mueble pisable: la mesa, el sofá, el mesón —town3d T.superficies, con la planta baja ya subida—)
  let top=g+R;for(const p of X.surfByCell.get(cy*X.W+cx)||[])if(px>p.x0&&px<p.x1&&pz>p.z0&&pz<p.z1&&p.y<=feet+.45&&p.y>top)top=p.y;return top;}
 // El balcón bajo un punto (para quien está a su altura: los de la calle pasan por debajo).
 function balconyAt(px,pz,feet){let best=null;for(const b of X.balconiesByCell.get(Math.floor(pz/X.S)*X.W+Math.floor(px/X.S))||[]){if(b.y>feet+.45||(best!=null&&b.y<=best))continue;const dx=px-b.x,dz=pz-b.z,s2=dx*b.nx+dz*b.nz,t=Math.abs(-dx*b.nz+dz*b.nx);
   if(s2>=-.05&&s2<=b.d&&t<=b.w/2)best=b.y;}return best!=null&&feet<best+3-.45?best:null;}
 // La escalinata bajo un punto de la vereda: sube de 0 (su borde de afuera, a 1 m) hasta la planta baja (en la fachada).
 function stoopAt(px,pz){for(const st of X.stoopsByCell.get(Math.floor(pz/X.S)*X.W+Math.floor(px/X.S))||[]){const dx=px-st.x,dz=pz-st.z,s2=dx*st.nx+dz*st.nz,t=Math.abs(-dx*st.nz+dz*st.nx);
   if(s2>=-.05&&s2<=st.d&&t<=st.w/2)return st.h*(1-Math.max(0,s2)/st.d);}return null;}
 // Ascensores: si el punto está dentro de una cabina, cuál es y en qué piso (para la vista: E sube, Q baja).
 // Las paradas: los pisos y la azotea (la última). y(n): la altura de la parada n.
 const stopOf=(e,feet)=>{const f=feet-(e.raise||0);return e.roof!=null&&f>=e.roof-.5?e.floors:Math.min(e.floors-1,Math.round(f/X.FLOOR));};
 function elevatorAt(px,pz,feet){for(const e of X.EDIFICIOS_.elevators)if(e.prof?Math.abs((px-e.cx)*e.fx+(pz-e.cz)*e.fz)<e.prof/2-.05&&Math.abs((px-e.cx)*e.fz-(pz-e.cz)*e.fx)<.8:Math.abs(px-e.cx)<.8&&Math.abs(pz-e.cz)<.8){const n=stopOf(e,feet),stops=e.roof!=null?e.floors+1:e.floors;
   return {e,floor:n,floors:stops,raise:e.raise||0,roof:e.roof!=null&&n===e.floors,y:k=>(k<e.floors?k*X.FLOOR:e.roof)+(e.raise||0)};}return null;}
 // Abre las puertas de la cabina del piso en que está el jugador cuando se acerca (o está adentro).
 function updateElevators(dt,player){let moved=false;for(const e of X.EDIFICIOS_.elevators){const Z=(e.prof||1.7)/2,near=(player.x-e.cx-e.fx*Z)**2+(player.z-e.cz-e.fz*Z)**2<(e.prof?2.25:4.4),pf=stopOf(e,player.feet);// (cerca de la puerta —con la cabina honda, el centro queda lejos—)
   for(let f=0;f<e.open.length;f++){const t=near&&f===pf?1:0,a=e.open[f];if(a!==t){e.open[f]=t>a?Math.min(1,a+dt*2.2):Math.max(0,a-dt*1.6);moved=true;}}}if(moved)X.EDIFICIOS_.setElevatorDoors();}
 const NAMES={[X.K.street]:'Calle',[X.K.avenue]:'Avenida',[X.K.alley]:'Callejón',[X.K.plaza]:'Plaza',[X.K.courtyard]:'Patio',[X.K.kiosk]:'Avenida'};
 function where(px,pz){
  const cx=Math.floor(px/X.S),cy=Math.floor(pz/X.S),k=X.at(cx,cy),inf=X.owner[cy*X.W+cx]>=0?X.blocks[X.owner[cy*X.W+cx]]:null;
  const lo=cx>=0&&cy>=0&&cx<X.W&&cy<X.H&&X.hollow[cy*X.W+cx]?X.lots[X.lotOf[cy*X.W+cx]]:null;if(lo?.bname||lo?.civicName)return lo.bname||lo.civicName;
  const hide=X.map.hideouts.find(h=>Math.hypot(h.x-px/X.S,h.y-pz/X.S)<1.6);if(hide)return hide.name;
  // Con nombres: la esquina, la calle, o la manzana (parque, plaza, edificio).
  const named=X.map.names?City.placeName(X.map,px/X.S,pz/X.S):'';
  if(X.OPEN.has(k))return named||NAMES[k]||'Calle';
  if(inf?.site)return k===X.K.vault?`Bóveda · ${inf.site.name}`:inf.site.name;
  if(inf?.station)return X.jail.has(cy*X.W+cx)?'Celdas · Comisaría':'Comisaría';
  return named||'Casa';
 }
 function setNight(on){
  for(const m of X.M.facade.values()){m.emissive.set(on?0xffffff:0x000000);m.emissiveIntensity=on?.75:0;}
  for(const m of X.M.store.values()){m.emissive.set(on?0xffffff:0x000000);m.emissiveIntensity=on?.42:0;}
  for(const m of X.signs){m.emissive.set(on?0xffffff:0x000000);m.emissiveIntensity=on?.6:0;}
  X.headMat.emissiveIntensity=on?3:.15;if(X.poolMesh)X.poolMesh.visible=on;
  setAdsNight(on);X.EDIFICIOS_.town?.setNight(on);X.EDIFICIOS_.civ?.setNight(on);
  for(const m of X.shopMaterials()){m.emissive.set(on?0xffffff:0x000000);m.emissiveIntensity=on?.55:0;}
  // De noche el asfalto brilla un poco bajo las luces, como recién lavado.
  X.M.asphalt.roughness=on?.55:.92;X.M.sidewalk.roughness=on?.75:.92;
 }

 // Arranca en la salida del primer ladrón, mirando hacia donde la calle sigue más lejos.
 const sp=X.map.thiefSpawns[0]||{x:1.5,y:1.5},sx=Math.floor(sp.x),sy=Math.floor(sp.y);
 let best=-1,yaw=0;for(const [dx,dy] of X.DIRS){let n=0;while(!solidCell(sx+dx*(n+1),sy+dy*(n+1))&&n<60)n++;if(n>best){best=n;yaw=Math.atan2(-dx,-dy);}}
 const spawn={x:sp.x*X.S,z:sp.y*X.S,yaw};

 function dispose(){X.group.traverse(o=>{if(o.geometry)o.geometry.dispose();});for(const o of X.own)o.dispose?.();X.EDIFICIOS_.town?.dispose();X.EDIFICIOS_.civ?.dispose();}
 // Frentes que la gente visita, como en el motor: puertas de objetivos y de la comisaría, y escondites.
 const fronts=(X.plan?X.map.hideouts:[...X.map.sites.flatMap(s=>s.doors),...(X.map.station?.doors||[]),...X.map.hideouts]).map(p=>({x:p.x*X.S,z:p.y*X.S})).concat(X.EDIFICIOS_.civicFronts);
 // Muebles sólo cerca de la cámara: cada ~0,4 s se miran los edificios a menos de 45 m y, si cambió el grupo, se
 // rearman las instancias (una malla por modelo y pieza, más las cajas de las camas).
 const interior=new THREE.Group();interior.name='interiores';etiquetar(interior,'edificios:interiores');X.group.add(interior);let activeKey='',clock=0;const bedMat=new THREE.MeshStandardMaterial({roughness:.85});X.own.push(bedMat);
 // La ronda (2026-10-17): lo robado no se dibuja (oculto(it, lote) → true) y las puertas trancadas no se abren solas
 // (trancada(x, z, y) → true). El 3D las fija con setOcultos / setTrancadas; refrescarInteriores rearma lo de adentro.
 let ocultoFn=null,trancadaFn=null,cerradoFn=null;
 // (la caja de lejos de cada edificio —downtown3d setLejos—, cada 0,3 s según dónde está la cámara)
 let lejosReloj=0;
 // LO QUE SE VE POR LAS ABERTURAS (2026-11-22, Miguel: «mejorar la regla de mostrar el interior: no por la cercanía al edificio sino
 // por donde apunta la cámara: si está abierta la puerta debería verse lo de adentro, al igual que si está abierta una ventana,
 // similar a lo que hace GTA» —oclusión por portales—): con los vidrios tapados por su paño, una fachada esconde todo lo de
 // adentro; se ve sólo por una puerta o una ventana ABIERTA que esté en el campo de visión de la cámara y a menos de PORTAL m.
 // cam: la cámara (sin ella, sólo el edificio donde se está); off: dónde queda este mundo en el de la cámara (los barrios).
 const PORTAL=35,RAYO_PASO=.5,_fr=new THREE.Frustum(),_pm=new THREE.Matrix4(),_pv=new THREE.Vector3();
 // (las marcas de las aberturas, para depurar: rojo transparente las que cuentan, azul las tapadas; un poco más grandes que la
 // abertura y encima de todo)
 let verPortales=false,portalesMesh=null,vistaFn=null;const _pM=new THREE.Matrix4(),_pS=new THREE.Vector3();
 function dibujarPortales(m){if(!portalesMesh){const g=new THREE.BoxGeometry(1,1,1),hace=c=>{const mat=new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.38,depthTest:false,depthWrite:false,fog:false});mat.userData.plano=true;
   const im=new THREE.InstancedMesh(g,mat,512);im.count=0;im.renderOrder=20;im.frustumCulled=false;im.name='portales';im.userData.capa='depuracion';X.group.add(im);X.own.push(g,mat);return im;};portalesMesh={rojo:hace('#ff2a2a'),azul:hace('#2a7bff'),amarillo:hace('#ffc21a')};}
  for(const k of ['rojo','azul','amarillo']){const im=portalesMesh[k],l=(m[k]||[]).slice(0,512);l.forEach((c,i)=>{_pS.copy(c.sc).max(new THREE.Vector3(.1,.1,.1));_pS.x+=.06;_pS.y+=.06;im.setMatrixAt(i,_pM.compose(c.pos,c.q,_pS));});im.count=l.length;im.instanceMatrix.needsUpdate=true;}}
 // (los cuartos que se ven de un lote: por piso, los rectángulos de las celdas que se ven; ve(cosa, x, z) dice si una cosa del interior se
 // arma —una caja, si su planta toca una celda que se ve; un mueble, si su centro cae en una—; clave, para no rearmar si nada cambió)
 const planLotes=new Map((X.plan?.lots||[]).map(l=>[String(l.id),l])),celdasCache=new Map(),_eY=new THREE.Euler();
 function celdasDe(L,n){const k=L.id+':'+n;let c=celdasCache.get(k);if(!c)celdasCache.set(k,c=celdasDePiso(L,n));return c;}
 // (un piso con el estado del juego: sus celdas y sus huecos —las ventanas abiertas por su paño, o sin paño, un balcón; la puerta de calle,
 // abierta —su hoja la lleva la ciudad—; la de adentro, por su hoja: abierta si alguien la abrió o se está moviendo; sin hoja, la deja pasar
 // el plano—)
 function pisoDeLote(L,F,n){const lv=L.levels[n];if(!lv)return null;const celdas=celdasDe(L,n);
   // (las ventanas abiertas: su paño corrido —o sin paño, un balcón: abierta—; las puertas: la de calle, abierta —su hoja la lleva la
   // ciudad—; la de adentro, por su hoja —abierta si alguien la abrió o se está moviendo—; sin hoja, la deja pasar el plano)
   const abiertas=new Set((lv.windows||[]).map((w,i)=>i).filter(i=>{const p=X.panios.get(`${L.id}:${n}:${i}`);return !p||p.k<1;}));
   const puertas=new Set((lv.doors||[]).map((d,i)=>i).filter(i=>{const d=lv.doors[i];if(d.street||!d.hoja||d.abierta)return true;const mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2,lf=(F.leaves||[]).find(q=>q.f===n&&Math.abs(q.cx-mx)<.35&&Math.abs(q.cz-mz)<.35);return !lf||lf.a>0||!!lf.mano;}));
   return {celdas,huecos:huecosDePiso(L,n,{abiertas,puertas,celdas})};}
 const pisoJuego=(id,n)=>{const L=planLotes.get(String(id)),F=X.lotFurniture.get(id)??X.lotFurniture.get(+id);return L&&F?pisoDeLote(L,F,n):null;};
 function cuartosDeLote(id,dentro,cf,cam,deVista){const L=planLotes.get(String(id)),F=X.lotFurniture.get(id);if(!L?.levels?.length||!F)return null;
  const piso=n=>pisoDeLote(L,F,n);
  const por=new Map(),poner=(n,rects)=>{if(!por.has(n))por.set(n,[]);por.get(n).push(...rects);};
  if(dentro){const P=piso(cf);if(!P)return null;const C=cuartosVisibles(L,cf,{...cam,yaw:0},{margen:180,celdas:P.celdas,huecos:P.huecos});
   poner(cf,[...C.celdas].map(i=>P.celdas[i]));const enNucleo=C.desde>=0&&P.celdas[C.desde].tipo==='nucleo',veNucleo=[...C.celdas].some(i=>P.celdas[i].tipo==='nucleo');
   for(const n of [cf-1,cf+1]){const Q=piso(n);if(!Q)continue;
    if(enNucleo){const D=cuartosVisibles(L,n,{...cam,yaw:0},{margen:180,celdas:Q.celdas,huecos:Q.huecos});poner(n,[...D.celdas].map(i=>Q.celdas[i]));}
    else if(veNucleo)poner(n,Q.celdas.filter(c=>c.tipo==='nucleo'));}}
  // (desde la calle: de engine/portales.js sólo en qué pisos hay una abertura a la vista —no qué cuarto: los cuartos los decide la oclusión,
  // la misma de la mesa. 2026-11-24, Miguel: «dejemos lo de la oclusión… eso de los IDs puede ser bastante complicado»)
  else{if(!deVista?.length)return null;
   for(const n of new Set(deVista.map(r=>r.nivel))){const P=piso(n);if(!P)continue;const C=cuartosVisibles(L,n,cam,{margen:VISIBLES_CALLE.margen,celdas:P.celdas,huecos:P.huecos});poner(n,[...C.celdas].map(i=>P.celdas[i]));}}
  const E=.25,toca=(r,x0,z0,x1,z1)=>x1>r.x0-E&&x0<r.x1+E&&z1>r.z0-E&&z0<r.z1+E;
  const huerfana=(f,x,z)=>!(L.levels[f]&&celdasDe(L,f).some(c=>x>c.x0-.3&&x<c.x1+.3&&z>c.z0-.3&&z<c.z1+.3));
  const ve=(it,x,z)=>{const rs=por.get(it.f);if(it.sx!=null&&it.sz!=null){const c=Math.abs(Math.cos(it.ry||0)),s=Math.abs(Math.sin(it.ry||0)),hx=(c*it.sx+s*it.sz)/2,hz=(s*it.sx+c*it.sz)/2;
    if(rs?.some(r=>toca(r,x-hx,z-hz,x+hx,z+hz)))return true;}else if(rs?.some(r=>x>r.x0-.3&&x<r.x1+.3&&z>r.z0-.3&&z<r.z1+.3))return true;
   // (lo de un piso sin celdas que se ven, o fuera de toda celda: adentro, como antes —tu piso y los de al lado—; desde la calle, nada)
   return huerfana(it.f,x,z)?(dentro?near(it):false):false;};
  const near=it=>Math.abs(it.f-cf)<=1;
  return {ve,clave:[...por].map(([n,rs])=>n+'='+rs.map(r=>r.x0+','+r.z0).join(';')).join('/'),piso,por};}
 function updateInteriors(px,pz,dt=.016,py=1.7,cam=null,off=null){if((lejosReloj-=dt)<=0){lejosReloj=.3;X.EDIFICIOS_.town?.setLejos?.(px,pz);}if(!X.furniture||!X.lotFurniture.size)return;if((clock-=dt)>0)return;clock=.2;
  // Se arma lo de adentro del edificio donde está la cámara y del que tiene una abertura abierta a la vista (y sólo los pisos
  // cerca de la altura de la cámara). Volando, para inspeccionar —sin viviendas cerradas: setCerrados(null)—, como antes: los
  // edificios a menos de 15 m.
  const adentro=L=>(L.cells||[]).some(c=>px>c[0]&&px<c[2]&&pz>c[1]&&pz<c[3])&&py<(L.floors||1)*X.FLOOR+(L.raise||0)+1;
  // (2026-11-22, Miguel: «agrega el rayo para que no cuente ventanas tapadas»): de la cámara a la abertura, cada RAYO_PASO m
  // sobre la grilla de la ciudad; si pasa por un edificio —otro que el de la abertura o el de la cámara— por debajo de su
  // techo, está tapada. Sin rayos contra la geometría: es la planta del 2D, y cuesta microsegundos.
  // Y para verlo (?portales=1, la tecla O —DemoView; hasta el 2026-11-24, la P, que ahora es pintar—, __demo.portales): en rojo transparente las aberturas que cuentan, en
  // azul las que están a la vista pero tapadas.
  // (2026-11-22, Miguel: «aterrízalo en el motor 2D»: con vistaFn —la ciudad: engine/portales.js vistaDesde, sobre el plano— lo
  // decide el motor; sin ella —los barrios del monte—, la cuenta de acá)
  const vistos=new Set(),cuartosV=new Map(),marcas=verPortales?{rojo:[],azul:[],amarillo:[],vidrios:[]}:null;
  if(cam&&vistaFn){const v=vistaFn(cam);for(const id of v.lotes)vistos.add(String(id));for(const [l,m] of v.cuartos||[])cuartosV.set(String(l),[...m.values()]);
   if(marcas){const caja=a=>({pos:new THREE.Vector3(a.x,(a.y0+a.y1)/2,a.z),q:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),a.h?0:Math.PI/2),sc:new THREE.Vector3(a.ancho,a.y1-a.y0,.08)});
    /* (una ventana se marca en su vidrio; una puerta, con su caja) */for(const [l,k] of [[v.vistas,'rojo'],[v.tapadas,'azul'],[v.chicas||[],'amarillo']])for(const a of l){if(a.tipo==='ventana'){const p=X.panios.get(a.clave);if(p?.vidrios.length){marcas.vidrios.push([p.vidrios,k]);continue;}}marcas[k].push(caja(a));}}}
  else if(cam){cam.updateMatrixWorld();_fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
   const ox=off?.x||0,oy=off?.y||0,oz=off?.z||0,ve=(x,y,z)=>Math.hypot(x-px,z-pz)<PORTAL&&_fr.containsPoint(_pv.set(x+ox,y+oy,z+oz));
   const loteEn=(x,z)=>{const i=Math.floor(x/X.S),j=Math.floor(z/X.S);if(i<0||j<0||i>=X.W||j>=X.H)return -1;const k=j*X.W+i;return X.hollow[k]?X.lotOf[k]:-1;};
   const deCamara=loteEn(px,pz);
   const libre=(tx,ty,tz)=>{const propios=new Set([deCamara]);for(const [a,b] of [[.7,0],[-.7,0],[0,.7],[0,-.7],[0,0]])propios.add(loteEn(tx+a,tz+b));
    const dx=tx-px,dy=ty-py,dz=tz-pz,L=Math.hypot(dx,dz);for(let t=RAYO_PASO;t<L-.6;t+=RAYO_PASO){const k=t/L,x=px+dx*k,z=pz+dz*k,o=loteEn(x,z);
     if(o>=0&&!propios.has(o)&&py+dy*k<(X.lots[o].h||0)+(X.lots[o].raise||0))return false;}return true;};
   // (una abertura: si está a la vista y libre, su lote cuenta; si está a la vista y tapada, sólo se marca)
   const mira=(id,x,y,z,caja)=>{if(id==null||!ve(x,y,z))return;const ok=libre(x,y,z);if(ok)vistos.add(String(id));if(marcas)(ok?marcas.rojo:marcas.azul).push(caja);};
   // (las ventanas abiertas: su paño corrido; el lote, de su clave lote:piso:ventana)
   for(const p of X.panios.values())if(!p.cerrada&&p.centro){if(!ve(p.centro.x,p.centro.y,p.centro.z))continue;const ok=libre(p.centro.x,p.centro.y,p.centro.z);if(ok)vistos.add(String(p.lote??String(p.key).split(':')[0]));if(marcas)marcas.vidrios.push([p.vidrios,ok?'rojo':'azul']);}
   // (las puertas de calle abiertas: su lote, el que la tiene en el borde)
   const del=(x,z)=>{for(const [id,L] of X.lotFurniture)if((L.cells||[]).some(c=>Math.hypot(Math.max(c[0]-x,0,x-c[2]),Math.max(c[1]-z,0,z-c[3]))<.8))return String(id);return null;};
   const cajaPuerta=(seg,cx,cz,cy)=>{const ax=seg[2]-seg[0],az=seg[3]-seg[1],w=Math.max(.8,Math.hypot(ax,az));return {pos:new THREE.Vector3(cx,(cy||0)+1.1,cz),q:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.atan2(az,ax)),sc:new THREE.Vector3(w,2.2,.06)};};
   for(const d of X.EDIFICIOS_.town?.puertasCerca?.(px,pz,py-1.6,PORTAL,trancadaFn)||[])if(d.abierta)mira(del(d.cx,d.cz),d.cx,(d.cy||0)+1,d.cz,cajaPuerta(d.seg,d.cx,d.cz,d.cy));
   // (y las hojas de cada edificio que están en su borde —las que dan afuera; las de adentro no se ven desde la calle—)
   const en=(L,x,z)=>(L.cells||[]).some(c=>x>c[0]&&x<c[2]&&z>c[1]&&z<c[3]);
   for(const [id,L] of X.lotFurniture){if(Math.hypot(L.x-px,L.z-pz)>PORTAL+L.r)continue;
    for(const lf of L.leaves||[])if(lf.mano&&!lf.fija&&[[.6,0],[-.6,0],[0,.6],[0,-.6]].some(([a,b])=>!en(L,lf.cx+a,lf.cz+b)))mira(String(id),lf.cx,(lf.cy||0)+1,lf.cz,cajaPuerta([lf.x,lf.z,2*lf.cx-lf.x,2*lf.cz-lf.z],lf.cx,lf.cz,lf.cy));}}
  if(marcas)dibujarPortales(marcas);else if(portalesMesh)portalesMesh.rojo.count=portalesMesh.azul.count=portalesMesh.amarillo.count=0;
  {const antes=[...X.marcaVidrio.keys()];X.marcaVidrio.clear();if(marcas)for(const [gs,k] of marcas.vidrios)for(const g of gs)X.marcaVidrio.set(g,k);X.pintarVidrios(new Set([...antes,...X.marcaVidrio.keys()]));}
  const cf=Math.floor(Math.max(0,py-.5)/X.FLOOR),act=[...X.lotFurniture].filter(([id,L])=>cerradoFn?adentro(L)||vistos.has(String(id)):Math.hypot(L.x-px,L.z-pz)<(inspeccion?.radio??15)+L.r).map(([id])=>id);
  // (inspeccion —2026-12-01, «ver sólo el piso N» desde el aire: setInspeccion—: todos los edificios a ese radio, y de cada uno los pisos por
  // debajo de `pisos`, esté la cámara a la altura que esté)
  const near=it=>inspeccion?it.f<inspeccion.pisos:Math.abs(it.f-cf)<=1;
  // (2026-11-22, Miguel: «saber qué partes de adentro se van a mostrar por la ventana»): de un edificio que sólo se ve por sus
  // aberturas —la cámara no está adentro—, sólo lo de los cuartos que el motor dice que se ven (engine/portales.js cuartos: su
  // piso y su rectángulo), en el piso de cada uno —no el de la cámara—
  const dentroDe=new Set(act.filter(id=>adentro(X.lotFurniture.get(id))).map(String));
  // (LOS CUARTOS QUE SE VEN, POR PORTALES —2026-11-24, Miguel: «sí, al juego», después de la caja por dentro de la mesa—: engine/cuartos-visibles.js.
  // Adentro, de tu piso sólo las celdas a las que llega la vista por puertas abiertas —todo alrededor: girar no rearma— y de los pisos de
  // al lado sólo lo que se ve por la escalera; desde la calle, además del cuarto de detrás de cada abertura, los que se ven por sus puertas
  // abiertas —antes quedaban como un hueco—. Lo que no cae en ninguna celda —un balcón— se arma siempre)
  const cuartosP=new Map();if(cam&&X.CUARTOS.on&&!inspeccion){const yaw=_eY.setFromQuaternion(cam.quaternion,'YXZ').y;for(const id of act){const k=String(id);const r=cuartosDeLote(id,dentroDe.has(k),cf,{x:px,z:pz,yaw,fov:cam.fov,aspect:cam.aspect},cuartosV.get(k));if(r)cuartosP.set(k,r);}}
  const key=(inspeccion?'ins'+inspeccion.radio+'/'+inspeccion.pisos+'|':'')+act.join(',')+'|'+cf+'|'+[...cuartosV].map(([l,rs])=>l+':'+rs.map(r=>r.id).join('+')).join(',')+'|'+[...cuartosP].map(([l,r])=>l+':'+r.clave).join(',');if(key===activeKey)return;activeKey=key;
  const enCuarto=(it,id,x=it.x,z=it.z)=>{if(inspeccion)return near(it);/* (inspeccionando se arma el edificio entero: sin el filtro de lo que se ve por las puertas desde donde está la cámara) */const P=cuartosP.get(String(id));if(P)return P.ve(it,x,z);const rs=dentroDe.has(String(id))?null:cuartosV.get(String(id));if(!rs)return near(it);return rs.some(r=>it.f===r.nivel&&x>r.x0-.3&&x<r.x1+.3&&z>r.z0-.3&&z<r.z1+.3);};
  for(const m of [...interior.children]){interior.remove(m);m.dispose?.();}
  // (2026-11-22: lo de adentro de una vivienda cerrada —sin dueño, con sus persianas cerradas— no se arma: cerradoFn(lote, piso,
  // x, z), engine/propiedad.js adentroCerrado. Ni sus aparatos, ni sus camas, ni sus vidrios, ni las hojas de sus puertas)
  const fuera=(it,id,x,z)=>!(cerradoFn&&cerradoFn(id,it.f,x??it.x,z??it.z));
  const by={};const beds=[],glass=[];for(const id of act){const L=X.lotFurniture.get(id);for(const it of L.items)if(enCuarto(it,id)&&fuera(it,id)&&!(ocultoFn&&ocultoFn(it,id)))(by[it.name]||(by[it.name]=[])).push(it);beds.push(...L.beds.filter(b=>enCuarto(b,id)&&fuera(b,id)));glass.push(...(L.glass||[]).filter(g=>enCuarto(g,id)&&fuera(g,id)));}
  for(const [n,list] of Object.entries(by))plantInstances(X.furniture,n,list,interior,{shadow:false});
  if(beds.length)X.instanced(interior,bedBox,bedMat,beds,{cast:false});
  if(glass.length){const g=X.instanced(interior,bedBox,glassMat,glass,{cast:false});g.renderOrder=2;}
  // Las hojas de las puertas de los cuartos (town3d innerLeaves): una instancia por puerta, por estilo; se mueven en
  // updateDoors.
  activeLeaves.length=0;const byStyle={};for(const id of act){const L=X.lotFurniture.get(id);for(const lf of L.leaves||[])if(enCuarto(lf,id,lf.cx,lf.cz)&&fuera(lf,id,lf.cx,lf.cz))(byStyle[lf.style]||(byStyle[lf.style]=[])).push(lf);}
  for(const [st,list] of Object.entries(byStyle)){const M=leafModel(st),im=new THREE.InstancedMesh(M.parts[0].geometry,M.parts[0].materials,list.length);im.castShadow=false;im.receiveShadow=true;im.frustumCulled=false;
   list.forEach((lf,j)=>{activeLeaves.push({lf,im,j,M});setLeaf(im,j,lf,M);});im.instanceMatrix.needsUpdate=true;interior.add(im);}}
 // EL INTERIOR ENTERO DE UN EDIFICIO (el estudio —DemoView—: 2026-11-24, Miguel: «mirarlos por fuera y por dentro… quitar los pisos y
 // escaleras y mirar sólo el cascarón»): lo de adentro —tabiques, escaleras, marcos, muebles, vidrios y hojas cerradas— de todos los
 // pisos (o sólo de los de `pisos`), en un grupo aparte, sin mirar la cámara. Quien lo pide lo agrega y lo descarta (dispose).
 let inspeccion=null;const setInspeccion=v=>{inspeccion=v&&v.radio>0?{radio:v.radio,pisos:v.pisos||99}:null;activeKey=null;clock=0;};
 function armarInterior(id,{pisos=null}={}){const L=X.lotFurniture.get(id),g=new THREE.Group();g.name='interior-entero';if(!L)return {group:g,dispose(){}};const ok=it=>!pisos||pisos.has(it.f);
  const by={};for(const it of L.items)if(ok(it))(by[it.name]||(by[it.name]=[])).push(it);for(const [n,list] of Object.entries(by))plantInstances(X.furniture,n,list,g,{shadow:false});
  const bs=L.beds.filter(ok);if(bs.length)X.instanced(g,bedBox,bedMat,bs,{cast:false});const gl=(L.glass||[]).filter(ok);if(gl.length){const m=X.instanced(g,bedBox,glassMat,gl,{cast:false});m.renderOrder=2;}
  const byStyle={};for(const lf of L.leaves||[])if(!pisos||pisos.has(lf.f))(byStyle[lf.style]||(byStyle[lf.style]=[])).push(lf);
  for(const [st,list] of Object.entries(byStyle)){const M=leafModel(st),im=new THREE.InstancedMesh(M.parts[0].geometry,M.parts[0].materials,list.length);list.forEach((lf,j)=>setLeaf(im,j,{...lf,a:0},M));im.instanceMatrix.needsUpdate=true;g.add(im);}
  g.traverse(o=>{if(o.isInstancedMesh)o.computeBoundingSphere();});
  return {group:g,dispose(){g.traverse(o=>{if(o.isInstancedMesh&&o.geometry!==bedBox)o.dispose?.();});}};}
 // La hoja: la bisagra en (x, z), girada th0 (cerrada, a lo largo del vano) más sgn·a·85° (abierta, hacia el cuarto).
 const leafModels={},leafModel=st=>leafModels[st]||(leafModels[st]=kitModel('puerta',{variante:st})),activeLeaves=[];
 const lm4=new THREE.Matrix4(),lq=new THREE.Quaternion(),lp=new THREE.Vector3(),ls=new THREE.Vector3(),lY=new THREE.Vector3(0,1,0),lOff=new THREE.Matrix4();
 function setLeaf(im,j,lf,M){const b=M.box;lOff.makeTranslation(-b.min.x,-b.min.y,-(b.min.z+b.max.z)/2);
  lm4.compose(lp.set(lf.x,lf.y,lf.z),lq.setFromAxisAngle(lY,lf.th0+lf.sgn*lf.a*1.48),ls.set(lf.w/(b.max.x-b.min.x),lf.h/(b.max.y-b.min.y),.5)).multiply(lOff);im.setMatrixAt(j,lm4);}
 // Se abren con alguien a menos de 1,6 m del vano (en ese piso) y se cierran solas. (2026-10-18, Miguel: «que toque abrir
 // y cerrar con E»): al jugador —p.esJugador— no se le abren solas: las abre y las cierra él (lf.mano); a la gente, sí.
 function updateLeaves(dt,people){const moved=new Set();for(const o of activeLeaves){const lf=o.lf;if(lf.fija)continue;// (las que el plano deja abiertas no se mueven)
   const near=!(trancadaFn&&trancadaFn(lf.cx,lf.cz,lf.cy))&&(lf.mano||people.some(p=>!p.esJugador&&(p.x-lf.cx)**2+(p.z-lf.cz)**2<2.6&&((p.feet??p.y)==null||Math.abs((p.feet??p.y)-lf.cy)<1.6))),a=near?Math.min(1,lf.a+dt*2.5):Math.max(0,lf.a-dt*1.2);
   if(a!==lf.a){lf.a=a;setLeaf(o.im,o.j,lf,o.M);moved.add(o.im);}}for(const im of moved)im.instanceMatrix.needsUpdate=true;}
 const glassMat=new THREE.MeshStandardMaterial({color:'#bcd6e2',transparent:true,opacity:.28,roughness:.05,metalness:.1,depthWrite:false});X.own.push(glassMat);
 const bedBox=X.base(new THREE.BoxGeometry(1,1,1));X.own.push(bedBox);
 X.WORLD_TIMES.lap("fin");
 return {setInspeccion,updateInteriors,cuartosDeLote,pisoJuego,armarInterior,floorAt,elevatorAt,updateElevators,updateLeaves,spawn,collide,groundAt,where,setNight,dispose,fronts,get ocultoFn(){return ocultoFn;},set ocultoFn(v){ocultoFn=v;},get activeKey(){return activeKey;},set activeKey(v){activeKey=v;},get clock(){return clock;},set clock(v){clock=v;},get cerradoFn(){return cerradoFn;},set cerradoFn(v){cerradoFn=v;},get trancadaFn(){return trancadaFn;},set trancadaFn(v){trancadaFn=v;},get vistaFn(){return vistaFn;},set vistaFn(v){vistaFn=v;},get verPortales(){return verPortales;},set verPortales(v){verPortales=v;},get portalesMesh(){return portalesMesh;}};}
