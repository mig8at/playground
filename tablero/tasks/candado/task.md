---
id: 148
title: "Candado: el laboratorio del bloqueo de equipos"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-02T15:50:00-05:00"
knowledge: [device-locking, device-imei-validation]
jira: []
jira_title: ""
---

## Pendientes

- [x] Correr el cambio de IMEI contra el gateway real en local con las tres hipótesis del release de un equipo
  bloqueado — el resultado de cada una está en la pila de #147.
- [ ] Contrastar las hipótesis con LB One real en qa, sólo con consultas de estado; termina cuando se sepa qué
  devuelve `query/devices` para un equipo bloqueado y uno liberado.
  Depende de: quien maneje los teléfonos de prueba de qa — un equipo para probar el release.
- [x] Apuntar legacy-backend local a este gateway — `bin/candado backend on|off`; `enroll` de legacy-backend local
  inscribió, consultó y guardó la fila con IMEI por el gateway real (ver la pila).
- [x] Simular la mensajería local y cerrar un crédito IMEI por las rutas del wizard — buzón en `:5275`; la suite
  `imei` cerró en 11 con el equipo inscrito por el gateway real y los mensajes en el buzón (ver la pila).
- [x] Recorrer la pantalla de IMEI del asesor en el front local — `harness/dev/imei-screen.ts` registró desde la
  pantalla y llegó a «¡Listo! IMEI 1 confirmado»; el error de un IMEI ya enrolado también se ve (ver la pila).

- [x] Créditos listos para el cambio en el panel izquierdo (local y qa) y modo qa de sólo lectura en la barra —
  `bin/candado credits`, «Traer a Candado» (ver la pila).

## Objetivo

Entender el ciclo de un equipo en el bloqueo (enrolado, bloqueado, desbloqueado, liberado) antes de tocar código de
[CORE-654](jira:CORE-654) (tarea #147). Candado simula LB One (la API que está delante de Trustonic) **con estado**,
corre el `merchant-gateways` real apuntado a esa simulación, y permite ensayar el cambio de IMEI paso a paso, con
perillas para lo que no sabemos de Trustonic y fallas inyectadas en cualquier paso. Lo que muestra Candado no es
evidencia del comportamiento de Trustonic: es el gateway real contra una hipótesis.

## Dónde se toca

- `candado/server` (Go): el mock de LB One en `/integration/api/v2/*` y la API de la herramienta en `/api/*`.
- `candado/gateway.sh`: deja el secreto de las tenants en ministack (`:4566`) y arranca el gateway del clon
  `~/Desktop/CREDITOP/github/merchant-gateways` en `:5274` con `APP_ENV=local`.
- `candado/src` (Vue): la interfaz. `bin/candado`: la consola.

## Lo que se evaluó y NO se eligió

- **Usar `lbonetest-mockery-lambda`**: no tiene estado (todo `REQUEST_SUCCESS` con faker), no sirve para el ciclo.
- **Mockear el gateway en vez de LB One**: se perdería la traducción real de códigos, que es lo que lee legacy-backend.

## Cómo se comprueba

`make candado`, y `bin/candado swap --old <imei> --new <imei>` con cada valor de `bin/candado knob release-locked`.
