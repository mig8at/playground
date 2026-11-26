// LOS PEATONES Y LAS CEBRAS (2026-11-26, Miguel: «en la mesa del tráfico, valida cómo el tráfico funciona con peatones: unos cilindros que se
// van moviendo por las aceras, por los semáforos, las cebras, cómo cruzan»). Puro, sobre el plano, junto al tráfico de engine/trafico.js:
//  · LA RED: el centro de cada andén (veredasCiudad, a ANDEN m de la fachada), las esquinas que unen los andenes de una misma cuadra y las
//    cebras del equipamiento como el ÚNICO paso de un andén a otro: un peatón nunca pisa la calzada fuera de una cebra.
//  · CRUZAR CON SEMÁFORO (los cruces de avenida): sólo cuando los carros de la calle que cruza tienen rojo y alcanza el tiempo para llegar
//    al otro lado (luz().resta); si no, espera en el borde.
//  · CRUZAR SIN SEMÁFORO: la pide; espera a que no haya ningún carro adentro de la cebra ni uno que venga y ya no alcance a frenar antes
//    de ella, y cruza. Pedida u ocupada, los carros que sí alcanzan a frenar paran antes (trafico.js: cebras).
//  · Andan a su paso (PEATON.paso), no se pisan entre ellos en el borde (esperan en fila) y doblan al azar en cada nudo.
// crearPeatones(plan, trafico, {cantidad, seed}) → {peatones, update(dt), cebras, bloqueos(), red}. Las coordenadas, las del mundo (x, z).
import {veredasCiudad,crucesCiudad,CELL} from './veredas.js';
import {luz} from './transito.js';
import {TRANSITO} from './medidas.js';

export const PEATON={radio:.3,paso:[1.1,1.6],anden:1.5,borde:.6,espera:25};// (espera: s en el borde de una cebra que no se puede cruzar antes de seguir por otro lado —2026-11-26: antes 90—)
function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}

