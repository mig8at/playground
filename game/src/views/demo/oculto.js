// LO QUE SE OCULTA: LA OCLUSIÓN Y LA LINTERNA, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearOculto(X): X es lo que la vista le presta —cada V_.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {CELL} from '../../lib/world3d.js';
import {visiblesCalle,margenCamara,visibilidadFuera,VISIBLES_CALLE,visiblesAdentro,visiblesDesde} from '../../engine/visibles.js';
import {cuartosVisibles,pasosALaCalle} from '../../engine/cuartos-visibles.js';
import {ref} from 'vue';

export function crearOculto(V_){
// LO QUE ANDA (2026-11-24, Miguel: «que el juego oculte todo lo que debería ocultarse» —con la mesa: carros, gente—): los otros jugadores se
// esconden si caen en una casilla donde el cálculo no ve a la altura de una persona (V.celdasGente, con una casilla de margen); afuera de la
// grilla, con la función de lo de afuera. Se aplica en cada cuadro, después de moverlos; sin cálculo —la escalera, el estudio—, todos.
let veMovil=null;
const movilDe=V=>{const W=V.W,H=V.H,cg=V.celdasGente,f=V.fuera;return (x,z,y=0)=>{const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);return cx>=0&&cz>=0&&cx<W&&cz<H?(!cg||cg.has(cz*W+cx)):(!f||f(x,z,y+2.2));};};/* (afuera de la grilla, con el suelo del vehículo: 2026-11-26, un carro en la ladera a 15 m se miraba como si estuviera a nivel de la calle y un edificio lo tapaba —lo mismo que los árboles del monte—) */
// (los otros jugadores —views/demo/presencia.js—: desde el 2026-12-05 van todos en una sola malla; acá sólo se marca quién no se ve, y la
// presencia pone al principio a los que se ven y dibuja sólo ésos)
function ocultarMoviles(){const ve=veMovil;for(const p of V_.vecinos?.people||[])p.oculto=!(!ve||ve(p.x,p.z));}
function calleVisible(B){V_._eC.setFromQuaternion(V_.camera.quaternion,'YXZ');const p=V_.camera.position,O=V_.oclusion,dg=Math.abs(Math.atan2(Math.sin(V_._eC.y-O.yaw),Math.cos(V_._eC.y-O.yaw)))*180/Math.PI,dp=Math.abs(V_._eC.x-(O.pitch??0))*180/Math.PI;
 if(V_.visKey==='calle'&&Math.hypot(p.x-O.x,p.z-O.z,p.y-O.y)<Math.max(.5,p.y/20)&&dg<6&&dp<6)return;
 const t0=performance.now(),cam={x:p.x,y:p.y,z:p.z,yaw:V_._eC.y,fov:V_.camera.fov,aspect:V_.camera.aspect},alc=V_.scene.fog?.far||240/* (hasta donde la niebla tapa todo —2026-11-24: antes +30 m, y entre 240 y 270 todo estaba cubierto—) */,V=visiblesCalle(V_.plan,cam,margenCamara(V_._eC.x,V_.camera.fov,V_.camera.aspect),alc,{traza:linterna.value});O.pitch=V_._eC.x;
 // (lo que cuesta cada parte, para medir —oclusion.partes: el cálculo, los edificios, lo del plano, lo de afuera—)
 const t1=performance.now();B.setVisibles(V.lotes);V_.oclusion.lotesVisibles=V.lotes;/* (los lotes que se ven, para quien los quiera: views/demo/baldosas.js) */V_.world.setVisiblesCortinas?.(V.lotes);const t2=performance.now();const fuera=V.fuera||visibilidadFuera(V_.plan,cam,VISIBLES_CALLE.margen,alc);/* (el mismo horizonte de la calle: visiblesCalleExacta) */V_.planoVista?.setCeldas?.(V.celdas,V.W,V.H,fuera);const t3=performance.now();O.casas=V_.viviendas?.setVisiblesFuera?.(fuera)??0;V_.casas?.setVisiblesFuera?.(fuera);V_.island?.setVisiblesFuera?.(fuera);const t4=performance.now();
 O.partes={calculo:t1-t0,edificios:t2-t1,plano:t3-t2,afuera:t4-t3};
 veMovil=movilDe(V); Object.assign(O,{x:p.x,z:p.z,y:p.y,yaw:V_._eC.y,lotes:V.lotes.size,ms:performance.now()-t0,veces:O.veces+1});V_.visKey='calle';if(linterna.value)dibujarLinterna({lotes:V.lotes,traza:V.traza,ms:O.ms,donde:'calle'});}
