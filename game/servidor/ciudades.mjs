// LAS CIUDADES: LA BASE PUBLICADA Y LAS CAPAS (2026-12-07, Miguel: «¿podemos hacer que la semilla sea sólo para las edificaciones, calles, todo
// lo que realmente debería quedarse estático para siempre?»). El servidor entrega cada ciudad en piezas —engine/blueprint.js generarBase y
// CAPAS_PLANO—, cada una con su versión, y el navegador baja sólo la que cambió (src/lib/mapasGuardados.js):
//  · LA BASE: calles, lotes, edificios, apartamentos, la isla con sus casas —lo que se compra, se pinta y se camina—.
//     - Sin publicar (lo de hoy, mientras se construye el juego): la genera el motor de ahora; su versión es la firma de lo que importa
//       blueprint.js sin las capas (firmaBase). Un cambio en un árbol no la cambia.
//     - PUBLICADA (datos/ciudades/<clave>/base.json.gz y ciudad.json): queda congelada. Un motor nuevo no la vuelve a generar: así no se mueve
//       una propiedad comprada ni una pared pintada. Su versión es la huella de su archivo. Cambiarla es una MIGRACIÓN a propósito
//       (servidor/ciudad.mjs migrar), que antes dice qué se movería.
//  · LAS CAPAS (naturaleza, calle; mañana los animales): se arman sobre la base que se entrega —la publicada, si hay— y las capas de las que
//    dependen. Su versión: la de la base, la firma de sus archivos y lo que importan, y la de las capas de las que dependen.
//  · EL INTERRUPTOR (el mismo día, Miguel: «sí, agrégalo» —ver y probar una ciudad publicada con el motor de hoy—): con el modo «motor»
//    (datos/ciudades/modo.json, `node servidor/ciudad.mjs modo motor|publicada`) el servidor deja de lado las publicadas y entrega la base del
//    motor de ahora —el plano, las capas y lo que usa el servidor de la pintura: todo igual—. No borra ni cambia la publicada: al volver a
//    «publicada» se entrega de nuevo. El índice lo dice (base.dejada: la versión publicada que no se está usando).
// Todo se guarda comprimido en memoria y en datos/planos/ por versión (las de otra versión, se borran). cargar(ruta) da un módulo de src/
// —ssrLoadModule en vite, import() en node—. MYCITY_DATOS cambia la carpeta de datos (las pruebas usan una temporal).
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync,renameSync,unlinkSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import path from 'node:path';

