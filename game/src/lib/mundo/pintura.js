// LA PINTURA DE LA CALLE, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearPintura(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.


export function crearPintura(X){
 // ---------- Pintura de la calle: doble amarilla en las avenidas (un carril por sentido) y cebras antes de cada cruce.
 X.capa('calle:suelo');// Las calles angostas son de doble vía (un carril por sentido): línea blanca discontinua al centro.
 // las puntas: un abanico de triángulos a la altura de la vereda y el cordón por el arco (de 0 a CURB, mirando a la calle)
 {const Qs=X.q('sidewalk'),N=12;for(const p of X.puntas){const P=k=>{const a=k/N*Math.PI/2;return [p.cx+p.dx*X.RP*Math.cos(a),p.cz+p.dz*X.RP*Math.sin(a)];};
   for(let k=0;k<N;k++){const [ax,az]=P(k),[bx,bz]=P(k+1),uv=[p.cx/X.S,p.cz/X.S,ax/X.S,az/X.S,bx/X.S,bz/X.S,bx/X.S,bz/X.S];
    // (con la normal hacia arriba)
    const sg=Math.sign((ax-p.cx)*(bz-p.cz)-(az-p.cz)*(bx-p.cx));const A=[p.cx,X.CURB,p.cz],B=[ax,X.CURB,az],C=[bx,X.CURB,bz];if(sg<0)Qs.tri(A,B,C,[0,1,0],uv);else Qs.tri(A,C,B,[0,1,0],uv);
    const mx=(ax+bx)/2-p.cx,mz=(az+bz)/2-p.cz,ml=Math.hypot(mx,mz)||1;Qs.wall(ax,az,bx,bz,0,X.CURB,mx/ml,mz/ml,{us:1/X.S,vs:1/X.S});}}}
 const road=(x,y)=>{const k=X.at(x,y);return k===X.K.street||k===X.K.avenue;};
 const hRun=new Int16Array(X.W*X.H),vRun=new Int16Array(X.W*X.H);
 for(let y=0;y<X.H;y++){let x=0;while(x<X.W){if(!road(x,y)){x++;continue;}let e=x;while(e<X.W&&road(e,y))e++;for(let i=x;i<e;i++)hRun[y*X.W+i]=e-x;x=e;}}
 for(let x=0;x<X.W;x++){let y=0;while(y<X.H){if(!road(x,y)){y++;continue;}let e=y;while(e<X.H&&road(x,e))e++;for(let i=y;i<e;i++)vRun[i*X.W+x]=e-y;y=e;}}
 const junction=(x,y)=>x>=0&&y>=0&&x<X.W&&y<X.H&&road(x,y)&&hRun[y*X.W+x]>2&&vRun[y*X.W+x]>2;
 const WHITE=[.95,.95,.92],YELLOW=[.95,.78,.25],mk=X.q('marking'),Y0=.012;
 const strip=(x0,z0,x1,z1,col)=>mk.flat(x0,z0,x1,z1,Y0,true,{col});
 for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){
  if(!road(x,y)||junction(x,y))continue;const i=y*X.W+x,x0=x*X.S,z0=y*X.S,cx=x0+X.S/2,cz=z0+X.S/2,av=X.kind[i]===X.K.avenue;
  const horiz=hRun[i]>2&&vRun[i]<=2,vert=vRun[i]>2&&hRun[i]<=2;
  if(horiz){
   if(av&&X.at(x,y+1)===X.K.avenue){const z=z0+X.S;strip(x0,z-.16,x0+X.S,z-.05,YELLOW);strip(x0,z+.05,x0+X.S,z+.16,YELLOW);}
   if(!av&&vRun[i]===1)for(let xx=x0+.4;xx<x0+X.S-.2;xx+=2)strip(xx,cz-.06,xx+1.1,cz+.06,WHITE);
   const zA=z0+(X.built(x,y-1)?X.SW:0),zB=z0+X.S-(X.built(x,y+1)?X.SW:0);
   if(X.mobiliario)for(const side of [-1,1])if(junction(x+side,y)){const xe=side<0?x0:x0+X.S,xa=side<0?xe+.25:xe-1.45;for(let z=zA+.15;z+.3<=zB;z+=.6)strip(xa,z,xa+1.2,z+.3,WHITE);}
  }else if(vert){
   if(av&&X.at(x+1,y)===X.K.avenue){const xx=x0+X.S;strip(xx-.16,z0,xx-.05,z0+X.S,YELLOW);strip(xx+.05,z0,xx+.16,z0+X.S,YELLOW);}
   if(!av&&hRun[i]===1)for(let zz=z0+.4;zz<z0+X.S-.2;zz+=2)strip(cx-.06,zz,cx+.06,zz+1.1,WHITE);
   const xA=x0+(X.built(x-1,y)?X.SW:0),xB=x0+X.S-(X.built(x+1,y)?X.SW:0);
   if(X.mobiliario)for(const side of [-1,1])if(junction(x,y+side)){const ze=side<0?z0:z0+X.S,za=side<0?ze+.25:ze-1.45;for(let xx=xA+.15;xx+.3<=xB;xx+=.6)strip(xx,za,xx+.3,za+1.2,WHITE);}
  }
 }


  X.WORLD_TIMES.lap('peatones');
 return {road,junction,hRun,vRun};}
