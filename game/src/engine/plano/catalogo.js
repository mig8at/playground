// EL CATÁLOGO DEL PLANO: los muebles, sus medidas, las recetas de cada cuarto y los programas — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {furnishRoom,makeMovement} from './muebles.js';
import {CIRCULACION} from '../medidas.js';
import {CATALOG,rng,mix,CAT_TRIES,VARIANTS,CATALOG_MAX} from '../blueprint.js';

// (m de tramo ciego que todavía es ensanche del pasillo; más largo, zona de ropas y trasteros: layoutFloor)

// ---------- Etapa 8: muebles (en el marco local) ----------
// Medidas tomadas de los modelos que los dibujan en 3D (town3d.js), para que nada asome por paredes ni ventanas.
// [tipo, ancho a lo largo de la pared, fondo, alto?]: «alto» (más de ~85 cm) no va bajo una ventana. «c» = al centro.
export const ITEMS={sofa:[2.2,.9,0],mesa_centro:[1,1,0,'c'],tv:[1.4,.45,1],planta:[.42,.42],cama:[1.6,2.1],cama_s:[1.05,2.15],litera:[1.15,2.1,1],mesa_noche:[.56,.5],armario:[1.1,.6,1],
 escritorio:[1.56,.73],meson:[2,.6],nevera:[.7,.7,1],estufa:[.55,.6],mesa:[1.02,1.02,0,'c'],inodoro:[.55,.75,1],lavamanos:[.72,.45],ducha:[1,1,1],tina:[.85,2.05],lavadora:[.7,.7],
 archivador:[1.06,.63,1],mesa_reunion:[2.4,1.25,0,'c'],cama_h:[1.05,2.15],mostrador:[2.2,.7,1],pupitre:[.7,.5],tablero:[2.4,.12,1],casillero:[1.2,.45,1],
 caminadora:[.85,1.9,1],bicicleta:[.6,1.2,1],banco:[1.2,1.5,1],mancuernas:[1.5,.5],colchoneta:[1.8,.9],espejo_pared:[2.4,.06,1],// (el gimnasio, 2026-10-17)
 perchero:[1.2,.5,1],maniqui:[.5,.5],estanteria_ropa:[1.6,.45,1],probador:[1,1,1],// (la tienda de ropa, 2026-10-17)
 estante:[1.12,.42,1],// (2026-11-20: había quedado DENTRO del comentario de arriba desde el 17 de octubre: sin su medida, ningún estante de pared se ponía —el del estudio de las casas, el de los depósitos, el de las oficinas—)
 mesa_lectura:[2.4,1.25,0,'c'],lampara:[.36,.36,1],sillon:[.9,.8],// (2026-11-20, calibrados contra su modelo —muebles-medidos.js—: la planta reservaba 500 × 500 mm para una maceta de 419, y el sillón 1.100 × 980 para uno de 901 × 791)
 comoda:[.95,.65,1],catre:[1.05,2.15],vehiculo:[2.2,5],caja:[.8,.8],buzones:[1.2,.3,1],caja_fuerte:[.8,.8,1],camilla:[.8,1.9],
 horno:[1.5,1.1,1],plancha:[1.6,.75,1],repisa:[1.4,.42,1],vitrina:[1.6,.75,1],cajon:[1.2,.7,0]};
