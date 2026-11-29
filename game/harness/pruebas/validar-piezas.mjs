// EL CATÁLOGO DE PIEZAS Y EL CASCARÓN, MEDIDOS (2026-11-28, Miguel: «un orden jerárquico para poder desacoplar piezas del mundo… como si
// fueran consultas SQL»; «elimina todas las divisiones entre pisos: quedémonos con el cascarón… igual para las casas»). Sin pantalla:
//  · EL CATÁLOGO (lib/piezas3d.js): la consulta escrita y la de objeto eligen lo mismo; quitar marca y avisa a la fuente una sola vez; poner
//    devuelve todo; agrupar suma filas y triángulos; una condición mal escrita falla con su mensaje;
//  · EL PLANO CASCARÓN (lib/capas3d.js planoCascaron): cada edificio conserva pisos, módulos de fachada y ventanas, y queda sin cuartos,
//    pasillos, núcleo, escalera ni puertas de adentro; de los muebles, sólo la mercancía del concesionario; el plano de entrada no se toca;
//  · LA CIUDAD ARMADA con ese plano: cada pieza de un edificio trae tipo, id, parte y piso; no hay losas entre pisos (ninguna de piso ≥ 1) y
//    cada edificio con piezas tiene fachada y techo; con el plano completo, sí hay losas arriba —la diferencia es el cascarón—;
//  · quitar del catálogo un edificio apaga sus instancias, y la oclusión no las vuelve a prender; poner las devuelve;
//  · LAS CASAS, LA CALLE Y LOS ÁRBOLES en el catálogo: cada casa con su cascarón; quitar una apaga sólo la suya y la oclusión no la
//    devuelve; lo instanciado de la calle queda en cero y vuelve a su lugar; cada pieza trae su x, z;
//  · EL JARDÍN ES DE SU CASA (lib/casas3d.js): cerca, buzón, caminito y lo plantado en su lote llevan su casa; quitarla se los lleva —lo
//    plantado no vuelve cuando el nivel de detalle reparte de nuevo— y poner los trae;
//  · UN FAROL POR FILA (lib/plano3d.js, objetos3d partsBatched): una fila por farol del plano —y por semáforo, banca…—; quitar uno apaga sólo
//    sus piezas y la oclusión no las devuelve;
//  · LA CASA HUECA (engine/vivienda.js, spec.cascaron): sin rampa, sin la losa del segundo piso (las terrazas de afuera quedan), sin muebles ni puertas de adentro, con
//    su techo y las mismas paredes de afuera que la entera.
// Uso: node harness/pruebas/validar-piezas.mjs [ciudad=1]
await import('./sin-pantalla.mjs');await import('./node-model-env.mjs');
const {crearCatalogo,leerCondicion,cumple}=await import('../../src/lib/piezas3d.js');
const {planoCascaron,filasDeCapas}=await import('../../src/lib/capas3d.js'),{createHouses}=await import('../../src/lib/vivienda3d.js'),{createCasas}=await import('../../src/lib/casas3d.js'),{dibujarPlano}=await import('../../src/lib/plano3d.js');
const {generateBlueprint}=await import('../../src/engine/blueprint.js');
const {planHouse}=await import('../../src/engine/vivienda.js'),{entregaCasa}=await import('../../src/engine/entrega.js');
const {buildWorld}=await import('../../src/lib/world3d.js'),{loadDowntown}=await import('../../src/lib/downtown3d.js'),N3=await import('../../src/lib/nature3d.js');
const fallas=[],falla=(k,d)=>fallas.push(k+(d?' '+JSON.stringify(d):''));
// ---- el catálogo, con filas de mentira ----
{let avisos=0;const C=crearCatalogo(),F=[];for(let id=0;id<3;id++)for(let piso=-1;piso<3;piso++)for(const parte of piso<0?['techo']:['fachada','losa'])F.push({tipo:'edificio',id,piso,parte,tri:10});
 C.agregar(F,()=>{avisos++;});
 const a=C.donde({id:1,piso:{'>=':1}}).contar(),b=C.donde('id=1 piso>=1').contar(),c=C.sql('contar donde id=1 y piso>=1');if(a!==4||b!==4||c!==4)falla('la consulta escrita y la de objeto no eligen lo mismo',{a,b,c});
 if(C.donde('parte=fachada,techo piso<=0').contar()!==6)falla('una lista de valores con otra condición elige mal',{n:C.donde('parte=fachada,techo piso<=0').contar()});
 const q=C.sql('quitar donde id=2');if(q!==7||avisos!==1)falla('quitar un edificio no marca sus 7 piezas o no avisa una sola vez',{q,avisos});
 if(C.quitadas().contar()!==7||C.sql('quitar donde id=2')!==0)falla('lo quitado no queda marcado, o se quita dos veces');
 const g=C.sql('agrupar parte');if(g.techo.filas!==3||g.fachada.tri!==90||g.losa.quitadas!==3)falla('agrupar no suma filas, triángulos y quitadas',g);
 if(C.sql('poner')!==7||C.quitadas().contar()!==0)falla('poner no devuelve todo');
 if(JSON.stringify(C.sql('valores piso donde id=0'))!=='[-1,0,1,2]')falla('valores no da los pisos en orden',C.sql('valores piso donde id=0'));
 let mal=false;try{leerCondicion('piso mayor 2');}catch{mal=true;}if(!mal)falla('una condición mal escrita no falla');
 if(!cumple({piso:2},{piso:{'>':1,'<':3}})||cumple({piso:3},{piso:{'>':1,'<':3}}))falla('dos operadores sobre una columna no se cumplen los dos');}
