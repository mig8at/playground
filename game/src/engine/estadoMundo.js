/* EL ESTADO DEL MUNDO (2026-11-22, Miguel: «que se pueda abrir y cerrar una ventana y se guarde el estado, al igual que una
   puerta; eso va a servir luego en el modo multijugador»). Lo que cambia un jugador y tiene que quedar —y, en multijugador,
   verlo los demás—, como DATOS: un mapa por tipo, de una clave fija a su valor. Puro: no sabe del 3D ni de dónde se guarda
   (lib/estadoGuardado.js lo guarda en el navegador; un servidor repartiría estos mismos cambios entre jugadores).
   · puertas: clave de la puerta (su lugar: puertaClave) → true si está abierta (las cerradas no se anotan: es lo de fábrica);
   · ventanas: clave de la ventana (lote:piso:ventana, la del paño —town3d—) → true si está abierta (de fábrica, cerradas).
   cambiar(estado, tipo, clave, valor) devuelve el cambio {tipo, clave, valor, t} —lo que se mandaría por la red— o null si
   no cambió nada. */
//   · vehiculos: id del carro (engine/concesionario.js, 'L{lote}:{n}') → true si es del jugador (2026-11-26: la primera compra del juego);
//   · saldo: la plata del jugador, un número (hasta el 2026-12-06; desde entonces la plata y los carros viven en el servidor).
export const TIPOS=['puertas','ventanas','vehiculos'];
export const crearEstado=()=>Object.fromEntries(TIPOS.map(t=>[t,{}]));
// (la clave de una puerta: su lugar al centímetro —el centro de la hoja y la altura del piso—; el mismo plano da la misma)
export const puertaClave=p=>`${p.cx.toFixed(2)},${p.cz.toFixed(2)},${p.cy.toFixed(1)}`;
export function cambiar(E,tipo,clave,valor){if(!E[tipo])throw Error('tipo de estado desconocido: '+tipo);const antes=!!E[tipo][clave];if(antes===!!valor)return null;
 if(valor)E[tipo][clave]=true;else delete E[tipo][clave];return {tipo,clave,valor:!!valor,t:Date.now()};}
export const abiertas=(E,tipo)=>Object.keys(E?.[tipo]||{});
// (lo que llega de afuera —lo guardado, otro jugador— se acepta sólo si tiene la forma: tipos conocidos y valores true)
export function leerEstado(o){const E=crearEstado();for(const t of TIPOS)for(const [k,v] of Object.entries(o?.[t]||{}))if(v===true&&typeof k==='string'&&k.length<80)E[t][k]=true;
 // (el saldo: un número finito y no negativo)
 if(Number.isFinite(o?.saldo)&&o.saldo>=0)E.saldo=o.saldo;
 return E;}
