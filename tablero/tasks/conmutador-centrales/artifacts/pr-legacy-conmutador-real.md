feat(risk-centrals): the risk central switch sends any document to the real provider

## Qué cambia y por qué

El conmutador de centrales (mergeado en `qa`) sólo dejaba pedir `real` para las cédulas de
`RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`. En la práctica las pruebas se hacen con datos propios y con datos inventados, y
con datos inventados lo que se quiere ver es justamente el error del proveedor. La lista obligaba a mantener una variable
por ambiente y escondía `real` para cualquier otra cédula.

Este PR quita la lista: `real` vale para cualquier cédula. Lo demás no cambia:
- sigue apagado sin `RISK_CENTRAL_OVERRIDES_SCOPE`;
- en producción está apagado siempre;
- cada pedido es por cédula y central, y vence.

Un `real` con datos inventados termina como cualquier falla del proveedor. La Action manda su alerta y, si el proveedor no
devuelve respuesta, la cascada sigue con la central siguiente.

## Qué se tocó

- `app/Services/RiskCentrals/RiskCentralOverrides.php`: sin `realDocuments()` ni `allowsReal()`; `set()` ya no rechaza
  `real` y `modeFor()` ya no lo ignora.
- `config/services.php`: sale `risk_central_overrides.real_documents`.
- `Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php`: el `GET` ya no devuelve `real_allowed`.
- `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php`: la prueba de la lista pasa a «`real` vale para cualquier cédula».

## Cómo se comprobó (local)

- `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php`: 7 casos pasan.
- Onboarding entero con una cédula inventada, con `real` pedido para Ágil Data y Experian:
  - el backend aceptó los dos pedidos;
  - Ágil Data fue al host real configurado (en local, uno que no resuelve), falló sin guardar fila, y la cascada siguió
    por Mareigua (mock), de donde salió el ingreso;
  - Experian fue al UAT del proveedor y recibió 400 al pedir el token;
  - la solicitud llegó al listado (6 entidades).

## Para desplegar

- Nada nuevo. Si un ambiente tiene `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`, deja de leerse y se puede borrar.
