// LAS FORMAS DE PAPEL: cada función devuelve una o varias THREE.Shape (en unidades de la boca del televisor: x de -8 a 8,
// y de -4,5 a 4,5, aunque las colinas y las montañas siguen hasta x = ±12,5) que el motor extruye como un recorte. Una
// capa junta varias formas del mismo color.
import * as THREE from 'three'

// Más anchas y más bajas que la boca (16 × 9): con la cámara inclinada no se ve el borde del papel.
const X0 = -12.5, X1 = 12.5, FLOOR = -8

// Un azar fijo: el mismo diseño sale igual cada vez.
const rand = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) }

// EL CONTORNO DE VARIOS CÍRCULOS: lo de arriba (y, si no es plana, lo de abajo) de la unión, muestreado punto a punto.
// Es la base de las nubes y de las copas: el borde esponjoso de un recorte hecho con tijera alrededor de bolitas.
function blob(circles, { flatBottom = null, step = 0.03 } = {}) {
  const minX = Math.min(...circles.map((c) => c.x - c.r)), maxX = Math.max(...circles.map((c) => c.x + c.r))
  const top = [], bottom = []
  for (let x = minX; x <= maxX + 1e-6; x += step) {
    let hi = -Infinity, lo = Infinity
    for (const c of circles) {
      const dx = x - c.x
      if (Math.abs(dx) > c.r) continue
      const h = Math.sqrt(c.r * c.r - dx * dx)
      hi = Math.max(hi, c.y + h); lo = Math.min(lo, c.y - h)
    }
    if (hi === -Infinity) continue
    top.push([x, flatBottom == null ? hi : Math.max(hi, flatBottom)])
    bottom.push([x, flatBottom == null ? lo : flatBottom])
  }
  const s = new THREE.Shape()
  s.moveTo(...bottom[0])
  for (const p of top) s.lineTo(...p)
  for (let i = bottom.length - 1; i >= 0; i--) s.lineTo(...bottom[i])
  s.closePath()
  return s
}

// UNA NUBE ESPONJOSA: lomos de distinto tamaño, más altos al centro, sobre una base plana (como las de las referencias).
export function cloud({ x, y, w, h = w * 0.32, seed = 1 }) {
  const n = Math.max(3, Math.round(w / (h * 0.9))), circles = []
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, bell = Math.sin(Math.PI * f)
    const r = h * (0.42 + 0.5 * bell) * (0.85 + 0.3 * rand(seed * 31 + i))
    circles.push({ x: x - w / 2 + f * w, y: y + r * 0.25 + h * 0.18 * bell, r })
  }
  // los extremos, chicos y bajos, para que la nube no termine en seco
  circles.push({ x: x - w / 2 - h * 0.05, y: y + h * 0.18, r: h * 0.3 }, { x: x + w / 2 + h * 0.05, y: y + h * 0.18, r: h * 0.3 })
  return [blob(circles, { flatBottom: y })]
}

// La altura del borde de una colina en x: la misma cuenta con que se dibuja. Sirve para APOYAR lo que va encima (un
// árbol a una altura fija flota donde la colina baja).
export function hillY({ y, amp = 0.4, freq = 0.55, phase = 0, amp2 = 0.15, freq2 = 1.7 }, x) {
  return y + amp * Math.sin(x * freq + phase) + amp2 * Math.sin(x * freq2 + phase * 1.7)
}