// DESDE ADENTRO, CON LA CÁMARA (2026-11-24, la mesa por dentro de una caja: con 3 ventanas abiertas se veía 1 lote y visiblesDesde —abanicos
// desde cada abertura, sin mirar la cámara— dibujaba 25; validar-adentro: en 16.344 vistas, la lista bajó de 35 a 4 lotes, sin que falte
// ninguno): con la cámara adentro de su lote, el recorrido exacto por las aberturas abiertas desde la cámara (engine/visibles.js
// visiblesAdentro); se recalcula, como en la calle, cuando la cámara se corre 1 m o gira 8°, o cambian las ventanas abiertas.
// (CON LOS CUARTOS —2026-11-24, Miguel: «primero el recorte»—: lo de afuera, sólo por los huecos a la calle a los que llega la vista por los
// cuartos —engine/cuartos-visibles.js, con el estado del juego: world3d pisoJuego— y sólo en el abanico que pasa; desde un cuarto con la
// puerta cerrada, nada de afuera aunque el piso tenga ventanas abiertas. Si la vista no llega a ningún hueco a la calle, hermético, también
// en la planta baja. Se recalcula además cuando cambian esos huecos —una puerta que se abre—)
function pasosAdentro(lote,nivel,p,yaw){const P=V_.world.pisoJuego?.(lote,nivel),L=V_.plan.lots.find(l=>l.id===lote);if(!P||!L)return null;
 const C=cuartosVisibles(L,nivel,{x:p.x,z:p.z,yaw,fov:V_.camera.fov,aspect:V_.camera.aspect},{margen:VISIBLES_CALLE.margen,celdas:P.celdas,huecos:P.huecos});return C.desde>=0?{desde:C.desde,pasos:pasosALaCalle(C)}:null;}
function adentroVisible(B,lote,nivel,ab,key){V_._eC.setFromQuaternion(V_.camera.quaternion,'YXZ');const p=V_.camera.position,O=V_.oclusion,dg=Math.abs(Math.atan2(Math.sin(V_._eC.y-O.yaw),Math.cos(V_._eC.y-O.yaw)))*180/Math.PI,dp=Math.abs(V_._eC.x-(O.pitch??0))*180/Math.PI;
 const r=pasosAdentro(lote,nivel,p,V_._eC.y),pasos=r?.pasos||null,firma=r?r.desde+'|'+pasos.map(q=>q.mx.toFixed(1)+':'+q.mz.toFixed(1)+'('+q.piezas.map(([a,b])=>Math.round(a*12)+':'+Math.round(b*12)).join('/')+')').join(','):'-';
 if(V_.visKey===key&&Math.hypot(p.x-O.x,p.z-O.z,p.y-O.y)<.35&&dg<6&&dp<6&&firma===O.firma)return;if(V_.visKey==='calle')V_.soltarFuera();
 const t0=performance.now(),cam={x:p.x,y:p.y,z:p.z,yaw:V_._eC.y,fov:V_.camera.fov,aspect:V_.camera.aspect},alc=V_.scene.fog?.far||240/* (hasta donde la niebla tapa todo —2026-11-24: antes +30 m, y entre 240 y 270 todo estaba cubierto—) */,V=visiblesAdentro(V_.plan,lote,nivel,cam,ab,VISIBLES_CALLE.margen,alc,{traza:linterna.value,pasos});
 B.setVisibles(V.lotes);V_.oclusion.lotesVisibles=V.lotes;/* (los lotes que se ven, para quien los quiera: views/demo/baldosas.js) */V_.world.setVisiblesCortinas?.(V.lotes);V_.planoVista?.setCeldas?.(V.celdas,V.W,V.H,V.fuera);V_.viviendas?.setVisiblesFuera?.(V.fuera);V_.casas?.setVisiblesFuera?.(V.fuera);V_.island?.setVisiblesFuera?.(V.fuera);
 // (hermético: la vista no llega a ningún hueco a la calle —con los cuartos—; sin ellos, como antes: sin ventanas abiertas, arriba de la planta baja)
 hermLote=(pasos?!pasos.length:!ab.size&&nivel>0)?lote:null;veMovil=movilDe(V);O.firma=firma;O.pitch=V_._eC.x;
 Object.assign(O,{x:p.x,z:p.z,y:p.y,yaw:V_._eC.y,lotes:V.lotes.size,ms:performance.now()-t0,veces:O.veces+1});V_.visKey=key;if(linterna.value)dibujarLinterna({lotes:V.lotes,traza:V.traza,ms:O.ms,donde:'adentro',lote,abiertas:[...ab].join(',')});}
