// LAS PLANTAS DEL PLANO: la distribución de cada piso y sus vanos — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {PUERTA,MURO,JUEGO,HABITABLE,RESIDENCIAL,VENTANAS_VIVIENDA,VENTANAS_FAMILIA,VIDRIO,MINIMO,esVidriera,FRANJA,ESCALERA,PANO,luzPedida} from '../medidas.js';
import {MINIMOS} from '../cuartos-minimos.js';
import {CELL,TYPES,stairWidth,ASCENSOR,corridorAt,pasilloDe,unitLengths,SUITE,unitPlan,PASO_CUARTO} from '../blueprint.js';


// ---------- Etapas 5 y 6: núcleo, pasillo y cuartos (en el marco local) ----------
// Programa de cada tipo: qué cuartos van en la franja de adelante (con ventanas a la calle) y en la de atrás, con sus
// anchos posibles en metros. Se recorren en orden y se repiten.
const PROGRAM={
 vivienda:{front:[['sala',4,5],['dormitorio',3,4],['dormitorio',3,4]],back:[['cocina',3,3],['bano',2,2],['dormitorio',3,4]]},
 casa:{front:[['sala',4,5],['dormitorio',3,4]],back:[['cocina',3,3],['bano',2,2]]},
 oficinas:{front:[['oficina',3,4],['abierta',6,9],['oficina',3,4]],back:[['reuniones',4,5],['bano',2,2],['cocineta',2,3]]},
 comercio:{front:[['sala',4,5],['dormitorio',3,4]],back:[['cocina',3,3],['bano',2,2]]},
 hotel:{front:[['habitacion',4,4]],back:[['bano',2,2],['habitacion',4,4],['deposito',2,3]]},
 hospital:{front:[['habitacion_h',4,5]],back:[['enfermeria',4,5],['bano',2,2],['habitacion_h',4,5]]},
 colegio:{front:[['aula',7,8]],back:[['sanitario',3,3],['sala_prof',4,5],['aula',6,8]]},
 biblioteca:{front:[['lectura',8,12]],back:[['bano',2,2],['estanteria',4,6],['archivo',4,6],['estanteria',4,6]]},
 bomberos:{front:[['dormitorio_b',4,5],['sala',4,5]],back:[['cocina',3,4],['vestuario',3,4],['bano',2,2]]},
 comisaria:{front:[['oficina',3,4],['abierta',6,8]],back:[['celda',3,3],['celda',3,3],['interrogatorio',3,4],['bano',2,2],['evidencia',3,4]]},
 puesto:{front:[['oficina',3,4],['abierta',4,6]],back:[['celda',3,3],['bano',2,2],['dormitorio_b',3,4]]},
 objetivo:{front:[['oficina',3,4]],back:[['boveda',4,5],['bano',2,2]]},
};
// La planta baja: qué va en la franja de adelante (el vestíbulo siempre va frente al núcleo).
const GROUND={locales:[['local',5,8]],recepcion:[['recepcion',6,9],['oficina',3,4]],casa:[['sala',4,5],['cocina',3,3]],urgencias:[['urgencias',6,8],['consultorio',3,4]],
 aulas:[['secretaria',4,5],['aula',7,8]],lectura:[['prestamo',4,6],['lectura',8,12]],garaje:[['garaje',8,12]]};
const GROUND_BACK={locales:[['deposito',3,4],['bano',2,2]],recepcion:[['bano',2,2],['deposito',3,4]],casa:[['bano',2,2]],urgencias:[['bano',2,2],['consultorio',3,4]],
 aulas:[['comedor',6,8],['sanitario',3,3],['enfermeria',3,4]],lectura:[['bano',2,2],['estanteria',4,6],['infantil',4,6]],garaje:[['vestuario',3,4],['bano',2,2],['deposito',3,4]]};

// Parte [a,b] en cuartos según el programa (cíclico). Ningún cuarto queda de menos de 2 m: el sobrante va al último.
// Anchos pares: los tabiques caen en las juntas de los módulos de fachada de 2 m, así cada módulo es entero de un cuarto
// y lleva su ventana (un tabique a mitad de módulo dejaba ese módulo ciego).
const evenIn=(mn,mx,r)=>{const ev=[];for(let w=2*Math.ceil(mn/2);w<=mx;w+=2)ev.push(w);return ev.length?ev[Math.floor(r()*ev.length)]:2*Math.ceil(mn/2);};
// (depth: el fondo de la franja; un cuarto habitable no pasa de MINIMO.proporcion con sus lados libres: si le toca más
// largo, se parte en cuartos iguales del mismo tipo, 2026-10-15)
function fill(a,b,prog,r,start=0,depth=Infinity){const out=[];let u=a,i=start;
 // (si lo que sobra no alcanza para el cuarto que sigue —un dormitorio de 2 m no tiene dónde poner la cama—, se lo queda
 // este)
 // (2026-10-15: y si lo que sobra no llega al mínimo de este, no se hace un cuarto chico —una celda de 2 m, sin paso al
 // costado del catre—: lo suma el anterior)
 while(b-u>0){const [type,mn,mx]=prog[i%prog.length],nextMin=prog[(i+1)%prog.length][1];let w=evenIn(mn,mx,r);if(b-u-w<Math.max(2,nextMin))w=b-u;
  // (y si no hay anterior: el primer tipo del programa cuyo mínimo entra; si ninguno, un depósito)
  if(w<mn-1e-9){if(out.length){out[out.length-1].u1=b;break;}const alt=prog.find(p=>p[1]<=w+1e-9);out.push({type:alt?alt[0]:'deposito',u0:u,u1:u+w});u+=w;i++;continue;}
  const cap=HABITABLE.has(type)&&isFinite(depth)?2*Math.floor(((depth-MURO.tabique)*MINIMO.proporcion+MURO.tabique)/2+1e-9):Infinity;
  if(w>cap+1e-9){const k=Math.ceil(w/cap-1e-9),pw=2*Math.floor(w/k/2+1e-9);for(let j=0;j<k;j++){const w2=j<k-1?pw:w-pw*(k-1);out.push({type,u0:u,u1:u+w2});u+=w2;}i++;continue;}
  // (2026-11-20: un baño no se queda con el sobrante del tramo —salían baños de servicio de 4 × 4 m, 16 m², con los
  // mismos tres aparatos que uno de 2 × 4—: va de su medida y lo que sobra, si da para un cuarto, es un depósito)
  if(type==='bano'&&w>mx+1e-9&&w-mx>=2-1e-9){out.push({type,u0:u,u1:u+mx},{type:'deposito',u0:u+mx,u1:u+w});u+=w;i++;continue;}
  out.push({type,u0:u,u1:u+w});u+=w;i++;}
 return out;}

