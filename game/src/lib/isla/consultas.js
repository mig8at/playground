// LOS NOMBRES DE LA ISLA Y LO QUE LA VISTA CONSULTA, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearConsultas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {LOWPOLY} from '../downtown3d.js';
import {WATER} from '../../engine/isla.js';

export function crearConsultas(X){
 // ---------- Nombres de la isla: playas, cerros y casas (con su propio sorteo: la isla no cambia de forma) ----------
 const nr=X.rng(X.map.seed*7907+3),shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(nr()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;};
 const CERROS=shuffle(['Cerro El Mirador','Cerro Las Nubes','Cerro La Cruz','Cerro del Cóndor','Cerro Guadalupe','Cerro El Volcán','Cerro Los Pinos','Cerro de la Vieja']);
 const PLAYAS=shuffle(['Playa Blanca','Playa del Sol','Playa Escondida','Playa Los Cocos','Playa La Ballena','Playa del Faro','Playa Bonita','Playa Las Gaviotas','Playa del Coral','Playa Tranquila']);
 const CABANAS=shuffle(['Las Gaviotas','El Faro','La Concha','Brisa Marina','El Coral','La Ola','Caracol','Arrecife','Marea Alta','El Velero','Mar Azul','La Estrella','Palmeras','El Delfín','La Perla','Atardecer','Bahía','El Ancla','Sal y Sol','La Caracola']);
 const FINCAS=shuffle(['La Esperanza','El Roble','Los Naranjos','La Pradera','El Refugio','San José','La Montaña','Villa Rosa','El Encanto','Las Brisas','La Arboleda','El Mirador','Santa Ana','Buenavista','El Cafetal','La Primavera','El Guadual']);
 X.sectors.forEach((sc,i)=>sc.name=CERROS[i%CERROS.length]);
 // Las playas son los arcos del contorno sin montaña; uno largo se parte en playas de 80° como mucho.
 const beaches=[];{const N=360,flat=i=>X.mountain(i/N*Math.PI*2)<.35;let start=-1;const first=[...Array(N).keys()].find(i=>!flat(i))??0;
  for(let k=0;k<=N;k++){const i=(first+k)%N,on=k<N&&flat(i);if(on&&start<0)start=k;if(!on&&start>=0){const len=k-start,parts=Math.max(1,Math.round(len/80));
   for(let p=0;p<parts;p++){const a0=(first+start+len*p/parts)/N*Math.PI*2,a1=(first+start+len*(p+1)/parts)/N*Math.PI*2;beaches.push({a0,a1,mid:(a0+a1)/2,name:PLAYAS[beaches.length%PLAYAS.length]});}start=-1;}}}
 const angNorm=a=>((a%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
 const beachAt=ang=>{const a=angNorm(ang);return beaches.find(b=>{const lo=angNorm(b.a0),hi=angNorm(b.a1);return lo<=hi?a>=lo&&a<hi:a>=lo||a<hi;})||beaches.slice().sort((x,y)=>X.angDiff(x.mid,ang)-X.angDiff(y.mid,ang))[0];};
 const cerroAt=ang=>X.sectors.reduce((best,sc)=>{const w=X.smooth(sc.w/2,sc.w/2*.35,X.angDiff(ang,sc.a));return w>best.w?{w,name:sc.name}:best;},{w:0,name:X.sectors[0].name}).name;
 let ic=0,iff=0;for(const h of X.houses)h.name=h.planName||(h.kind==='playa'?`Cabaña ${CABANAS[ic++%CABANAS.length]}`:`Finca ${FINCAS[iff++%FINCAS.length]}`);
 for(const h of X.modelHouses)if(!h.name)h.name=`Finca ${FINCAS[iff++%FINCAS.length]}`;
 // Carteles: uno al empezar cada playa (bajando desde la pradera), uno al pie de cada cerro, y una placa en cada casa.
 const tex=(text,bg,fg,w=512,h=128)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,w,h);g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=h*.05;g.strokeRect(h*.07,h*.07,w-h*.14,h-h*.14);
  g.fillStyle=fg;g.font=`700 ${Math.round(h*.46)}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(text,w/2,h*.54,w*.9);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;X.own.push(t);return t;};
 const signMats=[],board=(text,bg,fg,w,hgt,x,y,z,ry,legs)=>{const t=tex(text,bg,fg),m=new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:0x000000,roughness:.6});X.own.push(m);signMats.push(m);
  for(const side of [0,Math.PI]){const pl=new THREE.Mesh(new THREE.PlaneGeometry(w,hgt),m);X.own.push(pl.geometry);pl.position.set(x+Math.sin(ry+side)*.04,y,z+Math.cos(ry+side)*.04);pl.rotation.y=ry+side;X.group.add(pl);}
  if(legs){const lh=y+hgt/2-groundY;for(const s of [-1,1]){const l=new THREE.Mesh(new THREE.BoxGeometry(.14,lh,.14),postMat);X.own.push(l.geometry);l.position.set(x+Math.cos(ry)*s*(w/2-.15),groundY+lh/2,z-Math.sin(ry)*s*(w/2-.15));l.castShadow=true;X.group.add(l);}}};
 const postMat=new THREE.MeshStandardMaterial({color:'#6b4e36',roughness:.9});X.own.push(postMat);let groundY=0;
 const along=(ang,test)=>{const ux=Math.cos(ang),uz=Math.sin(ang),start=X.edgeAlong(ang);for(let d=4;d<X.rimAt(ang)-start;d+=1.5){const x=X.cx+ux*(start+d),z=X.cz+uz*(start+d);if(test(x,z))return {x,z};}return null;};
 // Los lugares destacados (hospital, alcaldía, edificios, tienda): un cartel adelante, del lado de la ciudad.
 for(const h of X.modelHouses.filter(k=>k.kind==='hito')){const fx=h.x+Math.sin(h.ry)*(h.d/2+3.5),fz=h.z+Math.cos(h.ry)*(h.d/2+3.5);groundY=X.landH(fx,fz);board(h.name,'#3a3229','#f1e3b5',3.4,.75,fx,groundY+1.9,fz,h.ry,true);}
 for(const b of beaches){const p=along(b.mid,(x,z)=>X.landH(x,z)<.75&&!X.houseFloor(x,z));if(!p)continue;groundY=X.landH(p.x,p.z);board(b.name,'#2f6f8f','#fff8e6',3.2,.75,p.x,groundY+1.9,p.z,b.mid+Math.PI/2,true);}
 for(const sc of X.sectors){const p=along(sc.a,(x,z)=>X.landH(x,z)>5&&!X.houseFloor(x,z));if(!p)continue;groundY=X.landH(p.x,p.z);board(sc.name,'#4f6b3a','#f6efd9',3.4,.8,p.x,groundY+1.9,p.z,sc.a+Math.PI/2,true);}
 for(const h of (LOWPOLY.on?[]:X.houses)){if(h.casaIdx!=null)continue;const P=(lx,ly,lz)=>({x:h.x+lx*Math.cos(h.ry)+lz*Math.sin(h.ry),y:h.base+ly,z:h.z-lx*Math.sin(h.ry)+lz*Math.cos(h.ry)});const q=P(h.door,X.DH+.35,h.d/2+.06);
  const t=tex(h.name,'#3a3229','#f1e3b5',384,80),m=new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:0x000000,roughness:.6});X.own.push(m);signMats.push(m);
  const pl=new THREE.Mesh(new THREE.PlaneGeometry(1.9,.4),m);X.own.push(pl.geometry);pl.position.set(q.x,q.y,q.z);pl.rotation.y=h.ry;X.group.add(pl);}

 function update(t){X.clouds.rotation.y=t*.004;}
 function setNight(on){if(X.CASAS_.charcos)X.CASAS_.charcos.visible=on;X.windowMat.emissiveIntensity=on?1.6:0;for(const m of signMats){m.emissive.set(on?0xffffff:0x000000);m.emissiveIntensity=on?.55:0;}X.lampMat.emissiveIntensity=on?3:.3;X.cloudMat.color.set(on?'#4a5368':'#fff6ea');X.cloudMat.emissive.set(on?'#1c2233':'#fff1e0');X.seaMat.color.set(on?'#3d5a73':'#ffffff');X.fallMat.color.set(on?'#5d7389':'#ffffff');X.mistMat.color.set(on?'#6a7a8e':'#ffffff');X.mistMat.emissiveIntensity=on?.05:.25;}
 function dispose(){for(const x of X.own)x.dispose?.();}
 // Para el dron: la altura del suelo, o -Infinity si el punto está fuera de la isla (ahí se puede bajar).
 // Se camina por todo menos el agua honda y el vacío (dentro de la ciudad manda la ciudad).
 const onRock=(x,z)=>X.rocks.some(r=>(x-r.x)**2+(z-r.z)**2<r.r*r.r);
 const walkable=(x,z,feet)=>X.outside(x,z)<0||(X.beyond(x,z)<-1.2&&X.height(x,z)>-1.4&&!X.inHouse(x,z,feet)&&!onRock(x,z));
 // Dónde se está, con nombre: la casa (adentro o en su puerta), el cerro, la playa (o su agua) o la pradera.
 const where=(x,z)=>{const h=X.height(x,z),hf=X.houseFloor(x,z),ang=Math.atan2(z-X.cz,x-X.cx);if(hf)return (hf.inside?'Dentro: ':'')+hf.h.name;
  const mh=X.modelHouses.find(k=>{const [lx,lz]=X.local(k,x,z);return Math.abs(lx)<k.w/2+3&&Math.abs(lz)<k.d/2+3;});if(mh)return mh.name;
  if(h<WATER)return `Agua · ${beachAt(ang)?.name||'la orilla'}`;if(h>7)return cerroAt(ang);if(h<.85&&X.outside(x,z)>3)return beachAt(ang)?.name||'Playa';return X.mountain(ang)>.5?`Faldas del ${cerroAt(ang)}`:'Pradera';};
 // Para la gente de la isla: un punto al azar de playa, monte o pradera, y el recorrido para entrar a una casa.
 // near: si viene, el punto se busca a menos de radius metros de ahí (para que los viajes sean cortos).
 const spot=(kind,rand,near=null,radius=140)=>{for(let k=0;k<300;k++){const x=near?near.x+(rand()*2-1)*radius:X.x0+rand()*X.reach*2,z=near?near.z+(rand()*2-1)*radius:X.z0+rand()*X.reach*2;if(X.outside(x,z)<4||!walkable(x,z)||X.houseFloor(x,z))continue;const h=X.height(x,z);
  if(kind==='playa'&&h>.1&&h<.8)return {x,z};if(kind==='monte'&&h>8&&h<55&&X.unevenness(x,z,3)<3)return {x,z};if(kind==='prado'&&h>.9&&h<8)return {x,z};}return null;};
 // (el mar: un punto con agua de al menos depth de hondo —para los animales de mar, animals3d.js—; near: cerca de él)
 const agua=(rand,depth=1.2,near=null,radius=60)=>{for(let k=0;k<400;k++){const x=near?near.x+(rand()*2-1)*radius:X.x0+rand()*X.reach*2,z=near?near.z+(rand()*2-1)*radius:X.z0+rand()*X.reach*2;
  if(X.beyond(x,z)>0)continue;const h=X.height(x,z);if(isFinite(h)&&h<WATER-depth&&h>WATER-depth-30)return {x,z,depth:WATER-h};}return null;};
 const doorPath=h=>{const P=(lx,lz)=>({x:h.x+lx*Math.cos(h.ry)+lz*Math.sin(h.ry),z:h.z-lx*Math.sin(h.ry)+lz*Math.cos(h.ry)});return {outside:P(h.door,h.d/2+1.8),door:P(h.door,h.d/2-.7),inside:P(h.door*.2,-h.d*.05)};};
 // Las puertas: se abren con alguien a menos de 2,2 m (gente: [{x,z}]) y se cierran solas.
 // (la ronda: la de una vivienda trancada no se abre sola —setTrancadas(fn(x, z, y))—)
 let trancadaFn=null;
 // (2026-10-18: al jugador —o.esJugador— no se le abren solas; d.mano, la abrió él con E)
 function updateDoors(dt,people){for(const d of X.doorLeaves){const near=!(trancadaFn&&trancadaFn(d.cx,d.cz,d.h.base))&&(d.mano||people.some(o=>!o.esJugador&&(o.x-d.cx)**2+(o.z-d.cz)**2<4.8)),a=near?Math.min(1,d.a+dt*2.4):Math.max(0,d.a-dt*1.3);if(a!==d.a){d.a=a;d.pivot.rotation.y=d.h.ry+a*1.45;}}}
 return {update,updateDoors,setNight,dispose,walkable,where,spot,doorPath,beaches,agua,get trancadaFn(){return trancadaFn;},set trancadaFn(v){trancadaFn=v;}};}
