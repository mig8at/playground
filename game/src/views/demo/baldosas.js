// LAS BALDOSAS EN EL JUEGO (2026-12-08, Miguel: «mide lo de las baldosas a ver cómo anda» —el molde de la ciudad partido en cuadros; cada
// uno pide sólo lo que ve—). Con ?baldosas=1 (un prototipo, como ?pieles=1; la pintura de siempre sigue igual), con el índice de
// servidor/pieles.mjs escribirBaldosas:
//  · UN ATLAS de tamaño fijo en la tarjeta (BALDOSAS_J.atlas px de lado: lugares de lado + 2 × margen), como el de los cubos de los jugadores
//    (views/demo/presencia.js): la memoria NO crece con la ciudad; cada baldosa que llega se copia en un lugar libre —o en el de la que hace
//    más que no se usa—;
//  · cada BALDOSAS_J.cada s, qué paredes se ven: las de un edificio que la oclusión del juego ve (oclusion.lotesVisibles —views/demo/oculto.js—),
//    que miran hacia la cámara y caen en su campo de visión; con el detalle de su distancia (×1 a menos de `cerca` m, ×4 hasta `medio`, ×16
//    más lejos), de la más cercana a la más lejana;
//  · mientras no llegan todas las baldosas de ese detalle, se dibuja el más grueso que esté completo (la ×16 se pide primero: una sola por
//    pared) —como un mapa que primero muestra la imagen borrosa—;
//  · todas van en UNA malla con instancias: un rectángulo por baldosa, pegado a su pared, que lee su lugar del atlas.
//  · LO PINTADO DE VERDAD (2026-12-08, Miguel: «sí, conectarlo»): las baldosas salen de lo guardado (servidor/pieles.mjs preparar y
//    alPintar: guardar una pared rehace las de su pieza y las avisa). Con ?baldosas=1 lo pintado se ve por las baldosas y la pintura de
//    siempre (lib/grafitis3d.js) se esconde; al editar es al revés —el editor sigue igual, sobre la de siempre—.
//  · LOS AVISOS (2026-12-08, Miguel: «se guardan en memoria las baldosas pero sin el contenido, sólo el número, y cuando camine o gire se le
//    pide al servidor lo que quedó desactualizado»): con la conexión de la presencia lista, se dice {baldosasDesde: marca del índice}; cada
//    aviso trae [pieza-f-i-j, versión] (servidor/pieles.mjs crearBaldosasVivas) y SÓLO se anota la versión nueva. Se pide cuando esa pieza
//    se ve, como cualquier otra; mientras no llega, se sigue dibujando la versión vieja (w.viejas), sin caer al detalle grueso. {todo}: se
//    vuelve a traer el índice.
// Sin versiones achicadas del atlas (rehacerlas con cada baldosa cuesta): de lejos, lo hace el detalle ×4 y ×16.
import * as THREE from 'three';
import {marcoDe} from '../../engine/grafiti.js';

export const BALDOSAS_J={atlas:4096,margen:2,cerca:45,medio:150,finoDespues:30,cada:.25,aLaVez:6,porCuadro:6,capacidad:4000,delante:.014,acostada:.027};

