// LO PINTADO, EN UNA BASE (2026-11-21, Miguel: «si quieres usa sqlite»). Hasta acá el pixel art vivía en el navegador
// ('fuga.grafitis'): se perdía al cambiar de navegador y nadie más lo veía. Esto es lo mismo en un archivo SQLite
// (game/datos/pintura.sqlite, fuera de git), con el SQLite que trae node (node:sqlite), sin dependencias:
//   · ciudad:   una fila por ciudad (semilla|jugadores) con la versión de sus paredes (engine/grafiti.js versionDeParedes);
//   · pared:    una fila por pared pintada: su número de 10 cifras, su huella, la grilla y los píxeles (el texto RLE);
//   · huerfana: lo pintado sobre una pared que ya no existe, apartado con la versión en que se perdió (no se borra).
// LOS MURALES (2026-11-24, engine/murales.js): además, cada pared publicada es de un DISEÑO (un grupo de paredes que se pintó como un
// lienzo), con su autor, sus votos y su protección; para pintar afuera se RESERVA y se trabaja en un BORRADOR que sólo ve su autor:
//   · diseno:   id, ciudad, autor, título, estado (borrador · publicado · reemplazado), sus paredes, cuándo se publicó, likes, dislikes;
//   · borrador: lo pintado de cada pared de un diseño en borrador (nadie más lo ve);
//   · reserva:  quién tiene tomada una pared y hasta cuándo (RESERVA.minutos; se renueva al guardar el borrador);
//   · voto:     uno por persona y por diseño.
// Para esto el servidor SÍ necesita el plano: plano(clave) → {paredes: Map(numero → pared)} (vite.config.js lo arma con el motor y lo
// guarda). Lo de antes —guardar, la conciliación— sigue igual.
// No arma el plano: guarda y devuelve. Quién concilia números y huellas es el motor (conciliar), del lado de quien tiene
// el plano; acá sólo se valida la FORMA de lo que llega (número, huella, grilla, y que el texto llene esa grilla).
import {DatabaseSync} from 'node:sqlite';
import {mandar} from './comprimir.mjs';
import {mkdirSync} from 'node:fs';
import {deflateSync,inflateSync} from 'node:zlib';
import path from 'node:path';
import {scryptSync,randomBytes,timingSafeEqual,createPublicKey,createVerify,generateKeyPairSync,createSign,createHash} from 'node:crypto';
import {deTexto,aTexto,reducir,GRAFITI,paletaDeTexto,POR,ampliarTexto,ampliarRGBA} from '../src/engine/grafiti.js';
import {validarDiseno,protegido,protegidoHasta,RESERVA,DISENO} from '../src/engine/murales.js';
import {propiedadDePared,puedePintar,razonParaNoTomar,razonDeLimite,propiedadDeEntrada} from '../src/engine/duenos.js';
import {propiedadesDe} from '../src/engine/propiedades.js';
import {MONEDA,razonParaNoComprar,dinero,diaDe,reinicioDe,PAQUETES} from '../src/engine/moneda.js';
import {CUPO,lugaresEnPiezas,baldosasDeTexto,razonDeCupo} from '../src/engine/cupo.js';
import {totalPlacas,placasDe,razonParaNoComprarCarro,modeloDe} from '../src/engine/concesionario.js';
import {plantaDe,validarDivisiones,paredesDeDivisiones} from '../src/engine/divisiones.js';
import {validarDiseno as validarCubo} from '../src/engine/cubo-diseno.js';
import {BIN,filaBin,cabezaBin} from '../src/engine/presencia-bin.js';

// (píxeles por lado de una pared, letras del texto, paredes por pedido y bytes del pedido. Una conciliación va en UN pedido
// —mudar y apartar son todo o nada— y la ciudad más grande tiene 26.764 paredes pintables: con 2.000 por pedido, la de 720 m
// con 2.974 pintadas no entraba —validar-guardado, equipo 16—)
export const LIMITE={lado:6000,texto:6e6,cambios:60000,bytes:256e6};/* (2026-12-10: con el píxel de 1 cm, 25 veces más: un muro de 18 × 3 m son 1800 × 300 píxeles) */
const ES={ciudad:/^\d{1,9}\|\d{1,3}$/,numero:/^\d{10}$/,huella:/^[0-9a-f]{16}$/,version:/^[0-9a-f]{16}$/};
// La forma de una pared pintada: null si está bien, o la razón.
export function revisar(numero,s){if(!ES.numero.test(String(numero)))return 'El número de pared no tiene 10 cifras.';if(!s||typeof s!=='object')return 'Falta lo pintado.';
 if(!ES.huella.test(String(s.h||'')))return 'Falta la huella de la pared.';if(!Number.isInteger(s.cols)||!Number.isInteger(s.rows)||s.cols<1||s.rows<1||s.cols>LIMITE.lado||s.rows>LIMITE.lado)return 'La grilla no es válida.';
 if(typeof s.t!=='string'||s.t.length>LIMITE.texto)return 'Lo pintado es demasiado largo.';const g=deTexto(s.t,s.cols,s.rows);if(!g)return 'Lo pintado no llena la grilla de esa pared.';
 const pal=paletaDeTexto(s.t);if(String(s.t).startsWith('p:')&&pal===GRAFITI.paleta)return 'La paleta propia no es válida.';/* (la paleta de cada mural: engine/grafiti.js aTexto) */
 for(let i=0;i<g.d.length;i++)if(g.d[i]>=pal.length)return 'Hay un color que no está en la paleta.';return null;}

// (la tabla de lo libre y sus consultas: la usan abrir —guardar— y murales —borrador, publicar, ponerLibre—, que no comparten alcance)
function crearLibre(db){
 db.exec('CREATE TABLE IF NOT EXISTS libre(ciudad TEXT NOT NULL,numero TEXT NOT NULL,huella TEXT NOT NULL,cols INTEGER NOT NULL,rows INTEGER NOT NULL,datos BLOB NOT NULL,actualizada TEXT NOT NULL,PRIMARY KEY(ciudad,numero)) WITHOUT ROWID');
 const QL={pone:db.prepare('INSERT INTO libre(ciudad,numero,huella,cols,rows,datos,actualizada) VALUES(?,?,?,?,?,?,?) ON CONFLICT(ciudad,numero) DO UPDATE SET huella=excluded.huella,cols=excluded.cols,rows=excluded.rows,datos=excluded.datos,actualizada=excluded.actualizada'),
  quita:db.prepare('DELETE FROM libre WHERE ciudad=? AND numero=?'),una:db.prepare('SELECT huella,cols,rows,datos FROM libre WHERE ciudad=? AND numero=?'),todas:db.prepare('SELECT numero,huella,cols,rows,datos FROM libre WHERE ciudad=?'),hay:db.prepare('SELECT 1 FROM libre WHERE ciudad=? AND numero=?')};
 const esLibre=(c,n)=>!!QL.hay.get(String(c),String(n)),deLibre=r=>r&&{h:r.huella,cols:r.cols,rows:r.rows,rgba:new Uint8Array(inflateSync(r.datos))};
 return {QL,esLibre,deLibre};}
