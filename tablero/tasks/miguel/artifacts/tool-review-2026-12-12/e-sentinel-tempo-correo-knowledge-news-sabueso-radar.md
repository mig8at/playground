# Revisión tanda E — herramientas de fondo y vigías

Revisado el 2026-12-12 (sábado) entre las 16:58 y las 17:10. Todo fue de sólo lectura: no se editó el repo, no se
reinició ni se instaló nada y no se gastó ningún modelo. Las mediciones se tomaron con un tope de 90 s (perl `alarm`;
macOS no trae `timeout` ni `gtimeout`). Las salidas crudas están en `/private/tmp/claude-501/s/650189095689/scratchpad/E/out/`.

## Resumen de mediciones

| comando | tiempo | resultado |
|---|---|---|
| `bin/sentinel help` | 1,53 s (compiló) | ok |
| `bin/sentinel now` | 0,29 s | ok, 58 líneas (5 KB) |
| `bin/sentinel now --json` | 0,29 s | ok, **9.689 líneas / 163 KB** |
| `bin/sentinel verdict` | 0,22 s | ok: el dictamen del **11/12** (sábado: sin dictamen hoy, y la salida no lo dice) |
| `bin/sentinel day` | 0,47 s | ok, 20 tramos fuera de lo normal |
| `bin/sentinel stages` | 0,34 s | ok |
| `bin/sentinel month` | 5,89 s | ok (lee prod por Redash) |
| `bin/tempo help` | 0,99 s (compiló) | ok |
| `bin/tempo metrics` · `events` · `status` · `rules` | 0,02–0,08 s | ok |
| `bin/tempo events --type first_sale --n 5` | 0,05 s | ok, pero **sin fecha** y sin orden cronológico |
| `bin/correo help` · `list` · `watches` | 0,04 s | ok |
| `bin/correo latest vtex` (texto · `--json`) | 1,00 s · 1,28 s | ok (va a Gmail para ver quién escribió último en el hilo) |
| `bin/knowledge help` · `status` · `runs` · `run` · `sections 75` | 0,02–0,07 s | ok: la corrida #75 frenada desde el 11/12 16:54 |
| `bin/sabueso help` · `list` · `sectors` · `list --json` | 0,02–0,73 s | ok |
| `bin/sabueso bogus` | 0,04 s | rc=2, con mensaje claro |
| `bin/cockpit status` | 0,03 s | las 7 apps de la tanda arriba |
| `go run ./radar/server -view usage\|drift\|friction` | 0,45–0,89 s | ok |
| `go test -count=1` (radar, sabueso, correo, tempo, knowledge-flow, news, sentinel) | 3,41 s | todo `ok` |

**Los servicios de fondo** (`launchctl list` + `lsof -sTCP:LISTEN`): sentinel (pid 67102, desde el 09/12 08:33), tempo
(23036, desde el **30/11**), correo (55006, desde el 10/12 16:42) y knowledge (47913, desde el 10/12 17:35). Los cuatro
tienen su puerto. **News y Sabueso no tienen LaunchAgent**: viven sólo mientras Cockpit los tiene abiertos.

