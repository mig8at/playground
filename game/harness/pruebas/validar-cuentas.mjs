// LAS CUENTAS, MEDIDAS (2026-11-29: que nadie se haga pasar por otro; servidor/pintura.mjs «las cuentas»).
// En node, con la base en memoria:
//  · registrar crea la cuenta y abre una sesión; el mismo nombre no se registra dos veces; la clave corta se niega; la clave no queda escrita;
//  · entrar: con la clave, sí; con otra, no —y un nombre que no existe contesta lo mismo—; tras CUENTA.intentos fallidos se espera;
//  · un nombre CON cuenta no actúa sin su sesión (crear, votar, tomar, dejar, divisiones) ni con la sesión de otro; con la suya, sí;
//  · un nombre SIN cuenta sigue como siempre; los murales no entregan los borradores de un nombre con cuenta a quien no trae su sesión;
//  · salir cierra la sesión; cerrar la cuenta deja el nombre libre.
// En el navegador (con el servidor en :5181): el panel de la cuenta está; registrar desde la página deja la sesión, y un pedido sin ella con ese
// nombre se rechaza. Deja la base como estaba. Uso: node harness/pruebas/validar-cuentas.mjs [--sin-navegador]
import {abrir,CUENTA} from '../../servidor/pintura.mjs';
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
let nav='sin navegador';
if(!process.argv.includes('--sin-navegador')){const {abrirNavegador}=await import('./navegador.mjs'),N=await abrirNavegador({ancho:1100,alto:700}),U='cuenta-prueba-'+Date.now().toString(36);
 try{const p=await N.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-cuentas');
  await p.evaluar(`(async()=>{for(let i=0;i<150&&!(window.__demo&&window.__demo.vigia&&window.__demo.vigia.marca!=null);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:200000});
  const R=JSON.parse(await p.evaluar(`(async()=>{const L=await import('/src/lib/pinturaGuardada.js'),antes=localStorage.getItem('fuga.sesion'),nombre=localStorage.getItem('fuga.usuario'),U=${JSON.stringify(U)};
   const panel=!!document.querySelector('.cuenta .ficha'),reg=await L.cuenta('registrar',U,'clave-de-prueba'),ses=L.sesionGuardada();
   const post=(o,h={})=>fetch('/api/pintura',{method:'POST',headers:{'content-type':'application/json',...h},body:JSON.stringify(o)}).then(r=>r.json().then(j=>({c:r.status,...j})));
   const sinS=await post({accion:'votar',ciudad:'1|3',usuario:U,diseno:1,valor:1}),conS=await L.accionMural(1,3,U,{accion:'votar',diseno:999999,valor:1}),m=await L.leerMurales(1,3,U);
   const cierre=await post({accion:'cerrarCuenta',usuario:U},{'x-sesion':ses?.token||''});if(antes)localStorage.setItem('fuga.sesion',antes);else localStorage.removeItem('fuga.sesion');if(nombre)localStorage.setItem('fuga.usuario',nombre);
   return JSON.stringify({panel,reg:reg.ok,ses:!!ses&&ses.usuario===U,sinS:sinS.razon,conS:conS.razon,cuenta:m.cuenta,cierre:cierre.ok})})()`,{tiempo:60000}));
  if(!R.panel)falla('el panel de la cuenta no está en la página',R);if(!R.reg||!R.ses)falla('registrar desde la página no dejó la sesión',R);if(R.sinS!=='Ese nombre tiene cuenta: entra con su clave.')falla('un pedido sin sesión con un nombre protegido pasó',R);
  if(R.conS==='Ese nombre tiene cuenta: entra con su clave.'||!R.cuenta?.sesion)falla('con la sesión guardada, el juego no actúa como ese nombre',R);if(!R.cierre)falla('no se pudo cerrar la cuenta de prueba',R);
  if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});nav='en el navegador: panel, registro con sesión, rechazo sin ella';}finally{await N.cerrar();}}
console.log(`cuentas · registrar, entrar y salir; ${CUENTA.intentos} intentos fallidos → ${CUENTA.esperaMin} min de espera; clave de ${CUENTA.claveMin} o más · un nombre con cuenta no actúa sin su sesión (5 acciones) ni con la de otro · sin cuenta, como siempre · ${nav}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(x=>'        '+JSON.stringify(x).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
