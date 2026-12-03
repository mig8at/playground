// Claro u oscuro, como en las herramientas locales (copia de la parte de tema de tools/ui/workbench.js en my-tools).
export type Theme = 'light' | 'dark'
export const THEME_KEY = 'ui.theme'

const stored = (): Theme | null => {
    try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : null } catch { return null }
}
const system = (): Theme => {
    try { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } catch { return 'dark' }
}
export const currentTheme = (): Theme => document.documentElement.classList.contains('dark') ? 'dark' : 'light'

// Aplica y avisa con `ui-theme`: lo necesita lo que pinta por su cuenta (la cuadrícula de una captura, por ejemplo).
export function applyTheme(theme: Theme) {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.style.colorScheme = theme
    try { dispatchEvent(new CustomEvent('ui-theme', { detail: { theme } })) } catch { /* sin eventos */ }
}

// Elegir es explícito: se guarda, y desde ahí el sistema ya no manda.
export function setTheme(theme: Theme) {
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* preferencia opcional */ }
    applyTheme(theme)
}

// Mientras nadie elija, sigue al sistema si cambia (el modo nocturno de la Mac). Devuelve cómo dejar de seguirlo.
export function followSystem() {
    applyTheme(stored() || system())
    try {
        const media = matchMedia('(prefers-color-scheme: dark)')
        const follow = () => { if (!stored()) applyTheme(system()) }
        media.addEventListener('change', follow)
        return () => media.removeEventListener('change', follow)
    } catch { return () => {} }
}
