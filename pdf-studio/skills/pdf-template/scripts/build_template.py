#!/usr/bin/env python3
"""
Arma una plantilla para el PDF Mapper a partir de un texto marcado: el PDF (con los espacios en blanco donde van
los datos) y su mapper JSON (dónde va cada campo), en el mismo formato que guarda pdf-mapper-service. Es para un
documento sin PDF de referencia; los dos se suben al servicio del ambiente (`POST …/template` y `POST …/mapper`).

    python build_template.py plantilla.txt --catalog catalogo.json --out terminos

    → terminos.pdf · terminos.json · terminos.report.md

El texto marcado (ver SKILL.md):

    # Título                         título del documento
    ## Subtítulo                     título de sección
    texto con {{full_name}}          un campo de texto del catálogo (ancho por defecto)
    {{document_number|45}}           ancho del espacio en milímetros
    {{gender=female}} Femenino       una opción de un campo de casillas: dibuja un cuadro
    **negrita**                      negrita dentro del texto
    - viñeta                         ítem de lista
    ---                              salto de página
    (línea en blanco)                separa párrafos

Las posiciones se calculan al dibujar, así que el mapper coincide con el PDF sin ajustes. Siguen la geometría del
servicio (internal/infra/pdfgen/generator.go): en un texto, `x` es el borde izquierdo menos el margen de 7/1.5 pt
que el servicio suma al estampar, `y` es la línea base, `w` el ancho y `fontSize` va en unidades del editor
(pt × 1,5); en una casilla, `x` e `y` son el centro de la X.
"""

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

from reportlab.lib.pagesizes import A4, letter
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

SERVICE_X_PAD = 7.0 / 1.5  # lo que el servicio suma a x al estampar un texto
EDITOR_FONT_SCALE = 1.5     # el servicio divide fontSize por esto
DEFAULT_FIELD_MM = 50
CHECKBOX_PT = 9

TOKEN = re.compile(r"(\{\{[^}]+\}\}|\*\*)")


def load_catalog(source):
    if not source:
        return None
    if re.match(r"^https?://", source):
        with urllib.request.urlopen(source, timeout=15) as r:
            data = json.load(r)
    else:
        data = json.loads(Path(source).read_text(encoding="utf-8"))
    fields = data.get("fields", data) if isinstance(data, dict) else data
    return {f["id"]: f for f in fields if isinstance(f, dict) and "id" in f}


