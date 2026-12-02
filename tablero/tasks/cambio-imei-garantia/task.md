---
id: 147
title: "Cambio de IMEIs"
stage: evaluation
created: "2026-12-02T14:34:24-05:00"
knowledge: [device-locking, device-imei-validation]
jira: []
jira_title: "Cambio de IMEIs"
---

## Pendientes

- [ ] Confirmar con producto qué es un crédito «elegible»: termina cuando se sepa si basta un producto con IMEI y un
  `device_lock` vivo o enrolado, o si también cuenta el estado del crédito (¿al día, en mora, bloqueado?).
  Depende de: Manuela Romero — regla de elegibilidad.
- [ ] Averiguar qué hace el gateway con `PUT /device-locking/devices/release` sobre un equipo BLOQUEADO; termina
  cuando se sepa si hay que desbloquear antes de liberar, y si el release se puede revertir (re-enrolar el viejo).
- [ ] Definir el orden transaccional (enrolar el nuevo ANTES de liberar el viejo, o liberar y compensar) contra lo
  que el gateway permite; termina con la decisión escrita en «Cómo se ataca» y un bloque en la pila.
- [ ] Ubicar cómo mandar un OTP por SMS y WhatsApp desde el admin con el copy de la historia; termina cuando se sepa
  si se reusa un servicio de OTP existente (¿cuál, en qué monolito?) o hay que crearlo.
- [ ] Diseñar la tabla de historial / auditoría del cambio (los ~15 campos de la historia); termina con la migración
  propuesta y dónde vive (`legacy-backend` o `legacy-application`).
- [ ] Decidir qué hacer con el `device_lock` vivo del IMEI viejo (si el crédito estaba bloqueado: ¿se bloquea el nuevo?).
- [ ] Escribir los `## Specs` / criterios corribles y pasar el `task.md` por `goldfish` antes de tocar un repo.

## Objetivo

Desde el admin, en el detalle de un crédito CreditopX con IMEI enrolado en Trustonic, permitir cambiar el
dispositivo por garantía: el asesor/admin escribe el IMEI nuevo, el cliente confirma con un OTP (SMS + WhatsApp),
y el backend libera el IMEI viejo en Trustonic, enrola el nuevo con la **misma tenant del crédito original**,
asocia el nuevo al crédito y conserva el viejo en un histórico auditable. Nunca debe quedar el viejo liberado sin
el nuevo enrolado.

## Dónde se toca

Contexto leído en [knowledge:device-locking](knowledge:device-locking) y
[knowledge:device-imei-validation](knowledge:device-imei-validation); lo siguiente se miró en `origin/main` el
2026-12-02 (legacy-backend `79dd0ff5c`, legacy-application `cb3e2f541`).

- **Admin, pestaña «Gestionar»** del crédito CreditopX:
  [RequestDetail.vue](repo:legacy-application/resources/js/pages/admin/requestsCreditopX/request-detail/RequestDetail.vue#L794).
  Sólo aparece con el registro vigente (comentario en L2210); ahí va la acción «Cambiar IMEI».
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

1. Backend (legacy-backend): un endpoint autenticado de cambio en dos pasos — `start` (valida el IMEI de 15 dígitos
   y Luhn, que el crédito tenga IMEI enrolado, consulta el nuevo en el gateway, genera y manda el OTP, crea la fila
   del historial en `pending_otp`) y `confirm` (valida OTP y ejecuta). La tenant se lee del comercio del crédito.
2. Ejecución con compensación: enrolar el nuevo → si falla, cortar sin tocar el viejo; liberar el viejo → si falla,
   liberar el nuevo y dejar todo como estaba; recién entonces, en transacción, actualizar `user_request_products` y
   cerrar la fila del historial. (Orden sujeto al pendiente de qué permite el gateway.)
3. Admin (legacy-application): acción «Cambiar IMEI» en Gestionar, con campo de IMEI, paso de OTP y error visible.

## Lo que se evaluó y NO se eligió

- Reusar `/api/partners/*` tal cual desde el admin: no sirve, toma la tenant del cuerpo y no autentica.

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

Permitir desde el admin cambiar por garantía el dispositivo (IMEI) de un crédito CreditopX con Trustonic, con
confirmación del cliente por OTP.

## Por qué

Cuando un equipo financiado se cambia por garantía, el crédito queda asociado a un IMEI que ya no tiene el cliente, y
el bloqueo por mora apuntaría al equipo equivocado.

## Qué cambia

Nueva acción «Cambiar IMEI» en Gestionar del crédito de consumo: pide el IMEI nuevo, envía un OTP al cliente por SMS y
WhatsApp y, al validarlo, libera el equipo anterior en Trustonic, enrola el nuevo con la misma configuración del
comercio, lo asocia al crédito y guarda el historial del cambio.

## Alcance

Sólo créditos CreditopX con un IMEI enrolado en Trustonic. No cambia la tenant de la operación.

## Criterios de aceptación

- Sin OTP válido no se libera ni se enrola nada.
- Si falla Trustonic al enrolar o al liberar, el admin ve el error y el crédito sigue con su IMEI original enrolado.
- El crédito queda con el IMEI nuevo y el anterior queda en el historial con los datos de auditoría de la historia.
