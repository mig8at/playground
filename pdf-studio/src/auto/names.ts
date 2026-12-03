// El nombre (en español) y el valor demo de un id que el catálogo todavía no tiene. Cuando el estudio guarda un
// documento con un id nuevo, lo agrega al catálogo con esto: antes salían nombres como «pep end date» (el id en
// palabras), «SI/NO» (el marcador genérico) o «$ Monto Aval Letras», y el demo «Dato demo».
//
// El orden: el id conocido (KNOWN); si no, la pregunta del documento (un `[SI/NO]` dice de qué es lo que tiene antes),
// las palabras del marcador limpias, o el id traducido palabra por palabra.

export const KNOWN: Record<string, { label: string; demo?: string }> = {
    credit_amount_letters: { label: 'Monto del crédito en letras', demo: 'CINCO MILLONES DE PESOS' },
    fee_value_letters: { label: 'Valor de la cuota en letras', demo: 'CUATROCIENTOS CINCUENTA MIL PESOS' },
    fianza_amount_letters: { label: 'Monto de la fianza (aval) en letras', demo: 'SETECIENTOS NOVENTA Y NUEVE MIL PESOS' },
    insurance_quota_letters: { label: 'Prima del seguro en letras', demo: 'DIECISÉIS MIL SEISCIENTOS OCHENTA PESOS' },
    financial_protection_premium: { label: 'Prima de protección financiera', demo: '12.500' },
    financial_protection_premium_letters: { label: 'Prima de protección financiera en letras', demo: 'DOCE MIL QUINIENTOS PESOS' },
    fianza_amount_iva: { label: 'Monto de la fianza (aval) con IVA', demo: '799.000' },
    disbursement_date: { label: 'Fecha de desembolso', demo: '15/08/2026' },
    first_payment_day: { label: 'Día del primer pago', demo: '15' },
    first_payment_month: { label: 'Mes del primer pago', demo: 'Septiembre' },
    first_payment_year: { label: 'Año del primer pago', demo: '2026' },
    total_to_pay: { label: 'Total a pagar', demo: '5.400.000' },
    economic_activity: { label: 'Actividad económica', demo: 'EMPLEADO' },
    employer_nit: { label: 'NIT del empleador', demo: '900.123.456-7' },
    employment_start_date: { label: 'Fecha de ingreso al empleo', demo: '01/03/2021' },
    has_codebtor: { label: '¿Tiene codeudor?', demo: 'yes' },
    supplier_name: { label: 'Nombre del proveedor (subcomercio)', demo: 'FERRETERÍA EJEMPLO S.A.S.' },
    supplier_transfer_amount: { label: 'Valor a girar al proveedor', demo: '5.000.000' },
    pep_self_or_family: { label: 'PEP: ¿el cliente, su cónyuge o un familiar es persona expuesta?', demo: 'NO' },
    pep_shareholder: { label: 'PEP: ¿tiene participación accionaria con personas expuestas?', demo: 'NO' },
    pep_entity: { label: 'PEP: entidad', demo: 'MINISTERIO DE HACIENDA' },
    pep_start_date: { label: 'PEP: fecha de vinculación', demo: '01/02/2020' },
    pep_end_date: { label: 'PEP: fecha de retiro', demo: '31/12/2023' },
    otp_signature: { label: 'Llave de firma (SHA-256 del OTP con que firmó el cliente)', demo: '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92' },
}

// Palabras de un id, para nombrar uno que nadie nombró.
const WORDS: Record<string, string> = {
    amount: 'monto', value: 'valor', total: 'total', fee: 'cuota', credit: 'crédito', rate: 'tasa', letters: 'en letras',
    date: 'fecha', day: 'día', month: 'mes', year: 'año', start: 'inicio', end: 'fin', first: 'primer', last: 'último',
    payment: 'pago', name: 'nombre', entity: 'entidad', city: 'ciudad', address: 'dirección', phone: 'teléfono',
    email: 'correo', document: 'documento', number: 'número', type: 'tipo', code: 'código', income: 'ingresos',
    expenses: 'egresos', company: 'empresa', supplier: 'proveedor', employer: 'empleador', signature: 'firma',
    filing: 'radicación', birth: 'nacimiento', codebtor: 'codeudor', proxy: 'apoderado', insurance: 'seguro',
    premium: 'prima', fianza: 'fianza', iva: 'con IVA', answer: 'respuesta', other: 'otro', has: 'tiene',
    percentage: 'porcentaje', term: 'plazo', balance: 'saldo', account: 'cuenta', bank: 'banco', place: 'lugar',
    activity: 'actividad', economic: 'económica', transfer: 'giro', quota: 'cuota', nit: 'NIT', pep: 'PEP',
    loan: 'préstamo', months: 'meses', weeks: 'semanas', days: 'días', guarantor: 'fiador', interest: 'interés',
    principal: 'capital', capital: 'capital', debt: 'deuda', client: 'cliente', customer: 'cliente', holder: 'titular',
    spouse: 'cónyuge', reference: 'referencia', personal: 'personal', family: 'familiar', commercial: 'comercial',
    salary: 'salario', job: 'cargo', position: 'cargo', occupation: 'ocupación', vehicle: 'vehículo', plate: 'placa',
    brand: 'marca', model: 'modelo', product: 'producto', price: 'precio', down: 'cuota inicial', merchant: 'comercio',
    branch: 'sucursal', advisor: 'asesor', approval: 'aprobación', request: 'solicitud', status: 'estado',
    country: 'país', department: 'departamento', nationality: 'nacionalidad', gender: 'género', age: 'edad',
    issue: 'expedición', expiration: 'vencimiento', due: 'vencimiento', disbursement: 'desembolso', fees: 'cuotas',
    discount: 'descuento', tax: 'impuesto', commission: 'comisión', insured: 'asegurado', beneficiary: 'beneficiario',
    promissory: 'pagaré', note: 'nota', contract: 'contrato', consent: 'autorización', marketing: 'mercadeo',
}

