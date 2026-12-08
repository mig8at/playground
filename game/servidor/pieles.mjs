// LAS PIELES (2026-12-08, Miguel: «cada casa o edificio en el exterior tiene pieles: cada piel es un png con sus partes que no se pueden
// pintar —ventanas y puertas—; se guardan en S3, por ciudad; primero valida cómo cargarlas sobre cada edificio y casa, a demanda, las de alta
// definición»). Una PIEL es lo pintado de TODAS las fachadas de un edificio —o de una casa— en UNA imagen, como el cartón impreso de una caja:
//  · cada pared de afuera (engine/muros.js, engine/casas-muros.js) es un rectángulo de su grilla (engine/grafiti.js lienzoDe: un píxel cada
//    GRAFITI.px, 5 cm), acomodado en la imagen por estantes —los más altos primero, con PIELES.margen píxeles vacíos entre uno y otro, para
//    que de lejos no se mezclen al achicarse—; lo que no está pintado, y las ventanas y las puertas, transparente;
//  · un PNG de paleta (los 32 colores de GRAFITI.paleta; el 0, transparente), sin dependencias: zlib y los trozos del formato a mano;
//  · el nombre lleva su versión (un hash de los bytes): se guarda en caché para siempre —S3 + una CDN, o este servidor—, y uno nuevo es otro
//    archivo;
//  · por ciudad, un índice (indice.json) con cada piel: su archivo, su tamaño, su centro y dónde está cada pared en la imagen.
// Dónde va cada pared en el mundo no viaja: el juego la sabe (views/demo/pieles.js).
import {deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {GRAFITI,lienzoDe,mascaraDe,reducir} from '../src/engine/grafiti.js';

export const PIELES={margen:2,anchoMax:4096,carpeta:'pieles'};
// (la carpeta de una ciudad: «1|3» → «1-3»)
export const carpetaCiudad=clave=>String(clave).replace('|','-');

// pngPaleta(ancho, alto, indices: Uint8Array ancho×alto, paleta: ['#rrggbb' | null]) → Buffer: el 0 —y todo color null— transparente
export function pngPaleta(ancho,alto,indices,paleta=GRAFITI.paleta){
 const trozo=(tipo,datos)=>{const t=Buffer.from(tipo,'ascii'),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(datos.length);c.writeUInt32BE(crc32(Buffer.concat([t,datos]))>>>0);return Buffer.concat([l,t,datos,c]);};
 const ih=Buffer.alloc(13);ih.writeUInt32BE(ancho,0);ih.writeUInt32BE(alto,4);ih[8]=8;ih[9]=3;ih[10]=0;ih[11]=0;ih[12]=0;/* (8 bits por píxel, de paleta) */
 const pl=Buffer.alloc(paleta.length*3),tr=Buffer.alloc(paleta.length,255);paleta.forEach((c,i)=>{if(!c){tr[i]=0;return;}pl[i*3]=parseInt(c.slice(1,3),16);pl[i*3+1]=parseInt(c.slice(3,5),16);pl[i*3+2]=parseInt(c.slice(5,7),16);});
 const filas=Buffer.alloc((ancho+1)*alto);for(let y=0;y<alto;y++){filas[y*(ancho+1)]=0;/* (sin filtro: con paleta, los filtros no ayudan) */filas.set(indices.subarray(y*ancho,(y+1)*ancho),y*(ancho+1)+1);}
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),trozo('IHDR',ih),trozo('PLTE',pl),trozo('tRNS',tr),trozo('IDAT',deflateSync(filas,{level:9})),trozo('IEND',Buffer.alloc(0))]);}

// empacar(rects: [{id, cols, rows}]) → {ancho, alto, lugar: {id: [x, y, cols, rows]}}: por estantes, los más altos primero
export function empacar(rects,{margen=PIELES.margen,anchoMax=PIELES.anchoMax}={}){
 const area=rects.reduce((a,r)=>a+(r.cols+margen)*(r.rows+margen),0),mas=Math.max(0,...rects.map(r=>r.cols+margen));
 const ancho=Math.min(anchoMax,Math.max(mas,Math.ceil(Math.sqrt(area)*1.15/16)*16)),lugar={};let x=0,y=0,alto=0;
 for(const r of [...rects].sort((a,b)=>b.rows-a.rows||b.cols-a.cols)){if(x+r.cols+margen>ancho){x=0;y=alto;}lugar[r.id]=[x+margen/2|0,y+margen/2|0,r.cols,r.rows];x+=r.cols+margen;alto=Math.max(alto,y+r.rows+margen);}
 return {ancho,alto,lugar};}

