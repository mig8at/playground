// LOS PANELES DEL TABLERO LED (la pared de 6 × 2 paneles P4: 384 × 64 LEDs, la versión 3 del artifact de la tarea #141),
// ordenados de lo que Tempo ya puede alimentar con su memoria hasta lo que pide otra fuente. Se sacan de a uno: el que
// tiene `draw` ya está hecho con datos reales; los demás dicen qué les falta.
//
// `draw(b, t, data)`: b es el búfer de 384 × 64, t los segundos desde que entró la escena y data lo que da la API de
// Tempo (`metrics.values` y lo demás del estado). Todo sale de la memoria: un panel nunca le pregunta a la base.
import { BILL, C, ICONS, MEDAL, art, bar, cx, ease, firstOf, fmt, hash, head, mix, mul, px, rect, rx, sparkles, text, tw, typed, wave } from './engine.js'

export const TIERS = [
  { id: 1, title: 'Con la memoria de hoy', desc: 'Lo que Tempo ya trae cada minuto: solicitudes, ventas y montos del día.' },
  { id: 2, title: 'Con una consulta más', desc: 'Una lectura nueva a la base, a otro ritmo (cada 10 min o cada día).' },
  { id: 3, title: 'Cartera CreditopX', desc: 'Las tablas de cartera: pagos, cuotas, mora y cortes.' },
  { id: 4, title: 'Otra fuente', desc: 'Fuera de la base: monitoreo, Jira, las tiendas de apps o el equipo.' },
]

// LOS EVENTOS, COMO UN STREAM: lo que entra a la memoria cada minuto se reproduce con 2 minutos de retraso, cada uno a
// la hora en que pasó en la base. Así los sapitos llegan espaciados como llegaron las personas, no de a montones.
const DELAY = 120e3
const at = (e) => new Date(e.at).getTime()

// La primera venta más reciente de ese tipo en la memoria (de hoy o de ayer).
function latestFirst(data, type) {
  return [...(data?.firsts || []), ...(data?.events || [])].filter((e) => e.type === type).sort((a, b) => at(b) - at(a))[0]
}
// Un nombre que quepa al lado de la medalla (a escala 3, como lo dibuja `firstOf`): si no entra, se corta con un punto.
function fitName(b, name) {
  const n = (name || '').toUpperCase().replace(/\s+/g, ' ').trim(), room = b.w - 24 - 8 - 8
  if (tw(n, 3) <= room) return { name: n }
  let s = n
  while (tw(s + '.', 3) > room && s.length > 4) s = s.slice(0, -1)
  return { name: s.trimEnd() + '.' }
}
const hhmm = (ms) => new Date(ms).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false })
function firstSale(b, t, data, type, what) {
  const e = latestFirst(data, type)
  if (!e) {
    head(b, what, C.hNeg, 'HOY', C.gray, t)
    const msg = 'TODAVIA NINGUNA'
    text(b, msg, cx(b, msg, 2), 28, 2, mul(C.bLav, ease(t / 0.8)))
    return
  }
  const who = type === 'first_sale.lender' ? e.lender : e.merchant
  const f = fitName(b, who)
  const today = new Date(e.at).toDateString() === new Date().toDateString()
  firstOf(b, t, { icon: 'medal', what: 'PRIMERA VENTA', name: f.name, foot: `${today ? 'HOY' : 'AYER'} A LAS ${hhmm(at(e))}` })
}

// EL TOP DEL AÑO: tres filas con medalla, nombre, barra y cifra; entran de a una desde la derecha.
function topYear(b, t, title, rows) {
  head(b, title, C.hNeg, null, C.gray, t)
  rows = (rows || []).slice(0, 3)
  if (!rows.length) { const msg = 'CARGANDO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
  const ys = [17, 33, 49], bx = 150, vw = tw(fmt(rows[0].n), 1), bmax = b.w - 2 - vw - 6 - bx
  rows.forEach(({ name, n }, i) => {
    const t0 = 0.2 + i * 0.2, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = ys[i]
    if (off >= b.w) return
    for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) if ((dx - 2) ** 2 + (dy - 2) ** 2 <= 5) px(b, 2 + off + dx, y + 1 + dy, MEDAL[i])
    let label = (name || '').toUpperCase()
    while (tw(label, 1) > bx - 18 && label.length > 3) label = label.slice(0, -1)
    text(b, label, 12 + off, y, 1, i === 0 ? C.amber : C.white)
    const g = ease((t - t0 - 0.3) / 0.9)
    rect(b, bx + off, y + 1, Math.max(1, Math.round(((bmax * n) / rows[0].n) * g)), 5, i === 0 ? C.amber : C.amberDim)
    const v = fmt(n * g)
    text(b, v, rx(b, v, 1) + off, y, 1, i === 0 ? C.amber : C.white)
  })
}
const MONTHS = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
const monthName = (ym) => MONTHS[+ym.slice(5, 7) - 1]
const MON = (d = new Date()) => MONTHS[d.getMonth()].slice(0, 3)
// Sin meta cargada: el panel lo dice, en vez de inventar una.
function noGoal(b, t, title) {
  head(b, title, C.hNeg, null, C.gray, t)
  const msg = 'SIN META CARGADA'
  text(b, msg, cx(b, msg, 2), 26, 2, mul(C.bLav, ease(t / 0.8)))
}
const pctDelta = (now, before) => (before ? `${now >= before ? '+' : ''}${Math.round((100 * (now - before)) / before)}%` : '')
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// EL TICKER (estilo Bloomberg): cintas que corren de derecha a izquierda con cada entidad o comercio, sus ventas de
// hoy y la variación contra ayer a esta misma hora. Ámbar sobre negro, verde lo que sube, rojo lo que baja.
const AMBER = [255, 168, 28], AMBER_DIM = [90, 58, 10], BLACK = [0, 0, 0]
const shortName = (n) => { let s = (n || '').toUpperCase().replace(/\s+/g, ' ').trim(); if (s.length > 18) s = s.slice(0, 17).trimEnd() + '.'; return s }
function tickerSegments(items) {
  const segs = []
  for (const it of items) {
    segs.push([shortName(it.name) + ' ', AMBER], [fmt(it.today) + ' ', C.white])
    if (!it.yesterday) segs.push([it.today ? 'NUEVO' : '-', it.today ? AMBER : C.gray])
    else {
      const p = Math.round((100 * (it.today - it.yesterday)) / it.yesterday)
      segs.push(p > 0 ? [`▲${p}%`, C.green] : p < 0 ? [`▼${-p}%`, C.red] : ['=0%', C.gray])
    }
    segs.push(['   ·   ', AMBER_DIM])
  }
  return segs
}
// Una cinta: el texto corre y, a la izquierda, una etiqueta fija tapa lo que entra (ENT, COM).
function tickerLane(b, t, items, { y, k, speed, tag }) {
  const TAG = 34, segs = tickerSegments(items)
  const width = segs.reduce((a, [s]) => a + [...s].length * 6 * k, 0)
  if (!width) text(b, 'SIN VENTAS TODAVIA', TAG + 6, y + ((7 * k - 7) >> 1), 1, C.gray)
  else {
    let x = TAG + 4 - ((t * speed) % width)
    while (x < b.w) {
      for (const [str, col] of segs) {
        const w = [...str].length * 6 * k
        if (x + w > TAG && x < b.w) text(b, str, x, y, k, col)
        x += w
      }
    }
  }
  rect(b, 0, y - 3, TAG, 7 * k + 6, BLACK)
  rect(b, 0, y - 3, 2, 7 * k + 6, AMBER)
  text(b, tag, 5, y + ((7 * k - 7) >> 1), 1, AMBER)
}

