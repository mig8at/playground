/*
 * El tema claro u oscuro, antes de pintar (va en el <head>: Chrome no deja scripts en línea en una extensión).
 * Lo elegido con el botón de sol y luna se guarda en `probeta.theme`; sin elegir, sigue al sistema.
 */
(function () {
  const KEY = 'probeta.theme';
  const stored = () => { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : null; };
  const media = matchMedia('(prefers-color-scheme: dark)');
  const apply = (t) => document.documentElement.classList.toggle('dark', t === 'dark');
  apply(stored() || (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', () => { if (!stored()) apply(media.matches ? 'dark' : 'light'); });

  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  // El botón muestra el tema al que se pasa: la luna en claro, el sol en oscuro.
  window.ProbetaTheme = {
    button() {
      const dark = document.documentElement.classList.contains('dark');
      return `<button class="theme-btn" data-act="theme" title="${dark ? 'Pasar a tema claro' : 'Pasar a tema oscuro'}" aria-label="${dark ? 'Tema claro' : 'Tema oscuro'}">${dark ? SUN : MOON}</button>`;
    },
    toggle() {
      const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
      localStorage.setItem(KEY, next);
      apply(next);
    },
  };
})();
