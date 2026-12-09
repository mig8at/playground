/* Plantas de la isla de /demo: el «Ultimate Crops Pack» de Quaternius (CC0, public/models/Cultivos). Cada planta viene
   en cuatro etapas (_1 a _4: de brote a crecida) y el fruto cosechado (_Crop, que no se usa acá). Sin texturas: el color
   de cada parte va en su .mtl. Se cargan una vez y se dibujan con instancias (una malla por modelo y material). */
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js';
await MeshoptSimplifier.ready;
const ALTO_PLANTA=12;// (m: hasta dónde llega una planta —la palmera—, para el rayo de la oclusión de afuera)
import {REEMPLAZOS,kitModel} from './objetos3d.js';
import {detalleConNiebla,umbralDetalle,nivelDetalle,PANTALLA,pixelesDe,nivelPorPixeles} from './niebla-detalle.js';

const BASE='/models/Cultivos/';
// Sus colores, a pleno sol y con sombras, quedan algo oscuros (los troncos casi negros): se aclaran un poco.
const LIFT=1.3;
export const PLANTS=['PalmTree_3','PalmTree_4','Apple_4','Orange_4','BushBerries_4','Corn_3','Corn_4','Wheat_4','Lettuce_4','Carrot_4','Tomato_4',
 'Pumpkin_4','Watermelon_4','Flower_3','Flower_4','Grass_2','Grass_3'];

function mtlColors(text){const out={};let name=null;for(const line of text.split('\n')){const p=line.trim().split(/\s+/);
 if(p[0]==='newmtl')name=p[1];else if(p[0]==='Kd'&&name)out[name]=new THREE.Color().setRGB(+p[1],+p[2],+p[3],THREE.LinearSRGBColorSpace);}return out;}

// El paquete de naturaleza (public/models/Naturaleza): 4 árboles, 3 arbustos, 3 rocas y 3 matas de pasto, low poly.
export const NATURE=['Tree1','Tree2','Tree3','Tree4','Bush1','Bush2','Bush3','Rock1','Rock2','Rock3','Grass1','Grass2','Grass3'];
let natureCache=null;
export function loadNature(){
 if(natureCache)return natureCache;
 natureCache=loadSet('/models/Naturaleza/',NATURE,{lift:1.15,rock:'#9a948a'});
 return natureCache;
}
// Carga un grupo de OBJ con sus .mtl. Las rocas vienen una casi negra y otra blanca: se pintan del mismo gris piedra.
function loadSet(base,names,{lift=1,rock=null,scale=null}={}){const loader=new OBJLoader(),models={},text=u=>fetch(u).then(r=>r.ok?r.text():Promise.reject(u));
 return Promise.all(names.map(n=>Promise.all([text(base+n+'.obj'),text(base+n+'.mtl')]).then(([o,m])=>{
  const colors=mtlColors(m),obj=loader.parse(o.replace(/^l .*$/gm,'')),parts=[];obj.updateMatrixWorld(true);
  obj.traverse(c=>{if(!c.isMesh)return;const mats=(Array.isArray(c.material)?c.material:[c.material]).map(x=>{
   const col=rock&&/^Rock/.test(n)?new THREE.Color(rock):(colors[x.name]||new THREE.Color('#7a9a50')).clone().multiplyScalar(lift);
   const mm=new THREE.MeshStandardMaterial({color:col,roughness:.9,flatShading:true,side:THREE.DoubleSide});mm.name=x.name;return mm;});
   parts.push({geometry:c.geometry,materials:mats.length>1?mats:mats[0]});});
  models[n]={parts,box:new THREE.Box3().setFromObject(obj),scale:scale?.[n]??scale?.default};}).catch(()=>{}))).then(()=>Object.keys(models).length?models:null);}

// La naturaleza más detallada (public/models/Naturaleza2, «Ultimate Nature» de Quaternius): árboles de 1.350 a 2.950
// triángulos (los de Naturaleza, ~400), arbustos, flores, plantas, rocas con musgo. Vienen oscuros: se aclaran.
export const NATURE2=['CommonTree_1','CommonTree_2','CommonTree_3','CommonTree_4','CommonTree_5','BirchTree_1','BirchTree_2','BirchTree_3','BirchTree_5',
 'CommonTree_Autumn_3','CommonTree_Autumn_4','BirchTree_Autumn_2','Bush_1','Bush_2','BushBerries_1','BushBerries_2','Flowers','Plant_1','Plant_2','Plant_3','Plant_5',
 'Rock_Moss_1','Rock_Moss_2','Rock_Moss_3','TreeStump_Moss','Grass_Short'];
