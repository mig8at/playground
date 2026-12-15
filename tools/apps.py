"""Las apps de my-tools, del registro único: `cockpit/apps.json` (lo que dice cada atributo está en su `about`).

Lo usan ui-sync.py y style.py. Cada uno elige por el atributo que le importa: lo que queda afuera de un chequeo queda
afuera por un valor del registro, no porque nadie lo sumó a una lista."""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
REGISTRY = 'cockpit/apps.json'


def load():
    apps = json.loads((ROOT / REGISTRY).read_text())['apps']
    if not apps:
        raise SystemExit(f'{REGISTRY}: no tiene apps')
    return apps


def shared_base():
    """Las que usan la base visual compartida (tools/ui): `ui.base == "panels"`, con la carpeta donde va la copia."""
    out = []
    for app in load():
        ui = app.get('ui') or {}
        if ui.get('base') != 'panels':
            continue
        if not ui.get('shared'):
            raise SystemExit(f'{REGISTRY}: «{app["id"]}» usa la base (panels) y no dice dónde va su copia (ui.shared)')
        out.append(app)
    return out


def outside_base():
    """Las que tienen interfaz y NO usan la base, con su motivo (`ui.base`): para decirlo, no para callarlo."""
    return [(app['id'], app['ui']['base']) for app in load() if (app.get('ui') or {}).get('base') in ('tailwind', 'own')]
