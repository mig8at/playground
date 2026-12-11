<!-- Una fila de la barra: el repo, su base y lo que hay sin subir. Un clic la elige: a la derecha los cambios de su
     rama y abajo su consola. Sin botones (Miguel, 2026-12-10: «lo maneja un CLI por detrás; el botón sólo genera
     ruido»): el punto (verde lleno o hueco) y los números ↑ dicen lo que importa. -->
<template>
  <div class="nav-row repo-row" :class="{ on: selected, expanded: expanded && work.total }" role="button" tabindex="0" :title="tooltip"
       @click="$emit('select')" @keydown.enter="$emit('select')">
    <!-- Las ramas del repo se pliegan como los archivos de una carpeta (Miguel, 2026-12-10): plegadas por defecto, la
         flecha las abre. Sin cuenta al lado: la flecha ya dice que hay algo adentro. -->
    <button v-if="work.total" type="button" class="repo-toggle" :aria-expanded="expanded"
            :title="expanded ? 'Plegar las ramas' : 'Ver las ramas'" :aria-label="`${expanded ? 'Plegar' : 'Ver'} las ramas de ${repo.name}`"
            @click.stop="$emit('toggle')"><span class="ui-icon" data-icon="chevron" aria-hidden="true"></span></button>
    <span v-else class="repo-toggle" aria-hidden="true"></span>
    <span class="dot" :class="tone" :title="workText" aria-hidden="true"></span>
    <span class="repo-text">
      <span class="repo-name">{{ repo.name }}</span>
      <!-- La base del repo (la rama de la que se sacan las de trabajo), con su selector: el círculo lleno es la elegida
           (Miguel, 2026-12-10). Elegir otra CAMBIA el repo a esa base y la pone al día (POST /api/base), sin perder
           nada: si algo lo traba, no lo toca y lo dice en la fila. -->
      <span v-if="repo.trunk" class="base-pick">
        <button type="button" class="base-chip mono" :class="{ 'no-pick': !canPick }" :disabled="!canPick || updating"
                :title="canPick ? `Base: ${repo.trunk}. Clic: cambiar de base (${repo.bases.join(', ')})` : `Base: ${repo.trunk}`"
                :aria-expanded="open" @click.stop="toggle">
{{ repo.trunk }}<span v-if="canPick" class="ui-icon base-caret" data-icon="down" aria-hidden="true"></span>
        </button>
        <span v-if="repo.branch && repo.branch !== repo.trunk" class="repo-branch mono on-work" :title="`el repo está en ${repo.branch}, que salió de ${repo.trunk}`">› {{ repo.branch }}</span>
        <span v-if="open" class="base-menu" role="menu" @click.stop>
          <button v-for="b in repo.bases" :key="b" type="button" role="menuitemradio" class="base-option" :aria-checked="b === repo.trunk"
                  @click="choose(b)">
            <span class="base-radio" :class="{ on: b === repo.trunk }" :data-base="b" aria-hidden="true"></span>
            <span class="mono">{{ b }}</span>
            <span v-if="b === 'main' && repo.bases.length > 1" class="base-hint">fix directo</span>
            <span v-else-if="b === repo.branch" class="base-hint">acá</span>
          </button>
          <span class="base-menu-note">Cambia el repo a esa base y la pone al día. Si hay cambios sin commitear, no lo toca.</span>
        </span>
      </span>
      <span v-else class="repo-branch mono" :class="{ detached: !repo.branch }">
        <template v-if="repo.branch"><span class="ui-icon branch-icon" data-icon="branch" aria-hidden="true"></span>{{ repo.branch }}</template>
        <template v-else>sin rama · {{ repo.head }}</template>
      </span>
      <span v-if="updating" class="repo-result">Poniendo al día…</span>
      <span v-else-if="result" class="repo-result" :class="result.result" :title="result.detail">{{ resultText }}</span>
    </span>
    <span class="pills">
      <!-- Los commits sin subir, en verde; lo que falta traer, tenue. Lo sin commitear no lleva marca: lo dice el punto
           hueco (Miguel, 2026-12-10), y el title de la fila lo detalla. -->
      <span v-if="repo.behind" class="pill" :title="`${repo.behind} commits de ${repo.upstream} que faltan acá`">↓{{ repo.behind }}</span>
      <span v-if="repo.ahead" class="pill unpushed" :title="`${repo.ahead} commits sin subir a ${repo.upstream}`">↑{{ repo.ahead }}</span>
    </span>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { openWork, prWhy, repoHealth } from './work.js'

