// LAS FORMAS DE PAPEL: cada función devuelve una o varias THREE.Shape (en unidades de la boca del televisor: x de -8 a 8,
// y de -4,5 a 4,5, aunque las colinas y las montañas siguen hasta x = ±12,5) que el motor extruye como un recorte. Una
// capa junta varias formas del mismo color.
import * as THREE from 'three'

// Más anchas y más bajas que la boca (16 × 9): con la cámara inclinada no se ve el borde del papel.
const X0 = -12.5, X1 = 12.5, FLOOR = -8

// Un azar fijo: el mismo diseño sale igual cada vez.
const rand = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) }

// Semilla automática por posición cuando el diseño no pasa `seed`.
const autoSeed = (x, y = 0) => Math.round(x * 37.3 + y * 19.7) || 1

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
    if (flatBottom != null && hi <= flatBottom + 1e-4) continue
    top.push([x, flatBottom == null ? hi : Math.max(hi, flatBottom)])
    bottom.push([x, flatBottom == null ? lo : flatBottom])
  }
  const s = new THREE.Shape()
  if (top.length === 0) return s
  s.moveTo(...bottom[0])
  for (const p of top) s.lineTo(...p)
  if (flatBottom != null) {
    // Una base recta limpia evita vértices colineales innecesarios en la extrusión.
    s.lineTo(bottom[bottom.length - 1][0], flatBottom)
  } else {
    for (let i = bottom.length - 1; i >= 0; i--) s.lineTo(...bottom[i])
  }
  s.closePath()
  return s
}

// ============================================================================
// NUBES
// ============================================================================

function cloudCircles({ x, y, w, h, seed }) {
  const n = Math.max(4, Math.round(w / (h * 0.78))), circles = []
  // El lomo principal va apenas corrido del centro para que la silueta se sienta hecha a mano.
  const peakShift = (rand(seed * 19) - 0.5) * 0.28
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n
    const bell = Math.exp(-Math.pow((f - (0.5 + peakShift)) / 0.34, 2))
    const r = h * (0.36 + 0.58 * bell) * (0.84 + 0.32 * rand(seed * 31 + i))
    circles.push({ x: x - w / 2 + f * w, y: y + r * 0.22 + h * 0.18 * bell, r })
  }
  // Extremos asimétricos bajos para suavizar la caída hacia la base.
  circles.push(
    { x: x - w / 2 - h * 0.06, y: y + h * (0.14 + 0.08 * rand(seed * 41)), r: h * 0.28 },
    { x: x + w / 2 + h * 0.06, y: y + h * (0.12 + 0.08 * rand(seed * 43)), r: h * 0.26 },
  )
  return circles
}

// UNA NUBE ESPONJOSA: lomos de distinto tamaño, con un lomo protagonista asimétrico y base plana.
export function cloud({ x, y, w, h = w * 0.32, seed = 1 }) {
  return [blob(cloudCircles({ x, y, w, h, seed }), { flatBottom: y })]
}

// LA SOMBRA DE LA NUBE: franja ondulada en la panza inferior (más alta a la derecha por la luz desde arriba-izquierda).
// Va en una capa apenas delante de la nube (z + 0,05) con un crema más cálido o grisáceo.
export function cloudShade({ x, y, w, h = w * 0.32, seed = 1 }) {
  const circles = cloudCircles({ x, y, w, h, seed })
  return [shadeBandFromCircles(circles, { base: y, seed, step: 0.03 })]
}

function longCloudCircles({ x, y, w, h, seed }) {
  const n = Math.max(5, Math.round(w / (h * 1.4))), circles = []
  const shift = (rand(seed * 11) - 0.5) * 0.2
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n
    const wave = Math.sin(Math.PI * f) * (0.7 + 0.3 * Math.sin(f * Math.PI * 2.5 + shift * 6))
    const r = h * (0.45 + 0.65 * Math.max(0, wave)) * (0.85 + 0.28 * rand(seed * 23 + i))
    circles.push({ x: x - w / 2 + f * w, y: y + r * 0.16, r })
  }
  // Colitas estiradas a los costados.
  circles.push(
    { x: x - w / 2 - h * 0.35, y: y + h * 0.05, r: h * 0.32 },
    { x: x + w / 2 + h * 0.35, y: y + h * 0.05, r: h * 0.3 },
  )
  return circles
}

// NUBE LARGA Y BAJA: estratificada, con lomos chatos y puntas estiradas hacia el horizonte.
export function longCloud({ x, y, w, h = w * 0.15, seed = 1 }) {
  return [blob(longCloudCircles({ x, y, w, h, seed }), { flatBottom: y })]
}

// Sombra inferior para la nube larga y baja.
export function longCloudShade({ x, y, w, h = w * 0.15, seed = 1 }) {
  return [shadeBandFromCircles(longCloudCircles({ x, y, w, h, seed }), { base: y, seed, step: 0.03 })]
}

// Helper compartido para recortar una banda de sombra que nunca se sale del contorno de la nube.
function shadeBandFromCircles(circles, { base, seed, step = 0.03 }) {
  const minX = Math.min(...circles.map((c) => c.x - c.r)), maxX = Math.max(...circles.map((c) => c.x + c.r))
  const span = Math.max(0.01, maxX - minX)
  const top = []
  for (let x = minX; x <= maxX + 1e-6; x += step) {
    let hi = -Infinity
    for (const c of circles) {
      const dx = x - c.x
      if (Math.abs(dx) > c.r) continue
      hi = Math.max(hi, c.y + Math.sqrt(c.r * c.r - dx * dx))
    }
    if (hi <= base + 0.025) continue
    const f = (x - minX) / span
    const frac = 0.24 + 0.2 * f + 0.06 * Math.sin(f * 13 + seed)
    const sy = Math.min(hi - 0.012, base + (hi - base) * frac)
    if (sy > base + 0.01) top.push([x, sy])
  }
  const s = new THREE.Shape()
  if (top.length < 2) return s
  s.moveTo(top[0][0], base)
  for (const p of top) s.lineTo(...p)
  s.lineTo(top[top.length - 1][0], base)
  s.closePath()
  return s
}

// ============================================================================
// COLINAS, PASTO, CAMINOS Y FLORES
// ============================================================================

