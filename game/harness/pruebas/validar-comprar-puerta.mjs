// COMPRAR EN LA PUERTA, MEDIDO (2026-12-06, Miguel: «que la persona se acerque a la puerta del apartamento y salga la opción de comprar» y
// «que sólo dentro del juego se compre carro y casa»).
//  · En node: cada vivienda con puerta (engine/viviendas.js) lleva a una propiedad del listado (engine/propiedades.js) y de vuelta
//    (engine/duenos.js propiedadDeVivienda y viviendaDePropiedad).
//  · En el navegador (con el servidor en :5181), un jugador de prueba que ya tiene su departamento de entrada:
//    junto a la puerta trancada de otro departamento sale su nombre y su precio; E abre la ficha con el precio, sus monedas y cuánto le falta
//    (el botón, apagado sólo si falta);
//    sin su departamento, el mismo es gratis: «Tomarlo gratis» lo hace suyo y la puerta queda abierta (y ya no se ofrece). Al final se devuelve.
// Uso: node harness/pruebas/validar-comprar-puerta.mjs
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {viviendasDe} from '../../src/engine/viviendas.js';
import {propiedadesDe} from '../../src/engine/propiedades.js';
import {propiedadDeVivienda,viviendaDePropiedad} from '../../src/engine/duenos.js';
import {abrirNavegador} from './navegador.mjs';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const R={},U='prueba-puerta',base='http://localhost:5181',post=o=>fetch(base+'/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:'1|3',usuario:U,...o})}).then(r=>r.json()).catch(()=>null);
{const bp=generateBlueprint({seed:1,team:3}),ids=new Set(propiedadesDe(bp).map(p=>p.id)),vs=viviendasDe(bp).filter(v=>v.puertas.length);R.viviendas=vs.length;
 for(const v of vs){const k=propiedadDeVivienda(v.id);if(!k||!ids.has(k))falla('una vivienda con puerta no lleva a una propiedad del listado',{v:v.id,k});else if(viviendaDePropiedad(k)!==v.id)falla('la propiedad no vuelve a su vivienda',{v:v.id,k});}}
const nav=await abrirNavegador({ancho:1100,alto:700});let tomadas=[];
try{const e=await post({accion:'tomar',propiedad:'entrada'});if(e?.ok)tomadas.push(e.propiedad);else falla('no se pudo dar el departamento de entrada al jugador de prueba',e);
 const p=await nav.abrir(`${base}/ciudad?lugar=bogota&usuario=${U}`);
 const a=JSON.parse(await p.evaluar(`(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<240&&!(window.__demo?.cerraduras&&window.__demo.tiempos?.total&&Object.values(window.__demo.duenos||{}).includes('${U}'));i++)await W(1000);
  const d=window.__demo,C=d.cerraduras;if(!C)return '{}';await W(800);
  const ps=C.puertas.filter(p=>p.y!=null&&!C.abiertas.has(p.vivienda)&&/^L\\d+:\\d+$/.test(p.vivienda)&&p.nivel>0&&!Object.keys(d.duenos||{}).includes(p.vivienda.replace(':','-')));let ca=null,q=null;
  for(const x of ps.slice(0,40)){const mx=(x.x0+x.x1)/2,mz=(x.z0+x.z1)/2,nx=-(x.z1-x.z0),nz=(x.x1-x.x0),l=Math.hypot(nx,nz)||1;
   for(const s of [1,-1]){d.player.x=mx+s*nx/l*.6;d.player.z=mz+s*nz/l*.6;d.player.feet=x.y;ca=d.casaParaE();if(ca){q=x;break;}}if(ca)break;}
  if(!ca)return JSON.stringify({sin:true});window.__prueba={k:ca.propiedad,v:q.vivienda};const texto=d.textoCasa(ca.propiedad);d.abrirCasa(ca.propiedad);await W(300);const c=d.casaSel;
  return JSON.stringify({k:ca.propiedad,texto,precio:c.precio,falta:c.falta,saldo:c.saldo,gratis:c.gratis,boton:document.querySelector('.ficha-casa .comprar')?.disabled,ficha:document.querySelector('.ficha-casa')?.innerText.replace(/\\n+/g,' | ')});})()`,{tiempo:300000}));
 R.compra=a;if(!a.k)falla('junto a la puerta trancada de un departamento no se ofrece nada',a);
 else{if(!/\$/.test(a.texto)||!a.precio)falla('junto a la puerta no sale el precio (ya tiene su departamento)',a);if(a.falta!==Math.max(0,a.precio-a.saldo)||a.boton!==(a.falta>0))falla('la ficha no dice bien cuánto falta, o el botón no sigue a la plata',a);/* (con el saldo de inicio —2026-12-06— puede alcanzar) */
  for(const k of tomadas.splice(0))await post({accion:'dejar',propiedad:k});
  const b=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,W=ms=>new Promise(r=>setTimeout(r,ms)),{k,v}=window.__prueba;d.casaSel&&document.querySelector('.ficha-casa button:last-child').click();await d.cargarPintura();await W(300);
   const texto=d.textoCasa(k);d.abrirCasa(k);await W(200);const gratis=d.casaSel.gratis;await d.comprarCasa();await W(300);const ca=d.casaParaE();
   return JSON.stringify({texto,gratis,mia:d.casaSel.mia,abierta:d.cerraduras.abiertas.has(v),seOfrece:!!ca&&ca.propiedad===k,duenos:d.duenos[k]});})()`,{tiempo:60000}));
  R.gratis=b;tomadas.push(a.k);if(!b.gratis||!/gratis/.test(b.texto))falla('sin su departamento, el de la puerta no es gratis',b);if(!b.mia||b.duenos!==U)falla('«Tomarlo gratis» no lo hizo suyo',b);if(!b.abierta||b.seOfrece)falla('la puerta no quedó abierta para su dueño',b);}
 for(const x of ((typeof p.errores==='function'?p.errores():p.errores)||[]).slice(0,3))falla('error en la página',String(x).slice(0,200));}
catch(err){falla('el validador se cortó',String(err?.message||err).slice(0,200));}
finally{for(const k of tomadas)await post({accion:'dejar',propiedad:k});await nav.cerrar();}
console.log(`comprar en la puerta · ${R.viviendas} viviendas con puerta, cada una con su propiedad · junto a una puerta ajena: «${R.compra?.texto||'—'}», con ${R.compra?.saldo??'—'} faltan ${R.compra?.falta??'—'} · sin la suya: «${R.gratis?.texto||'—'}» → ${R.gratis?.mia?'suya y la puerta abierta':'—'}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
