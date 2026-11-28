// EL MOBILIARIO DE LA CALLE, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearMobiliario(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {plantInstances} from '../nature3d.js';
import {placeParts,OBJETOS,partsMesh} from '../objetos3d.js';

export function crearMobiliario(X){
 // ---------- Mobiliario: postes de luz, canecas, hidrantes, bancas, árboles, kioscos ----------
 const colliders=new Map(),addCollider=(x,z,r)=>{const key=Math.floor(z/X.S)*X.W+Math.floor(x/X.S);(colliders.get(key)||colliders.set(key,[]).get(key)).push({x,z,r});};
 X.capa('naturaleza:arboles');// Árboles y arbustos: con el paquete de naturaleza, sus modelos (cuatro árboles y tres arbustos, al azar con la
 // semilla); sin él, tronco y copa armados acá.
 const natTrees=[],natBushes=[],natGrass=[],natRocks=[],CROWNS=['#5f8a4b','#4f7a45','#6f9655','#587f4e','#7a9a4a'];
 const tree=(x,z,sc,ry)=>{if(!X.arboles)return;if(X.nature){natTrees.push({x,z,sc,ry});return;}trunks.push({x,z,sy:sc});crowns.push({x,y:2.1*sc,z,sx:sc,sy:sc,sz:sc,ry,color:CROWNS[Math.floor(X.hash(x*7,z*7,3)*5)]});};
 const bush=(x,z,ry)=>{if(!X.arboles)return;if(X.nature){natBushes.push({x,z,ry});return;}crowns.push({x,y:.38,z,sx:.6,sy:.45,sz:.6,ry,color:'#4f7a3f'});};
 const fountain=[],parkPoles=[],globes=[],mupis=[],lamps=[],arms=[],heads=[],pools=[],cans=[],lids=[],hydrants=[],trunks=[],crowns=[],benches=[],kioskBody=[],kioskRoof=[],dumpsters=[],bags=[],panels=[];
 // Nada de mobiliario frente a una puerta: en una franja de 2 m de ancho (el portón entero) y 2,4 m hacia afuera.
 const inDoor=(px,pz,r=.3)=>X.doorFronts.some(d=>{const ax=px-d.x,az=pz-d.z,out=ax*d.nx+az*d.nz,lat=Math.abs(ax*d.nz-az*d.nx);return out>-.3&&out<2.4+r&&lat<d.half+r;});
 // Nada de mobiliario frente a una puerta: estorbaría la entrada.
 const sides=(x,y)=>[[0,-1],[0,1],[-1,0],[1,0]].filter(([dx,dy])=>X.built(x+dx,y+dy)&&X.at(x+dx,y+dy)!==X.K.door);
 if(X.mobiliario)for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){
  if(X.vacio&&X.vacio[y*X.W+x])continue;
  const k=X.kind[y*X.W+x],x0=x*X.S,z0=y*X.S;
  if((k===X.K.street||k===X.K.avenue)&&!X.junction(x,y)){
   for(const [dx,dy] of sides(x,y)){
    // Punto sobre la vereda, pegado al cordón (a e m de la calle), y la dirección hacia la calle (-dx,-dy). Así entre el
    // mobiliario y la fachada queda paso libre para caminar.
    const along=(t,e=.2)=>dx?[x0+(dx>0?X.S-X.SW+e:X.SW-e),z0+t*X.S]:[x0+t*X.S,z0+(dy>0?X.S-X.SW+e:X.SW-e)];
    const seed=X.hash(x,y,dx*3+dy+X.map.seed);
    if((x+y+(dx+dy>0?2:0))%4===0){const t=[.5,.15,.85].find(t=>!inDoor(...along(t,.12),.2));if(t===undefined)continue;const [px,pz]=along(t,.12),ry=Math.atan2(-dy,dx);
     lamps.push({x:px,z:pz});arms.push({x:px,y:4.45,z:pz,ry});heads.push({x:px-dx*1.15,y:4.35,z:pz-dy*1.15,ry});pools.push({x:px-dx*1.15,y:.02,z:pz-dy*1.15});addCollider(px,pz,.06);}
    else if(seed<.11&&!inDoor(...along(.2+seed*5,.32),.35)){const [px,pz]=along(.2+seed*5,.32);cans.push({x:px,z:pz,color:seed<.05?'#3f7a4f':'#3d6f8f'});lids.push({x:px,y:.95,z:pz});} // la caneca no frena: se pasa rozándola
    else if(seed<.16&&k===X.K.avenue&&!inDoor(...along(.5,.16),1.1)){const [px,pz]=along(.5,.16);mupis.push({x:px,z:pz,nx:-dx,nz:-dy,ad:Math.floor(X.hash(x,y,77)*99)});addCollider(px+dy*.8,pz+dx*.8,.1);addCollider(px-dy*.8,pz-dx*.8,.1);}
    else if(seed>.955&&!inDoor(...along(.75,.2),.2)){const [px,pz]=along(.75,.2);hydrants.push({x:px,z:pz,color:seed>.98?'#d9b43a':'#c2412d'});addCollider(px,pz,.1);}
   }
  }
  if(k===X.K.plaza&&X.parkOf[y*X.W+x]>=0){
   // Parque: faroles y bancas a lo largo de los senderos, árboles y arbustos en el pasto, una fuente al centro.
   const s=X.hash(x,y,X.map.seed+11),b=X.map.parks[X.parkOf[y*X.W+x]],mx=Math.floor((b.x0+b.x1)/2),my=Math.floor((b.y0+b.y1)/2),cx=x0+X.S/2,cz=z0+X.S/2;
   if(X.barrio){// jardín: un farol cada tres casillas, y árboles y arbustos (lejos de las fachadas: a 1,8 m del borde de la casilla)
    if(x%3===1&&y%3===1){parkPoles.push({x:cx,z:cz});globes.push({x:cx,y:3.3,z:cz});pools.push({x:cx,y:.02,z:cz,sx:.8,sz:.8});addCollider(cx,cz,.15);}
    else{const lejos=(dx,dy)=>X.built(x+dx,y+dy)?1.8:.6,ax=x0+lejos(-1,0),bx=x0+X.S-lejos(1,0),az=z0+lejos(0,-1),bz=z0+X.S-lejos(0,1);
     for(let t=0;t<2;t++){const h1=X.hash(x*3+t,y*5,X.map.seed+41);if(h1>.75)continue;const tx=ax+(bx-ax)*X.hash(y,x*7+t,1),tz=az+(bz-az)*X.hash(x*7+t,y,2),sc=.8+.5*X.hash(x+t,y,3);tree(tx,tz,sc,h1*20);addCollider(tx,tz,.2);}
     if(s>.4)bush(ax+(bx-ax)*s,az+(bz-az)*(1-s),s*9);if(s<.12&&!inDoor(cx,cz,1)){benches.push({x:cx,z:cz,ry:Math.floor(s*40)%4*Math.PI/2});addCollider(cx,cz,.7);}
     if(X.nature)for(let t=0;t<4;t++)natGrass.push({x:x0+X.S*X.hash(x*13+t,y,21),z:z0+X.S*X.hash(x,y*13+t,22),ry:t*1.3});}}
   else if(x===mx&&y===my){fountain.push({x:cx,z:cz});addCollider(cx,cz,1.25);}
   else if(X.pathCell(x,y)){
    if(x%2===0&&y%2===0&&!inDoor(cx,cz)){parkPoles.push({x:cx,z:cz});globes.push({x:cx,y:3.3,z:cz});pools.push({x:cx,y:.02,z:cz,sx:.8,sz:.8});addCollider(cx,cz,.15);}
    else if(s<.3&&!inDoor(cx,cz,1.4)){const along=x===b.x0||x===b.x1||x===mx?0:Math.PI/2,side=s<.15?1:-1;benches.push({x:cx+(along?0:side*1.3),z:cz+(along?side*1.3:0),ry:along+(side<0?Math.PI:0)});addCollider(cx+(along?0:side*1.3),cz+(along?side*1.3:0),.6);}
   }else{
    for(let t=0;t<2;t++){const h1=X.hash(x*3+t,y*5,X.map.seed+41);if(h1>.7)continue;const tx=x0+X.S*(.2+.6*X.hash(y,x*7+t,1)),tz=z0+X.S*(.2+.6*X.hash(x*7+t,y,2)),sc=.85+.6*X.hash(x+t,y,3);
     tree(tx,tz,sc,h1*20);addCollider(tx,tz,.2);}
    if(s>.55)bush(x0+X.S*(.25+.5*s),z0+X.S*(.75-.5*s),s*9);
    // Pasto alto y, de vez en cuando, una piedra (sólo con el paquete de naturaleza).
    if(X.nature){for(let t=0;t<5;t++)natGrass.push({x:x0+X.S*X.hash(x*13+t,y,21),z:z0+X.S*X.hash(x,y*13+t,22),ry:t*1.3});if(s<.08)natRocks.push({x:x0+X.S*(.3+.4*X.hash(y,x,23)),z:z0+X.S*(.3+.4*X.hash(x,y,24)),ry:s*40});}
   }
  }
  else if(k===X.K.plaza||k===X.K.courtyard){
   const s=X.hash(x,y,X.map.seed+11);
   // Faroles de parque: uno cada dos casillas en las dos direcciones (unos 8 m), con su globo de luz.
   if(x%2===0&&y%2===0&&!inDoor(x0+X.S/2,z0+X.S/2)){const px=x0+X.S/2,pz=z0+X.S/2;parkPoles.push({x:px,z:pz});globes.push({x:px,y:3.3,z:pz});pools.push({x:px,y:.02,z:pz,sx:.8,sz:.8});addCollider(px,pz,.15);}
   else if(s<(k===X.K.plaza?.32:.28)&&!inDoor(x0+X.S*(.3+.4*X.hash(y,x,1)),z0+X.S*(.3+.4*X.hash(x,y,2)),.5)){const tx=x0+X.S*(.3+.4*X.hash(y,x,1)),tz=z0+X.S*(.3+.4*X.hash(x,y,2)),sc=.8+.5*X.hash(x,y,3);
    tree(tx,tz,sc,s*20);addCollider(tx,tz,.2);}
   else if(k===X.K.plaza&&s>.86&&!inDoor(x0+X.S/2,z0+X.S/2,1)){const ry=Math.floor(s*40)%4*Math.PI/2;benches.push({x:x0+X.S/2,z:z0+X.S/2,ry});addCollider(x0+X.S/2,z0+X.S/2,.7);}
  }
  if(k===X.K.kiosk&&X.parkOf[y*X.W+x]>=0){
   // Arboleda: en el juego es un obstáculo (tapa la vista y no se pasa); acá, un grupo apretado de árboles y arbustos.
   for(let t=0;t<4;t++){const tx=x0+X.S*(.22+.56*X.hash(x*11+t,y,5)),tz=z0+X.S*(.22+.56*X.hash(x,y*11+t,6)),sc=1+.6*X.hash(x+t*3,y,7);tree(tx,tz,sc,t*1.7);}
   for(let t=0;t<3;t++)bush(x0+X.S*(.15+.7*X.hash(t,x,y)),z0+X.S*(.15+.7*X.hash(y,t,x)),t);
   addCollider(x0+X.S/2,z0+X.S/2,1.9);
  }
  else if(k===X.K.kiosk){const c=['#c2412d','#3d6f8f','#d9b43a','#4f7d5a'][Math.floor(X.hash(x,y,4)*4)];kioskBody.push({x:x0+X.S/2,z:z0+X.S/2,color:'#e9e2d3'});kioskRoof.push({x:x0+X.S/2,y:2.35,z:z0+X.S/2,color:c});addCollider(x0+X.S/2,z0+X.S/2,1.05);}
 }
 // Los escondites (contenedores) los pone el motor; si en el 3D uno cae frente a una puerta, se corre a lo largo de la
 // fachada hasta un lugar libre (en el 2D sigue donde estaba).
 // (2026-11-21: si el plano ya dice dónde va cada uno —engine/contenedores.js: sobre el andén, contra la fachada y
 // paralelo a ella—, va ahí tal cual; lo de abajo queda para un mapa sin plano)
 if(X.plan?.contenedores?.length){for(const c of X.plan.contenedores){dumpsters.push({x:c.x,z:c.z,ry:c.ang});addCollider(c.x,c.z,.9);}}
 else for(const h of X.map.hideouts){let x=h.x*X.S,z=h.y*X.S;
  if(inDoor(x,z,.9)){const d=X.doorFronts.find(d=>{const ax=x-d.x,az=z-d.z;return Math.abs(ax*d.nz-az*d.nx)<d.half+1.2&&ax*d.nx+az*d.nz<3.6;});
   if(d)for(const off of [2.6,-2.6,3.4,-3.4,4.2,-4.2]){const nx=x+d.nz*off,nz=z-d.nx*off;const cx2=Math.floor(nx/X.S),cy2=Math.floor(nz/X.S),k2=X.at(cx2,cy2),wallNear=(X.walls.get(cy2*X.W+cx2)||[]).some(([a0,b0,a1,b1])=>nx>a0-.9&&nx<a1+.9&&nz>b0-.9&&nz<b1+.9);
    if(!inDoor(nx,nz,.9)&&X.OPEN.has(k2)&&!wallNear){x=nx;z=nz;break;}}}
  dumpsters.push({x,z,ry:X.hash(h.x*X.S,h.y*X.S,1)*Math.PI});addCollider(x,z,.9);}
 if(!X.plan)for(const s of X.map.sites)for(const l of s.loot||[])bags.push({x:l.x*X.S,z:l.y*X.S,ry:X.hash(l.x*9,l.y*9,2)*3});
 // Los paneles de rescate de la comisaría (los pone el motor, a veces en plena calle): no frenan, para no tapar puertas.
 if(!X.plan)for(const p of X.map.station?.rescuePanels||[])panels.push({x:p.x*X.S,z:p.y*X.S});

 const mat=(o)=>{const m=new THREE.MeshStandardMaterial({roughness:.7,...o});X.own.push(m);return m;},geo=g=>{X.own.push(g);return g;};
 const metal=mat({color:'#3a3f43',metalness:.5,roughness:.5}),headMat=mat({color:'#fdf6e3',emissive:'#ffd9a0',emissiveIntensity:.15});
 // (los faroles de la calle y del parque son del catálogo de objetos: ver más abajo)
 X.capa('edificios:estructura');X.instanced(X.group,geo(new THREE.BoxGeometry(1,1,1)),mat({roughness:.85}),X.trims);
 X.instanced(X.group,geo(new THREE.BoxGeometry(1,1,1)),mat({roughness:.9}),X.plinths);
 X.capa('calle:alumbrado');// El paseo del borde: un farol cada tres casillas.
 if(X.mobiliario)for(const [x,y] of X.seawall){
  const out=[[x===0?-1:x===X.W-1?1:0,0],[0,y===0?-1:y===X.H-1?1:0]].filter(([a,b])=>a||b);
  if(out.length===1&&(x+y)%3===0&&!inDoor((x+.5)*X.S,(y+.5)*X.S)){const px=(x+.5)*X.S,pz=(y+.5)*X.S;parkPoles.push({x:px,z:pz});globes.push({x:px,y:3.3,z:pz});pools.push({x:px,y:.03,z:pz,sx:.6,sz:.6});addCollider(px,pz,.15);}
 }
 X.capa('calle:mobiliario');const poolMesh=X.instanced(X.group,geo(new THREE.PlaneGeometry(7,7).rotateX(-Math.PI/2)),X.M.pool,pools,{cast:false});if(poolMesh){poolMesh.receiveShadow=false;poolMesh.visible=false;}
 X.capa('naturaleza:arboles');X.instanced(X.group,geo(X.base(new THREE.CylinderGeometry(.11,.16,2.3,7))),mat({color:'#6b4e36'}),trunks);
 if(X.nature){const TREES=[['Tree1',4.1],['Tree2',4.98],['Tree3',4.08],['Tree4',6.85]],TINT=['#ffffff','#e8f2d8','#f4f0d0','#dbe9c8','#fff4dc'];
  TREES.forEach(([n,h],i)=>plantInstances(X.nature,n,natTrees.filter(t=>Math.floor(X.hash(t.x*3,t.z*3,9)*4)===i).map(t=>({x:t.x,y:0,z:t.z,ry:t.ry,s:5.2*t.sc/h,tint:TINT[Math.floor(X.hash(t.z,t.x,4)*5)]})),X.group));
  ['Bush1','Bush2','Bush3'].forEach((n,i)=>plantInstances(X.nature,n,natBushes.filter(b=>Math.floor(X.hash(b.x*5,b.z*5,8)*3)===i).map(b=>({x:b.x,y:0,z:b.z,ry:b.ry,s:1.1})),X.group));
  ['Grass1','Grass2','Grass3'].forEach((n,i)=>plantInstances(X.nature,n,natGrass.filter((g,k)=>k%3===i).map(g=>({x:g.x,y:0,z:g.z,ry:g.ry,s:3})),X.group,{shadow:false}));
  ['Rock1','Rock2','Rock3'].forEach((n,i)=>plantInstances(X.nature,n,natRocks.filter((r,k)=>k%3===i).map(r=>({x:r.x,y:0,z:r.z,ry:r.ry,s:.45})),X.group));
  for(const r of natRocks)addCollider(r.x,r.z,.5);}
 X.instanced(X.group,geo(new THREE.IcosahedronGeometry(1.25,1)),mat({roughness:.9,flatShading:true}),crowns);
 X.capa('calle:mobiliario');// Fuente: pileta de piedra, agua, columna y taza.
 // Bancas, papeleras, kioscos y contenedores: los del catálogo de objetos (objetos3d.js), todos en tres InstancedMesh.
 {const street=[],put=(id,list,o=()=>({}))=>{for(const it of list)street.push(...placeParts(OBJETOS[id].piezas(o(it)),{x:it.x,y:it.y||0,z:it.z,ry:it.ry||0}));};
  put('banca',benches);put('papelera',cans,c=>({color:c.color}));put('hidrante',hydrants,h=>({color:h.color}));put('fuente',fountain);put('kiosco',kioskBody.map((k,i)=>({...k,roof:kioskRoof[i]?.color})),k=>({color:k.roof}));put('contenedor',dumpsters);
  if(street.length){const g=partsMesh(street);X.group.add(g);g.traverse(o=>{if(o.isInstancedMesh)X.own.push(o);});}
  X.capa('calle:alumbrado');// Los faroles: lo que brilla va con headMat (de noche se prende). El de la calle mira hacia donde sale su brazo.
  const lights=[];for(const [i,l] of lamps.entries()){const a=arms[i].ry;lights.push(...placeParts(OBJETOS.farol.piezas(),{x:l.x,z:l.z,ry:Math.atan2(-Math.cos(a),Math.sin(a))}));}
  for(const q of parkPoles)lights.push(...placeParts(OBJETOS.farol_parque.piezas(),{x:q.x,z:q.z}));
  if(lights.length){const g=partsMesh(lights,{light:headMat});X.group.add(g);g.traverse(o=>{if(o.isInstancedMesh){X.own.push(o);if(o.material===headMat)o.castShadow=false;}});}}
 X.capa('calle:mobiliario');X.instanced(X.group,geo(X.base(new THREE.DodecahedronGeometry(.28,0))),mat({color:'#d7b23f',roughness:.4,metalness:.3}),bags);
 X.instanced(X.group,geo(X.base(new THREE.BoxGeometry(.4,1.3,.4))),mat({color:'#4f7fa8',emissive:'#2a5d8a',emissiveIntensity:.2}),panels);

 X.capa('edificios:letreros');// Letreros sobre la puerta de cada objetivo y de la comisaría.
 const signs=[];
 const sign=(door,text,bg,fg)=>{
  const cx=Math.floor(door.x),cy=Math.floor(door.y),d=X.DIRS.find(([dx,dy])=>X.OPEN.has(X.at(cx+dx,cy+dy)));if(!d)return;
  const tex=X.signTexture(text,bg,fg),m=new THREE.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0x000000,roughness:.5});X.own.push(tex,m);
  const p=new THREE.Mesh(geo(new THREE.PlaneGeometry(2.6,.65)),m);p.position.set((cx+.5+d[0]*.5)*X.S+d[0]*.04,X.CEIL+.5,(cy+.5+d[1]*.5)*X.S+d[1]*.04);p.rotation.y=Math.atan2(d[0],d[1]);X.group.add(p);signs.push(m);
 };
 if(!X.plan){for(const s of X.map.sites)for(const d of s.doors)sign(d,s.name,'#2f3437','#f1d27a');
 for(const d of X.map.station?.doors||[])sign(d,'Policía','#2c5f8a','#ffffff');}

  X.WORLD_TIMES.lap('carteles');
 return {signs,geo,inDoor,addCollider,mat,mupis,metal,colliders,headMat,poolMesh,benches,heads,globes};}
