// LA CARGA DEL MUNDO, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearCarga(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {generateBlueprint} from '../../engine/blueprint.js';
import {entregaDe} from '../../engine/entrega.js';
import {CELL,buildWorld,EYE} from '../../lib/world3d.js';
import {buildVehicle,createTraffic} from '../../lib/traffic3d.js';
import {ISLA3D,buildIsland} from '../../lib/island3d.js';
import {createCitizens,createIslandFolk} from '../../lib/citizens3d.js';
import {createBarrios} from '../../lib/barrios3d.js';
import {paredesDeLaCiudad} from '../../engine/muros.js';
import {paredesDeCasas} from '../../engine/casas-muros.js';
import {createRecuadro} from '../../lib/recuadro3d.js';
import {createCasas} from '../../lib/casas3d.js';
import {createHouses} from '../../lib/vivienda3d.js';
import {crearNiebla} from '../../lib/niebla3d.js';
import {dibujarPlano,revisarContrato,revisarSuelo,revisarAndenes} from '../../lib/plano3d.js';
import * as THREE from 'three';
import {createAnimals} from '../../lib/animals3d.js';
import {createIndoor} from '../../lib/indoor3d.js';
import {etiquetar,filasDeCapas} from '../../lib/capas3d.js';
import {createAcciones} from '../../lib/acciones3d.js';
import {cargarEstado} from '../../lib/estadoGuardado.js';
import {aberturasDeCasas,vistaDesde} from '../../engine/portales.js';
import {abiertas,puertaClave} from '../../engine/estadoMundo.js';
import {cerradurasDe,adentroCerrado,puertaTrancadaEn,trancada} from '../../engine/propiedad.js';
import {viviendaDePropiedad} from '../../engine/duenos.js';
import {createColorPlano} from '../../lib/colorPlano3d.js';
import {aparecerEn,sitiosDe} from '../../engine/aparecer.js';
import {createMapaPintable} from '../../lib/grafitis3d.js';
import {drawWorldStage} from '../../lib/drawPlan.js';
import {makeCharacter,moveCharacter} from '../../lib/characters3d.js';
import {ALCANCE} from '../../engine/medidas.js';

