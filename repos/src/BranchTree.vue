<!-- Las ramas de trabajo que salieron de la base del repo (qa, lab, develop, main…), colgadas de su fila como
     subcarpetas, con las líneas del árbol (Miguel, 2026-12-10: «si el repo está en qa, que me salgan las ramas en las
     que estoy trabajando a partir de qa»). Sólo las que tienen algo que todavía no entró a la base, más aquella en la
     que está el repo; las terminadas se cuentan en la última línea, sin listarlas, para no meter ruido.
     Un clic en una rama muestra sus cambios a la derecha (el árbol del repo) sin cambiar de rama; la que se está mirando
     queda resaltada. Pasarse a ella es el ícono de la barra derecha, que deja `git switch` en la consola.
     Cada rama lleva un punto: verde si tiene un PR abierto (con su número), naranja si todavía no (Miguel, 2026-12-10).
     Al final, tus PRs abiertos de este repo que no cuelgan de una rama de acá (otra base, o sin rama local): un clic
     abre el PR en GitHub. -->
<template>
  <ul v-if="repo.branches?.length || repo.done?.length || loosePRs.length" class="branch-tree" :aria-label="`Ramas de ${repo.name} que salieron de ${repo.trunk}`">
    <li v-for="b in repo.branches" :key="b.name" class="branch-node" :class="{ current: b.current, viewing: b.name === active }" role="button" tabindex="0"
        :title="tip(b)" @click="pick(b)" @keydown.enter="pick(b)">
      <span class="branch-dot" :class="b.pr ? 'has-pr' : 'no-pr'" aria-hidden="true"></span>
      <span class="branch-name mono">{{ b.name }}</span>
      <a v-if="b.pr" class="pr-tag" :href="b.pr.url" target="_blank" rel="noopener" :title="`PR #${b.pr.number} abierto → ${b.pr.base}: ${b.pr.title}`" @click.stop>#{{ b.pr.number }}</a>
      <span v-if="b.gone" class="branch-gone" title="la rama de GitHub ya no existe: casi siempre, se mergeó y se borró">borrada</span>
      <span v-if="b.pending" class="pill" :title="`${b.pending} ${b.pending === 1 ? 'commit suyo que no está' : 'commits suyos que no están'} en ${repo.trunk}`">↑{{ b.pending }}</span>
      <span class="branch-age">{{ ago(b.date) }}</span>
    </li>
    <li v-for="pr in shownPRs" :key="'pr' + pr.number" class="branch-node" role="link" tabindex="0" :title="prTip(pr)"
        @click="openPR(pr)" @keydown.enter="openPR(pr)">
      <span class="branch-dot has-pr" aria-hidden="true"></span>
      <span class="branch-name mono">{{ pr.head }}</span>
      <span v-if="pr.base !== repo.trunk" class="branch-into mono">→ {{ pr.base }}</span>
      <span class="pr-tag">#{{ pr.number }}</span>
      <span class="branch-age">{{ ago(pr.updated) }}</span>
    </li>
    <li v-if="oldPRs.length && !showOld" class="branch-node done old-prs" role="button" tabindex="0" :title="oldTip"
        @click="showOld = true" @keydown.enter="showOld = true">{{ oldPRs.length }} {{ oldPRs.length === 1 ? 'PR abierto' : 'PRs abiertos' }} sin movimiento hace más de 2 meses</li>
    <li v-if="repo.done?.length" class="branch-node done" :title="doneTip">{{ repo.done.length }} ya {{ repo.done.length === 1 ? 'está' : 'están' }} en {{ repo.trunk }}</li>
  </ul>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({ repo: { type: Object, required: true }, active: { type: String, default: '' } })
const emit = defineEmits(['pick'])

function pick(b) { emit('pick', b.name) }

function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000)
  if (min < 60) return `${Math.max(min, 1)} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  const d = Math.round(h / 24)
  return d < 60 ? `${d} d` : `${Math.round(d / 30)} m`
}

const HOW = { upstream: (t) => `sigue a origin/${t}`, name: (t) => `su nombre termina en -${t}`, history: () => 'por su historia: es contra la que tiene menos commits propios' }
function tip(b) {
  const t = props.repo.trunk
  const lines = [b.name + (b.current ? ' · el repo está acá' : '')]
  lines.push(`salió de ${t} (${HOW[b.how]?.(t) || '?'})`)
  lines.push(b.pending ? `${b.pending} ${b.pending === 1 ? 'commit suyo que todavía no está' : 'commits suyos que todavía no están'} en ${t}` : `nada suyo que no esté en ${t}`)
  if (b.ahead > b.pending) lines.push(`${b.ahead - b.pending} de sus commits ya entraron a ${t} con otro hash (squash, cherry-pick o rebase)`)
  if (b.behind) lines.push(`${t} avanzó ${b.behind} commits desde que salió: antes de un PR, rebasala sobre origin/${t}`)
  if (b.pr) lines.push(`PR #${b.pr.number} abierto → ${b.pr.base}: ${b.pr.title}`)
  else lines.push('todavía sin PR')
  if (b.upstream) lines.push(`sigue a ${b.upstream}${b.gone ? ', que ya no existe en GitHub' : ''}`)
  else lines.push('nunca se subió')
  lines.push(`último commit: ${new Date(b.date).toLocaleString('es-CO')}`)
  lines.push('clic: sus cambios, a la derecha')
  return lines.join('\n')
}

// Los PRs abiertos que no cuelgan de una rama del árbol (van a otra base, o la rama no está en esta Mac).
const loosePRs = computed(() => {
  const shown = new Set((props.repo.branches || []).map((b) => b.name))
  return (props.repo.prs || []).filter((pr) => !shown.has(pr.head))
})
/* Los PRs abiertos sin movimiento hace más de 2 meses van plegados en una línea (frontend-monorepo tenía 6 de hace 5 a
 * 8 meses, el 2026-12-10): siguen abiertos, pero no son el trabajo de hoy. Un clic los muestra. */
const OLD = 60 * 24 * 3600 * 1000
const showOld = ref(false)
const oldPRs = computed(() => loosePRs.value.filter((pr) => Date.now() - new Date(pr.updated) > OLD))
const shownPRs = computed(() => (showOld.value ? loosePRs.value : loosePRs.value.filter((pr) => !oldPRs.value.includes(pr))))
const oldTip = computed(() => ['Siguen abiertos en GitHub:', ...oldPRs.value.map((pr) => `  #${pr.number} ${pr.head} → ${pr.base}`), '', 'clic: mostrarlos'].join('\n'))
function prTip(pr) {
  return [`PR #${pr.number} abierto: ${pr.title}`, `${pr.head} → ${pr.base}${pr.draft ? ' · borrador' : ''}`,
    `último movimiento: ${new Date(pr.updated).toLocaleString('es-CO')}`, 'clic: abrirlo en GitHub'].join('\n')
}
function openPR(pr) { window.open(pr.url, '_blank', 'noopener') }

const doneTip = computed(() => [`Todo lo suyo ya entró a ${props.repo.trunk}:`, ...props.repo.done.map((d) => `  ${d.name}`), '', `Se pueden borrar: git branch -d <rama> (git avisa si tienen algo que no esté en ${props.repo.trunk}).`].join('\n'))
</script>
