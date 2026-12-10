<!-- Una fila de la barra: el repo, su rama y lo que hay que saber de un vistazo —atrasado, adelantado, con cambios—.
     Un clic la elige: el editor muestra su estado y abajo se abre (o se trae) su consola. A la derecha, un solo ícono
     que dice si se puede poner al día (Miguel, 2026-12-10):
       ↓ ámbar   se puede: un clic la avanza          ↓ tenue   al día: un clic trae y vuelve a mirar
       ↑         hay commits por subir: un clic abre la guía
       ⚠         no se puede (se separó, tus cambios chocan, conflicto, sin rama…): un clic abre la guía en el editor -->
<template>
  <div class="nav-row repo-row" :class="{ on: selected }" role="button" tabindex="0" :title="tooltip"
       @click="$emit('select')" @keydown.enter="$emit('select')">
    <span class="dot" :class="tone" aria-hidden="true"></span>
    <span class="repo-text">
      <span class="repo-name">{{ repo.name }}</span>
      <span class="repo-branch mono" :class="{ detached: !repo.branch }">
        <template v-if="repo.branch"><span class="ui-icon branch-icon" data-icon="branch" aria-hidden="true"></span>{{ repo.branch }}</template>
        <template v-else>sin rama · {{ repo.head }}</template>
      </span>
      <span v-if="updating" class="repo-result">Poniendo al día…</span>
      <span v-else-if="result" class="repo-result" :class="result.result" :title="result.detail">{{ resultText }}</span>
    </span>
    <span class="pills">
      <span v-if="repo.behind" class="pill warn" :title="`${repo.behind} commits de ${repo.upstream} que faltan acá`">↓{{ repo.behind }}</span>
      <span v-if="repo.ahead" class="pill" :title="`${repo.ahead} commits sin subir a ${repo.upstream}`">↑{{ repo.ahead }}</span>
      <span v-if="dirty" class="pill info" :title="dirtyText">●{{ dirty }}</span>
    </span>
    <span class="repo-actions">
      <button type="button" class="region-action" :class="action.tone" :disabled="updating" :title="action.title" :aria-label="`${action.label} ${repo.name}`"
              @click.stop="$emit(action.emit)"><span class="ui-icon" :class="{ spin: updating }" :data-icon="updating ? 'refresh' : action.icon" aria-hidden="true"></span></button>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ repo: { type: Object, required: true }, selected: Boolean, updating: Boolean, result: Object })
defineEmits(['select', 'update', 'guide'])

const dirty = computed(() => props.repo.changed + props.repo.untracked + props.repo.conflicts)
const dirtyText = computed(() => {
  const r = props.repo
  return [r.changed && `${r.changed} modificados`, r.untracked && `${r.untracked} nuevos sin seguir`, r.conflicts && `${r.conflicts} en conflicto`].filter(Boolean).join(' · ')
})

// Por qué no se puede, en una línea (el title del ícono; el detalle, en la guía del editor).
const BLOCKED = {
  diverged: 'tu rama y GitHub se separaron (tenés commits propios y te faltan otros)',
  blocked: 'archivos que cambiaste sin commitear también cambian en lo que llega',
  conflict: 'hay un conflicto sin resolver',
  detached: 'está en un commit suelto, sin rama',
  gone: 'la rama de GitHub ya no existe (¿se mergeó?)',
  error: 'no se pudo leer el repo',
}

// El ícono de la derecha según si se puede poner al día.
const action = computed(() => {
  const r = props.repo
  if (r.sync === 'behind') return { icon: 'bottom', tone: 'due', emit: 'update', label: 'Poner al día', title: `Poner al día: avanzar ${r.branch} ${r.behind} commits hasta ${r.upstream} (nunca mezcla ni borra nada)` }
  if (r.sync === 'ahead' || r.sync === 'unpublished') return { icon: 'upload', tone: 'push', emit: 'guide', label: 'Cómo subir', title: r.sync === 'ahead' ? `Tenés ${r.ahead} commits sin subir: no hay nada que traer. Clic: cómo subirlos` : 'La rama nunca se subió. Clic: cómo subirla' }
  if (BLOCKED[r.sync]) return { icon: 'alert', tone: r.sync === 'conflict' || r.sync === 'error' ? 'stop' : 'due', emit: 'guide', label: 'Por qué no se puede poner al día', title: `No se puede poner al día: ${BLOCKED[r.sync]}. Clic: el paso a paso` }
  return { icon: 'bottom', tone: '', emit: 'update', label: 'Traer y revisar', title: 'Al día. Clic: traer de GitHub y volver a mirar (si llegó algo, avanza)' }
})

// El color del punto: rojo si hay conflicto o falló la lectura; ámbar si está atrasado o trabado.
const tone = computed(() => {
  const s = props.repo.sync
  if (s === 'conflict' || s === 'error') return 'bad'
  if (['behind', 'diverged', 'blocked', 'gone', 'detached'].includes(s)) return 'warn'
  return 'ok'
})

const resultText = computed(() => {
  const u = props.result
  if (!u) return ''
  if (u.result === 'updated') return `Avanzó ${u.count} ${u.count === 1 ? 'commit' : 'commits'}`
  if (u.result === 'current') return 'Ya estaba al día'
  if (u.result === 'skipped') return u.detail?.includes('propio') ? 'No se movió: tiene commits propios' : u.detail?.includes('sin commitear') ? 'No se movió: tus cambios chocan' : 'Traído, sin mover la rama'
  return 'No se pudo poner al día'
})

function ago(iso) {
  if (!iso) return 'nunca'
  const min = Math.round((Date.now() - new Date(iso)) / 60000)
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}

const tooltip = computed(() => {
  const r = props.repo
  const lines = [r.path, r.branch ? `rama ${r.branch}` : `sin rama: en el commit ${r.head}`]
  if (r.upstream) lines.push(`sigue a ${r.upstream}: ${r.behind ? `${r.behind} atrás` : 'al día'}${r.ahead ? `, ${r.ahead} sin subir` : ''}`)
  else if (r.branch) lines.push('no sigue ninguna rama de origin (nunca se subió)')
  if (r.base) lines.push(`contra ${r.base}: ${r.base_behind ? `le faltan ${r.base_behind}` : 'tiene todo'}${r.base_ahead ? `, ${r.base_ahead} propios` : ''}`)
  if (dirty.value) lines.push(dirtyText.value)
  lines.push(`traído de GitHub ${ago(r.fetched)} (atrasado se mide contra eso)`)
  if (props.result?.detail) lines.push(`última vez: ${props.result.detail}`)
  if (r.error) lines.push(r.error)
  lines.push('clic: su estado arriba y su consola abajo')
  return lines.join('\n')
})
</script>
