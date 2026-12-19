/*
 * En la página del wizard (y en la de ADO de Mimic): rellena con la persona de Probeta.
 *
 * - «Rellenar» del panel manda `fill` y contesta qué campos escribió.
 * - Con «Auto» prendido, cada pantalla que termina de cargar se rellena sola una vez, sin apretar «Continuar».
 * - La persona y el interruptor los deja el panel en `chrome.storage.local` (`probeta.active`, `probeta.autoFill`).
 *
 * El relleno viene de la Probeta vieja (harness/extension/content.js), sin el panel del harness ni la base.
 */
(() => {
  // Uno solo por página. Si el que ya está quedó desconectado (se recargó la extensión), éste lo reemplaza.
  if (window.__probetaAlive?.()) return;
  window.__probetaAlive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  // En producción Probeta no hace nada: ni rellena ni pone botones.
  if (location.hostname !== 'mimic.creditop.com' && ProbetaEnv.detect(location.href).env === 'prod') return;

  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  // Hablar con la extensión sin romper si quedó desconectada (al recargarla, la llamada tira en vez de rechazar).
  const send = (msg) => { try { return chrome.runtime.sendMessage(msg).catch(() => null); } catch { return Promise.resolve(null); } };
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const labelOf = (el) => {
    const byFor = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (byFor) return byFor.textContent || '';
    let p = el.parentElement;
    for (let i = 0; p && i < 4; i++, p = p.parentElement) { const l = p.querySelector('label'); if (l && !l.contains(el)) return l.textContent || ''; }
    return el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
  };
  /* Un campo que pide que no lo rellenen (las marcas que respetan los gestores de contraseñas) no se toca: el buscador
   * de cédula de la consola de Mimic, por ejemplo, que Auto llenaba con la cédula de la persona en cada recarga y dejaba
   * la consola filtrada. */
  const OPTED_OUT = '[data-1p-ignore], [data-lpignore="true"], [data-form-type="other"]';
  const fillable = (f) => visible(f) && !f.matches(OPTED_OUT);
  const find = (testId, label) => {
    const byId = testId && document.querySelector(`[data-testid="${testId}"]`);
    if (byId && fillable(byId)) return byId;
    return [...document.querySelectorAll('input:not([type=hidden]), textarea')].find((f) => fillable(f) && label.test(labelOf(f))) || null;
  };
  // React no ve un `value =` suelto: se usa el setter nativo y se dispara `input`.
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const FIELDS = [
    ['amount', 'amount-input', /monto|cu[aá]nto/i],
    ['phone', 'phone-input', /celular|tel[eé]fono/i],
    ['document', 'docnum-input', /n[uú]mero de (documento|identidad|identificaci[oó]n)|c[eé]dula/i],
    ['firstName', 'name-input', /^\s*nombre/i],
    ['lastName', 'surname-input', /apellido/i],
    ['email', 'email-input', /correo|email/i],
    ['income', null, /ingresos? mensual/i],
  ];
  /* La cédula dominicana tiene 11 dígitos y la de la persona, 10 (es colombiana). Donde la pantalla ofrece «NUI» —el
   * documento que sólo existe en República Dominicana— se escribe la misma cédula con un 1 al final: así se deriva
   * siempre igual y la persona sigue siendo la misma en cada pantalla. */
  const dominican = () => [...document.querySelectorAll('button, label, [role=radio]')].some((e) => visible(e) && /^\s*NUI\s*$/.test(e.textContent));
  // El ingreso de la persona, si no se le puso uno: lo que en cada país alcanza para que no la saque una regla de ingreso.
  const valueOf = (p, key) => {
    if (key === 'document' && p.document && String(p.document).length === 10 && dominican()) return `${p.document}1`;
    if (key === 'income') return p.income ?? (/RD\$/.test(document.body.innerText) ? 80000 : 4000000);
    return p[key];
  };
  const fillFields = (p) => {
    const done = [];
    for (const [key, testId, label] of FIELDS) {
      const v = valueOf(p, key);
      const el = v != null && v !== '' ? find(testId, label) : null;
      if (!el || el.readOnly || el.disabled || el.value === String(v)) continue;
      setValue(el, String(v));
      done.push(key);
    }
    return done;
  };

  /* El código: si Mimic lo simula en este ambiente acepta cualquiera, y se escribe uno del largo del campo (4 en el
   * ingreso, 6 en la firma). Si no lo simula, se lee el de verdad del servicio de OTP; sin VPN no se escribe nada: un
   * código inventado sólo trae «El código no es correcto». */
  const otpFields = () => {
    if (/\/codigo\/?$/.test(location.pathname)) return null;
    const inputs = [...document.querySelectorAll('input:not([type=hidden])')].filter(visible);
    const one = document.querySelector('[data-testid="otp-input"]') || inputs.find((f) => f.name === 'otp' || f.autocomplete === 'one-time-code');
    if (one && visible(one)) return one.value ? null : [one];
    const boxes = inputs.filter((f) => f.getAttribute('maxlength') === '1');
    return boxes.length >= 4 && boxes.some((b) => !b.value) ? boxes : null;
  };
  const fillOtp = async (p) => {
    const fields = otpFields();
    if (!fields) return 'none';
    const env = ProbetaEnv.detect(location.href).env;
    const n = fields.length > 1 ? fields.length : Number(fields[0].getAttribute('maxlength') || 0) || 4;
    let code;
    // En local cualquier código vale: el del ingreso lo valida el driver falso del backend (ONBOARDING_DRIVER_OTP=fake) y
    // el de la firma, Mimic. Fuera de local, sólo si Mimic generó el código.
    if (env === 'local' || await send({ type: 'otpViaMimic', env })) {
      code = (String(p.phone || '') + '123456').replace(/\D/g, '').slice(-n);
    } else {
      // El de verdad, del servicio de OTP (con la VPN). Sólo si tiene el largo del campo: el del ingreso no va en la firma.
      const r = await send({ type: 'otpCode', env, phone: String(p.phone || '') });
      if (!r?.code || r.code.length !== n) return 'manual';
      code = r.code;
    }
    if (fields.length > 1) fields.forEach((b, i) => setValue(b, code[i])); else setValue(fields[0], code);
    return 'filled';
  };

  /* La fecha de expedición: un trío día / mes / año de Radix. Se abre cada combo y se toca la opción, en orden, volviendo
   * a buscar los combos en cada paso porque Radix reemplaza el nodo. Sólo si la pantalla habla de la expedición. */
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*/g, '').trim();
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const partOf = (el) => {
    const t = norm(el.textContent);
    if (MONTHS.includes(t)) return 'month';
    if (/^\d{4}$/.test(t)) return 'year';
    if (/^\d{1,2}$/.test(t)) return 'day';
    const e = `${t} ${norm(el.getAttribute('aria-label'))}`;
    if (/\bmes\b|\bmonth\b/.test(e)) return 'month';
    if (/\bano\b|\banio\b|\byear\b/.test(e)) return 'year';
    if (/\bdia\b|\bday\b/.test(e)) return 'day';
    return null;
  };
  const wanted = (part, date) => {
    const [yy, mm, dd] = date.split('-');
    if (part === 'year') return [yy];
    if (part === 'month') return [MONTHS[Number(mm) - 1], String(Number(mm)), mm];
    return [String(Number(dd)), dd];
  };
  const combos = () => [...document.querySelectorAll('[role=combobox],[aria-haspopup=listbox]')].filter(visible);
  const closePopover = async (trigger) => {
    for (let i = 0; i < 2 && trigger.getAttribute('aria-expanded') === 'true'; i++) {
      (document.activeElement || trigger).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      await wait(120);
    }
  };
  // De qué es el trío: el rótulo que lo encabeza (sube por los ancestros del combo del día hasta encontrarlo).
  const trioKind = (combo) => {
    // Primero el título de la pantalla: la de expedición muestra la cédula, y su reverso dice «lugar de nacimiento».
    const top = norm(document.body.innerText.slice(0, 300));
    if (/expedici|expedid/.test(top)) return 'issued';
    if (/nacimiento/.test(top)) return 'birth';
    let p = combo.parentElement;
    for (; p && p !== document.documentElement; p = p.parentElement) {
      // Si el mismo bloque nombra las dos (la expedición muestra la cédula con su nacimiento), manda la que va primero:
      // el título de la pantalla.
      const t = norm(p.textContent);
      const birth = t.search(/nacimiento/), issued = t.search(/expedici|expedid/);
      if (birth < 0 && issued < 0) continue;
      return issued >= 0 && (birth < 0 || issued < birth) ? 'issued' : 'birth';
    }
    return null;
  };
  // Puede haber más de un trío en la pantalla (nacimiento y expedición): se llenan en orden, el k-ésimo día con el
  // k-ésimo mes y año, buscándolos de nuevo en cada paso porque Radix reemplaza los nodos.
  const nth = (part, k) => combos().filter((c) => partOf(c) === part)[k];
  const fillDateTrio = async (dates) => {
    const filled = [];
    const count = combos().filter((c) => partOf(c) === 'day').length;
    for (let k = 0; k < count; k++) {
      if (!nth('month', k) || !nth('year', k)) continue;
      const kind = trioKind(nth('day', k));
      const date = dates[kind];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) continue;
      let touched = false;
      for (const part of ['day', 'month', 'year']) {
        const trigger = nth(part, k);
        if (!trigger) continue;
        const want = wanted(part, date);
        if (want.some((w) => norm(w) === norm(trigger.textContent))) continue;
        if (trigger.disabled || trigger.getAttribute('aria-disabled') === 'true' || trigger.hasAttribute('data-disabled')) continue;
        trigger.click();
        await wait(250);
        const panel = document.getElementById(trigger.getAttribute('aria-controls') || '') || document;
        const option = [...panel.querySelectorAll('[role=option]:not([aria-disabled=true])')].find((o) => want.some((w) => norm(o.textContent) === norm(w)));
        if (!option) { await closePopover(trigger); continue; }
        option.scrollIntoView({ block: 'nearest' });
        option.click();
        await wait(250);
        await closePopover(trigger);
        touched = true;
      }
      if (touched) filled.push(kind);
    }
    return filled;
  };

  // La persona de Mimic tiene 35 años; si la de la caché es vieja y no trae fecha, se arma una.
  const birthOf = (p) => p.birthDate || `${new Date().getFullYear() - 35}-03-15`;

  /* LA CUOTA INICIAL: cuando una entidad la exige (CreditopX), el listado lo dice en su tarjeta («La cuota inicial mínima
   * es $ 600.001»). Se escribe ese mínimo en el campo «Cuota inicial», que es uno para todas las tarjetas: con varias
   * entidades que la piden, el mayor de los mínimos, así alcanza para cualquiera. Si el campo ya tiene al menos eso, no
   * se toca. Se escribe UNA vez por solicitud: si después la persona lo baja (para elegir una entidad sin cuota inicial,
   * como Bancolombia), se respeta. */
  const pesos = (t) => Number(String(t || '').replace(/[^\d]/g, '')) || 0;
  const downPaymentMin = () => Math.max(0, ...[...document.body.innerText.matchAll(/cuota inicial m[ií]nima es\s*\$\s*([\d.,]+)/gi)].map((m) => pesos(m[1])));
  const downPaymentField = () => find('', /cuota inicial/i);
  const downPaymentKey = () => location.pathname.replace(/\/lenders.*$/, '');
  let downPaymentWritten = '';
  const downPaymentPending = () => {
    if (downPaymentWritten === downPaymentKey()) return false;
    const min = downPaymentMin(), el = min && downPaymentField();
    return !!el && pesos(el.value) < min;
  };
  const fillDownPayment = () => {
    if (!downPaymentPending()) return false;
    setValue(downPaymentField(), String(downPaymentMin()));
    downPaymentWritten = downPaymentKey();
    return true;
  };

  /* LOS RADIOS SIN CONTESTAR (los de Radix son `button[role=radio]` y su etiqueta es un <label for> hermano). La
   * «Confirmación de cupo» de la entrada («¿El cliente tiene cupo disponible en Addi, Brilla…?») va en «No»: con «Sí» el
   * flujo salta las centrales y recorta el listado. Cualquier otro grupo sin contestar toma su primera opción. */
  const radioLabel = (r) => (document.querySelector(`label[for="${CSS.escape(r.id || '')}"]`)?.innerText || r.getAttribute('aria-label') || r.value || '').trim();
  const fillRadios = () => {
    const groups = new Map();
    for (const r of document.querySelectorAll('button[role=radio], input[type=radio]')) {
      if (!visible(r)) continue;
      const g = r.closest('[role=radiogroup]') || r.form || r.parentElement?.parentElement;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(r);
    }
    let n = 0;
    for (const [g, radios] of groups) {
      if (radios.some((r) => r.getAttribute('aria-checked') === 'true' || r.checked)) continue;
      // El contexto es lo que rodea al grupo (la pregunta queda FUERA del radiogroup), no el grupo mismo.
      const ctx = ((g?.closest('form') || g?.parentElement?.parentElement)?.innerText || '').toLowerCase();
      const quota = radios.some((r) => /^confirm-quota/.test(r.id)) || /cupo disponible|confirmaci[oó]n de cupo/.test(ctx);
      const pick = quota ? radios.find((r) => r.id === 'confirm-quota-no' || /^no$/i.test(radioLabel(r)) || r.value === 'no') : radios[0];
      if (pick) { pick.click(); n++; }
    }
    return n > 0;
  };

  /* EL PRODUCTO de la entrada en los comercios que venden un artículo (Motai, CeluRD): un buscador con su lista debajo.
   * Las opciones son botones que aparecen al enfocar el buscador; se elige la primera. Sin producto, «Iniciar
   * solicitud» queda apagado aunque el monto esté escrito. */
  const fillProduct = async () => {
    const input = [...document.querySelectorAll('input[placeholder]')].find((i) => visible(i) && /buscar tu producto/i.test(i.placeholder));
    if (!input || input.value.trim()) return false;
    const box = input.parentElement?.parentElement;
    const options = () => [...(box?.querySelectorAll('button') || [])].filter((b) => visible(b) && !input.parentElement.contains(b) && b.textContent.trim());
    if (!options().length) { input.focus(); input.click(); await wait(600); }
    const first = options()[0];
    if (!first) return false;
    first.click();
    return true;
  };

  // La casilla «soy el titular» de datos personales.
  const fillConfirm = () => {
    const c = document.querySelector('#confirmIdentity');
    if (!c || !visible(c) || c.getAttribute('aria-checked') === 'true' || c.checked) return false;
    c.click();
    return true;
  };

  const fillAll = async (p) => {
    const done = fillFields(p);
    if (await fillProduct()) done.push('product');
    const otp = await fillOtp(p);
    if (otp === 'filled') done.push('otp');
    done.push(...await fillDateTrio({ birth: birthOf(p), issued: p.issuedAt }));
    if (fillConfirm()) done.push('confirm');
    if (fillRadios()) done.push('radio');
    if (fillDownPayment()) done.push('downPayment');
    return { done, manualOtp: otp === 'manual' };
  };

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type === 'ping') { reply(true); return false; }
    // «Continuar» de la pantalla de instrucciones de la identidad: lleva a la página de ADO.
    if (msg?.type === 'continue') {
      const btn = [...document.querySelectorAll('button')].find((b) => visible(b) && !b.disabled && /^\s*continuar\s*$/i.test(b.textContent));
      btn?.click();
      reply(!!btn);
      return false;
    }
    if (msg?.type === 'lenders') { lastLenders = ''; reply(readLenders()); return false; }
    if (msg?.type === 'fill') {
      fillAll(msg.person || {}).then(reply).catch((e) => reply({ done: [], error: e.message }));
      return true;
    }
    return false;
  });

  /* AUTO: cada pantalla que termina de cargar se rellena sola, una vez. «Terminó de cargar» = su firma (ruta, título y
   * campos a la vista) no cambió en 700 ms. Si la persona borra un campo, no se vuelve a escribir en esa pantalla. */
  // La firma de la pantalla: la ruta y los campos a la vista (su rótulo). Cambia también cuando la ruta no (el monto y
  // el celular comparten `/solicitar`, y el wizard no usa h1).
  const screenSig = () => location.pathname + '|' + [...document.querySelectorAll('input:not([type=hidden]),select,[role=combobox],[role=checkbox]')]
    .filter(visible).map((f) => f.name || f.getAttribute('aria-label') || labelOf(f) || f.placeholder || f.getAttribute('role')).join(',');
  let lastSig = '', stableSince = 0, filledSig = '', busy = false, triedSig = '', tries = 0;
  const trioPending = () => combos().some((c) => { const t = norm(c.textContent); return partOf(c) && !/^\d/.test(t) && !MONTHS.includes(t); });
  // Al recargar la extensión este script queda desconectado («Extension context invalidated»): se apaga solo y deja
  // el lugar al nuevo.
  const timer = setInterval(async () => {
    if (!alive()) { clearInterval(timer); return; }
    const sig = screenSig();
    if (sig !== lastSig) { lastSig = sig; stableSince = Date.now(); return; }
    if (busy || Date.now() - stableSince < 700) return;
    // Una pantalla ya rellena se vuelve a mirar sólo si la cuota inicial quedó por debajo del mínimo que muestra.
    if (sig === filledSig && !downPaymentPending()) return;
    let got;
    try { got = await chrome.storage.local.get(['probeta.autoFill', 'probeta.active']); } catch { clearInterval(timer); return; }
    if (!got['probeta.autoFill'] || !got['probeta.active']) return;
    // En la tienda, hasta elegir la entidad los datos vienen del pedido y el front los pone solo.
    if (ProbetaEnv.storeOnboarding(ProbetaEnv.detect(location.href))) return;
    busy = true;
    try {
      const { done, manualOtp } = await fillAll(got['probeta.active']);
      // Una fecha que quedó vacía (la pantalla todavía no estaba lista para los combos) se reintenta, hasta 4 veces.
      const sigNow = screenSig();
      tries = sigNow === triedSig ? tries + 1 : 1;
      triedSig = sigNow;
      if (!trioPending() || tries >= 4) filledSig = sigNow;
      if (done.length || manualOtp) {
        const screen = location.pathname.split('/').filter(Boolean).pop();
        send({ type: 'autoFilled', screen, fields: done.length, manualOtp, url: location.href });
      }
    } finally { busy = false; }
  }, 300);

  /* LA FIRMA: «Firmar» no se habilita hasta que el documento del diálogo se leyó hasta el final (el front lo sabe por el
   * `scroll` de su contenedor). Con Auto, Probeta lo lleva al final y vuelve a hacerlo si el documento crece o pasa al
   * siguiente; apretar «Firmar» queda para la persona. Mismo gesto que el caminador del harness (`readToEnd`). */
  let readDocs = 0;
  const readTimer = setInterval(async () => {
    if (!alive()) { clearInterval(readTimer); return; }
    if (!/\/sign-documents/.test(location.pathname)) return;
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getClientRects().length);
    if (!dialogs.length) return;
    let got;
    try { got = await chrome.storage.local.get(['probeta.autoFill']); } catch { clearInterval(readTimer); return; }
    if (!got['probeta.autoFill']) return;
    let moved = 0;
    for (const d of dialogs) {
      for (const el of [d, ...d.querySelectorAll('*')]) {
        if (el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) {
          el.scrollTop = el.scrollHeight;
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
          moved += 1;
        }
      }
    }
    if (moved) {
      readDocs += 1;
      send({ type: 'autoFilled', screen: 'documento leído', fields: 0, url: location.href });
    }
  }, 800);

  /* LA PÁGINA DE ADO DE MIMIC (`/{espacio}/ado/validar-persona` o `/verificar-persona`): si el panel dejó un pedido de
   * aprobar o rechazar (`probeta.ado`, de hace menos de 10 minutos y del mismo ambiente), escribe la cédula si la pide
   * y toca el botón, una vez. La página dicta el resultado en Mimic y vuelve al wizard. */
  const adoPage = location.hostname === 'mimic.creditop.com' && /^\/([a-z]+)\/ado\/(validar|verificar)-persona/.exec(location.pathname);
  if (adoPage) {
    (async () => {
      const key = 'probeta.ado';
      const p = (await chrome.storage.local.get(key))[key];
      if (!p || p.env !== adoPage[1] || Date.now() - p.at > 10 * 60000) return;
      const form = document.querySelector('form');
      const doc = form?.elements.document;
      if (!form || !doc) return;
      if (!doc.readOnly && !doc.value) setValue(doc, p.document || '');
      if (!doc.value) return;
      const btn = form.querySelector(p.action === 'reject' ? 'button[data-scenario="face_not_match"]' : 'button.go');
      if (!btn) return;
      await chrome.storage.local.remove(key);
      form.requestSubmit(btn);
      send({ type: 'autoFilled', screen: p.action === 'reject' ? 'Identidad rechazada en ADO' : 'Identidad aprobada en ADO', fields: 0, url: location.href });
    })();
  }

  /* LA TIENDA DE MIMIC (`/{espacio}/ecommerce…`): al pagar, la persona de la compra queda como la del pedido
   * (`probeta.lastCheckout`, como la que lee el service worker de una URL de checkout), así Probeta la toma aunque la
   * compra vaya por enlace de pago (`?ref=`), que no trae el pedido en la URL. Se lee antes de que la tienda pase a otra
   * persona: en la fase de captura del clic. */
  const storePage = location.hostname === 'mimic.creditop.com' && /^\/([a-z]+)\/ecommerce(?:-v\d+)?\/([A-Za-z0-9]{4,64})/.exec(location.pathname);
  if (storePage) {
    document.addEventListener('click', (ev) => {
      if (!ev.target.closest?.('[data-pay]')) return;
      let b;
      try { b = JSON.parse(localStorage.getItem('mimic.store.buyer') || 'null'); } catch { b = null; }
      if (!b?.doc) return;
      const total = Number((document.getElementById('payLabel')?.textContent || '').replace(/\D/g, '')) || null;
      chrome.storage.local.set({ 'probeta.lastCheckout': {
        env: storePage[1], branch: storePage[2], at: Date.now(), total,
        billing: { document: b.doc, phone: b.phone, email: b.email, firstName: b.first, lastName: b.last, birthDate: b.birth, issuedAt: b.exp },
      } }).catch(() => {});
    }, true);
  }

  /* EL LISTADO DE ENTIDADES: cada tarjeta lleva el logo con el id de la entidad (`<img alt="64 logo">`). De la tarjeta
   * salen el nombre (su primera línea) y lo que muestra (Pre aprobado, Sin cupo disponible, Probabilidad alta…). Se le
   * manda al panel cada vez que cambia. */
  const STATUS = /^(pre ?aprobad[oa]|aprobad[oa]|sin cupo( disponible)?|probabilidad \w+|rechazad[oa]|no pudimos consultar.*|en validaci[oó]n|pendiente.*)$/i;
  const readLenders = () => {
    if (!/\/lenders\/?$/.test(location.pathname)) return [];
    const seen = new Map();
    for (const img of document.querySelectorAll('img[alt$=" logo"]')) {
      const id = (img.alt.match(/^(\d+) logo$/) || [])[1];
      if (!id || seen.has(id) || !visible(img)) continue;
      let card = img.parentElement, lines = [];
      for (let i = 0; card && i < 6; i++, card = card.parentElement) {
        lines = (card.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.some((l) => STATUS.test(l))) break;
      }
      const name = lines.find((l) => !STATUS.test(l) && !/^\d/.test(l) && !/%/.test(l));
      if (name) seen.set(id, { id, name, status: lines.find((l) => STATUS.test(l)) || '' });
    }
    return [...seen.values()];
  };
  let lastLenders = '';
  setInterval(() => {
    if (!alive()) return;
    const list = readLenders();
    const sig = JSON.stringify(list);
    if (sig === lastLenders) return;
    lastLenders = sig;
    send({ type: 'lenders', list, url: location.href });
  }, 700);

  /* «Continuar como el cliente»: en `…/<solicitud>/continue` el cliente seguiría desde el link del WhatsApp, que en las
   * pruebas no le llega a nadie. Un botón flotante lleva a `/self-service/<sucursal>/<solicitud>/confirmation`. */
  const clientLink = () => {
    const m = /^\/(?:merchant|self-service)\/([0-9a-f]{8})\/(\d{5,9})\/continue/.exec(location.pathname);
    return m ? `${location.origin}/self-service/${m[1]}/${m[2]}/confirmation` : null;
  };
  let jump = null;
  const syncJump = () => {
    const link = clientLink();
    if (!link) { jump?.remove(); jump = null; return; }
    if (jump?.dataset.link === link && jump.isConnected) return;
    jump?.remove();
    jump = document.createElement('div');
    jump.dataset.link = link;
    jump.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:16px;transform:translateX(-50%)';
    const root = jump.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      button { all: unset; cursor: pointer; padding: 10px 18px; border-radius: 12px; background: #4c39ff; color: #fff;
        box-shadow: 0 6px 20px rgba(0,0,0,.25); font: 600 14px/1.2 system-ui, -apple-system, sans-serif; white-space: nowrap }
    </style><button title="${link}">Continuar como el cliente →</button>`;
    root.querySelector('button').onclick = () => { location.href = link; };
    document.documentElement.appendChild(jump);
  };
  syncJump();
  setInterval(syncJump, 500);
})();
