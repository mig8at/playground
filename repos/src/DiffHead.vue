<!-- La cabecera del diff: la ruta, qué le pasó (nuevo, cambiado, borrado, renombrado) y cuántas líneas entran y salen, o
     «sin cambios». La usan el diff de texto fijo (DiffView.vue) y el diff que se edita (FileEditor.vue). -->
<template>
  <div class="region-head diff-head">
    <span class="diff-path mono" :title="view.file">{{ view.file }}</span>
    <span v-if="view.change" class="diff-status" :class="view.change.status">{{ STATUS_TEXT[view.change.status] }}</span>
    <span v-if="view.change && !view.binary" class="diff-stat mono"><span class="plus">+{{ view.change.add }}</span> <span class="minus">−{{ view.change.del }}</span></span>
    <span v-else-if="!view.change" class="muted">sin cambios</span>
  </div>
</template>

<script setup>
defineProps({ view: { type: Object, required: true } })
const STATUS_TEXT = { added: 'nuevo', modified: 'cambiado', deleted: 'borrado', renamed: 'renombrado' }
</script>
