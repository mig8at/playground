<script setup lang="ts">
// El botón de tema del pie, como en las herramientas locales (`bindThemeToggle` de tools/ui/workbench.js en my-tools):
// claro u oscuro con la clase `.dark` del <html>. La primera vez sigue al sistema; al elegir, queda guardado en este
// equipo (`ui.theme`) y el sistema ya no manda. El renglón de `index.html` lo aplica antes de pintar.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { Sun, Moon } from 'lucide-vue-next'
import { currentTheme, setTheme, followSystem } from '../services/theme'

const theme = ref(currentTheme())
const sync = () => { theme.value = currentTheme() }
let stop = () => {}
onMounted(() => {
  addEventListener('ui-theme', sync)
  stop = followSystem()
})
onBeforeUnmount(() => { removeEventListener('ui-theme', sync); stop() })
const toggle = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')
</script>

<template>
  <button
    class="theme-toggle" type="button" @click="toggle"
    :aria-label="theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'"
    :title="theme === 'dark' ? 'Tema oscuro · cambiar a claro' : 'Tema claro · cambiar a oscuro'"
  >
    <Moon v-if="theme === 'dark'" class="w-3.5 h-3.5" />
    <Sun v-else class="w-3.5 h-3.5" />
  </button>
</template>

<style>
.theme-toggle { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: var(--radius-sm); border: 0; background: transparent; color: var(--text3); cursor: pointer; flex-shrink: 0; }
.theme-toggle:hover { background: var(--surface3); color: var(--text); }
</style>