// (las ventanas abiertas de un piso, por su índice: «2,5» —world3d cortinaK: 0 abierta—; la cerrada es opaca y no deja ver)
// LA LINTERNA (2026-11-24, Miguel: «la analogía de una lámpara o linterna que pongo en el piso y empiezo a mover… tengo cajas en el
// piso, ahí choca la luz y esconde las cajas de los otros lados… la apertura de la luz vendría a ser la apertura de la cámara, lo que
// realmente debería renderizar»): el cálculo de lo que se dibuja —engine/visibles.js visiblesCalle, la oclusión desde la calle—
// dibujado en un mapa 2D alrededor de la cámara: el cono (el ángulo de la cámara más el margen), cada rayo casi horizontal hasta
// donde pega, la luz que dejan, y los lotes: en ámbar los que se dibujan, en gris los que no. Adentro, los lotes que se ven por lo
// abierto. Tecla L (o ?linterna=1).
const linterna=ref(new URLSearchParams(location.search).get('linterna')==='1'),linternaCv=ref(null),LINTERNA={radio:120,px:440};
function alternarLinterna(){linterna.value=!linterna.value;V_.visKey='';V_.oclusion.x=1e9;}
function dibujarLinterna({lotes,traza=null,ms=0,donde,lote=null,abiertas=''}){const c=linternaCv.value;if(!c)return;const P=LINTERNA.px,dpr=Math.min(2,window.devicePixelRatio||1);
 if(c.width!==P*dpr){c.width=c.height=P*dpr;c.style.width=c.style.height=P+'px';}const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
 const cx=traza?traza.x:V_.camera.position.x,cz=traza?traza.z:V_.camera.position.z,k=P/2/LINTERNA.radio,X=x=>(x-cx)*k+P/2,Z=z=>(z-cz)*k+P/2;
 g.fillStyle='#14171b';g.fillRect(0,0,P,P);
 // (la luz: de la cámara a la punta de cada rayo, en orden de rumbo)
 if(traza){const rs=[...traza.rayos].sort((a,b)=>a.a-b.a),por=new Map();for(const r of rs){const q=Math.round(r.a*1e4);const o=por.get(q);if(!o||r.d<o.d)por.set(q,r);}const R=[...por.values()].sort((a,b)=>a.a-b.a);
  g.fillStyle='rgba(255,214,120,.16)';g.beginPath();g.moveTo(X(cx),Z(cz));for(const r of R)g.lineTo(X(cx+Math.cos(r.a)*r.d),Z(cz+Math.sin(r.a)*r.d));g.closePath();g.fill();
  g.beginPath();g.arc(X(cx),Z(cz),traza.cerca*k,0,7);g.fillStyle='rgba(255,214,120,.1)';g.fill();}
 // (los lotes: ámbar si se dibujan)
 let n=0,tot=0;for(const L of V_.plan.lots){if(!L.parts?.length)continue;tot++;const on=lotes?.has(L.id);if(on)n++;g.fillStyle=L.id===lote?'#7fd1a8':on?'#e8b95c':'#3a3f46';g.strokeStyle=on?'#ffe2a6':'#555b63';g.lineWidth=.7;
  for(const p of L.parts){g.fillRect(X(p.x),Z(p.y),p.w*k,p.h*k);g.strokeRect(X(p.x),Z(p.y),p.w*k,p.h*k);}}
 if(traza){g.strokeStyle='rgba(255,226,140,.35)';g.lineWidth=.6;g.beginPath();for(const r of traza.rayos){g.moveTo(X(cx),Z(cz));g.lineTo(X(cx+Math.cos(r.a)*r.d),Z(cz+Math.sin(r.a)*r.d));}g.stroke();
  // (el cono: el ángulo de la cámara más el margen, a cada lado)
  g.setLineDash([5,4]);g.strokeStyle='#ffd27a';g.lineWidth=1.2;g.beginPath();for(const s of [-1,1]){const a=traza.base+s*traza.ancho;g.moveTo(X(cx),Z(cz));g.lineTo(X(cx+Math.cos(a)*LINTERNA.radio*1.5),Z(cz+Math.sin(a)*LINTERNA.radio*1.5));}g.stroke();g.setLineDash([]);}
 g.fillStyle='#ff8f6b';g.beginPath();g.arc(X(cx),Z(cz),4,0,7);g.fill();
 g.fillStyle='rgba(20,23,27,.8)';g.fillRect(0,0,P,traza?40:24);g.fillStyle='#e9e2d0';g.font='600 12px system-ui';
 g.fillText(donde==='calle'?`Linterna${traza?.exacta?' exacta':''} · ${n} de ${tot} lotes se dibujan · ${ms.toFixed(1)} ms`:`Adentro del lote ${lote} · ${n} de ${tot} lotes se ven${abiertas?' · ventanas abiertas: '+abiertas:' · todo cerrado'}`,10,16);
 if(traza){g.fillStyle='#a9a294';g.font='500 11px system-ui';g.fillText(`ámbar: se dibuja · gris: no · luz: hasta la primera cajita más alta que el ojo · cono ± ${Math.round((traza.ancho*180/Math.PI))}°`,10,32);}}
