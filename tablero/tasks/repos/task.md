---
id: 152
title: "Muelle: los repos de la Mac y una consola, como app de Cockpit"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-10T16:55:00-05:00"
jira: []
jira_title: ""
---

## Pendientes

- [x] Verla dentro de Cockpit — tras `make cockpit` aparece en la barra, lista los repos y la consola reengancha su
  shell (captura de la ventana en la pila).
- [ ] Escribir, pegar con ⌘V y copiar con ⌘C en la consola dentro de Cockpit (WKWebView) — termina cuando Miguel lo
  use y no falle ninguno de los tres; sólo se probó en el navegador de la sesión.
- [x] Un clic en el repo trae su consola, y el ícono dice si se puede poner al día — siete estados, cada uno armado con
  git de verdad en `go test ./repos/server`.
- [x] El editor: el estado del repo elegido y, si no se puede poner al día, el paso a paso con el porqué de cada comando
  y «Pegar en la consola» (sin Enter) — probado con frontend-monorepo (rama separada de origin/qa).
- [ ] El editor: los cambios de un repo y su diff — termina cuando Miguel lo defina y se vea.
- [x] Poner al día cada repo desde su fila — botón a la derecha: trae y avanza la rama sólo si no tiene commits
  propios (probado con creditop_mobile, que avanzó, y frontend-monorepo, que no se movió; ver la pila).
- [x] Sacar las copias (worktrees) de la vista — la barra lista sólo los repos.
- [ ] Elegir qué repos seguir u ocultar — termina cuando ocultar uno sobreviva a una recarga.
- [ ] Los repos de GitHub que no están clonados — termina cuando se vean aparte, sin clonar nada solo.

## Objetivo

Reemplazar el uso de VS Code o Antigravity para mirar los repos y correr comandos. A la izquierda, los repos de
trabajo (los clones de `~/Desktop/CREDITOP/github` y my-tools) con su rama, si están atrasados y si tienen cambios, y a
la derecha de cada uno el botón para ponerlo al día. Ni las copias (worktrees) ni los clones de knowledge
(`~/Desktop/CREDITOP/main-clones`) se listan: no se trabajan desde acá. Abajo, una consola de verdad con pestañas que
arranca en my-tools. El editor y el sidebar derecho quedan vacíos por ahora (pedido de Miguel).

## Dónde se toca

- `repos/server` (Go): `git.go` qué es repo, copia o se ignora y su estado; `term.go` las shells en PTY; `main.go` la
  API y sus guardas. `repos/src`: la barra (`App.vue`, `RepoRow.vue`) y la consola (`Terminal.vue`, xterm.js).
- Cockpit: su entrada en `APPS` y su ícono. Los iconos `terminal` y `branch` en `tools/ui/icons.json`.

## Cómo se ataca

Leer el estado sin red ni candados (`git status --porcelain=v2 --branch`, `GIT_OPTIONAL_LOCKS=0`); traer de GitHub sólo
a pedido, con el reintento por HTTPS con la sesión de `gh`. Las shells viven en el servidor para sobrevivir a una
recarga. Todo lo demás, en `repos/CLAUDE.md`.

## Lo que se evaluó y NO se eligió

- Mostrar las copias (worktrees) en una vista aparte: se hizo y Miguel la sacó el mismo día; ensucian la lista.
- Un «poner todos al día»: avanzar una rama mueve los archivos, y otra sesión de Claude puede estar trabajando en ese
  repo. Queda un botón por repo y, en la banda, traer todos sin mover ninguna rama.

- Una shell por websocket que muere con la pestaña: más simple, pero Cockpit recarga las apps y se perdía la sesión.
- Medir «atrasada» contra el remoto en cada lectura (`git ls-remote` o fetch automático): sale a la red ~35 veces cada
  30 s y por SSH falla igual; se mide contra lo último traído y el title dice cuándo fue.

## Lo que NO entra

- Escribir en los repos más allá del avance rápido (cambiar de rama, mezclar, rebasar, borrar worktrees): se hace en la
  consola.

## Cómo se comprueba

    make repos                       # :5280; la API en :5281
    curl -s -H 'Host: localhost' http://127.0.0.1:5281/api/repos | head -c 300
    make style-check && make style-contrast ONLY=repos THEME=light