export function crearCarga(X){
function load(ready=null){
 const L0=performance.now();let Lp=L0;const lap=n=>{const t=performance.now();(X.tiempos.mundo||(X.tiempos.mundo={}))[n]=Math.round(t-Lp);Lp=t;};
if(X.world){X.scene.remove(X.world.group);X.world.dispose();X.barrios?.dispose();X.casas?.dispose();X.viviendas?.dispose();X.crowd.dispose();X.traffic.dispose();X.island.dispose();X.folk.dispose();X.planoVista?.dispose();X.indoor?.dispose();X.animals?.dispose();}
 X.cerraduras=null;
 // La ciudad del plano por etapas (/generador): el 3D dibuja sus edificios tal cual.
 const want={seed:X.seed.value,team:X.team.value,parks:X.parks};X.plan=ready&&ready.seed===want.seed&&ready.team===want.team?ready:generateBlueprint(want);
 // (2026-11-21, Miguel: la ciudad se muestra como se vende, con las viviendas vacías —engine/entrega.js—: sólo el baño y
 // la cocina)
 if(!X.plan.entrega){const entero=X.plan.entero;X.plan=entregaDe(X.plan);if(entero)Object.defineProperty(X.plan,'entero',{value:entero,enumerable:false});/* (la entrega copia el plano: su `entero` —el del cascarón— sigue con él) */}
 X.balcones.clear();X.OCULTO_.hermLote=null;
 X.city=X.plan.map;lap('plano');let vs=7;const vr=()=>((vs=(vs*9301+49297)%233280)/233280);
 // (prueba: el plano con sólo sus lotes —renumerados: el 3D supone que el número de cada lote es su lugar en la lista—, y
 // nada dibujado a más de 2 casillas de ellos)
 let vacio=null;
 if(X.PRUEBA){X.plan={...X.plan,lots:X.PRUEBA_LOTES.map(id=>X.plan.lots.find(L=>L.id===id)).filter(Boolean).map((L,i)=>({...L,id:i}))};const ps=X.plan.lots.flatMap(L=>L.parts),M=2*CELL;
  const x0=Math.min(...ps.map(p=>p.x))-M,z0=Math.min(...ps.map(p=>p.y))-M,x1=Math.max(...ps.map(p=>p.x+p.w))+M,z1=Math.max(...ps.map(p=>p.y+p.h))+M;
  vacio=new Uint8Array(X.city.W*X.city.H);for(let y=0;y<X.city.H;y++)for(let x=0;x<X.city.W;x++){const cx=(x+.5)*CELL,cz=(y+.5)*CELL;if(cx<x0||cx>x1||cz<z0||cz>z1)vacio[y*X.city.W+x]=1;}}
 X.world=buildWorld(X.city,{plan:X.plan,vacio,downtown:X.downtown,nature:X.nature,vehicle:type=>buildVehicle(type,vr,X.carModels),furniture:X.furniture||X.office?{...(X.furniture||{}),...(X.office||{})}:null,arboles:!X.CIUDAD_LIMPIA,mobiliario:!X.plan.equipamiento});lap('ciudad');
 // (con el plano, faroles, bancas, cebras, árboles… los pone su contrato —plano3d.js—: ni la ciudad, ni la isla ni los barrios los ponen por su cuenta)
 ISLA3D.faroles=!X.plan.equipamiento;
 // La gente de la calle: la misma cantidad que en el prototipo (crowd por jugador, los dos equipos).
 X.crowd=createCitizens(X.world,{count:Math.max(0,Math.min(2000,+X.route.query.gente||0)),/* (?gente=N —2026-11-29, la medida de cuántos personajes aguanta la ciudad—: N caminantes de más; sin eso, 0) *//* (la gente de la calle es la de la sociedad: sociedad3d.js) */seed:X.seed.value,templates:X.characters,seats:X.world.benchSeats});X.world.group.add(X.crowd.group);lap('gente calle');
 X.traffic=createTraffic(X.world,{seed:X.seed.value,models:X.carModels,plan:X.plan});X.world.group.add(X.traffic.group);lap('tráfico');
 // La isla alrededor: playa, montañas y mar; los pueblos, casas, senderos, globo y parapente salen del plano (etapa 9).
 X.island=buildIsland(X.city,{plan:X.plan,buildings:X.buildings,plants:X.plants,nature:X.nature,furniture:X.furniture||X.office?{...(X.furniture||{}),...(X.office||{})}:null});X.world.group.add(X.island.group);lap('isla');
 // Los barrios residenciales de las manzanas de la montaña: edificios como los de la ciudad, con su parque alrededor.
 X.barrios=createBarrios(X.PRUEBA?{...X.plan,isla:{...X.plan.isla,barrios:[]}}:X.plan,{downtown:X.downtown,nature:X.nature,furniture:X.furniture||X.office?{...(X.furniture||{}),...(X.office||{})}:null,ocultar:X.island.rampaEn,mobiliario:!X.plan.equipamiento});X.world.group.add(X.barrios.group);lap('barrios');
 // La gente de la isla rodea los edificios de los barrios (y los árboles y faroles de sus jardines).
 // Las casas de las manzanas de la montaña, con su jardín.
 // (los grafitis guardados en el plano —'fuga.grafitis', engine/grafiti.js—: cada uno, en su paño de muro)
 // (2026-11-21: vienen de la base —lib/pinturaGuardada.js—, conciliados con las paredes de este plano; llegan cuando llegan)
 // (el recuadro de la pared que se pinta —lib/recuadro3d.js; 2026-11-24, Miguel: «cuando paso por una pared, quiero ver un
 // recuadro donde podré hacer pixel art»—; una pared de adentro que da a otra zona del mismo departamento abierto no es pared)
 /* (las de los edificios, del plano ENTERO aunque la ciudad sea el cascarón —lib/capas3d.js planoCascaron `entero`—: las mismas que conoce el servidor de murales; en el cascarón, sólo las de afuera —adentro no hay nada—) */const todasLasParedes=[...(X.plan.entero?paredesDeLaCiudad(X.plan.entero).filter(w=>w.clase==='exterior'||X.plan.lots[w.lote]?.armado/* (y las de adentro del edificio armado: el de mi propiedad) */):paredesDeLaCiudad(X.plan)),...paredesDeCasas(X.plan)];/* (y las de las casas del monte —engine/casas-muros.js—) */X.paredesCasa=new Map(todasLasParedes.filter(w=>w.casa!=null).map(w=>[w.numero,w]));X.paredes=todasLasParedes;X.paredFija=X.paredBajo=null;X.cajasLotes=X.plan.lots.flatMap(L=>L.levels?.length?(L.parts||[]).map(p=>({id:L.id,x0:p.x,x1:p.x+p.w,z0:p.y,z1:p.y+p.h,y1:L.floors*3+(X.world.lots.get(L.id)?.raise||0)+.6})):[]);X.recuadro?.dispose();X.recuadro=createRecuadro(todasLasParedes,{abierta:w=>{if(w.clase!=='interior')return false;const L=X.plan.lots[w.lote],lv=L?.levels?.[w.nivel],q=lv?.rooms.find(r=>r.id===w.cuarto);if(!q||q.unit==null)return false;
  const x=w.c.x-w.n[0]*.3,z=w.c.z-w.n[1]*.3;return lv.rooms.some(r=>r!==q&&r.unit===q.unit&&r.abierto&&q.abierto&&x>r.x&&x<r.x+r.w&&z>r.y&&z<r.y+r.h);}});X.world.group.add(X.recuadro.group);X.pared.value=null;/* (la proyección de la cuadrícula: se viste lo que ya hay; lo que se arme después, al pintar) */requestAnimationFrame(()=>X.recuadro?.vestir(X.scene));
 X.grafitis?.dispose();X.grafitis=null;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;X.cargarPintura();
 X.casas=createCasas(X.PRUEBA?{...X.plan,isla:{...X.plan.isla,casas:[]}}:X.plan,{nature:X.nature,nature2:X.nature2,rampaEn:X.island.rampaEn});X.world.group.add(X.casas.group);X.world.piezas?.agregar(X.casas.piezas,X.casas.refrescarPiezas);/* (el jardín de cada casa —cerca, buzón, caminito, lo plantado en su lote—, al catálogo, con su casa) */lap('casas');
 // Las casas armadas (vivienda3d.js): se entra, se sube y se ve por las ventanas.
 X.viviendas=createHouses((X.PRUEBA?[]:X.plan.isla?.casas||[]).filter(c=>c.spec).map(X.itemDeCasa),{kit:X.kitCasas()});X.world.group.add(X.viviendas.group);X.world.piezas?.agregar(X.viviendas.piezas,X.viviendas.refrescarPiezas);/* (las casas, al catálogo —lib/piezas3d.js—) */lap('viviendas');
 // (lo que queda entero detrás de la niebla no se dibuja: las casas del monte, por baldosas —niebla3d.js—)
 X.niebla=crearNiebla([X.viviendas.group]);// (el plano se suma al dibujarlo, más abajo)
 // La vegetación y el equipamiento del plano, por el contrato del 2D con el 3D (src/engine/contrato3d.js): cada cosa en
 // su lugar, con su giro y su medida, sobre el suelo del 3D. window.__contrato.revisar() compara lo dibujado con el plano.
 // (el suelo: el piso que hay justo encima del terreno —adentro de una casa del monte, su planta baja; afuera, el terreno—)
 const sueloPlano=(x,z)=>{const g=groundHere(x,z,0);return groundHere(x,z,g+1);};
 X.planoVista=dibujarPlano(X.plan,{kits:{nature2:X.nature2,plants:X.plants},suelo:sueloPlano});X.world.group.add(X.planoVista.group);X.world.piezas?.agregar(X.planoVista.piezas,X.planoVista.refrescarPiezas);/* (cada farol, semáforo y banca del plano, una fila del catálogo —2026-11-28—) */lap('plano 3d');X.niebla=crearNiebla([X.viviendas.group,X.planoVista.group]);
 {const pv=X.planoVista;window.__contrato={esperado:pv.esperado,registro:pv.registro,choques:pv.choques,collide:pv.collide,revisar:()=>revisarContrato(pv.esperado,pv.registro),
  // suelo(n): n puntos al azar (fijo) por zona caminable —calles del monte, playa, monte natural, veredas de la ciudad—
  suelo:(n=300)=>{let q=7;const rnd=()=>(q=(q*16807)%2147483647)/2147483647,cs=X.plan.isla.cells,pts=[],W=X.world.size;
   for(let i=0;i<n;i++){const c=cs[Math.floor(rnd()*cs.length)],x=(c.x+rnd())*CELL,z=(c.y+rnd())*CELL,t=c.carretera?'calle monte':c.zona==='playa'?'playa':c.zona==='montaña'&&!c.lote?'monte':c.zona==='pradera'&&!c.lote?'pradera':null;if(t)pts.push([t,x,z]);}
   const enLote=(x,z)=>X.plan.lots.some(L=>L.parts.some(p=>x>=p.x&&x<=p.x+p.w&&z>=p.y&&z<=p.y+p.h));// (plan.map.kind no marca los lotes)
   for(let i=0;i<n/3;i++){const x=rnd()*W.w,z=rnd()*W.h,k=X.city.kind[Math.floor(z/CELL)*X.city.W+Math.floor(x/CELL)];if((k===0||k===1)&&!enLote(x,z))pts.push(['ciudad',x,z]);}
   return revisarSuelo({scene:X.scene,suelo:(x,z)=>groundHere(x,z,0),puntos:pts});},
  // andenes(): lo de la vereda, sobre el andén dibujado (no en el asfalto)
  andenes:()=>{const meshes=[];X.scene.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&o.visible&&!o.material?.transparent)meshes.push(o);});const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),W=X.world.size;
   const arriba=(x,z)=>{const g=groundHere(x,z,0);ray.set(new THREE.Vector3(x,g+1.5,z),down);const h=ray.intersectObjects(meshes,false)[0];return h?h.point.y:null;};
   const ejes=(X.plan.isla?.carreteras||[]).filter(c=>c.tipo==='grilla'&&c.puntos).flatMap(c=>c.puntos.slice(1).map((b,i)=>({a:c.puntos[i],b})));
   return revisarAndenes({esperado:pv.esperado,plan:X.plan,ejes,arriba,enCiudad:(x,z)=>x>=0&&z>=0&&x<=W.w&&z<=W.h,pisoCiudad:(x,z)=>X.world.floorAt(x,z,0)});}};}
 X.island.portal=X.casas.portal;// por la puerta de la cerca de los lotes
 X.island.jardin=X.casas.jardin;// los vecinos también visitan los jardines
 X.island.visita=X.viviendas.visita;// …y entran a las casas armadas a sentarse en el sofá o a acostarse en una cama
 X.island.sueloCasa=(x,z,feet)=>X.viviendas.floorAt(x,z,feet??X.island.ground(x,z)+.4);// el piso de adentro (feet: la planta en que está)
 X.island.bloqueo=(x,z)=>{const g=X.island.ground(x,z);return X.casas.collide(x,z,.3)||X.viviendas.dentro(x,z,g+1)||X.viviendas.collide(x,z,.3,true,g)||X.barrios.dentro(x,z,g+1)||X.barrios.collide(x,z,.3,true,g);};
 // Y nadie aparece ni va a un lugar adentro de uno.
 {const spot0=X.island.spot;X.island.spot=(...a)=>{for(let i=0;i<20;i++){const q=spot0(...a);if(!q||!X.island.bloqueo(q.x,q.z))return q;}return null;};}
 // Gente en la isla (playa, montaña, casas): para que afuera de la ciudad tampoco se delate nadie por estar solo.
 X.folk=createIslandFolk(X.world,X.island,{count:X.CIUDAD_LIMPIA?0:Math.min(40,8+4*X.team.value),seed:X.seed.value,templates:X.characters});X.world.group.add(X.folk.group);lap('gente isla');
 // (los animales: del monte, de granja, perros con la gente y los de mar; animals3d.js)
 X.animals=createAnimals(X.world,X.island,X.crowd,X.animalKit,{seed:X.seed.value});X.world.group.add(X.animals.group);lap('animales');
 // (la gente de adentro de los edificios: todavía nadie, la ciudad va sola —CIUDAD_LIMPIA—)
 X.indoor=createIndoor(X.world,{civil:X.CIUDAD_LIMPIA?[]:X.characters,police:[],seed:X.seed.value});X.world.group.add(X.indoor.group);lap('adentro');
 // (LAS CAPAS —capas3d.js, 2026-11-26, Miguel: «poder desarmar la ciudad de forma fácil»—: cada sistema con la suya; lo de adentro de
 // cada uno ya trae la propia)
 etiquetar(X.crowd.group,'gente');etiquetar(X.folk.group,'gente');etiquetar(X.traffic.group,'trafico');etiquetar(X.island.group,'isla');etiquetar(X.barrios.group,'barrios');
 // (la calle, los árboles, la isla y los barrios, al catálogo —capas3d filasDeCapas—: una fila por farol, banca, árbol… con su lugar)
 for(const raiz of [X.world.group,X.island?.group,X.barrios?.group].filter(g=>g&&(g===X.world.group||g.parent!==X.world.group))){const F=filasDeCapas(raiz);X.world.piezas?.agregar(F.filas,F.refrescar);}
 etiquetar(X.recuadro.group,'pintura');etiquetar(X.casas.group,'casas:jardines');etiquetar(X.viviendas.group,'casas');etiquetar(X.animals.group,'animales');etiquetar(X.indoor.group,'gente');
 X.scene.add(X.world.group);X.sinDeLaDireccion();
