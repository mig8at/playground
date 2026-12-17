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
      note: 'Historia laboral: de acá sale el ingreso y la ocupación. Al cambiar cualquiera, Mimic arma una historia nueva con un solo ingreso, repetido mes a mes.',
      fields: [
        { field: 'income', label: 'Ingreso mensual (IBC)', type: 'money', wide: true, factory: 3451000, factoryLabel: 'variable' },
        { field: 'months', label: 'Meses de aportes', type: 'number', factory: 11 },
        { field: 'occupation', label: 'Ocupación', type: 'select', options: ['Empleado', 'Independiente'], factory: 'Empleado' },
      ],
    },
    mareigua: { note: 'Contesta la persona de arriba. El backend sólo la consulta si Ágil Data no trae aportes.', fields: [] },
    tusdatos: { note: 'Valida la identidad con la cédula y el nombre de arriba.', fields: [] },
    experian: {
      note: 'Historia de crédito. Quanto estima el ingreso con el de Ágil Data.',
      fields: [
        { field: 'score', label: 'Score', type: 'number', factory: 826 },
        { field: 'inquiries', label: 'Consultas (6 m)', type: 'number', factory: 5 },
        { field: 'cards', label: 'Tarjetas', type: 'number', factory: null, factoryLabel: '—' },
        { field: 'arrears', label: 'Créditos en mora', type: 'number', factory: 0 },
        { field: 'negatives', label: 'Negativos (12 m)', type: 'number', factory: 0 },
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

  const factoryOf = (field) => Object.values(CENTRAL_FIELDS).flatMap((c) => c.fields).find((f) => f.field === field)?.factory;

  // Lo que se le manda al perfil: sólo lo cambiado. La plantilla de Ágil Data sólo usa el perfil si trae `income`, así
  // que cambiar meses u ocupación manda también los otros dos (con su valor de fábrica si no se tocaron).
  function profileOf(person) {
    const changed = { ...person.centrals.values };
    if (['income', 'months', 'occupation'].some((f) => f in changed)) {
      for (const f of ['income', 'months', 'occupation']) if (!(f in changed)) changed[f] = factoryOf(f);
    }
    return changed;
  }

  // Sin nada cambiado no hay dictado: Mimic contesta de fábrica. Con algo, se dicta sólo eso, y el modo de cada central
  // que no sea «responde».
  async function dictatePerson(base, person) {
    const doc = encodeURIComponent(person.document);
    const profile = profileOf(person);
    if (Object.keys(profile).length) {
      await call(base, 'PUT', `/api/profiles/${doc}`, { name: `${person.firstName} ${person.lastName}`, ...profile, ttl: '24h' });
    } else {
      await call(base, 'DELETE', `/api/profiles/${doc}`).catch(() => {});
    }
    for (const [provider, mode] of Object.entries(person.centrals.modes || {})) {
      const spec = CENTRAL_MODES[provider]?.modes[mode];
      if (spec) await call(base, 'PUT', `/api/dictations/${provider}/${doc}`, { status: spec.status, body: spec.body, ttl: '24h' });
      else await call(base, 'DELETE', `/api/dictations/${provider}/${doc}`).catch(() => {});
    }
    return { at: Date.now(), expiresAt: Date.now() + 24 * 3600 * 1000 };
  }

  async function requestsFor(base, document, space) {
    const list = await call(base, 'GET', '/api/requests');
    const rows = Array.isArray(list) ? list : list?.requests || [];
    return rows.filter((r) => r.document === document && (!space || r.space === space));
  }

  /* Lo elegido para cada entidad del listado: un escenario de su ruta de preaprobación (`{route, scenario}`), o nada
   * (aprueba), que borra lo dictado sólo en esa ruta (`?route=`). `specs` son las de ProbetaLenders.lenderOf. */
  async function dictateLenders(base, document, specs, chosen) {
    for (const { name, provider, route } of specs) {
      const scenario = chosen[name];
      const path = `/api/dictations/${provider}/${encodeURIComponent(document)}`;
      if (scenario) await call(base, 'PUT', path, { route, scenario, ttl: '24h' });
      else await call(base, 'DELETE', `${path}?route=${encodeURIComponent(route)}`).catch(() => null);
    }
  }

  root.ProbetaMimic = { CENTRAL_MODES, CENTRAL_FIELDS, profileOf, health, dictatePerson, dictateLenders, requestsFor };
})(typeof globalThis !== 'undefined' ? globalThis : window);
