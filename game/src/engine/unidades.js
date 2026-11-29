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
    out.push({id:`L${L.id}-${n}`,lote:L.id,edificio:L.name||null,n,nivel:piso,pisos:L.floors,zonas:qs.length,area,caja:{x:x0,y:y0,w:r2(x1-x0),h:r2(y1-y0)},forma:Math.abs(area-(x1-x0)*(y1-y0))<.05?'rectángulo':'en L',borde:Object.fromEntries(Object.entries(borde).map(([k,v])=>[k,r2(v)])),
     entradas:entradas.length,ventanas:ventanas.length,balcon:ventanas.some(w=>/balcon/i.test(w.pieza||''))||puertas.some(d=>d.balcon||d.afuera),duplex:!!dx,techo,ascensor:!!lv.core?.lift,muebles:muebles.length,deObra:muebles.length-ajenos.length,fallas});}});}
 return out;}
// El resumen: cuántos hay, cuántos cumplen y de qué falla el resto.
export function resumenUnidades(us){const porRegla={};let bien=0;for(const u of us){if(!u.fallas.length)bien++;for(const f of new Set(u.fallas.map(f=>f.regla)))porRegla[f]=(porRegla[f]||0)+1;}
 return {total:us.length,bien,mal:us.length-bien,porRegla,duplex:us.filter(u=>u.duplex).length,conAscensor:us.filter(u=>u.ascensor).length,area:{min:Math.min(...us.map(u=>u.area)),max:Math.max(...us.map(u=>u.area))},formas:us.reduce((a,u)=>(a[u.forma]=(a[u.forma]||0)+1,a),{})};}
