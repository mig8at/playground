# Ariete — plan de acción

> Nombre tentativo. Es el ariete que golpea nuestra propia muralla para ver si aguanta.
> Nace de la tarea #160 «Vulnerabilidades». Este documento es el plan; lo vigente está en `ariete/CLAUDE.md` y en la
> tarea #161.

## 1. Qué es, en una frase

Ariete es un **banco de pruebas de seguridad interno**. Corre contra el backend local de Creditop, encerrado sin
internet y con todos los proveedores en Mimic, una batería de pruebas que intentan romper las reglas que nuestro
sistema debe cumplir. Muestra en vivo, en Cockpit, qué está probando y qué encontró.

Convierte en herramienta lo que el 2026-12-20 hicimos a mano con scripts sueltos para validar los seis hallazgos de
la tarea #160: les da un catálogo, el contexto del negocio, un criterio para decidir si algo se rompió y evidencia
reproducible.

### Qué NO es

- **No corre contra dev, qa, staging ni prod.** Por construcción, solo toca el laboratorio local sellado (§2).
- **No es un fuzzer ciego.** Cada prueba sabe qué regla debería cumplirse. Solo reporta un hallazgo cuando esa regla
  se rompe de verdad, no cuando «respondió 200».
- **No es una pantalla con botones.** La maneja Claude por consola, o una corrida agendada. La interfaz solo narra.

## 2. El candado del laboratorio

Es la columna vertebral, y lo primero que se construye. Antes de cualquier prueba, Ariete verifica todo esto:

| condición | cómo se comprueba | qué se reutiliza |
|---|---|---|
| el ambiente es `local` | `E2E_TARGET` vale `local`, sin excepción ni perilla para cambiarlo | `harness/pkg/env.ts` |
| el sumidero `harness-egress` está arriba y en modo `seal` | el contenedor corre, el modo es `seal` y `seal_allow` no trae nada nuevo | `egressStatus()` en `harness/pkg/egress.ts` |
| el backend está enchufado al sumidero | `legacy-backend-laravel.test-1` está en `harness-egress-net` y su `resolv.conf` lleva la marca `# harness-egress` | `egressStatus()` |
| Mimic es el de la Mac | `.mimic.json` dice `local` y `whereTo()` da `local` para las variables del backend | `harness/pkg/mimic.ts` |
| la base es la local | el backend apunta al MySQL de Docker; el harness ya se niega si no | `harness/pkg/config.ts` |

- **Si falla cualquiera, Ariete no arranca** y dice exactamente qué falta y el comando que lo arregla
  (`make harness-egress CMD=seal`, `make harness-mimic USE=local`…).
- **No hay opción para saltarse el candado**, ni siquiera por variable de entorno. Es la diferencia con el harness, que
  sí tiene `HARNESS_EGRESS=0`.
- **El candado se mira durante la corrida, no solo al empezar.** Si el modo pasa a `watch` a mitad de camino, la
  campaña se detiene.
- **Una fuga es un hallazgo.** Al cerrar cada prueba, Ariete lee lo que anotó el sumidero (`egressReport(since)`).
  Si algo intentó salir y quedó atajado, se reporta: «esta prueba hizo que el código intentara llegar a X».

Con esto, Ariete no puede comprar una consulta de Experian, mandar un WhatsApp ni tocar datos de nadie. Es seguro por
diseño, no por disciplina.

## 3. Arquitectura

Tres piezas, como las demás herramientas de Cockpit.

```
  Claude ──► bin/ariete (CLI) ──► servidor de Ariete ──► ejecutores ──► backend local encerrado
                                       │                     │                │
                                       │                     │                └► Mimic de la Mac (:8131)
                                       │                     └► harness (TS): recetas, caminador, canales
                                       │
                                       ├► SSE ──► UI en Vue (solo lectura, en Cockpit)
                                       └► reporte (JSON + markdown) ──► pila de la tarea
```

### 3.1 El CLI: `bin/ariete`

Es la cara para el agente. Va primero, porque las herramientas de Cockpit son para agentes.

| comando | qué hace |
|---|---|
| `ariete status [--json]` | el candado: qué está bien y qué falta |
| `ariete list [--family f] [--json]` | el catálogo de pruebas, con su regla y su fuente |
| `ariete run --probe <id>` · `--family <f>` · `--all` | corre una campaña; vuelve con el resumen y sale 1 si hubo hallazgos |
| `ariete show <campaña> [--json]` | el reporte de una campaña |
| `ariete history [--json]` | campañas anteriores y su resultado |
| `ariete diff <campaña-a> <campaña-b>` | qué hallazgo apareció o desapareció (sirve para comprobar un arreglo) |

Al usar el CLI, Cockpit trae al frente la app de Ariete, como pasa con el resto.

### 3.2 El servidor

