// Un navegador sin ventana para el nivel 10 del probador (2026-10-16): el Chromium que ya bajó Playwright a su caché (el
// «headless shell»; si no, Chrome for Testing) manejado por el protocolo de DevTools con el WebSocket de node, sin dependencias. abrirNavegador() da
// {abrir(url) → página, cerrar()}; una página: evaluar(expr) (en la página, con await), captura() (PNG en base64),
// errores (los de consola y las excepciones que lanzó), cerrar().
import {spawn} from 'node:child_process';import {mkdtempSync,rmSync,existsSync,readdirSync,cpSync,renameSync,mkdirSync} from 'node:fs';import {tmpdir,homedir} from 'node:os';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
// LA CIUDAD YA GUARDADA EN EL NAVEGADOR (2026-12-07): cada navegador de prueba arrancaba con un perfil vacío y el juego generaba la ciudad
// de nuevo —7,6 s de los 11,3 de la primera carga; con ella en IndexedDB (lib/mapasGuardados.js, con la firma del motor en la clave), 0,25 s—.
// PLANTILLA: la carpeta IndexedDB de un perfil —sólo la usa mapasGuardados—; cada navegador arranca con una copia y al cerrar deja la suya
// (copia a un temporal y renombre: dos que cierran a la vez no se pisan a medias). Si el motor cambió, la firma no coincide y el juego la
// genera y la reemplaza solo. PERFIL_NAV=0 la apaga.
const PLANTILLA=join(dirname(fileURLToPath(import.meta.url)),'.perfil-navegador','IndexedDB'),CON_PLANTILLA=process.env.PERFIL_NAV!=='0';

// (la caché de Playwright: en Mac y en Linux —2026-10-30: antes sólo la de Mac y en Linux el nivel 10 no corría—)
const MAC=process.platform==='darwin',CACHE=join(homedir(),MAC?'Library/Caches/ms-playwright':'.cache/ms-playwright');
export function chromeDePrueba(){if(process.env.CHROME)return process.env.CHROME;if(!existsSync(CACHE))return null;
 // (el «headless shell» primero: en Chrome for Testing sin ventana no corría requestAnimationFrame —el juego no dibujaba—)
 for(const d of readdirSync(CACHE).filter(d=>/^chromium_headless_shell-\d+$/.test(d)).sort().reverse()){const p=join(CACHE,d,MAC?'chrome-headless-shell-mac-arm64/chrome-headless-shell':'chrome-headless-shell-linux64/chrome-headless-shell');if(existsSync(p))return p;}
 for(const d of readdirSync(CACHE).filter(d=>/^chromium-\d+$/.test(d)).sort().reverse()){const p=join(CACHE,d,MAC?'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing':'chrome-linux64/chrome');if(existsSync(p))return p;}return null;}

// LOS NAVEGADORES NO SE QUEDAN VIVOS (2026-12-07): una prueba que moría sin llegar a cerrar() —una excepción sin atrapar, como «la página no
// contestó en 240 s», o un Ctrl+C— dejaba su Chrome andando, porque en Linux un hijo no muere con el padre. Se juntaron seis, cada uno con
// la ciudad dibujándose al 90 % de un núcleo, y frenaban las pruebas y las mediciones siguientes. Ahora el proceso anota los que abre y, al
// salir por lo que sea (el final normal, una excepción, SIGINT, SIGTERM o SIGHUP), los mata y borra su perfil temporal. Lo único que no
// alcanza es un SIGKILL al proceso; para eso probar.mjs mata el grupo entero, y el navegador va en el grupo de la prueba.
const vivos=new Map();let vigilando=false;
const matarVivos=()=>{for(const [ch,datos] of vivos){try{ch.kill('SIGKILL');}catch{}try{rmSync(datos,{recursive:true,force:true});}catch{}}vivos.clear();};
function vigilar(){if(vigilando)return;vigilando=true;process.on('exit',matarVivos);
 for(const [sig,n] of [['SIGINT',2],['SIGTERM',15],['SIGHUP',1]])process.on(sig,()=>{matarVivos();process.exit(128+n);});}

