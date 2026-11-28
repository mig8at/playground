// LA ISLA DEL PLANO: el monte, sus carreteras, sus terrazas y sus casas — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {islaDe,mascaraRebaje} from '../isla.js';
import City from '../ciudad.js';
import {CALLE,LADERA,ENCIERRO,ALTURA,ESCALINATA,TERRAZA} from '../medidas.js';
import {HOGAR_PESO,planHogar} from '../hogar.js';
import {randomHouse,planHouse} from '../vivienda.js';
import {rng,mix,CELL,ISLA_GEN,CARRETERA,TYPES,buildLot} from '../blueprint.js';

// ---------- Etapa 9: la isla ----------
// La casa moderna del monte (2026-11-22): techo plano, liso, sin chimenea, porche, postigos ni maceteros; el marco negro.
const CASA_MODERNA={estilo:'moderna',techo:'plano',tejado:'liso',revestimiento:'liso',chimenea:false,porche:false,postigos:false,maceteros:false,canaletas:false,marco:'negro',zocalo:'gris'};
// (el paso de la grilla del monte, 2026-10-15: la calle de la ciudad + dos medias manzanas —MANZANA.monte: retiro, la
// casa más honda y el patio, en casillas—: 12 + 2·18 = 48 m; antes 42 a ojo)
// (desde la ladera en terrazas: medidas.js LADERA, la única cuenta)
const MITAD_MONTE=LADERA.mitad,CALLE_M=LADERA.calle;
const ISLA_NAMES=['Brisa','Coral','Las Gaviotas','El Faro','Arrecife','Bahía','Los Cocos','La Ensenada','Salinas','Marea','El Roble','Los Sauces',
 'La Pradera','El Trigal','San Isidro','Las Acacias','El Pinar','La Cumbre','El Mirador','Los Pinos','Peña Alta','El Cóndor','Nevado','Cerro Azul'];
export function islaStage(map,lots,seed){const I=islaDe(map),{W,H}=map,r=rng(mix(seed,map.team||0,909)),n=Math.ceil(I.reach/CELL)+1;
 const x0=-n,y0=-n,x1=W+n,y1=H+n,cells=new Map(),key=(x,y)=>x+','+y,cen=(x,y)=>[(x+.5)*CELL,(y+.5)*CELL];
 const uneven=(x,y,R)=>{const hs=[[R,0],[-R,0],[0,R],[0,-R],[0,0]].map(([a,b])=>I.height(x+a,y+b));return Math.max(...hs)-Math.min(...hs);};
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){if(x>=0&&y>=0&&x<W&&y<H)continue;const [mx,my]=cen(x,y),z=I.zona(mx,my);if(z==='vacio'||z==='ciudad')continue;
  cells.set(key(x,y),{x,y,zona:z,h:I.height(mx,my),u:uneven(mx,my,3),out:I.outside(mx,my),edge:-I.beyond(mx,my)});}
 const at=(x,y)=>cells.get(key(x,y));const walk=c=>c&&c.zona!=='agua_honda';
 // Salidas: en el muro del borde de la ciudad, cada ~6 casillas, donde adentro hay calle y afuera se camina.
 const K_=City.K,street=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&!map.grid[y][x]&&map.kind[y*W+x]!==K_.border,gates=[];
 const tryGate=(gx,gy,ix,iy,ox,oy)=>{if(street(ix,iy)&&walk(at(ox,oy)))gates.push({x:gx,y:gy,in:[ix,iy],out:[ox,oy]});};
 for(let y=2;y<H-2;y+=6){tryGate(0,y,1,y,-1,y);tryGate(W-1,y,W-2,y,W,y);}for(let x=2;x<W-2;x+=6){tryGate(x,0,x,1,x,-1);tryGate(x,H-1,x,H-2,x,H);}
 // Las salidas de calle: donde una calle de la ciudad llega a la circunvalación (perpendicular al muro), el muro se abre
 // en su línea; una carretera que sale por ahí sigue la calle (dir: hacia afuera). En una calle ancha, la del medio.
 // Sólo calles y avenidas de verdad (no una puerta ni un callejón que da al borde). En una avenida (dos casillas), la
 // salida queda en la primera y ancho:2 (la avenida sigue afuera con su ancho).
 const via=(x,y)=>street(x,y)&&(map.kind[y*W+x]===K_.street||map.kind[y*W+x]===K_.avenue);
 // (2026-10-15, calles de 2 casillas y avenidas de 3, con la circunvalación de C casillas: una calle llega al muro donde,
 // justo adentro de la circunvalación —a C+1 casillas del muro—, hay calle; su ancho es lo que dura esa racha (2 o 3
 // casillas). La salida guarda su eje en metros (eje), su ancho en casillas y las casillas del muro que abre (cells).
 // Antes se miraban las casillas 1 y 2, que con la circunvalación de 2 casillas son la circunvalación misma: salían
 // sólo las esquinas y el monte quedaba sin calles.)
 const C0=City.CIUDAD?.calle??2,anchos=new Set([CALLE.calle.casillas,CALLE.avenida.casillas]);
 const calleGate=(lado,a,L)=>{if(!anchos.has(L))return;const t0=a,t1=a+L-1,cellsW=[],ok=[];
  for(let t=t0;t<=t1;t++){const [gx,gy,ix,iy,ox,oy]=lado==='W'?[0,t,1,t,-1,t]:lado==='E'?[W-1,t,W-2,t,W,t]:lado==='N'?[t,0,t,1,t,-1]:[t,H-1,t,H-2,t,H];
   cellsW.push([gx,gy]);ok.push(via(ix,iy)&&walk(at(ox,oy)));}
  if(!ok.every(Boolean))return;const dir={W:[-1,0],E:[1,0],N:[0,-1],S:[0,1]}[lado],m=t0,[gx,gy]=cellsW[0];
  const g={x:gx,y:gy,in:lado==='W'?[1,m]:lado==='E'?[W-2,m]:lado==='N'?[m,1]:[m,H-2],out:lado==='W'?[-1,m]:lado==='E'?[W,m]:lado==='N'?[m,-1]:[m,H],calle:true,dir,ancho:L,eje:(a+L/2)*CELL,cells:cellsW,lado};
  const prev=gates.findIndex(q=>q.x===gx&&q.y===gy);if(prev>=0)gates[prev]=g;else gates.push(g);};
 const runs=(n,f,lado)=>{let a=-1;for(let i=1;i<=n;i++){const on=i>C0&&i<n-1-C0&&f(i);if(on&&a<0)a=i;if(!on&&a>=0){calleGate(lado,a,i-a);a=-1;}}};
 runs(H,y=>via(C0+1,y),'W');runs(H,y=>via(W-2-C0,y),'E');runs(W,x=>via(x,C0+1),'N');runs(W,x=>via(x,H-2-C0),'S');
 // Los pueblos: uno o dos en la costa y uno o dos en la montaña, cada uno con una plaza (3×3 casillas) y casas de dos
 // pisos (hasta 10, de dos casillas) alrededor, separadas por una casilla, mirando a la plaza. El de montaña tiene un puesto de policía (dos
 // casillas) y el de la costa una o dos tiendas. Después, casas sueltas: de playa, fincas y cabañas.
 const scale=Math.max(1,I.reach/260),taken=[],far=(x,y,m)=>taken.every(t=>Math.max(Math.abs(t.x-x)-(t.w||1)+1,Math.abs(t.y-y)-(t.h||1)+1,0)>=m||Math.max(Math.abs(t.x-x),Math.abs(t.y-y))>=m+Math.max(t.w||1,t.h||1)-1);
 const pool=[...ISLA_NAMES];for(let i=pool.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}let nk=0;const nombre=()=>pool[nk++%pool.length];
 const isl=[],plazas=new Set(),pueblos=[];
 const lotOf=(c,K,w=1,h=1,toward=null)=>{const [mx,my]=cen(c.x,c.y),tx=toward?toward[0]:I.cx,ty=toward?toward[1]:I.cz,dx=tx-mx,dy=ty-my,toC=Math.abs(dx)>Math.abs(dy)?(dx>0?'E':'W'):(dy>0?'S':'N'),opp={N:'S',S:'N',E:'W',W:'E'}[toC];
  const front=K.mira==='afuera'?opp:toC,sides={N:'patio',S:'patio',W:'patio',E:'patio'};sides[front]='calle';
  const id=lots.length+isl.length,L={id,block:-1-id,x0:c.x,y0:c.y,x1:c.x+w-1,y1:c.y+h-1,w,h,area:w*h,shape:'rect',type:K.type||'casa',front,sides,zona:c.zona,kind:K.kind,isla:true,pueblo:K.pueblo??null,
   wings:[{x0:c.x,y0:c.y,x1:c.x+w-1,y1:c.y+h-1,w,h,front,sides,role:'main'}],floors:K.floors(),name:K.fullName||`${K.name} ${nombre()}`};
  taken.push({x:c.x,y:c.y,w,h});isl.push(L);return L;};
 // Una casa de dos casillas a lo largo del frente (12 × 6 m: en una sola casilla sólo entra la sala, con la escalera):
 // se prueba hacia un lado y hacia el otro.
 const frontOf=(c,K,toward)=>{const [mx,my]=cen(c.x,c.y),tx=toward?toward[0]:I.cx,ty=toward?toward[1]:I.cz,dx=tx-mx,dy=ty-my,toC=Math.abs(dx)>Math.abs(dy)?(dx>0?'E':'W'):(dy>0?'S':'N');return K.mira==='afuera'?{N:'S',S:'N',E:'W',W:'E'}[toC]:toC;};
 const casa2=(c,K,ok,sep,toward=null)=>{const f=frontOf(c,K,toward),horiz=f==='N'||f==='S';
  for(const s0 of [0,-1]){const x=horiz?c.x+s0:c.x,y=horiz?c.y:c.y+s0,a=at(x,y),b=at(horiz?x+1:x,horiz?y:y+1);
   if(!a||!b||!ok(a)||!ok(b)||a.carretera||b.carretera||a.corredor||b.corredor||plazas.has(key(a.x,a.y))||plazas.has(key(b.x,b.y))||!far(a.x,a.y,sep)||!far(b.x,b.y,sep))continue;
   return lotOf(a,K,horiz?2:1,horiz?1:2,toward);}return null;};
 const cand=[...cells.values()];for(let i=cand.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[cand[i],cand[j]]=[cand[j],cand[i]];}
 const flatAround=(c,R,ok)=>{let n=0;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const q=at(c.x+dx,c.y+dy);if(q&&ok(q))n++;}return n;};
 const PUEBLOS=[
  {kind:'costa',n:scale>1.25?2:1,ok:q=>(q.zona==='playa'||q.zona==='pradera')&&q.u<1.6&&q.edge>10&&q.out>8,casas:10,nombre:'Puerto',extra:'tienda'},
  {kind:'montaña',n:scale>1.25?2:1,ok:q=>(q.zona==='montaña'&&q.h<45||q.zona==='pradera'&&q.h>2)&&q.u<3.4&&q.edge>12,casas:10,nombre:'Alto',extra:'puesto',n0:true}];
 // 1) Los lugares: la plaza de cada pueblo (en el lugar más parejo) y el del refugio (lo más alto donde se puede).
 // Por ahora sin casas en la montaña (ni pueblos de montaña, ni refugio, ni cabañas): primero, que se pueda manejar.
 const SIN_MONTAÑA=true;
 for(const P of PUEBLOS)for(let k=0;k<(!ISLA_GEN.casas||SIN_MONTAÑA&&P.kind==='montaña'?0:P.n);k++){
  // Se miran hasta 300 lugares al azar (cand ya está barajado): el más parejo alrededor.
  const best=cand.filter(c=>P.ok(c)&&pueblos.every(o=>Math.hypot(o.x-c.x,o.y-c.y)>14)&&far(c.x,c.y,5)).slice(0,300).map(c=>[c,flatAround(c,4,P.ok)]).sort((a,b)=>b[1]-a[1])[0];
  if(!best||best[1]<20)continue;const c0=best[0],nm=`${P.nombre} ${nombre()}`,pb={id:pueblos.length,kind:P.kind,name:nm,x:c0.x,y:c0.y,lots:[],P};pueblos.push(pb);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const q=at(c0.x+dx,c0.y+dy);if(q&&q.zona!=='agua_honda'){q.plaza=pb.id;plazas.add(key(q.x,q.y));}}
  taken.push({x:c0.x-1,y:c0.y-1,w:3,h:3});}
 const refC=SIN_MONTAÑA?null:cand.filter(c=>c.zona==='montaña'&&c.u<4.5&&c.edge>8&&!plazas.has(key(c.x,c.y))&&far(c.x,c.y,4)).sort((a,b)=>b.h-a.h)[0]||null;
 // 2) Las carreteras, hasta esos lugares.
 // Las carreteras de montaña (dos carriles, una casilla de ancho). Salen de varias puertas de la ciudad que miran a la
 // montaña (separadas entre sí) y suben hasta lo más alto que se alcanza SIN pasar la pendiente máxima: un tramo más
 // empinado que CARR_MAX no se construye (no se fuerza la carretera donde no da). El camino va en 8 direcciones
 // recordando de dónde viene; cada giro cuesta (más cuanto más cerrado) y lo que ya es carretera cuesta poco (se juntan).
 // En la ladera, la única forma de subir es cruzarla de lado: el zigzag sale solo. Termina donde ya no puede subir.
 const DMAXsal=140,CARR_MAX=.12,CARR_GIRO=Math.cos(CARRETERA.giro*Math.PI/180),CARR_LARGO=520,carreteras=[],house0=new Set();
 // 24 direcciones (pasos de 1, de caballo y de 3×1, 3×2): en una ladera de 40–50 % sólo un rumbo casi paralelo a las
 // curvas de nivel queda bajo 12 %, y con 8 direcciones no lo hay (medido: con 8 la carretera llegaba a 8–36 m, con 24
 // a la cima). Un paso largo exige que las casillas que cruza se puedan pisar; todas quedan marcadas como carretera.
 const D24=[];for(const [a,b] of [[1,0],[1,1],[2,1],[3,1],[3,2]])for(const [sx,sy] of [[1,1],[-1,1],[1,-1],[-1,-1]])for(const [dx,dy] of [[a*sx,b*sy],[b*sx,a*sy]])if(!D24.some(([p,q])=>p===dx&&q===dy))D24.push([dx,dy]);
 const crossed=(x,y,dx,dy)=>{const n=Math.max(Math.abs(dx),Math.abs(dy))*2,out=[];for(let i=1;i<n;i++){const q=at(x+Math.round(dx*i/n),y+Math.round(dy*i/n));if(q&&!out.includes(q))out.push(q);}return out;};
 const angOf=(x,y)=>{const [mx,my]=cen(x,y);return Math.atan2(my-I.cz,mx-I.cx);};
 const nCarr=Math.min(4,2+Math.floor((map.team||3)/3));
 const salidasM=gates.filter(g=>g.calle).map(g=>({g,m:I.mountain(angOf(...g.out))})).filter(o=>o.m>.35&&at(...o.g.out)).sort((a,b)=>b.m-a.m||a.g.x-b.g.x||a.g.y-b.g.y),usadas=[];
 for(const o of salidasM){if(usadas.length>=nCarr)break;if(usadas.some(u=>Math.hypot(u.x-o.g.x,u.y-o.g.y)<10))continue;usadas.push(o.g);}
 // La búsqueda, con arreglos (estado = casilla × rumbo de llegada): cada casilla de la isla tiene un número; para cada
 // rumbo, las casillas que cruza el paso (relativas) se calculan una vez.
 const CL=[...cells.values()],cid=new Map(CL.map((c,i)=>[c,i])),ND=D24.length,NS=CL.length*(ND+1);
 // Una grilla con el número de cada casilla (más rápida que buscar por clave de texto): -1 fuera de la isla.
 const GW=x1-x0,GH=y1-y0,grid=new Int32Array(GW*GH).fill(-1);CL.forEach((c,i)=>{grid[(c.y-y0)*GW+(c.x-x0)]=i;});