makeAvatar();lap('muñeco');
 // (las casas del 3D: sólo las que tienen plano de casa)
 const conPlano=(X.plan.isla?.casas||[]).map((c,i)=>c.spec?i:-1).filter(i=>i>=0);
 X.acciones=createAcciones({plan:X.plan,world:X.world,player:X.player,avatar:()=>X.avatar,viviendas:()=>X.viviendas,alVentana:(k,abierta)=>X.anotar('ventanas',k,abierta)});X.accionTexto.value='';
 // (lo que quedó abierto la última vez en esta ciudad: las ventanas, por su clave; las puertas, por su lugar)
 X.estado=cargarEstado(X.seed.value,X.team.value);X.armarSalones();X.armarCalcasCiudad();
 // (lo que se ve por las aberturas lo decide el motor —engine/portales.js—: la cámara y lo abierto, del estado del mundo)
 // (2026-11-22, Miguel: «sí, las casas»: con las aberturas de las casas del monte —engine/portales.js aberturasDeCasas—; lo que
 // da para ellas lo aplica vistaCasas: sus vidrios marcados y, de cada casa, sólo los cuartos que se ven —la casa donde está la
 // cámara, entera—)
 const deCasas=X.viviendas?aberturasDeCasas(X.viviendas.houses):[];
 const vistaCasas=(v,cam)=>{if(!X.viviendas?.setInteriores)return;const sel=new Map(),ci=X.viviendas.houseAt(cam.position.x,cam.position.z);
  if(ci!=null&&X.viviendas.dentro(cam.position.x,cam.position.z,cam.position.y))sel.set(ci,null);
  for(const a of v.vistas){if(a.casa==null||sel.has(a.casa)&&sel.get(a.casa)===null)continue;if(!a.cuarto){sel.set(a.casa,null);continue;}const ids=sel.get(a.casa)||new Set();ids.add(a.cuarto.id);sel.set(a.casa,ids);}
  X.viviendas.setInteriores(sel);
  const m=new Map();if(X.verPortales)for(const [l,k] of [[v.vistas,'rojo'],[v.tapadas,'azul'],[v.chicas||[],'amarillo']])for(const a of l)if(a.casa!=null&&a.tipo==='ventana')m.set(a.clave,k);X.viviendas.setMarcas(m);};
 {const e=new THREE.Euler();X.world.setVista?.(cam=>{e.setFromQuaternion(cam.quaternion,'YXZ');const v=vistaDesde(X.plan,{x:cam.position.x,y:cam.position.y,z:cam.position.z,yaw:e.y,pitch:e.x,fov:cam.fov,aspect:cam.aspect,alto:X.renderer?.domElement?.clientHeight||innerHeight},{ventanas:abiertas(X.estado,'ventanas'),puertas:abiertas(X.estado,'puertas')},deCasas);vistaCasas(v,cam);return v;});}
 for(const k of abiertas(X.estado,'ventanas'))if(/^c\d+:v/.test(k))X.viviendas?.setVentana?.(k,true);else X.world.cortina?.(k,false);
 for(const k of abiertas(X.estado,'puertas')){const [x,z,y]=k.split(',').map(Number),p=puertasCerca(x,z,y,.4).find(q=>puertaClave(q)===k);if(p&&!p.abierta&&!p.trancada?.())alternarPuerta(p,false);}
 // (2026-11-22: en el paseo, toda vivienda está cerrada hasta que se compre —engine/propiedad.js—: su puerta trancada y lo
 // de adentro sin armar)
 // (?portales=1: las aberturas marcadas desde el arranque)
 if(X.route.query.portales!=null){X.world.portales?.(true);X.barrios.portales?.(true);X.verPortales=true;}
 if(!X.PRUEBA){const R=cerradurasDe(X.plan);trancar(R,conPlano);X.cerradoAlPasear=adentroCerrado(X.plan,R);X.world.setCerrados?.(X.cerradoAlPasear);}
 // (compilar los shaders ya, en paralelo, en vez de a la primera vez que cada cosa aparece en cámara: eso eran los tirones
 // al girar o al entrar a un edificio)
 // (2026-11-22, Miguel: «al entrar al 3D sigo teniendo un flash de cambio de color»: el color plano se ponía recién en
 // el bucle, después de compilar con los materiales de color, y los primeros cuadros salían con color. Ahora se pone acá,
 // antes de compilar: lo que se compila y lo primero que se ve ya es de color plano)
 X.colorPlano||(X.colorPlano=createColorPlano());X.colorPlano.aplicar(X.world.group);
 X.renderer.compileAsync?.(X.scene,X.camera).catch(()=>{});
 // (en la ciudad sola se aparece donde dice el plano —engine/aparecer.js—: el sitio del andén con menos gente. Todavía no
 // hay gente de verdad, así que es el más cercano al centro; cuando la haya, se le pasa acá)
 if(!X.PRUEBA){const a=aparecerEn(X.plan,[],{sitios:sitiosDe(X.plan)});if(a.ok)X.world.spawn={...X.world.spawn,x:a.x,z:a.z};}
 Object.assign(X.player,{x:X.world.spawn.x,z:X.world.spawn.z,feet:X.world.groundAt(X.world.spawn.x,X.world.spawn.z),vy:0});
 // (?pintables=1: sobre las fachadas cercanas, blanco lo que se pinta y gris lo que no —lib/grafitis3d.js—)
 X.mapaPint?.dispose();X.mapaPint=null;if(X.route.query.pintables!=null){X.mapaPint=createMapaPintable(X.plan,{x:X.player.x,z:X.player.z,radio:+X.route.query.pintables>1?+X.route.query.pintables:90});X.world.group.add(X.mapaPint.group);}
 if(X.PRUEBA){const L=X.plan.lots[0],d=L?.levels?.[0]?.doors?.find(d=>d.street);
  if(d){const mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2,h=Math.abs(d.y1-d.y0)<1e-6,adentro=L.parts.some(p=>(h?mx:mx+.5)>p.x&&(h?mx:mx+.5)<p.x+p.w&&(h?mz+.5:mz)>p.y&&(h?mz+.5:mz)<p.y+p.h),s=adentro?-1:1,
   ox=h?0:s,oz=h?s:0;X.world.spawn={x:mx+ox*2.5,z:mz+oz*2.5,yaw:Math.atan2(ox,oz)};Object.assign(X.player,{x:X.world.spawn.x,z:X.world.spawn.z,feet:X.world.groundAt(X.world.spawn.x,X.world.spawn.z)});}}
 X.euler.set(-.05,X.world.spawn.yaw,0);X.camera.quaternion.setFromEuler(X.euler);
 if(X.drone.value){Object.assign(X.dronePos,{x:X.world.spawn.x,y:30,z:X.world.spawn.z});X.euler.x=-.6;X.camera.quaternion.setFromEuler(X.euler);}
 X.world.setNight(X.night.value);X.traffic.setNight(X.night.value);X.island.setNight(X.night.value);X.barrios.setNight(X.night.value);X.viviendas.setNight(X.night.value);X.lightClock=0;
 // El minimapa: el mundo entero del plano (la isla, el monte con sus carreteras y casas, y la ciudad), el mismo de
 // /generador en la etapa de lotes. mapOff es la esquina de la isla, en casillas (queda negativa: la ciudad no es el origen).
 X.baseMap=document.createElement('canvas');const o=drawWorldStage(X.baseMap,X.plan,{cell:X.MAP_CELL,stage:3,fronts:false});X.mapOff={x:o.x0,y:o.y0};
 X.router.replace({query:{...X.route.query,jugadores:X.team.value,ciudad:X.seed.value}});
}
// Las puertas de las viviendas: la altura de cada una (el piso del apartamento o el de la casa) y las trancadas, que
// frenan al jugador a esa altura y cuyas hojas no se abren solas. Sólo abre el dueño.
function trancar(R,conPlano){X.cerraduras=R;
 for(const p of R.puertas){if(p.lote!=null)p.y=(X.world.lots.get(p.lote)?.raise||0)+(p.nivel||0)*3+.02;else{const h=X.viviendas?.houses?.[conPlano.indexOf(p.casa)];if(h)p.y=h.y+(h.plan.FLOOR0||0);}}
 const f=(x,z,y)=>!!X.cerraduras&&puertaTrancadaEn(X.cerraduras,x,z,y);X.world.setTrancadas?.(f);X.viviendas?.setTrancadas?.(f);X.island?.setTrancadas?.(f);}
