"""La voz local: Libra-TTS cargado una vez y servido en 127.0.0.1 (lo arranca y lo apaga lib/speech).

    GET  /health       200 cuando el modelo ya está cargado
    GET  /voices       las voces de Libra con su género
    POST /synthesize   {"text", "voice", "lang", "style"} → audio/wav (24 kHz, 16 bits)

Corre con el python del entorno de Libra (~/.cache/my-tools/libra-tts/.venv): el paquete libra_tts y su modelo de
Hugging Face. De a un pedido a la vez, en el hilo que cargó el modelo.
"""

import argparse
import io
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

# el modelo ya está bajado: sin esto, cargarlo consulta Hugging Face cada vez (y sin red tarda o falla)
os.environ.setdefault("HF_HUB_OFFLINE", "1")

import soundfile as sf
from libra_tts.api import LibraTTS

MAX_TEXT = 2000


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    args = ap.parse_args()

    t = time.time()
    tts = LibraTTS()
    print(f"libra cargado en {time.time() - t:.1f}s", flush=True)
    voices = tts.cfg.voices if hasattr(tts.cfg, "voices") else [{"name": v} for v in tts.voices()]

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *a):
            pass

        def reply(self, code, body, ctype="application/json"):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/health":
                self.reply(200, {"ok": True})
            elif self.path == "/voices":
                self.reply(200, {"voices": voices, "styles": tts.styles()})
            else:
                self.reply(404, {"error": "no existe"})

        def do_POST(self):
            if self.path != "/synthesize":
                return self.reply(404, {"error": "no existe"})
            try:
                req = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                text = (req.get("text") or "").strip()
                if not text or len(text) > MAX_TEXT:
                    return self.reply(400, {"error": "el texto va vacío o es demasiado largo"})
                t0 = time.time()
                audio = tts.synthesize(text, voice=req.get("voice") or None, lang=req.get("lang") or "es",
                                       style=req.get("style") or None)
                took = time.time() - t0
                buf = io.BytesIO()
                sf.write(buf, audio, tts.sample_rate, format="WAV", subtype="PCM_16")
                print(f"{len(text)} caracteres en {took:.2f}s", flush=True)
                self.reply(200, buf.getvalue(), "audio/wav")
            except Exception as e:  # el error vuelve al que pidió; el servidor sigue
                self.reply(500, {"error": str(e)})

    # un solo hilo, el mismo que cargó el modelo: MLX ata sus streams al hilo que los creó («There is no Stream(cpu,
    # 0) in current thread» desde otro hilo)
    srv = HTTPServer(("127.0.0.1", args.port), Handler)
    print(f"escuchando en :{args.port}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