// ---- Muebles a la medida (2026-10-12, idea de Miguel) ----
// Lo que se fabrica a medida va con una lista de medidas [ancho, fondo], de la más grande a la más chica: el mueble prueba
// de la más grande que el azar del intento le da para arriba en la lista, y se queda con la primera que entra sin estorbar
// (así el mesón llena la pared que le queda, la cama es doble o sencilla según el dormitorio y la mesa del comedor es de
// dos, cuatro o seis puestos). La mesa (al centro) sólo en las casas; la de los locales sigue redonda.
export const SIZES={meson:[[3,.6],[2.7,.6],[2.4,.6],[2.1,.6],[1.8,.6],[1.5,.6],[1.2,.6],[.9,.6]],escritorio:[[1.6,.73],[1.4,.7],[1.2,.65],[1,.6],[.9,.55]],
 estante:[[1.6,.42],[1.12,.42],[.9,.38],[.6,.35]],cama:[[1.6,2.05],[1.4,1.95],[1.2,1.95]],cama_s:[[1.05,2.1],[.9,1.95]],nevera:[[.9,.72],[.7,.7],[.6,.65]],
 sofa:[[2.4,.9],[2.1,.9],[1.8,.85],[1.5,.85],[1.25,.8]],armario:[[2.4,.6],[2,.6],[1.6,.6],[1.2,.6],[.9,.55]],comoda:[[1.4,.5],[1.1,.5],[.8,.45]],
 mostrador:[[3,.7],[2.6,.7],[2.2,.7],[1.8,.7],[1.4,.65]],tv:[[1.6,.45],[1.4,.45],[1.1,.4]],ducha:[[1,1],[.9,.9],[.8,.8]],tina:[[.85,2.05],[.8,1.7]],
 camilla:[[.8,1.9],[.7,1.8]],lavamanos:[[.72,.45],[.55,.4],[.45,.36]],tablero:[[2.4,.12],[1.8,.12],[1.2,.12]],casillero:[[1.8,.45],[1.2,.45],[.9,.45]],espejo_pared:[[3,.06],[2.4,.06],[1.8,.06],[1.2,.06]],mancuernas:[[1.8,.5],[1.5,.5],[1.2,.5],[.9,.45]],colchoneta:[[1.8,.9],[.9,.9]],perchero:[[1.5,.5],[1.2,.5],[.9,.5]],estanteria_ropa:[[2.4,.45],[1.6,.45],[1.2,.45],[.8,.42]],probador:[[1.2,1.2],[1,1]],
 // (los del centro: a lo largo del lado largo del cuarto)
 mesa_reunion:[[2.4,1.25],[2,1.1],[1.6,1],[1.2,.9]],mesa_lectura:[[2.4,1.25],[2,1.1],[1.6,1],[1.2,.9]],mesa_centro:[[1,1],[.9,.6],[.7,.5]],mesa:[[1.02,1.02],[.8,.8]]};
export const RECIPE={
 sala:['sofa','sillon?','tv','mesa_centro','planta','lampara?','escritorio?'],dormitorio:['cama','mesa_noche','armario','comoda?','lampara?','escritorio?'],cocina:['meson','nevera','estufa','lavadora?','mesa'],
 bano:['inodoro','banera','lavamanos'],sanitario_piso:['inodoro','lavamanos'],trastero:['caja','caja'],sanitario_grande:['inodoro','inodoro','lavamanos','lavamanos'],oficina:['escritorio!','archivador','estante?','lampara?','planta'],abierta:['escritorios!','archivador','planta'],reuniones:['mesa_reunion','tv'],
 cocineta:['meson','nevera'],habitacion:['cama_hotel','mesa_noche','comoda?','sillon?','escritorio?','tv','lampara'],dormitorio_b:['litera','litera?','armario','mesa_noche'],habitacion_h:['cama_h','cama_h?','mesa_noche'],enfermeria:['mostrador','escritorio!','camilla'],
 aula:['tablero','escritorio!','casillero?','pupitres'],sala_prof:['mesa_reunion','escritorio!','casillero?'],lectura:['estante','estante','estante','estante','mesa_lectura','mesa_lectura','mesa_lectura','mesa_lectura?','escritorio!','lampara?','planta'],archivo:['estante','estante','archivador','archivador','caja'],
 estudio:['cama','meson','estufa','nevera','sofa','escritorio?'],sala_cocina:['meson','estufa','nevera','sofa','sillon?','tv','mesa','escritorio?'],
 celda:['catre','inodoro'],boveda:['caja_fuerte','caja_fuerte','caja'],local:['estante','estante','mostrador','escritorio!','caja'],
 // Locales con giro (2026-10-12): el mostrador, la cocina a la vista y mesas con dos sillas.
 local_pizzeria:['horno','mostrador','mesa','mesa','mesa','mesa?','planta?'],local_hamburgueseria:['plancha','mostrador','nevera','mesa','mesa','mesa','mesa?'],
 local_panaderia:['repisa','repisa','mostrador','mesa','mesa?','planta?'],local_heladeria:['vitrina','mostrador','mesa','mesa','mesa?'],
 local_fruteria:['cajon','cajon','cajon','cajon','cajon?','cajon?','mostrador'],local_sushi:['vitrina','mostrador','mesa','mesa','mesa','planta?'],
 // (el gimnasio, 2026-10-17: el espejo y el mostrador primero, después una de cada máquina, la más grande primero —con
 // las caminadoras antes, el banco no entraba en un local con dos puertas a la calle—; las que sobran, si caben)
 // (la tienda de ropa, 2026-10-17: el mostrador, el probador y una estantería contra las paredes; los percheros y los
 // maniquíes, sueltos si contra la pared no entran)
 local_ropa:['mostrador','probador','estanteria_ropa','perchero','perchero','maniqui','estanteria_ropa?','perchero?','maniqui?'],
 // (el concesionario, 2026-11-26: el carro exhibido primero —es lo que cabe justo—, el escritorio del vendedor y, si caben, otro carro y una planta)
 local_concesionario:['vehiculo','escritorio!','vehiculo?','planta?'],
 local_gimnasio:['espejo_pared','mostrador','banco','mancuernas','caminadora','bicicleta','caminadora?','colchoneta?','bicicleta?','caminadora?'],recepcion:['mostrador','escritorio!','sofa','sillon','sillon?','mesa_centro?','lampara?','planta'],
 urgencias:['mostrador','escritorio!','camilla','camilla'],entrada:['armario?','planta?'],cocina_linea:['meson','estufa','nevera','lavadora?'],hall:['planta?'],ropas:['lavadora','estante?'],
 // (colegio, biblioteca, policía y bomberos: 2026-10-12)
 sanitario:['inodoro','inodoro','lavamanos','lavamanos'],secretaria:['mostrador','escritorio!','archivador','planta'],comedor:['meson','nevera','mesa','mesa','mesa'],// (el mesón y la nevera primero: puestos después, las mesas les tapaban el frente en un comedor de 4×4)

 prestamo:['mostrador','escritorio!','estante','planta'],estanteria:['estantes'],infantil:['estante','sofa','sillon?','mesa','planta'],
 interrogatorio:['mesa','archivador?'],evidencia:['estante','estante','archivador','casillero','caja'],vestuario:['armario','armario','armario','armario','armario?'],consultorio:['escritorio!','camilla'],vestibulo:['buzones','planta','sillon?'],garaje:['vehiculo','caja','caja'],deposito:['caja','caja','caja']/* (sin el estante que traía la receta: nunca se puso —su medida estaba dentro de un comentario— y, al volver, en los depósitos de planta baja tapaba el paso a las cajas donde se esconde la bolsa: validar-juego, 18 cajas) */};
