// EL MODO EDIFICIO, EL ESTUDIO Y LA CASA DE MUÑECAS, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearEstudio(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {entregaCasa} from '../../engine/entrega.js';
import {reactive,ref} from 'vue';
import * as THREE from 'three';
import {CELL,buildWorld} from '../../lib/world3d.js';
import {paredesPenthouse,paredesTapadas,muroExterior} from '../../engine/muros.js';
import {createHouses} from '../../lib/vivienda3d.js';

export function crearEstudio(X){
const PM=()=>X.plan.entero||X.plan;/* (el plano de los muros: el entero aunque la ciudad sea el cascarón —views/demo/pintar.js—) */
// EL MODO EDIFICIO (2026-11-24, Miguel: «que al trabajar en un edificio se cargue en 3D sólo el edificio, en un plano 3D, y ahí sí
// seleccionamos los espacios a trabajar; así podemos ver sin salir a la ciudad»). F, con el ratón sobre una pared (o con algo elegido, o
// parado junto a un edificio): se ve sólo ese edificio —lo demás de la ciudad se esconde— y la cámara gira a su alrededor: arrastrar gira,
// la rueda acerca. Se elige y se pinta como en el modo pintar (clic, Mayús+clic, Enter abre el editor). F o Esc (sin nada elegido) vuelve.
const ORBITA={min:6,max:120};let orbita=null;
// (una casa del monte como la arma vivienda3d —sus colores y cortinas del 2D— y el kit de sus muebles: para crearlas todas y para aislar una)
function itemDeCasa(c0){const c={...c0,spec:entregaCasa(c0.spec)};return {spec:c.colores||c.cortinas?{...c.spec,...(c.colores?{colores2d:c.colores}:{}),...(c.cortinas?{cortinas2d:c.cortinas}:{})}:c.spec,x:c.x,y:c.nivel,z:c.z,ry:c.ry};}
const kitCasas=()=>X.furniture||X.casa2?{...(X.furniture||{}),...(X.casa2||{}),...(X.tienda||{})}:null;
const esCasa=l=>typeof l==='string'&&l[0]==='c';
// EL ESTUDIO (2026-11-24, Miguel: «deberíamos poder aislar cualquier elemento del mapa… moví el editor del edificio y empiezan a aparecer
// como habitaciones de otros lugares… debería ser como un editor limpio donde se está trabajando solo ese edificio… no tiene que compartir
// nada con respecto al mapa»): ya no se esconde la ciudad pedazo a pedazo —las mallas van fundidas por zona y siempre se colaba algo—. Se
// arma APARTE un mundo con sólo ese edificio (world3d buildWorld con solo: el plano entero, para que sus medianeras sigan siendo
// medianeras, pero un solo edificio dibujado y ningún piso de la ciudad) o esa casa, sobre un piso con su grilla, y la escena dibuja eso
// en vez de la ciudad: la ciudad sale de la escena entera y vuelve al salir. Lo pintado, el recuadro y las divisiones se mudan al estudio
// mientras dure (sólo lo de ese edificio se ve). Los números de pared y lo pintado son los del plano de la ciudad: todo cae en su lugar.
let estudio=null;
// LAS CAPAS DEL ESTUDIO (2026-11-24, Miguel: «una forma de poder desacoplar las cosas para poderlas ver bien… quitar todos los pisos y
// escaleras y todo eso, y mirar sólo el cascarón»): la fachada, las losas (pisos y techo), las escaleras y el interior (tabiques,
// escaleras de adentro, marcos, muebles: de todos los pisos, world3d armarInterior) se prenden y apagan; y el CORTE en un piso quita lo
// que queda arriba de él (un plano de recorte a CORTE.alto de su piso), con el interior hasta ese piso.
const capas=reactive({fachada:true,losas:true,escaleras:true,interior:false}),corte=ref(null),pisosEst=ref(0);
function aplicarCapas(){if(!estudio)return;const G=estudio.contenido.group;
 G.traverse(o=>{const n=o.name||'';if(n.startsWith('capa:'))o.visible=capas[n.slice(5)]!==false;else if(n==='escaleras-azotea')o.visible=capas.escaleras;});
 if(estudio.interior){estudio.group.remove(estudio.interior.group);estudio.interior.dispose();estudio.interior=null;}
 const W=estudio.contenido.world;if(capas.interior&&W?.armarInterior){const pisos=corte.value==null?null:new Set(Array.from({length:corte.value+1},(_,i)=>i));estudio.interior=W.armarInterior(estudio.lote,{pisos});estudio.group.add(estudio.interior.group);}
 if(!X.edificio.value?.depto)X.renderer.clippingPlanes=corte.value==null?[]:[new THREE.Plane(new THREE.Vector3(0,-1,0),(X.world.lots.get(estudio.lote)?.raise||0)+corte.value*3+CORTE.alto)];}
function capa(k){capas[k]=!capas[k];aplicarCapas();}
function cortarEn(n){corte.value=n;if(n!=null&&orbita){orbita.cy=(X.world.lots.get(estudio?.lote)?.raise||0)+n*3+1;}aplicarCapas();}
const padrePintura=()=>estudio?.group||X.world.group;
function abrirEstudio(contenido,{cx,cz,base,R,lote}){const g=new THREE.Group();g.name='estudio';g.add(contenido.group);
 const piso=new THREE.Mesh(new THREE.PlaneGeometry(R*2,R*2),new THREE.MeshStandardMaterial({color:'#4a4d53',roughness:1}));piso.rotation.x=-Math.PI/2;piso.position.set(cx,base-.03,cz);piso.receiveShadow=true;g.add(piso);
 const grilla=new THREE.GridHelper(R*2,Math.round(R*2),0x6c7078,0x55585e);grilla.position.set(cx,base-.02,cz);grilla.material.transparent=true;grilla.material.opacity=.55;g.add(grilla);
 const aisla=new THREE.Group();aisla.name='grafiti-aislado';g.add(aisla);
 const escondidos=[X.avatar?.holder,X.marker,X.sky,X.stars].filter(Boolean).map(o=>[o,o.visible]);for(const [o] of escondidos)o.visible=false;
 for(const o of [X.grafitis?.group,X.recuadro?.group,X.grupoDiv])if(o)g.add(o);
 X.scene.remove(X.world.group);X.scene.add(g);
 estudio={group:g,contenido,aisla,escondidos,lote,fondo:X.scene.background,niebla:[X.scene.fog.near,X.scene.fog.far]};filtrarEstudio();
 Object.assign(capas,{fachada:true,losas:true,escaleras:true,interior:false});corte.value=null;pisosEst.value=typeof lote==='number'?X.plan.lots[lote]?.floors||0:0;
 X.scene.background=new THREE.Color('#393b40');X.scene.fog.near=900;X.scene.fog.far=1000;return aisla;}
// (en el estudio, de lo pintado y de las divisiones de la ciudad, sólo lo de ese edificio: lo demás no se ve —recuadro3d setSolo—)
function filtrarEstudio(){const l=estudio?.lote??null;X.recuadro?.setSolo(l);for(const m of X.grupoDiv?.children||[])m.visible=l==null||m.userData.lote===l;}
function cerrarEstudio(){if(!estudio)return;const E=estudio;estudio=null;X.scene.remove(E.group);if(E.interior){E.group.remove(E.interior.group);E.interior.dispose();}corte.value=null;
 for(const o of [X.grafitis?.group,X.recuadro?.group,X.grupoDiv])if(o)X.world.group.add(o);
 E.group.remove(E.contenido.group);E.contenido.dispose?.();E.group.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});
 for(const [o,v] of E.escondidos)o.visible=v;filtrarEstudio();X.scene.add(X.world.group);X.scene.background=E.fondo;[X.scene.fog.near,X.scene.fog.far]=E.niebla;}
