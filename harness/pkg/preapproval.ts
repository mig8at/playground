// La consulta de PREAPROBACIÓN que hace el wizard por cada entidad del listado, replicada para las
// corridas por API (el caminador HTTP y `case.ts`).
//
// ⚠ La llama el FRONT, no el backend (F-141). Una corrida que postea las pantallas sin hacerla elige
// la entidad con el `transaction_data` del listado, que viene vacío: para las de tipo 1 eso rompe la
// selección (Crédito 365 cae en `CREDITO365_RESUME_URL_MISSING`, porque su `resumeUrl` sólo llega en la
// respuesta de esta consulta). El navegador no tiene el problema porque corre el JavaScript del front.
//
// El cuerpo es el de `fetch-lender-preapproval.ts` del monorepo: `applicant_id` y `merchant_id` van como
// TEXTO (el servicio real rechaza un número con 400) y `amount` sólo si es positivo (Welli, Meddipay, Prami y
// Bancolombia consumo rechazan la consulta sin monto).

/** El producto con que el servicio conoce a la entidad: los tipos 2 y 3 comparten `creditop_x`, las
 *  variantes de Welli comparten `welli` y el resto va por su slug. */
export const CREDITOP_X_PRODUCT_KEY = 'creditop_x';
export const WELLI_IDS = [23, 141, 142, 166];
export const productKey = (rt: number, id: number, slug: string): string =>
    (rt === 2 || rt === 3) ? CREDITOP_X_PRODUCT_KEY : WELLI_IDS.includes(id) ? 'welli' : slug;

/** La URL completa de `/v1/preapprovals/check` del ambiente, o null si desde esta máquina no se llega.
 *  `PREAPPROVALS_URL` manda. En local es el servicio levantado en :8086; en dev, qa y staging el wizard
 *  usa un host interno de la VPC que no se alcanza desde acá, así que sin la variable no se consulta. */
export function preapprovalsUrl(target: string): string | null {
    if (process.env.PREAPPROVALS_URL) return process.env.PREAPPROVALS_URL;
    return target === 'local' ? 'http://localhost:8086/v1/preapprovals/check' : null;
}

export type PreapprovalInput = {
    lender: { id: number | string; response_type: number | string; slug?: string | null };
    applicantId: number | string;
    merchantId?: number | string | null;
    userRequestId: number | string;
    branchHash?: string | null;
    amount?: number;
};

export type PreapprovalResult =
    | { ok: true; status: string; transactionData: unknown; approvedAmount: number | null; raw: any }
    | { ok: false; status: string; detail: string };

export function preapprovalBody(i: PreapprovalInput): Record<string, unknown> {
    const body: Record<string, unknown> = {
        applicant_id: String(i.applicantId),
        lending_product_key: productKey(Number(i.lender.response_type), Number(i.lender.id), String(i.lender.slug ?? '')),
        lending_product_id: String(i.lender.id),
        user_request_id: Number(i.userRequestId),
    };
    if (i.merchantId) body.merchant_id = String(i.merchantId);
    if (i.branchHash) body.allied_branch_hash = i.branchHash;
    if (i.amount && i.amount > 0) body.amount = i.amount;
    return body;
}

/** Consulta UNA entidad. `url` puede llevar perillas de un mock (`?status=`), que el servicio real ignora. */
export async function preapprove(url: string, i: PreapprovalInput, timeoutMs = 45_000): Promise<PreapprovalResult> {
    const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(preapprovalBody(i)), signal: AbortSignal.timeout(timeoutMs),
    }).catch((e) => e as Error);
    if (r instanceof Error) return { ok: false, status: 'unreachable', detail: String(r.message).slice(0, 80) };
    const j: any = await r.json().catch(() => ({}));
    if (r.status === 422) return { ok: false, status: 'below_minimum', detail: `mínimo ${j?.minimum_amount ?? '?'}` };
    if (!r.ok) return { ok: false, status: `http_${r.status}`, detail: String(j?.details ?? j?.error ?? '').slice(0, 120) };
    const approved = Number(j?.approved_amount ?? j?.available);
    return {
        ok: true, status: String(j?.status ?? 'unknown'), transactionData: j?.transaction_data ?? null,
        approvedAmount: Number.isFinite(approved) ? approved : null, raw: j,
    };
}