## Hallazgos que cruzan varias herramientas

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| X1 | **Un binario de fondo viejo no lo detecta nadie.** El LaunchAgent corre el binario que compiló `make *-install`. `bin/cockpit doctor` dice «corre (pid …)» y nada más. Sentinel corre el código del 09/12 08:33 y le faltan 5 commits de `sentinel/server` (d7431186c, 89b49f00f, 2882df1b4, f7eed264d, a8ead0db6); sus `main.go` y `forecast.go` son más nuevos que el binario. Arreglo: que `doctor` compare el mtime del binario contra `find <tool>/server connectors lib -name '*.go' -newer` (lo mismo que ya hace `bin/sentinel`) y avise «reinstalá». | riesgo | alto | S | `ps -o lstart= -p 67102` → 9/12 08:33; `find sentinel/server -newer sentinel/bin/sentinel` → main.go, forecast.go; doctor.json: `sentinel · ok · corre (pid 67102)` |
| X2 | **La doc dice «Claude por defecto» como modelo de fondo, y es Gemini por AI Studio desde el 2026-11-24.** Pasa en tres herramientas, y Knowledge además se contradice dentro de su propio archivo. | doc desfasada | medio | S | `sentinel/CLAUDE.md:329`, `news/CLAUDE.md:202`, `knowledge-flow/CLAUDE.md:92` contra `lib/background/background.go:3` y `knowledge-flow/server/model.go:175` (`const knowledgeModel = "aistudio"`); el dictamen dice «(aistudio, 11/12 08:13)» |
| X3 | **Tres vigías comparten el cupo diario de AI Studio (gemini-4-hydrogen), y nadie lo reparte.** Sentinel (dictamen 7:30, informe 8:30 de ~274 mil a 453 mil tokens, hasta 8 «por qué» al día), Knowledge (triaje en paquetes de ~190 mil tokens) y News (2 preguntas cada 6 h). Si uno se pasa, frena a los otros. | riesgo | medio | M | `sentinel.log`: 14 «cupo diario/en pausa/Quota exceeded» (6 el 10/12, 2 el 11/12) y 6 «permission denied»; `news/.data/weeks/2026-W50.json` → `writeError: los papers: aistudio … permission denied` |
| X4 | **El mismo `claudeBinary`/`askClaude` (`claude -p`) está copiado en 5 lugares.** Va a `lib/` (por ejemplo `lib/claude`). | duplicado | bajo | S | `correo/server/digest.go:263-322`, `sabueso/server/contact.go:137`, `goldfish/review/claude.go`, `minutes/summarize.go`, `jarvis/cli/ask.go` |
| X5 | **El envoltorio «compilar si cambió» de `bin/<tool>` está copiado en 13 scripts.** | duplicado | bajo | S | `grep -l 'go build -o "$tmp"' bin/*` → chat, cockpit, correo, jarvis, knowledge, minutes, models, pg, point, repos, sabueso, sentinel, tempo |
| X6 | **La salida de los CLI va en español** (sentinel, tempo, correo, sabueso). La regla pide inglés para «lo que imprime un CLI». Knowledge cumple, pero mezcla: «STALE…» y después «waiting: la corrida #75 frenó…». Es deuda conocida y conviene decidirla de una vez. | doc desfasada | bajo | M | `tools/CLAUDE.md:92-93`; salidas de `help` en `E/out/*_help.out` |

## Sentinel

Qué hace: el vigía de producción. Guarda Redash y Loki de prod en bloques de 5 minutos y dice qué se salió de lo normal
por entidad, comercio, servicio, etapa, proveedor y despliegue. Corre de fondo (LaunchAgent) y por consola con `bin/sentinel`.

Medición: `now` 0,29 s · `now --json` 0,29 s (163 KB) · `verdict` 0,22 s · `day` 0,47 s · `stages` 0,34 s · `month`
5,89 s · `go test` ok. Lo guardado está al día (16:56 al medir). El log tuvo cortes: «No miró 15 h» (11/12 18:02 → 12/12 09:35)
y «No miró 102 min».

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **El binario de fondo está atrasado 5 commits** (ver X1). Hoy pesa poco, porque los cambios son de los flags `-forecaster`/`-chronos`, que la API no usa, pero el patrón es el riesgo. | riesgo | medio | S | X1 |
| 2 | **`now --json` es enorme para un agente: 163 KB (~40 mil tokens) contra 5 KB del texto.** `apps` pesa 48 KB y `following` 26 KB, con las curvas enteras. La doc dice que «es lo que se le pasa a un agente para que resuma». Hace falta `--brief`, o que `--json` mande sólo el resumen (sin series) salvo que se pida `--full`. | lento | alto | S | `E/out/s_nowjson.out`; por clave: apps 48.030 B, following 26.295 B, attention 1.349 B |
| 3 | **En «Lo que seguís» se mezclan entidades y comercios sin rótulo.** CREDIMOVIL sale dos veces (entidad y comercio) y no se sabe cuál es cuál. | CLI que falta | medio | S | `E/out/s_now.out`: «CREDIMOVIL — 0 en las últimas 24 horas» y «CREDIMOVIL — entraron 0 en las últimas 6 horas»; `.data/following.json` tiene `lender:*` y `merchant:*` juntos |
| 4 | **`verdict` en fin de semana muestra el de ayer sin decir que hoy no toca.** Un agente lo puede leer como el de hoy. | doc desfasada | bajo | S | `bin/sentinel verdict` el sábado 12/12 → «Dictamen del 2026-12-11»; `server/verdict.go:186` (sin dictamen sábado ni domingo) |
| 5 | **El dictamen trae marcadores sin resolver** que el modelo deja tal cual: un comando que no se puede correr. Se podría validar con la tabla de ids, como ya hace `validateView`. | roto | bajo | S | `E/out/s_verdict.out`: «`bin/sentinel signal reject:<id>`» |
| 6 | **El título de la sección del pronóstico quedó viejo**: dice «Chronos-2, en modo sombra», y el de por defecto es Timestral-209M (Chronos-3 se borró). | doc desfasada | bajo | S | `sentinel/CLAUDE.md:479`; commits d7431186c, f7eed264d |
| 7 | **La doc dice «guarda cuatro semanas», pero hay 60 días en disco (28 MB), desde el 2026-10-14.** O se poda, o la doc dice que no se poda. | doc desfasada | bajo | S | `ls sentinel/.data/*.json` → 60 archivos; `du -sh .data` → 28M; `sentinel/CLAUDE.md:3-4` |
| 8 | **El CLAUDE.md tiene 589 líneas (57 KB)**: la consola está en las líneas 22-45 y lo demás es historia medida. A un agente le serviría un «para un agente» de 20 líneas arriba y la historia aparte. | doc desfasada | medio | M | `wc -c sentinel/CLAUDE.md` → 56.621 |

