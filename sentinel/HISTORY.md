# sentinel — la historia medida

Lo que se midió al crear o cambiar cada pieza de Sentinel: los backtests, los primeros informes, los casos que dieron
origen a una regla y las comparaciones de los modelos de pronóstico. Salió de [`CLAUDE.md`](CLAUDE.md) el 2026-12-12,
sin cambiar el texto (los fragmentos que estaban en medio de un párrafo quedan como viñetas). Cómo funciona HOY: el
`CLAUDE.md`; cada sección de acá tiene el mismo título que la suya allá. Las cifras son de su fecha: no son el estado
de hoy.

## Los errores por etapa (`server/stages.go`)

- **Cobertura al crearlo**, sobre los ~240 mensajes conocidos de 7 días: el 83 % del volumen con etapa antes de mapear
  lo HTTP. Lo grande que quedaba eran los `http_exception_rendering` de legacy-application: 404 de escáneres que buscan
  `.env` o `terraform.tfstate`, 429 de `/welli/webhook` y archivos viejos del panel; tienen su etapa, «Pedidos HTTP
  rechazados», que va antes que las palabras (la URL de un 403 del panel dice «centrales-de-riesgo»).
- **Cuánto avisan** (las etapas): Backtest del 19 al 26/11/2026 (`-backtest 7 -signals 'stage:*'`), contra las demás alertas de la misma hora: de 8 alertas, 3 no las habría dado ninguna otra señal (dos de Plataforma tras un despliegue, que el techo de errores del servicio dejaba pasar: el 23/11, tras legacy-application v1.2.19, 168 contra 0) y 5 coincidían con una que ya existía (ahí lo que suma es nombrar la etapa).
- **La compuerta de solicitudes** (`stageGate`): Nació de la alerta del pagaré del 22/11/2026: 20 errores contra 0 que eran 20 reintentos de UNA solicitud (la 637606, un cupo rotativo de Credi Free sin número de contrato, que siguió en 10 «Pendiente de autorización»); un caso trabado, no una caída. Con la compuerta, esa alerta no sale y las otras siguen.
- **El porqué de una alerta con las etapas**: Medido el 26/11/2026 con Gemini por la web: el de Plataforma nombró la columna (`c.min_fee_number`), lo ató al despliegue y dijo que no toca solicitudes; el de la entidad vio que el aumento venía de antes del despliegue de las 12:14 y apuntó a las credenciales de preapprovals-service, con una solicitud para mirar. ~25 s cada uno.

## La memoria y el informe del día (`server/digest.go`)

- **El informe base del mes** (26/11/2026, `--since 2026-10-29`): ~453 mil tokens (916 KB de código de 20 despliegues,
  580 KB de resúmenes con los casos de #tech-ops), 4 min. Recorrió el mes semana por semana (encontró, con el archivo,
  el desbordamiento de `next_payment_guarantee` que el 30/10 dejó 5.714 créditos sin causar) y cruzó #tech-ops con
  Sentinel: confirmó con un caso la falla de credenciales de Brilla y listó las BRECHAS CIEGAS de Sentinel (15 casos de
  ADO «persona registrada previamente» con 1–15 errores por día medidos, 12 de enlaces de firma cerrados, 2 de Nequi
  sin actualizar —la trampa F-247—, 7 de registros con varios nombres). 21 de 21 rutas existen.
- **Los repos por tag** (`tagRepos`): Medido: preapprovals-service v0.1.23 se tagueó el 23/11 a las 19:46 y fallaba desde las 20:22.
- **Medido el 26/11/2026, el primer informe**: paquete de ~335 mil tokens (607 KB de código de 15 despliegues, 491 KB
  de resúmenes de 28 días), 3 min 13 s. Contra 6 hechos ya conocidos de la semana encontró solo 4 (el pico de Plataforma
  del 23/11 con sus columnas, el pagaré trabado de una sola solicitud, Credifamilia −38 % en el mes, la caída de toda la
  originación del 25/11 por la tarde), 1 a medias (Tripleten) y no vio el `starred` de ese mismo día porque el paquete
  llegaba hasta ayer: desde entonces lleva el resumen PARCIAL de hoy. Además vio lo que nadie había listado:
  preapprovals-service fallando el 23 y 24/11 (hasta 558 errores por hora), Meddipay inestable toda la semana, el
  desbloqueo de equipos diario con la trampa F-156, y el alza de rechazo de CreditopX explicada por cambios de política.
  15 de 15 rutas citadas existen; la vista citó 37 señales y ninguna se descartó.
