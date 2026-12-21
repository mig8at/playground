/* LAS GRÁFICAS CON EL TEMA — el puente entre las librerías de `tools/ui/vendor` y el tema de Cockpit. Decisión de
 * Miguel (2026-12-21): las librerías viven en el repo (sin CDN) y cada HTML enlaza SÓLO las que usa; este archivo hace
 * que una gráfica se vea de la casa: toma los colores del tema (texto, líneas, fondo y la serie --chart-1…5) y la
 * vuelve a pintar cuando cambia el claro u oscuro o la paleta (que manda el tablero por document.js).
 *
 * Se enlaza DESPUÉS de la librería y de document.js:
 *
 *   <script src="http://localhost:8787/ui/vendor/echarts.min.js"></script>
 *   <script src="http://localhost:8787/ui/charts.js"></script>
 *
 *   charts.echarts(elemento, opciones)   una gráfica de ECharts con el tema; devuelve la instancia. Se redibuja sola al
 *                                        cambiar el tema y al cambiar el tamaño del elemento.
 *   charts.mermaid()                     dibuja cada <div class="mermaid"> (con Mermaid enlazado) con el tema. ⚠ Sin
 *                                        HTML adentro del diagrama: el navegador ya leyó un <br/> como etiqueta y el
 *                                        diagrama lo pierde; un rótulo de dos partes va con « · ».
 *   charts.map(elemento, opciones)       un mapa de Leaflet con las teselas de OpenStreetMap (piden internet).
 *   charts.onTheme(fn)                   para D3 u otra cosa dibujada a mano: llama a fn(colores) ahora y a cada cambio.
 *   charts.live()                        los DATOS VIVOS: pide lo que dieron las consultas de `<nombre>.data.json`
 *                                        (al lado del HTML) y redibuja cada gráfica cuando llegan; una función de
 *                                        opciones recibe (c, d), con d.<consulta> = sus filas. `data-live-stamp` dice
 *                                        cuándo se midió (con «Actualizar») y `data-live-value="consulta.columna"`
 *                                        pone una cifra. charts.onData(fn) para lo dibujado a mano.
 *   charts.colors()                      { text, muted, line, background, surface, primary, rest, series: [...] }.
 *
 * Los colores del tema están en oklch y las librerías no lo entienden: se pasan a rgb pintándolos en un canvas. */
