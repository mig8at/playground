/*
 * Las entidades del listado y qué se les puede dictar en Mimic.
 *
 * Cada ruta de preaprobación de Mimic trae sus rechazos ya escritos como escenarios con nombre (mimic-service,
 * README §«Los rechazos de preaprobación»): se dictan por cédula con `PUT /api/dictations/{proveedor}/{cédula}`
 * `{route, scenario}`. Sin dictado, Mimic aprueba. Las CreditopX no pasan por Mimic: las decide el motor de cupo con lo
 * que contestaron las centrales, así que se mueven desde «Centrales». Las demás (Addi, Banco de Bogotá…) no pasan por
 * Mimic en ningún ambiente: se muestran sin control.
 */
(function (root) {
  const ok = { id: 'ok', label: 'aprueba' };
  const LENDERS = [
    { match: /bancolombia.*consumo/i, provider: 'bancolombia', route: 'consumer-customers-validate',
      modes: [ok, { id: 'rejected', label: 'rechaza' }, { id: 'pending', label: 'pendiente' }] },
    { match: /bancolombia.*(compra|paga despu|bnpl)/i, provider: 'bancolombia', route: 'bnpl-validate-quota',
      modes: [ok, { id: 'rejected', label: 'rechaza' }] },
    { match: /welli/i, provider: 'welli', route: 'run-risk',
      modes: [ok, { id: 'rejected', label: 'rechaza' }, { id: 'not_eligible', label: 'en curso' }] },
    { match: /meddipay/i, provider: 'meddipay', route: 'create-order', modes: [ok, { id: 'rejected', label: 'rechaza' }] },
    { match: /prami/i, provider: 'prami', route: 'evaluate', modes: [ok, { id: 'rejected', label: 'rechaza' }] },
    { match: /credifamilia/i, provider: 'credifamilia', route: 'status',
      modes: [ok, { id: 'rejected', label: 'rechaza' }, { id: 'pending', label: 'pendiente' }] },
    { match: /cr[eé]dito\s*365/i, provider: 'credito365', route: 'preapproval-check',
      modes: [ok, { id: 'not_eligible', label: 'no elegible' }] },
    { match: /brilla/i, provider: 'brilla', route: 'check-quota', modes: [ok, { id: 'rejected', label: 'rechaza' }] },
    { match: /sistecr[eé]dito/i, provider: 'sistecredito', route: 'credit-limit', modes: [ok, { id: 'rejected', label: 'rechaza' }] },
    { match: /flamingo/i, provider: 'flamingo', route: 'credit-query', modes: [ok, { id: 'rejected', label: 'rechaza' }] },
  ];
  // Una CreditopX lleva una «X» suelta en el nombre (Rogans X, DHI Bogotá X, Rogans X 0% Interés).
  const CREDITOP_X = /\bX\b|creditop\s*x/;

  /** Qué es una entidad del listado: `mimic` (con sus escenarios), `centrals` (CreditopX) o `none`. */
  function lenderOf(name) {
    const spec = LENDERS.find((l) => l.match.test(name));
    if (spec) return { kind: 'mimic', key: `${spec.provider}:${spec.route}`, ...spec };
    if (CREDITOP_X.test(name)) return { kind: 'centrals' };
    return { kind: 'none' };
  }

  root.ProbetaLenders = { lenderOf };
})(typeof globalThis !== 'undefined' ? globalThis : window);
