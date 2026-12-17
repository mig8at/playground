// LOS ÍCONOS DE LAS HERRAMIENTAS DE LA OBRA (2026-12-15): los mismos trazos de 24×24 en los botones del panel (components/PanelObra.vue) y en
// el cursor sobre la pared (views/demo/obra.js). Miguel: «si voy a usar el bote de pintura, que aparezca el botecito de pintura como para
// echar la pintura». Como en Paint, sólo el balde cambia el cursor (el lápiz y el borrador «generan ruido»: ahí basta el puntico; elegir
// baldosas, la cruz): el ícono con un contorno blanco, para que se vea sobre cualquier color de pared, y la punta del chorro como punto
// activo (PUNTA).
export const ICONO={elegir:'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM14 17.5l2.3 2.3 4.2-4.6',lapiz:'M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8zM13.5 7l3.5 3.5',
 borrador:'M8.5 20H20M4.6 14.6l8.8-8.8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L12 19.2a2.7 2.7 0 0 1-3.8 0l-3.6-3.6a.9.9 0 0 1 0-1zM9 10l5.6 5.6',
 // (el balde, VOLTEADO como el de Paint —2026-12-15, Miguel: «iban invertidos… guíate de Paint»—: vierte hacia la izquierda y, en vez de
 // la gota, un chorrito que sale del borde del bote; la punta del chorro es donde cae la pintura)
 balde:'M19 11l-6.5-6.5L5 12l6.5 6.5a1.4 1.4 0 0 0 2 0L19 13a1.4 1.4 0 0 0 0-2zM19 12H5M15 2.5l-2.5 2M4.6 13.4v6.1',
 mano:'M7 11V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.4-2.6L3.3 15a1.5 1.5 0 0 1 2.3-2L7 14.5',
 deshacer:'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',rehacer:'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
 grilla:'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'};
// (dónde cae la pintura, en el dibujo de 24×24: la punta del chorro del balde)
const PUNTA={balde:[4.6,20]};
const LADO=32,ESC=26/24,MARGEN=3;
const cache=new Map();
// cursorDe('balde') → el valor de CSS cursor: el ícono en 32×32 con la punta del chorro como punto activo. null si la herramienta no tiene
// cursor propio (el lápiz y el borrador: el puntico; elegir: la cruz; la mano: grab)
export function cursorDe(h){if(!PUNTA[h])return null;const k=h;if(cache.has(k))return cache.get(k);
 const d=ICONO[h],[px,py]=PUNTA[h],x=MARGEN+px*ESC,y=MARGEN+py*ESC,t=`translate(${MARGEN} ${MARGEN}) scale(${ESC})`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${LADO}" height="${LADO}" viewBox="0 0 ${LADO} ${LADO}"><g transform="${t}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#fff" stroke-width="4"/><path d="${d}" stroke="#1b1d22" stroke-width="1.8"/></g></svg>`;
 const v=`url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(x)} ${Math.round(y)}, crosshair`;cache.set(k,v);return v;}
