// Los números de las puertas (2026-11-24, Miguel: «enumeremos todas las puertas de una forma lógica»; engine/numeros.js),
// en N ciudades:
//  · toda puerta con hoja tiene número y etiqueta (los vanos sin hoja, no);
//  · dentro de un edificio, ningún número se repite entre puertas de grupos distintos (una unidad con dos entradas —la del
//    ascensor de un penthouse— repite el suyo, a propósito);
//  · la de una unidad lleva su número (u.n) y «Apto»; la de calle, su dirección;
//  · los locales de un edificio van 1, 2, 3… sin saltos; las demás de un piso empiezan con el piso (en la planta baja, 0);
//  · las casas del monte: sus puertas de adentro, 1, 2, 3… sin saltos.
// Uso: node harness/pruebas/validar-numeros.mjs [ciudades=2] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
const N=+(process.argv[2]||2),S0=+(process.argv[3]||1);
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const med={puertas:0,calle:0,unidad:0,local:0,piso:0,adentro:0,casa:0};
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3,parks:true});
 for(const L of bp.lots){const deNumero=new Map(),locales=[];
  for(const lv of L.levels||[]){const cuarto=id=>lv.rooms.find(q=>q.id===id);
   for(const d of lv.doors){const ej={ciudad:s,lote:L.id,piso:lv.level,entre:[d.a,d.b].map(id=>cuarto(id)?.type||id).join('/')};
    if(d.wide||d.hoja===false){if(d.numero)falla('un vano sin hoja con número',ej);continue;}med.puertas++;
    if(!d.numero||!d.etiqueta){falla('una puerta sin número',ej);continue;}
    if(d.street){med.calle++;if(d.direccion&&d.etiqueta!==d.direccion.texto)falla('la de calle sin su dirección',{...ej,etiqueta:d.etiqueta});continue;}
    const qa=cuarto(d.a),qb=cuarto(d.b),u=[qa,qb].find(q=>q?.unit!=null)?.unit,grupo=u!=null&&!d.numero.includes('-')?'u'+u:d.numero.includes('-')?'in:'+d.numero:'q'+[d.a,d.b].join(',');
    const ya=deNumero.get(d.numero);if(ya&&ya!==grupo)falla('un número repetido en el edificio',{...ej,numero:d.numero});deNumero.set(d.numero,grupo);
    if(d.numero.includes('-'))med.adentro++;else if(/^L\d+$/.test(d.numero)){med.local++;locales.push(+d.numero.slice(1));}
    else if(u!=null&&qa?.unit!==qb?.unit){med.unidad++;if(d.numero!==String(u)||!d.etiqueta.startsWith('Apto'))falla('la de una unidad sin su número',{...ej,numero:d.numero,unidad:u});}
    else{med.piso++;const p=lv.level?String(lv.level):'0';if(!d.numero.startsWith(p))falla('una del piso que no empieza con el piso',{...ej,numero:d.numero});}}}
  locales.sort((a,b)=>a-b);if(locales.some((n,i)=>n!==i+1))falla('los locales con saltos',{ciudad:s,lote:L.id,locales:locales.join(',')});}
 for(const c of bp.isla?.casas||[]){const H=c.spec?.hogar;if(!H?.levels)continue;const ns=H.levels.flatMap(lv=>(lv.doors||[]).filter(d=>d.hoja!==false&&!d.porche&&!d.afuera&&!d.street).map(d=>+d.numero));med.casa+=ns.length;
  ns.sort((a,b)=>a-b);if(ns.some((n,i)=>n!==i+1))falla('las puertas de una casa con saltos',{ciudad:s,casa:c.direccion?.texto,numeros:ns.join(',')});}}
console.log(`números · ${N} ciudades · ${med.puertas} puertas con hoja: ${med.calle} de calle, ${med.unidad} de unidad, ${med.local} de local, ${med.piso} del piso, ${med.adentro} de adentro · ${med.casa} de adentro en las casas del monte`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
