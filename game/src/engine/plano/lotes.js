// LOS LOTES DEL PLANO: partir las manzanas, darles tipo y fachada — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {ENCIERRO,ALTURA,RESIDENCIAL,VIDRIO_ENTERO} from '../medidas.js';
import {BARRIOS,randomFacade} from '../fachada.js';
import {K,frenteDe,fondoDe,rng,mix,maxPisos,anchoCalle,TYPES,buildLot} from '../blueprint.js';


// ---------- Etapa 3: lotes ----------
// Parte un tramo de n casillas en trozos de 1–3 (más seguido 2), saltando las casillas «gap» (callejones).
function splitRun(n,gap,r){const out=[];let a=0;
 while(a<n){if(gap(a)){a++;continue;}let end=a;while(end<n&&!gap(end))end++;// tramo libre [a,end)
  for(let u=a;u<end;){const left=end-u;let w=left<=3?left:r()<.25?1:r()<.6?2:3;if(left-w===1&&w>1)w--;// no dejar un trozo suelto de 1 si se puede evitar
   out.push([u,u+w-1]);u+=w;}a=end;}
 return out;}
const SIDES=['N','S','W','E'],OUT={N:[0,-1],S:[0,1],W:[-1,0],E:[1,0]};

export function makeLots(map,blocks,r){
 const {W,H,kind}=map,lots=[],owner=new Int32Array(W*H).fill(-1),courts=[];
 const walkable=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&kind[y*W+x]<K.SOLID&&kind[y*W+x]!==K.courtyard;
 // Un lote es una o dos alas (rectángulos de casillas): las de las esquinas en L tienen dos, una por calle.
 const wingOf=(x0,y0,x1,y1,front,role)=>({x0,y0,x1,y1,w:x1-x0+1,h:y1-y0+1,front,role});
 const add=(x0,y0,x1,y1,bl,extra={})=>{const id=lots.length;lots.push({id,block:bl.id,x0,y0,x1,y1,w:x1-x0+1,h:y1-y0+1,wings:[wingOf(x0,y0,x1,y1,null,'main')],...extra});for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)owner[y*W+x]=id;};
 const addL=(A,B,fA,fB,bl)=>{const id=lots.length,x0=Math.min(A[0],B[0]),y0=Math.min(A[1],B[1]),x1=Math.max(A[2],B[2]),y1=Math.max(A[3],B[3]);
  lots.push({id,block:bl.id,x0,y0,x1,y1,w:x1-x0+1,h:y1-y0+1,shape:'L',wings:[wingOf(...A,fA,'main'),wingOf(...B,fB,'arm')]});
  for(const p of [A,B])for(let y=p[1];y<=p[3];y++)for(let x=p[0];x<=p[2];x++)owner[y*W+x]=id;};
 for(const bl of blocks){
  if(bl.use==='parque'||bl.use==='plaza')continue;
  const isAlley=(x,y)=>kind[y*W+x]===K.alley;
  // (2026-10-16, Miguel: «que uno pueda tener acceso a los patios del centro»: un pasaje —un zaguán, una casilla de callejón
  // de lado a lado del anillo— en el medio de un lado que da a la calle; sin él, 24 de 26 patios quedaban encerrados)
  const pasaje=(X0,Y0,X1,Y1,fondo)=>{const calleK=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&(kind[y*W+x]===K.street||kind[y*W+x]===K.avenue);
   const lados=[{x:Math.floor((X0+X1)/2),y:Y0,dx:0,dy:1,fx:0,fy:-1,L:X1-X0},{x:Math.floor((X0+X1)/2),y:Y1,dx:0,dy:-1,fx:0,fy:1,L:X1-X0},{x:X0,y:Math.floor((Y0+Y1)/2),dx:1,dy:0,fx:-1,fy:0,L:Y1-Y0},{x:X1,y:Math.floor((Y0+Y1)/2),dx:-1,dy:0,fx:1,fy:0,L:Y1-Y0}]
    .filter(l=>calleK(l.x+l.fx,l.y+l.fy)).sort((a,b)=>b.L-a.L);const l=lados[0];if(!l)return;
   for(let k=0;k<fondo;k++){const x=l.x+l.dx*k,y=l.y+l.dy*k;kind[y*W+x]=K.alley;if(map.grid?.[y])map.grid[y][x]=0;}};
  if(bl.use==='patio'){// anillo de una casilla alrededor del patio (como en el mapa del juego), con los pasajes libres
   if(!(()=>{for(let x=bl.x0;x<=bl.x1;x++)for(const y of [bl.y0,bl.y1])if(isAlley(x,y))return true;for(let y=bl.y0;y<=bl.y1;y++)for(const x of [bl.x0,bl.x1])if(isAlley(x,y))return true;return false;})())pasaje(bl.x0,bl.y0,bl.x1,bl.y1,1);
   const ring=(cells,horiz)=>{const n=cells.length;for(const [a,b] of splitRun(n,i=>isAlley(...cells[i]),r)){const p=cells[a],q=cells[b];add(Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1]),bl);}};
   const top=[],bot=[],lef=[],rig=[];for(let x=bl.x0;x<=bl.x1;x++){top.push([x,bl.y0]);bot.push([x,bl.y1]);}for(let y=bl.y0+1;y<bl.y1;y++){lef.push([bl.x0,y]);rig.push([bl.x1,y]);}
   ring(top);ring(bot);ring(lef);ring(rig);courts.push({x0:bl.x0+1,y0:bl.y0+1,x1:bl.x1-1,y1:bl.y1-1,block:bl.id});continue;}
  // Edificios: los callejones que cruzan la manzana entera la parten en tramos; cada tramo, en filas o en anillo.
  const cutX=[],cutY=[];for(let x=bl.x0;x<=bl.x1;x++){let all=true;for(let y=bl.y0;y<=bl.y1;y++)if(!isAlley(x,y)){all=false;break;}if(all)cutX.push(x);}
  for(let y=bl.y0;y<=bl.y1;y++){let all=true;for(let x=bl.x0;x<=bl.x1;x++)if(!isAlley(x,y)){all=false;break;}if(all)cutY.push(y);}
  const spans=(a,b,cuts)=>{const out=[];let s=a;for(let v=a;v<=b;v++){if(cuts.includes(v)){if(v>s)out.push([s,v-1]);s=v+1;}}if(s<=b)out.push([s,b]);return out;};
  for(const [x0,x1] of spans(bl.x0,bl.x1,cutX))for(const [y0,y1] of spans(bl.y0,bl.y1,cutY)){
   const w=x1-x0+1,h=y1-y0+1,gap=(x,y)=>isAlley(x,y);
   if(Math.min(w,h)<=4){// filas: lotes de lado a lado (o dos filas espalda con espalda si hay fondo de 4)
    const horiz=w>=h,depth=horiz?h:w,rows=depth>=4?[[0,Math.floor(depth/2)-1],[Math.floor(depth/2),depth-1]]:[[0,depth-1]];
    for(const [d0,d1] of rows){const n=horiz?w:h;
     for(const [a,b] of splitRun(n,i=>{for(let d=d0;d<=d1;d++)if(horiz?gap(x0+i,y0+d):gap(x0+d,y0+i))return true;return false;},r))
      horiz?add(x0+a,y0+d0,x0+b,y0+d1,bl):add(x0+d0,y0+a,x0+d1,y0+b,bl);}
   }else{// anillo de 2 casillas de fondo y un patio de manzana adentro
    // Las esquinas, a veces en L (70 %): el cuadro de la esquina más un brazo de 1–2 casillas hacia cada calle. El ala
    // principal (con el núcleo) va por la franja de arriba o de abajo; el ala del costado, por la franja lateral.
    pasaje(x0,y0,x1,y1,2);// (el zaguán al patio de la manzana: antes de partir el anillo en lotes)
    const d=2,hs=h-2*d,free=(a,b,c,e)=>{for(let y=b;y<=e;y++)for(let x=a;x<=c;x++)if(gap(x,y))return false;return true;};
    const use={tl:0,tr:0,bl:0,br:0,lt:0,lb:0,rt:0,rb:0};// casillas que se lleva cada L de cada franja
    for(const c of ['TL','TR','BL','BR']){if(r()>=.7)continue;let a=r()<.5?2:1,b=r()<.5?2:1;const top=c[0]==='T',left=c[1]==='L';
     const band=top?(left?'tl':'tr'):(left?'bl':'br'),bandO=top?(left?'tr':'tl'):(left?'br':'bl'),side=left?(top?'lt':'lb'):(top?'rt':'rb'),sideO=left?(top?'lb':'lt'):(top?'rb':'rt');
     while(a>0&&w-(d+a)-use[bandO]<0)a--;while(b>0&&hs-b-use[sideO]<0)b--;if(a<1||b<1)continue;
     const A=top?(left?[x0,y0,x0+d+a-1,y0+d-1]:[x1-d-a+1,y0,x1,y0+d-1]):(left?[x0,y1-d+1,x0+d+a-1,y1]:[x1-d-a+1,y1-d+1,x1,y1]);
     const B=left?(top?[x0,y0+d,x0+d-1,y0+d+b-1]:[x0,y1-d-b+1,x0+d-1,y1-d]):(top?[x1-d+1,y0+d,x1,y0+d+b-1]:[x1-d+1,y1-d-b+1,x1,y1-d]);
     if(!free(...A)||!free(...B))continue;use[band]=d+a;use[side]=b;addL(A,B,top?'N':'S',left?'W':'E',bl);}
    // El resto de cada franja, en lotes rectos.
    for(const [ya,yb,l,q] of [[y0,y0+d-1,use.tl,use.tr],[y1-d+1,y1,use.bl,use.br]])for(const [a,b] of splitRun(w-l-q,i=>gap(x0+l+i,ya)||gap(x0+l+i,yb),r))add(x0+l+a,ya,x0+l+b,yb,bl);
    for(const [xa,xb,t,q] of [[x0,x0+d-1,use.lt,use.lb],[x1-d+1,x1,use.rt,use.rb]])for(const [a,b] of splitRun(hs-t-q,i=>gap(xa,y0+d+t+i)||gap(xb,y0+d+t+i),r))add(xa,y0+d+t+a,xb,y0+d+t+b,bl);
    courts.push({x0:x0+d,y0:y0+d,x1:x1-d,y1:y1-d,block:bl.id});
   }}
 }
 // La comisaría y los objetivos del juego: el lote más grande de su manzana (los que dan a una avenida primero); el
 // resto de la manzana son edificios comunes. Una manzana entera como un solo edificio deja cuartos de 30 m de fondo.
 const special=[];for(const bl of blocks)if(bl.use==='comisaria'||bl.site)special.push(bl);
 const courtAt=new Set();for(const c of courts)for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=c.x1;x++)courtAt.add(y*W+x);
 // Qué hay en una casilla vista desde el lote id: calle, avenida, patio, medianera (otro lote), interior (el mismo lote,
 // la otra ala de una L) o nada. Las ventanas se deciden con esto, casilla por casilla.
 // (los lotes primero: en el mapa del motor los pisos y cuartos de los edificios también se caminan, y no son calle)
 const OPEN=new Set([K.street,K.avenue,K.alley,K.plaza,K.kiosk]);
 const statusAt=(x,y,id)=>x<0||y<0||x>=W||y>=H?'nada':owner[y*W+x]===id?'interior':owner[y*W+x]>=0?'medianera':courtAt.has(y*W+x)||kind[y*W+x]===K.courtyard?'patio':
  OPEN.has(kind[y*W+x])?(kind[y*W+x]===K.avenue?'avenida':'calle'):'nada';
 const pick=st=>['avenida','calle','patio','medianera','interior','nada'].find(k=>st.includes(k))||'nada';
 const sidesOf=(R,id)=>{const out={};for(const s of SIDES){const cells=[];
   if(s==='N'||s==='S'){const y=s==='N'?R.y0-1:R.y1+1;for(let x=R.x0;x<=R.x1;x++)cells.push([x,y]);}else{const x=s==='W'?R.x0-1:R.x1+1;for(let y=R.y0;y<=R.y1;y++)cells.push([x,y]);}
   out[s]=pick(cells.map(([x,y])=>statusAt(x,y,id)));}return out;};
 for(const L of lots){L.area=L.wings.reduce((a,g)=>a+g.w*g.h,0);
  if(L.shape==='L'){for(const g of L.wings)g.sides=sidesOf(g,L.id);L.front=L.wings[0].front;L.sides={};for(const s of SIDES)L.sides[s]=pick(L.wings.map(g=>g.sides[s]));continue;}
  L.sides=sidesOf(L,L.id);
  // El frente: el lado más largo que da a la calle (las avenidas primero).
  const rank=s=>(L.sides[s]==='avenida'?2:L.sides[s]==='calle'?1:L.sides[s]==='patio'?.3:0)*10+(s==='N'||s==='S'?L.w:L.h);
  L.front=[...SIDES].sort((a,b)=>rank(b)-rank(a))[0];L.wings[0].front=L.front;L.wings[0].sides=L.sides;
 }
 for(const bl of special){const best=lots.filter(L=>L.block===bl.id).sort((a,b)=>((frenteDe(b)>=2)-(frenteDe(a)>=2))*100+b.area+(Object.values(b.sides).includes('avenida')?.5:0)-a.area-(Object.values(a.sides).includes('avenida')?.5:0)||a.id-b.id)[0];
  if(best){best.forced=bl.use==='comisaria'?'comisaria':'objetivo';best.siteName=bl.site;}}
 return {lots,courts,statusAt,ownerAt:(x,y)=>x<0||y<0||x>=W||y>=H?-1:owner[y*W+x]};
}

