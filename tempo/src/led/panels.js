// LOS PANELES DEL TABLERO LED (la pared de 6 × 2 paneles P4: 384 × 64 LEDs, la versión 3 del artifact de la tarea #141),
// ordenados de lo que Tempo ya puede alimentar con su memoria hasta lo que pide otra fuente. Se sacan de a uno: el que
// tiene `draw` ya está hecho con datos reales; los demás dicen qué les falta.
//
// `draw(b, t, data)`: b es el búfer de 384 × 64, t los segundos desde que entró la escena y data lo que da la API de
// Tempo (`metrics.values` y lo demás del estado). Todo sale de la memoria: un panel nunca le pregunta a la base.
import { BILL, C, ICONS, ICON_COLORS, MEDAL, art, attentionHead, bar, confetti, spark, cx, ease, firstOf, fmt, hash, head, hsv, makeBuf, mix, mul, px, rect, rx, sparkles, text, tw, typed, wave } from './engine.js'

export const TIERS = [
  { id: 1, title: 'Con la memoria de hoy', desc: 'Lo que Tempo ya trae cada minuto: solicitudes, ventas y montos del día.' },
  { id: 2, title: 'Con una consulta más', desc: 'Una lectura nueva a la base, a otro ritmo (cada 10 min o cada día).' },
  { id: 3, title: 'Cartera CreditopX', desc: 'Las tablas de cartera: pagos, cuotas, mora y cortes.' },
  { id: 4, title: 'Otra fuente', desc: 'Fuera de la base: monitoreo, Jira, las tiendas de apps o el equipo.' },
]

// EL SIDEBAR, POR TRAMO DE TIEMPO (Miguel, 2026-11-27): de qué tramo habla cada panel, de lo inmediato a lo largo.
// Al final, «Pendientes»: los que no tienen fuente y los que dependen de algo que no está en la base (`external`: la
// meta cargada a mano, el clima; decisión de Miguel ese mismo día: «lo que no podamos obtener de la base de datos»).
// Cada lista va en el orden en que se muestra. Un panel sin `draw` (sin fuente) no va en su tramo: va al final, en
// «Sin fuente». Un panel nuevo se suma a la lista de su tramo; si no está en ninguna, cae en «Sin tramo».
// LOS GÉNEROS DE LOS PROGRAMAS (Miguel, 2026-11-28: «clasificalos como canales de tele»). Antes eran tramos de tiempo
// (por días, semanas, meses…); en una parrilla sirve más de QUÉ habla cada programa. Los de «En vivo» se abren como
// canales (con su parrilla, sus boletines y sus hitos encima). Un panel sin `draw` (sin fuente) va al final, en
// «Pendientes». Un programa nuevo se suma a la lista de su género; si no está en ninguno, cae en «Sin género».
// LOS PROGRAMAS RETIRADOS (Miguel, 2026-11-28: «saca Cortina también»): siguen en el código pero no salen en el sidebar.
// El embudo de CreditopX salió el mismo día: lo cubre El estanque con su hoja de preaprobadas («sí, sácalo»).
// El cierre del día e Índice CreditOp salieron en el repaso del 2026-11-28: repiten lo de El marcador y El estanque.
// La pizarra (la cubre La carrera de hoy), Ticket promedio, Trayectoria y El trimestre salieron al armar las propagandas:
// no tienen un suceso ni cambian en el día.
export const RETIRED_PROGRAMS = new Set(['brand', 'cx-funnel', 'today', 'index', 'market', 'avg-ticket', 'merchant-growth', 'goal-light', 'active-today'])

// LOS PROGRAMAS, POR CLASE (Miguel, 2026-11-28: «ordenemos de lo que podría ir durante mucho tiempo, los canales, a las
// propagandas; dejame en canales lo que uno podría ver todo el día»). Cuatro clases, en este orden en el sidebar:
//   - canal (`channel`): se puede ver todo el día porque se mueve cuando entran solicitudes y ventas; es lo que va a la TV;
//   - propaganda (`ad`): dice una cosa en 10–20 s y cambia despacio (de un día a otro, o de un mes a otro);
//   - los hitos (MILESTONE_GROUPS), que cortan cuando pasa algo grande;
//   - para mirar aparte (`aside`): avisos internos y operación, para quien tiene que actuar; no van a la pantalla de la
//     oficina.
// Un programa nuevo se suma a la lista de su grupo; si no está en ninguno, sale en «Sin clase».
export const GENRES = [
  { id: 'live', kind: 'channel', title: 'Canales', desc: 'Lo que se puede ver todo el día: se mueve cuando entran solicitudes y ventas. Cada uno se abre como canal, con los hitos encima.',
    // EL BARRIDO DEL 2026-11-28 (Miguel: «dejemos en canales lo que sí realmente valga la pena»). La vara de un canal: se
    // mueve con CADA solicitud o venta y, si muestra una cifra, la compara contra lo normal. Quedaron cinco. Salieron a
    // propagandas: La pizarra, La carrera de hoy y El cielo (los tres dicen «quién vende más hoy»), Índice CreditOp (un
    // número que El marcador ya da), La semana (cambia una vez por hora) y La cascada y Los preaprobados (se leen cada 5
    // minutos y todavía no se comparan contra lo normal).
    // en el orden en que salen en la TV
    ids: ['today-sales', 'funnel', 'hourly', 'storefronts', 'intraday', 'heartbeat', 'counters', 'day-forecast', 'mosaic', 'latest-sales', 'ticker', 'idle', 'alert', 'go-live'] },
  // LAS PROPAGANDAS, POR CÓMO ENTRAN A LA TV (Miguel, 2026-11-28: «volvé a reordenar el sidebar para mostrar lo que
  // realmente encaja como canal, como propaganda o como momento, y lo vamos afinando»). Las dos listas son las mismas de
  // AD_EVENTS y AD_CLOCK (más abajo): al mover una de lista, se mueve en los dos lugares.
  { id: 'ads-event', kind: 'ad', title: 'Cuando pasa algo', desc: 'Salen en el cambio de canal siguiente a su suceso: una venta más grande, un cambio de líder, alguien que dobla su normal…',
    ids: ['biggest-sale', 'race-today', 'movers', 'week-heat', 'month-days', 'top-cities', 'preapproved', 'paid-off', 'comeback'] },
  { id: 'ads-clock', kind: 'ad', title: 'Por reloj', desc: 'No tienen un suceso: sale una cada 6 cambios de canal, turnándose.',
    ids: ['stories', 'industries', 'lender-mix', 'amounts', 'industry-conversion', 'concentration', 'ranking', 'cascade', 'speed', 'top-merchants', 'collections-month', 'race', 'growth', 'sky',
      'disbursed', 'goal', 'projection', 'revenue', 'revenue-parts', 'app-downloads', 'projects', 'welcome', 'birthday', 'anniversary'] },
  { id: 'aside-merchants', kind: 'aside', title: 'Comercios y entidades', desc: 'Los que se durmieron, frenan o no convierten, y lo aprobado que no se desembolsó.',
    ids: ['idle-merchants', 'idle-lenders', 'low-conversion', 'approved-idle', 'slowing-merchants', 'no-rate'] },
  { id: 'aside-ops', kind: 'aside', title: 'Operación', desc: 'Lo que tiene que funcionar de fondo: los vouchers, los pagos de la pasarela y la causación de cada noche.',
    ids: ['vouchers-missing', 'unapplied-payments', 'servicing-night', 'uptime'] },
  { id: 'aside-portfolio', kind: 'aside', title: 'Cartera y mora', desc: 'La cartera CreditopX: lo que vence, la mora por franjas y mes contra mes, el cierre y el subsidio de intereses.',
    ids: ['arrears-bands', 'arrears-by-cut', 'portfolio-close', 'due-today', 'interest-subsidy'] },
]

// LOS EVENTOS, COMO UN STREAM: lo que entra a la memoria cada minuto se reproduce con 2 minutos de retraso, cada uno a
// la hora en que pasó en la base. Así los sapitos llegan espaciados como llegaron las personas, no de a montones.
const DELAY = 120e3
const at = (e) => new Date(e.at).getTime()
// LA HORA DEL PANEL: la de ahora o, si se volvió atrás en la línea de tiempo, la del momento elegido. Todo panel que
// mire el reloj lo mira acá, nunca con `new Date()` suelto.
// Un panel con `live: true` no tiene línea de tiempo: muestra algo que su fuente sólo da como está ahora (los tops del
// año, la historia mes a mes, el clima) o que no depende del tiempo (la marca). Con él, la barra queda desactivada.
const nowOf = (data) => (data?.clock ? data.clock() : Date.now())
// EN EL PASADO, LOS MENSAJES CUENTAN LO QUE PASÓ (Miguel, 2026-11-27: «si vuelvo en el tiempo, los mensajes cambian de
// "felicidades, hoy tal cosa" a "felicidades, tal día a tal hora pasó esto"»). El estado de un momento pasado trae su
// reloj (`clock`); el vivo no.
const isPast = (data) => !!data?.clock
// cuándo fue un hito: en el pasado, la fecha y la hora enteras; en vivo, hoy o ayer con la hora, o la fecha
function whenOf(e, data) {
  const d = new Date(e.at), ref = dateOf(data), y = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 1)
  if (isPast(data)) return `EL ${d.getDate()} ${MON(d)} ${d.getFullYear()} A LAS ${hhmm(d.getTime())}`
  if (d.toDateString() === ref.toDateString()) return `HOY A LAS ${hhmm(d.getTime())}`
  if (d.toDateString() === y.toDateString()) return `AYER A LAS ${hhmm(d.getTime())}`
  return `EL ${d.getDate()} ${MON(d)}${d.getFullYear() !== ref.getFullYear() ? ` ${d.getFullYear()}` : ''}`
}
const dateOf = (data) => new Date(nowOf(data))

// La primera venta más reciente de ese tipo hasta ese momento (de la memoria o de la lista de todas, `firsts`).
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
// `ev`: una primera venta en particular (el corte de una mezcla); sin ella, la más reciente hasta ese momento.
function firstSale(b, t, data, type, what, ev) {
  const e = ev || latestFirst(data, type)
  if (!e) {
    head(b, what, C.hNeg, 'HOY', C.gray, t)
    const msg = 'TODAVIA NINGUNA'
    text(b, msg, cx(b, msg, 2), 28, 2, mul(C.bLav, ease(t / 0.8)))
    return
  }
  const who = type === 'first_sale.lender' ? e.lender : e.merchant
  const f = fitName(b, who)
  // cuándo: hoy o ayer con la hora; si fue antes, la fecha (la lista de todas las primeras ventas trae las de hace meses)
  const foot = whenOf(e, data), past = isPast(data)
  const lender = type === 'first_sale.lender'
  const kicker = `${past ? 'ASI FUE SU ' : ''}PRIMERA VENTA · ${lender ? 'ENTIDAD' : 'COMERCIO'}`
  milestoneCard(b, t, { accent: lender ? KIND_COLOR.lender : KIND_COLOR.merchant, icon: 'medal', kicker, name: f.name, foot })
}