Arreglos triviales y seguros: renombrar el título de la sección del pronóstico (`sentinel/CLAUDE.md:479`); cambiar en `:329`
«Claude por defecto» por «AI Studio por defecto»; que `verdict` imprima «(fin de semana: no hay dictamen hoy)» cuando la
fecha no es la de hoy.

## Tempo

Qué hace: el motor de la pantalla de notificaciones. Trae de prod, por Redash, unas 20 fuentes a memoria (cada 1 a 360
minutos) y calcula métricas, hitos y reglas. Corre de fondo y por consola con `bin/tempo`.

Medición: `metrics` 0,08 s · `events` 0,02 s · `status` 0,07 s (20 fuentes sanas; la más lenta, «hitos del
crecimiento», 15,3 s) · `rules` 0,02 s («Sin reglas») · `go test` ok. El binario de fondo es del 30/11, pero no hubo
cambios de `tempo/server` desde entonces: está al día. En el log, ~40 errores `POST /api/query_results` por fuente
(cortes de red) y ningún error lógico.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **El CLAUDE.md pesa 121 KB y el 95 % trata de los paneles LED** (líneas 48–1206, 115 KB). No entra en una sola lectura de 25 mil tokens. Lo del motor y la consola (`bin/tempo`, líneas 1215-1225) queda al final. Conviene partirlo: `tempo/CLAUDE.md` (motor, CLI, fondo) y `tempo/panels.md`. | doc desfasada | alto | M | `wc -c tempo/CLAUDE.md` → 121.103; `awk 'NR>=48&&NR<1207'` → 115.050 B |
| 2 | **Código muerto en la interfaz: el formulario de reglas sigue en el script aunque la sección se sacó el 2026-11-27.** `addRule`, `setEnabled`, `removeRule`, `ruleMeta`, `form`, `adding`, `formError`, `needsWho`, `ruleId` y la ruta `#/rules/<id>`: ninguno aparece en el `<template>`. | muerto | bajo | S | `tempo/src/App.vue:7,25,515,521,528-530,569-597`; `sed -n '675,$p' App.vue \| grep addRule\|ruleMeta…` → nada |
| 3 | **«Lo que NO es: no persiste la memoria» ya no es cierto**: los momentos de los hitos y los días de solicitudes se guardan en disco. | doc desfasada | medio | S | `tempo/CLAUDE.md:1230` contra `server/moments_store.go:3-8` (`tempo/.data/milestone-moments.json`) y `server/day_memory.go:176` («del disco») |
| 4 | **«Cómo está construido» nombra 6 de los 39 archivos del servidor** y le atribuye a la interfaz una sección «reglas» que ya no existe. | doc desfasada | bajo | S | `tempo/CLAUDE.md:1233-1243`; `ls tempo/server` → 39 `.go` |
| 5 | **`events` no muestra la fecha**: con `--type first_sale` mezcla días distintos y no se ven en orden (14:25, 15:43, 17:16, 17:20, 13:53). Un agente no puede saber cuándo fue. Hace falta la fecha cuando el evento no es de hoy. | CLI que falta | medio | S | `bin/tempo events --type first_sale --n 5` → `E/out/t_events_fs.out` |
| 6 | **Duplica lo que lee Sentinel**: los dos consultan en Redash las solicitudes y ventas de hoy y del mes, cada uno con su número (Tempo: mes 11.975 / 1.672; Sentinel: 11.949 / 1.674, al mismo tiempo). Son dos verdades para el mismo dato y dos cargas a Redash: Tempo hace ~3 consultas por minuto (2 fuentes de 1 min, 2 de 5 min y 6 de 10 min). Al menos hay que documentar cuál manda. | duplicado | medio | M | `bin/tempo metrics` contra `bin/sentinel month`; `bin/tempo status` (los ritmos de cada fuente) |
| 7 | **`goal`, `refresh` y `watch` faltan en la tabla de la consola de la doc**, y `goal` mueve los paneles de meta. | doc desfasada | bajo | S | `bin/tempo help` contra `tempo/CLAUDE.md:1215-1225` |

