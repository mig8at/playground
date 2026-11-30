// Lo que el estudio hace con la ayuda de su servidor de la Mac (Rust, `server/`, :5261, por el proxy `/api` de vite):
// convertir un Word a PDF con el LibreOffice de la Mac en vez de pedírselo al servicio (así la conversión no depende de
// que el servidor del ambiente tenga LibreOffice), guardar un archivo con el diálogo de macOS y el puente con Claude.
//
// `isDesktop` es si ese servidor contesta: en Cockpit (`make pdf-studio`) siempre; con `vite` solo, no, y el estudio
// hace lo que puede una página (convertir en el servicio, descargar).

export interface LibreOfficeStatus { available: boolean; binary: string | null; fonts: string[] }

const probe = async (): Promise<LibreOfficeStatus | null> => {
    try {
        const r = await fetch('/api/libreoffice')
        return r.ok ? await r.json() : null
    } catch {
        return null
    }
}
const first = await probe()
export const isDesktop = first !== null

export const libreOfficeStatus = async (): Promise<LibreOfficeStatus> => {
    const s = await probe()
    if (!s) throw new Error('el servidor del estudio no contesta')
    return s
}

const failure = async (r: Response) => {
    const body = await r.json().catch(() => null)
    return new Error(body?.error || `${r.status} ${r.statusText}`)
}

export async function convertOnThisMac(file: File): Promise<{ pdf: ArrayBuffer; acceptedChanges: number; millis: number }> {
    const r = await fetch(`/api/convert?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file })
    if (!r.ok) throw await failure(r)
    const out: { pdf: string; accepted_changes: number; millis: number } = await r.json()
    const bin = atob(out.pdf)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return { pdf: bytes.buffer, acceptedChanges: out.accepted_changes, millis: out.millis }
}

// Guarda los bytes donde elija Miguel (el diálogo de guardar de macOS). Devuelve la ruta, o null si canceló.
export async function saveOnThisMac(name: string, bytes: Uint8Array): Promise<string | null> {
    const r = await fetch(`/api/save-file?name=${encodeURIComponent(name)}`, { method: 'POST', body: bytes.slice().buffer })
    if (!r.ok) throw await failure(r)
    return (await r.json()).path ?? null
}

// El puente con Claude, del lado de la ventana.
export const bridgePost = (path: 'reply' | 'state' | 'log', body: unknown) =>
    fetch(`/api/bridge/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
