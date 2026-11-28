// POR DÓNDE CAMINA UN PEATÓN, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearPeatones(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.


export function crearPeatones(X){
 // ---------- Por dónde camina un peatón: veredas, cebras, plazas, patios y callejones (en cuartos de casilla) ----------
 const SH=X.H*X.SUB,ped=new Uint8Array(X.SWW*SH),pedSet=(sx,sy)=>{if(sx>=0&&sy>=0&&sx<X.SWW&&sy<SH)ped[sy*X.SWW+sx]=1;};
 for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){
  const k=X.kind[y*X.W+x],i=y*X.W+x;
  if(k===X.K.plaza||k===X.K.alley||k===X.K.courtyard){for(let j=0;j<X.SUB;j++)for(let ii=0;ii<X.SUB;ii++)pedSet(x*X.SUB+ii,y*X.SUB+j);continue;}
  if(!X.road(x,y))continue;
  for(let j=0;j<X.SUB;j++)for(let ii=0;ii<X.SUB;ii++)if(X.curbAt(x*X.SUB+ii,y*X.SUB+j))pedSet(x*X.SUB+ii,y*X.SUB+j);
  if(X.junction(x,y))continue;
  const horiz=X.hRun[i]>2&&X.vRun[i]<=2,vert=X.vRun[i]>2&&X.hRun[i]<=2;
  // La cebra: la franja de la casilla pegada al cruce, de vereda a vereda.
  if(horiz)for(const side of [-1,1])if(X.junction(x+side,y))for(let j=0;j<X.SUB;j++)pedSet(x*X.SUB+(side<0?0:X.SUB-1),y*X.SUB+j);
  if(vert)for(const side of [-1,1])if(X.junction(x,y+side))for(let ii=0;ii<X.SUB;ii++)pedSet(x*X.SUB+ii,y*X.SUB+(side<0?0:X.SUB-1));
 }
 // Los edificios de vivienda también se caminan (puerta, cuartos y pasillos): la gente entra y sale. Los objetivos y la
 // comisaría no.
 for(let y=0;y<X.H;y++)for(let x=0;x<X.W;x++){const k=X.kind[y*X.W+x];if(k!==X.K.door&&k!==X.K.room&&k!==X.K.hall)continue;
  const b=X.owner[y*X.W+x]>=0?X.blocks[X.owner[y*X.W+x]]:null;if(!b||b.site||b.station)continue;for(let j=0;j<X.SUB;j++)for(let ii=0;ii<X.SUB;ii++)pedSet(x*X.SUB+ii,y*X.SUB+j);}

 // Las escalinatas (planta baja levantada) ocupan la vereda entera: sus casillas se sacan y la gente las rodea por la
 // franja de calle pegada al cordón (un metro más afuera, un metro más a cada lado).
 for(const list of X.stoopsByCell.values())for(const st of list){const tx=-st.nz,tz=st.nx;
  const cellAt=(sv,tv)=>[Math.floor((st.x+st.nx*sv+tx*tv)/X.SW),Math.floor((st.z+st.nz*sv+tz*tv)/X.SW)];
  for(const sv of [.5])for(const tv of [-.5,.5]){const [sx,sy]=cellAt(sv,tv);if(sx>=0&&sy>=0&&sx<X.SWW&&sy<SH)ped[sy*X.SWW+sx]=0;}
  for(const tv of [-1.5,-.5,.5,1.5])pedSet(...cellAt(1.5,tv));}

  X.WORLD_TIMES.lap('toldos');
 return {SH,ped};}
