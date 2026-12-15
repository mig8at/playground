// LA OBRA: PINTAR UNA CASA O UN EDIFICIO SOBRE EL 3D (2026-11-28, Miguel: «es mejor que la misma persona pinte sobre el 3D… porque no se sabe cómo
// va a quedar la terraza, toca esperar hasta salir para ver cómo se ve… que haga zoom, que vaya pintando y que vaya viendo cómo va quedando la
// casa y ahí sí pueda salir y verla en la ciudad»). Del «Sí, pintar» de la pregunta ya no se abre el plano desarmado: lo elegido —el edificio, la
// casa, el apartamento— queda SOLO en el estudio (views/demo/estudio.js: fondo gris, piso con grilla, la cámara gira alrededor) y se pinta
// encima, píxel por píxel, con la paleta de los grafitis. Es el mismo diseño de siempre (views/demo/pintar.js: su lienzo Z, su borrador en el
// servidor de murales); lo que cambia es dónde se pinta.
//  · CADA PARED, SU LÁMINA: una malla del tamaño de su grilla, 2 cm delante de su cara, con una textura de un texel por píxel —lo pintado— y
//    otra encima con la cuadrícula de lo que se puede pintar (sólo al pintar: el estándar). Todas a la vez: en la ciudad el borrador se
//    proyecta de a 8 paredes (lib/recuadro3d.js MURALES.cerca); acá no hay tope. Mientras dura, lo publicado y el borrador proyectado de
//    esas paredes no se dibujan (recuadro setOcultas): se ve lo que hay en la obra.
//  · EL PUNTERO: clic o arrastrar sobre una pared, pinta (el trazo es una línea: los píxeles del medio también); fuera de ella —o con el
//    botón derecho, o con la mano elegida—, gira. La rueda acerca HACIA lo que hay bajo el ratón —el centro de la órbita se corre hacia
//    ahí— y, al alejar, vuelve al centro.
//  · LAS HERRAMIENTAS: lápiz, borrador, balde (rellena lo que toca del mismo color, dentro de esa pared) y mano (girar); la punta cuadrada con su tamaño;
//    deshacer y rehacer (Ctrl+Z, Ctrl+Y); la cuadrícula se prende y se apaga.
//  · SIN PLANO (2026-12-10, Miguel: «el ver plano no me llama la atención… elimínalo todo»): ya no hay editor 2D; se pinta sólo acá.
//  · Se guarda solo —el borrador, a OBRA.guarda ms de soltar—; «Listo» guarda y vuelve a caminar; «Publicar» lo publica.
// crearObra(X): X es lo que la vista le presta —cada X.nombre se lee al usarlo—; devuelve lo que la vista usa de acá.
import {PANETE,uv1DelMundo,laminaConPanete} from '../../lib/texturas3d.js';
import * as THREE from 'three';
import {ref,watch} from 'vue';
import {cursorDe} from '../../lib/iconos-obra.js';
import {GRAFITI,lienzoDe,pixelEn,marcoDe,PALETA_MAX,POR} from '../../engine/grafiti.js';
import {porRayo} from '../../lib/recuadro3d.js';
import {ALTURA} from '../../engine/medidas.js';
import {BALDOSA,claveBaldosa} from '../../engine/cupo.js';

export const OBRA={cerca:.85,lejos:1.8,sale:.02,guarda:1500,deshacer:30,minDist:1.6,haciaRaton:.2,gruesos:[1,4,10],tamano:{min:1,max:Math.round(ALTURA.piso/4/GRAFITI.px)}};
// (la punta, a lo sumo la cuarta parte del alto de un piso —2026-12-10, Miguel: «lo aumenté mucho y ni siquiera cabe en una pared… como la
//  cuarta parte, lo máximo»—: 75 cm —75 píxeles de 1 cm; con los de 5 cm eran 15—; antes llegaba a 3,2 m, más que la pared)
// (los bytes del color TAL CUAL —la textura es sRGB—: con THREE.Color salían en lineal y lo pintado se veía más oscuro que en la ciudad —el
// amarillo, naranja; el rojo, vinotinto—; 2026-11-28)
const aRGB=p=>p.map(h=>h?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null);let RGB=aRGB(GRAFITI.paleta);

