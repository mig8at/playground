/**
 * LAS CATEGORÍAS DE UNA SUCURSAL CONTRA EL CLIENTE DE PROBETA (`/api/ext/categories`, la pestaña «Categorías»).
 *
 * Con el hash de la sucursal (el de la URL del wizard) trae cada entidad que decide con categorías —sus
 * `lender_users_categories` activas con la regla de titular inicial, en orden— y las evalúa contra el perfil que Probeta
 * le dicta a las centrales. La evaluación es la de Flow (`flow/src/categories.js`): una RÉPLICA del motor de cupo, no el
 * motor. Por eso, con una solicitud en la pestaña, al lado va la categoría que el motor REGISTRÓ (`users_category_log`):
 * ésa es la que vale, y si no coinciden, la réplica o el supuesto de un dato lo explican.
 *
 * Lo que Probeta no dicta sale del mock de las centrales (`pkg/risk-lambda.ts`): Ágil Data contesta edad 25 y género M, y
 * la antigüedad en el sector es la de `CASE_BUREAU_DEFAULTS.maturationSince`. Esos datos van marcados como supuestos.
 * Sólo lectura, por `bin/pg`.
 */
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// @ts-ignore: módulo JS de Flow, sin tipos (lo comparten las dos herramientas para que la regla no se desfase).
import { categoryFromRow, evaluateCategories } from '../../flow/src/categories.js';
import { CASE_BUREAU_DEFAULTS } from './risk-lambda.ts';

const PG = fileURLToPath(new URL('../../bin/pg', import.meta.url));
const MY_TOOLS = fileURLToPath(new URL('../../', import.meta.url));

/** El perfil que Probeta dicta (los campos de `profileBody` en la extensión). */
export interface ExtensionProfile {
    occupation?: string; income?: number; months?: number; score?: number; negatives?: number; consulted?: number;
    delinquencies?: number; experian?: 'ok' | 'empty';
}

/** Lo que dicta el mock de Ágil Data y no se puede cambiar desde Probeta (`agildataResponse` en `risk-lambda.ts`). */
export const MOCK_IDENTITY = { age: 25, gender: 'M' } as const;

/** La ocupación de Probeta (la de Ágil Data) → la de las reglas de categoría, en minúscula. */
const OCCUPATION: Record<string, string> = { empleado: 'empleado', independiente: 'independiente', pensionado: 'pensionado', 'sin empleo': 'desempleado', desempleado: 'desempleado' };

/** Meses de aportes → continuidad laboral, en los escalones que deja el mock (12, 6, 3 o 0; ver `DictatedCase.months`). */
export function continuityOf(months: number): number {
    return months >= 12 ? 12 : months >= 6 ? 6 : months >= 3 ? 3 : 0;
}