- **Límite**: el código de preapprovals-service y merchant-api no entra, porque esos repos no están en la lista de
  despliegues (`make deploys`); Sentinel sólo conoce su última versión (las tarjetas de servicios). Por eso el informe no
  pudo explicar con un diff los errores de `failed to save workflow audit leg`. Resuelto el mismo día con `tagRepos`: el
  segundo informe (~418 mil tokens, 2 min 36 s) usó el código de preapprovals-service v0.1.23 (atribuyó como hipótesis
  los errores de Brilla al adaptador nuevo), corrigió en una sección «Rectificación» lo que el primero había dicho mal. La
  verificación marcó 1 de 7 rutas como inexistente, pero era de merchant-api, que la verificación no miraba: desde
  entonces busca en todos los repos cuyo código entra (`verifyRepos`).

## El mes a la fecha (`server/month.go`)

- **Por qué el mes** (idea de Miguel, 2026-11-26): Medido ese día, del 1 al 26 de noviembre contra el 1 al 26 de octubre: DENTIX 83 desembolsos contra 123 (−33 %), Crédito Directo 144 contra 194, Credifamilia 136 contra 220, todos sin una alerta; CrediPullman ×2 y Mario Hernández de 5 a 123.

## Los servicios en producción (`server/services.go`)

- **La señal de vida** (`liveness`): Así salió, el 2026-11-12, que customer-profiling-service y kyc-gateway-service no escriben nada desde el 11 y el 10 de noviembre.
- **Cero líneas no es normal**: Con 4 muestras de fin de semana la dispersión es tan ancha que el 14/11 dio «volvió a lo normal: escribió 0 líneas; lo normal es 798,5».
- **Errores por entidad** (`lerr:`), de preapprovals-service y de legacy-backend: En 7 días (medido el 2026-11-12), ~1.000 y ~1.800 errores con entidad, de unos 35.000.
- **`logsVersion`**: El paso de 2 a 18 servicios recargó 29 días en ~11 minutos, una vez.

## El rechazo de CreditopX y los cambios de política (`server/reject.go`)

- **El piso de la alerta** (100 ofertas): Backtest del 11 al 18/11/2026: con 30 ofertas como piso de la alerta daba 11, casi todas de madrugada con 34 a 46 ofertas; con 100, 4 (Refurbicredit sostenido en 24 % contra 12 % y CreditopX entero dos veces).
- Medido al crearlo (2026-11-18): el rechazo de CreditopX venía en 14–16 % a comienzos de noviembre y pasó a 20–25 % desde el 13, en varias entidades a la vez (Credi ASYCO, Dentix, Crédito Directo X LB, Credi Free, Refurbicredit); sólo Crédito Directo X LB tuvo un cambio de política ese día.

## La plata en juego (`server/stake.go`)

- **Lo desembolsado en 28 días**: Medido el 18/11/2026: $13.775 millones en 4.948 desembolsos; Addi 27 % y Welli 26 %.

## El dictamen y el porqué de una alerta (`server/verdict.go`)

- **Medido el 2026-11-18**: el dictamen salió 🟡 en ~30 s (Credifamilia con 21 errores contra 0, el pico de OTP de la
  mañana, el rechazo de CreditopX); los números que cité, comprobados contra `bin/sentinel now` y `day`. La primera versión
  ocupaba 40 renglones: se le puso tope de 12. El porqué de `lerr:24` en ~17 s, bien razonado (otras entidades a la vez,
  sin despliegue ni política, reglas quietas), pero llamó «techo» a los conteos por hora (2 a 7) cuando el techo era 12:
  por eso va como hipótesis.

## Los errores que no estaban (`server/messages.go`)

