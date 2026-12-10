/* El plano de la ciudad por etapas (FUGA, 2026-10-10). La ciudad queda definida en los datos, de lo grande a lo chico,
   y cada etapa sale sólo de la semilla y de la etapa anterior: la misma semilla da siempre la misma ciudad.

     1. Ciudad      el tamaño según los jugadores (ciudad.js).
     2. Manzanas    calles, avenidas y callejones por subdivisión (ciudad.js); cada manzana con su uso.
     3. Edificios   cada manzana se parte en lotes con frente a la calle; cada lote con tipo y nombre.
     4. Pisos       cuántos según el tipo, el tamaño y si da a una avenida.
     5. Núcleo      escalera y el pasillo que sale de ahí.
     6. Cuartos     las franjas a los lados del pasillo se parten según el programa del tipo de edificio.
     7. Aberturas   una puerta por cuarto (al pasillo o al vecino), la puerta de calle y las ventanas en la fachada.
     8. Muebles     según el cuarto, contra las paredes y sin tapar puertas; siempre hay un rincón con computador.

   Escala: la ciudad sigue en casillas de 6 m (las del motor); adentro de los edificios todo va en metros, en una rejilla
   de 1 m. Coordenadas del plano: x a la derecha, y hacia abajo, en metros desde la esquina del mapa (el 3D usa z = y).
   Las paredes son líneas (el 3D les da grosor). El motor del juego (reglas y bots) no usa esto todavía. */
import {marcarMansardas} from './techos.js';
import {agrandarDepartamentos} from './agrandar.js';
import {repartirPisos} from './reparto.js';
import {amoblarAzoteas} from './azoteas.js';
import {duplexDe,abrirDepartamentos,plantaLibre} from './duplex.js';
import {luzJusta} from './luz.js';
import {numerarPuertas} from './numeros.js';
import {refinarMuros,recortarModulos} from './grafo-muros.js';
import City from './ciudad.js';
import {JUEGO_PASO,PUERTA,ESCALERA,PASILLO,MURO,ERGO,mm,FRANJA,MINIMO,VIDRIO,VENTANAS_FAMILIA,RESIDENCIAL,esVidriera,VENTANAS_VIVIENDA,VIDRIO_ENTERO,HABITABLE,JUEGO,ENCIERRO,CALLE,ALTURA,INTERIOR,MANZANA,LADERA,ESCALINATA,CHOQUE_MUEBLE,CORTINA,CIRCULACION,TERRAZA} from './medidas.js';
import {USOS} from './usos.js';
import {islaDe,mascaraRebaje} from './isla.js';
import {randomHouse,planHouse} from './vivienda.js';
import {contenedoresDe} from './contenedores.js';
import {planHogar,HOGAR_PESO} from './hogar.js';
import {MINIMOS} from './cuartos-minimos.js';
import {plantar} from './vegetacion.js';
import {crucesCiudad} from './veredas.js';
import {pintar,unificarColores} from './color.js';
import {marcarHojas} from './puertas.js';
import {numerar} from './direcciones.js';
import {modulosDeFachada,vanoDeModulo} from './fachada-piezas.js';
import {pinturaDe} from './pintura.js';
import {cerrarCortinas} from './cortinas.js';
import {equipar} from './equipamiento.js';
import {BARRIOS,randomFacade} from './fachada.js';
import {islaStage} from './plano/isla.js';
import {furnishRoom,furnish,makeMovement} from './plano/muebles.js';
import {layoutFloor,openings} from './plano/plantas.js';
import {PROGRAMS,programExtras,USE_AT,catalogFor,sinInusables} from './plano/catalogo.js';
import {makeLots,typeLots,facadeLots} from './plano/lotes.js';
export {buildingRow} from './plano/lotes.js';
export {RECIPE,ITEMS,SIZES,PROGRAMS,catalogFor,sinInusables,programExtras,USE_AT,PROG_BY,minRoom,roomBox} from './plano/catalogo.js';
export {makeMovement} from './plano/muebles.js';

export const CELL=6;// metros por casilla
export const K=City.K;
export function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
export const mix=(...v)=>v.reduce((a,b)=>Math.imul(a^(b>>>0),0x9E3779B1)>>>0,0x85EBCA6B);

export const STAGES=[
 {id:1,name:'Terreno',rule:'El tamaño de la ciudad sale de la cantidad de jugadores (~200 casillas de 6 m por jugador). Alrededor, la isla (isla.js): pradera, playa, agua baja y dos o tres macizos de montaña, más claros cuanto más altos.'},
 {id:2,name:'Calles y manzanas',rule:'Las calles salen de cortar el mapa en dos una y otra vez; los cortes largos son avenidas. Cada manzana recibe un uso: edificios, parque, plaza, patio o la comisaría. Afuera, las calles siguen por las salidas del muro como carreteras de montaña, en grilla, y entre ellas quedan las manzanas del monte, aplanadas en terrazas.'},
 {id:3,name:'Lotes',rule:'Cada manzana se parte en lotes que dan a la calle: las angostas en una o dos filas, las anchas en un anillo con un patio adentro. Los callejones quedan libres. Cada lote recibe un tipo y un nombre. En el monte, cada manzana se parte en dos mitades con casas armadas que dan a la carretera.'},
 {id:4,name:'Pisos',rule:'Los pisos dependen del tipo (vivienda 3–7, comercio 2–4…) y suben 2 si el edificio da a una avenida. Un lote de una casilla de frente es casa o local de un piso; uno de dos, como mucho 3 pisos. La planta baja es distinta: locales, recepción o garaje.'},
 {id:5,name:'Núcleo',rule:'Escalera en el fondo, nunca en la fachada, donde deja más franja para departamentos (casi siempre en una punta); de ahí sale un pasillo de 1,5 m paralelo al frente que deja una crujía de cuartos adelante (6 m) y otra franja atrás.'},
 {id:6,name:'Cuartos',rule:'Cada franja se parte en cuartos de medidas reales según el programa del tipo. En las viviendas, en departamentos: se entra por la sala y los demás cuartos se abren a ella; el baño queda adentro, del lado del pasillo. Los pisos de arriba repiten el plano; la planta baja tiene el suyo.'},
 {id:7,name:'Puertas y ventanas',rule:'Cada cuarto tiene una puerta al pasillo (o al vecino si no hay pasillo); en un departamento, sólo la sala da al pasillo; la planta baja, la puerta de calle y las vitrinas. Ventanas donde el cuarto toca la calle o el patio, nunca en una medianera.'},
 {id:8,name:'Muebles',rule:'Según el cuarto, contra las paredes: nada delante de una ventana ni de una puerta. Cada mueble se prueba antes de dejarlo: las puertas tienen que seguir conectadas y cada mueble tiene que poder usarse (el costado de la cama, el frente del armario, del inodoro, de la estufa); si un cuarto queda mal, se amuebla de nuevo (hasta 12 veces) y queda el mejor. Lo esencial (cama, inodoro, lavamanos, estufa) va aunque no haya otro lugar. Todo edificio tiene al menos un escritorio con computador; hay cajas para esconder el botín. Las casas del monte, con sus muebles (vivienda.js).'},
 {id:9,name:'Mundo',rule:'Todo junto, como se juega: la ciudad con sus edificios por dentro y la isla con sus caminos, el globo y el parapente. Desde la etapa 1 cada etapa ya muestra la isla: las etapas cuentan lo que suma cada una, afuera y adentro.'},
];