const quality=its=>{const Q=its.quality;return Q?(Q.doors-Q.doorsN)*1000-(Q.useN-Q.use)*20-((Q.ventN??0)-(Q.vent??0))*60-Q.win*5-Q.missing*8+its.length+Q.free*2+Q.fill*3-(Q.tri>0?30+10*Q.tri:0):its.length;};
const hashStr=t=>{let h=0x811C9DC5;for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),0x01000193)>>>0;return h;};
function roomSig(q,open){const f=x=>Math.round(x*100),edge=(v,lim)=>v<=1e-6||Math.abs(v-lim)<=1e-6?1:0;
 const rel=o=>[o.axis,f(o.at-(o.axis==='u'?q.v0:q.u0)),f(o.from-(o.axis==='u'?q.u0:q.v0)),f(o.len)];
 return [q.type,q.giro||'',f(q.u1-q.u0),f(q.v1-q.v0),edge(q.u0,q.Lu),edge(q.u1,q.Lu),edge(q.v0,q.Lv),edge(q.v1,q.Lv),
  open.doors.filter(d=>d.a===q.id||d.b===q.id).map(rel).sort().join(';'),open.windows.filter(w=>w.a===q.id).map(rel).sort().join(';')].join('|');}
// Las distribuciones de una firma, relativas a la esquina del cuarto (u0,v0), con los computadores que suman.
export function catalogFor(q,open,recipe,extra=''){const sig=roomSig(q,open)+extra;let C=CATALOG.get(sig);if(C)return C;const r=rng(mix(hashStr(sig),7)),all=[];let good=0,ok=0,okm=0;// (okm: en regla aunque falte algo de la receta: desde el intento 12, el cuarto no da para más)
 for(let k=0;k<CAT_TRIES;k++){const w2={need:true,pcs:0},its=furnishRoom(q,open,rng(Math.floor(r()*4294967296)),w2,recipe),Q=its.quality;all.push({sc:quality(its),pcs:w2.pcs,its});
  if(!Q)break;if(Q.doors===Q.doorsN&&Q.use===Q.useN){okm++;if(!Q.missing){ok++;if(!Q.win)good++;}}if(good>=VARIANTS||(k>=5&&ok>=VARIANTS)||(k>=11&&okm>=VARIANTS))break;}
 all.sort((x,y)=>y.sc-x.sc);
 C=all.slice(0,VARIANTS).filter((v,i)=>!i||v.sc>=all[0].sc-3).map(v=>({pcs:v.pcs,missing:v.its.quality?.missing||0,win:v.its.quality?.win||0,full:!!v.its.quality&&v.its.quality.use>=v.its.quality.useN&&v.its.quality.doors>=v.its.quality.doorsN&&(v.its.quality.vent??0)>=(v.its.quality.ventN??0),items:v.its.map(it=>({...it,u0:it.u0-q.u0,u1:it.u1-q.u0,v0:it.v0-q.v0,v1:it.v1-q.v0,room:undefined}))}));
 if(CATALOG.size>=CATALOG_MAX)CATALOG.clear();CATALOG.set(sig,C);return C;}