// Departamentos (vivienda y los pisos de arriba del comercio). Una franja [a,b] × [v0,v1] con el pasillo del lado
// «corr» ('v0' o 'v1') se parte en departamentos de 5–12 m de frente. Se entra por la sala (la única puerta al
// pasillo) y los demás cuartos se abren a la sala. El baño queda del lado del pasillo, sin ventana, como en un edificio
// de verdad; la cocina y los dormitorios, del lado de la fachada.
//   ≥10 m: dormitorio | sala | cocina sobre baño      7–9 m: sala con cocineta | dormitorio sobre baño
//   5–6 m: estudio | baño                             <5 m: depósito (al pasillo)
// El departamento de 6 m de fondo desde sus cuartos: los anchos de cada combinación (alcobas de mayor a menor, la sala, la
// cocina aparte si entra) y el reparto de lo que sobra. Devuelve null si ni una alcoba entra (va un estudio).
// EL PASO DE LOS TABIQUES (2026-11-21, Miguel: «calibrá las medidas para que faciliten los cálculos pero siga generando un
// mapa agradable»). Los anchos de los cuartos de un departamento se redondean a este paso, y con él se corren los
// tabiques al repartir lo que sobra. Era 0,5 m: los tabiques llegaban a la fachada en cualquier medio metro y el 12 % caía
// adentro de un módulo de 2 m a 0,5 o 1,5 m de su borde. PASO_CUARTO se lee del ambiente sólo para medir alternativas.
// (2026-11-21: se midió con 1 m y no se adoptó: casi sin ganancia y 135 fallas de usos.) ADOPTADO EL 2026-11-22, Miguel:
// «a metro entero». Con las franjas ya en 4 y 2 m, el paso de 1 m lleva los cuartos fuera del metro entero de 941 a ~190 en
// tres ciudades; lo que fallaba era la puerta de la alcoba pegada al rincón (ver `near` en layoutFloor), no el paso.
// Cuesta 16 de 727 viviendas y 9 de 698 dormitorios. FUGA_PASO: sólo para volver a medir.
// Las paredes ciegas (layoutFloor, las ventanas): las culatas y los cuartos donde se guarda.
const CULATAS_CIEGAS=globalThis.process?.env?.FUGA_CULATAS!=='0',CIEGOS=new Set(globalThis.process?.env?.FUGA_CIEGOS==='0'?[]:['deposito','boveda','archivo','evidencia']);
function apartments(a,b,v0,v1,corr,r,band,units,gmax=2){
 const out=[],D=v1-v0,inner=FRANJA.interior,split=corr==='v1'?[v0,v1-inner,v1]:[v0,v0+inner,v1];// [fachada | pasillo] en profundidad
 const facade=corr==='v1'?[split[0],split[1]]:[split[1],split[2]],hallSide=corr==='v1'?[split[1],split[2]]:[split[0],split[1]];
 // El reparto (2026-10-15, decisión de Miguel): departamentos de los largos que dan 1, 2 o 3 alcobas en esta franja
 // (unitLengths, desde unitPlan), al azar entre los que entran; lo que sobra y no llega al más corto se suma al último
 // (antes: cortes de 8–12 m al azar, y el resto —a menudo 6 m— quedaba como un monoambiente).
 const widths=[],Ls=unitLengths(D,inner,gmax);let u=a;
 if(!Ls.length||b-a<Ls[0])widths.push(b-a);
 else while(b-u>1e-9){const fit=Ls.filter(l=>l<=b-u+1e-9);if(!fit.length){widths[widths.length-1]+=b-u;break;}const w=fit[Math.floor(r()*fit.length)];widths.push(w);u+=w;if(b-u>1e-9&&b-u<Ls[0]-1e-9){widths[widths.length-1]+=b-u;break;}}
 u=a;for(const W of widths){const u0=u,u1=u+W;u=u1;
  if(W<5){out.push({type:'deposito',u0,u1,v0,v1,band});continue;}
  const unit={u0,u1,v0,v1,n:units.length+1};units.push(unit);const mirror=r()<.5,col=(x0,x1)=>mirror?[u0+u1-x1,u0+u1-x0]:[x0,x1];
  const room=(type,x0,x1,va,vb,extra={})=>{const [p,q]=col(x0,x1);const o={type,u0:p,u1:q,v0:va,v1:vb,band,unit:unit.n,...extra};out.push(o);return o;};
  // Fondo de 6 m (2026-10-12, con las reglas de zonificación de la vivienda): la franja de fachada (4 m) lleva lo que
  // necesita ventana —alcobas y sala— y la de adentro (2 m, junto al pasillo) el hall de alcobas, los baños y la zona de
  // ropas. Zona social (sala, cocina) a la entrada; la privada (alcobas y su baño) detrás de un hall: ninguna alcoba ni
  // baño abre a la sala, y no se cruza un cuarto para llegar a otro. La cocina, en línea a todo el fondo (con la ventana
  // en la punta y la lavadora adentro), da a la sala. (Con una zona de ropas aparte, la cocina de 2×4 perdía 70 cm por la
  // puerta de ropas y 45 por la ventana: mesón, estufa y nevera no entraban en una de cada tres.)
  // 16 m: 3 alcobas, 12–14: 2 alcobas, 8–10: 1 alcoba.
  // De adentro hacia afuera (2026-10-12): los cuartos van en una grilla de 0,5 m, cada uno del ancho de su mínimo (la tabla
  // cuartos-minimos.js, con el fondo de la franja); el departamento toma la combinación más completa que le entra
  // (unitPlan) y lo que sobra agranda la sala y después las alcobas. Las ventanas siguen en módulos de 2 m (las piezas
  // de la fachada): un tabique en medio de un módulo lo deja sin ventana, así que el reparto busca que cada alcoba y la
  // sala tengan un módulo entero. Orden: [alcobas sobre (baño | hall)] [sala] [cocina], el hall llega hasta la sala.
  // (2026-11-20: el baño del estudio iba de punta a punta —2 × 6 m, 12 m², con tres aparatos: 107 en cuatro ciudades—. Con
  // fondo para las dos cosas, el baño queda del lado del pasillo, sin ventana como en un edificio de verdad, y la parte de
  // la fachada es la zona de ropas del estudio, con su ventana)
  const banoEstudio=est=>{if(D>=5){const B=3,alPasillo=Math.abs(hallSide[0]-v0)<1e-6;// (3 m de baño: con los 2,5 de la franja, en uno de cada cinco no entraba la ducha)
   room('bano',u1-2,u1,alPasillo?v0:v1-B,alPasillo?v0+B:v1,{doorTo:est});room('ropas',u1-2,u1,alPasillo?v0+B:v0,alPasillo?v1:v1-B,{doorTo:est});}else room('bano',u1-2,u1,v0,v1,{doorTo:est});};
  if(D>=5&&W>=7){const f=facade,h=hallSide,P=unitPlan(W,f[1]-f[0],u0,u1,mirror,r()<.25,D,gmax);
   if(P){const {beds,salaW,cocW,bathW}=P.w;let x=u0;const bedR=beds.map(w=>{const r0=[x,x+w];x+=w;return r0;}),uB=x;
    const sala=room(cocW?'sala':'sala_cocina',uB,uB+salaW,v0,v1,{entry:true}),hall=room('hall',u0+bathW,uB,h[0],h[1],{doorTo:sala});
    bedR.forEach(([x0,x1])=>room('dormitorio',x0,x1,f[0],f[1],{doorTo:hall}));room('bano',u0,u0+bathW,h[0],h[1],{doorTo:hall});
    if(cocW)room('cocina',uB+salaW,u1,v0,v1,{doorTo:sala});}
   else{const est=room('estudio',u0,u1-2,v0,v1,{entry:true});banoEstudio(est);}}
  // (la sala, como mucho MINIMO.proporcion veces su fondo libre —con pasillos de 2 m el fondo bajó a 4 y una sala de 8×4
  // quedaba alargada—; lo que sobra, al dormitorio)
  else if(W>=10&&D>=4){const sw=2,salaMax=Math.floor(((D-MURO.tabique)*MINIMO.proporcion+MURO.tabique)/PASO_CUARTO+1e-9)*PASO_CUARTO,salaW=Math.min(W-4-sw,salaMax),dw=W-sw-salaW;// (salaMax en el paso de los tabiques: con 0,5 fijo, sala de 7,5 y dormitorio de 4,5)
   // (4 m de fondo: cocina abierta en la sala —una cocina aparte de 2×2 no tenía lugar para el mesón— y el baño a todo
   // el fondo; el hall no cabe: el dormitorio da a la sala)
   const sala=room('sala_cocina',u0+dw,u0+dw+salaW,v0,v1,{entry:true});room('dormitorio',u0,u0+dw,v0,v1,{doorTo:sala});
   room('bano',u0+dw+salaW,u1,v0,v1,{doorTo:sala});}
  // (con 4 m de fondo, el dormitorio de adelante quedaría de 2 m: ahí mejor un estudio con su baño)
  else if(W>=7&&D>=5){const sw=4;const sala=room('sala_cocina',u0,u1-sw,v0,v1,{entry:true});
   room('dormitorio',u1-sw,u1,facade[0],facade[1],{doorTo:sala});room('bano',u1-sw,u1,hallSide[0],hallSide[1],{doorTo:sala});}
  else{const est=room('estudio',u0,u1-2,v0,v1,{entry:true});banoEstudio(est);}}
 return out;}
