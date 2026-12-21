---
id: 162
title: "Réplica: la base de prod y la compartida, simuladas en local"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-20T20:40:00-05:00"
knowledge: []
jira: []
jira_title: ""
---

## Pendientes

- [x] Fase 0, medir: que una tabla de configuración grande (`lender_rules`, ~105 mil filas en prod) llega entera y
  con los tipos bien por el conector (prod por Redash, la compartida por MySQL), y armar el manifiesto de tablas
  (`replica/tables.json`): cuáles van llenas, cuáles filtradas y cuáles vacías. Termina cuando el manifiesto está
  revisado y la tabla de prueba da el mismo conteo y la misma suma de control en el origen y en local.
- [x] Fase 1, la réplica de la compartida: `bin/replica build shared` arma `creditop_shared` (todas las tablas con la
  estructura de la base local; llenas sólo las del manifiesto) y `bin/replica use shared|local` cambia la base del
  backend local, del harness, del conector local y de Ariete en un solo paso. Termina cuando un caso de
  `harness-case` cierra contra la réplica y `use local` deja todo como estaba.
- [x] Fase 2, la réplica de prod: `bin/replica build prod` con la configuración de prod, sin secretos (los valores de
  `settings` que no son interruptores no salen de prod; las credenciales quedan vacías). Termina cuando las entidades
  que la réplica le da a un comercio coinciden con las que prod tiene configuradas para ese comercio.
- [x] Fase 3, a la vista: el estado de la réplica (cuál está activa, de cuándo, cuántas tablas llenas) llega por SSE
  a la pantalla de Ariete y sale en el pie como el ícono de base de datos con su globo, y el candado dice contra cuál
  corre. Termina cuando cambiar de réplica por consola cambia el pie solo.
- [x] Fase 4, las pruebas eligen base: una prueba de Ariete o una suite del harness puede declarar contra qué réplica
  vale (`database: prod|shared|local`), y contra otra no corre. Termina cuando una prueba declarada para prod no
  corre con la local activa y dice por qué.

- [ ] Llevar la base activa al panel del harness (hoy sólo la muestra Ariete): el mismo `replica.status/v1`. Termina
  cuando el panel la muestra y cambia sola al hacer `use`.
- [ ] Decidir con Miguel si `users` de la compartida también trae a los clientes de prueba de qa (`miguel-test@…`):
  hoy sólo los asesores de prueba. Termina con la decisión escrita en el manifiesto.

## Objetivo

Reproducir en la Mac lo que pasa en producción o en el ambiente compartido sin tocarlos: una base local con la
CONFIGURACIÓN de cada uno (comercios, sucursales, entidades, reglas, catálogos, interruptores) y el resto de las
tablas vacías, para que el harness y Ariete corran contra «como está prod» o «como está qa» con datos sintéticos.
La maneja Claude por consola; Miguel la ve en la pantalla de Ariete.

## Dónde se toca

- `replica/` (nuevo): la consola (`bin/replica`), el manifiesto de tablas y el estado (`replica/.state.json`, fuera de
  git). En Go, como Ariete. Cómo se usa y cómo se comprobó: [`replica/CLAUDE.md`](../../../replica/CLAUDE.md).
- El cambio de base: `DB_DATABASE` del `.env` de legacy-backend (con copia y `config:clear` + `cache:clear`),
  `E2E_DB_NAME` de `harness/.env.local`, la base del conector local (`connectors/.env.local`) y la base del motor de
  Ariete (`ariete/run/engine.go`, hoy `creditop` fijo). Fase 0 hace el inventario completo con `git grep`.
- La pantalla y el candado de Ariete (`ariete/server`, `ariete/src`, `ariete/lock`).

## Cómo se ataca

1. **Todas las tablas, casi todas vacías.** La estructura sale de la base local `creditop` (la del código que corre
   en la Mac), con sus rutinas y triggers sin DEFINER, como hace la arena. Así el backend local arranca contra la
   réplica sin errores de tablas que faltan.
