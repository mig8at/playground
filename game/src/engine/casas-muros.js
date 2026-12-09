// LAS PAREDES QUE SE PINTAN DE LAS CASAS DEL MONTE (2026-11-24, Miguel: «quiero que también hagas lo mismo con las casas: que quede la
// casa en un plano»). Las casas tienen su plano en sus propias coordenadas (engine/hogar.js, armado en engine/vivienda.js planHouse):
// cada cara de afuera que arma planHouse —exteriores: su eje, la línea de su cara, hacia dónde da, su tramo y su piso— se vuelve una pared
// como las de la ciudad (engine/muros.js): {id, numero, clase:'exterior', lote:'c<i>', casa, codigo (su cara), nivel, ancho, alto, huecos,
// c, n, y0, sale}. Sus huecos: cada ventana y cada puerta que cae en ella, con lo que ocupa —ext: el marco y los postigos a los lados— y el
// alféizar y el dintel. Al mundo, como las pone lib/vivienda3d.js: x = h.x + lx·cos + lz·sin, z = h.z − lx·sin + lz·cos.
// El número, de 10 cifras como los de la ciudad: la «cuadra» 901… (las casas, de a cien), la casa dentro de ella, el piso y la pared.
// Puro.
import {planHouse,MARCO} from './vivienda.js';
import {entregaCasa} from './entrega.js';
import {GRAFITI,lienzoDe,mascaraDe,deTexto,huellaDePared} from './grafiti.js';
import {esPintable} from './muros.js';

const r3=v=>Math.round(v*1000)/1000,dos=(n,k)=>String(n).padStart(k,'0');
export const CASA_HUECO={alfeizar:.08,dintel:.12},CASA_ADENTRO={alto:2.6};
const LADO={N:'norte',S:'sur',E:'este',W:'oeste'};