// LA TABLA DE MERCADO (estilo Bloomberg): cinco filas con nombre, hoy, ayer a esta hora, variación y la mini curva de
// las ventas de hoy por hora. Alterna entre entidades y comercios.
function marketTable(b, t, rows, title) {
  const COL = { name: 2, today: 214, yest: 254, chg: 298, spark: 306 }
  // la cabecera: el título invertido (negro sobre ámbar), como las barras de un terminal, y los nombres de las columnas
  const tw0 = tw(title, 1) + 6
  rect(b, 0, 0, tw0, 9, AMBER); text(b, title, 3, 1, 1, BLACK)
  text(b, 'HOY', COL.today - tw('HOY', 1), 1, 1, mul(AMBER, 0.6))
  text(b, 'AYER', COL.yest - tw('AYER', 1), 1, 1, mul(AMBER, 0.6))
  text(b, 'VAR', COL.chg - tw('VAR', 1), 1, 1, mul(AMBER, 0.6))
  text(b, 'HOY POR HORA', COL.spark + 4, 1, 1, mul(AMBER, 0.6))
  rect(b, 0, 10, b.w, 1, AMBER_DIM)
  if (!rows.length) { const msg = 'SIN VENTAS TODAVIA'; text(b, msg, cx(b, msg, 1), 32, 1, C.gray); return }
  const hourNow = new Date().getHours()
  rows.slice(0, 5).forEach((r, i) => {
    const y = 13 + i * 10, a = ease((t - i * 0.12) / 0.35)
    if (a <= 0) return
    if (i % 2) rect(b, 0, y - 1, b.w, 9, [14, 12, 8])                 // filas alternadas, apenas marcadas
    let name = shortName(r.name)
    while (tw(name, 1) > COL.today - 40 && name.length > 4) name = name.slice(0, -1)
    text(b, name, COL.name, y, 1, mul(AMBER, a))
    const n = fmt(r.today * ease((t - i * 0.12) / 1.2))
    text(b, n, COL.today - tw(n, 1), y, 1, mul(C.white, a))
    const yv = fmt(r.yesterday)
    text(b, yv, COL.yest - tw(yv, 1), y, 1, mul(C.gray, a))
    let chg = 'NUEVO', col = AMBER
    if (r.yesterday) {
      const p = Math.round((100 * (r.today - r.yesterday)) / r.yesterday)
      chg = p > 0 ? `▲${p}%` : p < 0 ? `▼${-p}%` : '=0%'; col = p > 0 ? C.green : p < 0 ? C.red : C.gray
    } else if (!r.today) { chg = '-'; col = C.gray }
    text(b, chg, COL.chg - tw(chg, 1), y, 1, mul(col, a))
    // la mini curva: 24 barritas de 3 px (una por hora), la hora en curso más clara
    const hs = r.hours || [], max = Math.max(1, ...hs)
    for (let h = 0; h < 24; h++) {
      const bh = hs[h] ? Math.max(1, Math.round((7 * hs[h]) / max)) : 0
      const x = COL.spark + 4 + h * 3
      if (h > hourNow) continue
      if (!bh) { px(b, x, y + 6, AMBER_DIM); continue }
      rect(b, x, y + 7 - bh, 2, bh, mul(h === hourNow ? C.green : [40, 150, 100], a))
    }
  })
}

// LOS MOVERS (estilo Bloomberg): dos columnas, los que más suben y los que más bajan hoy contra ayer a esta hora.
function moversColumn(b, t, rows, { x0, w, up }) {
  const col = up ? C.green : C.red, head = up ? '▲ SUBEN' : '▼ BAJAN'
  text(b, head, x0 + 2, 13, 1, col)
  if (!rows.length) { text(b, up ? 'NADIE TODAVIA' : 'NADIE', x0 + 2, 26, 1, C.gray); return }
  rows.slice(0, 4).forEach((r, i) => {
    const y = 23 + i * 10, a = ease((t - 0.15 - i * 0.12) / 0.35)
    if (a <= 0) return
    const d = r.today - r.yesterday, ds = `${d > 0 ? '+' : ''}${d}`
    const pct = r.yesterday ? `${Math.round((100 * d) / r.yesterday)}%` : 'NUEVO'
    const right = `${ds} ${pct}`
    let name = shortName(r.name)
    while (tw(name, 1) > w - tw(right, 1) - 12 && name.length > 4) name = name.slice(0, -1)
    text(b, name, x0 + 2, y, 1, mul(AMBER, a))
    text(b, ds, x0 + w - 4 - tw(right, 1), y, 1, mul(col, a))
    text(b, pct, x0 + w - 4 - tw(pct, 1), y, 1, mul(col, a * 0.6))
  })
}

// millones, como en el tablero: «$506 M»
const millions = (v) => `$${fmt(Math.round(v / 1e6))} M`