// ---- El programa de cada cuarto de departamento (2026-10-12: de adentro hacia afuera, en la ciudad) ----
// Cada cuarto toma el programa más completo que le cabe (la tabla de mínimos, cuartos-minimos.js, en cualquiera de sus
// dos giros): el dormitorio más grande del departamento, principal, doble o sencillo; los otros, de dos camas, con
// escritorio o sencillo; el baño, amplio, completo o medio baño; la cocina, completa o en línea. Si en el cuarto, con
// sus puertas y ventanas, no entran todos los muebles del programa, prueba el siguiente; sin ninguno, su receta de
// siempre. A la receta del programa se le suma lo opcional de la de siempre (plantas, lámparas…).
export const PROG_BY={dormitorio:[['dormitorio_principal','dormitorio_doble','dormitorio_sencillo'],['dormitorio_dos_camas','dormitorio_estudiante','dormitorio_sencillo']],
 // ('*': la receta de siempre, con sus medidas más flexibles)
 bano:[['bano_amplio','bano','*','medio_bano']],cocina:[['cocina_completa','cocina_linea']],sala:[['sala']]};
// (la tabla sólo descarta lo que claramente no cabe —menos del 85 % del área mínima o un lado más corto que el lado corto
// del mínimo—: el mínimo se midió con la puerta en un lugar; con la puerta junto a la esquina a veces entra en menos)
// Lo que un cuarto de programa k (en un cuarto de tipo t) puede llevar además de su programa: los opcionales de la receta
// de su tipo que el programa no trae (la cómoda, la lámpara, el escritorio de la trama…). Salen al azar al amueblar.
// (sólo los programas que la ciudad amuebla así —PROG_BY—; las casas de la familia, hogar.js, usan el programa solo)
export const programExtras=(k,t=PROGRAMS[k].type)=>!Object.values(PROG_BY).flat(2).includes(k)?[]:(RECIPE[t]||[]).filter(e=>e.endsWith('?')&&!PROGRAMS[k].recipe.some(p=>p.split(':')[0]===e.slice(0,-1)));
// Amuebla un cuarto con una receta; «existing» son los muebles que ya tiene (para agregar sin pisarlos).
// Lo que, sin ser alto en ITEMS, tapa una ventana igual (la cabecera de la cama, el espejo del lavamanos) y lo que no
// puede faltar aunque tape (si no hay otro lugar).
// El lugar de uso de cada mueble (ver furnishRoom flow): 'lados' (la cama: un costado libre) o delante.
// (la silla no: se corre, y que se pueda usar lo prueba validar-usos con la grilla del juego —con el radio de prueba de acá,
// 0,4 m, las de una mesa contra la pared salían sin uso—)
export const USE_AT={cama:'lados',cama_s:'lados',cama_h:'lados',litera:'lados',catre:'lados',camilla:'lados',armario:1,nevera:1,estante:1,archivador:1,comoda:1,inodoro:1,lavamanos:1,ducha:1,tina:1,
 meson:1,estufa:1,escritorio:1,sofa:1,sillon:1,mostrador:1,lavadora:1,buzones:1,repisa:1,vitrina:1,horno:1,plancha:1,cajon:1,caja_fuerte:1,tablero:1,casillero:1,caminadora:1,bicicleta:1,banco:1,mancuernas:1,perchero:1,estanteria_ropa:1,probador:1};
