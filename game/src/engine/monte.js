// LOS PASEOS POR EL MONTE (2026-11-26, Miguel: «los carros también deberían ir por las casas de las montañas… ya hay carreteras para eso y sólo
// se mueven en la ciudad»). Puro, sobre el plano. La red del monte ya está en la red vehicular (circulacion.js redVehicular: los cruces del
// monte, sus tramos con alturas y sus carriles por la derecha); faltaba que alguien la anduviera: el paseo viejo del tráfico pedía una
// rotonda al final de la avenida de afuera, y las islas ya no la tienen.
//  · salidasMonte(plan) → por cada portón de calle con camino al monte, {gate, cells, dir, nodo, paseos}: unos recorridos CERRADOS que
//    salen del portón, dan una vuelta por los caminos —sin volver sobre sus pasos: el monte no tiene puntas— y vuelven a él.
//  · un paseo: {pts: [x, alto, z]…, cum, L, nodos: [{s0, s1, id}]} —el trazo por el carril de cada tramo (a carril/2 del eje), cortado a
//    PASEO.corte m de cada cruce y unido ahí con una curva; `nodos`, los tramos del trazo que pasan por cada cruce, para ceder el paso (y, de a0 a a1, su curva y su radio, para tomarla a su velocidad)—.
// Lo usa engine/trafico.js (un vehículo que sale por el portón hace un paseo entero y vuelve a entrar).
import {redVehicular} from './circulacion.js';
export const PASEO={largo:[300,1100],porSalida:3,corte:9,zona:10,radio:{derecha:4.5,izquierda:7.5}};
function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const largoDe=pts=>{let L=0;for(let i=1;i<pts.length;i++)L+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][2]-pts[i-1][2]);return L;};
// (un pedazo de una línea quebrada, de s0 a s1 a lo largo)
function pedazo(pts,s0,s1){const out=[];let acc=0;const en=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b[0]-a[0],b[2]-a[2]);if(l<1e-6)continue;
  if(acc+l>=s0&&!out.length)out.push(en(a,b,Math.max(0,(s0-acc)/l)));if(out.length&&acc+l<s1)out.push(b);else if(out.length){out.push(en(a,b,Math.max(0,Math.min(1,(s1-acc)/l))));break;}acc+=l;}
 /* (sin puntos repetidos: un corte que cae justo en un vértice dejaba dos iguales, y de ahí no sale un rumbo) */return out.filter((p,i)=>!i||Math.hypot(p[0]-out[i-1][0],p[2]-out[i-1][2])>1e-4);}