(function () {
  var root = document.documentElement;
  var probe, canvas;
  var LIGHT_SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  var DARK_SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

  // Un token del tema (--primary) o un color CSS cualquiera, como rgb()/rgba() que entiende cualquier librería.
  function rgb(value) {
    if (!probe) {
      probe = document.createElement('span');
      probe.style.display = 'none';
      document.body.appendChild(probe);
      canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    }
    probe.style.color = '';
    probe.style.color = value.indexOf('--') === 0 ? 'var(' + value + ')' : value;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = '#000';
    canvas.fillStyle = getComputedStyle(probe).color;
    canvas.fillRect(0, 0, 1, 1);
    var d = canvas.getImageData(0, 0, 1, 1).data;
    return d[3] === 255 ? 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')' : 'rgba(' + d[0] + ',' + d[1] + ',' + d[2] + ',' + (d[3] / 255).toFixed(2) + ')';
  }

  function colors() {
    return {
      text: rgb('--foreground'),
      muted: rgb('--muted-foreground'),
      line: rgb('--border'),
      background: rgb('--background'),
      surface: rgb('--doc-surface'),
      card: rgb('--card'),
      primary: rgb('--primary'),
      onPrimary: rgb('--primary-foreground'),
      // Una sola serie (o la que importa) va en el acento, como las barras de document.css; las demás, en `rest`.
      rest: rgb('color-mix(in oklab, var(--muted-foreground) 45%, var(--background))'),
      // Varias series: los --chart-1…5 del tema no sirven (dos grises casi iguales, un naranja igual al acento y un
      // amarillo pálido), así que van ocho tonos en un orden VALIDADO para daltonismo, cada uno con su paso para el
      // oscuro (paleta de referencia de la guía de visualización; validada el 2026-12-21 también contra el fondo
      // oscuro de Cockpit, #121113). En claro, cuatro quedan debajo de 3:1 contra el blanco: una gráfica de varias
      // series lleva sus valores escritos, no sólo el color. El orden no se cambia ni se recicla: una novena serie
      // va a «Otros».
      series: root.classList.contains('dark') ? DARK_SERIES : LIGHT_SERIES,
      font: getComputedStyle(document.body).fontFamily,
      mono: getComputedStyle(root).getPropertyValue('--font-mono').trim() || 'monospace'
    };
  }

  // ── Avisar los cambios de tema: document.js cambia la clase `dark` y `data-palette` de <html>. ──
  var listeners = [];
  var pending;
  new MutationObserver(function () {
    clearTimeout(pending);
    pending = setTimeout(function () { var c = colors(); listeners.forEach(function (fn) { fn(c); }); }, 30);
  }).observe(root, { attributes: true, attributeFilter: ['class', 'data-palette'] });

  function onTheme(fn) {
    listeners.push(fn);
    fn(colors());
  }

  // ── ECharts ──
  function echartsTheme(c) {
    var axis = {
      axisLine: { lineStyle: { color: c.line } },
      axisTick: { lineStyle: { color: c.line } },
      axisLabel: { color: c.muted },
      splitLine: { lineStyle: { color: c.line } },
      nameTextStyle: { color: c.muted }
    };
    return {
      color: c.series,
      backgroundColor: 'transparent',
      textStyle: { color: c.text, fontFamily: c.font },
      title: { textStyle: { color: c.text, fontWeight: 600 }, subtextStyle: { color: c.muted } },
      legend: { textStyle: { color: c.muted } },
      tooltip: { backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.text } },
      // Un eje de categorías muestra TODOS sus nombres: ECharts saltea los que no entran, y una barra sin nombre no se lee.
      categoryAxis: Object.assign({}, axis, { axisLabel: { color: c.muted, interval: 0 } }),
      valueAxis: axis, timeAxis: axis, logAxis: axis,
      bar: { itemStyle: { borderRadius: 4 }, barMaxWidth: 28 },
      line: { symbolSize: 6, lineStyle: { width: 2 } },
      pie: { itemStyle: { borderColor: c.background, borderWidth: 2 } },
      funnel: { itemStyle: { borderColor: c.background, borderWidth: 2 }, label: { color: c.onPrimary } },
      gauge: { axisLine: { lineStyle: { color: [[1, c.line]] } }, title: { color: c.muted }, detail: { color: c.text } },
      visualMap: { textStyle: { color: c.muted } },
      dataZoom: { textStyle: { color: c.muted }, borderColor: c.line }
    };
  }

  function makeChart(el, option) {
    if (!window.echarts) throw new Error('charts.echarts: falta enlazar /ui/vendor/echarts.min.js antes de charts.js');
    var chart, current;
    // Las opciones pueden ser una función de los colores y de los datos vivos: function (c, d) { … }.
    function build() { return typeof option === 'function' ? option(current, liveRows()) : option; }
    function draw(c) {
      current = c;
      if (chart) chart.dispose();
      window.echarts.registerTheme('cockpit', echartsTheme(c));
      chart = window.echarts.init(el, 'cockpit', { renderer: 'svg' });
      chart.setOption(build());
      handle.instance = chart;
    }
    var handle = {
      instance: null,
      // Cambiar los datos sin perder el tema: se guarda para el próximo redibujo.
      update: function (next) { option = next; if (chart) chart.setOption(build(), true); }
    };
    onTheme(draw);
    redraws.push(function () { if (chart) chart.setOption(build(), true); });
    if (window.ResizeObserver) new ResizeObserver(function () { if (chart) chart.resize(); }).observe(el);
    return handle;
  }

  // ── Los datos vivos (Miguel, 2026-12-21; tablero/server/internal/livedata) ──
  // Las consultas del HTML están al lado, en `<nombre>.data.json`; lo que dieron lo guarda el tablero. Adentro del
  // tablero el HTML corre aislado (origen `null`) y la API no le contesta: se los pide al tablero por mensaje, y el
  // tablero le pasa los del archivo que tiene abierto. Abierto directo en :8787, los pide a su mismo origen.
  var live = null;          // { queries, stale, refreshing } más { loading, error }
  var redraws = [];         // cada gráfica de ECharts, para redibujar cuando llegan los datos
  var dataListeners = [];   // charts.onData
  var pending = {};
  var seq = 0;

  // Las filas de cada consulta por su nombre; una que todavía no llegó es una lista vacía, para que el dibujo no
  // tenga que preguntar.
  function liveRows() {
    var map = {};
    if (live && live.queries) for (var name in live.queries) map[name] = live.queries[name].rows || [];
    return window.Proxy ? new Proxy(map, { get: function (t, k) { return t[k] || []; } }) : map;
  }

  function artifactFromPath() {
    var m = /^\/artifacts\/([a-z0-9][a-z0-9-]*)\/([^/]+\.html)$/.exec(location.pathname);
    return m && { task: m[1], file: decodeURIComponent(m[2]) };
  }

  function request(mode) {
    return new Promise(function (resolve) {
      if (window.parent !== window) {
        var id = ++seq;
        pending[id] = resolve;
        window.parent.postMessage({ cockpit: true, type: 'live-data-request', id: id, mode: mode || '' }, '*');
        // Una consulta de producción tarda segundos; si el que me muestra no es el tablero, nadie contesta.
        setTimeout(function () {
          if (pending[id]) { delete pending[id]; resolve({ error: 'nadie contestó: los datos vivos se ven desde el tablero (el escritorio o la pestaña Artifacts)' }); }
        }, 120000);
        return;
      }
      var a = artifactFromPath();
      if (!a) return resolve({ error: 'este HTML no está abierto desde el tablero (/artifacts/<tarea>/<archivo>)' });
      var query = '?task=' + encodeURIComponent(a.task) + '&file=' + encodeURIComponent(a.file) + (mode ? '&' + mode + '=1' : '');
      fetch('/api/live-data' + query).then(function (res) {
        return res.json().then(function (body) {
          resolve(res.ok ? { snapshot: body } : { error: body.error || 'el server contestó ' + res.status });
        });
      }).catch(function () { resolve({ error: 'no se pudo hablar con el server del tablero (:8787)' }); });
    });
  }
  addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.cockpit !== true || d.type !== 'live-data' || e.source !== window.parent || !pending[d.id]) return;
    var resolve = pending[d.id];
    delete pending[d.id];
    resolve(d);
  });

  function load(mode) {
    live = Object.assign({}, live, { loading: true, error: '' });
    paint();
    request(mode).then(function (reply) {
      live = reply.error ? Object.assign({}, live, { loading: false, refreshing: false, error: reply.error })
        : Object.assign({}, reply.snapshot, { loading: false, error: '' });
      paint();
      // Lo guardado venció: llegó lo de antes y el tablero lo está poniendo al día. Se espera esa misma corrida.
      if (!reply.error && reply.snapshot.refreshing) load('wait');
    });
  }

  function ago(iso) {
    var min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!(min >= 0)) return '';
    if (min < 1) return 'recién';
    if (min < 60) return 'hace ' + min + ' min';
    if (min < 48 * 60) return 'hace ' + Math.round(min / 60) + ' h';
    return 'hace ' + Math.round(min / 1440) + ' días';
  }
  function fmt(v) {
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    return isFinite(n) && String(v).trim() !== '' ? n.toLocaleString('es-CO') : String(v);
  }

  // Lo que se ve sin dibujar: la marca de cuándo se midió (`data-live-stamp`) y las cifras sueltas
  // (`data-live-value="consulta.columna"`, de la primera fila).
  function paint() {
    var queries = (live && live.queries) || {};
    var names = Object.keys(queries);
    var oldest = '', targets = {}, errors = [];
    names.forEach(function (n) {
      var r = queries[n];
      if (r.measuredAt && (!oldest || r.measuredAt < oldest)) oldest = r.measuredAt;
      if (r.target) targets[r.target] = true;
      if (r.error) errors.push(n + ': ' + r.error);
    });
    if (live && live.error) errors.unshift(live.error);
    [].forEach.call(document.querySelectorAll('[data-live-stamp]'), function (el) {
      el.classList.add('doc-live');
      el.classList.toggle('is-error', errors.length > 0);
      var busy = live && (live.loading || live.refreshing);
      var text = !oldest ? (busy ? 'Midiendo…' : 'Sin medir todavía')
        : 'Medido ' + ago(oldest) + ' en ' + Object.keys(targets).join(' y ') + (busy ? ' · actualizando…' : '');
      el.textContent = '';
      var span = document.createElement('span');
      span.textContent = text;
      if (oldest) span.title = 'La consulta más vieja se midió el ' + new Date(oldest).toLocaleString('es-CO');
      el.appendChild(span);
      if (!busy) {
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Actualizar';
        button.addEventListener('click', function () { load('refresh'); });
        el.appendChild(button);
      }
      errors.forEach(function (msg) {
        var p = document.createElement('span');
        p.className = 'doc-live-error';
        p.textContent = '⚠ ' + msg;
        el.appendChild(p);
      });
    });
    [].forEach.call(document.querySelectorAll('[data-live-value]'), function (el) {
      var parts = el.getAttribute('data-live-value').split('.');
      var row = (queries[parts[0]] && queries[parts[0]].rows || [])[0];
      el.textContent = row ? fmt(row[parts[1]]) : '—';
    });
    redraws.forEach(function (fn) { fn(); });
    var rows = liveRows();
    dataListeners.forEach(function (fn) { fn(rows, live); });
  }
  setInterval(function () { if (live && !live.loading) paint(); }, 60000); // «hace N min» sigue corriendo

  // charts.live() arranca los datos vivos (una vez); charts.onData(fn) llama a fn(filas, estado) cada vez que llegan.
  var started = false;
  function startLive() {
    if (started) return;
    started = true;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { load(''); });
    else load('');
  }
  function onData(fn) {
    dataListeners.push(fn);
    if (live) fn(liveRows(), live);
    startLive();
  }

  // ── Mermaid ──
  var diagrams = [];
  function drawMermaid() {
    if (!window.mermaid) throw new Error('charts.mermaid: falta enlazar /ui/vendor/mermaid.min.js antes de charts.js');
    if (!diagrams.length) {
      diagrams = [].slice.call(document.querySelectorAll('pre.mermaid, div.mermaid')).map(function (el) {
        return { el: el, source: el.textContent };
      });
    }
    onTheme(function (c) {
      var dark = root.classList.contains('dark');
      window.mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        fontFamily: c.font,
        themeVariables: {
          // La letra del lugar donde está el diagrama: en una lámina crece con ella.
          fontSize: getComputedStyle(diagrams[0] ? diagrams[0].el : document.body).fontSize,
          darkMode: dark,
          background: c.background,
          fontFamily: c.font,
          primaryColor: c.surface,
          primaryTextColor: c.text,
          primaryBorderColor: c.line,
          secondaryColor: c.card,
          tertiaryColor: c.background,
          lineColor: c.muted,
          textColor: c.text,
          mainBkg: c.surface,
          nodeBorder: c.line,
          clusterBkg: c.card,
          clusterBorder: c.line,
          titleColor: c.text,
          edgeLabelBackground: c.background,
          actorBkg: c.surface,
          actorBorder: c.line,
          actorTextColor: c.text,
          actorLineColor: c.line,
          signalColor: c.text,
          signalTextColor: c.text,
          labelBoxBkgColor: c.surface,
          labelBoxBorderColor: c.line,
          labelTextColor: c.text,
          loopTextColor: c.muted,
          noteBkgColor: c.card,
          noteBorderColor: c.primary,
          noteTextColor: c.text,
          activationBkgColor: c.card,
          activationBorderColor: c.primary,
          sequenceNumberColor: c.onPrimary
        }
      });
      diagrams.forEach(function (d) {
        d.el.removeAttribute('data-processed');
        d.el.textContent = d.source;
      });
      window.mermaid.run({ nodes: diagrams.map(function (d) { return d.el; }) });
    });
  }

  // ── Leaflet ── un mapa con las teselas de OpenStreetMap (lo ÚNICO de estas librerías que pide internet: el fondo del
  // mapa) y su atribución, que la licencia exige. Devuelve el mapa de Leaflet; los puntos se agregan con L.
  function makeMap(el, options) {
    if (!window.L) throw new Error('charts.map: falta enlazar /ui/vendor/leaflet/leaflet.js (y su .css) antes de charts.js');
    var map = window.L.map(el, Object.assign({ scrollWheelZoom: false, attributionControl: true }, options || {}));
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '&copy; colaboradores de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(el);
    return map;
  }

  window.charts = { colors: colors, onTheme: onTheme, echarts: makeChart, mermaid: drawMermaid, map: makeMap, rgb: rgb,
    live: startLive, onData: onData, format: fmt };
})();
