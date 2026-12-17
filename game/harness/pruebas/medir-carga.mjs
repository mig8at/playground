// CUÁNTA GENTE AGUANTA EL SERVIDOR (2026-12-07, Miguel: «hagamos pruebas simuladas con cuántas personas en línea soportaría el juego»).
// Levanta el servidor propio (servidor/produccion.mjs) en un proceso aparte, con una carpeta de datos temporal, y lo carga con jugadores
// simulados por pedidos HTTP —sin navegador: lo que cuesta del lado del servidor es lo mismo— repartidos en hilos, por escalones (10, 50,
// 100…). Cada jugador hace lo que hace el juego (views/demo/presencia.js, pintar.js, DemoView.vue):
//  · al entrar: el índice de la ciudad, la base y las capas (los «nuevos» las bajan enteras; los que vuelven las tienen guardadas y reciben
//    204), toma su vivienda de entrada y lee los murales;
//  · conectado: cada PRESENCIA.cada (0,25 s) manda su punto y recibe el de todos los demás de su ciudad —nunca dos a la vez, como el juego:
//    si el servidor tarda, el siguiente sale más tarde— y cada 6 s pregunta la marca de lo pintado; camina al azar.
// Por escalón mide —lo de entrar, en la rampa; lo demás, sólo con todos ya adentro—: la demora de cada pedido (p50/p95/p99), cada cuánto le llegan de verdad los demás a cada
// jugador (el «refresco»: 250 ms es lo ideal), los errores, los bytes que salen y la CPU y la memoria del proceso del servidor (node usa un
// núcleo: 100% es el techo). Un escalón AGUANTA si no hay errores, la presencia tarda p95 < 150 ms, el refresco p95 < 400 ms y la CPU < 85%.
// Lo que NO mide: los archivos del juego (van una vez y se guardan en el navegador —o en una CDN—), la red de verdad (acá es la misma
// máquina: los bytes por segundo dicen cuánta haría falta) ni una base de datos grande (la de la prueba empieza vacía).
// POR WEBSOCKET (2026-12-07, Miguel: «dale, mídelo» —servidor/presencia-ws.mjs—): con --via=ws la presencia va por una conexión permanente: cada
// jugador abre la suya, manda su punto 4 veces por segundo y el servidor le manda los cercanos cada 0,25 s. «presencia» es entonces cuánto tarda
// en llegar lo que manda el servidor (desde que armó la foto, t); lo demás —entrar, la marca— sigue por HTTP. «en la red» son los bytes que de
// verdad viajan del servidor al jugador —con la línea de estado y las cabeceras de HTTP, o el encabezado de cada marco—, para comparar las dos vías.
// EN BINARIO (2026-12-08): por WebSocket la presencia llega en binario (engine/presencia-bin.js), completa cada PRESENCIA.completoCada tics y
// parcial en los otros; el jugador simulado pide los nombres como el juego. --quietos=f: la fracción que no se mueve (por HTTP preguntan igual;
// por WebSocket mandan su punto cada 2 s y no viajan en los parciales). El «refresco» por WebSocket es entre completos (umbral: 1 s + 150 ms).
// TODOS EN UN MISMO LUGAR (2026-12-15, Miguel: «cuántos jugadores al tiempo pueden estar en una misma ubicación»): --radio=m, el cuadrado
// de ±m metros donde caen y caminan (100: repartidos, como antes; 10: amontonados, cada uno ve a todos —hasta PRESENCIA.vecinos—, el peor caso).
// Uso: node harness/pruebas/medir-carga.mjs [--jugadores=10,50,100,200,500,1000] [--ciudades=1] [--segundos=15] [--hilos=12] [--nuevos=0.2] [--quietos=0] [--radio=100] [--rampa=s] [--via=http|ws] [--json] [--perfil=<carpeta>]
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import http from 'node:http';
import https from 'node:https';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';
import net from 'node:net';
import {leerPresencia,demoraBin} from '../../src/engine/presencia-bin.js';
import {PRESENCIA} from '../../servidor/pintura.mjs';

const RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
// (las ciudades donde caen los jugadores: semilla 1..n, de 3 jugadores —el tamaño de la de la entrada—)
const CIUDAD=i=>({seed:1+i,team:3,clave:`${1+i}|3`});
const UMBRAL={presencia:150,refresco:400,cpu:85};
// (por WebSocket el refresco es entre mensajes COMPLETOS —los parciales traen sólo a los que se mueven—: cada PRESENCIA.completoCada tics, más el mismo margen)
const umbralRefresco=via=>via==='ws'?PRESENCIA.completoCada*PRESENCIA.cada*1000+150:UMBRAL.refresco;

// CONTRA UN SERVIDOR DE VERDAD (2026-12-10, game/DESPLIEGUE.md): «destino» es el puerto local —el servidor que levanta la prueba— o una
// dirección http(s)://…; el WebSocket va por ws(s)://… al mismo lugar.
const destinoDe=d=>typeof d==='string'?new URL(d):new URL('http://127.0.0.1:'+d);
const moduloDe=d=>destinoDe(d).protocol==='https:'?https:http,agenteDe=(d,o)=>new (moduloDe(d).Agent)(o);
// (CONTRA OTRA MÁQUINA, LOS RELOJES —2026-12-15—: la demora de la presencia es «mi hora − la hora de la foto del servidor», y los dos relojes no
// coinciden: contra Vultr daba negativa y, módulo 2³², 4 294 967 270 ms. conSigno la deja negativa; medirReloj estima el desfase: la
// demora más chica que llega —el viaje más rápido más el desfase— menos media ida y vuelta de HTTP —el viaje más rápido—. En la misma
// máquina, 0)
const conSigno=d=>d>=2**31?d-2**32:d;
const wsDe=d=>{const u=destinoDe(d);return (u.protocol==='https:'?'wss:':'ws:')+'//'+u.host+'/api/presencia';};
// ── un pedido con keep-alive: {estado, bytes, cuerpo, ms} (nunca lanza: estado 0 si no contestó)
function pedido(agente,puerto,ruta,{metodo='GET',cuerpo=null,leer=true}={}){const t=performance.now();return new Promise(ok=>{
 const datos=cuerpo?JSON.stringify(cuerpo):null;
 const D=destinoDe(puerto),r=moduloDe(puerto).request({host:D.hostname,port:D.port||(D.protocol==='https:'?443:80),path:ruta,method:metodo,agent:agente,timeout:15000,headers:datos?{'content-type':'application/json','content-length':Buffer.byteLength(datos)}:{}},res=>{
  const ps=[];let n=0;res.on('data',d=>{n+=d.length;if(leer)ps.push(d);});res.on('end',()=>ok({estado:res.statusCode,bytes:n,red:n+17+res.rawHeaders.reduce((a,v)=>a+v.length+2,0)+2,cuerpo:leer?Buffer.concat(ps).toString():'',ms:performance.now()-t}));});
 r.on('timeout',()=>r.destroy(new Error('timeout')));r.on('error',()=>ok({estado:0,bytes:0,cuerpo:'',ms:performance.now()-t}));if(datos)r.write(datos);r.end();});}

