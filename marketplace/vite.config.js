import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { THEME_BOOT } from './src/workbench.js'

// El tema y la paleta se aplican ANTES de pintar, con el renglón de la base (`THEME_BOOT`), como en el resto.
const themeBoot = {
  name: 'theme-boot',
  transformIndexHtml: () => [{ tag: 'script', children: THEME_BOOT, injectTo: 'head-prepend' }],
}

// :5268 la interfaz y :5269 la API (Go). El proxy deja la app en un solo origen.
export default defineConfig({
  plugins: [themeBoot, vue()],
  server: {
    port: 5268,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:5269', changeOrigin: false } },
  },
})