// La altura del borde de una colina en x: la misma cuenta con que se dibuja. Sirve para APOYAR lo que va encima.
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

// ============================================================================
// MONTAÑAS
// ============================================================================

// Montañas: picos [x, y] unidos por rectas, con la base abajo.
export function mountains({ peaks }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  for (const [x, y] of peaks) s.lineTo(x, y)
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// Arista quebrada de un pico hacia abajo: garantizamos que nunca cruce la falda derecha ni izquierda.
function peakRidgePoints(peaks, i, seed) {
  const [px, py] = peaks[i], [vx, vy] = peaks[i + 1], [lx, ly] = peaks[i - 1]
  const pts = [[px, py]]
  const steps = 4
  const valleyY = Math.min(vy, ly)
  const drift = (rand(seed * 29 + i * 7) - 0.35) * 0.35
  for (let k = 1; k <= steps; k++) {
    const t = k / steps
    const ry = py + (FLOOR - py) * t
    // Centro de la arista desplazado apenas a la derecha, acotado entre ambas laderas si está arriba de los valles.
    let rx = px + drift * t + (rand(seed * 17 + i * 5 + k) - 0.5) * 0.24
    if (ry > vy) {
      const slopeR = px + (vx - px) * ((py - ry) / (py - vy))
      rx = Math.min(rx, slopeR - 0.08)
    }
    if (ry > ly) {
      const slopeL = px + (lx - px) * ((py - ry) / (py - ly))
      rx = Math.max(rx, slopeL + 0.08)
    }
    if (ry <= valleyY) rx = px + drift * t + (rand(seed * 17 + i * 5 + k) - 0.5) * 0.35
    pts.push([rx, ry])
  }
  return pts
}

// LA CARA EN SOMBRA de cada pico: del pico baja una arista quebrada tipo papel plegado hasta el valle de la derecha.
export function ridges({ peaks, seed = 3 }) {
  const out = []
  for (let i = 1; i < peaks.length - 1; i++) {
    const [px, py] = peaks[i], [vx, vy] = peaks[i + 1], [, ly] = peaks[i - 1]
    if (py <= vy || py <= ly) continue
    const ridge = peakRidgePoints(peaks, i, seed)
    const s = new THREE.Shape()
    s.moveTo(px, py)
    s.lineTo(vx, vy)
    s.lineTo(vx, FLOOR)
    for (let k = ridge.length - 1; k >= 1; k--) s.lineTo(...ridge[k])
    s.closePath()
    out.push(s)
  }
  return out
}

// LA CARA ILUMINADA de cada pico: comparte exactamente la misma arista que `ridges` para dar efecto de papel plegado
// en 3 tonos sin superposiciones ni huecos.
export function mountainHighlight({ peaks, seed = 3 }) {
  const out = []
  for (let i = 1; i < peaks.length - 1; i++) {
    const [px, py] = peaks[i], [, vy] = peaks[i + 1], [lx, ly] = peaks[i - 1]
    if (py <= vy || py <= ly) continue
    const ridge = peakRidgePoints(peaks, i, seed)
    const s = new THREE.Shape()
    s.moveTo(px, py)
    for (let k = 1; k < ridge.length; k++) s.lineTo(...ridge[k])
    s.lineTo(lx, FLOOR)
    s.lineTo(lx, ly)
    s.closePath()
    out.push(s)
  }
  return out
}

// Puntos de nieve compartidos entre `snowcap` y `snowcapShade`.
function snowcapBottomPoints({ x, y, w, h, seed }) {
  const n = 7, pts = []
  for (let i = 0; i <= n; i++) {
    const f = i / n // 0 = derecha, 1 = izquierda
    const bx = x + w / 2 - w * f
    let by = y - h
    if (i > 0 && i < n) {
      const dent = (i % 2 ? 0.34 : 0.06) + 0.18 * (rand(seed * 23 + i * 11) - 0.5)
      by = y - h + h * Math.max(0.03, Math.min(0.45, dent))
    }
    pts.push([bx, by])
  }
  return pts
}

// La nieve de un pico: borde irregular asimétrico recortado a tijera.
export function snowcap({ x, y, w, h, seed = autoSeed(x, y) }) {
  const bottom = snowcapBottomPoints({ x, y, w, h, seed })
  const s = new THREE.Shape()
  s.moveTo(x, y)
  for (const p of bottom) s.lineTo(...p)
  s.closePath()
  return [s]
}

// La cara en sombra de la nieve: mitad derecha doblada desde la arista central hasta el borde irregular.
export function snowcapShade({ x, y, w, h, seed = autoSeed(x, y) }) {
  const bottom = snowcapBottomPoints({ x, y, w, h, seed })
  const midIdx = Math.floor(bottom.length / 2)
  const midPt = bottom[midIdx]
  const s = new THREE.Shape()
  s.moveTo(x, y)
  for (let i = 0; i <= midIdx; i++) s.lineTo(...bottom[i])
  // Sube por una pequeña quebradura central hacia la punta.
  s.lineTo((x + midPt[0]) / 2 + w * 0.04 * (rand(seed * 7) - 0.5), (y + midPt[1]) / 2)
  s.closePath()
  return [s]
}

// CORDILLERA LEJANA SUAVE: silueta continua y redondeada para el horizonte del fondo (sin picos filosos).
export function distantRange({ y = 1.2, amp = 0.85, freq = 0.3, phase = 0.5, seed = 1 } = {}) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  const p2 = phase * 1.9 + seed * 1.3, p3 = phase * 0.7 + seed * 2.7
  for (let x = X0; x <= X1 + 0.01; x += 0.2) {
    const h =
      y +
      amp * 0.55 * Math.sin(x * freq + phase) +
      amp * 0.3 * Math.sin(x * freq * 1.85 + p2) +
      amp * 0.15 * Math.cos(x * freq * 3.1 + p3)
    s.lineTo(x, h)
  }
  s.lineTo(X1, FLOOR)
  s.closePath()
  return [s]
}

// ============================================================================
// SOL, RAYOS, LUNA Y ESTRELLAS
// ============================================================================

export function circle({ x, y, r }) {
  const s = new THREE.Shape()
  s.absarc(x, y, r, 0, Math.PI * 2, false)
  return [s]
}

