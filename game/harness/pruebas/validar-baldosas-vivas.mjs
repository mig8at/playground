// LAS BALDOSAS CON LO PINTADO DE VERDAD (2026-12-08, Miguel: «sí, conectarlo» —que pintar en el juego pase por las baldosas y sus avisos—).
// Con un servidor de desarrollo propio y datos vacíos (MYCITY_DATOS temporal: no toca la base de :5181):
//  · el servidor hace las baldosas de la ciudad sin que nadie las haya escrito (servidor/pieles.mjs preparar): todas las piezas, vacías;
//  · un jugador con ?baldosas=1 mira una fachada; OTRO guarda una pared de ella con el mismo pedido que hace el juego (POST /api/pintura):
//    el que mira recibe el aviso y la baldosa nueva le llega en menos de VER_MAX s (servidor/presencia-ws.mjs → alPintar);
//  · se ve por las baldosas, no por la pintura de siempre (views/demo/baldosas.js la esconde mientras no se edita);
//  · Y NADA MÁS (2026-12-08, Miguel: «sí, apagarla»): con baldosas, el juego no baja lo pintado de los demás —ningún pedido de paredes
//    (/api/pintura?paredes=) aunque llegue el aviso de la pared—; antes de editar, esa pared sí se trae entera (views/demo/pintar.js enteras);
//  · borrada, sus baldosas quedan vacías y dejan de dibujarse;
//  · LO VIEJO DEL DISCO (2026-12-08, Miguel: «borra las baldosas viejas del disco»): con la espera corta (MYCITY_BALDOSAS_GRACIA), después de
//    pintar y borrar, en el disco queda EXACTAMENTE lo que nombra el índice —ni una baldosa vieja de más, ni una vigente de menos—; y al
//    apagar y prender, el índice guardado está al día (la otra pared adentro) y el disco sigue igual a él;
//  · EL LIENZO LIBRE (2026-12-08; sin el editor 2D desde el 2026-12-10): con la fachada de delante reservada, un rectángulo #12a4ff por el
//    servidor en baldosas WebP del navegador: la pieza pasa a WebP, llega al 3D por aviso; y sin la reserva, el servidor no deja (403);
//  · QUE SOBREVIVA (2026-12-10, Miguel: «que sobreviva»): guardar con paleta encima de lo libre no lo pisa —el servidor salta esas paredes—,
//    y al rehacer la pieza desde cero (servidor apagado, sin índice: lo mismo que otra base del plano) lo libre sigue ahí;
//  · COMPRIMIDO (2026-12-10, Miguel: «gzip»): el índice de baldosas y lo pintado de una pared llegan con gzip si se pide, y pesan menos;
//  · otra pared guardada y el servidor apagado: al volver a prender, sin baldosas.json, las rehace DE LO GUARDADO con esa pared adentro.
// Uso: node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/validar-baldosas-vivas.mjs [--captura=<png>]
import {createServer} from 'vite';
import http from 'node:http';
import net from 'node:net';
import {abrirNavegador} from './navegador.mjs';
import {mkdtempSync,rmSync,writeFileSync,readdirSync} from 'node:fs';import {inflateSync} from 'node:zlib';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';

