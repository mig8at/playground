// LAS PIELES (2026-12-08, Miguel: «cada casa o edificio en el exterior tiene pieles: cada piel es un png con sus partes que no se pueden
// pintar —ventanas y puertas—; se guardan en S3, por ciudad; primero valida cómo cargarlas sobre cada edificio y casa, a demanda, las de alta
// definición»). Una PIEL es lo pintado de TODAS las fachadas de un edificio —o de una casa— en UNA imagen, como el cartón impreso de una caja:
//  · cada pared de afuera (engine/muros.js, engine/casas-muros.js) es un rectángulo de su grilla (engine/grafiti.js lienzoDe: un píxel cada
//    GRAFITI.px, 1 cm desde el 2026-12-10 —antes 5 cm—), acomodado en la imagen por estantes —los más altos primero, con PIELES.margen píxeles vacíos entre uno y otro, para
//    que de lejos no se mezclen al achicarse—; lo que no está pintado, y las ventanas y las puertas, transparente;
//  · un PNG de paleta (los 32 colores de GRAFITI.paleta; el 0, transparente), sin dependencias: zlib y los trozos del formato a mano;
//  · el nombre lleva su versión (un hash de los bytes): se guarda en caché para siempre —S3 + una CDN, o este servidor—, y uno nuevo es otro
//    archivo;
//  · por ciudad, un índice (indice.json) con cada piel: su archivo, su tamaño, su centro y dónde está cada pared en la imagen.
// Dónde va cada pared en el mundo no viaja: el juego la sabe (views/demo/pieles.js).
import {deflateSync,inflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import {mandar} from './comprimir.mjs';
import {mkdirSync,writeFileSync,readFileSync,existsSync,renameSync,statSync,unlinkSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {GRAFITI,lienzoDe,mascaraDe,reducir,deTexto,paletaDeTexto} from '../src/engine/grafiti.js';
import {baldosaDe,tocadas,pegar} from '../src/engine/baldosas-calculo.js';
import {BALDOSA} from '../src/engine/cupo.js';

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
// (las baldosas que manda el editor: sólo WebP de verdad —RIFF…WEBP—, con su clave f-i-j)
const webpsDe=o=>o&&typeof o==='object'?Object.fromEntries(Object.entries(o).filter(([k])=>/^\d+-\d+-\d+$/.test(k)).map(([k,b])=>[k,Buffer.from(String(b),'base64')]).filter(([,b])=>b.length>12&&b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')):null;
export function crearPieles({datos,vivas=null}){const raiz=path.resolve(datos,PIELES.carpeta);/* (vivas: crearBaldosasVivas —el índice de baldosas al día sale de su memoria; y, si escribe, POST AVISOS.ruta pinta un rectángulo de una pieza—) */
 return async(req,res,next)=>{const u=new URL(req.url,'http://x');
  if(u.pathname==='/api/baldosas/libre'&&vivas?.pintarLibre){if(req.method!=='POST'){res.statusCode=405;res.end();return;}let t='';for await(const d of req){t+=d;if(t.length>AVISOS.cuerpo){res.statusCode=413;res.end('muy grande');return;}}
   try{const o=JSON.parse(t);await vivas.preparar(carpetaCiudad(String(o.ciudad)));const r=vivas.pintarLibre(String(o.ciudad),{usuario:String(o.usuario||''),token:o.token,diseno:o.diseno|0,pieza:String(o.pieza),x:o.x|0,y:o.y|0,w:o.w|0,h:o.h|0,rgba:Buffer.from(String(o.rgba||''),'base64'),codificadas:webpsDe(o.baldosas)});
    res.statusCode=r.ok?200:403;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(r));}catch(e){res.statusCode=400;res.end(String(e?.message||e));}return;}
  if(u.pathname===AVISOS.ruta&&vivas?.escribe){if(req.method!=='POST'){res.statusCode=405;res.end();return;}let t='';for await(const d of req){t+=d;if(t.length>AVISOS.cuerpo){res.statusCode=413;res.end('muy grande');return;}}
   try{const o=JSON.parse(t),rgba=Buffer.from(String(o.rgba||''),'base64'),codificadas=webpsDe(o.baldosas),r=vivas.pintar(String(o.ciudad),String(o.pieza),{x:o.x|0,y:o.y|0,w:o.w|0,h:o.h|0,rgba,codificadas});/* (las baldosas del editor: sólo WebP de verdad —RIFF…WEBP—) */res.setHeader('Content-Type','application/json');res.end(JSON.stringify(r));}
   catch(e){res.statusCode=400;res.end(String(e?.message||e));}return;}
  if(u.pathname===AVISOS.ruta.replace(/pintar$/,'original')&&vivas){/* (lo pintado es público: también para el lienzo libre del juego) *//* (el original sin pérdida de una pieza, para el editor: comprimido, como está en el disco —cols y rows en u32 y sus RGBA—) */const C=await vivas.preparar(carpetaCiudad(String(u.searchParams.get('ciudad')||''))),id=String(u.searchParams.get('pieza')||''),f=C&&/^[\w-]+$/.test(id)?path.join(C.dir,BALDOSAS.carpeta,'maestros',id+'.rgba.z'):null;
   let b=null;try{b=f&&readFileSync(f);}catch{}if(!b&&f&&C.I.piezas?.[id]){const e=C.I.piezas[id],h=Buffer.alloc(8);h.writeUInt32LE(e.cols,0);h.writeUInt32LE(e.rows,4);b=deflateSync(Buffer.concat([h,Buffer.alloc(e.cols*e.rows*4)]),{level:1});}/* (nunca pintada: vacía) */if(!b){res.statusCode=404;res.end('no hay ese original');return;}/* (sin existsSync: más abajo, en esta misma función, hay otro con ese nombre) */res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});res.end(b);return;}
  if(!u.pathname.startsWith('/'+PIELES.carpeta+'/'))return next();
  const {createReadStream,existsSync,statSync}=await import('node:fs');let f;try{f=path.resolve(raiz,'.'+decodeURIComponent(u.pathname.slice(PIELES.carpeta.length+1)));}catch{res.statusCode=400;res.end();return;}
  if(vivas&&f.endsWith(path.sep+'baldosas.json')){let C=null;try{C=await vivas.preparar(path.basename(path.dirname(f)));}catch(e){res.statusCode=500;res.end('las baldosas: '+String(e?.message||e));return;}if(C){mandar(req,res,200,JSON.stringify(C.I),{'Content-Type':'application/json','Cache-Control':'no-cache','Access-Control-Allow-Origin':'*'});return;}}/* (comprimido: servidor/comprimir.mjs) */
  if(!f.startsWith(raiz+path.sep)||!/\.(png|webp|json)$/.test(f)||!existsSync(f)||!statSync(f).isFile()){res.statusCode=404;res.end('no hay esa piel');return;}
  const indice=f.endsWith('.json');res.writeHead(200,{'Content-Type':indice?'application/json':f.endsWith('.webp')?'image/webp':'image/png','Content-Length':statSync(f).size,'Cache-Control':indice?'no-cache':'public, max-age=31536000, immutable','Access-Control-Allow-Origin':'*'});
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
export const BALDOSAS={lado:BALDOSA.lado/* (engine/cupo.js: el mismo cuadro que cuenta el cupo de cada jugador) */,niveles:[1,4,16,64],carpeta:'b',colores:255};/* (×64 desde el 2026-12-10: con el píxel de 1 cm, lo lejano —64 cm— sin pedir el de 16) */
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
// LAS BALDOSAS A TODO COLOR (2026-12-08, Miguel: «¿y si la piel fuera un lienzo estilo Paint y pudieran trabajar cualquier estilo de dibujo?»,
// y al ver que una fachada en WebP con pérdida pesaba como la de paleta: «sí, pruébalo»). Lo mismo que escribirBaldosas —las mismas piezas,
// niveles, nombres con versión e índice— pero cada pieza trae su color libre (rgba: cols × rows × 4; alfa 0, nada) y cada baldosa sale en el
// formato que dé codificar —WebP, en la prueba: lo codifica el navegador, como lo haría el editor de quien pinta—. El índice dice su ext.
// codificar([{w, h, rgba}]) → Promise<[Buffer]>: de a varias, para no pagar el viaje por cada una.
// EL FORMATO, POR OBRA (2026-12-08, Miguel: «sí, por obra» —el WebP con pérdida comprime peor que la paleta justo el pixel art, y le mancha
// los bordes—): una pieza de hasta BALDOSAS.colores colores va sin pérdida, en PNG de paleta con sus propios colores —sus niveles gruesos
// con el color que más se repite, como reducir: no inventan colores—; una de más colores —dibujo libre, foto—, con codificar. Cada pieza
// dice su ext en el índice.
// (un nivel más grueso a todo color: una celda está pintada si lo está al menos la mitad de sus píxeles —como reducir—, con el promedio de ellos)
export function reducirColor(g,f){if(!(f>1))return g;const cols=Math.ceil(g.cols/f),rows=Math.ceil(g.rows/f),o=new Uint8Array(cols*rows*4);
 for(let F=0;F<rows;F++)for(let C=0;C<cols;C++){const f0=F*f,c0=C*f,f1=Math.min(g.rows,f0+f),c1=Math.min(g.cols,c0+f);let total=0,n=0,r=0,gg=0,b=0;
  for(let y=f0;y<f1;y++)for(let x=c0;x<c1;x++){const i=(y*g.cols+x)*4;total++;if(g.rgba[i+3]){n++;r+=g.rgba[i];gg+=g.rgba[i+1];b+=g.rgba[i+2];}}
  if(n*2>=total&&n){const i=(F*cols+C)*4;o[i]=r/n;o[i+1]=gg/n;o[i+2]=b/n;o[i+3]=255;}}
 return {cols,rows,rgba:o};}
// (los colores de una pieza, si son pocos: {paleta: ['#rrggbb'…] —la 0, nada—, d: índices}; si pasan de n, null)
export function paletaDe(rgba,n=BALDOSAS.colores){const m=new Map(),d=new Uint8Array(rgba.length>>2),paleta=[null];
 for(let i=0,p=0;i<rgba.length;i+=4,p++){if(!rgba[i+3])continue;const c=rgba[i]<<16|rgba[i+1]<<8|rgba[i+2];let k=m.get(c);if(k===undefined){if(m.size>=n)return null;k=m.size+1;m.set(c,k);paleta.push('#'+c.toString(16).padStart(6,'0'));}d[p]=k;}
 return {paleta,d};}
export async function escribirBaldosasColor(datos,clave,piezas,{px=GRAFITI.px,codificar,ext='webp',deA=48,maestros=false}={}){/* (maestros: guardar el original de cada pieza, sin pérdida —para repintarla: crearBaldosasVivas—) */const dir=path.join(datos,PIELES.carpeta,carpetaCiudad(clave),BALDOSAS.carpeta);mkdirSync(dir,{recursive:true});
 const out={},B=BALDOSAS.lado;let archivos=0,bytes=0;const porNivel={},porFormato={};let cola=[];
 const cuenta=(fmt,f,n)=>{archivos++;bytes+=n;const Q=porNivel[f]||(porNivel[f]={archivos:0,bytes:0});Q.archivos++;Q.bytes+=n;const X=porFormato[fmt]||(porFormato[fmt]={piezas:0,archivos:0,bytes:0});X.archivos++;X.bytes+=n;};
 const vaciar=async()=>{if(!cola.length)return;const l=cola;cola=[];const bufs=await codificar(l.map(t=>({w:t.w,h:t.h,rgba:t.rgba})));
  l.forEach((t,k)=>{const buf=bufs[k],v=createHash('sha1').update(buf).digest('hex').slice(0,8);writeFileSync(path.join(dir,`${t.nombre}.${v}.${ext}`),buf);t.vs[t.idx]=v;t.e.bytes[t.f]+=buf.length;cuenta(ext,t.f,buf.length);});};
 const vss=[];
 for(const P of piezas){const g={cols:P.cols,rows:P.rows,rgba:P.rgba},e={lote:String(P.lote),cols:P.cols,rows:P.rows,muro:P.muro,u0:P.u0,vb:P.vb,b:{},bytes:{}};
  if(!P.rgba){e.ext='png';for(const f of BALDOSAS.niveles){const n=Math.ceil(Math.ceil(P.cols/f)/B)*Math.ceil(Math.ceil(P.rows/f)/B);e.b[f]=','.repeat(Math.max(0,n-1));e.bytes[f]=0;}out[P.id]=e;continue;}/* (vacía: sin baldosas ni original) */
  if(maestros)guardarMaestro(dir,P.id,{cols:P.cols,rows:P.rows,rgba:P.rgba});
  const pal=paletaDe(P.rgba);e.ext=pal?'png':ext;(porFormato[e.ext]||(porFormato[e.ext]={piezas:0,archivos:0,bytes:0})).piezas++;
  if(pal){const gi={cols:P.cols,rows:P.rows,d:pal.d,colores:pal.paleta.length};
   for(const f of BALDOSAS.niveles){const r=reducir(gi,f),ni=Math.ceil(r.cols/B),nj=Math.ceil(r.rows/B),vs=[];e.bytes[f]=0;
    for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){const tc=Math.min(B,r.cols-i*B),tr=Math.min(B,r.rows-j*B),img=new Uint8Array(tc*tr);let hay=false;
     for(let y=0;y<tr;y++)for(let x=0;x<tc;x++){const v=r.d[(j*B+y)*r.cols+i*B+x];if(v){img[y*tc+x]=v;hay=true;}}
     if(!hay){vs.push('');continue;}const png=pngPaleta(tc,tr,img,pal.paleta),v=createHash('sha1').update(png).digest('hex').slice(0,8);writeFileSync(path.join(dir,`${P.id}-${f}-${i}-${j}.${v}.png`),png);vs.push(v);e.bytes[f]+=png.length;cuenta('png',f,png.length);}
    e.b[f]=vs.join(',');}
   out[P.id]=e;continue;}
  for(const f of BALDOSAS.niveles){const r=reducirColor(g,f),ni=Math.ceil(r.cols/B),nj=Math.ceil(r.rows/B),vs=[];e.bytes[f]=0;vss.push([e,f,vs]);
   for(let j=0;j<nj;j++)for(let i=0;i<ni;i++){const tc=Math.min(B,r.cols-i*B),tr=Math.min(B,r.rows-j*B),img=new Uint8Array(tc*tr*4);let hay=false;
    for(let y=0;y<tr;y++){const s=((j*B+y)*r.cols+i*B)*4;img.set(r.rgba.subarray(s,s+tc*4),y*tc*4);}for(let k=3;k<img.length;k+=4)if(img[k]){hay=true;break;}
    vs.push('');if(!hay)continue;cola.push({nombre:`${P.id}-${f}-${i}-${j}`,w:tc,h:tr,rgba:img,vs,idx:vs.length-1,e,f});if(cola.length>=deA)await vaciar();}}
  out[P.id]=e;}
 await vaciar();for(const [e,f,vs] of vss)e.b[f]=vs.join(',');
 const indice={ciudad:clave,lado:B,niveles:BALDOSAS.niveles,px,marca:0,piezas:out,archivos,bytes,porNivel,porFormato};writeFileSync(path.join(dir,'..','baldosas.json'),JSON.stringify(indice));return indice;}
// LOS AVISOS POR BALDOSA (2026-12-08, Miguel: «un stream que le diga al usuario cada vez que cambie: mira, esto es lo que cambió; se guardan en
// memoria las baldosas pero sin el contenido, sólo el número, y cuando camine o gire se le pide al servidor lo que quedó desactualizado»).
// crearBaldosasVivas({datos, escribe}) lleva, por ciudad, el índice de baldosas en memoria —el de baldosas.json, con su marca— y un registro
// de cambios: cada baldosa que cambia es [clave, versión] con clave <pieza>-<f>-<i>-<j> y la marca sube en uno. La conexión permanente
// (servidor/presencia-ws.mjs) se los manda a cada jugador de la ciudad desde la marca que tenga; el juego sólo anota la versión y pide la
// baldosa cuando la ve (views/demo/baldosas.js). Si alguien viene de antes de lo que guarda el registro (AVISOS.registro cambios), {todo}.
//  · pintar(ciudad, pieza, {x, y, w, h, rgba}): pega el rectángulo —en píxeles ×1 de la pieza, desde arriba a la izquierda— en su original sin
//    pérdida (el maestro, guardado por escribirBaldosasColor con maestros) y rehace SÓLO las baldosas que toca en cada nivel. Una pieza en
//    PNG de paleta sigue igual —sus niveles con el color que más se repite—; una en WebP sale, mientras tanto, en PNG a todo color —el
//    servidor no tiene codificador WebP: lo mandaría el editor ya codificado—: su versión lleva entonces «.png» (v.png), y el juego lo lee.
//  · escribe: sólo entonces existe POST AVISOS.ruta, que pinta —un prototipo sin cuentas: lo prende quien mide, con MYCITY_BALDOSAS_PRUEBA=1—.
export const AVISOS={registro:20000,porMensaje:2000,ruta:'/api/baldosas/pintar',cuerpo:8*1024*1024,celda:64,cerca:200,porCelda:2000,gracia:10*60*1000,barrerCada:60*1000,guardarCada:2000};
// LO VIEJO DEL DISCO (2026-12-08, Miguel: «borra las baldosas viejas del disco»): cada baldosa es inmutable —su versión va en el nombre— y
// repintar escribe otra; la vieja quedaba para siempre. Ahora:
//  · al cambiar, la versión vieja se RETIRA: se borra a los AVISOS.gracia ms (un jugador que todavía no recibió el aviso la puede estar pidiendo
//    —lo lejano se entera al acercarse—), salvo que la baldosa haya vuelto a esa misma versión; se revisa cada AVISOS.barrerCada ms;
//  · al cargar una ciudad (preparar), lo que no nombra su índice se borra ya —archivos de otra base del plano, o de un servidor que se apagó
//    antes de retirarlos—, y los originales de piezas que ya no existen;
//  · el índice al día se guarda en disco (a lo sumo cada AVISOS.guardarCada ms): sin eso, al prender de nuevo apuntaba a versiones viejas;
//  · y quien viene con una marca que este servidor no conoce —de antes de prender, o de otra base— recibe {todo}: vuelve a traer el índice.
// SÓLO LO CERCANO (2026-12-08, Miguel: «sí, sólo lo cercano» —con 100 trazos por segundo en la ciudad, ~10 KB/s a cada jugador—): cada cambio
// se anota también en la CELDA de AVISOS.celda m de su pieza (por el centro de su muro), y a cada jugador se le avisan sólo los de las celdas
// a menos de AVISOS.cerca m (cambiosCerca). Por conexión se lleva hasta qué marca conoce cada celda: una celda que entra en su rango —camina
// hacia ella— le llega con todo lo que cambió desde entonces (o desde la marca de su índice, si nunca la tuvo). Más allá de AVISOS.cerca se ve
// sólo el detalle ×16 (views/demo/baldosas.js), que queda con la versión que tenía hasta acercarse.
export const celdaDe=(x,z)=>Math.floor(x/AVISOS.celda)+','+Math.floor(z/AVISOS.celda);
export function celdasCerca(x,z){const a=Math.floor(x/AVISOS.celda),b=Math.floor(z/AVISOS.celda),r=Math.ceil(AVISOS.cerca/AVISOS.celda),out=[];
 for(let i=a-r;i<=a+r;i++)for(let j=b-r;j<=b+r;j++){const cx=Math.max(i*AVISOS.celda,Math.min((i+1)*AVISOS.celda,x)),cz=Math.max(j*AVISOS.celda,Math.min((j+1)*AVISOS.celda,z));if(Math.hypot(cx-x,cz-z)<=AVISOS.cerca)out.push(i+','+j);}/* (las que tienen algún punto a menos de cerca) */
 return out;}
// (el original sin pérdida de una pieza: cols y rows en u32 y sus RGBA, comprimido)
const rutaMaestro=(dir,id)=>path.join(dir,'maestros',id+'.rgba.z');
export function guardarMaestro(dir,id,{cols,rows,rgba}){mkdirSync(path.join(dir,'maestros'),{recursive:true});const h=Buffer.alloc(8);h.writeUInt32LE(cols,0);h.writeUInt32LE(rows,4);writeFileSync(rutaMaestro(dir,id),deflateSync(Buffer.concat([h,Buffer.from(rgba.buffer,rgba.byteOffset,rgba.length)]),{level:1}));}
// (el original, y si la pieza nunca se pintó —no tiene archivo—, uno vacío de su tamaño: e, su entrada del índice)
export const maestroDe=(dir,id,e)=>leerMaestro(dir,id)||(e?{cols:e.cols,rows:e.rows,rgba:new Uint8Array(e.cols*e.rows*4)}:null);
export function leerMaestro(dir,id){const f=rutaMaestro(dir,id);if(!existsSync(f))return null;const b=inflateSync(readFileSync(f));return {cols:b.readUInt32LE(0),rows:b.readUInt32LE(4),rgba:new Uint8Array(b.buffer,b.byteOffset+8,b.length-8)};}
// (un PNG a todo color —RGBA, 8 bits—)
export function pngRGBA(w,h,rgba){const ch=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]),c=Buffer.alloc(4);c.writeUInt32BE(crc32(td)>>>0);return Buffer.concat([l,td,c]);};
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;const raw=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++)Buffer.from(rgba.buffer,rgba.byteOffset+y*w*4,w*4).copy(raw,y*(w*4+1)+1);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',deflateSync(raw)),ch('IEND',Buffer.alloc(0))]);}
// LO PINTADO DE VERDAD (2026-12-08, Miguel: «sí, conectarlo»): con piezasDe —servidor/rutas.mjs: las piezas de la ciudad con sus paredes,
// sacadas de la MISMA base que se entrega— y pintura —la base de lo pintado (servidor/pintura.mjs)—:
//  · preparar(carpeta): si la ciudad no tiene baldosas, o las tiene de otra base del plano (I.base), las hace de lo guardado: cada pared pintada
//    pegada en su lugar de su pieza (las partes de engine/murales.js lienzoDeDiseno), en PNG de paleta —lo del juego son 32 colores—, con su
//    original. Un índice sin base —el de una medición— se usa tal cual;
//  · alPintar(ciudad, numeros): las paredes que se guardaron (presencia-ws, en el tic de la pintura) se vuelven a pegar en su pieza —sólo
//    donde es suya, con su máscara—, y eso rehace y avisa sus baldosas. Una pared con otra huella —el edificio cambió— cuenta como borrada.
export function crearBaldosasVivas({datos,escribe=false,piezasDe=null,pintura=null,gracia=AVISOS.gracia,barrerCada=AVISOS.barrerCada}){const ciudades=new Map(),preparando=new Map();/* (la carpeta de una ciudad —1-3— → {dir, I, registro: [[marca, clave, versión]]}) */
 const ciudad=carpeta=>{if(!/^[\w-]+$/.test(carpeta))return null;let C=ciudades.get(carpeta);if(C)return C;const dir=path.join(datos,PIELES.carpeta,carpeta),f=path.join(dir,'baldosas.json');if(!existsSync(f))return null;
  C={dir,I:JSON.parse(readFileSync(f,'utf8')),registro:[],celdas:new Map()/* celda → {r: [[marca, clave, versión]], recortada: marca} */,celdaPieza:new Map(),retirar:[]/* [hora, pieza, f, idx, versión, archivo] */,borradas:0,bytesBorrados:0};C.I.marca??=0;C.desde=C.I.marca;ciudades.set(carpeta,C);return C;};
 const nombre=(C,e,id,f,i,j,v)=>`${id}-${f}-${i}-${j}.${v}${v.includes('.')?'':'.'+(e.ext||C.I.ext||'png')}`;/* (el archivo de una baldosa: la versión con «.» trae su formato) */
 const celdaPieza=(C,id)=>{let k=C.celdaPieza.get(id);if(k===undefined){const c=C.I.piezas[id]?.muro?.c;k=c?celdaDe(c.x,c.z):null;C.celdaPieza.set(id,k);}return k;};
 // (los cambios de las celdas cercanas a x, z que esta conexión no conoce —conocidas: celda → marca, la lleva la conexión; base: la marca de su
 // índice—; las anota como conocidas. → {m, c} | null | {m, todo} si alguna se recortó más allá de lo que conocía)
 function cambiosCerca(carpeta,x,z,conocidas,base){const C=ciudad(carpeta);if(!C||base==null)return null;if(base<C.desde||base>C.I.marca)return {m:C.I.marca,todo:true};/* (una marca de antes de prender o de otra base) */const ult=new Map();
  for(const k of celdasCerca(x,z)){const L=C.celdas.get(k);if(!L?.r.length)continue;const ya=conocidas.get(k)??base,fin=L.r.at(-1)[0];if(fin<=ya)continue;if(L.recortada>ya)return {m:C.I.marca,todo:true};
   let a=0,b=L.r.length;while(a<b){const h=(a+b)>>1;if(L.r[h][0]<=ya)a=h+1;else b=h;}for(let i=a;i<L.r.length;i++)ult.set(L.r[i][1],L.r[i][2]);conocidas.set(k,fin);}
  if(!ult.size)return null;if(ult.size>AVISOS.porMensaje)return {m:C.I.marca,todo:true};return {m:C.I.marca,c:[...ult]};}
 // (los cambios desde una marca: {m, c: [[clave, versión]…]} —sin nada nuevo, null—, o {m, todo: true} si son demasiados o el registro ya no llega)
 function cambios(carpeta,desde){const C=ciudad(carpeta);if(!C||desde==null||desde>=C.I.marca)return null;const R=C.registro;if(!R.length||R[0][0]>desde+1||C.I.marca-desde>AVISOS.porMensaje)return {m:C.I.marca,todo:true};
  let a=0,b=R.length;while(a<b){const h=(a+b)>>1;if(R[h][0]<=desde)a=h+1;else b=h;}const ult=new Map();for(let k=a;k<R.length;k++)ult.set(R[k][1],R[k][2]);/* (de una misma baldosa, la última) */return {m:C.I.marca,c:[...ult]};}
 // (codificadas: {"f-i-j": Buffer} —las baldosas que el editor ya codificó en WebP (engine/baldosas-calculo.js: las mismas que saca el
 // servidor del mismo original)—; para una pieza en WebP se guardan tal cual, con su versión. La que falte sale, como antes, en PNG a todo
 // color (versión «v.png»). En una pieza de paleta no se usan: el PNG de paleta es sin pérdida y más chico)
 // (un cambio de baldosa: sube la marca, al registro y a la celda de su pieza)
 function anotar(C,id,k,v,out){const m=++C.I.marca;C.registro.push([m,k,v]);out.push([k,v]);const ck=celdaPieza(C,id);if(ck){const L=C.celdas.get(ck)||C.celdas.set(ck,{r:[],recortada:0}).get(ck);L.r.push([m,k,v]);if(L.r.length>AVISOS.porCelda){const q=L.r.splice(0,L.r.length-AVISOS.porCelda);L.recortada=q.at(-1)[0];}}}
 // EL LIENZO LIBRE (2026-12-08, Miguel: «sí, el lienzo libre» —components/EditorMural.vue con color libre; lib/editorBaldosas.js—): un
 // rectángulo de una pieza, de quien tiene reservadas las paredes de su diseño (servidor/pintura.mjs reservaDe: su cuenta, su diseño, su
 // reserva). Se pega SÓLO dentro de esas paredes —la unión de sus máscaras—: lo demás del rectángulo no cuenta. Lo pintado así es público ya.
 function pintarLibre(clave,{usuario,token,diseno,pieza,x,y,w,h,rgba,codificadas}){const C=ciudades.get(carpetaCiudad(clave));if(!C?.porPared||!pintura)throw Error('esa ciudad no tiene baldosas');
  const r=pintura().reservaDe({ciudad:clave,usuario,token,diseno});if(!r.ok)return {ok:false,razon:r.razon};const mias=new Set(r.paredes),mascara=new Uint8Array(w*h);let hay=0;
  for(const pa of C.porPared.values()){if(pa.pieza!==pieza||!mias.has(String(pa.numero)))continue;
   for(let f=0;f<pa.rows;f++){const yy=pa.f0+f-y;if(yy<0||yy>=h)continue;for(let c=0;c<pa.cols;c++){const xx=pa.c0+c-x;if(xx<0||xx>=w||!pa.mascara[f*pa.cols+c])continue;mascara[yy*w+xx]=1;hay++;}}}
  if(!hay)return {ok:false,razon:'Esa parte no es de tus paredes.'};const res=pintar(clave,pieza,{x,y,w,h,rgba,mascara,codificadas});
  // (y lo libre de cada pared tocada, a la base —lo que vale si la pieza se rehace: otra base del plano, o sin índice—; vacía, se saca)
  const M=maestroDe(path.join(C.dir,BALDOSAS.carpeta),pieza,C.I.piezas[pieza]);let paredes=0;
  for(const pa of C.porPared.values()){if(pa.pieza!==pieza||!mias.has(String(pa.numero)))continue;if(pa.c0>=x+w||pa.c0+pa.cols<=x||pa.f0>=y+h||pa.f0+pa.rows<=y)continue;
   const o=new Uint8Array(pa.cols*pa.rows*4);let algo=false;for(let f=0;f<pa.rows;f++)for(let c=0;c<pa.cols;c++){if(!pa.mascara[f*pa.cols+c])continue;const m=((pa.f0+f)*M.cols+pa.c0+c)*4;if(!M.rgba[m+3])continue;o.set(M.rgba.subarray(m,m+4),(f*pa.cols+c)*4);algo=true;}
   pintura().ponerLibre(clave,String(pa.numero),algo?{h:pa.h,cols:pa.cols,rows:pa.rows,rgba:o}:null);paredes++;}
  return {ok:true,...res,paredes};}
 function pintar(clave,id,{x,y,w,h,rgba,mascara=null,codificadas=null}){/* (mascara: w × h, sólo se pega donde es 1 —una pared dentro de su fachada no pisa a la de al lado—) */const carpeta=carpetaCiudad(clave),C=ciudad(carpeta);if(!C)throw Error('esa ciudad no tiene baldosas');const e=C.I.piezas[id];if(!e)throw Error('no hay esa pieza');
  const M=maestroDe(path.join(C.dir,BALDOSAS.carpeta),id,e);if(!M)throw Error('esa pieza no tiene original');if(!(w>0&&h>0)||rgba.length!==w*h*4)throw Error('el rectángulo no cuadra');
  const r=pegar(M,{x,y,w,h,rgba,mascara});if(!r)throw Error('el rectángulo cae fuera de la pieza');
  const dir=path.join(C.dir,BALDOSAS.carpeta);guardarMaestro(dir,id,M);
  const B=BALDOSAS.lado,out=[],formato={editor:0,png:0,vacias:0};
  // (una pieza de paleta que recibe baldosas del editor —el lienzo libre— pasa a WebP: sus baldosas de siempre siguen siendo los mismos
  // archivos, pero su versión dice ahora «.png»; avisadas, el juego las pide por el mismo nombre)
  if(codificadas&&Object.keys(codificadas).length&&e.ext==='png'){e.ext='webp';formato.aWebp=true;for(const f of C.I.niveles){const ni=Math.ceil(Math.ceil(M.cols/f)/B);e.b[f]=String(e.b[f]||'').split(',').map((v,idx)=>{if(!v||v.includes('.'))return v;const v2=v+'.png';anotar(C,id,`${id}-${f}-${idx%ni}-${Math.floor(idx/ni)}`,v2,out);return v2;}).join(',');}}
  const moda=e.ext==='png';
  for(const {f,i,j} of tocadas(M,r.x0,r.y0,r.x1,r.y1,C.I.niveles,B)){const vs=String(e.b[f]||'').split(','),ni=Math.ceil(Math.ceil(M.cols/f)/B),nj=Math.ceil(Math.ceil(M.rows/f)/B);while(vs.length<ni*nj)vs.push('');
    const T=baldosaDe(M,f,i,j,moda,B);let hay=false;for(let k=3;k<T.rgba.length;k+=4)if(T.rgba[k]){hay=true;break;}
    let v='';if(hay){const del=!moda&&codificadas?.[`${f}-${i}-${j}`];let buf;
     if(del){buf=del;formato.editor++;}else{const pal=moda?paletaDe(T.rgba):null;buf=pal?pngPaleta(T.tc,T.tr,pal.d,pal.paleta):pngRGBA(T.tc,T.tr,T.rgba);formato.png++;}
     const h8=createHash('sha1').update(buf).digest('hex').slice(0,8);v=del?h8+'.webp':moda?h8:h8+'.png';/* (la del editor dice «.webp»: quien cargó el índice antes de que la pieza pasara a WebP la pide igual por su nombre) *//* (otro formato que el de su pieza: lo dice la versión) */writeFileSync(path.join(dir,nombre(C,e,id,f,i,j,v)),buf);}
    else formato.vacias++;
    const idx=j*ni+i;if(vs[idx]!==v){if(vs[idx])C.retirar.push([Date.now(),id,f,idx,vs[idx],nombre(C,e,id,f,i,j,vs[idx])]);vs[idx]=v;anotar(C,id,`${id}-${f}-${i}-${j}`,v,out);}
    e.b[f]=vs.join(',');}
  if(C.registro.length>AVISOS.registro)C.registro.splice(0,C.registro.length-AVISOS.registro);
  if(out.length)guardarIndice(C);return {m:C.I.marca,c:out,formato};}
 // (el índice al disco, a lo sumo cada guardarCada: escrito aparte y cambiado de nombre —nunca queda a medias—)
 function guardarIndice(C){if(C.guardando)return;C.guardando=setTimeout(()=>{C.guardando=null;escribirIndice(C);},AVISOS.guardarCada);C.guardando.unref?.();}
 function escribirIndice(C){const f=path.join(C.dir,'baldosas.json');writeFileSync(f+'.tmp',JSON.stringify(C.I));renameSync(f+'.tmp',f);}
 // (borrar lo retirado hace más de gracia, si su baldosa no volvió a esa versión)
 function barrer(C,ahora=Date.now()){const dir=path.join(C.dir,BALDOSAS.carpeta);let n=0;
  while(C.retirar.length&&ahora-C.retirar[0][0]>=gracia){const [,id,f,idx,v,arch]=C.retirar.shift();const e=C.I.piezas[id];if(e&&String(e.b[f]||'').split(',')[idx]===v)continue;
   try{const t=statSync(path.join(dir,arch)).size;unlinkSync(path.join(dir,arch));C.borradas++;C.bytesBorrados+=t;n++;}catch{}}
  return n;}
 // (al cargar una ciudad: lo que su índice no nombra —y los originales de piezas que ya no están—, fuera)
 function barrerHuerfanas(C){const dir=path.join(C.dir,BALDOSAS.carpeta),vivas=new Set();let n=0,bytes=0;
  for(const [id,e] of Object.entries(C.I.piezas||{}))for(const f of C.I.niveles){const ni=Math.ceil(Math.ceil(e.cols/f)/C.I.lado);String(e.b[f]||'').split(',').forEach((v,idx)=>{if(v)vivas.add(nombre(C,e,id,f,idx%ni,Math.floor(idx/ni),v));});}
  const quita=f=>{try{bytes+=statSync(f).size;unlinkSync(f);n++;}catch{}};
  if(existsSync(dir))for(const a of readdirSync(dir))if(/\.(png|webp)$/.test(a)&&!vivas.has(a))quita(path.join(dir,a));
  const md=path.join(dir,'maestros');if(existsSync(md))for(const a of readdirSync(md)){const id=a.replace(/\.rgba\.z$/,'');if(!C.I.piezas?.[id])quita(path.join(md,a));}
  C.borradas+=n;C.bytesBorrados+=bytes;C.huerfanas={archivos:n,bytes};return C.huerfanas;}
 const reloj=setInterval(()=>{for(const C of ciudades.values())barrer(C);},barrerCada);reloj.unref?.();
 // (una pared guardada → sus RGBA y su máscara, en el tamaño de su parte; borrada u otra huella: todo transparente)
 const rgbaDe=(parte,r)=>{const n=parte.cols*parte.rows,o=new Uint8Array(n*4);if(!r||r.h!==parte.h||r.cols!==parte.cols||r.rows!==parte.rows)return o;const g=deTexto(r.t,r.cols,r.rows);if(!g)return o;
  const pal=paletaDeTexto(r.t);/* (la paleta de esa pared) */for(let k=0;k<n;k++){const c=pal[g.d[k]];if(!g.d[k]||!c)continue;o[k*4]=parseInt(c.slice(1,3),16);o[k*4+1]=parseInt(c.slice(3,5),16);o[k*4+2]=parseInt(c.slice(5,7),16);o[k*4+3]=255;}return o;};
 // (lo que vale en una pared: lo libre si lo tiene —con su huella y su tamaño—, si no lo de paleta. servidor/pintura.mjs «lo libre, por pared»)
 const fuente=(pa,r,l)=>l&&l.h===pa.h&&l.cols===pa.cols&&l.rows===pa.rows&&l.rgba.length===pa.cols*pa.rows*4?l.rgba:rgbaDe(pa,r);
 async function preparar(carpeta){let C=ciudad(carpeta);if(!piezasDe)return C;if(preparando.has(carpeta))return preparando.get(carpeta);
  const clave=carpeta.replace('-','|'),pr=(async()=>{const Z=await piezasDe(clave);if(!Z)return C;
   if(C&&(C.I.base==null||C.I.base===Z.version)&&(C.I.px??.05)===GRAFITI.px){/* (de otra densidad —el píxel de 5 cm—: se rehace) */C.porPared??=Z.porPared;if(!C.huerfanas)barrerHuerfanas(C);return C;}/* (sin base: lo dejó una medición) */
   const guardadas=pintura?.()?.leer(clave)?.paredes||{},libres=pintura?.()?.libres?.(clave)||{},t=performance.now();
   // (2026-12-10, con el píxel de 1 cm: sólo la pieza que tiene algo pintado lleva su imagen —todas juntas, vacías, eran unos 3 GB—; la vacía
   // va al índice sin baldosas ni original, y su original nace al pintarla —maestroDe—)
   const piezas=Z.piezas.map(P=>{let rgba=null;for(const pa of P.partes){const g=guardadas[pa.numero],l=libres[pa.numero];if(!g&&!l)continue;const o=fuente(pa,g,l);
     for(let f=0;f<pa.rows;f++)for(let c=0;c<pa.cols;c++){const l=f*pa.cols+c;if(o[l*4+3]){rgba??=new Uint8Array(P.cols*P.rows*4);rgba.set(o.subarray(l*4,l*4+4),((pa.f0+f)*P.cols+pa.c0+c)*4);}}}
    return {id:P.id,lote:P.lote,cols:P.cols,rows:P.rows,rgba,muro:P.muro,u0:P.u0,vb:P.vb};});
   const I=await escribirBaldosasColor(datos,clave,piezas,{maestros:true,codificar:async()=>{throw Error('lo pintado en el juego no pasa de 255 colores');}});
   ciudades.delete(carpeta);C=ciudad(carpeta);C.I.base=Z.version;C.porPared=Z.porPared;C.msPreparar=Math.round(performance.now()-t);
   escribirIndice(C);barrerHuerfanas(C);return C;})().finally(()=>preparando.delete(carpeta));
  preparando.set(carpeta,pr);return pr;}
 function alPintar(clave,numeros){const C=ciudades.get(carpetaCiudad(clave));if(!C?.porPared||!pintura)return [];const B=pintura(),out=[];
  const r=B.paredes(clave,numeros.filter(n=>C.porPared.has(String(n))))?.paredes||{};
  for(const n of numeros){const pa=C.porPared.get(String(n));if(!pa)continue;const o=fuente(pa,r[n],B.libreDe?.(clave,n));
   try{out.push(...pintar(clave,pa.pieza,{x:pa.c0,y:pa.f0,w:pa.cols,h:pa.rows,rgba:o,mascara:pa.mascara}).c);}catch(e){out.push(['error',String(e?.message||e)]);}}
  return out;}
 // (para medir: lo del disco de una ciudad)
 const estado=carpeta=>{const C=ciudades.get(carpeta);return C?{marca:C.I.marca,desde:C.desde,retirar:C.retirar.length,borradas:C.borradas,bytesBorrados:C.bytesBorrados,huerfanas:C.huerfanas||null}:null;};
 return {escribe,ciudad,preparar,alPintar,cambios,cambiosCerca,pintar,pintarLibre,barrer:carpeta=>{const C=ciudades.get(carpeta);return C?barrer(C):0;},estado,cerrar(){clearInterval(reloj);for(const C of ciudades.values())if(C.guardando){clearTimeout(C.guardando);C.guardando=null;escribirIndice(C);}},marca:carpeta=>ciudad(carpeta)?.I.marca??null};}