if(!isMainThread){
 // ── EL HILO: simula sus jugadores y devuelve lo medido
 const {puerto,jugadores,ciudades,nuevos,rampa,segundos,versiones,hilo,via,quietos,radio=100,reloj=0}=workerData;
 // (vuelve hacia el centro si se sale del radio: con --radio chico, todos siguen amontonados)
 const paso=(x,z,yaw)=>{yaw+=(Math.random()-.5)*.6;if(Math.hypot(x,z)>radio)yaw=Math.atan2(-z,-x)+(Math.random()-.5)*.6;return [x+Math.cos(yaw)*.35,z+Math.sin(yaw)*.35,yaw];};
 const agente=agenteDe(puerto,{keepAlive:true,maxSockets:Infinity});
 const M={rutas:{},refresco:[],union:[],hay:[]};let midiendo=false,vivo=true;
 const anota=(ruta,r,siempre=false)=>{if(!midiendo&&!siempre)return;const R=M.rutas[ruta]||(M.rutas[ruta]={ms:[],e5:0,e4:0,bytes:0,red:0,n:0});R.n++;/* (los bytes, sólo los de la ventana de medición: entrar —la ciudad entera— pasa en la rampa y se contaba como si fuera de ella) */if(midiendo){R.bytes+=r.bytes;R.red+=r.red??r.bytes;}if(!r.estado||r.estado>=500)R.e5++;else if(r.estado>=400)R.e4++;else R.ms.push(r.ms);};
 const espera=ms=>new Promise(r=>setTimeout(r,ms));
 async function jugador(i){const C=CIUDAD(i%ciudades),u=`carga-${hilo}-${i}`,q=`seed=${C.seed}&team=${C.team}&parks=true`,V=versiones[C.clave];
  await espera(Math.random()*rampa*1000);if(!vivo)return;const t0=performance.now();
  // entrar
  anota('indice',await pedido(agente,puerto,`/api/plano/indice?${q}`),true);const nuevo=Math.random()<nuevos;
  anota(nuevo?'base (entera)':'base (guardada)',await pedido(agente,puerto,`/api/plano/base?${q}${nuevo?'':'&tengo='+V.base}`,{leer:false}),true);
  for(const c of V.capas)anota('capa',await pedido(agente,puerto,`/api/plano/capa?nombre=${c.nombre}&${q}${nuevo?'':'&tengo='+c.version}`,{leer:false}),true);
  anota('tomar vivienda',await pedido(agente,puerto,'/api/pintura',{metodo:'POST',cuerpo:{ciudad:C.clave,usuario:u,accion:'tomar',propiedad:'entrada'}}),true);
  anota('murales',await pedido(agente,puerto,`/api/pintura?ciudad=${encodeURIComponent(C.clave)}&usuario=${u}`),true);
  M.union.push(performance.now()-t0);/* (la entrada se mide siempre: pasa en la rampa) */
  // conectado
  let x=(Math.random()*2-1)*radio,z=(Math.random()*2-1)*radio,yaw=0,ultimo=performance.now(),proxMarca=performance.now()+Math.random()*6000;
  const quieto=Math.random()<quietos;/* (no se mueve —pinta, mira, se fue a tomar agua—: por la conexión permanente manda su punto cada PRESENCIA.siga s; por HTTP pregunta igual) */
  if(via==='ws'){/* (por la conexión permanente, en binario: lo que llega no depende de lo que mando; los nombres se piden como el juego) */
   const s=new WebSocket(wsDe(puerto));s.binaryType='arraybuffer';let abierta=false,cerrada=false,miId=null,ultimoCompleto=performance.now();const sabidos=new Set(),faltan=new Set();
   s.onmessage=e=>{const ahora=performance.now();
    if(typeof e.data==='string'){let o=null;try{o=JSON.parse(e.data);}catch{}if(o?.nombres){for(const id of Object.keys(o.nombres))sabidos.add(+id);anota('nombres',{estado:200,bytes:e.data.length,red:e.data.length+2,ms:0});return;}
     if(!o?.ok){anota('presencia',{estado:500,bytes:0,ms:0});return;}miId=o.id;return;}
    const m=leerPresencia(e.data),n=e.data.byteLength;if(!m){anota('presencia',{estado:500,bytes:n,ms:0});return;}
    for(const f of m.filas)if(f.id!==miId&&!sabidos.has(f.id))faltan.add(f.id);
    if(midiendo){M.hay.push(m.hay);if(m.completo)M.refresco.push(ahora-ultimoCompleto);anota(m.completo?'presencia':'presencia (parcial)',{estado:200,bytes:n,red:n+(n<126?2:n<65536?4:10),ms:conSigno(demoraBin(m.t))-reloj});}if(m.completo)ultimoCompleto=ahora;};
   s.onclose=e=>{cerrada=true;if(vivo)anota(abierta?`presencia (se cerró, ${e.code})`:'presencia (no abrió)',{estado:0,bytes:0,ms:0},true);};
   await new Promise(r=>{s.onopen=()=>{abierta=true;r();};s.onerror=e=>{if(!abierta&&!M.errorAbrir)M.errorAbrir=String(e?.error?.cause?.code||e?.error?.code||e?.error?.message||e?.message||'?');r();};});
   if(abierta)s.send(JSON.stringify({ciudad:C.clave,usuario:u,x,y:0,z,yaw,anda:quieto?0:1}));
   let sigue=0,relojNombres=0;
   while(vivo&&abierta&&!cerrada){const t=performance.now();
    if(!quieto){[x,z,yaw]=paso(x,z,yaw);s.send(`[${x.toFixed(2)},0,${z.toFixed(2)},${yaw.toFixed(2)},1]`);}
    else if((sigue-=250)<=0){sigue=2000;s.send(`[${x.toFixed(2)},0,${z.toFixed(2)},${yaw.toFixed(2)},0]`);}
    if(faltan.size&&(relojNombres-=250)<=0){relojNombres=500;s.send(JSON.stringify({nombres:[...faltan].slice(0,300)}));faltan.clear();}
    if(t>=proxMarca){proxMarca=t+6000;anota('marca',await pedido(agente,puerto,`/api/pintura?marca=1&ciudad=${encodeURIComponent(C.clave)}`));}
    await espera(Math.max(0,250-(performance.now()-t)));}
   try{s.close();}catch{}return;}
  while(vivo){const t=performance.now();if(!quieto){[x,z,yaw]=paso(x,z,yaw);}
   const r=await pedido(agente,puerto,'/api/pintura',{metodo:'POST',cuerpo:{ciudad:C.clave,usuario:u,accion:'presencia',x,y:0,z,yaw,anda:quieto?0:1}});anota('presencia',r);
   const ahora=performance.now();if(r.estado===200){if(midiendo){M.refresco.push(ahora-ultimo);try{M.hay.push(JSON.parse(r.cuerpo).hay|0);}catch{}}ultimo=ahora;}
   if(ahora>=proxMarca){proxMarca=ahora+6000;anota('marca',await pedido(agente,puerto,`/api/pintura?marca=1&ciudad=${encodeURIComponent(C.clave)}`));}
   await espera(Math.max(0,250-(performance.now()-t)));}}
 const todos=Array.from({length:jugadores},(_,i)=>jugador(i));
 let elu0=null;parentPort.on('message',m=>{if(m==='medir'){midiendo=true;elu0=performance.eventLoopUtilization();}else if(m==='parar'){M.ocupado=elu0?performance.eventLoopUtilization(elu0).utilization:0;midiendo=false;vivo=false;Promise.all(todos).then(()=>{agente.destroy();parentPort.postMessage(M);});}});
 parentPort.postMessage('listo');
}else{
 // ── EL PRINCIPAL
 const A=process.argv.slice(2),op=(k,d)=>{const a=A.find(a=>a.startsWith(`--${k}=`));return a?a.slice(k.length+3):d;};
 const VIA=op('via','http'),ESCALONES=op('jugadores','10,50,100,200,500,1000').split(',').map(Number),CIUDADES=+op('ciudades',1),SEG=+op('segundos',15),HILOS=+op('hilos',12),NUEVOS=+op('nuevos',.2),QUIETOS=+op('quietos',0),RADIO=+op('radio',100),JSONSAL=A.includes('--json');
 const RAMPA_=op('rampa',null),RAMPA=n=>RAMPA_!=null?+RAMPA_:Math.min(6,1+n/200);/* (--rampa=s: en cuántos segundos entran todos; con miles, 6 s es una avalancha que mide la entrada, no la presencia) */
 const libre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
 const pct=(a,p)=>{if(!a.length)return null;const s=Float64Array.from(a).sort();return s[Math.min(s.length-1,Math.floor(p/100*s.length))];};
 const r0=v=>v==null?'—':v<10?v.toFixed(1):Math.round(v)+'';
 // (--contra=<https://…>: un servidor que ya corre —el de producción, ANTES de abrirlo, o uno de prueba—. Los simulados toman viviendas y
 // escriben en su base: se pide --borrable —que sus datos se pueden tirar—. La CPU y la memoria, de su /api/salud)
 const CONTRA=op('contra',null);const RELOJ={desfase:0,ida:0};if(CONTRA&&!A.includes('--borrable')){console.error('--contra escribe en la base de ese servidor (viviendas, conexiones): agrega --borrable si sus datos se pueden tirar.');process.exit(2);}
 // (--contra=a,b,c: el mismo servidor por varias puertas —túneles SSH a su puerto, cada uno con su tope de archivos abiertos—; los hilos se
// reparten entre ellas y la salud se pregunta a la primera)
const DESTINOS=CONTRA?CONTRA.split(','):null;
const DATOS=CONTRA?null:mkdtempSync(join(tmpdir(),'mycity-carga-')),PUERTO=DESTINOS?DESTINOS[0]:await libre();
 const PERFIL=op('perfil',null);/* (--perfil=<carpeta>: el perfil de CPU del servidor, node --cpu-prof) */
 const srv=CONTRA?null:spawn(process.execPath,[...(PERFIL?['--cpu-prof',`--cpu-prof-dir=${PERFIL}`]:[]),join(RAIZ,'servidor/produccion.mjs'),`--puerto=${PUERTO}`,'--host=127.0.0.1'],{cwd:RAIZ,env:{...process.env,MYCITY_DATOS:DATOS,MYCITY_CONEXIONES_POR_IP:'0',MYCITY_PRECALENTAR:'no'}/* (todos los simulados salen de esta máquina: sin tope por dirección; las ciudades las arma la prueba) */,stdio:['ignore','pipe','pipe']});
 let errSrv='';srv?.stderr.on('data',d=>{errSrv+=d;});
 const cerrar=async()=>{if(!srv)return;const fin=new Promise(r=>srv.exitCode!=null?r():srv.once('exit',r));try{srv.kill('SIGTERM');}catch{}await Promise.race([fin,new Promise(r=>setTimeout(r,5000))]);rmSync(DATOS,{recursive:true,force:true});};
 process.on('SIGINT',()=>{cerrar();process.exit(130);});
 // (la CPU del servidor: tics de /proc/<pid>/stat; la memoria: VmRSS)
 const tics=()=>{const f=readFileSync(`/proc/${srv.pid}/stat`,'utf8').split(') ')[1].split(' ');return +f[11]+ +f[12];},ticsSis=()=>+readFileSync(`/proc/${srv.pid}/stat`,'utf8').split(') ')[1].split(' ')[12];/* (sistema: el núcleo del sistema operativo trabajando para el proceso —sobre todo, copiar bytes a los sockets—) */
 const rss=()=>+(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${srv.pid}/status`,'utf8'))?.[1]||0)/1024;
 const ag=agenteDe(PUERTO,{keepAlive:true});
 // (remoto: la CPU —% de un núcleo, desde la pregunta anterior— y la memoria, de /api/salud)
 const salud=async()=>{const r=await pedido(ag,PUERTO,'/api/salud');try{return JSON.parse(r.cuerpo);}catch{return {cpu:0,memoriaMB:0};}};
 try{
  // preparar: que el servidor conteste y que cada ciudad tenga su base y su plano armados (la primera vez lo arma el motor)
  for(let i=0;i<100;i++){const r=await pedido(ag,PUERTO,'/api/pintura?config=1');if(r.estado===200)break;await new Promise(r=>setTimeout(r,200));}
  const versiones={},tp=Date.now();
  for(let i=0;i<CIUDADES;i++){const C=CIUDAD(i),q=`seed=${C.seed}&team=${C.team}&parks=true`;const I=JSON.parse((await pedido(ag,PUERTO,`/api/plano/indice?${q}`)).cuerpo);
   versiones[C.clave]={base:I.base.version,capas:I.capas.map(c=>({nombre:c.nombre,version:c.version}))};
   await pedido(ag,PUERTO,`/api/plano/base?${q}`,{leer:false});for(const c of I.capas)await pedido(ag,PUERTO,`/api/plano/capa?nombre=${c.nombre}&${q}`,{leer:false});
   await pedido(ag,PUERTO,'/api/pintura',{metodo:'POST',cuerpo:{ciudad:C.clave,usuario:'carga-previa',accion:'tomar',propiedad:'entrada'}});}
  if(CONTRA&&VIA==='ws'){const ms=[];for(let i=0;i<12;i++)ms.push((await pedido(ag,PUERTO,'/api/salud')).ms);RELOJ.ida=Math.min(...ms)/2;
   const ds=await new Promise(res=>{const s=new WebSocket(wsDe(PUERTO)),out=[];s.binaryType='arraybuffer';
    s.onopen=()=>s.send(JSON.stringify({ciudad:CIUDAD(0).clave,usuario:'carga-reloj',x:0,y:0,z:0,yaw:0,anda:0}));
    s.onmessage=e=>{if(typeof e.data==='string')return;const m=leerPresencia(e.data);if(m)out.push(conSigno(demoraBin(m.t)));};s.onerror=()=>res(out);setTimeout(()=>{s.close();res(out);},4000);});
   if(ds.length){RELOJ.desfase=Math.min(...ds)-RELOJ.ida;}}
  if(!JSONSAL)console.log(`Carga del servidor propio · presencia por ${VIA==='ws'?'WebSocket':'HTTP'} · ${CIUDADES} ciudad(es) · ${HILOS} hilos · ${Math.round(NUEVOS*100)}% bajan la ciudad entera · ${Math.round(QUIETOS*100)}% quietos · radio ${RADIO} m · ${SEG} s por escalón${CONTRA&&VIA==='ws'?` · ida ${RELOJ.ida.toFixed(0)} ms, relojes desfasados ${RELOJ.desfase.toFixed(0)} ms`:''} · preparado en ${((Date.now()-tp)/1000).toFixed(1)} s (${navigator.hardwareConcurrency} núcleos)`);
  if(!JSONSAL)console.log(`  jugadores  presencia p50/p95/p99 ms  refresco p95 ms  ${VIA==='ws'?'mensajes/s':' pedidos/s'}  salida MB/s  en la red MB/s  kbit/s por jugador  CPU (sistema)  memoria  errores  entrar p95 s  veredicto`);
  const salida=[];
  for(const N of ESCALONES){
   const h=Math.min(HILOS,N),reparto=Array.from({length:h},(_,k)=>Math.floor(N/h)+(k<N%h?1:0));
   const ws=reparto.map((n,k)=>new Worker(fileURLToPath(import.meta.url),{workerData:{puerto:DESTINOS?DESTINOS[k%DESTINOS.length]:PUERTO,jugadores:n,ciudades:CIUDADES,nuevos:NUEVOS,rampa:RAMPA(N),segundos:SEG,versiones,hilo:k,via:VIA,quietos:QUIETOS,radio:RADIO,reloj:RELOJ.desfase}}));
   await Promise.all(ws.map(w=>new Promise(r=>w.once('message',r))));
   // (que entren todos —la rampa— y un respiro; luego, a medir)
   await new Promise(r=>setTimeout(r,(RAMPA(N)+2)*1000));
   if(CONTRA)await salud();const c0=CONTRA?0:tics(),s0=CONTRA?0:ticsSis(),t0=performance.now();let rssMax=0;const cpus=[];let cAnt=c0,tAnt=t0;
   ws.forEach(w=>w.postMessage('medir'));
   for(let s=0;s<SEG;s++){await new Promise(r=>setTimeout(r,1000));if(CONTRA){const S=await salud();cpus.push(S.cpu||0);rssMax=Math.max(rssMax,S.memoriaMB||0);continue;}const c=tics(),t=performance.now();cpus.push((c-cAnt)/((t-tAnt)/1000));cAnt=c;tAnt=t;rssMax=Math.max(rssMax,rss());}
   const dur=(performance.now()-t0)/1000,cpu=CONTRA?cpus.reduce((a,b)=>a+b,0)/Math.max(1,cpus.length):(tics()-c0)/dur,cpuSis=CONTRA?0:(ticsSis()-s0)/dur;// (tics por segundo = % de un núcleo: 100 tics/s)
   const Ms=await Promise.all(ws.map(w=>new Promise(r=>{w.once('message',r);w.postMessage('parar');})));ws.forEach(w=>w.terminate());
   const ocupado=Math.max(...Ms.map(M=>M.ocupado||0));/* (el hilo del simulador más ocupado: cerca de 1, el que no da abasto es el simulador y el escalón no mide al servidor) */
   const R={},refresco=[],union=[],hay=[];for(const M of Ms){refresco.push(...M.refresco);union.push(...M.union);hay.push(...M.hay);
    for(const [k,v] of Object.entries(M.rutas)){const T=R[k]||(R[k]={ms:[],e5:0,e4:0,bytes:0,red:0,n:0});T.ms.push(...v.ms);T.e5+=v.e5;T.e4+=v.e4;T.bytes+=v.bytes;T.red+=v.red;T.n+=v.n;}}
   const P=R.presencia||{ms:[],e5:0,n:0,bytes:0},pedidos=Object.values(R).reduce((a,v)=>a+v.n,0)/dur,bytes=Object.values(R).reduce((a,v)=>a+v.bytes,0)/dur,real=Object.values(R).reduce((a,v)=>a+v.red,0)/dur,errores=Object.values(R).reduce((a,v)=>a+v.e5,0);
   const fila={jugadores:N,presencia:{p50:pct(P.ms,50),p95:pct(P.ms,95),p99:pct(P.ms,99)},refresco:{p50:pct(refresco,50),p95:pct(refresco,95)},visto:pct(hay,50),pedidosPorSegundo:pedidos,mbPorSegundo:bytes/1e6,mbRealPorSegundo:real/1e6,kbitPorJugador:real*8/1000/N,
    cpu,cpuSistema:cpuSis,cpuMax:Math.max(...cpus),memoriaMB:rssMax,simulador:ocupado,errorAbrir:Ms.map(M=>M.errorAbrir).find(Boolean)||null,errores,entrar:pct(union,95),rutas:Object.fromEntries(Object.entries(R).map(([k,v])=>[k,{n:v.n,p95:pct(v.ms,95),e5:v.e5,e4:v.e4}]))};
   const fallas=[errores?`${errores} errores`:null,fila.presencia.p95>UMBRAL.presencia?'presencia lenta':null,fila.refresco.p95>umbralRefresco(VIA)?'refresco lento':null,cpu>UMBRAL.cpu?'CPU al tope':null].filter(Boolean);
   if(ocupado>.9)fallas.push(`el simulador no da abasto (un hilo al ${Math.round(ocupado*100)}%): no mide al servidor`);
   fila.aguanta=!fallas.length;fila.fallas=fallas;salida.push(fila);
   if(!JSONSAL)console.log(`  ${String(N).padStart(9)}  ${`${r0(fila.presencia.p50)}/${r0(fila.presencia.p95)}/${r0(fila.presencia.p99)}`.padStart(24)}  ${r0(fila.refresco.p95).padStart(15)}  ${Math.round(pedidos).toString().padStart(9)}  ${fila.mbPorSegundo.toFixed(1).padStart(11)}  ${fila.mbRealPorSegundo.toFixed(1).padStart(16)}  ${Math.round(fila.kbitPorJugador).toString().padStart(18)}  ${(Math.round(cpu)+'% ('+Math.round(cpuSis)+')').padStart(12)}  ${(Math.round(rssMax)+' MB').padStart(7)}  ${String(errores).padStart(7)}  ${(fila.entrar==null?'—':(fila.entrar/1000).toFixed(1)).padStart(12)}  ${fila.aguanta?'aguanta':'NO · '+fallas.join(', ')}`);
   // (que se venzan los puntos de este escalón antes del siguiente: PRESENCIA.vence = 6 s)
   await new Promise(r=>setTimeout(r,7000));
   if(!fila.aguanta&&fila.refresco.p95>4*umbralRefresco(VIA))break;/* (ya muy pasado: los siguientes sólo serían peores) */}
  if(JSONSAL)console.log(JSON.stringify({via:VIA,quietos:QUIETOS,ciudades:CIUDADES,nuevos:NUEVOS,segundos:SEG,escalones:salida},null,1));
  else{const ok=salida.filter(f=>f.aguanta).map(f=>f.jugadores);console.log(`Aguanta hasta ${ok.length?Math.max(...ok):0} jugadores conectados${CIUDADES>1?` repartidos en ${CIUDADES} ciudades`:' en una ciudad'} (umbral: presencia p95 < ${UMBRAL.presencia} ms, refresco p95 < ${umbralRefresco(VIA)} ms, CPU < ${UMBRAL.cpu}%).`);}
  if(errSrv.trim())console.error('el servidor dijo:\n'+errSrv.slice(-1500));
 }finally{ag.destroy();await cerrar();}
}