// ---------- Etapa 3 (b) y 4: tipo, nombre y pisos ----------
const NAMES=['Las Palmas','El Prado','San Andrés','Bolívar','Santander','La Esperanza','Los Andes','El Dorado','Miramar','La Colina','Santa Fe','Caribe',
 'Monserrate','La Sabana','Los Almendros','El Retiro','Alameda','La Candelaria','El Faro','Mirador','Las Brisas','La Aurora','San Martín','Nariño','Granada',
 'Castilla','La Floresta','Porvenir','El Sol','Altamira','Buenavista','Los Pinos','Primavera','La Ceiba','El Bosque','Guadalupe','Victoria','Atlántico',
 'Cristal','Esmeralda','Las Acacias','El Lago','Los Cerezos','Montecarlo','La Estrella','Cordillera','San José','Colonial','Del Mar','La Fuente','Los Robles',
 'Paraíso','Real','La Palma','Oriente','Occidente','Central','Panorama','Las Gaviotas','Los Naranjos','El Refugio','Santa Clara','La Pradera','Las Margaritas'];
export function typeLots(lots,map,r,seed,{soloVivienda=false}={}){
 const area=L=>L.area,center=L=>[(L.x0+L.x1)/2,(L.y0+L.y1)/2];
 // Los públicos van en los lotes más grandes, separados entre sí.
 const civic=['hospital','colegio','biblioteca','bomberos'].slice(0,map.team>=5?4:3),taken=[];
 for(const t of civic){const pool=lots.filter(L=>!L.forced&&!L.type&&area(L)>=4&&frenteDe(L)>=2&&fondoDe(L)>=2).map(L=>[L,area(L)+r()*3]).sort((a,b)=>b[1]-a[1]||a[0].id-b[0].id).map(x=>x[0]);
  const pick=pool.find(L=>taken.every(o=>{const [ax,ay]=center(L),[bx,by]=center(o);return Math.hypot(ax-bx,ay-by)>8;}))||pool[0];if(pick){pick.type=t;taken.push(pick);}}
 for(const L of lots){if(L.forced){L.type=L.forced;continue;}if(L.type)continue;
  const x=r();
  // Un lote de una casilla de frente es una casa o un local, de un piso y sin núcleo (ver TYPES.casa).
  // (un hotel pide 2 casillas de fondo: en una sola, sus habitaciones quedan detrás del pasillo, contra la medianera)
  L.type=frenteDe(L)===1?(x<.6?'casa':'local'):x<.5?'vivienda':x<.72?'oficinas':x<.92||fondoDe(L)<2?'comercio':'hotel';}
 // (la ciudad sólo de vivienda —medidas.js JUEGO.soloVivienda—: lo que no es vivienda pasa a serlo; el comercio ya lo es —apartamentos sobre
 // sus locales—)
 if(soloVivienda)for(const L of lots){if(L.type==='local')L.type='casa';else if(!['vivienda','comercio','casa'].includes(L.type))L.type='vivienda';L.forced=null;}
 // Pisos (etapa 4): rango del tipo, +2 si da a una avenida; nombres sin repetir.
 const nr=rng(mix(seed,77)),pool=[...NAMES];for(let i=pool.length-1;i>0;i--){const j=Math.floor(nr()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}let k=0;
 // (alturas, 2026-10-15: el rango del tipo daba casi todo 3–4 pisos. Ahora cada manzana tiene un PERFIL por semilla
 // —baja, media o alta: la fracción del tope del encierro que usa—, más alto cuanto más cerca del centro; las esquinas
 // suben un piso (marcan el cruce); nadie baja del encierro mínimo de su calle (ENCIERRO.min) y dos vecinos no se
 // separan más de ENCIERRO.salto pisos. Los públicos y las casas siguen con su rango fijo.)
 const hr=rng(mix(seed,91)),perfil=new Map(),FIJO=['casa','local','colegio','biblioteca','bomberos','comisaria','puesto','objetivo','hospital'];
 const perfilDe=L=>{if(!perfil.has(L.block)){const [cx,cy]=center(L),d=Math.min(1,Math.hypot(cx-map.W/2,cy-map.H/2)/(Math.max(map.W,map.H)/2)),x=hr()*(1-.3*d)+.3*(1-d);
  perfil.set(L.block,x<.33?ENCIERRO.perfiles[0]:x<.66?ENCIERRO.perfiles[1]:ENCIERRO.perfiles[2]);}return perfil.get(L.block);};
 const esquina=L=>Object.values(L.sides).filter(v=>v==='calle'||v==='avenida').length>=2;
 const tope=L=>Math.min(12,maxPisos(L,map),frenteDe(L)===2?3:12),piso=L=>Math.min(tope(L),Math.max(1,Math.ceil(anchoCalle(L)*ENCIERRO.min/ALTURA.piso-1e-9)));
 for(const L of lots){const T=TYPES[L.type],[a,b]=T.floors;
  if(FIJO.includes(L.type))L.floors=a+Math.floor(r()*(b-a+1));
  else L.floors=Math.max(piso(L),Math.round(tope(L)*perfilDe(L)+(hr()-.5))+(esquina(L)?1:0));
  // (2026-10-15, decisión de Miguel: un lote de 2 casillas de frente —12 m— no pasa de 3 pisos: sin ascensor, el núcleo es
  // la escalera sola, de 4 m, y al lado quedan 8 m de franja en vez de 6)
  // (el encierro de la calle, 2026-10-15: el alto no pasa el ancho de la calle a la que da el frente —ENCIERRO.max, y
  // ENCIERRO.centro en el centro de la ciudad—: con calles de 12 m, 4 pisos (6 en el centro); con avenidas de 18, 6 (9))
  L.floors=Math.min(L.floors,tope(L));}
 // el salto entre vecinos (lotes que se tocan, sin contar casas ni públicos: una casa al pie de una torre es ciudad):
 // se baja el más alto, sin pasar su mínimo
 {const own=new Map();for(const L of lots)for(let y=L.y0;y<=L.y1;y++)for(let x=L.x0;x<=L.x1;x++)own.set(y*map.W+x,L);
  const vec=new Map(lots.map(L=>[L,new Set()]));for(const [i,L] of own){for(const j of [i+1,i+map.W]){const M=own.get(j);if(M&&M!==L&&(j!==i+1||(i+1)%map.W)){vec.get(L).add(M);vec.get(M).add(L);}}}
  for(let it=0;it<6;it++){let n=0;for(const L of lots){if(FIJO.includes(L.type))continue;for(const M of vec.get(L))if(!FIJO.includes(M.type)&&L.floors-M.floors>ENCIERRO.salto){const f=Math.max(piso(L),M.floors+ENCIERRO.salto);if(f<L.floors){L.floors=f;n++;}}}if(!n)break;}}
 for(const L of lots){
  const nm=pool[k++%pool.length];
  L.name=L.type==='comisaria'?'Comisaría Central':L.type==='objetivo'?L.siteName:L.type==='hospital'?'Hospital '+nm:L.type==='colegio'?'Colegio '+nm:L.type==='biblioteca'?'Biblioteca '+nm:
   L.type==='bomberos'?'Estación de Bomberos':L.type==='hotel'?'Hotel '+nm:L.type==='casa'?'Casa '+nm:L.type==='local'?'Local '+nm:L.type==='oficinas'?(L.floors>=7?'Torre ':'Centro ')+nm:(L.floors>=6?'Torre ':r()<.5?'Edificio ':'Residencias ')+nm;}
}

// ---------- Una cuadra suelta (para el editor de edificios, /edificios) ----------
// Edificios en fila sobre una calle (de izquierda a derecha, pegados), cada uno {w, h (casillas), floors, type, fachada,
// name}; con su plano completo (buildLot: pisos, cuartos, escalera, muebles) como en la ciudad. Alrededor, plaza.
export function buildingRow(list,seed=1){const pad=2,Wc=list.reduce((a,b)=>a+b.w,0)+pad*2,Hc=Math.max(...list.map(b=>b.h))+pad*2,lots=[];let x=pad;
 for(const [i,b] of list.entries()){const x0=x,y0=pad,x1=x+b.w-1,y1=y0+b.h-1;x+=b.w;
  lots.push({id:i,block:0,x0,y0,x1,y1,w:b.w,h:b.h,wings:[{x0,y0,x1,y1,w:b.w,h:b.h,front:'S',role:'main'}],type:b.type||'vivienda',floors:b.floors||4,...(b.giro!==undefined?{giroWant:b.giro}:{}),name:b.name||'Edificio '+(i+1),fachada:b.fachada||null,area:b.w*b.h});}
 const owner=(cx,cy)=>lots.findIndex(L=>cx>=L.x0&&cx<=L.x1&&cy>=L.y0&&cy<=L.y1);
 for(const L of lots){const stat=(cx,cy,level)=>{const o=owner(cx,cy);if(o===L.id)return 'interior';if(o>=0)return level!=null&&lots[o].floors<=level?'alto':'medianera';return 'calle';};
  L.sides={};for(const sd of SIDES){const [dx,dy]=OUT[sd],cs=[];if(dx)for(let y=L.y0;y<=L.y1;y++)cs.push([dx>0?L.x1+1:L.x0-1,y]);else for(let xx=L.x0;xx<=L.x1;xx++)cs.push([xx,dy>0?L.y1+1:L.y0-1]);
   const st=cs.map(([cx,cy])=>owner(cx,cy)>=0?'medianera':'calle');L.sides[sd]=st.includes('calle')?'calle':'medianera';}
  L.front='S';L.wings[0].front='S';L.wings[0].sides=L.sides;buildLot(L,seed,stat);}
 const kind=new Uint8Array(Wc*Hc).fill(K.plaza);for(const L of lots)for(let y=L.y0;y<=L.y1;y++)for(let xx=L.x0;xx<=L.x1;xx++)kind[y*Wc+xx]=K.building;
 for(let xx=0;xx<Wc;xx++)kind[(Hc-1)*Wc+xx]=K.street;
 const map={W:Wc,H:Hc,seed,team:1,kind,blocks:[],sites:[],houses:[],hideouts:[],thiefSpawns:[],station:null,parks:[],names:null};
 return {map,plan:{lots,courts:[],isla:null,map}};}
export function facadeLots(lots,map,seed){const r=rng(mix(seed,555)),Z=Math.max(2,Math.round(Math.max(map.W,map.H)/14)),zw=map.W/Z,zh=map.H/Z,fams=Object.keys(BARRIOS),off=Math.floor(r()*fams.length);
 for(const L of lots){const zx=Math.floor((L.x0+L.x1+1)/2/zw),zy=Math.floor((L.y0+L.y1+1)/2/zh);L.barrio=fams[(zx+2*zy+off)%fams.length];L.zonaF=[zx,zy];
  const lr=rng(mix(seed,L.id,556)),prev=lots[L.id-1];let f=randomFacade(lr,{barrio:L.barrio});
  if(prev?.fachada&&prev.block===L.block&&prev.fachada.estilo===f.estilo&&prev.fachada.pintura===f.pintura)f=randomFacade(lr,{barrio:L.barrio});
  if(RESIDENCIAL.has(L.type)){if(VIDRIO_ENTERO.has(f.ventana1))f={...f,ventana1:'clave'};if(VIDRIO_ENTERO.has(f.ventana))f={...f,ventana:'piedra'};}// (A2: donde se vive, sin vidrio entero)
  L.fachada=f;}}