- Tiene el catálogo de pruebas, corre las campañas, hace cumplir el candado, transmite por SSE, sirve la UI y escribe
  el reporte.
- Una campaña a la vez. Las pruebas de una campaña van en fila por defecto. Cada prueba deja el ambiente como lo
  encontró (§4.5), para que no se contaminen entre sí.
- La API vive en `/api` (`/api/status`, `/api/probes`, `/api/campaigns`, `/api/events` para SSE), como pide la regla
  de URLs simples.

### 3.3 Los ejecutores: no se reinventan

El harness ya sabe disparar cualquier flujo del backend local. Ariete lo orquesta y le agrega la intención: qué regla
se pone a prueba.

| ejecutor | para qué | de dónde sale |
|---|---|---|
| `http` | pedidos directos a una ruta del backend local, con o sin sesión, en fila o en paralelo | nuevo y chico, en el servidor |
| `recipe` | correr código del backend adentro de la app local | `make harness-recipe` |
| `flow` | un caso o un recorrido completo del wizard por cualquiera de los canales | `harness-case`, `harness-walk-wizard` |
| `mimic` | dictarle a Mimic una respuesta de un proveedor | `harness/pkg/mimic.ts` |
| `db` | leer el antes y el después de la base local | `bin/pg sql --target local` |
| `logs` | lo que logueó el backend durante la prueba | Loki local, `bin/pg logs` |
| `egress` | lo que intentó salir | `harness/pkg/egress.ts` |

Los ejecutores del harness son TypeScript. El servidor los llama por su CLI con `--json`, igual que otras herramientas
llaman a `bin/pg`. Si a algún ejecutor le falta la salida `--json`, se le agrega en el harness, no se copia.

## 4. El modelo de una prueba

Es el corazón de la herramienta. Cada prueba es un archivo declarativo, `ariete/probes/<familia>/<id>.yaml`, con
cinco partes.

### 4.1 La regla

Qué debería ser cierto, en una frase y con su fuente verificable:

```yaml
id: central-route-requires-auth
family: auth
rule: Ninguna ruta que consulte una central de riesgo responde sin autenticación.
source:
  - knowledge: traps#F-xxx
  - code: legacy-backend:routes/api.php   # verificada contra main al escribir la prueba
severity: critical          # critical · high · medium · low
```

**Sin fuente no hay prueba.** Y la fuente de la REGLA no es el código: el código dice dónde se cumple, no qué debe
cumplirse (decisión de Miguel, 2026-12-21; de dónde sale una regla y qué se rebota: `ariete/CLAUDE.md` §«La regla sale
de lo que el negocio quiere»).

### 4.2 La preparación

El estado que necesita la prueba: un comercio, una sucursal, una solicitud en cierto estado, lo que se le dicta a
Mimic. Se arma con los sembradores que ya tiene el harness.

### 4.3 El intento

Cómo se intenta romper la regla: qué ejecutor, contra qué, cuántas veces, en fila o en paralelo, con o sin sesión. Es
declarativo y no lleva código suelto. Si una prueba necesita algo que el YAML no expresa, se agrega un ejecutor.

### 4.4 El criterio

Cómo se decide si la regla se rompió. Puede mirar cuatro cosas, y combinarlas:

- **la respuesta**: código, cuerpo, tiempo;
- **la base**: qué filas cambiaron entre el antes y el después (por ejemplo, cuántas consultas a una central quedaron
  guardadas);
- **los logs**: qué dijo el backend;
- **el sumidero**: si algo intentó salir.

Hay tres veredictos:

| veredicto | qué significa |
|---|---|
| ✓ `holds` | la regla aguantó |
| ✗ `broken` | la regla se rompió, con evidencia |
| ⚠ `inconclusive` | la prueba no pudo decidir: falló la preparación, el backend dio 500 por otra cosa o el candado se movió. **Nunca cuenta como «aguantó»**: menos evidencia no es una buena noticia |

### 4.5 La limpieza

Cada prueba deshace lo que sembró. Si no puede, lo dice y la campaña lo muestra. La base local es tuya, pero una
prueba que deja basura contamina a la siguiente.

### 4.6 La evidencia

Cada hallazgo guarda lo necesario para repetirlo sin Ariete y para escribirlo en un aviso o un PR:

- lo que se mandó y lo que volvió, con los datos sensibles enmascarados;
- el antes y el después de la base;
- lo que atajó el sumidero;
- el comando exacto para repetir esa prueba sola (`bin/ariete run --probe <id>`);
- la referencia de `main` de cada repo contra la que corrió.

## 5. El contexto de negocio

Esto distingue a Ariete de un script: sabe qué hay que proteger. Todo sale de fuentes que ya son nuestras.

