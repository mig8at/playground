"""Prepara el Word de una entidad para convertirlo en plantilla: cada `[Marcador]` pasa a ser una raya del tamaño del
dato que va ahí, sin negrilla, y el texto legal no cambia.

Un PDF no reacomoda el texto: el espacio de cada dato es el que deja la plantilla. El Word sí reacomoda, así que el
espacio se decide acá, antes de convertir:

- la raya mide lo que necesita el dato (una tasa ~7 caracteres, un monto ~14, un nombre ~38); el marcador largo
  (`[TasaNominalMesVencidaPorce]`) ya no deja un hueco;
- un dato que no entra en un renglón (un monto en letras) va en su propio renglón, con la raya entera;
- el marcador queda ESCONDIDO justo antes de su raya (blanco y de 1 pt): no se ve, pero el estudio lo encuentra y le
  pone su id a la raya que sigue;
- la raya va sin negrilla: la raya ya dice que ahí va un dato;
- después de la raya va otra marca escondida («|», igual de invisible): obliga al PDF a cortar el texto justo donde
  termina la raya. Sin ella, la raya y lo que sigue («% N.M.V.») salían en un solo pedazo y el final de la raya se
  estimaba, y la plantilla tapaba un poco del «%».

Un marcador que la entidad pide «quemar» (un valor fijo, como «N/A») no lleva raya: con `--fixed Marcador=texto` queda
ese texto en el documento, con el formato del párrafo y sin negrilla, y el estudio ya no lo ve como dato.

Activa además «no estirar los renglones que terminan en salto manual» (un párrafo justificado estira el anterior).

Uso:
  python docx_prepare.py referencia.docx preparada.docx            # todos los marcadores, con el largo por su nombre
  python docx_prepare.py referencia.docx preparada.docx --size Plazo=4 --size NombreCompletoRazonSocial=40
  python docx_prepare.py referencia.docx preparada.docx --fixed ProteccionFinanciera=N/A --fixed ProteccionFinancieraLetras=N/A
"""
import argparse
import re
import sys
import zipfile

LINE = 'line'  # el renglón entero

# El largo de la raya (en caracteres «_») según el nombre del marcador. Gana la primera regla que coincide.
SIZE_RULES = [
    (r'letras', LINE),
    (r'tasa|porce', 7),
    (r'plazo|cuotas?n|numerocuotas', 4),
    (r'nombre|razonsocial|direccion|empresa|correo', 38),
    (r'identificacion|documento|cedula|nit', 16),
    (r'fecha', 12),
    (r'ciudad|departamento|lugar', 20),
    (r'monto|valor|cuota|aval|prima|proteccion|ingreso|egreso|total', 14),
]
DEFAULT_SIZE = 14
FULL_LINE = 128  # «_» que caben en un renglón de texto de 9 pt en carta con márgenes de 2 cm (medido con los T&C de Finandina)

HIDDEN_RPR = '<w:rPr><w:color w:val="FFFFFF"/><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>'
BR = '<w:r><w:br/></w:r>'
RUN_START = re.compile(r'<w:r[ >]')
RPR = re.compile(r'<w:rPr>.*?</w:rPr>', re.S)


def size_for(name, overrides):
    if name in overrides:
        return overrides[name]
    key = name.lower().lstrip('$')
    for pattern, size in SIZE_RULES:
        if re.search(pattern, key):
            return size
    return DEFAULT_SIZE


def run_rpr(x, pos):
    """El rPr del run que contiene la posición `pos` (sin negrilla), o vacío."""
    start = max(m.start() for m in RUN_START.finditer(x, 0, pos))
    m = RPR.search(x, start, pos)
    if not m:
        return '', start
    rpr = re.sub(r'<w:bCs?(?: w:val="[^"]*")?/>', '', m.group(0))
    return rpr, start