Arreglos triviales y seguros: borrar el bloque de reglas sin usar de `tempo/src/App.vue` (y verificar con `make ui-shot APP=tempo`);
corregir `tempo/CLAUDE.md:1230` y `:1243`; sumar `goal` a la tabla de la consola.

## Correo

Qué hace: sigue en Gmail los remitentes que importan (Shopify, VTEX), avisa por macOS y muestra los hilos como un chat
en español, con desglose y traducción por `claude -p`. Corre de fondo (LaunchAgent) y por consola con `bin/correo`.

Medición: `list` 0,04 s · `watches` 0,04 s · `latest vtex` 1,00 s (texto) y 1,28 s (`--json`): VTEX está «por
responder» desde el 09/12 18:27 · `go test` ok. Log: **1.306 errores «Shopify: Gmail: HTTP 401»** del 14/11 al 07/12
(de 4 a 183 por día). Desde el 07/12 no hay más, sólo cortes de red de noche.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Un error en el primer seguimiento corta la pasada entera: VTEX no se lee si Shopify falla.** `read` hace `return` en el primer `Search` que falla, en vez de anotar el error y seguir con el siguiente. Durante los 401 sólo se ven 4 errores de VTEX contra 1.306 de Shopify: casi nunca se llegaba a leer VTEX, y «no llegó nada» se lee igual que «no contestaron». | roto | alto | S | `correo/server/main.go:88-91` (`return fmt.Errorf("%s: %w", w.Name, err)`); `correo.log`: 1.306 «Shopify: … 401» contra 4 «VTEX:» |
| 2 | **Un error de lectura que dura no avisa a nadie**: queda en `lastErr` y se ve en el CLI («⚠ …»), pero no sale un aviso. Fueron 23 días de 401 intermitentes. Hace falta un aviso por `lib/notice` cuando falla N pasadas seguidas. | riesgo | medio | S | `correo/server/main.go:72-76` (sólo guarda `lastErr`); `cli.go:463-464` (sólo lo muestra) |
| 3 | **El CLAUDE.md raíz pone `bin/correo digest` como «sólo lectura», pero gasta el asiento del plan** (`claude -p` con sonnet). Además, la traducción corre sola de fondo (`go a.translate.work`, con haiku) y al entrar al chat se arman desgloses (`warm`, 2 a la vez, de 20 a 45 s cada uno). Es costo invisible para un agente. | riesgo | medio | S | `CLAUDE.md:149`; `correo/server/digest.go:255-260,292`; `translate.go:60-65`; `main.go:364`; `chat_api.go:291-294` |
| 4 | **Usa `claude -p` directo y no el modelo de fondo**, a diferencia de Sentinel, Knowledge y News. Está decidido («se eligió sobre el modelo de fondo», `translate.go:9`), pero entonces Cockpit → Modelo no lo controla y la pausa de AI Studio no lo frena. Basta documentarlo en la tabla raíz. | doc desfasada | bajo | S | `correo/server/translate.go:8-9` |
| 5 | **El desglose de fondo murió por `signal: killed`** (claude -p) y no hay reintento visible. | roto | bajo | S | `correo.log` 11/12 13:58 «el desglose de fondo de 1a1d6337827b4ad0 no salió: claude -p: signal: killed» |

