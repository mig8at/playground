// LA NATURALEZA DE LOS PRADOS, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearNaturaleza(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {liftFor} from '../sitting3d.js';
import {LOWPOLY} from '../downtown3d.js';

export function crearNaturaleza(X){
 // ---------- Naturaleza: árboles de los prados, arbustos, pasto y rocas (paquete de naturaleza, con su propio azar) ----------
 const rocks=[];
 if(X.nature){const nr=X.rng(X.map.seed*733+41),TREES=[['Tree1',4.1],['Tree2',4.98],['Tree3',4.08],['Tree4',6.85]],TINT=['#ffffff','#eef6dc','#f6f0cf','#dfeccb','#fff3d8','#e6f0c4'];
  const byModel=(list,names,mk)=>names.forEach((n,i)=>X.plantar(X.nature,Array.isArray(n)?n[0]:n,list.filter((t,k)=>k%names.length===i).map(t=>mk(t,n)),X.group));
  byModel(X.round,TREES,(t,[n,h])=>({x:t.x,y:t.y-.1,z:t.z,ry:X.hash01(t.x,t.z)*6.28,s:(5.5+2.5*t.s)/h,tint:TINT[Math.floor(X.hash01(t.z,t.x)*TINT.length)]}));
  // Arbustos y pasto en los prados (no en la playa ni en la montaña alta).
  const bushes=[],tufts=[];for(let k=0;k<12000&&(bushes.length<320||tufts.length<900);k++){const x=X.x0+nr()*X.span,z=X.z0+nr()*X.span,h=X.height(x,z);
   if(X.beyond(x,z)>-5||X.outside(x,z)<4||h<.9||h>9||X.nearHouse(x,z,5)||X.inPlot(x,z,1))continue;const it={x,y:h-.05,z,ry:nr()*6.28};
   if(nr()<.27){if(bushes.length<320)bushes.push({...it,s:1+nr()*.9});}else if(tufts.length<900)tufts.push({...it,s:2.6+nr()*1.6});}
  byModel(bushes,['Bush1','Bush2','Bush3'],t=>t);
  ['Grass1','Grass2','Grass3'].forEach((n,i)=>X.plantar(X.nature,n,tufts.filter((t,k)=>k%3===i),X.group,{shadow:false}));
  // Rocas: muchas en las laderas de los cerros (más grandes arriba) y unas pocas en la orilla de la playa. No se atraviesan.
  for(let k=0;k<9000&&rocks.length<260;k++){const x=X.x0+nr()*X.span,z=X.z0+nr()*X.span,h=X.height(x,z);if(X.beyond(x,z)>-3||X.outside(x,z)<6||X.nearHouse(x,z,9)||X.inPlot(x,z,2))continue; // lejos de las casas: ninguna roca frente a una puerta
   const beach=h>.08&&h<.6,slope=h>5;if(!(beach&&nr()<.18||slope&&nr()<.5))continue;const s=beach?.4+nr()*.6:.7+nr()*1.6*Math.min(1,h/30)+nr()*.5;
   rocks.push({x,y:h-.25*s,z,ry:nr()*6.28,s,r:1.05*s});}
  byModel(rocks,['Rock1','Rock2','Rock3'],t=>t);}
 // Con el paquete de cultivos, las palmeras son las suyas (dos tamaños); sin él, las de tronco y hojas.
 if(X.plants?.PalmTree_4){X.plantar(X.plants,'PalmTree_4',X.palms.filter((p,i)=>i%3).map(p=>({x:p.x,y:p.y-.05,z:p.z,ry:p.ry,s:2.3*p.sx})),X.group);
  X.plantar(X.plants,'PalmTree_3',X.palms.filter((p,i)=>!(i%3)).map(p=>({x:p.x,y:p.y-.05,z:p.z,ry:p.ry,s:2.6*p.sx})),X.group);X.palms.length=0;X.fronds.length=0;
  // Pasto alto y flores por los prados (no en la montaña ni en la playa).
  const tufts=[],flowers=[];for(let k=0;k<9000&&(tufts.length<900||flowers.length<380);k++){const x=X.x0+X.pr()*X.span,z=X.z0+X.pr()*X.span,h=X.height(x,z);
   if(X.beyond(x,z)>-6||X.outside(x,z)<5||h<1||h>7||X.nearHouse(x,z,4)||X.inPlot(x,z,1))continue;const it={x,y:h-.03,z,ry:X.pr()*6.28,s:1.3+X.pr()*.6};
   if(X.fbm(x*.05+9,z*.05,2)>.55){if(flowers.length<380)flowers.push(it);}else if(tufts.length<900)tufts.push(it);}
  X.plantar(X.plants,'Grass_3',tufts.filter((t,i)=>i%2),X.group,{shadow:false});X.plantar(X.plants,'Grass_2',tufts.filter((t,i)=>!(i%2)),X.group,{shadow:false});
  X.plantar(X.plants,'Flower_4',flowers.filter((t,i)=>i%2),X.group,{shadow:false});X.plantar(X.plants,'Flower_3',flowers.filter((t,i)=>!(i%2)),X.group,{shadow:false});}
 const palmTrunk=new THREE.CylinderGeometry(.18,.3,7.2,7);palmTrunk.translate(0,3.6,0);
 X.inst(palmTrunk,new THREE.MeshStandardMaterial({color:'#8a6c4c',roughness:.9,flatShading:true}),X.palms,(o,p)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(Math.cos(p.ry)*p.lean,0,-Math.sin(p.ry)*p.lean);o.scale.set(p.sx,p.sy,p.sz);});
 const frond=new THREE.BoxGeometry(.7,.06,3.4);frond.translate(0,0,1.6);
 X.inst(frond,new THREE.MeshStandardMaterial({color:'#5f9a46',roughness:.8,flatShading:true}),X.fronds,(o,f)=>{o.position.set(f.x,f.y,f.z);o.rotation.set(.35,f.ry,0,'YXZ');o.scale.setScalar(f.s);});

 // Rocas salientes en la pared del borde.
 const crags=[];for(let k=0;k<90;k++){const i=Math.floor(X.r()*X.N),ri=1+Math.floor(X.r()*(X.SK.length-2)),[x,y,z]=X.skirt[i][ri],a=i/X.N*Math.PI*2;crags.push({x:x+Math.cos(a)*1.5,y,z:z+Math.sin(a)*1.5,s:2+X.r()*4,ry:X.r()*6,color:['#7a5638','#6b4a33','#8a6646'][Math.floor(X.r()*3)]});}
 X.inst(new THREE.DodecahedronGeometry(1,0),new THREE.MeshStandardMaterial({roughness:.95,flatShading:true}),crags,(o,c2)=>{o.position.set(c2.x,c2.y,c2.z);o.rotation.set(c2.ry,c2.ry*1.7,0);o.scale.set(c2.s*1.3,c2.s*.7,c2.s);});
 // Los modelos de las casas: paredes (con cimiento hacia abajo, para no flotar en una ladera), techo a dos aguas, puerta,
 // ventanas que se encienden de noche, terraza en las de playa y chimenea en las de afuera.
 const prism=new THREE.BufferGeometry();
 {const v=[[-.5,0,-.5],[.5,0,-.5],[0,1,-.5],[-.5,0,.5],[.5,0,.5],[0,1,.5]],f=[[0,2,1],[3,4,5],[0,3,5],[0,5,2],[1,2,5],[1,5,4]],p=[];for(const t of f)for(const i of t)p.push(...v[i]);
  prism.setAttribute('position',new THREE.Float32BufferAttribute(p,3));prism.computeVertexNormals();}
 const at=(h,lx,ly,lz)=>({x:h.x+lx*Math.cos(h.ry)+lz*Math.sin(h.ry),y:h.base+ly,z:h.z-lx*Math.sin(h.ry)+lz*Math.cos(h.ry),ry:h.ry});
 const box=new THREE.BoxGeometry(1,1,1),windowMat=new THREE.MeshStandardMaterial({color:'#3d5266',roughness:.2,emissive:'#ffd28a',emissiveIntensity:0});
 const lampMat=new THREE.MeshStandardMaterial({color:'#fff4dc',emissive:'#ffd9a0',emissiveIntensity:.3});
 const put=(o,p)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry,0);o.scale.set(p.sx,p.sy,p.sz);};
 const piece=(h,lx,ly,lz,sx,sy,sz,color)=>({...at(h,lx,ly,lz),sx,sy,sz,color});
 // Paredes huecas (20 cm) con el vano de la puerta: atrás, costados, y adelante a los dos lados de la puerta y encima.
 // Las de dos pisos: losa intermedia con el hueco de la escalera (recta, contra la pared izquierda, sube hacia el frente).
 const seats=[],sleeps=[],screens=[],T=.2,DW=1.0,DH=2.2,FK=.52,walls=[],stone=[],wood=[],beds=[],pillows=[],steps=[],rails=[],ceilings=[],furn={},doorsH=[];
 // Medidas reales (2026-10-15): 1,2 m de ancho, 16 peldaños de 17,5 × 28 cm para los 2,8 m del piso (antes 0,95 m y 9
 // peldaños de 31 cm). El hueco de la losa empieza donde quedan 2,1 m libres sobre el peldaño (hz).
 // (en una casa corta el tramo se acorta lo justo para dejar 1 m libre arriba: la huella baja de 28 cm)
 const STAIR_W=1.2,STEPS=16,stairOf=h=>{const x0s=-h.w/2+T,z0=-h.d/2+T+.25,run=Math.max(STEPS*.22,Math.min(STEPS*.28,h.d-2*T-.25-1));return {x0:x0s,x1:x0s+STAIR_W,z0,z1:z0+run,run,hz:z0+run*Math.max(0,(X.FH-.16-2.1)/X.FH)};};
 const ROT={front:0,back:Math.PI,left:-Math.PI/2,right:Math.PI/2};
 // Un mueble del paquete: lo pone (instancias) y, si estorba, guarda su rectángulo para los choques (coordenadas de la casa).
 // center: (lx,lz) es el centro de su caja y no su origen. Cada silla queda como asiento para la gente que entra.
 const fur=(h,name,lx,ly,lz,rot,block=true,center=false)=>{const m=X.furniture?.[name];if(!m)return;const sc=m.scale||FK,b=m.box,c=Math.cos(rot),s2=Math.sin(rot),
   ox=center?(b.max.x+b.min.x)/2*sc:0,oz=center?(b.max.z+b.min.z)/2*sc:0,p=at(h,lx-(ox*c+oz*s2),ly,lz-(-ox*s2+oz*c));(furn[name]||(furn[name]=[])).push({x:p.x,y:p.y,z:p.z,ry:h.ry+rot,s:sc});
  if(/Chair/.test(name)){const q=at(h,lx,ly,lz);seats.push({x:q.x,y:q.y,z:q.z,yaw:h.ry+rot,lift:liftFor((b.max.y-b.min.y)*sc),ap:-.55,by:null,house:h});}
  if(!block)return;const bw=(b.max.x-b.min.x)*sc,bd=(b.max.z-b.min.z)*sc,turned=Math.abs(Math.sin(rot))>.5,hw2=(turned?bd:bw)/2,hd2=(turned?bw:bd)/2;
  h.obst.push({x0:lx-hw2,x1:lx+hw2,z0:lz-hd2,z1:lz+hd2,y0:ly,y1:ly+(b.max.y-b.min.y)*sc});};
 // Escritorio con computador contra la pared de adelante, a la derecha de la puerta (por la trama, en toda casa):
 // monitor mirando a la silla de oficina. Si no cabe, va el estante de siempre.
 const deskAt=(h,dx,xi1,zi1)=>{const m=X.furniture?.Desk;if(!m)return false;const sc=m.scale||FK,b=m.box,dw=(b.max.x-b.min.x)*sc,dd=(b.max.z-b.min.z)*sc,x=dx+DW/2+.3+dw/2,z=zi1-dd/2-.02;
  if(x+dw/2>xi1-.55)return false;fur(h,'Desk',x,.06,z,ROT.back,true,true);fur(h,'OfficeChair',x,.06,z-.85,0,false,true);
  const top=.06+b.max.y*sc,mz=z+.12;screens.push(piece(h,x,top+.01,mz,.24,.02,.16,'#2a2d30'),piece(h,x,top+.08,mz+.02,.05,.14,.04,'#2a2d30'),piece(h,x,top+.32,mz,.58,.36,.04,'#1c1f22'),piece(h,x,top+.32,mz-.022,.53,.31,.005,'#3d78a8'));return true;};
 // Cada cama de planta baja queda para dormir (citizens3d.js): pies hacia +z de la casa, costados libres a ±1,12 m.
 const bed=(h,lx,ly,lz,color)=>{if(ly===0){const q=at(h,lx,0,lz);sleeps.push({x:q.x,z:q.z,top:h.base+.45,yaw:h.ry,by:null,house:h,sides:[at(h,lx+1.12,0,lz),at(h,lx-1.12,0,lz)]});}beds.push(piece(h,lx,ly+.25,lz,1.5,.4,2.1,color));pillows.push(piece(h,lx,ly+.5,lz-.78,1.3,.14,.38,'#f3efe8'));wood.push(piece(h,lx,ly+.55,lz-1.06,1.6,1.1,.08,'#7a5a3a'));h.obst.push({x0:lx-.8,x1:lx+.8,z0:lz-1.1,z1:lz+1.05,y0:ly,y1:ly+1});};
 for(const h of X.houses){const W=h.w,D=h.d,H=h.hw,dx=h.door,c0=h.wall,two=h.floors>1,xi0=-W/2+T,xi1=W/2-T,zi0=-D/2+T,zi1=D/2-T;h.obst=[];
  walls.push(piece(h,0,H/2,-D/2+T/2,W,H,T,c0),piece(h,-W/2+T/2,H/2,0,T,H,D,c0),piece(h,W/2-T/2,H/2,0,T,H,D,c0));
  const l1=(dx-DW/2)+W/2,l2=W/2-(dx+DW/2);walls.push(piece(h,-W/2+l1/2,H/2,D/2-T/2,l1,H,T,c0),piece(h,W/2-l2/2,H/2,D/2-T/2,l2,H,T,c0),piece(h,dx,(DH+H)/2,D/2-T/2,DW,H-DH,T,c0));
  // Cimiento hasta el punto más bajo del terreno, y un escalón (o la terraza) frente a la puerta.
  // (Una casa dentro de un modelo, casaIdx: sólo el interior; el cimiento, el escalón, el techo y los adornos de afuera
  // son del modelo.)
  const drop=h.base-(h.lo-1.6);if(h.casaIdx==null)stone.push(piece(h,0,-drop/2,0,W,drop,D,'#8f8070'));
  const fd=h.base-(h.lo-.4);if(h.casaIdx!=null){}else if(h.kind==='playa')stone.push(piece(h,0,-.1-(fd-.2)/2,D/2+1.1,W,fd-.2,2.2,'#a08560'));else stone.push(piece(h,dx,-fd/2,D/2+.6,DW+.8,fd,1.2,'#8f8070'));
  wood.push(piece(h,0,.03,0,W-2*T,.06,D-2*T,'#b08a5e'));
  // Cielo raso del último piso (tapa el interior del techo) en revoque claro.
  ceilings.push(piece(h,0,H-.02,0,W-2*T,.04,D-2*T,'#efe8dc'));
  if(two){const st=stairOf(h),hz=st.hz;
   // Losa del primer piso alrededor del hueco (encima del tramo alto de la escalera).
   for(const [cx2,cz2,sx2,sz2] of [[(st.x1+xi1)/2,0,xi1-st.x1,D-2*T],[(st.x0+st.x1)/2,(zi0+hz)/2,STAIR_W,hz-zi0],[(st.x0+st.x1)/2,(st.z1+zi1)/2,STAIR_W,zi1-st.z1]]){
    wood.push(piece(h,cx2,X.FH-.08,cz2,sx2,.16,sz2,'#b08a5e'));ceilings.push(piece(h,cx2,X.FH-.17,cz2,sx2,.02,sz2,'#efe8dc'));}
   // Escalones (9, macizos), pasamanos del lado de adentro y baranda alrededor del hueco arriba.
   for(let k=0;k<STEPS;k++){const top=(k+1)*X.FH/STEPS;steps.push(piece(h,(st.x0+st.x1)/2,top/2,st.z0+(k+.5)*st.run/STEPS,STAIR_W,top,st.run/STEPS+.01));}
   for(let k=1;k<=4;k++){const zz=st.z0+k*st.run/4.2;rails.push(piece(h,st.x1-.05,(zz-st.z0)/st.run*X.FH+.45,zz,.05,.9,.05,'#3a3f43'));}
   rails.push({...piece(h,st.x1-.05,X.FH/2+.9,(st.z0+st.z1)/2,.06,.06,Math.hypot(st.run,X.FH),'#3a3f43'),tilt:Math.atan2(X.FH,st.run)});
   rails.push(piece(h,st.x1+.03,X.FH+.5,(hz+st.z1-.9)/2,.06,1,st.z1-.9-hz,'#3a3f43'),piece(h,(st.x0+st.x1)/2,X.FH+.5,hz-.03,STAIR_W,1,.06,'#3a3f43'));
   h.obst.push({x0:st.x1-.06,x1:st.x1+.06,z0:hz-.1,z1:st.z1,y0:-1,y1:1},{x0:st.x1-.04,x1:st.x1+.1,z0:hz,z1:st.z1-.9,y0:X.FH-.1,y1:X.FH+3},{x0:st.x0,x1:st.x1,z0:hz-.08,z1:hz+.04,y0:X.FH-.1,y1:X.FH+3});}
  // Muebles. Planta baja: cocina contra la pared de atrás (desde la esquina derecha), mesa con dos sillas sobre una
  // alfombra, sofá contra la pared derecha, estante, planta y lámpara de techo. Arriba (o, en las de un piso, al fondo
  // a la izquierda): la cama con mesas de noche, cómoda, alfombra, lámpara de pie y otra planta.
  const ceil0=two?X.FH-.16:H,kitchen=h.kind==='playa'?['Kitchen_Fridge','Kitchen_Sink','Kitchen_2Drawers']:['Kitchen_Fridge','Kitchen_Sink','Kitchen_Oven','Kitchen_2Drawers'];
  let kx=xi1-.05;for(const n of kitchen){const m=X.furniture?.[n];if(!m)continue;const kw=(m.box.max.x-m.box.min.x)*FK,kd=(m.box.max.z-m.box.min.z)*FK;fur(h,n,kx-kw/2,0,zi0+kd/2+.02,ROT.front);kx-=kw;}
  const tx=two?(xi0+STAIR_W+xi1)/2+.2:W*.12,tz=D*.1;fur(h,'Carpet_Round',tx,.07,tz,0,false);fur(h,'Table_RoundSmall',tx,.06,tz,0);fur(h,'Chair_1',tx-.85,.06,tz,ROT.right,false);fur(h,'Chair_2',tx+.85,.06,tz,ROT.left,false);
  if(W>6.2)fur(h,'Couch_Small2',xi1-.55,.06,Math.min(zi1-1.5,tz+1.6),ROT.left);
  if(!deskAt(h,dx,xi1,zi1))fur(h,'Shelf_1',Math.min(xi1-.4,dx+DW/2+.7),.06,zi1-.25,ROT.back);fur(h,'Houseplant_8',xi1-.3,.06,zi1-.3,0,false);fur(h,'Light_Ceiling3',tx,ceil0,tz,0,false);
  const bc=['#c2412d','#3d6f8f','#7b4e7e','#4f7d5a','#d9a23a'][Math.floor(X.hash01(h.x,h.z)*5)];
  if(two){const y=X.FH;bed(h,xi1-.85,y,zi0+1.15,bc);fur(h,'NightStand_1',xi1-1.9,y,zi0+.35,0);fur(h,'Drawer_1',xi1-.95,y,zi1-.33,ROT.back);fur(h,'Carpet_1',(xi0+STAIR_W+xi1)/2+.3,y+.02,0,ROT.left,false);
   fur(h,'Light_Floor1',xi0+STAIR_W+.35,y,zi1-.35,0,false);fur(h,'Houseplant_3',xi0+STAIR_W+.35,y,zi0+.35,0,false);fur(h,'Light_Ceiling1',(xi0+STAIR_W+xi1)/2,H,0,0,false);}
  else{bed(h,xi0+.85,0,zi0+1.15,bc);fur(h,'NightStand_2',xi0+1.9,.06,zi0+.35,0);fur(h,'Houseplant_6',xi0+.45,.06,zi1-.5,0,false);}
  doorsH.push(h);
 }
 // Paredes, cimientos y cielos rasos llevan el contorno gris (edges3d.js) sólo mientras la cámara está dentro de una
 // casa: la misma caja es la cara de afuera y la de adentro, y afuera no va línea. Los muebles nunca.
 const edgeMeshes=[],edge=m=>{if(m)edgeMeshes.push(m);return m;};
 // Las paredes con tablas horizontales (una textura de líneas en gris que se tiñe con el color de cada casa).
 const siding=(()=>{const c=document.createElement('canvas');c.width=64;c.height=256;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,64,256);
  for(let y=0;y<256;y+=21){g.fillStyle='rgba(0,0,0,.16)';g.fillRect(0,y,64,2);g.fillStyle='rgba(255,255,255,.5)';g.fillRect(0,y+2,64,1);}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();X.own.push(siding);
 edge(X.inst(box,new THREE.MeshStandardMaterial({roughness:.85,flatShading:true,map:LOWPOLY.on?null:siding}),walls,put));
 edge(X.inst(box,new THREE.MeshStandardMaterial({roughness:.9}),stone,put));
 X.inst(box,new THREE.MeshStandardMaterial({roughness:.8}),wood,put);
 X.inst(box,new THREE.MeshStandardMaterial({roughness:.9}),beds,put);
 X.inst(box,new THREE.MeshStandardMaterial({roughness:.9}),pillows,put);
 X.inst(box,new THREE.MeshStandardMaterial({roughness:.6}),screens,put);
 X.inst(box,new THREE.MeshStandardMaterial({color:'#c39a6b',roughness:.8}),steps,put);
 edge(X.inst(box,new THREE.MeshStandardMaterial({roughness:.9,emissive:'#57524a'}),ceilings,put));
 X.inst(box,new THREE.MeshStandardMaterial({color:'#3a3f43',roughness:.5}),rails,(o,p)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(p.tilt||0,p.ry,0,'YXZ');o.scale.set(p.sx,p.sy,p.sz);});
 for(const [name,list] of Object.entries(furn))X.plantar(X.furniture,name,list,X.group);
 // La puerta de cada casa (del paquete de muebles): gira hacia adentro cuando alguien se acerca. Sin el paquete, una tabla.
 const doorLeaves=[];
 for(const h of doorsH){const pivot=new THREE.Group(),hinge=at(h,h.door-DW/2,0,h.d/2-T/2);pivot.position.set(hinge.x,hinge.y,hinge.z);pivot.rotation.y=h.ry;X.group.add(pivot);
  const names=['Door_1','Door_2','Door_4','Door_6'],m=X.furniture?.[names[Math.floor(X.hash01(h.z,h.x+1)*names.length)]];
  if(m){const b=m.box,sx=DW*.98/(b.max.x-b.min.x),sy=DH/(b.max.y-b.min.y);for(const part of m.parts){const mesh=new THREE.Mesh(part.geometry,part.materials);mesh.scale.set(sx,sy,.45);mesh.position.set(-b.min.x*sx,0,-(b.min.z+b.max.z)/2*.45);mesh.castShadow=true;pivot.add(mesh);}}
  else{const g=new THREE.Mesh(box,new THREE.MeshStandardMaterial({color:'#5b4330'}));g.scale.set(DW-.04,DH-.04,.06);g.position.set(DW/2,DH/2,0);pivot.add(g);X.own.push(g.material);}
  const c=at(h,h.door,0,h.d/2);doorLeaves.push({h,pivot,cx:c.x,cz:c.z,a:0});}
 X.inst(prism,new THREE.MeshStandardMaterial({roughness:.8,flatShading:true,side:THREE.DoubleSide}),X.houses.filter(h=>h.casaIdx==null).map(h=>({...at(h,0,h.hw,0),sx:h.w+.7,sy:h.kind==='playa'?1.4:1.9,sz:h.d+.7,color:h.roof})),(o,p)=>{o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.ry+Math.PI/2,0);o.scale.set(p.sz,p.sy,p.sx);});
 // Ventanas que atraviesan la pared: se ven de afuera y de adentro (y de noche se encienden).
 // Por piso: una al frente y una en cada costado (arriba, también sobre la puerta).
 const winsOf=h=>{const out=[];for(let f=0;f<h.floors;f++){const y=f*X.FH+1.45;out.push({p:at(h,h.w*.24,y,h.d/2-T/2),side:false});if(f)out.push({p:at(h,h.door,y,h.d/2-T/2),side:false});
  out.push({p:at(h,h.w/2-T/2,y,0),side:true},{p:at(h,-h.w/2+T/2,y,h.d*.2),side:true});}if(h.floors===1&&h.w>6)out.push({p:at(h,h.door,h.hw-.75,h.d/2-T/2),side:false});return out;};
 X.inst(box,windowMat,X.houses.flatMap(h=>winsOf(h).map(({p,side})=>({...p,sx:side?T+.06:.95,sy:.85,sz:side?.95:T+.06}))),put);
 X.inst(box,new THREE.MeshStandardMaterial({color:'#8f8070',roughness:.9}),X.houses.filter(h=>h.kind==='afueras'&&h.casaIdx==null).map(h=>({...at(h,h.w*.28,h.hw+1.4,-h.d*.15),sx:.6,sy:1.8,sz:.6})),put);
 return {piece,DW,at,box,put,lampMat,prism,windowMat,T,stairOf,DH,rocks,doorLeaves,seats,sleeps,edgeMeshes};}