// Las paredes de una casa (c: la de bp.isla.casas, i su lugar).
export function paredesDeCasa(c,i){if(!c?.spec)return [];const P=planHouse(entregaCasa(c.spec)),ry=c.ry||0,co=Math.cos(ry),si=Math.sin(ry),y0c=c.nivel||0;
 const W=(x,z)=>({x:c.x+x*co+z*si,z:c.z-x*si+z*co}),N=(nx,nz)=>[r3(nx*co+nz*si),r3(-nx*si+nz*co)];
 // (los tramos de una misma cara y piso, pegados, son una pared)
 const ex=[...(P.exteriores||[])].sort((a,b)=>a.axis.localeCompare(b.axis)||a.out-b.out||a.at-b.at||a.y0-b.y0||a.a0-b.a0),juntas=[];
 for(const e of ex){const at=e.cara?e.at:e.at+e.out*.1,u=juntas[juntas.length-1];if(u&&u.axis===e.axis&&u.out===e.out&&Math.abs(u.at-at)<.01&&Math.abs(u.y0-e.y0)<.01&&Math.abs(u.a1-e.a0)<.02){u.a1=Math.max(u.a1,e.a1);continue;}juntas.push({...e,at,adentro:e.dentro});}
 const caras=new Map(),out=[],porPiso=new Map();
 for(const e of juntas){const n=e.axis==='x'?N(0,e.out):N(e.out,0),lado=Math.abs(n[0])>Math.abs(n[1])?(n[0]>0?'E':'W'):(n[1]>0?'S':'N'),kc=e.axis+'|'+e.out+'|'+e.at.toFixed(2);
  if(!caras.has(kc))caras.set(kc,{lado,k:[...caras.values()].filter(v=>v.lado===lado).length});const cara=caras.get(kc),codigo=lado+cara.k;
  const p0=e.axis==='x'?W(e.a0,e.at):W(e.at,e.a0),p1=e.axis==='x'?W(e.a1,e.at):W(e.at,e.a1),C={x:r3((p0.x+p1.x)/2),z:r3((p0.z+p1.z)/2)},ancho=r3(e.a1-e.a0),alto=r3(e.y1-e.y0);
  if(ancho<.5||alto<.5)continue;const ryw=Math.atan2(n[0],n[1]),T=[Math.cos(ryw),-Math.sin(ryw)],uDe=p=>(p.x-C.x)*T[0]+(p.z-C.z)*T[1]+ancho/2;
  const huecos=[];for(const o of P.openings||[]){if(o.inner||o.axis!==e.axis||o.out!==e.out||Math.abs(o.at-e.at)>.25)continue;if(o.c<e.a0-.01||o.c>e.a1+.01)continue;const y0o=o.y0-e.y0,y1o=o.y0+o.h-e.y0;if(y1o<=0||y0o>=alto)continue;
   const P_=e.axis==='x'?W(o.c,e.at):W(e.at,o.c),uc=uDe(P_),half=o.ext??o.w/2+MARCO.ventana;
   huecos.push({u0:r3(Math.max(0,uc-half)),u1:r3(Math.min(ancho,uc+half)),y0:r3(Math.max(0,y0o-(o.kind==='window'?CASA_HUECO.alfeizar:0))),y1:r3(Math.min(alto,y1o+CASA_HUECO.dintel)),clase:o.kind==='window'?'ventana':'puerta'});}
  const nivel=e.nivel??Math.max(0,Math.round((e.y0)/2.8)),kk=porPiso.get(nivel)||0;porPiso.set(nivel,kk+1);
  out.push({id:`C${i}-P${nivel}-W${kk}`,numero:dos(901+Math.floor(i/100),3)+dos(i%100,2)+dos(nivel,2)+dos(kk+1,3),clase:'exterior',lote:'c'+i,casa:i,codigo,lado,nivel,ancho,alto,huecos,c:C,n,y0:r3(y0c+e.y0),sale:0,color:null,
   nombre:`Pared ${kk+1} del piso ${nivel}, fachada ${LADO[lado]}`,acceso:'escalera de mano'});
  // (LA CARA DE ADENTRO —2026-11-27, Miguel: «sigue con las casas del monte»—: la misma pared vista desde la casa, en la línea de su cara de
  // adentro y mirando hacia adentro, del piso hasta CASA_ADENTRO.alto —lo de arriba lo tapa la losa—; los huecos, espejados —u corre al
  // revés—. Clase 'interior', del cuarto 'casa': un diseño de adentro junta las paredes de un mismo piso de la casa (engine/murales.js). Su
  // número, con el piso más 50: no choca con las de afuera)
  if(e.adentro!=null){const q0=e.axis==='x'?W(e.a0,e.adentro):W(e.adentro,e.a0),q1=e.axis==='x'?W(e.a1,e.adentro):W(e.adentro,e.a1),Ci={x:r3((q0.x+q1.x)/2),z:r3((q0.z+q1.z)/2)},ai=r3(Math.min(alto,CASA_ADENTRO.alto)),ni=[-n[0],-n[1]];
   const hi=huecos.filter(h=>h.y0<ai).map(h=>({...h,u0:r3(ancho-h.u1),u1:r3(ancho-h.u0),y1:r3(Math.min(ai,h.y1))}));
   out.push({id:`C${i}-P${nivel}-I${kk}`,numero:dos(901+Math.floor(i/100),3)+dos(i%100,2)+dos(50+nivel,2)+dos(kk+1,3),clase:'interior',lote:'c'+i,casa:i,cuarto:'casa',unidad:null,codigo:'I'+codigo,lado,nivel,ancho,alto:ai,huecos:hi,c:Ci,n:ni,y0:r3(y0c+e.y0+.02),sale:.01,color:null,
    nombre:`Pared de adentro ${kk+1} del piso ${nivel}, lado ${LADO[lado]}`});}}
 // (LAS CARAS ACOSTADAS —2026-11-28, Miguel: «en los dúplex deberíamos poder pintar también el tejado, las terrazas»—: el techo plano y el
 // piso de cada terraza (engine/vivienda.js planos) son paredes como las demás, con plano:'h': c es su centro, n hacia donde sube su
 // lienzo —el fondo de la casa: se la mira desde el frente—, y0 su altura, `alto` su fondo (engine/grafiti.js marcoDe). Cada una es su
 // cara —'T0', 'T1'…—; su número, con el «piso» 80)
 (P.planos||[]).forEach((p,k)=>{const C=W((p.x0+p.x1)/2,(p.z0+p.z1)/2),ancho=r3(p.x1-p.x0),alto=r3(p.z1-p.z0);if(ancho<.5||alto<.5)return;const techo=p.parte==='techo';
  out.push({id:`C${i}-T${k}`,numero:dos(901+Math.floor(i/100),3)+dos(i%100,2)+'80'+dos(k+1,3),clase:'exterior',plano:'h',parte:p.parte,lote:'c'+i,casa:i,codigo:'T'+k,lado:'T',nivel:Math.max(0,Math.round(p.y/2.9)),ancho,alto,huecos:[],
   c:{x:r3(C.x),z:r3(C.z)},n:N(0,-1),y0:r3(y0c+p.y),sale:0,color:null,nombre:techo?'Techo':'Terraza',acceso:techo?'azotea':'cuarto'});});
 return out.filter(esPintable);}