let nature2Cache=null;
export function loadNature2(){if(!nature2Cache)nature2Cache=loadSet('/models/Naturaleza2/',NATURE2,{lift:1.85});return nature2Cache;}
// Muebles y objetos de las casas (public/models/Casa): sólo los que se usan. Escala del paquete: ×0,52 (una puerta de 2,2 m).
export const FURNITURE=['Door_1','Door_2','Door_4','Door_6','Couch_Small2','Table_RoundSmall','Chair_1','Chair_2','Carpet_1','Carpet_Round',
 'Kitchen_Fridge','Kitchen_Sink','Kitchen_Oven','Kitchen_2Drawers','Houseplant_3','Houseplant_6','Houseplant_8','Light_Ceiling1','Light_Ceiling3',
 'Light_Floor1','Shelf_1','NightStand_1','NightStand_2','Drawer_1','Couch_Medium2','Drawer_2','Shelf_2','Houseplant_1','Houseplant_7','Chair_3',
 'Kitchen_Cabinet1','Light_Floor3','Trashcan_Small1',
 // El baño, las camas y la repisa (del mismo paquete; se sumaron el 2026-10-10).
 'Bathroom_Toilet','Bathroom_Sink','Bathroom_Mirror1','Bathroom_Shower1','Bathroom_Bathtub','Bathroom_WashingMachine','Bed_King','Bed_Single','Bed_Bunk','Bookshelf'];
let furnitureCache=null;
export function loadFurniture(){if(!furnitureCache)furnitureCache=loadSet('/models/Casa/',FURNITURE,{scale:{default:.52}});return furnitureCache;}
// Las casas armadas (vivienda3d.js): los muebles, todas las puertas (menos la 8, de 2.600 triángulos) y las ventanas.
export const HOUSE_KIT=[...new Set([...FURNITURE,'Door_3','Door_5','Door_7','Door_9','Door_Double','Window_Large1','Window_Large2','Window_Small1','Window_Small2','Window_Small3',
 'Window_Round1','Window_Round2','Window_Round3','Kitchen_Cabinet1'])];
let houseKitCache=null;
// (los modelos pesados que reemplaza el catálogo de objetos —REEMPLAZOS— no se cargan: se arman de sus piezas)
const withCatalog=(names,models)=>{if(!models)return models;for(const n of names)if(REEMPLAZOS[n])models[n]=kitModel(...REEMPLAZOS[n]);return models;};
export function loadHouseKit(){if(!houseKitCache)houseKitCache=loadSet('/models/Casa/',HOUSE_KIT.filter(n=>!REEMPLAZOS[n]),{scale:{default:.52}}).then(m=>withCatalog(HOUSE_KIT,m));return houseKitCache;}

// Muebles de Casa2 (public/models/Casa2, 2026-10-12): libreros con libros, mesas de centro, lámparas de pie, sillones,
// sillas, camas, armarios, floreros. Vienen sin colores (el .mtl trae el mismo gris en todo y sin texturas: se
// perdieron al exportar) pero con nombres de material que dicen qué es cada parte: el color sale del nombre. Miran
// hacia +x (el respaldo y la cabecera en −x): se giran −90° para que miren hacia +z como los demás paquetes. Y vienen
// en proporciones chicas: cada uno con su escala (la cama, 2 m de largo; la silla, ~0,95 m de alto…). Se guardan
// como «C2_<nombre>» (Oficina tiene nombres iguales).
const CASA2_SCALE={Bed:1.47,BedKing:1.4,BookCase:1.3,BookCaseBooks:1.3,BookCaseLarge:1.3,BookCaseLargeBooks:1.3,Chair:.95,ChairCushioned:.95,ChairHandle:1.2,
 Closet:1.3,Closet2:1.3,CoffeeTable:1.4,CoffeeTable2:1.4,Lamp:1.5,Lamp2:1.5,Plant:2,Sofa:1.3,SofaDouble:1.3,SofaLong:1.3,Stool:1.3,Table:1.2,Vase:1.2,Vase2:1.2};
const CASA2_COLOR=[[/^DarkWood/,'#6e4b33'],[/^Wood/,'#b98a5e'],[/^DarkBrown/,'#4f3727'],[/^Sheets/,'#efe9de'],[/^White/,'#f4f2ec'],[/^Green/,'#5f9147'],[/^Red/,'#b8432f'],
 [/^Metal/,'#3d4146'],[/^Top/,'#f3e2bf'],[/^Pages/,'#efe5cc'],[/^Cover2/,'#b8432f'],[/^Cover3/,'#3d6f9e'],[/^Cover4/,'#4f8a55'],[/^Sofa/,'#7d8ea6'],[/^Vase/,'#c9704a']];
