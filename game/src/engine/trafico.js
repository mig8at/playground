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

const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
// (las medidas de cada tipo, en cajas: las del dibujo de siempre de traffic3d)
export const CAJAS={car:{len:4.2,wid:1.76,alto:1.5,vmax:[7.5,10]},taxi:{len:4.2,wid:1.76,alto:1.5,vmax:[7.5,10]},cop:{len:4.4,wid:1.8,alto:1.5,vmax:[8,10]},moto:{len:2,wid:.8,alto:1.6,vmax:[8.5,11]},bus:{len:8.5,wid:2.45,alto:3,vmax:[5.5,6.7]}};
export const cajaDe=(tipo,r)=>{const c=CAJAS[tipo]||CAJAS.car;return {len:c.len,wid:c.wid,alto:c.alto,vmax:c.vmax[0]+r()*(c.vmax[1]-c.vmax[0])};};
// (la mezcla: carro 47 %, taxi 16 %, patrulla 5 %, moto 22 %, bus 10 %)
export const tipoAlAzar=r=>{const p=r();return p<.47?'car':p<.63?'taxi':p<.68?'cop':p<.9?'moto':'bus';};
// La red de calles del mapa del plano: calle y avenida (los mismos que world3d road).
// (los quioscos de las avenidas son avenida, como en el 3D —world3d: «en 3D las avenidas van sin kioscos»—; sin esto la avenida quedaba
// cortada en el quiosco, los carriles de alrededor salían con el lado cambiado y un carro iba por el andén —validar-peatones, 2026-11-26—)
export function roadsDe(plan){const {W,H}=plan.map,k0=plan.map.kind,KIOSCO=13,AV=1;
 const enAvenida=i=>{const x=i%W,y=(i-x)/W;return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{const nx=x+dx,ny=y+dy;return nx>=0&&ny>=0&&nx<W&&ny<H&&k0[ny*W+nx]===AV;});};
 const kind=k0.map((k,i)=>k===KIOSCO&&enAvenida(i)?AV:k);const at=(x,y)=>x<0||y<0||x>=W||y>=H?-1:kind[y*W+x];
 return {W,H,at,kind,road:(x,y)=>{const k=at(x,y);return k===0||k===1;},exits:[]};}