export function salidasMonte(plan,{seed=1}={}){const I=plan?.isla;if(!I?.carreteras?.length||!plan.map)return [];
 let R;try{R=redVehicular(plan);}catch{return [];}
 const N=new Map(R.nodos.map(n=>[n.id,n])),r=rng(seed*977+13),arcos=[],desde=new Map();
 R.tramos.forEach((t,ti)=>{if(t.origen!=='monte')return;for(const s of [1,-1]){const c=R.carriles.find(c=>c.tramo===ti&&c.sentido===s&&c.k===0);if(!c)continue;
  const pts=c.puntos.map(p=>[p.x,p.h||0,p.z]),A={de:s>0?t.a:t.b,a:s>0?t.b:t.a,ti,pts,L:largoDe(pts)};if(A.L<1)continue;arcos.push(A);(desde.get(A.de)||desde.set(A.de,[]).get(A.de)).push(A);}});
 // (cuánto falta para volver al portón desde cada cruce, por la red)
 const lejosDe=w=>{const d=new Map([[w,0]]);for(let cambio=true,n=0;cambio&&n<200;n++){cambio=false;for(const A of arcos){const da=d.get(A.a);if(da==null)continue;const v=da+A.L;if(!(d.get(A.de)<=v)){d.set(A.de,v);cambio=true;}}}return d;};
 function caminar(w,dist){const camino=[],usados=new Set();let cur=w,antes=-1,L=0;const meta=PASEO.largo[0]+r()*(PASEO.largo[1]-PASEO.largo[0]);
  for(let paso=0;paso<160;paso++){const op=(desde.get(cur)||[]).filter(A=>A.ti!==antes);if(!op.length)return null;let A;
   if(L+(dist.get(cur)??1e9)>=meta){A=op.reduce((m,o)=>(dist.get(o.a)??1e9)+o.L<(dist.get(m.a)??1e9)+m.L?o:m);}// (ya dio su vuelta: por lo más corto al portón)
   else{const nuevos=op.filter(o=>!usados.has(o)),de=nuevos.length?nuevos:op;A=de[Math.floor(r()*de.length)];}
   camino.push(A);usados.add(A);L+=A.L;cur=A.a;antes=A.ti;if(cur===w&&L>150)return camino;if(L>PASEO.largo[1]*2)return null;}
  return null;}
 function trazo(camino){const pts=[],nodos=[],C=PASEO.corte;
  camino.forEach((A,i)=>{const pri=i===0,ult=i===camino.length-1,c0=pri?0:Math.min(C,A.L*.45),c1=ult?0:Math.min(C,A.L*.45),P=pedazo(A.pts,c0,A.L-c1);if(P.length<2)return;
   if(!pri&&pts.length>1){// (la curva del cruce: de donde quedó el tramo anterior a donde empieza éste, con el vértice donde se cortan los dos carriles)
    const a=pts.at(-1),o=pts.at(-2),b=P[0],q=P[1],ux=a[0]-o[0],uz=a[2]-o[2],vx=q[0]-b[0],vz=q[2]-b[2],den=ux*vz-uz*vx;let K=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
    if(Math.abs(den)>.05*Math.hypot(ux,uz)*Math.hypot(vx,vz)){const t=((b[0]-a[0])*vz-(b[2]-a[2])*vx)/den,dK=t*Math.hypot(ux,uz);if(dK>0&&dK<40)K=[a[0]+ux*t,(a[1]+b[1])/2,a[2]+uz*t];}
    const s0=largoDe(pts);let radio=null;
    // (un arco de círculo tangente a los dos carriles —el radio que cabe en el lado más corto—: curvatura pareja, el carro no se va de costado;
    // si los carriles no se cortan —siguen derecho—, una curva suave por el medio)
    {const lu=Math.hypot(ux,uz)||1,lv=Math.hypot(vx,vz)||1,u=[ux/lu,uz/lu],v=[vx/lv,vz/lv],cr=u[0]*v[1]-u[1]*v[0],la=(K[0]-a[0])*u[0]+(K[2]-a[2])*u[1],lb=(b[0]-K[0])*v[0]+(b[2]-K[2])*v[1],fi=Math.acos(Math.max(-1,Math.min(1,u[0]*v[0]+u[1]*v[1])));
     if(Math.abs(cr)>.05&&la>.5&&lb>.5){/* (a la derecha —cr > 0—, pegado a la esquina: PASEO.radio.derecha, el arco que deja el carril a su medio ancho del cordón; a la izquierda, más abierto) */const T=Math.min(la,lb,(cr>0?PASEO.radio.derecha:PASEO.radio.izquierda)*Math.tan(fi/2)),rr=T/Math.tan(fi/2),sg=Math.sign(cr),P1=[K[0]-u[0]*T,K[2]-u[1]*T],O=[P1[0]-u[1]*sg*rr,P1[1]+u[0]*sg*rr],n=Math.max(6,Math.ceil(fi*rr/.8));radio=rr;
      for(let k=0;k<=n;k++){const al=sg*fi*k/n,dx=P1[0]-O[0],dz=P1[1]-O[1];pts.push([O[0]+dx*Math.cos(al)-dz*Math.sin(al),a[1]+(b[1]-a[1])*(k+1)/(n+2),O[1]+dx*Math.sin(al)+dz*Math.cos(al)]);}}
     else for(let k=1;k<8;k++){const t=k/8,m=1-t;pts.push([m*m*a[0]+2*m*t*K[0]+t*t*b[0],a[1]+(b[1]-a[1])*t,m*m*a[2]+2*m*t*K[2]+t*t*b[2]]);}}
    pts.push(...P);const s1=largoDe(pts.slice(0,pts.length-P.length+1));nodos.push({s0:s0-PASEO.zona+C,s1:s1+PASEO.zona-C,id:A.de,a0:s0,a1:s1,radio});}
   else pts.push(...P);});
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][2]-pts[i-1][2]));
  return {pts,cum,L:cum.at(-1),nodos,cruces:camino.map(A=>A.de)};}
 const out=[];
 for(const t of R.tramos){if(t.origen!=='salida')continue;const na=N.get(t.a),nb=N.get(t.b),s=na?.salida?na:nb?.salida?nb:null;if(!s)continue;const w=s===na?t.b:t.a;
  const [gx,gy]=s.salida.split(',').map(Number),g=(I.gates||[]).find(q=>q.x===gx&&q.y===gy&&q.dir);if(!g||!desde.has(w))continue;
  const dist=lejosDe(w),paseos=[];for(let n=0;n<PASEO.porSalida*8&&paseos.length<PASEO.porSalida;n++){const c=caminar(w,dist);if(c){const T=trazo(c);if(T.pts.length>3)paseos.push(T);}}
  if(paseos.length)out.push({gate:[g.x,g.y],cells:g.cells||[[g.x,g.y]],dir:g.dir,avenida:(g.ancho||2)>=3,nodo:w,paseos});}
 return out;}
