// EL CUPO DE BALDOSAS (2026-12-10, Miguel: «cuando alguien entra a jugar, que se le den como máximo cuatro baldosas para que pinte lo que
// quiera; y si quiere agregar una quinta, sexta, se le cobre… que necesite monedas»). La pintura de cada fachada viaja en BALDOSAS de
// BALDOSA.lado píxeles (servidor/pieles.mjs; las líneas rojas de la obra, views/demo/obra.js), contadas desde la esquina de arriba a la
// izquierda de su PIEZA —la fachada entera de un edificio, o una pared de casa sola—. Cada jugador tiene, por ciudad, CUPO.gratis baldosas;
// desde ahí compra cupo para siempre, CUPO.precio cada una (servidor/pintura.mjs, comprarCupo).
//  · cuenta lo PUBLICADO: cada baldosa del detalle fino que toca algo pintado de una pared de afuera de una obra suya publicada; mientras
//    pinta, no —al publicar, el servidor mira que le alcance—. Repintar dentro de lo suyo no gasta; borrar, libera.
//  · lo de adentro no va en baldosas y no cuenta; los carros tampoco (lo suyo se guarda en el navegador).
//  · si dos tocan la misma baldosa —cada uno en su pared, dentro del mismo cuadro—, a cada uno le cuenta.
// LOS VALORES SON UNA PROPUESTA DE CLAUDE, sin probar con jugadores. Puro.
import {lienzoDeDiseno} from './murales.js';
import {deTexto} from './grafiti.js';
import {dinero} from './moneda.js';

export const BALDOSA={lado:128};
export const CUPO={gratis:4,precio:5000};

// dónde cae cada pared de afuera en su pieza: numero → {pieza, c0, f0}, como servidor/rutas.mjs piezasDe y views/demo/pintar.js enPieza.
// P: {bp, paredes: Map(numero → pared)}; una vez por plano.
const lugares=new WeakMap();
export function lugaresEnPiezas(P){let L=lugares.get(P);if(L)return L;L=new Map();const fach=new Map();
 for(const w of P.paredes.values()){if(w.clase!=='exterior'||w.lote==null)continue;if(typeof w.lote!=='number'||w.plano){L.set(String(w.numero),{pieza:String(w.numero),c0:0,f0:0});continue;}
  const k=w.lote+'-'+w.codigo;(fach.get(k)||fach.set(k,[]).get(k)).push(w);}
 for(const [k,ws] of fach){const Z=lienzoDeDiseno(P.bp,ws);for(const pa of Z.partes)L.set(String(pa.numero),{pieza:'F'+k,c0:pa.c0,f0:pa.f0});}
 lugares.set(P,L);return L;}

export const claveBaldosa=(pieza,i,j)=>pieza+':'+i+':'+j;
// las baldosas que toca lo pintado de una pared (g: {cols, rows, d}) desde su lugar en la pieza; las suma a `out`
export function baldosasDeGrilla(lugar,g,out=new Set(),lado=BALDOSA.lado){if(!lugar||!g)return out;const {cols,rows,d}=g;
 for(let f=0;f<rows;f++){const j=Math.floor((lugar.f0+f)/lado),o=f*cols;let c=0;
  while(c<cols){if(!d[o+c]){c++;continue;}const i=Math.floor((lugar.c0+c)/lado);out.add(claveBaldosa(lugar.pieza,i,j));c=(i+1)*lado-lugar.c0;}}/* (en cuanto una fila toca una baldosa, salta a la siguiente) */
 return out;}
// lo mismo desde lo guardado ({cols, rows, t})
export const baldosasDeTexto=(lugar,s,out=new Set())=>{const g=s?.t?deTexto(s.t,s.cols,s.rows):null;return g?baldosasDeGrilla(lugar,g,out):out;};
// ¿le alcanza? → null, o la razón con lo que le falta
export function razonDeCupo(usadas,cupo){if(usadas<=cupo)return null;const f=usadas-cupo;
 return `Tu obra usa ${usadas} baldosas y tu cupo es de ${cupo}: te ${f===1?'falta 1':`faltan ${f}`} (${dinero(f*CUPO.precio)}).`;}