// ---------- Etapa 2: el uso de cada manzana ----------
function classify(map){
 const {W,kind}=map,parks=new Set((map.parks||[]).map(p=>p.x0+','+p.y0));
 return map.blocks.map((b,i)=>{let plaza=0,court=0;for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++){const k=kind[y*W+x];if(k===K.plaza||k===K.kiosk)plaza++;if(k===K.courtyard)court++;}
  const use=parks.has(b.x0+','+b.y0)?'parque':plaza?'plaza':court?'patio':'edificios';
  return {id:i,x0:b.x0,y0:b.y0,x1:b.x1,y1:b.y1,w:b.w,h:b.h,use};});
}
export const TYPES={
 vivienda:{label:'Vivienda',floors:[3,7],ground:'locales',color:'#e7d7b8'},
 residencial:{label:'Residencial',floors:[3,5],ground:'recepcion',color:'#eadfc6'},// los edificios de las manzanas de la montaña
 comercio:{label:'Comercio',floors:[2,4],ground:'locales',color:'#efc9b4'},
 // (2026-10-15, decisión de Miguel: los lotes de una casilla de frente —6 m: no les cabe un departamento con alcoba al
 // lado de la escalera— son casas o locales de un piso, sin núcleo)
 casa:{label:'Casa',floors:[1,1],ground:'casa',color:'#dfe6c8'},
};
// El frente de un lote, en casillas: el largo de su lado que da a la calle (L.front).
export const frenteDe=L=>L.front==='N'||L.front==='S'?L.w:L.h;
// Y su fondo, en casillas.
export const fondoDe=L=>L.front==='N'||L.front==='S'?L.h:L.w;
// Los pisos que permite el encierro de la calle del frente de un lote (medidas.js ENCIERRO, CALLE).
export const anchoCalle=L=>(L.sides?.[L.front]==='avenida'?CALLE.avenida.casillas:CALLE.calle.casillas)*CELL;
export const enCentro=(L,map)=>{const cx=(L.x0+L.x1+1)/2,cy=(L.y0+L.y1+1)/2;return Math.hypot(cx-map.W/2,cy-map.H/2)<=ENCIERRO.radioCentro*Math.max(map.W,map.H)/2;};
export const maxPisos=(L,map)=>Math.max(1,Math.floor(anchoCalle(L)*(enCentro(L,map)?ENCIERRO.centro:ENCIERRO.max)/ALTURA.piso+1e-9));

// ---------- Las fachadas: variedad por barrio (2026-10-12) ----------
// La ciudad en una grilla de zonas de ~14 casillas; cada zona es un barrio con una familia de estilos (fachada.js:
// BARRIOS), y dos zonas vecinas en línea recta nunca tienen la misma. Cada lote: un estilo de su familia con una de sus
// pinturas (el del lote anterior de la misma manzana no se repite igual).
// ---------- Marco local de un lote ----------
// u corre a lo largo del frente, v desde la fachada hacia adentro. Lu × Lv son las medidas en ese marco.
// L es un ala (un rectángulo de casillas con su frente y sus lados); status(x,y) dice qué hay en la casilla de un punto.
function frame(L,status=()=>'nada'){const X0=L.x0*CELL,Y0=L.y0*CELL,Wm=L.w*CELL,Dm=L.h*CELL,f=L.front;
 const vertical=f==='W'||f==='E',Lu=vertical?Dm:Wm,Lv=vertical?Wm:Dm;
 const pt=(u,v)=>f==='N'?[X0+u,Y0+v]:f==='S'?[X0+Wm-u,Y0+Dm-v]:f==='W'?[X0+v,Y0+Dm-u]:[X0+Wm-v,Y0+u];
 const rect=(u0,v0,u1,v1)=>{const [ax,ay]=pt(u0,v0),[bx,by]=pt(u1,v1);return {x:Math.min(ax,bx),y:Math.min(ay,by),w:Math.abs(bx-ax),h:Math.abs(by-ay)};};
 // Lado del lote (N/S/W/E) que corresponde a cada lado local.
 const ROT={N:{front:'N',back:'S',left:'W',right:'E'},S:{front:'S',back:'N',left:'E',right:'W'},W:{front:'W',back:'E',left:'S',right:'N'},E:{front:'E',back:'W',left:'N',right:'S'}}[f];
 const local=(x,y)=>f==='N'?[x-X0,y-Y0]:f==='S'?[X0+Wm-x,Y0+Dm-y]:f==='W'?[Y0+Dm-y,x-X0]:[y-Y0,X0+Wm-x];
 // Qué hay justo afuera del lado «loc» en la posición t (u para adelante y atrás, v para los costados).
 const at=(loc,t,level)=>{const [x,y]=loc==='front'?pt(t,-.5):loc==='back'?pt(t,Lv+.5):loc==='left'?pt(-.5,t):pt(Lu+.5,t);return status(Math.floor(x/CELL),Math.floor(y/CELL),level);};
 return {Lu,Lv,pt,rect,local,at,side:loc=>L.sides[ROT[loc]]};}
