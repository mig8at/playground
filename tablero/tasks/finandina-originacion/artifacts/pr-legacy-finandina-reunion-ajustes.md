fix(finandina): documents show the full financed amount; confirmation can hide the plan detail per lender

## Qué cambia y por qué

Dos ajustes que Banco Finandina pidió en la revisión del 2026-11-27.

**1. El valor del crédito en los documentos es el total financiado.**
- Antes: en los términos y condiciones («El valor del crédito asciende a la suma de…») y en la vinculación, `credit_amount` era el monto solicitado ($5.000.000).
- Ahora es el total financiado, con el aval anticipado, su IVA y el 4x1000: $5.537.642 en el caso de la revisión. También en letras.
- `supplier_transfer_amount` (lo que se gira al comercio) sigue siendo el monto solicitado.
- Sólo se usa si lo calculó el motor del plan. Sin plan, el genérico llena `total_financed_amount` con el cálculo de
  CreditopX (cuota × número de cuotas, intereses incluidos), y eso no es el valor del crédito. En ese caso va el monto
  solicitado y queda un aviso en el log.

**2. La confirmación puede mostrar sólo la tarjeta de la entidad.**
- En el riel 4, la confirmación pinta debajo de la tarjeta «Detalle de tu primera cuota» y «Monto total / Total cuota mensual» cuando la respuesta trae `paymentPlan`. Finandina pidió dejar sólo la tarjeta.
- Se agrega `delegated_origination_profiles.shows_confirmation_detail`: por defecto `true`, y `false` para Banco Finandina, buscada por su slug porque el id cambia entre ambientes.
- Con `false`, `GET /api/loans/customer/requests/{id}` devuelve `paymentPlan: null` y el front no pinta esas secciones (ya lo hacía con null).
- Credifamilia Salud y Materiales no cambian.

## Qué se tocó

- `Modules/Loans/App/Services/DocumentGeneration/Payload/FinandinaPayloadBuilder.php`: `credit_amount` y `credit_amount_letters` desde `total_financed_amount`.
- `database/migrations/2026_11_28_100000_add_shows_confirmation_detail_to_delegated_origination_profiles.php`: la columna, y `false` para `banco-finandina` si tiene perfil en esa base.
- `app/Models/DelegatedOriginationProfile.php`: fillable y cast.
- `Modules/Loans/App/Http/Controllers/Customer/ContinueUserFlowController.php`: `resolveExtraDetails` devuelve null si el perfil lo apaga.

## Cómo se comprobó (local)

- **Solicitud de Banco Finandina, $5.000.000, aval anticipado del 9 % con 4x1000 (como en qa):**
  - el payload de documentos da `credit_amount` 5.537.642, «CINCO MILLONES QUINIENTOS TREINTA Y SIETE MIL SEISCIENTOS CUARENTA Y DOS», y `supplier_transfer_amount` 5.000.000;
  - el controlador devuelve el detalle de la confirmación en null.
  - Se midió dentro de una transacción deshecha al final, sobre una solicitud local con 12 cuotas y primera fecha elegida.
- **Solicitud de Credifamilia:** el controlador sigue devolviendo el detalle (`first_installment`, `monthly_installment`, `total_amount`).
- **Migración:** se aplicó con `--path`; los perfiles quedaron Credifamilia y Materiales en 1, y Banco Finandina en 0.

## Para desplegar

- La migración agrega una columna con default y actualiza una fila; no se aplica sola.
- En producción Banco Finandina todavía no tiene perfil. Quien lo cree tiene que incluir `shows_confirmation_detail = 0`
  (junto con `extra_days_interest = last_installment`). Sin perfil, el plan se calcula con el perfil por defecto del riel
  (el de Credifamilia), y eso no lo cambia este PR. El perfil tiene que existir antes de pasar la entidad al riel 4.