// Colinas: un borde ondulado arriba (dos senos sumados) y cerrado hasta abajo.
export function hills(h) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  for (let x = X0; x <= X1 + 0.01; x += 0.15) s.lineTo(x, hillY(h, x))
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// Los tallos de las flores: una tira finita desde la flor hasta bien abajo, donde la tapa el pasto.
export function stems(flowers, { to, w = 0.045 }) {
  return flowers.map(([x, y]) => {
    const s = new THREE.Shape()
    s.moveTo(x - w / 2, to); s.lineTo(x + w / 2, to); s.lineTo(x + w / 2, y); s.lineTo(x - w / 2, y); s.closePath()
    return s
  })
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

// LA CARA EN SOMBRA de cada pico: del pico baja una arista quebrada hasta el valle de la derecha. Va en una capa apenas
// delante de la montaña, en un tono más oscuro: la montaña parece doblada, como el papel plegado de las referencias.
export function ridges({ peaks, seed = 3 }) {
  const out = []
  for (let i = 1; i < peaks.length - 1; i++) {
    const [px, py] = peaks[i], [vx, vy] = peaks[i + 1], [lx, ly] = peaks[i - 1]
    if (py <= vy || py <= ly) continue // sólo los picos
    const s = new THREE.Shape(), mid = (px + vx) / 2
    s.moveTo(px, py)
    s.lineTo(vx, vy)
    s.lineTo(vx, FLOOR)
    // la arista: baja en zigzag desde el pico, un poco a la derecha del centro de la falda
    const steps = 4
    for (let k = steps; k >= 1; k--) {
      const t = k / steps, jx = (rand(seed * 17 + i * 5 + k) - 0.5) * 0.25
      s.lineTo(px + (mid - px) * 0.35 * t + jx, py + (FLOOR - py) * t)
    }
    s.closePath()
    out.push(s)
  }
  return out
}

// La nieve de un pico: el triángulo de la punta con el borde de abajo en zigzag.
export function snowcap({ x, y, w, h }) {
  const s = new THREE.Shape()
  s.moveTo(x, y)
  s.lineTo(x + w / 2, y - h)
  const n = 6
  for (let i = 1; i <= n; i++) s.lineTo(x + w / 2 - (w * i) / n, y - h + (i % 2 ? h * 0.3 : h * 0.05))
  s.closePath()
  return [s]
}

export function circle({ x, y, r }) {
  const s = new THREE.Shape()
  s.absarc(x, y, r, 0, Math.PI * 2, false)
  return [s]
}

// Los rayos del sol: puntas alternadas, largas y cortas.
export function rays({ x, y, r0, r1, n = 12, width = 0.16 }) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.1, s = new THREE.Shape(), len = i % 2 ? r1 * 0.82 : r1
    s.moveTo(x + Math.cos(a - width) * r0, y + Math.sin(a - width) * r0)
    s.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    s.lineTo(x + Math.cos(a + width) * r0, y + Math.sin(a + width) * r0)
    s.closePath()
    return s
  })
}

// UN PINO: pisos que se ensanchan hacia abajo, cada uno con las puntas un poco caídas (como el de las referencias de
// invierno), y el tronco.
export function pine({ x, y, h, w, tiers = 5 }) {
  const th = (h * 0.92) / tiers, right = []
  for (let i = 1; i <= tiers; i++) {
    const half = (w / 2) * (0.3 + (0.7 * i) / tiers), yy = y + h - th * i
    right.push([x + half, yy - th * 0.18])                    // la punta del piso, un poco caída
    if (i < tiers) right.push([x + half * 0.45, yy + th * 0.12]) // la muesca antes del piso siguiente
    else right.push([x + half * 0.5, yy])                     // el borde de abajo del último piso
  }
  const left = right.map(([px, py]) => [2 * x - px, py]).reverse()
  const s = new THREE.Shape()
  s.moveTo(x, y + h)
  right.forEach((p) => s.lineTo(...p))
  left.forEach((p) => s.lineTo(...p))
  s.closePath()
  const base = y + h - th * tiers, trunk = new THREE.Shape()
  trunk.moveTo(x - w * 0.07, y - h * 0.1); trunk.lineTo(x + w * 0.07, y - h * 0.1); trunk.lineTo(x + w * 0.07, base + 0.03); trunk.lineTo(x - w * 0.07, base + 0.03); trunk.closePath()
  return [s, trunk]
}

