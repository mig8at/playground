## Qué pasa

Desde el despliegue de `v0.6.59` (2026-11-23), las rutas de la API de ecommerce que usa una tienda con su token de
sucursal responden **500** en todos los ambientes, producción incluida:

- `POST /api/ecommerce/payment-link`
- `GET /api/ecommerce/status/{orderId}`
- `POST /api/ecommerce/orders/{orderKey}/cancel`

```
BadMethodCallException: Call to undefined method App\Models\AlliedBranch::getAuthIdentifier()
```

`SetAuditDbContext` corre en todo el grupo `api`. Con un Bearer resuelve `$request->user('sanctum')` y le pide
`getAuthIdentifier()`. El token de payment-link es de una `AlliedBranch`, que tiene `HasApiTokens` pero no implementa
`Authenticatable`, así que la petición revienta antes de llegar a `EnsureEcommerceToken`. El middleware entró con
`efb82c038` (CORE-362) y llegó a producción en `v0.6.59`.

Este PR va a `main` como hotfix; `qa`, `staging` y `develop` tienen el mismo middleware y necesitan el mismo commit.

## Qué cambia

`app/Http/Middleware/SetAuditDbContext.php`: sólo un usuario `Authenticatable` da el actor de auditoría. Con un token
de sucursal, `@app_user_id` queda en `NULL`, igual que una petición sin usuario. El resto del contexto (`@app_user_type`,
`@app_request_id`) no cambia.

`Modules/Backoffice/tests/Unit/AuditDbContextTest.php`: dos casos nuevos, un token de sucursal (pasa y no da actor) y
un token de usuario (da su id). El archivo no usa `RefreshDatabase`.

## Qué se midió

- **Producción (sólo lectura):** 35 errores con ese mensaje en las últimas 24 h; el token de la sucursal ecommerce de
  Refurbi se sigue usando (último uso hoy), y el último pedido con `origin = payment_link` es del 2026-11-23, cuando
  venían entre 180 y 340 por día.
- **Staging y dev:** el mismo 500 con un token recién emitido para Refurbi (`c390eed9`).
- **Local, con el arreglo:** `POST /api/ecommerce/payment-link` con cuerpo vacío responde 422 (antes 500); con un pedido
  completo responde 200 con `redirect_url` y `status: PENDING`; `GET /api/ecommerce/status/no-existe` responde 404
  `TransactionNotFound`.
- **Test:** `AuditDbContextTest` pasa 10/10; sin el arreglo, el caso del token de sucursal falla con el mismo
  `BadMethodCallException`.

## Cómo probarlo

Con el token de payment-link de una sucursal ecommerce:

```
curl -X POST <backend>/api/ecommerce/payment-link \
  -H "Authorization: Bearer <id|secreto>" -H 'Accept: application/json' \
  -H 'Content-Type: application/json' -d '{}'
```

Esperado: 422 con los campos que faltan, no 500.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
