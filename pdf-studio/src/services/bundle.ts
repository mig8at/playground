// Exportar e importar documentos como .zip, para pasarlos a mano de un ambiente a otro (de local a develop, de develop a
// producción). Por dentro, el .zip es lo que guarda pdf-mapper-service en su bucket, más el catálogo de esos ids:
//
//   <proyecto>/<documento>.pdf    la plantilla
//   <proyecto>/<documento>.json   el mapper
//   fields.json                   las entradas del catálogo de los ids que usan los documentos, para que el ambiente
//                                 de destino tenga los que le falten
//
// Al importar también se acepta un .zip de un solo documento con `template.pdf` y `mapper.json` sueltos (el documento
// toma el nombre del .zip).
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import type { CatalogField } from './types'
import { isDesktop, saveOnThisMac } from './desktop'

export interface BundleDoc { project: string; doc: string; template: Uint8Array; mapper: any }
export interface Bundle { docs: BundleDoc[]; fields: CatalogField[] }

// Los ids que usa un mapper, en todas sus páginas (las claves numéricas).
export const mapperIds = (mapper: any): string[] => {
    const ids = new Set<string>()
    for (const [key, page] of Object.entries(mapper || {})) {
        if (!/^\d+$/.test(key)) continue
        for (const f of (page as any)?.fields || []) if (f?.id) ids.add(f.id)
    }
    return [...ids]
}

export function packBundle(bundle: Bundle): Uint8Array {
    const files: Record<string, Uint8Array> = {}
    for (const d of bundle.docs) {
        files[`${d.project}/${d.doc}.pdf`] = d.template
        files[`${d.project}/${d.doc}.json`] = strToU8(JSON.stringify(d.mapper, null, 2))
    }
    files['fields.json'] = strToU8(JSON.stringify({ fields: bundle.fields }, null, 2))
    return zipSync(files, { level: 6 })
}

const isPdf = (b: Uint8Array) => b.length > 4 && strFromU8(b.subarray(0, 5)) === '%PDF-'
const SLUG = /^[a-z0-9][a-z0-9-]*$/

// `zipName`: el nombre del .zip sin extensión, para el caso de `template.pdf` + `mapper.json` sueltos.
export function unpackBundle(data: Uint8Array, zipName = 'documento'): Bundle {
    let entries: Record<string, Uint8Array>
    try {
        entries = unzipSync(data)
    } catch {
        throw new Error('no es un .zip válido')
    }
    // Se ignora lo que agrega el Finder al comprimir (__MACOSX, .DS_Store).
    const names = Object.keys(entries).filter(n => !n.startsWith('__MACOSX/') && !n.endsWith('/') && !/(^|\/)\.DS_Store$/.test(n))
    const docs: BundleDoc[] = []
    const parseJson = (name: string) => {
        try { return JSON.parse(strFromU8(entries[name])) } catch { throw new Error(`${name} no es un JSON válido`) }
    }
    const loose = names.find(n => /(^|\/)template\.pdf$/.test(n))
    if (loose) {
        const mapperName = names.find(n => /(^|\/)mapper\.json$/.test(n))
        if (!mapperName) throw new Error('trae template.pdf pero no mapper.json')
        const doc = zipName.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'documento'
        docs.push({ project: '', doc, template: entries[loose], mapper: parseJson(mapperName) })
    } else {
        for (const name of names) {
            const m = name.match(/^(?:.*\/)?([^/]+)\/([^/]+)\.pdf$/)
            if (!m) continue
            const [, project, doc] = m
            const jsonName = name.replace(/\.pdf$/, '.json')
            if (!entries[jsonName]) throw new Error(`${name} no tiene su mapper (${doc}.json)`)
            if (!SLUG.test(project) || !SLUG.test(doc)) throw new Error(`«${project}/${doc}»: los nombres van en minúsculas, números y guiones`)
            docs.push({ project, doc, template: entries[name], mapper: parseJson(jsonName) })
        }
    }
    if (!docs.length) throw new Error('no trae documentos (<proyecto>/<documento>.pdf con su .json, o template.pdf con mapper.json)')
    for (const d of docs) {
        if (!isPdf(d.template)) throw new Error(`la plantilla de ${d.doc} no es un PDF`)
        if (!mapperIds(d.mapper).length && !d.mapper?.['1']) throw new Error(`el mapper de ${d.doc} no tiene páginas`)
    }
    const fieldsName = names.find(n => /(^|\/)fields\.json$/.test(n))
    const fields: CatalogField[] = fieldsName ? (parseJson(fieldsName).fields || []) : []
    return { docs, fields }
}

// Guarda los bytes donde elija la persona: con su servidor, con el diálogo de guardar de macOS; sin él, como descarga.
// Devuelve la ruta elegida (con el servidor) o null si se canceló.
export async function saveBytes(name: string, bytes: Uint8Array): Promise<string | null> {
    const ext = name.split('.').pop() || 'zip'
    if (isDesktop) return saveOnThisMac(name, bytes)
    const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: ext === 'json' ? 'application/json' : 'application/zip' }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return name
}

export const toBase64 = (bytes: Uint8Array) => {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
}
export const fromBase64 = (b64: string) => {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
}

// Elegir un archivo de la Mac (o del navegador) con un input: sirve igual en la app.
export const pickFile = (accept: string) => new Promise<File | null>(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] || null)
    input.oncancel = () => resolve(null)
    input.click()
})

// Los campos de un catálogo exportado: un .json ({fields}), el fields.json suelto de un documento, o un .zip de
// documentos (se toma su fields.json).
export function catalogFromFile(name: string, data: Uint8Array): CatalogField[] {
    let json: any
    if (/\.zip$/i.test(name)) {
        const entries = unzipSync(data)
        const f = Object.keys(entries).find(n => /(^|\/)fields\.json$/.test(n))
        if (!f) throw new Error('el .zip no trae fields.json')
        json = JSON.parse(strFromU8(entries[f]))
    } else {
        try { json = JSON.parse(strFromU8(data)) } catch { throw new Error('no es un JSON válido') }
    }
    const fields = Array.isArray(json) ? json : json?.fields
    if (!Array.isArray(fields)) throw new Error('no trae una lista de campos (fields)')
    const bad = fields.find((f: any) => !f || typeof f.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(f.id) || !['text', 'checkbox', 'table'].includes(f.type))
    if (bad) throw new Error(`campo inválido: ${JSON.stringify(bad).slice(0, 80)}`)
    return fields
}
