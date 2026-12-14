feat(mock-routing): la credencial de un comercio puede mandar una entidad a un mock

## Qué cambia y por qué

En los ambientes de prueba compartidos (develop, qa y staging usan el mismo despliegue de este servicio) hay entidades cuyo sandbox ya no contesta: el host del sandbox de Crédito 365 no resuelve en DNS, así que la consulta falla con `dial tcp: lookup … no such host` para todos los comercios. Otras rechazan a todos. Un comercio de pruebas no puede ver su listado con las entidades preaprobadas, y apuntar la entidad a un mock en la configuración lo cambia para todos los comercios a la vez.

Ahora un comercio lo pide **por entidad**, con la clave `mock_api_url` en su credencial de esa entidad:

- Después de la etapa `credentials`, el flujo la resuelve contra una política del despliegue: `lending_products.mock_routing.enabled` y `allowed_hosts`. En producción (`app.env` production/prod) la clave se ignora siempre.
- Si aplica, todas las llamadas de esa consulta, incluida la autenticación, se redirigen en el transporte HTTP que comparten los clientes de las entidades (`httpdump`, más el cliente propio de Brilla). El mock recibe el mismo path que la entidad, detrás del path de su URL.
- Una URL fuera de la política (no https salvo localhost, con usuario, query, o host fuera de la lista) hace fallar la consulta en `credentials` con credencial inválida, sin llamar a nadie. No cae a la entidad real.
- Cada consulta desviada deja un log de advertencia, y la auditoría registra el host del mock (salvo Brilla, cuyo cliente no pasa por la auditoría de intercambios: ahí queda sólo el log).
- `allowed_hosts` acepta subdominios, así que se lista el host de cada mock: el dominio común de API Gateway dejaría entrar la API de cualquier cuenta de AWS. La documentación y el ejemplo de configuración lo dicen.

**Una sesión con la entidad sólo se reusa ante quien la emitió.** Cada fila guarda `served_by` (la URL base del mock, vacío si contestó la entidad). Si la consulta siguiente va a otro destino —se prendió, se cambió o se apagó el mock—, arranca de cero en vez de mandarle a uno el `transactionId` o la sesión que emitió el otro (Credifamilia, Welli, Brilla). Una versión anterior no lee `served_by`: si se vuelve atrás, las filas que contestó un mock pueden mandarle su sesión a la entidad.

El mock recibe las mismas credenciales que recibiría la entidad, porque la autenticación también va a él. Por eso la credencial de un comercio que lleva `mock_api_url` debe tener secretos de prueba (los mocks no validan su valor), y en `allowed_hosts` va sólo el host de mocks propios.

Además, **la caché de credenciales ahora vence** (5 minutos por defecto, `legacy_backend_service.credentials_cache_ttl_seconds`). Antes no vencía nunca: prender o apagar el mock, o cualquier cambio en una credencial, esperaba a que el servicio se reiniciara.

Sin configurar nada, el desvío no se usa: `enabled` es `false` por defecto. El vencimiento de la caché, en cambio, vale en todos los ambientes, producción incluida: una credencial rotada ahora llega sola en hasta 5 minutos, a costa de una consulta de credenciales por comercio y entidad cada 5 minutos. Una entrada vencida se recarga una sola vez por clave: las consultas concurrentes esperan esa recarga.

## Qué se tocó

- `internal/infra/mockroute/` (nuevo): la política, el contexto y el transporte que redirige.
- `internal/infra/lending_products/workflow.go`: resuelve la clave en la etapa `credentials` y marca el contexto.
- `internal/infra/lending_products/factory/factory.go`: arma la política desde la configuración y se la pasa a cada flujo.
- `internal/observability/httpdump/httpdump.go` e `internal/infra/lending_products/brilla/client.go`: el desvío en el transporte.
- `internal/infra/services/credentials_service.go`: el vencimiento de la caché y una recarga por clave.
- `internal/core/domain/preapproval.go`, `internal/core/usecases/preapproval/check_preapproval.go` e `internal/infra/storage/dynamodb/preapproval_repository.go`: `served_by` en la fila y en la consulta siguiente.
- `config/config.example.yaml`, `docs/MOCK_ROUTING.md`, `CLAUDE.md`: la configuración y cómo se usa.

## Cómo se comprobó

- Pruebas nuevas:
  - la política: 15 casos, entre ellos producción, deshabilitada, host fuera de la lista, subdominio parecido, http, query, fragmento, y la lista separada por comas que llega por variable;
  - la reescritura de la URL;
  - el transporte: redirige solo con destino, conserva cuerpo, query y Host del mock, y no modifica la petición original;
  - la caché: dentro del plazo no vuelve a pedir; vencida, sí, y gana la credencial nueva; ocho consultas concurrentes con la entrada vencida hacen un solo pedido (con `-race`);
  - la sesión por destino: entidad → mock, mock → entidad, mismo mock y misma entidad; y `served_by` de ida y vuelta en DynamoDB local;
  - el transporte no vuelve a prefijar una redirección del mock y conserva los escapes del path.
- Prueba de punta a punta en la fábrica con el cliente real de Crédito 365 y dos servidores de prueba (entidad y mock):
  - habilitado, contesta el mock en `/credito365/api/affiliate/v1/preapproved-quota/check`, el resultado sale aprobado y la entidad no recibe llamadas;
  - con `app.env=production`, contesta la entidad y el mock no recibe nada;
  - con un host fuera de la lista, falla en `credentials` sin llamar a nadie.
- `go test ./...` en verde, también las pruebas de integración de DynamoDB contra DynamoDB local.
- `golangci-lint run ./...`: 0 problemas.
- No se probó contra un despliegue: hace falta prenderlo en la configuración del ambiente y cargar la clave en la credencial de un comercio.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
