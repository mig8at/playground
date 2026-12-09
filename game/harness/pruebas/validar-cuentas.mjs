// LAS CUENTAS, MEDIDAS (2026-11-29: que nadie se haga pasar por otro; servidor/pintura.mjs «las cuentas»).
// En node, con la base en memoria:
//  · registrar crea la cuenta y abre una sesión; el mismo nombre no se registra dos veces; la clave corta se niega; la clave no queda escrita;
//  · entrar: con la clave, sí; con otra, no —y un nombre que no existe contesta lo mismo—; tras CUENTA.intentos fallidos se espera;
//  · un nombre CON cuenta no actúa sin su sesión (crear, votar, tomar, dejar, divisiones) ni con la sesión de otro; con la suya, sí;
//  · un nombre SIN cuenta sigue como siempre; los murales no entregan los borradores de un nombre con cuenta a quien no trae su sesión;
//  · salir cierra la sesión; cerrar la cuenta deja el nombre libre.
// En el navegador (con el servidor en :5181): el panel de la cuenta está; registrar desde la página deja la sesión, y un pedido sin ella con ese
// nombre se rechaza. Deja la base como estaba. Uso: node harness/pruebas/validar-cuentas.mjs [--sin-navegador]
import {abrir,CUENTA,googleSimulado} from '../../servidor/pintura.mjs';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const B=abrir(':memory:'),t=m=>new Date(Date.UTC(2026,10,29,12,m)).toISOString(),C='1|3';
const r=B.registrar({usuario:'ana',clave:'secreta1'},t(0));if(!r.ok||!/^[0-9a-f]{48}$/.test(r.token||''))falla('registrar no abrió una sesión',{r});
if(B.registrar({usuario:'ana',clave:'otraclave'},t(1)).ok)falla('el mismo nombre se registró dos veces',{});
if(B.registrar({usuario:'beto',clave:'x'.repeat(CUENTA.claveMin-1)},t(1)).ok)falla('se aceptó una clave corta',{});if(B.registrar({usuario:'a b',clave:'secreta1'},t(1)).ok)falla('se aceptó un nombre inválido',{});
const no1=B.entrar({usuario:'ana',clave:'mala'},t(2)),no2=B.entrar({usuario:'nadie',clave:'mala'},t(2));if(no1.ok||no2.ok||no1.razon!==no2.razon)falla('entrar distingue un nombre que no existe de una clave mala',{no1,no2});
const e=B.entrar({usuario:'ana',clave:'secreta1'},t(3));if(!e.ok||e.token===r.token)falla('entrar con la clave no abrió otra sesión',{e});
const rb=B.registrar({usuario:'beto',clave:'clavebeto'},t(3));
const sin=o=>o.razon==='Ese nombre tiene cuenta: entra con su clave.';
for(const [n,f] of Object.entries({crear:k=>B.crear({ciudad:C,usuario:'ana',paredes:['0010100001'],...k}),votar:k=>B.votar({ciudad:C,usuario:'ana',diseno:1,valor:1,...k}),tomar:k=>B.tomar({ciudad:C,usuario:'ana',propiedad:'entrada',...k}),dejar:k=>B.dejar({ciudad:C,usuario:'ana',propiedad:'L1-1',...k}),divisiones:k=>B.divisiones({ciudad:C,usuario:'ana',lote:1,nivel:0,unidad:1,lista:[],...k})})){
 if(!sin(f({})))falla('un nombre con cuenta actuó sin su sesión',{accion:n});if(!sin(f({token:rb.token})))falla('un nombre con cuenta actuó con la sesión de otro',{accion:n});if(sin(f({token:e.token})))falla('con su sesión, el pedido se negó por la cuenta',{accion:n});}
if(sin(B.votar({ciudad:C,usuario:'caro',diseno:1,valor:1})))falla('un nombre sin cuenta dejó de poder actuar',{});
{const a=B.murales(C,'ana').cuenta,b=B.murales(C,'ana',undefined,e.token).cuenta,c=B.murales(C,'caro').cuenta;if(!a.protegido||a.sesion||!b.sesion||c.protegido)falla('los murales no dicen bien el estado de la cuenta',{a,b,c});}
{let z;for(let i=0;i<CUENTA.intentos;i++)z=B.entrar({usuario:'ana',clave:'mala'},t(4));const bl=B.entrar({usuario:'ana',clave:'secreta1'},t(5));if(bl.ok||!bl.espera)falla('tras muchos intentos fallidos se pudo entrar sin esperar',{bl});
 if(!B.entrar({usuario:'ana',clave:'secreta1'},t(5+2*CUENTA.esperaMin)).ok)falla('después de la espera no se pudo entrar',{});}
