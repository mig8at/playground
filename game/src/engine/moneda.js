// LA MONEDA DEL JUEGO (2026-11-29, Miguel: «sigue como consideres mejor»; la propuesta: se gana pintando la calle y recibiendo votos, y con
// ella se compran más propiedades). Todo sale de MONEDA, para cambiarlo en un lugar. LOS VALORES SON UNA PROPUESTA DE CLAUDE, sin probar con
// jugadores: con el precio base de engine/propiedades.js (área × 1.000), un departamento chico —unos 24 m²— cuesta lo que 16 paredes.
//  · (hasta el 2026-12-10 publicar una pared pública pagaba porPared, 1.500, una vez cada 24 h; Miguel: «se le den como máximo cuatro baldosas
//    para que pinte lo que quiera… y si quiere una quinta, se le cobre». Desde entonces pintar no paga: el espacio se mide en baldosas
//    —engine/cupo.js— y el cupo de más se compra con monedas)
//  · porLike: lo que recibe el autor por cada «me gusta» (y lo pierde si se lo quitan); sólo cuentan los de jugadores con cuenta —un nombre
//    con clave—: que votarse con nombres inventados no pague;
//  · lo de adentro (privado) no paga: nadie lo ve. Dejar una propiedad no devuelve lo pagado.
// El saldo es la suma de los movimientos (servidor/pintura.mjs): nada se guarda como un número suelto que se pueda desfasar. Puro.
export const MONEDA={porLike:500,simbolo:'$',inicial:100000};
// (inicial —2026-12-06, Miguel: «hazlo así», un saldo de inicio para el primer carro—: lo que tiene cada jugador en cada ciudad antes de
// cualquier movimiento; el saldo es inicial + la suma de sus movimientos —servidor/pintura.mjs—)
export const dinero=n=>MONEDA.simbolo+' '+Math.round(n||0).toLocaleString('es-CO');
// ¿alcanza para comprar? → null si sí, o la razón
export const razonParaNoComprar=(precio,saldo)=>!(precio>0)?'Esa propiedad no se vende.':saldo<precio?`Te faltan ${dinero(precio-saldo)}: cuesta ${dinero(precio)} y tienes ${dinero(saldo)}.`:null;
