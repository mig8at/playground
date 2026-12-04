# CORE-654 · Lo que se pide a `authz-policies` y a `infrastructure`

Borrador del 2026-12-03, armado leyendo `origin/main` de cada repo (`authz-policies` `482fb9c`, `infrastructure`
`dce9b29`). Las nueve rutas son las de `legacy-backend` `feature/CORE-654-imei-change` (sin mergear).

## Las nueve rutas

| método | ruta en legacy (`/api/backoffice/…`) | qué hace | permiso propuesto |
|---|---|---|---|
| GET | `merchants/{merchant}/devices` | créditos con equipo del comercio; busca por celular, IMEI o solicitud | `merchant:view_devices` |
| GET | `merchants/{merchant}/devices/{userRequest}` | un crédito con lo que ve la plataforma de bloqueo | `merchant:view_devices` |
| GET | `merchants/{merchant}/devices/{userRequest}/imei-check` | revisa el IMEI nuevo mientras se escribe (`stage=credits` la base, `stage=platform` la plataforma); no crea nada (sumada el 2026-12-04) | `merchant:view_devices` |
| GET | `merchants/{merchant}/device-swaps` | historial de cambios | `merchant:view_devices` |
| GET | `merchants/{merchant}/device-swaps/{swap}` | un cambio con sus pasos (la pantalla lo lee mientras corre) | `merchant:view_devices` |
| POST | `merchants/{merchant}/devices/{userRequest}/swap` | pide el cambio y le manda el OTP al cliente | `merchant:swap_device` |
| POST | `merchants/{merchant}/device-swaps/{swap}/confirm` | confirma con el OTP y corre el cambio | `merchant:swap_device` |
| POST | `merchants/{merchant}/device-swaps/{swap}/retry-release` | reintenta liberar el equipo anterior | `merchant:swap_device` |
| POST | `merchants/{merchant}/device-swaps/{swap}/retry-undo` | reintenta deshacer lo hecho en la plataforma | `merchant:swap_device` |

Por qué dos acciones y no `merchant:view` / `merchant:edit`:
- leer muestra nombre y celular (enmascarado) del cliente y deja buscar por celular. Eso es más que la ficha del
  comercio, así que no conviene que lo herede todo el que tiene `merchant:view`;
- cambiar libera un equipo en la plataforma, y eso es irreversible. No es una edición del comercio.

## 1 · `authz-policies`

**`roles/staff.yaml`**, en el catálogo:

```yaml
  merchant:         [view, view_users, edit, …, edit_lenders, view_devices, swap_device]   # view_devices y swap_device NEW: cambio de equipo por garantía (CORE-654)
```

Los roles los decide Joel (ver «Lo que hay que decidir»). Como punto de partida:

```yaml
  - key: operaciones        # atiende al cliente y sigue la solicitud: es quien recibe el cambio de equipo
    permissions:
      - merchant:view_devices
      - merchant:swap_device
  - key: lectura
    permissions:
      - merchant:view_devices
```

`administrador` ya los tiene (`"*"`). No van a `protected_permissions`: se pueden dar de a una persona.

**`tools/build_routes.py`**, junto a las otras de `# merchants`:

```python
for p in ["/api/backoffice/merchants/{}/devices", "/api/backoffice/merchants/{}/devices/{}",
          "/api/backoffice/merchants/{}/devices/{}/imei-check",
          "/api/backoffice/merchants/{}/device-swaps", "/api/backoffice/merchants/{}/device-swaps/{}"]:
    map_("GET", p, "merchant", "view_devices", "device swap (CORE-654): customer name and masked phone")
for p in ["/api/backoffice/merchants/{}/devices/{}/swap", "/api/backoffice/merchants/{}/device-swaps/{}/confirm",
          "/api/backoffice/merchants/{}/device-swaps/{}/retry-release", "/api/backoffice/merchants/{}/device-swaps/{}/retry-undo"]:
    map_("POST", p, "merchant", "swap_device", "device swap (CORE-654): enrolls and releases devices on the lock platform; releasing is irreversible")
```

Después `task routes:build`, `task gen` y `task test`. ⚠ Según el README, `routes:build` lee las rutas de
legacy-backend en `main`, `qa` y `lab`. Hasta que la rama esté mergeada en alguna de esas, el permiso y los roles
pueden entrar, pero las filas de `routes/backoffice.csv` no.

## 2 · `infrastructure`

En `environments/development/api-gateway-backoffice/terragrunt.hcl` y en
`environments/prod/api-gateway-backoffice/terragrunt.hcl`, un bloque por ruta, como el de
`GET /legacy-api/backoffice/merchants/{merchant}/extras`. Ejemplo (prod; en dev el host es
`leg-lab.develop.internal.creditop.com`):