B.salir({token:e.token});if(!sin(B.votar({ciudad:C,usuario:'ana',token:e.token,diseno:1,valor:1})))falla('una sesión cerrada sigue valiendo',{});
if(B.cerrarCuenta({usuario:'ana',token:rb.token}).ok)falla('otro pudo cerrar la cuenta',{});if(!B.cerrarCuenta({usuario:'ana',token:r.token}).ok||B.tieneCuenta('ana'))falla('no se pudo cerrar la cuenta propia',{});
B.cerrar();
// ENTRAR CON GOOGLE (2026-11-29): comprobantes firmados acá, con una llave propia que el servidor toma por la de Google (google.llaves)
let google='';{const {generateKeyPairSync,createSign}=await import('node:crypto'),par=generateKeyPairSync('rsa',{modulusLength:2048}),otro=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...par.publicKey.export({format:'jwk'}),kid:'k1',alg:'RS256',use:'sig'};
 const u64=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url'),AHORA=Date.UTC(2026,10,29,12)/1000,ID='cliente-de-prueba.apps.googleusercontent.com';
 const jwt=(c,{llave=par.privateKey,kid='k1',alg='RS256'}={})=>{const a=u64({alg,kid,typ:'JWT'})+'.'+u64({iss:'https://accounts.google.com',aud:ID,sub:'1001',given_name:'Ana María',exp:AHORA+3600,iat:AHORA,...c});return a+'.'+createSign('RSA-SHA256').update(a).sign(llave).toString('base64url');};
 const G=abrir(':memory:',{google:{clientId:ID,llaves:async()=>[jwk]}}),cu=new Date(AHORA*1000).toISOString(),ent=(c,o,extra={})=>G.google({credential:jwt(c,o),...extra},cu);
 const g1=await ent({});if(!g1.ok||!g1.nueva||g1.usuario!=='AnaMaría'||!/^[0-9a-f]{48}$/.test(g1.token||''))falla('entrar con Google no creó el jugador con su nombre y su sesión',{g1});
 const g2=await ent({});if(!g2.ok||g2.nueva||g2.usuario!==g1.usuario)falla('la misma cuenta de Google no volvió al mismo jugador',{g2});
 const g3=await ent({sub:'1002'});if(!g3.ok||g3.usuario===g1.usuario)falla('dos cuentas de Google con el mismo nombre quedaron como un solo jugador',{g3});
 if(!sin(G.votar({ciudad:C,usuario:g1.usuario,diseno:1,valor:1}))||sin(G.votar({ciudad:C,usuario:g1.usuario,token:g1.token,diseno:1,valor:1})))falla('el nombre que entró con Google no quedó protegido por su sesión',{});
 if(G.entrar({usuario:g1.usuario,clave:''},cu).ok||G.entrar({usuario:g1.usuario,clave:'cualquiera'},cu).ok)falla('se entró con clave a un nombre de Google',{});
 // (el nombre que ya usaba en este navegador, si no era de nadie con cuenta: lo conserva; uno con cuenta o de prueba, no)
 const g4=await ent({sub:'1003',given_name:'Beto'},{}, {nombre:'miguel'});if(g4.usuario!=='miguel')falla('no conservó el nombre que ya usaba',{g4});
 const g5=await ent({sub:'1004',given_name:'Caro'},{}, {nombre:'miguel'});if(g5.usuario==='miguel')falla('se quedó con un nombre que ya tenía cuenta',{g5});
 const g6=await ent({sub:'1005',given_name:'Dani'},{}, {nombre:'prueba-x'});if(g6.usuario!=='Dani')falla('se quedó con un nombre de prueba',{g6});
 for(const [n,c,o] of [['otra aplicación',{aud:'otra.apps.googleusercontent.com'},{}],['vencido',{exp:AHORA-3600},{}],['otro emisor',{iss:'https://evil.example'},{}],['otra llave',{},{llave:otro.privateKey}],['llave desconocida',{},{kid:'k9'}],['sin sub',{sub:''},{}]]){const r=await ent(c,o);if(r.ok)falla('se aceptó un comprobante inválido',{caso:n});}
 {const bueno=jwt({}),p=bueno.split('.'),falso=p[0]+'.'+u64({iss:'https://accounts.google.com',aud:ID,sub:'9999',exp:AHORA+3600})+'.'+p[2];if((await G.google({credential:falso},cu)).ok)falla('se aceptó un comprobante con el contenido cambiado',{});
  if((await G.google({credential:'no.es.jwt'},cu)).ok||(await G.google({credential:jwt({}, {alg:'none'})},cu)).ok)falla('se aceptó un comprobante mal formado o sin algoritmo',{});}
 if((await abrir(':memory:').google({credential:jwt({})},cu)).ok)falla('sin ID de cliente configurado se pudo entrar con Google',{});
 if(G.configuracion().google?.clientId!==ID)falla('la configuración no entrega el ID de cliente',{});G.cerrar();
 // (GOOGLE SIMULADO: el servidor hace de Google; la misma cuenta inventada vuelve al mismo jugador; con un ID real no se emiten; la llave es de ESE servidor)
 {const sim=googleSimulado(),H=abrir(':memory:',{google:sim}),c1=H.googleSimulado({cuenta:'Ana@gmail.com'}),s1=await H.google({credential:c1.credential,nombre:'miguel'}),s2=await H.google({credential:H.googleSimulado({cuenta:'ana@gmail.com'}).credential}),s3=await H.google({credential:H.googleSimulado({cuenta:'beto'}).credential,nombre:'miguel'});
  if(!c1.ok||!s1.ok||s1.usuario!=='miguel'||!s1.nueva)falla('la cuenta simulada no entró conservando el nombre que usaba',{c1:c1.ok,s1});if(s2.usuario!==s1.usuario||s2.nueva)falla('la misma cuenta simulada no volvió al mismo jugador',{s2});if(!s3.ok||s3.usuario===s1.usuario)falla('otra cuenta simulada quedó como el mismo jugador',{s3});
  if(H.googleSimulado({cuenta:'a b'}).ok||H.googleSimulado({cuenta:''}).ok)falla('se emitió un comprobante para una cuenta simulada inválida',{});if(G.googleSimulado({cuenta:'ana'}).ok)falla('un servidor con ID de cliente real emitió un comprobante simulado',{});
  if((await H.google({credential:googleSimulado().emitir('ana@gmail.com').credential})).ok)falla('se aceptó un comprobante simulado de otro servidor',{});if(!H.configuracion().google?.simulado)falla('la configuración no dice que Google es simulado',{});H.cerrar();}google=' · con Google: mismo jugador para la misma cuenta, 8 comprobantes inválidos rechazados; simulado para local';}