export const PASO_CUARTO=+(globalThis.process?.env?.FUGA_PASO||1);
const G05=v=>Math.ceil(v/PASO_CUARTO-1e-6)*PASO_CUARTO;
const minW=(k,depth)=>{const M=MINIMOS[k];let best=null;for(const o of ['hondo','ancho']){const m=M?.[o];if(!m)continue;for(const [w,d] of [m,[m[1],m[0]]])if(d<=depth+1e-6&&(best==null||w<best))best=w;}return best==null?null:G05(best);};
const UNIT_COMBOS=[['dormitorio_principal','dormitorio_dos_camas','dormitorio_estudiante'],['dormitorio_principal','dormitorio_dos_camas'],['dormitorio_principal'],['dormitorio_doble']];
// (sep: la cocina aparte primero, aunque cueste una alcoba —el azar del departamento: uno de cada cuatro—)
// (2026-10-15, decisión de Miguel) Cada alcoba y la sala tienen que contener los módulos de ventana ENTEROS que pide su
// superficie para tener luz (MINIMO.luz) con la ventana más grande de la familia del edificio (gmax, m² de vidrio); D: el
// fondo de la sala, que va de punta a punta del departamento.
export function unitPlan(W,fd,u0,u1,mirror,sep=false,D=fd+FRANJA.interior,gmax=2){const bathW=G05(Math.max(2,minW('bano',2)||2.5)),cocMin=G05(2.5);// (la cocina aparte, en el paso de los tabiques: 2,5 dejaba medio metro en la ciudad de 720 m)
 // (proporciones, 2026-10-15: ningún cuarto habitable más alargado que MINIMO.proporcion con sus lados libres: la sala,
 // que va de punta a punta del departamento, por lo menos D/2; cada alcoba, como mucho el doble de su fondo)
 const T=MURO.tabique,salaMin=Math.max(3,G05((D-T)/MINIMO.proporcion+T)),bedMax=Math.floor(((fd-T)*MINIMO.proporcion+T)/PASO_CUARTO+1e-9)*PASO_CUARTO;// (en el paso de los tabiques: con 0,5 fijo, una alcoba de 4,5 m salía con el paso de 1 m)
 // (¿la ventana? una franja [x0, x1] tiene un módulo de 2 m entero adentro, en coordenadas del lote —con el espejo—)
 const real=(x0,x1)=>mirror?[u0+u1-x1,u0+u1-x0]:[x0,x1],mods=(x0,x1)=>{const [p,q]=real(x0,x1);return Math.max(0,Math.floor(q/2+1e-9)-Math.ceil(p/2-1e-9));};
 const need=area=>Math.max(1,Math.ceil(area*MINIMO.luz/gmax-1e-9)),hasMod=(x0,x1,area)=>mods(x0,x1)>=need(area);
 for(const coc of sep?[true,false]:[false,true])for(const combo of UNIT_COMBOS){const base=combo.map(k=>minW(k,fd));if(base.some(v=>v==null))continue;base[0]=Math.max(base[0],G05(bathW+PASILLO.hall));// (el hall: lo que la primera alcoba pasa del baño, en el paso de los tabiques —2 + 1,5 daba 3,5 con el paso de 1 m—)
  {const need=base.reduce((a,b)=>a+b,0)+salaMin+(coc?cocMin:0);if(need>W+1e-6)continue;
   // Lo que sobra (2026-10-15: búsqueda; antes un reparto fijo —primero la sala hasta 5 m, después las alcobas— que con
   // ladrillo daba alcoba en 10 y 14 m pero no en 12: la sala de 5,5 pedía 3 módulos de ventana y le caían 2). Se prueban
   // los anchos de sala (los más cerca de 5 m primero) y, para cada uno, lo que va a la primera alcoba (corre los tabiques);
   // el resto, a las alcobas sin pasar bedMax y lo que no les entra a la cocina (sin cocina, ese ancho de sala no sirve).
   // Gana la primera en que cada alcoba y la sala tienen los módulos de ventana que pide su superficie.
   const extra=W-need,salas=[];for(let sv=salaMin;sv<=salaMin+extra+1e-9;sv+=PASO_CUARTO)salas.push(sv);salas.sort((a,b)=>Math.abs(a-5)-Math.abs(b-5)||b-a);
   // (2026-11-22, Miguel: «sigue refinando las fachadas»: de los repartos que sirven con esta combinación se queda el que
   // deja más tabiques en una línea de módulo de 2 m de la fachada —donde cambian las piezas—; a igualdad, el primero, el de
   // siempre. El número de alcobas no cambia: es el de la combinación)
   let mejor=null;const impares=(bs,sl)=>{let x=u0,n=0;for(const w of [...bs,sl]){x+=w;if(x>=u1-1e-6)break;const [p]=real(x,x);if(Math.abs(p/2-Math.round(p/2))>1e-6)n++;}return n;};
   for(const sala of salas)for(let shift=0;shift<=Math.min(extra-(sala-salaMin),3)+1e-9;shift+=PASO_CUARTO){const beds=[...base];beds[0]+=shift;if(beds[0]>bedMax+1e-9)break;
    let left=extra-(sala-salaMin)-shift;for(let i=0,idle=0;left>1e-9&&idle<beds.length;i=(i+1)%beds.length){if(beds[i]+PASO_CUARTO>bedMax+1e-9){idle++;continue;}idle=0;const d=Math.min(PASO_CUARTO,left);beds[i]+=d;left-=d;}
    if(left>1e-9&&!coc)continue;
    let x=u0;const ok=beds.every(w=>{const r=hasMod(x,x+w,w*fd);x+=w;return r;})&&hasMod(x,x+sala,sala*D);
    if(ok){const n=impares(beds,sala);if(!mejor||n<mejor.n)mejor={n,r:{combo,w:{beds,salaW:sala,cocW:coc?W-beds.reduce((a,b)=>a+b,0)-sala:0,bathW}}};if(!n)break;}}
   if(mejor)return mejor.r;}}
 return null;}
// Los largos de departamento que dan 1, 2 y 3 alcobas en una franja de D m de fondo (inner: la franja interior): el menor
// largo con que unitPlan arma esa cantidad (con fachada de 3,5 m: 8, 12 y 15). En una franja de menos de 5 m de fondo
// —la de atrás de un lote de 12 m— la única variante con alcoba pide 10 m (ver abajo).
const UNIT_LEN=new Map();
export function unitLengths(D,inner,gmax=2){const k=D+'|'+inner+'|'+gmax;if(UNIT_LEN.has(k))return UNIT_LEN.get(k);let out=[];
 if(D>=5){const fd=D-inner;for(const n of [1,2,3])for(let w=5;w<=24;w+=PASO_CUARTO){const P=unitPlan(w,fd,0,w,false,false,D,gmax);if(P&&P.combo.length>=n){if(!out.includes(w))out.push(w);break;}}}
 else if(D>=4)out=[10];
 UNIT_LEN.set(k,out);return out;}


// El ancho de la escalera del núcleo en un ala de Lu × Lv m (ver layoutFloor).
export const STAIR_W=ESCALERA.ancho;
export const stairWidth=(Lu,Lv)=>Lv<=8&&Lu-STAIR_W<4?ESCALERA.anchoAngosta:STAIR_W;
// La escalera en U: FR m de umbral, tramos de 9 peldaños de 29 cm de huella (y 16,7 cm de alto: 18 por piso de 3 m) y
// el descanso con lo que queda del fondo del núcleo (2026-10-15: antes 10 peldaños de 25 × 15 cm y descanso de 1 m;
// 2026-11-23: huella de 28 a 29 cm por la NSR-10 —medidas.js ESCALERA—).
export const STAIR_STEPS=ESCALERA.peldanos,STAIR_TREAD=ESCALERA.huella,STAIR_FR=ESCALERA.umbral;
// opt.noCore: el ala del costado de una L (sin núcleo: su pasillo sigue en el ala principal). opt.reserve: {u0,u1},
// un paso de 2 m en la franja de atrás del ala principal, donde llega el pasillo del ala del costado.
// Dónde empieza el pasillo en un ala de Lv m de fondo (de PASILLO.ancho): adelante queda una crujía de departamentos
// (FRANJA.fachada + FRANJA.interior = 6 m) mientras alcance; en las muy hondas, al medio. La usan layoutFloor y la L.
export const corridorAt=Lv=>Lv<=14?Lv-(FRANJA.fachada+FRANJA.interior):Math.min(FRANJA.maxLuz,(Lv-PASILLO.ancho)/2);
// El ancho del pasillo en un ala de Lv m de fondo: PASILLO.ancho, y en las muy hondas lo que dejan las dos franjas de
// FRANJA.maxLuz (2026-10-15: con lotes de 18 m las franjas de 8 y 8,5 m no se podían iluminar; 7,5 + 3 + 7,5, y desde el
// 2026-11-22, a metro entero, 7 + 4 + 7).
export const pasilloDe=Lv=>Lv<=14?PASILLO.ancho:Math.max(PASILLO.ancho,Lv-2*corridorAt(Lv));
// (m de tramo ciego —un módulo; con 4, 13 de 346 edificios con un cuarto sin ventana— que un departamento se alarga para no dejar cuartos sueltos al pasillo: layoutFloor)
// (los de los locales con giro: el horno de leña de la pizzería y la plancha de la hamburguesería)

