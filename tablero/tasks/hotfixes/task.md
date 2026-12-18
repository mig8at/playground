---
id: 149
title: "Tareas cortas"
nivel: creditop
clase: proyecto
stage: work
created: "2026-12-02T17:24:00-05:00"
knowledge: [ecommerce-store-api, ecommerce-context, lender-integrations, user-request-lifecycle]
jira: []
jira_title: ""
chat: [duncan, '#meddipay']
ramas: legacy-application:meddipay-webhook-replaced-order, legacy-backend:partner-request-access-message
---

## Pendientes

- [x] Mergear el PR del token de sucursal en el contexto de auditoría a `main` de legacy-backend —
      [#2183](pr:legacy-backend#2183), mergeado el 2026-12-03 y en producción desde el tag `v0.6.75`.
- [ ] Que Duncan cierre la prueba 5 de CORE-1047: el arreglo ya está en `staging`
      ([#2184](pr:legacy-backend#2184)) y en `qa`, `develop` y `lab` (llegó desde `main`). Termina con un
      `POST /api/ecommerce/payment-link` de cuerpo vacío con el token 46 de Refurbi que responde 422 en stg.
- [x] Confirmar en producción que payment-link vuelve a crear pedidos: desde el 2026-12-04 hay filas nuevas de
      `ecommerce_requests` con `origin = payment_link` (47 ese día, ~200 diarios hasta el 9) y el último
      `AlliedBranch::getAuthIdentifier` en Loki es del 2026-12-04 a las 21:09 UTC, justo después del despliegue;
      después, cero (ver la pila).
- [ ] Revisar con Refurbi (y los otros comercios con token) los pedidos que no se pudieron crear desde el
      2026-11-23. Termina con la lista de comercios afectados y a quién se le avisó.
- [ ] Preguntarle a Refurbi qué cambiaron en su checkout el 2026-12-10: desde ese día mandan casi nada a payment-link
      y empezaron a consultar `status` (ver la pila). Termina con su respuesta.
      Depende de: Refurbi — qué cambiaron.
- [x] Meddipay, caso 356: el arreglo del aviso está en `develop` ([#450](pr:legacy-application#450), mergeado el
      2026-12-17).
- [x] Meddipay, caso 356: el hotfix [#451](pr:legacy-application#451) está en producción desde el tag `v1.2.33` de
      legacy-application (2026-12-17). El aviso normal sigue funcionando: hubo uno completo a las 11:25.
- [ ] Meddipay, caso 356: confirmar con el primer caso real que el arreglo aplica una orden reemplazada. Producción
      no se puede probar a mano; sale solo cuando un cliente elige dos veces (17 casos en ~70 días; 5 avisos perdidos
      del 6 al 15 de diciembre). Al 2026-12-17 a las 15:40 no hubo ninguno desde el despliegue (ver la pila). Termina cuando
      esta consulta trae una fila «Aviso aplicado…» con su solicitud en 11, o con cero 404 de Meddipay en una semana:
      `SELECT created_at, user_request_id, description FROM logs WHERE controller LIKE '%MeddipayController%' AND description LIKE '%orden reemplazada%' AND created_at >= '2026-12-17'`.
- [x] Meddipay, caso 356: corregir la 662918 en producción con el script `fix-662918.php`. Lo corrió Oscar el
      2026-12-17 a las 11:36, desde el contenedor de legacy-application; quedó en 11 y Pullman recibió el aviso.
- [ ] Meddipay, caso 356: correr en producción `fix-meddipay-pending.php` (artifacts de #156, comando de una línea al lado)
      para la 601698 y la 631017, primero sin `APPLY` y después con `APPLY=1`. Termina cuando las dos están en 11 con su
      crédito de Meddipay y la fecha real de desembolso. Hace todo lo del aviso menos avisarle al cliente (el voucher queda
      generado, sin mandarse). La 662148 no va: su crédito ya está en la 662283.
      Depende de: Oscar — correrlo.
- [ ] OnVacation (Elite Vacances, comercio 313): confirmar con quien reportó de dónde salió el aviso de que efectivo y
      tarjeta fallan. La única falla, la 662961, fue una prueba de Creditop desde Bogotá con la cuenta de prueba de
      Asyco y una pestaña vieja de Elite; ningún asesor real de Elite eligió Tarjeta ni Efectivo en diciembre. Termina
      cuando se sabe si hubo un asesor real afectado o si el aviso venía de esa prueba.
      Depende de: Miguel — preguntarle a quien lo reportó.
- [ ] Términos de Meddipay bajo el celular: que Vivi diga qué hay que cambiar (texto, enlace o PDF). Los documentos
      de esa pantalla salen de `allied_documents` y `terms_and_conditions` por comercio; no hay ninguno de Meddipay.
      Termina con el cambio definido y aplicado. Depende de: Vivi — qué actualizar.
- [ ] OnVacation: el mensaje nuevo de la gestión ([#2433](pr:legacy-backend#2433), mergeado a `qa`) está en `qa` desde el 2026-12-17
      y desplegado ahí; falta que salga en el siguiente paso a producción. Termina cuando está en `main`.
- [ ] PR a legacy-backend (contra qa) para que un rechazo de las rutas de ecommerce con token deje rastro. Hoy
      `EnsureEcommerceToken` devuelve 401 (sin token o inválido) y 403 (sin la ability) sin loguear nada, y la gateway
      sólo guarda el código, sin decir de qué comercio. Loguear el motivo y, si se puede, la sucursal del token, sin el
      token. Termina con el PR mergeado y un 401 de prueba visible en Loki de qa.

## Objetivo

Un lugar para el trabajo de Creditop que se resuelve en horas o en un par de días y no merece una tarea propia: un
arreglo en caliente porque algo se rompió en producción, un caso que reporta operaciones, un script para corregir un
dato. Cada uno es un **frente** con su condición de cierre. Dice qué pasó, desde cuándo, a quién le pegó, cuál fue el
arreglo y cómo se comprobó. Al cerrarse, lo que pasó queda en la pila y el frente sale de los pendientes.

Si un frente crece (varios repos, varios días, un diseño que discutir), pasa a su propia tarea y el frente la enlaza.
Lo que se hace sin tarea y todavía no se sabe qué es va a #157 «Sin definir».

## Frente: payment-link en 500 por el contexto de auditoría (2026-12-02)

**Qué se rompió.** `POST /api/ecommerce/payment-link`, `GET /api/ecommerce/status/{orderId}` y
`POST /api/ecommerce/orders/{orderKey}/cancel` de legacy-backend responden 500 `Call to undefined method
App\Models\AlliedBranch::getAuthIdentifier()` con cualquier token de sucursal, en todos los ambientes.

**Por qué.** `SetAuditDbContext` (CORE-362, commit `efb82c038`) corre en todo el grupo `api` (`app/Http/Kernel.php`).
Con un Bearer resuelve `$request->user('sanctum')` y le pide `getAuthIdentifier()`. El token de payment-link es de una
`AlliedBranch`, que tiene `HasApiTokens` pero no es `Authenticatable`, así que revienta antes de llegar a
`EnsureEcommerceToken`. Llegó a producción con el tag `v0.6.59` (2026-11-23).

**Cómo lo vimos.** Duncan (Rambo) emitió un token nuevo de Refurbi en el admin de dev para la prueba 5 de CORE-1047 y
el POST de cuerpo vacío dio 500 en stg y dev en vez de 422.

**El arreglo.** Sólo un usuario `Authenticatable` da actor de auditoría; un token de sucursal lo deja en nulo.
[#2183](pr:legacy-backend#2183) a `main` de legacy-backend (tag `v0.6.75`) y [#2184](pr:legacy-backend#2184) a `staging`.

## Frente: Meddipay aprobó y Creditop siguió en «Seleccionó entidad» (caso 356, 2026-12-17)

**Qué pasó.** Solicitud 662918, de la tienda en línea de Pullman (pedido 2097272): 1.529.000 pesos en 12 cuotas. Visto
en PostHog, el cliente eligió Meddipay dos veces desde el mismo iPhone y el mismo Safari:
- 08:20 del 15 de diciembre: el registro guardó la orden `3D368051…`;
- 11:10, al volver a la pestaña: pidió una orden nueva, la `6652AED7…`, y el `syncOrderId` (CORE-553) pisó la primera;
- 11:15: Meddipay aprobó y desembolsó la **primera**. El aviso no la encontró en `lender_transactions` y falló seis
  veces, hasta las 13:26.

La solicitud quedó en 3, sin voucher, y Pullman no recibió el aviso del pago. Trampa del sistema: F-256.

**A quién le pegó.** Desde el 2026-10-06 se perdieron así 17 aprobaciones de Meddipay. 13 llegaron a 11 por otro
camino; 3 siguen en 3 (662918, 631017, 601698) y 662148 puede ser un crédito doble con 662283.

**El arreglo, paso a paso.**
1. El aviso de Meddipay, si no encuentra la orden, la busca en el historial `MEDDIPAY_%` de las solicitudes del cliente
   con la cédula del aviso. Sólo aplica un «Aprobado» con la solicitud en 3, 6 o 7. Bloquea la transacción y vuelve a
   leer la solicitud antes de decidir.
2. Probado con 10 pruebas del controlador y cinco avisos reales en local.
3. Goldfish antes de publicar: atendidas sus dos observaciones.
4. PR [#450](pr:legacy-application#450) a `develop`: revisado con Joel en el grupo #meddipay del chat, aprobado y
   mergeado.
5. Hotfix [#451](pr:legacy-application#451) a `main`, con los mismos dos commits: aprobado.
6. El script `fix-662918.php` hace con la 662918 lo mismo que el aviso: transacción, solicitud, voucher, entidad
   desembolsadora y aviso «completed» a Pullman. Tiene chequeos para no cambiar nada si el caso no es el esperado, y
   se probó en local dos veces.

**Lo que queda, aparte.** El arreglo de fondo para Meddipay y Prami, una tabla de órdenes y los webhooks en
legacy-backend, es la tarea #156. Welli (F-257) va en otra tarea, con producto.

**Cómo se comprueba la 662918 en producción**, después del script:

```sql prod
SELECT ur.user_request_status_id, ur.request_number, ur.disbursed_at, lt.order_id, lt.status_id, er.processed FROM user_requests ur JOIN lender_transactions lt ON lt.user_request_id = ur.id AND lt.lender_id = 39 JOIN ecommerce_requests er ON er.user_request_id = ur.id WHERE ur.id = 662918
```

Tiene que dar 11, `74043067`, una fecha, `3D368051-D3A2-461B-AACC-F92BD257E629`, 45 y `processed = 1`.

## Frente: OnVacation, efectivo y tarjeta fallan al elegirlas (2026-12-17)

**Qué se reportó.** En el comercio Elite Vacances (on-vacation, 313) el listado muestra tres entidades: Elite
Vacances (179, crédito propio), Tarjeta (182) y Efectivo (183). Al elegir efectivo o tarjeta, falla.

**Lo que dice el código.** Las tres tienen `path_id = 3`: la gestión es manual. Al elegirlas, el front no sigue el
flujo normal: manda a la pantalla «gestionar» de la solicitud (`available-lenders.tsx`, `LENDER_VERB.MANAGE` →
`ROUTE_PATHS.manageRequest`). Esa pantalla pide la solicitud a `UserRequestManagementService::show` del módulo Partner
de legacy-backend, que responde 403 «No tienes acceso a esta solicitud» si el comercio del usuario no es el de la
solicitud, o si el asesor no es quien la creó y no tiene permiso para ver todas.

**Lo que pasó.** La única selección reciente con falla es la 662961 (SDV Wayira, Tarjeta, 2026-12-15). Su asesor
pertenece al comercio Asyco (272), no a Elite Vacances: la pantalla «gestionar» le respondió 403. Con asesores del
propio comercio la pantalla funciona: en julio se marcaron a mano 182, 183 y 179, y la selección del 3 de diciembre
(651303) pasó sin error. Los 403 de `/api/loans/customer/requests/…` y los 404 de `ecommerce-request/by-user-request`
salen en todas las solicitudes, también en las que funcionan: son ruido, no la causa.

**Lo abierto.** Por qué un usuario de Asyco puede crear solicitudes en un punto de venta de Elite. Si es la misma
persona con dos comercios, el arreglo es de datos: un usuario en Elite. Si es algo que se quiere permitir, hay que
cambiar la regla de `show` para que mire el punto de venta del asesor.

## Lo que se evaluó y NO se eligió

- **Pasar `qa` a `staging` para que Duncan pruebe**: `qa`, `staging`, `develop` y `main` tienen el mismo middleware;
  no arregla nada.
- **Sacar las rutas de ecommerce del middleware** (`withoutMiddleware`): dejarían de auditar quién escribe, y cualquier
  otra ruta con token de sucursal seguiría expuesta al mismo 500.
- **Hacer `AlliedBranch` `Authenticatable`**: cambia un modelo compartido por los dos monolitos para que la auditoría lo
  registre como si fuera una persona; el id de la sucursal se mezclaría con ids de usuarios en `@app_user_id`.

## Cómo se comprueba

El test del middleware, sin `RefreshDatabase` (el archivo sólo usa `Tests\TestCase`):

```sh
./vendor/bin/sail artisan test Modules/Backoffice/tests/Unit/AuditDbContextTest.php
```

Contra un backend, con el token de una sucursal ecommerce (`php artisan ecommerce:issue-token <hash>`):

```sh
curl -s -w '\nHTTP %{http_code}\n' -X POST <backend>/api/ecommerce/payment-link -H "Authorization: Bearer <id|secreto>" -H 'Accept: application/json' -H 'Content-Type: application/json' -d '{}'
```

Con el arreglo: 422 (falta el cuerpo). Sin el arreglo: 500 `AlliedBranch::getAuthIdentifier()`.

## Referencias

- PR del arreglo: [legacy-backend#2183](https://github.com/Creditop-SAS/legacy-backend/pull/2183) a `main` y [legacy-backend#2184](https://github.com/Creditop-SAS/legacy-backend/pull/2184) a `staging` (el mismo commit).
- `knowledge/ecommerce-store-api` (las tres rutas y `EnsureEcommerceToken`).
- CORE-1047 (la prueba de Duncan que lo destapó) y CORE-362 (el middleware que lo introdujo).
