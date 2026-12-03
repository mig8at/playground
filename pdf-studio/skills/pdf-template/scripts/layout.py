"""El plano de una página para Claude: qué hay y dónde, en las MISMAS coordenadas que el mapper del pdf-mapper-service.

Coordenadas: fracciones de la hoja, de 0 a 1, con el origen ARRIBA a la izquierda (x a la derecha, y hacia abajo),
como `x`, `y`, `w` del mapper. Para cada campo candidato da además la geometría lista para pegar en el mapper:

  texto    {"x", "y", "w", "fontSize"}  · x = borde izquierdo − 7/1.5 pt (el servicio corre el texto esa distancia),
                                          y = línea base, w = espacio libre hasta el próximo texto o raya, fontSize = pt × 1.5
  casilla  {"x", "y"}                   · el centro de la X

Qué devuelve, por página:
  size        ancho y alto en pt
  lines       cada renglón: su texto, su caja y su línea base (para leer el documento con posiciones)
  rules       rayas horizontales y verticales (recuadros, cuadrículas, líneas de firma)
  candidates  los lugares donde va un dato: `[Marcador]`, blancos `____`, casillas `[ ]` / `( )`, filas modelo
              `[Tabla.Columna]` y zonas de firma `[Firma…]` / `[Huella]`. NO decide el id del catálogo: eso es de Claude.

Uso:
  python layout.py referencia.pdf                 # todas las páginas, JSON
  python layout.py referencia.pdf --page 2        # una página
  python layout.py referencia.pdf --text          # resumen legible, un candidato por línea
"""
import argparse
import json
import re
import sys

import pdfplumber

PAD = 7 / 1.5
SCALE = 1.5


def r5(v):
    return round(v, 5)


