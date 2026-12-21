---
id: 163
title: "Rutas de legacy-backend que contestan sin saber quién llama"
nivel: creditop
stage: evaluation
created: "2026-12-20T21:00:00-05:00"
knowledge: [device-imei-validation#ruta-de-desembolso-del-dispositivo, device-locking#bloqueo-y-desbloqueo-manual, creditopx-policy-decision#la-lectura-get-policy-decision, creditopx-payment-application, infrastructure-changes]
jira: []
jira_title: ""
---

## Pendientes

- [ ] Medir qué de esto se alcanza desde internet: si el gateway de producción publica `api/loans/requests/device/*`,
  `api/loans/customer/requests/device/*`, `api/partners/*` y `api/loans/admin/*`, y con qué authorizer (el comodín
  del backoffice de legacy, `/legacy-api/backoffice/{proxy+}`, reescribe a `/api/backoffice/…` según
  `knowledge/infrastructure-changes`, así que en principio no las alcanza: hay que confirmarlo). Termina con la lista
  ruta por ruta (publicada sí/no, authorizer, si sobreescribe `x-user-id`) leída en el repo `infrastructure`, y con
  el orden de los arreglos de abajo decidido por eso.
  Depende de: Daniel Sánchez — confirmar lo que se lea en el repo con lo desplegado.
- [ ] Decidir qué identidad lleva el desembolso con IMEI: hoy lo llama el servidor del wizard, en la pantalla del
  asesor, sin identidad (`PromissoryNoteRepository::buildClient` arma el cliente sólo con la URL). Las opciones: la
  sesión Cognito del asesor (y comprobar que la solicitud es de una sucursal suya) o la del titular. Termina con la
  decisión escrita en «Cómo se ataca», con qué campos se comparan y qué código sale si no coinciden (403).
  Depende de: Miguel y quien lleve el flujo IMEI en el front.
- [ ] Desembolso con IMEI (`POST …/requests/device/{id}/disburse`): que exija esa identidad y que no vuelva a
  autorizar una solicitud que ya está en 11 u 8. Termina con S1, S2 y S5 en verde. ⚠ Toca dos repos y el orden
  importa (abajo, «El orden de despliegue»).
- [ ] Bloqueo manual de equipos (`api/partners/lock-device`, `unlock-device`, `unlock-pin-device`,
  `get-device-status`): que exijan una llave de servicio, como `EnsurePaymentVouchersInternalKey` del módulo Loans, y
  que legacy-application (`DeviceLockApiClient` y `CreditopXRequestHistoryController`) la mande. Termina con S3 y S6
  en verde.
  Depende de: quien cargue la llave nueva en los ambientes (Oscar o Daniel Sánchez).
- [ ] El grupo `api/loans/admin` (lecturas del detalle de una solicitud y escrituras: `manual-validation`,
  `formalize-external-managed`, `backfill-ado-images`, `regenerate-credifamilia-documents`): la misma llave de
  servicio, mandada por `LoansApiClient` y `LegacyLenderAttemptsService` de legacy-application (los dos llamadores que
  hay en `main`). Termina con S4 y S6 en verde.
- [ ] Intento de pago de cuota en paralelo: que cinco pedidos iguales a la vez abran UNA transacción pendiente, con el
  mismo bloqueo que ya usa el cupo rotativo en el mismo servicio. Termina con S7 en verde.
- [ ] Pasar los cambios de legacy-backend por la revisión previa y abrir UN PR a `qa`; el del front, UN PR a `qa`; el
  de legacy-application, UN PR a `develop`. Termina con los PR abiertos.
  Depende de: Miguel — permiso para abrir ramas y PRs en los tres repos.

- [ ] Adaptar el harness al desembolso con identidad (la suite `harness/suites/imei.json` y `dev/imei-screen.ts`
  llaman hoy sin ella), en el mismo momento que la rama del backend. Termina con S5 en verde contra la rama.

## Specs

Todos contra el backend local con la rama del arreglo (y legacy-application de la rama, donde se diga).

- **S1** · `bin/ariete run --probe imei-disburse-requires-auth` da «aguanta» (401 en los dos prefijos).
- **S2** · Con identidad válida: una solicitud con IMEI que ya está en 11 contesta 409 (o 422) y no cambia; con una
  identidad que no es la dueña (ni asesor de su sucursal), 403. Hace falta una prueba de Ariete nueva con esos dos
  casos (`imei-disburse-respects-owner-and-state`), con su solicitud sembrada.
- **S3** · `bin/ariete run --probe device-status-requires-auth` da «aguanta».
- **S4** · `bin/ariete run --probe admin-request-detail-requires-auth` da «aguanta».
- **S5** · `STOP_BEFORE_DEVICE` fuera: `make harness-suite SUITE=harness/suites/imei.json TARGET=local CLOSE=1 LAMBDA=1`
  cierra en 11 con la identidad nueva, y `node harness/dev/imei-screen.ts` (la pantalla del asesor) desembolsa.
- **S6** · `docker exec legacy-backend-laravel.test-1 php artisan route:list --path=partners -v` y `--path=loans/admin`
  listan la llave en CADA una de las rutas (las que escriben incluidas), y legacy-application de la rama contra el
  backend local consulta un equipo y lee la decisión de política con 200 (la arena con `--set` de la llave, o su
  cliente llamado por receta).
- **S7** · `bin/ariete run --probe wompi-intent-reused-in-parallel` da «aguanta» en tres corridas separadas por más
  de un minuto (el límite `payments-intent` es 5 por minuto por crédito: dentro del minuto la segunda da 429 y sale
  «sin decidir»).

## El orden de despliegue

Si el backend exige algo antes de que quien llama lo mande, se rompe en producción: el desembolso IMEI (plata), el
bloqueo manual y la pestaña Perfilamiento. Por eso:

1. Primero los que llaman: legacy-application manda la llave (la variable nueva, p. ej. `LEGACY_INTERNAL_API_KEY`, en
   sus dos clientes) y el front manda la identidad. Mandar de más no rompe nada.
2. Se carga la llave en los ambientes, del lado del backend y de legacy-application, con el mismo valor.
3. Recién ahí el backend exige. Para no atar el orden a mano, el middleware puede leer un interruptor (`settings`):
   apagado, sólo anota en el log quién llama sin llave; prendido, 401. Se prende cuando el log del ambiente pasa un día
   sin anotar nada.

## Objetivo

Que ninguna ruta de legacy-backend que mueve plata, bloquea un equipo o entrega el detalle financiero de un cliente
conteste a quien no dice quién es. Las de servicio a servicio, con una llave que no depende del gateway. Las de
cliente siguen confiando en el gateway para la identidad (`auth.cognito` lee `x-user-id`, que el gateway inyecta:
`ResolveCognitoUser`), así que ahí el backend agrega lo que sí es suyo: que la solicitud sea de quien llama y que no
esté ya cerrada. Lo encontró el banco de pruebas de
seguridad local el 2026-12-20 (campaña en la pila de la tarea 161): cuatro reglas rotas en legacy-backend. Las otras
cinco rotas de esa campaña son de legacy-application y de compras de Experian, y siguen en la tarea 160.

## Lo medido (backend local, 2026-12-20; código leído en legacy-backend `81234ee0`, legacy-application `2b1be305`, frontend-monorepo `89091810`)

| hueco | qué contestó sin identidad | quién la llama en `main` |
|---|---|---|
| desembolso con IMEI | 422 «El dispositivo no ha sido registrado correctamente» en los dos prefijos, con una solicitud sin equipo: el controlador corrió. Con equipo, desembolsa (deja la solicitud en 11) | el wizard (`promissory-note.repository.ts`, `disburseDeviceRequest`, prefijo `api/loans/requests`), sin identidad |
| estado de un equipo | 422 `GATEWAY_ERROR` con un IMEI y una tenant inventados: fue a la plataforma. Las hermanas que bloquean y desbloquean están en el mismo bloque y no se atacaron | legacy-application (`DeviceLockApiClient`, `CreditopXRequestHistoryController`), por `INTERNAL_LEGACY_API_URL`, con sólo `Accept` y `Content-Type` |
| detalle de una solicitud (admin) | 200 en `policy-decision`, `debt-capacity` y `risk-policy-review` | legacy-application (`LoansApiClient`, y `LegacyLenderAttemptsService` para `lenders/{id}/attempts`), igual. Ningún otro repo de `main-clones` llama a este grupo ni a `api/partners/*` (`git grep`, 2026-12-20) |
| intento de pago de cuota | 5×200 y de 2 a 4 transacciones pendientes distintas (en fila, el segundo reusa la del primero) | el wizard y `installment-payments` |

## Dónde se toca

- legacy-backend: `Modules/Loans/routes/api.php` (subgrupo `device`), `Modules/Loans/App/Http/Controllers/Customer/DeviceController.php`
  (`disburse`), `Modules/Partner/routes/api.php` (las cuatro rutas fuera del grupo `auth.cognito`),
  `Modules/Loans/App/Providers/RouteServiceProvider.php` (el grupo `api/loans/admin` y los alias de middleware),
  `Modules/Loans/App/Services/PaymentIntentService.php` (`createCuotaIntent`: `findReusablePendingCuota` y
  `createPendingCuotaTransaction` sin bloqueo entre los dos; `createRevolvingIntent`, en el mismo archivo, usa
  `lockForUpdate` dentro de `DB::transaction`).
- legacy-application: `app/Services/Api/DeviceLockApiClient.php` y `app/Services/Api/LoansApiClient.php` (mandar la llave).
- frontend-monorepo: `modules/loan-request-wizard/loan-origination/src/lib/infrastructure/promissory-note.repository.ts`.

## Cómo se ataca

1. Primero la medición del gateway: decide qué es urgente (lo publicado sin authorizer) y qué es defensa en
   profundidad.
2. Para lo que llama un servicio (legacy-application), una llave compartida en `Authorization: Bearer`, comparada con
   `hash_equals`, con el patrón de `EnsurePaymentVouchersInternalKey`: sin llave configurada, 401 (no pasa).
3. Para lo que llama el cliente (el desembolso), la identidad que ya usan las rutas de cliente (`auth.cognito`, por la
   cabecera que pone el gateway) y la comprobación de que la solicitud es de quien llama o del asesor de su sucursal
   (la decisión del pendiente), más la guarda de estado que el subgrupo hoy le quita (`validate.authorized.status`).
4. El intento de cuota: bloquear la solicitud (`lockForUpdate`) dentro de una transacción antes de buscar la pendiente
   reutilizable y crearla.

## Lo que NO entra

- Las rutas de prueba de legacy-application, Experian y los webhooks: tarea 160.
- Atacar las rutas que escriben (`lock-device`, `manual-validation`…): se prueban por su hermana de lectura; atacarlas
  bloquearía un equipo o validaría a una persona.

## Cómo se comprueba

- Cada arreglo, con su prueba de Ariete contra el backend local en la rama: `bin/ariete run --probe <id>` da «aguanta»;
  antes y después, `bin/ariete diff`.
- Que no se rompió el camino de verdad: un crédito IMEI del harness cierra en 11 (`STOP_BEFORE_DEVICE` fuera, la suite
  `harness/suites/imei.json`), el admin bloquea y desbloquea contra Candado y la pestaña Perfilamiento muestra la
  decisión.

## Referencias

- Las pruebas: `ariete/probes/auth/imei-disburse-requires-auth.yaml`, `device-status-requires-auth.yaml`,
  `admin-request-detail-requires-auth.yaml`, `ariete/probes/idempotency/wompi-intent-reused-in-parallel.yaml`.
- La campaña entera: la pila de la tarea 161 (2026-12-20, 9 rotas y 6 que aguantan).