2. **Llenas, sólo las del manifiesto.** Tres clases: `full` (catálogos, comercios, sucursales, entidades, reglas,
   perfiles de originación…), `filtered` (con un `where`: los asesores de prueba `c<hash>-fake@` de `users`, para que
   el harness pueda entrar como asesor) y el resto vacías. Medido en prod el 2026-12-20: 328 tablas; 254 tienen menos
   de 5 mil filas y suman 266 MB, y las de reglas (`lender_rules`, `group_rules`, `lender_datacredito_rules`,
   `lenders_by_allied_branches`) van de 15 mil a 106 mil filas.
3. **Los secretos no salen del origen.** `settings` se trae con el valor filtrado EN LA CONSULTA: viaja si la clave
   está en una lista explícita (configuración de comercios, centrales y formularios) o el valor es un interruptor, y
   nunca si la clave o el valor huelen a secreto, correo o teléfono; para el resto queda el valor local si la clave
   existe y vacío si no. Las credenciales (`lender_allied_credentials`, `risk_central_credentials`, `oauth_*`,
   `*_tokens`, `*_credential*`) van vacías o con la credencial en `{}`, a decidir por tabla en la fase 0.
4. **Por el conector.** Prod se lee sólo por Redash (`bin/pg sql --target prod --json`); la compartida por su MySQL.
   Las filas se insertan por las columnas que existen en las dos bases y la construcción dice cuáles faltan de cada
   lado (la local tiene migraciones de ramas sin mergear). Las fechas del conector vuelven al formato de MySQL.
5. **Un solo estado manda.** `bin/replica use <cuál>` escribe todos los lugares que nombran la base y el estado;
   `status` mide que coincidan. La base sigue siendo local, así que el candado de Ariete sigue en pie.

## Lo que se evaluó y NO se eligió

- **Copiar las bases enteras**: prod pesa 104 GB (361 tablas, 38 millones de filas) y la compartida 26,5 GB (medido el
  2026-12-20). Ni cabe ni hace falta: lo que distingue a un ambiente es su configuración.
- **Traer personas de prod, aunque sea enmascaradas**: Miguel pidió las tablas vacías salvo las que valga la pena
  tener completas; una solicitud real se reproduce con un cliente sintético sobre la configuración de prod.
- **Intercambiar el contenido de `creditop` en vez de cambiar el nombre de la base** (`RENAME TABLE` entre esquemas):
  no funciona con tablas que tienen triggers, y restaurar un volcado en cada cambio tarda minutos y pisa lo local.
- **Un `mysqldump` directo de la compartida**: necesita manejar sus credenciales fuera del conector, y prod igual
  tiene que ir por Redash; un solo camino para los dos.

## Lo que NO entra

- Escribir en prod o en la compartida: sólo se leen, por el conector.
- Personas, solicitudes, logs y documentos de ningún origen.
- Mantener la réplica al día sola: se reconstruye cuando se pide (`build`), y el estado dice de cuándo es.

## Cómo se comprueba

- Fidelidad de una tabla: el mismo `COUNT(*)` y la misma suma de control (`SUM(CRC32(CONCAT_WS(…)))` sobre las
  columnas comunes) en el origen y en la réplica.
- Que funciona: `make harness-case CASES='pullman' TARGET=local LAMBDA=1 CLOSE=1` con la réplica activa.
- Que es la de prod: las entidades de un comercio en la réplica contra `bin/pg sql --target prod` sobre
  `lenders_by_allied_branches` de sus sucursales.
- Que no se filtró un secreto: ningún valor de `settings` de la réplica de prod que no sea un interruptor o el valor
  local, y las tablas de credenciales vacías.
- Que vuelve: `bin/replica use local` y el `.env` del backend igual al respaldo.

## Referencias

- La arena de Ariete copia una base adentro de MySQL igual: `ariete/arena/arena.go`.
- Traer una tabla de prod comparando la forma: `harness/dev/table-restore.ts`.
- Las tablas de prod por tamaño (2026-12-20): `bin/pg sql --target prod --json --query "SELECT table_name, table_rows
  FROM information_schema.tables WHERE table_schema = DATABASE()"`.