// ANILLO FESTONEADO DEL SOL: borde ondulado tipo sello o flor de papel para combinar con círculos concéntricos.
export function sunScallop({ x, y, r, lobes = 16, amp = 0.06, rot = 0 }) {
  const s = new THREE.Shape()
  const steps = lobes * 8
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const rr = r * (1 - amp + amp * Math.abs(Math.sin(lobes * 0.5 * (a - rot))))
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr
    if (i === 0) s.moveTo(px, py)
    else s.lineTo(px, py)
  }
  s.closePath()
  return [s]
}

// Los rayos del sol: puntas alternadas con silueta estilizada (base levemente acampanada y punta estilizada).
export function rays({ x, y, r0, r1, n = 12, width = 0.16 }) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.1
    const isAlt = i % 2 === 1
    const len = isAlt ? r1 * 0.78 : r1
    const w = isAlt ? width * 0.72 : width
    const ux = Math.cos(a), uy = Math.sin(a)
    const vx = -uy, vy = ux
    const p0x = x + Math.cos(a - w) * r0, p0y = y + Math.sin(a - w) * r0
    const p1x = x + Math.cos(a + w) * r0, p1y = y + Math.sin(a + w) * r0
    const tipX = x + ux * len, tipY = y + uy * len
    const midR = r0 + (len - r0) * 0.45
    const midW = r0 * w * 0.42
    const s = new THREE.Shape()
    s.moveTo(p0x, p0y)
    s.quadraticCurveTo(x + ux * midR - vx * midW, y + uy * midR - vy * midW, tipX, tipY)
    s.quadraticCurveTo(x + ux * midR + vx * midW, y + uy * midR + vy * midW, p1x, p1y)
    s.closePath()
    return s
  })
}

// RAYOS ONDULADOS: siluetas flameantes en S que giran alrededor del disco solar sin autointersecarse.
export function wavyRays({ x, y, r0, r1, n = 12, width = 0.18, wave = 0.14 }) {
  const segs = 10
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.08
    const ux = Math.cos(a), uy = Math.sin(a)
    const vx = -uy, vy = ux
    const len = i % 2 ? r1 * 0.88 : r1
    const left = [], right = []
    for (let k = 0; k <= segs; k++) {
      const t = k / segs
      const dist = r0 + (len - r0) * t
      const lat = wave * len * 0.25 * Math.sin(t * Math.PI * 1.45)
      const hw = r0 * width * Math.pow(1 - t, 1.15)
      const cx = x + ux * dist + vx * lat, cy = y + uy * dist + vy * lat
      left.push([cx - vx * hw, cy - vy * hw])
      if (k < segs) right.push([cx + vx * hw, cy + vy * hw])
    }
    const s = new THREE.Shape()
    s.moveTo(...left[0])
    for (let k = 1; k < left.length; k++) s.lineTo(...left[k])
    for (let k = right.length - 1; k >= 0; k--) s.lineTo(...right[k])
    s.closePath()
    return s
  })
}

// SEGUNDA CAPA DE RAYOS: rayos finos en forma de aguja/diamante intercalados a medio paso para usar en otro tono.
export function raysLayer2({ x, y, r0, r1, n = 12, width = 0.11 }) {
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2 + 0.1
    const ux = Math.cos(a), uy = Math.sin(a)
    const vx = -uy, vy = ux
    const midR = r0 + (r1 - r0) * 0.32
    const hw = r0 * width * 0.9
    const s = new THREE.Shape()
    s.moveTo(x + Math.cos(a - width * 0.45) * r0, y + Math.sin(a - width * 0.45) * r0)
    s.lineTo(x + ux * midR - vx * hw, y + uy * midR - vy * hw)
    s.lineTo(x + ux * r1, y + uy * r1)
    s.lineTo(x + ux * midR + vx * hw, y + uy * midR + vy * hw)
    s.lineTo(x + Math.cos(a + width * 0.45) * r0, y + Math.sin(a + width * 0.45) * r0)
    s.closePath()
    return s
  })
}

// LUNA EN CUARTO CRECIENTE: construida como contorno único cerrado (arco exterior + arco interior) sin restas ni hoyos.
export function crescentMoon({ x, y, r, thickness = 0.52, angle = 0.35 }) {
  const beta = 0.32 * Math.PI
  const tx = r * Math.cos(beta), ty = r * Math.sin(beta)
  const th = Math.max(0.15, Math.min(1.25, thickness))
  const mx = -r + r * th
  const cx = (r * r - mx * mx) / (2 * (tx - mx))
  const ri = cx - mx
  const angTop = Math.atan2(ty, tx - cx)

  const localPts = []
  const steps = 32
  // Arco exterior (de la punta superior a la inferior pasando por (-r, 0)).
  for (let i = 0; i <= steps; i++) {
    const a = beta + (i / steps) * (Math.PI * 2 - 2 * beta)
    localPts.push([Math.cos(a) * r, Math.sin(a) * r])
  }
  // Arco interior (de la punta inferior de vuelta a la superior pasando por (mx, 0)).
  for (let i = 1; i < steps; i++) {
    const a = (Math.PI * 2 - angTop) - (i / steps) * (Math.PI * 2 - 2 * angTop)
    localPts.push([cx + Math.cos(a) * ri, Math.sin(a) * ri])
  }

  const cosA = Math.cos(angle), sineA = Math.sin(angle)
  const s = new THREE.Shape()
  localPts.forEach(([px, py], i) => {
    const wx = x + px * cosA - py * sineA
    const wy = y + px * sineA + py * cosA
    if (i === 0) s.moveTo(wx, wy)
    else s.lineTo(wx, wy)
  })
  s.closePath()
  return [s]
}

// LUNA LLENA: disco lunar limpio (se combina con `moonCraters` en la capa siguiente).
export function fullMoon({ x, y, r }) {
  return circle({ x, y, r })
}