export function crearTrafico(roads,{seed=1,density=1,cantidad=null,plan=null,S=6,hacer=cajaDe,soltar=null,tipo=tipoAlAzar}={}){
 const tipoAlAzar=tipo;
 let cebrasFn=null,cebrasTodas=[];// (las cebras —engine/peatones.js setCebras—: las que hay que respetar ahora, y todas)
 const {W,H,road}=roads,r=rng(seed*31+7);
 // Las salidas de la isla (world.roads.exits): la casilla del muro es calle y, afuera, la avenida termina en una mini
 // rotonda. Un vehículo que sale por ahí hace un solo tramo «de paseo» (exc): la avenida por su carril, la vuelta a la
 // rotonda dejando la isla a la izquierda y el regreso por el otro carril hasta el muro. Uno por salida a la vez.
 const exitList=(roads.exits||[]).filter(e=>e.rot&&e.P.length>1),exitAt=new Map(exitList.map((e,i)=>[(e.gate[0]+e.dir[0])+','+(e.gate[1]+e.dir[1]),i]));
 const drive=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&road(x,y);
 // La grilla de carriles (engine/carriles3d.js): qué es cada casilla, su sentido y dónde va el auto a lo ancho.
 const GC=grillaCarriles(W,H,drive,S),{hR,vR,axis,laneOff,middle}=GC;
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
  if(!big&&exitAt.has((x+dx)+','+(y+dy)))return [dx,dy]; // sale de la ciudad: sigue a la avenida de afuera
  const ax=axis(x,y),straight=open(x+dx,y+dy)&&okCell(x+dx,y+dy)&&(allows(x+dx,y+dy,dx,dy)||axis(x+dx,y+dy)==='j');
  // (2026-11-26, validar-peatones: también en la fila del medio de una avenida —'x'— sigue derecho si puede; antes podía doblar ahí, de
  // costado, y al terminar la curva quedaba con el carril del lado equivocado, encima del andén)
  if((ax==='h'||ax==='v'||ax==='x'||prevJunction)&&straight)return [dx,dy];
  const opts=[];for(const o of DIRS){if(o[0]===-dx&&o[1]===-dy)continue;const nx=x+o[0],ny=y+o[1];if(open(nx,ny)&&okCell(nx,ny)&&(allows(nx,ny,o[0],o[1])||axis(nx,ny)==='j'))opts.push(o);}
  if(opts.length){const w=opts.map(o=>o[0]===dx&&o[1]===dy?3:1),tot=w.reduce((a,b)=>a+b,0);let p=r()*tot;for(let i=0;i<opts.length;i++){p-=w[i];if(p<=0)return opts[i];}return opts[0];}
  for(const o of DIRS)if(!(o[0]===-dx&&o[1]===-dy)&&open(x+o[0],y+o[1]))return o;
  return [-dx,-dy];
 }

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
 const starts=[];for(let y=0;y<H;y++)for(let x=0;x<W;x++){const ax=axis(x,y);if((ax==='h'||ax==='v')&&road(x,y)&&open(x,y))starts.push([x,y]);}
 const count=cantidad??Math.max(4,Math.min(44,Math.round(starts.length/16*density)));
 const vehicles=[];
 // Cruzar: de todas las salidas legales del cruce (calle o carril de su mano, sin volver por donde vino), una al azar
 // —seguir derecho pesa más—, y el camino por dentro del cruce hasta ella.
 const dirOf=(a,b)=>[b[0]-a[0],b[1]-a[1]];
 function junctionPath(x,y,din,big=false){
  const id=jid[y*W+x],from=[x-din[0],y-din[1]],prev=new Map([[y*W+x,-1]]),q=[y*W+x];
  for(let h=0;h<q.length;h++){const k=q[h],kx=k%W,ky=(k-kx)/W;for(const [dx,dy] of DIRS){const nx=kx+dx,ny=ky+dy,nk=ny*W+nx;if(nx<0||ny<0||nx>=W||ny>=H||jid[nk]!==id||prev.has(nk))continue;prev.set(nk,k);q.push(nk);}}
  const exits=[];
  for(const k of q){const kx=k%W,ky=(k-kx)/W;for(const [dx,dy] of DIRS){const nx=kx+dx,ny=ky+dy;if(nx===from[0]&&ny===from[1])continue;/* (sin vuelta en U adentro del cruce —2026-11-26, validar-peatones: con las calles corridas a los dos lados del cruce se podía entrar hacia un lado y salir hacia el otro, y el corrimiento del carril, relativo al rumbo, quedaba del lado contrario: encima del andén—) */if(dx===-din[0]&&dy===-din[1])continue;if(!open(nx,ny)||axis(nx,ny)==='j'||!allows(nx,ny,dx,dy)||big&&lane(nx,ny))continue;exits.push({k,exit:[nx,ny],d:[dx,dy],w:dx===din[0]&&dy===din[1]?3:1});}}
  if(!exits.length)return null;
  let pick=r()*exits.reduce((a,e)=>a+e.w,0),e=exits[0];for(const c of exits){pick-=c.w;if(pick<=0){e=c;break;}}
  const cells=[];for(let k=e.k;k>=0;k=prev.get(k))cells.unshift([k%W,Math.floor(k/W)]);cells.push(e.exit);return cells;
 }
 // El paseo de una salida: la polilínea (x, y, z) de ida, la vuelta a la rotonda y el regreso, por la derecha.
 const excPath=exitList.map(e=>{const {P,H,rot:o}=e,pts=[],sideOf=(i,sg)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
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
  const ei=exitAt.get(cx+','+cy);if(ei!=null&&!g.exc){const e=exitList[ei],X=excPath[ei];
   return [{cx,cy,din:e.dir,dout:[-e.dir[0],-e.dir[1]],cells:[N*3+ei],offIn:0,offOut:0,exc:X,len:X.cum.at(-1)}];}
  const big=v.type==='bus'||v.len>S*1.1;
  if(axis(cx,cy)==='j'){for(let intento=0;intento<(big?8:1);intento++){const path=junctionPath(cx,cy,g.dout,big);if(!path)break;
   const out=[];for(let i=0;i<path.length;i++){const din=i?dirOf(path[i-1],path[i]):g.dout,last=i===path.length-1;out.push(seg(path[i][0],path[i][1],din,last?choose(path[i][0],path[i][1],din,false,big):dirOf(path[i],path[i+1])));}
   if(!big||out.every(esquinaLibre))return out.map(conEsquina);}}
  if(big){for(let intento=0;intento<8;intento++){const g2=seg(cx,cy,g.dout,choose(cx,cy,g.dout,false,big));if(esquinaLibre(g2))return [conEsquina(g2)];}}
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
   while(ok&&total<v.len+.5){const more=nextSegs(v);if(!more.every(g=>free(g.cells,v.id))){ok=false;break;}v.route.push(...link(v.route,more));total+=more.reduce((a,g)=>a+g.len,0);}
   if(!ok||v.route.some(g=>axis(g.cx,g.cy)==='j'))continue;
   for(const g of v.route)take(g.cells,v.id);Object.assign(v,{s:v.len/2+.01,speed:0,pending:null,wait:0,jam:0,x:(x+.5)*S,z:(y+.5)*S,yaw:Math.atan2(din[0],din[1])});
   return true;
  }
  return false;
 }
 for(let n=0;n<count*3&&vehicles.length<count;n++){
  // Con los modelos cargados, de vez en cuando pasa una patrulla.
  const type=tipoAlAzar(r),m=hacer(type,r),v={...m,type,id:vehicles.length};
  if(!place(v)){soltar?.(m);continue;}
  vehicles.push(v);
 }

 function pointAt(v,u){
  let acc=0;for(let i=0;i<v.route.length;i++){const g=v.route[i];if(u<=acc+g.len||i===v.route.length-1){
   if(g.exc){const {pts,cum}=g.exc,uu=Math.max(0,Math.min(g.len,u-acc));let j=1;while(j<pts.length-1&&cum[j]<uu)j++;const A=pts[j-1],B=pts[j],t=(uu-cum[j-1])/((cum[j]-cum[j-1])||1);
    return {x:A[0]+(B[0]-A[0])*t,y:A[1]+(B[1]-A[1])*t,z:A[2]+(B[2]-A[2])*t,yaw:Math.atan2(B[0]-A[0],B[2]-A[2]),g};}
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

 function update(dt,{player,people=[]}){
  reloj+=dt;
  for(const v of vehicles){
   // Reservar por delante lo que haría falta para frenar con la cómoda, más la línea de pare y un margen (así ve el
   // semáforo antes de tener que frenar).
   const reach=v.speed*v.speed/(2*TRANSITO.frena.comoda)+TRANSITO.linea+2;v.rojo=null;v.enLinea=null;
   // (un cruce con semáforo ya reservado —se reserva de lejos— se vuelve a mirar hasta la línea de pare: si se puso en rojo,
   // o en amarillo y puede parar, suelta el cruce y lo que sigue y se para en la línea; con amarillo y sin poder parar se
   // compromete —v.cruza— y ya no lo mira más)
   {const front0=v.s+v.len/2;let acc=0;for(let i=0;i<v.route.length;i++){const g=v.route[i];
     if(!g.exc&&axis(g.cx,g.cy)==='j'&&semaforo(g.cx,g.cy)&&i>0&&!(axis(v.route[i-1].cx,v.route[i-1].cy)==='j')){const key=g.cx+','+g.cy,dLinea=acc-TRANSITO.linea-front0;
      if(acc>front0){const L=luz(reloj,g.din[0]?'h':'v'),frenaMax=v.speed*v.speed/(2*TRANSITO.frena.maxima);
       // (en rojo para siempre que le dé la frenada máxima: antes de la línea si todavía no llegó, si no en el borde del
       // cruce —sobre la cebra—, aunque se hubiera comprometido con el amarillo y el cruce ocupado lo demorara; con
       // amarillo, sólo antes de la línea)
       const para=L.luz==='rojo'&&frenaMax<=(dLinea>-.5?Math.max(0,dLinea)+PISA:acc-front0)||L.luz==='amarillo'&&dLinea>-.5&&v.cruza!==key&&amarillo(v.speed,Math.max(0,dLinea),L.resta)==='para';
       if(para){for(const h of v.route.splice(i))drop(h.cells,v.id,v);v.pending=null;}else if(L.luz==='amarillo'&&dLinea>-.5)v.cruza=key;}
      break;}
     acc+=g.len;}}
   let end=routeLen(v),blocked=false;
   while(v.s+v.len/2+reach>end){
    const more=v.pending||(v.pending=nextSegs(v));
    // (entrar a un cruce con semáforo: con rojo, o con amarillo si puede parar, se queda en la línea de pare; ya pasada
    // la línea —sobre la cebra—, sigue)
    const j=more[0];if(j&&!j.exc&&axis(j.cx,j.cy)==='j'&&semaforo(j.cx,j.cy)){const L=luz(reloj,j.din[0]?'h':'v'),dLinea=end-(v.s+v.len/2)-TRANSITO.linea;
     if(dLinea>-.5&&(L.luz==='rojo'||L.luz==='amarillo'&&amarillo(v.speed,Math.max(0,dLinea),L.resta)==='para')){v.rojo={linea:end-TRANSITO.linea};blocked=true;break;}
     // (ya sobre la cebra y en rojo: espera el verde en el borde del cruce —si le da la frenada—)
     if(dLinea<=-.5&&L.luz==='rojo'&&v.speed*v.speed/(2*TRANSITO.frena.maxima)<=end-(v.s+v.len/2)){v.rojo={linea:end};blocked=true;break;}
     if(L.luz==='amarillo')v.cruza=j.cx+','+j.cy;}
    // (esperando para entrar a un cruce —sin semáforo, o con verde y el cruce ocupado—: se para en la línea de pare, antes de la cebra, si
    // todavía no la pasó; antes paraba en el borde del cruce, con el cuerpo encima de la cebra, y la gente no podía cruzar —validar-peatones—)
    if(!more.every(g=>free(g.cells,v.id))){if(j&&!j.exc&&axis(j.cx,j.cy)==='j'&&end-(v.s+v.len/2)-TRANSITO.linea>-.5)v.enLinea=end-TRANSITO.linea;/* (su propia marca, no la del rojo: la del rojo apaga la detección de tranques y la ciudad se trancaba en 5 minutos) */blocked=true;break;}
    for(const g of more)take(g.cells,v.id);v.route.push(...link(v.route,more));v.pending=null;end+=more.reduce((a,g)=>a+g.len,0);
   }
   // Trabado mucho rato esperando lo mismo: probar otra salida.
   // A quién espera (los dueños de las casillas que le faltan). Esperar detrás de alguien que da paso a un peatón es una
   // fila, no un tranque; sólo cuenta si la espera vuelve sobre sí misma (A espera a B, que espera… a A).
   v.waitIds=blocked?[...new Set(v.pending.flatMap(g=>g.cells).map(c=>owner[c]).filter(o=>o>=0&&o!==v.id))]:[];
   const deadlock=()=>{const seen=new Set(),stack=[...v.waitIds];while(stack.length){const o=stack.pop();if(o===v.id)return true;if(seen.has(o))continue;seen.add(o);stack.push(...(vehicles[o].waitIds||[]));}return false;};
   if(blocked&&!v.rojo&&v.speed<.2){if((v.wait+=dt)>6){v.pending=null;v.wait=0;}if(deadlock())v.jam+=dt;else v.jam=0;}else{v.wait=0;v.jam=0;}// (esperar el verde no es un tranque)
   // Si igual se arma un anillo trancado, el que lleva mucho esperando se va y reaparece en otra calle, lejos del
   // jugador.
   if(v.jam>8){const keep=v.route;for(const g of keep)drop(g.cells,v.id);if(!place(v,player||{x:-1e9,z:-1e9})){v.route=keep;for(const g of keep)take(g.cells,v.id);v.jam=0;}continue;}
   // Velocidad: hasta el final de lo reservado, la gente (y el jugador) de adelante, y más despacio en las curvas.
   // (lo que limita, cada cosa a su distancia —objetivo: lo que deja llegar a ella frenando—: el final de lo reservado, la
   // línea de pare en rojo, cada curva por delante a su velocidad de giro, la entrada a un cruce sin semáforo y el paseo)
   const front=v.s+v.len/2,room=end-front,cola=v.s-v.len*.36,lim=[{d:room-.4,v:0}];if(v.rojo)lim.push({d:v.rojo.linea-front-.3,v:0});if(v.enLinea!=null)lim.push({d:v.enLinea-front-.3,v:0});
   {let acc=0,prevJ=false;for(const g of v.route){const d=acc-front;if(acc+g.len>cola){// (mientras la curva esté bajo el cuerpo —hasta las ruedas de atrás—, a su velocidad)
     if(g.exc)lim.push({d,v:5.5});else if(isTurn(g))lim.push({d,v:curva(g.radio??S/2)});
     const enJ=!g.exc&&axis(g.cx,g.cy)==='j';if(enJ&&!prevJ&&!semaforo(g.cx,g.cy)&&d>-.5&&acc+g.len>front)lim.push({d,v:TRANSITO.ceda});}
    prevJ=!g.exc&&axis(g.cx,g.cy)==='j';acc+=g.len;}}
   // (LAS CEBRAS —engine/peatones.js, 2026-11-26—: una pedida u ocupada se respeta como una línea de pare, si da la frenada; si no, ya se
   // comprometió y el peatón espera a que pase)
   if(cebrasFn){const B=cebrasFn();if(B.length){const dC=distanciaA(v,B,reach+3);if(dC<Infinity&&dC>v.speed*v.speed/(2*TRANSITO.frena.maxima)-.3)lim.push({d:dC-1,v:0,cebra:true});}}
   // (2026-11-26: «no pararse encima de una cebra» —esperar antes si lo reservado no alcanza para pasarla— se probó y se sacó: el que estaba
   // adentro de un cruce esperaba lugar para la cebra de salida con el cruce tomado, y la ciudad se trancaba en 3 minutos, aun sin peatones)
   let target=objetivo(v.speed,v.vmax,lim,dt);
   // (por qué va lento o parado —para medir—: el límite más bajo)
   {let mi=null,mv=Infinity;for(const l of lim){const w=Math.sqrt(Math.max(0,l.v*l.v+2*TRANSITO.frena.comoda*Math.max(0,l.d)));if(w<mv){mv=w;mi=l;}}v.motivo=!mi||mv>=v.vmax?'libre':mi===lim[0]?(v.waitIds?.length?'reserva':'fin de lo reservado'):mi.cebra?'cebra':v.rojo&&mi.d===v.rojo.linea-(v.s+v.len/2)-.3?'linea':mi.v>0?'curva o cruce':'otro';}
   const here=pointAt(v,v.s),fx=Math.sin(here.yaw),fz=Math.cos(here.yaw);
   const look=(ox,oz,half,w2)=>{const rx=ox-v.x,rz=oz-v.z,along=rx*fx+rz*fz;if(along<=0||along>18)return;if(Math.abs(rx*fz-rz*fx)>v.wid/2+w2)return;const g=along-v.len/2-half;target=Math.min(target,g<1.2?0:v.vmax*(g-1.2)/9);};
   for(const p of people)look(p.x,p.z,.3,.55);if(player)look(player.x,player.z,.35,.6);
   v.speed=paso(v.speed,target,dt);
   v.s=Math.min(v.s+v.speed*dt,end-v.len/2);
   // Soltar lo que la cola ya dejó atrás.
   // (con 1,2 m de margen: al doblar, la cola de un vehículo largo se abre hacia atrás)
   while(v.route.length>1&&v.s-v.len/2-1.2>v.route[0].len){const g=v.route.shift();v.s-=g.len;drop(g.cells,v.id,v);}
   // Trompa y cola sobre el camino (como las ruedas de adelante y de atrás): al doblar, el cuerpo corta la curva como
   // un vehículo de verdad y no se sale de su carril.
   const fr=pointAt(v,v.s+v.len*.36),bk=pointAt(v,v.s-v.len*.36);
   v.x=(fr.x+bk.x)/2;v.z=(fr.z+bk.z)/2;v.yaw=Math.atan2(fr.x-bk.x,fr.z-bk.z);v.y=((fr.y||0)+(bk.y||0))/2;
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
 function blocks(x,z,rad){for(const v of vehicles){const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z;if(Math.abs(rx*fx+rz*fz)<v.len/2+rad&&Math.abs(rx*fz-rz*fx)<v.wid/2+rad)return true;}return false;}
 // Si un vehículo quedó encima del jugador (al doblar barre la vereda), lo corre hacia afuera por el lado más corto.
 function pushOut(x,z,rad){
  for(const v of vehicles){const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=x-v.x,rz=z-v.z,al=rx*fx+rz*fz,lat=rx*fz-rz*fx,ea=v.len/2+rad-Math.abs(al),el=v.wid/2+rad-Math.abs(lat);
   if(ea<=0||el<=0)continue;
   if(el<ea){const d=(lat>=0?1:-1)*(el+.02);x+=fz*d;z+=-fx*d;}else{const d=(al>=0?1:-1)*(ea+.02);x+=fx*d;z+=fz*d;}}
  return {x,z};}
 return {vehicles,update,positions,blocks,pushOut,place,pointAt,distanciaA,setCebras,semaforo,axis,allows,open,owner,segs,clusters,jid,get reloj(){return reloj;},luz:eje=>luz(reloj,eje),excPath,exitList};
}
