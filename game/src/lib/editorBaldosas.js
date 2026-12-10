// EL EDITOR MANDA SUS BALDOSAS YA CODIFICADAS (2026-12-08, Miguel: «que el editor mande sus WebP ya codificados»). El servidor no tiene
// codificador WebP: al repintar una pieza a todo color, sus baldosas salían en PNG a todo color, ~10 veces más pesadas. Acá, en el
// navegador de quien pinta:
//  · se trae UNA vez el original sin pérdida de la pieza (servidor/pieles.mjs: GET /api/baldosas/original) y se guarda en memoria;
//  · cada trazo se pega en él y se sacan las baldosas que toca, en cada nivel, con el MISMO cálculo que el servidor
//    (engine/baldosas-calculo.js: baldosaDe, tocadas, pegar);
//  · se codifican en WebP (OffscreenCanvas.convertToBlob) y viajan con el trazo (POST /api/baldosas/pintar, {baldosas: {"f-i-j": base64}}).
// Una pieza de paleta no manda nada: ahí el servidor escribe PNG de paleta, sin pérdida y más chico. Prototipo: el servidor confía en lo que
// llega (sólo revisa que sea un WebP); lo prende MYCITY_BALDOSAS_PRUEBA=1.
import {baldosaDe,tocadas,pegar,LADO} from '../engine/baldosas-calculo.js';

const a64=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.readAsDataURL(b);});
const deDeflate=async buf=>new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());

// crearEditorBaldosas({ciudad, calidad, ruta, extra, libre}) → {pintar(pieza, {x, y, w, h, rgba, mascara}) → {respuesta del servidor, bytes, baldosas, ms},
// original(pieza)}. ruta: adónde se manda (el prototipo, o /api/baldosas/libre con extra() → {usuario, token, diseno}); libre: siempre en WebP
// —el lienzo libre: una pieza de paleta pasa a WebP en el servidor, y sus niveles con el promedio—; mascara: sólo se pega donde es 1.
export function crearEditorBaldosas({ciudad,calidad=70,ruta='/api/baldosas/pintar',extra=null,libre=false}){const originales=new Map();let indice=null;
 async function original(pieza){let M=originales.get(pieza);if(M)return M;const r=await fetch(`/api/baldosas/original?ciudad=${encodeURIComponent(ciudad)}&pieza=${encodeURIComponent(pieza)}`);if(!r.ok)throw Error('el original: '+r.status);
  const b=await deDeflate(await r.arrayBuffer()),v=new DataView(b.buffer);M={cols:v.getUint32(0,true),rows:v.getUint32(4,true),rgba:b.subarray(8)};originales.set(pieza,M);return M;}
 async function pintar(pieza,{x,y,w,h,rgba,mascara=null}){const t0=performance.now();indice??=await fetch(`/pieles/${ciudad.replace('|','-')}/baldosas.json`).then(r=>r.json());const e=indice.piezas[pieza];if(!e)throw Error('no hay esa pieza');
  const M=await original(pieza),R=pegar(M,{x,y,w,h,rgba,mascara});if(!R)throw Error('el rectángulo cae fuera de la pieza');const baldosas={};let bytes=0,n=0;
  if(libre)e.ext='webp';/* (como lo dejará el servidor) */
  if(e.ext!=='png')for(const {f,i,j} of tocadas(M,R.x0,R.y0,R.x1,R.y1,indice.niveles,indice.lado||LADO)){const T=baldosaDe(M,f,i,j,false,indice.lado||LADO);let hay=false;for(let k=3;k<T.rgba.length;k+=4)if(T.rgba[k]){hay=true;break;}if(!hay)continue;
   const c=new OffscreenCanvas(T.tc,T.tr);c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(T.rgba.buffer,T.rgba.byteOffset,T.rgba.length),T.tc,T.tr),0,0);
   const bl=await c.convertToBlob({type:'image/webp',quality:calidad/100});if(bl.type!=='image/webp')continue;/* (un navegador sin WebP: que la haga el servidor) */baldosas[`${f}-${i}-${j}`]=await a64(bl);bytes+=bl.size;n++;}
  const b=new Uint8Array(rgba.buffer,rgba.byteOffset,rgba.length);let s='';for(let k=0;k<b.length;k+=32768)s+=String.fromCharCode(...b.subarray(k,k+32768));
  const r=await fetch(ruta,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(extra?.()||{}),ciudad,pieza,x,y,w,h,rgba:btoa(s),baldosas})});
  if(!r.ok){originales.delete(pieza);indice=null;/* (lo de acá ya no es lo del servidor: se vuelve a traer) */let razon='';try{razon=(await r.json()).razon;}catch{}throw Object.assign(Error(razon||'No se pudo guardar ('+r.status+')'),{razon});}
  return {...await r.json(),bytes,baldosas:n,ms:performance.now()-t0};}
 return {pintar,original};}