const angC=CL.map(c=>angOf(c.x,c.y));
 const gi=(x,y)=>x<x0||y<y0||x>=x1||y>=y1?-1:grid[(y-y0)*GW+(x-x0)],honda=CL.map(c=>c.zona==='agua_honda');
 // La altura de la carretera: el terreno alisado en (2·liso+1)² casillas (las irregularidades las absorbe el corte y el
 // relleno, como en una carretera real). c.hc queda en cada casilla para el 3D y la simulación.
 const R_=CARRETERA.liso;for(const c of CL){let sh=0,n=0;for(let dy=-R_;dy<=R_;dy++)for(let dx=-R_;dx<=R_;dx++){const qi=gi(c.x+dx,c.y+dy);if(qi>=0&&!honda[qi]){sh+=CL[qi].h;n++;}}c.hc=n?sh/n:c.h;}
 const cruza=D24.map(([dx,dy])=>{const n=Math.max(Math.abs(dx),Math.abs(dy))*2,o=[];for(let i=1;i<n;i++){const p=[Math.round(dx*i/n),Math.round(dy*i/n)];if(!o.some(q=>q[0]===p[0]&&q[1]===p[1])&&!(p[0]===dx&&p[1]===dy))o.push(p);}return o;});
 const lenD=D24.map(([dx,dy])=>Math.hypot(dx,dy)),cosD=D24.map(([ax,ay],i)=>D24.map(([bx,by],j)=>(ax*bx+ay*by)/(lenD[i]*lenD[j])));
 // La serpentina (modo 'serpentina'): como se construye una carretera de montaña. Tramos en diagonal por la ladera: el
 // rumbo se calcula para subir CARRETERA.pendiente (si la ladera es más empinada, casi a lo largo de las curvas de
 // nivel), y no gira más de 10° cada 3 m. La altura de la carretera sigue al terreno pero nunca cambia más de CARR_MAX
 // por metro: donde el terreno se aparta, se corta o se rellena (hasta CARRETERA.corte m). Al final de cada tramo (largo
 // al azar, o donde se acaba la ladera de su lado, el agua o el acantilado), una horquilla: media vuelta de
 // CARRETERA.horquilla m de radio hacia arriba, casi plana (una explanada), y sigue en sentido contrario. Termina cerca de
 // la cima de su lado, o cuando dos tramos seguidos no suben, o donde no se puede seguir sin cortar de más.
 // Los puntos de carretera ya trazados (de todas), en una grilla de 10 m: una carretera no pasa a menos de 10 m de otra
 // (ahí termina: empalma) ni de un tramo propio de más atrás (ahí hace la horquilla antes).
 const ocup=new Map(),okey=(x,z)=>Math.floor(x/10)+','+Math.floor(z/10),marca=(p,id,n)=>{const k=okey(p.x,p.z);(ocup.get(k)||ocup.set(k,[]).get(k)).push({...p,id,n});};
 const cerca=(x,z,id,n)=>{const SEP=CARRETERA.separa,cx=Math.floor(x/10),cz=Math.floor(z/10),R=Math.ceil(SEP/10);for(let dz=-R;dz<=R;dz++)for(let dx=-R;dx<=R;dx++)for(const q of ocup.get((cx+dx)+','+(cz+dz))||[]){if(q.id===id&&n-q.n<9)continue;const dd=Math.hypot(q.x-x,q.z-z);if(q.id===id?dd<CARRETERA.separaPropia:dd<SEP)return q.id===id?'propia':'otra';}return null;};
 let nSerp=0;
 const serpentina=(g)=>{const PASO=3,id=nSerp++,GO=CARRETERA.pendiente,RH=CARRETERA.horquilla,CORTE=CARRETERA.corte,land=(x,z)=>I.landH(x,z);
  const ok=(x,z)=>{const zz=I.zona(x,z);return zz!=='vacio'&&zz!=='ciudad'&&zz!=='agua_honda'&&I.beyond(x,z)<-8;};
  const grad=(x,z)=>{const e=6;return [(land(x+e,z)-land(x-e,z))/(2*e),(land(x,z+e)-land(x,z-e))/(2*e)];};
  const ag=angOf(...g.out),cima=Math.max(...CL.filter((c,i)=>I.angDiff(angC[i],ag)<.7).map(c=>c.h)),fuera=(x,z)=>I.angDiff(Math.atan2(z-I.cz,x-I.cx),ag)>CARRETERA.lado;
  let [x,z]=cen(...g.out),hr=land(x,z),d=g.dir?[...g.dir]:[Math.cos(ag),Math.sin(ag)],sg=r()<.5?1:-1,leg=0,LMAX=120+r()*110,hLeg=hr,flojos=0;const pts=[{x,z,h:hr}];
  const rot=(v,a)=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];let motivo='pasos',extra=0,arco0=-1,sinF=0;const arcos=[];
  // Las franjas a los costados: a cada lado, si el terreno natural hasta el borde de la franja no es más empinado que
  // banquinaMax, se aplana a la altura de la carretera (ancho banquina); si no, ese lado queda sin franja.
  const BQ=CARRETERA.banquina,franjas=(px,pz,dv,h)=>{const n=[-dv[1],dv[0]],out=[];for(const sgn of [1,-1]){const off=3.5+BQ,hx=land(px+n[0]*sgn*off,pz+n[1]*sgn*off);out.push(Math.abs(hx-h)/off<=CARRETERA.banquinaMax?BQ:0);}return out;};
  for(let it=0;it<1200;it++){if(hr>=cima-4){motivo='cima';break;}
   const [gx,gz]=grad(x,z),sl=Math.hypot(gx,gz);let want=d;
   // El rumbo sube lo que pide la pendiente, corregido para seguir pegado al terreno: si la carretera va quedando
   // por debajo (corte), el tramo se acuesta sobre las curvas de nivel; si va por encima (relleno), sube un poco más.
   const off=land(x,z)-hr,gt=Math.max(-.04,Math.min(GO+.02,GO-.04*off));
   if(sl>.02){const u=[gx/sl,gz/sl],c=[-u[1]*sg,u[0]*sg],sa=Math.max(-1,Math.min(1,gt/sl)),ca=Math.sqrt(1-sa*sa);want=[c[0]*ca+u[0]*sa,c[1]*ca+u[1]*sa];}
   // No más de 10° por paso.
   const da=Math.atan2(d[0]*want[1]-d[1]*want[0],d[0]*want[0]+d[1]*want[1]),lim=10*Math.PI/180;d=rot(d,Math.max(-lim,Math.min(lim,da)));
   const nx=x+d[0]*PASO,nz=z+d[1]*PASO,th=land(nx,nz),nh=Math.max(hr-PASO*CARR_MAX,Math.min(hr+PASO*CARR_MAX,th));
   const choca=cerca(nx,nz,id,pts.length);if(choca==='otra'){pts.push({x:nx,z:nz,h:nh});motivo='empalma';break;}
   // Sin franja a ningún lado (ladera demasiado empinada a los dos costados): ahí no sigue el tramo.
   const [fi,fd]=franjas(nx,nz,d,nh);sinF=fi||fd?0:sinF+PASO;const sinLugar=it>3&&sinF>CARRETERA.sinFranjaMax;
   if(ok(nx,nz)&&!fuera(nx,nz)&&leg<LMAX&&!choca&&!sinLugar&&Math.abs(th-nh)<=CORTE){x=nx;z=nz;hr=nh;leg+=PASO;pts.push({x,z,h:hr,izq:fi,der:fd});marca(pts.at(-1),id,pts.length);continue;}
   const porque=!ok(nx,nz)?'borde':fuera(nx,nz)?'fuera de su lado':choca?'se cruza':sinLugar?'sin lugar a los costados':leg>=LMAX?'largo':'corte';
   // Si después de una horquilla el tramo no arranca, la horquilla sobra (quedaría un rulo al final): se saca.
   if(leg<12){motivo='tramo corto ('+porque+')';if(arco0>0)pts.length=arco0;break;}
   // La horquilla: media vuelta hacia el lado de arriba (subiendo hasta 10 %). Se busca dónde ponerla en los últimos 60
   // m del tramo y con radio de 9 o 12 m: la que pida menos corte (donde la ladera afloja, en un lomo). El tramo se corta
   // ahí.
   const arcAt=(i,R)=>{const P0=pts[i],P1=pts[Math.max(0,i-1)],dd=[(P0.x-P1.x)||d[0],(P0.z-P1.z)||d[1]],dl=Math.hypot(...dd);const dv=[dd[0]/dl,dd[1]/dl];
    const [ux,uz]=grad(P0.x,P0.z),n1=[-dv[1],dv[0]],side=(n1[0]*ux+n1[1]*uz)>=0?1:-1,cxh=P0.x+n1[0]*side*R,czh=P0.z+n1[1]*side*R,a0=Math.atan2(P0.z-czh,P0.x-cxh),steps=Math.ceil(Math.PI*R/PASO),arc=[];let h2=P0.h,peor=0;
    for(let k=1;k<=steps;k++){const a=a0+side*k*Math.PI/steps,ax=cxh+Math.cos(a)*R,az=czh+Math.sin(a)*R;if(!ok(ax,az)||cerca(ax,az,id,i+k+1))return null;const th2=land(ax,az),nh2=Math.max(h2-PASO*.10,Math.min(h2+PASO*.10,th2));peor=Math.max(peor,Math.abs(th2-nh2));h2=nh2;arc.push({x:ax,z:az,h:h2});}
    // Cómo deja la salida: lo enterrada (o colgada) que queda la carretera al terminar la curva cuenta como el corte.
    const fin=arc.at(-1),salida=Math.abs(land(fin.x,fin.z)-fin.h);return {arc,peor:Math.max(peor,salida*1.25),i,dv};};
   let mejor=null;for(let i=pts.length-1;i>=Math.max(1,pts.length-20)&&i>=pts.length-1-Math.floor(leg/PASO)+3;i--)for(const R of [RH,RH*1.35]){const t=arcAt(i,R);if(t&&(!mejor||t.peor<mejor.peor))mejor=t;}
   const bad=!mejor||mejor.peor>CORTE*1.4;let arc=null;if(!bad){pts.length=mejor.i+1;arc=mejor.arc;d=mejor.dv;}
   // Sin lugar para la horquilla al final de un tramo largo: se sigue un poco más (hasta tres veces) buscando un lomo.
   if(bad&&porque==='largo'&&(extra=(extra||0)+1)<=3){LMAX+=45;continue;}
   if(bad){motivo='horquilla ('+porque+')';break;}extra=0;arco0=pts.length;arcos.push(arco0);pts.push(...arc);for(let k=pts.length-arc.length;k<pts.length;k++)marca(pts[k],id,k+1);const L2=arc.at(-1);x=L2.x;z=L2.z;hr=L2.h;d=[-d[0],-d[1]];sg=-sg;leg=0;LMAX=120+r()*110;
   if(hr-hLeg<2){if(++flojos>=2){motivo='no sube';break;}}else flojos=0;hLeg=hr;}
  // Nada de caracoles: si después de la última horquilla quedan menos de cola m, se corta antes de esa horquilla (y así
  // hacia atrás).
  while(arcos.length){const a0=arcos.at(-1),stepsArc=Math.ceil(Math.PI*RH/PASO),tail=(pts.length-(a0+stepsArc))*PASO;if(tail>=CARRETERA.cola)break;pts.length=a0;arcos.pop();motivo+=' (sin la última horquilla)';}
  // Las franjas de cada punto (las de la horquilla también).
  for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dl=Math.hypot(b.x-a.x,b.z-a.z)||1;if(pts[i].izq==null){const [fi,fd]=franjas(pts[i].x,pts[i].z,[(b.x-a.x)/dl,(b.z-a.z)/dl],pts[i].h);pts[i].izq=fi;pts[i].der=fd;}}
  pts.motivo=motivo;pts.cimaLado=cima;return pts;};
 // El anillo (modo 'anillo'), como se planea alrededor de una ciudad: una vía de circunvalación a una distancia del muro
 // que varía suave con la semilla (entre anillo[0] y anillo[1] m), con curvas amplias (en las esquinas de la ciudad, un
 // arco), por la pradera y la playa y apoyada en el pie de la montaña; donde ahí no hay tierra firme (agua, acantilado,
 // ladera muy empinada) busca más cerca o más lejos, y si no hay, el anillo se corta en tramos. Su altura es la del
 // terreno promediada a lo largo y nunca cambia más de pendienteAnillo (corte y relleno). Las salidas son avenidas: las
 // carreras rectas de la ciudad (una calle que entra derecha desde el muro al menos carreraMin de la ciudad) siguen
 // derechas desde el muro hasta el anillo, donde empalman en T.
 const anilloGen=()=>{const Wm=W*CELL,Hm=H*CELL,[DMIN,DMAX]=CARRETERA.anillo,land=(x,z)=>I.landH(x,z);
  // La base: el contorno de la ciudad, con su normal hacia afuera; en las esquinas, un abanico de normales.
  const base=[];const edge=(ax,az,bx,bz,nx,nz)=>{const L=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.round(L/3));for(let i=0;i<n;i++){const t=i/n;base.push({x:ax+(bx-ax)*t,z:az+(bz-az)*t,nx,nz});}};
  const corner=(cx,cz,a0)=>{for(let k=0;k<12;k++){const a=a0+k*(Math.PI/2)/12;base.push({x:cx,z:cz,nx:Math.cos(a),nz:Math.sin(a)});}};
  edge(0,0,Wm,0,0,-1);corner(Wm,0,-Math.PI/2);edge(Wm,0,Wm,Hm,1,0);corner(Wm,Hm,0);edge(Wm,Hm,0,Hm,0,1);corner(0,Hm,Math.PI/2);edge(0,Hm,0,0,-1,0);corner(0,0,Math.PI);
  const N=base.length,fb=I.fbm,s0=r()*10,want=base.map((b,i)=>DMIN+(DMAX-DMIN)*fb(Math.cos(i/N*Math.PI*2)*1.3+s0,Math.sin(i/N*Math.PI*2)*1.3+s0,2));
  const firme=(x,z)=>{const zz=I.zona(x,z);if(zz==='vacio'||zz==='agua_honda'||zz==='agua'||zz==='ciudad'||I.beyond(x,z)>-12)return false;const e=4,sl=Math.hypot(land(x+e,z)-land(x-e,z),land(x,z+e)-land(x,z-e))/(2*e);return sl<.35;};
  // La distancia de cada punto: la que pide la semilla, o la más cercana a ella con tierra firme.
  let dist=base.map((b,i)=>{for(let k=0;k<=24;k++){for(const sg of k?[-1,1]:[1]){const d=want[i]+sg*k*2;if(d<8||d>DMAX+30)continue;if(firme(b.x+b.nx*d,b.z+b.nz*d))return d;}}return null;});
  // Suave (curvas amplias): promedio circular de ±6 puntos, sin los huecos.
  for(let it=0;it<3;it++)dist=dist.map((d,i)=>{if(d==null)return null;let s=0,n=0;for(let k=-6;k<=6;k++){const q=dist[(i+k+N)%N];if(q!=null){s+=q;n++;}}return s/n;});
  const ok=dist.map((d,i)=>d!=null&&firme(base[i].x+base[i].nx*d,base[i].z+base[i].nz*d));
  // Puentes: un corte de menos de 45 m sobre agua (no el acantilado) se cruza, a la distancia de sus dos orillas.
  const puente=new Array(N).fill(false);
  if(!ok.every(Boolean)&&ok.some(Boolean)){let i0=ok.findIndex(o=>o);for(let k=0;k<N;k++){const i=(i0+k)%N;if(ok[i]||!ok[(i-1+N)%N])continue;let j=i;while(!ok[j%N])j++;const len=j-i;
    if(len*3<=45){const a=(i-1+N)%N,b=j%N,da=dist[a],db=dist[b];let cruza=true;const vals=[];for(let q=0;q<len;q++){const ii=(i+q)%N,d=da+(db-da)*(q+1)/(len+1),x=base[ii].x+base[ii].nx*d,z=base[ii].z+base[ii].nz*d,zz=I.zona(x,z);if(zz==='vacio'||zz==='ciudad'||I.beyond(x,z)>-4){cruza=false;break;}vals.push([ii,d]);}
     if(cruza)for(const [ii,d] of vals){dist[ii]=d;ok[ii]=true;puente[ii]=true;}}}}
  // Tramos: corridas de puntos firmes (dando la vuelta); los de menos de 60 m no van.
  const tramos=[];if(ok.every(Boolean))tramos.push([...Array(N).keys(),0]);else{let s1=ok.findIndex(o=>!o);for(let k=1;k<=N;k++){const i=(s1+k)%N;if(ok[i]&&!ok[(i-1+N)%N])tramos.push([]);if(ok[i])tramos.at(-1)?.push(i);}}
  const out=[];for(const T of tramos){if(T.length*3<60)continue;const P=T.map(i=>({x:base[i].x+base[i].nx*dist[i],z:base[i].z+base[i].nz*dist[i]}));
   // Altura: terreno promediado en ±20 m y, en dos pasadas, nunca más de pendienteAnillo por metro.
   const acc=[0];for(let i=1;i<P.length;i++)acc.push(acc[i-1]+Math.hypot(P[i].x-P[i-1].x,P[i].z-P[i-1].z));const raw=P.map(p=>land(p.x,p.z));
   let h=P.map((_,i)=>{let s=0,n=0;for(let j=0;j<P.length;j++){const d=Math.abs(acc[j]-acc[i]);if(d<=20){s+=raw[j];n++;}}return s/n;});
   const G=CARRETERA.pendienteAnillo;for(let i=1;i<P.length;i++){const L=acc[i]-acc[i-1];h[i]=Math.max(h[i-1]-G*L,Math.min(h[i-1]+G*L,h[i]));}for(let i=P.length-2;i>=0;i--){const L=acc[i+1]-acc[i];h[i]=Math.max(h[i+1]-G*L,Math.min(h[i+1]+G*L,h[i]));}
   // Sobre un puente, la altura no baja de la de sus orillas (va recto entre ellas).
   for(let k=0;k<T.length;k++)if(puente[T[k]]){let a=k,b=k;while(a>0&&puente[T[a]])a--;while(b<T.length-1&&puente[T[b]])b++;h[k]=Math.max(h[k],h[a]+(h[b]-h[a])*(k-a)/((b-a)||1));}
   out.push(P.map((p,i)=>({...p,h:h[i],...(puente[T[i]]?{puente:true}:{})})));}
  return out;};
 const franjasDe=(P)=>{const BQ=CARRETERA.banquina;for(let i=0;i<P.length;i++){const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)],L=Math.hypot(b.x-a.x,b.z-a.z)||1,n=[-(b.z-a.z)/L,(b.x-a.x)/L];
   const w=[];for(const sgn of [1,-1]){const off=3.5+BQ,x=P[i].x+n[0]*sgn*off,z=P[i].z+n[1]*sgn*off,zz=I.zona(x,z),hx=I.landH(x,z);w.push(zz!=='ciudad'&&zz!=='vacio'&&zz!=='agua_honda'&&Math.abs(hx-P[i].h)/off<=CARRETERA.banquinaMax?BQ:0);}P[i].izq=w[0];P[i].der=w[1];}return P;};
 const aCasillas=(pts)=>{const cs=[];for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],L=Math.hypot(b.x-a.x,b.z-a.z)||1;for(let t=0;t<=L;t+=1){const c=at(Math.floor((a.x+(b.x-a.x)*t/L)/CELL),Math.floor((a.z+(b.z-a.z)*t/L)/CELL));if(c&&c.zona!=='agua_honda'&&cs.at(-1)!==c)cs.push(c);}}
  const ok4=c=>c&&c.zona!=='agua_honda';for(let i=1;i<cs.length;i++){const p=cs[i-1],q=cs[i];if(p.x!==q.x&&p.y!==q.y){const k1=at(q.x,p.y),k2=at(p.x,q.y),k=ok4(k1)?k1:ok4(k2)?k2:null;if(k)k.carretera=true;}}for(const c of cs)c.carretera=true;return cs;};
 // La grilla de la montaña (modo 'grilla'): las calles de la ciudad siguen afuera como una grilla de manzanas (sin casas
 // por ahora), sólo del lado de la montaña. Las líneas son las calles que llegan al muro y, más allá del ancho de la
 // ciudad, una cada grilla.paso m. Cada tramo entre dos cruces se construye sólo si su pendiente no pasa de gradoMax y
 // el terreno a lo largo no se aparta más de grilla.corte m de la recta (corte o relleno); lo que no, queda en
 // grilla.rechazos (el 2D lo marca). Sólo queda lo que se alcanza desde la ciudad. Los tramos se juntan en cadenas y en
 // cada esquina (un giro de 90° sin cruce) la curva es recta: un chaflán a 45°, como una pista de circuito impreso.
 let grilla=null,huella=null,eje=null,parques=0;const casas=[];
 // Las casillas que cubre una carretera de ancho an (m): las que tienen el centro a menos de an/2 de su eje.
 const conAncho=(cs,pts,an)=>{const out=[...cs],seen=new Set(cs);for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],L2=(b.x-a.x)**2+(b.z-a.z)**2||1;
  for(let cy=Math.floor((Math.min(a.z,b.z)-an)/CELL);cy<=Math.floor((Math.max(a.z,b.z)+an)/CELL);cy++)for(let cx=Math.floor((Math.min(a.x,b.x)-an)/CELL);cx<=Math.floor((Math.max(a.x,b.x)+an)/CELL);cx++){
   const x=(cx+.5)*CELL,z=(cy+.5)*CELL,t=Math.max(0,Math.min(1,((x-a.x)*(b.x-a.x)+(z-a.z)*(b.z-a.z))/L2));if(Math.hypot(x-a.x-t*(b.x-a.x),z-a.z-t*(b.z-a.z))>=an/2-1e-6)continue;
   const c=at(cx,cy);if(c&&c.zona!=='agua_honda'&&!seen.has(c)){seen.add(c);c.carretera=true;out.push(c);}}}return out;};
 if(CARRETERA.modo==='grilla'){const G=CARRETERA.grilla,Wm=W*CELL,Hm=H*CELL,tanMax=Math.tan(G.gradoMax*Math.PI/180),cg=gates.filter(g=>g.calle);
  // Sólo las calles que salen hacia la montaña dan línea; dos líneas a menos de un paso se funden (no quedan dos calles
  // pegadas): se queda la primera.
  const haciaM=g=>{const x=(g.in[0]+.5)*CELL+g.dir[0]*40,z=(g.in[1]+.5)*CELL+g.dir[1]*40;return I.mountain(Math.atan2(z-I.cz,x-I.cx))>CARRETERA.monteMin;};
  // (2026-10-15: las líneas van en el borde de las casillas, como las calles de la ciudad —de 2 casillas—, y cada una
  // con su ancho: el de la calle de la ciudad de la que sale, o el de una calle —CALLE.calle—)
  const anchoL=new Map(),anchoDe=(eje,v)=>anchoL.get(eje+v)??CALLE_M;
  for(const g of cg)anchoL.set((g.dir[1]?'x':'z')+g.eje,g.ancho*CELL);
  const lineas=eje=>{const L=eje==='x'?Wm:Hm,base=[],out=[],sep=(a,b)=>2*MITAD_MONTE+(anchoDe(eje,a)+anchoDe(eje,b))/2;// (entre dos ejes: dos medias manzanas y medio ancho de cada calle)
   for(const v of [...new Set(cg.filter(g=>(eje==='x'?g.dir[1]:g.dir[0])&&haciaM(g)).map(g=>g.eje))].sort((a,b)=>a-b))if(!base.length||v-base.at(-1)>=sep(base.at(-1),v)-1e-6)base.push(v);// (2026-10-15: a un paso entero —antes 0,6—: más cerca quedaban manzanas de 24–30 m, sin lugar para dos medias manzanas)
   // (2026-10-15: también antes de la primera y después de la última, cada paso m, a más de medio paso de las esquinas:
   // de ahí salen las calles de la circunvalación hacia el monte —ver salidas de la circunvalación—; sin ninguna, una al medio)
   if(!base.length)base.push(Math.round(L/2/CELL)*CELL);
   for(let v=base[0]-sep(base[0],-1);v>G.paso/2;v-=G.paso)base.unshift(Math.floor(v/CELL)*CELL);for(let v=base.at(-1)+sep(base.at(-1),-1);v<L-G.paso/2;v+=G.paso)base.push(Math.ceil(v/CELL)*CELL);
   for(let i=0;i<base.length;i++){out.push(base[i]);const nx=base[i+1];if(nx!=null){const k=Math.max(0,Math.floor((nx-base[i]-(sep(base[i],nx)-G.paso))/(G.paso+CELL))-1);// (cada tramo ≥ paso aun redondeado a casillas: antes, gap/(1,4·paso) dejaba tramos de 45 m)
    for(let j=1;j<=k;j++)out.push(Math.round((base[i]+(nx-base[i])*j/(k+1))/CELL)*CELL);}}
      // Afuera del ancho de la ciudad, ninguna línea pegada al muro (sería una calle al lado de la circunvalación).
   // Desde el muro, cada paso m hacia afuera.
   const v0=LADERA.primero;for(let v=-v0;v>-I.reach;v-=G.paso)out.unshift(v);for(let v=L+v0;v<L+I.reach;v+=G.paso)out.push(v);return out;};// en el centro de una casilla (la calle ocupa su casilla)
  const X=lineas('x'),Z=lineas('z');
  // Las salidas de la circunvalación (2026-10-15): del lado de la montaña, cada línea de la grilla que cae a lo largo de
  // la ciudad sale de la circunvalación —que corre por todo el muro— aunque ninguna calle de la ciudad llegue ahí: una
  // calle de CALLE.calle, en las dos casillas del muro a cada lado de la línea. Antes sólo salían las que continuaban una
  // calle de la ciudad, y un macizo frente a un lado sin calles quedaba sin manzanas.
  for(const [lado,eje,L,n] of [['N','x',X,W],['S','x',X,W],['W','z',Z,H],['E','z',Z,H]])for(const v of L){
   const k=Math.round(v/CELL);if(Math.abs(k*CELL-v)>1e-6||k-1<=C0||k>=n-1-C0)continue;
   if(cg.some(g=>g.lado===lado&&Math.abs(g.eje-v)<1.5*CELL))continue;
   const dir={W:[-1,0],E:[1,0],N:[0,-1],S:[0,1]}[lado],cellsW=[],ok=[];
   for(const t of [k-1,k]){const [gx,gy,ix,iy,ox,oy]=lado==='W'?[0,t,1,t,-1,t]:lado==='E'?[W-1,t,W-2,t,W,t]:lado==='N'?[t,0,t,1,t,-1]:[t,H-1,t,H-2,t,H];cellsW.push([gx,gy]);ok.push(via(ix,iy)&&walk(at(ox,oy)));}
   if(!ok.every(Boolean))continue;const [gx,gy]=cellsW[0];
   const g={x:gx,y:gy,in:lado==='W'?[1,k-1]:lado==='E'?[W-2,k-1]:lado==='N'?[k-1,1]:[k-1,H-2],out:lado==='W'?[-1,k-1]:lado==='E'?[W,k-1]:lado==='N'?[k-1,-1]:[k-1,H],calle:true,dir,ancho:CALLE.calle.casillas,eje:v,cells:cellsW,lado,anillo:true};
   const px=lado==='W'?0:lado==='E'?Wm:v,pz=lado==='N'?0:lado==='S'?Hm:v;if(I.mountain(Math.atan2(pz+dir[1]*40-I.cz,px+dir[0]*40-I.cx))<=CARRETERA.monteMin)continue;
   gates.push(g);cg.push(g);}
  const suelo=(x,z)=>{const zz=I.zona(x,z);return zz!=='agua'&&zz!=='agua_honda'&&zz!=='vacio'&&zz!=='playa'&&zz!=='ciudad'&&I.beyond(x,z)<-6;};
  const enMonte=(x,z)=>I.mountain(Math.atan2(z-I.cz,x-I.cx))>CARRETERA.monteMin;
  // Los nodos: los cruces de la grilla afuera de la ciudad (a más de margen m del muro), en tierra y del lado de la montaña.
  const nodes=new Map(),nk=(i,j)=>i+','+j;
  // (sólo en la ladera urbanizable: hasta el último anillo, LADERA.fin; más arriba la montaña es natural y pasa del 30 %)
  X.forEach((x,i)=>Z.forEach((z,j)=>{if(I.outside(x,z)<G.margen||I.chebyshev(x,z)>LADERA.fin||!suelo(x,z)||!enMonte(x,z))return;
   // (cada cruce, a la altura de diseño de la ladera —I.ladera—; donde el terreno se aparta más de lo que se corta, no hay cruce)
   const hd=I.ladera(x,z);if(Math.abs(I.landH(x,z)-hd)>G.corte)return;nodes.set(nk(i,j),{id:nk(i,j),x,z,h:hd,adj:[]});}));
  // Un tramo: pendiente y apartamiento del terreno.
  // (la pendiente, en lo que sube: sin el tramo plano de cada cruce —medio ancho de su calle más ancha en cada punta;
  // en la entrada desde el muro, ninguno—)
  const rechazos=[],tramo=(a,b)=>{const L=Math.hypot(b.x-a.x,b.z-a.z),dh=Math.abs(b.h-a.h);const pl=n=>n.gate?0:Math.max(anchoDe('x',n.x),anchoDe('z',n.z))/2;if(dh/Math.max(1,L-pl(a)-pl(b))>tanMax)return 'pendiente';
   // (ningún tramo cruza la ciudad: antes se salteaban esos puntos y un tramo unía el monte de arriba con el de abajo
   // por encima de la ciudad)
   for(let t=3;t<L;t+=3){const x=a.x+(b.x-a.x)*t/L,z=a.z+(b.z-a.z)*t/L;if(I.outside(x,z)<0)return 'suelo';if(!suelo(x,z))return 'suelo';if(Math.abs(I.landH(x,z)-(a.h+(b.h-a.h)*t/L))>G.corte)return 'corte';}return null;};
  const link=(a,b)=>{const why=tramo(a,b);if(why){if(why!=='suelo')rechazos.push({a:[a.x,a.z],b:[b.x,b.z],porque:why,grados:+(Math.atan2(Math.abs(b.h-a.h),Math.hypot(b.x-a.x,b.z-a.z))*180/Math.PI).toFixed(1)});return;}a.adj.push(b);b.adj.push(a);};
  // Las calles que cruzan la ladera van a nivel: son los anillos, curvas de nivel de la ladera diseñada. Los tramos a
  // nivel seguidos de una misma línea forman un anillo: una sola altura, mientras el terreno a lo largo no se aparte más
  // de corte m de ella; donde se aparta, ese tramo no se hace (rechazo 'nivel'). Los tramos que suben la ladera llevan la
  // pendiente entre las alturas de sus cruces (LADERA.pendiente).
  // (2026-10-15: en la ladera diseñada, un tramo es curva de nivel si sus dos cruces tienen la misma altura de diseño —antes
  // se miraba hacia dónde caía el terreno en su punto medio, y en un valle un tramo que sube pasaba por curva de nivel y
  // subía un anillo entero de nivel)
  const transversal=(a,b)=>Math.abs(I.ladera(a.x,a.z)-I.ladera(b.x,b.z))<.01;
  const muestras=(a,b)=>{const L=Math.hypot(b.x-a.x,b.z-a.z),out=[a.h,b.h];for(let t=3;t<L;t+=3){const x=a.x+(b.x-a.x)*t/L,z=a.z+(b.z-a.z)*t/L;if(I.outside(x,z)>=0)out.push(I.landH(x,z));}return out;};
  const okSuelo=(a,b)=>{const L=Math.hypot(b.x-a.x,b.z-a.z);for(let t=3;t<L;t+=3){const x=a.x+(b.x-a.x)*t/L,z=a.z+(b.z-a.z)*t/L;if(I.outside(x,z)<0||!suelo(x,z))return false;}return true;};
  const nivel=new Set(),ek0=(a,b)=>a.id<b.id?a.id+'|'+b.id:b.id+'|'+a.id;
  const linea=[];X.forEach((_,i)=>linea.push(Z.map((_,j)=>nodes.get(nk(i,j))||null)));Z.forEach((_,j)=>linea.push(X.map((_,i)=>nodes.get(nk(i,j))||null)));
  for(const L of linea){let run=null;
   const cierra=()=>{if(!run)return;const lv=run.fijo??(run.lo+run.hi)/2;for(const n of run.nodos)if(n.lv==null)n.lv=lv;for(const [a,b] of run.tramos){nivel.add(ek0(a,b));a.adj.push(b);b.adj.push(a);}run=null;};
   for(let k=0;k+1<L.length;k++){const a=L[k],b=L[k+1];if(!a||!b||!transversal(a,b)||!okSuelo(a,b)){cierra();continue;}
    // (el nivel de un anillo es el de su primer cruce —la altura de diseño de la ladera—, no el promedio de todo el tramo:
    // un anillo que llegaba al borde del macizo subía entero hasta 1,3 m; 2026-10-15)
    if(!run)run={fijo:a.lv??a.h,lo:a.h,hi:a.h,nodos:[a],tramos:[]};
    const ms=muestras(a,b),lo=Math.min(run.lo,...ms),hi=Math.max(run.hi,...ms);let fijo=run.fijo;if(fijo==null&&b.lv!=null)fijo=b.lv;
    const ok=fijo!=null?(b.lv==null||Math.abs(b.lv-fijo)<.01)&&lo>=fijo-G.corte&&hi<=fijo+G.corte:hi-lo<=2*G.corte;
    if(!ok){rechazos.push({a:[a.x,a.z],b:[b.x,b.z],porque:'nivel'});cierra();continue;}
    Object.assign(run,{fijo,lo,hi});run.nodos.push(b);run.tramos.push([a,b]);}
   cierra();}
  for(const n of nodes.values()){if(n.lv==null)n.lv=n.h;n.h=n.lv;}
  // Los que suben: entre cruces vecinos, lo que no quedó a nivel.
  for(const n of nodes.values()){const [i,j]=n.id.split(',').map(Number);for(const [di,dj] of [[1,0],[0,1]]){const m=nodes.get(nk(i+di,j+dj));if(m&&!nivel.has(ek0(n,m))&&!transversal(n,m))link(n,m);}}
  // Las entradas: cada calle que llega al muro del lado de la montaña se une al primer cruce hacia afuera.
  const starts=[];for(const g of cg){const vert=!!g.dir[1],v=g.eje,i=vert?X.indexOf(v):Z.indexOf(v);if(i<0)continue;
   const s={id:'g'+g.x+','+g.y,x:vert?v:g.dir[0]<0?0:Wm,z:vert?(g.dir[1]<0?0:Hm):v,h:.02,adj:[],gate:g};
   let first=null;if(vert){const js=Z.map((z,j)=>j).filter(j=>g.dir[1]<0?Z[j]<0:Z[j]>Hm);const j=g.dir[1]<0?js.at(-1):js[0];first=j!=null&&nodes.get(nk(i,j));}
   else{const is=X.map((x,k)=>k).filter(k=>g.dir[0]<0?X[k]<0:X[k]>Wm);const k=g.dir[0]<0?is.at(-1):is[0];first=k!=null&&nodes.get(nk(k,i));}
   if(!first)continue;const n0=s.adj.length;link(s,first);if(s.adj.length>n0)starts.push(s);}
  // (la grilla antes de quedarse con las manzanas completas: todos los cruces y tramos, para el plano 2D)
  const bruto={nodos:[...nodes.values(),...starts].map(n=>({x:n.x,z:n.z,id:n.id})),tramos:[...nodes.values(),...starts].flatMap(n=>n.adj.map(m=>[n.x,n.z,m.x,m.z]))};
  // Sólo lo que se alcanza desde la ciudad.
  // Sólo las calles que cierran manzanas: una manzana está completa con calle en sus cuatro lados (o, pegada a la ciudad,
  // en sus tres lados de afuera, con las dos entradas desde el muro). Las calles que no son lado de ninguna manzana
  // completa se descartan, y lo que queda sin llegar a la ciudad también; se repite hasta que no cambia nada.
  const pk=(a,b)=>a.id<b.id?a.id+'|'+b.id:b.id+'|'+a.id,jT0=Z.findLastIndex(z=>z<0),jB0=Z.findIndex(z=>z>Hm),iL0=X.findLastIndex(x=>x<0),iR0=X.findIndex(x=>x>Wm);
  const entrada=new Map();for(const s0 of starts){const g=s0.gate;entrada.set(g.dir.join(',')+'@'+(g.dir[1]?s0.x:s0.z),s0);}
  const N0=(i,j)=>nodes.get(nk(i,j));
  const murales=()=>{const out=[];
   for(const [lado,eje,fija] of [['0,-1','x',jT0],['0,1','x',jB0],['-1,0','z',iL0],['1,0','z',iR0]]){if(fija<0)continue;const L=eje==='x'?X:Z;
    const es=L.map((v,k)=>[k,entrada.get(lado+'@'+v)]).filter(([,e])=>e);
    for(let k=0;k+1<es.length;k++){const [ia,A]=es[k],[ib,B]=es[k+1],nd=t=>eje==='x'?N0(t,fija):N0(fija,t),lados=[[A,nd(ia)],[B,nd(ib)]];for(let t=ia;t<ib;t++)lados.push([nd(t),nd(t+1)]);
     out.push({lado,ia,ib,A,B,a:nd(ia),b:nd(ib),lados});}}return out;};
  let vivo;
  for(let vuelta=0;vuelta<20;vuelta++){
   vivo=new Set();const q=[...starts];for(const s of q)vivo.add(s);for(let k=0;k<q.length;k++)for(const m of q[k].adj)if(!vivo.has(m)){vivo.add(m);q.push(m);}
   const hay=(a,b)=>a&&b&&vivo.has(a)&&vivo.has(b)&&a.adj.includes(b),lados=[],N=(i,j)=>nodes.get(nk(i,j));
   for(let i=0;i+1<X.length;i++)for(let j=0;j+1<Z.length;j++)lados.push([[N(i,j),N(i+1,j)],[N(i,j+1),N(i+1,j+1)],[N(i,j),N(i,j+1)],[N(i+1,j),N(i+1,j+1)]]);
   // Pegadas a la ciudad: de una entrada a la siguiente del mismo lado (puede haber líneas de la grilla en el medio que
   // no llegan al muro): las dos entradas y la calle de afuera entera entre ellas.
   for(const b of murales())lados.push(b.lados);
   const keep=new Set();for(const L of lados)if(L.every(([a,b])=>hay(a,b)))for(const [a,b] of L)keep.add(pk(a,b));
   // (2026-10-15: y la entrada desde el muro hasta el primer cruce, si ese cruce es esquina de una manzana que queda —con
   // las calles de 12 m la primera línea queda a 42 m del muro, y esa entrada no es lado de ninguna manzana: se podaba y
   // el monte entero quedaba sin llegar a la ciudad—)
   const enKeep=new Set([...keep].flatMap(k=>k.split('|')));for(const s0 of starts)for(const m of s0.adj)if(enKeep.has(m.id))keep.add(pk(s0,m));
   let quitadas=0;for(const n of [...nodes.values(),...starts]){const antes=n.adj.length;n.adj=n.adj.filter(m=>keep.has(pk(n,m)));quitadas+=antes-n.adj.length;}
   if(!quitadas)break;}
  // Cadenas: de un nodo que no es de paso (cruce, punta o entrada) al siguiente.
  const deg=n=>n.adj.filter(m=>vivo.has(m)).length,recto=n=>{const [a,b]=n.adj.filter(m=>vivo.has(m));return Math.abs((a.x-n.x)*(b.z-n.z)-(a.z-n.z)*(b.x-n.x))<1e-6;},paso=n=>!n.gate&&deg(n)===2&&(G.chaflan>0||recto(n)),usados=new Set(),ek=(a,b)=>a.id<b.id?a.id+'|'+b.id:b.id+'|'+a.id,cadenas=[];
  const andar=(a,b)=>{const c=[a,b];usados.add(ek(a,b));let p=a,n=b;while(paso(n)){const m=n.adj.find(m=>vivo.has(m)&&m!==p&&!usados.has(ek(n,m)));if(!m)break;usados.add(ek(n,m));c.push(m);p=n;n=m;}return c;};
  for(const n of [...starts,...[...vivo].filter(n=>!paso(n)&&!n.gate)])for(const m of n.adj)if(vivo.has(m)&&!usados.has(ek(n,m)))cadenas.push(andar(n,m));
  for(const n of vivo)for(const m of n.adj)if(vivo.has(m)&&!usados.has(ek(n,m)))cadenas.push(andar(n,m)); // anillos sueltos
  // El chaflán: en cada giro, la esquina se corta a 45° (G.chaflan m hacia cada lado, sin pasar la mitad del tramo).
  for(const c of cadenas){const pts=[{x:c[0].x,z:c[0].z,h:c[0].h}];
   for(let i=1;i<c.length;i++){const a=c[i-1],b=c[i],d=c[i+1];
    if(d&&(b.x-a.x)*(d.x-b.x)+(b.z-a.z)*(d.z-b.z)<1e-6){const L1=Math.hypot(b.x-a.x,b.z-a.z),L2=Math.hypot(d.x-b.x,d.z-b.z),k=Math.min(G.chaflan,L1/2,L2/2);
     pts.push({x:b.x+(a.x-b.x)*k/L1,z:b.z+(a.z-b.z)*k/L1,h:b.h+(a.h-b.h)*k/L1},{x:b.x+(d.x-b.x)*k/L2,z:b.z+(d.z-b.z)*k/L2,h:b.h+(d.h-b.h)*k/L2});}
    else pts.push({x:b.x,z:b.z,h:b.h});}
   for(const p of pts){p.izq=0;p.der=0;}
   // extremos: el cruce de cada punta (el 3D arma ahí el cruce como en la ciudad); null en la entrada desde el muro.
   const g=c[0].gate||c.at(-1).gate,rev=c.at(-1).gate&&!c[0].gate;if(rev)pts.reverse();const ends=[c[0],c.at(-1)].map(n=>n.gate?null:{id:n.id,x:n.x,z:n.z,h:n.h});if(rev)ends.reverse();
   const an=Math.max(...c.slice(1).map((n,k)=>{const p=c[k];return Math.abs(n.x-p.x)<1e-6?anchoDe('x',n.x):anchoDe('z',n.z);}));
   carreteras.push(Object.assign(conAncho(aCasillas(pts),pts,an).map(q=>[q.x,q.y]),{tipo:'grilla',ancho:an,puntos:pts,extremos:ends,...(g?{desde:[g.x,g.y]}:{}),cima:Math.max(...pts.map(p=>p.h)),llega:false}));}
  // (2026-10-16, medido sin pantalla —validar-huecos—: el 3D deja cada cruce plano hasta su borde y el 2D no lo sabía:
  // las calles subían más de lo que decía el plano —16,7 % en vez de 12,5— y el asfalto quedaba hasta 1 m más abajo que
  // el 2D. Ahora el plano lleva el tramo plano: en cada punta que es un cruce, un punto a medio ancho del cruce —la calle
  // más ancha que llega— a la altura del cruce; la pendiente se mide en lo que sube)
  {const anchoNodo=new Map();for(const r of carreteras)if(r.tipo==='grilla')for(const e of r.extremos||[])if(e)anchoNodo.set(e.id,Math.max(anchoNodo.get(e.id)||0,r.ancho));
   for(const r of carreteras){if(r.tipo!=='grilla'||!r.puntos||r.puntos.length<2)continue;const P=r.puntos;
    for(const [k,e] of [[0,r.extremos?.[0]],[1,r.extremos?.[1]]]){if(!e)continue;const w=anchoNodo.get(e.id)/2,a=k?P.at(-1):P[0],b=k?P.at(-2):P[1],L=Math.hypot(b.x-a.x,b.z-a.z);if(L<=w+.5)continue;
     const q={x:a.x+(b.x-a.x)*w/L,z:a.z+(b.z-a.z)*w/L,h:a.h,izq:0,der:0,plano:true};if(k)P.splice(P.length-1,0,q);else P.splice(1,0,q);}
    r.cima=Math.max(...P.map(p=>p.h));}}
  // Los lotes (sin casas todavía): cada manzana (entre dos líneas y dos líneas, con sus cuatro esquinas en la grilla) se parte en dos mitades de través a la pendiente, cada una un escalón plano (c.terraza, c.lote): una
  // para casas arriba y otra para casas abajo. Si una mitad pediría mover más de rellenoMax m, esa mitad no se hace. El
  // 3D las dibuja como las terrazas (muro de contención entre niveles) y no les pone árboles.
  const hecho=new Set();for(const n of vivo)for(const m of n.adj)if(vivo.has(m))hecho.add(n.id+'|'+m.id);
  const tiene=(a,b)=>a&&b&&(hecho.has(a.id+'|'+b.id)||hecho.has(b.id+'|'+a.id));let manzanas=0;
  // Una manzana: esquinas n00 (x0,z0), n10 (x1,z0), n01 (x0,z1), n11 (x1,z1); m: cuánto se aparta del borde (3 m en una
  // calle, 0 contra el muro de la ciudad) en cada lado [x0, x1, z0, z1].
  const mitadesR=[];
  const manzana=(n00,n10,n01,n11,x0,x1,z0,z1,m,key,libre=false)=>{
   if(!n00||!n10||!n01||!n11||![n00,n10,n01,n11].every(n=>vivo.has(n)))return;
   // completa: calle en los cuatro lados (pegada a la ciudad, el lado del muro no lleva calle)
   const lados=[tiene(n00,n10),tiene(n01,n11),tiene(n00,n01),tiene(n10,n11)].filter(Boolean).length;if(!libre&&lados<4)return;// (las pegadas a la ciudad ya vienen comprobadas)
   const gx=(n10.h+n11.h-n00.h-n01.h)/2,gz=(n01.h+n11.h-n00.h-n10.h)/2,porZ=Math.abs(gz)>=Math.abs(gx);
   // Las dos mitades: en z (norte y sur) o en x (oeste y este). Cada una, al nivel de la calle a la que da (la de abajo y
   // la de arriba): el escalón queda entre las dos mitades.
   // (cada mitad a la altura de la calle a la que da: el escalón —TERRAZA.escalon, LADERA.muro— queda entre las dos.
   // 2026-10-16: se probó dejarlas a TERRAZA.acceso de su calle hacia la otra y la de arriba quedaba hundida, «como un hueco»)
   const s1=porZ?(n00.h+n10.h)/2:(n00.h+n01.h)/2,s2=porZ?(n01.h+n11.h)/2:(n10.h+n11.h)/2,lv1=s1,lv2=s2;
   // (el corte, en el medio de lo edificable —sin las calles—: contra el muro no hay calle, y el medio de la manzana dejaba
   // una mitad de 12 m y otra de 24)
   const mz0=(z0+m[2]+z1-m[3])/2,mx0=(x0+m[0]+x1-m[1])/2;
   const mitades=porZ?[{lv:lv1,calle:s1,front:'N',dentro:(x,z)=>z<mz0},{lv:lv2,calle:s2,front:'S',dentro:(x,z)=>z>=mz0}]:[{lv:lv1,calle:s1,front:'W',dentro:(x,z)=>x<mx0},{lv:lv2,calle:s2,front:'E',dentro:(x,z)=>x>=mx0}];
   const cs=[];for(let cy=Math.floor(z0/CELL)-1;cy<=Math.floor(z1/CELL)+1;cy++)for(let cx=Math.floor(x0/CELL)-1;cx<=Math.floor(x1/CELL)+1;cx++){const x=(cx+.5)*CELL,z=(cy+.5)*CELL;
    if(x<=x0+m[0]||x>=x1-m[1]||z<=z0+m[2]||z>=z1-m[3])continue;const c=at(cx,cy);if(c&&!c.carretera&&c.zona!=='agua'&&c.zona!=='agua_honda'&&c.zona!=='vacio'&&c.zona!=='ciudad')cs.push(c);}
   // (2026-10-15: en una manzana pegada a la ciudad, la mitad que mira al muro no tiene calle —el muro sólo se cruza por
   // las salidas—: es borde verde, una alameda a lo largo del muro; antes llevaba casas de cara al muro, sin entrada)
   const muroLado=libre&&m.includes(0)?['W','E','N','S'][m.indexOf(0)]:null;
   let alguna=false;for(const M of mitades){const mine=cs.filter(c=>M.dentro((c.x+.5)*CELL,(c.y+.5)*CELL));
    if(M.front===muroLado){for(const c of mine)c.borde=true;continue;}if(!mine.length||mine.some(c=>Math.abs(I.landH((c.x+.5)*CELL,(c.y+.5)*CELL)-M.lv)>G.rellenoMax))continue;
    for(const c of mine){c.terraza=+M.lv.toFixed(2);c.lote=true;c.manzana=key;c.frente=M.front;c.nivelCalle=+M.calle.toFixed(2);}alguna=true;mitadesR.push({key,lv:+M.lv.toFixed(2),cells:mine,front:M.front});}if(alguna)manzanas++;};
  // (m: medio ancho de la calle de cada lado; contra el muro de la ciudad, 0)
  const mx=v=>anchoDe('x',v)/2,mz=v=>anchoDe('z',v)/2;
  for(let i=0;i+1<X.length;i++)for(let j=0;j+1<Z.length;j++)manzana(nodes.get(nk(i,j)),nodes.get(nk(i+1,j)),nodes.get(nk(i,j+1)),nodes.get(nk(i+1,j+1)),X[i],X[i+1],Z[j],Z[j+1],[mx(X[i]),mx(X[i+1]),mz(Z[j]),mz(Z[j+1])],nk(i,j));
  // Las manzanas pegadas a la ciudad: entre el muro y la primera línea de afuera, de una calle que sale a la siguiente.
  // Sus esquinas del lado de la ciudad son las entradas desde el muro (al nivel de la ciudad).
  // Del lado de la ciudad, la esquina es la entrada desde el muro si la hay y, si no (una línea que no llega al muro),
  // el muro mismo, al nivel de la ciudad. Basta con que la calle de afuera (entre los dos cruces) esté hecha.
  const deLado=new Map();for(const s0 of starts){const g=s0.gate;deLado.set(g.dir.join(',')+'@'+(g.dir[1]?s0.x:s0.z),s0);}
  const muro=(lado,v,x,z)=>deLado.get(lado+'@'+v)||null;// sólo manzanas completas: la esquina del muro es una entrada
  // Donde la esquina del muro no tiene calle, la franja de esa línea (sin calle hasta el muro) es parte de la manzana.
  const mg=(n,base)=>n?.virtual?-.1:base;
  const jT=Z.findLastIndex(z=>z<0),jB=Z.findIndex(z=>z>Hm),iL=X.findLastIndex(x=>x<0),iR=X.findIndex(x=>x>Wm);
  for(const M of murales()){const {lado,ia,ib,A,B,a,b}=M;if(![[A,a],[B,b]].every(([u,w])=>tiene(u,w))||!M.lados.every(([u,w])=>tiene(u,w)))continue;
   if(lado==='0,-1')manzana(a,b,A,B,X[ia],X[ib],Z[jT],0,[mx(X[ia]),mx(X[ib]),mz(Z[jT]),0],'mN'+ia,true);
   else if(lado==='0,1')manzana(A,B,a,b,X[ia],X[ib],Hm,Z[jB],[mx(X[ia]),mx(X[ib]),0,mz(Z[jB])],'mS'+ia,true);
   else if(lado==='-1,0')manzana(a,A,b,B,X[iL],0,Z[ia],Z[ib],[mx(X[iL]),0,mz(Z[ia]),mz(Z[ib])],'mW'+ia,true);
   else manzana(A,a,B,b,Wm,X[iR],Z[ia],Z[ib],[0,mx(X[iR]),mz(Z[ia]),mz(Z[ib])],'mE'+ia,true);}
  // La huella de la grilla (calles y lotes): el rebaje de la montaña queda sólo ahí y alrededor (mascaraRebaje); el resto
  // de la montaña vuelve a su forma natural, sin la franja rebajada ni su barranco.
  // Los edificios residenciales (ISLA_GEN.residencial): uno por mitad de manzana, de frente a su calle (la del nivel de la
  // mitad), dos casillas de fondo y una casilla libre a cada costado y atrás (el parque chico alrededor). 3 a 5 pisos, el
  // tipo 'residencial' (departamentos arriba y vestíbulo abajo), al nivel de la mitad (L.nivel). Lo demás de la mitad es
  // parque (c.parque).
  // (2026-10-15, la densidad baja de la ciudad al monte: en la primera fila —las medias manzanas entre el muro y el
  // primer anillo, LADERA.primero— edificios residenciales; más arriba, casas. Su alto: el perfil «bajo» de las manzanas
  // de la ciudad —ENCIERRO.perfiles[0] del tope del encierro de la calle de 12 m—, 2 o 3 pisos: por debajo del borde de la
  // ciudad y por encima de las casas.)
  const fila0=M=>{const cx=M.cells.reduce((a,c)=>a+c.x+.5,0)/M.cells.length*CELL,cz=M.cells.reduce((a,c)=>a+c.y+.5,0)/M.cells.length*CELL;return I.chebyshev(cx,cz)<LADERA.primero;};
  const pisosMax=Math.floor(CALLE_M*ENCIERRO.max/ALTURA.piso+1e-9);
  if(ISLA_GEN.residencial)for(const M of mitadesR){if(!fila0(M))continue;const xs=M.cells.map(c=>c.x),ys=M.cells.map(c=>c.y),cx0=Math.min(...xs),cx1=Math.max(...xs),cy0=Math.min(...ys),cy1=Math.max(...ys);
   const vert=M.front==='N'||M.front==='S',ancho=(vert?cx1-cx0:cy1-cy0)+1,fondo=(vert?cy1-cy0:cx1-cx0)+1;if(ancho<4||fondo<2)continue;
   const a0=(vert?cx0:cy0)+1,a1=(vert?cx1:cy1)-1,f0=M.front==='N'?cy0:M.front==='S'?cy1-1:M.front==='W'?cx0:cx1-1,f1=f0+1;
   // (2026-10-15: edificios de 3 casillas de frente —18 m, como los lotes de la ciudad— con una casilla de patio entre uno
   // y otro; si sobran 2 casillas, uno de 2. Antes, uno solo de punta a punta de la mitad: hasta 60 m de frente con un
   // núcleo, salas de 12 × 4,5 y cuartos a más de 45 m de la escalera)
   const set=new Set(M.cells.map(c=>c.x+','+c.y)),n=a1-a0+1,anchos=[];let k=Math.floor((n+1)/4),resto=n-(4*k-1);for(let i=0;i<k;i++)anchos.push(3);if(resto>=3){anchos.push(2);resto-=3;}
   let t=a0+Math.floor(Math.max(0,resto)/2);
   for(const wa of anchos){const b0=t,b1=t+wa-1;t+=wa+1;
    const x0=vert?b0:f0,x1=vert?b1:f1,y0=vert?f0:b0,y1=vert?f1:b1,w=x1-x0+1,h=y1-y0+1;
    let ok=true;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(!set.has(x+','+y))ok=false;if(!ok)continue;
    const sides={N:'patio',S:'patio',W:'patio',E:'patio'};sides[M.front]='calle';const r2=rng(mix(seed,x0,y0,991)),T=TYPES.residencial;
    const id=lots.length+isl.length,L={id,block:-1-id,x0,y0,x1,y1,w,h,area:w*h,shape:'rect',type:'residencial',front:M.front,sides,zona:'montaña',kind:'residencial',isla:true,pueblo:null,
     wings:[{x0,y0,x1,y1,w,h,front:M.front,sides,role:'main'}],floors:Math.max(2,Math.min(pisosMax,Math.round(pisosMax*ENCIERRO.perfiles[0])+(r2()<.5?1:0))),name:`Residencias ${nombre()}`,nivel:M.lv,manzana:M.key};M.residencial=true;
    isl.push(L);for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const c=at(x,y);if(c)c.edificio=id;}}
   for(const c of M.cells)if(c.edificio==null)c.parque=true;}
  // Las casas (ISLA_GEN.casasMonte): en cada mitad de manzana, de 1 a 4 casas a lo largo de su calle (la del nivel de la
  // mitad), con el frente a 2,5 m del borde y 3 m entre una y otra; sin tocar la primera y la última casilla de los
  // costados (ahí van las rampas). El resto de la mitad es jardín. Cada casa: modelo, centro (x, z), giro, nivel, medidas.
  // ---- Los pasajes peatonales (2026-10-15, la circulación): en cada manzana del monte con sus dos mitades, en el medio de
  // su largo, un pasaje de PASAJE m que la cruza de calle a calle, con una escalera que sube el muro de contención a la
  // pendiente de la escalinata (ESCALINATA.pendiente). Sin él, dos casas espalda con espalda a 30 m quedaban a 120 m
  // caminando (rodeo de 4; el tope, CIRCULACION.peaton.rodeo, es 2). Las casas se reparten a los dos lados.
  const PASAJE=3,pasajes=[],pasajeDe=new Map();
  {const porM=new Map();for(const M of mitadesR)(porM.get(M.key)||porM.set(M.key,[]).get(M.key)).push(M);
   for(const [key,Ms] of porM){if(Ms.length!==2)continue;const [A,B]=Ms,vert=A.front==='N'||A.front==='S';if(vert!==(B.front==='N'||B.front==='S'))continue;
    const cs=[...A.cells,...B.cells],al=cs.map(c=>vert?c.x:c.y),de=cs.map(c=>vert?c.y:c.x),u0=Math.min(...al)*CELL,u1=(Math.max(...al)+1)*CELL;
    const lo=A.front==='N'||A.front==='W'?A:B,hi=lo===A?B:A,muro=(Math.max(...lo.cells.map(c=>vert?c.y:c.x))+1)*CELL;
    // (uno cada LADERA.paso m como mucho, repartidos: una manzana larga lleva dos —con uno solo en el medio, las casas de
    // las puntas quedaban a 2,5 veces la recta de sus vecinas de atrás—)
    const n=Math.max(1,Math.ceil((u1-u0)/LADERA.paso)),lista=[];
    for(let i=0;i<n;i++){const pc=u0+(u1-u0)*(i+.5)/n;const P0={manzana:key,vert,u0:pc-PASAJE/2,u1:pc+PASAJE/2,d0:Math.min(...de)*CELL,d1:(Math.max(...de)+1)*CELL,muro,hA:lo.lv,hB:hi.lv,largo:Math.abs(hi.lv-lo.lv)/ESCALINATA.pendiente};pasajes.push(P0);lista.push(P0);}
    pasajeDe.set(key,lista);}}
  if(ISLA_GEN.casasMonte)for(const M of mitadesR){if(M.residencial)continue;const xs=M.cells.map(c=>c.x),ys=M.cells.map(c=>c.y),cx0=Math.min(...xs),cx1=Math.max(...xs),cy0=Math.min(...ys),cy1=Math.max(...ys);
   const vert=M.front==='N'||M.front==='S',a0=((vert?cx0:cy0)+1)*CELL,a1=(vert?cx1:cy1)*CELL,fondo=((vert?cy1-cy0:cx1-cx0)+1)*CELL;if(a1-a0<9||fondo<8)continue;
   const r3=rng(mix(seed,cx0,cy0,7717)),gap=3;
   const borde=M.front==='N'?cy0*CELL:M.front==='S'?(cy1+1)*CELL:M.front==='W'?cx0*CELL:(cx1+1)*CELL,hacia=M.front==='N'||M.front==='W'?1:-1,ry={N:Math.PI,S:0,W:-Math.PI/2,E:Math.PI/2}[M.front];
   // Casas armadas: para cada lugar, unas casas al azar y la primera que quepa.
   // (2026-11-22, Miguel: «para las casas, pásalas a dúplex… arquitectura moderna»: todas del estilo moderno —CASA_MODERNA—)
   // (2026-10-12: desde la familia —hogar.js—: se sortea quién vive ahí y su casa sale de sus cuartos; el estilo, al azar)
   const familia=()=>{let t=r3()*Object.values(HOGAR_PESO).reduce((a,b)=>a+b,0);for(const [k,p] of Object.entries(HOGAR_PESO)){t-=p;if(t<0)return k;}return 'familia';};
   // los tramos donde van casas: toda la mitad, o los dos lados del pasaje
   const pjs=pasajeDe.get(M.key)||[],tramos=[];let ini=a0;for(const pj of pjs){tramos.push([ini,pj.u0-gap/2]);ini=pj.u1+gap/2;}tramos.push([ini,a1]);
   // (de fondo: el retiro de 2,5 m al frente y, atrás, media separación —la casa de la otra mitad, espalda con espalda,
   // deja la otra mitad—; con «fondo − 3», dos casas de 14,25 m quedaban a 2,5 m: validar-mundo, 2026-10-17)
   const fondoMax=fondo-2.5-gap/2;
   for(const [s0,s1] of tramos){if(s1-s0<7)continue;const elegidas=[];let libre=s1-s0;
    {for(let k=0;k<4;k++){let c=null;for(let t=0;t<10&&!c;t++){const sp=randomHouse(r3,{...CASA_MODERNA,hogar:planHogar(familia(),{variant:Math.floor(r3()*4)}),garaje:'no'}),pl=planHouse(sp);if(pl.w<=libre-(elegidas.length?3:0)&&pl.d<=fondoMax)c={spec:pl.spec,w:pl.w,d:pl.d};}
      if(!c)break;elegidas.push(c);libre-=c.w+(elegidas.length>1?3:0);if(r3()<.15)break;}}
    if(!elegidas.length)continue;const total=elegidas.reduce((a,c)=>a+c.w,0)+gap*(elegidas.length-1);let u=s0+(s1-s0-total)/2;
    for(const c of elegidas){const along=u+c.w/2,depth=borde+hacia*(2.5+c.d/2);casas.push(c.spec?{spec:c.spec,x:vert?along:depth,z:vert?depth:along,ry,nivel:M.lv,w:c.w,d:c.d,manzana:M.key,frente:M.front}:{modelo:c.m,interior:c.interior,paleta:(c.paletas||CASAS_PALETAS)[Math.floor(r3()*(c.paletas||CASAS_PALETAS).length)],pisos:c.pisos,x:vert?along:depth,z:vert?depth:along,ry,nivel:M.lv,w:c.w,d:c.d,manzana:M.key,frente:M.front});u+=c.w+gap;}}}
  // ---- El eje que sube (2026-10-15) ----
  // De las calles que salen de la ciudad hacia el monte, la que sube más anillos de la ladera (a igualdad, una avenida, y
  // la más centrada en su lado del muro) es el eje: sigue más arriba de la ladera urbanizada como escalinata
  // (ESCALINATA), por la montaña natural, mientras el monte no pase de su pendiente, y termina en un mirador (una plaza de
  // ESCALINATA.mirador casillas por lado, a nivel). Una sola por ciudad: la calle que une la ciudad con lo más alto.
  {const cand=[];
   for(const s0 of starts){if(!vivo.has(s0))continue;const g=s0.gate,vert=!!g.dir[1],[dx,dz]=g.dir;const camino=[s0];let n=s0,m;
    while((m=n.adj.find(q=>vivo.has(q)&&!camino.includes(q)&&(vert?Math.abs(q.x-n.x)<1e-6&&(q.z-n.z)*dz>0:Math.abs(q.z-n.z)<1e-6&&(q.x-n.x)*dx>0)))){camino.push(m);n=m;}
    const lado=vert?Wm:Hm,centro=Math.abs((vert?s0.x:s0.z)-lado/2);cand.push({g,camino,anillos:camino.length-1,centro});}
   cand.sort((a,b)=>b.anillos-a.anillos||b.g.ancho-a.g.ancho||a.centro-b.centro);
   // (de las que suben más anillos, la que más sube después por la escalinata: en algunas, pasando la ladera, el monte
   // baja —un valle— o se empina de golpe, y la escalinata no arranca)
   const subida=c0=>{const top=c0.camino.at(-1),[dx,dz]=c0.g.dir,pts=[{x:top.x,z:top.z,h:top.h}];
    for(let t=CELL;t<I.reach;t+=CELL){const x=top.x+dx*t,z=top.z+dz*t;if(I.beyond(x,z)>-(ESCALINATA.mirador+1)*CELL||!suelo(x,z))break;const h=I.landH(x,z),p=pts.at(-1),sl=(h-p.h)/CELL;if(sl>ESCALINATA.pendiente+1e-6||sl<0)break;pts.push({x,z,h});}
    // el mirador: centrado en la punta, las casillas libres; si no hay lugar, la escalinata retrocede
    let mir=null,cs=[];while(pts.length>=3&&!mir){const e=pts.at(-1),cx0=Math.floor(e.x/CELL),cy0=Math.floor(e.z/CELL),k=ESCALINATA.mirador,o=Math.floor(k/2);cs=[];
     for(let y=cy0-o;y<cy0-o+k;y++)for(let x=cx0-o;x<cx0-o+k;x++){const c=at(x,y);if(c&&!c.lote&&!c.carretera&&suelo((x+.5)*CELL,(y+.5)*CELL))cs.push(c);}
     // (2026-10-16: y sin mover la montaña más de TERRAZA.mover en ninguna de sus casillas; si no, retrocede)
     if(cs.length===k*k&&cs.every(c=>Math.abs(I.landH((c.x+.5)*CELL,(c.y+.5)*CELL)-e.h)<=TERRAZA.mover))mir={x:(cx0-o+k/2)*CELL,z:(cy0-o+k/2)*CELL,h:+e.h.toFixed(2),cells:cs.map(c=>[c.x,c.y])};else pts.pop();}
    return mir&&{c0,pts,mir,cs,sube:mir.h-top.h};};
   const max=cand[0]?.anillos||0,ops=cand.filter(c=>c.anillos===max&&max>=1).map(subida).filter(Boolean).sort((a,b)=>b.sube-a.sube);
   const E0=ops[0];
   if(E0){const {c0,pts,mir,cs}=E0;for(const c of cs){c.mirador=true;c.lote=true;c.terraza=mir.h;c.manzana='mirador';}
    {const esc=conAncho(aCasillas(pts),pts,ESCALINATA.ancho+.02).filter(c=>!c.mirador);for(const c of esc)c.escalinata=true;
     carreteras.push(Object.assign(esc.map(q=>[q.x,q.y]),{tipo:'escalinata',ancho:ESCALINATA.ancho,puntos:pts,cima:mir.h,llega:true}));
     eje={desde:[c0.g.x,c0.g.y],lado:c0.g.lado,calle:c0.camino.map(n=>({x:n.x,z:n.z,h:+n.h.toFixed(2)})),escalinata:pts.map(p=>({x:p.x,z:p.z,h:+p.h.toFixed(2)})),mirador:mir,anillos:c0.anillos};}}}
  // ---- El borde verde (2026-10-15): la alameda a lo largo del muro de la ciudad, LADERA.mitad de ancho, en la tierra
  // libre (pradera o monte; la playa queda playa). Junto con las mitades que miran al muro (manzana()), la ciudad queda
  // rodeada de verde donde no la toca un barrio, y el monte no empieza pegado a la circunvalación.
  for(const c of cells.values()){if(c.lote||c.carretera||c.borde||(c.zona!=='pradera'&&c.zona!=='montaña'))continue;
   if(I.chebyshev((c.x+.5)*CELL,(c.y+.5)*CELL)<=LADERA.mitad)c.borde=true;}
  // ---- Los parques de barrio (2026-10-15): el terreno libre que queda encerrado entre calles, lotes y la ciudad (sin
  // llegar al agua, a la playa ni a la montaña abierta: a lo sumo PARQUE_MAX casillas) es un parque. Sobre todo las
  // esquinas de la ciudad: la manzana que contiene la esquina del muro, en L, que ninguna regla arma.
  {const PARQUE_MAX=4*(LADERA.paso/CELL)**2,libre=c=>c&&!c.lote&&!c.carretera&&!c.borde&&(c.zona==='pradera'||c.zona==='montaña'),visto=new Set();let n=0;
   for(const c0 of cells.values()){if(visto.has(c0)||!libre(c0))continue;const comp=[c0];visto.add(c0);let abierto=false;
    for(let k=0;k<comp.length;k++){const c=comp[k];for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=c.x+dx,y=c.y+dy;if(x>=0&&y>=0&&x<W&&y<H)continue;// la ciudad: borde
      const o=at(x,y);if(!o||o.zona==='agua'||o.zona==='agua_honda'||o.zona==='playa'||o.zona==='vacio'){abierto=true;continue;}if(libre(o)&&!visto.has(o)){visto.add(o);comp.push(o);}}
     if(comp.length>PARQUE_MAX)abierto=true;}
    if(!abierto&&comp.length>=4){n++;for(const c of comp){c.parque=true;c.terraza=null;}}}
   parques=n;}
  huella=[...cells.values()].filter(c=>c.lote||c.carretera||c.parque||c.borde).map(c=>[c.x,c.y]);I.setMascara(mascaraRebaje(huella));
  grilla={manzanas,parques,pasajes,bruto,eje,lineas:{x:X,z:Z},nodos:[...vivo].filter(n=>!n.gate).map(n=>({x:n.x,z:n.z,h:+n.h.toFixed(1),grado:deg(n)})),rechazos,tramos:[...usados].length};}
 // Por ahora sin anillo (conAnillo): sólo las avenidas que salen de la ciudad.
 if(CARRETERA.modo==='anillo'){const anillos=CARRETERA.conAnillo?anilloGen():[];for(const P of anillos){franjasDe(P);carreteras.push(Object.assign(aCasillas(P).map(c=>[c.x,c.y]),{tipo:'anillo',puntos:P,cima:Math.max(...P.map(p=>p.h))}));}
  // Las salidas: carreras rectas (la calle entra derecha desde el muro al menos carreraMin del largo de la ciudad), las
  // más largas primero, separadas entre sí (al menos un cuarto del lado) y que den a tierra firme.
  const runIn=g=>{const [dx,dy]=g.dir,n0=[-dx,-dy];let n=0;while(via(g.in[0]+n0[0]*n,g.in[1]+n0[1]*n))n++;return n/((dx?W:H)-4);};
  // Sólo hacia la montaña: la playa queda sin avenidas (se mira el ángulo a 40 m del muro, por donde iría la avenida).
  const mid=g=>{const e=(g.ancho||1)-1;return [(g.in[0]+.5+(g.dir[0]?0:e*.5))*CELL,(g.in[1]+.5+(g.dir[0]?e*.5:0))*CELL];};// el eje de la calle o avenida
  const haciaMonte=g=>{const [mx,mz]=mid(g);return I.mountain(Math.atan2(mz+g.dir[1]*40-I.cz,mx+g.dir[0]*40-I.cx))>CARRETERA.monteMin;};
  const cands=gates.filter(g=>g.calle&&haciaMonte(g)).map(g=>({g,run:runIn(g)})).filter(o=>o.run>=CARRETERA.carreraMin)
   // Las calles que cruzan la ciudad por el medio: cuanto más centrada en su lado y más larga hacia adentro, mejor (y una
   // avenida, si las hay, primero).
   .map(o=>{const t=o.g.dir[0]?o.g.y/(H-1):o.g.x/(W-1);return {...o,score:(o.g.ancho===2?2:0)+(1-Math.abs(2*t-1))+o.run};}).sort((a,b)=>b.score-a.score||a.g.x-b.g.x||a.g.y-b.g.y),sal=[];
  const ringPts=anillos.flat();
  // Se prueba cada puerta en orden; la que no da avenida con rotonda no gasta cupo.
  for(const o of cands){const g=o.g;if(sal.length>=CARRETERA.salidas)break;if(sal.some(q=>Math.hypot(q.x-g.x,q.y-g.y)<Math.min(W,H)/4))continue;const [dx,dy]=g.dir,[x0,z0]=mid(g),av=g.ancho===2,pts=[];let hit=null;
   // Sin anillo, la avenida sigue derecha hasta el agua, el acantilado, salidaMax m, o donde mantener la pendiente pediría
   // cortar o rellenar más de salidaCorte m.
   const Gs=CARRETERA.pendienteAnillo;let hPrev=.02;
   for(let t=CELL*1.5;t<=(anillos.length?DMAXsal:CARRETERA.salidaMax);t+=3){const x=x0+dx*t,z=z0+dy*t;const zz=I.zona(x,z);if(zz==='agua_honda'||zz==='vacio'||zz==='agua'||I.beyond(x,z)>-8)break;
    if(!anillos.length&&zz!=='ciudad'&&I.mountain(Math.atan2(z-I.cz,x-I.cx))<=CARRETERA.monteMin+.15)break;// no se mete al lado de la playa
    const th=zz==='ciudad'?.02:I.landH(x,z),nh=Math.max(hPrev-Gs*3,Math.min(hPrev+Gs*3,th));if(!anillos.length&&zz!=='ciudad'&&Math.abs(th-nh)>CARRETERA.salidaCorte)break;hPrev=nh;pts.push({x,z,h:th});
    const nr=ringPts.reduce((b,q)=>{const d=Math.hypot(q.x-x,q.z-z);return d<b.d?{d,q}:b;},{d:1e9,q:null});if(nr.d<3.5&&t>CELL*2){hit=nr.q;pts.push({x:hit.x,z:hit.z,h:hit.h});break;}}
   if(pts.length<3)continue;
   // Altura: del nivel de la calle hasta la del anillo, sin pasar la pendiente del anillo.
   const G=CARRETERA.pendienteAnillo;for(let i=1;i<pts.length;i++){const L=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);pts[i].h=Math.max(pts[i-1].h-G*L,Math.min(pts[i-1].h+G*L,pts[i].h));}
   if(hit){for(let i=pts.length-2;i>=0;i--){const L=Math.hypot(pts[i+1].x-pts[i].x,pts[i+1].z-pts[i].z);pts[i].h=Math.max(pts[i+1].h-G*L,Math.min(pts[i+1].h+G*L,pts[i].h));}}
   // Al final, una mini rotonda (para que los carros de la ciudad den la vuelta): un círculo de rotonda.R m que cabe
   // entero en tierra; la avenida llega hasta su asfalto (radio rotonda.asf) y la rotonda queda a la altura de ese punto.
   let rot=null;if(!hit){const RO=av?CARRETERA.rotondaAv:CARRETERA.rotonda,firme=(x,z)=>{const zz=I.zona(x,z);return zz!=='agua'&&zz!=='agua_honda'&&zz!=='vacio'&&zz!=='ciudad'&&zz!=='playa'&&I.beyond(x,z)<-4;};
    const tOf=p=>(p.x-x0)*dx+(p.z-z0)*dy;let tc=tOf(pts.at(-1))-RO.R;
    for(;tc>=CELL+RO.R+4;tc-=3){const cx=x0+dx*tc,cz=z0+dy*tc;let ok=true;for(let a=0;a<12&&ok;a++)ok=firme(cx+Math.cos(a/12*Math.PI*2)*RO.R,cz+Math.sin(a/12*Math.PI*2)*RO.R);if(ok)break;}
    if(tc>=CELL+RO.R+4){while(pts.length>2&&tOf(pts.at(-1))>tc-RO.asf)pts.pop();const e=pts.at(-1),h=e.h;
     pts.push({x:x0+dx*(tc-RO.asf),z:z0+dy*(tc-RO.asf),h});rot={x:x0+dx*tc,z:z0+dy*tc,h,R:RO.R,asf:RO.asf,isla:RO.isla};}
    if(!rot)continue;} // sin lugar para la rotonda, no hay avenida (sería un muñón)
   franjasDe(pts);const inside=pts.findIndex(p=>I.zona(p.x,p.z)!=='ciudad');const out=pts.slice(Math.max(0,inside));
   const cel=aCasillas(out);if(rot)for(let y=Math.floor((rot.z-rot.R)/CELL);y<=Math.floor((rot.z+rot.R)/CELL);y++)for(let x=Math.floor((rot.x-rot.R)/CELL);x<=Math.floor((rot.x+rot.R)/CELL);x++){
    const c=at(x,y);if(c&&Math.hypot((x+.5)*CELL-rot.x,(y+.5)*CELL-rot.z)<rot.R+2&&!c.carretera){c.carretera=true;cel.push(c);}}
   sal.push(g);carreteras.push(Object.assign(cel.map(c=>[c.x,c.y]),{tipo:'salida',ancho:av?12:6,puntos:out,desde:[g.x,g.y],cima:Math.max(...out.map(p=>p.h)),llega:!!hit,rotonda:rot}));}}
 if(CARRETERA.modo==='serpentina')for(const g of usadas){const pts=serpentina(g);if(pts.length<6)continue;
  // A casillas: cada metro del trazado marca su casilla; entre dos casillas seguidas en diagonal, la de la esquina.
  const cs=[];for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],L=Math.hypot(b.x-a.x,b.z-a.z);for(let t=0;t<=L;t+=1){const c=at(Math.floor((a.x+(b.x-a.x)*t/L)/CELL),Math.floor((a.z+(b.z-a.z)*t/L)/CELL));if(c&&c.zona!=='agua_honda'&&cs.at(-1)!==c)cs.push(c);}}
  const ok4=c=>c&&c.zona!=='agua_honda';for(let i=1;i<cs.length;i++){const p=cs[i-1],q=cs[i];if(p.x!==q.x&&p.y!==q.y){const k1=at(q.x,p.y),k2=at(p.x,q.y),k=ok4(k1)?k1:ok4(k2)?k2:null;if(k)k.carretera=true;}}
  for(const c of cs)c.carretera=true;carreteras.push(Object.assign(cs.map(c=>[c.x,c.y]),{cima:pts.at(-1).h,cimaLado:pts.cimaLado,motivo:pts.motivo,desde:[g.x,g.y],puntos:pts}));}
 if(CARRETERA.modo==='busqueda')for(const g of usadas){const dist=new Float64Array(NS).fill(Infinity),prev=new Int32Array(NS).fill(-1),HQ=[];
  const push=(k,d)=>{dist[k]=d;HQ.push([d,k]);let i=HQ.length-1;while(i>0){const p=(i-1)>>1;if(HQ[p][0]<=HQ[i][0])break;[HQ[p],HQ[i]]=[HQ[i],HQ[p]];i=p;}},
   pop=()=>{const top=HQ[0],last=HQ.pop();if(HQ.length){HQ[0]=last;let i=0;for(;;){const l=2*i+1,rr=l+1;let m=i;if(l<HQ.length&&HQ[l][0]<HQ[m][0])m=l;if(rr<HQ.length&&HQ[rr][0]<HQ[m][0])m=rr;if(m===i)break;[HQ[m],HQ[i]]=[HQ[i],HQ[m]];i=m;}}return top;};
  // Cada una sube su lado: la cima que cuenta es la de las casillas a menos de 0,7 rad del rumbo de su puerta.
  const c0=at(...g.out),ag=angOf(...g.out);push(cid.get(c0)*(ND+1)+ND,0);let best=null;
  while(HQ.length){const [d,k]=pop();if(d>dist[k])continue;const ci=Math.floor(k/(ND+1)),dir=k%(ND+1),c=CL[ci],x=c.x,y=c.y;
   // Lo más alto alcanzado (a igual altura, lo más corto).
   if((!best||c.hc>best.h+.01)&&I.angDiff(angC[ci],ag)<.7)best={h:c.hc,k};if(d>CARR_LARGO)continue;
   for(let nd=0;nd<ND;nd++){const [dx,dy]=D24[nd],ni=gi(x+dx,y+dy);if(ni<0||honda[ni])continue;const n=CL[ni];
    const len=lenD[nd],grade=Math.abs(n.hc-c.hc)/(len*CELL);if(grade>CARR_MAX)continue;
    let paso=true;for(const [ox,oy] of cruza[nd]){const qi=gi(x+ox,y+oy);if(qi<0||honda[qi]){paso=false;break;}}if(!paso)continue;
    // Un carro no gira más de CARR_GIRO por tramo: una horquilla se arma con varios tramos seguidos (radio de unos 8 m).
    // El giro cuesta según el ángulo entre el rumbo anterior y el nuevo.
    if(dir!==ND&&cosD[dir][nd]<CARR_GIRO)continue;
    const turn=dir===ND?0:4*(1-cosD[dir][nd]);
    const w=len*(n.carretera?.35:n.zona==='agua'?3:1)+turn,nk=ni*(ND+1)+nd,nd2=d+w;if(nd2<dist[nk]){prev[nk]=k;push(nk,nd2);}}}
  if(!best)continue;const path=[];for(let k=best.k;k>=0;k=prev[k])path.push(CL[Math.floor(k/(ND+1))]);path.reverse();
  // Sólo el tramo propio: desde la puerta hasta donde se junta con una carretera que ya había (si se junta).
  const i1=path.findIndex(c=>c.carretera),tramo=i1>=0?path.slice(0,i1+1):path;for(const c of tramo)c.carretera=true;
  if(tramo.length>1)carreteras.push(Object.assign(tramo.map(c=>[c.x,c.y]),{cima:best.h,desde:[g.x,g.y]}));
  // Las casillas que cruza cada tramo también son carretera; en un paso en diagonal se suma la de la esquina: la
  // carretera queda unida por los lados (la red de la simulación une casillas vecinas por sus lados).
  const ok=c=>c&&c.zona!=='agua_honda';
  for(let i=1;i<tramo.length;i++){const a=tramo[i-1],b=tramo[i],seq=[a,...crossed(a.x,a.y,b.x-a.x,b.y-a.y),b];for(const q of seq)q.carretera=true;
   for(let j=1;j<seq.length;j++){const p=seq[j-1],q=seq[j];if(p.x===q.x||p.y===q.y)continue;const k1=at(q.x,p.y),k2=at(p.x,q.y);
    const k=ok(k1)&&(!ok(k2)||Math.abs(k1.h-p.h)<=Math.abs(k2.h-p.h))?k1:ok(k2)?k2:null;if(k)k.carretera=true;}}}
 // El corredor de cada carretera (la carretera y sus franjas): queda reservado, ahí no se ponen casas (las franjas son
 // para las casas que vengan a lo largo de la carretera, no para las de los pueblos ni las sueltas).
 for(const r of carreteras){const P=r.puntos;if(!P)continue;for(let i=0;i<P.length;i++){const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)],L=Math.hypot(b.x-a.x,b.z-a.z)||1,nx=-(b.z-a.z)/L,nz=(b.x-a.x)/L;
  for(const [sgn,w] of [[1,P[i].izq||0],[-1,P[i].der||0]])for(let o=0;o<=3.5+w+1;o+=2){const c=at(Math.floor((P[i].x+nx*sgn*o)/CELL),Math.floor((P[i].z+nz*sgn*o)/CELL));if(c)c.corredor=true;}}}
 // 3) Las casas de cada pueblo alrededor de su plaza (no sobre la carretera ni su corredor).
 const libreDeCalle=ok=>c=>ok(c)&&!c.carretera&&!c.corredor;
 for(const pb of pueblos){const P=pb.P,c0=at(pb.x,pb.y),nm=pb.name,okP=libreDeCalle(P.ok);
  const ring=[];for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){const q=at(c0.x+dx,c0.y+dy);if(q&&okP(q)&&!plazas.has(key(q.x,q.y)))ring.push(q);}
  ring.sort((a,b)=>Math.hypot(a.x-c0.x,a.y-c0.y)-Math.hypot(b.x-c0.x,b.y-c0.y));const toward=cen(c0.x,c0.y);
  // Primero lo especial (el puesto ocupa dos casillas), al lado de la plaza.
  if(P.extra==='puesto')for(const q of ring){const q2=at(q.x+1,q.y);if(!q2||!okP(q2)||plazas.has(key(q2.x,q2.y))||!far(q.x,q.y,2)||!far(q2.x,q2.y,2))continue;
   pb.lots.push(lotOf(q,{kind:'puesto',type:'puesto',pueblo:pb.id,floors:()=>2,fullName:`Puesto de policía ${nm}`,mira:'pueblo'},2,1,toward).id);break;}
  for(let t=0;t<(P.extra==='tienda'?(scale>1.25?2:1):0);t++)for(const q of ring){if(!far(q.x,q.y,2)||q.corredor)continue;pb.lots.push(lotOf(q,{kind:'tienda',type:'comercio',pueblo:pb.id,floors:()=>1,name:'Tienda',mira:'pueblo'},1,1,toward).id);break;}
  let nC=0;for(const q of ring){if(nC>=P.casas)break;const L=casa2(q,{kind:P.kind==='costa'?'playa':'cabana',pueblo:pb.id,floors:()=>2,name:'Casa',mira:'pueblo'},okP,2,toward);if(L){pb.lots.push(L.id);nC++;}}}
 // 4) El refugio, junto al final de su carretera, mirándola.
 if(refC){const okR=libreDeCalle(c=>c.zona==='montaña'&&c.u<5),toward=cen(refC.x,refC.y);let done=null;
  for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[1,1],[-1,-1],[1,-1],[-1,1]]){const q=at(refC.x+dx,refC.y+dy);if(q&&okR(q)&&(done=casa2(q,{kind:'refugio',floors:()=>2,name:'Refugio',mira:'pueblo'},okR,2,toward)))break;}
  if(!done&&!refC.carretera)lotOf(refC,{kind:'refugio',floors:()=>2,name:'Refugio',mira:'ciudad'});}
 // 5) Casas a lo largo de las carreteras: cada CALLE_PASO casillas se prueba a cada lado una casa de dos casillas pegada
 // a la carretera, con la puerta hacia ella (cabaña en la montaña, finca en la pradera, de playa en la arena), dejando
 // una casilla entre casas. Así la carretera serpentea entre casas, como un camino de montaña con su caserío.
 const CALLE_PASO=3,okCalle=libreDeCalle(c=>(!SIN_MONTAÑA&&c.zona==='montaña'||c.zona==='pradera'||c.zona==='playa')&&c.u<4.2&&c.edge>6&&!plazas.has(key(c.x,c.y)));
 if(ISLA_GEN.casas)for(const ruta of carreteras)for(let i=2;i<ruta.length-1;i+=CALLE_PASO){const [rx,ry]=ruta[i],[px,py]=ruta[i-1],tx=rx-px,ty=ry-py;
  for(const sgn of [1,-1]){if(r()<.25)continue;const nx=-ty*sgn,ny=tx*sgn;if(nx&&ny)continue;const q=at(rx+nx,ry+ny);if(!q||!okCalle(q))continue;
   const K=q.zona==='montaña'?{kind:'cabana',floors:()=>r()<.5?2:1,name:'Cabaña',mira:'pueblo'}:q.zona==='pradera'?{kind:'finca',floors:()=>2,name:'Finca',mira:'pueblo'}:{kind:'playa',floors:()=>r()<.5?2:1,name:'Casa de playa',mira:'pueblo'};
   casa2(q,K,okCalle,2,cen(rx,ry));}}
 // 6) Casas sueltas (no sobre la carretera).
 const KINDS=[
  {kind:'playa',max:Math.round(3*scale),sep:3,ok:c=>c.zona==='playa'&&c.h>.18&&c.h<.72&&c.u<1.1&&c.edge>12&&c.out>10,floors:()=>r()<.5?2:1,name:'Casa de playa',mira:'afuera'},
  {kind:'finca',max:Math.round(4*scale),sep:4,ok:c=>(c.zona==='pradera'||!SIN_MONTAÑA&&c.zona==='montaña'&&c.h<10)&&c.h>.95&&c.u<2.4&&c.edge>12&&c.out>12,floors:()=>2,name:'Finca',mira:'ciudad'},
  {kind:'cabana',max:SIN_MONTAÑA?0:Math.round(3*scale),sep:4,ok:c=>c.zona==='montaña'&&c.h>=10&&c.u<3.2&&c.edge>10,floors:()=>r()<.5?2:1,name:'Cabaña',mira:'ciudad'}];
 if(ISLA_GEN.casas)for(const K of KINDS){let k=0;for(const c of cand){if(k>=K.max)break;if(!K.ok(c)||c.carretera||c.corredor||plazas.has(key(c.x,c.y))||!far(c.x,c.y,K.sep))continue;if(casa2(c,K,K.ok,K.sep))k++;}}
 // El globo: en la arena más lejos de la ciudad, libre; el parapente: lo más alto a menos de 14 m del acantilado.
 const libre=c=>walk(c)&&!plazas.has(key(c.x,c.y))&&far(c.x,c.y,2);
 const globo=cand.filter(c=>c.zona==='playa'&&c.u<1.2&&c.edge>6&&libre(c)).sort((a,b)=>b.out-a.out)[0]||null;
 const parapente=cand.filter(c=>c.zona==='montaña'&&c.edge>3&&c.edge<14&&libre(c)).sort((a,b)=>b.h-a.h)[0]||null;
 // El plano de cada casa: el de afuera de la puerta es calle (sendero), lo demás patio (con ventanas).
 for(const L of isl){const F=L.front,mid=[Math.floor((L.x0+L.x1)/2),Math.floor((L.y0+L.y1)/2)],door=F==='N'?[mid[0],L.y0-1]:F==='S'?[mid[0],L.y1+1]:F==='W'?[L.x0-1,mid[1]]:[L.x1+1,mid[1]];L.door=door;
  const inL=(x,y)=>x>=L.x0&&x<=L.x1&&y>=L.y0&&y<=L.y1,frontRow=(x,y)=>F==='N'?y===L.y0-1&&x>=L.x0&&x<=L.x1:F==='S'?y===L.y1+1&&x>=L.x0&&x<=L.x1:F==='W'?x===L.x0-1&&y>=L.y0&&y<=L.y1:x===L.x1+1&&y>=L.y0&&y<=L.y1;
  buildLot(L,seed,(x,y)=>frontRow(x,y)?'calle':inL(x,y)?'nada':'patio');}

 // Los barrios residenciales, para el 3D: los edificios de un mismo nivel se arman juntos con el mismo código de los
 // edificios de la ciudad (world3d), que trabaja en una grilla desde (0, 0) con el piso en y = 0. Por eso cada barrio va
 // en su marco local: origen (ox, oy) en casillas, su alto (nivel) y sus lotes copiados con coordenadas locales y su
 // plano rehecho ahí (ids 0..n). Las casillas de parque del barrio van como plazas (parques: un rectángulo por mitad).
 const barrios=[];
 {const porNivel=new Map();for(const L of isl)if(L.type==='residencial')(porNivel.get(L.nivel)||porNivel.set(L.nivel,[]).get(L.nivel)).push(L);
  for(const [nivel,Ls] of porNivel){const mitades=[...new Set(Ls.map(L=>L.manzana))],celdas=[...cells.values()].filter(c=>c.lote&&c.terraza===nivel&&mitades.includes(c.manzana));
   const xs=celdas.map(c=>c.x),ys=celdas.map(c=>c.y),ox=Math.min(...xs)-1,oy=Math.min(...ys)-1,W=Math.max(...xs)-ox+2,H=Math.max(...ys)-oy+2;
   const lotes=Ls.map((L,k)=>{const C={...L,id:k,block:-1-k,x0:L.x0-ox,x1:L.x1-ox,y0:L.y0-oy,y1:L.y1-oy,wings:L.wings.map(g=>({...g,x0:g.x0-ox,x1:g.x1-ox,y0:g.y0-oy,y1:g.y1-oy})),global:L.id};
    const F=C.front,inL=(x,y)=>x>=C.x0&&x<=C.x1&&y>=C.y0&&y<=C.y1,frontRow=(x,y)=>F==='N'?y===C.y0-1&&x>=C.x0&&x<=C.x1:F==='S'?y===C.y1+1&&x>=C.x0&&x<=C.x1:F==='W'?x===C.x0-1&&y>=C.y0&&y<=C.y1:x===C.x1+1&&y>=C.y0&&y<=C.y1;
    delete C.levels;delete C.parts;buildLot(C,seed,(x,y)=>frontRow(x,y)?'calle':inL(x,y)?'nada':'patio');return C;});
   const parques=mitades.map(k=>{const cs=celdas.filter(c=>c.manzana===k);return {x0:Math.min(...cs.map(c=>c.x))-ox,y0:Math.min(...cs.map(c=>c.y))-oy,x1:Math.max(...cs.map(c=>c.x))-ox,y1:Math.max(...cs.map(c=>c.y))-oy};});
   barrios.push({nivel,ox,oy,W,H,lotes,parques,celdas:celdas.map(c=>[c.x-ox,c.y-oy])});}}
 // Las terrazas de cada pueblo: las casillas a menos de TER_R de la plaza toman un nivel plano, la altura del terreno
 // redondeada a escalones de TER m desde la plaza (las mesetas de un pueblo en ladera). La plaza va al nivel de la plaza;
 // cada casa y la casilla de su puerta, al nivel de la casa (así la puerta da al piso). Entre casillas de distinto nivel
 // el 3D pone un muro de contención (y una escalera donde pasa el sendero); afuera del pueblo, el terreno empalma.
 const TER=3,TER_R=7;
 for(const pb of pueblos){const pl=[...cells.values()].filter(c=>c.plaza===pb.id),base=pl.reduce((a,c)=>a+c.h,0)/(pl.length||1),q=h=>base+Math.round((h-base)/TER)*TER;pb.base=base;
  // Dónde hay pueblo: la plaza, las casas y la puerta de cada una, y una casilla alrededor.
  const core=[...pl];for(const id of pb.lots){const L=isl.find(l=>l.id===id);if(!L)continue;for(let y=L.y0;y<=L.y1;y++)for(let x=L.x0;x<=L.x1;x++){const c=at(x,y);if(c)core.push(c);}const d=at(...L.door);if(d)core.push(d);}
  const foot=new Set();for(const c of core)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const n=at(c.x+dx,c.y+dy);if(n&&n.zona!=='agua_honda'&&Math.max(Math.abs(n.x-pb.x),Math.abs(n.y-pb.y))<=TER_R)foot.add(n);}
  for(const c of foot){c.terraza=c.plaza===pb.id?base:q(c.h);c.pueblo=pb.id;}
  for(const id of pb.lots){const L=isl.find(l=>l.id===id);if(!L)continue;const cs=[];for(let y=L.y0;y<=L.y1;y++)for(let x=L.x0;x<=L.x1;x++){const c=at(x,y);if(c)cs.push(c);}
   const lv=q(cs.reduce((a,c)=>a+c.h,0)/(cs.length||1));L.nivel=lv;for(const c of cs)c.terraza=lv;const d=at(...L.door);if(d&&d.plaza==null)d.terraza=lv;}}
 // Los senderos: desde las salidas (y lo que ya es sendero) hasta la puerta de cada casa, el globo y el parapente, por
 // el camino más barato: la pradera cuesta 1, la arena 1,3, el agua baja 3, la montaña 1,5 más la subida; lo que ya es
 // sendero, 0,4 (los caminos se juntan). Las casas no se cruzan.
 const house=new Set();for(const L of isl)for(let y=L.y0;y<=L.y1;y++)for(let x=L.x0;x<=L.x1;x++)house.add(key(x,y));for(const c of cells.values())c.sendero=false;
 const cost=(a,b)=>{if(!walk(b)||house.has(key(b.x,b.y)))return Infinity;if(b.sendero||b.plaza!=null||b.carretera)return .4;const base=b.zona==='pradera'?1:b.zona==='playa'?1.3:b.zona==='agua'?3:1.5;return base+(b.zona==='montaña'?Math.abs(b.h-a.h)*.6:0);};
 const targets=!ISLA_GEN.senderos?[]:[...pueblos.map(p=>[p.x,p.y]),...isl.map(L=>L.door),...(globo?[[globo.x,globo.y]]:[]),...(parapente?[[parapente.x,parapente.y]]:[])].filter(([x,y])=>walk(at(x,y)));
 for(const [tx,ty] of targets){const dist=new Map(),prev=new Map();
  const H_=[],push=(k,d)=>{dist.set(k,d);H_.push([d,k]);let i=H_.length-1;while(i>0){const p=(i-1)>>1;if(H_[p][0]<=H_[i][0])break;[H_[p],H_[i]]=[H_[i],H_[p]];i=p;}},
   pop=()=>{const top=H_[0],last=H_.pop();if(H_.length){H_[0]=last;let i=0;for(;;){const l=2*i+1,rr=l+1;let m=i;if(l<H_.length&&H_[l][0]<H_[m][0])m=l;if(rr<H_.length&&H_[rr][0]<H_[m][0])m=rr;if(m===i)break;[H_[m],H_[i]]=[H_[i],H_[m]];i=m;}}return top;};
  for(const g of gates)push(key(...g.out),0);for(const c of cells.values())if(c.sendero||c.plaza!=null&&c.conectada)push(key(c.x,c.y),0);
  let found=null;while(H_.length){const [d,k]=pop();if(d>dist.get(k))continue;
   const c=cells.get(k);if(c.x===tx&&c.y===ty){found=k;break;}
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nb=at(c.x+dx,c.y+dy);if(!nb)continue;const w=cost(c,nb);if(w===Infinity)continue;const nk2=key(nb.x,nb.y),nd=d+w;if(nd<(dist.get(nk2)??Infinity)){prev.set(nk2,k);push(nk2,nd);}}}
  for(let k=found;k;k=prev.get(k)){const q=cells.get(k);if(q.plaza==null)q.sendero=true;}
  // Una plaza alcanzada queda unida: sus casillas sirven de origen para las casas del pueblo.
  const tq=at(tx,ty);if(found&&tq?.plaza!=null)for(const q of cells.values())if(q.plaza===tq.plaza)q.conectada=true;}
 // Los bordes: lo que ocupa la isla (más una casilla), no el cuadrado de búsqueda.
 const cs=[...cells.values()],bx0=Math.min(0,...cs.map(c=>c.x))-1,by0=Math.min(0,...cs.map(c=>c.y))-1,bx1=Math.max(W,...cs.map(c=>c.x+1))+1,by1=Math.max(H,...cs.map(c=>c.y+1))+1;
 return {lots:isl,pueblos,carreteras,grilla,huella,barrios,casas,cells:cs,bounds:{x0:bx0,y0:by0,x1:bx1,y1:by1},gates,globo:globo&&{x:(globo.x+.5)*CELL,y:(globo.y+.5)*CELL,cell:[globo.x,globo.y]},
  parapente:parapente&&{x:(parapente.x+.5)*CELL,y:(parapente.y+.5)*CELL,cell:[parapente.x,parapente.y]},sectors:I.sectors,reach:I.reach};}
