// LOS NÚMEROS DE LAS PUERTAS (2026-11-24, Miguel: «enumeremos todas las puertas de una forma lógica»; eligió «unidades y
// cuartos»). Cada puerta con hoja de la ciudad recibe d.numero (corto) y d.etiqueta (lo que diría su placa), como en un
// edificio de Bogotá:
//   · la de CALLE: su dirección (engine/direcciones.js): número «24-37», etiqueta «Cl 11 # 24-37»;
//   · la de una UNIDAD (un departamento, al pasillo o al núcleo): su número de siempre, el piso y el orden —201, 202—
//     (blueprint u.n): «Apto 201»;
//   · la de un LOCAL de la planta baja, al pasillo: «Local 1», «Local 2»… por edificio, en sentido horario;
//   · las demás de un piso —oficinas, depósitos, baños comunes, habitaciones de hotel—: siguen la serie de ese piso después de
//     la última unidad —si las unidades van de 201 a 204, el depósito es 205—, en sentido horario desde el norte alrededor del
//     centro del edificio: «Oficina 205», «Depósito 206»;
//   · la de ADENTRO de una unidad o de una suite (entre dos cuartos, sin pasar por el pasillo): el número de la suya, un guion
//     y su orden: «204-1».
// Los vanos sin hoja (lo abierto de la planta abierta, el paso a la escalera) no son puertas: no llevan número.
// Las casas del monte: la de calle con su dirección (h.direccion) y las de adentro, 1, 2, 3… por piso y por orden.
// Determinista: la misma ciudad da los mismos números. Puro. Devuelve cuántas numeró de cada clase.
const COMUN=new Set(['escalera','vestibulo','pasillo','abierta','hall']);
const NOMBRE={local:'Local',oficina:'Oficina',bano:'Baño',deposito:'Depósito',habitacion:'Habitación',reuniones:'Sala de reuniones',cocineta:'Cocineta',
 entrada:'Entrada',ropas:'Ropas',sanitario:'Sanitario',aula:'Aula',consultorio:'Consultorio',sala_prof:'Sala de profesores',enfermeria:'Enfermería',secretaria:'Secretaría'};
const nombreDe=t=>NOMBRE[t]||(t?t[0].toUpperCase()+t.slice(1).replace(/_/g,' '):'Puerta');
const dos=n=>String(n).padStart(2,'0');

export function numerarPuertas(bp){const med={calle:0,unidad:0,local:0,piso:0,adentro:0,casa:0};
 for(const L of bp.lots){let locales=0;const r=L.rect||{x:0,y:0,w:0,h:0},cx=r.x+r.w/2,cz=r.y+r.h/2;
  // (sentido horario desde el norte, alrededor del centro del edificio: el norte es −z)
  const angulo=d=>{const x=(d.x0+d.x1)/2,z=(d.y0+d.y1)/2;return (Math.atan2(x-cx,-(z-cz))+2*Math.PI)%(2*Math.PI);};
  for(const lv of L.levels||[]){const cuarto=id=>lv.rooms.find(q=>q.id===id),comun=id=>{const q=cuarto(id);return !q||COMUN.has(q.type)&&q.unit==null;};/* (el vestíbulo de una unidad es de ella, no común) */
   const conHoja=lv.doors.filter(d=>!d.wide&&d.hoja!==false);
   // (la calle)
   for(const d of conHoja)if(d.street){const D=d.direccion;d.numero=D?`${D.cruce??D.numero}-${D.metros}`:null;d.etiqueta=D?.texto||null;med.calle++;}
   // (la entrada de cada grupo: una unidad o un cuarto que da al pasillo, al núcleo o a lo común)
   const grupoDe=id=>{const q=cuarto(id);return q?.unit!=null?'u'+q.unit:'q'+id;},entradas=[];
   for(const d of conHoja){if(d.street)continue;const ca=comun(d.a),cb=comun(d.b);if(ca===cb)continue;const id=ca?d.b:d.a,q=cuarto(id);if(!q)continue;entradas.push({d,q,g:grupoDe(id)});}
   const numeroDe=new Map();let ultimo=lv.level*100;
   for(const u of lv.units||[])ultimo=Math.max(ultimo,u.n);
   for(const e of entradas)if(e.q.unit!=null){e.d.numero=String(e.q.unit);e.d.etiqueta=`Apto ${e.q.unit}`;numeroDe.set(e.g,String(e.q.unit));med.unidad++;}
   const resto=entradas.filter(e=>e.q.unit==null).sort((a,b)=>angulo(a.d)-angulo(b.d)||a.d.x0-b.d.x0||a.d.y0-b.d.y0);
   for(const e of resto){if(numeroDe.has(e.g)&&e.q.type!=='local'){e.d.numero=numeroDe.get(e.g);e.d.etiqueta=`${nombreDe(e.q.type)} ${e.d.numero}`;continue;}
    if(e.q.type==='local'&&lv.level===0){locales++;e.d.numero='L'+locales;e.d.etiqueta=`Local ${locales}`;numeroDe.set(e.g,e.d.numero);med.local++;continue;}
    ultimo++;const n=lv.level?String(ultimo):`0${dos(ultimo)}`;e.d.numero=n;e.d.etiqueta=`${nombreDe(e.q.type)} ${n}`;numeroDe.set(e.g,n);med.piso++;}
   // (las de adentro: entre dos cuartos, ninguno común; del grupo que tiene entrada —si los dos, el primero—)
   const deGrupo=new Map();
   for(const d of conHoja.filter(d=>!d.street&&!comun(d.a)&&!comun(d.b)).sort((a,b)=>angulo(a)-angulo(b)||a.x0-b.x0||a.y0-b.y0)){
    const ga=grupoDe(d.a),gb=grupoDe(d.b),g=numeroDe.has(ga)?ga:numeroDe.has(gb)?gb:ga,base=numeroDe.get(g)||(lv.level?String(lv.level*100):'000'),k=(deGrupo.get(g)||0)+1;deGrupo.set(g,k);
    const q=cuarto(numeroDe.has(ga)?d.b:d.a);d.numero=`${base}-${k}`;d.etiqueta=`${nombreDe(q?.type)} ${d.numero}`;med.adentro++;}}}
 // (las casas del monte: su plano de hogar.js; la de calle con su dirección, las de adentro en orden)
 for(const c of bp.isla?.casas||[]){const H=c.spec?.hogar;if(!H?.levels)continue;let k=0;
  for(const lv of H.levels)for(const d of (lv.doors||[]).filter(d=>d.hoja!==false&&!d.porche).sort((a,b)=>a.at-b.at||a.from-b.from)){
   if(d.afuera||d.street){const D=c.direccion;d.numero=D?`${D.cruce}-${D.metros}`:null;d.etiqueta=c.direccion?.texto||null;continue;}k++;d.numero=String(k);d.etiqueta=`Puerta ${k}`;med.casa++;}}
 return med;}
