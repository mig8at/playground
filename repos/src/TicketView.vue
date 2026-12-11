<!-- La pestaña de la tarea de la rama, en la barra derecha (Miguel, 2026-12-11: «al hacer clic en la rama, una pestaña
     con la tarea de Jira y su descripción»). Con issue de Jira, el issue: título, estado, sprint y la descripción, que
     se pide al abrir la pestaña (GET /api/jira, 10 min de caché en el servidor). Sin issue, el documento de la tarea
     del tablero (GET /api/task). La descripción va como texto: Jira la guarda en su formato y el servidor la aplana. -->
<template>
  <div class="region-body ticket-view">
    <div v-if="loading" class="muted ticket-empty">Leyendo {{ label }}…</div>
    <div v-else-if="error" class="bad-text ticket-empty">{{ error }}</div>
    <template v-else-if="issue">
      <div class="ticket-head">
        <a class="ticket-key mono" :href="issue.url" target="_blank" rel="noopener" title="Abrir en Jira">{{ issue.key }}</a>
        <span v-if="issue.status" class="ticket-status">{{ issue.status }}</span>
      </div>
      <h2 class="ticket-title">{{ issue.summary }}</h2>
      <dl class="ticket-meta">
        <template v-if="issue.type"><dt>Tipo</dt><dd>{{ issue.type }}</dd></template>
        <template v-if="issue.sprints?.length"><dt>Sprint</dt><dd>{{ issue.sprints[issue.sprints.length - 1] }}</dd></template>
        <template v-if="issue.reporter"><dt>Creó</dt><dd>{{ issue.reporter }}</dd></template>
        <template v-if="issue.updated"><dt>Cambió</dt><dd>{{ issue.updated }}</dd></template>
        <template v-if="branch.task"><dt>Tarea</dt><dd><a :href="taskURL(branch.task)" @click="openTask($event, branch.task)">{{ branch.task.id }} · {{ branch.task.title }}</a></dd></template>
      </dl>
      <div v-if="issue.description" class="ticket-body">{{ issue.description }}</div>
      <div v-else class="muted ticket-empty">El issue no tiene descripción.</div>
    </template>
    <template v-else-if="doc">
      <div class="ticket-head">
        <a class="ticket-key" :href="taskURL(doc)" title="Abrir en el tablero" @click="openTask($event, doc)">tarea {{ doc.id || doc.slug }}</a>
        <span class="ticket-status muted">sin issue de Jira</span>
      </div>
      <h2 class="ticket-title">{{ doc.title }}</h2>
      <div class="ticket-body">{{ doc.body }}</div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { openTask, taskURL } from './work.js'

const props = defineProps({ branch: { type: Object, required: true } })

const issue = ref(null)
const doc = ref(null)
const loading = ref(false)
const error = ref('')
const label = computed(() => props.branch.jira ? props.branch.jira.key : `la tarea ${props.branch.task?.id || ''}`)
const target = computed(() => props.branch.jira ? `jira:${props.branch.jira.key}` : props.branch.task ? `task:${props.branch.task.slug}` : '')

let seq = 0
async function load() {
  const n = ++seq
  issue.value = null
  doc.value = null
  error.value = ''
  if (!target.value) return
  loading.value = true
  try {
    const url = props.branch.jira ? `/api/jira?key=${encodeURIComponent(props.branch.jira.key)}` : `/api/task?slug=${encodeURIComponent(props.branch.task.slug)}`
    const r = await fetch(url)
    const d = await r.json()
    if (n !== seq) return
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
    if (props.branch.jira) issue.value = d
    else doc.value = d
  } catch (e) {
    if (n === seq) error.value = e.message
  } finally {
    if (n === seq) loading.value = false
  }
}
watch(target, load, { immediate: true })
</script>