// Lo usable de un cuarto: sin el grosor de las paredes (la fachada del MegaKit tiene su cara de adentro 20 cm hacia el
// interior; los tabiques, 6 cm de cada lado). Un borde en el límite del lote es fachada o medianera.
export function roomBox(q){const outer=(v,lim)=>v<=1e-6||Math.abs(v-lim)<=1e-6,inU=a=>outer(a,q.Lu)?.24:.08,inV=a=>outer(a,q.Lv)?.24:.08;
 return {u0:q.u0+inU(q.u0),v0:q.v0+inV(q.v0),u1:q.u1-inU(q.u1),v1:q.v1-inV(q.v1)};}

// ---------- De adentro hacia afuera, paso 1 (2026-10-12): el cuarto mínimo de cada programa ----------
// Un programa es un tipo de cuarto con su juego de muebles (todo obligatorio; la medida fija con 'mueble:ancho×fondo').
// minRoom busca, de menor a mayor área, el cuarto más chico donde todo entra, se usa, deja pasar y no tapa la ventana:
// la puerta (0,9 m) en un lado corto pegada a la esquina, y una ventana de hasta 1,2 m en el medio de la pared de
// enfrente, que es fachada. Lo prueba con el mismo furnishRoom de la ciudad (hasta `tries` intentos por medida).
export const PROGRAMS={
 dormitorio_sencillo:{type:'dormitorio',label:'Dormitorio sencillo',recipe:['cama_s:0.9x1.95','mesa_noche','armario:0.9x0.55']},
 dormitorio_estudiante:{type:'dormitorio',label:'Dormitorio con escritorio',recipe:['cama_s:0.9x1.95','armario:0.9x0.55','escritorio:1x0.6']},
 dormitorio_doble:{type:'dormitorio',label:'Dormitorio doble',recipe:['cama:1.4x1.95','mesa_noche','mesa_noche','armario:1.2x0.6']},
 dormitorio_principal:{type:'dormitorio',label:'Dormitorio principal',recipe:['cama:1.6x2.05','mesa_noche','mesa_noche','armario:1.6x0.6','comoda:1.1x0.5']},
 dormitorio_dos_camas:{type:'dormitorio',label:'Dormitorio de dos camas',recipe:['cama_s:0.9x1.95','cama_s:0.9x1.95','mesa_noche','armario:1.2x0.6']},
 medio_bano:{type:'bano',label:'Medio baño',recipe:['inodoro','lavamanos:0.45x0.36']},
 bano:{type:'bano',label:'Baño',recipe:['inodoro','ducha:0.8x0.8','lavamanos']},
 bano_amplio:{type:'bano',label:'Baño amplio',recipe:['inodoro','ducha:0.9x0.9','lavamanos']},
 cocina_linea:{type:'cocina',label:'Cocina en línea',recipe:['meson:1.5x0.6','estufa','nevera:0.7x0.7']},
 cocina_completa:{type:'cocina',label:'Cocina completa',recipe:['meson:2.1x0.6','estufa','nevera:0.9x0.72','lavadora']},
 sala:{type:'sala',label:'Sala',recipe:['sofa:1.8x0.85','sillon','tv:1.1x0.4','mesa_centro:0.9x0.6']},
 comedor_4:{type:'sala',label:'Comedor de 4',recipe:['mesa:1.2x0.8']},
 comedor_6:{type:'sala',label:'Comedor de 6',recipe:['mesa:1.6x0.9']},
 sala_comedor:{type:'sala',label:'Sala comedor',recipe:['sofa:1.8x0.85','tv:1.1x0.4','mesa:1.2x0.8']},
 estudio:{type:'oficina',label:'Estudio',recipe:['escritorio:1.2x0.65','estante:0.9x0.38']}};
