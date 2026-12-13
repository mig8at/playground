// El servidor propio (2026-12-07, Miguel: «arranca» —el juego compilado, sin el servidor de desarrollo de vite—; servidor/produccion.mjs y
// servidor/rutas.mjs). En un solo proceso: compila el juego en una carpeta temporal, levanta el servidor propio en un puerto libre con una
// carpeta de datos temporal, y mide:
//  · los archivos: / e index.html sin caché; un archivo de assets/ con su tipo y en caché por un año; una ruta del juego sin archivo
//    (/ciudad) da index.html; un archivo que no existe, 404; salir de dist/ (/../package.json, escrito %2e%2e), prohibido;
//  · las rutas: /api/plano/indice con la base y las capas, una pieza con su versión, sin semilla 400; /api/pintura contesta;
//  · el juego en el navegador, de ese servidor: arma la ciudad —el lienzo y el nombre de la calle donde aparece—, baja la base y las capas
//    por /api/plano y no deja errores en la consola.
// (lo de adentro de las rutas lo miden validar-mapa-servidor y validar-base-y-capas)
// Uso: node harness/pruebas/validar-produccion.mjs
import {build} from 'vite';
import {crearServidor} from '../../servidor/produccion.mjs';
import {crearRutas} from '../../servidor/rutas.mjs';
import {abrirNavegador} from './navegador.mjs';
import http from 'node:http';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath,pathToFileURL} from 'node:url';import {dirname,join} from 'node:path';
const RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..'),t0=Date.now();
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const DIST=mkdtempSync(join(tmpdir(),'mycity-dist-')),DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));let servidor=null,nav=null,med={};
// (un pedido tal cual —sin que fetch normalice la ruta—: {estado, cabeceras, cuerpo})
const pedir=(puerto,ruta,{metodo='GET',cuerpo=null}={})=>new Promise((ok,mal)=>{const r=http.request({host:'127.0.0.1',port:puerto,path:ruta,method:metodo,headers:cuerpo?{'content-type':'application/json'}:{}},res=>{const ps=[];res.on('data',d=>ps.push(d));res.on('end',()=>ok({estado:res.statusCode,h:res.headers,cuerpo:Buffer.concat(ps).toString()}));});r.on('error',mal);if(cuerpo)r.write(JSON.stringify(cuerpo));r.end();});
try{
 // 1. compilar
 const tc=Date.now();await build({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'silent',build:{outDir:DIST,emptyOutDir:true}});med.compilar=((Date.now()-tc)/1000).toFixed(1);
 // 2. el servidor (el motor, el mismo que importa esta prueba —con la caché de ciudades si corre con registrar-cache.mjs—)
 const Bm=await import('../../src/engine/blueprint.js');
 const rutas=crearRutas({raiz:RAIZ,datos:DATOS,cargar:p=>p==='/src/engine/blueprint.js'?Promise.resolve(Bm):import(pathToFileURL(join(RAIZ,p)).href)});
 // (los pedidos de /api/plano, contados en el servidor: el registro de pedidos del navegador guarda 250 y el juego pide muchos más modelos)
 const vistos=[],plano0=rutas.plano;rutas.plano=(req,res,next)=>{const u=new URL(req.url,'http://x');if(u.pathname.startsWith('/api/plano'))vistos.push(u.pathname);return plano0(req,res,next);};
 servidor=crearServidor({dist:DIST,rutas});await new Promise(r=>servidor.listen(0,'127.0.0.1',r));const P=servidor.address().port;
 // 3. los archivos
 const ix=await pedir(P,'/');if(ix.estado!==200||!/<html/i.test(ix.cuerpo)||ix.h['cache-control']!=='no-cache')falla('la página no llega, o llega con caché',{estado:ix.estado,cache:ix.h['cache-control']});
 const asset=readdirSync(join(DIST,'assets')).find(n=>n.endsWith('.js')),a=await pedir(P,'/assets/'+asset);
 if(a.estado!==200||!/javascript/.test(a.h['content-type']||'')||!/immutable/.test(a.h['cache-control']||''))falla('un archivo de assets/ no llega con su tipo y su caché',{estado:a.estado,tipo:a.h['content-type'],cache:a.h['cache-control']});
 const sp=await pedir(P,'/ciudad?lugar=bogota');if(sp.estado!==200||sp.cuerpo!==ix.cuerpo)falla('una ruta del juego no da la página',{estado:sp.estado});
 const no=await pedir(P,'/no-existe.png');if(no.estado!==404)falla('un archivo que no existe no da 404',{estado:no.estado});
 const fuera=await pedir(P,'/%2e%2e/package.json');if(fuera.estado===200)falla('se puede leer fuera de dist/',{estado:fuera.estado,cuerpo:fuera.cuerpo.slice(0,60)});
 // 3b. LO DE PRODUCCIÓN (2026-12-10, game/DESPLIEGUE.md): /api/salud contesta con la CPU, la memoria y las conexiones; con directo:false el
 // guardado sin obra se niega (403), y con porIP:2 la tercera conexión de presencia desde la misma dirección recibe 429
 {const sa=await pedir(P,'/api/salud');let J=null;try{J=JSON.parse(sa.cuerpo);}catch{}med.salud=J;if(sa.estado!==200||!J?.ok||typeof J.cpu!=='number'||typeof J.memoriaMB!=='number'||J.conexiones==null)falla('/api/salud no dice cómo está el servidor',{estado:sa.estado,cuerpo:sa.cuerpo.slice(0,120)});
  const r2=crearRutas({raiz:RAIZ,datos:DATOS,cargar:p=>p==='/src/engine/blueprint.js'?Promise.resolve(Bm):import(pathToFileURL(join(RAIZ,p)).href),directo:false,porIP:2}),S2=crearServidor({dist:DIST,rutas:r2});await new Promise(r=>S2.listen(0,'127.0.0.1',r));const P2=S2.address().port;
  const g=await pedir(P2,'/api/pintura',{metodo:'POST',cuerpo:{ciudad:'1|3',cambios:{}}});med.directo=g.estado;if(g.estado!==403)falla('en producción el guardado sin obra no se niega',{estado:g.estado,cuerpo:g.cuerpo.slice(0,120)});
  const ws=()=>new Promise(ok=>{const q=http.request({host:'127.0.0.1',port:P2,path:'/api/presencia',headers:{Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ==','Sec-WebSocket-Version':'13'}});q.on('upgrade',(res,sock)=>ok({estado:101,sock}));q.on('response',res=>{ok({estado:res.statusCode});res.resume();});q.on('error',()=>ok({estado:0}));q.end();});
  const c1=await ws(),c2=await ws(),c3=await ws();med.porIP=[c1.estado,c2.estado,c3.estado];if(c1.estado!==101||c2.estado!==101||c3.estado!==429)falla('el tope de conexiones por dirección no funciona',{estados:med.porIP});
  for(const c of [c1,c2,c3])c.sock?.destroy();/* (como el servidor al apagarse: la presencia y las conexiones primero —esperar el close con un WebSocket abierto lo colgaba—) */r2.vivo?.cerrar();r2.baldosas?.cerrar();S2.close();S2.closeAllConnections?.();}
 // 4. las rutas
 const ind=await pedir(P,'/api/plano/indice?seed=1&team=3&parks=true');let I=null;try{I=JSON.parse(ind.cuerpo);}catch{}
 if(ind.estado!==200||!I?.base?.version||!I.capas?.length)falla('/api/plano/indice no trae la base y las capas',{estado:ind.estado,cuerpo:ind.cuerpo.slice(0,120)});
 else{const b=await pedir(P,'/api/plano/capa?nombre=calle&seed=1&team=3&parks=true');if(b.estado!==200||b.h['x-plano-version']!==I.capas.find(c=>c.nombre==='calle')?.version)falla('una capa no llega con su versión',{estado:b.estado});}
 const sin=await pedir(P,'/api/plano/indice?team=3');if(sin.estado!==400)falla('sin semilla no da 400',{estado:sin.estado});
vistos.length=0;
 const pin=await pedir(P,'/api/pintura?ciudad=1%7C3&usuario=prueba-produccion');let J=null;try{J=JSON.parse(pin.cuerpo);}catch{}
 if(pin.estado!==200||!J||typeof J!=='object')falla('/api/pintura no contesta',{estado:pin.estado,cuerpo:pin.cuerpo.slice(0,120)});
 // 5. el juego en el navegador
 nav=await abrirNavegador({ancho:1100,alto:700});const pg=await nav.abrir(`http://127.0.0.1:${P}/ciudad?lugar=bogota&usuario=prueba-produccion`);
 const r=JSON.parse(await pg.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms)),t=performance.now();let calle='';
  for(let i=0;i<300;i++){calle=document.querySelector('.where b')?.textContent?.trim()||'';if(document.querySelector('canvas')&&calle)break;await W(200);}
  await W(1500);return JSON.stringify({calle,lienzo:!!document.querySelector('canvas'),s:((performance.now()-t)/1000).toFixed(1)});})()`,{tiempo:120000}));r.pedidos=[...new Set(vistos)];
 med.calle=r.calle;med.carga=r.s;
 if(!r.lienzo||!r.calle)falla('el juego no arma la ciudad desde el servidor propio',r);
 for(const p of ['/api/plano/indice','/api/plano/base','/api/plano/capa'])if(!r.pedidos.includes(p))falla('el juego no pide la ciudad al servidor propio',{falta:p,pedidos:r.pedidos});
 for(const e of [...new Set(pg.errores)])falla('error en la consola del navegador',{error:String(e).slice(0,200)});
 await pg.cerrar();}
catch(e){falla('el servidor propio falló',{error:String(e?.stack||e).slice(0,300)});}
finally{await nav?.cerrar();await new Promise(r=>servidor?servidor.close(r):r());rmSync(DIST,{recursive:true,force:true});rmSync(DATOS,{recursive:true,force:true});}
console.log(`  producción: salud ${med.salud?`cpu ${med.salud.cpu}%, ${med.salud.memoriaMB} MB, ${med.salud.conexiones} conexiones`:'—'} · guardado sin obra → ${med.directo??'—'} · conexiones por dirección → ${(med.porIP||[]).join(', ')}`);
console.log(`produccion · compilado en ${med.compilar||'?'} s · el juego desde el servidor propio: ${med.calle?`«${med.calle}» en ${med.carga} s`:'no cargó'} · ${Math.round((Date.now()-t0)/1000)} s`);
for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n        ${f.ej.map(e=>JSON.stringify(e)).join('\n        ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);process.exit(fallas.size?1:0);
