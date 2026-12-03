// LOS DISEÑOS DE PAPEL: una lista de capas de atrás hacia adelante. Cada capa tiene su color, su profundidad (z, entre
// -6,4, el fondo, y 0, el marco) y sus formas (shapes.js). Por ahora sin datos: sólo para ver el motor.
//
// Lo que hace que se vea a papel: la luz entra casi de frente, así que cada capa tira su SILUETA sobre las de atrás. Por
// eso hay aire entre capas (0,3 a 0,6) y los objetos van en su propia hoja, delante de lo que tapan: la sombra del pino
// cae sobre la colina, la de la nube sobre el cielo.
import {
  bigRock, bigRockShade, bush, bushShade, circle, cloud, cloudShade, cypress, cypressShade, cypressVein, distantRange, grass, hills, hillY,
  mountainHighlight, mountains, ovalTree, ovalTreeVein, path, pebbles, pebblesShade, petals, pine, pineShade, puffs, raysLayer2, ridges,
  rock, rockHighlight, rockShade, roundTree, roundTreeHighlight, roundTreeShade, snowcap, snowcapShade, stems, sunScallop, wavyRays,
} from './shapes.js'

const FAR = [[-12.5, 1.0], [-10.2, 2.2], [-8.4, 0.4], [-6.2, 2.0], [-4.6, 0.8], [-2.6, 2.6], [-0.6, 0.7], [1.6, 1.9], [3.6, 0.5], [6, 2.2], [8.4, 0.6], [10.4, 2.0], [12.5, 0.6]]
const MID = [[-12.5, 0.4], [-10.2, -0.3], [-8.4, -0.5], [-5.8, 1.0], [-3.4, -0.2], [-0.8, 1.2], [2.2, -0.1], [4.8, 1.1], [8.4, -0.3], [10.6, 0.9], [12.5, -0.2]]
const SUN = { x: 4.4, y: 2.55 }
// Las colinas, con nombre: lo que va encima se apoya en ellas (hillY), hundido un poco para que no flote.
const H0 = { y: -0.25, amp: 0.35, freq: 0.42, phase: 3.0 } // la colina lejana, con su bosquecito
const H1 = { y: -0.85, amp: 0.45, freq: 0.5, phase: 0.6 }
const H2 = { y: -1.75, amp: 0.5, freq: 0.6, phase: 2.1 }
const H3 = { y: -2.85, amp: 0.4, freq: 0.7, phase: 4.2 }
const SINK = 0.18
const on = (h, x) => hillY(h, x) - SINK
// Las flores asoman del pasto: la flor un poco arriba del borde y el tallo nace detrás del pasto.
const GRASS_Y = -3.95
const SNOW = [{ x: -2.6, y: 2.6, w: 1.7, h: 0.75, seed: 1 }, { x: 6, y: 2.2, w: 1.5, h: 0.65, seed: 2 }, { x: -6.2, y: 2.0, w: 1.4, h: 0.6, seed: 3 }, { x: -10.2, y: 2.2, w: 1.4, h: 0.6, seed: 4 }]
const SMALL_PINES = [-8.0, -7.4, -3.9, -3.3, -2.8, 1.0, 1.6, 3.4, 4.1, 7.8, 8.4].map((x, i) => ({ x, y: on(H0, x) + 0.12, h: 0.75 + (i % 3) * 0.15, w: 0.5, tiers: 4, seed: i + 1 }))
const PINES = [-10.6, -9.7, -8.9, -6.8, -6.0, -5.3, 5.2, 6.0, 6.8, 9.1, 9.9, 10.7].map((x, i) => ({ x, y: on(H1, x) + 0.15, h: 1.5 + (i % 3) * 0.3, w: 0.95, tiers: 5, seed: i + 1 }))
const CYPRESS = [-1.4, 5.0].map((x, i) => ({ x, y: on(H2, x), h: 1.9 + 0.2 * i, seed: i + 1 }))
const ROUND = [-10.3, -7.3, -4.9, 3.8, 6.5, 9.8].map((x, i) => ({ x, y: on(H2, x), r: 0.5 + 0.08 * (i % 3), seed: i + 1 }))
const OVAL = [-8.6, -2.6, 2.3, 8.3].map((x) => ({ x, y: on(H2, x), h: 1.2, w: 0.55 }))
const BUSHES = [-11, -8.2, -5.6, 1.6, 7.0, 11].map((x, i) => ({ x, y: on(H3, x) + 0.05, w: 0.9, seed: i + 1 }))
const ROCKS = [[-6.2, 1.05], [3.6, 0.8]].map(([x, w], i) => ({ x, y: on(H3, x) + 0.05, w, seed: i + 5 }))
const BIG_ROCK = { x: 6.9, y: on(H3, 6.9) + 0.05, w: 1.7, seed: 2 }
const PEBBLES = { x: -0.2, y: on(H3, -0.2) - 0.3, w: 1.0, n: 5, seed: 3 }
const FLOWERS = [[-9.6, 0.32], [-6.3, 0.22], [-3.1, 0.34], [2.6, 0.26], [5.8, 0.36], [7.4, 0.24], [10.1, 0.3]].map(([x, up]) => [x, GRASS_Y + up])