Arreglos triviales y seguros: en `read`, juntar los errores por seguimiento (`errors.Join`) y seguir con el siguiente en
vez de `return`; en `CLAUDE.md:149`, decir que `digest` y `chat` gastan el asiento de Claude.

## Knowledge (knowledge-flow)

Qué hace: vigila que `knowledge/` siga a `main`: cada 30 minutos trae los clones y, si una fuente cambió, corre 10 pasos
(triaje, código, segunda mirada, verificación) con Gemini por AI Studio, aplica y commitea. Corre de fondo y por consola con
`bin/knowledge`.

Medición: `status` 0,07 s → «STALE: 13 of 1750 sources … NEEDS YOU: run #75 stopped» · `runs` 0,03 s · `run` 0,02 s
(muy bueno: dice qué la frenó y los comandos que siguen) · `sections 75` 0,05 s → 1 UNDECIDED,
`admin-panel#escrituras-que-no-piden-permiso` · `go test` ok. Historia de 59 corridas: 33 passed, **20 stopped**, 6
failed.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Una sola sección «sin decidir» frena la corrida entera y deja vieja la biblioteca hasta que alguien la mira.** Pasó en 14 de los 20 frenos. En los recientes casi siempre fue 1 o 2 secciones (#75: 1, #74: 2, #70: 2, #67: 2). La #75 espera desde el 11/12 16:54, con 22 secciones resueltas que no se aplican. Propuesta: aplicar y sellar sólo las fuentes de las secciones decididas, y dejar sin sellar las de la indecisa (así no se «sella algo que nadie verificó»). | lento | alto | M | agregado de `knowledge-flow/.data/runs/*/run.json`: 14 × «stopped en Juntar veredictos»; `bin/knowledge run 75` → «22 siguen ciertas · 2 cambian · 1 sin decidir» |
| 2 | **La copia de Cockpit reintenta el puerto cada 30 s y lo anota cada vez: 18.248 líneas (2,2 MB) de «address already in use».** Reimplementa el bucle en vez de usar `launchagent.Listen`, que espera callado y toma el relevo en 3 s, como hacen Sentinel, Tempo, Correo y News. | duplicado | medio | S | `knowledge-flow/server/main.go:198-200`; `lib/launchagent/launchagent.go` (`Listen`); `grep -c 'address already in use' ~/Library/Logs/cockpit-knowledge.log` → 18.248 |
| 3 | **La doc se contradice sobre el modelo**: «SIEMPRE Gemini por AI Studio» contra «El modelo es el de segundo plano (`lib/background`: Claude por defecto…)». En §«De fondo» dice que necesita la sesión de `playground login` «(el modelo)», y eso era el puente de Claude. | doc desfasada | medio | S | `knowledge-flow/CLAUDE.md:92` y `:128` contra `server/model.go:175` |
| 4 | **La segunda mirada a ciegas cuesta mucho y rescata poco**: mediana de 65 s (una de 11 h, esperando al modelo) y, desde la #40, 7 rescates sobre ~1.060 confirmadas (las #41, #69, #70 y #71). Gasta cupo de AI Studio compartido (X3). Se podría correr sólo sobre lo descartado por símbolo, o con un tope de tamaño. | lento | bajo | M | agregado de `run.json`: «Segunda mirada» n=53, med=65 s, max=41.073 s; resúmenes «N confirmadas · K que el triaje había descartado y sí cambian» |
| 5 | **`status` mezcla idiomas**: los rótulos van en inglés y los motivos en español. El CLAUDE.md lo permite («los datos de la corrida, como están»), pero el motivo lo escribe el propio código (`frenó en «…»`). | doc desfasada | bajo | S | `E/out/k_status.out` |

Arreglos triviales y seguros: cambiar `net.Listen` + `log` cada 30 s por `launchagent.Listen("knowledge-flow", *serve)`
(`main.go:198`); corregir `knowledge-flow/CLAUDE.md:92` y `:128`.

## News

Qué hace: lo nuevo de Hugging Face cada semana (tendencia, modelos nuevos, papers), con textos del modelo de fondo, y la
lista de modelos instalados en la máquina (compartida con `bin/models`). Sólo corre mientras Cockpit lo tiene abierto (:5241).

Medición: no tiene CLI. Lo guardado: W47 (por claude), W48 (última vez el **26/11**, sin traer el 27-29), W49
(**rellenada tarde, el 10/12**, `late: true`), W50 (al día, 16:24, pero con `writeError` en los papers) · `go test` ok.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **No tiene LaunchAgent, así que hay semanas con huecos.** La doc dice «cada 6 horas mientras el servidor corre», y el servidor sólo corre si Cockpit abrió News. La W48 no se trajo después del 26/11 y la W49 entera se rellenó a mano el 10/12. Ya usa `launchagent.Listen`: le falta `-install` y `make news-install`, como a las demás. | riesgo | medio | S | `launchctl list` sin `news`; `Makefile:455` (sólo `news:`); `news/server/main.go:143`; `news/.data/weeks/*.json` (`fetched`, `late`) |
| 2 | **Los papers de la W50 no se tradujeron: AI Studio devolvió «permission denied»**, y el pie de la interfaz es el único lugar que lo dice. | roto | bajo | S | `news/.data/weeks/2026-W50.json` → `writeError: "los papers: aistudio: exit status 1: … permission denied"` |
| 3 | **No hay `bin/news`**: un agente no puede contestar «¿qué salió esta semana?» sin la interfaz o sin leer el JSON. La API ya expone `GET /api/weeks` y `/api/weeks/{key}`, y faltaría un `bin/news week [--json]`. | CLI que falta | medio | S | `news/server/main.go:350,376`; `ls bin` sin news |
| 4 | **La doc dice «Claude en el Bedrock de Creditop por defecto»** (ver X2), y la W48-W50 dicen `writtenBy: aistudio`. | doc desfasada | bajo | S | `news/CLAUDE.md:202` |

Arreglos triviales y seguros: corregir `news/CLAUDE.md:202`.

## Sabueso

Qué hace: encuentra comercios que no trabajan con Creditop (en el registro mercantil en Colombia, con Claude en Perú),
consigue su canal de contacto y lleva la relación. Es interactivo: corre sólo en Cockpit (:5245) y se maneja con `bin/sabueso`.

Medición: `list` 0,02 s → 3 comercios (los 3 «prospect», 2 de Perú) · `sectors` 0,03 s · `help` 0,73 s (compiló) ·
`bogus` rc=2 · `go test` ok. `state.json` no cambia desde el 30/11: se usa poco.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **Motos y Carros muestran el mismo volumen (434 desembolsos en 180 días)**, porque los dos se cruzan con la industria «Movilidad» de Creditop. El número que justifica un sector está inflado o repetido. | roto | medio | S | `bin/sabueso sectors`; `sabueso/server/fit.go:34-35` (los dos `Industry: "Movilidad"`); `server/sources.go:179-192` (agrupa por `ai.name`) |
| 2 | **Electrodomésticos y Hogar comparten el CIIU 4754**: buscar uno trae empresas del otro. | roto | bajo | S | `sabueso/server/fit.go:30-32` |
| 3 | **Salud depende de un nombre de industria con un espacio al final («Salud Capilar »)**: si alguien lo corrige en la base, el sector queda en 0 sin avisar. Además «Salud y estética» mide sólo lo capilar. | riesgo | bajo | S | `sabueso/server/fit.go:37` |
| 4 | **Sólo `list` y `message` aceptan `--json`**, y `list` sólo si `--json` es el primer argumento. `sectors`, `find`, `contact` y `people` imprimen sólo texto. | CLI que falta | bajo | S | `sabueso/cli/main.go:91` (`args[1] == "--json"`); `cli/message.go:66` |
| 5 | **Una lectura levanta el servidor**: `bin/sabueso list` corre `bin/cockpit ensure sabueso` si la API no contesta, y la API lee prod al arrancar. Está bien para Miguel, pero un agente que «sólo lista» arranca un servicio. Conviene un `--no-start`, o decirlo en la ayuda. | riesgo | bajo | S | `sabueso/cli/main.go:141-161` |
| 6 | **Lee prod con un `bin/pg sql` por proceso** en vez de importar `connectors/sql`, como hacen Sentinel y Tempo. | duplicado | bajo | S | `sabueso/server/sources.go:37` |

Arreglos triviales y seguros: aceptar `--json` en cualquier posición (`slices.Contains(args, "--json")`); sacar el espacio
de `"Salud Capilar "` y comparar con `strings.TrimSpace` (antes, comprobar el valor en prod).

## Radar

Qué hace: dice cómo se usan de verdad las herramientas, leyendo las transcripciones de Claude Code (`~/.claude/projects`),
el Makefile y git. Es sólo consola: `make radar-usage|friction|drift|session` (`go run ./radar/server`).

**¿Sigue vivo?** Sí. Es código vivo, pero no tiene dueño en la documentación: la interfaz salió el 2026-11-18 (commit
2e8142da2, «radar queda sólo como consola») y quedaron sus 4 targets de `make` (`Makefile:601-612`, con alias), el paquete
`radar/scan` con pruebas que pasan y su caché `radar/.cache/sessions.json` (18 MB, actualizada hoy). No tiene `CLAUDE.md`
y el `CLAUDE.md` raíz no lo menciona.

Medición: `usage` 0,89 s · `drift` 0,73 s · `friction` 0,45 s · `go test ./radar/...` ok. Cuenta «7 sesiones de my-tools ·
sin 120 corridas automáticas» en 30 días.

| # | Punto de mejora | Tipo | Impacto | Esfuerzo | Evidencia |
|---|---|---|---|---|---|
| 1 | **No ve los CLI `bin/<tool>`**: la vista de uso cuenta sólo `make …`, skills, subagentes, `pg …` y `mcp__…`. `bin/sentinel`, `bin/tempo`, `bin/correo`, `bin/knowledge`, `bin/bo`, `bin/cockpit` y `bin/jarvis` quedan afuera, aunque el CLAUDE.md raíz empuja justamente esos. Por eso la deriva da «200 targets sin ninguna llamada», `sentinel-now` incluido, que se usa como `bin/sentinel now`. Falta una sección «CLIs de bin/» (la clave ya sale como `sentinel` en `BashKeys`). | roto | alto | S | `radar/scan/views.go:97-99` (filtro `pg ` / `mcp__`); `radar/scan/transcripts.go:112-130`; `E/out/radar_drift.out:12` |
| 2 | **Los ejemplos imprimen comandos crudos, que pueden traer secretos.** El ejemplo de `pg sql` es un comando de `bin/jarvis` con un valor que parece una credencial (además, está mal atribuido). Hay que pasar los ejemplos por un filtro de secretos (el de `vault-guard`) o no mostrarlos por defecto. | riesgo | medio | S | `go run ./radar/server -view usage -json` → `other[0].example` |
| 3 | **No tiene `CLAUDE.md` y el raíz no lo nombra**: sólo se descubre por `make`. Hace falta una fila en la tabla «al tocar…», o un `radar/CLAUDE.md` corto. | doc desfasada | bajo | S | `ls radar` (sin CLAUDE.md); `grep -c radar CLAUDE.md` → 0 |
| 4 | **Sin `bin/radar`**: cada llamada es un `go run` (~0,5–0,9 s con caché de compilación). Es poco, pero rompe el patrón del resto. | CLI que falta | bajo | S | `Makefile:604` |

Arreglos triviales y seguros: agregar al filtro `other` de `views.go:97-99` los programas que vienen de `bin/` del repo, y
recortar o enmascarar `example` en la salida de texto.

## Lo que no se pudo verificar

- Si Sentinel lee Loki de prod sin la VPN: `bin/cockpit doctor` decía «VPN prod: off» mientras lo guardado estaba al día (16:56). No lo investigué.
- La causa de los 401 intermitentes de Gmail en Correo (¿la renovación del token?): ya no pasan desde el 07/12.
- No corrí nada que gaste modelo (`why`, `verdict --make`, `digest`, `chat`) ni que escriba (`knowledge decide/resume/look`, `tempo rule`, `sabueso hunt/contact/people`).
