// La plantilla: la referencia de la entidad tal cual, con los marcadores tapados.
//
// Se parte del PDF original para que el diseño quede idéntico (logo, fuentes, márgenes). Cada `[Marcador]` se tapa con
// un rectángulo blanco del ancho del marcador. Una raya de «_» (un blanco)
// pasa a ser una línea continua y gris claro. Las casillas `[ ]` se dejan como están: la X cae encima.
import type { Box, Detected } from './detect'

// El origen de un campo empieza con su marcador («[SI/NO] · ¿pregunta?»); un blanco o una celda vacía, no.
const isMarker = (source: string) => /^\[[^\]]{2,}\]/.test(source)

export const buildTemplate = async (reference: ArrayBuffer, pages: Detected[][]): Promise<Uint8Array> => {
    // pdf-lib pesa ~500 KB y sólo hace falta al armar una plantilla: se carga recién acá.
    const { PDFDocument, rgb } = await import('pdf-lib')
    const doc = await PDFDocument.load(reference)
    doc.getPages().forEach((page, i) => {
        const { width: W, height: H } = page.getSize()
        // Se tapa el marcador con un margen de 1,5 pt (el «[» se dibuja un poco antes de donde empieza su texto). No se
        // agrega raya: el original no la tiene y en un formulario por celdas sobra.
        const cover = (b: Box) => {
            const top = b.top * H
            const h = b.height * H
            const mx = (b.markerX ?? b.left) * W
            page.drawRectangle({ x: mx - 1.5, y: H - top - h - 0.5, width: (b.marker ?? b.width) * W + 3, height: h + 1, color: rgb(1, 1, 1) })
        }
        // Una raya de «_» se ve punteada y oscura, y compite con el dato: se tapa y se dibuja una línea continua, fina y
        // gris claro, a la altura de la línea base (un poco abajo, donde iba el «_»).
        const rule = (b: Box) => {
            // Se tapa sólo la franja donde se dibuja el «_» (justo debajo de la línea base), no la altura de las letras:
            // cuando la raya viene pegada a una palabra («del mes de____») su comienzo es estimado, y una tapa entera se
            // comía el «de».
            const size = b.font * W
            const base = b.top * H + size * 0.9
            const x = (b.markerX ?? b.left) * W
            const w = (b.marker ?? b.width) * W
            page.drawRectangle({ x, y: H - base - size * 0.3, width: w, height: size * 0.34, color: rgb(1, 1, 1) })
            const y = H - base - size * 0.15
            page.drawLine({ start: { x, y }, end: { x: x + w, y }, thickness: 0.5, color: rgb(0.72, 0.72, 0.72) })
        }
        for (const d of pages[i] || []) {
            if (d.kind === 'text' && d.box.rule) rule(d.box)
            else if (d.kind === 'text' && isMarker(d.source)) cover(d.box)
            else if (d.kind === 'signature' && d.box.rule) rule(d.box)
            else if (d.kind === 'signature' && isMarker(d.source)) cover(d.box)
            else if (d.kind === 'table') d.columns.forEach(c => cover(c.box))
        }
    })
    return doc.save()
}
