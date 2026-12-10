#!/usr/bin/env node
// CARGAR UNA PERSONA EN LAS CENTRALES DE QA (el mock de la empresa: Ágil Data, Mareigua y Experian).
//
//   node cargar-centrales.mjs <cédula> --name "NOMBRE COMPLETO" [--income 2500000] [--occupation Empleado] [--score 700]
//
// Sin dependencias: Node 18 o más. Le pide al mock que, para ESA cédula, conteste esa persona (su nombre, su empleo
// y su buró) y lo confirma leyendo. Lo cargado vive en la memoria del mock y se pierde al rato: correlo justo antes
// de cada compra, y otra vez si la identidad falla. Generado de harness/pkg/risk-lambda.ts (my-tools).
const COMPANY_LAMBDA = {
    qa: 'https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development'
};
const LAMBDA = process.env.RISK_LAMBDA_URL ?? COMPANY_LAMBDA[(process.env.E2E_TARGET || 'local').toLowerCase()] ?? 'http://localhost:8105';
async function confirmDictation(doc, central, expected) {
    const paths = {
        agildata: `/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/1/${doc}`
    };
    const path = paths[central];
    if (!path) return true;
    const r = await fetch(`${LAMBDA}${path}`, {
        signal: AbortSignal.timeout(15_000)
    }).catch(()=>null);
    if (!r?.ok) return false;
    return (await r.text()).includes(expected);
}
async function dictate(doc, central, value, base = LAMBDA) {
    const v = typeof value === 'string' ? value : JSON.stringify(value);
    try {
        JSON.parse(v);
    } catch  {
        return false;
    }
    const r = await fetch(`${base}/mockoon-admin/global-vars`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer mock-admin'
        },
        body: JSON.stringify({
            key: `${central}_${doc}`,
            value: v
        }),
        signal: AbortSignal.timeout(25_000)
    }).catch(()=>null);
    return !!r?.ok;
}
function agildataAnswer(doc, ibc, occupation, periods = 8, name = 'CARLOS RUIZ MENDOZA', age = 25) {
    const payments = Array.from({
        length: periods
    }, (_, k)=>{
        const today = new Date();
        const months = today.getFullYear() * 12 + today.getMonth() - k;
        const [y, m] = [
            Math.floor(months / 12),
            months % 12 + 1
        ];
        const mm = String(m).padStart(2, '0');
        return {
            id: k + 1,
            ibc,
            periodo: Number(`${y}${mm}`),
            fechaPago: `${y}-${mm}-15 00:00:00`,
            diasCotizados: 30,
            valorCotizacionObligatoria: Math.round(ibc * 0.115)
        };
    });
    return {
        usuario: null,
        codRespuesta: /pension/i.test(String(occupation ?? '')) ? '21' : '01',
        observaciones: 'Consulta Exitosa.',
        codConsulta: 14744568681490196,
        respuesta: {
            type: 'aorg.asofondos.agildata.domain.AfiliadoDetalladoa',
            fechaVinculacion: null,
            datosBasicos: {
                edad: age,
                type: 'org.asofondos.agildata.domain.AfiliadoDatosBasicos',
                genero: 'M',
                nombre: name,
                tipoId: 'CC',
                numeroId: doc,
                viabilidad: null
            },
            detalladoEmpleos: [
                {
                    id: 1,
                    pagos: payments,
                    nombreEmpleador: String(occupation ?? '').toLowerCase() === 'independiente' ? name : 'STANGERSON SAS',
                    telefonoEmpleador: null,
                    direccionEmpleador: null,
                    identifiacionEmpleador: '900101010',
                    tipoIdentifiacionEmpleador: 'NI'
                }
            ]
        }
    };
}
async function dictateEmployment(doc, income, occupation, periods = 8, name, age) {
    for(let attempt = 0; attempt < 4; attempt++){
        await dictate(doc, 'agildata', agildataAnswer(doc, income, occupation, periods, name, age));
        if (await confirmDictation(doc, 'agildata', String(income))) return true;
    }
    return false;
}
async function dictateBureauProfile(doc, profile) {
    return dictate(doc, 'experian_profile', profile);
}
const CASE_BUREAU_DEFAULTS = {
    months: 13,
    consulted: 1,
    creditCards: 1,
    delinquencies: 0,
    negatives: 0,
    maturationSince: '2015-01-01'
};
async function dictateCase(doc, c) {
    const d = CASE_BUREAU_DEFAULTS;
    const company = Object.entries(COMPANY_LAMBDA).find(([, url])=>url === LAMBDA)?.[0];
    if (company) {
        const r = await dictateCompanyLambda(company, doc, {
            name: c.name ?? 'CARLOS RUIZ MENDOZA',
            income: c.income,
            occupation: c.occupation ?? 'Empleado',
            months: c.months ?? d.months,
            score: c.score,
            consulted: c.consulted ?? d.consulted,
            creditCards: c.creditCards ?? d.creditCards,
            delinquencies: c.delinquencies ?? d.delinquencies,
            negatives: c.negatives ?? d.negatives,
            maturationSince: c.maturationSince ?? d.maturationSince
        });
        return {
            employment: !r.lines.some((l)=>l.startsWith('Ágil Data ✗')),
            bureau: !r.lines.some((l)=>l.startsWith('Experian ✗'))
        };
    }
    const employment = await dictateEmployment(doc, c.income, c.occupation, c.months ?? d.months, c.name);
    const bureau = await dictateBureauProfile(doc, {
        score: c.score,
        consultedLast6Months: c.consulted ?? d.consulted,
        creditCards: c.creditCards ?? d.creditCards,
        negativeHistoricalLast12Months: c.negatives ?? d.negatives,
        currentNegativeCredits: c.delinquencies ?? d.delinquencies,
        maturationSince: c.maturationSince ?? d.maturationSince
    });
    return {
        employment,
        bureau
    };
}
const BUREAUS = [
    'agildata',
    'mareigua',
    'tusdatos',
    'experian'
];
const NO_INFO = {
    agildata: ()=>({
            usuario: null,
            respuesta: null,
            codConsulta: '10000000000000000',
            codRespuesta: '02',
            observaciones: 'No se encontró información del afiliado.'
        }),
    mareigua: (doc)=>({
            fecha: new Date().toISOString().slice(0, 19),
            genero: '',
            aportantes: [],
            consulta_id: 1000000000,
            respuesta_id: 2,
            primer_nombre_persona_natural: '',
            segundo_nombre_persona_natural: '',
            primer_apellido_persona_natural: '',
            segundo_apellido_persona_natural: '',
            numero_identificacion_persona_natural: doc,
            tipo_identificacion_persona_natural_id: 1
        })
};
const bureauSupports = (central, mode)=>mode !== 'empty' || !!NO_INFO[central];
function mareiguaAnswer(doc, income, months = 8, name, occupation) {
    const ibc = Math.round(income);
    const kind = /independ/i.test(occupation || '') ? 2 : /pension/i.test(occupation || '') ? 3 : 1;
    const unemployed = /sin empleo|desemplead/i.test(occupation || '');
    const now = new Date();
    const period = (i)=>{
        const d = new Date(now.getFullYear(), now.getMonth() - (i + 1), 1);
        return {
            ano_periodo_validado: d.getFullYear(),
            mes_periodo_validado: d.getMonth() + 1
        };
    };
    const w = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
    const [n1, n2, a1, a2] = w.length >= 4 ? w : w.length === 3 ? [
        w[0],
        '',
        w[1],
        w[2]
    ] : w.length === 2 ? [
        w[0],
        '',
        w[1],
        ''
    ] : [
        'CARLOS',
        '',
        'RUIZ',
        'MENDOZA'
    ];
    return {
        fecha: new Date().toISOString().slice(0, 19),
        respuesta_id: 4,
        consulta_id: 1916660000,
        genero: 'M',
        primer_nombre_persona_natural: n1,
        segundo_nombre_persona_natural: n2,
        primer_apellido_persona_natural: a1,
        segundo_apellido_persona_natural: a2,
        numero_identificacion_persona_natural: doc,
        tipo_identificacion_persona_natural_id: 1,
        AFP: 'COLPENSIONES',
        EPS: 'COMPENSAR',
        servidor_publico: false,
        aportantes: unemployed ? [] : [
            {
                nivel_riesgo: 'Bajo',
                media_ingresos: ibc,
                minimo: ibc,
                maximo: ibc,
                promedio_ingresos: ibc,
                CIIU_aportante: '8412',
                regimen: '',
                tipo_contrato: '',
                fecha_ingreso: '',
                tipo_cotizante_persona_natural: kind,
                tiene_novedad_retiro_actualmente: false,
                tiene_novedad_ingreso_actualmente: false,
                resultado_pagos: Array.from({
                    length: months
                }, (_, i)=>({
                        ingresos: ibc,
                        total_ingreso: ibc,
                        ingreso_neto: ibc,
                        realizo_pago: true,
                        retefuente: 0,
                        indemnizacion: 0,
                        bonificaciones: 0,
                        deducciones_ley: Math.round(ibc * 0.115),
                        otras_deducciones: 0,
                        ...period(i)
                    }))
            }
        ]
    };
}
async function forgetDictation(doc, central) {
    const r = await fetch(`${LAMBDA}/mockoon-admin/global-vars/${encodeURIComponent(`${central}_${doc}`)}`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000)
    }).catch(()=>null);
    return !!r?.ok;
}
async function dictateBureauMode(doc, central, mode, c = {}) {
    if (!doc) return {
        ok: false,
        detalle: 'el caso no tiene cédula'
    };
    if (!bureauSupports(central, mode)) return {
        ok: false,
        detalle: `${central} no tiene una respuesta «sin información» verificada`
    };
    let ok;
    if (mode === 'fail') ok = await dictate(doc, central, {
        __http_status: 500,
        __body: {
            error: 'falla simulada por el panel del harness'
        }
    });
    else if (mode === 'empty') ok = await dictate(doc, central, NO_INFO[central](doc));
    else if (central === 'agildata') ok = await dictate(doc, 'agildata', agildataAnswer(doc, c.income || 2_500_000, c.occupation, c.months || 8, c.name));
    else if (central === 'mareigua') ok = await dictate(doc, 'mareigua', mareiguaAnswer(doc, c.income || 2_500_000, c.months || 8, c.name, c.occupation));
    else ok = await forgetDictation(doc, central);
    const money = (n)=>'$' + Math.round(n || 2_500_000).toLocaleString('es-CO');
    const what = mode === 'fail' ? 'falla (HTTP 500)' : mode === 'empty' ? 'sin información' : central === 'agildata' ? `responde ${money(c.income)} · ${String(c.occupation || 'Empleado').toLowerCase()} · ${c.months || 8} meses` : central === 'mareigua' ? `responde ${money(c.income)} · ${c.months || 8} meses` : 'responde';
    return {
        ok,
        detalle: ok ? `${central}: ${what}` : `${central}: el mock de burós (${LAMBDA}) no tomó el dictado`
    };
}
const TUSDATOS_VERDICTS = {
    'issue-date-mismatch': {
        status: 'success',
        data: {
            findings: {
                first_name: {
                    match_code: 1
                },
                first_surname: {
                    match_code: 1
                },
                issue_date: {
                    match_code: 0
                }
            }
        }
    },
    'name-mismatch': {
        status: 'success',
        data: {
            findings: {
                first_name: {
                    match_code: 0
                },
                first_surname: {
                    match_code: 2
                },
                issue_date: {
                    match_code: 1
                }
            }
        }
    },
    'document-not-found': {
        __http_status: 404,
        __body: {
            error: {
                code: 'DOCUMENT_NOT_FOUND',
                message: 'Documento no existe en Registraduría',
                details: 'no_data'
            }
        }
    }
};
async function dictateTusdatosVerdict(doc, verdict) {
    const agil = await dictate(doc, 'agildata', NO_INFO.agildata(doc));
    const mareigua = await dictate(doc, 'mareigua', NO_INFO.mareigua(doc));
    const tusdatos = await dictate(doc, 'tusdatos', TUSDATOS_VERDICTS[verdict]);
    return agil && mareigua && tusdatos;
}
const BUREAU_DEFAULTS = {
    agildata: {
        mode: 'ok',
        income: 2_500_000,
        occupation: 'Empleado',
        months: 13
    },
    mareigua: {
        mode: 'ok',
        income: 2_500_000,
        months: 13
    },
    tusdatos: {
        mode: 'ok'
    },
    experian: {
        mode: 'ok',
        score: 700,
        negatives: 0,
        consulted: 1,
        delinquencies: 0,
        creditCards: 1,
        quantoIncome: 0
    }
};
function withBureauDefaults(cfg = {}) {
    const out = structuredClone(BUREAU_DEFAULTS);
    for (const c of BUREAUS)for (const [k, v] of Object.entries(cfg[c] || {})){
        if (v === undefined || v === null || v === '' || typeof v === 'number' && !Number.isFinite(v)) continue;
        out[c][k] = v;
    }
    return out;
}
async function applyBureauConfig(doc, cfg = {}) {
    const full = withBureauDefaults(cfg);
    const results = await Promise.all(BUREAUS.map(async (c)=>{
        const r = await dictateBureauMode(doc, c, full[c].mode, full[c]);
        if (c !== 'experian' || full.experian.mode !== 'ok') return r;
        const e = full.experian;
        const ok = await dictateBureauProfile(doc, {
            score: e.score,
            consultedLast6Months: e.consulted,
            negativeHistoricalLast12Months: e.negatives,
            currentNegativeCredits: e.delinquencies,
            creditCards: e.creditCards,
            quantoIncome: e.quantoIncome
        });
        const quanto = e.quantoIncome > 0 ? `Quanto $${Math.round(e.quantoIncome).toLocaleString('es-CO')}` : 'Quanto sin estimación';
        return {
            ok: r.ok && ok,
            detalle: `experian: responde Acierta score ${e.score} · ${e.negatives} negativos · ${e.consulted} consultas · ${e.delinquencies} moras · ${quanto}`
        };
    }));
    return {
        ok: results.every((r)=>r.ok),
        config: full,
        lines: results.map((r)=>r.detalle)
    };
}
async function readBureauConfig(doc) {
    const r = await fetch(`${LAMBDA}/mockoon-admin/global-vars`, {
        signal: AbortSignal.timeout(10_000)
    }).catch(()=>null);
    if (!r?.ok) throw new Error(`el mock de burós no responde en ${LAMBDA} (make harness-bureaus)`);
    const all = await r.json();
    const parse = (k)=>{
        try {
            return k in all ? JSON.parse(all[k]) : undefined;
        } catch  {
            return undefined;
        }
    };
    const money = (n)=>'$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
    const out = {};
    for (const c of BUREAUS){
        const v = parse(`${c}_${doc}`);
        if (v === undefined) out[c] = c === 'agildata' || c === 'mareigua' ? 'sin dictar: contesta el default del mock' : 'responde (default del mock)';
        else if (v.__http_status) out[c] = `falla (HTTP ${v.__http_status})`;
        else if (c === 'agildata') out[c] = v.codRespuesta !== '01' ? `sin información (codRespuesta ${v.codRespuesta})` : `responde ${money(v.respuesta?.detalladoEmpleos?.[0]?.pagos?.[0]?.ibc)} · ${v.respuesta?.detalladoEmpleos?.[0]?.nombreEmpleador === v.respuesta?.datosBasicos?.nombre ? 'independiente' : 'empleado'} · ${v.respuesta?.detalladoEmpleos?.[0]?.pagos?.length ?? 0} meses`;
        else if (c === 'mareigua') out[c] = v.respuesta_id !== 4 ? `sin información (respuesta_id ${v.respuesta_id})` : `responde ${money(v.aportantes?.[0]?.media_ingresos)} · ${v.aportantes?.[0]?.resultado_pagos?.length ?? 0} meses`;
        else out[c] = 'dictado a mano';
    }
    const p = parse(`experian_profile_${doc}`);
    if (p && !out.experian.startsWith('falla')) out.experian = `responde Acierta score ${p.score ?? '654 (fijo)'} · ${p.negativeHistoricalLast12Months ?? '?'} negativos · ${p.consultedLast6Months ?? '?'} consultas · ${p.currentNegativeCredits ?? '?'} moras · ` + (p.quantoIncome == null ? 'Quanto del mock ($2.320.000)' : Number(p.quantoIncome) > 0 ? `Quanto $${Math.round(Number(p.quantoIncome)).toLocaleString('es-CO')}` : 'Quanto sin estimación');
    return out;
}
const HDCPLUS = '/experian/cs/credit-history/v1/hdcplus';
const hdcplusFor = (base, doc)=>fetch(`${base}${HDCPLUS}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            identifyingUser: {
                person: {
                    personId: {
                        personIdNumber: doc
                    }
                }
            }
        }),
        signal: AbortSignal.timeout(25_000)
    }).then((r)=>r.ok ? r.json() : null).catch(()=>null);
const activeCard = (i)=>({
        idNumber: `CC-SYNTH-${i + 1}`,
        status: {
            account: {
                businessAccountStatus: '01'
            },
            payment: {
                businessBureauEvent: '01'
            }
        },
        creditCardAccount: {
            businessBehaviourVectorProduct: 'NNNNNNNNNNNN'
        },
        values: [
            {
                availableBalance: 1000,
                debtBalance: 0,
                valueMonthlyPayment: 0
            }
        ]
    });
async function dictateCompanyLambda(target, doc, c) {
    const base = COMPANY_LAMBDA[target];
    if (!base) return {
        ok: false,
        lines: [
            `en ${target} el backend consulta un lambda sin dictado (F-149): las centrales contestan su default`
        ]
    };
    const lines = [];
    const agilPath = `${base}/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/${doc}`;
    const agilEmpty = c.modes?.agildata === 'empty';
    const mareiguaEmpty = c.modes?.mareigua === 'empty';
    const mareiguaRead = async ()=>{
        const r = await fetch(`${base}/mareigua/consultas`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                NumeroEmpleado_id: doc
            }),
            signal: AbortSignal.timeout(15_000)
        }).then((x)=>x.ok ? x.json() : null).catch(()=>null);
        if (!r) return null;
        return mareiguaEmpty ? Number(r.respuesta_id) === 2 : Number(r.respuesta_id) === 4 && Number(r.aportantes?.[0]?.media_ingresos) === Math.round(c.income);
    };
    const [agil, mar] = await Promise.all([
        spreadDictation(()=>dictate(doc, 'agildata', agilEmpty ? NO_INFO.agildata(doc) : agildataAnswer(doc, c.income, c.occupation, c.months, c.name, c.age), base), async ()=>{
            const r = await fetch(agilPath, {
                signal: AbortSignal.timeout(15_000)
            }).then((x)=>x.ok ? x.text() : null).catch(()=>null);
            if (r === null) return null;
            return agilEmpty ? /"codRespuesta"\s*:\s*"02"/.test(r) : r.includes(c.name) && r.includes(String(c.income));
        }),
        spreadDictation(()=>dictate(doc, 'mareigua', mareiguaEmpty ? NO_INFO.mareigua(doc) : mareiguaAnswer(doc, c.income, c.months, c.name, c.occupation), base), mareiguaRead)
    ]);
    lines.push(agil.ok ? `Ágil Data ✓ ${agilEmpty ? 'sin información' : `${c.name} · ${c.occupation} · ${c.income} · ${c.months} meses`} · ${agil.hits}/${agil.reads} lecturas` : `Ágil Data ✗ sólo ${agil.hits}/${agil.reads} lecturas contestan lo dictado: el resto, su default`);
    lines.push(mar.ok ? `Mareigua ✓ ${mareiguaEmpty ? 'sin información' : `${c.income} · ${c.months} meses`} · ${mar.hits}/${mar.reads} lecturas` : `Mareigua ✗ sólo ${mar.hits}/${mar.reads} lecturas contestan lo dictado: el resto, su default`);
    let report = null;
    for(let i = 0; i < 4 && !report; i++){
        const got = await hdcplusFor(base, doc);
        const r = got?.ReportHDCplus;
        if (!r?.models?.[0] || !r.agregatedInfo?.overview?.principals) continue;
        r.models[0].scoreValue = c.score;
        Object.assign(r.agregatedInfo.overview.principals, {
            consultedLast6Months: c.consulted,
            currentNegativeCredits: c.delinquencies,
            negativeHistoricalLast12Months: c.negatives,
            maturationSince: c.maturationSince
        });
        r.creditCard = Array.from({
            length: c.creditCards
        }, (_, k)=>activeCard(k));
        const quanto = (r.productValueList?.[0] ?? []).filter((p)=>Number(p.productCode) === 62);
        const avg = Math.round((c.quantoIncome ?? c.income) / 1000);
        [
            avg,
            Math.round(avg * 0.7),
            Math.round(avg * 1.3)
        ].forEach((v, k)=>{
            if (quanto[k]) quanto[k].value = v;
        });
        report = got;
    }
    const exp = report ? await spreadDictation(()=>dictate(doc, 'experian', report, base), async ()=>{
        const back = await hdcplusFor(base, doc);
        if (!back) return null;
        return back?.ReportHDCplus?.models?.[0]?.scoreValue === c.score && back?.ReportHDCplus?.agregatedInfo?.overview?.principals?.consultedLast6Months === c.consulted;
    }, {
        writes: 4,
        reads: 4
    }) : {
        ok: false,
        hits: 0,
        reads: 0,
        rounds: 0
    };
    lines.push(exp.ok ? `Experian ✓ score ${c.score} · ${c.consulted} consulta(s) · ${c.creditCards} tarjeta(s) · mora ${c.delinquencies} · negativos ${c.negatives} · ${exp.hits}/${exp.reads} lecturas` : report ? `Experian ✗ sólo ${exp.hits}/${exp.reads} lecturas contestan lo dictado: el resto, su reporte de siempre` : 'Experian ✗ no se pudo leer su reporte para dictarlo');
    return {
        ok: agil.ok && mar.ok && exp.ok,
        lines
    };
}
async function spreadDictation(write, read, { writes = 12, reads = 12, rounds = 6 } = {}) {
    let hits = 0, answered = 0;
    for(let round = 1; round <= rounds; round++){
        await Promise.all(Array.from({
            length: writes
        }, ()=>write().catch(()=>false)));
        const got = await Promise.all(Array.from({
            length: reads
        }, ()=>read().catch(()=>null)));
        answered = got.filter((g)=>g !== null).length;
        hits = got.filter((g)=>g === true).length;
        if (hits === answered && answered * 2 >= reads) return {
            ok: true,
            hits,
            reads: answered,
            rounds: round
        };
    }
    return {
        ok: false,
        hits,
        reads: answered,
        rounds
    };
}

// ── el comando ──
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : undefined; };
const num = (n, d) => { const v = Number(flag(n)); return Number.isFinite(v) && v > 0 ? v : d; };
const doc = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const name = String(flag('name') || '').trim().toUpperCase();
if (!/^\d{5,15}$/.test(doc || '') || !name) {
    console.log('uso: node cargar-centrales.mjs <cédula> --name "NOMBRE COMPLETO" [--income 2500000] [--occupation Empleado] [--score 700]');
    process.exit(2);
}
const r = await dictateCompanyLambda('qa', doc, {
    name, income: num('income', 2_500_000), occupation: flag('occupation') || 'Empleado', months: 13,
    score: num('score', 700), consulted: 1, creditCards: 1, delinquencies: 0, negatives: 0, maturationSince: '2015-03-26',
});
for (const l of r.lines) console.log('  ' + l);
console.log(r.ok ? '  ✓ listo: arranca la compra ya' : '  ✗ no quedó del todo: vuelve a correrlo');
process.exit(r.ok ? 0 : 1);