/** Meses desde una fecha `AAAA-MM-DD` hasta hoy. */
function monthsSince(date: string, now: Date): number {
    const d = new Date(`${date}T00:00:00`);
    return (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
}

/**
 * El cliente que evalúa la réplica, con la lista de los datos que son SUPUESTOS (no los dicta Probeta). Sin Experian
 * («Experian sin info») no hay score, negativos, consultas ni historia: esas reglas, si restringen, no se cumplen.
 */
export function subjectOf(p: ExtensionProfile, now = new Date()): { subject: Record<string, unknown>; assumed: string[]; shown: Record<string, string> } {
    const n = (v: unknown, def: number) => (v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? def : Number(v));
    const income = n(p.income, 2_500_000);
    const months = Math.min(n(p.months, CASE_BUREAU_DEFAULTS.months), 24);
    const experian = p.experian !== 'empty';
    const delinquenciesGiven = p.delinquencies != null && String(p.delinquencies).trim() !== '';
    const history = monthsSince(CASE_BUREAU_DEFAULTS.maturationSince, now);
    const subject = {
        employment: OCCUPATION[String(p.occupation || 'Empleado').trim().toLowerCase()] ?? String(p.occupation || '').toLowerCase(),
        age: MOCK_IDENTITY.age, gender: MOCK_IDENTITY.gender,
        monthlyIncome: income, incomeSource: income > 0 ? 'Ágil Data' : null, incomeVerified: income > 0,
        continuityMonths: continuityOf(months),
        score: experian ? n(p.score, 700) : null,
        negatives12m: experian ? n(p.negatives, CASE_BUREAU_DEFAULTS.negatives) : null,
        currentArrears: experian ? n(p.delinquencies, CASE_BUREAU_DEFAULTS.delinquencies) : null,
        inquiries6m: experian ? n(p.consulted, CASE_BUREAU_DEFAULTS.consulted) : null,
        creditHistoryMonths: experian ? history : null,
        creditExperience: experian,
        monthlyDebtPayment: 0,
    };
    // Las claves de `requirementsOf` cuyo «tiene» no sale del perfil de Probeta.
    const assumed = ['age', 'gender', 'history', ...(delinquenciesGiven ? [] : ['delinq'])];
    const shown = {
        'edad': `${MOCK_IDENTITY.age} (Ágil Data)`, 'género': `${MOCK_IDENTITY.gender} (Ágil Data)`,
        'continuidad': `${subject.continuityMonths} meses (de ${months} de aportes)`,
        'historia crediticia': experian ? `${history} meses (desde ${CASE_BUREAU_DEFAULTS.maturationSince})` : 'sin Experian',
        'cuotas que ya paga': '$ 0',
    };
    return { subject, assumed, shown };
}

/** `bin/pg sql --json`, sin bloquear el servidor del panel. */
function sql(target: string, query: string): Promise<any[]> {
    return new Promise((ok, fail) => {
        execFile(PG, ['sql', '--target', target, '--json', '--query', query], { cwd: MY_TOOLS, timeout: 60_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) return fail(new Error(String(stderr || err.message).trim().split('\n').pop() || 'bin/pg no contestó'));
            try { const j = JSON.parse(stdout); ok((j.rows ?? j) as any[]); } catch { fail(new Error('bin/pg no devolvió JSON')); }
        });
    });
}

export interface BranchPhoto {
    branch: { id: number; hash: string; name: string; allied: string };
    lenders: { id: number; name: string; rt: number; product: string | null; engine: string; lender: Record<string, unknown>; categories: unknown[] }[];
}

