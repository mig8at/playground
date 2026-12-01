// CADA APARTAMENTO, UNO POR UNO (2026-11-29, Miguel: «cada apartamento debe tener su piso y su techo… revisa apartamento por apartamento,
// valida que no tenga huecos de salida de luz que no sean las puertas, ventanas y balcones… no se puede dar un apartamento si no cumple con
// lo que se espera de un apartamento… debe poder graduarse desde el motor, el que crea la ciudad, no desde la parte 3D»).
// La ciudad es autogenerada: se sabe de antemano qué apartamentos van a salir. Esto los LISTA desde el plano —uno por propiedad, con el mismo
// identificador del listado de propiedades y de los dueños: «L<lote>-<n>»— y los REVISA, cada uno contra lo que se espera de un apartamento:
//   · FORMA: sus zonas (los cuartos con su número) no se pisan, están pegadas —un solo espacio— y caben en el edificio;
//   · CERRADO: todo su borde da a algo que lo cierra —la fachada, el pasillo, el núcleo, otra unidad, otro cuarto, el vecino— y nunca a un
//     hueco del propio edificio; por ese borde sólo se pasa por SU PUERTA de entrada (al pasillo, al núcleo o a la calle), con hoja; ninguna
//     puerta a otra unidad ni a un cuarto que no es suyo;
//   · LUZ: tiene al menos una ventana, y todas sus ventanas están en un borde de fachada (una ventana a un pasillo o a un vecino es un hueco);
//   · PISO Y TECHO: no lo corta el hueco de la escalera del edificio; su techo es el piso del de arriba, o el techo del edificio (el dúplex:
//     su segundo nivel);
//   · ENTRADA: de un piso alto se llega por la escalera —el edificio la tiene, y el pasillo de su puerta toca el núcleo—;
//   · VACÍO: adentro no hay tabiques con hoja ni —en el plano de entrega, engine/entrega.js— muebles: lo que hay es de obra.
// Puro: sin 3D. unidadesDe(bp) → [{id, lote, nivel, n, ..., fallas: [{regla, detalle}]}]. El 3D se arma del mismo plano: lo que acá no
// cierra, allá deja pasar la luz.
import {DE_OBRA} from './entrega.js';
export const UNIDAD={paso:.5,tol:.02,entradaA:new Set(['pasillo','nucleo','calle','escalera'/* (el dúplex: su puerta da a la escalera del edificio) */])};
const r2=v=>Math.round(v*100)/100;
// (¿el punto está en alguno de estos rectángulos {x, y, w, h}?)
const en=(rs,x,y)=>rs.some(q=>x>q.x&&x<q.x+q.w&&y>q.y&&y<q.y+q.h);
// CÓMO SE CIERRA UN TABIQUE, decidido acá y no en el 3D (2026-11-29: la luz por tipo —harness validar-luz-tipos— encontró que la zona «comedor»
// de un apartamento quedaba ABIERTA al pasillo del edificio: el 3D tenía su propia lista de cuartos abiertos —el comedor de un colegio— y no
// miraba si el cuarto era de una vivienda). cierreDeTabique(region, otro): 0 abierto, 1 de vidrio, 1,5 reja, 2 macizo; −1 si no es un cuarto.
// region: {tipo, unidad} (engine/grafo-muros.js regionesDe); otro: el id de lo que hay del otro lado ('pasillo', 'nucleo'…).
// LA REGLA DE LA VIVIENDA: un cuarto con unidad es macizo hacia todo lo que no es suyo, se llame como se llame.
export const TABIQUES={abiertos:new Set(['abierta','recepcion','lectura','prestamo','comedor']),vidrio:new Set(['oficina','reuniones','sala_prof','consultorio','enfermeria','secretaria','interrogatorio'])};
export function cierreDeTabique(r,otro){if(!r||r.tipo==='pasillo')return -1;if(r.unidad!=null)return 2;/* (la planta libre —engine/duplex.js plantaLibre—: abierta al pasillo; hacia otro cuarto, lo que su vano no abrió es muro, nunca vidrio ni reja) */if(r.libre)return otro==='pasillo'?0:2;const haciaPasillo=otro==='pasillo';
 return TABIQUES.abiertos.has(r.tipo)&&haciaPasillo?0:r.tipo==='celda'?(haciaPasillo?1.5:2):TABIQUES.vidrio.has(r.tipo)?1:2;}
