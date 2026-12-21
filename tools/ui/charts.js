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
    var chart;
    function draw(c) {
      if (chart) chart.dispose();
      window.echarts.registerTheme('cockpit', echartsTheme(c));
      chart = window.echarts.init(el, 'cockpit', { renderer: 'svg' });
      chart.setOption(typeof option === 'function' ? option(c) : option);
      handle.instance = chart;
    }
    var handle = {
      instance: null,
      // Cambiar los datos sin perder el tema: se guarda para el próximo redibujo.
      update: function (next) { option = next; chart.setOption(typeof next === 'function' ? next(colors()) : next, true); }
    };
    onTheme(draw);
    if (window.ResizeObserver) new ResizeObserver(function () { if (chart) chart.resize(); }).observe(el);
    return handle;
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

  window.charts = { colors: colors, onTheme: onTheme, echarts: makeChart, mermaid: drawMermaid, map: makeMap, rgb: rgb };
})();
