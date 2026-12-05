// EL REPARTO DE CADA PISO EN APARTAMENTOS (2026-12-03, Miguel: «mira todos los pisos… valida si el espacio que se le está dando a los
// apartamentos es coherente… sacar las mejores formas… cuántos caben por piso dependiendo lo grande del edificio… apartamentos grandes, así
// sea dos o tres por piso… bien organizaditos, con su puerta»).
// Hasta hoy el plano partía cada franja en apartamentos chicos y engine/agrandar.js los iba uniendo de a pares con reglas locales (el vecino
// con más pared, la punta del pasillo): salían formas que se enroscaban alrededor del núcleo, con muescas, y fondos de depósitos comunes
// que nadie usaba (un piso de 144 m² con un apartamento de 72). Aquí, sobre el piso ya agrandado, se reparte DE UNA VEZ:
//   · las PIEZAS: cada zona del piso (de un apartamento o común: depósitos, ropas) y el pasillo, partido en tramos donde cambia lo que tiene
//     al lado; el RELLANO frente a la puerta de la escalera es fijo —ahí llega el tramo que sube y de ahí sale el siguiente—;
//   · CUÁNTOS: por el área libre del piso (REPARTO.areas): uno, dos, tres o cuatro, de ~75 a ~130 m² cada uno;
//   · cada apartamento es una sola pieza conexa, tiene ventanas (REPARTO.luz m de ventana del plano), mide REPARTO.minimo o más y toca la
//     circulación —el rellano y los tramos de pasillo que quedan, unidos al rellano— en un tramo recto donde cabe su puerta;
//   · entre los repartos posibles, el de mejores formas (un rectángulo; a lo sumo una L: REPARTO.peso.esquina por cada esquina de más),
//     tamaños parejos y el menor pasillo. Se busca con varios arranques y mejora local, con el azar fijo por lote y piso.
// Lo aplica sobre el plano: cada pieza a su apartamento (zona abierta: engine/grafo-muros.js no pone muro adentro), el pasillo que sobra
// adentro de los apartamentos, una puerta de entrada por apartamento en el medio de su tramo recto con la circulación, y lv.units nuevas
// (n = piso·100 + orden). La planta baja, la mansarda y los pisos sin escalera no se tocan. Devuelve cuántos pisos repartió.
import {PUERTA,MINIMO,VIDRIO} from './medidas.js';
import {vidrioDe} from './luz.js';
import {LUGAR_FIJO} from './entrega.js';

export const REPARTO={on:true,areas:[160,300,420],minimo:60,luz:1,iter:50,arranques:5,cortes:4,
 peso:{n:80,esquina:14,balance:8,pasillo:.35,alargado:10,contacto:2,luz:20}};
// (luz: por cada m² de vidrio que le falta a un apartamento para la norma —MINIMO.luz de su piso—, con lo más que pueden dar sus
// ventanas —engine/luz.js luzJusta las sube a ventanal o a piedra clave—. 2026-12-05, revisión de Neon, medido en las ciudades 1 a 3: el
// reparto aceptaba cualquier apartamento con 1 m de ventana y 69, 75 y 70 quedaban bajo la norma —el peor, 84 m² con una ventana: 2,25 m²
// de vidrio contra 10,5—; sin el reparto eran 33, 47 y 37. No es un tope: un piso que no llega de ninguna forma igual se reparte)
const G=.5;// (m: la celda de la grilla con que se miden las formas; el plano cae en medios metros)

const rng=s=>{let n=s>>>0;return ()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};};
const cuantosPara=A=>1+REPARTO.areas.filter(a=>A>=a).length;