// EL TIPO DE UN APARTAMENTO (2026-11-29, Miguel: «la generación es automática: sabemos cuál es cada uno y cómo se repiten en cualquier ciudad;
// la validación es por cada apartamento, no en toda la ciudad»). Dos apartamentos son del mismo TIPO si tienen las mismas zonas, las mismas
// puertas de borde y las mismas ventanas, puestas igual —aunque uno esté girado o en espejo, en otro piso, en otro edificio o en otra ciudad—.
// La firma: todo eso relativo a su esquina, en la menor de sus 8 vueltas y espejos; el tipo, su huella corta («T-…»). Medido en 8 ciudades:
// 1.898 apartamentos, 157 tipos (53 formas sin contar los vanos). Lo caro —mirar la luz en lo dibujado— se hace una vez por tipo.
const huella=s=>{let a=2166136261,b=5381;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619)>>>0;b=(Math.imul(b,33)^c)>>>0;}return a.toString(36).padStart(7,'0')+b.toString(36).padStart(7,'0');};
export function firmaDeUnidad(L,lv,piso,n){const qs=lv.rooms.filter(q=>q.unit===n),ids=new Set(qs.map(q=>q.id)),x0=Math.min(...qs.map(q=>q.x)),y0=Math.min(...qs.map(q=>q.y)),W=Math.max(...qs.map(q=>q.x+q.w))-x0,H=Math.max(...qs.map(q=>q.y+q.h))-y0;
 const rects=qs.map(q=>[q.x-x0,q.y-y0,q.w,q.h]),segs=[];for(const d of lv.doors||[]){if(ids.has(d.a)===ids.has(d.b))continue;segs.push(['p',d.x0-x0,d.y0-y0,d.x1-x0,d.y1-y0]);}
 const enBorde=(x,y)=>qs.some(q=>x>=q.x-.05&&x<=q.x+q.w+.05&&y>=q.y-.05&&y<=q.y+q.h+.05&&(Math.abs(x-q.x)<.05||Math.abs(x-q.x-q.w)<.05||Math.abs(y-q.y)<.05||Math.abs(y-q.y-q.h)<.05)),deOtro=(x,y)=>lv.rooms.some(q=>!ids.has(q.id)&&x>q.x+.05&&x<q.x+q.w-.05&&y>q.y+.05&&y<q.y+q.h-.05);
 for(const w of lv.windows||[]){const mx=(w.x0+w.x1)/2,my=(w.y0+w.y1)/2;if(enBorde(mx,my)&&!deOtro(mx,my))segs.push(['v',w.x0-x0,w.y0-y0,w.x1-x0,w.y1-y0]);}
 const T=[(x,y)=>[x,y],(x,y)=>[W-x,y],(x,y)=>[x,H-y],(x,y)=>[W-x,H-y],(x,y)=>[y,x],(x,y)=>[H-y,x],(x,y)=>[y,W-x],(x,y)=>[H-y,W-x]];let mejor=null;
 for(const f of T){const rs=rects.map(([x,y,w,h])=>{const [a,b]=f(x,y),[c,d]=f(x+w,y+h);return [r2(Math.min(a,c)),r2(Math.min(b,d)),r2(Math.abs(c-a)),r2(Math.abs(d-b))].join(',');}).sort(),ss=segs.map(([k,a,b,c,d])=>{const [p,q]=f(a,b),[u,v]=f(c,d);return k+[r2(Math.min(p,u)),r2(Math.min(q,v)),r2(Math.max(p,u)),r2(Math.max(q,v))].join(',');}).sort(),s=rs.join(';')+'|'+ss.join(';');if(mejor==null||s<mejor)mejor=s;}
 const dx=piso===L.floors-1?L.duplex?.unidades?.find(u=>u.n===n):null;return (dx?'D':'A')+'|'+mejor+(dx?'|'+r2(dx.area):'');}