export function crearObra(X){
// LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta… el cuadrito de muchos colores o el hexadecimal, y
// agregarlo a la paleta»): la obra pinta con la paleta de SU mural (views/demo/pintar.js: X.editor.pal, armada con mi paleta —lib/miPaleta.js—
// más lo que ya traigan las paredes), que viaja con cada pared al guardar. Se le agregan colores (hasta PALETA_MAX), se cambia uno —lo pintado
// con él cambia— o se quita uno que no se use; cada cambio queda también como mi paleta.
const paleta=ref(GRAFITI.paleta);
// LA PUNTA (2026-12-10): un cuadrado de grosor × grosor píxeles (OBRA.tamano), que se ve sobre la pared antes de pintar y se agranda o
// achica ahí mismo con [ y ] o con Alt + la rueda. (Hubo círculo y triángulo, una herramienta de figuras que se movían, el aerosol y el gotero
// del mundo: el mismo día Miguel los quitó —«con el pixel art no van a ayudar mucho»; la paleta del mural ya da los colores—.)
const puntas=new Map();
function puntaDe(n){let P=puntas.get(n);if(P)return P;P=[];const g0=-Math.floor((n-1)/2);for(let y=0;y<n;y++)for(let x=0;x<n;x++)P.push([g0+x,g0+y]);puntas.set(n,P);return P;}
const tamanoEn=v=>Math.max(OBRA.tamano.min,Math.min(OBRA.tamano.max,Math.round(v)));
const obra=ref(null),pincel=ref(3),grosor=ref(POR)/* (la punta empieza en una celda, 5 cm —2026-12-10—) */,herramienta=ref('lapiz');let en=null,pintando=false,trazo=null,reloj=0;
watch(herramienta,()=>{if(en)contarBaldosas();});/* (al pasar de elegir a pintar, lo elegido se vuelve lienzo —LIENZO—, y al revés) */
// (la lámina de una pared: en su marco —engine/grafiti.js marcoDe—, sobre su grilla)
function laminaDe(w,parte){const L=lienzoDe(w),F=marcoDe(w),an=L.cols*L.px,al=L.rows*L.px,a=L.du+an/2,b=L.dy+al/2,s=(w.sale||0)+OBRA.sale;
 const datos=new Uint8Array(L.cols*L.rows*4),tex=new THREE.DataTexture(datos,L.cols,L.rows);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;
 const mk=new Uint8Array(L.cols*L.rows*4),Z=en.Z;for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)if(Z.mascara[(parte.f0+f)*Z.cols+parte.c0+c]){const i=((L.rows-1-f)*L.cols+c)*4;mk[i]=mk[i+1]=mk[i+2]=mk[i+3]=255;}
 const mascara=new THREE.DataTexture(mk,L.cols,L.rows);mascara.magFilter=mascara.minFilter=THREE.NearestFilter;mascara.needsUpdate=true;
 const geo=new THREE.PlaneGeometry(an,al),q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.T),new THREE.Vector3(...F.U),new THREE.Vector3(...F.N)));
 const pos=new THREE.Vector3(F.O[0]+F.T[0]*a+F.U[0]*b+F.N[0]*s,F.O[1]+F.T[1]*a+F.U[1]*b+F.N[1]*s,F.O[2]+F.T[2]*a+F.U[2]*b+F.N[2]*s);
 const malla=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:tex,transparent:true,alphaTest:.5,roughness:.9,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));malla.position.copy(pos);malla.quaternion.copy(q);malla.receiveShadow=true;malla.name='obra:'+w.numero;
 if(w.clase==='interior'){malla.material.emissive=new THREE.Color('#ffffff');malla.material.emissiveMap=tex;malla.material.emissiveIntensity=.45;}
 // (afuera, con el pañete de la pared de atrás —texturas3d.js laminaConPanete, 2026-12-15—: lo que se pinta no la alisa)
 else if(PANETE.on&&!w.plano){malla.updateMatrix();uv1DelMundo(geo,malla.matrix);laminaConPanete(malla.material);}
 // (SIN LA CUADRÍCULA VERDE de 5 cm —2026-12-12, Miguel: «quita la verde y que la roja tenga color verde»—: con el píxel de 1 cm no era
 // ni el píxel ni lo que se cobra; la guía son las baldosas, ahora en verde —BALDOSA_LINEA—)
 const bald=baldosasDe(w,L,geo,pos,q,mascara);
 return {w,parte,L,F,datos,tex,mascara,geo,malla,bald};}
// (LAS BALDOSAS —2026-12-10, Miguel: «en la grilla verde muestra el pixelito, pero podría haber una grilla más grande con líneas rojas que
// especifiquen que ahí van las baldosas»—: dónde corta el servidor la piel de la fachada —servidor/pieles.mjs, cuadros de BALDOSAS.lado
// píxeles desde la esquina de arriba a la izquierda de la PIEZA, la fachada entera—, que es lo que viaja a quien mira cuando cambia. Va con la
// cuadrícula. X.enPieza —views/demo/pintar.js— dice dónde cae la pared en su pieza; una pared de cuarto no va en baldosas: sin líneas.
// La imagen, a un cuarto —una línea de 4 cm—)
const BALDOSA_LINEA={escala:4,color:'rgba(46,232,138,.9)',usada:'rgba(46,232,138,.24)'};/* (en verde desde el 2026-12-12: es la única cuadrícula; lo sombreado son las baldosas elegidas) */
function baldosasDe(w,L,geo,pos,q,mascara){const u=X.enPieza?.(w),B=X.ladoBaldosa?.()||BALDOSA.lado;if(!u)return null;const k=BALDOSA_LINEA.escala,W=Math.max(1,Math.ceil(L.cols/k)),H=Math.max(1,Math.ceil(L.rows/k)),cv=document.createElement('canvas');cv.width=W;cv.height=H;
 const cvE=document.createElement('canvas');cvE.width=W;cvE.height=H;const D={cv,x:cv.getContext('2d'),xE:cvE.getContext('2d'),u,B,k,W,H,L,mias:''},hay=dibujarBaldosas(D,null);if(!hay)return null;const t=new THREE.CanvasTexture(cv);D.t=t;t.magFilter=THREE.NearestFilter;t.colorSpace=THREE.SRGBColorSpace;
 const tE=new THREE.CanvasTexture(cvE);D.tE=tE;tE.magFilter=THREE.NearestFilter;tE.colorSpace=THREE.SRGBColorSpace;
 const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:t,alphaMap:mascara,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5})/* (como la cuadrícula: no cruza ventanas ni puertas) */);m.position.copy(pos);m.quaternion.copy(q);m.renderOrder=3;m.name='obra-baldosas';
 // (LAS ELEGIDAS, DEBAJO DE LA PINTURA —2026-12-12—: el velo verde iba encima de todo y sin luz; en la cara en sombra se comía el color
 //  —el rojo pintado se veía verde oliva—. Va en su lámina, entre la pared y la pintura: lo elegido y vacío se ve verde, lo pintado con su
 //  color. Las líneas y la baldosa señalada siguen encima. Hija del velo: «Baldosas» (#) las esconde juntas)
 const e=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tE,alphaMap:mascara,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));e.renderOrder=-1;e.name='obra-elegidas';m.add(e);m.userData.lineas=hay;m.userData.D=D;return m;}
