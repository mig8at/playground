// LOS PINOS, LOS ÁRBOLES REDONDOS Y LAS PALMERAS, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearArboles(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearArboles(X){
 // ---------- Pinos, árboles redondos y palmeras ----------
 const pines=[],round=[],palms=[],fronds=[],span=X.reach*2;
 // Lejos de la carretera y de sus franjas (1,5 m más allá del borde); las franjas quedan libres para las casas.
 const okTree=(x,z,h)=>X.beyond(x,z)<-6&&X.outside(x,z)>5&&h>.9&&!X.nearHouse(x,z,8)&&!X.inPlot(x,z,3)&&X.offRoad(x,z);
 // La alameda: por el borde de afuera de cada franja, un árbol cada ~13 m (pinos arriba de 12 m, árboles de copa abajo),
 // alternando los lados; donde un lado no tiene franja, del borde de la carretera.
 const alameda=[];for(const R of X.roads){let acc=0,next=6;for(let i=1;i<R.P.length;i++){const [ax,az]=R.P[i-1],[bx,bz]=R.P[i],L=Math.hypot(bx-ax,bz-az);acc+=L;if(acc<next)continue;next=acc+11+X.r()*5;
  const nx=-(bz-az)/(L||1),nz=(bx-ax)/(L||1);for(const sgn of [1,-1]){if(X.r()<.25)continue;const w=R.IZ?(sgn>0?R.IZ[i]:R.DE[i]):0,o=(R.RW||X.ROAD_W)/2+(w?w+.8:1.6),x=bx+nx*sgn*o,z=bz+nz*sgn*o,h=X.height(x,z);
   if(X.beyond(x,z)>-4||X.outside(x,z)<3||X.roads.some(Q=>Q.rot&&Math.hypot(x-Q.rot.x,z-Q.rot.z)<Q.rot.R+4)||X.roadAt(x,z).d<X.ROAD_W/2+1||X.enLote(x,z))continue;/* ni sobre otra calle (en la grilla, la de al lado) */alameda.push({x,y:h,z,alta:R.H[i]>12});}}
  // Un árbol en la isla del medio de la rotonda.
  if(R.rot)alameda.push({x:R.rot.x,y:R.rot.h+.07+X.CURB_H,z:R.rot.z,alta:false});}
 for(const t of alameda){const s=.75+X.r()*.35;if(t.alta)pines.push({x:t.x,y:t.y-.2,z:t.z,sx:s,sy:s*(1+X.r()*.3),sz:s,color:['#3f6b3a','#4a7a42','#365f33'][Math.floor(X.r()*3)]});else round.push({x:t.x,y:t.y,z:t.z,s,color:['#7fa64a','#6b9a40','#8fb252'][Math.floor(X.r()*3)]});}
 for(let k=0;k<6000&&pines.length<1200;k++){const x=X.x0+X.r()*span,z=X.z0+X.r()*span,h=X.height(x,z);if(!okTree(x,z,h)||h<6||h>X.peakMax*.62)continue;
  const g=(X.height(x+2,z)-X.height(x-2,z))**2+(X.height(x,z+2)-X.height(x,z-2))**2;if(g>9||X.fbm(x*.02,z*.02,2)<.4)continue;
  const s=.8+X.r()*.9;pines.push({x,y:h-.2,z,sx:s,sy:s*(.9+X.r()*.5),sz:s,color:['#3f6b3a','#4a7a42','#365f33'][Math.floor(X.r()*3)]});}
 for(let k=0;k<6000&&round.length<260;k++){const x=X.x0+X.r()*span,z=X.z0+X.r()*span,h=X.height(x,z);if(!okTree(x,z,h)||h>6||X.fbm(x*.03+5,z*.03,2)<.45)continue;
  const s=.8+X.r()*.7;round.push({x,y:h,z,s,color:['#7fa64a','#6b9a40','#8fb252'][Math.floor(X.r()*3)]});}
 for(let k=0;k<8000&&palms.length<90;k++){const x=X.x0+X.r()*span,z=X.z0+X.r()*span,h=X.height(x,z);if(X.beyond(x,z)>-6||X.outside(x,z)<8||h<.15||h>1.6||X.nearHouse(x,z,6)||X.I.mountain(Math.atan2(z-X.cz,x-X.cx))>.25)continue;
  const s=.85+X.r()*.4,lean=(X.r()-.5)*.5,ry=X.r()*Math.PI*2;palms.push({x,y:h,z,sx:s,sy:s,sz:s,ry,lean});for(let f=0;f<6;f++)fronds.push({x:x+Math.sin(ry)*lean*7*s,y:h+7*s,z:z+Math.cos(ry)*lean*7*s,ry:f*Math.PI/3+ry,s});}
 // Sin árboles por ahora (ISLA3D.arboles), para validar el terreno, las calles y los lotes.
 if(!X.ISLA3D.arboles){pines.length=0;round.length=0;palms.length=0;fronds.length=0;}
 const inst=(geo,mat,items,build)=>{if(!items.length)return null;const m=new THREE.InstancedMesh(geo,mat,items.length),o=new THREE.Object3D(),cc=new THREE.Color();items.forEach((it,i)=>{o.rotation.set(0,0,0);o.scale.set(1,1,1);build(o,it);o.updateMatrix();m.setMatrixAt(i,o.matrix);if(it.color)m.setColorAt(i,cc.set(it.color));});m.castShadow=true;m.receiveShadow=true;X.group.add(m);X.own.push(geo,mat);return m;};
 const cone=new THREE.ConeGeometry(2.2,7,7);cone.translate(0,5.2,0);const trunk=new THREE.CylinderGeometry(.25,.35,2.2,6);trunk.translate(0,1.1,0);
 inst(cone,new THREE.MeshStandardMaterial({roughness:.9,flatShading:true}),pines,(o,p)=>{o.position.set(p.x,p.y,p.z);o.scale.set(p.sx,p.sy,p.sz);});
 // Con el paquete de naturaleza, los árboles de los prados son los suyos (los pinos siguen siendo los de acá).
 const roundHere=X.nature?[]:round;
 inst(trunk,new THREE.MeshStandardMaterial({color:'#5b4330',roughness:.9}),[...pines,...roundHere.map(t=>({...t,sx:t.s*1.2,sy:t.s*1.4,sz:t.s*1.2}))],(o,p)=>{o.position.set(p.x,p.y,p.z);o.scale.set(p.sx,p.sy,p.sz);});
 inst(new THREE.IcosahedronGeometry(2.4,0),new THREE.MeshStandardMaterial({roughness:.9,flatShading:true}),roundHere.flatMap((t,i)=>[0,1,2].map(k=>({x:t.x+(k-1)*1.3*t.s,y:t.y+(3.6+(k%2)*1.2)*t.s,z:t.z+((k*7+i)%3-1)*1.1*t.s,s:t.s*(1-.15*(k%2)),color:t.color}))),(o,p)=>{o.position.set(p.x,p.y,p.z);o.scale.setScalar(p.s);});
 return {round,span,palms,fronds,inst};}