const SUITE_BANO=()=>Math.ceil(Math.max(...(MINIMOS.bano?.hondo||[2,2]))*2-1e-6)/2;
function suites(a,b,v0,v1,corr,r,band,type){const SB=SUITE_BANO(),out=[],D=v1-v0,hall=corr==='v1'?[v1-SB,v1]:[v0,v0+SB],face=corr==='v1'?[v0,v1-SB]:[v0+SB,v1];
 // Fondo corto (menos de 5 m): suites de 6 m de frente, la habitación de 4 m entra directo del pasillo y el baño ocupa
 // todo el fondo a un costado (2 m de ancho); la cama cabe a lo largo.
 if(D<5){let u=a;while(b-u>0){let W=6;if(b-u-W<5)W=b-u;if(W>=10)W=Math.ceil(W/2);const u0=u,u1=u+W;u=u1;
   if(W<5||D<3.5){out.push({type:'deposito',u0,u1,v0,v1,band});continue;}// donde no cabe una suite: el cuarto de servicio
   const SF=SUITE.banoCostado,mir=r()<.5,bx=mir?[u1-SF,u1]:[u0,u0+SF],rx=mir?[u0,u1-SF]:[u0+SF,u1],room={type,u0:rx[0],u1:rx[1],v0,v1,band};
   out.push(room,{type:'bano',u0:bx[0],u1:bx[1],v0,v1,band,doorTo:room});}
  return out;}
 // (la franja del lado del pasillo mide un módulo —FRANJA.interior— y la habitación llega a la fachada en línea de módulo: SUITE)
 const FI=FRANJA.interior,WS=SUITE.frente,BW=SUITE.bano,hall2=corr==='v1'?[v1-FI,v1]:[v0,v0+FI],face2=corr==='v1'?[v0,v1-FI]:[v0+FI,v1];
 let u=a;while(b-u>0){let W=WS;if(b-u-W<2)W=b-u;const u0=u,u1=u+W;u=u1;
  if(W<WS){out.push({type:'deposito',u0,u1,v0,v1,band});continue;}
  const mir=r()<.5,bx=mir?[u1-BW,u1]:[u0,u0+BW],ex=mir?[u0,u1-BW]:[u0+BW,u1];
  const ent={type:'entrada',u0:ex[0],u1:ex[1],v0:hall2[0],v1:hall2[1],band};
  out.push({type,u0,u1,v0:face2[0],v1:face2[1],band,doorTo:ent},ent,{type:'bano',u0:bx[0],u1:bx[1],v0:hall2[0],v1:hall2[1],band,doorTo:ent});}
 return out;}