// LO MÍO, ABIERTO (2026-11-29, engine/duenos.js): la puerta de la vivienda de cada propiedad mía deja de estar trancada (las demás siguen)
function ponerDuenos(duenos,yo){const R=X.cerraduras;if(!R)return 0;const mias=Object.keys(duenos||{}).filter(k=>duenos[k]===yo).map(viviendaDePropiedad).filter(Boolean),antes=[...R.abiertas].sort().join();
 R.abiertas=new Set(mias);if([...R.abiertas].sort().join()!==antes){X.cerradoAlPasear=adentroCerrado(X.plan,R);X.world.setCerrados?.(X.cerradoAlPasear);}return mias.length;}
const trancadoEn=(x,z,r,F)=>!!X.cerraduras&&trancada(X.cerraduras,x,z,r,F);
// (tFijo: con esa plantilla —al cambiarse de ropa, la misma persona con otra ropa—; si no, una al azar)
function makeAvatar(tFijo=null){
 if(X.avatar){X.scene.remove(X.avatar.holder);X.avatar.mixer.stopAllAction();X.avatar=null;}
 const lista=X.characters;if(!lista.length&&!tFijo)return;const t=tFijo||lista[Math.floor(Math.random()*lista.length)];X.avatar=makeCharacter(t,Math.random);X.avatar.lods=[];X.avatar.look=t.look;X.avatar.tpl=t;
 X.avatar.holder.visible=(X.third.value||fps.on)&&!X.drone.value;etiquetar(X.avatar.holder,'jugador');X.scene.add(X.avatar.holder);
 // La silueta: el mismo muñeco otra vez, de un color plano, dibujado sólo donde algo lo tapa (prueba de profundidad al
 // revés) y después de todo lo opaco. Así nunca se pierde detrás de una pared.
 // Pero la prueba al revés también da «tapado» contra el propio muñeco (la piel bajo la ropa, el casco bajo el pelo, las
 // caras de atrás) y la silueta salía a manchas encima de él. Por eso el muñeco se dibuja después de lo opaco y marca
 // en el stencil (1) los píxeles donde se ve; la silueta no se pinta ahí. Sus materiales son copias: los de la
 // plantilla los comparte la gente de la calle.
 X.avatar.holder.traverse(o=>{if(!o.isMesh||o.userData.silueta)return;o.renderOrder=998;X.avatar.fadeMats||(X.avatar.fadeMats=[]);
  o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();
  for(const m of [o.material].flat()){Object.assign(m,{stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp});X.avatar.fadeMats.push(m);}});
 X.avatar.holder.traverse(o=>{if(!o.isSkinnedMesh||o.userData.silueta)return;const m=new THREE.MeshBasicMaterial({color:'#f2c14e',transparent:true,opacity:.55,depthFunc:THREE.GreaterDepth,depthWrite:false,fog:false,stencilWrite:true,stencilRef:1,stencilFunc:THREE.NotEqualStencilFunc,stencilZPass:THREE.KeepStencilOp});
  (X.avatar.silMats||(X.avatar.silMats=[])).push(m);const sil=new THREE.SkinnedMesh(o.geometry,m);sil.bind(o.skeleton,o.bindMatrix);sil.userData.silueta=true;sil.renderOrder=999;sil.frustumCulled=false;sil.castShadow=false;sil.position.copy(o.position);sil.quaternion.copy(o.quaternion);sil.scale.copy(o.scale);o.parent.add(sil);
  sil.onBeforeRender=()=>{if(sil.geometry!==o.geometry)sil.geometry=o.geometry;};});
 if(X.view.value==='primera'){fps.on=true;fps.enter();}}