function craterSpecs({ x, y, r, seed }) {
  const specs = []
  const targets = [
    { a: 0.45, d: 0.42, cr: 0.2 },
    { a: 2.35, d: 0.48, cr: 0.16 },
    { a: 4.1, d: 0.38, cr: 0.22 },
    { a: 5.5, d: 0.56, cr: 0.12 },
    { a: 1.45, d: 0.62, cr: 0.1 },
    { a: 3.15, d: 0.65, cr: 0.09 },
  ]
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]
    const ang = t.a + (rand(seed * 13 + i) - 0.5) * 0.45
    const dist = r * (t.d + (rand(seed * 19 + i) - 0.5) * 0.12)
    const cr = r * t.cr * (0.85 + 0.3 * rand(seed * 29 + i))
    const cx = x + Math.cos(ang) * dist, cy = y + Math.sin(ang) * dist
    if (Math.hypot(cx - x, cy - y) + cr > r * 0.88) continue
    if (specs.some((o) => Math.hypot(o.cx - cx, o.cy - cy) < o.cr + cr + r * 0.06)) continue
    specs.push({ cx, cy, cr, rot: rand(seed * 37 + i) * Math.PI })
  }
  return specs
}

// CRÁTERES DE LA LUNA: formas circulares/ovaladas sueltas dentro del disco lunar (van en otra capa a z + 0,05).
export function moonCraters({ x, y, r, seed = 1 }) {
  return craterSpecs({ x, y, r, seed }).map(({ cx, cy, cr, rot }) => {
    const s = new THREE.Shape()
    s.absellipse(cx, cy, cr, cr * 0.86, 0, Math.PI * 2, false, rot)
    return s
  })
}

// SOMBRA INTERNA DE LOS CRÁTERES: pequeñas medias lunas en el borde superior izquierdo de los cráteres grandes
// (con luz frontal desde arriba-izquierda, el borde proyecta sombra hacia adentro).
export function moonCraterShadows({ x, y, r, seed = 1 }) {
  return craterSpecs({ x, y, r, seed })
    .filter((c) => c.cr >= r * 0.13)
    .flatMap(({ cx, cy, cr }) => crescentMoon({ x: cx, y: cy, r: cr * 0.84, thickness: 0.42, angle: -0.75 }))
}

// ESTRELLA DE 4 PUNTAS: destello estilizado de lados cóncavos curvos.
export function star4({ x, y, r, inner = r * 0.26, rot = 0 }) {
  const s = new THREE.Shape()
  for (let k = 0; k < 4; k++) {
    const a0 = Math.PI / 2 + (k / 4) * Math.PI * 2 + rot
    const am = a0 + Math.PI / 4
    const a1 = a0 + Math.PI / 2
    const p0x = x + Math.cos(a0) * r, p0y = y + Math.sin(a0) * r
    const midX = x + Math.cos(am) * inner, midY = y + Math.sin(am) * inner
    const p1x = x + Math.cos(a1) * r, p1y = y + Math.sin(a1) * r
    // Puntos de control hacia el centro para curvar los lados sin riesgo de autointersección.
    const c1x = x + (p0x + midX - 2 * x) * 0.42, c1y = y + (p0y + midY - 2 * y) * 0.42
    const c2x = x + (midX + p1x - 2 * x) * 0.42, c2y = y + (midY + p1y - 2 * y) * 0.42
    if (k === 0) s.moveTo(p0x, p0y)
    s.quadraticCurveTo(c1x, c1y, midX, midY)
    s.quadraticCurveTo(c2x, c2y, p1x, p1y)
  }
  s.closePath()
  return [s]
}

// ESTRELLA DE 5 PUNTAS: clásica estrella recortada con la punta principal hacia arriba (con `rot = 0`).
export function star5({ x, y, r, inner = r * 0.4, rot = 0 }) {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2 + rot
    const rr = i % 2 === 0 ? r : inner
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr
    if (i === 0) s.moveTo(px, py)
    else s.lineTo(px, py)
  }
  s.closePath()
  return [s]
}

// ============================================================================
// ÁRBOLES Y ARBUSTOS
// ============================================================================

function pineGeometry({ x, y, h, w, tiers, seed }) {
  const sSeed = seed ?? autoSeed(x, y)
  const topY = y + h
  const baseY = y + h * 0.08
  const spanY = topY - baseY
  const right = [], left = []

  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers
    const yy = topY - spanY * Math.pow(t, 0.94)
    const halfBase = (w / 2) * (0.28 + 0.72 * t)
    const rx = x + halfBase * (0.92 + 0.16 * rand(sSeed + i * 7))
    const lx = x - halfBase * (0.92 + 0.16 * rand(sSeed + i * 13))
    const drop = (spanY / tiers) * (0.18 + 0.1 * rand(sSeed + i * 11))
    const dropL = (spanY / tiers) * (0.18 + 0.1 * rand(sSeed + i * 17))
    const ry = yy - drop, ly = yy - dropL

    const rNotch =
      i < tiers
        ? [x + (rx - x) * (0.4 + 0.1 * rand(sSeed + i * 19)), yy + (spanY / tiers) * 0.11]
        : null
    const lNotch =
      i < tiers
        ? [x - (x - lx) * (0.4 + 0.1 * rand(sSeed + i * 23)), yy + (spanY / tiers) * 0.11]
        : null

    right.push({ tip: [rx, ry], notch: rNotch })
    left.push({ tip: [lx, ly], notch: lNotch })
  }

  return { sSeed, topY, baseY, right, left }
}

