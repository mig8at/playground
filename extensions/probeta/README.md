# Probeta v0 · extensión de Chrome

Pruebas a mano del **onboarding** del wizard en **cualquier ambiente** de Creditop (local, dev, qa, staging, lab), con
las centrales dictadas en **Mimic**. Es la versión nueva de la Probeta de `harness/extension`, y se separó de ella:

- **No usa la base de datos** ni el panel del harness ni ninguna herramienta local. Habla sólo con Mimic.
- **Reconoce el ambiente por la URL** (`lib/environment.js`): el mismo wizard con otro prefijo o subdominio es otro
  ambiente (`originaciones-qa.dev.creditop.com` → qa; `localhost:5174` → local). En producción no dicta ni rellena.
- **Recuerda** las personas que usó, por ambiente, en `chrome.storage.local` (la caché): cédula, celular, solicitud y
  la pantalla donde quedó.

## Qué hace (v0)

| | |
|---|---|
| Persona | cédula de pruebas (`2997` + 6 dígitos) que no repite las de la caché, celular, correo, monto y expedición. Mimic contesta con JUAN CARLOS PEREZ GOMEZ |
| Centrales | cuatro tarjetas: Ágil Data, Mareigua, TusDatos y Experian, que arrancan **de fábrica**: lo que Mimic contesta sin dictado (su happy path), con esos valores a la vista en gris (Experian: score 826, 5 consultas, 0 en mora, 0 negativos; Ágil Data: 11 aportes entre 1.246.667 y 3.880.081). Tocar una la abre (queda resaltada) con qué contesta —responde · sin aportes · falla, un dictado en `/api/dictations/{proveedor}/{cédula}`— y sus valores. Lo que se cambia queda marcado «cambiado» y es **lo único que se dicta** (`PUT /api/profiles/{cédula}`); «Volver a fábrica» lo borra. En Ágil Data, cambiar el ingreso, los meses o la ocupación manda los tres (los no tocados con su valor de fábrica; el ingreso, 3.451.000), porque Mimic sólo arma la historia con perfil si trae ingreso. Mareigua y TusDatos no tienen valores: contestan la persona de arriba. Tocarla otra vez la cierra |
| Nueva solicitud | persona nueva, dicta en Mimic y lleva la pestaña a `/<flujo>/<sucursal>/solicitar?amount=…` |
| Rellenar | escribe la persona en la pantalla; el OTP lo acepta Mimic con cualquier código. Con el interruptor **Auto** (dentro del botón, a la derecha) prendido, cada pantalla del wizard que termina de cargar y tiene algo que rellenar se rellena sola, sin tocar el botón, durante todo el flujo; abajo dice qué pantalla rellenó, cuántos campos y a qué hora. El interruptor se recuerda entre aperturas del panel. Nunca aprieta «Continuar»: avanzar lo hace la persona |
| Recorrido | las pantallas por las que pasó la pestaña, con su hora (sale de la URL) |
| Mimic | lo que el backend le preguntó a Mimic por esa cédula y quién contestó (perfil, dictado, happy path) |
| Caché | las personas recientes del ambiente, para retomarlas |

**Apagado en v0**, para después: todo lo que leía o escribía la base (la pestaña Base, documentos, voucher,
categorías, aprobar la identidad como el admin). Después de onboarding siguen preaprobados y CreditopX.

## Pocas palabras

El panel lleva el mínimo de texto (decisión de Miguel, 2026-12-17): lo normal no se nombra —sin «fábrica» ni «default»:
las centrales arrancan con lo que Mimic contesta sin dictado y se ve neutro— y lo que cambió se marca con color (violeta lo
cambiado, amarillo «sin aportes», rojo «falla»). Sin notas ni descripciones; ↺ deshace lo de una central.

## Colores y tema

Usa los colores de Mimic (`mimic-service/ui/theme.css`): el violeta Creditop y el verde de la marca, en claro y en
oscuro. El botón de sol y luna, arriba a la derecha, cambia el tema y lo recuerda (`probeta.theme`); sin elegir, sigue al
sistema (`theme.js`, que corre antes de pintar).

## Estado

Prototipo visual. Las vistas se miran sin Chrome ni Mimic con datos de ejemplo: abrí
`sidepanel.html?preview=<estado>` (`no-wizard`, `start`, `in-progress`, `auto-fill`, `central-agildata`, `central-dictated`, `central-mareigua`, `centrals`, `mimic`, `cache`, `prod`;
`preview.js`). La conexión con la pestaña y con Mimic se hace cuando las vistas estén aprobadas.

## Cargarla

`chrome://extensions` → Modo de desarrollador → Cargar descomprimida → esta carpeta. Antes, quitar la Probeta vieja
(`harness/extension`) para no tener dos con el mismo nombre.
