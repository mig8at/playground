// Lo que corre ADENTRO de la página de una sesión para notar lo que hace la PERSONA: sus clics y lo que escribe o
// elige, desde el editor de Jarvis o directo en la pestaña de Chrome. Lo manda por la consola con la marca
// MARK (manual.go lo lee y no lo anota como consola). Lo que hace Claude también dispara estos eventos: el servidor
// lo descarta porque en ese momento está actuando (`acting`).
// ⚠ El valor de una contraseña, una tarjeta o un código de un solo uso NUNCA sale de acá: va marcado como secreto.
(() => {
  if (window.__jarvisManual) return
  window.__jarvisManual = true
  const MARK = '⁣jarvis-manual '
  const CONTROL = 'input:not([type=hidden]), select, textarea, button, a[href], [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=option], [role=switch], [role=combobox], [role=textbox], [contenteditable=""], [contenteditable=true]'
  const clean = (s, n = 100) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n)
  let seq = 0

  const roleOf = (el) => {
    const explicit = (el.getAttribute('role') || '').split(/\s+/)[0]
    if (explicit) return explicit
    const t = el.tagName
    const type = (el.getAttribute('type') || 'text').toLowerCase()
    if (t === 'BUTTON' || (t === 'INPUT' && ['submit', 'button', 'reset', 'image'].includes(type))) return 'button'
    if (t === 'A') return el.hasAttribute('href') ? 'link' : ''
    if (t === 'SELECT') return el.multiple || el.size > 1 ? 'listbox' : 'combobox'
    if (t === 'TEXTAREA') return 'textbox'
    if (t === 'INPUT') {
      if (type === 'checkbox') return 'checkbox'
      if (type === 'radio') return 'radio'
      if (type === 'number') return 'spinbutton'
      if (type === 'search') return el.getAttribute('list') ? 'combobox' : 'searchbox'
      if (['text', 'email', 'tel', 'url'].includes(type)) return el.getAttribute('list') ? 'combobox' : 'textbox'
    }
    return ''
  }
  const labelOf = (el) => (el.labels && el.labels[0] ? clean(el.labels[0].innerText || el.labels[0].textContent) : '')
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')
    if (by) {
      const txt = clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '))
      if (txt) return txt
    }
    if (el.getAttribute('aria-label')) return clean(el.getAttribute('aria-label'))
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      const type = (el.getAttribute('type') || '').toLowerCase()
      if (['submit', 'button', 'reset'].includes(type)) return clean(el.value)
      return labelOf(el) || clean(el.getAttribute('title') || el.getAttribute('placeholder') || '')
    }
    const txt = clean(el.innerText || el.textContent)
    if (txt) return txt
    return clean(el.querySelector('img[alt]')?.alt || el.getAttribute('title') || '')
  }
  const cssPath = (el) => {
    const parts = []
    for (let e = el; e && e.nodeType === 1 && e !== document.body && parts.length < 6; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w:.-]*$/.test(e.id)) { parts.unshift('#' + CSS.escape(e.id)); break }
      const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e.tagName) : []
      parts.unshift(e.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''))
    }
    return parts.join(' > ')
  }
  // Un campo es secreto por su tipo o por lo que el navegador autocompleta en él: no se manda su valor.
  const isSecret = (el) => {
    const type = (el.getAttribute('type') || '').toLowerCase()
    const auto = (el.getAttribute('autocomplete') || '').toLowerCase()
    return type === 'password' || /cc-|one-time-code|password/.test(auto)
  }
  const textLike = (el) => {
    const type = (el.getAttribute('type') || 'text').toLowerCase()
    return el.tagName === 'TEXTAREA' || el.isContentEditable ||
      (el.tagName === 'INPUT' && !['submit', 'button', 'reset', 'image', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type))
  }

  const send = (kind, el, extra) => {
    const id = ++seq
    // La marca deja al servidor comprobar, si la página no cambió, que el localizador encuentra ESTE elemento.
    try { el.setAttribute('data-jarvis-manual', String(id)) } catch {}
    const r = el.getBoundingClientRect()
    const testid = el.getAttribute('data-testid') || ''
    const info = {
      seq: id, kind, tag: el.tagName.toLowerCase(), type: (el.getAttribute('type') || '').toLowerCase(),
      role: roleOf(el), name: nameOf(el), label: labelOf(el), placeholder: el.getAttribute('placeholder') || '',
      testid, text: /^(BUTTON|A)$/.test(el.tagName) || ['button', 'link', 'tab', 'menuitem', 'option'].includes(roleOf(el)) ? clean(el.innerText, 80) : '',
      id: el.id || '', nameAttr: el.getAttribute('name') || '', path: cssPath(el), frame: window !== window.top,
      box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      view: { w: innerWidth, h: innerHeight },
      ...extra,
    }
    console.debug(MARK + JSON.stringify(info))
  }

  // El clic: en un control, o en algo que se ve clicable (una tarjeta con cursor de mano).
  document.addEventListener('click', (e) => {
    const t = e.composedPath()[0]
    if (!(t instanceof Element)) return
    // El clic en la etiqueta de un casillero: el navegador manda después otro al casillero, y ése es el paso.
    const lbl = t.closest('label')
    if (lbl && lbl.control && !lbl.control.contains(t)) return
    let el = t.closest(CONTROL)
    if (!el && getComputedStyle(t).cursor === 'pointer') el = t
    if (!el) return
    if (textLike(el) || el.tagName === 'SELECT') return // lo que se escribe o se elige va al soltar el campo (change)
    const type = (el.getAttribute('type') || '').toLowerCase()
    const role = roleOf(el)
    if (type === 'checkbox' || type === 'radio' || role === 'checkbox' || role === 'radio' || role === 'switch') {
      const on = 'checked' in el ? el.checked : el.getAttribute('aria-checked') !== 'true' // el rol ARIA cambia después
      send(on || type === 'radio' || role === 'radio' ? 'check' : 'uncheck', el)
      return
    }
    send('click', el)
  }, true)

  // Lo que se escribe o se elige, una vez, cuando el campo se suelta.
  document.addEventListener('change', (e) => {
    const el = e.composedPath()[0]
    if (!(el instanceof Element)) return
    if (el.tagName === 'SELECT') {
      const opt = el.selectedOptions && el.selectedOptions[0]
      send('select', el, { value: el.value, option: clean(opt?.textContent, 60) })
      return
    }
    if (!textLike(el)) return
    if (isSecret(el)) { send('fill', el, { secret: true }); return }
    send('fill', el, { value: String(el.isContentEditable ? el.innerText : el.value).slice(0, 500) })
  }, true)
})()
