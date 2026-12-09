// LAS PLACAS DE DIRECCIÓN, EN 2D (2026-11-26, al sacar las texturas del mapa): la hoja de texto de PORLAMINA placas —cada una PX × PY píxeles:
// la vía arriba, «CALLE 7», y el número grande abajo, «# 21-52», azul sobre blanco hueso con su borde—. La usa el catálogo (sección
// Placas) y, con TEXTURAS_MAPA.placas en true, el mapa (plano3d.js). Sin three.js.
export const PX=256,PY=100,COLS=8,FILAS=40,PORLAMINA=COLS*FILAS,AZUL='#1d3a5c',FONDO='#f7f3e8';
export function hojaDePlacas(L){const filas=Math.ceil(L.length/COLS),cv=document.createElement('canvas');cv.width=COLS*PX;cv.height=filas*PY;const c=cv.getContext('2d');
 L.forEach((p,i)=>{const x=(i%COLS)*PX,y=Math.floor(i/COLS)*PY,r=14;c.fillStyle=AZUL;c.beginPath();c.roundRect(x+2,y+2,PX-4,PY-4,r);c.fill();c.fillStyle=FONDO;c.beginPath();c.roundRect(x+8,y+8,PX-16,PY-16,r-5);c.fill();
  c.fillStyle=AZUL;c.textAlign='center';c.textBaseline='middle';c.font='700 22px "Helvetica Neue",Arial,sans-serif';c.fillText(String(p.via||'').toUpperCase(),x+PX/2,y+28,PX-34);
  c.fillRect(x+30,y+42,PX-60,2);c.font='800 40px "Helvetica Neue",Arial,sans-serif';c.fillText(p.numero||'',x+PX/2,y+70,PX-34);});
 return cv;}
