// LAS CAPAS DE LA CIUDAD, MEDIDAS (2026-11-26, Miguel: «poder desarmar la ciudad de forma fácil… que no pasen estas cosas, que uno quiere
// aislar unas cosas y quedan objetos flotando»): el juego en el navegador sin ventana (pruebas/navegador.mjs), y:
//  · SIN CAPA: ninguna malla de la escena sin capa (lib/capas3d.js). Es falla: es lo que queda flotando al quitar lo demás.
//  · QUITAR: cada capa principal, quitada, no deja ninguna malla suya visible después de unos cuadros (otros sistemas prenden y apagan los
//    mismos grupos), y puesta de nuevo vuelve con las mismas.
//  · FLOTANDO: con «edificios» quitada, nada visible queda en el aire (a más de 40 cm del suelo) adentro de la planta de un edificio
//    —mirado instancia por instancia en las mallas instanciadas—.
//  · PISOS: con ?pisos=1, nada visible de un edificio queda más arriba de su primer piso (más el techo y lo de la azotea).
// Uso: node harness/pruebas/validar-capas.mjs [ciudad=1] [url=http://localhost:5181]
import {abrirNavegador} from './navegador.mjs';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';import {dirname,join} from 'node:path';
const aqui=dirname(fileURLToPath(import.meta.url));
// (el servidor: el que se diga, el de desarrollo si está andando, o uno propio en 5198 —que se apaga al final—, como validar-3d)
const anda=async u=>{try{return (await fetch(u,{signal:AbortSignal.timeout(1500)})).ok;}catch{return false;}};
let URL0=process.argv[3]||'',propio=null;if(!URL0)URL0=await anda('http://localhost:5181/')?'http://localhost:5181':'';
if(!URL0){propio=spawn(process.execPath,[join(aqui,'../../node_modules/vite/bin/vite.js'),'--port','5198','--strictPort'],{cwd:join(aqui,'../..'),stdio:'ignore'});URL0='http://localhost:5198';for(let k=0;k<100&&!(await anda(URL0+'/'));k++)await new Promise(r=>setTimeout(r,200));}
const CIUDAD=+(process.argv[2]||1);
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<5)f.ej.push(ej);};
const espera=`(async()=>{for(let i=0;i<90&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,3000));return !!window.__demo})()`;
// (lo que hay visible adentro de la planta de un edificio, en el aire: por malla o por instancia)
const flotantes=`((alto)=>{const d=window.__demo,M=new d.THREE.Matrix4(),P=new d.THREE.Vector3(),out=[];const lotes=d.plan.lots.filter(L=>L.parts?.length&&L.floors);
 const dentro=(x,z)=>{for(const L of lotes)for(const p of L.parts)if(x>p.x+.5&&x<p.x+p.w-.5&&z>p.y+.5&&z<p.y+p.h-.5)return L;return null;};
 const vis=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
 const capa=o=>{for(let p=o;p;p=p.parent)if(p.userData?.capa)return p.userData.capa;return 'sin capa';};
 d.scene.traverse(o=>{if(!(o.isMesh||o.isLine)||o.isBatchedMesh||!vis(o))return;const c=capa(o);if(/^(cielo|jugador|depuracion|naturaleza|trafico|gente|animales)/.test(c))return;
  const mira=(x,y,z)=>{const L=dentro(x,z);if(!L)return;const base=Math.max(d.world.lots?.get?.(L.id)?.raise??0,d.world.groundAt?.(x,z)??0,d.island?.ground?.(x,z)??0);/* (el suelo del lote: en la ladera arranca más arriba) */const tope=alto==null?base+.4:base+(/azoteas|publicos/.test(c)?alto+2.5:alto);/* (con un piso: la estructura hasta el techo y su pretil; lo de la azotea —tanques, el letrero del público— encima) */if(y>tope)out.push({capa:c,nombre:o.name||o.type,x:+x.toFixed(1),y:+y.toFixed(1),z:+z.toFixed(1),lote:L.id});};
  if(o.isInstancedMesh){for(let i=0;i<o.count;i++){o.getMatrixAt(i,M);M.premultiply(o.matrixWorld);P.setFromMatrixPosition(M);if(P.x===0&&P.y===0&&P.z===0)continue;mira(P.x,P.y,P.z);}}
  // (una malla suelta: si es chica, su centro; si es grande —muchas cosas juntas en una malla, como una hoja de placas—, sus vértices, de a
  // muestras; cada malla se reporta una vez)
  else{o.geometry.computeBoundingBox?.();const b=o.geometry.boundingBox;if(!b)return;const tam=b.getSize(new d.THREE.Vector3());
   if(Math.max(tam.x,tam.y,tam.z)<6){const c3=b.getCenter(new d.THREE.Vector3()).applyMatrix4(o.matrixWorld);mira(c3.x,c3.y,c3.z);return;}
   const pos=o.geometry.attributes.position,paso=Math.max(1,Math.floor(pos.count/3000)),n0=out.length;for(let i=0;i<pos.count&&out.length===n0;i+=paso){P.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);mira(P.x,P.y,P.z);}}});
 return out;})`;