// pielDe(paredes de un edificio o casa, grillaDe(pared) → {cols, rows, d} | null) → {png, ancho, alto, lugar, pixeles} o null si no hay nada pintado
export function pielDe(paredes,grillaDe){const conArte=[];for(const w of paredes){const g=grillaDe(w);if(!g)continue;const L=lienzoDe(w);if(g.cols!==L.cols||g.rows!==L.rows)continue;conArte.push({w,g});}
 if(!conArte.length)return null;const E=empacar(conArte.map(({w,g})=>({id:w.numero,cols:g.cols,rows:g.rows}))),img=new Uint8Array(E.ancho*E.alto);let pixeles=0;
 for(const {w,g} of conArte){const [x0,y0]=E.lugar[w.numero],M=mascaraDe(w);for(let f=0;f<g.rows;f++)for(let c=0;c<g.cols;c++){const i=f*g.cols+c,v=M[i]?g.d[i]:0;if(v){img[(y0+f)*E.ancho+x0+c]=v;pixeles++;}}}
 return {png:pngPaleta(E.ancho,E.alto,img),ancho:E.ancho,alto:E.alto,lugar:E.lugar,pixeles};}

// escribirPieles(datos, clave de la ciudad, paredes de afuera de toda la ciudad, grillaDe) → el índice; deja los PNG y indice.json en
// <datos>/pieles/<ciudad>/ —lo que se subiría a S3—
export function escribirPieles(datos,clave,paredes,grillaDe){const dir=path.join(datos,PIELES.carpeta,carpetaCiudad(clave));mkdirSync(dir,{recursive:true});
 const grupos=new Map();for(const w of paredes){if(w.clase!=='exterior'||w.lote==null)continue;const k=String(w.lote);(grupos.get(k)||grupos.set(k,[]).get(k)).push(w);}
 const pieles=[];let bytes=0,pixeles=0;
 for(const [id,ws] of grupos){const P=pielDe(ws,grillaDe);if(!P)continue;const v=createHash('sha1').update(P.png).digest('hex').slice(0,12),archivo=`${id}.${v}.png`;writeFileSync(path.join(dir,archivo),P.png);
  const cx=ws.reduce((a,w)=>a+w.c.x,0)/ws.length,cz=ws.reduce((a,w)=>a+w.c.z,0)/ws.length;pieles.push({id,archivo,ancho:P.ancho,alto:P.alto,bytes:P.png.length,centro:[Math.round(cx*10)/10,Math.round(cz*10)/10],paredes:P.lugar});bytes+=P.png.length;pixeles+=P.pixeles;}
 const indice={ciudad:clave,creado:new Date().toISOString(),px:GRAFITI.px,pieles,bytes,pixeles};writeFileSync(path.join(dir,'indice.json'),JSON.stringify(indice));return indice;}

// SERVIRLAS (lo que haría S3 + una CDN): /pieles/<ciudad>/<archivo>.png con caché de un año —su nombre cambia con su versión—; indice.json, sin caché.
export function crearPieles({datos}){const raiz=path.resolve(datos,PIELES.carpeta);
 return async(req,res,next)=>{const u=new URL(req.url,'http://x');if(!u.pathname.startsWith('/'+PIELES.carpeta+'/'))return next();
  const {createReadStream,existsSync,statSync}=await import('node:fs');let f;try{f=path.resolve(raiz,'.'+decodeURIComponent(u.pathname.slice(PIELES.carpeta.length+1)));}catch{res.statusCode=400;res.end();return;}
  if(!f.startsWith(raiz+path.sep)||!/\.(png|json)$/.test(f)||!existsSync(f)||!statSync(f).isFile()){res.statusCode=404;res.end('no hay esa piel');return;}
  const indice=f.endsWith('.json');res.writeHead(200,{'Content-Type':indice?'application/json':'image/png','Content-Length':statSync(f).size,'Cache-Control':indice?'no-cache':'public, max-age=31536000, immutable','Access-Control-Allow-Origin':'*'});
  createReadStream(f).pipe(res);};}

