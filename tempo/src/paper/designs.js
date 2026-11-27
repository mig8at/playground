// LOS DISEÑOS DE PAPEL: una lista de capas de atrás hacia adelante. Cada capa tiene su color, su profundidad (z, entre
// -6,4, el fondo, y 0, el marco) y sus formas (shapes.js). Por ahora sin datos: sólo para ver el motor.
import { circle, cloud, grass, hills, mountains, path, pine, rays, roundTree, snowcap } from './shapes.js'

export const VALLEY = {
  id: 'valley',
  name: 'Valle',
  sky: '#2f7d84',   // el fondo, detrás de todas las capas
  room: '#17181c',  // alrededor del televisor
  layers: [
    { color: '#f4b23c', z: -6.1, shapes: () => rays({ x: 4.6, y: 2.4, r0: 1.25, r1: 2.25, n: 14 }) },
    { color: '#ef9a2f', z: -6.0, shapes: () => circle({ x: 4.6, y: 2.4, r: 1.35 }) },
    { color: '#f7c94c', z: -5.85, shapes: () => circle({ x: 4.6, y: 2.4, r: 1.0 }) },
    { color: '#fce38f', z: -5.7, shapes: () => circle({ x: 4.6, y: 2.4, r: 0.62 }) },
    { color: '#79b7b2', z: -5.45, shapes: () => [...cloud({ x: -4.4, y: 2.7, bumps: [0.45, 0.75, 0.6, 0.4] }), ...cloud({ x: 1.2, y: 3.6, bumps: [0.35, 0.55, 0.4] })] },
    { color: '#5d9aa0', z: -5.1, shapes: () => mountains({ peaks: [[-12.5, 1.0], [-10.2, 2.2], [-8.4, 0.2], [-6.2, 1.9], [-4.6, 0.7], [-2.6, 2.4], [-0.6, 0.6], [1.6, 1.8], [3.6, 0.4], [6, 2.1], [8.4, 0.5], [10.4, 2.0], [12.5, 0.6]] }) },
    { color: '#eef3f1', z: -5.05, shapes: () => [...snowcap({ x: -2.6, y: 2.4, w: 1.6, h: 0.7 }), ...snowcap({ x: 6, y: 2.1, w: 1.5, h: 0.65 }), ...snowcap({ x: -6.2, y: 1.9, w: 1.4, h: 0.6 })] },
    { color: '#f1e4c3', z: -4.6, shapes: () => [...cloud({ x: -5.2, y: 1.9, bumps: [0.5, 0.85, 0.65, 0.45] }), ...cloud({ x: 2.2, y: 1.75, bumps: [0.4, 0.7, 0.5] })] },
    { color: '#2f6d5a', z: -4.0, shapes: () => mountains({ peaks: [[-12.5, 0.6], [-10.2, -0.3], [-8.4, -0.4], [-5.8, 0.9], [-3.4, -0.2], [-0.8, 1.1], [2.2, -0.1], [4.8, 1.0], [8.4, -0.2], [10.6, 0.9], [12.5, -0.2]] }) },
    { color: '#3f8a5c', z: -3.3, shapes: () => hills({ y: -0.9, amp: 0.45, freq: 0.5, phase: 0.6 }) },
    { color: '#24573f', z: -3.05, shapes: () => [-10.4, -9.6, -6.8, -6.1, -5.5, 5.4, 6.1, 6.9, 9.5, 10.3].flatMap((x, i) => pine({ x, y: -1.0 + 0.25 * Math.sin(x), h: 1.4 + (i % 2) * 0.35, w: 0.9 })) },
    { color: '#5ea660', z: -2.5, shapes: () => hills({ y: -1.7, amp: 0.5, freq: 0.6, phase: 2.1 }) },
    { color: '#e9d9b0', z: -2.42, shapes: () => path({ points: [[0.4, -5], [1.2, -3.6], [0.2, -2.6], [-0.6, -2.1], [0.1, -1.75]], w0: 1.6, w1: 0.25 }) },
    { color: '#2f7a46', z: -1.9, shapes: () => [-10.1, -7.2, -4.8, 3.9, 6.4, 9.6].flatMap((x, i) => roundTree({ x, y: -2.6 + 0.2 * (i % 2), r: 0.45 + 0.1 * (i % 2) })) },
    { color: '#7cbf68', z: -1.4, shapes: () => hills({ y: -2.8, amp: 0.4, freq: 0.7, phase: 4.2 }) },
    { color: '#f08a3c', z: -0.95, shapes: () => [-9.8, -6.3, -3.1, 2.6, 5.8, 7.4, 10.2].flatMap((x) => circle({ x, y: -3.65 + 0.15 * Math.sin(x * 3), r: 0.14 })) },
    { color: '#4d8a3c', z: -0.5, shapes: () => grass({ y: -3.9, tall: 0.4, seed: 2 }) },
  ],
}

export const DESIGNS = [VALLEY]
