// La evaluación de las categorías de una entidad (`lender_users_categories` con su regla de titular inicial), SIN Vue: la
// usan Flow (`store.js`, la tabla y el grafo) y el panel del harness (`/api/ext/categories`, la pestaña «Categorías» de
// Probeta). Es una RÉPLICA del motor de cupo de legacy-backend (`LenderUserCategoryService`), no el motor: lo que diga no
// es evidencia, y donde hay una corrida, manda lo que el motor registró (`users_category_log`).
//
//   c  = una categoría como la arma `categoryFromRow` (camelCase, listas en minúscula)
//   s  = el cliente (`employment`, `age`, `gender`, `score`, `negatives12m`, `currentArrears`, `inquiries6m`,
//        `creditHistoryMonths`, `continuityMonths`, `monthlyIncome`, `incomeSource`, `incomeVerified`,
//        `monthlyDebtPayment`, `creditExperience`)
//   lender = lo que lee la política de Finandina: `entidad.smmlv`, `entidad.capacityRate`, `terms.rate`, `terms.maxFee`,
//        `terms.amountMax`

export const OCCUPATIONS = ['empleado', 'independiente', 'pensionado', 'desempleado']
const num = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback
const defaultMoney = (n) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-CO')

// Una fila de `lender_users_categories` + su regla (la consulta de `bin/flow import`) → la categoría que se evalúa.
export function categoryFromRow(c, i = 0) {
  return {
    id: String(c.id), label: c.name || ('Perfil ' + (i + 1)), minInitialFee: num(c.min_initial_fee), maxAmount: num(c.max_amount), maxFeeNumber: c.max_fee_number == null ? null : num(c.max_fee_number), fga: c.fga == null ? null : num(c.fga),
    capacityMethod: c.capacity_method || null, withoutExperienceMaxAmount: c.without_experience_max_amount == null ? null : num(c.without_experience_max_amount),
    incomeBands: (() => { try { return typeof c.income_bands === 'string' ? JSON.parse(c.income_bands) : (c.income_bands || null) } catch { return null } })(), loanLimit: num(c.loan_limit), usedLoan: num(c.already_used_loan), capacityCheck: false, capacityPct: 30, priority: num(c.priority, i + 1),
    occupation: String(c.occupation || '').split('|').map(x => x.trim().toLowerCase()).filter(Boolean), minAge: num(c.min_age, 18), maxAge: num(c.max_age, 100), minIncome: num(c.monthly_income), verifiedIncome: false, minContinuity: num(c.employment_continuity), gender: String(c.gender || 'M|F').split('|').map(x => x.trim()).filter(Boolean), minScore: num(c.min_score), maxNegatives: c.negative_reports_last_12_months == null ? 20 : num(c.negative_reports_last_12_months), maxDelinq: c.current_delinquencies == null ? 10 : num(c.current_delinquencies), minHistory: num(c.financial_history_length), maxInquiries: c.consulted_last_6_months == null ? 20 : num(c.consulted_last_6_months),
  }
}