- **Los mensajes nuevos** (`newmsg:`): Medido el 18/11/2026: 187 mensajes distintos en 7 días (133 de legacy-backend), y pasada la siembra 0 o 1 por día se repiten 10 veces; el 16/11 fueron 6, entre ellos un `Connection refused` contra la base de producción (55 veces).

## De la señal al caso (`server/examples.go`)

- **Qué regla rechaza** (`bin/sentinel rules`): Medido el 18/11/2026 con 120 h: en CrediPullman «ingresos mensuales» pasó de 2,4 % a 10,3 % y «ocupación» de 1,7 % a 6,9 %.

## Las pantallas del wizard (`server/steps.go`, PostHog)

- La semana del 2026-11-05 al 12, las pantallas sumaron 7 avisos de alerta (3 del wizard entero, 4 de Pullman).

## Cómo avisa (`server/alerts.go`)

- **Un aviso que no sale no se pierde** (`Pending`): Del 14 al 18/11/2026 Sentinel estuvo mudo: macOS le quitó el permiso al avisador y 7 alertas quedaron sólo en `notices.jsonl`.
- **El hueco se mide por reloj** (`gapSince`): Del 14 al 17/11/2026 no miró 64 h sin decirlo.
- **El `-backtest` de los avisos**: La semana del 2026-11-05 al 11, con 2 servicios, 3 de alerta y 3 de «volvió a lo normal»; con los 18 servicios y su señal de vida (del 2026-11-05 al 12), 15 de alerta: las ráfagas de legacy-application, los errores nuevos de customer-service y messaging-service tras sus despliegues del 9 y 10, y los dos servicios que se callaron.

## El pronóstico (`server/forecast.go`, `forecast/`)

Hasta el 2026-12-12 esta sección del `CLAUDE.md` se llamaba «Chronos-2, en modo sombra». El texto, tal cual:

Un modelo de pronóstico de series (`amazon/chronos-2`, Apache 2.0, 478 MB), probado porque hace algo en lo que los
modelos de lenguaje no se especializan: dar el rango en que debería caer cada hora. **No decide nada**: `go run
./sentinel/server -chronos 7` pronostica cada hora de los últimos 7 días desde las 4 semanas anteriores y cruza lo
que habría marcado contra lo que marcó Sentinel (`-plain`, sin la covariable de fines de semana y festivos;
`-signals`, como el backtest; `-forecaster`, otro pronosticador: por defecto Timestral-209M, abajo). Chronos corría en la Mac (MPS) desde su venv, `~/.cache/my-tools/chronos/venv`
(`chronos-forecasting` 2.3.2, ~1,1 GB con torch); el modelo queda en la caché de Hugging Face. Sólo señales de CONTEO
(solicitudes, errores, líneas): las de tasa se evalúan como proporción. Con los mismos pisos de magnitud que las reglas.

Medido el 2026-11-18, 22 señales con ≥ 200 por día, 4.114 horas, ~1 min (28 s de modelo):

- **Calibra bien en las colas**: el 97 % de las horas cayó entre p2 y p98 (debería ~96 %); entre p10 y p90, 72 %
  (debería ~80 %).
- **No ve un servicio que se calla**: las 15 alertas de Sentinel de la semana (customer-profiling, kyc-gateway,
  form-service en 0 líneas) Chronos no las marcó. Aprende el silencio en horas y su rango baja a menos de cero. La regla
  `silence` de Sentinel es mejor para eso.
- **Ve ráfagas de errores que el techo de Sentinel deja pasar**: preapprovals-service con 168 errores el 11/11 a las
  18 h y 224 el 18/11 a las 17 h (lo normal a esa hora, 25 a 70; sólo el 3/11 llegó a 325, que es lo que sube el techo).
- **No sabe de festivos aunque se le diga**: con la covariable, el lunes festivo 16/11 a las 8 h dio 12 solicitudes
  contra 31 esperadas: alerta falsa, igual que un domingo. Sentinel, que compara con días comparables, no lo marcó.

Lectura: no reemplaza las reglas; podría sumar las ráfagas de errores que el techo esconde. Sin integrar a las pasadas.

