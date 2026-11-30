"""La página con una cuadrícula numerada encima, para que Claude ubique cosas a ojo, y el mapper dibujado para revisarlo.

La cuadrícula usa las coordenadas del mapper (fracciones de 0 a 1, origen arriba a la izquierda): las líneas finas van
cada `--step` (0.05 por defecto) y las marcadas cada 0.1, con su valor en los bordes. Con `--mapper` se dibuja cada
campo donde el servicio lo va a escribir: un recuadro con su id (azul el texto, verde las casillas, naranja las
tablas); con `--values` se escribe además el valor en negrita, para ver si cabe.

Uso:
  python grid.py referencia.pdf --page 1 --out p1.png
  python grid.py plantilla.pdf --page 1 --mapper doc.json --values valores.json --out p1-revision.png
"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PAD = 7 / 1.5
SCALE = 1.5


def font(size, bold=False):
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def render(pdf, page, dpi):
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "p"
        subprocess.run(["pdftoppm", "-r", str(dpi), "-png", "-f", str(page), "-l", str(page), "-singlefile", pdf, str(out)], check=True)
        return Image.open(f"{out}.png").convert("RGB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf")
    ap.add_argument("--page", type=int, default=1)
    ap.add_argument("--out", required=True)
    ap.add_argument("--step", type=float, default=0.05)
    ap.add_argument("--dpi", type=int, default=110)
    ap.add_argument("--mapper", help="mapper JSON (formato del servicio) para dibujar sus campos")
    ap.add_argument("--values", help="valores JSON {id: valor} para escribirlos en los campos")
    a = ap.parse_args()

    img = render(a.pdf, a.page, a.dpi)
    W, H = img.size
    pt = a.dpi / 72  # píxeles por punto
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    small = font(max(9, W // 110))

    # La cuadrícula.
    n = round(1 / a.step)
    for i in range(n + 1):
        v = round(i * a.step, 3)
        major = abs(v * 10 - round(v * 10)) < 1e-6
        color = (220, 38, 38, 110) if major else (220, 38, 38, 40)
        x, y = v * W, v * H
        d.line([(x, 0), (x, H)], fill=color, width=1)
        d.line([(0, y), (W, y)], fill=color, width=1)
        if major and 0 < v < 1:
            d.text((x + 2, 2), f"{v:.1f}", fill=(220, 38, 38, 255), font=small)
            d.text((2, y + 1), f"{v:.1f}", fill=(220, 38, 38, 255), font=small)

    # El mapper encima.
    if a.mapper:
        mapper = json.loads(Path(a.mapper).read_text())
        page = mapper.get(str(a.page)) or mapper.get("pages", {}).get(str(a.page)) or {}
        values = json.loads(Path(a.values).read_text()) if a.values else {}
        gfs = mapper.get("config", {}).get("globalFontSize", 15)

        def cell(x, y, w, fs, label, value, rgb):
            fpt = (fs or gfs) / SCALE
            left = x * W + PAD * pt
            top = y * H - fpt * 0.9 * pt
            right = left + max(w * W - PAD * pt, 4)
            bottom = top + fpt * 1.25 * pt
            d.rectangle([left, top, right, bottom], outline=rgb + (230,), fill=rgb + (35,), width=1)
            if label:
                d.text((left, top - small.size - 1), label, fill=rgb + (255,), font=small)
            if value not in (None, ""):
                f = font(max(8, int(fpt * pt)), bold=True)
                d.text((left + 1, top), str(value), fill=(0, 0, 0, 255), font=f)
                if d.textlength(str(value), font=f) > right - left:
                    d.rectangle([left, top, right, bottom], outline=(245, 158, 11, 255), width=2)  # no cabe

        for f in page.get("fields", []):
            if f.get("type") == "text":
                cell(f["x"], f["y"], f["w"], f.get("fontSize"), f["id"], values.get(f["id"]), (37, 99, 235))
            elif f.get("type") == "checkbox":
                chosen = values.get(f["id"])
                for o in f.get("options", []):
                    cx, cy, r = o["x"] * W, o["y"] * H, 4 * pt
                    d.rectangle([cx - r, cy - r, cx + r, cy + r], outline=(22, 163, 74, 255), width=2)
                    d.text((cx + r + 2, cy - r - small.size), f"{f['id']}={o['id']}", fill=(22, 163, 74, 255), font=small)
                    if chosen == o["id"] or (isinstance(chosen, list) and o["id"] in chosen):
                        d.text((cx - r + 1, cy - r - 1), "X", fill=(0, 0, 0, 255), font=font(int(8 * pt), bold=True))
            elif f.get("type") == "table":
                vals = {(c.get("row"), c.get("col")): c.get("value") for c in values.get(f["id"], []) or []}
                for c in f.get("value", []):
                    label = f"{f['id']} c{c['col']}" if c.get("row") == 1 else ""
                    cell(c["x"], c["y"], c["w"], c.get("fontSize"), label, vals.get((c.get("row"), c.get("col"))), (217, 119, 6))

    Image.alpha_composite(img.convert("RGBA"), over).convert("RGB").save(a.out)
    print(a.out)


if __name__ == "__main__":
    main()
