// COMPRAR MONEDAS: el saldo de abajo abre la tienda; las monedas del día; comprar un Puñado con el pago simulado; Esc cierra.
export const titulo='Comprar monedas';
export const descripcion='Abre sus monedas desde el saldo, ve las del día, compra un Puñado (pago de prueba) y cierra con Esc.';
const pesos=t=>+String(t||'').replace(/[^\d]/g,'');
export async function recorrer(J){
 await J.paso('Abre la ciudad',()=>J.entrar());
 const antes=await J.paso('Mira su saldo',async()=>{await J.esperar(`document.querySelector('.monedas-btn')`,{ms:20000,que:'el saldo'});return J.texto('.monedas-btn');});
 await J.paso('Toca el saldo y se abre la tienda',async()=>{await J.clic('.monedas-btn');await J.esperar(`document.querySelector('.monedas .total')`,{que:'la tienda de monedas'});
  const t=await J.texto('.monedas');if(!/Monedas del día/.test(t))throw Error('no muestra las monedas del día');return J.texto('.monedas .dia .fila b');});
 await J.paso('Compra un Puñado',async()=>{await J.clic({texto:'Puñado'});await J.esperar(`/Compraste/.test(document.querySelector('.monedas .aviso')?.textContent||'')`,{que:'«Compraste…»'});
  const d=await J.texto('.monedas-btn');if(pesos(d)-pesos(antes)!==20000)throw Error(`el saldo pasó de ${antes} a ${d}`);return `${antes} → ${d}`;});
 await J.paso('Cierra con Esc',async()=>{await J.tecla('Escape');await J.esperar(`!document.querySelector('.monedas')`,{ms:3000,que:'que se cierre'});});}
