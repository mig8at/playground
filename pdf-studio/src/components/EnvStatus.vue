<script setup lang="ts">
// El ambiente en la barra de abajo: contra cuál trabaja el editor (y adónde sube), si contesta, y el cambio de
// ambiente. Cada ambiente tiene su VPN: el punto dice si se llega.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { ChevronUp, Check } from 'lucide-vue-next'
import { ENVS, ENV_ORDER, currentEnv, setEnv, probeEnv, type EnvKey } from '../services/env'
import { useStudio } from '../store/studio'

const store = useStudio()
const open = ref(false)
const status = ref<Record<EnvKey, 'checking' | 'ok' | 'down'>>({ local: 'checking', develop: 'checking', production: 'checking' })
const ms = ref<Record<EnvKey, number>>({ local: 0, develop: 0, production: 0 })

const check = async (key: EnvKey) => {
  status.value[key] = 'checking'
  const r = await probeEnv(key)
  status.value[key] = r.ok ? 'ok' : 'down'
  ms.value[key] = r.ms
}
const checkAll = () => ENV_ORDER.forEach(check)

let timer: number | undefined
onMounted(() => {
  check(currentEnv.key)
  timer = window.setInterval(() => check(currentEnv.key), 30000)
  document.addEventListener('click', onOutside)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('click', onOutside)
})

const root = ref<HTMLElement | null>(null)
const onOutside = (e: MouseEvent) => { if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false }
const toggle = () => {
  open.value = !open.value
  if (open.value) checkAll()
}

const choose = async (key: EnvKey) => {
  if (key === currentEnv.key) { open.value = false; return }
  if (key === 'production') {
    const ok = await store.confirm(
      'Lo que guardes o borres va a PRODUCCIÓN, donde se generan los documentos de los clientes. Necesitás la VPN de producción.',
      { title: 'Trabajar en producción', confirmText: 'Pasar a producción' },
    )
    if (!ok) return
  }
  setEnv(key)
}
</script>

<template>
  <div ref="root" class="env" :class="currentEnv.key">
    <button class="env-chip" :title="`Ambiente: ${currentEnv.label} · ${currentEnv.url}`" @click.stop="toggle">
      <span class="dot" :class="status[currentEnv.key]" />
      <span class="name">{{ currentEnv.label }}</span>
      <span class="state">
        {{ status[currentEnv.key] === 'ok' ? 'conectado' : status[currentEnv.key] === 'down' ? `sin conexión · ¿${currentEnv.reach}?` : 'revisando…' }}
      </span>
      <ChevronUp class="w-3 h-3 caret" />
    </button>
    <div v-if="open" class="env-menu" @click.stop>
      <div class="head">Ambiente del servicio · se lee y se sube sólo aquí</div>
      <button v-for="k in ENV_ORDER" :key="k" class="opt" :class="[k, { on: k === currentEnv.key }]" @click="choose(k)">
        <span class="swatch" />
        <span class="txt">
          <span class="l1">{{ ENVS[k].label }} <Check v-if="k === currentEnv.key" class="w-3 h-3" /></span>
          <span class="l2">{{ ENVS[k].url.replace('http://', '') }}</span>
        </span>
        <span class="probe" :class="status[k]">
          <span class="dot" :class="status[k]" />
          {{ status[k] === 'ok' ? `${ms[k]} ms` : status[k] === 'down' ? `necesita ${ENVS[k].reach}` : '…' }}
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.env { position: relative; --tone: 113, 113, 122; }
.env.local { --tone: 34, 160, 107; }
.env.develop { --tone: 217, 119, 6; }
.env.production { --tone: 229, 72, 77; }

.env-chip { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: var(--radius-sm); font-size: var(--text-sm); color: var(--text3); background: rgba(var(--tone), .1); transition: background var(--motion-fast); }
.env-chip:hover { background: rgba(var(--tone), .18); }
/* El nombre, hacia la tinta: el color del ambiente a secas sobre su propio tinte daba 2,86:1 (Develop). */
.env-chip .name { font-weight: 600; color: color-mix(in oklab, rgb(var(--tone)) 55%, var(--foreground)); }
.env-chip .state { color: var(--text3); }
.env-chip .caret { color: var(--text3); margin-left: -2px; }

.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text3); flex-shrink: 0; }
.dot.ok { background: var(--status-ok); }
.dot.down { background: var(--danger); }
.dot.checking { background: var(--text3); animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .35; } }

.env-menu { position: absolute; bottom: calc(100% + 6px); left: 0; z-index: 50; width: 380px; background: var(--bg); border: 1px solid var(--border2); border-radius: var(--radius); box-shadow: var(--shadow-pop); padding: 4px; }
.env-menu .head { font-size: var(--text-xs); color: var(--text3); padding: 6px 8px 4px; }
.opt { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: var(--radius-sm); text-align: left; }
.opt:hover { background: var(--surface2); }
.opt.on { background: var(--surface2); }
.opt.local { --tone: 34, 160, 107; }
.opt.develop { --tone: 217, 119, 6; }
.opt.production { --tone: 229, 72, 77; }
.opt .swatch { width: 4px; align-self: stretch; border-radius: 2px; background: rgb(var(--tone)); }
.opt .txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.opt .l1 { display: inline-flex; align-items: center; gap: 4px; font-size: var(--text-sm); font-weight: 600; color: var(--text); }
.opt .l2 { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.opt .probe { display: inline-flex; align-items: center; gap: 5px; font-size: var(--text-xs); color: var(--text3); white-space: nowrap; }
.opt .probe.down { color: var(--danger); }
</style>