// Los nombres de los letreros (inventados).
const SHOP_NAMES={concesionario:['Autos del Norte','Motores Andinos','Rueda Libre','AutoCentro','Carros La Esquina','Concesionario Sol'],pizzeria:['Pizzería Napoli','La Fornace','Pizza Roma','Don Peppe','Horno de Leña','Pizzería Vesubio','Mamma Lucia'],
 hamburgueseria:['Burger Toro','Doble Carne','La Plancha','Burger Rex','El Carbón','Patty & Co.','Hamburguesas Brasa'],
 panaderia:['Panadería La Espiga','El Trigal','Pan de la Abuela','Horno Dorado','La Miga'],heladeria:['Heladería Polar','Copo de Nieve','Helados La Nona','Dulce Frío','Gelato Mío'],
 ropa:['Boutique Alma','Moda Urbana','La Percha','Estilo Libre','Vestirte','Trapos Finos'],
 gimnasio:['Gimnasio Titán','Body Fit','Hierro Gym','Fuerza Total','Energía Gym','Músculo'],
 fruteria:['Frutería El Huerto','La Cosecha','Frutas Doña Rosa','Verde Fresco','El Mercadito'],sushi:['Sushi Koi','Nami Sushi','Sakura','Rollo Feliz','Umi']};
// Cada cuarto se amuebla y, si algo quedó mal (una puerta sin conectar, un mueble que no se puede usar, una ventana
// tapada), se vuelve a intentar con otro azar, hasta 8 veces, y queda el mejor: primero las puertas, después lo que se
// usa, después las ventanas y, a igual, el que tiene más muebles (2026-10-12).
const TRIES=12;
// ---- El catálogo de distribuciones (2026-10-12) ----
// Los cuartos se repiten mucho (el piso tipo de cada lote se repite en todos sus pisos, y los lotes del mismo tipo y fondo
// salen iguales): en 4 ciudades, 16.990 cuartos y sólo 885 firmas distintas. La firma es todo lo que mira furnishRoom:
// tipo y giro (la receta), medidas, qué bordes son fachada o medianera (el grosor de la pared) y dónde caen sus puertas y
// ventanas, todo relativo a la esquina del cuarto. Por firma se intenta una sola vez (hasta tener VARIANTS intentos sin
// problemas; si sólo tapan una ventana, desde el sexto; y hasta CAT_TRIES si estorban) y quedan los VARIANTS mejores (los que
// no están muy por debajo del mejor): cada piso elige uno con su azar, así los pisos del mismo edificio no quedan iguales.
// El azar de cada variante sale de la firma, no del orden de generación: la misma firma da lo mismo en cualquier ciudad, y
// el catálogo puede quedar entre ciudades sin cambiar el resultado.
export const VARIANTS=3,CAT_TRIES=40,CATALOG=new Map(),CATALOG_MAX=20000;
// La receta con que se MIDE el mínimo de un programa (2026-10-15, decisión de Miguel: «el cuarto mínimo cuenta todo lo que
// se le pone»): el programa más todos sus opcionales, como obligatorios (el escritorio, con su computador).
export const fullRecipe=(k,t)=>[...PROGRAMS[k].recipe,...programExtras(k,t).map(e=>e.slice(0,-1)==='escritorio'?'escritorio!':e.slice(0,-1))];

