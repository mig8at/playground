<!-- Las ramas de trabajo que salieron de la base del repo (qa, lab, develop, main…), colgadas de su fila como
     subcarpetas, con las líneas del árbol (Miguel, 2026-12-10: «si el repo está en qa, que me salgan las ramas en las
     que estoy trabajando a partir de qa»). Sólo las tuyas que tienen algo que todavía no entró a la base; las ya
     mergeadas no se muestran ni se cuentan (Miguel, 2026-12-10: «sólo genera ruido»).
     Un clic en una rama muestra sus cambios a la derecha (el árbol del repo) sin cambiar de rama; la que se está mirando
     queda resaltada. Pasarse a ella es el ícono de la barra derecha, que deja `git switch` en la consola.
     Cada rama lleva un punto: verde lleno si tiene un PR abierto con todo subido (con su número), verde hueco si no
     tiene PR o le falta subir algo; ese algo es el número ↑ (Miguel, 2026-12-10). El anillo dice cómo está el PR en
     GitHub: rojo si un check falló o choca con su base, naranja si te dejaron algo por contestar (work.js, prTone).
     Al final, tus PRs abiertos de este repo que no cuelgan de una rama de acá (otra base, o sin rama local): un clic
     abre el PR en GitHub. -->
<template>
  <ul v-if="repo.branches?.length || loosePRs.length" class="branch-tree" :aria-label="`Ramas de ${repo.name} que salieron de ${repo.trunk}`">
    <li v-for="b in repo.branches" :key="b.name" class="branch-node" :class="{ current: b.current, viewing: b.name === active }" role="button" tabindex="0"
        :title="tip(b)" @click="pick(b)" @keydown.enter="pick(b)">
      <span class="branch-dot" :class="[isLocal(b) ? 'no-pr' : 'has-pr', prTone(b.pr)]" aria-hidden="true"></span>
      <span class="branch-name mono">{{ b.name }}</span>
      <a v-if="b.pr" class="pr-tag" :href="b.pr.url" target="_blank" rel="noopener" :title="`PR #${b.pr.number} abierto → ${b.pr.base}: ${b.pr.title}`" @click.stop>#{{ b.pr.number }}</a>
      <span v-if="b.gone" class="branch-gone" title="la rama de GitHub ya no existe: casi siempre, se mergeó y se borró">borrada</span>
      <span v-if="toPush(b)" class="pill unpushed" :title="pushTip(b)">↑{{ toPush(b) }}</span>
      <span class="branch-age">{{ ago(b.date) }}</span>
    </li>
    <li v-for="pr in shownPRs" :key="'pr' + pr.number" class="branch-node" role="link" tabindex="0" :title="prTip(pr)"
        @click="openPR(pr)" @keydown.enter="openPR(pr)">
      <span class="branch-dot has-pr" :class="prTone(pr)" aria-hidden="true"></span>
      <span class="branch-name mono">{{ pr.head }}</span>
      <span v-if="pr.base !== repo.trunk" class="branch-into mono">→ {{ pr.base }}</span>
      <span class="pr-tag">#{{ pr.number }}</span>
      <span class="branch-age">{{ ago(pr.updated) }}</span>
    </li>
    <li v-if="oldPRs.length && !showOld" class="branch-node done old-prs" role="button" tabindex="0" :title="oldTip"
        @click="showOld = true" @keydown.enter="showOld = true">{{ oldPRs.length }} {{ oldPRs.length === 1 ? 'PR abierto' : 'PRs abiertos' }} sin movimiento hace más de 2 meses</li>
  </ul>
</template>

<script setup>
import { computed, ref } from 'vue'
import { isOldPR, loosePRs as loosePRsOf, prTone, prWhy } from './work.js'

const props = defineProps({ repo: { type: Object, required: true }, active: { type: String, default: '' } })
const emit = defineEmits(['pick'])

function pick(b) { emit('pick', b.name) }

/* Lleno: tiene PR y GitHub tiene todo; hueco: sin PR, o con commits que todavía no subiste (Miguel, 2026-12-10). El
 * número es lo que falta subir: los commits sin subir, o todos los suyos si la rama nunca se subió. */
const isLocal = (b) => !b.pr || b.unpushed > 0 || b.unpublished
const toPush = (b) => (b.unpublished ? b.pending : b.unpushed || 0)
function pushTip(b) {
  return b.unpublished ? `la rama nunca se subió: ${b.pending} ${b.pending === 1 ? 'commit' : 'commits'} sólo en esta Mac`
    : `${b.unpushed} ${b.unpushed === 1 ? 'commit' : 'commits'} sin subir a GitHub`
}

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
  if (b.pr) lines.push(`PR #${b.pr.number} abierto → ${b.pr.base}: ${b.pr.title}`, ...prWhy(b.pr))
  else lines.push('todavía sin PR')
  if (b.upstream) lines.push(`sigue a ${b.upstream}${b.gone ? ', que ya no existe en GitHub' : ''}`)
  else lines.push('nunca se subió')
  lines.push(`último commit: ${new Date(b.date).toLocaleString('es-CO')}`)
  lines.push('clic: sus cambios, a la derecha')
  return lines.join('\n')
}

// Los PRs abiertos que no cuelgan de una rama del árbol (van a otra base, o la rama no está en esta Mac).
const loosePRs = computed(() => loosePRsOf(props.repo))
/* Los PRs abiertos sin movimiento hace más de 2 meses van plegados en una línea (frontend-monorepo tenía 6 de hace 5 a
 * 8 meses, el 2026-12-10): siguen abiertos, pero no son el trabajo de hoy. Un clic los muestra. */
const showOld = ref(false)
const oldPRs = computed(() => loosePRs.value.filter(isOldPR))
const shownPRs = computed(() => (showOld.value ? loosePRs.value : loosePRs.value.filter((pr) => !oldPRs.value.includes(pr))))
const oldTip = computed(() => ['Siguen abiertos en GitHub:', ...oldPRs.value.map((pr) => `  #${pr.number} ${pr.head} → ${pr.base}`), '', 'clic: mostrarlos'].join('\n'))
function prTip(pr) {
  return [`PR #${pr.number} abierto: ${pr.title}`, `${pr.head} → ${pr.base}${pr.draft ? ' · borrador' : ''}`, ...prWhy(pr),
    `último movimiento: ${new Date(pr.updated).toLocaleString('es-CO')}`, 'clic: abrirlo en GitHub'].join('\n')
}
function openPR(pr) { window.open(pr.url, '_blank', 'noopener') }

</script>
