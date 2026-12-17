// Los grafitis en el 3D (2026-11-21): cada muro pintado —una fachada entera o la pared de un cuarto— es un plano pegado a
// esa pared, apenas por delante, con una textura de un píxel por píxel del grafiti, sin suavizar (se ve la cuadrícula,
// como se pintó). Lo que no está pintado es transparente: se sigue viendo el muro, sus ventanas y sus puertas.
// Dónde va cada uno sale del plano (engine/muros.js muroDe) y la grilla, de engine/grafiti.js.
import * as THREE from 'three';
import {PANETE,uv1DelMundo,laminaConPanete} from './texturas3d.js';
import {muroDe,fachadaPintable,ladosDeCalleDe} from '../engine/muros.js';
import {GRAFITI,lienzoDe,deTexto,mascaraDe,marcoDe,paletaDeTexto} from '../engine/grafiti.js';

const aRGB=p=>p.map(c=>c?[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]:null),RGB0=aRGB(GRAFITI.paleta),cacheRGB=new Map();
// (los colores de lo guardado: los de su paleta propia —engine/grafiti.js «la paleta de cada mural»— o los de los grafitis)
const rgbDe=t=>{const p=paletaDeTexto(t);if(p===GRAFITI.paleta)return RGB0;const k=p.join('');let r=cacheRGB.get(k);if(!r){if(cacheRGB.size>500)cacheRGB.clear();cacheRGB.set(k,r=aRGB(p));}return r;};
// (lejos —2026-12-08, el detalle según la distancia: views/demo/pintar.js—: {numero: {cols, rows (las de la pared), f, fc, fr, t (la grilla f veces
// más gruesa, engine/grafiti.js reducir)}}; su lámina es la misma, con la textura estirada; no se proyectan de cerca —no van en murales—)
// (LA LÁMINA de lo pintado en una pared: un rectángulo del tamaño de su grilla, delante de la pared, con la textura t. La usan lo publicado
//  —createGrafitis— y, desde el 2026-12-15, el borrador propio —texturaMural con lamina—: lo que no cabe en el proyector —recuadro3d.js
//  MURALES.cerca— se ve en su lámina, no desaparece)
function laminaDe(M,L,t){const geo=new THREE.PlaneGeometry(L.cols*L.px,L.rows*L.px),mat=new THREE.MeshStandardMaterial({map:t,transparent:true,alphaTest:.5,roughness:.95}),m=new THREE.Mesh(geo,mat);
 // (adentro no hay lámparas: lo pintado brilla apenas con su propio color, como las paredes de los cuartos, o sale apagado)
 if(M.clase==='interior'){mat.emissive=new THREE.Color('#ffffff');mat.emissiveMap=t;mat.emissiveIntensity=.45;}
 m.position.set(M.c.x+M.n[0]*M.sale,M.y0+M.alto/2,M.c.z+M.n[1]*M.sale);m.rotation.y=Math.atan2(M.n[0],M.n[1]);if(M.plano==='h'){/* (acostada —el techo, una terraza—: boca arriba, con el lienzo subiendo hacia n) */m.position.set(M.c.x,M.y0+.02,M.c.z);{const F=marcoDe(M);m.position.set(F.O[0]+F.T[0]*(L.du+L.cols*L.px/2)+F.U[0]*(L.dy+L.rows*L.px/2),M.y0+.02,F.O[2]+F.T[2]*(L.du+L.cols*L.px/2)+F.U[2]*(L.dy+L.rows*L.px/2));}m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...marcoDe(M).T),new THREE.Vector3(...marcoDe(M).U),new THREE.Vector3(0,1,0)));}m.receiveShadow=true;
 // (afuera, con el pañete de la pared detrás —texturas3d.js laminaConPanete, 2026-12-15—; adentro las paredes son lisas)
 if(PANETE.on&&!M.plano&&M.clase!=='interior'){m.updateMatrix();uv1DelMundo(geo,m.matrix);laminaConPanete(mat);}return m;}