// LAS BALDOSAS (2026-12-08, Miguel: «mide lo de las baldosas a ver cómo anda» —en vez de una piel por edificio, el molde de toda la ciudad
// partido en cuadros, y que cada uno pida sólo los que ve—; y el mismo día, al verlas: «que sea un conjunto: toda la piel, el diseño completo
// del primer piso al último» —partidas por pared, cada piso y cada tramo se veían como un parche aparte—). Se cortan por PIEZA: una FACHADA
// entera de un edificio, de piso a techo (el lienzo de engine/murales.js lienzoDeDiseno con todas sus paredes: lo que ve el editor), o una
// pared de una casa. Cada pieza, en baldosas de BALDOSAS.lado píxeles en cada nivel de detalle f de BALDOSAS.niveles —su grilla f veces más
// gruesa (engine/grafiti.js reducir), cortada en cuadros del mismo tamaño: una baldosa ×1 son 6,4 m; una ×4, 25,6 m; una ×16, 102 m (casi
// siempre la fachada entera)—. Cada una es un PNG de paleta con su versión en el nombre: <pieza>-<f>-<i>-<j>.<versión>.png; las vacías no
// se escriben. El índice (baldosas.json), por pieza: su lote, su grilla, dónde va —el muro sobre el que va (c, n, y0, ancho, alto, sale,
// plano) y dónde empieza su lienzo en él (u0 desde su borde izquierdo, vb desde su pie, en m)— y, por nivel, las versiones de sus baldosas.
// piezas: [{id, lote, cols, rows, d: Uint8Array cols×rows (0: nada —sin pintar, ventana, puerta—), muro: {c, n, y0, ancho, alto, sale, plano}, u0, vb}]
export const BALDOSAS={lado:128,niveles:[1,4,16],carpeta:'b'};
export function escribirBaldosas(datos,clave,piezas,{px=GRAFITI.px}={}){/* (px: el tamaño de un píxel en m —otra densidad, para medirla: harness/pruebas/medir-baldosas.mjs --densidad—) */const dir=path.join(datos,PIELES.carpeta,carpetaCiudad(clave),BALDOSAS.carpeta);mkdirSync(dir,{recursive:true});
 const out={},B=BALDOSAS.lado;let archivos=0,bytes=0;const porNivel={};
 for(const P of piezas){const g={cols:P.cols,rows:P.rows,d:P.d},e={lote:String(P.lote),cols:P.cols,rows:P.rows,muro:P.muro,u0:P.u0,vb:P.vb,b:{},bytes:{}};
  for(const f of BALDOSAS.niveles){const r=reducir(g,f),ni=Math.ceil(r.cols/B),nj=Math.ceil(r.rows/B),vs=[];let bn=0;
   for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){const tc=Math.min(B,r.cols-i*B),tr=Math.min(B,r.rows-j*B),img=new Uint8Array(tc*tr);let hay=false;
    for(let y=0;y<tr;y++)for(let x=0;x<tc;x++){const v=r.d[(j*B+y)*r.cols+i*B+x];if(v){img[y*tc+x]=v;hay=true;}}
    if(!hay){vs.push('');continue;}const png=pngPaleta(tc,tr,img),v=createHash('sha1').update(png).digest('hex').slice(0,8);writeFileSync(path.join(dir,`${P.id}-${f}-${i}-${j}.${v}.png`),png);vs.push(v);archivos++;bytes+=png.length;bn+=png.length;
    const Q=porNivel[f]||(porNivel[f]={archivos:0,bytes:0});Q.archivos++;Q.bytes+=png.length;}
   e.b[f]=vs.join(',');e.bytes[f]=bn;}
  out[P.id]=e;}
 const indice={ciudad:clave,lado:B,niveles:BALDOSAS.niveles,px,piezas:out,archivos,bytes,porNivel};writeFileSync(path.join(dir,'..','baldosas.json'),JSON.stringify(indice));return indice;}