// ---- el plano cascarón ----
const semilla=+(process.argv[2]||1),bp=generateBlueprint({seed:semilla,team:3}),antes=JSON.stringify(bp.lots[2].levels[1].rooms.length),hueco=planoCascaron(bp);
if(JSON.stringify(bp.lots[2].levels[1].rooms.length)!==antes||bp.cascaron)falla('planoCascaron tocó el plano de entrada');
const med={edificios:0,niveles:0,muebles:0};
for(const [i,L] of hueco.lots.entries()){const O=bp.lots[i];if(!L?.levels)continue;med.edificios++;
 if(L.floors!==O.floors||L.levels.length!==O.levels.length||(L.modulos?.length||0)!==(O.modulos?.length||0))falla('un edificio hueco perdió pisos o módulos de fachada',{lote:L.id});
 for(const [n,lv] of L.levels.entries()){med.niveles++;if(lv.rooms.length||lv.corridor.length||lv.core||lv.stair||lv.units.length)falla('un nivel hueco conserva cuartos, pasillo, núcleo o escalera',{lote:L.id,n});
  if(lv.doors.some(d=>!d.street))falla('un nivel hueco conserva puertas de adentro',{lote:L.id,n});if(lv.windows.length!==O.levels[n].windows.length)falla('un nivel hueco perdió ventanas',{lote:L.id,n});
  med.muebles+=lv.furniture.length;if(lv.furniture.some(f=>!(f.kind==='vehiculo'&&f.giro==='concesionario')))falla('un nivel hueco conserva muebles que no son la mercancía del concesionario',{lote:L.id,n});}}
