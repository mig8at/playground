import {ref} from 'vue';
// EL MODO PINTAR: DIVISIONES, SELECCIÓN Y EDITOR, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearPintar(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {trazarDivision,plantaDe,cajasDeDivisiones,paredesDeDivisiones} from '../../engine/divisiones.js';
import * as THREE from 'three';
import {leerMurales,sincronizarIndice,accionMural,leerMarca,leerParedes,esMarca,sesionGuardada} from '../../lib/pinturaGuardada.js';
import {crearEditorBaldosas} from '../../lib/editorBaldosas.js';
import {createGrafitis,texturaMural} from '../../lib/grafitis3d.js';
import {etiquetar} from '../../lib/capas3d.js';
import {validarDiseno,lienzoDeDiseno,lienzoDesplegado,componerDiseno,componerConPaleta,partirDiseno,estadoDePared} from '../../engine/murales.js';
import {conCaras,caraDe} from '../../engine/casas-muros.js';
import {lienzoDe,huellaDePared,DETALLE,mascaraDe} from '../../engine/grafiti.js';
import {textoPared,porRayo} from '../../lib/recuadro3d.js';

export function crearPintar(X){
// (EL PLANO DE LOS MUROS: el entero —lib/capas3d.js planoCascaron `entero`— aunque la ciudad sea el cascarón: las paredes, sus números y sus
// lienzos salen de él, como en el servidor de murales; con el hueco, el lienzo de un edificio traía otras paredes —2026-11-28—)
const PM=()=>X.plan.entero||X.plan;
// LA HERRAMIENTA DE DIVISIONES (en la casa de muñecas): arrastrar sobre el piso traza una —se ve mientras tanto—; un clic sobre una la borra.
let trazo=null,previa=null;
function pisoBajo(e){const D=X.edificio.value?.depto;if(!D)return null;const ref=X.paredes.find(X.deDepto(D));if(!ref)return null;const r=X.renderer.domElement.getBoundingClientRect();
 ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);rayoRaton.setFromCamera(ndc,X.camera);const o=rayoRaton.ray.origin,d=rayoRaton.ray.direction;if(Math.abs(d.y)<1e-4)return null;const t=(ref.y0-o.y)/d.y;if(t<0)return null;return {x:o.x+d.x*t,z:o.z+d.z*t,y:ref.y0};}
function verTrazo(){const D=X.edificio.value?.depto;if(!trazo||!D)return;const t=trazarDivision(plantaDe(X.plan.lots[D.lote],D.nivel,D.unidad),trazo.a,trazo.b);
 if(!previa){previa=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:'#2ee88a',transparent:true,opacity:.55,depthWrite:false}));previa.name='grafiti-previa';previa.renderOrder=5;X.world.group.add(previa);}
 if(t.razon){previa.visible=false;avisoSel=Math.hypot(trazo.b.x-trazo.a.x,trazo.b.z-trazo.a.z)>.3?t.razon:'';actualizarLetrero();return;}avisoSel='';const [c]=cajasDeDivisiones([t]);previa.visible=true;previa.scale.set(c.w,ALTO_DIV,c.d);previa.position.set(c.x,trazo.a.y+ALTO_DIV/2,c.z);}
function cerrarTrazo(){const D=X.edificio.value?.depto;const tr=trazo;trazo=null;if(previa)previa.visible=false;if(!tr||!D)return;const mias=divisiones.find(x=>x.lote===D.lote&&x.nivel===D.nivel&&x.unidad===D.unidad)?.lista||[];
 if(Math.hypot(tr.b.x-tr.a.x,tr.b.z-tr.a.z)<.2){/* (un clic: borrar la que está a 35 cm o menos) */const k=mias.findIndex(d=>{const px=Math.max(d.x0,Math.min(d.x1,tr.a.x)),pz=Math.max(d.z0,Math.min(d.z1,tr.a.z));return Math.hypot(tr.a.x-px,tr.a.z-pz)<.35;});if(k>=0)guardarDivisiones(D,mias.filter((_,i)=>i!==k));return;}
 const t=trazarDivision(plantaDe(X.plan.lots[D.lote],D.nivel,D.unidad),tr.a,tr.b);if(t.razon){avisoSel=t.razon;actualizarLetrero();return;}guardarDivisiones(D,[...mias,t]);}