// el rellano: frente a la puerta de la escalera, del ancho del núcleo y hasta 2 m de fondo (como engine/agrandar.js con un solo apartamento)
function rellanoDe(lv){const dn=(lv.doors||[]).filter(d=>typeof d.a==='string'&&typeof d.b==='string'&&(d.a==='pasillo'||d.b==='pasillo'));
 // (con ascensor —ASCENSOR.on, 6 pisos o más— el núcleo tiene dos puertas al pasillo, la del ascensor y la de la escalera, en la misma cara: el
 // rellano sale de la de la escalera y, del ancho del núcleo, recibe también al ascensor. 2026-12-05, revisión de Neon: con ascensores
 // prendidos, los 5 pisos altos del único edificio de 6 de la ciudad 1 quedaban sin reparto)
 const d=dn.length===1?dn[0]:dn.find(d=>d.a==='escalera'||d.b==='escalera');if(!d||!lv.core)return null;
 const core=lv.core,h=Math.abs(d.y0-d.y1)<1e-6,at=h?d.y0:d.x0,mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;
 const dir=(h?core.y+core.h/2:core.x+core.w/2)<at?1:-1;
 // (de fondo, hasta 2 m o lo que haya de pasillo, rellano o pieza, hacia afuera del núcleo)
 const lo=h?core.x:core.y,hi=h?core.x+core.w:core.y+core.h,D=2;
 const r=h?{x:lo,y:dir>0?at:at-D,w:hi-lo,h:D}:{x:dir>0?at:at-D,y:lo,w:D,h:hi-lo};return {r,puerta:d,mx,my};}

export function repartirPisos(bp){const R={pisos:0,aptos:0,porN:{}};if(!REPARTO.on)return R;const cache=new Map();
 for(const L of bp.lots){if(!L.levels)continue;
  for(const lv of L.levels){if(!lv.level||lv.level>=L.floors||!lv.units?.length||!lv.core)continue;
   const hecho=repartirPiso(L,lv,cache);if(hecho){R.pisos++;R.aptos+=hecho;R.porN[hecho]=(R.porN[hecho]||0)+1;}else (R.sin||(R.sin=[])).push(`L${L.id}-${lv.level}`);}}/* (sin: los pisos que quedaron como los dejó engine/agrandar.js —ningún reparto cumplía—) */
 return R;}

