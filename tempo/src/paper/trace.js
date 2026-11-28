// EL CALCO: de una imagen de referencia (por ejemplo, una que genera Gemini en AI Studio con colores planos) a un diseño
// de papel en capas, punto a punto, sin dibujar nada a mano. La idea viene del «robot de papel» (exploración de
// noviembre, `temp/robot-papel`): primero cada píxel se lleva a su color de papel, después se calca con imagetracerjs.
//
// Cómo arma las hojas:
//   1. Reduce la imagen a N colores (los papeles) con la cuantización de imagetracerjs.
//   2. Ordena los papeles de atrás hacia adelante por la altura media de sus píxeles: lo de arriba de la imagen (el
//      cielo, el sol, las nubes) va atrás; lo de abajo (las colinas del frente, el pasto) adelante.
//   3. Cada hoja calca SU color MÁS todo lo que está delante de ella, como un recorte de papel de verdad: las hojas de
//      atrás son enteras y las de adelante se apoyan encima. Si se calcara cada color suelto, las piezas encajarían como
//      un mosaico y al inclinar la cámara se abrirían rendijas entre ellas.
//   4. La imagen se estira por los bordes (repitiendo el borde) para que las hojas pasen por detrás del marco y al
//      inclinar la cámara nunca se vea su corte.
import * as THREE from 'three'
import ImageTracer from 'imagetracerjs'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { OPEN_W, OPEN_H } from './engine.js'

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`no se pudo cargar ${url}`))
    img.src = url
  })
}

// Dos papeles más parecidos que esto (distancia en RGB) son el mismo papel.
const MERGE = 18
// Cuánto se mete una hoja por debajo de lo que tiene adelante, en pixeles: su borde queda escondido detrás y, al
// inclinar la cámara, no asoma como un filete de otro color.
const TUCK = 4

const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

// El calco de una máscara (blanco = la hoja) a formas de Three, en pixeles de la imagen estirada.
function traceMask(mask, w, h) {
  const data = new ImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    const v = mask[i] ? 255 : 0
    data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = v
    data.data[i * 4 + 3] = 255
  }
  const opts = { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], numberofcolors: 2, colorsampling: 0,
    ltres: 1, qtres: 1, pathomit: 10, rightangleenhance: false, blurradius: 0, linefilter: true, roundcoords: 2, viewbox: true }
  ImageTracer.checkoptions(opts)
  const svg = ImageTracer.getsvgstring(ImageTracer.imagedataToTracedata(data, opts), opts)
  const { paths } = new SVGLoader().parse(svg)
  return paths.filter((p) => (p.userData?.style?.fill || '').replace(/\s/g, '') === 'rgb(255,255,255)').flatMap((p) => SVGLoader.createShapes(p))
}

// Achica una máscara k pixeles hacia adentro (mínimo en una ventana de 2k+1, en dos pasadas).
function erode(m, w, h, k) {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let run = 0
    for (let x = 0; x < w; x++) { run = m[y * w + x] ? run + 1 : 0; tmp[y * w + x] = run }
  }
  // horizontal: un píxel queda si tiene k encendidos a cada lado
  const hz = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = x + k; hz[y * w + x] = e < w && tmp[y * w + e] >= 2 * k + 1 ? 1 : 0 }
  for (let x = 0; x < w; x++) {
    let run = 0
    for (let y = 0; y < h; y++) { run = hz[y * w + x] ? run + 1 : 0; tmp[y * w + x] = run }
    for (let y = 0; y < h; y++) { const e = y + k; out[y * w + x] = e < h && tmp[e * w + x] >= 2 * k + 1 ? 1 : 0 }
  }
  return out
}

// Lleva una forma de pixeles a unidades de la boca (16 × 9), con el y hacia arriba.
function toUnits(shape, { pad, w, h }) {
  const map = (v) => new THREE.Vector2(((v.x - pad) / w) * OPEN_W - OPEN_W / 2, OPEN_H / 2 - ((v.y - pad) / h) * OPEN_H)
  const { shape: outer, holes } = shape.extractPoints(6)
  const s = new THREE.Shape(outer.map(map))
  s.holes = holes.map((hp) => new THREE.Path(hp.map(map)))
  return s
}

