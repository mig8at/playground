# extensions — las extensiones de Chrome de my-tools

Cada carpeta es una extensión que se carga en Chrome con «Cargar descomprimida» (`chrome://extensions`, modo de
desarrollador). Viven acá desde el 2026-12-17 (decisión de Miguel): antes cada una estaba dentro de la herramienta que
la usaba.

| carpeta | qué es | depende de |
|---|---|---|
| [`probeta/`](probeta/README.md) | **Probeta v0**: pruebas a mano del onboarding en cualquier ambiente, con las centrales dictadas en Mimic | sólo de Mimic (`mimic.creditop.com`, o `localhost:8131` en local) |
| `jarvis/` | **Jarvis**: Claude maneja tu Chrome desde la conversación ([`jarvis/CLAUDE.md`](../jarvis/CLAUDE.md)) | el servidor de Jarvis (`make jarvis`, :5203) |

- `jarvis/extension` sigue existiendo como **enlace** a `extensions/jarvis`, para que la Jarvis ya instalada siga cargando
  sin reinstalarla; el servidor reconoce las dos rutas.
- La Probeta vieja, la que habla con el panel del harness y lee la base, sigue en `harness/extension` hasta que la v0
  la reemplace.