// EL MODO PINTAR (2026-11-24, Miguel: «un botón como de pintar o tarrito de pintura, y que al cliquearlo me salga la rejilla por donde
// yo pase el ratón: así puede seleccionar dónde quiere hacer algo en vez de acercarse»). Con la P —antes, un botón con un tarrito, y la B— se suelta el ratón:
// la pared pintable que queda bajo él muestra su lienzo y el píxel señalado (lib/recuadro3d.js porRayo); un clic la deja elegida
// —clic afuera, o en otra, la cambia—; arrastrar sigue girando la vista y WASD sigue caminando. Esc o la P, salir.
// Lo que se ve: desde afuera, las paredes de fachada que ningún edificio tapa (las cajas de los lotes); desde adentro, las de ese
// piso, del cuarto —o del departamento— donde uno está.
const _cpMural=new THREE.Vector3(),rayoRaton=new THREE.Raycaster(),ndc=new THREE.Vector2();
function cajaCorta(c,o,d){let t0=-1e9,t1=1e9;for(const [a,b,oo,dd] of [[c.x0,c.x1,o.x,d.x],[0,c.y1,o.y,d.y],[c.z0,c.z1,o.z,d.z]]){if(Math.abs(dd)<1e-9){if(oo<a||oo>b)return null;continue;}let u=(a-oo)/dd,v=(b-oo)/dd;if(u>v)[u,v]=[v,u];t0=Math.max(t0,u);t1=Math.min(t1,v);if(t0>t1)return null;}return t1<0?null:t0;}
function puedeVer(o,d){if(X.edificio.value?.depto){const D=X.edificio.value.depto;return X.deDepto(D);}/* (la casa de muñecas: las paredes de adentro de ese departamento) */
 if(X.edificio.value){const lote=X.edificio.value.lote;return w=>w.clase==='exterior'&&w.lote===lote;}/* (en el modo edificio, sólo las de afuera de ese edificio; nada lo tapa) */
 const dentro=X.cajasLotes.find(c=>o.x>c.x0&&o.x<c.x1&&o.z>c.z0&&o.z<c.z1&&o.y<c.y1);
 if(dentro){const L=X.plan.lots[dentro.id],nivel=Math.max(0,Math.floor(((X.player.feet??0)-(X.world.lots.get(L.id)?.raise||0)+.3)/3)),q=L.levels?.[nivel]?.rooms.find(r=>X.player.x>r.x&&X.player.x<r.x+r.w&&X.player.z>r.y&&X.player.z<r.y+r.h);
  return (w,t)=>w.clase==='interior'&&w.lote===L.id&&w.nivel===nivel&&t<20&&!!q&&(w.cuarto===q.id||q.unit!=null&&L.levels[nivel].rooms.find(r=>r.id===w.cuarto)?.unit===q.unit);}
 return (w,t)=>{if(w.clase!=='exterior')return false;for(const c of X.cajasLotes){const e=cajaCorta(c,o,d);if(e!=null&&e<t-(c.id===w.lote?.4:.05))return false;}return true;};}
 // LO PINTADO Y LOS MURALES, desde la base: lo publicado (cada pared, su lámina y su textura), los diseños con sus votos y mis borradores
// (que se ven sólo para mí, proyectados encima de lo publicado —recuadro3d.js setPropios—). Se llama al armar la ciudad y al publicar.
// (primero los murales —con las divisiones de cada departamento: sus paredes tienen que estar en la lista antes de conciliar lo pintado, o
// lo pintado sobre una división quedaría huérfano—; después lo pintado)
// (ajeno —la llama el vigía—: mis borradores no se tocan —sólo los cambio yo: un pedido que salió antes de mi último guardado traería uno
// viejo— y, si mientras llegaba la respuesta empecé a pintar, no se aplica: ya se cargará al salir)
// CON BALDOSAS (2026-12-08, Miguel: «sí, apagarla» —con ?baldosas=1 lo pintado ya se ve por las baldosas: views/demo/baldosas.js—): X.conBaldosas
// y no se baja lo pintado de los demás —ni al entrar, ni al mejorar el detalle por la distancia, ni por aviso—. Queda lo que no son píxeles
// (los murales, las divisiones, el índice) y, antes de abrir el editor, las paredes de ese edificio enteras (enteras): el editor compone
// sobre lo que hay. Un aviso de una pared sólo la olvida —la próxima vez que se edite, se trae de nuevo—.
function cargarPintura({ajeno=false}={}){const s0=X.seed.value,t0=X.team.value,W=X.world,ocupado=()=>ajeno&&!!(X.editor.value||X.obra?.value||X.taller?.value||trazo);
 return leerMurales(s0,t0,X.yo).then(m=>{if(X.world!==W||ocupado())return null;if(ajeno&&X.murales?.mios)m.mios=X.murales.mios;X.murales=m;if(m.cuenta)cuentaDe.value=m.cuenta;saldo.value=m.saldo||0;X.ponerDuenos?.(m.duenos||{},X.yo);entregar(m);ponerDivisiones(m.divisiones||[]);return sincronizarIndice(s0,t0,X.paredes);}).then(r=>{if(!r||X.world!==W||X.seed.value!==s0||X.team.value!==t0||ocupado())return;deIndice(r.vigentes||{});
  return traerSegun(X.conBaldosas?[]:Object.keys(indice).filter(n=>tieneDe(n)>nivelDe(n))).then(()=>{if(X.world!==W||ocupado())return;redibujar();return leerMarca(s0,t0).then(m=>{if(X.world===W)marca=m;});});});}
// (rehacer las láminas de lo pintado, desde X.pintado)
function redibujar(){if(X.grafitis){X.grafitis.group.parent?.remove(X.grafitis.group);X.grafitis.dispose();}
 X.grafitis=createGrafitis(PM(),X.pintado,X.paredesCasa,lejos);etiquetar(X.grafitis.group,'grafitis');X.padrePintura().add(X.grafitis.group);X.filtrarEstudio();X.recuadro?.setMurales(X.grafitis.murales);X.muralReloj=0;ponerPropios();}
