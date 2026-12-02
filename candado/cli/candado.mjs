#!/usr/bin/env node
// bin/candado — Candado por consola: le habla a su servidor (:5273). Sin argumentos dice cómo; no arranca nada.
// Levantarlo es `make candado` (o la app Candado de Cockpit).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

const BASE = process.env.CANDADO_URL || 'http://127.0.0.1:5273'
// legacy-backend local: su .env y su contenedor (sail). El gateway de Candado, visto desde el contenedor.
const BACKEND_DIR = process.env.CANDADO_BACKEND_DIR || join(homedir(), 'Desktop/CREDITOP/github/legacy-backend')
const BACKEND_CONTAINER = process.env.CANDADO_BACKEND_CONTAINER || 'legacy-backend-laravel.test-1'
const BACKEND_TARGET = process.env.CANDADO_BACKEND_TARGET || 'http://host.docker.internal:5274/api/v1'
const SAVED = join(dirname(fileURLToPath(import.meta.url)), '..', '.data', 'backend.json')
const HELP = `candado — el laboratorio del bloqueo de equipos (candado/CLAUDE.md)

  bin/candado status                      el gateway, las hipótesis, las fallas y los equipos
  bin/candado add <imei> [--locked] [--tenant candado-tenant-b]
                                          un equipo enrolado (sin pasar por el gateway)
  bin/candado rm <imei>                   lo borra de la simulación
  bin/candado knob release-locked reject|release_unlocked|release_still_locked
  bin/candado knob reenroll allow|reject  las hipótesis sobre lo que Trustonic no documenta
  bin/candado fault <upload|query|lock|unlock|release> [--status 500] [--code INTERNAL_ERROR] [--times 1]
  bin/candado fault clear                 las fallas inyectadas en la próxima llamada
  bin/candado swap --old <imei> --new <imei> [--order safe|release_first] [--no-unlock] [--relock] [--tenant …] [--json]
                                          ensaya el cambio de IMEI CONTRA EL GATEWAY REAL, paso a paso
  bin/candado calls [--n 20]              las últimas llamadas (lo que recibió el LB One simulado y el ensayo)
  bin/candado gateway <GET|POST|PUT> <ruta> [--body '{…}'] [--tenant …]
                                          una llamada suelta al gateway, p. ej. PUT /devices/release --body '{"deviceIds":["…"]}'
  bin/candado reset                       sin equipos, sin llamadas, hipótesis por defecto
  bin/candado backend status|on|off       legacy-backend LOCAL contra el gateway de Candado: on cambia
                                          MERCHANT_GATEWAYS_HOST en su .env (guarda el anterior), off lo devuelve

Lo que muestra es el merchant-gateways real frente a una hipótesis, no lo que hace Trustonic.`

function flags(args) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a.startsWith('--')) {
      const k = a.slice(2)
      const next = args[i + 1]
      if (next === undefined || next.startsWith('--')) out[k] = true
      else { out[k] = next; i++ }
    } else out._.push(a)
  }
  return out
}

async function api(method, path, body) {
  let res
  try {
    res = await fetch(`${BASE}/api${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  } catch {
    console.error(`candado: el servidor no contesta en ${BASE}. Levantalo con \`make candado\` (o la app Candado de Cockpit).`)
    process.exit(2)
  }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) { console.error(`candado: ${out.error || `HTTP ${res.status}`}`); process.exit(1) }
  return out
}

const describe = (d) => (d.enrollment === 'released' ? 'liberado' : 'enrolado') + (d.locked ? ' · bloqueado' : ' · desbloqueado')

function printSwap(r) {
  console.log(`→ ${r.outcome}`)
  for (const s of r.steps) {
    const call = s.call ? `  [${s.call.method} ${s.call.path.split('?')[0]} → ${s.call.status || '—'}${s.call.code ? ' ' + s.call.code : ''}]` : ''
    console.log(`  ${s.n}. ${s.ok ? '✓' : '✗'} ${s.name} (${s.kind}): ${s.note}${call}`)
    console.log(`       actual: ${s.oldAfter} · nuevo: ${s.newAfter}`)
  }
}

const [cmd, ...rest] = process.argv.slice(2)
const f = flags(rest)

