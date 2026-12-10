<script setup lang="ts">
// El pie de todas las pantallas, igual en todas (como en las herramientas locales): a la izquierda el ambiente y lo
// que dice la pantalla (cada dato en un `.sb-item`, separados por una raya fina); a la derecha sus acciones y el
// botón de tema. 30 px de alto, a todo el ancho.
import EnvStatus from './EnvStatus.vue'
import ThemeToggle from './ThemeToggle.vue'
</script>

<template>
  <footer class="statusbar sbar">
    <EnvStatus />
    <slot />
    <span class="sb-grow" />
    <slot name="right" />
    <ThemeToggle />
  </footer>
</template>

<style>
.sbar { display: flex; align-items: center; gap: 0; height: 30px; padding: 0 8px; font-size: var(--text-sm); color: var(--text3); background: var(--bg); border-top: 1px solid var(--border); min-width: 0; box-sizing: border-box; }
/* En las pantallas con regiones el pie va de borde a borde, aunque el lienzo tenga margen. */
.wb > .sbar { grid-column: 1 / -1; margin: 0 calc(-1 * var(--gap, 8px)); height: 30px; padding: 0 calc(var(--gap, 8px) + 4px); }
.sbar .sb-grow { flex: 1 1 auto; }
.sbar .sb-item { display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; position: relative; }
.sbar .sb-item svg { flex-shrink: 0; color: var(--text3); }
.sbar .sb-item b { color: var(--text2); font-weight: 500; }
.sbar .sb-item.warn { color: var(--danger); }
/* La raya entre dos datos: fina y corta, no un borde. */
.sbar > .env + .sb-item::before, .sbar > .sb-item + .sb-item::before { content: ''; position: absolute; left: 0; top: 50%; height: 12px; margin-top: -6px; width: 1px; background: var(--border); }
.sbar > .env { margin-right: 2px; }
/* Las acciones de la derecha: botones bajos, del mismo alto que el tema. */
.sbar .sb-action { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; margin-right: 4px; border-radius: var(--radius-sm); border: 0; background: transparent; color: var(--text3); font-size: var(--text-sm); cursor: pointer; transition: background var(--motion-fast), color var(--motion-fast); }
.sbar .sb-action:hover { background: var(--surface3); color: var(--text); }
.sbar .sb-action.on { color: var(--text); }
</style>
