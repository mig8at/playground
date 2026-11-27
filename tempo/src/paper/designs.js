// LOS DISEÑOS DE PAPEL: una lista de capas de atrás hacia adelante. Cada capa tiene su color, su profundidad (z, entre
// -6,4, el fondo, y 0, el marco) y sus formas (shapes.js). Por ahora sin datos: sólo para ver el motor.
//
// Lo que hace que se vea a papel: la luz entra casi de frente, así que cada capa tira su SILUETA sobre las de atrás. Por
// eso hay aire entre capas (0,3 a 0,6) y los objetos van en su propia hoja, delante de lo que tapan: la sombra del pino
// cae sobre la colina, la de la nube sobre el cielo.
import { circle, cloud, grass, hills, hillY, mountains, ovalTree, path, petals, pine, rays, ridges, roundTree, snowcap, stems } from './shapes.js'

const FAR = [[-12.5, 1.0], [-10.2, 2.2], [-8.4, 0.4], [-6.2, 2.0], [-4.6, 0.8], [-2.6, 2.6], [-0.6, 0.7], [1.6, 1.9], [3.6, 0.5], [6, 2.2], [8.4, 0.6], [10.4, 2.0], [12.5, 0.6]]
const MID = [[-12.5, 0.4], [-10.2, -0.3], [-8.4, -0.5], [-5.8, 1.0], [-3.4, -0.2], [-0.8, 1.2], [2.2, -0.1], [4.8, 1.1], [8.4, -0.3], [10.6, 0.9], [12.5, -0.2]]
const SUN = { x: 4.4, y: 2.55 }
// Las colinas, con nombre: lo que va encima se apoya en ellas (hillY), hundido un poco para que no flote.
const H1 = { y: -0.85, amp: 0.45, freq: 0.5, phase: 0.6 }
const H2 = { y: -1.75, amp: 0.5, freq: 0.6, phase: 2.1 }
const H3 = { y: -2.85, amp: 0.4, freq: 0.7, phase: 4.2 }
const SINK = 0.18
const on = (h, x) => hillY(h, x) - SINK
// Las flores asoman del pasto: la flor un poco arriba del borde y el tallo nace detrás del pasto.
const GRASS_Y = -3.95
const FLOWERS = [[-9.6, 0.32], [-6.3, 0.22], [-3.1, 0.34], [2.6, 0.26], [5.8, 0.36], [7.4, 0.24], [10.1, 0.3]].map(([x, up]) => [x, GRASS_Y + up])

export const VALLEY = {
  id: 'valley',
  name: 'Valle',
  sky: '#2f7d84',  // el fondo, detrás de todas las capas
  room: '#17181c', // alrededor del televisor
  layers: [
    // el sol: los rayos y tres anillos, cada uno en su hoja
    { color: '#f4b23c', z: -6.05, shapes: () => rays({ x: SUN.x, y: SUN.y, r0: 1.2, r1: 2.3, n: 16, width: 0.13 }) },
    { color: '#ef9a2f', z: -5.9, shapes: () => circle({ ...SUN, r: 1.38 }) },
    { color: '#f7c94c', z: -5.75, shapes: () => circle({ ...SUN, r: 1.02 }) },
    { color: '#fce38f', z: -5.6, shapes: () => circle({ ...SUN, r: 0.62 }) },
    // nubes del fondo, en pares: la oscura atrás, la clara adelante y un poco corrida
    { color: '#5a9ca0', z: -5.35, shapes: () => [...cloud({ x: -4.0, y: 2.75, w: 3.8, seed: 1 }), ...cloud({ x: 0.9, y: 3.55, w: 2.6, seed: 2 })] },
    { color: '#f3e7c8', z: -5.05, shapes: () => [...cloud({ x: -4.5, y: 2.5, w: 3.2, seed: 3 }), ...cloud({ x: 1.3, y: 3.3, w: 2.1, seed: 4 })] },
    // las montañas lejanas: la falda, su cara en sombra y la nieve
    { color: '#5d97a0', z: -4.65, shapes: () => mountains({ peaks: FAR }) },
    { color: '#4b8089', z: -4.6, shapes: () => ridges({ peaks: FAR, seed: 1 }) },
    { color: '#eef4f2', z: -4.55, shapes: () => [...snowcap({ x: -2.6, y: 2.6, w: 1.7, h: 0.75 }), ...snowcap({ x: 6, y: 2.2, w: 1.5, h: 0.65 }), ...snowcap({ x: -6.2, y: 2.0, w: 1.4, h: 0.6 }), ...snowcap({ x: -10.2, y: 2.2, w: 1.4, h: 0.6 })] },
    // una nube delante de las montañas, tapando la parte de abajo del sol
    { color: '#4f8f95', z: -4.3, shapes: () => cloud({ x: 6.4, y: 1.75, w: 3.0, seed: 5 }) },
    { color: '#f3e7c8', z: -4.05, shapes: () => cloud({ x: 6.0, y: 1.55, w: 2.5, seed: 6 }) },
    // las montañas del medio
    { color: '#2f6d5a', z: -3.7, shapes: () => mountains({ peaks: MID }) },
    { color: '#265a4b', z: -3.65, shapes: () => ridges({ peaks: MID, seed: 2 }) },
    // las colinas y lo que va encima, cada cosa en su hoja para que tire sombra sobre la de atrás
    { color: '#3f8a5c', z: -3.15, shapes: () => hills(H1) },
    { color: '#1f4f3a', z: -2.85, shapes: () => [-10.6, -9.7, -8.9, -6.8, -6.0, -5.3, 5.2, 6.0, 6.8, 9.1, 9.9, 10.7].flatMap((x, i) => pine({ x, y: on(H1, x) + 0.15, h: 1.5 + (i % 3) * 0.3, w: 0.95, tiers: 5 })) },
    { color: '#5ea660', z: -2.35, shapes: () => hills(H2) },
    { color: '#ecdcb6', z: -2.28, shapes: () => path({ points: [[0.4, -5.5], [1.3, -3.7], [0.2, -2.7], [-0.6, -2.15], [0.1, -1.8]], w0: 1.7, w1: 0.22 }) },
    { color: '#2f7a46', z: -1.85, shapes: () => [-10.3, -7.3, -4.9, 3.8, 6.5, 9.8].flatMap((x, i) => roundTree({ x, y: on(H2, x), r: 0.5 + 0.08 * (i % 3), seed: i + 1 })) },
    { color: '#a4d36c', z: -1.75, shapes: () => [-8.6, -2.6, 2.3, 8.3].flatMap((x, i) => ovalTree({ x, y: on(H2, x), h: 1.2, w: 0.55 })) },
    { color: '#7cbf68', z: -1.25, shapes: () => hills(H3) },
    // el frente: flores (pétalos y centro) y el pasto
    { color: '#3d7a35', z: -0.92, shapes: () => stems(FLOWERS, { to: GRASS_Y - 0.4 }) },
    { color: '#f08a3c', z: -0.85, shapes: () => FLOWERS.flatMap(([x, y]) => petals({ x, y, r: 0.2 })) },
    { color: '#fbe3a0', z: -0.78, shapes: () => FLOWERS.flatMap(([x, y]) => circle({ x, y, r: 0.07 })) },
    { color: '#4d8a3c', z: -0.42, shapes: () => grass({ y: GRASS_Y, tall: 0.42, seed: 2 }) },
  ],
}

export const DESIGNS = [VALLEY]
