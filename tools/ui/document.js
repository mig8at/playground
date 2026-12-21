/* EL TEMA DE UN DOCUMENTO — un HTML de my-tools (ver document.css) se pinta claro u oscuro, y con la paleta, como
 * Cockpit. Fuera de todo, sigue al sistema; dentro del tablero (un iframe), el tablero le manda lo que eligió
 * Miguel con el mismo mensaje que Cockpit le manda a cada herramienta: { cockpit: true, type: 'theme' | 'palette' }.
 * También se puede pedir por la URL: ?theme=dark&palette=nord. Sin módulos, para que ande también abierto a mano.
 * Además mueve los formatos que lo necesitan (formats.css): las láminas de una presentación y el banco de pruebas. */
(function () {
  var root = document.documentElement;
  var PALETTE = /^(vintage|catppuccin|nord|monokaipro|ristretto)$/;
  function theme(value) {
    if (value !== 'light' && value !== 'dark') return;
    root.classList.toggle('dark', value === 'dark');
    root.style.colorScheme = value;
  }
  function palette(value) {
    if (value && PALETTE.test(value)) root.setAttribute('data-palette', value);
    else root.removeAttribute('data-palette');
  }
  var query = new URLSearchParams(location.search);
  var system = matchMedia('(prefers-color-scheme: dark)');
  theme(query.get('theme') || (system.matches ? 'dark' : 'light'));
  if (query.get('palette')) palette(query.get('palette'));
  var told = false;
  system.addEventListener('change', function () { if (!told && !query.get('theme')) theme(system.matches ? 'dark' : 'light'); });
  addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window.parent || !d || d.cockpit !== true) return;
    if (d.type === 'theme') { told = true; theme(d.theme); }
    if (d.type === 'palette') palette(d.palette);
  });
  // LA PRESENTACIÓN (formats.css, data-format="deck"): una lámina por pantalla. Se pasa con las flechas, la barra
  // espaciadora, RePág/AvPág, Inicio y Fin; abajo a la derecha, anterior · «3 / 12» · siguiente, y la línea del avance.
  // El tablero también puede pasarla: { cockpit: true, type: 'deck', action: 'next' | 'prev' }.
  function deck() {
    var box = document.querySelector('.deck');
    var slides = box ? [].slice.call(box.querySelectorAll(':scope > .slide')) : [];
    if (!slides.length) return;
    var current = 0;
    var nav = document.createElement('nav');
    nav.className = 'deck-nav';
    nav.setAttribute('aria-label', 'Láminas');
    nav.innerHTML = '<button type="button" aria-label="Lámina anterior">‹</button><span></span><button type="button" aria-label="Lámina siguiente">›</button>';
    var bar = document.createElement('div');
    bar.className = 'deck-progress';
    document.body.appendChild(nav);
    document.body.appendChild(bar);
    var count = nav.querySelector('span');
    function show(i) {
      current = i;
      count.textContent = (i + 1) + ' / ' + slides.length;
      root.style.setProperty('--deck-progress', slides.length > 1 ? i / (slides.length - 1) : 1);
    }
    function go(i) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      slides[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
      show(i);
    }
    nav.querySelectorAll('button')[0].addEventListener('click', function () { go(current - 1); });
    nav.querySelectorAll('button')[1].addEventListener('click', function () { go(current + 1); });
    // La lámina que se ve es la que ocupa más de la mitad: así el contador sigue también a la rueda del mouse.
    var watch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) show(slides.indexOf(e.target)); });
    }, { root: box, threshold: 0.55 });
    slides.forEach(function (s) { watch.observe(s); });
    addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
      var step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (e.key === ' ') step = e.shiftKey ? -1 : 1;
      if (e.key === 'Home') { e.preventDefault(); return go(0); }
      if (e.key === 'End') { e.preventDefault(); return go(slides.length - 1); }
      if (step) { e.preventDefault(); go(current + step); }
    });
    addEventListener('message', function (e) {
      var d = e.data;
      if (e.source !== window.parent || !d || d.cockpit !== true || d.type !== 'deck') return;
      if (d.action === 'next') go(current + 1);
      if (d.action === 'prev') go(current - 1);
    });
    show(0);
  }

  // EL BANCO DE PRUEBAS (data-format="playground"): una fila de opciones excluyentes (.bench-segments) marca la elegida
  // con aria-pressed, y `bench.log(texto, 'ok' | 'error')` agrega una línea con la hora a la consola (.bench-log).
  function bench() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.bench-segments button');
      if (!b) return;
      [].forEach.call(b.parentNode.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
    window.bench = {
      log: function (text, kind) {
        var box = document.querySelector('.bench-log');
        if (!box) return;
        var line = document.createElement('div');
        if (kind) line.className = 'is-' + kind;
        var time = document.createElement('time');
        time.textContent = new Date().toTimeString().slice(0, 8);
        line.appendChild(time);
        line.appendChild(document.createTextNode(String(text)));
        box.appendChild(line);
        box.scrollTop = box.scrollHeight;
      }
    };
  }

  function formats() {
    var format = root.getAttribute('data-format');
    if (format === 'deck') deck();
    if (format === 'playground') bench();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', formats);
  else formats();

  // Avisa que está listo, por si el tablero ya mandó el tema antes de que el documento escuchara.
  try { if (window.parent !== window) window.parent.postMessage({ cockpit: true, type: 'document-ready' }, '*'); } catch (e) { /* sin padre */ }
})();
