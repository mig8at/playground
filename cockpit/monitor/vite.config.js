import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { THEME_BOOT } from './src/workbench.js'

// El tema y la paleta se aplican ANTES de pintar, con el renglón de la base (`THEME_BOOT`), como en el resto.
const themeBoot = {
  name: 'theme-boot',
  transformIndexHtml: () => [{ tag: 'script', children: THEME_BOOT, injectTo: 'head-prepend' }],
}

// El monitor no tiene servidor propio: lo compilado (dist/) y sus datos los sirve Cockpit desde Rust en :5290
// (src-tauri/src/monitor.rs). `npm run dev` (:5291) es sólo para trabajar la interfaz, con Cockpit abierto.
export default defineConfig({
  plugins: [themeBoot, vue(), tailwindcss()],
  server: {
    port: 5291,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:5290', changeOrigin: false } },
  },
})
