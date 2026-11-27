// El escenario vive en el servidor de Flow (2026-11-27). Dentro de Cockpit el `localStorage` de la ventana de Flow no
// queda en disco: al recargar (un reinicio del servidor, por ejemplo) arrancaba vacía y se perdían las entidades.
// Por eso, antes de montar la app se trae lo guardado en `flow/.data/storage.json` (GET /api/storage) y se pone en el
// `localStorage`; desde ahí, cada escritura de una clave `flow…` se copia al servidor. La app sigue leyendo y
// escribiendo `localStorage` como siempre: esto sólo lo respalda.
const PREFIX = 'flow'
const owns = (key) => typeof key === 'string' && key.startsWith(PREFIX)

const queued = new Map()   // clave → valor pendiente de mandar (null = borrar)
let timer = null
function flush() {
  timer = null
  if (!queued.size) return
  const entries = Object.fromEntries(queued); queued.clear()
  fetch('/api/storage', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entries }), keepalive: true })
    .then((res) => { if (!res.ok) throw new Error(String(res.status)) })
    .catch(() => {
      // El servidor no contestó (se está reiniciando, o es uno viejo sin /api/storage): se reintenta en 5 s sin pisar
      // lo que se haya escrito mientras tanto.
      for (const [k, v] of Object.entries(entries)) if (!queued.has(k)) queued.set(k, v)
      clearTimeout(timer); timer = setTimeout(flush, 5000)
    })
}
function queue(key, value) {
  queued.set(key, value)
  clearTimeout(timer); timer = setTimeout(flush, 300)
}

export async function hydrateStorage() {
  let saved = null
  try {
    const res = await fetch('/api/storage')
    if (res.ok) saved = (await res.json()).entries || null
  } catch { /* sin servidor: se usa lo que tenga la ventana */ }
  try {
    // El servidor manda en las claves que tiene: es lo único que sobrevive a una recarga en Cockpit.
    if (saved) for (const [k, v] of Object.entries(saved)) if (owns(k) && typeof v === 'string') localStorage.setItem(k, v)
    // Lo que tiene la ventana y el servidor no (o el servidor no contestó) se sube: un navegador que sí lo guardó, o
    // una ventana que recargó mientras el servidor se reiniciaba.
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (owns(k) && !(saved && k in saved)) queue(k, localStorage.getItem(k))
    }
  } catch { /* sin almacenamiento */ }

  // Desde acá, toda escritura de Flow se copia al servidor.
  const proto = Storage.prototype
  const set = proto.setItem, remove = proto.removeItem
  proto.setItem = function (key, value) { set.call(this, key, value); if (this === window.localStorage && owns(key)) queue(key, String(value)) }
  proto.removeItem = function (key) { remove.call(this, key); if (this === window.localStorage && owns(key)) queue(key, null) }
  addEventListener('pagehide', flush)
}
