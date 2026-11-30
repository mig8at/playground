# Templates WA (`wa-templates/`)

Los templates de WhatsApp de la cuenta de Twilio, leídos en vivo y ordenados **por comercio**: qué template usa cada
comercio, para qué, qué dato va en cada variable, cómo se ve el mensaje y en qué quedó la aprobación de Meta. Es la app
`wa-templates` de Cockpit (`make wa-templates`: interfaz :5264, API :5265). **Prototipo** (2026-11-30), pensado para la
tarea de onboarding que pide crear templates.

## Lo que decide una tarea

- **En el backend los templates NO son por comercio.** El messaging-service identifica un template por **nombre + país**
  (su tabla de DynamoDB, `internal/infra/storage/dynamodb/whatsapp_config_repository.go` en su main), y legacy-backend /
  legacy-application mandan Content SID quemados (`TwilioController.php`, `OtpService.php`). La relación comercio →
  templates la lleva ESTA herramienta, en `wa-templates/assignments.json` (comercio, ambiente de donde salió, notas, y
  por template su propósito y qué va en cada variable). Si algún día el backend la guarda, la vara pasa a ser él.
- **Los templates son POR CUENTA de Twilio.** Se leen con la credencial de `connectors/.env` (la subcuenta «Support»,
  `connectors/twilio/README.md`): los de la cuenta de producción no se ven. Un template asignado que Twilio no devuelve
  sale marcado «no está en esta cuenta».
- **Sólo lee.** Twilio por el conector (`connectors/twilio`, `ContentAndApprovals`), los comercios de la tabla `allieds`
  del ambiente elegido por `connectors/sql` (sólo lectura, también prod por Redash). Crear un template o mandarlo a Meta
  sigue siendo a mano, con la receta de `connectors/twilio/README.md`.
- **Lo único que escribe es `assignments.json`**, entero en cada guardado (la interfaz guarda sola al tipear).
- Un cambio en `server/` se toma con `bin/cockpit restart wa-templates --wait`.

## La API

    GET /api/templates[?fresh=1]   los templates de la cuenta (caché de 1 min): texto, variables con su ejemplo, botones,
                                   adjunto, estado y categoría de Meta, motivo del rechazo
    GET /api/merchants?target=qa   los comercios (id, nombre) de ese ambiente (caché de 10 min)
    GET /api/assignments           lo que lleva la herramienta
    PUT /api/assignments           lo reemplaza entero: {"merchants":[{merchantId,name,target,notes,templates:[{sid,purpose,variables}]}]}

Rutas de la interfaz: `#/merchant/<id>` · `#/template/<HX…>`.
