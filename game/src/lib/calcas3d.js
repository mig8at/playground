// LAS CALCOMANÍAS DE UN AUTO (2026-11-27): lo pintado sobre un carro o un bus, lienzo por lienzo (lib/autos3d.js lienzosAuto: costados,
// capó, techo, baúl, frente y cola; las ventanas, las ruedas y las luces son huecos). Cada lienzo es un plano pegado a la carrocería con su
// textura de un texel por píxel de grafiti (engine/grafiti.js), y encima, si se pide, su grilla —verde, con lo que no se pinta en rojo tenue—
// y un velo para marcarlo. Lo usan la mesa de los autos (/autos, por diseño) y el taller de la ciudad (DemoView, por vehículo): el grupo va en
// el marco del auto —se le pone su lugar y su rumbo— y mira hacia +z, como los autos.
import * as THREE from 'three';
import {lienzosAuto} from './autos3d.js';
import {GRAFITI,lienzoDe,mascaraDe,vacio,pintar as pintarPixel,aTexto,deTexto,pintados} from '../engine/grafiti.js';

const RGB=GRAFITI.paleta.map(h=>{if(!h)return null;const c=new THREE.Color(h);return [Math.round(c.r*255),Math.round(c.g*255),Math.round(c.b*255)];});
export const CALCAS={verde:'#2ee88a',velo:{marcado:.2,encima:.12},grilla:{elegida:1,otra:.32}};
// (P: {lienzo: grafiti o su texto}; se completa con grafitis vacíos y queda con los objetos —lo que se pinta los cambia ahí mismo—)
export function calcasAuto(id,P,{grilla=true}={}){const group=new THREE.Group(),lienzos=[];group.name='calcas';
 for(const p of lienzosAuto(id)){const m={ancho:p.ancho,alto:p.alto,huecos:p.huecos},L=lienzoDe(m),M=mascaraDe(m);let g=P[p.id];g=typeof g==='string'?deTexto(g,L.cols,L.rows):g;if(!g||g.cols!==L.cols||g.rows!==L.rows)g=vacio(L.cols,L.rows);P[p.id]=g;
  const u=new THREE.Vector3(...p.u),v=new THREE.Vector3(...p.v),n=new THREE.Vector3(...p.n),W=L.cols*L.px,H=L.rows*L.px,c=new THREE.Vector3(...p.o).addScaledVector(u,L.du+W/2).addScaledVector(v,L.dy+H/2),base=new THREE.Matrix4().makeBasis(u,v,n);
  const datos=new Uint8Array(L.cols*L.rows*4),tex=new THREE.DataTexture(datos,L.cols,L.rows);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;
  const plano=(dn,mat)=>{const o=new THREE.Mesh(new THREE.PlaneGeometry(W,H),mat);o.applyMatrix4(base);o.position.copy(c.clone().addScaledVector(n,dn));group.add(o);return o;};
  const calca=plano(.007,new THREE.MeshStandardMaterial({map:tex,transparent:true,alphaTest:.5,roughness:.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));calca.castShadow=false;
  const lz={p,L,M,g,tex,datos,calca,grilla:null,velo:null};calca.userData.lz=lz;
  if(grilla){// (la grilla: un lienzo de 8 px por píxel con las líneas, y en rojo tenue lo que no se puede pintar)
   const cv=document.createElement('canvas'),K=8;cv.width=L.cols*K;cv.height=L.rows*K;const x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);x.fillStyle='rgba(230,60,60,.28)';for(let i=0;i<M.length;i++)if(!M[i])x.fillRect((i%L.cols)*K,Math.floor(i/L.cols)*K,K,K);
   x.strokeStyle='rgba(24,160,106,.55)';x.lineWidth=1;x.beginPath();for(let i=0;i<=L.cols;i++){x.moveTo(i*K+.5,0);x.lineTo(i*K+.5,cv.height);}for(let j=0;j<=L.rows;j++){x.moveTo(0,j*K+.5);x.lineTo(cv.width,j*K+.5);}x.stroke();x.strokeStyle='#18a06a';x.lineWidth=2;x.strokeRect(1,1,cv.width-2,cv.height-2);
   const gt=new THREE.CanvasTexture(cv);gt.magFilter=THREE.LinearFilter;
   lz.grilla=plano(.009,new THREE.MeshBasicMaterial({map:gt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));lz.grilla.renderOrder=3;lz.grilla.visible=false;lz.grilla.userData.lz=lz;
   /* (el velo, sólo sobre lo que se pinta: la máscara como alphaMap —ventanas, ruedas y luces quedan sin velo—) */const md=new Uint8Array(L.cols*L.rows*4);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)if(M[f*L.cols+c])md.fill(255,((L.rows-1-f)*L.cols+c)*4,((L.rows-1-f)*L.cols+c)*4+4);const mt=new THREE.DataTexture(md,L.cols,L.rows);mt.magFilter=mt.minFilter=THREE.NearestFilter;mt.needsUpdate=true;
   lz.velo=plano(.011,new THREE.MeshBasicMaterial({color:CALCAS.verde,alphaMap:mt,transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}));lz.velo.renderOrder=4;lz.velo.visible=false;}
  lienzos.push(lz);refrescar(lz);}
 function texel(lz,c,f){const {L,g,datos}=lz,k=g.d[f*L.cols+c],i=((L.rows-1-f)*L.cols+c)*4,rgb=k?RGB[k]:null;if(rgb){datos[i]=rgb[0];datos[i+1]=rgb[1];datos[i+2]=rgb[2];datos[i+3]=255;}else datos[i]=datos[i+1]=datos[i+2]=datos[i+3]=0;}
 function refrescar(lz){const {L,tex}=lz;for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)texel(lz,c,f);tex.needsUpdate=true;}
 // (lo que tiene debajo un rayo —en el mundo—: el lienzo, su columna y su fila; `solo`, si se da, los lienzos que cuentan)
 function bajo(ray,solo=null){const objs=lienzos.filter(l=>l.grilla&&(!solo||solo.has(l.p.id))).map(l=>l.grilla);const vis=objs.map(o=>o.visible);objs.forEach(o=>{o.visible=true;});
  const h=ray.intersectObjects(objs,false)[0];objs.forEach((o,i)=>{o.visible=vis[i];});if(!h)return null;const lz=h.object.userData.lz;return {lz,c:Math.floor(h.uv.x*lz.L.cols),f:Math.floor((1-h.uv.y)*lz.L.rows)};}
 // (un píxel: sólo su texel —refrescar entero, con un pincel ancho, era 100 veces el lienzo por evento—)
 const pintarEn=(lz,c,f,k)=>{if(!pintarPixel(lz.g,c,f,k,lz.M))return false;texel(lz,c,f);lz.tex.needsUpdate=true;return true;};
 // (la grilla y el velo de cada lienzo: modo 'nada' (sin grilla), 'elegir' (el velo en las elegidas y en la de encima, sin grilla) o
 // 'pintar' (sólo las grillas de las elegidas))
 function marcar(modo,elegidas=new Set(),encima=null){for(const l of lienzos){if(!l.grilla)continue;const sel=elegidas.has(l.p.id);
   l.grilla.visible=modo==='pintar'&&sel;/* (el estándar —2026-11-27—: al elegir, el velo; la cuadrícula, sólo al pintar) */l.grilla.material.opacity=modo==='pintar'||sel?CALCAS.grilla.elegida:CALCAS.grilla.otra;
   const o=modo==='elegir'?(sel?CALCAS.velo.marcado:encima===l.p.id?CALCAS.velo.encima:0):0;l.velo.visible=o>0;l.velo.material.opacity=o;}}
 const cuantos=()=>lienzos.reduce((a,l)=>a+pintados(l.g),0);
 function borrar(solo=null){for(const l of lienzos)if(!solo||solo.has(l.p.id)){l.g.d.fill(0);refrescar(l);}}
 const texto=()=>Object.fromEntries(lienzos.filter(l=>pintados(l.g)).map(l=>[l.p.id,aTexto(l.g)]));
 function dispose(){group.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.alphaMap?.dispose();o.material?.dispose?.();});}
 return {group,lienzos,refrescar,bajo,pintarEn,marcar,cuantos,borrar,texto,dispose};}

// LO PINTADO, GUARDADO EN ESTE NAVEGADOR (localStorage): por clave —en la mesa, el diseño; en la ciudad, el vehículo—, {lienzo: texto}.
export function almacen(llave){let todo={};try{todo=JSON.parse(localStorage.getItem(llave)||'{}')||{};}catch{todo={};}let reloj=0;
 return {de:clave=>todo[clave]||null,todas:()=>({...todo}),poner(clave,txt){/* (txt puede ser una función: se pide al guardar, no en cada píxel) */clearTimeout(reloj);const hacer=()=>{const t=typeof txt==='function'?txt():txt;if(t&&Object.keys(t).length)todo[clave]=t;else delete todo[clave];try{localStorage.setItem(llave,JSON.stringify(todo));}catch{}};if(typeof txt==='function')reloj=setTimeout(hacer,400);else{hacer();}}};}
