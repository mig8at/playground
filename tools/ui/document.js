/* EL TEMA DE UN DOCUMENTO — un HTML de my-tools (ver document.css) se pinta claro u oscuro, y con la paleta, como
 * Cockpit. Fuera de todo, sigue al sistema; dentro del tablero (un iframe), el tablero le manda lo que eligió
 * Miguel con el mismo mensaje que Cockpit le manda a cada herramienta: { cockpit: true, type: 'theme' | 'palette' }.
 * También se puede pedir por la URL: ?theme=dark&palette=nord. Sin módulos, para que ande también abierto a mano. */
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
  // Avisa que está listo, por si el tablero ya mandó el tema antes de que el documento escuchara.
  try { if (window.parent !== window) window.parent.postMessage({ cockpit: true, type: 'document-ready' }, '*'); } catch (e) { /* sin padre */ }
})();
