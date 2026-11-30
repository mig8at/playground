// El lado de la interfaz del puente con Claude (`server/src/main.rs`, `bin/studio`).
//
// El servidor recibe un comando por HTTP y se lo manda a esta ventana por SSE (`/api/bridge/stream`, evento `command`);
// acá se busca quién lo atiende (la página abierta registra los suyos) y se contesta con `/api/bridge/reply`. Lo que
// pasa —el comando, su resultado, lo que dice Claude— llega de vuelta por el mismo SSE (evento `activity`) y se muestra
// en el panel de Claude, mientras la hoja cambia a la vista. Sin el servidor (vite solo) no hay puente.
import { reactive, ref } from 'vue'
import { isDesktop, bridgePost } from './desktop'

export type Handler = (args: any) => unknown | Promise<unknown>

// Los comandos, por nombre. Una página registra los suyos al montarse y los saca al irse; el último que se registró
// gana (la revisión gana sobre el asistente, que gana sobre los de siempre).
const layers: Record<string, Handler>[] = []
export const registerRemote = (handlers: Record<string, Handler>) => {
    layers.push(handlers)
    return () => {
        const i = layers.indexOf(handlers)
        if (i >= 0) layers.splice(i, 1)
    }
}
const find = (cmd: string): Handler | undefined => {
    for (let i = layers.length - 1; i >= 0; i--) if (layers[i][cmd]) return layers[i][cmd]
}
export const remoteCommands = () => [...new Set(layers.flatMap(l => Object.keys(l)))].sort()

// La actividad que se ve en el panel de Claude.
export interface Activity { at: number; kind: 'say' | 'command' | 'result' | 'user' | 'error'; text: string; cmd?: string; ok?: boolean }
export const activity = reactive<Activity[]>([])
export const lastClaudeAt = ref(0)
export const bridgeUrl = ref<string | null>(null)
const push = (a: Activity) => {
    activity.push(a)
    if (activity.length > 200) activity.splice(0, activity.length - 200)
}

// Cómo se cuenta un comando en el panel: en español, corto.
const describe = (cmd: string, args: any): string => {
    const a = args || {}
    switch (cmd) {
        case 'open': return `Abre ${a.name || a.path}`
        case 'page': return `Va a la página ${a.page}`
        case 'view': return `Cambia a la vista ${a.view}`
        case 'select': return `Señala ${a.ref}`
        case 'set-id': return `Cambia el id de ${a.ref} a ${a.id}`
        case 'move': return `Mueve ${a.ref}`
        case 'remove': return `Quita ${a.ref}`
        case 'fit': return a.ref ? `Estira ${a.ref} hasta su máximo` : 'Estira los datos hasta su máximo'
        case 'add-text': return `Agrega ${a.id} en la página ${a.page}`
        case 'save': return `Guarda como ${a.name}`
        case 'export': return `Exporta ${a.doc ? `${a.project}/${a.doc}` : a.project}`
        case 'examples': return `Genera los ejemplos de ${a.project}`
        case 'catalog-export': return 'Exporta el catálogo'
        case 'catalog-import': return `Importa el catálogo de ${a.name}`
        case 'import': return `Importa ${a.name}${a.project ? ` en ${a.project}` : ''}`
        case 'next': return 'Pasa a guardar'
        case 'shot': return `Mira la página ${a.page ?? ''}`.trim()
        case 'lines': return `Lee el texto de la página ${a.page ?? ''}`.trim()
        case 'fields': return 'Lee los campos'
        case 'state': return 'Mira dónde está el estudio'
        case 'go': return `Va a ${a.path}`
        default: return cmd
    }
}
// Los que sólo leen no llenan el panel: se cuentan en una línea y sin resultado.
const QUIET = new Set(['state', 'fields', 'lines', 'shot', 'help', 'screen'])
// Y éstos ni se cuentan: son de la terminal, no cambian nada que Miguel vea.
const HIDDEN = new Set(['state', 'help', 'screen'])

