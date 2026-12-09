/* Las entradas de los lugares de la ciudad (2026-11-22: salieron de botin.js y guaridas.js —el juego de policías y
   ladrones, borrado el 2026-12-05— porque las usan las viviendas —viviendas.js—).
   · casaAMundo(h): el plano de una casa (hogar.js: u a lo ancho del frente, v desde el frente) llevado al mundo. */

export function casaAMundo(h){const P0=h.spec?.hogar,Wc=P0?.W??h.w,Dc=P0?.D??h.d,f=h.frente,dF=Dc-h.d/2;
 return (u,v)=>f==='S'?[h.x-Wc/2+u,h.z+dF-v]:f==='N'?[h.x+Wc/2-u,h.z-dF+v]:f==='W'?[h.x-dF+v,h.z-Wc/2+u]:[h.x+dF-v,h.z+Wc/2-u];}
