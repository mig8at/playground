// EL RECUADRO DE LA PARED QUE SE PINTA (2026-11-24, Miguel: «cuando paso por una pared, quiero ver un recuadro donde podré
// hacer pixel art»). Al caminar frente a una pared pintable —engine/muros.js paredesPintables: sin ventanas ni puertas, con su
// número de 10 cifras—, sobre ella aparece su lienzo: un marco verde del tamaño exacto de la grilla (engine/grafiti.js lienzoDe,
// píxeles de GRAFITI.px) y, adentro, la cuadrícula tenue de sus píxeles; abajo, en la pantalla, qué pared es y cuánto mide.
// Sólo la más cercana que el jugador tiene delante, a RECUADRO.lejos m o menos, a su altura y mirándola. Puro en lo que elige
// (elegirPared); el 3D, una malla que se mueve y se escala —no se arma una por pared—.
import * as THREE from 'three';
import {GRAFITI,lienzoDe} from '../engine/grafiti.js';

// lejos: hasta cuántos m delante de la pared se muestra; costado: cuánto se puede pasar de sus bordes; mira: el coseno mínimo
// entre hacia dónde mira el jugador y la pared (0,35: unos 70° de cada lado); celda: la grilla del índice (m).
export const RECUADRO={lejos:2.2,costado:.3,mira:.35,celda:6,color:'#18a06a',marco:.025,cada:10};

// El índice: cada pared, en las celdas que toca su frente (hasta RECUADRO.lejos delante de ella).
export function indiceParedes(paredes){const C=RECUADRO.celda,M=new Map(),pon=(i,j,w)=>{const k=i+','+j;(M.get(k)||M.set(k,[]).get(k)).push(w);};
 for(const w of paredes){const ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),h=w.ancho/2+RECUADRO.costado,L=RECUADRO.lejos;
  const xs=[w.c.x-tx*h,w.c.x+tx*h,w.c.x-tx*h+w.n[0]*L,w.c.x+tx*h+w.n[0]*L],zs=[w.c.z-tz*h,w.c.z+tz*h,w.c.z-tz*h+w.n[1]*L,w.c.z+tz*h+w.n[1]*L];
  for(let i=Math.floor(Math.min(...xs)/C);i<=Math.floor(Math.max(...xs)/C);i++)for(let j=Math.floor(Math.min(...zs)/C);j<=Math.floor(Math.max(...zs)/C);j++)pon(i,j,w);}
 return M;}

// La pared que se le muestra a quien está en (x, z) con los pies a `pies` y mira hacia (fx, fz) (horizontal, unitario), o null.
// Una pared interior que da a otra zona del mismo departamento abierto no existe (no hay tabique ahí): abierta(w) lo dice.
export function elegirPared(M,x,z,pies,fx,fz,abierta=null){const C=RECUADRO.celda,ws=M.get(Math.floor(x/C)+','+Math.floor(z/C))||[];let mejor=null,dm=1e9;
 for(const w of ws){const dx=x-w.c.x,dz=z-w.c.z,d=dx*w.n[0]+dz*w.n[1];if(d<.05||d>RECUADRO.lejos)continue;
  const ry=Math.atan2(w.n[0],w.n[1]),u=dx*Math.cos(ry)-dz*Math.sin(ry);if(Math.abs(u)>w.ancho/2+RECUADRO.costado)continue;
  if(pies<w.y0-.6||pies>w.y0+w.alto-.6)continue;if(-(fx*w.n[0]+fz*w.n[1])<RECUADRO.mira)continue;if(abierta?.(w))continue;
  if(d<dm){dm=d;mejor=w;}}
 return mejor;}

// El lienzo de una pared en metros de ella: lo que se pinta, sin el zócalo de la planta baja (se pinta de ahí para arriba).
export function lienzoVisible(w){const L=lienzoDe(w),z=(w.huecos||[]).filter(h=>h.clase==='zocalo').reduce((a,h)=>Math.max(a,h.y1),0);
 const y0=L.dy+Math.ceil(Math.max(0,z-L.dy)/L.px-1e-6)*L.px,y1=L.dy+L.rows*L.px;return {u0:L.du,u1:L.du+L.cols*L.px,y0,y1,cols:L.cols,rows:Math.round((y1-y0)/L.px),px:L.px};}