export const VER_MAX=3;
const A=process.argv.slice(2),CAPTURA=A.find(a=>a.startsWith('--captura='))?.slice(10),RAIZ=join(dirname(fileURLToPath(import.meta.url)),'../..');
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const espera=ms=>new Promise(r=>setTimeout(r,ms)),libre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const DATOS=mkdtempSync(join(tmpdir(),'mycity-datos-'));process.env.MYCITY_DATOS=DATOS;process.env.MYCITY_BALDOSAS_GRACIA='1500';
process.on('exit',()=>{try{rmSync(DATOS,{recursive:true,force:true});}catch{}});/* (también si se corta: no deja la carpeta en /tmp) */
// (el disco contra el índice: lo que sobra —baldosas que nadie nombra— y lo que falta —nombradas que no están—)
// (cuántos píxeles de un color tiene el original de una pieza —lo libre pintado con #12a4ff—)
const azules=async(base,pz)=>{const r=await fetch(`${base}/api/baldosas/original?ciudad=1|3&pieza=${encodeURIComponent(pz)}`);if(!r.ok)return null;const b=inflateSync(Buffer.from(await r.arrayBuffer())),d=b.subarray(8);let n=0;for(let i=0;i<d.length;i+=4)if(d[i]===0x12&&d[i+1]===0xa4&&d[i+2]===0xff&&d[i+3])n++;return n;};
// (los bytes que de verdad viajan —sin descomprimir—, pidiendo gzip o no)
const bajar=(url,gz)=>new Promise((ok,mal)=>{http.get(url,{headers:gz?{'Accept-Encoding':'gzip'}:{}},r=>{let n=0;r.on('data',d=>n+=d.length);r.on('end',()=>ok({n,enc:r.headers['content-encoding']||null}));}).on('error',mal);});
const disco=I=>{const dir=join(DATOS,'pieles','1-3','b'),vivas=new Set();for(const [id,e] of Object.entries(I.piezas||{}))for(const f of I.niveles){const ni=Math.ceil(Math.ceil(e.cols/f)/I.lado);
  String(e.b[f]||'').split(',').forEach((v,idx)=>{if(v)vivas.add(`${id}-${f}-${idx%ni}-${Math.floor(idx/ni)}.${v}${v.includes('.')?'':'.'+(e.ext||I.ext||'png')}`);});}
 const hay=readdirSync(dir).filter(a=>/\.(png|webp)$/.test(a)),h=new Set(hay),sobran=hay.filter(a=>!vivas.has(a)),faltan=[...vivas].filter(a=>!h.has(a));return {hay:hay.length,vivas:vivas.size,sobran:sobran.length,faltan:faltan.length,ej:[...sobran,...faltan].slice(0,2)};};
