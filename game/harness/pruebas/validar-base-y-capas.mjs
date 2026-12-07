// La base congelada y las capas con versión (2026-12-07, Miguel: «¿podemos hacer que la semilla sea sólo para las edificaciones, calles,
// todo lo que realmente debería quedarse estático para siempre?»; engine/blueprint.js generarBase y CAPAS_PLANO, servidor/ciudades.mjs).
// Medido antes de partirla: un número más de azar en la vegetación corría el 55 % de las plantas y nada de la base. Lo que se mide:
//  · el motor:
//    - la base no lleva ningún campo de una capa;
//    - la ciudad entera es la base más sus capas, igual a generateBlueprint;
//    - cada capa armada sobre una copia de la base sale igual a la de la ciudad entera y NO escribe en la base (una capa que tocara un lote
//      movería lo comprado o lo pintado);
//    - cada capa tiene sus archivos y depende sólo de capas anteriores;
//  · el servidor (servidor/ciudades.mjs, con una carpeta de datos temporal):
//    - sin publicar, la base es la del motor;
//    - PUBLICADA, se entrega la guardada aunque el motor dé otra —se simula cambiándola a mano—, y las capas cambian de versión con ella y se
//      arman sobre ella;
//    - publicar dos veces no la pisa;
//    - el interruptor: con el modo «motor» se entrega la base del motor aunque haya una publicada —el índice dice cuál dejó de lado— y
//      las capas vuelven a la versión de esa base; con «publicada», otra vez la guardada;
//    - migrar sin --si dice qué se movería —un cuarto más ancho: 1 apartamento y sus paredes; un nombre de la isla— y no escribe; con --si, escribe.
// Uso: node harness/pruebas/validar-base-y-capas.mjs [ciudades=1] [semilla0=1]
import {generateBlueprint,generarBase,armarCapa,CAPAS_PLANO} from '../../src/engine/blueprint.js';
import {empacar,desempacar} from '../../src/lib/empaque.js';
import {crearCiudades} from '../../servidor/ciudades.mjs';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';import {gunzipSync,gzipSync} from 'node:zlib';import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';import {dirname,join} from 'node:path';
const N=+(process.argv[2]||1),S0=+(process.argv[3]||1),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const t0=Date.now(),CAMPOS=CAPAS_PLANO.flatMap(c=>c.campos);let medidas={};

// 1. el motor
CAPAS_PLANO.forEach((C,i)=>{if(!C.archivos?.length)falla('una capa sin sus archivos (su versión no cambiaría con ellos)',{capa:C.nombre});
 for(const d of C.depende)if(!CAPAS_PLANO.slice(0,i).some(c=>c.nombre===d))falla('una capa depende de otra que no va antes',{capa:C.nombre,depende:d});});
for(let s=S0;s<S0+N;s++){const a={seed:s,team:3,parks:true},base=generarBase(a),entera=generateBlueprint(a),ej={ciudad:s};
 for(const k of CAMPOS)if(k in base)falla('la base lleva un campo de una capa',{...ej,campo:k});
 const sinCapas=Object.fromEntries(Object.entries(entera).filter(([k])=>!CAMPOS.includes(k)));
 if(empacar(sinCapas)!==empacar(base))falla('la ciudad entera sin sus capas no es la base',ej);
 const antes=empacar(base),bp=desempacar(antes);
 for(const C of CAPAS_PLANO){const out=armarCapa(C.nombre,bp);
  if(Object.keys(out).sort().join()!==[...C.campos].sort().join())falla('una capa no devuelve justo sus campos',{...ej,capa:C.nombre,devuelve:Object.keys(out)});
  for(const k of C.campos)if(empacar(out[k])!==empacar(entera[k]))falla('una capa armada sobre la base no sale igual a la de la ciudad entera',{...ej,capa:C.nombre,campo:k});
  const sinEstas=Object.fromEntries(Object.entries(bp).filter(([k])=>!CAMPOS.includes(k)));
  if(empacar(sinEstas)!==antes)falla('una capa escribe en la base (movería lo comprado o lo pintado)',{...ej,capa:C.nombre});
  Object.assign(bp,out);}}

