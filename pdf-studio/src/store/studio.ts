// El estado del estudio: catálogo, proyectos y documentos del ambiente elegido, y los avisos y diálogos.
//
// No hay edición manual ni borradores locales: un documento se crea con el asistente (plantilla + mapper armados
// solos) y se guarda directo en el servicio del ambiente de la barra de abajo.
import { defineStore } from 'pinia'
import { api } from '../services/api'
import { currentEnv } from '../services/env'
import { DEFAULT_CATALOG_FIELDS } from '../services/catalogDefaults'
import type { Catalog, CatalogField } from '../services/types'
import { mapperIds, packBundle, unpackBundle, saveBytes, pickFile, catalogFromFile, type Bundle } from '../services/bundle'
import { demoValuesFromMapper } from '../auto/demo'
import { zipSync } from 'fflate'

type DialogState = {
    type: 'confirm' | 'prompt'
    title: string
    message: string
    defaultValue?: string
    inputType?: 'text' | 'password'
    confirmText: string
    danger: boolean
    resolve: (v: any) => void
} | null

export const useStudio = defineStore('studio', {
    state: () => ({
        catalog: { fields: [] as CatalogField[], metadata: { updatedAt: 0 } } as Catalog,
        // true si el servicio no tenía catálogo y se muestra el de por defecto (todavía no está guardado allá).
        catalogIsDefault: false,
        catalogLoaded: false,
        projects: [] as string[],
        documents: [] as string[],
        toastMsg: '',
        toastType: '' as '' | 'success' | 'error',
        isToastVisible: false,
        dialog: null as DialogState,
    }),
    getters: {
        catalogById: (state) => {
            const map: Record<string, CatalogField> = {}
            state.catalog.fields.forEach(f => { map[f.id] = f })
            return map
        },
    },
    actions: {
        showToast(msg: string, type: 'success' | 'error' = 'success') {
            this.toastMsg = msg
            this.toastType = type
            this.isToastVisible = true
            setTimeout(() => { this.isToastVisible = false }, 3500)
        },
        confirm(message: string, options: { title?: string; confirmText?: string; danger?: boolean } = {}): Promise<boolean> {
            return new Promise(resolve => {
                this.dialog = { type: 'confirm', title: options.title || 'Confirmar', message, confirmText: options.confirmText || 'Aceptar', danger: options.danger || false, resolve }
            })
        },
        promptInput(message: string, defaultValue = '', options: { title?: string; confirmText?: string; inputType?: 'text' | 'password' } = {}): Promise<string | null> {
            return new Promise(resolve => {
                this.dialog = { type: 'prompt', title: options.title || 'Entrada', message, defaultValue, inputType: options.inputType || 'text', confirmText: options.confirmText || 'Aceptar', danger: false, resolve }
            })
        },
        resolveDialog(value: any) {
            if (!this.dialog) return
            const dlg = this.dialog
            this.dialog = null
            dlg.resolve(value)
        },

        async loadCatalog() {
            const remote = await api.getCatalog()
            if (remote?.fields?.length) {
                this.catalog = remote
                this.catalogIsDefault = false
            } else {
                this.catalog = { fields: JSON.parse(JSON.stringify(DEFAULT_CATALOG_FIELDS)), metadata: { updatedAt: 0 } }
                this.catalogIsDefault = true
            }
            this.catalogLoaded = true
        },
        async loadProjects() {
            const data = await api.getProjects()
            this.projects = (data.projects || []).slice().sort()
        },
        async loadDocuments(projectId: string) {
            const data = await api.getDocuments(projectId)
            this.documents = (data.documents || []).slice().sort()
        },

        // Guarda un documento armado por el asistente en el servicio del ambiente: la plantilla, su mapper y, si los
        // hay, los ids nuevos en el catálogo (sólo se agregan: el catálogo no se edita ni se borra).
        async saveDocument(projectId: string, docId: string, template: Uint8Array, mapper: any, newFields: CatalogField[]): Promise<boolean> {
            // Un documento que ya existe se reemplaza sólo si se confirma; en producción, escribiendo su nombre: es el
            // que se usa para firmar y no tiene respaldo.
            const existing = (await api.getDocuments(projectId)).documents || []
            if (existing.includes(docId)) {
                if (currentEnv.key === 'production') {
                    const typed = await this.promptInput(
                        `«${projectId}/${docId}» ya existe en PRODUCCIÓN y se usa para firmar. Reemplazarlo cambia los documentos que se generan desde ya, y no hay copia. Escribí su nombre para reemplazarlo:`,
                        '', { title: 'Reemplazar en producción', confirmText: 'Reemplazar' },
                    )
                    if (typed?.trim() !== docId) { if (typed !== null) this.showToast('El nombre no coincide: no se guardó', 'error'); return false }
                } else {
                    const ok = await this.confirm(`«${projectId}/${docId}» ya existe en ${currentEnv.label}: se reemplazan su plantilla y su mapper.`, { title: 'Reemplazar documento', confirmText: 'Reemplazar', danger: true })
                    if (!ok) return false
                }
            } else if (currentEnv.key !== 'local') {
                const ok = await this.confirm(
                    `Se va a guardar «${projectId}/${docId}» en ${currentEnv.label.toUpperCase()}${newFields.length ? `, y ${newFields.length} ids nuevos en su catálogo` : ''}.`,
                    { title: `Guardar en ${currentEnv.label}`, confirmText: 'Guardar', danger: currentEnv.key === 'production' },
                )
                if (!ok) return false
            }
            try {
                if (!(await api.uploadTemplate(projectId, docId, template.slice().buffer))) throw new Error('plantilla')
                if (!(await api.uploadMapper(projectId, docId, mapper))) throw new Error('mapper')
                if (newFields.length) {
                    // Se relee el catálogo justo antes, para no pisar ids que alguien haya agregado mientras tanto. Si no
                    // se puede leer, no se escribe: subirlo con sólo los ids nuevos borraría el resto.
                    const read = await api.readCatalog()
                    if (read.state === 'error') throw new Error(`catálogo sin leer (${read.reason}); la plantilla y el mapper sí quedaron`)
                    const fresh = read.state === 'ok' ? read.catalog : { fields: JSON.parse(JSON.stringify(DEFAULT_CATALOG_FIELDS)) as CatalogField[], metadata: { updatedAt: 0 } }
                    const have = new Set(fresh.fields.map((f: CatalogField) => f.id))
                    const merged = { fields: [...fresh.fields, ...newFields.filter(f => !have.has(f.id))], metadata: { ...fresh.metadata, updatedAt: Date.now() } }
                    if (!(await api.uploadCatalog(merged))) throw new Error('catálogo')
                    this.catalog = merged
                    this.catalogIsDefault = false
                }
                this.showToast(`Guardado en ${currentEnv.label}: ${projectId}/${docId}`, 'success')
                return true
            } catch (e: any) {
                this.showToast(`No se pudo guardar (${e?.message || 'error'}) en ${currentEnv.label}`, 'error')
                return false
            }
        },

        // Los documentos de un proyecto (todos, o los que se pidan) como paquete para exportar: plantilla y mapper tal
        // como están en el servicio, y las entradas del catálogo de los ids que usan.
        async exportBundle(projectId: string, docIds?: string[]): Promise<Bundle> {
            if (!this.catalogLoaded) await this.loadCatalog()
            const ids = docIds?.length ? docIds : ((await api.getDocuments(projectId)).documents || [])
            if (!ids.length) throw new Error(`«${projectId}» no tiene documentos en ${currentEnv.label}`)
            const docs = await Promise.all(ids.map(async doc => {
                const [template, mapper] = await Promise.all([api.getTemplate(projectId, doc), api.getMapper(projectId, doc)])
                return { project: projectId, doc, template: new Uint8Array(template), mapper }
            }))
            const used = new Set(docs.flatMap(d => mapperIds(d.mapper)))
            return { docs, fields: this.catalog.fields.filter(f => used.has(f.id)) }
        },

        // Los documentos de un proyecto llenos con los datos demo, generados por el servicio (lo que vería un cliente),
        // en un .zip con un PDF por documento: para que el equipo los revise. Sin mapper ni plantilla.
        // `only`: sólo esos documentos (los demás del proyecto no van).
        async examplesZip(projectId: string, only?: string[]): Promise<{ zip: Uint8Array; docs: string[]; failed: string[] }> {
            if (!this.catalogLoaded) await this.loadCatalog()
            const all = ((await api.getDocuments(projectId)).documents || []) as string[]
            const missing = (only || []).filter(d => !all.includes(d))
            if (missing.length) throw new Error(`no están en ${projectId} (${currentEnv.label}): ${missing.join(', ')}`)
            const docs = only?.length ? only : all
            if (!docs.length) throw new Error(`«${projectId}» no tiene documentos en ${currentEnv.label}`)
            const files: Record<string, Uint8Array> = {}
            const failed: string[] = []
            await Promise.all(docs.map(async doc => {
                try {
                    const mapper = await api.getMapper(projectId, doc)
                    files[`${doc}.pdf`] = new Uint8Array(await api.generate(projectId, doc, demoValuesFromMapper(this.catalogById, mapper)))
                } catch {
                    failed.push(doc)
                }
            }))
            if (!Object.keys(files).length) throw new Error(`el servicio no generó ninguno (${failed.join(', ')})`)
            return { zip: zipSync(files, { level: 6 }), docs: Object.keys(files).map(f => f.replace(/\.pdf$/, '')).sort(), failed }
        },

        // Con el botón: generar los ejemplos y guardarlos donde se elija.
        async downloadExamples(projectId: string) {
            try {
                const { zip, docs, failed } = await this.examplesZip(projectId)
                const where = await saveBytes(`${projectId}-ejemplos.zip`, zip)
                if (where) this.showToast(`Ejemplos de ${projectId}: ${docs.length} documento${docs.length > 1 ? 's' : ''}${failed.length ? ` (no se generaron: ${failed.join(', ')})` : ''}`, failed.length ? 'error' : 'success')
            } catch (e: any) {
                this.showToast(`No se pudieron generar los ejemplos: ${e?.message || e}`, 'error')
            }
        },

        // Exportar con el botón: arma el .zip y lo guarda donde se elija (en la app, con el diálogo de guardar).
        async exportZip(projectId: string, docId?: string) {
            try {
                const bundle = await this.exportBundle(projectId, docId ? [docId] : undefined)
                const name = `${projectId}${docId ? `-${docId}` : ''}-${currentEnv.short}.zip`
                const where = await saveBytes(name, packBundle(bundle))
                if (where) this.showToast(`Exportado: ${bundle.docs.length} documento${bundle.docs.length > 1 ? 's' : ''} de ${currentEnv.label}`, 'success')
            } catch (e: any) {
                this.showToast(`No se pudo exportar: ${e?.message || e}`, 'error')
            }
        },

        // Importar con el botón: elegir el .zip y subir lo que trae.
        async importZip(intoProject?: string): Promise<string[]> {
            const file = await pickFile('.zip,application/zip')
            if (!file) return []
            try {
                const bundle = unpackBundle(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.zip$/i, ''))
                const { saved } = await this.importBundle(bundle, intoProject)
                return saved
            } catch (e: any) {
                this.showToast(`No se pudo importar ${file.name}: ${e?.message || e}`, 'error')
                return []
            }
        },

        // Dónde se usa cada id del catálogo: lee los mappers de todos los documentos del ambiente. `onProgress` va
        // contando, porque en un ambiente con muchos documentos tarda.
        async catalogUsage(onProgress?: (done: number, total: number) => void): Promise<Record<string, string[]>> {
            const projects = ((await api.getProjects()).projects || []) as string[]
            const docs = (await Promise.all(projects.map(async p => ((await api.getDocuments(p)).documents || []).map((d: string) => `${p}/${d}`)))).flat()
            const usage: Record<string, string[]> = {}
            let done = 0
            onProgress?.(0, docs.length)
            // De a 6 a la vez: no se le pide todo junto al servicio.
            for (let i = 0; i < docs.length; i += 6) {
                await Promise.all(docs.slice(i, i + 6).map(async ref => {
                    const [p, d] = ref.split('/')
                    try {
                        for (const id of mapperIds(await api.getMapper(p, d))) (usage[id] ||= []).push(ref)
                    } catch { /* un mapper que no se lee no cuenta */ }
                    onProgress?.(++done, docs.length)
                }))
            }
            for (const refs of Object.values(usage)) refs.sort()
            return usage
        },

        // El catálogo del ambiente tal como lo tiene el servicio, en un .json.
        async exportCatalog() {
            try {
                const read = await api.readCatalog()
                if (read.state === 'error') throw new Error(read.reason)
                const catalog = read.state === 'ok' ? read.catalog : this.catalog
                const where = await saveBytes(`catalogo-${currentEnv.short}.json`, new TextEncoder().encode(JSON.stringify(catalog, null, 2)))
                if (where) this.showToast(`Catálogo exportado: ${catalog.fields.length} ids de ${currentEnv.label}`, 'success')
            } catch (e: any) {
                this.showToast(`No se pudo exportar el catálogo: ${e?.message || e}`, 'error')
            }
        },

        // Importa campos al catálogo del ambiente: sólo AGREGA los ids que no tiene. Uno que ya existe no se cambia
        // aunque difiera (lo usan documentos): se cuenta aparte. Siempre se confirma antes de escribir.
        async importCatalogFields(fields: CatalogField[], source: string): Promise<{ added: string[]; differ: string[]; same: number } | null> {
            const read = await api.readCatalog()
            if (read.state === 'error') throw new Error(`no se pudo leer el catálogo de ${currentEnv.label} (${read.reason}): no se escribe nada`)
            const fresh = read.state === 'ok' ? read.catalog : { fields: JSON.parse(JSON.stringify(DEFAULT_CATALOG_FIELDS)) as CatalogField[], metadata: { updatedAt: 0 } }
            const byId = new Map(fresh.fields.map((f: CatalogField) => [f.id, f]))
            const added = fields.filter(f => !byId.has(f.id))
            // Se compara sin importar el orden de las claves (un catálogo que pasó por otro programa puede traerlas ordenadas).
            const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)
            const differ = fields.filter(f => byId.has(f.id) && canon(byId.get(f.id)) !== canon(f)).map(f => f.id)
            const same = fields.length - added.length - differ.length
            if (!added.length) {
                this.showToast(`Nada que agregar: los ${fields.length} ids de ${source} ya están en ${currentEnv.label}${differ.length ? ` (${differ.length} distintos, no se cambian)` : ''}`, 'success')
                return { added: [], differ, same }
            }
            const ok = await this.confirm(
                `Se agregan ${added.length} ids al catálogo de ${currentEnv.label.toUpperCase()}: ${added.slice(0, 8).map(f => f.id).join(', ')}${added.length > 8 ? '…' : ''}.` +
                (differ.length ? ` ${differ.length} que ya existen con otros datos no se cambian.` : ''),
                { title: `Importar catálogo en ${currentEnv.label}`, confirmText: 'Agregar', danger: currentEnv.key === 'production' },
            )
            if (!ok) return null
            const merged = { fields: [...fresh.fields, ...added], metadata: { ...fresh.metadata, updatedAt: Date.now() } }
            if (!(await api.uploadCatalog(merged))) throw new Error('el servicio no guardó el catálogo')
            this.catalog = merged
            this.catalogIsDefault = false
            this.showToast(`Agregados ${added.length} ids al catálogo de ${currentEnv.label}`, 'success')
            return { added: added.map(f => f.id), differ, same }
        },

        // Importar catálogo con el botón: elegir el .json (o un .zip de documentos, por su fields.json).
        async importCatalog() {
            const file = await pickFile('.json,.zip,application/json,application/zip')
            if (!file) return null
            try {
                return await this.importCatalogFields(catalogFromFile(file.name, new Uint8Array(await file.arrayBuffer())), file.name)
            } catch (e: any) {
                this.showToast(`No se pudo importar ${file.name}: ${e?.message || e}`, 'error')
                return null
            }
        },

        // Importa un paquete al ambiente de la barra de abajo, documento por documento, con las mismas confirmaciones
        // que guardar (reemplazar, o escribir el nombre en producción). `intoProject` manda sobre el proyecto del .zip.
        // Los ids que el catálogo de acá no tiene se agregan desde el `fields.json` del paquete.
        async importBundle(bundle: Bundle, intoProject?: string): Promise<{ saved: string[]; skipped: string[] }> {
            if (!this.catalogLoaded) await this.loadCatalog()
            const saved: string[] = []
            const skipped: string[] = []
            for (const d of bundle.docs) {
                const project = intoProject || d.project
                if (!project) throw new Error(`no se sabe a qué proyecto va «${d.doc}»: importalo desde un proyecto`)
                const used = new Set(mapperIds(d.mapper))
                const fresh = bundle.fields.filter(f => used.has(f.id) && !this.catalogById[f.id])
                const ok = await this.saveDocument(project, d.doc, d.template, d.mapper, fresh)
                ;(ok ? saved : skipped).push(`${project}/${d.doc}`)
            }
            if (bundle.docs.length > 1) this.showToast(`Importados ${saved.length} de ${bundle.docs.length} en ${currentEnv.label}`, saved.length ? 'success' : 'error')
            return { saved, skipped }
        },

        async deleteDocument(projectId: string, docId: string) {
            const key = await this.promptInput(`Clave para eliminar «${docId}» de ${currentEnv.label}${currentEnv.key === 'production' ? ' (se usa para firmar y no hay copia)' : ''}:`, '', { title: 'Eliminar documento', confirmText: 'Eliminar', inputType: 'password' })
            if (key === null) return false
            const res = await api.deleteDocument(projectId, docId, key)
            if (res.status === 401) { this.showToast('Clave incorrecta', 'error'); return false }
            if (!res.ok && res.status !== 404) { this.showToast(`No se pudo eliminar en ${currentEnv.label}`, 'error'); return false }
            this.documents = this.documents.filter(d => d !== docId)
            this.showToast('Documento eliminado', 'success')
            return true
        },
        async deleteProject(projectId: string) {
            const key = await this.promptInput(`Clave para eliminar el proyecto «${projectId}» de ${currentEnv.label}:`, '', { title: 'Eliminar proyecto', confirmText: 'Eliminar', inputType: 'password' })
            if (key === null) return false
            const res = await api.deleteProject(projectId, key)
            if (res.status === 401) { this.showToast('Clave incorrecta', 'error'); return false }
            if (!res.ok && res.status !== 404) { this.showToast(`No se pudo eliminar en ${currentEnv.label}`, 'error'); return false }
            this.projects = this.projects.filter(p => p !== projectId)
            this.showToast('Proyecto eliminado', 'success')
            return true
        },
    },
})