class Builder:
    def __init__(self, page_size, body_pt, margin_mm, catalog):
        self.page_w, self.page_h = page_size
        self.body_pt = body_pt
        self.margin = margin_mm * mm
        self.catalog = catalog
        self.pages = {}            # número de página → lista de campos del mapper
        self.checkbox_index = {}   # (página, id) → campo de casillas
        self.used = {}             # id → veces
        self.unknown = set()
        self.c = None
        self.page = 0
        self.y = 0.0

    # ── páginas ───────────────────────────────────────────────────────────────
    def start(self, path):
        self.c = canvas.Canvas(str(path), pagesize=(self.page_w, self.page_h))
        self.new_page(first=True)

    def new_page(self, first=False):
        if not first:
            self.c.showPage()
        self.page += 1
        self.pages.setdefault(self.page, [])
        self.y = self.margin  # distancia desde arriba hasta el tope de la próxima línea

    def ensure_room(self, height):
        if self.y + height > self.page_h - self.margin:
            self.new_page()

    # ── campos ────────────────────────────────────────────────────────────────
    def note_field(self, fid):
        self.used[fid] = self.used.get(fid, 0) + 1
        if self.catalog is not None and fid not in self.catalog:
            self.unknown.add(fid)

    def add_text_field(self, fid, x_left, baseline, width, font_pt):
        self.note_field(fid)
        self.pages[self.page].append({
            "id": fid,
            "type": "text",
            "x": round((x_left - SERVICE_X_PAD) / self.page_w, 5),
            "y": round(baseline / self.page_h, 5),
            "w": round(width / self.page_w, 5),
            "fontSize": round(font_pt * EDITOR_FONT_SCALE),
        })

    def add_checkbox_option(self, fid, option, cx, cy):
        self.note_field(fid)
        key = (self.page, fid)
        field = self.checkbox_index.get(key)
        if field is None:
            field = {"id": fid, "type": "checkbox", "value": "", "options": []}
            self.checkbox_index[key] = field
            self.pages[self.page].append(field)
        field["options"].append({"id": option, "x": round(cx / self.page_w, 5), "y": round(cy / self.page_h, 5)})

    # ── texto ─────────────────────────────────────────────────────────────────
    def pieces(self, text):
        """Divide una línea en palabras, campos y cambios de negrita."""
        out, bold = [], False
        for part in TOKEN.split(text):
            if not part:
                continue
            if part == "**":
                bold = not bold
                continue
            if part.startswith("{{"):
                out.append(("field", part[2:-2].strip(), bold))
                continue
            for word in re.split(r"(\s+)", part):
                if word:
                    out.append(("space" if word.isspace() else "word", word, bold))
        return out

    def field_spec(self, spec):
        if "=" in spec:
            fid, option = (s.strip() for s in spec.split("=", 1))
            return ("checkbox", fid, option, CHECKBOX_PT + 3)
        # {{id}} · {{id|N}} (ancho en mm) · {{id|full}} (la línea entera) · {{id|N|pt}} (y su tamaño de letra).
        fid, _, rest = spec.partition("|")
        width, _, font_pt = rest.partition("|")
        fid, width = fid.strip(), width.strip()
        if width == "full":
            w = self.page_w - 2 * self.margin
        else:
            try:
                w = float(width) * mm if width else DEFAULT_FIELD_MM * mm
            except ValueError:
                w = DEFAULT_FIELD_MM * mm
        try:
            pt = float(font_pt) if font_pt.strip() else None
        except ValueError:
            pt = None
        return ("text", fid, pt, w)

    def paragraph(self, text, size=None, bold_all=False, indent=0.0, space_after=None, bullet=False):
        size = size or self.body_pt
        leading = size * 1.45
        left = self.margin + indent
        right = self.page_w - self.margin
        items = self.pieces(text)

        # Arma las líneas midiendo cada pieza.
        lines, line, x = [], [], left
        for kind, value, bold in items:
            bold = bold or bold_all
            font = "Helvetica-Bold" if bold else "Helvetica"
            if kind == "space":
                if line:
                    w = stringWidth(" ", font, size)
                    line.append(("space", " ", font, w))
                    x += w
                continue
            if kind == "word":
                w = stringWidth(value, font, size)
                if x + w > right and line:
                    while line and line[-1][0] == "space":
                        x -= line.pop()[3]
                    lines.append(line)
                    line, x = [], left
                line.append(("word", value, font, w))
                x += w
            else:
                ftype, fid, option, w = self.field_spec(value)
                w = min(w, right - left)
                if x + w > right and line:
                    while line and line[-1][0] == "space":
                        x -= line.pop()[3]
                    lines.append(line)
                    line, x = [], left
                line.append((ftype, (fid, option), font, w))
                x += w
        if line:
            lines.append(line)

        for i, parts in enumerate(lines):
            self.ensure_room(leading)
            baseline = self.y + size  # desde arriba
            x = left
            if bullet and i == 0:
                self.c.setFont("Helvetica", size)
                self.c.drawString(left - 4 * mm, self.page_h - baseline, "•")
            for kind, value, font, w in parts:
                if kind == "word":
                    self.c.setFont(font, size)
                    self.c.drawString(x, self.page_h - baseline, value)
                elif kind == "text":
                    fid, field_pt = value
                    # El espacio del dato: una línea fina bajo la línea base.
                    self.c.setLineWidth(0.4)
                    self.c.setStrokeGray(0.55)
                    self.c.line(x, self.page_h - baseline - 1.5, x + w, self.page_h - baseline - 1.5)
                    self.add_text_field(fid, x, baseline, w, field_pt or size)
                elif kind == "checkbox":
                    fid, option = value
                    box = CHECKBOX_PT
                    cx, cy = x + box / 2, baseline - size * 0.35
                    self.c.setLineWidth(0.6)
                    self.c.setStrokeGray(0.2)
                    self.c.rect(cx - box / 2, self.page_h - cy - box / 2, box, box)
                    self.add_checkbox_option(fid, option, cx, cy)
                x += w
            self.y += leading
        self.y += space_after if space_after is not None else size * 0.6

    # ── documento ─────────────────────────────────────────────────────────────
    def build(self, source_text):
        para = []

        def flush():
            if para:
                self.paragraph(" ".join(para))
                para.clear()

        for raw in source_text.splitlines():
            line = raw.rstrip()
            if not line.strip():
                flush()
                continue
            if line.strip() == "---":
                flush()
                self.new_page()
                continue
            if line.startswith("## "):
                flush()
                self.y += self.body_pt * 0.4
                self.paragraph(line[3:], size=self.body_pt + 1.5, bold_all=True, space_after=self.body_pt * 0.3)
                continue
            if line.startswith("# "):
                flush()
                self.paragraph(line[2:], size=self.body_pt + 6, bold_all=True, space_after=self.body_pt)
                continue
            if line.lstrip().startswith("- "):
                flush()
                self.paragraph(line.lstrip()[2:], indent=6 * mm, bullet=True, space_after=self.body_pt * 0.2)
                continue
            para.append(line.strip())
        flush()
        self.c.save()

    def mapper(self):
        out = {"config": {"globalFontSize": round(self.body_pt * EDITOR_FONT_SCALE), "globalFontWeight": "normal"}}
        for n, fields in self.pages.items():
            out[str(n)] = {"fields": fields, "guides": []}
        return out


