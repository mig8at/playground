// APARTAMENTOS LO MÁS GRANDES POSIBLE (2026-12-01, Miguel: «los apartamentos tienen que tratar de tener el espacio más grande posible; reduce
// espacios vacíos en los pasillos… que cada quien tenga un buen pedazo… eso lo podemos hacer directamente en el motor 2D»). Sobre el plano ya
// armado, en cada piso que tiene apartamentos:
//   1 · LOS CUARTOS COMUNES del piso —el cuarto de ropas, el depósito: los que no son de ninguna unidad— pasan a ser del apartamento con el que
//       más pared comparten: dejan de ser un cuarto con su puerta al pasillo y son una zona más de ese apartamento.
//   2 · EL PASILLO QUE SOBRA: de cada tramo de pasillo se conserva lo que hace falta para llegar del núcleo de la escalera a la puerta de cada
//       apartamento (y a los cruces con otros tramos que siguen haciendo falta); la punta que queda más allá de la última puerta —de a
//       AGRANDAR.modulo, para caer en el módulo de la fachada— pasa al apartamento de al lado. Un tramo al que no da ninguna puerta, entero.
// Lo absorbido entra como una zona abierta más de la unidad (engine/grafo-muros.js no pone muro entre zonas de una misma unidad), y la caja de
// la unidad (lv.units) se agranda. No toca la planta baja, ni el núcleo, ni las puertas de entrada: cada apartamento sigue cerrado y con su
// puerta (engine/unidades.js lo revisa). Cambia el plano que recibe; devuelve cuánto ganó.
// (minimo: el apartamento que mide menos que eso se une al vecino con el que más pared comparte —y deja de tener puerta propia: una puerta
// menos en el pasillo es más pasillo que sobra—; se repite hasta que ninguno quede por debajo, o no tenga con quién)
import {llegadaArriba} from './duplex.js';
import {PUERTA,MINIMO} from './medidas.js';
export const AGRANDAR={on:true,modulo:2,holgura:1,paredMin:1,minimo:60,fondo:8};
const toca=(a,b)=>{const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);return ox>=-.01&&oy>=-.01?Math.max(ox,oy):-1;};
// (cuánta pared comparten dos rectángulos que se tocan de canto; 0 si sólo se tocan en una esquina o se pisan)
const comparten=(a,b)=>{const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);if(Math.abs(ox)<.01&&oy>.01)return oy;if(Math.abs(oy)<.01&&ox>.01)return ox;return 0;};
export function agrandarDepartamentos(bp){const R={unidos:0,fondos:0,enteros:0,cuartos:0,pasillo:0,m2:0,pisos:0};if(!AGRANDAR.on)return R;
 for(const L of bp.lots)for(const lv of L.levels||[]){if(!lv.level||!lv.units?.length)continue;let cambio=false,idNuevo=Math.max(0,...lv.rooms.map(q=>q.id))+1;
  // (tres pasadas: lo que una regla une le da vecino —o le quita una puerta al pasillo— a lo que mira la siguiente)
  for(let pasada=0;pasada<3;pasada++){
  const deUnidad=()=>lv.rooms.filter(q=>q.unit!=null),mejorVecino=r=>{let m=null,ml=AGRANDAR.paredMin-.01;const por=new Map();for(const q of deUnidad()){const l=comparten(r,q);if(l>0)por.set(q.unit,(por.get(q.unit)||0)+l);}for(const [u,l] of por)if(l>ml){ml=l;m=u;}return m;};
  // 0 · los apartamentos chicos se unen al vecino (del más chico al más grande)
  for(let vuelta=0;vuelta<12;vuelta++){const areaDe=n=>lv.rooms.filter(q=>q.unit===n).reduce((s,q)=>s+q.w*q.h,0),chicos=lv.units.map(u=>[u.n,areaDe(u.n)]).filter(([,a])=>a>0&&a<AGRANDAR.minimo).sort((a,b)=>a[1]-b[1]);let hubo=false;
   for(const [n] of chicos){const mias=lv.rooms.filter(q=>q.unit===n),por=new Map();for(const q of lv.rooms){if(q.unit==null||q.unit===n)continue;let l=0;for(const m of mias)l+=comparten(m,q);if(l>0)por.set(q.unit,(por.get(q.unit)||0)+l);}
    let v=null,ml=AGRANDAR.paredMin-.01;for(const [u,l] of por)if(l>ml){ml=l;v=u;}if(v==null)continue;const ids=new Set(mias.map(q=>q.id));
    // (su puerta de entrada se va —queda la del vecino—, y las de adentro de las dos, que ya son una)
    lv.doors=(lv.doors||[]).filter(d=>!(ids.has(d.a)!==ids.has(d.b)&&(ids.has(d.a)||ids.has(d.b))));for(const q of mias){q.unit=v;q.abierto=true;}lv.units=lv.units.filter(u=>u.n!==n);R.unidos++;hubo=cambio=true;break;}
   if(!hubo)break;}
  // 1 · los cuartos comunes (de a uno: el que entra agranda a su vecino y puede ser el vecino del siguiente)
  for(let vuelta=0;vuelta<4;vuelta++){let hubo=false;for(const q of lv.rooms){if(q.unit!=null)continue;const u=mejorVecino(q);if(u==null)continue;q.unit=u;q.abierto=true;q.absorbido=q.type;q.type='hall';/* (una zona de paso más del apartamento: no es una sala —no pide su ventana ni se compara con las alcobas—) */
    lv.doors=(lv.doors||[]).filter(d=>d.a!==q.id&&d.b!==q.id);/* (y lo que tenía de cuarto de ropas o de depósito —su lavadora, sus estantes— se va: ya no lo es) */lv.furniture=(lv.furniture||[]).filter(f=>!(f.x>=q.x-.01&&f.y>=q.y-.01&&f.x+(f.w||0)<=q.x+q.w+.01&&f.y+(f.h||0)<=q.y+q.h+.01));R.cuartos++;R.m2+=q.w*q.h;hubo=cambio=true;}if(!hubo)break;}
  // 1b · EL FONDO DE CADA PASILLO: los apartamentos cuyas puertas dan a los últimos AGRANDAR.fondo metros de un tramo —si ahí no hay otra cosa:
  // ni el núcleo, ni un cruce— se UNEN en uno solo, junto con ese fondo de pasillo, y su puerta pasa a estar donde el pasillo se corta. Dos
  // apartamentos chicos enfrentados al final de un pasillo pasan a ser uno grande que además se queda con el pasillo que los separaba.
  {const C0=lv.corridor||[],core0=lv.core||null,M=AGRANDAR.modulo,unidadDeCuarto=id=>lv.rooms.find(q=>q.id===id)?.unit;
   const rectEsc=lv.stair?(()=>{const s=lv.stair,sx=Math.min(s.x,s.x+s.ux*s.w+s.vx*s.d),sz=Math.min(s.z,s.z+s.uz*s.w+s.vz*s.d);return {x:sx,y:sz,w:Math.abs(s.ux*s.w+s.vx*s.d)||s.w,h:Math.abs(s.uz*s.w+s.vz*s.d)||s.d};})():null;
   for(const c of C0){if(c.fuera)continue;const horiz=c.w>=c.h;for(const lado of [1,-1]){const lo=horiz?c.x:c.y,hi=lo+(horiz?c.w:c.h),A=[];
     for(const d of lv.doors||[]){const mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;if(mx<c.x-.3||mx>c.x+c.w+.3||my<c.y-.3||my>c.y+c.h+.3)continue;const p0=horiz?Math.min(d.x0,d.x1):Math.min(d.y0,d.y1),p1=horiz?Math.max(d.x0,d.x1):Math.max(d.y0,d.y1);
      const cuarto=typeof d.a==='number'&&d.b==='pasillo'?d.a:typeof d.b==='number'&&d.a==='pasillo'?d.b:null,u=cuarto!=null?unidadDeCuarto(cuarto):null;A.push({p0,p1,d,u:u??null});}
     for(const o of [core0,rectEsc,...C0.filter(o=>o!==c&&!o.fuera)]){if(!o||toca(c,o)<=0)continue;A.push({p0:horiz?Math.max(c.x,o.x):Math.max(c.y,o.y),p1:horiz?Math.min(c.x+c.w,o.x+o.w):Math.min(c.y+c.h,o.y+o.h),u:null});}
     // (desde la punta hacia adentro: las puertas de apartamento que vienen ANTES de lo primero que no lo es —el núcleo, un cruce—, hasta AGRANDAR.fondo)
     const dist=a=>lado>0?hi-a.p1:a.p0-lo,orden=A.slice().sort((a,b)=>dist(a)-dist(b)),Z=[];for(const a of orden){if(a.u==null||dist(a)>AGRANDAR.fondo)break;Z.push(a);}let O=A.filter(a=>!Z.includes(a));if(!Z.length||!O.length)continue;
     // (dónde se corta: pasado lo último que no es del fondo, con su holgura, en el módulo; una puerta del fondo que no queda del lado que se
     // absorbe —pegada al núcleo— deja de ser del fondo y pasa a mandar ella: se repite hasta que cuadra)
     let corte=null,ok=false;for(let v=0;v<6&&Z.length;v++){const tope=lado>0?Math.max(...O.map(a=>a.p1+(a.d?AGRANDAR.holgura:0))):Math.min(...O.map(a=>a.p0-(a.d?AGRANDAR.holgura:0)));/* (la holgura, sólo junto a una puerta: contra el cruce con otro tramo no hay marco que respetar —con ella, dos puertas pegadas al cruce nunca quedaban del lado que se absorbe—) */corte=lado>0?hi-Math.floor((hi-tope+1e-6)/M)*M:lo+Math.floor((tope-lo+1e-6)/M)*M;
      const fuera=Z.filter(a=>lado>0?a.p0<corte+.05:a.p1>corte-.05);if(!fuera.length){ok=true;break;}Z.splice(0,Z.length,...Z.filter(a=>!fuera.includes(a)));O=A.filter(a=>!Z.includes(a));}
     if(!ok||!Z.length)continue;/* (el tramo entero, si de ese lado sólo queda un cruce: la puerta nueva queda en la junta con el otro tramo) */const entero=!O.some(a=>a.d)&&Math.abs(corte-(lado>0?lo:hi))<1e-6;if(lado>0?!(hi-corte>=M-1e-6&&(corte>lo+1||entero)):!(corte-lo>=M-1e-6&&(corte<hi-1||entero)))continue;
     // (dos apartamentos de buen tamaño no se unen: sólo si alguno es chico —AGRANDAR.minimo—, o si es uno solo, que se queda con su fondo)
     {const a0=n=>lv.rooms.filter(q=>q.unit===n).reduce((s,q)=>s+q.w*q.h,0),usZ=[...new Set(Z.map(a=>a.u))];if(usZ.length>1&&!usZ.some(n=>a0(n)<AGRANDAR.minimo))continue;}
     const us=[...new Set(Z.map(a=>a.u))],areaDe=n=>lv.rooms.filter(q=>q.unit===n).reduce((s,q)=>s+q.w*q.h,0),queda=us.slice().sort((a,b)=>areaDe(b)-areaDe(a))[0],modelo=Z.find(a=>a.u===queda).d;
     const r=horiz?{x:lado>0?corte:lo,y:c.y,w:lado>0?hi-corte:corte-lo,h:c.h}:{x:c.x,y:lado>0?corte:lo,w:c.w,h:lado>0?hi-corte:corte-lo},id=idNuevo++;
     const quita=new Set(Z.map(a=>a.d));lv.doors=lv.doors.filter(d=>!quita.has(d));for(const q of lv.rooms)if(us.includes(q.unit)){q.unit=queda;q.abierto=true;}
     lv.rooms.push({id,type:'hall',x:r.x,y:r.y,w:r.w,h:r.h,unit:queda,abierto:true,absorbido:'pasillo'});lv.units=lv.units.filter(u=>u.n===queda||!us.includes(u.n));
     if(horiz){if(lado>0)c.w=corte-c.x;else{c.w=hi-corte;c.x=corte;}}else{if(lado>0)c.h=corte-c.y;else{c.h=hi-corte;c.y=corte;}}
     if(entero)c.fuera=true;
     // (la puerta nueva, atravesada en el pasillo, en el corte)
     const an=Math.min(1,(horiz?c.h:c.w)-.6),m=(horiz?c.y+c.h/2:c.x+c.w/2);lv.doors.push({...modelo,...(horiz?{x0:corte,y0:m-an/2,x1:corte,y1:m+an/2}:{x0:m-an/2,y0:corte,x1:m+an/2,y1:corte}),a:id,b:'pasillo',hoja:true,abierta:false,wide:false});
     R.unidos+=us.length-1;R.fondos++;R.m2+=r.w*r.h;cambio=true;}}}
  // 2 · el pasillo que sobra
  const C=lv.corridor||[],core=lv.core||null,ids=()=>new Set(deUnidad().map(q=>q.id));
  for(let vuelta=0;vuelta<6;vuelta++){let hubo=false;const U=ids();
   // (lo que ancla un tramo: las puertas que dan a él —las de las unidades y las del núcleo o la escalera—, el núcleo si lo toca, y los cruces)
   const anclasDe=c=>{const horiz=c.w>=c.h,a=[];const pon=(p,q)=>a.push([Math.min(p,q),Math.max(p,q)]);
    for(const d of lv.doors||[]){const mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;if(mx<c.x-.3||mx>c.x+c.w+.3||my<c.y-.3||my>c.y+c.h+.3)continue;const esMia=d.a==='pasillo'||d.b==='pasillo'||U.has(d.a)!==U.has(d.b)||typeof d.a==='string'||typeof d.b==='string';if(!esMia)continue;horiz?pon(d.x0,d.x1):pon(d.y0,d.y1);}
    if(core&&toca(c,core)>0)horiz?pon(Math.max(c.x,core.x),Math.min(c.x+c.w,core.x+core.w)):pon(Math.max(c.y,core.y),Math.min(c.y+c.h,core.y+core.h));
    if(lv.stair){const s=lv.stair,sx=Math.min(s.x,s.x+s.ux*s.w+s.vx*s.d),sz=Math.min(s.z,s.z+s.uz*s.w+s.vz*s.d),S={x:sx,y:sz,w:Math.abs(s.ux*s.w+s.vx*s.d)||s.w,h:Math.abs(s.uz*s.w+s.vz*s.d)||s.d};if(toca(c,S)>0)horiz?pon(Math.max(c.x,S.x),Math.min(c.x+c.w,S.x+S.w)):pon(Math.max(c.y,S.y),Math.min(c.y+c.h,S.y+S.h));}
    for(const o of C){if(o===c||o.fuera)continue;if(toca(c,o)>0)horiz?pon(Math.max(c.x,o.x),Math.min(c.x+c.w,o.x+o.w)):pon(Math.max(c.y,o.y),Math.min(c.y+c.h,o.y+o.h));}
    return {horiz,a};};
   const pasar=(r)=>{const u=mejorVecino(r);if(u==null)return false;lv.rooms.push({id:idNuevo++,type:'hall',x:r.x,y:r.y,w:r.w,h:r.h,unit:u,abierto:true,absorbido:'pasillo'});R.pasillo++;R.m2+=r.w*r.h;return true;};
   for(const c of C){if(c.fuera)continue;const {horiz,a}=anclasDe(c),lo=horiz?c.x:c.y,hi=lo+(horiz?c.w:c.h),M=AGRANDAR.modulo;
    if(!a.length){if(pasar({x:c.x,y:c.y,w:c.w,h:c.h})){c.fuera=true;hubo=cambio=true;}continue;}
    const m0=Math.min(...a.map(x=>x[0]))-AGRANDAR.holgura,m1=Math.max(...a.map(x=>x[1]))+AGRANDAR.holgura;
    // (la punta de adelante y la de atrás, cortadas en el módulo)
    const c0=lo+Math.floor((m0-lo+1e-6)/M)*M,c1=hi-Math.floor((hi-m1+1e-6)/M)*M;
    if(c0-lo>=M-1e-6){const r=horiz?{x:lo,y:c.y,w:c0-lo,h:c.h}:{x:c.x,y:lo,w:c.w,h:c0-lo};if(pasar(r)){if(horiz){c.x=c0;c.w=hi-c0;}else{c.y=c0;c.h=hi-c0;}hubo=cambio=true;}}
    const lo2=horiz?c.x:c.y;if(hi-c1>=M-1e-6&&c1>lo2+.5){const r=horiz?{x:c1,y:c.y,w:hi-c1,h:c.h}:{x:c.x,y:c1,w:c.w,h:hi-c1};if(pasar(r)){if(horiz)c.w=c1-c.x;else c.h=c1-c.y;hubo=cambio=true;}}}
   if(!hubo)break;}
  // 2b · EL PASILLO QUE NO LLEVA A NINGUNA PARTE (2026-12-01, Miguel: «validar la mejor forma de aprovechar el espacio para cada piso…
  // tratando de dejarlos amplios, no un apartamento diminuto»): un pedazo de pasillo —el ensanche junto al núcleo, sobre todo— al que no da
  // ninguna puerta y sin el cual el resto del pasillo sigue llegando a la escalera pasa al apartamento con el que más pared comparte. Así
  // el apartamento chico que el ensanche dejaba aislado gana pared con un vecino, y la regla 0 lo une en la pasada siguiente.
  {const vivos=()=>C.filter(c=>!c.fuera),cerca=(d,c)=>{const mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;return mx>=c.x-.3&&mx<=c.x+c.w+.3&&my>=c.y-.3&&my<=c.y+c.h+.3;};
   const alPasillo=()=>(lv.doors||[]).filter(d=>d.a==='pasillo'||d.b==='pasillo'),deEscalera=d=>typeof d.a==='string'&&typeof d.b==='string';
   // (¿llega todo? desde los pedazos a los que da la escalera, por los que se tocan de lado, a cada puerta que da al pasillo)
   const llega=cs=>{const ds=alPasillo(),ini=cs.filter(c=>ds.some(d=>deEscalera(d)&&cerca(d,c)));if(!ini.length)return false;const vis=new Set(ini),cola=[...ini];while(cola.length){const c=cola.pop();for(const o of cs)if(!vis.has(o)&&toca(c,o)>.05){vis.add(o);cola.push(o);}}return ds.every(d=>[...vis].some(c=>cerca(d,c)));};
   for(let vuelta=0;vuelta<6;vuelta++){let hubo=false;for(const c of vivos()){if(alPasillo().some(d=>cerca(d,c)))continue;const resto=vivos().filter(o=>o!==c);if(!resto.length||!llega(resto))continue;
     const u=mejorVecino(c);if(u==null)continue;lv.rooms.push({id:idNuevo++,type:'hall',x:c.x,y:c.y,w:c.w,h:c.h,unit:u,abierto:true,absorbido:'pasillo'});c.fuera=true;R.pasillo++;R.m2+=c.w*c.h;hubo=cambio=true;}if(!hubo)break;}}
  lv.corridor=C.filter(c=>!c.fuera);
  }
  // 3 · UN SOLO APARTAMENTO EN EL PISO: el pasillo es suyo, MENOS EL RELLANO —el pedazo frente a la escalera, del ancho del núcleo—, que queda
  // común: ahí llega el tramo que sube y de ahí sale el que sigue al piso de arriba (2026-12-01, Miguel: «las escaleras suben y quedan con una
  // pared y no pueden voltear… que la puerta de las escaleras tenga sentido para entrar al piso»: el apartamento se llevaba también el rellano
  // y su puerta tapaba la llegada; para seguir subiendo había que atravesar la casa). La puerta del apartamento da al rellano, por el lado
  // donde más pared comparte con él.
  {const us=[...new Set(lv.rooms.filter(q=>q.unit!=null).map(q=>q.unit))],alPasillo=(lv.doors||[]).filter(d=>d.a==='pasillo'||d.b==='pasillo'),deNucleo=alPasillo.filter(d=>typeof d.a==='string'&&typeof d.b==='string'),deCuarto=alPasillo.filter(d=>typeof d.a==='number'||typeof d.b==='number');
    if(us.length===1&&lv.corridor.length&&deNucleo.length===1&&lv.core&&deCuarto.every(d=>lv.rooms.find(q=>q.id===(typeof d.a==='number'?d.a:d.b))?.unit===us[0])){const u=us[0],dn=deNucleo[0],core=lv.core,h=Math.abs(dn.y0-dn.y1)<1e-6,at=h?dn.y0:dn.x0,mx=(dn.x0+dn.x1)/2,my=(dn.y0+dn.y1)/2;
     const c0=lv.corridor.find(c=>mx>=c.x-.05&&mx<=c.x+c.w+.05&&my>=c.y-.05&&my<=c.y+c.h+.05);
     if(c0){const dir=(h?core.y+core.h/2:core.x+core.w/2)<at?1:-1,fondo=h?(dir>0?c0.y+c0.h-at:at-c0.y):(dir>0?c0.x+c0.w-at:at-c0.x),D0=Math.min(2,fondo),D=fondo-D0<MINIMO.cuarto?fondo:D0,a0=h?c0.x:c0.y,a1=h?c0.x+c0.w:c0.y+c0.h,lo0=Math.max(h?core.x:core.y,a0),hi0=Math.min(h?core.x+core.w:core.y+core.h,a1),lo=lo0-a0<MINIMO.cuarto?a0:lo0,hi=a1-hi0<MINIMO.cuarto?a1:hi0;/* (lo que sobraría del pasillo más angosto que un cuarto —MINIMO.cuarto—, también del rellano: si no, una franja suelta de 1 m) */
      if(D>=1.2&&hi-lo>=2){const rel=h?{x:lo,y:dir>0?at:at-D,w:hi-lo,h:D}:{x:dir>0?at:at-D,y:lo,w:D,h:hi-lo};
       // (lo demás del pasillo, al apartamento)
       const menos=(a,b)=>{const out=[],x0=Math.max(a.x,b.x),x1=Math.min(a.x+a.w,b.x+b.w),y0=Math.max(a.y,b.y),y1=Math.min(a.y+a.h,b.y+b.h);if(x1-x0<=1e-6||y1-y0<=1e-6)return [a];
        if(y0>a.y)out.push({x:a.x,y:a.y,w:a.w,h:y0-a.y});if(y1<a.y+a.h)out.push({x:a.x,y:y1,w:a.w,h:a.y+a.h-y1});if(x0>a.x)out.push({x:a.x,y:y0,w:x0-a.x,h:y1-y0});if(x1<a.x+a.w)out.push({x:x1,y:y0,w:a.x+a.w-x1,h:y1-y0});return out.filter(r=>r.w>.05&&r.h>.05);};
       for(const c of lv.corridor)for(const r of menos(c,rel)){lv.rooms.push({id:idNuevo++,type:'hall',...r,unit:u,abierto:true,absorbido:'pasillo'});R.pasillo++;R.m2+=r.w*r.h;}
       // (la puerta: el lado del rellano —menos el del núcleo— que más pared comparte con el apartamento)
       const lados=h?[{h:true,f:dir>0?rel.y+rel.h:rel.y,a0:rel.x,a1:rel.x+rel.w,s:dir},{h:false,f:rel.x,a0:rel.y,a1:rel.y+rel.h,s:-1},{h:false,f:rel.x+rel.w,a0:rel.y,a1:rel.y+rel.h,s:1}]
        :[{h:false,f:dir>0?rel.x+rel.w:rel.x,a0:rel.y,a1:rel.y+rel.h,s:dir},{h:true,f:rel.y,a0:rel.x,a1:rel.x+rel.w,s:-1},{h:true,f:rel.y+rel.h,a0:rel.x,a1:rel.x+rel.w,s:1}];
       let mejor=null;for(const l of lados)for(const q of lv.rooms){if(q.unit!==u)continue;const borde=l.h?(l.s>0?q.y:q.y+q.h):(l.s>0?q.x:q.x+q.w);if(Math.abs(borde-l.f)>.01)continue;const p0=Math.max(l.a0,l.h?q.x:q.y),p1=Math.min(l.a1,l.h?q.x+q.w:q.y+q.h);if(p1-p0>=PUERTA.cuarto+.2&&(!mejor||p1-p0>mejor.p1-mejor.p0))mejor={...l,p0,p1,q};}
       if(mejor){const quita=new Set(deCuarto),modelo=deCuarto[0]||{},an=PUERTA.cuarto;
        // (dónde, sobre ese lado: lo más al centro que no tape un mueble —1,2 m hacia adentro de la casa—)
        const libre=c=>{const a0=c-an/2-.1,a1=c+an/2+.1,d0=mejor.s>0?mejor.f:mejor.f-1.2,d1=mejor.s>0?mejor.f+1.2:mejor.f,r=mejor.h?{x0:a0,x1:a1,z0:d0,z1:d1}:{x0:d0,x1:d1,z0:a0,z1:a1};return !(lv.furniture||[]).some(f=>f.x<r.x1&&f.x+(f.w||0)>r.x0&&f.y<r.z1&&f.y+(f.h||0)>r.z0);};
        const mid=(mejor.p0+mejor.p1)/2,opciones=[];for(let c=mejor.p0+an/2+.1;c<=mejor.p1-an/2-.1+1e-6;c+=.1)opciones.push(c);opciones.sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid));const m=opciones.find(libre)??mid;
        // (si ningún punto queda libre, se quita lo que estorba delante de ella: el apartamento se entrega sin muebles —engine/entrega.js—)
        if(!libre(m)){const a0=m-an/2-.1,a1=m+an/2+.1,d0=mejor.s>0?mejor.f:mejor.f-1.2,d1=mejor.s>0?mejor.f+1.2:mejor.f,r=mejor.h?{x0:a0,x1:a1,z0:d0,z1:d1}:{x0:d0,x1:d1,z0:a0,z1:a1};lv.furniture=(lv.furniture||[]).filter(f=>!(f.x<r.x1&&f.x+(f.w||0)>r.x0&&f.y<r.z1&&f.y+(f.h||0)>r.z0));}/* (la de las demás puertas de apartamento: con 0,9 m no se pasaba caminando) */lv.doors=lv.doors.filter(d=>!quita.has(d));
        lv.doors.push({...(mejor.h?{x0:m-an/2,y0:mejor.f,x1:m+an/2,y1:mejor.f}:{x0:mejor.f,y0:m-an/2,x1:mejor.f,y1:m+an/2}),a:mejor.q.id,b:'pasillo',street:false,core:false,wide:false,bay:false,stair:false,hoja:true,abierta:false,entrada:true,numero:modelo.numero,etiqueta:modelo.etiqueta});
        lv.corridor=[rel];R.enteros++;cambio=true;}
       else lv.rooms=lv.rooms.filter(q=>!(q.absorbido==='pasillo'&&q.id>=idNuevo-8&&q.unit===u&&lv.corridor.some(c=>q.x>=c.x-.01&&q.y>=c.y-.01&&q.x+q.w<=c.x+c.w+.01&&q.y+q.h<=c.y+c.h+.01)));}}}}
  if(cambio){R.pisos++;for(const u of lv.units){const qs=lv.rooms.filter(q=>q.unit===u.n);if(!qs.length)continue;const x0=Math.min(...qs.map(q=>q.x)),y0=Math.min(...qs.map(q=>q.y)),x1=Math.max(...qs.map(q=>q.x+q.w)),y1=Math.max(...qs.map(q=>q.y+q.h));Object.assign(u,{x:x0,y:y0,w:x1-x0,h:y1-y0});}}}
 R.m2=Math.round(R.m2);return R;}
