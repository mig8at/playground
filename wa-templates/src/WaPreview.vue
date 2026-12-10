<script setup>
/* Cómo ve el cliente un template en WhatsApp: el chat con el nombre del remitente, la burbuja entrante con su colita y su
 * hora, el formato de WhatsApp (*negrita*, _cursiva_, ~tachado~, ```mono```), el adjunto arriba y los botones abajo,
 * separados por líneas, como los pinta la app. Es una vista previa: los colores imitan el chat, no la marca.
 *
 * `values` dice qué va en cada variable ({ '1': 'Juan' }); lo que no tenga valor se muestra como {{n}}. */
import { computed } from 'vue'

const props = defineProps({
  template: { type: Object, required: true },
  values: { type: Object, default: () => ({}) },
  sender: { type: String, default: '' },
})

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const brace = (v) => '{' + '{' + v + '}' + '}'
// El texto con las variables puestas (resaltadas) y el formato de WhatsApp. Se escapa TODO antes de dar formato.
// El OTP no trae ejemplo en Twilio: sin uno, se muestra un código de ejemplo y no un {{1}} suelto.
const shown = computed(() => (isAuth.value && !props.values['1'] ? { ...props.values, 1: '483920' } : props.values))
function render(text, values = shown.value) {
  let html = esc(text)
  html = html.replace(/\{\{(\w+)\}\}/g, (_, v) => `<mark title="${esc(brace(v))}">${esc(values[v] || brace(v))}</mark>`)
  html = html.replace(/```([\s\S]+?)```/g, '<code>$1</code>')
    .replace(/(^|[\s(])\*(\S(?:[^*\n]*\S)?)\*(?=[\s).,!?:;]|$)/g, '$1<strong>$2</strong>')
    .replace(/(^|[\s(])_(\S(?:[^_\n]*\S)?)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])~(\S(?:[^~\n]*\S)?)~(?=[\s).,!?:;]|$)/g, '$1<s>$2</s>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<span class="wa-link">$1</span>')
  return html
}

const detail = computed(() => props.template.detail || {})
const kind = computed(() => props.template.types || [])
const isAuth = computed(() => kind.value.includes('whatsapp/authentication'))
const auth = computed(() => detail.value['whatsapp/authentication'] || {})
// El OTP de WhatsApp no lleva texto propio: Meta pone uno fijo. Éste es el de español.
const body = computed(() => {
  if (isAuth.value) {
    let t = `*${brace(1)}* es tu código de verificación.`
    if (auth.value.add_security_recommendation) t += ' Por tu seguridad, no lo compartas.'
    return t
  }
  return props.template.body || ''
})
// La tarjeta (twilio/card o whatsapp/card): título arriba en negrita, el subtítulo o el pie abajo, apagado.
const card = computed(() => detail.value['twilio/card'] || detail.value['whatsapp/card'] || null)
const cardTitle = computed(() => card.value?.title || card.value?.header_text || '')
const footer = computed(() => {
  if (isAuth.value && auth.value.code_expiration_minutes) return `Este código caduca en ${auth.value.code_expiration_minutes} minutos.`
  return card.value?.subtitle || card.value?.footer || ''
})
// El carrusel: las tarjetas deslizables que van debajo del mensaje, cada una con su imagen, texto y botón.
const carousel = computed(() => (detail.value['twilio/carousel']?.cards || []).map((c) => ({
  title: c.title || '', body: c.body || '',
  media: typeof c.media === 'string' ? c.media : (c.media || [])[0] || '',
  button: (c.actions || [])[0]?.title || '',
})))

// El adjunto: imagen si es una URL de imagen sin variables; si no, la tarjeta de documento con su nombre.
const media = computed(() => (props.template.media || []).map((m) => {
  const url = m.replace(/\{\{(\w+)\}\}/g, (_, v) => props.values[v] || brace(v))
  const name = decodeURIComponent(url.split('/').pop() || url)
  const image = /^https?:\/\//.test(url) && !/\{\{/.test(url) && /\.(png|jpe?g|gif|webp)(\?|$)/i.test(url)
  return { url, name, image, pdf: /\.pdf(\?|$)/i.test(url) || /\{\{/.test(m) }
}))

const ICON = { URL: 'external', PHONE_NUMBER: 'phone', COPY_CODE: 'copy', QUICK_REPLY: 'reply' }
const buttons = computed(() => {
  const out = (props.template.actions || []).map((a) => {
    const type = a.type || 'QUICK_REPLY'
    const title = type === 'COPY_CODE' ? (auth.value.actions?.[0]?.copy_code_text || a.title || 'Copiar código') : (a.title || type)
    return { type, title, hint: a.value || '' }
  })
  const list = detail.value['twilio/list-picker']
  if (list?.button) out.push({ type: 'LIST', title: list.button, hint: (list.items || []).map((i) => i.item).join(' · ') })
  return out
})

const initials = computed(() => (props.sender || 'Empresa').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase())
const time = new Date().toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
</script>

<template>
  <div class="wa">
    <div class="wa-head">
      <span class="wa-avatar" aria-hidden="true">{{ initials }}</span>
      <span class="wa-who"><strong>{{ sender || 'Empresa' }}</strong><small>Cuenta de empresa</small></span>
    </div>
    <div class="wa-chat">
      <div class="wa-msg">
        <div class="wa-bubble">
          <template v-for="(m, i) in media" :key="i">
            <img v-if="m.image" class="wa-image" :src="m.url" :alt="m.name" loading="lazy" />
            <div v-else class="wa-doc" :title="m.url">
              <span class="wa-doc-icon" aria-hidden="true">{{ m.pdf ? 'PDF' : 'DOC' }}</span>
              <span class="wa-doc-name">{{ m.name }}</span>
            </div>
          </template>
          <div v-if="cardTitle" class="wa-text wa-title" v-html="render(cardTitle)"></div>
          <div v-if="body" class="wa-text" v-html="render(body)"></div>
          <div v-if="footer" class="wa-footer">{{ footer }}</div>
          <span class="wa-time">{{ time }}</span>
        </div>
        <div v-if="carousel.length" class="wa-carousel">
          <div v-for="(c, i) in carousel" :key="i" class="wa-ccard">
            <img v-if="c.media && !/\{\{/.test(c.media)" class="wa-image" :src="c.media" :alt="c.title" loading="lazy" />
            <div class="wa-text" v-html="render((c.title ? '*' + c.title + '*\n' : '') + c.body)"></div>
            <span v-if="c.button" class="wa-button"><span class="ui-icon" data-icon="external" aria-hidden="true"></span>{{ c.button }}</span>
          </div>
        </div>
        <div v-if="buttons.length" class="wa-buttons">
          <span v-for="(b, i) in buttons" :key="i" class="wa-button" :title="b.hint">
            <span class="ui-icon" :data-icon="ICON[b.type] || 'channel'" aria-hidden="true"></span>{{ b.title }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
