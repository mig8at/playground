// Abrir un PDF con pdf.js y soltarlo al terminar. Un documento que no se destruye queda vivo en el worker de pdf.js
// para siempre: con cada miniatura, documento abierto o preparación, la app iba juntando PDFs en memoria.
// Se le pasa una copia de los bytes: pdf.js se queda con el buffer que recibe.
export async function withPdf<T>(data: ArrayBuffer, fn: (doc: any) => Promise<T>): Promise<T> {
    const doc = await (window as any).pdfjsLib.getDocument({ data: new Uint8Array(data.slice(0)) }).promise
    try {
        return await fn(doc)
    } finally {
        doc.destroy()
    }
}

export const pageCount = (data: ArrayBuffer) => withPdf(data, async doc => doc.numPages as number)
