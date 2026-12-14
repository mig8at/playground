---
id: 154
title: "Preaprobados simulados por comercio en qa"
nivel: creditop
stage: work
created: "2026-12-14T13:50:00-05:00"
knowledge: [pre-approvals-service]
jira: []
jira_title: "Preaprobados simulados por comercio en los ambientes de prueba"
ramas: [pre-approvals-service:lender-mock-routing]
---

## Pendientes

- [x] Publicar el PR de `feat/lender-mock-routing` contra `develop` en pre-approvals-service:
  [#121](pr:pre-approvals-service#121), abierto el 2026-12-14 con la descripción de `artifacts/pr-description.md`.
- [x] Subir a [#121](pr:pre-approvals-service#121) los arreglos de CodeRabbit (`4689579`) y contestar sus ocho comentarios.
- [x] Subir a [#121](pr:pre-approvals-service#121) el commit `6340761` con los comentarios 1 a 3 de Fercho (2026-12-14).
- [ ] Contestarle a Fercho los cinco comentarios en #121 y poner al día la descripción del PR (lista de ambientes, falla
  cerrada con el desvío apagado, credencial vencida si legacy-backend falla). Depende de: Miguel — el visto bueno.
- [ ] Corregir el host de ejemplo `wakfac4tl6` por `3l4paj5che` en `docs/MOCK_ROUTING.md` y `config/config.example.yaml` de
  pre-approvals-service y en el README de `credifamilia-mockery-lamba`. Termina con los dos PRs mergeados.
- [ ] Agregar una prueba en la fábrica que recorra todas las entidades con `mock_api_url` y compruebe que ninguna llama al
  host de la entidad (comentario 4 de Fercho), y unificar `hostAllowed` con el de Brilla (comentario 5). Termina con la
  prueba en CI.
- [ ] Conseguir la aprobación de [#121](pr:pre-approvals-service#121) y mergearlo a `develop`. Termina cuando está en
  `develop`. Depende de: el equipo — la revisión.
- [ ] Prender el interruptor en el despliegue de desarrollo del servicio (`pre-approvals-service-develop`):
  `LENDING_PRODUCTS_MOCK_ROUTING_ENABLED=true` y `LENDING_PRODUCTS_MOCK_ROUTING_ALLOWED_HOSTS` con el host de CADA mock
  (`3l4paj5che.execute-api.us-east-2.amazonaws.com`, el API del stack `credifamilia-mockery-development` en la cuenta de
  desarrollo, que sirve a Credifamilia y a Crédito 365 bajo `/credito365`; `wakfac4tl6` es otro stack sin las rutas nuevas; nunca el
  dominio común de API Gateway, que deja entrar cualquier cuenta de AWS), en el secreto `dev/pre-approvals-service` o en
  la definición de la tarea. Termina cuando el log de arranque del
  servicio desplegado lo muestra, o cuando una consulta desviada deja `lender consultation routed to mock`. Depende de:
  quien maneja los despliegues de AWS — hacer el cambio.
- [ ] Mergear las rutas de Crédito 365 bajo `credito365/` en el mock de Credifamilia (PR
  [Creditop-SAS/credifamilia-mockery-lamba#20](https://github.com/Creditop-SAS/credifamilia-mockery-lamba/pull/20)) y verlas desplegadas: termina cuando
  `https://3l4paj5che.execute-api.us-east-2.amazonaws.com/development/credito365/api/affiliate/v1/preapproved-quota/check`
  contesta `PREAPPROVED`. El #20 ya se mergeó, pero su despliegue falló en Trivy; el arreglo de dependencias va en
  [Creditop-SAS/credifamilia-mockery-lamba#21](https://github.com/Creditop-SAS/credifamilia-mockery-lamba/pull/21).
  Depende de: Miguel — mergear el #21.
- [ ] Proponer al equipo un servicio único de mocks que reemplace las lambdas por entidad (los escenarios en una base
  compartida, un host con un prefijo por entidad). Termina cuando el equipo decide si se hace.
- [ ] Cargar `mock_api_url` en las credenciales de Cencosud (364) para Crédito 365 (212) y Credifamilia (24), y ver el
  listado del qa desplegado con las dos preaprobadas. Antes, comprobar con `--dry` que el backoffice acepta una clave
  que no está en la plantilla de la entidad. Para Crédito 365 la URL es la del mock de Credifamilia con `/credito365`, y
  legacy-backend necesita `CREDITO365_API_URL` con esa misma URL para el Status API.

## Objetivo

Que en qa (el desplegado, no el wizard local) un comercio de pruebas vea sus entidades preaprobadas aunque el sandbox
de la entidad no conteste, **sin cambiar lo que ven los demás comercios**. Lo pidió el equipo que prueba Cencosud.

## Dónde se toca

pre-approvals-service, rama `feat/lender-mock-routing` (sale de `develop`):

- `internal/infra/mockroute/`: la política (`enabled`, `allowed_hosts`, nunca en producción), el destino en el contexto
  y el transporte que reescribe la URL: el esquema y el host del mock, con el path del mock delante del de la entidad.
- `internal/infra/lending_products/workflow.go`: en la etapa `credentials` lee `mock_api_url` de la credencial; desde
  ahí todas las llamadas de la consulta, incluida la autenticación, van al mock.
- `internal/infra/lending_products/factory/factory.go`: la política sale de la configuración y se la pasa a cada flujo.
- `internal/observability/httpdump/httpdump.go`: el transporte común de todos los clientes de entidades. Brilla tiene su
  propio cliente y lleva el desvío aparte.
- `internal/infra/services/credentials_service.go`: la caché de credenciales vence a los 5 minutos. Antes no vencía
  nunca, así que prender o apagar el mock esperaba un reinicio.

## Cómo se ataca

Un interruptor **por comercio y por entidad, guardado como dato**: la clave `mock_api_url` en la credencial. El
despliegue solo decide si se respeta y a qué hosts puede apuntar. Es el mismo patrón que ya usa Brilla con el
`api_url` de su credencial validado contra `allowed_hosts`. Una URL fuera de la política hace fallar la consulta en vez
de caer a la entidad real, porque quien prueba cree que está contra un mock.

## Lo que se evaluó y NO se eligió

- **Un repo y una lambda propios para Crédito 365** (`credito365-mockery-lambda`, como las otras nueve entidades). Se
  armó y probó en local, pero la cuenta no puede crear repos en la organización, y Miguel prefirió no agrandar un patrón
  que conviene reemplazar por un servicio único. Sus rutas pasaron, con el prefijo `credito365/`, al mock de Credifamilia.
- **Una lambda con inyección dinámica mientras tanto.** Lo dictado vive en la memoria de una instancia y se pierde
  cuando AWS levanta otra (trampa F-245); además dictar no crea rutas. Las reglas fijas no lo necesitan.
- **El wizard local contra qa, con el mock de preaprobados de la Mac.** Ya funciona (solicitud 505786 de Cencosud,
  las tres entidades preaprobadas), pero el equipo quiere probar en el qa desplegado.
- **Apuntar la entidad entera a un mock en la configuración del servicio.** Lo cambia para todos los comercios, y el
  servicio lo comparten develop, qa y staging.
- **Apuntar el wizard de qa entero a un mock.** Todo el que use qa vería preaprobados falsos.
- **Solo cambiar las variables de Credifamilia en el legacy-backend de qa.** No cambia el listado: las tarjetas las
  llena el servidor del wizard preguntándole a este servicio.

## Lo que NO entra

- La radicación de Credifamilia que hace legacy-backend por su cuenta (`PreApprovedLenderService`) sigue yendo a
  Credifamilia de verdad: este cambio solo cubre las consultas de pre-approvals-service.
- Marcar en la fila guardada que el resultado vino de un mock. Hoy queda en el log y en el host de la auditoría.

## Cómo se comprueba

En la rama, sin red:

```sh
go test -count=1 ./internal/infra/mockroute/ ./internal/infra/lending_products/... ./internal/infra/services/
golangci-lint run ./...
```

Desplegado: con el interruptor prendido y la clave en la credencial, consultar el listado del comercio en qa y buscar
`lender consultation routed to mock` en los logs del servicio.

## Referencias

- La política y cómo se prende: `docs/MOCK_ROUTING.md` en la rama.
- La carga de Cencosud en qa y por qué Crédito 365 y Credifamilia no contestan: tarea #153 (`carga-de-comercios`).

## Tarea (publicable)

## En una línea

Un comercio de pruebas puede pedir que las consultas de preaprobación de una entidad las conteste un simulador, sin
cambiar lo que ven los demás comercios.

## Por qué

En los ambientes de prueba hay entidades cuyo ambiente de pruebas ya no contesta o rechaza a todos, y entonces no se
puede ver el listado de un comercio con sus entidades preaprobadas.

## Dónde probar

qa, con el comercio de pruebas Cencosud.

## Cómo validar

Con el simulador prendido para Crédito 365 y Credifamilia en Cencosud, iniciar una solicitud desde el asesor de prueba
y llegar al listado: las dos aparecen preaprobadas. Otro comercio con las mismas entidades sigue mostrando la respuesta
real.

## Criterios de aceptación

- Solo el comercio que lo pidió recibe respuestas simuladas, y solo de las entidades que pidió.
- En producción el simulador nunca se usa, aunque la credencial lo pida.
- Apagarlo (quitar la clave de la credencial) vuelve a la entidad real en menos de 5 minutos, sin reiniciar nada.
