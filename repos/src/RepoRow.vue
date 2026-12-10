<!-- Una fila de la barra: el repo, su rama y lo que hay que saber de un vistazo —atrasado, adelantado, con cambios—, y a
     la derecha, siempre a la vista, ponerlo al día y abrir una consola ahí. El detalle va en el title. -->
<template>
  <div class="nav-row repo-row" :class="{ on: selected }" role="button" tabindex="0" :title="tooltip"
       @click="$emit('select')" @dblclick="$emit('terminal')" @keydown.enter="$emit('select')">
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
      <button type="button" class="region-action" :class="{ due: repo.behind && !updating }" :disabled="updating" :title="updateTitle" :aria-label="`Poner al día ${repo.name}`" @click.stop="$emit('update')"><span class="ui-icon" :class="{ spin: updating }" :data-icon="updating ? 'refresh' : 'bottom'" aria-hidden="true"></span></button>
      <button type="button" class="region-action" :title="`Abrir una consola en ${repo.name}`" :aria-label="`Abrir una consola en ${repo.name}`" @click.stop="$emit('terminal')"><span class="ui-icon" data-icon="terminal" aria-hidden="true"></span></button>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ repo: { type: Object, required: true }, selected: Boolean, updating: Boolean, result: Object })
defineEmits(['select', 'terminal', 'update'])

const dirty = computed(() => props.repo.changed + props.repo.untracked + props.repo.conflicts)
const dirtyText = computed(() => {
  const r = props.repo
  return [r.changed && `${r.changed} modificados`, r.untracked && `${r.untracked} nuevos sin seguir`, r.conflicts && `${r.conflicts} en conflicto`].filter(Boolean).join(' · ')
})
// El color del punto: rojo si hay conflicto o falló la lectura; ámbar si está atrasado.
const tone = computed(() => {
  const r = props.repo
  if (r.error || r.conflicts) return 'bad'
  if (r.behind) return 'warn'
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

const updateTitle = computed(() => {
  const r = props.repo
  if (!r.branch) return 'Traer de GitHub (está en un commit suelto: la rama no se mueve)'
  if (!r.upstream) return `Traer de GitHub (${r.branch} no sigue ninguna remota: no se mueve)`
  return `Poner al día: traer de GitHub y avanzar ${r.branch} hasta ${r.upstream} si sólo le faltan commits (nunca mezcla ni borra nada)`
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
  return lines.join('\n')
})
</script>