export const PANELS = [
  // ── 1 · con la memoria de hoy ──
  {
    id: 'today-sales', label: 'Ventas de hoy', tier: 1,
    desc: 'Las ventas (créditos desembolsados) de hoy y su monto, contra las que llevábamos ayer a esta misma hora.',
    draw(b, t, data) {
      const m = data?.metrics?.values || {}
      const v = m.sales_today || 0, prev = m.sales_yesterday || 0, amount = m.sales_amount_today || 0
      const cur = v * ease(t / 1.6), num = fmt(cur)
      const pct = prev ? Math.round((100 * (v - prev)) / prev) : 0
      const d = `${pct >= 0 ? '+' : ''}${pct}%`, up = pct >= 0, da = ease((t - 1.4) / 0.5)
      head(b, 'VENTAS DE HOY', C.hNeg, 'VS AYER', C.gray, t)
      const flap = (t * 3 | 0) % 2
      art(b, ICONS.bill, 2, 12 + flap, 2, BILL)
      text(b, num, 32, 14, 3, C.white)
      text(b, millions(amount), 32 + tw(fmt(v), 3) + 8, 21, 1, C.gray)
      if (prev) text(b, d, rx(b, d, 3), 14, 3, mul(up ? C.green : C.red, da))
      const top = Math.max(v, prev, 1), bx = 32, bw = b.w - 2 - 24 - bx // hoy y ayer, en la misma escala
      text(b, 'HOY', 2, 42, 1, C.gray); bar(b, bx, 42, bw, 5, cur / top, C.green, t)
      text(b, fmt(cur), rx(b, fmt(cur), 1), 41, 1, C.white)
      const pa = ease((t - 0.4) / 1.4)
      text(b, 'AYER', 2, 53, 1, C.gray); rect(b, bx, 53, bw, 5, C.dim); rect(b, bx, 53, Math.round((bw * prev) / top * pa), 5, C.bLav)
      text(b, fmt(prev), rx(b, fmt(prev), 1), 52, 1, C.gray)
    },
  },
  {
    id: 'ticker', label: 'Ticker (Bloomberg)', tier: 1,
    desc: 'Dos cintas que corren, como las de la bolsa: arriba las entidades y abajo los comercios, cada uno con sus ventas de hoy y la variación contra ayer a esta misma hora (verde sube, rojo baja; «nuevo» si ayer a esta hora no llevaba ninguna). Abajo, el total. Sale de la memoria de Tempo.',
    draw(b, t, data) {
      const m = data?.metrics || {}, v = m.values || {}, tk = m.tickers || []
      // la cabecera, como la barra de un terminal
      text(b, 'CREDITOP', 2, 2, 1, AMBER)
      text(b, 'VENTAS HOY VS AYER A ESTA HORA', 2 + tw('CREDITOP ', 1) + 4, 2, 1, mul(AMBER, 0.6))
      const now = new Date(), hm = String(now.getHours()).padStart(2, '0') + (now.getSeconds() % 2 ? ':' : ' ') + String(now.getMinutes()).padStart(2, '0')
      text(b, hm, rx(b, hm, 1), 2, 1, C.white)
      rect(b, 0, 11, b.w, 1, AMBER_DIM)
      tickerLane(b, t, tk.filter((x) => x.kind === 'lender'), { y: 16, k: 2, speed: 34, tag: 'ENT' })
      rect(b, 0, 34, b.w, 1, AMBER_DIM)
      tickerLane(b, t + 7, tk.filter((x) => x.kind === 'merchant'), { y: 39, k: 2, speed: 27, tag: 'COM' })
      // el total, al pie
      const today = v.sales_today || 0, yest = v.sales_yesterday || 0
      const p = yest ? Math.round((100 * (today - yest)) / yest) : 0
      const d = yest ? (p >= 0 ? `▲${p}%` : `▼${-p}%`) : '', tot = `TOTAL ${fmt(today)} `
      const tx = b.w - 2 - tw(tot + d, 1)
      text(b, 'TOTAL', tx, 57, 1, AMBER); text(b, fmt(today), tx + tw('TOTAL ', 1) + 1, 57, 1, C.white)
      if (d) text(b, d, tx + tw(tot, 1) + 1, 57, 1, p >= 0 ? C.green : C.red)
    },
  },
  {
    id: 'market', label: 'Tabla de mercado (Bloomberg)', tier: 1,
    desc: 'Las cinco entidades y los cinco comercios que más venden hoy, como el monitor de un terminal: ventas de hoy, las de ayer a esta hora, la variación y la mini curva de las ventas de hoy por hora (la hora en curso, más clara). Alterna entre entidades y comercios cada 10 segundos.',
    draw(b, t, data) {
      const tk = data?.metrics?.tickers || [], lap = Math.floor(t / 10), local = t - lap * 10
      const kind = lap % 2 ? 'merchant' : 'lender'
      marketTable(b, local, tk.filter((x) => x.kind === kind), kind === 'lender' ? 'ENTIDADES' : 'COMERCIOS')
    },
  },
  {
    id: 'movers', label: 'Suben y bajan hoy (Bloomberg)', tier: 1,
    desc: 'Los que más suben y los que más bajan hoy contra ayer a esta misma hora, de todas las entidades y comercios (no sólo los que más venden). Se ordena por diferencia de ventas, no por porcentaje: con números chicos «de 1 a 2» sería +100 % y no dice nada. Alterna entre entidades y comercios cada 10 segundos.',
    draw(b, t, data) {
      const mv = data?.metrics?.movers || {}, lap = Math.floor(t / 10), local = t - lap * 10
      const kind = lap % 2 ? 'merchant' : 'lender', m = mv[kind] || {}
      const title = kind === 'lender' ? 'ENTIDADES' : 'COMERCIOS'
      rect(b, 0, 0, tw(title, 1) + 6, 9, AMBER); text(b, title, 3, 1, 1, BLACK)
      text(b, 'HOY VS AYER A ESTA HORA', tw(title, 1) + 14, 1, 1, mul(AMBER, 0.6))
      rect(b, 0, 10, b.w, 1, AMBER_DIM)
      rect(b, 192, 13, 1, 48, AMBER_DIM)
      moversColumn(b, local, m.up || [], { x0: 0, w: 190, up: true })
      moversColumn(b, local, m.down || [], { x0: 194, w: 190, up: false })
    },
  },
  {
    id: 'intraday', label: 'Gráfico intradía (Bloomberg)', tier: 1,
    desc: 'Las ventas acumuladas de hoy, de 15 en 15 minutos, como la línea de una acción, con la de ayer punteada detrás (el día entero). Arriba, el último valor y su variación contra ayer a esta misma hora.',
    draw(b, t, data) {
      const v = data?.metrics?.values || {}, id = data?.metrics?.intraday || {}
      const T = id.today || [], Y = id.yesterday || []
      // la cabecera
      text(b, 'CREDITOP', 2, 2, 1, AMBER)
      text(b, 'VENTAS DE HOY · INTRADIA', 2 + tw('CREDITOP ', 1) + 4, 2, 1, mul(AMBER, 0.6))
      const now = T.length ? T[T.length - 1] : 0, ref = Y.length ? Y[Math.min(Y.length - 1, Math.max(0, T.length - 1))] : 0
      const p = ref ? Math.round((100 * (now - ref)) / ref) : 0
      const d = ref ? (p >= 0 ? `▲${p}%` : `▼${-p}%`) : '', val = fmt(now)
      if (d) text(b, d, b.w - 2 - tw(d, 1), 2, 1, p >= 0 ? C.green : C.red)
      text(b, val, b.w - 2 - tw(d, 1) - 6 - tw(val, 1), 2, 1, C.white)
      rect(b, 0, 11, b.w, 1, AMBER_DIM)
      // el gráfico: 96 tramos de 4 px; la escala, el máximo de los dos días
      const X0 = 0, top = 14, bottom = 53, H = bottom - top, max = Math.max(1, ...T, ...Y)
      const xOf = (i) => X0 + i * 4 + 2, yOf = (n) => bottom - Math.round((H * n) / max)
      for (const h of [6, 12, 18]) {                              // las horas: rayita y número
        const x = xOf(h * 4)
        for (let y = top; y <= bottom; y += 3) px(b, x, y, [26, 18, 6])
        text(b, String(h), x - (tw(String(h), 1) >> 1), 57, 1, mul(AMBER, 0.45))
      }
      rect(b, 0, bottom + 1, b.w, 1, AMBER_DIM)
      for (let i = 0; i < Y.length; i += 1) if (i % 2 === 0) px(b, xOf(i), yOf(Y[i]), C.gray) // ayer, punteada
      const shown = Math.min(T.length, Math.round(T.length * ease(t / 1.6)))
      for (let i = 1; i < shown; i++) {                           // hoy: la línea, unida, y relleno tenue debajo
        const x0 = xOf(i - 1), y0 = yOf(T[i - 1]), x1 = xOf(i), y1 = yOf(T[i])
        for (let x = x0; x <= x1; x++) {
          const y = Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1))
          for (let yy = y + 1; yy <= bottom; yy++) px(b, x, yy, [8, 40, 26])
          px(b, x, y, C.green)
        }
      }
      if (shown && shown === T.length) {                          // el último valor: un punto que late
        const x = xOf(T.length - 1), y = yOf(now), on = (t * 2 | 0) % 2
        rect(b, x - 1, y - 1, 3, 3, on ? C.white : C.green)
      }
    },
  },
  {
    id: 'index', label: 'Índice del día (Bloomberg)', tier: 1,
    desc: 'Un solo número: 100 es lo que solían llevar a esta hora los mismos días de la semana de las últimas 4 semanas (los viernes, si hoy es viernes). Arriba de 100 vamos mejor; abajo, peor. A la derecha, su curva en el día, con la raya de 100.',
    draw(b, t, data) {
      const ix = data?.metrics?.index
      const DAYS = ['DOMINGOS', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADOS']
      const n = ix?.days?.length || 0
      text(b, 'INDICE CREDITOP', 2, 2, 1, AMBER)
      const note = n ? `100 = ULT. ${n} ${DAYS[new Date().getDay()]} A ESTA HORA` : '100 = LO NORMAL A ESTA HORA'
      text(b, note, b.w - 2 - tw(note, 1), 2, 1, mul(AMBER, 0.55))
      rect(b, 0, 11, b.w, 1, AMBER_DIM)
      if (!ix) { const msg = 'CARGANDO'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      if (ix.value < 0) { const msg = 'TODAVIA SIN BASE'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      const val = ix.value * ease(t / 1.2), up = ix.value >= 100, col = up ? C.green : C.red
      const dec = (x) => x.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      // el símbolo, invertido, y el valor
      rect(b, 2, 16, 32, 9, AMBER); text(b, 'CTOP', 6, 17, 1, BLACK)
      text(b, dec(val), 2, 30, 3, C.white)
      const ch = `${up ? '▲' : '▼'}${dec(Math.abs(ix.value - 100))}`
      text(b, ch, 42, 17, 1, mul(col, ease((t - 1) / 0.5)))
      const foot = `HOY ${fmt(ix.today)} · LO NORMAL ${dec(ix.base)}`
      text(b, foot, 2, 56, 1, mul(C.gray, ease((t - 1.2) / 0.5)))
      // la curva del día: de las 6 en adelante, escala que siempre muestra la raya de 100
      const S = (ix.series || []).map((v, i) => [i, v]).filter(([i, v]) => i >= 24 && v >= 0)
      const X0 = 168, X1 = b.w - 4, top = 15, bottom = 52
      const lo = Math.min(70, ...S.map(([, v]) => v)), hi = Math.max(130, ...S.map(([, v]) => v))
      const yOf = (v) => bottom - Math.round(((bottom - top) * (v - lo)) / (hi - lo)), xOf = (i) => X0 + Math.round(((X1 - X0) * (i - 24)) / (96 - 24))
      for (let x = X0; x <= X1; x += 4) px(b, x, yOf(100), AMBER_DIM)          // la raya de 100
      text(b, '100', X0 - tw('100', 1) - 3, yOf(100) - 3, 1, mul(AMBER, 0.45))
      const shown = Math.max(0, Math.round(S.length * ease(t / 1.6)))
      for (let k = 1; k < shown; k++) {
        const [i0, v0] = S[k - 1], [i1, v1] = S[k], x0 = xOf(i0), x1 = xOf(i1)
        for (let x = x0; x <= x1; x++) px(b, x, Math.round(yOf(v0) + ((yOf(v1) - yOf(v0)) * (x - x0)) / (x1 - x0 || 1)), v1 >= 100 ? C.green : C.red)
      }
      if (shown && shown === S.length) { const [i, v] = S[S.length - 1]; rect(b, xOf(i) - 1, yOf(v) - 1, 3, 3, (t * 2 | 0) % 2 ? C.white : col) }
      for (const h of [6, 12, 18]) text(b, String(h), xOf(h * 4) - (tw(String(h), 1) >> 1), 56, 1, mul(AMBER, 0.4))
    },
  },
  {
    id: 'funnel', label: 'Solicitudes en vivo', tier: 1,
    desc: 'Cada sapito es una solicitud que entró de verdad, dos minutos después (como un stream con buffer). Salta a «Entidad» si ya eligió una; el que no, se cae. Las ventas aparecen en «Entidad» y saltan a «Venta». Las cifras son las del día.',
    draw(b, t, data) {
      const m = data?.metrics?.values || {}, now = Date.now()
      const S = [64, 192, 320], ty = 34, rxp = 10, ry = 3, floor = 61, hop = 7
      const L = ['ENTRAN', 'ENTIDAD', 'VENTA'], counts = [m.requests_today || 0, m.requests_lender_today || 0, m.sales_today || 0]
      const glow = [0, 0, 0], frogs = []
      for (const e of data?.events || []) {
        if (e.type !== 'request.created' && e.type !== 'sale') continue
        const tau = (now - at(e) - DELAY) / 1000
        if (tau < 0 || tau > 14) continue
        const jx = Math.round((hash(e.seq) - 0.5) * 12)
        if (e.type === 'sale') {                                   // aparece en ENTIDAD, salta a VENTA y festeja
          const a1 = S[1] + jx
          if (tau < 1.2) frogs.push({ x: a1, y: ty, state: 'sit', pop: Math.min(1, tau / 0.3) })
          else if (tau < 1.65) { const f = (tau - 1.2) / 0.45; frogs.push({ x: a1 + (S[2] - a1) * f, y: ty - hop * 4 * f * (1 - f), state: 'jump' }); if (f > 0.8) glow[2] = 1 }
          else if (tau < 2.3) frogs.push({ x: S[2], y: ty, state: 'sale', f: tau - 1.65 })
          continue
        }
        const roll = (S[0] + jx - 4) / 90                          // entra corriendo hasta ENTRAN
        if (tau < roll) { frogs.push({ x: 4 + tau * 90, y: ty, state: 'jump' }); continue }
        let clock = roll + 4, x = S[0] + jx
        if (tau < clock) { if (tau - roll < 0.2) glow[0] = 1; frogs.push({ x, y: ty, state: 'sit' }); continue }
        if (e.lender) {                                            // eligió entidad: salta a ENTIDAD
          const x2 = S[1] + jx
          if (tau < clock + 0.45) { const f = (tau - clock) / 0.45; frogs.push({ x: x + (x2 - x) * f, y: ty - hop * 4 * f * (1 - f), state: 'jump' }); continue }
          clock += 0.45; x = x2
          if (tau < clock + 4) { if (tau - clock < 0.2) glow[1] = 1; frogs.push({ x, y: ty, state: 'sit' }); continue }
          clock += 4
        }
        const f = tau - clock, G = 300, y = ty - hop * 1.8 * f / 0.45 + 0.5 * G * f * f   // no siguió: se cae
        if (y < floor) frogs.push({ x: x + f * 50, y, state: 'fall' })
        else if (f < 1.2) frogs.push({ x: x + 30, y: floor, state: 'pum', p: Math.min(0.44, f - 0.6) })
      }
      // el agua y las hojas (la de VENTA, con flor)
      const wy = ty + ry + 1
      for (let x = 2; x < b.w - 2; x++) px(b, x, wy + Math.round(Math.sin(x / 6 + t * 3) * 0.6), [30, 70, 130])
      S.forEach((x, k) => {
        const lit = glow[k], fill = lit ? [35, 120, 60] : [20, 85, 45], rim = lit ? [90, 200, 110] : [40, 130, 70]
        for (let dx = -rxp; dx <= rxp; dx++) {
          const h = Math.max(0, Math.round(ry * Math.sqrt(1 - (dx / rxp) ** 2)))
          for (let yy = ty - h; yy <= ty + h; yy++) {
            const slit = dx > 1 && yy < ty && yy === ty - Math.round((dx * ry) / rxp)
            if (!slit) px(b, x + dx, yy, yy === ty - h ? rim : fill)
          }
        }
        if (k === 2) { const fx = x - rxp + 2, fy = ty - 1; px(b, fx, fy - 1, C.pink); px(b, fx - 1, fy, C.pink); px(b, fx + 1, fy, C.pink); px(b, fx, fy, C.yellow) }
      })
      const FROG = { sit: ['.w...w.', 'ggggggg', 'gglllgg', '.ggggg.', 'gg...gg'], hop: ['.w...w.', 'ggggggg', 'gglllgg', '.ggggg.', 'g.....g'] }
      const FC = { g: [160, 235, 70], w: C.white, l: [235, 250, 180] }
      const sapito = (x, feet, pose, flip, a = 1) => {
        const rows = flip ? [...FROG[pose]].reverse() : FROG[pose]
        const map = a < 1 ? { g: mul(FC.g, a), w: mul(FC.w, a), l: mul(FC.l, a) } : FC
        art(b, rows, Math.round(x) - 3, Math.round(feet) - rows.length + 1, 1, map)
      }
      for (const st of frogs) {
        if (st.state === 'pum') {
          const a = Math.max(0, 1 - st.p / 0.45)
          for (let j = 0; j < 7; j++) px(b, st.x + (j - 3) * 2 * st.p * 6, st.y - Math.abs(Math.sin(j * 1.7)) * 7 * st.p * (1 - st.p * 1.5), mul(j % 2 ? [255, 90, 60] : [160, 235, 70], a))
        } else if (st.state === 'fall') sapito(st.x, st.y, 'hop', true)
        else if (st.state === 'sale') {
          const a = Math.max(0, 1 - st.f / 0.65), R = rxp + 1 + st.f * 8
          for (let q = 0; q < 6.283; q += 0.2) px(b, S[2] + Math.cos(q) * R, ty - 2 + Math.sin(q) * R * 0.6, mul(C.bG, a))
        } else sapito(st.x, st.state === 'sit' ? ty - ry - 1 : st.y - ry - 1, st.state === 'jump' ? 'hop' : 'sit', false, st.pop ?? 1)
      }
      S.forEach((x, k) => {
        const n = fmt(counts[k]), c = k === 2 ? C.bG : C.white
        text(b, n, x - (tw(n, 2) >> 1), 3, 2, c)
        text(b, L[k], x - (tw(L[k], 1) >> 1), 45, 1, C.bLav)
      })
    },
  },
  {
    id: 'first-disb-lender', label: 'Primera venta (entidad)', tier: 1,
    desc: 'La primera venta de una entidad que nunca había vendido: la más reciente que vio la memoria (de hoy o de ayer), con su hora.',
    draw: (b, t, data) => firstSale(b, t, data, 'first_sale.lender', 'PRIMERA VENTA DE UNA ENTIDAD'),
  },
  {
    id: 'first-disb-merchant', label: 'Primera venta (comercio)', tier: 1,
    desc: 'La primera venta de un comercio que nunca había vendido: la más reciente que vio la memoria (de hoy o de ayer), con su hora.',
    draw: (b, t, data) => firstSale(b, t, data, 'first_sale.merchant', 'PRIMERA VENTA DE UN COMERCIO'),
  },
  {
    id: 'today', label: 'Resumen del día', tier: 1,
    desc: 'Lo del día: solicitudes, las que eligieron entidad y las ventas, contra ayer a la misma hora. (Las descargas de la app y las «aprobadas» del prototipo quedaron afuera: piden otra fuente.)',
    draw(b, t, data) {
      const m = data?.metrics?.values || {}
      const cols = [
        ['SOLICITUDES', m.requests_today || 0, m.requests_yesterday || 0, C.white],
        ['ENTIDAD', m.requests_lender_today || 0, m.requests_lender_yesterday || 0, C.white],
        ['VENTAS', m.sales_today || 0, m.sales_yesterday || 0, C.green],
      ]
      const MINI = [['wwww.', 'w..ww', 'wgg.w', 'w...w', 'wggww', 'w...w', 'wwwww'],      // la solicitud
                    ['.www.', 'w...w', 'wgggw', 'w.g.w', 'wgggw', 'w...w', '.www.'],      // la entidad
                    ['.....', '....g', '...gg', 'g.gg.', 'ggg..', '.g...', '.....']]       // la venta
      for (let k = 1; k < 3; k++) rect(b, Math.round((b.w * k) / 3), 8, 1, 48, C.dim)
      cols.forEach(([lab, v, prev, c], i) => {
        const mid = Math.round((b.w * (2 * i + 1)) / 6), t0 = i * 0.25, n = fmt(v * ease((t - t0) / 1.4))
        const gx = mid - ((5 + 4 + tw(lab, 1)) >> 1), a0 = ease((t - t0) / 0.4)
        art(b, MINI[i], gx, 10, 1, { w: mul([170, 170, 190], a0), g: mul(C.green, a0) })
        text(b, lab, gx + 9, 10, 1, mul(C.gray, a0))
        text(b, n, mid - (tw(n, 2) >> 1), 24, 2, c)
        const d = pctDelta(v, prev)
        if (d) { const s = `${d} VS AYER`; text(b, s, mid - (tw(s, 1) >> 1), 46, 1, mul(v >= prev ? C.green : C.red, ease((t - t0 - 1.2) / 0.5))) }
      })
    },
  },
  {
    id: 'disbursed', label: 'Desembolsos y meta', tier: 1, goal: true,
    desc: 'Los créditos desembolsados en el mes contra la meta de ventas del mes, que se carga a mano en Tempo.',
    draw(b, t, data) {
      const goal = data?.goal?.sales, title = `DESEMBOLSOS · ${MON()}`
      if (!goal) return noGoal(b, t, title)
      const real = data?.metrics?.values?.sales_month || 0, v = real * ease(t / 1.8), pct = `${Math.round((100 * v) / goal)}%`
      head(b, title, C.hNeg, `META ${fmt(goal)}`, C.gray, t)
      art(b, ICONS.bill, 2, 12 + ((t * 3 | 0) % 2), 2, BILL)
      text(b, fmt(v), 32, 14, 3, C.amber)
      text(b, pct, rx(b, pct, 3), 14, 3, C.white)
      bar(b, 2, 46, b.w - 4, 8, v / goal, C.amber, t)
    },
  },
  {
    id: 'idle', label: 'Hora y clima', tier: 1,
    desc: 'Cuando no hay nada más que mostrar: la hora y el clima de Bogotá (Open-Meteo, cada 30 minutos).',
    draw(b, t, data) {
      const now = new Date(), w = data?.board?.weather
      const hm = String(now.getHours()).padStart(2, '0') + (now.getSeconds() % 2 ? ':' : ' ') + String(now.getMinutes()).padStart(2, '0')
      const wt = w ? `${Math.round(w.temp)}° ${w.text}` : ''
      const k = 4, gw = tw(hm, k) + (w ? 12 + 24 + 8 + tw(wt, 1) : 0), x = Math.floor((b.w - gw) / 2), cy = 18
      text(b, hm, x, cy, k, C.white)
      if (!w) return
      const wx = x + tw(hm, k) + 12, iy = cy + ((7 * k - 24) >> 1), sy = cy + ((7 * k - 17) >> 1)
      const sunny = w.code <= 2, rays = sunny && Math.sin(t * 3) > 0 ? C.yellow : null
      art(b, ICONS.weather, wx, iy, 2, { y: sunny ? [255, 186, 70] : [150, 150, 165], r: rays, w: C.white })
      text(b, wt, wx + 32, sy + 5, 1, C.white)
    },
  },
  {
    id: 'brand', label: 'Marca', tier: 1, desc: 'El eslogan de la marca, entre un mensaje y otro. No pide datos.',
    draw(b, t) {
      const k = 4, w = 'CREDITOP', x = cx(b, w, k), y = 9, ww = tw(w, k)
      const shown = Math.round(ease(t / 1.1) * (ww + 2))          // aparece de izquierda a derecha
      text(b, w, x, y, k, C.bG)
      if (shown < ww) rect(b, x + shown, y, b.w - x - shown, 7 * k, [0, 0, 0])
      const uw = Math.round(ww * ease((t - 1.1) / 0.6))
      if (uw > 0) rect(b, x + ((ww - uw) >> 1), y + 7 * k + 4, uw, 1, C.bP)
      typed(b, 'VAMOLA!!!', cx(b, 'VAMOLA!!!', 2), 46, 2, C.white, t, 1.4, 12)
    },
  },

  // ── 2 · con una consulta más ──
  {
    id: 'ranking', label: 'Top de entidades', tier: 2, desc: 'Las entidades con más ventas en lo que va del año. Se lee cada 10 minutos.',
    draw: (b, t, data) => topYear(b, t, `TOP ENTIDADES · ${data?.board?.year || ''}`, data?.board?.topLenders),
  },
  {
    id: 'top-merchants', label: 'Top de comercios', tier: 2, desc: 'Los comercios con más ventas en lo que va del año. Se lee cada 10 minutos.',
    draw: (b, t, data) => topYear(b, t, `TOP COMERCIOS · ${data?.board?.year || ''}`, data?.board?.topMerchants),
  },
  {
    id: 'record', label: 'Récord', tier: 2,
    desc: 'El mes cerrado con más solicitudes de la historia. Si es el mes pasado, se celebra como récord; si no, dice cuál fue. Un récord se mide sobre un período cerrado, para que valga todo el día.',
    draw(b, t, data) {
      const closed = (data?.board?.months || []).filter((m) => m.month < thisMonth())
      if (!closed.length) { const msg = 'CARGANDO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      const best = closed.reduce((a, m) => (m.requests > a.requests ? m : a))
      const isNew = best.month === closed[closed.length - 1].month
      const gold = (i) => mix(C.yellow, [255, 236, 170], (Math.sin(t * 5 - i * 0.5) + 1) / 2)
      if (isNew) sparkles(b, t, 24, mul(C.yellow, 0.8))
      const title = isNew ? 'MES RECORD!' : 'EL MES RECORD'
      const tx = cx(b, title, 3), fl = (t * 8 | 0) % 2
      const fire = { r: [255, 80, 30], o: fl ? [255, 150, 40] : [255, 200, 60], y: fl ? C.yellow : [255, 150, 40] }
      if (isNew && t > 0.3) { art(b, ICONS.fire, tx - 28, 4, 2, fire); art(b, ICONS.fire, tx + tw(title, 3) + 4, 4, 2, fire) }
      wave(b, title, tx, 6, 3, isNew ? gold : () => C.white, t, isNew ? 2 : 0)
      const full = `${fmt(best.requests)} SOLICITUDES`, n = `${fmt(best.requests * ease((t - 0.4) / 1.4))} SOLICITUDES`
      text(b, n, cx(b, full, 2), 34, 2, C.white)
      const f = `EN ${monthName(best.month)} DE ${best.month.slice(0, 4)}`
      text(b, f, cx(b, f, 1), 55, 1, mul(C.gray, ease((t - 1.6) / 0.5)))
    },
  },
  { id: 'team', label: 'Buen trabajo', tier: 2, need: 'Las solicitudes del mes ya están; falta la cifra redonda que dispara el aviso.' },
  {
    id: 'goal', label: 'Meta cumplida', tier: 2, goal: true,
    desc: 'Cuando las ventas del mes llegan a la meta, se celebra. Mientras no, dice cuántas faltan.',
    draw(b, t, data) {
      const goal = data?.goal?.sales
      if (!goal) return noGoal(b, t, 'META DEL MES')
      const real = data?.metrics?.values?.sales_month || 0
      if (real < goal) {
        head(b, `META DEL MES · ${MON()}`, C.hNeg, `${fmt(real)} / ${fmt(goal)}`, C.gray, t)
        const msg = `FALTAN ${fmt((goal - real) * ease(t / 1.2))}`
        text(b, msg, cx(b, msg, 3), 20, 3, C.white)
        bar(b, 2, 50, b.w - 4, 6, real / goal, C.bG, t)
        return
      }
      sparkles(b, t, 18, mul(C.bG, 0.7))
      if (t > 0.2) art(b, ICONS.check, 6, 20, 2, { g: [20, 160, 100], w: C.white })
      typed(b, 'META CUMPLIDA!', 36, 10, 2, C.white, t, 0.3, 20)
      text(b, `${fmt(real * ease((t - 0.6) / 1.2))} / ${fmt(goal)}`, 36, 30, 2, C.bG)
      text(b, 'VAMOLA!!!', 36, 52, 1, mul(C.bLav, ease((t - 1.6) / 0.5)))
    },
  },
  {
    id: 'projection', label: 'Proyección del cierre', tier: 2, goal: true,
    desc: 'El monto desembolsado del mes contra la meta de monto, y en qué porcentaje cerraríamos a este ritmo. La raya blanca marca dónde deberíamos ir hoy.',
    draw(b, t, data) {
      const meta = data?.goal?.amount, title = `META · ${MON()}`
      if (!meta) return noGoal(b, t, title)
      const now = new Date(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const hoy = (now.getDate() - 1 + (now.getHours() * 60 + now.getMinutes()) / 1440) / days
      const amount = data?.metrics?.values?.sales_amount_month || 0, van = amount * ease(t / 1.6)
      const proy = hoy > 0 ? amount / hoy / meta : 0
      const pr = `${Math.round(100 * proy * ease((t - 1.6) / 0.8))}%`, col = proy >= 0.95 ? C.bG : proy >= 0.75 ? C.yellow : C.red
      text(b, title, 2, 3, 1, C.bLav)
      text(b, millions(van), 2, 14, 3, C.white)
      text(b, `DE ${millions(meta)}`, 2, 37, 1, C.bLav)
      if (t > 1.6) { text(b, 'CERRAMOS AL', rx(b, 'CERRAMOS AL', 1), 14, 1, C.bLav); text(b, pr, rx(b, pr, 3), 22, 3, col) }
      const bx = 2, bw = b.w - 4, by = 50, bh = 6
      rect(b, bx, by, bw, bh, C.bTrack)
      if (t > 1.6) rect(b, bx, by, Math.round(bw * Math.min(1, proy) * ease((t - 1.6) / 0.8)), bh, mul(col, 0.3))
      rect(b, bx, by, Math.round((bw * Math.min(amount, meta)) / meta), bh, C.amber)
      const hx = bx + Math.round(bw * hoy)
      rect(b, hx, by - 2, 1, bh + 4, (t * 2 | 0) % 2 ? C.white : C.gray)
    },
  },
  {
    id: 'growth', label: 'Crecimiento por mes', tier: 2,
    desc: 'Las ventas de toda la compañía mes a mes desde el primer desembolso, y cuánto creció cada año: el año pasado entero contra el anterior y este año contra los mismos meses del pasado. El mes en curso va en blanco y el mes récord en verde.',
    draw(b, t, data) {
      const ms = (data?.board?.months || []).filter((m) => m.sales > 0)
      if (!ms.length) { const msg = 'CARGANDO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      const D = ms.map((m) => m.sales), n = D.length, max = Math.max(...D), rec = D.indexOf(max)
      const step = Math.max(2, Math.floor((b.w - 8) / n)), bw = Math.max(1, step - 1), x0 = (b.w - (n * step - 1)) >> 1
      const top = 2, bottom = 53, hmax = bottom - top + 1
      // crecimiento por año
      const cur = thisMonth(), year = +cur.slice(0, 4), mm = cur.slice(5)
      const sum = (y, upTo) => ms.filter((m) => m.month.startsWith(`${y}-`) && (!upTo || m.month.slice(5) < upTo)).reduce((a, m) => a + m.sales, 0)
      const pct = (a, z) => (z ? `${Math.round((100 * (a - z)) / z)}%` : null)
      const YEARS = [...new Set(ms.map((m) => +m.month.slice(0, 4)))].map((y) => {
        const i = ms.findIndex((m) => m.month.startsWith(`${y}-`))
        const p = y === year ? pct(sum(y, mm), sum(y - 1, mm)) : pct(sum(y), sum(y - 1))
        const full = ms.filter((m) => m.month.startsWith(`${y - 1}-`)).length === 12 || y === year
        return [i, String(y), full ? p : null]
      })
      D.forEach((d, i) => {
        const g = ease((t - 0.3 - i * 0.05) / 0.25); if (g <= 0) return
        const h = Math.max(1, Math.round(((hmax * d) / max) * g))
        const col = ms[i].month === cur ? C.white : i === rec && t > 2.7 ? C.bG : mul(C.bLav, 0.8)
        rect(b, x0 + i * step, bottom - h + 1, bw, h, col)
      })
      YEARS.forEach(([i, y, p]) => {
        const xm = x0 + i * step, f = ease((t - 0.6 - i * 0.05) / 0.4)
        rect(b, xm, 55, 1, 2, mul(C.bLav, 0.6))
        text(b, y, xm, 57, 1, mul(C.bLav, f))
        if (p) text(b, (p.startsWith('-') ? '▼' : '▲') + p.replace('-', ''), xm + tw(y, 1) + 4, 57, 1, mul(p.startsWith('-') ? C.red : C.bG, f))
      })
      if (t > 2.7) {
        const r = ms[rec], lab = `${monthName(r.month).slice(0, 3)} ${r.month.slice(0, 4)} · ${fmt(max)}`
        const xr = Math.max(2, x0 + rec * step - tw(lab, 1) - 9)
        text(b, lab, xr, 2, 1, mul(C.bG, ease((t - 2.7) / 0.4)))
      }
    },
  },
  { id: 'race', label: 'Carrera del año', tier: 2, need: 'Las ventas por comercio y semana del año.' },
  { id: 'merchant-growth', label: 'Un comercio o entidad en el tiempo', tier: 2, need: 'Las ventas por mes de un comercio o entidad elegido.' },
  { id: 'goal-light', label: 'Suben y bajan (Q)', tier: 2, need: 'Las ventas por comercio en el trimestre contra el anterior.' },
  { id: 'idle-merchants', label: 'Comercios sin uso', tier: 2, need: 'Los comercios activos sin solicitudes en 30 días.' },
  { id: 'idle-lenders', label: 'Entidades sin uso', tier: 2, need: 'Las entidades asignadas que casi nadie usa.' },
  { id: 'low-conversion', label: 'Solicitudes sin venta', tier: 2, need: 'Las entidades con muchas solicitudes y pocas ventas en 30 días.' },
  { id: 'approved-idle', label: 'Aprobadas sin desembolsar', tier: 2, need: 'Las solicitudes en estado 20 con su monto pedido.' },
  { id: 'slowing-merchants', label: 'Comercios que frenan', tier: 2, need: 'Las ventas de la semana por comercio contra sus 4 anteriores.' },
  { id: 'first-ecommerce', label: 'Primera venta e-commerce', tier: 2, need: 'Saber qué ventas entraron por una tienda (ecommerce_requests).' },

  // ── 3 · cartera CreditopX ──
  { id: 'paid-off', label: 'Crédito pagado', tier: 3, need: 'Las filas de historial de CreditopX que pasan a paz y salvo (estado 3).' },
  { id: 'collections-month', label: 'Recaudo del mes', tier: 3, need: 'Los pagos aplicados del mes (creditop_x_payment_registers).' },
  { id: 'due-today', label: 'Vencen hoy', tier: 3, need: 'Las cuotas que vencen hoy y mañana y lo pagado a tiempo ayer.' },
  { id: 'arrears-bands', label: 'Mora por días, al corte', tier: 3, need: 'La mora por franjas de días al último corte.' },
  { id: 'arrears-by-cut', label: 'Clientes en mora, corte contra corte', tier: 3, need: 'Los clientes en mora en este corte y en el anterior.' },
  { id: 'portfolio-close', label: 'Cartera CreditopX al cierre', tier: 3, need: 'El saldo prestado al cierre y su parte en mora.' },
  { id: 'revenue', label: 'Ingresos del mes', tier: 3, need: 'El ingreso del mes: SaaS, comisión de agregador y comisión CreditopX.' },
  { id: 'revenue-parts', label: 'Revenue por componente', tier: 3, need: 'Lo mismo, partido por componente y contra la meta del trimestre.' },
  { id: 'unapplied-payments', label: 'Pagos sin aplicar', tier: 3, need: 'Los pagos que la pasarela cobró y no se aplicaron.' },
  { id: 'vouchers-missing', label: 'Vouchers que no llegaron', tier: 3, need: 'Los vouchers de la semana que no se generaron (request_vouchers, payment_vouchers).' },
  { id: 'no-rate', label: 'Comisión por revisar', tier: 3, need: 'Lo desembolsado en parejas comercio–entidad sin tasa o con tasa 0.' },
  { id: 'interest-subsidy', label: 'Subsidio de intereses', tier: 3, need: 'Lo que CreditOp pagó a las entidades por el interés de las primeras cuotas.' },
  { id: 'servicing-night', label: 'La noche de cartera', tier: 3, need: 'Saber si la causación de las 00:30 corrió (logs del trabajo nocturno).' },

  // ── 4 · otra fuente ──
  { id: 'alert', label: 'Alerta crítica', tier: 4, need: 'El estado de la API: Sentinel o el monitoreo.' },
  { id: 'uptime', label: 'Uptime', tier: 4, need: 'Qué tanto estuvo arriba la plataforma en 30 días (monitoreo).' },
  { id: 'projects', label: 'Proyectos', tier: 4, need: 'El avance de las integraciones (Jira).' },
  { id: 'app-downloads', label: 'Descargas de la app', tier: 4, need: 'Las descargas de las tiendas de apps.' },
  { id: 'first-app', label: 'Primera compra en la app', tier: 4, need: 'Saber qué compra entró por la app (el canal de la solicitud o la analítica).' },
  { id: 'go-live', label: 'En vivo', tier: 4, need: 'Cuándo un comercio sale a producción: hoy no queda escrito en ningún lado.' },
  { id: 'welcome', label: 'Bienvenida', tier: 4, need: 'Quién entra al equipo (RR. HH.).' },
  { id: 'birthday', label: 'Cumpleaños', tier: 4, need: 'Los cumpleaños del equipo (RR. HH.).' },
  { id: 'anniversary', label: 'Aniversario', tier: 4, need: 'Los aniversarios en CreditOp (RR. HH.).' },
]

// El panel de lo que falta: el nombre y «POR HACER», para que el tablero no quede en negro.
export function drawPending(b, t, p) {
  head(b, p.label.toUpperCase(), C.gray, 'POR HACER', C.amber, t)
  const msg = 'TODAVIA SIN DATOS'
  text(b, msg, Math.floor((b.w - tw(msg, 2)) / 2), 26, 2, mul(C.bLav, ease(t / 0.8)))
}
