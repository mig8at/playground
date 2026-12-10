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
//  · LAS HERRAMIENTAS: lápiz, borrador, balde (rellena lo que toca del mismo color, dentro de esa pared), gotero y mano; tres gruesos;
//    deshacer y rehacer (Ctrl+Z, Ctrl+Y); la cuadrícula se prende y se apaga.
//  · SIN PLANO (2026-12-10, Miguel: «el ver plano no me llama la atención… elimínalo todo»): ya no hay editor 2D; se pinta sólo acá.
//  · Se guarda solo —el borrador, a OBRA.guarda ms de soltar—; «Listo» guarda y vuelve a caminar; «Publicar» lo publica.
// crearObra(X): X es lo que la vista le presta —cada X.nombre se lee al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {ref,watch} from 'vue';
import {GRAFITI,lienzoDe,pixelEn,marcoDe,PALETA_MAX} from '../../engine/grafiti.js';
import {porRayo} from '../../lib/recuadro3d.js';
import {lab} from '../../engine/color.js';

export const OBRA={cerca:.85,lejos:1.8,sale:.02,guarda:1500,deshacer:30,minDist:1.6,haciaRaton:.2,gruesos:[1,4,10],tamano:{min:1,max:64},formas:['cuadrado','circulo','triangulo'],
 // (el aerosol: el radio de la nube por grueso —en píxeles— y cuánto deposita por pasada en su centro; hacia el borde, menos)
 aerosol:{radios:{1:3,4:7,10:14},carga:.35}};
// (los bytes del color TAL CUAL —la textura es sRGB—: con THREE.Color salían en lineal y lo pintado se veía más oscuro que en la ciudad —el
// amarillo, naranja; el rojo, vinotinto—; 2026-11-28)
const aRGB=p=>p.map(h=>h?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null);let RGB=aRGB(GRAFITI.paleta);
// (la baldosa de la cuadrícula: el borde de un píxel, repetida una vez por píxel; con sus mipmaps, de lejos se apaga sola)
let baldosa=null;const baldosaDe=()=>{if(baldosa)return baldosa;const K=32,c=document.createElement('canvas');c.width=c.height=K;const x=c.getContext('2d');x.clearRect(0,0,K,K);x.strokeStyle='rgba(46,232,138,.75)';x.lineWidth=2;x.strokeRect(0,0,K,K);
 baldosa=new THREE.CanvasTexture(c);baldosa.wrapS=baldosa.wrapT=THREE.RepeatWrapping;baldosa.anisotropy=4;return baldosa;};

export function crearObra(X){
// LA PALETA DEL MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta… el cuadrito de muchos colores o el hexadecimal, y
// agregarlo a la paleta»): la obra pinta con la paleta de SU mural (views/demo/pintar.js: X.editor.pal, armada con mi paleta —lib/miPaleta.js—
// más lo que ya traigan las paredes), que viaja con cada pared al guardar. Se le agregan colores (hasta PALETA_MAX), se cambia uno —lo pintado
// con él cambia— o se quita uno que no se use; cada cambio queda también como mi paleta.
const paleta=ref(GRAFITI.paleta);
// LA PUNTA ES UNA FIGURA (2026-12-10, Miguel: «en vez de grueso de lápiz, una figura —el cuadrado— con su tamaño; también el círculo y el
// triángulo… y que se pueda redimensionar sobre el área del edificio»): grosor es ahora el TAMAÑO de la punta en píxeles (OBRA.tamano) y
// forma, su figura; el lápiz, el borrador y un clic la estampan, arrastrar la pasa como un trazo. Su silueta se ve sobre la pared antes de
// pintar, y se agranda o achica ahí mismo con [ y ] o con Alt + la rueda.
const forma=ref('cuadrado');
// (los píxeles de una punta, respecto del que señala el puntero: [dx, dy], dy hacia abajo; el triángulo, con la punta arriba)
const puntas=new Map();
function puntaDe(fo,n){const k=fo+n;let P=puntas.get(k);if(P)return P;P=[];const g0=-Math.floor((n-1)/2),r=n/2;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const cx=x+.5-r,cy=y+.5-r;if(fo==='circulo'&&cx*cx+cy*cy>r*r)continue;if(fo==='triangulo'&&Math.abs(cx)>(y+.5)/n*r)continue;P.push([g0+x,g0+y]);}
 if(!P.length)P.push([0,0]);puntas.set(k,P);return P;}
