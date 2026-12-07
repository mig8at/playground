/* El jardín de las casas de las manzanas de la montaña (FUGA, 2026-10-11): cercas, buzones, caminitos, árboles y piedras
   alrededor de cada casa (plan.isla.casas, del plano), y sus choques. Las casas mismas las arma vivienda3d.js desde su plano
   (vivienda.js). (2026-11-22: los modelos del «Simple Buildings Pack» que iban antes en su lugar, fuera: ya no se usaban) */
import * as THREE from 'three';
import {lodInstances} from './lod3d.js';
import {umbralDetalle} from './niebla-detalle.js';
import {planHouse,houseColor} from '../engine/vivienda.js';
import {PALETA} from '../engine/medidas.js';

const ESCALA=5;// la del paquete en la isla: una casa queda de 6 a 11 m
// casas: plan.isla.casas. celdas: las casillas de las mitades (para el jardín). rampaEn(cx, cy): casillas con rampa.
export function createCasas(plan,{nature=null,nature2=null,rampaEn=null}={}){
 const group=new THREE.Group(),casas=plan?.isla?.casas||[],own=[];
 // Choques: una caja por casa (girada), y los troncos de los árboles.
 const cajas=casas.map(c=>({x:c.x,z:c.z,cs:Math.cos(c.ry),sn:Math.sin(c.ry),hw:c.w/2,hd:c.d/2,y:c.nivel}));
 const troncos=[],piedras=[],vallas=[],lotes=[];let lodSet=null,lodItems=[];
 const enCasa=(x,z,r=0)=>cajas.some(b=>{const dx=x-b.x,dz=z-b.z,lx=dx*b.cs-dz*b.sn,lz=dx*b.sn+dz*b.cs;return Math.abs(lx)<b.hw+r&&Math.abs(lz)<b.hd+r;});
 // El jardín (Naturaleza2, con nivel de detalle: lod3d.js). Árboles: en cada casilla de las mitades, lejos de las casas
 // (3 m) y fuera de las rampas, uno o dos, de 5 a 8 m; de cerca (40 m) los de Naturaleza2 y de lejos los livianos de
 // Naturaleza, en el mismo lugar y del mismo alto. Uno de cada ocho, de otoño. Abajo, arbustos, plantas, rocas con musgo
 // y algún tocón (sólo de cerca: 30 m). Frente a cada casa armada, un cantero de flores a los lados de la puerta y un
 // caminito de piedras hasta la calle.
 const lod=[],h=(x,y,s)=>{let n=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,1274126177);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;};
 const planes=casas.map(c=>c.spec?planHouse(c.spec):null);
 // Los caminitos (para no plantar encima): rectángulos en coordenadas de cada casa.
 const enCamino=(x,z,r=0)=>casas.some((c,i)=>{const P=planes[i];if(!P)return false;const b=cajas[i],dx=x-b.x,dz=z-b.z,lx=dx*b.cs-dz*b.sn,lz=dx*b.sn+dz*b.cs;return Math.abs(lx-P.front.x)<.8+r&&lz>P.d/2-.2&&lz<P.d/2+3;});
 if(nature){
  const LO=[['Tree1',4.1],['Tree2',4.98],['Tree3',4.08],['Tree4',6.85]];
  const HI=[['CommonTree_1',2.48],['CommonTree_2',3.12],['CommonTree_3',3.46],['CommonTree_4',2.78],['CommonTree_5',2.53],['BirchTree_1',3.57],['BirchTree_2',4.03],['BirchTree_3',4.09],['BirchTree_5',5.01]];
  const AUTUMN=[['CommonTree_Autumn_3',3.46],['CommonTree_Autumn_4',2.78],['BirchTree_Autumn_2',4.03]];
  const TINT=['#ffffff','#eef6dc','#f6f0cf','#dfeccb','#fff3d8','#e6f0c4'];
  const SMALL=[['Bush_1',.9],['Bush_2',.9],['BushBerries_1',.8],['BushBerries_2',.8],['Plant_1',1],['Plant_3',.9],['Plant_5',.8],['Rock_Moss_1',1],['Rock_Moss_2',1.1],['Rock_Moss_3',1.2],['Grass_Short',1.4],['Grass_Short',1.6]];
  for(const c of plan?.isla?.cells||[]){if(!c.lote||c.manzana==null||rampaEn?.(c.x,c.y))continue;const y=c.terraza+.05;
   for(let t=0;t<2;t++){if(h(c.x*3+t,c.y*5,41)>.55)continue;const x=(c.x+.15+.7*h(c.y,c.x*7+t,1))*6,z=(c.y+.15+.7*h(c.x*7+t,c.y,2))*6;if(enCasa(x,z,3)||enCamino(x,z,1))continue;
    const alto=5+3*h(z,x,5),aut=h(x,z,9)<.125,[hi,ah]=(aut?AUTUMN:HI)[Math.floor(h(c.x+t,c.y,3)*(aut?AUTUMN:HI).length)],[lo,al]=LO[Math.floor(h(c.x+t,c.y,13)*LO.length)];
    lod.push({hi,lo,x,y,z,ry:h(x,z,4)*6.28,sHi:alto/ah,sLo:alto/al,tint:TINT[Math.floor(h(z,x,6)*TINT.length)]});troncos.push({x,z});}
   // lo de abajo: de 1 a 3 cosas chicas por casilla
   for(let t=0;t<3;t++){if(h(c.x+t*11,c.y,51)>.6)continue;const x=(c.x+.1+.8*h(c.y,c.x+t*5,52))*6,z=(c.y+.1+.8*h(c.x+t*5,c.y,53))*6;if(enCasa(x,z,.8)||enCamino(x,z,.3))continue;
    const [hi,s0]=h(x,z,57)<.04?['TreeStump_Moss',1]:SMALL[Math.floor(h(x,z,54)*SMALL.length)];lod.push({hi,lo:null,paso:2,x,y,z,ry:h(z,x,55)*6.28,sHi:s0*(.85+.3*h(x,z,56)),tint:'#ffffff'});}}
  // Canteros y caminitos de las casas armadas.
  const FLOR=[['Flowers',1.3],['Plant_1',.8],['Bush_2',.65],['Flowers',1.1],['Plant_3',.7]];
  casas.forEach((c,i)=>{const P=planes[i];if(!P)return;const cs=Math.cos(c.ry),sn=Math.sin(c.ry),W=(lx,lz)=>({x:c.x+lx*cs+lz*sn,z:c.z-lx*sn+lz*cs}),zb=P.d/2+.45;
   const gar=P.openings.find(o=>o.kind==='garage');
   const jx0=P.body.x0+.2,jx1=Math.min(P.front.x-1.05,P.body.x1-.2),conJard=jx1-jx0>1.1&&!(gar&&jx1>gar.c-gar.w/2-.3&&jx0<gar.c+gar.w/2+.3);
   for(let lx=P.body.x0+.45;lx<=P.body.x1-.45;lx+=.8){if(Math.abs(lx-P.front.x)<1.1||gar&&Math.abs(lx-gar.c)<gar.w/2+.4)continue;const p=W(lx,zb),[hi,s0]=FLOR[Math.floor(h(i*7+Math.round(lx*3),3,61)*FLOR.length)];
    const enJard=conJard&&lx>=jx0+.15&&lx<=jx1-.15;
    lod.push({hi,lo:null,paso:2,x:p.x,y:c.nivel+.05+(enJard?.32:0),z:p.z,ry:h(i,Math.round(lx*3),62)*6.28,sHi:s0,tint:'#ffffff'});}
   for(let k=0,lz=P.d/2+.3;lz<P.d/2+2.6;lz+=.62,k++){const p=W(P.front.x+(h(i,k,63)-.5)*.25,lz);piedras.push({x:p.x,y:c.nivel+.08,z:p.z,ry:c.ry+h(k,i,64)*.6,casa:i});}});
  lodItems=lod.map(it=>nature2?it:{...it,hi:it.lo,sHi:it.sLo,lo:null});lodSet=lodInstances(group,{hi:nature2||{},lo:nature},lodItems,{near:it=>umbralDetalle(it.paso||1),capaDe:n=>/tree|pine|palm|birch|willow|stump/i.test(n)?'naturaleza:arboles':'naturaleza:plantas'});}
  // (2026-11-24, Miguel: «que eso solo pasara después del umbral de donde se empieza a generar la neblina»: el árbol pasa a su versión
  // liviana en el primer umbral de la niebla —antes a 40 m— y lo chico —matas, flores, piedras: paso 2— deja de ponerse en el segundo
  // —antes a 30 y 35 m—; niebla-detalle.js)
 // Cercas bajas de madera, buzones y entradas de autos de las casas armadas: cajas en UNA InstancedMesh (con su color).
 // Por mitad de manzana, las casas en orden a lo largo de la calle; cada lote mide su casa más 1,5 m a cada lado. La
 // cerca del frente va a 2 m de la casa (0,5 m antes de la calle), con un paso frente a la puerta y otro frente al
 // garaje; cada casa pone la cerca de su izquierda, y la última también la de su derecha. Postes cada 1,6 m (0,9 m de
 // alto) y dos travesaños. El buzón, a la derecha del paso. No estorban al caminar (son bajas, de adorno).
 // (EL JARDÍN ES DE SU CASA —2026-11-28, Miguel: «jardín de su casa»—: la cerca, el buzón, la entrada de autos, el caminito y lo plantado
 // dentro del lote de una casa llevan su casa —tipo 'casa', id— en el catálogo: quitar la casa se lleva su jardín. Lo plantado fuera de
 // todo lote sigue siendo de la naturaleza. filas: lo que pide catalogo.agregar; refrescarPiezas aplica lo quitado)
 const filas=[],CERO=new THREE.Matrix4().makeScale(0,0,0);
 const piezas=[],postes=new Set();
 if(casas.some(c=>c.spec)){const mitades=new Map();casas.forEach((c,i)=>{if(!planes[i])return;const k=c.manzana+'|'+c.frente;(mitades.get(k)||mitades.set(k,[]).get(k)).push(i);});
  for(const idx of mitades.values()){idx.sort((a,b)=>{const A=casas[a],B=casas[b];return (A.x*Math.cos(A.ry)-A.z*Math.sin(A.ry))-(B.x*Math.cos(B.ry)-B.z*Math.sin(B.ry));});
   idx.forEach((i,n)=>{const c=casas[i],P=planes[i],cs=Math.cos(c.ry),sn=Math.sin(c.ry),y0=c.nivel+.05,L=c.w/2+1.5,zf=P.d/2+2,back=-P.d/2;
    const col=houseColor('marco',P.spec.marco),wood=col.toLowerCase()==='#f5f0e6'?'#f2ede2':col;
    const at=(lx,lz)=>({x:c.x+lx*cs+lz*sn,z:c.z-lx*sn+lz*cs});
    // una caja en coordenadas de la casa (centro lx, ly, lz; medidas sx a lo largo de x de la casa, sz a lo largo de z)
    let parteAhora='cerca';const pc=(lx,ly,lz,sx,sy,sz,color)=>{const p=at(lx,lz);piezas.push({x:p.x,y:y0+ly,z:p.z,ry:c.ry,sx,sy,sz,color,casa:i,parte:parteAhora});};/* (cada caja, de su casa y de su parte: cerca, buzón o entrada —el catálogo, lib/piezas3d.js—) */
    const moderna=['moderna','pabellon','portico','brutalista'].includes(P.spec?.estilo);
    const run=(ax,a0,a1,fix)=>{const len=a1-a0;if(len<.3)return;const n2=Math.max(1,Math.ceil(len/1.6));
     {const p=ax==='x'?at(a0,fix):at(fix,a0),q=ax==='x'?at(a1,fix):at(fix,a1);vallas.push({ax:p.x,az:p.z,bx:q.x,bz:q.z});}
     // (un poste por lugar: donde se juntan dos tramos —el de una casa y el de su vecina— va uno solo; 2026-10-16, medido
     // sin pantalla —validar-triangulos—: 162 postes dobles en la ciudad 1, cajas iguales que titilaban)
     for(let k=0;k<=n2;k++){const a=a0+len*k/n2;
      if(ax==='x'&&Math.abs(fix-zf)<.05&&(Math.abs(a-(P.front.x-.72))<.16||Math.abs(a-(P.front.x+.72))<.16))continue;
      const p=ax==='x'?at(a,fix):at(fix,a),kk=p.x.toFixed(2)+','+(y0+.45).toFixed(2)+','+p.z.toFixed(2);if(postes.has(kk))continue;postes.add(kk);
      const cP=moderna?PALETA.fijo.marco:wood,gp=moderna?.07:.1;
      ax==='x'?pc(a,.45,fix,gp,.9,gp,cP):pc(fix,.45,a,gp,.9,gp,cP);}
     if(moderna){// murete bajo de piedra + 2 barras finas grafito (mejoras-3d/casas.md §14)
      ax==='x'?pc((a0+a1)/2,.18,fix,len,.36,.14,'#b8b2a6'):pc(fix,.18,(a0+a1)/2,.14,.36,len,'#b8b2a6');
      for(const yy of [.60,.85])ax==='x'?pc((a0+a1)/2,yy,fix,len,.045,.045,PALETA.fijo.marco):pc(fix,yy,(a0+a1)/2,.045,.045,len,PALETA.fijo.marco);
     }else{for(const yy of [.35,.72])ax==='x'?pc((a0+a1)/2,yy,fix,len,.07,.045,wood):pc(fix,yy,(a0+a1)/2,.045,.07,len,wood);}};
    // el frente, con sus pasos y dos pilastras arquitectónicas en el acceso peatonal
    const g=P.openings.find(o=>o.kind==='garage'),gaps=[[P.front.x-.7,P.front.x+.7],...(g?[[g.c-g.w/2-.35,g.c+g.w/2+.35]]:[])].sort((p,q)=>p[0]-q[0]);
    for(const sx of [-.72,.72]){const px=P.front.x+sx;pc(px,.51,zf,.24,1.02,.24,'#c4beb2');pc(px,1.05,zf,.30,.06,.30,PALETA.fijo.marco);}
    let a=-L;for(const [g0,g1] of gaps){run('x',a,Math.max(a,g0),zf);a=Math.max(a,g1);}run('x',a,L,zf);
    run('z',back,zf,-L);if(n===idx.length-1)run('z',back,zf,L);
    // jardinera de obra integrada al frente (mejoras-3d/casas.md §13, en el mismo InstancedMesh)
    parteAhora='jardinera';
    const jz=P.d/2+.42,jx0=P.body.x0+.2,jx1=Math.min(P.front.x-1.05,P.body.x1-.2);
    if(jx1-jx0>1.1&&!(g&&jx1>g.c-g.w/2-.3&&jx0<g.c+g.w/2+.3)){
     const jm=(jx0+jx1)/2,jw=jx1-jx0,cJ='#b8b2a6';
     pc(jm,.19,jz+.22,jw,.38,.09,cJ);pc(jx0+.045,.19,jz,.09,.38,.52,cJ);pc(jx1-.045,.19,jz,.09,.38,.52,cJ);pc(jm,.16,jz,jw-.18,.32,.44,'#5b4a3a');}
    // el lote (para pasar por la puerta de la cerca): adentro, de la espalda de la casa a la cerca del frente
    const pin=at(P.front.x,zf-.9),pout=at(P.front.x,zf+.9);lotes.push({i,x:c.x,z:c.z,cs,sn,L,zf,back,pin,pout,front:P.d/2,door:P.front.x,at,y:c.nivel});
    // el buzón: poste, caja del color de la puerta y su banderita
    parteAhora='buzon';const bx=P.front.x+1.15,bz=zf+.3,pd=houseColor('puerta',P.spec.puertaColor);pc(bx,.5,bz,.08,1,.08,'#5e4a3a');pc(bx,1.08,bz,.24,.22,.42,pd);pc(bx+.13,1.2,bz+.08,.02,.16,.08,'#c8402e');
    // la entrada de autos: del portón a la calle
    parteAhora='entrada';if(g){const z0=g.at+.12,z1=P.d/2+2.5;pc(g.c,.015,(z0+z1)/2,g.w+.5,.05,z1-z0,'#a9a397');}});}}
 if(piezas.length){const g=new THREE.BoxGeometry(1,1,1),m=new THREE.MeshStandardMaterial({roughness:.85,flatShading:true}),im=new THREE.InstancedMesh(g,m,piezas.length),o=new THREE.Object3D(),cc=new THREE.Color();
  piezas.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry,0);o.scale.set(p.sx,p.sy,p.sz);o.updateMatrix();im.setMatrixAt(i,o.matrix);im.setColorAt(i,cc.set(p.color));});
  im.castShadow=true;im.receiveShadow=true;im.userData.conDueno=true;group.add(im);own.push(g,m);piezas.forEach((p,i)=>{im.getMatrixAt(i,o.matrix);filas.push({tipo:'casa',id:p.casa,parte:p.parte,piso:0,material:'madera',tri:12,x:Math.round(p.x*10)/10,z:Math.round(p.z*10)/10,clase:'im',im,i,m0:o.matrix.clone(),quitada:false});});}
 // Las piedras del caminito: un cilindro bajo de 7 lados, en instancias.
 if(piedras.length){const g=new THREE.CylinderGeometry(.32,.36,.06,7),m=new THREE.MeshStandardMaterial({color:'#a59c8e',roughness:.95,flatShading:true}),im=new THREE.InstancedMesh(g,m,piedras.length),o=new THREE.Object3D();
  piedras.forEach((p,i)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry,0);o.scale.set(1,1,.85);o.updateMatrix();im.setMatrixAt(i,o.matrix);filas.push({tipo:'casa',id:p.casa,parte:'camino',piso:0,material:'piedra',tri:28,x:Math.round(p.x*10)/10,z:Math.round(p.z*10)/10,clase:'im',im,i,m0:o.matrix.clone(),quitada:false});});im.receiveShadow=true;im.userData.conDueno=true;group.add(im);own.push(g,m);}
 // Troncos y cercas por casillas de 8 m (las consultas son muchas: la gente de la isla las usa para buscar caminos).
 const CK=8,grid=new Map(),cel=(i,j)=>i+','+j,add=(o,x0,z0,x1,z1)=>{for(let i=Math.floor(x0/CK);i<=Math.floor(x1/CK);i++)for(let j=Math.floor(z0/CK);j<=Math.floor(z1/CK);j++){const k=cel(i,j);(grid.get(k)||grid.set(k,[]).get(k)).push(o);}};
 for(const t of troncos)add({t},t.x-1,t.z-1,t.x+1,t.z+1);
 for(const v of vallas)add({v},Math.min(v.ax,v.bx)-1,Math.min(v.az,v.bz)-1,Math.max(v.ax,v.bx)+1,Math.max(v.az,v.bz)+1);
 const segD2=(v,x,z)=>{const dx=v.bx-v.ax,dz=v.bz-v.az,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-v.ax)*dx+(z-v.az)*dz)/l2)),px=v.ax+dx*t-x,pz=v.az+dz*t-z;return px*px+pz*pz;};
 function collide(x,z,r=.3){const L=grid.get(cel(Math.floor(x/CK),Math.floor(z/CK)));if(!L)return false;
  for(const o of L){if(o.t){if((o.t.x-x)**2+(o.t.z-z)**2<(r+.35)**2)return true;}else if(segD2(o.v,x,z)<(r+.06)**2)return true;}return false;}
 const loteDe=(x,z)=>{for(const l of lotes){const dx=x-l.x,dz=z-l.z,lx=dx*l.cs-dz*l.sn,lz=dx*l.sn+dz*l.cs;if(Math.abs(lx)<l.L&&lz>l.back&&lz<l.zf)return l;}return null;};
 // (lo plantado —los items del nivel de detalle—: el del lote de una casa es su jardín; el resto, naturaleza)
 lodItems.forEach((it,k)=>{const l=loteDe(it.x,it.z),arbol=/tree|pine|palm|birch|willow|stump/i.test(it.hi||it.lo||'');Object.assign(it,l?{tipo:'casa',id:l.i,parte:'jardin'}:{tipo:'naturaleza',id:k,parte:arbol?'arboles':'plantas'},{piso:0,material:it.hi||it.lo||'',tri:0,clase:'lod',quitada:false});filas.push(it);});
 const refrescarPiezas=()=>{const tocadas=new Set(),m=new THREE.Matrix4();for(const f of filas)if(f.clase==='im'){f.im.getMatrixAt(f.i,m);const es=m.elements[0]===0&&m.elements[5]===0&&m.elements[10]===0;if(es!==!!f.quitada){f.im.setMatrixAt(f.i,f.quitada?CERO:f.m0);tocadas.add(f.im);}}for(const im of tocadas)im.instanceMatrix.needsUpdate=true;lodSet?.refrescar();};
 return {group,count:casas.length,piezas:filas,refrescarPiezas,
  // El detalle del jardín según dónde está la cámara.
  update(cx,cz,lejos=Infinity){lodSet?.update(cx,cz,false,lejos);},get lod(){return lodSet;},
  // lo que la oclusión desde la calle da por tapado no se pone (fn(x, z, alto) o null: todo)
  setVisiblesFuera(fn){lodSet?.setVe?.(fn);},
  // los árboles del jardín se pueden ocultar (la vista de arriba, 2026-10-18)
  setArboles(on){lodSet?.setVisible?.(n=>/tree|pine|palm|birch|willow/i.test(n),on);},
  // Lo que estorba al caminar: los troncos y las cercas (las paredes de las casas son de vivienda3d.js o de la isla).
  collide,
  // Por dónde entrar o salir de un lote: si from y to no están en el mismo lote, los puntos de afuera y de adentro del
  // paso de la puerta de la cerca que hay que cruzar (en orden), o null.
  // Un punto libre en el patio de adelante de un lote a menos de `lejos` m de p (para que los vecinos visiten
  // jardines): entre los canteros y la cerca, fuera del caminito. r: el azar a usar.
  jardin(r,p,lejos=140){const cerca=lotes.filter(l=>Math.hypot(l.x-p.x,l.z-p.z)<lejos);
   for(let k=0;k<10&&cerca.length;k++){const l=cerca[Math.floor(r()*cerca.length)],lx=-l.L+.8+r()*(2*l.L-1.6),lz=l.front+.95+r()*Math.max(.1,l.zf-l.front-1.55);
    if(Math.abs(lx-l.door)<.9)continue;const q=l.at(lx,lz);if(!collide(q.x,q.z,.4))return {x:q.x,z:q.z};}return null;},
  portal(from,to){const A=loteDe(from.x,from.z),B=loteDe(to.x,to.z);if(A===B)return null;const out=[];if(A)out.push(A.pin,A.pout);if(B)out.push(B.pout,B.pin);return out;},
  dispose(){for(const o of own)o.dispose?.();}};
}