**Timestral-5M contra Chronos-2** (`-forecaster timestral`, 2026-11-19): el pronosticador de Mistral de 5 M de parámetros
(`mistralai/Timestral-5M`; código de github.com/mistralai/timestral en `~/.cache/my-tools/timestral/.venv`; script
`forecast/timestral.py`, el mismo protocolo). Da 21 cuantiles fijos, así que las dos corridas usan desde entonces las mismas
bandas: alerta fuera de 1–99 %, «para mirar» fuera de 5–95 %. Mismos 7 días, 22 señales, 3.894 horas:

| | Timestral-5M | Chronos-2 |
|---|---|---|
| calibración p10–p90 (debería 80 %) · p5–p95 (90 %) | **81 % · 90 %** | 72 % · 85 % |
| alertas · «para mirar» | 10 · **49** | 10 · 68 |
| la alerta falsa del festivo del 16/11 a las 8 h | no la da | la da |
| tiempo | 12 s en CPU | 26 s en la GPU |

Los dos ven las mismas ráfagas de preapprovals-service (224 errores el 18/11 a las 17 h, 36 el 19/11 a las 3 h) y el pico
de errores del front (109 el 18/11), y ninguno ve un servicio que se calla. Timestral marcó la madrugada del festivo (2
solicitudes contra 7,7). Si algún día se integra un pronosticador, es éste: igual de útil, mejor calibrado y 24 veces más chico. **Desde el
2026-11-19 fue el de por defecto** (hasta el 2026-12-10, abajo) y Chronos-2 se borró de la Mac (Miguel: «si un
modelo supera al otro, se registra y se borra»): `-forecaster chronos` pide volver a armar su venv
(`~/.cache/my-tools/chronos/venv` con `chronos-forecasting`).

**Timestral-209M contra Timestral-5M** (`-forecaster timestral-209m`, 2026-12-10): el más grande de la familia, con la
misma librería y el mismo venv (el script recibe el modelo en el pedido). Sólo en CPU: la librería calcula en float64,
que la GPU de la Mac no soporta. Últimos 21 días, 23 señales, 11.822 horas, las mismas bandas:

| | Timestral-209M | Timestral-5M |
|---|---|---|
| calibración p10–p90 · p5–p95 | 84 % · 93 % | 83 % · 92 % |
| alertas · «para mirar» | 24 · **84** | 27 · 123 |
| de las de Sentinel, también marcó (alerta · para mirar) | 3 · 10 | 3 · 6 |
| tiempo (21 días) · tamaño | 8 min · 0,8 GB | **50 s · 21 MB** |

El 209M vio messaging-service callado el 26/11 a la 1 h (0 líneas contra 24 a 48, medido en Loki), que nadie marcó; se
le pasó la ráfaga de 434 errores de legacy-application del domingo 6/12 a las 12 h (lo normal, 2 a 4), que el 5M vio.
Ninguno ve un servicio callado por días ni el comercio 26 sin solicitudes de madrugada.

**Desde el 2026-12-10 el 209M es el de por defecto** (`-chronos 7` corre el 209M; decisión de Miguel) y el 5M se borró
de la Mac (20 MB; el venv es el mismo y queda). `-forecaster timestral` vuelve a bajar el 5M de Hugging Face.

**Chronos-3 contra Timestral-209M** (`-forecaster chronos3`, `forecast/chronos3.py`, 2026-12-10): `amazon/chronos-3-base`
con chronos-forecasting 3.0 en `~/.cache/my-tools/chronos3/.venv`, en CPU (en MPS falla por float64, como Timestral) y
con `cross_learning=False` (si no, cada ventana vería el dato real de la anterior en el mismo lote). Los mismos 7 días:
calibración 85 % · 93 % contra 84 % · 93 %, 6 alertas y 34 «para mirar» contra 4 y 38, y coinciden con Sentinel en lo
mismo. Vio dos horas sin líneas del autorizador de Cognito del backoffice (en Loki, entre horas con uso: parece poco
uso). 3,5 veces más lento (11 min contra 3). Sigue el 209M y Chronos-3 se borró de la Mac (Miguel): `-forecaster chronos3`
pide volver a armar su venv (`~/.cache/my-tools/chronos3/.venv` con `chronos-forecasting` 3.0).