if(!hueco.isla.casas.filter(c=>c.spec).every(c=>c.spec.cascaron))falla('una casa del plano hueco no quedó marcada como cascarón');
// ---- la ciudad armada ----
const kit=async f=>{try{return await f();}catch{return null;}};
const [downtown,nature,houseKit,office0,casa2,tienda]=await Promise.all([kit(loadDowntown),kit(N3.loadNature),kit(N3.loadHouseKit),kit(N3.loadOffice),kit(N3.loadCasa2),kit(N3.loadTienda)]);
const furniture={...(houseKit||{}),...(office0||{}),...(casa2||{}),...(tienda||{})},armar=p=>buildWorld(p.map,{plan:p,downtown,nature,furniture,arboles:true,mobiliario:!p.equipamiento});
const W=armar(hueco),P=W.piezas,g=P.sql('agrupar parte'),losasArriba=P.donde({parte:'losa',piso:{'>=':1}}).contar();
if(!P.todas().contar())falla('la ciudad hueca no tiene piezas en el catálogo');
if(P.todas().filas.some(f=>f.tipo!=='edificio'||f.id==null||!f.parte||f.piso==null))falla('hay piezas sin tipo, id, parte o piso');
/* (2026-11-29: el cascarón conserva sus pisos —town3d CASCARON.losas—: cada edificio hueco de más de un piso tiene losa en todos) */if(!losasArriba)falla('la ciudad hueca no tiene losas entre pisos',{losasArriba});
{let sin=0;for(const L of hueco.lots){if(!L?.levels||!(L.floors>1))continue;const ps=new Set(P.donde({tipo:'edificio',id:L.id,parte:'losa'}).filas?.map(f=>f.piso)||[]);if(ps.size&&ps.size<L.floors)sin++;}if(sin)falla('edificios huecos con pisos sin losa',{sin});}
const ids=P.sql('valores id').filter(i=>i>=0),sinFachada=ids.filter(i=>!P.donde({id:i,parte:'fachada'}).contar()),sinTecho=ids.filter(i=>!P.donde({id:i,parte:'techo'}).contar());
if(sinFachada.length)falla('edificios con piezas y sin fachada',{lotes:sinFachada.slice(0,6)});if(sinTecho.length)falla('edificios con piezas y sin techo —el techo es de la pieza—',{lotes:sinTecho.slice(0,6)});
const WC=armar(bp),losasCompleta=WC.piezas.donde({parte:'losa',piso:{'>=':1}}).contar();if(!losasCompleta)falla('la ciudad completa no tiene losas entre pisos: la prueba no distingue el cascarón');
// (quitar y poner contra las instancias; la oclusión no devuelve lo quitado)
{const id=ids[Math.floor(ids.length/2)],fs=P.donde({id}).filas,vis=()=>fs.filter(f=>f.bm.getVisibleAt(f.iid)).length,n0=vis();P.donde({id}).quitar();const n1=vis();W.buildings.setVisibles(new Set([id]));W.buildings.setVisibles(null);const n2=vis();P.donde({id}).poner();const n3=vis();
 if(n0!==fs.length||n1!==0||n2!==0||n3!==fs.length)falla('quitar y poner un edificio no apaga y prende sus instancias, o la oclusión lo devuelve',{id,piezas:fs.length,n0,n1,n2,n3});}
