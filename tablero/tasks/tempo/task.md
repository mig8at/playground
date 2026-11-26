---
id: 143
title: "Tempo: el motor de tiempo de la pantalla de notificaciones"
clase: proyecto
nivel: miguel
stage: work
created: "2026-11-26T18:30:00-05:00"
jira: []
jira_title: ""
---

## Pendientes

- [ ] Dejarlo de fondo con `make tempo-install`. Termina cuando `make tempo-status` dice que está activo. Lo corre
      Miguel: la sesión no pudo instalar el LaunchAgent.
- [x] ~~Reinstalar Cockpit con `make cockpit` para que Tempo aparezca en la barra~~. Hecho el 2026-11-26: en la barra,
      con la memoria, el vivo y la regla de Finandina a la vista (`make ui-shot COCKPIT=1 APP=tempo`).
- [ ] Ver avisar la regla «Primera venta de Finandina» (Banco Finandina, id 149, sin ventas en prod al 2026-11-26).
      Termina con el aviso en la campana de Cockpit.
- [ ] Decidir qué de Tempo pasa al servicio de la TV con Dani: las fuentes, la ventana en memoria y las reglas.
      Depende de: Dani — dónde corre el servicio y el acceso de lectura a Redash (tarea #142).

## Objetivo

Que la pantalla de notificaciones (#142) muestre casi en vivo lo que pasa en producción, sin tocar el código de
legacy. Tempo prueba la idea en local:

1. Trae de la base, por Redash y sólo lectura, lo que pasó cada minuto, y lo guarda en memoria.
2. Calcula las cifras leyendo sólo esa memoria.
3. Convierte cada fila nueva en un evento con su hora real, sobre el que corren reglas que avisan por Cockpit.

## Dónde se toca

- `tempo/`: el servidor en Go (`server/`), la consola (`bin/tempo`) y la interfaz (`src/App.vue`).
- `tempo/CLAUDE.md` explica cómo está armado y qué se midió.
- Su registro en Cockpit: `cockpit/src-tauri/src/main.rs` (APPS), el ícono en `cockpit/shell/index.html`, la lista de
  avisos en `cmd/cockpit/notices.go` y el hook `cockpitTarget`.

## Cómo se ataca

- **Cuatro fuentes, cada una a su ritmo**: los nombres cada hora, quién ya vendía cada 6 h, el mes cada 10 min y las
  solicitudes cada minuto, con 3 minutos de solape y deduplicadas por id.
- **La memoria guarda la ventana desde las 00:00 de ayer** (~2.500 solicitudes) y produce los eventos.
- **Las métricas y las reglas leen sólo la memoria.**
- **La primera carga sale marcada como «replay»**: se muestra, pero no avisa.

## Lo que se evaluó y NO se eligió

- **Capturar el evento en el código de legacy.** No hay un punto único donde cambie una solicitud: el paso a 11 se
  escribe en más de 20 lugares de los dos monolitos. Lo que sí lo ve todo es la base (#142, bloque de arquitectura).
- **Redis o Postgres para guardar.** Con este volumen alcanza la memoria del proceso. Las consultas grandes tardan entre
  1 y 2,3 s, así que se repiten en vez de acumular (#142).
- **RxGo.** Con goroutines, un ticker y un slice ordenado alcanza; RxJS podría tener sentido del lado de la TV, no acá.
- **Contadores incrementales** («2.000 + lo que entró después»). Se descuadran cuando una solicitud cambia después
  (llega a 11 más tarde, o sale de Autorizada). Las métricas se recalculan sobre la ventana.

## Lo que NO entra

- Escribir en cualquier base o tocar legacy.
- El servicio de la TV, que se arma con Dani.

## Cómo se comprueba

    go test ./tempo/server
    make tempo ONCE=1
    bin/tempo status · bin/tempo events --type first_sale

## Referencias

- La tarea de la pantalla: `paneles` (#142).
