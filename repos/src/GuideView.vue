<!-- El editor: el estado del repo elegido y, si no se puede poner al día, el paso a paso para resolverlo, con el porqué de
     cada comando (la guía la arma el servidor: server/guide.go). Cada comando se pega en la consola del repo SIN
     correrlo: Miguel lo lee y aprieta Enter. -->
<template>
  <div class="guide">
    <div class="region-head">
      <span class="guide-repo">{{ repo.name }}</span>
      <span v-if="repo.branch" class="guide-branch mono"><span class="ui-icon branch-icon" data-icon="branch" aria-hidden="true"></span>{{ repo.branch }}</span>
      <span v-else class="guide-branch mono">sin rama · {{ repo.head }}</span>
      <div class="region-actions">
        <button type="button" class="region-action" :disabled="loading" title="Traer de GitHub y volver a mirar este repo (no mueve la rama)" aria-label="Traer y volver a mirar"
                @click="$emit('refresh', true)"><span class="ui-icon" :class="{ spin: loading }" data-icon="refresh" aria-hidden="true"></span></button>
      </div>
    </div>
    <div class="region-body guide-body">
      <div v-if="!guide" class="muted">Leyendo…</div>
      <template v-else>
        <div class="guide-state" :class="guide.tone">
          <span class="ui-icon" :data-icon="guide.tone === 'ok' ? 'check' : 'alert'" aria-hidden="true"></span>
          <div>
            <h2 class="guide-title">{{ guide.title }}</h2>
            <p class="guide-summary"><Inline :text="guide.summary" /></p>
            <p class="guide-meta muted">
              {{ facts }}
              <span v-if="fetchError" class="bad-text"> · no se pudo traer de GitHub: {{ fetchError }}</span>
            </p>
          </div>
        </div>

        <div v-if="repo.sync === 'behind' || repo.sync === 'current'" class="guide-cta">
          <button type="button" class="btn btn-sm" :class="repo.sync === 'behind' ? '' : 'btn-outline'" :disabled="updating" @click="$emit('update')">
            <span class="ui-icon" :class="{ spin: updating }" :data-icon="updating ? 'refresh' : 'bottom'" aria-hidden="true"></span>
            {{ updating ? 'Poniendo al día…' : repo.sync === 'behind' ? `Poner al día (${repo.behind} ${repo.behind === 1 ? 'commit' : 'commits'})` : 'Traer y revisar' }}
          </button>
        </div>

        <div v-if="guide.files?.length" class="guide-files">
          <div class="guide-label">{{ repo.sync === 'conflict' ? 'En conflicto' : 'Los que chocan' }}</div>
          <code v-for="f in guide.files" :key="f" class="mono">{{ f }}</code>
        </div>

        <ol v-if="guide.steps?.length" class="guide-steps">
          <li v-for="(s, i) in guide.steps" :key="i" class="guide-step">
            <span class="guide-n">{{ i + 1 }}</span>
            <div class="guide-step-body">
              <div class="guide-step-title">{{ s.title }}</div>
              <p class="guide-why"><Inline :text="s.why" /></p>
              <div v-if="s.cmd" class="guide-cmd">
                <code class="mono">{{ s.cmd }}</code>
                <button type="button" class="btn btn-xs btn-outline" :title="`Pegar en la consola de ${repo.name}, sin correrlo: lo revisás y apretás Enter`" @click="$emit('paste', s.cmd)">
                  <span class="ui-icon" data-icon="terminal" aria-hidden="true"></span>Pegar en la consola
                </button>
                <button type="button" class="region-action" :title="copied === i ? 'Copiado' : 'Copiar'" :aria-label="`Copiar ${s.cmd}`" @click="copy(s.cmd, i)">
                  <span class="ui-icon" :data-icon="copied === i ? 'check' : 'copy'" aria-hidden="true"></span>
                </button>
              </div>
            </div>
          </li>
        </ol>

        <ul v-if="guide.notes?.length" class="guide-notes">
          <li v-for="(n, i) in guide.notes" :key="i"><Inline :text="n" /></li>
        </ul>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, h, ref } from 'vue'

const props = defineProps({ repo: { type: Object, required: true }, guide: Object, loading: Boolean, updating: Boolean, fetchError: String })
defineEmits(['paste', 'update', 'refresh'])

// `código` dentro de un texto → <code>.
const Inline = (p) => (p.text || '').split('`').map((part, i) => (i % 2 ? h('code', { class: 'mono' }, part) : part))
Inline.props = ['text']

const copied = ref(-1)
async function copy(text, i) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = i
    setTimeout(() => { if (copied.value === i) copied.value = -1 }, 1500)
  } catch { /* sin permiso de portapapeles: queda el de pegar */ }
}

function ago(iso) {
  if (!iso) return 'nunca'
  const min = Math.round((Date.now() - new Date(iso)) / 60000)
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  const hours = Math.round(min / 60)
  if (hours < 48) return `hace ${hours} h`
  return `hace ${Math.round(hours / 24)} días`
}

const facts = computed(() => {
  const r = props.repo
  const out = []
  if (r.upstream) out.push(`sigue a ${r.upstream}`)
  if (r.base && r.base !== r.upstream) out.push(`contra ${r.base}: ${r.base_behind ? `le faltan ${r.base_behind}` : 'tiene todo'}`)
  const dirty = r.changed + r.untracked + r.conflicts
  if (dirty) out.push(`${dirty} ${dirty === 1 ? 'archivo cambiado' : 'archivos cambiados'} sin commitear`)
  out.push(`traído de GitHub ${ago(r.fetched)}`)
  return out.join(' · ')
})
</script>
