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
    // La compra de la tienda: la URL se ve sólo si la landing falla (cuando anda, redirige en el servidor).
    { key: 'checkout', label: 'Compra en la tienda', optional: true },
    { key: 'solicitar', label: 'Monto' },
    // El auto-onboarding de la tienda (`/auto/{sucursal}/inicio`): la persona ya viene del pedido.
    { key: 'inicio', label: 'Inicio', optional: true },
    { key: 'otp', label: 'Celular y código' },
    { key: 'personal-info', label: 'Datos personales' },
    { key: 'financial-info', label: 'Empleo e ingresos', optional: true, match: /financial-info|employment/ },
    { key: 'validando', label: 'Validando', optional: true },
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

    // `ecommerce` es la compra de una tienda; `auto`, su auto-onboarding (que vuelve a `ecommerce` desde el listado).
    const flow = (url.pathname.match(/^\/(self-service|merchant|ecommerce|auto)\//) || [])[1] || null;
    const segs = url.pathname.split('/').filter(Boolean);
    const branch = flow ? segs[1] || null : null;
    const request = segs.find((s) => /^\d{5,}$/.test(s) && !/^3\d{9}$/.test(s)) || null;
    // `/solicitar` es el monto y después el celular (`?step=phoneNumber`); en la tienda, el monto ya viene del pedido.
    let step = stepOf(url.pathname);
    if (step === 'solicitar' && (flow === 'ecommerce' || url.searchParams.get('step') === 'phoneNumber')) step = 'otp';
    return {
      kind: flow ? 'wizard' : 'creditop',
      env, host, flow, branch, request, step,
      origin: url.origin,
      path: url.pathname,
      amount: Number(url.searchParams.get('amount')) || null,
      // El pedido de la tienda que abrió esta solicitud (`?erId=`), mientras no hay número de solicitud.
      order: url.searchParams.get('erId') || null,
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

  // El canal, como se nombra en el panel. La tienda es `ecommerce` y `auto`.
  const CHANNELS = { 'self-service': 'autogestión', merchant: 'asesor', ecommerce: 'tienda', auto: 'tienda' };
  const isStore = (flow) => flow === 'ecommerce' || flow === 'auto';
  // El onboarding de la tienda, hasta el listado incluido: los datos ya vienen del pedido y el front los pone solo, así
  // que Probeta no rellena (ni ofrece Rellenar y Auto) hasta que se elige la entidad. Una pantalla que no reconoce
  // cuenta como onboarding.
  const LENDERS_AT = STEPS.findIndex((s) => s.key === 'lenders');
  const storeOnboarding = (t) => isStore(t?.flow) && !(STEPS.findIndex((s) => s.key === t.step) > LENDERS_AT);

  const LABELS = { qa: 'qa', dev: 'dev', staging: 'staging', lab: 'lab', local: 'local', prod: 'producción' };

  root.ProbetaEnv = { detect, mimicFor, STEPS, LABELS, CHANNELS, isStore, storeOnboarding };
})(typeof globalThis !== 'undefined' ? globalThis : window);
