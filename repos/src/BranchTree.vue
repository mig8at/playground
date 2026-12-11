<!-- Las ramas de trabajo que salieron de la base del repo (qa, lab, develop, main…), colgadas de su fila como
     subcarpetas, con las líneas del árbol (Miguel, 2026-12-10: «si el repo está en qa, que me salgan las ramas en las
     que estoy trabajando a partir de qa»). Sólo las tuyas que tienen algo que todavía no entró a la base; las ya
     mergeadas no se muestran ni se cuentan (Miguel, 2026-12-10: «sólo genera ruido»).
     Un clic en una rama muestra sus cambios a la derecha (el árbol del repo) sin cambiar de rama; la que se está mirando
     queda resaltada. Borrarla es la caneca de la barra derecha.
     Cada rama lleva un punto: verde lleno si tiene un PR abierto con todo subido (con su número), verde hueco si no
     tiene PR o le falta subir algo; ese algo es el número ↑ (Miguel, 2026-12-10). El anillo dice cómo está el PR en
     GitHub: rojo si un check falló o choca con su base, naranja si te dejaron algo por contestar (work.js, prTone).
     Sólo ramas de esta base (Miguel, 2026-12-10: «si seleccioné qa, que cargue las ramas que se crearon en base a qa,
     no otras»): los PRs que van a otra base o sin rama acá, y la línea de los PRs sin movimiento, salieron por ruido.
     La base de una rama con PR es la de su PR (server/branches.go). -->
<template>
  <ul v-if="repo.branches?.length" class="branch-tree" :aria-label="`Ramas de ${repo.name} que salieron de ${repo.trunk}`">
    <li v-for="b in repo.branches" :key="b.name" class="branch-node" :class="{ current: b.current, viewing: b.name === active }" role="button" tabindex="0"
        :title="tip(b)" @click="pick(b)" @keydown.enter="pick(b)">
      <span class="branch-dot" :class="[isLocal(b) ? 'no-pr' : 'has-pr', prTone(b.pr)]" aria-hidden="true"></span>
      <span class="branch-name mono">{{ b.name }}</span>
      <a v-if="b.pr" class="pr-tag" :href="b.pr.url" target="_blank" rel="noopener" :title="`PR #${b.pr.number} abierto → ${b.pr.base}: ${b.pr.title}`" @click.stop>#{{ b.pr.number }}</a>
      <!-- Su tarea (Miguel, 2026-12-10: «al pie del número del PR, la tarea asociada en Jira»): el issue de Jira, que
           abre Jira; si no hay, la tarea del tablero, que la abre en el tablero. server/tickets.go -->
      <a v-if="b.jira" class="ticket mono" :href="b.jira.url || null" target="_blank" rel="noopener" :title="jiraTip(b)" @click.stop>{{ b.jira.key }}</a>
      <a v-else-if="b.task" class="ticket task" :href="taskURL(b.task)" :title="taskTip(b.task)" @click.stop="openTask($event, b.task)">tarea {{ b.task.id || b.task.slug }}</a>
      <span v-if="b.gone" class="branch-gone" title="la rama de GitHub ya no existe: casi siempre, se mergeó y se borró">borrada</span>
      <!-- Con PR, el número también lo abre (Miguel, 2026-12-10): lo que falta subir es lo que le falta al PR. -->
      <a v-if="toPush(b) && b.pr" class="pill unpushed" :href="b.pr.url" target="_blank" rel="noopener"
         :title="`${pushTip(b)} · abre el PR #${b.pr.number}`" @click.stop>↑{{ toPush(b) }}</a>
      <span v-else-if="toPush(b)" class="pill unpushed" :title="pushTip(b)">↑{{ toPush(b) }}</span>
      <span class="branch-age">{{ ago(b.date) }}</span>
    </li>
  </ul>
</template>

<script setup>
import { prTone, prWhy } from './work.js'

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

const FROM = { name: 'del nombre de la rama', pr: 'del título del PR', task: 'de su tarea del tablero' }
function jiraTip(b) {
  const j = b.jira
  const lines = [j.summary ? `${j.key} · ${j.summary}` : j.key]
  if (j.status) lines.push(`estado: ${j.status}`)
  lines.push(`la clave sale ${FROM[j.from] || ''}`.trim())
  if (b.task) lines.push(`tarea: ${b.task.title}`)
  return lines.join('\n')
}
const taskTip = (t) => `tarea ${t.id || ''} del tablero: ${t.title}\nsin issue de Jira · abre la tarea`
const TABLERO = 'http://localhost:5191/'
const taskRoute = (t) => `#/tareas/${t.slug}`
const taskURL = (t) => TABLERO + taskRoute(t)
// Dentro de Cockpit, la tarea se abre en la app del tablero (le pide a la carcasa que la traiga); fuera, en otra
// pestaña.
function openTask(e, t) {
  if (window.parent === window) { window.open(taskURL(t), '_blank', 'noopener'); e.preventDefault(); return }
  e.preventDefault()
  try { window.parent.postMessage({ cockpit: true, type: 'open', app: 'tablero', route: taskRoute(t) }, '*') } catch { /* sin Cockpit */ }
}

function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000)
  if (min < 60) return `${Math.max(min, 1)} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  const d = Math.round(h / 24)
  return d < 60 ? `${d} d` : `${Math.round(d / 30)} m`
}

const HOW = { pr: (t) => `su PR va a ${t}`, upstream: (t) => `sigue a origin/${t}`, name: (t) => `su nombre termina en -${t}`, history: () => 'por su historia: es contra la que tiene menos commits propios' }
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


</script>
