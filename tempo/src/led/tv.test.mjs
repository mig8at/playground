// LA TV, PROBADA SIN NAVEGADOR: `node --test tempo/src/led/` (o `make tempo-test`). Mueve el reloj a mano y mira qué panel
// dibuja el canal en cada momento: el turno de cada canal, la propaganda por suceso (con su tarjeta), la de reloj y la
// última hora, que le gana a todo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PANELS, buildChannel, tvSlotAt } from './panels.js'
import { makeBuf } from './engine.js'

const tv = [{ program: 'today-sales', minutes: 1 }, { program: 'funnel', minutes: 1 }, { program: 'hourly', minutes: 1 }]
const drawn = []
for (const p of PANELS) if (p.draw && !p.milestone) { const f = p.draw; p.draw = (...a) => { drawn.push(p.id); try { return f(...a) } catch { /* datos de prueba incompletos */ } } }
const cuts = []
for (const p of PANELS) if (p.milestone) { const f = p.milestone.cut; p.milestone.cut = (...a) => { cuts.push(p.id); try { return f(...a) } catch { /* idem */ } } }

function player(def) {
  const c = buildChannel({ id: 'channel-tv', label: 'TV', program: 'today-sales', tv, milestones: [], bulletins: [], ...def })
  let real = 0
  const t0 = new Date(2026, 10, 28, 10, 0, 5).getTime()
  const state = { promos: [], milestones: [] }
  const run = (secs) => {
    const log = []
    for (let i = 0; i < secs * 20; i++) {
      real += 50; drawn.length = 0
      const realNow = performance.now; performance.now = () => real
      c.draw(makeBuf(384, 64), real / 1000, { firsts: [], events: [], metrics: { values: {} }, ...state, clock: () => t0 + real })
      performance.now = realNow
      const s = drawn.join('+'); if (log[log.length - 1] !== s) log.push(s)
    }
    return log
  }
  return { run, state, now: () => t0 + real }
}

test('cada canal tiene su turno por reloj', () => {
  assert.equal(tv[tvSlotAt(tv, new Date(2026, 10, 28, 0, 0, 30).getTime()).i].program, 'today-sales')
  assert.equal(tv[tvSlotAt(tv, new Date(2026, 10, 28, 0, 1, 30).getTime()).i].program, 'funnel')
  assert.equal(tv[tvSlotAt(tv, new Date(2026, 10, 28, 0, 3, 30).getTime()).i].program, 'today-sales')
})

test('un suceso sale en el siguiente cambio de canal: tarjeta, panel y sigue el canal', () => {
  const p = player()
  p.run(30)
  p.state.promos = [{ panel: 'biggest-sale', at: new Date(p.now() - 5000).toISOString(), text: 'La venta más grande del día: $9 M en Sonría' }]
  const log = p.run(60)
  assert.deepEqual(log.filter((s) => s !== 'today-sales'), ['', 'biggest-sale', 'biggest-sale+funnel', 'funnel'])
})

test('sin sucesos, una propaganda de reloj cada 6 cambios de canal', () => {
  const p = player()
  const log = p.run(60 * 13)
  const ads = log.filter((s) => !s.includes('+') && !['today-sales', 'funnel', 'hourly', ''].includes(s))
  assert.equal(ads.length, 2)
})

test('al abrir la TV no salen los sucesos viejos', () => {
  const p = player()
  p.state.promos = [{ panel: 'biggest-sale', at: new Date(p.now() - 60e3).toISOString(), text: 'x' }]
  assert.ok(!p.run(100).some((s) => s.includes('biggest-sale')))
})

test('la última hora corta el canal sin esperar el cambio', () => {
  const p = player({ milestones: ['milestones'] })
  p.run(5); cuts.length = 0
  p.state.milestones = [{ type: 'milestone', at: new Date(p.now() - 10e3).toISOString(), count: 150000, seq: 1 }]
  p.run(2)
  assert.ok(cuts.includes('milestones'))
})
