// Lo detectado ↔ el mapper que guarda el pdf-mapper-service, con la geometría que usa su generador
// (`internal/infra/pdfgen/generator.go`):
// - texto: `x` es el borde izquierdo de la celda MENOS 7/1.5 pt (el servicio corre el texto esa distancia), `y` es la
//   línea base, `w` el ancho, y `fontSize` va en unidades del editor (pt × 1.5). Todo en fracciones de la hoja.
// - casilla: cada opción guarda el CENTRO de la X.
// - tabla: una celda por fila y columna, con la misma geometría que el texto.
import type { Box, Detected } from './detect'
import type { CatalogField, TableCell } from '../services/types'
import { labelFor } from './names'

export interface PageSize { w: number; h: number }

const PAD = 7 / 1.5
const SCALE = 1.5
const r5 = (n: number) => Math.round(n * 1e5) / 1e5

// Línea base y tamaño en pt de un recuadro detectado.
const baseline = (b: Box, p: PageSize) => b.top + (b.font * p.w * 0.9) / p.h
const pt = (b: Box, p: PageSize) => b.font * p.w

const textGeometry = (b: Box, p: PageSize) => ({
    x: r5(b.left - PAD / p.w),
    y: r5(baseline(b, p)),
    w: r5(b.width + PAD / p.w),
    fontSize: Math.round(pt(b, p) * SCALE),
})

export const buildMapper = (pages: Detected[][], sizes: PageSize[]) => {
    const out: Record<string, any> = { config: { globalFontSize: 15, globalFontWeight: 'normal' }, metadata: { updatedAt: Date.now() } }
    pages.forEach((list, i) => {
        const p = sizes[i]
        const fields: any[] = []
        for (const d of list) {
            if (d.kind === 'text') {
                fields.push({ id: d.id, type: 'text', ...textGeometry(d.box, p) })
            } else if (d.kind === 'checkbox') {
                fields.push({
                    id: d.id, type: 'checkbox', value: '',
                    options: d.options.map(o => ({ id: o.value, x: r5(o.box.left + o.box.width / 2), y: r5(baseline(o.box, p) - (pt(o.box, p) * 0.33) / p.h) })),
                })
            } else if (d.kind === 'table') {
                const cells: TableCell[] = []
                d.columns.forEach(c => {
                    for (let r = 0; r < d.rows; r++) {
                        const g = textGeometry({ ...c.box, top: c.box.top + r * d.rowPitch }, p)
                        cells.push({ row: r + 1, col: c.col, x: g.x, y: g.y, w: g.w, fontSize: g.fontSize })
                    }
                })
                fields.push({ id: d.id, type: 'table', value: cells })
            }
        }
        out[String(i + 1)] = { fields, guides: [] }
    })
    return out
}

// Lo inverso: el mapper guardado como «detectado», para mostrar un documento con la misma revisión que el asistente.
export const mapperToDetected = (mapper: any, sizes: PageSize[]): Detected[][] =>
    sizes.map((p, i) => {
        const page = mapper?.[String(i + 1)] || mapper?.pages?.[String(i + 1)]
        const out: Detected[] = []
        for (const f of page?.fields || []) {
            const font = (fs?: number) => ((fs || mapper?.config?.globalFontSize || 15) / SCALE) / p.w
            const boxFrom = (x: number, y: number, w: number, fs?: number): Box => {
                const fpt = (fs || mapper?.config?.globalFontSize || 15) / SCALE
                return { left: x + PAD / p.w, top: y - (fpt * 0.9) / p.h, width: Math.max(w - PAD / p.w, 0.01), height: (fpt * 1.25) / p.h, font: font(fs) }
            }
            if (f.type === 'text') {
                out.push({ kind: 'text', id: f.id, source: 'mapper', box: boxFrom(f.x, f.y, f.w, f.fontSize) })
            } else if (f.type === 'checkbox') {
                const s = 8 / p.w
                out.push({
                    kind: 'checkbox', id: f.id, source: 'mapper',
                    options: (f.options || []).map((o: any) => ({
                        label: o.id, value: o.id,
                        box: { left: o.x - s / 2, top: o.y - (8 / p.h) / 2, width: s, height: 8 / p.h, font: 8 / p.w },
                    })),
                })
            } else if (f.type === 'table') {
                const cells: TableCell[] = Array.isArray(f.value) ? f.value : []
                const cols = [...new Set(cells.map(c => c.col!))].sort((a, b) => a - b)
                const rows = Math.max(1, ...cells.map(c => c.row || 1))
                const at = (row: number, col: number) => cells.find(c => c.row === row && c.col === col)
                const pitch = (() => {
                    const a = at(1, cols[0]), b = at(2, cols[0])
                    return a && b ? (b.y! - a.y!) : 0
                })()
                out.push({
                    kind: 'table', id: f.id, source: 'mapper', rows, rowPitch: pitch, rowsFromGrid: false,
                    columns: cols.map(col => {
                        const c = at(1, col)!
                        return { source: `col ${col}`, name: `col ${col}`, col, known: col < 100, box: boxFrom(c.x!, c.y!, c.w!, c.fontSize) }
                    }),
                })
            }
        }
        return out
    })

// Rótulos de los ids que el estudio pone solo (no salen de un marcador de la referencia).
// Los ids que el catálogo no tiene, listos para agregar: con un rótulo legible y un valor de ejemplo.
export const newCatalogFields = (pages: Detected[][], catalogById: Record<string, CatalogField>, demo: (id: string) => string): CatalogField[] => {
    const out = new Map<string, CatalogField>()
    for (const d of pages.flat()) {
        if (d.kind === 'signature' || d.kind === 'note' || catalogById[d.id] || out.has(d.id)) continue
        // El nombre en español: el conocido, la pregunta del documento o las palabras del marcador (auto/names.ts).
        const label = labelFor(d.id, d.source)
        if (d.kind === 'text') out.set(d.id, { id: d.id, type: 'text', label, defaultValue: demo(d.id) })
        else if (d.kind === 'checkbox') out.set(d.id, { id: d.id, type: 'checkbox', label, options: d.options.map(o => o.value), defaultValue: d.options[0]?.value })
        else if (d.kind === 'table') out.set(d.id, { id: d.id, type: 'table', label })
    }
    return [...out.values()]
}
