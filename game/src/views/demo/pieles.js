// LAS PIELES EN EL JUEGO (2026-12-08, Miguel: «primero valida cómo cargar esas pieles sobre cada edificio y casa, a demanda; descarga la ciudad
// y luego va cargando las pieles cuando esté en el juego» —servidor/pieles.mjs—). Con ?pieles=1 (un prototipo: lo de siempre —la pintura de
// views/demo/pintar.js— sigue igual), cuando la ciudad ya está armada:
//  · trae el índice de la ciudad (/pieles/<ciudad>/indice.json) y pide las pieles de la más CERCANA al jugador a la más lejana, de a
//    PIELES.aLaVez (las conexiones de un navegador a un servidor);
//  · cada una se decodifica fuera del hilo del juego (createImageBitmap) y es UNA textura y UNA malla para todo el edificio: un rectángulo por
//    pared, en su lugar del mundo —el mismo de la lámina de lo pintado: engine/grafiti.js marcoDe, apenas por delante de la pared— con su
//    pedazo de la imagen;
//  · ventanas y puertas son transparentes en la imagen: se ve la pared. Píxeles nítidos de cerca; de lejos, sus versiones achicadas.
// `estado`: cuántas, cuántos bytes, cuándo llegó la primera y la última —para harness/pruebas/medir-pieles.mjs—.
import * as THREE from 'three';
import {lienzoDe,marcoDe} from '../../engine/grafiti.js';
import {muroDe} from '../../engine/muros.js';
import {etiquetar} from '../../lib/capas3d.js';

export const PIELES={aLaVez:6,delante:.012,acostada:.025};

export function crearPieles(X){
 const activa=typeof location!=='undefined'&&new URLSearchParams(location.search).get('pieles')==='1';
 let mundo=null,grupo=null,cola=[],enCurso=0,own=[];const E={activa,indice:null,total:0,listas:0,bytes:0,pixelesTextura:0,errores:0,t0:0,tIndice:null,tPrimera:null,tUltima:null,mallas:0};
 const PM=()=>X.plan?.entero||X.plan;
 function limpiar(){for(const o of own)o.dispose?.();own=[];grupo?.parent?.remove(grupo);grupo=null;cola=[];enCurso=0;}
 // (la malla de una piel: un rectángulo por pared con su pedazo de la imagen; la textura no se da vuelta —ImageBitmap—: la fila 0 es v 0)
 function malla(P,bmp){const pos=[],uv=[],idx=[];let n=0;
  for(const [num,[x0,y0,cols,rows]] of Object.entries(P.paredes)){const M=X.paredesCasa?.get?.(num)||muroDe(PM(),num);if(!M)continue;const L=lienzoDe(M);if(L.cols!==cols||L.rows!==rows)continue;
   const F=marcoDe(M),off=M.plano==='h'?PIELES.acostada:(M.sale||0)+PIELES.delante,u0=L.du,u1=L.du+cols*L.px,v0=L.dy,v1=L.dy+rows*L.px;
   const p=(u,v)=>[F.O[0]+F.T[0]*u+F.U[0]*v+F.N[0]*off,F.O[1]+F.T[1]*u+F.U[1]*v+F.N[1]*off,F.O[2]+F.T[2]*u+F.U[2]*v+F.N[2]*off];
   /* (abajo-izq, abajo-der, arriba-der, arriba-izq; arriba en el mundo = fila 0 de su pedazo) */
   pos.push(...p(u0,v0),...p(u1,v0),...p(u1,v1),...p(u0,v1));uv.push(x0/P.ancho,(y0+rows)/P.alto,(x0+cols)/P.ancho,(y0+rows)/P.alto,(x0+cols)/P.ancho,y0/P.alto,x0/P.ancho,y0/P.alto);
   idx.push(n,n+1,n+2,n,n+2,n+3);n+=4;}
  if(!n)return null;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  const t=new THREE.Texture(bmp);t.flipY=false;t.magFilter=THREE.NearestFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.needsUpdate=true;
  const mat=new THREE.MeshStandardMaterial({map:t,transparent:true,alphaTest:.5,roughness:.95,side:THREE.FrontSide}),m=new THREE.Mesh(g,mat);m.name='grafiti-piel:'+P.id;/* (grafiti…: el color plano —lib/colorPlano3d.js— no le quita la textura, como a lo pintado) */m.receiveShadow=true;
  m.userData.capa=String(P.id).startsWith('c')?'casas:grafitis':'edificios:grafitis';own.push(g,mat,t,{dispose:()=>bmp.close?.()});return m;}
 async function traer(P,W){enCurso++;try{const r=await fetch(`/pieles/${E.carpeta}/${P.archivo}`);if(!r.ok)throw Error(r.status);const b=await r.blob();if(X.world!==W)return;const bmp=await createImageBitmap(b,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
   if(X.world!==W){bmp.close?.();return;}const m=malla(P,bmp);if(m){grupo.add(m);E.mallas++;}E.listas++;E.bytes+=b.size;E.pixelesTextura+=P.ancho*P.alto;const t=performance.now()-E.t0;E.tPrimera??=t;if(E.listas+E.errores>=E.total)E.tUltima=t;}
  catch{E.errores++;if(E.listas+E.errores>=E.total)E.tUltima=performance.now()-E.t0;}finally{enCurso--;}}
 async function empezar(W){E.t0=performance.now();E.carpeta=`${X.seed.value}-${X.team.value}`;
  let I=null;try{const r=await fetch(`/pieles/${E.carpeta}/indice.json`);if(r.ok)I=await r.json();}catch{}if(X.world!==W)return;E.tIndice=performance.now()-E.t0;
  if(!I?.pieles?.length){E.indice={pieles:0};return;}E.indice={pieles:I.pieles.length,bytes:I.bytes,pixeles:I.pixeles};E.total=I.pieles.length;
  grupo=new THREE.Group();grupo.name='pieles';etiquetar(grupo,'grafitis');W.group.add(grupo);
  const p=X.player;cola=[...I.pieles].sort((a,b)=>Math.hypot(a.centro[0]-p.x,a.centro[1]-p.z)-Math.hypot(b.centro[0]-p.x,b.centro[1]-p.z));}
 // (cada cuadro: si cambió la ciudad, de nuevo; si hay lugar, la siguiente de la cola —se reordena por cercanía cada vez que se pide—)
 function update(){if(!activa)return;const W=X.world;if(W!==mundo){limpiar();mundo=W;Object.assign(E,{indice:null,total:0,listas:0,bytes:0,pixelesTextura:0,errores:0,tIndice:null,tPrimera:null,tUltima:null,mallas:0});if(W&&X.player)empezar(W);return;}
  if(!W||!cola.length)return;const p=X.player;
  while(enCurso<PIELES.aLaVez&&cola.length){let k=0,dk=1e18;for(let i=0;i<cola.length;i++){const d=Math.hypot(cola[i].centro[0]-p.x,cola[i].centro[1]-p.z);if(d<dk){dk=d;k=i;}}traer(cola.splice(k,1)[0],W);}}
 return {update,estado:E,get grupo(){return grupo;},PIELES};}
