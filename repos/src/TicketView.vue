<!-- La pestaña del issue de Jira de la rama, en la barra derecha (Miguel, 2026-12-11: «al hacer clic en la rama, una
     pestaña con la tarea de Jira y su descripción»; sólo Jira: sin issue no hay pestaña). Título, estado, tipo, sprint y
     la descripción, que se pide al abrir la pestaña (GET /api/jira, 10 min de caché en el servidor). La descripción va
     como texto: Jira la guarda en su formato y el servidor la aplana. -->
<template>
  <div class="region-body ticket-view">
    <div v-if="loading" class="muted ticket-empty">Leyendo {{ jiraKey }}…</div>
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
      </dl>
      <div v-if="issue.description" class="ticket-body">{{ issue.description }}</div>
      <div v-else class="muted ticket-empty">El issue no tiene descripción.</div>
    </template>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({ jiraKey: { type: String, required: true } })

const issue = ref(null)
const loading = ref(false)
const error = ref('')

let seq = 0
async function load() {
  const n = ++seq
  issue.value = null
  error.value = ''
  loading.value = true
  try {
    const r = await fetch(`/api/jira?key=${encodeURIComponent(props.jiraKey)}`)
    const d = await r.json()
    if (n !== seq) return
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
    issue.value = d
  } catch (e) {
    if (n === seq) error.value = e.message
  } finally {
    if (n === seq) loading.value = false
  }
}
watch(() => props.jiraKey, load, { immediate: true })
</script>
