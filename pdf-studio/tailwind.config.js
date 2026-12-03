export default {
    // El tema claro u oscuro es la clase `.dark` del <html> (como en las herramientas locales), no el del sistema.
    darkMode: 'class',
    content: [
        "./index.html",
        "./src/**/*.{vue,js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                bg: 'var(--bg)',
                surface: 'var(--surface)',
                surface2: 'var(--surface2)',
                surface3: 'var(--surface3)',
                border: 'var(--border)',
                border2: 'var(--border2)',
                accent: 'var(--brand)',
                'accent-foreground': 'var(--brand-foreground)',
                text: 'var(--text)',
                text2: 'var(--text2)',
                text3: 'var(--text3)',
                danger: 'var(--danger)',
            },
            fontFamily: {
                sans: ['var(--font-sans)'],
                mono: ['var(--font-mono)']
            },
            borderRadius: {
                DEFAULT: '8px',
                md: '8px',
                lg: '12px'
            }
        }
    },
    plugins: [],
}