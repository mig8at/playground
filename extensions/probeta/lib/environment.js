/*
 * El ambiente sale de la URL de la pestaña, sin preguntarle a nadie.
 *
 * Probeta reconoce el wizard de Creditop en cualquier ambiente por la forma de su URL: el mismo front con otro prefijo
 * o subdominio es otro ambiente («originaciones-qa.dev.creditop.com» → qa). Cada ambiente que no es producción tiene
 * su espacio en Mimic con el mismo nombre (`/{espacio}/{proveedor}/…`), y lo dictado es común a todos.
 */
(function (root) {
  const KNOWN = ['qa', 'dev', 'staging', 'lab', 'develop'];
  const ALIAS = { develop: 'dev' };

  // Las pantallas del onboarding, en el orden en que las ve la persona. `optional` sólo se muestra si se pasó por ahí.
  const STEPS = [
    { key: 'solicitar', label: 'Monto' },
    { key: 'otp', label: 'Celular y código' },
    { key: 'personal-info', label: 'Datos personales' },
    { key: 'financial-info', label: 'Empleo e ingresos', optional: true, match: /financial-info|employment/ },
    { key: 'lenders', label: 'Entidades' },
    { key: 'confirmation', label: 'Confirmación' },
    { key: 'identity-validation', label: 'Identidad', optional: true, match: /identity-validation/ },
    { key: 'first-payment-date', label: 'Fecha de pago' },
    { key: 'payment-schedule', label: 'Plan de pagos' },
    { key: 'additional-info', label: 'Formulario extra', optional: true },
    { key: 'sign-documents', label: 'Documentos' },
    { key: 'otp-validation', label: 'Firma con OTP' },
    { key: 'loan-approved', label: 'Aprobado' },
  ];

  function detect(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch { return { kind: 'other' }; }
    const host = url.hostname;
    const local = host === 'localhost' || host === '127.0.0.1';
    if (!local && !host.endsWith('creditop.com')) return { kind: 'other', host };
    if (host === 'mimic.creditop.com') return { kind: 'other', host };

    let env = null;
    if (local) env = 'local';
    else {
      // «originaciones-qa.dev.creditop.com», «qa.originaciones.creditop.com», «originaciones.staging.creditop.com»…
      const parts = host.replace(/\.creditop\.com$/, '').split(/[.-]/);
      env = parts.find((p) => KNOWN.includes(p)) || null;
      if (env) env = ALIAS[env] || env;
      else if (/\.dev\.creditop\.com$/.test(host)) env = 'dev';
      else env = 'prod';
    }

    const flow = (url.pathname.match(/^\/(self-service|merchant|ecommerce)\//) || [])[1] || null;
    const segs = url.pathname.split('/').filter(Boolean);
    const branch = flow ? segs[1] || null : null;
    const request = segs.find((s) => /^\d{5,}$/.test(s) && !/^3\d{9}$/.test(s)) || null;
    const step = stepOf(url.pathname);
    return {
      kind: flow ? 'wizard' : 'creditop',
      env, host, flow, branch, request, step,
      origin: url.origin,
      path: url.pathname,
      amount: Number(url.searchParams.get('amount')) || null,
    };
  }

  function stepOf(path) {
    for (let i = STEPS.length - 1; i >= 0; i--) {
      const s = STEPS[i];
      const re = s.match || new RegExp('/' + s.key + '(/|$|\\?)');
      if (re.test(path)) return s.key;
    }
    return null;
  }

  // Dónde contesta Mimic para un ambiente, y con qué espacio: el desplegado para todos, también local (su espacio «local»).
  function mimicFor(env, settings) {
    if (!env || env === 'prod') return null;
    const base = settings.mimic;
    return { base: base.replace(/\/$/, ''), space: env };
  }

  const LABELS = { qa: 'qa', dev: 'dev', staging: 'staging', lab: 'lab', local: 'local', prod: 'producción' };

  root.ProbetaEnv = { detect, mimicFor, STEPS, LABELS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
