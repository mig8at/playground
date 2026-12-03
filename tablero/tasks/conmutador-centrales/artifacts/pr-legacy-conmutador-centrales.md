feat(risk-centrals): per-document switch to mock, real or failure outside production

## Qué cambia y por qué

Fuera de producción, mock o real lo decide hoy el ambiente entero (`*_MOCK_HOST` + no ser producción), y una falla
dictada al mock no se ve: si el mock contesta un error, cada Action sigue con su fixture local. Eso deja sin probar dos
cosas: las cuentas propias de una entidad contra el proveedor real (Banco Finandina tiene las suyas de Mareigua y
Experian) y cómo se comporta el onboarding cuando una central se cae.

Este PR agrega un pedido por cédula y por central, con vencimiento, que las cuatro Actions de centrales leen antes de
elegir entre el mock y el proveedor:

- `fail`: la central no está disponible. Ágil Data, Mareigua y TusDatos devuelven la misma respuesta que con el
  proveedor caído (`status: error`, 503; TusDatos CC, `code 0`), sin los correos de alerta de una caída real y sin caer
  al fixture. Experian lanza `ConnectionException`, como su HTTP caído, que `creditScore` propaga.
- `real`: el proveedor aunque el ambiente tenga mock (reusa el camino de `$bypassMocks` que ya existía). Sólo para las
  cédulas de `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`: una sola lista, la misma para las cuatro centrales, con las
  personas de prueba que se usen; si la cédula sale de la lista, el pedido deja de valer.
- `mock`: lo de hoy.

Se enciende por ambiente con `RISK_CENTRAL_OVERRIDES_SCOPE` (el nombre del ambiente). Sin la variable está apagado, y en
producción está apagado siempre. El `scope` también separa los pedidos: dev, qa y staging comparten la base, y un pedido
hecho en qa no alcanza a los otros dos. Los pedidos vencen a las 2 horas por defecto, 24 como mucho. El pedido se mira
después de reusar lo guardado del último mes (como con un proveedor caído de verdad) y antes de `mock_rules` y del host
del mock. Si la tabla todavía no existe (la variable se encendió antes de migrar) o la consulta a la base falla, se
sigue como si no hubiera pedido: el conmutador no puede tumbar una consulta a una central.

Se maneja por `GET`, `POST` y `DELETE /api/backoffice/risk-central-overrides` (token de staff y actor del backoffice;
con el conmutador apagado, 404) y por el comando `risk-centrals:override` para local. Cada pedido aplicado deja en el
log «Risk central override applied» con la central, el modo, el ambiente y quién lo pidió.

## Lo que no hace

- Sólo alcanza las consultas que pasan por las Actions de `app/Actions/RiskCentrals` (la cascada del onboarding:
  Ágil Data → Mareigua → TusDatos, y Experian). No alcanza a los comercios del pipeline de KYC
  (`kyc_pipeline_allieds`), que consultan por otros servicios, ni al refresco de identidad del OTP
  (`Modules/RiskV2/App/Services/RefreshIdentityBurosService.php`), que usa sus propios clientes, ni a las centrales de
  legacy-application.
- No muestra el estado de las centrales por ambiente (quién contesta y si está sana): eso es otra pieza, fuera de este
  repo.

## Qué se tocó

- `app/Services/RiskCentrals/RiskCentralOverrides.php` (nuevo): la decisión, la lista de `real`, el vencimiento.
- `app/Models/RiskCentralOverride.php` y la migración `2026_11_27_120000_create_risk_central_overrides_table.php`.
- `app/Actions/RiskCentrals/Agildata.php`, `Mareigua.php`, `Tusdatos.php` (CC y CE) y `Experian.php`: el pedido antes
  de elegir mock o proveedor.
- `config/services.php`: `risk_central_overrides.scope` y `real_documents`.
- `Modules/Backoffice/App/Http/Controllers/RiskCentralOverridesController.php` y `Modules/Backoffice/routes/backoffice.php`.
- `app/Console/Commands/RiskCentralOverrideCommand.php`.
- `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php`.

## Cómo se comprobó (local)

- Por Action, viendo a qué host va cada consulta: sin pedido o con `mock`, al mock; con `fail`, ninguna llamada HTTP y
  ninguna fila en `risk_central_user_data` (Experian: `ConnectionException`); con `real`, rechazado si la cédula no está
  en la lista y, con la cédula en la lista, al host real. Con el ambiente como producción, el conmutador no existe.
- Onboarding entero con Ágil Data sin información y Mareigua en `fail`: Mareigua no guardó nada, el onboarding siguió
  por TusDatos y llegó al listado (estado 9).
- En real, con una persona de la base de pruebas de Experian por la sucursal de pruebas de Banco Finandina: el log
  muestra que Experian y Mareigua consultan con la cuenta de la entidad (credenciales de la base, no las de
  configuración). Experian UAT devolvió el reporte (score 776). Mareigua llegó al proveedor real con la cuenta de la
  entidad, que el proveedor rechazó (400 `invalid_grant`): la cuenta de la entidad no es válida, y eso no es de este
  cambio.
- Pruebas: `tests/Unit/RiskCentrals/RiskCentralOverridesTest.php` (7 casos) y
  `Modules/Backoffice/tests/Unit/BackofficeRoutesResolveTheActorTest.php` pasan.

## Para desplegar

- La migración crea `risk_central_overrides`.
- Para usarlo en un ambiente: `RISK_CENTRAL_OVERRIDES_SCOPE` (y, para `real`, los hosts reales y
  `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`).
- Las tres rutas nuevas tienen que agregarse al gateway de la API para que se lleguen desde fuera del backend.