def report(builder, catalog, out_name):
    lines = [f"# Informe de {out_name}", ""]
    lines.append(f"- Páginas: {builder.page}")
    lines.append(f"- Campos distintos: {len(builder.used)} (ubicaciones: {sum(builder.used.values())})")
    if catalog is None:
        lines.append("- ⚠ Sin catálogo: no se comprobó que los ids existan.")
    elif builder.unknown:
        lines.append(f"- ⚠ Fuera del catálogo ({len(builder.unknown)}): " + ", ".join(sorted(builder.unknown)))
        lines.append("  Hay que agregarlos al catálogo (y al armador de datos del backend) o cambiarlos por uno existente.")
    else:
        lines.append("- Todos los ids están en el catálogo.")
    lines += ["", "| campo | veces | en el catálogo |", "|---|---|---|"]
    for fid in sorted(builder.used):
        known = "—" if catalog is None else ("sí" if fid in catalog else "**no**")
        label = f" ({catalog[fid].get('label')})" if catalog and fid in catalog and catalog[fid].get("label") else ""
        lines.append(f"| `{fid}`{label} | {builder.used[fid]} | {known} |")
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser(description="Arma la plantilla PDF y su mapper desde un texto marcado.")
    ap.add_argument("source", help="el texto marcado (.txt o .md)")
    ap.add_argument("--out", required=True, help="nombre de salida, sin extensión")
    ap.add_argument("--catalog", help="catálogo de campos: archivo JSON o URL de /api/fields")
    ap.add_argument("--page", choices=["letter", "a4"], default="letter")
    ap.add_argument("--font-size", type=float, default=10.0, help="tamaño del cuerpo, en pt")
    ap.add_argument("--margin", type=float, default=22.0, help="márgenes, en mm")
    args = ap.parse_args()

    catalog = load_catalog(args.catalog)
    out = Path(args.out)
    builder = Builder(letter if args.page == "letter" else A4, args.font_size, args.margin, catalog)
    builder.start(out.with_suffix(".pdf"))
    builder.build(Path(args.source).read_text(encoding="utf-8"))
    out.with_suffix(".json").write_text(json.dumps(builder.mapper(), ensure_ascii=False, indent=2), encoding="utf-8")
    rep = report(builder, catalog, out.name)
    Path(str(out) + ".report.md").write_text(rep, encoding="utf-8")
    print(rep)
    sys.exit(1 if builder.unknown else 0)


if __name__ == "__main__":
    main()
