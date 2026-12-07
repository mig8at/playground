# harness del juego · reglas de trabajo

El cómo se usa está en `README.md`; acá van las reglas.

- **Las tomas son del juego de verdad.** La cámara, la luz de relleno y la exposición se ponen para la toma; el juego no
  se toca para que la toma salga (si algo del juego se ve mal, se arregla en el juego).
- **Una toma nueva** es un archivo en `promo/tomas/` con `// TOMA · título — qué es…` en la primera línea y
  `// SALE: a, b` (sus carpetas en `.work/tomas`): aparece sola en el panel.
- **Un video nuevo** es un `promo/videos/<video>.json`; el código no cambia. Los cortes apuntan a cuadros de las tomas:
  antes de elegirlos, mirar la hoja de contacto de la toma en el panel.
- **Cada cámara se dibuja justo antes de su captura.** Con varias cámaras por cuadro, capturar después del dibujo del
  juego devolvía la imagen de la cámara anterior (pasó con la persecución: `frente` salía igual a `cara`).
- **Antes de dar una toma por buena, mirar su hoja**, no el registro: en la persecución, los números decían que todo
  estaba bien y las tres cámaras mostraban lo mismo.
- **Lo grabado no va en git** (`promo/.work/`, `promo/out/`).
- El servidor del juego lo enciende el panel aparte (sigue si el panel se cierra).
- **Las pruebas viven en `pruebas/`** (se movieron de `game/scripts/` el 2026-10-30): importan el motor con
  `../../src/…` (y los experimentos con `../../../src/…`). Una prueba nueva entra en `NIVELES` de `pruebas/probar.mjs` y
  aparece sola en el panel.
- **Las pruebas se corren con `pruebas/probar.mjs`, nunca de a una en un bucle** (2026-12-07): reparte por núcleos, memoria y
  navegadores, y cada prueba lee sus ciudades de la caché en disco (`pruebas/plano-cache.mjs`; generar una tarda 6,5 a 8 s).
  - Lo del día a día: `node harness/pruebas/probar.mjs --afectadas --seguir`, sólo las pruebas que importan algo de lo que cambió.
    Agregá `=HEAD~1` para incluir lo del último commit y `--con3d` para las del navegador.
  - Una sola, a mano y con caché: `node --import ./harness/pruebas/registrar-cache.mjs harness/pruebas/validar-x.mjs`.
  - Para comparar sin la caché: `PLANO_CACHE=0`, o `--sin-cache` en el lanzador.
  - **Navegadores:**
    - Corren de a 4 (`--navegadores=N`) y se lanzan primero, porque son el camino más largo. Si se ponen detrás, las del plano les quitan
      los núcleos.
    - Cada uno arranca con la ciudad ya guardada en IndexedDB (`pruebas/.perfil-navegador`, plantilla). `PERFIL_NAV=0` la apaga.
    - Dibujan con la tarjeta de video (Vulkan); por software serían menos de 1 cuadro por segundo.
- **Los ganchos de prueba del juego no se sacan** (`window.__demo`, `?lab=1`, `?prueba=edificio`): los usan el nivel 10
  y las tomas; sólo existen en desarrollo.