const RAZON_LIBRE=n=>'La pared '+n+' tiene un lienzo libre: se pinta con el lienzo libre (o se borra ahí primero).';
// LA DENSIDAD DE LO GUARDADO (2026-12-10, engine/grafiti.js GRAFITI.px: el píxel pasó de 5 cm a 1 cm, dentro de la misma celda de 5 cm): la base
// anota a cuántos píxeles por lado de celda está lo pintado (meta.densidad; sin la fila, el de antes: 1). Si el motor pide otra, al abrir se
// amplía todo —pared, huérfana, borrador y libre—, cada píxel en un cuadro de k × k, en una sola transacción, y se anota. Así lo ya pintado
// sigue en su lugar, y la huella de cada pared no cambia (los cortes siguen en la celda).
export function migrarDensidad(db,por=POR){db.exec('CREATE TABLE IF NOT EXISTS meta(clave TEXT PRIMARY KEY,valor TEXT NOT NULL) WITHOUT ROWID');
 const r=db.prepare("SELECT valor FROM meta WHERE clave='densidad'").get(),antes=r?+r.valor:1;if(antes===por)return {k:1,paredes:0};
 if(!(antes>0)||por%antes)throw Error(`La base está a ${antes} píxeles por celda y el motor a ${por}: no se puede ampliar.`);const k=por/antes,n={paredes:0,huerfanas:0,borradores:0,libres:0};
 db.exec('BEGIN');try{
  for(const x of db.prepare('SELECT ciudad,numero,cols,rows,datos,pixeles FROM pared').all()){const a=ampliarTexto(x.datos,x.cols,x.rows,k);if(!a)continue;db.prepare('UPDATE pared SET cols=?,rows=?,datos=?,pixeles=? WHERE ciudad=? AND numero=?').run(a.cols,a.rows,a.t,x.pixeles*k*k,x.ciudad,x.numero);n.paredes++;}
  for(const x of db.prepare('SELECT id,cols,rows,datos FROM huerfana').all()){const a=ampliarTexto(x.datos,x.cols,x.rows,k);if(!a)continue;db.prepare('UPDATE huerfana SET cols=?,rows=?,datos=? WHERE id=?').run(a.cols,a.rows,a.t,x.id);n.huerfanas++;}
  for(const x of db.prepare('SELECT diseno,numero,cols,rows,datos FROM borrador').all()){const a=ampliarTexto(x.datos,x.cols,x.rows,k);if(!a)continue;db.prepare('UPDATE borrador SET cols=?,rows=?,datos=? WHERE diseno=? AND numero=?').run(a.cols,a.rows,a.t,x.diseno,x.numero);n.borradores++;}
  for(const x of db.prepare('SELECT ciudad,numero,cols,rows,datos FROM libre').all()){const a=ampliarRGBA(new Uint8Array(inflateSync(x.datos)),x.cols,x.rows,k);db.prepare('UPDATE libre SET cols=?,rows=?,datos=? WHERE ciudad=? AND numero=?').run(a.cols,a.rows,deflateSync(Buffer.from(a.rgba.buffer)),x.ciudad,x.numero);n.libres++;}
  db.prepare("INSERT INTO meta(clave,valor) VALUES('densidad',?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor").run(String(por));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 if(n.paredes+n.huerfanas+n.borradores+n.libres)console.log(`pintura: lo guardado pasó a ${por} píxeles por celda (×${k}): ${n.paredes} paredes, ${n.huerfanas} huérfanas, ${n.borradores} borradores, ${n.libres} libres`);return {k,...n};}
export function abrir(ruta,{plano=null,google=null,pagos=null}={}){if(ruta!==':memory:')mkdirSync(path.dirname(ruta),{recursive:true});const db=new DatabaseSync(ruta);
 db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS ciudad(clave TEXT PRIMARY KEY,version TEXT NOT NULL,paredes INTEGER NOT NULL,actualizada TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pared(ciudad TEXT NOT NULL,numero TEXT NOT NULL,huella TEXT NOT NULL,cols INTEGER NOT NULL,rows INTEGER NOT NULL,datos TEXT NOT NULL,pixeles INTEGER NOT NULL,actualizada TEXT NOT NULL,PRIMARY KEY(ciudad,numero)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS huerfana(id INTEGER PRIMARY KEY,ciudad TEXT NOT NULL,numero TEXT NOT NULL,huella TEXT NOT NULL,cols INTEGER NOT NULL,rows INTEGER NOT NULL,datos TEXT NOT NULL,version TEXT,desde TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS huerfana_ciudad ON huerfana(ciudad,huella);
  CREATE TABLE IF NOT EXISTS diseno(id INTEGER PRIMARY KEY,ciudad TEXT NOT NULL,autor TEXT NOT NULL,titulo TEXT NOT NULL,estado TEXT NOT NULL,paredes TEXT NOT NULL,privado INTEGER NOT NULL DEFAULT 0,creado TEXT NOT NULL,publicado TEXT,likes INTEGER NOT NULL DEFAULT 0,dislikes INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS diseno_ciudad ON diseno(ciudad,estado);
  CREATE TABLE IF NOT EXISTS borrador(diseno INTEGER NOT NULL,numero TEXT NOT NULL,huella TEXT NOT NULL,cols INTEGER NOT NULL,rows INTEGER NOT NULL,datos TEXT NOT NULL,PRIMARY KEY(diseno,numero)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS reserva(ciudad TEXT NOT NULL,numero TEXT NOT NULL,usuario TEXT NOT NULL,diseno INTEGER NOT NULL,vence TEXT NOT NULL,PRIMARY KEY(ciudad,numero)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS voto(diseno INTEGER NOT NULL,usuario TEXT NOT NULL,valor INTEGER NOT NULL,PRIMARY KEY(diseno,usuario)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS movimiento(id INTEGER PRIMARY KEY,ciudad TEXT NOT NULL,usuario TEXT NOT NULL,cantidad INTEGER NOT NULL,motivo TEXT NOT NULL,ref TEXT NOT NULL,cuando TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS movimiento_de ON movimiento(ciudad,usuario);
  CREATE TABLE IF NOT EXISTS google(sub TEXT PRIMARY KEY,usuario TEXT NOT NULL UNIQUE,desde TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS cuenta(usuario TEXT PRIMARY KEY,sal TEXT NOT NULL,huella TEXT NOT NULL,creada TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS sesion(token TEXT PRIMARY KEY,usuario TEXT NOT NULL,vence TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS propiedad(ciudad TEXT NOT NULL,clave TEXT NOT NULL,usuario TEXT NOT NULL,desde TEXT NOT NULL,PRIMARY KEY(ciudad,clave)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS division(ciudad TEXT NOT NULL,lote INTEGER NOT NULL,nivel INTEGER NOT NULL,unidad INTEGER NOT NULL,usuario TEXT NOT NULL,datos TEXT NOT NULL,prefijo TEXT NOT NULL,y0 REAL NOT NULL,actualizada TEXT NOT NULL,PRIMARY KEY(ciudad,lote,nivel,unidad)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS cubo(usuario TEXT PRIMARY KEY,version INTEGER NOT NULL,datos TEXT NOT NULL,actualizado TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS carro(ciudad TEXT NOT NULL,placa TEXT NOT NULL,usuario TEXT NOT NULL,ref TEXT NOT NULL,color TEXT NOT NULL,comprado TEXT NOT NULL,PRIMARY KEY(ciudad,placa)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS carro_de ON carro(ciudad,usuario);`);
 // LO LIBRE, POR PARED (2026-12-10, Miguel: «que sobreviva» —el lienzo libre se perdía si cambiaba la base del plano, porque las piezas se
 // rehacían de la paleta, y una pared de paleta guardada encima lo pisaba—): lo pintado con el lienzo libre (servidor/pieles.mjs pintarLibre)
 // se guarda acá pared por pared, con su huella —como lo de paleta—, en RGBA comprimido. Es LO QUE VALE de esa pared: al pintarla libre se
 // le quita lo de paleta, y mientras tenga lo libre, la paleta no la pisa (borrador, publicar y guardar dicen por qué). Borrada entera en el
 // lienzo libre, la fila se va y la pared vuelve a quedar para la paleta.
 const {QL,esLibre}=crearLibre(db);
 migrarDensidad(db);
 // (la pared publicada sabe de qué diseño es y en qué versión va: un borrador hecho sobre otra versión no se publica encima)
 for(const c of ['diseno INTEGER','version INTEGER NOT NULL DEFAULT 0'])try{db.exec('ALTER TABLE pared ADD COLUMN '+c);}catch{}
 const q={ciudad:db.prepare('SELECT version,paredes,actualizada FROM ciudad WHERE clave=?'),paredes:db.prepare('SELECT numero,huella,cols,rows,datos FROM pared WHERE ciudad=?'),una:db.prepare('SELECT numero,huella,cols,rows,datos FROM pared WHERE ciudad=? AND numero=?'),
  pone:db.prepare('INSERT INTO pared(ciudad,numero,huella,cols,rows,datos,pixeles,actualizada) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(ciudad,numero) DO UPDATE SET huella=excluded.huella,cols=excluded.cols,rows=excluded.rows,datos=excluded.datos,pixeles=excluded.pixeles,actualizada=excluded.actualizada'),
  quita:db.prepare('DELETE FROM pared WHERE ciudad=? AND numero=?'),aparta:db.prepare('INSERT INTO huerfana(ciudad,numero,huella,cols,rows,datos,version,desde) VALUES(?,?,?,?,?,?,?,?)'),
  huerfanas:db.prepare('SELECT COUNT(*) n FROM huerfana WHERE ciudad=?'),version:db.prepare('INSERT INTO ciudad(clave,version,paredes,actualizada) VALUES(?,?,?,?) ON CONFLICT(clave) DO UPDATE SET version=excluded.version,paredes=excluded.paredes,actualizada=excluded.actualizada')};
 const qm={pared:db.prepare('SELECT COUNT(*) n,MAX(actualizada) m FROM pared WHERE ciudad=?'),diseno:db.prepare("SELECT COUNT(*) n,MAX(publicado) m FROM diseno WHERE ciudad=? AND estado='publicado'"),division:db.prepare('SELECT COUNT(*) n,MAX(actualizada) m FROM division WHERE ciudad=?'),propiedad:db.prepare('SELECT COUNT(*) n,MAX(desde) m FROM propiedad WHERE ciudad=?')};
 const pixeles=(s)=>{const g=deTexto(s.t,s.cols,s.rows);let n=0;for(let i=0;i<g.d.length;i++)if(g.d[i])n++;return n;};
 // LAS PAREDES QUE CAMBIARON (2026-12-08, Miguel: «arranca» —que cada trazo de alguien no haga bajar a todos la pintura de la ciudad entera—):
 // cada escritura de una pared —pintada, borrada, mudada, apartada, publicada— la anota acá; la conexión permanente
 // (servidor/presencia-ws.mjs) las saca una vez por segundo con cambiosPintura() y avisa a los de esa ciudad, que piden SÓLO esas
 // (paredes()). Se anota en la sentencia misma: un camino nuevo que escriba paredes no se puede olvidar de avisar.
 const reducidas=new Map();/* (las grillas gruesas ya hechas: numero|versión|f → {fc, fr, t}) */
 const cambiadas=new Map(),anota=(c,n)=>{c=String(c);(cambiadas.get(c)||cambiadas.set(c,new Set()).get(c)).add(String(n));};
 const avisa=st=>{const run=st.run.bind(st);st.run=(c,n,...r)=>{const x=run(c,n,...r);anota(c,n);return x;};return st;};avisa(q.pone);avisa(q.quita);
 return {
  // Lo pintado de una ciudad: {version, paredes: {numero: {h, cols, rows, t}}, huerfanas: cuántas hay apartadas}.
  leer(clave){if(!ES.ciudad.test(String(clave)))return {error:'Esa ciudad no es válida.'};const c=q.ciudad.get(clave),paredes={};for(const r of q.paredes.all(clave))paredes[r.numero]={h:r.huella,cols:r.cols,rows:r.rows,t:r.datos};
   return {ciudad:clave,version:c?.version||null,total:c?.paredes||0,paredes,huerfanas:q.huerfanas.get(clave).n};},
  // Un pedido: {version?, total?, cambios: {numero: pared | null (borrar)}, mudadas: [{de, a}], huerfanas: [numero]}.
  // Todo o nada: si una pared viene mal, no se guarda ninguna.
  guardar(clave,{version=null,total=0,cambios={},mudadas=[],huerfanas=[],reemplazarLibre=false}={},ahora=new Date().toISOString()){
   if(!ES.ciudad.test(String(clave)))return {ok:false,razon:'Esa ciudad no es válida.'};if(version!=null&&!ES.version.test(String(version)))return {ok:false,razon:'La versión no es válida.'};
   const saltadas=[],E=Object.entries(cambios||{}).filter(([n,s])=>{if(s!==null&&esLibre(clave,n)&&!reemplazarLibre){saltadas.push(n);return false;}return true;});/* (las libres no se pisan: se saltan —todo o nada sería que una copia vieja del plano 2D no guardara nada—) */if(E.length+mudadas.length+huerfanas.length>LIMITE.cambios)return {ok:false,razon:'Demasiadas paredes en un pedido.'};
   for(const [n,s] of E)if(s!==null){const mal=revisar(n,s);if(mal)return {ok:false,razon:mal,numero:n};}else if(!ES.numero.test(n))return {ok:false,razon:'El número de pared no tiene 10 cifras.',numero:n};
   for(const m of mudadas)if(!ES.numero.test(String(m?.de))||!ES.numero.test(String(m?.a)))return {ok:false,razon:'Una mudanza no es válida.'};
   for(const n of huerfanas)if(!ES.numero.test(String(n)))return {ok:false,razon:'Una huérfana no es válida.'};
   const antes=q.ciudad.get(clave)?.version||null,r={ok:true,guardadas:0,borradas:0,mudadas:0,apartadas:0,...(saltadas.length?{libres:saltadas}:{})};
   db.exec('BEGIN');try{
    // (primero se apartan y se sacan las que dejan su número: una mudanza puede caer en un número que otra deja libre)
    for(const n of huerfanas){const p=q.una.get(clave,n);if(!p)continue;q.aparta.run(clave,n,p.huella,p.cols,p.rows,p.datos,antes,ahora);q.quita.run(clave,n);r.apartadas++;}
    for(const m of mudadas){if(q.una.get(clave,m.de)){q.quita.run(clave,m.de);r.mudadas++;}}
    for(const [n,s] of E){if(s===null){r.borradas+=Number(q.quita.run(clave,n).changes);}else{q.pone.run(clave,n,s.h,s.cols,s.rows,s.t,pixeles(s),ahora);r.guardadas++;}}
    if(version)q.version.run(clave,version,total|0,ahora);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');return {ok:false,razon:'No se pudo guardar: '+e.message};}
   return r;},
  // LA MARCA (2026-11-29, que lo que pinta una persona lo vea otra): un texto corto que cambia cuando cambia lo que se VE de la ciudad —una
  // pared pintada, borrada o mudada, un diseño publicado, una división—. El juego la pregunta cada pocos segundos (barata: tres cuentas) y
  // sólo si cambió vuelve a traer lo pintado. Los votos y las reservas no la mueven: no cambian lo que se ve.
  // UNAS PAREDES (2026-12-08): {ciudad, paredes: {numero: {h, cols, rows, v, t} | null (ya no está pintada)}}; a lo sumo PINTURA.lote. v: la
  // versión de lo pintado (un hash corto). Con f > 1 (el detalle según la distancia, engine/grafiti.js reducir), la grilla f veces más gruesa:
  // {h, cols, rows (las de la pared), v, f, fc, fr (las de la grilla gruesa), t}; se guarda en memoria por versión.
  paredes(clave,numeros,f=1){if(!ES.ciudad.test(String(clave)))return {error:'Esa ciudad no es válida.'};f=PINTURA.detalles.includes(+f)?+f:1;const out={};
   for(const n of (Array.isArray(numeros)?numeros:[]).map(String).filter(n=>ES.numero.test(n)).slice(0,PINTURA.lote)){const r=q.una.get(clave,n);if(!r){out[n]=null;continue;}
    const v=versionPintura(r.datos),o={h:r.huella,cols:r.cols,rows:r.rows,v};if(f===1){o.t=r.datos;out[n]=o;continue;}
    const k=n+'|'+v+'|'+f;let red=reducidas.get(k);if(!red){const g=reducir(deTexto(r.datos,r.cols,r.rows),f);red={fc:g.cols,fr:g.rows,t:aTexto(g,paletaDeTexto(r.datos))};/* (con su paleta) */if(reducidas.size>PINTURA.memoria)reducidas.clear();reducidas.set(k,red);}
    out[n]={...o,f,...red};}
   return {ciudad:clave,paredes:out};},
  // EL ÍNDICE (2026-12-08): lo pintado de una ciudad SIN los píxeles —{version, total, paredes: {numero: {h, cols, rows, v}}, huerfanas}—, para
  // conciliar y decidir qué pedir y con cuánto detalle (lib/pinturaGuardada.js sincronizar).
  indicePintura(clave){if(!ES.ciudad.test(String(clave)))return {error:'Esa ciudad no es válida.'};const c=q.ciudad.get(clave),paredes={};
   for(const r of q.paredes.all(clave))paredes[r.numero]={h:r.huella,cols:r.cols,rows:r.rows,v:versionPintura(r.datos)};
   return {ciudad:clave,version:c?.version||null,total:c?.paredes||0,paredes,huerfanas:q.huerfanas.get(clave).n};},
  // (las paredes que cambiaron desde la última vez, por ciudad: [[ciudad, [numero…]]]; las saca —la próxima vez, sólo las nuevas—)
  cambiosPintura(){const out=[...cambiadas].map(([c,ns])=>[c,[...ns]]);cambiadas.clear();return out;},
  marca(clave){if(!ES.ciudad.test(String(clave)))return {error:'Esa ciudad no es válida.'};const p=qm.pared.get(clave),d=qm.diseno.get(clave),v=qm.division.get(clave),o=qm.propiedad.get(clave);
   return {ciudad:clave,marca:[p.n,p.m||'',d.n,d.m||'',v.n,v.m||'',o.n,o.m||''].join('|')};},
  ...murales(db,q,plano,pixeles,google,avisa,pagos),
  cerrar(){db.close();}};}

// LAS OPERACIONES DE LOS MURALES. Cada una: {ok, …} o {ok:false, razon, conflictos?}. usuario: quién pide (por ahora, el nombre
// que manda el juego: todavía no hay cuentas). ahora: para las pruebas.
const ES_USUARIO=/^[\p{L}\p{N}_.-]{1,40}$/u;
// LA PRESENCIA (2026-11-29, Miguel: «cada jugador tiene su ciudad y sus personajes en local; del otro sólo viaja su punto, y se muestra cuando
// aparece»): cada jugador manda su punto —dónde está, hacia dónde mira y si camina— unas veces por segundo y recibe los de los demás de esa
// ciudad. Vive en la memoria del servidor, no en la base: un punto que no se renueva en PRESENCIA.vence segundos, se va. (Va por HTTP o, desde el
// 2026-12-07, por una conexión permanente: servidor/presencia-ws.mjs.)
// CERCANOS Y UNA FOTO POR CIUDAD (2026-12-07, Miguel: «sí, ataca el cuello de botella» —harness/pruebas/medir-carga.mjs: con 1000 en una ciudad
// la CPU llegaba al tope y el 64% se iba en serializar la lista de TODOS para cada uno, 4 veces por segundo; 63 KB por respuesta—). Ahora:
//  · una FOTO por ciudad, a lo sumo cada PRESENCIA.foto ms (y al entrar alguien o cambiar un cubo): cada punto se escribe UNA vez, ya en texto,
//    en su celda de PRESENCIA.celda m;
//  · a cada uno le llegan sólo los cercanos: las celdas alrededor de la suya, de adentro hacia afuera, hasta PRESENCIA.anillos anillos o
//    PRESENCIA.vecinos puntos (el juego dibuja de cerca 160 caras y 24 nombres; de lejos, un cubo de unos píxeles);
//  · en filas [u, x, y, z, yaw, anda, v] en vez de objetos con nombres, y la respuesta UNA vez por celda y por foto, ya en bytes: todos los de
//    una celda reciben lo mismo —con su propia fila adentro, que el juego se salta—. Así cada pedido no arma nada: 500 → 2000 en una ciudad.
// EN BINARIO Y SÓLO LO QUE CAMBIÓ (2026-12-08, Miguel: «dale, hazlo y mídelo» —por WebSocket se ganaba poco: lo que pesaba eran los bytes
// de cada fila—). Por la conexión permanente: cada jugador tiene un número en su ciudad (su nombre se pide una vez), las filas van en binario
// (engine/presencia-bin.js: 15 bytes, no ~41) y no todas cada vez: cada PRESENCIA.completoCada tics, todos los cercanos —un mensaje
// COMPLETO—; en los otros, sólo los de los PRESENCIA.anillosCerca primeros anillos que se movieron desde el tic anterior —PARCIAL; vacío, no
// se manda—. Por HTTP sigue todo en texto, como antes.
export const PRESENCIA={cada:.25,vence:6,tope:2000,ciudades:50,foto:100,celda:48,anillos:3,vecinos:150,completoCada:4,anillosCerca:1};// (ciudades: cuántas se cuentan de una vez en `gente`)
// (los cubos que se piden de una vez)
export const CUBOS={lote:10};
// (cuántas paredes se piden de una vez —paredes()—)
export const PINTURA={lote:200,detalles:[1,4,16],memoria:20000};
const versionPintura=t=>createHash('sha1').update(String(t)).digest('hex').slice(0,12);// (2026-12-05, el bloque alto: un diseño llega a 128 KB —uno de una imagen o dibujado a mano, de 6 a 26 KB—: de a 10, lo común son ~200 KB por respuesta)
// LAS CUENTAS (2026-11-29, Miguel: «sigue como consideres mejor» → que nadie se haga pasar por otro): un nombre se PROTEGE con una clave.
//  · registrar {usuario, clave}: si el nombre no tiene cuenta, la crea (la clave no se guarda: su huella scrypt con sal) y abre una sesión;
//  · entrar {usuario, clave}: abre una sesión —un token al azar que el juego guarda y manda con cada pedido—;
//  · un nombre CON cuenta sólo actúa con una sesión suya: crear, publicar, votar, tomar… se niegan sin ella, y sus borradores no se leen;
//  · un nombre SIN cuenta sigue como siempre (las pruebas, jugar en la propia máquina): la cuenta es lo que lo vuelve de alguien.
// CUENTA: el largo mínimo de la clave, cuántos intentos fallidos seguidos y cuánto se espera después, y cuánto dura una sesión.
// ENTRAR CON GOOGLE (2026-11-29, Miguel: «la idea es multijugador con la cuenta de Google»): el juego recibe de Google un comprobante firmado
// (un JWT) y lo manda; acá se verifica —la firma RS256 con las llaves públicas de Google, que es de Google (iss), que es para ESTE juego (aud:
// el ID de cliente) y que no venció— y de su `sub` (el número de esa cuenta de Google, que no cambia) sale quién es. No se guarda el correo ni
// la foto: sólo sub → nombre en el juego. El nombre, la primera vez: el que ya usaba en este navegador si no era de nadie con cuenta (así lo
// que tenía —su propiedad, su saldo— sigue siendo suyo), o su nombre de pila de Google; si está tomado, con un número.
// google: {clientId, llaves?: async () => [jwk]} (llaves: para las pruebas; si falta, se bajan de GOOGLE.certs y se guardan una hora).
export const GOOGLE={certs:'https://www.googleapis.com/oauth2/v3/certs',emisores:['accounts.google.com','https://accounts.google.com'],cacheMin:60,holguraSeg:60};
const b64u=s=>Buffer.from(String(s).replace(/-/g,'+').replace(/_/g,'/'),'base64');
let llavesGoogle=null;
async function llavesDe(google){if(google.llaves)return google.llaves();if(llavesGoogle&&llavesGoogle.hasta>Date.now())return llavesGoogle.keys;const r=await fetch(GOOGLE.certs);if(!r.ok)throw Error('Google no entregó sus llaves.');
 llavesGoogle={keys:(await r.json()).keys||[],hasta:Date.now()+GOOGLE.cacheMin*6e4};return llavesGoogle.keys;}
// → {ok, sub, nombre} o {ok:false, razon}
export async function verificarGoogle(credential,google,ahora=Date.now()){if(!google?.clientId)return {ok:false,razon:'Entrar con Google no está configurado en este servidor.'};
 const p=String(credential||'').split('.');if(p.length!==3)return {ok:false,razon:'El comprobante de Google no es válido.'};let h,c;try{h=JSON.parse(b64u(p[0]));c=JSON.parse(b64u(p[1]));}catch{return {ok:false,razon:'El comprobante de Google no es válido.'};}
 if(h.alg!=='RS256')return {ok:false,razon:'El comprobante de Google no es válido.'};let jwk;try{jwk=(await llavesDe(google)).find(k=>k.kid===h.kid);}catch(e){return {ok:false,razon:e.message};}
 if(!jwk)return {ok:false,razon:'El comprobante no está firmado con una llave de Google.'};
 let firma=false;try{firma=createVerify('RSA-SHA256').update(p[0]+'.'+p[1]).verify(createPublicKey({key:jwk,format:'jwk'}),b64u(p[2]));}catch{}if(!firma)return {ok:false,razon:'La firma del comprobante no es de Google.'};
 if(!GOOGLE.emisores.includes(c.iss))return {ok:false,razon:'El comprobante no lo emitió Google.'};if(c.aud!==google.clientId)return {ok:false,razon:'El comprobante es para otra aplicación.'};
 const s=ahora/1000;if(!(c.exp>s-GOOGLE.holguraSeg))return {ok:false,razon:'El comprobante de Google venció: entra de nuevo.'};if(c.nbf&&c.nbf>s+GOOGLE.holguraSeg)return {ok:false,razon:'El comprobante de Google todavía no vale.'};
 if(!c.sub)return {ok:false,razon:'El comprobante de Google no dice de quién es.'};return {ok:true,sub:String(c.sub),nombre:String(c.given_name||c.name||'').trim()};}
// GOOGLE SIMULADO (2026-11-29, Miguel: «por ahora simulemos todo para seguir trabajando en local: una cuenta de Google simulada»): sin ID de
// cliente de verdad, el servidor hace de Google. googleSimulado() arma una configuración con una llave propia —nace con el servidor, vive en
// memoria— y `emitir(cuenta)`, que firma un comprobante con la MISMA forma que el de Google para una cuenta inventada (un correo cualquiera:
// su sub sale de él). Lo demás es el camino de verdad: el juego manda el comprobante y verificarGoogle lo revisa igual. El día que haya ID de
// cliente, se pone y esto no se usa: con un ID real NO se emiten comprobantes simulados.
export const SIMULADO={clientId:'simulado.mycity.local',dominio:'mycity.local',duraSeg:3600};
export function googleSimulado(){const par=generateKeyPairSync('rsa',{modulusLength:2048}),kid='sim-'+randomBytes(4).toString('hex'),jwk={...par.publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'},u64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 return {clientId:SIMULADO.clientId,simulado:true,llaves:async()=>[jwk],
  emitir(cuenta,ahora=Date.now()){const c=String(cuenta||'').trim().toLowerCase();if(!/^[a-z0-9._-]{1,40}(@[a-z0-9.-]{1,60})?$/.test(c))return {ok:false,razon:'Escribe una cuenta simulada: un nombre o un correo, sin espacios.'};
   const correo=c.includes('@')?c:c+'@'+SIMULADO.dominio,nombre=correo.split('@')[0],s=Math.floor(ahora/1000),a=u64({alg:'RS256',kid,typ:'JWT'})+'.'+u64({iss:GOOGLE.emisores[1],aud:SIMULADO.clientId,sub:'sim-'+createHash('sha256').update(correo).digest('hex').slice(0,20),given_name:nombre[0].toUpperCase()+nombre.slice(1),iat:s,exp:s+SIMULADO.duraSeg});
   return {ok:true,credential:a+'.'+createSign('RSA-SHA256').update(a).sign(par.privateKey).toString('base64url'),cuenta:correo};}};}
export const CUENTA={claveMin:6,claveMax:200,intentos:5,esperaMin:5,sesionDias:60};
function murales(db,q,plano,pixeles,google=null,avisa=st=>st,pagos=null){const {QL,esLibre,deLibre}=crearLibre(db);
 const Q={diseno:db.prepare('SELECT * FROM diseno WHERE id=?'),nuevo:db.prepare("INSERT INTO diseno(ciudad,autor,titulo,estado,paredes,privado,creado) VALUES(?,?,?,'borrador',?,?,?)"),
  publicados:db.prepare("SELECT * FROM diseno WHERE ciudad=? AND estado='publicado'"),deMio:db.prepare("SELECT * FROM diseno WHERE ciudad=? AND autor=? AND estado='borrador'"),
  reserva:db.prepare('SELECT * FROM reserva WHERE ciudad=? AND numero=?'),reservas:db.prepare('SELECT * FROM reserva WHERE ciudad=? AND vence>?'),
  reserva_pone:db.prepare('INSERT INTO reserva(ciudad,numero,usuario,diseno,vence) VALUES(?,?,?,?,?) ON CONFLICT(ciudad,numero) DO UPDATE SET usuario=excluded.usuario,diseno=excluded.diseno,vence=excluded.vence'),
  reserva_quita:db.prepare('DELETE FROM reserva WHERE ciudad=? AND diseno=?'),
  bor_pone:db.prepare('INSERT INTO borrador(diseno,numero,huella,cols,rows,datos) VALUES(?,?,?,?,?,?) ON CONFLICT(diseno,numero) DO UPDATE SET huella=excluded.huella,cols=excluded.cols,rows=excluded.rows,datos=excluded.datos'),
  bor:db.prepare('SELECT * FROM borrador WHERE diseno=?'),pared:db.prepare('SELECT numero,diseno,version FROM pared WHERE ciudad=? AND numero=?'),
  publica:db.prepare('INSERT INTO pared(ciudad,numero,huella,cols,rows,datos,pixeles,actualizada,diseno,version) VALUES(?,?,?,?,?,?,?,?,?,1) ON CONFLICT(ciudad,numero) DO UPDATE SET huella=excluded.huella,cols=excluded.cols,rows=excluded.rows,datos=excluded.datos,pixeles=excluded.pixeles,actualizada=excluded.actualizada,diseno=excluded.diseno,version=pared.version+1'),
  estado:db.prepare('UPDATE diseno SET estado=?,publicado=? WHERE id=?'),titulo:db.prepare('UPDATE diseno SET titulo=? WHERE id=?'),paredesDe:db.prepare('UPDATE diseno SET paredes=? WHERE id=?'),
  voto:db.prepare('SELECT valor FROM voto WHERE diseno=? AND usuario=?'),voto_pone:db.prepare('INSERT INTO voto(diseno,usuario,valor) VALUES(?,?,?) ON CONFLICT(diseno,usuario) DO UPDATE SET valor=excluded.valor'),
  voto_quita:db.prepare('DELETE FROM voto WHERE diseno=? AND usuario=?'),divs:db.prepare('SELECT * FROM division WHERE ciudad=?'),div_pone:db.prepare('INSERT INTO division(ciudad,lote,nivel,unidad,usuario,datos,prefijo,y0,actualizada) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(ciudad,lote,nivel,unidad) DO UPDATE SET usuario=excluded.usuario,datos=excluded.datos,prefijo=excluded.prefijo,y0=excluded.y0,actualizada=excluded.actualizada'),div_quita:db.prepare('DELETE FROM division WHERE ciudad=? AND lote=? AND nivel=? AND unidad=?'),cuenta:db.prepare('SELECT SUM(valor>0) l,SUM(valor<0) d FROM voto WHERE diseno=?'),votos:db.prepare('UPDATE diseno SET likes=?,dislikes=? WHERE id=?')};
 avisa(Q.publica);/* (publicar escribe paredes: también avisa) */
 const fila=d=>d&&{id:d.id,autor:d.autor,titulo:d.titulo,estado:d.estado,paredes:JSON.parse(d.paredes),privado:!!d.privado,publicado:d.publicado,likes:d.likes,dislikes:d.dislikes,creado:d.creado};
 const vence=ahora=>new Date(Date.parse(ahora)+RESERVA.minutos*60e3).toISOString();
 // (las paredes de las divisiones que puso cada quien —engine/divisiones.js—: también se pintan)
 const deDivisiones=ciudad=>{const m=new Map();for(const r of Q.divs.all(ciudad))for(const w of paredesDeDivisiones({lote:r.lote,nivel:r.nivel,unidad:r.unidad,prefijo:r.prefijo,y0:r.y0},JSON.parse(r.datos)))m.set(w.numero,w);return m;};
 const delPlano=(ciudad,numeros)=>{const P=plano?.(ciudad);if(!P)return {razon:'El servidor no tiene el plano de esa ciudad.'};const D=deDivisiones(ciudad),ws=[];for(const n of numeros){const w=P.paredes.get(String(n))||D.get(String(n));if(!w)return {razon:'La pared '+n+' no es pintable en esta ciudad.'};ws.push(w);}return {ws};};
 const puntos=new Map();/* (la presencia: ciudad → usuario → su punto) */
 // (el número de cada jugador en su ciudad —para el binario—: no se repite mientras el servidor vive, hasta 2²⁴; se suelta cuando su punto se va)
 const ids=new Map(),idDe=(ciudad,u)=>{let I=ids.get(ciudad);if(!I)ids.set(ciudad,I={sig:1,de:new Map(),nombre:new Map()});let id=I.de.get(u);
  if(id==null){id=I.sig;I.sig=I.sig>=0xffffff?1:I.sig+1;I.de.set(u,id);I.nombre.set(id,u);}return id;};
 const quita=(ciudad,C,u)=>{C.delete(u);const I=ids.get(ciudad),id=I?.de.get(u);if(id!=null){I.de.delete(u);I.nombre.delete(id);}};
 // (la foto de una ciudad: {t, sucia, celdas: Map(clave de celda → {us: [nombres], filas: [texto]})}; se rehace si pasó PRESENCIA.foto o está sucia)
 const fotos=new Map(),celdaDe=(x,z)=>(Math.floor(x/PRESENCIA.celda)+32768)*65536+(Math.floor(z/PRESENCIA.celda)+32768);
 const fotoDe=(clave,C,ahora)=>{let F=fotos.get(clave);if(F&&!F.sucia&&ahora-F.t<PRESENCIA.foto&&ahora>=F.t)return F;F={t:ahora,sucia:false,celdas:new Map(),listos:new Map(),bin:new Map(),hay:0};fotos.set(clave,F);
  for(const [u,p] of C){if(ahora-p.t>PRESENCIA.vence*1000){quita(clave,C,u);continue;}const k=celdaDe(p.x,p.z),c=F.celdas.get(k)||F.celdas.set(k,{us:[],pts:[],filas:null}).get(k);
   c.us.push(u);c.pts.push(p);}F.hay=C.size;return F;};
 // (las filas de una celda: en texto para HTTP, la primera vez que se piden; en binario, una por punto —se guarda en el punto, que es nuevo
 // cada vez que se mueve, mientras no cambie su cubo—)
 const filasDe=c=>c.filas||(c.filas=c.us.map((u,i)=>{const p=c.pts[i];return `[${JSON.stringify(u)},${p.x},${p.y},${p.z},${p.yaw},${p.anda},${versionDe(u)}]`;}));
 const binDe=(u,p)=>{const v=versionDe(u);if(!p.bin||p.binV!==v){p.bin=filaBin({id:p.id,x:p.x,y:p.y,z:p.z,yaw:p.yaw,anda:p.anda,v});p.binV=v;}return p.bin;};
 // (recorrer las celdas alrededor de (x, z), de adentro hacia afuera, hasta `anillos`, llamando cada(celda, i) hasta que devuelva false)
 const alrededor=(x,z,anillos,cada)=>{const ix=Math.floor(x/PRESENCIA.celda),iz=Math.floor(z/PRESENCIA.celda);
  const toma=(i,j)=>{const c=fotoCeldas.get((i+32768)*65536+(j+32768));if(!c)return true;for(let n=0;n<c.us.length;n++)if(cada(c,n)===false)return false;return true;};
  for(let r=0;r<=anillos;r++){if(!r){if(!toma(ix,iz))return;continue;}for(let d=-r;d<=r;d++){if(!toma(ix+d,iz-r)||!toma(ix+d,iz+r))return;}for(let d=-r+1;d<=r-1;d++){if(!toma(ix-r,iz+d)||!toma(ix+r,iz+d))return;}}};
 let fotoCeldas=null;
 // (el mensaje binario de la celda de (x, z): completo —todos, hasta PRESENCIA.vecinos + 1— o parcial —los de cerca que cambiaron desde
 // `desde`, incluida—; uno por celda, tipo y `desde` en esta foto; null si el parcial no trae a nadie)
 const binarioDe=(F,x,z,completo,desde)=>{const k=celdaDe(x,z)+(completo?'c':'p'+desde);if(F.bin.has(k))return F.bin.get(k);const out=[],tope=PRESENCIA.vecinos+1;fotoCeldas=F.celdas;
  alrededor(x,z,completo?PRESENCIA.anillos:PRESENCIA.anillosCerca,(c,n)=>{const p=c.pts[n];if(completo||p.cambio>=desde)out.push(binDe(c.us[n],p));return out.length<tope;});
  const b=!completo&&!out.length?null:Buffer.concat([cabezaBin(completo?BIN.completo:BIN.parcial,F.hay,F.t),...out]);F.bin.set(k,b);return b;};
 // (la respuesta de la celda de (x, z) en esta foto, en bytes: las filas de las celdas de alrededor, anillo por anillo, hasta PRESENCIA.vecinos + 1
 // —la de quien pide puede estar entre ellas—)
 const respuestaDe=(F,x,z)=>{const k=celdaDe(x,z);let b=F.listos.get(k);if(b)return b;const ix=Math.floor(x/PRESENCIA.celda),iz=Math.floor(z/PRESENCIA.celda),out=[],tope=PRESENCIA.vecinos+1;
  const toma=(i,j)=>{const c=F.celdas.get((i+32768)*65536+(j+32768));if(!c)return;const fs=filasDe(c);for(let n=0;n<c.us.length&&out.length<tope;n++)out.push(fs[n]);};
  for(let r=0;r<=PRESENCIA.anillos&&out.length<tope;r++){if(!r){toma(ix,iz);continue;}for(let d=-r;d<=r;d++){toma(ix+d,iz-r);toma(ix+d,iz+r);}for(let d=-r+1;d<=r-1;d++){toma(ix-r,iz+d);toma(ix+r,iz+d);}}
  b=Buffer.from(`{"ok":true,"hay":${F.hay},"t":${F.t},"p":[${out.join(',')}]}`);F.listos.set(k,b);return b;};/* (t: cuándo se armó la foto —la conexión permanente mide con eso cuánto tarda en llegar—) */
 // (poner el punto de alguien —sin revisar quién es: eso lo hace quien llama—; null si la ciudad está llena)
 const ponPunto=(ciudad,usuario,q,ahora)=>{const n=v=>Number.isFinite(+v)?Math.round(+v*100)/100:0;let C=puntos.get(ciudad);if(!C)puntos.set(ciudad,C=new Map());
  const antes=C.get(usuario),nuevo=!antes;if(nuevo&&C.size>=PRESENCIA.tope)return null;const yo={x:n(q.x),y:n(q.y),z:n(q.z),yaw:n(q.yaw),anda:q.anda?1:0,t:ahora};
  /* (cuándo cambió de verdad —para los parciales— y su número) */yo.cambio=antes&&antes.x===yo.x&&antes.y===yo.y&&antes.z===yo.z&&antes.yaw===yo.yaw&&antes.anda===yo.anda?antes.cambio:ahora;yo.id=antes?.id??idDe(ciudad,usuario);
  if(antes&&yo.cambio===antes.cambio){yo.bin=antes.bin;yo.binV=antes.binV;}C.set(usuario,yo);
  if(nuevo&&fotos.has(ciudad))fotos.get(ciudad).sucia=true;/* (el que entra aparece ya, no en la foto siguiente) */return {C,yo};};
 const QG={deSub:db.prepare('SELECT usuario FROM google WHERE sub=?'),pone:db.prepare('INSERT INTO google(sub,usuario,desde) VALUES(?,?,?)'),quita:db.prepare('DELETE FROM google WHERE usuario=?')};
 // EL CUBO DE CADA JUGADOR (2026-12-05, engine/cubo-diseno.js): su diseño, uno por usuario —no por ciudad—, con su versión. La presencia manda
 // la versión de cada uno (versionDe, en memoria) y el juego pide el diseño sólo cuando no lo tiene o cambió.
 const QK={uno:db.prepare('SELECT version,datos FROM cubo WHERE usuario=?'),pone:db.prepare('INSERT INTO cubo(usuario,version,datos,actualizado) VALUES(?,1,?,?) ON CONFLICT(usuario) DO UPDATE SET version=cubo.version+1,datos=excluded.datos,actualizado=excluded.actualizado')};
 const versiones=new Map(),versionDe=u=>{if(!versiones.has(u))versiones.set(u,QK.uno.get(u)?.version||0);return versiones.get(u);};
 const QC={cuenta:db.prepare('SELECT * FROM cuenta WHERE usuario=?'),crea:db.prepare('INSERT INTO cuenta(usuario,sal,huella,creada) VALUES(?,?,?,?)'),sesion:db.prepare('SELECT usuario,vence FROM sesion WHERE token=?'),abre:db.prepare('INSERT INTO sesion(token,usuario,vence) VALUES(?,?,?)'),cierra:db.prepare('DELETE FROM sesion WHERE token=?'),limpia:db.prepare('DELETE FROM sesion WHERE vence<?')};
 const huellaDe=(clave,sal)=>scryptSync(String(clave),Buffer.from(sal,'hex'),32).toString('hex'),fallidos=new Map();
 const sesionNueva=(usuario,ahora)=>{const token=randomBytes(24).toString('hex');QC.limpia.run(ahora);QC.abre.run(token,usuario,new Date(Date.parse(ahora)+CUENTA.sesionDias*864e5).toISOString());return token;};
 // ¿este pedido puede actuar como `usuario`? sin cuenta, sí; con cuenta, sólo con una sesión suya vigente
 const esDe=(usuario,token,ahora=new Date().toISOString())=>{if(!QC.cuenta.get(String(usuario)))return true;const s=typeof token==='string'&&/^[0-9a-f]{48}$/.test(token)?QC.sesion.get(token):null;return !!s&&s.usuario===usuario&&s.vence>ahora;};
 const claveMal=c=>typeof c!=='string'||c.length<CUENTA.claveMin?`La clave lleva al menos ${CUENTA.claveMin} caracteres.`:c.length>CUENTA.claveMax?'La clave es demasiado larga.':null;
 const base=(o)=>{if(!ES.ciudad.test(String(o?.ciudad)))return 'Esa ciudad no es válida.';if(!ES_USUARIO.test(String(o?.usuario||'')))return 'Falta quién pinta.';if(!esDe(o.usuario,o.token))return 'Ese nombre tiene cuenta: entra con su clave.';return null;};
 // (¿puede este usuario tomar esta pared ahora? la reserva de otro que no venció, o lo publicado de otro que sigue protegido, lo impiden)
 const choque=(ciudad,numero,usuario,diseno,ahora,privado)=>{const r=Q.reserva.get(ciudad,numero);if(r&&r.vence>ahora&&r.usuario!==usuario&&r.diseno!==diseno)return {numero,razon:'reservada',usuario:r.usuario,hasta:r.vence};
  if(privado)return null;const p=Q.pared.get(ciudad,numero);const d=p?.diseno?fila(Q.diseno.get(p.diseno)):null;
  if(d&&d.estado==='publicado'&&d.autor!==usuario&&protegido(d,new Date(ahora)))return {numero,razon:'protegida',autor:d.autor,hasta:protegidoHasta(d).toISOString()};return null;};
 const reservar=(ciudad,d,usuario,ahora)=>{for(const n of d.paredes)Q.reserva_pone.run(ciudad,n,usuario,d.id,vence(ahora));};
 // LOS DUEÑOS (2026-11-29, engine/duenos.js): de quién es cada propiedad de la ciudad, y si este usuario puede pintar estas paredes
 const QD={todos:db.prepare('SELECT clave,usuario FROM propiedad WHERE ciudad=?'),uno:db.prepare('SELECT usuario FROM propiedad WHERE ciudad=? AND clave=?'),mias:db.prepare('SELECT COUNT(*) n FROM propiedad WHERE ciudad=? AND usuario=?'),
  pone:db.prepare('INSERT INTO propiedad(ciudad,clave,usuario,desde) VALUES(?,?,?,?)'),quita:db.prepare('DELETE FROM propiedad WHERE ciudad=? AND clave=? AND usuario=?')};
 const duenosDe=ciudad=>Object.fromEntries(QD.todos.all(ciudad).map(r=>[r.clave,r.usuario]));
 const ajenas=(ciudad,ws,usuario)=>{const D=duenosDe(ciudad);return ws.map(w=>({w,p:puedePintar(w,usuario,D)})).filter(x=>!x.p.ok).map(x=>({numero:x.w.numero,razon:'ajena',dueno:x.p.dueno,propiedad:x.p.propiedad}));};
 // LA MONEDA (2026-11-29, engine/moneda.js): el saldo de cada quien es la suma de sus movimientos en esa ciudad
 const QM={saldo:db.prepare('SELECT COALESCE(SUM(cantidad),0) s FROM movimiento WHERE ciudad=? AND usuario=?'),pone:db.prepare('INSERT INTO movimiento(ciudad,usuario,cantidad,motivo,ref,cuando) VALUES(?,?,?,?,?,?)'),
  comprado:db.prepare("SELECT COALESCE(SUM(CAST(ref AS INTEGER)),0) n FROM movimiento WHERE ciudad=? AND usuario=? AND motivo='cupo'"),
  mias:db.prepare("SELECT p.numero,p.cols,p.rows,p.datos FROM pared p JOIN diseno d ON p.diseno=d.id WHERE p.ciudad=? AND d.autor=? AND d.estado='publicado' AND d.privado=0 AND d.id<>?"),ultimos:db.prepare('SELECT cantidad,motivo,ref,cuando FROM movimiento WHERE ciudad=? AND usuario=? ORDER BY id DESC LIMIT 20')};
 // (con el saldo de inicio —engine/moneda.js MONEDA.inicial, 2026-12-06—: lo que tiene cada uno en cada ciudad antes de cualquier movimiento)
 const saldoDe=(ciudad,usuario)=>MONEDA.inicial+(Number(QM.saldo.get(ciudad,usuario).s)||0),mover=(ciudad,usuario,cantidad,motivo,ref,ahora)=>{if(cantidad)QM.pone.run(ciudad,usuario,Math.round(cantidad),motivo,String(ref),ahora);};
 // LAS MONEDAS DEL DÍA (2026-12-10, engine/moneda.js MONEDA.diaria): lo gastado de ellas, por jugador y día —diario—; lo que queda hoy no pasa
 // a mañana. cobrar gasta primero las del día y el resto de las suyas, y anota la compra entera en los movimientos —con lo que salió de las
 // suyas: el saldo guardado sigue siendo inicial + la suma de los movimientos—. disponible: lo que puede gastar ahora.
 db.exec('CREATE TABLE IF NOT EXISTS diario(ciudad TEXT NOT NULL,usuario TEXT NOT NULL,dia TEXT NOT NULL,gastado INTEGER NOT NULL,PRIMARY KEY(ciudad,usuario,dia)) WITHOUT ROWID');
 const QH={gasto:db.prepare('SELECT gastado FROM diario WHERE ciudad=? AND usuario=? AND dia=?'),suma:db.prepare('INSERT INTO diario(ciudad,usuario,dia,gastado) VALUES(?,?,?,?) ON CONFLICT(ciudad,usuario,dia) DO UPDATE SET gastado=gastado+excluded.gastado')};
 const libreHoy=(c,u,ahora=new Date().toISOString())=>Math.max(0,MONEDA.diaria-(Number(QH.gasto.get(String(c),String(u),diaDe(ahora))?.gastado)||0));
 const disponible=(c,u,ahora=new Date().toISOString())=>saldoDe(c,u)+libreHoy(c,u,ahora);
 const cobrar=(c,u,precio,motivo,ref,ahora)=>{const d=Math.min(precio,libreHoy(c,u,ahora));if(d>0)QH.suma.run(String(c),String(u),diaDe(ahora),d);QM.pone.run(c,u,-Math.round(precio-d),motivo,String(ref),ahora);return d;};
 const monedasDe=(c,u,ahora=new Date().toISOString())=>({saldo:disponible(c,u,ahora),guardado:saldoDe(c,u),hoy:{libre:libreHoy(c,u,ahora),diaria:MONEDA.diaria,reinicia:reinicioDe(ahora)}});
 // LA COMPRA DE MONEDAS (2026-12-10, engine/moneda.js PAQUETES): cada compra es un PEDIDO —pendiente, pagado o fallido— con su proveedor y la
 // referencia que dé; al pagarse —una sola vez— las monedas entran al saldo (movimiento 'monedas', ref: el pedido). `pagos` es el medio de
 // pago: {simulado: true} lo da por pagado al instante —sólo en desarrollo, o con MYCITY_PAGOS_SIMULADO=1—; sin él, no se vende. Uno de verdad
 // traería su enlace de pago y su aviso (webhook), que llamaría a confirmarPedido)
 db.exec("CREATE TABLE IF NOT EXISTS pedido(id INTEGER PRIMARY KEY,ciudad TEXT NOT NULL,usuario TEXT NOT NULL,paquete TEXT NOT NULL,monedas INTEGER NOT NULL,cop INTEGER NOT NULL,estado TEXT NOT NULL,proveedor TEXT NOT NULL,ref TEXT,creado TEXT NOT NULL,pagado TEXT)");
 const QP={nuevo:db.prepare("INSERT INTO pedido(ciudad,usuario,paquete,monedas,cop,estado,proveedor,creado) VALUES(?,?,?,?,?,'pendiente',?,?)"),uno:db.prepare('SELECT * FROM pedido WHERE id=?'),paga:db.prepare("UPDATE pedido SET estado='pagado',ref=?,pagado=? WHERE id=? AND estado='pendiente'"),mios:db.prepare('SELECT id,paquete,monedas,cop,estado,creado,pagado FROM pedido WHERE ciudad=? AND usuario=? ORDER BY id DESC LIMIT 10')};
 const confirmarPedido=(id,ref,ahora=new Date().toISOString())=>{const p=QP.uno.get(id);if(!p)return {ok:false,razon:'No hay ese pedido.'};if(p.estado==='pagado')return {ok:true,ya:true,pedido:id};
  if(!Number(QP.paga.run(String(ref||''),ahora,id).changes))return {ok:false,razon:'Ese pedido no está pendiente.'};mover(p.ciudad,p.usuario,p.monedas,'monedas',id,ahora);return {ok:true,pedido:id,monedas:p.monedas};};
 // EL CUPO DE BALDOSAS (2026-12-10, engine/cupo.js): las baldosas que tocan sus obras publicadas de afuera —sin la `sin` y sin las paredes
 // `fuera` (las que va a pisar lo que publica)— y su cupo: CUPO.gratis más lo comprado (movimientos 'cupo', con cuántas en ref). Sin el
 // plano de la ciudad, null: no se puede contar)
 const cupoDe=(ciudad,usuario,sin=0,fuera=[])=>{const P=plano?.(ciudad);if(!P?.bp)return null;/* (sin la base no se arman las piezas: no se cuenta) */const L=lugaresEnPiezas(P),usadas=new Set(),no=new Set(fuera.map(String));
  for(const r of QM.mias.all(ciudad,usuario,sin|0)){if(no.has(String(r.numero)))continue;baldosasDeTexto(L.get(String(r.numero)),{cols:r.cols,rows:r.rows,t:r.datos},usadas);}
  const comprado=Number(QM.comprado.get(ciudad,usuario).n)||0;return {gratis:CUPO.gratis,comprado,cupo:CUPO.gratis+comprado,precio:CUPO.precio,usadas,L};};
 // LOS CARROS Y SUS PLACAS (2026-12-06, engine/concesionario.js): cada ciudad emite totalPlacas de sus viviendas; cada carro comprado ocupa una
 const QV={mios:db.prepare('SELECT placa,ref,color FROM carro WHERE ciudad=? AND usuario=? ORDER BY comprado'),cuantosMios:db.prepare('SELECT COUNT(*) n FROM carro WHERE ciudad=? AND usuario=?'),
  usadas:db.prepare('SELECT placa FROM carro WHERE ciudad=?'),suelta:db.prepare('DELETE FROM carro WHERE ciudad=? AND placa=? AND usuario=?'),uno:db.prepare('SELECT ref FROM carro WHERE ciudad=? AND placa=? AND usuario=?'),pone:db.prepare('INSERT INTO carro(ciudad,placa,usuario,ref,color,comprado) VALUES(?,?,?,?,?,?)')};
 const viviendasDe=P=>{if(!P.props)P.props=propiedadesDe(P.bp);return P.props.filter(p=>p.clase==='departamento'||p.clase==='casa'||p.clase==='casa_monte').length;};
 const tx=f=>{db.exec('BEGIN');try{const r=f();db.exec(r.ok?'COMMIT':'ROLLBACK');return r;}catch(e){db.exec('ROLLBACK');return {ok:false,razon:'No se pudo: '+e.message};}};
 return {
  // Un diseño nuevo, en borrador, con sus paredes reservadas. {ciudad, usuario, titulo, paredes: [numero]}
  crear(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const titulo=String(o.titulo||'Sin título').slice(0,DISENO.titulo),ns=(o.paredes||[]).map(String);
   const P=delPlano(o.ciudad,ns);if(P.razon)return {ok:false,razon:P.razon};const v=validarDiseno(P.ws);if(!v.ok)return {ok:false,razon:v.razon};
   {const aj=ajenas(o.ciudad,P.ws,o.usuario);if(aj.length)return {ok:false,razon:'Esa propiedad es de '+aj[0].dueno+': sólo su dueño la pinta.',conflictos:aj};}
   return tx(()=>{const conflictos=ns.map(n=>choque(o.ciudad,n,o.usuario,null,ahora,v.privado)).filter(Boolean);if(conflictos.length)return {ok:false,razon:'Hay paredes que no se pueden tomar ahora.',conflictos};
    const id=Number(Q.nuevo.run(o.ciudad,o.usuario,titulo,JSON.stringify(ns),v.privado?1:0,ahora).lastInsertRowid);const d={id,paredes:ns};reservar(o.ciudad,d,o.usuario,ahora);return {ok:true,diseno:id,reservaHasta:vence(ahora)};});},
  // Guarda lo pintado del borrador (y renueva la reserva). {ciudad, usuario, diseno, cambios: {numero: {h, cols, rows, t}}}
  borrador(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=fila(Q.diseno.get(o.diseno|0));
   if(!d||d.autor!==o.usuario||d.estado!=='borrador')return {ok:false,razon:'Ese borrador no es tuyo.'};const P=delPlano(o.ciudad,d.paredes);if(P.razon)return {ok:false,razon:P.razon};
   for(const [n,s] of Object.entries(o.cambios||{})){if(!d.paredes.includes(n))return {ok:false,razon:'La pared '+n+' no es de este diseño.'};const e=revisar(n,s);if(e)return {ok:false,razon:e,numero:n};if(esLibre(o.ciudad,n)&&pixeles(s))return {ok:false,razon:RAZON_LIBRE(n),numero:n,libre:true};}
   return tx(()=>{const conflictos=d.paredes.map(n=>choque(o.ciudad,n,o.usuario,d.id,ahora,d.privado)).filter(Boolean);if(conflictos.length)return {ok:false,razon:'Perdiste la reserva de alguna pared.',conflictos};
    for(const [n,s] of Object.entries(o.cambios||{}))Q.bor_pone.run(d.id,n,s.h,s.cols,s.rows,s.t);if(typeof o.titulo==='string'&&o.titulo.trim())Q.titulo.run(o.titulo.trim().slice(0,DISENO.titulo),d.id);/* (el título se cambia en el editor) */
    reservar(o.ciudad,d,o.usuario,ahora);return {ok:true,reservaHasta:vence(ahora)};});},
  // LO LIBRE DE UNA CIUDAD O DE UNA PARED: {numero: {h, cols, rows, rgba}} / {h, cols, rows, rgba} | null; ponerLibre(ciudad, numero, s | null):
  // s —{h, cols, rows, rgba}— la guarda y le quita lo de paleta (eso avisa la pared, como cualquier escritura); null —borrada entera— la saca
  libres(clave){const out={};for(const r of QL.todas.all(String(clave)))out[r.numero]=deLibre(r);return out;},
  libreDe(clave,n){return deLibre(QL.una.get(String(clave),String(n)))||null;},
  ponerLibre(clave,n,s,ahora=new Date().toISOString()){if(!ES.ciudad.test(String(clave))||!ES.numero.test(String(n)))return {ok:false,razon:'Esa pared no es válida.'};
   return tx(()=>{if(!s){QL.quita.run(String(clave),String(n));return {ok:true,borrada:true};}
    QL.pone.run(String(clave),String(n),String(s.h),s.cols|0,s.rows|0,deflateSync(Buffer.from(s.rgba.buffer,s.rgba.byteOffset,s.rgba.length)),ahora);if(q.una.get(String(clave),String(n)))q.quita.run(String(clave),String(n));return {ok:true};});},
  // EL LIENZO LIBRE (2026-12-08, Miguel: «sí, el lienzo libre» —servidor/pieles.mjs POST /api/baldosas/libre—): ¿puede este usuario pintar
  // ahora las paredes de este diseño? Lo mismo que revisa un borrador —quién es, que el diseño sea suyo y en borrador, que no haya perdido la
  // reserva— y la renueva. {ciudad, usuario, token, diseno} → {ok, paredes: [numero]} | {ok: false, razon}
  reservaDe(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=fila(Q.diseno.get(o.diseno|0));
   if(!d||d.autor!==o.usuario||d.estado!=='borrador')return {ok:false,razon:'Ese borrador no es tuyo.'};
   return tx(()=>{/* (a diferencia de un borrador —que se retoma si nadie la tomó—, lo libre es público ya: la reserva tiene que seguir siendo de este diseño) */const sin=d.paredes.filter(n=>{const r=Q.reserva.get(o.ciudad,n);return !r||r.vence<=ahora||r.diseno!==d.id;});if(sin.length)return {ok:false,razon:'Ya no tienes reservadas estas paredes: vuelve a abrirlas para pintar.',sin};
    reservar(o.ciudad,d,o.usuario,ahora);return {ok:true,paredes:d.paredes.map(String),reservaHasta:vence(ahora)};});},
  // Publica el borrador de una vez: reemplaza lo que había en esas paredes. {ciudad, usuario, diseno}
  publicar(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=fila(Q.diseno.get(o.diseno|0));
   if(!d||d.autor!==o.usuario||d.estado!=='borrador')return {ok:false,razon:'Ese borrador no es tuyo.'};const B=Q.bor.all(d.id);
   if(!B.some(b=>pixeles({t:b.datos,cols:b.cols,rows:b.rows})))return {ok:false,razon:'El borrador está vacío.'};
   {const l=B.find(b=>esLibre(o.ciudad,b.numero)&&pixeles({t:b.datos,cols:b.cols,rows:b.rows}));if(l)return {ok:false,razon:RAZON_LIBRE(l.numero),numero:l.numero,libre:true};}/* (un borrador de antes de que la pared fuera libre) */
   {const P=delPlano(o.ciudad,d.paredes),aj=P.ws?ajenas(o.ciudad,P.ws,o.usuario):[];if(aj.length)return {ok:false,razon:'Esa propiedad es de '+aj[0].dueno+': sólo su dueño la pinta.',conflictos:aj};}
   // (el cupo de baldosas —engine/cupo.js—: lo suyo ya publicado, sin lo que esta obra pisa, más lo que trae; lo de adentro no cuenta)
   if(!d.privado){const C=cupoDe(o.ciudad,o.usuario,d.id,d.paredes);if(C){for(const b of B)baldosasDeTexto(C.L.get(String(b.numero)),{cols:b.cols,rows:b.rows,t:b.datos},C.usadas);
    const razon=razonDeCupo(C.usadas.size,C.cupo);if(razon)return {ok:false,razon,cupo:{usadas:C.usadas.size,cupo:C.cupo,faltan:C.usadas.size-C.cupo,precio:C.precio}};}}
   return tx(()=>{const conflictos=d.paredes.map(n=>choque(o.ciudad,n,o.usuario,d.id,ahora,d.privado)).filter(Boolean);if(conflictos.length)return {ok:false,razon:'Hay paredes que no se pueden pintar ahora.',conflictos};
    const tocados=new Map();
    for(const n of d.paredes){const p=Q.pared.get(o.ciudad,n);if(p?.diseno&&p.diseno!==d.id)tocados.set(p.diseno,(tocados.get(p.diseno)||new Set()).add(n));
     const b=B.find(b=>b.numero===n);if(b)Q.publica.run(o.ciudad,n,b.huella,b.cols,b.rows,b.datos,pixeles({t:b.datos,cols:b.cols,rows:b.rows}),ahora,d.id);else q.quita.run(o.ciudad,n);}
    // (el diseño de antes pierde las paredes que se le pintaron encima; si las pierde todas, queda reemplazado)
    for(const [id,ns] of tocados){const v=fila(Q.diseno.get(id));const quedan=v.paredes.filter(n=>!ns.has(n));if(quedan.length)Q.paredesDe.run(JSON.stringify(quedan),id);else Q.estado.run('reemplazado',v.publicado,id);}
    // (desde el 2026-12-10 publicar ya no paga por pared —engine/moneda.js—: el espacio se mide en baldosas y las monedas se ganan con los «me gusta»)
    Q.estado.run('publicado',ahora,d.id);Q.reserva_quita.run(o.ciudad,d.id);return {ok:true,diseno:d.id,reemplazados:[...tocados.keys()],saldo:disponible(o.ciudad,o.usuario,ahora)};});},
  // EL CUPO (2026-12-10, engine/cupo.js): {ciudad, usuario, diseno?} → {gratis, comprado, cupo, precio, usadas: [baldosas de lo publicado, sin
  // ese diseño], saldo}; comprarCupo {ciudad, usuario, cantidad} lo compra para siempre, con monedas
  cupo(o){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=o.diseno?fila(Q.diseno.get(o.diseno|0)):null;const C=cupoDe(o.ciudad,o.usuario,d&&d.autor===o.usuario?d.id:0,d&&d.autor===o.usuario?d.paredes:[]);
   if(!C)return {ok:false,razon:'El servidor no tiene el plano de esa ciudad.'};return {ok:true,gratis:C.gratis,comprado:C.comprado,cupo:C.cupo,precio:C.precio,usadas:[...C.usadas],saldo:disponible(o.ciudad,o.usuario)};},
  comprarCupo(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const n=Math.max(1,Math.min(100,Math.floor(Number(o.cantidad)||1))),precio=n*CUPO.precio,saldo=disponible(o.ciudad,o.usuario,ahora);
   if(saldo<precio)return {ok:false,razon:`Te faltan ${dinero(precio-saldo)}: ${n===1?'una baldosa cuesta':n+' baldosas cuestan'} ${dinero(precio)} y tienes ${dinero(saldo)}.`};
   cobrar(o.ciudad,o.usuario,precio,'cupo',n,ahora);const comprado=Number(QM.comprado.get(o.ciudad,o.usuario).n)||0;return {ok:true,compradas:n,comprado,cupo:CUPO.gratis+comprado,saldo:disponible(o.ciudad,o.usuario,ahora)};},
  // LAS MONEDAS (2026-12-10): {ciudad, usuario} → {saldo, guardado, hoy: {libre, diaria, reinicia}, paquetes, pagos: 'simulado' | null, pedidos}
  monedas(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};return {ok:true,...monedasDe(o.ciudad,o.usuario,ahora),paquetes:PAQUETES,pagos:pagos?.simulado?'simulado':pagos?'real':null,pedidos:QP.mios.all(o.ciudad,o.usuario)};},
  // comprarMonedas {ciudad, usuario, paquete}: el pedido y, con el pago simulado, pagado al instante
  comprarMonedas(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const P=PAQUETES.find(p=>p.id===o.paquete);if(!P)return {ok:false,razon:'Ese paquete no existe.'};
   if(!pagos)return {ok:false,razon:'La compra de monedas todavía no está conectada a un medio de pago.'};if(!pagos.simulado)return {ok:false,razon:'Ese medio de pago todavía no está conectado.'};
   return tx(()=>{const id=Number(QP.nuevo.run(o.ciudad,o.usuario,P.id,P.monedas,P.cop,'simulado',ahora).lastInsertRowid),r=confirmarPedido(id,'sim-'+id,ahora);if(!r.ok)return r;return {ok:true,pedido:id,monedas:P.monedas,simulado:true,...monedasDe(o.ciudad,o.usuario,ahora)};});},
  // Suelta las paredes de un borrador (el borrador queda guardado). {ciudad, usuario, diseno}
  soltar(o){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=fila(Q.diseno.get(o.diseno|0));if(!d||d.autor!==o.usuario)return {ok:false,razon:'Ese diseño no es tuyo.'};Q.reserva_quita.run(o.ciudad,d.id);return {ok:true};},
  // Un voto: valor 1 (me gusta), -1 (no me gusta) o 0 (quitarlo). {ciudad, usuario, diseno, valor}
  votar(o){const mal=base(o);if(mal)return {ok:false,razon:mal};const d=fila(Q.diseno.get(o.diseno|0)),v=Number(o.valor);if(!d||d.estado!=='publicado')return {ok:false,razon:'Ese diseño no está publicado.'};
   if(d.autor===o.usuario)return {ok:false,razon:'No se vota lo propio.'};if(![1,-1,0].includes(v))return {ok:false,razon:'El voto es 1, -1 o 0.'};
   return tx(()=>{/* (la moneda: el «me gusta» de un jugador con cuenta le paga al autor; quitarlo se lo descuenta) */{const antes=Q.voto.get(d.id,o.usuario)?.valor||0,delta=(v===1?1:0)-(antes===1?1:0);if(delta&&QC.cuenta.get(o.usuario))mover(o.ciudad,d.autor,delta*MONEDA.porLike,'like',d.id,new Date().toISOString());}
    if(v)Q.voto_pone.run(d.id,o.usuario,v);else Q.voto_quita.run(d.id,o.usuario);const c=Q.cuenta.get(d.id);Q.votos.run(c.l|0,c.d|0,d.id);const n=fila(Q.diseno.get(d.id));return {ok:true,likes:n.likes,dislikes:n.dislikes,protegidoHasta:protegidoHasta(n)?.toISOString()||null};});},
  // COMPRAR UN CARRO (2026-12-06): {ciudad, usuario, ref, color} → {ok, placa, saldo, placas: {total, usadas}} o la razón (engine/concesionario.js
  // razonParaNoComprarCarro: que exista, el límite del jugador, las placas, la plata). Se paga con las monedas; le toca la primera placa libre.
  carro(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const P=plano?.(o.ciudad);if(!P?.bp)return {ok:false,razon:'El servidor no tiene el plano de esa ciudad.'};
   return tx(()=>{const total=totalPlacas(viviendasDe(P)),usadas=new Set(QV.usadas.all(o.ciudad).map(r=>r.placa)),libre=placasDe(o.ciudad,total).find(p=>!usadas.has(p)),saldo=disponible(o.ciudad,o.usuario,ahora);
    const no=razonParaNoComprarCarro({ref:o.ref,color:o.color,saldo,mios:QV.cuantosMios.get(o.ciudad,o.usuario).n,quedan:libre?total-usadas.size:0});if(no)return {ok:false,razon:no,placas:{total,usadas:usadas.size}};
    const M=modeloDe(o.ref);cobrar(o.ciudad,o.usuario,M.precio,'carro',libre,ahora);QV.pone.run(o.ciudad,libre,o.usuario,M.id,o.color,ahora);
    return {ok:true,placa:libre,saldo:disponible(o.ciudad,o.usuario,ahora),placas:{total,usadas:usadas.size+1}};});},
  // DEVOLVER UN CARRO (sólo los jugadores de prueba —«prueba…»—: las pruebas devuelven lo que compran y no gastan placas; la reventa de verdad,
  // más adelante): {ciudad, usuario, placa} → {ok, devueltos}; se le devuelve lo que pagó, para que la prueba siguiente tenga la misma plata.
  soltarCarro(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};if(!/^prueba/.test(o.usuario))return {ok:false,razon:'Por ahora los carros no se devuelven.'};
   return tx(()=>{const placa=String(o.placa||''),c=QV.uno.get(o.ciudad,placa,o.usuario);if(!c)return {ok:true,devueltos:0};QV.suelta.run(o.ciudad,placa,o.usuario);mover(o.ciudad,o.usuario,modeloDe(c.ref)?.precio||0,'devuelto',placa,ahora);return {ok:true,devueltos:1};});},
  // Mi punto, y los de CERCA: {ciudad, usuario, x, y, z, yaw, anda} → {ok, hay, p: [[u, x, y, z, yaw, anda, v]]} —v: la versión de su cubo, 0 el
  //   de fábrica; hay: todos los de la ciudad; p puede traer mi propia fila—. Por HTTP va `crudo` (los bytes de su celda); `otros`, los demás en
  //   objetos, para las pruebas.
  // EL CUBO: guardar el mío {ciudad, usuario, diseno: «base~RLE»} → {ok, v}; leer los de varios {ciudad, usuario, usuarios: […]} → {ok, cubos: {nombre: {v, d}}}
  cubo(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const V=validarCubo(o.diseno);if(!V.ok)return {ok:false,razon:V.razon};
   QK.pone.run(o.usuario,o.diseno,ahora);const v=QK.uno.get(o.usuario).version;versiones.set(o.usuario,v);for(const F of fotos.values())F.sucia=true;/* (la versión viaja en la foto) */return {ok:true,v};},
  cubos(o){const mal=base(o);if(mal)return {ok:false,razon:mal};const us=(Array.isArray(o.usuarios)?o.usuarios:[]).map(String).filter(u=>ES_USUARIO.test(u)).slice(0,CUBOS.lote),out={};
   for(const u of us){const r=QK.uno.get(u);if(r)out[u]={v:r.version,d:r.datos};}return {ok:true,cubos:out};},
  // LA GENTE CONECTADA (2026-12-06, Miguel: en la entrada, «que salga cuántas personas están en el país, luego en la ciudad»): {ciudades: [clave…]}
  // → {ok, gente: {clave: cuántos}}. Cuenta los puntos de la presencia que no vencieron; no pide quién pregunta ni cambia nada.
  gente(o,ahora=Date.now()){const cs=(Array.isArray(o?.ciudades)?o.ciudades:[]).map(String).filter(c=>ES.ciudad.test(c)).slice(0,PRESENCIA.ciudades),gente={};
   for(const c of cs){const C=puntos.get(c);let n=0;if(C)for(const [u,p] of C){if(ahora-p.t>PRESENCIA.vence*1000)quita(c,C,u);else n++;}gente[c]=n;}return {ok:true,gente};},
  presencia(o,ahora=Date.now()){const mal=base(o);if(mal)return {ok:false,razon:mal};const P=ponPunto(o.ciudad,o.usuario,o,ahora);if(!P)return {ok:false,razon:'La ciudad está llena.'};const {C,yo}=P;
   const F=fotoDe(o.ciudad,C,ahora),b=respuestaDe(F,yo.x,yo.z),r={ok:true,hay:F.hay};
   Object.defineProperty(r,'crudo',{value:b});Object.defineProperty(r,'otros',{get:()=>JSON.parse(b).p.filter(f=>f[0]!==o.usuario).slice(0,PRESENCIA.vecinos).map(([u,x,y,z,yaw,anda,v])=>({u,x,y,z,yaw,anda,v}))});return r;},
  // LA CONEXIÓN PERMANENTE (servidor/presencia-ws.mjs): revisa quién es UNA vez, al entrar, con presencia(); después sólo mueve su punto, pide
  // los cercanos de una celda —los mismos bytes que van por HTTP— y lo saca al cerrarse. No son acciones de /api/pintura (atender no las deja pasar).
  punto(o,ahora=Date.now()){return ponPunto(o.ciudad,o.usuario,o,ahora)?{ok:true}:{ok:false,razon:'La ciudad está llena.'};},
  cercanos(ciudad,x,z,ahora=Date.now()){const C=puntos.get(ciudad);if(!C)return null;return respuestaDe(fotoDe(ciudad,C,ahora),+x||0,+z||0);},
  // (en binario: completo, o parcial con los que cambiaron después de `desde`; null si no hay nada que mandar)
  cercanosBin(ciudad,x,z,completo,desde=0,ahora=Date.now()){const C=puntos.get(ciudad);if(!C)return null;return binarioDe(fotoDe(ciudad,C,ahora),+x||0,+z||0,!!completo,desde);},
  // (mi número, y los nombres de unos números —los que se fueron, no—)
  // (la hora de la foto vigente de una ciudad: el próximo parcial trae lo que cambió desde ahí —quien se movió después no está en ella—)
  horaFoto(ciudad){return fotos.get(ciudad)?.t??null;},
  idDe(ciudad,usuario){return puntos.get(ciudad)?.get(usuario)?.id??null;},
  nombres(ciudad,lista){const I=ids.get(ciudad),out={};if(I)for(const id of (Array.isArray(lista)?lista:[]).slice(0,PRESENCIA.vecinos*2)){const u=I.nombre.get(+id);if(u)out[id]=u;}return out;},
  irse(ciudad,usuario){const C=puntos.get(ciudad);if(C?.has(usuario)){quita(ciudad,C,usuario);fotos.get(ciudad)&&(fotos.get(ciudad).sucia=true);}},
  // LAS CUENTAS: {usuario, clave} → {ok, usuario, token}
  registrar(o,ahora=new Date().toISOString()){const u=String(o?.usuario||'');if(!ES_USUARIO.test(u))return {ok:false,razon:'Ese nombre no es válido.'};const mal=claveMal(o?.clave);if(mal)return {ok:false,razon:mal};
   if(QC.cuenta.get(u))return {ok:false,razon:'Ese nombre ya tiene cuenta: entra con su clave.'};const sal=randomBytes(16).toString('hex');QC.crea.run(u,sal,huellaDe(o.clave,sal),ahora);return {ok:true,usuario:u,token:sesionNueva(u,ahora),nueva:true};},
  entrar(o,ahora=new Date().toISOString()){const u=String(o?.usuario||''),c=ES_USUARIO.test(u)?QC.cuenta.get(u):null,f=fallidos.get(u);
   if(f&&f.n>=CUENTA.intentos&&Date.parse(ahora)<f.hasta)return {ok:false,razon:`Demasiados intentos: espera ${CUENTA.esperaMin} minutos.`,espera:true};
   // (se compara siempre, haya cuenta o no: que la respuesta no diga cuáles nombres existen)
   const sal=c?.sal||'00'.repeat(16),a=Buffer.from(huellaDe(typeof o?.clave==='string'?o.clave.slice(0,CUENTA.claveMax):'',sal),'hex'),b=Buffer.from(c?.huella||'00'.repeat(32),'hex');
   if(!c||!timingSafeEqual(a,b)){const n=(f&&Date.parse(ahora)<f.hasta+CUENTA.esperaMin*6e4?f.n:0)+1;fallidos.set(u,{n,hasta:Date.parse(ahora)+CUENTA.esperaMin*6e4});return {ok:false,razon:'El nombre o la clave no coinciden.'};}
   fallidos.delete(u);return {ok:true,usuario:u,token:sesionNueva(u,ahora)};},
  // Entrar con Google: {credential, nombre?} → {ok, usuario, token, nueva}. (nombre: el que usaba en este navegador)
  async google(o,ahora=new Date().toISOString()){const v=await verificarGoogle(o?.credential,google,Date.parse(ahora));if(!v.ok)return v;const ya=QG.deSub.get(v.sub);
   if(ya)return {ok:true,usuario:ya.usuario,token:sesionNueva(ya.usuario,ahora),nueva:false};
   const limpio=s=>String(s||'').normalize('NFC').replace(/[^\p{L}\p{N}_.-]/gu,'').slice(0,32),libre=u=>ES_USUARIO.test(u)&&!QC.cuenta.get(u)&&!/^prueba/.test(u);
   let u=libre(limpio(o?.nombre))?limpio(o.nombre):limpio(v.nombre)||'jugador';if(!libre(u)){let k=2;while(!libre(u+k))k++;u=u+k;}
   // (el nombre queda con cuenta —protegido—, con una huella al azar: no se entra a él con clave, sólo con Google)
   QC.crea.run(u,randomBytes(16).toString('hex'),randomBytes(32).toString('hex'),ahora);QG.pone.run(v.sub,u,ahora);return {ok:true,usuario:u,token:sesionNueva(u,ahora),nueva:true};},
  configuracion(){return {google:google?.clientId?{clientId:google.clientId,simulado:!!google.simulado}:null};},
  // El comprobante de una cuenta simulada (sólo si el servidor hace de Google: SIMULADO): {cuenta} → {ok, credential}
  googleSimulado(o){return google?.simulado&&google.emitir?google.emitir(o?.cuenta):{ok:false,razon:'Este servidor no simula cuentas de Google.'};},
  salir(o){return {ok:true,cerradas:typeof o?.token==='string'?Number(QC.cierra.run(o.token).changes):0};},
  // Cerrar la cuenta (con su sesión): el nombre vuelve a quedar sin clave. {usuario, token}
  cerrarCuenta(o){const u=String(o?.usuario||'');if(!QC.cuenta.get(u)||!esDe(u,o?.token))return {ok:false,razon:'Ese nombre tiene cuenta: entra con su clave.'};db.prepare('DELETE FROM sesion WHERE usuario=?').run(u);db.prepare('DELETE FROM cuenta WHERE usuario=?').run(u);QG.quita.run(u);return {ok:true};},
  tieneCuenta(usuario){return !!QC.cuenta.get(String(usuario||''));},
  // Tomar una propiedad (la primera, gratis: engine/duenos.js): {ciudad, usuario, propiedad}. Lo que hubiera pintado ahí se borra: es de su dueño.
  // (propiedad:'entrada' —la que se entrega al entrar—: si ya tiene una, ésa; si no, el departamento libre más chico)
  tomar(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const P=plano?.(o.ciudad);if(!P)return {ok:false,razon:'El servidor no tiene el plano de esa ciudad.'};let clave=String(o.propiedad||'');
   if(clave==='entrada'){const D=duenosDe(o.ciudad),mia=Object.keys(D).find(k=>D[k]===o.usuario);if(mia)return {ok:true,propiedad:mia,ya:true};if(!P.bp)return {ok:false,razon:'El servidor no tiene el plano de esa ciudad.'};
    if(!P.props)P.props=propiedadesDe(P.bp);if(!P.conParedes){P.conParedes=new Set();for(const w of P.paredes.values()){const k=propiedadDePared(w);if(k)P.conParedes.add(k);}}
    // (la que se entrega sola no puede costarle a nadie lo pintado: se saltan las que ya tienen algo pintado)
    const conPintura=new Set();for(const r of q.paredes.all(o.ciudad)){const k=propiedadDePared(P.paredes.get(r.numero));if(k)conPintura.add(k);}
    const e=propiedadDeEntrada(P.props.filter(p=>P.conParedes.has(p.id)&&!conPintura.has(p.id)),D);if(!e)return {ok:false,razon:'No quedan departamentos libres.'};clave=e.id;}
   const ws=[...P.paredes.values()].filter(w=>propiedadDePared(w)===clave);if(!ws.length)return {ok:false,razon:'Esa propiedad no existe.'};
   const dueno=QD.uno.get(o.ciudad,clave)?.usuario||null;if(dueno===o.usuario)return {ok:true,propiedad:clave,ya:true};
   // (si no le toca gratis —ya tiene la suya, o es una casa—, se COMPRA con la moneda: el precio base del listado, engine/propiedades.js)
   const mias=QD.mias.get(o.ciudad,o.usuario).n,tope=razonDeLimite(mias);if(tope)return {ok:false,razon:tope,limite:true};/* (el límite de viviendas por ciudad —engine/duenos.js LIMITES, 2026-12-06—) */
   const esDx=!!(P.bp&&(P.props||(P.props=propiedadesDe(P.bp))).find(p=>p.id===clave)?.duplex);/* (el dúplex no entra en la gratis) */
   const no=razonParaNoTomar(clave,dueno,o.usuario,mias,esDx);let precio=0;
   if(no){if(dueno||!P.bp)return {ok:false,razon:no};if(!P.props)P.props=propiedadesDe(P.bp);precio=P.props.find(p=>p.id===clave)?.precio||0;const caro=razonParaNoComprar(precio,disponible(o.ciudad,o.usuario,ahora));if(caro)return {ok:false,razon:caro,precio};}
   return tx(()=>{if(precio)cobrar(o.ciudad,o.usuario,precio,'compra',clave,ahora);QD.pone.run(o.ciudad,clave,o.usuario,ahora);let borradas=0;for(const w of ws)borradas+=Number(q.quita.run(o.ciudad,w.numero).changes);return {ok:true,propiedad:clave,paredes:ws.length,borradas,pagado:precio,saldo:disponible(o.ciudad,o.usuario,ahora)};});},
  // Dejarla: {ciudad, usuario, propiedad}
  dejar(o){const mal=base(o);if(mal)return {ok:false,razon:mal};return {ok:true,dejadas:Number(QD.quita.run(o.ciudad,String(o.propiedad||''),o.usuario).changes)};},
  // Las divisiones de un departamento (las reemplaza todas): {ciudad, usuario, lote, nivel, unidad, lista: [{x0, z0, x1, z1}]}. Se validan con su
  // planta; el número y el piso de sus paredes salen del plano. (La compra vive en el navegador: todavía no se comprueba que sea el dueño)
  divisiones(o,ahora=new Date().toISOString()){const mal=base(o);if(mal)return {ok:false,razon:mal};const P=plano?.(o.ciudad);if(!P?.bp)return {ok:false,razon:'El servidor no tiene el plano de esa ciudad.'};
   const lote=o.lote|0,nivel=o.nivel|0,unidad=o.unidad|0,planta=plantaDe(P.bp.lots[lote],nivel,unidad);if(!planta.length)return {ok:false,razon:'Ese departamento no existe.'};
   const e=validarDivisiones(planta,o.lista);if(e)return {ok:false,razon:e};let ref=null;for(const w of P.paredes.values())if(w.clase==='interior'&&w.lote===lote&&w.nivel===nivel&&w.unidad===unidad){ref=w;break;}if(!ref)return {ok:false,razon:'Ese departamento no tiene paredes.'};
   if(!o.lista.length)Q.div_quita.run(o.ciudad,lote,nivel,unidad);else Q.div_pone.run(o.ciudad,lote,nivel,unidad,o.usuario,JSON.stringify(o.lista),ref.numero.slice(0,7),ref.y0,ahora);return {ok:true,divisiones:o.lista.length};},
  // Lo de los murales de una ciudad: los diseños publicados (con su protección), las reservas vigentes y, si se dice quién, sus borradores y sus votos.
  // (token: la sesión de quien pide; un nombre con cuenta sin su sesión se lee como un visitante —sin borradores ni votos propios—)
  murales(clave,usuario=null,ahora=new Date().toISOString(),token=null){if(!ES.ciudad.test(String(clave)))return {error:'Esa ciudad no es válida.'};const conCuenta=!!usuario&&!!QC.cuenta.get(String(usuario)),sinSesion=conCuenta&&!esDe(usuario,token,ahora);if(sinSesion)usuario=null;
   const disenos=Q.publicados.all(clave).map(fila).map(d=>({...d,protegidoHasta:protegidoHasta(d)?.toISOString()||null,miVoto:usuario?Q.voto.get(d.id,usuario)?.valor||0:0})),reservas={};
   for(const r of Q.reservas.all(clave,ahora))reservas[r.numero]={usuario:r.usuario,diseno:r.diseno,vence:r.vence};
   const mios=usuario&&ES_USUARIO.test(usuario)?Q.deMio.all(clave,usuario).map(fila).map(d=>({...d,borrador:Object.fromEntries(Q.bor.all(d.id).map(b=>[b.numero,{h:b.huella,cols:b.cols,rows:b.rows,t:b.datos}]))})):[];
   const divisiones=Q.divs.all(clave).map(r=>({lote:r.lote,nivel:r.nivel,unidad:r.unidad,lista:JSON.parse(r.datos),prefijo:r.prefijo,y0:r.y0,usuario:r.usuario}));
   return {ciudad:clave,disenos,reservas,mios,divisiones,duenos:duenosDe(clave),cuenta:{protegido:conCuenta,sesion:conCuenta&&!sinSesion},saldo:usuario&&ES_USUARIO.test(usuario)?disponible(clave,usuario,ahora):0,monedas:usuario&&ES_USUARIO.test(usuario)?monedasDe(clave,usuario,ahora):null,carros:usuario&&ES_USUARIO.test(usuario)?QV.mios.all(clave,usuario):[],placas:{usadas:QV.usadas.all(clave).length,total:plano?.(clave)?.bp?totalPlacas(viviendasDe(plano(clave))):null},movimientos:usuario&&ES_USUARIO.test(usuario)?QM.ultimos.all(clave,usuario):[]};}};}

// El pedido HTTP (lo usa el servidor de desarrollo, vite.config.js): GET /api/pintura?ciudad=1|3 · POST /api/pintura {ciudad, …}
// (antes(ciudad): una promesa que deja listo el plano de esa ciudad —vite.config.js—, antes de una acción de los murales)
// (EN PRODUCCIÓN —2026-12-10, game/DESPLIEGUE.md—: directo:false cierra el guardado sin obra —POST sin acción: escribe paredes sin reserva ni
// cupo; lo usan las pruebas y la sincronización del plano 2D—, y limiteBytes baja el tope de un pedido)
export function atender(base,{antes=null,directo=true,limiteBytes=LIMITE.bytes}={}){return (req,res,next)=>{const u=new URL(req.url,'http://x');if(u.pathname!=='/api/pintura')return next();
 const di=(c,o)=>{mandar(req,res,c,o?.crudo!=null?o.crudo:JSON.stringify(o),{'content-type':'application/json','cache-control':'no-store'});};/* (comprimido si conviene: servidor/comprimir.mjs) *//* (crudo: la respuesta ya armada —la presencia, en bytes—) */
 if(req.method==='GET'&&u.searchParams.get('config'))return di(200,base.configuracion());
 if(req.method==='GET'&&u.searchParams.get('paredes')!=null){const r=base.paredes(u.searchParams.get('ciudad'),String(u.searchParams.get('paredes')).split(',').filter(Boolean),u.searchParams.get('f')||1);return di(r.error?400:200,r);}
 if(req.method==='GET'&&u.searchParams.get('indice')){const r=base.indicePintura(u.searchParams.get('ciudad'));return di(r.error?400:200,r);}
 if(req.method==='GET'&&u.searchParams.get('marca')){const r=base.marca(u.searchParams.get('ciudad'));return di(r.error?400:200,r);}
 if(req.method==='GET'){const c=u.searchParams.get('ciudad'),r=base.leer(c);if(!r.error&&base.murales)Object.assign(r,{murales:base.murales(c,u.searchParams.get('usuario'),undefined,req.headers['x-sesion']||null)});return di(r.error?400:200,r);}
 if(req.method!=='POST')return di(405,{ok:false,razon:'Sólo GET y POST.'});
 let t='',pasa=false;req.on('data',d=>{t+=d;if(t.length>limiteBytes){pasa=true;req.destroy();}});req.on('end',()=>{if(pasa)return;let o;try{o=JSON.parse(t);}catch{return di(400,{ok:false,razon:'El pedido no es JSON.'});}
  const A=o?.accion,OP={crear:1,borrador:1,publicar:1,soltar:1,cupo:1,comprarCupo:1,monedas:1,comprarMonedas:1,votar:1,divisiones:1,tomar:1,dejar:1,registrar:1,entrar:1,salir:1,cerrarCuenta:1,google:1,googleSimulado:1,presencia:1,cubo:1,cubos:1,gente:1,carro:1,soltarCarro:1};if(A&&!OP[A])return di(400,{ok:false,razon:'Esa acción no existe.'});
  if(!A&&!directo)return di(403,{ok:false,razon:'Se pinta con una obra: este servidor no guarda paredes sueltas.'});
  /* (la sesión llega en la cabecera x-sesion —no en la dirección ni mezclada con lo pintado—) */if(o&&typeof o==='object'&&A)o.token=req.headers['x-sesion']||o.token||null;
  Promise.resolve(A&&antes&&!/^(registrar|entrar|salir|cerrarCuenta|google|googleSimulado|presencia|cubo|cubos|gente|soltarCarro)$/.test(A)?antes(o?.ciudad):null).then(()=>A?base[A](o):base.guardar(o?.ciudad,o||{})).then(r=>{di(r.ok?200:r.conflictos?409:r.espera?429:400,r);}).catch(e=>di(500,{ok:false,razon:'No se pudo armar el plano: '+e.message}));});};}
