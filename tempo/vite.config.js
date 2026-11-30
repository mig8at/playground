import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { THEME_BOOT } from './src/workbench.js'

// El tema y la paleta se aplican ANTES de pintar, con el renglón de la base (`THEME_BOOT`), como en el resto.
const themeBoot = {
  name: 'theme-boot',
  transformIndexHtml: () => [{ tag: 'script', children: THEME_BOOT, injectTo: 'head-prepend' }],
}

// :5256 la interfaz, :5257 la API (Go) y :5259 la pared servida. El proxy deja la app en un solo origen; el SSE de /api/stream pasa igual.
export default defineConfig({
  plugins: [themeBoot, vue(), tailwindcss()],
  server: {
    port: 5256,
    strictPort: true,
    // /wall: los cuadros de la pared servida (wall/render.mjs --out serve), para la pestaña Raspberry
    proxy: {
      '/api': { target: 'http://127.0.0.1:5257', changeOrigin: false },
      '/wall': { target: 'http://127.0.0.1:5259', changeOrigin: false, rewrite: (p) => p.replace(/^\/wall/, '') },
    },
  },
})
