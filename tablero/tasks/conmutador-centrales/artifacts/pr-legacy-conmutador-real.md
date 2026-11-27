feat(risk-centrals): the risk central switch sends any document to the real provider

## Qué cambia y por qué

El conmutador de centrales (mergeado en `qa`) sólo dejaba pedir `real` para las cédulas de
`RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`. En la práctica las pruebas se hacen con datos propios, o con datos inventados para
ver qué hace el flujo cuando el proveedor no devuelve nada útil. La lista obligaba a mantener una variable por ambiente y
escondía `real` para cualquier otra cédula.

Este PR quita la lista: `real` vale para cualquier cédula. Lo demás no cambia:
- sigue apagado sin `RISK_CENTRAL_OVERRIDES_SCOPE`;
- en producción está apagado siempre;
- cada pedido es por cédula y central, y vence.

**El riesgo que se acepta.** La lista era la salvaguarda contra consultar a una persona real con una cédula cualquiera,
y cada consulta real se paga. Sin ella, quien pueda pedir el conmutador fuera de producción puede mandar al proveedor
real la cédula que quiera:
- por la API, con token de staff del backoffice;
- en local, por el comando de consola.

Es una decisión del equipo que prueba: el conmutador se usa con datos propios, y cada pedido queda en el log («Risk
central override applied», con quién lo pidió).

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
  - Ágil Data fue al host configurado como real (en local, uno que no resuelve): no se conectó, no guardó fila, y la
    cascada siguió por Mareigua (mock), de donde salió el ingreso;
  - Experian fue al UAT del proveedor y recibió 400 ya al pedir el token (la cuenta de configuración local no es válida
    allí), así que esta prueba no llega a lo que el proveedor contesta con una cédula inventada;
  - la solicitud llegó al listado (6 entidades).

## Para desplegar

- Nada nuevo. Si un ambiente tiene `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`, deja de leerse y se puede borrar.