const tamanoEn=v=>Math.max(OBRA.tamano.min,Math.min(OBRA.tamano.max,Math.round(v)));
// (la silueta del cursor: la figura en blanco, como máscara de su cuadro)
const siluetas=new Map();function siluetaDe(fo){if(fo==='cuadrado')return null;let t=siluetas.get(fo);if(t)return t;const K=64,c=document.createElement('canvas');c.width=c.height=K;const x=c.getContext('2d');x.fillStyle='#fff';x.beginPath();
 if(fo==='circulo')x.arc(K/2,K/2,K/2,0,Math.PI*2);else{x.moveTo(K/2,0);x.lineTo(K,K);x.lineTo(0,K);x.closePath();}x.fill();t=new THREE.CanvasTexture(c);siluetas.set(fo,t);return t;}
const obra=ref(null),pincel=ref(3),grosor=ref(1),herramienta=ref('lapiz');let en=null,pintando=false,trazo=null,reloj=0;
// (la lámina de una pared: en su marco —engine/grafiti.js marcoDe—, sobre su grilla)
function laminaDe(w,parte){const L=lienzoDe(w),F=marcoDe(w),an=L.cols*L.px,al=L.rows*L.px,a=L.du+an/2,b=L.dy+al/2,s=(w.sale||0)+OBRA.sale;
 const datos=new Uint8Array(L.cols*L.rows*4),tex=new THREE.DataTexture(datos,L.cols,L.rows);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;
 const mk=new Uint8Array(L.cols*L.rows*4),Z=en.Z;for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)if(Z.mascara[(parte.f0+f)*Z.cols+parte.c0+c]){const i=((L.rows-1-f)*L.cols+c)*4;mk[i]=mk[i+1]=mk[i+2]=mk[i+3]=255;}
 const mascara=new THREE.DataTexture(mk,L.cols,L.rows);mascara.magFilter=mascara.minFilter=THREE.NearestFilter;mascara.needsUpdate=true;
 const geo=new THREE.PlaneGeometry(an,al),q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.T),new THREE.Vector3(...F.U),new THREE.Vector3(...F.N)));
 const pos=new THREE.Vector3(F.O[0]+F.T[0]*a+F.U[0]*b+F.N[0]*s,F.O[1]+F.T[1]*a+F.U[1]*b+F.N[1]*s,F.O[2]+F.T[2]*a+F.U[2]*b+F.N[2]*s);
 const malla=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:tex,transparent:true,alphaTest:.5,roughness:.9,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));malla.position.copy(pos);malla.quaternion.copy(q);malla.receiveShadow=true;malla.name='obra:'+w.numero;
 if(w.clase==='interior'){malla.material.emissive=new THREE.Color('#ffffff');malla.material.emissiveMap=tex;malla.material.emissiveIntensity=.45;}
 const rej=baldosaDe().clone();rej.repeat.set(L.cols,L.rows);rej.needsUpdate=true;
 const grilla=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:rej,alphaMap:mascara,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));grilla.position.copy(pos);grilla.quaternion.copy(q);grilla.renderOrder=3;grilla.name='obra-grilla';
 return {w,parte,L,F,datos,tex,mascara,rej,geo,malla,grilla};}
const idx=(l,c,f)=>(l.parte.f0+f)*en.Z.cols+l.parte.c0+c;
function texel(l,c,f){const k=en.g.d[idx(l,c,f)],i=((l.L.rows-1-f)*l.L.cols+c)*4,rgb=k?RGB[k]:null,d=l.datos;if(rgb){d[i]=rgb[0];d[i+1]=rgb[1];d[i+2]=rgb[2];d[i+3]=255;}else d[i]=d[i+1]=d[i+2]=d[i+3]=0;}
function refrescar(){if(!en)return;for(const l of en.laminas){for(let f=0;f<l.L.rows;f++)for(let c=0;c<l.L.cols;c++)texel(l,c,f);l.tex.needsUpdate=true;}contar();}
function contar(){if(!en||!obra.value)return;let n=0;const d=en.g.d;for(let i=0;i<d.length;i++)if(d[i])n++;obra.value.n=n;obra.value.deshacer=en.pila.length;obra.value.rehacer=en.futuro.length;}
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
 for(const p of E.Z.partes){const w=porN.get(p.numero);if(!w)continue;const l=laminaDe(w,p);en.laminas.push(l);en.porNumero.set(w.numero,l);en.ws.push(w);en.grupo.add(l.malla,l.grilla);}
 // (el píxel señalado: un cuadro blanco del grueso del pincel)
 en.cursor=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.7,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}));en.cursor.renderOrder=4;en.cursor.visible=false;en.grupo.add(en.cursor);
 est.group.add(en.grupo);X.recuadro?.setOcultas(new Set(en.ws.map(w=>w.numero)));
 obra.value={nombre:X.edificio.value?.nombre||'Tu obra',paredes:en.ws.length,n:0,grilla:true,estado:E.estado,deshacer:0,rehacer:0,titulo:E.titulo};refrescar();return true;}