// (las líneas, y en verde suave las baldosas que usa esta obra —las que cuentan para el cupo, engine/cupo.js—; mias: Set de claves)
// (senal: la baldosa bajo el puntero con «Elegir» —{k, quitar}—: se pinta en TODAS las paredes que toca, no sólo en la de debajo del
//  puntero —2026-12-12, Miguel: «me sale como si fueran pedacitos»: una fachada son varias paredes, por piso y por tramo, y una baldosa
//  cruza dos o tres—; verde si se va a poner, blanca si se va a quitar. Con la máscara de la lámina: no tapa ventanas)
const SENAL={poner:'rgba(46,232,138,.5)',quitar:'rgba(255,255,255,.4)'};
// (EL LIENZO —2026-12-15, Miguel: «si selecciono 4 cuadros, quiero que quede como un lienzo… el color real de la pared de atrás para poder
//  trabajar perfecto»—: con una herramienta de pintar y baldosas elegidas, lo elegido queda limpio —sin el verde de debajo ni las líneas
//  que lo cruzan—, con un borde verde alrededor; afuera, la cuadrícula tenue y un poco de sombra, para que se note dónde se puede pintar.
//  Eligiendo —T— se ve como antes: toda la cuadrícula y lo elegido en verde. LIENZO.)
const LIENZO={borde:'rgba(46,232,138,.95)',linea:'rgba(46,232,138,.35)',afuera:'rgba(18,22,28,.3)'};
function dibujarBaldosas(D,mias,senal=null){const {x,u,B,k,W,H,L}=D;x.clearRect(0,0,W,H);
 const lienzo=!!(en&&herramienta.value!=='elegir'&&mias?.size),rect=(i,j)=>{const c0=Math.max(0,i*B-u.c0),c1=Math.min(L.cols,(i+1)*B-u.c0),f0=Math.max(0,j*B-u.f0),f1=Math.min(L.rows,(j+1)*B-u.f0);const x0=Math.round(c0/k),y0=Math.round(f0/k);return [x0,y0,Math.max(1,Math.round(c1/k)-x0),Math.max(1,Math.round(f1/k)-y0)];};/* (con los bordes redondeados igual que las líneas: borrar una elegida se lleva la línea que la separa de la vecina) */
 const I0=Math.floor(u.c0/B),J0=Math.floor(u.f0/B),dentro=(i,j)=>i*B<u.c0+L.cols&&j*B<u.f0+L.rows,es=(i,j)=>mias.has(claveBaldosa(u.pieza,i,j));
 if(senal){x.fillStyle=senal.quitar?SENAL.quitar:SENAL.poner;for(let i=I0;dentro(i,J0);i++)for(let j=J0;dentro(i,j);j++){if(claveBaldosa(u.pieza,i,j)!==senal.k)continue;x.fillRect(...rect(i,j));}}
 D.xE?.clearRect(0,0,W,H);
 if(lienzo){let hay=0;
  for(let i=I0;dentro(i,J0);i++)for(let j=J0;dentro(i,j);j++)if(!es(i,j)){x.fillStyle=LIENZO.afuera;x.fillRect(...rect(i,j));}
  x.fillStyle=LIENZO.linea;
  for(let c=(B-u.c0%B)%B;c<=L.cols;c+=B){x.fillRect(Math.min(W-1,Math.round(c/k)),0,1,H);hay++;}
  for(let f=(B-u.f0%B)%B;f<=L.rows;f+=B){x.fillRect(0,Math.min(H-1,Math.round(f/k)),W,1);hay++;}
  // (adentro de lo elegido no queda ninguna línea; el borde, donde lo elegido toca lo que no —también en las paredes vecinas: la clave es de
  //  la pieza—, en la misma columna o fila que la cuadrícula)
  for(let i=I0;dentro(i,J0);i++)for(let j=J0;dentro(i,j);j++){if(!es(i,j))continue;const [cx,cy,cw,ch]=rect(i,j);x.clearRect(cx,cy,cw,ch);}
  x.fillStyle=LIENZO.borde;
  // (sólo donde la baldosa termina DE VERDAD: una baldosa cruza paredes —por piso y por tramo— y el borde de la lámina que la corta no es
  //  su borde —2026-12-15, Miguel: «aún muestra líneas, pasa por las divisiones de paredes»—)
  for(let i=I0;dentro(i,J0);i++)for(let j=J0;dentro(i,j);j++){if(!es(i,j))continue;const [cx,cy,cw,ch]=rect(i,j),iz=i*B-u.c0>=0,de=(i+1)*B-u.c0<=L.cols,ar=j*B-u.f0>=0,ab=(j+1)*B-u.f0<=L.rows;
   if(iz&&!es(i-1,j))x.fillRect(cx,cy,1,ch);if(de&&!es(i+1,j))x.fillRect(Math.min(W-1,cx+cw),cy,1,ch);
   if(ar&&!es(i,j-1))x.fillRect(cx,cy,cw,1);if(ab&&!es(i,j+1))x.fillRect(cx,Math.min(H-1,cy+ch),cw+(de&&!es(i+1,j)?1:0),1);}
  if(D.t)D.t.needsUpdate=true;if(D.tE)D.tE.needsUpdate=true;return hay;}
 if(mias?.size){const x=D.xE||D.x;x.fillStyle=BALDOSA_LINEA.usada;for(let i=I0;dentro(i,J0);i++)for(let j=J0;dentro(i,j);j++){if(!es(i,j))continue;x.fillRect(...rect(i,j));}}
 x.fillStyle=BALDOSA_LINEA.color;let hay=0;
 for(let c=(B-u.c0%B)%B;c<=L.cols;c+=B){x.fillRect(Math.min(W-1,Math.round(c/k)),0,1,H);hay++;}
 for(let f=(B-u.f0%B)%B;f<=L.rows;f+=B){x.fillRect(0,Math.min(H-1,Math.round(f/k)),W,1);hay++;}
 if(D.t)D.t.needsUpdate=true;if(D.tE)D.tE.needsUpdate=true;return hay;}
