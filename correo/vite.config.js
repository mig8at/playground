import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { THEME_BOOT } from './src/workbench.js'

// El tema y la paleta se aplican ANTES de pintar, con el renglón de la base (`THEME_BOOT`), como en el resto.
const themeBoot = {
  name: 'theme-boot',
  transformIndexHtml: () => [{ tag: 'script', children: THEME_BOOT, injectTo: 'head-prepend' }],
}

// :5224 la interfaz y :5225 la API (Go). El proxy deja la app en un solo origen.
export default defineConfig({
  plugins: [themeBoot, vue(), tailwindcss()],
  server: {
    port: 5224,
    strictPort: true,
    // Los datos que escribe la API no se vigilan: no son código. Sin `fsevents` instalado, Vite sondea archivo por
    // archivo y gastaba CPU en reposo (medido el 2026-12-09: el mismo caso que Goldfish y Knowledge).
    watch: { ignored: ['**/.data/**'] },
    proxy: { '/api': { target: 'http://127.0.0.1:5225', changeOrigin: false } },
  },
})
