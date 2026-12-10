<!-- Las ramas de trabajo que salieron de la base del repo (qa, lab, develop, main…), colgadas de su fila como
     subcarpetas, con las líneas del árbol (Miguel, 2026-12-10: «si el repo está en qa, que me salgan las ramas en las
     que estoy trabajando a partir de qa»). Sólo las que tienen algo que todavía no entró a la base, más aquella en la
     que está el repo; las terminadas se cuentan en la última línea, sin listarlas, para no meter ruido.
     Un clic en una rama deja `git switch <rama>` en la consola del repo, sin Enter: la cambiás vos. -->
<template>
  <ul v-if="repo.branches?.length || repo.done?.length" class="branch-tree" :aria-label="`Ramas de ${repo.name} que salieron de ${repo.trunk}`">
    <li v-for="b in repo.branches" :key="b.name" class="branch-node" :class="{ current: b.current }" role="button" tabindex="0"
        :title="tip(b)" @click="pick(b)" @keydown.enter="pick(b)">
      <span class="branch-name mono">{{ b.name }}</span>
      <span v-if="b.gone" class="branch-gone" title="la rama de GitHub ya no existe: casi siempre, se mergeó y se borró">borrada</span>
      <span v-if="b.pending" class="pill" :title="`${b.pending} ${b.pending === 1 ? 'commit suyo que no está' : 'commits suyos que no están'} en ${repo.trunk}`">↑{{ b.pending }}</span>
      <span class="branch-age">{{ ago(b.date) }}</span>
    </li>
    <li v-if="repo.done?.length" class="branch-node done" :title="doneTip">{{ repo.done.length }} ya {{ repo.done.length === 1 ? 'está' : 'están' }} en {{ repo.trunk }}</li>
  </ul>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ repo: { type: Object, required: true } })
const emit = defineEmits(['switch', 'select'])

function pick(b) {
  if (b.current) emit('select')
  else emit('switch', b.name)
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
  if (b.upstream) lines.push(`sigue a ${b.upstream}${b.gone ? ', que ya no existe en GitHub' : ''}`)
  else lines.push('nunca se subió')
  lines.push(`último commit: ${new Date(b.date).toLocaleString('es-CO')}`)
  lines.push(b.current ? 'clic: su estado y su consola' : `clic: deja «git switch ${b.name}» en la consola (sin Enter)`)
  return lines.join('\n')
}

const doneTip = computed(() => [`Todo lo suyo ya entró a ${props.repo.trunk}:`, ...props.repo.done.map((d) => `  ${d.name}`), '', `Se pueden borrar: git branch -d <rama> (git avisa si tienen algo que no esté en ${props.repo.trunk}).`].join('\n'))
</script>