```hcl
    {
      route_key       = "POST /legacy-api/backoffice/merchants/{merchant}/device-swaps/{swap}/confirm"
      method          = "POST"
      authorizer_name = "backoffice-authorizer"
      request_parameters = {
        "overwrite:header.host"                  = "legacy-backend.production.internal.creditop.com"
        "overwrite:path"                         = "/api/backoffice/merchants/$$${request.path.merchant}/device-swaps/$$${request.path.swap}/confirm"
        "overwrite:header.x-cognito-identity-id" = "$context.authorizer.cognito_sub"
        "overwrite:header.x-user-profile-id"     = "$context.authorizer.user_profile_id"
        "overwrite:header.x-principal-id"        = "$context.authorizer.principal_id"
      }
    },
```

Las nueve, en `route_key` → `overwrite:path`:

```
GET  /legacy-api/backoffice/merchants/{merchant}/devices                          → /api/backoffice/merchants/$$${request.path.merchant}/devices
GET  /legacy-api/backoffice/merchants/{merchant}/devices/{userRequest}            → /api/backoffice/merchants/$$${request.path.merchant}/devices/$$${request.path.userRequest}
GET  /legacy-api/backoffice/merchants/{merchant}/devices/{userRequest}/imei-check → …/devices/$$${request.path.userRequest}/imei-check
POST /legacy-api/backoffice/merchants/{merchant}/devices/{userRequest}/swap       → /api/backoffice/merchants/$$${request.path.merchant}/devices/$$${request.path.userRequest}/swap
GET  /legacy-api/backoffice/merchants/{merchant}/device-swaps                     → /api/backoffice/merchants/$$${request.path.merchant}/device-swaps
GET  /legacy-api/backoffice/merchants/{merchant}/device-swaps/{swap}              → /api/backoffice/merchants/$$${request.path.merchant}/device-swaps/$$${request.path.swap}
POST /legacy-api/backoffice/merchants/{merchant}/device-swaps/{swap}/confirm      → /api/backoffice/merchants/$$${request.path.merchant}/device-swaps/$$${request.path.swap}/confirm
POST /legacy-api/backoffice/merchants/{merchant}/device-swaps/{swap}/retry-release → …/device-swaps/$$${request.path.swap}/retry-release
POST /legacy-api/backoffice/merchants/{merchant}/device-swaps/{swap}/retry-undo   → …/device-swaps/$$${request.path.swap}/retry-undo
```

`confirm` corre todos los pasos contra la plataforma de bloqueo y puede tardar decenas de segundos. Hay que confirmar
que el timeout de la integración del gateway lo aguante; en HTTP API el tope es 30 s.

⚠ **Los tres headers del actor van también en dev.** Legacy exige `x-principal-id` en todo `/api/backoffice`
(`ResolveBackofficeActor`, también en `main`) y el cambio guarda quién lo pidió y quién lo confirmó. En prod los
bloques los llevan; en dev, de 293 rutas, sólo una manda `x-principal-id`. No averigüé por qué dev anda sin él: hay que
preguntárselo a quien maneje el gateway antes de copiar el formato de dev.

## Cómo se publica (medido el 2026-12-03)

Así lo hacen los PRs de rutas del backoffice: Joel, `infrastructure#428` + `authz-policies#69`; Miguel, con el editor
de PDF, `authz-policies#14`.

1. **`authz-policies`**:
   - PR contra `develop`.
   - Al mergear, se corre a mano el workflow «Release policies» sobre `develop` (`release.yml` es sólo
     `workflow_dispatch`; el #65, abierto, lo vuelve automático). Eso publica en el bucket de desarrollo.
   - Producción, con el PR `develop` → `main` y el mismo workflow sobre `main`.
2. **`infrastructure`**:
   - PR contra `main` que toca `environments/development/api-gateway-backoffice/terragrunt.hcl`.
   - El workflow `development.yml` hace el plan en el PR y lo aplica solo al mergear a `main`.
   - Producción es otro PR, sobre `environments/prod/...`.
3. **El código** tiene que estar en `lab`: el gateway de desarrollo manda las rutas de legacy a `leg-lab`, y el front del
   backoffice de desarrollo se despliega con un push a `lab`.

## Lo que hay que decidir (Joel o producto)

1. ¿Qué roles pueden **cambiar** un equipo? Propuesta: Operaciones (y Administrador, que ya lo tiene todo).
   ¿Comercial también?
2. ¿Quién puede **ver** la pestaña y buscar por celular? Propuesta: los mismos más Lectura.
3. Los nombres: `merchant:view_devices` y `merchant:swap_device`, o un recurso propio (`device:view`, `device:swap`)
   si después vienen más operaciones sobre equipos (bloquear o desbloquear a mano, reenviar una notificación).

## Lo que sigue siendo nuestro (frontend-monorepo, en el PR de la tarea)

- esconder la pestaña «Cambio de equipo» sin `merchant:view_devices` y los botones sin `merchant:swap_device`
  (`apps/backoffice/app/authz/permissions.ts`, `useCan`);
- el nombre de los dos permisos en `locales/{es,en,pt}/translation.json`, junto a `edit_banner`.
