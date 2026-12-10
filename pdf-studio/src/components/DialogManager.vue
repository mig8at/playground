<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
import { useStudio } from '../store/studio'
import { AlertTriangle, HelpCircle } from 'lucide-vue-next'

const store = useStudio()
const promptValue = ref('')
const inputRef = ref<HTMLInputElement | null>(null)

watch(() => store.dialog, async (d) => {
  if (d) {
    promptValue.value = d.defaultValue || ''
    await nextTick()
    if (d.type === 'prompt' && inputRef.value) {
      inputRef.value.focus()
      inputRef.value.select()
    }
  }
})

const onCancel = () => {
  if (!store.dialog) return
  store.resolveDialog(store.dialog.type === 'prompt' ? null : false)
}

const onConfirm = () => {
  if (!store.dialog) return
  if (store.dialog.type === 'prompt') {
    const v = promptValue.value.trim()
    if (!v) return
    store.resolveDialog(v)
  } else {
    store.resolveDialog(true)
  }
}
</script>

<template>
  <Transition name="dlg">
    <div v-if="store.dialog" class="fixed inset-0 bg-black/80 backdrop-blur-sm z-[300] flex items-center justify-center" @click="onCancel" @keyup.esc="onCancel">
      <div role="dialog" class="bg-surface rounded-lg w-[420px] border border-border shadow-lg" @click.stop>
        <div class="p-5 flex items-start gap-3 border-b border-border">
          <div class="w-8 h-8 rounded-md shrink-0 flex items-center justify-center" :class="store.dialog.danger ? 'bg-danger/10 text-danger' : 'bg-surface3 text-text2'">
            <AlertTriangle v-if="store.dialog.danger" class="w-4 h-4" />
            <HelpCircle v-else class="w-4 h-4" />
          </div>
          <div class="flex-1 min-w-0 pt-1">
            <h2 class="text-sm font-semibold text-text mb-1">{{ store.dialog.title }}</h2>
            <p class="text-xs text-text2 leading-relaxed">{{ store.dialog.message }}</p>
          </div>
        </div>
        <div v-if="store.dialog.type === 'prompt'" class="p-5">
          <input ref="inputRef" v-model="promptValue" :type="store.dialog.inputType || 'text'" class="w-full" @keyup.enter="onConfirm" @keyup.esc="onCancel">
        </div>
        <div class="p-4 border-t border-border flex justify-end gap-2">
          <button class="btn-ghost" @click="onCancel">Cancelar</button>
          <button v-if="store.dialog.danger" @click="onConfirm" class="px-3 py-1.5 rounded text-xs font-medium bg-danger text-white">{{ store.dialog.confirmText }}</button>
          <button v-else class="btn-primary" @click="onConfirm">{{ store.dialog.confirmText }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.dlg-enter-active, .dlg-leave-active { transition: opacity var(--motion-fast) ease; }
.dlg-enter-from, .dlg-leave-to { opacity: 0; }
</style>