const props = defineProps({ repo: { type: Object, required: true }, selected: Boolean, updating: Boolean, result: Object, expanded: Boolean })
const emit = defineEmits(['select', 'base', 'toggle'])

const work = computed(() => openWork(props.repo))

// El selector de base: se abre con el chip y se cierra con cualquier otro clic.
const open = ref(false)
const canPick = computed(() => (props.repo.bases?.length || 0) > 1 || (props.repo.bases?.length === 1 && props.repo.bases[0] !== props.repo.trunk))
const close = () => { open.value = false; document.removeEventListener('click', close) }
function toggle() {
  if (open.value) return close()
  open.value = true
  setTimeout(() => document.addEventListener('click', close))
}
function choose(b) {
  close()
  if (b !== props.repo.trunk || props.repo.branch !== b) emit('base', b)
}
onBeforeUnmount(close)

const dirty = computed(() => props.repo.changed + props.repo.untracked + props.repo.conflicts)
const dirtyText = computed(() => {
  const r = props.repo
  return [r.changed && `${r.changed} modificados`, r.untracked && `${r.untracked} nuevos sin seguir`, r.conflicts && `${r.conflicts} en conflicto`].filter(Boolean).join(' · ')
})

/* El punto dice cómo va TU trabajo en el repo (Miguel, 2026-12-10): verde hueco, hay algo tuyo que no está en un PR al
 * día (sin commitear, sin subir, una rama sin PR); verde lleno, tus PRs abiertos tienen todo; gris, nada tuyo (al final
 * de la lista). Un conflicto o un error lo ponen rojo. El anillo toma el peor estado de sus PRs en GitHub: rojo si un
 * check falló o uno choca con su base, naranja si te dejaron algo por contestar (work.js, repoHealth). */
const health = computed(() => repoHealth(props.repo))
const tone = computed(() => {
  const s = props.repo.sync
  if (s === 'conflict' || s === 'error') return 'bad'
  const work = { pr: 'work-pr', local: 'work-local' }[props.repo.work] || 'work-none'
  const pr = health.value[0]?.health
  return [work, pr === 'bad' ? 'tone-bad' : pr === 'attention' ? 'tone-attention' : '']
})
const workText = computed(() => {
  const r = props.repo
  const n = (r.branches || []).filter((b) => b.pr).length
  const lines = []
  if (r.work === 'pr') lines.push(`${n} ${n === 1 ? 'PR tuyo abierto' : 'PRs tuyos abiertos'}, con todo subido`)
  else if (r.work === 'local') lines.push('trabajo local: algo sin commitear, sin subir o sin PR')
  else lines.push('nada tuyo en curso')
  for (const pr of health.value) lines.push(`#${pr.number}: ${prWhy(pr).join(' · ')}`)
  return lines.join('\n')
})

const resultText = computed(() => {
  const u = props.result
  if (!u) return ''
  if (u.result === 'updated') return `Avanzó ${u.count} ${u.count === 1 ? 'commit' : 'commits'}`
  if (u.result === 'switched') return `En ${u.detail?.match(/ a (\S+?),/)?.[1] || 'la base'}${u.count ? `, avanzó ${u.count}` : ', al día'}`
  if (u.result === 'current') return 'Ya estaba al día'
  if (u.result === 'skipped' && u.detail?.includes('cambiar de base')) return 'No cambió de base: hay cambios sin commitear'
  if (u.result === 'skipped' && u.detail?.includes('GitHub no tiene')) return 'No cambió de base: la base local tiene commits propios'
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
  lines.push(`${workText.value} · ${r.pr_count || 0} PRs tuyos en los últimos 6 meses`)
  if (dirty.value) lines.push(dirtyText.value)
  lines.push(`traído de GitHub ${ago(r.fetched)} (atrasado se mide contra eso)`)
  if (props.result?.detail) lines.push(`última vez: ${props.result.detail}`)
  if (r.error) lines.push(r.error)
  lines.push('clic: su estado arriba y su consola abajo')
  return lines.join('\n')
})
</script>