// (un edificio solo: el plano entero, pero sólo sus casillas sin vaciar y sólo él armado; sin árboles ni mobiliario)
function mundoDeLote(lote){const L=X.plan.lots[lote],vacio=new Uint8Array(X.city.W*X.city.H).fill(1);
 for(const p of L.parts)for(let y=p.y/CELL;y<(p.y+p.h)/CELL;y++)for(let x=p.x/CELL;x<(p.x+p.w)/CELL;x++)vacio[y*X.city.W+x]=0;
 const kit=X.furniture||X.office?{...(X.furniture||{}),...(X.office||{})}:null,a=performance.now();
 const w=buildWorld(X.city,{plan:X.plan,vacio,solo:new Set([lote]),downtown:X.downtown,nature:X.nature,furniture:kit,arboles:false,mobiliario:false});X.tiempos.estudio=Math.round(performance.now()-a);
 // (lo que el mundo arma sin mirar los lotes —el suelo y los andenes de toda la ciudad, las puntas de las esquinas, los públicos, los
 // letreros—: fuera. El suelo, siempre —el estudio trae el suyo—; lo demás, si no toca el terreno del edificio con 3 m de margen; las
 // instancias, una por una)
 {const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),m=3,caja=new THREE.Box3(new THREE.Vector3(Math.min(...xs)-m,-50,Math.min(...zs)-m),new THREE.Vector3(Math.max(...xs)+m,500,Math.max(...zs)+m));
  const bb=new THREE.Box3(),m4=new THREE.Matrix4(),cero=new THREE.Matrix4().makeScale(0,0,0),p=new THREE.Vector3(),fuera=[];w.group.updateMatrixWorld(true);
  w.group.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh||o.isBatchedMesh||o.isLine||o.isPoints))return;if(/^suelo/.test(o.name||'')){fuera.push(o);return;}
   if(o.isInstancedMesh){let n=0;for(let k=0;k<o.count;k++){o.getMatrixAt(k,m4);p.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);if(!caja.containsPoint(p)){o.setMatrixAt(k,cero);n++;}}if(n)o.instanceMatrix.needsUpdate=true;return;}
   if(o.isBatchedMesh)return;bb.setFromObject(o);if(!bb.isEmpty()&&!bb.intersectsBox(caja))fuera.push(o);});
  for(const o of fuera)o.visible=false;}
 return {group:w.group,world:w,dispose:()=>w.dispose()};}