// EL DETALLE SEGÚN LA DISTANCIA (2026-12-08, Miguel: «arranca» —como las colisiones, que omiten detalle—): al entrar se trae el ÍNDICE de lo
// pintado (lib/pinturaGuardada.js sincronizarIndice: sin píxeles) y cada pared con el detalle que le toca: a menos de CERCA.completo m, entera
// (X.pintado); hasta CERCA.medio, su grilla DETALLE.medio veces más gruesa; más lejos, DETALLE.lejos (lejos: las gruesas —engine/grafiti.js
// reducir—, que se dibujan estiradas sobre la misma lámina). Cada CERCA.cada s se mejora lo que quedó más cerca; lo ya traído no empeora.
// Antes de abrir el editor, las paredes de ese edificio —o casa— se traen enteras: el editor compone sobre lo que hay y guardaría encima.
// indice: {numero: {h, cols, rows, v}} (v: la versión de sus píxeles; null, las que sólo estaban en este navegador).
const CERCA={completo:60,medio:180,cada:1,lote:200};let indice={},lejos={},relojCerca=0,mapaDe=null,mapaN=0,mapa=new Map();
const paredDe=n=>{if(mapaDe!==X.paredes||mapaN!==X.paredes.length){mapaDe=X.paredes;mapaN=X.paredes.length;mapa=new Map(X.paredes.map(w=>[w.numero,w]));}return mapa.get(n)||X.paredesCasa?.get?.(n)||null;};
const nivelDe=n=>{const w=paredDe(n),p=X.player;if(!w?.c||!p)return 1;const d=Math.hypot(p.x-w.c.x,p.z-w.c.z);return d<=CERCA.completo?1:d<=CERCA.medio?DETALLE.medio:DETALLE.lejos;};
// (con cuánto detalle la tengo: 1 entera, f gruesa, Infinity nada —o una versión vieja—)
const tieneDe=n=>{const v=indice[n]?.v,c=X.pintado[n],l=lejos[n];if(c&&(c.v==null||c.v===v))return 1;if(l&&l.v===v)return l.f;return Infinity;};
// (lo conciliado: el índice, y lo ya traído que sigue en su versión)
function deIndice(vigentes){const viejo=X.pintado||{},viejoL=lejos,pint={},lej={};indice={};
 for(const [n,s] of Object.entries(vigentes)){if(esMarca(s)){const v=s.t.slice(1);indice[n]={h:s.h,cols:s.cols,rows:s.rows,v};if(viejo[n]?.v===v)pint[n]=viejo[n];else if(viejoL[n]?.v===v)lej[n]=viejoL[n];}
  else{pint[n]=s;indice[n]={h:s.h,cols:s.cols,rows:s.rows,v:null};}}
 X.pintado=pint;lejos=lej;}
// (poner lo que llegó: cada pared, si sigue siendo de esa pared —su huella y su grilla—; null, ya no está pintada) → si cambió algo
function aplicar(r,f){let cambio=false;
 for(const [n,v] of Object.entries(r||{})){if(v==null){if(X.pintado[n]||lejos[n])cambio=true;delete X.pintado[n];delete lejos[n];delete indice[n];continue;}
  const w=paredDe(n);if(!w)continue;const L=lienzoDe(w);if((v.h&&v.h!==huellaDePared(w))||v.cols!==L.cols||v.rows!==L.rows)continue;indice[n]={h:v.h,cols:v.cols,rows:v.rows,v:v.v};
  if(!(v.f>1)){const o=X.pintado[n];if(o&&o.t===v.t&&o.h===v.h)o.v=v.v;else{X.pintado[n]={h:v.h,cols:v.cols,rows:v.rows,v:v.v,t:v.t};cambio=true;}if(lejos[n]){delete lejos[n];cambio=true;}continue;}
  if(X.pintado[n]&&X.pintado[n].v!==v.v){delete X.pintado[n];cambio=true;}if(X.pintado[n])continue;
  const o=lejos[n];if(!(o&&o.t===v.t&&o.f===v.f&&o.v===v.v)){lejos[n]={h:v.h,cols:v.cols,rows:v.rows,v:v.v,f:v.f,fc:v.fc,fr:v.fr,t:v.t};cambio=true;}}
 return cambio;}
// (traer unas paredes, cada una con el detalle de nivel(n), de a CERCA.lote) → {cambio, falla}
async function traerSegun(ns,nivel=nivelDe){const W=X.world,s0=X.seed.value,t0=X.team.value,por=new Map();for(const n of ns){const f=nivel(n);(por.get(f)||por.set(f,[]).get(f)).push(n);}
 let cambio=false,falla=false;for(const [f,lista] of [...por].sort((a,b)=>a[0]-b[0]))for(let i=0;i<lista.length;i+=CERCA.lote){const r=await leerParedes(s0,t0,lista.slice(i,i+CERCA.lote),f);
  if(X.world!==W)return {cambio:false,falla:true};if(!r){falla=true;continue;}if(aplicar(r,f))cambio=true;}
 return {cambio,falla};}
// (antes de abrir el editor: las paredes de ese edificio o casa, enteras)
async function enteras(ws){const lotes=new Set(ws.map(w=>w.lote).filter(v=>v!=null)),casas=new Set(ws.map(w=>w.casa).filter(v=>v!=null)),ns=new Set(ws.map(w=>w.numero));
 const faltan=Object.keys(indice).filter(n=>{if(tieneDe(n)===1)return false;if(ns.has(n))return true;const w=paredDe(n);return !!w&&(lotes.has(w.lote)||(w.casa!=null&&casas.has(w.casa)));});
 if(!faltan.length)return {ok:true};const r=await traerSegun(faltan,()=>1);if(r.falla)return {ok:false,razon:'No se pudo traer lo pintado de estas paredes: inténtalo de nuevo.'};if(r.cambio)redibujar();return {ok:true};}