// UN ÁRBOL REDONDO: la copa esponjosa (la unión de varias bolitas) y el tronco con dos ramas.
export function roundTree({ x, y, r, seed = 1 }) {
  const cy = y + r * 1.55, balls = [{ x, y: cy + r * 0.15, r: r * 0.72 }]
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rand(seed + i) * 0.5, d = r * (0.45 + 0.12 * rand(seed * 3 + i))
    balls.push({ x: x + Math.cos(a) * d * 1.1, y: cy + Math.sin(a) * d * 0.85, r: r * (0.38 + 0.14 * rand(seed * 7 + i)) })
  }
  const trunk = new THREE.Shape()
  trunk.moveTo(x - r * 0.11, y); trunk.lineTo(x + r * 0.11, y)
  trunk.lineTo(x + r * 0.07, cy - r * 0.2); trunk.lineTo(x + r * 0.4, cy + r * 0.05); trunk.lineTo(x + r * 0.33, cy + r * 0.12)
  trunk.lineTo(x + r * 0.03, cy - r * 0.05); trunk.lineTo(x - r * 0.03, cy - r * 0.05)
  trunk.lineTo(x - r * 0.33, cy + r * 0.12); trunk.lineTo(x - r * 0.4, cy + r * 0.05); trunk.lineTo(x - r * 0.07, cy - r * 0.2)
  trunk.closePath()
  return [blob(balls), trunk]
}

// Un arbolito ovalado (como los del ejemplo de la ciudad): la copa en óvalo y un tallo.
export function ovalTree({ x, y, h, w }) {
  const s = new THREE.Shape()
  s.absellipse(x, y + h * 0.62, w / 2, h * 0.38, 0, Math.PI * 2, false, 0)
  const stem = new THREE.Shape()
  stem.moveTo(x - w * 0.06, y); stem.lineTo(x + w * 0.06, y); stem.lineTo(x + w * 0.04, y + h * 0.4); stem.lineTo(x - w * 0.04, y + h * 0.4); stem.closePath()
  return [s, stem]
}

// El pasto del frente: una franja con el borde de arriba en briznas de distinto alto.
export function grass({ y, tall = 0.35, seed = 1 }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  let i = 0
  for (let x = X0; x <= X1; x += 0.2, i++) {
    const r = rand(i * 1.7 + seed)
    s.lineTo(x, y + Math.sin(x * 0.6 + seed) * 0.08)
    s.lineTo(x + 0.05 + r * 0.06, y + tall * (0.45 + r))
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

// Una flor: cinco pétalos y el centro aparte (para que vayan en dos colores, cada uno en su capa).
export function petals({ x, y, r }) {
  return Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2, s = new THREE.Shape()
    s.absellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.32, 0, Math.PI * 2, false, a)
    return s
  })
}

// COLINAS ESPONJOSAS: bolitas grandes una al lado de la otra sobre el piso, como las del borde de la primera referencia
// (las de papel rojo y naranja). `xs` son los centros; el radio varía un poco con el azar fijo.
export function puffs({ xs, y, r, seed = 1 }) {
  const circles = xs.map((x, i) => ({ x, y: y + (rand(seed * 13 + i) - 0.5) * r * 0.5, r: r * (0.8 + 0.4 * rand(seed * 7 + i)) }))
  circles.push({ x: X0 - 1, y: FLOOR, r: 0.5 }, { x: X1 + 1, y: FLOOR, r: 0.5 })
  return [blob(circles, { flatBottom: FLOOR })]
}

// Matorrales: matitas esponjosas chicas (tres bolitas cada una) apoyadas en una altura.
export function bushes({ xs, base, r = 0.28 }) {
  return xs.map(([x, y]) => blob([{ x: x - r * 0.7, y: y + r * 0.35, r: r * 0.7 }, { x, y: y + r * 0.6, r }, { x: x + r * 0.75, y: y + r * 0.3, r: r * 0.65 }], { flatBottom: y - (base ?? 0.05) }))
}