const nav=await abrirNavegador({ancho:900,alto:600});
const med={sinCapa:0,capas:0,quitadasMal:0,vuelvenMal:0,flotando:0,arribaDelPiso:0};
try{
 // (1) la ciudad entera
 let p=await nav.abrir(`${URL0}/ciudad?lugar=bogota&jugadores=3&ciudad=${CIUDAD}`);
 if(!await p.evaluar(espera,{tiempo:120000}))throw Error('el juego no arrancó');
 const inv=JSON.parse(await p.evaluar(`JSON.stringify(window.__demo.capasCiudad.inventario())`));
 for(const e of inv)if(e.capa==='sin capa'){med.sinCapa=e.mallas;falla('mallas sin capa',{mallas:e.mallas});}
 const principales=[...new Set(inv.map(e=>e.capa.split(':')[0]))].filter(c=>c!=='sin capa'&&c!=='jugador'&&c!=='depuracion');med.capas=principales.length;
 for(const c of principales){const r=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,C=d.capasCiudad;const cuenta=()=>C.inventario().filter(e=>e.capa===${JSON.stringify(c)}||e.capa.startsWith(${JSON.stringify(c)}+':')).reduce((a,e)=>a+e.visibles,0);
   const antes=cuenta();C.quitar(${JSON.stringify(c)});for(let i=0;i<8;i++){d.step(.033);d.render();}const quitada=cuenta();C.poner(${JSON.stringify(c)});for(let i=0;i<8;i++){d.step(.033);d.render();}const despues=cuenta();return JSON.stringify({antes,quitada,despues});})()`));
  if(r.quitada>0){med.quitadasMal++;falla('quitada y todavía se ve',{capa:c,...r});}
  if(r.despues<r.antes*.9){med.vuelvenMal++;falla('puesta de nuevo, no vuelve entera',{capa:c,...r});}}
 // (2) sin edificios: nada en el aire adentro de su planta
 const flo=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo;d.capasCiudad.quitar('edificios');for(let i=0;i<8;i++){d.step(.033);d.render();}const r=${flotantes}(null);d.capasCiudad.todas();return JSON.stringify(r);})()`));
 med.flotando=flo.length;const porCapa={};for(const f of flo){porCapa[f.capa]=(porCapa[f.capa]||0)+1;if((porCapa[f.capa])<=2)falla('sin edificios, algo queda en el aire en la planta de un edificio',f);}
 await p.cerrar();
 // (3) hasta el primer piso: nada de los edificios más arriba (un piso de 3 m, más el techo y lo de la azotea: 6 m)
 p=await nav.abrir(`${URL0}/ciudad?lugar=bogota&jugadores=3&ciudad=${CIUDAD}&pisos=1`);
 if(!await p.evaluar(espera,{tiempo:120000}))throw Error('el juego no arrancó con ?pisos=1');
 const alto=JSON.parse(await p.evaluar(`JSON.stringify(${flotantes}(6))`));/* (6 m: un piso de 3, el techo y el pretil; 8,5 m lo de la azotea) */med.arribaDelPiso=alto.length;const porCapa2={};
 for(const f of alto){porCapa2[f.capa]=(porCapa2[f.capa]||0)+1;if(porCapa2[f.capa]<=2)falla('con ?pisos=1, algo de un edificio queda más arriba del primer piso',f);}
 console.log(`capas · ciudad ${CIUDAD} · ${inv.length} capas, ${med.capas} principales · sin capa ${med.sinCapa} mallas · quitadas que se siguen viendo ${med.quitadasMal} · que no vuelven enteras ${med.vuelvenMal} · sin edificios, en el aire en su planta ${med.flotando} · con ?pisos=1, por encima del primer piso ${med.arribaDelPiso}`);
 console.log('  '+inv.map(e=>`${e.capa} ${e.mallas}`).join(' · '));
}finally{await nav.cerrar();propio?.kill();}
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
