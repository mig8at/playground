"""La transcripción local: cohere-transcribe-2.0-nano cargado una vez y servido en 127.0.0.1 (lo arranca y lo apaga
lib/speech).

    GET  /health       200 cuando el modelo ya está cargado
    POST /transcribe   {"path", "language", "mode", "words"} → {"text", "words": [{"s", "e", "t"}], "seconds"}

`path` es un archivo de audio de esta máquina (lo lee el procesador: WAV de 16 kHz mono es lo que mandan el chat y
Minutes). `language` es el código ("es") o vacío para que el modelo lo detecte. `mode`: "verbatim" deja las muletillas
y las repeticiones, "clean" las saca. Con `words`, cada palabra con su comienzo y su fin en segundos (el cabezal de
alineación del modelo, con torchaudio).

Corre con el python del entorno ~/.cache/my-tools/cohere-asr/.venv (transformers ≥ 5.27, torch y torchaudio) sobre la
GPU de la Mac (MPS). De a un pedido a la vez.
"""

import argparse
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# el modelo ya está bajado: sin esto, cargarlo consulta Hugging Face cada vez (y sin red tarda o falla)
os.environ.setdefault("HF_HUB_OFFLINE", "1")

import torch
from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

MODEL = "CohereLabs/cohere-transcribe-2.0-nano"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    args = ap.parse_args()

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    t = time.time()
    proc = AutoProcessor.from_pretrained(MODEL)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(MODEL).to(device).eval()
    print(f"cohere cargado en {time.time() - t:.1f}s ({device})", flush=True)
    lock = threading.Lock()

    def transcribe(path, language, mode, words):
        inp = proc.apply_transcription_request(path, language=language, transcript_mode=mode)
        chunk_index = inp.get("audio_chunk_index")
        inp = inp.to(model.device, dtype=model.dtype)
        with torch.no_grad():
            out = model.generate(**inp, return_alignment_logits=words)
        seqs = out.sequences if hasattr(out, "sequences") else out
        texts = proc.decode(seqs, skip_special_tokens=True, audio_chunk_index=chunk_index)
        text = (texts[0] if isinstance(texts, list) else texts).strip()
        timed = []
        if words and text:
            per_row = proc.decode(seqs, skip_special_tokens=True)
            al = proc.align_word_timestamps(per_row, out.alignment_logits, inp["attention_mask"], language=language,
                                            audio_chunk_index=chunk_index)
            al = al[0] if isinstance(al, list) else al
            timed = [{"s": round(float(c["timestamp"][0]), 2), "e": round(float(c["timestamp"][1]), 2),
                      "t": c["text"]} for c in al.get("chunks", [])]
        return text, timed

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *a):
            pass

        def reply(self, code, body):
            data = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/health":
                self.reply(200, {"ok": True, "device": device})
            else:
                self.reply(404, {"error": "no existe"})

        def do_POST(self):
            if self.path != "/transcribe":
                return self.reply(404, {"error": "no existe"})
            try:
                req = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                path = req.get("path") or ""
                if not os.path.isfile(path):
                    return self.reply(400, {"error": f"no existe el audio {path!r}"})
                language = req.get("language") or None
                if language == "auto":
                    language = None
                mode = req.get("mode") or "verbatim"
                with lock:
                    t0 = time.time()
                    text, timed = transcribe(path, language, mode, bool(req.get("words")))
                    took = time.time() - t0
                print(f"{os.path.basename(path)} en {took:.2f}s", flush=True)
                self.reply(200, {"text": text, "words": timed, "seconds": round(took, 3)})
            except Exception as e:  # el error vuelve al que pidió; el servidor sigue
                self.reply(500, {"error": f"{type(e).__name__}: {e}"})

    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"escuchando en :{args.port}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
