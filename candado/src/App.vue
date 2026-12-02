<script setup>
/* CANDADO — el laboratorio del bloqueo de equipos.
 *
 * Izquierda: los equipos que conoce el LB One simulado, con su estado (enrolado, bloqueado, liberado).
 * Centro: el ensayo del cambio de IMEI contra el gateway real, paso a paso, y la lista de llamadas.
 * Derecha: las hipótesis sobre Trustonic (lo que no está documentado) y las fallas inyectadas.
 * Todo lo que cambia lo cambia el servidor (`candado/server`); acá sólo se muestra y se pide.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { readSize, saveSize, fitRegions, cssSize, vResize, bindThemeToggle } from './workbench.js'

const EMPTY = { messages: [], messaging: '', devices: [], knobs: {}, knobChoices: {}, faults: [], tenants: [], events: [], gatewayUp: false, gateway: '' }
const state = ref({ ...EMPTY })
const apiError = ref('')
async function api(method, path, body) {
  const res = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`)
  return out
}
async function load() {
  // Lo que no venga (o venga null) queda vacío: la plantilla recorre las listas sin preguntar.
  try { const got = await api('GET', '/state'); state.value = Object.fromEntries(Object.entries(EMPTY).map(([k, v]) => [k, got[k] ?? v])); apiError.value = '' } catch (e) { apiError.value = `Candado no contesta: ${e.message}` }
}

// ---- los equipos ----
const newImei = ref('')
const newLocked = ref(false)
const newTenant = ref('candado-tenant-a')
const formError = ref('')
async function addDevice() {
  formError.value = ''
  try { await api('POST', '/devices', { imei: newImei.value.trim(), tenant: newTenant.value, locked: newLocked.value }); newImei.value = ''; await load() } catch (e) { formError.value = e.message }
}
async function removeDevice(imei) { await api('DELETE', `/devices/${imei}`); await load() }
function deviceState(d) {
  if (d.enrollment === 'released') return d.locked ? { label: 'liberado y bloqueado', cls: 'bad' } : { label: 'liberado', cls: 'muted' }
  return d.locked ? { label: 'bloqueado', cls: 'warn' } : { label: 'enrolado', cls: 'ok' }
}
// Ejemplos con IMEI válidos (pasan Luhn) y TAC del catálogo.
const SAMPLES = ['353327113147235', '350032462856807', '354380116783612', '352096324231101']
function pickSample() { newImei.value = SAMPLES.find((s) => !state.value.devices.some((d) => d.imei === s)) || '' }

// ---- el ensayo ----
const oldImei = ref('')
const nextImei = ref('')
const tenant = ref('candado-tenant-a')
const order = ref('safe')
const unlockFirst = ref(true)
const relockNew = ref(false)
const running = ref(false)
const swapResult = ref(null)
const openStep = ref(null)
const enrolledDevices = computed(() => state.value.devices.filter((d) => d.enrollment === 'enrolled' && d.tenant === tenant.value))
async function runSwap() {
  running.value = true
  openStep.value = null
  try {
    swapResult.value = await api('POST', '/swap', { tenant: tenant.value, old: oldImei.value.trim(), new: nextImei.value.trim(), order: order.value, unlockFirst: unlockFirst.value, relockNew: relockNew.value })
  } catch (e) { swapResult.value = { ok: false, outcome: e.message, steps: [] } }
  running.value = false
  await load()
}
const KIND = { check: 'consulta', action: 'acción', compensation: 'deshacer', save: 'base', stop: 'corte' }
const pretty = (v) => JSON.stringify(v, null, 2)

// ---- las hipótesis y las fallas ----
const KNOBS = {
  releaseLocked: {
    title: 'Liberar un equipo bloqueado',
    options: {
      reject: 'Lo rechaza (DEVICE_NOT_ALLOWED_DEREGISTER): hay que desbloquear antes',
      release_unlocked: 'Lo libera y el equipo queda desbloqueado',
      release_still_locked: 'Lo libera pero queda bloqueado, y ya nadie lo puede desbloquear',
    },
  },
  reenroll: {
    title: 'Volver a enrolar un IMEI liberado',
    options: { allow: 'Se puede', reject: 'No se puede (DEVICE_UID_EXIST)' },
  },
}
async function setKnob(k, v) { await api('POST', '/knobs', { [k]: v }); await load() }
const faultOp = ref('upload')
const faultStatus = ref(500)
const faultCode = ref('INTERNAL_ERROR')
const faultTimes = ref(1)
const OPS = { upload: 'enrolar', query: 'consultar', lock: 'bloquear', unlock: 'desbloquear', release: 'liberar' }
async function addFault() { await api('POST', '/faults', { op: faultOp.value, status: Number(faultStatus.value), code: faultCode.value, times: Number(faultTimes.value) }); await load() }
async function clearFaults() { await api('DELETE', '/faults'); await load() }
async function resetAll() { await api('POST', '/reset'); swapResult.value = null; await load() }

// ---- las llamadas ----
const centerTab = ref('swap')
const events = computed(() => [...state.value.events].reverse())
const SOURCE = { lbone: 'LB One', swap: 'ensayo', seed: 'a mano', message: 'buzón' }
const clock = (t) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const codeClass = (c) => (!c ? '' : c === 'REQUEST_SUCCESS' ? 'ok' : 'bad')

// ---- la forma ----
const viewportW = ref(window.innerWidth)
const sidebarOpen = ref(readSize('candado.sidebar-open', 1) !== 0)
const sidebarW = ref(readSize('candado.sidebar-w', 300))
const auxOpen = ref(readSize('candado.aux-open', 1) !== 0)
const auxW = ref(readSize('candado.aux-w', 340))
const shown = computed(() => {
  const min = cssSize('--sidebar-min', 220)
  const [aux, sidebar] = fitRegions(viewportW.value - cssSize('--editor-min', 420), [
    { size: auxOpen.value ? auxW.value : 0, min },
    { size: sidebarOpen.value ? sidebarW.value : 0, min },
  ])
  return { sidebar, aux }
})
const layoutVars = computed(() => ({ '--sidebar-w': `${shown.value.sidebar}px`, '--auxiliarybar-w': `${shown.value.aux}px` }))
const auxResize = {
  label: 'Ancho de las hipótesis', sign: -1, defaultValue: 340,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - shown.value.sidebar - cssSize('--editor-min', 420),
  get: () => shown.value.aux,
  set: (v) => { if (!v) auxOpen.value = false; else { auxOpen.value = true; auxW.value = v } },
  reopen: () => auxW.value,
  commit: (v) => { saveSize('candado.aux-open', v ? 1 : 0); if (v) saveSize('candado.aux-w', auxW.value) },
}
const sidebarResize = {
  label: 'Ancho de los equipos', sign: 1, defaultValue: 300,
  min: () => cssSize('--sidebar-min', 220), max: () => viewportW.value - cssSize('--editor-min', 420),
  get: () => shown.value.sidebar,
  set: (v) => { if (!v) sidebarOpen.value = false; else { sidebarOpen.value = true; sidebarW.value = v } },
  reopen: () => sidebarW.value,
  commit: (v) => { saveSize('candado.sidebar-open', v ? 1 : 0); if (v) saveSize('candado.sidebar-w', sidebarW.value) },
}
const toggleSidebar = () => { sidebarOpen.value = !shown.value.sidebar; saveSize('candado.sidebar-open', sidebarOpen.value ? 1 : 0) }
const toggleAux = () => { auxOpen.value = !shown.value.aux; saveSize('candado.aux-open', auxOpen.value ? 1 : 0) }
const onResize = () => { viewportW.value = window.innerWidth }
const themeToggle = ref(null)
let themeBinding = null
let timer = null
onMounted(() => {
  window.addEventListener('resize', onResize)
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value)
  load()
  // Lo que cambia desde la consola (`bin/candado`) o desde el gateway aparece solo.
  timer = setInterval(() => { if (!document.hidden && !running.value) load() }, 3000)
})
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', onResize); themeBinding?.destroy?.() })
</script>

<template>
  <div class="workbench" :style="layoutVars">
    <aside v-show="shown.sidebar" class="sidebar" aria-label="Equipos">
      <div class="rsz rsz-edge-right" v-resize="sidebarResize"></div>
      <div class="region-head">
        <span>Equipos</span>
        <span class="count">{{ state.devices.length }}</span>
      </div>
      <div class="add-device">
        <div class="add-row">
          <input v-model="newImei" class="input input-sm mono" placeholder="IMEI de 15 dígitos" maxlength="15" @keydown.enter="addDevice" />
          <button type="button" class="btn btn-ghost btn-sm" title="Poner un IMEI de ejemplo" @click="pickSample">Ejemplo</button>
        </div>
        <span class="select"><select v-model="newTenant" class="input input-sm" title="Tenant"><option v-for="t in state.tenants" :key="t" :value="t">{{ t }}</option></select></span>
        <div class="add-row">
          <label class="checkbox-row small"><input v-model="newLocked" type="checkbox" class="checkbox" /> bloqueado</label>
          <button type="button" class="btn btn-secondary btn-sm" :disabled="newImei.length !== 15" @click="addDevice">Agregar</button>
        </div>
        <div v-if="formError" class="field-error">{{ formError }}</div>
        <p class="hint">Agregar uno lo pone enrolado sin pasar por el gateway, como un equipo que ya se vendió a crédito.</p>
      </div>
      <div class="region-body">
        <div v-for="d in state.devices" :key="d.imei" class="device">
          <span class="ui-icon dev-icon" :class="deviceState(d).cls" :data-icon="d.locked ? 'lock' : 'unlock'" aria-hidden="true"></span>
          <div class="dev-main">
            <div class="dev-name">{{ d.marketName }}</div>
            <div class="mono small muted">{{ d.imei }}</div>
            <div class="small muted">{{ d.tenant }}</div>
          </div>
          <span class="state-chip" :class="deviceState(d).cls">{{ deviceState(d).label }}</span>
          <div class="dev-actions">
            <button type="button" class="region-action" title="Usarlo como IMEI actual" aria-label="Usarlo como IMEI actual" @click="oldImei = d.imei; tenant = d.tenant"><span class="ui-icon" data-icon="pick" aria-hidden="true"></span></button>
            <button type="button" class="region-action" title="Borrarlo de la simulación" aria-label="Borrarlo de la simulación" @click="removeDevice(d.imei)"><span class="ui-icon" data-icon="trash" aria-hidden="true"></span></button>
          </div>
        </div>
        <div v-if="!state.devices.length" class="empty-note">Ningún equipo todavía. Agregá uno arriba o enrolá desde el ensayo.</div>
      </div>
    </aside>

    <main class="editor">
      <div class="tabs" role="tablist">
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'swap'" @click="centerTab = 'swap'"><span class="tab-label">Cambio de IMEI</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'calls'" @click="centerTab = 'calls'"><span class="tab-label">Llamadas</span><span class="count">{{ state.events.length }}</span></button>
        <button type="button" class="tab" role="tab" :aria-selected="centerTab === 'messages'" @click="centerTab = 'messages'"><span class="tab-label">Mensajes</span><span class="count">{{ state.messages.length }}</span></button>
      </div>

      <div v-if="centerTab === 'swap'" class="region-body">
        <div class="page">
          <p class="intro">El cambio por garantía de CORE-654, contra el <strong>merchant-gateways real</strong> corriendo en local. El gateway le habla al LB One simulado, que responde según las hipótesis de la derecha. Lo que se ve acá es el gateway real frente a una hipótesis, no lo que hace Trustonic.</p>
          <div class="swap-form">
            <div class="field"><label>IMEI actual</label>
              <input v-model="oldImei" class="input input-sm mono" list="enrolled" maxlength="15" placeholder="el que tiene el crédito" />
              <datalist id="enrolled"><option v-for="d in enrolledDevices" :key="d.imei" :value="d.imei">{{ d.marketName }}</option></datalist>
            </div>
            <div class="field"><label>IMEI nuevo</label><input v-model="nextImei" class="input input-sm mono" maxlength="15" placeholder="el equipo de reemplazo" /></div>
            <div class="field"><label>Tenant</label><span class="select"><select v-model="tenant" class="input input-sm"><option v-for="t in state.tenants" :key="t" :value="t">{{ t }}</option></select></span></div>
            <div class="field"><label>Orden</label><span class="select"><select v-model="order" class="input input-sm">
              <option value="safe">Seguro: enrolar el nuevo, liberar el actual al final</option>
              <option value="release_first">Ingenuo: liberar el actual primero</option>
            </select></span></div>
          </div>
          <div class="swap-opts">
            <label class="checkbox-row small"><input v-model="unlockFirst" type="checkbox" class="checkbox" :disabled="order !== 'safe'" /> Desbloquear el actual antes de liberarlo, si está bloqueado</label>
            <label class="checkbox-row small"><input v-model="relockNew" type="checkbox" class="checkbox" :disabled="order !== 'safe'" /> Bloquear el nuevo si el actual estaba bloqueado</label>
            <button type="button" class="btn btn-sm" :disabled="running || !state.gatewayUp || oldImei.length !== 15 || nextImei.length !== 15" @click="runSwap">{{ running ? 'Ensayando…' : 'Ensayar el cambio' }}</button>
          </div>
          <div v-if="!state.gatewayUp" class="alert alert-warn"><div class="alert-title">El gateway no contesta en {{ state.gateway }}</div><div class="alert-desc">Lo levanta <span class="mono">make candado</span> (<span class="mono">candado/gateway.sh</span>); necesita ministack en :4566.</div></div>

          <template v-if="swapResult">
            <div class="outcome" :class="swapResult.ok ? 'ok' : swapResult.outcome.startsWith('⚠') ? 'bad' : 'warn'">{{ swapResult.outcome }}</div>
            <ol class="steps">
              <li v-for="s in swapResult.steps" :key="s.n" class="step" :class="[s.kind, s.ok ? 'ok' : 'bad']">
                <button type="button" class="step-head" :aria-expanded="openStep === s.n" :disabled="!s.call" @click="openStep = openStep === s.n ? null : s.n">
                  <span class="step-n">{{ s.n }}</span>
                  <span class="step-mark" aria-hidden="true">{{ s.ok ? '✓' : '✗' }}</span>
                  <span class="step-name">{{ s.name }}</span>
                  <span class="step-kind">{{ KIND[s.kind] }}</span>
                  <span v-if="s.call" class="mono small muted">{{ s.call.method }} {{ s.call.path.split('?')[0] }} · {{ s.call.status || '—' }}</span>
                </button>
                <div class="step-note">{{ s.note }}</div>
                <div class="step-states small"><span>actual: <strong>{{ s.oldAfter }}</strong></span><span>nuevo: <strong>{{ s.newAfter }}</strong></span></div>
                <pre v-if="openStep === s.n && s.call" class="raw">{{ pretty(s.call.body) }}</pre>
              </li>
            </ol>
          </template>
        </div>
      </div>

      <div v-else-if="centerTab === 'messages'" class="region-body">
        <div class="page">
          <p class="intro">Lo que legacy-backend local le pidió a la mensajería mientras apunta al buzón de Candado ({{ state.messaging }}, con <span class="mono">bin/candado backend on</span>). Nada de esto salió de la Mac.</p>
          <div v-for="m in [...state.messages].reverse()" :key="m.seq" class="step ok">
            <div class="step-head"><span class="step-n">{{ m.seq }}</span><span class="step-name">{{ m.to || 'sin destinatario' }}</span><span v-if="m.kind" class="step-kind">{{ m.kind }}</span><span class="mono small muted">{{ clock(m.at) }} · {{ m.method }} {{ m.path }}</span></div>
            <div class="step-note">{{ m.text }}</div>
            <pre class="raw">{{ pretty(m.body) }}</pre>
          </div>
          <div v-if="!state.messages.length" class="empty-note">El buzón está vacío.</div>
        </div>
      </div>

      <div v-else class="region-body">
        <table class="table calls">
          <thead><tr><th>#</th><th>Hora</th><th>De</th><th>Operación</th><th>IMEI</th><th>Código</th><th>Antes → después</th><th>Detalle</th></tr></thead>
          <tbody>
            <tr v-for="e in events" :key="e.seq" :class="{ fault: e.fault }">
              <td class="num">{{ e.seq }}</td>
              <td class="mono small">{{ clock(e.at) }}</td>
              <td class="small">{{ SOURCE[e.source] || e.source }}</td>
              <td>{{ e.op }}</td>
              <td class="mono small">{{ e.imei }}</td>
              <td class="mono small" :class="codeClass(e.code)">{{ e.code }}</td>
              <td class="small">{{ e.before && e.after ? `${e.before} → ${e.after}` : '' }}</td>
              <td class="small">{{ e.detail }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="!events.length" class="empty-note">Todavía no hubo llamadas.</div>
      </div>
    </main>

    <aside v-show="shown.aux" class="auxiliarybar" aria-label="Hipótesis y fallas">
      <div class="rsz rsz-edge-left" v-resize="auxResize"></div>
      <div class="region-head">
        <span>Hipótesis</span>
        <div class="region-actions">
          <button type="button" class="region-action" title="Empezar de cero: sin equipos, sin llamadas, hipótesis por defecto" aria-label="Empezar de cero" @click="resetAll"><span class="ui-icon" data-icon="eraser" aria-hidden="true"></span></button>
        </div>
      </div>
      <div class="region-body">
        <div class="aux-pad">
          <p class="hint">Lo que Trustonic hace y no está documentado. Cambiarlo cambia cómo responde el LB One simulado; el gateway es el real.</p>
          <fieldset v-for="(k, key) in KNOBS" :key="key" class="knob">
            <legend>{{ k.title }}</legend>
            <label v-for="(text, value) in k.options" :key="value" class="radio-row">
              <input type="radio" :name="key" :value="value" :checked="state.knobs[key] === value" @change="setKnob(key, value)" />
              <span>{{ text }}</span>
            </label>
          </fieldset>

          <div class="aux-title">Fallas inyectadas</div>
          <p class="hint">La próxima llamada a esa operación falla. HTTP 200 la pone como rechazo del equipo; otro código, en toda la respuesta.</p>
          <div class="fault-form">
            <span class="select"><select v-model="faultOp" class="input input-sm"><option v-for="(t, o) in OPS" :key="o" :value="o">{{ t }}</option></select></span>
            <input v-model="faultStatus" class="input input-sm mono" type="number" title="HTTP" aria-label="HTTP" />
            <input v-model="faultCode" class="input input-sm mono" title="resultCode" aria-label="resultCode" />
            <input v-model="faultTimes" class="input input-sm mono" type="number" min="1" title="veces" aria-label="veces" />
            <button type="button" class="btn btn-secondary btn-sm" @click="addFault">Inyectar</button>
          </div>
          <div v-for="(f, i) in state.faults" :key="i" class="fault small"><span>{{ OPS[f.op] || f.op }}</span><span class="mono">HTTP {{ f.status }} · {{ f.code }}</span><span class="muted">×{{ f.times }}</span></div>
          <button v-if="state.faults.length" type="button" class="btn btn-link btn-sm" @click="clearFaults">Quitar las fallas</button>
        </div>
      </div>
    </aside>

    <footer class="statusbar">
      <span v-if="apiError" class="bad-text">{{ apiError }}</span>
      <span v-else>
        <span class="dot" :class="state.gatewayUp ? 'ok' : 'bad'" aria-hidden="true"></span>
        gateway {{ state.gatewayUp ? 'arriba' : 'abajo' }} ({{ state.gateway }}) · LB One simulado en :5273 · {{ state.devices.length }} equipos
      </span>
      <div class="layout-controls" role="group" aria-label="Tema y regiones visibles">
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.sidebar" title="Mostrar u ocultar los equipos" aria-label="Mostrar u ocultar los equipos" @click="toggleSidebar"><span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!shown.aux" title="Mostrar u ocultar las hipótesis" aria-label="Mostrar u ocultar las hipótesis" @click="toggleAux"><span class="ui-icon" data-icon="detail" aria-hidden="true"></span></button>
      </div>
    </footer>
  </div>
</template>