const idx=(l,c,f)=>(l.parte.f0+f)*en.Z.cols+l.parte.c0+c;
function texel(l,c,f){const k=en.g.d[idx(l,c,f)],i=((l.L.rows-1-f)*l.L.cols+c)*4,rgb=k?RGB[k]:null,d=l.datos;if(rgb){d[i]=rgb[0];d[i+1]=rgb[1];d[i+2]=rgb[2];d[i+3]=255;}else d[i]=d[i+1]=d[i+2]=d[i+3]=0;}
function refrescar(){if(!en)return;for(const l of en.laminas){for(let f=0;f<l.L.rows;f++)for(let c=0;c<l.L.cols;c++)texel(l,c,f);l.tex.needsUpdate=true;}contar();}
function contar(){if(!en||!obra.value)return;let n=0;const d=en.g.d;for(let i=0;i<d.length;i++)if(d[i])n++;obra.value.n=n;obra.value.deshacer=en.pila.length;obra.value.rehacer=en.futuro.length;contarBaldosas();}
// (EL CUPO —2026-12-10, engine/cupo.js—: las baldosas que toca esta obra —de sus paredes de afuera—, más las de lo suyo ya publicado en
// otras obras —en.cupo, del servidor—; en la obra, «usas X de Y». Lo de adentro no cuenta. El que manda es el servidor, al publicar)
function baldosasDeLaObra(){const out=new Set(),Z=en.Z,d=en.g.d;
 for(const l of en.laminas){const D=l.bald?.userData.D;if(!D)continue;const {u,B}=D,{cols,rows}=l.L;
  for(let f=0;f<rows;f++){const j=Math.floor((u.f0+f)/B),o=(l.parte.f0+f)*Z.cols+l.parte.c0;let c=0;while(c<cols){if(!d[o+c]){c++;continue;}const i=Math.floor((u.c0+c)/B);out.add(claveBaldosa(u.pieza,i,j));c=(i+1)*B-u.c0;}}}
 return out;}
function contarBaldosas(){if(!en||!obra.value||!en.laminas.some(l=>l.bald))return;const mias=new Set([...baldosasDeLaObra(),...(en.elegidas||[])]),k=[...mias].sort().join(',');/* (las elegidas, sombreadas; y lo pintado, por si una obra vieja pintó fuera) */
 en.lienzo=herramienta.value!=='elegir';const kl=k+(en.lienzo?'|lienzo':'');en.mias=mias;if(kl!==en.clavesMias){en.clavesMias=kl;for(const l of en.laminas)if(l.bald)dibujarBaldosas(l.bald.userData.D,mias,en.senal);}
 const C=en.cupo,todas=new Set([...(C?.usadas||[]),...mias]);obra.value.baldosas={obra:mias.size,usadas:todas.size,cupo:C?.cupo??null,precio:C?.precio??null,saldo:C?.saldo??null};}
async function senalarBaldosa(sn){if(!en)return;const c=sn?sn.k+(sn.quitar?'-':'+'):'';if(c===(en.senalClave||''))return;en.senalClave=c;en.senal=sn;
 const mias=en.mias||new Set(en.elegidas||[]);for(const l of en.laminas)if(l.bald)dibujarBaldosas(l.bald.userData.D,mias,sn);}
async function pedirCupo(){const E0=en,r=await X.cupo?.({diseno:X.editor.value?.diseno});if(!en||en!==E0||!r?.ok)return;en.cupo={...r,usadas:new Set(r.usadas)};contarBaldosas();}
async function comprarCupo(n=1){if(!en)return null;const r=await X.comprarCupo?.({cantidad:n});if(!en)return r;if(r?.ok){en.cupo={...(en.cupo||{}),cupo:r.cupo,saldo:r.saldo};if(obra.value)obra.value.estado=`Compraste ${r.compradas} ${r.compradas===1?'baldosa':'baldosas'}: tu cupo es de ${r.cupo}.`;}else if(obra.value)obra.value.estado=r?.razon||'No se pudo comprar.';contarBaldosas();return r;}
// ABRIR: con el diseño ya abierto (pintar.js pintarTodo dejó X.editor), lo elegido se aísla y se arman sus láminas. q: lo de la pregunta
// ({tipo:'casa', casa} · {tipo:'depto', D} · {lote}); ws: las paredes del diseño.
function abrir(q,ws){const E=X.editor.value;if(!E||en)return false;
 if(q.tipo==='depto')X.entrarDepartamento(q.D);else if(q.tipo==='casa')X.entrarCasa(q.casa);else X.entrarEdificio(q.lote);
 const est=X.estudio;if(!est||!X.orbita){return false;}/* (no se pudo aislar: quien abre suelta el diseño —no hay plano 2D—) */
 X.recuadro?.ocultar();X.pared.value=null;
 X.orbita.dist=Math.max(OBRA.minDist+2,X.orbita.dist*OBRA.cerca);/* (más cerca que al elegir paredes: aquí se pinta) */
 paleta.value=(E.pal||GRAFITI.paleta).slice();RGB=aRGB(paleta.value);if(pincel.value>=paleta.value.length)pincel.value=1;
 const porN=new Map(ws.map(w=>[w.numero,w])),g={cols:E.Z.cols,rows:E.Z.rows,d:new Uint8Array(E.Z.cols*E.Z.rows)};if(E.inicial?.d?.length===g.d.length)g.d.set(E.inicial.d);
 en={Z:E.Z,g,ws:[],laminas:[],porNumero:new Map(),grupo:new THREE.Group(),pila:[],futuro:[],centro:{x:X.orbita.cx,y:X.orbita.cy,z:X.orbita.cz},dist0:X.orbita.dist,sucio:false};en.grupo.name='obra';
 for(const p of E.Z.partes){const w=porN.get(p.numero);if(!w)continue;const l=laminaDe(w,p);en.laminas.push(l);en.porNumero.set(w.numero,l);en.ws.push(w);en.grupo.add(l.malla);if(l.bald)en.grupo.add(l.bald);}
 // (el píxel señalado: un cuadro blanco del grueso del pincel)
 en.cursor=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.7,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}));en.cursor.renderOrder=4;en.cursor.visible=false;en.grupo.add(en.cursor);
 {const borde=new THREE.LineSegments(new THREE.EdgesGeometry(en.cursor.geometry),new THREE.LineBasicMaterial({color:'#000000',transparent:true,opacity:.55,depthWrite:false}));borde.renderOrder=5;en.cursor.add(borde);}/* (el borde: el puntico se ve también sobre su mismo color) */
 est.group.add(en.grupo);X.recuadro?.setOcultas(new Set(en.ws.map(w=>w.numero)));
 obra.value={nombre:X.edificio.value?.nombre||'Tu obra',paredes:en.ws.length,n:0,grilla:true,estado:E.estado,deshacer:0,rehacer:0,titulo:E.titulo,baldosas:null};
 // (las baldosas elegidas: las que ya tiene pintadas; si no hay ninguna y la obra va en baldosas, empieza eligiendo)
 en.elegidas=baldosasDeLaObra();if(!en.elegidas.size&&en.laminas.some(l=>l.bald)){herramienta.value='elegir';obra.value.estado=ELEGIR.pide;}else if(herramienta.value==='elegir')herramienta.value='lapiz';
 refrescar();pedirCupo();return true;}
