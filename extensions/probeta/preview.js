/*
 * Datos de ejemplo para mirar las vistas sin Chrome ni Mimic: sidepanel.html?preview=<estado>.
 * Son inventados (cédulas del prefijo de pruebas); ninguno es de una persona.
 */
(function (root) {
  const now = Date.now();
  const min = (m) => now - m * 60000;
  const person = (over = {}) => ({
    document: '2997418305', phone: '3194027716', email: 'probeta+2997418305@creditop.com',
    firstName: 'JUAN CARLOS', lastName: 'PEREZ GOMEZ', amount: 2000000, issuedAt: '2010-08-20',
    centrals: { values: {}, modes: {} },
    createdAt: min(6), dictation: null, ...over,
  });
  const tab = (path, env = 'qa') => ProbetaEnv.detect(`https://originaciones-${env}.dev.creditop.com${path}`);
  const recent = [
    { document: '2997418305', phone: '3194027716', request: '506112', step: 'first-payment-date', createdAt: min(6) },
    { document: '2997093361', phone: '3197730458', request: '506098', step: 'loan-approved', createdAt: min(48) },
    { document: '2997650027', phone: '3191148820', request: null, step: 'otp', createdAt: min(95) },
  ];
  const requests = [
    { time: min(4.2), provider: 'agildata', route: 'historicoDetalladoEmpleo', answered: 'default + profile', status: 200 },
    { time: min(4.1), provider: 'tusdatos', route: 'identity/validations', answered: 'default', status: 200 },
    { time: min(4.0), provider: 'experian', route: 'hdcplus', answered: 'default + profile', status: 200 },
    { time: min(4.0), provider: 'experian', route: 'acierta-quanto', answered: 'default + profile', status: 200 },
    { time: min(3.1), provider: 'otp', route: 'otp/validate', answered: 'default', status: 200 },
  ];

  const rogans = [
    { name: 'Rogans X', status: 'Pre aprobado' },
    { name: 'Bancolombia - Crédito de consumo', status: 'Pre aprobado' },
    { name: 'Addi', status: 'Probabilidad alta' },
    { name: 'Welli', status: 'Sin cupo disponible' },
    { name: 'Bancolombia - Compra y paga después', status: 'Sin cupo disponible' },
    { name: 'Banco de Bogotá', status: 'Sin cupo disponible' },
    { name: 'Rogans X 0% Interés', status: 'Sin cupo disponible' },
  ];

  root.ProbetaPreview = {
    lenders: () => ({
      tab: tab('/self-service/86b07b16/506105/lenders'), mimic: 'ok', view: 'lenders', lenders: rogans,
      person: person({ request: '506105', amount: 3000000 }), recent, requests,
      visits: { solicitar: min(3), otp: min(2.6), 'personal-info': min(2), lenders: min(0.5) },
    }),
    'lenders-changed': () => ({
      tab: tab('/self-service/86b07b16/506105/lenders'), mimic: 'ok', view: 'lenders', lenders: rogans,
      person: person({ request: '506105', amount: 3000000, lenders: { 'Bancolombia - Crédito de consumo': 'rejected', Welli: 'not_eligible' }, lendersPending: true }),
      recent, requests, visits: { solicitar: min(3), otp: min(2.6), 'personal-info': min(2), lenders: min(0.5) },
    }),
    'no-wizard': () => ({ tab: ProbetaEnv.detect('https://www.google.com/'), mimic: 'none' }),
    start: () => ({
      tab: tab('/self-service/13874eb6/solicitar?amount=2000000'), mimic: 'ok', view: 'journey',
      autoFill: false, person: person({ dictation: null }), visits: { solicitar: min(0.2) }, recent: recent.slice(1), requests: [],
    }),
    'in-progress': () => ({
      tab: tab('/self-service/13874eb6/506112/first-payment-date'), mimic: 'ok', view: 'journey',
      person: person(), recent, requests,
      visits: { solicitar: min(6), otp: min(5.6), 'personal-info': min(5), lenders: min(3.8), confirmation: min(2.5), 'identity-validation': min(2.1), 'first-payment-date': min(0.4) },
    }),
    'auto-fill': () => ({
      tab: tab('/self-service/13874eb6/506112/personal-info'), mimic: 'ok', view: 'journey', autoFill: true,
      lastAutoFill: { screen: 'Datos personales', fields: 6, at: min(0.1) },
      person: person(), recent, requests: requests.slice(0, 4),
      visits: { solicitar: min(1.4), otp: min(0.9), 'personal-info': min(0.1) },
    }),
    'central-agildata': () => ({
      tab: tab('/self-service/13874eb6/solicitar?amount=2000000'), mimic: 'ok', view: 'journey', openCentral: 'agildata',
      person: person({ dictation: null }), visits: { solicitar: min(0.2) }, recent: recent.slice(1), requests: [],
    }),
    'central-dictated': () => ({
      tab: tab('/self-service/13874eb6/506112/lenders'), mimic: 'ok', view: 'journey', openCentral: 'experian',
      person: person({ centrals: { values: { score: 540, arrears: 1 }, modes: {} }, dictation: { at: min(3), expiresAt: min(3) + 24 * 3600000 } }),
      visits: { solicitar: min(4), otp: min(3.6), 'personal-info': min(3), lenders: min(0.5) }, recent, requests,
    }),
    'central-mareigua': () => ({
      tab: tab('/self-service/13874eb6/solicitar?amount=2000000'), mimic: 'ok', view: 'journey', openCentral: 'mareigua',
      person: person({ centrals: { values: {}, modes: { mareigua: 'empty' } } }),
      visits: { solicitar: min(0.2) }, recent: recent.slice(1), requests: [],
    }),
    centrals: () => ({
      tab: tab('/self-service/13874eb6/solicitar?amount=2000000', 'staging'), mimic: 'ok', view: 'mimic', openCentral: 'experian',
      person: person({ centrals: { values: { score: 420, inquiries: 6 }, modes: { agildata: 'empty', mareigua: 'down' } } }),
      visits: {}, recent: recent.slice(1), requests: [],
    }),
    mimic: () => ({
      tab: tab('/self-service/13874eb6/506112/identity-validation'), mimic: 'ok', view: 'mimic',
      person: person(), recent, requests,
      visits: { solicitar: min(6), otp: min(5.6), 'personal-info': min(5), lenders: min(3.8), confirmation: min(2.5), 'identity-validation': min(0.3) },
    }),
    cache: () => ({
      tab: tab('/merchant/10c7f0ec/506112/lenders', 'dev'), mimic: 'down', view: 'cache',
      person: person(), recent, requests,
      visits: { solicitar: min(6), otp: min(5.6), 'personal-info': min(5), lenders: min(0.5) },
    }),
    // La compra de una tienda (Salitre Mágico en qa): la persona viene del pedido.
    store: () => ({
      tab: tab('/ecommerce/4bd014d9/solicitar?erId=8410'), mimic: 'ok', view: 'journey',
      person: person({ document: '1032456789', phone: '3131010101', firstName: 'SYNTH', lastName: 'ECOM', email: 'synth-ecom@creditop.com', amount: 600000, fromStore: true }),
      visits: { otp: min(0.2) }, recent, requests: [],
    }),
    // La tienda ya elegida la entidad: vuelven Rellenar y Auto.
    'store-after-lenders': () => ({
      tab: tab('/ecommerce/d113d495/506374/confirmation'), mimic: 'ok', autoFill: true,
      person: person({ document: '2997495714', phone: '3196385879', amount: 1500000, request: '506374', fromStore: true }),
      recent, requests: [],
      visits: { otp: min(3), 'personal-info': min(2.5), lenders: min(1), confirmation: min(0.2) },
    }),
    prod: () => ({ tab: ProbetaEnv.detect('https://originaciones.creditop.com/self-service/13874eb6/solicitar'), mimic: 'none' }),
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
