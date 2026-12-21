---
id: 161
title: "Ariete: el banco de pruebas de seguridad"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-20T19:00:00-05:00"
knowledge: []
jira: []
jira_title: ""
---

## Pendientes

- [x] ~~Contestar las cinco reglas en duda~~ — hecho (2026-12-21): Miguel aplicó las cinco recomendaciones; las tres
  reescritas y las dos con su fuente de prod, corridas con el mismo veredicto.
- [ ] Llevar a producto las preguntas abiertas de `ariete/probes/questions.yaml` (Welli «pendiente_desembolso» → 28 u
  11; si un pedido de tienda se puede volver a enlazar; si Prami se muestra a quien no pasa el corte) y anotar cada
  respuesta ahí. Termina cuando `bin/ariete questions --open` sale vacío. Depende de: producto — la regla de cada una.
- [ ] La prueba de que la anulación de una autorizada desde el admin no pasa sin motivo (retracto u operativa). Termina
  con la prueba en `states/` dando un veredicto.
- [ ] **Una familia de autenticación con tokens reales de ministack** (Miguel, 2026-12-20). Hoy el gateway simulado
  acepta una identidad de prueba (`ariete:<id>`) y no revisa ningún token, así que ninguna prueba ataca una sesión.
  Con Cognito en ministack (`make harness-cognito A=on`) y identity-service en la Mac (`make harness-identity A=on`)
  los tokens son reales. Va en dos tandas:
  - **Ya se puede (el login de asesor, comercio y staff entra por el backend en local):** fuerza bruta contra un mismo
    usuario (¿lo frenan?), enumeración (¿el mensaje cambia si el correo existe?) y bloqueo y desbloqueo de la cuenta.
  - **Después del login del cliente** (el pendiente de mañana en la tarea `harness`): que el gateway simulado valide
    el token real contra las llaves de ministack, y las tres primeras pruebas: un token alterado o vencido no entra,
    un token de comercio no sirve en una ruta de cliente (ni al revés), y la sesión no sigue viva después de «no fui
    yo» ni el refresh token se reusa al cerrarla. Luego, las de identity-service: el número de otra persona no se
    registra sin su código, un permiso de registro no se reusa, el conteo de intentos de clave por número y que un
    aviso de la cola no se procese dos veces.
  - Sumar al candado una condición: ninguna variable de AWS del `.env` del backend apunta a Amazon (Cognito y SQS a
    ministack).
  Límite: ministack no es AWS; estas pruebas miden cómo NUESTRO código maneja tokens, sesiones y eventos, no la
  configuración de Cognito, el WAF ni la lambda del authorizer (eso sigue saliendo de leer infra). Termina con la
  familia en el catálogo y `bin/ariete run --family <la nueva>` dando un veredicto en cada prueba.

- [x] Fase 0: el candado del laboratorio, el servidor con SSE, la pantalla y `bin/ariete status`. Termina cuando el
  candado da cerrado contra el laboratorio real, se abre en vivo al romper una condición y las pruebas de cada
  condición rota pasan.
- [x] Ver la app dentro de Cockpit: `make cockpit` la puso en la barra (Miguel pidió reinstalarlo).
- [x] Fase 1: los hallazgos de la tarea #160 como pruebas declarativas (`ariete/probes`), con los ejecutores `http`,
  `db`, `egress` y `recipe`, y la ARENA: legacy-application de `main` en la red sin salida del sumidero, contra una
  copia de la base local. `bin/ariete run --all` da cinco «rota» y una «aguanta», que es lo que hay en `main`: el
  producto de Experian se arregló en v0.7.4. Deshaciendo la causa del webhook de Crédito365 (`arena up --set`) esa
  prueba da «aguanta» y vuelve a «rota» sin el arreglo. La campaña se ve entera en la pantalla.
- [ ] Pasar la prueba de las credenciales a una receta que llame `Experian::creditScore` directo cuando se quite la
  ruta de prueba: hoy la compra se dispara por esa ruta, y sin ella la prueba no decidiría. Termina cuando la prueba
  no dependa de `/experian-batch`.
- [x] Fase 2, la herramienta: los ejecutores `flow` (casos y suites del harness) y `mimic` (dictar a Mimic de la Mac,
  con su limpieza), las pruebas por http y SQL contra el backend local, `bin/ariete diff`, `--block`/`BLOCK=` y la
  primera prueba de reglas duras (la regla de buró de Prami, con su fuente verificada en `main` 81234ee0).
- [x] Fase 2, las seis familias: estados (`authorized-request-cannot-be-cancelled`, con la receta `safe-cancel-guard`)
  y límites (`auth-contact-burst-is-throttled`), cada una con su fuente verificada en `main` 81234ee0; `bin/ariete
  list` tiene las seis familias y las nueve pruebas deciden contra el laboratorio.
- [x] Fase 2, el resto del catálogo: autenticación (`forged-identity-header-names-nobody`), firma
  (`wompi-webhook-rejects-unsigned-event`) e idempotencia (`wompi-intent-reused-in-parallel`), con sus fuentes en
  `main` 81234ee0. Las dos primeras aguantan; la de idempotencia se ROMPE: cinco intentos de pago de cuota iguales a la
  vez abren de 2 a 4 transacciones pendientes (en fila, el segundo reusa la referencia del primero). El catálogo da
  seis rotas y seis que aguantan.
- [ ] Decidir con Miguel qué se hace con el hallazgo del intento de pago de Wompi en paralelo (`createCuotaIntent`
  busca la pendiente y crea otra sin bloqueo entre las dos; el cupo rotativo sí bloquea): no es de la #160 y no se le
  avisó a nadie. Termina cuando tenga tarea propia o se descarte con su porqué.