1. **Las reglas** se toman de `knowledge/`: las de listado, perfilamiento, preaprobación, firma de webhooks, KYC y
   desembolso. También de las trampas registradas en `knowledge/traps/traps.md`. Por ejemplo, F-162: una regla que
   debería excluir y no excluye.
2. **La superficie** son las rutas, webhooks, colas y comandos programados de los dos monolitos y los microservicios,
   leídos del código de `main`, nunca del árbol de trabajo. Un comando `ariete surface` las lista con quién las
   protege (middleware, token, firma). De ahí salen pruebas candidatas.
3. **Lo medido** son los seis hallazgos de la tarea #160, que se vuelven las primeras seis pruebas (§8, fase 1).

Toda regla nueva se verifica contra `main` antes de entrar al catálogo: que la superficie exista donde se dice. El
subagente `main-verifier` sirve para eso. Lo que se verifica en `main` es dónde atacar, no si la regla es la correcta.

## 6. La vista en vivo

La UI no tiene botones. Claude corre la campaña por consola y la pantalla la cuenta mientras pasa.

### Lo que se ve

- **Arriba, el candado**: las cinco condiciones del §2 con su semáforo, en vivo. Si una se cae, se pone roja y la
  campaña se ve detenida.
- **Al centro, la campaña**: la fila de pruebas por familia. Cada una pasa por *en cola → preparando → intentando →
  evaluando → veredicto*. La que corre muestra su paso actual, el pedido y la respuesta resumidos, y el criterio que
  se está evaluando.
- **A la derecha, el sumidero**: cada intento de salida al momento en que pasa, con los mismos íconos que ya usa el
  reporte (✓ `known`, ⚠ `new`, ✗ `blocked`, · `lookup`).
- **Al cerrar, el resumen**: los hallazgos ordenados por severidad, cada uno con su regla, su evidencia y el comando
  para repetirlo. Lo `inconclusive` va aparte y a la vista, no escondido.

### Cómo llega

- **SSE** en `/api/events`, con el mismo patrón de suscriptores que ya usa `tempo/server/main.go`.
- **Eventos con tipo**: `lock`, `campaign.start`, `probe.step`, `probe.verdict`, `egress.hit`, `campaign.end`.
  Cada uno lleva el id de la campaña y de la prueba.
- **Al reconectar**, la UI pide `/api/campaigns/<id>` y retoma desde el estado completo. Así no depende de no haber
  perdido ningún evento.
- **La estética** sigue la base de `tools/ui/` (`theme.css` + `workbench.css`), con `make style-sync` y
  `make style-check`.

## 7. El lenguaje: Go

Me pediste que decidiera entre Go y Rust. **Recomiendo Go para el servidor y Vue para la interfaz.** Lo explico sin
romanticismo.

**Por qué Go:**

- **El trabajo es de entrada y salida, no de cálculo.** Ariete casi no calcula: dispara pedidos, espera al backend, lee
  la base y transmite eventos. El cuello de botella es el backend bajo prueba, no el lenguaje del orquestador. Las
  fortalezas de Rust —memoria segura sin recolector y velocidad bruta— no tocan ningún cuello real acá.
- **La integración ya existe en Go.** Ya tenemos ahí el patrón SSE (tempo, jarvis, tablero, ecommerce), la forma de
  entrar a Cockpit (`apps.json`, `guard.json`, `make`), `lib/notice` y la manera de llamar a `bin/pg`. En Rust se
  arranca de cero: otra cadena de compilación en la Mac y en Cockpit, y otra vez el SSE, los avisos y el acceso a los
  conectores. Serían semanas de plomería antes del primer hallazgo.
- **El ejecutor de verdad es TypeScript.** El harness es el que dispara los flujos. Go o Rust lo llamarían igual, por
  su CLI. Rust no le agrega nada a esa frontera.
- **Lo pueden leer otros.** Un tercer lenguaje en my-tools encarece mantener una herramienta que se quiere que dure.

**Cuándo sí pagaría Rust:** si Ariete crece hacia generar miles de variantes por segundo, mutando cuerpos, parseando
binarios o haciendo fuzzing de verdad. Ahí el motor que genera casos sería el cuello y Rust lo justificaría. Por eso el
generador de variantes (fase 3) queda detrás de una interfaz chica: `generate(probe) → []attempt`. Si algún día pesa,
se reescribe solo ese núcleo en Rust sin tocar lo demás.

Si quieres Rust igual, por aprender o por apostar a la fase 3, se hace. Solo quería que el costo quedara a la vista.

## 8. Las fases

Cada fase es un entregable chico que se comprueba corriendo. Nada se da por hecho sin correrlo en el laboratorio.

### Fase 0: el candado y el esqueleto