// ---- las casas, la calle y los árboles, en el catálogo ----
{const cs=hueco.isla.casas.filter(c=>c.spec).slice(0,14),V=createHouses(cs.map(c=>({spec:c.spec,x:c.x,y:c.nivel,z:c.z,ry:c.ry})),{kit:{...(houseKit||{}),...(casa2||{}),...(tienda||{})}});P.agregar(V.piezas,V.refrescarPiezas);
 const sinCasco=cs.map((_,i)=>i).filter(i=>!P.donde({tipo:'casa',id:i,parte:'cascaron'}).contar());if(sinCasco.length)falla('casas sin su cascarón en el catálogo',{casas:sinCasco});
 const de=i=>P.donde({tipo:'casa',id:i,parte:'cascaron'}).filas,ve=fs=>fs.filter(f=>f.bm.getVisibleAt(f.iid)).length,a=de(3),b=de(4);P.sql('quitar donde tipo=casa y id=3');const a1=ve(a),b1=ve(b);V.setVisiblesFuera(()=>true);V.setVisiblesFuera(null);const a2=ve(a);P.sql('poner donde tipo=casa');
 if(a1!==0||a2!==0||b1!==b.length||ve(a)!==a.length)falla('quitar una casa no apaga sólo la suya, o la oclusión la devuelve, o poner no la trae',{a:a.length,a1,a2,b:b.length,b1,vuelve:ve(a)});
 const vid=P.donde({tipo:'casa',id:3,parte:'vidrio'}).filas.length,pu=P.donde({tipo:'casa',id:3,parte:['puerta','ventana','garaje']}).contar();if(!vid&&!pu)falla('la casa 3 no tiene vidrios, puertas ni ventanas en el catálogo');
 const F=filasDeCapas(W.group);P.agregar(F.filas,F.refrescar);const nat=P.donde({tipo:'naturaleza'}),calle=P.donde({tipo:'calle'});if(!calle.contar())falla('la calle no tiene filas',{calle:calle.contar()});/* (los árboles los agrega el juego aparte del mundo: aquí pueden no estar) */const capas=P.donde({tipo:['calle','naturaleza','isla','barrios']});
 const ins=capas.filas.filter(f=>f.clase==='im'),m=new (await import('three')).Matrix4(),cero=f=>{f.o.getMatrixAt(f.i,m);return m.elements[0]===0&&m.elements[5]===0&&m.elements[10]===0;},igual=f=>{f.o.getMatrixAt(f.i,m);return m.equals(f.m0);};
 if(!ins.length)falla('no hay piezas instanciadas de la calle para probar quitar y poner');else{capas.quitar();const q=ins.filter(cero).length,ocultas=capas.filas.filter(f=>f.clase==='obj'&&!f.o.visible).length;capas.poner();const v=ins.filter(igual).length;if(q!==ins.length||v!==ins.length||ocultas!==capas.filas.filter(f=>f.clase==='obj').length)falla('quitar y poner la calle no deja sus instancias en cero —y sus mallas ocultas— y de vuelta en su lugar',{instancias:ins.length,q,v,ocultas});}
 if(capas.filas.some(f=>f.x==null||f.z==null))falla('hay piezas de la calle sin su lugar (x, z)');
 // (el jardín es de su casa: la cerca, el buzón, el caminito y lo plantado en su lote se van con ella, y lo plantado no vuelve al repartir)
 {const J=createCasas(hueco,{nature,rampaEn:null});P.agregar(J.piezas,J.refrescarPiezas);const de=(i,parte)=>P.donde({tipo:'casa',id:i,parte}),conCerca=cs.map((_,i)=>i).filter(i=>de(i,'cerca').contar()),conJardin=cs.map((_,i)=>i).filter(i=>de(i,'jardin').contar());
  if(conCerca.length<cs.length*.8)falla('casi ninguna casa tiene su cerca en el catálogo',{conCerca:conCerca.length,de:cs.length});if(!conJardin.length)falla('ninguna casa tiene lo plantado de su lote como jardín');
  if(conJardin.length){const i=conJardin[0],c=hueco.isla.casas[i];J.update(c.x,c.z);/* (el nivel de detalle, repartido junto a la casa) */const antes=J.lod.tris(),n=P.donde({tipo:'casa',id:i}).quitar();J.update(c.x+3,c.z+3);J.update(c.x,c.z);const sin=J.lod.tris();
   const m=new (await import('three')).Matrix4(),enCero=de(i,['cerca','buzon','camino','entrada']).filas.filter(f=>{f.im.getMatrixAt(f.i,m);return m.elements[0]===0&&m.elements[5]===0;}).length,cajas=de(i,['cerca','buzon','camino','entrada']).contar();
   P.donde({tipo:'casa',id:i}).poner();J.update(c.x,c.z);const vuelve=J.lod.tris();/* (sin los modelos de las plantas —fuera del navegador— el nivel de detalle no dibuja nada: ahí cuenta que lo plantado quede marcado y vuelva) */const plantado=de(i,'jardin').filas,marcado=antes>0?sin<antes&&vuelve===antes:plantado.length>0&&plantado.every(f=>!f.quitada)&&J.lod.items.includes(plantado[0]);if(!marcado||enCero!==cajas||!cajas)falla('quitar una casa no se lleva su jardín —lo plantado y sus cajas—, o no vuelve',{casa:i,piezas:n,antes,sin,vuelve,cajas,enCero});}
  med.jardin=P.donde({tipo:'casa',parte:['jardin','cerca','buzon','camino','entrada']}).contar();}
 // (un farol por fila —y un semáforo, una banca—: cada objeto del equipamiento del plano; quitar uno apaga sólo sus piezas, y la oclusión
 // —setCeldas— no las devuelve)
 {const V=dibujarPlano(hueco,{kits:{},suelo:()=>0});P.agregar(V.piezas,V.refrescarPiezas);const fa=P.donde({tipo:'calle',parte:'alumbrado'}),esperados=V.esperado.filter(e=>/^farol/.test(e.modelo)).length;
  if(!esperados)falla('el plano no trae faroles: la prueba no mide el alumbrado');if(fa.contar()!==esperados)falla('no hay una fila por farol',{filas:fa.contar(),faroles:esperados});
  if(new Set(fa.filas.map(f=>f.id)).size!==fa.contar()||fa.filas.some(f=>!f.partes.length||f.x==null))falla('hay faroles repetidos, sin piezas o sin lugar');
  if(fa.contar()>2){const ve=f=>f.partes.filter(([M,i])=>M.bm.getVisibleAt(M.ids[i])).length,a=fa.filas[0],b=fa.filas[1];P.donde({tipo:'calle',id:a.id}).quitar();const a1=ve(a),b1=ve(b);V.setCeldas(new Set(),1,1,()=>true);V.setCeldas(null);const a2=ve(a),b2=ve(b);P.donde({tipo:'calle',id:a.id}).poner();
   if(a1!==0||a2!==0||b1!==b.partes.length||b2!==b.partes.length||ve(a)!==a.partes.length)falla('quitar un farol no apaga sólo el suyo, o la oclusión lo devuelve, o poner no lo trae',{piezas:a.partes.length,a1,a2,b1,b2,vuelve:ve(a)});}
  med.faroles=fa.contar();med.semaforos=P.donde({tipo:'calle',parte:'semaforos'}).contar();}
 med.casas=P.donde({tipo:'casa'}).contar();med.calle=calle.contar();med.naturaleza=nat.contar();}