// (lo que hay bajo el puntero: la pared, su lámina y el píxel —f de arriba abajo—, si se puede pintar)
const _ray=new THREE.Raycaster(),_ndc=new THREE.Vector2();
function bajo(e){if(!en)return null;const r=X.renderer.domElement.getBoundingClientRect();_ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);_ray.setFromCamera(_ndc,X.camera);
 const h=porRayo(en.ws,_ray.ray.origin,_ray.ray.direction,recorte,true);/* (true: lo que está delante tapa —no se pinta a través de una ventana—) */if(!h)return null;const P=pixelEn(h.w,h.u,h.y),l=en.porNumero.get(h.w.numero);if(!P||!l||!en.Z.mascara[idx(l,P.c,P.f)])return null;return {l,c:P.c,f:P.f,p:h.p};}
// (con un corte —la casa de muñecas—, lo que el corte quita no se pinta)
function recorte(w,t){const ps=X.renderer.clippingPlanes;if(!ps?.length)return true;const o=_ray.ray.origin,d=_ray.ray.direction,p=_v.set(o.x+d.x*t,o.y+d.y*t,o.z+d.z*t);return ps.every(pl=>pl.distanceToPoint(p)>=-.01);}
const _v=new THREE.Vector3();
function guardarPaso(){en.pila.push(en.g.d.slice());if(en.pila.length>OBRA.deshacer)en.pila.shift();en.futuro=[];}
function poner(l,c,f,k){if(c<0||f<0||c>=l.L.cols||f>=l.L.rows)return false;const i=idx(l,c,f);if(!en.Z.mascara[i]||en.g.d[i]===k)return false;en.g.d[i]=k;texel(l,c,f);return true;}
// (EL AEROSOL —2026-11-28, Miguel: sí a «pintar rápido superficies grandes»—: una nube redonda que deja píxeles sueltos, más en el centro y
// menos hacia el borde; al repasar se va cerrando. Son píxeles de la paleta como los del lápiz: el dibujo sigue siendo pixel art)
const radioAerosol=()=>OBRA.aerosol.radios[grosor.value]||Math.max(3,Math.round(grosor.value*1.4));/* (con el tamaño libre: proporcional) */
function rociar(l,c,f,k){const R=radioAerosol();let hubo=false;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const q=(dx*dx+dy*dy)/(R*R);if(q<=1&&Math.random()<OBRA.aerosol.carga*(1-q)&&poner(l,c+dx,f+dy,k))hubo=true;}return hubo;}
function pintar(e){const b=bajo(e);if(!b){trazo=null;return;}if(herramienta.value==='aerosol'){const a=trazo?.l===b.l?trazo:b,R=radioAerosol(),n=Math.ceil(Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f))/Math.max(1,R/2));let hubo=false;
  for(let i=0;i<=n;i++){const t=n?i/n:0;if(rociar(b.l,Math.round(a.c+(b.c-a.c)*t),Math.round(a.f+(b.f-a.f)*t),pincel.value))hubo=true;}trazo=b;if(hubo){b.l.tex.needsUpdate=true;en.sucio=true;}return;}
 const k=herramienta.value==='borrador'?0:pincel.value,a=trazo?.l===b.l?trazo:b,n=Math.max(Math.abs(b.c-a.c),Math.abs(b.f-a.f)),P=puntaDe(forma.value,grosor.value),paso=Math.max(1,Math.floor(grosor.value/4));let hubo=false;/* (con una punta grande no hace falta estamparla en cada píxel del trazo) */
 for(let i=0;i<=n;i+=paso){const t=n?Math.min(1,i/n):0,c=Math.round(a.c+(b.c-a.c)*t),f=Math.round(a.f+(b.f-a.f)*t);for(const [dx,dy] of P)if(poner(b.l,c+dx,f+dy,k))hubo=true;}
 if(n%paso){for(const [dx,dy] of P)if(poner(b.l,b.c+dx,b.f+dy,k))hubo=true;}
 trazo=b;if(hubo){b.l.tex.needsUpdate=true;en.sucio=true;}}
// (el balde: lo que toca del mismo color, dentro de esa pared)
function rellenar(b){const l=b.l,{cols,rows}=l.L,de=en.g.d[idx(l,b.c,b.f)],a=pincel.value;if(de===a)return;const pila=[[b.c,b.f]];
 while(pila.length){const [c,f]=pila.pop();if(c<0||f<0||c>=cols||f>=rows)continue;const i=idx(l,c,f);if(!en.Z.mascara[i]||en.g.d[i]!==de)continue;en.g.d[i]=a;texel(l,c,f);pila.push([c+1,f],[c-1,f],[c,f+1],[c,f-1]);}
 l.tex.needsUpdate=true;en.sucio=true;}
