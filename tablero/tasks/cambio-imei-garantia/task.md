---
id: 147
title: "Cambio de IMEIs"
stage: evaluation
created: "2026-12-02T14:34:24-05:00"
knowledge: [device-locking, device-imei-validation, backoffice-merchants]
jira: [CORE-654]
jira_title: "Cambio de IMEIs"
ramas: legacy-backend:CORE-654
---

## Pendientes

- [ ] Confirmar con producto qué es un crédito «elegible»: termina cuando se sepa si basta un producto con IMEI y un
  `device_lock` vivo o enrolado, o si también cuenta el estado del crédito (¿al día, en mora, bloqueado?).
  Depende de: Manuela Romero — regla de elegibilidad.
- [x] Averiguar si el release se puede revertir — no: el contrato del gateway lo declara IRREVERSIBLE (sale de la
  gestión y para volver hay que re-enrolar); el gateway no valida nada antes de pasarlo a Trustonic. Ver la pila.
- [x] Definir el orden: enrolar el nuevo → desbloquear el viejo si está bloqueado → liberar el viejo → guardar.
  Escrito en «Cómo se ataca».
- [ ] Probar en Trustonic, con un equipo de prueba, (a) qué pasa al liberar un equipo BLOQUEADO (¿queda
  desbloqueado, queda trabado, lo rechaza con `DEVICE_NOT_ALLOWED_DEREGISTER`?) y (b) si un IMEI liberado se puede
  volver a enrolar; termina con las dos respuestas medidas. En producción el release nunca corrió, así que no hay
  evidencia real. Depende de: quien maneje la cuenta de Trustonic — un equipo y una tenant de prueba.
- [ ] Ubicar cómo mandar un OTP por SMS y WhatsApp desde una ruta del backoffice con el copy de la historia; termina
  cuando se sepa si se reusa el OTP de legacy-backend o el `otp-service` / `messaging-service`, o hay que crearlo.
- [ ] Diseñar la tabla de historial / auditoría del cambio (los ~15 campos de la historia) en legacy-backend; termina
  con la migración propuesta. El actor sale de `ResolveBackofficeActor` (`users` de staff).
- [ ] Definir con Joel cómo se ve en la ficha del comercio: pestaña nueva (`devices`) con los créditos del comercio
  que tienen IMEI enrolado, o búsqueda por IMEI / documento; termina con la pantalla acordada.
  Depende de: Joel — la forma de la pestaña.
- [ ] Pedir el permiso nuevo en `authz-policies` (p. ej. `merchant:change_device` en `merchant.yaml`); termina con
  el permiso en el catálogo y el principal de staff que lo tiene.
- [ ] Decidir qué hacer con el `device_lock` vivo del IMEI viejo (si el crédito estaba bloqueado: ¿se bloquea el nuevo?).
- [ ] Escribir los `## Specs` / criterios corribles y pasar el `task.md` por `goldfish` antes de tocar un repo.

## Objetivo

Desde el **backoffice nuevo, en la sección Comercios** (decisión de Joel, 2026-12-02; no el admin de
legacy-application que nombra la historia), sobre un crédito CreditopX del comercio con IMEI enrolado en Trustonic,
permitir cambiar el dispositivo por garantía: el usuario de staff escribe el IMEI nuevo, el cliente confirma con un OTP (SMS + WhatsApp),
y el backend libera el IMEI viejo en Trustonic, enrola el nuevo con la **misma tenant del crédito original**,
asocia el nuevo al crédito y conserva el viejo en un histórico auditable. Nunca debe quedar el viejo liberado sin
el nuevo enrolado.

## Dónde se toca

Contexto leído en [knowledge:device-locking](knowledge:device-locking) y
[knowledge:device-imei-validation](knowledge:device-imei-validation); lo siguiente se miró en `origin/main` el
2026-12-02 (legacy-backend `79dd0ff5c`, legacy-application `cb3e2f541`, frontend-monorepo `e7ab1173b`).
Cómo está armado el backoffice: [knowledge:backoffice-merchants](knowledge:backoffice-merchants).