let casa2Cache=null;
export function loadCasa2(){if(casa2Cache)return casa2Cache;const loader=new OBJLoader(),models={},rot=new THREE.Matrix4().makeRotationY(-Math.PI/2);
 // (las bibliotecas las arma el catálogo de objetos: no se cargan)
 casa2Cache=Promise.all(Object.keys(CASA2_SCALE).filter(n=>!REEMPLAZOS['C2_'+n]).map(n=>fetch('/models/Casa2/'+n+'.obj').then(r=>r.ok?r.text():Promise.reject(n)).then(o=>{
  const obj=loader.parse(o.replace(/^l .*$/gm,'')),parts=[];obj.updateMatrixWorld(true);
  obj.traverse(c=>{if(!c.isMesh)return;const geo=c.geometry.clone().applyMatrix4(rot);c.geometry=geo;const mats=(Array.isArray(c.material)?c.material:[c.material]).map(x=>{
    const col=(CASA2_COLOR.find(([re])=>re.test(x.name))||[0,'#9a8f84'])[1],mm=new THREE.MeshStandardMaterial({color:col,roughness:.85,flatShading:true,side:THREE.DoubleSide});mm.name=x.name;return mm;});
   parts.push({geometry:geo,materials:mats.length>1?mats:mats[0]});});
  models['C2_'+n]={parts,box:new THREE.Box3().setFromObject(obj),scale:CASA2_SCALE[n]};}).catch(()=>{}))).then(()=>Object.keys(models).length?withCatalog(Object.keys(CASA2_SCALE).map(n=>'C2_'+n),models):null);
 return casa2Cache;}

// La comida y la cocina (public/models/Tienda, 2026-10-12): frutas, pizzas, hamburguesas, platos, ollas… Vienen a
// escalas muy distintas (la pizza mide 3,4 unidades y el rollo de sushi 0,3): cada uno se lleva a su medida real (el
// lado más largo, en metros). Los colores salen de su .mtl (Kd, lineales). Se guardan como «F_<nombre>».
const TIENDA_SIZE={Pizza:.34,Pizza_Slice:.17,Pizza_Burned:.34,Plate:.26,Plate2:.26,Plate_Square:.24,Soda:.12,Burger:.11,BurgerLarge:.13,Cheeseburger:.11,
 DoubleCheeseburger:.13,Fries:.13,KetchupMustard:.19,KetchupBottle:.2,MustardBottle:.2,MayoBottle:.2,BurgerPatty_Cooked:.1,BurgerPatty_Raw:.1,Burger_Bread:.11,
 Cheese_Singles:.09,Hotdog:.18,Bottle1:.28,Bottle2:.28,Tomato:.07,Lettuce_Whole:.16,Mushroom:.05,Pepper_Red:.09,Pepper_Green:.09,Apple:.08,Banana:.18,
 Orange:.08,Bread:.28,Croissant:.13,Donut1:.1,Cupcake:.08,CookingPot:.3,FryingPan:.4,Jar_Large:.2,Steak:.2,Fish:.3,CookingPot_Soup:.28,
 Bread_Slice:.1,Donut2:.1,Donut3:.1,Donut4:.1,Pancakes_Stack:.16,Waffle:.14,IceCream_1:.11,IceCream_2:.11,IceCream_3:.11,IceCream_4:.11,IceCream_Cone:.17,
 IceCream_Cone2:.17,Popsicle_Chocolate:.15,Popsicle_Strawberry:.15,Popsicle_Multiple:.18,Apple_Green:.08,Avocado:.1,Coconut:.14,Carrot:.16,Broccoli:.14,Eggplant:.18,
 Pumpkin:.3,Turnip:.1,Sushi_Nigiri1:.07,Sushi_Nigiri2:.07,Sushi_NigiriOctopus:.07,Sushi_Roll1:.045,Sushi_Roll2:.045,Sashimi_Salmon:.08,Sashimi_Salmon2:.08,
 Chopsticks:.22,SoySauce:.1,Lettuce:.15};
let tiendaCache=null;
export function loadTienda(){if(tiendaCache)return tiendaCache;const loader=new OBJLoader(),models={};
 const kd=t=>{const m={};let cur=null;for(const l of t.split('\n')){const w=l.trim().split(/\s+/);if(w[0]==='newmtl')cur=w[1];else if(w[0]==='Kd'&&cur)m[cur]=new THREE.Color().setRGB(+w[1],+w[2],+w[3]);}return m;};
 tiendaCache=Promise.all(Object.keys(TIENDA_SIZE).map(n=>Promise.all(['.obj','.mtl'].map(e=>fetch('/models/Tienda/'+n+e).then(r=>r.ok?r.text():Promise.reject(n)))).then(([o,mtl])=>{
  const obj=loader.parse(o.replace(/^l .*$/gm,'')),cols=kd(mtl),parts=[];obj.updateMatrixWorld(true);
  obj.traverse(c=>{if(!c.isMesh)return;const mats=(Array.isArray(c.material)?c.material:[c.material]).map(x=>{const mm=new THREE.MeshStandardMaterial({color:cols[x.name]||new THREE.Color('#b0a090'),roughness:.7,flatShading:true});mm.name=x.name;return mm;});
   parts.push({geometry:c.geometry,materials:mats.length>1?mats:mats[0]});});
  const box=new THREE.Box3().setFromObject(obj),sz=box.getSize(new THREE.Vector3());
  models['F_'+n]={parts,box,scale:TIENDA_SIZE[n]/Math.max(sz.x,sz.y,sz.z)};}).catch(()=>{}))).then(()=>Object.keys(models).length?models:null);
 return tiendaCache;}