function senalar(b){const cu=en?.cursor;if(!cu)return;if(!b||herramienta.value==='mano'||herramienta.value==='figura'){cu.visible=false;return;}const l=b.l,G=herramienta.value==='aerosol'?2*radioAerosol()+1:herramienta.value==='lapiz'||herramienta.value==='borrador'?grosor.value:1,g0=-Math.floor((G-1)/2),px=l.L.px,u=l.L.du+(b.c+g0+G/2)*px,y=l.L.dy+(l.L.rows-(b.f+g0)-G/2)*px,s=(l.w.sale||0)+OBRA.sale+.005,F=l.F;
 cu.position.set(F.O[0]+F.T[0]*u+F.U[0]*y+F.N[0]*s,F.O[1]+F.T[1]*u+F.U[1]*y+F.N[1]*s,F.O[2]+F.T[2]*u+F.U[2]*y+F.N[2]*s);cu.quaternion.copy(l.malla.quaternion);cu.scale.set(G*px,G*px,1);{const m=cu.material,t=herramienta.value==='lapiz'||herramienta.value==='borrador'?siluetaDe(forma.value):null;if(m.alphaMap!==t){m.alphaMap=t;m.needsUpdate=true;}}cu.visible=true;}
function programarGuardado(){clearTimeout(reloj);reloj=setTimeout(guardar,OBRA.guarda);}
async function guardar(){clearTimeout(reloj);if(!en||!X.editor.value)return null;en.sucio=false;const r=await X.guardarEditor(en.g,obra.value?.titulo);if(obra.value)obra.value.estado=X.editor.value?.estado||obra.value.estado;return r;}
function deshacer(){if(!en?.pila.length)return;en.futuro.push(en.g.d.slice());en.g.d.set(en.pila.pop());refrescar();programarGuardado();}
function rehacer(){if(!en?.futuro.length)return;en.pila.push(en.g.d.slice());en.g.d.set(en.futuro.pop());refrescar();programarGuardado();}
function borrarTodo(){if(!en)return;guardarPaso();en.g.d.fill(0);refrescar();programarGuardado();}
// (los colores del mural: agregar —o elegir, si ya está—, cambiar el de un lugar, quitar uno que nadie use)
function ponerPaleta(p){paleta.value=p;RGB=aRGB(p);if(X.editor.value)X.editor.value.pal=p;X.guardarMiPaleta?.(p);refrescar();programarGuardado();}
function agregarColor(hex){hex=String(hex||'').toLowerCase();if(!/^#[0-9a-f]{6}$/.test(hex))return {ok:false,razon:'Ese color no es válido (#rrggbb).'};const i=paleta.value.indexOf(hex);
 if(i>0){pincel.value=i;return {ok:true,i,ya:true};}if(paleta.value.length>=PALETA_MAX)return {ok:false,razon:`La paleta ya tiene ${PALETA_MAX-1} colores: cambia o quita uno.`,lleno:true};
 ponerPaleta([...paleta.value,hex]);pincel.value=paleta.value.length-1;if(herramienta.value!=='balde'&&herramienta.value!=='aerosol')herramienta.value='lapiz';return {ok:true,i:pincel.value};}
function cambiarColor(i,hex){hex=String(hex||'').toLowerCase();if(!(i>0&&i<paleta.value.length)||!/^#[0-9a-f]{6}$/.test(hex))return {ok:false};const p=paleta.value.slice();p[i]=hex;ponerPaleta(p);return {ok:true};}
function quitarColor(i){if(!en||!(i>0&&i<paleta.value.length)||paleta.value.length<=2)return {ok:false};const d=en.g.d;for(let k=0;k<d.length;k++)if(d[k]===i)return {ok:false,razon:'Ese color está pintado en el mural: bórralo primero o cámbialo por otro.'};
 for(let k=0;k<d.length;k++)if(d[k]>i)d[k]--;/* (los de después se corren uno) */en.pila=[];en.futuro=[];/* (deshacer traería números de la paleta vieja) */const p=paleta.value.filter((_,k)=>k!==i);if(pincel.value>=i)pincel.value=Math.max(1,pincel.value-1);ponerPaleta(p);return {ok:true};}
const usado=i=>{if(!en)return false;const d=en.g.d;for(let k=0;k<d.length;k++)if(d[k]===i)return true;return false;};
function verGrilla(v=!obra.value.grilla){if(!en)return;obra.value.grilla=v;for(const l of en.laminas)l.grilla.visible=v;}
// (cerrar: se llevan las láminas, vuelve lo proyectado y se sale del estudio a caminar)
function cerrar(){if(!en)return;clearTimeout(reloj);figura=null;arrFig=null;if(fig.grupo){fig.grupo.parent?.remove(fig.grupo);fig.malla.geometry.dispose();fig.malla.material.dispose();fig.tex?.dispose();fig.borde.geometry.dispose();fig.borde.material.dispose();for(const m of fig.esq){m.geometry.dispose();m.material.dispose();}fig.grupo=fig.malla=fig.tex=fig.borde=null;fig.esq=[];fig.clave='';}const E=en;en=null;pintando=false;trazo=null;E.grupo.parent?.remove(E.grupo);for(const l of E.laminas){l.tex.dispose();l.mascara.dispose();l.rej.dispose();l.geo.dispose();l.malla.material.dispose();l.grilla.material.dispose();}E.cursor.geometry.dispose();E.cursor.material.dispose();
 X.recuadro?.setOcultas(null);obra.value=null;X.correrVista?.();X.renderer.domElement.style.cursor='';X.setPintando(false);if(X.edificio.value)X.salirEdificio();}
async function listo(){if(!en)return;aplicarFigura();const g=en.g,t=obra.value?.titulo;clearTimeout(reloj);await X.salirEditor(g,t);cerrar();}
async function publicar(){if(!en)return;aplicarFigura();clearTimeout(reloj);await X.publicarEditor(en.g,obra.value?.titulo);if(!X.editor.value)cerrar();else if(obra.value)obra.value.estado=X.editor.value.estado;}
// LAS FIGURAS QUE SE MUEVEN (2026-12-10, Miguel: «que se puedan mover y redimensionar las figuras sobre la pared»): con la herramienta
// Figura, arrastrar sobre una pared dibuja una figura —la de forma: cuadrado, círculo, triángulo— que todavía NO es pintura: se ve encima,
// con su borde y sus cuatro esquinas. Arrastrarla por dentro la mueve; por una esquina, la agranda o la achica (con Mayús, sin deformarla);
// un clic sin arrastrar pone una del tamaño de la punta. Enter —o «Aplicar», o un clic fuera de ella— la pinta con el color elegido, sólo
// donde se puede pintar; Esc la descarta. Cambiar el color o la figura se ve en ella. Se queda en su pared (la puede pasar por el borde).
let figura=null,arrFig=null;const fig={grupo:null,malla:null,tex:null,borde:null,esq:[],clave:''};
function mascaraFigura(fo,w,h){const m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=(x+.5)/w*2-1,v=(y+.5)/h*2-1;m[y*w+x]=fo==='circulo'?(u*u+v*v<=1?1:0):fo==='triangulo'?(Math.abs(u)<=(v+1)/2?1:0):1;}return m;}
// (de un punto de la pantalla al píxel —con decimales y sin límites— de la lámina l: el rayo contra su plano)
const _pl=new THREE.Vector3();
function enLamina(e,l){const r=X.renderer.domElement.getBoundingClientRect();_ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);_ray.setFromCamera(_ndc,X.camera);const F=l.F,o=_ray.ray.origin,d=_ray.ray.direction;
 const den=d.x*F.N[0]+d.y*F.N[1]+d.z*F.N[2];if(Math.abs(den)<1e-6)return null;const t=((F.O[0]-o.x)*F.N[0]+(F.O[1]-o.y)*F.N[1]+(F.O[2]-o.z)*F.N[2])/den;if(t<0)return null;
 _pl.set(o.x+d.x*t-F.O[0],o.y+d.y*t-F.O[1],o.z+d.z*t-F.O[2]);const u=_pl.x*F.T[0]+_pl.y*F.T[1]+_pl.z*F.T[2],y=_pl.x*F.U[0]+_pl.y*F.U[1]+_pl.z*F.U[2],L=l.L;return {c:(u-L.du)/L.px,f:L.rows-(y-L.dy)/L.px};}
// (dónde cae en el mundo el píxel —con decimales— c, f de la lámina l)
function mundoDe(l,c,f,s=(l.w.sale||0)+OBRA.sale+.006){const L=l.L,F=l.F,u=L.du+c*L.px,y=L.dy+(L.rows-f)*L.px;return new THREE.Vector3(F.O[0]+F.T[0]*u+F.U[0]*y+F.N[0]*s,F.O[1]+F.T[1]*u+F.U[1]*y+F.N[1]*s,F.O[2]+F.T[2]*u+F.U[2]*y+F.N[2]*s);}
const tamEsq=()=>figura?Math.max(1.5,Math.min(figura.w,figura.h)*.18):1;
const esquinasDe=F=>[[F.c0,F.f0],[F.c0+F.w,F.f0],[F.c0+F.w,F.f0+F.h],[F.c0,F.f0+F.h]];
function esquinaEn(q){if(!figura||!q)return -1;const t=tamEsq();return esquinasDe(figura).findIndex(([c,f])=>Math.abs(q.c-c)<=t&&Math.abs(q.f-f)<=t);}
const dentroDe=q=>!!figura&&!!q&&q.c>=figura.c0&&q.c<=figura.c0+figura.w&&q.f>=figura.f0&&q.f<=figura.f0+figura.h;
// (lo que se ve: la figura en pixel art —medio transparente donde no se puede pintar—, su borde y sus esquinas)
function dibujarFigura(){if(!en)return;if(!figura){if(fig.grupo)fig.grupo.visible=false;if(obra.value)obra.value.figura=null;return;}
 if(!fig.grupo){fig.grupo=new THREE.Group();fig.grupo.name='obra-figura';fig.malla=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-7,polygonOffsetUnits:-7}));fig.malla.renderOrder=5;
  fig.borde=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.5,-.5,0),new THREE.Vector3(.5,-.5,0),new THREE.Vector3(.5,.5,0),new THREE.Vector3(-.5,.5,0)]),new THREE.LineBasicMaterial({color:'#2ee88a',depthTest:false,transparent:true}));fig.borde.renderOrder=6;
  for(let k=0;k<4;k++){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:'#ffffff',depthTest:false,transparent:true}));m.renderOrder=7;fig.esq.push(m);}
  fig.grupo.add(fig.malla,fig.borde,...fig.esq);en.grupo.add(fig.grupo);}
 fig.grupo.visible=true;const F=figura,l=F.l,px=l.L.px,col=RGB[pincel.value]||[255,255,255],clave=[F.w,F.h,forma.value,col.join(','),F.c0,F.f0,l.w.numero].join('|');
 if(clave!==fig.clave){fig.clave=clave;const m=mascaraFigura(forma.value,F.w,F.h),d=new Uint8Array(F.w*F.h*4);
  for(let y=0;y<F.h;y++)for(let x=0;x<F.w;x++){if(!m[y*F.w+x])continue;const c=F.c0+x,f=F.f0+y,ok=c>=0&&f>=0&&c<l.L.cols&&f<l.L.rows&&en.Z.mascara[idx(l,c,f)],i=((F.h-1-y)*F.w+x)*4;d[i]=col[0];d[i+1]=col[1];d[i+2]=col[2];d[i+3]=ok?235:70;}
  fig.tex?.dispose();fig.tex=new THREE.DataTexture(d,F.w,F.h);fig.tex.magFilter=fig.tex.minFilter=THREE.NearestFilter;fig.tex.colorSpace=THREE.SRGBColorSpace;fig.tex.needsUpdate=true;fig.malla.material.map=fig.tex;fig.malla.material.needsUpdate=true;}
 const q=l.malla.quaternion,cen=mundoDe(l,F.c0+F.w/2,F.f0+F.h/2);for(const o of [fig.malla,fig.borde]){o.position.copy(cen);o.quaternion.copy(q);o.scale.set(F.w*px,F.h*px,1);}
 const t=tamEsq();esquinasDe(F).forEach(([c,f],k)=>{const m=fig.esq[k];m.position.copy(mundoDe(l,c,f,(l.w.sale||0)+OBRA.sale+.008));m.quaternion.copy(q);m.scale.set(t*px,t*px,1);});
 if(obra.value)obra.value.figura={w:F.w,h:F.h};}
