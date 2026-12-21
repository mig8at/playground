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

- [x] Fase 0: el candado del laboratorio, el servidor con SSE, la pantalla y `bin/ariete status`. Termina cuando el
  candado da cerrado contra el laboratorio real, se abre en vivo al romper una condición y las pruebas de cada
  condición rota pasan.
- [ ] Ver la app dentro de Cockpit. Termina cuando `make cockpit` la ponga en la barra y `bin/cockpit open ariete`
  la traiga al frente. Hoy está en `apps.json` pero la barra se arma al compilar Cockpit, y reinstalarlo apaga las
  apps que levantó: lo decide Miguel.
- [ ] Fase 1: los seis hallazgos de la tarea #160 como pruebas declarativas, con los ejecutores `http`, `db`, `egress`
  y `recipe`. Termina cuando `bin/ariete run --all` da «rota» en las seis contra la base local, con la misma evidencia
  medida a mano, y deshaciendo una causa (en local, en un stash) esa prueba da «aguanta».
- [ ] Fase 2: los ejecutores `flow` y `mimic`, una prueba por familia (autenticación, idempotencia, firma, reglas
  duras, estados, límites) con su fuente verificada en `main`, `bin/ariete diff` y `BLOCK=`.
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

## Cómo se comprueba

```sh
go test ./ariete/... && (cd tablero/server && go test ./internal/hooks/)
bin/ariete status          # sale 0 con el laboratorio sellado, 1 si no
make ariete                # la pantalla: :5284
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