// ELEGIR LAS BALDOSAS ANTES DE PINTAR (2026-12-12, Miguel: «debería pedir que seleccionar antes de pintar»): con la herramienta «Elegir
// baldosas» (T) un clic —o arrastrar— pone o quita baldosas; el lápiz, el borrador y el balde sólo pintan dentro de las elegidas. Se eligen
// hasta el cupo —contando lo ya publicado en otras obras (en.cupo.usadas): elegir una de ésas no gasta—; para otra, se compra. Una baldosa
// con pintura no se suelta: primero se borra. Una pared de adentro no va en baldosas: ahí no hay que elegir nada. Al reabrir, las elegidas son
// las pintadas. (El balde, que desde el 2026-12-12 tomaba baldosas solo hasta el cupo, ahora se queda en las elegidas)
const ELEGIR={pide:'Primero elige las baldosas que vas a pintar: clic o arrastra sobre la pared (T). Después, a pintar.',color:'#2ee88a'};
const claveDe=(l,c,f)=>{const D=l.bald?.userData.D;return D?claveBaldosa(D.u.pieza,Math.floor((D.u.c0+c)/D.B),Math.floor((D.u.f0+f)/D.B)):null;};
const libre=(l,c,f)=>{const k=claveDe(l,c,f);return k==null||en.elegidas.has(k);};
let eligiendo=null;// (arrastrando con «Elegir»: 'poner' o 'quitar', según la primera baldosa)
function elegirEn(b){if(!b)return;const k=claveDe(b.l,b.c,b.f);if(k==null)return;const E=en.elegidas,C=en.cupo;
 if(!eligiendo)eligiendo=E.has(k)?'quitar':'poner';
 if(eligiendo==='poner'){if(E.has(k))return;if(C?.cupo!=null&&!(C.usadas?.has?.(k))&&new Set([...(C.usadas||[]),...E]).size>=C.cupo){obra.value.estado=`Ya elegiste las ${C.cupo} baldosas de tu cupo: compra más para elegir otra.`;return;}E.add(k);}
 else{if(!E.has(k))return;if(baldosasDeLaObra().has(k)){obra.value.estado='Esa baldosa tiene pintura: bórrala para soltarla.';return;}E.delete(k);}
 if(en.senal?.k===k){en.senal={k,quitar:E.has(k)};en.senalClave=k+(E.has(k)?'-':'+');}
 obra.value.estado=E.size?`Elegidas: ${E.size}. Toma el lápiz (B) o el balde (G) para pintar en ellas.`:ELEGIR.pide;contarBaldosas();}
// (lo que hay bajo el puntero: la pared, su lámina y el píxel —f de arriba abajo—, si se puede pintar)
const _ray=new THREE.Raycaster(),_ndc=new THREE.Vector2();
function bajo(e){if(!en)return null;const r=X.renderer.domElement.getBoundingClientRect();_ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);_ray.setFromCamera(_ndc,X.camera);
 const h=porRayo(en.ws,_ray.ray.origin,_ray.ray.direction,recorte,true);/* (true: lo que está delante tapa —no se pinta a través de una ventana—) */if(!h)return null;const P=pixelEn(h.w,h.u,h.y),l=en.porNumero.get(h.w.numero);if(!P||!l||!en.Z.mascara[idx(l,P.c,P.f)])return null;return {l,c:P.c,f:P.f,p:h.p};}