const ALARGA_MAX=2;
const ENSANCHE_MAX=4,TRASTEROS=[['ropas',2,2],['deposito',2,2],['deposito',2,2],['deposito',2,2]];
export function layoutFloor(L,F,level,r,opt={}){
 // Núcleo: la escalera (STAIR_W m: dos tramos de ~1,9 m, medidas reales y cómoda para jugar, 2026-10-15; antes 2 m,
 // tramos de 0,88 m) y, desde ASCENSOR.desde pisos, el ascensor de 2 m al lado. Donde no cabe —un lote de 6 m de frente y una sola
 // fila de cuartos— la escalera se angosta a ESCALERA.anchoAngosta (2,5 m: tramos de 1,13 m) y sin ascensor, para que el piso tenga cuartos.
 const {Lu,Lv}=F,T=TYPES[L.type],sw=stairWidth(Lu,Lv),lift=ASCENSOR.on&&L.floors>=ASCENSOR.desde&&!(Lv<=8&&Lu-sw-2<4),cw=sw+(lift?2:0);
 const rooms=[],corr=[],units=[];let core;
 const homes=level>0&&(L.type==='vivienda'||L.type==='comercio'||L.type==='residencial');// pisos de departamentos
 const suite=level>0&&(L.type==='hotel'||L.type==='hospital')?(L.type==='hotel'?'habitacion':'habitacion_h'):null;// pisos de habitaciones en suite
 const ground=level===0;let prog=ground?{front:GROUND[T.ground]||GROUND.recepcion,back:GROUND_BACK[T.ground]||GROUND_BACK.recepcion}:PROGRAM[L.type==='comercio'&&level>0?'vivienda':L.type]||PROGRAM.vivienda;
 // Los locales también al patio (2026-10-17, Miguel: «entrar a los edificios desde el parque interior, como si fueran
 // tiendas también por ahí»): si la mayor parte de atrás da al patio de la manzana, la franja de atrás de la planta baja
 // es otro local —del mismo giro—, con su puerta y su vidriera al patio (y el baño y el depósito al lado).
 const patioAtras=ground&&T.ground==='locales'&&(()=>{const ms=modulesIn(0,Lu);return ms.length>=3&&ms.filter(m=>F.at('back',m+1,0)==='patio').length*2>ms.length;})();
 if(patioAtras)prog={...prog,back:[['local',5,8],['bano',2,2],['deposito',3,4]]};
 // La casa de un piso, sin núcleo (lotes de una casilla de frente, 2026-10-15): un programa de casa —se entra a la
 // sala-cocina desde la calle; atrás, el dormitorio y el baño—; en 6 m de fondo (una fila), monoambiente y baño.
 const casa1=ground&&L.type==='casa'&&L.floors<2;
 // (el vidrio de la ventana más grande que puede usar este edificio: para los módulos que pide cada cuarto)
 const gFam=Math.max(...(VENTANAS_FAMILIA[L.fachada?.familia]||VENTANAS_FAMILIA.ladrillo).map(k=>VIDRIO.ventana[k]||.55));
 // (donde se vive, a lo sumo la de VENTANAS_VIVIENDA: sin vidrio entero —FACHADAS.md A2—; sólo cambia en la familia de metal)
 const gmax=RESIDENCIAL.has(L.type)?Math.min(gFam,Math.max(...VENTANAS_VIVIENDA.map(k=>VIDRIO.ventana[k]))):gFam;
 if(casa1){prog.front=Lv<=8?[['estudio',4,4],['bano',2,2]]:[['sala_cocina',6,8]];prog.back=[['dormitorio',4,4],['bano',2,2]];}
 const res=opt.reserve,clash=p=>res&&p<res.u1&&p+cw>res.u0;
 // Dónde va el núcleo (2026-10-15, decisión de Miguel: antes centrado, partía la franja de atrás en dos pedazos de 6 m
 // que sólo daban monoambientes): en el lugar —en un metro par: la fachada va en módulos de 2 m y el vestíbulo, frente al
 // núcleo, tiene que tener uno entero— que deja más franja de atrás APROVECHABLE (tramos que llegan al largo de un
 // departamento con alcoba, unitLengths), sin chocar con el paso del ala del costado; a igual resultado, en una punta.
 const backD=Lv-corridorAt(Lv)-pasilloDe(Lv),Lmin=unitLengths(backD,FRANJA.interior)[0]??Infinity;
 const coreScore=p=>{const solid=[[p,p+cw],...(res?[[res.u0,res.u1]]:[])].sort((a,b)=>a[0]-b[0]);let u=0,ok=0,waste=0;
  for(const [a,b] of solid){if(a>u){const g=a-u;if(g>=Lmin-1e-9)ok+=g;else waste+=g;}u=Math.max(u,b);}if(Lu>u){const g=Lu-u;if(g>=Lmin-1e-9)ok+=g;else waste+=g;}
  // (y la escalera no a más de ESCALERA.pasilloMax de cada punta del pasillo: evacuación)
  const far=Math.max(p,Lu-(p+cw));return ok*100-waste+(p===0||p===Lu-cw?.5:0)-(far>ESCALERA.pasilloMax?(far-ESCALERA.pasilloMax)*1e4:0);};
 let coreU=null,bestS=-Infinity;for(let p=0;p<=Lu-cw+1e-9;p+=2){if(clash(p))continue;const sc=coreScore(p);if(sc>bestS+1e-9){bestS=sc;coreU=p;}}
 if(coreU===null)coreU=Math.max(0,Math.min(Lu-cw,2*Math.round((Lu-cw)/4)));
 if(Lv<=8){// lote de 6 m de fondo: una sola fila de cuartos, núcleo en un extremo y un descanso delante
  // (sin núcleo —un piso—: los cuartos de punta a punta, sin descanso)
  const cu=opt.noCore?Lu:Lu-cw;if(!opt.noCore){core={u0:cu,v0:Lv-4,u1:Lu,v1:Lv};corr.push({u0:cu,v0:0,u1:Lu,v1:Lv-4});}
  // Un solo departamento por piso: se entra por la sala (al lado del descanso); el dormitorio y el baño (detrás del
  // dormitorio) se abren a ella. Si no cabe, un estudio con su baño.
  if(homes){units.push({u0:0,u1:cu,v0:0,v1:Lv,n:1});
   if(cu>=7){const dw=Math.min(4,cu-4),sala={type:'sala_cocina',u0:dw,u1:cu,v0:0,v1:Lv,band:'front',unit:1};
    rooms.push({type:'dormitorio',u0:0,u1:dw,v0:0,v1:Lv-2,band:'front',unit:1,doorTo:sala},{type:'bano',u0:0,u1:dw,v0:Lv-2,v1:Lv,band:'front',unit:1,doorTo:sala},sala);}
   // (2026-11-21: como en el estudio de un departamento —banoEstudio—: el baño no va de punta a punta. En la casa de una
   // sola celda quedaba de 2 × 6 m, 12 m²: 15 casas de la ciudad de 720 m, ninguna en las chicas. Con fondo para las dos
   // cosas, baño de 3 m al fondo y la zona de ropas del lado del frente)
   else{const est={type:'estudio',u0:2,u1:cu,v0:0,v1:Lv,band:'front',unit:1};
    if(Lv>=5)rooms.push({type:'ropas',u0:0,u1:2,v0:0,v1:Lv-3,band:'front',unit:1,doorTo:est},{type:'bano',u0:0,u1:2,v0:Lv-3,v1:Lv,band:'front',unit:1,doorTo:est},est);
    else rooms.push({type:'bano',u0:0,u1:2,v0:0,v1:Lv,band:'front',unit:1,doorTo:est},est);}}
  // Hotel u hospital: un pasillo de 2 m a lo largo del frente (sigue en el descanso del núcleo) y detrás, una tras otra,
  // la habitación de 4 m con su baño de 2 m al costado, cada una con su puerta al pasillo (2026-10-12: antes iban en
  // fila sin pasillo, habitación | baño | habitación…, y el baño de en medio dejaba las habitaciones sin salida).
  else if(suite){corr.push({u0:0,v0:0,u1:cu,v1:2,hall:true});let u=0;while(cu-u>0){let W=6;if(cu-u-W<5)W=cu-u;if(W>=10)W=Math.ceil(W/2);const u0=u,u1=u+W;u=u1;
    if(W<5){rooms.push({type:'deposito',u0,u1,v0:2,v1:Lv,band:'back',hall:true});continue;}
    const SB=SUITE.banoCostado,room={type:suite,u0,u1:u1-SB,v0:2,v1:Lv,band:'back',hall:true};rooms.push(room,{type:'bano',u0:u1-SB,u1,v0:2,v1:Lv,band:'back',doorTo:room});}}
  // (la casa de una fila: lo mismo —el baño de 3 m al fondo y la zona de ropas al frente, los dos abiertos al monoambiente—)
  else if(casa1&&Lv>=5){let est=null;for(const q of fill(0,cu,prog.front,r,0,Lv)){if(q.type==='bano'&&est&&q.u1-q.u0<=2.5)rooms.push({...q,type:'ropas',v0:0,v1:Lv-3,band:'front',doorTo:est},{...q,v0:Lv-3,v1:Lv,band:'front',doorTo:est});
    else{const o={...q,v0:0,v1:Lv,band:'front',chain:est?1:0};if(!est&&q.type==='estudio')est=o;rooms.push(o);}}}
  else fill(0,cu,prog.front,r,0,Lv).forEach((q,i)=>rooms.push({...q,v0:0,v1:Lv,band:'front',chain:i}));
 }else{// pasillo de 2 m a lo largo del frente
  const c0=corridorAt(Lv),P=pasilloDe(Lv);corr.push({u0:0,v0:c0,u1:Lu,v1:c0+P});
  core=opt.noCore?null:{u0:coreU,v0:c0+P,u1:coreU+cw,v1:Lv};
  // (en una franja de atrás más honda que el núcleo —las de 7,5 m de los lotes hondos—, el núcleo va contra el fondo con su
  // medida y lo de delante es un vestíbulo de la escalera, parte del pasillo: si no, quedaba un sobrante encerrado)
  if(core&&Lv-core.v0>ESCALERA.fondoNucleo+.5){const v=Lv-ESCALERA.fondoNucleo;corr.push({u0:core.u0,v0:core.v0,u1:core.u1,v1:v});core.v0=v;}
  const pass=res?{u0:res.u0,v0:c0+P,u1:res.u1,v1:Lv}:null;if(pass)corr.push(pass);
  // Adelante: en planta baja, el vestíbulo frente al núcleo y la puerta de calle; arriba, cuartos de lado a lado.
  if(ground&&!core)fill(0,Lu,prog.front,r,0,c0).forEach(q=>rooms.push({...q,v0:0,v1:c0,band:'front',street:['local','garaje','recepcion','urgencias'].includes(q.type)||casa1&&q.type==='sala_cocina'}));
  else if(ground){rooms.push({type:'vestibulo',u0:coreU,u1:coreU+cw,v0:0,v1:c0,band:'front',street:true});
   const hall=rooms[0];// un sobrante de 1 m a un lado del vestíbulo se lo queda el vestíbulo
   for(const [a,b] of [[0,coreU],[coreU+cw,Lu]])if(b-a>=2)fill(a,b,prog.front,r,0,c0).forEach(q=>rooms.push({...q,v0:0,v1:c0,band:'front',street:['local','garaje','recepcion','urgencias'].includes(q.type)}));
    else if(b>a){if(a===0)hall.u0=0;else hall.u1=Lu;}}
  else if(homes)rooms.push(...apartments(0,Lu,0,c0,'v1',r,'front',units,gmax));
  else if(suite)rooms.push(...suites(0,Lu,0,c0,'v1',r,'front',suite));
  else fill(0,Lu,prog.front,r,0,c0).forEach(q=>rooms.push({...q,v0:0,v1:c0,band:'front'}));
  // Atrás: lo que dejan el núcleo y el paso. Un sobrante de 1 m se lo queda el vecino (el núcleo o el paso).
  const solid=[core,pass].filter(Boolean).sort((a,b)=>a.u0-b.u0),gaps=[];let u=0;for(const o of solid){if(o.u0>u)gaps.push([u,o.u0]);u=Math.max(u,o.u1);}if(u<Lu)gaps.push([u,Lu]);
  // (en el hospital, la primera franja de atrás empieza con la enfermería del piso)
  // (2026-10-15, decisión de Miguel) Un tramo de la franja de atrás que no tiene ningún módulo con luz —da a una
  // medianera: el lote de atrás— no lleva cuartos habitables (ni departamentos): sus servicios (lo no habitable del
  // programa del tipo) o depósitos y baños.
  const litBack=(a,b)=>modulesIn(a,b).some(m=>['calle','avenida','patio','alto'].includes(F.at('back',m+1,level)));
  const servicios=(prog.back||[]).filter(([t])=>!HABITABLE.has(t)),SERV=servicios.length?servicios:[['deposito',3,4],['bano',2,2]];
  // (y cada tramo se parte donde cambia: la parte con luz lleva su programa; la ciega, servicios —antes bastaba un módulo
  // con luz en la punta para llenar el tramo entero de departamentos, y la parte ciega quedaba con cuartos interiores—)
  // (2026-10-18, Miguel, viendo una cocina y un baño sueltos al pasillo: «alargar el apartamento»): en los pisos de
  // departamentos el tramo ciego no queda aparte —salían la cocina y el baño del programa, sin departamento y abiertos al
  // pasillo—: si el hueco tiene luz en alguna parte, el hueco entero es de departamentos.
  const runs=[];for(const [a,b] of gaps){const ms=modulesIn(a,b);if(!ms.length){runs.push([a,b,false]);continue;}let s0=a,cur=null;const rs=[];
   for(const m of ms){const l=litBack(m,m+2);if(cur===null)cur=l;else if(l!==cur){rs.push([s0,m,cur]);s0=m;cur=l;}}rs.push([s0,b,cur]);
   // (2026-10-30: sólo si lo ciego es corto —ALARGA_MAX—: con más, el cuarto del fondo quedaba sin ventana —validar-ciudad,
   // lote 54 de la ciudad 1—; lo ciego largo queda como ensanche del pasillo)
   const ciego=rs.filter(x=>!x[2]).reduce((t,x)=>t+x[1]-x[0],0);
   if(homes&&rs.some(x=>x[2])&&ciego<=ALARGA_MAX)runs.push([a,b,true]);else runs.push(...rs);}
  // (un pedazo con luz más corto que 2 m se lo queda el de al lado)
  for(let k=0;k<runs.length;k++)if(runs[k][2]&&runs[k][1]-runs[k][0]<2&&runs.length>1){const nb=runs[k+1]&&runs[k+1][0]===runs[k][1]?runs[k+1]:runs[k-1];if(nb){if(nb===runs[k+1])nb[0]=runs[k][0];else nb[1]=runs[k][1];runs.splice(k,1);k--;}}
  gaps.length=0;const dark=new Set();for(const [a,b,l] of runs){gaps.push([a,b]);if(!l)dark.add(a+'|'+b);}
  // (2026-10-18, Miguel: «en vez de los cuartos, mejor más pasillo, con floreros y cuadros»): en los pisos de departamentos
  // el tramo ciego es un ensanche del pasillo —el 3D lo decora: town3d—; antes, la cocina y el baño del programa, sueltos
  // (2026-11-20, Miguel, viendo en el plano los edificios chicos con dos o tres medianeras: «trasteros y ropas»): cuando el
  // tramo ciego es LARGO (más de ENSANCHE_MAX) el ensanche se comía del 22 al 28 % del piso para un solo departamento
  // —medido en la ciudad 1: nueve edificios de 12 × 12 y 18 × 12 m—. Ahí va lo que un edificio de verdad pone en un fondo
  // sin luz: la zona de ropas del piso y un trastero por módulo, cada uno con su puerta al pasillo. No son habitables: no
  // piden ventana. El tramo corto sigue siendo ensanche.
  let i=0,nurse=suite==='habitacion_h';for(const [a,b] of gaps)if(b-a>ENSANCHE_MAX&&dark.has(a+'|'+b)&&homes)fill(a,b,TRASTEROS,r,0,Lv-c0-P).forEach(q=>rooms.push({...q,v0:c0+P,v1:Lv,band:'back',trastero:q.type==='deposito'}));
  else if(b-a>=2&&dark.has(a+'|'+b)&&homes)corr.push({u0:a,v0:c0+P,u1:b,v1:Lv,ensanche:true});
  else if(b-a>=2&&dark.has(a+'|'+b))fill(a,b,SERV,r,i++,Lv-c0-P).forEach(q=>rooms.push({...q,v0:c0+P,v1:Lv,band:'back'}));
  else if(b-a>=2){if(homes)rooms.push(...apartments(a,b,c0+P,Lv,'v0',r,'back',units,gmax));
   else if(suite){let a2=a;if(nurse&&b-a>=6){rooms.push({type:'enfermeria',u0:a,u1:a+4,v0:c0+P,v1:Lv,band:'back'});a2=a+4;nurse=false;}if(b-a2>=2)rooms.push(...suites(a2,b,c0+P,Lv,'v0',r,'back',suite));}else fill(a,b,prog.back,r,i++,Lv-c0-P).forEach(q=>rooms.push({...q,v0:c0+P,v1:Lv,band:'back'}));}
   else{const right=solid.find(o=>o.u0===b),left=solid.find(o=>o.u1===a),to=[right,left].find(o=>o&&o===pass)||right||left;if(to===right)right.u0=a;else if(to)left.u1=b;}// (el resto, al paso si lo hay: el núcleo queda de la medida de la escalera)
 }
 for(const q of rooms){q.Lu=Lu;q.Lv=Lv;if(L.type==='casa'&&q.type==='bano')q.propio=true;}// (para descontar el grosor de la fachada al amueblar; propio: el baño de una casa da al pasillo pero es el de la familia: lleva ducha)
 return {rooms,corr,core,lift,units,sw};}