// ---------- Todo junto ----------
// Etapas 5 a 8 de un lote: el marco de cada ala, el plano de cada piso, puertas, ventanas y muebles, y todo pasado al plano
// del mapa (metros). stat(x,y,level) dice qué hay en la casilla de al lado (calle, avenida, patio, medianera…).
export function buildLot(L,seed,stat){
  // Un plano por ala. En una L, el pasillo del ala del costado sigue por un paso en la franja de atrás de la principal.
  const Fs=L.wings.map(g=>frame(g,stat)),opts=L.wings.map(()=>(L.floors<2?{noCore:true}:{}));
  if(L.shape==='L'){const [Fa,Fb]=Fs,c0=corridorAt(Fb.Lv),R=Fb.rect(0,c0,Fb.Lu,c0+pasilloDe(Fb.Lv)),p=Fa.local(R.x,R.y),q=Fa.local(R.x+R.w,R.y+R.h);
   opts[0].reserve={u0:Math.min(p[0],q[0]),u1:Math.max(p[0],q[0])};opts[1].noCore=true;}
  L.frame={Lu:Fs[0].Lu,Lv:Fs[0].Lv};L.levels=[];
  const want={need:true,pcs:0},key=(k,...v)=>k?mix(seed,L.id,...v,k):mix(seed,L.id,...v);
  // La planta baja y un piso tipo que se repite (los muebles cambian piso a piso).
  const typical=Fs.map((F,k)=>layoutFloor(L,F,1,rng(key(k,2)),opts[k])),groundP=Fs.map((F,k)=>layoutFloor(L,F,0,rng(key(k,1)),opts[k]));
  // El giro de los locales de la planta baja (2026-10-12): pizzería, hamburguesería o tienda sin giro, con su nombre para
  // el letrero. Con su propio azar: no cambia nada de lo demás del lote.
  {const gr=rng(mix(seed,L.id,77)),g=gr();L.giro=groundP.some(p=>p.rooms.some(q=>q.type==='local'))?(L.giroWant!==undefined?L.giroWant:g<.15?'pizzeria':g<.3?'hamburgueseria':g<.42?'panaderia':g<.52?'heladeria':g<.62?'fruteria':g<.7?'sushi':g<.78?'gimnasio':g<.86?'ropa':g<.93&&groundP.some(p=>p.rooms.some(q=>q.type==='local'&&Math.min(q.u1-q.u0,q.v1-q.v0)>=5.5&&Math.max(q.u1-q.u0,q.v1-q.v0)>=6))?'concesionario':null):null;// (giroWant: lo pide el editor) (concesionario —2026-11-26, Miguel: «concesionarios… que alguien pueda comprar un carro»—: sale de los locales sin giro —no cambia ningún otro— y sólo donde cabe un carro exhibido, 2,2 × 5 m)
   if(L.giro){for(const p of groundP)for(const q of p.rooms)if(q.type==='local')q.giro=L.giro;const N=SHOP_NAMES[L.giro];L.shopName=N[Math.floor(gr()*N.length)];}}
  for(let f=0;f<L.floors;f++){const fr=rng(mix(seed,L.id,10+f));
   const parts=Fs.map((F,k)=>{const plan=f===0?groundP[k]:typical[k],open=openings(L,F,plan,f,rng(key(k,f===0?3:4)));return {plan,open,items:furnish(F,plan,open,fr,want)};});
   L.levels.push({level:f,parts});}
  // (un concesionario donde el carro no entró —las puertas no le dejaron lugar—: vuelve a ser una tienda sin giro; nunca uno vacío.
  // validar-concesionarios, 2026-11-26)
  if(L.giro==='concesionario'&&!L.levels[0]?.parts.some(pt=>pt.items.some(it=>it.kind==='vehiculo'))){L.giro=null;delete L.shopName;for(const p of groundP)for(const q of p.rooms)delete q.giro;}
  // El rincón con computador: si ningún piso lo tiene, se agrega en el primer cuarto donde quepa.
  if(!want.pcs)search:for(const lv of L.levels)for(const pt of lv.parts)for(const q of pt.plan.rooms){if(!['sala','sala_cocina','estudio','dormitorio','oficina','recepcion','local','habitacion','vestibulo','consultorio','lectura'].includes(q.type))continue;
   const extra=furnishRoom(q,pt.open,rng(mix(seed,L.id,99)),want,['escritorio!'],pt.items.filter(it=>it.room===q.id));if(extra.length){pt.items.push(...extra);break search;}}
  L.pcs=want.pcs;
  // El resultado final de la prueba de movimiento en cada cuarto (con TODOS sus muebles, también los que se agregaron
  // después): lo lee el validador, así hay una sola prueba (2026-10-15).
  for(const lv of L.levels)for(const pt of lv.parts)for(const q of pt.plan.rooms){const mine=pt.items.filter(it=>it.room===q.id);if(!mine.length&&!pt.open.doors.some(d=>d.a===q.id||d.b===q.id))continue;
   const {flow,doorPts}=makeMovement(q,pt.open),f=flow(mine),used=mine.filter(it=>USE_AT[it.kind]);
   q.mov={puertas:f.doorsOk,puertasN:doorPts.length,uso:used.filter(it=>f.use.has(it)).length,usoN:used.length,sinUso:used.filter(it=>!f.use.has(it)).map(it=>it.kind)};}
  // Al plano del mapa (metros), juntando las alas: los números de cuarto y de departamento siguen de un ala a la otra.
  for(const lv of L.levels){Object.assign(lv,{rooms:[],corridor:[],core:null,units:[],doors:[],windows:[],furniture:[]});let off=0,uoff=0;
   lv.parts.forEach((pt,k)=>{const F=Fs[k],R=q=>F.rect(q.u0,q.v0,q.u1,q.v1),id=x=>typeof x==='number'?x+off:x,
     seg=s=>{const [ax,ay]=s.axis==='u'?F.pt(s.from,s.at):F.pt(s.at,s.from),[bx,by]=s.axis==='u'?F.pt(s.from+s.len,s.at):F.pt(s.at,s.from+s.len);return {x0:ax,y0:ay,x1:bx,y1:by};};
    for(const q of pt.plan.rooms)lv.rooms.push({id:q.id+off,type:q.type,...(q.mov?{mov:q.mov}:{}),...(q.giro?{giro:q.giro}:{}),...(q.prog?{prog:q.prog}:{}),...R(q),...(q.unit?{unit:lv.level*100+q.unit+uoff}:{})});
    lv.corridor.push(...pt.plan.corr.map(q=>q.ensanche?{...R(q),ensanche:true}:R(q)));if(pt.plan.core)lv.core=R(pt.plan.core);
    lv.units.push(...(pt.plan.units||[]).map(u=>({n:lv.level*100+u.n+uoff,...R(u)})));
    lv.doors.push(...pt.open.doors.map(d=>({...seg(d),a:id(d.a),b:id(d.b),street:!!d.street,core:!!d.core,wide:!!d.wide,bay:!!d.bay,stair:!!d.stair,...(d.patio?{patio:true}:{})})));
    // fr: el umbral de adelante; bk: el descanso del fondo (lo que dejan los tramos); steps: peldaños por tramo.
    // La escalera (en U): su esquina de adelante a la izquierda (p), hacia dónde van sus carriles (u, de w/2 m cada uno) y
    // hacia el fondo (v); w m de ancho (STAIR_W) y hasta 5 m de fondo.
    if(pt.plan.core){const C=pt.plan.core,sx0=C.u0,[px,pz]=F.pt(sx0,C.v0),[ax,az]=F.pt(sx0+1,C.v0),[bx,bz]=F.pt(sx0,C.v0+1);
     const sw=pt.plan.sw||2,d=Math.min(C.v1-C.v0,5),run=STAIR_STEPS*STAIR_TREAD;
     lv.stair={x:px,z:pz,ux:ax-px,uz:az-pz,vx:bx-px,vz:bz-pz,w:sw,d,fr:STAIR_FR,bk:+(d-STAIR_FR-run).toFixed(3),steps:STAIR_STEPS};}
    lv.windows.push(...pt.open.windows.map(w=>({...seg(w),shop:!!w.shop,...(w.pieza?{pieza:w.pieza}:{}),...(w.escalera?{escalera:true}:{})})));
    // ry: el giro del modelo (su frente, +z, hacia donde mira el mueble).
    const ryOf=it=>{const cu=(it.u0+it.u1)/2,cv=(it.v0+it.v1)/2,d=it.dir||[0,1],[ax,ay]=F.pt(cu,cv),[bx,by]=F.pt(cu+d[0],cv+d[1]);return Math.atan2(bx-ax,by-ay);};
    lv.furniture.push(...pt.items.map(it=>({kind:it.kind,...F.rect(it.u0,it.v0,it.u1,it.v1),pc:!!it.pc,...(it.fit?{fit:true}:{}),ry:ryOf(it),rt:pt.plan.rooms[it.room]?.type,giro:pt.plan.rooms[it.room]?.giro})));// rt: el tipo del cuarto
    off+=pt.plan.rooms.length;uoff+=(pt.plan.units||[]).length;});
   // LA BISAGRA (2026-11-22, la auditoría de coherencia: «una puerta que al abrir pega contra un aparato», 280 en dos
   // ciudades —la hoja de un baño contra el lavamanos, la de una cocineta contra el mesón—). La hoja gira desde (x0, y0)
   // —town3d la arma así— un cuarto de vuelta hacia el cuarto al que abre; si así pega contra un aparato de obra y desde la
   // otra jamba no, la bisagra pasa a la otra jamba (se invierte el segmento), como se hace en una obra.
   {const OBRA_FIJA=new Set(['inodoro','lavamanos','ducha','tina','meson','estufa','nevera','lavadora']),fijos=lv.furniture.filter(f=>OBRA_FIJA.has(f.kind));
    if(fijos.length)for(const d of lv.doors){if(d.street||d.core||d.stair||d.wide||d.bay||d.hoja===false||d.abierta)continue;const q=lv.rooms.find(r=>r.id===d.a)||lv.rooms.find(r=>r.id===d.b);if(!q)continue;
     const len=Math.hypot(d.x1-d.x0,d.y1-d.y0);if(len>1.25||len<.6)continue;
     const pega=(hx,hz,ox,oz)=>{const ux=(ox-hx)/len,uz=(oz-hz)/len;let nx=-uz,nz=ux;if((q.x+q.w/2-hx)*nx+(q.y+q.h/2-hz)*nz<0){nx=-nx;nz=-nz;}
      for(const f of fijos){if(f.x>hx+len+.1||f.x+f.w<hx-len-.1||f.y>hz+len+.1||f.y+f.h<hz-len-.1)continue;for(let x=f.x+.025;x<f.x+f.w;x+=.05)for(let z=f.y+.025;z<f.y+f.h;z+=.05){const px=x-hx,pz=z-hz;if(px*px+pz*pz<(len-.03)**2&&px*ux+pz*uz>.02&&px*nx+pz*nz>.02)return true;}}return false;};
     if(pega(d.x0,d.y0,d.x1,d.y1)){if(!pega(d.x1,d.y1,d.x0,d.y0))[d.x0,d.y0,d.x1,d.y1]=[d.x1,d.y1,d.x0,d.y0];
      // (si pega desde las dos jambas —la cocina de un estudio contra su entrada—, abre hacia afuera: d.abreAfuera)
      else d.abreAfuera=true;}}}
   // (las dos alas de un edificio en L eligen su pieza por separado: el piso entero lleva la mayor —la auditoría de
   // coherencia, «ventanas de un mismo piso a distinta altura»—)
   {const ws=lv.windows.filter(w=>!w.shop&&w.pieza&&!w.escalera),g=k=>VIDRIO.ventana[k]??.55;if(ws.length){const mayor=ws.reduce((m,w)=>g(w.pieza)>g(m)?w.pieza:m,ws[0].pieza);for(const w of ws)w.pieza=mayor;}}
   delete lv.parts;}
  L.rect={x:L.x0*CELL,y:L.y0*CELL,w:L.w*CELL,h:L.h*CELL};
  L.parts=L.wings.map(g=>({x:g.x0*CELL,y:g.y0*CELL,w:g.w*CELL,h:g.h*CELL}));
}
function rematar(map){
 const {W,H,kind,names}=map,KC=City.K;if(!names?.hLine)return;const {hLine,vLine}=names,tramo=Math.round(CALLE.tramoMax/CELL);
 const libre=new Set([...(map.contenedores||[]),...(map.llegadas||[])].map(p=>Math.floor(p.y)*W+Math.floor(p.x)));
 // (ni en la circunvalación: sus cruces son donde las calles de la ciudad salen al monte —las salidas del muro—, y un
 // remate ahí cerraba la salida; 2026-10-15)
 const C0=City.CIUDAD?.calle??2,anillo=i=>{const x=i%W,y=Math.floor(i/W);return x<=C0||y<=C0||x>=W-1-C0||y>=H-1-C0;};
 const via=i=>(kind[i]===KC.street||kind[i]===KC.avenue)&&!anillo(i),usado=new Set(),remates=[];
 // (2026-10-15, la circulación: un remate es una isla de 6 m; en un cruce de calles de 12 m no deja doblar a un auto
 // —medido: carriles tapados—. Va sólo como glorieta: en la casilla del medio de un cruce de avenida con avenida —18 × 18
 // m, con 6 m para circular alrededor—. Las vistas largas de las calles las cortan ahora las copas de sus árboles.)
 const glorieta=new Set();for(const c of crucesCiudad(map))if(c.x1-c.x0===2&&c.y1-c.y0===2)glorieta.add((c.y0+1)*W+c.x0+1);
 for(const axis of ['h','v']){const lineOf=axis==='h'?hLine:vLine,nA=axis==='h'?H:W,nB=axis==='h'?W:H;
  for(let a=0;a<nA;a++){let run=0;for(let b=0;b<nB;b++){const i=axis==='h'?a*W+b:b*W+a;
   if(lineOf[i]<0||!via(i)){run=0;continue;}run++;
   if(run>tramo&&glorieta.has(i)){const k=hLine[i]+'|'+vLine[i];if(usado.has(k)||libre.has(i))continue;
    usado.add(k);kind[i]=KC.kiosk;if(map.grid?.[Math.floor(i/W)])map.grid[Math.floor(i/W)][i%W]=1;remates.push({x:i%W,y:Math.floor(i/W)});run=0;}}}}
 map.remates=remates;}