// LA RED: nudos {x, z, aristas: [índices]} y aristas {a, b, largo, cebra: índice o -1}.
export function redPeatonal(plan){const m=plan.map,nudos=[],aristas=[],A=PEATON.anden;
 const nudo=(x,z)=>{for(let i=0;i<nudos.length;i++){const n=nudos[i];if(Math.abs(n.x-x)<.05&&Math.abs(n.z-z)<.05)return i;}nudos.push({x,z,aristas:[]});return nudos.length-1;};
 const une=(a,b,cebra=-1)=>{if(a===b)return;const n=aristas.length,L=Math.hypot(nudos[a].x-nudos[b].x,nudos[a].z-nudos[b].z);aristas.push({a,b,largo:L,cebra});nudos[a].aristas.push(n);nudos[b].aristas.push(n);return n;};
 // (cada andén: su centro, partido cada casilla —así un cruce a mitad de cuadra o una esquina encuentra un nudo cerca—)
 const puntas=[];for(const v of veredasCiudad(m)){let prev=null;for(let u=0;u<=v.L+1e-6;u+=CELL){const p=v.en(u,A),k=nudo(p.x,p.z);if(prev!=null)une(prev,k);prev=k;}
  const p0=v.en(0,A),p1=v.en(v.L,A);puntas.push({k:nudo(p0.x,p0.z),...p0,v},{k:nudo(p1.x,p1.z),...p1,v});}
 // (las esquinas de una misma cuadra: dos puntas de andenes perpendiculares a menos de 2·ANDEN+0,1 —la vuelta por la esquina del cordón—)
 // (la vuelta va pegada a la esquina de la fachada —a ESQUINA m de ella, hacia la calle por los dos lados—: el cordón de la esquina es
 // redondeado —radio CIRCULACION.vehiculo.esquina— y la diagonal recta entre las dos puntas pasaba por la calzada, donde doblan los carros
 // —validar-peatones—)
 const sg=l=>l==='N'||l==='W'?1:-1,ESQ=.7;
 for(let i=0;i<puntas.length;i++)for(let j=i+1;j<puntas.length;j++){let a=puntas[i],b=puntas[j];if(a.v.horiz===b.v.horiz)continue;if(Math.hypot(a.x-b.x,a.z-b.z)>=2*A+.1)continue;
  if(!a.v.horiz)[a,b]=[b,a];// (a: el andén de la calle horizontal —su fachada, una z—; b: el de la vertical —una x—)
  const sa=sg(a.v.lado),sb=sg(b.v.lado),fz=a.z-sa*A,fx=b.x-sb*A,k=nudo(fx+sb*ESQ,fz+sa*ESQ);une(a.k,k);une(k,b.k);}
 // (las cebras: de borde a borde de la calzada, alargadas hasta el centro de los andenes; cada punta, al nudo de andén más cercano)
 const semCruces=crucesCiudad(m).filter(c=>c.av).map(c=>c.caja);
 // (sólo las de la ciudad: las de las carreteras de la isla quedan afuera del mapa y no tienen andenes de ciudad)
 const Wm=m.W*CELL,Hm=m.H*CELL;
 const cebras=(plan.equipamiento||[]).filter(e=>e.tipo==='cebra'&&e.x>0&&e.z>0&&e.x<Wm&&e.z<Hm).map((e,i)=>{const ux=Math.cos(e.ang),uz=-Math.sin(e.ang)*0,eje=Math.abs(Math.cos(e.ang))>.5?'x':'z',d=e.largo/2+A;
   // (el eje del cruce: ang 0 cruza a lo largo de x —una calle norte–sur—; ang π/2, a lo largo de z)
   const a={x:eje==='x'?e.x-d:e.x,z:eje==='x'?e.z:e.z-d},b={x:eje==='x'?e.x+d:e.x,z:eje==='x'?e.z:e.z+d};
   const rect=eje==='x'?{x0:e.x-e.largo/2,x1:e.x+e.largo/2,z0:e.z-e.fondo/2,z1:e.z+e.fondo/2}:{x0:e.x-e.fondo/2,x1:e.x+e.fondo/2,z0:e.z-e.largo/2,z1:e.z+e.largo/2};
   // (la calle que cruza: sus carros van a lo largo del otro eje —ang 0: la calle va de norte a sur, eje de los carros 'v'—; con semáforo si
   // la cebra toca la caja de un cruce de avenida)
   const ejeCarros=eje==='x'?'v':'h',sem=semCruces.some(c=>rect.x1>c.x0-1.6&&rect.x0<c.x1+1.6&&rect.z1>c.z0-1.6&&rect.z0<c.z1+1.6);
   return {i,x:e.x,z:e.z,eje,a,b,rect,largo:e.largo,ejeCarros,sem,pedida:0,ocupada:0};});
 // (cada punta de la cebra se engancha al andén por el punto más cercano SOBRE él —partiendo esa arista ahí—, no al nudo más cercano: los
 // nudos van cada casilla y la punta suele caer entre dos)
 const cerca=(p,max)=>{let mejor=null,dm=max;for(let i=0;i<aristas.length;i++){const e=aristas[i];if(e.cebra>=0||e.muerta)continue;const A=nudos[e.a],B=nudos[e.b],dx=B.x-A.x,dz=B.z-A.z,L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((p.x-A.x)*dx+(p.z-A.z)*dz)/L2)),qx=A.x+t*dx,qz=A.z+t*dz,d=Math.hypot(p.x-qx,p.z-qz);if(d<dm){dm=d;mejor={i,t,qx,qz};}}
  if(!mejor)return -1;const e=aristas[mejor.i];if(mejor.t<.02)return e.a;if(mejor.t>.98)return e.b;
  // (partir: la arista vieja queda muerta y entran dos)
  const k=nudo(mejor.qx,mejor.qz);e.muerta=true;nudos[e.a].aristas=nudos[e.a].aristas.filter(x=>x!==mejor.i);nudos[e.b].aristas=nudos[e.b].aristas.filter(x=>x!==mejor.i);une(e.a,k);une(k,e.b);return k;};
 for(const c of cebras){const ka=cerca(c.a,2),kb=cerca(c.b,2);if(ka<0||kb<0){c.suelta=true;continue;}c.ka=ka;c.kb=kb;c.arista=une(ka,kb,c.i);}
 return {nudos,aristas,cebras};}

