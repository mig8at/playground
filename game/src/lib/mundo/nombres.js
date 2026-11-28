// LOS NOMBRES A LA VISTA, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearNombres(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearNombres(X){
 // ---------- Nombres a la vista: letreros de esquina, placas de los edificios y el cartel de cada parque o plaza ----------
 const names=X.map.names,texCache=new Map();
 const plateTex=(text,bg,fg)=>{const key=text+bg;if(!texCache.has(key)){const t=X.signTexture(text,bg,fg);texCache.set(key,t);X.own.push(t);}return texCache.get(key);};
 const plate=(text,bg,fg,w,h,x,y,z,ry,both=true)=>{const m=new THREE.MeshStandardMaterial({map:plateTex(text,bg,fg),emissiveMap:plateTex(text,bg,fg),emissive:0x000000,roughness:.5});X.own.push(m);X.signs.push(m);
  for(const side of both?[0,Math.PI]:[0]){const p=new THREE.Mesh(X.geo(new THREE.PlaneGeometry(w,h)),m);p.position.set(x+Math.sin(ry+side)*.03,y,z+Math.cos(ry+side)*.03);p.rotation.y=ry+side;X.group.add(p);}};
 if(names){
  X.capa('calle:mobiliario');// Esquinas: en cada cruce (un grupo de casillas de cruce), un poste en una esquina de vereda con la calle y la carrera.
  const done=new Set(),poles=[];
  for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){
   const i=y*X.W+x;if(done.has(i)||!X.junction(x,y))continue;
   const q=[i];done.add(i);for(let h=0;h<q.length;h++){const k=q[h],kx=k%X.W,ky=(k-kx)/X.W;for(const [dx,dy] of X.DIRS){const nk=(ky+dy)*X.W+kx+dx;if(kx+dx>=0&&ky+dy>=0&&kx+dx<X.W&&ky+dy<X.H&&!done.has(nk)&&X.junction(kx+dx,ky+dy)){done.add(nk);q.push(nk);}}}
   const hl=q.map(k=>names.hLine[k]).find(v=>v>=0),vl=q.map(k=>names.vLine[k]).find(v=>v>=0);if(hl===undefined||vl===undefined)continue;
   const xs=q.map(k=>k%X.W),ys=q.map(k=>Math.floor(k/X.W)),x0=Math.min(...xs),x1=Math.max(...xs)+1,y0=Math.min(...ys),y1=Math.max(...ys)+1;
   const corner=[[x0,y0,1,1],[x1,y0,-1,1],[x0,y1,1,-1],[x1,y1,-1,-1]].map(([cxx,cyy,ix,iy])=>({sx:cxx*X.SUB+(ix>0?0:-1),sy:cyy*X.SUB+(iy>0?0:-1)})).find(c=>X.curbAt(c.sx,c.sy));
   if(!corner)continue;const px=(corner.sx+.5)*X.SW,pz=(corner.sy+.5)*X.SW;if(X.inDoor(px,pz,.15))continue;poles.push({x:px,z:pz});X.addCollider(px,pz,.12);
   plate(names.lines[hl].short,'#1f4f8f','#ffffff',1.25,.32,px,3.05,pz,0);plate(names.lines[vl].short,'#1f4f8f','#ffffff',1.25,.32,px,2.65,pz,Math.PI/2);
  }
  X.instanced(X.group,X.geo(X.base(new THREE.CylinderGeometry(.05,.06,3.3,8))),X.mat({color:'#3a3f43',metalness:.5,roughness:.5}),poles);
  X.capa('edificios:letreros');// Placas: sobre una puerta que dé a la calle (o, si no tiene, en la fachada que da a la calle), con el nombre.
  X.map.blocks.forEach((b,bi)=>{
   const name=names.blocks[bi],binf=X.blocks[bi];if(X.downtown||!name||binf.site||binf.station||/^(Parque|Plaza)/.test(name))return;
   let spot=null;
   for(let y=b.y0;y<=b.y1&&!spot;y++)for(let x=b.x0;x<=b.x1&&!spot;x++)if(X.kind[y*X.W+x]===X.K.door){const d=X.DIRS.find(([dx,dy])=>X.OPEN.has(X.at(x+dx,y+dy)));if(d)spot={x,y,d,h:X.CEIL+.42};}
   if(!spot){const f=X.streetFaces.find(f=>f.x>=b.x0&&f.x<=b.x1&&f.y>=b.y0&&f.y<=b.y1);if(f)spot={x:f.x,y:f.y,d:[f.dx,f.dy],h:X.FLOOR+.45};}
   if(!spot)return;const [dx,dy]=spot.d;plate(name,'#2f3437','#f1e3b5',2.4,.42,(spot.x+.5+dx*.5)*X.S+dx*.05,spot.h,(spot.y+.5+dy*.5)*X.S+dy*.05,Math.atan2(dx,dy),false);
  });
  X.capa('calle:mobiliario');// Parques y plazas: un cartel de madera en el borde que da a una calle.
  X.map.blocks.forEach((b,bi)=>{const name=names.blocks[bi];if(!/^(Parque|Plaza)/.test(name))return;
   for(let x=b.x0;x<=b.x1;x++)for(const [y,dy] of [[b.y0,-1],[b.y1,1]]){if(!X.road(x,y+dy))continue;const px=(x+.5)*X.S,pz=(y+.5+dy*.42)*X.S;
    plate(name,'#4f6b3a','#f6efd9',2.6,.6,px,1.55,pz,dy>0?0:Math.PI);const legs=[{x:px-1.1,z:pz},{x:px+1.1,z:pz}];X.instanced(X.group,X.geo(X.base(new THREE.BoxGeometry(.12,1.85,.12))),X.mat({color:'#6b4e36'}),legs);return;}
  });
 }

  X.WORLD_TIMES.lap('publicidad');
 return {plate};}