// ---------- Etapa 7: puertas y ventanas (en el marco local) ----------
// Los módulos de fachada (de 2 m, desde la esquina del lote) que caen enteros dentro de [a,b].
const modulesIn=(a,b)=>{const out=[];for(let m=2*Math.ceil(a/2);m+2<=b+1e-9;m+=2)out.push(m);return out;};
// (¿este módulo de fachada lleva vidriera? los que quedan a un número impar de módulos de la puerta más cercana)
const conVidriera=(m,puertas)=>Math.round(Math.min(...puertas.map(d=>Math.abs(m-d)))/2)%2===1;
export function openings(L,F,plan,level,r){// (PC: el ancho de la puerta de calle de este lote —PUERTA.doble en los de sus tipos—)
 const pcDe=q=>PUERTA.doble.excepto.includes(L.type)?PUERTA.calle:PUERTA.doble.ancho;
 const doors=[],windows=[],{Lu,Lv}=F,{rooms,corr,core}=plan,c=corr[0];
 // Una puerta de 1 m en un borde [a,b] a lo largo de u (o de v), cerca de una punta (como en las casas de verdad).
 // (en una pared de 2 m —un baño, una cocineta— pegada a la esquina, con 10 cm de marco: a 40 cm partía el cuarto en dos y
 // la ducha no tenía rincón)
 // (2026-10-15) Si una punta del borde es el borde del lote, ahí está la fachada (MURO.fachada): la puerta se separa
 // FM —su cara más medio marco y 6 cm— y no 10 cm del eje, que la metía 15 cm en el muro. axis: hacia dónde corre el
 // borde ('u' o 'v'), para saber qué punta es borde. wd: el ancho real de la puerta.
 const FM=MURO.fachada+.1,edge=(axis,t)=>t<=1e-6||t>=(axis==='u'?Lu:Lv)-1e-6;
 const near=(a,b,wd=1,axis)=>{const len=b-a,rr=len>wd+.15?r():null,ea=!!axis&&edge(axis,a),eb=!!axis&&edge(axis,b),m=len<wd+.8-1e-9?.1:.4,/* (2026-11-22: el aire de 40 cm a la esquina va siempre que entra —antes sólo con más de 2,2 m de borde—: con los tabiques cada 1 m el borde entre el hall y una alcoba es de 2 m y la puerta quedaba a 10 cm del rincón, donde el muro inflado por el cuerpo y la cómoda cerraban la entrada: validar-usos, 90 fallas por ciudad) */ma=ea?Math.max(m,FM):m,mb=eb?Math.max(m,FM):m;
  if(rr===null||len<wd+ma+mb-1e-9){const lo=a+(ea?FM:.1),hi=b-(eb?FM:.1)-wd;return hi>=lo-1e-9?(lo+hi)/2:a+(len-wd)/2;}
  return rr<.5?a+ma:b-mb-wd;};
 rooms.forEach((q,i)=>{q.id=i;});
 rooms.forEach((q,i)=>{
  if(q.doorTo){// adentro del departamento: al cuarto que da (la sala), en el borde que comparten
   const o=q.doorTo;
   if(q.u1===o.u0||q.u0===o.u1){const at=q.u1===o.u0?q.u1:q.u0,a=Math.max(q.v0,o.v0),b=Math.min(q.v1,o.v1),wd=Math.min(1,b-a-.2);doors.push({axis:'v',at,from:near(a,b,wd,'v'),len:wd,a:i,b:o.id});}
   else{const at=q.v1===o.v0?q.v1:q.v0,a=Math.max(q.u0,o.u0),b=Math.min(q.u1,o.u1),wd=Math.min(1,b-a-.2);doors.push({axis:'u',at,from:near(a,b,wd,'u'),len:wd,a:i,b:o.id});}}
  else if(plan.corr.length&&Lv>8){// al pasillo
   const v=q.band==='front'?q.v1:q.v0,a=Math.max(q.u0,c.u0),b=Math.min(q.u1,c.u1);
   if(q.type==='vestibulo'){doors.push({axis:'u',at:v,from:q.u0+.5,len:q.u1-q.u0-1,a:i,b:'pasillo',wide:true});}
   else if(b-a>=1.4)doors.push({axis:'u',at:v,from:near(a,b,1,'u'),len:1,a:i,b:'pasillo'});}
  else if(q.hall){// detrás del pasillo del frente (las suites de un lote de 6 m): la puerta, a ese pasillo
   doors.push({axis:'u',at:q.v0,from:near(q.u0,q.u1,1,'u'),len:1,a:i,b:'pasillo'});}
  else{// sin pasillo: al cuarto siguiente (el último, al descanso del núcleo)
   // El último da al descanso, que ocupa los primeros Lv−4 m junto al núcleo (no a la escalera).
   const next=rooms.slice(i+1).find(o=>!o.doorTo);if(!next&&!core)return;// (sin núcleo no hay descanso: el último no abre a nada)
   doors.push({axis:'v',at:q.u1,from:next?near(Math.max(q.v0,next.v0),Math.min(q.v1,next.v1),1,'v'):near(q.v0,Math.min(q.v1,Lv-4),1,'v'),len:1,a:i,b:next?next.id:'pasillo'});}
  // Puerta de calle y vitrina en la planta baja.
  // La fachada va en módulos de 2 m: la puerta de calle ocupa uno (el garaje, dos) y en los locales los demás son vitrina.
  if(level===0&&q.street){const mods=modulesIn(q.u0,q.u1).filter(m=>['calle','avenida'].includes(F.at('front',m+1)));
   if(mods.length){const mid=(q.u0+q.u1)/2,byMid=[...mods].sort((a,b)=>Math.abs(a+1-mid)-Math.abs(b+1-mid)),garage=q.type==='garaje'&&mods.length>=2;
    const dm=garage?[byMid[0],mods.find(m=>Math.abs(m-byMid[0])===2)??byMid[1]].sort((a,b)=>a-b):[byMid[0]];
    doors.push(garage?{axis:'u',at:0,from:dm[0]+.2,len:dm[1]+2-dm[0]-.4,a:i,b:'calle',street:true,wide:true,bay:true}:{axis:'u',at:0,from:dm[0]+(2-pcDe(q))/2,len:pcDe(q),a:i,b:'calle',street:true});
    // EL PAÑO DE MURO (2026-11-21, Miguel: «en el primer piso hay mucha vidriera: vale la pena dejar también paredes», para
    // que haya dónde pintar un grafiti): en un local todos los módulos que no eran la puerta eran vidriera, y 41 de los 139
    // frentes a la calle de la ciudad 1 tenían más del 80 % de vano. Ahora se alternan desde la puerta: el módulo de al lado
    // es vidriera, el siguiente muro, el otro vidriera… Queda un paño ciego de 2 m entre vidrieras, y el local sigue con
    // su vidriera pegada a la entrada.
    if(q.type==='local')for(const m of mods)if(!dm.includes(m)&&conVidriera(m,dm))windows.push({axis:'u',at:0,from:m+.3,len:1.4,a:i,shop:true});}}
 });
 // Casa sin pasillo: la puerta de calle en el primer cuarto.
 if(level===0&&Lv<=8&&rooms.length){const m=modulesIn(rooms[0].u0,rooms[0].u1)[0];if(m!=null){doors.push({axis:'u',at:0,from:m+(2-pcDe(rooms[0]))/2,len:pcDe(rooms[0]),a:0,b:'calle',street:true});
  // (2026-11-22, la auditoría de coherencia: «un local sin vidriera», 12 en dos ciudades —el local de un lote de una sola fila
  // tenía su puerta por acá y nunca sus vidrieras—: como en los demás, vidriera y muro alternados desde la puerta)
  // (y cada local de la fila, no sólo el primero: su puerta de calle —si no la tiene— y sus vidrieras; la ciudad de 720 m
  // tenía filas de dos locales donde el segundo no tenía ni lo uno ni lo otro)
  for(const q of rooms){if(q.type!=='local'||q.v0>1e-6)continue;const ms=modulesIn(q.u0,q.u1).filter(k=>['calle','avenida'].includes(F.at('front',k+1)));if(!ms.length)continue;
   const suya=doors.find(d=>d.street&&d.axis==='u'&&Math.abs(d.at)<1e-6&&d.from>=q.u0-1e-6&&d.from+d.len<=q.u1+1e-6),dm=suya?Math.floor(suya.from/2)*2:ms[0];
   if(!suya)doors.push({axis:'u',at:0,from:dm+(2-pcDe(q))/2,len:pcDe(q),a:q.id??rooms.indexOf(q),b:'calle',street:true});
   for(const k of ms)if(k!==dm&&conVidriera(k,[dm]))windows.push({axis:'u',at:0,from:k+.3,len:1.4,a:q.id??rooms.indexOf(q),shop:true});}}}
 // Un edificio que se roba tiene al menos JUEGO.puertasRobable puertas de calle (2026-10-15): las que faltan, primero en
 // un costado que da a otra calle (lote de esquina: dos calles distintas, mejores escapes) y si no en otro módulo del
 // frente; en un cuarto de planta baja, en un módulo entero sin otra puerta.
 if(level===0&&JUEGO.robables.includes(L.type)){const calle=(s,t)=>['calle','avenida'].includes(F.at(s,t,0));
  const libre=(axis,at,m)=>!doors.some(d=>d.axis===axis&&Math.abs(d.at-at)<1e-6&&d.from<m+2&&d.from+d.len>m);
  const cands=[];for(const q of rooms){if(q.type==='bano'||q.type==='boveda')continue;
   if(q.u0<=1e-6)for(const m of modulesIn(q.v0,q.v1))if(calle('left',m+1))cands.push({k:0,d:{axis:'v',at:0,from:m+(2-pcDe(q))/2,len:pcDe(q),a:q.id,b:'calle',street:true}});
   if(q.u1>=Lu-1e-6)for(const m of modulesIn(q.v0,q.v1))if(calle('right',m+1))cands.push({k:0,d:{axis:'v',at:Lu,from:m+(2-pcDe(q))/2,len:pcDe(q),a:q.id,b:'calle',street:true}});
   if(q.v0<=1e-6)for(const m of modulesIn(q.u0,q.u1))if(calle('front',m+1))cands.push({k:1,d:{axis:'u',at:0,from:m+(2-pcDe(q))/2,len:pcDe(q),a:q.id,b:'calle',street:true}});}
  // (también el pasillo o el descanso del núcleo, si da a la calle: una entrada al hall de la escalera)
  for(const c of corr)if(c.v0<=1e-6)for(const m of modulesIn(c.u0,c.u1))if(calle('front',m+1))cands.push({k:1,d:{axis:'u',at:0,from:m+(2-pcDe(null))/2,len:pcDe(null),a:'pasillo',b:'calle',street:true}});
  // (primero en cuartos que no necesitan la luz de esa vidriera —locales, depósitos—; y cada puerta en otra casilla de 6 m
  // o en otro lado: para el motor, dos puertas en la misma casilla son una sola salida)
  const hab=c=>typeof c.d.a==='number'&&HABITABLE.has(rooms[c.d.a]?.type)?1:0,celda=d=>d.axis+'|'+d.at+'|'+Math.floor((d.from+d.len/2)/CELL);
  cands.sort((x,y)=>hab(x)-hab(y)||x.k-y.k);const usadas=new Set(doors.filter(d=>d.street).map(celda));
  for(const c of cands){if(usadas.size>=JUEGO.puertasRobable)break;const m=c.d.from-.45;if(libre(c.d.axis,c.d.at,m)&&!usadas.has(celda(c.d))){doors.push(c.d);usadas.add(celda(c.d));}}}
 // Al patio de la manzana (2026-10-17): en la planta baja, el local de atrás abre al patio —puerta en el módulo del medio
 // y vidriera en los otros, como el de la calle—; y todo edificio que da al patio tiene al menos una puerta ahí, desde el
 // pasillo si llega atrás o, si no, desde un cuarto de atrás que no sea baño, bóveda ni celda. Son
 // puertas de afuera (street, como las de calle: el 3D las corta en la fachada y les pone hoja) que dan al patio (patio).
 if(level===0){const alPatio=t=>F.at('back',t,0)==='patio',libre=m=>!doors.some(d=>d.axis==='u'&&Math.abs(d.at-Lv)<1e-6&&d.from<m+2&&d.from+d.len>m);
  for(const q of rooms){if(q.type!=='local'||q.band!=='back'||q.v1<Lv-1e-6)continue;const mods=modulesIn(q.u0,q.u1).filter(m=>alPatio(m+.2)&&alPatio(m+1.8)&&libre(m));if(!mods.length)continue;
   const mid=(q.u0+q.u1)/2,dm=[...mods].sort((a,b)=>Math.abs(a+1-mid)-Math.abs(b+1-mid))[0];q.alPatio=true;
   doors.push({axis:'u',at:Lv,from:dm+(2-pcDe(q))/2,len:pcDe(q),a:q.id,b:'patio',street:true,patio:true});
   for(const m of mods)if(m!==dm&&conVidriera(m,[dm]))windows.push({axis:'u',at:Lv,from:m+.3,len:1.4,a:q.id,shop:true});}
  // (atrás o en un costado: en un lote de esquina el patio puede quedar al lado)
  if(!doors.some(d=>d.patio)){const cands=[],LADOS=[['back','u',Lv,(r)=>r.v1>=Lv-1e-6,r=>[r.u0,r.u1]],['left','v',0,r=>r.u0<=1e-6,r=>[r.v0,r.v1]],['right','v',Lu,r=>r.u1>=Lu-1e-6,r=>[r.v0,r.v1]]];
   const da=(s,t)=>F.at(s,t,0)==='patio',suelta=(ax,at,m)=>!doors.some(d=>d.axis===ax&&Math.abs(d.at-at)<1e-6&&d.from<m+2&&d.from+d.len>m);
   for(const [side,ax,at,toca,tramo] of LADOS){
    for(const c of corr)if(toca(c))for(const m of modulesIn(...tramo(c)))if(da(side,m+.2)&&da(side,m+1.8)&&suelta(ax,at,m))cands.push({k:0,m,ax,at,a:'pasillo',q:null});
    for(const q of rooms)if(toca(q)&&!['bano','boveda','celda','sanitario'].includes(q.type))for(const m of modulesIn(...tramo(q)))if(da(side,m+.2)&&da(side,m+1.8)&&suelta(ax,at,m))cands.push({k:1+(HABITABLE.has(q.type)?1:0),m,ax,at,a:q.id,q});}
   cands.sort((x,y)=>x.k-y.k||(x.ax==='u'?0:1)-(y.ax==='u'?0:1));const c=cands[0];
   if(c)doors.push({axis:c.ax,at:c.at,from:c.m+(2-pcDe(c.q))/2,len:pcDe(c.q),a:c.a,b:'patio',street:true,patio:true});}}
 // Ascensor y escalera dan al pasillo (o al descanso).
 // El núcleo: el ascensor ocupa sus primeros 2 m (si hay) y la escalera los 2 m siguientes; cada uno con su puerta al
 // pasillo (la de la escalera, un vano de 1,8 m frente a sus dos carriles).
 if(core){const sx0=plan.lift?core.u0+2:core.u0;
  // (contra el borde del lote, la fachada: FM, como en near)
  if(plan.lift)doors.push({axis:'u',at:core.v0,from:core.u0+(edge('u',core.u0)?FM:.3),len:1.4,a:'nucleo',b:'pasillo',core:true});
  const s0=sx0+(edge('u',sx0)?FM:.1),s1=sx0+plan.sw-(edge('u',sx0+plan.sw)?FM:.1);
  doors.push({axis:'u',at:core.v0,from:s0,len:s1-s0,a:'escalera',b:'pasillo',core:true,stair:true});}
 // Ventanas: en cada borde de cuarto que da a la calle o al patio (nunca a una medianera ni a la nada).
 // (se mira qué hay afuera en el lugar de cada ventana: un lado puede ser en parte calle y en parte el vecino)
 // 'alto': el muro que asoma por encima de un vecino más bajo (en ese piso, ya da afuera).
 let piezaDelPiso=null;
 // (2026-11-22, Miguel: «aumentar las paredes para pintar sin perder la esencia de una ciudad coherente»: LAS CULATAS. El
 // muro que asoma por encima de un vecino más bajo —'alto'— está sobre el lindero, y ahí la norma no deja abrir ventanas:
 // en las ciudades colombianas esas paredes son ciegas y son donde se pintan los murales. Antes llevaban ventana.
 // FUGA_CULATAS=0 lo deja como antes, sólo para medir)
 // (salvo que un cuarto habitable no llegue sin ellas a su luz mínima —MINIMO.luz, con la ventana más grande de su familia—:
 // ese cuarto sí abre a la culata. Sin la excepción, 8 salas quedaban sin ventana en la ciudad 1: validar-ciudad)
 const VENTANA_EN=CULATAS_CIEGAS?['calle','avenida','patio']:['calle','avenida','patio','alto'],glazed=(s,t)=>VENTANA_EN.includes(F.at(s,t,level)),glazedAlto=(s,t)=>['calle','avenida','patio','alto'].includes(F.at(s,t,level));
 const vidrioMax=Math.max(...(RESIDENCIAL.has(L.type)?VENTANAS_VIVIENDA:VENTANAS_FAMILIA[L.fachada?.familia]||VENTANAS_FAMILIA.ladrillo).map(k=>VIDRIO.ventana[k]??.55));
 for(const q of rooms){
  const edges=[];if(q.v0===0&&!(level===0&&q.type==='local'))edges.push({side:'front',axis:'u',at:0,a:q.u0,b:q.u1});
  if(q.v1===Lv&&!q.alPatio)edges.push({side:'back',axis:'u',at:Lv,a:q.u0,b:q.u1});// (el local al patio ya tiene su vidriera)
  if(q.u0===0)edges.push({side:'left',axis:'v',at:0,a:q.v0,b:q.v1});
  if(q.u1===Lu)edges.push({side:'right',axis:'v',at:Lu,a:q.v0,b:q.v1});
  // Una ventana por módulo de 2 m que cae entero en el borde del cuarto (los cortados por un tabique quedan de muro).
  // (en un módulo con puerta de calle no va ventana)
  const doorIn=(e,m)=>doors.some(d=>d.street&&d.axis===e.axis&&Math.abs(d.at-e.at)<1e-6&&d.from<m+2&&d.from+d.len>m);
  // (2026-11-21, calibración: un baño cuyo borde a la fachada es un solo módulo —2 m— va sin ventana. Con las franjas de
  // 2,5 m ese borde no contenía un módulo entero y nunca la tenía; al calibrarlas a 2 m empezó a tenerla, justo en la pared
  // corta, y ahí no entraban la ducha ni el lavamanos: 65 baños sin ducha en dos ciudades)
  // (2026-11-22, lo mismo: lo que se guarda —depósitos, bóvedas, archivos, trasteros— no lleva ventana, como una bodega)
  if(CIEGOS.has(q.type)||q.trastero)continue;
  // (2026-11-22, la auditoría de coherencia: el baño de planta baja no abre ventana a la calle —desde la vereda se vería
  // adentro—: ventila por extracción, como los demás baños sin ventana; al patio, sí. 40 en dos ciudades)
  const bajoALaCalle=level===0&&(q.type==='bano'||q.type==='sanitario');
  const saltadas=[];const pone=ok=>{const n0=windows.length;saltadas.length=0;for(const e of edges){if(q.type==='bano'&&e.b-e.a<=2+1e-6)continue;const wd=q.type==='bano'?.8:1.2;const cand=modulesIn(e.a,e.b).filter(m=>!doorIn(e,m)&&ok(e.side,m+.2)&&ok(e.side,m+1.8)&&!(bajoALaCalle&&['calle','avenida'].includes(F.at(e.side,m+1,level))));
    // PAÑOS PARA PINTAR (2026-11-28, Miguel: «des espacios entre puertas y ventanas para poder dar continuidad a las pinturas»): la ventana va
    // módulo por medio —los de índice par de la fachada, los mismos en todos los pisos—, así entre dos ventanas queda un paño ciego de
    // PANO.ciego m de arriba abajo del edificio. Un cuarto que sólo toca módulos impares se queda con el primero: ninguno pierde su ventana.
    const pares=PANO.on?cand.filter(m=>Math.round(m/2)%PANO.cada===0):cand,van=pares.length||windows.length>n0?pares:cand.slice(0,1);
    for(const m of van)windows.push({axis:e.axis,at:e.at,from:m+1-wd/2,len:wd,a:q.id});for(const m of cand)if(!van.includes(m))saltadas.push({axis:e.axis,at:e.at,from:m+1-wd/2,len:wd,a:q.id});}return windows.length-n0;};
  let n=pone(glazed);
  // (si con los paños el cuarto no llega a la luz que se le pide —luzPedida—, recupera de a una las ventanas que se saltó)
  const recupera=k=>{if(HABITABLE.has(q.type))while(saltadas.length&&k*vidrioMax<(q.u1-q.u0)*(q.v1-q.v0)*luzPedida()-1e-9){windows.push(saltadas.shift());k++;}return k;};n=recupera(n);
  if(CULATAS_CIEGAS&&HABITABLE.has(q.type)&&n*vidrioMax<(q.u1-q.u0)*(q.v1-q.v0)*MINIMO.luz-1e-9){windows.splice(windows.length-n,n);recupera(pone(glazedAlto));}}
 // La pieza de cada ventana (2026-10-15, decisión de Miguel): la del estilo del edificio (primer piso ventana1, más
 // arriba ventana); si a un cuarto habitable no le alcanza para MINIMO.luz de su piso con el vidrio medido (VIDRIO), todas
 // sus ventanas suben a la pieza más chica de su familia que alcance (o a la más grande). El 3D dibuja w.pieza.
 {const fa=L.fachada||{},fam=RESIDENCIAL.has(L.type)?VENTANAS_VIVIENDA:VENTANAS_FAMILIA[fa.familia]||VENTANAS_FAMILIA.ladrillo,g=k=>VIDRIO.ventana[k]??.55;
  // (2026-10-18: también la planta baja —sus ventanas que no son vidriera: el 3D ya no dibuja vidriera fuera de un local—)
  for(const q of rooms){if(!HABITABLE.has(q.type))continue;const ws=windows.filter(w=>w.a===q.id&&!(level===0&&esVidriera(L.type,w)));if(!ws.length)continue;
   const need=(q.u1-q.u0)*(q.v1-q.v0)*MINIMO.luz,base=(level<=1&&ws[0].len>=1?fa.ventana1:fa.ventana)||'cuadrada';
   const opts=[...new Set([base,...fam])].filter(k=>g(k)>=g(base)-1e-9).sort((a,b)=>g(a)-g(b)),pick=opts.find(k=>g(k)*ws.length>=need-1e-9)||opts[opts.length-1];
   if(pick!==base)for(const w of ws)w.pieza=pick;}
  // (2026-11-22, la auditoría de coherencia: «ventanas de un mismo piso a distinta altura», 339 fachadas en dos ciudades.
  // Cada cuarto elegía la pieza que le daba su luz y en un mismo piso quedaban ventanas de alturas distintas, como no pasa
  // en un edificio de verdad. Ahora todas las ventanas del piso —también las de los baños— llevan la misma: la mayor que
  // haya pedido alguno de sus cuartos)
  // (la pieza queda escrita en cada ventana: sin ella, la fachada elegía otra para las angostas —las de los baños, de 0,8 m— y
  // para las del pasillo y la escalera, que se ponen más abajo; las de éstas se igualan allá)
  // (también el ventanal: si un cuarto lo necesita para su luz, todo el piso lo lleva —la ciudad de 720 m tenía pisos con
  // ventanales y ventanas comunes mezclados—)
  {const ws=windows.filter(w=>!w.shop&&!w.escalera&&!(level===0&&esVidriera(L.type,w))),base=(level<=1?fa.ventana1:fa.ventana)||'cuadrada';
   const mayor=ws.reduce((m,w)=>{const k=w.pieza||base;return g(k)>g(m)?k:m;},base);for(const w of ws)w.pieza=mayor;piezaDelPiso=mayor;}}
 // La escalera también tiene ventanas donde el núcleo da a la fachada (el pozo del ascensor no).
 // LA ESCALERA, SIN VENTANAS (2026-11-22, Miguel: «las ventanas en el giro de la escalera quedan mal: ¿lo podemos cuadrar en el
 // motor?»). La escalera en U sube por los costados desde la puerta y descansa al fondo a media altura del piso (1,5 m):
 // cualquier ventana del núcleo, a la altura de las de su piso, queda cruzada por un tramo o por la losa del descanso. Para
 // que cuadrara habría que correrla medio piso, y eso saca la ventana de su módulo de 2 × 3 m. El muro de la escalera va
 // ciego en todos sus lados, como en tantos edificios, y se puede pintar. (Antes llevaba ventana donde el núcleo daba al
 // fondo; el 2026-11-22 se probó también al frente y a los costados.)
 // EL VENTANAL DE LA ESCALERA (2026-11-22, Miguel: «para la pared de la escalera, un ventanal para ver hacia el patio»): en
 // el muro del fondo del núcleo —el del descanso— cuando da al patio, un vidrio casi de piso a techo en cada piso
 // (Metal_FullWindow: 1,80 × 2,64 m dentro del módulo de 2 × 3). Uno encima del otro forman una franja de vidrio por la
 // que se ve subir la escalera, como en una torre de escalera: el descanso y los tramos se ven detrás del vidrio en vez
 // de cortar una ventana chica. Es otro elemento: no entra en la pieza pareja del piso (w.escalera).
 if(core&&core.v1===Lv){const st0=plan.lift?core.u0+2:core.u0;for(const m of modulesIn(st0,core.u1))if(F.at('back',m+.2,level)==='patio'&&F.at('back',m+1.8,level)==='patio')windows.push({axis:'u',at:Lv,from:m+.1,len:1.8,a:'nucleo',pieza:'ventanal',escalera:true});}/* (2026-11-24, Miguel: «las ventanas a lo alto no son muy realistas: normalmente el piso hace que las ventanas estén más alejadas del piso»: el ventanal, con antepecho de 0,9 m —antes Metal_FullWindow, de 6 cm a 2,7 m: apiladas, una sola franja de vidrio—) */
 // El pasillo del frente de las suites angostas: una ventana por módulo, como los cuartos.
 for(const h of corr.filter(h=>h.hall))for(const m of modulesIn(h.u0,h.u1))if(glazed('front',m+.2)&&glazed('front',m+1.8))windows.push({axis:'u',at:0,from:m+.4,len:1.2,a:'pasillo'});
 // El pasillo, con una ventana en cada punta que da afuera.
 // (centrada en el pasillo y del largo que le entra: con 2 m era de 1,2 a 0,4 del borde; con el de 1,5 se pasaba al cuarto de atrás)
 if(Lv>8&&c.v0%2===0){const P=c.v1-c.v0,wl=Math.min(1.2,P-.3);for(const [s,u] of [['left',0],['right',Lu]])if(glazed(s,c.v0+P/2))windows.push({axis:'v',at:u,from:c.v0+(P-wl)/2,len:wl,a:'pasillo'});}
 // (la escalera y el pasillo, con la pieza del piso: ver arriba)
 if(piezaDelPiso)for(const w of windows)if(!w.shop&&!w.pieza&&!(level===0&&esVidriera(L.type,w)))w.pieza=piezaDelPiso;
 // (2026-11-21, lo encontró la fachada medida —validar-fachada-medida—: la ventana del remate del pasillo se ponía sin mirar
 // si en ese tramo de la fachada ya había una puerta de afuera —la del patio—, y quedaban una encima de la otra. La puerta
 // gana: sale la ventana que la pisa)
 for(let i=windows.length-1;i>=0;i--){const w=windows[i];if(doors.some(d=>d.street&&d.axis===w.axis&&Math.abs(d.at-w.at)<1e-6&&d.from<w.from+w.len-.01&&d.from+d.len>w.from+.01))windows.splice(i,1);}
 return {doors,windows};}
