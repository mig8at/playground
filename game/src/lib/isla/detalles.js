// LOS DETALLES DE LAS CASAS, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearDetalles(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearDetalles(X){
 // ---------- Detalles de las casas (todo con cajas, para que siga siendo low poly) ----------
 // Zócalo, esquineros y franja bajo el techo; marcos, alféizares y postigos en las ventanas; marco de la puerta, farol
 // al lado (de noche se enciende) y macetas; cumbrera oscura en el techo. Las de playa, además, un porche sobre la terraza.
 const trims=[],woodBits=[],lanterns=[],pots=[],leaves_=[],TRIM='#f4efe6',SHUT=['#2f6f73','#3f5f8f','#a8473a','#6b8f4e','#7a5a8a','#c08a3a'];
 const frontWin=(h,wx,wy,sh)=>{const z=h.d/2;trims.push(X.piece(h,wx,wy+.47,z+.04,1.1,.08,.06,TRIM),X.piece(h,wx,wy-.47,z+.07,1.22,.08,.16,TRIM),X.piece(h,wx-.51,wy,z+.04,.08,.94,.06,TRIM),X.piece(h,wx+.51,wy,z+.04,.08,.94,.06,TRIM));
  if(sh)trims.push(X.piece(h,wx-.8,wy,z+.05,.44,.98,.05,sh),X.piece(h,wx+.8,wy,z+.05,.44,.98,.05,sh));};
 const sideWin=(h,side,wz,wy,sh)=>{const x=side*h.w/2,o=side*.04;trims.push(X.piece(h,x+o,wy+.47,wz,.06,.08,1.1,TRIM),X.piece(h,x+side*.07,wy-.47,wz,.16,.08,1.22,TRIM),X.piece(h,x+o,wy,wz-.51,.06,.94,.08,TRIM),X.piece(h,x+o,wy,wz+.51,.06,.94,.08,TRIM));
  if(sh)trims.push(X.piece(h,x+side*.05,wy,wz-.8,.05,.98,.44,sh),X.piece(h,x+side*.05,wy,wz+.8,.05,.98,.44,sh));};
 for(const h of X.houses){if(h.casaIdx!=null)continue;const W=h.w,D=h.d,H=h.hw,dx=h.door,beach=h.kind==='playa',sh=SHUT[Math.floor(X.hash01(h.x+3,h.z)*SHUT.length)],plinth='#7d6a58';
  trims.push(X.piece(h,0,.18,D/2+.02,W+.04,.36,.05,plinth),X.piece(h,0,.18,-D/2-.02,W+.04,.36,.05,plinth),X.piece(h,W/2+.02,.18,0,.05,.36,D+.04,plinth),X.piece(h,-W/2-.02,.18,0,.05,.36,D+.04,plinth));
  for(const a of [-1,1])for(const b of [-1,1])trims.push(X.piece(h,a*W/2,H/2,b*D/2,.2,H,.2,TRIM));
  trims.push(X.piece(h,0,H-.09,D/2+.04,W+.12,.18,.08,TRIM),X.piece(h,0,H-.09,-D/2-.04,W+.12,.18,.08,TRIM));
  trims.push(X.piece(h,dx-X.DW/2-.06,1.1,D/2+.04,.12,2.2,.08,TRIM),X.piece(h,dx+X.DW/2+.06,1.1,D/2+.04,.12,2.2,.08,TRIM),X.piece(h,dx,2.28,D/2+.05,X.DW+.32,.16,.1,TRIM));
  for(let f=0;f<h.floors;f++){const y=f*X.FH+1.45;frontWin(h,W*.24,y,sh);if(f)frontWin(h,dx,y,sh);sideWin(h,1,0,y,sh);sideWin(h,-1,D*.2,y,sh);}if(h.floors===1&&W>6)frontWin(h,dx,H-.75,null);
  if(h.floors>1)trims.push(X.piece(h,0,X.FH,D/2+.04,W+.08,.14,.08,TRIM),X.piece(h,0,X.FH,-D/2-.04,W+.08,.14,.08,TRIM));
  trims.push(X.piece(h,0,H+(beach?1.4:1.9)+.03,0,W+.8,.14,.24,'#5e4a3a'));
  lanterns.push(X.piece(h,dx+X.DW/2+.4,2.05,D/2+.14,.16,.26,.16));
  for(const s2 of [-1,1]){const px=dx+s2*(X.DW/2+.6),pz=D/2+(beach?.45:.4);pots.push(X.piece(h,px,beach?-.1+.18:.18,pz,.34,.36,.34,'#b5643c'));leaves_.push({...X.at(h,px,(beach?-.1:0)+.55,pz),s:.28});}
  if(beach){const top=-.1,fz=D/2+2.15,wood='#c9a477',rail='#efe6d6';
   for(const a of [-1,1]){woodBits.push(X.piece(h,a*(W/2-.12),top+1.25,fz-.05,.16,2.5,.16,wood));woodBits.push(X.piece(h,a*(W/2-.08),top+.9,D/2+1.1,.08,.08,2.2,rail));
    for(let z=D/2+.4;z<fz;z+=.55)woodBits.push(X.piece(h,a*(W/2-.08),top+.45,z,.06,.9,.06,rail));}
   // Baranda del frente, con el hueco del escalón frente a la puerta.
   const gap=[dx-.8,dx+.8];for(const [x0,x1] of [[-W/2+.1,gap[0]],[gap[1],W/2-.1]]){if(x1-x0<.3)continue;woodBits.push(X.piece(h,(x0+x1)/2,top+.9,fz,x1-x0,.08,.08,rail));for(let x=x0+.25;x<x1;x+=.55)woodBits.push(X.piece(h,x,top+.45,fz,.06,.9,.06,rail));}
   // Techito del porche.
   trims.push(X.piece(h,0,top+2.55,D/2+1.15,W+.4,.1,2.5,h.roof));}
 }
 // Las fincas del paquete: camino de piedras hasta la puerta, farol, macetas y buzón.
 const stones=[];
 for(const h of X.houses.filter(k=>k.kind==='afueras'&&k.casaIdx==null)){const z0=h.d/2+1.3,sh=SHUT[Math.floor(X.hash01(h.x,h.z+5)*SHUT.length)];
  for(let i=0;i<6;i++){const p=X.at(h,h.door+(X.hash01(h.x+i,h.z)-.5)*.5,0,z0+i*1.1);stones.push({...p,y:X.height(p.x,p.z)+.03,sx:.75,sy:.08,sz:.6,ry:p.ry+i*.7});}
  const m=X.at(h,2.4,0,z0+6.2),mh=X.height(m.x,m.z);woodBits.push({...m,y:mh+.55,sx:.1,sy:1.1,sz:.1,color:'#6b4e36'},{...m,y:mh+1.15,sx:.3,sy:.25,sz:.45,color:sh});}
 X.inst(X.box,new THREE.MeshStandardMaterial({roughness:.75,flatShading:true}),[...trims,...pots],X.put);
 X.inst(X.box,new THREE.MeshStandardMaterial({roughness:.85}),woodBits.map(b=>({...b,color:b.color||'#c9a477'})),X.put);
 X.inst(X.box,X.lampMat,lanterns,X.put);
 X.inst(new THREE.DodecahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:'#5f8f45',roughness:.9,flatShading:true}),leaves_,(o,p)=>{o.position.set(p.x,p.y,p.z);o.scale.setScalar(p.s);});
 X.inst(new THREE.CylinderGeometry(.5,.55,1,7),new THREE.MeshStandardMaterial({color:'#9c9488',roughness:.95,flatShading:true}),stones,X.put);
 X.own.push(X.prism,X.box,X.windowMat,X.lampMat);
 // Los edificios del paquete: cada uno con su paleta, apoyado en el punto más alto de su base y con un cimiento de
 // piedra hasta el más bajo (para no flotar en una ladera).
 if(X.buildings){const mats=new Map(),found=new THREE.MeshStandardMaterial({color:'#8f8070',roughness:.9}),
  // El de columnas (la alcaldía) viene sin coordenadas de textura: va en piedra clara, de un solo color.
  plain=new THREE.MeshStandardMaterial({color:'#e9dfcb',roughness:.8,flatShading:true});X.own.push(found,plain);
  for(const h of X.modelHouses){if(!mats.has(h.tex)){const m=new THREE.MeshStandardMaterial({map:X.buildings.textures[h.tex],roughness:.85});mats.set(h.tex,m);X.own.push(m);}
   const obj=X.buildings.models[h.model].clone(true);
obj.traverse(o=>{if(o.isMesh){o.material=o.geometry.attributes.uv?mats.get(h.tex):plain;o.castShadow=true;o.receiveShadow=true;}});
   obj.scale.setScalar(X.BUILDING_SCALE);obj.position.set(-h.ox,0,-h.oz);const g=new THREE.Group();g.add(obj);g.position.set(h.x,h.base,h.z);g.rotation.y=h.ry;X.group.add(g);
   const drop=h.base-(h.lo-1),f=new THREE.Mesh(X.box,found);f.scale.set(h.w*.97,drop,h.d*.97);f.position.set(h.x,h.base-drop/2,h.z);f.rotation.y=h.ry;f.receiveShadow=true;X.group.add(f);}}
 // Choques de las casas: las paredes bloquean (con un margen para el cuerpo), por la puerta se pasa, y adentro se camina.
 const local=(h,x,z)=>{const dx=x-h.x,dz=z-h.z;return [dx*Math.cos(h.ry)-dz*Math.sin(h.ry),dx*Math.sin(h.ry)+dz*Math.cos(h.ry)];};
 const inModel=(x,z)=>X.modelHouses.some(h=>{const [lx,lz]=local(h,x,z);return Math.abs(lx)<h.w/2+.35&&Math.abs(lz)<h.d/2+.35;});
 // feet: la altura de los pies (la del jugador). Sin ella (la gente de la isla) se camina sólo por la planta baja y sin
 // mirar muebles ni barandas.
 const inHouse=(x,z,feet)=>inModel(x,z)||X.houses.some(h=>{const [lx,lz]=local(h,x,z),R=.35,W=h.w/2,D=h.d/2,rel=feet===undefined?0:feet-h.base;
  if(!(Math.abs(lx)<W+R&&Math.abs(lz)<D+R))return false;              // afuera
  if(Math.abs(lx)<W-X.T-R&&Math.abs(lz)<D-X.T-R){                          // adentro: muebles, escalera y barandas
   if(feet===undefined)return false;return h.obst.some(o=>lx>o.x0-R&&lx<o.x1+R&&lz>o.z0-R&&lz<o.z1+R&&rel<o.y1-.3&&rel+1>o.y0);}
  if(lz>D-X.T-R-.05&&Math.abs(lx-h.door)<X.DW/2-R*.45&&rel<1.6)return false; // por la puerta (sólo en planta baja)
  return true;});
 // El piso dentro de una casa: planta baja, el primer piso (menos el hueco) o la escalera; el más alto a menos de 45 cm de los pies.
 const insideFloor=(h,lx,lz,feet)=>{const lim=(feet===undefined?h.base:feet)+.45;let best=h.base;if(h.floors<2)return best;const st=X.stairOf(h);
  const inStrip=lx>=st.x0-.02&&lx<=st.x1+.02,hole=inStrip&&lz>st.hz&&lz<st.z1;if(!hole&&h.base+X.FH<=lim)best=h.base+X.FH;
  if(inStrip&&lz>=st.z0&&lz<=st.z1+.05){const s2=h.base+Math.min(1,Math.max(0,(lz-st.z0)/st.run))*X.FH;if(s2<=lim&&s2>best)best=s2;}return best;};
 // El piso: adentro de una casa (o en su terraza o escalón), el de la casa.
 const houseFloor=(x,z)=>{for(const h of X.houses){const [lx,lz]=local(h,x,z);if(Math.abs(lx)<h.w/2&&Math.abs(lz)<h.d/2)return {h,inside:true};
  if(h.kind==='playa'?(Math.abs(lx)<h.w/2&&lz>=h.d/2&&lz<h.d/2+2.2):(Math.abs(lx-h.door)<(X.DW+.4)/2&&lz>=h.d/2&&lz<h.d/2+1.2))return {h,inside:false};}return null;};

 return {houseFloor,inHouse,local,insideFloor};}