export function crearBaldosas(X){
 const activa=typeof location!=='undefined'&&new URLSearchParams(location.search).get('baldosas')==='1';
 const E={activa,avisos:0,cambiadas:0,bytesAvisos:0,marca:0,paredes:0,lugares:0,pedidas:0,listas:0,bytes:0,errores:0,soltadas:0,dibujadas:0,visibles:0,t0:0,tIndice:null,tPrimera:null,asentado:null,quieren:0,faltan:0};
 let anunciada=false,estabaViva=false,antesEd=null,antesG=null;const porNum=new Map();
 let mundo=null,I=null,ws=[],rt=null,malla=null,aSlot=null,reloj=0,lado=128,S=BALDOSAS_J.atlas,porFila=0;
 const lugares=new Map()/* clave → {k: lugar, uso} */,libres=[],pidiendo=new Set(),listasParaSubir=[];let enCurso=0,cola=[];
 const _fr=new THREE.Frustum(),_m=new THREE.Matrix4(),_esf=new THREE.Sphere(),_v=new THREE.Vector3();
 function limpiar(){malla?.parent?.remove(malla);malla?.geometry.dispose();malla?.material.dispose();rt?.dispose();malla=rt=null;ws=[];I=null;lugares.clear();libres.length=0;pidiendo.clear();listasParaSubir.length=0;cola=[];}
 // (el atlas y la malla)
 function armar(W){const R=X.renderer;lado=I.lado;const L=lado+2*BALDOSAS_J.margen;porFila=Math.floor(S/L);E.lugares=porFila*porFila;for(let k=E.lugares-1;k>=0;k--)libres.push(k);
  rt=new THREE.WebGLRenderTarget(S,S,{depthBuffer:false,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.NearestFilter,colorSpace:THREE.SRGBColorSpace});R.initRenderTarget(rt);
  {const antes=R.getRenderTarget(),c=new THREE.Color(),a=R.getClearAlpha();R.getClearColor(c);R.setRenderTarget(rt);R.setClearColor(0x000000,0);R.clear(true,false,false);R.setRenderTarget(antes);R.setClearColor(c,a);}
  const geo=new THREE.PlaneGeometry(1,1);geo.translate(.5,.5,0);aSlot=new THREE.InstancedBufferAttribute(new Float32Array(BALDOSAS_J.capacidad*4),4);geo.setAttribute('aSlot',aSlot);
  const mat=new THREE.MeshStandardMaterial({map:rt.texture,transparent:true,alphaTest:.5,roughness:.95});
  // (LAS UNIONES —2026-12-08, Miguel: «sí, las uniones»—: en el borde de una baldosa, la textura leía el margen transparente de su lugar —de
  // cerca, el texel de al lado; de lejos, la mezcla con él— y alphaTest lo botaba: una línea fina en cada unión. Se lee siempre medio texel
  // adentro de su propio lugar: el borde repite su último píxel)
  const medio=(.5/S).toFixed(8);
  mat.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aSlot;\nvarying vec4 vSlot;').replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=aSlot.xy+vec2(uv.x,1.0-uv.y)*aSlot.zw;vSlot=aSlot;');
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vSlot;').replace('#include <map_fragment>',`diffuseColor*=texture2D(map,clamp(vMapUv,vSlot.xy+${medio},vSlot.xy+vSlot.zw-${medio}));`);};mat.customProgramCacheKey=()=>'baldosas-atlas-2';
  malla=new THREE.InstancedMesh(geo,mat,BALDOSAS_J.capacidad);malla.name='grafiti-baldosas';/* (grafiti…: el color plano no le quita la textura) */malla.count=0;malla.frustumCulled=false;malla.receiveShadow=true;malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);malla.userData.capa='edificios:grafitis';W.group.add(malla);}
 // (cada pieza del índice —una fachada entera de un edificio, o una pared de una casa: servidor/pieles.mjs escribirBaldosas—, con lo que hace
 // falta para ubicarla: el marco de su muro —viene en el índice: no se calcula pared por pared—, dónde empieza su lienzo, su centro y su radio)
 function paredes(){ws=[];const px=I.px;for(const [id,e] of Object.entries(I.piezas||{})){const m=e.muro;if(!m?.c||!m?.n)continue;
   const M={c:m.c,n:m.n,y0:m.y0||0,ancho:m.ancho,alto:m.alto,plano:m.plano},F=marcoDe(M),off=m.plano==='h'?BALDOSAS_J.acostada:(m.sale||0)+BALDOSAS_J.delante,cu=e.u0+e.cols*px/2,cv=e.vb+e.rows*px/2,b={};
   for(const f of I.niveles){const vs=String(e.b[f]||'').split(','),rc=Math.ceil(e.cols/f);b[f]={vs,ni:Math.ceil(rc/lado),nj:Math.ceil(Math.ceil(e.rows/f)/lado)};}
   ws.push({num:id,viejas:new Map(),ext:e.ext||I.ext||'png',lote:/^\d+$/.test(e.lote)?+e.lote:null,L:{cols:e.cols,rows:e.rows,px,du:e.u0,dy:e.vb},F,off,b,c:new THREE.Vector3(F.O[0]+F.T[0]*cu+F.U[0]*cv,F.O[1]+F.T[1]*cu+F.U[1]*cv,F.O[2]+F.T[2]*cu+F.U[2]*cv),N:new THREE.Vector3(...F.N),r:Math.hypot(e.cols,e.rows)*px/2});}
  for(const w of ws)porNum.set(w.num,w);E.paredes=ws.length;}
 const claveV=(w,v)=>v.includes('.')?v:`${v}.${w.ext}`;/* (una versión con «.»: otro formato que el de su pieza —repintada en el servidor—) */
 const clave=(w,f,i,j)=>`${w.num}-${f}-${i}-${j}.${claveV(w,w.b[f].vs[j*w.b[f].ni+i])}`;/* (con la extensión de su pieza: cada obra va en su formato —servidor/pieles.mjs escribirBaldosasColor—) */
 // (las baldosas de una pared en un detalle: [{i, j, clave}] —sin las vacías—)
 const deNivel=(w,f)=>{const B=w.b[f],out=[];for(let j=0;j<B.nj;j++)for(let i=0;i<B.ni;i++)if(B.vs[j*B.ni+i])out.push({i,j,f,k:clave(w,f,i,j),vieja:w.viejas.get(f+':'+(j*B.ni+i))});return out;};
 // (una baldosa se puede dibujar si llegó su versión, o mientras tanto la vieja —'' : antes no había nada, no espera—; la clave que se dibuja)
 const lista=t=>lugares.has(t.k)||(t.vieja!==undefined&&(t.vieja===''||lugares.has(t.vieja)));
 const queDibujo=(w,t)=>{if(lugares.has(t.k)){if(t.vieja!==undefined)w.viejas.delete(t.f+':'+(t.j*w.b[t.f].ni+t.i));return t.k;}return t.vieja||null;};
 // (pedir: a la cola, por prioridad —menor primero—)
 const quiere=(k,p)=>{if(lugares.has(k)||pidiendo.has(k))return;cola.push({k,p});};
 async function traer(k,W){pidiendo.add(k);enCurso++;E.pedidas++;try{const r=await fetch(`/pieles/${X.seed.value}-${X.team.value}/b/${k}`);if(!r.ok)throw Error(r.status);const b=await r.blob();
   const bmp=await createImageBitmap(b,{premultiplyAlpha:'none',colorSpaceConversion:'none'});if(X.world!==W){bmp.close?.();return;}E.bytes+=b.size;listasParaSubir.push({k,bmp});E.tPrimera??=performance.now()-E.t0;}
  catch{E.errores++;}finally{enCurso--;pidiendo.delete(k);}}
 // (subir al atlas: un lugar libre, o el de la que hace más que no se usa —y que no se está dibujando—)
 const _p=new THREE.Vector2();
 function subir(k,bmp,usadas){let lg=libres.pop();if(lg==null){let viejo=null;for(const [kk,v] of lugares)if(!usadas.has(kk)&&(!viejo||v.uso<viejo[1].uso))viejo=[kk,v];if(!viejo){bmp.close?.();return;}lugares.delete(viejo[0]);lg=viejo[1].k;E.soltadas++;}
  const L=lado+2*BALDOSAS_J.margen,x=(lg%porFila)*L+BALDOSAS_J.margen,y=Math.floor(lg/porFila)*L+BALDOSAS_J.margen,t=new THREE.Texture(bmp);t.flipY=false;
  const bw=bmp.width,bh=bmp.height;/* (antes de cerrarla: una imagen cerrada mide 0) */X.renderer.copyTextureToTexture(t,rt.texture,null,_p.set(x,y));bmp.close?.();lugares.set(k,{k:lg,x,y,w:bw,h:bh,uso:performance.now()});E.listas++;}
 let usadas=new Set();
 // (cada BALDOSAS_J.cada s: qué se ve, qué se dibuja, qué se pide)
 function elegir(){const cam=X.camera,p=cam.position,lotes=X.oclusion?.lotesVisibles instanceof Set?X.oclusion.lotesVisibles:null,ahora=performance.now();cam.updateMatrixWorld();_fr.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const vis=[];for(const w of ws){if(w.lote!=null&&lotes&&!lotes.has(w.lote))continue;_v.subVectors(p,w.c);if(_v.dot(w.N)<=0)continue;_esf.set(w.c,w.r);if(!_fr.intersectsSphere(_esf))continue;vis.push([_v.length(),w]);}
  vis.sort((a,b)=>a[0]-b[0]);E.visibles=vis.length;cola=[];const dibujo=[];usadas=new Set();let quieren=0,faltan=0,faltanCerca=0,sinNada=0;
  const esc=(I.px||.05)/.05;/* (los cortes, según la densidad: con píxeles de la mitad, el detalle completo hasta la mitad de lejos —donde un píxel sigue siendo ~1 de pantalla—) */
  // (EL DETALLE DE CADA DISTANCIA —2026-12-10, con el píxel de 1 cm—: cada nivel sirve mientras su texel —f píxeles— no pase de uno de
  // pantalla, que es lo que daba cerca para el de 5 cm: el nivel f, hasta cerca × f × esc m. Antes los cortes eran fijos —×1, ×4 y ×16—:
  // a 1 cm, entre 30 y 45 m se veía más grueso que con el píxel de 5 cm. El más grueso, de ahí en adelante)
  const G=I.niveles.at(-1),nivelDe=d=>I.niveles.find(x=>x===G||d<BALDOSAS_J.cerca*x*esc);
  for(const [d,w] of vis){const f=nivelDe(d),niveles=I.niveles.filter(x=>x>=f);/* (de la que toca a la más gruesa) */
   for(const x of new Set([G,f]))for(const t of deNivel(w,x))quiere(t.k,d+(x===G?0:BALDOSAS_J.finoDespues));/* (LO CERCANO PRIMERO —2026-12-08, Miguel: «sí, priorizar»—: por la distancia, y el detalle fino como si estuviera finoDespues m más lejos que su gruesa. Antes iban TODAS las gruesas de la vista y después las finas: desde una loma, lo de al lado esperaba a 500 baldosas de media ciudad) */
   const quer=deNivel(w,f);quieren+=quer.length;const fl=quer.filter(t=>!lugares.has(t.k)).length;faltan+=fl;if(f===1)faltanCerca+=fl;
   let algo=!deNivel(w,G).length;/* (sin baldosas: nada que esperar) */
   for(const x of niveles){const ts=deNivel(w,x);if(ts.length&&ts.every(lista)){algo=true;for(const t of ts){const k=queDibujo(w,t);if(!k)continue;dibujo.push([w,t,k]);usadas.add(k);lugares.get(k).uso=ahora;}break;}}if(!algo)sinNada++;}
  E.quieren=quieren;E.faltan=faltan;cola.sort((a,b)=>a.p-b.p);
  // (la malla: un rectángulo por baldosa)
  let n=0;const B=new THREE.Matrix4();
  for(const [w,t,k] of dibujo){if(n>=BALDOSAS_J.capacidad)break;const L=w.L,f=t.f,c0=t.i*lado*f,c1=Math.min(L.cols,(t.i+1)*lado*f),r0=t.j*lado*f,r1=Math.min(L.rows,(t.j+1)*lado*f),F=w.F;
   const u=L.du+c0*L.px,v=L.dy+(L.rows-r1)*L.px,ww=(c1-c0)*L.px,hh=(r1-r0)*L.px;
   B.set(F.T[0]*ww,F.U[0]*hh,F.N[0],F.O[0]+F.T[0]*u+F.U[0]*v+F.N[0]*w.off, F.T[1]*ww,F.U[1]*hh,F.N[1],F.O[1]+F.T[1]*u+F.U[1]*v+F.N[1]*w.off, F.T[2]*ww,F.U[2]*hh,F.N[2],F.O[2]+F.T[2]*u+F.U[2]*v+F.N[2]*w.off, 0,0,0,1);
   malla.setMatrixAt(n,B);const g=lugares.get(k);aSlot.setXYZW(n,g.x/S,g.y/S,g.w/S,g.h/S);n++;}
  malla.count=n;malla.instanceMatrix.needsUpdate=true;aSlot.needsUpdate=true;E.dibujadas=n;
  if(!faltan&&!enCurso&&!listasParaSubir.length&&E.asentado==null&&E.listas)E.asentado=performance.now()-E.t0;
  if(!sinNada&&E.conAlgo==null&&E.listas)E.conAlgo=performance.now()-E.t0;/* (cada pieza que se ve, con algún detalle) */
  if(!faltanCerca&&E.asentadoCerca==null&&E.listas)E.asentadoCerca=performance.now()-E.t0;/* (lo de cerca —con detalle ×1— ya completo) */}
 async function empezar(W){E.t0=performance.now();E.tEmpezar=E.t0;let r=null;try{const q=await fetch(`/pieles/${X.seed.value}-${X.team.value}/baldosas.json`);if(q.ok)r=await q.json();}catch{}
  if(X.world!==W||!r)return;I=r;E.marca=r.marca||0;anunciada=false;porNum.clear();E.tIndice=performance.now()-E.t0;armar(W);const tp=performance.now();paredes();E.msPiezas=Math.round(performance.now()-tp);}
 function update(dt){if(!activa)return;const W=X.world;if(W!==mundo){limpiar();mundo=W;Object.assign(E,{paredes:0,pedidas:0,listas:0,bytes:0,errores:0,soltadas:0,dibujadas:0,visibles:0,tIndice:null,tPrimera:null,asentado:null,asentadoCerca:null,conAlgo:null});if(W&&X.player&&X.renderer)empezar(W);return;}
  if(X.grafitis?.group){const ed=!!X.editando;X.grafitis.group.visible=ed;if(malla)malla.visible=!ed;/* (una sola pintura a la vista: ver arriba) */
   /* (y los murales que lib/recuadro3d.js proyecta sobre los edificios —no cuelgan del grupo: esconderlo no los quita; una pared borrada seguía viéndose—) */if(ed!==antesEd||X.grafitis!==antesG){antesEd=ed;antesG=X.grafitis;X.recuadro?.setMurales(ed?X.grafitis.murales:[]);}}
  if(!I||!malla)return;
  // (con la conexión lista —o de nuevo, tras caerse—: desde qué marca avisarme)
  const viva=!!X.presencia?.conectado;if(viva&&!estabaViva)anunciada=false;estabaViva=viva;if(viva&&!anunciada)anunciada=!!X.presencia.enviar({baldosasDesde:E.marca});
  // (subir lo que llegó —a lo sumo porCuadro por cuadro— y pedir más)
  let subio=0;while(listasParaSubir.length&&subio<BALDOSAS_J.porCuadro){const {k,bmp}=listasParaSubir.shift();subir(k,bmp,usadas);subio++;}
  if((reloj-=dt)<=0||subio){reloj=BALDOSAS_J.cada;elegir();}
  while(enCurso<BALDOSAS_J.aLaVez&&cola.length){const {k}=cola.shift();if(!lugares.has(k)&&!pidiendo.has(k))traer(k,W);}}
 // (un aviso: anotar las versiones nuevas —sin traer nada—; {todo}: el índice de nuevo)
 function aviso(p,bytes=0){if(!activa||!I)return;E.avisos++;E.bytesAvisos+=bytes;if(p.todo){const W=X.world;limpiar();mundo=W;empezar(W);return;}
  for(const [k,v] of p.c||[]){const m=/^(.+)-(\d+)-(\d+)-(\d+)$/.exec(k);if(!m)continue;const w=porNum.get(m[1]),f=+m[2],B=w?.b[f];if(!B)continue;const idx=+m[4]*B.ni+ +m[3],antes=B.vs[idx]||'';if(antes===v)continue;
   if(!w.viejas.has(f+':'+idx))w.viejas.set(f+':'+idx,antes?`${w.num}-${f}-${m[3]}-${m[4]}.${claveV(w,antes)}`:'');B.vs[idx]=v;E.cambiadas++;}
  reloj=0;/* (E.marca sigue siendo la del índice: los avisos son sólo de lo cercano —servidor/pieles.mjs cambiosCerca—; al reconectar, lo cercano se repite desde ahí y lo repetido no cambia nada) *//* (que se elija ya: si se ve, se pide) */}
 // (para medir: qué versión tiene una baldosa y si está en el atlas)
 const info=(id,f,i,j)=>{const w=porNum.get(id),B=w?.b[f];if(!B)return null;const v=B.vs[j*B.ni+i]||'',k=v?clave(w,f,i,j):null;return {v,k,cargada:!!k&&lugares.has(k),pedida:!!k&&pidiendo.has(k),vieja:w.viejas.get(f+':'+(j*B.ni+i))??null};};
 // (para medir: volver a contar desde ahora el «asentado»)
 const reiniciar=()=>{E.t0=performance.now();E.asentado=null;E.asentadoCerca=null;E.conAlgo=null;E.pedidasAntes=E.pedidas;E.bytesAntes=E.bytes;};
 return {update,estado:E,reiniciar,aviso,info,BALDOSAS_J,get lado(){return I?.lado||lado;}};}
