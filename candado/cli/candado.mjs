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
// Con --real el backend pasa por la puerta de Candado hacia la plataforma REAL (server/relay.go), no por la simulación.
const BACKEND_REAL_TARGET = process.env.CANDADO_BACKEND_REAL_TARGET || 'http://host.docker.internal:5273/relay-qa/api/v1'
const SAVED = join(dirname(fileURLToPath(import.meta.url)), '..', '.data', 'backend.json')
// Las variables del .env que `backend on` cambia y a qué. El valor anterior de cada una queda en .data/backend.json.
const BACKEND_VARS = {
  MERCHANT_GATEWAYS_HOST: BACKEND_TARGET,
  MESSAGING_SERVICE_HOST: process.env.CANDADO_MESSAGING_TARGET || 'http://host.docker.internal:5275',
}
const HELP = `candado — el laboratorio del bloqueo de equipos (candado/CLAUDE.md)

  bin/candado status                      el gateway, las hipótesis, las fallas y los equipos
  bin/candado credits [--target qa] [--q <solicitud|imei>]
                                          los créditos vigentes con equipo de la base, y si están listos para el cambio
                                          (qa: sólo lectura)
  bin/candado adopt <solicitud>           trae a Candado el IMEI de un crédito LOCAL, con la tenant de su comercio
  bin/candado add <imei> [--locked] [--tenant candado-tenant-b]
                                          un equipo enrolado (sin pasar por el gateway)
  bin/candado rm <imei>                   lo borra de la simulación
  bin/candado knob release-locked reject_request|reject|release_unlocked|release_still_locked
  bin/candado knob reenroll allow|reject  las hipótesis sobre lo que Trustonic no documenta
  bin/candado knob transitions instant|delay|checkin
                                          cuándo aplica el teléfono un bloqueo o desbloqueo (mientras, se rechaza otra acción)
  bin/candado knob shelf ready|queue|random
                                          qué le pasa a un recién enrolado: listo, en cola (no se desenrola) o 1 de cada 5
                                          listo, como en la plataforma real
  bin/candado shelf <imei> ready|queue    fija si un enrolado está listo o en cola (para que la prueba no sea azar)
  bin/candado fail-at <paso…>|clear      dónde se cae un cambio, también desde el backoffice: status_old enroll_new status_new lock_new unlock_old release_old
  bin/candado pace <ms>                   pausa por llamada a la plataforma (0 = sin pausas)
  bin/candado checkin <imei>              «el teléfono se conectó»: aplica la acción pendiente
  bin/candado phone <imei> [--locked]     el celular de la vista simple (vendido y enrolado)
  bin/candado phone-reset                 empezar de cero con el mismo celular, enrolado y desbloqueado (las hipótesis se quedan)
  bin/candado fault <upload|query|lock|unlock|release> [--status 500] [--code INTERNAL_ERROR] [--times 1]
  bin/candado fault clear                 las fallas inyectadas en la próxima llamada
  bin/candado swap --old <imei> --new <imei> [--order safe|release_first] [--no-unlock] [--relock] [--tenant …] [--json]
                                          ensaya el cambio de IMEI CONTRA EL GATEWAY REAL, paso a paso
  bin/candado calls [--n 20]              las últimas llamadas (lo que recibió el LB One simulado y el ensayo)
  bin/candado gateway <GET|POST|PUT> <ruta> [--body '{…}'] [--tenant …]
                                          una llamada suelta al gateway, p. ej. PUT /devices/release --body '{"deviceIds":["…"]}'
  bin/candado reset                       sin equipos, sin llamadas, hipótesis por defecto
  bin/candado backend status|on|off       legacy-backend LOCAL contra Candado: on apunta MERCHANT_GATEWAYS_HOST al
                                          gateway y MESSAGING_SERVICE_HOST al buzón (guarda los anteriores), off los devuelve.
                                          Sólo el .env de github/legacy-backend; status muestra además la copia de bo-local,
                                          que on y off no tocan
  bin/candado backend on --real           igual, pero el gateway es la puerta a la plataforma REAL (tenant de pruebas, con
                                          el gateway QA arriba): sólo IMEI de qa-phones.json; bloquear no pasa nunca
  bin/candado messages [--n 10] [--json]  lo que el backend le pidió mandar a la mensajería (no salió de la Mac)
  bin/candado messages clear              vacía el buzón

El modo QA, contra la plataforma REAL (un teléfono físico; levantar antes \`make candado-qa\`):
  bin/candado qa                          el gateway QA, los IMEI permitidos y dónde queda el registro
  bin/candado qa status [imei]            el estado del teléfono en la plataforma (sólo lectura)
  bin/candado qa lock [imei] --yes        lo BLOQUEA de verdad (avisale antes a quien lo tiene)
  bin/candado qa unlock [imei] --yes      lo desbloquea
  bin/candado qa watch [imei] [--every 15] [--for 900]
                                          lee el estado cada N s y avisa cada cambio: cuánto tarda en aplicarse
  bin/candado qa calls [--n 20]           lo que se le pidió a la plataforma, con la hora
  bin/candado qa swap <imei nuevo> --yes  cambia el IMEI: enrola el nuevo y LIBERA el actual (sin vuelta atrás);
                                          los dos en candado/qa-phones.json, con \`release: true\` ahí
  bin/candado qa retry-release --yes      desenrola el IMEI que dejó pendiente el último cambio (sólo ése)
  bin/candado qa enroll <imei> --yes      enrola un IMEI VIRTUAL de qa-phones.json (sin teléfono físico)
  bin/candado qa hunt [--want 3] [--batch 50] --yes
                                          consigue N virtuales LISTOS: enrola tandas de 50, espera 1 min por tanda,
                                          hasta 4 tandas; al juntarlos deja de enrolar. Sale 0 si los juntó, 3 si no.
                                          --want 0: sin tope, hasta que la frenen (como el botón; techo 20 tandas)
  bin/candado qa hunt status|cancel       cómo va la búsqueda · frenarla (los ya enrolados se miran igual)
  bin/candado qa ready [--json]           los virtuales LISTOS (se pueden liberar) y si alguno ya es el equipo de un crédito de lab
  bin/candado qa assign <solicitud> [--imei <listo>] [--yes]
                                          le pone a esa solicitud de lab un listo como equipo actual, para mostrar el cambio
                                          en el backoffice; sin --yes sólo muestra (escribe en la base COMPARTIDA:
                                          I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportado a mano)
  bin/candado qa otp <solicitud>          el código del último cambio pedido de esa solicitud en lab (lo lee de Slack
                                          #qa-messages; espera hasta 60 s)
  bin/candado qa focus <imei>             elige qué teléfono de la lista es hoy el celular (el actual de un cambio)
  Registrar y desenrolar no existen en el modo QA: desenrolar no tiene vuelta atrás.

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

const describe = (d) => (d.enrollment === 'released' ? 'desenrolado' : 'enrolado')
  + (d.ready && d.enrollment !== 'released' ? (d.queued ? ' · en cola' : ' · listo') : '') + (d.locked ? ' · bloqueado' : ' · desbloqueado')
  + (d.transition === 'lock' ? ' · bloqueo pendiente' : d.transition === 'unlock' ? ' · desbloqueo pendiente' : '')

function printSwap(r) {
  console.log(`→ ${r.outcome}`)
  for (const s of r.steps) {
    const call = s.call ? `  [${s.call.method} ${s.call.path.split('?')[0]} → ${s.call.status || '—'}${s.call.code ? ' ' + s.call.code : ''}]` : ''
    console.log(`  ${s.n}. ${s.ok ? '✓' : '✗'} ${s.name} (${s.kind}): ${s.note}${call}`)
    console.log(`       actual: ${s.oldAfter} · nuevo: ${s.newAfter}`)
  }
}

// El modo QA (server/qa.go): la plataforma REAL, sólo consultar, bloquear y desbloquear el teléfono de pruebas.
function qaDevice(body) {
  const list = Array.isArray(body?.devices) ? body.devices : Array.isArray(body) ? body : null
  return list && list.length ? list[0] : null
}

function qaLine(e) {
  const d = qaDevice(e.body)
  const pick = (k) => (d && d[k] !== undefined && d[k] !== null && d[k] !== '' ? d[k] : undefined)
  const parts = d
    ? [pick('marketName') || pick('model'), pick('enrollmentStatus') && `registro ${pick('enrollmentStatus')}`,
        // el estado es stateInfo (Active · Locked); el lockStatus del gateway dice `unlocked` también bloqueado
        pick('stateInfo') && `estado ${pick('stateInfo')}`, pick('transitionState') && `transición ${pick('transitionState')}`,
        Array.isArray(d.transitionQueue) && d.transitionQueue.length ? `cola ${d.transitionQueue.join(',')}` : '',
        pick('lastCheckIn') && `último contacto ${pick('lastCheckIn')}`].filter(Boolean)
    : []
  const head = `${e.at} ${e.op.padEnd(6)} HTTP ${e.status || '—'} ${e.ok ? 'ok' : 'FALLÓ'}${e.code ? ' ' + e.code : ''}${e.error ? ' ' + e.error : ''} (${e.ms} ms)`
  return parts.length ? `${head}\n    ${parts.join(' · ')}` : `${head}${d || !e.body ? '' : '\n    ' + JSON.stringify(e.body)}`
}

async function qa(sub, f) {
  // Los IMEI listos para mostrar el cambio de equipo en LAB y ponerle uno a una solicitud: los hace el harness, que tiene
  // la base compartida (harness/dev/lab-imei.ts). Pasan los argumentos tal cual.
  if (sub === 'ready' || sub === 'assign' || sub === 'otp') {
    const { spawnSync } = await import('node:child_process')
    const script = new URL('../../harness/dev/lab-imei.ts', import.meta.url).pathname
    const r = spawnSync('node', [script, sub, ...process.argv.slice(4)], { stdio: 'inherit', env: { ...process.env, E2E_TARGET: 'qa' } })
    process.exit(r.status ?? 2)
  }
  const info = await api('GET', '/qa')
  const imei = String(f._[0] || info.focus || info.imeis[0])
  switch (sub) {
    case undefined:
      console.log(`modo QA · gateway ${info.up ? 'arriba' : 'ABAJO (make candado-qa)'} en ${info.gateway} → la plataforma REAL`)
      console.log(`IMEI permitidos: ${info.imeis.join(', ')} · el celular hoy: ${info.focus} · registro: ${info.log}`)
      // info.ops son las operaciones del servidor sobre el teléfono; hunt (también del servidor) y ready, assign y otp
      // (por harness/dev/lab-imei.ts) son aparte: se nombran para que nadie crea que no existen.
      console.log(`operaciones: ${info.ops.join(', ')}; además hunt, ready, assign y otp (bin/candado help)`)
      console.log(`desenrolar (el cambio de IMEI): ${info.release ? 'PRENDIDO' : 'apagado'} en ${info.config}${!info.release && info.releaseWhy ? ' · ' + info.releaseWhy : ''}`)
      if (info.releasePending) console.log(`⚠ el último cambio dejó sin desenrolar ${info.releasePending}: bin/candado qa retry-release --yes`)
      return
    case 'swap': {
      // El cambio de IMEI contra la plataforma real: del teléfono en foco al que se pase (tiene que estar en la lista).
      const to = String(f._[0] || '')
      const from = String(f.from || info.focus)
      if (!to) { console.error('uso: bin/candado qa swap <imei nuevo> [--from <imei actual>] --yes'); process.exit(2) }
      if (!f.yes) {
        console.error(`candado qa: esto enrola ${to} y LIBERA ${from} en la plataforma real; desenrolar no tiene vuelta atrás. Avisale a quien tiene los teléfonos y repetí con --yes.`)
        process.exit(2)
      }
      const r = await api('POST', '/qa/swap', { old: from, new: to, confirm: from })
      for (const st of r.steps || []) console.log(`${st.ok ? '✓' : '✗'} ${st.n}. ${st.name}${st.call ? ` · HTTP ${st.call.status || '—'}${st.call.code ? ' ' + st.call.code : ''}` : ''} · ${st.note}`)
      console.log(r.outcome)
      process.exit(r.ok ? 0 : 1)
    }
    case 'status':
      console.log(qaLine(await api('GET', `/qa/status?imei=${encodeURIComponent(imei)}`)))
      return
    case 'lock':
    case 'unlock':
      if (!f.yes) {
        console.error(`candado qa: esto ${sub === 'lock' ? 'BLOQUEA' : 'desbloquea'} el teléfono ${imei} de verdad. Avisale a quien lo tiene y repetí con --yes.`)
        process.exit(2)
      }
      console.log(qaLine(await api('POST', `/qa/${sub}`, { imei, confirm: imei, title: f.title, message: f.message })))
      return
    case 'watch': {
      // Lee el estado cada --every segundos durante --for segundos y avisa cada cambio: cuánto tarda el teléfono en aplicar.
      const every = Math.max(5, Number(f.every) || 15) * 1000
      const until = Date.now() + Math.max(30, Number(f.for) || 900) * 1000
      let last = ''
      const start = Date.now()
      while (Date.now() < until) {
        const e = await api('GET', `/qa/status?imei=${encodeURIComponent(imei)}`)
        const d = qaDevice(e.body) || {}
        const key = JSON.stringify([e.status, e.code, d.stateInfo, d.enrollmentStatus, d.transitionState, d.transitionQueue, d.lastCheckIn])
        if (key !== last) {
          console.log(`+${Math.round((Date.now() - start) / 1000)} s  ${qaLine(e)}`)
          last = key
        }
        await new Promise((r) => setTimeout(r, every))
      }
      return
    }
    case 'calls': {
      const n = Number(f.n) || 20
      for (const e of await api('GET', `/qa/calls?n=${n}`)) console.log(qaLine(e))
      return
    }
    case 'enroll': {
      // Sólo un IMEI virtual de qa-phones.json: el «equipo actual» de un cambio de prueba.
      if (!f.yes) { console.error(`candado qa: esto enrola ${imei} en la plataforma real (sólo IMEI virtuales). Repetí con --yes.`); process.exit(2) }
      const c = await api('POST', '/qa/enroll', { imei, confirm: imei })
      console.log(`${c.ok ? '✓ enrolado' : '✗ no se enroló'} ${imei} · HTTP ${c.status || '—'}${c.code ? ' ' + c.code : ''}${c.error ? ' · ' + c.error : ''}`)
      return
    }
    case 'hunt': {
      // Conseguir N virtuales listos: el servidor enrola tandas y espera (server/qa_hunt.go). Acá se lanza y se sigue.
      const action = f._[0]
      if (action === 'cancel') { await api('POST', '/qa/hunt/cancel'); console.log('búsqueda frenada: no se mandan más; los ya enrolados se miran igual'); return }
      let st = await api('GET', '/qa/hunt?after=0')
      if (action === 'status') {
        console.log(`${st.running ? 'andando' : st.phase} · ${st.found.length}${st.want ? '/' + st.want : ''} listos de ${st.sent} lanzados · tanda ${st.round}/${st.maxRounds} · ${st.sent} enrolados · ${st.waiting} esperando · ${st.retired} a retired${st.message ? ' · ' + st.message : ''}`)
        return
      }
      if (action) { console.error(`candado qa hunt: no conozco «${action}» (status · cancel, o sin nada para lanzar)`); process.exit(2) }
      const want = f.want !== undefined ? Number(f.want) : 3, batch = Number(f.batch) || 50
      if (!st.running) {
        if (!f.yes) { console.error(`candado qa: esto enrola hasta ${batch} IMEI virtuales por tanda (hasta 4 tandas) en la plataforma real, para juntar ${want || 'los'} listos${want ? '' : ' que lleguen hasta que la frenes (bin/candado qa hunt cancel)'}. Enrolados no se pueden desenrolar. Repetí con --yes.`); process.exit(2) }
        await api('POST', '/qa/hunt', { want, batch })
      }
      // Se sigue hasta que termine; Ctrl-C deja la búsqueda andando en el servidor.
      let seq = 0
      for (;;) {
        st = await api('GET', `/qa/hunt?after=${seq}`)
        for (const l of st.log) { seq = Math.max(seq, l.seq); console.log(`${l.at.slice(11, 19)}  ${l.what.padEnd(8)} ${l.imei ? l.imei + '  ' : ''}${l.result}`) }
        if (!st.running) break
        await new Promise((r) => setTimeout(r, 3000))
      }
      console.log(`listos: ${st.found.join(', ') || 'ninguno'}`)
      process.exit(st.phase === 'done' || (!st.want && st.phase === 'cancelled') ? 0 : 3)
    }
    case 'focus':
      console.log(`el celular en qa: ${(await api('POST', '/qa/focus', { imei })).focus}`)
      return
    case 'retry-release': {
      if (!info.releasePending) { console.log('no hay un IMEI pendiente de desenrolar de un cambio en qa'); return }
      if (!f.yes) { console.error(`candado qa: esto LIBERA ${info.releasePending} en la plataforma real, sin vuelta atrás. Repetí con --yes.`); process.exit(2) }
      const r = await api('POST', '/qa/retry-release', { confirm: info.releasePending })
      console.log(`${r.ok ? '✓ desenrolado' : '✗ no se desenroló'} ${r.imei} · HTTP ${r.call?.status || '—'}${r.call?.code ? ' ' + r.call.code : ''}`)
      process.exit(r.ok ? 0 : 1)
    }
    default:
      console.error('uso: bin/candado qa [status|lock|unlock|watch|calls|swap|retry-release|enroll|hunt|focus] [imei] [--yes] [--every 15 --for 900] [--n 20]')
      process.exit(2)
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
  case 'qa':
    await qa(f._.shift(), f)
    break
  case 'status': {
    const s = await api('GET', '/state')
    console.log(`gateway: ${s.gatewayUp ? 'arriba' : 'ABAJO'} (${s.gateway})`)
    console.log(`hipótesis: desenrolar un bloqueado = ${s.knobs.releaseLocked} · re-enrolar un desenrolado = ${s.knobs.reenroll} · transiciones = ${s.knobs.transitions || 'checkin'} · al enrolar = ${s.knobs.shelf || 'ready'}`)
    console.log(`fallas: ${s.faults.length ? s.faults.map((x) => `${x.op} HTTP ${x.status} ${x.code} ×${x.times}`).join(', ') : 'ninguna'}`)
    console.log(`equipos (${s.devices.length}):`)
    for (const d of s.devices) console.log(`  ${d.imei}  ${d.marketName.padEnd(18)} ${describe(d).padEnd(26)} ${d.tenant}`)
    break
  }
  case 'credits': {
    const params = new URLSearchParams({ target: f.target === 'qa' ? 'qa' : 'local', fresh: '1' })
    if (f.q) params.set('q', String(f.q))
    const d = await api('GET', `/credits?${params}`)
    if (f.json) { console.log(JSON.stringify(d, null, 2)); break }
    console.log(`${d.target}${d.readOnly ? ' · sólo lectura' : ''}: ${d.ready} listos de ${d.credits.length}`)
    for (const c of d.credits) {
      const extra = [c.lockStatus, c.lastSwap ? `último cambio ${c.lastSwap}` : '', d.target === 'local' ? `Candado: ${c.inCandado}` : ''].filter(Boolean).join(' · ')
      console.log(`  ${String(c.userRequestId).padEnd(7)} ${c.imei} ${(c.device || '').slice(0, 16).padEnd(16)} ${c.ready ? 'LISTO' : '—    '} ${c.allied}${extra ? ' · ' + extra : ''}${c.ready ? '' : `\n          ${c.reason}`}`)
    }
    break
  }
  case 'adopt': {
    if (!f._[0]) { console.error('uso: bin/candado adopt <solicitud>'); process.exit(2) }
    const d = await api('POST', '/credits/adopt', { userRequestId: Number(f._[0]), target: 'local' })
    console.log(`${d.imei} ${d.marketName}: ${describe(d)} en ${d.tenant}`)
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
    const key = { 'release-locked': 'releaseLocked', 'reenroll': 'reenroll', 'transitions': 'transitions', 'shelf': 'shelf' }[f._[0]] || f._[0]
    const k = await api('POST', '/knobs', { [key]: f._[1] })
    console.log(`desenrolar un bloqueado = ${k.releaseLocked} · re-enrolar un desenrolado = ${k.reenroll} · transiciones = ${k.transitions} · al enrolar = ${k.shelf || 'ready'}`)
    break
  }
  case 'shelf': {
    if (!f._[0] || !['ready', 'queue'].includes(f._[1])) { console.error('uso: bin/candado shelf <imei> ready|queue'); process.exit(2) }
    const d = await api('POST', '/shelf', { imei: f._[0], state: f._[1] })
    console.log(`${d.imei}: ${d.queued ? 'en cola (no se desenrola)' : 'listo (se desenrola con SOLD_FOR_CASH)'}`)
    break
  }
  case 'fault':
    if (f._[0] === 'clear') { await api('DELETE', '/faults'); console.log('sin fallas'); break }
    {
      const x = await api('POST', '/faults', { op: f._[0], status: Number(f.status || 500), code: f.code || 'INTERNAL_ERROR', times: Number(f.times || 1) })
      console.log(`las próximas ${x.times} llamada(s) a ${x.op} responden HTTP ${x.status} ${x.code}`)
    }
    break
  case 'fail-at': {
    // los puntos del flujo que fallan (también para un cambio desde el backoffice): fail-at enroll_new release_old · fail-at clear
    const steps = f._[0] === 'clear' ? [] : f._.map(String)
    const x = await api('POST', '/fail-at', { steps })
    console.log(x.failAt.length ? 'fallan: ' + x.failAt.join(' · ') : 'ningún paso marcado')
    break
  }
  case 'pace': {
    const x = await api('POST', '/pace', { ms: Number(f._[0] || 0) })
    console.log(x.paceMs ? 'cada llamada a la plataforma tarda ' + x.paceMs + ' ms' : 'sin pausas')
    break
  }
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
  case 'messages': {
    if (f._[0] === 'clear') { await api('DELETE', '/messages'); console.log('buzón vacío'); break }
    const s = await api('GET', '/state')
    const list = s.messages.slice(-Number(f.n || 10))
    if (f.json) { console.log(JSON.stringify(list, null, 2)); break }
    if (!list.length) console.log(`el buzón (${s.messaging}) está vacío`)
    for (const m of list) console.log(`#${m.seq} ${new Date(m.at).toLocaleTimeString('es-CO', { hour12: false })} ${m.method} ${m.path} → ${m.to || '?'}${m.kind ? ' [' + m.kind + ']' : ''}\n     ${(m.text || JSON.stringify(m.body)).slice(0, 220)}`)
    break
  }
  case 'backend':
    backend(f._[0] || 'status', { real: !!f.real })
    break
  case 'phone': {
    if (!f._[0]) { console.error('uso: bin/candado phone <imei> [--locked]'); process.exit(2) }
    const d = await api('POST', '/phone', { imei: f._[0], tenant: f.tenant || 'candado-tenant-a', locked: !!f.locked })
    console.log(`el celular: ${d.imei} ${d.marketName}, ${describe(d)}`)
    break
  }
  case 'phone-reset': {
    const d = await api('POST', '/phone/reset')
    console.log(`de cero: ${d.imei} ${d.marketName}, ${describe(d)}`)
    break
  }
  case 'checkin': {
    if (!f._[0]) { console.error('uso: bin/candado checkin <imei>'); process.exit(2) }
    const d = await api('POST', '/checkin', { imei: f._[0] })
    console.log(`${d.imei}: ${describe(d)}`)
    break
  }
  case 'reset':
    await api('POST', '/reset')
    console.log('Candado en cero')
    break
  default:
    console.error(`candado: no conozco «${cmd}». \`bin/candado\` dice los comandos.`)
    process.exit(2)
}