// Arma un diseño desde una imagen. `colors`: cuántos papeles; `width`: a qué ancho se calca (más chico = más rápido y
// con menos detalle).
export async function traceDesign({ id, name, trace, colors = 12, width = 520, room = '#17181c' }) {
  const img = await loadImage(trace)
  const w = width, h = Math.round((img.naturalHeight / img.naturalWidth) * width)
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, w, h)
  const imageData = g.getImageData(0, 0, w, h)

  // 1. los papeles: cada píxel a su color
  const q = ImageTracer.colorquantization(imageData, ImageTracer.checkoptions({ numberofcolors: colors, colorsampling: 2, colorquantcycles: 4, mincolorratio: 0, blurradius: 0 }))
  const idx = new Int16Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = q.array[y + 1][x + 1]

  // 1b. limpiar: juntar los papeles casi iguales (un cielo con un degradé leve sale en tres tonos) y pasar dos veces un
  //     filtro de mayoría de 3 × 3, que se lleva las astillas del ruido de la compresión
  const P = q.palette.length, area = new Float64Array(P)
  for (const c of idx) if (c >= 0) area[c]++
  const into = q.palette.map((_, c) => c)
  const dist = (a, b) => Math.hypot(q.palette[a].r - q.palette[b].r, q.palette[a].g - q.palette[b].g, q.palette[a].b - q.palette[b].b)
  const byArea = into.slice().sort((a, b) => area[b] - area[a])
  for (const c of byArea) for (const big of byArea) {
    if (big === c || area[big] < area[c] || into[big] !== big) continue
    if (dist(c, big) < MERGE) { into[c] = big; break }
  }
  for (let i = 0; i < idx.length; i++) if (idx[i] >= 0) idx[i] = into[idx[i]]
  for (let pass = 0; pass < 2; pass++) {
    const out = idx.slice(), votes = new Int16Array(P)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      votes.fill(0)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = idx[(y + dy) * w + x + dx]; if (c >= 0) votes[c]++ }
      let best = idx[y * w + x], bv = 0
      for (let c = 0; c < P; c++) if (votes[c] > bv) { bv = votes[c]; best = c }
      out[y * w + x] = best
    }
    idx.set(out)
  }

  // 2. el orden: primero por la altura media de cada papel (lo de arriba de la imagen, atrás); después, lo que está casi
  //    todo rodeado por otro papel más grande va DELANTE de ese papel (un pino sobre su colina, la nieve sobre su
  //    montaña, una nube sobre el cielo): si no, se ve hundido, a través de un hueco de la hoja de adelante.
  const sum = new Float64Array(P), count = new Float64Array(P), touch = Array.from({ length: P }, () => new Float64Array(P))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = idx[y * w + x]; if (c < 0) continue
    sum[c] += y; count[c]++
    if (x + 1 < w) { const d = idx[y * w + x + 1]; if (d >= 0 && d !== c) { touch[c][d]++; touch[d][c]++ } }
    if (y + 1 < h) { const d = idx[(y + 1) * w + x]; if (d >= 0 && d !== c) { touch[c][d]++; touch[d][c]++ } }
  }
  const order = q.palette.map((_, c) => c).filter((c) => count[c] > idx.length * 0.002).sort((a, b) => sum[a] / count[a] - sum[b] / count[b])
  const sitsOn = (a) => {                                 // ¿sobre qué papel está apoyado a? (el que más borde le toca)
    let best = -1, bv = 0, total = 0
    for (const b of order) { total += touch[a][b]; if (b !== a && touch[a][b] > bv) { bv = touch[a][b]; best = b } }
    return best >= 0 && count[best] > count[a] && bv > total * 0.55 ? best : -1
  }
  for (let round = 0; round < order.length; round++) {
    let moved = false
    for (const a of order.slice()) {
      const b = sitsOn(a)
      if (b < 0) continue
      const ia = order.indexOf(a), ib = order.indexOf(b)
      if (ia < ib) { order.splice(ia, 1); order.splice(order.indexOf(b) + 1, 0, a); moved = true }
    }
    if (!moved) break
  }
  const rank = new Int16Array(P).fill(-1)
  order.forEach((c, r) => { rank[c] = r })

  // 3 y 4. cada hoja: su papel y todo lo de adelante, en la imagen estirada por los bordes
  const pad = Math.round(w * 0.24), W = w + 2 * pad, H = h + 2 * pad
  const at = (x, y) => idx[Math.min(h - 1, Math.max(0, y - pad)) * w + Math.min(w - 1, Math.max(0, x - pad))]
  const layers = []
  const zBack = -6.0, zFront = -0.45
  for (let r = 1; r < order.length; r++) { // la hoja 0 (lo más de atrás, el cielo) es el fondo
    const own = new Uint8Array(W * H), front = new Uint8Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = at(x, y), k = c >= 0 ? rank[c] : -1; own[y * W + x] = k === r ? 1 : 0; front[y * W + x] = k > r ? 1 : 0 }
    const under = erode(front, W, H, TUCK), mask = new Uint8Array(W * H)
    for (let i = 0; i < mask.length; i++) mask[i] = own[i] | under[i]
    const shapes = traceMask(mask, W, H).map((s) => toUnits(s, { pad, w, h }))
    if (!shapes.length) continue
    const z = zBack + ((zFront - zBack) * (r - 1)) / Math.max(1, order.length - 2)
    layers.push({ id: `p${r}`, color: hex(q.palette[order[r]]), z, shapes: () => shapes })
  }
  return { id, name, room, sky: hex(q.palette[order[0]]), layers, traced: { colors: order.length, width: w } }
}