export function createRecuadro(paredes,{abierta=null}={}){const M=indiceParedes(paredes),group=new THREE.Group();group.name='recuadro';group.visible=false;
 const own=[],col=new THREE.Color(RECUADRO.color);
 // (el marco: cuatro listones; la cuadrícula: un plano con una textura de una celda de RECUADRO.cada píxeles, repetida)
 const mm=new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.95,depthWrite:false,fog:false});own.push(mm);
 const caja=new THREE.BoxGeometry(1,1,.01);own.push(caja);const lados=[0,1,2,3].map(()=>{const m=new THREE.Mesh(caja,mm);m.renderOrder=3;group.add(m);return m;});
 const cv=document.createElement('canvas'),N=RECUADRO.cada*8;cv.width=cv.height=N;const g=cv.getContext('2d');g.clearRect(0,0,N,N);
 g.fillStyle='rgba(24,160,106,.10)';g.fillRect(0,0,N,N);g.fillStyle='rgba(24,160,106,.28)';for(let k=0;k<RECUADRO.cada;k++){g.fillRect(k*8,0,1,N);g.fillRect(0,k*8,N,1);}
 g.fillStyle='rgba(24,160,106,.55)';g.fillRect(0,0,2,N);g.fillRect(0,0,N,2);
 const tex=new THREE.CanvasTexture(cv);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;own.push(tex);
 const pm=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-2});own.push(pm);
 const plano=new THREE.Mesh(new THREE.PlaneGeometry(1,1),pm);plano.renderOrder=2;own.push(plano.geometry);group.add(plano);
 let actual=null;
 const mostrar=w=>{if(w===actual)return;actual=w;group.visible=!!w;if(!w)return;const V=lienzoVisible(w),an=V.u1-V.u0,al=V.y1-V.y0,uc=(V.u0+V.u1)/2-w.ancho/2,yc=w.y0+(V.y0+V.y1)/2;
  const ry=Math.atan2(w.n[0],w.n[1]),tx=Math.cos(ry),tz=-Math.sin(ry),s=w.sale+.012;
  group.position.set(w.c.x+tx*uc+w.n[0]*s,yc,w.c.z+tz*uc+w.n[1]*s);group.rotation.set(0,ry,0);
  plano.scale.set(an,al,1);tex.repeat.set(V.cols/RECUADRO.cada,V.rows/RECUADRO.cada);tex.offset.set(0,0);
  const k=RECUADRO.marco;lados[0].scale.set(an+2*k,k,1);lados[0].position.set(0,al/2+k/2,0);lados[1].scale.set(an+2*k,k,1);lados[1].position.set(0,-al/2-k/2,0);
  lados[2].scale.set(k,al,1);lados[2].position.set(-an/2-k/2,0,0);lados[3].scale.set(k,al,1);lados[3].position.set(an/2+k/2,0,0);};
 // update: la pared de este momento (o null); devuelve la que se muestra, para el letrero
 const update=(x,z,pies,fx,fz)=>{mostrar(elegirPared(M,x,z,pies,fx,fz,abierta));return actual;};
 return {group,update,ocultar:()=>mostrar(null),get actual(){return actual;},dispose(){for(const o of own)o.dispose?.();}};}

// El letrero de una pared: qué es, cuánto mide y su grilla.
export function textoPared(w){if(!w)return null;const V=lienzoVisible(w),m=v=>v.toFixed(1).replace('.',',');
 return {titulo:'Pared para pixel art',sub:`${m(V.u1-V.u0)} × ${m(V.y1-V.y0)} m · ${V.cols} × ${V.rows} píxeles · n.º ${w.numero||w.id}`};}
