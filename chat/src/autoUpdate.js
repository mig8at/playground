/* LA VERSIÓN NUEVA SE CARGA SOLA. El servidor del chat corre de fondo y sirve `chat/dist` desde disco: al compilar la
   interfaz (`npm run build`, `make chat-install`) el servidor ya entrega la nueva, pero una página abierta —la de
   Cockpit, que vive días— seguía con la vieja hasta recargarla a mano. Ahora la página pregunta cada tanto por el
   `index.html` y, si el script compilado cambió de nombre (Vite le pone la huella del contenido), se recarga.

   Para no cortar nada, espera a que se pueda:
   - escondida (Cockpit muestra otra app, o la ventana está cerrada): enseguida;
   - a la vista: cuando lleva un rato sin teclado ni mouse;
   - nunca con una llamada abierta ni mientras se dicta (`busy`).
   El borrador no se pierde: se guarda solo en el navegador. La ruta (`#/c/…`) tampoco: `reload` la conserva.

   Con el servidor de desarrollo de Vite (`make chat`) el script no es de `/assets/` y esto no hace nada. */

const CHECK_EVERY_MS = 15_000
const IDLE_MS = 20_000
// El script de entrada (no un trozo que se carga después, que también puede llamarse index-….js).
const ENTRY = /<script[^>]*type="module"[^>]*src="(\/assets\/[^"]+\.js)"/

export function watchForNewBuild({ busy = () => false } = {}) {
  const loaded = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src')
  if (!loaded) return
  let pending = false
  let lastActivity = Date.now()
  for (const ev of ['keydown', 'pointerdown', 'wheel', 'input']) {
    window.addEventListener(ev, () => { lastActivity = Date.now() }, { capture: true, passive: true })
  }

  async function check() {
    if (pending) return
    try {
      const r = await fetch('/', { cache: 'no-store' })
      if (!r.ok) return
      const now = ENTRY.exec(await r.text())?.[1]
      // Sin script en la respuesta (el servidor reiniciando, una página de error) no se decide nada.
      if (now && now !== loaded) pending = true
    } catch { /* el servidor no contesta: la conexión en vivo ya reintenta sola */ }
  }

  function maybeReload() {
    if (!pending || busy()) return
    if (document.hidden || Date.now() - lastActivity >= IDLE_MS) window.location.reload()
  }

  const tick = async () => { await check(); maybeReload() }
  setInterval(tick, CHECK_EVERY_MS)
  document.addEventListener('visibilitychange', tick)
}
