// Detección de campos en una referencia PDF (prototipo del asistente).
//
// Lee el texto de cada página con pdf.js y reconoce cuatro tipos:
// - texto:   `[Marcador]`, o un blanco `____` cuyo rótulo dice qué dato es;
// - casilla: `[ ] Opción` / `( ) Opción`; las del mismo renglón son una pregunta con varias opciones;
// - tabla:   la fila modelo `[Plan.Columna]`; las filas de abajo se cuentan por las rayas de la cuadrícula;
// - firma:   `[Firma…]` y la raya de la firma son la LLAVE DE FIRMA (`otp_signature`, el SHA-256 del OTP con que firmó el
//            cliente: la firma es digital, no el nombre); `[Huella]` no es un dato.
// El id del catálogo sale de un diccionario de nombres comunes (lo que haría Claude, en chico). Lo que no se reconoce
// queda con un id nuevo sugerido.

export interface Box {
    left: number
    top: number
    width: number
    height: number
    // Tamaño de la letra del original, como fracción del ancho de la hoja.
    font: number
    // Ancho del marcador mismo (lo que hay que tapar en la plantilla), como fracción del ancho de la hoja.
    marker?: number
    // Dónde empieza el marcador, si el dato arranca antes (un marcador centrado en su celda usa la celda entera).
    markerX?: number
    // El espacio es una raya de «_» (un blanco de la referencia o el Word preparado): la plantilla la cambia por una
    // línea continua y gris. Va de `markerX` a `markerX + marker`.
    rule?: boolean
}

export interface TextField { kind: 'text'; id: string; source: string; box: Box }
export interface CheckOption { label: string; value: string; box: Box }
export interface CheckField { kind: 'checkbox'; id: string; source: string; options: CheckOption[] }
export interface TableColumn { source: string; name: string; col: number; known: boolean; box: Box }
export interface TableField { kind: 'table'; id: string; source: string; columns: TableColumn[]; rows: number; rowPitch: number; rowsFromGrid: boolean }
export interface SignatureZone { kind: 'signature'; id: string; source: string; box: Box }
// Un marcador que no es un dato (`[aquí]`, el lugar de un enlace en el texto legal): se muestra en la revisión, no va al
// mapper y la plantilla lo deja como está.
export interface Note { kind: 'note'; id: string; source: string; box: Box; reason: string }
export type Detected = TextField | CheckField | TableField | SignatureZone | Note

type TextItem = { str: string; transform: number[]; width: number }

// ── nombres → ids del catálogo ───────────────────────────────────────────────────────────────────────────────────
const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const norm = (s: string) =>
    s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