def markers_in(x):
    """Los marcadores en orden: (posición del «[», del «]», nombre). El nombre puede venir partido en varios runs."""
    out = []
    plain = []  # (índice en x, carácter) de lo que está dentro de <w:t>
    for m in re.finditer(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', x):
        base = m.start(1)
        plain.extend((base + i, ch) for i, ch in enumerate(m.group(1)))
    text = ''.join(ch for _, ch in plain)
    for m in re.finditer(r'\[\s*(\$?[A-Za-z][A-Za-z0-9]{2,})\s*\]', text):
        out.append((plain[m.start()][0], plain[m.end() - 1][0], m.group(1)))
    return out


def prepare(x, overrides, fixed=None):
    fixed = fixed or {}
    done = []
    # De atrás para adelante: así las posiciones de los marcadores que faltan no se corren.
    for open_pos, close_pos, name in reversed(markers_in(x)):
        size = size_for(name, overrides)
        rpr, _ = run_rpr(x, close_pos)
        _, close_run = run_rpr(x, close_pos)
        # El run del «]» puede seguir con texto («] % N.M.V.,»): se reabre con su formato (sin tocar su negrilla).
        close_full_rpr = RPR.search(x, close_run, close_pos)
        reopen = '<w:r>' + (close_full_rpr.group(0) if close_full_rpr else '') + '<w:t xml:space="preserve">'
        if name in fixed:
            # Un valor fijo: el texto en lugar del marcador, sin raya ni marcador escondido.
            text = fixed[name].replace('&', '&amp;').replace('<', '&lt;')
            x = x[:open_pos] + '</w:t></w:r>' + f'<w:r>{rpr}<w:t xml:space="preserve">{text}</w:t></w:r>' + reopen + x[close_pos + 1:]
            done.append((name, f'texto fijo «{fixed[name]}»'))
            continue
        line = (BR if size == LINE else '') + \
            f'<w:r>{HIDDEN_RPR}<w:t>[{name}]</w:t></w:r>' + \
            f'<w:r>{rpr}<w:t xml:space="preserve">{"_" * (FULL_LINE if size == LINE else size)}</w:t></w:r>' + \
            f'<w:r>{HIDDEN_RPR}<w:t>|</w:t></w:r>' + \
            (BR if size == LINE else '')
        x = x[:open_pos] + '</w:t></w:r>' + line + reopen + x[close_pos + 1:]
        done.append((name, 'renglón entero' if size == LINE else f'{size} caracteres'))
    # La primera parte del run del «[» puede quedar con espacio al final: que se conserve.
    x = re.sub(r'<w:t>([^<]*\s)</w:t>', r'<w:t xml:space="preserve">\1</w:t>', x)
    return x, list(reversed(done))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--size', action='append', default=[], help='Marcador=N (caracteres) o Marcador=line')
    ap.add_argument('--fixed', action='append', default=[], help='Marcador=texto: un valor fijo («quemado»), sin raya')
    a = ap.parse_args()
    fixed = dict(f.split('=', 1) for f in a.fixed)
    overrides = {}
    for s in a.size:
        k, v = s.split('=', 1)
        overrides[k] = LINE if v == 'line' else int(v)

    zin = zipfile.ZipFile(a.src)
    zout = zipfile.ZipFile(a.dst, 'w', zipfile.ZIP_DEFLATED)
    for it in zin.infolist():
        data = zin.read(it.filename)
        if it.filename == 'word/document.xml':
            x, done = prepare(data.decode('utf8'), overrides, fixed)
            data = x.encode('utf8')
            for name, what in done:
                print(f'  [{name}] → {what}' if what.startswith('texto') else f'  [{name}] → raya de {what}')
            print(f'{len(done)} marcadores preparados', file=sys.stderr)
        elif it.filename == 'word/settings.xml':
            x = data.decode('utf8')
            if 'doNotExpandShiftReturn' not in x:
                x = x.replace('<w:compat>', '<w:compat><w:doNotExpandShiftReturn/>', 1)
            data = x.encode('utf8')
        zout.writestr(it.filename, data)
    zout.close()


if __name__ == '__main__':
    main()
