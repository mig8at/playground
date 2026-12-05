// LAS LÍNEAS DE BUS Y SUS PARADEROS (2026-11-26, Miguel: «paraderos… que cada bus tenga sus propias rutas para movilizarse por todo el mapa…
// que ayude en serio»). Puro, sobre la grilla de carriles del tráfico (engine/trafico.js le pasa lo suyo: qué es cada casilla, por dónde se
// puede ir y por dónde entra un bus). Antes los buses andaban al azar, como los carros: no se podía saber adónde iba uno.
//  · PARADEROS: en el medio de una cuadra —lejos de los cruces—, sobre un carril de un solo sentido por donde entra un bus; el bus para
//    con su centro ahí y el andén le queda a la derecha. De todos los lugares posibles se eligen los más repartidos (cada uno, el más lejos
//    de los ya elegidos), sólo entre los que se alcanzan unos a otros manejando.
//  · LÍNEAS: los paraderos se reparten por su rumbo desde el centro de la ciudad, salteados: cada línea da la vuelta ENTERA a la ciudad,
//    de paradero en paradero, y vuelve a empezar. Dos líneas no comparten paradero.
//  · EL CAMINO: para cada paradero, cuántas casillas faltan desde cualquier otra para llegar a él manejando (campo); en cada cruce el bus
//    toma la salida que más lo acerca al próximo.
// armarLineas({W, H, S, drive, axis, allows, bus, laneOff}, {lineas, porLinea, buses}) → {paraderos, lineas, falta(i, cx, cy, d)}
//   falta: cuántas casillas quedan hasta el paradero i desde esa casilla yendo con ese rumbo
//   paradero (linea −1: quedó sin línea, no se usa): {i, cx, cy, d: [dx, dy], x, z (donde para el centro del bus), anden: {x, z} (donde espera la gente), linea, orden}
//   línea: {id, nombre, color, paraderos: [i…], vuelta (casillas de una vuelta entera)}
export const LINEAS={porLinea:6,cuadra:2,espera:8,colores:['#e4572e','#2e86de','#17a589','#f4b400','#8e44ad','#d81b60','#6d4c41','#00838f']};
const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
export function armarLineas({W,H,S=6,drive,axis,allows,bus=()=>true,cebra=()=>false,laneOff=()=>0},{lineas=null,porLinea=LINEAS.porLinea,buses=4}={}){
 const ok=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&drive(x,y)&&bus(x,y),recta=(x,y)=>{const a=axis(x,y);return a==='h'||a==='v';};
 // (¿se puede pasar de a hacia b —su vecina en d—? de una casilla de calle sólo se sale en su sentido; a una, sólo en el suyo; el cruce, libre)
 const paso=(ax,ay,d)=>{const bx=ax+d[0],by=ay+d[1];if(!ok(ax,ay)||!ok(bx,by))return false;if(recta(ax,ay)&&!allows(ax,ay,d[0],d[1]))return false;return axis(bx,by)==='j'||allows(bx,by,d[0],d[1]);};
 // (el campo de un destino: casillas que faltan para llegar a él, hacia atrás desde él. El estado lleva el RUMBO —en una calle, hacia dónde
 // se va; en un cruce, con qué rumbo se entró a él—: de un cruce no se sale hacia atrás de como se entró, igual que en el tráfico; sin eso
 // el campo mandaba a dar la vuelta en U donde no se puede y el bus quedaba dando vueltas sin llegar)
 const di=d=>d[0]===1?0:d[0]===-1?1:d[1]===1?2:3,esJ=(x,y)=>axis(x,y)==='j';
 const campoDe=(tx,ty,td)=>{const D=new Float32Array(W*H*4).fill(Infinity),k0=(ty*W+tx)*4+di(td),q=[k0];D[k0]=0;
  const pon=(k,v)=>{if(D[k]===Infinity){D[k]=v;q.push(k);}};
  for(let h=0;h<q.length;h++){const s=q[h],e=DIRS[s&3],c=s>>2,nx=c%W,ny=(c-nx)/W,v=D[s]+1;
   if(!esJ(nx,ny)){// (a una casilla de calle con rumbo e se llega desde la de atrás: otra de calle con el mismo rumbo, o un cruce al que no se entró de frente)
    const kx=nx-e[0],ky=ny-e[1];if(!ok(kx,ky))continue;if(esJ(kx,ky)){for(let g=0;g<4;g++)if(!(DIRS[g][0]===-e[0]&&DIRS[g][1]===-e[1]))pon((ky*W+kx)*4+g,v);}else if(allows(kx,ky,e[0],e[1]))pon((ky*W+kx)*4+(s&3),v);}
   else for(const d of DIRS){// (a una casilla de cruce, entrado con rumbo e: desde otra del cruce —mismo rumbo de entrada— o desde la calle, si venía con e)
    const kx=nx-d[0],ky=ny-d[1];if(!ok(kx,ky))continue;if(esJ(kx,ky))pon((ky*W+kx)*4+(s&3),v);else if(d[0]===e[0]&&d[1]===e[1]&&allows(kx,ky,e[0],e[1]))pon((ky*W+kx)*4+(s&3),v);}}
  return D;};
 // los lugares posibles: una casilla recta de un solo sentido, con LINEAS.cuadra casillas rectas a cada lado y sin cebra encima
 const lugares=[];for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(!ok(x,y)||!recta(x,y))continue;const ds=DIRS.filter(d=>allows(x,y,d[0],d[1]));if(ds.length!==1)continue;const d=ds[0];let bien=true;
  for(let k=-LINEAS.cuadra;k<=LINEAS.cuadra&&bien;k++){const nx=x+d[0]*k,ny=y+d[1]*k;if(!ok(nx,ny)||!recta(nx,ny)||cebra(nx,ny))bien=false;}if(bien)lugares.push({cx:x,cy:y,d});}
 if(lugares.length<2)return {paraderos:[],lineas:[],campo:()=>null,falta:()=>Infinity};
 // sólo los que se alcanzan unos a otros: desde y hacia el lugar más central
 {const mx=W/2,my=H/2,c=lugares.reduce((m,l)=>Math.hypot(l.cx-mx,l.cy-my)<Math.hypot(m.cx-mx,m.cy-my)?l:m),Dc=campoDe(c.cx,c.cy,c.d);for(const l of lugares){l.va=Dc[(l.cy*W+l.cx)*4+di(l.d)]<Infinity;l.D=null;}
  for(const l of lugares)if(l.va){l.D=campoDe(l.cx,l.cy,l.d);l.va=l.D[(c.cy*W+c.cx)*4+di(c.d)]<Infinity;}}
 const buenos=lugares.filter(l=>l.va);if(buenos.length<2)return {paraderos:[],lineas:[],campo:()=>null,falta:()=>Infinity};
 // cuántas líneas y cuántos paraderos; los más repartidos
 const nL=Math.max(1,Math.min(lineas??Math.max(2,Math.round(buses/2)),LINEAS.colores.length,Math.floor(buenos.length/3))),quiero=Math.min(buenos.length,nL*porLinea);
 const mx=buenos.reduce((a,l)=>a+l.cx,0)/buenos.length,my=buenos.reduce((a,l)=>a+l.cy,0)/buenos.length;
 const elegidos=[buenos.reduce((m,l)=>Math.hypot(l.cx-mx,l.cy-my)>Math.hypot(m.cx-mx,m.cy-my)?l:m)];
 while(elegidos.length<quiero){let mejor=null,dm=-1;for(const l of buenos){if(elegidos.includes(l))continue;const d=Math.min(...elegidos.map(e=>Math.hypot(e.cx-l.cx,e.cy-l.cy)));if(d>dm){dm=d;mejor=l;}}if(!mejor||dm<3)break;elegidos.push(mejor);}
 // por rumbo desde el centro, salteados: cada línea da la vuelta entera
 elegidos.sort((a,b)=>Math.atan2(a.cy+.5-my,a.cx+.5-mx)-Math.atan2(b.cy+.5-my,b.cx+.5-mx));
 const paraderos=elegidos.map((l,i)=>{const d=l.d,o=laneOff(l.cx,l.cy,d)??0,x=(l.cx+.5)*S-d[1]*o,z=(l.cy+.5)*S+d[0]*o;return {i,cx:l.cx,cy:l.cy,d,x,z,anden:{x:x-d[1]*2.6,z:z+d[0]*2.6},linea:i%nL,orden:Math.floor(i/nL),D:l.D};});
 const L=[];for(let k=0;k<nL;k++){const ps=paraderos.filter(p=>p.linea===k).map(p=>p.i);if(ps.length<2){for(const i of ps)paraderos[i].linea=-1;continue;}
  let vuelta=0;for(let j=0;j<ps.length;j++){const a=paraderos[ps[j]],b=paraderos[ps[(j+1)%ps.length]];vuelta+=b.D[(a.cy*W+a.cx)*4+di(a.d)];}
  L.push({id:L.length,nombre:String(L.length+1),color:LINEAS.colores[L.length%LINEAS.colores.length],paraderos:ps,vuelta});for(const i of ps)paraderos[i].linea=L.length-1;}
 return {paraderos,lineas:L,campo:i=>paraderos[i]?.D||null,falta:(i,cx,cy,d)=>paraderos[i]?.D[(cy*W+cx)*4+di(d)]??Infinity};}