const MARKER_IDS: Record<string, string> = {
    // formulario de vinculación
    diasolicitud: 'filing_day', messolicitud: 'filing_month', aniosolicitud: 'filing_year', ciudadsolicitud: 'filing_city',
    fechasolicitud: 'filing_date', codigocliente: 'client_code',
    primernombre: 'first_name', segundonombre: 'middle_name', primerapellido: 'last_name', segundoapellido: 'second_last_name',
    nombrecompleto: 'full_name', nombrecompletorazonsocial: 'full_name', nombres: 'first_name',
    numerodocumento: 'document_number', numeroidentificacion: 'document_number', cedula: 'document_number',
    tipodocumento: 'document_type', fechaexpedicion: 'document_issue_date', lugarexpedicion: 'document_issue_place',
    dianacimiento: 'birth_day', mesnacimiento: 'birth_month', anionacimiento: 'birth_year', fechanacimiento: 'birth_date',
    lugarnacimiento: 'birth_place', nacionalidad: 'nationality',
    direccionresidencia: 'address', direccion: 'address', ciudadresidencia: 'city', departamentoresidencia: 'department',
    celular: 'cell_phone', numerocelular: 'cell_phone', telefono: 'phone', correo: 'email', correoelectronico: 'email',
    empresaempleador: 'company_name', razonsocialempleadoractual: 'company_name', cargo: 'job_position', codigociiu: 'ciiu_code',
    ingresosmensuales: 'monthly_income', ingresos: 'monthly_income', egresosmensuales: 'monthly_expenses',
    otrosingresos: 'other_income', totalactivos: 'total_assets', totalpasivos: 'total_liabilities',
    cargopep: 'pep_political_position_detail', entidadpep: 'pep_entity',
    // crédito
    montocredito: 'credit_amount', montoaprobado: 'credit_amount', smontoaprobadoletras: 'credit_amount_letters',
    plazo: 'fee_number', tasanmv: 'nominal_monthly_rate', tasanominalmesvencidaporce: 'nominal_monthly_rate',
    tasaea: 'interest_rate', tasaefectivaporcentaje: 'interest_rate',
    valorcuota: 'fee_value', montocuota: 'fee_value', valorcuotaletras: 'fee_value_letters', smontocuotaletras: 'fee_value_letters',
    montoaval: 'fianza_amount_iva', montoavalletras: 'fianza_amount_letters',
    montoprima: 'insurance_quota', montoprimaletras: 'insurance_quota_letters',
    proteccionfinanciera: 'financial_protection_premium', proteccionfinancieraletras: 'financial_protection_premium_letters',
    fechadesembolso: 'disbursement_date', diapago: 'payment_day', totalpagar: 'total_to_pay',
    nitempleador: 'employer_nit', fechaingreso: 'employment_start_date',
    // formulario de vinculación de Finandina
    actividadeconomica: 'economic_activity', valorgirar: 'supplier_transfer_amount', nombresubcomercio: 'supplier_name',
    // firma
    ciudadfirma: 'signature_city', diafirma: 'signature_day', mesfirma: 'signature_month', aniofirma: 'signature_year',
}

