// Lo simulado del asistente (prototipo): los pasos de la preparación, el nombre sugerido y los valores demo de los ids
// que el catálogo todavía no tiene. La detección de campos es real y vive en `detect.ts`.

export type ReferenceKind = 'pdf' | 'word' | 'unsupported'

export const REFERENCE_ACCEPT = '.pdf,.doc,.docx,.odt,.rtf,application/pdf'

export const referenceKind = (name: string): ReferenceKind => {
    const ext = name.toLowerCase().split('.').pop() || ''
    if (ext === 'pdf') return 'pdf'
    if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'word'
    return 'unsupported'
}

export type StepState = 'pending' | 'running' | 'done' | 'skipped' | 'failed'

export interface WorkflowStep {
    key: string
    title: string
    detail: string
    state: StepState
}

export const workflowFor = (kind: ReferenceKind, fileName: string): WorkflowStep[] => [
    { key: 'validate', title: 'Validando documento', detail: `Extensión, páginas y que no esté protegido · ${fileName}`, state: 'pending' },
    kind === 'word'
        ? { key: 'convert', title: 'Convirtiendo a PDF', detail: 'Con LibreOffice en el servicio: se conserva el diseño (fuentes, márgenes, logo y saltos de página)', state: 'pending' }
        : { key: 'convert', title: 'Convertir a PDF', detail: 'No hace falta: la referencia ya es un PDF', state: 'pending' },
    { key: 'markers', title: 'Buscando marcadores', detail: 'Los [Marcador] y los blancos ____ donde va un dato', state: 'pending' },
    { key: 'template', title: 'Armando la plantilla', detail: 'Se tapan los marcadores y se reserva el espacio para el dato más largo', state: 'pending' },
    { key: 'mapper', title: 'Asignando ids del catálogo', detail: 'Cada marcador con su campo; los que no existen quedan marcados como nuevos', state: 'pending' },
]

// El nombre del documento en el servicio es el TIPO que pide el backend para firmar (el mismo en todas las entidades:
// `terminos-y-condiciones`, `vinculacion`, `plan-de-pagos`…, medido en develop el 2026-11-24). Se reconoce por el título
// del archivo; si no, el título sin numeración ni nombres de entidad, en minúsculas y con guiones.
const KNOWN_TYPES: { re: RegExp; name: string }[] = [
    { re: /terminos? y condiciones/, name: 'terminos-y-condiciones' },
    { re: /vinculaci/, name: 'vinculacion' },
    { re: /plan de pagos/, name: 'plan-de-pagos' },
    { re: /pagare/, name: 'pagare' },
    { re: /autorizaci.*desembolso/, name: 'autorizacion-desembolso' },
    { re: /reglamento/, name: 'reglamento' },
    { re: /voucher|comprobante/, name: 'voucher' },
]
export const suggestName = (fileName: string): string => {
    const title = fileName.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const known = KNOWN_TYPES.find(k => k.re.test(title))
    if (known) return known.name
    return title
        .replace(/^[\d.\s_-]+/, '')
        .replace(/\b(creditop|banco|finandina|credifamilia)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .split('-').slice(0, 5).join('-') || 'documento'
}

// Valores demo de los ids que el catálogo todavía no tiene (los demás salen del `defaultValue` del catálogo).
export const DEMO_VALUES: Record<string, string> = {
    credit_amount_letters: 'CINCO MILLONES DE PESOS',
    fee_value_letters: 'CUATROCIENTOS CINCUENTA MIL',
    fianza_amount_letters: 'SETECIENTOS NOVENTA Y NUEVE MIL',
    insurance_quota_letters: 'DIECISÉIS MIL SEISCIENTOS OCHENTA',
    financial_protection_premium: '12.500',
    financial_protection_premium_letters: 'DOCE MIL QUINIENTOS',
    // El SHA-256 de un OTP de prueba (123456): así se ve la llave de firma en un documento firmado.
    otp_signature: '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92',
    pep_self_or_family: 'NO',
    pep_shareholder: 'NO',
    pep_start_date: '01/02/2020',
    pep_end_date: '31/12/2023',
    pep_entity: 'MINISTERIO DE HACIENDA',
    economic_activity: 'EMPLEADO',
}