// (las de balcón y terraza cuentan abiertas siempre: su puerta se abre sola al acercarse, aunque su ventana figure cerrada)
const balcones=new Map();
function balconesDe(lote,nivel){const k=lote+':'+nivel;if(balcones.has(k))return balcones.get(k);const B=V_.plan.lots[lote],lv=B?.levels?.[nivel],out=new Set();
 for(const m of B?.modulos||[]){if(m.f!==nivel||(m.tipo!=='balcon'&&m.tipo!=='terraza'))continue;const c=-CELL/2+1+2*m.k,ex=(m.x+.5+m.dx*.5)*CELL+m.dy*c,ez=(m.y+.5+m.dy*.5)*CELL-m.dx*c;
  (lv?.windows||[]).forEach((w,wi)=>{if(Math.hypot((w.x0+w.x1)/2-ex,(w.y0+w.y1)/2-ez)<1.2)out.add(wi);});}
 balcones.set(k,out);return out;}
function abiertasDe(lote,nivel){const lv=V_.plan.lots[lote]?.levels?.[nivel];if(!lv||!V_.world.cortinaK)return '';const bal=balconesDe(lote,nivel);let s='';(lv.windows||[]).forEach((w,wi)=>{if(bal.has(wi)||V_.world.cortinaK(lote+':'+nivel+':'+wi)===0)s+=(s?',':'')+wi;});return s;}/* (una ventana sin su vidrio de cuarto —world3d panios— queda cerrada siempre) */
function actualizarVisibles(){const B=V_.world?.buildings;if(!B?.setVisibles)return;if(V_.edificio.value)return;/* (en el modo edificio sólo se ve ese: entrarEdificio) */
 // (en primera persona manda la posición real de la cámara —evita el desfase por el balanceo al cruzar un umbral—)
 const c=V_.camera.position,camEn=!V_.drone.value&&!V_.volando,px=camEn?c.x:V_.player.x,pz=camEn?c.z:V_.player.z,py=camEn?c.y:V_.player.feet+1;
 const lot=V_.world.lotAt(px,pz);let key='afuera';
 // (en la azotea se está afuera: el último piso es floors−1; 2026-10-16, Miguel: «subí a la terraza y desaparecieron los
 // edificios» —los pies quedan 0,1 mm bajo el techo y dentro() decía que sí: se calculaba lo visible desde un piso que no
 // existe y se apagaba todo lo demás—)
 if(lot>=0&&camEn&&V_.world.dentro?.(px,pz,py)){const Lw=V_.world.lots.get(lot),R=Lw?.raise||0,f=Math.max(0,(V_.player.feet-R)/3),n0=Math.floor(f+.05);if(n0<(Lw?.floors??99))key=lot+':'+n0+(f-n0>.15&&n0+1<(Lw?.floors??99)?'+':'')+'|'+abiertasDe(lot,n0)+'|'+abiertasDe(lot,n0+1);}
 // DESDE LA CALLE (2026-11-23, Miguel: «el occlusion culling… que calcule sólo lo que tiene a la vista, más un desfase a los
 // costados para aprovechar el movimiento de la cámara»): con puertas y ventanas herméticas, lo que está detrás de la primera
 // fila de fachadas no se dibuja. visiblesCalle tira rayos desde la cámara sobre el plano en su ángulo de visión más
 // VISIBLES_CALLE.margen grados a cada lado, hasta la niebla; se recalcula cuando la cámara se corre 0,5 m o gira 6° (cuesta
 // medio milisegundo). En el dron, todo (desde arriba se ve casi todo). ?oclusion=0 o __demo.oclusion=false la apaga.
 if(key==='afuera'&&V_.oclusion.on){hermLote=null;calleVisible(B);pasoHermetico();return;}/* (también en el dron: 2026-11-24) */
 // (adentro de un piso entero —no en la escalera entre dos— y con la cámara también adentro de ese lote: con la cámara)
 if(key!=='afuera'){const k0=key.split('|')[0],lote=+k0.split(':')[0],n0=parseInt(k0.split(':')[1]);
  if(!k0.endsWith('+')&&V_.world.lotAt(c.x,c.z)===lote&&V_.world.dentro?.(c.x,c.z,c.y)){adentroVisible(B,lote,n0,new Set(abiertasDe(lote,n0).split(',').filter(Boolean).map(Number)),key+'|cam');pasoHermetico();return;}}
 if(key===V_.visKey){pasoHermetico();return;}V_.visKey=key;veMovil=null;if(key==='afuera'){hermLote=null;V_.soltarFuera();B.setVisibles(null);V_.world.setVisiblesCortinas?.(null);V_.planoVista?.setCeldas?.(null);pasoHermetico();return;}
 const k0=key.split('|')[0],lote=+k0.split(':')[0],n0=parseInt(k0.split(':')[1]),ab=n=>new Set(abiertasDe(lote,n).split(',').filter(Boolean).map(Number)),uno=visiblesDesde(V_.plan,lote,n0,ab(n0)),dos=k0.endsWith('+')?visiblesDesde(V_.plan,lote,n0+1,ab(n0+1)):null;if(!uno){hermLote=null;V_.soltarFuera();B.setVisibles(null);V_.world.setVisiblesCortinas?.(null);V_.planoVista?.setCeldas?.(null);pasoHermetico();return;}
 {const ls=dos?new Set([...uno.lotes,...dos.lotes]):uno.lotes;B.setVisibles(ls);V_.world.setVisiblesCortinas?.(ls);if(linterna.value)dibujarLinterna({lotes:ls,donde:'adentro',lote,abiertas:abiertasDe(lote,n0)});}
 // (lo de afuera de la grilla —las casas y viviendas del monte, la isla, las palmeras—: sólo en los rumbos que las ventanas de
 // ese piso dejan ver —engine/visibles.js FUERA_ADENTRO—; antes, adentro, todo entero. 2026-11-24, el recorrido de render)
 const fuera=dos?(x,z,h)=>uno.fuera(x,z,h)||dos.fuera(x,z,h):uno.fuera;
 V_.planoVista?.setCeldas?.(dos?new Set([...uno.celdas,...dos.celdas]):uno.celdas,uno.W,uno.H,fuera);V_.viviendas?.setVisiblesFuera?.(fuera);V_.casas?.setVisiblesFuera?.(fuera);V_.island?.setVisiblesFuera?.(fuera);
 // (HERMÉTICO: sin ninguna ventana abierta ni puerta de calle en ese piso, desde adentro no se ve nada de afuera —ni la isla, ni el
 // tráfico, ni la gente, ni el monte—: pasoHermetico los apaga mientras la cámara también esté adentro de ese edificio)
 const cerrado=r=>r.lotes.size===1&&!r.libres.some(Number.isFinite);hermLote=cerrado(uno)&&(!dos||cerrado(dos))?lote:null;pasoHermetico();}