// (con un corte —la casa de muñecas—, lo que el corte quita no se pinta)
function recorte(w,t){const ps=X.renderer.clippingPlanes;if(!ps?.length)return true;const o=_ray.ray.origin,d=_ray.ray.direction,p=_v.set(o.x+d.x*t,o.y+d.y*t,o.z+d.z*t);return ps.every(pl=>pl.distanceToPoint(p)>=-.01);}
const _v=new THREE.Vector3();
function guardarPaso(){en.pila.push(en.g.d.slice());if(en.pila.length>OBRA.deshacer)en.pila.shift();en.futuro=[];}
function poner(l,c,f,k){if(c<0||f<0||c>=l.L.cols||f>=l.L.rows)return false;if(!libre(l,c,f))return false;/* (fuera de las baldosas elegidas no se pinta) */const i=idx(l,c,f);if(!en.Z.mascara[i]||en.g.d[i]===k)return false;en.g.d[i]=k;texel(l,c,f);return true;}
function pintarHasta(b){
 const k=herramienta.value==='borrador'?0:pincel.value,a=trazo?.l===b.l?trazo:b,n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f)),P=puntaDe(grosor.value),paso=Math.max(1,Math.floor(grosor.value/4));let hubo=false;/* (con una punta grande no hace falta estamparla en cada píxel del trazo) */
 for(let i=0;i<=n;i+=paso){const t=n?Math.min(1,i/n):0,c=Math.round(a.c+(b.c-a.c)*t),f=Math.round(a.f+(b.f-a.f)*t);for(const [dx,dy] of P)if(poner(b.l,c+dx,f+dy,k))hubo=true;}
 if(n%paso){for(const [dx,dy] of P)if(poner(b.l,b.c+dx,b.f+dy,k))hubo=true;}
 trazo=b;if(hubo){b.l.tex.needsUpdate=true;en.sucio=true;}}
// (EL TRAZO NO SE CORTA —2026-12-12, Miguel: «a veces el trazo se corta y genera saltos»—: una fachada son varias paredes —una por piso y por
//  tramo—, y el trazo sólo unía dos puntos de la MISMA pared: al cruzar a la de al lado empezaba de nuevo y quedaba un hueco del largo del
//  último movimiento —más largo cuanto más rápido se mueve el ratón—. Ahora, entre un evento del puntero y el siguiente, se recorre la línea en
//  la pantalla cada 2 px y se pinta lo que hay debajo: cruza de pared en pared y salta sólo lo que no es pared —ventanas, puertas—)
let ultimo=null;
function pintar(e){const x=e.clientX,y=e.clientY,de=ultimo,n=de?Math.ceil(Math.hypot(x-de.x,y-de.y)/2):0;ultimo={x,y};
 for(let i=n?1:0;i<=n;i++){const t=n?i/n:1,b=bajo({clientX:de?de.x+(x-de.x)*t:x,clientY:de?de.y+(y-de.y)*t:y});if(!b){trazo=null;continue;}pintarHasta(b);}}
// (el balde: lo que toca del mismo color, dentro de esa pared)
// (por los cuatro lados, nunca en diagonal: no se escapa por las esquinas de un trazo. Con el píxel de 1 cm una pared tiene cientos de miles:
//  la pila es de números —c, f en uno—, no de pares)
// (EL BALDE NO SE SALE DE TUS BALDOSAS —2026-12-12—: rellena sólo dentro de las elegidas —antes, la mancha entera, y el cupo sólo se miraba
//  al publicar—. En el borde de las demás para, como en el de la pared. Una pared de adentro no va en baldosas: ahí no hay tope)
// EL BALDE, SOBRE TODA LA FACHADA (2026-12-12, Miguel: «no llena toda el área que seleccioné… que el área de pintura no tenga nada que ver
// con las divisiones del edificio, sino con las baldosas»): una fachada son varias paredes —por piso y por tramo— y el relleno se frenaba en
// el borde de cada una. Ahora corre por el lienzo del diseño entero (en.Z: las paredes de cada fachada, una junto a otra en su lugar) y sólo
// lo frena lo que no se pinta (ventanas, puertas), otro color o el borde de las baldosas elegidas. duenos: de qué lámina es cada píxel.
function duenos(){if(en.duenos)return en.duenos;const Z=en.Z,o=new Int16Array(Z.cols*Z.rows).fill(-1);
 en.laminas.forEach((l,n)=>{const p=l.parte;for(let f=0;f<l.L.rows;f++){const b=(p.f0+f)*Z.cols+p.c0;for(let c=0;c<l.L.cols;c++)o[b+c]=n;}});return en.duenos=o;}
function rellenar(b){const Z=en.Z,W=Z.cols,H=Z.rows,G=en.g.d,O=duenos(),i0=idx(b.l,b.c,b.f),de=G[i0],a=pincel.value;if(de===a)return {pintados:0};
 const ya=new Map(),tocadas=new Set();let cortado=0;
 const deja=(n,c,f)=>{const D=en.laminas[n].bald?.userData.D;if(!D)return true;const i=Math.floor((D.u.c0+c)/D.B),j=Math.floor((D.u.f0+f)/D.B),k=(n*65536+i)*65536+j;let v=ya.get(k);if(v===undefined){v=en.elegidas.has(claveBaldosa(D.u.pieza,i,j));ya.set(k,v);}return v;};
 let cola=new Int32Array(4096),ini=0,fin=0,pintados=0;const mete=q=>{if(fin>=cola.length){if(ini>cola.length/2){cola.copyWithin(0,ini,fin);fin-=ini;ini=0;}else{const p=new Int32Array(cola.length*2);p.set(cola.subarray(0,fin));cola=p;}}cola[fin++]=q;};mete(i0);
 while(ini<fin){const q=cola[ini++],n=O[q];if(n<0||!Z.mascara[q]||G[q]!==de)continue;const l=en.laminas[n],x=q%W,y=(q-x)/W,c=x-l.parte.c0,f=y-l.parte.f0;if(!deja(n,c,f)){cortado++;continue;}
  if(!pintados)guardarPaso();G[q]=a;texel(l,c,f);tocadas.add(l);pintados++;if(x+1<W)mete(q+1);if(x>0)mete(q-1);if(y+1<H)mete(q+W);if(y>0)mete(q-W);}
 for(const l of tocadas)l.tex.needsUpdate=true;if(pintados)en.sucio=true;
 if(cortado&&obra.value)obra.value.estado=pintados?'El balde paró en el borde de tus baldosas elegidas: elige más (T) para seguir.':'Esa baldosa no está elegida: elígela primero (T).';
 return {pintados,cortado,paredes:tocadas.size};}