function repartirPiso(L,lv,cache){const rel0=rellanoDe(lv);if(!rel0)return 0;
 const xs=L.parts.flatMap(p=>[p.x,p.x+p.w]),ys=L.parts.flatMap(p=>[p.y,p.y+p.h]),X0=Math.min(...xs),Y0=Math.min(...ys),NX=Math.round((Math.max(...xs)-X0)/G),NY=Math.round((Math.max(...ys)-Y0)/G);
 const ci=(x,y)=>Math.round((y-Y0)/G)*NX+Math.round((x-X0)/G);// (la celda cuyo rincón de arriba a la izquierda es x,y)
 const celdas=r=>{const out=[];for(let y=Math.round((r.y-Y0)/G);y<Math.round((r.y+r.h-Y0)/G);y++)for(let x=Math.round((r.x-X0)/G);x<Math.round((r.x+r.w-X0)/G);x++)if(x>=0&&y>=0&&x<NX&&y<NY)out.push(y*NX+x);return out;};
 // ---- las piezas ----
 const due=new Int16Array(NX*NY).fill(-1);// -1 nada, -2 rellano, -3 núcleo
 for(const k of celdas(lv.core))due[k]=-3;
 const piezas=[];
 for(const q of lv.rooms){const cs=celdas(q).filter(k=>due[k]===-1);if(!cs.length)continue;const id=piezas.length;for(const k of cs)due[k]=id;piezas.push({id,q,cs,pas:false,area:cs.length*G*G});}
 // (el rellano: lo que de su rectángulo no es una zona ni el núcleo)
 for(const k of celdas(rel0.r))if(due[k]===-1)due[k]=-2;
 // (el pasillo, en tramos: se corta donde cambia la pieza que tiene al lado, y a lo sumo cada 4 m)
 for(const c of lv.corridor||[]){const horiz=c.w>=c.h,cs=celdas(c).filter(k=>due[k]===-1);if(!cs.length)continue;
  const largo=k=>horiz?k%NX:Math.floor(k/NX),lado=k=>{const v=[];for(const d of horiz?[-NX,NX]:[-1,1]){const j=k+d;v.push(j>=0&&j<NX*NY?due[j]:-1);}return v.join(',');};
  const porL=new Map();for(const k of cs){const l=largo(k);(porL.get(l)||porL.set(l,[]).get(l)).push(k);}
  const ls=[...porL.keys()].sort((a,b)=>a-b);let tramo=[],firma=null,l0=null;
  const cerrar=()=>{if(!tramo.length)return;const id=piezas.length;for(const k of tramo)due[k]=id;piezas.push({id,q:null,cs:tramo,pas:true,area:tramo.length*G*G});tramo=[];};
  for(const l of ls){const ks=porL.get(l),f=[...new Set(ks.map(lado))].sort().join('|');if(firma!==null&&(l-l0)*G>=2&&(f!==firma||(l-l0)*G>=4)){cerrar();l0=l;}if(l0===null)l0=l;firma=f;tramo.push(...ks);}cerrar();}
 // (un tramo de pasillo de menos de 1,5 m de ancho o de largo pegado al rellano es parte del rellano: si no, quedaba una franja suelta)
 {const toca=p=>p.cs.some(k=>{const x=k%NX;return [x>0?k-1:-1,x<NX-1?k+1:-1,k-NX,k+NX].some(j=>j>=0&&j<NX*NY&&due[j]===-2);});
  for(let v=0;v<3;v++)for(let i=piezas.length-1;i>=0;i--){const p=piezas[i];if(!p.pas)continue;let x0=1e9,y0=1e9,x1=-1,y1=-1;for(const k of p.cs){const x=k%NX,y=(k-x)/NX;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
   if(Math.min(x1-x0+1,y1-y0+1)*G<1.5&&toca(p)){for(const k of p.cs)due[k]=-2;piezas.splice(i,1);}}
  piezas.forEach((p,i)=>{p.id=i;for(const k of p.cs)due[k]=i;});}
 if(piezas.length<1)return 0;
 const P=piezas.length;
 // vecinos entre piezas y contacto con el rellano (en metros de borde)
 const vec=piezas.map(()=>new Map()),conRel=new Float64Array(P);
 for(let k=0;k<NX*NY;k++){const a=due[k];if(a<0&&a!==-2)continue;const x=k%NX;
  for(const j of [x+1<NX?k+1:-1,k+NX<NX*NY?k+NX:-1]){if(j<0)continue;const b=due[j];if(a===b)continue;
   if(a>=0&&b>=0){vec[a].set(b,(vec[a].get(b)||0)+G);vec[b].set(a,(vec[b].get(a)||0)+G);}
   else if(a>=0&&b===-2)conRel[a]+=G;else if(a===-2&&b>=0)conRel[b]+=G;}}
 // la luz de cada pieza: las ventanas del plano (no las de la escalera) cuyo lado de adentro es de ella
 const luz=new Float64Array(P),vid=new Float64Array(P);
 for(const w of lv.windows||[]){if(w.escalera||w.shop)continue;const h=Math.abs(w.y0-w.y1)<1e-6,len=Math.hypot(w.x1-w.x0,w.y1-w.y0),mx=(w.x0+w.x1)/2,my=(w.y0+w.y1)/2;
  for(const s of [-1,1]){const px=h?mx:mx+s*G/2,py=h?my+s*G/2:my,cx=Math.floor((px-X0)/G),cy=Math.floor((py-Y0)/G);if(cx<0||cy<0||cx>=NX||cy>=NY)continue;const a=due[cy*NX+cx];if(a>=0){luz[a]+=len;vid[a]+=Math.max(vidrioDe(L,lv,w),VIDRIO.ventana.clave);break;}}}/* (vid: lo más que da esa ventana —la de piedra clave o lo que ya tiene—) */
 const Afree=piezas.reduce((s,p)=>s+p.area,0),Nobj=Math.max(1,Math.min(cuantosPara(Afree),piezas.filter(p=>luz[p.id]>0).length));
 // ---- la puntuación de un reparto: lab[pieza] = grupo (0..n-1) o -1 (circulación: sólo tramos de pasillo) ----
 const W=REPARTO.peso;
 // (de qué pieza de circulación es cada celda: el rellano va al plano en rectángulos —aplicar()— y cada tramo es uno; la puerta de entrada
 // cae entera frente a UNO —2026-12-05: centrada en la junta del rellano con un tramo, el plano decía que no daba a ningún pasillo y el
 // apartamento quedaba sin llegada: validar-ciudad, 5 edificios en la ciudad 1—)
 const relRect=new Int16Array(NX*NY).fill(-1);rectangulos([...due.keys()].filter(k=>due[k]===-2),NX).forEach(([x,y,w,h],i)=>{for(let j=0;j<h;j++)for(let a=0;a<w;a++)relRect[(y+j)*NX+x+a]=i;});
 const circDe=k=>due[k]===-2?'r'+relRect[k]:'t'+due[k];
 const marca=new Int16Array(NX*NY);
 function puntuar(lab,n){
  // la circulación: los tramos marcados, unidos al rellano
  const circ=new Uint8Array(P);for(let i=0;i<P;i++)if(lab[i]===-1)circ[i]=1;
  {const vis=new Uint8Array(P),cola=[];for(let i=0;i<P;i++)if(circ[i]&&conRel[i]>0){vis[i]=1;cola.push(i);}while(cola.length){const i=cola.pop();for(const j of vec[i].keys())if(circ[j]&&!vis[j]){vis[j]=1;cola.push(j);}}
   for(let i=0;i<P;i++)if(circ[i]&&!vis[i])return Infinity;}
  let pen=0,areas=[];let claveC='';for(let i=0;i<P;i++)if(lab[i]===-1)claveC+=i+',';
  for(let g=0;g<n;g++){const ps=[];for(let i=0;i<P;i++)if(lab[i]===g)ps.push(i);if(!ps.length)return Infinity;
   // (lo de cada grupo depende de sus piezas y de la circulación: se recuerda —en la búsqueda los mismos grupos vuelven mil veces—)
   const clave=n+'|'+ps.join(',')+'|'+claveC;let e=memo.get(clave);
   if(!e){e=evaluarGrupo(ps,lab,g,n);memo.set(clave,e);}
   if(e.pen===Infinity)return Infinity;pen+=e.pen;areas.push(e.A);}
  const m=areas.reduce((a,b)=>a+b,0)/n;pen+=W.balance*(Math.max(...areas)-Math.min(...areas))/m;
  let pas=0;for(let i=0;i<P;i++)if(lab[i]===-1)pas+=piezas[i].area;pen+=W.pasillo*pas;
  pen+=W.n*Math.abs(n-Nobj);return pen;}
 const memo=new Map();
 function evaluarGrupo(ps,lab,g,n){let pen=0;
   {const en=new Set(ps),vis=new Set([ps[0]]),cola=[ps[0]];while(cola.length){const i=cola.pop();for(const j of vec[i].keys())if(en.has(j)&&!vis.has(j)){vis.add(j);cola.push(j);}}if(vis.size!==ps.length)return {pen:Infinity};}
   let A=0,Az=0,lz=0,vz=0;for(const i of ps){A+=piezas[i].area;if(!piezas[i].pas)Az+=piezas[i].area;lz+=luz[i];vz+=vid[i];}if(lz<REPARTO.luz)return {pen:Infinity};pen+=W.luz*Math.max(0,Az*MINIMO.luz-vz);/* (Az: sin los tramos de pasillo que absorbe —no piden ventana—; contándolos, absorber un pasillo costaba luz y quedaban tramos sueltos sin salida: medido en validar-ciudad, 5 edificios con cuartos sin llegada en vez de 1) */
   if(n>1&&A<REPARTO.minimo-1e-6)return {pen:Infinity};/* (con varios en el piso, ninguno chico —el mismo mínimo de engine/agrandar.js, que mide validar-unidades—) */
   const run=contactoRecto(ps,lab);if(run<PUERTA.cuarto+.6)return {pen:Infinity};pen+=W.contacto*Math.max(0,2-run);
   const {esquinas,ax,ay}=forma(ps,0);pen+=W.esquina*Math.max(0,esquinas-4)/2;const lar=Math.max(ax,ay)/Math.max(1e-6,Math.min(ax,ay));if(lar>2.6)pen+=W.alargado*(lar-2.6);
   return {pen,A};}
 function forma(ps,g){let x0=1e9,y0=1e9,x1=-1,y1=-1;for(const i of ps)for(const k of piezas[i].cs){marca[k]=g+1;const x=k%NX,y=(k-x)/NX;if(x<x0)x0=x;if(y<y0)y0=y;if(x>x1)x1=x;if(y>y1)y1=y;}
  const en=(x,y)=>x>=0&&y>=0&&x<NX&&y<NY&&marca[y*NX+x]===g+1;let esq=0;
  for(let y=y0;y<=y1+1;y++)for(let x=x0;x<=x1+1;x++){const a=en(x-1,y-1),b=en(x,y-1),c=en(x-1,y),d=en(x,y),s=a+b+c+d;if(s===1||s===3)esq++;else if(s===2&&a===d)esq+=2;}
  for(const i of ps)for(const k of piezas[i].cs)marca[k]=0;return {esquinas:esq,ax:(x1-x0+1)*G,ay:(y1-y0+1)*G};}
 function contactoRecto(ps,lab){const en=new Set(ps),esCirc=k=>k>=0&&k<NX*NY&&(due[k]===-2||due[k]>=0&&lab[due[k]]===-1);const segs=new Map();
  for(const i of ps)for(const k of piezas[i].cs){const x=k%NX,y=(k-x)/NX;
   for(const [dx,dy,o] of [[1,0,'v'],[-1,0,'v'],[0,1,'h'],[0,-1,'h']]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=NX||ny>=NY)continue;if(!esCirc(ny*NX+nx))continue;
    const linea=o==='v'?(dx>0?x+1:x):(dy>0?y+1:y),pos=o==='v'?y:x,key=o+linea+(o==='v'?dx:dy)+'p'+i+circDe(ny*NX+nx);(segs.get(key)||segs.set(key,[]).get(key)).push(pos);}}/* (por pieza: la puerta no cruza la junta entre dos zonas —quedaba una astilla de tabique—) */
  let mejor=0;for(const v of segs.values()){v.sort((a,b)=>a-b);let r=1;for(let j=1;j<=v.length;j++){if(j<v.length&&v[j]===v[j-1]+1)r++;else{mejor=Math.max(mejor,r);r=1;}}}return mejor*G;}
 // ---- la búsqueda ----
 const sig=JSON.stringify([NX,NY,piezas.map(p=>p.cs[0]+':'+p.cs.length+(p.pas?'p':'')),[...luz].map(v=>v.toFixed(1)),[...vid].map(v=>v.toFixed(2)),[...conRel]]);
 let mejor=cache.get(sig);
 if(!mejor){const r=rng(L.id*7919+lv.level*104729+17);mejor={pen:Infinity,lab:null,n:0};
  const cent=piezas.map(p=>{let sx=0,sy=0;for(const k of p.cs){sx+=k%NX;sy+=Math.floor(k/NX);}return [sx/p.cs.length,sy/p.cs.length];});
  // mejora local: cada pieza prueba los grupos de sus vecinas (y los tramos, la circulación); se queda con lo que no empeora
  const mejorar=(lab,n,pen)=>{for(let it=0;it<REPARTO.iter*P;it++){const i=Math.floor(r()*P),cand=new Set();for(const j of vec[i].keys())cand.add(lab[j]);if(piezas[i].pas)cand.add(-1);else cand.delete(-1);cand.delete(lab[i]);if(!cand.size)continue;
    const c=[...cand][Math.floor(r()*cand.size)],v=lab[i];lab[i]=c;const p2=puntuar(lab,n);if(p2<=pen)pen=p2;else lab[i]=v;}return pen;};
  const probar=(lab,n)=>{const pen=mejorar(lab,n,puntuar(lab,n));if(pen<mejor.pen)mejor={pen,lab:Int8Array.from(lab),n};};
  // LOS CORTES RECTOS (2026-12-03, afinar: la búsqueda al azar no siempre encontraba el rectángulo —el mismo edificio salía en Z en una
  // ciudad y bien en otra—): las zonas en orden a lo ancho o a lo largo del piso, partidas en n tramos (para tres, también un corte y
  // después otro en uno de los lados, en el otro sentido); de los cortes válidos, los mejores arrancan la mejora local
  const zonas=piezas.filter(p=>!p.pas).map(p=>p.id),todas=piezas.map(p=>p.id);/* (dos variantes: los tramos de pasillo como circulación, o repartidos por el mismo corte —si no, el pasillo del medio partía en dos al de un lado—) */
  for(let n=Math.min(Nobj+1,4);n>=2;n--){const cands=[];
   for(const base of [zonas,todas]){const por=ax=>[...base].sort((a,b)=>cent[a][ax]-cent[b][ax]||cent[a][1-ax]-cent[b][1-ax]);
   const armar=grupos=>{const lab=new Int8Array(P).fill(-1);grupos.forEach((g,k)=>{for(const i of g)lab[i]=k;});const pen=puntuar(lab,n);if(isFinite(pen))cands.push({pen,lab});};
   for(const ax of [0,1]){const o=por(ax);
    if(n===2)for(let k=1;k<o.length;k++)armar([o.slice(0,k),o.slice(k)]);
    // (la esquina: uno ocupa un cuadrante —de un corte a lo ancho y otro a lo largo— y el otro, el resto en L)
    if(n===2&&ax===0){const cx=[...new Set(base.map(i=>cent[i][0]))].sort((a,b)=>a-b),cy=[...new Set(base.map(i=>cent[i][1]))].sort((a,b)=>a-b);
     for(let a1=1;a1<cx.length;a1++)for(let b1=1;b1<cy.length;b1++){const X=(cx[a1-1]+cx[a1])/2,Y=(cy[b1-1]+cy[b1])/2;
      for(const [sx,sy] of [[1,1],[1,-1],[-1,1],[-1,-1]]){const A=base.filter(i=>(cent[i][0]-X)*sx>0&&(cent[i][1]-Y)*sy>0);if(A.length&&A.length<base.length)armar([A,base.filter(i=>!A.includes(i))]);}}}
    if(n===3){for(let k=1;k<o.length;k++)for(let m=k+1;m<o.length;m++)armar([o.slice(0,k),o.slice(k,m),o.slice(m)]);
     for(let k=1;k<o.length;k++)for(const [lado,resto] of [[o.slice(0,k),o.slice(k)],[o.slice(k),o.slice(0,k)]]){const o2=[...lado].sort((a,b)=>cent[a][1-ax]-cent[b][1-ax]);for(let m=1;m<o2.length;m++)armar([o2.slice(0,m),o2.slice(m),resto]);}}}}
   cands.sort((a,b)=>a.pen-b.pen);for(const c of cands.slice(0,REPARTO.cortes))probar(c.lab,n);}
  for(let n=Math.min(Nobj+1,4);n>=1;n--)for(let a=0;a<REPARTO.arranques;a++){
   // arranque al azar: n semillas con luz, lejos entre sí; crece el más chico por sus vecinos; los tramos de pasillo, a la circulación
   const lab=new Int8Array(P).fill(-2);for(let i=0;i<P;i++)if(piezas[i].pas)lab[i]=-1;
   const conLuz=piezas.filter(p=>!p.pas&&luz[p.id]>0).map(p=>p.id);if(conLuz.length<n)break;
   const sem=[conLuz[Math.floor(r()*conLuz.length)]];while(sem.length<n){let b=-1,bd=-1;for(const i of conLuz){if(sem.includes(i))continue;const d=Math.min(...sem.map(s=>Math.hypot(cent[i][0]-cent[s][0],cent[i][1]-cent[s][1])))*(.8+.4*r());if(d>bd){bd=d;b=i;}}sem.push(b);}
   const area=new Float64Array(n);sem.forEach((s,g)=>{lab[s]=g;area[g]=piezas[s].area;});
   for(let it=0;it<P*3;it++){let gmin=-1;for(let g=0;g<n;g++){const front=[];for(let i=0;i<P;i++)if(lab[i]===g)for(const j of vec[i].keys())if(lab[j]===-2)front.push(j);if(front.length&&(gmin<0||area[g]<area[gmin]))gmin=g;}
    if(gmin<0)break;const f=[];for(let i=0;i<P;i++)if(lab[i]===gmin)for(const j of vec[i].keys())if(lab[j]===-2)f.push(j);const j=f[Math.floor(r()*f.length)];lab[j]=gmin;area[gmin]+=piezas[j].area;}
   // (las zonas sin tocar a nadie —encerradas por pasillo—: al grupo 0)
   for(let i=0;i<P;i++)if(lab[i]===-2)lab[i]=0;
   probar(lab,n);}
  cache.set(sig,mejor);}
 if(!isFinite(mejor.pen))return 0;
 aplicar(L,lv,piezas,mejor,{X0,Y0,NX,NY,due,rel:rel0.r,circDe});
 return mejor.n;}

