// Las manijas para redimensionar una región, como en la base de las herramientas de Miguel (`tools/ui/workbench.js` de
// my-tools: `regionSize`, `reopenSize`, `bindResize`, `vResize`). Es una copia en TypeScript, porque cada proyecto
// lleva la suya; si allá cambia la regla, se trae acá.
//
// La regla: el borde sigue al puntero y la región mide lo que marca; por debajo del mínimo mide 0 (se pliega), y
// cruzar el mínimo de vuelta en el mismo gesto la reabre. Con teclado: flechas (16, con Mayúsculas 48), Inicio
// pliega, Fin al máximo, Enter pliega o reabre en su última medida.
import type { Directive } from 'vue'

export function regionSize(value: number, min: number, max = Infinity): number {
    if (!(value >= min) || max < min) return 0
    return Math.round(Math.min(value, max))
}

// La medida con la que vuelve una región plegada: la última que tuvo abierta, nunca menos que el mínimo.
export function reopenSize(last: number | null, min: number, max = Infinity, fallback = min): number {
    const want = last != null && last >= min ? last : Math.max(min, fallback)
    return regionSize(Math.min(want, max), min, max)
}

export interface ResizeOptions {
    axis: 'x' | 'y'
    // -1 cuando la región está del otro lado de la manija (una consola abajo crece al subir el puntero).
    sign?: 1 | -1
    label: string
    min: number | (() => number)
    max: number | (() => number)
    get: () => number
    set: (v: number) => void
    commit?: (v: number) => void
    reopen?: () => number | null
    defaultValue?: number
}

export function bindResize(handle: HTMLElement, options: ResizeOptions) {
    let o = options
    let stop = () => {}
    let last: number | null = null
    const num = (v: number | (() => number)) => Number(typeof v === 'function' ? v() : v)
    const bounds = () => ({ min: num(o.min), max: Math.max(0, num(o.max)) })
    const syncValues = () => {
        const val = Math.round(o.get())
        if (val > 0) last = val
        handle.setAttribute('aria-valuenow', String(val))
        handle.setAttribute('aria-valuetext', val ? `${val} píxeles` : 'Oculto')
    }
    const sync = () => {
        const { max } = bounds()
        handle.setAttribute('role', 'separator')
        handle.setAttribute('tabindex', '0')
        handle.setAttribute('aria-orientation', o.axis === 'y' ? 'horizontal' : 'vertical')
        handle.setAttribute('aria-label', o.label)
        handle.setAttribute('aria-valuemin', '0')
        handle.setAttribute('aria-valuemax', String(Math.round(max)))
        handle.title = `${o.label} · arrastrá para ajustar o usá las flechas; Enter lo cierra o lo abre`
        syncValues()
    }
    const set = (value: number) => {
        const { min, max } = bounds()
        const next = regionSize(value, min, max)
        if (next > 0) last = next
        o.set(next)
        syncValues()
    }
    const reopen = () => {
        const { min, max } = bounds()
        return reopenSize(o.reopen ? o.reopen() : last, min, max, o.defaultValue ?? min)
    }
    const finish = () => o.commit?.(o.get())
    const toggle = () => { set(o.get() ? 0 : reopen()); finish() }
    const keydown = (e: KeyboardEvent) => {
        const dec = o.axis === 'y' ? 'ArrowUp' : 'ArrowLeft'
        const inc = o.axis === 'y' ? 'ArrowDown' : 'ArrowRight'
        if (![dec, inc, 'Home', 'End', 'Enter'].includes(e.key)) return
        e.preventDefault()
        if (e.key === 'Enter') { toggle(); return }
        if (e.key === 'Home') set(0)
        else if (e.key === 'End') set(bounds().max)
        else {
            const step = (e.key === inc ? 1 : -1) * (o.sign ?? 1) * (e.shiftKey ? 48 : 16)
            const current = o.get()
            if (!current && step > 0) set(reopen())
            else set(current + step)
        }
        finish()
    }
    const pointerdown = (e: PointerEvent) => {
        if (e.button !== 0) return
        e.preventDefault()
        stop()
        handle.focus({ preventScroll: true })
        handle.setPointerCapture(e.pointerId)
        const start = o.axis === 'y' ? e.clientY : e.clientX
        const initial = o.get()
        let raf = 0
        let pending: number | null = null
        const move = (ev: PointerEvent) => {
            if (ev.pointerId !== e.pointerId) return
            pending = initial + ((o.axis === 'y' ? ev.clientY : ev.clientX) - start) * (o.sign ?? 1)
            if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending !== null) set(pending) })
        }
        const end = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) stop() }
        handle.classList.add('on')
        document.body.classList.add('resizing')
        document.body.style.cursor = o.axis === 'y' ? 'row-resize' : 'col-resize'
        stop = () => {
            if (raf) { cancelAnimationFrame(raf); raf = 0 }
            if (pending !== null) { set(pending); pending = null }
            handle.removeEventListener('pointermove', move)
            handle.removeEventListener('pointerup', end)
            handle.removeEventListener('pointercancel', end)
            handle.removeEventListener('lostpointercapture', end as EventListener)
            if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId)
            handle.classList.remove('on')
            document.body.classList.remove('resizing')
            document.body.style.removeProperty('cursor')
            finish()
            stop = () => {}
        }
        handle.addEventListener('pointermove', move)
        handle.addEventListener('pointerup', end)
        handle.addEventListener('pointercancel', end)
        handle.addEventListener('lostpointercapture', end as EventListener)
    }
    handle.addEventListener('keydown', keydown)
    handle.addEventListener('pointerdown', pointerdown)
    sync()
    return {
        update(next: ResizeOptions) { o = next; sync() },
        sync,
        toggle,
        destroy() {
            stop()
            handle.removeEventListener('keydown', keydown)
            handle.removeEventListener('pointerdown', pointerdown)
        },
    }
}

const bindings = new WeakMap<HTMLElement, ReturnType<typeof bindResize>>()
export const vResize: Directive<HTMLElement, ResizeOptions> = {
    mounted(el, { value }) { bindings.set(el, bindResize(el, value)) },
    updated(el, { value }) { bindings.get(el)?.update(value) },
    beforeUnmount(el) { bindings.get(el)?.destroy(); bindings.delete(el) },
}

// Una medida guardada en este navegador (una comodidad: si no hay almacenamiento, vuelve la de siempre).
export const readSize = (key: string, fallback: number) => {
    try {
        const v = Number(localStorage.getItem(key))
        return localStorage.getItem(key) !== null && Number.isFinite(v) ? v : fallback
    } catch { return fallback }
}
export const saveSize = (key: string, value: number) => {
    try { localStorage.setItem(key, String(Math.round(value))) } catch { /* sin almacenamiento: dura hasta cerrar */ }
}