function senalar(b){const cu=en?.cursor;if(!cu)return;if(en.senal&&(!b||herramienta.value!=='elegir'))senalarBaldosa(null);if(!b||herramienta.value==='mano'){cu.visible=false;return;}
 if(herramienta.value==='elegir'){const k=claveDe(b.l,b.c,b.f);senalarBaldosa(k==null?null:{k,quitar:en.elegidas.has(k)});cu.visible=false;return;}/* (la baldosa entera, en sus láminas: senalarBaldosa) */const l=b.l,G=herramienta.value==='lapiz'||herramienta.value==='borrador'?grosor.value:1,g0=-Math.floor((G-1)/2),px=l.L.px,u=l.L.du+(b.c+g0+G/2)*px,y=l.L.dy+(l.L.rows-(b.f+g0)-G/2)*px,s=(l.w.sale||0)+OBRA.sale+.005,F=l.F;
 cu.position.set(F.O[0]+F.T[0]*u+F.U[0]*y+F.N[0]*s,F.O[1]+F.T[1]*u+F.U[1]*y+F.N[1]*s,F.O[2]+F.T[2]*u+F.U[2]*y+F.N[2]*s);cu.quaternion.copy(l.malla.quaternion);cu.scale.set(G*px,G*px,1);
 // (el puntico que se va a pintar —2026-12-10, Miguel: «simplemente el puntico… para no generar ruido»—: del color elegido; el borrador, blanco a medias)
 const bo=herramienta.value==='borrador';cu.material.color.set(bo?'#ffffff':paleta.value[pincel.value]||'#ffffff');cu.material.opacity=bo?.45:.9;cu.visible=true;}
