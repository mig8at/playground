// LOS OTROS JUGADORES, MEDIDO (2026-11-29, Miguel: «del otro tenemos su punto, y sólo se muestra cuando aparece»). Un jugador (A) con el juego
// abierto; otro (B) existe sólo como PUNTO: esta prueba manda su punto al servidor, como lo haría su juego (servidor/pintura.mjs presencia).
// En node, con la base en memoria: el punto de uno le llega al otro y no a sí mismo; el que deja de mandar se va; un nombre con cuenta no manda
// sin su sesión; la gente conectada se cuenta por ciudad. En el navegador (con el servidor en :5181):
//  · B delante de A, a la vista: A le arma un personaje, en la escena, con su nombre, cerca de su punto;
//  · B camina: el personaje de A lo sigue (queda a menos de CERCA m del punto nuevo);
//  · B detrás de la cámara de A: su personaje sale de la escena y no se anima —la oclusión—, pero sigue en la lista con su punto;
//  · B vuelve adelante: aparece otra vez; B deja de mandar: A lo quita en PRESENCIA.vence segundos; sin errores de la página;
//  · la multitud (2026-12-05): todos los jugadores van en una sola malla —views/demo/presencia.js—; 200 y 500 delante de la cámara suman a lo
//    sumo MULTITUD.llamadas llamadas de dibujo, ninguna textura y 12 triángulos por jugador (más su sombra); detrás, ninguno.
//  · por WebSocket (2026-12-07, servidor/presencia-ws.mjs; en binario desde el 2026-12-08): en node, con un servidor http propio, cada uno
//    recibe su número; B se mueve y a A le llega en un parcial con su punto nuevo, A quieta no viaja en los parciales, el completo trae a
//    todos, los nombres de los números vuelven; una ciudad mala o un nombre con cuenta sin sesión se cierran con 1008, y el que cierra sale ya de los de A; en el
//    navegador, el juego usa la conexión permanente (no pregunta por HTTP).
// Uso: node harness/pruebas/validar-presencia.mjs   (con el servidor del juego en :5181)
import {abrir,PRESENCIA} from '../../servidor/pintura.mjs';
import {crearVivo,VIVO} from '../../servidor/presencia-ws.mjs';
import {leerPresencia} from '../../src/engine/presencia-bin.js';
import http from 'node:http';
import {abrirNavegador} from './navegador.mjs';
export const CERCA=1.5;
// (la multitud: lo más que pueden sumar 200 o 500 jugadores —la malla y su sombra—, y los triángulos por jugador visible: 12 del cubo y 12 de su
// sombra)
export const MULTITUD={llamadas:2,triangulos:24};
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
{const B=abrir(':memory:'),C='1|3',a=B.presencia({ciudad:C,usuario:'ana',x:1,y:0,z:2,yaw:.5,anda:1},1000),b=B.presencia({ciudad:C,usuario:'beto',x:5,y:0,z:6,yaw:0},1100);
 if(!a.ok||a.otros.length||b.otros.length!==1||b.otros[0].u!=='ana'||b.otros[0].x!==1||b.hay!==2)falla('el punto de uno no le llega bien al otro',{a,b});
 if(B.presencia({ciudad:'9|3',usuario:'caro',x:0,y:0,z:0},1200).otros.length)falla('los puntos de una ciudad llegaron a otra',{});
 const c=B.presencia({ciudad:C,usuario:'beto',x:5,y:0,z:6},1100+PRESENCIA.vence*1000+500);if(c.otros.length)falla('el que dejó de mandar su punto sigue ahí',{c});
 const k=B.registrar({usuario:'dani',clave:'clavedani'});if(B.presencia({ciudad:C,usuario:'dani',x:0,y:0,z:0}).ok||!B.presencia({ciudad:C,usuario:'dani',token:k.token,x:0,y:0,z:0}).ok)falla('un nombre con cuenta mandó su punto sin su sesión (o no pudo con ella)',{});B.cerrar();}
