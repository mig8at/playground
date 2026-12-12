// LOS GANCHOS DE PRUEBA (window.__demo, __inicio, __personaje, __carro; ?aristas=1): existen en desarrollo y, compilando con VITE_GANCHOS=1,
// en una imagen de PRUEBA del servidor de producción (2026-12-12, para correr los recorridos —harness/recorridos— contra el contenedor:
// docker build --build-arg GANCHOS=1). La imagen de producción se compila sin ellos (game/Dockerfile, GANCHOS=0).
export const GANCHOS=import.meta.env.DEV||import.meta.env.VITE_GANCHOS==='1';