switch (cmd) {
  case undefined:
  case 'help':
  case '-h':
  case '--help':
    console.log(HELP)
    break
  case 'status': {
    const s = await api('GET', '/state')
    console.log(`gateway: ${s.gatewayUp ? 'arriba' : 'ABAJO'} (${s.gateway})`)
    console.log(`hipótesis: liberar un bloqueado = ${s.knobs.releaseLocked} · re-enrolar un liberado = ${s.knobs.reenroll}`)
    console.log(`fallas: ${s.faults.length ? s.faults.map((x) => `${x.op} HTTP ${x.status} ${x.code} ×${x.times}`).join(', ') : 'ninguna'}`)
    console.log(`equipos (${s.devices.length}):`)
    for (const d of s.devices) console.log(`  ${d.imei}  ${d.marketName.padEnd(18)} ${describe(d).padEnd(26)} ${d.tenant}`)
    break
  }
  case 'add': {
    const d = await api('POST', '/devices', { imei: f._[0], tenant: f.tenant || 'candado-tenant-a', locked: !!f.locked })
    console.log(`${d.imei} ${d.marketName}: ${describe(d)} en ${d.tenant}`)
    break
  }
  case 'rm':
    await api('DELETE', `/devices/${f._[0]}`)
    console.log(`${f._[0]} borrado de la simulación`)
    break
  case 'knob': {
    const key = { 'release-locked': 'releaseLocked', 'reenroll': 'reenroll' }[f._[0]] || f._[0]
    const k = await api('POST', '/knobs', { [key]: f._[1] })
    console.log(`liberar un bloqueado = ${k.releaseLocked} · re-enrolar un liberado = ${k.reenroll}`)
    break
  }
  case 'fault':
    if (f._[0] === 'clear') { await api('DELETE', '/faults'); console.log('sin fallas'); break }
    {
      const x = await api('POST', '/faults', { op: f._[0], status: Number(f.status || 500), code: f.code || 'INTERNAL_ERROR', times: Number(f.times || 1) })
      console.log(`las próximas ${x.times} llamada(s) a ${x.op} responden HTTP ${x.status} ${x.code}`)
    }
    break
  case 'swap': {
    if (!f.old || !f.new) { console.error('uso: bin/candado swap --old <imei> --new <imei> [--order safe|release_first] [--no-unlock] [--relock]'); process.exit(2) }
    const r = await api('POST', '/swap', { old: String(f.old), new: String(f.new), tenant: f.tenant, order: f.order, unlockFirst: !f['no-unlock'], relockNew: !!f.relock })
    if (f.json) console.log(JSON.stringify(r, null, 2))
    else printSwap(r)
    process.exit(r.ok ? 0 : 3)
  }
  case 'calls': {
    const s = await api('GET', '/state')
    const n = Number(f.n || 20)
    for (const e of s.events.slice(-n)) {
      const change = e.before && e.after ? `  ${e.before} → ${e.after}` : ''
      console.log(`#${e.seq} ${new Date(e.at).toLocaleTimeString('es-CO')} ${e.source.padEnd(5)} ${e.op.padEnd(8)} ${(e.imei || '').padEnd(15)} ${e.code || ''}${change}${e.detail ? '  · ' + e.detail : ''}${e.fault ? '  [falla]' : ''}`)
    }
    break
  }
  case 'gateway': {
    const body = f.body ? JSON.parse(f.body) : undefined
    const c = await api('POST', '/gateway', { method: (f._[0] || 'GET').toUpperCase(), path: f._[1] || '/', tenant: f.tenant || 'candado-tenant-a', body })
    console.log(JSON.stringify(c, null, 2))
    break
  }
  case 'backend':
    backend(f._[0] || 'status')
    break
  case 'reset':
    await api('POST', '/reset')
    console.log('Candado en cero')
    break
  default:
    console.error(`candado: no conozco «${cmd}». \`bin/candado\` dice los comandos.`)
    process.exit(2)
}

// ---- legacy-backend local contra el gateway de Candado ----
function envValue(text) {
  const m = text.match(/^MERCHANT_GATEWAYS_HOST=(.*)$/m)
  return m ? m[1].trim() : null
}
function setEnvValue(text, value) {
  return /^MERCHANT_GATEWAYS_HOST=/m.test(text)
    ? text.replace(/^MERCHANT_GATEWAYS_HOST=.*$/m, `MERCHANT_GATEWAYS_HOST=${value}`)
    : `${text.replace(/\n?$/, '\n')}MERCHANT_GATEWAYS_HOST=${value}\n`
}
function reloadBackend() {
  // `artisan serve` se reinicia solo al cambiar el .env; config:clear por si alguien cacheó la config.
  try {
    execFileSync('docker', ['exec', BACKEND_CONTAINER, 'php', 'artisan', 'config:clear'], { stdio: 'pipe' })
    console.log(`  config:clear en ${BACKEND_CONTAINER}`)
  } catch {
    console.log(`  ⚠ no pude correr config:clear en ${BACKEND_CONTAINER} (¿está arriba el docker de legacy-backend?)`)
  }
}
function backend(action) {
  const envFile = join(BACKEND_DIR, '.env')
  if (!existsSync(envFile)) { console.error(`candado: no está ${envFile} (CANDADO_BACKEND_DIR)`); process.exit(1) }
  const text = readFileSync(envFile, 'utf8')
  const current = envValue(text)
  const saved = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : null
  if (action === 'status') {
    console.log(`legacy-backend local: MERCHANT_GATEWAYS_HOST=${current ?? '(no está)'}`)
    console.log(current === BACKEND_TARGET ? '  → apunta al gateway de Candado' : '  → NO apunta a Candado')
    if (saved) console.log(`  el valor anterior guardado: ${saved.previous ?? '(no estaba)'} (${saved.at})`)
    return
  }
  if (action === 'on') {
    if (current === BACKEND_TARGET) { console.log('legacy-backend local ya apunta al gateway de Candado'); return }
    mkdirSync(dirname(SAVED), { recursive: true })
    writeFileSync(SAVED, JSON.stringify({ previous: current, at: new Date().toISOString() }, null, 1))
    writeFileSync(envFile, setEnvValue(text, BACKEND_TARGET))
    console.log(`legacy-backend local: MERCHANT_GATEWAYS_HOST ${current ?? '(no estaba)'} → ${BACKEND_TARGET}`)
    console.log(`  el anterior queda en ${SAVED}; \`bin/candado backend off\` lo devuelve`)
    reloadBackend()
    return
  }
  if (action === 'off') {
    if (!saved) { console.error('candado: no hay valor anterior guardado; nada que devolver'); process.exit(1) }
    if (current !== BACKEND_TARGET) { console.error(`candado: el .env ya no apunta a Candado (${current}); no lo toco`); process.exit(1) }
    writeFileSync(envFile, saved.previous == null ? text.replace(/^MERCHANT_GATEWAYS_HOST=.*\n?/m, '') : setEnvValue(text, saved.previous))
    console.log(`legacy-backend local: MERCHANT_GATEWAYS_HOST → ${saved.previous ?? '(quitada)'}`)
    reloadBackend()
    return
  }
  console.error('uso: bin/candado backend status|on|off')
  process.exit(2)
}
