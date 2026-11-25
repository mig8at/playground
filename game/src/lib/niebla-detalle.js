// EL DETALLE SE REDUCE SÓLO DENTRO DE LA NIEBLA (2026-11-24, Miguel: «ahorita en el juego hay como una distancia para nerfear o reducir la
// cantidad de polígonos de árboles y cosas así. Me gustaría que eso solo pasara después del umbral de donde se empieza a generar la neblina…
// no en la parte visible, porque sí se ve feo cuando uno va caminando y cambia de repente la forma del árbol… entre el verde y el blanco
// debería estar toda la parte de reducir la cantidad de polígonos, y de forma progresiva hacia afuera»).
// Todo lo que cambia de detalle por distancia —las plantas (nature3d), los árboles de las casas (casas3d), la caja de lejos de los edificios
// (downtown3d) y las personas (characters3d)— mira estos umbrales: el paso k entra donde la niebla ya tapa PASOS[k-1] de lo que hay detrás
// (con la niebla de día a pie, 45 a 240 m: 70 % → 182 m, 80 % → 201 m, 90 % → 220 m), y en fog.far ya no se dibuja nada. Más acá del
// primero, todo va entero. DemoView los pone al cambiar la niebla (detalleConNiebla); vuelve al nivel de antes más acá de VUELVE × el
// umbral, para no titilar en el borde.
export const NIEBLA_DETALLE={near:45,far:240,pasos:[.7,.8,.9],vuelve:.95};
export function detalleConNiebla(near,far){if(!(far>near))return;NIEBLA_DETALLE.near=near;NIEBLA_DETALLE.far=far;}
// (la distancia del paso k —1, 2, 3—; el 0 es entero)
export function umbralDetalle(k){const N=NIEBLA_DETALLE;if(k<=0)return 0;return N.near+N.pasos[Math.min(k,N.pasos.length)-1]*(N.far-N.near);}
// (el nivel para la distancia d, viniendo del nivel `antes`, con margen; hasta `max`)
export function nivelDetalle(d,antes=0,max=NIEBLA_DETALLE.pasos.length){let k=Math.min(antes,max);
 while(k<max&&d>umbralDetalle(k+1))k++;while(k>0&&d<umbralDetalle(k)*NIEBLA_DETALLE.vuelve)k--;return k;}