function aplicarFigura(){if(!en||!figura)return false;const F=figura,l=F.l,m=mascaraFigura(forma.value,F.w,F.h);guardarPaso();let n=0;
 for(let y=0;y<F.h;y++)for(let x=0;x<F.w;x++)if(m[y*F.w+x]&&poner(l,F.c0+x,F.f0+y,pincel.value))n++;l.tex.needsUpdate=true;figura=null;arrFig=null;dibujarFigura();contar();if(n){en.sucio=true;programarGuardado();}return n;}
function cancelarFigura(){if(!figura)return false;figura=null;arrFig=null;dibujarFigura();return true;}
// (arrastrar: crear —de donde se apretó a donde está—, mover o tirar de una esquina —la de enfrente queda quieta—)
function arrastrarFigura(e){const q=enLamina(e,figura.l);if(!q)return;const A=arrFig,cuad=e.shiftKey;
 if(A.modo==='mover'){figura.c0=A.de.c0+Math.round(q.c-A.q0.c);figura.f0=A.de.f0+Math.round(q.f-A.q0.f);}
 else{let c1,f1,c2,f2;if(A.modo==='crear'){c1=A.q0.c;f1=A.q0.f;}else{const [oc,of]=esquinasDe(A.de)[(A.k+2)%4];c1=oc;f1=of;}c2=q.c;f2=q.f;
  let w=Math.max(1,Math.round(Math.abs(c2-c1))),h=Math.max(1,Math.round(Math.abs(f2-f1)));if(cuad)w=h=Math.max(w,h);
  figura.c0=Math.round(c2>=c1?c1:c1-w);figura.f0=Math.round(f2>=f1?f1:f1-h);figura.w=w;figura.h=h;if(A.modo==='crear'&&(w>1||h>1))A.movio=true;}
 dibujarFigura();}