export const VALLEY = {
  id: 'valley',
  name: 'Valle',
  sky: '#2f7d84',  // el fondo, detrás de todas las capas
  room: '#17181c', // alrededor del televisor
  // PLANOS (con `id` y `z`, aire detrás: tiran su silueta larga) y piezas PEGADAS a un plano (`glue`: se apilan encima,
  // tocándolo, sólo con la sombrita del canto). Lo plegado de una pieza (su sombra, su luz, la nieve, la vena) y lo que
  // vive sobre una colina (árboles, piedras, el camino) va PEGADO; el cielo, el sol, las nubes, las cordilleras y cada
  // fila de colinas son PLANOS separados. Las formas en base, sombra y luz son de Gemini (AI Studio, 2026-11-26).
  layers: [
    // el sol: la corona de rayos es un plano y la segunda corona va pegada; el disco festoneado es otro plano, con los
    // anillos pegados encima
    { id: 'rays', color: '#e88d2c', z: -6.15, shapes: () => wavyRays({ x: SUN.x, y: SUN.y, r0: 1.2, r1: 2.35, n: 12 }) },
    { glue: 'rays', color: '#f6bd41', shapes: () => raysLayer2({ x: SUN.x, y: SUN.y, r0: 1.15, r1: 2.05, n: 12 }) },
    { id: 'sun', color: '#f09a30', z: -5.9, shapes: () => sunScallop({ ...SUN, r: 1.38, lobes: 18, amp: 0.06 }) },
    { glue: 'sun', color: '#f7c94c', shapes: () => circle({ ...SUN, r: 1.02 }) },
    { glue: 'sun', color: '#fce38f', shapes: () => circle({ ...SUN, r: 0.62 }) },
    // nubes del fondo: la oscura y la crema son planos distintos; la sombra de la crema va pegada a ella
    { id: 'clouds-back', color: '#5a9ca0', z: -5.45, shapes: () => [...cloud({ x: -4.0, y: 2.75, w: 3.8, seed: 1 }), ...cloud({ x: 0.9, y: 3.55, w: 2.6, seed: 2 })] },
    { id: 'clouds', color: '#f3e7c8', z: -5.1, shapes: () => [...cloud({ x: -4.5, y: 2.5, w: 3.2, seed: 3 }), ...cloud({ x: 1.3, y: 3.3, w: 2.1, seed: 4 })] },
    { glue: 'clouds', color: '#dfd0ad', shapes: () => [...cloudShade({ x: -4.5, y: 2.5, w: 3.2, seed: 3 }), ...cloudShade({ x: 1.3, y: 3.3, w: 2.1, seed: 4 })] },
    // la cordillera lejana y las montañas: cada una un plano; sus caras y su nieve, pegadas
    { id: 'range', color: '#6ea3ab', z: -4.85, shapes: () => distantRange({ y: 1.3, amp: 0.8, seed: 1 }) },
    { id: 'far', color: '#5d97a0', z: -4.55, shapes: () => mountains({ peaks: FAR }) },
    { glue: 'far', color: '#74aab2', shapes: () => mountainHighlight({ peaks: FAR, seed: 1 }) },
    { glue: 'far', color: '#4b8089', shapes: () => ridges({ peaks: FAR, seed: 1 }) },
    { glue: 'far', color: '#f2f6f5', shapes: () => SNOW.flatMap((c) => snowcap(c)) },
    { glue: 'far', color: '#cfe0e3', shapes: () => SNOW.flatMap((c) => snowcapShade(c)) },
    // una nube baja delante de las montañas
    { id: 'low-back', color: '#4f8f95', z: -4.15, shapes: () => cloud({ x: 6.4, y: 1.75, w: 3.0, seed: 5 }) },
    { id: 'low', color: '#f3e7c8', z: -3.95, shapes: () => cloud({ x: 6.0, y: 1.55, w: 2.5, seed: 6 }) },
    { glue: 'low', color: '#dfd0ad', shapes: () => cloudShade({ x: 6.0, y: 1.55, w: 2.5, seed: 6 }) },
    // las montañas del medio
    { id: 'mid', color: '#2f6d5a', z: -3.65, shapes: () => mountains({ peaks: MID }) },
    { glue: 'mid', color: '#3d7f69', shapes: () => mountainHighlight({ peaks: MID, seed: 2 }) },
    { glue: 'mid', color: '#265a4b', shapes: () => ridges({ peaks: MID, seed: 2 }) },
    // las filas de colinas: cada una un plano; lo que crece en ella, pegado
    { id: 'h0', color: '#35785a', z: -3.25, shapes: () => hills(H0) },
    { glue: 'h0', color: '#24604a', shapes: () => SMALL_PINES.flatMap((p) => pine(p)) },
    { id: 'h1', color: '#3f8a5c', z: -2.8, shapes: () => hills(H1) },
    { glue: 'h1', color: '#235c45', shapes: () => PINES.flatMap((p) => pine(p)) },
    { glue: 'h1', color: '#174030', shapes: () => PINES.flatMap((p) => pineShade(p)) },
    { id: 'h2', color: '#5ea660', z: -2.2, shapes: () => hills(H2) },
    { glue: 'h2', color: '#ecdcb6', shapes: () => path({ points: [[0.4, -5.5], [1.3, -3.7], [0.2, -2.7], [-0.6, -2.15], [0.1, -1.8]], w0: 1.7, w1: 0.22 }) },
    { glue: 'h2', color: '#4f9a4c', shapes: () => BUSHES.flatMap((b) => bush(b)) },
    { glue: 'h2', color: '#367437', shapes: () => BUSHES.flatMap((b) => bushShade(b)) },
    { glue: 'h2', color: '#2f6e52', shapes: () => CYPRESS.flatMap((c) => cypress(c)) },
    { glue: 'h2', color: '#22533d', shapes: () => CYPRESS.flatMap((c) => cypressShade(c)) },
    { glue: 'h2', color: '#87bc7a', shapes: () => CYPRESS.flatMap((c) => cypressVein(c)) },
    { glue: 'h2', color: '#2f7a46', shapes: () => ROUND.flatMap((t) => roundTree(t)) },
    { glue: 'h2', color: '#215833', shapes: () => ROUND.flatMap((t) => roundTreeShade(t)) },
    { glue: 'h2', color: '#4da158', shapes: () => ROUND.flatMap((t) => roundTreeHighlight(t)) },
    { glue: 'h2', color: '#84bf5e', shapes: () => OVAL.flatMap((t) => ovalTree(t)) },
    { glue: 'h2', color: '#bce085', shapes: () => OVAL.flatMap((t) => ovalTreeVein(t)) },
    { id: 'h3', color: '#7cbf68', z: -1.35, shapes: () => hills(H3) },
    { glue: 'h3', color: '#656f74', shapes: () => bigRock(BIG_ROCK) },
    { glue: 'h3', color: '#454e54', shapes: () => bigRockShade(BIG_ROCK) },
    { glue: 'h3', color: '#7c868a', shapes: () => ROCKS.flatMap((r) => rock(r)) },
    { glue: 'h3', color: '#545e63', shapes: () => ROCKS.flatMap((r) => rockShade(r)) },
    { glue: 'h3', color: '#a6b0b3', shapes: () => ROCKS.flatMap((r) => rockHighlight(r)) },
    { glue: 'h3', color: '#8d9496', shapes: () => pebbles(PEBBLES) },
    { glue: 'h3', color: '#646b6e', shapes: () => pebblesShade(PEBBLES) },
    // las flores: un plano entre la colina y el pasto (asoman con aire), con pétalos y centro pegados al tallo
    { id: 'flowers', color: '#3d7a35', z: -0.68, shapes: () => stems(FLOWERS, { to: GRASS_Y - 0.4 }) },
    { glue: 'flowers', color: '#f08a3c', shapes: () => FLOWERS.flatMap(([x, y]) => petals({ x, y, r: 0.2 })) },
    { glue: 'flowers', color: '#fbe3a0', shapes: () => FLOWERS.flatMap(([x, y]) => circle({ x, y, r: 0.07 })) },
    { id: 'grass', color: '#4d8a3c', z: -0.32, shapes: () => grass({ y: GRASS_Y, tall: 0.42, seed: 2 }) },
  ],
}

