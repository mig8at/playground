# captura — capturas de pantalla y corrección de ortografía (app nativa de la Mac)

Una app de AppKit (`main.swift`, un solo archivo) que oscurece todas las pantallas y captura lo que se ilumina al
señalar o un rectángulo arrastrado. Herramienta personal de Miguel (tarea `captura`, nivel `miguel`). La historia de sus
cambios está en la pila de la tarea; acá, lo vigente.

## Cómo se corre

| comando | qué hace |
|---|---|
| `make captura [OUT=<carpeta>] [NO_CLIP=1] [NO_SOUND=1] [DEBUG=1]` | una captura: queda en `captura/shots/` (o `OUT`), en el portapapeles y su ruta sale por stdout. Esc cancela y sale 1 |
| `make captura SPELL=1` | modo ORTOGRAFÍA: seleccionás un texto en cualquier app, «Corregir» junto al cursor, y el texto corregido queda en el portapapeles |
| `make captura-panel` | el panel flotante (📷 captura · Abc ortografía · 📁 la carpeta · ✕), que sigue abierto aunque se cierre la terminal |

Para un agente, ésta NO es la herramienta: la captura de una interfaz de my-tools es `make ui-shot` y dónde tocar en una
imagen es `bin/point`. Captura es para Miguel, con el mouse.

## Cómo está armada

- **`build.sh` compila sólo si `main.swift` o `Info.plist` cambiaron** (`swiftc -O`) y firma con el certificado
  autofirmado «Captura playground local» del llavero. La firma fija los permisos de macOS (Grabación de pantalla,
  Accesibilidad) al certificado y no a la huella del binario: con firma ad hoc, cada recompilación pedía los permisos de
  nuevo. En otra Mac sin el certificado, firma ad hoc y avisa.
- **Se abre con `open` como `Captura.app`** para que la app responsable de los permisos sea ella y no la terminal. Como
  `open` no devuelve stdout ni el código de salida, el resultado va a un archivo (`--result`: `ok <ruta>`, `cancel` o
  `error <mensaje>`) y `make` lo lee. `--watch <pid>` cierra el velo si muere la shell que la lanzó (Ctrl-C).
- **La captura la hace `/usr/sbin/screencapture -R`**, el motor de Cmd+Shift+4, no las APIs de captura que Apple depreca.
- **Dos sistemas de coordenadas**: Cocoa (origen abajo a la izquierda) y CGWindowList, Accesibilidad y `screencapture`
  (arriba a la izquierda). Lo iluminado se guarda en el segundo y se pasa a Cocoa sólo para dibujar.
- **La ortografía gasta el asiento del plan**: corre `claude -p --model haiku` aislado (sin herramientas ni MCP ni
  sesión). Busca `claude` en una lista fija (`claudePath()` en `main.swift`: `/opt/homebrew/bin`, `/usr/local/bin`,
  `~/.local/bin`, `~/.claude/local`), la misma que el chat: si se instala en otro lado, dice «no está `claude`». Las
  palabras mal escritas se suman, sin repetir, a `captura/ortografia/errores.jsonl`.

## Lo que queda fuera de git

`.build/` (la app compilada y las carpetas `debug-*` que deja `DEBUG=1`, que nada borra), `shots/` y `ortografia/`.

## Verificar un cambio

    swiftc -typecheck captura/main.swift      # ~1 s, no abre nada

Abrirla de verdad pide la pantalla y el mouse de Miguel: no la lances desde un agente.