const levantar=async puerto=>{const s=await createServer({root:RAIZ,configFile:join(RAIZ,'vite.config.js'),logLevel:'error',server:{port:puerto,strictPort:true,host:'127.0.0.1',hmr:false}});await s.listen();return s;};
const A0={x:147.5,z:90,yaw:2.2};let servidor=null,nav=null;const R={};
try{const PUERTO=await libre();servidor=await levantar(PUERTO);const base=`http://127.0.0.1:${PUERTO}`;
 // (1) el índice, hecho por el servidor de lo guardado (nada)
 let t=performance.now();const I0=await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.ok?r.json():null);R.msIndice=Math.round(performance.now()-t);
 if(!I0)falla('el servidor no hizo las baldosas de la ciudad',{});else{R.piezas=Object.keys(I0.piezas).length;R.baseIndice=I0.base;if(!I0.base)falla('el índice no dice de qué base del plano es',{});if(I0.archivos!==0)falla('sin nada guardado, el índice ya trae baldosas',{archivos:I0.archivos});}
 // (2) el que mira
 nav=await abrirNavegador({ancho:1280,alto:800});const p=await nav.abrir(`${base}/ciudad?lugar=bogota&jugadores=3&ciudad=1&usuario=prueba-baldosas&baldosas=1`);
 await p.evaluar(`(async()=>{for(let i=0;i<480&&!(window.__demo&&window.__demo.world&&window.__demo.player);i++)await new Promise(r=>setTimeout(r,250));return 1;})()`,{tiempo:200000});
 await p.evaluar(`(()=>{const st=document.createElement('style');st.textContent='.start{display:none!important}';document.head.appendChild(st);const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);return 1;})()`);
 const listo=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo;for(let i=0;i<80;i++){if(d.baldosas.tIndice!=null&&d.vecinos.conectado)break;await new Promise(r=>setTimeout(r,250));}await new Promise(r=>setTimeout(r,1500));return JSON.stringify({indice:d.baldosas.tIndice!=null,viva:!!d.vecinos.conectado});})()`,{tiempo:40000}));
 // (contar los pedidos de paredes desde acá: la lista de recursos del navegador se llena —250— con los módulos del servidor de desarrollo)
 await p.evaluar(`(()=>{window.__pedidosParedes=[];const f0=window.fetch;window.fetch=(u,...a)=>{if(/[?&]paredes=/.test(String(u)))window.__pedidosParedes.push(String(u));return f0(u,...a);};return 1;})()`);
 if(!listo.indice)falla('el juego no cargó el índice de baldosas',listo);if(!listo.viva)falla('el juego no tiene la conexión permanente abierta',listo);
 // (3) OTRO guarda una pared de la fachada de delante —la pared de afuera más cerca del punto a 15 m delante, de más de 3 m—
 const PARED=`const d=window.__demo,{lienzoDe,vacio,pintar,mascaraDe,aTexto,huellaDePared,claveCiudad}=await import('/src/engine/grafiti.js');
  const api=o=>fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:claveCiudad(1,3),...o})}).then(r=>r.json());
  const guardar=(w,color)=>{const L=lienzoDe(w),g=vacio(L.cols,L.rows),M=mascaraDe(w);for(let f=0;f<L.rows;f++)for(let c=0;c<L.cols;c++)pintar(g,c,f,color,M);return api({cambios:{[w.numero]:{h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(g)}}});};`;
 const px=A0.x-Math.sin(A0.yaw)*15,pz=A0.z-Math.cos(A0.yaw)*15;
 R.pared=JSON.parse(await p.evaluar(`(async()=>{${PARED}
  const ws=d.paredesTodas().filter(w=>w.clase==='exterior'&&typeof w.lote==='number'&&!w.plano&&w.ancho>3).sort((a,b)=>Math.hypot(a.c.x-${px},a.c.z-${pz})-Math.hypot(b.c.x-${px},b.c.z-${pz})),w=ws[0];if(!w)return JSON.stringify({sinPared:true});
  const e0=d.baldosas,a0=e0.avisos,t0=performance.now(),r=await guardar(w,3);return JSON.stringify({numero:w.numero,pieza:'F'+w.lote+'-'+w.codigo,ok:!!r.ok,a0,t0});})()`,{tiempo:30000}));
 if(R.pared.sinPared)falla('no hay una pared de afuera delante',{});
 else{if(!R.pared.ok)falla('la base no guardó la pared',R.pared);
  const ver=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,pz=${JSON.stringify(R.pared.pieza)},t0=performance.now();let aviso=null,ve=null,cuales=[];
   for(let i=0;i<${VER_MAX*20+20};i++){await new Promise(r=>setTimeout(r,50));if(aviso==null&&d.baldosas.avisos>${R.pared.a0})aviso=performance.now()-t0;
    const I=await fetch('/pieles/1-3/baldosas.json').then(r=>r.json()),e=I.piezas[pz];cuales=[];/* (en cualquier detalle: el que toca a esa distancia —con el píxel de 1 cm, a 15 m no es el ×1— —2026-12-10—) */
    if(e)for(const f of I.niveles){const ni=Math.ceil(Math.ceil(e.cols/f)/I.lado);String(e.b[f]).split(',').forEach((v,k)=>{if(v)cuales.push([f,k%ni,Math.floor(k/ni)]);});}
    if(cuales.length&&cuales.some(([f,i,j])=>d.baldosaInfo(pz,f,i,j)?.cargada)){ve=performance.now()-t0;break;}}
   const vis=[];d.scene.traverse(o=>{if(o.userData?.capa==='edificios:grafitis'||o.name==='grafiti-baldosas')vis.push([o.name,o.visible]);});
   return JSON.stringify({aviso,ve,baldosas:cuales.length,visibles:vis.filter(v=>v[0]==='grafiti-baldosas').map(v=>v[1])});})()`,{tiempo:30000}));
  Object.assign(R,{aviso:ver.aviso,ve:ver.ve,baldosasPared:ver.baldosas});
  if(!ver.baldosas)falla('guardar la pared no rehízo baldosas de su fachada',{...R.pared,...ver});
  if(ver.aviso==null)falla('no llegó el aviso de baldosas',ver);
  if(ver.ve==null||ver.ve>VER_MAX*1000)falla('la baldosa nueva no llegó a tiempo al que mira',{ms:ver.ve,max:VER_MAX*1000});
  if(!ver.visibles.includes(true))falla('las baldosas no están a la vista',ver);
  {const ui=`${base}/pieles/1-3/baldosas.json`,up=`${base}/api/pintura?ciudad=${encodeURIComponent('1|3')}&paredes=${R.pared.numero}`,[i0,i1,p0,p1]=[await bajar(ui,false),await bajar(ui,true),await bajar(up,false),await bajar(up,true)];
   R.gzip={indice:[i0.n,i1.n],pared:[p0.n,p1.n]};if(i1.enc!=='gzip'||!(i1.n<i0.n))falla('el índice de baldosas no llega comprimido',R.gzip);if(p0.n>=1024&&(p1.enc!=='gzip'||!(p1.n<p0.n)))falla('lo pintado de una pared no llega comprimido',R.gzip);}
  await espera(1500);const pd=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,n=${JSON.stringify(R.pared.numero)},pedidos=()=>window.__pedidosParedes.length;
   const antes=pedidos(),tenia=d.pintadoTiene(n),r=await d.traerEnteras([n]);return JSON.stringify({antes,tenia,ok:!!r?.ok,entera:d.pintadoTiene(n)&&!d.lejosDe(n),despues:pedidos()});})()`,{tiempo:20000}));
  R.pedidosParedes=pd.antes;R.enteras=pd.despues-pd.antes;
  if(pd.antes)falla('con baldosas, el juego bajó lo pintado de los demás',pd);if(pd.tenia)falla('con baldosas, la pared quedó en la pintura de siempre sin editar',pd);
  if(!pd.ok||!pd.entera||pd.despues-pd.antes<1)falla('antes de editar, la pared no se trae entera (con un pedido)',pd);
  await espera(800);if(CAPTURA)writeFileSync(CAPTURA,Buffer.from(await p.captura(),'base64'));
  // (4a) repintarla de otro color: la versión vieja sigue en el disco durante la espera —alguien la puede estar pidiendo— y después se va
  const rep=JSON.parse(await p.evaluar(`(async()=>{${PARED}const w=d.paredesTodas().find(w=>w.numero===${JSON.stringify(R.pared.numero)});const r=await guardar(w,8);await new Promise(r=>setTimeout(r,1300));return JSON.stringify({ok:!!r.ok});})()`,{tiempo:20000}));
  const D0=disco(await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.json()));await espera(3000);const D0b=disco(await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.json()));R.repintada={durante:D0.sobran,despues:D0b.sobran,vivas:D0b.vivas};
  if(!rep.ok)falla('la base no guardó la pared repintada',rep);if(!(D0.sobran>0))falla('la versión vieja se borró antes de la espera',D0);if(D0b.sobran||D0b.faltan||!D0b.vivas)falla('repintada, pasada la espera, el disco no es igual al índice',D0b);
  // (4) borrarla: sus baldosas quedan vacías
  const borra=JSON.parse(await p.evaluar(`(async()=>{${PARED}const r=await api({cambios:{[${JSON.stringify(R.pared.numero)}]:null}}),pz=${JSON.stringify(R.pared.pieza)},t0=performance.now();let vacia=null;
   for(let i=0;i<${VER_MAX*20+20};i++){await new Promise(r=>setTimeout(r,50));const I=await fetch('/pieles/1-3/baldosas.json').then(r=>r.json()),e=I.piezas[pz];if(String(e.b[1]).split(',').every(v=>!v)){vacia=performance.now()-t0;break;}}
   await new Promise(r=>setTimeout(r,1500));const e=d.baldosas;return JSON.stringify({ok:!!r.ok,vacia,dibujadas:e.dibujadas});})()`,{tiempo:30000}));
  // (y en el 3D ya no se ve —2026-12-08: los murales que proyecta lib/recuadro3d.js la seguían mostrando—: lo que dibuja la pantalla en el centro
  // de esa pared, antes rojo, ya no lo es)
  if(CAPTURA)writeFileSync(CAPTURA.replace(/\.png$/,'-borrada.png'),Buffer.from(await p.captura(),'base64'));
  R.rojoTrasBorrar=JSON.parse(await p.evaluar(`(()=>{const d=window.__demo,w=d.paredesTodas().find(w=>w.numero===${JSON.stringify(R.pared.numero)}),v=new d.THREE.Vector3(w.c.x+w.n[0]*.05,(w.y0||0)+w.alto/2,w.c.z+w.n[1]*.05).project(d.camera),R=d.renderer,c=R.domElement;d.render();
   const gl=R.getContext(),x=Math.round((v.x+1)/2*gl.drawingBufferWidth),y=Math.round((v.y+1)/2*gl.drawingBufferHeight),px=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);return JSON.stringify([...px]);})()`));
  {const [r,g,b]=R.rojoTrasBorrar;if(r>60&&r>2.5*Math.max(g,b))/* (rojo claro: con la sombra de la pared, el rojo salía 103, 2, 11) */falla('borrada, la pared se sigue viendo roja en el 3D',{px:R.rojoTrasBorrar});}
  R.borrada=borra.vacia;if(!borra.ok)falla('la base no borró la pared',borra);if(borra.vacia==null)falla('borrada, las baldosas de su fachada no quedan vacías',borra);
  // (lo viejo del disco: pasada la espera, sólo lo que nombra el índice)
  await espera(3000);const D1=disco(await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.json()));R.disco1=D1;
  if(D1.sobran)falla('pasada la espera, quedan baldosas viejas en el disco',D1);if(D1.faltan)falla('se borró una baldosa vigente',D1);}
 // (4b) EL LIENZO LIBRE —por el servidor: el editor 2D se quitó el 2026-12-10; la obra 3D todavía pinta con la paleta—: con el diseño
 // reservado (pintarTodo), un rectángulo #12a4ff en baldosas WebP del navegador (lib/editorBaldosas.js → POST /api/baldosas/libre)
 if(R.pared?.pieza){const pz=R.pared.pieza;const ab=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,w0=d.paredesTodas().find(w=>w.numero===${JSON.stringify(R.pared.numero)}),ws=d.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote===w0.lote&&w.codigo===w0.codigo&&!w.plano);
   const r=await d.pintarTodo(ws);const diseno=d.editor?.diseno;let res=null,err=null;
   try{const {crearEditorBaldosas}=await import('/src/lib/editorBaldosas.js'),E=crearEditorBaldosas({ciudad:'1|3',calidad:80,ruta:'/api/baldosas/libre',libre:true,extra:()=>({usuario:'prueba-baldosas',diseno})}),M=await E.original(${JSON.stringify(pz)});
    const w=Math.min(400,M.cols),h=Math.min(120,M.rows),x=Math.floor((M.cols-w)/2),y=Math.floor((M.rows-h)/2),b=new Uint8Array(w*h*4);for(let k=0;k<w*h;k++){b[k*4]=0x12;b[k*4+1]=0xa4;b[k*4+2]=0xff;b[k*4+3]=255;}res=await E.pintar(${JSON.stringify(pz)},{x,y,w,h,rgba:b});}catch(e){err=e.message;}
   await d.descartarEditor();return JSON.stringify({ok:!!r?.ok,diseno,res:res&&{ok:res.ok,baldosas:res.c?.length,paredes:res.paredes,formato:res.formato},err});})()`,{tiempo:60000}));
  R.libre={abre:ab.ok};if(!ab.ok||ab.err||!ab.res?.ok)falla('lo libre no se pudo pintar por el servidor',ab);
  else{const I1=await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.json()),e1=I1.piezas[pz],vs=Object.values(e1.b).flatMap(v=>String(v).split(',')).filter(Boolean);
   Object.assign(R.libre,{ext:e1.ext,webp:vs.filter(v=>v.endsWith('.webp')).length,paredes:ab.res.paredes});if(e1.ext!=='webp'||!R.libre.webp)falla('lo libre no llegó a las baldosas en WebP',R.libre);
   // (en el 3D: llega por aviso)
   const sa=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,I=await fetch('/pieles/1-3/baldosas.json').then(r=>r.json()),e=I.piezas[${JSON.stringify(pz)}],T=[];for(const f of I.niveles){const ni=Math.ceil(Math.ceil(e.cols/f)/I.lado);String(e.b[f]).split(',').forEach((v,k)=>{if(v&&v.endsWith('.webp'))T.push([f,k%ni,Math.floor(k/ni)]);});}let ve=null;const t0=performance.now();
    for(let i=0;i<80&&ve==null;i++){if(T.some(([f,i,j])=>d.baldosaInfo(${JSON.stringify(pz)},f,i,j)?.cargada))ve=performance.now()-t0;else await new Promise(r=>setTimeout(r,100));}return JSON.stringify({ve});})()`,{tiempo:20000}));
   R.libre.ve=sa.ve;if(sa.ve==null)falla('lo pintado libre no se ve en el 3D',sa);
   await espera(600);if(CAPTURA)writeFileSync(CAPTURA.replace(/\.png$/,'-libre.png'),Buffer.from(await p.captura(),'base64'));
   // (sin la reserva —ya soltada—, el servidor no deja)
   const sin=await fetch(`${base}/api/baldosas/libre`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ciudad:'1|3',usuario:'prueba-baldosas',diseno:ab.diseno,pieza:pz,x:0,y:0,w:2,h:2,rgba:Buffer.alloc(16,255).toString('base64')})});R.libre.sinReserva=sin.status;
   if(sin.status!==403)falla('sin la reserva, el servidor dejó pintar libre',{status:sin.status,txt:(await sin.text()).slice(0,120)});
   // (guardar con paleta encima de lo libre —el mismo pedido del juego, en todas las paredes de la fachada—: se saltan las libres)
   const az0=await azules(base,pz);R.libre.azules=az0;if(!(az0>0))falla('lo libre no quedó en el original de la pieza',{az0});
   const pal=JSON.parse(await p.evaluar(`(async()=>{${PARED}const w0=d.paredesTodas().find(w=>w.numero===${JSON.stringify(R.pared.numero)}),ws=d.paredesTodas().filter(w=>w.clase==='exterior'&&w.lote===w0.lote&&w.codigo===w0.codigo&&!w.plano);
    const cambios={};const G=await import('/src/engine/grafiti.js');for(const w of ws){const Lz=G.lienzoDe(w),g=G.vacio(Lz.cols,Lz.rows),M=G.mascaraDe(w);for(let f=0;f<Lz.rows;f++)for(let c=0;c<Lz.cols;c++)G.pintar(g,c,f,3,M);cambios[w.numero]={h:G.huellaDePared(w),cols:Lz.cols,rows:Lz.rows,t:G.aTexto(g)};}
    const r=await api({cambios});await new Promise(r=>setTimeout(r,2500));return JSON.stringify({ok:!!r.ok,libres:r.libres||[],paredes:ws.length});})()`,{tiempo:30000}));
   const az1=await azules(base,pz);R.libre.saltadas=pal.libres.length;R.libre.azulesTrasPaleta=az1;
   if(!pal.libres.length)falla('guardar con paleta no saltó las paredes libres',pal);if(az1!==az0)falla('la paleta pisó lo libre',{az0,az1,pal});}}
 // (5) otra pared guardada, el servidor apagado y sin baldosas.json: al prender, las rehace de lo guardado
 const otra=JSON.parse(await p.evaluar(`(async()=>{${PARED}const w=d.paredesTodas().filter(w=>w.clase==='exterior'&&typeof w.lote==='number'&&!w.plano&&w.ancho>3)[5];const r=await guardar(w,6);await new Promise(r=>setTimeout(r,2500));return JSON.stringify({numero:w.numero,pieza:'F'+w.lote+'-'+w.codigo,ok:!!r.ok});})()`,{tiempo:30000}));
 await p.cerrar();await servidor.close();servidor=null;
 // (apagar y prender CON el índice: el guardado está al día y el disco sigue igual a él)
 servidor=await levantar(PUERTO);const I2=await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.ok?r.json():null),e2=I2?.piezas?.[otra.pieza];R.alDia=e2?String(e2.b[1]).split(',').filter(Boolean).length:0;R.disco2=I2?disco(I2):null;
 if(!R.alDia)falla('al prender de nuevo, el índice guardado no tiene lo último que se pintó',{otra});if(R.disco2&&(R.disco2.sobran||R.disco2.faltan))falla('al prender de nuevo, el disco no es igual al índice',R.disco2);
 await servidor.close();servidor=null;rmSync(join(DATOS,'pieles','1-3','baldosas.json'),{force:true});
 servidor=await levantar(PUERTO);t=performance.now();const I1=await fetch(`${base}/pieles/1-3/baldosas.json`).then(r=>r.ok?r.json():null);R.msRehacer=Math.round(performance.now()-t);
 if(R.libre?.azules){const az2=await azules(base,R.pared.pieza);R.libre.azulesRehecha=az2;if(az2!==R.libre.azules)falla('al rehacer la pieza desde cero, lo libre no sobrevivió',{antes:R.libre.azules,despues:az2});}
 const e1=I1?.piezas?.[otra.pieza];R.rehechas=e1?String(e1.b[1]).split(',').filter(Boolean).length:0;
 if(!otra.ok)falla('la base no guardó la otra pared',otra);if(!R.rehechas)falla('al prender de nuevo, las baldosas no salen de lo guardado',{otra,archivos:I1?.archivos});
 if(p.errores.length)falla('errores de la página',{e:[...new Set(p.errores)].slice(0,3)});}
catch(e){falla('la prueba se cayó',{e:String(e?.stack||e).slice(0,400)});}
finally{await nav?.cerrar();await servidor?.close();rmSync(DATOS,{recursive:true,force:true});}
console.log(`baldosas vivas · el servidor hizo el índice de la ciudad (${R.piezas??'—'} piezas, vacías) en ${R.msIndice??'—'} ms · la pared ${R.pared?.numero??'—'} guardada por otro: ${R.baldosasPared??'—'} baldosas de ${R.pared?.pieza??'—'}, aviso a los ${R.aviso!=null?(R.aviso/1000).toFixed(2):'—'} s, en el atlas a los ${R.ve!=null?(R.ve/1000).toFixed(2):'—'} s (máximo ${VER_MAX}) · comprimido: índice ${R.gzip?`${(R.gzip.indice[0]/1024).toFixed(0)} → ${(R.gzip.indice[1]/1024).toFixed(0)} KB, la pared ${R.gzip.pared[0]} → ${R.gzip.pared[1]} B`:'—'} · pedidos de paredes: ${R.pedidosParedes??'—'} (antes de editar, ${R.enteras??'—'} para traerla entera) · borrada, vacías a los ${R.borrada!=null?(R.borrada/1000).toFixed(2):'—'} s · repintada: ${R.repintada?`${R.repintada.durante} viejas durante la espera, ${R.repintada.despues} después (${R.repintada.vivas} vigentes)`:'—'} · lienzo libre: ${R.libre?`la pieza en ${R.libre.ext||'—'} (${R.libre.webp??'—'} baldosas del navegador), en el 3D a los ${R.libre.ve!=null?(R.libre.ve/1000).toFixed(2)+' s':'—'}, sin reserva ${R.libre.sinReserva??'—'}; ${R.libre.azules??'—'} px libres, con paleta encima ${R.libre.azulesTrasPaleta??'—'} (${R.libre.saltadas??'—'} paredes saltadas), rehecha desde cero ${R.libre.azulesRehecha??'—'}`:'—'} · borrada y pasada la espera, en el disco ${R.disco1?`${R.disco1.hay} baldosas, las ${R.disco1.vivas} del índice`:'—'}; al prender con el índice, ${R.alDia??'—'} de la otra pared y ${R.disco2?`${R.disco2.sobran} de más, ${R.disco2.faltan} de menos`:'—'} · al prender sin índice, rehechas de lo guardado en ${R.msRehacer??'—'} ms (${R.rehechas??'—'} baldosas de la otra pared)`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