export function createGrafitis(plan,guardados={},extra=null,lejos=null){/* (extra: Map número → pared, las que muroDe no sabe —las de las casas del monte, engine/casas-muros.js—) */const group=new THREE.Group(),own=[],murales=[];group.name='grafitis';let n=0;/* (murales: cada uno con su pared, su grilla, su textura y su lámina, para proyectarlo de cerca —recuadro3d.js acercar—) */
 const todas=[...Object.entries(guardados||{}).map(([id,s])=>[id,s,false]),...Object.entries(lejos||{}).filter(([id])=>!guardados?.[id]).map(([id,s])=>[id,s,true])];
 for(const [id,s,grueso] of todas){const M=extra?.get(id)||muroDe(plan,id);if(!M||!s?.t||s.t[0]==='@')continue;const L=lienzoDe(M);if(s.cols!==L.cols||s.rows!==L.rows)continue;
  const g=grueso?deTexto(s.t,s.fc,s.fr):deTexto(s.t,L.cols,L.rows);if(!g)continue;
  // (sólo sobre pared: lo que haya quedado guardado encima de una ventana o de una puerta no se dibuja —en la gruesa ya lo decidió reducir—)
  if(!grueso){const mk=mascaraDe(M);for(let i=0;i<g.d.length;i++)if(!mk[i])g.d[i]=0;}
  const c=document.createElement('canvas');c.width=g.cols;c.height=g.rows;const x=c.getContext('2d'),I=x.createImageData(g.cols,g.rows);let hay=false;
  const RGB=rgbDe(s.t);for(let i=0;i<g.d.length;i++){const k=RGB[g.d[i]];if(!k)continue;I.data[i*4]=k[0];I.data[i*4+1]=k[1];I.data[i*4+2]=k[2];I.data[i*4+3]=255;hay=true;}
  if(!hay)continue;x.putImageData(I,0,0);
  const t=new THREE.CanvasTexture(c);t.magFilter=THREE.NearestFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
  const m=laminaDe(M,L,t),{geometry:geo,material:mat}=m;m.name='grafiti:'+id;/* (su capa —capas3d.js—: la de su dueño, para que salga con él: 2026-11-26, «los objetos deberían pertenecer a esa casa») */m.userData.capa=extra?.get(id)?'casas:grafitis':'edificios:grafitis';group.add(m);own.push(t,geo,mat);if(grueso)m.userData.grueso=s.f;else murales.push({numero:id,M,L,tex:t,mesh:m});n++;}
 return {group,n,murales,dispose(){for(const o of own)o.dispose();}};}

// La textura de lo pintado en una pared (un texel por píxel; lo vacío, transparente), para proyectarla sin lámina —recuadro3d.js—:
// {numero, M, L, tex[, mesh: su lámina, con conLamina]} o null si no hay nada pintado. (2026-11-24: los borradores del editor se ven así en el 3D; desde el 2026-12-10 el editor es la obra 3D, views/demo/obra.js)
export function texturaMural(M,s,conLamina=false){const L=lienzoDe(M);if(!s?.t||s.cols!==L.cols||s.rows!==L.rows)return null;const g=deTexto(s.t,L.cols,L.rows);if(!g)return null;const mk=mascaraDe(M);
 const c=document.createElement('canvas');c.width=L.cols;c.height=L.rows;const x=c.getContext('2d'),I=x.createImageData(L.cols,L.rows);let hay=false;
 const RGB=rgbDe(s.t);for(let i=0;i<g.d.length;i++){const k=mk[i]&&RGB[g.d[i]];if(!k)continue;I.data[i*4]=k[0];I.data[i*4+1]=k[1];I.data[i*4+2]=k[2];I.data[i*4+3]=255;hay=true;}
 if(!hay)return null;x.putImageData(I,0,0);const t=new THREE.CanvasTexture(c);t.magFilter=THREE.NearestFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
 const m={numero:M.numero||M.id,M,L,tex:t};if(conLamina){m.mesh=laminaDe(M,L,t);m.mesh.name='grafiti-borrador:'+m.numero;m.mesh.userData.capa=M.casa!=null?'casas:grafitis':'edificios:grafitis';}return m;}

// El mapa de lo pintable sobre las fachadas (2026-11-21, para verlo: /ciudad?pintables=1): por cada lado de calle de
// cada edificio, un plano con blanco donde se pinta y gris donde no. Sólo los edificios a menos de `radio` m de (x, z).
export function createMapaPintable(plan,{x=0,z=0,radio=90}={}){const group=new THREE.Group(),own=[];group.name='mapa-pintable';let n=0;
 for(const L of plan.lots){if(!L.levels?.length)continue;const r=L.rect;if(Math.hypot(r.x+r.w/2-x,r.y+r.h/2-z)>radio)continue;
  for(const lado of ladosDeCalleDe(L)){const M=fachadaPintable(plan,L,lado),Z=lienzoDe(M),mk=mascaraDe(M),c=document.createElement('canvas');c.width=Z.cols;c.height=Z.rows;const g=c.getContext('2d'),I=g.createImageData(Z.cols,Z.rows);
   for(let i=0;i<mk.length;i++){const v=mk[i]?255:138;I.data[i*4]=v;I.data[i*4+1]=mk[i]?255:142;I.data[i*4+2]=mk[i]?255:150;I.data[i*4+3]=255;}g.putImageData(I,0,0);
   const t=new THREE.CanvasTexture(c);t.magFilter=THREE.NearestFilter;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;const geo=new THREE.PlaneGeometry(Z.cols*Z.px,Z.rows*Z.px),mat=new THREE.MeshBasicMaterial({map:t}),m=new THREE.Mesh(geo,mat);// (sin luces: el blanco y el gris, tal cual, también a la sombra)
   m.position.set(M.c.x+M.n[0]*.09,M.alto/2,M.c.z+M.n[1]*.09);m.rotation.y=Math.atan2(M.n[0],M.n[1]);m.name='pintable:L'+L.id+'-'+lado;group.add(m);own.push(t,geo,mat);n++;}}
 return {group,n,dispose(){for(const o of own)o.dispose();}};}
