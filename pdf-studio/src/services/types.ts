// Los tipos que comparten el servicio y el editor: el catálogo de campos y las celdas de una tabla.

export type TableCell = {
    row?: number
    col?: number
    value?: string
    x?: number
    y?: number
    w?: number
    fontSize?: number
}

export type CatalogField = {
    id: string
    type: 'text' | 'checkbox' | 'table'
    label?: string
    options?: string[]
    defaultValue?: string | TableCell[]
}

export type Catalog = {
    fields: CatalogField[]
    metadata: { updatedAt: number; seededVersion?: number }
}