function invalidar(){V_.oclusion.x=1e9;V_.oclusion.firma='';if(V_.visKey&&V_.visKey!=='calle')V_.visKey='';}
let hermLote=null,hermetico=false;
const grupoAfuera=()=>[V_.island?.group,V_.casas?.group,V_.viviendas?.group,V_.barrios?.group,V_.animals?.group,V_.planoVista?.group].filter(Boolean);
function pasoHermetico(){const c=V_.camera.position,v=hermLote!=null&&!V_.edificio.value&&V_.visKey!=='calle'&&V_.visKey!=='afuera'&&V_.world.lotAt(c.x,c.z)===hermLote&&!!V_.world.dentro?.(c.x,c.z,c.y);if(v===hermetico)return;hermetico=v;for(const g of grupoAfuera())g.visible=!v;}
const camDbg={};
let fadeTo=1;
function fadeAvatar(a){if(!V_.avatar?.fadeMats)return;if(a>.995)a=1;if(a<=.04)V_.avatar.holder.visible=false;if(V_.avatar.fade===a)return;V_.avatar.fade=a;
 // (sigue escribiendo profundidad: así sólo se mezcla la cara de afuera, no las capas de ropa de adentro)
 for(const m of V_.avatar.fadeMats){const t=a<1;if(m.transparent!==t){m.transparent=t;m.needsUpdate=true;}m.opacity=a;m.depthWrite=true;}
 for(const m of V_.avatar.silMats||[])m.opacity=.55*a;}
// El cielo, las estrellas y la caja de sombras van con la cámara (camine o vuele).
function followCamera(){
 V_.sky.position.copy(V_.camera.position);V_.stars.position.copy(V_.camera.position);
 // La sombra sigue al jugador: una caja chica bien definida en vez de una enorme borrosa.
 const d=V_.sun.userData.dir,cx=V_.camera.position.x,cz=V_.camera.position.z;V_.sun.position.set(cx+d.x*90,d.y*90,cz+d.z*90);V_.sun.target.position.set(cx,0,cz);V_.sun.target.updateMatrixWorld();
}

 return {balcones,fadeAvatar,actualizarVisibles,invalidar,followCamera,ocultarMoviles,alternarLinterna,linterna,camDbg,linternaCv,get hermLote(){return hermLote;},set hermLote(v){hermLote=v;},get fadeTo(){return fadeTo;},set fadeTo(v){fadeTo=v;}};}
