// Valores de ejemplo para ver un documento lleno: los del catálogo (`defaultValue`) y, para los ids que todavía no
// tiene, unos inventados según el nombre.
import type { CatalogField } from '../services/types'
import { DEMO_VALUES } from './workflow'
import { demoFor } from './names'

type ById = Record<string, CatalogField | undefined>

export const demoText = (byId: ById, id: string): string => {
    const def = byId[id]?.defaultValue
    if (def !== undefined && def !== null && def !== '' && typeof def !== 'object') return String(def)
    if (DEMO_VALUES[id]) return DEMO_VALUES[id]
    return demoFor(id)
}

export const demoCheck = (byId: ById, id: string, options: { value: string }[]) => {
    const def = byId[id]?.defaultValue
    const v = Array.isArray(def) ? (def as any[])[0] : def
    return typeof v === 'string' && options.some(o => o.value === v) ? v : options[0]?.value
}

export const demoCell = (byId: ById, id: string, col: number, known: boolean, row: number): string => {
    if (!known) return `15/${String(((row + 7) % 12) + 1).padStart(2, '0')}/2026`
    if (col === 1) return String(row + 1)
    const def = byId[id]?.defaultValue
    const cells = Array.isArray(def) ? (def as any[]) : []
    const hit = cells.find(c => c.row === row + 1 && c.col === col) || cells.find(c => c.row === 1 && c.col === col)
    return hit ? String(hit.value) : '$0'
}

// Los valores demo de un documento guardado, tal como los pide el servicio para generarlo (texto, la opción de cada
// casilla y las celdas de cada tabla): para los PDF de ejemplo que se comparten con el equipo.
export const demoValuesFromMapper = (byId: ById, mapper: any): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    for (const [key, page] of Object.entries(mapper || {})) {
        if (!/^\d+$/.test(key)) continue
        for (const f of (page as any)?.fields || []) {
            if (!f?.id || f.id in out) continue
            if (f.type === 'checkbox') out[f.id] = demoCheck(byId, f.id, (f.options || []).map((o: any) => ({ value: o.id })))
            else if (f.type === 'table') out[f.id] = (Array.isArray(f.value) ? f.value : []).map((c: any) => ({ row: c.row, col: c.col, value: demoCell(byId, f.id, c.col, c.col < 100, c.row - 1) }))
            else out[f.id] = demoText(byId, f.id)
        }
    }
    return out
}
