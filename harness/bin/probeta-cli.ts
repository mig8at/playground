/**
 * bin/probeta — configurar Probeta (la extensión de pruebas a mano del wizard) desde la consola, sin abrirla. Habla con
 * el panel del harness (:5195, `/api/ext/probeta/*`): deja una configuración pedida que Probeta toma en su vuelta de cada
 * 2 s y aplica como si se tocara a mano, y lee el estado que Probeta reporta. Probeta tiene que estar abierta en Chrome
 * (el panel lateral, en la pestaña del wizard): si no, nadie la toma y `set` lo dice.
 */
const API = process.env.PROBETA_API || 'http://localhost:5195/api/ext/probeta';
const SCENARIOS = ['normal', 'noAgil', 'noIncome', 'agilDown', 'mareiguaDown', 'experianDown', 'experianReal', 'mareiguaReal'];
const PROFILES = ['approves', 'unemployed', 'lowScore', 'noExperian'];
const HELP = `bin/probeta — configurar Probeta desde la consola (tiene que estar abierta en la pestaña del wizard)

  bin/probeta state                    cómo está: ambiente, persona, perfil, escenario, conmutador, solicitud
  bin/probeta set [opciones]           lo aplica como si se tocara a mano y espera a que Probeta lo confirme
      --scenario <id>                  ${SCENARIOS.join(' · ')}
      --profile <id>                   ${PROFILES.join(' · ')}  (el perfil de «Centrales»)
      --occupation <Empleado|Independiente|Pensionado|Sin empleo>  --income <pesos>  --months <n>
      --score <n>  --negatives <n>  --consulted <n>
      --amount <pesos>                 el monto de la solicitud
      --quanto <pesos>                 el ingreso que estima Experian (Acierta+Quanto); 0 = no estima
      --agildata|--mareigua <mock|empty|fail|real>  --tusdatos|--experian <mock|fail|real>   cada central, como sus bolitas
      --new                            y «Nueva solicitud»: persona nueva, dictado y la pestaña al inicio del flujo
  bin/probeta next [--until <pantalla>] avanza el wizard en la pestaña: rellena y toca continuar, pantalla por pantalla,
                                       desde la página misma, hasta el listado (o lenders, employment-info, …)
  bin/probeta scenarios                los escenarios, con lo que deja en cada central

  Ej.: bin/probeta set --profile approves --agildata fail --mareigua fail --quanto 3000000 --new`;

const SCENARIO_TEXT: Record<string, string> = {
    normal: 'Todo mock: las cuatro contestan el mock', noAgil: 'Ágil Data sin aportes: el ingreso sale de Mareigua',
    noIncome: 'Sin ingreso: ni Ágil Data ni Mareigua traen', agilDown: 'Ágil Data caída (conmutador)',
    mareiguaDown: 'Ágil Data sin aportes y Mareigua caída (conmutador)', experianDown: 'Experian caído (conmutador)',
    experianReal: 'Experian real; el resto, mock (conmutador)', mareiguaReal: 'Ágil Data sin aportes y Mareigua real (conmutador)',
};