// LA INMOBILIARIA (2026-12-06, Miguel: «en cada ciudad abra un solo concesionario y una inmobiliaria… al entrar, un asesor de venta»): UNA
// por ciudad, en el local sin giro más cerca del centro (con su letrero; adentro la atiende un asesor —views/demo/inmobiliaria.js—). Después de
// armar todos los lotes: no cambia nada de lo demás (ni los muebles: el local ya estaba amoblado como tienda sin giro).
export const INMOBILIARIA={nombres:['Inmobiliaria Horizonte','Finca Raíz Central','Inmobiliaria La Llave','Hogar Seguro','Inmobiliaria Altos']};
function ponerInmobiliaria(lots,map,seed){const cx=map.W*CELL/2,cz=map.H*CELL/2;let mejor=null,dm=Infinity;
 for(const L of lots){if(L.giro)continue;const qs=L.levels?.[0]?.rooms.filter(q=>q.type==='local')||[];if(!qs.length)continue;
  const d=Math.min(...qs.map(q=>Math.hypot(q.x+q.w/2-cx,q.y+q.h/2-cz)));if(d<dm){dm=d;mejor=L;}}
 if(!mejor)return null;mejor.giro='inmobiliaria';for(const q of mejor.levels[0].rooms)if(q.type==='local')q.giro='inmobiliaria';
 const N=INMOBILIARIA.nombres;mejor.shopName=N[Math.floor(rng(mix(seed,mejor.id,78))()*N.length)];return mejor;}
// UN SOLO CONCESIONARIO, CON VARIOS CARROS (2026-12-06, Miguel: «en cada ciudad abra un solo concesionario» y «al entrar, varios carros en
// exhibición»): después de armar los lotes y de poner la inmobiliaria, el concesionario va en el lote cuyos locales de planta baja reciben más
// carros —hasta CONCESIONARIO.carros; si empatan, el más cerca del centro—, sin tocar los gimnasios, las tiendas de ropa ni la inmobiliaria. Sus
// locales se vacían y se acomodan los carros: lugares de largo × ancho, a `pared` m de las paredes, a `entre` m uno de otro y a `puerta` m de
// cada puerta. Los concesionarios que había en otros lotes vuelven a ser tiendas sin giro: sin letrero, sin sus carros y con sus otros muebles
// como los de cualquier tienda.
export const CONCESIONARIO={carros:4,largo:5,ancho:2.2,pared:.45,entre:1.1,puerta:1.5,paso:.2,evita:['gimnasio','ropa','inmobiliaria']};
function lugaresDeCarros(L,max=CONCESIONARIO.carros){const K=CONCESIONARIO,lv=L.levels?.[0];if(!lv)return [];const out=[];
 for(const q of lv.rooms.filter(q=>q.type==='local')){if(out.length>=max)break;
  const ds=lv.doors.filter(d=>[[d.x0,d.y0],[d.x1,d.y1]].every(([x,y])=>x>=q.x-.1&&x<=q.x+q.w+.1&&y>=q.y-.1&&y<=q.y+q.h+.1)).map(d=>[(d.x0+d.x1)/2,(d.y0+d.y1)/2]);
  let mejor=[];for(const largoEnX of [true,false])for(const alReves of [false,true]){const w=largoEnX?K.largo:K.ancho,h=largoEnX?K.ancho:K.largo,puestos=[];
   const xs=[],ys=[];for(let x=q.x+K.pared;x+w<=q.x+q.w-K.pared+1e-6;x+=K.paso)xs.push(x);for(let y=q.y+K.pared;y+h<=q.y+q.h-K.pared+1e-6;y+=K.paso)ys.push(y);if(alReves){xs.reverse();ys.reverse();}
   for(const y of ys)for(const x of xs){if(puestos.length+out.length>=max)break;const r={x,y,w,h};
    if(ds.some(([px,py])=>Math.hypot(Math.max(r.x-px,0,px-r.x-r.w),Math.max(r.y-py,0,py-r.y-r.h))<K.puerta))continue;
    if(puestos.some(o=>r.x<o.x+o.w+K.entre&&o.x<r.x+r.w+K.entre&&r.y<o.y+o.h+K.entre&&o.y<r.y+r.h+K.entre))continue;puestos.push({...r,ry:largoEnX?-Math.PI/2:0,q});}
   if(puestos.length>mejor.length)mejor=puestos;}
  out.push(...mejor);}
 return out.slice(0,max);}
