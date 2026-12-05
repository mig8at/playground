// EL TRÁFICO, SIN DIBUJO (2026-11-26, Miguel: «el movimiento de los carros, que sea lo más realista posible… dinámicas de semáforos… carros en
// toda la ciudad… sólo cajas para validar el giro, que se estacionen, que no se choquen… calcula la lógica en la mesa antes de pasarlo al
// mapa»). La simulación que antes vivía dentro de lib/traffic3d.js, sacada al motor tal cual —para que la usen el juego, la mesa
// (views/TraficoView.vue) y la prueba (harness/pruebas/validar-flota.mjs) sin three.js—:
//  · carriles por la derecha (engine/carriles3d.js grillaCarriles): en una calle de dos casillas un carril por sentido; en la avenida de
//    tres, los de afuera de un sentido cada uno y el del medio de los dos;
//  · cada vehículo lleva su ruta como tramos de una casilla, que cubren su cuerpo y están RESERVADOS: nadie más entra ahí; para cruzar,
//    reserva el cruce entero y la salida de una vez (así no se arma un anillo trancado);
//  · en el cruce sigue derecho o dobla a una salida legal, por una curva de carril a carril;
//  · semáforos en los cruces de avenida (los del equipamiento: crucesCiudad), un ciclo para toda la ciudad (engine/transito.js luz);
//    con rojo para en la línea de pare, con amarillo decide; en los cruces sin semáforo, cede (TRANSITO.ceda);
//  · frena a tiempo para las curvas, el final de lo reservado, la gente y el jugador;
//  · si igual se tranca un anillo, el que más lleva esperando reaparece lejos.
// roads: {W, H, road(x, y), exits} —roadsDe(plan) la arma del mapa del plano; el juego pasa la de world3d, con las salidas de la isla—.
// hacer(tipo, r) → {len, wid, vmax, …}: lo que mide cada vehículo (por defecto, cajas: CAJAS); soltar(m), si no se pudo poner.
import {grillaCarriles,CARRIL} from './carriles3d.js';
import {luz,curva,amarillo,objetivo,paso,PISA} from './transito.js';
import {TRANSITO} from './medidas.js';
import {crucesCiudad} from './veredas.js';
import {redMonte,PASEO} from './monte.js';
import {armarLineas,LINEAS} from './lineas.js';

const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
// (las medidas de cada tipo, en cajas: las del dibujo de siempre de traffic3d)
// (vmax, m/s: 2026-11-26, Miguel: «los carros deberían moverse más rápido que el peatón» —el jugador camina a 5,2 m/s y el bus iba a 5,5–6,7—:
// ahora entre el límite de calle y el de avenida de CIRCULACION.vehiculo.velocidad, 30 y 50 km/h; el bus, de 32 a 38 km/h)
export const CAJAS={car:{len:4.2,wid:1.76,alto:1.5,vmax:[8.5,11.5]},taxi:{len:4.2,wid:1.76,alto:1.5,vmax:[8.5,11.5]},cop:{len:4.4,wid:1.8,alto:1.5,vmax:[9.5,12]},moto:{len:2,wid:.8,alto:1.6,vmax:[8.5,11]},bus:{len:8.5,wid:2.45,alto:3,vmax:[9,10.5]}};
export const cajaDe=(tipo,r)=>{const c=CAJAS[tipo]||CAJAS.car;return {len:c.len,wid:c.wid,alto:c.alto,vmax:c.vmax[0]+r()*(c.vmax[1]-c.vmax[0])};};
// (la mezcla: carro 64 %, taxi 20 %, patrulla 6 %, bus 10 %. 2026-11-26, Miguel: «no vamos a poner motos ni bicicletas… sólo carros y
// buses»: la moto sale de la mezcla —su caja queda en CAJAS por si vuelve—)
// (los giros: el radio que se busca en un cruce —m—, el más amplio que se usa, y cuánto antes del cruce puede empezar el arco)
// (las colisiones con los vehículos —blocks, sobre, alLado—: paso, cuánto por debajo del techo se está encima; alto, lo más alto que se trepa;
// trepa, a cuánto del costado se puede trepar; adentro, cuánto se entra en el techo al subir)
export const COLISION={paso:.3,alto:3.3,trepa:.45,adentro:.45};
export const GIRO={quiere:4.5,tope:10,antes:3,largo:6};
export const tipoAlAzar=r=>{const p=r();return p<.64?'car':p<.84?'taxi':p<.9?'cop':'bus';};
// La red de calles del mapa del plano: calle y avenida (los mismos que world3d road).
// (los quioscos de las avenidas son avenida, como en el 3D —world3d: «en 3D las avenidas van sin kioscos»—; sin esto la avenida quedaba
// cortada en el quiosco, los carriles de alrededor salían con el lado cambiado y un carro iba por el andén —validar-peatones, 2026-11-26—)
export function roadsDe(plan,{monte=true}={}){const {W,H}=plan.map,k0=plan.map.kind,KIOSCO=13,AV=1;
 const enAvenida=i=>{const x=i%W,y=(i-x)/W;return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{const nx=x+dx,ny=y+dy;return nx>=0&&ny>=0&&nx<W&&ny<H&&k0[ny*W+nx]===AV;});};
 const kind=k0.map((k,i)=>k===KIOSCO&&enAvenida(i)?AV:k);const at=(x,y)=>x<0||y<0||x>=W||y>=H?-1:kind[y*W+x];
 // (LOS PORTONES CON CAMINO AL MONTE —engine/monte.js, 2026-11-26—: la casilla del muro es calle, como en el 3D, y la salida lleva sus paseos)
 const RM=monte?redMonte(plan):null,exits=RM?.salidas||[];for(const e of exits)for(const [cx,cy] of e.cells)kind[cy*W+cx]=e.avenida?AV:0;
 return {W,H,at,kind,road:(x,y)=>{const k=at(x,y);return k===0||k===1;},exits,circuitos:RM?.circuitos||[],largoMonte:RM?.largo||0};}