// UN PINO: pisos irregulares con ramas caídas y curvas orgánicas (recortado a mano), más el tronco cónico.
export function pine({ x, y, h, w, tiers = 5, seed }) {
  const { topY, baseY, right, left } = pineGeometry({ x, y, h, w, tiers, seed })
  const s = new THREE.Shape()
  s.moveTo(x, topY)

  let prev = [x, topY]
  for (const tier of right) {
    // Curva suave hacia la punta caída.
    const cx = prev[0] + (tier.tip[0] - prev[0]) * 0.45
    const cy = prev[1] + (tier.tip[1] - prev[1]) * 0.65
    s.quadraticCurveTo(cx, cy, tier.tip[0], tier.tip[1])
    if (tier.notch) {
      s.quadraticCurveTo(
        (tier.tip[0] + tier.notch[0]) * 0.5,
        tier.tip[1] + (tier.notch[1] - tier.tip[1]) * 0.25,
        tier.notch[0],
        tier.notch[1],
      )
      prev = tier.notch
    }
  }
  // Base curva de la última pollera.
  const lastR = right[right.length - 1].tip
  const lastL = left[left.length - 1].tip
  s.quadraticCurveTo(x, baseY - h * 0.04, lastL[0], lastL[1])

  // Subida por el lado izquierdo en orden inverso.
  for (let i = left.length - 1; i >= 0; i--) {
    const tier = left[i]
    const prevNotch = i > 0 ? left[i - 1].notch : [x, topY]
    const cx = prevNotch[0] + (tier.tip[0] - prevNotch[0]) * 0.45
    const cy = prevNotch[1] + (tier.tip[1] - prevNotch[1]) * 0.65
    if (i < left.length - 1 && tier.notch) {
      s.quadraticCurveTo(
        (tier.tip[0] + tier.notch[0]) * 0.5,
        tier.tip[1] + (tier.notch[1] - tier.tip[1]) * 0.25,
        tier.tip[0],
        tier.tip[1],
      )
    }
    s.quadraticCurveTo(cx, cy, prevNotch[0], prevNotch[1])
  }
  s.closePath()

  // Tronco levemente ensanchado abajo.
  const trunk = new THREE.Shape()
  const tw = w * 0.075
  trunk.moveTo(x - tw * 1.15, y - h * 0.1)
  trunk.lineTo(x + tw * 1.15, y - h * 0.1)
  trunk.lineTo(x + tw * 0.78, baseY + 0.04)
  trunk.lineTo(x - tw * 0.78, baseY + 0.04)
  trunk.closePath()
  return [s, trunk]
}

// SOMBRA DEL PINO: mitad derecha doblada desde la cima hasta el centro inferior para usar a z + 0,05.
export function pineShade({ x, y, h, w, tiers = 5, seed }) {
  const { sSeed, topY, baseY, right } = pineGeometry({ x, y, h, w, tiers, seed })
  const s = new THREE.Shape()
  s.moveTo(x, topY)
  let prev = [x, topY]
  for (const tier of right) {
    s.quadraticCurveTo(
      prev[0] + (tier.tip[0] - prev[0]) * 0.45,
      prev[1] + (tier.tip[1] - prev[1]) * 0.65,
      tier.tip[0],
      tier.tip[1],
    )
    if (tier.notch) {
      s.quadraticCurveTo(
        (tier.tip[0] + tier.notch[0]) * 0.5,
        tier.tip[1] + (tier.notch[1] - tier.tip[1]) * 0.25,
        tier.notch[0],
        tier.notch[1],
      )
      prev = tier.notch
    }
  }
  s.quadraticCurveTo(x + w * 0.12, baseY - h * 0.03, x, baseY - h * 0.01)
  // Sube por una arista sutilmente quebrada en el eje central.
  for (let i = tiers - 1; i >= 1; i--) {
    const yy = baseY + ((topY - baseY) * (tiers - i)) / tiers
    const jx = (rand(sSeed * 13 + i) - 0.5) * w * 0.04
    s.lineTo(x + jx, yy)
  }
  s.closePath()
  return [s]
}

// NIEVE DEL PINO: copos apoyados sobre la punta superior y las ramas laterales del pino.
export function pineSnow({ x, y, h, w, tiers = 5, seed }) {
  const { sSeed, topY, right, left } = pineGeometry({ x, y, h, w, tiers, seed })
  const out = []

  // Copete de nieve en la punta superior.
  const r0 = right[0].tip, l0 = left[0].tip
  const cap = new THREE.Shape()
  cap.moveTo(x, topY)
  cap.lineTo(x + (r0[0] - x) * 0.72, topY + (r0[1] - topY) * 0.72)
  cap.quadraticCurveTo(x, topY + (r0[1] - topY) * 0.45, x + (l0[0] - x) * 0.72, topY + (l0[1] - topY) * 0.72)
  cap.closePath()
  out.push(cap)

  // Mantos de nieve sobre las ramas de los pisos inferiores.
  for (let i = 1; i < tiers; i++) {
    const rPrev = right[i - 1].notch, rTip = right[i].tip
    const lPrev = left[i - 1].notch, lTip = left[i].tip
    const thick = (h / tiers) * 0.24
    for (const [pA, pB, dir] of [[rPrev, rTip, 1], [lPrev, lTip, -1]]) {
      if (!pA || rand(sSeed + i * 31 + dir) < 0.15) continue
      const endX = pA[0] + (pB[0] - pA[0]) * 0.84
      const endY = pA[1] + (pB[1] - pA[1]) * 0.84
      const sn = new THREE.Shape()
      sn.moveTo(pA[0], pA[1] + thick * 0.15)
      sn.quadraticCurveTo((pA[0] + endX) * 0.5, (pA[1] + endY) * 0.5 + thick * 0.35, endX, endY)
      sn.quadraticCurveTo((pA[0] + endX) * 0.5, (pA[1] + endY) * 0.5 - thick * 0.55, pA[0], pA[1] - thick * 0.45)
      sn.closePath()
      out.push(sn)
    }
  }
  return out
}

function roundTreeBalls({ x, y, r, seed }) {
  const cy = y + r * 1.55
  const balls = [{ x, y: cy + r * 0.14, r: r * 0.68 }]
  const lobes = 9
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + (rand(seed + i * 3) - 0.5) * 0.36
    const d = r * (0.46 + 0.16 * rand(seed * 5 + i))
    balls.push({
      x: x + Math.cos(a) * d * 1.12,
      y: cy + Math.sin(a) * d * 0.88,
      r: r * (0.34 + 0.16 * rand(seed * 7 + i)),
    })
  }
  return { cy, balls }
}