function ponerConcesionario(lots,map,seed){const K=CONCESIONARIO,cx=map.W*CELL/2,cz=map.H*CELL/2;
 const lejos=L=>Math.min(...L.levels[0].rooms.filter(q=>q.type==='local').map(q=>Math.hypot(q.x+q.w/2-cx,q.y+q.h/2-cz)));
 let queda=null,lugares=[],dq=Infinity;
 for(const L of lots){if(K.evita.includes(L.giro)||!L.levels?.[0]?.rooms.some(q=>q.type==='local'))continue;const ls=lugaresDeCarros(L),d=lejos(L);
  if(ls.length>lugares.length||(ls.length===lugares.length&&ls.length&&d<dq)){queda=L;lugares=ls;dq=d;}}
 for(const L of lots){if(L===queda||L.giro!=='concesionario')continue;L.giro=null;delete L.shopName;for(const lv of L.levels){for(const q of lv.rooms)if(q.giro==='concesionario')delete q.giro;
   lv.furniture=lv.furniture.filter(f=>!(f.kind==='vehiculo'&&f.giro==='concesionario'));for(const f of lv.furniture)if(f.giro==='concesionario')delete f.giro;}}
 if(!queda||!lugares.length)return null;const lv=queda.levels[0],locales=lv.rooms.filter(q=>q.type==='local'),dentro=f=>locales.some(q=>f.x+f.w/2>q.x&&f.x+f.w/2<q.x+q.w&&f.y+f.h/2>q.y&&f.y+f.h/2<q.y+q.h);
 if(queda.giro!=='concesionario'){queda.giro='concesionario';const N=SHOP_NAMES.concesionario;queda.shopName=N[Math.floor(rng(mix(seed,queda.id,79))()*N.length)];}
 for(const q of locales)q.giro='concesionario';
 lv.furniture=lv.furniture.filter(f=>!dentro(f));for(const r of lugares)lv.furniture.push({kind:'vehiculo',x:+r.x.toFixed(2),y:+r.y.toFixed(2),w:r.w,h:r.h,pc:false,ry:r.ry,rt:'local',giro:'concesionario'});
 return queda;}
// LA BASE Y LAS CAPAS (2026-12-07, Miguel: «¿podemos hacer que la semilla sea sólo para las edificaciones, calles, todo lo que realmente debería
// quedarse estático para siempre?»). La ciudad se arma en dos partes:
//  · LA BASE (generarBase): calles, manzanas, lotes, edificios, apartamentos, fachadas, la isla con sus casas y carreteras —lo que se compra,
//    se pinta y se camina—. Una ciudad publicada la guarda el servidor y no la vuelve a generar con un motor nuevo (servidor/ciudades.mjs).
//  · LAS CAPAS (CAPAS_PLANO, armarCapa): lo que va encima y puede mejorar sin mover nada de la base. Cada una con su azar, sus archivos (su
//    versión es la firma de ellos, de lo que importan y de la base) y las capas de las que depende. Una capa no escribe en la base: lo mide
//    harness/pruebas/validar-capas-base.mjs. Una capa nueva —los animales, los peces— es una fila más.
// (medido antes de partirla: un número más de azar en la vegetación corría el 55 % de las plantas y el 35 % del equipamiento, y nada de la base)
// generateBlueprint(args) = la base con todas sus capas: lo de siempre, para las pruebas y para armar la ciudad sin servidor.
export const CAPAS_PLANO=[
 {nombre:'naturaleza',archivos:['vegetacion.js'],depende:[],campos:['vegetacion'],armar:bp=>({vegetacion:plantar(bp)})},
 // (el equipamiento esquiva los árboles; los contenedores, los árboles y el equipamiento; la pintura de la calle sale de las cebras)
 {nombre:'calle',archivos:['equipamiento.js','contenedores.js','pintura.js'],depende:['naturaleza'],campos:['equipamiento','contenedores','pintura'],
  armar:bp=>{const equipamiento=equipar(bp),con={...bp,equipamiento};return {equipamiento,contenedores:contenedoresDe(con),pintura:pinturaDe(con)};}}];