function entrarEdificio(lote,{pintar=true}={}){if(esCasa(lote))return entrarCasa(+lote.slice(1),{pintar});/* (pintar:false —la inmobiliaria, 2026-12-06—: aislado para mirar, sin el modo pintar) */const L=X.plan.lots[lote];if(!L?.parts?.length||X.edificio.value)return;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;X.zonaSel=null;X.avisoSel='';X.recuadro?.ocultar();
 const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),zs=L.parts.flatMap(p=>[p.y,p.y+p.h]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,alto=L.floors*3+(X.world.lots.get(lote)?.raise||0);
 const r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),alto);
 // (desde donde está la cámara, para no perder la orientación)
 const yaw=Math.atan2(X.camera.position.x-cx,X.camera.position.z-cz);
 orbita={cx,cy:alto/2,cz,yaw,pitch:.32,dist:Math.min(ORBITA.max,r*1.7),antes:{pos:X.camera.position.clone(),quat:X.camera.quaternion.clone()}};
 // (AISLADO, como en Blender —2026-11-24, Miguel: «no muestres las calles, sólo un plano: como la casa en un espacio 3D de Blender»—: fondo gris,
 // sin niebla, un piso con su grilla de 1 m; y donde un vecino tapa la fachada, una pared roja: «aquí no se puede pintar»)
 const aisla=abrirEstudio(mundoDeLote(lote),{cx,cz,base:0,R:Math.max(40,r*3),lote});
 aisla.add(tapadasGrupo(L));
 orbita.aisla=aisla;X.visKey='edificio';
 X.edificio.value={lote,nombre:L.bname||L.name||'Edificio'};if(pintar&&!X.pintando.value)setPintando(true);X.controls?.unlock();X.recuadro?.vestir(X.scene);}
