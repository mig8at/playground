// ENTRAR Y MOVERSE: una persona nueva abre la ciudad, recibe su apartamento de entrada y sus monedas, camina con W y despega y aterriza con V.
export const titulo='Entrar y moverse';
export const descripcion='Abre Bogotá con un nombre nuevo, recibe su apartamento y sus monedas, camina con W y vuela con V.';
export async function recorrer(J){
 await J.paso('Abre la ciudad',async()=>{await J.entrar();return J.ver(`document.title`);});
 await J.paso('Recibe su apartamento de entrada y sus monedas',async()=>{await J.esperar(`/Tu apartamento/.test(document.querySelector('.mi-propiedad')?.textContent||'')&&document.querySelector('.mi-propiedad .monedas-btn')`,{ms:20000,que:'su apartamento y su saldo abajo a la izquierda'});
  return J.texto('.mi-propiedad');});
 await J.paso('Camina hacia adelante con W',async()=>{const a=await J.json(`return {x:__demo.player.x,z:__demo.player.z};`);await J.sostener('KeyW',1500);
  const b=await J.json(`return {x:__demo.player.x,z:__demo.player.z};`),d=Math.hypot(b.x-a.x,b.z-a.z);if(d<1)throw Error(`no se movió (${d.toFixed(2)} m)`);return `${d.toFixed(1)} m`;});
 // (en el aire: la cámara sube; al aterrizar, vuelve a la altura de los ojos)
 const y0=await J.ver('__demo.camera.position.y');
 await J.paso('Despega con V',async()=>{await J.tecla('KeyV');await J.espera(2500);const y=await J.ver('__demo.camera.position.y');if(!(y-y0>5))throw Error(`la cámara subió ${(y-y0).toFixed(1)} m`);return `subió ${(y-y0).toFixed(0)} m`;});
 await J.paso('Aterriza con V',async()=>{await J.tecla('KeyV');await J.espera(2500);const y=await J.ver('__demo.camera.position.y');if(Math.abs(y-y0)>1.5)throw Error(`la cámara quedó a ${(y-y0).toFixed(1)} m de donde estaba`);});}