// UN ÁRBOL REDONDO: copa esponjosa orgánica con más carácter y tronco con horqueta y raíces.
export function roundTree({ x, y, r, seed = 1 }) {
  const { cy, balls } = roundTreeBalls({ x, y, r, seed })
  const trunk = new THREE.Shape()
  trunk.moveTo(x - r * 0.15, y)
  trunk.lineTo(x + r * 0.15, y)
  trunk.quadraticCurveTo(x + r * 0.08, y + r * 0.5, x + r * 0.075, cy - r * 0.22)
  trunk.lineTo(x + r * 0.42, cy + r * 0.04)
  trunk.lineTo(x + r * 0.34, cy + r * 0.12)
  trunk.quadraticCurveTo(x + r * 0.1, cy - r * 0.04, x + r * 0.02, cy - r * 0.05)
  trunk.lineTo(x - r * 0.02, cy - r * 0.05)
  trunk.quadraticCurveTo(x - r * 0.1, cy - r * 0.04, x - r * 0.34, cy + r * 0.12)
  trunk.lineTo(x - r * 0.42, cy + r * 0.04)
  trunk.lineTo(x - r * 0.075, cy - r * 0.22)
  trunk.quadraticCurveTo(x - r * 0.08, y + r * 0.5, x - r * 0.15, y)
  trunk.closePath()
  return [blob(balls), trunk]
}

// SEGUNDA CAPA DE TONO DEL ÁRBOL REDONDO (SOMBRA): masa de follaje en la parte inferior derecha de la copa.
export function roundTreeShade({ x, y, r, seed = 1 }) {
  const { cy } = roundTreeBalls({ x, y, r, seed })
  const shadeBalls = [
    { x: x + r * 0.22, y: cy - r * 0.14, r: r * 0.56 },
    { x: x + r * 0.52, y: cy - r * 0.04, r: r * 0.36 },
    { x: x + r * 0.06, y: cy - r * 0.36, r: r * 0.38 },
    { x: x - r * 0.25, y: cy - r * 0.32, r: r * 0.3 },
    { x: x + r * 0.45, y: cy + r * 0.24, r: r * 0.32 },
  ]
  return [blob(shadeBalls)]
}

// BRILLO DE COPA REDONDA: ramillete de hojas iluminadas arriba a la izquierda (para apilar a z + 0,05 o + 0,1).
export function roundTreeHighlight({ x, y, r, seed = 1 }) {
  const { cy } = roundTreeBalls({ x, y, r, seed })
  const hiBalls = [
    { x: x - r * 0.24, y: cy + r * 0.34, r: r * 0.42 },
    { x: x - r * 0.5, y: cy + r * 0.14, r: r * 0.3 },
    { x: x + r * 0.06, y: cy + r * 0.48, r: r * 0.28 },
  ]
  return [blob(hiBalls)]
}

// Un arbolito ovalado con contorno orgánico recortado a mano y tronco con base ensanchada.
export function ovalTree({ x, y, h, w, seed = autoSeed(x, y) }) {
  const cy = y + h * 0.62, rx = w / 2, ry = h * 0.38
  const s = new THREE.Shape()
  const steps = 48
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    // Levemente más ahusado arriba y con un suave pulso orgánico.
    const taper = 1 - 0.08 * Math.sin(a)
    const wobble = 1 + 0.035 * Math.sin(a * 3 + seed) + 0.02 * Math.cos(a * 5 - seed * 1.7)
    const px = x + Math.cos(a) * rx * taper * wobble
    const py = cy + Math.sin(a) * ry * wobble
    if (i === 0) s.moveTo(px, py)
    else s.lineTo(px, py)
  }
  s.closePath()

  const stem = new THREE.Shape()
  stem.moveTo(x - w * 0.085, y)
  stem.lineTo(x + w * 0.085, y)
  stem.lineTo(x + w * 0.045, y + h * 0.4)
  stem.lineTo(x - w * 0.045, y + h * 0.4)
  stem.closePath()
  return [s, stem]
}

// VENA CENTRAL DEL ÁRBOL OVALADO: nervadura principal y dos pares de ramitas en ángulo.
export function ovalTreeVein({ x, y, h, w }) {
  return buildTreeVein({ x, y0: y + h * 0.32, y1: y + h * 0.92, w })
}

function cypressProfile(t, seed) {
  const bell = Math.sin(Math.pow(t, 0.72) * Math.PI)
  const ripple = 1 + 0.045 * Math.sin(t * 15 + seed) + 0.025 * Math.cos(t * 24 - seed * 2)
  return Math.max(0, bell * ripple)
}

// CIPRÉS / ÁLAMO ALTO: silueta estilizada en llama/gota ahusada con un borde sutilmente ondulado.
export function cypress({ x, y, h, w = h * 0.28, seed = 1 }) {
  const y0 = y + h * 0.14, span = h * 0.86, steps = 32
  const right = [], left = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const yy = y0 + t * span
    const hw = (w / 2) * cypressProfile(t, seed)
    right.push([x + hw, yy])
    left.push([x - hw, yy])
  }
  const s = new THREE.Shape()
  s.moveTo(x, y0)
  for (const p of right) s.lineTo(...p)
  for (let i = left.length - 1; i >= 0; i--) s.lineTo(...left[i])
  s.closePath()

  const trunk = new THREE.Shape()
  trunk.moveTo(x - w * 0.14, y)
  trunk.lineTo(x + w * 0.14, y)
  trunk.lineTo(x + w * 0.08, y0 + h * 0.08)
  trunk.lineTo(x - w * 0.08, y0 + h * 0.08)
  trunk.closePath()
  return [s, trunk]
}

// SOMBRA DEL CIPRÉS: mitad derecha de la copa para dar volumen tipo hoja doblada.
export function cypressShade({ x, y, h, w = h * 0.28, seed = 1 }) {
  const y0 = y + h * 0.14, span = h * 0.86, steps = 28
  const s = new THREE.Shape()
  s.moveTo(x, y0)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const hw = (w / 2) * cypressProfile(t, seed)
    s.lineTo(x + hw, y0 + t * span)
  }
  s.closePath()
  return [s]
}

// VENA CENTRAL DEL CIPRÉS: tallo central ahusado y nervaduras diagonales limpias en capa aparte.
export function cypressVein({ x, y, h, w = h * 0.28 }) {
  return buildTreeVein({ x, y0: y + h * 0.18, y1: y + h * 0.93, w })
}

