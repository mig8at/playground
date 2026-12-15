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
- [x] Prender el interruptor en el despliegue de desarrollo (2026-12-14): dos claves en el secreto
  `dev/pre-approvals-service` (`LENDING_PRODUCTS_MOCK_ROUTING_ENABLED`, `..._ALLOWED_HOSTS` con
  `3l4paj5che.execute-api.us-east-2.amazonaws.com`) y el job de deploy relanzado; el log de arranque dice
  `effective_enabled true`. Otro mock se suma agregando su host a `ALLOWED_HOSTS` (nunca el dominio común de API
  Gateway) y relanzando el deploy.
- [ ] Mergear las rutas de Crédito 365 bajo `credito365/` en el mock de Credifamilia (PR
  [Creditop-SAS/credifamilia-mockery-lamba#20](https://github.com/Creditop-SAS/credifamilia-mockery-lamba/pull/20)) y verlas desplegadas: termina cuando
  `https://3l4paj5che.execute-api.us-east-2.amazonaws.com/development/credito365/api/affiliate/v1/preapproved-quota/check`
  contesta `PREAPPROVED`. El #20 ya se mergeó, pero su despliegue falló en Trivy; el arreglo de dependencias va en
  [Creditop-SAS/credifamilia-mockery-lamba#21](https://github.com/Creditop-SAS/credifamilia-mockery-lamba/pull/21).
  Depende de: Miguel — mergear el #21.
- [ ] Proponer al equipo un servicio único de mocks que reemplace las lambdas por entidad. El prototipo está en
  `Creditop-SAS/mimic-service` (`main`, subido el 2026-12-14; su README tiene el diseño), sin Mockoon: rutas `/{ambiente}/{proveedor}/{ruta
  real}`, un happy path por ruta y el resto dictado por cédula, compatible con el `mockoon-admin/global-vars` de hoy.
  Sin S3: el catálogo va en el binario y lo dictado en memoria, con una sola instancia (falta confirmar que el despliegue
  lo permite; si no, DynamoDB). Faltan las secuencias y portar Credifamilia y los demás. Termina cuando el
  equipo decide si se hace.
- [x] Cargar `mock_api_url` en las credenciales de Cencosud (364) para Crédito 365 (212) y Credifamilia (24) (2026-12-14):
  las dos salen preaprobadas por el mock en el servicio de qa; Credifamilia aprueba sólo cédulas 2997/2998 y en la
  segunda consulta.
- [x] (2026-12-14, revisión 309 de legacy-backend-qa) Poner `CREDITO365_API_URL` de legacy-backend en qa con la URL del mock (`…/development/credito365`), para que el
  Status API de Crédito 365 siga después del listado. Termina con una solicitud de Cencosud que pasa de la selección.
- [ ] Arreglar en el harness la consulta de preaprobados de `harness-case PRE=1`: que use el servicio del ambiente
  (no el mock local :8095) y mande `applicant_id`/`merchant_id` como texto. Termina con `PRE=1 TARGET=qa` dando el
  mismo estado que la consulta a mano.
- [ ] Decidir con el equipo qué hacer cuando Experian se cae en el formulario laboral. Con un cliente sin ingreso en Ágil
  Data ni Mareigua, la compra forzada de Acierta+Quanto (`storeLaboralInfoOrchestrator`) relanza el error y el cliente ve
  ONB030, un 500 genérico. En datos personales, en cambio, el mismo error se atrapa y la solicitud termina en un rechazo
  limpio. Así está en `main`; medido en local y en qa el 2026-12-15 (505915). Termina con una tarea o un issue que lo
  cubra. Depende de: Miguel — si se abre.
- [ ] Decidir con el equipo el hallazgo alto del AML de TusDatos que no cancela. Con la foto AWS aprobada,
  `identity-validation-status` sigue por `requestCompletionPath()` → `resolvePostValidationStep`, que no mira el AML, y
  llega a la fecha de pago. El polling sí cancela con `has_findings`, pero pierde la carrera. Visto con navegador en qa el
  2026-12-15: 505938 cerró en 11 con `has_findings` true. Falta confirmar con un cliente real, donde la foto la aprueba
  una persona o Rekognition. Termina con una tarea o un issue que lo cubra. Depende de: Miguel — si se abre.
- [x] (2026-12-15) Levantar el servicio de preaprobados en local apuntado a mimic y conectarle el backend y el wizard
  locales. Bancolombia consumo y BNPL, Welli, Meddipay, Credifamilia y Prami preaprueban por mimic, directo y desde el
  listado del wizard. No hizo falta cambiar mimic.
- [x] (2026-12-15) Cargar en la base local Crédito 365 (local 222, comercio 184) y Brilla (19, Compulago 53) y probarlas por
  mimic: las dos preaprueban, también desde el listado del wizard. Welli Risk (166) no pasa por el servicio de
  preaprobados (no tiene adaptador).
- [x] (2026-12-15) Publicar las rutas SOAP de mimic ([mimic-service#3](https://github.com/Creditop-SAS/mimic-service/pull/3),
  mergeado y desplegado) y apuntar `CREDIFAMILIA_CONSUMO_WSDL` del backend local a mimic desplegado: una solicitud de
  Credifamilia cerró en local con la radicación en mimic.creditop.com.
- [ ] Decidir si se corrige que una radicación de Credifamilia Consumo con error en `transaccionConsumo` termine en
  `CREDIT_COMPLETED` (el envío del documento pisa el error). Pasa en `main` y en `qa`. Termina con un PR en legacy-backend o
  con la decisión de dejarlo. Depende de: Miguel — si va en esta tarea o en una aparte.
- [ ] (plan del 2026-12-16) En qa, apuntar a mimic por variable de entorno, de a una, las entidades que el servicio de
  preaprobados consulta afuera (medido el 2026-12-15 en la base de qa y en `GET mimic.creditop.com/api/spaces/qa`):
  - con mock en mimic y variable lista: Prami (12), Welli (23 y sus variantes 141, 142, 166, 215), Meddipay (39),
    Bancolombia BNPL (68) y Consumo (100), Flamingo (171), Credifamilia (24 y 216, rt=4, que también consulta por el
    servicio);
  - con mock en mimic pero SIN la variable del host en su lista: Crédito 365 (212). Hay que agregar
    `lending_products.credito365.api_url` en mimic antes;
  - Brilla (19, 123): su URL viene en la credencial de cada distribuidora, no en una variable;
  - sin mock en mimic: BCP Consumo (206) y BCP vehicular (207), que son de Perú;
  - tipo 1 en qa pero NO en prod: Banco de Bogotá (5, 133) y Su+pay (11) son tipo 0 en prod; SmartPay (153) es tipo 2.
    En local ya están como en prod. Compensar (47) es tipo 1 en los dos pero sin uso ni cliente en el servicio.
  Termina con cada entidad del primer grupo consultando mimic en qa y aprobando y rechazando por dictado. Depende de:
  Miguel — aprobar cada cambio en los secretos compartidos.
- [ ] Llevar a qa las preaprobaciones de Credifamilia, Finandina y CrediPullman, de a una entidad (no todo el servicio
  de una vez). En local ya aprueban y rechazan con el servicio real. Termina con las tres aprobando y rechazando en qa por
  dictado. Depende de: Miguel — aprobar cada cambio en la configuración o los datos compartidos de qa.
- [x] (2026-12-15) Publicar los escenarios de rechazo de mimic ([mimic-service#2](https://github.com/Creditop-SAS/mimic-service/pull/2),
  mergeado y desplegado) y ver un rechazo en el listado: con `"scenario":"rejected"` dictado a la cédula del sandbox de
  BNPL, el wizard local muestra «Bancolombia - Compra y paga después · Sin cupo disponible».
- [x] (2026-12-15) Averiguar por qué Credifamilia llega sin cédula y falla al elegirla. Lo primero es una deriva local:
  `corbeta_allieds` incluye al comercio 24 sólo en la base local. Lo segundo pasa en autogestión cuando la entidad del
  riel 4 tiene credencial y `user_self_management = 0`: el backend no manda `continueUrl` y el front muestra «No se pudo
  procesar la solicitud» (así está en qa y en main).
- [x] (2026-12-15) Sacar el 24 de `corbeta_allieds` en la base local, como en qa: Calle 127 vuelve a pedir datos
  personales.
- [ ] Decidir si se abre el arreglo del riel 4 con credencial en autogestión: guardar `$inPlatformContinueUrl` también en
  esa rama de `UserRequestService`. Termina con una tarea o un issue. Depende de: Miguel — si se abre.
- [ ] Averiguar el 422 de `update-user-request` al elegir Prami (sucursal a203793f) y el 404 de Welli en
  `/self-service/<hash>/` al cerrar. Los dos pasan también con el mock viejo. Termina con la causa en un bloque.
- [x] (2026-12-15) Igualar en local la tabla `lenders` a prod (a qa las que prod no usa): Banco de Bogotá queda en tipo 0
  y ya no se le pide preaprobación. Credifamilia, Finandina y CrediPullman cierran en local así.
- [ ] Decidir si Banco de Bogotá (5 y 133) y Su+pay (11) pasan a `response_type` 0, y SmartPay (153) a 2, en la base
  compartida, como en prod (medido el 2026-12-15 por nombre contra prod: son las únicas que difieren, además de Finandina,
  que en qa es 4 a propósito y en prod no tiene solicitudes). Con 1 el wizard
  la consulta al servicio de preaprobados, que no la conoce, y la tarjeta sale con error (29 veces en 7 días en qa;
  Rogans la tiene prendida). Depende de: Miguel — aprobar el cambio en la base compartida.
- [x] (2026-12-15) Igualar a prod en local las tablas de configuración de cada entidad (reglas base, DataCrédito base,
  categorías, validación de identidad, estados, requisitos, perfiles del riel 4), sin las claves de credencial de prod.
- [x] (2026-12-15) Igualar a prod lo que faltaba en local, emparejando por nombre: las columnas que prod agregó por SQL,
  las renombradas, 73 entidades nuevas con id nuevo y su configuración. Los ids de local siguen siendo los de qa.
- [x] (2026-12-15) Enseñarle al caminador a pedir la preaprobación como el front, a reconocer la entrega a la
  entidad y a frenar ante una tarjeta bloqueada: Crédito 365 llega a la entidad por HTTP y por navegador en local.
- [x] (2026-12-15) Averiguar por qué Credifamilia salía «muy baja»: una regla de sucursal vieja en local. Las reglas
  de cada sucursal quedaron como prod, y Credifamilia se prueba en la DENTIX `7c519cfb`; cierra en 11 por los dos
  motores.
- [ ] (plan del 2026-12-16) Hacer más pruebas en local con la rama por host antes de publicarla. Termina con las
  corridas de las cuatro entidades en verde por los dos motores, el día del PR.
- [ ] Publicar el PR de pre-approvals-service que deja mock o entidad real sólo por la variable del host de cada
  entidad (rama `refactor/lender-hosts-by-env-only`, probada en local; descripción en
  `artifacts/pr-hosts-by-env.md`). Termina con el PR mergeado en `develop` y, en el mismo despliegue, los hosts de
  Crédito 365 y Credifamilia apuntados a mimic en desarrollo, sin `LENDING_PRODUCTS_MOCK_ROUTING_*` y sin
  `mock_api_url` en las credenciales de Cencosud. Depende de: Miguel — cuándo publicarlo, y el cambio del secreto compartido.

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

A mano en el wizard del asesor de Cencosud (qa), una persona nueva por prueba:

```sh
make harness-cencosud-qa            # saca la persona, le dicta las centrales e imprime sus datos
make harness-cencosud-qa CMD=otp    # el código del celular, después de tocar «Continuar»
```

`harness/bin/cencosud-qa.sh` es autocontenido: no llama a nada de my-tools y es el que se le pasa a otra persona. Pide
bash, curl, python3, la VPN de dev y, para comprobar que la persona sea nueva y la autogestión de Credifamilia, las
llaves de la base de qa arriba del archivo (o en `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD`) más el
cliente `mysql` o Docker. Sin llaves avisa y sigue. `make` le pasa las del conector de qa. No puede revisar el
`mock_api_url` de las credenciales (va cifrado) ni el interruptor del servicio.

La cédula empieza en 2997: Credifamilia la aprueba por regla fija con la fianza anticipada del 18 % (cupo 10.695.175,
cuota 65.231 a 24 por 1.000.000), y Crédito 365 aprueba todo lo que no empiece en 3650–3655. Con una cédula común
Credifamilia también sale aprobada, pero con la fianza por defecto del mock (10,72) y una cuota absurda (735.155).
Nequi no se puede terminar en qa: su banner no carga y el backend le pregunta al sandbox real de Nequi.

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
