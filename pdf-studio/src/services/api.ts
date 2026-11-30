// El cliente del pdf-mapper-service. Habla SÓLO con el ambiente elegido en la barra de abajo (`env.ts`): el servicio
// es la única fuente de verdad (no hay copias en el navegador).
import { currentEnv } from './env'
import type { Catalog } from './types'

const BASE = currentEnv.base

// Todo se corta a los 20 s: sin la VPN del ambiente, una llamada podía quedar colgada sin aviso.
const TIMEOUT_MS = 20000
const call = (path: string, init: RequestInit = {}) =>
    fetch(`${BASE}${path}`, { cache: 'no-store', ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })

const json = async <T>(path: string, fallback: T): Promise<T> => {
    try {
        const res = await call(path)
        return res.ok ? await res.json() : fallback
    } catch {
        return fallback
    }
}

export const api = {
    getProjects: () => json<{ projects?: string[] }>(`/api/projects`, { projects: [] }),
    getDocuments: (projectId: string) => json<{ documents?: string[] }>(`/api/projects/${projectId}/documents`, { documents: [] }),
    getCatalog: () => json<Catalog | null>(`/api/fields`, null),
    // Para escribir el catálogo hay que saber si NO existe (404: se parte del de por defecto) o si no se pudo leer
    // (error: no se escribe, para no pisarlo con sólo los ids nuevos).
    async readCatalog(): Promise<{ state: 'ok'; catalog: Catalog } | { state: 'missing' } | { state: 'error'; reason: string }> {
        try {
            const res = await call(`/api/fields`)
            if (res.status === 404) return { state: 'missing' }
            if (!res.ok) return { state: 'error', reason: `HTTP ${res.status}` }
            const catalog = await res.json()
            return catalog?.fields ? { state: 'ok', catalog } : { state: 'error', reason: 'respuesta sin campos' }
        } catch (e: any) {
            return { state: 'error', reason: e?.message || 'sin respuesta' }
        }
    },

    async getTemplate(projectId: string, docId: string): Promise<ArrayBuffer> {
        const res = await call(`/api/projects/${projectId}/documents/${docId}/template`)
        if (!res.ok) throw new Error(`plantilla: ${res.status}`)
        return res.arrayBuffer()
    },
    async getMapper(projectId: string, docId: string): Promise<any> {
        const res = await call(`/api/projects/${projectId}/documents/${docId}/mapper`)
        if (!res.ok) throw new Error(`mapper: ${res.status}`)
        return res.json()
    },

    async uploadTemplate(projectId: string, docId: string, data: ArrayBuffer) {
        const form = new FormData()
        form.append('file', new Blob([data], { type: 'application/pdf' }), `${docId}.pdf`)
        const res = await call(`/api/projects/${projectId}/documents/${docId}/template`, { method: 'POST', body: form })
        return res.ok
    },
    async uploadMapper(projectId: string, docId: string, mapper: any) {
        const res = await call(`/api/projects/${projectId}/documents/${docId}/mapper`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mapper),
        })
        return res.ok
    },
    async uploadCatalog(catalog: Catalog) {
        const res = await call(`/api/fields`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(catalog) })
        return res.ok
    },
    // Convierte un Word (u .odt, .rtf) a PDF con LibreOffice en el servicio. No guarda nada. Tarda segundos: tiene su
    // propio tope, más largo que el del resto.
    // Devuelve el PDF y cuántos cambios con control de cambios tenía el Word sin aceptar (el servicio los acepta).
    async convertToPdf(file: File): Promise<{ pdf: ArrayBuffer; acceptedChanges: number }> {
        const form = new FormData()
        form.append('file', file, file.name)
        const res = await fetch(`${BASE}/api/convert`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) })
        if (!res.ok) {
            const msg = await res.json().then(j => j?.error).catch(() => '')
            throw new Error(msg || `el servicio respondió ${res.status}`)
        }
        return { pdf: await res.arrayBuffer(), acceptedChanges: Number(res.headers.get('X-Tracked-Changes-Accepted') || 0) }
    },
    // Genera el PDF lleno con unos valores, con el código del servicio: lo que vería un cliente.
    async generate(projectId: string, docId: string, values: Record<string, unknown>): Promise<ArrayBuffer> {
        const res = await call(`/api/projects/${projectId}/documents/${docId}/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(values),
        })
        if (!res.ok) throw new Error(`generar ${docId}: ${res.status}`)
        return res.arrayBuffer()
    },

    async deleteDocument(projectId: string, docId: string, deleteKey: string) {
        try {
            const res = await call(`/api/projects/${projectId}/documents/${docId}`, { method: 'DELETE', headers: { 'X-Delete-Key': deleteKey } })
            return { ok: res.ok, status: res.status }
        } catch {
            return { ok: false, status: 0 }
        }
    },
    async deleteProject(projectId: string, deleteKey: string) {
        try {
            const res = await call(`/api/projects/${projectId}`, { method: 'DELETE', headers: { 'X-Delete-Key': deleteKey } })
            return { ok: res.ok, status: res.status }
        } catch {
            return { ok: false, status: 0 }
        }
    },
}