export const paredesDeCasas=bp=>(bp.isla?.casas||[]).flatMap((c,i)=>paredesDeCasa(c,i));

// EL LIENZO DE PAREDES QUE COMPARTEN UNA CARA (o de una casa entera, desarmada): lo mismo que engine/murales.js lienzoDesplegado, para
// paredes sueltas —las de una casa—. caraDe(ws): las de una cara en su rectángulo (la zona del 3D, con su muro); desplegarParedes(todas,
// elegidas, pintado): todas las caras una al lado de la otra, en el orden en que se las ve al rodear la casa, con lo elegido para pintar.
const px=GRAFITI.px;
function ejeCara(ws){const w=ws[0],ry=Math.atan2(w.n[0],w.n[1]),T=[Math.cos(ry),-Math.sin(ry)],s=v=>v.x*T[0]+v.z*T[1];
 const izq=ws.map(v=>s(v.c)-v.ancho/2),u0=Math.min(...izq),u1=Math.max(...ws.map((v,k)=>izq[k]+v.ancho)),y0=Math.min(...ws.map(v=>v.y0)),y1=Math.max(...ws.map(v=>v.y0+v.alto));
 return {T,s,izq,u0,u1,y0,y1,cols:Math.round((u1-u0)/px),rows:Math.round((y1-y0)/px)};}
// (pone la máscara de cada pared en su lugar del rectángulo de la cara)
function ponerParedes(E,ws,cols,x0,f0Cara,cb){ws.forEach((w,k)=>{const L=lienzoDe(w),c0=x0+Math.round((E.izq[k]-E.u0+L.du)/px),f0=f0Cara+E.rows-Math.round((w.y0+L.dy+L.rows*px-E.y0)/px);cb(w,L,c0,f0);});}
// (las paredes de adentro no traen cara: la cara es su plano —su lado, su línea y lo que sale del eje—; 2026-11-24, el interior)
export function conCaras(ws){const k=new Map();return ws.map(w=>{if(w.codigo)return w;const plano=(w.c.x*w.n[0]+w.c.z*w.n[1]).toFixed(2),kk=w.lado+'|'+plano+'|'+w.sale;if(!k.has(kk))k.set(kk,w.lado+[...k.keys()].filter(x=>x[0]===w.lado).length);return {...w,codigo:k.get(kk)};});}
export function caraDe(ws,soloEstas=null){const E=ejeCara(ws),M=new Uint8Array(E.cols*E.rows),partes=[];
 ponerParedes(E,ws,E.cols,0,0,(w,L,c0,f0)=>{if(soloEstas&&!soloEstas.has(w.numero))return;const m=mascaraDe(w);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++){const i=(f0+f)*E.cols+c0+c;if(m[f*L.cols+c]&&i>=0&&i<M.length)M[i]=1;}partes.push({numero:w.numero,h:huellaDePared(w),c0,f0,cols:L.cols,rows:L.rows});});
 const w=ws[0],k=(E.u0+E.u1)/2-E.s(w.c);
 if(w.plano)return {cols:E.cols,rows:E.rows,px,muro:w,u0:lienzoDe(w).du,y0:lienzoDe(w).dy,mascara:M,partes,pared:w};/* (acostada: es su propia cara, en su marco) */
 return {cols:E.cols,rows:E.rows,px,muro:{c:{x:w.c.x+E.T[0]*k,z:w.c.z+E.T[1]*k},n:w.n,ancho:E.u1-E.u0,y0:0,clase:w.clase,sale:w.sale},u0:0,y0:E.y0,mascara:M,partes,pared:w};}