// VER LO QUE PINTAN LOS DEMÁS (2026-11-29, Miguel: «dale» a guardar en el servidor y que otro jugador lo vea): cada VIGIA.cada segundos se
// pregunta la marca de la ciudad —barata—; si cambió, se vuelve a traer lo pintado (cargarPintura). No mientras se pinta —la obra, el editor,
// un trazo—: ahí manda lo propio, y al salir se carga igual. vigilar(dt) lo llama el cuadro; `vistas`, cuántas veces trajo algo ajeno.
// MI PROPIEDAD DE ENTRADA (2026-11-29, «una gratis al entrar»): si no tengo ninguna, se pide una vez por ciudad —el departamento libre más
// chico: servidor tomar 'entrada'—; `miPropiedad`, su texto para el letrero. (Los usuarios de prueba —«prueba-…»— no piden solos)
const miPropiedad=ref(''),cuentaDe=ref({protegido:false,sesion:false}),saldo=ref(0);let pedida=null;
function nombrar(m){const k=Object.keys(m.duenos||{}).find(k=>m.duenos[k]===X.yo);if(!k){miPropiedad.value='';return null;}const a=/^L(\d+)-(\d+)$/.exec(k);miPropiedad.value=a?`Tu apartamento: ${X.edificioNombre?.(+a[1])||'edificio '+a[1]}, apto ${a[2]}`:'Tu casa';return k;}
function entregar(m,forzar=false){if(nombrar(m))return null;const c=X.seed.value+'|'+X.team.value;if(!forzar&&(pedida===c||/^prueba/.test(X.yo)))return null;pedida=c;
 return accionMural(X.seed.value,X.team.value,X.yo,{accion:'tomar',propiedad:'entrada'}).then(r=>{if(r?.ok){m.duenos={...(m.duenos||{}),[r.propiedad]:X.yo};X.ponerDuenos?.(m.duenos,X.yo);nombrar(m);}return r;});}
// POR AVISO, PARED POR PARED (2026-12-08, Miguel: «arranca» —servidor/presencia-ws.mjs «lo que se pinta»—): con la conexión permanente
// abierta no se pregunta: el servidor avisa {marca, paredes} y se piden SÓLO esas paredes (leerParedes), que se ponen en X.pintado si siguen
// siendo de esa pared (su huella y su grilla). Si cambió otra cosa de la marca —un diseño, una división, una compra— o fueron demasiadas
// (paredes null), se recarga todo como antes. Mientras se pinta, lo que llega espera. `porAviso`: cuántas veces trajo sólo paredes.
const VIGIA={cada:6};let marca=null,relojVigia=VIGIA.cada,vigilando=false,vistas=0,porAviso=0,recargar=false;const pendientes=new Set();
const otrasDe=m=>String(m??'').split('|').slice(2).join('|');/* (la marca sin las dos primeras —las paredes—: diseños, divisiones, propiedades) */
function aviso(p){if(!p||!X.world||marca==null)return;if(p.paredes==null||otrasDe(p.marca)!==otrasDe(marca))recargar=true;else for(const n of p.paredes)pendientes.add(String(n));marca=p.marca;}
// (lo avisado: cada pared con el detalle que le toca por la distancia; si no se pudo, vuelve a la cola)
function traerParedes(ns){const W=X.world;return traerSegun(ns).then(r=>{if(X.world!==W)return;if(r.falla)for(const n of ns)pendientes.add(n);porAviso++;if(r.cambio)redibujar();});}
function vigilar(dt){if(vigilando||!X.world||!X.grafitis)return;const pintando=!!(X.editor.value||X.obra?.value||X.taller?.value||trazo);
 if(!pintando&&recargar){recargar=false;pendientes.clear();vigilando=true;vistas++;cargarPintura({ajeno:true}).catch(()=>{}).finally(()=>{vigilando=false;});return;}
 if(X.conBaldosas&&pendientes.size){for(const n of pendientes){if(X.pintado[n]||lejos[n])delete lejos[n];if(!pintando)delete X.pintado[n];indice[n]={...(indice[n]||{}),v:'?'};/* (otra versión: enteras la trae) */}if(!pintando)pendientes.clear();return;}
 if(!pintando&&pendientes.size){const ns=[...pendientes];pendientes.clear();vigilando=true;vistas++;traerParedes(ns).catch(()=>{}).finally(()=>{vigilando=false;});return;}
 if(!pintando&&!X.conBaldosas&&(relojCerca-=dt)<=0){relojCerca=CERCA.cada;const ns=Object.keys(indice).filter(n=>tieneDe(n)>nivelDe(n)).slice(0,CERCA.lote*2);
  if(ns.length){vigilando=true;traerSegun(ns).then(r=>{if(r.cambio)redibujar();}).catch(()=>{}).finally(()=>{vigilando=false;});return;}}
 if(X.presenciaViva)return;/* (con la conexión permanente, avisa el servidor: no se pregunta) */
 if((relojVigia-=dt)>0)return;relojVigia=VIGIA.cada;if(pintando)return;
 const s0=X.seed.value,t0=X.team.value,W=X.world;vigilando=true;leerMarca(s0,t0).then(m=>{if(m==null||X.world!==W||m===marca||X.editor.value||X.obra?.value)return null;vistas++;return cargarPintura({ajeno:true});}).catch(()=>{}).finally(()=>{vigilando=false;});}

