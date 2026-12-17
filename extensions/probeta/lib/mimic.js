/*
 * Lo que Probeta le pide a Mimic. Es lo único con lo que habla: no hay base de datos ni panel local.
 *
 * - El perfil de una cédula (`PUT /api/profiles/{cédula}`) cambia lo que contestan Ágil Data y Experian.
 * - Un dictado entero (`PUT /api/dictations/{proveedor}/{cédula}`) le gana al perfil: «sin información» o una falla.
 * - Los pedidos (`GET /api/requests`) dicen qué le preguntó el backend a Mimic por esa cédula y quién contestó.
 *
 * Lo dictado es común a todos los ambientes y vence solo (24 h por defecto).
 */
(function (root) {
  // Los perfiles de las centrales. Los valores son los campos de `/api/profiles` de Mimic.
  const PROFILES = {
    approves: { label: 'Aprueba', values: { income: 3500000, months: 24, occupation: 'Empleado', score: 780, inquiries: 1, cards: 1, arrears: 0, negatives: 0 } },
    lowScore: { label: 'Score bajo', values: { income: 3500000, months: 24, occupation: 'Empleado', score: 420, inquiries: 6, cards: 0, arrears: 2, negatives: 1 } },
    independent: { label: 'Independiente', values: { income: 2800000, months: 12, occupation: 'Independiente', score: 700, inquiries: 1, cards: 1, arrears: 0, negatives: 0 } },
    lowIncome: { label: 'Ingreso bajo', values: { income: 1300000, months: 6, occupation: 'Empleado', score: 650, inquiries: 2, cards: 0, arrears: 0, negatives: 0 } },
  };

  // Lo que contesta cada central fuera de su happy path. `null` = el happy path (con el perfil, si hay).
  const CENTRAL_MODES = {
    agildata: {
      label: 'Ágil Data',
      modes: {
        ok: null,
        empty: { label: 'sin aportes', status: 200, body: { codRespuesta: '02', mensaje: 'No se encontró información' } },
        down: { label: 'falla', status: 503, body: { message: 'Service Unavailable' } },
      },
    },
    mareigua: {
      label: 'Mareigua',
      modes: {
        ok: null,
        empty: { label: 'sin aportes', status: 200, body: { respuesta_id: 2, mensaje: 'Sin información' } },
        down: { label: 'falla', status: 503, body: { message: 'Service Unavailable' } },
      },
    },
    tusdatos: { label: 'TusDatos', modes: { ok: null, down: { label: 'falla', status: 503, body: { message: 'Service Unavailable' } } } },
    experian: { label: 'Experian', modes: { ok: null, down: { label: 'falla', status: 503, body: { message: 'Service Unavailable' } } } },
  };

  // Lo que se le puede cambiar a cada central. `field` es el campo del perfil de Mimic (`/api/profiles`); las que no
  // tienen campos contestan la persona de arriba y sólo cambian por su modo (responde · sin aportes · falla).
  const CENTRAL_FIELDS = {
    agildata: {
      note: 'Historia laboral: de acá sale el ingreso y la ocupación.',
      fields: [
        { field: 'income', label: 'Ingreso mensual (IBC)', type: 'money', wide: true },
        { field: 'months', label: 'Meses de aportes', type: 'number' },
        { field: 'occupation', label: 'Ocupación', type: 'select', options: ['Empleado', 'Independiente'] },
      ],
    },
    mareigua: { note: 'Contesta la persona de arriba. El backend sólo la consulta si Ágil Data no trae aportes.', fields: [] },
    tusdatos: { note: 'Valida la identidad con la cédula y el nombre de arriba.', fields: [] },
    experian: {
      note: 'Historia de crédito. Quanto estima el ingreso con el de Ágil Data.',
      fields: [
        { field: 'score', label: 'Score', type: 'number' },
        { field: 'inquiries', label: 'Consultas (6 meses)', type: 'number' },
        { field: 'cards', label: 'Tarjetas activas', type: 'number' },
        { field: 'arrears', label: 'Créditos en mora', type: 'number' },
        { field: 'negatives', label: 'Negativos (12 meses)', type: 'number' },
      ],
    },
  };

  async function call(base, method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) throw new Error(`Mimic contestó ${res.status} a ${method} ${path}`);
    return data;
  }

  const health = (base) => call(base, 'GET', '/health');

  // Dicta todo lo de una persona de una vez: el perfil y, por central, el modo que no sea el happy path.
  async function dictatePerson(base, person) {
    const doc = encodeURIComponent(person.document);
    await call(base, 'PUT', `/api/profiles/${doc}`, { name: `${person.firstName} ${person.lastName}`, ...person.centrals.values, ttl: '24h' });
    for (const [provider, mode] of Object.entries(person.centrals.modes || {})) {
      const spec = CENTRAL_MODES[provider]?.modes[mode];
      if (spec) await call(base, 'PUT', `/api/dictations/${provider}/${doc}`, { status: spec.status, body: spec.body, ttl: '24h' });
      else await call(base, 'DELETE', `/api/dictations/${provider}/${doc}`).catch(() => {});
    }
    return { at: Date.now(), expiresAt: Date.now() + 24 * 3600 * 1000 };
  }

  async function requestsFor(base, document) {
    const list = await call(base, 'GET', '/api/requests');
    const rows = Array.isArray(list) ? list : list?.requests || [];
    return rows.filter((r) => r.document === document);
  }

  root.ProbetaMimic = { PROFILES, CENTRAL_MODES, CENTRAL_FIELDS, health, dictatePerson, requestsFor };
})(typeof globalThis !== 'undefined' ? globalThis : window);
