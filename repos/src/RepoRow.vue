<!-- Una fila de la barra: el repo (o la copia), su rama y lo que hay que saber de un vistazo —atrasada, adelantada,
     con cambios—. El detalle va en el title; las acciones aparecen al pasar. -->
<template>
  <div class="nav-row repo-row" :class="{ on: selected, missing: repo.missing }" role="button" tabindex="0" :title="tooltip"
       @click="$emit('select')" @dblclick="!repo.missing && $emit('terminal')" @keydown.enter="$emit('select')">
    <span class="dot" :class="tone" aria-hidden="true"></span>
    <span class="repo-text">
      <span class="repo-name">{{ repo.name }}</span>
      <span class="repo-branch mono" :class="{ detached: !repo.branch && !repo.missing }">
        <template v-if="repo.missing">carpeta borrada</template>
        <template v-else-if="repo.branch"><span class="ui-icon branch-icon" data-icon="branch" aria-hidden="true"></span>{{ repo.branch }}</template>
        <template v-else>sin rama · {{ repo.head }}</template>
      </span>
    </span>
    <span class="pills">
      <span v-if="copy && repo.owner === 'claude'" class="pill claude" title="La abrió una sesión de Claude">Claude</span>
      <span v-if="repo.behind" class="pill warn" :title="`${repo.behind} commits de ${repo.upstream} que faltan acá`">↓{{ repo.behind }}</span>
      <span v-if="repo.ahead" class="pill" :title="`${repo.ahead} commits sin subir a ${repo.upstream}`">↑{{ repo.ahead }}</span>
      <span v-if="dirty" class="pill info" :title="dirtyText">●{{ dirty }}</span>
    </span>
    <span v-if="!repo.missing" class="row-actions">
      <button type="button" class="region-action" title="Abrir una consola en esta carpeta" aria-label="Abrir una consola en esta carpeta" @click.stop="$emit('terminal')"><span class="ui-icon" data-icon="terminal" aria-hidden="true"></span></button>
      <button v-if="!copy" type="button" class="region-action" :disabled="fetching" title="Traer de GitHub (git fetch: no toca tus archivos)" aria-label="Traer de GitHub" @click.stop="$emit('fetch')"><span class="ui-icon" :class="{ spin: fetching }" data-icon="download" aria-hidden="true"></span></button>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ repo: { type: Object, required: true }, copy: Boolean, selected: Boolean, fetching: Boolean })
defineEmits(['select', 'terminal', 'fetch'])

const dirty = computed(() => props.repo.changed + props.repo.untracked + props.repo.conflicts)
const dirtyText = computed(() => {
  const r = props.repo
  return [r.changed && `${r.changed} modificados`, r.untracked && `${r.untracked} nuevos sin seguir`, r.conflicts && `${r.conflicts} en conflicto`].filter(Boolean).join(' · ')
})
// El color del punto: rojo si hay conflicto o falló la lectura; ámbar si está atrasada; gris si la carpeta ya no está.
const tone = computed(() => {
  const r = props.repo
  if (r.missing) return 'off'
  if (r.error || r.conflicts) return 'bad'
  if (r.behind) return 'warn'
  return 'ok'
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
  const lines = [r.path]
  if (r.missing) {
    lines.push('La carpeta ya no existe, pero git la sigue registrando (git worktree prune la saca).')
    return lines.join('\n')
  }
  if (r.origin) lines.push(`copia de ${r.origin.split('/').pop()}${r.owner === 'claude' ? ', abierta por una sesión de Claude' : ''}`)
  lines.push(r.branch ? `rama ${r.branch}` : `sin rama: en el commit ${r.head}`)
  if (r.upstream) lines.push(`sigue a ${r.upstream}: ${r.behind ? `${r.behind} atrás` : 'al día'}${r.ahead ? `, ${r.ahead} sin subir` : ''}`)
  else if (r.branch) lines.push('no sigue ninguna rama de origin (nunca se subió)')
  if (r.base) lines.push(`contra ${r.base}: ${r.base_behind ? `le faltan ${r.base_behind}` : 'tiene todo'}${r.base_ahead ? `, ${r.base_ahead} propios` : ''}`)
  if (dirty.value) lines.push(dirtyText.value)
  lines.push(`traído de GitHub ${ago(r.fetched)} (atrasado se mide contra eso)`)
  if (r.error) lines.push(r.error)
  return lines.join('\n')
})
</script>
