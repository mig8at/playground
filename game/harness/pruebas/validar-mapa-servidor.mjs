// La ciudad la entrega el servidor, con versión (2026-12-07, Miguel: «que el backend, cuando alguien se conecta, le envíe la última versión
// del mapa, que la descargue y se arme en el navegador»). El servidor (vite.config.js planoServidor) genera la ciudad una vez por versión
// —la firma del motor y del empaque— y la manda empacada (src/lib/empaque.js); el navegador (src/lib/mapasGuardados.js planoDe) la guarda
// en IndexedDB con esa versión y la vuelve a pedir diciendo cuál tiene. Lo que se mide:
//  · el empaque: casos chicos con todo lo que JSON pierde —Map, Set, arreglos tipados, undefined, NaN, −0, BigInt, la clave «~», un ciclo,
//    un objeto en dos lados y un arreglo con propiedades con nombre (así son las carreteras de la isla: sin ellas el asfalto salía NaN)—;
//  · la ciudad de cada semilla, empacada y desempacada: idéntica, con las mismas identidades (lo que era un solo objeto sigue siéndolo, y
//    dos objetos no se vuelven uno);
//  · el servidor de verdad (vite, en un puerto libre): la ciudad que manda es idéntica a la que genera el motor acá; con «tengo» igual a
//    su versión contesta 204 sin cuerpo; con otra versión, la manda entera (así una versión nueva obliga a bajarla); en disco sólo quedan
//    las de la versión de hoy; un pedido sin semilla, 400.
// (navegador y node generan la misma ciudad salvo ~600 decimales, a menos de 5e-13 relativo; por eso el navegador usa la del servidor
//  y todos ven la misma)
// Uso: node harness/pruebas/validar-mapa-servidor.mjs [ciudades=1] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {empacar,desempacar} from '../../src/lib/empaque.js';
import {gunzipSync} from 'node:zlib';import {readdirSync,existsSync} from 'node:fs';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';
const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const t0=Date.now();let objetos=0,kb=0;

// iguales(a,b) → las diferencias (hasta 5): la misma forma, los mismos valores y las mismas identidades, uno a uno en los dos sentidos
function iguales(A,B){const ida=new Map(),vuelta=new Map(),difs=[];const D=m=>{if(difs.length<5)difs.push(m);};
 const cmp=(a,b,r)=>{if(a===null||typeof a!=='object'){if(!Object.is(a,b))D(r+': '+String(a)+' ≠ '+String(b));return;}
  if(b===null||typeof b!=='object'){D(r+': objeto ≠ '+typeof b);return;}
  if(ida.has(a)||vuelta.has(b)){if(ida.get(a)!==b||vuelta.get(b)!==a)D(r+': identidad compartida perdida o inventada');return;}ida.set(a,b);vuelta.set(b,a);
  if(Object.getPrototypeOf(a)?.constructor!==Object.getPrototypeOf(b)?.constructor){D(r+': '+a.constructor?.name+' ≠ '+b.constructor?.name);return;}
  if(ArrayBuffer.isView(a)){if(a.length!==b.length||a.some((x,i)=>!Object.is(x,b[i])))D(r+': arreglo tipado distinto');return;}
  if(a instanceof Map){if(a.size!==b.size){D(r+': Map de otro tamaño');return;}const ka=[...a.keys()],kb=[...b.keys()];ka.forEach((k,i)=>{cmp(k,kb[i],r+'.clave'+i);cmp(a.get(k),b.get(kb[i]),r+'['+String(k).slice(0,20)+']');});return;}
  if(a instanceof Set){if(a.size!==b.size){D(r+': Set de otro tamaño');return;}const xb=[...b];[...a].forEach((x,i)=>cmp(x,xb[i],r+'{'+i+'}'));return;}
  const ka=Object.keys(a),kb=Object.keys(b);if(ka.length!==kb.length||ka.some((k,i)=>k!==kb[i])){D(r+': claves '+ka.filter(k=>!kb.includes(k)).slice(0,3)+' | '+kb.filter(k=>!ka.includes(k)).slice(0,3));return;}
  for(const k of ka)cmp(a[k],b[k],r+'.'+k);};
 cmp(A,B,'raíz');return {difs,objetos:ida.size};}

