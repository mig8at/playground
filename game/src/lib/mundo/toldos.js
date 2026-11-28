// LOS TOLDOS, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearToldos(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {LOWPOLY} from '../downtown3d.js';
import * as THREE from 'three';

export function crearToldos(X){
 // ---------- Toldos sobre algunos locales ----------
 // (con el plan y LOWPOLY no: los toldos son los de cada fachada, town3d.js; éstos caían encima, dobles)
 for(const f of (X.plan&&LOWPOLY.on?[]:X.streetFaces)){
  if(f.inf.site||f.inf.station||f.nk===X.K.plaza||X.at(f.x+f.dx,f.y+f.dy)===X.K.kiosk||(f.inf.civic==='mercado'?false:f.inf.civic||X.hash(f.x,f.y,f.dx*5+f.dy+31)>.24))continue;
  const [ax,az,bx,bz]=f.e,nx=f.dx,nz=f.dy,tx=nz,tz=-nx,D=.95,Y0=2.97+(f.inf.raise||0),Y1=Y0-.42;// arriba de la vidriera (su vidrio llega a 2,94 m)
  const a=[ax+tx*.3,Y0,az+tz*.3],b=[bx-tx*.3,Y0,bz-tz*.3],c=[b[0]+nx*D,Y1,b[2]+nz*D],d=[a[0]+nx*D,Y1,a[2]+nz*D];
  const col=new THREE.Color(['#c2412d','#2e6f5e','#3d6f8f','#d9a23a','#7b4e7e','#4f7d5a'][Math.floor(X.hash(f.y,f.x,9)*6)]),cc=[col.r,col.g,col.b];
  const u0=(a[0]*tx+a[2]*tz)/2,u1=(b[0]*tx+b[2]*tz)/2;
  X.q('awning').add(a,d,c,b,[nx*.37,.93,nz*.37],[u0,1,u0,0,u1,0,u1,1],cc);
  X.q('awning').wall(d[0],d[2],c[0],c[2],Y1-.28,Y1,nx,nz,{us:.5,vs:2,col:cc});
 }

  X.WORLD_TIMES.lap('letreros');
 return {};}
