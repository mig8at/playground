// LA GENTE TAPADA NO CUESTA, MEDIDO (2026-11-29, Miguel: «si el personaje no se ve por la oclusión, igualmente tenemos su punto, y sólo se
// muestra cuando aparece»). Con GENTE personas de más en la calle (?gente=N) y la cámara en una calle del centro:
//  · la oclusión esconde gente (al menos OCULTOS_MIN del total) y deja gente a la vista;
//  · el que está escondido NO está en la escena —su cuerpo no cuelga de nada: three no recorre sus huesos— ni se anima (char.oculto); el que
//    se ve, sí está y se anima;
//  · su PUNTO sigue caminando: los escondidos cambian de lugar en SEGUNDOS s;
//  · al girar la cámara media vuelta, los que ahora se ven vuelven a la escena y los que dejan de verse salen: nadie queda a medias;
//  · sin errores de la página. Lo que se ahorra (el recorrido de matrices con y sin ellos) se anota, no se exige: depende de la máquina.
// Uso: node harness/pruebas/validar-gente-oculta.mjs [gente=300]   (con el servidor del juego en :5181)
import {abrirNavegador} from './navegador.mjs';
export const GENTE=300,OCULTOS_MIN=.2,SEGUNDOS=3;
const N=+(process.argv[2]||GENTE),fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const nav=await abrirNavegador({ancho:1280,alto:800});let R={};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&cascaron=1&usuario=prueba-gente-oculta&gente='+N);
 await p.evaluar(`(async()=>{for(let i=0;i<240&&!(window.__demo&&window.__demo.crowd&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));document.querySelector('.start')?.style.setProperty('display','none');return 1})()`,{tiempo:300000});
 R=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,P=d.crowd.people,W=ms=>new Promise(r=>setTimeout(r,ms)),enEscena=o=>{let q=o;while(q.parent)q=q.parent;return q===d.scene;};
  const mira=async yaw=>{d.player.x=147.5;d.player.z=90;d.player.feet=0;d.euler.set(0,yaw,0,'YXZ');d.camera.quaternion.setFromEuler(d.euler);await W(3500);};
  const foto=()=>{let vis=0,oc=0,mal=[];P.forEach((q,i)=>{if(!q.body)return;const v=q.body.visible,e=enEscena(q.body),a=!q.char?.oculto;if(v)vis++;else oc++;if(v!==e||(q.char&&v!==a))mal.push({i,visible:v,enEscena:e,seAnima:a});});return {vis,oc,mal:mal.slice(0,3),nMal:mal.length,set:new Set(P.map((q,i)=>q.body?.visible?i:-1))};};
  await mira(2.2);const A=foto(),antes=P.map(q=>[q.x,q.z]);await W(${SEGUNDOS*1000});const B0=foto();let movidos=0,ocultosAhora=0;P.forEach((q,i)=>{if(q.body&&!q.body.visible){ocultosAhora++;if(Math.hypot(q.x-antes[i][0],q.z-antes[i][1])>.2)movidos++;}});
  const med=(f,n=10)=>{const t=performance.now();for(let i=0;i<n;i++)f();return +((performance.now()-t)/n).toFixed(2);},matrices=med(()=>d.scene.updateMatrixWorld(true));
  await mira(2.2+Math.PI);const C=foto();let entran=0,salen=0;for(const i of C.set)if(i>=0&&!A.set.has(i))entran++;for(const i of A.set)if(i>=0&&!C.set.has(i))salen++;
  let objetos=0;d.scene.traverse(()=>objetos++);
  return JSON.stringify({total:P.length,A:{vis:A.vis,oc:A.oc,nMal:A.nMal,mal:A.mal},C:{vis:C.vis,oc:C.oc,nMal:C.nMal,mal:C.mal},movidos,ocultosAhora,entran,salen,matrices,objetos})})()`,{tiempo:180000}));
 if(R.total<N)falla('no se armó la gente pedida',{total:R.total,N});if(R.A.oc<R.total*OCULTOS_MIN)falla('la oclusión casi no esconde gente',R.A);if(!R.A.vis)falla('no quedó nadie a la vista',R.A);
 if(R.A.nMal||R.C.nMal)falla('alguien quedó a medias: escondido pero en la escena o animándose (o al revés)',{antes:R.A.mal,despues:R.C.mal});
 if(R.ocultosAhora&&R.movidos<R.ocultosAhora*.3)falla('los escondidos dejaron de caminar: su punto no se mueve',{movidos:R.movidos,ocultos:R.ocultosAhora});
 if(!R.entran||!R.salen)falla('al girar media vuelta nadie entró o nadie salió de la escena',{entran:R.entran,salen:R.salen});
 if(p.errores.length)falla('errores de la página',{e:p.errores.slice(0,3)});
}finally{await nav.cerrar();}
console.log(`gente oculta · ${R.total??'—'} personas: ${R.A?.vis??'—'} a la vista y ${R.A?.oc??'—'} escondidas, fuera de la escena y sin animar · en ${SEGUNDOS} s se movieron ${R.movidos??'—'} de ${R.ocultosAhora??'—'} escondidas · media vuelta: entran ${R.entran??'—'}, salen ${R.salen??'—'} · la escena, ${R.objetos??'—'} objetos; recorrer sus matrices, ${R.matrices??'—'} ms`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