watch(herramienta,(v,a)=>{if(a==='figura'&&v!=='figura'&&figura)aplicarFigura();});/* (al cambiar de herramienta, la figura que quedaba se pinta) */
watch([pincel,forma,paleta],()=>{if(figura)dibujarFigura();});
// EL PUNTERO, LA RUEDA Y LAS TECLAS, para la vista: cada uno dice si la obra se hizo cargo.
const activa=()=>!!en;
// (EL GOTERO DEL MUNDO —2026-11-28, Miguel: sí a «tomar el color de cualquier cosa de la ciudad»—: sobre un píxel pintado, su color; sobre
// cualquier otra cosa —la pared sin pintar, una puerta, el techo, el pasto—, el color que SE VE en ese punto de la pantalla, llevado al más
// parecido de la paleta —que desde hoy trae las paredes, la madera, los marcos y los techos de la ciudad—. Se dibuja un cuadro sin el
// cursor ni la cuadrícula y se lee el píxel)

function colorVisto(e){const cv=X.renderer.domElement,r=cv.getBoundingClientRect(),gl=X.renderer.getContext(),x=Math.round((e.clientX-r.left)/r.width*gl.drawingBufferWidth),y=Math.round((1-(e.clientY-r.top)/r.height)*gl.drawingBufferHeight);
 const cu=en.cursor.visible,gr=en.laminas.map(l=>l.grilla.visible);en.cursor.visible=false;for(const l of en.laminas)l.grilla.visible=false;X.dibujar?.();const px=new Uint8Array(4);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(Math.max(0,Math.min(gl.drawingBufferWidth-1,x)),Math.max(0,Math.min(gl.drawingBufferHeight-1,y)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
 en.cursor.visible=cu;en.laminas.forEach((l,i)=>l.grilla.visible=gr[i]);X.dibujar?.();return '#'+[px[0],px[1],px[2]].map(v=>v.toString(16).padStart(2,'0')).join('');}
// (con la paleta propia —2026-12-10—: el color visto entra a la paleta si cabe; si no, el más parecido)
function gotear(e,b){const k=b?en.g.d[idx(b.l,b.c,b.f)]:0;if(k){pincel.value=k;herramienta.value='lapiz';return {k,visto:null};}
 const visto=colorVisto(e),a=agregarColor(visto);if(a.ok){herramienta.value='lapiz';return {k:a.i,visto,agregado:!a.ya};}
 const V=lab(visto);let mejor=1,md=1e9;for(let i=1;i<paleta.value.length;i++){const q=lab(paleta.value[i]),d=Math.hypot(q[0]-V[0],q[1]-V[1],q[2]-V[2]);if(d<md){md=d;mejor=i;}}pincel.value=mejor;herramienta.value='lapiz';return {k:mejor,visto};}
const alBajar=e=>{if(!activa()||e.button!==0||herramienta.value==='mano')return false;
 if(herramienta.value==='figura'){if(figura){const q=enLamina(e,figura.l),k=esquinaEn(q);if(k>=0){arrFig={modo:'esquina',k,de:{...figura},q0:q};return true;}if(dentroDe(q)){arrFig={modo:'mover',de:{...figura},q0:q};return true;}aplicarFigura();return true;}
  const b=bajo(e);if(!b)return false;figura={l:b.l,c0:b.c,f0:b.f,w:1,h:1};arrFig={modo:'crear',q0:{c:b.c,f:b.f},movio:false};dibujarFigura();return true;}if(herramienta.value==='gotero'){if(e.target!==X.renderer?.domElement)return false;gotear(e,bajo(e));return true;}const b=bajo(e);if(!b)return false;
 guardarPaso();if(herramienta.value==='balde'){rellenar(b);contar();programarGuardado();return true;}
 pintando=true;trazo=null;pintar(e);return true;};
// alMover(e, arrastrando): pintando, pinta; sin arrastrar, señala el píxel y pone el cursor (true: la vista no hace nada más); arrastrando, gira la vista
const alMover=(e,arrastrando)=>{if(!activa())return false;if(pintando){pintar(e);senalar(bajo(e));return true;}
 if(arrFig&&figura){arrastrarFigura(e);return true;}
 if(herramienta.value==='figura'&&!arrastrando&&e.target===X.renderer?.domElement){en.cursor.visible=false;const q=figura?enLamina(e,figura.l):null,k=esquinaEn(q);X.renderer.domElement.style.cursor=k>=0?(k%2?'nesw-resize':'nwse-resize'):dentroDe(q)?'move':bajo(e)?'crosshair':'grab';return true;}if(arrastrando){en.cursor.visible=false;return false;}
 if(e.target!==X.renderer?.domElement){en.cursor.visible=false;return true;}const b=bajo(e);senalar(b);X.renderer.domElement.style.cursor=herramienta.value==='mano'||!b?'grab':'crosshair';return true;};
const alSoltar=e=>{if(!en)return false;if(arrFig){if(arrFig.modo==='crear'&&!arrFig.movio&&figura){const n=Math.max(4,grosor.value);figura.c0-=Math.floor(n/2);figura.f0-=Math.floor(n/2);figura.w=figura.h=n;dibujarFigura();}/* (un clic: del tamaño de la punta) */arrFig=null;return true;}if(pintando){pintar(e);pintando=false;trazo=null;contar();programarGuardado();}return true;};
// (la rueda: acerca hacia lo que hay bajo el ratón; al alejar, la órbita vuelve a su centro)
const rueda=e=>{if(!activa())return false;const o=X.orbita;if(!o)return false;e.preventDefault();
 if(e.altKey){grosor.value=tamanoEn(grosor.value*(e.deltaY<0?1.15:1/1.15)+(e.deltaY<0?.5:-.5));senalar(bajo(e));return true;}/* (Alt + rueda: el tamaño de la punta, ahí sobre la pared) */const entra=e.deltaY<0,k=OBRA.haciaRaton;
 if(entra){const b=bajo(e);if(b){o.cx+=(b.p.x-o.cx)*k;o.cy+=(b.p.y-o.cy)*k;o.cz+=(b.p.z-o.cz)*k;}o.dist=Math.max(OBRA.minDist,o.dist/1.15);}
 else{o.dist=Math.min(X.ORBITA.max,en.dist0*OBRA.lejos,o.dist*1.15);const q=o.dist>=en.dist0?1:k;o.cx+=(en.centro.x-o.cx)*q;o.cy+=(en.centro.y-o.cy)*q;o.cz+=(en.centro.z-o.cz)*q;}
 return true;};
const TECLAS={KeyB:'lapiz',KeyE:'borrador',KeyR:'aerosol',KeyG:'balde',KeyI:'gotero',KeyH:'mano',KeyF:'figura'};
const alTecla=e=>{if(!en)return false;if(e.type!=='keydown')return true;if(e.target.closest?.('input,textarea'))return true;
 if(figura&&(e.code==='Enter'||e.code==='NumpadEnter'))aplicarFigura();else if(figura&&(e.code==='Escape'||e.code==='Delete'||e.code==='Backspace'))cancelarFigura();/* (la figura pendiente primero) */
 else if(e.code==='Escape')listo();else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();e.shiftKey?rehacer():deshacer();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();rehacer();}
 else if(e.key==='['||e.key===']'){grosor.value=tamanoEn(grosor.value*(e.key===']'?1.25:.8)+(e.key===']'?.5:-.5));}
 else if(TECLAS[e.code]&&!e.ctrlKey&&!e.metaKey)herramienta.value=TECLAS[e.code];else if(e.key==='#')verGrilla();return true;};
 return {aplicarFigura,cancelarFigura,get figura(){return figura&&{numero:figura.l.w.numero,c0:figura.c0,f0:figura.f0,w:figura.w,h:figura.h};},
  // (para las pruebas: dónde cae en la pantalla una esquina de la figura —k 0…3, desde arriba a la izquierda— o su centro —k -1—)
  pantallaFigura(k=-1){if(!figura)return null;const F=figura,[c,f]=k<0?[F.c0+F.w/2,F.f0+F.h/2]:esquinasDe(F)[k],v=mundoDe(F.l,c,f).project(X.camera),r=X.renderer.domElement.getBoundingClientRect();return [(v.x+1)/2*r.width,(1-v.y)/2*r.height];},
  OBRA_TAMANO:OBRA.tamano.max,obra,paleta,agregarColor,cambiarColor,quitarColor,usado,PALETA_MAX,forma,puntaDe,pincel,grosor,herramienta,abrir,cerrar,listo,publicar,guardar,deshacer,rehacer,borrarTodo,verGrilla,alBajar,alMover,alSoltar,rueda,alTecla,get activa(){return activa();},get en(){return en;},bajo,gotear,
  // (para las pruebas: pintar un píxel de una pared por su número —c, f de su grilla, f de arriba abajo—)
  pintarEn(numero,c,f,k){const l=en?.porNumero.get(numero);if(!l)return false;const r=poner(l,c,f,k);if(r){l.tex.needsUpdate=true;}return r;}};}
