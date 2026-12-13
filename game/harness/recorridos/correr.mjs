// LOS RECORRIDOS (2026-12-11, Miguel: «en una carpeta aparte, algo parecido al harness para hacer pruebas» —jugar como un usuario—).
// Cada recorrido (recorridos/casos/*.mjs) es lo que hace una persona de punta a punta —entrar, comprar monedas, pintar y publicar…—, con el
// ratón y el teclado de verdad (recorridos/jugador.mjs). El lanzador:
//  · levanta un servidor de desarrollo PROPIO con una base temporal vacía y el pago simulado: lo que publican, compran o toman los recorridos
//    no toca la ciudad de :5181 ni deja paredes protegidas; al terminar se borra. Con --contra=<url> se corre contra un servidor que ya está
//    (por ejemplo el de prueba antes de abrir): ¡escribe en su base!, así que pide --borrable;
//  · corre los recorridos de a uno, cada uno con su navegador y su jugador (rec-<recorrido>-<hora>);
//  · deja en .salida/<fecha>/ una foto por paso, informe.json e informe.html (los pasos de cada recorrido con sus fotos), y dice si pasaron.
// (en harness/ desde el mismo día: las pruebas pesadas viven en el harness, no en el juego)
// Uso: node harness/recorridos/correr.mjs [--solo=entrar,monedas] [--contra=<url> --borrable] [--lento=ms] [--ancho=1400 --alto=860]
import {mkdtempSync,rmSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import net from 'node:net';
import {crearJugador} from './jugador.mjs';

const AQUI=dirname(fileURLToPath(import.meta.url)),RAIZ=join(AQUI,'../..'),A=process.argv.slice(2),op=(k,d)=>{const a=A.find(x=>x.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
const SOLO=op('solo','')?op('solo').split(','):null,CONTRA=op('contra',null),LENTO=+op('lento',0),ANCHO=+op('ancho',1400),ALTO=+op('alto',860);
if(CONTRA&&!A.includes('--borrable')){console.error('--contra escribe en la base de ese servidor (obras, compras, viviendas): agrega --borrable si sus datos se pueden tirar.');process.exit(2);}
const casos=readdirSync(join(AQUI,'casos')).filter(f=>f.endsWith('.mjs')).sort().map(f=>f.replace(/\.mjs$/,'')).filter(n=>!SOLO||SOLO.some(s=>n.includes(s)));
if(!casos.length){console.error('no hay recorridos con esos nombres');process.exit(2);}
const sello=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19),SALIDA=join(AQUI,'.salida',sello);mkdirSync(SALIDA,{recursive:true});

// (el servidor propio: el de desarrollo de vite, con una carpeta de datos temporal —MYCITY_DATOS, antes de cargar el servidor— y el pago simulado)
let servidor=null,DATOS=null,base=CONTRA;
if(!CONTRA){DATOS=mkdtempSync(join(tmpdir(),'mycity-recorridos-'));process.env.MYCITY_DATOS=DATOS;
 const puerto=await new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
 const {createServer}=await import('vite');
 servidor=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'error',server:{port:puerto,strictPort:true,host:'127.0.0.1',hmr:false}});await servidor.listen();base=`http://127.0.0.1:${puerto}`;}
const limpiar=async()=>{try{await servidor?.close();}catch{}if(DATOS)rmSync(DATOS,{recursive:true,force:true});};
process.on('SIGINT',async()=>{await limpiar();process.exit(130);});

const {abrirNavegador}=await import(pathToFileURL(join(RAIZ,'harness/pruebas/navegador.mjs')).href);
console.log(`Recorridos · ${casos.length} · contra ${CONTRA||'un servidor propio con base temporal'} (${base}) · fotos en ${relative(process.cwd(),SALIDA)}`);
const informe=[];
try{for(const nombre of casos){const C=await import(pathToFileURL(join(AQUI,'casos',nombre+'.mjs')).href),t0=Date.now(),nav=await abrirNavegador({ancho:ANCHO,alto:ALTO});
  const R={nombre,titulo:C.titulo||nombre,descripcion:C.descripcion||'',ok:false};informe.push(R);let J=null;
  try{const p=await nav.abrir(`${base}/`);J=crearJugador(p,{base,usuario:`rec-${nombre.replace(/^\d+-/,'')}-${sello.slice(11,19).replace(/-/g,'')}`/* (no «prueba…»: a ésos el juego no les entrega el apartamento de entrada —es para las pruebas—; un recorrido juega como alguien nuevo) */,carpeta:join(SALIDA,nombre),ancho:ANCHO,alto:ALTO,lento:LENTO});
   await C.recorrer(J);R.ok=true;}catch(e){R.error=String(e?.message||e).split('\n')[0];R.paso=e?.paso||null;}
  finally{R.pasos=J?.pasos||[];R.ms=Date.now()-t0;await nav.cerrar();}
  console.log(`${R.ok?'  ✓':'  ✗'} ${R.titulo} (${(R.ms/1000).toFixed(0)} s)`);for(const P of R.pasos)console.log(`      ${P.ok?'✓':'✗'} ${P.titulo}${P.dato!=null&&typeof P.dato!=='object'?` · ${P.dato}`:''}${P.error?` — ${P.error}`:''} (${(P.ms/1000).toFixed(1)} s)${P.consola?` · consola: ${P.consola[0]}`:''}`);}}
finally{await limpiar();}

// EL INFORME: informe.json y una página con cada recorrido, sus pasos y la foto de cada uno
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
writeFileSync(join(SALIDA,'informe.json'),JSON.stringify({sello,base:CONTRA||'propio',recorridos:informe},null,1));
writeFileSync(join(SALIDA,'informe.html'),`<!doctype html><meta charset="utf-8"><title>Recorridos ${sello}</title><style>body{font:14px system-ui;margin:24px;background:#111;color:#eee}h2{margin:28px 0 4px}.ok{color:#2ee88a}.mal{color:#ff6b6b}.pasos{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}figure{margin:0;background:#1c1c1c;border-radius:8px;padding:8px}img{width:100%;border-radius:4px}figcaption{margin-top:6px}small{color:#aaa}</style>
<h1>Recorridos · ${esc(sello)}</h1>${informe.map(R=>`<h2 class="${R.ok?'ok':'mal'}">${R.ok?'✓':'✗'} ${esc(R.titulo)}</h2><p>${esc(R.descripcion)}${R.error?` — <b class="mal">${esc(R.error)}</b>`:''}</p><div class="pasos">${R.pasos.map(P=>`<figure>${P.foto?`<img src="${esc(relative(SALIDA,P.foto))}" loading="lazy">`:''}<figcaption class="${P.ok?'ok':'mal'}">${P.ok?'✓':'✗'} ${esc(P.titulo)} <small>${(P.ms/1000).toFixed(1)} s${P.dato!=null&&typeof P.dato!=='object'?' · '+esc(P.dato):''}</small>${P.error?`<br><small class="mal">${esc(P.error)}</small>`:''}</figcaption></figure>`).join('')}</div>`).join('')}`);
const mal=informe.filter(R=>!R.ok);console.log(`\n${mal.length?`${mal.length} de ${informe.length} recorridos fallaron`:`Los ${informe.length} recorridos pasaron`} · informe: ${relative(process.cwd(),join(SALIDA,'informe.html'))}`);
process.exit(mal.length?1:0);
