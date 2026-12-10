// MI PALETA (2026-12-10, Miguel: «que cada quien cree su propia paleta de colores… y que uno pueda agregarlo a una paleta»): los colores
// de quien pinta, guardados en este navegador. Es la paleta con que arranca un mural nuevo (engine/murales.js componerConPaleta); al
// agregar, cambiar o quitar un color en la obra (views/demo/obra.js) se vuelve a guardar. [null, '#rrggbb'…], hasta PALETA_MAX lugares.
// Al principio, los 15 primeros colores de los grafitis: queda lugar para los propios.
import {GRAFITI,paletaValida} from '../engine/grafiti.js';
const CLAVE='mycity.miPaleta';
export const PALETA_INICIAL=GRAFITI.paleta.slice(0,16);
export function leerMiPaleta(){try{const p=JSON.parse(localStorage.getItem(CLAVE)||'null');if(paletaValida(p))return p.map(h=>h&&h.toLowerCase());}catch{}return PALETA_INICIAL.slice();}
export function guardarMiPaleta(p){try{if(paletaValida(p))localStorage.setItem(CLAVE,JSON.stringify(p));}catch{}}