// (una capa armada sobre la base y las capas de las que depende —sus campos ya puestos en bp—; devuelve sus campos, sin tocar bp)
export function armarCapa(nombre,bp){const C=CAPAS_PLANO.find(c=>c.nombre===nombre);if(!C)throw Error('no hay capa '+nombre);return C.armar(bp);}
export function generateBlueprint(args={}){const bp=generarBase(args);for(const C of CAPAS_PLANO)Object.assign(bp,C.armar(bp));return bp;}
export function generarBase({seed=1,team=3,parks=JUEGO.parques}={}){
 // (la caché de distribuciones de muebles es por ciudad: compartida entre ciudades, una semilla daba ciudades distintas
 // según qué se había generado antes —y en el multijugador cada uno vería otra—; 2026-10-15)
 CATALOG.clear();
 const map=City.generate({seed,team,buildings:'rooms',parks}),r=rng(mix(seed,team,31));
 const blocks=classify(map),{lots,courts,statusAt,ownerAt}=makeLots(map,blocks,r);typeLots(lots,map,r,seed);facadeLots(lots,map,seed);
 // (el interior de cada manzana es un patio entero, 2026-10-15: algunos guardaban restos del generador viejo de
 // edificios —cuartos, paredes, bóvedas— que el motor veía como paredes sueltas)
 {const KC=City.K;for(const ct of courts)for(let y=ct.y0;y<=ct.y1;y++)for(let x=ct.x0;x<=ct.x1;x++){map.kind[y*map.W+x]=KC.courtyard;if(map.grid?.[y])map.grid[y][x]=0;}}
 // (remates, 2026-10-15: una calle recta se veía de punta a punta —108–136 m de vista media, la circunvalación entera—.
 // En los cruces que cierran un tramo de más de CALLE.tramoMax, una casilla del cruce se vuelve un remate —glorieta,
 // monumento—: corta la vista de ese carril y no quita frente a ningún lote; una sola por cruce, así el cruce sigue
 // conectado por las otras casillas)
 rematar(map);
 for(const L of lots){
  const stat=(x,y,level)=>{const st=statusAt(x,y,L.id);if(st==='medianera'&&level!=null&&lots[ownerAt(x,y)].floors<=level)return 'alto';return st;};
  buildLot(L,seed,stat);}
 ponerInmobiliaria(lots,map,seed);ponerConcesionario(lots,map,seed);
 const count=(fn)=>lots.reduce((a,L)=>a+L.levels.reduce((b,lv)=>b+fn(lv),0),0);
 const stats={blocks:blocks.length,byUse:blocks.reduce((a,b)=>(a[b.use]=(a[b.use]||0)+1,a),{}),lots:lots.length,byType:lots.reduce((a,L)=>(a[L.type]=(a[L.type]||0)+1,a),{}),
  floors:lots.reduce((a,L)=>a+L.floors,0),corners:lots.filter(L=>L.shape==='L').length,units:count(lv=>(lv.units||[]).length),rooms:count(lv=>lv.rooms.length),doors:count(lv=>lv.doors.length),windows:count(lv=>lv.windows.length),
  items:count(lv=>lv.furniture.length),pcs:count(lv=>lv.furniture.filter(f=>f.pc).length),boxes:count(lv=>lv.furniture.filter(f=>f.kind==='caja').length),withPc:lots.filter(L=>L.pcs>0).length};
 const isla=islaStage(map,lots,seed);

 // (la vegetación y la playa, y el equipamiento urbano, 2026-10-15: vegetacion.js y equipamiento.js, cada uno con su
 // propio azar, sobre el plano ya armado)
 const bp={seed,team,map,blocks,lots,courts,stats,isla};/* (la vegetación, el equipamiento, los contenedores y la pintura de la calle —que antes se armaban aquí— son capas: CAPAS_PLANO) */pintar(bp);marcarMansardas(bp);bp.agrandado=agrandarDepartamentos(bp);bp.reparto=repartirPisos(bp);/* (2026-12-01: los cuartos comunes, el pasillo que sobra y los fondos de pasillo, a los apartamentos —engine/agrandar.js—; ANTES de abrirlos: abrirDepartamentos deja un vano de lado a lado entre todas las zonas de cada unidad, también las nuevas) */abrirDepartamentos(bp);duplexDe(bp);bp.libre=plantaLibre(bp);bp.colorUnico=unificarColores(bp);/* (2026-12-01: un apartamento, un color —engine/color.js—) *//* (2026-12-01: lo que no es apartamento, también sin divisiones —engine/duplex.js plantaLibre—) */bp.luz=luzJusta(bp);/* (2026-11-24: en cada departamento, el vidrio que pide la norma con margen —engine/luz.js—; el resto, muro para pintar) */refinarMuros(bp);amoblarAzoteas(bp);marcarHojas(bp);numerar(bp);bp.numeros=numerarPuertas(bp);/* (2026-11-24: cada puerta con su número —engine/numeros.js—) */cerrarCortinas(bp);
 // (2026-11-21: el plano lleva decidido qué va en cada módulo de cada fachada —engine/fachada-piezas.js—; el 3D lo lee)
 for(const L of lots)L.modulos=modulosDeFachada(bp,L);
 // (2026-11-22: el módulo de la esquina donde llega una fachada o medianera de 25 cm se recorta —su vano no queda detrás del muro—)
 recortarModulos(bp,vanoDeModulo);
 return bp;
}
// Las casillas de 6 m de la isla (fuera de la ciudad) con su zona, su altura y lo disparejo que es el terreno; las
// casas (lotes de una casilla, con su plano como cualquier edificio: buildLot), el globo, el parapente, las salidas del
// muro y los senderos. Con su propio azar: la ciudad no cambia. Los lotes de la isla siguen la numeración de la ciudad
// (id desde lots.length) pero van aparte (isla.lots): el 3D de la ciudad sólo dibuja los de la grilla.
// Las carreteras de montaña (perillas): modo 'serpentina' (tramos en diagonal por la ladera y horquillas, como se
// construyen) o 'busqueda' (el camino más barato en la grilla); pendiente, la que busca cada tramo de la serpentina;
// horquilla, su radio (m: los tramos quedan a 2·radio, lugar para la carretera y sus franjas); corte, cuánto puede cortar
// o rellenar (m); banquina, el ancho de la franja de terreno aplanado a cada costado (para las casas), que no se hace de
// un lado si ese lado es más empinado que banquinaMax (40°); sinFranjaMax, lo más que sigue sin franja a ningún lado (m); separa, lo más cerca que pasan dos carreteras (m; separaPropia, dos tramos de la misma);
// lado, cuánto se puede apartar una carretera (rad) del rumbo de su puerta; cola, lo
// mínimo que tiene que seguir después de una horquilla (si no, se corta antes de ella: nada de caracoles); giro, lo más que gira en un tramo (grados); liso, en cuántas casillas a cada lado
// se alisa el terreno para medir la pendiente (0: el terreno tal cual).
// Qué se genera afuera de la ciudad (perillas): casas (pueblos, fincas, cabañas, casas sueltas) y senderos. Por ahora
// nada: la isla queda con su terreno y las vías (ver CARRETERA.modo 'anillo').
// (2026-11-22: las casas de las manzanas son siempre armadas —vivienda.js—; los modelos del pack y su opción, fuera)
export const ISLA_GEN={casas:false,senderos:false,residencial:true,casasMonte:true};
export const CARRETERA={modo:'grilla',grilla:{paso:42,gradoMax:14,corte:5,chaflan:0,margen:8,rellenoMax:12},conAnillo:false,salidaMax:150,salidaCorte:3,anillo:[22,58],pendienteAnillo:.07,salidas:3,carreraMin:.3,monteMin:.35,rotonda:{R:8,asf:7,isla:2.5},rotondaAv:{R:12,asf:11,isla:4.5},giro:46,liso:0,pendiente:.09,horquilla:10,corte:6,banquina:8,banquinaMax:.84,sinFranjaMax:30,separa:22,separaPropia:16,lado:1.3,cola:45};
CARRETERA.grilla.paso=LADERA.paso;
// (2026-10-16, las terrazas: la pendiente de las calles del monte, lo que se corta en un cruce o un tramo y lo que se
// mueve en una terraza, los de TERRAZA —antes 14°, 5 m y 12 m—)
CARRETERA.grilla.gradoMax=+(Math.atan(TERRAZA.pendiente/100)*180/Math.PI).toFixed(2);CARRETERA.grilla.corte=TERRAZA.mover;CARRETERA.grilla.rellenoMax=TERRAZA.mover;

// Un cuarto de programa amueblado (las casas desde la familia, hogar.js): q en el marco de la casa (u0..v1, Lu/Lv: el
// borde que es fachada), open con sus puertas y ventanas; la mejor distribución del catálogo, en el marco de la casa.
export function furnishProgram(q,open,recipe){const C=catalogFor(q,open,recipe,'|'+recipe.join(',')),V=C[0];
 return sinInusables(q,open,V.items.map(it=>({...it,u0:it.u0+q.u0,u1:it.u1+q.u0,v0:it.v0+q.v0,v1:it.v1+q.v0,room:q.id})),recipe);}