function buildTreeVein({ x, y0, y1, w }) {
  const out = []
  const span = y1 - y0
  const spineW = Math.max(0.014, w * 0.045)

  // Vena central ahusada hacia la punta.
  const spine = new THREE.Shape()
  spine.moveTo(x - spineW, y0)
  spine.lineTo(x + spineW, y0)
  spine.lineTo(x + spineW * 0.35, y1)
  spine.lineTo(x - spineW * 0.35, y1)
  spine.closePath()
  out.push(spine)

  // Tres pares de nervaduras laterales separadas de la vena central para evitar autointersecciones.
  const ribs = [
    { t: 0.24, len: w * 0.28 },
    { t: 0.46, len: w * 0.26 },
    { t: 0.68, len: w * 0.18 },
  ]
  const rw = spineW * 0.55
  for (const { t, len } of ribs) {
    const yy = y0 + span * t
    const dy = len * 0.72
    for (const dir of [-1, 1]) {
      const sx = x + dir * (spineW * 1.15)
      const ex = sx + dir * len, ey = yy + dy
      const rib = new THREE.Shape()
      rib.moveTo(sx, yy - rw)
      rib.lineTo(ex, ey)
      rib.lineTo(sx, yy + rw)
      rib.closePath()
      out.push(rib)
    }
  }
  return out
}

// El pasto del frente: briznas curvas variadas de distinta altura e inclinación.
export function grass({ y, tall = 0.35, seed = 1 }) {
  const s = new THREE.Shape()
  s.moveTo(X0, FLOOR)
  let i = 0
  for (let x = X0; x <= X1; x += 0.22, i++) {
    const r = rand(i * 1.7 + seed)
    const r2 = rand(i * 3.1 + seed * 2)
    const baseY = y + Math.sin(x * 0.6 + seed) * 0.08
    const tipH = tall * (0.42 + 0.95 * r)
    const lean = (r2 - 0.5) * 0.12
    const bw = 0.1 + 0.06 * r2
    s.lineTo(x, baseY)
    s.quadraticCurveTo(x + bw * 0.25 + lean * 0.4, baseY + tipH * 0.55, x + bw * 0.5 + lean, baseY + tipH)
    s.quadraticCurveTo(x + bw * 0.75 + lean * 0.4, baseY + tipH * 0.5, x + bw, baseY)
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

// Una flor: cinco pétalos en forma de gota recortada (más orgánicos que elipses simples).
export function petals({ x, y, r }) {
  return Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2
    const ux = Math.cos(a), uy = Math.sin(a)
    const vx = -uy, vy = ux
    const s = new THREE.Shape()
    s.moveTo(x + ux * r * 0.08, y + uy * r * 0.08)
    s.bezierCurveTo(
      x + ux * r * 0.42 - vx * r * 0.34,
      y + uy * r * 0.42 - vy * r * 0.34,
      x + ux * r * 0.96 - vx * r * 0.38,
      y + uy * r * 0.96 - vy * r * 0.38,
      x + ux * r * 1.04,
      y + uy * r * 1.04,
    )
    s.bezierCurveTo(
      x + ux * r * 0.96 + vx * r * 0.38,
      y + uy * r * 0.96 + vy * r * 0.38,
      x + ux * r * 0.42 + vx * r * 0.34,
      y + uy * r * 0.42 + vy * r * 0.34,
      x + ux * r * 0.08,
      y + uy * r * 0.08,
    )
    s.closePath()
    return s
  })
}

// COLINAS ESPONJOSAS: bolitas grandes una al lado de la otra sobre el piso.
export function puffs({ xs, y, r, seed = 1 }) {
  const circles = xs.map((x, i) => ({ x, y: y + (rand(seed * 13 + i) - 0.5) * r * 0.5, r: r * (0.8 + 0.4 * rand(seed * 7 + i)) }))
  circles.push({ x: X0 - 1, y: FLOOR, r: 0.5 }, { x: X1 + 1, y: FLOOR, r: 0.5 })
  return [blob(circles, { flatBottom: FLOOR })]
}

// Matorrales: matitas esponjosas variadas apoyadas en una altura.
export function bushes({ xs, base, r = 0.28 }) {
  return xs.map(([x, y], i) => {
    const s = autoSeed(x, y) + i * 7
    const r0 = r * (0.85 + 0.3 * rand(s))
    const r1 = r * (0.65 + 0.25 * rand(s + 3))
    const r2 = r * (0.6 + 0.25 * rand(s + 5))
    return blob(
      [
        { x: x - r * 0.72, y: y + r1 * 0.45, r: r1 },
        { x: x - r * 0.15, y: y + r0 * 0.65, r: r0 },
        { x: x + r * 0.32, y: y + r * 0.58, r: r * 0.85 },
        { x: x + r * 0.8, y: y + r2 * 0.42, r: r2 },
      ],
      { flatBottom: y - (base ?? 0.05) },
    )
  })
}

function bushCircles({ x, y, w, h, seed }) {
  return [
    { x: x - w * 0.32, y: y + h * 0.32, r: h * 0.46 * (0.9 + 0.2 * rand(seed * 3)) },
    { x: x - w * 0.12, y: y + h * 0.58, r: h * 0.56 * (0.9 + 0.2 * rand(seed * 5)) },
    { x: x + w * 0.14, y: y + h * 0.52, r: h * 0.52 * (0.9 + 0.2 * rand(seed * 7)) },
    { x: x + w * 0.34, y: y + h * 0.28, r: h * 0.42 * (0.9 + 0.2 * rand(seed * 11)) },
  ]
}

// ARBUSTO DETALLADO: mata independiente con varios lóbulos frondosos.
export function bush({ x, y, w = 0.9, h = w * 0.62, seed = 1 }) {
  return [blob(bushCircles({ x, y, w, h, seed }), { flatBottom: y })]
}

// SOMBRA DEL ARBUSTO: banda inferior derecha frondosa para poner a z + 0,05.
export function bushShade({ x, y, w = 0.9, h = w * 0.62, seed = 1 }) {
  return [shadeBandFromCircles(bushCircles({ x, y, w, h, seed }), { base: y, seed, step: 0.025 })]
}

// ============================================================================
// PIEDRAS Y ROCAS FACETADAS
// ============================================================================

function polyFromVerts(verts) {
  const s = new THREE.Shape()
  s.moveTo(...verts[0])
  for (let i = 1; i < verts.length; i++) s.lineTo(...verts[i])
  s.closePath()
  return s
}