// LAS DIVISIONES (2026-11-24, Miguel: «haz que las divisiones del apartamento se puedan agregar» —engine/divisiones.js—): cada una, un
// tabique de 12 cm del piso al cielo raso en el 3D, un obstáculo y dos paredes pintables más (en la lista de paredes y en el mapa de lo pintado).
let divisiones=[],grupoDiv=null,cajasDiv=[],paredesDiv=[];
function ponerDivisiones(lista){divisiones=lista;X.paredes=X.paredes.filter(w=>w.tipo!=='division');for(const w of paredesDiv)X.paredesCasa.delete(w.numero);paredesDiv=[];cajasDiv=[];
 if(grupoDiv){grupoDiv.parent?.remove(grupoDiv);grupoDiv.traverse(o=>o.geometry?.dispose());}grupoDiv=new THREE.Group();grupoDiv.name='divisiones';
 const mat=new THREE.MeshStandardMaterial({color:'#ece6da',roughness:.95});
 for(const D of lista){const ps=paredesDeDivisiones(D,D.lista);paredesDiv.push(...ps);
  for(const c of cajasDeDivisiones(D.lista)){const m=new THREE.Mesh(new THREE.BoxGeometry(c.w,ALTO_DIV,c.d),mat);m.position.set(c.x,D.y0+ALTO_DIV/2,c.z);m.castShadow=m.receiveShadow=true;m.userData.lote=D.lote;grupoDiv.add(m);cajasDiv.push({...c,y0:D.y0});}}
 X.paredes=[...X.paredes,...paredesDiv];for(const w of paredesDiv)X.paredesCasa.set(w.numero,w);X.padrePintura().add(grupoDiv);X.recuadro?.vestir(grupoDiv);X.filtrarEstudio();X.recuadro?.reindexar?.(X.paredes);}
const ALTO_DIV=2.9;
// (¿un círculo de radio r con los pies a esa altura choca con una división?)
const divisionEn=(x,z,r,F)=>cajasDiv.some(c=>F>c.y0-.5&&F<c.y0+2.5&&Math.abs(x-c.x)<c.w/2+r&&Math.abs(z-c.z)<c.d/2+r);
function guardarDivisiones(D,lista){return accionMural(X.seed.value,X.team.value,X.yo,{accion:'divisiones',lote:D.lote,nivel:D.nivel,unidad:D.unidad,lista}).then(r=>{if(!r.ok){avisoSel=r.razon;actualizarLetrero();return r;}
 const ot=divisiones.filter(x=>!(x.lote===D.lote&&x.nivel===D.nivel&&x.unidad===D.unidad)),ref=X.paredes.find(w=>w.clase==='interior'&&w.lote===D.lote&&w.nivel===D.nivel&&w.unidad===D.unidad);
 ponerDivisiones(lista.length&&ref?[...ot,{...D,lista,prefijo:ref.numero.slice(0,7),y0:ref.y0}]:ot);return r;});}
const paredPorNumero=n=>X.paredes.find(w=>w.numero===n);
function ponerPropios(){const l=[];for(const d of X.murales.mios||[])for(const [n,s] of Object.entries(d.borrador||{})){const w=paredPorNumero(n),t=w&&texturaMural(w,s);if(t)l.push(t);}X.recuadro?.setPropios(l);X.muralReloj=0;}
// LA SELECCIÓN DEL MODO PINTAR (2026-11-24, Miguel: «que la persona pueda escoger varias secciones y luego le salga una sección 2D»):
// clic, una pared; Mayús+clic, suma o quita (de la misma fachada: engine/murales.js validarDiseno); clic en una pared de un borrador
// mío, todas las suyas; Enter abre el editor. El velo verde se ve sobre todo lo elegido (el estándar, lib/recuadro3d.js; la cuadrícula, en el editor).
const miDisenoDe=n=>(X.murales.mios||[]).find(d=>d.paredes.includes(n));
let avisoSel='';
function elegir(w,suma){avisoSel='';if(!w){if(!suma)X.seleccion=[];}else if(suma&&!X.seleccion.length&&miDisenoDe(w.numero)){const d=miDisenoDe(w.numero);X.seleccion=d.paredes.map(paredPorNumero).filter(Boolean);}else if(suma){const ya=X.seleccion.includes(w),nueva=ya?X.seleccion.filter(x=>x!==w):[...X.seleccion,w];const v=validarDiseno(nueva);if(nueva.length&&!v.ok){avisoSel=v.razon;}else X.seleccion=nueva;}
 else{const d=miDisenoDe(w.numero);X.seleccion=d?d.paredes.map(paredPorNumero).filter(Boolean):[w];}X.seleccionN.value=X.seleccion.length;X.adentroSel.value=X.seleccion[0]?.clase==='interior';zonaSel=null;}
// (la zona de lo elegido, para el velo del 3D: una por fachada —lo elegido puede doblar la esquina—; adentro, la pared)
let zonaSel=null;const zonaDeSel=()=>{if(zonaSel)return zonaSel;
 // (adentro, una zona por cara del departamento —su plano—: engine/casas-muros.js conCaras y caraDe)
 if(X.seleccion[0]?.clase!=='exterior'){const por=new Map();for(const w of conCaras(X.seleccion))(por.get(w.codigo)||por.set(w.codigo,[]).get(w.codigo)).push(w);return zonaSel=[...por.values()].map(ws=>ws.length<2?X.recuadro.zonaDe(X.seleccion.find(x=>x.numero===ws[0].numero)):caraDe(ws));}
 const por=new Map();for(const w of X.seleccion)(por.get(w.codigo)||por.set(w.codigo,[]).get(w.codigo)).push(w);
 return zonaSel=[...por.values()].map(ws=>ws.length<2?X.recuadro.zonaDe(ws[0]):ws[0].casa!=null?caraDe(ws):{...lienzoDeDiseno(PM(),ws),pared:ws[0]});};
