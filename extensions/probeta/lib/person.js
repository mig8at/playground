/*
 * La persona de cada prueba, y la caché donde Probeta la recuerda.
 *
 * Sin base de datos, Probeta no puede preguntar si una cédula ya tiene cliente: arma una que casi seguro no existe
 * (prefijo de pruebas + 6 dígitos al azar) y recuerda las que ya usó, por ambiente. Mimic contesta con el nombre de
 * siempre (JUAN CARLOS PEREZ GOMEZ) salvo que se le dicte otro.
 */
(function (root) {
  const DOC_PREFIX = '2997';
  const PHONE_PREFIX = '319';
  const DEFAULT_NAME = { first: 'JUAN CARLOS', last: 'PEREZ GOMEZ' };

  const digits = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

  function newPerson(used = [], amount = 2000000) {
    let document;
    do document = DOC_PREFIX + digits(6); while (used.includes(document));
    const phone = PHONE_PREFIX + digits(7);
    return {
      document,
      phone,
      email: `probeta+${document}@creditop.com`,
      firstName: DEFAULT_NAME.first,
      lastName: DEFAULT_NAME.last,
      amount,
      issuedAt: '2010-08-20',
      birthDate: `${new Date().getFullYear() - 35}-03-15`, // la persona de Mimic tiene 35 años
      // `values` guarda sólo lo cambiado: vacío es «de fábrica», lo que Mimic contesta sin dictado.
      centrals: { values: {}, modes: {} },
      createdAt: Date.now(),
      dictation: null,
    };
  }

  // La caché: por ambiente, las últimas personas con la solicitud y la pantalla en que quedaron.
  const KEY = 'probeta.cache.v0';
  const LIMIT = 15;

  async function load() {
    const got = await chrome.storage.local.get(KEY);
    return got[KEY] || { byEnv: {}, current: {} };
  }

  async function save(cache) {
    for (const env of Object.keys(cache.byEnv)) cache.byEnv[env] = cache.byEnv[env].slice(0, LIMIT);
    await chrome.storage.local.set({ [KEY]: cache });
  }

  root.ProbetaPerson = { newPerson, load, save, DEFAULT_NAME };
})(typeof globalThis !== 'undefined' ? globalThis : window);