let nav='sin navegador';
if(!process.argv.includes('--sin-navegador')){const {abrirNavegador}=await import('./navegador.mjs'),N=await abrirNavegador({ancho:1100,alto:700}),U='cuenta-prueba-'+Date.now().toString(36);
 try{const p=await N.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-cuentas');
  await p.evaluar(`(async()=>{for(let i=0;i<150&&!(window.__demo&&window.__demo.vigia&&window.__demo.vigia.marca!=null);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:200000});
  const R=JSON.parse(await p.evaluar(`(async()=>{const L=await import('/src/lib/pinturaGuardada.js'),antes=localStorage.getItem('fuga.sesion'),nombre=localStorage.getItem('fuga.usuario'),U=${JSON.stringify(U)};
   const panel=!!document.querySelector('.cuenta .ficha'),reg=await L.cuenta('registrar',U,'clave-de-prueba'),ses=L.sesionGuardada();
   const post=(o,h={})=>fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json',...h},body:JSON.stringify(o)}).then(r=>r.json().then(j=>({c:r.status,...j})));
   const sinS=await post({accion:'votar',ciudad:'1|3',usuario:U,diseno:1,valor:1}),conS=await L.accionMural(1,3,U,{accion:'votar',diseno:999999,valor:1}),m=await L.leerMurales(1,3,U);
   const cierre=await post({accion:'cerrarCuenta',usuario:U},{'x-sesion':ses?.token||''});
   /* (la cuenta de Google simulada, por el camino del juego) */const cfg=await L.leerConfig();let sim=null;if(cfg.google?.simulado){localStorage.setItem('fuga.usuario','prueba-nadie');const a=await L.cuentaGoogleSimulada(U+'@gmail.com'),sa=L.sesionGuardada(),b=await L.cuentaGoogleSimulada(U+'@gmail.com');
    const cz=a.ok?await post({accion:'cerrarCuenta',usuario:a.usuario},{'x-sesion':L.sesionGuardada()?.token||''}):null;sim={a:a.ok,nueva:a.nueva,ses:!!sa&&sa.usuario===a.usuario,mismo:b.usuario===a.usuario&&b.nueva===false,cierre:cz?.ok};}if(antes)localStorage.setItem('fuga.sesion',antes);else localStorage.removeItem('fuga.sesion');if(nombre)localStorage.setItem('fuga.usuario',nombre);
   return JSON.stringify({sim,panel,reg:reg.ok,ses:!!ses&&ses.usuario===U,sinS:sinS.razon,conS:conS.razon,cuenta:m.cuenta,cierre:cierre.ok})})()`,{tiempo:60000}));
  if(!R.panel)falla('el panel de la cuenta no está en la página',R);if(!R.reg||!R.ses)falla('registrar desde la página no dejó la sesión',R);if(R.sinS!=='Ese nombre tiene cuenta: entra con su clave.')falla('un pedido sin sesión con un nombre protegido pasó',R);
  if(R.conS==='Ese nombre tiene cuenta: entra con su clave.'||!R.cuenta?.sesion)falla('con la sesión guardada, el juego no actúa como ese nombre',R);if(!R.cierre)falla('no se pudo cerrar la cuenta de prueba',R);
  if(R.sim&&(!R.sim.a||!R.sim.nueva||!R.sim.ses||!R.sim.mismo||!R.sim.cierre))falla('la cuenta de Google simulada no funcionó desde la página',R.sim);
  if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});nav='en el navegador: panel, registro con sesión, rechazo sin ella'+(R.sim?', cuenta de Google simulada':'');}finally{await N.cerrar();}}
console.log(`cuentas · registrar, entrar y salir; ${CUENTA.intentos} intentos fallidos → ${CUENTA.esperaMin} min de espera; clave de ${CUENTA.claveMin} o más · un nombre con cuenta no actúa sin su sesión (5 acciones) ni con la de otro · sin cuenta, como siempre${google} · ${nav}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(x=>'        '+JSON.stringify(x).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
