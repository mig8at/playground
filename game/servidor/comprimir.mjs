// COMPRIMIR LO QUE SE MANDA (2026-12-10, Miguel: «gzip»): lo pintado viaja por tramos —un degradado con trama son miles— y repite mucho;
// comprimido baja hasta 18 veces (una pared elaborada de 4 × 3 m: 13 KB → 0,7 KB). mandar(req, res, status, cuerpo, cabeceras) lo comprime
// con gzip si quien pide lo acepta y pasa de COMPRIMIR.desde bytes; si no, va tal cual. Lo usan las respuestas de la pintura
// (servidor/pintura.mjs atender) y el índice de las baldosas (servidor/pieles.mjs). (Las baldosas mismas ya son PNG o WebP: no se tocan.)
import {gzipSync} from 'node:zlib';
export const COMPRIMIR={desde:1024,nivel:6};
export const aceptaGzip=req=>/\bgzip\b/.test(String(req?.headers?.['accept-encoding']||''));
export function mandar(req,res,status,cuerpo,cabeceras={}){let b=Buffer.isBuffer(cuerpo)?cuerpo:Buffer.from(String(cuerpo));res.statusCode=status;for(const [k,v] of Object.entries(cabeceras))res.setHeader(k,v);res.setHeader('Vary','Accept-Encoding');
 if(b.length>=COMPRIMIR.desde&&aceptaGzip(req)){b=gzipSync(b,{level:COMPRIMIR.nivel});res.setHeader('Content-Encoding','gzip');}
 res.setHeader('Content-Length',b.length);res.end(b);return b.length;}