// EL TOP DEL AÑO: tres filas con medalla, nombre, barra y cifra; entran de a una desde la derecha.
function topYear(b, t, title, rows, data) {
  head(b, title, C.hNeg, null, C.gray, t)
  rows = (rows || []).slice(0, 3)
  if (!rows.length) return pfLoading(b, data)
  const ys = [17, 33, 49], bx = 150, vw = tw(fmt(rows[0].n), 1), barMax = b.w - 2 - vw - 6 - bx
  rows.forEach(({ name, n }, i) => {
    const t0 = 0.2 + i * 0.2, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = ys[i]
    if (off >= b.w) return
    for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) if ((dx - 2) ** 2 + (dy - 2) ** 2 <= 5) px(b, 2 + off + dx, y + 1 + dy, MEDAL[i])
    let label = (name || '').toUpperCase()
    while (tw(label, 1) > bx - 18 && label.length > 3) label = label.slice(0, -1)
    text(b, label, 12 + off, y, 1, i === 0 ? C.amber : C.white)
    const g = ease((t - t0 - 0.3) / 0.9)
    rect(b, bx + off, y + 1, Math.max(1, Math.round(((barMax * n) / rows[0].n) * g)), 5, i === 0 ? C.amber : C.amberDim)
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
const thisMonth = (data) => { const d = dateOf(data); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// EL ESTILO BLOOMBERG, MEJORADO (Miguel, 2026-11-27: «Bloomberg tenía colores escasos y menos densidad; con estos
// paneles aprovechemos mejor el espacio y los colores»). Se quedan las IDEAS de un terminal (la cinta, el monitor, los
// que suben y bajan, el intradía, el índice) y el diseño usa todo el panel RGB: una cabecera violeta de la marca,
// nombres en blanco, cifras en verde marca y la variación en PASTILLAS de color que se leen de lejos.
const STRIP = [16, 14, 40], GRID = [28, 24, 58], WHITE = C.white
const UP = { bg: [10, 70, 42], fg: [70, 240, 155] }, DOWN = { bg: [86, 18, 16], fg: [255, 112, 96] }
const NEW = { bg: C.bP, fg: [240, 238, 255] }, FLAT = { bg: [40, 40, 54], fg: [170, 168, 190] }
const BLACK = [0, 0, 0]
const shortName = (n, max = 18) => { let s = (n || '').toUpperCase().replace(/\s+/g, ' ').trim(); if (s.length > max) s = s.slice(0, max - 1).trimEnd() + '.'; return s }
const fit = (b, s, k, room) => { while (tw(s, k) > room && s.length > 3) s = s.slice(0, -2) + '.'; return s }

// el nombre corto de El cielo: sin lo que va después de un guion («Bancolombia - Compra y paga después» → BANCOLOMBIA)
const skyName = (n) => (n || '').split(' - ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()

// el nombre corto de una industria, para una columna de 64 LEDs («Hogar y Descanso» → HOGAR, «Óptica Audiología» → OPTICA)
const industryName = (n) => (n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().split(/\s+Y\s+|\s+/)[0]

// UNA BARRA PARTIDA (Quién presta, La concentración): el total de 7 días en un solo riel, un tramo por parte, con su
// nombre arriba, su porcentaje adentro y, si trae base, su diferencia en puntos abajo.
function shareBar(b, t, rows, { title, right, rightPill }) {
  strip(b, title, null)
  if (right) { const pw = rightPill ? tw(rightPill.s, 1) + 6 : 0; text(b, right, b.w - 3 - pw - (pw ? 5 : 0) - tw(right, 1), 2, 1, WHITE); if (rightPill) pill(b, b.w - 3 - pw, 0, rightPill.s, 1, rightPill) }
  const total = rows.reduce((n, r) => n + r.week, 0), totalB = rows.reduce((n, r) => n + (r.base || 0), 0)
  if (!total) { const m = 'TODAVIA SIN DATOS'; text(b, m, cx(b, m, 1), 32, 1, C.gray); return }
  const x0 = 4, W = b.w - 8, y = 26, h = 16, grow = ease(t / 1.4)
  let x = x0
  rows.forEach((r, i) => {
    const w = Math.round((W * r.week) / total), wNow = Math.round(w * grow), pct = `${Math.round((100 * r.week) / total)}%`
    rect(b, x, y, Math.max(0, wNow - 1), h, mul(r.c, 0.75))
    for (let k = 0; k < wNow / 10; k++) px(b, x + ((k * 10 + t * 14 + i * 3) % Math.max(1, wNow - 1)), y + 1, r.c)   // un brillo que corre
    const label = fit(b, r.label, 1, Math.max(0, w - 4)).replace(/\s+\.$/, '.')
    const ink = r.c[0] + r.c[1] + r.c[2] < 330 ? WHITE : BLACK   // sobre un tramo oscuro, la cifra va en blanco
    if (w >= 24 && (label === r.label || label.length >= 5)) text(b, label, x + 2, 15, 1, r.c[0] + r.c[1] + r.c[2] < 330 ? C.bLav : r.c)
    if (w >= tw(pct, 2) + 4) text(b, pct, x + 3, y + 1, 2, ink)
    else if (w >= tw(pct, 1) + 4) text(b, pct, x + 2, y + 5, 1, ink)
    if (w >= 30) {
      const n = fmt(r.week)
      text(b, n, x + 2, 46, 1, C.bLav)
      if (r.base && totalB) { const d = deltaPts(r.week / total, r.base / totalB); if (tw(n, 1) + 8 + tw(d.s, 1) + 6 <= w) pill(b, x + 2 + tw(n, 1) + 5, 45, d.s, 1, d) }
    }
    x += w
  })
  const foot = `${fmt(total)} VENTAS EN 7 DIAS`
  text(b, foot, b.w - 4 - tw(foot, 1), 56, 1, mul(C.bLav, 0.7))
}

// UN REPARTO EN SEIS COLUMNAS (Los montos, La velocidad): una columna por rango y por panel físico (64 LEDs), con su
// porcentaje arriba, la rayita de lo usual y, si el rango trae vendidas, lo dorado adentro.
function spreadCols(b, t, s, { title, right, color, inner }) {
  strip(b, title, right)
  if (!s?.total) { const m = 'TODAVIA SIN DATOS HOY'; text(b, m, cx(b, m, 1), 32, 1, C.gray); return }
  const share = s.buckets.map((x) => x.today / s.total), max = Math.max(0.01, ...share, ...s.buckets.map((x) => x.usual))
  const top = 22, base = 53, H = base - top, grow = ease(t / 1.4), best = share.indexOf(Math.max(...share))
  s.buckets.forEach((x, i) => {
    const x0 = i * 64 + 12, w = 40, h = Math.round((H * share[i]) / max * grow), c = i === best ? color : mul(color, 0.6)
    rect(b, x0, base - h, w, h, c)
    if (inner && x.sold) { const hs = Math.max(1, Math.round((h * x.sold) / Math.max(1, x.today))); rect(b, x0 + 4, base - hs, w - 8, hs, inner) }
    const uy = base - Math.round((H * x.usual) / max)
    if (x.usual > 0) rect(b, x0 - 3, uy, w + 6, 1, WHITE)
    const pct = `${Math.round(100 * share[i])}%`
    text(b, pct, x0 + (w >> 1) - (tw(pct, 1) >> 1), Math.min(base - h, uy) - 9, 1, i === best ? WHITE : C.bLav)
    text(b, x.label, i * 64 + 32 - (tw(x.label, 1) >> 1), 56, 1, i === best ? WHITE : mul(C.bLav, 0.8))
  })
}

// LAS VITRINAS Y LAS VENTANILLAS: doce recuadros, uno por panel físico (64 × 32), de comercios o de entidades.
function tileGrid(b, t, data, kind) {
    const list = (data?.metrics?.tickers || []).filter((x) => x.kind === kind && x.today > 0).sort((a, z) => z.today - a.today).slice(0, 12)
    if (!list.length) { const s = kind === 'merchant' ? 'TODAVIA NINGUN COMERCIO VENDE HOY' : 'TODAVIA NINGUNA ENTIDAD VENDE HOY'; text(b, s, cx(b, s, 1), 28, 1, C.gray); return }
    const now = nowOf(data) - DELAY
    const evs = (data?.events || []).filter((e) => at(e) <= now && now - at(e) < 30 * 60e3)
    list.forEach((m, i) => {
      const x0 = (i % 6) * 64, y0 = Math.floor(i / 6) * 32
      const mine = evs.filter((e) => (kind === 'merchant' ? e.merchant : e.lender) === m.name), reqs = mine.filter((e) => e.type === 'request.created'), sales = mine.filter((e) => e.type === 'sale')
      const lastReq = reqs.length ? Math.min(...reqs.map((e) => now - at(e))) : 1e9, lastSale = sales.length ? Math.min(...sales.map((e) => now - at(e))) : 1e9
      const sold = Math.max(0, 1 - lastSale / 10e3), knock = Math.max(0, 1 - lastReq / 5e3)
      if (sold) rect(b, x0 + 1, y0 + 1, 62, 30, mul(C.bG, 0.35 * sold))                    // vendió: la vitrina se prende
      const frame = mix(mix([34, 30, 70], WHITE, knock), C.bLG, sold)                      // entró una solicitud: el marco
      for (let x = x0 + 1; x < x0 + 63; x++) { px(b, x, y0 + 1, frame); px(b, x, y0 + 30, frame) }
      for (let y = y0 + 1; y < y0 + 31; y++) { px(b, x0 + 1, y, frame); px(b, x0 + 62, y, frame) }
      text(b, fit(b, (kind === 'merchant' ? shortName(m.name, 12) : skyName(m.name)), 1, 56).replace(/\s+\.$/, '.'), x0 + 4, y0 + 4, 1, i === 0 ? WHITE : C.bLav)
      const n = fmt(m.today * ease(t / 1.2))
      text(b, n, x0 + 4, y0 + 13, 2, sold ? WHITE : C.bG)
      // la pastilla es la TENDENCIA DE 7 DÍAS (los últimos 7 cerrados contra sus 4 semanas anteriores): la de un solo día
      // era ruido (±50 % por azar). Sin base de 7 ventas por semana, no se muestra.
      if (m.weekBase >= 7) { const d = delta(m.week, m.weekBase), pw = tw(d.s, 1) + 6; if (x0 + 4 + tw(fmt(m.today), 2) + 3 + pw <= x0 + 61) pill(b, x0 + 61 - pw, y0 + 15, d.s, 1, d) }
      // las solicitudes de la última media hora: un punto cada una, la más nueva a la derecha
      reqs.sort((a, z) => at(a) - at(z)).slice(-19).forEach((e, k, arr) => {
        const age = (now - at(e)) / (30 * 60e3)
        rect(b, x0 + 59 - (arr.length - 1 - k) * 3, y0 + 27, 2, 2, mul([150, 150, 255], 1 - age * 0.7))
      })
    })
}

// La cabecera de todos: una franja violeta con la marca en verde, el título en blanco y, a la derecha, un dato.
function strip(b, title, right, rightColor = C.bLav) {
  rect(b, 0, 0, b.w, 10, STRIP)
  text(b, 'CREDITOP', 3, 2, 1, C.bG)
  text(b, title, 3 + tw('CREDITOP', 1) + 7, 2, 1, WHITE)
  if (right) text(b, right, b.w - 3 - tw(right, 1), 2, 1, rightColor)
}

// Una pastilla: un rectángulo de color con las esquinas recortadas y el texto adentro. Devuelve su ancho.
function pill(b, x, y, s, k, { bg, fg }) {
  const w = tw(s, k) + 4 * k + 2, h = 9 * k
  rect(b, x + 1, y, w - 2, h, bg); rect(b, x, y + 1, w, h - 2, bg)
  text(b, s, x + 2 * k + 1, y + k, k, fg)
  return w
}

// CONTRA QUÉ SE COMPARA (Miguel, 2026-11-28: «que por defecto las mediciones comparen contra el promedio del mes actual
// y el anterior, sin especificarlo todo el tiempo; que sí se muestre lo que es una medición diferente»). Toda comparación
// es contra LO NORMAL: el mismo día de la semana en el mes en curso y el anterior, a esta hora (tempo/server/normal.go).
// Es la de por defecto y NO se rotula (`label` vacío). Sólo se rotula lo que mide otra cosa: «VS AYER» cuando el ritmo
// todavía no cargó, el «SAB PASADO» de El marcador o el récord.
const WEEKDAY_SHORT = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']
function vsNormal(data) {
  const normal = (data?.metrics?.values?.normal_days || 0) > 0
  return { normal, label: normal ? '' : 'VS AYER' }
}

// La diferencia de una TASA contra la usual, en puntos («▲9 PT»): para lo que se mide en porcentaje (la tasa de
// preaprobación, la parte que resuelve cada central), donde el conteo sólo sigue al volumen del día.
function deltaPts(share, usual) {
  const p = Math.round(100 * (share - usual))
  return p > 0 ? { s: `▲${p} PT`, ...UP } : p < 0 ? { s: `▼${-p} PT`, ...DOWN } : { s: '=', ...FLAT }
}

// La variación de hoy contra su base (lo normal o ayer), con su estilo de pastilla.
function delta(today, base) {
  if (!base) return today ? { s: 'NUEVO', ...NEW } : { s: '-', ...FLAT }
  const p = Math.round((100 * (today - base)) / base)
  return p > 0 ? { s: `▲${p}%`, ...UP } : p < 0 ? { s: `▼${-p}%`, ...DOWN } : { s: '=0%', ...FLAT }
}

// EL TICKER: dos cintas (entidades y comercios) con nombre, cifra y pastilla; una etiqueta de color fija a la izquierda.
function tickerLane(b, t, items, { y, speed, tag, tagStyle, normal }) {
  const TAG = 36, k = 2
  const parts = items.map((it) => ({ name: shortName(it.name), n: fmt(it.today), d: it.weekBase >= 7 ? delta(it.week, it.weekBase) : normal ? { s: '-', ...FLAT } : delta(it.today, it.yesterday) }))   // la tendencia de 7 días; sin base, sin pastilla
  const widthOf = (p) => tw(p.name, k) + 8 + tw(p.n, k) + 6 + tw(p.d.s, k) + 4 * k + 2 + 22
  const total = parts.reduce((a, p) => a + widthOf(p), 0)
  if (!total) text(b, 'SIN VENTAS TODAVIA', TAG + 8, y + 5, 1, C.gray)
  else {
    let x = TAG + 6 - ((t * speed) % total)
    while (x < b.w) {
      for (const p of parts) {
        const w = widthOf(p)
        if (x + w > TAG && x < b.w) {
          let xx = x
          text(b, p.name, xx, y + 2, k, WHITE); xx += tw(p.name, k) + 8
          text(b, p.n, xx, y + 2, k, C.bG); xx += tw(p.n, k) + 6
          xx += pill(b, xx, y, p.d.s, k, p.d) + 9
          rect(b, xx, y + 7, 3, 3, C.bP3)                        // el separador: un rombito violeta
        }
        x += w
      }
    }
  }
  rect(b, 0, y - 1, TAG, 20, BLACK)
  rect(b, 2, y, TAG - 6, 18, tagStyle.bg); rect(b, 1, y + 1, TAG - 4, 16, tagStyle.bg)
  text(b, tag, 2 + ((TAG - 6 - tw(tag, 1)) >> 1), y + 6, 1, tagStyle.fg)
}

// EL MONITOR: cinco filas con puesto, nombre, barra de volumen (hoy, con la marca de ayer), cifra, pastilla y la curva
// de las ventas de hoy por hora.
function marketTable(b, t, rows, kind, now = new Date(), vs = { normal: false, label: 'VS AYER' }) {
  rect(b, 0, 0, b.w, 10, STRIP)
  let x = 3
  for (const [k, label] of [['lender', 'ENTIDADES'], ['merchant', 'COMERCIOS']]) {
    const on = k === kind, w = tw(label, 1) + 8
    if (on) { rect(b, x, 1, w, 8, C.bP) }
    text(b, label, x + 4, 2, 1, on ? WHITE : mul(C.bLav, 0.7))
    x += w + 4
  }
  const COL = { bar: 150, barW: 80, n: 262, d: 268, spark: 312 }
  text(b, 'HOY POR HORA', COL.spark, 2, 1, mul(C.bLav, 0.8))
  if (vs.label) text(b, vs.label, COL.bar, 2, 1, mul(C.bLav, 0.6))
  // la base de cada uno: lo normal de ese día de la semana a esta hora, o ayer (en un día viejo de la línea de tiempo)
  const baseOf = (r) => (vs.normal ? r.normal : r.yesterday) || 0
  if (!rows.length) { const msg = 'SIN VENTAS TODAVIA'; text(b, msg, cx(b, msg, 1), 32, 1, C.gray); return }
  const top = Math.max(1, ...rows.slice(0, 5).map((r) => Math.max(r.today, baseOf(r)))), hourNow = now.getHours()
  rows.slice(0, 5).forEach((r, i) => {
    const y = 12 + i * 10, a = ease((t - i * 0.1) / 0.35)
    if (a <= 0) return
    if (i % 2 === 0) rect(b, 0, y - 1, b.w, 10, [10, 9, 24])
    text(b, String(i + 1), 3, y + 1, 1, mul(i === 0 ? C.yellow : C.bLav, a))
    text(b, fit(b, shortName(r.name, 24), 1, COL.bar - 20), 13, y + 1, 1, mul(WHITE, a))
    // la barra: hoy en verde, y una rayita lavanda donde iría lo normal (o ayer) a esta hora
    const g = ease((t - i * 0.1) / 1.0)
    rect(b, COL.bar, y + 2, COL.barW, 5, GRID)
    rect(b, COL.bar, y + 2, Math.max(1, Math.round((COL.barW * r.today * g) / top)), 5, i === 0 ? C.bLG : C.bG)
    const yx = COL.bar + Math.round((COL.barW * baseOf(r)) / top)
    rect(b, Math.min(COL.bar + COL.barW - 1, yx), y, 1, 9, C.bLav)
    const n = fmt(r.today * g)
    text(b, n, COL.n - tw(n, 1), y + 1, 1, mul(WHITE, a))
    const d = delta(r.today, baseOf(r))
    pill(b, COL.d, y, d.s, 1, { bg: mul(d.bg, a), fg: mul(d.fg, a) })
    const hs = r.hours || [], max = Math.max(1, ...hs)
    for (let h = 0; h <= Math.min(23, hourNow); h++) {
      const bh = hs[h] ? Math.max(1, Math.round((8 * hs[h]) / max)) : 0, xx = COL.spark + h * 3
      if (!bh) { px(b, xx, y + 8, GRID); continue }
      rect(b, xx, y + 9 - bh, 2, bh, h === hourNow ? WHITE : mix(C.bG, C.bLG, hs[h] / max))
    }
  })
}

// LOS QUE SUBEN Y BAJAN: cada mitad con su tinte; cada fila con nombre, una barra del tamaño del cambio y su cifra.
function moversHalf(b, t, rows, { x0, w, up }) {
  const st = up ? UP : DOWN
  rect(b, x0, 11, w, 53, up ? [4, 22, 14] : [24, 6, 6])
  pill(b, x0 + 3, 13, up ? '▲ SUBEN' : '▼ BAJAN', 1, st)
  if (!rows.length) { text(b, 'NADIE TODAVIA', x0 + 6, 30, 1, C.gray); return }
  // la base es lo normal de ese día de la semana a esta hora (o ayer, en un día viejo): la trae el servidor en `base`
  const baseOf = (r) => (r.base ?? r.yesterday) || 0
  const big = Math.max(1, ...rows.map((r) => Math.abs(r.today - baseOf(r))))
  rows.slice(0, 4).forEach((r, i) => {
    const y = 25 + i * 10, a = ease((t - 0.15 - i * 0.1) / 0.35)
    if (a <= 0) return
    // la diferencia, con un decimal si es chica y no es entera (lo normal es un promedio: 0,5 ventas)
    const base = baseOf(r), d0 = r.today - base
    const dd = Math.abs(d0) < 10 && Math.abs(d0 - Math.round(d0)) > 0.05 ? d0.toFixed(1).replace('.', ',') : String(Math.round(d0))
    const ds = `${d0 > 0 ? '+' : ''}${dd}`
    const pct = base >= 0.5 ? `${Math.round((100 * (r.today - base)) / base)}%` : 'NUEVO'
    const right = x0 + w - 4
    text(b, pct, right - tw(pct, 1), y, 1, mul(st.fg, a * 0.55))
    text(b, ds, right - tw(pct, 1) - 6 - tw(ds, 1), y, 1, mul(st.fg, a))
    const barX = right - tw(pct, 1) - 12 - tw(ds, 1) - 40
    rect(b, barX, y + 2, Math.max(1, Math.round((36 * Math.abs(r.today - base) * ease((t - i * 0.1) / 0.9)) / big)), 3, mul(st.fg, 0.7))
    text(b, fit(b, shortName(r.name, 22), 1, barX - x0 - 10), x0 + 4, y, 1, mul(WHITE, a))
  })
}

// El velocímetro del índice: un medio círculo de rojo (abajo de lo normal) a verde (arriba), con su aguja.
function gauge(b, cx0, cy0, r, value, t) {
  const lo = 50, hi = 150
  for (let k = 0; k <= 60; k++) {
    const f = k / 60, a = Math.PI * (1 - f), v = lo + f * (hi - lo)
    const col = v < 90 ? mix(C.red, C.yellow, (v - lo) / 40) : v < 110 ? mix(C.yellow, C.bG, (v - 90) / 20) : C.bG
    for (let rr = r - 4; rr <= r; rr++) px(b, cx0 + Math.cos(a) * rr, cy0 - Math.sin(a) * rr, col)
  }
  const f = Math.max(0, Math.min(1, ((value - lo) / (hi - lo)) * ease(t / 1.2))), a = Math.PI * (1 - f)
  for (let rr = 0; rr <= r - 6; rr++) px(b, cx0 + Math.cos(a) * rr, cy0 - Math.sin(a) * rr, WHITE)
  rect(b, cx0 - 1, cy0 - 1, 3, 3, WHITE)
  const mx = cx0 + Math.round(Math.cos(Math.PI / 2) * 0), my = cy0 - r - 1
  px(b, mx, my - 1, C.bLav); px(b, mx, my, C.bLav)                   // la marca de 100, arriba
}

// millones, como en el tablero: «$506 M»
// La cartera: mientras la fuente no cargó, y un porcentaje con un decimal («16,1%»).
const pfLoading = (b, data) => { const msg = data?.live === false ? 'TRAYENDO ESA HORA' : 'CARGANDO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav) }
const pct1 = (x) => `${(100 * (x || 0)).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
// Un monto en millones con un decimal («$2,2 M»).
const mill1 = (v) => `$${(v / 1e6).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M`
const millions = (v) => `$${fmt(Math.round(v / 1e6))} M`

export const PANELS = [
  // ── 1 · con la memoria de hoy ──
  {
    id: 'today-sales', label: 'El marcador', tier: 1,
    // CONTRA QUÉ SE COMPARA (Miguel, 2026-11-28: «en vez de compararnos con ayer, ¿con el mejor día, con el mismo día de
    // la semana pasada o del mes anterior a la misma hora?»). Medido en prod (179 días desde junio), cuánto se aleja un
    // día normal de su comparación: el mismo día del mes pasado ±34 %, ayer ±23 % (y todos los lunes salían +150 % contra
    // el domingo), el mismo día de la semana pasada ±18 %, el mismo día de la semana en el mes en curso y el anterior
    // ±14 %. El mejor día (913, el 31-oct-2025) dejaría el marcador en rojo casi siempre. Por eso: el porcentaje grande es
    // contra LO NORMAL de ese día de la semana a esta hora (la base del Índice CreditOp), la barra de abajo es el mismo día
    // de la semana pasada a esta hora, y el récord va chico, como referencia.
    desc: 'Las ventas (créditos desembolsados) de hoy y su monto. El porcentaje compara contra lo normal para ese día de la semana a esta misma hora (el mismo día de la semana en el mes en curso y el anterior); la barra de abajo es el mismo día de la semana pasada a esta hora, y al lado del monto, el récord a esta hora: lo máximo que llevó cualquier día de la historia a esta misma hora (si hoy ya lo pasó, lo dice).',
    draw(b, t, data) {
      const m = data?.metrics?.values || {}, ix = data?.metrics?.index
      const v = m.sales_today || 0, amount = m.sales_amount_today || 0
      // el récord A ESTA HORA: lo máximo que llevó cualquier día antes de hoy a esta misma hora (no el mejor día entero:
      // ése es un hito). Si hoy ya lo pasó, lo dice en amarillo.
      const rec = data?.metrics?.recordAtHour, record = rec ? Math.round(rec.n) : 0
      // lo normal y la semana pasada, del ritmo (lo mismo que los demás paneles); sin el ritmo cargado, contra ayer
      const base = vsNormal(data)
      const normal = base.normal ? m.sales_normal || 0 : m.sales_yesterday || 0
      const last = base.normal ? Math.round(m.sales_last_week || 0) : null
      const day = new Date(nowOf(data)), wd = WEEKDAY_SHORT[day.getDay()]
      const cur = v * ease(t / 1.6), num = fmt(cur)
      const pct = normal >= 1 ? Math.round((100 * (v - normal)) / normal) : null
      const d = pct === null ? '' : `${pct >= 0 ? '+' : ''}${pct}%`, up = (pct || 0) >= 0, da = ease((t - 1.4) / 0.5)
      head(b, 'VENTAS DE HOY', C.hNeg, base.label || null, C.gray, t)
      const flap = (t * 3 | 0) % 2
      art(b, ICONS.bill, 2, 12 + flap, 2, BILL)
      text(b, num, 32, 14, 3, C.white)
      const sx = 32 + tw(fmt(v), 3) + 8
      text(b, millions(amount), sx, 21, 1, C.gray)
      if (record) {
        const beat = v > record, rs = beat ? '· RECORD!' : `· RECORD ${fmt(record)}` // a esta hora: lo dice «Cómo se lee»
        text(b, rs, sx + tw(millions(amount), 1) + 6, 21, 1, beat ? mul(C.yellow, 0.6 + 0.4 * Math.abs(Math.sin(t * 3))) : C.gray)
      }
      if (d) text(b, d, rx(b, d, 3), 14, 3, mul(up ? C.green : C.red, da))
      const lbl = `${wd} PASADO`, bx = 4 + tw(lbl, 1) + 6, bw = b.w - 2 - 24 - bx
      const top = Math.max(v, last || 0, normal, 1) // hoy y la semana pasada, en la misma escala
      text(b, 'HOY', 2, 42, 1, C.gray); bar(b, bx, 42, bw, 5, cur / top, C.green, t)
      // lo normal a esta hora, como una rayita sobre la barra de hoy
      if (base.normal && normal >= 1) { const nx = bx + Math.round((bw * normal) / top); rect(b, nx, 40, 1, 9, mul(WHITE, da)) }
      text(b, fmt(cur), rx(b, fmt(cur), 1), 41, 1, C.white)
      if (last !== null) {
        const pa = ease((t - 0.4) / 1.4)
        text(b, lbl, 2, 53, 1, C.gray); rect(b, bx, 53, bw, 5, C.dim); rect(b, bx, 53, Math.round((bw * last) / top * pa), 5, C.bLav)
        text(b, fmt(last), rx(b, fmt(last), 1), 52, 1, C.gray)
      }
    },
  },
  {
    id: 'ticker', label: 'La cinta', tier: 1,
    desc: 'Dos cintas que corren, como las de la bolsa: arriba las entidades y abajo los comercios, cada uno con sus ventas de hoy y una pastilla con la variación contra lo normal para ese día de la semana a esta hora (lo normal: el mismo día de la semana en el mes en curso y el anterior; verde sube, rojo baja, violeta «nuevo»: no suele vender a esta hora). Abajo, el total del día. En un día viejo de la línea de tiempo, contra ayer. Sale de la memoria de Tempo.',
    draw(b, t, data) {
      const m = data?.metrics || {}, v = m.values || {}, tk = m.tickers || []
      const now = dateOf(data), hm = String(now.getHours()).padStart(2, '0') + (now.getSeconds() % 2 ? ':' : ' ') + String(now.getMinutes()).padStart(2, '0')
      strip(b, 'VENTAS EN VIVO', hm, WHITE)
      const base = vsNormal(data)
      tickerLane(b, t, tk.filter((x) => x.kind === 'lender'), { y: 13, speed: 34, tag: 'ENT', tagStyle: { bg: C.bP, fg: WHITE }, normal: base.normal })
      tickerLane(b, t + 7, tk.filter((x) => x.kind === 'merchant'), { y: 34, speed: 26, tag: 'COM', tagStyle: { bg: C.bG, fg: [6, 30, 20] }, normal: base.normal })
      const today = v.sales_today || 0, d = delta(today, base.normal ? v.sales_normal || 0 : v.sales_yesterday || 0)
      const label = 'TOTAL DEL DIA', n = fmt(today), y = 55
      let x = b.w - 3 - (tw(d.s, 1) + 6) - 5 - tw(n, 1) - 6 - tw(label, 1)
      text(b, label, x, y + 1, 1, C.bLav); x += tw(label, 1) + 6
      text(b, n, x, y + 1, 1, WHITE); x += tw(n, 1) + 5
      pill(b, x, y, d.s, 1, d)
      if (base.label) text(b, `${base.label} A ESTA HORA`, 3, y + 1, 1, mul(C.bLav, 0.7))
    },
  },
  {
    id: 'market', label: 'La pizarra', tier: 1,
    desc: 'Las cinco entidades y los cinco comercios que más venden hoy, como el monitor de un terminal: el puesto, una barra con las ventas de hoy (y una rayita donde va lo normal para ese día de la semana a esta hora: el mismo día de la semana en el mes en curso y el anterior; en un día viejo de la línea de tiempo, ayer), la cifra, la pastilla con la variación y la curva de las ventas de hoy por hora. Alterna entre entidades y comercios cada 10 segundos.',
    draw(b, t, data) {
      const tk = data?.metrics?.tickers || [], lap = Math.floor(t / 10), local = t - lap * 10
      const kind = lap % 2 ? 'merchant' : 'lender'
      marketTable(b, local, tk.filter((x) => x.kind === kind), kind, dateOf(data), vsNormal(data))
    },
  },
  {
    id: 'movers', label: 'Suben y bajan', tier: 1,
    desc: 'Los que más suben y los que más bajan hoy contra lo normal para ese día de la semana a esta misma hora (el mismo día de la semana en el mes en curso y el anterior; en un día viejo de la línea de tiempo, contra ayer), de todas las entidades y comercios, también los que suelen vender a esta hora y hoy no llevan nada, cada mitad con su color y una barra del tamaño del cambio. Se ordena por diferencia de ventas, no por porcentaje: con números chicos «de 1 a 2» sería +100 % y no dice nada. Alterna entre entidades y comercios cada 10 segundos.',
    draw(b, t, data) {
      // POR SEMANA (2026-11-28: el día solo es ruido): los últimos 7 días cerrados contra sus 4 semanas anteriores; sin el
      // ritmo cargado, lo de hoy contra lo normal, como antes
      const wk = data?.metrics?.moversWeek, mv = wk || data?.metrics?.movers || {}, lap = Math.floor(t / 10), local = t - lap * 10
      const kind = lap % 2 ? 'merchant' : 'lender', m = mv[kind] || {}
      strip(b, kind === 'lender' ? 'ENTIDADES QUE SE MUEVEN' : 'COMERCIOS QUE SE MUEVEN', wk ? 'ULTIMOS 7 DIAS' : vsNormal(data).label || null)
      moversHalf(b, local, m.up || [], { x0: 0, w: 191, up: true })
      moversHalf(b, local, m.down || [], { x0: 193, w: 191, up: false })
    },
  },
  {
    id: 'intraday', label: 'La curva del día', tier: 1,
    read: [['La línea', 'Las ventas acumuladas de hoy; el punto que titila es ahora.'], ['Los puntos sueltos', 'La curva de un día normal entero; el número de su final es dónde cierra.'], ['El relleno verde · rojo', 'Hoy va por encima · por debajo de lo normal.']],
    desc: 'Las ventas acumuladas de hoy, de 15 en 15 minutos, como la línea de una acción, con la de un día normal punteada detrás (el día entero: el promedio acumulado del mismo día de la semana en el mes en curso y el anterior; sin el ritmo cargado, la de ayer). El área entre las dos se pinta de verde donde hoy va adelante y de rojo donde va atrás. Arriba, el último valor con su pastilla.',
    draw(b, t, data) {
      // detrás, punteada, la curva de lo normal (el promedio acumulado del mismo día de la semana en el mes en curso y el
      // anterior, `index.curve`); sin ella, la de ayer. La pastilla, la misma cuenta que El marcador.
      const id = data?.metrics?.intraday || {}, ix = data?.metrics?.index, vs = vsNormal(data), v = data?.metrics?.values || {}
      const useN = vs.normal && !!ix?.curve?.length
      const T = id.today || [], Y = useN ? ix.curve : id.yesterday || []
      const now = T.length ? T[T.length - 1] : 0
      const ref = useN ? v.sales_normal || 0 : Y.length && T.length ? Y[Math.min(Y.length - 1, T.length - 1)] : 0
      const d = delta(now, ref)
      const refLabel = useN ? '' : 'AYER' // la punteada de lo normal es la de por defecto: no se rotula
      strip(b, 'VENTAS DE HOY · INTRADIA', null)
      const pw = tw(d.s, 1) + 6, vx = b.w - 3 - pw - 5 - tw(fmt(now), 1)
      text(b, fmt(now), vx, 2, 1, WHITE); pill(b, b.w - 3 - pw, 0, d.s, 1, d)
      // el gráfico: 96 tramos de 4 px; la escala, el máximo de los dos días
      const top = 13, bottom = 54, H = bottom - top, max = Math.max(1, ...T, ...Y)
      const xOf = (i) => i * 4 + 2, yOf = (n) => bottom - Math.round((H * n) / max)
      for (const h of [3, 6, 9, 12, 15, 18, 21]) {
        const x = xOf(h * 4)
        if (h % 6 === 0) for (let y = top; y <= bottom; y += 2) px(b, x, y, GRID)
        text(b, String(h), x - (tw(String(h), 1) >> 1), 57, 1, mul(C.bLav, 0.6))
      }
      for (let q = 1; q <= 3; q++) { const y = bottom - Math.round((H * q) / 4); for (let x = 0; x < b.w; x += 3) px(b, x, y, GRID) }
      const shown = Math.min(T.length, Math.round(T.length * ease(t / 1.6)))
      // el área entre hoy y ayer: verde donde hoy va adelante, rojo donde va atrás
      for (let i = 0; i < shown; i++) {
        const yt = yOf(T[i]), yy = yOf(Y[i] ?? 0), ahead = T[i] >= (Y[i] ?? 0)
        for (let x = xOf(i) - 2; x < xOf(i) + 2; x++) {
          for (let y = Math.min(yt, yy); y <= Math.max(yt, yy); y++) px(b, x, y, ahead ? [10, 60, 36] : [70, 16, 14])
          for (let y = Math.max(yt, yy) + 1; y <= bottom; y++) px(b, x, y, [12, 10, 30])
        }
      }
      for (let i = 0; i < Y.length; i++) if (i % 2 === 0) px(b, xOf(i), yOf(Y[i]), C.bLav)   // ayer, punteada
      for (let i = 1; i < shown; i++) {
        const x0 = xOf(i - 1), y0 = yOf(T[i - 1]), x1 = xOf(i), y1 = yOf(T[i])
        for (let x = x0; x <= x1; x++) px(b, x, Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1)), T[i] >= (Y[i] ?? 0) ? C.bLG : DOWN.fg)
      }
      if (shown && shown === T.length) {
        const x = xOf(T.length - 1), y = yOf(now), on = (t * 2 | 0) % 2
        rect(b, x - 1, y - 1, 3, 3, on ? WHITE : C.bLG)
      }
      if (refLabel) text(b, refLabel, b.w - 3 - tw(refLabel, 1), Math.max(top, yOf(Y[Y.length - 1] ?? 0) - 9), 1, C.bLav)
      else if (Y.length) { const s = fmt(Y[Y.length - 1]); text(b, s, b.w - 3 - tw(s, 1), yOf(Y[Y.length - 1]) + 4, 1, C.bLav) }   // dónde cierra un día normal
    },
  },
  // LOS CANALES NUEVOS (Miguel, 2026-11-28: «trabajemos en canales: lo que se va a mostrar casi todo el tiempo; gráficas
  // de cosas que no cambian mucho, porque la demanda no es tan alta, pero que se muevan cuando llega algo»). Cada uno vive
  // aunque no llegue nada (algo se mueve siempre) y cambia de verdad cuando entra una solicitud o una venta.
  {
    id: 'heartbeat', label: 'El latido', tier: 1,
    read: [['Latido chico', 'Entró una solicitud.'], ['Pico alto con su punto', 'Una venta.'], ['De izquierda a derecha', 'Los últimos 30 minutos; lo de ahora, a la derecha.']],
    desc: 'Como el monitor de un hospital: la línea corre y cada solicitud que entra es un latido chico; cada venta, un pico grande. Muestra los últimos 30 minutos, con los dos minutos de retraso de El estanque (las solicitudes llegan espaciadas como llegaron). Un barrido de luz recorre la pantalla todo el tiempo, así nunca se ve quieta.',
    draw(b, t, data) {
      const WIN = 30 * 60e3, now = nowOf(data) - DELAY
      const evs = (data?.events || []).filter((e) => (e.type === 'request.created' || e.type === 'sale') && at(e) <= now && at(e) > now - WIN)
      const nSale = evs.filter((e) => e.type === 'sale').length, nReq = evs.length - nSale
      strip(b, 'EL LATIDO · 30 MIN', `${nReq} SOLICITUDES · ${nSale} VENTAS`)
      const top = 12, base = 46, right = b.w - 6
      // la grilla del monitor, corriendo hacia la izquierda con el tiempo
      const shift = Math.floor((now / WIN) * (right - 2)) % 16
      for (let x = 16 - shift; x < b.w; x += 16) for (let y = top; y < b.h; y += 3) px(b, x, y, GRID)
      for (let x = 0; x < b.w; x += 3) px(b, x, base, [20, 18, 44])
      // la línea: cada evento le pone su forma (un latido o un pico) en su minuto
      const dev = new Array(b.w).fill(0), sales = []
      const xOf = (ms) => right - Math.round(((now - ms) / WIN) * (right - 2))
      const put = (x, dy) => { if (x >= 0 && x < b.w && Math.abs(dy) > Math.abs(dev[x])) dev[x] = dy }
      for (const e of evs) {
        const x = xOf(at(e))
        if (e.type === 'sale') { [[-2, 3], [-1, -12], [0, -30], [1, 9], [2, 4], [3, 1]].forEach(([dx, dy]) => put(x + dx, dy)); sales.push(x) }
        else [[-1, 2], [0, -9], [1, 4]].forEach(([dx, dy]) => put(x + dx, dy))
      }
      // el barrido: una banda de luz que recorre la pantalla cada 4 segundos
      const sweep = ((t / 4) % 1) * b.w
      const colorAt = (x, y) => {
        const glow = Math.max(0, 1 - Math.abs(x - sweep) / 40)
        const sale = y < base - 14
        const c = sale ? C.bLG : C.bG
        return mix(mul(c, 0.35 + 0.65 * (x / b.w)), WHITE, glow * 0.6)
      }
      for (let x = 1; x <= right; x++) {
        const y0 = base + dev[x - 1], y1 = base + dev[x]
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) px(b, x, Math.max(top, y), colorAt(x, y))
      }
      for (const x of sales) if (x >= 0 && x <= right) { rect(b, x - 1, top + 1, 3, 3, C.bLG) } // la venta, con su moneda arriba
      ;[['-30 MIN', 2], ['-20', Math.round(right / 3) - 8], ['-10', Math.round((2 * right) / 3) - 8], ['AHORA', right - tw('AHORA', 1) + 4]].forEach(([s, x]) => text(b, s, x, 57, 1, mul(C.bLav, 0.6)))
      // el punto que escribe, latiendo
      const on = (t * 2 | 0) % 2
      rect(b, right - 1, base - 1, 3, 3, on ? WHITE : C.bG)
    },
  },
  {
    id: 'week-heat', label: 'La semana', tier: 1,
    desc: 'Las ventas de cada hora de los últimos 7 días, una fila por día y hoy abajo: más venta, más verde. Se ve de un vistazo a qué horas se vende y cómo va hoy contra los días anteriores; la hora en curso titila y, a la derecha, el total de cada día. Los días pasados salen del ritmo y hoy de la memoria, así que funciona en la línea de tiempo.',
    draw(b, t, data) {
      // sin cabecera: los 7 días necesitan las 64 filas (9 cada uno: 8 de celda y 1 de aire, así se leen los rótulos)
      const W = data?.metrics?.week
      const now = dateOf(data)
      if (!W?.length) { text(b, 'LA SEMANA', cx(b, 'LA SEMANA', 1), 28, 1, C.gray); return }
      const totals = W.map((d) => d.reduce((a, n) => a + n, 0))
      const max = Math.max(1, ...W.flat()), rowH = 9, cellW = 12, x0 = 44, curH = now.getHours()
      const days = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']
      const reveal = Math.floor(ease(t / 1.4) * 25)
      for (let i = 0; i < 7; i++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i)), y = 1 + i * rowH, today = i === 6
        text(b, `${days[day.getDay()]} ${day.getDate()}`, 2, y, 1, today ? WHITE : C.bLav)
        for (let h = 0; h < 24; h++) {
          const x = x0 + h * cellW
          if (h >= reveal) continue
          if (today && h > curH) { for (let xx = x; xx < x + cellW - 1; xx += 2) px(b, xx, y + 6, [30, 28, 60]); continue }
          const f = Math.sqrt(W[i][h] / max)          // raíz: así una hora con poco también se distingue de cero
          const c = W[i][h] ? (f > 0.8 ? mix(C.bG, C.bLG, (f - 0.8) * 5) : mix([24, 20, 70], C.bG, f / 0.8)) : [14, 12, 30]
          rect(b, x, y, cellW - 1, rowH - 2, c)
          if (today && h === curH && (t * 2 | 0) % 2) { rect(b, x, y, cellW - 1, 1, WHITE); rect(b, x, y + rowH - 3, cellW - 1, 1, WHITE) }
        }
        const tot = fmt(totals[i])
        text(b, tot, b.w - 2 - tw(tot, 1), y, 1, today ? C.bLG : C.bLav)
      }
    },
  },
  {
    id: 'cascade', label: 'La cascada', tier: 1, live: true,
    read: [['Verde', 'Las personas que esa central resolvió, y qué parte son de las que entraron.'], ['La pastilla en puntos', 'Cuánto se aleja esa parte de la usual a esta hora (▲5 PT: cinco puntos más).'], ['Azul, con el agua cayendo', 'Las que bajan a la central siguiente porque ésa no trajo datos.'], ['SIN CONSULTA', 'Reusaron un dato de menos de un mes o no llegaron a los datos personales.'], ['EXPERIAN APARTE', 'No es parte de la cadena: lo decide la sucursal.']],
    desc: 'Cómo se valida a las personas que entran hoy, como una cascada de respaldo: primero se consulta Ágil Data; si no trae datos, baja a Mareigua; y si Mareigua tampoco resuelve (o los nombres no coinciden), baja a TusDatos. Cada fila empieza donde la de arriba dejó de resolver: lo verde es lo que resolvió esa central y lo azul lo que baja a la siguiente, con el agua cayendo. La pastilla de cada fila compara contra lo normal a esta hora (el mismo día de la semana en el mes en curso y el anterior). Abajo, las personas sin consulta hoy (reusaron un dato de menos de un mes, o no llegaron a los datos personales). Experian va aparte, en la cabecera: lo decide la sucursal. Se lee cada 5 minutos, así que no viaja con la línea de tiempo.',
    draw(b, t, data) {
      const cs = data?.board?.centrals, chain = cs?.chain
      if (!chain) { strip(b, 'LA CASCADA', null); text(b, 'TRAYENDO LAS CENTRALES', cx(b, 'TRAYENDO LAS CENTRALES', 1), 32, 1, C.gray); return }
      // los caminos (centrals.go): A Ágil Data respondió, a sin datos, M Mareigua, T TusDatos, «-» sin consulta hoy
      const paths = Object.entries(chain), count = (f) => paths.reduce((n, [p, v]) => n + (f(p) ? v : 0), 0)
      const total = count(() => true), none = chain['---'] || 0
      const agil = count((p) => p[0] !== '-'), agilOK = count((p) => p[0] === 'A' && p[2] !== 'T')
      const mar = count((p) => p[1] === 'M'), marOK = count((p) => p[1] === 'M' && p[2] !== 'T')
      const tus = count((p) => p[2] === 'T')
      // lo normal a esta hora (el mismo día de la semana, el mes en curso y el anterior), con las mismas cuentas: la
      // pastilla de cada fila, sin rótulo como en los demás paneles
      const nz = cs.chainNormal ? Object.entries(cs.chainNormal) : null, ncount = (f) => (nz ? nz.reduce((n, [p, v]) => n + (f(p) ? v : 0), 0) : 0)
      const normal = nz && [ncount(() => true), ncount((p) => p[0] === 'A' && p[2] !== 'T'), ncount((p) => p[1] === 'M' && p[2] !== 'T'), ncount((p) => p[2] === 'T'), ncount((p) => p === '---')]
      const exp = (cs.list || []).filter((c) => [1, 8, 9, 13].includes(c.id)).reduce((n, c) => n + c.today, 0)
      strip(b, 'LA CASCADA · IDENTIDAD HOY', `EXPERIAN APARTE ${fmt(exp)}`)
      const x0 = 62, room = 226, grow = ease(t / 1.4), w = (n) => Math.round((room * n) / Math.max(1, total) * grow)
      const OK = C.bG, DOWN = [80, 150, 255], GREY = [70, 68, 96]
      const rows = [
        { label: 'ENTRAN', start: 0, ok: 0, down: 0, note: `${fmt(total)}`, c: WHITE },
        { label: 'AGIL DATA', start: 0, ok: agilOK, down: agil - agilOK, note: `${fmt(agilOK)} · ${fmt(agil - agilOK)} BAJAN` },
        { label: 'MAREIGUA', start: agilOK, ok: marOK, down: mar - marOK, note: `${fmt(marOK)} · ${fmt(mar - marOK)} BAJAN` },
        { label: 'TUSDATOS', start: agilOK + marOK, ok: tus, down: 0, note: `${fmt(tus)}` },
        { label: 'SIN CONSULTA', start: total - none, ok: 0, down: 0, grey: none, note: `${fmt(none)}` },
      ]
      rows.forEach((r, i) => {
        const y = 11 + i * 9, xs = x0 + w(r.start)
        text(b, r.label, 2, y + 1, 1, i === 0 ? WHITE : C.bLav)
        if (i === 0) rect(b, xs, y + 2, w(total), 5, mul(WHITE, 0.3))
        if (r.ok) rect(b, xs, y + 2, w(r.ok), 5, mul(OK, 0.75))                         // lo que resolvió
        if (r.down) {                                                                     // lo que baja, corriendo
          const dx = xs + w(r.ok), dw = w(r.down)
          rect(b, dx, y + 2, dw, 5, mul(DOWN, 0.3))
          for (let k = 0; k < dw / 5; k++) { const x = dx + ((k * 5 + t * 24 + i * 3) % Math.max(1, dw)); px(b, x, y + 2, DOWN) }
          // el agua cae a la fila de abajo, que empieza justo donde empieza lo azul
          for (let k = 0; k < Math.max(2, dw / 12); k++) {
            const f = (t * 1.3 + hash(k + i * 31)) % 1, x = dx + Math.round(hash(k * 7 + i) * Math.max(1, dw - 1))
            px(b, x, y + 7 + Math.round(f * 4), mul(DOWN, 1 - f * 0.5))
          }
        }
        if (i === 0) for (let k = 0; k < w(total) / 6; k++) { const x = xs + ((k * 6 + t * 30) % Math.max(1, w(total))); px(b, x, y + 2, WHITE) }
        if (r.grey) rect(b, xs, y + 2, w(r.grey), 5, GREY)
        // ENTRAN, el conteo contra lo normal; las demás filas, QUÉ PARTE de las que entran resolvió cada una, y su
        // diferencia en puntos contra la parte usual (medido: la parte de Ágil Data se mueve ±2 puntos por día, así que
        // 5 puntos ya dicen algo; el conteo sólo seguía al volumen)
        const nx = x0 + room + 6, val = [total, agilOK, marOK, tus, none][i]
        const main = i === 0 ? fmt(val) : `${fmt(val)} ${Math.round((100 * val) / Math.max(1, total))}%`
        text(b, main, nx, y + 1, 1, i === 0 ? WHITE : i === 4 ? C.bLav : OK)
        if (normal && normal[0] >= 1) { const d = i === 0 ? delta(val, normal[0]) : deltaPts(val / Math.max(1, total), normal[i] / normal[0]); if (nx + tw(main, 1) + 5 + tw(d.s, 1) + 6 <= b.w) pill(b, nx + tw(main, 1) + 5, y, d.s, 1, d) }
      })
    },
  },
  {
    id: 'sky', label: 'El cielo', tier: 1,
    desc: 'Las ocho entidades que más venden hoy, como estrellas: más ventas, más grande y más brillante. Cuando entra una venta (con los dos minutos de retraso de El estanque), una estrella fugaz cruza hasta la estrella de esa entidad y la enciende. Cada 20 segundos cambia a los ocho comercios. El nombre va sin lo que sigue a un guion («Bancolombia - Compra y paga después» es BANCOLOMBIA). Detrás, el cielo titila todo el tiempo.',
    draw(b, t, data) {
      const turn = Math.floor(t / 20) % 2, kind = turn ? 'merchant' : 'lender', local = t % 20
      const list = (data?.metrics?.tickers || []).filter((x) => x.kind === kind && x.today > 0).sort((a, z) => z.today - a.today).slice(0, 8)
      const total = list.reduce((a, x) => a + x.today, 0)
      // el cielo de fondo: estrellitas fijas que titilan
      for (let i = 0; i < 90; i++) {
        const x = Math.floor(hash(i * 3.7) * b.w), y = 11 + Math.floor(hash(i * 9.1) * 52), tw2 = (Math.sin(t * (1 + hash(i) * 2) + i) + 1) / 2
        px(b, x, y, mul([150, 150, 210], 0.15 + 0.35 * tw2))
      }
      strip(b, `EL CIELO · ${turn ? 'COMERCIOS' : 'ENTIDADES'} DE HOY`, `${fmt(total)} VENTAS`)
      if (!list.length) { text(b, 'TODAVIA SIN ESTRELLAS HOY', cx(b, 'TODAVIA SIN ESTRELLAS HOY', 1), 32, 1, C.gray); return }
      const now = nowOf(data) - DELAY, max = list[0].today, slot = b.w / list.length
      const recent = (data?.events || []).filter((e) => e.type === 'sale' && at(e) <= now && now - at(e) < 20e3)
      list.forEach((s, i) => {
        // dos alturas que se alternan, así los nombres no se pisan
        const x = Math.round(slot * i + slot / 2), y = i % 2 ? 22 : 31
        const r = 1 + Math.round(4 * Math.sqrt(s.today / max) * ease(local / 1.2))
        const hit = recent.find((e) => (kind === 'lender' ? e.lender : e.merchant) === s.name)
        const flash = hit ? Math.max(0, 1 - (now - at(hit)) / 20e3) : 0
        const c = mix(i === 0 ? C.yellow : [200, 210, 255], WHITE, flash)
        // la estrella: una cruz con brillo, más grande cuanto más vende
        for (let k = -r - 1 - Math.round(flash * 3); k <= r + 1 + Math.round(flash * 3); k++) { px(b, x + k, y, mul(c, 1 - Math.abs(k) / (r + 3 + flash * 3))); px(b, x, y + k, mul(c, 1 - Math.abs(k) / (r + 3 + flash * 3))) }
        rect(b, x - (r >> 1), y - (r >> 1), r, r, c)
        // la estrella fugaz de la venta que acaba de entrar
        if (flash > 0.75) {
          const f = (1 - flash) / 0.25, sx = x - 60 + Math.round(60 * f), sy = 11 + Math.round((y - 11) * f)
          for (let k = 0; k < 10; k++) px(b, sx - k * 2, sy - k, mul(C.bLG, 1 - k / 10))
        }
        const name = fit(b, skyName(s.name), 1, slot - 4), n = fmt(s.today)
        text(b, name, x - (tw(name, 1) >> 1), y + 6 + (i % 2 ? 0 : 0), 1, i === 0 ? C.yellow : C.bLav)
        text(b, n, x - (tw(n, 1) >> 1), y + 14, 1, flash ? C.bLG : WHITE)
      })
    },
  },
  {
    id: 'preapproved', label: 'Los preaprobados', tier: 1, live: true,
    read: [['Cada punto', 'Una persona que CreditopX evaluó hoy, en el orden en que llegó.'], ['Los porcentajes', 'La tasa: de las evaluadas, cuántas se preaprobaron; de las preaprobadas, cuántas compraron. La pastilla en puntos la compara con la usual.'], ['Verde · rojo · dorado', 'Preaprobada · sin perfil · preaprobada que compró.'], ['Los que laten', 'Los últimos que llegaron.']],
    desc: 'CreditopX hoy (consumo y rotativo, las entidades donde Creditop pone la política): cada punto es una persona que el motor de cupo evaluó, en el orden en que llegaron. Verde, preaprobada (le salió un perfil); rojo, sin perfil; dorado y titilando, preaprobada que compró. El tablero se llena durante el día y cada cifra lleva su pastilla contra lo normal a esta hora (el mismo día de la semana en el mes en curso y el anterior). Cada 15 segundos cambia a las entidades: cuántas personas evaluó cada una, cuántas preaprobó y cuántas compraron. Se lee cada 5 minutos (users_category_log), así que no viaja con la línea de tiempo.',
    draw(b, t, data) {
      const p = data?.board?.preapproved
      if (!p) { strip(b, 'CREDITOPX · PREAPROBADOS', null); text(b, 'TRAYENDO LOS PREAPROBADOS', cx(b, 'TRAYENDO LOS PREAPROBADOS', 1), 32, 1, C.gray); return }
      const ppl = p.people || '', n = ppl.length
      const approved = [...ppl].filter((c) => c !== 'r').length, sold = [...ppl].filter((c) => c === 's').length
      const GOLD = C.yellow, OK = C.bG, NO = [200, 60, 50]
      const byLender = Math.floor(t / 15) % 2 === 1, local = t % 15
      if (!byLender) {
        strip(b, 'CREDITOPX · PREAPROBADOS DE HOY', null)
        // a la izquierda, las tres cifras con su color; a la derecha, el tablero de personas
        ;[[n, 'EVALUADAS', C.bLav], [approved, 'PREAPROBADAS', OK], [sold, 'COMPRARON', GOLD]].forEach(([v, l, c], i) => {
          // EVALUADAS, el conteo contra lo normal; las otras dos, la TASA (de las evaluadas, cuántas se preaprobaron; de
          // las preaprobadas, cuántas compraron) y su diferencia en puntos contra la usual (la tasa de preaprobación se
          // mueve ±2 puntos por día: va de 77 a 93 %)
          const y = 15 + i * 16, N = p.normal, den = [0, n, approved][i], nden = N && [0, N.evaluated, N.approved][i], nv = N && [N.evaluated, N.approved, N.sold][i]
          // arriba la tasa con su pastilla; abajo, el conteo con su nombre (así entra todo en la columna)
          const s = i && den ? `${Math.round((100 * v) / den)}%` : fmt(v), l2 = i && den ? `${fmt(v)} ${l === 'PREAPROBADAS' ? 'PREAPROB.' : l}` : l
          text(b, s, 2, y, 1, c); text(b, l2, 2, y + 8, 1, mul(c, 0.7))
          if (nv >= 1) { const d = i && den && nden ? deltaPts(v / den, nv / nden) : delta(v, nv); if (4 + tw(s, 1) + 3 + tw(d.s, 1) + 6 <= 84) pill(b, 4 + tw(s, 1) + 3, y - 1, d.s, 1, d) }
        })
        // el tamaño del punto: el más grande con el que entran todos en el área (de 2 a 6 px)
        const X0 = 84, top = 12, W = b.w - X0, H = b.h - top
        let cell = 7
        while (cell > 3 && Math.ceil(n / Math.floor(W / cell)) * cell > H) cell--
        const dot = cell - 1, cols = Math.floor(W / cell)
        const shown = Math.min(n, Math.round(n * ease(local / 1.6)))
        for (let i = 0; i < shown; i++) {
          const x0 = X0 + (i % cols) * cell, y0 = top + Math.floor(i / cols) * cell
          if (y0 + dot > b.h) break
          const c = ppl[i]
          let col = c === 's' ? mix(GOLD, WHITE, (Math.sin(t * 4 + i) + 1) / 4) : c === 'a' ? OK : NO
          if (i >= n - 8) col = mix(col, WHITE, (Math.sin(t * 3 + i) + 1) / 3)   // los últimos que llegaron, latiendo
          rect(b, x0, y0, dot, dot, col)
        }
        return
      }
      strip(b, 'CREDITOPX · POR ENTIDAD', 'EVAL · PREAP · COMPRA')
      const list = (p.lenders || []).slice(0, 5), max = Math.max(1, ...list.map((l) => l.evaluated)), x0 = 104, x1 = b.w - 86, grow = ease(local / 1.4)
      list.forEach((l, i) => {
        const y = 13 + i * 10, w = (v) => Math.round(((x1 - x0) * v) / max * grow)
        text(b, fit(b, skyName(l.name), 1, x0 - 6), 2, y + 1, 1, i === 0 ? WHITE : C.bLav)
        rect(b, x0, y + 1, w(l.evaluated), 6, mul(NO, 0.6))           // las evaluadas (lo rojo es lo que no salió)
        rect(b, x0, y + 1, w(l.approved), 6, mul(OK, 0.55))           // las preaprobadas
        if (l.sold) rect(b, x0, y + 1, Math.max(1, w(l.sold)), 6, GOLD) // las que compraron
        const s = `${fmt(l.evaluated)} · ${fmt(l.approved)} · ${fmt(l.sold)}`
        text(b, s, b.w - 2 - tw(s, 1), y + 1, 1, WHITE)
      })
    },
  },
  {
    id: 'cx-funnel', label: 'El embudo de CreditopX', tier: 1, live: true,
    desc: 'El camino de hoy hacia CreditopX, de izquierda a derecha: las personas que entraron (con una solicitud hoy), las que el motor de cupo evaluó para una entidad CreditopX, las preaprobadas (les salió un perfil), las que eligieron una entidad CreditopX y las que compraron. El embudo se angosta en cada etapa y abajo va el porcentaje sobre las que entraron. Las personas corren por adentro y las que no siguen caen por el borde. Se lee cada 5 minutos, así que no viaja con la línea de tiempo.',
    draw(b, t, data) {
      const p = data?.board?.preapproved
      if (!p || !p.entered) { strip(b, 'EL EMBUDO DE CREDITOPX', null); text(b, 'TRAYENDO EL EMBUDO', cx(b, 'TRAYENDO EL EMBUDO', 1), 32, 1, C.gray); return }
      const ppl = p.people || ''
      const approved = [...ppl].filter((c) => c !== 'r').length, sold = [...ppl].filter((c) => c === 's').length
      const st = [
        { label: 'ENTRAN', n: p.entered, c: WHITE },
        { label: 'EVALUADAS', n: ppl.length, c: [150, 150, 255] },
        { label: 'PREAPROB.', n: approved, c: C.bG },
        { label: 'ELIGIERON', n: p.chose, c: C.teal },
        { label: 'COMPRARON', n: sold, c: C.yellow },
      ]
      strip(b, 'EL EMBUDO DE CREDITOPX · HOY', null)
      const xs = st.map((_, i) => 38 + i * 77), mid = 32, maxH = 11, grow = ease(t / 1.4)
      // la mitad de alto de cada etapa: raíz, así las etapas chicas se siguen viendo
      const half = st.map((s) => Math.max(1, Math.round(maxH * Math.sqrt((s.n || 0) / st[0].n) * grow)))
      const halfAt = (x) => {
        if (x <= xs[0]) return half[0]
        if (x >= xs[4]) return half[4]
        const i = Math.min(3, Math.floor((x - xs[0]) / 77)), f = (x - xs[i]) / 77
        return half[i] + (half[i + 1] - half[i]) * f
      }
      const colorAt = (x) => { const i = Math.max(0, Math.min(3, Math.floor((x - xs[0]) / 77))), f = Math.max(0, Math.min(1, (x - xs[i]) / 77)); return mix(st[i].c, st[i + 1].c, f) }
      // el cuerpo del embudo y su borde
      for (let x = 4; x < b.w - 4; x++) {
        const h = Math.round(halfAt(x)), c = colorAt(x)
        for (let y = mid - h; y <= mid + h; y++) px(b, x, y, mul(c, 0.16))
        px(b, x, mid - h - 1, mul(c, 0.7)); px(b, x, mid + h + 1, mul(c, 0.7))
      }
      // las personas que corren por adentro; las que no siguen caen por el borde al cruzar la etapa
      for (let k = 0; k < 70; k++) {
        const speed = 34 + hash(k) * 18, x = 4 + ((t * speed + hash(k + 9) * 400) % (b.w - 8)), lane = hash(k * 7.3) * 2 - 1
        let alive = true, dropX = 0
        for (let i = 1; i < 5; i++) {
          if (x < xs[i]) break
          if (hash(k * 13.1 + i) > (st[i].n || 0) / Math.max(1, st[i - 1].n || 0)) { alive = false; dropX = xs[i]; break }
        }
        const c = colorAt(x)
        if (alive) px(b, Math.round(x), Math.round(mid + lane * halfAt(x) * 0.85), mix(c, WHITE, 0.7))
        else {
          const fall = (x - dropX) * 0.9                                     // cae por el borde, apagándose
          const y = Math.round(mid + halfAt(dropX) + 2 + fall)
          if (y < 53) px(b, Math.round(dropX + (x - dropX) * 0.3), y, mul(c, Math.max(0, 1 - fall / 12)))
        }
      }
      // las etapas: nombre arriba, cifra y porcentaje abajo
      st.forEach((s, i) => {
        const x = xs[i], n = fmt(s.n || 0), pct = i ? `${Math.round((100 * (s.n || 0)) / st[0].n)}%` : ''
        text(b, s.label, x - (tw(s.label, 1) >> 1), 12, 1, mul(s.c, 0.85))
        rect(b, x, mid - half[i] - 1, 1, 2 * half[i] + 3, s.c)
        const head = pct ? `${n} · ` : n, x0 = x - (tw(head + pct, 1) >> 1)
        text(b, head, x0, 55, 1, WHITE)
        if (pct) text(b, pct, x0 + tw(head, 1), 55, 1, s.c)
      })
    },
  },
  {
    id: 'hourly', label: 'Hora por hora', tier: 1,
    read: [['Barra verde · roja', 'Esa hora vendió igual o más que lo normal · menos.'], ['La rayita', 'Lo normal de esa hora; en las horas que faltan, lo que suele venir.'], ['La barra que titila', 'La hora en curso; su pastilla compara contra lo que ya debería llevar a este minuto.']],
    desc: 'Las ventas de hoy en cada hora del día, una barra por hora: verde si esa hora va igual o mejor que lo normal (el mismo día de la semana en el mes en curso y el anterior), roja si va por debajo, con una rayita blanca donde va lo normal. La hora en curso titila y crece con cada venta; las horas que faltan muestran sólo la rayita de lo normal, así se ve lo que viene. Arriba, la hora en curso con su pastilla, contra la parte de lo normal que ya debería llevar a ese minuto.',
    draw(b, t, data) {
      const today = data?.metrics?.week?.[6], curve = data?.metrics?.index?.curve, hNow = dateOf(data).getHours()
      if (!today) { strip(b, 'HORA POR HORA · VENTAS', null); text(b, 'CARGANDO', cx(b, 'CARGANDO', 1), 30, 1, C.gray); return }
      // lo normal de cada hora: la curva acumulada de lo normal, de 15 en 15 minutos, restada
      const norm = curve?.length >= 96 ? Array.from({ length: 24 }, (_, h) => curve[4 * h + 3] - (h ? curve[4 * h - 1] : 0)) : null
      strip(b, 'HORA POR HORA · VENTAS', null)
      // la hora en curso se compara contra la parte de lo normal que ya debería llevar (los minutos que pasaron)
      const cur = `${hNow}H  ${fmt(today[hNow])}`, d = norm ? delta(today[hNow], (norm[hNow] * (dateOf(data).getMinutes() + 1)) / 60) : null
      const pw = d ? tw(d.s, 1) + 6 : 0
      text(b, cur, b.w - 3 - pw - (d ? 5 : 0) - tw(cur, 1), 2, 1, WHITE); if (d) pill(b, b.w - 3 - pw, 0, d.s, 1, d)
      const top = 20, base = 54, H = base - top, max = Math.max(1, ...today, ...(norm || [])), grow = ease(t / 1.4)
      for (let h = 0; h < 24; h++) {
        const x = h * 16 + 2, n = today[h], hh = Math.round((H * n) / max * grow), nh = norm ? Math.round((H * norm[h]) / max) : -1
        if (h <= hNow && n) {
          const ok = !norm || n >= norm[h], blink = h === hNow && (t * 2 | 0) % 2
          rect(b, x, base - hh, 12, hh, h === hNow ? (blink ? WHITE : C.bLG) : ok ? mul(C.bG, 0.8) : [150, 50, 44])
          const s = fmt(n); text(b, s, x + 6 - (tw(s, 1) >> 1), base - Math.max(hh, nh) - 9, 1, h === hNow ? WHITE : ok ? C.bG : DOWN.fg)   // la cifra, sobre la barra
        }
        if (nh > 0) rect(b, x - 1, base - nh, 14, 1, h <= hNow ? WHITE : mul(C.bLav, 0.6))   // la rayita de lo normal
        if (h % 3 === 0) { const s = String(h); text(b, s, x + 6 - (tw(s, 1) >> 1), 57, 1, h === hNow ? WHITE : mul(C.bLav, 0.6)) }
      }
      for (let x = 0; x < b.w; x += 2) px(b, x, base, GRID)
    },
  },
  {
    id: 'latest-sales', label: 'Las últimas', tier: 1,
    desc: 'Las últimas diez ventas, como el tablero de salidas de un aeropuerto, en dos columnas (las cinco más nuevas a la izquierda): la hora, el comercio y la entidad. Cada venta nueva entra arriba a la izquierda encendida y empuja a las demás (con los dos minutos de retraso de El estanque). A la derecha de la cabecera, hace cuánto fue la última.',
    read: [['Amarillo · blanco · verde', 'La hora, el comercio y la entidad de cada venta.'], ['La fila encendida', 'La venta que acaba de entrar.']],
    draw(b, t, data) {
      const now = nowOf(data) - DELAY
      const sales = (data?.events || []).filter((e) => e.type === 'sale' && at(e) <= now).sort((x, z) => at(z) - at(x)).slice(0, 10)
      const mins = sales.length ? Math.floor((now - at(sales[0])) / 60e3) : null
      strip(b, 'LAS ULTIMAS VENTAS', mins == null ? null : mins < 1 ? 'RECIEN' : `HACE ${mins} MIN`)
      if (!sales.length) { text(b, 'TODAVIA SIN VENTAS', cx(b, 'TODAVIA SIN VENTAS', 1), 32, 1, C.gray); return }
      const tau = (now - at(sales[0])) / 1000, slide = Math.round((1 - ease(tau / 0.6)) * 10)   // la nueva empuja a las demás
      for (let y = 12; y < b.h - 1; y += 2) px(b, 192, y, GRID)
      sales.forEach((e, i) => {
        const col = i < 5 ? 0 : 1, x0 = col * 194, y = 13 + (i % 5) * 10 - (col === 0 ? slide : 0)
        if (y < 11 || y > 56) return
        const fresh = i === 0 && tau < 8, dim = 1 - (i % 5) * 0.08 - col * 0.15
        if (fresh) rect(b, 0, y - 1, 191, 9, [10, 44, 28])
        text(b, hhmm(at(e)), x0 + 2, y, 1, fresh ? C.bLG : mul(C.yellow, dim))
        text(b, fit(b, shortName(e.merchant, 20), 1, 92).replace(/\s+\.$/, '.'), x0 + 36, y, 1, fresh ? mix(C.bLG, WHITE, (Math.sin(t * 6) + 1) / 2) : mul(WHITE, dim))
        const l = fit(b, skyName(e.lender || ''), 1, 58).replace(/\s+\.$/, '.')
        text(b, l, x0 + 189 - tw(l, 1), y, 1, fresh ? C.bLG : mul(C.bG, dim))
      })
    },
  },
  {
    id: 'day-forecast', label: 'El pronóstico', tier: 1,
    read: [['El número grande', 'A cuánto cierra el día si sigue a este ritmo.'], ['Verde · rayado', 'Lo ya vendido · lo que falta según el pronóstico.'], ['La raya blanca', 'Dónde cierra un día normal.'], ['RACHA', 'Cuántos días seguidos cerraron por encima de lo normal de su día de la semana.']],
    desc: 'A cuánto va a cerrar el día si sigue al ritmo que lleva: las ventas de hoy, multiplicadas por lo que un día normal (el mismo día de la semana en el mes en curso y el anterior) todavía vende de esta hora al cierre. La barra muestra lo que ya se vendió (verde), lo que falta según el pronóstico (rayado, corriendo) y una raya blanca donde cierra un día normal. El número se mueve con cada venta. Antes de que lo normal llegue a 3 ventas, todavía es temprano para pronosticar.',
    draw(b, t, data) {
      const v = data?.metrics?.values || {}, curve = data?.metrics?.index?.curve
      strip(b, 'EL PRONOSTICO · CIERRE DE HOY', null)
      const today = v.sales_today || 0, normNow = v.sales_normal || 0, normEnd = curve?.length ? curve[curve.length - 1] : 0
      if (!normEnd || normNow < 3) { const s = 'TODAVIA ES TEMPRANO PARA PRONOSTICAR'; text(b, s, cx(b, s, 1), 30, 1, C.gray); return }
      const proj = Math.max(today, Math.round((today / normNow) * normEnd)), d = delta(proj, normEnd)
      // el número grande, que cuenta al entrar, y su pastilla contra un día normal
      const big = `${fmt(proj * ease(t / 1.4))}`, bx = 4
      text(b, big, bx, 14, 3, C.bLG)
      const lx = bx + tw(fmt(proj), 3) + 8
      text(b, 'VENTAS AL CIERRE', lx, 15, 1, WHITE)
      text(b, 'SI SIGUE A ESTE RITMO', lx, 25, 1, C.bLav)
      pill(b, lx + tw('VENTAS AL CIERRE', 1) + 8, 13, d.s, 1, d)
      const r1 = `LLEVA ${fmt(today)}`, r2 = `FALTAN ${fmt(proj - today)}`
      text(b, r1, b.w - 3 - tw(r1, 1), 15, 1, C.bG); text(b, r2, b.w - 3 - tw(r2, 1), 25, 1, C.bLav)
      // la barra: lo vendido, lo que falta según el pronóstico y la raya de un día normal
      const x0 = 4, W = b.w - 8, y = 40, h = 10, max = Math.max(proj, normEnd) * 1.06, X = (n) => x0 + Math.round((W * n) / max)
      rect(b, x0, y, W, h, [14, 12, 30])
      rect(b, x0, y, X(today) - x0, h, mul(C.bG, 0.85))
      for (let x = X(today); x < X(proj); x++) for (let yy = 0; yy < h; yy++) if (((x - yy - Math.floor(t * 12)) % 6 + 6) % 6 < 2) px(b, x, y + yy, mul(C.bLG, 0.55))
      const blink = (t * 2 | 0) % 2
      rect(b, X(today) - 1, y - 1, 2, h + 2, blink ? WHITE : C.bLG)            // dónde va hoy
      rect(b, X(normEnd), y - 3, 1, h + 6, WHITE)                              // dónde cierra un día normal
      const nl = `NORMAL ${fmt(normEnd)}`, nx = Math.min(b.w - 3 - tw(nl, 1), Math.max(3, X(normEnd) - (tw(nl, 1) >> 1)))
      text(b, nl, nx, 55, 1, C.bLav)
      // la racha: cuántos días seguidos (hasta ayer) cerraron sobre lo normal; hoy suma si ya pasó la raya
      const streak = (v.streak_days || 0) + (today > normEnd ? 1 : 0)
      if (streak >= 2) { const s = `RACHA ${streak} DIAS SOBRE LO NORMAL`; if (4 + tw(s, 1) < nx - 6) text(b, s, 4, 55, 1, C.yellow) }
    },
  },
  {
    id: 'storefronts', label: 'Las vitrinas', tier: 1,
    read: [['Cada recuadro', 'Un comercio, en su panel físico: sus ventas de hoy.'], ['La pastilla', 'Su tendencia: los últimos 7 días contra sus 4 semanas anteriores (un solo día sube y baja por azar).'], ['Los puntos de abajo', 'Las solicitudes que le entraron en la última media hora.'], ['El marco se enciende · todo en verde', 'Le entró una solicitud · vendió.']],
    desc: 'Los doce comercios que más venden hoy, uno por cada panel físico del tablero (6 × 2), como vitrinas: el nombre, sus ventas de hoy y la pastilla contra lo normal de ese comercio a esta hora. Abajo, un punto por cada solicitud que le entró en la última media hora. Cuando le entra una solicitud, el marco de su vitrina se enciende; cuando vende, toda la vitrina se prende en verde (con los dos minutos de retraso de El estanque). Sin cabecera: cada vitrina ocupa su panel entero.',
    draw: (b, t, data) => tileGrid(b, t, data, 'merchant'),
  },
  {
    id: 'counters', label: 'Las ventanillas', tier: 1,
    read: [['Cada recuadro', 'Una entidad, en su panel físico: sus ventas de hoy.'], ['La pastilla', 'Su tendencia: los últimos 7 días contra sus 4 semanas anteriores (un solo día sube y baja por azar).'], ['Los puntos de abajo', 'Las solicitudes que la eligieron en la última media hora.'], ['Todo en verde', 'Acaba de vender.']],
    desc: 'Las doce entidades que más venden hoy, una por cada panel físico del tablero (6 × 2), como las ventanillas de un banco: el nombre, sus ventas de hoy y la pastilla contra lo normal de esa entidad a esta hora. Abajo, un punto por cada solicitud que la eligió en la última media hora. Cuando vende, la ventanilla se prende en verde (con los dos minutos de retraso de El estanque). Es Las vitrinas, del lado de las entidades.',
    draw: (b, t, data) => tileGrid(b, t, data, 'lender'),
  },
  {
    id: 'mosaic', label: 'El mosaico', tier: 1,
    desc: 'Todas las solicitudes de hoy, una por punto, en el orden en que entraron: gris la que entró y no siguió, azul la que eligió entidad, dorada la que se vendió. El mosaico crece con cada solicitud y los puntos cambian de color cuando avanzan; los últimos laten. A la izquierda, las tres cifras del día con su pastilla contra lo normal. Sale de la memoria, así que funciona en la línea de tiempo.',
    read: [['Cada punto', 'Una solicitud de hoy, en el orden en que entró.'], ['Gris · azul · dorado', 'Entró · eligió entidad · se vendió.'], ['VENTAS', 'Todas las de hoy: también las de solicitudes de días anteriores, que no tienen punto.']],
    draw(b, t, data) {
      const ms = data?.metrics?.mosaic || '', v = data?.metrics?.values || {}, n = ms.length
      const base = vsNormal(data), GOLD = C.yellow, PICK = [90, 150, 255], IN = [70, 68, 96]
      const refs = base.normal ? [v.requests_normal, v.requests_lender_normal, v.sales_normal] : [v.requests_yesterday, v.requests_lender_yesterday, v.sales_yesterday]
      ;[[v.requests_today || 0, 'ENTRAN', WHITE], [v.requests_lender_today || 0, 'ENTIDAD', PICK], [v.sales_today || 0, 'VENTAS', GOLD]].forEach(([val, l, c], i) => {
        const y = 2 + i * 21, s = fmt(val), lx = 2 + tw(s, 2) + 5
        text(b, s, 2, y, 2, c); text(b, l, lx, y, 1, mul(c, 0.7))
        if (refs[i] >= 1) { const d = delta(val, refs[i]); pill(b, lx, y + 8, d.s, 1, d) }
      })
      if (!n) return
      // el punto más grande con el que entran todas (de 2 a 6 px)
      const X0 = 92, W = b.w - X0, H = b.h - 2
      let cell = 7
      while (cell > 3 && Math.ceil(n / Math.floor(W / cell)) * cell > H) cell--
      const dot = cell - 1, cols = Math.floor(W / cell), shown = Math.min(n, Math.round(n * ease(t / 1.6)))
      for (let i = 0; i < shown; i++) {
        const x0 = X0 + (i % cols) * cell, y0 = 1 + Math.floor(i / cols) * cell
        if (y0 + dot > b.h) break
        const c = ms[i]
        let col = c === 's' ? mix(GOLD, WHITE, (Math.sin(t * 4 + i) + 1) / 5) : c === 'l' ? PICK : IN
        if (i >= n - 6) col = mix(col, WHITE, (Math.sin(t * 3 + i) + 1) / 2.5)   // las últimas que entraron, latiendo
        rect(b, x0, y0, dot, dot, col)
      }
    },
  },
  {
    id: 'comeback', label: 'Volvió', tier: 1,
    desc: 'Una entidad o un comercio que vuelve a vender después de 7 días o más sin ventas: su nombre en grande, hace cuántos días no vendía y a qué hora volvió. Suelto, muestra el último de hoy. En la TV sale como propaganda cuando pasa.',
    read: [['El nombre', 'Quién volvió a vender hoy.'], ['Abajo', 'Hace cuántos días no vendía.']],
    draw(b, t, data) {
      const e = [...(data?.promos || [])].reverse().find((x) => x.panel === 'comeback')
      if (!e) { strip(b, 'VOLVIO', null); const s = 'HOY TODAVIA NO VOLVIO NADIE'; text(b, s, cx(b, s, 1), 32, 1, C.gray); return }
      milestoneCard(b, t, { accent: C.teal, icon: 'hand', kicker: `VOLVIO A VENDER · HOY A LAS ${hhmm(at(e))}`, name: fitName(b, e.name).name, foot: `NO VENDIA HACE ${e.count} DIAS` })
    },
  },
  {
    id: 'amounts', label: 'Los montos', tier: 1,
    desc: 'Cuánto pide la gente hoy: las solicitudes del día por rango del monto pedido, una columna por rango (y por panel físico). El porcentaje es la parte de las solicitudes de hoy que cae en ese rango; la rayita blanca, la parte que suele caer ahí (los demás días del último mes). Lo dorado, adentro de cada barra, son las que ya se vendieron. Sale de la memoria, así que funciona en la línea de tiempo.',
    read: [['Cada columna', 'Un rango del monto pedido, en pesos.'], ['El porcentaje', 'Qué parte de las solicitudes de los últimos 7 días pide ese rango.'], ['La rayita blanca', 'La parte que suele pedir ese rango (las semanas anteriores).'], ['Lo dorado', 'Las de ese rango que ya se vendieron.']],
    draw(b, t, data) {
      const s = data?.metrics?.amounts
      spreadCols(b, t, s, { title: 'LOS MONTOS · ULTIMOS 7 DIAS', right: s ? `${fmt(s.total)} SOLICITUDES` : null, color: [90, 150, 255], inner: C.yellow })
    },
  },
  {
    id: 'speed', label: 'La velocidad', tier: 1,
    desc: 'Cuánto tarda una venta desde que entra la solicitud: las ventas de hoy por tramo de tiempo, una columna por tramo. El porcentaje es la parte de las ventas de hoy que tardó eso; la rayita blanca, lo que suele tardar (los demás días del último mes). Arriba, la mediana de hoy y la usual. Sale de la memoria, así que funciona en la línea de tiempo.',
    read: [['Cada columna', 'Cuánto pasó entre que entró la solicitud y se vendió.'], ['El porcentaje', 'Qué parte de las ventas de los últimos 7 días tardó eso.'], ['La rayita blanca', 'La parte que suele tardar eso (las semanas anteriores).'], ['MED', 'La mediana: la mitad de las ventas tardó menos que eso; al lado, la usual.']],
    draw(b, t, data) {
      const s = data?.metrics?.speed
      const mins = (m) => (m >= 90 ? `${(m / 60).toFixed(1).replace('.', ',')} H` : `${Math.round(m)} MIN`)
      spreadCols(b, t, s, { title: 'A LA VENTA · 7 DIAS', right: s?.total ? `MED ${mins(s.median)} · USUAL ${mins(s.medianUsual)}` : null, color: C.bG })
    },
  },
  {
    id: 'industries', label: 'Las industrias', tier: 1, live: true,
    desc: 'Qué tipo de comercio vende: las seis industrias con más ventas en los últimos 7 días cerrados, una por columna (y por panel físico): el nombre, sus ventas de la semana, la pastilla contra el promedio de las 3 semanas anteriores y una barra con su peso frente a la primera. La industria es la que tiene puesta cada comercio en la base. Mira semanas enteras, así que no viaja con la línea de tiempo.',
    read: [['Cada columna', 'Una industria: las ventas de sus comercios en los últimos 7 días.'], ['La pastilla', 'Contra el promedio de las 3 semanas anteriores.'], ['La barra de abajo', 'Su peso frente a la industria que más vende.']],
    draw(b, t, data) {
      const rows = (data?.metrics?.industries || []).slice(0, 6)
      strip(b, 'LAS INDUSTRIAS · VENTAS DE 7 DIAS', rows.length ? `${fmt(rows.reduce((n, r) => n + r.week, 0))} VENTAS` : null)
      if (!rows.length) { const m = 'TODAVIA SIN DATOS'; text(b, m, cx(b, m, 1), 32, 1, C.gray); return }
      const max = Math.max(1, ...rows.map((r) => r.week)), grow = ease(t / 1.4)
      rows.forEach((r, i) => {
        const x0 = i * 64, mid = x0 + 32, name = fit(b, industryName(r.name), 1, 60).replace(/\s+\.$/, '.'), n = fmt(r.week * grow)
        if (i) for (let y = 13; y < 62; y += 3) px(b, x0, y, GRID)
        text(b, name, mid - (tw(name, 1) >> 1), 14, 1, i === 0 ? WHITE : C.bLav)
        text(b, n, mid - (tw(fmt(r.week), 2) >> 1), 25, 2, i === 0 ? C.bLG : C.bG)
        if (r.weekBase >= 7) { const d = delta(r.week, r.weekBase), pw = tw(d.s, 1) + 6; pill(b, mid - (pw >> 1), 42, d.s, 1, d) }
        rect(b, x0 + 6, 56, 52, 4, [14, 12, 30]); rect(b, x0 + 6, 56, Math.max(1, Math.round((52 * r.week) / max * grow)), 4, i === 0 ? C.bLG : mul(C.bG, 0.7))
      })
    },
  },
  {
    id: 'industry-conversion', label: 'La conversión', tier: 1, live: true,
    desc: 'De cada 100 solicitudes, cuántas terminan en venta, por tipo de comercio: las seis industrias con más solicitudes en los últimos 7 días cerrados. Se mide sobre las solicitudes que entraron en esos días (cuántas ya se vendieron), y la rayita blanca es la conversión de las 3 semanas anteriores. Las de ayer todavía pueden venderse, así que la semana sale apenas baja. No viaja con la línea de tiempo.',
    read: [['Cada columna', 'Una industria: de las solicitudes que le entraron en 7 días, qué parte ya se vendió.'], ['La rayita blanca', 'Su conversión de las 3 semanas anteriores.'], ['La más alta, encendida', 'La industria que mejor convierte de las seis.']],
    draw(b, t, data) {
      const rows = [...(data?.metrics?.industries || [])].filter((r) => r.requests >= 80).sort((a, z) => z.requests - a.requests).slice(0, 6)
      // el mismo dibujo de Los montos: la «parte» de cada columna es su conversión
      const s = rows.length ? { total: 1, buckets: rows.map((r) => ({ label: fit(b, industryName(r.name), 1, 62).replace(/\s+\.$/, '.'), today: r.sold / Math.max(1, r.requests), usual: r.convUsual })) } : null
      spreadCols(b, t, s, { title: 'LA CONVERSION · SOLICITUDES QUE SE VENDEN', right: '7 DIAS', color: C.teal })
    },
  },
  {
    id: 'lender-mix', label: 'Quién presta', tier: 1, live: true,
    desc: 'De las ventas de los últimos 7 días cerrados, qué parte la prestó una entidad de terceros, cuál salió por CreditopX (la línea propia del comercio, con la política de Creditop) y cuál por originación delegada. Una barra partida en esas partes, con el porcentaje de cada una y su diferencia en puntos contra las 3 semanas anteriores. No viaja con la línea de tiempo.',
    read: [['La barra', 'Las ventas de 7 días, partidas por quién prestó.'], ['CreditopX', 'La línea propia del comercio: Creditop pone la política y el comercio el capital.'], ['La pastilla en puntos', 'Cuánto cambió esa parte contra las 3 semanas anteriores.']],
    draw(b, t, data) {
      const rows = data?.metrics?.lenderMix || []
      const color = { Entidades: [90, 150, 255], CreditopX: C.bG, Delegada: C.yellow }
      shareBar(b, t, rows.map((r) => ({ label: r.name.toUpperCase(), week: r.week, base: r.base, c: color[r.name] || C.bLav })), { title: 'QUIEN PRESTA · VENTAS DE 7 DIAS' })
    },
  },
  {
    id: 'concentration', label: 'La concentración', tier: 1, live: true,
    desc: 'Cuánto pesan los comercios más grandes: de las ventas de los últimos 7 días cerrados, la parte de cada uno de los cinco que más venden y la del resto. A la derecha de la cabecera, lo que suman los cinco primeros y cuánto cambió en puntos contra las 3 semanas anteriores. Menos concentración es menos riesgo: no depender de dos o tres comercios. No viaja con la línea de tiempo.',
    read: [['La barra', 'Las ventas de 7 días, partidas entre los cinco comercios que más venden y el resto.'], ['TOP 5', 'La parte que suman los cinco primeros; al lado, su cambio en puntos contra las 3 semanas anteriores.']],
    draw(b, t, data) {
      const c = data?.metrics?.concentration, top = c?.top || []
      const sum = top.reduce((n, r) => n + r.week, 0), pal = [C.bLG, C.bG, C.teal, [90, 150, 255], [150, 150, 255]]
      const rows = top.map((r, i) => ({ label: shortName(r.name, 14), week: r.week, c: pal[i] }))
      if (c?.total > sum) rows.push({ label: 'EL RESTO', week: c.total - sum, c: [70, 68, 96] })
      const share = c?.total ? sum / c.total : 0, d = c?.usualTop5 ? deltaPts(share, c.usualTop5) : null
      shareBar(b, t, rows, { title: 'LA CONCENTRACION · 7 DIAS', right: c?.total ? `TOP 5  ${Math.round(100 * share)}%` : null, rightPill: d })
    },
  },
  {
    id: 'race-today', label: 'La carrera de hoy', tier: 1,
    desc: 'Las cinco entidades que más venden hoy, cada una en su carril: el corredor avanza con cada venta y el que va adelante lleva corona. Cada 15 segundos cambia a los cinco comercios. La meta es el que va primero, así que cuando alguien lo pasa se ve el adelantamiento.',
    draw(b, t, data) {
      const lenders = (data?.metrics?.tickers || []).filter((x) => x.kind === 'lender')
      const merchants = (data?.metrics?.tickers || []).filter((x) => x.kind === 'merchant')
      const turn = Math.floor(t / 15) % 2, list = (turn ? merchants : lenders).filter((x) => x.today > 0).sort((a, z) => z.today - a.today).slice(0, 5)
      const total = (turn ? merchants : lenders).reduce((a, x) => a + x.today, 0)
      strip(b, `LA CARRERA DE HOY · ${turn ? 'COMERCIOS' : 'ENTIDADES'}`, `${fmt(total)} VENTAS`)
      if (!list.length) { text(b, 'TODAVIA NADIE VENDE HOY', cx(b, 'TODAVIA NADIE VENDE HOY', 1), 32, 1, C.gray); return }
      const lead = list[0].today, nameW = 96, x0 = nameW + 4, x1 = b.w - 30, local = t % 15
      list.forEach((r, i) => {
        const y = 13 + i * 10
        text(b, fit(b, shortName(r.name, 16), 1, nameW - 2), 2, y + 1, 1, i === 0 ? WHITE : C.bLav)
        for (let x = x0; x < x1; x += 4) px(b, x, y + 8, [30, 28, 60])          // el carril
        px(b, x1, y, C.bLav); px(b, x1, y + 4, C.bLav); px(b, x1, y + 8, C.bLav) // la línea de llegada
        const pos = x0 + Math.round((x1 - x0 - 8) * (r.today / lead) * ease(local / 1.6))
        const legs = (t * 8 + i) | 0, c = i === 0 ? C.yellow : C.bG
        // el corredor: cabeza, cuerpo y piernas que se mueven
        rect(b, pos + 2, y, 3, 3, c); rect(b, pos + 1, y + 3, 5, 2, c)
        if (legs % 2) { px(b, pos + 1, y + 6, c); px(b, pos + 5, y + 7, c) } else { px(b, pos + 2, y + 7, c); px(b, pos + 4, y + 6, c) }
        if (i === 0) { px(b, pos + 2, y - 1, C.yellow); px(b, pos + 4, y - 1, C.yellow) } // la corona
        const n = fmt(r.today)
        text(b, n, Math.min(b.w - 2 - tw(n, 1), pos + 10), y + 1, 1, i === 0 ? C.yellow : WHITE)
      })
    },
  },
  {
    id: 'index', label: 'Índice CreditOp', tier: 1,
    desc: 'Un solo número: 100 es lo normal a esta hora: lo que suele llevar el mismo día de la semana en el mes en curso y el anterior (los viernes, si hoy es viernes). Un velocímetro de rojo a verde con su aguja, el valor con su pastilla, y a la derecha su curva en el día, verde arriba de 100 y roja abajo.',
    draw(b, t, data) {
      const ix = data?.metrics?.index
      const DAYS = ['DOMINGOS', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADOS']
      const n = ix?.days?.length || 0
      strip(b, 'INDICE DEL DIA', n ? `100 = ULT. ${n} ${DAYS[dateOf(data).getDay()]} A ESTA HORA` : '100 = LO NORMAL')
      if (!ix) { const msg = 'CARGANDO'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      if (ix.value < 0) { const msg = 'TODAVIA SIN BASE'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      const dec = (x) => x.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      gauge(b, 34, 52, 27, ix.value, t)
      const up = ix.value >= 100, d = { s: `${up ? '▲' : '▼'}${dec(Math.abs(ix.value - 100))}`, ...(up ? UP : DOWN) }
      text(b, dec(ix.value * ease(t / 1.2)), 72, 16, 3, WHITE)
      pill(b, 72, 41, d.s, 1, d)
      text(b, `HOY ${fmt(ix.today)} · NORMAL ${dec(ix.base)}`, 72, 55, 1, mul(C.bLav, ease((t - 1) / 0.5)))
      // la curva del día, verde arriba de 100 y roja abajo, con la raya de 100
      const S = (ix.series || []).map((v, i) => [i, v]).filter(([i, v]) => i >= 24 && v >= 0)
      const X0 = 196, X1 = b.w - 4, top = 14, bottom = 54
      rect(b, X0 - 4, 12, 1, 50, GRID)
      const lo = Math.min(60, ...S.map(([, v]) => v)), hi = Math.max(140, ...S.map(([, v]) => v))
      const yOf = (v) => bottom - Math.round(((bottom - top) * (v - lo)) / (hi - lo)), xOf = (i) => X0 + Math.round(((X1 - X0) * (i - 24)) / (96 - 24))
      const y100 = yOf(100)
      const shown = Math.max(0, Math.round(S.length * ease(t / 1.6)))
      for (let k = 1; k < shown; k++) {
        const [i0, v0] = S[k - 1], [i1, v1] = S[k], x0 = xOf(i0), x1 = xOf(i1)
        for (let x = x0; x <= x1; x++) {
          const y = Math.round(yOf(v0) + ((yOf(v1) - yOf(v0)) * (x - x0)) / (x1 - x0 || 1)), above = y <= y100
          for (let yy = Math.min(y, y100); yy <= Math.max(y, y100); yy++) px(b, x, yy, above ? [10, 60, 36] : [70, 16, 14])
          px(b, x, y, above ? C.bLG : DOWN.fg)
        }
      }
      for (let x = X0; x <= X1; x += 3) px(b, x, y100, C.bLav)
      text(b, '100', X1 - tw('100', 1), y100 - 8, 1, mul(C.bLav, 0.7))
      if (shown && shown === S.length) { const [i, v] = S[S.length - 1]; rect(b, xOf(i) - 1, yOf(v) - 1, 3, 3, (t * 2 | 0) % 2 ? WHITE : (up ? C.bLG : DOWN.fg)) }
      for (const h of [6, 12, 18]) text(b, String(h), xOf(h * 4) - (tw(String(h), 1) >> 1), 57, 1, mul(C.bLav, 0.5))
    },
  },
  {
    id: 'milestones', label: 'Tope de ventas', tier: 1,
    desc: 'El último tope del total histórico de ventas que se alcanzó (100, 1.000, 10.000, 25.000…, y desde 100.000 cada 25.000), con el día, y en vivo cuántas ventas faltan para el siguiente.',
    draw(b, t, data) {
      const hs = (data?.milestones || []).filter((e) => e.type === 'milestone')
      if (!data?.milestones) return pfLoading(b, data)
      const e = hs[0]
      if (!e) { head(b, 'TOPES DE VENTAS', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      milestoneCheer(b, t, data, e)
      const total = data?.board?.totalSales
      if (data?.live !== false && total && t > 3) {
        const next = e.count < 100000 ? [100, 500, 1000, 5000, 10000, 25000, 50000, 75000, 100000].find((n) => n > e.count) : e.count + 25000
        rect(b, 0, 46, b.w, 18, [0, 0, 0])
        const s = `FALTAN ${fmt(next - total)} PARA ${fmt(next)}`
        text(b, s, cx(b, s, 1), 52, 1, mul(C.bLav, ease((t - 3) / 0.5)))
      }
    },
  },
  {
    id: 'merchant-milestones', label: 'Tope de un comercio', tier: 1,
    desc: 'El último comercio que llegó a un tope de ventas en su historia (100, 500, 1.000, 2.500, 5.000, 10.000 y después cada 5.000), con el día.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'merchant_milestone')
      if (!e) { head(b, 'TOPES DE CADA COMERCIO', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      merchantCheer(b, t, data, e)
    },
  },
  {
    id: 'lender-milestones', label: 'Tope de una entidad', tier: 1,
    desc: 'La última entidad que llegó a un tope de ventas en su historia (100, 500, 1.000, 2.500, 5.000, 10.000 y después cada 5.000), en el momento de la venta que lo alcanzó. Llegan 3 o 4 por mes. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'lender_milestone')
      if (e) return lenderCheer(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'merchant-month-record', label: 'Récord de un comercio', tier: 1,
    desc: 'Cuando un comercio vende en el mes más que en cualquier mes anterior suyo (si su mejor mes ya pasaba las 50 ventas), en el momento de la venta que lo rompió, con el récord que superó. Salen entre 2 y 5 por mes. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'merchant_month_record')
      if (e) return merchantRecordCard(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'alliance', label: 'Nueva alianza', tier: 1,
    desc: 'La primera venta de una entidad en un comercio, cuando ni el comercio ni la entidad son nuevos (esas tienen su propio momento). Hay 249 desde el origen, unas cada 4 días. Suelto, muestra la última.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'alliance')
      if (e) return allianceCard(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'sales-month-milestones', label: 'Topes de ventas del mes', tier: 1,
    desc: 'Cuando las ventas del mes llegan a 500 y después a cada 1.000, en el momento de la venta que lo alcanzó, con el mes. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'sales_month_milestone')
      if (e) return salesMonthCheer(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'amount-month-milestones', label: 'Topes de monto vendido del mes', tier: 1,
    desc: 'Cuando lo vendido en el mes llega a $5.000 M, $10.000 M, $15.000 M…, en el momento de la venta que lo pasó, con el mes. Se venden unos $13.000 M por mes.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'amount_month_milestone')
      if (e) return amountMonthCheer(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'first-city', label: 'Primera venta en una ciudad', tier: 1,
    desc: 'La primera venta hecha en una sucursal de una ciudad donde nunca se había vendido (la ciudad de la sucursal), con el comercio que la hizo. Hay 104 ciudades con ventas; llegan casi cada mes. Suelto, muestra la última.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'first_city')
      if (e) return cityFirst(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'collect-milestones', label: 'Topes de recaudo del mes', tier: 1,
    desc: 'Cuando el dinero recibido en cuotas CreditopX en el mes (sin la cuota inicial, como el panel «Recaudo del mes») llega a $500 M, $1.000 M, $1.500 M…, en el momento del pago que lo pasó, con el mes. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'collect_milestone')
      if (e) return collectCheer(b, t, data, e)
      pfLoading(b, data)
    },
  },
  {
    id: 'paid-milestones', label: 'Topes de créditos pagados', tier: 1,
    desc: 'Cuando los créditos CreditopX que pasaron a paz y salvo en el mes llegan a 50, 100, 200, 300 y después cada 100, en el momento del crédito que lo alcanzó, con el mes. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'paid_milestone')
      if (e) return paidCheer(b, t, data, e)
      head(b, 'TOPES DE CREDITOS PAGADOS', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav)
    },
  },
  {
    id: 'app-milestones', label: 'Tope de la app', tier: 1,
    desc: 'El último tope de compras hechas desde la app (100, 500, 1.000, 5.000, 10.000 y después cada 10.000), con el día; si todavía no llega ninguno, cuántas van y cuántas faltan para el primero.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'app_milestone')
      if (e) return appCheer(b, t, data, e)
      const total = data?.board?.totalApp || 0
      head(b, 'TOPES DE LA APP', C.hNeg, null, C.gray, t)
      const s = `${fmt(total)} COMPRAS EN LA APP`
      text(b, s, cx(b, s, 2), 22, 2, WHITE)
      const f = `FALTAN ${fmt(100 - total)} PARA LAS 100`
      if (total < 100) text(b, f, cx(b, f, 1), 46, 1, mul(C.bLav, ease((t - 0.8) / 0.5)))
    },
  },
  {
    id: 'daily-level', label: 'Nivel de ventas al día', tier: 1,
    desc: 'El último nivel nuevo de ventas diarias: cuando el promedio de los últimos 7 días pasó por primera vez 100, 150, 200, 300, 500… ventas al día, en el momento de la venta que lo hizo pasar, con el nivel anterior y cuándo fue.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'daily_level')
      if (!e) { head(b, 'NUEVO NIVEL DE VENTAS AL DIA', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      levelCheer(b, t, data, e)
    },
  },
  {
    id: 'day-record', label: 'Récord del día', tier: 1,
    desc: 'El último día que vendió más que cualquier día anterior desde el origen, en el momento exacto en que se rompió el récord (la venta que pasó la marca), con el récord que superó. Hoy se mira en la memoria: un récord se ve en cuanto pasa.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'record')
      if (!e) { head(b, 'RECORD DE VENTAS EN UN DIA', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      recordCheer(b, t, data, e)
    },
  },
  {
    id: 'biggest-sale', label: 'La venta del día', tier: 1,
    desc: 'La venta de mayor monto del día hasta ese momento: el monto, el comercio, la entidad y la hora. Sale de la memoria de Tempo, así que funciona con la línea de tiempo.',
    draw(b, t, data) {
      const e = data?.metrics?.extra, s = e?.biggest
      strip(b, 'LA VENTA MAS GRANDE DE HOY', s ? `A LAS ${hhmm(new Date(s.at).getTime())}` : null)
      if (!e) return pfLoading(b, data)
      if (!s) { const msg = 'SIN VENTAS TODAVIA'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      text(b, mill1(s.amount * ease(t / 1.2)), 3, 16, 3, C.bG)
      text(b, shortName(s.merchant, 30), 3, 44, 1, mul(WHITE, ease((t - 0.8) / 0.4)))
      text(b, `CON ${shortName(s.lender, 30)}`, 3, 54, 1, mul(C.bLav, ease((t - 1.1) / 0.4)))
    },
  },
  {
    id: 'avg-ticket', label: 'Ticket promedio', tier: 1,
    desc: 'El monto promedio de una venta hoy (el monto vendido entre cuántas ventas), con su variación contra ayer a esta misma hora, y el del mes. Sale de la memoria y de lo del mes.',
    draw(b, t, data) {
      const v = data?.metrics?.values
      strip(b, 'TICKET PROMEDIO · HOY', null)
      if (!v) return pfLoading(b, data)
      const avg = (amt, n) => (n ? amt / n : 0)
      const today = avg(v.sales_amount_today, v.sales_today), ago = avg(v.sales_amount_yesterday, v.sales_yesterday), month = avg(v.sales_amount_month, v.sales_month)
      if (!today) { const msg = 'SIN VENTAS TODAVIA'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      const d = delta(Math.round(today / 1e4), Math.round(ago / 1e4)), s = mill1(today * ease(t / 1.2))
      text(b, s, 3, 18, 3, C.bG)
      pill(b, 3 + tw(mill1(today), 3) + 10, 22, d.s, 1, d)
      text(b, `${fmt(v.sales_today)} VENTAS POR ${millions(v.sales_amount_today)}`, 3, 50, 1, mul(C.bLav, ease((t - 0.8) / 0.4)))
      const r1 = 'EL MES', r2 = mill1(month)
      text(b, r1, rx(b, r1, 1), 18, 1, mul(C.bLav, ease((t - 0.6) / 0.4)))
      text(b, r2, rx(b, r2, 2), 30, 2, mul(WHITE, ease((t - 0.6) / 0.4)))
      const r3 = `AYER A ESTA HORA ${mill1(ago)}`
      text(b, r3, rx(b, r3, 1), 50, 1, mul(C.bLav, ease((t - 1) / 0.4)))
    },
  },
  {
    id: 'top-cities', label: 'El mapa del día', tier: 1,
    desc: 'Las cinco ciudades que más venden hoy (la ciudad de la sucursal), cada una con su barra, sus ventas y la variación contra ayer a esta misma hora.',
    draw(b, t, data) {
      const rows = data?.metrics?.extra?.cities
      strip(b, 'VENTAS POR CIUDAD · HOY', 'TENDENCIA DE 7 DIAS')
      if (!rows) return pfLoading(b, data)
      if (!rows.length) { const msg = 'SIN VENTAS TODAVIA'; text(b, msg, cx(b, msg, 2), 30, 2, C.bLav); return }
      const top = Math.max(1, ...rows.map((r) => r.today)), bar = 150, barW = 150
      rows.forEach((r, i) => {
        const y = 13 + i * 10, a = ease((t - i * 0.1) / 0.35)
        if (a <= 0) return
        if (i % 2 === 0) rect(b, 0, y - 1, b.w, 10, [10, 9, 24])
        text(b, String(i + 1), 3, y + 1, 1, mul(i === 0 ? C.yellow : C.bLav, a))
        text(b, fit(b, shortName(r.name, 24), 1, bar - 20), 13, y + 1, 1, mul(WHITE, a))
        rect(b, bar, y + 2, barW, 5, GRID)
        rect(b, bar, y + 2, Math.max(1, Math.round((barW * r.today * ease((t - i * 0.1) / 1)) / top)), 5, i === 0 ? C.bLG : C.bG)
        const n = fmt(r.today), d = r.weekBase >= 7 ? delta(r.week, r.weekBase) : { s: '-', ...FLAT }   // 7 días contra las 3 semanas anteriores
        text(b, n, 318 - tw(n, 1), y + 1, 1, mul(WHITE, a))
        pill(b, 324, y, d.s, 1, { bg: mul(d.bg, a), fg: mul(d.fg, a) })
      })
    },
  },
  {
    id: 'active-today', label: 'En la cancha', tier: 1,
    desc: 'Cuántas entidades y cuántos comercios hicieron al menos una venta hoy, contra ayer a esta misma hora.',
    draw(b, t, data) {
      const a = data?.metrics?.extra?.active
      strip(b, 'QUIEN VENDE HOY', 'VS AYER A ESTA HORA')
      if (!a) return pfLoading(b, data)
      const cols = [['ENTIDADES', a.lenders, a.lendersYesterday, 3], ['COMERCIOS', a.merchants, a.merchantsYesterday, 196]]
      cols.forEach(([label, n, y, x], i) => {
        const f = ease((t - i * 0.2) / 0.5)
        text(b, label, x, 16, 1, mul(C.bLav, f))
        text(b, String(Math.round(n * ease((t - i * 0.2) / 1))), x, 28, 3, mul(WHITE, f))
        const d = delta(n, y)
        pill(b, x + tw(String(n), 3) + 10, 32, d.s, 1, { bg: mul(d.bg, f), fg: mul(d.fg, f) })
        text(b, `AYER ${y}`, x, 54, 1, mul(C.bLav, f * 0.7))
      })
      rect(b, 190, 14, 1, 46, GRID)
    },
  },
  {
    id: 'month-days', label: 'El mes día por día', tier: 1,
    desc: 'Las ventas de cada día del mes, en barras: el día de hoy (hasta ese momento) en blanco y el mejor día del mes en verde, con su cifra. Los días 1, 8, 15, 22 y 29 llevan su número abajo.',
    draw(b, t, data) {
      const D = data?.metrics?.extra?.monthDays
      const now = dateOf(data)
      strip(b, `VENTAS DEL MES · ${MONTHS[now.getMonth()]}`, D ? `${fmt(D.reduce((x, y) => x + y, 0))} VENTAS` : null)
      if (!D) return pfLoading(b, data)
      const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), step = Math.floor((b.w - 6) / days), bw = step - 2
      const past = D.slice(0, -1), max = Math.max(1, ...D), best = past.length ? past.indexOf(Math.max(...past)) : -1
      const top = 22, bottom = 54, H = bottom - top // arriba queda lugar para la cifra del mejor día
      for (let i = 0; i < days; i++) {
        const x = 3 + i * step
        if (i >= D.length) { rect(b, x, bottom, bw, 1, GRID); continue }
        const g = ease((t - i * 0.03) / 0.4), h = Math.max(1, Math.round((H * D[i] * g) / max))
        const col = i === D.length - 1 ? WHITE : i === best ? C.bLG : mix(C.bP3, C.bG, D[i] / max)
        rect(b, x, bottom - h + 1, bw, h, col)
        if ([0, 7, 14, 21, 28].includes(i)) text(b, String(i + 1), x + ((bw - tw(String(i + 1), 1)) >> 1), 57, 1, mul(C.bLav, 0.6))
      }
      if (best >= 0 && t > 1.2) {
        const s = fmt(D[best]), x = 3 + best * step + (bw >> 1) - (tw(s, 1) >> 1)
        text(b, s, Math.max(2, Math.min(b.w - 2 - tw(s, 1), x)), bottom - Math.round((H * D[best]) / max) - 8, 1, C.bLG)
      }
    },
  },
  {
    id: 'funnel', label: 'El estanque', tier: 1,
    read: [['Cada sapito', 'Algo que pasó de verdad hace dos minutos: una solicitud, una preaprobación de CreditopX o una venta.'], ['Salta · se cae', 'Siguió a la hoja siguiente · no siguió.'], ['Las cuatro cifras', 'Lo del día en cada hoja; PREAPROB. cuenta sólo CreditopX.']],
    desc: 'Cada sapito es algo que pasó de verdad, dos minutos después (como un stream con buffer), en cuatro hojas. Una solicitud que entra corre hasta «Entran» y, si ya eligió entidad, salta derecho a «Entidad»; si no, se cae. Una preaprobación de CreditopX (la primera vez que a una persona le sale un perfil hoy) aparece en «Entran» y salta a «Preaprob.». Una venta aparece en «Entidad» y salta a «Venta». La hoja de las preaprobadas cuenta las personas preaprobadas hoy, también contra lo normal. Las cifras son las del día, cada una con su variación contra lo normal para ese día de la semana a esta hora (el mismo día de la semana en el mes en curso y el anterior; en un día viejo de la línea de tiempo, contra ayer).',
    draw(b, t, data) {
      const m = data?.metrics?.values || {}, now = nowOf(data)
      // CUATRO HOJAS (Miguel, 2026-11-28: «el embudo de CreditopX puede encajar con el de los sapitos: se le agregan más
      // hojitas»): la de las preaprobadas va entre «Entran» y «Entidad». Las horas de cada preaprobación vienen de la
      // fuente de un minuto (board.preapprovedTimes) y sólo valen para el día que trae (en otro día de la línea de tiempo,
      // la hoja queda en cero).
      const S = [48, 144, 240, 336], ty = 34, rightX = 10, ry = 3, floor = 61, hop = 7
      const pt = data?.board?.preapprovedTimes, ptToday = pt && pt.day === `${dateOf(data).getFullYear()}-${String(dateOf(data).getMonth() + 1).padStart(2, '0')}-${String(dateOf(data).getDate()).padStart(2, '0')}`
      const preTimes = ptToday ? pt.times.filter((x) => x <= now) : []
      const L = ['ENTRAN', 'PREAPROB.', 'ENTIDAD', 'VENTA'], counts = [m.requests_today || 0, preTimes.length, m.requests_lender_today || 0, m.sales_today || 0]
      const glow = [0, 0, 0, 0], frogs = []
      // las preaprobaciones: aparecen en ENTRAN y saltan a PREAPROB., a la hora en que pasaron
      for (const at0 of preTimes) {
        const tau = (now - at0 - DELAY) / 1000
        if (tau < 0 || tau > 5) continue
        const jx = Math.round((hash(at0 / 1000) - 0.5) * 12), a0 = S[0] + jx, a1 = S[1] + jx
        if (tau < 0.8) frogs.push({ x: a0, y: ty, state: 'sit', pop: Math.min(1, tau / 0.3) })
        else if (tau < 1.25) { const f = (tau - 0.8) / 0.45; frogs.push({ x: a0 + (a1 - a0) * f, y: ty - hop * 4 * f * (1 - f), state: 'jump' }); if (f > 0.8) glow[1] = 1 }
        else frogs.push({ x: a1, y: ty, state: 'sit', pop: Math.max(0, Math.min(1, (5 - tau) / 0.8)) })
      }
      for (const e of data?.events || []) {
        if (e.type !== 'request.created' && e.type !== 'sale') continue
        const tau = (now - at(e) - DELAY) / 1000
        if (tau < 0 || tau > 14) continue
        const jx = Math.round((hash(e.seq) - 0.5) * 12)
        if (e.type === 'sale') {                                   // aparece en ENTIDAD, salta a VENTA y festeja
          const a1 = S[2] + jx
          if (tau < 1.2) frogs.push({ x: a1, y: ty, state: 'sit', pop: Math.min(1, tau / 0.3) })
          else if (tau < 1.65) { const f = (tau - 1.2) / 0.45; frogs.push({ x: a1 + (S[3] - a1) * f, y: ty - hop * 4 * f * (1 - f), state: 'jump' }); if (f > 0.8) glow[3] = 1 }
          else if (tau < 2.3) frogs.push({ x: S[3], y: ty, state: 'sale', f: tau - 1.65 })
          continue
        }
        const roll = (S[0] + jx - 4) / 90                          // entra corriendo hasta ENTRAN
        if (tau < roll) { frogs.push({ x: 4 + tau * 90, y: ty, state: 'jump' }); continue }
        let clock = roll + 4, x = S[0] + jx
        if (tau < clock) { if (tau - roll < 0.2) glow[0] = 1; frogs.push({ x, y: ty, state: 'sit' }); continue }
        if (e.lender) {                                            // eligió entidad: salta derecho a ENTIDAD, por encima de PREAPROB.
          const x2 = S[2] + jx
          if (tau < clock + 0.7) { const f = (tau - clock) / 0.7; frogs.push({ x: x + (x2 - x) * f, y: ty - hop * 1.8 * 4 * f * (1 - f), state: 'jump' }); continue }
          clock += 0.7; x = x2
          if (tau < clock + 4) { if (tau - clock < 0.2) glow[2] = 1; frogs.push({ x, y: ty, state: 'sit' }); continue }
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
        for (let dx = -rightX; dx <= rightX; dx++) {
          const h = Math.max(0, Math.round(ry * Math.sqrt(1 - (dx / rightX) ** 2)))
          for (let yy = ty - h; yy <= ty + h; yy++) {
            const slit = dx > 1 && yy < ty && yy === ty - Math.round((dx * ry) / rightX)
            if (!slit) px(b, x + dx, yy, yy === ty - h ? rim : fill)
          }
        }
        if (k === 3) { const fx = x - rightX + 2, fy = ty - 1; px(b, fx, fy - 1, C.pink); px(b, fx - 1, fy, C.pink); px(b, fx + 1, fy, C.pink); px(b, fx, fy, C.yellow) }
      })
      const FROG = { sit: ['.w...w.', 'ggggggg', 'gglllgg', '.ggggg.', 'gg...gg'], hop: ['.w...w.', 'ggggggg', 'gglllgg', '.ggggg.', 'g.....g'] }
      const FC = { g: [160, 235, 70], w: C.white, l: [235, 250, 180] }
      const frog = (x, feet, pose, flip, a = 1) => {
        const rows = flip ? [...FROG[pose]].reverse() : FROG[pose]
        const map = a < 1 ? { g: mul(FC.g, a), w: mul(FC.w, a), l: mul(FC.l, a) } : FC
        art(b, rows, Math.round(x) - 3, Math.round(feet) - rows.length + 1, 1, map)
      }
      for (const st of frogs) {
        if (st.state === 'pum') {
          const a = Math.max(0, 1 - st.p / 0.45)
          for (let j = 0; j < 7; j++) px(b, st.x + (j - 3) * 2 * st.p * 6, st.y - Math.abs(Math.sin(j * 1.7)) * 7 * st.p * (1 - st.p * 1.5), mul(j % 2 ? [255, 90, 60] : [160, 235, 70], a))
        } else if (st.state === 'fall') frog(st.x, st.y, 'hop', true)
        else if (st.state === 'sale') {
          const a = Math.max(0, 1 - st.f / 0.65), R = rightX + 1 + st.f * 8
          for (let q = 0; q < 6.283; q += 0.2) px(b, S[3] + Math.cos(q) * R, ty - 2 + Math.sin(q) * R * 0.6, mul(C.bG, a))
        } else frog(st.x, st.state === 'sit' ? ty - ry - 1 : st.y - ry - 1, st.state === 'jump' ? 'hop' : 'sit', false, st.pop ?? 1)
      }
      // cada cifra contra lo normal de ese día de la semana a esta hora (como El marcador); sin semanas en la memoria
      // (un día viejo de la línea de tiempo), contra ayer
      const base = vsNormal(data)
      const refs = base.normal ? [m.requests_normal, ptToday ? data?.board?.preapproved?.normal?.approved : null, m.requests_lender_normal, m.sales_normal] : [m.requests_yesterday, null, m.requests_lender_yesterday, m.sales_yesterday]
      S.forEach((x, k) => {
        const n = fmt(counts[k]), c = k === 3 ? C.bG : k === 1 ? C.teal : C.white
        text(b, n, x - (tw(n, 2) >> 1), 3, 2, c)
        const dl = refs[k] >= 1 ? delta(counts[k], refs[k]) : null
        const lbl = dl ? `${L[k]} ${dl.s}` : L[k], lx = x - (tw(lbl, 1) >> 1)
        text(b, L[k], lx, 45, 1, C.bLav)
        if (dl) text(b, dl.s, lx + tw(L[k], 1) + 6, 45, 1, dl.s[0] === '▲' || dl.s === 'NUEVO' ? C.bG : dl.s[0] === '▼' ? C.red : C.bLav)
      })
      if (base.label) text(b, base.label, rx(b, base.label, 1), 55, 1, mul(C.bLav, 0.6))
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
    id: 'today', label: 'El cierre del día', tier: 1,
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
    id: 'disbursed', external: 'necesita la meta del mes, que hoy se carga a mano: no está en la base', label: 'Desembolsos y meta', tier: 1, goal: true,
    desc: 'Los créditos desembolsados en el mes contra la meta de ventas del mes, que se carga a mano en Tempo.',
    draw(b, t, data) {
      const goal = data?.goal?.sales, title = `DESEMBOLSOS · ${MON(dateOf(data))}`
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
    id: 'idle', external: 'el clima viene de Open-Meteo, fuera de la base', label: 'Hora y clima', tier: 1, live: true,
    desc: 'Cuando no hay nada más que mostrar: la hora y el clima de Bogotá (Open-Meteo, cada 30 minutos).',
    draw(b, t, data) {
      const now = dateOf(data), w = data?.board?.weather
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
    id: 'brand', label: 'Cortina', tier: 1, live: true, desc: 'El eslogan de la marca, entre un mensaje y otro. No pide datos.',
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
    id: 'ranking', label: 'Ranking de entidades', tier: 2, desc: 'Las entidades con más ventas en lo que va del año. Se lee cada 10 minutos; en la línea de tiempo, hasta ese momento.',
    draw: (b, t, data) => topYear(b, t, `TOP ENTIDADES · ${data?.board?.year || ''}`, data?.board?.topLenders, data),
  },
  {
    id: 'top-merchants', label: 'Ranking de comercios', tier: 2, desc: 'Los comercios con más ventas en lo que va del año. Se lee cada 10 minutos; en la línea de tiempo, hasta ese momento.',
    draw: (b, t, data) => topYear(b, t, `TOP COMERCIOS · ${data?.board?.year || ''}`, data?.board?.topMerchants, data),
  },
  {
    id: 'month-sales-record', label: 'Récord del mes en ventas', tier: 2,
    desc: 'El mes con más ventas de la historia, en el momento exacto en que el mes pasó al mejor mes anterior (la venta que lo superó), con el récord que superó. El último fue noviembre de 2025 (11.377). Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'month_sales_record')
      if (e) return monthRecordCheer(b, t, data, e, 'VENTAS')
      pfLoading(b, data)
    },
  },
  {
    id: 'record', label: 'Récord del mes en solicitudes', tier: 2,
    desc: 'El mes con más solicitudes de la historia, en el momento exacto en que el mes pasó al mejor mes anterior (la solicitud que lo superó), con el récord que superó. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'month_record')
      if (e) return monthRecordCheer(b, t, data, e)
      pfLoading(b, data)
    },
  },

  {
    id: 'team', label: 'Topes de solicitudes del mes', tier: 2,
    desc: 'Buen trabajo, equipo: las solicitudes del mes pasaron una cifra redonda (de 1.000 en 1.000 hasta 10.000, después de 5.000 en 5.000), en el momento de la solicitud que la alcanzó. Suelto, muestra el último.',
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === 'request_milestone')
      if (e) return teamCheer(b, t, data, e)
      head(b, 'BUEN TRABAJO', C.hNeg, null, C.gray, t); const msg = 'TODAVIA SIN HITO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav)
    },
  },

  {
    id: 'goal', external: 'necesita la meta del mes, que hoy se carga a mano: no está en la base', label: 'Meta cumplida', tier: 2, goal: true,
    desc: 'Cuando las ventas del mes llegan a la meta, se celebra. Mientras no, dice cuántas faltan.',
    draw(b, t, data) {
      const goal = data?.goal?.sales
      if (!goal) return noGoal(b, t, 'META DEL MES')
      const real = data?.metrics?.values?.sales_month || 0
      if (real < goal) {
        head(b, `META DEL MES · ${MON(dateOf(data))}`, C.hNeg, `${fmt(real)} / ${fmt(goal)}`, C.gray, t)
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
    id: 'projection', external: 'necesita la meta de monto del mes, que hoy se carga a mano: no está en la base', label: 'Proyección del cierre', tier: 2, goal: true,
    desc: 'El monto desembolsado del mes contra la meta de monto, y en qué porcentaje cerraríamos a este ritmo. La raya blanca marca dónde deberíamos ir hoy.',
    draw(b, t, data) {
      const meta = data?.goal?.amount, title = `META · ${MON(dateOf(data))}`
      if (!meta) return noGoal(b, t, title)
      const now = dateOf(data), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const dayFrac = (now.getDate() - 1 + (now.getHours() * 60 + now.getMinutes()) / 1440) / days
      const amount = data?.metrics?.values?.sales_amount_month || 0, van = amount * ease(t / 1.6)
      const projected = dayFrac > 0 ? amount / dayFrac / meta : 0
      const pr = `${Math.round(100 * projected * ease((t - 1.6) / 0.8))}%`, col = projected >= 0.95 ? C.bG : projected >= 0.75 ? C.yellow : C.red
      text(b, title, 2, 3, 1, C.bLav)
      text(b, millions(van), 2, 14, 3, C.white)
      text(b, `DE ${millions(meta)}`, 2, 37, 1, C.bLav)
      if (t > 1.6) { text(b, 'CERRAMOS AL', rx(b, 'CERRAMOS AL', 1), 14, 1, C.bLav); text(b, pr, rx(b, pr, 3), 22, 3, col) }
      const bx = 2, bw = b.w - 4, by = 50, bh = 6
      rect(b, bx, by, bw, bh, C.bTrack)
      if (t > 1.6) rect(b, bx, by, Math.round(bw * Math.min(1, projected) * ease((t - 1.6) / 0.8)), bh, mul(col, 0.3))
      rect(b, bx, by, Math.round((bw * Math.min(amount, meta)) / meta), bh, C.amber)
      const hx = bx + Math.round(bw * dayFrac)
      rect(b, hx, by - 2, 1, bh + 4, (t * 2 | 0) % 2 ? C.white : C.gray)
    },
  },
  {
    id: 'growth', label: 'Crecimiento mes a mes', tier: 2,
    desc: 'Las ventas de toda la compañía mes a mes desde el primer desembolso, y cuánto creció cada año: el año pasado entero contra el anterior y este año contra los mismos meses del pasado. El mes en curso va en blanco y el mes récord en verde.',
    draw(b, t, data) {
      const ms = (data?.board?.months || []).filter((m) => m.sales > 0)
      if (!ms.length) return pfLoading(b, data)
      const D = ms.map((m) => m.sales), n = D.length, max = Math.max(...D), rec = D.indexOf(max)
      const step = Math.max(2, Math.floor((b.w - 8) / n)), bw = Math.max(1, step - 1), x0 = (b.w - (n * step - 1)) >> 1
      const top = 2, bottom = 53, heightMax = bottom - top + 1
      // crecimiento por año
      const cur = thisMonth(data), year = +cur.slice(0, 4), mm = cur.slice(5)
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
        const h = Math.max(1, Math.round(((heightMax * d) / max) * g))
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
  {
    id: 'race', label: 'La carrera del año', tier: 2,
    desc: 'Las ventas acumuladas del año, semana a semana, de los siete comercios que más venden: las barras corren y se ve quién rebasa a quién. Al llegar a la semana de hoy se queda un momento y vuelve a empezar. Sale de la fuente «Comercios y entidades en el tiempo», cada 6 horas.',
    draw(b, t, data) {
      const race = data?.board?.race
      if (!race?.rows?.length) return pfLoading(b, data)
      const RACE = race.rows.map((r) => [shortName(r.name, 14), r.cum]), days = race.weeks
      const per = Math.min(0.3, 11 / days), loop = 0.4 + days * per + 3.5, tt = t % loop
      const valAt = (v, x) => {                                     // una curva suave entre semanas (Catmull-Rom, sin pasarse)
        const f = Math.max(0, (x - 0.4) / per), i = Math.min(days - 1, Math.floor(f)), u = i >= days - 1 ? 0 : f - i
        const g = (k) => v[Math.max(0, Math.min(days - 1, k))], p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2)
        const c = 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u)
        return Math.min(Math.max(c, Math.min(p1, p2)), Math.max(p1, p2)) * ease(x / 0.8)
      }
      const rankAt = (x) => { const vs = RACE.map(([, v]) => valAt(v, x)); return vs.map((a, i) => vs.filter((y, j) => y > a || (y === a && j < i)).length) }
      const N = 12, hist = Array.from({ length: N }, (_, k) => rankAt(Math.max(0, tt - k * 0.04)))
      const weightSum = (N * (N + 1)) / 2, pos = RACE.map((_, i) => hist.reduce((a, r, k) => a + r[i] * (N - k), 0) / weightSum)
      const rNow = hist[0], rAgo = rankAt(Math.max(0, tt - 0.8)), now = RACE.map(([, v]) => valAt(v, tt))
      const passing = RACE.map((_, i) => rNow[i] < rAgo[i] && tt > 1)
      const show = 5, rowH = 10, y0 = 11, mx = 2, nx = 10, bx = 92, barMax = b.w - 140
      const week = Math.min(days, Math.floor(Math.max(0, (tt - 0.4) / per)) + 1)
      const monthName = MONTHS[Math.min(11, Math.floor(((week - 1) * 7) / 30.5))].slice(0, 3), anyPass = passing.some((p, i) => p && rNow[i] < show)
      art(b, ['wkwkwk', 'kwkwkw', 'wkwkwk', 'kwkwkw', 'w.....', 'w.....'], 2, 1, 1, { w: C.white, k: [60, 60, 70] })
      text(b, `CARRERA ${race.year}`, 11, 1, 1, C.gray)
      const hd = monthName + (anyPass ? ' · REBASO!' : ''); text(b, hd, rx(b, hd, 1), 1, 1, anyPass ? C.yellow : C.white)
      const top = Math.max(300, ...now)
      RACE.forEach(([name], i) => {
        if (pos[i] > show - 0.5) return
        const y = Math.round(y0 + pos[i] * rowH); if (y + 7 > b.h) return
        const lead = rNow[i] === 0, pass = passing[i]
        if (rNow[i] < 3) for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) if ((dx - 2) ** 2 + (dy - 2) ** 2 <= 5) px(b, mx + dx, y + 1 + dy, MEDAL[rNow[i]])
        const w = Math.max(1, Math.round((barMax * now[i]) / top)), barC = pass ? C.yellow : lead ? C.green : C.amberDim
        text(b, name, nx, y, 1, pass ? C.yellow : lead ? C.green : C.white)
        rect(b, bx, y + 1, w, 5, barC)
        text(b, fmt(now[i]), bx + w + 4, y, 1, pass ? C.yellow : C.white)
      })
    },
  },
  {
    id: 'merchant-growth', label: 'Trayectoria', tier: 2,
    desc: 'Las ventas de un comercio o una entidad mes a mes (hasta tres años): si crece, si bajó y su mes más alto. Alterna tres, elegidos solos: el comercio que más vende en el año, el que más cayó entre los diez primeros contra los mismos meses del año pasado, y la entidad que más vende. El mes en curso va en blanco; el porcentaje de cada año compara sus meses cerrados con los mismos del anterior.',
    draw(b, t, data) {
      const lives = (data?.board?.lives || []).filter((l) => l.sales?.length)
      if (!lives.length) return pfLoading(b, data)
      const per = 7, pi = Math.floor(Math.max(0, t) / per) % lives.length, tp = Math.max(0, t) - Math.floor(Math.max(0, t) / per) * per, L = lives[pi]
      const D = L.sales, M = L.months, n = D.length, closed = D.slice(0, -1), max = Math.max(1, ...D)
      const step = Math.max(2, Math.floor((b.w - 8) / n)), bw = step - 1, x0 = (b.w - (n * step - 1)) >> 1, top = 23, bottom = 52, heightMax = bottom - top + 1
      const cur = M[n - 1], byMonth = Object.fromEntries(M.map((m, i) => [m, D[i]]))
      // cada año contra el anterior, en los mismos meses cerrados (el año en curso, hasta el mes pasado)
      const years = [...new Set(M.map((m) => m.slice(0, 4)))].map((y) => {
        const i = M.findIndex((m) => m.startsWith(y)), months = M.filter((m) => m.startsWith(y) && m < cur)
        const prev = months.map((m) => `${+y - 1}${m.slice(4)}`)
        const has = prev.length && prev.every((m) => m in byMonth) && months.length
        const a = months.reduce((s, m) => s + byMonth[m], 0), z = prev.reduce((s, m) => s + (byMonth[m] || 0), 0)
        const p = has && z ? Math.round((100 * (a - z)) / z) : null
        return [i, y, p === null ? null : `${p >= 0 ? '▲' : '▼'}${Math.abs(p)}%`]
      })
      const hi = closed.length ? closed.indexOf(Math.max(...closed)) : -1, lo = L.why === 'drop' ? n - 2 : -1
      const lab = (i) => `${MONTHS[+M[i].slice(5) - 1].slice(0, 3)} ${M[i].slice(0, 4)} · ${fmt(D[i])}`
      const kind = L.kind === 'lender' ? 'ENTIDAD' : 'COMERCIO'
      typed(b, shortName(L.name, 26), 2, 3, 1, C.white, tp, 0, 30)
      text(b, kind, 2 + tw(shortName(L.name, 26), 1) + 6, 3, 1, mul(C.bLav, ease((tp - 0.8) / 0.4)))
      const yr = years.filter((y) => y[2]).map(([, y, p]) => [y + ' ', p])
      let xx = b.w - 2 - yr.reduce((w, [a, c], k) => w + tw(a, 1) + tw(c, 1) + 2 + (k ? tw(' · ', 1) + 1 : 0), 0)
      yr.forEach(([a, c], k) => {
        const f = ease((tp - 1.2) / 0.4)
        if (k) { text(b, ' · ', xx, 3, 1, mul(C.bLav, f)); xx += tw(' · ', 1) + 1 }
        text(b, a, xx, 3, 1, mul(C.bLav, f)); xx += tw(a, 1) + 1
        text(b, c, xx, 3, 1, mul(c[0] === '▲' ? C.bG : C.red, f)); xx += tw(c, 1) + 1
      })
      D.forEach((d, i) => {
        const g = ease((tp - 0.3 - i * 0.04) / 0.25); if (g <= 0) return
        const h = Math.max(1, Math.round(((heightMax * d) / max) * g)), lit = tp > 2.2
        const col = i === n - 1 ? C.white : lit && i === hi ? (L.why === 'drop' ? C.yellow : C.bG) : lit && i === lo ? C.red : mul(C.bLav, 0.8)
        rect(b, x0 + i * step, bottom - h + 1, bw, h, col)
      })
      years.forEach(([i, y, p]) => {
        const xm = x0 + i * step, f = ease((tp - 0.6 - i * 0.04) / 0.4)
        rect(b, xm, 54, 1, 2, mul(C.bLav, 0.6))
        text(b, y, xm, 57, 1, mul(C.bLav, f))
        if (p) text(b, p, xm + tw(y, 1) + 4, 57, 1, mul(p[0] === '▲' ? C.bG : C.red, f))
      })
      const notes = []
      if (hi >= 0) notes.push([hi, lab(hi), L.why === 'drop' ? C.yellow : C.bG, 0])
      if (lo >= 0 && lo !== hi) notes.push([lo, lab(lo), C.red, 1])
      notes.forEach(([i, s, c, row]) => {
        const f = ease((tp - 2.4 - row * 0.4) / 0.4); if (f <= 0) return
        const xb = x0 + i * step, x = row ? rx(b, s, 1) : Math.max(2, Math.min(b.w - 2 - tw(s, 1), xb - tw(s, 1) - 4))
        text(b, s, x, 13, 1, mul(c, f))
      })
    },
  },
  {
    id: 'goal-light', label: 'El trimestre', tier: 2,
    desc: 'Un tablero de aeropuerto con los comercios que más suben y más bajan en ventas este trimestre, contra el mismo tramo del trimestre anterior (sólo los que tenían 10 o más ventas). Las letras giran hasta quedarse quietas; alterna las dos listas.',
    draw(b, t, data) {
      const q = data?.board?.attention?.quarter
      if (!q) return pfLoading(b, data)
      const pc = (m) => `${m.cur >= m.prev ? '+' : '-'}${Math.abs(Math.round((100 * (m.cur - m.prev)) / m.prev))}%`
      const clean = (s) => s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
      const PAGES = [
        { head: `SUBEN EN EL ${q.label}`, up: true, rows: q.up.map((m) => [clean(m.name), pc(m)]) },
        { head: `BAJAN EN EL ${q.label}`, up: false, rows: q.down.map((m) => [clean(m.name), pc(m)]) }]
      const cw = 7, ch = 11, cols = Math.floor((b.w - 4) / cw), nrows = 4, gap = 2
      const y0 = (b.h - (nrows * ch + (nrows - 1) * gap)) >> 1, x0 = (b.w - cols * cw) >> 1
      const per = 3.6, pi = Math.floor(t / per) % 2, since = t - Math.floor(t / per) * per, page = PAGES[pi], prevP = PAGES[1 - pi]
      const line = (p, r) => {
        if (r === 0) return (' ' + p.head).padEnd(cols)
        const row = p.rows[r - 1]; if (!row) return ''.padEnd(cols)
        const room = cols - row[1].length - 4
        return ((p.up ? '▲ ' : '▼ ') + row[0].slice(0, room)).padEnd(cols - row[1].length - 1) + row[1] + ' '
      }
      const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789%+-'
      for (let r = 0; r < nrows; r++) {
        const want = [...line(page, r)], had = t < per ? [...''.padEnd(cols)] : [...line(prevP, r)], y = y0 + r * (ch + gap)
        for (let c = 0; c < cols; c++) {
          const x = x0 + c * cw
          rect(b, x, y, cw - 1, ch, [26, 26, 32]); rect(b, x, y + (ch >> 1), cw - 1, 1, [8, 8, 12])
          const done = 0.25 + c * 0.02 + r * 0.06 + hash(r * 50 + c) * 0.3, flipping = since < done && (want[c] !== ' ' || had[c] !== ' ')
          let chr = want[c], col = [255, 205, 90]
          if (flipping) { chr = ABC[(hash(c * 13 + r * 7 + Math.floor(t / 0.06)) * ABC.length) | 0]; col = [170, 135, 60] }
          else if (r > 0 && (chr === '▲' || chr === '▼' || c >= cols - 6)) col = page.up ? C.bG : C.red
          else if (r === 0) col = C.white
          if (chr && chr !== ' ') text(b, chr, x + ((cw - 1 - 5) >> 1), y + ((ch - 7) >> 1), 1, col)
          if (r === 0 && c === 0 && !flipping) art(b, ['..w..', '..ww.', 'wwwww', '..ww.', '..w..'], x + ((cw - 1 - 5) >> 1), y + ((ch - 5) >> 1), 1, { w: page.up ? C.green : C.red })
        }
      }
    },
  },
  {
    id: 'idle-merchants', label: 'Comercios dormidos', tier: 2,
    desc: 'Los comercios activos que alguna vez usaron CreditOp y no tienen solicitudes en los últimos 30 días (una ventana que se corre: un mes calendario engaña a principio de mes), y cuántos de ellos sí tenían en los 30 anteriores. Sin comercios de prueba.',
    draw(b, t, data) {
      const im = data?.board?.attention?.idleMerchants
      if (!im) return pfLoading(b, data)
      const n = String(Math.round(im.idle * ease((t - 0.3) / 1.2))), k = 3
      text(b, 'COMERCIOS SIN USO · 30 DIAS', 2, 3, 1, C.gray)
      const y = 20, zx = 4, nx = 26
      for (let j = 0; j < 3; j++) {
        const f = ((t * 0.6 + j / 3) % 1), zy = y + 7 * k - 7 - Math.round(f * 14), zxj = zx + Math.round(f * 10)
        text(b, 'Z', zxj, zy, 1, mul(C.yellow, Math.sin(f * Math.PI)))
      }
      text(b, n, nx, y, k, C.yellow)
      text(b, `DE ${fmt(im.total)}`, nx + tw(String(im.idle), k) + 8, y + 7 * k - 7, 1, C.gray)
      if (im.lost) text(b, `▼ ${fmt(im.lost)} DEJARON DE USAR`, 2, 54, 1, mul(C.red, ease((t - 1.6) / 0.5)))
    },
  },
  {
    id: 'idle-lenders', label: 'Entidades dormidas', tier: 2,
    desc: 'Las entidades activas, asignadas a comercios activos, que casi nadie usa: cuántas no tuvieron solicitudes en 30 días y las tres con más comercios asignados y 2 solicitudes o menos.',
    draw(b, t, data) {
      const il = data?.board?.attention?.idleLenders
      attentionHead(b, 'unplug', 'ENTIDADES SIN USO · 30 DIAS', null, t)
      if (!il) return pfLoading(b, data)
      const tot = `${il.idle} DE ${il.total}`; text(b, tot, rx(b, tot, 1), 3, 1, mul(C.yellow, ease((t - 0.4) / 0.5)))
      il.rows.forEach(({ name, merchants: com, requests: sol }, i) => {
        const t0 = 0.3 + i * 0.25, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = [17, 33, 49][i]
        if (off >= b.w) return
        text(b, shortName(name, 30), 2 + off, y, 1, C.white)
        const head1 = `${com} COMERCIOS · `, r = `${head1}${sol} SOL.`, x = rx(b, r, 1) + off
        text(b, head1, x, y, 1, C.gray)
        text(b, `${sol} SOL.`, x + tw(head1, 1) + 1, y, 1, sol === 0 ? C.red : C.yellow)
      })
    },
  },
  {
    id: 'low-conversion', label: 'Solicitudes sin venta', tier: 2,
    desc: 'Las entidades con 100 o más solicitudes en 30 días y la peor conversión a venta: de tantas solicitudes, tantas ventas, y a la derecha cuántas vendió en los 30 días anteriores (▼ si bajó, = si igual, ▲ si subió).',
    draw(b, t, data) {
      const rows = data?.board?.attention?.lowConversion
      attentionHead(b, 'chartDown', 'SOLICITUDES → VENTAS · 30 DIAS', '30 DIAS ANT.', t)
      if (!rows) return pfLoading(b, data)
      rows.forEach(({ name, requests: sol, sales: v, prevSales: before }, i) => {
        const t0 = 0.3 + i * 0.25, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = [17, 33, 49][i]
        if (off >= b.w) return
        text(b, shortName(name, 30), 2 + off, y, 1, C.white)
        const tr = `${v < before ? '▼' : v > before ? '▲' : '='} ${before}`, trx = rx(b, tr, 1) + off
        text(b, tr, trx, y, 1, v < before ? C.red : v > before ? C.bG : C.yellow)
        const vs = String(Math.round(v * ease((t - t0 - 0.3) / 0.6))), right = trx - 12
        text(b, vs, right - tw(vs, 1), y, 1, C.red)
        const ss = `${fmt(sol)} → `; text(b, ss, right - tw(vs, 1) - tw(ss, 1) - 1, y, 1, C.gray)
      })
    },
  },
  {
    id: 'approved-idle', label: 'Aprobadas sin desembolsar', tier: 2,
    desc: 'Plata que quedó sobre la mesa: créditos que la entidad aprobó y nunca se desembolsaron (estado «Aprobada no desembolsada»), de solicitudes de los últimos 30 días, con su monto pedido y las tres entidades con más.',
    draw(b, t, data) {
      const ap = data?.board?.attention?.approved
      attentionHead(b, 'hourglass', 'APROBADAS SIN DESEMBOLSAR', '30 DIAS', t)
      if (!ap) return pfLoading(b, data)
      const total = Math.round(ap.amount / 1e6), m = `$${fmt(Math.round(total * ease((t - 0.3) / 1.4)))} M`
      text(b, m, 2, 17, 3, C.yellow)
      text(b, `${fmt(ap.count)} CREDITOS`, 2, 46, 1, mul(C.gray, ease((t - 1.2) / 0.5)))
      const cx0 = Math.max(2 + tw(`$${fmt(total)} M`, 3) + 24, b.w - 140)
      ap.rows.forEach(({ name, n }, i) => {
        const t0 = 0.6 + i * 0.25, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = 17 + i * 14
        if (off >= b.w) return
        text(b, shortName(name, 18), cx0 + off, y, 1, C.white)
        text(b, String(n), rx(b, String(n), 1) + off, y, 1, C.yellow)
      })
    },
  },
  {
    id: 'slowing-merchants', label: 'Comercios que frenan', tier: 2,
    desc: 'Los comercios que en los últimos 7 días venden menos que su promedio semanal de las 4 semanas anteriores (sólo los que venden 8 o más por semana): avisan antes de quedar «sin uso». A la derecha, las ventas de la semana contra su ritmo.',
    draw(b, t, data) {
      const rows = data?.board?.attention?.slowing
      attentionHead(b, 'arrowDown', 'VIENEN FRENANDO', 'VS SU RITMO', t)
      if (!rows) return pfLoading(b, data)
      if (!rows.length) { const msg = 'NINGUNO ESTA SEMANA'; text(b, msg, cx(b, msg, 1), 32, 1, C.bG); return }
      rows.forEach(({ name, week, avg }, i) => {
        const t0 = 0.3 + i * 0.25, off = Math.round((1 - ease((t - t0) / 0.45)) * b.w), y = [17, 33, 49][i]
        if (off >= b.w) return
        text(b, shortName(name, 30), 2 + off, y, 1, C.white)
        const pc = `▼ ${Math.round((100 * (avg - week)) / avg)}%`, px0 = rx(b, '▼ 100%', 1) + off
        text(b, pc, px0, y, 1, C.red)
        const vs = `${week} VS ${fmt(Math.round(avg))}`
        text(b, vs, px0 - 14 - tw(vs, 1), y, 1, C.gray)
      })
    },
  },
  {
    id: 'first-ecommerce', label: 'Primera venta e-commerce', tier: 2,
    desc: 'La primera venta de un comercio por una plataforma de e-commerce (WooCommerce, VTEX y las que vengan), la más reciente, con la plataforma y el día. No cuenta las integraciones a la medida («Desarrollo propio») ni la tienda VTEX de pruebas de Creditop.',
    draw(b, t, data) {
      const e = data?.board?.attention?.ecommerce
      if (!data?.board?.attention) return pfLoading(b, data)
      if (!e) { head(b, 'PRIMERA VENTA ECOMMERCE', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNA'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      const d = new Date(e.at), when = `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`
      firstOf(b, t, { icon: 'cart', what: 'PRIMERA VENTA ECOMMERCE', name: fitName(b, e.merchant).name, foot: `${e.platform.toUpperCase()} · ${when}` })
    },
  },

  // ── 3 · cartera CreditopX ──
  {
    id: 'paid-off', label: 'Créditos pagados', tier: 3,
    desc: 'Un crédito CreditopX llegó a paz y salvo: el final feliz de la cartera. Dice a qué hora fue el último y cuántos van en el mes, contra el mes pasado al mismo día. Sale de la fuente «La cartera CreditopX», cada 10 minutos.',
    draw(b, t, data) {
      const p = data?.board?.portfolio?.paidOff
      if (!p) return pfLoading(b, data)
      const last = p.last && new Date(p.last).getFullYear() > 2000 ? new Date(p.last) : null
      const when = last ? (last.toDateString() === dateOf(data).toDateString() ? `HOY A LAS ${hhmm(last.getTime())}` : `EL ${last.getDate()} ${MON(last)}`) : ''
      firstOf(b, t, { icon: 'check', what: 'UN CREDITO MAS EN PAZ Y SALVO', name: `${fmt(p.month)} EN ${MONTHS[dateOf(data).getMonth()]}`, foot: `${when}${p.prevMonth ? ` · ${pctDelta(p.month, p.prevMonth)} VS ${MON(new Date(dateOf(data).getFullYear(), dateOf(data).getMonth() - 1, 1))}` : ''}` })
    },
  },
  {
    id: 'collections-month', label: 'Recaudo del mes', tier: 3,
    desc: 'La plata que entró en cuotas CreditopX en el mes (el dinero recibido, sin la cuota inicial), contra el mes pasado al mismo día y hora, y aparte lo que pagaron clientes en mora (los pagos que cubrieron interés de mora).',
    draw(b, t, data) {
      const c = data?.board?.portfolio?.collections
      if (!c) return pfLoading(b, data)
      const mon = MON(dateOf(data)), d = c.prevMonth ? pctDelta(c.month, c.prevMonth) : ''
      head(b, `RECAUDO · ${mon}`, C.hNeg, d ? `${d} VS MES PASADO` : null, c.month >= c.prevMonth ? C.green : C.red, t)
      art(b, ICONS.bill, 2, 16 - Math.round(Math.abs(Math.sin(t * 3))), 2, BILL)
      const m = millions(c.month * ease(t / 1.4))
      text(b, m, 32, 16, 3, C.green)
      ;[['DE CLIENTES AL DIA', millions(c.month - c.arrears), C.white], ['DE CLIENTES EN MORA', millions(c.arrears), C.yellow]].forEach(([a, s, col], i) => {
        const y = 18 + i * 14, off = Math.round((1 - ease((t - 0.5 - i * 0.25) / 0.45)) * 200)
        text(b, a, 200 + off, y, 1, C.gray); text(b, s, rx(b, s, 1) + off, y, 1, col)
      })
      text(b, `${fmt(c.count)} PAGOS · MES PASADO ${millions(c.prevMonth)} A ESTA HORA`, 2, 52, 1, mul(C.bLav, ease((t - 1.5) / 0.5)))
    },
  },
  {
    id: 'due-today', label: 'Vencen hoy', tier: 3,
    desc: 'Las cuotas del próximo día de pago (hoy, si hoy vence algo: los pagos caen en días fijos, 5, 16 y 28 en mensual) con su monto, y del último día que venció, qué parte pagó a tiempo: la que al día siguiente no amaneció en mora.',
    draw(b, t, data) {
      const due = data?.board?.portfolio?.due
      if (!due) return pfLoading(b, data)
      const nx = due.next?.[0], now = dateOf(data)
      const dd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
      const label = (s) => { const d = dd(s), diff = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5); return diff === 0 ? 'HOY' : diff === 1 ? 'MAÑANA' : `EL ${d.getDate()} ${MON(d)}` }
      attentionHead(b, 'hourglass', nx ? `VENCEN ${label(nx.day)}` : 'PROXIMOS VENCIMIENTOS', null, t)
      if (nx) {
        const s = fmt(Math.round(nx.credits * ease((t - 0.3) / 1.2)))
        text(b, s, 2, 17, 3, C.yellow)
        text(b, 'CUOTAS', 2 + tw(fmt(nx.credits), 3) + 8, 17, 1, C.gray)
        text(b, millions(nx.amount), 2 + tw(fmt(nx.credits), 3) + 8, 31, 1, mul(C.yellow, ease((t - 1) / 0.5)))
      } else text(b, 'NINGUNA EN 12 DIAS', 2, 22, 2, C.bLav)
      const L = due.last
      if (L?.credits) {
        const d = dd(L.day), r1 = `EL ${d.getDate()} ${MON(d)} PAGARON A TIEMPO`, p = L.paid / L.credits, r2 = `${Math.round(100 * p * ease((t - 0.8) / 1))}%`
        text(b, r1, rx(b, r1, 1), 17, 1, C.gray); text(b, r2, rx(b, r2, 3), 28, 3, p >= 0.6 ? C.green : p >= 0.4 ? C.yellow : C.red)
        const r3 = `${fmt(L.paid)} DE ${fmt(L.credits)}`; text(b, r3, rx(b, r3, 1), 52, 1, mul(C.bLav, ease((t - 1.4) / 0.5)))
      }
    },
  },
  {
    id: 'arrears-bands', label: 'Mora por días, hoy', tier: 3,
    desc: 'Los créditos CreditopX en mora hoy, por franjas de días como el reporte de riesgo del admin, y qué parte del saldo de la cartera tiene más de 30 días de mora. «+180» es la «castigada» del reporte: un rótulo, no un estado del crédito.',
    draw(b, t, data) {
      const p = data?.board?.portfolio
      if (!p) return pfLoading(b, data)
      attentionHead(b, 'chartDown', `MORA POR DIAS · ${fmt(p.today.arrears)} CREDITOS`, null, t)
      const k = `+30 DIAS ${pct1(p.today.over30Balance / p.today.balance)}`, a0 = ease((t - 0.4) / 0.5)
      text(b, k, rx(b, k, 1), 3, 1, mul(C.red, a0))
      const top = Math.max(1, ...p.bands.map((x) => x.credits))
      p.bands.forEach(({ label, credits }, i) => {
        const x = 8 + i * 75, a = ease((t - 0.3 - i * 0.12) / 0.6), h = Math.round((24 * credits * a) / top), s = fmt(Math.round(credits * a))
        rect(b, x, 46 - h, 46, h, mix(C.yellow, C.red, i / 4))
        text(b, s, x + ((46 - tw(s, 1)) >> 1), 46 - h - 9, 1, C.white)
        text(b, label, x + ((46 - tw(label, 1)) >> 1), 52, 1, i === 4 ? C.red : C.gray)
      })
    },
  },
  {
    id: 'arrears-by-cut', label: 'Mora, mes contra mes', tier: 3,
    desc: 'Cuántos créditos estaban en mora el mismo día del mes pasado y cuántos hoy (la mora de la causación de cada noche). Se compara el mismo día del mes para no leer el vaivén de los días de pago. Abajo, la cartera vigente de los dos días: crece, así que el porcentaje dice más que el número.',
    draw(b, t, data) {
      const p = data?.board?.portfolio, a = p?.monthAgo
      if (!p) return pfLoading(b, data)
      if (!a) { head(b, 'CREDITOS EN MORA · MES A MES', C.hNeg, null, C.gray, t); const msg = 'SIN EL MES PASADO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      const now = dateOf(data), ago = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate())
      const pa = a.arrears / a.credits, pn = p.today.arrears / p.today.credits, better = pn <= pa
      head(b, 'CREDITOS EN MORA · MISMO DIA DEL MES PASADO', C.hNeg, null, C.gray, t)
      text(b, `${ago.getDate()} ${MON(ago)}`, 2, 16, 1, C.gray); text(b, fmt(Math.round(a.arrears * ease((t - 0.2) / 0.8))), 2, 28, 3, C.white)
      text(b, '→', 104, 34, 2, mul(C.gray, ease((t - 0.8) / 0.4)))
      text(b, now.toDateString() === new Date().toDateString() ? 'HOY' : `${now.getDate()} ${MON(now)}`, 138, 16, 1, C.gray); text(b, fmt(Math.round(p.today.arrears * ease((t - 0.9) / 0.8))), 138, 28, 3, better ? C.green : C.red)
      const s = `${pct1(pa)} → ${pct1(pn)}`, fa = ease((t - 1.6) / 0.5)
      text(b, 'DE LA CARTERA', rx(b, 'DE LA CARTERA', 1), 16, 1, mul(C.gray, fa))
      text(b, s, rx(b, s, 1), 30, 1, mul(better ? C.green : C.red, fa))
      const f = `DE ${fmt(a.credits)} → ${fmt(p.today.credits)} CREDITOS`
      text(b, f, rx(b, f, 1), 52, 1, mul(C.gray, fa))
    },
  },
  {
    id: 'portfolio-close', label: 'Cartera CreditopX', tier: 3,
    desc: 'Cuánta plata está prestada con CreditopX al cierre del mes pasado (la causación del día 1), qué parte del saldo tiene más de 30 días de mora y cómo viene ese indicador en los últimos meses.',
    draw(b, t, data) {
      const ms = data?.board?.portfolio?.months || []
      if (!ms.length) return pfLoading(b, data)
      const c = ms[ms.length - 1], [y, m] = c.day.split('-').map(Number), closed = new Date(y, m - 2, 1)
      head(b, `CARTERA CREDITOPX · CIERRE ${MON(closed)}`, C.hNeg, `${fmt(c.credits)} CREDITOS`, C.gray, t)
      text(b, millions(c.balance * ease(t / 1.4)), 2, 14, 3, C.white)
      text(b, 'EN LA CALLE', 2, 42, 1, mul(C.gray, ease((t - 1) / 0.5)))
      text(b, `${pct1(c.over30Balance / c.balance)} CON MAS DE 30 DIAS DE MORA`, 2, 53, 1, mul(C.red, ease((t - 1.2) / 0.5)))
      const vals = ms.map((x) => (100 * x.over30Balance) / x.balance), lo = Math.floor(Math.min(...vals)) - 1, hi = Math.ceil(Math.max(...vals)) + 1
      const lbl = `MORA +30 · ${ms.length} CIERRES`; text(b, lbl, rx(b, lbl, 1), 14, 1, C.gray)
      spark(b, 236, 26, 142, 22, vals, vals[vals.length - 1] <= vals[vals.length - 2] ? C.green : C.red, t, lo, hi)
      const mo = (x) => { const [yy, mm] = x.day.split('-').map(Number); return MON(new Date(yy, mm - 2, 1)) }
      text(b, mo(ms[0]), 232, 54, 1, C.gray); text(b, mo(c), rx(b, mo(c), 1), 54, 1, C.gray)
    },
  },
  { id: 'revenue', label: 'Ingresos del mes', tier: 3, need: 'Qué cuenta como ingreso (SaaS, comisión del agregador, comisión CreditopX) no está en la base: hay que acordarlo con finanzas, y de dónde sale cada parte.' },
  { id: 'revenue-parts', label: 'Revenue por componente', tier: 3, need: 'Lo mismo que «Ingresos del mes», partido por componente, más la meta del trimestre (que se cargaría a mano, como la del mes).' },
  {
    id: 'unapplied-payments', label: 'Pagos sin aplicar', tier: 3,
    desc: 'Pagos que la pasarela (Wompi) ya aprobó y no tienen registro de pago: el cliente pagó y su crédito no lo sabe. Cuenta los de los últimos 30 días con más de 15 minutos, y dice desde cuándo está el más viejo.',
    draw(b, t, data) {
      const u = data?.board?.portfolio?.unapplied
      if (!u) return pfLoading(b, data)
      attentionHead(b, 'hourglass', 'PAGOS SIN APLICAR · 30 DIAS', null, t)
      if (!u.count) { const msg = 'TODOS APLICADOS'; text(b, msg, cx(b, msg, 2), 26, 2, C.green); return }
      text(b, String(Math.round(u.count * ease((t - 0.3) / 0.8))), 2, 17, 3, C.yellow)
      const x = 2 + tw(String(u.count), 3) + 10
      text(b, 'COBRADOS POR LA PASARELA', x, 17, 1, C.white); text(b, 'SIN APLICAR A SU CREDITO', x, 29, 1, C.gray)
      const o = new Date(u.oldest), days = Math.floor((nowOf(data) - o) / 864e5)
      if (o.getFullYear() > 2000) text(b, `EL MAS VIEJO, DEL ${o.getDate()} ${MON(o)} (HACE ${days} DIAS)`, 2, 52, 1, mul(C.bLav, ease((t - 1.2) / 0.5)))
    },
  },
  {
    id: 'vouchers-missing', label: 'Vouchers que no llegaron', tier: 3,
    desc: 'Los vouchers de la última semana que no le llegaron al cliente: de compra, los que se generaron y no se pudieron avisar; de pago, los pagos de cartera sin voucher. No se ven en ningún otro lado: la autorización y el pago siguen bien. (Los de compra que genera legacy-application no dejan rastro en la tabla, así que no entran.)',
    draw(b, t, data) {
      const v = data?.board?.portfolio?.vouchers
      if (!v) return pfLoading(b, data)
      attentionHead(b, 'receipt', 'VOUCHERS SIN LLEGAR · 7 DIAS', null, t)
      ;[['DE COMPRA', v.purchasesMissed, v.purchases], ['DE PAGO', v.paymentsMissed, v.payments]].forEach(([n, m, of], i) => {
        const y = 20 + i * 20, off = Math.round((1 - ease((t - 0.3 - i * 0.25) / 0.45)) * b.w), s = `DE ${fmt(of)}`, ms = String(m)
        text(b, n, 2 + off, y, 2, C.white); text(b, s, rx(b, s, 1) + off, y + 7, 1, C.gray)
        text(b, ms, rx(b, s, 1) - 10 - tw(ms, 2) + off, y, 2, m ? C.yellow : C.green)
      })
    },
  },
  { id: 'no-rate', label: 'Comisión por revisar', tier: 3, need: 'Saber dónde está la comisión de cada pareja comercio–entidad: `lenders_by_allieds.comission_percentage` está en 0 en 116 parejas que desembolsaron $8.353 M en noviembre de 2026, así que ese campo no es la comisión.' },
  {
    id: 'interest-subsidy', label: 'Subsidio de intereses', tier: 3,
    desc: 'Lo que CreditOp le pagó a las entidades este mes por el interés de las primeras cuotas (los pagos «SUBSIDIO INTERESES CREDITOP»): un costo, no un ingreso. Dice cuántos programas de beneficio hay cargados.',
    draw(b, t, data) {
      const s = data?.board?.portfolio?.subsidy
      if (!s) return pfLoading(b, data)
      head(b, `SUBSIDIO DE INTERESES · ${MON(dateOf(data))}`, C.hNeg, 'COSTO', C.yellow, t)
      text(b, s.amount ? millions(s.amount * ease(t / 1.2)) : '$0', 2, 16, 3, C.white)
      text(b, s.count ? `${fmt(s.count)} CUOTAS CUBIERTAS` : 'NINGUNA CUOTA CUBIERTA ESTE MES', 2, 44, 1, C.gray)
      text(b, `${s.programs} ${s.programs === 1 ? 'PROGRAMA CARGADO' : 'PROGRAMAS CARGADOS'} · LO PONE CREDITOP`, 2, 54, 1, mul(C.bLav, ease((t - 1) / 0.5)))
    },
  },
  {
    id: 'servicing-night', label: 'La noche de cartera', tier: 3,
    desc: 'Si la causación de las 00:30 corrió esta noche: cuántos créditos causó y a qué hora empezó y terminó, contra la de anoche. Si pasadas la 01:30 no hay causación, falló o no corrió, y la cartera amaneció sin los intereses ni la mora del día: el panel se pone en alerta.',
    draw(b, t, data) {
      const ns = data?.board?.portfolio?.nights
      if (!ns) return pfLoading(b, data)
      const [today, prev] = ns, now = dateOf(data), late = now.getHours() * 60 + now.getMinutes() >= 90
      if (!today.rows && late) {
        const on = (t * 2 | 0) % 2 === 0
        if (on) { rect(b, 0, 0, b.w, 1, C.red); rect(b, 0, b.h - 1, b.w, 1, C.red); rect(b, 0, 0, 1, b.h, C.red); rect(b, b.w - 1, 0, 1, b.h, C.red) }
        art(b, ICONS.siren, 6, 6, 2, { y: C.yellow, r: C.red, w: C.white, k: [60, 60, 70] })
        text(b, 'LA NOCHE DE CARTERA FALLO', 40, 8, 2, C.red)
        text(b, 'SIN CAUSACION HOY: NI INTERESES NI MORA DEL DIA', 40, 34, 1, C.yellow)
        if (prev?.rows) text(b, `ANOCHE CAUSO ${fmt(prev.rows)} CREDITOS`, 40, 48, 1, C.gray)
        return
      }
      head(b, 'LA NOCHE DE CARTERA', C.hNeg, today.rows ? 'CORRIO' : 'TODAVIA NO', today.rows ? C.green : C.gray, t)
      if (!today.rows) { const msg = 'LA CAUSACION ARRANCA A LAS 00:30'; text(b, msg, cx(b, msg, 1), 30, 1, C.bLav); return }
      if (t > 0.2) art(b, ICONS.check, 4, 18, 2, { g: [20, 160, 100], w: C.white })
      text(b, fmt(Math.round(today.rows * ease((t - 0.2) / 1))), 34, 16, 3, C.white)
      text(b, 'CREDITOS CAUSADOS', 34, 42, 1, C.gray)
      const f = new Date(today.first), l = new Date(today.last), mins = Math.max(1, Math.round((l - f) / 60e3))
      const r1 = `DE ${hhmm(f.getTime())} A ${hhmm(l.getTime())} · ${mins} MIN`
      text(b, r1, rx(b, r1, 1), 18, 1, C.green)
      if (prev?.rows) { const r2 = `ANOCHE ${fmt(prev.rows)}`; text(b, r2, rx(b, r2, 1), 30, 1, C.gray) }
      text(b, 'COLILLAS → CAUSACION → RETENIDOS → ROTATIVOS → BENEFICIOS', 2, 54, 1, mul(C.bLav, ease((t - 1.2) / 0.5)))
    },
  },

  // ── 4 · otra fuente ──
  { id: 'alert', label: 'Alerta de Sentinel', tier: 4, need: 'Pendiente (decisión de Miguel, 2026-11-27): sale de otra herramienta, Sentinel, y leerla acá acoplaba las dos. Se retoma cuando la alerta tenga su propia fuente.' },
  { id: 'uptime', label: 'Uptime', tier: 4, need: 'Un monitoreo que mida si la plataforma estuvo arriba. Sentinel vigila la originación, no el uptime, y sólo guarda los episodios abiertos, no el historial de 30 días.' },
  { id: 'projects', label: 'Proyectos', tier: 4, need: 'Decidir qué proyectos mostrar: en Jira hoy hay una sola épica en curso (CORE-1, Credifamilia), así que «las integraciones en curso» no se pueden sacar solas de las épicas.' },
  { id: 'app-downloads', label: 'Descargas de la app', tier: 4, need: 'Las descargas de las tiendas (App Store Connect, Google Play Console): no hay conector a ninguna.' },
  {
    id: 'first-app', label: 'Primera compra en la app', tier: 4, live: true,
    desc: 'La primera compra hecha desde la app en un comercio: el más reciente que vendió por la app por primera vez, con el día, y cuántas compras van por la app en el mes. Son los créditos CreditopX que nacieron de canjear el código de la app (`is_app`). Sale de la fuente «Las compras desde la app», cada 10 minutos.',
    draw(b, t, data) {
      const s = data?.board?.appSales
      if (!s) return pfLoading(b, data)
      if (!s.merchant) { head(b, 'PRIMERA COMPRA EN LA APP', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNA'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      const d = new Date(s.at), today = d.toDateString() === dateOf(data).toDateString()
      const when = today ? `HOY A LAS ${hhmm(d.getTime())}` : `EL ${d.getDate()} ${MON(d)}`
      firstOf(b, t, { icon: 'phone', what: 'PRIMERA COMPRA EN LA APP', name: fitName(b, s.merchant).name, foot: `${when} · ${fmt(s.month)} POR LA APP EN ${MONTHS[dateOf(data).getMonth()]}` })
    },
  },
  { id: 'go-live', label: 'En vivo', tier: 4, need: 'Cuándo un comercio sale a producción: `allieds.production_date` existe pero sólo 1 de 407 comercios la tiene (medido el 2026-11-27). Mientras tanto, «Primera venta (comercio)» avisa cuando uno empieza a vender.' },
  { id: 'welcome', label: 'Bienvenida', tier: 4, need: 'Quién entra al equipo (RR. HH.): no hay fuente, y es un dato personal que la pantalla no debería mostrar sin acordarlo.' },
  { id: 'birthday', label: 'Cumpleaños', tier: 4, need: 'Los cumpleaños del equipo (RR. HH.): no hay fuente, y es un dato personal que la pantalla no debería mostrar sin acordarlo.' },
  { id: 'anniversary', label: 'Aniversario', tier: 4, need: 'Los aniversarios en CreditOp (RR. HH.): no hay fuente, y es un dato personal que la pantalla no debería mostrar sin acordarlo.' },
]

// El panel de lo que falta: el nombre y «POR HACER», para que el tablero no quede en negro.
export function drawPending(b, t, p) {
  head(b, p.label.toUpperCase(), C.gray, 'POR HACER', C.amber, t)
  const msg = 'TODAVIA SIN DATOS'
  text(b, msg, Math.floor((b.w - tw(msg, 2)) / 2), 26, 2, mul(C.bLav, ease(t / 0.8)))
}

// LOS COLORES DE CADA CLASE DE MOMENTO (Miguel, 2026-11-27: «que los indicadores sean de colores para diferenciar lo que
// es entidad, comercio, e-commerce…, y que los mensajes también sean diferentes»). Los mismos en el tablero y en las
// marcas de la línea de tiempo (que usan los colores del tema más parecidos, con una forma por clase).
const KIND_COLOR = {
  merchant: [255, 150, 60],   // comercio: naranja
  lender: [70, 200, 240],     // entidad: celeste
  ecommerce: [255, 206, 84],  // e-commerce: amarillo
  app: [175, 242, 72],        // app: verde lima
  milestone: [255, 205, 60],  // tope del total: oro
  merchantTop: [255, 110, 170], // tope de un comercio: rosado
  appTop: [175, 242, 72],     // tope de la app: verde lima
  record: [255, 84, 72],      // récord de ventas en un día: rojo
  paid: [90, 230, 190],       // tope de créditos pagados del mes: verde menta
  city: [255, 150, 210],      // primera venta en una ciudad: rosado
  collect: [120, 190, 255],   // tope de recaudo del mes: azul
  salesMonth: [255, 150, 60], // tope de ventas del mes: naranja
  amountMonth: [200, 140, 255], // tope de monto vendido del mes: violeta
  lenderTop: [70, 200, 240],  // tope de una entidad: celeste
  merchantRecord: [255, 120, 50], // mes récord de un comercio: naranja fuego
  alliance: [120, 220, 255],  // nueva alianza: celeste claro
  level: [110, 235, 120],     // nivel nuevo de ventas al día: verde
}

// UNA TARJETA DE MOMENTO: un marco del color de la clase que se enciende desde el centro, el rótulo en una pastilla de
// ese color, el ícono que rebota y el nombre que se escribe, con brillitos del mismo color.
function milestoneCard(b, t, o) {
  const A = o.accent, f = ease(t / 0.6), bw = Math.round(b.w * f), x0 = (b.w - bw) >> 1
  rect(b, x0, 0, bw, 1, A); rect(b, x0, b.h - 1, bw, 1, mul(A, 0.6))
  for (let y = 0; y < b.h; y++) { px(b, 0, y, mul(A, 0.5 * f)); px(b, b.w - 1, y, mul(A, 0.5 * f)) }
  sparkles(b, t, 14, mul(A, 0.55))
  const kw = tw(o.kicker, 1) + 10, kx = (b.w - kw) >> 1
  rect(b, kx, 3, kw, 9, mul(A, 0.25 + 0.1 * Math.sin(t * 4)))
  text(b, o.kicker, kx + 5, 4, 1, A)
  const k = 3, ik = 2, iw = 12 * ik, gap = 8, nw = tw(o.name, k), x = (b.w - (iw + gap + nw)) >> 1, ny = 20
  if (t > 0.25) {
    const bob = Math.round(Math.abs(Math.sin(t * 3)) * 2)
    art(b, ICONS[o.icon], x, ny + ((7 * k - iw) >> 1) - bob, ik, { ...ICON_COLORS, g: A, p: A })
  }
  typed(b, o.name, x + iw + gap, ny, k, WHITE, t, 0.4, 14)
  if (o.foot) text(b, o.foot, cx(b, o.foot, 1), 52, 1, mul(C.bLav, ease((t - 1.6) / 0.5)))
}

// FUEGOS ARTIFICIALES: estallidos de colores que suben, se abren en círculo y se apagan, cada uno a su ritmo.
function fireworks(b, t, n, pal) {
  for (let i = 0; i < n; i++) {
    const per = 1.4 + hash(i + 40) * 0.9, ph = (t + hash(i + 9) * per) % per, life = ph / per
    const x0 = 16 + Math.floor(hash(i * 7 + 1 + Math.floor((t + hash(i + 9) * per) / per) * 3.1) * (b.w - 32))
    const y0 = 10 + Math.floor(hash(i * 5 + 3) * 26), col = pal[i % pal.length]
    if (life < 0.18) { px(b, x0, y0 + Math.round((1 - life / 0.18) * 20), mul(col, 0.8)); continue } // la estela que sube
    const l = (life - 0.18) / 0.82, r = 4 + l * 16, a = 1 - l
    for (let j = 0; j < 16; j++) {
      const ang = (j / 16) * Math.PI * 2, x = x0 + Math.cos(ang) * r, y = y0 + Math.sin(ang) * r * 0.75 + l * l * 6
      px(b, x, y, mul(col, a)); px(b, x + 1, y, mul(col, a * 0.5))
    }
  }
}
const PARTY = [[255, 205, 60], [255, 110, 170], [90, 200, 255], [175, 242, 72], [170, 120, 255], [255, 150, 60]]

// una cifra en arcoíris que se mueve: cada letra con su color, corriendo de izquierda a derecha
function rainbowText(b, s, x, y, k, t) {
  ;[...s].forEach((ch, i) => text(b, ch, x + i * 6 * k, y, k, hsv((i * 0.09 - t * 0.35 + 10) % 1)))
}

// LA FIESTA DE UN TOPE: fuegos artificiales detrás, el marco de oro que late, dos trofeos, el rótulo, la cifra en
// arcoíris que cuenta y la unidad, y abajo de quién y cuándo.
function topParty(b, t, data, e, o) {
  fireworks(b, t, o.bursts, PARTY)
  const pulse = 0.55 + 0.45 * Math.sin(t * 5), A = o.accent
  rect(b, 0, 0, b.w, 1, mul(A, pulse)); rect(b, 0, b.h - 1, b.w, 1, mul(A, pulse))
  for (let y = 0; y < b.h; y++) { px(b, 0, y, mul(A, pulse)); px(b, b.w - 1, y, mul(A, pulse)) }
  if (t > 0.3) {
    const bob = Math.round(Math.abs(Math.sin(t * 4)) * 2)
    art(b, ICONS.trophy, 8, 18 - bob, 2, { ...ICON_COLORS, y: [255, 205, 60] })
    art(b, ICONS.trophy, b.w - 8 - 24, 18 - bob, 2, { ...ICON_COLORS, y: [255, 205, 60] })
  }
  const kw = tw(o.kicker, 1) + 12, kx = (b.w - kw) >> 1
  rect(b, kx, 3, kw, 9, mul(A, 0.3)); text(b, o.kicker, kx + 6, 4, 1, A)
  const n = fmt(Math.round(e.count * ease((t - 0.3) / 1.6))), full = fmt(e.count)
  const w = tw(full, 3) + 8 + tw(o.unit, 2), x = (b.w - w) >> 1
  rainbowText(b, n, x, 18, 3, t)
  text(b, o.unit, x + tw(full, 3) + 8, 25, 2, mul(WHITE, ease((t - 1) / 0.5)))
  const when = whenOf(e, data)
  const foot = o.who ? `${o.who} · ${when}` : when
  text(b, foot, cx(b, foot, 1), 52, 1, mul(C.bLav, ease((t - 1.8) / 0.5)))
}

// EL RÉCORD DE VENTAS EN UN DÍA (Miguel, 2026-11-27): la fiesta en rojo, en el momento en que se rompió, con el récord que
// superó.
// EL NIVEL NUEVO DE VENTAS AL DÍA (Miguel, 2026-11-28: «como que pasó de vender aprox 100 al día a 500 al día»): la
// fiesta en verde con el nivel, «ventas al día», y el nivel anterior con su mes.
function levelCheer(b, t, data, e) {
  topParty(b, t, data, e, { accent: KIND_COLOR.level, bursts: 9, kicker: isPast(data) ? 'ESE DIA SUBIMOS DE NIVEL · PROMEDIO DE 7 DIAS' : 'SUBIMOS DE NIVEL! · PROMEDIO DE 7 DIAS', unit: 'VENTAS AL DIA', who: (e.text || '').toUpperCase() })
}
function recordCheer(b, t, data, e) {
  // por escalones (2026-11-28): la cifra es el escalón al que llegó por primera vez («primer día con 500 ventas»)
  topParty(b, t, data, e, { accent: KIND_COLOR.record, bursts: 8, kicker: isPast(data) ? 'ESE DIA FUE EL PRIMERO CON' : 'RECORD · PRIMER DIA CON', unit: 'VENTAS EN UN DIA', who: (e.text || '').toUpperCase() })
}

// LOS TOPES DE VENTAS DEL MES (500 y cada 1.000) y DE MONTO VENDIDO DEL MES (cada $5.000 M), la fiesta con el mes
// (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»).
function salesMonthCheer(b, t, data, e) {
  const month = (e.text || '').toUpperCase()
  topParty(b, t, data, e, { accent: KIND_COLOR.salesMonth, bursts: 6, kicker: isPast(data) ? 'ESE MES LLEGAMOS AL TOPE · VENTAS DEL MES' : 'FELICITACIONES, EQUIPO! · VENTAS DEL MES', unit: 'VENTAS', who: month ? `EN ${month}` : '' })
}
function amountMonthCheer(b, t, data, e) {
  const month = (e.text || '').toUpperCase()
  topParty(b, t, data, e, { accent: KIND_COLOR.amountMonth, bursts: 6, kicker: isPast(data) ? 'ESE MES LLEGAMOS AL TOPE · MONTO VENDIDO' : 'FELICITACIONES, EQUIPO! · MONTO VENDIDO', unit: 'MILLONES', who: month ? `VENDIDOS EN ${month}` : 'VENDIDOS' })
}

// LA PRIMERA VENTA EN UNA CIUDAD (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»): la ciudad en
// grande, con el comercio que la hizo y cuándo. El evento trae la ciudad en `merchant` y el comercio en `lender`.
function cityFirst(b, t, data, e) {
  milestoneCard(b, t, { accent: KIND_COLOR.city, icon: 'shop', kicker: `${isPast(data) ? 'ASI FUE LA ' : ''}PRIMERA VENTA EN UNA CIUDAD`, name: fitName(b, e.merchant).name, foot: `${shortName(e.lender || '', 30)} · ${whenOf(e, data)}` })
}

// LOS TOPES DE RECAUDO DEL MES: la fiesta en azul, en millones, con el mes.
function collectCheer(b, t, data, e) {
  const month = (e.text || '').toUpperCase()
  topParty(b, t, data, e, { accent: KIND_COLOR.collect, bursts: 6, kicker: isPast(data) ? 'ESE MES LLEGAMOS AL TOPE · RECAUDO DE CARTERA' : 'FELICITACIONES · RECAUDO DE CARTERA!', unit: 'MILLONES', who: month ? `RECAUDADOS EN ${month}` : 'RECAUDADOS' })
}

// LOS TOPES DE CRÉDITOS PAGADOS DEL MES (Miguel, 2026-11-27: «los créditos pagados deberían ser momentos y verse como
// hitos: 100 créditos pagados este mes»): la fiesta en verde menta, con el mes.
function paidCheer(b, t, data, e) {
  const month = (e.text || '').toUpperCase()
  topParty(b, t, data, e, { accent: KIND_COLOR.paid, bursts: 6, kicker: isPast(data) ? 'ESE MES LLEGAMOS AL TOPE · CREDITOS EN PAZ Y SALVO' : 'FELICITACIONES · CREDITOS EN PAZ Y SALVO!', unit: 'CREDITOS PAGADOS', who: month ? `EN ${month}` : '' })
}

// BUEN TRABAJO (las solicitudes del mes pasaron una cifra redonda), como momento (Miguel, 2026-11-27: «ve mirando qué
// encaja mejor como momentos»): la diana y la cifra del tope, con el mes; en vivo «VAMOLA!!!», en el pasado cuándo fue.
function teamCheer(b, t, data, e) {
  const goal = e.count, month = (e.text || '').toUpperCase() || MONTHS[dateOf(data).getMonth()]
  const n = fmt(goal * ease((t - 0.8) / 1.4)), k = 3, ik = 2, gap = 8, unit = `SOLICITUDES EN ${month}`, nw = tw(fmt(goal), k)
  const gw = 12 * ik + gap + nw + 6 + tw(unit, 1), x = (b.w - gw) >> 1, y = 24
  typed(b, 'BUEN TRABAJO, EQUIPO!', cx(b, 'BUEN TRABAJO, EQUIPO!', 2), 4, 2, C.white, t, 0.1, 20)
  if (t > 0.7) art(b, ICONS.target, x, y + ((7 * k - 12 * ik) >> 1), ik, { g: C.bG, w: C.white })
  text(b, n, x + 12 * ik + gap, y, k, C.bG)
  text(b, unit, x + 12 * ik + gap + nw + 6, y + 7 * k - 7, 1, mul(C.bLav, ease((t - 1.2) / 0.5)))
  const foot = isPast(data) ? whenOf(e, data) : 'VAMOLA!!!'
  text(b, foot, cx(b, foot, 1), 54, 1, mul(C.bLav, ease((t - 2) / 0.5)))
}

// EL RÉCORD DE UN MES (de solicitudes o de ventas), como momento: el fuego y la cifra con la que se rompió, con el récord
// que superó.
function monthRecordCheer(b, t, data, e, unit = 'SOLICITUDES') {
  const gold = (i) => mix(C.yellow, [255, 236, 170], (Math.sin(t * 5 - i * 0.5) + 1) / 2)
  sparkles(b, t, 24, mul(C.yellow, 0.8))
  const title = isPast(data) ? 'FUE MES RECORD!' : 'MES RECORD!'
  const tx = cx(b, title, 3), fl = (t * 8 | 0) % 2
  const fire = { r: [255, 80, 30], o: fl ? [255, 150, 40] : [255, 200, 60], y: fl ? C.yellow : [255, 150, 40] }
  if (t > 0.3) { art(b, ICONS.fire, tx - 28, 4, 2, fire); art(b, ICONS.fire, tx + tw(title, 3) + 4, 4, 2, fire) }
  wave(b, title, tx, 6, 3, gold, t, 2)
  const full = `${fmt(e.count)} ${unit}`, n = `${fmt(e.count * ease((t - 0.4) / 1.4))} ${unit}`
  text(b, n, cx(b, full, 2), 32, 2, C.white)
  const f = `${(e.text || '').toUpperCase()} · ${whenOf(e, data)}`
  text(b, f, cx(b, f, 1), 54, 1, mul(C.gray, ease((t - 1.6) / 0.5)))
}

// El corte de una primera venta por e-commerce: el comercio y la plataforma, con su hora o su fecha.
function ecomFirst(b, t, data, e) {
  const when = whenOf(e, data)
  milestoneCard(b, t, { accent: KIND_COLOR.ecommerce, icon: 'cart', kicker: `${isPast(data) ? 'ASI FUE SU ' : ''}PRIMERA VENTA POR ECOMMERCE`, name: fitName(b, e.merchant).name, foot: `${(e.lender || '').toUpperCase()} · ${when}` })
}

// LOS TOPES (Miguel, 2026-11-27: «felicitar en topes como 100, 1.000, 10.000, 50.000…»): confeti, la cifra y cuándo.
function milestoneCheer(b, t, data, e) {
  // sin «ese día llegamos al tope» ni «desde el primer crédito» (Miguel, 2026-11-28: «quitar el ruido, para aprovechar
  // el espacio»): la fecha de abajo ya dice cuándo, y un tope es siempre de toda la historia
  topParty(b, t, data, e, { accent: KIND_COLOR.milestone, bursts: 7, kicker: 'FELICITACIONES, EQUIPO!', unit: 'VENTAS' })
}

// EL TOPE DE UN COMERCIO (Miguel, 2026-11-27: «topes por comercios»): el comercio, a cuántas ventas llegó y cuándo.
function merchantCheer(b, t, data, e) {
  topParty(b, t, data, e, { accent: KIND_COLOR.merchantTop, bursts: 5, kicker: `FELICITACIONES, ${shortName(e.merchant, 40)}!`, unit: 'VENTAS' })
}

// EL TOPE DE UNA ENTIDAD (Miguel, 2026-11-27: «sigue mirando cuáles más encajan como momentos»): como el de un
// comercio, en celeste.
function lenderCheer(b, t, data, e) {
  topParty(b, t, data, e, { accent: KIND_COLOR.lenderTop, bursts: 5, kicker: `FELICITACIONES, ${shortName(e.lender, 40)}!`, unit: 'VENTAS' })
}

// EL MES RÉCORD DE UN COMERCIO: el comercio en grande con el fuego, a cuántas ventas llegó ese mes y el récord que
// superó. El texto del evento es «noviembre · supera las 88 de oct 2026».
function merchantRecordCard(b, t, data, e) {
  const [month, beat] = (e.text || '').split(' · '), prev = (beat || '').match(/[\d.]+/)?.[0]
  const when = whenOf(e, data)
  milestoneCard(b, t, { accent: KIND_COLOR.merchantRecord, icon: 'trophy', kicker: isPast(data) ? `SU PRIMER MES CON ${fmt(e.count)} VENTAS · ${when}` : `PRIMER MES CON ${fmt(e.count)} VENTAS! · ${when}`, name: fitName(b, e.merchant).name, foot: `${fmt(e.count)} VENTAS EN ${(month || '').toUpperCase()}${prev ? ` · SU MEJOR MES ERA ${prev}` : ''}` })
}

// UNA NUEVA ALIANZA: la entidad que empezó a vender en ese comercio.
function allianceCard(b, t, data, e) {
  milestoneCard(b, t, { accent: KIND_COLOR.alliance, icon: 'hand', kicker: `${isPast(data) ? 'ASI FUE LA ' : ''}PRIMERA VENTA DE ${shortName(e.lender || '', 30)} EN`, name: fitName(b, e.merchant).name, foot: `NUEVA ALIANZA · ${whenOf(e, data)}` })
}

// LOS TOPES DE LA APP (Miguel, 2026-11-27): confeti, a cuántas compras desde la app se llegó y cuándo.
function appCheer(b, t, data, e) {
  topParty(b, t, data, e, { accent: KIND_COLOR.appTop, bursts: 6, kicker: 'FELICITACIONES, EQUIPO!', unit: 'COMPRAS EN LA APP' })
}

// FONDOS Y MOMENTOS (Miguel, 2026-11-27: «debe haber dos cosas: fondos de pantalla que no cambian, como las solicitudes
// en vivo o el reloj, y los momentáneos, como los topes cuando se cumple una meta; así podemos cambiar los fijos y
// agregarles los momentáneos»).
//   - Un FONDO es un panel que se puede dejar siempre en la pantalla.
//   - Un MOMENTO es un panel que aparece un rato cuando pasa algo y se va: tiene `moment` (qué evento lo dispara, cuántos
//     segundos dura y cómo se dibuja ese evento). Suelto, muestra el último.
//   - Una MEZCLA es un fondo más los momentos que lo cortan. Se guardan en el servidor (`/api/mixes`) y se arman con
//     `buildChannel`.

// La primera compra desde la app de un comercio, como momento.
function appFirst(b, t, data, e) {
  milestoneCard(b, t, { accent: KIND_COLOR.app, icon: 'phone', kicker: `${isPast(data) ? 'ASI FUE SU ' : ''}PRIMERA COMPRA EN LA APP`, name: fitName(b, e.merchant).name, foot: whenOf(e, data) })
}
const MILESTONE_DEFS = {
  'first-disb-merchant': { type: 'first_sale.merchant', seconds: 12, cut: (b, t, data, e) => firstSale(b, t, data, 'first_sale.merchant', 'PRIMERA VENTA DE UN COMERCIO', e) },
  'first-disb-lender': { type: 'first_sale.lender', seconds: 12, cut: (b, t, data, e) => firstSale(b, t, data, 'first_sale.lender', 'PRIMERA VENTA DE UNA ENTIDAD', e) },
  'first-ecommerce': { type: 'first_ecommerce', seconds: 12, cut: (b, t, data, e) => ecomFirst(b, t, data, e) },
  'first-app': { type: 'first_app', seconds: 12, cut: (b, t, data, e) => appFirst(b, t, data, e) },
  'milestones': { type: 'milestone', seconds: 15, cut: (b, t, data, e) => milestoneCheer(b, t, data, e) },
  'merchant-milestones': { type: 'merchant_milestone', seconds: 12, cut: (b, t, data, e) => merchantCheer(b, t, data, e) },
  'lender-milestones': { type: 'lender_milestone', seconds: 12, cut: (b, t, data, e) => lenderCheer(b, t, data, e) },
  'merchant-month-record': { type: 'merchant_month_record', seconds: 12, cut: (b, t, data, e) => merchantRecordCard(b, t, data, e) },
  'alliance': { type: 'alliance', seconds: 12, cut: (b, t, data, e) => allianceCard(b, t, data, e) },
  'app-milestones': { type: 'app_milestone', seconds: 15, cut: (b, t, data, e) => appCheer(b, t, data, e) },
  'team': { type: 'request_milestone', seconds: 12, cut: (b, t, data, e) => teamCheer(b, t, data, e) },
  'record': { type: 'month_record', seconds: 15, cut: (b, t, data, e) => monthRecordCheer(b, t, data, e) },
  'month-sales-record': { type: 'month_sales_record', seconds: 15, cut: (b, t, data, e) => monthRecordCheer(b, t, data, e, 'VENTAS') },
  'sales-month-milestones': { type: 'sales_month_milestone', seconds: 15, cut: (b, t, data, e) => salesMonthCheer(b, t, data, e) },
  'amount-month-milestones': { type: 'amount_month_milestone', seconds: 15, cut: (b, t, data, e) => amountMonthCheer(b, t, data, e) },
  'first-city': { type: 'first_city', seconds: 12, cut: (b, t, data, e) => cityFirst(b, t, data, e) },
  'collect-milestones': { type: 'collect_milestone', seconds: 15, cut: (b, t, data, e) => collectCheer(b, t, data, e) },
  'paid-milestones': { type: 'paid_milestone', seconds: 15, cut: (b, t, data, e) => paidCheer(b, t, data, e) },
  'day-record': { type: 'record', seconds: 15, cut: (b, t, data, e) => recordCheer(b, t, data, e) },
  'daily-level': { type: 'daily_level', seconds: 15, cut: (b, t, data, e) => levelCheer(b, t, data, e) },
}
// LAS HISTORIAS (Miguel, 2026-11-28: «agregar uno que se llame historias: si estamos en 2026, decir "en marzo se cumplió
// la meta de…"»). Un programa que cuenta lo que ya pasó, una historia cada 8 s, sin interrumpir: «Así va 2026» (los
// hitos del año), «Hace un año» (lo de ese mismo día, un año antes) y «Así empezó» (el primero de cada clase). Las arma
// el servidor (tempo/server/stories.go). La que toca sale del reloj de verdad, no del rato en pantalla: cada vez que la
// parrilla vuelve a Historias, sigue con la siguiente en vez de empezar de nuevo.
const STORY_MS = 8000
const STORY_KINDS = {
  year: { color: [255, 205, 60], head: (s, d) => `ASI VA ${d.getFullYear()} · ${MONTHS[new Date(s.at).getMonth()]}` },
  ago: { color: [150, 160, 255], head: (s) => { const x = new Date(s.at); return `HACE UN AÑO · ${x.getDate()} ${MON(x)} ${x.getFullYear()}` } },
  origin: { color: [110, 235, 120], head: (s) => { const x = new Date(s.at); return `ASI EMPEZO · ${MON(x)} ${x.getFullYear()}` } },
}
function storyList(data) {
  const st = data?.stories
  if (!st) return null
  return [...(st.year || []).map((s) => ({ ...s, part: 'year' })), ...(st.ago || []).map((s) => ({ ...s, part: 'ago' })), ...(st.origin || []).map((s) => ({ ...s, part: 'origin' }))]
}
// parte una frase en líneas de hasta `max` letras, sin cortar palabras
function wrapWords(s, max) {
  const lines = []
  let cur = ''
  for (const w of s.split(' ')) {
    if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) lines.push(cur)
  return lines
}
function drawStory(b, t, s, i, n, data) {
  const k = STORY_KINDS[s.part], A = k.color
  const fade = Math.min(1, t / 0.4, Math.max(0, (STORY_MS / 1000 - t) / 0.5))
  const col = (c, f = 1) => mul(c, fade * f)
  rect(b, 0, 0, b.w, 1, col(A, 0.6)); rect(b, 0, b.h - 1, b.w, 1, col(A, 0.6))
  const kick = k.head(s, new Date(nowOf(data)))
  const kw = tw(kick, 1) + 12, kx = (b.w - kw) >> 1
  rect(b, kx, 3, kw, 9, col(A, 0.25)); text(b, kick, kx + 6, 4, 1, col(A))
  const title = (s.title || '').toUpperCase()
  const lines = tw(title, 2) <= b.w - 8 ? [title] : wrapWords(title, Math.floor((b.w - 8) / 12)).slice(0, 2)
  const y0 = lines.length === 1 ? 24 : 17
  lines.forEach((l, j) => typed(b, l, cx(b, l, 2), y0 + j * 16, 2, col(WHITE), t, 0.3 + j * 0.8, 22))
  const d = new Date(s.at)
  const foot = `EL ${d.getDate()} DE ${MONTHS[d.getMonth()]} DE ${d.getFullYear()} · ${i + 1}/${n}`
  text(b, foot, cx(b, foot, 1), 54, 1, col(C.bLav, ease((t - 1.2) / 0.5)))
}
PANELS.push({ id: 'stories', label: 'Historias', tier: 1,
  desc: 'Lo que ya pasó, contado con su fecha, una historia cada 8 segundos: «Así va el año» (los hitos del año), «Hace un año» (lo de ese mismo día, un año antes) y «Así empezó» (el primero de cada clase). En la parrilla de un canal sigue donde quedó cada vez que vuelve.',
  draw(b, t, data) {
    const list = storyList(data)
    if (!list || (!list.length && !data?.milestones?.length)) return pfLoading(b, data) // recién arrancado: los hitos todavía cargan
    if (!list.length) { head(b, 'HISTORIAS', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNA'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
    const now = performance.now(), i = Math.floor(now / STORY_MS) % list.length
    drawStory(b, (now % STORY_MS) / 1000, list[i], i, list.length, data)
  } })

// LOS HITOS DE ALCANCE (Miguel, 2026-11-28: «sigue buscando más hitos que valga la pena celebrar»): clientes, plata
// colocada, el mes récord en plata, comercios y ciudades que ya vendieron, y comercios y entidades vendiendo en un mismo
// mes. Cada uno pasa una vez en la historia (tempo/server/reach.go). La fiesta es la de los topes, con su unidad.
const REACH = [
  { id: 'client-milestones', type: 'client_milestone', label: 'Tope de clientes', color: [255, 205, 60], unit: 'CLIENTES', who: () => '',
    desc: 'La persona número 1.000, 5.000, 10.000, 25.000 y cada 25.000 en recibir su primer crédito: en el momento de ese desembolso.' },
  { id: 'amount-milestones', type: 'amount_milestone', label: 'Tope de plata colocada', color: [110, 235, 120], unit: 'MILLONES', who: () => 'COLOCADOS',
    desc: 'El total desembolsado desde el origen pasa $1.000 M, $5.000 M, $10.000 M, $25.000 M y cada $50.000 M: en la venta que lo hizo pasar.' },
  { id: 'merchant-count', type: 'merchant_count', label: 'Tope de comercios', color: [255, 150, 60], unit: 'COMERCIOS', who: (e) => shortName(e.merchant || '', 34).toUpperCase(),
    desc: 'El comercio número 10, 25, 50, 100, 150, 200… en hacer su primera venta con CreditOp, con su nombre.' },
  { id: 'city-count', type: 'city_count', label: 'Tope de ciudades', color: [255, 150, 210], unit: 'CIUDADES', who: (e) => shortName(e.merchant || '', 34).toUpperCase(),
    desc: 'La ciudad número 10, 25, 50, 75, 100, 150… con una venta, con su nombre.' },
  { id: 'active-merchants', type: 'active_merchants', label: 'Nivel de comercios activos', color: [255, 120, 50], unit: 'COMERCIOS', who: (e) => `VENDIENDO EN ${(e.text || '').toUpperCase()}`,
    desc: 'La primera vez que un mes tuvo 10, 25, 50, 75, 100… comercios con al menos una venta.' },
  { id: 'active-lenders', type: 'active_lenders', label: 'Nivel de entidades activas', color: [70, 200, 240], unit: 'ENTIDADES', who: (e) => `CON VENTAS EN ${(e.text || '').toUpperCase()}`,
    desc: 'La primera vez que un mes tuvo 10, 25, 50, 75, 100… entidades con al menos una venta.' },
]
// un solo encabezado, en vivo y en el pasado: la fecha de abajo ya dice cuándo (Miguel, 2026-11-28: «quitar el ruido»)
const reachCheer = (r) => (b, t, data, e) => topParty(b, t, data, e, { accent: r.color, bursts: 7, kicker: 'FELICITACIONES, EQUIPO!', unit: r.unit, who: r.who(e) })
for (const r of REACH) {
  PANELS.push({ id: r.id, label: r.label, tier: 1, desc: r.desc,
    draw(b, t, data) {
      if (!data?.milestones) return pfLoading(b, data)
      const e = data.milestones.find((x) => x.type === r.type)
      if (!e) { head(b, r.label.toUpperCase(), C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
      reachCheer(r)(b, t, data, e)
    } })
  MILESTONE_DEFS[r.id] = { type: r.type, seconds: 15, cut: reachCheer(r) }
}
// EL MES RÉCORD EN PLATA: el de los récords de mes, en millones, con el récord que superó
PANELS.push({ id: 'month-amount-record', label: 'Récord del mes en plata', tier: 1,
  desc: 'El mes con más plata vendida de la historia, en el momento de la venta que pasó al mejor mes anterior, con el récord que superó.',
  draw(b, t, data) {
    if (!data?.milestones) return pfLoading(b, data)
    const e = data.milestones.find((x) => x.type === 'amount_month_record')
    if (!e) { head(b, 'RECORD DE PLATA EN UN MES', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNO'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
    monthRecordCheer(b, t, data, e, 'MILLONES')
  } })
MILESTONE_DEFS['month-amount-record'] = { type: 'amount_month_record', seconds: 15, cut: (b, t, data, e) => monthRecordCheer(b, t, data, e, 'MILLONES') }
for (const p of PANELS) if (MILESTONE_DEFS[p.id]) p.milestone = MILESTONE_DEFS[p.id]
// LOS MOMENTOS, POR DE QUIÉN HABLAN (Miguel, 2026-11-27: «agrupalos por entidades, comercios, e-commerce…»)
// LOS MOMENTOS QUE NO SON HITOS (Miguel, 2026-11-28: «que lo que se muestre sea realmente algo que celebrar; quita los
// que no sean hitos»). Lo del día a día —primeras ventas de comercio, entidad, ciudad, app y e-commerce, las alianzas y
// los topes de cada mes, que vuelven todos los meses— salió del sidebar, de las mezclas y de la línea de tiempo (el
// servidor ya no los manda como hitos: tempo/server/levels.go). Los paneles siguen en el código por si vuelven.
export const RETIRED_MILESTONES = new Set(['first-disb-merchant', 'first-disb-lender', 'alliance', 'first-city', 'first-app', 'first-ecommerce',
  'team', 'sales-month-milestones', 'amount-month-milestones', 'paid-milestones', 'collect-milestones'])
// LAS FAMILIAS DE HITOS (Miguel, 2026-11-28): un TOPE es una cifra redonda de toda la historia, un RÉCORD supera al
// mejor de antes y un NIVEL es el ritmo que sube de escalón. Un hito nuevo entra en la que le toca por esa regla.
export const MILESTONE_GROUPS = [
  { id: 'totals', title: 'Topes', desc: 'Una cifra redonda de toda la historia.',
    ids: ['milestones', 'client-milestones', 'amount-milestones', 'merchant-count', 'city-count', 'app-milestones', 'merchant-milestones', 'lender-milestones'] },
  { id: 'records', title: 'Récords', desc: 'Supera al mejor de antes.',
    ids: ['day-record', 'month-sales-record', 'month-amount-record', 'record', 'merchant-month-record'] },
  { id: 'levels', title: 'Niveles', desc: 'El ritmo sube de escalón.',
    ids: ['daily-level', 'active-merchants', 'active-lenders'] },
]
// los datos de ejemplo de cada plantilla: nombres genéricos, no un hito que pasó
const MILESTONE_SAMPLE = {
  'first_sale.merchant': { merchant: 'Comercio', lender: 'Entidad' }, 'first_sale.lender': { lender: 'Entidad', merchant: 'Comercio' },
  first_ecommerce: { merchant: 'Comercio', lender: 'Woocommerce' }, first_app: { merchant: 'Comercio' },
  milestone: { count: 1000 }, merchant_milestone: { merchant: 'Comercio', count: 1000 }, lender_milestone: { lender: 'Entidad', count: 1000 },
  merchant_month_record: { merchant: 'Comercio', count: 101, text: 'noviembre · supera las 100 de oct 2026' }, alliance: { merchant: 'Comercio', lender: 'Entidad' }, app_milestone: { count: 100 },
  record: { count: 1000, text: 'supera las 999 del día anterior' },
  daily_level: { count: 500, text: 'antes 400 al día · oct 2025' },
  client_milestone: { count: 100000 }, amount_milestone: { count: 300000 }, amount_month_record: { count: 16641, text: 'supera los $15.730 M de sep 2026' },
  merchant_count: { count: 200, merchant: 'Comercio' }, city_count: { count: 100, merchant: 'Ciudad' }, active_merchants: { count: 75, text: 'noviembre 2026' }, active_lenders: { count: 50, text: 'agosto 2026' },
  paid_milestone: { count: 100, text: 'noviembre' },
  sales_month_milestone: { count: 1000, text: 'noviembre' }, amount_month_milestone: { count: 10000, text: 'noviembre' },
  first_city: { merchant: 'Ciudad', lender: 'Comercio' }, collect_milestone: { count: 1000, text: 'noviembre' },
  request_milestone: { count: 30000, text: 'noviembre' }, month_record: { count: 35141, text: 'supera las 35.140 de oct 2026' },
  month_sales_record: { count: 11378, text: 'supera las 11.377 de nov 2025' },
}
// LA PLANTILLA DE UN MOMENTO (Miguel, 2026-11-27: «el sidebar derecho muestra las posibles tarjetas, no las que se
// registran: como los templates»): cómo corta la pantalla cuando llega un hito de esa clase, siempre con datos de
// ejemplo. Se repite: el corte entero y un segundo de pausa.
export function milestonePreview(p) {
  const m = p.milestone
  return {
    id: `preview-${p.id}`, label: p.label,
    draw(b, t, data) {
      const e = { type: m.type, at: new Date(nowOf(data)).toISOString(), ...MILESTONE_SAMPLE[m.type] }
      const loop = m.seconds + 1, tt = t % loop
      if (tt > m.seconds) return
      m.cut(b, tt, data, e)
    },
  }
}
// la primera compra en la app, suelta: la última hasta ese momento (de los hitos, así viaja con la línea de tiempo)
const firstAppPanel = PANELS.find((p) => p.id === 'first-app')
delete firstAppPanel.live
firstAppPanel.desc = 'La primera compra hecha desde la app en un comercio (los créditos CreditopX que nacieron de canjear el código de la app): la más reciente hasta ese momento, con el día. Como momento, corta la pantalla cuando pasa.'
firstAppPanel.draw = (b, t, data) => {
  if (!data?.milestones) return pfLoading(b, data)
  const e = data.milestones.find((x) => x.type === 'first_app')
  if (!e) { head(b, 'PRIMERA COMPRA EN LA APP', C.hNeg, null, C.gray, t); const msg = 'TODAVIA NINGUNA'; text(b, msg, cx(b, msg, 2), 28, 2, C.bLav); return }
  appFirst(b, t, data, e)
}
export const isMilestone = (p) => !!p?.milestone

// UNA MEZCLA, tal como corre. Muestra el fondo y, cuando pasa algo de sus momentos, CORTA unos segundos y vuelve, como la
// pantalla de verdad. Lo que dispara un corte:
//   - al reproducir (en vivo o con la línea de tiempo andando), que el reloj del tablero pase la hora del hito;
//   - que llegue un hito nuevo y reciente: los datos llegan un poco después que el reloj (en vivo, hasta un minuto; al
//     reproducir rápido, el pedido del momento tarda y en ese rato pasan minutos u horas), así que su hora ya pasó;
//   - al saltar en la línea de tiempo (arrastrar o tocar una marca), caer hasta 3 minutos después de un hito.
// El corte dura `seconds` segundos de verdad, a cualquier velocidad de la línea de tiempo. Al abrirla no corta.
const CUT_JUMP = 15 * 60e3, CUT_NEAR = 3 * 60e3, CUT_FRESH = 2 * 3600e3
const evKey = (e) => `${e.type}|${e.at}|${e.lender || ''}|${e.merchant || ''}`
// el momento de una clase de hito (la marca bajo el mouse), para mostrarlo encima de cualquier panel
export function milestoneOf(type) { return PANELS.find((p) => isMilestone(p) && !RETIRED_MILESTONES.has(p.id) && p.milestone.type === type)?.milestone || null }

// LA PRIORIDAD DE LOS MOMENTOS (Miguel, 2026-11-28: «si se pisan, que aparezca primero uno y luego el que quedó
// pendiente, asignándoles tiempos»). Si caen varios a la vez, o llega uno mientras se muestra otro, hacen fila: sale el de
// mayor prioridad (1 alta, 2 media, 3 baja) y, a igual prioridad, el que pasó antes. Ninguno interrumpe al que se está
// mostrando; un salto en la línea de tiempo sí vacía la fila. La prioridad y los segundos se eligen por momento en el
// sidebar de las mezclas; éstos son los de fábrica.
export const PRIORITY_LABEL = { 1: 'Alta', 2: 'Media', 3: 'Baja' }
export const MILESTONE_SECONDS = [6, 8, 10, 12, 15, 20, 30]
const DEFAULT_PRIORITY = {
  milestones: 1, 'daily-level': 1, 'day-record': 1, record: 1, 'month-sales-record': 1, 'client-milestones': 1, 'amount-milestones': 1, 'month-amount-record': 1,
  'merchant-milestones': 3, 'merchant-month-record': 3,
}
export const milestonePriority = (def, id) => def?.priority?.[id] ?? DEFAULT_PRIORITY[id] ?? 2
export const milestoneSeconds = (def, id) => def?.seconds?.[id] ?? MILESTONE_DEFS[id]?.seconds ?? 12

// LOS FONDOS QUE ROTAN, COMO CANALES DE TV (Miguel, 2026-11-28: «que las mezclas funcionen como los canales de
// televisión: estaban dando una novela y pum, una propaganda, que son los momentos. Hay fondos que se quedan estáticos
// porque en CreditOp pasan pocas operaciones: cuando el fondo lleva 5 o 10 segundos sin cambiar, cambiamos de canal a
// otro más dinámico, los sapitos o los Qs que suben y bajan, encadenándolos de forma orgánica, que se pueda leer y no
// canse»). El fondo principal de la mezcla es el canal 1. La regla:
//   - en el principal: si no llegó nada nuevo (ni una solicitud ni una venta) en `lineupIdleSec` (10 s de fábrica) y ya
//     lleva `lineupMinSec` (25 s), cambia al siguiente de la rotación;
//   - en otro canal: a los `lineupMinSec`, si mientras tanto llegó algo, vuelve al principal (ahí está la acción); si
//     no, sigue al siguiente, y la vuelta termina otra vez en el principal.
// El cambio es un zapping de 0,7 s: estática con el número y el nombre del canal, como un televisor. Un momento (un hito)
// gana siempre, en cualquier canal; al terminar, el canal vuelve a contar su tiempo.
// LA TARJETA DEL SUCESO: «AHORA» y lo que pasó, en grande, antes del panel de la propaganda (Miguel, 2026-11-28: «un
// acumulado y de repente, ¡pum!»; sin esto, Suben y bajan salía porque Addi dobló su normal y no lo decía). El texto viene
// de tempo/server/promos.go; si trae «:», lo de antes va arriba y lo de después abajo.
function whyCard(b, t, why) {
  const [a, z] = why.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(': ')
  const lines = z ? [a, z] : [a], pop = ease(t / 0.5)
  sparkles(b, t, 18, mul(C.bLG, 0.7))
  const tag = 'AHORA', tw0 = tw(tag, 1) + 10
  rect(b, (b.w - tw0) >> 1, 4, tw0, 9, mul(C.bG, 0.35 * pop)); text(b, tag, ((b.w - tw0) >> 1) + 5, 5, 1, mul(C.bLG, pop))
  lines.forEach((s, i) => {
    const k = tw(s, 2) <= b.w - 8 ? 2 : 1, y = (lines.length === 1 ? 28 : 20 + i * 20) + (k === 1 ? 4 : 0)
    typed(b, s, cx(b, s, k), y, k, i === 0 ? WHITE : C.bLG, t, 0.3 + i * 0.7, 40)
  })
}
function withWhy(p, why) {
  const lead = AD_WHY_MS / 1000, mixT = 0.5
  return { id: p.id, label: p.label, draw(b, t, data) {
    if (t < lead - mixT) return whyCard(b, t, why)
    if (t >= lead) return p.draw(b, t - lead + mixT, data)
    const card = makeBuf(b.w, b.h); whyCard(card, t, why); p.draw(b, t - lead + mixT, data)
    const f = (t - (lead - mixT)) / mixT
    for (let i = 0; i < b.d.length; i++) b.d[i] = card.d[i] + (b.d[i] - card.d[i]) * f
  } }
}

// LA TV: LA PROGRAMACIÓN FIJA, POR RELOJ (Miguel, 2026-11-28: «como si cambiáramos de canal cada cierto tiempo, le damos
// un tiempo a cada canal, y en la línea de tiempo se ven secciones de color de lo que se está mostrando»). A diferencia de
// la parrilla (que cambia cuando no pasa nada y por eso no se puede dibujar de antemano), la TV turna sus programas en
// orden, cada uno sus minutos, y la vuelta arranca a la medianoche: a cualquier hora se sabe qué sale, la barra pinta sus
// franjas y el mouse sobre la barra muestra el programa de ese momento. Un hito o un boletín la cortan igual.
export const TV_MINUTES = [1, 2, 3, 5, 10, 15, 30, 60]
export function tvSlotAt(tv, ms) {
  const cycle = tv.reduce((n, s) => n + s.minutes, 0) * 60e3
  if (!cycle) return null
  const midnight = new Date(ms).setHours(0, 0, 0, 0), into = ms - midnight, round = Math.floor(into / cycle)
  let t = into - round * cycle
  for (let i = 0; i < tv.length; i++) {
    const len = tv[i].minutes * 60e3
    if (t < len) return { i, key: `${midnight}|${round}|${i}`, start: ms - t, end: ms - t + len }
    t -= len
  }
  return { i: tv.length - 1, key: `${midnight}|${round}|${tv.length - 1}`, start: ms, end: ms }
}
export const LINEUP_IDLE = [5, 10, 20, 30, 60]
export const LINEUP_MIN = [15, 25, 40, 60, 120]
const ZAP_MS = 700, TV_FADE_MS = 1200
// las propagandas de la TV: cuánto duran, cada cuántos cambios de canal sale una de reloj, cuánto descansa una misma y
// cuánto espera un suceso antes de vencer
const AD_MS = 12e3, AD_WHY_MS = 3500, AD_EVERY = 6, AD_REST = 20 * 60e3, AD_STALE = 15 * 60e3
export const AD_CLOCK = ['stories', 'industries', 'lender-mix', 'amounts', 'industry-conversion', 'concentration', 'ranking', 'cascade', 'speed', 'top-merchants', 'collections-month', 'race', 'growth', 'sky']
export const AD_EVENTS = [['biggest-sale', 'entra una venta más grande que todas las de hoy (desde la venta 21)'], ['race-today', 'cambia la entidad que va primera'], ['movers', 'alguien dobla su normal con 10 ventas o más'], ['week-heat', 'cierra la mejor hora de la semana'], ['month-days', 'hoy pasa a ser el mejor día del mes'],
  ['top-cities', 'cambia la ciudad que va primera'], ['preapproved', 'CreditopX llega a otras 100 personas preaprobadas'], ['paid-off', 'un crédito llega a paz y salvo'],
  ['comeback', 'vende alguien que no vendía hace 7 días o más'], ['heartbeat', 'una ráfaga: 8 ventas en 10 minutos'], ['day-forecast', 'hoy ya vendió lo de un día normal entero']]
function channelZap(b, f, n, label) {
  const seed = Math.floor(f * 14)
  for (let y = 0; y < b.h; y++) {
    const band = Math.abs(((y / b.h) + f * 1.6) % 1 - 0.5) < 0.06
    for (let x = 0; x < b.w; x += 1) {
      const v = hash(x * 7.13 + y * 131.7 + seed * 977)
      if (v > 0.55) { const g = (band ? 150 : 70) * v; px(b, x, y, [g, g, g * 1.05]) }
    }
  }
  const osd = `${n} · ${label}`.toUpperCase()
  const w = tw(osd, 2) + 16, x0 = (b.w - w) >> 1
  rect(b, x0, 22, w, 20, [8, 10, 14])
  text(b, osd, x0 + 8, 25, 2, [120, 235, 140])
}
// lo que cambia cuando pasa algo en CreditOp: cuántos eventos hay y el último
function activitySig(data) {
  const evs = data?.events
  if (!evs?.length) return '0'
  let top = 0
  for (const e of evs) if ((e.seq || 0) > top) top = e.seq
  return `${evs.length}|${top}|${evs[0]?.at || ''}`
}

export function buildChannel(def) {
  const st = { last: null, seen: null, cut: null, cutStart: 0, segStart: 0, jump: null, bulletin: null, pinKey: null, pinStart: 0, queue: [], promoSeen: null, promoQ: [], adLast: {}, ad: null, scene: null, from: null, ch: 0, chStart: 0, sig: null, changed: 0, zap: -1e9 }
  const byId = (id) => PANELS.find((p) => p.id === id)
  // los PROGRAMADOS: un panel que corta el fondo cada tantos minutos, en horas fijas del reloj del tablero (así también
  // salen al reproducir la línea de tiempo). Un hito gana sobre un programado, y un programado no frena el play.
  const bulletins = (def.bulletins || []).filter((s) => !s.off).map((s) => ({ ...s, p: byId(s.panel) })).filter((s) => s.p?.draw && !isMilestone(s.p) && !s.p.channel)
  const cuts = (def.milestones || []).filter((id) => !RETIRED_MILESTONES.has(id)).map(byId).filter(isMilestone)
  const base = byId(def.program) || byId('today-sales')
  // los canales: el principal y los que rotan (sólo fondos con datos)
  const chans = [base, ...(def.lineup || []).filter((id) => id !== base.id).map(byId).filter((p) => p?.draw && !p.external && !isMilestone(p) && !p.channel)]
  const idleMs = (def.lineupIdleSec || 10) * 1000, minMs = (def.lineupMinSec || 25) * 1000
  // la TV, si el canal la tiene: sus programas por reloj en vez de la parrilla
  const tv = (def.tv || []).map((s) => ({ ...s, p: byId(s.program) })).filter((s) => s.p?.draw && !s.p.channel && !isMilestone(s.p) && s.minutes > 0)
  return {
    id: def.id, label: def.label, tier: 0, channel: true, program: base.id, live: base.live,
    tv: tv.map((s) => ({ program: s.program, minutes: s.minutes, label: s.p.label })), // la programación, para las franjas de la barra
    desc: tv.length
      ? `La TV turna ${tv.length} canales por reloj (una vuelta de ${tv.reduce((n, s) => n + s.minutes, 0)} minutos). En cada cambio de canal puede entrar una propaganda de 12 segundos, por un suceso del día o por reloj, y la última hora corta lo que esté saliendo cuando pasa algo grande.`
      : `Programa principal: ${base.label}${chans.length > 1 ? `. Parrilla: ${chans.slice(1).map((c) => c.label).join(', ')} (se turnan cuando no pasa nada)` : ''}. ${cuts.length ? `Hitos: ${cuts.map((c) => c.label).join(', ')}.` : 'Sin hitos todavía.'} En la línea de tiempo, cada hito corta en el momento en que pasó.`,
    chain: [base.id, ...cuts.map((c) => c.id)],
    // cuánto le falta al corte que se está mostrando (ms); la línea de tiempo detiene el play mientras tanto
    // (con los que esperan en la fila)
    cutRemaining: () => (st.cut ? Math.max(0, st.cut.secs * 1000 - (performance.now() - st.cutStart)) : 0) + st.queue.reduce((n, q) => n + q.secs * 1000, 0),
    draw(b, t, data) {
      const now = nowOf(data), real = performance.now()
      // los hitos de esta mezcla, armados sólo cuando cambian los datos (antes, en cada cuadro: 20 veces por segundo)
      if (!st.evsOf || st.evsOf[0] !== data?.firsts || st.evsOf[1] !== data?.events || st.evsOf[2] !== data?.milestones) {
        st.evsOf = [data?.firsts, data?.events, data?.milestones]
        st.evs = [...(data?.firsts || []), ...(data?.events || []), ...(data?.milestones || [])].filter((e) => cuts.some((c) => c.milestone.type === e.type))
        st.evsNew = true
      }
      const evs = st.evs
      // lo ya visto se toma de los PRIMEROS datos: si se tomara antes de que lleguen (data null), al llegar todo hito de las
      // últimas 2 h parecería nuevo y la mezcla cortaría sola al abrirla
      if (!data) return base.draw(b, t, data)
      if (st.seen === null) { st.seen = new Set(evs.map(evKey)); st.segStart = real }
      // CON EL MOUSE SOBRE UNA MARCA (Miguel, 2026-11-28: «al pasar el mouse sobre un momento no me muestra el momento»):
      // el momento se muestra mientras el puntero siga ahí, sin los 12 s del corte ni la lógica de saltos, y aunque esa
      // clase de momento no esté en esta mezcla. Al salir, vuelve el fondo.
      const pin = data.pin
      const pinMilestone = pin && (cuts.find((c) => c.milestone.type === pin.type)?.milestone || milestoneOf(pin.type))
      if (pinMilestone) {
        if (st.pinKey !== evKey(pin)) { st.pinKey = evKey(pin); st.pinStart = real }
        for (const e of evs) st.seen.add(evKey(e))
        st.last = now; st.jump = null; st.cut = null; st.bulletin = null
        return pinMilestone.cut(b, (real - st.pinStart) / 1000, data, pin)
      }
      if (st.pinKey) { st.pinKey = null; st.segStart = real }
      const hits = []
      let jumpedNow = false
      if (st.last !== null) {
        const jumped = Math.abs(now - st.last) > CUT_JUMP || now < st.last - 1000
        // EL SALTO QUEDA ARMADO mientras la aguja siga quieta ahí (Miguel, 2026-11-27: «de derecha a izquierda se queda
        // pegado en el fondo»). Al ir hacia atrás, el estado en pantalla es el de un momento posterior, que trae sólo las
        // 3 primeras ventas más recientes de cada clase: el hito al que se saltó llega recién con el estado nuevo, y para
        // entonces la aguja ya no «saltó». Así corta cuando llega el dato, en las dos direcciones.
        if (jumped) { st.jump = now; jumpedNow = true }
        else if (st.jump !== null && now !== st.jump) st.jump = null
        for (const e of evs) {
          const a = at(e), fresh = st.evsNew && !st.seen.has(evKey(e))
          if (st.jump !== null) { if (now - a >= 0 && now - a <= CUT_NEAR) hits.push(e) }   // saltó cerca de un hito
          else if (a > st.last && a <= now) hits.push(e)                                     // el reloj pasó su hora
          else if (fresh && a <= now && now - a <= CUT_FRESH) hits.push(e)                   // llegó uno nuevo y reciente
        }
        if (hits.length) st.jump = null                                                      // un salto, un corte (o una fila)
      }
      if (st.evsNew) { for (const e of evs) st.seen.add(evKey(e)); st.evsNew = false }
      // al arrastrar la barra lejos, lo que se mostraba y lo que esperaba se van (no se quedan los segundos que les faltan)
      if (jumpedNow) {
        if (st.cut) { const d = now - at(st.cut.e); if (hits.length || d < 0 || d > CUT_NEAR) { st.cut = null; st.segStart = real } }
        st.queue = []
      }
      // a la fila, sin repetir lo que ya se muestra o ya espera
      for (const e of hits) {
        const k = evKey(e), c = cuts.find((x) => x.milestone.type === e.type)
        if (!c || (st.cut && evKey(st.cut.e) === k) || st.queue.some((q) => evKey(q.e) === k)) continue
        st.queue.push({ e, m: c.milestone, prio: milestonePriority(def, c.id), secs: milestoneSeconds(def, c.id) })
      }
      st.queue.sort((x, y) => x.prio - y.prio || at(x.e) - at(y.e))
      // un programado sale cuando el reloj, avanzando sin saltar, cruza su hora (:00, :10…); un salto lo suelta
      if (st.last !== null) {
        if (jumpedNow) st.bulletin = null
        else if (!st.bulletin && !st.cut && !st.queue.length) {
          const due = bulletins.find((s) => Math.floor(now / (s.everyMin * 60e3)) > Math.floor(st.last / (s.everyMin * 60e3)))
          if (due) st.bulletin = { s: due, start: real }
        }
      }
      st.last = now
      // terminó el que se mostraba: sale el siguiente de la fila, o vuelve el fondo desde su entrada
      if (st.cut && real - st.cutStart >= st.cut.secs * 1000) { st.cut = null; if (!st.queue.length) { st.segStart = real; st.chStart = real } }
      if (!st.cut && st.queue.length) { st.cut = st.queue.shift(); st.cutStart = real; st.bulletin = null }
      if (st.cut) return st.cut.m.cut(b, (real - st.cutStart) / 1000, data, st.cut.e)
      if (st.bulletin && real - st.bulletin.start < st.bulletin.s.seconds * 1000) return st.bulletin.s.p.draw(b, (real - st.bulletin.start) / 1000, data)
      if (st.bulletin) { st.bulletin = null; st.segStart = real; st.chStart = real }
      // LA TV: el programa que toca a esta hora; al pasar al siguiente (con el reloj andando, no saltando), el zapping
      if (tv.length) {
        const slot = tvSlotAt(tv, now)
        // SIN ZAPPING (Miguel, 2026-11-28: «quitar el ruido ese de cambio de canal: simplemente una transición del uno al
        // otro»): cada cambio de escena se funde durante TV_FADE_MS. Un salto en la línea de tiempo cambia de una.
        // LAS PROPAGANDAS ENTRAN EN EL CAMBIO DE CANAL (Miguel, ese día: «sí, dale, y vas probando y cuadrando»): al
        // terminar el turno de un canal sale UNA propaganda de AD_MS y después entra el canal siguiente. Cuál:
        //   - por suceso (`data.promos`, tempo/server/promos.go): la más vieja que espera, si pasó hace menos de
        //     AD_STALE y su panel no salió en los últimos AD_REST (para que la misma no se repita con cada venta);
        //   - si no hay ninguna, por reloj: una de AD_CLOCK cada AD_EVERY cambios de canal, turnándose.
        // Nunca corta un canal a la mitad: eso es de la última hora, que le gana a todo (corta antes de llegar acá).
        const promos = data.promos || []
        if (st.promoSeen == null) st.promoSeen = new Set(promos.map((x) => `${x.panel}|${x.at}`))   // al abrir no salen las viejas
        for (const x of promos) { const k = `${x.panel}|${x.at}`; if (!st.promoSeen.has(k)) { st.promoSeen.add(k); st.promoQ.push(x) } }
        if (st.tvKey !== slot.key) {
          const first = st.tvKey == null
          st.tvKey = slot.key
          if (first || jumpedNow) { st.scene = { p: tv[slot.i].p, start: real }; st.ad = null; st.from = null; st.promoQ = [] }
          else {
            st.promoQ = st.promoQ.filter((x) => now - at(x) <= AD_STALE)
            const k = st.promoQ.findIndex((x) => now - (st.adLast[x.panel] ?? -Infinity) >= AD_REST && byId(x.panel)?.draw)
            let ad = null
            let why = null
            if (k >= 0) { ad = byId(st.promoQ[k].panel); why = st.promoQ[k].text; st.promoQ.splice(k, 1) }
            else {
              const seq = Math.floor(now / 60e3 / Math.max(1, tv.reduce((n, s) => n + s.minutes, 0))) * tv.length + slot.i   // cambios desde el origen
              const clock = AD_CLOCK.map(byId).filter((x) => x?.draw)
              if (clock.length && seq % AD_EVERY === 0) ad = clock[Math.floor(seq / AD_EVERY) % clock.length]
            }
            st.from = st.scene; st.zap = real
            // la propaganda por suceso DICE POR QUÉ SALIÓ: primero una tarjeta con el suceso (AD_WHY_MS) y después el panel
            if (ad) { st.adLast[ad.id] = now; st.ad = { p: why ? withWhy(ad, why) : ad, start: real, ms: AD_MS + (why ? AD_WHY_MS : 0) }; st.scene = st.ad }
            else st.scene = { p: tv[slot.i].p, start: real }
          }
        }
        // terminó la propaganda: entra el canal que toca
        if (st.ad && real - st.ad.start >= st.ad.ms) { st.from = st.ad; st.ad = null; st.zap = real; st.scene = { p: tv[slot.i].p, start: real } }
        const f = (real - st.zap) / TV_FADE_MS
        if (f < 1 && st.from) {
          const old = makeBuf(b.w, b.h)
          st.from.p.draw(old, (real - st.from.start) / 1000, data)
          st.scene.p.draw(b, (real - st.scene.start) / 1000, data)
          const k = f * f * (3 - 2 * f)
          for (let i = 0; i < b.d.length; i++) b.d[i] = old.d[i] + (b.d[i] - old.d[i]) * k
          return
        }
        return st.scene.p.draw(b, (real - st.scene.start) / 1000, data)
      }
      // EL CANAL: el principal mientras haya novedades; si no, los que rotan
      const sig = activitySig(data)
      if (sig !== st.sig) { if (st.sig !== null) st.changed = real; st.sig = sig }
      if (!st.chStart) { st.chStart = real; st.changed = real }
      if (chans.length > 1 && real - st.chStart >= minMs) {
        const zapTo = (i) => { st.ch = i; st.chStart = real; st.segStart = real; st.zap = real }
        if (st.ch === 0) { if (real - st.changed >= idleMs) zapTo(1) }
        else zapTo(st.changed > st.chStart ? 0 : (st.ch + 1) % chans.length)
      }
      if (real - st.zap < ZAP_MS) { channelZap(b, (real - st.zap) / ZAP_MS, st.ch + 1, chans[st.ch].label.replace(/\s*\(.*\)/, '')); return }
      return chans[st.ch].draw(b, (real - st.segStart) / 1000, data)
    },
  }
}
