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

// EN EL DRON, POR TAMAÑO EN PANTALLA (2026-11-26, Miguel: «antes el dron»): desde arriba la niebla va tan lejos (de 235 a 1.018 m) que los
// pasos de la niebla casi nunca entran, y las plantas son la mitad del cuadro. En el dron, el nivel de una planta lo da cuánto mide en la
// pantalla: entera mientras mide más de PANTALLA.px[0] píxeles de alto, y un paso más liviana bajo cada uno de los otros (el último, el
// cartel). A pie no se usa —ahí manda la niebla, para que no se vea el cambio al caminar—; ni para los edificios, cuya caja de lejos sí se
// notaría desde arriba. DemoView lo prende al despegar (detallePorPantalla) y lo apaga al aterrizar (null).
// (60/30/15: comparado en fotos desde el dron contra todo entero —90/45/22 ya alisaba los árboles de media distancia—)
export const PANTALLA={px:[60,30,15],vuelve:1.15,activa:null};
export function detallePorPantalla(op){PANTALLA.activa=op?{alto:op.alto||720,fov:op.fov||72}:null;}
// (cuántos píxeles de alto mide algo de `h` m a `d` m, con la cámara de PANTALLA.activa)
export function pixelesDe(h,d){const a=PANTALLA.activa;return a?h*a.alto/(2*Math.tan(a.fov*Math.PI/360)*Math.max(.1,d)):Infinity;}
// (el nivel por píxeles, viniendo de `antes`, con margen: baja un paso al pasar por debajo de su umbral, y vuelve sólo pasando vuelve × él)
export function nivelPorPixeles(px,antes=0,max=PANTALLA.px.length){const U=PANTALLA.px;let k=Math.min(antes,max);
 while(k<max&&px<U[k])k++;while(k>0&&px>U[k-1]*PANTALLA.vuelve)k--;return k;}

// LA GENTE, POR SU TAMAÑO EN PANTALLA (2026-11-29, la medida de cuántos personajes aguanta la ciudad: la oclusión ya esconde a dos de cada
// tres, y el costo queda en los que se ven —cada uno entero, unos 17.500 triángulos, hasta los 182 m donde empieza el paso de la niebla—).
// Con GENTE_DETALLE.on, una persona baja un paso cuando mide en la pantalla menos de cada umbral de `px` (de alto, en píxeles), también a pie:
// a 48 px de alto una persona es una figura chica y su malla al 45 % no cambia de silueta como la copa de un árbol. APAGADO de fábrica: la
// regla de Miguel del 2026-11-24 es que a pie el detalle sólo baja dentro de la niebla; se prende con ?genteDetalle=1 para comparar y decidir.
export const GENTE_DETALLE={on:false,px:[48,24,12],vuelve:1.15,alto:1.75};
export function nivelDeGente(d,antes,max,cam){let k=nivelDetalle(d,antes||0,max);if(!GENTE_DETALLE.on||!cam?.alto)return k;
 const G=GENTE_DETALLE,px=G.alto*cam.alto/(2*Math.tan((cam.fov||72)*Math.PI/360)*Math.max(.1,d));let q=Math.min(antes||0,max);while(q<max&&px<G.px[q])q++;while(q>0&&px>G.px[q-1]*G.vuelve)q--;return Math.max(k,q);}