export function crearPeatones(plan,trafico,{cantidad=120,seed=1}={}){const R=redPeatonal(plan),{nudos,aristas,cebras}=R,r=rng(seed*97+5),peatones=[];
 const aristasAndando=aristas.filter(a=>a.cebra<0&&!a.muerta);if(!aristasAndando.length)return {peatones,update(){},cebras,bloqueos:()=>[],red:R};
 for(let i=0;i<cantidad;i++){const e=aristasAndando[Math.floor(r()*aristasAndando.length)],ida=r()<.5,t=r();
  peatones.push({id:i,arista:aristas.indexOf(e),desde:ida?e.a:e.b,t:t*e.largo,vel:PEATON.paso[0]+r()*(PEATON.paso[1]-PEATON.paso[0]),x:0,z:0,esperando:0,cruzando:-1,ultimo:-1,quieto:0});}
 const otro=(e,k)=>e.a===k?e.b:e.a;
 const pos=p=>{const e=aristas[p.arista],A=nudos[p.desde],B=nudos[otro(e,p.desde)],u=e.largo?p.t/e.largo:0;p.x=A.x+(B.x-A.x)*u;p.z=A.z+(B.z-A.z)*u;};
 for(const p of peatones)pos(p);
 // (¿la cebra está libre de carros? —ninguno adentro, ni uno que venga hacia ella sin poder frenar antes—)
 const dentro=(c,x,z,m=0)=>x>c.rect.x0-m&&x<c.rect.x1+m&&z>c.rect.z0-m&&z<c.rect.z1+m;
 // (la caja girada de un vehículo contra un rectángulo de ejes —separación por ejes—, con margen m)
 function cajaToca(v,r,m){const ex=[Math.sin(v.yaw),Math.cos(v.yaw)],ey=[ex[1],-ex[0]],hl=v.len/2+m,hw=v.wid/2+m,cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2,rx=(r.x1-r.x0)/2,rz=(r.z1-r.z0)/2,dx=v.x-cx,dz=v.z-cz;
  if(Math.abs(dx)>rx+Math.abs(ex[0])*hl+Math.abs(ey[0])*hw)return false;if(Math.abs(dz)>rz+Math.abs(ex[1])*hl+Math.abs(ey[1])*hw)return false;
  for(const [ax,az,h] of [[ex[0],ex[1],hl],[ey[0],ey[1],hw]]){const pr=rx*Math.abs(ax)+rz*Math.abs(az);if(Math.abs(dx*ax+dz*az)>pr+h)return false;}return true;}
 let porqueNo='';
 function libreDeCarros(c){for(const v of trafico.vehicles){const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
   // (el cuerpo adentro —su centro y sus puntas—)
   // (el cuerpo: su caja girada contra la de la cebra, con 30 cm —un bus detenido con la mitad encima cuenta; uno parado en la línea de
   // pare, a 1,25 m, no—)
   if(cajaToca(v,c.rect,.3)){porqueNo=v.speed<.3?'carro parado encima':'carro pasando';return false;}
   // (viene hacia ella y ya no frena antes: su frenada máxima más un margen llega a la cebra por su camino)
   const frena=v.speed*v.speed/(2*TRANSITO.frena.maxima)+1.5;if(v.speed>.3&&trafico.distanciaA&&trafico.distanciaA(v,[c.rect],frena+v.len/2)<Infinity){porqueNo='carro que no alcanza a frenar';return false;}}
  return true;}
 // (el semáforo de una cebra: verde para el peatón cuando los carros de la calle que cruza tienen rojo, y le alcanza lo que queda)
 // (cada uno con su paso —2026-11-26: antes todos con el del más lento y en la avenida casi nunca alcanzaba—; el rojo de los carros de esa
 // calle dura lo que le queda al verde y al amarillo del otro eje, más el todo-rojo)
 const tiempoCruce=(c,vel)=>(c.largo+2*PEATON.anden)/vel+.5;
 function verdePeaton(c,vel){const L=trafico.luz(c.ejeCarros),otra=trafico.luz(c.ejeCarros==='h'?'v':'h');if(L.luz!=='rojo')return false;
  const queda=otra.luz==='verde'?otra.resta+TRANSITO.semaforo.amarillo+TRANSITO.semaforo.todoRojo:otra.luz==='amarillo'?otra.resta+TRANSITO.semaforo.todoRojo:0;
  return queda>tiempoCruce(c,vel);}
 function elegir(p,k){const n=nudos[k],opc=n.aristas.filter(i=>i!==p.ultimo||n.aristas.length===1);const i=opc[Math.floor(r()*opc.length)];return i;}
 function update(dt){for(const c of cebras){c.pedida=0;c.ocupada=0;}
  for(const p of peatones)if(p.cruzando>=0)cebras[p.cruzando].ocupada++;
  for(const p of peatones){const e=aristas[p.arista];
   // (al llegar al final de su arista: elige la siguiente; si es una cebra, se para en el borde hasta poder cruzar)
   if(p.t>=e.largo){const k=otro(e,p.desde);if(p.cruzando>=0){p.cruzando=-1;}
    let sig=p.pendiente??elegir(p,k);const se=aristas[sig];
    if(se.cebra>=0){const c=cebras[se.cebra];c.pedida++;const verde=c.sem?verdePeaton(c,p.vel):true,libre=verde&&libreDeCarros(c),puede=verde&&libre;p.porque=!verde?'semaforo':!libre?porqueNo:'';
     // (si no puede: espera; pasado PEATON.espera, sigue por otro lado —una arista que no sea cebra, si hay—)
     if(!puede){p.pendiente=sig;p.esperando+=dt;if(p.esperando>PEATON.espera){p.pendiente=null;p.esperando=0;const otras=nudos[k].aristas.filter(i=>aristas[i].cebra<0&&!aristas[i].muerta);sig=otras.length?otras[Math.floor(r()*otras.length)]:elegir(p,k);if(aristas[sig].cebra>=0){p.quieto+=dt;continue;}}else{p.quieto+=dt;continue;}}
     if(aristas[sig].cebra>=0){p.cruzando=aristas[sig].cebra;cebras[p.cruzando].ocupada++;}}
    p.pendiente=null;p.esperando=0;p.ultimo=p.arista;p.arista=sig;p.desde=k;p.t=0;}
   p.t+=p.vel*dt;p.quieto=0;pos(p);}}
 // (lo que los carros tienen que respetar: las cebras pedidas o con alguien cruzando)
 // (con semáforo, sólo cuando alguien está cruzando —los que doblan le ceden el paso—; sin semáforo, apenas alguien la pide)
 const bloqueos=()=>cebras.filter(c=>c.ocupada||c.pedida&&!c.sem).map(c=>c.rect);
 trafico.setCebras?.(bloqueos,cebras.filter(c=>!c.suelta).map(c=>c.rect));
 return {peatones,update,cebras,bloqueos,red:R};}