export function catChecks(c, s, lender = null) {
  const policyAmount = c.capacityMethod === 'finandina_v1' ? finandinaAmount(lender, c, s) : null
  return {
    // Política de Finandina (`finandina_v1`): el perfil aplica sólo si hay monto (ingreso de Ágil Data o Mareigua,
    // dentro de las bandas, con SMMLV del año). Ver `finandinaAmount`.
    ...(policyAmount ? { capacity: policyAmount.applies } : {}),
    // Perfil (regla de categoría, parte demográfica)
    occupation: s.employment != null && c.occupation.includes(s.employment),
    age: s.age != null && s.age >= c.minAge && s.age <= c.maxAge,
    income: (!c.verifiedIncome || s.incomeVerified), // min_income es NO-OP en el real: los 3 motores leen una columna inexistente (min_income vs monthly_income) → el piso monetario NUNCA filtra (ver fieldDocs cat.minIncome). Solo verified_income (application) puede filtrar.
    continuity: !c.minContinuity || (s.continuityMonths != null && s.continuityMonths >= c.minContinuity),
    gender: s.gender != null && c.gender.includes(s.gender),
    // Riesgo (buró) — también vive DENTRO de la regla de categoría (min_score / negatives / delinquencies /
    // financial_history / consulted). Umbral "abierto" → no restringe; fail-closed si falta el dato.
    score: !(c.minScore > 0) || (s.score != null && s.score >= c.minScore),
    negatives: !(c.maxNegatives < 20) || (s.negatives12m != null && s.negatives12m <= c.maxNegatives),
    delinq: !(c.maxDelinq < 10) || (s.currentArrears != null && s.currentArrears <= c.maxDelinq),
    history: !(c.minHistory > 0) || (s.creditHistoryMonths != null && s.creditHistoryMonths >= c.minHistory),
    inquiries: !(c.maxInquiries < 20) || (s.inquiries6m != null && s.inquiries6m <= c.maxInquiries),
  }
}
// ── La política de Finandina (`capacity_method = finandina_v1`), como FinandinaAmountCalculator de main ──────────
//   capacidad = ingreso − ingreso × % ley − ingreso × % gastos (de la banda del ingreso en SMMLV) − cuotas que ya paga
//   monto     = mín(capacidad llevada a monto con la tasa de modelar y el plazo, ingreso × veces de la banda,
//               tope sin experiencia, max_amount del perfil, cupo del perfil, máximo de la línea)
// El ingreso tiene que venir de Ágil Data o Mareigua (`income_sources`); sin SMMLV, sin bandas o con un ingreso bajo la
// primera banda, el perfil no aplica. La cuota se compara sin costos (FinandinaPolicy::INSTALLMENT_INCLUDES_COSTS false).
// Flow no modela el tope del mes de la entidad ni los créditos recientes con ella.
export function finandinaAmount(lender, c, s) {
  const no = (reason) => ({ applies: false, reason })
  if (!['Ágil Data', 'Mareigua'].includes(s.incomeSource)) return no('el ingreso no viene de Ágil Data ni de Mareigua')
  const income = Number(s.monthlyIncome) || 0
  const smmlv = Number(lender?.entidad?.smmlv) || 0
  const bands = Array.isArray(c.incomeBands) ? c.incomeBands : []
  if (!smmlv) return no('sin SMMLV del año')
  if (!bands.length) return no('el perfil no tiene bandas de ingreso')
  const inSmmlv = income / smmlv
  const band = bands.find(b => inSmmlv >= Number(b.from) && (b.to == null || inSmmlv < Number(b.to)))
  if (!band || income <= 0) return no(`ingreso de ${inSmmlv.toFixed(2)} SMMLV: por debajo de la primera banda`)
  const legal = income * Number(band.legal_deductions_pct) / 100
  const expenses = income * Number(band.personal_expenses_pct) / 100
  const capacity = income - legal - expenses - (s.monthlyDebtPayment || 0)
  const rate = (Number(lender?.entidad?.capacityRate) || Number(lender?.terms?.rate) || 0) / 100
  const n = Number(c.maxFeeNumber) || Number(lender?.terms?.maxFee) || 0
  const byCapacity = capacity <= 0 || n <= 0 ? 0 : (rate > 0 ? capacity * (1 - Math.pow(1 + rate, -n)) / rate : capacity * n)
  const caps = { capacidad: byCapacity, 'veces el ingreso': income * Number(band.income_multiple) }
  if (!s.creditExperience && c.withoutExperienceMaxAmount) caps['sin experiencia crediticia'] = c.withoutExperienceMaxAmount
  if (c.maxAmount) caps['máximo del perfil'] = c.maxAmount
  if (c.loanLimit) caps['cupo del perfil'] = Math.max(0, c.loanLimit - (c.usedLoan || 0))
  if (lender?.terms?.amountMax) caps['máximo de la línea'] = lender.terms.amountMax
  const [binding, lowest] = Object.entries(caps).reduce((a, b) => (b[1] < a[1] ? b : a))
  return { applies: true, amount: Math.max(0, Math.floor(lowest)), binding, caps, band, inSmmlv, legal, expenses,
    debt: s.monthlyDebtPayment || 0, capacity, rate: rate * 100, n, smmlv }
}
const OCC_LABEL = { empleado: 'empleado', independiente: 'independiente', pensionado: 'pensionado', desempleado: 'desempleado' }
const GENDER_LABEL = { M: 'hombre', F: 'mujer' }
export function requirementsOf(c, s, l, money = defaultMoney) {
  const checks = catChecks(c, s, l)
  const none = 'sin dato'
  const v = (x, unit = '') => (x == null ? none : x + unit)
  const list = (arr, map) => (arr || []).map(x => map[x] || x).join(', ') || 'ninguna'
  const months = (n) => (n == null ? none : n + ' meses')
  const policy = c.capacityMethod === 'finandina_v1' ? finandinaAmount(l, c, s) : null
  const defs = {
    // En main (LenderUserCategoryService::evaluateEligibility, 2026-11-26) el perfil es elegible si la política APLICA,
    // aunque el monto dé 0: gana igual y la tarjeta queda sin cupo. Por eso cumple, pero con aviso (`warn`).
    capacity: { label: 'Política de Finandina', asks: 'ingreso de Ágil Data o Mareigua dentro de sus bandas',
      has: policy ? (policy.applies ? `aplica · monto ${money(policy.amount)} (manda ${policy.binding})` : policy.reason) : none, restricts: true,
      warn: policy?.applies && policy.amount <= 0 ? `cumple, pero el monto da $ 0 (manda ${policy.binding}): si gana, la tarjeta queda sin cupo` : null },
    occupation: { label: 'Ocupación', asks: list(c.occupation, OCC_LABEL), has: v(OCC_LABEL[s.employment] || s.employment), restricts: !OCCUPATIONS.every(o => c.occupation.includes(o)) },
    age: { label: 'Edad', asks: `entre ${c.minAge} y ${c.maxAge} años`, has: v(s.age, ' años'), restricts: true },
    income: { label: 'Ingreso verificado', asks: c.verifiedIncome ? 'de una central (no declarado)' : 'cualquiera', has: s.incomeSource || none, restricts: !!c.verifiedIncome },
    continuity: { label: 'Continuidad laboral', asks: c.minContinuity ? `${c.minContinuity} meses o más` : 'cualquiera', has: months(s.continuityMonths), restricts: !!c.minContinuity },
    gender: { label: 'Género', asks: list(c.gender, GENDER_LABEL), has: v(GENDER_LABEL[s.gender] || s.gender), restricts: !(c.gender.includes('M') && c.gender.includes('F')) },
    score: { label: 'Score', asks: c.minScore > 0 ? `${c.minScore} o más` : 'cualquiera', has: v(s.score), restricts: c.minScore > 0 },
    negatives: { label: 'Negativos 12 meses', asks: c.maxNegatives < 20 ? `${c.maxNegatives} como máximo` : 'sin tope', has: v(s.negatives12m), restricts: c.maxNegatives < 20 },
    delinq: { label: 'Mora vigente', asks: c.maxDelinq < 10 ? `${c.maxDelinq} como máximo` : 'sin tope', has: v(s.currentArrears), restricts: c.maxDelinq < 10 },
    history: { label: 'Historia crediticia', asks: c.minHistory > 0 ? `${c.minHistory} meses o más` : 'cualquiera', has: months(s.creditHistoryMonths), restricts: c.minHistory > 0 },
    inquiries: { label: 'Consultas 6 meses', asks: c.maxInquiries < 20 ? `${c.maxInquiries} como máximo` : 'sin tope', has: v(s.inquiries6m), restricts: c.maxInquiries < 20 },
  }
  return Object.entries(checks).map(([key, ok]) => ({ key, ok, ...(defs[key] || { label: key, asks: '—', has: '—', restricts: true }) }))
}

// Todas las categorías en orden de prioridad: cada una con lo que pide y lo que tiene el cliente, si cumple y cuál gana
// (la primera que cumple, como el motor). `winner` es el id de la ganadora o null.
export function evaluateCategories(cats, s, lender, money = defaultMoney) {
  let winner = null
  const rows = [...cats].sort((a, b) => a.priority - b.priority).map(c => {
    const requirements = requirementsOf(c, s, lender, money)
    const ok = requirements.every(r => r.ok)
    const won = ok && winner == null; if (won) winner = c.id
    const policy = c.capacityMethod === 'finandina_v1' ? finandinaAmount(lender, c, s) : null
    return { id: c.id, label: c.label, priority: c.priority, ok, won, fga: c.fga, maxAmount: c.maxAmount, policyAmount: policy?.applies ? policy.amount : null, requirements }
  })
  return { rows, winner }
}
