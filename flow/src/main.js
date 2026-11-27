import './styles.css'
import { hydrateStorage } from './persist'

/* Con el estilo «Paneles» de la base (`workbench.css`), como el resto de las herramientas. */
document.documentElement.setAttribute('data-style', 'panels')
/* El tema no se elige en Flow: lo hereda de Cockpit (o del sistema, fuera de él). Lo escucha `bindThemeToggle`, que
   App.vue engancha a un botón oculto del pie (así Cockpit también pone ahí su botón del panel «Claude»). */

/* El escenario se trae del servidor ANTES de cargar la app: store.js lo lee del localStorage al importarse (persist.js). */
hydrateStorage().then(async () => {
  const [{ createApp }, { default: App }, { startBridge }] = await Promise.all([import('vue'), import('./App.vue'), import('./bridge')])
  createApp(App).mount('#app')
  startBridge()   // los comandos de bin/flow
})