// Los tipos de un listado (el de una ciudad o el de varias juntas): {tipo: {tipo, veces, ejemplo (el primero), cumple, reglas}}.
export function tiposDe(us){const out=new Map();for(const u of us){let T=out.get(u.tipo);if(!T)out.set(u.tipo,T={tipo:u.tipo,veces:0,ejemplo:u,area:u.area,forma:u.forma,zonas:u.zonas,ventanas:u.ventanas,duplex:u.duplex,cumple:!u.fallas.length,reglas:[...new Set(u.fallas.map(f=>f.regla))].sort(),dispar:false});
  T.veces++;if([...new Set(u.fallas.map(f=>f.regla))].sort().join('|')!==T.reglas.join('|'))T.dispar=true;/* (dispar: dos del mismo tipo con distinto veredicto —la firma no alcanza—) */}return out;}
export function unidadesDe(bp){const out=[],S=UNIDAD.paso;
 for(const L of bp.lots){if(!L.levels?.length||L.type==='casa')continue;const partes=L.parts||[],escalera=L.levels[0]?.stair||null;
  L.levels.slice(0,L.floors).forEach((lv,piso)=>{const porUnidad=new Map();for(const q of lv.rooms)if(q.unit!=null)(porUnidad.get(q.unit)||porUnidad.set(q.unit,[]).get(q.unit)).push(q);
   const corr=lv.corridor||[],core=lv.core?[lv.core]:[],hueco=piso>0&&lv.stair?[{x:Math.min(lv.stair.x,lv.stair.x+lv.stair.ux*lv.stair.w+lv.stair.vx*lv.stair.d),y:Math.min(lv.stair.z,lv.stair.z+lv.stair.uz*lv.stair.w+lv.stair.vz*lv.stair.d),w:Math.abs(lv.stair.ux*lv.stair.w+lv.stair.vx*lv.stair.d)||lv.stair.w,h:Math.abs(lv.stair.uz*lv.stair.w+lv.stair.vz*lv.stair.d)||lv.stair.d}]:[];
   for(const [n,qs] of [...porUnidad].sort((a,b)=>a[0]-b[0])){const fallas=[],falla=(regla,detalle={})=>fallas.push({regla,detalle}),ids=new Set(qs.map(q=>q.id));
    const dx=piso===L.floors-1?L.duplex?.unidades?.find(u=>u.n===n):null,area=r2(qs.reduce((a,q)=>a+q.w*q.h,0)),x0=Math.min(...qs.map(q=>q.x)),y0=Math.min(...qs.map(q=>q.y)),x1=Math.max(...qs.map(q=>q.x+q.w)),y1=Math.max(...qs.map(q=>q.y+q.h));
    // FORMA: las zonas no se pisan, forman un solo espacio y caben en el edificio
    for(let i=0;i<qs.length;i++)for(let j=i+1;j<qs.length;j++){const a=qs[i],b=qs[j],ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);if(ox>UNIDAD.tol&&oy>UNIDAD.tol)falla('dos zonas se pisan',{a:a.type,b:b.type});}
    {const visto=new Set([0]),cola=[0],toca=(a,b)=>{const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);return ox>=-UNIDAD.tol&&oy>=-UNIDAD.tol&&(ox>.3||oy>.3);};
     while(cola.length){const i=cola.pop();qs.forEach((q,j)=>{if(!visto.has(j)&&toca(qs[i],q)){visto.add(j);cola.push(j);}});}if(visto.size<qs.length)falla('no es un solo espacio: tiene zonas sueltas',{zonas:qs.length,juntas:visto.size});}
    // CERRADO: cada tramo del borde, a qué da
    const borde={fachada:0,pasillo:0,nucleo:0,unidad:0,cuarto:0,hueco:0},otras=lv.rooms.filter(q=>!ids.has(q.id)),deUnidad=otras.filter(q=>q.unit!=null),sinUnidad=otras.filter(q=>q.unit==null);
    const queHay=(x,y)=>en(qs,x,y)?'propia':en(corr,x,y)?'pasillo':en(core,x,y)?'nucleo':en(deUnidad,x,y)?'unidad':en(sinUnidad,x,y)?'cuarto':en(partes,x,y)?'hueco':'fachada';
    const tramos=[];for(const q of qs){for(let t=q.x+S/2;t<q.x+q.w;t+=S)for(const [yy,dy] of [[q.y,-1],[q.y+q.h,1]]){const k=queHay(t,yy+dy*S/2);if(k!=='propia'){borde[k]+=S;tramos.push({x:t,y:yy,h:true,k});}}
     for(let t=q.y+S/2;t<q.y+q.h;t+=S)for(const [xx,dxx] of [[q.x,-1],[q.x+q.w,1]]){const k=queHay(xx+dxx*S/2,t);if(k!=='propia'){borde[k]+=S;tramos.push({x:xx,y:t,h:false,k});}}}
    if(borde.hueco>UNIDAD.tol)falla('su borde da a un hueco del edificio',{metros:r2(borde.hueco),donde:tramos.filter(t=>t.k==='hueco').slice(0,2).map(t=>[t.x,t.y])});
    for(const q of qs)if(!en(partes,q.x+q.w/2,q.y+q.h/2))falla('una zona queda fuera del edificio',{zona:q.type});
    // (a qué da el tramo del borde donde cae un punto —el medio de una puerta o de una ventana—)
    const tramoEn=(mx,my,horiz)=>{let mejor=null,md=S*.75;for(const t of tramos){if(t.h!==horiz)continue;const d=horiz?(Math.abs(t.y-my)<.15?Math.abs(t.x-mx):9):(Math.abs(t.x-mx)<.15?Math.abs(t.y-my):9);if(d<md){md=d;mejor=t;}}return mejor;};
    // LAS PUERTAS: las que cruzan su borde
    const puertas=[],internas=[];for(const d of lv.doors||[]){const a=ids.has(d.a),b=ids.has(d.b);if(!a&&!b)continue;if(a&&b){internas.push(d);continue;}const otro=a?d.b:d.a,k=d.street?'calle':typeof otro==='string'?otro:(lv.rooms.find(q=>q.id===otro)?.unit!=null?'unidad':'cuarto');puertas.push({...d,da:k});}
    const entradas=puertas.filter(d=>UNIDAD.entradaA.has(d.da));if(!entradas.length)falla('no tiene puerta de entrada',{puertas:puertas.map(d=>d.da)});
    for(const d of entradas)if(d.hoja===false)falla('su puerta de entrada no tiene hoja',{da:d.da});
    for(const d of puertas)if(!UNIDAD.entradaA.has(d.da))falla('tiene una puerta a algo que no es suyo',{da:d.da,etiqueta:d.etiqueta||null});
    for(const d of internas)if(d.hoja&&!d.open)falla('adentro tiene un tabique con puerta de hoja',{a:d.a,b:d.b});
    // LA LUZ: sus ventanas, y a qué dan
    const ventanas=[];for(const w of lv.windows||[]){const horiz=Math.abs(w.y0-w.y1)<1e-6,mx=(w.x0+w.x1)/2,my=(w.y0+w.y1)/2,t=tramoEn(mx,my,horiz);if(!t)continue;ventanas.push({...w,da:t.k});if(t.k!=='fachada')falla('una ventana no da a la fachada',{da:t.k,en:[r2(mx),r2(my)]});}
    if(!ventanas.length)falla('no tiene ninguna ventana',{});
    // PISO Y TECHO
    for(const q of qs)for(const h of hueco){const ox=Math.min(q.x+q.w,h.x+h.w)-Math.max(q.x,h.x),oy=Math.min(q.y+q.h,h.y+h.h)-Math.max(q.y,h.y);if(ox>.2&&oy>.2)falla('el hueco de la escalera del edificio le corta el piso',{zona:q.type});}
    const techo=dx?'su segundo nivel (dúplex)':piso===L.floors-1?'el techo del edificio':'el piso del de arriba';
    // ENTRADA: de un piso alto, por la escalera
    if(piso>0){if(!escalera)falla('está en un piso alto de un edificio sin escalera',{});const porPasillo=entradas.some(d=>d.da==='pasillo'),alNucleo=entradas.some(d=>d.da==='nucleo');
     if(porPasillo&&!alNucleo&&core.length){const C=core[0],toca=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>=-UNIDAD.tol&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>=-UNIDAD.tol,vistos=new Set(),cola=[];corr.forEach((c,i)=>{if(toca(c,C)){vistos.add(i);cola.push(i);}});while(cola.length){const i=cola.pop();corr.forEach((c,j)=>{if(!vistos.has(j)&&toca(corr[i],c)){vistos.add(j);cola.push(j);}});}
      const llega=entradas.some(d=>{const mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;return corr.some((c,i)=>vistos.has(i)&&mx>=c.x-.3&&mx<=c.x+c.w+.3&&my>=c.y-.3&&my<=c.y+c.h+.3);});if(!llega)falla('el pasillo de su puerta no llega al núcleo de la escalera',{});}
     if(!core.length&&!alNucleo)falla('su piso no tiene núcleo de escalera',{});}
    // VACÍO: lo que hay adentro
    const muebles=(lv.furniture||[]).filter(f=>en(qs,f.x+(f.w||0)/2,f.y+(f.h||0)/2)),ajenos=muebles.filter(f=>!DE_OBRA.has(f.kind));
    if(bp.entrega&&ajenos.length)falla('en el plano de entrega tiene muebles',{n:ajenos.length,cuales:[...new Set(ajenos.map(f=>f.kind))].slice(0,5)});
    out.push({id:`L${L.id}-${n}`,tipo:'T-'+huella(firmaDeUnidad(L,lv,piso,n)),lote:L.id,edificio:L.name||null,n,nivel:piso,pisos:L.floors,zonas:qs.length,area,caja:{x:x0,y:y0,w:r2(x1-x0),h:r2(y1-y0)},forma:Math.abs(area-(x1-x0)*(y1-y0))<.05?'rectángulo':'en L',borde:Object.fromEntries(Object.entries(borde).map(([k,v])=>[k,r2(v)])),
     entradas:entradas.length,ventanas:ventanas.length,balcon:ventanas.some(w=>/balcon/i.test(w.pieza||''))||puertas.some(d=>d.balcon||d.afuera),duplex:!!dx,techo,ascensor:!!lv.core?.lift,muebles:muebles.length,deObra:muebles.length-ajenos.length,fallas});}});}
 return out;}
