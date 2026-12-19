feat(identity): el endpoint de validación de pruebas aprueba o rechaza también las solicitudes con ADO

## Qué cambia y por qué

`POST /api/identity/testing/manual-validation` (#2428) hace lo mismo que el backoffice al validar a mano una identidad. Con una solicitud cuya entidad valida con ADO contestaba 422 («no se aprueba a mano»), igual que el backoffice, porque ADO decide con su propia transacción. En los ambientes de prueba, entonces, una persona de prueba no tenía cómo pasar identidad en esas entidades (Refurbicredit, Refurbicredit ecommerce y otras con tipo 4) sin hacer las fotos en ADO.

Con este cambio, para esas solicitudes el endpoint deja el veredicto que habría dado ADO para ESA solicitud: aprobado (`IdState 2`) o, con `action: reject`, rechazado porque el rostro no coincide (`IdState 10`). Contesta `provider: ado`, el id de la validación y la URL de la pantalla de estado. La pantalla de estado la lee y sigue sola, como cuando se vuelve de ADO.

- El registro (`risk_central_user_data`, central «Ado») se ata a la solicitud igual que el de `AdoController::enroll`, por su `callback`, que es lo que lee `Ado::latestRecordForRequest`. Lleva la marca `testing_manual_validation`, no guarda la llave de ADO y no llama a ADO.
- `AdoService::checkStatus` contesta la aprobación guardada sin preguntarle a ADO sólo si el registro tiene esa marca **y** `IDENTITY_TESTING_MANUAL_VALIDATION` está prendida. Si no, todo sigue igual. El rechazo no necesita nada nuevo: un 10 guardado ya se contesta sin ADO (`Ado::isBrowserRejection`).
- Las solicitudes sin ADO siguen exactamente por el camino de antes (`UsersService::manualValidation`).
- El ADO real no cambia: la página de ADO, el enroll y el callback quedan como estaban, y producción no tiene la variable (la ruta contesta 404).

## Archivos

- `Modules/Identity/App/Services/Testing/TestingAdoValidationService.php` (nuevo)
- `Modules/Identity/App/Http/Controllers/Testing/TestingManualValidationController.php`
- `Modules/Identity/App/Services/AdoService.php`
- `Modules/Identity/tests/Feature/Services/TestingAdoValidationServiceTest.php` (nuevo)

## Cómo se comprobó

En local, con la solicitud 469018 (comercio ecommerce, entidad Refurbicredit ecommerce, validación ADO):

| paso | `POST /api/identity/validation-status` → `ado` |
|---|---|
| antes | `not_started` · «No ADO validation found» |
| `manual-validation` (approve) → 200, `provider: ado`, `APPROVED` | `success` · `state_id 2` · `validated: true` |
| `manual-validation` (reject) → 200, `REJECT` | `face_not_match` · `state_id 10` · `validated: false` |

Con la consulta AML terminada (en el flujo normal se lanza al confirmar la entidad), `all_completed` quedó en `true`. La URL que devuelve el endpoint, abierta en el wizard, pasó sola de la pantalla de estado a la cuota inicial (`/down-payment`).

Una solicitud de una entidad sin ADO (51198) siguió por la validación manual de siempre: la respuesta no trae `provider: ado`.

Pruebas, sin base de datos:
- `Modules/Identity/tests/Feature/Services/TestingAdoValidationServiceTest.php` y `Modules/Identity/tests/Feature/Controllers/TestingManualValidationControllerTest.php`: 9 pasan.
- `AdoServiceTest.php` y `PendingAdoReviewRefresherTest.php` sin cambios: 51 pasan.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