/** La sucursal y sus entidades con sus categorías. Igual que `lenderPhoto` de `bin/flow import`, sólo lo que evalúa el motor. */
export async function branchPhoto(target: string, hash: string): Promise<BranchPhoto> {
    if (!/^[0-9a-z]{4,16}$/i.test(hash)) throw new Error('el hash de la sucursal no es válido');
    const [branch] = await sql(target, `SELECT b.id, b.hash, b.name, a.name AS allied FROM allied_branches b JOIN allieds a ON a.id = b.allied_id WHERE b.hash = '${hash}' LIMIT 1`);
    if (!branch) throw new Error(`no existe la sucursal ${hash} en ${target}`);
    const id = Number(branch.id);
    const [lenders, cats, smmlvRows] = await Promise.all([
        sql(target, `SELECT l.id, l.name, l.response_type, l.product, d.inputs_source,
                (SELECT clbl.rate FROM credit_line_by_lenders clbl WHERE clbl.lender_id = l.id AND clbl.status = 1 ORDER BY clbl.sort, clbl.id LIMIT 1) AS rate,
                (SELECT clbl.capacity_rate FROM credit_line_by_lenders clbl WHERE clbl.lender_id = l.id AND clbl.status = 1 ORDER BY clbl.sort, clbl.id LIMIT 1) AS capacity_rate,
                (SELECT clbl.max_amount FROM credit_line_by_lenders clbl WHERE clbl.lender_id = l.id AND clbl.status = 1 ORDER BY clbl.sort, clbl.id LIMIT 1) AS max_amount,
                (SELECT clbl.fee_numbers FROM credit_line_by_lenders clbl WHERE clbl.lender_id = l.id AND clbl.status = 1 ORDER BY clbl.sort, clbl.id LIMIT 1) AS fee_numbers
           FROM lenders l LEFT JOIN delegated_origination_profiles d ON d.lender_id = l.id
          WHERE l.id IN (SELECT lender_id FROM lenders_by_allied_branches WHERE allied_branch_id = ${id}) AND l.status = 1 ORDER BY l.id`),
        sql(target, `SELECT c.lender_id, c.id, c.name, c.fga, c.income_bands, c.without_experience_max_amount, r.capacity_method, c.loan_limit, c.already_used_loan, c.min_initial_fee, c.max_fee_number, c.max_amount, c.\`order\` AS priority, r.occupation, r.min_age, r.max_age, r.monthly_income, r.gender, r.negative_reports_last_12_months, r.current_delinquencies, r.financial_history_length, r.min_score, r.employment_continuity, r.consulted_last_6_months
           FROM lender_users_categories c JOIN lender_users_category_rules r ON r.lender_users_category_id = c.id AND r.lender_id = c.lender_id AND r.lender_users_category_type_id = 1
          WHERE c.active = 1 AND c.lender_id IN (SELECT lender_id FROM lenders_by_allied_branches WHERE allied_branch_id = ${id}) ORDER BY c.lender_id, c.\`order\`, c.id`),
        sql(target, "SELECT value FROM settings WHERE `key` = 'smmlv_by_year' LIMIT 1"),
    ]);
    let smmlv: number | null = null;
    try { smmlv = JSON.parse(smmlvRows[0]?.value || '{}')[String(new Date().getFullYear())] ?? null; } catch { smmlv = null; }
    const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
    return {
        branch: { id, hash: String(branch.hash), name: String(branch.name), allied: String(branch.allied) },
        lenders: lenders.map((l: any) => {
            const rt = Number(l.response_type);
            const dues = String(l.fee_numbers || '').match(/\d+/g)?.map(Number).filter((x) => x > 0) ?? [];
            const engine = rt === 2 || rt === 3 ? 'motor de cupo'
                : rt === 4 ? (l.inputs_source === 'creditop_x_pre_approval' ? 'motor de cupo (por la preaprobación)' : 'su API (preaprobación)')
                : rt === 1 ? 'su API (agregador)' : 'la entidad, en su sitio';
            return {
                id: Number(l.id), name: String(l.name), rt, product: l.product ?? null, engine,
                lender: { entidad: { smmlv, capacityRate: num(l.capacity_rate) }, terms: { rate: num(l.rate), maxFee: dues.length ? Math.max(...dues) : null, amountMax: num(l.max_amount) } },
                categories: cats.filter((c: any) => Number(c.lender_id) === Number(l.id)).map((c: any, i: number) => categoryFromRow(c, i)),
            };
        }),
    };
}

/** Lo que la pestaña pinta: por entidad, la evaluación de cada categoría y, si hay solicitud, lo que registró el motor. */
export function evaluateBranch(photo: BranchPhoto, profile: ExtensionProfile, registered: { lenderId: number; category: string | null }[] | null) {
    const { subject, assumed, shown } = subjectOf(profile);
    const money = (n: number) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-CO');
    return {
        branch: photo.branch, subject, assumed, shown,
        lenders: photo.lenders.map((l) => {
            const reg = registered?.find((r) => r.lenderId === l.id);
            const base = { id: l.id, name: l.name, rt: l.rt, engine: l.engine, registered: reg ? { category: reg.category } : null };
            if (!l.categories.length) return { ...base, rows: [], winner: null, predicted: null };
            const { rows, winner } = evaluateCategories(l.categories, subject, l.lender, money);
            const predicted = rows.find((r: any) => r.won)?.label ?? null;
            // Un requisito que restringe y cuyo dato es supuesto se marca: el ✓/✗ depende del mock, no de Probeta.
            for (const r of rows) for (const q of r.requirements) q.assumed = assumed.includes(q.key) && q.restricts;
            const match = reg ? (reg.category ?? null) === predicted : null;
            return { ...base, rows, winner, predicted, match };
        }),
    };
}