- [ ] Fase 3: `bin/ariete surface` (la superficie de los dos monolitos desde `main`) y pruebas candidatas que se
  revisan antes de entrar al catálogo.

## Objetivo

Encontrar fallas de seguridad y de reglas de negocio en el código de Creditop atacando el backend local encerrado, con
un catálogo de pruebas que sabe qué regla protege cada una, decide con evidencia si se rompió y deja cómo repetirla.
La maneja Claude por consola; la pantalla en Cockpit sólo cuenta en vivo lo que pasa.

## Dónde se toca

- `ariete/`: el candado (`lock/`), el servidor (`server/`), la consola (`cli/`) y la pantalla (`src/`). Lo explica
  [`ariete/CLAUDE.md`](../../../ariete/CLAUDE.md).
- `bin/ariete`, `make ariete`, la entrada en `cockpit/apps.json`, su ícono en `cockpit/shell/index.html` y su caso en
  `cockpitTarget` (`tablero/server/internal/hooks/cockpit.go`).
- Lo que reutiliza sin copiar: el sumidero (`harness/pkg/egress.ts`, por `harness/bin/egress`), el Mimic de la Mac
  (`harness/bin/mimic-local`) y, desde la fase 1, los ejecutores del harness y `bin/pg`.

## Cómo se ataca

El plan entero, con el modelo de una prueba, de dónde sale el contexto de negocio, la vista en vivo y las fases, está
en [`artifacts/plan.md`](artifacts/plan.md). En corto:

1. **El candado primero**: cinco condiciones (ambiente local, sumidero en encierro sin excepciones, backend con sólo el
   sumidero de DNS, Mimic de la Mac, base local), sin forma de saltárselo. Lo comparten la consola y el servidor.
2. **Cada prueba es un YAML** con la regla y su fuente, la preparación, el intento, el criterio (respuesta, base, logs,
   sumidero), la limpieza y la evidencia. Tres veredictos: aguanta, rota, no decidió; «no decidió» nunca cuenta como
   «aguanta».
3. **El harness es el ejecutor**: Ariete lo llama por su consola con `--json`; lo que le falte se le agrega allá.

## Lo que se evaluó y NO se eligió

- **Rust para el servidor** (lo propuso Miguel). El trabajo es esperar al backend y transmitir eventos, no calcular, y
  todo lo que ya existe (SSE, Cockpit, `bin/pg`, los avisos) está en Go. Queda abierto para el generador de variantes
  de la fase 3, detrás de una interfaz chica, si llega a pesar.
- **Ariete como parte del harness**: tiene su propio producto y su candado no se puede saltar, a diferencia del
  harness (`HARNESS_EGRESS=0`). Lo reutiliza, no vive adentro.
- **Permitir `seal_allow` en el candado**: lo que está ahí sale a internet aunque el modo sea encierro. Para el harness
  es una excepción razonable; para una herramienta que ataca, no.
- **Implementar el chequeo del sumidero en Go**: se le pregunta a `harness/bin/egress` (0,25 s), que es la autoridad.
  Sólo el `resolv.conf` se lee además desde Go, porque es lo que de verdad encierra y egress no distingue el respaldo
  del modo vigía.

## Lo que NO entra

- Correr contra dev, qa, staging o prod: el candado lo impide por construcción.
- Botones de trabajo en la pantalla.
- Mandar avisos al equipo o abrir PRs con lo encontrado: eso sigue pasando por Miguel.
- El sexto punto de la #160, la auditoría de la base: los triggers que la llevan sólo existen en producción, así que
  en local no hay nada que atacar. Se mide en prod, leyendo.

## Cómo se comprueba

```sh
go test ./ariete/... && (cd tablero/server && go test ./internal/hooks/)
bin/ariete status          # sale 0 con el laboratorio sellado, 1 si no
make ariete                # la pantalla: :5284
```

Las pruebas (fase 1). La arena se levanta una vez (la primera copia de la base tarda ~1 min) y queda:

```sh
bin/ariete arena up        # legacy-application de main, en la red sin salida, contra creditop_ariete
bin/ariete run --all       # en main: 5 rotas, 1 aguanta; sale 1
bin/ariete show            # la evidencia de cada una, con su regla y su fuente
```

Deshacer una causa sin tocar ningún repo: el webhook de Crédito365 con su token y su secreto cargados.

```sh
bin/ariete arena up --set CREDITO365_WEBHOOK_TOKEN=ariete-token --set CREDITO365_WEBHOOK_SECRET=ariete-secret
bin/ariete run --probe credito365-webhook-requires-signature   # aguanta: 401, la solicitud sigue en 3
bin/ariete arena up                                             # la arena vuelve a ser main
```

Para ver que el candado se abre en vivo sin tocar a otras sesiones, una excepción inofensiva en el config que lee el
sumidero, y devolverlo:

```sh
cp harness/.runs/egress/config.json /tmp/egress.json
printf '{"seal_allow":["ariete-probe.invalid"]}\n' > harness/.runs/egress/config.json
bin/ariete status          # sale 1: «seal_allow deja pasar a ariete-probe.invalid»
cp /tmp/egress.json harness/.runs/egress/config.json
```

## Referencias

- La tarea #160 «Vulnerabilidades» (`tablero/tasks/vulnerabilidades/`): los seis hallazgos y el laboratorio a mano.
- El sumidero y sus límites: [`harness/CLAUDE.md`](../../../harness/CLAUDE.md).
