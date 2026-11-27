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
  // Cada pieza en tres hojas (Gemini en AI Studio, 2026-11-26): la base, su lado en sombra (a la derecha o abajo, +0,05)
  // y su lado con luz (+0,1). Con la luz de frente se lee el volumen, como papel plegado.
  layers: [
    // el sol: rayos ondulados, otra corona de rayos intercalados, un anillo festoneado y dos lisos
    { color: '#e88d2c', z: -6.15, shapes: () => wavyRays({ x: SUN.x, y: SUN.y, r0: 1.2, r1: 2.35, n: 12 }) },
    { color: '#f6bd41', z: -6.02, shapes: () => raysLayer2({ x: SUN.x, y: SUN.y, r0: 1.15, r1: 2.05, n: 12 }) },
    { color: '#f09a30', z: -5.88, shapes: () => sunScallop({ ...SUN, r: 1.38, lobes: 18, amp: 0.06 }) },
    { color: '#f7c94c', z: -5.74, shapes: () => circle({ ...SUN, r: 1.02 }) },
    { color: '#fce38f', z: -5.6, shapes: () => circle({ ...SUN, r: 0.62 }) },
    // nubes del fondo en pares (oscura atrás, crema adelante con su sombra debajo)
    { color: '#5a9ca0', z: -5.4, shapes: () => [...cloud({ x: -4.0, y: 2.75, w: 3.8, seed: 1 }), ...cloud({ x: 0.9, y: 3.55, w: 2.6, seed: 2 })] },
    { color: '#f3e7c8', z: -5.1, shapes: () => [...cloud({ x: -4.5, y: 2.5, w: 3.2, seed: 3 }), ...cloud({ x: 1.3, y: 3.3, w: 2.1, seed: 4 })] },
    { color: '#dfd0ad', z: -5.05, shapes: () => [...cloudShade({ x: -4.5, y: 2.5, w: 3.2, seed: 3 }), ...cloudShade({ x: 1.3, y: 3.3, w: 2.1, seed: 4 })] },
    // la cordillera lejana, suave, y las montañas en tres tonos con su nieve
    { color: '#6ea3ab', z: -4.9, shapes: () => distantRange({ y: 1.3, amp: 0.8, seed: 1 }) },
    { color: '#5d97a0', z: -4.65, shapes: () => mountains({ peaks: FAR }) },
    { color: '#74aab2', z: -4.6, shapes: () => mountainHighlight({ peaks: FAR, seed: 1 }) },
    { color: '#4b8089', z: -4.55, shapes: () => ridges({ peaks: FAR, seed: 1 }) },
    { color: '#f2f6f5', z: -4.5, shapes: () => SNOW.flatMap((c) => snowcap(c)) },
    { color: '#cfe0e3', z: -4.45, shapes: () => SNOW.flatMap((c) => snowcapShade(c)) },
    // una nube baja delante de las montañas, tapando la parte de abajo del sol
    { color: '#4f8f95', z: -4.3, shapes: () => cloud({ x: 6.4, y: 1.75, w: 3.0, seed: 5 }) },
    { color: '#f3e7c8', z: -4.05, shapes: () => cloud({ x: 6.0, y: 1.55, w: 2.5, seed: 6 }) },
    { color: '#dfd0ad', z: -4.0, shapes: () => cloudShade({ x: 6.0, y: 1.55, w: 2.5, seed: 6 }) },
    // las montañas del medio, plegadas
    { color: '#2f6d5a', z: -3.75, shapes: () => mountains({ peaks: MID }) },
    { color: '#3d7f69', z: -3.7, shapes: () => mountainHighlight({ peaks: MID, seed: 2 }) },
    { color: '#265a4b', z: -3.65, shapes: () => ridges({ peaks: MID, seed: 2 }) },
    // la colina lejana con su bosquecito
    { color: '#35785a', z: -3.45, shapes: () => hills(H0) },
    { color: '#24604a', z: -3.3, shapes: () => SMALL_PINES.flatMap((p) => pine(p)) },
    // la primera colina y sus pinos (base y lado en sombra)
    { color: '#3f8a5c', z: -3.1, shapes: () => hills(H1) },
    { color: '#235c45', z: -2.85, shapes: () => PINES.flatMap((p) => pine(p)) },
    { color: '#174030', z: -2.8, shapes: () => PINES.flatMap((p) => pineShade(p)) },
    // la segunda colina, el camino y los árboles (redondos en tres tonos, cipreses y arbolitos ovalados)
    { color: '#5ea660', z: -2.35, shapes: () => hills(H2) },
    { color: '#ecdcb6', z: -2.28, shapes: () => path({ points: [[0.4, -5.5], [1.3, -3.7], [0.2, -2.7], [-0.6, -2.15], [0.1, -1.8]], w0: 1.7, w1: 0.22 }) },
    { color: '#2f6e52', z: -2.0, shapes: () => CYPRESS.flatMap((c) => cypress(c)) },
    { color: '#22533d', z: -1.95, shapes: () => CYPRESS.flatMap((c) => cypressShade(c)) },
    { color: '#87bc7a', z: -1.9, shapes: () => CYPRESS.flatMap((c) => cypressVein(c)) },
    { color: '#2f7a46', z: -1.85, shapes: () => ROUND.flatMap((t) => roundTree(t)) },
    { color: '#215833', z: -1.8, shapes: () => ROUND.flatMap((t) => roundTreeShade(t)) },
    { color: '#4da158', z: -1.75, shapes: () => ROUND.flatMap((t) => roundTreeHighlight(t)) },
    { color: '#84bf5e', z: -1.72, shapes: () => OVAL.flatMap((t) => ovalTree(t)) },
    { color: '#bce085', z: -1.67, shapes: () => OVAL.flatMap((t) => ovalTreeVein(t)) },
    // los arbustos, medio escondidos detrás de la colina del frente
    { color: '#4f9a4c', z: -1.5, shapes: () => BUSHES.flatMap((b) => bush(b)) },
    { color: '#367437', z: -1.45, shapes: () => BUSHES.flatMap((b) => bushShade(b)) },
    // la colina del frente y sus piedras (base, cara en sombra y cara con luz)
    { color: '#7cbf68', z: -1.25, shapes: () => hills(H3) },
    { color: '#656f74', z: -1.15, shapes: () => bigRock(BIG_ROCK) },
    { color: '#454e54', z: -1.1, shapes: () => bigRockShade(BIG_ROCK) },
    { color: '#7c868a', z: -1.05, shapes: () => ROCKS.flatMap((r) => rock(r)) },
    { color: '#545e63', z: -1.0, shapes: () => ROCKS.flatMap((r) => rockShade(r)) },
    { color: '#a6b0b3', z: -0.95, shapes: () => ROCKS.flatMap((r) => rockHighlight(r)) },
    { color: '#8d9496', z: -0.97, shapes: () => pebbles(PEBBLES) },
    { color: '#646b6e', z: -0.93, shapes: () => pebblesShade(PEBBLES) },
    // el frente: flores (tallo, pétalos y centro) y el pasto
    { color: '#3d7a35', z: -0.88, shapes: () => stems(FLOWERS, { to: GRASS_Y - 0.4 }) },
    { color: '#f08a3c', z: -0.82, shapes: () => FLOWERS.flatMap(([x, y]) => petals({ x, y, r: 0.2 })) },
    { color: '#fbe3a0', z: -0.76, shapes: () => FLOWERS.flatMap(([x, y]) => circle({ x, y, r: 0.07 })) },
    { color: '#4d8a3c', z: -0.42, shapes: () => grass({ y: GRASS_Y, tall: 0.42, seed: 2 }) },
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

export const DESIGNS = [VALLEY, DUSK]
