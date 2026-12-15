---
id: 149
title: "Arreglos en caliente"
nivel: creditop
clase: proyecto
stage: work
created: "2026-12-02T17:24:00-05:00"
knowledge: [ecommerce-store-api, ecommerce-context]
jira: []
jira_title: ""
chat: [duncan]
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
- [ ] PR a legacy-backend (contra qa) para que un rechazo de las rutas de ecommerce con token deje rastro. Hoy
      `EnsureEcommerceToken` devuelve 401 (sin token o inválido) y 403 (sin la ability) sin loguear nada, y la gateway
      sólo guarda el código, sin decir de qué comercio. Loguear el motivo y, si se puede, la sucursal del token, sin el
      token. Termina con el PR mergeado y un 401 de prueba visible en Loki de qa.

## Objetivo

Un lugar para los arreglos que van directo a producción porque algo se rompió ahí: qué pasó, desde cuándo, a quién le
pegó, cuál fue el arreglo y cómo se comprobó. Cada arreglo es un frente con su condición de cierre; al cerrarse, lo que
pasó queda en la pila y el frente sale de los pendientes.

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
