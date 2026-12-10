"""Pronóstico de Chronos-3 (amazon/chronos-3-base, Apache 2.0) para Sentinel, en modo sombra: el mismo protocolo que
chronos.py y timestral.py.

Lee por stdin {"series": [[n, null, …], …], "rest": [[0, 1, …], …], "horizon": 1, "quantiles": [0.01, 0.5, 0.99],
"model": "amazon/chronos-3-base"} y devuelve por stdout {"q": [[[q por cuantil] por paso] por serie], "device": "cpu",
"seconds": 1.2}. `rest` (opcional) es la covariable de fines de semana y festivos, del contexto y del horizonte.

⚠ `cross_learning=False`: por defecto Chronos-3 pronostica juntas las series de un lote y cada una aprende de las otras.
Acá cada serie es la ventana de UNA hora, y la ventana de la hora siguiente trae el dato real de ésta: juntas, el
pronóstico vería la respuesta.

Corre en su propio venv (~/.cache/my-tools/chronos3/.venv, chronos-forecasting 3.0); el modelo se baja una vez a la
caché de Hugging Face.
"""
import json
import math
import sys
import time

import torch
from chronos import Chronos3Pipeline

MODEL = 'amazon/chronos-3-base'
BATCH = 256


def main():
    req = json.load(sys.stdin)
    horizon = int(req.get('horizon', 1))
    quantiles = req.get('quantiles', [0.01, 0.5, 0.99])
    series = [torch.tensor([math.nan if x is None else float(x) for x in s], dtype=torch.float32) for s in req['series']]
    rest = req.get('rest')
    if rest:
        inputs = [{'target': s, 'past_covariates': {'rest': torch.tensor(r[:len(s)], dtype=torch.float32)},
                   'future_covariates': {'rest': torch.tensor(r[len(s):], dtype=torch.float32)}}
                  for s, r in zip(series, rest)]
    else:
        inputs = series
    device = 'cpu'  # en MPS falla: la librería pasa tensores a float64, que la GPU de la Mac no soporta
    began = time.time()
    pipe = Chronos3Pipeline.from_pretrained(req.get('model') or MODEL, device_map=device)
    out = []
    for i in range(0, len(inputs), BATCH):
        q, _ = pipe.predict_quantiles(inputs[i:i + BATCH], prediction_length=horizon, quantile_levels=quantiles,
                                      cross_learning=False)
        # cada elemento: (variables=1, pasos, cuantiles)
        out.extend([[[round(float(v), 3) for v in step] for step in t[0]] for t in q])
    json.dump({'q': out, 'device': device, 'seconds': round(time.time() - began, 1)}, sys.stdout)


if __name__ == '__main__':
    main()