const pixelesSel=()=>{const Z=X.seleccion[0]?.clase==='exterior'?null:zonaDeSel()[0];let n=0;for(const w of X.seleccion){const L=lienzoDe(w);n+=L.cols*L.rows;}return Z?Z.cols*Z.rows:n;};
async function abrirEditor(){if(!X.seleccion.length||X.editor.value)return;const ws=X.seleccion.slice(),ns=ws.map(w=>w.numero);
 {const e=await enteras(ws);if(!e.ok){avisoSel=e.razon;actualizarLetrero();return e;}if(X.editor.value)return;}
 // (afuera, el edificio desarmado —engine/murales.js lienzoDesplegado: todas sus fachadas, lo elegido para pintar y lo demás atenuado—; adentro, la pared sola)
 const Z=lienzoDesplegado(PM(),ws,X.pintado,paredesDiv);/* (afuera, el edificio o la casa; adentro, el departamento —2026-11-24—) */
 let d=(X.murales.mios||[]).find(d=>d.paredes.length===ns.length&&ns.every(n=>d.paredes.includes(n)));
 if(!d){const r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'crear',titulo:'Mural',paredes:ns});
  if(!r.ok){const c=r.conflictos?.[0];avisoSel=c?(c.razon==='reservada'?`Una pared la está usando ${c.usuario}`:`Una pared está protegida hasta el ${fecha(new Date(c.hasta))}`):r.razon;actualizarLetrero();return r;}
  d={id:r.diseno,titulo:'Mural',paredes:ns,borrador:{}};X.murales.mios=[...(X.murales.mios||[]),d];}
 const base=Object.keys(d.borrador||{}).length?d.borrador:X.pintado;
 const C=componerConPaleta(Z,base,X.miPaleta?.());/* (una paleta para todo el mural: la mía más lo que ya tenga —views/demo/obra.js la deja cambiar—) */
 X.editor.value={Z,diseno:d.id,titulo:d.titulo,inicial:C.g,pal:C.pal,paredes:ws.length,estado:'Borrador · reservado 30 min'};X.controls?.unlock();}
// EL LIENZO LIBRE (2026-12-08, Miguel: «sí, el lienzo libre»): con baldosas (X.conBaldosas) y paredes de afuera, se pinta con cualquier
// color. Lo pintaba el editor 2D, que se quitó el 2026-12-10 («elimínalo todo»): queda acá —libreDe, guardarLibre— para la obra 3D.
// Lo que ya hay sale de los ORIGINALES de las piezas —una fachada entera de un
// edificio, o una pared de casa (servidor/pieles.mjs)—, no de la pintura de paleta. Guardar manda cada pieza tocada en baldosas WebP
// codificadas acá (lib/editorBaldosas.js → POST /api/baldosas/libre): el servidor revisa la reserva y pega SÓLO dentro de mis paredes; es
// público ya —no hay borrador—. Salir o «publicar» guarda y suelta la reserva (accionMural publicar reemplazaría las paredes con la paleta).
// En cada pared, su lugar en la pieza: el de engine/murales.js lienzoDeDiseno con todas las paredes de su fachada (como servidor/rutas.mjs).
let edLibre=null,edCiudad='';
const editorLibre=()=>{const c=X.seed.value+'|'+X.team.value;if(!edLibre||edCiudad!==c){edCiudad=c;edLibre=crearEditorBaldosas({ciudad:c,calidad:80,ruta:'/api/baldosas/libre',libre:true,extra:()=>{const ses=sesionGuardada();return {usuario:X.yo,token:ses?.usuario===X.yo?ses.token:null,diseno:X.editor.value?.diseno};}});}return edLibre;};
function enPieza(w){if(w.clase!=='exterior'||w.lote==null)return null;if(typeof w.lote!=='number'||w.plano){const L=lienzoDe(w);return {pieza:String(w.numero),c0:0,f0:0,cols:L.cols,rows:L.rows,mascara:mascaraDe(w)};}
 const fach=X.paredes.filter(x=>x.clase==='exterior'&&x.lote===w.lote&&x.codigo===w.codigo&&!x.plano),pa=lienzoDeDiseno(PM(),fach).partes.find(p=>p.numero===w.numero);return pa?{pieza:'F'+w.lote+'-'+w.codigo,c0:pa.c0,f0:pa.f0,cols:pa.cols,rows:pa.rows,mascara:mascaraDe(w)}:null;}
// (lo que ya tiene lo elegido, a todo color, en el lienzo del editor: cada pared copiada de su pieza)
async function libreDe(Z){const E=editorLibre(),out=new Uint8ClampedArray(Z.cols*Z.rows*4);
 for(const pz of Z.partes||[]){const w=paredDe(pz.numero),u=w&&enPieza(w);if(!u||u.cols!==pz.cols||u.rows!==pz.rows)continue;const M=await E.original(u.pieza);
  for(let f=0;f<u.rows;f++){const s=((u.f0+f)*M.cols+u.c0)*4;out.set(M.rgba.subarray(s,s+u.cols*4),((pz.f0+f)*Z.cols+pz.c0)*4);}}
 return {rgba:out};}
