// LAS FORMAS DE PAPEL: cada función devuelve una o varias THREE.Shape (en unidades de la boca del televisor: x de -8 a 8,
// y de -4,5 a 4,5) que el motor extruye como un recorte. Una capa junta varias formas del mismo color.
import * as THREE from 'three'

// Más anchas y más bajas que la boca (16 × 9): con la cámara inclinada no se ve el borde del papel.
const X0 = -12.5, X1 = 12.5, FLOOR = -8

// Colinas: un borde ondulado arriba (dos senos sumados) y cerrado hasta abajo.
export function hills({ y, amp = 0.4, freq = 0.55, phase = 0, amp2 = 0.15, freq2 = 1.7 }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  for (let x = X0; x <= X1 + 0.01; x += 0.2) s.lineTo(x, y + amp * Math.sin(x * freq + phase) + amp2 * Math.sin(x * freq2 + phase * 1.7))
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// Montañas: picos [x, y] unidos por rectas, con la base abajo.
export function mountains({ peaks }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  for (const [x, y] of peaks) s.lineTo(x, y)
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// La nieve de un pico: un triángulo con el borde de abajo en zigzag.
export function snowcap({ x, y, w, h }) {
  const s = new THREE.Shape()
  s.moveTo(x, y)
  s.lineTo(x + w / 2, y - h)
  const n = 5
  for (let i = 1; i <= n; i++) s.lineTo(x + w / 2 - (w * i) / n, y - h + (i % 2 ? h * 0.25 : 0))
  s.closePath()
  return [s]
}

// Una nube: la base plana y arriba una fila de lomos (semicírculos que se tocan).
export function cloud({ x, y, bumps }) {
  const s = new THREE.Shape()
  const total = bumps.reduce((a, r) => a + 2 * r, 0)
  let cx = x + total / 2
  s.moveTo(cx, y)
  for (const r of bumps) {
    s.absarc(cx - r, y, r, 0, Math.PI, false)
    cx -= 2 * r
  }
  s.closePath()
  return [s]
}

export function circle({ x, y, r }) {
  const s = new THREE.Shape()
  s.absarc(x, y, r, 0, Math.PI * 2, false)
  return [s]
}

// Los rayos del sol: triángulos alrededor de un centro.
export function rays({ x, y, r0, r1, n = 12, width = 0.16 }) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, s = new THREE.Shape(), len = i % 2 ? r1 * 0.85 : r1
    s.moveTo(x + Math.cos(a - width) * r0, y + Math.sin(a - width) * r0)
    s.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    s.lineTo(x + Math.cos(a + width) * r0, y + Math.sin(a + width) * r0)
    s.closePath()
    return s
  })
}

// Un pino: tres pisos de triángulo y el tronco.
export function pine({ x, y, h, w }) {
  const s = new THREE.Shape(), tiers = 3, th = h / tiers
  s.moveTo(x, y + h)
  for (let i = 1; i <= tiers; i++) {
    const half = (w / 2) * (0.55 + (0.45 * i) / tiers)
    s.lineTo(x + half, y + h - th * i)
    if (i < tiers) s.lineTo(x + half * 0.45, y + h - th * i)
  }
  for (let i = tiers; i >= 1; i--) {
    const half = (w / 2) * (0.55 + (0.45 * i) / tiers)
    if (i < tiers) s.lineTo(x - half * 0.45, y + h - th * i)
    s.lineTo(x - half, y + h - th * i)
  }
  s.closePath()
  const trunk = new THREE.Shape()
  trunk.moveTo(x - w * 0.06, y - h * 0.12); trunk.lineTo(x + w * 0.06, y - h * 0.12); trunk.lineTo(x + w * 0.06, y + 0.05); trunk.lineTo(x - w * 0.06, y + 0.05); trunk.closePath()
  return [s, trunk]
}

// Un árbol redondo: la copa (tres círculos) y el tronco.
export function roundTree({ x, y, r }) {
  const trunk = new THREE.Shape()
  trunk.moveTo(x - r * 0.12, y); trunk.lineTo(x + r * 0.12, y); trunk.lineTo(x + r * 0.08, y + r * 1.2); trunk.lineTo(x - r * 0.08, y + r * 1.2); trunk.closePath()
  return [trunk, ...circle({ x, y: y + r * 1.6, r }), ...circle({ x: x - r * 0.6, y: y + r * 1.2, r: r * 0.7 }), ...circle({ x: x + r * 0.65, y: y + r * 1.25, r: r * 0.7 })]
}

// El pasto del frente: una franja con el borde de arriba en briznas.
export function grass({ y, tall = 0.35, seed = 1 }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  let i = 0
  for (let x = X0; x <= X1; x += 0.22, i++) {
    const r = Math.abs(Math.sin(i * 12.9898 + seed) * 43758.5453) % 1
    s.lineTo(x, y + Math.sin(x * 0.6 + seed) * 0.08)
    s.lineTo(x + 0.08, y + tall * (0.5 + r))
  }
  s.lineTo(X1, y)
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// Un camino que sube serpenteando hasta el fondo: se angosta con la distancia.
export function path({ points, w0, w1 }) {
  const n = points.length, left = [], right = []
  points.forEach(([x, y], i) => {
    const w = w0 + ((w1 - w0) * i) / (n - 1)
    left.push([x - w / 2, y]); right.push([x + w / 2, y])
  })
  const s = new THREE.Shape()
  s.moveTo(...left[0])
  left.slice(1).forEach((p) => s.lineTo(...p))
  right.reverse().forEach((p) => s.lineTo(...p))
  s.closePath()
  return [s]
}
