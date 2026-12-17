---
id: 157
title: "Sin definir"
nivel: creditop
clase: proyecto
stage: work
created: "2026-12-17T11:20:00-05:00"
knowledge: []
jira: []
jira_title: ""
---

## Pendientes

- [ ] Revisar cada viernes la pila de esta semana: lo que creció pasa a su tarea (una propia, o un frente de #149
  «Tareas cortas»), con un bloque que diga adónde fue. Termina cuando no queda nada abierto de la semana sin dueño.

## Objetivo

Que nada de lo que Miguel hace con Claude se pierda por no tener tarea. Si una conversación trabaja en algo que no es de
ninguna tarea abierta (una consulta, una prueba, un script, algo que todavía no se sabe qué es), lo que se encontró y
lo que se hizo queda acá: un bloque en la pila y la bitácora del tiempo, como en cualquier tarea. Así, si el chat se
cierra o se borra, otra conversación lo retoma con `make resume N=157`.

## Cómo se usa

- **Al empezar sin tarea**, la sesión trabaja sobre esta. No hace falta pedirlo: lo dice el `CLAUDE.md` de la raíz.
- **Cada cosa, su bloque.** El título es la conclusión; la descripción dice qué se hizo, con qué comando y qué dio, y
  qué quedó abierto. La bitácora se registra con `make worklog-add TASK=157`, con los minutos medidos.
- **Cuando algo crece, se muda.** Si pasa de una tarde, toca varios repos o necesita Jira, se crea su tarea (o un
  frente de #149) y el último bloque acá dice adónde fue. Lo de las herramientas de my-tools va a la tarea de su
  herramienta, no acá.
- **Retomar**: «seguí con lo de sin definir» → `make resume N=157` y la pila del día.

## Lo que NO entra

- El trabajo de una tarea que ya existe: va a esa tarea.
- Las mejoras de las herramientas de my-tools: van a su tarea (`nivel: miguel`).