function rockGeometry({ x, y, w, h, seed }) {
  const B0 = [x - w * (0.43 + 0.06 * rand(seed * 3)), y]
  const B1 = [x + w * (0.42 + 0.08 * rand(seed * 5)), y]
  const R1 = [x + w * (0.49 + 0.04 * rand(seed * 7)), y + h * (0.34 + 0.12 * rand(seed * 11))]
  const R2 = [x + w * (0.24 + 0.1 * rand(seed * 13)), y + h * (0.76 + 0.12 * rand(seed * 17))]
  const TOP = [x + w * (-0.12 + 0.22 * rand(seed * 19)), y + h * (0.95 + 0.07 * rand(seed * 23))]
  const L2 = [x - w * (0.34 + 0.08 * rand(seed * 29)), y + h * (0.68 + 0.14 * rand(seed * 31))]
  const L1 = [x - w * (0.5 + 0.04 * rand(seed * 37)), y + h * (0.28 + 0.12 * rand(seed * 41))]
  const BM = [x + w * (-0.06 + 0.12 * rand(seed * 43)), y]
  const RM = [(TOP[0] + BM[0]) * 0.5 + w * 0.07, y + h * 0.46]
  return { B0, B1, R1, R2, TOP, L2, L1, BM, RM }
}

// PIEDRA FACETADA (BASE): silueta angular de papel recortado, pensada para combinarse con `rockShade` y `rockHighlight`.
export function rock({ x, y, w = 0.9, h = w * 0.65, seed = 1 }) {
  const { B0, B1, R1, R2, TOP, L2, L1 } = rockGeometry({ x, y, w, h, seed })
  return [polyFromVerts([B0, B1, R1, R2, TOP, L2, L1])]
}

// CARA EN SOMBRA DE LA PIEDRA: faceta derecha plegada desde la arista central hasta la base.
export function rockShade({ x, y, w = 0.9, h = w * 0.65, seed = 1 }) {
  const { B1, R1, R2, TOP, BM, RM } = rockGeometry({ x, y, w, h, seed })
  return [polyFromVerts([BM, B1, R1, R2, TOP, RM])]
}

// CARA ILUMINADA DE LA PIEDRA: faceta superior izquierda donde pega la luz frontal-izquierda.
export function rockHighlight({ x, y, w = 0.9, h = w * 0.65, seed = 1 }) {
  const { TOP, L2, L1, RM } = rockGeometry({ x, y, w, h, seed })
  return [polyFromVerts([L1, RM, TOP, L2])]
}

function bigRockGeometry({ x, y, w, h, seed }) {
  const B0 = [x - w * 0.48, y]
  const B1 = [x + w * 0.48, y]
  const R1 = [x + w * 0.46, y + h * (0.38 + 0.08 * rand(seed * 5))]
  const R2 = [x + w * (0.28 + 0.06 * rand(seed * 7)), y + h * (0.64 + 0.08 * rand(seed * 11))]
  const R3 = [x + w * (0.14 + 0.06 * rand(seed * 13)), y + h * (0.86 + 0.08 * rand(seed * 17))]
  const TOP = [x - w * (0.04 + 0.1 * rand(seed * 19)), y + h]
  const L3 = [x - w * (0.24 + 0.06 * rand(seed * 23)), y + h * (0.78 + 0.1 * rand(seed * 29))]
  const L2 = [x - w * (0.42 + 0.05 * rand(seed * 31)), y + h * (0.48 + 0.1 * rand(seed * 37))]
  const L1 = [x - w * 0.51, y + h * 0.2]
  const BM = [x + w * (-0.04 + 0.1 * rand(seed * 41)), y]
  const M1 = [x + w * 0.05, y + h * 0.38]
  const M2 = [x - w * 0.02, y + h * 0.68]
  return { B0, B1, R1, R2, R3, TOP, L3, L2, L1, BM, M1, M2 }
}

// ROCA GRANDE / PEÑASCO: bloque escarpado de múltiples facetas para primeros planos o laderas.
export function bigRock({ x, y, w = 1.8, h = w * 0.85, seed = 1 }) {
  const { B0, B1, R1, R2, R3, TOP, L3, L2, L1 } = bigRockGeometry({ x, y, w, h, seed })
  return [polyFromVerts([B0, B1, R1, R2, R3, TOP, L3, L2, L1])]
}

// CARA EN SOMBRA DE LA ROCA GRANDE: pliegue vertical quebrado sobre el flanco derecho.
export function bigRockShade({ x, y, w = 1.8, h = w * 0.85, seed = 1 }) {
  const { B1, R1, R2, R3, TOP, BM, M1, M2 } = bigRockGeometry({ x, y, w, h, seed })
  return [polyFromVerts([BM, B1, R1, R2, R3, TOP, M2, M1])]
}

function pebbleSpecs({ x, y, w, r, n, seed }) {
  const items = []
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1)
    const px = x - w * 0.42 + f * w * 0.84 + (rand(seed * 11 + i) - 0.5) * r * 0.6
    const py = y + (rand(seed * 17 + i) - 0.5) * r * 0.25
    const pw = r * (1.5 + 1.1 * rand(seed * 23 + i))
    const ph = pw * (0.55 + 0.22 * rand(seed * 31 + i))
    items.push({ px, py, pw, ph, pSeed: seed * 100 + i * 13 })
  }
  return items
}

// GRUPO DE PIEDRITAS: conjunto orgánico de cantos rodados pequeños apoyados alrededor de (x, y).
export function pebbles({ x, y, w = 1.2, r = 0.13, n = 5, seed = 1 }) {
  return pebbleSpecs({ x, y, w, r, n, seed }).flatMap(({ px, py, pw, ph, pSeed }) =>
    rock({ x: px, y: py, w: pw, h: ph, seed: pSeed }),
  )
}

// SOMBRA DE LAS PIEDRITAS: faceta derecha para acompañar a `pebbles` a z + 0,04.
export function pebblesShade({ x, y, w = 1.2, r = 0.13, n = 5, seed = 1 }) {
  return pebbleSpecs({ x, y, w, r, n, seed }).flatMap(({ px, py, pw, ph, pSeed }) =>
    rockShade({ x: px, y: py, w: pw, h: ph, seed: pSeed }),
  )
}