// Muebles de oficina (public/models/Oficina): más detallados. Cada uno con su escala (vienen a tamaños distintos). Además,
// 'HospitalBed': la cama individual repintada de blanco y gris claro, para el hospital.
const OFFICE_SCALE={Desk:.85,Chair:.85,OfficeChair:.85,Table:.85,Table2:.85,Stool:.85,Bookcase:.6,Bookcase_Books:.6,Closet:.68,ShortCloset:.68,
 NightStand:.95,BedDouble:.5,BedTwin:.5,Sofa:.55,Sofa2:.55,Sofa3:.55,Sofa_individual:.55};
let officeCache=null;
export function loadOffice(){
 if(officeCache)return officeCache;
 // (2026-10-12: el escritorio, la silla de oficina, el archivador, la mesa de noche y la cama de hospital son los del
 // catálogo de objetos, de 120 a 400 triángulos en vez de 2.000 a 4.700; la cama gemela —3.684— tampoco se carga: sólo
 // era el respaldo de cama_s y la base de la de hospital)
 const names=[...Object.keys(OFFICE_SCALE),'HospitalBed'];
 officeCache=loadSet('/models/Oficina/',Object.keys(OFFICE_SCALE).filter(n=>!REEMPLAZOS[n]&&n!=='BedTwin'),{scale:OFFICE_SCALE,lift:1.15}).then(m=>withCatalog(names,m));
 return officeCache;
}

let cache=null;
export function loadPlants(){
 if(cache)return cache;const loader=new OBJLoader(),models={};
 const text=u=>fetch(u).then(r=>r.ok?r.text():Promise.reject(u));
 cache=Promise.all(PLANTS.map(n=>Promise.all([text(BASE+n+'.obj'),text(BASE+n+'.mtl')]).then(([o,m])=>{
  const colors=mtlColors(m),obj=loader.parse(o.replace(/^l .*$/gm,'')),parts=[];obj.updateMatrixWorld(true);
  obj.traverse(c=>{if(!c.isMesh)return;const mats=(Array.isArray(c.material)?c.material:[c.material]).map(x=>
   Object.assign(new THREE.MeshStandardMaterial({color:(colors[x.name]||new THREE.Color('#7a9a50')).clone().multiplyScalar(LIFT),roughness:.85,flatShading:true,side:THREE.DoubleSide}),{name:x.name}));
   parts.push({geometry:c.geometry,materials:mats.length>1?mats:mats[0]});});
  models[n]={parts,box:new THREE.Box3().setFromObject(obj)};}).catch(()=>{})))
  .then(()=>Object.keys(models).length?models:null);
 return cache;
}

// items: {x,y,z,ry,s}. Una InstancedMesh por pieza del modelo (con sus materiales por grupo).
// tint (opcional): un tono por instancia que multiplica el color del modelo (para que no salgan todos iguales).
export function plantInstances(kit,name,items,group,{shadow=true}={}){
 const m=kit?.[name];if(!m||!items.length)return 0;const o=new THREE.Object3D();
 for(const p of m.parts){const im=new THREE.InstancedMesh(p.geometry,p.materials,items.length);
  const c=new THREE.Color();items.forEach((it,i)=>{o.position.set(it.x,it.y,it.z);o.rotation.set(0,it.ry||0,0);o.scale.set(it.sx??it.s??1,it.sy??it.s??1,it.sz??it.sx??it.s??1);o.updateMatrix();im.setMatrixAt(i,o.matrix);if(it.tint)im.setColorAt(i,c.set(it.tint));});
  im.castShadow=shadow;im.receiveShadow=true;im.computeBoundingSphere();group.add(im);}
 return items.length;
}