const sha=(...partes)=>{const h=createHash('sha1');for(const p of partes)h.update(p);return h.digest('hex').slice(0,12);};
const escribir=(f,datos)=>{mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.'+process.pid+'.tmp';writeFileSync(tmp,datos);renameSync(tmp,f);};

export function crearCiudades({raiz,cargar,datos=process.env.MYCITY_DATOS||path.join(raiz,'datos')}){
 const SRC=path.join(raiz,'src'),PLANOS=path.join(datos,'planos'),CIUDADES=path.join(datos,'ciudades');
 let firmas=new Map();const enMemoria=new Map(),enCurso=new Map(),bases=new Map();
 // (la firma de unos archivos de src/ y de todo lo que importan, sin entrar por las aristas de `saltar` —blueprint.js → una capa—)
 const firmaDe=(entradas,saltar=new Set())=>{const k=entradas.join(',')+'|'+[...saltar].join(',');if(firmas.has(k))return firmas.get(k);
  const vistos=new Set(),pila=[...entradas];while(pila.length){const f=pila.pop();if(vistos.has(f)||!existsSync(f))continue;vistos.add(f);const txt=readFileSync(f,'utf8');
   for(const m of txt.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)){const d=path.resolve(path.dirname(f),m[1]);if(saltar.has(f+'>'+d))continue;pila.push(d);}}
  const v=sha(...[...vistos].sort().flatMap(f=>[path.relative(SRC,f),readFileSync(f)]));firmas.set(k,v);return v;};
 const motor=async()=>{const B=await cargar('/src/engine/blueprint.js'),E=await cargar('/src/lib/empaque.js'),Me=await cargar('/src/engine/medidas.js');return {B,E,JUEGO:Me.JUEGO};};
 const args=async a=>{const {JUEGO}=await motor();return {seed:+a.seed,team:+a.team,parks:a.parks==null?!!JUEGO.parques:!!a.parks};};
 const claveDe=a=>`${a.seed}-${a.team}-${a.parks?'p':'n'}`;
 const BLUEPRINT=path.join(SRC,'engine/blueprint.js'),EMPAQUE=path.join(SRC,'lib/empaque.js');
 const firmaBase=async()=>{const {B}=await motor(),saltar=new Set(B.CAPAS_PLANO.flatMap(c=>c.archivos.map(f=>BLUEPRINT+'>'+path.join(SRC,'engine',f))));return firmaDe([BLUEPRINT,EMPAQUE],saltar);};
 const guardada=a=>{const d=path.join(CIUDADES,claveDe(a)),m=path.join(d,'ciudad.json');if(!existsSync(m))return null;try{return {...JSON.parse(readFileSync(m,'utf8')),dir:d};}catch{return null;}};
 const MODO=path.join(CIUDADES,'modo.json'),modo=()=>{try{return JSON.parse(readFileSync(MODO,'utf8')).base==='motor'?'motor':'publicada';}catch{return 'publicada';}};
 const ponerModo=m=>{if(m!=='motor'&&m!=='publicada')throw Error('modo: motor o publicada');escribir(MODO,JSON.stringify({base:m,desde:new Date().toISOString()}));bases.clear();return m;};
 // (la publicada que se entrega: ninguna con el modo «motor»)
 const publicada=a=>modo()==='motor'?null:guardada(a);
 // (una pieza comprimida, de memoria, de disco o armada una sola vez aunque la pidan dos a la vez; las de otra versión de esa pieza y esa ciudad se borran)
 const pieza=async(nombre,v,a,armar)=>{const k=`${nombre}-${v}-${claveDe(a)}.json.gz`;if(enMemoria.has(k))return enMemoria.get(k);const f=path.join(PLANOS,k);
  if(existsSync(f)){const gz=readFileSync(f);enMemoria.set(k,gz);return gz;}if(enCurso.has(k))return enCurso.get(k);
  const p=(async()=>{const gz=gzipSync(await armar());escribir(f,gz);const fin=`-${claveDe(a)}.json.gz`;
   for(const n of readdirSync(PLANOS))if((n.startsWith(nombre+'-')&&n.endsWith(fin)&&n!==k)||/^[0-9a-f]{12}-/.test(n))try{unlinkSync(path.join(PLANOS,n));}catch{}/* (y las del formato de antes, la ciudad entera) */
   for(const m of [...enMemoria.keys()])if(m.startsWith(nombre+'-')&&m.endsWith(fin))enMemoria.delete(m);enMemoria.set(k,gz);return gz;})().finally(()=>enCurso.delete(k));
  enCurso.set(k,p);return p;};
 // LA BASE: {version, publicada, gz}
 const base=async a0=>{const a=await args(a0),P=publicada(a);
  if(P){/* (congelada) */const k='pub-'+P.version+'-'+claveDe(a);if(!enMemoria.has(k))enMemoria.set(k,readFileSync(path.join(P.dir,'base.json.gz')));return {version:P.version,publicada:P.publicada,gz:enMemoria.get(k)};}
  const v=await firmaBase(),G=guardada(a);return {version:v,publicada:null,dejada:G?G.version:null,gz:await pieza('base',v,a,async()=>{const {B,E}=await motor();return E.empacar(B.generarBase(a));})};};
 // (la base desempacada, una por versión: para armar las capas y para lo que el servidor necesita saber de la ciudad —las paredes, las viviendas—)
 const baseObjeto=async a0=>{const b=await base(a0),{E}=await motor(),k=claveDe(await args(a0));const ya=bases.get(k);if(ya?.version===b.version)return ya.bp;
  const bp=E.desempacar(gunzipSync(b.gz).toString());bases.set(k,{version:b.version,bp});return bp;};
 const versiones=async a0=>{const {B}=await motor(),b=await base(a0),out=new Map();
  for(const C of B.CAPAS_PLANO)out.set(C.nombre,sha(b.version,firmaDe([...C.archivos.map(f=>path.join(SRC,'engine',f)),EMPAQUE]),...C.depende.map(d=>out.get(d))));return {base:b,capas:out};};
 // UNA CAPA: {version, gz}. Se arma sobre una copia de la base con sus dependencias puestas (armarCapa no escribe en la base: validar-capas-base)
 const capa=async(nombre,a0)=>{const {B,E}=await motor(),C=B.CAPAS_PLANO.find(c=>c.nombre===nombre);if(!C)return null;const a=await args(a0),{capas:V}=await versiones(a);
  return {version:V.get(nombre),gz:await pieza('capa_'+nombre,V.get(nombre),a,async()=>{const bp=E.desempacar(E.empacar(await baseObjeto(a)));
   for(const d of C.depende)Object.assign(bp,E.desempacar(gunzipSync((await capa(d,a)).gz).toString()));return E.empacar(B.armarCapa(nombre,bp));})};};
 // EL ÍNDICE: qué piezas tiene la ciudad y la versión de cada una (el navegador baja las que no tiene)
 const indice=async a0=>{const {B}=await motor(),{base:b,capas:V}=await versiones(a0);
  return {base:{version:b.version,publicada:b.publicada,...(b.dejada?{dejada:b.dejada}:{}),modo:modo()},capas:B.CAPAS_PLANO.map(c=>({nombre:c.nombre,version:V.get(c.nombre),depende:c.depende,campos:c.campos}))};};
 // LA HUELLA DE UNA BASE, para la migración: por pieza, una huella por elemento —qué se mueve si se publica otra—
 const huella=async bp=>{const {E}=await motor(),Pr=await cargar('/src/engine/propiedades.js'),Mu=await cargar('/src/engine/muros.js'),Cm=await cargar('/src/engine/casas-muros.js'),h=x=>sha(E.empacar(x));
  return {'lotes (forma, pisos, uso)':bp.lots.map(l=>h({id:l.id,parts:l.parts,floors:l.floors,type:l.type,giro:l.giro})),
   'apartamentos (cuartos, puertas, ventanas)':bp.lots.map(l=>h(l.levels.map(v=>({r:v.rooms.map(q=>[q.id,q.type,q.x,q.y,q.w,q.h]),d:v.doors,w:v.windows,u:v.units})))),
   'casas del monte':(bp.isla.casas||[]).map(c=>h({x:c.x,z:c.z,w:c.w,spec:c.spec})),'nombres de la isla':(bp.isla.lots||[]).map(l=>h(l.name)),
   'propiedades (lo que se compra)':Pr.propiedadesDe(bp).map(h),'paredes (lo que se pinta)':[...Mu.paredesDeLaCiudad(bp),...Cm.paredesDeCasas(bp)].map(w=>h([w.numero,w.huella??w]))};};
 const comparar=(A,B_)=>Object.fromEntries(Object.keys(A).map(k=>{const x=A[k],y=B_[k]||[];let d=Math.abs(x.length-y.length);for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])d++;return [k,{cambian:d,de:Math.max(x.length,y.length)}];}));
 // PUBLICAR (la primera vez) o MIGRAR (cambiar una publicada; sin `si`, sólo dice qué se movería). → {publicada, version, cambios?, escrita}
 const publicar=async(a0,{migrar=false,si=false}={})=>{const a=await args(a0),P=guardada(a),{B,E}=await motor();
  if(P&&!migrar)return {publicada:P.publicada,version:P.version,escrita:false,razon:'ya está publicada: para cambiarla, migrar'};
  const nueva=B.generarBase(a),txt=E.empacar(nueva),gz=gzipSync(txt),version=sha(gz);let cambios=null;
  if(P){if(version===P.version)return {publicada:P.publicada,version,escrita:false,cambios:{},razon:'el motor de ahora da la misma base'};
   cambios=comparar(await huella(E.desempacar(gunzipSync(readFileSync(path.join(P.dir,'base.json.gz'))).toString())),await huella(nueva));if(!si)return {publicada:P.publicada,version:P.version,nueva:version,cambios,escrita:false};}
  const d=path.join(CIUDADES,claveDe(a)),fecha=new Date().toISOString();escribir(path.join(d,'base.json.gz'),gz);
  escribir(path.join(d,'ciudad.json'),JSON.stringify({version,publicada:fecha,motor:await firmaBase(),...(P?{antes:{version:P.version,publicada:P.publicada}}:{})},null,1));
  for(const k of [...enMemoria.keys()])if(k.startsWith('pub-'))enMemoria.delete(k);bases.delete(claveDe(a));return {publicada:fecha,version,cambios,escrita:true};};
 const estado=async a0=>{const a=await args(a0),P=guardada(a);return {ciudad:claveDe(a),publicada:P?{version:P.version,fecha:P.publicada,motor:P.motor}:null,motorDeAhora:await firmaBase(),modo:modo(),seEntrega:P&&modo()==='publicada'?'la publicada':'la del motor de ahora'};};
 return {indice,base,capa,baseObjeto,publicar,estado,modo,ponerModo,claveDe,args,invalidar:()=>{firmas=new Map();}};}