function otherCity(){X.seed.value=X.pickCity(X.team.value);load();}
function setTeam(t){X.team.value=t;X.seed.value=X.pickCity(t);load();}

// El piso: el de la ciudad adentro (con sus veredas); afuera, el terreno de la isla.
// Dentro de la ciudad el piso depende de a qué altura se viene (planta baja, escalera o un piso de arriba).
const groundHere=(x,z,feet=0)=>{const sz=X.world.size;if(x>=0&&z>=0&&x<=sz.w&&z<=sz.h)return X.world.floorAt(x,z,feet);const b=X.barrios?.floorAt(x,z,feet)??X.viviendas?.floorAt(x,z,feet);return b??X.island.ground(x,z,feet);};
// ---------- Primera persona, como un shooter (2026-10-14) ----------
// Lo que hacen los FPS (Call of Duty y compañía): un FOV propio (75°) que se abre unos grados al correr, suave; el
// balanceo al caminar en ocho —arriba-abajo al paso y de lado a medio paso—, chico para no marear; la cámara se inclina
// apenas al moverse de costado; al caer de un salto, un golpe que se recupera con resorte. Y el cuerpo propio visible
// («full body awareness»): el muñeco va debajo de la cámara mirando hacia donde se mira, sin la cabeza (el hueso Head a
// escala 0 se lleva pelo y sombrero), así al mirar abajo se ven el pecho, las piernas y los pies caminando.
const FPS_FOV=75,FPS_RUN_FOV=83,FPS_NEAR=.05;
const fps={on:false,fov:FPS_FOV,roll:0,dip:0,dipV:0,amp:0,head:null,arms:[],sil:[],
 enter(){if(!X.avatar)return;X.avatar.holder.visible=true;this.head=null;this.sil=[];this.arms=[];X.avatar.holder.traverse(o=>{if(o.isBone&&/^Head$/.test(o.name))this.head=o;if(o.userData.silueta){o.visible=false;this.sil.push(o);}});X.camera.near=FPS_NEAR;X.camera.updateProjectionMatrix();
 },
 leave(){if(this.head)this.head.scale.setScalar(1);for(const b of this.arms)b.scale.setScalar(1);this.arms=[];for(const o of this.sil)o.visible=true;this.sil=[];X.camera.near=.15;X.camera.fov=72;this.fov=FPS_FOV;X.camera.rotation.z=0;X.camera.updateProjectionMatrix();},
 step(dt,moving,landed){
  const run=moving&&X.player.run,e=new THREE.Euler().setFromQuaternion(X.camera.quaternion,'YXZ');
  // (la amplitud del balanceo entra y sale con el movimiento, para que no salte al arrancar o frenar)
  this.amp+=((moving&&X.player.ground?(run?1.4:1):0)-this.amp)*Math.min(1,dt*8);
  const by=Math.abs(Math.sin(X.player.bob))*.05*this.amp,bx=Math.sin(X.player.bob*.5)*.035*this.amp*(run?1.2:1);
  // (el golpe al caer: un resorte amortiguado)
  if(landed)this.dipV-=landed*2.2;this.dipV+=(-this.dip*90-this.dipV*14)*dt;this.dip+=this.dipV*dt;
  // (inclinación de costado: A/D, como mucho 1,5°)
  const side=(X.keys.has('KeyD')||X.keys.has('ArrowRight')?1:0)-(X.keys.has('KeyA')||X.keys.has('ArrowLeft')?1:0);
  this.roll+=(-side*.026-this.roll)*Math.min(1,dt*6);
  const goal=run?FPS_RUN_FOV:FPS_FOV;this.fov+=(goal-this.fov)*Math.min(1,dt*10);if(Math.abs(X.camera.fov-this.fov)>.01){X.camera.fov=this.fov;X.camera.updateProjectionMatrix();}
  const fx=-Math.sin(e.y),fz=-Math.cos(e.y),rx=Math.cos(e.y),rz=-Math.sin(e.y);
  X.camera.position.set(X.player.x+rx*bx,X.player.feet+EYE-by+this.dip,X.player.z+rz*bx);
  X.camera.rotation.set(e.x,e.y,this.roll,'YXZ');
  // El cuerpo: debajo de la cámara, un poco atrás (la cámara queda a la altura de los ojos, delante del cuello) y mirando
  // hacia donde se mira.
  // (al mirar abajo el cuerpo se corre más atrás: si no, se ve el cuello desde arriba en vez del pecho y los pies)
  if(X.avatar){const h=X.avatar.holder,back=.14+.3*Math.max(0,-e.x-.3);h.visible=true;h.position.set(X.player.x-fx*back,X.player.feet,X.player.z-fz*back);h.rotation.y=e.y+Math.PI;
   moveCharacter(X.avatar,moving?(run?'run':'walk'):'idle',moving?(run?X.RUN:X.WALK)/3.5:0,dt);if(this.head)this.head.scale.setScalar(1e-4);for(const b of this.arms)b.scale.setScalar(1e-4);}
 },
 };