// Lo mismo, pero cada planta se puede descartar sola (2026-10-16, «sólo dibujar lo que se ve»): con una InstancedMesh por
// pieza, la esfera que la envuelve es la ciudad entera y el motor nunca descarta nada —eran dos tercios de lo que se
// dibujaba—. Una BatchedMesh por pieza y por material (no acepta varios materiales): three.js descarta por cámara cada
// planta, y setCeldas apaga las de las casillas que no se ven (engine/visibles.js, desde adentro de un edificio).
// Devuelve {setCeldas(celdas|null, W, S), n}.
// LOS NIVELES DE UNA PLANTA (2026-11-22, Miguel: «cuando me alejo se nota mucho el cambio, parecen bolas los árboles… que se
// reduzcan los polígonos del árbol original, que se mantenga la silueta y se pierda un poco la parte corrugada»). Antes, más
// allá de 45 m cada planta se cambiaba por una pieza a mano —un tronco y una copa de 20 caras—: un salto brusco. Ahora la
// versión de lejos es EL MISMO modelo simplificado (meshoptimizer: junta los vértices que se pueden juntar con el menor error
// en la forma, así que la silueta queda y se va el detalle chico), en dos pasos: NIVELES_PLANTA. Las tres geometrías van en la
// misma malla por lotes de cada material y cada planta cambia la suya según la distancia (con margen para no titilar).
// (2026-11-22, Miguel: «no me gusta cómo se van cambiando los árboles mientras camino; la eliminación de polígonos no es
// viable, se ve al caminar cómo cambian y es ruido molesto… GTA carga un solo árbol y lo ubica en varios lugares»): las plantas
// ya comparten un solo modelo por especie (la malla por lotes guarda la geometría una vez y, por planta, sólo su lugar, su
// giro y su tamaño). Lo que se veía eran los tres cambios de geometría a 25, 50 y 90 m. Ahora cada planta va ENTERA hasta
// ENTERA_HASTA m —donde la niebla de día ya la tapó del todo (DemoView: fog.far 240 a pie)— y sólo más allá cambia a la
// versión liviana (LIVIANA, del modelo): a pie nunca se ve el cambio; desde el dron, que corre la niebla, de lejos sí sirve.
// Medido desde la calle (ciudad 1): 351 mil triángulos de árbol a la vista con el árbol entero hasta 240 m, contra 71 mil con
// los tres cambios, sobre ~1,76 millones del cuadro.
export const PLANTA_LEJOS={enteraHasta:240,liviana:.08,vuelve:.95,niebla:.7};
// (CON LA NIEBLA —2026-11-24, Miguel: «aprovechar la neblina, a lo lejos, donde no se muestra… que no se renderice»—: la liviana entra donde la
// niebla ya tapa PLANTA_LEJOS.niebla —el 70 %— de lo que hay detrás —con la niebla de día a pie, 45 a 240 m: desde 182 m—; ahí el cambio de
// la planta entera a la liviana no se nota. Antes entraba a fog.far, y a pie nunca. DemoView lo llama al cambiar la niebla)
// (PROGRESIVO Y SÓLO EN LA NIEBLA —2026-11-24, Miguel: «entre el verde y el blanco… de forma progresiva hacia afuera»—: ya no un salto a la
// liviana, sino los tres pasos de RATIOS_PLANTA en los umbrales de niebla-detalle.js —el 70, el 80 y el 90 % de la niebla—; enteraHasta queda
// como el primero, para lo que lo lea)
export const RATIOS_PLANTA=[1,.45,.18,.08];
export function plantasConNiebla(near,far){if(!(far>near))return;detalleConNiebla(near,far);PLANTA_LEJOS.enteraHasta=umbralDetalle(1);}
// (los niveles de los personajes —characters3d, personajes3d—: siguen con sus cuatro pasos)
export const NIVELES_PLANTA=[{ratio:1,desde:0},{ratio:.45,desde:25},{ratio:.18,desde:50},{ratio:.08,desde:90}],VUELVE_PLANTA=.85;// (2026-11-22: el tercer paso, 8 % desde 90 m —Miguel: «agrega el tercer paso»—)
// (los índices de una parte, simplificados a ratio de sus triángulos: se juntan antes los vértices repetidos —los de las
// costuras de normales— para que el simplificador vea una sola malla)
function simplificar(posAttr,idx,ratio){if(ratio>=1)return idx;const n=posAttr.count,pos=new Float32Array(n*3);for(let i=0;i<n;i++){pos[i*3]=posAttr.getX(i);pos[i*3+1]=posAttr.getY(i);pos[i*3+2]=posAttr.getZ(i);}
 // (soldar por posición y compactar: el simplificador no reduce nada si quedan vértices repetidos sin usar; el resultado vuelve a
 // los índices del modelo, que conserva sus atributos)
 const remap=MeshoptSimplifier.generatePositionRemap(pos,3),uso=[...new Set(Array.from(idx,i=>remap[i]))],nuevo=new Map(uso.map((v,k)=>[v,k])),p2=new Float32Array(uso.length*3);
 uso.forEach((v,k)=>p2.set(pos.subarray(v*3,v*3+3),k*3));const i2=Uint32Array.from(idx,i=>nuevo.get(remap[i]));
 const meta=Math.max(12,Math.floor(idx.length*ratio/3)*3),[out]=MeshoptSimplifier.simplify(i2,p2,3,Math.min(meta,i2.length),.1,[]);
 return out.length>=12?Uint32Array.from(out,k=>uso[k]):idx;}
