// LOS PANELES DEL TABLERO LED (la pared de 6 × 2 paneles P4: 384 × 64 LEDs, la versión 3 del artifact de la tarea #141),
// ordenados de lo que Tempo ya puede alimentar con su memoria hasta lo que pide otra fuente. Se sacan de a uno: el que
// tiene `draw` ya está hecho con datos reales; los demás dicen qué les falta.
//
// `draw(b, t, data)`: b es el búfer de 384 × 64, t los segundos desde que entró la escena y data lo que da la API de
// Tempo (`metrics.values` y lo demás del estado). Todo sale de la memoria: un panel nunca le pregunta a la base.
import { BILL, C, ICONS, art, bar, ease, fmt, head, mul, rect, rx, text, tw } from './engine.js'

export const TIERS = [
  { id: 1, title: 'Con la memoria de hoy', desc: 'Lo que Tempo ya trae cada minuto: solicitudes, ventas y montos del día.' },
  { id: 2, title: 'Con una consulta más', desc: 'Una lectura nueva a la base, a otro ritmo (cada 10 min o cada día).' },
  { id: 3, title: 'Cartera CreditopX', desc: 'Las tablas de cartera: pagos, cuotas, mora y cortes.' },
  { id: 4, title: 'Otra fuente', desc: 'Fuera de la base: monitoreo, Jira, las tiendas de apps o el equipo.' },
]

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
  { id: 'funnel', label: 'Solicitudes en vivo', tier: 1, need: 'Llevar los sapitos de la vista «Estanque» al tablero de 384 × 64.' },
  { id: 'first-disb-lender', label: 'Primera venta (entidad)', tier: 1, need: 'Mostrarse cuando la memoria saca un evento de primera venta de una entidad.' },
  { id: 'first-disb-merchant', label: 'Primera venta (comercio)', tier: 1, need: 'Igual, con la primera venta de un comercio.' },
  { id: 'today', label: 'Resumen del día', tier: 1, need: 'Solicitudes y ventas ya están; las descargas de la app y las aprobadas piden otra fuente.' },
  { id: 'disbursed', label: 'Desembolsos y meta', tier: 1, need: 'Las ventas del mes ya están; falta la meta del mes (forecast o un número cargado a mano).' },
  { id: 'idle', label: 'Hora y clima', tier: 1, need: 'La hora es local; el clima pide una API del tiempo.' },
  { id: 'brand', label: 'Marca', tier: 1, need: 'No pide datos: es el eslogan entre un mensaje y otro.' },

  // ── 2 · con una consulta más ──
  { id: 'ranking', label: 'Top de entidades', tier: 2, need: 'Las ventas del año por entidad (una consulta cada 10 min).' },
  { id: 'top-merchants', label: 'Top de comercios', tier: 2, need: 'Las ventas del año por comercio.' },
  { id: 'record', label: 'Récord', tier: 2, need: 'Las solicitudes por mes de toda la historia (una vez al día).' },
  { id: 'team', label: 'Buen trabajo', tier: 2, need: 'Las solicitudes del mes ya están; falta la cifra redonda que dispara el aviso.' },
  { id: 'goal', label: 'Meta cumplida', tier: 2, need: 'Las ventas del mes contra la meta: la meta es lo que falta.' },
  { id: 'projection', label: 'Proyección del cierre', tier: 2, need: 'El monto desembolsado del mes y la meta de monto.' },
  { id: 'growth', label: 'Crecimiento por mes', tier: 2, need: 'Las ventas de cada mes desde el primero (una vez al día).' },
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