// (interior: las caras van en el orden en que se las ve al girar ADENTRO —norte, este, sur, oeste—; afuera, al rodear la casa)
export function desplegarParedes(todas0,elegidas,pintado={},separa=8){todas0=conCaras(todas0);const interior=todas0[0]?.clase==='interior',todas=todas0,el=new Set(elegidas.map(w=>w.numero)),por=new Map();for(const w of todas)(por.get(w.codigo)||por.set(w.codigo,[]).get(w.codigo)).push(w);
 const cx=todas.reduce((a,w)=>a+w.c.x,0)/todas.length,cz=todas.reduce((a,w)=>a+w.c.z,0)/todas.length;
 const caras=[...por.entries()].map(([codigo,ws])=>{const m=ws.reduce((a,w)=>({x:a.x+w.c.x/ws.length,z:a.z+w.c.z/ws.length}),{x:0,z:0}),a=Math.atan2(m.x-cx,-(m.z-cz))*180/Math.PI;return {codigo,ws,E:ejeCara(ws),orden:ws[0].plano?1000+(+codigo.slice(1)):(((interior?a:-a))%360+360)%360};/* (las acostadas, al final: el techo y las terrazas) */}).sort((a,b)=>a.orden-b.orden);
 const rows=Math.max(...caras.map(c=>c.E.rows)),cols=caras.reduce((n,c)=>n+c.E.cols,0)+separa*(caras.length-1),mascara=new Uint8Array(cols*rows),contexto=new Uint8Array(cols*rows),fondo=new Uint8Array(cols*rows),partes=[],salida=[];let x=0;
 for(const c of caras){const f0=rows-c.E.rows;
  ponerParedes(c.E,c.ws,cols,x,f0,(w,L,c0,fp)=>{const m=mascaraDe(w),s=pintado?.[w.numero],g=s?.t&&s.cols===L.cols&&s.rows===L.rows?deTexto(s.t,L.cols,L.rows):null,elegida=el.has(w.numero);
   for(let f=0;f<L.rows;f++)for(let k=0;k<L.cols;k++){const i=(fp+f)*cols+c0+k,j=f*L.cols+k;if(i<0||i>=contexto.length)continue;contexto[i]=m[j]?(elegida?3:2):1;if(m[j]&&elegida)mascara[i]=1;if(g?.d[j])fondo[i]=g.d[j];}
   if(elegida)partes.push({numero:w.numero,h:huellaDePared(w),c0,f0:fp,cols:L.cols,rows:L.rows});});
  salida.push({codigo:c.codigo,nombre:c.ws[0].plano?c.ws[0].nombre:`${interior?'Pared':'Fachada'} ${LADO[c.ws[0].lado]||c.ws[0].lado}${+c.codigo.slice(1)?' '+(+c.codigo.slice(1)+1):''}`,c0:x,cols:c.E.cols,f0,rows:c.E.rows});x+=c.E.cols+separa;}
 return {cols,rows,px,mascara,partes,contexto,fondo,caras:salida,tapadas:[],penthouse:[]};}