// Un blanco `____` se nombra por lo que tiene antes (y a veces después) en el renglón. En orden: gana la primera.
const BLANK_RULES: { before?: RegExp; after?: RegExp; id: string }[] = [
    { before: /pagare n[°o]\s*$/, id: 'promissory_note_number' },
    { before: /nombre del codeudor\s*$/, id: 'codebtor_name' },
    { before: /direccion del codeudor\s*$/, id: 'codebtor_address' },
    { before: /codeudor.{0,60}(c\.c\.|cedula).{0,20}n[°o]\s*$/, id: 'codebtor_document_number' },
    { before: /codeudor.{0,40}nombre:?\s*$/, id: 'codebtor_name' },
    { before: /(^|[^a-z])yo,?\s*$/, id: 'full_name' },
    { before: /nombre:?\s*$/, id: 'full_name' },
    { before: /(cedula de ciudadania|c\.c\.)\s*n[°o]\s*$/, id: 'document_number' },
    { before: /^n[°o]\s*$/, id: 'document_number' },
    { before: /expedida en\s*$/, id: 'document_issue_place' },
    { before: /se firma en la ciudad de\s*$/, id: 'signature_city' },
    { before: /ciudad de\s*$/, id: 'city' },
    { before: /la suma de\s*$/, id: 'credit_amount_letters' },
    { after: /^\s*pesos/, id: 'credit_amount_letters' },
    { before: /pesos \(\$\s*$/, id: 'credit_amount' },
    { after: /^\s*cuotas/, id: 'fee_number' },
    { before: /cuotas mensuales de \$\s*$/, id: 'fee_value' },
    { before: /a partir del\s*$/, id: 'first_payment_day' },
    { before: /tasa de\s*$/, id: 'interest_rate' },
    { before: /a los\s*$/, id: 'signature_day' },
    { before: /dias del mes de\s*$/, id: 'signature_month' },
]

// Preguntas con casillas → id del catálogo y sus opciones.
const CHECK_RULES: { q: RegExp; id: string; options: Record<string, string> }[] = [
    { q: /tipo de documento/, id: 'document_type_check', options: { cc: 'cc', ti: 'ti', ce: 'ce', pasaporte: 'pp', pp: 'pp' } },
    { q: /genero|sexo/, id: 'gender', options: { femenino: 'female', masculino: 'male', otro: 'other' } },
    { q: /ocupacion/, id: 'occupation', options: { empleado: 'employee', independiente: 'independent', pensionado: 'retired', rentista: 'capital_rentier', hogar: 'homemaker', estudiante: 'student', otro: 'other' } },
    { q: /cargo publico/, id: 'pep_public_power', options: { si: 'yes', no: 'no' } },
    { q: /reconocimiento publico/, id: 'pep_public_recognition', options: { si: 'yes', no: 'no' } },
    { q: /recursos publicos/, id: 'pep_public_funds', options: { si: 'yes', no: 'no' } },
    { q: /vinculo familiar/, id: 'pep_family_link', options: { si: 'yes', no: 'no' } },
    { q: /tratamiento de (mis )?datos/, id: 'data_processing_consent', options: { acepto: 'accepted' } },
    { q: /publicidad/, id: 'marketing_consent', options: { si: 'yes', no: 'no' } },
    { q: /vinculacion con el empleador|tipo de contrato/, id: 'contract_type', options: { terminoindefinido: 'indefinite', terminofijo: 'fixed_term', prestaciondeservicios: 'service', otro: 'other' } },
    { q: /codeudor/, id: 'has_codebtor', options: { concodeudor: 'yes', sincodeudor: 'no' } },
]

// Columnas del plan de pagos del catálogo (`payment_plan`), por su número de columna.
const PLAN_COLUMNS: Record<string, number> = {
    numero: 1, cuota_numero: 1, saldoinicial: 2, capital: 3, interes: 4, seguro: 5, fianza: 6, cuota: 7, saldofinal: 8,
}

const snake = (marker: string) =>
    marker.replace(/^s(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

export const idForMarker = (marker: string) => MARKER_IDS[norm(marker)] || snake(marker)

// La llave de firma: el SHA-256 del OTP con que firmó el cliente. Con ese nombre la inyecta el flujo de firma del
// catálogo por entidad (`DocumentSigningService::generateCatalogDocuments` y SigningV1, en legacy-backend): las plantillas
// nuevas la llaman así. Ver la convención completa en el README («Los campos»).
export const SIGNATURE_ID = 'otp_signature'

// Marcadores que no dicen qué dato son (`[SI/NO]` repetido en dos preguntas): el id sale de la pregunta del renglón.
const GENERIC_MARKER = /^(si\s*\/\s*no|x|valor|dato|campo|respuesta)$/i
const QUESTION_IDS: { q: RegExp; id: string }[] = [
    { q: /accionist|participacion accionaria/, id: 'pep_shareholder' },
    { q: /publicamente expuesta|\bpep\b/, id: 'pep_self_or_family' },
]
// Marcadores que son el lugar de un enlace en el texto, no un dato.
const LINK_MARKER = /^(aqui|aquí|aca|acá|link|enlace|ver mas|ver más)$/i

// Un rótulo con dos puntos y la celda vacía a su lado («Entidad:   ») es un dato sin marcador.
const LABEL_IDS: { label: RegExp; id: string }[] = [
    { label: /^entidad$/, id: 'pep_entity' },
    { label: /^fecha (de )?vinculacion$/, id: 'pep_start_date' },
    { label: /^fecha de retiro$/, id: 'pep_end_date' },
]

// ── texto de la página ───────────────────────────────────────────────────────────────────────────────────────────
interface Line { y: number; text: string; spans: { start: number; item: TextItem }[] }

// Un renglón puede tener columnas (la firma del deudor y la del codeudor, lado a lado): se parte donde hay un hueco
// grande. Devuelve dónde empieza el tramo de `k` en el texto y en x.
const segmentOf = (line: Line, k: number) => {
    let start = 0
    let x = line.spans[0]?.item.transform[4] ?? 0
    for (let i = 1; i < line.spans.length; i++) {
        const prev = line.spans[i - 1].item
        const cur = line.spans[i]
        if (cur.start > k) break
        if (cur.item.transform[4] - (prev.transform[4] + prev.width) > 30) { start = cur.start; x = cur.item.transform[4] }
    }
    return { start, x }
}
const segmentAtX = (line: Line | undefined, x: number) => {
    if (!line) return ''
    const starts = [0]
    for (let i = 1; i < line.spans.length; i++) {
        const prev = line.spans[i - 1].item
        if (line.spans[i].item.transform[4] - (prev.transform[4] + prev.width) > 30) starts.push(line.spans[i].start)
    }
    let best = 0
    for (const st of starts) { if (xAt(line, st).x <= x + 5) best = st }
    const next = starts.find(st => st > best) ?? line.text.length
    return line.text.slice(best, next)
}

// Renglones: primero se agrupan los pedazos por altura (una celda puede quedar medio punto más arriba que su pregunta) y
// después se ordena cada renglón de izquierda a derecha. Entre dos pedazos va un espacio sólo si hay hueco entre ellos:
// un marcador partido en dos («[aq» + «uí]») tiene que volver a quedar junto.
const toLines = (items: TextItem[]): Line[] => {
    const groups: { y: number; items: TextItem[] }[] = []
    for (const it of items.filter(i => i.str).slice().sort((a, b) => b.transform[5] - a.transform[5])) {
        const y = it.transform[5]
        let g = groups.find(l => Math.abs(l.y - y) < 1.5)
        if (!g) { g = { y, items: [] }; groups.push(g) }
        g.items.push(it)
    }
    return groups.map(g => {
        const line: Line = { y: g.y, text: '', spans: [] }
        let prevEnd = -Infinity
        for (const it of g.items.sort((a, b) => a.transform[4] - b.transform[4])) {
            const size = Math.hypot(it.transform[2], it.transform[3]) || 10
            const gap = it.transform[4] - prevEnd
            if (line.text && !line.text.endsWith(' ') && !it.str.startsWith(' ') && gap > size * 0.12) line.text += ' '
            line.spans.push({ start: line.text.length, item: it })
            line.text += it.str
            prevEnd = it.transform[4] + it.width
        }
        return line
    })
}

// Dónde cae la letra `k` dentro de un pedazo de texto: pdf.js da el ancho del pedazo entero, no el de cada letra. Se
// reparte en proporción al ancho medido de cada letra (una «[» o un espacio son mucho más angostos que una «M»):
// contar caracteres corría las casillas y dejaba restos de los marcadores al taparlos.
let measureCtx: CanvasRenderingContext2D | null = null
const textWidth = (s: string) => {
    if (typeof document === 'undefined') return s.length
    measureCtx ||= document.createElement('canvas').getContext('2d')
    if (!measureCtx) return s.length
    measureCtx.font = '100px Helvetica, Arial, sans-serif'
    return measureCtx.measureText(s).width
}
const xAt = (line: Line, k: number) => {
    let s = line.spans[0]
    for (const sp of line.spans) { if (sp.start <= k) s = sp; else break }
    const it = s.item
    const rel = Math.min(Math.max(k - s.start, 0), it.str.length)
    const total = textWidth(it.str)
    const frac = total ? textWidth(it.str.slice(0, rel)) / total : 0
    return { x: it.transform[4] + it.width * frac, size: Math.hypot(it.transform[2], it.transform[3]) || 10 }
}

// ── la detección ─────────────────────────────────────────────────────────────────────────────────────────────────
export interface Rules { h: number[]; v: { x: number; y0: number; y1: number }[] }

// El ancho MÁXIMO que puede tener un dato en una página, para corregir a mano o desde Claude sin pisar nada: desde `x`
// hasta lo próximo que hay a la derecha en su renglón — una letra o una raya —, menos 3 pt de aire. Lo que está antes de
// `skipUntil` no cuenta: es el propio marcador, que la plantilla tapa. Todo en pt; `baseline` desde abajo, como pdf.js.
export const pageRoom = (items: TextItem[], pageW: number, rules: Rules) => {
    const lines = toLines(items)
    return (x: number, baseline: number, size: number, skipUntil = x): number => {
        let limit = pageW - 15
        const line = lines.find(l => Math.abs(l.y - baseline) < size * 0.6)
        if (line) {
            for (let k = 0; k < line.text.length; k++) {
                if (!line.text[k].trim()) continue
                const p = xAt(line, k).x
                if (p >= skipUntil - 0.5 && p > x + 0.5) { limit = Math.min(limit, p); break }
            }
        }
        for (const v of rules.v) {
            if (v.x > Math.max(x, skipUntil) + 2 && v.x < limit && baseline >= v.y0 - 2 && baseline <= v.y1 + 2) limit = v.x
        }
        return Math.max(0, limit - 3 - x)
    }
}

export const detectPage = (items: TextItem[], pageW: number, pageH: number, rules: Rules = { h: [], v: [] }): Detected[] => {
    const hLines = rules.h
    const out: Detected[] = []
    const lines = toLines(items)
    // El espacio de un dato llega hasta lo próximo que hay a su derecha en el renglón: otro texto, la raya de un
    // recuadro o el margen. Dentro de una oración es justo el marcador; en un recuadro, el recuadro entero.
    // `from` es donde empieza el marcador: una raya en ese mismo x es el borde IZQUIERDO del recuadro que lo
    // contiene (Word dibuja el área interior de la celda justo donde arranca el texto), no lo que cierra el campo.
    const roomFrom = (line: Line, x0: number, to: number, from = x0) => {
        let limit = pageW - 15
        const next = line.text.slice(to).search(/\S/)
        if (next >= 0) limit = Math.min(limit, xAt(line, to + next).x)
        for (const v of rules.v) {
            if (v.x > Math.max(x0, from) + 2 && v.x < limit && line.y >= v.y0 - 2 && line.y <= v.y1 + 2) limit = v.x
        }
        return limit - 3 - x0
    }
    const boxOf = (line: Line, from: number, to: number, grow = false): Box => {
        const a = xAt(line, from)
        const b = xAt(line, to)
        // Un marcador solo en su celda (centrado, como en una tabla) usa la celda desde su borde izquierdo.
        let left = a.x
        if (grow) {
            const before = line.text.slice(0, from).search(/\S\s*$/)
            const prevEnd = before >= 0 ? xAt(line, before + 1).x : -Infinity
            const covers = (v: Rules['v'][number]) => line.y >= v.y0 - 2 && line.y <= v.y1 + 2
            const border = rules.v
                // El borde más cercano a la izquierda del marcador, aunque esté pegado (Word deja ~5 pt de margen en la
                // celda). Con «a más de 6 pt» se tomaba un borde anterior y el de verdad quedaba ADENTRO del campo:
                // el espacio libre se cortaba ahí y el dato quedaba del ancho de una letra (vinculación de Finandina).
                .filter(v => covers(v) && v.x < a.x - 0.5 && v.x > prevEnd)
                .sort((p, q) => q.x - p.x)[0]
            // Sólo si es una celda de verdad: también hay un borde a la derecha (una raya en el margen, como la de un
            // sello, no hace de un párrafo una celda).
            const closes = rules.v.some(v => covers(v) && v.x > b.x && v.x < pageW - 20)
            if (border && closes) left = border.x + 3
        }
        const room = grow ? roomFrom(line, left, to, a.x) : b.x - a.x
        return {
            left: left / pageW,
            markerX: a.x / pageW,
            top: (pageH - line.y - a.size * 0.9) / pageH,
            // Manda el espacio libre (el recuadro), aunque el marcador de la referencia se salga de él.
            width: Math.max(grow ? room : b.x - a.x, a.size) / pageW,
            marker: (b.x - a.x) / pageW,
            height: (a.size * 1.25) / pageH,
            font: a.size / pageW,
        }
    }
    const tables = new Map<string, TableField>()
    let lastBlankId = ''
    // Blancos que ya tienen dueño: la raya que sigue a un marcador escondido (Word preparado) es el espacio de ese
    // marcador, no un blanco aparte.
    const claimed = new Set<string>()

    lines.forEach((line, li) => {
        const t = line.text
        // Casillas: «[ ] Opción» o «( ) Opción» hasta la próxima casilla.
        const checkRe = /(\[ \]|\( \))\s*([^[(]*?)(?=\s*(?:\[ \]|\( \))|$)/g
        const checks = [...t.matchAll(checkRe)]
        if (checks.length) {
            const question = t.slice(0, checks[0].index).trim()
            const qn = question.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
            // La pregunta a veces no dice de qué es («El pagaré se otorga:»): las opciones sí («Con codeudor»).
            const optionsText = checks.map(m => m[2]).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            const rule = CHECK_RULES.find(r => r.q.test(qn)) || CHECK_RULES.find(r => r.q.test(optionsText))
            const id = rule?.id || snake(question.replace(/[¿?:]/g, '').split(/\s+/).slice(-3).join(' ')) || 'checkbox'
            out.push({
                kind: 'checkbox', id, source: question || '(sin pregunta)',
                options: checks.map(m => {
                    const label = m[2].trim()
                    const value = rule?.options[norm(label)] || snake(label) || 'option'
                    return { label, value, box: boxOf(line, m.index!, m.index! + m[1].length) }
                }),
            })
        }
        // Marcadores [X], [Plan.X] y [Firma…]
        for (const m of t.matchAll(/\[([^\][]{2,})\]/g)) {
            const marker = m[1].trim()
            const box = boxOf(line, m.index!, m.index! + m[0].length)
            if (LINK_MARKER.test(marker)) {
                out.push({ kind: 'note', id: 'link', source: m[0], box, reason: 'El lugar de un enlace en el texto: no es un dato y se deja como está.' })
                continue
            }
            if (GENERIC_MARKER.test(marker)) {
                const q = fold(t.slice(0, m.index))
                const id = QUESTION_IDS.find(r => r.q.test(q))?.id || `${snake(q.replace(/[^a-z ]/g, ' ').trim().split(/\s+/).slice(-3).join(' ')) || 'answer'}_answer`
                out.push({ kind: 'text', id, source: `${m[0]} · ${t.slice(0, m.index).trim().slice(-50)}`, box: boxOf(line, m.index!, m.index! + m[0].length, true) })
                continue
            }
            if (/^huella/i.test(marker)) {
                out.push({ kind: 'signature', id: 'fingerprint', source: m[0], box })
                continue
            }
            // La firma es digital: en el lugar de la firma va la llave (el hash del OTP), no el nombre.
            if (/^firma/i.test(marker)) {
                out.push({ kind: 'text', id: SIGNATURE_ID, source: m[0], box: boxOf(line, m.index!, m.index! + m[0].length, true) })
                continue
            }
            const dot = marker.match(/^([A-Za-z]+)\.(\w+)$/)
            if (dot) {
                const [, prefix, colName] = dot
                let table = tables.get(prefix)
                if (!table) {
                    table = { kind: 'table', id: norm(prefix) === 'plan' ? 'payment_plan' : snake(prefix), source: `[${prefix}.…]`, columns: [], rows: 1, rowPitch: 0, rowsFromGrid: false }
                    tables.set(prefix, table)
                    out.push(table)
                }
                const known = PLAN_COLUMNS[norm(colName)]
                table.columns.push({ source: m[0], name: colName, col: known || 100 + table.columns.length, known: !!known, box: boxOf(line, m.index!, m.index! + m[0].length, true) })
                continue
            }
            // Un marcador seguido de su raya (el Word preparado lo deja escondido delante): el campo es la raya, con su
            // largo y su tamaño de letra.
            const end = m.index! + m[0].length
            const blank = t.slice(end).match(/^\s*(_{3,}(?:\s+_{3,})*)/)
            if (blank) {
                const from = end + blank[0].length - blank[1].length
                claimed.add(`${line.y}:${from}`)
                const lineBox = boxOf(line, from, from + blank[1].length)
                out.push({ kind: 'text', id: idForMarker(marker), source: m[0], box: { ...lineBox, markerX: lineBox.left, marker: lineBox.width, rule: true } })
                continue
            }
            out.push({ kind: 'text', id: idForMarker(marker), source: m[0], box: boxOf(line, m.index!, end, true) })
        }
        // Blancos ____ nombrados por su rótulo.
        // Varias rayas seguidas (una línea larga partida en pedazos) son un solo blanco.
        for (const m of t.matchAll(/_{3,}(?:\s+_{3,})*/g)) {
            if (claimed.has(`${line.y}:${m.index}`)) continue
            const seg = segmentOf(line, m.index!)
            const prevText = (segmentAtX(lines[li - 2], seg.x) + ' ' + segmentAtX(lines[li - 1], seg.x)).slice(-80)
            const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            const before = fold(prevText + ' ¶ ' + t.slice(seg.start, m.index))
            const after = fold(t.slice(m.index! + m[0].length))
            let own = before.split(' ¶ ').pop() || ''
            const raw = boxOf(line, m.index!, m.index! + m[0].length)
            // Un blanco pegado a la palabra de antes («del mes de____»): el dato arranca un poco adentro, para que no
            // quede «deAgosto».
            const prevChar = t.slice(0, m.index).search(/\S\s*$/)
            const glued = prevChar >= 0 && raw.left * pageW - xAt(line, prevChar + 1).x < 2
            const inset = glued ? 6 / pageW : 0
            const box = { ...raw, left: raw.left + inset, width: raw.width - inset, markerX: raw.left, marker: raw.width, rule: true }
            // Una raya sola en su renglón, con «Firma» debajo o al lado, es donde se firma: no es un dato.
            const nextLine = fold(lines[li + 1]?.text || '')
            if (!own.trim() && !after.trim() && (/^\s*firma/.test(nextLine) || /firma/.test(fold(prevText).slice(-20)))) {
                out.push({ kind: 'text', id: SIGNATURE_ID, source: 'raya de la firma', box })
                continue
            }
            // Un blanco al principio del renglón toma el rótulo del final del renglón anterior («… a los / ____ días»).
            const startsLine = !own.trim()
            if (startsLine) own = fold(prevText)
            const rule = BLANK_RULES.find(r =>
                (!r.before || r.before.test(r.before.source.includes('codeudor') ? before.slice(-90) : own)) &&
                (!r.after || r.after.test(after)),
            )
            let id = rule?.id || ''
            // Una fecha partida sigue a la anterior: «del mes de ____ (del año | de) ____», «a partir del ____ de ____ de ____».
            if (lastBlankId.endsWith('_month') && !id && (startsLine || /(\bde|\ba[nñ]o)\s*$/.test(own))) id = lastBlankId.replace(/_month$/, '_year')
            if (!id && /\bde\s*$/.test(own) && lastBlankId === 'first_payment_day') id = 'first_payment_month'
            if (!id && /\bde\s*$/.test(own) && lastBlankId === 'first_payment_month') id = 'first_payment_year'
            // «… en la ciudad de ____» dentro de la frase de la firma es la ciudad de firma.
            if (id === 'city' && lastBlankId.startsWith('signature_')) id = 'signature_city'
            if (!id) id = snake(own.replace(/[^a-z ]/g, ' ').trim().split(/\s+/).slice(-3).join(' ')) || 'blank'
            lastBlankId = id
            out.push({ kind: 'text', id, source: `${own.trim().split(/\s+/).slice(-4).join(' ')} ____`.trim(), box })
        }
    })

    // Rótulos «X:» con la celda vacía al lado (sin marcador ni raya): el dato va en ese espacio.
    lines.forEach(line => {
        const t = line.text
        for (const m of t.matchAll(/([A-Za-zÁÉÍÓÚáéíóúñÑ][A-Za-zÁÉÍÓÚáéíóúñÑ ]{1,30}):(?=\s*(?:$|\S))/g)) {
            const end = m.index! + m[0].length
            const rest = t.slice(end)
            const nextLabel = rest.search(/\S/)
            // Lo que sigue en el renglón: si es un marcador, un blanco o un valor, ese rótulo ya tiene su dato.
            if (nextLabel >= 0 && /^\s*(\[|_|\$|\d)/.test(rest)) continue
            const label = fold(m[1].trim())
            const known = LABEL_IDS.find(r => r.label.test(label))
            if (!known) continue
            // El espacio va hasta lo próximo (otro texto o el borde de la celda). Si no alcanza para un dato y lo que lo
            // corta es un borde, el rótulo está en su propia celda: el dato va en la celda de al lado.
            const a = xAt(line, end)
            const covers = (v: Rules['v'][number]) => line.y >= v.y0 - 2 && line.y <= v.y1 + 2
            const next = t.slice(end).search(/\S/)
            const textLimit = next >= 0 ? xAt(line, end + next).x : pageW - 15
            const firstBorder = (from: number, limit: number) =>
                rules.v.filter(v => covers(v) && v.x > from + 2 && v.x < limit).sort((p, q) => p.x - q.x)[0]
            let from = a.x + 4
            let border = firstBorder(from, textLimit)
            let limit = border ? border.x : textLimit
            if (limit - 3 - from < 40 && border) {
                from = border.x + 3
                border = firstBorder(from, textLimit)
                limit = border ? border.x : textLimit
            }
            const width = limit - 3 - from
            if (width < 40) continue
            const box = boxOf(line, end, end, false)
            out.push({ kind: 'text', id: known.id, source: `${m[0]} (celda vacía)`, box: { ...box, left: from / pageW, width: width / pageW, marker: 0 } })
        }
    })

    // Filas de cada tabla: desde la raya que está justo encima de la fila modelo, cuántas rayas siguen a igual distancia.
    for (const table of tables.values()) {
        const first = table.columns[0]
        if (!first) continue
        const baseline = (1 - first.box.top) * pageH - first.box.font * pageW * 0.9
        const top = hLines.filter(y => y > baseline).sort((a, b) => a - b)[0]
        if (top === undefined) continue
        const down = hLines.filter(y => y <= top).sort((a, b) => b - a)
        if (down.length < 3) continue
        const pitch = down[0] - down[1]
        let rows = 0
        for (let i = 1; i < down.length && Math.abs(down[i - 1] - down[i] - pitch) < 1.5; i++) rows++
        if (pitch > 4 && rows >= 1) {
            table.rows = rows
            table.rowPitch = pitch / pageH
            table.rowsFromGrid = true
        }
    }
    return out
}

// Las rayas de la página (cuadrículas y recuadros), en puntos desde abajo, con pdf.js: horizontales y verticales.
export const pageRules = async (page: any, OPS: any): Promise<Rules> => {
    const h: number[] = []
    const v: Rules['v'] = []
    const seg = (x0: number, y0: number, x1: number, y1: number) => {
        if (Math.abs(y1 - y0) < 0.5 && Math.abs(x1 - x0) > 40) h.push(y0)
        if (Math.abs(x1 - x0) < 0.5 && Math.abs(y1 - y0) > 6) v.push({ x: x0, y0: Math.min(y0, y1), y1: Math.max(y0, y1) })
    }
    try {
        const list = await page.getOperatorList()
        list.fnArray.forEach((fn: number, i: number) => {
            if (fn !== OPS.constructPath) return
            const [ops, args] = list.argsArray[i]
            let k = 0
            let cur: [number, number] = [0, 0]
            for (const op of ops) {
                if (op === OPS.moveTo) { cur = [args[k], args[k + 1]]; k += 2 }
                else if (op === OPS.lineTo) { seg(cur[0], cur[1], args[k], args[k + 1]); cur = [args[k], args[k + 1]]; k += 2 }
                else if (op === OPS.rectangle) {
                    const [x, y, w, hh] = args.slice(k, k + 4)
                    seg(x, y, x + w, y); seg(x, y + hh, x + w, y + hh); seg(x, y, x, y + hh); seg(x + w, y, x + w, y + hh)
                    k += 4
                } else if (op === OPS.curveTo) { k += 6 }
                else if (op === OPS.curveTo2 || op === OPS.curveTo3) { k += 4 }
            }
        })
    } catch { /* sin rayas legibles: los campos quedan del ancho del marcador */ }
    return { h: [...new Set(h.map(y => Math.round(y * 10) / 10))], v }
}