const R={};
// (sólo los cercanos —2026-12-07, el cuello de botella de medir-carga—: el de lejos no llega pero se cuenta en `hay`; con muchos en un mismo
// lugar llegan a lo sumo PRESENCIA.vecinos; lo que va por HTTP —crudo— es JSON y trae las mismas filas)
{const B=abrir(':memory:'),C='1|3',t=2000;B.presencia({ciudad:C,usuario:'ana',x:0,y:0,z:0},t);B.presencia({ciudad:C,usuario:'lejos',x:PRESENCIA.celda*(PRESENCIA.anillos+2),y:0,z:0},t);
 const b=B.presencia({ciudad:C,usuario:'beto',x:5,y:0,z:5},t+10),us=b.otros.map(q=>q.u);R.cerca={llegan:us,hay:b.hay};
 if(!us.includes('ana')||us.includes('lejos')||b.hay!==3)falla('no llegan sólo los cercanos (o hay no cuenta a todos)',{us,hay:b.hay});
 let J=null;try{J=JSON.parse(b.crudo);}catch{}if(!J?.ok||J.hay!==3||JSON.stringify(J.p.map(f=>f[0]).filter(u=>u!=='beto'))!==JSON.stringify(us))falla('lo que va por HTTP no es JSON con las mismas filas',{crudo:String(b.crudo).slice(0,200)});
 for(let i=0;i<PRESENCIA.vecinos+80;i++)B.presencia({ciudad:C,usuario:'mucho'+i,x:i%10,y:0,z:(i/10|0)%10},t+20);const m=B.presencia({ciudad:C,usuario:'mucho0',x:0,y:0,z:0},t+20+PRESENCIA.foto);R.cerca.tope=m.otros.length;
 if(m.otros.length!==PRESENCIA.vecinos)falla(`en un mismo lugar no llegan PRESENCIA.vecinos (${PRESENCIA.vecinos})`,{llegan:m.otros.length,hay:m.hay});B.cerrar();}
// (por WebSocket —2026-12-07; en binario desde el 2026-12-08—: un servidor http con la conexión permanente, y jugadores con el WebSocket de node)
{const B=abrir(':memory:'),V=crearVivo(()=>B),S=http.createServer((q,r)=>{r.statusCode=404;r.end();});S.on('upgrade',(q,so,h)=>{if(!V.atender(q,so,h))so.destroy();});
 await new Promise(r=>S.listen(0,'127.0.0.1',r));const url=`ws://127.0.0.1:${S.address().port}${VIVO.ruta}`,k=B.registrar({usuario:'dani',clave:'clavedani'});
 const conecta=hola=>new Promise(ok=>{const w=new WebSocket(url),j={w,bin:[],txt:[],cierre:null};w.binaryType='arraybuffer';w.onopen=()=>w.send(JSON.stringify(hola));
  w.onmessage=e=>{if(typeof e.data==='string')j.txt.push(JSON.parse(e.data));else j.bin.push(leerPresencia(e.data));};w.onclose=e=>{j.cierre=e.code;};w.onerror=()=>{};setTimeout(()=>ok(j),150);});
 const espera=ms=>new Promise(r=>setTimeout(r,ms)),tic=PRESENCIA.cada*1000;
 try{const a=await conecta({ciudad:'1|3',usuario:'ana',x:0,y:0,z:0,yaw:0,anda:0}),b=await conecta({ciudad:'1|3',usuario:'beto',x:4,y:0,z:4,yaw:1,anda:1});
  const mala=await conecta({ciudad:'mala',usuario:'x'}),sin=await conecta({ciudad:'1|3',usuario:'dani',x:0,y:0,z:0}),con=await conecta({ciudad:'1|3',usuario:'dani',token:k.token,x:0,y:0,z:0});
  const idA=a.txt.find(t=>t.ok)?.id,idB=b.txt.find(t=>t.ok)?.id;
  // (beto se mueve: a ana le llega en un parcial, sin preguntar, con su punto nuevo; quieta, ana no viaja en los parciales)
  a.bin.length=0;b.bin.length=0;b.w.send('[6,0,6.5,1,1]');await espera(tic*1.6);const par=a.bin.filter(m=>!m.completo),fb=par.flatMap(m=>m.filas).find(f=>f.id===idB);
  await espera(tic*PRESENCIA.completoCada);const deA=b.bin.filter(m=>!m.completo).flatMap(m=>m.filas).filter(f=>f.id===idA).length,comp=a.bin.filter(m=>m.completo);
  a.w.send(JSON.stringify({nombres:[idB,idA,999]}));await espera(150);const nom=a.txt.find(t=>t.nombres)?.nombres;
  R.ws={ids:[idA,idB],parciales:par.length,beto:fb,completos:comp.length,hay:comp.at(-1)?.hay,anaEnParciales:deA,nombres:nom,mala:mala.cierre,sin:sin.cierre,con:con.cierre,conectadas:V.cuantas()};
  if(!idA||!idB||idA===idB)falla('por WebSocket, el saludo no da a cada uno su número',R.ws);
  if(!fb||fb.x!==6||fb.z!==6.5||!fb.anda)falla('por WebSocket, el que se mueve no llega en un parcial con su punto nuevo',R.ws);
  if(deA)falla('por WebSocket, la que está quieta viaja en los parciales',R.ws);
  if(!comp.length||!comp.at(-1).filas.some(f=>f.id===idB)||comp.at(-1).hay!==3)falla('por WebSocket, el completo no trae a todos (o hay no los cuenta)',R.ws);
  if(nom?.[idB]!=='beto'||nom?.[idA]!=='ana'||'999' in (nom||{}))falla('por WebSocket, los nombres de los números no vuelven bien',R.ws);
  if(mala.cierre!==1008||sin.cierre!==1008||con.cierre!=null)falla('por WebSocket, una ciudad mala o un nombre con cuenta sin sesión no se cierran (o con sesión sí)',R.ws);
  // (beto cierra: sale del completo siguiente)
  b.w.close();await espera(tic*1.5);a.bin.length=0;await espera(tic*(PRESENCIA.completoCada+1));const ult=a.bin.filter(m=>m.completo).at(-1);R.ws.sale=ult?ult.filas.map(f=>f.id):null;
  if(!ult||ult.filas.some(f=>f.id===idB))falla('por WebSocket, el que cierra no sale de los de A',R.ws);
  a.w.close();con.w.close();}
 catch(e){falla('por WebSocket, la prueba falló',{e:String(e?.stack||e).slice(0,300)});}
 finally{V.cerrar();await new Promise(r=>S.close(r));B.cerrar();}}