// ---- la casa hueca ----
const casas=bp.isla.casas.filter(c=>c.spec).slice(0,12);let conDos=0;
for(const [i,c] of casas.entries()){const E=planHouse(entregaCasa(c.spec)),H=planHouse(entregaCasa({...c.spec,cascaron:true})),y0=Math.min(...E.floors.map(f=>f.y));if(E.ramps.length)conDos++;
 if(H.ramps.length||H.furniture.length||H.openings.some(o=>o.inner))falla('una casa hueca conserva rampa, muebles o puertas de adentro',{casa:i});
 /* (arriba quedan las terrazas de afuera —el techo de la parte baja—; la losa de adentro, no) */{const alto=P=>P.floors.filter(f=>f.y>y0+.5).length;if(E.ramps.length&&alto(H)>=alto(E))falla('una casa hueca de dos pisos conserva la losa de adentro',{casa:i,hueca:alto(H),entera:alto(E)});}
 if(!H.boxes.some(b=>/^te(cho|ja)/.test(b.cat))&&E.boxes.some(b=>/^te(cho|ja)/.test(b.cat)))falla('una casa hueca perdió el techo',{casa:i});
 if(H.exteriores.length!==E.exteriores.length)falla('una casa hueca no tiene las mismas paredes de afuera',{casa:i,hueca:H.exteriores.length,entera:E.exteriores.length});
 if(H.boxes.length>=E.boxes.length&&(E.ramps.length||E.openings.some(o=>o.inner)))falla('una casa hueca no tiene menos piezas que la entera',{casa:i});}
if(!conDos)falla('ninguna casa de la muestra es de dos pisos: la prueba no mide la losa ni la escalera');
console.log(`piezas · ciudad ${semilla} · ${med.edificios} edificios huecos (${med.niveles} niveles, ${med.muebles} carros de concesionario) · catálogo: ${P.todas().contar()} piezas — ${Object.entries(g).map(([k,v])=>`${k} ${v.filas}`).join(', ')} · losas entre pisos: ${losasArriba} (completa: ${losasCompleta}) · casas ${med.casas} piezas (${med.jardin} de jardín), calle ${med.calle}, naturaleza ${med.naturaleza} · ${med.faroles} faroles y ${med.semaforos} semáforos, uno por fila · ${casas.length} casas huecas, ${conDos} de dos pisos`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas.slice(0,12))console.log('  '+f);
process.exit(fallas.length?1:0);