// LOS CARTELES DE LEJOS (impostores; 2026-11-24, Miguel: «sí, pruébalos»): en el último paso de la niebla —donde ya tapa el 90 %— la planta
// no se dibuja con su malla sino con una FOTO suya —tomada una vez por modelo, de costado, sobre fondo transparente— pegada a un rectángulo
// que gira para mirar a la cámara sobre su eje vertical: dos triángulos en vez de cientos. Una BatchedMesh de carteles por modelo y material,
// con la misma visibilidad por planta, el mismo tinte y el mismo tamaño. La foto necesita el renderer: plantBatched deja el trabajo pendiente
// y DemoView llama hacerImpostores(renderer) al dibujar; hasta entonces el último paso es la malla liviana. IMPOSTORES.brillo sigue a la luz
// del día (DemoView pintarLuz): la foto se tomó con luz de mediodía y de noche se oscurece con la escena.
export const IMPOSTORES={on:true,res:128,brillo:{value:new THREE.Color(1,1,1)}};
// (la luz de la foto: la del mediodía del juego —DemoView, dia—; brilloDeLuz da cuánto de esa luz hay ahora)
export const LUZ_FOTO={hemi:'#e3eef8',suelo:'#8a8170',hemiI:1.25,sol:'#fff1dc',solI:2.6};
// (con el color de cada luz: de noche la del cielo es azul oscuro y su intensidad sola no dice cuánto alumbra)
const _h=new THREE.Color(),_s=new THREE.Color(),_ref=new THREE.Color();
export function brilloDeLuz(hemi,sol){_ref.set(LUZ_FOTO.hemi).multiplyScalar(LUZ_FOTO.hemiI).add(_s.set(LUZ_FOTO.sol).multiplyScalar(.5*LUZ_FOTO.solI));
 const b=IMPOSTORES.brillo.value.copy(hemi.color).multiplyScalar(hemi.intensity).add(_h.copy(sol.color).multiplyScalar(.5*sol.intensity));b.r/=_ref.r;b.g/=_ref.g;b.b/=_ref.b;}
