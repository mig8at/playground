// LA INMOBILIARIA, MEDIDA (2026-12-06, Miguel: «en cada ciudad… una inmobiliaria: al entrar, un asesor de venta; al hablar con él, sobrevolar la
// ciudad y elegir un edificio o una casa de las afueras; del edificio, qué piso, con los pisos que tienen apartamentos disponibles; el
// apartamento en 3D y la opción de comprar»).
//  · En node (engine/blueprint.js ponerInmobiliaria): en cada ciudad de prueba hay UNA inmobiliaria, en un local de planta baja, con su nombre.
//  · En el navegador (con el servidor en :5181), un jugador de prueba sin vivienda: el asesor está en la inmobiliaria y E lo ofrece de cerca;
//    hablar → «Ver la ciudad desde el aire» → un edificio con apartamentos, señalado con el ratón, dice cuántos hay disponibles → elegirlo
//    lo aísla con sus pisos → un piso lista sus apartamentos → uno se ve solo en 3D, girando en su panel como el carro del concesionario, con su
//    ficha, y las flechas pasan por los otros del piso → «Tomarlo gratis» lo hace suyo; Esc vuelve
//    paso a paso hasta el aire; una casa del monte, elegida desde el aire, se ve sola en su panel (sin flechas) y Volver regresa al aire; «Salir»
//    devuelve la cámara al jugador. Al final se devuelve el apartamento.
// Uso: node harness/pruebas/validar-inmobiliaria.mjs [ciudades=3]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {abrirNavegador} from './navegador.mjs';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const N=+(process.argv[2]||3),R={ciudades:[]},U='prueba-inmo',base='http://localhost:5181';
const post=o=>fetch(base+'/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ciudad:'1|3',usuario:U,...o})}).then(r=>r.json()).catch(()=>null);
for(let s=1;s<=N;s++){const bp=generateBlueprint({seed:s,team:3}),ls=bp.lots.filter(L=>L.giro==='inmobiliaria');R.ciudades.push(`${s}: ${ls.map(L=>L.shopName).join(', ')||'ninguna'}`);
 if(ls.length!==1)falla('la ciudad no tiene exactamente una inmobiliaria',{semilla:s,n:ls.length});
 for(const L of ls){if(!L.shopName)falla('la inmobiliaria no tiene nombre',{semilla:s,lote:L.id});if(!L.levels[0].rooms.some(q=>q.type==='local'&&q.giro==='inmobiliaria'))falla('la inmobiliaria no está en un local de planta baja',{semilla:s,lote:L.id});}}
const nav=await abrirNavegador({ancho:1280,alto:780});let comprada=null;
const W='const W=ms=>new Promise(r=>setTimeout(r,ms));';
try{
 const p=await nav.abrir(`${base}/ciudad?lugar=bogota&usuario=${U}`);
 const a=JSON.parse(await p.evaluar(`(async()=>{${W}for(let i=0;i<240&&!(window.__demo?.tiempos?.total&&window.__demo.INMO_?.asesor);i++)await W(1000);await W(1000);const d=window.__demo,I=d.INMO_,a=I.asesor;if(!a)return '{}';
  const lejos=I.cerca();d.player.x=a.x;d.player.z=a.z+1.4;d.player.feet=a.y;const cerca=I.cerca();I.hablar();await W(200);const hola=document.querySelector('.inmo')?.innerText||'';I.volar();await W(1500);
  const cam0=d.INMO_.vuelo.antes.pos.toArray();return JSON.stringify({nombre:a.nombre,lejos:!!lejos,cerca:!!cerca,hola:/asesor/.test(hola),fase:I.inmo.value?.fase,cam0});})()`,{tiempo:300000}));
 R.asesor=a;if(!a.nombre)falla('no hay asesor en la inmobiliaria',a);else{if(!a.cerca)falla('junto al asesor no se ofrece hablar',a);if(!a.hola)falla('el asesor no saluda',a);if(a.fase!=='volar')falla('«Ver la ciudad desde el aire» no lleva al aire',a);}
 const b=JSON.parse(await p.evaluar(`(async()=>{${W}const d=window.__demo,I=d.INMO_,T=d.THREE,cv=d.renderer.domElement,r=cv.getBoundingClientRect();
  const L=d.plan.lots.find(L=>L.type!=='casa'&&L.floors>=3&&L.levels?.[1]?.rooms.some(q=>q.unit!=null)&&L.giro!=='inmobiliaria');const c=d.MIRA_.cajasDe({tipo:'edificio',lote:L.id})[0];
  I.vuelo.cx=c.x;I.vuelo.cz=c.z;await W(500);const v=new T.Vector3(c.x,c.y+c.h/2-1,c.z).project(d.camera),x=r.left+(v.x+1)/2*r.width,y=r.top+(1-v.y)/2*r.height;
  const m=I.bajoRaton({clientX:x,clientY:y});I.señalar(m);await W(800);const bajo=I.bajo.value;I.elegir(bajo);await W(1800);const I1=I.inmo.value;
  const piso=I1.pisos?.find(p=>p.libres);if(piso)I.verPiso(piso.piso);await W(1200);const I2=I.inmo.value,x0=I2.deptos?.find(x=>!x.dueno);if(x0)I.verDepto(x0);await W(1500);const I3=I.inmo.value;
  return JSON.stringify({lote:L.id,bajo:bajo&&{lote:bajo.lote,puede:bajo.puede,texto:bajo.info?.texto},fase1:I1.fase,pisos:I1.pisos?.length,piso:piso?.piso,deptos:I2.deptos?.length,fase3:I3.fase,ficha:I3.ficha&&{k:I3.ficha.k,gratis:I3.ficha.gratis},depto3d:!!document.querySelector('.vivienda canvas'),piezas:(()=>{const m=x0&&I.modeloDepto(x0);let n=0;m?.group.traverse(o=>{if(o.isMesh||o.isInstancedMesh)n++;});m?.dispose();return n;})(),
   panel:document.querySelector('.vivienda .comprar')?.textContent,flechas:(()=>{const a=I.inmo.value.depto?.id;I.moverDepto(1);const b=I.inmo.value.depto?.id;I.moverDepto(-1);return {a,b,vuelve:I.inmo.value.depto?.id===a};})()});})()`,{tiempo:60000}));
 R.recorrido=b;if(b.bajo?.lote!==b.lote||!b.bajo?.puede||!/disponibles/.test(b.bajo?.texto||''))falla('el edificio señalado desde el aire no dice sus apartamentos disponibles',b);
 if(b.fase1!=='pisos'||!b.pisos)falla('elegir el edificio no muestra sus pisos',b);if(!b.deptos)falla('el piso no lista sus apartamentos',b);
 if(b.fase3!=='depto'||!b.depto3d||!b.ficha||!(b.piezas>2))falla('el apartamento no se ve solo en 3D —su panel, como el del carro— con su ficha',b);if(b.deptos>1&&(b.flechas.a===b.flechas.b||!b.flechas.vuelve))falla('las flechas no pasan por los apartamentos del piso',b.flechas);if(!b.ficha?.gratis||!/gratis/i.test(b.panel||''))falla('sin vivienda, el apartamento no es gratis',b);
 const c=JSON.parse(await p.evaluar(`(async()=>{${W}const d=window.__demo,I=d.INMO_;const r=await I.comprar();await W(400);const mia=I.inmo.value?.ficha?.mia,duenos=d.duenos[I.inmo.value?.ficha?.k];
  const esc=()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));esc();await W(1500);const f1=I.inmo.value?.fase,p1=I.inmo.value?.piso;esc();await W(300);const p2=I.inmo.value?.piso;esc();await W(800);const f3=I.inmo.value?.fase;
  /* (una casa del monte, desde el aire: sola y girando en su panel, como el apartamento; Volver regresa al aire) */
  const ci=(d.plan.isla?.casas||[]).findIndex((c,i)=>c?.spec&&d.viviendas?.houses?.[i]&&!d.duenos['M'+i]);let casa=null;
  if(ci>=0){I.elegir({tipo:'casa',casa:ci,puede:true});await W(1500);const m=I.modeloCasa({tipo:'casa',casa:ci});casa={i:ci,fase:I.inmo.value?.fase,panel:!!document.querySelector('.vivienda canvas'),piezas:m?m.group.children[0]?.children.length||0:0,boton:document.querySelector('.vivienda .comprar')?.textContent||null,flechas:document.querySelectorAll('.vivienda .flecha:not(.v)').length,pisos:document.querySelectorAll('.vivienda .flecha.v').length,niveles:[0,1].map(n=>{const k=I.modeloCasa({tipo:'casa',casa:ci},n),a=k?+k.alto.toFixed(1):0;k?.dispose();return a;})};m?.dispose();
   // (el segundo piso del dúplex —2026-12-06, las flechas de pisos—: un dúplex cualquiera arma su planta de arriba)
   {const PM=d.plan.entero||d.plan,dx=(I.propiedad&&PM.lots.find(L=>L.duplex?.unidades?.length));const u=dx?.duplex.unidades[0],q=u&&I.propiedad('L'+dx.id+'-'+u.n);const t0=performance.now(),k=q?I.modeloDepto(q,1):null;casa.msDepto=Math.round(performance.now()-t0);let n=0;k?.group.traverse(o=>{if(o.isMesh||o.isInstancedMesh)n++;});casa.arriba=n;casa.recorte=k?.recorte?.length||0;k?.dispose();}I.volver();await W(500);casa.vuelve=I.inmo.value?.fase;}
  I.cerrar();await W(300);return JSON.stringify({casa,ok:r?.ok,propiedad:r?.propiedad,mia,duenos,f1,p1,p2,f3,cerrado:!I.inmo.value,edificio:!!d.edificioActual,cam:d.camera.position.toArray(),jugador:[d.player.x,d.player.z]})})()`,{tiempo:60000}));
 R.compra=c;comprada=c.propiedad||null;
 if(!c.casa)falla('no hay una casa del monte libre para probar',{});else if(c.casa.fase!=='casa'||!c.casa.panel||!(c.casa.piezas>0)||c.casa.flechas||c.casa.vuelve!=='volar')falla('la casa no se ve sola en su panel, o Volver no regresa al aire',c.casa);
 // (los pisos: las flechas de arriba y abajo, el primer piso más bajo que el segundo, y el segundo piso del dúplex armado)
 if(c.casa&&(c.casa.pisos!==2||!(c.casa.niveles[0]>0&&c.casa.niveles[0]<c.casa.niveles[1])||!(c.casa.arriba>5)))falla('las flechas de pisos no muestran el primer y el segundo piso',c.casa);
 // (el dúplex en el panel, como en la ciudad —2026-12-06—: el edificio aislado con su caja de recorte)
 if(c.casa&&c.casa.recorte!==6)falla('el dúplex del panel no es el 3D de la ciudad recortado al departamento',c.casa);if(!c.ok||!c.mia||c.duenos!==U)falla('«Tomarlo gratis» no lo hizo suyo',c);
 if(c.f1!=='pisos'||c.p1==null||c.p2!=null||c.f3!=='volar')falla('Esc no vuelve paso a paso (apartamento → piso → pisos → aire)',c);
 if(!c.cerrado||c.edificio||Math.hypot(c.cam[0]-c.jugador[0],c.cam[2]-c.jugador[1])>.6)falla('salir no devuelve la cámara al jugador',{cam:c.cam,jugador:c.jugador});
 for(const x of ((typeof p.errores==='function'?p.errores():p.errores)||[]).slice(0,3))falla('error en la página',String(x).slice(0,200));}
catch(err){falla('el validador se cortó',String(err?.message||err).slice(0,200));}
finally{if(comprada)await post({accion:'dejar',propiedad:comprada});await nav.cerrar();}
console.log(`inmobiliaria · casa del monte ${R.compra?.casa?.i??'—'} en su panel (${R.compra?.casa?.boton||'—'}) · una por ciudad (${R.ciudades.join(' · ')}) · asesor de ${R.asesor?.nombre||'—'} · desde el aire: «${R.recorrido?.bajo?.texto||'—'}» → ${R.recorrido?.pisos??'—'} pisos → ${R.recorrido?.deptos??'—'} apartamentos en el piso ${R.recorrido?.piso??'—'} → ${R.recorrido?.ficha?.k||'—'} en 3D → ${R.compra?.mia?'suyo':'—'}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