// (la gente conectada —2026-12-06, la entrada—: cuántos hay en cada ciudad, sin los que vencieron, y una clave mala no se cuenta)
{const B=abrir(':memory:'),C='1|3',t=5000;for(const [u,c] of [['ana',C],['beto',C],['caro','9|3']])B.presencia({ciudad:c,usuario:u,x:0,y:0,z:0},t);
 const g=B.gente({ciudades:[C,'9|3','7|2','mala']},t+100),v=B.gente({ciudades:[C]},t+PRESENCIA.vence*1000+500);R.gente=g.gente;
 if(!g.ok||g.gente[C]!==2||g.gente['9|3']!==1||g.gente['7|2']!==0||'mala' in g.gente)falla('la gente conectada no se cuenta bien',g);if(v.gente[C]!==0)falla('la gente que se fue sigue contada',v);B.cerrar();}
const nav=await abrirNavegador({ancho:1280,alto:800}),U='vecino-punto',A0={x:147.5,z:90,yaw:2.2};
const manda=(q)=>fetch('http://localhost:5181/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'presencia',ciudad:'1|3',usuario:U,y:0,yaw:0,anda:0,...q})}).then(r=>r.json()).catch(()=>null);
const durante=async(seg,q)=>{const fin=Date.now()+seg*1000;while(Date.now()<fin){await manda(typeof q==='function'?q((fin-Date.now())/1000):q);await new Promise(r=>setTimeout(r,200));}};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-presencia');
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.world&&window.__demo.recuadro&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await new Promise(r=>setTimeout(r,3000));return 1})()`,{tiempo:300000});
 const ver=()=>p.evaluar(`(()=>{const d=window.__demo,q=d.vecinos.people.find(q=>q.u===${JSON.stringify(U)});if(!q)return JSON.stringify({esta:false,n:d.vecinos.people.length,enviados:d.vecinos.enviados});const M=d.vecinos.mesh;let r=M;while(r.parent)r=r.parent;return JSON.stringify({esta:true,enEscena:r===d.scene&&!q.oculto&&q.indice!=null&&q.indice<M.count,oculto:!!q.oculto,x:+q.x.toFixed(2),z:+q.z.toFixed(2),cartel:!!q.cartel?.visible,cubos:M.count,enviados:d.vecinos.enviados})})()`).then(JSON.parse);
 const dir={x:-Math.sin(A0.yaw),z:-Math.cos(A0.yaw)},pt=m=>({x:+(A0.x+dir.x*m).toFixed(2),z:+(A0.z+dir.z*m).toFixed(2)});
 const P1=pt(6);await durante(2.5,P1);R.delante=await ver();
 if(!R.delante.esta)falla('el otro jugador no apareció',R.delante);else{if(!R.delante.enEscena||R.delante.oculto)falla('a la vista, su personaje no está en la escena',R.delante);if(!R.delante.cartel)falla('su personaje no lleva su nombre',R.delante);if(Math.hypot(R.delante.x-P1.x,R.delante.z-P1.z)>CERCA)falla('su personaje no está en su punto',{...R.delante,P1});}
 const P2=pt(10);await durante(3,t=>({...pt(10-4*Math.max(0,t-1)/2),anda:1}));R.camina=await ver();if(R.camina.esta&&Math.hypot(R.camina.x-P2.x,R.camina.z-P2.z)>CERCA)falla('su personaje no siguió a su punto',{...R.camina,P2});
 const P3=pt(-30);await durante(3,P3);R.detras=await ver();if(!R.detras.esta)falla('detrás de la cámara, el jugador se perdió de la lista',R.detras);else if(R.detras.enEscena||!R.detras.oculto)falla('detrás de la cámara, su personaje sigue en la escena o animándose',R.detras);
 await durante(3,P1);R.vuelve=await ver();if(!R.vuelve.esta||!R.vuelve.enEscena)falla('al volver a la vista no reapareció',R.vuelve);
 await new Promise(r=>setTimeout(r,(PRESENCIA.vence+2.5)*1000));R.sale=await ver();R.sale.ws=JSON.parse(await p.evaluar(`JSON.stringify({conectado:window.__demo.vecinos.conectado,porWs:window.__demo.vecinos.porWs})`));if(R.sale.esta)falla('el que dejó de mandar su punto sigue dibujado',R.sale);if(!R.sale.ws.conectado||!(R.sale.ws.porWs>10))falla('el juego no usa la conexión permanente (pregunta por HTTP)',R.sale.ws);if(!(R.sale.enviados>10))falla('el juego no manda su propio punto',R.sale);
 // LA MULTITUD (2026-12-05, el plan de Neon —mejoras-3d/cubo.md—): con la red frenada se inyectan 200 y 500 jugadores delante de la cámara,
 // de 25 a 60 m, y se mide en renderer.info lo que suman contra el cuadro sin nadie: llamadas de dibujo (la malla y su sombra: ≤ MULTITUD.llamadas),
 // triángulos (12 por jugador visible, más su sombra) y texturas (sólo las de los carteles de nombre que se ven: a lo sumo PRESENCIA.carteles). Atrás de la cámara, la malla no dibuja a nadie.
 R.multitud=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,V=d.vecinos,I=d.renderer.info,cuadros=n=>new Promise(r=>{let k=0;const f=()=>++k>=n?r():requestAnimationFrame(f);requestAnimationFrame(f);});
  V.pausa=true;V.recibir([]);await cuadros(20);/* (el juego suma info a mano y la reinicia al final de cada cuadro —views/demo/graficos.js medir—: se toma lo que tenía justo antes, el promedio de 10 cuadros) */const mide=async()=>{const orig=I.reset.bind(I),vals=[];I.reset=()=>{vals.push([I.render.calls,I.render.triangles]);orig();};await cuadros(11);I.reset=orig;const v=vals.slice(-10),pr=k=>Math.round(v.reduce((a,x)=>a+x[k],0)/Math.max(1,v.length));return {llamadas:pr(0),tri:pr(1),tex:I.memory.textures,carteles:V.people.filter(q=>q.cartel?.visible).length};};const base0=await mide();await cuadros(30);const base=await mide(),yaw=${A0.yaw},fx=-Math.sin(yaw),fz=-Math.cos(yaw),out={base,deriva:{llamadas:base.llamadas-base0.llamadas,tex:base.tex-base0.tex}};
  for(const N of [200,500]){const g=[];for(let i=0;i<N;i++){const dist=8+52*((i*0.618)%1),lat=((i*0.383)%1-.5)*5;g.push({u:'multitud-'+i,x:${A0.x}+fx*dist-fz*lat,y:0,z:${A0.z}+fz*dist+fx*lat,yaw:i,anda:i%3?1:0});}
   V.recibir(g);await cuadros(30);const m=await mide(),vis=V.mesh.count;out[N]={...m,visibles:vis,dLlamadas:m.llamadas-base.llamadas,dTri:m.tri-base.tri,dTex:m.tex-base.tex,porJugador:+((m.tri-base.tri)/Math.max(1,vis)).toFixed(1)};}
  {const g=V.people.map(q=>({u:q.u,x:${A0.x}-fx*40,y:0,z:${A0.z}-fz*40,yaw:0}));V.recibir(g);for(const q of V.people){q.x=q.tx;q.z=q.tz;}await cuadros(30);out.detras={cubos:V.mesh.count};}
  V.recibir([]);V.pausa=false;return JSON.stringify(out);})()`,{tiempo:120000}));
 {const M=R.multitud;for(const N of [200,500]){const m=M[N];if(!m)continue;if(m.dLlamadas>MULTITUD.llamadas+m.carteles)falla(`${N} jugadores suman ${m.dLlamadas} llamadas de dibujo (${m.carteles} de carteles)`,m);if(m.dTex>m.carteles)falla(`${N} jugadores suman ${m.dTex} texturas (${m.carteles} carteles)`,m);if(m.visibles&&m.porJugador>MULTITUD.triangulos)falla(`${N} jugadores: ${m.porJugador} triángulos por jugador visible`,m);if(m.visibles<N*.3)falla(`de ${N} jugadores delante, en la calle, sólo se dibujan ${m.visibles}`,m);}
  if(M.detras?.cubos)falla('con la multitud detrás de la cámara la malla sigue dibujando cubos',M.detras);}
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`multitud · ${[200,500].map(N=>{const m=R.multitud?.[N];return m?`${N} jugadores: ${m.visibles} a la vista, +${m.dLlamadas} llamadas de dibujo, +${m.dTri} triángulos (${m.porJugador} por jugador), +${m.dTex} texturas, ${m.carteles} carteles`:N+': —';}).join(' · ')} · detrás de la cámara ${R.multitud?.detras?.cubos??'—'} cubos`);
console.log(`presencia · la gente conectada por ciudad: ${JSON.stringify(R.gente)} · cercanos: llegan ${JSON.stringify(R.cerca?.llegan)} de ${R.cerca?.hay}, en un mismo lugar ${R.cerca?.tope} · el punto de otro jugador: a la vista, su personaje en la escena con su nombre (a ${R.delante?.esta?Math.hypot(R.delante.x-(A0.x-Math.sin(A0.yaw)*6),R.delante.z-(A0.z-Math.cos(A0.yaw)*6)).toFixed(2):'—'} m de su punto) · camina y lo sigue · detrás de la cámara: fuera de la escena y sin animar · vuelve y reaparece · deja de mandar y se va en ${PRESENCIA.vence} s · el juego mandó su punto ${R.sale?.enviados??'—'} veces (${R.sale?.ws?.porWs??'—'} por WebSocket) · por WebSocket en node: ${R.ws?.parciales??'—'} parciales y ${R.ws?.completos??'—'} completos, la quieta en parciales ${R.ws?.anaEnParciales??'—'} veces, la ciudad mala ${R.ws?.mala??'—'}, sin sesión ${R.ws?.sin??'—'}, el que cierra sale: ${R.ws?.sale?(!R.ws.sale.includes('beto')?'sí':'no'):'—'}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