// (lo que tapa un vecino: el cartel rojo «AQUÍ NO SE PUEDE PINTAR» —violeta, el penthouse— y detrás el muro; para el estudio y la vista de la pregunta)
function tapadasGrupo(L0){const L=PM().lots[L0.id]||L0,aisla=new THREE.Group();aisla.name='tapadas';
 for(const T of [...tapadasDe(L),...tapadasDe(L,paredesPenthouse(L).filter(w=>!paredesTapadas(PM(),L).some(t=>t.id===w.id))).map(T=>({...T,ph:true}))/* (lo tapado gana: ya no se ve) */]){const m=new THREE.Mesh(new THREE.PlaneGeometry(T.ancho,T.alto),new THREE.MeshBasicMaterial({map:texturaTapada(T.ancho,T.alto,T.ph),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
  m.position.set(T.x+T.n[0]*.06,T.y,T.z+T.n[1]*.06);m.rotation.y=Math.atan2(T.n[0],T.n[1]);m.renderOrder=3;aisla.add(m);}
 // (detrás del cartel de lo tapado, el muro: el 3D no lo pone —se apoya en el del vecino— y en el estudio, sin vecino, se veía el
 // interior a través del cartel; en el cascarón y el corte esa cara quedaba abierta. 2026-11-24, el recorrido de render)
 {const mm=new THREE.MeshStandardMaterial({color:'#b9b3a8',roughness:1});for(const T of tapadasDe(L)){const b=new THREE.Mesh(new THREE.BoxGeometry(T.ancho,T.alto,.2),mm);b.position.set(T.x-T.n[0]*.1,T.y,T.z-T.n[1]*.1);b.rotation.y=Math.atan2(T.n[0],T.n[1]);b.castShadow=b.receiveShadow=true;aisla.add(b);}}
 return aisla;}
// (las paredes que tapa un vecino, juntas por fachada y por tramo: los pisos con el mismo tramo, un solo rectángulo —su centro, su normal y su medida—)
function tapadasDe(L,lista=paredesTapadas(PM(),PM().lots[L.id]||L)){const por=new Map();for(const w of lista){const g=por.get(w.codigo)||por.set(w.codigo,{w,u0:1e9,u1:-1e9,y0:1e9,y1:-1e9}).get(w.codigo);g.u0=Math.min(g.u0,w.u0);g.u1=Math.max(g.u1,w.u1);g.y0=Math.min(g.y0,w.y0);g.y1=Math.max(g.y1,w.y0+w.alto);}/* (todo lo tapado de una fachada, un solo rectángulo) */
 return [...por.values()].map(({w,u0,u1,y0,y1})=>{const F=muroExterior(PM().lots[w.lote],w.codigo),ry=Math.atan2(w.n[0],w.n[1]),k=(u0+u1)/2-F.ancho/2;return {x:F.c.x+Math.cos(ry)*k,z:F.c.z-Math.sin(ry)*k,y:(y0+y1)/2,n:w.n,ancho:u1-u0,alto:y1-y0};});}
// (la textura de una pared tapada: rojo con franjas y el letrero, a 64 px por metro)
function texturaTapada(an,al,ph=false){/* (ph: la del penthouse, violeta —su fachada no se pinta—) */const k=64,c=document.createElement('canvas');c.width=Math.max(64,Math.round(an*k));c.height=Math.max(64,Math.round(al*k));const g=c.getContext('2d');
 g.fillStyle=ph?'rgba(112,62,160,.9)':'rgba(196,48,43,.9)';g.fillRect(0,0,c.width,c.height);g.strokeStyle='rgba(255,255,255,.14)';g.lineWidth=10;for(let x=-c.height;x<c.width;x+=36){g.beginPath();g.moveTo(x,c.height);g.lineTo(x+c.height,0);g.stroke();}
 g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=4;g.strokeRect(2,2,c.width-4,c.height-4);
 const t1=Math.min(c.width/12,c.height/4,96),t2=t1*.55;g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font=`800 ${t1}px system-ui,sans-serif`;g.fillText(ph?'PENTHOUSE':'AQUÍ NO SE PUEDE PINTAR',c.width/2,c.height/2-t2*.7,c.width-20);
 g.font=`600 ${t2}px system-ui,sans-serif`;g.fillText(ph?'Su fachada no se pinta':'La tapa el edificio vecino',c.width/2,c.height/2+t1*.7,c.width-20);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
// (UNA CASA DEL MONTE, AISLADA —2026-11-24, Miguel: «que también hagas lo mismo con las casas: que quede la casa en un plano»—: las casas
// van fundidas por zona —vivienda3d, baldosas— y no se puede esconder una sola; se arma esa casa sola —createHouses con ella— y se
// esconde todo lo demás del mundo: la ciudad, las demás casas, el suelo)
function entrarCasa(i,{pintar=true}={}){const c=X.plan.isla?.casas?.[i];if(!c?.spec||X.edificio.value)return;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;X.zonaSel=null;X.avisoSel='';X.recuadro?.ocultar();
 const ws=X.paredes.filter(w=>w.casa===i);if(!ws.length)return;const pts=ws.flatMap(w=>{const ry=Math.atan2(w.n[0],w.n[1]),t=[Math.cos(ry),-Math.sin(ry)];return [[w.c.x-t[0]*w.ancho/2,w.c.z-t[1]*w.ancho/2],[w.c.x+t[0]*w.ancho/2,w.c.z+t[1]*w.ancho/2]];});
 const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,base=c.nivel||0,alto=Math.max(...ws.map(w=>w.plano?w.y0:w.y0+w.alto))-base+1.5,r=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs),alto);
 orbita={cx,cy:base+alto/2,cz,yaw:Math.atan2(X.camera.position.x-cx,X.camera.position.z-cz),pitch:.32,dist:Math.min(ORBITA.max,Math.max(ORBITA.min+4,r*1.9)),antes:{pos:X.camera.position.clone(),quat:X.camera.quaternion.clone()}};
 orbita.aisla=abrirEstudio(createHouses([itemDeCasa(c)],{kit:kitCasas()}),{cx,cz,base,R:Math.max(30,r*3),lote:'c'+i});X.visKey='edificio';
 X.edificio.value={lote:'c'+i,nombre:X.edificioNombre('c'+i)};if(pintar&&!X.pintando.value)setPintando(true);X.controls?.unlock();X.recuadro?.vestir(X.scene);}
// (dónde está parado el jugador: el lote, el piso y el departamento del cuarto donde está, o null)
function deptoDelJugador(){const l=X.world.lotAt(X.player.x,X.player.z);
 // (adentro de una casa del monte —2026-11-27—: el piso de la casa donde está, con sus paredes de adentro —engine/casas-muros.js, cuarto 'casa'—)
 if(l<0){const i=X.viviendas?.houseAt?.(X.player.x,X.player.z),F=X.player.feet??0;if(i==null||!X.viviendas.dentro?.(X.player.x,X.player.z,F+1))return null;
  const ns=[...new Set(X.paredes.filter(w=>w.casa===i&&w.clase==='interior').map(w=>w.nivel))].sort((a,b)=>a-b);let nivel=null;for(const n of ns){const y=Math.min(...X.paredes.filter(w=>w.casa===i&&w.clase==='interior'&&w.nivel===n).map(w=>w.y0));if(y<=F+.6)nivel=n;}
  return nivel==null?null:{lote:'c'+i,nivel,unidad:null,cuarto:'casa',casa:i,tipo:'casa'};}
 if(!X.world.dentro?.(X.player.x,X.player.z,(X.player.feet??0)+1))return null;const L=X.plan.lots[l],nivel=Math.max(0,Math.floor(((X.player.feet??0)-(X.world.lots.get(l)?.raise||0)+.3)/3)),q=L?.levels?.[nivel]?.rooms.find(r=>X.player.x>r.x&&X.player.x<r.x+r.w&&X.player.z>r.y&&X.player.z<r.y+r.h);
 return q?q.unit!=null?{lote:l,nivel,unidad:q.unit}:{lote:l,nivel,unidad:null,cuarto:q.id,tipo:q.type}:null;}/* (sin departamento —un local, una oficina, una zona común—: ese cuarto solo, 2026-11-27) */
// LA CASA DE MUÑECAS (2026-11-24, Miguel: «sí, la casa de muñecas»): el departamento solo, abierto por arriba, visto desde arriba. Es el
// edificio aislado —entrarEdificio— con un CORTE: planos de recorte que quitan lo que queda más arriba de CORTE.alto sobre el piso del
// departamento —los pisos de arriba, el cielo raso, el techo— y lo que queda fuera de su planta (CORTE.margen de más). La cámara gira
// alrededor desde arriba; se eligen sus paredes de adentro con un clic, y Enter abre el departamento desarmado.
const CORTE={alto:2.55,margen:.35};
// (los planos del corte de un apartamento: arriba de CORTE.alto sobre su piso, debajo de su piso y fuera de su planta —con CORTE.margen—)
function cortesDepto(D){const qs=X.cuartosDe(D);if(!qs.length)return [];const x0=Math.min(...qs.map(r=>r.x)),x1=Math.max(...qs.map(r=>r.x+r.w)),z0=Math.min(...qs.map(r=>r.y)),z1=Math.max(...qs.map(r=>r.y+r.h)),m=CORTE.margen,y=X.pisoDepto(D)-.02;
 return [new THREE.Plane(new THREE.Vector3(0,-1,0),y+CORTE.alto),new THREE.Plane(new THREE.Vector3(0,1,0),-(y-.35)),new THREE.Plane(new THREE.Vector3(1,0,0),-(x0-m)),new THREE.Plane(new THREE.Vector3(-1,0,0),x1+m),new THREE.Plane(new THREE.Vector3(0,0,1),-(z0-m)),new THREE.Plane(new THREE.Vector3(0,0,-1),z1+m)];}
function entrarDepartamento(D){const L=X.plan.lots[D.lote],qs=X.cuartosDe(D);if(!qs.length)return;entrarEdificio(D.lote);if(!orbita)return;
 const x0=Math.min(...qs.map(r=>r.x)),x1=Math.max(...qs.map(r=>r.x+r.w)),z0=Math.min(...qs.map(r=>r.y)),z1=Math.max(...qs.map(r=>r.y+r.h)),m=CORTE.margen,ps=X.paredes.filter(X.deDepto(D)),y=ps.length?Math.min(...ps.map(w=>w.y0))-.02:(X.world.lots.get(D.lote)?.raise||0)+D.nivel*3;/* (el piso: el de sus paredes —con la escalinata, si la hay—) */
 Object.assign(orbita,{cx:(x0+x1)/2,cy:y+1,cz:(z0+z1)/2,pitch:.95,dist:Math.max(x1-x0,z1-z0)*1.35+5});
 X.renderer.clippingPlanes=cortesDepto(D);/* (lo de arriba de CORTE.alto, lo de abajo de su piso y lo de fuera de su planta) */
 if(orbita.aisla)orbita.aisla.traverse(o=>{if(o.isMesh&&o.material?.map)o.visible=false;});/* (los paneles rojos y violetas de la fachada no van aquí) */
 X.edificio.value={...X.edificio.value,depto:{...D},nombre:`${(n=>n[0].toUpperCase()+n.slice(1))(X.nombreDepto(D))} · ${X.edificioNombre(D.lote)}`};}
function salirEdificio(){if(!X.edificio.value)return;X.renderer.clippingPlanes=[];X.trazando.value=false;X.trazo=null;if(X.previa)X.previa.visible=false;cerrarEstudio();X.camera.position.copy(orbita.antes.pos);X.camera.quaternion.copy(orbita.antes.quat);X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');
 X.edificio.value=null;orbita=null;X.visKey='';if(X.MIRA_.pintarDesdeMira){X.MIRA_.pintarDesdeMira=false;setPintando(false);}}
function pasoEdificio(){const o=orbita;if(!o)return;X.correrVista();const cp=Math.cos(o.pitch);X.camera.position.set(o.cx+Math.sin(o.yaw)*cp*o.dist,o.cy+Math.sin(o.pitch)*o.dist,o.cz+Math.cos(o.yaw)*cp*o.dist);X.camera.lookAt(o.cx,o.cy,o.cz);}
function ruedaEdificio(e){if(!(X.edificio.value||X.taller.value)||X.editor.value)return;e.preventDefault();orbita.dist=Math.max(ORBITA.min,Math.min(ORBITA.max,orbita.dist*(e.deltaY>0?1.12:1/1.12)));}
function loteParaEdificio(){if(X.paredBajo)return X.paredBajo.lote;if(X.seleccion.length)return X.seleccion[0].lote;const l=X.world.lotAt(X.player.x,X.player.z);if(l>=0)return l;
 // (si no, el edificio más cerca hacia donde se mira, a 30 m o menos)
 const f=new THREE.Vector3();X.camera.getWorldDirection(f);for(let d=2;d<=30;d+=1){const k=X.world.lotAt(X.player.x+f.x*d,X.player.z+f.z*d);if(k>=0)return k;}return -1;}
function setPintando(v){X.pintando.value=v;X.paredFija=X.paredBajo=null;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;X.zonaSel=null;X.avisoSel='';X.ultimoEvento=null;if(v){X.controls?.unlock();X.recuadro?.vestir(X.scene);}else{X.recuadro?.ocultar();X.pared.value=null;if(X.edificio.value)salirEdificio();}}
// (sin el puntero capturado se mira arrastrando con el clic apretado —2026-10-18, Miguel lo probó sin clic y prefirió
// volver a esto—)
 return {itemDeCasa,kitCasas,deptoDelJugador,CORTE,mundoDeLote,setPintando,entrarDepartamento,entrarEdificio,entrarCasa,abrirEstudio,cerrarEstudio,ORBITA,tapadasGrupo,cortesDepto,pasoEdificio,padrePintura,filtrarEstudio,esCasa,salirEdificio,loteParaEdificio,capa,cortarEn,capas,ruedaEdificio,corte,pisosEst,get orbita(){return orbita;},set orbita(v){orbita=v;},get estudio(){return estudio;}};}
