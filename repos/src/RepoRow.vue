<!-- Una fila de la barra: el repo, su rama y lo que hay que saber de un vistazo —atrasado, adelantado, con cambios—.
     Un clic la elige: el editor muestra su estado y abajo se abre (o se trae) su consola. A la derecha, un solo ícono
     que dice si se puede poner al día (Miguel, 2026-12-10):
       ↓ ámbar   se puede: un clic la avanza          ↓ tenue   al día: un clic trae y vuelve a mirar
       ↑         hay commits por subir: un clic abre la guía
       ⚠         no se puede (se separó, tus cambios chocan, conflicto, sin rama…): un clic abre la guía en el editor -->
<template>
  <div class="nav-row repo-row" :class="{ on: selected }" role="button" tabindex="0" :title="tooltip"
       @click="$emit('select')" @keydown.enter="$emit('select')">
    <!-- Las ramas del repo se pliegan como los archivos de una carpeta (Miguel, 2026-12-10): plegadas por defecto, la
         flecha (o la cuenta) las abre. La cuenta son tus ramas sin mergear más tus PRs abiertos sin rama acá. -->
    <button v-if="work.total || work.old || repo.done?.length" type="button" class="repo-toggle" :aria-expanded="expanded"
            :title="expanded ? 'Plegar las ramas' : 'Ver las ramas'" :aria-label="`${expanded ? 'Plegar' : 'Ver'} las ramas de ${repo.name}`"
            @click.stop="$emit('toggle')"><span class="ui-icon" data-icon="chevron" aria-hidden="true"></span></button>
    <span v-else class="repo-toggle" aria-hidden="true"></span>
    <span class="dot" :class="tone" :title="workText" aria-hidden="true"></span>
    <span class="repo-text">
      <span class="repo-name-line">
        <span class="repo-name">{{ repo.name }}</span>
        <span v-if="work.total" class="branch-count" :title="workCountText" @click.stop="$emit('toggle')">{{ work.total }}</span>
      </span>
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
import { computed, onBeforeUnmount, ref } from 'vue'
import { openWork } from './work.js'

const props = defineProps({ repo: { type: Object, required: true }, selected: Boolean, updating: Boolean, result: Object, expanded: Boolean })
const emit = defineEmits(['select', 'update', 'guide', 'base', 'toggle'])

const work = computed(() => openWork(props.repo))
const workCountText = computed(() => {
  const w = work.value
  const parts = []
  if (w.branches) parts.push(`${w.branches} ${w.branches === 1 ? 'rama tuya' : 'ramas tuyas'} sin mergear`)
  if (w.prs) parts.push(`${w.prs} ${w.prs === 1 ? 'PR abierto' : 'PRs abiertos'} sin rama acá`)
  if (w.old) parts.push(`(y ${w.old} ${w.old === 1 ? 'PR viejo' : 'PRs viejos'}, sin movimiento hace más de 2 meses)`)
  return parts.join(' · ') + `\nclic: ${props.expanded ? 'plegarlas' : 'verlas'}`
})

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

/* El punto dice cómo va TU trabajo en el repo (Miguel, 2026-12-10): verde, un PR tuyo abierto; naranja, ramas tuyas
 * sin mergear que todavía no tienen PR; gris, nada tuyo (esos van al final de la lista). Un conflicto o un error lo
 * ponen rojo. Si se puede poner al día lo dicen el ícono de la derecha y las marcas ↓ ↑ ●. */
const tone = computed(() => {
  const s = props.repo.sync
  if (s === 'conflict' || s === 'error') return 'bad'
  return { pr: 'work-pr', local: 'work-local' }[props.repo.work] || 'work-none'
})
const workText = computed(() => {
  const r = props.repo
  const n = r.prs?.length || 0
  if (r.work === 'pr') return `${n} ${n === 1 ? 'PR tuyo abierto' : 'PRs tuyos abiertos'}`
  if (r.work === 'local') return 'ramas tuyas sin PR todavía'
  return 'nada tuyo en curso'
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
