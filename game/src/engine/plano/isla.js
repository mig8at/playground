// LA ISLA DEL PLANO: el monte, sus carreteras, sus terrazas y sus casas — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {islaDe,mascaraRebaje} from '../isla.js';
import City from '../ciudad.js';
import {CALLE,LADERA,ENCIERRO,ALTURA,ESCALINATA,TERRAZA} from '../medidas.js';
import {HOGAR_PESO,planHogar} from '../hogar.js';
import {randomHouse,planHouse} from '../vivienda.js';
import {rng,mix,CELL,ISLA_GEN,CARRETERA,TYPES,buildLot} from '../blueprint.js';
import {crearCarreteras} from './isla/carreteras.js';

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
 // LAS CARRETERAS DEL MONTE Y SUS CASAS (isla/carreteras.js): el armado le presta lo suyo y recibe lo que usa.
 const CARRETERAS_=crearCarreteras({get at(){return at;},get cen(){return cen;},get I(){return I;},get map(){return map;},get gates(){return gates;},get cells(){return cells;},get x1(){return x1;},get x0(){return x0;},get y1(){return y1;},get y0(){return y0;},get r(){return r;},get W(){return W;},get H(){return H;},get CALLE_M(){return CALLE_M;},get MITAD_MONTE(){return MITAD_MONTE;},get C0(){return C0;},get via(){return via;},get walk(){return walk;},get seed(){return seed;},get lots(){return lots;},get isl(){return isl;},get nombre(){return nombre;},get CASA_MODERNA(){return CASA_MODERNA;}});
 const {carreteras,casas}=CARRETERAS_;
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
 return {lots:isl,pueblos,carreteras,grilla:CARRETERAS_.grilla,huella:CARRETERAS_.huella,barrios,casas,cells:cs,bounds:{x0:bx0,y0:by0,x1:bx1,y1:by1},gates,globo:globo&&{x:(globo.x+.5)*CELL,y:(globo.y+.5)*CELL,cell:[globo.x,globo.y]},
  parapente:parapente&&{x:(parapente.x+.5)*CELL,y:(parapente.y+.5)*CELL,cell:[parapente.x,parapente.y]},sectors:I.sectors,reach:I.reach};}