const get = async (p: string) => (await fetch(`${API}/${p}`)).json();
const post = async (p: string, b: unknown) => (await fetch(`${API}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();

function showState(s: any) {
    if (!s) { console.log('Probeta no reportó nada: abrila en Chrome (el panel lateral, en la pestaña del wizard).'); return; }
    const age = s.at ? Math.round((Date.now() - Date.parse(s.at)) / 1000) : 0;
    const money = (v: unknown) => Number(v || 0).toLocaleString('es-CO');
    console.log(`Probeta ${s.version ?? '(anterior a 0.4.0)'} · ${s.target ?? 'sin wizard en la pestaña'} · hace ${age} s${age > 10 ? ' ⚠ no reporta: ¿está abierta?' : ''}`);
    console.log(`  persona    ${s.person?.doc || '—'} · ${s.person?.firstName || ''} ${s.person?.lastName || ''} · cel ${s.person?.phone || '—'}${s.client ? ` · ⚠ ${s.client}` : ''}`);
    console.log(`  perfil     ${s.preset || 'a mano'} · ${s.profile?.occupation} · $ ${money(s.profile?.income)} · ${s.profile?.months} meses · score ${s.profile?.score} · Quanto ${s.profile?.quanto === '' || s.profile?.quanto == null ? 'igual al ingreso' : `$ ${money(s.profile.quanto)}`}`);
    console.log(`  cascada    ${s.scenario ? `escenario ${s.scenario}` : 'sin escenario'} · ${Object.entries(s.modes || {}).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
    if (s.switch) console.log(`  conmutador ${Object.entries(s.switch).map(([k, v]: any) => `${k} ${v.mode} hasta ${v.expiresAt}`).join(' · ') || 'sin pedidos'}`);
    console.log(`  solicitud  ${s.ureq ?? '— (la crea el backend al validar el código: bin/probeta next)'}${s.url ? ` · ${s.url}` : ''}`);
    if (s.log) console.log(`  aviso      ${s.log}`);
}

const args = process.argv.slice(2);
const cmd = args[0];
try {
    if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); process.exit(cmd ? 0 : 2); }
    if (cmd === 'scenarios') { for (const id of SCENARIOS) console.log(`  ${id.padEnd(13)} ${SCENARIO_TEXT[id]}`); process.exit(0); }
    if (cmd === 'state') { showState((await get('state')).state); process.exit(0); }
    if (cmd === 'set' || cmd === 'next') {
        const c: Record<string, unknown> = cmd === 'next' ? { action: 'next' } : {};
        if (cmd === 'next') {
            const i = args.indexOf('--until');
            c.until = i > 0 ? args[i + 1] : 'lenders';
            if (!/^[a-z-]+$/.test(String(c.until))) { console.error('--until: el último tramo de la ruta, p. ej. lenders o employment-info'); process.exit(2); }
            args.splice(1);
        }
        for (let i = 1; i < args.length; i++) {
            const k = args[i].replace(/^--/, '');
            if (k === 'new') { c.newRequest = true; continue; }
            const v = args[++i];
            if (v == null) { console.error(`falta el valor de --${k}`); process.exit(2); }
            if (k === 'scenario' && !SCENARIOS.includes(v)) { console.error(`escenario desconocido: ${v} (${SCENARIOS.join(', ')})`); process.exit(2); }
            if (k === 'profile' && !PROFILES.includes(v)) { console.error(`perfil desconocido: ${v} (${PROFILES.join(', ')})`); process.exit(2); }
            if (['agildata', 'mareigua', 'tusdatos', 'experian'].includes(k)) {
                const ok = ['agildata', 'mareigua'].includes(k) ? ['mock', 'empty', 'fail', 'real'] : ['mock', 'fail', 'real'];
                if (!ok.includes(v)) { console.error(`--${k}: ${ok.join(', ')}`); process.exit(2); }
                c.modes = { ...(c.modes as object || {}), [k]: v }; continue;
            }
            if (!['scenario', 'profile', 'occupation', 'income', 'months', 'score', 'negatives', 'consulted', 'quanto', 'amount'].includes(k)) { console.error(`opción desconocida: --${k}`); process.exit(2); }
            c[k] = v;
        }
        if (cmd === 'set' && !Object.keys(c).length) { console.error('nada que configurar: bin/probeta set --scenario … --profile … [--new]'); process.exit(2); }
        const { id } = await post('config', c);
        // «Nueva solicitud» en qa tarda: el dictado al lambda lee varias veces hasta que lo toma.
        const until = Date.now() + (c.action === 'next' ? 240_000 : c.newRequest ? 90_000 : 30_000);
        while (Date.now() < until) {
            await new Promise((r) => setTimeout(r, 1000));
            const r = await get('config');
            if (r.ack?.id === id) {
                if (c.action === 'next') { for (const l of r.ack.done || []) console.log(`  ${l}`); console.log(`${r.ack.ok ? '✓' : '✗'} ${r.ack.detail}`); }
                else console.log(`${r.ack.ok ? '✓' : '✗'} ${(r.ack.done || []).join(' · ') || 'nada'}${r.ack.ok ? '' : ` · ${r.ack.detail}`}`);
                showState(r.ack.state);
                process.exit(r.ack.ok ? 0 : 1);
            }
        }
        const st = (await get('state')).state;
        console.error(st && Date.now() - Date.parse(st.at) < 10_000 ? 'Probeta reporta pero no lo aplicó a tiempo: mirala.' : 'Probeta no lo tomó: abrila en Chrome (el panel lateral, en la pestaña del wizard). Queda pedido: lo aplica al abrirse.');
        process.exit(1);
    }
    console.error(`comando desconocido: ${cmd}\n\n${HELP}`); process.exit(2);
} catch (e) {
    console.error(`el panel del harness no contesta (${API}): ${(e as Error).message}. ¿Está arriba? bin/cockpit status`);
    process.exit(1);
}

export {};