// (guardar el lienzo libre: por pieza, el rectángulo que cubre mis paredes —sólo si cambió algo— → {ok, razon?, piezas, baldosas})
async function guardarLibre(E,rgba){const Ed=editorLibre(),por=new Map();
 for(const pz of E.Z.partes||[]){const w=paredDe(pz.numero),u=w&&enPieza(w);if(!u||u.cols!==pz.cols||u.rows!==pz.rows)continue;(por.get(u.pieza)||por.set(u.pieza,[]).get(u.pieza)).push({pz,u});}
 let piezas=0,baldosas=0;
 for(const [pieza,l] of por){const M=await Ed.original(pieza),x0=Math.min(...l.map(o=>o.u.c0)),y0=Math.min(...l.map(o=>o.u.f0)),x1=Math.max(...l.map(o=>o.u.c0+o.u.cols)),y1=Math.max(...l.map(o=>o.u.f0+o.u.rows)),w=x1-x0,h=y1-y0;
  const R=new Uint8Array(w*h*4),K=new Uint8Array(w*h);let cambia=false;
  for(const {pz,u} of l)for(let f=0;f<u.rows;f++)for(let c=0;c<u.cols;c++){if(!u.mascara[f*u.cols+c])continue;const de=((pz.f0+f)*E.Z.cols+pz.c0+c)*4,a=((u.f0+f-y0)*w+u.c0+c-x0),m=((u.f0+f)*M.cols+u.c0+c)*4;
   R[a*4]=rgba[de];R[a*4+1]=rgba[de+1];R[a*4+2]=rgba[de+2];R[a*4+3]=rgba[de+3]?255:0;K[a]=1;if(!cambia&&(R[a*4+3]!==M.rgba[m+3]||R[a*4+3]&&(R[a*4]!==M.rgba[m]||R[a*4+1]!==M.rgba[m+1]||R[a*4+2]!==M.rgba[m+2])))cambia=true;}
  if(!cambia)continue;try{const r=await Ed.pintar(pieza,{x:x0,y:y0,w,h,rgba:R,mascara:K});piezas++;baldosas+=r.c?.length||0;}catch(e){return {ok:false,razon:e.razon||e.message};}}
 return {ok:true,piezas,baldosas};}
async function guardarEditor(g,titulo){const E=X.editor.value;if(!E)return null;
 if(g?.rgba){const r=await guardarLibre(E,g.rgba);if(X.editor.value===E)E.estado=r.ok?`En vivo ${new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})}`:(r.razon||'No se pudo guardar');return r;}const cambios=partirDiseno(E.Z,g,E.pal),r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'borrador',diseno:E.diseno,cambios,titulo});
 if(X.editor.value===E)E.estado=r.ok?`Guardado ${new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})}`:(r.razon||'No se pudo guardar');
 const d=(X.murales.mios||[]).find(x=>x.id===E.diseno);if(r.ok&&d){d.borrador=cambios;d.titulo=titulo||d.titulo;}return r;}
async function salirEditor(g,titulo){const E=X.editor.value;await guardarEditor(g,titulo);if(g?.rgba&&E){await accionMural(X.seed.value,X.team.value,X.yo,{accion:'soltar',diseno:E.diseno});X.murales.mios=(X.murales.mios||[]).filter(d=>d.id!==E.diseno);}/* (libre: ya es público; la reserva se suelta) */X.editor.value=null;ponerPropios();actualizarLetrero();soltarDirecto();}
// PINTAR TODO, SIN ELEGIR (2026-11-28, Miguel: «quitar la selección de espacios: si selecciono un carro, una vivienda o un edificio, que pueda
// pintarlo todo… que me muestre toda la fachada que pueda pintar, sin necesidad de seleccionar»): de la pregunta se pasa derecho al editor con
// TODAS las paredes pintables de lo elegido —el edificio desarmado, la casa, el apartamento—. Si alguna la tiene otro mural —reservada o
// protegida—, se abre sin ésas. Al salir del editor se vuelve a caminar, sin selección a la vista.
let directo=false;
function soltarDirecto(){if(!directo)return;directo=false;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;zonaSel=null;X.recuadro?.ocultar();X.pared.value=null;}
async function pintarTodo(ws){ws=(ws||[]).filter(Boolean);if(!ws.length||X.editor.value)return {ok:false,razon:'Aquí no hay nada que se pueda pintar.'};directo=true;let fuera=0,r=null;
 for(let intento=0;intento<2&&ws.length;intento++){X.seleccion=ws;X.seleccionN.value=ws.length;zonaSel=null;avisoSel='';r=await abrirEditor();if(X.editor.value)return {ok:true,paredes:ws.length,fuera};
  if(!r?.conflictos?.length)break;const no=new Set(r.conflictos.map(c=>String(c.numero)));fuera+=ws.filter(w=>no.has(String(w.numero))).length;ws=ws.filter(w=>!no.has(String(w.numero)));}
 const razon=avisoSel||r?.razon||'No se pudo abrir para pintar.';soltarDirecto();return {ok:false,razon};}
// (para las pruebas: soltar todos los borradores propios —los que dejó una prueba al guardar y salir—)
async function soltarMios(){let n=0;for(const d of [...(X.murales.mios||[])]){const r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'soltar',diseno:d.id});if(r?.ok!==false)n++;}X.murales.mios=[];ponerPropios();return n;}
// (soltar el borrador abierto sin guardarlo —y su reserva—: para las pruebas, que no deben dejar paredes tomadas)
async function descartarEditor(){const E=X.editor.value;if(!E)return false;await accionMural(X.seed.value,X.team.value,X.yo,{accion:'soltar',diseno:E.diseno});X.editor.value=null;X.murales.mios=(X.murales.mios||[]).filter(d=>d.id!==E.diseno);ponerPropios();soltarDirecto();return true;}
async function publicarEditor(g,titulo){const E=X.editor.value;if(g?.rgba)return salirEditor(g,titulo);/* (libre: guardar ya es publicar) */const r0=await guardarEditor(g,titulo);if(!r0?.ok)return;const r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'publicar',diseno:E.diseno});
 if(!r.ok){E.estado=r.razon||'No se pudo publicar';return;}X.editor.value=null;X.seleccion=[];X.seleccionN.value=0;X.adentroSel.value=false;zonaSel=null;X.murales.mios=(X.murales.mios||[]).filter(d=>d.id!==E.diseno);await cargarPintura();actualizarLetrero();soltarDirecto();}
