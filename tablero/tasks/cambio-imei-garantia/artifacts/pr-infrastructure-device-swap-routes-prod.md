<!--
PENDIENTE DE SUBIR (armado el 2026-12-09, 16:25). No se pusheó ni se abrió el PR.
Rama local: feat/CORE-654-device-swap-routes-prod (commit cf2e755), sobre main de infrastructure 88b4091.
El parche está al lado: infrastructure-device-swap-routes-prod.patch.
⚠ Choca con infrastructure#464 (el comodín {proxy+} de producción, de Joel): si #464 se mergea, este PR NO se sube.
Lo de abajo es el texto del PR.
-->

# feat(api-gateway-backoffice): publicar en prod las rutas del cambio de equipo por garantía (CORE-654)

Un solo ambiente: producción. Toca sólo `environments/prod/api-gateway-backoffice/terragrunt.hcl` (+109 líneas, nada borrado).

## Qué cambia

Publica en el gateway del backoffice de producción las nueve rutas del cambio de equipo por garantía. El gateway de
producción enumera las rutas una por una, sin `{proxy+}`, y ninguna de estas estaba: la pestaña «Cambio de equipo» de
la ficha del comercio recibe un 404 antes de que el authorizer vea la llamada.

| Método | Ruta (`/legacy-api/backoffice/merchants/{merchant}/…`) | Permiso en el authorizer |
|---|---|---|
| GET | `devices` | `merchant:view_devices` |
| GET | `devices/{userRequest}` | `merchant:view_devices` |
| GET | `devices/{userRequest}/imei-check` | `merchant:view_devices` |
| POST | `devices/{userRequest}/swap` | `merchant:swap_device` |
| GET | `device-swaps` | `merchant:view_devices` |
| GET | `device-swaps/{swap}` | `merchant:view_devices` |
| POST | `device-swaps/{swap}/confirm` | `merchant:swap_device` |
| POST | `device-swaps/{swap}/retry-release` | `merchant:swap_device` |
| POST | `device-swaps/{swap}/retry-undo` | `merchant:swap_device` |

Cada bloque es igual al de `GET /legacy-api/backoffice/merchants/{merchant}/extras`: `backoffice-authorizer`, el host
`legacy-backend.production.internal.creditop.com`, el `overwrite:path` con los parámetros interpolados y los tres
encabezados de identidad (`x-cognito-identity-id`, `x-user-profile-id`, `x-principal-id`). El backend guarda quién pidió
y quién confirmó cada cambio, así que `x-principal-id` es obligatorio.

## Por qué ahora

El backend ya está en producción: legacy-backend `v0.6.77` se desplegó el 2026-12-09 y las dos migraciones de
`device_swaps` corrieron ese día (la tabla existe, con `old_product_id` y `new_product_id`). Lo único que separa a la
pantalla del backend es el gateway.

## Relación con #464

[#464](https://github.com/Creditop-SAS/infrastructure/pull/464) pasa las rutas de `/legacy-api/backoffice/` de
producción a cinco `{proxy+}`, y con eso estas nueve quedan alcanzables sin enumerarlas. Los dos PR tocan el mismo
tramo del archivo y chocan. **Si #464 entra primero, este se cierra sin mergear.** Este existe para el caso contrario:
publicar el cambio de equipo sin esperar la revisión del colapso de 192 rutas y del caché del authorizer.

## Validación

- 291 `route_key` en el archivo (282 + 9), ninguna duplicada; llaves y corchetes balanceados.
- Las nueve rutas son exactamente las de `Modules/Backoffice/routes/backoffice.php` en `main` de legacy-backend
  (`fd8fa24ed`, el merge del release del 9 de diciembre): mismos métodos y mismos nombres de parámetro.
- En cada bloque el `overwrite:path` es la misma ruta con `/api/` y los parámetros interpolados, comprobado con un
  script y no a ojo.
- Contra `routes.json` de authz-policies: en `main` están 8 de las 9; en `develop`, las 9.
- No corrí `terragrunt hcl format --check` (terragrunt no está instalado en esta máquina) ni `terragrunt plan` en
  local, como pide el README: los corre el pipeline.

## Lo que falta aparte de este PR

- **`imei-check` sigue negada** hasta que [authz-policies#79](https://github.com/Creditop-SAS/authz-policies/pull/79)
  (`develop` → `main`) se mergee y se publiquen las políticas: es la única de las nueve que no está en `routes.json`
  de `main`. Sin ella la pantalla no puede revisar el IMEI nuevo mientras se escribe.
- **Quién puede usarlas**: en `roles/staff.yaml` de `main`, `operaciones` tiene `view_devices` y `swap_device`, y
  `lectura` tiene `view_devices`. `swap_device` libera el equipo anterior en la plataforma de bloqueo y eso no tiene
  vuelta atrás: si no se quiere abrir todavía, el freno va en authz-policies, no acá.
- **El gateway de bloqueo de producción** no tiene todavía el motivo opcional al liberar
  ([merchant-gateways#7](https://github.com/Creditop-SAS/merchant-gateways/pull/7), sólo en `develop`). El backend lo
  manda y el gateway viejo lo ignora, así que liberar un equipo que nunca se activó queda pendiente y se reintenta.

## Para revisar

`confirm` corre todos los pasos contra la plataforma de bloqueo dentro de la misma petición (consultar, enrolar,
guardar, liberar). El tope de una integración de HTTP API son 30 segundos. No se midió cuánto tarda `confirm` contra la
plataforma de producción, ni qué ve el usuario si el gateway corta antes de que termine.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