- **La ficha del comercio en el backoffice** (`apps/backoffice`, ruta `merchants/:merchantId`, sólo staff, pool de
  staff): la vista es `MerchantDetailView` del paquete `@creditop/backoffice-merchants`
  (`modules/backoffice/merchants`), y sus pestañas están en
  [MERCHANT_TABS](repo:frontend-monorepo/modules/backoffice/merchants/src/lib/navigation/merchant-tab.ts#L7)
  (`health`, `details`, … `ranking`): ahí entra una pestaña nueva. La ruta exige `merchant:view`.
- **El backend del backoffice**: `Modules/Backoffice/routes/backoffice.php` de legacy-backend, bajo `/api/backoffice`
  (el BFF la publica como `api/backoffice/*` con el token de staff). El grupo exige `cognito.token:staff` y
  `ResolveBackofficeActor`; el permiso de cada ruta lo evalúa el authorizer del gateway con `authz-policies` y la
  pantalla esconde la acción con `useCan`: el controlador no chequea nada propio
  ([backoffice.php](repo:legacy-backend/Modules/Backoffice/routes/backoffice.php#L346)). Las rutas nuevas van en
  `Route::prefix('merchants')`, p. ej. `/merchants/{merchant}/devices…`, y el permiso en
  `authz-policies/policies/resource_policies/merchant.yaml`.
- **Admin de legacy-application (descartado como lugar, sirve de referencia)**: la pestaña «Gestionar» del crédito
  CreditopX en
  [RequestDetail.vue](repo:legacy-application/resources/js/pages/admin/requestsCreditopX/request-detail/RequestDetail.vue#L794),
  que es lo que nombra la historia.
- **Lo que el admin ya hace con equipos**: `deviceManagement` y `devicePinUnlock` en
  [CreditopXRequestHistoryController](repo:legacy-application/app/Http/Controllers/Admin/CreditopXRequestHistoryController.php#L920)
  (rutas `device-management*` en `routes/admin.php`), que reenvían `imei` y `trustonic_tenant_key` del request a
  `/api/partners/*` de legacy-backend y auditan en `device_lock_audits`. Ojo: esos endpoints de legacy-backend no
  autentican ni comprueban que el IMEI sea del comercio (ver [knowledge:device-locking#bloqueo-y-desbloqueo-manual](knowledge:device-locking#bloqueo-y-desbloqueo-manual)).
  La regla de tenant de la historia pide lo contrario: la tenant sale del crédito, no del request.
- **Enrolar**: `AlliedProductService::enroll` en
  [Modules/Partner](repo:legacy-backend/Modules/Partner/App/Services/AlliedProductService.php#L58): `POST
  /device-locking/devices/enroll` y luego `GET /device-locking/devices/status` (de ahí salen nombre/modelo = el
  «producto»). El orden importa: el equipo queda inscrito afuera antes de guardar la fila.
- **Liberar**: [DeviceLockingApiClient::releaseDevices](repo:legacy-backend/app/Services/DeviceLockingApiClient.php#L63)
  (`PUT /device-locking/devices/release`, cabecera `X-Lb-Tenant-Id`). Hoy lo usa el ciclo de liberación de créditos
  pagados (`app:unroll-devices-paid`, estados `pending_release` / `released` en `device_locks`).
- **Dónde vive el IMEI del crédito**: `user_request_products.imei` (no `user_request_device_info`); la tenant en
  `allieds.trustonic_tenant_key`.
- **No existe** en ninguno de los dos monolitos ni en frontend-monorepo nada de «cambio de IMEI» ni histórico de IMEI
  (`git grep` de `change.?imei|imei_history|previous_imei|replace.?imei` sin resultados).

## Cómo se ataca

Borrador, a confirmar con los pendientes:

1. Backend (legacy-backend, `Modules/Backoffice`): rutas bajo `/api/backoffice/merchants/{merchant}/…` — listar los
   créditos del comercio con IMEI enrolado, y el cambio en dos pasos: `start` (valida el IMEI de 15 dígitos y Luhn,
   que el crédito sea de ESE comercio y tenga IMEI enrolado, genera y manda el OTP, crea la fila del historial en
   `pending_otp`) y `confirm` (valida OTP y ejecuta). La tenant se lee del comercio del crédito, nunca del cuerpo.
2. Ejecución, ordenada porque el release es irreversible (lo último que se hace afuera):
   1. enrolar el nuevo (`enroll` + consulta de estado) → si falla, cortar sin tocar el viejo;
   2. si el viejo está bloqueado (`device_lock` vivo o estado del gateway), desbloquearlo → si falla, liberar el
      nuevo y cortar (el viejo queda como estaba);
   3. liberar el viejo → si falla, liberar el nuevo y, si se desbloqueó en el paso 2, volver a bloquearlo;
   4. recién entonces, en transacción, actualizar `user_request_products`, cerrar los `device_locks` del viejo y la
      fila del historial.
   Si la prueba en Trustonic muestra que un equipo bloqueado se libera sin problema, el paso 2 sobra.
3. Front (frontend-monorepo, `modules/backoffice/merchants`): pestaña nueva en la ficha del comercio con los
   créditos con equipo, la acción «Cambiar IMEI» (campo de IMEI, paso de OTP, error visible) escondida con `useCan`.
4. Permiso nuevo en `authz-policies`.

Son tres repos: un PR por repo (legacy-backend, frontend-monorepo, authz-policies).

## Lo que se evaluó y NO se eligió

- **El admin de legacy-application** (la pestaña «Gestionar» del crédito, que es lo que dice la historia): Joel pidió
  el backoffice, que es lo que reemplaza al admin.
- **Que lo haga el comercio con su propia sesión** (asesor o admin del comercio): se descartó; lo hace staff desde
  la sección Comercios del backoffice.
- Reusar `/api/partners/*` tal cual: no sirve, toma la tenant del cuerpo y no autentica.

## Lo que NO entra

- Cambiar la tenant de la operación (la historia lo prohíbe).
- Créditos sin IMEI enrolado.

## Cómo se comprueba

En local el gateway (merchant-gateways) no resuelve (`MERCHANT_GATEWAYS_HOST` falso, F-23): hay que mockearlo o
probar en qa con un comercio con tenant de Trustonic. Pendiente de armar la receta.

## Referencias

- Jira: [CORE-654](jira:CORE-654) — reportada por Manuela Romero, Sprint 22.
- [knowledge:device-locking](knowledge:device-locking) · [knowledge:device-imei-validation](knowledge:device-imei-validation)


## Tarea (publicable)

## En una línea

Permitir desde el backoffice, en la sección Comercios, cambiar por garantía el dispositivo (IMEI) de un crédito CreditopX con Trustonic, con
confirmación del cliente por OTP.

## Por qué

Cuando un equipo financiado se cambia por garantía, el crédito queda asociado a un IMEI que ya no tiene el cliente, y
el bloqueo por mora apuntaría al equipo equivocado.

## Qué cambia

En la ficha del comercio del backoffice, una acción «Cambiar IMEI» sobre sus créditos con equipo: pide el IMEI nuevo, envía un OTP al cliente por SMS y
WhatsApp y, al validarlo, libera el equipo anterior en Trustonic, enrola el nuevo con la misma configuración del
comercio, lo asocia al crédito y guarda el historial del cambio.

## Alcance

Sólo créditos CreditopX con un IMEI enrolado en Trustonic. No cambia la tenant de la operación.

## Criterios de aceptación

- Sin OTP válido no se libera ni se enrola nada.
- Si falla Trustonic al enrolar o al liberar, el usuario del backoffice ve el error y el crédito sigue con su IMEI original enrolado.
- El crédito queda con el IMEI nuevo y el anterior queda en el historial con los datos de auditoría de la historia.
