// LOS OTROS JUGADORES, MEDIDO (2026-11-29, Miguel: «del otro tenemos su punto, y sólo se muestra cuando aparece»). Un jugador (A) con el juego
// abierto; otro (B) existe sólo como PUNTO: esta prueba manda su punto al servidor, como lo haría su juego (servidor/pintura.mjs presencia).
// En node, con la base en memoria: el punto de uno le llega al otro y no a sí mismo; el que deja de mandar se va; un nombre con cuenta no manda
// sin su sesión. En el navegador (con el servidor en :5181):
//  · B delante de A, a la vista: A le arma un personaje, en la escena, con su nombre, cerca de su punto;
//  · B camina: el personaje de A lo sigue (queda a menos de CERCA m del punto nuevo);
//  · B detrás de la cámara de A: su personaje sale de la escena y no se anima —la oclusión—, pero sigue en la lista con su punto;
//  · B vuelve adelante: aparece otra vez; B deja de mandar: A lo quita en PRESENCIA.vence segundos; sin errores de la página.
// Uso: node harness/pruebas/validar-presencia.mjs   (con el servidor del juego en :5181)
import {abrir,PRESENCIA} from '../../servidor/pintura.mjs';
import {abrirNavegador} from './navegador.mjs';
export const CERCA=1.5;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
{const B=abrir(':memory:'),C='1|3',a=B.presencia({ciudad:C,usuario:'ana',x:1,y:0,z:2,yaw:.5,anda:1},1000),b=B.presencia({ciudad:C,usuario:'beto',x:5,y:0,z:6,yaw:0},1100);
 if(!a.ok||a.otros.length||b.otros.length!==1||b.otros[0].u!=='ana'||b.otros[0].x!==1||b.hay!==2)falla('el punto de uno no le llega bien al otro',{a,b});
 if(B.presencia({ciudad:'9|3',usuario:'caro',x:0,y:0,z:0},1200).otros.length)falla('los puntos de una ciudad llegaron a otra',{});
 const c=B.presencia({ciudad:C,usuario:'beto',x:5,y:0,z:6},1100+PRESENCIA.vence*1000+500);if(c.otros.length)falla('el que dejó de mandar su punto sigue ahí',{c});
 const k=B.registrar({usuario:'dani',clave:'clavedani'});if(B.presencia({ciudad:C,usuario:'dani',x:0,y:0,z:0}).ok||!B.presencia({ciudad:C,usuario:'dani',token:k.token,x:0,y:0,z:0}).ok)falla('un nombre con cuenta mandó su punto sin su sesión (o no pudo con ella)',{});B.cerrar();}
const nav=await abrirNavegador({ancho:1280,alto:800}),U='vecino-punto',A0={x:147.5,z:90,yaw:2.2},R={};
const manda=(q)=>fetch('http://localhost:5181/api/pintura',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accion:'presencia',ciudad:'1|3',usuario:U,y:0,yaw:0,anda:0,...q})}).then(r=>r.json()).catch(()=>null);
const durante=async(seg,q)=>{const fin=Date.now()+seg*1000;while(Date.now()<fin){await manda(typeof q==='function'?q((fin-Date.now())/1000):q);await new Promise(r=>setTimeout(r,200));}};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-presencia');
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.crowd&&window.__demo.recuadro&&window.__demo.vecinos);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');const d=window.__demo;d.player.x=${A0.x};d.player.z=${A0.z};d.player.feet=0;d.euler.set(0,${A0.yaw},0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await new Promise(r=>setTimeout(r,3000));return 1})()`,{tiempo:300000});
 const ver=()=>p.evaluar(`(()=>{const d=window.__demo,q=d.vecinos.people.find(q=>q.u===${JSON.stringify(U)});if(!q)return JSON.stringify({esta:false,n:d.vecinos.people.length,enviados:d.vecinos.enviados});let r=q.body;while(r.parent)r=r.parent;return JSON.stringify({esta:true,enEscena:r===d.scene,oculto:!!q.char?.oculto,x:+q.x.toFixed(2),z:+q.z.toFixed(2),cartel:q.body.children.some(o=>o.userData?.cartel),enviados:d.vecinos.enviados})})()`).then(JSON.parse);
 const dir={x:-Math.sin(A0.yaw),z:-Math.cos(A0.yaw)},pt=m=>({x:+(A0.x+dir.x*m).toFixed(2),z:+(A0.z+dir.z*m).toFixed(2)});
 const P1=pt(6);await durante(2.5,P1);R.delante=await ver();
 if(!R.delante.esta)falla('el otro jugador no apareció',R.delante);else{if(!R.delante.enEscena||R.delante.oculto)falla('a la vista, su personaje no está en la escena',R.delante);if(!R.delante.cartel)falla('su personaje no lleva su nombre',R.delante);if(Math.hypot(R.delante.x-P1.x,R.delante.z-P1.z)>CERCA)falla('su personaje no está en su punto',{...R.delante,P1});}
 const P2=pt(10);await durante(3,t=>({...pt(10-4*Math.max(0,t-1)/2),anda:1}));R.camina=await ver();if(R.camina.esta&&Math.hypot(R.camina.x-P2.x,R.camina.z-P2.z)>CERCA)falla('su personaje no siguió a su punto',{...R.camina,P2});
 const P3=pt(-30);await durante(3,P3);R.detras=await ver();if(!R.detras.esta)falla('detrás de la cámara, el jugador se perdió de la lista',R.detras);else if(R.detras.enEscena||!R.detras.oculto)falla('detrás de la cámara, su personaje sigue en la escena o animándose',R.detras);
 await durante(3,P1);R.vuelve=await ver();if(!R.vuelve.esta||!R.vuelve.enEscena)falla('al volver a la vista no reapareció',R.vuelve);
 await new Promise(r=>setTimeout(r,(PRESENCIA.vence+2.5)*1000));R.sale=await ver();if(R.sale.esta)falla('el que dejó de mandar su punto sigue dibujado',R.sale);if(!(R.sale.enviados>10))falla('el juego no manda su propio punto',R.sale);
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`presencia · el punto de otro jugador: a la vista, su personaje en la escena con su nombre (a ${R.delante?.esta?Math.hypot(R.delante.x-(A0.x-Math.sin(A0.yaw)*6),R.delante.z-(A0.z-Math.cos(A0.yaw)*6)).toFixed(2):'—'} m de su punto) · camina y lo sigue · detrás de la cámara: fuera de la escena y sin animar · vuelve y reaparece · deja de mandar y se va en ${PRESENCIA.vence} s · el juego mandó su punto ${R.sale?.enviados??'—'} veces`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