let ultimoEvento=null;const actualizarLetrero=()=>{if(ultimoEvento)senalarRaton(ultimoEvento);else{const w=X.seleccion[0];X.pared.value=w?letreroDe(w,null):null;}};
function letreroDe(w,P){const base={id:w.id,...textoPared(w,P,false),...muralDe(w)};
 if(X.seleccion.length){const fs=new Set(X.seleccion.map(w=>w.codigo)).size;base.titulo=X.seleccion.length>1?`${X.seleccion.length} paredes elegidas`:'Pared elegida';base.sub=`${fs>1&&X.seleccion[0].clase==='exterior'?fs+' fachadas · ':''}${pixelesSel().toLocaleString('es-CO')} píxeles · Enter para pintar${X.edificio.value||X.seleccion[0].clase==='interior'?' · clic suma o quita':' · Mayús+clic suma'}`;}
 else if(!X.edificio.value&&w.clase==='exterior'){base.titulo=edificioNombre(w.lote);base.sub='Clic para pintar este edificio';}
 const d=miDisenoDe(w.numero);if(d){base.estado=X.edificio.value?`Tu borrador «${d.titulo}» · clic para retomarlo y Enter para pintar`:`Aquí tienes un borrador, «${d.titulo}»`;base.libre=true;}if(avisoSel){base.estado=avisoSel;base.libre=false;}return base;}
const edificioNombre=l=>X.esCasa(l)?(X.plan.isla.casas[+l.slice(1)]?.direccion?.texto?'Casa · '+X.plan.isla.casas[+l.slice(1)].direccion.texto:'Esta casa'):X.plan.lots[l]?.bname||X.plan.lots[l]?.name||'Este edificio';
function senalarRaton(e){if(!X.pintando.value||!X.recuadro||!X.camera)return;const r=X.renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);
 rayoRaton.setFromCamera(ndc,X.camera);const o=rayoRaton.ray.origin,d=rayoRaton.ray.direction,h=porRayo(X.paredes,o,d,puedeVer(o,d));X.paredBajo=h?.w||null;
 ultimoEvento=e;
 // (con algo elegido, el velo se ve sobre lo elegido; si no, sobre la pared bajo el ratón)
 if(X.seleccion.length){const Z=zonaDeSel();if(X.recuadro.zona!==Z){X.recuadro.vestir(X.scene);X.recuadro.mostrar(Z);}const P=h&&X.seleccion.includes(h.w)?X.recuadro.marcar(h.p):X.recuadro.marcar(null);X.pared.value=letreroDe(h?.w&&X.seleccion.includes(h.w)?h.w:X.seleccion[0],P);return;}
 const w=X.paredBajo;if(w&&w!==X.recuadro.actual)X.recuadro.vestir(X.scene);const P=w?X.recuadro.senalar(w,h?.p||null):(X.recuadro.ocultar(),null);/* (la cuadrícula va proyectada sobre la pared misma —recuadro3d.js—) */
 X.pared.value=w?letreroDe(w,P):null;}
// (lo del diseño de esa pared —engine/murales.js estadoDePared—: título, autor, votos, hasta cuándo está protegido o quién la usa)
const fecha=d=>d.toLocaleDateString('es-CO',{day:'numeric',month:'short'});
function muralDe(w){const E=estadoDePared(w.numero,X.murales,new Date(),X.yo),d=E.diseno;
 const estado=E.reservadaPor?`En uso por ${E.reservadaPor}`:w.clase!=='exterior'?(d?'Adentro: sin protección':'Adentro: de quien vive aquí'):E.protegidoHasta&&d?.autor!==X.yo?`Protegido hasta el ${fecha(E.protegidoHasta)}`:'Libre para pintar';
 return {estado,libre:E.libre,diseno:d?{id:d.id,titulo:d.titulo,autor:d.autor,likes:d.likes,dislikes:d.dislikes,miVoto:d.miVoto||0,paredes:d.paredes.length,mio:d.autor===X.yo}:null};}
async function votar(valor){const d=X.pared.value?.diseno;if(!d||d.mio)return;const v=d.miVoto===valor?0:valor,r=await accionMural(X.seed.value,X.team.value,X.yo,{accion:'votar',diseno:d.id,valor:v});
 if(!r.ok)return;const D=X.murales.disenos.find(x=>x.id===d.id);if(D){D.likes=r.likes;D.dislikes=r.dislikes;D.miVoto=v;D.protegidoHasta=r.protegidoHasta;}
 const w=X.paredFija||X.paredBajo;if(w)X.pared.value={...X.pared.value,...muralDe(w)};}
 return {enPieza,saldo,cuentaDe,miPropiedad,entregar:()=>entregar(X.murales,true),vigilar,aviso,VIGIA,get vistas(){return vistas;},get porAviso(){return porAviso;},lejosDe:n=>lejos[n]?.f||0,traerEnteras:ns=>enteras(ns.map(paredDe).filter(Boolean)),get detalle(){const g={};for(const l of Object.values(lejos))g[l.f]=(g[l.f]||0)+1;return {indice:Object.keys(indice).length,enteras:Object.keys(X.pintado||{}).length,gruesas:g,CERCA};},get marca(){return marca;},pintarTodo,descartarEditor,soltarMios,cargarPintura,divisionEn,edificioNombre,_cpMural,pisoBajo,verTrazo,senalarRaton,cerrarTrazo,elegir,abrirEditor,guardarEditor,salirEditor,publicarEditor,votar,get trazo(){return trazo;},set trazo(v){trazo=v;},get grupoDiv(){return grupoDiv;},get zonaSel(){return zonaSel;},set zonaSel(v){zonaSel=v;},get avisoSel(){return avisoSel;},set avisoSel(v){avisoSel=v;},get previa(){return previa;},get ultimoEvento(){return ultimoEvento;},set ultimoEvento(v){ultimoEvento=v;}};}