const SEATS=([w,d])=>{const L=Math.max(w,d),n=L>=1.4?2:1;return 2*n+(L>=.9?2:0);};
// (ratio: lo más alargado que se acepta, fondo/ancho; con 1,5 sale la medida «de arquitecto», sin cuartos-pasillo)
// (wide: la puerta en el lado largo —el cuarto ancho y poco hondo, como queda en una franja de casa—)
export function minRoom(prog,{step=.25,minW=1.5,maxW=6,maxD=8,tries=24,ratio=99,wide=false}={}){const P=typeof prog==='string'?PROGRAMS[prog]:prog,cands=[];
 for(let a=minW;a<=maxW+1e-9;a+=step)for(let b=a;b<=Math.min(maxD,a*ratio)+1e-9;b+=step)cands.push(wide?[+b.toFixed(2),+a.toFixed(2)]:[+a.toFixed(2),+b.toFixed(2)]);
 cands.sort((a,b)=>a[0]*a[1]-b[0]*b[1]||(b[0]/b[1])-(a[0]/a[1]));// a igual área, lo más cuadrado primero
 const mesa=P.recipe.find(e=>e.startsWith('mesa:')),seats=mesa?SEATS(mesa.split(':')[1].split('x').map(Number)):0;
 for(const [W,D] of cands){const q={u0:1,v0:1,u1:1+W,v1:1+D,Lu:99,Lv:1+D,id:0,type:P.type},wl=Math.min(1.2,W-.4);
  const open={doors:[{axis:'u',at:1,from:1.1,len:.9,a:0,b:'pasillo'}],windows:wl>=.6?[{axis:'u',at:1+D,from:1+W/2-wl/2,len:wl,a:0}]:[]};
  const r=rng(mix(hashStr(P.label),W*100,D*100));
  for(let k=0;k<tries;k++){const its=furnishRoom(q,open,rng(Math.floor(r()*4294967296)),{need:false,pcs:0},P.recipe),Q=its.quality;
   if(!Q||Q.missing||Q.win||Q.doors<Q.doorsN||Q.use<Q.useN)continue;if(seats&&its.filter(i=>i.kind==='silla').length<seats)continue;
   // (cada mesa de noche, pegada a una cama y contra la misma pared)
   const beds=its.filter(i=>/^cama/.test(i.kind)),touch=(a,b)=>Math.max(a.u0-b.u1,b.u0-a.u1,a.v0-b.v1,b.v0-a.v1)<.06;
   if(its.some(n=>n.kind==='mesa_noche'&&!beds.some(b=>b.face===n.face&&touch(b,n))))continue;
   return {W,D,area:+(W*D).toFixed(2),items:its.map(it=>({kind:it.kind,u0:+(it.u0-1).toFixed(2),v0:+(it.v0-1).toFixed(2),u1:+(it.u1-1).toFixed(2),v1:+(it.v1-1).toFixed(2),dir:it.dir}))};}}
 return null;}
// Lo que no se puede usar no se pone (2026-10-16, validar-usos): con la prueba de movimiento de ESTE cuarto, los muebles
// opcionales de la receta (los «x?») que quedaron sin poder usarse —o que dejan otro sin uso, o una cortina sin alcanzar—
// se sacan, de a uno, el que más arregla primero. Lo imprescindible queda.
export function sinInusables(q,open,its,recipe){const opt=new Set(recipe.filter(e=>e.endsWith('?')).map(e=>e.slice(0,-1).split(':')[0])),fijo=new Set(recipe.filter(e=>!e.endsWith('?')).map(e=>e.split(':')[0]));
 const {flow}=makeMovement(q,open),malos=l=>{const f=flow(l);return l.filter(it=>USE_AT[it.kind]&&!f.use.has(it)).length*10+((open.windows||[]).filter(w=>w.a===q.id&&!w.shop).length-f.ventanas);};
 let list=[...its];
 // (las sillas: con el radio del personaje —CIRCULACION.peaton.radio, el de la grilla del juego y de validar-usos— y por
 // cualquiera de sus cuatro lados —se corren—; la que no se alcanza, no va)
 {const {flow:fs}=makeMovement(q,open,roomBox(q),CIRCULACION.peaton.radio);let f=fs(list);for(const it of list.filter(o=>o.kind==='silla'))if(!f.use.has(it)){
  // (la del pupitre se va con él —el aula los pone de a par, primero el pupitre—: un pupitre sin silla no sirve)
  const k=list.indexOf(it),pu=list[k-1]?.kind==='pupitre'?list[k-1]:null;list=list.filter(o=>o!==it&&o!==pu);f=fs(list);}}
 let m=malos(list);
 while(m>0){let mejor=null,mm2=m;for(const it of list){if(!opt.has(it.kind)||fijo.has(it.kind)&&list.filter(o=>o.kind===it.kind).length<=recipe.filter(e=>e.split(':')[0]===it.kind).length-recipe.filter(e=>e.endsWith('?')&&e.slice(0,-1).split(':')[0]===it.kind).length)continue;
   const l2=list.filter(o=>o!==it),m2=malos(l2);if(m2<mm2){mm2=m2;mejor=l2;}}
  if(!mejor)break;list=mejor;m=mm2;}
 return list;}
