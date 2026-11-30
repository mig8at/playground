// El ambiente del servicio con el que trabaja el editor: UNO a la vez.
//
// Antes una sola VPN llegaba a develop y a producción, y «Sincronizar» escribía en los dos. Ahora cada uno tiene su
// VPN, así que el editor trabaja contra el ambiente elegido en la barra de abajo: lee, previsualiza y escribe sólo ahí.
// La elección se recuerda en este navegador; sin elección, manda VITE_PDF_MAPPER_TARGET (`local`) y si no, develop.

export type EnvKey = 'local' | 'develop' | 'production'

export interface EnvInfo {
    key: EnvKey
    label: string
    short: string
    url: string
    // Por dónde le habla la página: el proxy de vite (`vite.config.ts`), en el mismo origen. Así no hay CORS y Cockpit
    // no bloquea el HTTP sin TLS hacia los de la VPN.
    base: string
    // Qué hace falta para llegar.
    reach: string
}

export const ENVS: Record<EnvKey, EnvInfo> = {
    local: { key: 'local', label: 'Local', short: 'local', url: 'http://localhost:8080', base: '/svc/local', reach: 'el servicio corriendo en tu máquina (:8080)' },
    develop: { key: 'develop', label: 'Develop', short: 'dev', url: 'http://pdf-mapper-service.inertia-develop:8080', base: '/svc/develop', reach: 'la VPN de desarrollo' },
    production: { key: 'production', label: 'Producción', short: 'prod', url: 'http://pdf-mapper-service.inertia-production:8080', base: '/svc/production', reach: 'la VPN de producción' },
}
export const ENV_ORDER: EnvKey[] = ['local', 'develop', 'production']

const STORAGE_KEY = 'pdf_mapper_env'

const readStored = (): EnvKey | null => {
    try {
        const v = localStorage.getItem(STORAGE_KEY)
        return v && v in ENVS ? (v as EnvKey) : null
    } catch {
        return null
    }
}

const fromBuild = (): EnvKey | null => {
    const v = import.meta.env.VITE_PDF_MAPPER_TARGET as string | undefined
    return v && v in ENVS ? (v as EnvKey) : null
}

export const currentEnv: EnvInfo = ENVS[readStored() || fromBuild() || 'develop']

// Cambiar de ambiente recarga la página: el catálogo, los proyectos y los documentos son de cada ambiente.
export const setEnv = (key: EnvKey) => {
    try { localStorage.setItem(STORAGE_KEY, key) } catch { /* sin almacenamiento: dura hasta recargar */ }
    window.location.reload()
}

// ¿Contesta el servicio de ese ambiente? Sin la VPN del ambiente, el host no resuelve y falla enseguida.
export const probeEnv = async (key: EnvKey): Promise<{ ok: boolean; ms: number }> => {
    const t0 = performance.now()
    try {
        const res = await fetch(`${ENVS[key].base}/api/projects?probe=${Date.now()}`, { signal: AbortSignal.timeout(4000), cache: 'no-store' })
        return { ok: res.ok, ms: Math.round(performance.now() - t0) }
    } catch {
        return { ok: false, ms: Math.round(performance.now() - t0) }
    }
}