// Un paso del jugador (mx, mz: lo que avanza en este cuadro), con los choques. (ayudaEsquinas: en false, como antes —para
// comparar en las pruebas: __demo.ayudaEsquinas—)
let ayudaEsquinas=true;
// Las puertas que se abren y cierran con E (2026-10-18): las de los edificios, los barrios, las casas del monte y las de
// la isla, cerca de (x, z) a la altura de los pies (cada una: {cx, cz, cy, seg, a, abierta, alternar, trancada}).
function puertasCerca(x,z,F,r=1.5){return [...(X.world?.puertasCerca?.(x,z,F,r)||[]),...(X.barrios?.puertasCerca?.(x,z,F,r)||[]),...(X.viviendas?.puertasCerca?.(x,z,F,r)||[]),...(X.island?.puertasCerca?.(x,z,F,r)||[])];}
// la más cercana que se puede abrir o cerrar (no las trancadas: esas se fuerzan)
function puertaParaE(){let best=null,bd=1.3;for(const p of puertasCerca(X.player.x,X.player.z,X.player.feet,1.6)){if(p.trancada())continue;const d=distSeg(X.player.x,X.player.z,p.seg);if(d<bd){bd=d;best=p;}}return best?{p:best,d:bd}:null;}
// (todas las hojas de esa puerta —la doble de calle tiene dos—: abiertas o cerradas juntas)
// (y se anota en el estado del mundo: queda así al volver —anotar=false al reponer lo guardado—)
function alternarPuerta(p,anota=true){const on=!p.abierta;for(const q of puertasCerca(p.cx,p.cz,p.cy,.3))if(Math.hypot(q.cx-p.cx,q.cz-p.cz)<.1&&q.abierta!==on)q.alternar();if(anota)X.anotar('puertas',puertaClave(p),on);}
const distSeg=(x,z,[ax,az,bx,bz])=>{const dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l));return Math.hypot(ax+dx*t-x,az+dz*t-z);};
// (¿hay una pared en (x, z) a la altura del jugador? la ciudad, los barrios, las casas y sus cercas)
const enPared=(x,z)=>X.world.collide(x,z,X.RADIUS,false,X.player.feet)||X.barrios.collide(x,z,X.RADIUS,false,X.player.feet)||X.viviendas.collide(x,z,X.RADIUS,false,X.player.feet)||X.casas.collide(x,z,X.RADIUS);
function caminar(mx,mz){
 // Si ya está metido en algo (una persona, un contenedor, un vehículo), puede moverse libremente hasta salir: sólo
 // las paredes lo frenan. Si no, nada se atraviesa.
 // Afuera de la ciudad se camina por la isla: playa, agua baja, praderas y montañas (no el agua honda ni el vacío).
 const up=X.player.feet>1,F=X.player.feet;
 // (2026-10-16: lo que queda más alto que ALCANCE —el salto más un escalón, la misma regla que los muebles del 2D— no se
 // sube caminando: el muro de una terraza del monte frena; antes se subía cualquier altura de a poco)
 const alto=(x,z)=>groundHere(x,z,F)>F+ALCANCE;
 // (una puerta cerrada —menos de 60 % abierta— frena como una pared: su hoja, de la bisagra a la otra punta)
 const cerradas=puertasCerca(X.player.x,X.player.z,F,2.5).filter(p=>p.choque!==false&&p.a<.6),puertaEn=(x,z)=>cerradas.some(p=>distSeg(x,z,p.seg)<X.RADIUS);
 const blocked=(x,z)=>alto(x,z)||puertaEn(x,z)||X.divisionEn(x,z,X.RADIUS,F)||trancadoEn(x,z,X.RADIUS,F)||!X.island.walkable(x,z,F)||X.world.collide(x,z,X.RADIUS,true,F)||!!X.planoVista?.collide(x,z,X.RADIUS,F)||X.barrios.collide(x,z,X.RADIUS,true,F)||X.viviendas.collide(x,z,X.RADIUS,true,F)||X.casas.collide(x,z,X.RADIUS)||X.indoor.blocks(x,z,X.RADIUS,F)||!up&&(X.crowd.blocks(x,z,X.RADIUS)||X.folk.blocks(x,z,X.RADIUS)||X.traffic.blocks(x,z,X.RADIUS,F));
 const hit=blocked(X.player.x,X.player.z)?(x,z)=>alto(x,z)||trancadoEn(x,z,X.RADIUS,F)||!X.island.walkable(x,z,F)||X.world.collide(x,z,X.RADIUS,false,F)||X.barrios.collide(x,z,X.RADIUS,false,F)||X.viviendas.collide(x,z,X.RADIUS,false,F)||X.casas.collide(x,z,X.RADIUS):blocked;
 // De a un eje por vez: así se resbala por las paredes en vez de quedar pegado. (2026-10-18, Miguel: «por los pasillos
 // angostos es difícil entrar y salir de una casa»): si así casi no avanza —trabado contra el canto de un marco o una
 // esquina—, el mismo paso girado de a 15° hasta 75°: uno de los dos lados queda libre y se mete por la puerta. Contra una
 // pared de frente no resbala: girado hasta 75° sigue entrando en ella.
 const x=X.player.x,z=X.player.z;if(!hit(x+mx,z))X.player.x+=mx;if(!hit(X.player.x,z+mz))X.player.z+=mz;
 if(!ayudaEsquinas||(X.player.x-x)**2+(X.player.z-z)**2>.09*(mx*mx+mz*mz))return;
 for(const a of [.26,.52,.79,1.05,1.31])for(const sg of [1,-1]){const c=Math.cos(a),sn=Math.sin(a)*sg,k=Math.max(.5,c),rx=(mx*c-mz*sn)*k,rz=(mx*sn+mz*c)*k;if(!hit(x+rx,z+rz)){X.player.x=x+rx;X.player.z=z+rz;return;}}}
 return {ponerDuenos,fps,puertaParaE,caminar,enPared,groundHere,alternarPuerta,load,puertasCerca,otherCity,setTeam,get ayudaEsquinas(){return ayudaEsquinas;},set ayudaEsquinas(v){ayudaEsquinas=v;}};}