// ATARDECER: la paleta de la primera referencia (cielo petróleo, sol en anillos rojos y naranjas, nubes crema y
// petróleo, colinas en rojos y naranjas). Muchas capas onduladas, una detrás de otra, para que la profundidad se note al
// mover el mouse; algunas esponjosas, como las del borde de la imagen.
const DUSK_SUN = { x: 3.4, y: 1.5 }
const wave = (y, amp, freq, phase, amp2 = 0.25, freq2 = 1.3) => ({ y, amp, freq, phase, amp2, freq2 })
export const DUSK = {
  id: 'dusk',
  name: 'Atardecer',
  sky: '#2b6c74',
  room: '#17181c',
  layers: [
    // el sol: cinco anillos, del vino al naranja claro
    ...[[2.5, '#7d2320'], [2.1, '#a52a24'], [1.7, '#c8372d'], [1.3, '#e05430'], [0.85, '#e8622e'], [0.45, '#f2883e']].map(([r, color], i) => ({ color, z: -6.15 + i * 0.12, shapes: () => circle({ ...DUSK_SUN, r }) })),
    // las nubes: petróleo oscuro atrás, menta y crema adelante
    { color: '#1f5866', z: -5.3, shapes: () => [...cloud({ x: -6.5, y: 3.6, w: 5.5, seed: 11 }), ...cloud({ x: 5.8, y: 3.9, w: 5.2, seed: 12 })] },
    { color: '#6fa7a1', z: -5.0, shapes: () => [...cloud({ x: -4.6, y: 2.6, w: 4.4, seed: 13 }), ...cloud({ x: 7.6, y: 2.9, w: 3.4, seed: 14 })] },
    { color: '#f1e4c3', z: -4.7, shapes: () => [...cloud({ x: -5.4, y: 2.9, w: 3.6, seed: 15 }), ...cloud({ x: 7.2, y: 1.2, w: 2.6, seed: 16 })] },
    { color: '#1d5866', z: -4.4, shapes: () => cloud({ x: 2.6, y: 0.2, w: 4.6, seed: 17 }) },
    // las colinas: de atrás hacia adelante, cada vez más bajas y más cálidas, con dos esponjosas en medio
    { color: '#7d2320', z: -4.05, shapes: () => hills(wave(-0.3, 0.7, 0.42, 0.4)) },
    { color: '#a52a24', z: -3.7, shapes: () => puffs({ xs: [-12, -10.4, -8.8, -7.4, -6.2, -4.9, -3.4, -1.8, -0.2, 1.4, 2.9, 4.4, 6.0, 7.6, 9.2, 10.8, 12.3], y: -1.6, r: 1.15, seed: 3 }) },
    { color: '#c8372d', z: -3.35, shapes: () => hills(wave(-1.45, 0.8, 0.5, 2.2)) },
    { color: '#e8622e', z: -3.0, shapes: () => hills(wave(-1.95, 0.7, 0.62, 4.0)) },
    { color: '#2b6c74', z: -2.65, shapes: () => hills(wave(-2.5, 0.45, 0.8, 1.1, 0.15, 2.1)) },
    { color: '#f2883e', z: -2.3, shapes: () => hills(wave(-2.75, 0.75, 0.55, 5.2)) },
    { color: '#d9452c', z: -1.95, shapes: () => puffs({ xs: [-12.2, -10.6, -9.0, -7.3, -5.6, -3.8, -2.1, -0.4, 1.3, 3.0, 4.7, 6.4, 8.1, 9.8, 11.5], y: -3.9, r: 1.05, seed: 7 }) },
    { color: '#a52a24', z: -1.6, shapes: () => hills(wave(-3.4, 0.6, 0.68, 2.7)) },
    { color: '#e8622e', z: -1.25, shapes: () => hills(wave(-3.75, 0.55, 0.5, 0.2)) },
    { color: '#1d5866', z: -0.9, shapes: () => hills(wave(-4.05, 0.4, 0.72, 3.6, 0.12, 1.9)) },
    { color: '#f2883e', z: -0.55, shapes: () => hills(wave(-4.3, 0.35, 0.6, 1.4, 0.1, 2.3)) },
  ],
}

// CALCOS: el diseño sale de calcar una imagen de referencia (trace.js). La de «Valle (calco)» la generó Gemini en AI
// Studio (`bin/aistudio image --aspect 16:9`, 2026-11-26), pidiéndole colores planos, sin sombras ni textura: las
// sombras y el grano los pone el motor.
export const TRACED_VALLEY = { id: 'traced-valley', name: 'Valle (calco)', trace: '/paper/ref-valle.jpg', colors: 12 }

export const DESIGNS = [VALLEY, DUSK, TRACED_VALLEY]