// ---- legacy-backend local contra el gateway y el buzón de Candado ----
function envValue(text, name) {
  const m = text.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return m ? m[1].trim() : null
}
function setEnvValue(text, name, value) {
  const re = new RegExp(`^${name}=.*$`, 'm')
  if (value == null) return text.replace(new RegExp(`^${name}=.*\\n?`, 'm'), '')
  return re.test(text) ? text.replace(re, `${name}=${value}`) : `${text.replace(/\n?$/, '\n')}${name}=${value}\n`
}
function loadSaved() {
  if (!existsSync(SAVED)) return { vars: {} }
  const raw = JSON.parse(readFileSync(SAVED, 'utf8'))
  // El formato de antes guardaba sólo el gateway.
  if (!raw.vars) return { vars: { MERCHANT_GATEWAYS_HOST: raw.previous ?? null }, at: raw.at }
  return raw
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
function backend(action, { real = false } = {}) {
  const vars = { ...BACKEND_VARS, ...(real ? { MERCHANT_GATEWAYS_HOST: BACKEND_REAL_TARGET } : {}) }
  // Lo que cuenta como «apunta a Candado»: la simulación o la puerta a la plataforma real.
  const ours = (name, v) => v === BACKEND_VARS[name] || (name === 'MERCHANT_GATEWAYS_HOST' && v === BACKEND_REAL_TARGET)
  const envFile = join(BACKEND_DIR, '.env')
  if (!existsSync(envFile)) { console.error(`candado: no está ${envFile} (CANDADO_BACKEND_DIR)`); process.exit(1) }
  let text = readFileSync(envFile, 'utf8')
  const saved = loadSaved()
  if (action === 'status') {
    for (const name of Object.keys(BACKEND_VARS)) {
      const cur = envValue(text, name)
      const where = cur === BACKEND_REAL_TARGET ? '→ Candado, puerta a la plataforma REAL' : ours(name, cur) ? '→ Candado' : '→ NO es Candado'
      console.log(`${name}=${cur ?? '(no está)'}  ${where}`)
      if (name in saved.vars) console.log(`  el anterior guardado: ${saved.vars[name] ?? '(no estaba)'}`)
    }
    // La copia de bin/bo-local (bo/CLAUDE.md §«Local») tiene su propio .env, que on y off NO tocan: se dice a dónde
    // apunta para que un «→ Candado» de arriba no se lea como de las dos.
    const boLocalEnv = join(homedir(), 'Desktop/CREDITOP/github/legacy-backend-bo-local', '.env')
    if (existsSync(boLocalEnv) && boLocalEnv !== envFile) {
      const other = readFileSync(boLocalEnv, 'utf8')
      console.log(`\nla copia de bo-local (${boLocalEnv}; on y off NO la tocan, se edita a mano):`)
      for (const name of Object.keys(BACKEND_VARS)) {
        const cur = envValue(other, name)
        const where = cur === BACKEND_REAL_TARGET ? '→ Candado, puerta a la plataforma REAL' : ours(name, cur) ? '→ Candado' : '→ NO es Candado'
        console.log(`${name}=${cur ?? '(no está)'}  ${where}`)
      }
    }
    return
  }
  if (action === 'on') {
    let changed = 0
    for (const [name, target] of Object.entries(vars)) {
      const cur = envValue(text, name)
      if (cur === target) continue
      // Pasar de la simulación a la real (o al revés) no pisa el valor de antes de Candado.
      if (!ours(name, cur)) saved.vars[name] = cur
      text = setEnvValue(text, name, target)
      console.log(`${name}: ${cur ?? '(no estaba)'} → ${target}`)
      changed++
    }
    if (!changed) { console.log(`legacy-backend local ya apunta a${real ? ' la puerta a la plataforma real' : 'l gateway'} y al buzón de Candado`); return }
    mkdirSync(dirname(SAVED), { recursive: true })
    writeFileSync(SAVED, JSON.stringify({ vars: saved.vars, at: new Date().toISOString() }, null, 1))
    writeFileSync(envFile, text)
    console.log(`  los anteriores quedan en ${SAVED}; \`bin/candado backend off\` los devuelve`)
    reloadBackend()
    return
  }
  if (action === 'off') {
    let changed = 0
    for (const name of Object.keys(BACKEND_VARS)) {
      const cur = envValue(text, name)
      if (!(name in saved.vars)) continue
      if (!ours(name, cur)) { console.log(`${name}: ya no apunta a Candado (${cur}); no lo toco`); continue }
      text = setEnvValue(text, name, saved.vars[name])
      console.log(`${name} → ${saved.vars[name] ?? '(quitada)'}`)
      delete saved.vars[name]
      changed++
    }
    if (!changed) { console.error('candado: nada que devolver'); process.exit(1) }
    writeFileSync(envFile, text)
    writeFileSync(SAVED, JSON.stringify({ vars: saved.vars, at: new Date().toISOString() }, null, 1))
    reloadBackend()
    return
  }
  console.error('uso: bin/candado backend status|on [--real]|off')
  process.exit(2)
}