// LAS CASAS, UNA POR UNA (2026-12-01, Miguel: «sí, pasa a las casas»): lo mismo que los apartamentos, sobre el plano de cada casa del monte
// (engine/hogar.js: spec.hogar, en u a lo ancho y v desde el frente), ya en su forma de ENTREGA (engine/entrega.js entregaCasa). De cada una:
//   · FORMA: en cada piso sus cuartos no se pisan y forman un solo espacio (el porche y la terraza son de afuera: no cuentan como adentro);
//   · CERRADA: por el borde de adentro sólo se pasa por la puerta de calle, la del patio o las que dan al porche o a la terraza; cualquier
//     otra puerta en el borde es un hueco; tiene puerta de calle;
//   · LUZ: tiene ventanas, y cada una está en el borde de adentro —da a afuera—, no entre dos cuartos;
//   · PISOS: con dos pisos, la escalera está en los dos y una encima de la otra;
//   · VACÍA: sin muebles. `cerrados`: los cuartos que quedan con puerta de hoja (hoy, el baño): se informa, no es falla.
// El tipo, como el de los apartamentos: la misma casa en cualquier ciudad tiene la misma huella («C-…»). En 3 ciudades: 244 casas, 14 tipos.
export const CASA={afuera:new Set(['porche','terraza']),paso:.25};
export function casasDe(bp,{entrega=s=>s}={}){const out=[],S=CASA.paso;
 (bp.isla?.casas||[]).forEach((c,i)=>{const H=entrega(c.spec)?.hogar;if(!H?.levels)return;const fallas=[],falla=(regla,detalle={})=>fallas.push({regla,detalle});let ventanas=0,cerrados=0,muebles=0,area=0;const escaleras=[];
  for(const lv of H.levels){const qs=lv.rooms.filter(q=>!CASA.afuera.has(q.type)),ids=new Set(qs.map(q=>q.id)),dentro=(u,v)=>qs.some(q=>u>q.u0&&u<q.u1&&v>q.v0&&v<q.v1);area+=qs.reduce((a,q)=>a+(q.u1-q.u0)*(q.v1-q.v0),0);muebles+=(lv.furniture||[]).length;
   for(let a=0;a<qs.length;a++)for(let b=a+1;b<qs.length;b++){const A=qs[a],B=qs[b];if(Math.min(A.u1,B.u1)-Math.max(A.u0,B.u0)>UNIDAD.tol&&Math.min(A.v1,B.v1)-Math.max(A.v0,B.v0)>UNIDAD.tol)falla('dos cuartos se pisan',{nivel:lv.level,a:A.type,b:B.type});}
   if(qs.length){const visto=new Set([0]),cola=[0],toca=(A,B)=>{const ou=Math.min(A.u1,B.u1)-Math.max(A.u0,B.u0),ov=Math.min(A.v1,B.v1)-Math.max(A.v0,B.v0);return ou>=-UNIDAD.tol&&ov>=-UNIDAD.tol&&(ou>.3||ov>.3);};while(cola.length){const k=cola.pop();qs.forEach((q,j)=>{if(!visto.has(j)&&toca(qs[k],q)){visto.add(j);cola.push(j);}});}if(visto.size<qs.length)falla('un piso no es un solo espacio',{nivel:lv.level,cuartos:qs.length,juntos:visto.size});}
   // (un vano —puerta o ventana— está en el borde de adentro si de un lado hay adentro y del otro no)
   const enBorde=o=>{const m=o.from+o.len/2,[u1,v1,u2,v2]=o.axis==='u'?[m,o.at-S,m,o.at+S]:[o.at-S,m,o.at+S,m];return dentro(u1,v1)!==dentro(u2,v2);};
   for(const d of lv.doors||[]){const borde=enBorde(d);if(borde&&!(d.street||d.patio||d.afuera||d.porche))falla('una puerta en el borde de la casa que no es de calle, de patio ni a su porche o terraza',{nivel:lv.level,a:d.a,b:d.b});if(!borde&&d.hoja&&!d.open)cerrados++;}
   for(const w of lv.windows||[]){ventanas++;if(!enBorde(w))falla('una ventana que no da a afuera',{nivel:lv.level,cuarto:lv.rooms.find(q=>q.id===w.a)?.type});}
   const e=lv.rooms.find(q=>q.type==='escalera');if(e)escaleras.push(e);}
  if(!H.levels[0].doors.some(d=>d.street))falla('no tiene puerta de calle',{});if(!ventanas)falla('no tiene ninguna ventana',{});if(muebles)falla('en el plano de entrega tiene muebles',{n:muebles});
  if(H.floors>1){if(escaleras.length<2)falla('tiene dos pisos y la escalera no está en los dos',{en:escaleras.length});else{const [A,B]=escaleras;if(Math.min(A.u1,B.u1)-Math.max(A.u0,B.u0)<.5||Math.min(A.v1,B.v1)-Math.max(A.v0,B.v0)<.5)falla('la escalera de arriba no cae sobre la de abajo',{});}}
  const firma=JSON.stringify([H.W,H.D,H.voladizo||0,H.floors,H.levels.map(l=>[l.rooms.map(q=>[q.type,q.u0,q.v0,q.u1,q.v1]),(l.doors||[]).map(d=>[d.axis,d.at,d.from,d.len]),(l.windows||[]).map(w=>[w.axis,w.at,w.from,w.len])])]);
  out.push({id:'M'+i,casa:i,tipo:'C-'+huella(firma),nombre:H.label||'Casa',direccion:c.direccion?.texto||null,pisos:H.floors,ancho:H.W,fondo:H.D,voladizo:H.voladizo||0,area:r2(area),cuartos:H.levels.reduce((a,l)=>a+l.rooms.length,0),ventanas,cerrados,terraza:H.levels.some(l=>l.rooms.some(q=>q.type==='terraza')),porche:H.levels.some(l=>l.rooms.some(q=>q.type==='porche')),zonas:H.levels.length,forma:'casa',duplex:false,fallas});});
 return out;}

// El resumen: cuántos hay, cuántos cumplen y de qué falla el resto.
export function resumenUnidades(us){const porRegla={};let bien=0;for(const u of us){if(!u.fallas.length)bien++;for(const f of new Set(u.fallas.map(f=>f.regla)))porRegla[f]=(porRegla[f]||0)+1;}
 return {total:us.length,bien,mal:us.length-bien,porRegla,duplex:us.filter(u=>u.duplex).length,conAscensor:us.filter(u=>u.ascensor).length,area:{min:Math.min(...us.map(u=>u.area)),max:Math.max(...us.map(u=>u.area))},formas:us.reduce((a,u)=>(a[u.forma]=(a[u.forma]||0)+1,a),{})};}