let started = false
export const startRemote = async () => {
    if (!isDesktop || started) return
    started = true
    bridgeUrl.value = await fetch('/api/bridge/info').then(r => r.json()).then(i => i.url ?? null).catch(() => null)

    // EventSource se reconecta solo si el servidor se reinicia.
    const source = new EventSource('/api/bridge/stream')
    source.addEventListener('command', async (m) => {
        const { id, cmd, args } = JSON.parse((m as MessageEvent).data) as { id: number; cmd: string; args: any }
        lastClaudeAt.value = Date.now()
        const handler = cmd === 'help' ? () => ({ commands: remoteCommands() }) : find(cmd)
        let reply: any
        if (!handler) {
            reply = { ok: false, error: `«${cmd}» no se puede acá. Se puede: ${remoteCommands().join(', ')}` }
        } else {
            try {
                reply = { ok: true, result: (await handler(args)) ?? null }
            } catch (e: any) {
                reply = { ok: false, error: e?.message || String(e) }
            }
        }
        await bridgePost('reply', { id, reply })
    })

    source.addEventListener('activity', (m) => {
        const e = JSON.parse((m as MessageEvent).data)
        if (HIDDEN.has(e.cmd)) return
        if (e.type === 'command') {
            if (e.cmd === 'say') push({ at: e.at, kind: 'say', text: e.args?.text || '' })
            else push({ at: e.at, kind: 'command', cmd: e.cmd, text: describe(e.cmd, e.args) })
        } else if (e.type === 'result') {
            if (e.cmd === 'say') return
            const ok = e.reply?.ok === true
            // Al comando se le marca cómo terminó; si falló, se dice por qué.
            for (let i = activity.length - 1; i >= 0; i--) {
                if (activity[i].kind === 'command' && activity[i].cmd === e.cmd && activity[i].ok === undefined) { activity[i].ok = ok; break }
            }
            if (!ok) push({ at: e.at, kind: 'error', text: e.reply?.error || 'falló' })
            else if (!QUIET.has(e.cmd) && typeof e.reply?.result?.note === 'string') push({ at: e.at, kind: 'result', text: e.reply.result.note })
        }
    })

    // Los de siempre, en cualquier página.
    registerRemote({
        say: () => null,
        // Lo que se ve escrito en la ventana: un diálogo que espera a Miguel, el aviso, el panel de Claude, la barra de
        // abajo. Para saber si algo quedó esperando una confirmación.
        screen: () => {
            const text = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)]
                .filter(el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
                .map(el => el.innerText.replace(/\n{2,}/g, '\n').trim()).filter(Boolean)
            return {
                route: location.pathname,
                dialog: text('[role="dialog"], .dialog, .modal'),
                toast: text('.fixed.bottom-6'),
                claude: text('.as-claude'),
                statusbar: text('.statusbar, .app-statusbar, .as-foot'),
                heading: text('h1, .region-head .region-title'),
            }
        },
    })
}

// Dónde está el estudio: App pone la ruta y el ambiente, cada página lo suyo (el paso del asistente, la página que se
// ve, el campo elegido). Claude lo lee con `bin/studio state` y lo ve pasar con `watch`.
export const studioState = reactive<Record<string, unknown>>({})
let stateTimer: number | undefined
export const publishState = (state: Record<string, unknown>) => {
    if (!isDesktop) return
    window.clearTimeout(stateTimer)
    stateTimer = window.setTimeout(() => { bridgePost('state', state).catch(() => {}) }, 150)
}

// Algo que hizo Miguel (elegir un campo, cambiar de página), para que Claude lo vea en `watch`.
export const logUser = (text: string) => {
    if (!isDesktop) return
    bridgePost('log', { text }).catch(() => {})
}

// Una referencia que pidió abrir Claude: el asistente la toma al montarse.
let pendingReference: File | null = null
export const takePendingReference = () => {
    const f = pendingReference
    pendingReference = null
    return f
}
export const setPendingReference = (name: string, base64: string) => {
    const bin = atob(base64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    pendingReference = new File([bytes], name)
}
