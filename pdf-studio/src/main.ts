import { createApp } from 'vue'
// pdf.js va con la app (no de un CDN): la app de escritorio abre documentos sin internet. Se deja en `window.pdfjsLib`,
// donde lo buscan las páginas.
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?url'
import { createPinia } from 'pinia'
import { router } from './router'
import './assets/theme.css'
import './assets/styles.css'
import './assets/workbench.css'
import './assets/review.css'
import './assets/lists.css'
import App from './App.vue'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker
;(window as any).pdfjsLib = pdfjsLib

const app = createApp(App)
app.use(createPinia())
app.use(router) // Registrar
app.mount('#app')