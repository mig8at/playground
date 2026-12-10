// QUIÉN PUEDE PINTAR CADA PARED (2026-11-29, Miguel: «dale» a la propuesta): la calle es de todos y lo propio es de su dueño.
//  · PÚBLICA: una pared de afuera de un edificio —fachadas, culatas, muros ciegos—: la pinta cualquiera (con la reserva y la protección de
//    siempre: engine/murales.js);
//  · DE UNA PROPIEDAD: las paredes de adentro de un departamento y TODAS las de una casa del monte (afuera, adentro, techo y terraza). Con
//    dueño, sólo él; sin dueño todavía, cualquiera —y al tomarla alguien, lo pintado ahí se borra—.
// La propiedad de una pared lleva el mismo identificador que el listado (engine/propiedades.js): «L<lote>-<unidad>» y «M<casa>».
// LA PRIMERA ES GRATIS (DUENOS.gratis): quien no tiene ninguna puede tomar un departamento; las demás se comprarán con la moneda del juego
// (todavía no existe: el servidor las niega). Puro: lo usan el servidor (servidor/pintura.mjs) y el juego.
export const DUENOS={gratis:1,claseGratis:'departamento'};
// EL LÍMITE POR CIUDAD (2026-12-06, Miguel: «hay que dejar un límite de compras por ciudad»): cuántas viviendas puede tener un jugador en una
// ciudad, contando la gratis. Lo hace cumplir el servidor (servidor/pintura.mjs tomar); el juego lo dice antes de ofrecer comprar.
export const LIMITES={viviendas:3};
export const razonDeLimite=mias=>mias>=LIMITES.viviendas?`Ya tienes ${LIMITES.viviendas} viviendas en esta ciudad: es el límite.`:null;
export const propiedadDePared=w=>!w?null:w.casa!=null?'M'+w.casa:w.clase==='interior'&&w.unidad!=null&&w.lote!=null?`L${w.lote}-${w.unidad}`:null;
export const claseDePropiedad=clave=>/^M\d+$/.test(clave)?'casa_monte':/^L\d+-\d+$/.test(clave)?'departamento':/^L\d+-CASA$/.test(clave)?'casa':null;/* (la casa de un lote, 2026-12-06) */
// ¿puede `usuario` pintar la pared w? duenos: {clave: usuario} (o un Map). → {ok} o {ok:false, razon:'ajena', dueno, propiedad}
export function puedePintar(w,usuario,duenos){const k=propiedadDePared(w);if(!k)return {ok:true,propiedad:null};const d=duenos instanceof Map?duenos.get(k):duenos?.[k];
 return !d||d===usuario?{ok:true,propiedad:k}:{ok:false,razon:'ajena',dueno:d,propiedad:k};}
// ¿puede tomar esta propiedad? mias: cuántas tiene ya; → null si puede, o la razón
// (duplex —2026-12-06, lo encontró Neon—: el dúplex, la vivienda más cara, no entra en la gratis: se compra. La de la entrada ya lo saltaba
// —propiedadDeEntrada—, pero elegida a mano se tomaba gratis)
export function razonParaNoTomar(clave,dueno,usuario,mias,duplex=false){const c=claseDePropiedad(clave);if(!c)return 'Esa propiedad no existe.';if(dueno&&dueno!==usuario)return 'Esa propiedad ya tiene dueño.';if(dueno===usuario)return null;
 if(mias>=DUENOS.gratis)return 'Ya tienes tu propiedad gratis: las demás se comprarán con la moneda del juego.';if(c!==DUENOS.claseGratis)return 'La propiedad gratis es un departamento.';if(duplex)return 'Los dúplex no entran en la vivienda gratis: se compran.';return null;}
// La vivienda de una propiedad (engine/viviendas.js: «L<lote>:<apto>», «C<casa>»): para abrirle la puerta a su dueño (engine/propiedad.js).
export const viviendaDePropiedad=clave=>{let m=/^L(\d+)-(\d+)$/.exec(clave);if(m)return `L${m[1]}:${m[2]}`;m=/^L(\d+)-CASA$/.exec(clave);if(m)return `L${m[1]}:casa`;/* (la casa de un lote: hasta 2026-12-06 no tenía vivienda y su puerta no se abría a su dueño) */m=/^M(\d+)$/.exec(clave);return m?'C'+m[1]:null;};
// (al revés: la vivienda de una puerta —viviendas.js— a su propiedad —propiedades.js—; 2026-12-06, comprar en la puerta)
export const propiedadDeVivienda=v=>{let m=/^L(\d+):(\d+)$/.exec(v);if(m)return `L${m[1]}-${m[2]}`;m=/^L(\d+):casa$/.exec(v);if(m)return `L${m[1]}-CASA`;m=/^C(\d+)$/.exec(v);return m?'M'+m[1]:null;};
// LA QUE SE ENTREGA AL ENTRAR (2026-11-29: «una gratis al entrar»): el departamento libre más chico. props: propiedadesDe(bp); duenos: {clave: usuario}
export function propiedadDeEntrada(props,duenos){let mejor=null;for(const p of props){if(p.clase!==DUENOS.claseGratis||p.duplex||duenos[p.id])continue;if(!mejor||p.area<mejor.area||(p.area===mejor.area&&p.id<mejor.id))mejor=p;}return mejor;}