function programarGuardado(){clearTimeout(reloj);reloj=setTimeout(guardar,OBRA.guarda);}
async function guardar(){clearTimeout(reloj);if(!en||!X.editor.value)return null;en.sucio=false;const r=await X.guardarEditor(en.g,obra.value?.titulo);if(obra.value)obra.value.estado=X.editor.value?.estado||obra.value.estado;return r;}
function deshacer(){if(!en?.pila.length)return;en.futuro.push(en.g.d.slice());en.g.d.set(en.pila.pop());refrescar();programarGuardado();}
function rehacer(){if(!en?.futuro.length)return;en.pila.push(en.g.d.slice());en.g.d.set(en.futuro.pop());refrescar();programarGuardado();}
function borrarTodo(){if(!en)return;guardarPaso();en.g.d.fill(0);refrescar();programarGuardado();}
// (los colores del mural: agregar —o elegir, si ya está—, cambiar el de un lugar, quitar uno que nadie use)
function ponerPaleta(p){paleta.value=p;RGB=aRGB(p);if(X.editor.value)X.editor.value.pal=p;X.guardarMiPaleta?.(p);refrescar();programarGuardado();}
function agregarColor(hex){hex=String(hex||'').toLowerCase();if(!/^#[0-9a-f]{6}$/.test(hex))return {ok:false,razon:'Ese color no es válido (#rrggbb).'};const i=paleta.value.indexOf(hex);
 if(i>0){pincel.value=i;return {ok:true,i,ya:true};}if(paleta.value.length>=PALETA_MAX)return {ok:false,razon:`La paleta ya tiene ${PALETA_MAX-1} colores: cambia o quita uno.`,lleno:true};
 ponerPaleta([...paleta.value,hex]);pincel.value=paleta.value.length-1;if(herramienta.value!=='balde')herramienta.value='lapiz';return {ok:true,i:pincel.value};}
function cambiarColor(i,hex){hex=String(hex||'').toLowerCase();if(!(i>0&&i<paleta.value.length)||!/^#[0-9a-f]{6}$/.test(hex))return {ok:false};const p=paleta.value.slice();p[i]=hex;ponerPaleta(p);return {ok:true};}
function quitarColor(i){if(!en||!(i>0&&i<paleta.value.length)||paleta.value.length<=2)return {ok:false};const d=en.g.d;for(let k=0;k<d.length;k++)if(d[k]===i)return {ok:false,razon:'Ese color está pintado en el mural: bórralo primero o cámbialo por otro.'};
 for(let k=0;k<d.length;k++)if(d[k]>i)d[k]--;/* (los de después se corren uno) */en.pila=[];en.futuro=[];/* (deshacer traería números de la paleta vieja) */const p=paleta.value.filter((_,k)=>k!==i);if(pincel.value>=i)pincel.value=Math.max(1,pincel.value-1);ponerPaleta(p);return {ok:true};}
const usado=i=>{if(!en)return false;const d=en.g.d;for(let k=0;k<d.length;k++)if(d[k]===i)return true;return false;};
function verGrilla(v=!obra.value.grilla){if(!en)return;obra.value.grilla=v;for(const l of en.laminas)if(l.bald)l.bald.visible=v;}
// (cerrar: se llevan las láminas, vuelve lo proyectado y se sale del estudio a caminar)
function cerrar(){if(!en)return;clearTimeout(reloj);const E=en;en=null;pintando=false;trazo=null;ultimo=null;eligiendo=null;E.grupo.parent?.remove(E.grupo);for(const l of E.laminas){l.tex.dispose();l.mascara.dispose();l.geo.dispose();l.malla.material.dispose();if(l.bald){l.bald.material.map.dispose();l.bald.material.dispose();for(const e of l.bald.children){e.material.map?.dispose();e.material.dispose();}}}E.cursor.geometry.dispose();E.cursor.material.dispose();for(const c of E.cursor.children){c.geometry.dispose();c.material.dispose();}
 X.recuadro?.setOcultas(null);obra.value=null;X.correrVista?.();X.renderer.domElement.style.cursor='';X.setPintando(false);if(X.edificio.value)X.salirEdificio();}
async function listo(){if(!en)return;const g=en.g,t=obra.value?.titulo;clearTimeout(reloj);await X.salirEditor(g,t);cerrar();}
async function publicar(){if(!en)return;clearTimeout(reloj);await X.publicarEditor(en.g,obra.value?.titulo);if(!X.editor.value)cerrar();else if(obra.value)obra.value.estado=X.editor.value.estado;}
// EL PUNTERO, LA RUEDA Y LAS TECLAS, para la vista: cada uno dice si la obra se hizo cargo.
const activa=()=>!!en;
const alBajar=e=>{if(!activa()||e.button!==0||herramienta.value==='mano')return false;const b=bajo(e);if(!b)return false;
 if(herramienta.value==='elegir'){eligiendo=null;elegirEn(b);return true;}
 if(!libre(b.l,b.c,b.f))obra.value.estado=en.elegidas.size?'Esa baldosa no está elegida: elígela primero (T).':ELEGIR.pide;
 if(herramienta.value==='balde'){if(rellenar(b).pintados){contar();programarGuardado();}return true;}/* (el balde guarda su paso sólo si pinta algo) */
 guardarPaso();
 pintando=true;trazo=null;ultimo=null;pintar(e);return true;};
// alMover(e, arrastrando): pintando, pinta; sin arrastrar, señala el píxel y pone el cursor (true: la vista no hace nada más); arrastrando, gira la vista
const alMover=(e,arrastrando)=>{if(!activa())return false;if(eligiendo){const b=bajo(e);elegirEn(b);senalar(b);return true;}if(pintando){pintar(e);senalar(bajo(e));return true;}if(arrastrando){en.cursor.visible=false;return false;}
 if(e.target!==X.renderer?.domElement){en.cursor.visible=false;senalarBaldosa(null);return true;}const b=bajo(e);senalar(b);X.renderer.domElement.style.cursor=herramienta.value==='mano'||!b?'grab':cursorDe(herramienta.value)||(herramienta.value==='elegir'?'crosshair':'none');/* (como en Paint —2026-12-15—: el balde, su ícono —lib/iconos-obra.js—; elegir, la cruz; el lápiz y el borrador, sólo el puntico que se va a pintar) */return true;};
const alSoltar=e=>{if(!en)return false;if(eligiendo){eligiendo=null;return true;}if(pintando){pintar(e);pintando=false;trazo=null;ultimo=null;contar();programarGuardado();}return true;};
// (la rueda: acerca hacia lo que hay bajo el ratón; al alejar, la órbita vuelve a su centro)
const rueda=e=>{if(!activa())return false;const o=X.orbita;if(!o)return false;e.preventDefault();
 if(e.altKey){grosor.value=tamanoEn(grosor.value*(e.deltaY<0?1.15:1/1.15)+(e.deltaY<0?.5:-.5));senalar(bajo(e));return true;}/* (Alt + rueda: el tamaño de la punta, ahí sobre la pared) */const entra=e.deltaY<0,k=OBRA.haciaRaton;
 if(entra){const b=bajo(e);if(b){o.cx+=(b.p.x-o.cx)*k;o.cy+=(b.p.y-o.cy)*k;o.cz+=(b.p.z-o.cz)*k;}o.dist=Math.max(OBRA.minDist,o.dist/1.15);}
 else{o.dist=Math.min(X.ORBITA.max,en.dist0*OBRA.lejos,o.dist*1.15);const q=o.dist>=en.dist0?1:k;o.cx+=(en.centro.x-o.cx)*q;o.cy+=(en.centro.y-o.cy)*q;o.cz+=(en.centro.z-o.cz)*q;}
 return true;};
const TECLAS={KeyT:'elegir',KeyB:'lapiz',KeyE:'borrador',KeyG:'balde',KeyH:'mano'};
const alTecla=e=>{if(!en)return false;if(e.type!=='keydown')return true;if(e.target.closest?.('input,textarea'))return true;
 if(e.code==='Escape')listo();else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();e.shiftKey?rehacer():deshacer();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();rehacer();}
 else if(e.key==='['||e.key===']'){grosor.value=tamanoEn(grosor.value*(e.key===']'?1.25:.8)+(e.key===']'?.5:-.5));}
 else if(TECLAS[e.code]&&!e.ctrlKey&&!e.metaKey)herramienta.value=TECLAS[e.code];else if(e.key==='#')verGrilla();return true;};
 return {comprarCupo,pedirCupo,OBRA_TAMANO:OBRA.tamano.max,obra,paleta,agregarColor,cambiarColor,quitarColor,usado,PALETA_MAX,puntaDe,pincel,grosor,herramienta,abrir,cerrar,listo,publicar,guardar,deshacer,rehacer,borrarTodo,verGrilla,alBajar,alMover,alSoltar,rueda,alTecla,get activa(){return activa();},get en(){return en;},bajo,
  // (para las pruebas: pintar un píxel de una pared por su número —c, f de su grilla, f de arriba abajo—)
  get elegidas(){return en?.elegidas||null;},
  // (para las pruebas: elegir TODAS las baldosas de la obra, sin mirar el cupo —para medir el pincel y el balde, no la elección—)
  elegirTodo(){if(!en)return 0;const pasos=(n,k)=>{const o=[];for(let x=0;x<n;x+=k)o.push(x);o.push(n-1);return o;};
   for(const l of en.laminas){if(!l.bald)continue;for(const f of pasos(l.L.rows,32))for(const c of pasos(l.L.cols,32))en.elegidas.add(claveDe(l,c,f));}contarBaldosas();return en.elegidas.size;},
  pintarEn(numero,c,f,k){const l=en?.porNumero.get(numero);if(!l)return false;const kb=claveDe(l,c,f);if(kb!=null)en.elegidas.add(kb);/* (el gancho elige la baldosa solo, sin mirar el cupo) */const r=poner(l,c,f,k);if(r){l.tex.needsUpdate=true;}return r;}};}
