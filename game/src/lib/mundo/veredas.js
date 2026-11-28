// LAS VEREDAS, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearVeredas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {CALLE,CIRCULACION} from '../../engine/medidas.js';

export function crearVeredas(X){
 // ---------- Veredas: una grilla de cuartos de casilla, pegada a lo construido ----------
 // (el ancho: el del 2D, CALLE.vereda —3 m, NV cuartos—; hasta 2026-10-16 era uno solo, 1 m, y los árboles y faroles del
 // plano, puestos en un andén de 3 m, quedaban sobre el asfalto)
 const NV=Math.max(1,Math.round(CALLE.vereda/X.SW)),SWW=X.W*X.SUB,curb=new Uint8Array(SWW*X.H*X.SUB),puntas=[],puntaVista=new Set(),RP=CIRCULACION.vehiculo.esquina;
 const built=(x,y)=>{if(X.exitOut.has(x+','+y))return false;const k=X.at(x,y);return X.isSolid(k)||X.ROOF.has(k);};
 for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){
  const k=X.kind[y*X.W+x];if(k!==X.K.street&&k!==X.K.avenue)continue;
  // (andén donde el 2D lo pone: junto a todo lo que no es calle —lo construido, y también plazas, patios, parques y
  // callejones—; la salida del muro, no. Así frente a una plaza el árbol de la vereda queda en el andén y no en el asfalto)
  const lado=(xx,yy)=>{if(X.exitOut.has(xx+','+yy))return false;const k=X.at(xx,yy);return k!==X.K.street&&k!==X.K.avenue;};
  const L=lado(x-1,y),R=lado(x+1,y),U=lado(x,y-1),D=lado(x,y+1);
  for(let j=0;j<X.SUB;j++)for(let i=0;i<X.SUB;i++){
   // (la punta de la manzana en un cruce, 2026-10-16: redondeada como dice el 2D —el cordón con radio
   // CIRCULACION.vehiculo.esquina desde la esquina de la manzana—; cuadrada, los autos que doblaban a la derecha la
   // pisaban. Un cuarto entra si su centro queda a menos de radio − 0,1 de la esquina)
   const pu=(ci,cj)=>Math.hypot((i+.5)*X.SW-ci*X.S,(j+.5)*X.SW-cj*X.S)<=CIRCULACION.vehiculo.esquina-.1;
   const on=(i<NV&&L)||(i>=X.SUB-NV&&R)||(j<NV&&U)||(j>=X.SUB-NV&&D);
   // (2026-10-16, Miguel: «que las esquinas de los andenes se vean curvas»: la punta ya no va en cuadros de 1 m —escalonada—
   // sino como un cuarto de círculo de radio CIRCULACION.vehiculo.esquina con centro en la esquina de la manzana: esos cuartos
   // quedan marcados 2 y se dibujan aparte —puntas—; la física mira la distancia al centro)
   const pq=(ci,cj)=>{const k=x+','+y+','+ci+','+cj;if(!puntaVista.has(k)){puntaVista.add(k);puntas.push({cx:(x+ci)*X.S,cz:(y+cj)*X.S,dx:ci?-1:1,dz:cj?-1:1});}return 2;};
   const pt=!on&&((i<NV&&j<NV&&lado(x-1,y-1)&&pq(0,0))||(i>=X.SUB-NV&&j<NV&&lado(x+1,y-1)&&pq(1,0))||(i<NV&&j>=X.SUB-NV&&lado(x-1,y+1)&&pq(0,1))||(i>=X.SUB-NV&&j>=X.SUB-NV&&lado(x+1,y+1)&&pq(1,1)));
   if(on)curb[(y*X.SUB+j)*SWW+x*X.SUB+i]=1;else if(pt)curb[(y*X.SUB+j)*SWW+x*X.SUB+i]=2;
  }
 }
 const curbAt=(sx,sy)=>sx>=0&&sy>=0&&sx<SWW&&sy<X.H*X.SUB&&curb[sy*SWW+sx]>=1;
 // (en una punta, la vereda es el cuarto de círculo: a ≤ RP del centro, del lado de la manzana)
 const enPunta=(px,pz)=>{for(const p of puntas){const ux=(px-p.cx)*p.dx,uz=(pz-p.cz)*p.dz;if(ux>=0&&uz>=0&&ux<=NV*X.SW&&uz<=NV*X.SW)return Math.hypot(ux,uz)<=RP;}return false;};
 for(let sy=0;sy<X.H*X.SUB;sy++)for(let sx=0;sx<SWW;sx++){
  if(!curbAt(sx,sy)||curb[sy*SWW+sx]===2)continue;const x0=sx*X.SW,z0=sy*X.SW;
  X.q('sidewalk').flat(x0,z0,x0+X.SW,z0+X.SW,X.CURB,true,{us:1/X.S});
  for(const [dx,dy] of X.DIRS){const nx=sx+dx,ny=sy+dy;if(curbAt(nx,ny))continue;const pk=X.at(Math.floor(nx/X.SUB),Math.floor(ny/X.SUB));if(!X.OPEN.has(pk)&&pk!==X.K.border)continue;// (también hacia el muro de la ciudad: sin esa cara la vereda se veía flotando 15 cm —validar-empalmes, 2026-10-16—)
   const cx=x0+X.SW/2+dx*X.SW/2,cz=z0+X.SW/2+dy*X.SW/2;X.q('sidewalk').wall(cx-dy*X.SW/2,cz-dx*X.SW/2,cx+dy*X.SW/2,cz+dx*X.SW/2,0,X.CURB,dx,dy,{us:1/X.S,vs:1/X.S});}
 }

  X.WORLD_TIMES.lap('pintura');
 return {puntas,RP,built,SWW,curbAt,curb,enPunta};}
