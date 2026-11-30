import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// El pdf-mapper-service de cada ambiente, detrás de `/svc/<ambiente>` (mismo origen: sin CORS, y Cockpit no bloquea el
// HTTP sin TLS hacia los de la VPN). Los hosts son los de `src/services/env.ts`.
const SERVICES = {
  local: 'http://localhost:8080',
  develop: 'http://pdf-mapper-service.inertia-develop:8080',
  production: 'http://pdf-mapper-service.inertia-production:8080',
}
const services = Object.fromEntries(Object.entries(SERVICES).map(([env, target]) => [
  `/svc/${env}`,
  { target, changeOrigin: true, rewrite: (p: string) => p.replace(`/svc/${env}`, '') },
]))

// PDF Mapper Studio en Cockpit: la interfaz en :5260 y su servidor de la Mac (Rust, `server/`) en :5261, detrás de `/api`.
export default defineConfig({
  plugins: [vue()],
  build: { target: 'es2022' },
  server: {
    host: 'localhost',
    port: 5260,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:5261', ...services },
  },
})