export function crearTrafico(roads,{seed=1,density=1,cantidad=null,plan=null,S=6,hacer=cajaDe,soltar=null,tipo=tipoAlAzar,paseos=null,conLineas=true,lineas=null,vecinos=null}={}){
 const tipoAlAzar=tipo;
 let cebrasFn=null,cebrasTodas=[];// (las cebras —engine/peatones.js setCebras—: las que hay que respetar ahora, y todas)
 const {W,H,road}=roads,r=rng(seed*31+7);
 // Las salidas de la isla (world.roads.exits): la casilla del muro es calle y, afuera, la avenida termina en una mini
 // rotonda. Un vehículo que sale por ahí hace un solo tramo «de paseo» (exc): la avenida por su carril, la vuelta a la
 // rotonda dejando la isla a la izquierda y el regreso por el otro carril hasta el muro. Uno por salida a la vez.
 const exitList=(roads.exits||[]).filter(e=>e.paseos?.length||e.rot&&e.P?.length>1),exitAt=new Map(exitList.flatMap((e,i)=>(e.paseos?e.cells:[e.gate]).map(c=>[(c[0]+e.dir[0])+','+(c[1]+e.dir[1]),i])));
 const drive=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&road(x,y);
 // La grilla de carriles (engine/carriles3d.js): qué es cada casilla, su sentido y dónde va el auto a lo ancho.
 // (LOS PORTONES AL MONTE —2026-11-26—: la casilla del muro es un pedacito de calle de una casilla de largo, y metida en la grilla de
 // carriles hacía que la calle de enfrente midiera una casilla más de ancho —como una avenida—: ahí el carril cambiaba de lado y el carro
 // zigzagueaba. La grilla de la ciudad se arma sin los portones; el portón tiene la suya —él y lo que tiene enfrente, como una calle recta:
 // su eje, su sentido por la derecha y su carril—, y lo que tiene enfrente, a todo el ancho de su calle, es un cruce)
 const pCel=new Set(),pFrente=new Set(),pCalle=new Set();for(const e of exitList){if(!e.paseos)continue;for(const [cx,cy] of e.cells){pCel.add(cy*W+cx);pCalle.add(cy*W+cx);for(let k=1;k<=4;k++){const fx=cx-e.dir[0]*k,fy=cy-e.dir[1]*k;if(!drive(fx,fy))break;pCalle.add(fy*W+fx);if(k<=e.cells.length)pFrente.add(fy*W+fx);}}}
 const enP=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&pCel.has(y*W+x),enF=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&pFrente.has(y*W+x);
 const GC0=grillaCarriles(W,H,(x,y)=>drive(x,y)&&!pCel.has(y*W+x),S),GP=pCel.size?grillaCarriles(W,H,(x,y)=>x>=0&&y>=0&&x<W&&y<H&&pCalle.has(y*W+x),S):null;
 const GC={hR:GC0.hR,vR:GC0.vR,axis:(x,y)=>enP(x,y)?GP.axis(x,y):enF(x,y)?'j':GC0.axis(x,y),sentido:(x,y,dx,dy)=>enP(x,y)?GP.sentido(x,y,dx,dy):enF(x,y)?true:GC0.sentido(x,y,dx,dy),
  laneOff:(x,y,d)=>enP(x,y)?GP.laneOff(x,y,d):enF(x,y)?null:GC0.laneOff(x,y,d),middle:(x,y)=>enP(x,y)?GP.middle(x,y):enF(x,y)?false:GC0.middle(x,y)},{hR,vR,axis,laneOff,middle}=GC;
 // Calles angostas: tramos entre cruces (de doble vía). Un tramo sin salida (no termina en un cruce por los dos lados)
 // queda fuera del tráfico: ahí no hay dónde dar la vuelta.
 const single=(x,y)=>{const ax=axis(x,y),i=y*W+x;return ax==='h'&&vR[i]===1||ax==='v'&&hR[i]===1;};
 const segOf=new Int32Array(W*H).fill(-1),segs=[];
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  if(!drive(x,y)||!single(x,y)||segOf[y*W+x]>=0)continue;
  const ax=axis(x,y),[dx,dy]=ax==='h'?[1,0]:[0,1];let sx=x,sy=y;while(drive(sx-dx,sy-dy)&&single(sx-dx,sy-dy)&&axis(sx-dx,sy-dy)===ax)sx-=dx,sy-=dy;
  const cells=[];let ex=sx,ey=sy;while(drive(ex,ey)&&single(ex,ey)&&axis(ex,ey)===ax){cells.push([ex,ey]);segOf[ey*W+ex]=segs.length;ex+=dx;ey+=dy;}
  const a=[sx-dx,sy-dy],b=[ex,ey],isJ=([u,v])=>drive(u,v)&&axis(u,v)==='j'||exitAt.has(u+','+v);
  segs.push({ax,cells,a,b,dead:!isJ(a)||!isJ(b)});
 }
 const open=(x,y)=>drive(x,y)&&!(segOf[y*W+x]>=0&&segs[segOf[y*W+x]].dead);
 // (2026-11-26, validar-peatones: en una casilla de calle o de avenida —'h', 'v'— sólo se avanza a lo largo de su eje: antes se podía
 // salir de un cruce de costado sobre una avenida, seguir así y doblar contra el edificio, con el carril encima del andén)
 function allows(x,y,dx,dy){if(!open(x,y)||!GC.sentido(x,y,dx,dy))return false;const ax=axis(x,y);return !(ax==='h'&&dy!==0||ax==='v'&&dx!==0);}
 // Los cruces: grupos de casillas de cruce (para armar el camino por dentro).
 const jid=new Int32Array(W*H).fill(-1),clusters=[];
 for(let i=0;i<W*H;i++){const x=i%W,y=(i-x)/W;if(jid[i]>=0||!drive(x,y)||axis(x,y)!=='j')continue;const q=[i];jid[i]=clusters.length;for(let h=0;h<q.length;h++){const k=q[h],kx=k%W,ky=(k-kx)/W;for(const [ddx,ddy] of DIRS){const nx=kx+ddx,ny=ky+ddy;if(drive(nx,ny)&&axis(nx,ny)==='j'&&jid[ny*W+nx]<0){jid[ny*W+nx]=clusters.length;q.push(ny*W+nx);}}}clusters.push(q);}

 // Los cruces con semáforo (los de la avenida: crucesCiudad, como el equipamiento): sus casillas, y de ahí sus grupos.
 const conSemaforo=new Set();
 if(plan?.map)for(const c of crucesCiudad(plan.map)){if(!c.av)continue;for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=c.x1;x++)if(jid[y*W+x]>=0)conSemaforo.add(jid[y*W+x]);}
 const semaforo=(x,y)=>jid[y*W+x]>=0&&conSemaforo.has(jid[y*W+x]);
 let reloj=0;// (s de la ronda: el ciclo de los semáforos)
 // big: un bus (no entra a las calles de doble vía: no caben él y uno de frente; va por avenidas y cruces).
 function choose(x,y,[dx,dy],prevJunction,big=false){
  const okCell=(nx,ny)=>!(big&&lane(nx,ny));
  if(!big&&exitAt.has((x+dx)+','+(y+dy))&&saleAhora(exitAt.get((x+dx)+','+(y+dy))))return [dx,dy]; // sale de la ciudad: sigue a la avenida de afuera, o a dar su vuelta por el monte
  const ax=axis(x,y),straight=open(x+dx,y+dy)&&okCell(x+dx,y+dy)&&(allows(x+dx,y+dy,dx,dy)||axis(x+dx,y+dy)==='j');
  // (2026-11-26, validar-peatones: también en la fila del medio de una avenida —'x'— sigue derecho si puede; antes podía doblar ahí, de
  // costado, y al terminar la curva quedaba con el carril del lado equivocado, encima del andén)
  if((ax==='h'||ax==='v'||ax==='x'||prevJunction)&&straight)return [dx,dy];
  const opts=[];for(const o of DIRS){if(o[0]===-dx&&o[1]===-dy)continue;const nx=x+o[0],ny=y+o[1];if(open(nx,ny)&&okCell(nx,ny)&&(allows(nx,ny,o[0],o[1])||axis(nx,ny)==='j'))opts.push(o);}
  if(opts.length){const w=opts.map(o=>o[0]===dx&&o[1]===dy?3:1),tot=w.reduce((a,b)=>a+b,0);let p=r()*tot;for(let i=0;i<opts.length;i++){p-=w[i];if(p<=0)return opts[i];}return opts[0];}
  for(const o of DIRS)if(!(o[0]===-dx&&o[1]===-dy)&&open(x+o[0],y+o[1]))return o;
  return [-dx,-dy];
 }

 // (¿sale ahora al monte? no más de `paseos` afuera a la vez, y nadie en los primeros metros del camino: los de afuera no se reservan
 // casillas —van por un trazo—, se ceden el paso en los cruces del monte y se siguen a la vista)
 const PASEOS=paseos??6,porton=new Map(exitList.flatMap((e,i)=>e.paseos?e.cells.map(c=>[c[0]+','+c[1],i]):[]));
 function saleAhora(ei){const e=exitList[ei];if(!e.paseos)return true;const af=vehicles.filter(v=>!v.residente&&v.route?.some(g=>g.paseo));if(af.length>=PASEOS)return false;const p=e.paseos[0].pts[0];return !af.some(w=>Math.hypot(w.x-p[0],w.z-p[2])<28);}

 // ---------- Vehículos ----------
 // Cada uno lleva su ruta como una lista de tramos (una casilla cada uno, con su dirección de entrada y de salida) que
 // cubre su cuerpo, de la cola a la trompa. Las casillas de la ruta están RESERVADAS: nadie más entra ahí. Para
 // avanzar hay que reservar la casilla siguiente; para cruzar, el cruce entero y la salida de una vez (así no se arma
 // un anillo trancado).
 // Reservas: en una calle de doble vía, cada carril es su propia «casilla» (los de sentido contrario no se estorban); en
 // cruces y avenidas, la casilla entera.
 const N=W*H,owner=new Int32Array(N*3+exitList.length).fill(-1),lane=(x,y)=>drive(x,y)&&single(x,y)&&!(segOf[y*W+x]>=0&&segs[segOf[y*W+x]].dead);
 const LANE=1.05;
 // El carril del 2D (2026-10-16, Miguel: «el movimiento de los carros está mal»: iban por el centro de su casilla, a 3 m
 // del eje de una calle de 12 m —el borde del asfalto: el 45 % del tiempo, con la vereda debajo—). circulacion.js pone
 // cada carril a la derecha del sentido, a CIRCULACION.vehiculo.carril/2 del eje de la calle: laneOff es cuánto hay que
 // correrse a la derecha desde el centro de la casilla (cx, cy) yendo hacia d para quedar ahí. null en un cruce (ahí
 // se sigue el corrimiento que se traía y se toma el de la calle de salida).
 // (al sumar tramos a una ruta: lo que no tiene corrimiento propio sigue el del tramo anterior)
 // (y el largo de un giro de 90°, el de su curva: un cuarto de círculo de radio S/2 + el corrimiento —la velocidad se
 // reparte por el largo; con S·0,785 fijo el auto aceleraba o frenaba al doblar—)
 // (continuo: un tramo empieza donde terminó el anterior —donde la calle cambia de ancho, el carril se corre a lo largo
 // del tramo y no de golpe, de costado—)
 const link=(route,more)=>{let prev=route.at(-1);for(const g of more){if(g.offIn==null||(prev&&!prev.exc&&!g.exc&&Math.abs(g.offIn-prev.offOut)>.05))g.offIn=prev?prev.offOut:g.offIn??0;if(g.offOut==null)g.offOut=g.offIn;/* (y comprobado donde cae, también después de empalmarlo con el anterior) */if(!g.exc){g.offIn=sano(g.cx,g.cy,g.din,g.offIn);g.offOut=sano(g.cx,g.cy,g.dout,g.offOut);/* (si cambió de lado, la salida del anterior lo sigue: sin salto entre tramos, la caja no queda atravesada barriendo el andén) */if(prev&&!prev.exc&&Math.abs(prev.offOut-g.offIn)>.05)prev.offOut=g.offIn;}
  if(!g.exc&&g.din[0]*g.dout[0]+g.din[1]*g.dout[1]===0){const A=[-g.din[0]*S/2-g.din[1]*g.offIn,-g.din[1]*S/2+g.din[0]*g.offIn],B=[g.dout[0]*S/2-g.dout[1]*g.offOut,g.dout[1]*S/2+g.dout[0]*g.offOut],K=g.din[0]?[B[0],A[1]]:[A[0],B[1]];
   const la=Math.hypot(K[0]-A[0],K[1]-A[1]),lb=Math.hypot(B[0]-K[0],B[1]-K[1]);g.len=Math.abs(la-lb)<.05?Math.PI/2*la:(la+lb)*.82;if(g.len<.5)g.len=.5;g.radio=Math.abs(la-lb)<.05?la:Math.min(la,lb);}
  else if(!g.exc&&g.din[0]===-g.dout[0]&&g.din[1]===-g.dout[1])g.radio=S/2;// (la vuelta en U)
  prev=g;}return more;};
 const isTurn=g=>!(g.din[0]===g.dout[0]&&g.din[1]===g.dout[1]);
 const segLen=g=>!isTurn(g)?S:g.din[0]===-g.dout[0]&&g.din[1]===-g.dout[1]?S*1.2:S*.785;
 // (2026-11-26, validar-flota: la casilla entera —un giro, un cruce— ocupa también sus dos carriles; antes era otra clave y uno que doblaba
 // y otro que seguía derecho por el carril entraban a la vez a la misma casilla: choques de metros)
 const seg=(cx,cy,din,dout)=>{const c=cy*W+cx,straight=din[0]===dout[0]&&din[1]===dout[1],key=(lane(cx,cy)||middle(cx,cy))&&straight?c+N*(din[0]+din[1]>0?1:2):c;
  // Corrimiento a la derecha al entrar y al salir de la casilla (en los bordes con una calle de doble vía).
  // (en una calle, el carril de esta casilla; en un cruce, el de la calle de donde viene y el de la de salida)
  const here=laneOff(cx,cy,din),g={cx,cy,din,dout,cells:key===c?[c,c+N,c+2*N]:[key],offIn:here??laneOff(cx-din[0],cy-din[1],din),offOut:here!=null&&straight?here:laneOff(cx+dout[0],cy+dout[1],dout)??(here!=null?laneOff(cx,cy,dout):null)};
  // (el carril, comprobado donde cae: si un corrimiento deja el carro a menos de un andén de un borde que no es calle, el del otro lado
  // —2026-11-26, validar-peatones: al salir de un cruce a la columna de afuera de una avenida el corrimiento podía quedar del lado del andén—)
  if(g.offIn!=null)g.offIn=sano(cx,cy,din,g.offIn);if(g.offOut!=null)g.offOut=sano(cx,cy,dout,g.offOut);g.len=segLen(g);return g;};
 // (¿un corrimiento `off` a la derecha de d, en la casilla, deja el centro del carro a más de un andén —CALLE.vereda, 3 m, y medio carro—
 // de todo borde con algo que no es calle? si no, y el del otro lado sí, ése)
 const VER=3+.9,sano=(cx,cy,d,off)=>{const bien=o=>{const px=(cx+.5)*S-d[1]*o,pz=(cy+.5)*S+d[0]*o,x0=cx*S,z0=cy*S;
   return !(!drive(cx-1,cy)&&px-x0<VER||!drive(cx+1,cy)&&x0+S-px<VER||!drive(cx,cy-1)&&pz-z0<VER||!drive(cx,cy+1)&&z0+S-pz<VER);};
  return bien(off)||!bien(-off)?off:-off;};
 const free=(cells,id)=>cells.every(c=>owner[c]<0||owner[c]===id);
 // (2026-11-26, validar-flota: reservar nunca pisa la de otro, y soltar sólo suelta lo que ya no está en el resto de la ruta —una casilla
 // puede estar en dos tramos, como la esquina de un giro—; antes se soltaba con el primer tramo y otro entraba con el vehículo adentro)
 const take=(cells,id)=>{for(const c of cells)if(owner[c]<0)owner[c]=id;};
 const sigue=(v,c)=>v.route?.some(g=>g.cells.includes(c));
 const drop=(cells,id,v=null)=>{for(const c of cells)if(owner[c]===id&&!(v&&sigue(v,c)))owner[c]=-1;};
 const starts=[];for(let y=0;y<H;y++)for(let x=0;x<W;x++){const ax=axis(x,y);if((ax==='h'||ax==='v')&&road(x,y)&&open(x,y)&&!(roads.exits||[]).some(e=>e.paseos&&e.cells.some(c=>c[0]===x&&c[1]===y)))starts.push([x,y]);}
 const count=cantidad??Math.max(4,Math.min(44,Math.round(starts.length/16*density)));
 const vehicles=[];
 // LAS LÍNEAS DE BUS (engine/lineas.js, 2026-11-26): los paraderos y las líneas sobre esta grilla; cada bus lleva la suya —v.linea: {k, j: el
 // paradero que sigue, t: lo que lleva detenido en él}—, en cada cruce toma la salida que más lo acerca a su próximo paradero, para en él
 // LINEAS.espera segundos con el centro en el paradero y sigue al siguiente; al terminar la vuelta, empieza otra.
 const LN=conLineas?armarLineas({W,H,S,drive,axis,allows,laneOff,bus:(x,y)=>!lane(x,y)&&!pCel.has(y*W+x)},{buses:Math.max(2,Math.round(count*.1)),lineas}):{paraderos:[],lineas:[],campo:()=>null,falta:()=>Infinity};
 const proximo=v=>LN.paraderos[LN.lineas[v.linea.k].paraderos[v.linea.j]],masCerca=(v,cx,cy,d)=>{const ps=LN.lineas[v.linea.k].paraderos;let m=0,dm=Infinity;ps.forEach((pi,j)=>{const f=LN.falta(pi,cx,cy,d);if(f<dm){dm=f;m=j;}});return m;};
 // Cruzar: de todas las salidas legales del cruce (calle o carril de su mano, sin volver por donde vino), una al azar
 // —seguir derecho pesa más—, y el camino por dentro del cruce hasta ella.
 const dirOf=(a,b)=>[b[0]-a[0],b[1]-a[1]];
 function junctionPath(x,y,din,big=false,campo=null){
  const id=jid[y*W+x],from=[x-din[0],y-din[1]],prev=new Map([[y*W+x,-1]]),q=[y*W+x];
  for(let h=0;h<q.length;h++){const k=q[h],kx=k%W,ky=(k-kx)/W;for(const [dx,dy] of DIRS){const nx=kx+dx,ny=ky+dy,nk=ny*W+nx;if(nx<0||ny<0||nx>=W||ny>=H||jid[nk]!==id||prev.has(nk))continue;prev.set(nk,k);q.push(nk);}}
  const exits=[];
  for(const k of q){const kx=k%W,ky=(k-kx)/W;for(const [dx,dy] of DIRS){const nx=kx+dx,ny=ky+dy;if(nx===from[0]&&ny===from[1])continue;/* (sin vuelta en U adentro del cruce —2026-11-26, validar-peatones: con las calles corridas a los dos lados del cruce se podía entrar hacia un lado y salir hacia el otro, y el corrimiento del carril, relativo al rumbo, quedaba del lado contrario: encima del andén—) */if(dx===-din[0]&&dy===-din[1])continue;if(!open(nx,ny)||axis(nx,ny)==='j'||!allows(nx,ny,dx,dy)||big&&lane(nx,ny))continue;/* (hacia un portón sólo si puede salir al monte: si no, iba hasta el muro y daba la vuelta sobre su eje) */{const pe=porton.get(nx+','+ny);if(pe!=null&&(big||!saleAhora(pe)))continue;}exits.push({k,exit:[nx,ny],d:[dx,dy],w:dx===din[0]&&dy===din[1]?3:1});}}
  if(!exits.length)return null;
  let pick=r()*exits.reduce((a,e)=>a+e.w,0),e=exits[0];for(const c of exits){pick-=c.w;if(pick<=0){e=c;break;}}
  /* (un bus de línea: la salida que más lo acerca a su próximo paradero) */if(campo!=null){let dm=Infinity;for(const c of exits){const d=LN.falta(campo,c.exit[0],c.exit[1],c.d);if(d<dm){dm=d;e=c;}}}
  const cells=[];for(let k=e.k;k>=0;k=prev.get(k))cells.unshift([k%W,Math.floor(k/W)]);cells.push(e.exit);return cells;
 }
 // El paseo de una salida: la polilínea (x, y, z) de ida, la vuelta a la rotonda y el regreso, por la derecha.
 const excPath=exitList.map(e=>{if(e.paseos)return null;const {P,H,rot:o}=e,pts=[],sideOf=(i,sg)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
   // derecha de la marcha (en x, z con y hacia arriba): (-tz, tx) mirando desde arriba con z hacia la pantalla
   // (a carril/2 del eje, como los carriles del 2D y los de las calles: con 1,05 el auto volvía a la calle de costado)
   return [P[i][0]-(b[1]-a[1])/l*CARRIL/2*sg,P[i][1]+(b[0]-a[0])/l*CARRIL/2*sg];};
  const lift=i=>H[i]+.07*Math.min(1,i/4);
  for(let i=0;i<P.length;i++){const [x,z]=sideOf(i,1);pts.push([x,lift(i),z]);}
  const e0=pts.at(-1),th0=Math.atan2(e0[2]-o.z,e0[0]-o.x),Rd=(o.isla+o.asf)/2,u=[o.x-P.at(-1)[0],o.z-P.at(-1)[1]];
  const back=[];for(let i=P.length-1;i>=0;i--){const [x,z]=sideOf(i,-1);back.push([x,lift(i),z]);}
  const th1=Math.atan2(back[0][2]-o.z,back[0][0]-o.x),far=Math.atan2(u[1],u[0]),norm=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const sg=Math.sign(norm(far-th0))||1;let sweep=norm(th1-th0)*sg;if(sweep<=0)sweep+=Math.PI*2;
  for(let k=1;k<24;k++){const a=th0+sg*sweep*k/24;pts.push([o.x+Math.cos(a)*Rd,o.h+.07,o.z+Math.sin(a)*Rd]);}
  pts.push(...back);const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][2]-pts[i-1][2]));return {pts,cum};});
 // Los tramos que siguen a la trompa: uno, o todos los del cruce más la salida.
 function nextSegs(v){
  const g=v.route[v.route.length-1],cx=g.cx+g.dout[0],cy=g.cy+g.dout[1];
  if(g.circuito)return [vueltaDe(g.circuito)];// (un vecino del monte: otra vuelta del mismo circuito)
  const ei=exitAt.get(cx+','+cy);if(ei!=null&&!g.exc&&exitList[ei].paseos&&g.dout[0]===exitList[ei].dir[0]&&g.dout[1]===exitList[ei].dir[1]){const e=exitList[ei],P=e.paseos[Math.floor(r()*e.paseos.length)],d=e.dir,de=[-d[0],-d[1]];
   // (EL PASEO POR EL MONTE: sale por su carril, da la vuelta —el trazo de monte.js— y vuelve a entrar por la casilla de la otra mano)
   const vuelta=e.cells.find(c=>allows(c[0],c[1],de[0],de[1])&&!allows(c[0],c[1],d[0],d[1]))||e.cells.find(c=>allows(c[0],c[1],de[0],de[1]))||[g.cx,g.cy],oe=sano(vuelta[0],vuelta[1],de,laneOff(vuelta[0],vuelta[1],de)??0);
   const p0=[(g.cx+.5)*S+d[0]*S/2-d[1]*g.offOut,0,(g.cy+.5)*S+d[1]*S/2+d[0]*g.offOut],p1=[(vuelta[0]+.5)*S+d[0]*S/2-de[1]*oe,0,(vuelta[1]+.5)*S+d[1]*S/2+de[0]*oe];
   const medio=P.pts.filter((q,i)=>P.cum[i]>5&&P.cum[i]<P.L-5),pts=[p0,...medio,p1],cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][2]-pts[i-1][2]));
   return [{cx:vuelta[0]+d[0],cy:vuelta[1]+d[1],din:d,dout:de,cells:[N*3+ei],offIn:0,offOut:oe,exc:{pts,cum},len:cum.at(-1),paseo:{nodos:P.nodos,ei}}];}
  if(ei!=null&&!g.exc&&excPath[ei]){const e=exitList[ei],X=excPath[ei];
   return [{cx,cy,din:e.dir,dout:[-e.dir[0],-e.dir[1]],cells:[N*3+ei],offIn:0,offOut:0,exc:X,len:X.cum.at(-1)}];}
  const big=v.type==='bus'||v.len>S*1.1;
  if(axis(cx,cy)==='j'){let mejor=null;const campo=v.linea?proximo(v).i:null;for(let intento=0;intento<(big&&campo==null?8:1);intento++){const path=junctionPath(cx,cy,g.dout,big,campo);if(!path)break;
   const out=[];for(let i=0;i<path.length;i++){const din=i?dirOf(path[i-1],path[i]):g.dout,last=i===path.length-1;out.push(seg(path[i][0],path[i][1],din,last?choose(path[i][0],path[i][1],din,false,big):dirOf(path[i],path[i+1])));}
   if(!big)return out.map(conEsquina);
   // (lo largo —un bus—: de hasta 8 caminos por el cruce, el primero que va derecho o dobla con GIRO.largo de radio o más; si ninguno, el
   // más amplio. 2026-11-26, validar-doblar: antes, donde no podía doblar —un cruce chico— caía a avanzar casilla por casilla y terminaba
   // doblando igual, de a una casilla: en zigzag y casi sobre su eje)
   armar(v,out);const R=out[0].grupo?.R??Infinity;if(R>=GIRO.largo)return out.map(conEsquina);if(!mejor||R>mejor.R)mejor={R,out};}
   if(mejor)return mejor.out.map(conEsquina);}
  return [seg(cx,cy,g.dout,choose(cx,cy,g.dout,false,big))];
 }
 // (LO LARGO AL DOBLAR —2026-11-26, validar-flota: los choques eran todos de buses—: un vehículo más largo que una casilla corta la esquina
 // por la casilla de adentro de la curva —la de atrás de la entrada y al lado de la salida—, que no tenía reservada: ahí pisaba a otro o se
 // subía a la vereda. Al doblar, la reserva también —entera, con sus dos carriles— y, si no es calle, no dobla ahí)
 const esquina=g=>{if(g.exc||(g.din[0]===g.dout[0]&&g.din[1]===g.dout[1])||(g.din[0]===-g.dout[0]&&g.din[1]===-g.dout[1]))return null;return [g.cx-g.din[0]+g.dout[0],g.cy-g.din[1]+g.dout[1]];};
 // (y no dobla donde la curva es cerrada —un cruce chico—: la cola barría el andén y pisaba a la gente —validar-peatones—; dobla en los cruces
 // grandes, de avenida con avenida, donde hay lugar)
 const esquinaLibre=g=>{const e=esquina(g);if(!e)return true;if(!drive(e[0],e[1]))return false;const id=jid[g.cy*W+g.cx];return id<0||clusters[id].length>=9;};
 const conEsquina=g=>{const e=esquina(g);if(e&&drive(e[0],e[1])){const k=e[1]*W+e[0];g.cells=[...g.cells,k,k+N,k+2*N];}return g;};
 // EL PASO POR UN CRUCE, DE UNA SOLA CURVA (2026-11-26, Miguel: «los carros en los giros no giran bien»; validar-doblar: se movían hasta 120° de
 // costado y doblaban con 0,7 a 1,3 m de radio). La ruta por adentro de un cruce va casilla por casilla —así se reserva—, y el dibujo la
 // seguía igual: un giro a la izquierda era «derecho 6 m y una curva de 1,5 m de radio», casi sobre su eje. Ahora las casillas del cruce son un
 // GRUPO con un solo trazo, de donde entra (su carril, en el borde del cruce) a donde sale: derecho, un arco de círculo tangente a los dos
 // carriles —del radio que cabe: el lado más corto— y derecho. Si ese radio queda por debajo de GIRO.quiere, el arco empieza hasta GIRO.antes
 // metros antes del cruce y termina hasta eso después (en la casilla recta de antes y en la de salida), nunca detrás de la trompa. Lo que el
 // trazo barre fuera de sus casillas —un giro amplio corta por la casilla de al lado— se reserva con el grupo. Las casillas conservan su
 // lugar en la ruta (la línea de pare, el semáforo) y se reparten el largo del trazo, para que la velocidad sea la que se ve.
 const rectoFijo=g=>!!g&&!g.exc&&g.din[0]===g.dout[0]&&g.din[1]===g.dout[1]&&Math.abs(g.offIn-g.offOut)<.05;
 function trazoDe(G,wid){const f=G.segs[0],l=G.segs.at(-1),d0=f.din,d1=l.dout,pr=d0[0]*d1[0]+d0[1]*d1[1];G.c=null;G.usaA=G.usaB=0;G.R=null;G.L=0;
  const A=[(f.cx+.5)*S-d0[0]*S/2-d0[1]*f.offIn,(f.cy+.5)*S-d0[1]*S/2+d0[0]*f.offIn],B=[(l.cx+.5)*S+d1[0]*S/2-d1[1]*l.offOut,(l.cy+.5)*S+d1[1]*S/2+d1[0]*l.offOut];
  if(pr===0){const K=d0[0]?[B[0],A[1]]:[A[0],B[1]],a=(K[0]-A[0])*d0[0]+(K[1]-A[1])*d0[1],b=(B[0]-K[0])*d1[0]+(B[1]-K[1])*d1[1];if(a<.2||b<.2)return;
   const R=Math.min(GIRO.tope,Math.max(Math.min(a,b),Math.min(GIRO.quiere,a+G.eA,b+G.eB))),uA=Math.max(0,R-a),uB=Math.max(0,R-b),L1=a+uA-R,L2=b+uB-R,arco=Math.PI/2*R;
   const P=[A[0]-d0[0]*uA,A[1]-d0[1]*uA],T1=[K[0]-d0[0]*R,K[1]-d0[1]*R],T2=[K[0]+d1[0]*R,K[1]+d1[1]*R],O=[T1[0]+d1[0]*R,T1[1]+d1[1]*R],a0=Math.atan2(T1[1]-O[1],T1[0]-O[0]);
   let da=Math.atan2(T2[1]-O[1],T2[0]-O[0])-a0;if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;const sg=Math.sign(da),y0=Math.atan2(d0[0],d0[1]),y1=Math.atan2(d1[0],d1[1]);
   G.usaA=uA;G.usaB=uB;G.R=R;G.L=L1+arco+L2;
   G.c=q=>{if(q<=L1)return [P[0]+d0[0]*q,P[1]+d0[1]*q,y0];if(q>=L1+arco)return [T2[0]+d1[0]*(q-L1-arco),T2[1]+d1[1]*(q-L1-arco),y1];const an=a0+da*(q-L1)/arco;return [O[0]+Math.cos(an)*R,O[1]+Math.sin(an)*R,Math.atan2(-Math.sin(an)*sg,Math.cos(an)*sg)];};}
  else if(pr===1){// (derecho, pero sale por otro carril: se corre de a poco a lo largo de todo el cruce, mirando hacia donde va)
   const n=[-d0[1],d0[0]],w=(B[0]-A[0])*n[0]+(B[1]-A[1])*n[1],L=(B[0]-A[0])*d0[0]+(B[1]-A[1])*d0[1];if(Math.abs(w)<.05||L<1)return;G.L=L;
   G.c=q=>{const t=Math.max(0,Math.min(1,q/L)),sm=t*t*(3-2*t),pe=w*6*t*(1-t)/L;return [A[0]+d0[0]*q+n[0]*w*sm,A[1]+d0[1]*q+n[1]*w*sm,Math.atan2(d0[0]+n[0]*pe,d0[1]+n[1]*pe)];};}}
 function armar(v,more){if(!more.listo){link(v.route,more);more.listo=true;for(const g of more)g.len0=g.len;}
  let n=0;while(n<more.length&&!more[n].exc&&axis(more[n].cx,more[n].cy)==='j')n++;if(!n)return more;
  const segs=more.slice(0,n),prev=v.route.at(-1),next=more[n],ult=segs[n-1],G=segs[0].grupo||{segs,extra:[]};
  if(G.extra.length){ult.cells=ult.cells.filter(c=>!G.extra.includes(c));G.extra=[];}
  G.eA=rectoFijo(prev)&&Math.abs(prev.offOut-segs[0].offIn)<.05?Math.max(0,Math.min(GIRO.antes,prev.len/2,v.route.reduce((a,g)=>a+g.len,0)-((v.s||0)+v.len/2))):0;
  G.eB=rectoFijo(next)&&Math.abs(next.offIn-ult.offOut)<.05?Math.min(GIRO.antes,next.len/2):0;
  for(const g of segs){g.len=g.len0;g.grupo=G;g.radioPaso=null;}trazoDe(G,v.wid);if(prev)prev.ante=G;if(next)next.tras=G;
  if(G.c){const viejo=segs.reduce((a,g)=>a+g.len0,0),k=Math.max(.3,G.L-G.usaA-G.usaB)/viejo;let gu=0;for(const g of segs){g.len=g.len0*k;g.gu=gu;gu+=g.len;if(G.R)g.radioPaso=G.R;}
   // (lo que barre la caja fuera de sus casillas, adentro del mismo cruce)
   const id=jid[segs[0].cy*W+segs[0].cx],mias=new Set(segs.map(g=>g.cy*W+g.cx)),m=v.wid/2+.15;
   for(let q=0;q<=G.L;q+=.6){const F=G.c(Math.min(G.L,q+v.len*.36)),K=G.c(Math.max(0,q-v.len*.36)),x=(F[0]+K[0])/2,z=(F[1]+K[1])/2,yaw=F[0]===K[0]&&F[1]===K[1]?F[2]:Math.atan2(F[0]-K[0],F[1]-K[1]),fx=Math.sin(yaw),fz=Math.cos(yaw);
    for(const al of [-1,0,1])for(const sgn of [-1,0,1]){const px=x+fx*al*v.len/2+fz*m*sgn,pz=z+fz*al*v.len/2-fx*m*sgn,tx=Math.floor(px/S),tz=Math.floor(pz/S);if(tx<0||tz<0||tx>=W||tz>=H)continue;const c=tz*W+tx;if(jid[c]!==id||mias.has(c))continue;mias.add(c);G.extra.push(c,c+N,c+2*N);}}
   if(G.extra.length)ult.cells=[...ult.cells,...G.extra];}
  return more;}
 // Poner un vehículo en una calle: una casilla al azar con su sentido, y la ruta que cubre el cuerpo, toda libre.
 // far: lejos de ese punto (para reaparecer sin que el jugador lo vea).
 function place(v,far=null){
  for(let n=0;n<40;n++){
   const big=v.type==='bus',pool=big?starts.filter(([sx,sy])=>!lane(sx,sy)):starts;if(!pool.length)return false;
   const [x,y]=pool[Math.floor(r()*pool.length)],ok_=DIRS.filter(d=>allows(x,y,d[0],d[1])),din=ok_[Math.floor(r()*ok_.length)];if(!din)continue;
   if(far&&Math.hypot((x+.5)*S-far.x,(y+.5)*S-far.z)<45)continue;
   // (ni arranca ni reaparece en una casilla con cebra —2026-11-26, validar-peatones: uno que reapareció cayó encima de alguien cruzando—)
   if(cebrasTodas.some(r=>r.x1>x*S-1&&r.x0<(x+1)*S+1&&r.z1>y*S-1&&r.z0<(y+1)*S+1))continue;
   v.route=link([],[seg(x,y,din,choose(x,y,din,false,big))]);let total=v.route[0].len,ok=free(v.route[0].cells,v.id);
   while(ok&&total<v.len+.5){const more=armar(v,nextSegs(v));if(!more.every(g=>free(g.cells,v.id))){ok=false;break;}for(const g of more)if(g.grupo)g.grupo.tomado=true;v.route.push(...more);total+=more.reduce((a,g)=>a+g.len,0);}
   if(!ok||v.route.some(g=>axis(g.cx,g.cy)==='j'))continue;
   for(const g of v.route)take(g.cells,v.id);Object.assign(v,{s:v.len/2+.01,speed:0,pending:null,wait:0,jam:0,x:(x+.5)*S,z:(y+.5)*S,yaw:Math.atan2(din[0],din[1])});posar(v);/* (en su carril desde el primer cuadro: antes aparecía en el centro de la casilla y saltaba de costado) */if(v.linea){v.linea.j=masCerca(v,x,y,din);v.linea.t=0;}
   return true;
  }
  return false;
 }
 for(let n=0;n<count*3&&vehicles.length<count;n++){
  // Con los modelos cargados, de vez en cuando pasa una patrulla.
  const type=tipoAlAzar(r),m=hacer(type,r),v={...m,type,id:vehicles.length};
  if(type==='bus'&&LN.lineas.length)v.linea={k:vehicles.filter(q=>q.linea).length%LN.lineas.length,j:0,t:0,paradas:0};
 if(!place(v)){soltar?.(m);continue;}
  vehicles.push(v);
 }
 // LOS VECINOS DEL MONTE (engine/monte.js redMonte, 2026-11-26, Miguel: «quiero que el tráfico se vea en todo, también en las carreteras de las
 // colinas»): carros que viven en el monte y no bajan a la ciudad. Cada uno anda un circuito —una vuelta cerrada por los caminos— y al
 // terminarla empieza otra igual; como los que salen de la ciudad, se ceden el paso en los cruces y se siguen a la vista (no reservan
 // casillas). Uno cada PASEO.vecino m de camino; arrancan repartidos, a no menos de 12 m de otro. Sin buses: los buses son de las líneas.
 const circuitos=roads.circuitos||[];
 function vueltaDe(C){if(!C.nodos3)C.nodos3=[-1,0,1].flatMap(k=>C.nodos.map(z=>({...z,s0:z.s0+k*C.L,s1:z.s1+k*C.L,a0:z.a0+k*C.L,a1:z.a1+k*C.L})));
  return {cx:-999,cy:-999,din:[0,1],dout:[0,1],cells:[],offIn:0,offOut:0,exc:{pts:C.pts,cum:C.cum},len:C.L,paseo:{nodos:C.nodos3},circuito:C};}
 function ponerEnMonte(v,lejos=null,cual=null){if(!circuitos.length)return false;for(let n=0;n<60;n++){const C=circuitos[cual!=null&&n<30?cual%circuitos.length:Math.floor(r()*circuitos.length)];/* (de a uno por circuito, en orden: así cada vuelta tiene al menos un carro) */if(C.L<v.len+4)continue;const g=vueltaDe(C),s=v.len/2+.01+r()*(C.L-v.len-1),p={len:v.len,route:[g],s};posar(p);
   if(vehicles.some(w=>w!==v&&w.route&&Math.hypot(w.x-p.x,w.z-p.z)<12))continue;if(lejos&&Math.hypot(p.x-lejos.x,p.z-lejos.z)<45)continue;
   if(v.route)for(const h of v.route)drop(h.cells,v.id);Object.assign(v,{route:[g],s,speed:0,pending:null,wait:0,jam:0,quietoP:0,rojo:null,enLinea:null});posar(v);return true;}return false;}
 {const nV=circuitos.length?(vecinos??Math.round((roads.largoMonte||0)/PASEO.vecino)):0;let hechos=0;
  for(let n=0;n<nV*3&&hechos<nV;n++){let type=tipoAlAzar(r);if(type==='bus')type='car';const m=hacer(type,r),v={...m,type,id:vehicles.length,residente:true};if(!ponerEnMonte(v,null,hechos)){soltar?.(m);continue;}vehicles.push(v);hechos++;}}

 function pointAt(v,u){
  let acc=0;for(let i=0;i<v.route.length;i++){const g=v.route[i];if(u<=acc+g.len||i===v.route.length-1){
   if(g.exc){const {pts,cum}=g.exc,uu=Math.max(0,Math.min(g.len,u-acc));let j=1,hi=pts.length-1;while(j<hi){const m=(j+hi)>>1;if(cum[m]<uu)j=m+1;else hi=m;}/* (búsqueda binaria: las vueltas del monte tienen cientos de puntos) */const A=pts[j-1],B=pts[j],t=(uu-cum[j-1])/((cum[j]-cum[j-1])||1);
    return {x:A[0]+(B[0]-A[0])*t,y:A[1]+(B[1]-A[1])*t,z:A[2]+(B[2]-A[2])*t,yaw:Math.atan2(B[0]-A[0],B[2]-A[2]),g};}
   // (el paso por un cruce, de una sola curva —trazoDe—: las casillas del grupo, y lo que el arco toma de la de antes y de la de salida)
   {const w=u-acc,G=g.grupo;let T=null,qq=0;if(G?.c){T=G;qq=G.usaA+g.gu+Math.max(0,Math.min(g.len,w));}
    else if(g.tras?.c&&g.tras.usaB>0&&w<g.tras.usaB){T=g.tras;qq=T.L-T.usaB+Math.max(0,w);}
    else if(g.ante?.c&&g.ante.tomado&&g.ante.usaA>0&&w>g.len-g.ante.usaA){T=g.ante;qq=Math.min(w,g.len)-(g.len-T.usaA);}
    if(T){const p=T.c(qq);return {x:p[0],z:p[1],yaw:p[2],g};}}
   const t=Math.max(0,Math.min(1,(u-acc)/g.len)),q=1-t,c=[(g.cx+.5)*S,(g.cy+.5)*S],a=[c[0]-g.din[0]*S/2,c[1]-g.din[1]*S/2],b=[c[0]+g.dout[0]*S/2,c[1]+g.dout[1]*S/2];
   // (un giro de 90°, 2026-10-16: de carril a carril —la entrada y la salida ya corridas a su carril, y el vértice donde se
   // cruzan los dos—; antes la curva iba por el centro de la casilla y se corría de costado, y en las esquinas se abría
   // sobre la vereda)
   if(g.din[0]*g.dout[0]+g.din[1]*g.dout[1]===0){const A=[a[0]-g.din[1]*g.offIn,a[1]+g.din[0]*g.offIn],B=[b[0]-g.dout[1]*g.offOut,b[1]+g.dout[0]*g.offOut];
    // (el vértice: la línea del carril de entrada —A + s·din— con la de salida —B − r·dout—)
    const K=g.din[0]?[B[0],A[1]]:[A[0],B[1]];
    // (si los dos lados miden igual, un cuarto de círculo de verdad, con centro en A + B − K: a la derecha, la esquina
    // redondeada del cordón —2D: CIRCULACION.vehiculo.esquina—, y el auto va a carril/2 de ella todo el giro)
    const la=Math.hypot(K[0]-A[0],K[1]-A[1]),lb=Math.hypot(B[0]-K[0],B[1]-K[1]);
    if(la>.1&&Math.abs(la-lb)<.05){const O=[A[0]+B[0]-K[0],A[1]+B[1]-K[1]],a0=Math.atan2(A[1]-O[1],A[0]-O[0]),a1=Math.atan2(B[1]-O[1],B[0]-O[0]);let da=a1-a0;if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;
     const an=a0+da*t,x=O[0]+Math.cos(an)*la,z=O[1]+Math.sin(an)*la,sg=Math.sign(da);return {x,z,yaw:Math.atan2(-Math.sin(an)*sg,Math.cos(an)*sg),g};}
    const tx=2*q*(K[0]-A[0])+2*t*(B[0]-K[0]),tz=2*q*(K[1]-A[1])+2*t*(B[1]-K[1]);
    return {x:q*q*A[0]+2*q*t*K[0]+t*t*B[0],z:q*q*A[1]+2*q*t*K[1]+t*t*B[1],yaw:Math.atan2(tx,tz),g};}
   let tx=2*q*(c[0]-a[0])+2*t*(b[0]-c[0]),tz=2*q*(c[1]-a[1])+2*t*(b[1]-c[1]);if(Math.abs(tx)+Math.abs(tz)<1e-4){tx=g.dout[0];tz=g.dout[1];}
   // Por la derecha: corrido hacia la derecha del sentido de marcha (lo que diga el carril en cada borde).
   const off=g.offIn*(1-t)+g.offOut*t,n=Math.hypot(tx,tz)||1,fx=tx/n,fz=tz/n;
   // (si el corrimiento cambia en el tramo —de un carril a otro—, el auto mira hacia donde va, no de costado)
   const so=(g.offOut-g.offIn)/(g.len||S),hx=fx-fz*so,hz=fz+fx*so;
   return {x:q*q*a[0]+2*q*t*c[0]+t*t*b[0]-fz*off,z:q*q*a[1]+2*q*t*c[1]+t*t*b[1]+fx*off,yaw:Math.atan2(hx,hz),g};}
   acc+=g.len;}
 }
 const routeLen=v=>v.route.reduce((a,g)=>a+g.len,0);
 // (la caja sobre su camino: trompa y cola —las ruedas de adelante y de atrás— en la ruta, y el centro y el rumbo, de ahí)
 function posar(v){const fr=pointAt(v,v.s+v.len*.36),bk=pointAt(v,v.s-v.len*.36);v.x=(fr.x+bk.x)/2;v.z=(fr.z+bk.z)/2;v.yaw=Math.atan2(fr.x-bk.x,fr.z-bk.z);v.y=((fr.y||0)+(bk.y||0))/2;return {fr,bk};}

 // (EL ENLACE CORTO —2026-11-26, medido: buses de línea a 5,7 km/h y vehículos parados hasta 4 min; seguido uno segundo a segundo: dos cruces
 // con semáforo separados por UNA casilla, y el que salía del primero esperaba el rojo del segundo con el cuerpo cruzado en el primero,
 // tapándolo durante todo el verde de la otra calle—: una casilla suelta entre dos cruces es parte del cruce. Quien ya está en ella no tiene
 // semáforo delante: sale en cuanto las casillas que le faltan están libres, como quien termina de despejar un cruce)
 const enlaceCorto=g=>!!g&&!g.exc&&axis(g.cx,g.cy)!=='j'&&axis(g.cx-g.din[0],g.cy-g.din[1])==='j';
 function update(dt,{player,people=[]}){
  reloj+=dt;
  // (los que andan por el monte: dónde va cada uno en su paseo —trompa y cola, a lo largo— y los cruces por donde pasa)
  const fuera=[];for(const v of vehicles){v._enP=false;let acc=0;for(const g of v.route){if(g.paseo){v._enP=true;v._pf=v.s+v.len/2-acc;v._pb=v.s-v.len/2-acc;v._pz=g.paseo.nodos;fuera.push(v);
    /* (la salida es de a uno hasta alejarse 30 m: después la suelta, y el que sigue sale detrás) */if(g.cells.length&&v._pb>30){drop(g.cells,v.id);g.cells=[];}break;}acc+=g.len;}}
  for(const v of vehicles){
   // Reservar por delante lo que haría falta para frenar con la cómoda, más la línea de pare y un margen (así ve el
   // semáforo antes de tener que frenar).
   const reach=v.speed*v.speed/(2*TRANSITO.frena.comoda)+TRANSITO.linea+2;v.rojo=null;v.enLinea=null;
   // (un cruce con semáforo ya reservado —se reserva de lejos— se vuelve a mirar hasta la línea de pare: si se puso en rojo,
   // o en amarillo y puede parar, suelta el cruce y lo que sigue y se para en la línea; con amarillo y sin poder parar se
   // compromete —v.cruza— y ya no lo mira más)
   {const front0=v.s+v.len/2;let acc=0;for(let i=0;i<v.route.length;i++){const g=v.route[i];
     if(!g.exc&&axis(g.cx,g.cy)==='j'&&semaforo(g.cx,g.cy)&&i>0&&!(axis(v.route[i-1].cx,v.route[i-1].cy)==='j')&&!enlaceCorto(v.route[i-1])){const key=g.cx+','+g.cy,dLinea=acc-TRANSITO.linea-front0;
      if(acc>front0){const L=luz(reloj,g.din[0]?'h':'v'),frenaMax=v.speed*v.speed/(2*TRANSITO.frena.maxima);
       // (en rojo para siempre que le dé la frenada máxima: antes de la línea si todavía no llegó, si no en el borde del
       // cruce —sobre la cebra—, aunque se hubiera comprometido con el amarillo y el cruce ocupado lo demorara; con
       // amarillo, sólo antes de la línea)
       const para=L.luz==='rojo'&&frenaMax<=(dLinea>-.5?Math.max(0,dLinea)+PISA:acc-front0)||L.luz==='amarillo'&&dLinea>-.5&&v.cruza!==key&&amarillo(v.speed,Math.max(0,dLinea),L.resta)==='para';
       if(para){for(const h of v.route.splice(i))drop(h.cells,v.id,v);v.pending=null;if(v.route.length)v.route.at(-1).ante=null;}else if(L.luz==='amarillo'&&dLinea>-.5)v.cruza=key;}
      break;}
     acc+=g.len;}}
   let end=routeLen(v),blocked=false;
   while(v.s+v.len/2+reach>end){
    const more=armar(v,v.pending||(v.pending=nextSegs(v)));
    // (entrar a un cruce con semáforo: con rojo, o con amarillo si puede parar, se queda en la línea de pare; ya pasada
    // la línea —sobre la cebra—, sigue)
    const j=more[0];if(j&&!j.exc&&axis(j.cx,j.cy)==='j'&&semaforo(j.cx,j.cy)&&!enlaceCorto(v.route.at(-1))){const L=luz(reloj,j.din[0]?'h':'v'),dLinea=end-(v.s+v.len/2)-TRANSITO.linea;
     if(dLinea>-.5&&(L.luz==='rojo'||L.luz==='amarillo'&&amarillo(v.speed,Math.max(0,dLinea),L.resta)==='para')){v.rojo={linea:end-TRANSITO.linea};blocked=true;break;}
     // (ya sobre la cebra y en rojo: espera el verde en el borde del cruce —si le da la frenada—)
     if(dLinea<=-.5&&L.luz==='rojo'&&v.speed*v.speed/(2*TRANSITO.frena.maxima)<=end-(v.s+v.len/2)){v.rojo={linea:end};blocked=true;break;}
     if(L.luz==='amarillo')v.cruza=j.cx+','+j.cy;}
    // (esperando para entrar a un cruce —sin semáforo, o con verde y el cruce ocupado—: se para en la línea de pare, antes de la cebra, si
    // todavía no la pasó; antes paraba en el borde del cruce, con el cuerpo encima de la cebra, y la gente no podía cruzar —validar-peatones—)
    if(!more.every(g=>free(g.cells,v.id))){if(j&&!j.exc&&axis(j.cx,j.cy)==='j'&&end-(v.s+v.len/2)-TRANSITO.linea>-.5)v.enLinea=end-TRANSITO.linea;/* (su propia marca, no la del rojo: la del rojo apaga la detección de tranques y la ciudad se trancaba en 5 minutos) */blocked=true;break;}
    for(const g of more){take(g.cells,v.id);if(g.grupo)g.grupo.tomado=true;}v.route.push(...more);v.pending=null;end+=more.reduce((a,g)=>a+g.len,0);
   }
   // Trabado mucho rato esperando lo mismo: probar otra salida.
   // A quién espera (los dueños de las casillas que le faltan). Esperar detrás de alguien que da paso a un peatón es una
   // fila, no un tranque; sólo cuenta si la espera vuelve sobre sí misma (A espera a B, que espera… a A).
   v.waitIds=blocked?[...new Set(v.pending.flatMap(g=>g.cells).map(c=>owner[c]).filter(o=>o>=0&&o!==v.id))]:[];
   const deadlock=()=>{const seen=new Set(),stack=[...v.waitIds];while(stack.length){const o=stack.pop();if(o===v.id)return true;if(seen.has(o))continue;seen.add(o);stack.push(...(vehicles[o].waitIds||[]));}return false;};
   if(blocked&&!v.rojo&&v.speed<.2){if((v.wait+=dt)>6){v.pending=null;v.wait=0;}if(deadlock())v.jam+=dt;else v.jam=0;}else{v.wait=0;v.jam=0;}// (esperar el verde no es un tranque)
   // Si igual se arma un anillo trancado, el que lleva mucho esperando se va y reaparece en otra calle, lejos del
   // jugador.
   if(v.jam>8||v.quietoP>40){v.quietoP=0;if(v.residente){ponerEnMonte(v,player||{x:-1e9,z:-1e9});continue;}const keep=v.route;for(const g of keep)drop(g.cells,v.id);if(!place(v,player||{x:-1e9,z:-1e9})){v.route=keep;for(const g of keep)take(g.cells,v.id);v.jam=0;}continue;}
   // Velocidad: hasta el final de lo reservado, la gente (y el jugador) de adelante, y más despacio en las curvas.
   // (lo que limita, cada cosa a su distancia —objetivo: lo que deja llegar a ella frenando—: el final de lo reservado, la
   // línea de pare en rojo, cada curva por delante a su velocidad de giro, la entrada a un cruce sin semáforo y el paseo)
   const front=v.s+v.len/2,room=end-front,cola=v.s-v.len*.36,lim=[{d:room-.4,v:0}];if(v.rojo)lim.push({d:v.rojo.linea-front-.3,v:0});if(v.enLinea!=null)lim.push({d:v.enLinea-front-.3,v:0});
   {let acc=0,prevJ=false;for(const g of v.route){const d=acc-front;if(acc+g.len>cola){// (mientras la curva esté bajo el cuerpo —hasta las ruedas de atrás—, a su velocidad)
     if(g.exc)lim.push({d,v:g.paseo?6.5:5.5});else if(g.radioPaso)lim.push({d,v:curva(g.radioPaso)});else if(isTurn(g)&&!g.grupo?.c)lim.push({d,v:curva(g.radio??S/2)});
     const enJ=!g.exc&&axis(g.cx,g.cy)==='j';if(enJ&&!prevJ&&!semaforo(g.cx,g.cy)&&d>-.5&&acc+g.len>front)lim.push({d,v:TRANSITO.ceda});}
    prevJ=!g.exc&&axis(g.cx,g.cy)==='j';acc+=g.len;}}
   // (LAS CEBRAS —engine/peatones.js, 2026-11-26—: una pedida u ocupada se respeta como una línea de pare, si da la frenada; si no, ya se
   // comprometió y el peatón espera a que pase)
   if(cebrasFn&&!v._enP){const B=cebrasFn();if(B.length){const dC=distanciaA(v,B,reach+3);if(dC<Infinity&&dC>v.speed*v.speed/(2*TRANSITO.frena.maxima)-.3)lim.push({d:dC-1,v:0,cebra:true});}}
   // (2026-11-26: «no pararse encima de una cebra» —esperar antes si lo reservado no alcanza para pasarla— se probó y se sacó: el que estaba
   // adentro de un cruce esperaba lugar para la cebra de salida con el cruce tomado, y la ciudad se trancaba en 3 minutos, aun sin peatones)
   // (EN EL MONTE —2026-11-26—: antes de un cruce cede a quien ya está adentro o llega antes —el más cerca; si empatan, el de menor id—)
   v.cede=false;if(v._enP){const fv=v._pf,bv=v._pb;for(const z of v._pz){if(z.radio&&z.a1>bv&&z.a0<fv+40)lim.push({d:z.a0-fv,v:curva(z.radio)});/* (cada curva del monte, a su velocidad) */if(z.s1<bv||z.s0>fv+16||fv>=z.s0)continue;const dv=z.s0-fv;let cede=false;
     for(const w of fuera){if(w===v)continue;for(const zz of w._pz){if(zz.id!==z.id)continue;if(w._pf>zz.s0&&w._pb<zz.s1){cede=true;break;}const dw=zz.s0-w._pf;if(dw>=0&&dw<16&&(dw<dv-.01||Math.abs(dw-dv)<=.01&&w.id<v.id)){cede=true;break;}}if(cede)break;}
     if(cede){lim.push({d:dv-.5,v:0});v.cede=true;}}}
   // (EL PARADERO: el bus para con su centro en él, espera LINEAS.espera s y sigue al que viene; si se lo pasó, también)
   v.enParada=false;if(v.linea){const P=proximo(v);let acc=0,pos=null;for(const g of v.route){if(!g.exc&&g.cx===P.cx&&g.cy===P.cy&&g.din[0]===P.d[0]&&g.din[1]===P.d[1]){pos=acc+g.len/2;break;}acc+=g.len;}
    if(pos!=null){const d=pos-v.s;if(d<-2){v.linea.j=(v.linea.j+1)%LN.lineas[v.linea.k].paraderos.length;v.linea.t=0;}else{lim.push({d:Math.max(0,d),v:0,parada:true});
      if(d<.9&&v.speed<.25){v.enParada=true;if((v.linea.t+=dt)>=LINEAS.espera){v.linea.j=(v.linea.j+1)%LN.lineas[v.linea.k].paraderos.length;v.linea.t=0;v.linea.paradas++;lim.pop();}}}}}
   let target=objetivo(v.speed,v.vmax,lim,dt);
   // (por qué va lento o parado —para medir—: el límite más bajo)
   {let mi=null,mv=Infinity;for(const l of lim){const w=Math.sqrt(Math.max(0,l.v*l.v+2*TRANSITO.frena.comoda*Math.max(0,l.d)));if(w<mv){mv=w;mi=l;}}v.motivo=!mi||mv>=v.vmax?'libre':mi===lim[0]?(v.waitIds?.length?'reserva':'fin de lo reservado'):mi.parada?'parada':mi.cebra?'cebra':v.rojo&&mi.d===v.rojo.linea-(v.s+v.len/2)-.3?'linea':mi.v>0?'curva o cruce':'otro';}
   const here=pointAt(v,v.s),fx=Math.sin(here.yaw),fz=Math.cos(here.yaw);
   const look=(ox,oz,half,w2)=>{const rx=ox-v.x,rz=oz-v.z,along=rx*fx+rz*fz;if(along<=0||along>18)return;if(Math.abs(rx*fz-rz*fx)>v.wid/2+w2)return;const g=along-v.len/2-half;target=Math.min(target,g<1.2?0:v.vmax*(g-1.2)/9);};
   for(const p of people)look(p.x,p.z,.3,.55);if(player)look(player.x,player.z,.35,.6);
   if(v._enP)for(const w of fuera)if(w!==v&&!(w.cede&&Math.cos(w.yaw-v.yaw)<.7))look(w.x,w.z,w.len/2,1);/* (no frena por uno que le está cediendo el paso desde otra calle —esperando a la entrada del cruce—: se esperaban los dos, 2026-11-26) *//* (en el monte se siguen a la vista) */
   v.speed=paso(v.speed,target,dt);v.quietoP=v._enP&&v.speed<.2?(v.quietoP||0)+dt:0;
   v.s=Math.min(v.s+v.speed*dt,end-v.len/2);
   // Soltar lo que la cola ya dejó atrás.
   // (con 1,2 m de margen: al doblar, la cola de un vehículo largo se abre hacia atrás)
   while(v.route.length>1&&v.s-v.len/2-1.2>v.route[0].len){const g=v.route.shift();v.s-=g.len;drop(g.cells,v.id,v);}
   // Trompa y cola sobre el camino (como las ruedas de adelante y de atrás): al doblar, el cuerpo corta la curva como
   // un vehículo de verdad y no se sale de su carril.
   const {fr,bk}=posar(v);
   // (el cabeceo en la avenida de afuera, y si frena: para quien lo dibuje)
   v.pitch=fr.y!=null||bk.y!=null?-Math.atan2((fr.y||0)-(bk.y||0),v.len*.72):0;v.frenando=target<v.speed-.3||v.speed<.3;
  }
 }
 // (cuánto le falta a la trompa, por su camino, para entrar a uno de esos rectángulos —hasta `alcance` m; Infinity si no llega o si ya
 // está adentro: comprometido—; el ancho del vehículo cuenta)
 function distanciaA(v,rects,alcance){const front=v.s+v.len/2,m=v.wid/2+.6,pf=pointAt(v,front);/* (margen: medio ancho y 60 cm —al doblar, la esquina de la caja llega antes que la línea del medio: frenaba tarde y rozaba al que cruzaba, validar-peatones con carga fuerte—) */
  // (cebra por cebra: la que ya tiene la trompa encima —comprometido— no cuenta, pero las demás sí; antes, con la trompa sobre una,
  // dejaba de ver la que tenía delante —validar-peatones—)
  // (comprometido sólo con la trompa BIEN adentro —más de HONDO m—: el que frenó por la cebra y se pasó unos centímetros sigue parado; antes
  // eso ya contaba como comprometido y seguía de largo entre la gente —validar-peatones, una moto—)
  const HONDO=1.2,vivas=rects.filter(r=>!(pf.x>r.x0+HONDO&&pf.x<r.x1-HONDO&&pf.z>r.z0+HONDO&&pf.z<r.z1-HONDO||Math.min(r.x1-r.x0,r.z1-r.z0)<=2*HONDO&&pf.x>r.x0&&pf.x<r.x1&&pf.z>r.z0&&pf.z<r.z1&&(()=>{const dx=Math.min(pf.x-r.x0,r.x1-pf.x),dz=Math.min(pf.z-r.z0,r.z1-pf.z);return Math.min(dx,dz)>Math.min(HONDO,Math.min(r.x1-r.x0,r.z1-r.z0)/2-.1);})()));if(!vivas.length)return Infinity;
  if(vivas.some(r=>pf.x>r.x0-m&&pf.x<r.x1+m&&pf.z>r.z0-m&&pf.z<r.z1+m))return 0;
  for(let d=.5;d<=alcance;d+=.5){const p=pointAt(v,front+d);if(vivas.some(r=>p.x>r.x0-m&&p.x<r.x1+m&&p.z>r.z0-m&&p.z<r.z1+m))return d;}return Infinity;}
 const setCebras=(fn,todas=[])=>{cebrasFn=fn;cebrasTodas=todas;};
 // (¿el punto a `d` m adelante de la trompa está sobre alguna cebra —con el medio ancho—?)
 const enCebra=(v,d)=>{const p=pointAt(v,v.s+v.len/2+d),m=v.wid/2+.2;return cebrasTodas.some(r=>p.x>r.x0-m&&p.x<r.x1+m&&p.z>r.z0-m&&p.z<r.z1+m);};
 const positions=()=>vehicles.map(v=>({x:v.x,z:v.z,yaw:v.yaw,len:v.len,wid:v.wid,type:v.type}));
 // El jugador no atraviesa un vehículo: se mira en el marco del vehículo (a lo largo y de costado).
 // LOS VEHÍCULOS COMO CAJAS SÓLIDAS (2026-11-27, Miguel: «empecemos con las colisiones… si me subo a un bus y me quedo quieto, el bus debería
 // arrastrarme»): su caja va del suelo (v.y) al techo (v.y + v.alto). `pies`: a qué altura tiene los pies quien pregunta; lo que pasa por
 // encima del techo —parado arriba, o en un piso alto— no choca. COLISION.paso: cuánto por debajo del techo cuenta todavía como encima.
 const techo=v=>(v.y||0)+(v.alto||1.5),debajo=(v,pies)=>pies<techo(v)-COLISION.paso;
 function blocks(x,z,rad,pies=-Infinity){for(const v of vehicles){if(!debajo(v,pies))continue;const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z;if(Math.abs(rx*fx+rz*fz)<v.len/2+rad&&Math.abs(rx*fz-rz*fx)<v.wid/2+rad)return true;}return false;}
 // (¿hay un techo de vehículo bajo (x, z), y los pies están encima de él? el más alto; {v, y})
 function sobre(x,z,pies,margen=.05){let m=null;for(const v of vehicles){const t=techo(v);if(pies<t-COLISION.paso)continue;const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z;
   if(Math.abs(rx*fx+rz*fz)<=v.len/2-margen&&Math.abs(rx*fz-rz*fx)<=v.wid/2-margen&&(!m||t>m.y))m={v,y:t};}return m;}
 // (el vehículo pegado a (x, z) —a rad + COLISION.trepa—, con techo a no más de COLISION.alto sobre los pies: adonde se puede trepar, y el punto
 // del techo, metido COLISION.adentro desde el borde más cercano)
 function alLado(x,z,rad,pies){let m=null,dm=Infinity;for(const v of vehicles){const t=techo(v);if(t-pies>COLISION.alto||!debajo(v,pies))continue;const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z,al=rx*fx+rz*fz,lat=rx*fz-rz*fx;
   const ea=Math.abs(al)-v.len/2,el=Math.abs(lat)-v.wid/2,d=Math.max(ea,el);if(d>rad+COLISION.trepa||d<-rad)continue;if(d<dm){dm=d;
    const A=Math.max(-v.len/2+COLISION.adentro,Math.min(v.len/2-COLISION.adentro,al)),B=Math.max(-v.wid/2+COLISION.adentro,Math.min(v.wid/2-COLISION.adentro,lat));m={v,y:t,x:v.x+fx*A+fz*B,z:v.z+fz*A-fx*B};}}return m;}
 // Si un vehículo quedó encima del jugador (al doblar barre la vereda), lo corre hacia afuera por el lado más corto.
 function pushOut(x,z,rad,pies=-Infinity){
  for(const v of vehicles){if(!debajo(v,pies))continue;const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z,al=rx*fx+rz*fz,lat=rx*fz-rz*fx,ea=v.len/2+rad-Math.abs(al),el=v.wid/2+rad-Math.abs(lat);
   if(ea<=0||el<=0)continue;
   if(el<ea){const d=(lat>=0?1:-1)*(el+.02);x+=fz*d;z+=-fx*d;}else{const d=(al>=0?1:-1)*(ea+.02);x+=fx*d;z+=fz*d;}}
  return {x,z};}
 return {vehicles,update,positions,blocks,pushOut,sobre,alLado,place,pointAt,distanciaA,setCebras,semaforo,axis,allows,open,owner,segs,clusters,jid,get reloj(){return reloj;},luz:eje=>luz(reloj,eje),enlaceCorto:(x,y,d)=>enlaceCorto({cx:x,cy:y,din:d}),excPath,exitList,lineas:LN.lineas,paraderos:LN.paraderos,falta:LN.falta};
}
