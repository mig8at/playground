// LAS DIVISIONES QUE PONE QUIEN VIVE AHÍ (2026-11-24, Miguel: «ahora haz que las divisiones del apartamento se puedan agregar»; el
// departamento se entrega abierto —engine/duplex.js abrirDepartamentos— y «será decisión del usuario agregar divisiones»). Una división es
// un tabique recto, de DIVISION.espesor, del piso al cielo raso, dentro de su departamento: {x0, z0, x1, z1} sobre el plano, a lo largo de
// x o de z, con sus puntas en la grilla de DIVISION.paso m. Cada una da dos paredes pintables —una por cara— como las de un cuarto
// (engine/muros.js), con su número de 10 cifras: el del edificio y el piso de su departamento y la pared 800 + 2·k (+1 la otra cara).
// Puro: lo usan el juego (trazar, dibujar, chocar) y el servidor (validar lo que se pinta).
import {ALTURA} from './medidas.js';

export const DIVISION={espesor:.12,paso:.25,largoMin:.6,max:24,primera:800};
const r3=v=>Math.round(v*1000)/1000,dos=(n,k)=>String(n).padStart(k,'0');
const snap=v=>Math.round(v/DIVISION.paso)*DIVISION.paso;

// La planta de un departamento: sus zonas (los cuartos abiertos de la unidad), para saber si una división cae adentro.
export function plantaDe(L,nivel,unidad){return (L?.levels?.[nivel]?.rooms||[]).filter(q=>q.unit===unidad).map(q=>({x:q.x,y:q.y,w:q.w,h:q.h}));}
const dentro=(P,x,z,m=.001)=>P.some(r=>x>=r.x-m&&x<=r.x+r.w+m&&z>=r.y-m&&z<=r.y+r.h+m);

// Un trazo del jugador (dos puntos sobre el piso) → la división, o {razon} si no se puede: se alinea al eje que más se mueve, sus puntas
// van a la grilla y tiene que caer entera dentro del departamento.
export function trazarDivision(planta,a,b){let x0=snap(a.x),z0=snap(a.z),x1=snap(b.x),z1=snap(b.z);
 if(Math.abs(x1-x0)>=Math.abs(z1-z0))z1=z0;else x1=x0;if(x1<x0||z1<z0)[x0,z0,x1,z1]=[x1,z1,x0,z0];
 const largo=Math.hypot(x1-x0,z1-z0);if(largo<DIVISION.largoMin)return {razon:`Una división mide al menos ${DIVISION.largoMin} m.`};
 const n=Math.max(2,Math.ceil(largo/.25));for(let i=0;i<=n;i++){const t=i/n;if(!dentro(planta,x0+(x1-x0)*t,z0+(z1-z0)*t))return {razon:'La división tiene que quedar dentro del departamento.'};}
 return {x0:r3(x0),z0:r3(z0),x1:r3(x1),z1:r3(z1)};}

// ¿Esta lista de divisiones es válida para ese departamento? (lo que revisa el servidor antes de guardarla)
export function validarDivisiones(planta,lista){if(!Array.isArray(lista))return 'Las divisiones son una lista.';if(lista.length>DIVISION.max)return `A lo sumo ${DIVISION.max} divisiones por departamento.`;
 for(const d of lista){if(![d?.x0,d?.z0,d?.x1,d?.z1].every(Number.isFinite))return 'Una división no tiene sus puntas.';const t=trazarDivision(planta,{x:d.x0,z:d.z0},{x:d.x1,z:d.z1});if(t.razon)return t.razon;if(t.x0!==r3(d.x0)||t.z0!==r3(d.z0)||t.x1!==r3(d.x1)||t.z1!==r3(d.z1))return 'Una división no está en la grilla.';}
 return null;}

// Las dos paredes de cada división. base: {lote, nivel, unidad, prefijo (las 7 primeras cifras: cuadra, edificio y piso), y0 (el piso)}.
export function paredesDeDivisiones(base,lista){const out=[],H=ALTURA.cieloRaso;
 (lista||[]).forEach((d,k)=>{const horiz=Math.abs(d.z1-d.z0)<1e-6,largo=r3(Math.hypot(d.x1-d.x0,d.z1-d.z0)),c={x:r3((d.x0+d.x1)/2),z:r3((d.z0+d.z1)/2)};
  for(const s of [1,-1]){const n=horiz?[0,s]:[s,0],lado=horiz?(s>0?'N':'S'):(s>0?'W':'E');/* (lado: de qué lado del cuarto queda la cara, como las paredes de un cuarto: la cara que mira al sur es la pared norte del espacio de ese lado) */
   out.push({id:`L${base.lote}-P${base.nivel}-D${k}-${s>0?'a':'b'}`,numero:base.prefijo+dos(DIVISION.primera+2*k+(s>0?0:1),3),clase:'interior',tipo:'division',lote:base.lote,nivel:base.nivel,cuarto:null,unidad:base.unidad,division:k,lado,
    ancho:largo,alto:H,huecos:[],c,n,y0:base.y0,sale:DIVISION.espesor/2,color:null,nombre:`División ${k+1}, cara ${s>0?'a':'b'}`});}});
 return out;}
// Las cajas de las divisiones para el 3D y el choque: {x, z (centro), w (a lo largo de x), d (a lo largo de z)}.
export const cajasDeDivisiones=lista=>(lista||[]).map(d=>{const horiz=Math.abs(d.z1-d.z0)<1e-6;return {x:(d.x0+d.x1)/2,z:(d.z0+d.z1)/2,w:horiz?Math.abs(d.x1-d.x0)+DIVISION.espesor:DIVISION.espesor,d:horiz?DIVISION.espesor:Math.abs(d.z1-d.z0)+DIVISION.espesor};});