const pendientes=[],fotos=new Map();
// (cada pendiente espera unos cuadros: que el color plano —colorPlano3d— ya haya cambiado los materiales de las plantas, y la foto salga con ellos)
export function hacerImpostores(renderer){if(!pendientes.length)return 0;let n=0;for(let i=pendientes.length-1;i>=0;i--){const f=pendientes[i];if(++f.edad<4)continue;pendientes.splice(i,1);f(renderer);n++;}return n;}
function fotoDe(m,partes,renderer){let F=fotos.get(m);if(F)return F;
 const box=new THREE.Box3();for(const p of partes){p.geo.computeBoundingBox();box.union(p.geo.boundingBox);}
 const sz=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3()),w=Math.max(sz.x,sz.z,.01),h=Math.max(sz.y,.01);
 const W=IMPOSTORES.res,H=Math.min(W*2,Math.max(16,Math.round(W*h/w))),rt=new THREE.WebGLRenderTarget(W,H,{samples:4});
 const sc=new THREE.Scene();sc.add(new THREE.HemisphereLight(LUZ_FOTO.hemi,LUZ_FOTO.suelo,LUZ_FOTO.hemiI));const sol=new THREE.DirectionalLight(LUZ_FOTO.sol,LUZ_FOTO.solI);sol.position.set(.55,.72,.6);sc.add(sol);
 for(const p of partes)sc.add(new THREE.Mesh(p.geo,p.mat));
 const cam=new THREE.OrthographicCamera(-w/2,w/2,h/2,-h/2,.01,w*6+20);cam.position.set(c.x,c.y,c.z+w*3+5);cam.lookAt(c);
 const antes=renderer.getRenderTarget(),cc=renderer.getClearColor(new THREE.Color()),ca=renderer.getClearAlpha(),sm=renderer.shadowMap.enabled;
 renderer.shadowMap.enabled=false;renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(sc,cam);renderer.setRenderTarget(antes);renderer.setClearColor(cc,ca);renderer.shadowMap.enabled=sm;
 const geo=new THREE.PlaneGeometry(w,h);geo.translate(0,box.min.y+h/2,0);
 const mat=new THREE.MeshBasicMaterial({map:rt.texture,alphaTest:.5,side:THREE.DoubleSide});
 mat.onBeforeCompile=sh=>{sh.uniforms.uBrillo=IMPOSTORES.brillo;
  sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>',`vec4 centro=vec4(0.,0.,0.,1.);vec2 esc=vec2(1.);
   #ifdef USE_BATCHING
    centro=batchingMatrix*centro;esc=vec2(length(batchingMatrix[0].xyz),length(batchingMatrix[1].xyz));
   #endif
   vec4 mvPosition=modelViewMatrix*centro;vec3 arriba=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),l=cross(arriba,vec3(0.,0.,1.));
   vec3 lado=length(l)>1e-3?normalize(l):vec3(1.,0.,0.);mvPosition.xyz+=lado*transformed.x*esc.x+arriba*transformed.y*esc.y;
   gl_Position=projectionMatrix*mvPosition;`);
  sh.fragmentShader=sh.fragmentShader.replace('void main() {','uniform vec3 uBrillo;\nvoid main() {').replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=uBrillo;');};
 mat.customProgramCacheKey=()=>'cartel-planta';mat.userData.plano=true;/* (ya es de color plano: colorPlano3d no lo cambia) */
 fotos.set(m,F={geo,mat,rt,w,h});return F;}
export function plantBatched(kit,name,items,group,{shadow=true,capa=null}={}){
 const m=kit?.[name];if(!m||!items.length)return null;const o=new THREE.Object3D(),c=new THREE.Color(),todas=[];
 for(const p of m.parts){const g=p.geometry,mats=Array.isArray(p.materials)?p.materials:[p.materials],grupos=g.groups?.length?g.groups:[{start:0,count:g.index?g.index.count:g.attributes.position.count,materialIndex:0}];
  for(const gr of grupos){const mat=mats[gr.materialIndex??0]||mats[0];if(!mat)continue;
   // (la parte de la geometría de ese material, con todos sus vértices y sólo sus triángulos; y sus versiones simplificadas)
   const idx=g.index?g.index.array.slice(gr.start,gr.start+gr.count):Uint32Array.from({length:gr.count},(_,i)=>gr.start+i);
   const subs=RATIOS_PLANTA.map(ratio=>({ratio})).map(N=>{const sub=new THREE.BufferGeometry();for(const [k,a] of Object.entries(g.attributes))sub.setAttribute(k,a);sub.setIndex(new THREE.BufferAttribute(simplificar(g.attributes.position,idx,N.ratio),1));return sub;});
   const bm=new THREE.BatchedMesh(items.length,g.attributes.position.count*subs.length,subs.reduce((t,x)=>t+x.index.count,0),mat);bm.sortObjects=!!mat.transparent;const gids=subs.map(x=>bm.addGeometry(x)),ids=[];
   items.forEach(it=>{const iid=bm.addInstance(gids[0]);o.position.set(it.x,it.y,it.z);o.rotation.set(0,it.ry||0,0);o.scale.set(it.sx??it.s??1,it.sy??it.s??1,it.sz??it.sx??it.s??1);o.updateMatrix();bm.setMatrixAt(iid,o.matrix);if(it.tint)bm.setColorAt(iid,c.set(it.tint));ids.push(iid);});
   bm.castShadow=shadow;bm.receiveShadow=true;bm.name='plantas';if(capa)bm.userData.capa=capa;bm.userData.niveles=subs.map(x=>x.index.count/3);group.add(bm);todas.push({bm,ids,gids,geo:subs[0]});}}
 let antes=null,celdasW=0,celdasH=Infinity,fuera=null;const nivel=new Uint8Array(items.length),MAXK=RATIOS_PLANTA.length-1;
 // (el cartel: en el último nivel, si ya está la foto)
 let cartel=null;const enCartel=i=>!!cartel&&nivel[i]===MAXK;
 const mostrar=i=>{const v=!!vis[i],c=enCartel(i);for(const {bm,ids} of todas)bm.setVisibleAt(ids[i],v&&!c);if(cartel)cartel.bm.setVisibleAt(cartel.ids[i],v&&c);};
 if(IMPOSTORES.on)pendientes.push(Object.assign(renderer=>{const F=fotoDe(m,todas.map(t=>({geo:t.geo,mat:t.bm.material})),renderer),bm=new THREE.BatchedMesh(items.length,F.geo.attributes.position.count,F.geo.index.count,F.mat),gid=bm.addGeometry(F.geo),ids=[];
  bm.name='plantas (carteles)';if(capa)bm.userData.capa=capa;bm.castShadow=false;bm.receiveShadow=false;bm.frustumCulled=false;
  items.forEach(it=>{const iid=bm.addInstance(gid);o.position.set(it.x,it.y,it.z);o.rotation.set(0,0,0);o.scale.set(it.sx??it.s??1,it.sy??it.s??1,it.sx??it.s??1);o.updateMatrix();bm.setMatrixAt(iid,o.matrix);if(it.tint)bm.setColorAt(iid,c.set(it.tint));bm.setVisibleAt(iid,false);ids.push(iid);});
  group.add(bm);cartel={bm,ids};items.forEach((it,i)=>{if(nivel[i]===MAXK)mostrar(i);});},{edad:0}));
 // (lo que queda fuera de la grilla del plano —las palmeras de la playa— ningún rayo de la grilla lo marca: lo decide `fuera`
 // —engine/visibles.js visibilidadFuera: la niebla, el ángulo y si la ciudad lo tapa—, y sin ella se queda prendido. 2026-11-23)
 let ve=null;// (ve: ¿se ve? —fn(x, z, alto)— sobre TODAS las plantas, adentro o afuera de la grilla: las de la isla. setVe)
 const enCelda=it=>{if(ve&&!ve(it.x,it.z,it.y+ALTO_PLANTA))return false;if(!antes)return true;const cx=Math.floor(it.x/6),cz=Math.floor(it.z/6);return cx<0||cz<0||cx>=celdasW||cz>=celdasH?(!fuera||fuera(it.x,it.z,it.y+ALTO_PLANTA)):antes.has(cz*celdasW+cx);};/* (2026-11-26, Miguel, en el dron: «los árboles de atrás se están escondiendo, pero están más altos que los edificios»: la punta de la planta es su suelo MÁS su alto —antes sólo su alto: un árbol de la ladera se miraba como si estuviera a nivel de la calle y un edificio lo tapaba—) */
 // (sólo se toca la que cambia: con las de la isla son miles por recálculo, y setVisibleAt en todas costaba milisegundos)
 const vis=new Uint8Array(items.length).fill(1);
 const aplicar=i=>{const v=enCelda(items[i])?1:0;if(v===vis[i])return;vis[i]=v;mostrar(i);};
 const setCeldas=(celdas,W,S=6,H=Infinity,fueraFn=null)=>{if(celdas===antes)return;antes=celdas;celdasW=W;celdasH=H;fuera=fueraFn;items.forEach((it,i)=>aplicar(i));};
 // (entera hasta el primer umbral de la niebla; más allá, un paso más liviana en cada umbral —niebla-detalle.js nivelDetalle, con margen—)
 // (en el dron —PANTALLA.activa—: por los píxeles que mide la planta, con su alto: el del modelo por su escala, y la distancia en 3D desde `y`)
 const altoModelo=(()=>{let y0=Infinity,y1=-Infinity;for(const p of m.parts){p.geometry.computeBoundingBox();y0=Math.min(y0,p.geometry.boundingBox.min.y);y1=Math.max(y1,p.geometry.boundingBox.max.y);}return isFinite(y1-y0)?y1-y0:4;})();
 const setLejos=(x,z,y=null)=>{const porPx=!!PANTALLA.activa&&y!=null;items.forEach((it,i)=>{const k=porPx?Math.max(nivelPorPixeles(pixelesDe(altoModelo*(it.sy??it.s??1),Math.hypot(it.x-x,(it.y||0)-y,it.z-z)),nivel[i],MAXK),nivelDetalle(Math.hypot(it.x-x,it.z-z),0,MAXK)):nivelDetalle(Math.hypot(it.x-x,it.z-z),nivel[i],MAXK);
   if(k!==nivel[i]){const era=enCartel(i);nivel[i]=k;for(const t of todas)t.bm.setGeometryIdAt(t.ids[i],t.gids[k]);if(enCartel(i)!==era)mostrar(i);}});};
 const setVe=fn=>{if(fn===ve)return;ve=fn;items.forEach((it,i)=>aplicar(i));};
 return {setCeldas,setLejos,setVe,n:items.length,meshes:todas.map(t=>t.bm),/* (para medir: cada planta, si se dibuja —en su malla o en su cartel— y en qué nivel) */estado:()=>items.map((it,i)=>({x:it.x,y:it.y,z:it.z,ve:!!vis[i],nivel:nivel[i]})),get cartel(){return cartel?.bm||null;},carteles:()=>cartel?items.filter((it,i)=>vis[i]&&enCartel(i)).length:0};}
// (compatibilidad: la distancia del último nivel)
export const LEJOS_PLANTA={lejos:PLANTA_LEJOS.enteraHasta,cerca:PLANTA_LEJOS.enteraHasta*PLANTA_LEJOS.vuelve};