def page_layout(page):
    W, H = float(page.width), float(page.height)
    words = page.extract_words(keep_blank_chars=True, use_text_flow=False, extra_attrs=["size"], x_tolerance=1.5)

    # Renglones: palabras con la misma línea base.
    rows = []
    for w in sorted(words, key=lambda w: (round(w["bottom"], 0), w["x0"])):
        row = next((r for r in rows if abs(r["bottom"] - w["bottom"]) < 1.5), None)
        if row is None:
            row = {"bottom": w["bottom"], "words": []}
            rows.append(row)
        row["words"].append(w)
    for r in rows:
        r["words"].sort(key=lambda w: w["x0"])

    # Rayas: líneas y bordes de rectángulos.
    h_rules, v_rules = [], []
    for ln in page.lines:
        if abs(ln["top"] - ln["bottom"]) < 0.6 and abs(ln["x1"] - ln["x0"]) > 20:
            h_rules.append({"x0": ln["x0"], "x1": ln["x1"], "y": ln["top"]})
        elif abs(ln["x1"] - ln["x0"]) < 0.6 and abs(ln["bottom"] - ln["top"]) > 6:
            v_rules.append({"x": ln["x0"], "y0": ln["top"], "y1": ln["bottom"]})
    for rc in page.rects:
        if rc["width"] > 20:
            h_rules += [{"x0": rc["x0"], "x1": rc["x1"], "y": rc["top"]}, {"x0": rc["x0"], "x1": rc["x1"], "y": rc["bottom"]}]
        if rc["height"] > 6:
            v_rules += [{"x": rc["x0"], "y0": rc["top"], "y1": rc["bottom"]}, {"x": rc["x1"], "y0": rc["top"], "y1": rc["bottom"]}]

    def chars_of(row):
        """Las letras del renglón con su x, para ubicar un pedazo dentro de una palabra."""
        out = []
        for i, w in enumerate(row["words"]):
            if i:
                out.append((" ", w["x0"]))
            n = max(len(w["text"]), 1)
            step = (w["x1"] - w["x0"]) / n
            out += [(ch, w["x0"] + k * step) for k, ch in enumerate(w["text"])]
        out.append(("", row["words"][-1]["x1"]))
        return out

    def room(row, chars, end, x0):
        """Espacio libre desde x0 hasta lo próximo: el siguiente carácter visible, una raya vertical o el margen."""
        limit = W - 15
        for ch, x in chars[end:]:
            if ch.strip():
                limit = min(limit, x)
                break
        base = row["bottom"]
        for v in v_rules:
            if x0 + 2 < v["x"] < limit and v["y0"] - 2 <= base <= v["y1"] + 2:
                limit = v["x"]
        return limit - 3 - x0

    lines_out, candidates = [], []
    for r in rows:
        chars = chars_of(r)
        text = "".join(c for c, _ in chars[:-1])
        size = max(w.get("size", 10) for w in r["words"])
        baseline = r["bottom"] - size * 0.22  # pdfplumber da el borde de abajo de la caja, no la línea base
        lines_out.append({
            "text": text,
            "x": r5(r["words"][0]["x0"] / W), "y": r5(baseline / H), "x1": r5(r["words"][-1]["x1"] / W),
            "fontPt": round(size, 1),
        })

        def text_geom(a, b, grow=True):
            x0, x1 = chars[a][1], chars[b][1]
            w = max(room(r, chars, b, x0) if grow else x1 - x0, x1 - x0)
            return {"x": r5((x0 - PAD) / W), "y": r5(baseline / H), "w": r5((w + PAD) / W), "fontSize": round(size * SCALE)}

        for m in re.finditer(r"(\[ \]|\( \))\s*([^\[\(]*?)(?=\s*(?:\[ \]|\( \))|$)", text):
            x0, x1 = chars[m.start()][1], chars[m.start() + len(m.group(1))][1]
            candidates.append({
                "kind": "checkbox", "option": m.group(2).strip(), "line": text,
                "mapper": {"x": r5((x0 + x1) / 2 / W), "y": r5((baseline - size * 0.33) / H)},
            })
        for m in re.finditer(r"\[([^\]\[]{2,})\]", text):
            marker = m.group(1).strip()
            if re.match(r"^(firma|huella)", marker, re.I):
                kind = "signature"
            elif re.match(r"^[A-Za-z]+\.\w+$", marker):
                kind = "table-column"
            else:
                kind = "text"
            g = text_geom(m.start(), m.end(), grow=True)
            candidates.append({"kind": kind, "source": m.group(0), "line": text, "markerW": r5((chars[m.end()][1] - chars[m.start()][1]) / W), "mapper": g})
        for m in re.finditer(r"_{3,}(?:\s+_{3,})*", text):
            g = text_geom(m.start(), m.end(), grow=False)
            # El rótulo de al lado, sin los otros blancos del renglón (que sólo estorban para leerlo).
            before = re.sub(r"_{3,}", "__", text[: m.start()]).rstrip()[-40:]
            after = re.sub(r"_{3,}", "__", text[m.end():]).lstrip()[:25]
            candidates.append({"kind": "blank", "before": before, "after": after, "line": text, "mapper": g})

    return {
        "size": {"w": round(W, 2), "h": round(H, 2)},
        "lines": lines_out,
        "rules": {
            "h": [{"x0": r5(h["x0"] / W), "x1": r5(h["x1"] / W), "y": r5(h["y"] / H)} for h in h_rules],
            "v": [{"x": r5(v["x"] / W), "y0": r5(v["y0"] / H), "y1": r5(v["y1"] / H)} for v in v_rules],
        },
        "candidates": candidates,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf")
    ap.add_argument("--page", type=int, help="sólo esta página (desde 1)")
    ap.add_argument("--text", action="store_true", help="resumen legible en vez de JSON")
    a = ap.parse_args()
    with pdfplumber.open(a.pdf) as pdf:
        nums = [a.page] if a.page else range(1, len(pdf.pages) + 1)
        pages = {str(n): page_layout(pdf.pages[n - 1]) for n in nums}
    if not a.text:
        json.dump({"coords": "fracciones de la hoja, origen arriba a la izquierda (como el mapper)", "pages": pages}, sys.stdout, ensure_ascii=False, indent=1)
        print()
        return
    for n, p in pages.items():
        print(f"── página {n} · {p['size']['w']}×{p['size']['h']} pt · {len(p['lines'])} renglones · {len(p['candidates'])} candidatos")
        for c in p["candidates"]:
            g = c["mapper"]
            where = f"x={g['x']:.3f} y={g['y']:.3f}" + (f" w={g['w']:.3f} fs={g['fontSize']}" if "w" in g else "")
            what = c.get("source") or (f"[ ] {c['option']}" if c["kind"] == "checkbox" else f"«{c.get('before', '')} ____ {c.get('after', '')}»")
            print(f"  {c['kind']:<13} {where:<40} {what}")


if __name__ == "__main__":
    main()