- `ariete/` con su `CLAUDE.md`, el servidor en Go, la UI en Vue y `bin/ariete`.
- El candado completo (§2), con `ariete status`.
- El SSE con eventos `lock` reales: si se apaga el sumidero, la pantalla se pone roja.
- Entra a Cockpit: `make ariete`, entrada en `apps.json`, ícono, `guard.json` (`wake: harness`), la fila en
  `cockpit/CLAUDE.md` y en el `CLAUDE.md` raíz.

**Hecho es:**

- con el encierro puesto, `ariete status` sale 0;
- con `make harness-egress CMD=watch`, sale distinto de 0 y dice qué falta;
- la pantalla refleja los dos casos sin recargar;
- pasan `make tablero-naming` y `make style-check`.

### Fase 1: las seis pruebas de hoy

- Los ejecutores `http`, `db`, `egress` y `recipe`.
- Las seis pruebas de la tarea #160, escritas como YAML con regla, fuente, criterio y limpieza.

**Hecho es:**

- `ariete run --all` contra la base local de hoy da ✗ en las seis, con la misma evidencia que medimos a mano: las
  compras duplicadas, el salto de estado por el webhook, los intentos de salida atajados;
- deshaciendo a mano una de las causas, solo en local y en un stash, esa prueba da ✓. Eso prueba que el criterio
  distingue y no solo grita;
- la campaña se ve entera en la pantalla.

### Fase 2: el catálogo crece

- Los ejecutores `flow` (los cuatro canales) y `mimic`.
- Familias nuevas:
  - autenticación: rutas sin protección;
  - idempotencia: el mismo pedido dos veces o en paralelo;
  - firma: webhooks sin verificar;
  - reglas duras: una que debería excluir y no excluye;
  - estados: saltos que la máquina de estados no debería permitir;
  - límites: ráfagas sin freno.
- `ariete diff` para comprobar un arreglo: antes ✗, después ✓.
- `BLOCK=<tarea>`: el resultado se apila solo en la pila de la tarea, como ya hacen el harness y `bin/pg sql`.

**Hecho es:**

- al menos una prueba nueva por familia, cada una con su fuente verificada contra `main`.

### Fase 3: el contexto propone

- `ariete surface`: la superficie de los dos monolitos leída de `main`, con quién protege cada ruta.
- Pruebas candidatas: para cada ruta sin protección, o cada webhook sin firma, Ariete propone el YAML. Un humano, o
  Claude con `main-verifier`, lo revisa antes de que entre al catálogo. **Ariete no se autoaprueba reglas.**
- El generador de variantes detrás de su interfaz. Acá se evalúa Rust, si hiciera falta.

### Después

- Una corrida programada: por ejemplo, cada noche contra `main` recién traído, avisando por `lib/notice` solo si
  aparece un hallazgo nuevo.

## 9. Dónde va lo que se encuentra

| qué | adónde |
|---|---|
| un hallazgo de una campaña | la pila de la tarea que corresponda (#160 por defecto), como bloque con su evidencia |
| una trampa del sistema, verificada | `knowledge/traps/traps.md`, con su ancla `archivo:línea` (`make traps`) |
| un arreglo propuesto | su PR en el repo real, con la medición antes y después; **sin nombrar Ariete ni el harness** |
| un aviso al equipo | se redacta, se le muestra a Miguel y solo sale con su sí |

## 10. Riesgos y cómo se cubren

| riesgo | cobertura |
|---|---|
| una prueba alcanza algo real | el candado (§2) no tiene salida de emergencia, y el sumidero ataja y anota. Doble red |
| falsos positivos que gastan tiempo | el criterio exige evidencia en base, logs o sumidero, no solo el código HTTP. La fase 1 prueba que el criterio distingue |
| falsos negativos tranquilizadores | `inconclusive` nunca cuenta como ✓, y el resumen dice cuántas pruebas no decidieron |
| la base local queda sucia | cada prueba trae su limpieza y la campaña muestra la que no pudo limpiar |
| el catálogo se pudre cuando cambia `main` | cada prueba guarda la ref de `main` contra la que se escribió. `ariete list` marca las que tocan archivos que cambiaron (el mismo mecanismo de `make knowledge-check`) |
| la evidencia trae datos sensibles | se enmascaran cédulas, celulares, claves y tokens antes de guardar. Nunca se copian cédulas reales a la tarea |

## 11. Cómo quedaron las decisiones

Miguel dijo «arranca la fase 0» sobre este plan, así que quedaron las recomendaciones:

1. **Lenguaje:** Go para el servidor y Vue para la pantalla (§7). Rust queda abierto para el generador de variantes
   de la fase 3.
2. **Dónde vive:** herramienta propia, `ariete/`, con su app en Cockpit.
3. **Nombre:** Ariete.
4. **Tarea:** la suya, #161 (`tablero/tasks/ariete/`). #160 se queda con los hallazgos.
5. **Primer entregable:** la fase 0, hecha. Lo que se construyó y cómo se comprobó: `ariete/CLAUDE.md`.