// ---- aplicar el reparto al plano ----
function aplicar(L,lv,piezas,{lab,n},{X0,Y0,NX,NY,due,rel,circDe}){
 let idNuevo=Math.max(0,...lv.rooms.map(q=>q.id))+1;const ids=new Set(lv.rooms.map(q=>q.id));
 // (los grupos, en orden: por su centro, de adelante hacia atrás y de izquierda a derecha)
 const cen=g=>{let sx=0,sy=0,c=0;for(const p of piezas)if(lab[p.id]===g)for(const k of p.cs){sx+=k%NX;sy+=Math.floor(k/NX);c++;}return [sx/c,sy/c];};
 const orden=[...Array(n).keys()].sort((a,b)=>{const A=cen(a),B=cen(b);return A[1]-B[1]||A[0]-B[0];}),numero=g=>lv.level*100+orden.indexOf(g)+1;
 // las piezas: cada zona a su apartamento; los tramos de pasillo adentro de un apartamento, zonas nuevas; los demás, el pasillo
 const pasillo=rectangulos([...due.keys()].filter(k=>due[k]===-2),NX).map(([x,y,w,h])=>({x:X0+x*G,y:Y0+y*G,w:w*G,h:h*G}));// (el rellano, con lo que se le pegó)
 const dentro=(f,q)=>f.x<q.x+q.w-.01&&f.x+(f.w||0)>q.x+.01&&f.y<q.y+q.h-.01&&f.y+(f.h||0)>q.y+.01;
 for(const p of piezas){const g=lab[p.id];
  const rect=()=>{let x0=1e9,y0=1e9,x1=-1,y1=-1;for(const k of p.cs){const x=k%NX,y=(k-x)/NX;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return {x:X0+x0*G,y:Y0+y0*G,w:(x1-x0+1)*G,h:(y1-y0+1)*G};};
  if(p.pas){if(g<0)pasillo.push(rect());else{const q={id:idNuevo++,type:'hall',...rect(),unit:numero(g),abierto:true,absorbido:'pasillo'};lv.rooms.push(q);p.q=q;}continue;}
  const q=p.q,antes=q.unit;q.unit=numero(g);q.abierto=true;
  // (lo que era común —el cuarto de ropas, un depósito—: una zona más, sin lo suyo adentro)
  if(antes==null){q.absorbido=q.absorbido||q.type;q.type='hall';lv.furniture=(lv.furniture||[]).filter(f=>!dentro(f,q));}
  // (el apartamento se entrega vacío —engine/entrega.js—: lo suelto —la cama, el armario, el sofá— tapaba los vanos nuevos entre sus zonas;
  // queda lo de obra)
  else lv.furniture=(lv.furniture||[]).filter(f=>LUGAR_FIJO.has(f.kind)||!dentro(f,q));}
 // (el pasillo: los tramos que quedan, en rectángulos —los de un mismo tramo vienen enteros—)
 lv.corridor=pasillo;
 // las puertas: quedan las de la escalera y los vanos de adentro de un mismo apartamento; se van las demás de las zonas de este piso
 const unidadDe=new Map(lv.rooms.map(q=>[q.id,q.unit]));
 lv.doors=(lv.doors||[]).filter(d=>{const na=typeof d.a==='number'&&ids.has(d.a),nb=typeof d.b==='number'&&ids.has(d.b);if(!na&&!nb)return true;if(na&&nb)return unidadDe.get(d.a)!=null&&unidadDe.get(d.a)===unidadDe.get(d.b);return false;});
 // la entrada de cada apartamento: en el tramo recto más largo contra la circulación, lo más al centro que no tape un mueble
 const esCirc=k=>k>=0&&k<NX*NY&&(due[k]===-2||due[k]>=0&&lab[due[k]]===-1);
 for(let g=0;g<n;g++){const segs=new Map();
  for(const p of piezas){if(lab[p.id]!==g)continue;for(const k of p.cs){const x=k%NX,y=(k-x)/NX;
   for(const [dx,dy,o] of [[1,0,'v'],[-1,0,'v'],[0,1,'h'],[0,-1,'h']]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=NX||ny>=NY||!esCirc(ny*NX+nx))continue;
    const linea=o==='v'?(dx>0?x+1:x):(dy>0?y+1:y),pos=o==='v'?y:x,key=o+':'+linea+':'+(o==='v'?dx:dy)+':'+p.id+':'+circDe(ny*NX+nx);(segs.get(key)||segs.set(key,[]).get(key)).push({pos,p});}}}
  let best=null;for(const [key,v] of segs){v.sort((a,b)=>a.pos-b.pos);let i0=0;for(let j=1;j<=v.length;j++){if(j<v.length&&v[j].pos===v[j-1].pos+1)continue;const run=v.slice(i0,j);if(!best||run.length>best.run.length)best={key,run};i0=j;}}
  if(!best)continue;const [o,lineaS,sgS]=best.key.split(':'),linea=+lineaS,sg=+sgS,an=PUERTA.cuarto,a0=best.run[0].pos*G,a1=(best.run.at(-1).pos+1)*G;
  const f=o==='v'?X0+linea*G:Y0+linea*G,base=o==='v'?Y0:X0,mid=base+(a0+a1)/2;
  // (lo libre: 1,2 m hacia adentro del apartamento —el lado opuesto a la circulación—)
  const caja=c=>{const b0=c-an/2-.1,b1=c+an/2+.1,d0=sg>0?f-1.2:f,d1=sg>0?f:f+1.2;return o==='v'?{x0:d0,x1:d1,z0:b0,z1:b1}:{x0:b0,x1:b1,z0:d0,z1:d1};};
  const choca=r=>(lv.furniture||[]).some(m=>m.x<r.x1&&m.x+(m.w||0)>r.x0&&m.y<r.z1&&m.y+(m.h||0)>r.z0);
  const M=.3,ops=[];/* (M: de cada punta del tramo —el grosor de la fachada, 25 cm, o el de un tabique—) */for(let c=base+a0+an/2+M;c<=base+a1-an/2-M+1e-6;c+=.1)ops.push(c);ops.sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid));let c=ops.find(c=>!choca(caja(c)))??mid;
  if(choca(caja(c))){const r=caja(c);lv.furniture=lv.furniture.filter(m=>!(m.x<r.x1&&m.x+(m.w||0)>r.x0&&m.y<r.z1&&m.y+(m.h||0)>r.z0));}
  // (la zona del lado del apartamento en ese punto)
  const pc=Math.floor((c-base)/G),kIn=o==='v'?pc*NX+(sg>0?linea-1:linea):(sg>0?linea-1:linea)*NX+pc,pz=piezas[due[kIn]]??best.run[0].p,q=pz.q,nn=numero(g);
  lv.doors.push({...(o==='v'?{x0:f,y0:c-an/2,x1:f,y1:c+an/2}:{x0:c-an/2,y0:f,x1:c+an/2,y1:f}),a:q.id,b:'pasillo',street:false,core:false,wide:false,bay:false,stair:false,hoja:true,abierta:false,entrada:true,numero:String(nn),etiqueta:'Apto '+nn});}
 // las unidades
 lv.units=orden.map(g=>{const nn=numero(g),qs=lv.rooms.filter(q=>q.unit===nn),x0=Math.min(...qs.map(q=>q.x)),y0=Math.min(...qs.map(q=>q.y)),x1=Math.max(...qs.map(q=>q.x+q.w)),y1=Math.max(...qs.map(q=>q.y+q.h));return {n:nn,x:x0,y:y0,w:x1-x0,h:y1-y0};});}

// celdas (índices en una grilla de nx columnas) → rectángulos [x, y, w, h] en celdas: por filas, y cada tramo de fila se junta con el de
// abajo si es igual
function rectangulos(cs,nx){const set=new Set(cs),usado=new Set(),out=[];for(const k of [...cs].sort((a,b)=>a-b)){if(usado.has(k))continue;const x=k%nx,y=(k-x)/nx;
 let w=1;while(set.has(k+w)&&!usado.has(k+w)&&(x+w)<nx)w++;let h=1;for(;;){let ok=true;for(let i=0;i<w;i++)if(!set.has(k+h*nx+i)||usado.has(k+h*nx+i)){ok=false;break;}if(!ok)break;h++;}
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)usado.add(k+j*nx+i);out.push([x,y,w,h]);}return out;}