// 2. el servidor, con una carpeta de datos temporal
const DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));
// (el motor, el mismo que importa esta prueba —con la caché de ciudades si corre con registrar-cache.mjs—; lo demás, de src/)
const Bm=await import('../../src/engine/blueprint.js');
try{const C=crearCiudades({raiz:RAIZ,datos:DATOS,cargar:p=>p==='/src/engine/blueprint.js'?Promise.resolve(Bm):import(pathToFileURL(join(RAIZ,p)).href)}),a={seed:S0,team:3,parks:true};
 const gz2bp=gz=>desempacar(gunzipSync(gz).toString());
 const I0=await C.indice(a),b0=await C.base(a);
 if(I0.base.publicada)falla('una ciudad sin publicar aparece publicada',{});
 if(empacar(gz2bp(b0.gz))!==empacar(generarBase(a)))falla('sin publicar, la base del servidor no es la del motor',{});
 if(I0.capas.map(c=>c.nombre).join()!==CAPAS_PLANO.map(c=>c.nombre).join())falla('el índice no trae las capas del motor',{capas:I0.capas.map(c=>c.nombre)});
 const P=await C.publicar(a);if(!P.escrita)falla('publicar la primera vez no escribe',P);
 const P2=await C.publicar(a);if(P2.escrita)falla('publicar dos veces pisa la base publicada',P2);
 // (un motor que da otra base: se simula cambiando a mano la publicada —un cuarto más ancho y un nombre de la isla—)
 const dir=join(DATOS,'ciudades',C.claveDe(await C.args(a))),bpPub=gz2bp(readFileSync(join(dir,'base.json.gz')));
 const L=bpPub.lots.find(l=>l.levels?.[0]?.rooms?.length);L.levels[0].rooms[0].w+=1;bpPub.isla.lots[0].name='Residencias De Antes';
 writeFileSync(join(dir,'base.json.gz'),gzipSync(empacar(bpPub)));const meta=JSON.parse(readFileSync(join(dir,'ciudad.json'),'utf8'));meta.version='0123456789ab';writeFileSync(join(dir,'ciudad.json'),JSON.stringify(meta));
 const I1=await C.indice(a),b1=await C.base(a);
 if(I1.base.version!=='0123456789ab'||!I1.base.publicada)falla('publicada, el índice no da su versión',{version:I1.base.version});
 if(empacar(gz2bp(b1.gz))!==empacar(bpPub))falla('publicada, el servidor no entrega la guardada (la regeneró con el motor de ahora)',{});
 for(const c of I1.capas){const c0=I0.capas.find(x=>x.nombre===c.nombre);if(c0.version===c.version)falla('una capa no cambia de versión con la base',{capa:c.nombre});}
 // (y se arman sobre la publicada: la naturaleza de la base cambiada es la que da el motor sobre ella)
 {const capaN=gz2bp((await C.capa('naturaleza',a)).gz),bp=desempacar(empacar(bpPub));if(empacar(capaN)!==empacar(armarCapa('naturaleza',bp)))falla('una capa no se arma sobre la base publicada',{});}
 // (el interruptor: modo motor → la base del motor, y la publicada sólo anotada como dejada; modo publicada → la guardada de nuevo)
 C.ponerModo('motor');{const Im=await C.indice(a),bm=await C.base(a);
  if(Im.base.publicada||Im.base.dejada!=='0123456789ab'||Im.base.modo!=='motor')falla('con el modo motor, el índice no dice que deja de lado la publicada',{base:Im.base});
  if(empacar(gz2bp(bm.gz))!==empacar(generarBase(a)))falla('con el modo motor, la base no es la del motor',{});
  for(const c of Im.capas){const c0=I0.capas.find(x=>x.nombre===c.nombre);if(c0.version!==c.version)falla('con el modo motor, una capa no vuelve a la versión de la base del motor',{capa:c.nombre});}}
 C.ponerModo('publicada');{const Ip=await C.indice(a);if(Ip.base.version!=='0123456789ab'||!Ip.base.publicada)falla('de vuelta en modo publicada, no se entrega la guardada',{base:Ip.base});}
 const M=await C.publicar(a,{migrar:true});medidas=M.cambios||{};
 if(M.escrita)falla('migrar sin --si escribe',{});
 if(!(M.cambios?.['apartamentos (cuartos, puertas, ventanas)']?.cambian===1)||!(M.cambios?.['nombres de la isla']?.cambian===1)||!(M.cambios?.['paredes (lo que se pinta)']?.cambian>=1)||M.cambios?.['lotes (forma, pisos, uso)']?.cambian!==0)
  falla('migrar no dice bien qué se movería',{cambios:M.cambios});
 if(JSON.parse(readFileSync(join(dir,'ciudad.json'),'utf8')).version!=='0123456789ab')falla('migrar sin --si cambió la publicada',{});
 const M2=await C.publicar(a,{migrar:true,si:true});if(!M2.escrita||(await C.indice(a)).base.version===  '0123456789ab')falla('migrar con --si no escribe',{});
 if(!existsSync(join(DATOS,'planos')))falla('las piezas no se guardan en disco',{});}
catch(e){falla('el servidor de ciudades falló',{error:String(e?.stack||e).slice(0,300)});}
finally{rmSync(DATOS,{recursive:true,force:true});}

const mv=Object.entries(medidas).map(([k,v])=>`${k.split(' (')[0]} ${v.cambian}`).join(', ');
console.log(`base y capas · ${N} ciudad(es) · capas ${CAPAS_PLANO.map(c=>c.nombre+(c.depende.length?' (sobre '+c.depende.join(', ')+')':'')).join(', ')} · publicada y cambiada a mano: la migración dice ${mv||'—'} · ${Math.round((Date.now()-t0)/1000)} s`);
for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n        ${f.ej.map(e=>JSON.stringify(e)).join('\n        ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);process.exit(fallas.size?1:0);