// 1. el empaque, con casos chicos
{const comp={a:1},cal=[{x:1,h:2},{x:3,h:4}];cal.ancho=7;cal.puntos=cal;cal.desde=comp;
 const caso={comp,dos:[comp,comp],cal,otra:cal,m:new Map([[comp,'objeto de clave'],['s',new Set([1,comp,'t'])]]),f32:new Float32Array([1.5,NaN,-0]),
  f64:new Float64Array([0.1,1e-300]),u8:new Uint8Array([0,255,7]),u:undefined,n:NaN,inf:-Infinity,mcero:-0,til:{'~':'x',b:[undefined,null]},big:10n,
  vacio:[],hueco:{},texto:'~#@',anidado:{a:{b:{c:[1,[2,[3]]]}}}};caso.yo=caso;
 const vuelta=desempacar(empacar(caso)),r=iguales(caso,vuelta);for(const d of r.difs)falla('el empaque no devuelve lo mismo (casos chicos)',{d});
 // (dos objetos iguales pero distintos no se vuelven uno)
 const p=[{a:1},{a:1}],q=desempacar(empacar(p));if(q[0]===q[1])falla('el empaque junta dos objetos distintos',{});}

// 2. la ciudad de cada semilla, ida y vuelta
const planos=new Map();
for(let s=S0;s<S0+N;s++){const a={seed:s,team:3,parks:true},bp=generateBlueprint(a);planos.set(s,bp);
 const r=iguales(bp,desempacar(empacar(bp)));objetos+=r.objetos;for(const d of r.difs)falla('la ciudad empacada no vuelve igual',{ciudad:s,d});}

// 3. el servidor de verdad
let version='',servidor=null;
try{const {createServer}=await import('vite');
 servidor=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'silent',server:{port:0,strictPort:false,hmr:false,watch:null}});
 await servidor.listen();const base=`http://127.0.0.1:${servidor.httpServer.address().port}/api/plano`;
 for(const [s,bp] of planos){const q=`?seed=${s}&team=3&parks=true`;
  const r1=await fetch(base+q);version=r1.headers.get('x-plano-version')||'';
  if(r1.status!==200||!/^[0-9a-f]{12}$/.test(version)){falla('el servidor no manda la ciudad con su versión',{ciudad:s,estado:r1.status,version});continue;}
  const txt=await r1.text();kb+=txt.length/1024;const r=iguales(bp,desempacar(txt));for(const d of r.difs)falla('la ciudad del servidor no es la del motor',{ciudad:s,d});
  const r2=await fetch(base+q+'&tengo='+version);const cuerpo=await r2.arrayBuffer();
  if(r2.status!==204||r2.headers.get('x-plano-igual')!=='1'||cuerpo.byteLength)falla('con la misma versión, el servidor no contesta «igual» sin cuerpo',{ciudad:s,estado:r2.status,bytes:cuerpo.byteLength});
  const r3=await fetch(base+q+'&tengo=000000000000');const t3=await r3.text();
  if(r3.status!==200||!t3.length||t3!==txt)falla('con otra versión, el servidor no manda la ciudad entera',{ciudad:s,estado:r3.status});}
 const r4=await fetch(base+'?team=3');if(r4.status!==400)falla('un pedido sin semilla no da 400',{estado:r4.status});
 const DIR=join(RAIZ,'datos/planos');if(version&&existsSync(DIR)){const otras=readdirSync(DIR).filter(n=>!n.startsWith(version+'-'));if(otras.length)falla('quedan en disco ciudades de otra versión',{otras:otras.slice(0,3)});}}
catch(e){falla('el servidor no arrancó o no contestó',{error:String(e?.message||e).slice(0,200)});}
finally{await servidor?.close();}

console.log(`mapa del servidor · ${N} ciudad(es) · versión ${version||'?'} · ${objetos} objetos comparados uno a uno · ${Math.round(kb/1024*10)/10} MB de texto por el servidor · ${Math.round((Date.now()-t0)/1000)} s`);
for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n        ${f.ej.map(e=>JSON.stringify(e)).join('\n        ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);process.exit(fallas.size?1:0);