export async function abrirNavegador({ancho=1280,alto=800,args=[]}={}){const bin=chromeDePrueba();if(!bin)throw Error('no hay Chrome for Testing en la caché de Playwright (o CHROME=ruta)');
 const datos=mkdtempSync(join(tmpdir(),'fuga-nav-')),puerto=9300+Math.floor(Math.random()*500),idb=join(datos,'Default','IndexedDB');
 if(CON_PLANTILLA&&existsSync(PLANTILLA))try{mkdirSync(join(datos,'Default'),{recursive:true});cpSync(PLANTILLA,idb,{recursive:true});}catch{}
 const ch=spawn(bin,['--headless=new',`--remote-debugging-port=${puerto}`,`--user-data-dir=${datos}`,`--window-size=${ancho},${alto}`,'--no-first-run','--no-default-browser-check','--hide-scrollbars','--mute-audio','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling',...(process.platform==='darwin'?['--use-angle=metal']:(process.env.GPU??'--use-angle=vulkan --enable-features=Vulkan').split(' ').filter(Boolean)),...args],{stdio:'ignore'});
 vigilar();vivos.set(ch,datos);ch.once('exit',()=>vivos.delete(ch));
 let ws=null;for(let k=0;k<100&&!ws;k++){await new Promise(r=>setTimeout(r,100));try{const v=await (await fetch(`http://127.0.0.1:${puerto}/json/version`)).json();ws=new WebSocket(v.webSocketDebuggerUrl);}catch{}}
 if(!ws){ch.kill();throw Error('el navegador no abrió su puerto de DevTools');}
 await new Promise((ok,mal)=>{ws.onopen=ok;ws.onerror=mal;});
 let id=0;const espera=new Map(),oyentes=new Map();
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&espera.has(d.id)){const {ok,mal}=espera.get(d.id);espera.delete(d.id);d.error?mal(Error(d.error.message)):ok(d.result);}else if(d.method){for(const f of oyentes.get(d.sessionId||'')||[])f(d);}};
 const enviar=(method,params={},sessionId)=>new Promise((ok,mal)=>{const i=++id;espera.set(i,{ok,mal});ws.send(JSON.stringify({id:i,method,params,...(sessionId?{sessionId}:{})}));});
 // (la primera vez, la pestaña que abre el navegador: en una creada por Target.createTarget no corría requestAnimationFrame)
 let primera=true;
 // (la ciudad de las pruebas, COMPLETA —2026-11-28: el juego abre con el cascarón, edificios y casas huecos, lib/capas3d.js planoCascaron—:
 // lo que miden las pruebas es la ciudad con sus pisos e interiores; la que quiera el cascarón lo pide con cascaron=1 en la dirección)
 const abrir=async url0=>{const url=/\/(ciudad|demo|juego)\?/.test(url0)&&!/[?&](completo|cascaron)=/.test(url0)?url0+'&completo=1':/\/(ciudad|demo|juego)$/.test(url0)?url0+'?completo=1':url0;const ts=(await enviar('Target.getTargets')).targetInfos.filter(t=>t.type==='page'),propia=primera&&ts[0];primera=false;
  const {targetId}=propia?{targetId:propia.targetId}:await enviar('Target.createTarget',{url:'about:blank'}),{sessionId}=await enviar('Target.attachToTarget',{targetId,flatten:true}),S=(m,p)=>enviar(m,p,sessionId);
  const errores=[];oyentes.set(sessionId,[d=>{if(d.method==='Runtime.exceptionThrown')errores.push((d.params.exceptionDetails.exception?.description||d.params.exceptionDetails.text||'').split('\n')[0]);
   if(d.method==='Runtime.consoleAPICalled'&&d.params.type==='error')errores.push(d.params.args.map(a=>a.value??a.description??'').join(' ').split('\n')[0]);}]);
  await S('Runtime.enable');await S('Page.enable');await S('Emulation.setDeviceMetricsOverride',{width:ancho,height:alto,deviceScaleFactor:1,mobile:false});
  // (al frente y con foco: una pestaña de fondo no recibe requestAnimationFrame y el juego no dibuja)
  await S('Page.bringToFront');await S('Emulation.setFocusEmulationEnabled',{enabled:true});
  await S('Page.navigate',{url});
  const evaluar=async(expr,{tiempo=120000}={})=>{const r=await Promise.race([S('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true}),new Promise((_,m)=>setTimeout(()=>m(Error('la página no contestó en '+tiempo/1000+' s')),tiempo))]);
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const captura=async()=>(await S('Page.captureScreenshot',{format:'png'})).data;
  return {evaluar,captura,errores,cdp:S,cerrar:()=>enviar('Target.closeTarget',{targetId})};};
 const cerrar=async()=>{try{ws.close();}catch{}const salio=new Promise(r=>ch.exitCode!=null?r():ch.once('exit',r));ch.kill();await Promise.race([salio,new Promise(r=>setTimeout(r,3000))]);
  // (la base del juego, de vuelta a la plantilla —con el navegador ya cerrado: sus archivos quedan enteros—)
  if(CON_PLANTILLA&&existsSync(idb))try{const tmp=PLANTILLA+'.'+process.pid+'.tmp';mkdirSync(dirname(PLANTILLA),{recursive:true});cpSync(idb,tmp,{recursive:true});rmSync(PLANTILLA,{recursive:true,force:true});renameSync(tmp,PLANTILLA);}catch{}
  try{rmSync(datos,{recursive:true,force:true});}catch{}};
 return {abrir,cerrar};}
