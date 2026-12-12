/* LAS PARTES DE LA CIUDAD, PASO A PASO (2026-12-12, Miguel: «sí, dale, arranca» —armar la ciudad desde la entrada—). Lo que antes armaba
   views/demo/carga.js load de un tirón —la calle, la isla, los barrios, los jardines y las casas del monte, y lo del plano (árboles,
   faroles…)—, con lo único que necesita: el plano y los modelos. Sin la escena ni la vista: así lo arma igual la ciudad (carga.js) que la
   entrada mientras se elige (lib/precarga.js), y la ciudad toma lo que la entrada ya armó.
   armarCiudad es un generador: entrega el nombre de cada paso al terminarlo —la ciudad lo corre de seguido; la entrada, un paso por cada
   rato libre del navegador— y al final devuelve {world, island, barrios, casas, viviendas, planoVista}.
   modelos: {buildings, downtown, plants, nature, nature2, furniture, office, casa2, tienda} (la oficina ya junta Casa2 y Tienda:
   juntarOficina). */
import {buildWorld} from '../../lib/world3d.js';
import {ISLA3D,buildIsland} from '../../lib/island3d.js';
import {createBarrios} from '../../lib/barrios3d.js';
import {createCasas} from '../../lib/casas3d.js';
import {createHouses} from '../../lib/vivienda3d.js';
import {dibujarPlano} from '../../lib/plano3d.js';
import {entregaDe,specDeCasa} from '../../engine/entrega.js';

// (la ciudad se muestra como se vende —engine/entrega.js—; la entrega copia el plano: su `entero`, el del cascarón, sigue con él)
export function entregado(plan){if(plan.entrega)return plan;const entero=plan.entero,p=entregaDe(plan);if(entero)Object.defineProperty(p,'entero',{value:entero,enumerable:false});return p;}
// (los muebles de Casa2 van con los de oficina, C2_*, y la comida de Tienda, F_*)
export const juntarOficina=(office,casa2,tienda)=>{let o=office;if(casa2)o={...(o||{}),...casa2};if(tienda)o={...(o||{}),...tienda};return o;};
export const kitDeCasas=M=>M.furniture||M.casa2?{...(M.furniture||{}),...(M.casa2||{}),...(M.tienda||{})}:null;
// (una casa del monte como la dibuja el 3D)
export const itemDeCasa=c=>({spec:specDeCasa(c),x:c.x,y:c.nivel,z:c.z,ry:c.ry});
// (el suelo de lo armado: el piso de la ciudad adentro de ella; afuera, el de los barrios o las casas, o el terreno de la isla)
export const sueloDe=P=>(x,z,feet=0)=>{const sz=P.world.size;if(x>=0&&z>=0&&x<=sz.w&&z<=sz.h)return P.world.floorAt(x,z,feet);const b=P.barrios?.floorAt(x,z,feet)??P.viviendas?.floorAt(x,z,feet);return b??P.island.ground(x,z,feet);};

export function* armarCiudad(plan,M,{limpia=true,prueba=false,vacio=null}={}){
 const furniture=M.furniture||M.office?{...(M.furniture||{}),...(M.office||{})}:null,P={};
 P.world=buildWorld(plan.map,{plan,vacio,downtown:M.downtown,nature:M.nature,furniture,arboles:!limpia,mobiliario:!plan.equipamiento});yield 'ciudad';
 // (con el plano, faroles, bancas, cebras, árboles… los pone su contrato —plano3d.js—: ni la ciudad, ni la isla ni los barrios los ponen por su cuenta)
 ISLA3D.faroles=!plan.equipamiento;
 // La isla alrededor: playa, montañas y mar; los pueblos, casas, senderos, globo y parapente salen del plano (etapa 9).
 P.island=buildIsland(plan.map,{plan,buildings:M.buildings,plants:M.plants,nature:M.nature,furniture});P.world.group.add(P.island.group);yield 'isla';
 // Los barrios residenciales de las manzanas de la montaña: edificios como los de la ciudad, con su parque alrededor.
 P.barrios=createBarrios(prueba?{...plan,isla:{...plan.isla,barrios:[]}}:plan,{downtown:M.downtown,nature:M.nature,furniture,ocultar:P.island.rampaEn,mobiliario:!plan.equipamiento});P.world.group.add(P.barrios.group);yield 'barrios';
 // Las casas de las manzanas de la montaña, con su jardín (cerca, buzón, caminito, lo plantado en su lote: al catálogo, con su casa)
 P.casas=createCasas(prueba?{...plan,isla:{...plan.isla,casas:[]}}:plan,{nature:M.nature,nature2:M.nature2,rampaEn:P.island.rampaEn});P.world.group.add(P.casas.group);P.world.piezas?.agregar(P.casas.piezas,P.casas.refrescarPiezas);yield 'casas';
 // Las casas armadas (vivienda3d.js): se entra, se sube y se ve por las ventanas (al catálogo —lib/piezas3d.js—)
 P.viviendas=createHouses((prueba?[]:plan.isla?.casas||[]).filter(c=>c.spec).map(itemDeCasa),{kit:kitDeCasas(M)});P.world.group.add(P.viviendas.group);P.world.piezas?.agregar(P.viviendas.piezas,P.viviendas.refrescarPiezas);yield 'viviendas';
 // La vegetación y el equipamiento del plano, por el contrato del 2D con el 3D (src/engine/contrato3d.js), sobre el suelo del 3D: el piso que
 // hay justo encima del terreno —adentro de una casa del monte, su planta baja; afuera, el terreno— (cada farol, semáforo y banca, una fila
 // del catálogo)
 const suelo=sueloDe(P),sueloPlano=(x,z)=>{const g=suelo(x,z,0);return suelo(x,z,g+1);};
 P.planoVista=dibujarPlano(plan,{kits:{nature2:M.nature2,plants:M.plants},suelo:sueloPlano});P.world.group.add(P.planoVista.group);P.world.piezas?.agregar(P.planoVista.piezas,P.planoVista.refrescarPiezas);yield 'plano 3d';
 return P;}