const sentence = (s: string) => {
    const t = s.replace(/\s+/g, ' ').trim()
    return t ? t[0].toUpperCase() + t.slice(1) : t
}

// «MontoPrimaLetras» → «Monto prima en letras»; «sMontoCuotaLetras» y «$ MontoAvalLetras» pierden el prefijo.
const fromMarker = (marker: string) => sentence(marker
    .replace(/^[$s](?=\s*[A-Z])/, '')
    .replace(/([a-záéíóúñ])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\bletras\b/, 'en letras')
    .replace(/\bporce\b/, '(%)'))

// En inglés lo que manda va al final (`guarantor_city`); en español va primero: «Ciudad de fiador». Lo que califica
// (en letras, con IVA, en meses) se queda al final.
const ADJECTIVES: Record<string, string> = {
    monthly: 'mensual', annual: 'anual', initial: 'inicial', final: 'final', financial: 'financiera',
    economic: 'económica', commercial: 'comercial', personal: 'personal', current: 'actual', previous: 'anterior',
}
const QUALIFIERS: Record<string, string> = { letters: 'en letras', iva: 'con IVA', months: 'en meses', days: 'en días', weeks: 'en semanas', other: '(otro)' }
const fromId = (id: string) => {
    const words = id.split('_')
    const tail: string[] = []
    while (words.length > 1 && QUALIFIERS[words[words.length - 1]]) tail.unshift(QUALIFIERS[words.pop()!])
    // Los adjetivos van después del sustantivo («Ingresos mensuales»); cada modificador lleva su «de»
    // («Número de documento de codeudor»).
    const adjectives = words.filter(w => ADJECTIVES[w]).map(w => ADJECTIVES[w])
    const es = words.filter(w => !ADJECTIVES[w]).map(w => WORDS[w] ?? w)
    const head = es.pop() ?? adjectives.shift() ?? id
    // El adjetivo concuerda en número con el sustantivo: «Ingresos mensuales», «Salario mensual».
    const plural = (adj: string) => /s$/.test(head) ? adj + (/[aeiouáéíóú]$/.test(adj) ? 's' : 'es') : adj
    const phrase = [[head, ...adjectives.map(plural)].join(' '), ...es.reverse()].join(' de ')
    return sentence([phrase, ...tail].join(' '))
}

// `source`: de dónde salió el campo en la referencia («[MontoPrimaLetras]», «[SI/NO] · ¿Tú, tu cónyuge…», «rótulo»).
export const labelFor = (id: string, source = ''): string => {
    if (KNOWN[id]) return KNOWN[id].label
    const marker = source.match(/^\[([^\]]+)\]/)?.[1] || ''
    const context = source.includes(' · ') ? source.split(' · ').slice(1).join(' · ').trim() : ''
    // Un marcador genérico ([SI/NO], [X]) no dice de qué es: lo dice la pregunta que tiene antes.
    if (marker && /^(si\s*\/\s*no|x|sí\s*\/\s*no)$/i.test(marker.trim()) && context) return sentence(context.replace(/^[A-Z]\.\s*/, '').replace(/[:\s]+$/, ''))
    if (marker && /[a-z]/.test(marker) && !marker.includes('.')) return fromMarker(marker)
    return fromId(id)
}

// El valor demo de un id sin uno propio: según lo que el id dice que es. Nunca «Dato demo»: el demo sirve para medir si
// el dato cabe, así que se parece al de verdad.
export const demoFor = (id: string): string => {
    if (KNOWN[id]?.demo) return KNOWN[id].demo!
    const has = (re: RegExp) => re.test(id)
    if (has(/_day$/)) return '15'
    if (has(/_month$/)) return 'Agosto'
    if (has(/_year$/)) return '2026'
    if (has(/(_date$|^date_|fecha)/)) return '15/08/2026'
    if (has(/letters$/)) return 'CINCO MILLONES DE PESOS'
    if (has(/(rate|percentage)/)) return '1,5'
    if (has(/(months|term|fees$|_count$)/)) return '12'
    if (has(/(amount|value|total|income|expenses|premium|quota|balance|fee|salary|price)/)) return '1.250.000'
    if (has(/plate/)) return 'ABC123'
    if (has(/(^|_)nit$/)) return '900.123.456-7'
    if (has(/email/)) return 'juan.perez@example.com'
    if (has(/phone/)) return '300 123 4567'
    if (has(/address/)) return 'CRA 45 # 123-45'
    if (has(/(city|place)/)) return 'BOGOTÁ D.C.'
    if (has(/(company|entity|supplier|employer|bank)/)) return 'EMPRESA EJEMPLO S.A.S.'
    if (has(/name/)) return 'JUAN PÉREZ GÓMEZ'
    if (has(/(number|code|account)/)) return '000123456'
    if (has(/answer$/)) return 'NO'
    return 'TEXTO DE EJEMPLO'
}
